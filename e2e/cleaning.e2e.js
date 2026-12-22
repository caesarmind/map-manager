'use strict';

/* =========================================================
   დარბაზის დალაგების გრაფიკი: წესების ფორმიდან დგება სამქადაგებლო ჯგუფებით,
   უქმე დღე გამოიტოვება, უჯრაზე დაჭერით „ს“ ისმება და დღე სხვა ჯგუფზე გადადის.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;

const dates = () => page.eval(`[...document.querySelectorAll('#view-cleaning .cl-date')].map((x) => x.textContent.trim())`);
const row = (i) => page.eval(`[...document.querySelectorAll('#view-cleaning tbody tr')[${i}].querySelectorAll('.cl-cell')].map((c) => (c.classList.contains('cl-cell--on') ? c.textContent.trim() || 'x' : '.')).join('')`);

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('cleaning@e2e.test');
});
after(async () => {
  if (env) await env.stop();
});

describe('დარბაზის დალაგება', { concurrency: false }, () => {
  it('ჯგუფების გარეშე გვერდი ჯგუფების შექმნას სთავაზობს', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(switchView('cleaning'), true)`);
    await page.waitFor(`document.querySelector('#view-cleaning [data-action="cl-groups"]')`, { message: 'მინიშნება ჯგუფებზე' });
    assert.equal(await page.eval(`!!document.querySelector('#view-cleaning .cl-table')`), false);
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
      f.elements.start.value = '2026-12-14';
      f.elements.cycles.value = 2;
      f.elements.cycles.dispatchEvent(new Event('input', { bubbles: true }));
      f.querySelector('[data-cl="off-add"]').click();
      f.querySelector('[name=offFrom]').value = '2026-12-26';
      f.querySelector('[name=offNote]').value = 'კონგრესი';
      f.requestSubmit();
      return true;
    })()`);
    await page.waitFor(`document.querySelectorAll('#view-cleaning .cl-date').length === 7`, { message: 'გრაფიკის სვეტები' });
    assert.deepEqual(await dates(), ['16 დეკ', '19 დეკ', '23 დეკ', '30 დეკ', '2 იან', '6 იან', '9 იან']);
    assert.equal(await row(0), 'xx.xx..');
    assert.equal(await row(1), '..x..xx');
    // სტრიქონში მხოლოდ ზედამხედველის სახელია (ჯგუფის სახელი — მინიშნებაში); ზედამხედველის გარეშე — ჯგუფის სახელი
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#view-cleaning tbody .cl-name')].map((c) => [c.textContent.trim(), c.title])`), [['გელა ზედამხედველი', 'ჯგუფი ა'], ['ჯგუფი ბ', '']]);
    assert.match(await page.eval(`document.querySelector('#view-cleaning').textContent`), /26 დეკ \(კონგრესი\)/);
  });

  it('უჯრაზე დაჭერა: ნაცრისფერზე „ს“, ცარიელზე — დღე ამ ჯგუფზე გადადის და უკან ბრუნდება', async (t) => {
    if (skip) return t.skip(skip);
    await page.clickEl('[data-action="cl-cell"][data-id="2026-12-19|ga"]');
    await page.waitFor(`document.querySelector('[data-id="2026-12-19|ga"]').textContent.trim() === 'ს'`, { message: '„ს“ დაისვა' });
    await page.clickEl('[data-action="cl-cell"][data-id="2026-12-23|ga"]');
    await page.waitFor(`document.querySelectorAll('#view-cleaning .cl-cell--moved').length === 1`, { message: 'დღე გადავიდა' });
    assert.equal(await row(0), 'xსxxx..');
    assert.equal(await row(1), '.....xx');
    await page.clickEl('[data-action="cl-cell"][data-id="2026-12-23|gb"]');
    await page.waitFor(`document.querySelectorAll('#view-cleaning .cl-cell--moved').length === 0`, { message: 'დღე დაბრუნდა' });
    assert.equal(await row(1), '..x..xx');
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
      const r = { setup: !!document.querySelector('#view-cleaning [data-action="cl-setup"]'), cells: document.querySelectorAll('#view-cleaning [data-action="cl-cell"]').length, table: !!document.querySelector('#view-cleaning .cl-table') };
      LocalStore.meta.role = role;
      render();
      return r;
    })()`);
    assert.deepEqual(viewer, { setup: false, cells: 0, table: true });
  });
});
