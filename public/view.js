'use strict';
/* დროებითი ბმულის სანახავი გვერდი (view.html): შესვლის გარეშე, მხოლოდ ნახვა.
   ბმულის # ნაწილი: საცავი, ფაილის id, გასაღები, ვადა (share-core.js). გაშიფვრა ბრაუზერშია. */
(function () {
  const S = window.UbnebiShare;
  const { domain } = window.Ubnebi;
  const root = document.getElementById('viewRoot');
  const STATUS_LABEL = {
    available: _t('გასაცემი'),
    assigned: _t('გაცემული'),
    dueSoon: _t('ვადა ახლოვდება'),
    overdue: _t('ვადაგადაცილებული'),
  };
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888';

  const message = (title, text) => {
    root.innerHTML = `<div class="view-msg"><h1>${esc(title)}</h1><p>${esc(text || '')}</p></div>`;
  };

  async function fetchBytes(link) {
    if (link.store === 'd') {
      const cfg = window.UBNEBI_GOOGLE || {};
      const u = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(link.id)}`);
      u.searchParams.set('alt', 'media');
      if (cfg.apiKey) u.searchParams.set('key', cfg.apiKey);
      const res = await fetch(u, { cache: 'no-store', credentials: 'omit' });
      if (res.status === 404 || res.status === 403) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    }
    const res = await fetch(`api/share?id=${encodeURIComponent(link.id)}`, { cache: 'no-store' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return S.fromB64url((await res.json()).data);
  }

  function render(payload) {
    const data = domain.normalize(payload.data);
    const snap = domain.snapshot(data);
    const ts = snap.territories;
    const byT = new Map();
    for (const a of snap.assignments) {
      if (!byT.has(a.territoryId)) byT.set(a.territoryId, []);
      byT.get(a.territoryId).push(a);
    }
    for (const list of byT.values()) list.sort((a, b) => String(b.assignedAt).localeCompare(String(a.assignedAt)));
    const counts = {};
    for (const t of ts) counts[t.status] = (counts[t.status] || 0) + 1;
    let filter = '';

    const name = data.settings.congregationName || _t('კრება');
    document.title = `${name} — ${_t('სანახავად')}`;
    root.innerHTML = `
      <header class="view-head">
        <h1>${esc(name)}</h1>
        <p class="view-meta">${_t('მხოლოდ სანახავად · ასლი {date} · ბმული მოქმედებს {until}-მდე', {
          date: esc(fmtDate(Ubnebi.dates.localDate(new Date(payload.createdAt)))),
          until: esc(fmtDate(Ubnebi.dates.localDate(new Date(payload.expiresAt)))),
        })}</p>
      </header>
      <div class="view-counts">
        <button class="status-pill" data-f="" aria-pressed="true">${_t('ყველა')}: ${ts.length}</button>
        ${Object.keys(STATUS_LABEL)
          .map((k) => `<button class="status-pill ${k}" data-f="${k}" aria-pressed="false">${STATUS_LABEL[k]}: ${counts[k] || 0}</button>`)
          .join('')}
      </div>
      <div id="viewMap"></div>
      <div class="view-table-wrap"><table class="table view-table">
        <thead><tr><th>№</th><th>${_t('სახელი')}</th><th>${_t('სტატუსი')}</th><th>${_t('ვისთანაა')}</th><th>${_t('გაცემის თარიღი')}</th><th>${_t('ვადა')}</th><th>${_t('ბოლოს დაბრუნდა')}</th></tr></thead>
        <tbody id="viewRows"></tbody>
      </table></div>
      <p class="view-foot">${_t('ეს გვერდი ავტომატურად შეიქმნა „კრების მენეჯერში“. მონაცემები დაშიფრულია; გასაღები მხოლოდ ამ ბმულშია.')}</p>`;

    // რუკა
    const map = L.map('viewMap', { maxZoom: MapKit.MAX_ZOOM });
    MapKit.attachBasemaps(map, { storage: 'view' });
    const group = L.featureGroup().addTo(map);
    for (const c of Array.isArray(data.congregation) ? data.congregation : []) {
      if (c && c.geometry) L.geoJSON(c.geometry, { style: { color: cssVar('--cong'), weight: 2, fill: false, dashArray: '6 4' }, interactive: false }).addTo(map);
    }
    const layers = new Map();
    for (const t of ts) {
      if (!t.geometry) continue;
      const color = cssVar(`--st-${t.status}`);
      const layer = L.geoJSON(t.geometry, { style: { color, weight: 2, fillColor: color, fillOpacity: 0.3 } });
      layer.bindTooltip(`${esc(t.number)}${t.name ? ` — ${esc(t.name)}` : ''}`, { sticky: true });
      layer.on('click', () => openRow(t.id, true));
      layer.addTo(group);
      layers.set(t.id, layer);
    }
    if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [20, 20] });
    else map.setView([42.5088, 41.8709], 13);

    const rows = document.getElementById('viewRows');
    const holder = (t) => (t.current ? esc(t.current.memberName) : '—');
    function drawRows() {
      rows.innerHTML = ts
        .filter((t) => !filter || t.status === filter)
        .map(
          (t) => `<tr class="t-row" data-id="${esc(t.id)}">
            <td><b>${esc(t.number)}</b></td><td>${esc(t.name || '')}</td>
            <td><span class="status-pill ${t.status}">${STATUS_LABEL[t.status]}</span></td>
            <td${t.current ? '' : ' class="none"'} data-l="${_t('ვისთანაა')}">${holder(t)}</td>
            <td${t.current ? '' : ' class="none"'} data-l="${_t('გაცემის თარიღი')}">${t.current ? esc(fmtDate(t.current.assignedAt)) : '—'}</td>
            <td${t.current ? '' : ' class="none"'} data-l="${_t('ვადა')}">${t.current ? esc(fmtDate(t.current.dueAt)) : '—'}</td>
            <td${t.lastReturnedAt ? '' : ' class="none"'} data-l="${_t('ბოლოს დაბრუნდა')}">${t.lastReturnedAt ? `${esc(fmtDate(t.lastReturnedAt))} · ${esc(t.lastMemberName || '')}` : '—'}</td>
          </tr>`
        )
        .join('');
    }
    function openRow(id, scroll) {
      const tr = rows.querySelector(`tr.t-row[data-id="${CSS.escape(id)}"]`);
      if (!tr) return;
      const next = tr.nextElementSibling;
      if (next && next.classList.contains('hist')) {
        next.remove();
        return;
      }
      const hist = byT.get(id) || [];
      const li = hist.length
        ? hist.map((a) => `<li>${esc(a.memberName)}: ${esc(fmtDate(a.assignedAt))} → ${a.returnedAt ? esc(fmtDate(a.returnedAt)) : _t('ჯერ არ დაბრუნებულა')}</li>`).join('')
        : `<li>${_t('ისტორია ცარიელია')}</li>`;
      tr.insertAdjacentHTML('afterend', `<tr class="hist"><td></td><td colspan="6"><ul>${li}</ul></td></tr>`);
      const layer = layers.get(id);
      if (layer) map.fitBounds(layer.getBounds(), { maxZoom: 17 });
      if (scroll) tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    rows.addEventListener('click', (e) => {
      const tr = e.target.closest('tr.t-row');
      if (tr) openRow(tr.dataset.id, false);
    });
    root.querySelector('.view-counts').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-f]');
      if (!b) return;
      filter = b.dataset.f;
      root.querySelectorAll('.view-counts button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      drawRows();
    });
    drawRows();
  }

  async function main() {
    const link = S.parseHash(location.hash);
    if (!link) return message(_t('ბმული არასრულია'), _t('გახსენით ბმული ზუსტად ისე, როგორც მიიღეთ — ბოლომდე.'));
    if (S.expired(link.expiresAt)) return message(_t('ბმულის ვადა გავიდა'), _t('სთხოვეთ კრების პასუხისმგებელს ახალი ბმული.'));
    let bytes;
    try {
      bytes = await fetchBytes(link);
    } catch (e) {
      return message(_t('ვერ ჩაიტვირთა'), _t('შეამოწმეთ ინტერნეტი და სცადეთ თავიდან.'));
    }
    if (!bytes) return message(_t('ბმული აღარ მოქმედებს'), _t('ვადა გავიდა ან კრების პასუხისმგებელმა ბმული გააუქმა.'));
    let payload;
    try {
      payload = await S.decrypt(bytes, link.key);
    } catch (e) {
      return message(_t('ბმული დაზიანებულია'), _t('გახსენით ბმული ზუსტად ისე, როგორც მიიღეთ — ბოლომდე.'));
    }
    if (!payload || S.expired(payload.expiresAt)) return message(_t('ბმულის ვადა გავიდა'), _t('სთხოვეთ კრების პასუხისმგებელს ახალი ბმული.'));
    render(payload);
    // ვადის გასვლისას გვერდი ღია რომ დარჩეს — მაინც დაიხუროს
    const left = Date.parse(payload.expiresAt) - Date.now();
    if (left < 2147483647) setTimeout(() => message(_t('ბმულის ვადა გავიდა'), _t('სთხოვეთ კრების პასუხისმგებელს ახალი ბმული.')), left);
  }

  window.addEventListener('hashchange', () => location.reload());
  main();
})();
