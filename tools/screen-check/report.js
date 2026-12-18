'use strict';

/** screen-check-ის ანგარიში: ერთი HTML ფაილი (სურათები shots/-შია), ბრაუზერში იხსნება ინტერნეტის გარეშე. */
const fs = require('fs');
const path = require('path');

function writeReport(dir, meta, results) {
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ meta, results }, null, 1));
  const data = JSON.stringify({ meta, results }).replace(/</g, '\\u003c');
  const html = `<!doctype html>
<html lang="ka">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ეკრანების შემოწმება — უბნების მენეჯერი</title>
<style>
:root { color-scheme: light dark; --bg: #f6f6f5; --fg: #1d1c1b; --muted: #6b6866; --card: #fff; --line: #dddbd8; --err: #d4351c; --warn: #e08a00; --ok: #2e7d32; --info: #3b6fb6; }
@media (prefers-color-scheme: dark) { :root { --bg: #111; --fg: #eee; --muted: #a29d9a; --card: #1c1b1b; --line: #333; } }
* { box-sizing: border-box; }
body { margin: 0; font: 14px/1.45 "Noto Sans Georgian", "Noto Sans", system-ui, sans-serif; background: var(--bg); color: var(--fg); }
header { position: sticky; top: 0; z-index: 5; background: var(--card); border-bottom: 1px solid var(--line); padding: 10px 16px; display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center; }
header h1 { font-size: 16px; margin: 0; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { border: 1px solid var(--line); border-radius: 999px; padding: 3px 10px; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: 13px; }
.chip.on { background: var(--fg); color: var(--bg); border-color: var(--fg); }
.sum b { font-variant-numeric: tabular-nums; }
.c-err { color: var(--err); } .c-warn { color: var(--warn); } .c-ok { color: var(--ok); } .c-info { color: var(--info); }
main { padding: 16px; }
table.matrix { border-collapse: collapse; background: var(--card); margin-bottom: 24px; font-size: 13px; }
.matrix th, .matrix td { border: 1px solid var(--line); padding: 4px 6px; text-align: center; white-space: nowrap; }
.matrix th:first-child, .matrix td:first-child { text-align: left; position: sticky; left: 0; background: var(--card); }
.matrix td.cell { cursor: pointer; font-variant-numeric: tabular-nums; min-width: 54px; }
.matrix td.e { background: color-mix(in srgb, var(--err) 22%, transparent); }
.matrix td.w { background: color-mix(in srgb, var(--warn) 18%, transparent); }
.matrix td.ok { color: var(--ok); }
.scroll { overflow-x: auto; }
section.screen { margin: 28px 0; }
section.screen h2 { font-size: 15px; margin: 0 0 8px; }
.strip { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 8px; align-items: flex-start; }
.thumb { flex: none; background: var(--card); border: 2px solid var(--line); border-radius: 8px; padding: 6px; cursor: zoom-in; }
.thumb.e { border-color: var(--err); } .thumb.w { border-color: var(--warn); }
.thumb .cap { font-size: 12px; color: var(--muted); display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.thumb .frame { position: relative; overflow: hidden; height: 300px; }
.thumb img { display: block; height: auto; transform-origin: 0 0; }
.box { position: absolute; border: 2px solid var(--err); background: color-mix(in srgb, var(--err) 12%, transparent); pointer-events: none; }
.box.warn { border-color: var(--warn); background: color-mix(in srgb, var(--warn) 10%, transparent); }
.box.info { border-color: var(--info); background: none; border-style: dashed; }
.box.hl { outline: 3px solid #00a2ff; outline-offset: 2px; z-index: 2; }
#lb { position: fixed; inset: 0; z-index: 10; background: rgba(0,0,0,.75); display: none; }
#lb.open { display: flex; }
#lb .pic { flex: 1; overflow: auto; padding: 16px; }
#lb .pic .frame { position: relative; margin: 0 auto; background: #fff; }
#lb .side { width: min(440px, 45vw); background: var(--card); overflow: auto; padding: 14px; }
#lb .side h3 { margin: 0 0 4px; font-size: 15px; }
#lb .side .muted { color: var(--muted); font-size: 12px; }
#lb ol { padding-left: 20px; }
#lb li { margin: 6px 0; cursor: default; }
#lb li code { font-size: 11px; color: var(--muted); word-break: break-all; }
#lb .close { float: right; }
.empty { color: var(--muted); }
@media (max-width: 700px) { #lb { flex-direction: column; } #lb .side { width: auto; max-height: 45vh; } }
</style>
</head>
<body>
<header>
  <h1>ეკრანების შემოწმება</h1>
  <span class="sum" id="sum"></span>
  <span class="chips" id="fLang"></span>
  <span class="chips" id="fTheme"></span>
  <span class="chips" id="fSev"></span>
</header>
<main>
  <p class="empty" id="metaLine"></p>
  <div class="scroll"><table class="matrix" id="matrix"></table></div>
  <div id="screens"></div>
</main>
<div id="lb"><div class="pic"><div class="frame" id="lbFrame"></div></div><div class="side" id="lbSide"></div></div>
<script>
const { meta, results } = ${data};
const SEV = { error: 'შეცდომა', warn: 'გაფრთხილება', info: 'ინფო' };
const st = { lang: meta.langs[0], theme: meta.themes[0], sev: 'warn' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const shown = (i) => i.sev === 'error' || (st.sev !== 'error' && i.sev === 'warn') || st.sev === 'info';
const pick = (scr, dev) => results.find((r) => r.screen === scr && r.device === dev && r.lang === st.lang && r.theme === st.theme);
const cnt = (r, sev) => (r ? r.issues.filter((i) => i.sev === sev).length : 0);

function chips(el, items, key) {
  el.innerHTML = items.map(([v, l]) => '<button class="chip' + (st[key] === v ? ' on' : '') + '" data-v="' + v + '">' + esc(l) + '</button>').join('');
  el.onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; st[key] = b.dataset.v; render(); };
}

function boxes(r, scale) {
  return r.issues.filter((i) => i.box && shown(i)).map((i, n) =>
    '<div class="box ' + i.sev + '" data-n="' + r.issues.indexOf(i) + '" style="left:' + i.box.x * scale + 'px;top:' + i.box.y * scale + 'px;width:' + i.box.w * scale + 'px;height:' + i.box.h * scale + 'px"></div>').join('');
}

function render() {
  chips(document.getElementById('fLang'), meta.langs.map((l) => [l, { ka: 'ქართ.', ru: 'Рус.', en: 'Eng.' }[l] || l]), 'lang');
  chips(document.getElementById('fTheme'), meta.themes.map((t) => [t, t === 'dark' ? 'მუქი' : 'ნათელი']), 'theme');
  chips(document.getElementById('fSev'), [['error', 'მხოლოდ შეცდომები'], ['warn', '+ გაფრთხილებები'], ['info', 'ყველაფერი']], 'sev');
  const all = (sev) => results.reduce((n, r) => n + cnt(r, sev), 0);
  document.getElementById('sum').innerHTML = '<b class="c-err">' + all('error') + '</b> შეცდომა · <b class="c-warn">' + all('warn') + '</b> გაფრთხ. · <b class="c-info">' + all('info') + '</b> ინფო (ყველა ენა/თემა)';
  document.getElementById('metaLine').textContent = 'ვერსია ' + meta.version + ' · ' + new Date(meta.createdAt).toLocaleString() + ' · ' + results.length + ' სურათი · ' + meta.seconds + ' წმ. ცხრილის უჯრა: შეცდომა / გაფრთხილება. დააჭირეთ — სურათი გაიხსნება.';

  const m = document.getElementById('matrix');
  m.innerHTML = '<tr><th>ეკრანი</th>' + meta.devices.map((d) => '<th title="' + esc(d.label) + '">' + d.width + '×' + d.height + '<br><small>' + esc(d.id) + '</small></th>').join('') + '</tr>' +
    meta.screens.map((s) => '<tr><td><a href="#s-' + s.id + '">' + esc(s.label) + '</a></td>' + meta.devices.map((d) => {
      const r = pick(s.id, d.id);
      if (!r) return '<td>—</td>';
      const e = cnt(r, 'error'), w = cnt(r, 'warn');
      return '<td class="cell ' + (e ? 'e' : w && st.sev !== 'error' ? 'w' : 'ok') + '" data-s="' + s.id + '" data-d="' + d.id + '">' + (e || w ? e + ' / ' + w : '✓') + '</td>';
    }).join('') + '</tr>').join('');
  m.onclick = (ev) => { const c = ev.target.closest('td.cell'); if (c) open(pick(c.dataset.s, c.dataset.d)); };

  document.getElementById('screens').innerHTML = meta.screens.map((s) => {
    const items = meta.devices.map((d) => {
      const r = pick(s.id, d.id);
      if (!r) return '';
      const e = cnt(r, 'error'), w = cnt(r, 'warn');
      const sc = Math.min(300 / Math.min(r.h || d.height, d.height * 1.6), 1);
      const fh = Math.min(300, Math.round((r.h || 1) * sc));
      return '<div class="thumb ' + (e ? 'e' : w && st.sev !== 'error' ? 'w' : '') + '" data-s="' + s.id + '" data-d="' + d.id + '" style="width:' + Math.round(d.width * sc + 16) + 'px">' +
        '<div class="cap"><span>' + d.width + '×' + d.height + '</span><span>' + (e ? '<b class="c-err">' + e + '</b>' : '') + (w ? ' <b class="c-warn">' + w + '</b>' : '') + (!e && !w ? '<span class="c-ok">✓</span>' : '') + '</span></div>' +
        (r.img ? '<div class="frame" style="height:' + fh + 'px"><img loading="lazy" src="' + r.img + '" style="width:' + d.width * sc + 'px">' + boxes(r, sc) + '</div>' : '<div class="c-err">' + esc(r.issues[0] && r.issues[0].msg) + '</div>') + '</div>';
    }).join('');
    return '<section class="screen" id="s-' + s.id + '"><h2>' + esc(s.label) + ' <small class="empty">(' + s.id + ')</small></h2><div class="strip">' + items + '</div></section>';
  }).join('');
}

document.getElementById('screens').onclick = (ev) => { const t = ev.target.closest('.thumb'); if (t) open(pick(t.dataset.s, t.dataset.d)); };

function open(r) {
  if (!r) return;
  const d = meta.devices.find((x) => x.id === r.device);
  const s = meta.screens.find((x) => x.id === r.screen);
  const lb = document.getElementById('lb');
  const fr = document.getElementById('lbFrame');
  fr.style.width = r.w + 'px';
  fr.style.height = r.h + 'px';
  fr.innerHTML = r.img ? '<img src="' + r.img + '" style="width:' + r.w + 'px;display:block">' + boxes(r, 1) : '';
  const list = r.issues.filter(shown);
  document.getElementById('lbSide').innerHTML = '<button class="chip close" id="lbClose">✕ დახურვა</button><h3>' + esc(s ? s.label : r.screen) + '</h3>' +
    '<div class="muted">' + esc(d ? d.label : r.device) + ' · ' + r.w + '×' + (d ? d.height : '') + ' · ' + r.lang + ' · ' + (r.theme === 'dark' ? 'მუქი' : 'ნათელი') + '</div>' +
    (list.length ? '<ol>' + list.map((i) => '<li data-n="' + r.issues.indexOf(i) + '"><b class="' + (i.sev === 'error' ? 'c-err' : i.sev === 'warn' ? 'c-warn' : 'c-info') + '">' + SEV[i.sev] + '</b> ' + esc(i.msg) +
      (i.text ? '<br>„' + esc(i.text) + '“' : '') + (i.where ? '<br><code>' + esc(i.where) + '</code>' : '') + (i.below ? '<br><span class="muted">სურათის ქვემოთაა</span>' : '') + '</li>').join('') + '</ol>' : '<p class="c-ok">ხარვეზი არ მოიძებნა ✓</p>');
  lb.classList.add('open');
  document.getElementById('lbClose').onclick = () => lb.classList.remove('open');
  document.getElementById('lbSide').onmouseover = (ev) => {
    const li = ev.target.closest('li[data-n]');
    fr.querySelectorAll('.box').forEach((b) => b.classList.toggle('hl', !!li && b.dataset.n === li.dataset.n));
    if (li) { const b = fr.querySelector('.box[data-n="' + li.dataset.n + '"]'); if (b) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  };
}
document.getElementById('lb').onclick = (e) => { if (e.target.id === 'lb') e.currentTarget.classList.remove('open'); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.getElementById('lb').classList.remove('open'); });
render();
</script>
</body>
</html>
`;
  const file = path.join(dir, 'report.html');
  fs.writeFileSync(file, html);
  return file;
}

module.exports = { writeReport };
