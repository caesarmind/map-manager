/* =========================================================
   სტატისტიკა — გვერდი: მთავარი მაჩვენებლები (ბოლო M თვე წინა M თვის გვერდით), გრაფიკები,
   რუკა უბნების „სიახლით“, სიები და „ზედამხედველისთვის“ ამობეჭდვა.
   გამოთვლები — stats-calc.js (UbnebiStats.compute), HTML — views/stats.js (Views.stats). app/*.js-ის გლობალურებს იყენებს.
   ========================================================= */
'use strict';

let statsMonths = 6; // 3 | 6 | 12 | 'visit'
const STATS_VISIT_KEY = 'ubnebi.statsVisit'; // ბოლო მონახულების დღე — მხოლოდ ამ მოწყობილობაზე
let statsMap = null;

/* ---------------- რუკა ---------------- */
const BUCKET_COLOR_VAR = { b4: '--fresh-1', b6: '--fresh-2', b12: '--fresh-3', old: '--fresh-4', never: '--fresh-never' };
function drawStatsMap(s) {
  const el = $('#statsMap');
  if (statsMap) {
    statsMap.remove();
    statsMap = null;
  }
  const withGeo = s.territories.filter((t) => t.geometry);
  if (!el || !withGeo.length || !window.L) {
    if (el) el.closest('.stats-card').hidden = true;
    return;
  }
  statsMap = L.map(el, { zoomControl: true, attributionControl: false, scrollWheelZoom: false });
  MapKit.attachBasemaps(statsMap, { storage: 'stats' });
  const css = getComputedStyle(el);
  const group = L.featureGroup().addTo(statsMap);
  for (const t of withGeo) {
    const color = css.getPropertyValue(BUCKET_COLOR_VAR[t.bucket]).trim() || '#888';
    const layer = L.geoJSON(t.geometry, {
      style: { color: '#fff', weight: 1.5, fillColor: color, fillOpacity: t.bucket === 'never' ? 0.55 : 0.75, dashArray: t.bucket === 'never' ? '4 3' : null },
    });
    layer.bindTooltip(Views.stats.mapTip(t), { sticky: true });
    layer.on('click', () => {
      const a = document.createElement('a');
      a.dataset.action = 'terr-show';
      a.dataset.id = t.id;
      dispatchAction(a);
    });
    group.addLayer(layer);
  }
  statsMap.fitBounds(group.getBounds(), { padding: [12, 12] });
}

/* ---------------- tooltip ---------------- */
function bindTips(root) {
  const tip = $('#vizTip', root);
  root.addEventListener('pointermove', (e) => {
    const g = e.target.closest('[data-tip]');
    if (!g) {
      tip.hidden = true;
      $$('.hit.on', root).forEach((x) => x.classList.remove('on'));
      return;
    }
    $$('.hit.on', root).forEach((x) => x !== g && x.classList.remove('on'));
    g.classList.add('on');
    tip.textContent = g.dataset.tip;
    tip.hidden = false;
    const r = root.getBoundingClientRect();
    const x = Math.min(e.clientX - r.left + 14, r.width - tip.offsetWidth - 8);
    tip.style.left = `${Math.max(4, x)}px`;
    tip.style.top = `${e.clientY - r.top + 16}px`;
  });
  root.addEventListener('pointerleave', () => (tip.hidden = true));
}

/* ---------------- ხედი ---------------- */
function renderStats() {
  const root = $('#view-stats');
  const today = state.today || Ubnebi.dates.localDate();
  const saved = localStorage.getItem(STATS_VISIT_KEY) || '';
  const visit = Ubnebi.dates.validDate(saved) && saved < today ? saved : '';
  if (statsMonths === 'visit' && !visit) statsMonths = 6;
  const from = statsMonths === 'visit' ? visit : null;
  const span = from ? Math.ceil(Ubnebi.dates.daysBetween(from, today) / 30.44) : statsMonths;
  const s = UbnebiStats.compute(state, { today, from, months: from ? undefined : statsMonths, normMonths: state.settings.defaultMonths, seriesMonths: Math.min(24, Math.max(12, 2 * span)) });
  root.innerHTML = Views.stats.page({ s, months: statsMonths, visit, today, congName: state.settings.congregationName, viewer: isViewer(), phone: matchMedia('(max-width: 640px)').matches });

  $$('[data-months]', root).forEach((b) =>
    b.addEventListener('click', () => {
      statsMonths = b.dataset.months === 'visit' ? 'visit' : Number(b.dataset.months);
      renderStats();
    })
  );
  $('#statsVisit', root).addEventListener('change', (e) => {
    const v = e.target.value;
    if (v && (!Ubnebi.dates.validDate(v) || v < '2000' || v >= today)) return; // წლის აკრეფა ჯერ არ დასრულებულა
    localStorage.setItem(STATS_VISIT_KEY, v);
    statsMonths = v ? 'visit' : 6;
    renderStats();
  });
  $('#statsPrint', root).addEventListener('click', () => {
    $$('.stats-fold', root).forEach((d) => (d.open = true)); // დაკეცილი ქაღალდზე არ გამოჩნდება
    window.print();
  });
  bindTips($('.stats-root', root));
  drawStatsMap(s);
}
