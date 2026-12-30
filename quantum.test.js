import assert from 'node:assert/strict';
import test from 'node:test';
import { check } from './worker.js';
import { answer, atCloudflare, greeting, PQ, quantum } from './quantum.js';

// First answers of four real servers, recorded on 30 December 2026. They hold only random numbers, no name.
const bytes = (hex) => Uint8Array.from(hex.match(/../g), (x) => parseInt(x, 16));
const READY = bytes('1603030058020000540303cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c203873a2dd050e6c1613a186e83b13151c7ae6675819c5a19cf091ff1db56e716c130100000c002b000203040033000211ec');
const REFUSED = bytes('15030300020228');
const CURRENT = bytes('1603030058020000540303cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c209fe54524f84f77253d146445a8f52688a95e83b9aaec727aca0fe85e414960b8130100000c002b0002030400330002001d');
const OLDER = bytes('160303005b020000570303676ee4ae863cbc4b2bf4a21a20d9c6d81323dffdf92b441b812efc56dcc39063206258e4f2b79d58d74b204ac01ee5005fe2f1cd509a5d68b4ab0b6860ee75506fc03000000fff01000100000b0002010000170000');
const WARNING = bytes('15030100020170');
const join = (...a) => Uint8Array.from(a.flatMap((x) => [...x]));
// A made-up server: what it says to the strict question and to the ordinary one.
const server = (strict, ordinary, asked = []) => Object.assign(async (host, hello) => { asked.push(host); const r = asked.length === 1 ? strict : ordinary; if (r instanceof Error) throw r; return r; }, { asked });

test('the greeting is complete and names the website', () => {
  for (const old of [false, true]) { const g = greeting('hotel.com', { groups: [PQ], old }), size = (i) => (g[i] << 8) | g[i + 1]; assert.equal(g[0], 22); assert.equal(size(3), g.length - 5); assert.equal(size(7), g.length - 9); assert.ok(new TextDecoder().decode(g).includes('hotel.com')); }
});
test('the four kinds of server are told apart', async () => {
  assert.equal(await quantum('a.com', server(READY)), 'ready'); assert.equal(await quantum('a.com', server(REFUSED, CURRENT)), 'not yet'); assert.equal(await quantum('a.com', server(REFUSED, OLDER)), 'old'); assert.equal(await quantum('a.com', server(REFUSED, REFUSED)), null);
});
test('a server that knows only the ordinary key is never called ready', async () => { assert.equal(await quantum('a.com', server(CURRENT, CURRENT)), 'not yet'); assert.equal(await quantum('a.com', server(OLDER, OLDER)), 'old'); });
test('a warning before the greeting changes nothing', async () => { assert.equal(await quantum('a.com', server(join(WARNING, READY))), 'ready'); assert.equal(await quantum('a.com', server(REFUSED, join(WARNING, WARNING, OLDER))), 'old'); });
test('silence, noise and half answers say nothing', async () => {
  for (const x of [new Uint8Array(0), new TextEncoder().encode('HTTP/1.1 400 Bad Request'), READY.subarray(0, 40), WARNING, new Uint8Array(3000).fill(21), new Uint8Array(3000).fill(22), new Error('refused')]) assert.equal(await quantum('a.com', server(x, x)), null);
  assert.equal(answer(READY.subarray(0, 40)), null); assert.equal(answer(WARNING), null);
});

const page = '<title>Hotel Ganga</title><meta name="description" content="Rooms by the river"><meta property="og:image" content="a.jpg"><meta name="viewport" content="width=device-width"><script type="application/ld+json">{}</script><p>Rooms, food and boat rides in Varanasi, a short walk from the main ghat. Book your stay with us any day.</p>';
const web = (answers, network = '15133') => async (url) => { const u = new URL(url), type = u.searchParams.get('type'); if (u.hostname === 'cloudflare-dns.com') return Response.json({ Status: 0, Answer: type === 'A' ? [{ type: 1, data: '93.184.216.34' }] : type === 'TXT' && u.searchParams.get('name') === '34.216.184.93.origin.asn.cymru.com' ? [{ type: 16, data: `"${network} | 93.184.216.0/24 | US | arin | 2008-06-02"` }] : [] }); const a = answers[url]; if (!a) throw new Error('refused'); return new Response(a.body ?? '', { status: a.status ?? 200, headers: { 'content-type': 'text/html', ...a.headers } }); };
const line = (r) => r.findings.find((f) => f.id === 'quantum');

test('the result stands in the check, and never counts as a fault', async () => {
  const get = web({ 'https://a.com/': { body: page } });
  const yes = await check('a.com', { get, send: server(READY) }); assert.equal(line(yes).level, 'good'); assert.equal(yes.verdict, 'open'); assert.equal(yes.findings[yes.findings.findIndex((f) => f.id === 'certificate') + 1].id, 'quantum');
  for (const [a, b] of [[REFUSED, CURRENT], [REFUSED, OLDER]]) { const no = await check('a.com', { get, send: server(a, b) }); assert.equal(line(no).level, 'tip'); assert.equal(no.verdict, 'open'); }
  assert.equal(line(await check('a.com', { get, send: server(new Error('x'), new Error('x')) })), undefined);
});
test('the server that finally answers is asked, not the address that was typed', async () => { const send = server(READY); await check('a.com', { get: web({ 'https://a.com/': { status: 301, headers: { location: 'https://www.a.com/' } }, 'https://www.a.com/': { body: page } }), send }); assert.deepEqual(send.asked, ['www.a.com']); });
const shut = () => server(new Error('cannot connect'), new Error('cannot connect'));
test('websites in Cloudflare\'s network cannot be asked, and are known by their network', async () => {
  for (const n of ['13335', '209242', '64500 13335']) assert.match(line(await check('a.com', { get: web({ 'https://a.com/': { body: page } }, n), send: shut() })).say, /Cloudflare/, n);
  for (const n of ['15133', '133350', '']) assert.equal(line(await check('a.com', { get: web({ 'https://a.com/': { body: page } }, n), send: shut() })), undefined, n);
  assert.equal(await atCloudflare(['2606:4700::1'], null), false); assert.equal(await atCloudflare(['1.2.3.4'], async () => { throw new Error('x'); }), false);
});
test('a website without a lock is not asked', async () => { const send = server(READY); assert.equal(line(await check('a.com', { get: web({ 'http://a.com/': { body: page } }), send })), undefined); assert.equal(send.asked.length, 0); });
test('a header that only looks like Cloudflare is not believed', async () => { const send = server(REFUSED, CURRENT), r = await check('a.com', { get: web({ 'https://a.com/': { body: page, headers: { server: 'cloudflare', 'cf-ray': '1' } } }), send }); assert.match(line(r).say, /^Not ready/); assert.equal(send.asked.length, 2); });
