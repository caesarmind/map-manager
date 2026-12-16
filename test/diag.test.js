'use strict';

// დიაგნოსტიკის შეცდომების სია (public/diag.js): ზომა, ზედიზედ გამეორება, ტოკენების წაშლა. გაშვება: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');

const mem = new Map();
global.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
const Diag = require('../public/diag.js');

test('ზედიზედ ერთი და იგივე შეცდომა — ერთი ჩანაწერი, რაოდენობით', () => {
  Diag.clear();
  Diag.log('sync', 'HTTP 500');
  Diag.log('sync', 'HTTP 500');
  Diag.log('sync', 'HTTP 500');
  Diag.log('drive', 'GET /files → 404');
  const l = Diag.list();
  assert.equal(l.length, 2);
  assert.equal(l[0].n, 3);
  assert.equal(l[1].kind, 'drive');
});

test('ინახება მხოლოდ ბოლო 50', () => {
  Diag.clear();
  for (let i = 0; i < 80; i++) Diag.log('js', `error ${i}`);
  const l = Diag.list();
  assert.equal(l.length, 50);
  assert.equal(l[0].msg, 'error 30');
  assert.equal(l[49].msg, 'error 79');
});

test('ტოკენი და გასაღები შეცდომის ტექსტში არ ინახება', () => {
  Diag.clear();
  Diag.log('network', 'Bearer ya29.a0AfB_secret-Token.x failed at https://x.test/?access_token=abc123&key=K9&x=1');
  const m = Diag.list()[0].msg;
  assert.ok(!/ya29|abc123|K9|secret/.test(m), m);
  assert.ok(/x=1/.test(m));
});

test('დროებითი ბმულის გასაღები (k=) არ ინახება', () => {
  Diag.clear();
  Diag.log('js', 'failed https://x.test/view.html#s=w&i=abc&k=SeCrEtKeY_-1&e=1700000000000');
  const m = Diag.list()[0].msg;
  assert.ok(!/SeCrEtKeY/.test(m), m);
  assert.ok(/i=abc/.test(m) && /e=1700000000000/.test(m));
});

test('გრძელი ტექსტი იჭრება; სავსე localStorage პროგრამას არ აჩერებს', () => {
  Diag.clear();
  Diag.log('js', 'x'.repeat(5000));
  assert.ok(Diag.list()[0].msg.length <= 400);
  const set = global.localStorage.setItem;
  global.localStorage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  assert.doesNotThrow(() => Diag.log('js', 'full'));
  global.localStorage.setItem = set;
});
