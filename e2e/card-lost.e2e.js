'use strict';

/* =========================================================
   ნიშანი „ბარათი დაკარგულია“: უბნის დეტალებიდან ინიშნება, სიაში ცალკე ჩანართია,
   გაცემისას გაფრთხილება ჩანს, ბეჭდვის გვერდი დაკარგულებს ერთად ხატავს და ნიშანს ხსნის.
   „დასაბეჭდია“: ვერ მოძებნილიდან, მოგვარებული ხარვეზიდან და საზღვრის შეცვლიდან.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;
let id;

const SQUARE = { type: 'Polygon', coordinates: [[[41.86, 42.5], [41.862, 42.5], [41.862, 42.502], [41.86, 42.502], [41.86, 42.5]]] };

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('lost@e2e.test');
  id = await page.eval(`(async () => {
    const fd = new FormData();
    fd.append('number', '7');
    const t = await LocalStore.request('POST', '/api/territories', fd);
    await LocalStore.request('PUT', '/api/territories/' + t.id + '/geometry', { geometry: ${JSON.stringify(SQUARE)} });
    await LocalStore.request('POST', '/api/members', { name: 'ნინო' });
    await refresh();
    return t.id;
  })()`);
});
after(async () => {
  if (env) await env.stop();
});

describe('ბარათი დაკარგულია', { concurrency: false }, () => {
  it('დეტალებიდან ინიშნება; სიაში ჩანართი და გაცემისას გაფრთხილება ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(await page.eval(`(switchView('territories'), !!document.querySelector('#terrChips [data-id="lost"]'))`), false, 'ნიშნის გარეშე ჩანართი არ ჩანს');
    await page.eval(`(showTerritory(${JSON.stringify(id)}), true)`);
    await page.clickEl('.overlay--side .tp-more');
    await page.clickEl('.overlay--side [data-action="terr-card-lost"]');
    await page.waitFor(`document.querySelector('#modal-root .overlay--side .tp-card [data-action="terr-card-print"]')`, { message: 'ნიშანი დეტალებში' });
    assert.match(await page.eval(`state.territories[0].cardLostAt`), /^\d{4}-\d{2}-\d{2}$/);
    await page.eval(`(closeModal(false), true)`);
    await page.clickEl('#terrChips [data-id="lost"]');
    await page.waitFor(`document.querySelector('#terrLost a[href="print.html?lost=1"]') && document.querySelectorAll('#terrList .card-lost').length === 1`, { message: 'დაკარგულების ჩანართი' });
    await page.eval(`(assignForm(${JSON.stringify(id)}), true)`);
    await page.waitFor(`document.querySelector('#assignForm .notification--warning')`, { message: 'გაფრთხილება გაცემისას' });
    await page.eval(`(closeModal(false), true)`);
  });

  it('ბეჭდვის გვერდი დაკარგულებს ხატავს და ნიშანს ხსნის', async (t) => {
    if (skip) return t.skip(skip);
    await page.goto(env.base + '/print.html?lost=1');
    await page.waitFor(`!document.querySelector('#markedDone').hidden`, { message: 'დაკარგული ბარათი დაიხატა', timeout: 30000 });
    assert.equal(await page.eval(`document.querySelectorAll('#terrList input:checked').length`), 1);
    await page.clickEl('#btnMarkedDone');
    await page.waitFor(`document.querySelector('#markedDone').hidden && document.querySelector('#selMarked').hidden`, { message: 'ნიშანი მოიხსნა' });
    assert.equal(await page.eval(`(async () => (await LocalStore.request('GET', '/api/data')).territories[0].cardLostAt)()`), null);
  });

  it('„დასაბეჭდია“: ვერ მოიძებნა, ხარვეზი მოგვარდა, საზღვარი შეიცვალა', async (t) => {
    if (skip) return t.skip(skip);
    const T = 'state.territories[0]';
    const open = () => page.eval(`(closeModal(false), showTerritory(${JSON.stringify(id)}), true)`);
    await page.goto(env.base + '/');
    await page.waitFor(`typeof state !== 'undefined' && state.territories && state.territories.length === 1`, { message: 'აპი ჩაიტვირთა' });
    await page.eval(`(async () => {
      await api('PUT', '/api/territories/${id}/card-lost', { lost: true });
      await refresh();
      switchView('territories');
      return true;
    })()`);
    await open();
    await page.clickEl('.overlay--side .tp-card [data-action="terr-card-print"]');
    await page.waitFor(`${T}.cardPrintAt && !${T}.cardLostAt && document.querySelector('#terrChips [data-id="print"]')`, { message: 'დაკარგული დასაბეჭდი გახდა' });
    await page.waitFor(`document.querySelector('.overlay--side .tp-card')`, { message: 'ფანჯარა ისევ ღიაა' });
    await page.clickEl('.overlay--side .tp-card [data-action="terr-card-print"]');
    await page.waitFor(`!${T}.cardPrintAt`, { message: 'დაიბეჭდა' });

    await page.eval(`(async () => { await api('PUT', '/api/territories/${id}/issue', { text: 'აკლია სახლი' }); await refresh(); return true; })()`);
    await open();
    await page.clickEl('.overlay--side [data-action="terr-issue-done"]');
    await page.waitFor(`document.querySelector('#terrIssueDone [name=print]')?.checked`, { message: 'კითხვა, პასუხი „კი“ მონიშნულია' });
    await page.clickEl('#terrIssueDone button[type=submit]');
    await page.waitFor(`!${T}.issue && ${T}.cardPrintAt`, { message: 'მოგვარდა და დასაბეჭდია' });

    await page.eval(`(async () => { await api('PUT', '/api/territories/${id}/card-print', { print: false }); await refresh(); closeModal(false); focusTerritory(${JSON.stringify(id)}); return true; })()`);
    const save = (d) => page.eval(`(() => {
      const g = JSON.parse(JSON.stringify(${T}.geometry));
      g.coordinates[0][1][0] += ${d};
      saveGeometryThen({ kind: 'terr', id: ${JSON.stringify(id)} }, 'PUT', '/api/territories/${id}/geometry', { geometry: g }, () => {}, 'ok').then(() => (window.__saved = (window.__saved || 0) + 1));
      return true;
    })()`);
    await save(0);
    await page.waitFor(`window.__saved === 1`, { message: 'უცვლელ საზღვარზე კითხვა არ ჩნდება' });
    await save(0.001);
    await page.waitFor(`document.querySelector('#cfYes')`, { message: 'შეცვლილზე კითხვა ჩნდება' });
    await page.clickEl('#cfYes');
    await page.waitFor(`${T}.cardPrintAt`, { message: 'საზღვრის შეცვლის შემდეგ დასაბეჭდია' });
  });

  it('დასაბეჭდის გაცემა დაბლოკილია, სანამ სხვა პასუხს არ აირჩევენ', async (t) => {
    if (skip) return t.skip(skip);
    const T = 'state.territories.find((x) => x.id === ' + JSON.stringify(id) + ')';
    const SUBMIT = `document.querySelector('#assignForm [type=submit]')`;
    const open = async () => {
      await page.eval(`(closeModal(false), assignForm(${JSON.stringify(id)}), true)`);
      await page.clickEl('#asgPeople [data-member]');
      await page.waitFor(`!document.querySelector('#asgRest').hidden && document.querySelector('#asgLock')`, { message: 'ბლოკი ჩანს' });
    };
    assert.ok(await page.eval(`!!${T}.cardPrintAt`), 'უბანი დასაბეჭდია');
    await open();
    assert.equal(await page.eval(`${SUBMIT}.disabled && document.querySelector('#asgLock :checked').value`), 'locked', 'თავიდან დაბლოკილია');
    await page.eval(`(document.querySelector('#assignForm').dispatchEvent(new Event('submit', { cancelable: true })), true)`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await page.eval(`!!${T}.current`), false, 'დაბლოკილი არ გაიცემა');

    // ბარათის გარეშე: გაიცემა და ნიშანი რჩება
    await page.clickEl('#asgLock [value="none"]');
    assert.equal(await page.eval(`${SUBMIT}.disabled`), false);
    await page.clickEl('#asgLock [value="locked"]');
    assert.equal(await page.eval(`${SUBMIT}.disabled`), true, 'ისევ იკეტება');
    await page.clickEl('#asgLock [value="none"]');
    await page.clickEl('#assignForm [type=submit]');
    await page.waitFor(`${T}.current`, { message: 'გაიცა' });
    assert.ok(await page.eval(`!!${T}.cardPrintAt`), 'ნიშანი დარჩა');

    // დაბეჭდილია: გაიცემა და ნიშანი იხსნება
    await page.eval(`(async () => { await api('DELETE', '/api/assignments/' + ${T}.current.id); await refresh(); return true; })()`);
    await open();
    await page.clickEl('#asgLock [value="printed"]');
    await page.clickEl('#assignForm [type=submit]');
    await page.waitFor(`${T}.current && !${T}.cardPrintAt`, { message: 'გაიცა და ნიშანი მოიხსნა' });
  });

  it('დაკარგულის გაცემაც დაბლოკილია; „მოიძებნა“ გასცემს და ნიშანს ხსნის', async (t) => {
    if (skip) return t.skip(skip);
    const T = 'state.territories.find((x) => x.id === ' + JSON.stringify(id) + ')';
    await page.eval(`(async () => {
      await api('DELETE', '/api/assignments/' + ${T}.current.id);
      await api('PUT', '/api/territories/${id}/card-lost', { lost: true });
      await refresh();
      closeModal(false);
      assignForm(${JSON.stringify(id)});
      return true;
    })()`);
    await page.clickEl('#asgPeople [data-member]');
    await page.waitFor(`!document.querySelector('#asgRest').hidden && document.querySelector('#asgLock [value="found"]')`, { message: 'ბლოკი ჩანს' });
    assert.equal(await page.eval(`document.querySelector('#assignForm [type=submit]').disabled`), true, 'თავიდან დაბლოკილია');
    await page.clickEl('#asgLock [value="found"]');
    await page.clickEl('#assignForm [type=submit]');
    await page.waitFor(`${T}.current && !${T}.cardLostAt && !${T}.cardPrintAt`, { message: 'გაიცა და ნიშანი მოიხსნა' });
  });
});
