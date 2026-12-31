import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import worker, { check } from './worker.js';
import { late, more, oldYear, signYear } from './more.js';
import { scan } from './scan.js';

const good = '<title>Hotel Ganga</title><meta name="description" content="Rooms by the river"><meta property="og:image" content="a.jpg"><meta name="viewport" content="width=device-width"><script type="application/ld+json">{}</script><p>Rooms, food and boat rides in Varanasi, a short walk from the main ghat. Book your stay with us any day.</p>';
// A made-up internet: names to addresses, pages to answers.
const net = (names, pages, seen = []) => Object.assign(async (url, o) => {
  const u = new URL(url); if (u.hostname === 'cloudflare-dns.com') { const ips = names[u.searchParams.get('name')], v6 = u.searchParams.get('type') === 'AAAA'; if (ips === 'broken') throw new Error('x'); return Response.json(ips ? { Status: 0, Answer: ips.filter((i) => i.includes(':') === v6).map((data) => ({ type: v6 ? 28 : 1, data })) } : { Status: 3 }); }
  seen.push(url); const p = pages[url]; if (p instanceof Error) throw p; if (!p) throw new Error('refused'); return new Response(p.body ?? '', { status: p.status ?? 200, headers: { 'content-type': 'text/html', ...p.headers } });
}, { seen });
const PUB = ['93.184.216.34'], ids = (r, level) => r.findings.filter((f) => f.level === level).map((f) => f.id);

test('a healthy page gets no fault', async () => { const r = await check('hotel.com', { get: net({ 'hotel.com': PUB }, { 'https://hotel.com/': { body: good } }) }); assert.equal(r.verdict, 'open'); assert.deepEqual([...ids(r, 'bad'), ...ids(r, 'warn'), ...ids(r, 'tip')], []); });
test('private addresses are never opened, directly, mixed, or by redirect', async () => {
  for (const ips of [['127.0.0.1'], ['10.0.0.5'], ['93.184.216.34', '192.168.1.1'], ['::1'], ['169.254.169.254']]) { const get = net({ 'a.com': ips }, {}); const r = await check('a.com', { get }); assert.equal(r.verdict, 'shut'); assert.equal(get.seen.length, 0, ips.join()); }
  for (const to of ['http://127.0.0.1/', 'http://169.254.169.254/latest', 'http://localhost/', 'https://in.a.com/', 'https://a.com:8443/', 'file:///etc/passwd', 'http://u:p@b.com/']) { const get = net({ 'a.com': PUB, 'in.a.com': ['10.1.1.1'], 'b.com': PUB }, { 'https://a.com/': { status: 302, headers: { location: to } } }); await check('a.com', { get }); assert.deepEqual(get.seen, ['https://a.com/'], to); }
});
test('it never calls itself, and gives up on endless redirects', async () => {
  for (const h of ['ewoosh.site', 'www.ewoosh.site', 'sitechalu.sitechalu.workers.dev']) await assert.rejects(check(h, { own: 'other.example', get: net({}, {}) }), /this website/);
  await assert.rejects(check('sitechalu.in', { own: 'sitechalu.in', get: net({}, {}) })); const names = { 'a.com': PUB, 'sitechalu.in': PUB };
  const me = net(names, { 'https://a.com/': { status: 301, headers: { location: 'https://sitechalu.in/api/check?site=a.com' } } }); await check('a.com', { own: 'sitechalu.in', get: me }); assert.equal(me.seen.length, 1);
  const round = net(names, { 'https://a.com/': { status: 302, headers: { location: '/' } } }); assert.equal((await check('a.com', { get: round })).verdict, 'unsure'); assert.ok(round.seen.length <= 6);
});
test('our own trouble is never blamed on the website', async () => { for (const get of [net({ 'a.com': 'broken' }, {}), net({ 'a.com': PUB }, {})]) assert.equal((await check('a.com', { get })).verdict, 'unsure'); });
test('a missing name, a bad certificate, and a working www are told apart', async () => {
  assert.equal((await check('gone.in', { get: net({}, {}) })).verdict, 'shut');
  const cert = await check('a.com', { get: net({ 'a.com': PUB }, { 'https://a.com/': { status: 526 }, 'http://a.com/': { body: good } }) }); assert.deepEqual(ids(cert, 'warn'), ['certificate']);
  const www = await check('a.com', { get: net({ 'www.a.com': PUB }, { 'https://www.a.com/': { body: good } }) }); assert.deepEqual(ids(www, 'warn'), ['www']);
});
test('nothing is called missing from a page that was only partly read', async () => { const r = await check('a.com', { get: net({ 'a.com': PUB }, { 'https://a.com/': { body: '<p>' + 'Milk at your door by seven. '.repeat(30000) + good } }) }); assert.equal(r.verdict, 'open'); assert.deepEqual(ids(r, 'tip'), []); });
test('a slow first answer is measured again', async () => { let n = 0; const base = net({ 'a.com': PUB }, { 'https://a.com/': { body: good } }); const get = async (u, o) => { if (u === 'https://a.com/' && !n++) await new Promise((r) => setTimeout(r, 4100)); return base(u, o); }; const r = await check('a.com', { get }); assert.equal(n, 2); assert.equal(r.verdict, 'open'); });
test('faults in the page are named, look-alikes are not', () => {
  const say = (add) => more(good + add, { today: new Date(2026, 11, 28) }).map((f) => f.id);
  assert.deepEqual(say('<a href="tel:+9198765">Call</a>'), ['call']); assert.deepEqual(say('<a href="https://wa.me/9876543210">Chat</a>'), ['whatsapp']); assert.deepEqual(say('<p>Lorem ipsum dolor</p>'), ['filler']); assert.deepEqual(say('<p>Offer valid till 15 October 2026</p>'), ['ended']); assert.deepEqual(say('<p>Luxury accomodation</p>'), ['spelling']);
  assert.deepEqual(say('<a href="tel:+919415012345">Call</a><a href="tel:108">108</a><a href="tel:+442071838750">UK</a><a href="https://wa.me/919415012345">Chat</a><p>Offer valid till 15 January 2027. 24 hours.</p><!-- lorem ipsum --><script>"accomodation"</script>'), []);
  assert.deepEqual(more('<title>Vite + React</title><meta name="robots" content="noindex">').map((f) => f.id).slice(0, 2), ['noindex', 'title']); assert.deepEqual(more('<p>Hello</p>', { cut: true }), []);
});
test('the year beside the copyright sign, and nothing that only looks like it', () => {
  const year = { '© 2023 Hotel Ganga': 2023, '©️ 2019-2024 Hotel': 2024, '© 2019-24 Hotel': 2024, 'Copyright © Hotel Ganga 2022. All rights reserved': 2022, '2021 © Hotel': 2021, '(c) 2020 Hotel': 2020, 'Photo © 2018 A. Rao\n© 2026 Hotel': 2026, '© 2020 to 2025 Hotel': 2025,
    '© 2019–present Hotel': null, '© Hotel Ganga, since 1998': null, '© Hotel Ganga, est. 1998': null, '© Hotel, an ISO 9001:2015 company': null, 'the Copyright Act 1957': null, '(c) the rules of 2013': null, '© Hotel Ganga': null, 'Open since 2011': null, '© Hotel\nRoom 2012': null };
  for (const [t, y] of Object.entries(year)) assert.equal(signYear(t), y, t);
  const on = (y, m, d) => new Date(y, m, d), say = (t, day) => oldYear(t, day)?.say ?? ''; assert.equal(late('© 2026 Hotel', on(2026, 11, 31)), null); assert.equal(late('© 2025 Hotel', on(2026, 11, 31)), null); assert.equal(late('© 2024 Hotel', on(2026, 11, 31)), 2024);
  assert.match(say('© 2026 Hotel', on(2027, 0, 1)), /still says 2026\. A new year has begun/); assert.equal(say('© 2026 Hotel', on(2027, 2, 1)), ''); assert.match(say('© 2025 Hotel', on(2027, 5, 1)), /still says 2025\. People may wonder/); assert.equal(say('© 2027 Hotel', on(2027, 0, 1)), '');
});
test('good pages from other countries and good English are left alone', () => {
  const ids = (html, host = '') => more(html, { host }).filter((f) => f.level !== 'tip').map((f) => f.id), page = (body, lang = 'en') => `<html lang="${lang}"><title>Shop</title><body>${body}</body></html>`, many = 'Nous vous proposons des tarifs simples et des conseils utiles pour toutes les femmes qui veulent avancer dans leur vie avec plus de confiance et de plaisir chaque jour de la semaine sans pression ni jugement. ';
  assert.deepEqual(ids(page('<h3>Informations</h3>', 'fr')), []); assert.deepEqual(ids(page(`<p>${many}</p><h3>Informations</h3>`)), []); assert.deepEqual(ids(page('<p>More informations</p>')), ['spelling']);
  assert.deepEqual(ids(page('<p>We send opt-in in-app updates. Sign in in seconds.</p>')), []); assert.deepEqual(ids(page('<p>Rooms in in Varanasi</p>')), ['spelling']);
  assert.deepEqual(ids(page('<p>The managment team</p>'), 'mymanagment.net'), []); assert.deepEqual(ids(page('<p>The managment team</p>'), 'hotel.in'), ['spelling']);
  assert.deepEqual(ids(page('<span>you@company.com</span><p>It uses your business name and keyword.</p>')), []); assert.deepEqual(ids(page('<p>info@example.com</p>')), ['made-up']); assert.deepEqual(ids(page('<p>Call (303) 555-0142</p>')), []); assert.deepEqual(ids(page('<p>Fax to (415) 555-2210. See it as Jane Doe. Sign the Acme contract.</p><a href="/lorem">Lorem Ipsum Generator</a>')), []); assert.deepEqual(ids(page('<a href="tel:+1 (555) 123-4567">Call</a>')), ['sample']); assert.deepEqual(ids(page('<p>“The best stay in town.” John Doe</p>')), ['made-up']);
  for (const t of ['Add Your Heading Text Here', 'I’m a paragraph. Click here to add your own text and edit me.', 'Welcome to WordPress. This is your first post. Edit or delete it.', 'Use this text to share information about your brand with your customers.', 'Lorem ipsum dolor']) assert.deepEqual(ids(page(`<p>${t}</p>`)), ['filler'], t); assert.deepEqual(ids(page('<p>© 2024 Your Company Name</p>')), ['made-up']);
});
test('phone numbers are judged by the rules of their own country', () => {
  const say = (html, host = '') => more(html, { host }).filter((f) => ['call', 'whatsapp', 'sample'].includes(f.id)).map((f) => f.say);
  assert.deepEqual(say('<a href="tel:18557055828">(855) 705-5828</a>'), []); assert.deepEqual(say('<a href="tel:030123456">Berlin</a>'), []); assert.equal(say('<a href="tel:030123456">Call</a>', 'hotel.in').length, 1); assert.equal(say('<a href="tel:">Call</a>').length, 1);
  assert.match(say('<a href="https://wa.me/9175551234">Chat</a>')[0], /Put your country code in front/); assert.match(say('<p>Varanasi</p><a href="https://wa.me/9175551234">Chat</a>')[0], /Put 91 in front/);
  for (const h of ['tel:9876543210', 'tel:+91 98765 43210', 'https://wa.me/919999999999?text=Hi', 'tel:1234567890']) assert.match(say(`<a href="${h}">Call</a>`, 'hotel.in')[0], /sample number/, h); assert.deepEqual(say('<a href="tel:+919415012345">Call</a>', 'hotel.in'), []);
});
test('a complete WhatsApp number from Singapore is not called incomplete', () => {
  const ids = (n, host = '') => more(`<a href="https://wa.me/${n}">Chat</a>`, { host }).filter((f) => f.id === 'whatsapp').length;
  for (const n of ['6591234567', '6421234567', '9607771234', '19175551234', '447700900123']) assert.equal(ids(n, 'shop.com'), 0, n); for (const n of ['9175551234', '8005551234', '12345']) assert.equal(ids(n, 'shop.com'), 1, n); for (const n of ['6591234567', '9415012345']) assert.equal(ids(n, 'shop.in'), 1, n);
});
test('a page written to jam the reader is still read quickly', () => {
  for (const s of ['<', '<!--', '<a ', '<a href="tel:1">', '<script ', '<script></SCRIPT>', '<meta ', '<meta >', '<title>', '<title></title', ' ', '9', '&', 'the ', 'offer valid until ', 'https://wa.me/', '<svg><p>', '</']) { const page = s.repeat(500_000 / s.length); const t = performance.now(); scan(page); more(page); assert.ok(performance.now() - t < 400, `${s}: ${performance.now() - t} ms`); }
});
test('the address answers only our own page, and only for reading', async () => {
  const ask = (path, init) => worker.fetch(new Request(`https://sitechalu.in${path}`, init), {}, { waitUntil() {} }); globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  assert.equal((await ask('/api/check?site=a.com', { method: 'POST' })).status, 405); assert.equal((await ask('/api/check?site=a.com', { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403); for (const s of ['', '127.0.0.1', 'localhost', '%00', 'a.com:22']) assert.equal((await ask(`/api/check?site=${s}`)).status, 400, s);
  const full = await worker.fetch(new Request('https://sitechalu.in/api/check?site=a.com'), { LIMIT: { limit: async () => ({ success: false }) } }, {}); assert.equal(full.status, 429);
});
test('a server that only turns our checker away is not called broken', async () => {
  const away = (status) => ({ 'https://a.com/': { status, body: `error code: ${status}` }, 'http://a.com/': { status, body: `error code: ${status}` } });
  for (const status of [520, 521, 522, 523, 524, 530]) { const r = await check('a.com', { get: net({ 'a.com': PUB }, away(status)) }); assert.equal(r.verdict, 'unsure', status); assert.deepEqual([...ids(r, 'bad'), ...ids(r, 'good')], [], status); }
  const seen = await check('a.com', { get: net({ 'a.com': PUB, '34.216.184.93.origin.asn.cymru.com': ['13335 | 93.184.216.0/24 | US'] }, away(522)) }); assert.equal(seen.verdict, 'shut'); assert.match(seen.findings[0].say, /Cloudflare cannot reach/);
});
test('a website that only lacks https is told so, not called broken', async () => { const r = await check('a.com', { get: net({ 'a.com': PUB }, { 'https://a.com/': { status: 521 }, 'http://a.com/': { body: good } }) }); assert.equal(r.verdict, 'warn'); assert.deepEqual(ids(r, 'warn'), ['certificate']); assert.deepEqual(ids(r, 'bad'), []); });
test('the example on the front page is a whole answer, says that it is one, and stays small', () => {
  const text = readFileSync(new URL('public/example.json', import.meta.url), 'utf8'), d = JSON.parse(text);
  assert.equal(d.example, true); assert.equal(d.verdict, 'warn'); assert.deepEqual(d.findings.filter((f) => ['bad', 'warn'].includes(f.level)).map((f) => f.id), ['sample', 'edge']);
  assert.ok(d.findings.every((f) => f.say && ['bad', 'warn', 'unknown', 'tip', 'good'].includes(f.level))); assert.ok(d.pic.jpg && d.pic.box.length === 4 && text.length < 90_000);
});
