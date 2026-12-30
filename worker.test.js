import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { check } from './worker.js';
import { more } from './more.js';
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
  assert.deepEqual(say('<a href="tel:+919876543210">Call</a><a href="tel:108">108</a><a href="tel:+442071838750">UK</a><a href="https://wa.me/919876543210">Chat</a><p>Offer valid till 15 January 2027. 24 hours.</p><!-- lorem ipsum --><script>"accomodation"</script>'), []);
  assert.deepEqual(more('<title>Vite + React</title><meta name="robots" content="noindex">').map((f) => f.id).slice(0, 2), ['noindex', 'title']); assert.deepEqual(more('<p>Hello</p>', { cut: true }), []);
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
