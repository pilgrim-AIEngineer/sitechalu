// Looks at one public website the way a visitor would and reports what is wrong.
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { domainToASCII } from 'node:url';
import { scan } from './scan.js';

const MAX_BYTES = 600_000;
const HOP_MS = 22_000; // Cloudflare needs about 20 s to report that a hosting server is unreachable
const TOTAL_MS = 32_000;

const blocked = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) blocked.addSubnet(a, n, 'ipv6');
const global6 = new net.BlockList();
global6.addSubnet('2000::', 3, 'ipv6');

export function isPublic(ip) {
  const f = net.isIP(ip);
  if (f === 4) return !blocked.check(ip, 'ipv4');
  if (f === 6) return global6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
  return false;
}

export class BadInput extends Error {}

export function parseHost(raw) {
  let s = String(raw ?? '').trim();
  if (!s || s.length > 300) throw new BadInput('Type a website address, like yourhotel.com');
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  let u;
  try { u = new URL(s); } catch { throw new BadInput('That does not look like a website address'); }
  const h = domainToASCII(u.hostname).toLowerCase().replace(/\.$/, '');
  if (u.port || u.username || u.password) throw new BadInput('Type only the address, like yourhotel.com');
  if (net.isIP(h) || h.startsWith('[') || !/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(h)) throw new BadInput('That does not look like a website address');
  if (/\.(local|internal|localhost|test|example|invalid|onion|lan|home|corp|arpa)$/.test(h)) throw new BadInput('That address is not on the public internet');
  return h;
}

async function resolve(host) {
  const r = await Promise.allSettled([dns.resolve4(host), dns.resolve6(host)]);
  const ips = r.flatMap((x) => (x.status === 'fulfilled' ? x.value : []));
  if (!ips.length) {
    const missing = r.every((x) => x.reason?.code === 'ENOTFOUND');
    throw Object.assign(new Error('dns'), { kind: missing ? 'nodomain' : 'noaddress' });
  }
  // One private answer is enough to refuse: a name must not mix public and private addresses.
  if (!ips.every(isPublic)) throw Object.assign(new Error('private'), { kind: 'private' });
  return ips[0];
}

function hop(url, ip, deadline) {
  return new Promise((ok, fail) => {
    const secure = url.protocol === 'https:';
    const started = Date.now();
    const left = Math.min(HOP_MS, deadline - started);
    if (left < 500) return fail(Object.assign(new Error('timeout'), { kind: 'timeout' }));
    const family = net.isIP(ip);
    const req = (secure ? https : http).request({
      host: url.hostname, servername: secure ? url.hostname : undefined, port: secure ? 443 : 80,
      path: url.pathname + url.search, method: 'GET', agent: false,
      // Connect to the address that was checked, so a second DNS answer cannot redirect us.
      lookup: (_h, o, cb) => (o.all ? cb(null, [{ address: ip, family }]) : cb(null, ip, family)),
      rejectUnauthorized: false,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; Ewoosh-check/1.0)', accept: 'text/html,*/*;q=0.5', 'accept-encoding': 'identity' },
    });
    const timer = setTimeout(() => req.destroy(Object.assign(new Error('timeout'), { kind: 'timeout' })), left);
    const end = (fn, v) => { clearTimeout(timer); fn(v); };
    req.on('error', (e) => end(fail, e));
    req.on('response', (res) => {
      const out = { status: res.statusCode, location: res.headers.location, ms: Date.now() - started, body: '', tls: null };
      if (secure) {
        const c = res.socket.getPeerCertificate();
        out.tls = { ok: res.socket.authorized, error: String(res.socket.authorizationError?.code ?? res.socket.authorizationError ?? ''), until: c?.valid_to ? new Date(c.valid_to) : null };
      }
      const parts = []; let size = 0;
      const done = () => { out.body = Buffer.concat(parts).toString('utf8'); end(ok, out); };
      res.on('data', (d) => { parts.push(d); size += d.length; if (size > MAX_BYTES) { res.removeAllListeners(); res.on('error', () => {}); req.destroy(); done(); } });
      res.on('end', done);
      res.on('error', (e) => end(fail, e));
    });
    req.end();
  });
}

async function visit(start, deadline) {
  let url = new URL(start); const tls = [];
  for (let i = 0; i < 6; i++) {
    const r = await hop(url, await resolve(url.hostname), deadline);
    if (r.tls) tls.push(r.tls);
    if (r.status >= 300 && r.status < 400 && r.location) {
      let next;
      try { next = new URL(r.location, url); parseHost(next.hostname); } catch { throw Object.assign(new Error('redirect'), { kind: 'redirect' }); }
      if (!/^https?:$/.test(next.protocol) || next.port || next.username || next.password) throw Object.assign(new Error('redirect'), { kind: 'redirect' });
      url = next; continue;
    }
    return { ...r, tls, url };
  }
  throw Object.assign(new Error('loop'), { kind: 'loop' });
}

const GAMBLING = /\b(slot gacor|gacor|togel|slot88|maxwin|1xbet|mostbet|pin-?up casino|online casinos?|casino online|situs judi|judi online|toto macau|bandar slot)\b/gi;

// An app that is built in the visitor's browser sends only an empty frame. Then nothing on it was read, so nothing on it may be called fine.
export const frame = (page) => page.status < 400 && !page.cut && /<script/i.test(page.body) && scan(page.body).text.length < 60;
// Some websites first show a page that only tests whether the visitor is a person. Whoever sees that page has seen nothing of the website.
export const WALL = /^(just a moment|one moment,? please|attention required|access denied|robot challenge|human verification|ddos-guard|pardon our interruption)|\b(verify(ing)?|confirm(ing)?|mak(e|ing) sure|check(ing)?|prove)( that| if)? you(('|’)re| are)( not)? (a )?(human|robot|bot)\b|request is being verified|(verifying|checking) your (browser|request|connection)|security of your connection|site connection is secure|enable (javascript|js|cookies) and (cookies|javascript|disable)|security checkpoint|you have been blocked|unusual traffic|incapsula incident|are you a (human|robot)\b/i;
export const wall = (title, text) => text.length < 1000 && WALL.test(`${title.trim()}\n${text.slice(0, 600)}`);
// bad: visitors are being lost now. warn: worth fixing. good: fine.
export function judge(page) {
  const { status, body, ms, tls, startedSecure } = page;
  const seen = scan(body), { title, text } = seen; const head = text.slice(0, 1500), shut = wall(title, text); const f = [];
  const add = (level, id, say) => f.push({ level, id, say });

  const bad = tls.find((t) => !t.ok);
  if (bad) {
    if (bad.error === 'CERT_HAS_EXPIRED') add('bad', 'certificate', 'The security certificate has expired. Browsers show a warning page before your website.');
    else if (bad.error === 'ERR_TLS_CERT_ALTNAME_INVALID') add('bad', 'certificate', 'The security certificate belongs to a different address. Browsers show a warning page before your website.');
    else if (/SELF_SIGNED/.test(bad.error) && !/CHAIN/.test(bad.error)) add('bad', 'certificate', 'The security certificate is not one browsers trust, so they show a warning page before your website.');
    else add('warn', 'certificate', 'The security certificate is not set up completely. Some phones may show a warning.');
  } else if (tls.length) {
    const days = Math.floor(Math.min(...tls.map((t) => (t.until ? t.until - Date.now() : Infinity))) / 86_400_000);
    if (days < 10) add('warn', 'certificate', `The security certificate runs out in ${days} ${days === 1 ? 'day' : 'days'}. If it does not renew by itself, browsers will block your site.`);
    else add('good', 'certificate', 'The security certificate is valid.');
  } else add('warn', 'certificate', startedSecure ? 'Your site drops to an insecure address. Browsers mark it "Not secure".' : 'There is no secure (https) version. Browsers mark your site "Not secure".');

  const spam = text.match(GAMBLING)?.length ?? 0;
  let broken = null;
  if (shut) { /* nothing of the website was seen, so nothing on it is broken or fine */ }
  else if (/critical error on this website/i.test(head)) broken = 'Visitors see only "There has been a critical error on this website". This is usually a plugin or theme fault.';
  else if (/error establishing a database connection/i.test(head)) broken = 'Visitors see a database error instead of your website.';
  else if (/requires at least/i.test(head) && /PHP version/i.test(head) && status >= 500) broken = 'Your hosting runs a version of PHP that is too old for your website, so it does not open.';
  else if (/bandwidth limit exceeded/i.test(head)) broken = 'Your hosting has used up its monthly limit, so visitors see an error.';
  else if (/account (has been )?suspended/i.test(head) && text.length < 2500) broken = 'Your hosting account is suspended. Check with your hosting company, often it is an unpaid bill.';
  else if (/^index of \//i.test(text)) broken = 'Visitors see a bare list of files instead of your website.';
  else if (/^welcome to nginx/i.test(text) || /apache2 (ubuntu|debian) default page/i.test(head)) broken = 'Visitors see an empty server page instead of your website.';
  else if (status >= 520 && status <= 527) broken = `Cloudflare cannot reach your hosting (error ${status}), so your website does not open.`;
  else if (status === 404 || status === 410) broken = 'Your home page is missing (error 404).';
  else if (status >= 500 && text.length < 400 && !/maintenance|coming soon|under construction/i.test(text)) broken = `Your website answers with a server error (${status}).`;

  if (broken) add('bad', 'opens', broken);
  else if (shut || status === 401 || status === 403 || status === 429) add('unknown', 'opens', 'Your website refused our automatic check. It may be fine for visitors, so please open it yourself.');
  else if (/maintenance|coming soon|under construction/i.test(head) && text.length < 800) add('warn', 'opens', 'Your website shows a "maintenance" or "coming soon" page.');
  else if (status >= 500) add('warn', 'opens', `Your page opens, but the server also sends an error code (${status}). Google may drop such pages.`);
  else if (text.length < 10 && !/<(script|img|svg|iframe|frame)/i.test(body)) add('bad', 'opens', 'Your website opens to an empty page.');
  else if (frame(page)) {
    add('good', 'opens', 'Your website answers.');
    add('unknown', 'frame', page.looked ? 'We opened your page like a phone does, and it showed almost no words. Please open it on your own phone and see if everything is there.' : 'We saw almost no words on your page. They probably appear only after its scripts have run, and we could not run them this time. Please try again later, or open it on your phone.');
  } else add('good', 'opens', 'Your website opens.');

  GAMBLING.lastIndex = 0;
  if (GAMBLING.test(title) || spam >= 3) add('bad', 'hacked', 'The page contains online gambling words. If you did not put them there, your website has probably been hacked.');
  else if (spam) add('warn', 'hacked', 'We found a gambling word on the page. If you did not put it there, someone may have got into your website.');
  else if (!broken && !shut && status < 400 && !frame(page)) add('good', 'hacked', 'No gambling spam on your home page.');
  GAMBLING.lastIndex = 0;

  if (!broken && !shut && status < 400) {
    if (seen.meta('viewport') !== null) add('good', 'phone', 'The page is set up for phones.');
    else if (!page.cut && text.length > 60) add('warn', 'phone', 'The page is not set up for phones. Text may be tiny on a mobile.');
    if (ms > 4000) add('warn', 'speed', `Your server took ${(ms / 1000).toFixed(1)} seconds to answer. Many visitors will not wait.`);
    else add('good', 'speed', ms < 100 ? 'Your server answered in under 0.1 seconds.' : `Your server answered in ${(ms / 1000).toFixed(1)} seconds.`);
  }
  const order = { bad: 0, warn: 1, unknown: 2, good: 3 };
  return f.sort((a, b) => order[a.level] - order[b.level]);
}

const verdictOf = (f) => (f.some((x) => x.level === 'bad') ? 'shut' : f.some((x) => x.level === 'unknown') ? 'unsure' : f.some((x) => x.level === 'warn') ? 'warn' : 'open');

export async function check(raw) {
  const host = parseHost(raw);
  const deadline = Date.now() + TOTAL_MS;
  const one = (say, verdict = 'shut') => ({ host, verdict, findings: [{ level: verdict === 'shut' ? 'bad' : 'unknown', id: 'opens', say }] });
  const attempt = async (h) => {
    try { return { ...(await visit(`https://${h}/`, deadline)), startedSecure: true }; } catch (e) {
      if (['private', 'nodomain', 'noaddress', 'redirect', 'loop'].includes(e.kind)) throw e;
      try { return { ...(await visit(`http://${h}/`, deadline)), startedSecure: false }; } catch (e2) { throw e2.kind ? e2 : e; }
    }
  };
  let page;
  try { page = await attempt(host); } catch (e) {
    // Many small sites answer only with or only without www.
    if (e.kind === 'nodomain' || e.kind === 'noaddress') {
      const other = host.startsWith('www.') ? host.slice(4) : 'www.' + host;
      try { page = await attempt(other); page.only = other; } catch { /* keep the first error */ }
    }
    if (!page) {
      if (e.kind === 'private') return one('That address points inside a private network, so visitors cannot reach it.');
      if (e.kind === 'nodomain') return one('This address does not exist. The domain may have expired, or there is a spelling mistake.');
      if (e.kind === 'noaddress') return one('The domain exists but is not connected to any website.');
      if (e.kind === 'loop') return one('The website kept sending our checker from page to page. Please open it yourself to see if visitors get through.', 'unsure');
      if (e.kind === 'redirect') return one('The website sends visitors to an address we cannot follow. Please open it yourself.', 'unsure');
      if (e.kind === 'timeout') return one('The website did not answer in time. Try again in a minute; if it repeats, visitors are waiting too.', 'unsure');
      return one('We could not connect to the website. Try again in a minute; if it repeats, your site is down.', 'unsure');
    }
  }
  const findings = judge(page);
  if (page.only) findings.unshift({ level: 'warn', id: 'www', say: `${host} does not work, only ${page.only} does. People who type the other one see an error.` });
  return { host, verdict: verdictOf(findings), findings };
}
