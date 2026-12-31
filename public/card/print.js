'use strict';

/* =========================================================
   ბარათების ბეჭდვა (print.html): არჩეული უბნების ბარათები A4-ზე ორ-ორად, ბრაუზერის
   „ბეჭდვა → PDF“; პაკეტური გენერაცია (ბარათი ყველა საზღვრიან უბანს) და სურათებად შენახვა.
   ბარათი მოდელიდან იხატება (card/render.js) — იგივე კოდი, რაც რედაქტორში.
   ========================================================= */
(function () {
  const SERVER_MODE = window.UBNEBI_MODE === 'server';
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  async function api(method, url, body, isForm = false) {
    if (!SERVER_MODE) return LocalStore.request(method, url, body);
    const opts = { method, headers: {} };
    if (body !== undefined) {
      if (isForm) opts.body = body;
      else {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
      }
    }
    const res = await fetch(url, opts);
    let json = null;
    try {
      json = await res.json();
    } catch (e) {
      /* no body */
    }
    if (!res.ok) throw Object.assign(new Error((json && json.error) || _t('შეცდომა ({status})', { status: res.status })), { status: res.status });
    return json;
  }

  let toastTimer = null;
  function toast(msg, type = 'ok') {
    const el = $('#toast');
    el.innerHTML = `${ico(type === 'error' ? 'error' : 'check-circle')}<span></span>`;
    el.lastChild.textContent = msg;
    el.className = `show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = ''), 3500);
  }

  let data = null;
  // territoryId → { blob, blobUrl, scale }. სრული canvas (2×-ზე ~31 მბ) არ ინახება: ბევრ ბარათზე ტელეფონის ჩანართი ვარდებოდა
  let rendered = new Map();
  let busy = false;
  const selected = new Set(); // არჩეული უბნები — სიის გადახატვისას (ძებნა) არ იკარგება

  const terrTitle = (t) => `№${t.number}${t.name ? ' · ' + t.name : ''}`;
  const numCmp = (a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true, sensitivity: 'base' });
  const setState = (text) => ($('#printState').textContent = text);

  // დასაბეჭდად მზადაა: ბარათს ჩარჩო აქვს, ან საზღვარი აქვს — მაშინ ბარათი დახატვისას თავად შეიქმნება
  const printable = (t) => (t.hasCard && t.cardFrame) || !!t.geometry;
  const suffix = (t) => {
    if (!printable(t)) return ` — ${_t('საზღვარი არ აქვს')}`;
    if (t.hasCard && t.cardFrame) return '';
    return t.hasCard ? ` <small>${_t('(ჩარჩო თავად მოერგება)')}</small>` : ` <small>${_t('(ბარათი თავად შეიქმნება)')}</small>`;
  };

  /* ---------- სია ---------- */
  function renderList() {
    const q = $('#terrFilter').value.trim().toLowerCase();
    const list = data.territories
      .filter((t) => !q || `№${t.number} ${t.name || ''}`.toLowerCase().includes(q))
      .sort(numCmp);
    $('#terrList').innerHTML = list
      .map(
        (t) =>
          `<label class="${printable(t) ? '' : 'nocard'}"><input type="checkbox" value="${t.id}" ${printable(t) ? '' : 'disabled'} ${selected.has(t.id) && printable(t) ? 'checked' : ''} title="${printable(t) ? '' : _t('საზღვარი არ აქვს — ჯერ რუკაზე დახაზეთ')}"> ${esc(terrTitle(t))}${suffix(t)}${t.cardLostAt ? ` <small class="lost">${_t('ბარათი დაკარგულია')}</small>` : t.cardPrintAt ? ` <small class="toprint">${_t('დასაბეჭდია')}</small>` : ''}</label>`
      )
      .join('');
    renderMarked();
    const ready = data.territories.filter((t) => t.hasCard && t.cardFrame).length;
    const auto = data.territories.filter((t) => printable(t) && !(t.hasCard && t.cardFrame)).length;
    const none = data.territories.length - ready - auto;
    $('#terrInfo').textContent = `${_t('ბარათი მზადაა: {ready} / {total}', { ready, total: data.territories.length })}${auto ? ` · ${_t('თავად შეიქმნება: {n}', { n: auto })}` : ''}${none ? ` · ${_t('საზღვრის გარეშე: {n}', { n: none })}` : ''}`;
  }

  /* ---------- დასაბეჭდი და დაკარგული ბარათები: ერთად არჩევა და დაბეჭდვის შემდეგ ნიშნის მოხსნა ---------- */
  const marked = (t) => !!(t.cardLostAt || t.cardPrintAt);
  const canMark = () => canDo('territories') || canDo('assign');
  const markedDrawn = () => data.territories.filter((t) => marked(t) && rendered.has(t.id));

  function renderMarked() {
    const n = data.territories.filter((t) => marked(t) && printable(t)).length;
    $('#selMarked').hidden = !n;
    $('#selMarked').textContent = _t('დასაბეჭდი და დაკარგული ({n})', { n });
    // დახატულებს შორის მონიშნულები: დაბეჭდვის შემდეგ ნიშანი ერთი დაჭერით იხსნება
    const done = markedDrawn();
    $('#markedDone').hidden = !done.length || !canMark();
    $('#markedDoneInfo').textContent = _t('დახატულებში {n} უბანი დასაბეჭდად ან დაკარგულად არის მონიშნული. დაბეჭდვის შემდეგ ნიშანი მოხსენით.', { n: done.length });
  }

  function selectMarked(test = marked) {
    selected.clear();
    data.territories.filter((t) => test(t) && printable(t)).forEach((t) => selected.add(t.id));
    renderList();
  }

  async function clearMarks() {
    let n = 0;
    for (const t of markedDrawn()) {
      try {
        if (t.cardLostAt) await api('PUT', `/api/territories/${t.id}/card-lost`, { lost: false });
        if (t.cardPrintAt) await api('PUT', `/api/territories/${t.id}/card-print`, { print: false });
        t.cardLostAt = t.cardPrintAt = null;
        n++;
      } catch (e) {
        toast(`${terrTitle(t)}: ${e.message}`, 'error');
      }
    }
    if (n) toast(_t('ნიშანი მოიხსნა {n} უბანზე', { n }));
    renderList();
  }

  const selectedIds = () => data.territories.filter((t) => printable(t) && selected.has(t.id)).sort(numCmp).map((t) => t.id);

  function setAll(on) {
    document.querySelectorAll('#terrList input:not(:disabled)').forEach((i) => {
      i.checked = on;
      if (on) selected.add(i.value);
      else selected.delete(i.value);
    });
  }

  /* ---------- დახატვა და ფურცლები ---------- */
  /** ახალი მონაცემები: გვერდი ღიაა, ბარათი ან საზღვარი კი ამასობაში სხვა ჩანართში ან მოწყობილობაზე შეიძლება შეცვლილიყო. */
  async function reloadData() {
    data = await api('GET', '/api/data');
    renderList();
  }

  /** უბნის ბარათი; null — მხოლოდ მაშინ, როცა ნამდვილად არ არის (სხვა შეცდომაზე ახალი ბარათი ძველს გადააწერდა). */
  async function loadCard(id) {
    try {
      return JSON.parse(JSON.stringify(await api('GET', `/api/cards/${id}`)));
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }

  async function renderCards() {
    if (busy) return;
    if (!selectedIds().length) return toast(_t('აირჩიეთ მაინც ერთი უბანი'), 'error');
    busy = true;
    try {
      await reloadData();
    } catch (e) {
      busy = false;
      return toast(e.message, 'error');
    }
    const ids = selectedIds();
    $('#btnRender').disabled = true;
    $('#btnPrint').disabled = true;
    const scale = Number($('#scaleSel').value) || 1;
    const stage = $('#sheets');
    for (const r of rendered.values()) URL.revokeObjectURL(r.blobUrl);
    rendered = new Map();
    stage.innerHTML = '';
    let sheet = null;
    let pos = 0;
    let failed = 0;
    let tileGaps = 0; // ბარათები, რომლებზეც რუკის ფილები ვერ ჩაიტვირთა (მაგ. OSM-მა შეზღუდა)
    for (let i = 0; i < ids.length; i++) {
      const t = data.territories.find((x) => x.id === ids[i]);
      setState(_t('იხატება {i}/{n}: {title}', { i: i + 1, n: ids.length, title: terrTitle(t) }));
      try {
        let card = await loadCard(t.id);
        // ბარათი ჯერ არ არის, ან ჩარჩო არ დაუფიქსირებიათ (მაგ. მხოლოდ რენტგენი შეცვალეს) — საზღვარზე მოვარგოთ და შევინახოთ
        if (!card || !card.frame) {
          card = await completeCard(t, card);
          if (!card || !card.frame) throw new Error(_t('საზღვარი არ აქვს — ჯერ რუკაზე დახაზეთ ან რედაქტორში ჩარჩო დააფიქსირეთ'));
        }
        const canvas = await CardRender.render(card, { territory: t, settings: data.settings, scale });
        const blob = await CardRender.toBlob(canvas, 'image/jpeg', 0.92);
        const gaps = (canvas.tileStats && canvas.tileStats.failed) || 0;
        canvas.width = canvas.height = 0; // მეხსიერების გათავისუფლება — სურათი blob-შია
        const blobUrl = URL.createObjectURL(blob);
        rendered.set(t.id, { blob, blobUrl, scale });
        if (gaps) {
          tileGaps++;
          toast(`${terrTitle(t)}: ${_t('{n} ფილა ვერ ჩაიტვირთა', { n: gaps })}`, 'error');
        }
        if (pos === 0) {
          sheet = document.createElement('div');
          sheet.className = 'sheet';
          stage.appendChild(sheet);
        }
        const div = document.createElement('div');
        div.className = `card pos${pos}`;
        div.innerHTML = `<span class="cap">${esc(terrTitle(t))}${gaps ? ` · ${esc(_t('{n} ფილა ვერ ჩაიტვირთა', { n: gaps }))}` : ''}</span><img alt=""><span class="m3"></span>`;
        div.querySelector('img').src = blobUrl;
        sheet.appendChild(div);
        pos = (pos + 1) % 2;
      } catch (e) {
        failed++;
        toast(`${terrTitle(t)}: ${e.message}`, 'error');
      }
    }
    setState(
      `${_t('დახატულია {n} ბარათი', { n: rendered.size })}${failed ? ` ${_t('(ვერ დაიხატა {n})', { n: failed })}` : ''}` +
        (tileGaps ? ` · ${_t('{n} ბარათზე რუკა არასრულია — ცოტა ხანში დახატეთ ხელახლა', { n: tileGaps })}` : '')
    );
    $('#btnRender').disabled = false;
    $('#btnPrint').disabled = !rendered.size;
    busy = false;
    renderMarked();
  }

  /* ---------- პაკეტური გენერაცია ---------- */

  /** ბარათის შევსება იმით, რაც აკლია: ჩარჩო საზღვარზე მორგებით, QR შუაში, კორპუსი სახელიდან; ინახავს. */
  /** უფლება ამ მოწყობილობაზე (სერვერულ რეჟიმში როლები არ არის). */
  const canDo = (cap) => SERVER_MODE || !window.LocalStore || LocalStore.can(cap);

  async function completeCard(t, existing) {
    if (!t.geometry) return existing;
    const card = { ...CardModel.defaults(data.settings), ...(existing || {}) };
    if (!card.building) card.building = CardModel.buildingFromName(t.name);
    if (!card.frame) card.frame = CardModel.fit(t.geometry, { mapW: CardModel.layout(card).mapW });
    if (!card.qr) {
      const p = CardModel.innerPoint(t.geometry);
      if (p) card.qr = { lat: p.lat, lng: p.lng, mode: 'gmaps' };
    }
    if (!canDo('cards')) return card; // შენახვის უფლება არ აქვს — ბარათი მხოლოდ დასახატად, მეხსიერებაში
    const saved = await api('PUT', `/api/cards/${t.id}`, card);
    t.hasCard = true;
    t.cardFrame = !!saved.frame;
    return saved;
  }

  async function batchCreate() {
    if (busy) return;
    try {
      await reloadData();
    } catch (e) {
      return toast(e.message, 'error');
    }
    const todo = data.territories.filter((t) => t.geometry && (!t.hasCard || !t.cardFrame));
    if (!todo.length) return toast(_t('ყველა საზღვრიან უბანს ბარათი უკვე აქვს'));
    if (!confirm(_t('შეიქმნას ბარათი {n} უბნისთვის? (ჩარჩო საზღვარზე მორგებით, QR შუაში)', { n: todo.length }))) return;
    if (busy) return;
    busy = true;
    let done = 0;
    for (const t of todo) {
      $('#batchInfo').textContent = _t('იქმნება {i}/{n}: {title}', { i: done + 1, n: todo.length, title: terrTitle(t) });
      try {
        const existing = await loadCard(t.id);
        if (!existing || !existing.frame) await completeCard(t, existing);
        done++;
      } catch (e) {
        toast(`${terrTitle(t)}: ${e.message}`, 'error');
      }
    }
    $('#batchInfo').textContent = _t('შეიქმნა {n} ბარათი', { n: done });
    busy = false;
    renderList();
  }

  /** დახატული ბარათები → უბნების სურათები (ძველი სკანები იცვლება). */
  async function saveAllImages() {
    const ids = selectedIds().filter((id) => rendered.has(id));
    if (!ids.length) return toast(_t('ჯერ დახატეთ არჩეული ბარათები („{btn}“)', { btn: _t('დახატვა') }), 'error');
    if (!confirm(_t('{n} უბნის სურათი ჩანაცვლდეს დახატული ბარათით? ძველი სურათი წაიშლება.', { n: ids.length }))) return;
    if (busy) return;
    busy = true;
    let done = 0;
    for (const id of ids) {
      const t = data.territories.find((x) => x.id === id);
      $('#batchInfo').textContent = _t('ინახება {i}/{n}: {title}', { i: done + 1, n: ids.length, title: terrTitle(t) });
      try {
        const r = rendered.get(id);
        // უბნის სურათი — 1×; დიდი (2×) სურათი ბრაუზერულ რეჟიმში ისედაც პატარავდება
        let blob = r.blob;
        if (r.scale > 1) {
          const img = await createImageBitmap(r.blob);
          const c = document.createElement('canvas');
          c.width = CardModel.CARD.W;
          c.height = CardModel.CARD.H;
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          if (img.close) img.close();
          blob = await CardRender.toBlob(c, 'image/jpeg', 0.9);
          c.width = c.height = 0;
        }
        const fd = new FormData();
        fd.append('image', blob, `ubani-${String(t.number).replace(/[^\w-]+/g, '_')}.jpg`);
        await api('PUT', `/api/territories/${id}`, fd, true);
        done++;
      } catch (e) {
        toast(`${terrTitle(t)}: ${e.message}`, 'error');
      }
    }
    $('#batchInfo').textContent = _t('შენახულია {n} სურათი', { n: done });
    busy = false;
  }

  /* ---------- init ---------- */
  async function init() {
    try {
      if (!SERVER_MODE) await LocalStore.ready;
      if (!SERVER_MODE && LocalStore.meta.lost) return location.replace('index.html'); // წვდომა მოხსნილია
      data = await api('GET', '/api/data');
      if (!SERVER_MODE && LocalStore.stale(data.settings.signInDays)) return location.replace('index.html'); // დიდი ხანია Google-ით არ შესულა
    } catch (e) {
      return toast(_t('მონაცემები ვერ ჩაიტვირთა: {error}', { error: e.message }), 'error');
    }
    if (!SERVER_MODE && LocalStore.viewing) document.body.classList.add('viewer');
    if (!SERVER_MODE && LocalStore.onExternalChange) LocalStore.onExternalChange(() => busy || reloadData().catch(() => {}));
    renderList();
    const params = new URLSearchParams(location.search);
    const ids = (params.get('ids') || '').split(',').filter(Boolean);
    if (ids.length) {
      ids.forEach((id) => selected.add(id));
      renderList();
    } else if (params.get('all')) setAll(true);
    else if (params.get('lost')) selectMarked((t) => t.cardLostAt);
    else if (params.get('print')) selectMarked((t) => t.cardPrintAt);
    $('#terrList').addEventListener('change', (e) => {
      if (e.target.type !== 'checkbox') return;
      if (e.target.checked) selected.add(e.target.value);
      else selected.delete(e.target.value);
    });
    $('#terrFilter').addEventListener('input', renderList);
    $('#selAll').addEventListener('click', () => setAll(true));
    $('#selNone').addEventListener('click', () => setAll(false));
    $('#selMarked').addEventListener('click', () => selectMarked());
    $('#btnMarkedDone').addEventListener('click', clearMarks);
    $('#btnRender').addEventListener('click', renderCards);
    $('#btnPrint').addEventListener('click', () => window.print());
    $('#btnBatch').addEventListener('click', batchCreate);
    $('#btnSaveAll').addEventListener('click', saveAllImages);
    // ვისაც ბარათების/უბნების შეცვლის უფლება არ აქვს, მას შესანახი ღილაკები არ უჩანს (ბეჭდვა — კი)
    if (!canDo('cards')) $('#btnBatch').style.display = 'none';
    if (!canDo('territories')) $('#btnSaveAll').style.display = 'none';
    if (ids.length || params.get('all') || ((params.get('lost') || params.get('print')) && selected.size)) renderCards();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
