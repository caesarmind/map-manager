'use strict';

/* =========================================================
   დაშიფრული კრება ეკრანზე (docs/device-storage-plan.md, ეტაპი 2):
   ჩართვა → ახალი ტელეფონი ვერაფერს ხედავს → დადასტურება → მიიღო → Drive ცარიელია → გამორთვა.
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

const text = (p) => p.eval(`document.querySelector('#devicesPanel').textContent`);
const btn = (label) => `[...document.querySelectorAll('#modal-root button')].find((b) => b.textContent.trim() === '${label}')`;
const db = async () => env.readJson(env.byName('db.json')[0]);

describe('დაშიფრული კრება', () => {
  it('მფლობელი ჩამრთველით შიფრავს', async (t) => {
    if (skip) return t.skip(skip);
    owner = await env.person('owner@e2e.test');
    await owner.eval(`(async () => { await api('POST', '/api/members', { name: 'ნინო ბერიძე' }); await refresh(); openSettingsAt('drive'); return true; })()`);
    await owner.waitFor(`document.querySelector('#drvLogin')`);
    await owner.clickEl('#drvLogin');
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'ვაკე');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !LocalStore.meta.dirty && !Sync.state.busy && LocalStore.data.settings.standFileId`, { message: 'კრება შეიქმნა' });
    await owner.goto(`${env.base}/?secure=2`);
    await owner.waitFor(`window.Drive && Drive.state.folder && window.Devices && Devices.enabled()`);
    await owner.eval(`(async () => { await Devices.refresh(); const c = await Devices.prepare(); await Devices.finish(c.slice(-4)); return true; })()`);
    await sync(owner);
    assert.ok(JSON.stringify(await db()).includes('ბერიძე'));
    await panel(owner);
    await owner.clickEl('#devicesPanel [data-dev=on][data-id=only]');
    await owner.waitFor(btn('გადასვლა') + ' && true');
    await shot(owner, 's1-confirm');
    await owner.eval(`(${btn('გადასვლა')}.click(), true)`);
    await owner.waitFor(`Secure.on && !Sync.state.busy && !LocalStore.meta.dirty && document.querySelector('#devicesPanel [data-dev=off]')`, { message: 'ჩაირთო' });
    const raw = await db();
    assert.equal(raw.schemaVersion, 3);
    assert.ok(!JSON.stringify(raw).includes('ბერიძე'));
    assert.match(await text(owner), /Drive-ზე ახლა კრების მონაცემები არ დევს/);
    await shot(owner, 's2-owner-on');
  });

  it('ახალი ტელეფონი დადასტურებამდე მონაცემს ვერ ხედავს, მერე იღებს', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(closeModal(false), openSettingsAt('access'), true)`);
    await owner.waitFor(`document.querySelector('#drvInvite') && !Sync.state.busy`);
    await owner.eval(`(() => { const f = document.querySelector('#drvInvite'); f.name.value = 'გიორგი ლომიძე'; f.email.value = 'giorgi@e2e.test'; f.role.value = 'writer:editor'; f.querySelector('button[type=submit]').click(); return true; })()`);
    await owner.waitFor(`document.querySelector('#inviteDoneLink')`);
    const link = await owner.eval(`document.querySelector('#inviteDoneLink').value`);
    await sync(owner);
    phone = await env.person('giorgi@e2e.test');
    await phone.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await phone.goto(link);
    await phone.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    const picks = [env.folder(), ...['db.json', 'images.pack', 'stand.json'].map((n) => env.byName(n)[0])].filter(Boolean).map(env.doc);
    await phone.eval(`(window.__picks = ${JSON.stringify([picks])}, true)`);
    await phone.clickEl('#wcLogin');
    await phone.waitFor(`document.querySelector('#wcAccept')`);
    await phone.clickEl('#wcAccept');
    await phone.waitFor(`Devices.view.state === 'wait'`, { message: 'ტელეფონი დადასტურებას ითხოვს' });
    assert.equal(await phone.eval(`state.members.length`), 0);
    await phone.eval(`(switchView('dashboard'), true)`);
    await phone.waitFor(`document.querySelector('[data-action=devices-open]')`, { message: 'დაფაზე ჩანს' });
    assert.equal(await phone.eval(`/საიდან დავიწყოთ/.test(document.body.innerText)`), false);
    await shot(phone, 's3-phone-dashboard');
    await phone.clickEl('[data-action=devices-open]');
    await panel(phone);
    assert.match(await phone.eval(`document.querySelector('#devicesPanel [data-dev-number]').textContent`), /აქ გამოჩნდება/);
    await noScroll(phone, 'ტელეფონი');
    await shot(phone, 's4-phone-wait');

    await sync(owner);
    await owner.eval(`(closeModal(false), switchView('dashboard'), true)`);
    await owner.waitFor(`/გიორგი/.test((document.querySelector('[data-action=devices-open]') || {}).textContent || '')`, { message: 'მფლობელის დაფა' });
    await shot(owner, 's5-owner-dashboard');
    await panel(owner);
    await owner.clickEl('#devicesPanel [data-dev=check]');
    await owner.waitFor(`document.querySelector('#devYes')`);
    assert.equal(await owner.eval(`document.querySelector('#devYes').disabled`), true, 'რიცხვამდე ვერ დაადასტურებს');
    assert.equal(await number(owner, '#modal-root'), await number(phone, '#devicesPanel'));
    await noScroll(phone, 'რიცხვი');
    await shot(phone, 's6-owner-check-phone');
    await shot(owner, 's6-owner-check');
    await owner.waitFor(`!document.querySelector('#devYes').disabled`);
    await owner.clickEl('#devYes');
    await owner.waitFor(`Devices.view.pending === 0 && !document.querySelector('#devYes')`, { message: 'დადასტურდა' });
    await sync(owner);
    await panel(owner);
    assert.match(await text(owner), /ჯერ არ მიუღია: გიორგი/);
    await shot(owner, 's7-owner-waiting');
    assert.ok(!JSON.stringify(await db()).includes('ბერიძე'));
    await sync(phone);
    assert.equal(await phone.eval(`state.members.some((m) => m.name === 'ნინო ბერიძე')`), true);
    await phone.waitFor(`Devices.view.state === 'ok'`);
    await panel(phone);
    await noScroll(phone, 'ტელეფონი, სია');
    await shot(phone, 's8-phone-ok');
  });

  it('მხოლოდ სტენდზე მოწვეული: რიცხვს სტენდის გვერდზე ხედავს, დადასტურების მერე ცხრილს', async (t) => {
    if (skip) return t.skip(skip);
    const id = await owner.eval(`StandStore.info.fileId`);
    assert.ok((await env.readJson(env.byName('stand.json')[0])).secure, 'სტენდი დაშიფრულია');
    await owner.eval(`(async () => { await Drive.stand.invite(${JSON.stringify(id)}, 'st@e2e.test', ''); return true; })()`);
    const link = await owner.eval(`standLink(${JSON.stringify(id)}, 'ვაკე')`);
    const w = await env.person('st@e2e.test');
    await w.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await w.eval(`(window.__picks = ${JSON.stringify([[env.doc(env.byName('stand.json')[0])]])}, true)`).catch(() => {});
    await w.goto(link);
    await w.eval(`(window.__picks = ${JSON.stringify([[env.doc(env.byName('stand.json')[0])]])}, true)`);
    await w.waitFor(`document.querySelector('[data-action=stand-login]') || document.querySelector('#wcLogin')`);
    await w.eval(`((document.querySelector('[data-action=stand-login]') || document.querySelector('#wcLogin')).click(), true)`);
    const open = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'ცხრილის გახსნა')`;
    await w.waitFor(open + ' && true');
    await w.eval(`(${open}.click(), true)`);
    await w.waitFor(`/რიცხვი აქ გამოჩნდება/.test((document.querySelector('.stand-notice') || {}).textContent || '')`, { message: 'დადასტურებას ითხოვს' });
    await noScroll(w, 'სტენდის ტელეფონი');
    await shot(w, 's10-stand-wait');
    assert.equal(await w.eval(`standCanEdit()`), false);
    await owner.eval(`(async () => { await standSync(false); return true; })()`);
    await panel(owner);
    await owner.waitFor(`/მხოლოდ სტენდი ან ანგარიშები/.test(document.querySelector('#devicesPanel').textContent)`, { message: 'მოთხოვნა მფლობელთან' });
    await owner.clickEl('#devicesPanel [data-dev=check]');
    await owner.waitFor(`document.querySelector('#devYes')`);
    const own = await w.waitFor(`((document.querySelector('.stand-notice') || {}).textContent || '').match(/${NUM}/)?.[0].replace(/\\s/g, ' ')`, { message: 'რიცხვი სტენდის გვერდზე' });
    assert.equal(await number(owner, '#modal-root'), own);
    await shot(w, 's10b-stand-number');
    assert.equal(await owner.eval(`!!document.querySelector('#devApprover')`), false);
    await owner.waitFor(`!document.querySelector('#devYes').disabled`);
    await owner.clickEl('#devYes');
    await owner.waitFor(`!document.querySelector('#devYes')`);
    await sync(owner);
    await owner.eval(`(async () => { await standSync(false); return true; })()`);
    await w.eval(`(async () => { await standSync(true); return true; })()`);
    await w.waitFor(`!StandStore.state.wait && StandStore.doc.members.some((m) => m.name === 'ნინო ბერიძე') && standCanEdit() && !document.querySelector('.stand-notice')`, { message: 'სტენდი მოვიდა' });
    await shot(w, 's11-stand-ok');
  });

  it('ყველამ მიიღო: Drive ცარიელია; გამორთვა ღია ფაილს აბრუნებს', async (t) => {
    if (skip) return t.skip(skip);
    await sync(phone); // წინა ტესტში სია შეიცვალა
    await sync(owner);
    assert.equal((await db()).secure.lock, undefined);
    await panel(owner);
    assert.match(await text(owner), /ყველამ მიიღო/);
    await shot(owner, 's9-owner-done');
    await owner.clickEl('#devicesPanel [data-dev=off]');
    await owner.waitFor(btn('გადასვლა') + ' && true');
    await owner.eval(`(${btn('გადასვლა')}.click(), true)`);
    await owner.waitFor(`!Secure.on && !Sync.state.busy && !LocalStore.meta.dirty`, { message: 'გამოირთო' });
    assert.ok(JSON.stringify(await db()).includes('ბერიძე'));
    await sync(phone);
    assert.equal(await phone.eval(`Secure.on`), false);
  });

  it('დაშიფრული Drive-ზე რჩება: ახალ კომპიუტერს მფლობელი მხოლოდ ფურცლის კოდით ხსნის', async (t) => {
    if (skip) return t.skip(skip);
    // ახალი ფურცელი ეკრანიდან
    await panel(owner);
    const code = await owner.eval(`(async () => { const c = await Devices.prepare(); await Devices.finish(c.slice(-4)); return c; })()`);
    await sync(owner);
    assert.match(await owner.eval(`Views.devices.panel({ ...devModel(), state: 'changed', keeper: true, backup: undefined, items: undefined })`), /data-dev="takeover"/);
    await panel(owner);
    await owner.clickEl('#devicesPanel [data-dev=on][data-id=keep]');
    await owner.waitFor(btn('გადასვლა') + ' && true');
    await shot(owner, 's12-keep-confirm');
    await owner.eval(`(${btn('გადასვლა')}.click(), true)`);
    await owner.waitFor(`Secure.on && Devices.keep() && !Sync.state.busy && !LocalStore.meta.dirty && document.querySelector('#devicesPanel [data-dev=off]')`, { message: 'ჩაირთო' });
    await sync(owner);
    const raw = await db();
    assert.ok(raw.secure.lock);
    assert.ok(!JSON.stringify(raw).includes('ბერიძე'));
    await owner.waitFor(`/Drive-ზე დევს დაშიფრული ასლი. მას მხოლოდ/.test(document.querySelector('#devicesPanel').innerText)`);
    await owner.eval(`(() => { const s = document.querySelector('#devDigits'); s.value = '12'; s.dispatchEvent(new Event('change')); return true; })()`);
    await owner.waitFor(`Devices.digits() === 12`);
    await sync(owner);
    await panel(owner);
    await owner.eval(`(document.querySelector('#devDigits').scrollIntoView({ block: 'end' }), true)`);
    await shot(owner, 's13-keep-panel');

    const pc = await env.person('owner@e2e.test');
    await pc.eval(`(async () => { await Drive.signIn(''); return true; })()`);
    await pc.eval(`(window.__picks = ${JSON.stringify([env.doc(env.folder())])}, true)`);
    await pc.eval(`(async () => { await Drive.joinByPicker(); Sync.configure(Drive.remote); await runSync('pull'); return true; })()`);
    await pc.waitFor(`Secure.on && Devices.view.state === 'wait'`, { message: 'ახალი კომპიუტერი' });
    assert.equal(await pc.eval(`state.members.length`), 0);
    await panel(pc);
    await pc.waitFor(`/^${NUM}\\s${NUM}$/.test(document.querySelector('#devicesPanel [data-dev-number]').textContent)`, { message: '12 ციფრი' });
    await shot(pc, 's14-new-pc');
    await pc.clickEl('#devicesPanel [data-dev=recover]');
    await pc.waitFor(`document.querySelector('#devRecover')`);
    await pc.fill('#devRecover input', 'ABCD-1');
    await pc.clickEl('#devRecover button[type=submit]');
    await pc.waitFor(`!document.querySelector('#devErr').hidden`);
    await shot(pc, 's15-recover');
    await pc.fill('#devRecover input', code.toLowerCase());
    await pc.clickEl('#devRecover button[type=submit]');
    await pc.waitFor(`!document.querySelector('#devRecover') && Devices.view.state === 'ok' && Devices.view.keeper && state.members.some((m) => m.name === 'ნინო ბერიძე')`, { message: 'გაიხსნა' });
    await sync(pc);
  });
});
