'use strict';

/* =========================================================
   მაუწყებლების გვერდი. კომპიუტერზე: ცხრილი, ფილტრები, რიგი, ბარათი და ფორმა გვერდით პანელში.
   ტელეფონზე: სტრიქონები დარეკვით, ჯგუფების მოკლე სია. Excel: ნაჩვენები სია და ჯგუფები A4-ზე.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;

const J = JSON.stringify;
const size = (width) => page.send('Emulation.setDeviceMetricsOverride', { width, height: 812, deviceScaleFactor: 1, mobile: width < 700 });
const click = (sel) => page.eval(`(() => { const e = document.querySelector(${J(sel)}); if (!e) throw new Error('არ არის: ' + ${J(sel)}); e.click(); return true; })()`);
const type = (sel, text) => page.eval(`(() => { const e = document.querySelector(${J(sel)}); e.value = ${J(text)}; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const shown = (sel) => page.eval(`(() => { const e = document.querySelector(${J(sel)}); return !!e && e.checkVisibility(); })()`);
const text = (sel) => page.eval(`document.querySelector(${J(sel)}).textContent`);
const has = (sel, message) => page.waitFor(`document.querySelector(${J(sel)})`, { message });
const names = () => page.eval(`[...document.querySelectorAll('#memberList .mb-name')].map((e) => e.textContent)`);
const idOf = (name) => page.eval(`state.members.find((m) => m.name === ${J(name)}).id`);
const open = async (name) => click(`#memberList [data-action="member-show"][data-id="${await idOf(name)}"]`);
const PEOPLE = [
  { name: 'ნინო ბერიძე', phone: '555 11 22 33', gender: 'f', pioneer: true, groupId: 'g1', active: false },
  { name: 'გელა ლომიძე', phone: '555 44 55 66', gender: 'm', groupId: 'g1', active: true },
  { name: 'ანა წერეთელი', phone: '', groupId: 'g2', active: true },
  { name: 'დათო კაპანაძე', phone: '555 77 88 99', gender: 'm', groupId: '', active: true },
];

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('members@e2e.test');
  await size(1280);
  await page.eval(`(async () => {
    const R = (...a) => LocalStore.request(...a);
    const groups = [{ id: 'g1', name: 'ჯგუფი 1', meetings: [{ weekday: 6, time: '10:00' }] }, { id: 'g2', name: 'ჯგუფი 2', meetings: [] }];
    await R('PUT', '/api/settings', { groups });
    const ids = [];
    for (const p of ${J(PEOPLE)}) ids.push((await R('POST', '/api/members', p)).id);
    await R('PUT', '/api/settings', { groups: [{ ...groups[0], overseerId: ids[1] }, groups[1]] });
    const fd = new FormData();
    fd.set('number', '7');
    const t = await R('POST', '/api/territories', fd);
    await R('POST', '/api/assignments', { territoryId: t.id, memberId: ids[0], assignedAt: '2026-01-10', dueAt: '2026-05-10' });
    // ჩამოტვირთვის ნაცვლად ვინახავთ, რა ჩაიწერა ფაილში
    window.__files = [];
    window.saveXlsx0 = Ubnebi.xlsx.build;
    Ubnebi.xlsx.build = (sheets) => (__files.push(sheets[0]), saveXlsx0(sheets));
    window.saveFile = (bytes, name) => (__files[__files.length - 1].file = name);
    await refresh();
    switchView('members');
  })()`);
});
after(async () => {
  if (env) await env.stop();
});

describe('მაუწყებლები', { concurrency: false }, () => {
  it('ცხრილი: ლაბელები, სტენდის სვეტი, რიგი, ჯგუფის ფილტრი; ძებნა ყველა ჯგუფში ეძებს', async (t) => {
    if (skip) return t.skip(skip);
    await has('#memberList .mb-table', 'ცხრილი');
    assert.deepEqual(await names(), ['ანა წერეთელი', 'გელა ლომიძე', 'დათო კაპანაძე', 'ნინო ბერიძე']);
    const row = await text('#memberList tbody tr:last-child');
    assert.match(row, /ნინო ბერიძე.*და.*პიონერი.*ლომიძე.*555 11 22 33.*არა.*№7/s);
    assert.doesNotMatch(row, /ჯგუფი 1/, 'ზედამხედველიანი ჯგუფი მხოლოდ გვარით ჩანს');
    assert.equal(await page.eval(`document.querySelectorAll('#memberList .mb-tag:is(button), #memberList button .mb-tag').length`), 0, 'ლაბელი ღილაკი არ არის');
    await click('[data-action="member-sort"][data-id="terr"]');
    assert.equal((await names())[0], 'ნინო ბერიძე');
    await click('[data-action="member-sort"][data-id="name"]');
    await click('[data-action="member-filter"][data-id="g1"]');
    assert.deepEqual(await names(), ['გელა ლომიძე', 'ნინო ბერიძე']);
    await type('#memberSearch', '7788');
    assert.deepEqual(await names(), ['დათო კაპანაძე']);
    assert.match(await text('#memberChips'), /ნაპოვნია 1/);
    await type('#memberSearch', '');
    assert.deepEqual(await names(), ['გელა ლომიძე', 'ნინო ბერიძე']);
  });

  it('ფილტრი სტენდით: ვინ დგას და ვინ არა', async (t) => {
    if (skip) return t.skip(skip);
    await click('[data-action="member-filter"][data-id="stand"]');
    assert.deepEqual(await names(), ['ანა წერეთელი', 'გელა ლომიძე', 'დათო კაპანაძე']);
    await click('[data-action="member-filter"][data-id="nostand"]');
    assert.deepEqual(await names(), ['ნინო ბერიძე']);
    await click('[data-action="member-filter"][data-id="g1"]');
  });

  it('Excel: მიდის ის, რაც სიაში ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(await text('[data-action="member-xlsx"] .mb-n'), '2');
    await click('[data-action="member-xlsx"]');
    const s = await page.eval(`__files.at(-1)`);
    assert.deepEqual(s.rows.slice(2).map((r) => r[0].v), ['გელა ლომიძე', 'ნინო ბერიძე']);
    assert.match(s.file, /^მაუწყებლები · ლომიძე\.xlsx$/);
    assert.match(s.rows[0][0].v, /^მაუწყებლები · ლომიძე/);
    await click('[data-action="member-filter"][data-id="all"]');
    await click('[data-action="member-xlsx"]');
    assert.equal(await page.eval(`__files.at(-1).rows.length`), 2 + 4);
  });

  it('ბარათი გვერდით პანელშია; შეცვლა მხოლოდ ფორმიდან, „გაუქმება“ ბარათზე აბრუნებს', async (t) => {
    if (skip) return t.skip(skip);
    await open('ნინო ბერიძე');
    await has('.overlay--side .mb-view', 'პანელი');
    assert.match(await text('.mb-view'), /555 11 22 33.*ლომიძე.*და.*პიონერი.*სტენდი.*№7/s);
    await click('.mb-view [data-action="member-edit"]');
    await has('.overlay--side #memberForm', 'ფორმა');
    await click('#memberForm [data-close]');
    await has('.overlay--side .mb-view', 'უკან ბარათზე');
    await click('.mb-view [data-action="member-edit"]');
    await click('#memberForm [data-sex="f"]'); // მეორე დაჭერა მონიშვნას ხსნის
    await click('#memberForm [name="active"]');
    await click('#memberForm [type="submit"]');
    await page.waitFor(`document.querySelector('.overlay--side .mb-view') && state.members.find((m) => m.name === 'ნინო ბერიძე').active`, { message: 'შეინახა' });
    assert.equal(await page.eval(`state.members.find((m) => m.name === 'ნინო ბერიძე').gender || ''`), '');
    assert.equal(await page.eval(`document.querySelector('#memberList tr.on').dataset.id`), await idOf('ნინო ბერიძე'));
  });

  it('ღია პანელი გაფრთხილების ზოლებს არ ფარავს', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(closeModal(true), true)`);
    await open('ნინო ბერიძე');
    await has('.overlay--side .mb-view', 'პანელი');
    for (const sel of ['#syncBanner', '#offerBar']) {
      const [bar, panel] = await page.eval(`(() => {
        const e = document.querySelector(${J(sel)});
        const was = e.hidden;
        e.hidden = false;
        const r = [e.getBoundingClientRect().right, document.querySelector('.overlay--side').getBoundingClientRect().left];
        e.hidden = was;
        return r;
      })()`);
      assert.ok(bar > 0 && bar <= panel, `${sel}: ${bar} > ${panel}`);
    }
    await page.eval(`(closeModal(true), true)`);
  });

  it('პიონერი და სტენდი: ბარათიდან ერთი დაჭერით; მონიშვნის რეჟიმში პირდაპირ სიიდან', async (t) => {
    if (skip) return t.skip(skip);
    const saved = (name, f) => page.eval(`LocalStore.request('GET', '/api/data').then((d) => !!d.members.find((m) => m.name === ${J(name)}).${f})`);
    const until = async (name, f, want) => {
      for (let i = 0; i < 40 && (await saved(name, f)) !== want; i++) await new Promise((r) => setTimeout(r, 100));
      assert.equal(await saved(name, f), want, `${name}: ${f}`);
    };
    const [gela, dato, ana] = [await idOf('გელა ლომიძე'), await idOf('დათო კაპანაძე'), await idOf('ანა წერეთელი')];
    await open('გელა ლომიძე');
    const inCard = `.mb-view [data-action="member-mark"][data-id="${gela}|pioneer"]`;
    await click(inCard);
    await until('გელა ლომიძე', 'pioneer', true);
    await page.waitFor(`/პიონერი/.test(document.querySelector('#memberList tr[data-id="${gela}"]').textContent)`, { message: 'სიაშიც ჩანს' });
    await click(inCard);
    await until('გელა ლომიძე', 'pioneer', false);
    await page.eval(`(closeModal(true), true)`);
    for (const w of [1280, 375]) {
      await size(w);
      if (w === 375) await click('[data-action="member-menu"]');
      await click('[data-action="member-marking"][data-id="1"]');
      await has('#memberList .mb-mark', 'მონიშვნის რეჟიმი');
      assert.equal(await page.eval(`document.documentElement.scrollWidth`), w);
      // ზედიზედ, ლოდინის გარეშე: არცერთი დაჭერა არ იკარგება
      const taps = [`${dato}|pioneer`, `${ana}|pioneer`, `${ana}|active`, `${dato}|active`];
      const flip = () => page.eval(`(${J(taps)}.forEach((k) => document.querySelector('#memberList [data-action="member-mark"][data-id="' + k + '"]').click()), true)`);
      await flip();
      await until('დათო კაპანაძე', 'pioneer', true);
      await until('ანა წერეთელი', 'pioneer', true);
      await until('ანა წერეთელი', 'active', false);
      await until('დათო კაპანაძე', 'active', false);
      await new Promise((r) => setTimeout(r, 1200)); // გვერდი თავიდან დაიხატა
      assert.equal(await page.eval(`document.querySelector('#memberList [data-id="${ana}|active"]').getAttribute('aria-pressed')`), 'false');
      await flip();
      await until('დათო კაპანაძე', 'active', true);
      await until('ანა წერეთელი', 'pioneer', false);
      await click('#memberList .sp-foot [data-action="member-marking"]');
      assert.equal(await shown('#memberList .mb-mark'), false);
    }
    await size(1280);
    await has('#memberList .mb-table', 'ისევ ცხრილი');
  });

  it('ჩექბოქსები: რამდენიმეს ერთად ეცვლება ჯგუფი, პიონერი და სტენდი; ცვლილება უკან ბრუნდება', async (t) => {
    if (skip) return t.skip(skip);
    const saved = (f) => page.eval(`LocalStore.request('GET', '/api/data').then((d) => ['გელა ლომიძე', 'დათო კაპანაძე', 'ანა წერეთელი'].map((n) => d.members.find((m) => m.name === n).${f} || false))`);
    const ids = [await idOf('გელა ლომიძე'), await idOf('დათო კაპანაძე'), await idOf('ანა წერეთელი')];
    const box = (id) => `#memberList [data-pick="${id}"]`;
    const bulk = (f) => click(`#memberBulk [data-action="member-bulk"][data-id="${f}"]`);
    const state3 = (f) => page.eval(`document.querySelector('#memberBulk [data-id="${f}"]').getAttribute('aria-checked')`);
    const settle = () => page.waitFor(`!memberBulkBusy`, { message: 'შეინახა' });
    const before = { pio: await saved('pioneer'), group: await saved('groupId'), active: await saved('active') };
    for (const w of [1280, 375]) {
      await size(w);
      if (w === 375) {
        await has('.mb-pickbtn', 'ღილაკი ძებნის გვერდით');
        assert.equal(await shown('#memberList [data-pick]'), false, 'ტელეფონზე ჩექბოქსი მხოლოდ მონიშვნისას ჩანს');
        await click('.mb-pickbtn');
        await has('#memberBulk .mb-bulk', 'ზოლი მაშინვე ჩანს');
      } else assert.equal(await shown('#memberBulk .mb-bulk'), false);
      for (const id of ids) await click(box(id));
      assert.equal(await shown('.overlay'), false, 'ჩექბოქსი ბარათს არ ხსნის');
      assert.match(await text('#memberBulk p'), /3 მონიშნულია/);
      assert.equal(await page.eval(`document.documentElement.scrollWidth`), w);
      const at = await page.eval(`(() => { const r = document.querySelector('.mb-bulk').getBoundingClientRect(); return [r.top >= 0, r.bottom <= innerHeight + 1]; })()`);
      assert.deepEqual(at, [true, true], 'ზოლი ეკრანზეა');
      // ერთ მაინც რომ არ აქვს, დაჭერა ყველას უნიშნავს; მეორე — ყველას უხსნის
      assert.equal(await state3('pioneer'), 'false');
      await bulk('pioneer');
      await settle();
      assert.deepEqual(await saved('pioneer'), [true, true, true]);
      assert.equal(await state3('pioneer'), 'true');
      await bulk('pioneer');
      await settle();
      assert.deepEqual(await saved('pioneer'), before.pio.map(() => false));
      // ჯგუფი: ყველა ერთში, მერე უკან — თითო თავისაში
      await page.eval(`(() => { const s = document.querySelector('#memberBulkGroup'); s.value = 'g2'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await page.waitFor(`!memberBulkBusy && state.members.filter((m) => m.groupId === 'g2').length === 3`, { message: 'ჯგუფი შეიცვალა' });
      await click('#memberBulk [data-action="member-bulk-undo"]');
      await page.waitFor(`!memberBulkBusy && !memberUndo`, { message: 'დაბრუნდა' });
      assert.deepEqual(await saved('groupId'), before.group);
      // ზოგი დგას, ზოგი არა
      await click(box(ids[0]));
      await bulk('active');
      await settle();
      await click(box(ids[0]));
      assert.equal(await state3('active'), 'mixed');
      await click('#memberBulk [data-action="member-bulk-undo"]');
      await page.waitFor(`!memberBulkBusy && !memberUndo`, { message: 'დაბრუნდა' });
      assert.deepEqual(await saved('active'), before.active);
      await click('#memberBulk [data-action="member-picking"]');
      assert.equal(await page.eval(`memberPicked.size`), 0);
      assert.equal(await shown('#memberBulk .mb-bulk'), false);
    }
    // ტელეფონის „უკან“ მონიშვნას ხურავს და გვერდზე ტოვებს
    await click('.mb-pickbtn');
    assert.equal(await page.eval(`backLayer()`), true);
    await page.eval(`(backCloseTop(), true)`);
    assert.deepEqual(await page.eval(`[memberPicking, view]`), [false, 'members']);
    await size(1280);
    await has('#memberPickAll', 'ისევ ცხრილი');
    await click('#memberPickAll');
    assert.equal(await page.eval(`memberPicked.size`), 4);
    await click('#memberPickAll');
    assert.equal(await page.eval(`memberPicked.size`), 0);
  });

  it('დამატება: ჯგუფი ფილტრიდან, გამეორებული სახელი ჩანს, მერე ბარათი; წაშლა', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(closeModal(true), true)`);
    await click('[data-action="member-filter"][data-id="g2"]');
    await click('#view-members [data-action="member-add"]');
    await has('#memberForm', 'ფორმა');
    assert.equal(await page.eval(`document.querySelector('#memberForm').groupId.value`), 'g2');
    await type('#memberForm [name="name"]', ' ნინო  ბერიძე');
    assert.equal(await shown('#memberTwin'), true);
    await type('#memberForm [name="name"]', 'ლია ჯაფარიძე');
    assert.equal(await shown('#memberTwin'), false);
    await click('#memberForm [data-sex="f"]');
    await click('#memberForm [type="submit"]');
    await page.waitFor(`/ლია ჯაფარიძე/.test((document.querySelector('.overlay--side .modal-head') || {}).textContent)`, { message: 'ახლის ბარათი' });
    assert.deepEqual(await names(), ['ანა წერეთელი', 'ლია ჯაფარიძე']);
    await click('.modal-head [data-action="member-delete"]');
    await has('#cfNo', 'დადასტურება');
    await click('#cfNo');
    await has('.overlay--side .mb-view', 'უარის მერე ისევ ბარათი');
    await click('.modal-head [data-action="member-delete"]');
    await has('#cfYes', 'დადასტურება');
    await click('#cfYes');
    await page.waitFor(`!state.members.some((m) => m.name === 'ლია ჯაფარიძე')`, { message: 'წაიშალა' });
    assert.equal(await shown('.overlay'), false);
  });

  it('ჯგუფების ფურცელი: სტრიქონები პარალელურია; ხუთი ჯგუფი ერთ რიგშია, ექვსი და შვიდი — ორად', async (t) => {
    if (skip) return t.skip(skip);
    const r = await page.eval(`[4, 5, 6, 7].map((n) => {
      const board = Array.from({ length: n }, (_, i) => ({ id: 'q' + i, head: 'ხუთშაბათი 11:30', people: Array.from({ length: Math.round(115 / n) - (i % 3) }, (_, k) => ({ name: ['ქეთევან ტყეშელაშვილი', 'იზო ბულია', 'გურანდა ფირცხელავა'][(k + i) % 3] })) }));
      const html = groupsPaperBest('ჯგუფები', board);
      const fit = fitPaper(html);
      return [html.split('<table').length - 1, fit.fits, fit.wrap];
    })`);
    assert.deepEqual(r, [[1, true, false], [1, true, false], [2, true, false], [2, true, false]]);
  });

  it('ჯგუფების დაფა: სახელი ბარათს ხსნის, Excel ერთ A4-ზეა', async (t) => {
    if (skip) return t.skip(skip);
    await click('#memberTabs [data-tab="groups"]');
    await has('.group-board', 'დაფა');
    await click('.group-col__list a');
    await has('.overlay--side .mb-view', 'ბარათი');
    await click('[data-action="group-xlsx"]');
    const s = await page.eval(`__files.at(-1)`);
    assert.equal(s.onePage, true);
    assert.equal(s.rows[1][0].v, 'შაბათი 10:00');
    await click('#memberTabs [data-tab="list"]');
    assert.equal(await shown('.overlay'), false, 'ჩანართის შეცვლა პანელს ხურავს');
  });

  it('ზედამხედველები ერთ ფანჯარაში: მოწვეული წინასწარ არჩეულია, შენახვის მერე ჯგუფი გვარით ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(async () => { await api('PUT', '/api/settings', { focus: { 'ana@e2e.test': ['group:g2'] }, names: { 'ana@e2e.test': 'წერეთელი ანა' } }); await refresh(); return true; })()`);
    assert.match(await text('#memberList .mb-bare'), /1 ჯგუფს ზედამხედველი არ აქვს/);
    await click('#memberList [data-action="group-overseers"]');
    await has('#overseersForm', 'ფანჯარა');
    const ana = await idOf('ანა წერეთელი');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#overseersForm select')].map((s) => s.value)`), [await idOf('გელა ლომიძე'), ana]);
    await click('#overseersForm [type="submit"]');
    await page.waitFor(`!document.querySelector('.overlay') && state.settings.groups[1].overseerId === ${J(ana)}`, { message: 'შეინახა' });
    assert.deepEqual(await page.eval(`state.settings.groups.map((g) => [g.id, g.name, (g.meetings || []).length])`), [['g1', 'ჯგუფი 1', 1], ['g2', 'ჯგუფი 2', 0]], 'სხვა არაფერი შეცვლილა');
    assert.match(await text('#memberChips'), /ლომიძე.*წერეთელი/s);
    assert.equal(await shown('#memberList .mb-bare'), false);
    // უკან, შემდეგი ტესტისთვის
    await page.eval(`(async () => { await api('PUT', '/api/settings', { focus: { 'ana@e2e.test': [] }, groups: state.settings.groups.map(({ overseerId, ...g }) => (g.id === 'g1' ? { ...g, overseerId } : g)) }); await refresh(); return true; })()`);
  });

  it('ჯგუფების ფურცლის ნახვა: კომპიუტერზეც და ტელეფონზეც', async (t) => {
    if (skip) return t.skip(skip);
    await click('#memberTabs [data-tab="groups"]');
    for (const w of [1280, 375]) {
      await size(w);
      await has(w === 375 ? '.mb.sp' : '.mb.tw', 'გვერდი');
      if (w === 375) await click('[data-action="member-menu"]');
      await click(w === 375 ? '.modal [data-action="group-view"]' : '#memberGroups [data-action="group-view"]');
      await has('#paperView .paper-sheet', 'ფურცელი');
      assert.deepEqual(await page.eval(`[document.querySelector('#paperView .group-sheet th').textContent, document.querySelector('#paperView .group-sheet td').textContent]`), ['შაბათი 10:00', '1 გელა ლომიძე']);
      await page.eval(`(closeModal(true), true)`);
    }
    await size(1280);
    await has('.mb.tw', 'ისევ კომპიუტერი');
    await click('#memberTabs [data-tab="list"]');
  });

  it('ტელეფონი: დარეკვა სიიდან, ბარათი ქვემოდან, ჯგუფები მოკლე სიად, Excel მენიუში', async (t) => {
    if (skip) return t.skip(skip);
    await size(375);
    await has('#memberList .tp-row', 'სტრიქონები');
    assert.equal(await page.eval(`document.querySelectorAll('#memberList a[href^="tel:"]').length`), 3);
    assert.equal(await page.eval(`document.documentElement.scrollWidth`), 375);
    await open('გელა ლომიძე');
    await has('.overlay:not(.overlay--side) .mb-view a[href^="tel:"]', 'ბარათი');
    await page.eval(`(closeModal(true), true)`);
    await click('#memberTabs [data-tab="groups"]');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#memberGroups .tp-text')].map((e) => e.textContent)`), [
      'ლომიძეშაბათი 10:00 · 2 მაუწყებელი',
      'ჯგუფი 21 მაუწყებელი',
      'ჯგუფის გარეშე1 მაუწყებელი',
    ]);
    await click('[data-action="group-show"][data-id="g1"]');
    assert.match(await text('.modal-body'), /გელა ლომიძე.*ჯგუფი 1.*შაბათი 10:00.*2 მაუწყებელი/s);
    await page.eval(`(closeModal(true), true)`);
    const before = await page.eval(`__files.length`);
    await click('[data-action="member-menu"]');
    await click('.modal [data-action="group-xlsx"]');
    assert.equal(await page.eval(`__files.length`), before + 1);
    assert.equal(await shown('.overlay'), false);
  });

  it('კონსოლში შეცდომა არ არის', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(page.consoleErrors, []);
  });
});
