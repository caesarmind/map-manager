'use strict';
/* უბნების მენეჯერი — წევრები და სიის ჩასმა. */

/* ---------- members ---------- */
function renderMembers() {
  $('#view-members').innerHTML = Views.members.page({
    activeCount: state.members.filter((m) => m.active).length,
    total: state.members.length,
    search: memberSearch,
  });
  $('#memberSearch').addEventListener('input', (e) => {
    memberSearch = e.target.value;
    renderMemberList();
  });
  renderMemberList();
}

function renderMemberList() {
  const q = memberSearch.trim().toLowerCase();
  const list = state.members.filter(
    (m) => !q || m.name.toLowerCase().includes(q) || String(m.phone || '').includes(q)
  );
  $('#memberList').innerHTML = Views.members.list({ members: list, hasAny: state.members.length > 0 });
}

function showMember(id) {
  const m = byId(state.members, id);
  if (!m) return;
  detailCtx = { type: 'member', id };
  const current = state.territories.filter((t) => t.current && t.current.memberId === id);
  const history = state.assignments
    .filter((a) => a.memberId === id)
    .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
  openModal({
    title: m.name,
    wide: true,
    body: Views.members.detail({
      member: m,
      current: current.map((t) => ({ territory: t, statusLabel: STATUS[t.status].label })),
      history,
    }),
  });
}

function memberForm(m) {
  const isEdit = !!m;
  const ctx = detailCtx;
  openModal({
    title: isEdit ? _t('წევრის რედაქტირება — {name}', { name: m.name }) : _t('ახალი წევრი'),
    body: Views.members.form(m),
    onMount(el) {
      const form = $('#memberForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          name: form.name.value,
          phone: form.phone.value,
          email: form.email.value,
          notes: form.notes.value,
          active: form.active.checked,
        };
        const ok = await act(async () => {
          if (isEdit) await api('PUT', `/api/members/${m.id}`, body);
          else await api('POST', '/api/members', body);
          closeModal(false);
        }, _t('წევრი შენახულია'));
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

/* ---------- წევრების ჯგუფურად დამატება: Excel-ის მსგავსი ცხრილი (ჩასმა, აკრეფა, მონიშვნა, ფაილი) ---------- */
function memberImportForm() {
  const TP = window.Ubnebi && Ubnebi.tableParse;
  if (!TP) return toast(_t('სიის გარჩევის მოდული ვერ ჩაიტვირთა'), 'error');
  const COLS = ['name', 'phone', 'email', 'notes', 'active'];
  const COL_LABEL = { name: _t('სახელი, გვარი'), phone: _t('ტელეფონი'), email: _t('ელფოსტა'), notes: _t('შენიშვნა'), active: _t('აქტიური') };
  const STATUS_LABEL = { ok: '', empty: _t('სახელი ცარიელია'), exists: _t('უკვე არსებობს'), duplicate: _t('სიაში ორჯერაა') };
  const MIN_ROWS = 8;
  const LAST = COLS.length - 1;
  const existing = state.members.map((m) => m.name);
  let members = [];
  let onMouseUp = null; // გადათრევის დასასრული — დოკუმენტზე, მოდალის დახურვისას იხსნება
  let onMouseMove = null; // გადათრევა ცხრილის გარეთაც (ავტო-სქროლი)

  const SHEET = { cols: COLS, labels: COL_LABEL }; // Views.memberImport-ისთვის
  const rowHtml = (n, r = {}) => Views.memberImport.row(SHEET, n, r);

  openModal({
    title: _t('წევრების სიის ჩასმა'),
    wide: true,
    onClose: () => {
      if (onMouseUp) document.removeEventListener('mouseup', onMouseUp);
      if (onMouseMove) document.removeEventListener('mousemove', onMouseMove);
    },
    body: Views.memberImport.form({ sheet: SHEET, rows: MIN_ROWS }),
    onMount(el) {
      const form = $('#importForm', el);
      const table = $('#sheet', el);
      const body = $('#sheetBody', el);
      const summary = $('#importSummary', el);
      const submit = $('#importSubmit', el);
      const selInfo = $('#sheetSel', el);
      const delRowsBtn = $('#sheetDelRows', el);
      const rowsEl = () => $$('tr', body);
      const inputAt = (tr, col) => $(`[data-col="${col}"]`, tr);
      const cellAt = (r, c) => {
        const tr = rowsEl()[r];
        return tr ? $(`td[data-c="${c}"]`, tr) : null;
      };
      const readRow = (tr) => ({
        name: inputAt(tr, 'name').value,
        phone: inputAt(tr, 'phone').value,
        email: inputAt(tr, 'email').value,
        notes: inputAt(tr, 'notes').value,
        active: inputAt(tr, 'active').checked ? 'დიახ' : 'არა',
      });
      const isBlank = (tr) => ['name', 'phone', 'email', 'notes'].every((c) => !inputAt(tr, c).value.trim());
      const renumber = () => rowsEl().forEach((tr, i) => ($('.sheet__n', tr).textContent = i + 1));
      const countEl = $('#sheetCount', el);
      const syncCount = () => (countEl.value = rowsEl().length);
      const addRow = (values) => {
        body.insertAdjacentHTML('beforeend', rowHtml(rowsEl().length + 1, values || {}));
        syncCount();
        return body.lastElementChild;
      };
      const ensureRows = (n) => {
        while (rowsEl().length < n) addRow();
      };
      /** ცხრილს ზუსტად n სტრიქონი: ბოლოდან მხოლოდ ცარიელი სტრიქონები იშლება. */
      const setRowCount = (n) => {
        n = Math.max(1, Math.min(500, Math.round(Number(n) || 0)));
        ensureRows(n);
        let trs = rowsEl();
        while (trs.length > n && isBlank(trs[trs.length - 1])) {
          trs[trs.length - 1].remove();
          trs = rowsEl();
        }
        if (trs.length > n) toast(_t('ბოლო შევსებული სტრიქონი {last}-ეა — {count}-მდე ვერ შემცირდება, ჯერ გაასუფთავეთ', { last: trs.length, count: n }), 'warning');
        syncCount();
        renumber();
        clearSel();
        recompute();
      };
      countEl.addEventListener('change', () => setRowCount(countEl.value));
      countEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          setRowCount(countEl.value);
          focusCell(0, 0);
        }
      });
      const focusCell = (r, c) => {
        const td = cellAt(r, c);
        if (td) $('input', td).focus();
      };
      const pos = (input) => {
        const td = input.closest('td[data-c]');
        return td ? { r: rowsEl().indexOf(td.closest('tr')), c: Number(td.dataset.c) } : null;
      };

      /* ---- მონიშვნა (Excel-ის დიაპაზონი): anchor — საიდან დაიწყო, focus — სად მიდის ---- */
      let sel = null; // { r1, c1, r2, c2 } ნორმალიზებული
      let anchor = null;
      let dragging = false;
      const selSize = () => (sel ? (sel.r2 - sel.r1 + 1) * (sel.c2 - sel.c1 + 1) : 0);
      const fullRows = () => sel && sel.c1 === 0 && sel.c2 === LAST;
      const renderSel = () => {
        $$('td.sel', body).forEach((td) => td.classList.remove('sel'));
        if (sel) for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) cellAt(r, c)?.classList.add('sel');
        const n = selSize();
        selInfo.textContent = n > 1 ? _t('მონიშნულია {rows}×{cols} · Ctrl+C კოპირება · Delete გასუფთავება', { rows: sel.r2 - sel.r1 + 1, cols: sel.c2 - sel.c1 + 1 }) : '';
        delRowsBtn.hidden = !(fullRows() && n);
        if (!delRowsBtn.hidden) delRowsBtn.innerHTML = Views.memberImport.delRowsLabel(sel.r2 - sel.r1 + 1);
      };
      const setRange = (a, b) => {
        sel = { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) };
        renderSel();
      };
      const clearSel = () => {
        sel = null;
        renderSel();
      };
      const cellValue = (r, c) => {
        const input = $('input', cellAt(r, c));
        return input.type === 'checkbox' ? (input.checked ? 'დიახ' : 'არა') : input.value;
      };
      const setCellValue = (r, c, v) => {
        const input = $('input', cellAt(r, c));
        if (input.type === 'checkbox') input.checked = TP.parseActive(v);
        else input.value = COLS[c] === 'phone' ? TP.normalizePhone(v) : v;
      };
      const rangeTsv = () => {
        const lines = [];
        for (let r = sel.r1; r <= sel.r2; r++) {
          const cells = [];
          for (let c = sel.c1; c <= sel.c2; c++) cells.push(cellValue(r, c));
          lines.push(cells.join('\t'));
        }
        return lines.join('\n');
      };
      const clearRange = () => {
        for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) setCellValue(r, c, c === LAST ? 'დიახ' : '');
        recompute();
      };

      /** ყველა სტრიქონის შემოწმება: სტატუსის უჯრა, ჯამი, ღილაკი. */
      const recompute = () => {
        const trs = rowsEl();
        const rows = trs.map((tr) => {
          const r = readRow(tr);
          return [r.name, r.phone, r.email, r.notes, r.active];
        });
        const all = TP.toMembers(rows, COLS, false, existing);
        members = [];
        all.forEach((m, i) => {
          const tr = trs[i];
          const blank = isBlank(tr);
          const cell = $('.sheet__status', tr);
          tr.classList.toggle('sheet__row--skip', !blank && m.status !== 'ok');
          if (blank) cell.innerHTML = '';
          else if (m.status === 'ok') {
            cell.innerHTML = Views.memberImport.status({ ok: true, active: m.active });
            members.push(m);
          } else cell.innerHTML = Views.memberImport.status({ ok: false, label: STATUS_LABEL[m.status] });
        });
        const skipped = all.filter((m, i) => !isBlank(trs[i]) && m.status !== 'ok').length;
        summary.innerHTML = Views.memberImport.summary(members.length, skipped);
        submit.disabled = !members.length;
        submit.innerHTML = Views.memberImport.submitLabel(members.length);
      };
      let timer;
      const schedule = () => {
        clearTimeout(timer);
        timer = setTimeout(recompute, 150);
      };

      /** ჩასმული ბლოკის ჩაწერა: startRow/startCol-იდან; სათაურიანი ბლოკი — სვეტების როლების მიხედვით. */
      const fillFrom = (text, startRow, startCol) => {
        const { rows } = TP.parse(text);
        if (!rows.length) return;
        const g = TP.guessMapping(rows);
        const data = g.header ? rows.slice(1) : rows;
        const target = g.header ? g.mapping : rows[0].map((_, j) => COLS[startCol + j] || 'skip');
        ensureRows(startRow + data.length);
        data.forEach((r, i) => {
          target.forEach((role, j) => {
            const c = COLS.indexOf(role);
            if (c >= 0) setCellValue(startRow + i, c, r[j] || '');
          });
        });
        recompute();
        // ჩასმული ბლოკი მონიშნული რჩება, როგორც Excel-ში
        const cols = target.map((role) => COLS.indexOf(role)).filter((c) => c >= 0);
        if (cols.length) setRange({ r: startRow, c: Math.min(...cols) }, { r: startRow + data.length - 1, c: Math.max(...cols) });
        focusCell(startRow, Math.min(...(cols.length ? cols : [0])));
      };

      /* ---- თაგვი: დაწკაპუნება/გადათრევა უჯრებზე, № — სტრიქონი, სათაური — სვეტი ---- */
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
          focusCell(r, 0);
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
      const wrap = table.parentElement;
      let pointer = null;
      let raf = 0;
      /** მონიშვნის გაგრძელება იმ უჯრამდე, რომელიც ეკრანის (x, y) წერტილშია. */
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
        const dt = Math.min(100, lastTick ? now - lastTick : 16); // კადრების სიხშირისგან დამოუკიდებლად
        lastTick = now;
        const b = wrap.getBoundingClientRect();
        // რაც უფრო შორსაა თაგვი კიდიდან, მით სწრაფად სქროლავს (0.3–1.5 px/ms)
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
          const y = Math.min(b.bottom - EDGE, Math.max(b.top + EDGE + 40, pointer.y)); // 40 — მიმაგრებული სათაური
          extendTo(x, y);
        }
        raf = setTimeout(tick, 16);
      };
      onMouseMove = (e) => {
        if (!dragging || !anchor) return;
        pointer = { x: e.clientX, y: e.clientY };
        extendTo(e.clientX, e.clientY);
        if (!raf) raf = setTimeout(tick, 16);
      };
      document.addEventListener('mousemove', onMouseMove);
      onMouseUp = () => {
        dragging = false;
        pointer = null;
        lastTick = 0;
        if (raf) clearTimeout(raf);
        raf = 0;
        table.classList.remove('sheet--dragging');
      };
      document.addEventListener('mouseup', onMouseUp);
      $('thead', table).addEventListener('click', (e) => {
        const th = e.target.closest('th');
        if (!th) return;
        const last = rowsEl().length - 1;
        if (th.classList.contains('sheet__n')) {
          anchor = { r: 0, c: 0 };
          setRange({ r: 0, c: 0 }, { r: last, c: LAST });
        } else if (th.dataset.c !== undefined) {
          const c = Number(th.dataset.c);
          anchor = { r: 0, c };
          setRange({ r: 0, c }, { r: last, c });
        }
        focusCell(anchor.r, anchor.c);
      });

      /* ---- კლავიატურა ---- */
      body.addEventListener('keydown', (e) => {
        const input = e.target.closest('input');
        if (!input) return;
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
        if ((e.key === 'Delete' || e.key === 'Backspace') && selSize() > 1) {
          e.preventDefault();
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
          if (e.key === 'Enter' && p.r === lastRow) addRow();
          clearSel();
          focusCell(p.r + 1, p.c);
          anchor = { r: p.r + 1, c: p.c };
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          clearSel();
          if (p.r > 0) focusCell(p.r - 1, p.c);
          anchor = { r: Math.max(0, p.r - 1), c: p.c };
        } else if (!ctrl && e.key.length === 1 && selSize() > 1) {
          clearSel(); // აკრეფა მონიშვნას ხსნის, სიმბოლო ფოკუსირებულ უჯრაში ჩაიწერება
        }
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

      /* ---- ბუფერი: კოპირება/ამოჭრა დიაპაზონისა, ჩასმა ბლოკისა ---- */
      const onCopy = (e, cut) => {
        const input = e.target.closest('input');
        if (!input) return;
        const p = pos(input);
        if (!p) return;
        const textSelected = input.type !== 'checkbox' && input.selectionStart !== input.selectionEnd;
        if (!sel && textSelected) return; // ჩვეულებრივი ტექსტის კოპირება უჯრის შიგნით
        if (!sel) setRange(p, p);
        e.preventDefault();
        e.clipboardData.setData('text/plain', rangeTsv());
        if (cut) clearRange();
      };
      body.addEventListener('copy', (e) => onCopy(e, false));
      body.addEventListener('cut', (e) => onCopy(e, true));
      body.addEventListener('paste', (e) => {
        const input = e.target.closest('input');
        if (!input) return;
        const text = (e.clipboardData || window.clipboardData).getData('text');
        const p = pos(input);
        if (!p) return;
        if (!/[\t\n\r]/.test(text) && input.type !== 'checkbox' && !sel) return; // ერთი უჯრა — ჩვეულებრივი ჩასმა
        e.preventDefault();
        const start = sel ? { r: sel.r1, c: sel.c1 } : p;
        fillFrom(text, start.r, start.c);
      });

      body.addEventListener('input', schedule);
      body.addEventListener('change', (e) => {
        if (e.target.dataset.col === 'phone') e.target.value = TP.normalizePhone(e.target.value);
        schedule();
      });
      body.addEventListener('click', (e) => {
        const del = e.target.closest('[data-del]');
        if (!del) return;
        const tr = del.closest('tr');
        if (rowsEl().length > 1) tr.remove();
        else ['name', 'phone', 'email', 'notes'].forEach((c) => (inputAt(tr, c).value = ''));
        syncCount();
        renumber();
        clearSel();
        recompute();
      });
      delRowsBtn.addEventListener('click', () => {
        if (!fullRows()) return;
        const first = sel.r1;
        rowsEl()
          .slice(sel.r1, sel.r2 + 1)
          .forEach((tr) => tr.remove());
        ensureRows(1);
        syncCount();
        renumber();
        clearSel();
        recompute();
        focusCell(Math.min(first, rowsEl().length - 1), 0);
      });
      $('#sheetAddRow', el).addEventListener('click', () => inputAt(addRow(), 'name').focus());
      $('#sheetClear', el).addEventListener('click', () => {
        const n = Math.max(1, Math.min(500, Number(countEl.value) || MIN_ROWS));
        body.innerHTML = Views.memberImport.rows(SHEET, n);
        clearSel();
        recompute();
        focusCell(0, 0);
      });
      form.file.addEventListener('change', async () => {
        const f = form.file.files[0];
        if (!f) return;
        const text = await f.text();
        form.file.value = '';
        const first = rowsEl().findIndex(isBlank);
        fillFrom(text, first < 0 ? rowsEl().length : first, 0);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        recompute();
        const ok = members.slice();
        if (!ok.length) return;
        submit.disabled = true;
        let done = 0;
        const success = await act(async () => {
          for (const m of ok) {
            submit.innerHTML = Views.memberImport.progress(done + 1, ok.length);
            await api('POST', '/api/members', { name: m.name, phone: m.phone, email: m.email, notes: m.notes, active: m.active });
            done++;
          }
          closeModal(false);
        }, _t('დაემატა {n} წევრი', { n: ok.length }));
        if (!success) {
          submit.disabled = false;
          submit.innerHTML = Views.memberImport.submitLabel(ok.length - done);
          if (done) toast(_t('დაემატა {n}, დანარჩენი ვერა — შეასწორეთ და სცადეთ ისევ', { n: done }), 'warning');
        }
      });
      recompute();
      countEl.focus();
      countEl.select();
    },
  });
}

async function deleteMember(id) {
  const m = byId(state.members, id);
  if (!m) return;
  if (m.activeCount) return toast(_t('წევრს გაცემული უბანი აქვს — ჯერ დააბრუნეთ'), 'error');
  const ok = await confirmDialog(_t('წავშალოთ წევრი „{name}“? ისტორიაში სახელი შენარჩუნდება.', { name: m.name }), {
    okLabel: _t('წაშლა'),
    danger: true,
  });
  if (!ok) return;
  detailCtx = null;
  await act(() => api('DELETE', `/api/members/${id}`), _t('წევრი წაიშალა'));
}
