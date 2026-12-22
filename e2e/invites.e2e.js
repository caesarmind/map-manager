'use strict';

/* =========================================================
   მოწვევა პარამეტრებიდან, თითო პასუხისმგებლობა ცალ-ცალკე: უფლება მაშინვე ეძლევა, წერილში სწორი ბმულია,
   შემოსული ხედავს თავის გვერდებს და მხოლოდ მათ. (მხოლოდ სტენდი — e2e/stand.e2e.js, S2–S3.)
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let owner;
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

const TERR = ['territories', 'journal', 'stats', 'map'];
const DUTY = [...TERR, 'stand', 'reports', 'cleaning', 'midweek', 'meetings'];
/** როლი → მენიუს ის გვერდები, რომლებიც პასუხისმგებლობაზეა მიბმული */
const ROLES = {
  editor: DUTY.filter((v) => v !== 'reports'),
  dispatcher: ['territories', 'journal'],
  'p-service': TERR,
  'p-create': TERR,
  'p-secretary': ['reports'], // განრიგების უფლება აქვს, მაგრამ მენიუში მხოლოდ თავისი საქმეა
  'p-groups': [],
  'p-midweek': ['midweek'],
  'p-weekend': ['meetings'],
  'p-cleaning': ['cleaning'],
  'c-cle-sta': ['stand', 'cleaning'],
  reader: null,
};

async function invite(role, email) {
  await owner.eval(`(closeModal(false), openSettingsAt('access'), true)`);
  await owner.waitFor(`document.querySelector('#drvInvite') && !Sync.state.busy`, { message: 'მოწვევის ფორმა' });
  await owner.eval(`(() => {
    const f = document.querySelector('#drvInvite');
    const duties = Ubnebi.domain.comboParts(${JSON.stringify(role)}); // პასუხისმგებლობა — ჩექბოქსებით, დანარჩენი — სიიდან
    f.name.value = ${JSON.stringify(`ძმა ${role}`)};
    f.email.value = ${JSON.stringify(email)};
    if (duties) duties.forEach((id) => f.querySelector('input[name=duty][value=' + id + ']').click());
    else f.role.value = ${JSON.stringify(role === 'reader' ? role : `writer:${role}`)};
    f.querySelector('button[type=submit]').click();
    return true;
  })()`);
  await owner.waitFor(`document.querySelector('#inviteDoneLink')`, { message: `${role}: მოწვევა გაიგზავნა` });
  return owner.eval(`document.querySelector('#inviteDoneLink').value`);
}

describe('მოწვევა პასუხისმგებლობის მიხედვით', { concurrency: false }, () => {
  it('კრება იქმნება', async (t) => {
    if (skip) return t.skip(skip);
    owner = await env.person('owner@e2e.test');
    await owner.eval(`(async () => {
      await api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'ჯგუფი 1' }] });
      await api('POST', '/api/members', { name: 'ნინო ბერიძე', groupId: 'g1' });
      await refresh();
      openSettingsAt('drive');
      return true;
    })()`);
    await owner.waitFor(`document.querySelector('#drvLogin')`);
    await owner.clickEl('#drvLogin');
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'მოწვევის კრება');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !LocalStore.meta.dirty && !Sync.state.busy && LocalStore.data.settings.standFileId`, { message: 'კრება შეიქმნა' });
  });

  for (const [role, pages] of Object.entries(ROLES)) {
    it(`როლი ${role}`, async (t) => {
      if (skip) return t.skip(skip);
      const email = `${role}@e2e.test`;
      const link = await invite(role, email);
      const perm = [...env.folder().permissions].find((p) => p.emailAddress === email);
      assert.equal(perm && perm.role, role === 'reader' ? 'reader' : 'writer', 'საქაღალდეზე უფლება მიეცა');
      assert.ok(env.FD.log.some((l) => l.includes('email → ' + email) && l.includes(link)), 'წერილში იგივე ბმულია');
      const reports = env.files().filter((f) => /^reports.*\.json$/.test(f.name));
      const shared = reports.filter((f) => [...f.permissions].some((p) => p.emailAddress === email && p.role === 'writer'));
      if (role === 'p-secretary') assert.ok(reports.length >= 2 && shared.length === reports.length, 'მდივანს ანგარიშების ყველა ფაილი მაშინვე ეზიარება');
      else assert.equal(shared.length, 0, 'ანგარიშები სხვას არ ეზიარება');

      const p = await env.person(email);
      await p.goto(link);
      await p.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
      const picks = [env.folder(), ...['db.json', 'images.pack', 'stand.json'].map((n) => env.byName(n)[0])].map(env.doc);
      await p.eval(`(window.__picks = ${JSON.stringify([picks])}, true)`);
      await p.clickEl('#wcLogin');
      await p.waitFor(`document.querySelector('#wcAccept')`);
      await p.clickEl('#wcAccept');
      await p.waitFor(`Drive.state.folder && LocalStore.meta.lastPullAt && !Sync.state.busy && document.querySelector('#welcome').hidden`, { message: `${role}: შეუერთდა` });
      if (pages) {
        const nav = await p.eval(`[...document.querySelectorAll('#sideNav .tab[data-view]')].filter((b) => !b.closest('li').hidden).map((b) => b.dataset.view)`);
        assert.deepEqual(nav.filter((v) => DUTY.includes(v)).sort(), [...pages].sort(), 'მენიუში თავისი გვერდებია');
        const opened = await p.eval(`(async () => { const out = []; for (const v of ${JSON.stringify(pages)}) { switchView(v); await new Promise((r) => setTimeout(r, 150)); if (view !== v || !document.querySelector('#view-' + v).textContent.trim()) out.push(v); } return out; })()`);
        assert.deepEqual(opened, [], 'ყველა გვერდი იხსნება');
      } else assert.equal(await p.eval(`isViewer()`), true);
      if (role === 'p-secretary') {
        // ყალბი Drive ფაილებს მონიშვნის გარეშეც აჩვენებს; Picker-ის გზა — e2e/reports.e2e.js
        await p.eval(`(switchView('reports'), true)`);
        await p.waitFor(`!ReportsStore.state.busy && ReportsStore.info.syncedAt && ReportsStore.info.fileIds.length && /ჯგუფი 1/.test(document.querySelector('#view-reports').textContent)`, { message: 'მდივანს ანგარიშები გაეხსნა' });
      }
      const errs = p.consoleErrors.filter((e) => !/Failed to load resource|ERR_|net::|BlockedByClient|status of (4|5)\d\d/.test(e));
      assert.deepEqual(errs, []);
    });
  }

  it('ჩექბოქსები: არაფერი მონიშნული — არ იგზავნება; ქვემოთ წერია, რა გაეზიარება', async (t) => {
    if (skip) return t.skip(skip);
    const before = env.folder().permissions.length;
    await owner.eval(`(closeModal(false), openSettingsAt('access'), true)`);
    await owner.waitFor(`document.querySelector('#drvInvite')`);
    const scope = `document.querySelector('#inviteScope').textContent`;
    const tick = (id) => owner.eval(`(document.querySelector('#drvInvite input[value=${id}]').click(), ${scope})`);
    const letter = () => owner.eval(`document.querySelector('#drvInvite').message.value`);
    assert.match(await tick('p-stand'), /მხოლოდ სტენდის ცხრილი/);
    assert.match(await letter(), /[?]stand=/);
    assert.doesNotMatch(await letter(), /join=/, 'ველშიც სტენდის ბმულია');
    assert.match(await tick('p-cleaning'), /კრების საქაღალდე/);
    assert.match(await letter(), /[?]join=/);
    await tick('p-stand');
    assert.equal(await tick('p-cleaning'), '');
    await owner.eval(`(() => { const f = document.querySelector('#drvInvite'); f.name.value = 'ძმა'; f.email.value = 'none@e2e.test'; f.querySelector('button[type=submit]').click(); return true; })()`);
    await owner.waitFor(`/ერთი პასუხისმგებლობა მაინც/.test(document.querySelector('#toast').textContent)`, { message: 'ახსნა ჩანს' });
    assert.equal(env.folder().permissions.length, before);
    assert.equal(await owner.eval(`document.querySelector('#drvInvite').email.value`), 'none@e2e.test', 'შევსებული ფორმა რჩება');
  });

  it('კრების წევრს მხოლოდ სტენდზე აღარ იწვევს: როლი სიაში იცვლება', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(closeModal(false), openSettingsAt('access'), true)`);
    await owner.waitFor(`document.querySelector('#drvInvite')`);
    await owner.eval(`(() => { const f = document.querySelector('#drvInvite'); f.name.value = 'ძმა'; f.email.value = 'p-cleaning@e2e.test'; f.querySelector('input[name=duty][value=p-stand]').click(); f.querySelector('button[type=submit]').click(); return true; })()`);
    await owner.waitFor(`/უკვე კრების წევრია/.test(document.querySelector('#toast').textContent)`, { message: 'ახსნა ჩანს' });
    assert.equal([...env.byName('stand.json')[0].permissions].length, 0);
  });
});
