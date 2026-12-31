'use strict';

/* =========================================================
   „ცხრილები“: განრიგის დამტკიცება → ყველა მოწვეული (მნახველიც) ხედავს „ცხრილებსა“ და დაფაზე; მერე შეცვლილი განრიგი
   განახლებამდე არ ჩანს; სურათი, Excel. stand.json კრებასთან ერთად იქმნება და მოწვევის ბმულშია; მნახველი მას არ წერს.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

const OWNER = 'sched-owner@e2e.test';
const VIEWER = 'sched-viewer@e2e.test';
let env = null;
let skip = false;
let owner;
let viewer;
const run = (name, fn) => it(name, async (t) => (skip ? t.skip(skip) : fn()));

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

const text = (p, sel) => p.eval(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
const go = (p, v) => p.eval(`(view === '${v}' ? render() : switchView('${v}'), true)`);
const push = (p) => p.eval(`runSync('push').then((r) => r && r.status)`);
const pull = (p) => p.eval(`runSync('pull').then((r) => r && r.status)`);
/** დამტკიცების მდგომარეობა განრიგის გვერდზე: 'none' | 'changed' | 'ok'. */
const okSel = (v, k) => `#view-${v} [data-appr="${k}"]`;
const bar = (p, v) => p.eval(`(document.querySelector('#view-${v} [data-appr]') || { dataset: {} }).dataset.appr || null`);
/** განრიგი დღევანდელი დღიდან — ტესტი თარიღზე არ არის დამოკიდებული. */
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

describe('დამტკიცებული ცხრილები', { concurrency: false }, () => {
  run('კრების შექმნისას stand.json მაშინვე ჩნდება და მოწვევის ბმულშია', async () => {
    owner = await env.person(OWNER);
    await owner.eval(`(async () => {
      const m = await LocalStore.request('POST', '/api/members', { name: 'გელა ზედამხედველი', gender: 'm' });
      await LocalStore.request('PUT', '/api/settings', { groups: [{ id: 'ga', name: 'ჯგუფი ა', meetings: [], overseerId: m.id }] });
      await refresh();
      openSettingsAt('drive');
      return true;
    })()`);
    await owner.waitFor(`document.querySelector('#drvLogin')`);
    await owner.clickEl('#drvLogin');
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'ცხრილების კრება');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !Sync.state.busy && !StandStore.state.busy && state.settings.standFileId`, { message: 'კრება და სტენდის ფაილი' });
    assert.equal(env.byName('stand.json').length, 1);
    const link = await owner.eval(`inviteLink(Drive.state.folder, 'https://x/')`);
    assert.equal(new URL(link).searchParams.get('f').split(',')[2], env.byName('stand.json')[0].id);
    await push(owner);
    assert.equal((await env.readJson(env.byName('db.json')[0])).settings.standFileId, env.byName('stand.json')[0].id);
  });

  run('ოთხივე გვერდზე „დამტკიცება“ → „ცხრილები“ და დაფა', async () => {
    await owner.eval(`(async () => {
      const week = (n) => Ubnebi.meetings.cleanWeek({ chairman: n, talk: 'იმედი' });
      await api('PUT', '/api/settings', {
        meetings: { periods: [{ start: '${today()}', weeks: [week('გელა ზედამხედველი'), week('დათო')] }] },
        midweek: { periods: [{ start: '${today()}', weeks: [Ubnebi.midweek.cleanWeek({ chairman: 'შოთა' })] }] },
        cleaning: Ubnebi.cleaning.pin({ weekdays: [1, 2, 3, 4, 5, 6, 7], start: '${today()}', cycles: 2, mode: 'week' }, cleanGroups()),
      });
      await refresh();
      return true;
    })()`);
    await go(owner, 'schedules');
    assert.deepEqual(await owner.eval(`[...document.querySelectorAll('[data-action="sched-tab"]')].map((b) => b.dataset.id)`), ['groups'], 'დამტკიცებამდე მხოლოდ ჯგუფების სიაა');
    for (const v of ['midweek', 'meetings', 'cleaning']) {
      await go(owner, v);
      await owner.waitFor(`document.querySelector('#view-${v} [data-action="appr-put"]')`, { message: `${v}: ღილაკი` });
      assert.equal(await bar(owner, v), 'none');
      await owner.clickEl(`#view-${v} [data-action="appr-put"]`);
      await owner.waitFor(`document.querySelector('${okSel(v, 'ok')}')`, { message: `${v} დამტკიცდა` });
    }
    await go(owner, 'stand');
    await owner.waitFor(`standView.loaded && document.querySelector('#view-stand .sd-tabs')`);
    await owner.eval(`standDo((d) => { const s = Ubnebi.stand.slots.create(d, { date: '${today()}', from: '10:00', to: '11:00', count: 1, who: 'all' }); Ubnebi.stand.slots.update(d, s.id, { memberIds: [d.members[0].id] }); }).then((r) => r.ok)`);
    await owner.waitFor(`document.querySelector('#view-stand [data-action="appr-put"]')`, { message: 'სტენდის ღილაკი' });
    await owner.clickEl('#view-stand [data-action="appr-put"]');
    await owner.waitFor(`document.querySelector('#view-stand .sd-next--next')`, { message: 'სტენდი დამტკიცდა' });

    await go(owner, 'schedules');
    assert.equal(await owner.eval(`document.querySelectorAll('#view-schedules .subtab').length`), 5, 'ოთხი ცხრილი და ჯგუფები');
    await go(owner, 'dashboard');
    assert.equal(await owner.eval(`document.querySelectorAll('.sched-home .todo__row').length`), 5);
    await owner.eval(`standSync(false).then(() => true)`);
    await push(owner);
  });

  run('სურათი: ფურცელი PNG-დ იქცევა, ტექსტი და ხაზები ადგილზეა; Excel ასლიდან იწყობა', async () => {
    for (const kind of ['midweek', 'meetings', 'cleaning', 'stand']) {
      await owner.eval(`(scheduleActions['sched-open']('${kind}'), true)`);
      const r = await owner.eval(`(async () => {
        const { blob, width, height } = await paperImage(schedView.html, schedView.fit);
        const b = await createImageBitmap(blob);
        const c = document.createElement('canvas'); c.width = b.width; c.height = b.height;
        const g = c.getContext('2d'); g.drawImage(b, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 240) dark++;
        const cur = schedCurrent();
        return { type: blob.type, width, height, dark, xlsx: Ubnebi.xlsx.build([schedSheet(cur.kind, cur.item)]).length };
      })()`);
      assert.equal(r.type, 'image/png');
      assert.ok(Math.min(r.width, r.height) > 1500, `${kind}: ${r.width}×${r.height}`);
      assert.ok(r.dark > 3000, `${kind}: ტექსტი ჩანს (${r.dark})`);
      assert.ok(r.xlsx > 500);
    }
  });

  run('გაზიარება: სურათი, PDF თუ Excel; A4 ზუსტია; რასაც ბრაუზერი არ აზიარებს, ჩამოიტვირთება', async () => {
    await owner.eval(`(() => {
      window.shares = []; window.saves = [];
      navigator.canShare = () => true;
      // Chrome-ის მსგავსად: canShare თანხმდება, .xlsx-ზე კი share უარს ამბობს
      navigator.share = async (x) => {
        const f = x.files[0];
        if (window.shareCancel) throw new DOMException('', 'AbortError');
        if (/xlsx$/.test(f.name)) throw new DOMException('Permission denied', 'NotAllowedError');
        window.shares.push([f.name.split('.').pop(), f.type, [...new Uint8Array(await f.arrayBuffer())].map((c) => String.fromCharCode(c)).join('')]);
      };
      window.toasts = []; window.toastWas = toast;
      toast = (x) => window.toasts.push(x);
      window.saveFileWas = saveFile;
      saveFile = (b, name) => window.saves.push([name, b.type, b.size]);
      return true;
    })()`);
    const pick = async (kind) => {
      await owner.eval(`(scheduleActions['sched-share'](), true)`);
      await owner.waitFor(`document.querySelector('[data-share=${kind}]:not(:disabled)')`, { message: `${kind} მზადაა` });
      await owner.eval(`(document.querySelector('[data-share=${kind}]').click(), true)`);
    };
    const closed = () => owner.waitFor(`!document.querySelector('#modal-root .overlay')`, { message: 'ფანჯარა დაიხურა' });
    for (const kind of ['midweek', 'meetings', 'cleaning', 'stand', 'groups']) {
      await owner.eval(`(scheduleActions['sched-open']('${kind}'), window.shares.length = window.saves.length = 0, true)`);
      await pick('png');
      await closed();
      await pick('pdf');
      await closed();
      await pick('xlsx');
      await closed();
      const [png, pdf] = await owner.eval(`window.shares`);
      const b = Buffer.from(png[2], 'latin1');
      assert.deepEqual([png[0], png[1], b.toString('latin1', 37, 41)], ['png', 'image/png', 'pHYs']);
      const mm = [b.readUInt32BE(16), b.readUInt32BE(20)].map((n) => (n / b.readUInt32BE(41)) * 1000).sort((x, y) => x - y);
      assert.ok(Math.abs(mm[0] - 210) < 0.5 && Math.abs(mm[1] - 297) < 0.5, `${kind}: ${mm}`);
      assert.deepEqual(pdf.slice(0, 2), ['pdf', 'application/pdf']);
      const text = pdf[2];
      assert.match(text, /^%PDF-1\.4[\s\S]*%%EOF\n$/);
      assert.match(text, /MediaBox \[0 0 (595\.28 841\.89|841\.89 595\.28)\]/);
      // ობიექტების ცხრილი ზუსტ ადგილებს უჩვენებს
      const xref = Number(text.match(/startxref\n(\d+)/)[1]);
      assert.equal(text.slice(xref, xref + 4), 'xref');
      [...text.slice(xref).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => assert.ok(text.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)));
      const saved = await owner.eval(`window.saves`);
      assert.equal(saved.length, 1, 'Excel ჩამოიტვირთა');
      assert.match(saved[0][0], /\.xlsx$/);
      assert.ok(saved[0][2] > 500);
    }
    assert.ok((await owner.eval(`window.toasts`)).every((x) => /ჩამოტვირთვებიდან: .*\.xlsx$/.test(x)) && (await owner.eval(`window.toasts.length`)) === 5, 'ნათქვამია, საიდან გაიგზავნოს');
    // გაზიარების გაუქმება: არჩევანი ღია რჩება, არაფერი იწერება
    await owner.eval(`(window.shareCancel = true, window.saves.length = 0, true)`);
    await pick('png');
    await owner.waitFor(`document.querySelector('[data-share=png]:not(:disabled)')`);
    assert.equal(await owner.eval(`window.saves.length`), 0);
    // ერთ ფურცელზე რაც არ ეტევა: სურათი მაინც A4-ია და გაფრთხილებაც ჩანს
    const big = await owner.eval(`(async () => {
      const html = '<div class="stand-paper"><p>სტრიქონი</p>'.concat('<p>სტრიქონი</p>'.repeat(300), '</div>');
      const fit = fitPaper(html);
      const x = await paperImage(html, fit);
      shareTable({ title: 'x', html, fit, file: 'x', sheets: () => [] });
      const warned = !!document.querySelector('#modal-root .notification--warning');
      closeModal(false);
      saveFile = window.saveFileWas;
      toast = window.toastWas;
      return { fits: fit.fits, ratio: Math.max(x.width, x.height) / Math.min(x.width, x.height), warned };
    })()`);
    assert.equal(big.fits, false);
    assert.ok(Math.abs(big.ratio - 297 / 210) < 0.003, String(big.ratio));
    assert.equal(big.warned, true);
  });

  run('ტელეფონი: ღილაკები ფურცლის ქვეშაა, ცხრილი სიიდან ირჩევა; კომპიუტერზე ყველაფერი გვერდზეა', async () => {
    const size = (width) => owner.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 700 });
    await size(390);
    await go(owner, 'schedules');
    await owner.eval(`(scheduleActions['sched-tab']('stand'), true)`);
    await owner.waitFor(`document.querySelector('#view-schedules .sched-pick__btn')`, { message: 'ტელეფონის ხედი' });
    assert.equal(await owner.eval(`document.querySelectorAll('#view-schedules .page-sub, #view-schedules .page-head .btn').length`), 0);
    assert.ok(await owner.eval(`document.documentElement.scrollWidth <= innerWidth`));
    // ღილაკი ყველა ცხრილის სიას ხსნის, არჩევა კი სიას ხურავს
    await owner.eval(`(document.querySelector('.sched-pick__btn').click(), true)`);
    assert.equal(await owner.eval(`document.querySelectorAll('#modal-root .sched-opt').length`), 5);
    assert.deepEqual(await owner.eval(`[...document.querySelectorAll('.sched-opt[aria-pressed=true]')].map((b) => b.dataset.id)`), ['stand']);
    await owner.eval(`(document.querySelector('.sched-opt[data-id=groups]').click(), true)`);
    assert.equal(await owner.eval(`document.querySelectorAll('#modal-root .sched-opt').length`), 0);
    assert.equal(await owner.eval(`schedView.kind`), 'groups');
    // ნამდვილი დაჭერით: სიის დახურვა ისტორიაში უკან ბრუნდება, გვერდი კი მაინც თავიდან იწყება
    const tap = async (sel) => {
      const p = await owner.eval(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await owner.click(p.x, p.y);
    };
    await owner.eval(`(scheduleActions['sched-tab']('meetings'), window.scrollTo(0, 9999), true)`);
    assert.ok(await owner.eval(`scrollY > 0`), 'გვერდი ჩამოწეულია');
    await tap('.sched-pick__btn');
    await owner.waitFor(`history.state.layer && document.querySelector('.sched-opt[data-id=cleaning]')`, { message: 'სია გაიხსნა' });
    await new Promise((r) => setTimeout(r, 400));
    await tap('.sched-opt[data-id=cleaning]');
    await owner.waitFor(`schedView.kind === 'cleaning' && !history.state.layer && history.scrollRestoration === 'auto'`, { message: 'სია დაიხურა' });
    assert.equal(await owner.eval(`scrollY`), 0);
    await owner.eval(`(scheduleActions['sched-tab']('meetings'), true)`);
    assert.deepEqual(await owner.eval(`[...document.querySelectorAll('#schedPaper ~ .sched-acts .btn')].map((b) => b.dataset.action).filter((a) => a !== 'sched-share')`), ['sched-image', 'sched-xlsx', 'sched-print']);
    assert.equal(await owner.eval(`document.querySelectorAll('#view-schedules .sched-foot [data-action="appr-del"]').length`), 1);
    await size(1280);
    await owner.waitFor(`document.querySelector('#view-schedules .subtabs')`, { message: 'კომპიუტერის ხედი' });
    assert.equal(await owner.eval(`document.querySelectorAll('#view-schedules .page-head [data-action="sched-xlsx"]').length`), 1);
  });

  run('მნახველი ბმულით: ცხრილებს ხედავს, შესადგენ გვერდებს — ვერა, stand.json-ს არ წერს', async () => {
    env.folder().permissions.push({ id: 'pv', type: 'user', role: 'reader', emailAddress: VIEWER });
    viewer = await env.person(VIEWER);
    const kit = [env.folder(), env.byName('db.json')[0], env.byName('images.pack')[0], env.byName('stand.json')[0]];
    await viewer.eval(`(window.__picks = ${JSON.stringify([kit.map((f) => env.doc(f))])}, true)`);
    await viewer.clickEl('#wcLogin');
    await viewer.waitFor(`Drive.signedIn()`);
    await viewer.eval(`Drive.joinByLink('${env.folder().id}', ${JSON.stringify(kit.slice(1).map((f) => f.id))}).then(() => true)`);
    const rev = env.byName('stand.json')[0].appProperties.rev;
    await viewer.eval(`(Sync.configure(Drive.remote), true)`);
    await pull(viewer);
    await viewer.waitFor(`LocalStore.meta.role === 'viewer' && StandStore.info.syncedAt && !StandStore.state.busy`, { message: 'მნახველმა წაიკითხა' });
    assert.equal(await viewer.eval(`StandStore.state.needPick`), false);
    await go(viewer, 'schedules');
    assert.equal(await viewer.eval(`document.querySelectorAll('#view-schedules .subtab').length`), 5);
    assert.equal(await viewer.eval(`document.querySelectorAll('[data-action="appr-del"]').length`), 0);
    await viewer.eval(`(scheduleActions['sched-open']('stand'), true)`);
    assert.match(await text(viewer, '#schedPaper'), /გელა ზედამხედველი/);
    for (const v of ['midweek', 'meetings', 'cleaning', 'stand']) assert.equal(await viewer.eval(`document.querySelector('#sideNav [data-view="${v}"]').closest('li').hidden`), true, v);
    assert.equal(await viewer.eval(`document.querySelector('#sideNav [data-view="schedules"]').closest('li').hidden`), false);
    await go(viewer, 'dashboard');
    assert.equal(await viewer.eval(`document.querySelectorAll('.sched-home .todo__row').length`), 5);
    assert.equal(await viewer.eval(`document.querySelectorAll('.todo, .dash-mine').length`), 0, 'პასუხისმგებლობის გარეშე: მხოლოდ ცხრილები');
    assert.equal(env.byName('stand.json')[0].appProperties.rev, rev, 'მნახველი ფაილს არ ცვლის');
  });

  run('დამტკიცების შემდეგ შეცვლილი განრიგი მნახველთან განახლებამდე არ ჩანს; გაუქმებით ცხრილი ქრება', async () => {
    const change = (n) => `(async () => { const c = JSON.parse(JSON.stringify(state.settings.meetings)); c.periods[0].weeks[0].chairman = '${n}'; await api('PUT', '/api/settings', { meetings: c }); await refresh(); return true; })()`;
    await owner.eval(change('ახალი თავმჯდომარე'));
    await go(owner, 'meetings');
    assert.equal(await bar(owner, 'meetings'), 'changed');
    await push(owner);
    await pull(viewer);
    await viewer.eval(`(scheduleActions['sched-open']('meetings'), true)`);
    assert.match(await text(viewer, '#schedPaper'), /გელა ზედამხედველი/);
    assert.doesNotMatch(await text(viewer, '#schedPaper'), /ახალი თავმჯდომარე/);

    await owner.clickEl('#view-meetings [data-action="appr-put"]');
    await owner.waitFor(`document.querySelector('${okSel('meetings', 'ok')}')`, { message: 'განახლდა' });
    await push(owner);
    await pull(viewer);
    await viewer.waitFor(`/ახალი თავმჯდომარე/.test(document.querySelector('#schedPaper').textContent)`, { message: 'მნახველთან განახლდა' });

    await owner.eval(`(document.querySelector('#view-meetings details.send-menu').open = true)`);
    await owner.clickEl('#view-meetings [data-action="appr-del"]');
    await owner.waitFor(`document.querySelector('#modal-root .btn.danger')`);
    await owner.clickEl('#modal-root .btn.danger');
    await owner.waitFor(`document.querySelector('${okSel('meetings', 'none')}')`, { message: 'გაუქმდა' });
    assert.equal(await owner.eval(`state.settings.meetings.periods.length`), 1, 'განრიგი რჩება');
    await push(owner);
    await pull(viewer);
    await go(viewer, 'schedules');
    assert.equal(await viewer.eval(`document.querySelectorAll('#view-schedules .subtab').length`), 4);
  });

  run('მარტო სტენდი ან მარტო ჯგუფი: იგივე ცხრილები და დაფა, ტელეფონის ნომრების გარეშე', async () => {
    await owner.eval(`(async () => {
      const m = state.members[0];
      await LocalStore.request('PUT', '/api/members/' + m.id, { phone: '555 77 88 99', groupId: 'ga' });
      await refresh();
      return true;
    })()`);
    await push(owner);
    await owner.waitFor(`!LocalStore.meta.dirty && !Sync.state.busy`);
    await go(owner, 'cleaning');
    await owner.eval(`(switchView('reports'), true)`);
    await owner.waitFor(`reportsView.loaded && ReportsStore.groups().length`, { message: 'ანგარიშები' });
    await owner.eval(`standSync(false).then(() => reportsSync(true)).then(() => true)`);
    const std = env.byName('stand.json')[0];
    const board = (await env.readJson(std)).board;
    assert.deepEqual(board.groups.map((g) => [g.name, g.overseer, g.people]), [['ზედამხედველი', 'გელა ზედამხედველი', ['გელა ზედამხედველი']]]);
    assert.ok(board.midweek.items.length && board.cleaning.items.length);
    assert.doesNotMatch(JSON.stringify(board), /555|@/, 'ტელეფონი და ელფოსტა არ ხვდება');
    // ანგარიშების სარჩევში სტენდის ცხრილიც წერია: ჯგუფის ზედამხედველს stand.json არ აქვს
    const idx = env.byName('reports.json')[0];
    const shared = (await env.readJson(idx)).board;
    assert.equal(shared.stand.length, 1);
    assert.equal(shared.groups.length, 1);
    assert.doesNotMatch(JSON.stringify([shared.groups, shared.midweek]), /555|@/);
    // მეორე სინქრონიზაცია ფაილს თავიდან არ წერს
    const rev = std.appProperties.rev;
    await owner.eval(`standSync(false).then(() => standSync(false)).then(() => true)`);
    assert.equal(env.byName('stand.json')[0].appProperties.rev, rev);
    const idxRev = env.byName('reports.json')[0].appProperties.rev;
    await owner.eval(`reportsSync(true).then(() => reportsSync(true)).then(() => true)`);
    assert.equal(env.byName('reports.json')[0].appProperties.rev, idxRev);

    const solo = await env.person('sched-stand@e2e.test');
    std.permissions = [...(std.permissions || []), { id: 'ps', type: 'user', role: 'writer', emailAddress: 'sched-stand@e2e.test' }];
    await solo.eval(`(window.__picks = ${JSON.stringify([[env.doc(std)]])}, true)`);
    await solo.clickEl('#wcLogin');
    await solo.waitFor(`Drive.signedIn()`);
    await solo.eval(`standJoin({ id: '${std.id}', name: 'კრება' }).then(() => { render(); return true; })`);
    await go(solo, 'dashboard');
    await solo.waitFor(`document.querySelectorAll('.sched-home .todo__row').length === 4`, { message: 'დაფაზე ყველა ცხრილი' });
    assert.equal(await solo.eval(`document.querySelectorAll('.dash-mine .focus-block').length`), 1);
    assert.match(await text(solo, '.dash-duties'), /^სტენდი$/);
    await solo.eval(`(scheduleActions['sched-open']('midweek'), true)`);
    assert.match(await text(solo, '#schedPaper'), /შოთა/);
    assert.match(await text(solo, '#schedPaper'), /ცხრილების კრება/);
    await solo.eval(`(scheduleActions['sched-tab']('groups'), true)`);
    // ჯგუფებიც ფურცლად ჩანს, დანარჩენი ცხრილების მსგავსად
    assert.match(await text(solo, '#schedPaper'), /გელა ზედამხედველი/);
    assert.equal(await solo.eval(`document.querySelectorAll('#view-schedules [data-action="appr-del"]').length`), 0);
    assert.ok(await solo.eval(`(() => { const c = schedCurrent(); return Ubnebi.xlsx.build([schedSheet(c.kind, c.item)]).length; })()`) > 500);
    assert.ok((await solo.eval(`paperImage(schedView.html, schedView.fit).then((x) => x.width)`)) > 1000, 'ჯგუფების სურათი');

    // მარტო ჯგუფის ზედამხედველი: სტენდის ცხრილიც უჩანს
    const file = env.byName('reports-ga.json')[0];
    const who = 'sched-group@e2e.test';
    for (const f of [idx, file]) f.permissions = [...(f.permissions || []), { id: 'pg', type: 'user', role: 'writer', emailAddress: who }];
    const ov = await env.person(who);
    await ov.eval(`(window.__picks = ${JSON.stringify([[env.doc(idx), env.doc(file)]])}, true)`);
    await ov.clickEl('#wcLogin');
    await ov.waitFor(`Drive.signedIn()`);
    await ov.eval(`reportsJoin({ id: '${idx.id}', name: 'კრება', files: ['${file.id}'], only: true }).then(() => { render(); return true; })`);
    await go(ov, 'dashboard');
    await ov.waitFor(`document.querySelectorAll('.sched-home .todo__row').length === 4`, { message: 'ზედამხედველის დაფაზე ყველა ცხრილი' });
    assert.match(await text(ov, '.dash-duties'), /^ჯგუფის ზედამხედველი$/);
    assert.match(await text(ov, '.dash-mine .focus-block'), /ზედამხედველი/);
    await ov.eval(`(scheduleActions['sched-open']('stand'), true)`);
    assert.match(await text(ov, '#schedPaper'), /გელა ზედამხედველი/);
    for (const p of [solo, ov]) assert.deepEqual(p.consoleErrors.filter((x) => !/Failed to load|net::/.test(x)), []);
  });

  run('სტენდის ფაილი არ მონიშნა: „ცხრილებში“ მონიშვნის ღილაკია და იქიდან იხსნება', async () => {
    const late = 'sched-late@e2e.test';
    env.folder().permissions.push({ id: 'pl', type: 'user', role: 'reader', emailAddress: late });
    const p = await env.person(late);
    const f = (n) => env.byName(n)[0];
    await p.eval(`(window.__picks = ${JSON.stringify([[env.folder(), f('db.json'), f('images.pack')].map((x) => env.doc(x))])}, true)`);
    await p.clickEl('#wcLogin');
    await p.waitFor(`Drive.signedIn()`);
    await p.eval(`Drive.joinByLink('${env.folder().id}', ${JSON.stringify([f('db.json').id, f('images.pack').id])}).then(() => (Sync.configure(Drive.remote), true))`);
    // ყალბი Drive მოუნიშნავ ფაილსაც აჩვენებს; ნამდვილი (drive.file) — მხოლოდ მონიშვნის შემდეგ
    await p.eval(`(() => { const s = Drive.stand; const head = s.head; let picked = false; s.head = (id) => (picked ? head(id) : Promise.resolve(null)); s.pick = () => Promise.resolve((picked = true)); return true; })()`);
    await pull(p);
    await p.waitFor(`!StandStore.state.busy && StandStore.state.needPick`, { message: 'მოუნიშნავი ფაილი' });
    await go(p, 'schedules');
    assert.equal(await p.eval(`document.querySelectorAll('#view-schedules .subtab').length`), 3);
    await p.clickEl('[data-action="sched-pick"]');
    await p.waitFor(`!StandStore.state.needPick && StandStore.info.syncedAt`, { message: 'მონიშვნის შემდეგ წაიკითხა' });
    await p.waitFor(`document.querySelectorAll('#view-schedules .subtab').length === 4`, { message: 'სტენდიც ჩანს' });
  });
});
