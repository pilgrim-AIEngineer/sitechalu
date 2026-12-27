// Reads a page once from start to end. Patterns that search the whole page again and again can be made to take minutes by a page written for it.
const RAW = new Set(['script', 'style', 'noscript', 'template', 'svg', 'title']);
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#160': ' ', '#39': "'", '#039': "'" };
const plain = (s) => s.replace(/&(#?\w{1,8});/g, (m, k) => entities[k] ?? m);
const patterns = new Map();
export function attr(tag, name) {
  let re = patterns.get(name); if (!re) patterns.set(name, re = new RegExp(`\\s${name}\\s{0,9}=\\s{0,9}(?:"([^"]*)"|'([^']*)'|([^\\s>"']+))`, 'i'));
  const m = tag.match(re); return m ? plain(m[1] ?? m[2] ?? m[3]).trim() : null;
}
let last = null;
export function scan(html) {
  if (last?.html === html) return last;
  const text = [], metas = [], links = [], ahead = new Map(); let title = null, details = false, i = 0;
  // Remembers where the next closing tag is, so it is never looked for twice.
  const next = (word, from) => { let p = ahead.get(word); if (p === undefined || (p !== -1 && p < from)) ahead.set(word, p = html.indexOf(word, from)); return p; };
  const closing = (name, from) => { const a = next(`</${name}`, from), b = next(`</${name.toUpperCase()}`, from); return a < 0 ? b : b < 0 ? a : Math.min(a, b); };
  while (i < html.length) {
    const lt = html.indexOf('<', i); if (lt < 0) { text.push(html.slice(i)); break; } if (lt > i) text.push(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) { const e = html.indexOf('-->', lt + 4); if (e < 0) break; i = e + 3; continue; }
    if (!/[a-z/!?]/i.test(html[lt + 1] ?? '')) { i = lt + 1; continue; }
    const gt = html.indexOf('>', lt); if (gt < 0) break; i = gt + 1; text.push('\n');
    const name = html.slice(lt + 1, lt + 12).match(/^[a-z0-9]+/i)?.[0].toLowerCase(); if (!name) continue; const tag = html.slice(lt, Math.min(gt + 1, lt + 3000));
    if (name === 'meta' && metas.length < 300) metas.push(tag); else if (name === 'a' && links.length < 3000) { const h = attr(tag, 'href'); if (h) links.push(h); }
    if (!details && (name === 'script' && /ld\+json/i.test(tag) || /\sitemtype=["']?https?:\/\/schema\.org/i.test(tag))) details = true;
    if (RAW.has(name) && !tag.endsWith('/>')) { const e = closing(name, i); if (e < 0) { if (name === 'title') title ??= ''; break; } if (name === 'title') title ??= plain(html.slice(i, e)).replace(/\s+/g, ' ').trim(); i = e; }
  }
  const lines = plain(text.join('')).slice(0, 150_000).replace(/[ \t\r\u00a0]+/g, ' ');
  return last = { html, title: title ?? '', metas, links, details, lines, text: lines.replace(/\s+/g, ' ').trim(), meta: (k) => { const t = metas.find((m) => (attr(m, 'name') ?? attr(m, 'property') ?? '').toLowerCase() === k); return t ? attr(t, 'content') : null; } };
}
