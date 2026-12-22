'use strict';

/* =========================================================
   ბარათის რედაქტორი — use-case ტესტები ნამდვილ ბრაუზერში.
   გაშვება: npm run test:e2e   (სერვერს და headless Chrome-ს თავად რთავს დროებით მონაცემებზე)
   თითო ტესტი ერთი სცენარია მომხმარებლის თვალით: რას აკეთებს → რა უნდა ნახოს/შეინახოს.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, cardToLngLat, sleep } = require('./harness');

let env = null;
let skip = false;

before(async () => {
  env = await start();
  if (env.skip) {
    skip = env.skip;
    env = null;
  }
});
after(async () => {
  if (env) await env.stop();
});

/* ---------- დამხმარეები ---------- */
const P = () => env.page;

/** რედაქტორის გახსნა უბანზე და ჩატვირთვის მოლოდინი. */
async function openCard(id) {
  await P().goto(`${env.base}/card.html?t=${id}`);
  await P().waitFor(
    `window.CardEditor && CardEditor.card && CardEditor.territory && CardEditor.territory.id === ${JSON.stringify(id)} && CardEditor.map && CardEditor.map.getSize().x > 0 && document.querySelector('#saveState').textContent !== ''`,
    { message: 'რედაქტორი ჩაიტვირთა' }
  );
  await sleep(400); // ჩარჩოზე გადასვლის ანიმაცია
}

/** ბარათის ნახაზები ბარათის პიქსელებში → GeoJSON (ჩარჩო bearing 0). */
function feature(kind, pts, props = {}) {
  const coords = pts.map(([x, y]) => cardToLngLat(env.frame, x, y));
  const geometry = pts.length === 1 ? { type: 'Point', coordinates: coords[0] } : { type: 'LineString', coordinates: coords };
  return { type: 'Feature', geometry, properties: { kind, ...props } };
}
// სტანდარტული ნაკრები: ორი გადამკვეთი გზა, სახლი, წარწერა
const SCENE = () => [
  feature('road', [[300, 300], [1400, 300]]),
  feature('road', [[900, 150], [900, 850]]),
  feature('house', [[500, 650]], { label: '5' }),
  feature('label', [[1250, 700]], { text: 'ქუჩა', size: 'M', rotation: 0 }),
];

/** მოცემულობა: უბანს ასეთი ბარათი აქვს (API-ით), რედაქტორი გახსნილია. */
async function givenCard(id, body) {
  await env.api('PUT', `/api/cards/${id}`, body);
  await openCard(id);
}

/** ნახაზის i-ე წერტილის ეკრანული (გვერდის) კოორდინატი, დამრგვალების გარეშე. */
const vertex = (i, k = 0) =>
  P().eval(`(() => {
    const map = CardEditor.map, f = CardEditor.card.overlays[${i}];
    const c = f.geometry.type === 'Point' ? f.geometry.coordinates : f.geometry.coordinates[${k}];
    const p = map.layerPointToContainerPoint(map.project(L.latLng(c[1], c[0])).subtract(map.getPixelOrigin()));
    const r = map.getContainer().getBoundingClientRect();
    return { x: r.left + p.x, y: r.top + p.y };
  })()`);

/** წერტილი ხაზის პირველ მონაკვეთზე (t — წილი); შუა წერტილს Geoman-ის მარკერი ფარავს, ამიტომ 0.3. */
async function onLine(i, t = 0.3) {
  const a = await vertex(i, 0);
  const b = await vertex(i, 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** ცარიელი ადგილი რუკაზე (ნახაზის, მარკერის, პანელის გარეშე). */
const emptySpot = () =>
  P().eval(`(() => {
    const r = CardEditor.map.getContainer().getBoundingClientRect();
    for (let y = r.top + 160; y < r.bottom - 80; y += 23)
      for (let x = r.left + 80; x < r.right - 80; x += 29) {
        const e = document.elementFromPoint(x, y);
        if (e && !e.closest('.leaflet-interactive, .leaflet-marker-icon, .leaflet-control, .sel-box, .sel-bar, .vf-header, .viewfinder')) return { x, y };
      }
    return null;
  })()`);

const selected = () => P().eval('CardTools.selected.slice().sort((a, b) => a - b)');
const overlays = () => P().eval('JSON.parse(JSON.stringify(CardEditor.card.overlays))');
const barText = () => P().eval(`document.querySelector('.sel-bar').hidden ? '' : document.querySelector('.sel-bar').textContent.replace(/\\s+/g, ' ').trim()`);

/** სერვერზე შენახვის მოლოდინი (ავტოშენახვა ~0.9 წმ-ში). */
async function waitSaved(id, pred, message) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < 8000) {
    try {
      last = await env.api('GET', `/api/cards/${id}`);
      if (pred(last)) return last;
    } catch (e) {
      last = e.message;
    }
    await sleep(150);
  }
  throw new Error(`სერვერზე არ შეინახა: ${message}`);
}

async function editMode() {
  await P().clickEl('[data-tool="edit"]');
  await P().waitFor(`CardTools.tool === 'edit'`);
}

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≉ ${b} (±${tol})`);

/* =========================================================
   სცენარები
   ========================================================= */
describe('ბარათის რედაქტორი — use cases', { timeout: 240000 }, () => {
  it('UC1 ახალ უბანზე ჩარჩოს მორგება და დაფიქსირება → ბარათი სერვერზე ინახება', async (t) => {
    if (skip) return t.skip(skip);
    await openCard(env.ids.t1);
    assert.equal(await P().eval(`document.querySelector('#saveState').textContent`), 'ახალი ბარათი');
    assert.equal(await P().eval(`document.querySelector('#frameEditRow').hidden`), false, 'ჩარჩო მოსარგებია');
    await P().clickEl('#btnFit');
    await sleep(300);
    await P().clickEl('#btnLock');
    const saved = await waitSaved(env.ids.t1, (c) => c.frame, 'ჩარჩო');
    close(saved.frame.lat, 42.50975, 0.002, 'ჩარჩო უბნის ცენტრშია (lat)');
    close(saved.frame.lng, 41.8705, 0.002, 'ჩარჩო უბნის ცენტრშია (lng)');
    assert.equal(await P().eval(`document.querySelector('#frameLockedRow').hidden`), false, 'დაფიქსირებულის ღილაკები ჩანს');
  });

  it('UC2 გვერდის გადატვირთვის შემდეგ ჩარჩო დაფიქსირებული რჩება', async (t) => {
    if (skip) return t.skip(skip);
    await openCard(env.ids.t1);
    assert.equal(await P().eval(`document.querySelector('#saveState').textContent`), 'შენახულია');
    assert.equal(await P().eval(`document.querySelector('#frameLockedRow').hidden`), false);
    assert.ok(await P().eval(`!!CardEditor.card.frame`));
  });

  it('UC3 სახლის დასმა დაწკაპუნებით, ნომერი ავტომატურად', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: [] });
    await P().clickEl('#houseAutoNum');
    await P().clickEl('[data-tool="house"]');
    const spot = await emptySpot();
    await P().click(spot.x, spot.y);
    await P().waitFor(`CardEditor.card.overlays.length === 1`, { message: 'სახლი დაემატა' });
    const spot2 = await emptySpot();
    await P().click(spot2.x, spot2.y);
    await P().waitFor(`CardEditor.card.overlays.length === 2`);
    const ov = await overlays();
    assert.deepEqual(ov.map((f) => [f.properties.kind, f.properties.label]), [['house', '1'], ['house', '2']]);
    await waitSaved(env.ids.t2, (c) => c.overlays.length === 2, 'ორი სახლი');
  });

  it('UC4 გზის გავლება ფანქრით (Shift+გადათრევა) → გლუვი ხაზი, ზედმეტი წერტილების გარეშე', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: [] });
    await P().clickEl('[data-tool="road"]');
    const s = await emptySpot();
    const pts = [];
    for (let i = 0; i <= 60; i++) pts.push([s.x + i * 5, s.y + Math.sin(i / 10) * 40]);
    await P().stroke(pts, { shift: true });
    await P().waitFor(`CardEditor.card.overlays.length === 1`, { message: 'ხაზი დაემატა' });
    const [f] = await overlays();
    assert.equal(f.properties.kind, 'road');
    assert.equal(f.properties.smooth, true, 'გლუვია');
    assert.equal(f.geometry.type, 'LineString');
    const n = f.geometry.coordinates.length;
    assert.ok(n >= 3 && n < 30, `წერტილები გამარტივდა (61 → ${n})`);
    const center = await P().eval(`CardEditor.map.getCenter()`);
    assert.ok(Math.abs(center.lat - env.frame.lat) < 0.001, 'რუკა არ გადაადგილდა');
  });

  it('UC5 წარწერის დასმა და ტექსტის შეყვანა (Enter ინახავს)', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: [] });
    await P().clickEl('[data-tool="label"]');
    const s = await emptySpot();
    await P().click(s.x, s.y);
    await P().waitFor(`!!document.querySelector('.ov-form input[name=text]')`, { message: 'წარწერის ფორმა' });
    // ფანჯარა რუკის კიდესთან იხსნება და რუკა ანიმაციით იწევს — ველი რუკის არეში უნდა დადგეს
    await P().waitFor(
      `(() => { const b = document.querySelector('.ov-form input[name=text]').getBoundingClientRect(), m = CardEditor.map.getContainer().getBoundingClientRect(); return b.top >= m.top && b.left >= m.left && !CardEditor.map._panAnim?._inProgress; })()`,
      { message: 'ფანჯარა ხილვადია' }
    );
    await sleep(300);
    await P().clickEl('.ov-form input[name=text]');
    await P().type('რუსთაველის ქ.');
    await P().key('Enter');
    await P().waitFor(`!document.querySelector('.ov-form')`, { message: 'ფორმა დაიხურა' });
    const saved = await waitSaved(env.ids.t2, (c) => c.overlays.length === 1 && c.overlays[0].properties.text === 'რუსთაველის ქ.', 'წარწერა');
    assert.equal(saved.overlays[0].properties.kind, 'label');
  });

  it('UC6 რედაქტირება: დაწკაპუნება ნიშნავს, გადათრევა ზუსტად გადააქვს, Ctrl+Z/Ctrl+Y', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: SCENE() });
    await editMode();
    const p = await onLine(0);
    await P().click(p.x, p.y);
    assert.deepEqual(await selected(), [0]);
    assert.match(await barText(), /^გზა/);
    assert.equal(await P().eval(`document.querySelector('.sel-box').hidden`), false, 'მონიშვნის ჩარჩო ჩანს');

    const before = await vertex(0);
    const center0 = await P().eval(`CardEditor.map.getCenter()`);
    await P().drag(p.x, p.y, p.x + 60, p.y + 40);
    const after = await vertex(0);
    close(after.x - before.x, 60, 0.6, 'dx');
    close(after.y - before.y, 40, 0.6, 'dy');
    const center1 = await P().eval(`CardEditor.map.getCenter()`);
    assert.deepEqual(center1, center0, 'რუკა არ დაიძრა');
    const other = await vertex(1);
    assert.deepEqual(await selected(), [0], 'გადათრევის შემდეგ მონიშვნა რჩება');

    await P().key('z', { ctrl: true });
    const undone = await vertex(0);
    close(undone.x, before.x, 0.6, 'Ctrl+Z აბრუნებს');
    await P().key('y', { ctrl: true });
    const redone = await vertex(0);
    close(redone.x, after.x, 0.6, 'Ctrl+Y იმეორებს');
    assert.deepEqual(await vertex(1), other, 'სხვა ნახაზი უცვლელია');

    const spot = await emptySpot();
    await P().click(spot.x, spot.y);
    assert.deepEqual(await selected(), [], 'ცარიელზე დაწკაპუნება მონიშვნას ხსნის');
  });

  it('UC7 Shift-ით რამდენიმე, Ctrl+G ჯგუფი, ერთზე დაწკაპუნება — მთელი ჯგუფი, Alt — ერთი, Ctrl+Shift+G დაშლა', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: SCENE() });
    await editMode();
    const a = await onLine(0);
    const b = await onLine(1);
    await P().click(a.x, a.y);
    await P().click(b.x, b.y, { shift: true });
    assert.deepEqual(await selected(), [0, 1]);
    assert.match(await barText(), /^2 ნახაზი/);

    await P().key('g', { ctrl: true });
    const ov = await overlays();
    assert.ok(ov[0].properties.group && ov[0].properties.group === ov[1].properties.group, 'ერთი ჯგუფი');
    assert.equal(ov[2].properties.group, undefined);
    assert.match(await barText(), /ჯგუფი/);
    await waitSaved(env.ids.t2, (c) => c.overlays[0].properties.group && c.overlays[0].properties.group === c.overlays[1].properties.group, 'ჯგუფი ინახება');

    await P().key('Escape');
    assert.deepEqual(await selected(), []);
    await P().click(a.x, a.y);
    assert.deepEqual(await selected(), [0, 1], 'ერთზე დაწკაპუნება — მთელი ჯგუფი');

    // ჯგუფის გადათრევა — ორივე მიდის
    const v0 = await vertex(0);
    const v1 = await vertex(1);
    await P().drag(a.x, a.y, a.x - 30, a.y + 25);
    close((await vertex(0)).x - v0.x, -30, 0.6, 'პირველი გადავიდა');
    close((await vertex(1)).y - v1.y, 25, 0.6, 'მეორეც გადავიდა');

    await P().key('Escape');
    const a2 = await onLine(0);
    await P().click(a2.x, a2.y, { alt: true });
    assert.deepEqual(await selected(), [0], 'Alt — მხოლოდ ერთი წევრი');

    await P().click(a2.x, a2.y, { shift: true });
    assert.deepEqual(await selected(), [], 'Shift+დაწკაპუნება მონიშნულზე — მოხსნა');

    await P().click(a2.x, a2.y);
    await P().key('g', { ctrl: true, shift: true });
    const ov2 = await overlays();
    assert.equal(ov2[0].properties.group, undefined, 'ჯგუფი დაიშალა');
    assert.equal(ov2[1].properties.group, undefined);
  });

  it('UC8 Shift+გადათრევა ცარიელზე — ჩარჩოთი მონიშვნა (მთლიანად შიგნით მყოფები)', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: SCENE() });
    await editMode();
    // ჩარჩო სახლისა და წარწერის გარშემო, გზები მხოლოდ კვეთს
    const h = await vertex(2);
    const l = await vertex(3);
    const x0 = h.x - 40;
    const y0 = Math.min(h.y, l.y) - 40;
    const x1 = l.x + 60;
    const y1 = Math.max(h.y, l.y) + 40;
    const start = await P().eval(`(() => { const e = document.elementFromPoint(${x0}, ${y0}); return !e.closest('.leaflet-interactive, .leaflet-marker-icon'); })()`);
    assert.ok(start, 'ჩარჩოს საწყისი წერტილი ცარიელია');
    const center0 = await P().eval(`CardEditor.map.getCenter()`);
    await P().drag(x0, y0, x1, y1, { shift: true });
    assert.deepEqual(await selected(), [2, 3]);
    assert.deepEqual(await P().eval(`CardEditor.map.getCenter()`), center0, 'რუკა არ დაიძრა/არ გადიდდა');
    assert.equal(await P().eval(`document.querySelector('.sel-marquee').hidden`), true, 'მართკუთხედი გაქრა');
  });

  it('UC9 Ctrl+A და სისქე ერთიანად: Ctrl+ბორბალი, [ ], მინი-პანელი — ინახება', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: SCENE() });
    await editMode();
    await P().key('a', { ctrl: true });
    assert.deepEqual(await selected(), [0, 1, 2, 3]);
    const zoom0 = await P().eval(`CardEditor.map.getZoom()`);
    const s = await emptySpot();
    await P().wheel(s.x, s.y, -100, { ctrl: true });
    await sleep(100);
    assert.deepEqual((await overlays()).map((f) => f.properties.scale), [1.15, 1.15, 1.15, 1.15]);
    assert.equal(await P().eval(`CardEditor.map.getZoom()`), zoom0, 'Ctrl+ბორბალი რუკას არ აზუმავს');
    assert.match(await barText(), /115%/);
    await P().key(']');
    assert.equal((await overlays())[0].properties.scale, 1.32);
    await P().clickEl('.sel-bar [data-act="thin"]');
    await P().clickEl('.sel-bar [data-act="thin"]');
    const sc = (await overlays()).map((f) => f.properties.scale);
    assert.ok(sc.every((v) => v === sc[0] && v === 1), `ორი შემცირება → 100% (${sc})`);
    await P().key('z', { ctrl: true });
    assert.equal((await overlays())[0].properties.scale, 1.15, 'Ctrl+Z ერთ ნაბიჯს აბრუნებს');
    await waitSaved(env.ids.t2, (c) => c.overlays.every((f) => f.properties.scale === 1.15), 'scale ინახება');
  });

  it('UC10 სახელურებით გადიდება: კუთხე — პროპორციულად მოპირდაპირე კუთხიდან, გვერდი — ერთი ღერძით', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: SCENE() });
    await editMode();
    const a = await onLine(0);
    const b = await onLine(1);
    await P().click(a.x, a.y);
    await P().click(b.x, b.y, { shift: true });
    const box = await P().eval(`(() => { const b = document.querySelector('.sel-box').getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; })()`);
    const pts0 = [await vertex(0, 0), await vertex(0, 1), await vertex(1, 0), await vertex(1, 1)];
    // სამხრეთ-აღმოსავლეთის კუთხე → დიაგონალზე 1.2× (მეტზე ჩარჩო პანელის ქვეშ შედის)
    const se = await P().eval(`(() => { const b = document.querySelector('.sel-box [data-h=se]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    const w = box.r - box.l;
    const h = box.b - box.t;
    // სახელურის ზომა ჩარჩოში ცოტა სცდება (box.l/t არის ღუზა); ზუსტი ღუზა — sel-box-ის left/top
    const anchor = await P().eval(`(() => { const e = document.querySelector('.sel-box'), r = CardEditor.map.getContainer().getBoundingClientRect(); return { x: r.left + parseFloat(e.style.left), y: r.top + parseFloat(e.style.top), w: parseFloat(e.style.width), h: parseFloat(e.style.height) }; })()`);
    await P().drag(se.x, se.y, se.x + anchor.w * 0.2, se.y + anchor.h * 0.2);
    assert.match(await P().eval(`document.querySelector('#toolHint').textContent`), /ზომა: 1[12]\d%/);
    const pts1 = [await vertex(0, 0), await vertex(0, 1), await vertex(1, 0), await vertex(1, 1)];
    // ფაქტობრივი კოეფიციენტი სახელურის გადაადგილებიდან; ყველა წერტილი ერთი და იგივე კოეფიციენტით
    const k = (pts1[1].x - anchor.x) / (pts0[1].x - anchor.x);
    close(k, 1.2, 0.03, 'კოეფიციენტი');
    pts0.forEach((p, i) => {
      close(pts1[i].x, anchor.x + (p.x - anchor.x) * k, 1, `x${i}`);
      close(pts1[i].y, anchor.y + (p.y - anchor.y) * k, 1, `y${i}`);
    });
    assert.ok(w > 0 && h > 0);

    // აღმოსავლეთის გვერდი → მხოლოდ x იცვლება
    const e = await P().eval(`(() => { const b = document.querySelector('.sel-box [data-h=e]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    const before = [await vertex(1, 0), await vertex(1, 1)];
    await P().drag(e.x, e.y, e.x - 80, e.y + 30);
    const afterV = [await vertex(1, 0), await vertex(1, 1)];
    close(afterV[0].y, before[0].y, 0.6, 'y უცვლელია');
    close(afterV[1].y, before[1].y, 0.6, 'y უცვლელია');
    assert.ok(afterV[0].x < before[0].x, 'x შემცირდა');

    // სისქე არ შეცვლილა — გეომეტრია გაიზარდა
    assert.ok((await overlays()).every((f) => f.properties.scale === undefined));
    await P().key('z', { ctrl: true });
    await P().key('z', { ctrl: true });
    const back = await vertex(0, 1);
    close(back.x, pts0[1].x, 0.6, 'ორი Ctrl+Z — თავდაპირველი');
  });

  it('UC11 ისრებით წანაცვლება, Delete, Ctrl+Z აღადგენს', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: SCENE() });
    await editMode();
    const p = await onLine(1);
    await P().click(p.x, p.y);
    const v = await vertex(1);
    await P().key('ArrowRight');
    await P().key('ArrowRight');
    await P().key('ArrowDown', { shift: true });
    const v2 = await vertex(1);
    close(v2.x - v.x, 2, 0.05, 'ორი → = 2 px');
    close(v2.y - v.y, 10, 0.05, 'Shift+↓ = 10 px');
    const center = await P().eval(`CardEditor.map.getCenter()`);
    assert.ok(Math.abs(center.lat - env.frame.lat) < 0.001, 'ისრები რუკას არ ამოძრავებს');
    await P().key('Delete');
    assert.equal((await overlays()).length, 3);
    assert.deepEqual(await selected(), []);
    await P().key('z', { ctrl: true });
    assert.equal((await overlays()).length, 4, 'წაშლილი დაბრუნდა');
  });

  it('UC12 მობრუნებულ რუკაზე (bearing 40°) გადათრევა ეკრანზე ზუსტად თაგვს მისდევს', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: SCENE(), frame: { ...env.frame, bearing: 40 } });
    assert.equal(await P().eval(`MapKit.bearing(CardEditor.map)`), 40);
    await editMode();
    const p = await onLine(0);
    await P().click(p.x, p.y);
    const v = await vertex(0);
    await P().drag(p.x, p.y, p.x + 50, p.y - 35);
    const v2 = await vertex(0);
    close(v2.x - v.x, 50, 0.6, 'dx');
    close(v2.y - v.y, -35, 0.6, 'dy');
    await env.api('PUT', `/api/cards/${env.ids.t2}`, { frame: env.frame });
  });

  it('UC13 გზები OSM-იდან: ერთ ჯგუფად, მონიშნული; მეორედ — დუბლიკატების გარეშე', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: [] });
    await P().clickEl('#btnImportRoads');
    await P().waitFor(`CardEditor.card.overlays.length > 0 && !document.querySelector('#btnImportRoads').disabled`, { message: 'გზები შემოვიდა' });
    const ov = await overlays();
    const roads = ov.filter((f) => f.properties.kind === 'road');
    const paths = ov.filter((f) => f.properties.kind === 'path');
    const labels = ov.filter((f) => f.properties.kind === 'label');
    assert.equal(roads.length, 3, 'სამი ქუჩა');
    assert.equal(paths.length, 1, 'ტრაქტორის გზა → ბილიკი');
    assert.deepEqual(labels.map((f) => f.properties.text).sort(), ['გამსახურდიას გამზირი', 'რუსთაველის ქუჩა', 'ჭავჭავაძის ქუჩა']);
    const vertical = labels.find((f) => f.properties.text === 'გამსახურდიას გამზირი');
    assert.equal(Math.abs(vertical.properties.rotation), 90, 'ვერტიკალური ქუჩის სახელი გზის გასწვრივ');
    assert.equal(new Set(ov.map((f) => f.properties.group)).size, 1, 'ერთი ჯგუფი');
    assert.ok(ov[0].properties.group);
    assert.equal(await P().eval('CardTools.tool'), 'edit', 'რედაქტირება ჩაირთო');
    assert.equal((await selected()).length, ov.length, 'ყველა მონიშნულია');
    // ქსელი ჩარჩოს არეშია ჩაჭრილი (OSM-ის გზა ჩარჩოს მიღმა გადის)
    const cut = await P().eval(`(() => { const b = CardModel.frameBbox(CardEditor.card.frame, 1748); return CardEditor.card.overlays.filter((f) => f.geometry.type === 'LineString').every((f) => f.geometry.coordinates.every(([x, y]) => x >= b.w - 1e-6 && x <= b.e + 1e-6 && y >= b.s - 1e-6 && y <= b.n + 1e-6)); })()`);
    assert.ok(cut, 'გზები ჩარჩოს არეშია');

    await P().clickEl('#btnImportRoads');
    await P().waitFor(`!document.querySelector('#btnImportRoads').disabled`);
    await sleep(200);
    assert.equal((await overlays()).length, ov.length, 'მეორედ არაფერი დაემატა');
    assert.match(await P().eval(`document.querySelector('#toast').textContent`), /ახალი გზა არ არის/);
    await waitSaved(env.ids.t2, (c) => c.overlays.length === ov.length, 'შემოტანილი გზები ინახება');
  });

  it('UC14 მარჯვენა ღილაკი ნახაზზე (რედაქტირებისას) პარამეტრებს ხსნის; ზომა % ფორმიდან', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: SCENE() });
    await editMode();
    const p = await onLine(0);
    await P().rightClick(p.x, p.y);
    await P().waitFor(`!!document.querySelector('.ov-form [name=scale]')`, { message: 'პარამეტრების ფორმა' });
    await P().eval(`(() => { const i = document.querySelector('.ov-form [name=scale]'); i.value = 200; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await P().clickEl('.ov-form button[type=submit]');
    await P().waitFor(`!document.querySelector('.ov-form')`);
    assert.equal((await overlays())[0].properties.scale, 2);
  });

  it('UC14a ღია ფორმით გადათრევა: Ctrl+Z ჯერ გადატანას აუქმებს, მერე — ფორმის ცვლილებას', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: [feature('road', [[300, 300], [1000, 300]])] });
    await editMode();
    const orig = (await overlays())[0];
    const p = await onLine(0);
    await P().rightClick(p.x, p.y);
    await P().waitFor(`!!document.querySelector('.ov-form [name=scale]')`, { message: 'პარამეტრების ფორმა' });
    await sleep(400); // autoPan
    await P().eval(`(() => { const i = document.querySelector('.ov-form [name=scale]'); i.value = 200; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const q = await onLine(0, 0.8);
    await P().drag(q.x, q.y, q.x, q.y + 60);
    await sleep(200);
    const moved = (await overlays())[0];
    assert.notDeepEqual(moved.geometry, orig.geometry, 'გადაადგილდა');
    assert.equal(moved.properties.scale, 2, 'ფორმის ცვლილება დარჩა');
    await P().clickEl('#btnUndo');
    const u1 = (await overlays())[0];
    assert.deepEqual(u1.geometry, orig.geometry, 'პირველი undo — ადგილი');
    assert.equal(u1.properties.scale, 2, 'პირველი undo ზომას არ ეხება');
    await P().clickEl('#btnUndo');
    const u2 = (await overlays())[0];
    assert.equal(u2.properties.scale || 1, 1, 'მეორე undo — ზომა');
  });

  it('UC14b თითით გადათრევა; მეორე თითი გადათრევას ასრულებს და რედაქტორი რეჟიმში არ რჩება', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: [feature('road', [[300, 300], [1000, 300]])] });
    await editMode();
    const touch = (type, pts) => P().send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const stuck = () => P().eval(`CardEditor.map.getContainer().classList.contains('moving') || !CardEditor.map.dragging.enabled()`);
    const p = await onLine(0);
    const before = (await overlays())[0].geometry;
    await touch('touchStart', [[p.x, p.y]]);
    for (let i = 1; i <= 5; i++) await touch('touchMove', [[p.x, p.y + i * 10]]);
    assert.equal(await stuck(), true, 'გადათრევა მიმდინარეობს');
    await touch('touchStart', [[p.x, p.y + 50], [p.x + 120, p.y + 50]]);
    await sleep(150);
    assert.equal(await stuck(), false, 'მეორე თითზე გადათრევა დასრულდა');
    await touch('touchEnd', []);
    assert.notDeepEqual((await overlays())[0].geometry, before, 'ნახაზი გადაადგილდა');
  });

  it('UC15 ახალი ბარათი უბნის გარეშე → „უბნად შენახვა“ ქმნის უბანს და ბარათს', async (t) => {
    if (skip) return t.skip(skip);
    await P().goto(`${env.base}/card.html?new=1`);
    await P().waitFor(`window.CardEditor && CardEditor.territory && CardEditor.territory.draft === true && CardEditor.map.getSize().x > 0`, { message: 'შავი ბარათი' });
    assert.equal(await P().eval(`document.querySelector('#btnSaveTerritory').hidden`), false);
    await P().clickEl('#draftNumber');
    await P().type('900');
    await P().clickEl('#draftName');
    await P().type('ახალი უბანი');
    await P().clickEl('#btnSaveTerritory');
    await P().waitFor(`/[?]t=/.test(location.search) && CardEditor.territory && !CardEditor.territory.draft`, { message: 'უბანი შეიქმნა' });
    const data = await env.api('GET', '/api/data');
    const t900 = data.territories.find((x) => x.number === '900');
    assert.ok(t900, 'უბანი №900 არსებობს');
    assert.equal(t900.name, 'ახალი უბანი');
    const card = await env.api('GET', `/api/cards/${t900.id}`);
    assert.ok(card, 'ბარათი მიება');
    assert.equal(await P().eval(`localStorage.getItem('cardDraft')`), null, 'შავი ბრაუზერიდან წაიშალა');
  });

  it('UC16 წინასწარი ნახვა ხატავს ნამდვილ ბარათს 1748×1122', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { overlays: SCENE() });
    await P().clickEl('#btnPreview');
    await P().waitFor(`(() => { const c = document.querySelector('#previewBody canvas'); return c && c.width === 1748 && c.height === 1122; })()`, { timeout: 20000, message: 'ბარათი დაიხატა' });
    assert.match(await P().eval(`document.querySelector('#previewInfo').textContent`), /1748×1122/);
    // სათაურის ზოლი და წითელი ნახაზები — პიქსელები ცარიელი არ არის
    const stats = await P().eval(`(() => {
      const c = document.querySelector('#previewBody canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let red = 0, dark = 0;
      for (let i = 0; i < d.length; i += 16) { if (d[i] > 200 && d[i + 1] < 90 && d[i + 2] < 90) red++; if (d[i] < 60 && d[i + 1] < 60 && d[i + 2] < 60) dark++; }
      return { red, dark };
    })()`);
    assert.ok(stats.red > 100, `წითელი (სახლი/საზღვარი) ჩანს: ${stats.red}`);
    assert.ok(stats.dark > 100, `ტექსტი/კომპასი ჩანს: ${stats.dark}`);
    assert.equal(await P().eval(`document.querySelector('#btnDownload').disabled`), false);
  });

  it('UC17 ბეჭდვის გვერდი: ბარათი A4 ფურცელზე; ბარათის გარეშე უბანს თავად ერგება', async (t) => {
    if (skip) return t.skip(skip);
    await P().goto(`${env.base}/print.html?ids=${env.ids.t2},${env.ids.t1}`);
    await P().waitFor(`document.querySelectorAll('#sheets .card img').length === 2 && [...document.querySelectorAll('#sheets .card img')].every((i) => i.complete && i.naturalWidth === 1748 * Number(document.querySelector('#scaleSel').value))`, { timeout: 30000, message: 'ორი ბარათი დაიხატა' });
    assert.equal(await P().eval(`document.querySelectorAll('#sheets .sheet').length`), 1, 'ორი ბარათი ერთ ფურცელზე');
    assert.equal(await P().eval(`document.querySelector('#btnPrint').disabled`), false);
    // №3-ს საზღვარი არ აქვს — ასარჩევი არ არის
    assert.equal(await P().eval(`document.querySelector('#terrList input[value="${env.ids.t3}"]').disabled`), true);
  });

  it('UC17a ბარათისა და ბეჭდვის გვერდის შეცდომები ტექნიკურ ჟურნალში ხვდება', async (t) => {
    if (skip) return t.skip(skip);
    for (const url of [`print.html?ids=${env.ids.t2}`, `card.html?t=${env.ids.t1}`]) {
      await P().goto(`${env.base}/${url}`);
      await P().waitFor(`!!window.Diag`, { message: `${url}: diag.js ჩაიტვირთა` });
      const n = await P().eval(`(Diag.clear(), Diag.log('js', 'ტესტი ${url}'), Diag.list().length)`);
      assert.equal(n, 1);
    }
    await P().eval(`(Diag.clear(), true)`);
  });

  it('UC17b ბეჭდვის ღია გვერდი ამასობაში დახატულ ბარათს ცარიელით არ ცვლის', async (t) => {
    if (skip) return t.skip(skip);
    const nt = await env.api('POST', '/api/territories', { number: '77' });
    const [w, s] = cardToLngLat(env.frame, 500, 700);
    const [e, n] = cardToLngLat(env.frame, 1200, 300);
    await env.api('PUT', `/api/territories/${nt.id}/geometry`, { geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
    await P().goto(`${env.base}/print.html?ids=${nt.id}`);
    await P().waitFor(`document.querySelectorAll('#terrList input:checked').length === 1`);
    await env.api('PUT', `/api/cards/${nt.id}`, { frame: env.frame, overlays: SCENE() });
    await P().clickEl('#btnRender');
    await P().waitFor(`document.querySelectorAll('#sheets .card img').length === 1 && !document.querySelector('#btnRender').disabled`, { timeout: 30000 });
    assert.equal((await env.api('GET', `/api/cards/${nt.id}`)).overlays.length, 4, 'ნახაზები ადგილზეა');
  });

  it('UC17c წარწერის ტექსტი ✓-ის გარეშეც ინახება; QR წერტილი სახლზეც ისმება', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { frame: env.frame, qr: null, overlays: SCENE() });
    const lab = await vertex(3);
    await P().click(lab.x, lab.y);
    await P().waitFor(`!!document.querySelector('.ov-form [name=text]')`);
    await P().eval(`(() => { const i = document.querySelector('.ov-form [name=text]'); i.value = 'სკოლა'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await waitSaved(env.ids.t2, (c) => c.overlays[3].properties.text === 'სკოლა', 'ტექსტი ფორმის დახურვამდე');
    await P().eval(`document.querySelector('.ov-form [type=submit]').click()`);

    await P().clickEl('#btnQr');
    const house = await vertex(2);
    await P().click(house.x, house.y);
    await waitSaved(env.ids.t2, (c) => c.qr, 'QR წერტილი სახლზე');
    assert.equal(await P().eval(`!!document.querySelector('.ov-form')`), false, 'სახლის ფორმა არ გაიხსნა');
  });

  it('UC17d ჩარჩოს მობრუნებისას ქუჩის სახელი ქუჩას მიჰყვება', async (t) => {
    if (skip) return t.skip(skip);
    const along = { ...feature('label', [[800, 260]], { text: 'რუსთაველი', size: 'M', rotation: 0, along: true }) };
    await givenCard(env.ids.t2, { frame: env.frame, overlays: [feature('road', [[300, 300], [1400, 300]]), along, feature('label', [[800, 600]], { text: 'ბაღი', size: 'M', rotation: 0 })] });
    const angles = async () => {
      const a = await vertex(0, 0);
      const b = await vertex(0, 1);
      const css = await P().eval(`[...document.querySelectorAll('.ov-label')].map((e) => Number(/rotate\\(([-\\d.]+)deg/.exec(e.getAttribute('style'))[1]))`);
      return { road: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, css };
    };
    await P().clickEl('#btnUnlock');
    await sleep(500);
    await P().eval('(MapKit.setBearing(CardEditor.map, 30), CardTools.render(), true)');
    await sleep(300);
    let a = await angles();
    close(Math.abs(a.road), 30, 1, 'რუკა მობრუნდა');
    close(a.css[0], a.road, 1, 'მორგებისას სახელი გზის გასწვრივაა');
    await P().clickEl('#btnLock');
    await sleep(500);
    a = await angles();
    close(a.css[0], a.road, 1, 'დაფიქსირების შემდეგაც');
    const saved = await waitSaved(env.ids.t2, (c) => Math.round(c.frame.bearing) === 30, 'ჩარჩო');
    assert.equal(Math.abs(saved.overlays[1].properties.rotation), 30, 'ბარათზე სახელიც მობრუნდა');
    assert.equal(saved.overlays[2].properties.rotation, 0, 'ჰორიზონტალური ჰორიზონტალური დარჩა');
    await env.api('PUT', `/api/cards/${env.ids.t2}`, { frame: env.frame });
  });

  it('UC17e გადიდებულ ჩარჩოზე გზები გრძელდება და არ ორმაგდება', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { frame: { ...env.frame, zoom: env.frame.zoom + 1 }, overlays: [] });
    const run = async () => {
      await P().clickEl('#btnImportRoads');
      await P().waitFor(`CardEditor.card.overlays.length > 0 && !document.querySelector('#btnImportRoads').disabled`);
      await sleep(200);
      return P().eval(`CardEditor.card.overlays.filter((f) => f.geometry.type === 'LineString').map((f) => ({ id: f.properties.osm, len: CardModel.lineLength(f.geometry.coordinates) }))`);
    };
    const small = await run();
    assert.ok(small.length);
    await P().eval(`(CardEditor.card.frame = ${JSON.stringify(env.frame)}, true)`);
    const big = await run();
    assert.equal(new Set(big.map((r) => r.id)).size, big.length, 'დუბლიკატი არ არის');
    assert.ok(small.some((r) => big.find((b) => b.id === r.id).len > r.len * 1.3), 'გზა გაგრძელდა');
    assert.ok(small.every((r) => big.find((b) => b.id === r.id).len >= r.len - 1), 'არცერთი არ დამოკლდა');
  });

  it('UC17f დაგვიანებული ნახატი სხვა ნახვაში არ ხვდება; შეუნახავი საზღვარი არ იკარგება', async (t) => {
    if (skip) return t.skip(skip);
    await givenCard(env.ids.t2, { frame: env.frame, overlays: SCENE() });
    const shown = await P().eval(`(async () => {
      const real = CardRender.render;
      let n = 0;
      CardRender.render = () => { const id = ++n; return new Promise((ok) => setTimeout(() => { const c = document.createElement('canvas'); c.dataset.n = id; ok(c); }, id === 1 ? 700 : 200)); };
      const $ = (s) => document.querySelector(s);
      $('#btnPreview').click();
      $('#btnPreviewClose').click();
      $('#btnPreview').click();
      await new Promise((r) => setTimeout(r, 1000));
      const out = [...document.querySelectorAll('#previewBody canvas')].map((c) => c.dataset.n);
      CardRender.render = real;
      $('#btnPreviewClose').click();
      return out;
    })()`);
    assert.deepEqual(shown, ['2']);

    const kept = await P().eval(`(async () => {
      const real = window.fetch;
      window.fetch = (u, o) => (String(u).includes('/geometry') ? Promise.resolve(new Response('{"error":"ქსელი"}', { status: 500 })) : real(u, o));
      document.querySelector('#btnBoundaryEdit').click();
      document.querySelector('#btnBoundarySave').click();
      await new Promise((r) => setTimeout(r, 300));
      const bad = CardTools.editingBoundary;
      window.fetch = real;
      document.querySelector('#btnBoundarySave').click();
      await new Promise((r) => setTimeout(r, 600));
      return [bad, CardTools.editingBoundary];
    })()`);
    assert.deepEqual(kept, [true, false], 'შეცდომაზე რედაქტირება გრძელდება, მერე ინახება');
  });

  it('UC18 არცერთ სცენარში JS-შეცდომა არ მომხდარა', (t) => {
    if (skip) return t.skip(skip);
    const errs = env.page.consoleErrors.filter((e) => !/Failed to load resource|ERR_BLOCKED_BY_CLIENT|404/.test(e));
    assert.deepEqual(errs, []);
  });
});
