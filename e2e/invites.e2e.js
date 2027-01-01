'use strict';

/* =========================================================
   მოწვევა პარამეტრებიდან, თითო პასუხისმგებლობა ცალ-ცალკე: უფლება მაშინვე ეძლევა, წერილში სწორი ბმულია,
   შემოსული ხედავს თავის გვერდებს და მხოლოდ მათ. (მხოლოდ სტენდი — e2e/stand.e2e.js, S2–S3.)
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');
const { openInvite, openPerson } = require('./access-page');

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
const DUTY = [...TERR, 'stand', 'reports', 'cleaning', 'midweek', 'meetings', 'finance'];
/** როლი → მენიუს ის გვერდები, რომლებიც პასუხისმგებლობაზეა მიბმული */
const ROLES = {
  editor: DUTY.filter((v) => v !== 'reports'),
  dispatcher: ['territories', 'journal'],
  'p-service': TERR,
  'p-create': TERR,
  'p-secretary': ['finance', 'reports'], // ფინანსების განცხადებას ხედავს (არ ცვლის), რომ წაკითხვა არ გამორჩეთ
  'p-groups': [],
  'p-midweek': ['midweek'],
  'p-weekend': ['meetings'],
  'p-cleaning': ['cleaning'],
  'p-finance': ['finance'],
  'c-cle-sta': ['stand', 'cleaning'],
  reader: null,
};

async function invite(role, email) {
  const key = /^c-/.test(role) ? '' : role; // რამდენიმე საქმე ერთად — საერთო ფორმიდან
  await openInvite(owner, key);
  await owner.eval(`(() => {
    const f = document.querySelector('#drvInvite');
    const duties = Ubnebi.domain.comboParts(${JSON.stringify(role)}); // პასუხისმგებლობა მონიშნულია, დანარჩენი — როლის ველში
    f.name.value = ${JSON.stringify(`ძმა ${role}`)};
    f.email.value = ${JSON.stringify(email)};
    if (duties) duties.forEach((id) => { const x = f.querySelector('input[name=duty][value=' + id + ']'); if (!x.checked) x.click(); });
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
      await owner.waitFor(`document.querySelector('#drvMembers') && document.querySelector('#drvMembers').textContent.includes(${JSON.stringify(`ძმა ${role}`)}) && document.querySelector('#drvMembers').textContent.includes(${JSON.stringify(email)})`, { message: `${role}: სიაში ჩანს` });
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

  /* ---------- ცალკე ფაილები: სტენდი, ჯგუფის ზედამხედველი ---------- */
  const people = {};
  const STAND = 'stand@e2e.test';
  const OV = 'overseer@e2e.test';
  const BOTH = 'both@e2e.test';
  const has = (name, email) => [...env.byName(name)[0].permissions].filter((p) => p.emailAddress === email).map((p) => p.role)[0] || null;
  /** ფორმა: duties — მოსანიშნები, gid — ჯგუფი ზედამხედველისთვის; აბრუნებს ბმულებს */
  async function inviteSeparate(name, email, duties, gid) {
    await openInvite(owner);
    await owner.eval(`(() => {
      const f = document.querySelector('#drvInvite');
      f.name.value = ${JSON.stringify(name)};
      f.email.value = ${JSON.stringify(email)};
      ${JSON.stringify(duties)}.forEach((id) => f.querySelector('input[name=duty][value=' + id + ']').click());
      if (${JSON.stringify(gid)}) { f.overseer.click(); f.group.value = ${JSON.stringify(gid)}; f.group.dispatchEvent(new Event('change', { bubbles: true })); }
      f.querySelector('button[type=submit]').click();
      return true;
    })()`);
    await owner.waitFor(`document.querySelector('#inviteDoneLink')`, { message: `${email}: მოწვევა გაიგზავნა` });
    return owner.eval(`[...document.querySelectorAll('.stand-link input')].filter((i) => i.closest('.modal, #modal, dialog') || i.id === 'inviteDoneLink').map((i) => i.value)`);
  }
  const separate = (email) => openPerson(owner, email).then(() => owner.eval(`(() => { const p = accessPerson(accessNav.id); const tr = p.kind === 'separate' && document.querySelector('#drvMembers'); return tr ? { text: tr.textContent.replace(/\\s+/g, ' '), links: [...tr.querySelectorAll('[data-copy-link]')].map((b) => b.dataset.copyLink) } : null; })()`));
  const seen = (email) => owner.waitFor(`accessData && accessData.sep && accessPeople().some((p) => p.kind === 'separate' && p.email === ${JSON.stringify(email)})`, { message: `${email}: სიაში ჩანს` });
  async function openLink(p, link, ready) {
    await p.goto(link);
    await p.waitFor(`window.LocalStore && (document.querySelector('#wcLogin') || document.querySelector('#wcAccept'))`);
    if (await p.eval(`!!document.querySelector('#wcLogin')`)) await p.clickEl('#wcLogin');
    await p.waitFor(`document.querySelector('#wcAccept')`);
    await p.clickEl('#wcAccept');
    await p.waitFor(ready, { message: 'ბმული გაიხსნა' });
  }

  it('სტენდის პასუხისმგებელი სიაში ჩანს სახელით და თავისი ბმულით', async (t) => {
    if (skip) return t.skip(skip);
    const [link] = await inviteSeparate('ძმა სტენდი', STAND, ['p-stand'], '');
    await seen(STAND);
    const row = await separate(STAND);
    assert.match(row.text, /ძმა სტენდი.*სტენდის ცხრილი/);
    assert.deepEqual(row.links, [link], 'სიიდან იგივე ბმული კოპირდება');
    assert.equal(await owner.eval(`!!document.querySelector('#accPerson')`), false, 'კრების როლი არ აქვს');
    assert.deepEqual(await owner.eval(`accessPeople().filter((p) => p.email.startsWith('p-secretary@')).map((p) => p.kind)`), ['writer'], 'მდივანი სიაში ერთხელაა');
    // ბოქსში ორივე ჩანს: მხოლოდ სტენდზე მოწვეულიც და კრების წევრიც
    await owner.eval(`(accessGo({ p: 'role', r: 'p-stand' }), true)`);
    const text = await owner.eval(`document.querySelector('#drvMembers').textContent`);
    assert.ok(text.includes(STAND) && text.includes('c-cle-sta@e2e.test'));
    assert.deepEqual(await owner.eval(`[...document.querySelectorAll('#drvMembers [data-copy-link]')].map((b) => b.dataset.copyLink)`), [link]);
  });

  it('ჯგუფის ზედამხედველი: უფლება მხოლოდ თავის ჯგუფზე, სიაში ჯგუფი წერია, ბმული მხოლოდ მას ხსნის', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(async () => { await api('PUT', '/api/settings', { groups: [...state.settings.groups, { id: 'g2', name: 'ჯგუფი 2' }] }); await refresh(); await runSync('push'); return true; })()`);
    const links = await inviteSeparate('ძმა ზედამხედველი', OV, [], 'g2'); // g2-ის ფაილი მოწვევისას იქმნება
    assert.equal(links.length, 1);
    assert.equal(new URL(links[0]).searchParams.get('f'), env.byName('reports-g2.json')[0].id);
    assert.deepEqual([has('reports.json', OV), has('reports-g2.json', OV), has('reports-g1.json', OV), has('stand.json', OV)], ['reader', 'writer', null, null]);
    assert.equal([...env.folder().permissions].some((p) => p.emailAddress === OV), false, 'კრების საქაღალდე არ ეზიარება');
    assert.equal(env.FD.log.filter((l) => l.includes('email → ' + OV) && l.includes(links[0])).length, 1, 'ერთი წერილი სწორი ბმულით');
    await seen(OV);
    const row = await separate(OV);
    assert.match(row.text, /ძმა ზედამხედველი.*ანგარიშები: ჯგუფი 2/);
    assert.doesNotMatch(row.text, /ჯგუფი 1|ყველა ჯგუფი/);
    assert.deepEqual(row.links, links);
    const p = await env.person(OV);
    await openLink(p, links[0], `LocalStore.meta.reports && reportsView.loaded && view === 'reports' && document.querySelector('#welcome').hidden`);
    assert.deepEqual(await p.eval(`ReportsStore.groups().map((g) => g.id)`), ['g2']);
  });

  it('ზედამხედველი და სტენდი ერთად: ორი ბმული, ერთ მოწყობილობაზე ორივე იხსნება', async (t) => {
    if (skip) return t.skip(skip);
    const links = await inviteSeparate('ძმა ორივე', BOTH, ['p-stand'], 'g1');
    assert.equal(links.length, 2);
    assert.match(links[0], /[?]reports=/);
    assert.match(links[1], /[?]stand=/);
    assert.deepEqual([has('stand.json', BOTH), has('reports-g1.json', BOTH), has('reports-g2.json', BOTH)], ['writer', 'writer', null]);
    await seen(BOTH);
    assert.equal((await separate(BOTH)).links.length, 2);
    const p = await env.person(BOTH);
    await openLink(p, links[0], `LocalStore.meta.reports && document.querySelector('#welcome').hidden`);
    await openLink(p, links[1], `LocalStore.meta.stand && LocalStore.meta.reports && document.querySelector('#welcome').hidden`);
  });

  const MIX = 'mix@e2e.test';
  const navOf = (p) => p.eval(`[...document.querySelectorAll('#sideNav .tab[data-view], #sideNav [data-action=my-group]')].filter((b) => !b.closest('li').hidden).map((b) => b.dataset.view || b.dataset.action)`).then((l) => l.filter((v) => v === 'my-group' || DUTY.includes(v)).sort());
  const quiet = (p) => assert.deepEqual(p.consoleErrors.filter((e) => !/Failed to load resource|ERR_|net::|BlockedByClient|status of (4|5)\d\d/.test(e)), []);
  const groupsOf = (p) => p.eval(`(switchView('reports'), ReportsStore.refresh().then(() => ((reportsView.loaded = true), reportsSync(true))).then(() => ReportsStore.groups().map((g) => g.id)))`);

  it('ზედამხედველი კრების სხვა საქმესთან ერთად: ერთი ბმული, ორივე გვერდი, ანგარიშებიდან მხოლოდ თავისი ჯგუფი', async (t) => {
    if (skip) return t.skip(skip);
    const links = await inviteSeparate('ძმა შერეული', MIX, ['p-cleaning'], 'g2');
    assert.equal(links.length, 1);
    const files = new URL(links[0]).searchParams.get('f').split(',');
    for (const n of ['db.json', 'reports.json', 'reports-g2.json']) assert.ok(files.includes(env.byName(n)[0].id), n + ' ბმულშია');
    assert.ok(!files.includes(env.byName('reports-g1.json')[0].id));
    assert.ok(env.FD.log.some((l) => l.includes('email → ' + MIX) && l.includes(links[0])), 'წერილშიც იგივე ბმულია');
    assert.deepEqual([has('reports.json', MIX), has('reports-g2.json', MIX), has('reports-g1.json', MIX)], ['reader', 'writer', null]);
    const p = (people.mix = await env.person(MIX));
    await p.goto(links[0]);
    await p.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    await p.eval(`(window.__picks = ${JSON.stringify([[env.folder(), ...['db.json', 'images.pack', 'stand.json', 'reports.json', 'reports-g2.json'].map((n) => env.byName(n)[0])].map(env.doc)])}, true)`);
    await p.clickEl('#wcLogin');
    await p.waitFor(`document.querySelector('#wcAccept')`);
    await p.clickEl('#wcAccept');
    await p.waitFor(`Drive.state.folder && LocalStore.meta.lastPullAt && !Sync.state.busy && document.querySelector('#welcome').hidden`, { message: 'კრება გაიხსნა' });
    assert.deepEqual(await navOf(p), ['cleaning', 'my-group']);
    assert.deepEqual(await groupsOf(p), ['g2']);
    assert.equal(await p.eval(`can('reports')`), false, 'მდივნის უფლება არ ეძლევა');
    assert.equal(await p.eval(`repMine('g2') && !repMine('g1')`), true);
    quiet(p);
  });

  it('წევრების სიიდან ჯგუფი იცვლება და იხსნება', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(closeModal(false), openSettingsAt('access'), true)`);
    const change = async (gid) => {
      await openPerson(owner, MIX);
      await owner.eval(`(document.querySelectorAll('#accPerson input[name=group]').forEach((x) => { if (x.checked !== (x.value === '${gid}')) x.click(); }), document.querySelector('#accPerson button[type=submit]').click(), true)`);
    };
    await owner.waitFor(`accessData && accessData.sep`);
    await owner.eval(`(accessGo({ p: 'home', tab: 'people' }), true)`);
    await owner.waitFor(`/ჯგუფის ზედამხედველი: ჯგუფი 2/.test(document.querySelector('#drvMembers').textContent)`, { message: 'სიაში ჯგუფი წერია' });
    await change('g1');
    await owner.waitFor(`/ჯგუფის ზედამხედველი: ჯგუფი 1/.test(document.querySelector('#drvMembers').textContent)`, { message: 'ჯგუფი შეიცვალა' });
    await owner.waitFor('!LocalStore.meta.dirty && !Sync.state.busy', { message: 'გამოქვეყნდა' });
    assert.deepEqual([has('reports-g1.json', MIX), has('reports-g2.json', MIX)], ['writer', null]);
    const p = people.mix;
    await p.eval(`runSync('pull').then(() => true)`);
    assert.deepEqual(await groupsOf(p), ['g1']);
    await change('');
    await owner.waitFor(`!accessPeople().find((p) => p.email === '${MIX}').groupNames && !Sync.state.busy && !settingsBusy`, { message: 'ზედამხედველობა მოიხსნა' });
    await owner.waitFor('!LocalStore.meta.dirty && !Sync.state.busy', { message: 'გამოქვეყნდა' });
    assert.deepEqual([has('reports.json', MIX), has('reports-g1.json', MIX)], [null, null]);
    await p.eval(`runSync('pull').then(() => (render(), true))`);
    assert.deepEqual(await navOf(p), ['cleaning']);
    quiet(p);
  });

  it('რუკის გარეშე როლი: „რუკაზე ნახვა“ ღილაკი არ უჩანს და პირდაპირი გახსნაც შეცდომის გარეშე ჩერდება', async (t) => {
    if (skip) return t.skip(skip);
    const p = people.mix;
    const r = await p.eval(`(() => {
      switchView('cleaning');
      const id = 't-e2e';
      state.territories.push({ id, number: '99', name: 'სატესტო', type: 'house', geometry: { type: 'Polygon', coordinates: [[[44, 41], [44.01, 41], [44.01, 41.01], [44, 41]]] } });
      focusTerritory(id);
      const toast = document.querySelector('#toast').textContent;
      editTerritoryGeometry(id);
      const ok = goToMapView();
      state.territories.pop();
      return { shown: mapShown(), ok, view, toast };
    })()`);
    assert.deepEqual([r.shown, r.ok, r.view], [false, false, 'cleaning']);
    assert.match(r.toast, /რუკა თქვენს მენიუში არ არის/);
    quiet(p);
  });

  it('ჯგუფი „ანგარიშების“ სიიდან იხსნება: ზედამხედველობაც ეხსნება და პროგრამა ფაილს აღარ სთხოვს', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(closeModal(false), reportsSendInvite(${JSON.stringify(MIX)}, 'g2', (link) => link).then(() => runSync('push')).then(() => true))`);
    assert.deepEqual([has('reports.json', MIX), has('reports-g2.json', MIX)], ['reader', 'writer']);
    const groups = () => owner.eval(`Ubnebi.domain.focusGroups(Ubnebi.domain.focusOf(state.settings, ${JSON.stringify(MIX)}))`);
    assert.deepEqual(await groups(), ['g2']);
    await owner.eval(`(async () => { await reportsLoadPeople(); await reportsRevoke(reportsView.people.find((x) => x.email === ${JSON.stringify(MIX)}).id); return true; })()`);
    assert.deepEqual([has('reports.json', MIX), has('reports-g2.json', MIX)], [null, null]);
    assert.deepEqual(await groups(), []);
    await owner.waitFor('!LocalStore.meta.dirty && !Sync.state.busy', { message: 'გამოქვეყნდა' });
    await people.mix.eval(`runSync('pull').then(() => (render(), true))`);
    assert.deepEqual(await navOf(people.mix), ['cleaning']);
  });

  it('მნახველი ჯგუფის ზედამხედველად: ახსნა ჩანს, უფლება არსად ეძლევა', async (t) => {
    if (skip) return t.skip(skip);
    const who = 'reader@e2e.test';
    const text = await owner.eval(`reportsSendInvite('${who}', 'g2', (link) => link).then(() => '', (e) => e.message)`);
    assert.match(text, /მნახველია/);
    assert.deepEqual([has('reports.json', who), has('reports-g2.json', who)], [null, null]);
  });

  it('მდივანი ერთი ჯგუფის ზედამხედველიც არის: როლის მოხსნისას თავისი ჯგუფი რჩება', async (t) => {
    if (skip) return t.skip(skip);
    const who = 'p-secretary@e2e.test';
    const role = (id) => owner.eval(`(async () => {
      const k = Object.keys(state.settings.roleOf).find((x) => Ubnebi.domain.canonEmail(x) === '${who}');
      await api('PUT', '/api/settings', { roleOf: { ...state.settings.roleOf, [k]: '${id}' } });
      await refresh();
      await runSync('push');
      await reportsShareByRole();
      return true;
    })()`);
    await owner.eval(`focusGroupsSet('${who}', ['g2']).then(() => true)`);
    await role('p-cleaning');
    assert.deepEqual([has('reports.json', who), has('reports-g2.json', who), has('reports-g1.json', who)], ['reader', 'writer', null]);
    await owner.eval(`focusGroupsSet('${who}', []).then(() => true)`);
    await role('p-secretary');
    assert.deepEqual([has('reports.json', who), has('reports-g1.json', who)], ['writer', 'writer'], 'მდივანს ისევ ყველაფერი აქვს');
  });

  /* ---------- პროგრამაში უკვე მყოფი: ახალი წვდომა ბმულის გარეშე ---------- */
  const bar = (p) => p.eval(`document.querySelector('#offerBar').hidden ? '' : document.querySelector('#offerBar').textContent.replace(/\s+/g, ' ').trim()`);
  const doneText = () => owner.eval(`document.querySelector('#inviteDoneLink').closest('.form').textContent`);
  async function openOffer(p, ready) {
    await p.clickEl('#offerBar [data-action="offer-open"]');
    await p.waitFor(ready, { message: 'ახალი წვდომა გაიხსნა' });
    assert.equal(await bar(p), '', 'ზოლი გაქრა');
  }

  it('სტენდის პასუხისმგებელს ჯგუფიც მიეცა: პროგრამაშივე გამოუჩნდა და გახსნა', async (t) => {
    if (skip) return t.skip(skip);
    const p = (people.stand = await env.person(STAND));
    const standLinkNow = await owner.eval(`standLink(StandStore.info.fileId, state.settings.congregationName)`);
    await openLink(p, standLinkNow, `LocalStore.meta.stand && standView.loaded && document.querySelector('#welcome').hidden`);
    assert.equal(await bar(p), '');
    await inviteSeparate('ძმა სტენდი', STAND, [], 'g1');
    assert.match(await doneText(), /ბმული არ სჭირდება/);
    assert.ok(!JSON.stringify((await env.readJson(env.byName('stand.json')[0])).offers).includes('@e2e.test,'), 'ფაილში სხვისი ელფოსტა არ წერია');
    await p.eval(`standSync(true).then(() => true)`);
    await p.waitFor(`/ახალი წვდომა: ანგარიშები: ჯგუფი 1/.test(document.querySelector('#offerBar').textContent)`, { message: 'ზოლი გამოჩნდა' });
    // „მოგვიანებით“ მხოლოდ ახლა მალავს
    await p.clickEl('#offerBar [data-action="offer-later"]');
    assert.equal(await bar(p), '');
    await p.goto(env.base + '/');
    await p.waitFor(`window.LocalStore && LocalStore.meta.stand && /ახალი წვდომა/.test(document.querySelector('#offerBar').textContent)`, { message: 'შემდეგ გახსნაზე ისევ ჩანს' });
    if (!(await p.eval(`Drive.signedIn()`))) await p.eval(`Drive.signIn('').then(() => true)`);
    await openOffer(p, `LocalStore.meta.reports && LocalStore.meta.stand && view === 'reports' && reportsView.loaded && document.querySelector('#welcome').hidden && document.querySelector('.rep-group')`);
    assert.deepEqual(await p.eval(`ReportsStore.groups().map((g) => g.id)`), ['g1']);
  });

  it('ჯგუფის ზედამხედველს სტენდიც მიეცა: სარჩევიდან იგებს', async (t) => {
    if (skip) return t.skip(skip);
    const p = await env.person(OV);
    await openLink(p, (await owner.eval(`reportsLinkFor('g2')`)), `LocalStore.meta.reports && reportsView.loaded && document.querySelector('#welcome').hidden`);
    await inviteSeparate('ძმა ზედამხედველი', OV, ['p-stand'], '');
    assert.match(await doneText(), /ბმული არ სჭირდება/);
    await p.eval(`reportsSync(true).then(() => true)`);
    await p.waitFor(`/ახალი წვდომა: სტენდის ცხრილი/.test(document.querySelector('#offerBar').textContent)`, { message: 'ზოლი გამოჩნდა' });
    await openOffer(p, `LocalStore.meta.stand && LocalStore.meta.reports && view === 'stand' && document.querySelector('#welcome').hidden`);
    await owner.eval(`(async () => { const pid = 'u-${OV}'; await Drive.stand.revoke(StandStore.info.fileId, pid); await offerDrop(pid); return true; })()`);
    assert.equal((await env.readJson(env.byName('reports.json')[0])).offers.list.some((x) => x.to === 'u-' + OV), false, 'მოხსნისას შეთავაზებაც ქრება');
  });

  it('სტენდის პასუხისმგებელს კრების საქმეც მიეცა: კრება იქვე იხსნება და სტენდი არ იკარგება', async (t) => {
    if (skip) return t.skip(skip);
    const ONE = 'standonly@e2e.test';
    const [standOnly] = await inviteSeparate('ძმა მხოლოდ', ONE, ['p-stand'], '');
    const p = await env.person(ONE);
    await openLink(p, standOnly, `LocalStore.meta.stand && standView.loaded && document.querySelector('#welcome').hidden`);
    await invite('p-cleaning', ONE);
    assert.match(await doneText(), /ბმული არ სჭირდება/);
    await p.eval(`standSync(true).then(() => true)`);
    await p.waitFor(`/ახალი წვდომა: მოწვევის კრება/.test(document.querySelector('#offerBar').textContent)`, { message: 'ზოლი გამოჩნდა' });
    // Google-ის ფანჯარა დახურა: სტენდი რჩება, ნახევრად გახსნილი კრება — არა, ზოლი ისევ ჩანს
    await p.clickEl('#offerBar [data-action="offer-open"]');
    await p.waitFor(`window.__pickerOpened > 0 && document.querySelector('#welcome').hidden && /მონიშნეთ ყველა/.test(document.querySelector('#toast').textContent)`, { message: 'უარი' });
    assert.deepEqual(await p.eval(`[!!LocalStore.meta.stand, Drive.state.folder, view]`), [true, null, 'stand']);
    assert.match(await bar(p), /ახალი წვდომა/);
    await p.eval(`(window.__picks = [${JSON.stringify([env.doc(env.folder()), env.doc(env.byName('db.json')[0]), env.doc(env.byName('images.pack')[0])])}], true)`);
    await openOffer(p, `Drive.state.folder && !LocalStore.meta.stand && LocalStore.meta.lastPullAt && !Sync.state.busy && document.querySelector('#welcome').hidden`);
    const nav = await p.eval(`[...document.querySelectorAll('#sideNav .tab[data-view]')].filter((b) => !b.closest('li').hidden).map((b) => b.dataset.view)`);
    assert.deepEqual(nav.filter((v) => DUTY.includes(v)).sort(), ['cleaning', 'stand']);
    // კრების წევრს როლი სიაში ეცვლება: გვერდები სინქრონიზაციით მოდის და პროგრამა ამას ეუბნება
    await owner.eval(`(closeModal(false), setAppRole('${ONE}', 'p-midweek')).then(() => true)`);
    await p.eval(`runSync('pull').then(() => true)`);
    await p.waitFor(`/პასუხისმგებლობა შეიცვალა/.test(document.querySelector('#offerBar').textContent)`, { message: 'როლის შეცვლა ჩანს' });
    await p.clickEl('#offerBar [data-action="offer-role"]');
    assert.equal(await bar(p), '');
    assert.deepEqual(p.consoleErrors.filter((e) => !/Failed to load resource|ERR_|net::|BlockedByClient|status of (4|5)\d\d/.test(e)), []);
  });

  it('სიიდან მოხსნა: ყველა ცალკე ფაილზე წვდომა ქრება, სხვებს რჩება', async (t) => {
    if (skip) return t.skip(skip);
    await openPerson(owner, BOTH);
    await owner.clickEl('#drvMembers [data-revoke]');
    await owner.waitFor(`[...document.querySelectorAll('button.danger')].some((b) => b.textContent.trim() === 'მოხსნა')`);
    await owner.eval(`([...document.querySelectorAll('button.danger')].find((b) => b.textContent.trim() === 'მოხსნა').click(), true)`);
    await owner.waitFor(`!settingsBusy && accessPeople().every((p) => p.email !== ${JSON.stringify(BOTH)})`, { message: 'სიიდან გაქრა' });
    assert.deepEqual([has('stand.json', BOTH), has('reports.json', BOTH), has('reports-g1.json', BOTH)], [null, null, null]);
    assert.equal(has('stand.json', STAND), 'writer');
    assert.equal(has('reports-g2.json', OV), 'writer');
    await owner.eval(`(closeModal(false), true)`);
  });

  it('ჩექბოქსები: არაფერი მონიშნული — არ იგზავნება; ქვემოთ წერია, რა გაეზიარება', async (t) => {
    if (skip) return t.skip(skip);
    const before = env.folder().permissions.length;
    await openInvite(owner);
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

  it('სრული წვდომა საქმის დამატებით არ იკარგება; ✕ უკან ბრუნდება; შეუნახავ ცვლილებაზე გასვლა კითხულობს', async (t) => {
    if (skip) return t.skip(skip);
    const FULL = 'editor@e2e.test';
    const TWO = 'c-cle-sta@e2e.test';
    const role = (e) => owner.eval(`Ubnebi.domain.roleIdOf(state.settings, '${e}')`);
    const idle = `!settingsBusy && !Sync.state.busy && !LocalStore.meta.dirty`;
    const toastText = `document.querySelector('#toast').textContent`;
    const pick = async (key, duty) => {
      await openInvite(owner, key);
      await owner.fill('#drvInvite input[name=name]', 'ძმა editor');
      await owner.clickEl('#accHits [data-acc-who]');
      if (duty) await owner.eval(`(document.querySelector('#drvInvite input[name=duty][value=${duty}]').click(), true)`);
      return owner.eval(`document.querySelector('#accWho').textContent`);
    };
    const send = () => owner.eval(`(document.querySelector('#drvInvite button[type=submit]').click(), true)`);
    // ორივე გზა: საქმე ფორმაში ინიშნება, ან ბოქსიდან მოდის
    assert.match(await pick('', 'p-cleaning'), /ყველა საქმეს მოიცავს/);
    await send();
    await owner.waitFor(`/სრული წვდომა უკვე აქვს/.test(${toastText}) && ${idle}`, { message: 'ახსნა ჩანს' });
    assert.equal(await role(FULL), 'editor');
    assert.match(await pick('p-midweek'), /ამ საქმესაც მოიცავს/);
    await send();
    await owner.waitFor(`/სრული წვდომა უკვე აქვს/.test(${toastText}) && ${idle}`);
    assert.equal(await role(FULL), 'editor');
    // მდივანი და „მხოლოდ ნახვა“ უფლებას ართმევს: ჯერ ეკითხება, უარით არაფერი იცვლება
    await pick('p-secretary');
    await send();
    await owner.waitFor(`document.querySelector('#cfNo')`, { message: 'ჯერ ეკითხება' });
    await owner.clickEl('#cfNo');
    await owner.waitFor(idle);
    assert.equal(await role(FULL), 'editor');
    await pick('');
    await owner.eval(`(document.querySelector('#drvInvite input[name=role][value=reader]').click(), true)`);
    assert.equal(await owner.eval(`document.querySelector('#accPick').hidden`), true);
    assert.match(await owner.eval(`document.querySelector('#accWho').textContent`), /ჩაანაცვლებს „მხოლოდ ნახვა“/);
    await send();
    await owner.waitFor(`document.querySelector('#cfNo')`);
    await owner.clickEl('#cfNo');
    await owner.waitFor(idle);
    assert.equal(await role(FULL), 'editor');

    // უკვე დამატებულები ფორმის გახსნისთანავე ჩანან; ვისაც საქმე უკვე აბარია და მფლობელი — არა
    await openInvite(owner, 'p-midweek');
    const picks = () => owner.eval(`[...document.querySelectorAll('#accPeople [data-acc-who]')].map((b) => accessPerson(b.dataset.accWho).email)`);
    assert.equal((await picks()).length, 5);
    await owner.clickEl('#accPeople [data-acc-all]');
    const all = await picks();
    assert.ok(all.length > 5 && all.includes(FULL) && all.includes(TWO));
    assert.ok(!all.includes('owner@e2e.test') && !all.includes('p-midweek@e2e.test'));
    await owner.eval(`(document.querySelector('#accPeople [data-acc-who="' + accessPeople().find((p) => p.email === '${TWO}').id + '"]').click(), true)`);
    assert.equal(await owner.eval(`document.querySelector('#drvInvite [name=email]').value + document.querySelector('#accPeople').childElementCount`), TWO + '0', 'არჩეულია, სია იმალება');
    // ბოქსში წერია, სრული წვდომით კიდევ ვის შეუძლია; ანგარიშებზე — არა
    const can = (key) => owner.eval(`(accessGo({ p: 'role', r: '${key}' }), (document.querySelector('.acc-can') || {}).textContent || '')`);
    assert.match(await can('p-cleaning'), /სრული წვდომის მქონეებსაც:.*ძმა editor/);
    assert.equal(await can('p-secretary'), '');
    assert.equal(await can('overseer'), '');

    // ✕ და „უკან დაბრუნება“
    const before = await role(TWO);
    await owner.eval(`(accessGo({ p: 'role', r: 'p-cleaning' }), true)`);
    const id = await owner.eval(`accessPeople().find((p) => p.email === '${TWO}').id`);
    // სანამ Drive პასუხობს, სია მკრთალია და ჩანს „მუშავდება…“; შედეგის შეტყობინება მას ცვლის
    let release;
    const held = new Promise((r) => (release = r));
    t.after(() => (env.hooks.gate = null));
    env.hooks.gate = async (i) => {
      if (i.method === 'PATCH' || i.method === 'DELETE') await held;
    };
    await owner.clickEl(`#drvMembers [data-acc-drop="${id}"]`);
    await owner.waitFor(`document.querySelector('#toast.show[data-working] .spinner') && document.querySelector('#drvMembers[aria-busy]')`, { message: '„მუშავდება…“ ჩანს' });
    assert.match(await owner.eval(toastText), /მუშავდება/);
    release();
    env.hooks.gate = null;
    await owner.waitFor(`document.querySelector('#toast.show .toast-act') && ${idle}`, { message: 'დაბრუნების ღილაკი ჩანს' });
    assert.equal(await owner.eval(`!!document.querySelector('#toast[data-working]') || !!document.querySelector('#drvMembers[aria-busy]')`), false);
    assert.equal(await role(TWO), 'p-stand');
    await owner.eval(`(document.querySelector('#toast .toast-act').click(), true)`);
    await owner.waitFor(`/დაუბრუნდა/.test(${toastText}) && ${idle}`, { message: 'საქმე დაბრუნდა' });
    assert.equal(await role(TWO), before);

    // შეუნახავი ცვლილება
    await openPerson(owner, TWO);
    const back = () => owner.eval(`(document.querySelector('#drvMembers > .ctx-link').click(), true)`);
    const tick = () => owner.eval(`(document.querySelector('#accPerson input[value=p-weekend]').click(), true)`);
    await tick();
    await back();
    await owner.waitFor(`document.querySelector('#cfNo')`, { message: 'გასვლა კითხულობს' });
    await owner.clickEl('#cfNo');
    assert.equal(await owner.eval(`accessNav.p + document.querySelector('#accPerson input[value=p-weekend]').checked`), 'persontrue', 'მონიშვნა რჩება');
    // „მხოლოდ ნახვა“ საქმეებს ხსნის: ჯერ ეკითხება, უარით არაფერი იცვლება
    await owner.eval(`(document.querySelector('#accPerson input[name=mode][value=reader]').click(), document.querySelector('#accPerson button[type=submit]').click(), true)`);
    await owner.waitFor(`document.querySelector('#cfNo') && /დარბაზის დალაგება/.test(document.querySelector('#modal-root').textContent)`, { message: 'ჩამოთვლის, რა მოეხსნება' });
    await owner.clickEl('#cfNo');
    await owner.waitFor(idle);
    assert.equal(await role(TWO), before);
    assert.equal(await owner.eval(`document.querySelector('#accPerson input[name=mode]:checked').value`), 'reader', 'არჩევანი ფორმაში რჩება');
    await owner.eval(`(document.querySelector('#accPerson input[name=mode][value=duties]').click(), true)`);
    // მონიშნული საქმეები სხვა არჩევანთან იმალება და არაფერს ცვლის
    const listShown = () => owner.eval(`!!document.querySelector('#accDuties').offsetParent`);
    const mode = (m) => owner.eval(`(document.querySelector('#accPerson input[name=mode][value=${m}]').click(), true)`);
    assert.equal(await listShown(), true);
    for (const m of ['reader', 'editor']) {
      await mode(m);
      assert.equal(await listShown(), false, `${m}: სია იმალება`);
    }
    await owner.eval(`(document.querySelector('#accPerson button[type=submit]').click(), true)`);
    await owner.waitFor(`accessNav.p === 'home' && ${idle}`);
    assert.equal(await role(TWO), 'editor', 'მონიშვნები სრულ წვდომას არ ცვლის');
    await openPerson(owner, TWO);
    await mode('duties');
    await owner.eval(`(document.querySelector('#accPerson button[type=submit]').click(), true)`);
    await owner.waitFor(`/ერთი პასუხისმგებლობა მაინც/.test(${toastText}) && ${idle}`, { message: 'ცარიელი სია არ ინახება' });
    assert.equal(await role(TWO), 'editor');
    await owner.eval(`(['p-cleaning', 'p-stand'].forEach((d) => document.querySelector('#accPerson input[value=' + d + ']').click()), document.querySelector('#accPerson button[type=submit]').click(), true)`);
    await owner.waitFor(`accessNav.p === 'home' && ${idle}`);
    assert.equal(await role(TWO), before);
    await openPerson(owner, TWO);
    await tick();
    await tick(); // ისევ ისეა, როგორც შენახულია — აღარ კითხულობს
    await back();
    await owner.waitFor(`accessNav.p === 'home'`);
    assert.equal(await role(TWO), before);
  });

  it('კრების წევრი მეორედ არ იწვევა: პროგრამა ცნობს და საქმე ემატება; ბოქსიდან მოხსნისას დანარჩენი რჩება', async (t) => {
    if (skip) return t.skip(skip);
    await openInvite(owner);
    await owner.eval(`(() => { const f = document.querySelector('#drvInvite'); f.name.value = 'ძმა'; f.email.value = 'p-cleaning@e2e.test'; f.querySelector('input[name=duty][value=p-stand]').click(); f.querySelector('button[type=submit]').click(); return true; })()`);
    await owner.waitFor(`/უკვე კრების წევრია/.test(document.querySelector('#toast').textContent)`, { message: 'ახსნა ჩანს' });
    assert.equal(has('stand.json', 'p-cleaning@e2e.test'), null);
    const MEMBER = 'p-cleaning@e2e.test';
    const role = () => owner.eval(`Ubnebi.domain.roleIdOf(state.settings, '${MEMBER}')`);
    assert.equal(await role(), 'p-cleaning', 'როლი არ ჩანაცვლებულა');
    // ბოქსიდან: სახელით აირჩევა, Gmail აღარ იკითხება, წერილი არ იგზავნება
    const mails = env.FD.log.filter((l) => l.includes('email → ' + MEMBER)).length;
    await openInvite(owner, 'p-midweek');
    await owner.fill('#drvInvite input[name=name]', 'ძმა p-clean');
    await owner.clickEl('#accHits [data-acc-who]');
    assert.equal(await owner.eval(`document.querySelector('#drvInvite input[name=email]').type`), 'hidden');
    await owner.clickEl('#drvInvite button[type=submit]');
    await owner.waitFor(`!settingsBusy && !Sync.state.busy && !LocalStore.meta.dirty && accessNav.p === 'role' && document.querySelector('#drvMembers').textContent.includes('${MEMBER}')`, { message: 'ბოქსში ჩანს' });
    assert.deepEqual([...require('../src/domain').comboParts(await role())].sort(), ['p-cleaning', 'p-midweek']);
    assert.equal(env.FD.log.filter((l) => l.includes('email → ' + MEMBER)).length, mails);
    // მოხსნა: მეორე საქმე რჩება
    const id = await owner.eval(`accessPeople().find((p) => p.email === '${MEMBER}').id`);
    await owner.clickEl(`#drvMembers [data-acc-drop="${id}"]`);
    await owner.waitFor(`!settingsBusy && !Sync.state.busy && !document.querySelector('#drvMembers').textContent.includes('${MEMBER}')`, { message: 'ბოქსიდან გაქრა' });
    assert.equal(await role(), 'p-cleaning');
    // ბოლო საქმე: ჯერ ეკითხება, უარზე არაფერი იცვლება, თანხმობაზე წვდომაც იხსნება
    await owner.eval(`(accessGo({ p: 'role', r: 'p-cleaning' }), true)`);
    await owner.clickEl(`#drvMembers [data-acc-drop="${id}"]`);
    await owner.waitFor(`document.querySelector('#cfNo')`);
    assert.match(await owner.eval(`document.querySelector('#modal-root').textContent`), /ბოლო პასუხისმგებლობა/);
    await owner.clickEl('#cfNo');
    await owner.waitFor(`!settingsBusy`);
    assert.equal(await role(), 'p-cleaning');
    await owner.clickEl(`#drvMembers [data-acc-drop="${id}"]`);
    await owner.waitFor(`document.querySelector('#cfYes')`);
    await owner.clickEl('#cfYes');
    await owner.waitFor(`!settingsBusy && !Sync.state.busy`);
    assert.equal(env.folder().permissions.some((p) => p.emailAddress === MEMBER), false);
    // „უკან“ ღილაკი: ფორმა → ბოქსი → ბოქსების სია, პარამეტრებიდან არ გადის
    const back = async (want) => {
      await owner.waitFor(`!backMoving`); // წინა დაჭერის დამუშავება დასრულდა
      await owner.eval(`(setTimeout(() => history.back(), 0), true)`);
      await owner.waitFor(`view === 'settings' && accessNav.p === '${want}' && !!document.querySelector('#drvMembers')`, { message: `უკან → ${want}` });
    };
    await owner.eval(`(accessGo({ p: 'role', r: 'p-cleaning' }), true)`);
    await owner.clickEl('#drvMembers [data-acc="add:p-cleaning"]');
    await owner.waitFor(`document.querySelector('#drvInvite')`);
    await back('role');
    await back('home');
    assert.equal(await role(), null);
  });
});
