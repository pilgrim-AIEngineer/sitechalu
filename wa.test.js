import test from 'node:test';
import assert from 'node:assert/strict';
import { make } from './public/wa.js';
const n = (s) => make(s).number ?? 'error';

test('Indian numbers in any style get 91', () => {
  for (const s of ['9876543210', '98765 43210', '098765-43210', '+91 98765 43210', '0091 9876543210', '919876543210', '91 09876543210']) assert.equal(n(s), '919876543210', s);
  assert.equal(n('0542 2345678'), '915422345678');
});
test('other countries keep their own code', () => {
  assert.equal(n('+44 7700 900123'), '447700900123');
  assert.equal(n('+1 (415) 555-0132'), '14155550132');
  assert.equal(n('+65 9123 4567'), '6591234567');
  assert.match(make('4155550132').error, /outside India/);
});
test('wrong numbers are refused', () => {
  for (const s of ['', 'hello', '98765', '+91 98765 4321', '9198765432101', '12345678901234567']) assert.ok(make(s).error, s);
});
test('a pasted link is judged', () => {
  assert.equal(make('https://wa.me/9876543210').wrong, true);
  assert.match(make('https://wa.me/9876543210').note, /no country code/);
  assert.equal(make('wa.me/919876543210').wrong, false);
  assert.equal(make('https://api.whatsapp.com/send?phone=919876543210&text=Hi%20there').link, 'https://wa.me/919876543210?text=Hi%20there');
  assert.equal(make('https://api.whatsapp.com/send/?phone=9876543210').wrong, true);
  assert.equal(make('https://wa.me/+919876543210').wrong, false);
  for (const s of ['https://wa.me/', 'https://chat.whatsapp.com/AbCdEf', 'https://wa.me/message/ABCDEF', 'https://wa.me/qr/ABCDEF', 'https://wa.me/%']) assert.ok(make(s).error, s);
});
test('the message is kept and written safely', () => {
  assert.equal(make('9876543210', 'Room & price?').link, 'https://wa.me/919876543210?text=Room%20%26%20price%3F');
});
