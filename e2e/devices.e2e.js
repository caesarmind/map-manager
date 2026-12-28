'use strict';

/* =========================================================
   მოწყობილობების დადასტურება და სარეზერვო ფაილი ეკრანზე (docs/device-storage-plan.md, ეტაპი 1):
   მომზადება → ახალი ტელეფონი → რიცხვის შედარება → სარეზერვო ფაილი → აღდგენა სხვა კომპიუტერზე.
   SHOTS=<საქაღალდე> — ეკრანის სურათები.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let owner;
let phone;
let code;
let file;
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

const shot = async (p, name) => {
  if (!process.env.SHOTS) return;
  await new Promise((r) => setTimeout(r, 300));
  const r = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), Buffer.from(r.data, 'base64'));
};
const panel = async (p) => {
  await p.eval(`(closeModal(false), openSettingsAt('access', 'devicesPanel'), true)`);
  await p.waitFor(`document.querySelector('#devicesPanel') && !document.querySelector('#devicesPanel').hidden`, { message: `${p.email}: პანელი ჩანს` });
};
const sync = async (p) => {
  await p.eval(`(async () => { await runSync('pull', true); await Devices.refresh(); if (LocalStore.meta.dirty) await runSync('push', true); return true; })()`);
  await p.waitFor(`!Sync.state.busy && !LocalStore.meta.dirty`, { message: `${p.email}: სინქრონიზაცია` });
};
const NUM = '\\d{3}\\s\\d{3}';
const number = (p, root) => p.waitFor(`/^${NUM}$/.test(document.querySelector('${root} [data-dev-number]').textContent) && document.querySelector('${root} [data-dev-number]').textContent`, { message: `${p.email}: რიცხვი` });
const noScroll = async (p, what) => assert.equal(await p.eval(`document.documentElement.scrollWidth <= window.innerWidth`), true, `${what}: განზე არ იწევა`);

describe('მოწყობილობები', () => {
  it('ჩართვის გარეშე არაფერი ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    owner = await env.person('owner@e2e.test');
    await owner.eval(`(async () => {
      await api('POST', '/api/members', { name: 'ნინო ბერიძე' });
      await refresh();
      openSettingsAt('drive');
      return true;
    })()`);
    await owner.waitFor(`document.querySelector('#drvLogin')`);
    await owner.clickEl('#drvLogin');
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'ვაკე');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !LocalStore.meta.dirty && !Sync.state.busy && LocalStore.data.settings.standFileId`, { message: 'კრება შეიქმნა' });
    await owner.eval(`(openSettingsAt('access'), true)`);
    assert.equal(await owner.eval(`document.querySelector('#devicesPanel').hidden`), true);
    assert.equal(await owner.eval(`LocalStore.data.settings.devices === undefined`), true);
  });

  it('მფლობელი ამზადებს აღდგენის ფურცელს', async (t) => {
    if (skip) return t.skip(skip);
    await owner.goto(`${env.base}/?secure=1`);
    await owner.waitFor(`window.Drive && Drive.state.folder && window.Devices && Devices.enabled()`, { message: 'ჩაირთო' });
    await panel(owner);
    await owner.clickEl('#devicesPanel [data-dev=setup]');
    await owner.waitFor(`document.querySelector('#devSetup')`);
    code = await owner.eval(`[...document.querySelectorAll('.modal .dev-code span, #modal-root .dev-code span')].slice(0, 7).map((x) => x.textContent).join('-')`);
    assert.match(code, /^([0-9A-Z]{4}-){6}[0-9A-Z]{4}$/);
    await shot(owner, '1-code');
    await owner.eval(`(window.print = () => { window.__printed = document.querySelector('#printRoot').textContent; window.dispatchEvent(new Event('afterprint')); }, true)`);
    await owner.clickEl('#devPrint');
    assert.ok((await owner.eval(`window.__printed`)).includes(code.slice(0, 4)));
    assert.equal(await owner.eval(`!!document.querySelector('#printRoot')`), false, 'ბეჭდვის მერე კოდი გვერდზე აღარ არის');
    await owner.fill('#devSetup input', 'ZZZZ');
    await owner.clickEl('#devSetup button[type=submit]');
    await owner.waitFor(`document.querySelector('#devSetup') && !document.querySelector('#devSetup button[type=submit]').disabled`);
    await owner.fill('#devSetup input', code.slice(-4));
    await owner.clickEl('#devSetup button[type=submit]');
    await owner.waitFor(`Devices.view.state === 'ok' && !document.querySelector('#devSetup')`, { message: 'მომზადდა' });
    await sync(owner);
    const db = await env.readJson(env.byName('db.json')[0]);
    assert.equal(Object.keys(db.settings.devices.list).length, 1);
  });

  it('ახალი ტელეფონი: ორივე ეკრანზე ერთი რიცხვია, მფლობელი ადასტურებს', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(closeModal(false), openSettingsAt('access'), true)`);
    await owner.waitFor(`document.querySelector('#drvInvite') && !Sync.state.busy`);
    await owner.eval(`(() => { const f = document.querySelector('#drvInvite'); f.name.value = 'გიორგი ლომიძე'; f.email.value = 'giorgi@e2e.test'; f.role.value = 'writer:editor'; f.querySelector('button[type=submit]').click(); return true; })()`);
    await owner.waitFor(`document.querySelector('#inviteDoneLink')`);
    const link = await owner.eval(`document.querySelector('#inviteDoneLink').value`);
    await sync(owner);
    phone = await env.person('giorgi@e2e.test');
    await phone.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await phone.eval(`(localStorage.setItem('ubnebi.secure', '1'), true)`);
    await phone.goto(link);
    await phone.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    const picks = [env.folder(), ...['db.json', 'images.pack', 'stand.json'].map((n) => env.byName(n)[0])].filter(Boolean).map(env.doc);
    await phone.eval(`(window.__picks = ${JSON.stringify([picks])}, true)`);
    await phone.clickEl('#wcLogin');
    await phone.waitFor(`document.querySelector('#wcAccept')`);
    await phone.clickEl('#wcAccept');
    await phone.waitFor(`Devices.view.state === 'wait'`, { message: 'ტელეფონი დადასტურებას ითხოვს' });
    await sync(phone);
    await phone.eval(`(switchView('dashboard'), true)`);
    await phone.waitFor(`document.querySelector('[data-action=devices-open]')`, { message: 'დაფაზე ჩანს' });
    await phone.clickEl('[data-action=devices-open]');
    await panel(phone);
    assert.match(await phone.eval(`document.querySelector('#devicesPanel [data-dev-number]').textContent`), /აქ გამოჩნდება/);
    await noScroll(phone, 'ტელეფონი');
    await shot(phone, '2-phone-wait');

    await sync(owner);
    await owner.eval(`(closeModal(false), switchView('dashboard'), true)`);
    await owner.waitFor(`/გიორგი/.test((document.querySelector('[data-action=devices-open]') || {}).textContent || '')`, { message: 'მფლობელის დაფა' });
    await shot(owner, '3-owner-dashboard');
    await panel(owner);
    await owner.clickEl('#devicesPanel [data-dev=check]');
    await owner.waitFor(`document.querySelector('#devYes')`);
    assert.equal(await owner.eval(`document.querySelector('#devYes').disabled`), true, 'რიცხვამდე ვერ დაადასტურებს');
    assert.equal(await number(owner, '#modal-root'), await number(phone, '#devicesPanel'));
    await noScroll(phone, 'რიცხვი');
    await shot(phone, '4-owner-check-phone');
    await shot(owner, '4-owner-check');
    await owner.waitFor(`!document.querySelector('#devYes').disabled`);
    await owner.clickEl('#devYes');
    await owner.waitFor(`Devices.view.pending === 0 && !document.querySelector('#devYes')`, { message: 'დადასტურდა' });
    await sync(owner);
    await sync(phone);
    await phone.waitFor(`Devices.view.state === 'ok'`);
    await panel(phone);
    await noScroll(phone, 'ტელეფონი, სია');
    await shot(phone, '5-phone-ok');
  });

  it('სარეზერვო ფაილი: ღია ტექსტი არ უჩანს; სხვა კომპიუტერზე კოდით აღდგება', async (t) => {
    if (skip) return t.skip(skip);
    await panel(owner);
    await owner.eval(`(window.__save = saveFile, saveFile = async (b, name) => { window.__file = { name, bytes: [...new Uint8Array(await b.arrayBuffer())] }; }, true)`);
    await owner.clickEl('#devicesPanel [data-dev=backup]');
    await owner.waitFor(`window.__file && Devices.view.backup && !Devices.view.backup.due`, { message: 'ფაილი შეინახა' });
    file = await owner.eval(`window.__file`);
    assert.match(file.name, /\.ubnebi$/);
    assert.ok(!Buffer.from(file.bytes).includes('ბერიძე'));
    await panel(owner);
    await shot(owner, '6-owner-panel');

    // მონაცემი დაიკარგა და მფლობელი ახალ კომპიუტერზეა
    await owner.eval(`(async () => { for (const m of state.members) await api('DELETE', '/api/members/' + m.id); await refresh(); return true; })()`);
    await sync(owner);
    const pc = await env.person('owner@e2e.test');
    await pc.eval(`(localStorage.setItem('ubnebi.secure', '1'), openSettingsAt('drive'), true)`);
    await pc.waitFor(`document.querySelector('#drvLogin') || document.querySelector('#wcLogin')`);
    await pc.eval(`(async () => { await Drive.signIn(''); return true; })()`);
    await pc.eval(`(window.__picks = ${JSON.stringify([env.doc(env.folder())])}, true)`);
    await pc.eval(`(async () => { await Drive.joinByPicker(); Sync.configure(Drive.remote); await runSync('pull'); return true; })()`);
    await pc.waitFor(`window.Devices && Devices.view.state === 'wait'`, { message: 'ახალი კომპიუტერი' });
    await panel(pc);
    await shot(pc, '7-new-pc');
    await pc.eval(`(devActions.restore(), true)`);
    await pc.waitFor(`document.querySelector('#devRestore')`);
    await pc.eval(`(() => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(${JSON.stringify(file.bytes)})], 'x.ubnebi')); document.querySelector('#devRestore input[type=file]').files = d.files; return true; })()`);
    await pc.fill('#devRestore input[name=code]', 'ABCD-1');
    await pc.clickEl('#devRestore button[type=submit]');
    await pc.waitFor(`!document.querySelector('#devErr').hidden`, { message: 'არასწორ კოდზე შეტყობინებაა' });
    await shot(pc, '8-restore');
    await pc.fill('#devRestore input[name=code]', code.toLowerCase());
    await pc.clickEl('#devRestore button[type=submit]');
    const okBtn = `[...document.querySelectorAll('#modal-root button')].find((b) => b.textContent.trim() === 'აღდგენა')`;
    await pc.waitFor(okBtn + ' && true', { message: 'დადასტურება' });
    await pc.eval(`(${okBtn}.click(), true)`);
    await pc.waitFor(`Devices.view.keeper && Devices.view.state === 'ok' && state.members.some((m) => m.name === 'ნინო ბერიძე')`, { message: 'აღდგა' });
    await pc.waitFor(`!document.querySelector('#devRestore')`, { message: 'ფანჯარა დაიხურა' });
    await sync(pc);
  });
});
