import assert from 'node:assert/strict';
import test from 'node:test';
import { frame, judge } from './check.js';
import { look } from './look.js';
import { check, edge } from './worker.js';
import { shared } from './more.js';

const words = 'We mend bicycles in our small workshop by the river, every day from nine to six, and lend you one meanwhile.';
const shell = '<!doctype html><title>Workshop</title><meta name="viewport" content="width=device-width"><meta name="description" content="Bicycles"><div id="root"></div><script src="/app.js"></script>' + ' '.repeat(100);
const get = (body) => async (url) => (url.includes('dns-query') ? Response.json({ Status: 0, Answer: url.includes('AAAA') ? [] : [{ type: 1, data: '93.184.216.34' }] }) : new Response(body, { headers: { 'content-type': 'text/html' } }));
const FREE = { activeSessions: [], allowedBrowserAcquisitions: 1, timeUntilNextAllowedBrowserAcquisition: 0, usedBrowserTimeSeconds: 10 };
// A made-up browser: what limits() says, one answer after the other, and what each run gives back.
const eyes = (runs, limits = [FREE]) => { const e = { asked: [], limits: async () => (limits.length > 1 ? limits.shift() : limits[0]), script: async (code, o) => { e.asked.push(o); const x = runs.shift(); return typeof x === 'number' ? new Response('{}', { status: x }) : Response.json({ success: true, result: x }); } }; return e; };
const page = (html, more = {}) => ({ by: 0, cut: [], words: 200, html, ...more }), line = (r, id) => r.findings.find((f) => f.id === id);
const run = (body, e) => check('shop.com', { get: get(body), send: async () => null, eyes: e });

test('an empty frame is never called fine', async () => {
  const r = await run(shell, null); assert.equal(r.verdict, 'unsure'); assert.equal(line(r, 'frame').level, 'unknown'); assert.equal(line(r, 'hacked'), undefined); assert.equal(line(r, 'opens').say, 'Your website answers.');
  assert.equal(frame({ status: 200, body: `<p>${words}</p><script></script>` }), false); assert.equal(frame({ status: 200, body: '<p>Soon</p>' }), false); assert.equal(frame({ status: 200, body: shell, cut: true }), false);
});
test('with the browser, the finished page is judged, but the preview still depends on what was sent', async () => {
  const done = `<html><head><title>Workshop</title><meta name="viewport" content="width=device-width"><meta name="description" content="Bicycles"><meta property="og:image" content="late.jpg"></head><body><p>${words}</p><a href="https://wa.me/9876543210">Chat</a><p>We are in Varanasi, India.</p></body></html>`;
  const e = eyes([page(done)]), r = await run(shell, e); assert.equal(r.verdict, 'shut'); assert.match(line(r, 'whatsapp').say, /no country code/); assert.equal(line(r, 'preview').level, 'tip'); assert.equal(r.findings.filter((f) => f.id === 'preview').length, 1); assert.equal(line(r, 'frame'), undefined); assert.equal(line(r, 'phone').say, 'The page fits the screen of a phone.'); assert.equal(e.asked[0].sessionId, undefined);
  const bare = await run(shell, eyes([page('<html></html>', { words: 5 })])); assert.equal(bare.verdict, 'unsure'); assert.match(line(bare, 'frame').say, /showed almost no words/);
});
test('a page that was not seen on a phone is not called fine there, and the rest still counts', async () => {
  const none = eyes([], [{ ...FREE, usedBrowserTimeSeconds: 600 }]), r = await run(`${shell}<p>${words}</p>`, none); assert.equal(r.verdict, 'open'); assert.deepEqual(r.findings.filter((f) => f.id === 'phone').map((f) => f.level), ['unknown']);
  const f = await run(shell, none); assert.equal(f.verdict, 'unsure'); assert.equal(f.findings.filter((x) => x.level === 'unknown').length, 1); assert.equal(line(await run(`${shell}<p>${words}</p>`, null), 'phone').level, 'good');
});
test('the building tool\'s picture and a form without a word about it are named', async () => {
  const body = `${shell}<meta property="og:image" content="https://lovable.dev/opengraph-image-p98pqg.png"><p>${words}</p>`, r = await run(body, eyes([page('', { silent: true })]));
  assert.equal(line(r, 'preview').level, 'warn'); assert.match(line(r, 'preview').say, /building tool's picture/); assert.equal(line(r, 'privacy').level, 'tip'); assert.equal(r.findings.filter((f) => f.id === 'preview').length, 1);
  const own = await run(body.replace('https://lovable.dev/opengraph-image-p98pqg.png', 'https://shop.com/opengraph-image.png'), eyes([page('', { silent: false })])); assert.equal(line(own, 'preview'), undefined); assert.equal(line(own, 'privacy'), undefined); assert.equal(own.verdict, 'open');
});
test('an old year at the bottom is an idea, read only from the finished page', async () => {
  const body = `${shell}<p>${words}</p><p>© 2019 Workshop</p>`, now = new Date().getFullYear(), seen = await run(body, eyes([page('', { foot: '© 2019 Workshop' })])), good = await run(body, eyes([page('', { foot: `© ${now} Workshop` })])), blind = await run(body, null);
  assert.equal(line(seen, 'year').level, 'tip'); assert.match(line(seen, 'year').say, /still says 2019/); assert.equal(line(good, 'year'), undefined); assert.equal(line(blind, 'year'), undefined);
});
test('a shared link is judged by what was sent, and Google only by the finished page', async () => {
  const sent = shell.replace('<title>Workshop</title>', '<title>Lovable App</title>'), done = page(`<html><head><title>Bicycle workshop</title><meta name="description" content="We mend bicycles"></head><body><p>${words}</p></body></html>`);
  const says = (r, id) => r.findings.filter((f) => f.id === id).map((f) => f.say);
  // The scripts replace the title in time for Google, but not for WhatsApp.
  const seen = await run(sent, eyes([done])); assert.deepEqual(says(seen, 'title'), []); assert.deepEqual(says(seen, 'preview'), ['When your link is shared, WhatsApp shows the building tool\'s words, not yours: "Lovable App".']);
  // Nobody could look: nothing is claimed about Google.
  const blind = await run(sent, null); assert.deepEqual(says(blind, 'title'), []); assert.deepEqual(says(blind, 'description'), []); assert.equal(says(blind, 'preview').length, 1); assert.equal(blind.verdict, 'unsure');
  // One title without lines of its own for shared links is one fault, not two.
  const still = await run(sent, eyes([page(`<html><head><title>Lovable App</title></head><body><p>${words}</p></body></html>`)])); assert.equal(says(still, 'title').length, 1); assert.match(says(still, 'preview')[0], /^Set a photo/);
  const all = shared('<title>Shop</title><meta property="og:title" content="Lovable App"><meta property="og:image" content="https://lovable.dev/opengraph-image-p98pqg.png">'); assert.equal(all[0].say, 'When your link is shared, WhatsApp shows the building tool\'s picture and words, not yours: "Lovable App".');
  assert.deepEqual(shared('<title>Shop</title><meta property="og:image" content="/me.jpg">'), []); assert.deepEqual(shared('<title>Shop</title>', { cut: true }), []);
});
test('an ordinary page is judged by what was sent, not by what others add to it later', async () => {
  const r = await run(`${shell}<p>${words}</p>`, eyes([page(`<p>${words}</p><p>online casino</p>`)])); assert.equal(line(r, 'hacked').level, 'good'); assert.equal(r.verdict, 'open');
});
test('the picture of the page comes along with the answer, and a website that turns us away is not looked at', async () => {
  const pic = { jpg: '/9j/', side: '', beyond: 0, box: null }, r = await run(`${shell}<p>${words}</p>`, eyes([page('', { pic })])); assert.deepEqual(r.pic, pic); assert.ok(!('pic' in await run(`${shell}<p>${words}</p>`, null)));
  const e = eyes([page('')]), shut = await run('<!doctype html><title>One moment, please...</title><h1>Please wait while your request is being verified...</h1>' + ' '.repeat(200), e); assert.equal(shut.verdict, 'unsure'); assert.equal(e.asked.length, 0); assert.deepEqual(shut.findings.map((f) => f.id), ['opens', 'certificate']);
});
test('what the edge of a phone cuts off is said in words a visitor understands', () => {
  const say = (by, cut) => edge({ by, cut }, { level: 'good' })[0]; assert.equal(say(0, []).level, 'good'); assert.equal(say(8, []).level, 'good'); assert.equal(say(40, []).level, 'tip');
  assert.equal(say(40, [{ words: false, name: 'Chat' }, { words: true, name: 'Our prices' }]).say, 'On a phone, the edge of the screen cuts off words, for example "Our prices".');
  assert.equal(say(40, [{ words: false, name: '' }]).say, 'On a phone, the edge of the screen cuts off a button.'); assert.deepEqual(edge({ by: 0, cut: [] }, { level: 'warn' }), []);
  for (const none of [null, { by: null, cut: [] }]) assert.equal(edge(none, { level: 'good' })[0].level, 'unknown');
});
test('it shares an open browser, tries again when that one closes, and gives up in time', async () => {
  const busy = { ...FREE, allowedBrowserAcquisitions: 0, timeUntilNextAllowedBrowserAcquisition: 600 }, open = { ...busy, activeSessions: [{ sessionId: 'abc' }] };
  const a = eyes([page('x')], [open]); assert.equal((await look('https://a.com/', a)).words, 200); assert.equal(a.asked[0].sessionId, 'abc'); assert.equal(a.asked[0].keepAlive, undefined);
  const b = eyes([{ no: 'Target page, context or browser has been closed' }, 410, page('x')], [open, open, FREE]); assert.equal((await look('https://a.com/', b)).words, 200); assert.equal(b.asked.length, 3); assert.equal(b.asked[2].keepAlive, 10_000);
  const c = eyes([], [busy]), t = Date.now(); assert.equal(await look('https://a.com/', c), null); assert.equal(c.asked.length, 0); assert.ok(Date.now() - t < 8000);
});
test('the last minutes of the day are kept for pages that need them, and a refusal is not repeated', async () => {
  const late = { ...FREE, usedBrowserTimeSeconds: 500 }; assert.equal(await look('https://a.com/', eyes([page('x')], [late])), null); assert.equal((await look('https://a.com/', eyes([page('x')], [late]), true)).words, 200); assert.equal(await look('https://a.com/', eyes([page('x')], [{ ...FREE, usedBrowserTimeSeconds: 600 }]), true), null);
  for (const x of [{ no: 'turned away' }, 422, 500]) { const e = eyes([x, page('x')]); assert.equal(await look('https://a.com/', e), null); assert.equal(e.asked.length, 1); } assert.equal(await look('https://a.com/', { ...eyes([]), limits: async () => { throw new Error('down'); } }), null); assert.equal(await look('https://a.com/', undefined), null);
});
