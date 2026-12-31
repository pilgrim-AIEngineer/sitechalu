import http from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { BadInput, check } from './check.js';

const PORT = Number(process.env.PORT) || 3000;
const pub = new URL('./public/', import.meta.url);
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/robots.txt': ['robots.txt', 'text/plain; charset=utf-8'],
  '/example.json': ['example.json', 'application/json; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/sitemap.xml': ['sitemap.xml', 'application/xml; charset=utf-8'],
  '/share.jpg': ['share.jpg', 'image/jpeg'],
  '/anek-latin.woff2': ['anek-latin.woff2', 'font/woff2'],
  '/font-licence.txt': ['font-licence.txt', 'text/plain; charset=utf-8'],
  '/sample-report-en.pdf': ['sample-report-en.pdf', 'application/pdf'],
  '/sample-report-en.jpg': ['sample-report-en.jpg', 'image/jpeg'],
  '/sample-report-in.jpg': ['sample-report-in.jpg', 'image/jpeg'],
};
for (const n of readdirSync(new URL('art/', pub))) if (n.endsWith('.webp')) files[`/art/${n}`] = [`art/${n}`, 'image/webp'];
for (const k of Object.keys(files)) files[k].push(readFileSync(new URL(files[k][0], pub)));

const safe = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
const json = (res, code, body, extra = {}) => { res.writeHead(code, { ...safe, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }); res.end(JSON.stringify(body)); };

// Nothing about a visitor or a checked address is written to disk or logged.
const WINDOW = 10 * 60_000; const PER_VISITOR = 12; const PER_ALL = 300; const AT_ONCE = 8;
let hits = new Map(); let total = 0; let running = 0;
setInterval(() => { hits = new Map(); total = 0; }, WINDOW).unref();
const cache = new Map();

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { return json(res, 400, { error: 'Bad request' }); }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed' }, { allow: 'GET, HEAD' });
  if (url.pathname === '/health') return json(res, 200, { ok: true });
  if (url.pathname === '/api/check') {
    const who = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim() || req.socket.remoteAddress;
    const n = (hits.get(who) ?? 0) + 1; hits.set(who, n); total++;
    if (n > PER_VISITOR || total > PER_ALL) return json(res, 429, { error: 'Too many checks just now. Please try again in 10 minutes.' }, { 'retry-after': '600' });
    if (running >= AT_ONCE) return json(res, 503, { error: 'Busy right now. Please try again in a few seconds.' }, { 'retry-after': '5' });
    running++;
    try {
      const key = (url.searchParams.get('site') ?? '').trim().toLowerCase();
      const old = cache.get(key);
      if (old && Date.now() - old.at < 60_000) return json(res, 200, old.r);
      const r = await check(key);
      if (cache.size > 500) cache.clear();
      cache.set(key, { at: Date.now(), r });
      json(res, 200, r);
    } catch (e) {
      if (e instanceof BadInput) json(res, 400, { error: e.message });
      else { console.error('check failed:', e?.name); json(res, 500, { error: 'The check failed on our side. Please try again.' }); }
    } finally { running--; }
    return;
  }
  const f = files[url.pathname];
  if (!f) return json(res, 404, { error: 'Not found' });
  res.writeHead(200, { ...safe, 'content-type': f[1], 'cache-control': 'public, max-age=300' });
  res.end(req.method === 'HEAD' ? undefined : f[2]);
});
server.requestTimeout = 15_000;
server.listen(PORT, '0.0.0.0', () => console.log('listening on', PORT));
