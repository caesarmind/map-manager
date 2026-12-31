'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { memoryKv } = require('../api/share.js');
const push = require('../api/push.js');
const D = require('../src/domain');

const CH = 'c'.repeat(43);
const sub = (n, host = 'fcm.googleapis.com') => ({ endpoint: `https://${host}/send/${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });
function call(h, body, method = 'POST') {
  const req = Readable.from(body ? [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))] : []);
  Object.assign(req, { method, url: '/api/push', headers: {}, socket: { remoteAddress: '1.2.3.4' } });
  return new Promise((resolve) => {
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: this.statusCode, body: s ? JSON.parse(s) : null }); } };
    h(req, res);
  });
}
function setup(fail = {}, clock) {
  const got = [];
  const kv = memoryKv(clock);
  const h = push.createHandler(kv, {
    deliver: async (s, body, o) => {
      const n = s.endpoint.split('/').pop();
      if (fail[n]) throw Object.assign(new Error('x'), { statusCode: fail[n] });
      got.push({ n, ...JSON.parse(body), o });
    },
  });
  return { h, kv, got };
}
const on = (h, n, topics = ['schedules'], channel = CH) => call(h, { do: 'on', channel, sub: sub(n), topics, lang: 'ka' });

test('/api/push: თემით იგზავნება, გამგზავნს არ მისდის, სხვა კრებას არ ეხება', async () => {
  const { h, got } = setup();
  await on(h, 'me', ['schedules', 'reports']);
  await on(h, 'viewer');
  await on(h, 'sec', ['schedules', 'reports']);
  await on(h, 'other', ['schedules'], 'd'.repeat(43));
  let r = await call(h, { do: 'send', channel: CH, kind: 'stand', from: sub('me').endpoint });
  assert.deepEqual(r, { status: 200, body: { sent: 2 } });
  assert.deepEqual(got.map((x) => [x.n, x.kind]), [['viewer', 'stand'], ['sec', 'stand']]);
  got.length = 0;
  await call(h, { do: 'send', channel: CH, kind: 'reports', from: sub('me').endpoint });
  assert.deepEqual(got.map((x) => x.n), ['sec'], 'ანგარიში მხოლოდ მას, ვისაც ეს თემა აქვს');
  r = await call(h, { do: 'off', channel: CH, endpoint: sub('sec').endpoint });
  assert.equal(r.status, 204);
  assert.equal((await call(h, { do: 'send', channel: CH, kind: 'reports' })).body.sent, 1);
});

test('/api/push: გაუქმებული მოწყობილობა იშლება, დროებითი შეცდომა კი არა', async () => {
  const { h, kv } = setup({ gone: 410, busy: 500 });
  await on(h, 'gone');
  await on(h, 'busy');
  await on(h, 'ok');
  assert.equal((await call(h, { do: 'send', channel: CH, kind: 'cleaning' })).body.sent, 1);
  const list = [...kv.map.entries()].find(([k]) => k.startsWith('push:c:'));
  assert.equal(list[1].v.size, 2);
  assert.ok(!list[0].includes(CH), 'კოდი საცავში ღიად არ წერია');
});

test('/api/push: გასაღები ერთხელ იქმნება; ცუდი მოთხოვნები და უცხო მისამართები უარყოფილია', async () => {
  const { h } = setup();
  const k = (await call(h, null, 'GET')).body.key;
  assert.equal(k.length, 87);
  assert.equal((await call(h, null, 'GET')).body.key, k);
  const bad = (b) => call(h, b).then((r) => r.status);
  for (const host of ['localhost', '169.254.169.254', 'fcm.googleapis.com.evil.test', 'evil.test/fcm.googleapis.com', 'x@evil.test'])
    assert.equal(await bad({ do: 'on', channel: CH, sub: sub('x', host), topics: ['schedules'] }), 400, host);
  assert.equal(await bad({ do: 'on', channel: CH, sub: { ...sub('x'), endpoint: 'http://fcm.googleapis.com/x' }, topics: ['schedules'] }), 400);
  assert.equal(await bad({ do: 'on', channel: CH, sub: sub('x'), topics: ['სხვა'] }), 400);
  assert.equal(await bad({ do: 'send', channel: 'მოკლე', kind: 'stand' }), 400);
  assert.equal(await bad({ do: 'send', channel: CH, kind: 'constructor' }), 400);
  assert.equal(await bad('{'), 400);
  assert.equal((await call(h, null, 'PUT')).status, 405);
  assert.equal((await call(push.createHandler(() => null), null, 'GET')).status, 503);
});

test('/api/push: ჟურნალის შეხსენება კრებას კვირაში ერთხელ მისდის; უმისამართოდ კვირა არ იხარჯება', async () => {
  let now = Date.now();
  const { h, got } = setup({}, () => now);
  await on(h, 'me', ['paper']);
  await on(h, 'viewer');
  const go = (from) => call(h, { do: 'send', channel: CH, kind: 'paper', from }).then((r) => r.body.sent);
  assert.equal(await go(sub('me').endpoint), 0, 'მხოლოდ გამგზავნია ჩაწერილი');
  await on(h, 'keeper', ['paper']);
  assert.equal(await go(sub('me').endpoint), 1);
  now += 6 * 86400000;
  assert.equal(await go(sub('me').endpoint), 0, 'მეექვსე დღეს ჯერ ადრეა');
  assert.deepEqual(got.map((x) => [x.n, x.kind]), [['keeper', 'paper']]);
  now += 86400000;
  assert.equal(await go(sub('me').endpoint), 1, 'კვირის მერე ისევ მიდის');
});

test('/api/push: საათში გაგზავნის ზღვარი', async () => {
  const { h } = setup();
  let last;
  for (let i = 0; i < 31; i++) last = await call(h, { do: 'send', channel: CH, kind: 'stand' });
  assert.equal(last.status, 429);
});

test('Web Push: ნამდვილი დაშიფვრა ხდება და ტექსტი ღიად არ ჩანს', async () => {
  const crypto = require('node:crypto');
  const webpush = await import('web-push');
  const ec = crypto.createECDH('prime256v1');
  const s = { endpoint: sub('x').endpoint, keys: { p256dh: ec.generateKeys('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
  const r = webpush.generateRequestDetails(s, JSON.stringify({ kind: 'reports' }), { TTL: 60, topic: 'reports', urgency: 'normal', vapidDetails: { subject: 'https://example.com', ...webpush.generateVAPIDKeys() } });
  assert.equal(r.headers['Content-Encoding'], 'aes128gcm');
  assert.ok(!r.body.includes('reports'));
});

test('settings.push: ახალ კრებაში არ გადადის, ჟურნალში არ იწერება, მხოლოდ მფლობელისაა', () => {
  const push43 = 'p'.repeat(43);
  const data = D.normalize({ settings: { push: push43 }, members: [], territories: [], assignments: [] });
  assert.equal(data.settings.push, push43);
  assert.equal(D.normalize({ settings: { push: '<x>' } }).settings.push, undefined);
  assert.equal(D.forNewCongregation(data, 'a@b.c').settings.push, undefined);
  assert.ok(D.ROLE_KEYS.includes('push'));
});

test('api/push.js იტვირთება იქაც, სადაც ES მოდულის require აკრძალულია (Vercel)', () => {
  const { spawnSync } = require('node:child_process');
  const flag = process.allowedNodeEnvironmentFlags.has('--experimental-require-module') ? ['--no-experimental-require-module'] : [];
  const code = "const { memoryKv } = require('./api/share.js'); require('./api/push.js').createHandler(memoryKv())({ method: 'GET', headers: {} }, { setHeader() {}, end(s) { console.log(this.statusCode, JSON.parse(s).key.length); } });";
  const r = spawnSync(process.execPath, [...flag, '-e', code], { cwd: require('node:path').join(__dirname, '..'), encoding: 'utf8' });
  assert.equal(r.stdout.trim(), '200 87', r.stderr);
});
