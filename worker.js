// The same check, run at Cloudflare. Pages are served by Cloudflare itself; only /api/check reaches this code.
// Nothing about a visitor or a checked address is stored, except the answer for one minute.
import { BadInput, frame, isPublic, judge, parseHost } from './check.js';
import { look } from './look.js';
import { more, oldYear, shared } from './more.js';
import { SAY, atCloudflare, dial, quantum } from './quantum.js';

const MAX = 500_000, AGENT = 'Mozilla/5.0 (compatible; Ewoosh-check/1.0; +https://ewoosh.site/)';
const say = (code, body, extra = {}) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra } });
// A worker cannot open its own addresses, so it must not judge them.
const mine = (host, own) => host === own || /(^|\.)ewoosh\.site$|(^|\.)sitechalu\.workers\.dev$/.test(host);
const fault = (kind) => Object.assign(new Error(kind), { kind });

// Asked over the web, because a name may point at a private address, or at nothing.
export async function lookup(host, get = fetch) {
  const one = async (type, n) => { const r = await get(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(6000) }), d = await r.json(); if (![0, 3].includes(d.Status)) throw fault('ourside'); return { status: d.Status, ips: (d.Answer ?? []).filter((a) => a.type === n).map((a) => a.data) }; };
  let a, b; try { [a, b] = await Promise.all([one('A', 1), one('AAAA', 28)]); } catch { throw fault('ourside'); }
  const ips = [...a.ips, ...b.ips]; if (!ips.length) throw fault(a.status === 3 ? 'nodomain' : 'noaddress'); if (!ips.every(isPublic)) throw fault('private'); return ips;
}
async function read(res) {
  if (!res.body) return { body: '', cut: false }; const r = res.body.getReader(), parts = []; let size = 0;
  while (size < MAX) { const { done, value } = await r.read(); if (done) break; parts.push(value); size += value.length; } r.cancel().catch(() => {});
  const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return { body: new TextDecoder().decode(all), cut: size >= MAX };
}
async function visit(start, own, get, wait = 20_000) {
  let url = new URL(start); const tls = [];
  for (let i = 0; i < 6; i++) {
    if (mine(url.hostname, own)) throw fault('redirect'); const ips = await lookup(url.hostname, get), t0 = Date.now(), secure = url.protocol === 'https:'; let res;
    try { res = await get(url.href, { redirect: 'manual', headers: { 'user-agent': AGENT, accept: 'text/html,*/*;q=0.5' }, signal: AbortSignal.timeout(wait) }); } catch (e) { throw fault(/timeout|abort/i.test(e?.name + e?.message) ? 'timeout' : secure && /certificate|tls|ssl/i.test(e?.message) ? 'certificate' : 'connect'); }
    // 525 and 526 are Cloudflare's own words for "the certificate did not hold".
    if (secure && [525, 526].includes(res.status)) { res.body?.cancel().catch(() => {}); throw fault('certificate'); }
    // Cloudflare answers with 520 to 530 for every server a worker cannot reach. Only where it really delivers the website do visitors see that too.
    // Anywhere else it means that we were not let in, which some banks and offices do to everything that comes from a data centre.
    if (res.status >= 520 && res.status <= 530 && !(await atCloudflare(ips, get))) { res.body?.cancel().catch(() => {}); throw fault([522, 524].includes(res.status) ? 'timeout' : 'connect'); }
    if (secure) tls.push({ ok: true, error: '', until: null });
    const to = res.headers.get('location'); if (res.status >= 300 && res.status < 400 && to) { let next; try { next = new URL(to, url); parseHost(next.hostname); } catch { throw fault('redirect'); } if (!/^https?:$/.test(next.protocol) || next.port || next.username || next.password) throw fault('redirect'); res.body?.cancel().catch(() => {}); url = next; continue; }
    const ms = Date.now() - t0, type = res.headers.get('content-type') ?? 'text/html'; return { status: res.status, ms, tls, url, ips, ...(/html|text\/plain/i.test(type) ? await read(res) : { body: '', cut: false }), type };
  }
  throw fault('loop');
}
const SHUT = { private: 'That address points inside a private network, so visitors cannot reach it.', nodomain: 'This address does not exist. The domain may have expired, or there is a spelling mistake.', noaddress: 'The domain exists but is not connected to any website.' };
const UNSURE = { ourside: 'We could not look up this address just now. This says nothing about your site. Please try again.', loop: 'The website kept sending our checker from page to page. Please open it yourself to see if visitors get through.', redirect: 'The website sends visitors to an address we cannot follow. Please open it yourself.', timeout: 'The website did not answer us in time. It may be down or very slow, or it may turn away automatic checks like ours. Please open it yourself to see.', connect: 'We could not connect to the website. It may be down, or it may turn away automatic checks like ours. Please open it yourself to see.' };

export async function check(raw, { own = '', get = fetch, send = dial, eyes = null, queue = null } = {}) {
  const host = parseHost(raw); if (mine(host, own)) throw new BadInput('That is this website. Type the address of yours.');
  const attempt = async (h) => { try { return { ...(await visit(`https://${h}/`, own, get)), startedSecure: true }; } catch (e) { if (!['certificate', 'connect', 'timeout'].includes(e.kind)) throw e; let p; try { p = await visit(`http://${h}/`, own, get, e.kind === 'timeout' ? 8000 : 20_000); } catch (e2) { throw e2.kind && e2.kind !== 'certificate' ? e2 : e; } return { ...p, startedSecure: false, badCert: e.kind === 'certificate' }; } };
  let page, first; try { page = await attempt(host); } catch (e) { first = e; }
  if (!page && ['nodomain', 'noaddress'].includes(first.kind)) { const other = host.startsWith('www.') ? host.slice(4) : `www.${host}`; try { page = await attempt(other); page.only = other; } catch { /* keep the first answer */ } }
  if (!page) { const k = first.kind ?? 'connect'; return k === 'certificate' ? { host, verdict: 'warn', findings: [{ level: 'warn', id: 'certificate', say: 'The security certificate is not accepted. Many visitors will see a warning page before your website.' }] } : SHUT[k] ? { host, verdict: 'shut', findings: [{ level: 'bad', id: 'opens', say: SHUT[k] }] } : { host, verdict: 'unsure', findings: [{ level: 'unknown', id: 'opens', say: UNSURE[k] ?? UNSURE.connect }] }; }
  // One slow answer can be bad luck, so a slow site is timed once more and gets the better of the two.
  if (page.ms > 4000 && page.status < 400) try { page.ms = Math.min(page.ms, (await visit(page.url.href, own, get)).ms); } catch { /* keep the first time */ }
  let findings = judge(page); const opens = findings.find((f) => f.id === 'opens'), html = opens?.level === 'good' && /html/i.test(page.type) && page.body.length > 200;
  // Seen like a phone shows it. If the website sent only an empty frame, the finished page is judged in its place.
  const sent = page.body, empty = html && frame(page), tell = {}, phone = html ? await look(page.url.href, eyes, empty, { queue, tell }) : null, whole = empty ? phone?.html : sent; if (empty && phone) { page.looked = true; if (phone.words >= 60) page.body = whole; findings = judge(page); }
  if (page.badCert) findings = findings.filter((f) => f.id !== 'certificate').concat({ level: 'warn', id: 'certificate', say: 'The security certificate is not accepted. Many visitors will see a warning page before your website.' });
  if (page.only) findings.push({ level: 'warn', id: 'www', say: `${host} does not work, only ${page.only} does. People who type the other one see an error.` });
  // What Google shows is known only from the finished page. If nobody could look at it, nothing is said about that.
  const read = whole && html ? more(whole, { cut: page.cut || whole.length >= 400_000, host: page.url.hostname }) : []; if (html) findings.push(...read, ...shared(sent, { cut: page.cut, named: read.some((f) => f.id === 'title') }));
  if (html && eyes && !findings.some((f) => f.id === 'frame')) findings = findings.filter((f) => f.id !== 'phone' || f.level !== 'good').concat(edge(phone, findings.find((f) => f.id === 'phone'), tell.day));
  if (phone?.silent) findings.push({ level: 'tip', id: 'privacy', say: 'Your page asks for an email address or phone number, but we saw no word about what happens to it. Say it in one sentence beside the form.' });
  // The year is read only from the finished page: many pages fill it in by themselves.
  const old = phone?.foot && oldYear(phone.foot); if (old) findings.push(old);
  // Last, because it is the least urgent. Good news stands beside the certificate, which is about the same lock.
  if (opens?.level === 'good' && page.url.protocol === 'https:' && !page.badCert) {
    const line = SAY[await quantum(page.url.hostname, send) ?? (await atCloudflare(page.ips, get) ? 'edge' : '')]; if (line) findings.splice(line[0] === 'good' ? findings.findIndex((f) => f.id === 'certificate') + 1 : findings.length, 0, { level: line[0], id: 'quantum', say: line[1] });
  }
  const rank = { bad: 0, warn: 1, unknown: 2, tip: 3, good: 4 }; findings.sort((a, b) => rank[a.level] - rank[b.level]); const has = (l) => findings.some((f) => f.level === l);
  return { host, verdict: has('bad') ? 'shut' : findings.some((f) => f.level === 'unknown' && f.id !== 'phone') ? 'unsure' : has('warn') ? 'warn' : 'open', findings, ...(phone?.pic && { pic: phone.pic }) };
}

// Our browser time starts fresh at midnight, UTC.
const tomorrow = (now = Date.now()) => { const h = Math.round((864e5 - now % 864e5) / 36e5); return h < 2 ? 'an hour' : `${h} hours`; };
// Dragged sideways by a few pixels is nothing a visitor notices.
export function edge(phone, set, day) {
  if (!phone && day) return [{ level: 'unknown', id: 'phone', say: `Our free phone browser is used up for today. It is back in about ${tomorrow()}. Until then, please look at your page on your own phone.` }];
  if (!phone || phone.by === null) return [{ level: 'unknown', id: 'phone', say: 'We could not open your page like a phone does just now. Please look at it on your own phone.' }];
  const { by, cut } = phone;
  const of = cut.some((x) => x.words) ? cut.filter((x) => x.words) : cut, { name } = of.find((x) => x.name.length > 2 && x.name.length <= 40) ?? of.find((x) => x.name) ?? { name: '' };
  if (by > 8 && of.length) return [{ level: 'warn', id: 'edge', say: `On a phone, the edge of the screen cuts off ${of[0].words ? 'words' : 'a button'}${name ? `, for example "${name.slice(0, 40)}"` : ''}.` }];
  if (by > 8) return [{ level: 'tip', id: 'edge', say: 'On a phone, the page can be dragged sideways and shows an empty strip. No words are cut off, but it looks unfinished.' }];
  return set?.level === 'good' ? [{ level: 'good', id: 'phone', say: 'The page fits the screen of a phone.' }] : [];
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url); if (url.pathname !== '/api/check') return env.ASSETS ? env.ASSETS.fetch(req) : say(404, { error: 'Not found' });
    if (req.method !== 'GET') return say(405, { error: 'Method not allowed' }, { allow: 'GET' }); if (/^(cross-site|same-site)$/.test(req.headers.get('sec-fetch-site') ?? '')) return say(403, { error: 'Please use the form on our own page.' });
    const who = req.headers.get('cf-connecting-ip') ?? 'local'; const room = env.LIMIT ? await env.LIMIT.limit({ key: who }).catch(() => ({ success: true })) : { success: true }; if (!room.success) return say(429, { error: 'Too many checks just now. Please try again in a minute.' }, { 'retry-after': '60' });
    try {
      const host = parseHost(url.searchParams.get('site')), key = new Request(`https://cache.local/check/${host}`), old = await caches.default.match(key).catch(() => null); if (old) return say(200, await old.json());
      const queue = env.EYES && ((job) => env.EYES.get(env.EYES.idFromName('phone')).fetch('https://eyes/', { method: 'POST', body: JSON.stringify(job) }).then((r) => r.json()));
      const r = await check(host, { own: url.hostname, eyes: env.BROWSER, queue }); if (!r.findings.some((f) => f.level === 'unknown')) ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(r), { headers: { 'cache-control': 'max-age=60' } })).catch(() => {})); return say(200, r);
    } catch (e) { if (e instanceof BadInput) return say(400, { error: e.message }); console.error('check failed:', e?.name); return say(500, { error: 'The check failed on our side. Please try again.' }); }
  },
};
