'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const pack = require('../src/imagepack');

const bytes = (s) => new TextEncoder().encode(s);
const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

test('ცარიელი პაკეტი — 12 ბაიტი + "{}"', () => {
  const p = pack.empty();
  const file = concat(p.parts);
  assert.equal(file.length, 12 + 2);
  const h = pack.readHeader(file);
  assert.deepEqual(h.index, {});
  assert.equal(h.dataStart, 14);
});

test('აწყობა → სათავე → დიაპაზონები → ამოღება', () => {
  const p = pack.build([
    { id: 'a.jpg', type: 'image/jpeg', bytes: bytes('AAAA') },
    { id: 'b.png', type: 'image/png', bytes: bytes('bb') },
  ]);
  const file = concat(p.parts);
  assert.equal(file.length, p.size);
  const h = pack.readHeader(file);
  assert.deepEqual(h.index['a.jpg'], [0, 4, 'image/jpeg']);
  assert.deepEqual(h.index['b.png'], [4, 2, 'image/png']);
  const r = pack.rangeOf(h, 'b.png');
  assert.equal(new TextDecoder().decode(file.subarray(r[0], r[1] + 1)), 'bb');
  assert.equal(r[2], 'image/png');
  assert.equal(new TextDecoder().decode(pack.extract(h, file, 'a.jpg').bytes), 'AAAA');
  assert.equal(pack.rangeOf(h, 'zzz'), null);
});

test('ნაწილობრივი სათავე — ეუბნება, რამდენი ბაიტი სჭირდება', () => {
  const p = pack.build([{ id: 'a.jpg', bytes: bytes('x') }]);
  const file = concat(p.parts);
  assert.deepEqual(pack.readHeader(file.subarray(0, 5)), { need: 12 });
  const partial = pack.readHeader(file.subarray(0, 20));
  assert.ok(partial.need > 20);
  assert.throws(() => pack.readHeader(bytes('NOTAPACK0000')), /ფორმატი/);
});

test('სურათის ტიპი: პაკეტიდან მხოლოდ რასტრული ტიპი გამოდის — SVG და HTML JPEG-ად ითვლება', () => {
  assert.equal(pack.safeType('image/png'), 'image/png');
  assert.equal(pack.safeType('IMAGE/WEBP'), 'image/webp');
  for (const bad of ['image/svg+xml', 'text/html', 'application/xhtml+xml', '', null, undefined, 5]) assert.equal(pack.safeType(bad), 'image/jpeg');
  // ჩაწერისას
  const built = pack.build([{ id: 'x.jpg', type: 'image/svg+xml', bytes: bytes('<svg/>') }]);
  assert.equal(built.index['x.jpg'][2], 'image/jpeg');
  // წაკითხვისას: სარჩევი სხვა რედაქტორმა დაწერა
  const h = { index: { 'x.jpg': [0, 6, 'image/svg+xml'], 'y.jpg': [6, 2, 'text/html'] }, dataStart: 20 };
  assert.equal(pack.rangeOf(h, 'x.jpg')[2], 'image/jpeg');
  assert.equal(pack.extract(h, new Uint8Array(40), 'y.jpg').type, 'image/jpeg');
});
