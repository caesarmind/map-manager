'use strict';

/* =========================================================
   ფინანსების განცხადება: რიცხვები ფორმიდან იწერება, ტექსტი დგება, ნაშთი მოწმდება,
   „გამოცხადდა“ ინიშნება და დაფის შეხსენება ქრება
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;
const text = (sel) => page.eval(`(document.querySelector('${sel}') || {}).textContent || ''`);
const fill = (o) => page.eval(`(() => { const f = document.querySelector('#finForm'); for (const [k, v] of Object.entries(${JSON.stringify(o)})) f.elements[k].value = v; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const save = async () => {
  await page.clickEl('#finForm .btn.primary');
  await page.waitFor(`!document.querySelector('#finForm')`, { message: 'შეინახა' });
};
const block = () => page.eval(`(({ tone, lead, tasks }) => ({ tone, lead, n: tasks.length }))(focusFinanceBlock())`);

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('finance@e2e.test');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  // ცარიელ კრებაში მისალმების ეკრანია
  await page.eval(`LocalStore.request('POST', '/api/members', { name: 'ნინო ბერიძე' }).then(refresh).then(() => true)`);
});
after(async () => {
  if (env) await env.stop();
});

describe('ფინანსები', { concurrency: false }, () => {
  it('ცარიელზე დაფა არ წუწუნებს; სამი რიცხვიდან ტექსტი დგება', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual((await block()).n, 0);
    await page.eval(`(switchView('finance'), true)`);
    await page.clickEl('#view-finance [data-action="fin-edit"]');
    await fill({ income: 'abc', expense: '350', balance: '431,20' });
    await page.clickEl('#finForm .btn.primary');
    assert.equal(await page.eval(`!!document.querySelector('#finForm')`), true, 'არასწორი რიცხვი არ ინახება');
    await fill({ income: '252' });
    await save();
    assert.match(await text('#finText'), /შემოვიდა ₾ 252\.00\..*შეადგინა ₾ 350\.00\..*დარჩენილია ₾ 431\.20\.\s*$/);
    assert.equal((await block()).n, 1);
    assert.ok(await page.eval(`document.documentElement.scrollWidth <= innerWidth`));
  });

  it('წინა თვის ნაშთს თუ არ ემთხვევა — აფრთხილებს', async (t) => {
    if (skip) return t.skip(skip);
    await page.clickEl('#view-finance [data-action="fin-add"]');
    await page.eval(`(document.querySelector('#finForm').elements.start.value = Ubnebi.finance.shift(todayNow(), -2), true)`);
    await fill({ income: '100', expense: '50', balance: '529.20' });
    await save();
    const cur = await page.eval(`Ubnebi.finance.dueMonth(todayNow())`);
    await page.clickEl(`#view-finance [data-action="fin-open"][data-id="${cur}"]`);
    assert.equal(await page.eval(`!!document.querySelector('#view-finance .fin-card .fin-warn .ico-alert') || /გადაამოწმეთ/.test(document.querySelector('.fin-card').textContent)`), false);
    await page.clickEl('#view-finance [data-action="fin-edit"]');
    assert.match(await text('#finCheck'), /ემთხვევა/);
    await fill({ balance: '430' });
    assert.match(await text('#finCheck'), /₾ 431\.20 უნდა დარჩეს, წერია ₾ 430\.00/);
    await fill({ balance: '431.20' });
    await save();
  });

  it('დამტკიცება: „ცხრილებში“ და დაფაზე ჩანს; შეცვლილი რიცხვი — განახლებამდე არა', async (t) => {
    if (skip) return t.skip(skip);
    const row = () => page.eval(`schedDashboard().filter((r) => r.id.startsWith('finance')).map((r) => r.meta)`);
    assert.deepEqual(await row(), []);
    await page.clickEl('#view-finance [data-action="appr-put"]');
    await page.waitFor(`document.querySelector('#view-finance [data-appr="ok"]')`, { message: 'დამტკიცდა' });
    assert.match((await row())[0], /₾ 431\.20$/);
    await page.eval(`(scheduleActions['sched-open']('finance'), true)`);
    assert.match(await text('#schedPaper'), /დარჩენილია ₾ 431\.20/);
    assert.ok(await page.eval(`Ubnebi.xlsx.build([schedSheet('finance', schedCurrent().item)]).length > 500`));
    await page.eval(`(switchView('dashboard'), true)`);
    assert.equal(await page.eval(`document.querySelectorAll('.sched-home [data-id^="finance|"]').length`), 1);
    await page.eval(`(switchView('finance'), true)`);
    await page.clickEl('#view-finance [data-action="fin-edit"]');
    await fill({ balance: '432' });
    await save();
    assert.equal(await page.eval(`!!document.querySelector('#view-finance [data-appr="changed"]')`), true);
    assert.match((await row())[0], /₾ 431\.20$/);
    await page.clickEl('#view-finance [data-action="fin-edit"]');
    await fill({ balance: '431.20' });
    await save();
  });

  it('კოპირება: ბუფერში PNG სურათი ჯდება', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(navigator.clipboard.write = async (x) => { const b = await x[0].getType('image/png'); const i = await createImageBitmap(b); window.copied = [b.type, i.width, i.height]; }, true)`);
    await page.clickEl('#view-finance [data-action="fin-copy"]');
    const [type, w, h] = await page.waitFor(`window.copied`, { message: 'სურათი' });
    assert.equal(type, 'image/png');
    assert.ok(w > 1500 && h > 300 && h < w, `${w}×${h}`);
  });

  it('„გამოცხადდა“: დაფის შეხსენება ქრება, მოხსნისას ბრუნდება', async (t) => {
    if (skip) return t.skip(skip);
    await page.clickEl('#view-finance [data-action="fin-done"]');
    await page.waitFor(`document.querySelector('#view-finance [data-action="fin-undone"]')`, { message: 'მოინიშნა' });
    assert.deepEqual([(await block()).tone, (await block()).n], ['ok', 0]);
    await page.clickEl('#view-finance [data-action="fin-undone"]');
    await page.waitFor(`document.querySelector('#view-finance [data-action="fin-done"]')`, { message: 'მოიხსნა' });
    assert.equal((await block()).n, 1);
  });

  it('ბეჭდვა: ფურცელზე იგივე ტექსტია', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(window.print = () => (window.printed = document.querySelector('#printRoot .fin-paper').textContent), true)`);
    await page.clickEl('#view-finance [data-action="fin-print"]');
    const printed = await page.eval('window.printed');
    assert.match(printed, /\(S-30\)[\s\S]*მითითებები: ეს განცხადება კრებაში უნდა წაიკითხოთ[\s\S]*დარჩენილია ₾ 431\.20\./);
    assert.ok(printed.includes('კრებაში გასაკეთებელი განცხადება'.toUpperCase()), 'სათაური მთავრულით');
  });

  it('მდივანს „ჩემ საქმეში“ ფინანსების შეხსენება და გვერდი უჩანს, სხვა პასუხისმგებელს — არა', async (t) => {
    if (skip) return t.skip(skip);
    const as = async (ids) => {
      await page.eval(`api('PUT', '/api/settings', { focus: { [Ubnebi.domain.focusKey(focusEmail())]: ${JSON.stringify(ids)} } }).then(refresh).then(() => (focusStorage().setItem(FOCUS_MODE_KEY, 'mine'), render(), true))`);
      return page.eval(`({ mode: focusMode(), block: focusBlocks().filter((b) => b.id === 'finance').map((b) => b.tasks.length), page: viewShown('finance'), menu: !document.querySelector('.side-nav [data-view="finance"]').closest('li').hidden })`);
    };
    assert.deepEqual(await as(['secretary']), { mode: 'mine', block: [1], page: true, menu: true });
    assert.deepEqual(await as(['stand']), { mode: 'mine', block: [], page: false, menu: false });
    assert.deepEqual(await as(['finance']), { mode: 'mine', block: [1], page: true, menu: true });
    await page.eval(`(focusStorage().setItem(FOCUS_MODE_KEY, 'all'), render(), true)`);
  });
});
