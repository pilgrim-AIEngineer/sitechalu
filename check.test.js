import assert from 'node:assert/strict';
import test from 'node:test';
import { BadInput, isPublic, judge, parseHost } from './check.js';

const okTls = [{ ok: true, error: '', until: new Date(Date.now() + 60 * 86_400_000) }];
const page = (o) => ({ status: 200, ms: 300, tls: okTls, startedSecure: true, body: '<title>Hotel</title><meta name="viewport" content="x"><p>Welcome to our hotel, rooms and restaurant in Varanasi.</p>', ...o });
const level = (p, id) => judge(page(p)).find((f) => f.id === id)?.level;

test('private and special addresses are never public', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.31.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1', 'nonsense']) assert.equal(isPublic(ip), false, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111']) assert.equal(isPublic(ip), true, ip);
});
test('only plain public host names are accepted', () => {
  assert.equal(parseHost(' HTTPS://www.Hotel.com/rooms?x=1 '), 'www.hotel.com');
  assert.match(parseHost('होटल.भारत'), /^xn--/);
  for (const s of ['', '   ', 'localhost', '127.0.0.1', 'http://2130706433/', 'http://0x7f.1/', '[::1]', 'a.com:8080', 'http://u:p@a.com', 'db.internal', 'x.local', 'ftp://a.com', 'not a site', 'a'.repeat(400) + '.com', null, undefined]) assert.throws(() => parseHost(s), BadInput, String(s));
});
test('faults are recognised', () => {
  assert.equal(level({ status: 500, body: '<p>There has been a critical error on this website.</p>' }, 'opens'), 'bad');
  assert.equal(level({ status: 522, body: 'x'.repeat(900) }, 'opens'), 'bad');
  assert.equal(level({ body: '<h1>Index of /</h1>' }, 'opens'), 'bad');
  assert.equal(level({ body: '<title>Slot Gacor</title>hello there this is a page with plenty of text' }, 'hacked'), 'bad');
  assert.equal(level({ tls: [{ ok: false, error: 'CERT_HAS_EXPIRED' }] }, 'certificate'), 'bad');
});
test('healthy and doubtful sites are not called broken', () => {
  assert.ok(judge(page({})).every((f) => f.level === 'good'));
  assert.equal(level({ body: page({}).body + ' our cardiology specialists and slot booking' }, 'hacked'), 'good');
  assert.equal(level({ status: 403, body: 'no' }, 'opens'), 'unknown');
  assert.equal(level({ status: 500, body: '<p>' + 'Rooms and tariff. '.repeat(60) }, 'opens'), 'warn');
  assert.equal(level({ status: 503, body: '<h1>Website is under maintenance</h1>' }, 'opens'), 'warn');
  assert.equal(level({ body: '<script>app()</script><div id=root></div>' }, 'opens'), 'good');
  assert.equal(level({ tls: [{ ok: false, error: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' }] }, 'certificate'), 'warn');
});
test('a page that only tests whether we are a person is no answer about the website', () => {
  const p = (body, status = 200) => ({ status, body, ms: 300, tls: [{ ok: true, error: '', until: null }], startedSecure: true }), of = (r) => r.map((f) => `${f.level} ${f.id}`);
  for (const [body, status] of [['<title>One moment, please...</title><h1>Please wait while your request is being verified...</h1>'], ['<title>Just a moment...</title><script src="x.js"></script>', 503], ['<title>shop.com</title><p>Checking your browser before accessing shop.com</p>', 503], ['<title>Robot Challenge Screen</title><p>Checking the site connection security</p>'], ['<h1>Making sure you\'re not a bot!</h1>'], ['<title>Vercel Security Checkpoint</title><p>We\'re verifying your browser</p>']]) assert.deepEqual(of(judge(p(body, status))), ['unknown opens', 'good certificate'], body);
  const real = 'We mend bicycles by the river, every day from nine to six. '; assert.ok(of(judge(p(`<title>Shop</title><p>Checking that you are human is one of our services.</p><p>${real.repeat(20)}</p>`))).includes('good opens')); assert.ok(of(judge(p(`<title>A game of words</title><p>Press and hold a letter to move it. ${real}</p>`))).includes('good opens'));
});
