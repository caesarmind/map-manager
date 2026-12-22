/* უბნების მენეჯერი — Excel-ის მსგავსი ცხრილი (window.Sheet): აკრეფა, ჩასმა Excel-იდან, მონიშვნა, კოპირება.
 *
 * ერთი ძრავა რამდენიმე ფორმისთვის: წევრების სიის ჩასმა, წევრების რედაქტირება ცხრილად, მსახურების ანგარიშები.
 *
 * Sheet.mount(el, opts) — el-ში იხატება <div class="sheet-wrap"><table class="sheet">…; აბრუნებს მართვის ობიექტს.
 * opts = {
 *   cols: [{ key, label, type: 'text' | 'num' | 'check' | 'select' | 'ro', options: [{ value, label }] (select),
 *            blank (გასუფთავებისას: check — true/false, select — value), normalize (v → v, text-ისთვის),
 *            list — <datalist>-ის id (მინიშნებები text-ისთვის),
 *            parse (ჩასმული ტექსტი → მნიშვნელობა, select-ისთვის) }],
 *   rows: [{ id, values: { key: მნიშვნელობა } }],  საწყისი სტრიქონები
 *   fixed: true — სტრიქონები არ ემატება და არ იშლება (არსებული ჩანაწერების რედაქტირება)
 *   status: true — ბოლოს სტატუსის სვეტი (setStatus)
 *   selInfo, delRowsBtn — ელემენტები მონიშვნის ტექსტისთვის და „სტრიქონების წაშლისთვის“ (არჩევითი)
 *   pasteMap(rows, start) — საკუთარი განლაგება ჩასმისას: rows — გარჩეული უჯრები, start — { r, c };
 *       აბრუნებს [{ r, values: { key: ტექსტი } }] ან null (მაშინ — ჩვეულებრივი, ადგილიდან)
 *   onChange() — ნებისმიერი ცვლილების შემდეგ (150 მწ დაყოვნებით)
 * }
 */
(function () {
  'use strict';

  const YES = 'დიახ';
  const NO = 'არა';
  const TP = () => window.Ubnebi && Ubnebi.tableParse;
  /** ტაბლეტზე კლავიშები არ არის — მათი მინიშნება არ იწერება */
  const touch = () => matchMedia('(pointer: coarse)').matches;
  const norm = (s) => String(s == null ? '' : s).trim().toLowerCase();

  /** select-ის მნიშვნელობა ჩასმული ტექსტიდან: value ან წარწერა (რეგისტრის გარეშე). */
  function matchOption(col, text) {
    const t = norm(text);
    if (col.parse) {
      const v = col.parse(text);
      if (v !== undefined) return v;
    }
    const o = col.options.find((x) => norm(x.value) === t || norm(x.label) === t);
    return o ? o.value : undefined;
  }

  function cellHtml(col, c, v) {
    const label = ` aria-label="${esc(col.label)}"`;
    if (col.type === 'check') return `<td class="sheet__check" data-c="${c}"><input type="checkbox" data-col="${col.key}"${v ? ' checked' : ''}${label}></td>`;
    if (col.type === 'select')
      return `<td class="sheet__select" data-c="${c}"><select data-col="${col.key}"${label}>${col.options
        .map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(v == null ? '' : v) ? ' selected' : ''}>${esc(o.label)}</option>`)
        .join('')}</select></td>`;
    const ro = col.type === 'ro';
    return `<td data-c="${c}"${ro ? ' class="sheet__ro"' : ''}><input type="text" data-col="${col.key}" value="${esc(v == null ? '' : String(v))}"${col.type === 'num' ? ' inputmode="numeric" class="sheet__num"' : ''}${ro ? ' readonly tabindex="-1"' : ''}${col.list ? ` list="${col.list}"` : ''}${label} autocomplete="off" spellcheck="false"></td>`;
  }

  function mount(el, opts) {
    const cols = opts.cols;
    const LAST = cols.length - 1;
    const fixed = !!opts.fixed;
    const editable = (c) => cols[c] && cols[c].type !== 'ro';

    const rowHtml = (n, row) => {
      const v = (row && row.values) || {};
      return `<tr${row && row.id != null ? ` data-id="${esc(String(row.id))}"` : ''}><td class="sheet__n" title="${_t('სტრიქონის მონიშვნა')}">${n}</td>${cols
        .map((col, c) => cellHtml(col, c, v[col.key] !== undefined ? v[col.key] : col.type === 'check' ? col.blank !== false : col.type === 'select' ? col.blank : ''))
        .join('')}${opts.status ? '<td class="sheet__status"></td>' : ''}${
        fixed ? '' : `<td class="sheet__del"><button type="button" class="icon-btn" data-del title="${_t('სტრიქონის წაშლა')}">${ico('trash', '', _t('სტრიქონის წაშლა'))}</button></td>`
      }</tr>`;
    };

    el.innerHTML = `<div class="sheet-wrap"><table class="sheet${fixed ? ' sheet--fixed' : ''}">
      <thead><tr><th class="sheet__n" title="${_t('ყველას მონიშვნა')}">#</th>${cols.map((col, i) => `<th data-c="${i}" title="${_t('სვეტის მონიშვნა')}">${esc(col.label)}</th>`).join('')}${
        opts.status ? `<th class="sheet__status">${_t('სტატუსი')}</th>` : ''
      }${fixed ? '' : '<th class="sheet__del"></th>'}</tr></thead>
      <tbody>${(opts.rows || []).map((r, i) => rowHtml(i + 1, r)).join('')}</tbody></table></div>`;
    const table = $('table', el);
    const body = $('tbody', table);
    const wrap = table.parentElement;
    const selInfo = opts.selInfo || null;
    const delRowsBtn = opts.delRowsBtn || null;

    const rowsEl = () => $$('tr', body);
    const cellAt = (r, c) => {
      const tr = rowsEl()[r];
      return tr ? $(`td[data-c="${c}"]`, tr) : null;
    };
    const inputAt = (r, c) => {
      const td = cellAt(r, c);
      return td ? $('input, select', td) : null;
    };
    const focusCell = (r, c) => {
      const i = inputAt(r, c);
      if (i) i.focus();
    };
    const pos = (input) => {
      const td = input && input.closest && input.closest('td[data-c]');
      return td && body.contains(td) ? { r: rowsEl().indexOf(td.closest('tr')), c: Number(td.dataset.c) } : null;
    };

    /** უჯრის მნიშვნელობა: ტექსტად (კოპირებისთვის) ან ნამდვილი (get) */
    const textOf = (r, c) => {
      const i = inputAt(r, c);
      if (!i) return '';
      if (i.type === 'checkbox') return i.checked ? YES : NO;
      if (i.tagName === 'SELECT') return i.selectedIndex >= 0 ? i.options[i.selectedIndex].text : '';
      return i.value;
    };
    const valueOf = (r, c) => {
      const i = inputAt(r, c);
      if (!i) return '';
      return i.type === 'checkbox' ? i.checked : i.value;
    };
    const setText = (r, c, text) => {
      const i = inputAt(r, c);
      const col = cols[c];
      if (!i || col.type === 'ro') return;
      if (i.type === 'checkbox') {
        const t = norm(text);
        i.checked = !t ? col.blank !== false : col.key === 'active' && TP() ? TP().parseActive(text) : !['არა', 'no', 'нет', '0', 'false', '-', '—', 'x'].includes(t);
      } else if (i.tagName === 'SELECT') {
        const v = norm(text) ? matchOption(col, text) : col.blank !== undefined ? col.blank : col.options[0].value;
        if (v !== undefined) i.value = v;
      } else i.value = col.normalize ? col.normalize(text) : String(text == null ? '' : text).trim();
    };
    const blankCell = (r, c) => {
      const col = cols[c];
      if (col.type === 'check') setText(r, c, '');
      else setText(r, c, '');
    };

    /* ---- ცვლილებები ---- */
    let timer;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => opts.onChange && opts.onChange(), 150);
    };
    const changedNow = () => {
      clearTimeout(timer);
      if (opts.onChange) opts.onChange();
    };

    const renumber = () => rowsEl().forEach((tr, i) => ($('.sheet__n', tr).textContent = i + 1));
    const addRow = (row) => {
      body.insertAdjacentHTML('beforeend', rowHtml(rowsEl().length + 1, row));
      return body.lastElementChild;
    };
    const ensureRows = (n) => {
      if (fixed) return;
      while (rowsEl().length < n) addRow();
    };
    const isBlank = (tr) => {
      const r = rowsEl().indexOf(tr);
      return cols.every((col, c) => col.type === 'check' || col.type === 'select' || col.type === 'ro' || !String(valueOf(r, c)).trim());
    };

    /* ---- მონიშვნა (Excel-ის დიაპაზონი): anchor — საიდან დაიწყო ---- */
    let sel = null;
    let anchor = null;
    let dragging = false;
    const selSize = () => (sel ? (sel.r2 - sel.r1 + 1) * (sel.c2 - sel.c1 + 1) : 0);
    const fullRows = () => sel && sel.c1 === 0 && sel.c2 === LAST;
    const renderSel = () => {
      $$('td.sel', body).forEach((td) => td.classList.remove('sel'));
      if (sel) for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) cellAt(r, c)?.classList.add('sel');
      const n = selSize();
      if (selInfo) selInfo.textContent = n > 1 ? _t(touch() ? 'მონიშნულია {rows}×{cols}' : 'მონიშნულია {rows}×{cols} · Ctrl+C კოპირება · Delete გასუფთავება', { rows: sel.r2 - sel.r1 + 1, cols: sel.c2 - sel.c1 + 1 }) : '';
      if (delRowsBtn) {
        delRowsBtn.hidden = fixed || !(fullRows() && n);
        if (!delRowsBtn.hidden && opts.delRowsLabel) delRowsBtn.innerHTML = opts.delRowsLabel(sel.r2 - sel.r1 + 1);
      }
    };
    const setRange = (a, b) => {
      sel = { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) };
      renderSel();
    };
    const clearSel = () => {
      sel = null;
      renderSel();
    };
    const rangeTsv = () => {
      const lines = [];
      for (let r = sel.r1; r <= sel.r2; r++) {
        const cells = [];
        for (let c = sel.c1; c <= sel.c2; c++) cells.push(textOf(r, c));
        lines.push(cells.join('\t'));
      }
      return lines.join('\n');
    };
    const clearRange = () => {
      for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) blankCell(r, c);
      changedNow();
    };

    /** ჩასმული ბლოკი: საკუთარი განლაგება (pasteMap), სათაურიანი ბლოკი (სვეტები სათაურით) ან ადგილიდან. */
    const fillFrom = (text, startRow, startCol, fromFile) => {
      const tp = TP();
      const rows = tp ? tp.parse(text, { paste: !fromFile }).rows : String(text).split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split('\t'));
      const empty = (r) => !r.some((x) => String(x || '').trim());
      // თავში ცარიელი სტრიქონები მხოლოდ ადგილს წევს (სათაური პირველი შევსებულია); ბოლოში ახალ სტრიქონებს არ ამატებს
      while (rows.length && empty(rows[0])) {
        rows.shift();
        startRow++;
      }
      while (!fixed && rows.length && empty(rows[rows.length - 1])) rows.pop();
      if (!rows.length) return;
      let placed = opts.pasteMap ? opts.pasteMap(rows, { r: startRow, c: startCol }) : null;
      if (!placed) {
        let data = rows;
        let keys = null;
        if (opts.headerKeys) {
          const h = opts.headerKeys(rows[0]);
          if (h) {
            data = rows.slice(1);
            keys = h;
          }
        }
        if (!keys) {
          // ადგილიდან: მხოლოდ რედაქტირებადი სვეტები ივსება, ro სვეტი გამოიტოვება
          keys = [];
          let c = startCol;
          for (let j = 0; j < rows[0].length; j++) {
            while (c <= LAST && !editable(c)) c++;
            keys.push(c <= LAST ? cols[c].key : 'skip');
            c++;
          }
        }
        placed = data.map((r, i) => ({ r: startRow + i, values: Object.fromEntries(keys.map((k, j) => [k, r[j] || '']).filter(([k]) => k !== 'skip')) }));
      }
      if (!placed.length) return;
      ensureRows(Math.max(...placed.map((p) => p.r)) + 1);
      const n = rowsEl().length;
      let r1 = Infinity;
      let r2 = -1;
      const used = new Set();
      for (const p of placed) {
        if (p.r < 0 || p.r >= n) continue;
        for (const [k, v] of Object.entries(p.values)) {
          const c = cols.findIndex((x) => x.key === k);
          if (c < 0) continue;
          setText(p.r, c, v);
          used.add(c);
        }
        r1 = Math.min(r1, p.r);
        r2 = Math.max(r2, p.r);
      }
      changedNow();
      // ჩასმა მნიშვნელობებს პროგრამულად სვამს (input არ ხდება) — ფანჯარამ შეუნახავი სამუშაო უნდა იცოდეს
      el.dispatchEvent(new CustomEvent('sheet-edit', { bubbles: true }));
      if (used.size && r2 >= 0) {
        setRange({ r: r1, c: Math.min(...used) }, { r: r2, c: Math.max(...used) });
        focusCell(r1, Math.min(...used));
      }
      if (opts.onPasted) opts.onPasted(placed.filter((p) => p.r >= 0 && p.r < n).length, placed.length);
    };

    /* ---- თაგვი ---- */
    body.addEventListener('mousedown', (e) => {
      const nCell = e.target.closest('td.sheet__n');
      if (nCell) {
        e.preventDefault();
        const r = rowsEl().indexOf(nCell.closest('tr'));
        if (e.shiftKey && anchor) setRange({ r: anchor.r, c: 0 }, { r, c: LAST });
        else {
          anchor = { r, c: 0 };
          setRange({ r, c: 0 }, { r, c: LAST });
        }
        dragging = 'rows';
        return;
      }
      const td = e.target.closest('td[data-c]');
      if (!td) return;
      const p = { r: rowsEl().indexOf(td.closest('tr')), c: Number(td.dataset.c) };
      if (e.shiftKey && anchor) {
        e.preventDefault();
        setRange(anchor, p);
        return;
      }
      anchor = p;
      clearSel();
      dragging = 'cells';
    });
    let pointer = null;
    let raf = 0;
    const extendTo = (x, y) => {
      const hit = document.elementFromPoint(x, y);
      const td = hit && hit.closest('td[data-c], td.sheet__n');
      if (!td || !body.contains(td)) return;
      const r = rowsEl().indexOf(td.closest('tr'));
      const c = td.dataset.c !== undefined ? Number(td.dataset.c) : 0;
      if (dragging === 'rows') setRange({ r: anchor.r, c: 0 }, { r, c: LAST });
      else if (r !== anchor.r || c !== anchor.c || sel) {
        table.classList.add('sheet--dragging');
        setRange(anchor, { r, c });
      }
    };
    /** კიდესთან (ან ცხრილის გარეთ) გაჩერებული თაგვი ცხრილს ასქროლებს და მონიშვნას აგრძელებს. */
    const EDGE = 28;
    let lastTick = 0;
    const tick = () => {
      raf = 0;
      if (!dragging || !pointer) return;
      const now = performance.now();
      const dt = Math.min(100, lastTick ? now - lastTick : 16);
      lastTick = now;
      const b = wrap.getBoundingClientRect();
      const step = (over) => Math.round(dt * (0.3 + Math.min(1.2, Math.max(0, over) / 50)));
      let moved = false;
      if (pointer.y < b.top + EDGE && wrap.scrollTop > 0) {
        wrap.scrollTop -= step(b.top + EDGE - pointer.y);
        moved = true;
      } else if (pointer.y > b.bottom - EDGE && wrap.scrollTop + wrap.clientHeight < wrap.scrollHeight) {
        wrap.scrollTop += step(pointer.y - (b.bottom - EDGE));
        moved = true;
      }
      if (pointer.x < b.left + EDGE && wrap.scrollLeft > 0) {
        wrap.scrollLeft -= step(b.left + EDGE - pointer.x);
        moved = true;
      } else if (pointer.x > b.right - EDGE && wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth) {
        wrap.scrollLeft += step(pointer.x - (b.right - EDGE));
        moved = true;
      }
      if (moved || pointer.x < b.left || pointer.x > b.right || pointer.y < b.top || pointer.y > b.bottom) {
        const x = Math.min(b.right - EDGE, Math.max(b.left + EDGE, pointer.x));
        const y = Math.min(b.bottom - EDGE, Math.max(b.top + EDGE + 40, pointer.y));
        extendTo(x, y);
      }
      raf = setTimeout(tick, 16);
    };
    const onMouseMove = (e) => {
      if (!dragging || !anchor) return;
      pointer = { x: e.clientX, y: e.clientY };
      extendTo(e.clientX, e.clientY);
      if (!raf) raf = setTimeout(tick, 16);
    };
    const onMouseUp = () => {
      if (dragging === 'rows' && anchor) focusCell(anchor.r, editable(0) ? 0 : cols.findIndex((x, i) => editable(i)));
      dragging = false;
      pointer = null;
      lastTick = 0;
      if (raf) clearTimeout(raf);
      raf = 0;
      table.classList.remove('sheet--dragging');
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    $('thead', table).addEventListener('click', (e) => {
      const th = e.target.closest('th');
      if (!th) return;
      const last = rowsEl().length - 1;
      if (last < 0) return;
      if (th.classList.contains('sheet__n')) {
        anchor = { r: 0, c: 0 };
        setRange({ r: 0, c: 0 }, { r: last, c: LAST });
      } else if (th.dataset.c !== undefined) {
        const c = Number(th.dataset.c);
        anchor = { r: 0, c };
        setRange({ r: 0, c }, { r: last, c });
      } else return;
      focusCell(anchor.r, anchor.c);
    });

    /* ---- კლავიატურა ---- */
    body.addEventListener('keydown', (e) => {
      const input = e.target.closest('input, select');
      const p = pos(input);
      if (!p) return;
      const lastRow = rowsEl().length - 1;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        anchor = { r: 0, c: 0 };
        setRange({ r: 0, c: 0 }, { r: lastRow, c: LAST });
        return;
      }
      if (e.key === 'Escape' && sel) {
        e.preventDefault();
        e.stopPropagation();
        clearSel();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && (selSize() > 1 || input.tagName === 'SELECT' || input.type === 'checkbox')) {
        e.preventDefault();
        if (!sel) setRange(p, p);
        clearRange();
        return;
      }
      const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (e.shiftKey && arrows[e.key]) {
        e.preventDefault();
        if (!anchor) anchor = p;
        const cur = sel ? { r: sel.r1 === anchor.r ? sel.r2 : sel.r1, c: sel.c1 === anchor.c ? sel.c2 : sel.c1 } : anchor;
        const next = { r: Math.min(lastRow, Math.max(0, cur.r + arrows[e.key][0])), c: Math.min(LAST, Math.max(0, cur.c + arrows[e.key][1])) };
        setRange(anchor, next);
        return;
      }
      if (e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (e.key === 'Enter' && p.r === lastRow && !fixed) {
          addRow();
          renumber();
          if (opts.onRows) opts.onRows();
        }
        clearSel();
        focusCell(Math.min(p.r + 1, rowsEl().length - 1), p.c);
        anchor = { r: Math.min(p.r + 1, rowsEl().length - 1), c: p.c };
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        clearSel();
        if (p.r > 0) focusCell(p.r - 1, p.c);
        anchor = { r: Math.max(0, p.r - 1), c: p.c };
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (input.tagName === 'SELECT' || input.type === 'checkbox' || input.readOnly)) {
        // ტექსტის ველში ისარი კურსორს ამოძრავებს; სხვაგან — მეზობელ უჯრაზე გადადის
        e.preventDefault();
        const c = Math.min(LAST, Math.max(0, p.c + (e.key === 'ArrowLeft' ? -1 : 1)));
        clearSel();
        focusCell(p.r, c);
      } else if (!ctrl && e.key.length === 1 && selSize() > 1) clearSel();
    });
    body.addEventListener('focusin', (e) => {
      const p = pos(e.target);
      if (p && !dragging && !e.shiftKey) {
        if (!sel || p.r < sel.r1 || p.r > sel.r2 || p.c < sel.c1 || p.c > sel.c2) {
          anchor = p;
          if (sel) clearSel();
        }
      }
    });

    /* ---- ბუფერი ---- */
    const onCopy = (e, cut) => {
      const input = e.target.closest('input, select');
      const p = pos(input);
      if (!p) return;
      const textSelected = input.tagName === 'INPUT' && input.type !== 'checkbox' && input.selectionStart !== input.selectionEnd;
      if (!sel && textSelected) return;
      if (!sel) setRange(p, p);
      e.preventDefault();
      e.clipboardData.setData('text/plain', rangeTsv());
      if (cut) clearRange();
    };
    body.addEventListener('copy', (e) => onCopy(e, false));
    body.addEventListener('cut', (e) => onCopy(e, true));
    body.addEventListener('paste', (e) => {
      const input = e.target.closest('input, select');
      const p = pos(input);
      if (!p) return;
      const text = (e.clipboardData || window.clipboardData).getData('text');
      if (!/[\t\n\r]/.test(text.trim()) && input.tagName === 'INPUT' && input.type !== 'checkbox' && !input.readOnly && !sel) return; // ერთი უჯრა — ჩვეულებრივი ჩასმა
      e.preventDefault();
      const start = sel ? { r: sel.r1, c: sel.c1 } : p;
      fillFrom(text, start.r, start.c);
    });

    body.addEventListener('input', changed);
    body.addEventListener('change', (e) => {
      const p = pos(e.target);
      if (p && cols[p.c].normalize && e.target.tagName === 'INPUT') e.target.value = cols[p.c].normalize(e.target.value);
      changed();
    });
    body.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del]');
      if (!del || fixed) return;
      const tr = del.closest('tr');
      if (rowsEl().length > 1) tr.remove();
      else {
        const r = 0;
        cols.forEach((col, c) => blankCell(r, c));
      }
      renumber();
      clearSel();
      if (opts.onRows) opts.onRows();
      changedNow();
    });
    if (delRowsBtn)
      delRowsBtn.addEventListener('click', () => {
        if (!fullRows() || fixed) return;
        const first = sel.r1;
        rowsEl()
          .slice(sel.r1, sel.r2 + 1)
          .forEach((tr) => tr.remove());
        if (!rowsEl().length) addRow();
        renumber();
        clearSel();
        if (opts.onRows) opts.onRows();
        changedNow();
        focusCell(Math.min(first, rowsEl().length - 1), 0);
      });

    return {
      table,
      body,
      /** სტრიქონები: [{ id, tr, values: { key: მნიშვნელობა }, blank }] */
      rows: () =>
        rowsEl().map((tr, r) => ({
          id: tr.dataset.id,
          tr,
          blank: isBlank(tr),
          values: Object.fromEntries(cols.map((col, c) => [col.key, valueOf(r, c)])),
        })),
      setStatus: (r, html) => {
        const tr = rowsEl()[r];
        const cell = tr && $('.sheet__status', tr);
        if (cell) cell.innerHTML = html;
      },
      addRow: (row) => {
        const tr = addRow(row);
        renumber();
        return tr;
      },
      /** სტრიქონების რაოდენობა ზუსტად n: ბოლოდან მხოლოდ ცარიელი იშლება; აბრუნებს, რამდენი დარჩა. */
      setRowCount: (n) => {
        n = Math.max(1, Math.min(500, Math.round(Number(n) || 0)));
        ensureRows(n);
        let trs = rowsEl();
        while (trs.length > n && isBlank(trs[trs.length - 1])) {
          trs[trs.length - 1].remove();
          trs = rowsEl();
        }
        renumber();
        clearSel();
        changedNow();
        return trs.length;
      },
      /** ყველა სტრიქონის ხელახლა დახატვა */
      reset: (rows) => {
        body.innerHTML = rows.map((r, i) => rowHtml(i + 1, r)).join('');
        clearSel();
        changedNow();
      },
      fillFrom,
      focusCell,
      isBlank,
      count: () => rowsEl().length,
      destroy: () => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        clearTimeout(timer);
        if (raf) clearTimeout(raf);
      },
    };
  }

  window.Sheet = { mount, YES, NO };
})();
