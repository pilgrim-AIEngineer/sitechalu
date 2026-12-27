// Turns whatever a shop owner types (a number in any style, or the link they use now) into a WhatsApp link that opens.
// Returns { number, link, note } or { error }. Nothing leaves the page.
const say = (error) => ({ error });

export function make(typed, message = '') {
  const s = String(typed).trim();
  if (!s) return say('Type your WhatsApp number, or paste the link you use now.');
  let raw = s, old = null, was = '';
  if (/wa\.me|whatsapp\.com|^whatsapp:/i.test(s)) {
    let u; try { u = new URL(/^[a-z]+:/i.test(s) ? s : 'https://' + s.replace(/^\/\//, '')); } catch { return say('This link cannot be read. Copy it again, or type the number.'); }
    if (/^chat\./i.test(u.hostname) || /^\/(channel|message|qr|c)\//i.test(u.pathname)) return say('This link does not hold a phone number, so it cannot be checked here. Tap it on your phone to see if it opens.');
    try { raw = u.searchParams.get('phone') ?? decodeURIComponent(u.pathname.split('/').filter((p) => p && p !== 'send')[0] ?? ''); } catch { return say('This link cannot be read. Copy it again, or type the number.'); }
    was = u.searchParams.get('text') ?? '';
    if (!raw) return say('There is no phone number in this link, so nobody can reach you with it.');
    old = raw.trim();
  }
  if (/[a-z]/i.test(raw)) return say('Only a phone number works here, for example 98765 43210.');
  let d = raw.replace(/\D/g, ''); const plus = /^\s*(\+|00)/.test(raw);
  if (/^00/.test(d)) d = d.slice(2);
  if (/^910[6-9]\d{9}$/.test(d)) d = '91' + d.slice(3);
  const home = d.replace(/^0/, '');
  let added = false;
  if (!plus && /^[6-9]\d{9}$/.test(home)) { d = '91' + home; added = true; }
  else if (!plus && /^0\d{10}$/.test(d)) { d = '91' + home; added = true; }
  else if (!plus && d.length <= 10) return say(d.length === 10 ? 'Is this number outside India? Start it with + and the country code, for example +44.' : 'This number is too short. An Indian mobile number has 10 digits.');
  if (/^91/.test(d) && d.length !== 12) return say(`An Indian number has 10 digits after 91. This one has ${d.length - 2}.`);
  if (d.length < 8 || d.length > 15 || d[0] === '0') return say('This does not look like a full phone number. Check the digits.');
  const text = String(message).trim() || was, link = `https://wa.me/${d}${text ? '?text=' + encodeURIComponent(text) : ''}`;
  const good = old !== null && old.replace(/^\+/, '') === d;
  const note = old === null ? (added ? 'We put 91 in front. Press Test it to see the chat open.' : 'Your link is ready. Press Test it to see the chat open.')
    : good ? 'The number in your link is written correctly.'
    : added ? 'Your link had no country code, so the chat could not open. Use this one.' : 'Your link had extra signs or digits in the number. Use this one.';
  return { number: d, link, note, wrong: old !== null && !good };
}
