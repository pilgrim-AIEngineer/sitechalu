// One queue for everybody who has a page opened like a phone does.
// Cloudflare lends one new browser every 20 seconds and 600 seconds a day, and a browser that two checks use side by side loses the phone's size.
// So one browser is at work at a time. Whoever comes meanwhile waits, and the next turn opens all waiting pages together, each on a phone of its own.
// Nobody waits: the browser goes back at once, because every open second counts.
// It runs as a program of its own without an address (eyes.jsonc); the website calls it.
import { program } from './look.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), MANY = 5, PATIENCE = 30_000;

export class Eyes {
  constructor(state, env) { this.eyes = env.BROWSER; this.waiting = []; this.busy = false; this.session = null; }

  async fetch(req) {
    const job = await req.json();
    return Response.json(await new Promise((done) => { this.waiting.push({ ...job, done, end: Date.now() + PATIENCE }); this.work(); }));
  }

  async work() {
    if (this.busy) return; this.busy = true;
    try { while (this.waiting.length) await this.turn(); } catch (e) { console.error('queue:', e?.message); for (const j of this.waiting.splice(0)) j.done({ no: 'failed' }); } finally { this.busy = false; }
  }

  async turn() {
    const now = await this.eyes.limits(), used = now.usedBrowserTimeSeconds;
    // Near the end of the day only pages that cannot be read without a browser (must) still get one.
    this.waiting = this.waiting.filter((j) => { const no = used > (j.must ? 595 : 450) ? 'day' : Date.now() > j.end ? 'busy' : ''; if (no) j.done({ no }); return !no; });
    if (!this.waiting.length) return this.leave();
    if (!this.session && now.allowedBrowserAcquisitions < 1) return wait(Math.min(Math.max(now.timeUntilNextAllowedBrowserAcquisition, 300), 2500));
    const jobs = this.waiting.splice(0, MANY), old = this.session; let r = null;
    try { r = await this.eyes.script(program(jobs), { library: 'playwright', timeout: 45_000, ...(old ? { sessionId: old } : { keepAlive: 10_000 }) }); } catch (e) { console.warn('not opened:', e?.message); }
    const got = r?.ok ? (await r.json().catch(() => null))?.result : null; if (r?.ok) this.session = r.headers.get('cf-browser-session-id') ?? old;
    if (got) jobs.forEach((j, i) => j.done(got[i] ?? { no: 'failed' }));
    // The browser was gone, or somebody was faster: these pages go back to the front, as long as they have patience.
    else if (old || [404, 410, 429].includes(r?.status)) { this.session = null; this.waiting.unshift(...jobs); await wait(300); } else jobs.forEach((j) => j.done({ no: `status ${r?.status}` }));
    if (!this.waiting.length) await this.leave();
  }

  async leave() { const id = this.session; this.session = null; if (id) await this.eyes.closeSession(id).catch(() => {}); }
}

export default { fetch: () => new Response('Not found', { status: 404 }) };
