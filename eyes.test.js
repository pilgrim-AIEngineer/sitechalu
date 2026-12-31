// The queue in front of the browser (eyes.js). Cloudflare is played by a small stand-in with its real rules: one new browser every 20 seconds
// (here: 0.4), a browser that forgets nobody, and a day that can be used up.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Eyes } from './eyes.js'; import { edge } from './worker.js'; import { look } from './look.js';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
function cloud({ used = 0, gap = 400, work = 120, fail = [] } = {}) {
  const c = { used, runs: [], open: new Set(), opened: 0, closed: [], side: 0, most: 0, last: -1e9 };
  c.limits = async () => ({ activeSessions: [...c.open].map((id) => ({ id })), allowedBrowserAcquisitions: Date.now() - c.last >= gap ? 1 : 0, timeUntilNextAllowedBrowserAcquisition: Math.max(0, gap - (Date.now() - c.last)), usedBrowserTimeSeconds: c.used });
  c.script = async (code, o) => {
    const urls = JSON.parse(code.match(/Promise\.all\((\[\[.*?\]\])\.map/)[1]); c.runs.push({ urls: urls.map((u) => u[0]), ...o }); const bad = fail.shift(); if (bad) { if (o.sessionId) c.open.delete(o.sessionId); return new Response('', { status: bad }); }
    let id = o.sessionId; if (!id) { if (Date.now() - c.last < gap) return new Response('', { status: 429 }); c.last = Date.now(); id = `s${++c.opened}`; c.open.add(id); } else if (!c.open.has(id)) return new Response('', { status: 410 });
    c.most = Math.max(c.most, ++c.side); await pause(work); c.side--; return Response.json({ success: true, result: urls.map(([u]) => (/slow/.test(u) ? { no: 'slow' } : { words: 200, by: 0, cut: [], html: u })) }, { headers: { 'cf-browser-session-id': id } });
  };
  c.closeSession = async (id) => { c.open.delete(id); c.closed.push(id); return { status: 'closed' }; }; return c;
}
const start = (c) => { const e = new Eyes({}, { BROWSER: c }); return async (job) => (await e.fetch(new Request('https://eyes/', { method: 'POST', body: JSON.stringify(job) }))).json(); };

test('one visitor alone gets a browser at once, and it goes back at once', async () => {
  const c = cloud(), ask = start(c), r = await ask({ url: 'https://a.com/' }); assert.equal(r.html, 'https://a.com/'); await pause(20); assert.deepEqual([c.opened, c.closed, c.open.size], [1, ['s1'], 0]); assert.equal(c.runs[0].keepAlive, 10_000);
});
test('whoever comes meanwhile shares the next turn of the same browser, never the same moment', async () => {
  const c = cloud(), ask = start(c), all = []; for (let i = 0; i < 7; i++) { all.push(ask({ url: `https://${i}.com/` })); await pause(10); }
  const r = await Promise.all(all); assert.deepEqual(r.map((x) => x.html), [0, 1, 2, 3, 4, 5, 6].map((i) => `https://${i}.com/`));
  assert.deepEqual(c.runs.map((x) => x.urls.length), [1, 5, 1]); assert.deepEqual(c.runs.map((x) => x.sessionId), [undefined, 's1', 's1']); assert.equal(c.most, 1); await pause(20); assert.deepEqual([c.opened, c.open.size], [1, 0]);
});
test('after the browser went back, the next visitor waits for a new one', async () => {
  const c = cloud(), ask = start(c); await ask({ url: 'https://a.com/' }); const t = Date.now(), r = await ask({ url: 'https://b.com/' }); assert.equal(r.html, 'https://b.com/'); assert.ok(Date.now() - t > 200); assert.equal(c.opened, 2);
});
test('a browser that is gone, or was given to somebody faster, costs nobody the answer', async () => {
  for (const bad of [410, 429, 404]) { const c = cloud({ gap: 50, fail: [bad] }), r = await start(c)({ url: 'https://a.com/' }); assert.equal(r.words, 200, String(bad)); }
  const c = cloud({ gap: 50, fail: [0, 410] }), ask = start(c), one = ask({ url: 'https://1.com/' }); await pause(30); const r = await Promise.all([one, ask({ url: 'https://2.com/' }), ask({ url: 'https://3.com/' })]); assert.deepEqual(r.map((x) => x.words), [200, 200, 200]);
  const d = cloud({ fail: [500] }); assert.deepEqual(await start(d)({ url: 'https://a.com/' }), { no: 'status 500' }); assert.equal(d.runs.length, 1);
});
test('a slow page gets its own answer and does not touch the others', async () => {
  const c = cloud(), ask = start(c), first = ask({ url: 'https://0.com/' }); await pause(10); const r = await Promise.all([first, ask({ url: 'https://slow.com/' }), ask({ url: 'https://2.com/' })]); assert.deepEqual(r.map((x) => x.no ?? x.words), [200, 'slow', 200]);
});
test('near the end of the day only pages that need a browser get one, and the visitor hears when it is back', async () => {
  const late = start(cloud({ used: 500 })); assert.deepEqual(await late({ url: 'https://a.com/' }), { no: 'day' }); assert.equal((await late({ url: 'https://a.com/', must: true })).words, 200); assert.deepEqual(await start(cloud({ used: 599 }))({ url: 'https://a.com/', must: true }), { no: 'day' });
  const c = cloud({ used: 500 }), tell = {}; assert.equal(await look('https://a.com/', c, false, { queue: start(c), tell }), null); assert.equal(tell.day, true); assert.match(edge(null, null, true)[0].say, /used up for today\. It is back in about (an hour|\d+ hours)\./); assert.match(edge(null, null)[0].say, /just now/);
});
test('if the queue is out of order, a check still gets its look as before', async () => {
  const c = cloud(); c.script = async () => Response.json({ success: true, result: { words: 300, by: 0, cut: [] } }); assert.equal((await look('https://a.com/', c, false, { queue: async () => { throw new Error('down'); } })).words, 300);
  const e = new Eyes({}, { BROWSER: { limits: async () => { throw new Error('down'); } } }); assert.deepEqual(await (await e.fetch(new Request('https://eyes/', { method: 'POST', body: '{"url":"https://a.com/"}' }))).json(), { no: 'failed' });
});
