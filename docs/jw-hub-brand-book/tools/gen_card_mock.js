// უბნის ბარათის (ბეჭდვის) დიზაინის ნიმუში ბრენდ-ბუქისთვის: project/card-sample.json (ჩარჩო, საზღვარი, ნახაზები,
// QR — ბარათის პიქსელებში, tools/card_sample.py-ით data-dev-იდან) + card-sample-<N>.jpg (OSM-ის ფონი) → SVG <symbol>.
// ბარათი 1748×1122 px = 148×95 მმ 300 dpi-ზე; სათაურის ზოლი 110 px. ფერები — tokens.json-ის ნათელი მნიშვნელობები:
// ქაღალდს მუქი თემა არ აქვს, ამიტომ აქ ტოკენის სახელი კომენტარშია, მნიშვნელობა — ფიქსირებული.
'use strict';
const fs = require('fs');
const path = require('path');

const W = 1748;
const H = 1122;
const HEADER = 110;
const MAP_H = H - HEADER;
const QR_BOX = 160;

// დიზაინის ტოკენები ბარათზე (ნათელი მნიშვნელობები)
const T = {
  paper: '#ffffff', // gray-0 · bg-card
  bar: '#373433', // gray-900 · bg-top-nav
  tile: '#e36600', // brand-orange
  onBar: '#f0f0ef', // gray-100 · text-on-top-nav — ზოლის ყველა ღია ელემენტი (სათაური, badge-ის ფონი)
  tileInk: '#ffffff', // ფილის გლიფი — როგორც .hub-top-nav__brand { color: #fff }
  onBarDim: '#bab7b5', // gray-300 — დასახლება ზოლში (ახალი როლი: მეორეული ტექსტი მუქ ზოლზე, 6:1)
  badgeBg: '#f0f0ef', // gray-100 · text-on-top-nav — ნომრის badge (badge--large: 17 px × 3 ≈ 52)
  badgeText: '#222020', // gray-1000 · text-heading
  frame: '#a29d9a', // gray-400 — ბარათის ჩარჩო (საჭრელი ხაზი)
  line: '#bab7b5', // gray-300 — კომპასის/QR-ის ჩარჩო
  ink: '#222020', // gray-1000 — წარწერები, ისრები, კომპასის ისარი
  inkSoft: '#615d5c', // gray-700 — ატრიბუცია
  subdued: '#74706d', // gray-600 · text-subdued
  red: '#ca1a2a', // red-400 · status-error — საზღვარი, სახლები
  halo: '#ffffff',
  water: '#a9c1df', // blue-300
  roadCasing: '#8b8684', // gray-500 — ახალი როლი „ქუჩა“ (კიდე)
  pathLine: '#8b8684', // gray-500 — Hub-ის წყვეტილი ხაზი (empty-card)
  wall: '#e7e6e4', // gray-150
  roof: '#bab7b5', // gray-300
  winOff: '#a29d9a', // gray-400
  doorOff: '#74706d', // gray-600
  box: '#f0f0ef', // gray-100
  divider: '#d5d4d2', // gray-200
};

// ნახაზების სტილი — Hub-ის ბადეზე: ხაზები ჩარჩოების 1 / 2 / 4 px × 3 = 3 / 6 / 12; ტექსტი სკალის სამი
// ქვედა საფეხური 12 / 14 / 17 px × 3,125 = 37 / 44 / 53 (S / M / L, სახლის ნომერი = S). შევსება, ჰალო და
// წყვეტილის რიტმი ბარათის საკუთარი წესია — Hub-ს კარტოგრაფიული ტოკენი არ აქვს.
const STYLE = {
  boundary: { stroke: T.red, width: 6, fill: T.red, fillOpacity: 0.12 },
  area: { stroke: T.red, width: 6, fill: T.red, fillOpacity: 0.12 },
  building: { stroke: T.red, width: 12, fill: T.red, fillOpacity: 0.06 },
  house: { fill: T.red, ring: T.halo, r: 9, ringW: 3, label: { size: 37, halo: 6 } },
  road: { casing: T.roadCasing, casingWidth: 12, stroke: T.paper, width: 6 },
  path: { stroke: T.pathLine, width: 6, dash: '12 9' },
  river: { stroke: T.water, width: 6 },
  label: { fill: T.ink, halo: T.halo, haloWidth: 6, sizes: { S: 37, M: 44, L: 53 } },
  arrow: { stroke: T.ink, width: 6, halo: T.halo, haloWidth: 12, head: 24 },
};

const FONT = 'font-family="var(--font-sans)"';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const f1 = (n) => (Math.round(n * 10) / 10).toString();

function pathOf(pts) {
  return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}`).join(' ');
}

/** ტექსტი თეთრი ჰალოთი (paint-order: stroke). */
function haloText(text, x, y, o) {
  const halo = o.halo ? ` paint-order="stroke" stroke="${o.halo}" stroke-width="${o.haloWidth || 6}" stroke-linejoin="round"` : '';
  const rot = o.rotation ? ` transform="rotate(${o.rotation} ${f1(x)} ${f1(y)})"` : '';
  return `<text x="${f1(x)}" y="${f1(y)}" ${FONT} font-size="${o.size}" font-weight="${o.weight || 700}" fill="${o.fill || T.ink}" text-anchor="${o.anchor || 'middle'}" dominant-baseline="${o.baseline || 'central'}"${halo}${rot}>${esc(text)}</text>`;
}

/* ---------- რუკის ნახაზები (რუკის არის კოორდინატები) ---------- */
function overlays(info) {
  const out = [];
  const by = (k) => (info.overlays || []).filter((o) => o.kind === k);
  for (const o of by('river')) out.push(`<path d="${pathOf(o.pts)}" fill="none" stroke="${STYLE.river.stroke}" stroke-width="${STYLE.river.width}" stroke-linecap="round" stroke-linejoin="round"/>`);
  for (const o of by('road')) out.push(`<path d="${pathOf(o.pts)}" fill="none" stroke="${STYLE.road.casing}" stroke-width="${STYLE.road.casingWidth}" stroke-linecap="round" stroke-linejoin="round"/>`);
  for (const o of by('road')) out.push(`<path d="${pathOf(o.pts)}" fill="none" stroke="${STYLE.road.stroke}" stroke-width="${STYLE.road.width}" stroke-linecap="round" stroke-linejoin="round"/>`);
  for (const o of by('path')) out.push(`<path d="${pathOf(o.pts)}" fill="none" stroke="${STYLE.path.stroke}" stroke-width="${STYLE.path.width}" stroke-dasharray="${STYLE.path.dash}" stroke-linecap="round"/>`);
  const area = (d, st) => `<path d="${d}" fill="${st.fill}" fill-opacity="${st.fillOpacity}" fill-rule="evenodd" stroke="${st.stroke}" stroke-width="${st.width}" stroke-linejoin="round"/>`;
  if (info.boundary) out.push(area(info.boundary, STYLE.boundary));
  for (const o of by('area')) out.push(area(o.path, STYLE.area));
  for (const o of by('building')) out.push(area(o.path, STYLE.building));
  for (const o of by('arrow')) {
    const pts = o.pts;
    if (pts.length < 2) continue;
    const st = STYLE.arrow;
    const [ax, ay] = pts[pts.length - 2];
    const [bx, by_] = pts[pts.length - 1];
    const a = Math.atan2(by_ - ay, bx - ax);
    const head = `M${f1(bx)} ${f1(by_)} L${f1(bx - st.head * Math.cos(a - 0.5))} ${f1(by_ - st.head * Math.sin(a - 0.5))} L${f1(bx - st.head * Math.cos(a + 0.5))} ${f1(by_ - st.head * Math.sin(a + 0.5))} Z`;
    out.push(`<path d="${pathOf(pts)}" fill="none" stroke="${st.halo}" stroke-width="${st.haloWidth}" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(`<path d="${head}" fill="${st.halo}" stroke="${st.halo}" stroke-width="${st.haloWidth - st.width}" stroke-linejoin="round"/>`);
    out.push(`<path d="${pathOf(pts)}" fill="none" stroke="${st.stroke}" stroke-width="${st.width}" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(`<path d="${head}" fill="${st.stroke}"/>`);
  }
  const hs = STYLE.house;
  for (const o of by('house')) {
    const [x, y] = o.pt;
    out.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${hs.r + hs.ringW}" fill="${hs.ring}"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${hs.r}" fill="${hs.fill}"/>`);
    if (o.p && o.p.label) out.push(haloText(o.p.label, x + hs.r + 4, y, { size: hs.label.size, halo: T.halo, haloWidth: hs.label.halo, anchor: 'start' }));
  }
  const ls = STYLE.label;
  for (const o of by('label')) {
    if (!o.p || !o.p.text) continue;
    const [x, y] = o.pt;
    out.push(haloText(o.p.text, x, y, { size: ls.sizes[o.p.size] || ls.sizes.M, halo: ls.halo, haloWidth: ls.haloWidth, fill: ls.fill, rotation: o.p.rotation || 0 }));
  }
  return out.join('\n');
}

/* ---------- სათაურის ზოლი ---------- */
function header(info, opts) {
  const num = `№ ${info.number}`;
  // badge: ტექსტის სიგანე ≈ 0.6em/სიმბოლო (№ — 1em); სიმაღლე 72, ველი 28, რადიუსი 24 (radius-lg 8px × 3)
  const numW = 52 * (1 + 0.28 + 0.58 * String(info.number).length);
  const bw = Math.round(numW + 56);
  const bx = W - 24 - bw;
  const locality = opts.locality || 'ზუგდიდი';
  return [
    `<rect x="0" y="0" width="${W}" height="${HEADER}" fill="${T.bar}"/>`,
    `<rect x="0" y="0" width="${HEADER}" height="${HEADER}" fill="${T.tile}"/>`,
    // ბრენდის ფილა — აპის კონტურული გლიფი (რუკა), 24-ბადე × 2.667 = 64 px, ცენტრში
    `<g transform="translate(23 23) scale(2.667)" fill="none" stroke="${T.tileInk}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/></g>`,
    `<text x="146" y="55" ${FONT} font-size="44" font-weight="400" fill="${T.onBar}" dominant-baseline="central">უბნის რუკა</text>`,
    `<text x="${bx - 28}" y="55" ${FONT} font-size="44" font-weight="400" fill="${T.onBarDim}" text-anchor="end" dominant-baseline="central">${esc(locality)}</text>`,
    `<rect x="${bx}" y="19" width="${bw}" height="72" rx="24" fill="${T.badgeBg}"/>`,
    `<text x="${bx + bw / 2}" y="55" ${FONT} font-size="52" font-weight="500" fill="${T.badgeText}" text-anchor="middle" dominant-baseline="central">${esc(num)}</text>`,
  ].join('\n');
}

/* ---------- კომპასი: დიდი ისარი ცენტრისკენ, პატარა N ---------- */
function compass(info) {
  const cx = 145;
  const cy = HEADER + 173;
  const r = 68;
  const north = -info.frame.bearing;
  const nx = (r + 16) * Math.sin((north * Math.PI) / 180);
  const ny = -(r + 16) * Math.cos((north * Math.PI) / 180);
  const tip = -50;
  const base = 40;
  const notch = 22;
  const wing = 32;
  return [
    `<g transform="translate(${cx} ${cy})">`,
    `<circle r="${r}" fill="${T.paper}" stroke="${T.line}" stroke-width="3"/>`,
    `<text x="${f1(nx)}" y="${f1(ny)}" ${FONT} font-size="22" font-weight="700" fill="${T.ink}" text-anchor="middle" dominant-baseline="central">N</text>`,
    `<g transform="rotate(${f1(info.compassAngle || 0)})">`,
    `<path d="M0 ${tip} L${-wing} ${base} L0 ${notch} Z" fill="${T.paper}"/>`,
    `<path d="M0 ${tip} L${wing} ${base} L0 ${notch} Z" fill="${T.ink}"/>`,
    `<path d="M0 ${tip} L${wing} ${base} L0 ${notch} L${-wing} ${base} Z" fill="none" stroke="${T.ink}" stroke-width="3" stroke-linejoin="round"/>`,
    '</g></g>',
  ].join('\n');
}

/* ---------- QR ---------- */
function qr(info) {
  if (!info.qrDark) return '';
  const pad = 8;
  const x0 = W - 83 - QR_BOX;
  const y0 = H - 39 - QR_BOX;
  const n = info.qrModules;
  const cell = (QR_BOX - pad * 2) / n;
  let d = '';
  info.qrDark.forEach((cols, r) => {
    for (const c of cols) d += `M${f1(x0 + pad + c * cell)} ${f1(y0 + pad + r * cell)}h${f1(cell + 0.3)}v${f1(cell + 0.3)}h-${f1(cell + 0.3)}z`;
  });
  return [
    `<rect x="${x0}" y="${y0}" width="${QR_BOX}" height="${QR_BOX}" rx="9" fill="${T.paper}" stroke="${T.line}" stroke-width="3"/>`,
    `<path d="${d}" fill="${T.ink}"/>`,
  ].join('\n');
}

/* ---------- კორპუსის სქემა (მარჯვენა ნახევარი) ---------- */
function building(info) {
  const b = info.building;
  if (!b) return '';
  const floors = Math.max(1, Math.min(40, Number(b.floors) || 12));
  const entrances = Math.max(1, Math.min(6, Number(b.entrances) || 2));
  const entrance = Math.max(1, Math.min(entrances, Number(b.entrance) || 1));
  const from = Math.max(1, Math.min(floors, Number(b.floorFrom) || 1));
  const to = Math.max(from, Math.min(floors, Number(b.floorTo) || floors));
  const x0 = W / 2;
  const bx = x0 + 120;
  const bw = 250;
  const top = 240;
  const bottom = 940;
  const out = [];
  out.push(`<rect x="${x0}" y="${HEADER}" width="${W / 2}" height="${MAP_H}" fill="${T.paper}"/>`);
  out.push(`<path d="M${x0} ${HEADER} V${H}" stroke="${T.divider}" stroke-width="3"/>`);
  // სახურავი, კედელი, ძირი
  out.push(`<path d="M${bx - 22} ${top - 5} H${bx + bw + 22} L${bx + bw + 8} ${top - 68} H${bx - 8} Z" fill="${T.roof}"/>`);
  out.push(`<rect x="${bx}" y="${top}" width="${bw}" height="${bottom - top}" fill="${T.wall}"/>`);
  out.push(`<rect x="${bx - 12}" y="${bottom}" width="${bw + 24}" height="8" fill="${T.roof}"/>`);
  const rowGap = Math.min(51, (bottom - 95 - (top + 40)) / Math.max(1, floors - 1));
  const winW = Math.min(40, (bw - 40) / entrances - 24);
  const winH = 28;
  const colGap = (bw - 40) / entrances;
  for (let fl = 1; fl <= floors; fl++) {
    const cy = bottom - 95 - (fl - 1) * rowGap;
    out.push(`<text x="${bx - 22}" y="${f1(cy)}" ${FONT} font-size="${floors > 16 ? 26 : 38}" font-weight="400" fill="${T.bar}" text-anchor="end" dominant-baseline="central">${fl}</text>`);
    for (let en = 1; en <= entrances; en++) {
      const cx = bx + 20 + colGap * (en - 0.5);
      const on = en === entrance && fl >= from && fl <= to;
      out.push(`<rect x="${f1(cx - winW / 2)}" y="${f1(cy - winH / 2)}" width="${winW}" height="${winH}" fill="${on ? T.red : T.winOff}"/>`);
    }
  }
  for (let en = 1; en <= entrances; en++) {
    const cx = bx + 20 + colGap * (en - 0.5);
    out.push(`<rect x="${cx - 15}" y="${bottom - 62}" width="30" height="62" fill="${en === entrance ? T.red : T.doorOff}"/>`);
  }
  // ტექსტი მარჯვნივ: პრეფიქსი, ნომრის ყუთი, სადარბაზო, სართულები
  const tx = x0 + 505;
  const num = String(b.number || '');
  const ordinal = (n) => (Number(n) === 1 ? '1-ლი' : `${n}-ე`);
  out.push(`<text x="${tx}" y="275" ${FONT} font-size="32" font-weight="400" fill="${T.subdued}">კორპუსი</text>`);
  out.push(`<rect x="${tx}" y="315" width="215" height="215" rx="9" fill="${T.box}" stroke="${T.line}" stroke-width="3"/>`);
  out.push(`<text x="${tx + 107.5}" y="${315 + 108}" ${FONT} font-size="${num.length > 2 ? 90 : 140}" font-weight="500" fill="${T.ink}" text-anchor="middle" dominant-baseline="central">${esc(num)}</text>`);
  out.push(`<text x="${tx}" y="600" ${FONT} font-size="40" font-weight="500" fill="${T.ink}">${ordinal(entrance)} სადარბაზო</text>`);
  out.push(`<text x="${tx}" y="660" ${FONT} font-size="34" font-weight="400" fill="${T.subdued}">${from === to ? `${from}-ე სართული` : `${from}–${to} სართული`}</text>`);
  return out.join('\n');
}

/** ერთი ბარათი <symbol>-ად: id — უნიკალური პრეფიქსი, image — ფონის ფაილი. */
function cardSymbol(info, opts) {
  const o = opts || {};
  const id = o.id || `pc-${info.number}`;
  const half = !!info.building;
  const mapW = half ? W / 2 : W;
  const credits = o.credits || '© OpenStreetMap contributors';
  return [
    `<symbol id="${id}" viewBox="0 0 ${W} ${H}"><defs><clipPath id="${id}-clip"><rect x="0" y="${HEADER}" width="${mapW}" height="${MAP_H}"/></clipPath></defs>`,
    `<rect width="${W}" height="${H}" fill="${T.paper}"/>`,
    `<g clip-path="url(#${id}-clip)">`,
    `<image href="${o.image}" x="0" y="${HEADER}" width="${mapW}" height="${MAP_H}" preserveAspectRatio="none"/>`,
    `<g transform="translate(0 ${HEADER})">`,
    overlays(info),
    '</g></g>',
    half ? building(info) : '',
    header(info, o),
    compass(info),
    qr(info),
    haloText(credits, 12, H - 12, { size: 16, weight: 400, fill: T.inkSoft, halo: 'rgba(255,255,255,.9)', haloWidth: 4, anchor: 'start', baseline: 'alphabetic' }),
    `<rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" fill="none" stroke="${T.frame}" stroke-width="3"/>`,
    '</symbol>',
  ].join('\n');
}

/* ---------- ნახაზების ინსტრუმენტები: თითო სახეობა სქემატურ რუკაზე (400×250 ბარათის პიქსელი) ----------
   იგივე overlays()-ით იხატება, რაც ბარათი — ნიმუში სტილს ვერ ასცდება. ფონი სქემატურია და ტოკენებზე დგას
   (მიწა gray-50, კვარტალი gray-100, შენობა gray-200 / gray-300, ქუჩა gray-0 gray-300 კიდით); ნამდვილ ბარათზე OSM-ია. */
const TILE = { W: 400, H: 250 };
const MAP = { land: '#f8f8f7', block: '#f0f0ef', bld: '#d5d4d2', bldEdge: '#bab7b5', street: '#ffffff', streetEdge: '#bab7b5' };

function tileBackground() {
  const bld = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${MAP.bld}" stroke="${MAP.bldEdge}" stroke-width="1"/>`;
  const street = (d) => `<path d="${d}" stroke="${MAP.streetEdge}" stroke-width="28"/><path d="${d}" stroke="${MAP.street}" stroke-width="24"/>`;
  return [
    `<rect width="${TILE.W}" height="${TILE.H}" fill="${MAP.land}"/>`,
    `<rect x="0" y="0" width="330" height="205" fill="${MAP.block}"/>`,
    bld(30, 25, 55, 40), bld(105, 30, 45, 35), bld(175, 22, 60, 45), bld(255, 30, 50, 40),
    bld(35, 95, 50, 45), bld(110, 100, 55, 40), bld(190, 95, 45, 50), bld(260, 105, 50, 40),
    bld(40, 160, 60, 35), bld(120, 165, 45, 30), bld(195, 160, 55, 35),
    street(`M0 225 H${TILE.W}`),
    street(`M350 0 V${TILE.H}`),
  ].join('\n');
}

/** ინსტრუმენტების ნიმუშები: { key, overlays | boundary } → <symbol id="pc-tool-<key>">. */
const TOOL_SAMPLES = [
  { key: 'boundary', boundary: 'M18 12 L318 14 L312 196 L24 190 Z' },
  { key: 'house', overlays: [{ kind: 'house', p: { label: '12' }, pt: [122, 120] }, { kind: 'house', p: { label: '14' }, pt: [212, 120] }, { kind: 'house', p: {}, pt: [300, 125] }] },
  { key: 'building', overlays: [{ kind: 'building', path: 'M108 96 L167 100 L166 142 L110 140 Z' }] },
  { key: 'area', overlays: [{ kind: 'area', path: 'M20 85 L318 88 L320 200 L24 195 Z' }] },
  { key: 'road', overlays: [{ kind: 'road', pts: [[20, 205], [150, 150], [260, 160], [340, 80]] }] },
  { key: 'path', overlays: [{ kind: 'path', pts: [[20, 60], [130, 150], [250, 130], [340, 190]] }] },
  { key: 'river', overlays: [{ kind: 'river', pts: [[0, 150], [90, 120], [200, 170], [300, 130], [400, 145]] }] },
  {
    key: 'label',
    overlays: [
      { kind: 'label', p: { text: 'წარწერა S', size: 'S' }, pt: [110, 60] },
      { kind: 'label', p: { text: 'წარწერა M', size: 'M' }, pt: [175, 128] },
      { kind: 'label', p: { text: 'წარწერა L', size: 'L', rotation: -12 }, pt: [205, 188] },
    ],
  },
  { key: 'arrow', overlays: [{ kind: 'arrow', pts: [[40, 200], [170, 130], [300, 95]] }, { kind: 'arrow', pts: [[250, 205], [305, 160]] }] },
];

function toolSymbols() {
  return TOOL_SAMPLES.map((s) => {
    const info = { overlays: s.overlays || [], boundary: s.boundary || '' };
    return [`<symbol id="pc-tool-${s.key}" viewBox="0 0 ${TILE.W} ${TILE.H}">`, tileBackground(), overlays(info), '</symbol>'].join('\n');
  }).join('\n');
}

/** ბრენდ-ბუქის ნიმუშები: №21 (სრული რუკა), №101 (კორპუსი) და ინსტრუმენტების სახეობები. */
function symbols(projectDir) {
  const sample = JSON.parse(fs.readFileSync(path.join(projectDir, 'card-sample.json'), 'utf8'));
  return [
    cardSymbol(sample['21'], { id: 'pc-21', image: 'card-sample-21.jpg' }),
    cardSymbol(sample['101'], { id: 'pc-101', image: 'card-sample-101.jpg' }),
    toolSymbols(),
  ].join('\n');
}

module.exports = { symbols, cardSymbol, toolSymbols, TOOL_SAMPLES, T, STYLE, W, H, HEADER };

if (require.main === module) {
  const out = symbols(path.join(__dirname, '..', 'project'));
  process.stdout.write(out);
}
