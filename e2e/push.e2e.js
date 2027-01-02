'use strict';

/* =========================================================
   პუშ-შეტყობინებები: მფლობელი რთავს → ზედამხედველს კოდი თავისი ფაილიდან მისდის → დამტკიცება და ანგარიშის გაგზავნა
   ერთმანეთს მიუვათ, და მხოლოდ Drive-ზე ატვირთვის მერე. ბრაუზერის პუშ-სერვისი იმიტირებულია (ყალბი endpoint).
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');
const { sleep } = require('./harness');

const OWNER = 'push-owner@e2e.test';
const OV = 'push-ov@e2e.test';
let env = null;
let skip = false;
let owner;
let ov;
const run = (name, fn) => it(name, async (t) => (skip ? t.skip(skip) : fn()));
before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
  }
});
after(async () => {
  if (env) await env.stop();
});
const until = async (fn, message) => {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return;
    await sleep(100);
  }
  assert.fail(message);
};
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
/** ყალბი ბრაუზერის პუშ-სერვისი: ნებართვა და ჩაწერა */
const fakePush = (p, name) => p.addInitScript(`(() => {
  let perm = localStorage.getItem('t.perm') || 'default';
  Object.defineProperty(Notification, 'permission', { get: () => perm });
  Notification.requestPermission = async () => { localStorage.setItem('t.perm', (perm = 'granted')); return perm; };
  let sub = null;
  const make = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/${name}', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: '${'B'.repeat(87)}', auth: '${'a'.repeat(22)}' } }; }, unsubscribe: async () => { sub = null; return true; } });
  const reg = { pushManager: { getSubscription: async () => sub, subscribe: async (o) => { window.__key = o.applicationServerKey.length; return (sub = make()); } } };
  navigator.serviceWorker.getRegistration = async () => reg;
  Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg) });
})()`);
const reload = async (p) => {
  await p.goto(`${env.base}/`);
  await p.waitFor(`window.LocalStore && state && document.querySelector('#view-dashboard').childElementCount`);
};
const queue = (p) => p.eval(`JSON.parse(localStorage.getItem('ubnebi.push.queue') || '[]').length`);
const shot = async (p, name) => {
  if (!process.env.SHOTS) return;
  await sleep(300);
  const r = await p.send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync(require('path').join(process.env.SHOTS, `${name}.png`), Buffer.from(r.data, 'base64'));
};

describe('პუშ-შეტყობინებები', { concurrency: false }, () => {
  run('მფლობელი რთავს: კრების კოდი იქმნება და მოწყობილობა ეწერება', async () => {
    owner = await env.person(OWNER);
    await fakePush(owner, 'owner');
    await reload(owner);
    await owner.eval(`(async () => {
      await api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'ჯგუფი 1', meetings: [] }] });
      await api('POST', '/api/members', { name: 'ნინო ბერიძე', groupId: 'g1' });
      await refresh(); openSettingsAt('drive'); return true;
    })()`);
    assert.equal(await owner.eval(`pushState()`), 'offline');
    await owner.waitFor(`document.querySelector('#drvLogin')`);
    await owner.clickEl('#drvLogin');
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'პუშის კრება');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !Sync.state.busy && !StandStore.state.busy && state.settings.standFileId`, { message: 'კრება შეიქმნა' });
    await owner.eval(`(switchView('dashboard'), true)`);
    await owner.waitFor(`document.querySelector('#pushHint [data-action="push-setup"]')`, { message: 'შეთავაზება დაფაზე' });
    assert.ok(await owner.eval(`document.querySelector('#pushHint').nextElementSibling.matches('.dash')`), 'დაფის თავში');
    await shot(owner, 'push-dashboard');
    await owner.eval(`(openSettingsAt('me'), true)`);
    await owner.waitFor(`document.querySelectorAll('.push-body [data-push-topic]').length === 2`);
    await shot(owner, 'push-off');
    await owner.clickEl('.push-body [data-action="push-on"]');
    await owner.waitFor(`document.querySelector('.push-body [data-action="push-off"]')`, { message: 'ჩაირთო' });
    await shot(owner, 'push-on');
    assert.equal(await owner.eval(`window.__key`), 65);
    assert.match(await owner.eval(`state.settings.push`), /^[\w-]{43}$/);
    assert.ok(!(await owner.eval(`JSON.stringify(LocalStore.data.log).includes(state.settings.push)`)), 'კოდი ჟურნალში არ ჩანს');
    await owner.eval(`runSync('push').then(() => true)`);
  });

  run('ჯგუფის ზედამხედველი (მხოლოდ ანგარიშის ფაილი) კოდს თავისი ფაილიდან იღებს და რთავს', async () => {
    await owner.eval(`(switchView('reports'), true)`);
    await owner.waitFor(`reportsView.loaded`);
    await owner.eval(`ReportsStore.sync(true).then(async () => { await api('PUT', '/api/settings', { reportsFileId: ReportsStore.index.fileId }); await refresh(); await runSync('push'); await ReportsStore.refresh(); await ReportsStore.sync(true); return true; })`);
    const idx = env.byName('reports.json')[0];
    assert.equal((await env.readJson(idx)).board.push, await owner.eval(`state.settings.push`));
    await owner.eval(`(switchView('reports'), reportsView.people = null, reportsActions['rep-access'](), true)`);
    await owner.waitFor(`document.querySelector('#repInviteGroup') && reportsView.people`);
    await owner.eval(`(() => { const s = document.querySelector('#repInviteGroup'); s.value = 'g1'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const link = await owner.eval(`document.querySelector('#repLink').value`);
    await owner.fill('#repInviteForm input[name=email]', OV);
    await owner.clickEl('#repInviteForm button[type=submit]');
    await until(() => idx.permissions.length === 1, 'უფლება');

    ov = await env.person(OV);
    await fakePush(ov, 'ov');
    await ov.goto(link);
    await ov.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    await ov.clickEl('#wcLogin');
    await ov.waitFor(`document.querySelector('#wcAccept')`);
    await ov.clickEl('#wcAccept');
    await ov.waitFor(`LocalStore.meta.reports && reportsView.loaded && pushChannel() && view === 'reports' && !welcome.busy && document.querySelector('#welcome').hidden`, { message: 'კოდი მოვიდა' });
    await ov.eval(`(closeModal(false), switchView('dashboard'), true)`);
    await ov.waitFor(`document.querySelector('#pushHint [data-action="push-setup"]')`);
    assert.ok(await ov.eval(`document.querySelector('#pushHint').nextElementSibling.matches('.dash')`), 'დაფის თავში');
    await shot(ov, 'push-solo-top');
    await ov.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
    assert.ok(await ov.eval(`document.documentElement.scrollWidth <= innerWidth`), 'ტელეფონზე ეკრანს არ სცდება');
    await shot(ov, 'push-solo-phone');
    await ov.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await ov.clickEl('#pushHint [data-action="push-later"]');
    assert.ok(await ov.eval(`!document.querySelector('#pushHint')`), 'უარის მერე დაფაზე აღარ ჩანს');
    await ov.clickEl('#sideNav .tab[data-view="settings"]');
    await ov.waitFor(`view === 'settings' && document.querySelector('#view-settings [data-action="push-on"]')`, { message: 'პარამეტრებში ირთვება' });
    assert.ok(await ov.eval(`!!document.querySelector('#themeSel') && !document.querySelector('#view-settings [data-sub], #settingsForm, #drivePanel, #backupPanel')`), 'კრების პარამეტრები არ ჩანს');
    await shot(ov, 'push-solo-settings');
    assert.deepEqual(await ov.eval(`[...document.querySelectorAll('#view-settings [data-push-topic]')].map((x) => x.dataset.pushTopic)`), ['schedules'], 'სხვის ანგარიშებზე არ ეწერება');
    await ov.clickEl('#view-settings [data-action="push-on"]');
    await ov.waitFor(`document.querySelector('#view-settings [data-action="push-off"]')`, { message: 'ჩაირთო' });
    await ov.eval(`(switchView('dashboard'), true)`);
    assert.ok(await ov.eval(`!document.querySelector('#pushHint')`), 'ჩართვის მერე დაფაზე აღარ ჩანს');
    await shot(ov, 'push-solo-on');
  });

  run('დამტკიცება: შეტყობინება მხოლოდ გამოქვეყნების მერე მიდის, დამმტკიცებელს არ მისდის', async () => {
    await owner.eval(`(async () => {
      await api('PUT', '/api/settings', { midweek: { periods: [{ start: '${today()}', weeks: [Ubnebi.midweek.cleanWeek({ chairman: 'შოთა' })] }] } });
      await refresh(); closeModal(false); switchView('midweek'); return true;
    })()`);
    await owner.waitFor(`document.querySelector('#view-midweek [data-action="appr-put"]')`);
    await owner.clickEl('#view-midweek [data-action="appr-put"]');
    await until(async () => (await queue(owner)) === 1, 'რიგში დადგა');
    await sleep(1500);
    assert.deepEqual(env.pushed, [], 'Drive-ზე ჯერ არ არის');
    await owner.eval(`runSync('push').then(() => true)`);
    await until(() => env.pushed.length === 1, 'გაიგზავნა');
    assert.deepEqual(env.pushed, [{ to: 'ov', kind: 'midweek', lang: 'ka' }]);
    assert.equal(await queue(owner), 0);
  });

  run('დამტკიცება გაუქმდა გამოქვეყნებამდე: შეტყობინება არ მიდის', async () => {
    env.pushed.length = 0;
    assert.equal(await owner.eval(`(async () => { await schedApprove('midweek'); const n = JSON.parse(localStorage.getItem('ubnebi.push.queue')).length; const p = schedWithdraw('midweek|${today()}'); setTimeout(() => document.querySelector('#modal-root .btn.danger').click(), 200); await p; await runSync('push'); return n; })()`), 1, 'გაუქმებამდე რიგში იდგა');
    await sleep(1500);
    assert.deepEqual(env.pushed, []);
    assert.equal(await queue(owner), 0);
  });

  run('ზედამხედველი ანგარიშს აგზავნის: მდივანს (მფლობელს) მისდის', async () => {
    await ov.eval(`(switchView('reports'), true)`);
    await ov.waitFor(`document.querySelector('#view-reports .rep-group')`);
    await ov.eval(`(() => { reportsSend('g1'); return true; })()`);
    await ov.waitFor(`document.querySelector('#modal-root .btn.primary')`);
    await ov.clickEl('#modal-root .btn.primary');
    await until(() => env.pushed.length === 1, 'გაიგზავნა');
    assert.deepEqual(env.pushed, [{ to: 'owner', kind: 'reports', lang: 'ka' }]);
  });

  run('უბანი გაიცა: ჟურნალში გადატანის შეხსენება უბნების გამცემს მისდის, გამოქვეყნების მერე', async () => {
    assert.deepEqual(await owner.eval(`pushTopics()`), ['schedules', 'reports'], 'ქაღალდის ჟურნალს ჯერ არ იყენებენ');
    await owner.eval(`(async () => {
      const fd = new FormData(); fd.append('number', '7'); await api('POST', '/api/territories', fd);
      await api('PUT', '/api/settings', { paperMarkAt: new Date(Date.now() - 60000).toISOString() });
      await refresh(); await runSync('push'); return true;
    })()`);
    await owner.waitFor(`JSON.parse(pushMe().sig)[2].includes('paper')`, { message: 'თემა თავისით დაემატა' });
    // მეორე გამცემის ტელეფონი
    await owner.eval(`pushCall({ do: 'on', channel: state.settings.push, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/second', keys: { p256dh: '${'B'.repeat(87)}', auth: '${'a'.repeat(22)}' } }, topics: ['paper'], lang: 'ka' }).then(() => true)`);
    env.pushed.length = 0;
    await owner.eval(`(closeModal(false), assignForm(state.territories[0].id), true)`);
    await owner.waitFor(`document.querySelector('#assignForm')`);
    await owner.eval(`(() => { const f = document.querySelector('#assignForm'); f.memberId.value = state.members[0].id; if (f.card) for (const r of f.querySelectorAll('[name=card]')) if (r.value !== 'locked') { r.click(); break; } f.requestSubmit(); return true; })()`);
    await until(async () => (await queue(owner)) === 1, 'რიგში დადგა');
    await owner.eval(`runSync('push').then(() => true)`);
    await until(() => env.pushed.length === 1, 'გაიგზავნა');
    assert.deepEqual(env.pushed, [{ to: 'second', kind: 'paper', lang: 'ka' }]);
    await owner.eval(`(closeModal(false), pushActions['push-open']('paper'), true)`);
    assert.deepEqual(await owner.eval(`[view, journalTab, movesPeriod]`), ['journal', 'moves', 'since']);
  });

  run('შეტყობინებაზე დაჭერა შესაბამის გვერდს ხსნის', async () => {
    await ov.goto(`${env.base}/about.html`);
    await ov.goto(`${env.base}/#go=do:push-open:reports`);
    await ov.waitFor(`typeof view !== 'undefined' && view === 'reports' && document.querySelector('#view-reports .rep-group')`, { message: 'ანგარიშები გაიხსნა' });
    await ov.eval(`(pushActions['push-open']('midweek'), true)`); // პროგრამა უკვე ღიაა
    await ov.waitFor(`view === 'schedules'`);
  });

  run('კოდი ფაილთან ერთად მოდის: ღია პარამეტრებში ტექსტის ნაცვლად ღილაკი თავისით ჩნდება', async () => {
    // მოწყობილობას ძველი ასლი აქვს, სადაც კოდი ჯერ არ წერია (მფლობელმა მერე ჩართო)
    const bare = await ov.eval(`(async () => {
      const r = await LocalStore.kv.get('reports');
      delete r.index.doc.board.push;
      r.index.sig = 'old';
      await LocalStore.kv.put('reports', r, 'ubnebi-reports');
      await ReportsStore.refresh();
      switchView('settings');
      // იმავე წამს მოწმდება: ფონური სინქრონიზაცია ფაილს თვითონაც მალე ჩამოტვირთავს
      return !pushChannel() && !!document.querySelector('#view-settings .push-body .hint') && !document.querySelector('#view-settings [data-action^="push-o"]');
    })()`);
    assert.ok(bare, 'კოდის გარეშე ღილაკი არ ჩანს');
    await ov.eval(`ReportsStore.sync().then(() => true)`);
    await ov.waitFor(`pushChannel() && document.querySelector('#view-settings [data-action^="push-o"]')`, { message: 'ღილაკი თავისით გამოჩნდა' });
  });

  run('წვდომის მოხსნისას კოდი იცვლება და მფლობელი ახალზე გადადის; გამორთვა ჩანაწერს შლის', async () => {
    const old = await owner.eval(`state.settings.push`);
    await owner.eval(`pushRotate().then(() => true)`);
    const now = await owner.eval(`state.settings.push`);
    assert.notEqual(now, old);
    await owner.waitFor(`pushMe().channel === state.settings.push`, { message: 'ახალზე ჩაეწერა' });
    env.pushed.length = 0;
    await owner.eval(`pushCall({ do: 'send', channel: state.settings.push, kind: 'stand', from: '' })`);
    assert.deepEqual(env.pushed.map((x) => x.to), ['owner'], 'მოხსნილს აღარ მისდის');
    await owner.eval(`pushActions['push-off']().then(() => true)`);
    env.pushed.length = 0;
    await owner.eval(`pushCall({ do: 'send', channel: state.settings.push, kind: 'stand', from: '' })`);
    assert.deepEqual(env.pushed, []);
  });
});
