import { make } from './wa.js';
import { encode } from './vendor/uqr.js';
const $ = (i) => document.getElementById(i), n = $('n'), m = $('m'), out = $('out'), copy = $('copy');
let link = '', number = '', wait;

function draw(canvas, text, cell) {
  const { data, size } = encode(text, { ecc: 'M', border: 4 }), c = canvas.getContext('2d');
  canvas.width = canvas.height = size * cell;
  c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height); c.fillStyle = '#08212b';
  data.forEach((row, y) => row.forEach((on, x) => { if (on) c.fillRect(x * cell, y * cell, cell, cell); }));
}
function show() {
  const empty = !n.value.trim(), r = empty ? {} : make(n.value, m.value), ok = !!r.link;
  link = r.link ?? ''; number = r.number ?? '';
  $('rest').hidden = !empty; $('say').hidden = empty;
  for (const i of ['link', 'box', 'acts']) $(i).hidden = !ok;
  out.className = 'out' + (empty ? '' : !ok ? ' bad' : r.wrong ? ' fix' : ' good');
  const say = r.error ?? r.note ?? ''; if ($('say').textContent !== say) $('say').textContent = say;
  copy.textContent = 'Copy link';
  if (ok) { $('link').textContent = link; $('open').href = link; draw($('qr'), link, 6); }
}
// A half-typed number is not an error, so wait for a pause before judging it.
const later = () => { clearTimeout(wait); wait = setTimeout(show, 450); };
n.addEventListener('input', later); m.addEventListener('input', later); n.addEventListener('blur', show);
$('f').addEventListener('submit', (e) => { e.preventDefault(); show(); });
copy.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(link); copy.textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('link')); copy.textContent = 'Press copy now'; }
});
$('save').addEventListener('click', () => {
  const c = document.createElement('canvas'); draw(c, link, 24);
  const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `whatsapp-qr-${number}.png`; a.click();
});
if (n.value) show();
