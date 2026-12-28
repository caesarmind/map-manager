'use strict';

/* =========================================================
   დარბაზის დალაგების გრაფიკი: წესების ფორმიდან დგება სამქადაგებლო ჯგუფებით,
   უქმე დღე გამოიტოვება, დღის ფანჯრიდან „ს“ ისმება და დღე სხვა ჯგუფზე გადადის, მთლიანი ცხრილი ყველა დღეს ერთად აჩვენებს.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;

const dates = () => page.eval(`[...document.querySelectorAll('#view-cleaning .cl-date')].map((x) => x.textContent.trim())`);
/** დღეების სია: [„დღე კვირის-დღე ჯგუფი“] */
const list = () => page.eval(`[...document.querySelectorAll('#view-cleaning .cl-d')].map((x) => x.querySelector('time').textContent + ' ' + x.children[1].firstChild.textContent.trim())`);
const tab = (id) => page.clickEl(`#view-cleaning [data-action="cl-tab"][data-id="${id}"]`);
const openDay = async (date) => {
  await page.clickEl(`#view-cleaning [data-action="cl-day"][data-id="${date}"]`);
  await page.waitFor(`clPick === '${date}' && document.querySelector('#clSheet')`, { message: `დღე ${date}` });
};
const swap = (id) => page.clickEl(`#clSheet [data-action="cl-swap"][data-id="${id}"]`);
const close = async () => {
  await page.clickEl('#clSheet [data-action="cl-done"]');
  await page.waitFor(`!clPick && !document.querySelector('#clSheet')`, { message: 'დაიხურა' });
};
const row = (i) => page.eval(`[...document.querySelectorAll('#view-cleaning tbody tr')[${i}].querySelectorAll('.cl-cell')].map((c) => (c.classList.contains('cl-cell--on') ? c.textContent.trim() || 'x' : '.')).join('')`);

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('cleaning@e2e.test');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
});
after(async () => {
  if (env) await env.stop();
});

describe('დარბაზის დალაგება', { concurrency: false }, () => {
  it('ჯგუფების გარეშე გვერდი ჯგუფების შექმნას სთავაზობს', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(switchView('cleaning'), true)`);
    await page.waitFor(`document.querySelector('#view-cleaning [data-action="cl-groups"]')`, { message: 'მინიშნება ჯგუფებზე' });
    assert.equal(await page.eval(`!!document.querySelector('#view-cleaning [data-action="cl-tab"]')`), false);
  });

  it('წესების ფორმა გრაფიკს ადგენს: ორი ციკლი, კვირაში ერთი ჯგუფი, უქმე დღე გამოტოვებულია', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(async () => {
      const m = await LocalStore.request('POST', '/api/members', { name: 'გელა ზედამხედველი' });
      await LocalStore.request('PUT', '/api/settings', { groups: [{ id: 'ga', name: 'ჯგუფი ა', meetings: [], overseerId: m.id }, { id: 'gb', name: 'ჯგუფი ბ', meetings: [] }] });
      await refresh();
      return true;
    })()`);
    await page.clickEl('[data-action="cl-setup"]');
    await page.waitFor(`document.querySelector('#cleanForm')`, { message: 'წესების ფორმა' });
    await page.eval(`(() => {
      const f = document.querySelector('#cleanForm');
      f.querySelector('[name=wd][value="3"]').click();
      f.querySelector('[name=wd][value="6"]').click();
      f.elements.start.value = '2036-12-15';
      f.elements.cycles.value = 2;
      f.elements.cycles.dispatchEvent(new Event('input', { bubbles: true }));
      f.querySelector('[data-cl="off-add"]').click();
      f.querySelector('[name=offFrom]').value = '2036-12-27';
      f.querySelector('[name=offNote]').value = 'კონგრესი';
      f.requestSubmit();
      return true;
    })()`);
    await page.waitFor(`document.querySelectorAll('#view-cleaning .cl-d').length === 8`, { message: 'დღეების სია' });
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#view-cleaning .cl-month h2')].map((x) => x.textContent)`), ['დეკემბერი 2036', 'იანვარი 2037']);
    assert.deepEqual(await list(), ['17 ოთხ გელა ზედამხედველი', '20 შაბ გელა ზედამხედველი', '24 ოთხ ჯგუფი ბ', '27 შაბ დალაგება არ არის', '31 ოთხ გელა ზედამხედველი', '3 შაბ გელა ზედამხედველი', '7 ოთხ ჯგუფი ბ', '10 შაბ ჯგუფი ბ']);
    assert.match(await page.eval(`document.querySelector('#view-cleaning .cl-d--off').textContent`), /კონგრესი/);
    await tab('all');
    await page.waitFor(`document.querySelectorAll('#view-cleaning .cl-date').length === 7`, { message: 'გრაფიკის სვეტები' });
    assert.deepEqual(await dates(), ['17 დეკ', '20 დეკ', '24 დეკ', '31 დეკ', '3 იან', '7 იან', '10 იან']);
    assert.equal(await row(0), 'xx.xx..');
    assert.equal(await row(1), '..x..xx');
    // სტრიქონში მხოლოდ ზედამხედველის სახელია; ზედამხედველის გარეშე — ჯგუფის სახელი
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#view-cleaning tbody .cl-name')].map((c) => c.textContent.trim())`), ['გელა ზედამხედველი', 'ჯგუფი ბ']);
    assert.deepEqual(await page.eval(`(cleanModel().chips.map((c) => c.name))`), ['ზედამხედველი', 'ჯგუფი ბ'], 'ღილაკებზე გვარია');
    assert.match(await page.eval(`document.querySelector('#view-cleaning').textContent`), /27 დეკ \(კონგრესი\)/);
  });

  it('დღის ფანჯარა მთლიანი ცხრილიდან: „ს“ ისმება, დღე სხვა ჯგუფზე გადადის და უკან ბრუნდება', async (t) => {
    if (skip) return t.skip(skip);
    await openDay('2036-12-20');
    await page.clickEl('#clDeep');
    await page.waitFor(`document.querySelector('#view-cleaning .cl-cell--on [data-id="2036-12-20"]').textContent.trim() === 'ს'`, { message: '„ს“ დაისვა' });
    await close();
    await openDay('2036-12-24');
    assert.equal(await page.eval(`document.querySelector('#clSheet [aria-checked=true]').dataset.id`), 'gb');
    await swap('ga');
    await page.waitFor(`document.querySelectorAll('#view-cleaning .cl-cell--moved').length === 1`, { message: 'დღე გადავიდა' });
    assert.equal(await row(0), 'xსxxx..');
    assert.equal(await row(1), '.....xx');
    assert.match(await page.eval(`document.querySelector('#clSheet [data-id="gb"]').textContent`), /რიგით მისი დღეა/);
    await swap('gb');
    await page.waitFor(`document.querySelectorAll('#view-cleaning .cl-cell--moved').length === 0`, { message: 'დღე დაბრუნდა' });
    assert.equal(await row(1), '..x..xx');
    assert.deepEqual(await page.eval('state.settings.cleaning.swaps'), {});
    await close();
  });

  it('ნახვა დამტკიცებამდე: იგივე ფურცელი კომპიუტერზეც და ტელეფონზეც; გადიდება, Excel და ბეჭდვა იქვეა', async (t) => {
    if (skip) return t.skip(skip);
    for (const w of [1280, 375]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: 812, deviceScaleFactor: 1, mobile: w < 700 });
      await page.eval(`(document.querySelector('#toast').click(), true)`); // წინა შენახვის შეტყობინება ტელეფონზე ღილაკს ეფარება
      await page.waitFor(`!!document.querySelector('#view-cleaning .sp') === ${w < 700} && document.querySelector('#view-cleaning .page-head [data-action="cl-view"]')`, { message: 'ღილაკი „ნახვა“' });
      await page.clickEl('#view-cleaning .page-head [data-action="cl-view"]');
      await page.waitFor(`document.querySelector('#paperView .paper-sheet')`, { message: 'ფურცელი' });
      assert.equal(await page.eval(`(() => { const d = document.createElement('div'); d.innerHTML = Views.cleaning.paper(cleanPaperModel(cleanPlan())); return document.querySelector('#paperView .paper-sheet').textContent === d.textContent; })()`), true, 'ზუსტად ის, რაც დაიბეჭდება');
      const fits = () => page.eval(`(() => { const b = document.querySelector('#paperView'); return b.scrollWidth <= b.clientWidth + 1; })()`);
      assert.equal(await fits(), true, 'მთელი ფურცელი ეტევა');
      if (w === 375) {
        await page.clickEl('.paper-zoom [data-zoom="in"]');
        assert.equal(await fits(), false, 'გადიდებულია');
        await page.clickEl('.paper-zoom [data-zoom="all"]');
        assert.equal(await fits(), true);
        // ორი თითი: ფურცელი დიდდება და თითებს შორის მყოფი ადგილი თავისთან რჩება; CSS zoom არ გამოიყენება (Safari-ში სახელებს ჭრის)
        const pinch = await page.eval(`(() => {
          const el = document.querySelector('#paperView');
          const sheet = el.querySelector('.paper-sheet');
          const box = el.getBoundingClientRect();
          const x = box.left + box.width / 2, y = box.top + box.height / 2;
          const at = () => { const r = sheet.getBoundingClientRect(); return { u: (x - r.left) / r.width, v: (y - r.top) / r.height, w: r.width }; };
          const fire = (type, d) => { const e = new Event(type, { bubbles: true, cancelable: true }); e.touches = [{ clientX: x - d, clientY: y }, { clientX: x + d, clientY: y }]; el.dispatchEvent(e); return e.defaultPrevented; };
          const a = at();
          fire('touchstart', 30);
          const stopped = fire('touchmove', 75);
          const b = at();
          return { grow: b.w / a.w, du: Math.abs(b.u - a.u), dv: Math.abs(b.v - a.v), stopped, zoom: sheet.style.zoom };
        })()`);
        assert.ok(Math.abs(pinch.grow - 2.5) < 0.05, `გადიდება: ${pinch.grow}`);
        assert.ok(pinch.du < 0.02 && pinch.dv < 0.05, JSON.stringify(pinch));
        assert.deepEqual([pinch.stopped, pinch.zoom], [true, '']);
      }
      assert.deepEqual(await page.eval(`['#paperViewPrint', '#paperViewXlsx'].map((x) => !!document.querySelector(x))`), [true, true]);
      await page.eval('(closeModal(true), true)');
    }
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  });

  it('სწრაფი ცვლილებები ერთმანეთს არ შლის', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`Promise.all([cleanSwap('2036-12-17', 'gb'), cleanDeep('2036-12-24', true), cleanSwap('2036-12-31', 'gb')]).then(() => true)`);
    assert.deepEqual(await page.eval('[state.settings.cleaning.swaps, state.settings.cleaning.deepFlip]'), [{ '2036-12-17': 'gb', '2036-12-31': 'gb' }, ['2036-12-20', '2036-12-24']]);
    await page.eval(`Promise.all([cleanSwap('2036-12-17', 'ga'), cleanDeep('2036-12-24', false), cleanSwap('2036-12-31', 'ga')]).then(() => true)`);
    assert.deepEqual(await page.eval('[state.settings.cleaning.swaps, state.settings.cleaning.deepFlip]'), [{}, ['2036-12-20']]);
  });

  it('ჯგუფის არჩევა მის დღეებს გამოყოფს და ტექსტს ამზადებს; გასული დღეები დამალულია; ტელეფონზე ცხრილი ჯგუფებადაა', async (t) => {
    if (skip) return t.skip(skip);
    await tab('days');
    await page.clickEl('#view-cleaning [data-action="cl-group"][data-id="gb"]');
    await page.waitFor(`document.querySelectorAll('#view-cleaning .cl-d--dim').length === 5`, { message: 'სხვები მკრთალია' });
    assert.match(await page.eval(`document.querySelector('#view-cleaning .sd-next').textContent`), /ჯგუფი ბ · 3\sდღე/);
    assert.equal(await page.eval(`!!document.querySelector('#view-cleaning .sd-next [data-action="cl-copy"][data-id="gb"]')`), true);
    await page.clickEl('#view-cleaning [data-action="cl-group"][data-id=""]');
    await page.waitFor(`!document.querySelector('#view-cleaning .cl-d--dim')`);
    const phone = await page.eval(`(() => { const d = document.createElement('div'); d.innerHTML = Views.cleaning.cards(cleanTable(cleanPlan())); return [...d.querySelectorAll('.cl-card')].map((x) => [...x.querySelectorAll('.cl-when')].map((y) => y.textContent).join(', ')); })()`);
    assert.deepEqual(phone, ['17 დეკ, 20 დეკ · ს, 31 დეკ, 3 იან', '24 დეკ, 7 იან, 10 იან']);
    // გასული პერიოდი: დღეები ღილაკს მიღმაა, მთავარი ღილაკი შემდეგ პერიოდს სთავაზობს
    const start = await page.eval('state.settings.cleaning.start');
    await page.eval(`cleanSave({ start: '2020-01-01' }).then(() => true)`);
    await page.waitFor(`document.querySelector('#view-cleaning .sd-next [data-action="cl-next"]')`, { message: 'შემდეგი პერიოდი' });
    assert.deepEqual(await list(), []);
    await page.clickEl('#view-cleaning [data-action="cl-past"]');
    await page.waitFor(`document.querySelectorAll('#view-cleaning .cl-d--past').length === 8`, { message: 'გასული დღეები' });
    await page.eval(`(() => cleanSave({ start: '${start}' }).then(() => { clPast = false; clTab = 'all'; renderCleaning(); return true; }))()`);
  });

  it('ვიწრო ფანჯარაში მთლიანი ცხრილი ბლოკებად იყოფა და გვერდზე არ გადადის', async (t) => {
    if (skip) return t.skip(skip);
    const size = (width) => page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.eval('cleanSave({ cycles: 10 }).then(() => true)');
    const fit = () => page.eval(`[document.querySelectorAll('#view-cleaning .cl-date').length, [...document.querySelectorAll('#view-cleaning .cl-wrap')].every((x) => x.scrollWidth <= x.clientWidth + 1), document.documentElement.scrollWidth <= innerWidth]`);
    const blocks = 'document.querySelectorAll("#view-cleaning .cl-table").length';
    await page.waitFor(`${blocks} === 2`, { message: 'ორი ბლოკი' });
    const [n, ...wide] = await fit();
    await size(1000);
    await page.waitFor(`${blocks} > 2`, { message: 'მეტი ბლოკი' });
    assert.deepEqual([wide, await fit()], [[true, true], [n, true, true]]);
    await size(1280);
    await page.eval('cleanSave({ cycles: 2 }).then(() => true)');
    await page.waitFor(`${blocks} === 1`, { message: 'ერთი ბლოკი' });
  });

  it('დასაბეჭდი ფურცელი და Excel ერთსა და იმავე გრაფიკს აჩვენებს; მნახველი ვერ ცვლის', async (t) => {
    if (skip) return t.skip(skip);
    const out = await page.eval(`(() => {
      const p = cleanPlan();
      const html = Views.cleaning.paper(cleanPaperModel(p));
      const bytes = Ubnebi.xlsx.build([Ubnebi.cleaning.sheet(p, { congregationName: 'ტესტი', label: cleanLabel })]);
      return { cols: (html.match(/class="cl-date"/g) || []).length, notes: (html.match(/cl-paper__note/g) || []).length, deep: html.includes('>ს</td>'), buttons: html.includes('data-action'), xlsx: bytes.length };
    })()`);
    assert.deepEqual([out.cols, out.notes, out.deep, out.buttons], [7, 5, true, false]);
    // 40 დღე ორ ბლოკად იყოფა, თითოში 20 სვეტი
    const two = await page.eval(`(() => {
      const groups = [1, 2, 3, 4, 5].map((i) => ({ id: 'x' + i, name: 'ჯ' + i }));
      const cfg = { weekdays: [3, 6], start: '2026-12-14', mode: 'week' };
      const p = Ubnebi.cleaning.plan({ ...cfg, cycles: Ubnebi.cleaning.fillCycles(cfg, groups) }, groups);
      const html = Views.cleaning.blocks({ dates: p.dates.map((d) => ({ date: d.date, label: d.date })), rows: p.order.map((g, i) => ({ id: g.id, no: i + 1, name: g.name, cells: p.dates.map((d) => ({ on: d.groupId === g.id })) })) }, false, true);
      return [p.dates.length, (html.match(/<table/g) || []).length, (html.match(/class="cl-date"/g) || []).length];
    })()`);
    assert.deepEqual(two, [40, 2, 40]);
    assert.ok(out.xlsx > 1000);
    const viewer = await page.eval(`(() => {
      const role = LocalStore.meta.role;
      LocalStore.meta.role = 'viewer';
      render();
      const page = view; // შესადგენი გვერდი მნახველს არ ეხსნება — დამტკიცებულს „ცხრილებში“ ხედავს
      renderCleaning();
      const r = { page, setup: !!document.querySelector('#view-cleaning [data-action="cl-setup"]'), cells: document.querySelectorAll('#view-cleaning [data-action="cl-day"]').length, table: !!document.querySelector('#view-cleaning .cl-table') };
      LocalStore.meta.role = role;
      switchView('cleaning');
      return r;
    })()`);
    assert.deepEqual(viewer, { page: 'dashboard', setup: false, cells: 0, table: true });
  });
});
