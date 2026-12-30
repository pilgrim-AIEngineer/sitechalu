// Would a future quantum computer be able to open what visitors send to this website?
// We send only the first message of a secure connection and read the first answer. No key is agreed, no page is opened.
// Question 1 accepts nothing but the quantum-safe key exchange that browsers already use (X25519MLKEM768).
// A server that has it answers "then send me that kind of key". Question 2 is an ordinary greeting, to tell
// "has the current encryption, but not the quantum-safe part" from "still on the older version".
export const PQ = 0x11ec;
const X25519 = 0x001d, P256 = 0x0017, P384 = 0x0018, TLS13 = 0x0304, TLS12 = 0x0303;

const u16 = (n) => [n >> 8, n & 255], list = (a) => a.flatMap(u16);
const one = (a) => [a.length, ...a], two = (a) => [...u16(a.length), ...a], three = (a) => [0, ...u16(a.length), ...a];
const random = () => [...crypto.getRandomValues(new Uint8Array(32))], ascii = (s) => [...new TextEncoder().encode(s)];

export function greeting(host, { groups, old = false }) {
  const ext = (type, body) => [...u16(type), ...two(body)];
  const extensions = [
    ...ext(0, two([0, ...two(ascii(host))])), // which website we mean
    ...ext(10, two(list(groups))), // the key exchanges we accept
    ...ext(13, two(list([0x0403, 0x0804, 0x0401, 0x0503, 0x0805, 0x0501, 0x0806, 0x0601, 0x0807]))),
    ...ext(16, two(['h2', 'http/1.1'].flatMap((x) => one(ascii(x))))),
    ...ext(43, one(list(old ? [TLS13, TLS12] : [TLS13]))),
    ...ext(45, one([1])),
    ...ext(51, two([])), // no key yet: the server has to name the kind it wants
    ...(old ? [...ext(11, one([0])), ...ext(23, []), ...ext(0xff01, one([]))] : []),
  ];
  const ciphers = [0x1301, 0x1302, 0x1303, ...(old ? [0xc02b, 0xc02f, 0xc02c, 0xc030, 0xcca9, 0xcca8, 0xc013, 0xc014, 0x009c, 0x009d, 0x002f, 0x0035] : [])];
  const body = [...u16(TLS12), ...random(), ...one(random()), ...two(list(ciphers)), 1, 0, ...two(extensions)];
  return Uint8Array.from([22, ...u16(0x0301), ...two([1, ...three(body)])]);
}

// The fixed mark of "hello, but ask me again with another key" (RFC 8446, 4.1.3).
const RETRY = 'cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c';

// null: the answer is not complete yet. Anything that is not a server's greeting has no version.
export function answer(b) {
  const at = (i) => (b[i] << 8) | b[i + 1];
  while (b[0] === 21 && b.length >= 7 && b[5] === 1) b = b.subarray(5 + at(3)); // only a warning, the greeting comes after it
  if (b.length < 6) return null; if (b[0] !== 22) return { version: null }; const end = 5 + at(3); if (b.length < end) return null;
  if (b[5] !== 2 || end < 49) return { version: null };
  const retry = Array.from(b.subarray(11, 43), (x) => x.toString(16).padStart(2, '0')).join('') === RETRY;
  let p = 43; p += 1 + b[p] + 3; let version = at(9), group = null;
  if (p + 2 <= end) { const stop = Math.min(end, p + 2 + at(p)); p += 2; while (p + 4 <= stop) { const type = at(p), size = at(p + 2); if (type === 43 && size >= 2) version = at(p + 4); if (type === 51 && size >= 2) group = at(p + 4); p += 4 + size; } }
  return { version, group, retry };
}

// Cloudflare lets a worker open a plain connection, but not to anything in its own network. It says that all websites it delivers have the
// quantum-safe key exchange where TLS 1.3 is on, which is the default (developers.cloudflare.com/ssl/post-quantum-cryptography).
// So for those we ask Team Cymru's public list which network the address belongs to. Neither the "server" header, which every website carries
// when seen from a worker, nor the refusal itself, which a closed server gives too, would prove it.
const CLOUDFLARE = ['13335', '209242'];
export async function atCloudflare(ips, get) {
  const ip = ips.find((x) => x.includes('.') && !x.includes(':')); if (!ip) return false;
  try {
    const r = await get(`https://cloudflare-dns.com/dns-query?name=${ip.split('.').reverse().join('.')}.origin.asn.cymru.com&type=TXT`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(3000) });
    return ((await r.json()).Answer ?? []).some((a) => String(a.data).replace(/"/g, '').split('|')[0].trim().split(/\s+/).some((n) => CLOUDFLARE.includes(n)));
  } catch { return false; }
}

export async function dial(host, bytes, whole, ms) {
  const { connect } = await import('cloudflare:sockets'), s = connect({ hostname: host, port: 443 }); s.opened.catch(() => {}); s.closed.catch(() => {});
  const talk = async () => {
    await s.opened; const w = s.writable.getWriter(); await w.write(bytes); w.releaseLock(); const r = s.readable.getReader(); let all = new Uint8Array(0);
    while (all.length < 20_000) { const { done, value } = await r.read(); if (done) break; const next = new Uint8Array(all.length + value.length); next.set(all); next.set(value, all.length); all = next; if (whole(all)) break; }
    return all;
  };
  const said = talk(); said.catch(() => {}); let timer; const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), ms); });
  try { return await Promise.race([said, late]); } finally { clearTimeout(timer); s.close().catch(() => {}); }
}

export const SAY = {
  ready: ['good', "Ready for quantum computers. In up-to-date browsers, your website's lock is built to hold even against those."],
  edge: ['good', 'Ready for quantum computers. Cloudflare delivers your website, and by default its lock is built to hold even against those.'],
  'not yet': ['tip', 'Not ready for quantum computers yet. No danger today, but what visitors send could be recorded now and opened one day. Ask your host for post-quantum encryption (X25519MLKEM768).'],
  old: ['tip', 'Not ready for quantum computers yet. Your server uses an older version of web encryption (TLS 1.2), which is still safe today. The first step is TLS 1.3: ask your host to turn it on.'],
};

// 'ready', 'not yet', 'old', or null when the server did not give a clear answer. Then nothing is said about it.
// `send(host, bytes, whole, ms)` opens a connection, sends the bytes and gives back what came until `whole(bytes)` is true.
export async function quantum(host, send, ms = 5000) {
  const until = Date.now() + ms, ask = async (o) => { const left = until - Date.now(); if (left < 200) return null; try { return answer(await send(host, greeting(host, o), (b) => answer(b) !== null, left)); } catch { return null; } };
  const a = await ask({ groups: [PQ] }); if (a?.version === TLS13 && a.group === PQ) return 'ready';
  const b = await ask({ groups: [X25519, P256, P384], old: true });
  return b?.version === TLS13 ? 'not yet' : b?.version === TLS12 ? 'old' : null;
}
