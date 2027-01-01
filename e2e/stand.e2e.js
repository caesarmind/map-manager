'use strict';

/* =========================================================
   სტენდის ცხრილი — use-case ტესტები „ყალბ“ Drive-ზე: მფლობელი ქმნის ცხრილს და იწვევს
   პასუხისმგებელს მხოლოდ stand.json ფაილზე; პასუხისმგებელს უბნები არ უჩანს.
   გაშვება: npm run test:e2e. ტესტები თანმიმდევრულია.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');
const { sleep } = require('./harness');
const { openInvite, openPerson } = require('./access-page');

const OWNER = 'owner@e2e.test';
const STAND = 'stand@e2e.test';

let env = null;
let skip = false;
let owner;
let resp;
let next;
let link = '';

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

const apiCall = (p, method, url, body) => p.eval(`(async () => { const r = await api(${JSON.stringify(method)}, ${JSON.stringify(url)}, ${JSON.stringify(body)}); await refresh(); return r; })()`);
const standDoc = (p) => p.eval(`JSON.parse(JSON.stringify(StandStore.doc))`);
const standFile = () => env.byName('stand.json')[0];
const live = (list) => list.filter((x) => !x.deletedAt);
const syncStand = (p) => p.eval(`standSync(true).then((r) => r && JSON.parse(JSON.stringify(r)))`);
const until = async (fn, message) => {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return;
    await sleep(100);
  }
  assert.fail(message);
};
/** SHOTS=საქაღალდე — ეკრანის სურათები თვალით შესამოწმებლად */
const shot = async (p, name) => {
  if (!process.env.SHOTS) return;
  await sleep(300);
  const r = await p.send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync(require('path').join(process.env.SHOTS, `${name}.png`), Buffer.from(r.data, 'base64'));
};
const okConfirm = (p) => p.eval(`(() => { const b = [...document.querySelectorAll('#modal-root .btn')].find((x) => x.classList.contains('danger') || x.classList.contains('primary')); b.click(); return true; })()`);

describe('სტენდის ცხრილი Google Drive-ზე', { concurrency: false }, () => {
  it('S1 მფლობელი ადგენს ცხრილს: stand.json კრების საქაღალდეშია, შიგნით მხოლოდ სახელი და ტელეფონი', async (t) => {
    if (skip) return t.skip(skip);
    owner = await env.person(OWNER);
    await apiCall(owner, 'PUT', '/api/settings', { groups: [{ id: 'g1', name: 'ჯგუფი 1', meetings: [{ weekday: 6, time: '10:00' }] }] });
    await apiCall(owner, 'POST', '/api/members', { name: 'ნინო ბერიძე', phone: '555 11 22 33', email: 'nino@example.com', notes: 'პირადი შენიშვნა', gender: 'f', pioneer: true, groupId: 'g1' });
    await apiCall(owner, 'POST', '/api/members', { name: 'გელა კაპანაძე', gender: 'm' });
    await owner.eval(`(async () => { const fd = new FormData(); fd.append('number', '7'); fd.append('name', 'საიდუმლო უბანი'); await api('POST', '/api/territories', fd); await refresh(); return true; })()`);
    await owner.clickEl('#wcLogin').catch(() => {});
    if (!(await owner.eval(`Drive.signedIn()`))) {
      await owner.eval(`(openSettingsAt('drive'), true)`);
      await owner.waitFor(`document.querySelector('#drvLogin')`);
      await owner.clickEl('#drvLogin');
    }
    await owner.waitFor(`Drive.signedIn()`, { message: 'მფლობელი შევიდა' });
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'სტენდის კრება');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'კრება შეიქმნა' });

    // მენიუში „სტენდი“ ჩანს; ფაილი Drive-ზე კრებასთან ერთად იქმნება, ცარიელიც (მოწვევის ბმულში რომ მოხვდეს)
    assert.equal(await owner.eval(`document.querySelector('#sideNav .nav-stand').hidden`), false);
    await owner.eval(`(switchView('stand'), true)`);
    await owner.waitFor(`standView.loaded && document.querySelector('.sd [data-action="stand-tab"]')`, { message: 'სტენდის გვერდი' });
    // ფონური სინქრონიზაცია გვერდს თავიდან ხატავს — დაწკაპუნება მის მერე
    await owner.waitFor(`!standCreating && !StandStore.state.busy && StandStore.info.syncedAt && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'ფონური სინქრონიზაცია დასრულდა' });
    assert.equal(env.byName('stand.json').length, 1);

    // კვირის განრიგი ფორმით (შაბათი 10:00–12:00, საათიანი ცვლები) და თვის შევსება ღილაკით
    // ცარიელ გვერდზე ერთადერთი მთავარი ღილაკი კვირის განრიგთან მიდის
    assert.deepEqual(await owner.eval(`[...document.querySelectorAll('#view-stand .btn.primary')].map((b) => b.dataset.action + ':' + b.dataset.id)`), ['stand-tab:set']);
    await owner.clickEl('.sd-next [data-action="stand-tab"]');
    await owner.clickEl('[data-action="stand-pattern-add"]');
    await owner.waitFor(`document.querySelector('#standPatternForm')`);
    await owner.eval(`((f) => ((f.from.value = '10:00'), (f.to.value = '12:00'), true))(document.querySelector('#standPatternForm'))`);
    await owner.clickEl('#standPatternForm button[type=submit]');
    await owner.waitFor(`StandStore.doc.pattern.length === 1 && !document.querySelector('#standPatternForm')`, { message: 'კვირის განრიგი დაემატა' });
    assert.deepEqual(await owner.eval(`(({ weekday, from, to, len, who, count }) => [weekday, from, to, len, who, count])(StandStore.doc.pattern[0])`), [6, '10:00', '12:00', 60, 'all', 2]);
    // „დღეს“ თვის დასაწყისია: მხოლოდ დარჩენილი დღეები ივსება და ჩანს, თვის ბოლოს გაშვებულ ტესტში კი შაბათი შეიძლება აღარ დარჩეს
    await owner.eval(`((window.realToday = Ubnebi.dates.localDate), (Ubnebi.dates.localDate = () => window.realToday().slice(0, 8) + '01'), renderStand(), true)`);
    await owner.clickEl('.sd-tabs [data-id="list"]');
    await owner.clickEl('.sd-next [data-action="stand-fill"]');
    await owner.waitFor(`StandStore.doc.slots.length >= 8`, { message: 'თვე შეივსო: შაბათში ორი საათიანი ცვლა' });
    assert.ok((await owner.eval(`document.querySelectorAll('#view-stand .sd-shift').length`)) >= 8);

    // ავტომატური განაწილება: ნინოს ჯგუფი შაბათს 10:00-ზე იკრიბება, გელა მარტოა და ძმა-და ერთად არ ჯდება — ცვლები ნაკლული რჩება
    await owner.clickEl('[data-action="stand-auto"]');
    await owner.waitFor(`StandStore.doc.slots.some((s) => (s.memberIds || []).length === 1)`, { message: 'ავტომატური განაწილება' });
    const auto = await standDoc(owner);
    const ninoId = auto.members.find((m) => m.name === 'ნინო ბერიძე').id;
    assert.ok(live(auto.slots).every((s) => s.memberIds.length === 1 && !s.memberIds.includes(ninoId)), 'ჯგუფის შეხვედრის დროს ნინო არ ჩაისვა');
    await owner.eval(`StandStore.mutate((d) => Ubnebi.stand.clearAssigned(d, standView.year, standView.month)).then(() => ((Ubnebi.dates.localDate = window.realToday), renderStand(), true))`);

    // ბეჭდვის ფანჯარა: ასარჩევი ნაწილები, წინასწარი ნახვა ღილაკების გარეშე, Excel ფაილი
    await owner.clickEl('[data-action="stand-print"]');
    await owner.waitFor(`document.querySelector('#standPrintForm .stand-paper .stand-daycard')`, { message: 'ბეჭდვის წინასწარი ნახვა' });
    assert.deepEqual(await owner.eval(`[...document.querySelectorAll('#standPrintForm [name=part]')].map((x) => [x.value, x.checked])`), [['6|all', true]]);
    assert.equal(await owner.eval(`document.querySelectorAll('#standPrintForm button[data-action]').length`), 0);
    // ფურცელზე მორგება: რვა საათიანი ცვლა ერთ A4-ზე ეტევა, გაფრთხილება არ ჩანს
    assert.deepEqual(await owner.eval(`[!!document.querySelector('#standPreview .paper-sheet'), document.querySelector('#standFit').className, standView.fit.fits, document.querySelector('#standFitWarn').hidden]`), [true, 'hint', true, true]);
    const xlsx = await owner.eval(`(() => {
      const made = [];
      const oc = URL.createObjectURL, ac = HTMLAnchorElement.prototype.click;
      URL.createObjectURL = (b) => (made.push(b.size, b.type), oc.call(URL, b));
      HTMLAnchorElement.prototype.click = function () { made.push(this.download); };
      document.querySelector('#standXlsx').click();
      URL.createObjectURL = oc; HTMLAnchorElement.prototype.click = ac;
      return made;
    })()`);
    assert.ok(xlsx[0] > 3000 && /spreadsheetml/.test(xlsx[1]) && /\.xlsx$/.test(xlsx[2]), `Excel ფაილი: ${xlsx}`);
    // „კოპირება Excel-ისთვის“: ბუფერში ფერებიანი ცხრილიც იწერება და ტექსტიც
    await owner.eval(`StandStore.mutate((d) => { const s = d.slots.find((x) => !x.deletedAt); Ubnebi.stand.slots.update(d, s.id, { memberIds: [d.members.find((m) => m.gender === 'm').id] }); }).then(() => (standPrintForm(), true))`);
    const copied = await owner.eval(`(async () => {
      let item = null;
      const w = navigator.clipboard.write;
      navigator.clipboard.write = async (x) => { item = x[0]; };
      document.querySelector('#standCopyTable').click();
      await new Promise((r) => setTimeout(r, 200));
      navigator.clipboard.write = w;
      return [await (await item.getType('text/html')).text(), await (await item.getType('text/plain')).text()];
    })()`);
    assert.match(copied[0], /background:#cedced;color:#213957;/);
    assert.match(copied[1], /^სტენდის ცხრილი — /);
    // არაფერი მონიშნული — ქაღალდი ცარიელია
    await owner.eval(`((c) => ((c.checked = false), c.dispatchEvent(new Event('change', { bubbles: true })), true))(document.querySelector('#standPrintForm [name=part]'))`);
    await owner.waitFor(`!document.querySelector('#standPrintForm .stand-daycard')`, { message: 'წინასწარი ნახვა განახლდა' });
    await owner.eval(`(closeModal(false), true)`);

    // გაზიარება: იგივე არჩევა, მერე კითხვა: სურათი, PDF თუ Excel. სურათი სრული A4 ფურცელია — მხოლოდ მონიშნული დღეები
    await owner.eval(`(document.querySelector('#view-stand .sd-menu').open = true)`);
    await owner.clickEl('#view-stand [data-action="stand-share-month"]');
    await owner.waitFor(`document.querySelector('#standPrintForm #standImageSave') && document.querySelector('#standPreview .stand-daycard')`, { message: 'გაზიარების ფანჯარა' });
    const shared = await owner.eval(`(async () => {
      const out = { files: [], saved: '' };
      navigator.canShare = () => true;
      navigator.share = async (x) => { out.files.push(...x.files.map((f) => [f.name, f.type, f.size])); out.title = x.title; };
      closeModal(false);
      standPrintForm({ share: true });
      const b = await createImageBitmap(await paperImage(standPaper(['6|all'])).then((r) => r.blob));
      out.ratio = b.height / b.width;
      document.querySelector('#standShareGo').click();
      for (let i = 0; i < 50 && !document.querySelector('[data-share=png]:not(:disabled)'); i++) await new Promise((r) => setTimeout(r, 100));
      document.querySelector('[data-share=png]').click();
      for (let i = 0; i < 50 && !out.files.length; i++) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 50));
      out.closed = !document.querySelector('#modal-root .overlay');
      return out;
    })()`);
    assert.equal(shared.files.length, 1);
    assert.match(shared.files[0][0], /^სტენდი .*\.png$/);
    assert.equal(shared.files[0][1], 'image/png');
    assert.ok(shared.files[0][2] > 5000 && Math.min(Math.abs(shared.ratio - 297 / 210), Math.abs(shared.ratio - 210 / 297)) < 0.003, JSON.stringify(shared));
    assert.equal(shared.closed, true);
    await owner.eval(`StandStore.mutate((d) => Ubnebi.stand.clearAssigned(d, standView.year, standView.month)).then(() => (renderStand(), true))`);

    await owner.clickEl('.sd-tabs [data-id="set"]');
    // კვირის განრიგის რედაქტირება: ფორმა შევსებულია, უკვე შექმნილი ცვლები არ იცვლება
    await owner.clickEl('[data-action="stand-pattern-edit"]');
    await owner.waitFor(`document.querySelector('#standPatternForm')`);
    assert.deepEqual(await owner.eval(`((f) => [f.weekday.value, f.from.value, f.to.value, f.len.value, f.who.value])(document.querySelector('#standPatternForm'))`), ['6', '10:00', '12:00', '60', 'all']);
    const slotsBefore = await owner.eval(`StandStore.doc.slots.length`);
    await owner.eval(`((f) => ((f.to.value = '13:00'), true))(document.querySelector('#standPatternForm'))`);
    await owner.clickEl('#standPatternForm button[type=submit]');
    await owner.waitFor(`StandStore.doc.pattern[0].to === '13:00' && !document.querySelector('#standPatternForm')`, { message: 'განრიგი შეიცვალა' });
    assert.equal(await owner.eval(`StandStore.doc.slots.length`), slotsBefore);
    await owner.eval(`StandStore.mutate((d) => Ubnebi.stand.pattern.update(d, d.pattern[0].id, { to: '12:00' })).then(() => (renderStand(), true))`);

    // დროის ველი 24-საათიანია: „930“ → 09:30, არასწორი დრო ფორმას აჩერებს
    await owner.clickEl('[data-action="stand-pattern-edit"]');
    await owner.waitFor(`document.querySelector('#standPatternForm')`);
    assert.deepEqual(
      await owner.eval(`((f) => ['930', '14.5', '25:00'].map((v) => ((f.from.value = v), f.from.dispatchEvent(new Event('change', { bubbles: true })), f.from.value + (f.from.checkValidity() ? '' : '!'))).concat(f.from.type))(document.querySelector('#standPatternForm'))`),
      ['09:30', '14:05', '25:00!', 'text']
    );
    await owner.eval(`(closeModal(false), true)`);

    // პერიოდი: თვის ნაცვლად 6 კვირა — სხვა თვის დღეებიც შედის, „შემდეგი“ წინას აგრძელებს
    const monthLabel = await owner.eval(`Ubnebi.stand.rangeTitle(standRange())`);
    await owner.eval(`((s) => ((s.value = '6'), s.dispatchEvent(new Event('change', { bubbles: true })), true))(document.querySelector('#standPeriod'))`);
    await owner.waitFor(`StandStore.doc.rules.period === 6 && document.querySelector('#standStart')`, { message: 'პერიოდი 6 კვირაა' });
    const six = await owner.eval(`(() => { const r = standRange(); return [r.from, r.to, Ubnebi.stand.addDays(r.from, 41), Ubnebi.stand.weekdayOf(r.from), StandStore.doc.rules.anchor, document.querySelector('#standStart').value, Ubnebi.stand.rangeTitle(standRange())]; })()`);
    assert.equal(six[1], six[2], '42 დღე');
    assert.deepEqual([six[3], six[4], six[5]], [1, six[0], six[0]], 'ორშაბათიდან იწყება');
    assert.match(six[6], / – /);
    await owner.clickEl('.sd-tabs [data-id="list"]');
    await owner.clickEl('[data-action="stand-month"][data-id="1"]');
    assert.equal(await owner.eval(`standRange().from`), await owner.eval(`Ubnebi.stand.addDays(${JSON.stringify(six[1])}, 1)`));
    await owner.clickEl('.sd-tabs [data-id="set"]');
    await owner.eval(`((s) => ((s.value = '0'), s.dispatchEvent(new Event('change', { bubbles: true })), true))(document.querySelector('#standPeriod'))`);
    await owner.waitFor(`StandStore.doc.rules.period === 0 && !document.querySelector('#standStart')`, { message: 'ისევ კალენდარული თვე' });
    await owner.eval(`((standView.range = null), (standView.tab = 'list'), renderStand(), true)`);
    assert.equal(await owner.eval(`document.querySelector('.stand-month__label').textContent`), monthLabel);

    // სამქადაგებლო ჯგუფების ჩანართი: თითო ჯგუფი — სვეტი
    await owner.eval(`(switchView('members'), true)`);
    await owner.clickEl('#memberTabs [data-tab="groups"]');
    await owner.waitFor(`document.querySelector('#memberGroups .group-col')`, { message: 'ჯგუფების დაფა' });
    const board = await owner.eval(`[...document.querySelectorAll('#memberGroups .group-col')].map((c) => [c.querySelector('.group-col__head span').textContent, [...c.querySelectorAll('li')].map((li) => li.textContent)])`);
    assert.ok(board.some(([head, names]) => /10:00/.test(head) && names.includes('ნინო ბერიძე')), JSON.stringify(board));
    await owner.eval(`(document.querySelector('#memberTabs [data-tab="list"]').click(), switchView('stand'), true)`);

    await syncStand(owner);
    await owner.waitFor(`!StandStore.info.dirty && StandStore.info.fileId && state.settings.standFileId === StandStore.info.fileId`, { message: 'ცხრილი Drive-ზეა და id პარამეტრებშია' });
    const f = standFile();
    assert.ok(f, 'stand.json შეიქმნა');
    assert.deepEqual([...f.parents], [env.folder().id]);
    assert.equal(f.appProperties.ubnebi, 'stand');
    assert.equal(f.permissions.length, 0, 'ჯერ არავისთან არის გაზიარებული');
    const remote = await env.readJson(f);
    assert.deepEqual(
      remote.members.map((m) => Object.keys(m).sort().join()),
      ['active,gender,groupId,id,name,phone,pioneer', 'active,gender,groupId,id,name,phone,pioneer']
    );
    assert.deepEqual(remote.groups, [{ id: 'g1', name: 'ჯგუფი 1', meetings: [{ weekday: 6, time: '10:00' }] }]);
    const text = JSON.stringify(remote);
    assert.ok(!text.includes('nino@example.com') && !text.includes('პირადი შენიშვნა') && !text.includes('საიდუმლო უბანი'), 'უბნები და პირადი ველები ცხრილში არ ხვდება');
    assert.equal(remote.congregationName, 'სტენდის კრება');
    assert.ok(remote.rev >= 1);

    // id კრების მონაცემებთან ერთად ქვეყნდება (ახალი მფლობელი და რედაქტორი აქედან იგებენ)
    await owner.eval(`runSync('push').then(() => true)`);
    const db = await env.readJson(env.byName('db.json')[0]);
    assert.equal(db.settings.standFileId, f.id);
    assert.equal(env.byName('stand.json').length, 1, 'მეორე ფაილი არ შექმნილა');
  });

  it('S2 მოწვევა მხოლოდ ფაილზე: საქაღალდეზე უფლება არ ემატება, ბმული ფაილის id-ით', async (t) => {
    if (skip) return t.skip(skip);
    // პარამეტრებიდან როლით „სტენდის პასუხისმგებელი“: საქაღალდე არ ეზიარება, უფლება პირდაპირ stand.json-ზე ეძლევა და ბმული იქვე ჩანს
    await openInvite(owner, 'p-stand');
    await owner.eval(`(() => {
      const f = document.querySelector('#drvInvite');
      f.name.value = 'სტენდის ძმა';
      f.email.value = ${JSON.stringify(STAND)};
      f.querySelector('button[type=submit]').click();
      return true;
    })()`);
    await owner.waitFor(`document.querySelector('#inviteDoneLink')`, { message: 'მოწვევა გაიგზავნა, ბმული ჩანს' });
    const shown = await owner.eval(`document.querySelector('#inviteDoneLink').value`);
    assert.equal(await owner.eval(`LocalStore.data.settings.names[${JSON.stringify(STAND)}]`), 'სტენდის ძმა');
    assert.deepEqual(
      Array.from(standFile().permissions, (p) => `${p.emailAddress}:${p.role}`),
      [`${STAND}:writer`]
    );
    assert.equal(env.folder().permissions.length, 0, 'საქაღალდეზე უფლება არ დამატებულა');
    assert.equal(env.byName('db.json')[0].permissions.length, 0);
    await owner.eval(`(closeModal(false), switchView('stand'), standActions['stand-tab']('set'), true)`);
    await owner.waitFor(`[...document.querySelectorAll('#standAccess .link-block__item')].some((li) => li.textContent.includes(${JSON.stringify(STAND)}))`, { message: 'მოწვეული სიაშია' });
    link = await owner.eval(`document.querySelector('#standLink').value`);
    assert.equal(shown, link, 'პარამეტრებიდანაც სტენდის ბმული გაიცა, არა კრების');
    assert.match(link, new RegExp(`[?&]stand=${standFile().id}(&|$)`));
    assert.ok(env.FD.log.some((l) => l.includes('email → ' + STAND) && l.includes('stand=') && !l.includes('join=')), 'წერილში ბმულია');
  });

  it('S3 პასუხისმგებელი ბმულით შედის: ჩანს მხოლოდ „სტენდი“, Drive უბნებს არ აძლევს', async (t) => {
    if (skip) return t.skip(skip);
    resp = await env.person(STAND);
    await resp.goto(link);
    await resp.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`, { message: 'საწყისი ეკრანი მოწვევით' });
    assert.match(await resp.eval(`document.querySelector('#welcome .welcome__lead').textContent`), /სტენდის ცხრილის შესავსებად/);
    assert.equal(await resp.eval(`location.search`), '', 'ბმულის პარამეტრები მისამართიდან მოიხსნა');
    await resp.clickEl('#wcLogin');
    await resp.waitFor(`document.querySelector('#wcAccept')`, { message: 'ცხრილის გახსნის ღილაკი' });
    await resp.clickEl('#wcAccept');
    await resp.waitFor(`LocalStore.meta.stand && standView.loaded && view === 'stand' && document.querySelector('#welcome').hidden && document.querySelector('.sd-tabs')`, { message: 'ცხრილი გაიხსნა' });

    assert.deepEqual(await resp.eval(`LocalStore.capabilities()`), ['stand']);
    const tabs = await resp.eval(`[...document.querySelectorAll('#sideNav .tab')].filter((b) => b.offsetParent !== null).map((b) => b.dataset.view)`);
    assert.deepEqual(tabs.sort(), ['dashboard', 'schedules', 'settings', 'stand'], 'მენიუში დაფა, პარამეტრები, სტენდი და დამტკიცებული ცხრილებია');
    assert.equal(await resp.eval(`document.querySelector('#syncBar').hidden`), true);
    assert.equal(await resp.eval(`document.querySelector('#congName').textContent`), 'სტენდის კრება — სტენდი');
    const d = await resp.eval(`JSON.parse(JSON.stringify(LocalStore.data))`);
    assert.equal(d.territories.length + d.members.length + d.assignments.length, 0, 'კრების მონაცემები ამ მოწყობილობაზე არ არის');
    const doc = await standDoc(resp);
    assert.deepEqual(doc.members.map((m) => m.name).sort(), ['გელა კაპანაძე', 'ნინო ბერიძე']);
    assert.equal(doc.members.find((m) => m.name === 'ნინო ბერიძე').phone, '555 11 22 33');
    assert.equal(live(doc.slots).length >= 4, true);

    // Drive: db.json, images.pack და საქაღალდე ამ ანგარიშს არ უჩანს
    const status = (id, q = '') => resp.eval(`Drive.ensureToken().then(() => fetch('https://www.googleapis.com/drive/v3/files/${id}${q}', { headers: { Authorization: 'Bearer ' + Drive.state.token } })).then((r) => r.status)`);
    assert.equal(await status(env.byName('db.json')[0].id, '?alt=media'), 404);
    assert.equal(await status(env.byName('images.pack')[0].id, '?alt=media'), 404);
    assert.equal(await status(env.folder().id), 404);
    assert.equal(await status(standFile().id), 200);
    // აპის გზითაც: კრების მონაცემების შეცვლა აკრძალულია
    const err = await resp.eval(`api('POST', '/api/members', { name: 'უცხო' }).then(() => '', (e) => e.message)`);
    assert.ok(err, 'წევრის დამატება არ გამოდის');
    // გადატვირთვის შემდეგაც სტენდის რეჟიმია
    await resp.goto(env.base + '/');
    await resp.waitFor(`window.LocalStore && LocalStore.meta.stand && standView.loaded && view === 'dashboard' && document.querySelector('.dash-mine .focus-block')`, { message: 'გადატვირთვის შემდეგ დაფაა, სტენდის ბლოკით' });
    await resp.eval(`(switchView('stand'), true)`);
    await resp.waitFor(`document.querySelector('.sd-tabs')`);
    assert.equal(await resp.eval(`document.querySelector('#welcome').hidden`), true);
  });

  it('S3b ახალი მოწყობილობა ბმულის გარეშე: სტენდი პირდაპირ იხსნება', async (t) => {
    if (skip) return t.skip(skip);
    const p = await env.person(STAND);
    await p.clickEl('#wcLogin');
    await p.waitFor(`LocalStore.meta.stand && standView.loaded && view === 'stand' && document.querySelector('#welcome').hidden`, { message: 'სტენდი გაიხსნა' });
    assert.equal(await p.eval(`__pickerOpened`), 0);
  });

  it('S4 პასუხისმგებელი ნიშნავს მაუწყებლებს — მფლობელთან ჩანს; გაგზავნა მხოლოდ ნომრით', async (t) => {
    if (skip) return t.skip(skip);
    await resp.eval(`((standView.past = true), renderStand(), true)`); // თვის ბოლოსაც ჩანდეს ცვლა
    await resp.clickEl('.sd-shift[data-action="stand-open"]');
    await resp.waitFor(`document.querySelectorAll('#standSheet [data-on]').length === 2`, { message: 'დანიშვნის ფორმა ორი მაუწყებლით' });
    // ნინოს ჯგუფის შეხვედრა ამ დროს ემთხვევა — ფორმა აფრთხილებს, მაგრამ ხელით ჩაწერა მაინც შეიძლება
    assert.deepEqual(await resp.eval(`[...document.querySelectorAll('#standSheet [data-on]')].filter((r) => r.querySelector('.sp-why')).map((r) => r.querySelector('.sp-name').textContent)`), ['ნინო ბერიძე']);
    const revBefore = (await env.readJson(standFile())).rev;
    // ძებნაში Enter ნაპოვნს ირჩევს, ფანჯარა კი ღია რჩება
    await resp.eval(`(() => { const q = document.querySelector('#standSheetSearch'); q.value = 'გელა'; q.dispatchEvent(new Event('input', { bubbles: true })); q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return true; })()`);
    assert.equal(await resp.eval(`document.querySelectorAll('#standSheet .sp-seat--on').length`), 1);
    await resp.clickEl('#standSheet [data-on]');
    assert.equal(await resp.eval(`document.querySelector('#standFind').hidden`), true, 'ადგილები შეივსო');
    await resp.clickEl('#standSheet button[type=submit]');
    await resp.waitFor(`StandStore.doc.slots.some((s) => (s.memberIds || []).length === 2) && !document.querySelector('#standSheet')`, { message: 'დაინიშნა' });
    await syncStand(resp); // ფონურმა სინქრონიზაციამ შეიძლება დაასწრო, ამიტომ ფაილი მოწმდება და არა პასუხი
    assert.equal((await env.readJson(standFile())).rev, revBefore + 1);

    // ნომრიანს WhatsApp/Viber/SMS აქვს, უნომროს — მხოლოდ ტექსტის კოპირება
    await resp.clickEl('.sd-tabs [data-id="send"]');
    const menus = await resp.eval(`[...document.querySelectorAll('#standPeople .sd-person')].map((li) => ({ name: li.querySelector('.stand-name').textContent, links: [...li.querySelectorAll('.send-menu__list a')].map((a) => a.textContent.trim()) }))`);
    const of = (n) => menus.find((m) => m.name === n).links;
    assert.deepEqual(of('ნინო ბერიძე'), ['WhatsApp', 'Viber', 'SMS', 'ტექსტის კოპირება']);
    assert.deepEqual(of('გელა კაპანაძე'), ['ტექსტის კოპირება']);
    const wa = await resp.eval(`decodeURIComponent([...document.querySelectorAll('#view-stand .send-menu__list a')].find((a) => a.textContent.trim() === 'WhatsApp').href)`);
    assert.match(wa, /wa\.me\/995555112233\?text=გამარჯობა, ნინო ბერიძე! თქვენი სტენდის ცვლები/);
    assert.match(wa, /10:00–11:00 \(თქვენთან ერთად: გელა კაპანაძე\)/);

    await syncStand(owner);
    const doc = await standDoc(owner);
    assert.equal(live(doc.slots).filter((s) => s.memberIds.length === 2).length, 1);
    await owner.eval(`(switchView('stand'), (standView.tab = 'list'), (standView.past = true), renderStand(), true)`);
    assert.equal(await owner.eval(`document.querySelectorAll('#view-stand .stand-name').length`), 2);
  });

  it('S4b დამტკიცებული ცხრილი პასუხისმგებელსაც უჩანს: „ცხრილები“ მენიუშია, მხოლოდ სტენდით', async (t) => {
    if (skip) return t.skip(skip);
    const shown = (p, sel) => p.eval(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); return !!b && getComputedStyle(b.closest('li')).display !== 'none' && !b.closest('li').hidden; })()`);
    await resp.eval(`((standView.tab = 'list'), renderStand(), true)`);
    assert.equal(await shown(resp, '#sideNav [data-view="schedules"]'), true, 'მენიუში ჩანს');
    assert.equal(await shown(resp, '#sideNav [data-view="territories"]'), false);
    // „დღეს“ თვის დასაწყისია, რომ ქვემოთ „დამტკიცებულია“ და ბმული გამოჩნდეს თვის ბოლოსაც
    await resp.eval(`((window.realToday = Ubnebi.dates.localDate), (Ubnebi.dates.localDate = () => window.realToday().slice(0, 8) + '01'), schedApprove('stand'))`);
    await resp.waitFor(`document.querySelector('.sd-next [data-action="sched-open"]')`, { message: 'დამტკიცების მერე ცხრილის ბმული ჩანს' });
    assert.ok((await resp.eval(`document.querySelectorAll('#view-stand .sd-shift').length`)) > 0, 'სამუშაო ცხრილიც რჩება');
    await resp.clickEl('.sd-next [data-action="sched-open"]');
    await resp.waitFor(`view === 'schedules' && /ნინო/.test(document.querySelector('#schedPaper').textContent)`, { message: 'დამტკიცებული ცხრილი გაიხსნა' });
    assert.deepEqual(await resp.eval(`[...document.querySelectorAll('[data-action="sched-tab"]')].map((b) => b.dataset.id).filter((x) => x !== 'groups')`), ['stand']);
    await resp.eval(`((Ubnebi.dates.localDate = window.realToday), StandStore.mutate((d) => { for (const x of Ubnebi.stand.approvedList(d)) Ubnebi.stand.unapprove(d, x.id); }).then(() => ((standView.tab = 'send'), switchView('stand'), true)))`);
    await syncStand(resp);
    await syncStand(owner);
  });

  it('S4c სხვისი ცხრილი ადმინისტრატორთან ჩაკეტილია „რედაქტირებამდე“, მერე პასუხისმგებელი ხედავს, ვინ რა შეცვალა', async (t) => {
    if (skip) return t.skip(skip);
    await syncStand(resp);
    await syncStand(owner);
    await owner.eval(`((standView.tab = 'list'), (standView.past = true), switchView('stand'), renderStand(), true)`);
    assert.match(await owner.eval(`document.querySelector('.stand-notice').textContent`), /ცხრილს ადგენს: სტენდის ძმა\. მუშავდება, ჯერ არ არის დამტკიცებული/);
    assert.equal(await owner.eval(`document.querySelectorAll('#view-stand button.sd-shift, #view-stand .sd-next, #view-stand [data-action="stand-clear-all"]').length`), 0, 'შესაცვლელი არაფერია');
    assert.ok((await owner.eval(`document.querySelectorAll('#view-stand div.sd-shift').length`)) > 0, 'ცხრილი კი ჩანს');
    await shot(owner, 'stand-locked');
    await owner.clickEl('[data-action="stand-edit"]');
    await owner.waitFor(`/თქვენი ცვლილება მასთანაც აისახება/.test(document.querySelector('#modal-root').textContent)`);
    await okConfirm(owner);
    await owner.waitFor(`document.querySelector('#view-stand button.sd-shift')`, { message: 'რედაქტირება გაიხსნა' });
    const id = await owner.eval(`StandStore.doc.slots.find((s) => !s.deletedAt && !s.memberIds.length).id`);
    await owner.eval(`standDo((d) => Ubnebi.stand.slots.update(d, ${JSON.stringify(id)}, { notes: 'ადმინის შენიშვნა' }))`);
    await syncStand(owner);
    await syncStand(resp);
    await resp.eval(`((standView.tab = 'list'), (standView.past = true), switchView('stand'), renderStand(), true)`);
    assert.equal(await resp.eval(`!!document.querySelector('[data-action="stand-edit"]')`), false, 'პასუხისმგებელთან არ იკეტება');
    assert.match(await resp.eval(`document.querySelector('#standLast').textContent`), /ბოლოს შეცვალა: owner@e2e\.test/);
    // მფლობელის შეცვლილ ცვლას მისი სახელი აწერია, პასუხისმგებლის შევსებულს — არა
    const by = await resp.eval(`Object.fromEntries([...document.querySelectorAll('#view-stand .sd-shift')].map((b) => [b.dataset.id, (b.querySelector('.stand-by') || {}).textContent || '']))`);
    assert.match(by[id], /შეცვალა: owner@e2e\.test/);
    const mine = await resp.eval(`StandStore.doc.slots.find((s) => !s.deletedAt && s.memberIds.length === 2).id`);
    assert.equal(by[mine], '');
    await shot(resp, 'stand-changed-by');
    await owner.eval(`((standView.unlocked = ''), renderStand(), true)`);
    assert.equal(await owner.eval(`!!document.querySelector('[data-action="stand-edit"]')`), true);
    // „ჩემს საქმეში“ სტენდი თუ მონიშნულია, მფლობელთანაც ღიაა
    await owner.eval(`(state.settings.focus = { ...(state.settings.focus || {}), [Ubnebi.domain.focusKey(focusEmail())]: ['stand'] }, renderStand(), true)`);
    assert.equal(await owner.eval(`!!document.querySelector('[data-action="stand-edit"]')`), false);
    await owner.eval(`refresh().then(() => ((standView.unlocked = standRange().from), renderStand(), true))`);
    await resp.eval(`((standView.tab = 'send'), renderStand(), true)`);
  });

  it('S5 მაუწყებლის ტელეფონი მთავარ პროგრამაში იცვლება — ცხრილშიც ახლდება; უკან არაფერი ბრუნდება', async (t) => {
    if (skip) return t.skip(skip);
    const gela = (await owner.eval(`JSON.parse(JSON.stringify(state.members))`)).find((m) => m.name === 'გელა კაპანაძე');
    await apiCall(owner, 'PUT', `/api/members/${gela.id}`, { name: 'გელა კაპანაძე', phone: '599 00 11 22' });
    await owner.eval(`runSync('push').then(() => true)`);
    await until(async () => (await env.readJson(standFile())).members.some((m) => m.phone === '599 00 11 22'), 'სარკე Drive-ზე განახლდა');
    await syncStand(resp);
    assert.equal((await standDoc(resp)).members.find((m) => m.id === gela.id).phone, '599 00 11 22');
    // ჯგუფის შეხვედრის დროც მთავარი პროგრამიდან მოდის
    await apiCall(owner, 'PUT', '/api/settings', { groups: [{ id: 'g1', name: 'ჯგუფი 1', meetings: [{ weekday: 6, time: '08:30' }] }] });
    await owner.eval(`runSync('push').then(() => true)`);
    await until(async () => ((await env.readJson(standFile())).groups[0] || { meetings: [{}] }).meetings[0].time === '08:30', 'ჯგუფის დრო Drive-ზე განახლდა');
    await syncStand(resp);
    assert.equal((await standDoc(resp)).groups[0].meetings[0].time, '08:30');
    await resp.waitFor(`[...document.querySelectorAll('#view-stand .sd-person')].some((x) => x.textContent.includes('599 00 11 22'))`, { message: 'ახალი ნომერი პასუხისმგებლის ეკრანზე' });

    // პასუხისმგებელი ფაილში სიას „ცვლის“ (პირდაპირ Drive-ზე) — მთავარი პროგრამა თავის სიას აბრუნებს, db.json უცვლელია
    const before = await env.readJson(env.byName('db.json')[0]);
    await resp.eval(`(async () => {
      const id = StandStore.info.fileId;
      const head = await Drive.stand.head(id);
      const doc = await Drive.stand.fetch(id);
      doc.members = [{ id: 'evil', name: 'ჩამატებული', phone: '1', active: true }];
      doc.rev = head.rev + 1;
      await Drive.stand.store(id, doc, head.rev);
      return true;
    })()`);
    await syncStand(owner);
    const fixed = await env.readJson(standFile());
    assert.deepEqual(fixed.members.map((m) => m.name).sort(), ['გელა კაპანაძე', 'ნინო ბერიძე']);
    await owner.eval(`runSync('pull').then(() => true)`);
    const after = await env.readJson(env.byName('db.json')[0]);
    assert.deepEqual(after.members, before.members, 'კრების წევრები ცხრილიდან არ იცვლება');
    assert.equal((await owner.eval(`state.members.length`)), 2);
  });

  it('S6 ორივე ერთდროულად ცვლის — ორივე ცვლილება რჩება', async (t) => {
    if (skip) return t.skip(skip);
    await syncStand(resp);
    const slots = live((await standDoc(owner)).slots).sort((a, b) => a.date.localeCompare(b.date));
    const empty = slots.filter((s) => !s.memberIds.length);
    assert.ok(empty.length >= 2);
    const nino = (await standDoc(owner)).members.find((m) => m.name === 'ნინო ბერიძე').id;
    await owner.eval(`StandStore.mutate((d) => Ubnebi.stand.slots.update(d, ${JSON.stringify(empty[0].id)}, { notes: 'მფლობელის შენიშვნა' })).then(() => true)`);
    await resp.eval(`StandStore.mutate((d) => Ubnebi.stand.slots.update(d, ${JSON.stringify(empty[1].id)}, { memberIds: [${JSON.stringify(nino)}] })).then(() => true)`);
    await syncStand(owner);
    await syncStand(resp);
    await syncStand(owner);
    for (const p of [owner, resp]) {
      const d = await standDoc(p);
      assert.equal(d.slots.find((s) => s.id === empty[0].id).notes, 'მფლობელის შენიშვნა', p.email);
      assert.deepEqual(d.slots.find((s) => s.id === empty[1].id).memberIds, [nino], p.email);
    }
  });

  it('S6b ერთი ადამიანი ორ რამეზე: სტენდის პასუხისმგებელს ანგარიშებიც ეძლევა — მენიუში ორივეა და ორივე იხსნება', async (t) => {
    if (skip) return t.skip(skip);
    // მფლობელი ანგარიშებს Drive-ზე ინახავს და იმავე ადამიანს ანგარიშებზეც იწვევს
    await owner.eval(`(switchView('reports'), true)`);
    await owner.waitFor(`reportsView.loaded && document.querySelector('#view-reports .rep-group')`, { message: 'ანგარიშების გვერდი' });
    await owner.eval(`reportsSync(true).then(() => true)`);
    await owner.eval(`(reportsActions['rep-access'](), true)`);
    await owner.waitFor(`document.querySelector('#repInviteForm') && reportsView.people`, { message: 'მოწვევის ფორმა' });
    await owner.fill('#repInviteForm input[name=email]', STAND);
    await owner.clickEl('#repInviteForm button[type=submit]');
    await until(() => env.byName('reports.json')[0].permissions.some((p) => p.emailAddress === STAND), 'უფლება ანგარიშებზე');
    const repLink = await owner.eval(`document.querySelector('#repLink').value`);
    await owner.eval(`(closeModal(true), true)`);

    await resp.goto(repLink);
    await resp.waitFor(`window.LocalStore && document.querySelector('#wcAccept')`, { message: 'ანგარიშების მოწვევა სტენდის მოწყობილობაზე' });
    await resp.clickEl('#wcAccept');
    await resp.waitFor(`LocalStore.meta.reports && LocalStore.meta.stand && reportsView.loaded && view === 'reports' && document.querySelector('#welcome').hidden && document.querySelector('#view-reports .rep-group')`, { message: 'ანგარიშები გაიხსნა, სტენდი დარჩა' });
    assert.deepEqual(await resp.eval(`LocalStore.capabilities()`), ['stand', 'reports']);
    const tabs = () => resp.eval(`[...document.querySelectorAll('#sideNav .tab')].filter((b) => b.offsetParent !== null).map((b) => b.dataset.view)`);
    assert.deepEqual((await tabs()).sort(), ['dashboard', 'reports', 'schedules', 'settings', 'stand'], 'მენიუში ორივეა');
    assert.equal(await resp.eval(`document.querySelector('#congName').textContent`), 'სტენდის კრება — ანგარიშები');

    await resp.clickEl('#sideNav .tab[data-view="stand"]');
    await resp.waitFor(`view === 'stand' && !document.querySelector('#view-stand').hidden && document.querySelector('.sd-tabs')`, { message: 'სტენდზე გადავიდა და იქ დარჩა' });
    assert.equal(await resp.eval(`document.querySelector('#congName').textContent`), 'სტენდის კრება — სტენდი');
    assert.equal(live((await standDoc(resp)).slots).length >= 4, true);
    await resp.clickEl('#sideNav .tab[data-view="reports"]');
    await resp.waitFor(`view === 'reports' && document.querySelector('#view-reports .rep-group')`, { message: 'ანგარიშებზე დაბრუნდა' });
    // გადატვირთვის შემდეგაც ორივეა
    await resp.goto(env.base + '/');
    await resp.waitFor(`window.LocalStore && LocalStore.meta.stand && LocalStore.meta.reports && standView.loaded && document.querySelectorAll('.dash-mine .focus-block, .dash-mine .focus-calm').length === 2`, { message: 'გადატვირთვის შემდეგ დაფაზე ორივე საქმეა' });
    assert.deepEqual((await tabs()).sort(), ['dashboard', 'reports', 'schedules', 'settings', 'stand']);

    // ანგარიშების მოხსნა სტენდს არ ეხება და Google-იდან არ გამოდის
    await resp.eval(`(switchView('reports'), true)`);
    await resp.waitFor(`document.querySelector('[data-action="rep-leave"]')`);
    await resp.clickEl('[data-action="rep-leave"]');
    await resp.waitFor(`document.querySelector('#modal-root .btn.danger')`);
    await okConfirm(resp);
    await resp.waitFor(`!LocalStore.meta.reports && view === 'stand' && document.querySelector('.sd-tabs')`, { message: 'მხოლოდ სტენდი დარჩა' });
    assert.equal(await resp.eval(`Drive.signedIn()`), true);
    assert.deepEqual((await tabs()).sort(), ['dashboard', 'schedules', 'settings', 'stand']);
    await owner.eval(`(switchView('stand'), true)`);
  });

  it('S7 წვდომის მოხსნა: პასუხისმგებელი Drive-ს ვეღარ კითხულობს, ეკრანზე ახსნაა', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(switchView('stand'), standView.people = null, renderStand(), true)`);
    await owner.eval(`((standView.tab = 'set'), renderStand(), true)`);
    await owner.waitFor(`document.querySelector('[data-action="stand-revoke"]')`, { message: 'მოხსნის ღილაკი' });
    await owner.clickEl('[data-action="stand-revoke"]');
    await owner.waitFor(`document.querySelector('#modal-root .btn.danger')`);
    await okConfirm(owner);
    await until(() => standFile().permissions.length === 0, 'უფლება მოიხსნა');
    const r = await syncStand(resp);
    assert.equal(r.noAccess, true);
    await resp.waitFor(`document.querySelector('#view-stand .stand-notice') && /არ უჩანს/.test(document.querySelector('#view-stand .stand-notice').textContent)`, { message: 'ახსნა პასუხისმგებელთან' });
    assert.ok(live((await standDoc(resp)).slots).length >= 4, 'ლოკალური ასლი რჩება');
  });

  it('S8 მფლობელობის გადაცემა: სტენდის ცხრილიც ახალ მფლობელზე გადადის და მასთან იხსნება', async (t) => {
    if (skip) return t.skip(skip);
    const NEW = 'next@e2e.test';
    const kit = () => [env.folder(), env.byName('db.json')[0], env.byName('images.pack')[0], standFile()];
    // ახალ კრებაზე მკაცრი რეჟიმია: რედაქტორს როლი მოწვევამდე ეწერება, როგორც აპის მოწვევის ფორმა აკეთებს
    await apiCall(owner, 'PUT', '/api/settings', { roleOf: { ...(await owner.eval(`LocalStore.data.settings.roleOf || {}`)), [NEW]: 'editor' } });
    await owner.eval(`runSync('push').then(() => true)`);
    await owner.waitFor(`!LocalStore.meta.dirty && !Sync.state.busy`, { message: 'როლი გამოქვეყნდა' });
    await owner.eval(`Drive.invite(${JSON.stringify(NEW)}, 'writer', '').then(() => true)`);
    next = await env.person(NEW);
    const doc = (f) => env.doc(f);
    await next.eval(`(window.__picks = ${JSON.stringify([[doc(env.byName('db.json')[0]), doc(env.byName('images.pack')[0])]])}, true)`);
    await next.clickEl('#wcLogin');
    await next.waitFor(`document.querySelector('#wcJoin') || Drive.state.folder`, { message: 'საწყისი ეკრანი' });
    if (await next.eval(`!!document.querySelector('#wcJoin')`)) {
      await next.eval(`(window.__picks = ${JSON.stringify([doc(env.folder()), [doc(env.byName('db.json')[0]), doc(env.byName('images.pack')[0])]])}, true)`);
      await next.clickEl('#wcJoin');
    }
    await next.waitFor(`Drive.state.folder && Drive.state.folder.dbId && Drive.state.folder.packId && LocalStore.meta.lastPullAt && !Sync.state.busy && document.querySelector('#welcome').hidden`, { message: 'რედაქტორი შეუერთდა' });
    assert.equal(await next.eval(`state.settings.standFileId`), standFile().id, 'ფაილის id კრების მონაცემებიდან მოვიდა');
    // რედაქტორს (ყველა უფლებით) „სტენდი“ უჩანს და ცხრილი ჩამოსდის
    await next.eval(`(switchView('stand'), true)`);
    await next.waitFor(`standView.loaded && !StandStore.state.busy && StandStore.doc.slots.length >= 4`, { message: 'ცხრილი რედაქტორთან' });
    await next.eval(`((standView.tab = 'set'), renderStand(), true)`);
    assert.equal(await next.eval(`!!document.querySelector('#standInviteForm')`), false, 'მოწვევა მხოლოდ მფლობელს შეუძლია');

    await owner.eval(`runSync('pull').then(() => true)`);
    await openPerson(owner, NEW);
    await owner.clickEl(`button[data-handover="${NEW}"]`);
    await owner.waitFor(`document.querySelector('#handoverForm')`);
    await owner.clickEl('#handoverForm button[type=submit]');
    await owner.waitFor(`LocalStore.data.settings.handover && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'შეთავაზება გამოქვეყნდა' });
    assert.ok(kit().every((f) => [...f.permissions].some((p) => p.emailAddress === NEW && p.pendingOwner)), 'pendingOwner ოთხივეზე, stand.json-ის ჩათვლით');

    await next.eval(`runSync('pull').then(() => true)`);
    await next.waitFor(`document.querySelector('#handoverBar:not([hidden]) #handoverAccept')`, { message: 'შეთავაზების ზოლი' });
    await next.clickEl('#handoverAccept');
    await next.waitFor(`document.querySelector('#cfYes')`);
    await next.clickEl('#cfYes');
    await next.waitFor(`Drive.state.folder.role === 'owner' && !LocalStore.data.settings.handover && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'მფლობელობა მიღებულია' });
    assert.ok(kit().every((f) => f.ownerEmail === NEW), 'ოთხივე ფაილის მფლობელი ახალია');
    // ახალი მფლობელი ცხრილს ცვლის და იწვევს
    await next.eval(`(switchView('stand'), renderStand(), true)`);
    await next.eval(`((standView.tab = 'set'), renderStand(), true)`);
    await next.waitFor(`document.querySelector('#standInviteForm')`, { message: 'ახალ მფლობელს მოწვევის ფორმა უჩანს' });
    const r = await syncStand(next);
    assert.ok(r && !r.needPick && !r.skipped);
  });

  it('S8b დღის ასლი სტენდსაც მოიცავს, თარიღი პარამეტრებში ჩანს და „იმპორტი“ წაშლილ ცვლებს აბრუნებს', async (t) => {
    if (skip) return t.skip(skip);
    const day = await next.eval(`Ubnebi.dates.localDate()`);
    const name = `backup-jw-stand-${day}.json`;
    // დღის პირველი ასლი შეიძლება ახლა კეთდება: დასრულდეს, თორემ ის ცვლილებამდელ ცხრილს ჩაწერს
    await next.eval(`runSync('pull').then(() => true)`);
    await next.waitFor(`!backupRunning && !Drive.backupDue(${JSON.stringify(day)})`, { message: 'წინა ასლი დასრულდა' });
    // სხვა მოწყობილობამ ცხრილი შეცვალა, აქ კი ჯერ არ ჩამოსულა — ასლში ეს ცვლილებაც უნდა იყოს
    await owner.eval(`runSync('pull').then(() => true)`);
    await owner.eval(`StandStore.mutate((d) => { const s = d.slots.find((x) => !x.deletedAt); Object.assign(s, { notes: 'ახალი შენიშვნა', updatedAt: new Date().toISOString() }); }).then(() => true)`);
    await syncStand(owner);
    await until(async () => JSON.stringify(await env.readJson(standFile())).includes('ახალი შენიშვნა'), 'ცვლილება Drive-ზე');
    for (const f of env.byName(name)) env.FD.files.delete(f.id);
    await next.eval(`(localStorage.removeItem('ubnebi.backupDay'), (standLastSync = 0), true)`);
    await next.eval(`runSync('pull').then(() => true)`);
    await until(() => env.byName(name).length === 1, 'სტენდის დღის ასლი');
    const saved = await env.readJson(env.byName(name)[0]);
    const before = live(saved.doc.slots).map((x) => x.id).sort();
    assert.ok(before.length >= 4);
    assert.ok(saved.doc.slots.some((x) => x.notes === 'ახალი შენიშვნა'), 'ასლი განახლებული ცხრილისაა');
    await next.eval(`(openSettingsAt('drive'), true)`);
    await next.waitFor(`[...document.querySelectorAll('td')].some((c) => c.textContent === ${JSON.stringify(day.split('-').reverse().join('.'))})`, { message: 'ბოლო ასლის თარიღი პარამეტრებში' });
    // ყველა ცვლა წაიშალა
    await next.eval(`StandStore.mutate((d) => { const at = new Date().toISOString(); d.slots.forEach((x) => { if (!x.deletedAt) Object.assign(x, { deletedAt: at, updatedAt: at }); }); }).then(() => true)`);
    await syncStand(next);
    assert.equal(live((await env.readJson(standFile())).slots).length, 0);
    await next.eval(`(() => {
      const input = document.querySelector('#importFile');
      const dt = new DataTransfer();
      dt.items.add(new File([${JSON.stringify(JSON.stringify(saved))}], ${JSON.stringify(name)}, { type: 'application/json' }));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await next.waitFor(`document.querySelector('#cfYes')`, { message: 'აღდგენის დადასტურება' });
    await next.clickEl('#cfYes');
    await next.waitFor(`StandStore.doc.slots.filter((x) => !x.deletedAt).length === ${before.length}`, { message: 'ცვლები დაბრუნდა' });
    await syncStand(next);
    assert.deepEqual(live((await env.readJson(standFile())).slots).map((x) => x.id).sort(), before, 'Drive-ზეც');
  });

  it('S8c ტელეფონი: დღეები თარიღის რიგით, ერთი მთავარი ღილაკი, ცვლის ფანჯარა, თავიდან განაწილება და წაშლა', async (t) => {
    if (skip) return t.skip(skip);
    const p = next;
    const click = (sel) => p.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('არ არის: ' + ${JSON.stringify(sel)}); e.click(); return true; })()`);
    const slots = () => p.eval(`JSON.parse(JSON.stringify(Ubnebi.stand.monthSlots(StandStore.doc, standRange())))`);
    const foot = (sel, message) => p.waitFor(`document.querySelector('.sp-foot ${sel}')`, { message });
    await p.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
    try {
      await p.eval(`(closeModal(false), switchView('stand'), true)`);
      await p.waitFor(`document.querySelector('.sp')`, { message: 'ტელეფონის გვერდი' });
      await click('[data-action="stand-tab"][data-id="set"]');
      assert.ok(await p.eval(`!!document.querySelector('#standPeriod') && !!document.querySelector('[data-action="stand-pattern-add"]') && !!document.querySelector('#standMixed') && !!document.querySelector('#standAccess')`), 'ყველა პარამეტრი ადგილზეა');
      const pick = (v) => p.eval(`(() => { const s = document.querySelector('#standMixed'); s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await pick(30);
      await p.waitFor(`StandStore.doc.rules.mixed === 30 && document.querySelector('#standMixed').value === '30'`, { message: 'შერეული წყვილების წილი ინახება' });
      if (process.env.SHOT_MIXED) {
        await p.eval(`(document.querySelector('#standMixed').scrollIntoView({ block: 'center' }), true)`);
        const shot = await p.send('Page.captureScreenshot', { format: 'png' });
        require('node:fs').writeFileSync(process.env.SHOT_MIXED, Buffer.from((shot.result || shot).data, 'base64'));
      }
      await pick(0);
      await p.waitFor(`StandStore.doc.rules.mixed === 0`, { message: 'წილი უკან ბრუნდება' });
      await click('[data-action="stand-tab"][data-id="list"]');
      // შემდეგი პერიოდი: სულ მომავალი დღეებია, შედეგი დღევანდელ თარიღზე არ არის დამოკიდებული
      await click('[data-action="stand-month"][data-id="1"]');
      if ((await slots()).length) {
        await click('[data-action="stand-menu"]');
        await click('[data-action="stand-clear-all"]');
        await p.clickEl('#cfYes');
      }
      await foot('[data-action="stand-fill"]', 'ცარიელ პერიოდში — შექმნა');
      await click('.sp-foot [data-action="stand-fill"]');
      await foot('[data-action="stand-auto"]', 'მერე — განაწილება');
      const made = await slots();
      const titles = await p.eval(`[...document.querySelectorAll('.sp-day h2')].map((x) => x.textContent)`);
      const want = await p.eval(`[...new Set(Ubnebi.stand.monthSlots(StandStore.doc, standRange()).map((s) => s.date))].map((d) => Ubnebi.stand.dayTitle(d))`);
      assert.equal(titles.length, want.length);
      want.forEach((w, i) => assert.ok(titles[i].includes(w), `${titles[i]} — ${w}`));
      assert.ok((await p.eval(`document.documentElement.scrollWidth - innerWidth`)) <= 0, 'გვერდი გვერდზე არ იწევს');

      await click('.sp-foot [data-action="stand-auto"]');
      await foot('[data-action="appr-put"]', 'ბოლოს — დამტკიცება');
      // დამტკიცებამდე ჩანს მზა ფურცელი, პიონერების ცვლებიანად
      await click('.page-head [data-action="stand-view"]');
      await p.waitFor(`document.querySelector('#paperView .paper-sheet')`, { message: 'ნახვა' });
      assert.equal(await p.eval(`document.querySelectorAll('#paperView tbody tr, #paperView .stand-row').length >= Ubnebi.stand.monthSlots(StandStore.doc, standRange()).length`), true, 'ყველა ცვლა ფურცელზეა');
      await p.eval(`(closeModal(true), true)`);
      // შეტყობინება დაჭერას თვითონ იღებს
      const hit = await p.eval(`(() => { const r = document.querySelector('#toast').getBoundingClientRect(); const e = document.elementFromPoint(innerWidth / 2, r.top + r.height / 2); return document.querySelector('#toast.show') ? !!(e && e.closest('#toast')) : 'დაიხურა'; })()`);
      assert.notEqual(hit, false);
      await p.eval(`(document.querySelector('#toast').click(), true)`);
      assert.equal(await p.eval(`document.querySelector('#toast').className`), '');

      // ცვლის ფანჯარა: ერთი მოიხსნა, შენიშვნა და დრო შეიცვალა
      const target = (await slots()).find((s) => s.memberIds.length);
      assert.ok(target);
      await click(`[data-action="stand-open"][data-id="${target.id}"]`);
      await p.waitFor(`document.querySelector('#standSheet')`);
      await click(`#standSheet [data-off="${target.memberIds[0]}"]`);
      assert.equal(await p.eval(`document.querySelector('#standFind').hidden`), false, 'ადგილი გათავისუფლდა — სია გამოჩნდა');
      await p.eval(`(() => { const f = document.querySelector('#standSheet'); f.elements.notes.value = 'ტელეფონიდან'; f.elements.to.value = '23'; f.elements.to.dispatchEvent(new Event('change', { bubbles: true })); f.requestSubmit(); return true; })()`);
      await p.waitFor(`!document.querySelector('#standSheet')`, { message: 'შენახვის მერე ფანჯარა დაიხურა' });
      const after = (await slots()).find((s) => s.id === target.id);
      assert.equal(after.notes, 'ტელეფონიდან');
      assert.equal(after.to, '23:00', '„23“ → „23:00“');
      assert.deepEqual(after.memberIds, target.memberIds.slice(1));

      await click('.sp-foot [data-action="stand-refill"]');
      await p.clickEl('#cfYes');
      await p.waitFor(`Ubnebi.stand.byId(StandStore.doc.slots, ${JSON.stringify(target.id)}).memberIds.length`, { message: 'თავიდან განაწილდა' });
      assert.equal((await slots()).length, made.length, 'ცვლები იგივე რჩება');

      await click('.sp-foot [data-action="appr-put"]');
      await foot('[data-action="stand-month"]', 'დამტკიცების მერე — შემდეგი პერიოდი');

      await click('[data-action="stand-menu"]');
      await click('[data-action="stand-clear-all"]');
      await p.waitFor(`document.querySelector('#cfYes')`);
      assert.match(await p.eval(`document.querySelector('.modal-body').textContent`), /დამტკიცებული ვარიანტი უჩანთ/);
      await p.clickEl('#cfYes');
      await foot('[data-action="stand-fill"]', 'ყველა წაიშალა — ისევ შექმნა');
      assert.equal((await slots()).length, 0);
      assert.ok(await p.eval(`Ubnebi.stand.live(StandStore.doc.pattern).length > 0`), 'კვირის განრიგი რჩება');
    } finally {
      await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    }
    await p.waitFor(`!document.querySelector('.sp') && document.querySelector('.sd-tabs')`, { message: 'ფართო ეკრანზე ისევ სვეტებია' });
  });

  it('S8d ფართო ეკრანი: სამი ჩანართი, ერთი მთავარი ღილაკი, „⋯“ მენიუ, გასული დღეები და დამტკიცება შეუვსებელი ადგილებით', async (t) => {
    if (skip) return t.skip(skip);
    const p = next;
    const q = (e) => p.eval(e);
    const primary = () => q(`[...document.querySelectorAll('#view-stand .btn.primary')].map((b) => b.dataset.action)`);
    const menu = () => q(`[...document.querySelectorAll('.sd-menu a')].map((a) => a.dataset.action)`);
    await q(`(Object.assign(standView, { tab: 'list', range: null, past: false, only: false, tried: '' }), (window.realToday = Ubnebi.dates.localDate), (Ubnebi.dates.localDate = () => window.realToday().slice(0, 8) + '10'), switchView('stand'), renderStand(), true)`);
    try {
      assert.deepEqual(await q(`[...document.querySelectorAll('.sd-tabs button')].map((b) => b.dataset.id)`), ['list', 'send', 'set']);
      // გასული დღეები ჩაკეცილია და ერთი დაჭერით იხსნება
      const old = await q(`new Set(Ubnebi.stand.monthSlots(StandStore.doc, standRange()).filter((s) => s.date < Ubnebi.dates.localDate()).map((s) => s.date)).size`);
      assert.ok(old > 0);
      const days = await q(`document.querySelectorAll('.sp-day').length`);
      await p.clickEl('[data-action="stand-past"]');
      assert.equal(await q(`document.querySelectorAll('.sp-day').length`), days + old);
      assert.equal(await q(`document.querySelectorAll('.sp-day--past').length`), old);
      assert.equal(await q(`document.querySelectorAll('.sp-day--past .sd-free').length`), 0, 'გასულ დღეს „თავისუფალია“ აღარ აწერია');
      await p.clickEl('[data-action="stand-past"]');

      // ერთი კაცი წერია, დანარჩენი ცარიელია: მთავარი ღილაკი განაწილებაა, დამტკიცება მენიუდან
      await q(`standDo((d) => { const o = { today: Ubnebi.dates.localDate() }, r = standRange(); Ubnebi.stand.clearAssigned(d, r, null, o); const s = Ubnebi.stand.aheadSlots(d, r, null, o)[0]; Ubnebi.stand.slots.update(d, s.id, { memberIds: [d.members[0].id] }); }).then((r) => r.ok)`);
      assert.deepEqual(await primary(), ['stand-auto']);
      await p.clickEl('.sd-bar [data-action="stand-view"]');
      await p.waitFor(`document.querySelector('#paperView .paper-sheet')`, { message: 'ნახვა' });
      await p.clickEl('#paperViewPrint');
      await p.waitFor(`document.querySelector('#standPrintForm')`, { message: 'ბეჭდვამდე დღეები ირჩევა' });
      await q('(closeModal(true), true)');
      const items = await menu();
      for (const a of ['stand-slot-add', 'stand-fill', 'appr-put', 'stand-refill', 'stand-clear-assigned', 'stand-clear-empty', 'stand-clear-all']) assert.ok(items.includes(a), a);
      await p.clickEl('.sd-menu summary');
      await q(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true)`);
      assert.equal(await q(`document.querySelector('.sd-menu').open`), false, 'Escape მენიუს ხურავს');
      await p.clickEl('.sd-menu summary');
      await p.clickEl('.sd-menu [data-action="appr-put"]');
      await p.waitFor(`document.querySelector('.sd-next--next')`, { message: 'დამტკიცდა' });
      assert.deepEqual(await primary(), []);

      // „გაგზავნა“: ძებნა ადგილზე ფილტრავს
      // დამტკიცების გაუქმება და გასუფთავება იქვეა, მენიუს გახსნის გარეშე
      await p.clickEl('.sd-next--next [data-action="appr-del"]');
      await p.waitFor(`document.querySelector('#modal-root .btn.danger, #modal-root .btn.primary')`, { message: 'გაუქმებამდე კითხულობს' });
      await okConfirm(p);
      await p.waitFor(`document.querySelector('.sd-next [data-action="appr-put"], .sd-next [data-action="stand-auto"]') && document.querySelector('.sd-next [data-action="stand-clear-assigned"]')`, { message: 'გაუქმდა, „გასუფთავება“ ჩანს' });
      await p.eval(`schedApprove('stand').then(() => true)`);
      await p.waitFor(`document.querySelector('.sd-next--next')`, { message: 'ისევ დამტკიცდა' });
      await p.clickEl('.sd-next--next [data-id="send"]');
      assert.equal(await q(`document.querySelectorAll('#standPeople .sd-person').length`) >= 1, true);
      await q(`((i) => ((i.value = 'ყყყ'), i.dispatchEvent(new Event('input', { bubbles: true })), true))(document.querySelector('#standFindPerson'))`);
      assert.deepEqual(await q(`[document.querySelectorAll('#standPeople .sd-person:not([hidden])').length, document.querySelector('#standNobody').hidden]`), [0, false]);
      assert.ok((await q(`document.documentElement.scrollWidth - innerWidth`)) <= 0);
    } finally {
      await q(`((Ubnebi.dates.localDate = window.realToday), Object.assign(standView, { tab: 'list', q: '', range: null }), renderStand(), true)`);
    }
  });

  it('S9 არცერთ გვერდზე JS შეცდომა არ არის', async (t) => {
    if (skip) return t.skip(skip);
    for (const p of [owner, resp, next]) {
      const errs = p.consoleErrors.filter((e) => !/Failed to load resource|ERR_|net::|BlockedByClient|status of (4|5)\d\d/.test(e));
      assert.deepEqual(errs, [], p.email);
      assert.deepEqual(p.routeErrors, [], p.email);
    }
  });
});
