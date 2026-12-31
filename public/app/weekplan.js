'use strict';
/* უბნების მენეჯერი — კვირების განრიგის გვერდი: საერთო ლოგიკა „საგუშაგო განრიგისა“ (app/meetings.js) და შუა კვირის
   შეხვედრისთვის (app/midweek.js). განრიგი ხელით ივსება და settings[key]-ში ინახება. იერსახე: views/weekplan.js. */

const weekNarrow = matchMedia('(max-width: 640px)');
const weekBrothers = () => state.members.filter((m) => m.gender === 'm').map((m) => m.name).sort((a, b) => a.localeCompare(b, 'ka'));
const weekEverybody = () => state.members.map((m) => m.name).sort((a, b) => a.localeCompare(b, 'ka'));

/**
 * K = { key: settings-ის გასაღები, გვერდის სახელი და SCHED-ის სახე ერთად ('meetings' | 'midweek'), pre: ღილაკების თავსართი,
 *       M: წესები (src/*.js), title(), rows(კვირა) → [{ id, sec, type (ისტორიისთვის: ერთი და იგივე დავალება), fields, need, label, sub, kind, all (დებიც), min, del }],
 *       sections(კვირა) → [{ key, title, col, add }], paper(პერიოდი) → HTML, fix(ახალი კვირა, ძველი, ველი), add(კვირა, ნაწილი), del(კვირა, id), setMin(კვირა, id, წუთი) }
 */
function weekPage(K) {
  const { M, pre, key } = K;
  const V = Views.week;
  const el = () => $(`#view-${key}`);
  const today = () => Ubnebi.dates.localDate();
  const canEdit = () => !isViewer() && can(key);
  const cfg = () => state.settings[key] || { periods: [] };
  const P = {
    sel: null, // გახსნილი პერიოდის პირველი თარიღი
    week: null, // გახსნილი კვირის ნომერი; null — უახლოესი
    tab: null, // 'week' | 'all'; null — ვინც ავსებს, კვირებად ხედავს, სხვა — მთლიან ცხრილს
    pick: null, // ღია არჩევანი: { row (სტრიქონის id), q (ძებნა), did (წინა ჩაწერილი) }
    text: null, // აკრეფილი თემა ან სიმღერა, რომელიც ჯერ არ შენახულა: { start, i, field, value, timer }
    busy: false,
    readyAt: 0, // სტრიქონის შეცვლისთანავე მეორე (ორმაგი) დაჭერა შემდეგ ადგილზე სახელს არ უნდა სვამდეს
  };

  function period() {
    const list = M.periodsOf(cfg());
    if (!list.some((p) => p.start === P.sel)) {
      P.sel = M.current(cfg(), today());
      P.week = null;
    }
    return list.find((p) => p.start === P.sel) || null;
  }
  /** უახლოესი შეხვედრის ნომერი პერიოდში; -1 — ყველა გასულია. */
  const nextWeek = (p) => p.weeks.findIndex((w, i) => M.dateOf(p, i) >= today());
  function weekNo(p) {
    if (P.week === null || !p.weeks[P.week]) P.week = Math.max(0, nextWeek(p));
    return P.week;
  }
  /** ახლა გახსნილი კვირა */
  const now = () => {
    const p = period();
    return p.weeks[weekNo(p)];
  };
  const rowOf = (w, id) => K.rows(w).find((r) => r.id === id);
  const leftOf = (w, r) => Math.max(0, r.need - r.fields.filter((f) => M.valOf(w, f)).length);
  const missOf = (w) => K.rows(w).reduce((n, r) => n + leftOf(w, r), 0);

  /** კიდევ რომელ დავალებაზეა ეს ადამიანი ამ კვირაში: სტრიქონების სახელები. */
  function also(w, name, r) {
    const on = M.othersOf(w, name, r.fields);
    return K.rows(w).filter((x) => x.fields.some((f) => on.includes(f))).map((x) => x.label);
  }
  /** კვირის model სტრიქონებით (Views.week.page → weeks). */
  function weekModel(p, i, next) {
    const w = p.weeks[i];
    const d = M.dateOf(p, i);
    return {
      i,
      short: `${d.slice(8, 10)}.${d.slice(5, 7)}`,
      long: M.longDate(d),
      past: d < today(),
      next: i === next,
      on: i === weekNo(p),
      miss: missOf(w),
      secs: K.sections(w),
      rows: K.rows(w).map((r) => {
        const names = r.fields.map((f) => M.valOf(w, f)).filter(Boolean);
        const more = names.map((n) => (r.kind ? [] : also(w, n, r)));
        return { ...r, names, left: leftOf(w, r), on: !!P.pick && P.pick.row === r.id, hot: more.map((x) => x.length > 0), also: [...new Set(more.flat())].join(', ') };
      }),
    };
  }
  function step(weeks) {
    if (!canEdit()) return null;
    const st = schedStep(key); // null — განრიგი ჯერ ცარიელია
    return { state: 'none', by: '', id: '', seeId: '', ...st, kind: key, miss: weeks.reduce((n, w) => n + (w.past ? 0 : w.miss), 0), can: !!st && st.state !== 'ok' };
  }
  function menu(p, st) {
    const edit = canEdit();
    return [
      // ტელეფონზე ქვემოთ ერთი ღილაკია — სანამ ადგილები აკლია, დამტკიცება აქედანაა
      weekNarrow.matches && st && st.can && st.miss && { action: 'appr-put', id: key, icon: 'check', label: _t('დამტკიცება, თუმცა ადგილები აკლია') },
      p && weekNarrow.matches && { action: `${pre}-print`, icon: 'print', label: _t('ბეჭდვა') },
      p && { action: `${pre}-xlsx`, icon: 'download', label: 'Excel' },
      edit && { action: `${pre}-new`, icon: 'plus', label: _t('ახალი პერიოდი') },
      edit && p && { action: `${pre}-period`, icon: 'calendar', label: _t('თარიღი და კვირების რაოდენობა') },
      st && st.state !== 'none' && { action: 'appr-del', id: st.id, icon: 'undo', label: _t('დამტკიცების გაუქმება'), danger: true },
    ].filter(Boolean);
  }
  const tabOn = () => P.tab || (canEdit() ? 'week' : 'all');

  function model() {
    const p = period();
    const list = M.periodsOf(cfg());
    const at = list.indexOf(p);
    const next = p ? nextWeek(p) : -1;
    const weeks = p ? p.weeks.map((w, i) => weekModel(p, i, next)) : [];
    const st = p ? step(weeks) : null;
    return {
      pre,
      title: K.title(),
      phone: weekNarrow.matches,
      canEdit: canEdit(),
      noBrothers: !weekBrothers().length,
      tab: tabOn(),
      period: p ? { label: weekNarrow.matches ? `${M.longDate(p.start)} – ${M.longDate(M.endOf(p))}` : M.rangeLabel(p, true), prev: (list[at - 1] || {}).start || '', next: (list[at + 1] || {}).start || '' } : null,
      weeks,
      step: st,
      menu: menu(p, st),
    };
  }

  function render() {
    const box = el();
    if (!box) return;
    if (P.pick && (!period() || !canEdit() || !rowOf(now(), P.pick.row))) closeModal(false);
    const strip = $('.mt-strip', box);
    const x = strip ? strip.scrollLeft : null;
    // გვერდი თავიდან იხატება — კლავიატურით მომუშავეს ადგილი არ უნდა დაეკარგოს
    const a = document.activeElement;
    const focus = a && box.contains(a) && a.dataset.action ? `[data-action="${a.dataset.action}"][data-id="${a.dataset.id || ''}"]` : '';
    box.innerHTML = V.page(model());
    const again = $('.mt-strip', box);
    if (again) {
      if (x !== null) again.scrollLeft = x;
      const on = $('[aria-selected=true]', again);
      if (on.offsetLeft < again.scrollLeft || on.offsetLeft + on.offsetWidth > again.scrollLeft + again.clientWidth) again.scrollLeft = on.offsetLeft - again.offsetLeft - 16;
    }
    const back = focus && $(focus, box);
    if (back) back.focus({ preventScroll: true });
    if (P.pick) picker();
  }

  /* ---------- შენახვა ---------- */
  const save = (next, msg) => act(() => api('PUT', '/api/settings', { [key]: next }), msg);
  /* ცვლილებები რიგრიგობით ინახება: ყოველი შენახვა მთელ განრიგს წერს, ამიტომ მეორე წინას დასრულებას (და ახალ
     state-ს) ელოდება — თორემ ძველი ასლიდან აწყობილი განრიგი წინას გადაფარავდა */
  let queue = Promise.resolve();
  const queued = (fn) => (queue = queue.then(() => fn()).catch(() => {}));
  /** ერთი კვირის შეცვლა. start — პერიოდი, რომელიც ცვლილების მომენტში იყო გახსნილი. → true, თუ ჩაიწერა. */
  const change = (start, i, fn) =>
    queued(() => {
      if (!canEdit()) return false;
      const p = M.periodsOf(cfg()).find((x) => x.start === start);
      const old = p && p.weeks[i];
      if (!old) return false;
      const week = M.cleanWeek(fn(old));
      if (JSON.stringify(week) === JSON.stringify(M.cleanWeek(old))) return true;
      return save(M.put(cfg(), { ...p, weeks: p.weeks.map((w, n) => (n === i ? week : w)) }));
    });
  const put = (start, i, field, value) =>
    change(start, i, (old) => {
      const week = M.cleanWeek(M.setVal(old, field, value));
      return K.fix ? K.fix(week, old, field) : week;
    });
  /** აკრეფილი თემის ან სიმღერის შენახვა ახლავე. */
  function flush() {
    const t = P.text;
    if (!t) return Promise.resolve(true);
    P.text = null;
    clearTimeout(t.timer);
    return put(t.start, t.i, t.field, t.value);
  }
  // სხვა ღილაკზე დაჭერამდე აკრეფილი უნდა ჩაიწეროს: მაგ. „დამტკიცება“ ასლს შენახულიდან იღებს
  document.addEventListener('click', () => P.text && flush(), true);

  /* ---------- სახელის არჩევა ---------- */
  /** შემდეგი ცარიელი სტრიქონი ამ კვირაში: ჯერ ქვემოთ, მერე თავიდან. */
  function nextEmpty(w, id) {
    const rows = K.rows(w);
    const n = rows.findIndex((r) => r.id === id);
    return [...rows.slice(n + 1), ...rows.slice(0, Math.max(0, n))].find((r) => leftOf(w, r)) || null;
  }
  /** ვის როდის ჰქონდა ეს დავალება at თარიღამდე ბოლოს და როდის აქვს მის მერე: Map(სახელი → { last, next }). */
  function history(type, at) {
    const out = new Map();
    for (const p of M.periodsOf(cfg()))
      p.weeks.forEach((w, i) => {
        const d = M.dateOf(p, i);
        if (d === at) return;
        for (const r of K.rows(w)) {
          if (r.type !== type) continue;
          for (const f of r.fields) {
            const k = M.norm(M.valOf(w, f));
            if (!k) continue;
            const h = out.get(k) || { last: '', next: '' };
            if (d < at) h.last = d > h.last ? d : h.last;
            else h.next = !h.next || d < h.next ? d : h.next;
            out.set(k, h);
          }
        }
      });
    return out;
  }
  /** ვინ ჩანს სიაში: ამ კვირაში დაკავებული ბოლოში, დანარჩენებში ზემოთ ის, ვისაც ეს დავალება ყველაზე დიდხანს არ ჰქონია. */
  function people() {
    const p = period();
    const w = now();
    const r = rowOf(w, P.pick.row);
    const q = M.norm(P.pick.q);
    const mine = r.fields.map((f) => M.norm(M.valOf(w, f)));
    const past = history(r.type, M.dateOf(p, P.week));
    const names = r.all ? weekEverybody() : weekBrothers();
    const list = names
      .filter((n) => M.norm(n).includes(q) && !mine.includes(M.norm(n)))
      .map((name) => ({ name, busy: also(w, name, r).join(', '), ...(past.get(M.norm(name)) || { last: '', next: '' }) }))
      .sort((a, b) => !!a.busy - !!b.busy || (a.next || a.last).localeCompare(b.next || b.last))
      .map((x) => ({ ...x, last: x.last && M.longDate(x.last), next: x.next && M.longDate(x.next) }));
    return { list, typed: q && !names.some((n) => M.norm(n) === q) && !mine.includes(q) ? P.pick.q.trim() : '' };
  }
  /** ხსნის არჩევანს ან, თუ უკვე ღიაა, შიგთავსს ცვლის (ფანჯარა ადგილზე რჩება). */
  function picker() {
    const w = now();
    const r = rowOf(w, P.pick.row);
    const nx = nextEmpty(w, r.id);
    const typing = P.text && P.text.field === r.fields[0] ? P.text.value : null;
    const title = `${r.label} · ${M.longDate(M.dateOf(period(), P.week))}`;
    const html = V.picker({
      pre,
      row: { ...r, vals: r.fields.map((f) => (typing !== null ? typing : M.valOf(w, f))) },
      q: P.pick.q,
      did: P.pick.did,
      next: nx && { label: nx.label },
      people: r.kind ? null : people(),
    });
    const phone = weekNarrow.matches;
    const open = $('#wkSheet');
    if (open) {
      if (typing !== null && document.activeElement === $('#wkVal')) return; // ახლა იკრიფება — ტექსტს არ ვეხებით
      $('.modal-head h2', open.closest('.modal')).textContent = title;
      open.innerHTML = html;
      open.closest('.modal-body').scrollTop = 0;
      const first = $('#wkQ, #wkVal', open);
      if (first && (!phone || r.kind)) first.focus({ preventScroll: true });
      return;
    }
    const onClose = () => {
      const id = P.pick && P.pick.row;
      flush();
      P.pick = null;
      $$('.mt-r[aria-current]', el()).forEach((x) => x.removeAttribute('aria-current'));
      const row = id && $(`.mt-r[data-id="${id}"]`, el());
      if (row) row.focus({ preventScroll: true });
    };
    openModal({ title, body: `<div class="sp-sheet tp-sheet mt-sheet" id="wkSheet">${html}</div>`, side: !phone, focus: !phone || !!r.kind, onMount: mount, onClose });
  }
  function mount(m) {
    const typed = (e) => {
      modalTyped = false; // აქ ყველაფერი თავისით ინახება — „შეუნახავი ტექსტის“ გაფრთხილება არ სჭირდება
      if (e.type !== 'input' || !P.pick) return;
      if (e.target.id === 'wkQ') {
        P.pick.q = e.target.value;
        $('#wkPeople').innerHTML = V.people(pre, people());
      }
      if (e.target.id === 'wkVal') {
        if (P.text) clearTimeout(P.text.timer);
        P.text = { start: P.sel, i: P.week, field: rowOf(now(), P.pick.row).fields[0], value: e.target.value, timer: setTimeout(flush, 700) };
      }
    };
    m.addEventListener('input', typed);
    m.addEventListener('change', typed);
    m.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || !/^wk(Q|Val)$/.test(e.target.id)) return;
      e.preventDefault();
      if (e.target.id === 'wkVal') return $(`[data-action="${pre}-next"], [data-action="${pre}-done"]`, m).click();
      const first = $('#wkPeople .sp-row');
      if (first && e.target.value.trim()) first.click();
    });
  }
  function showRow(id, did = null) {
    if (!canEdit() || !period() || !rowOf(now(), id)) return;
    P.pick = { row: id, q: '', did };
    render();
  }
  async function choose(name) {
    if (!P.pick || P.busy || Date.now() < P.readyAt) return;
    const k = P.pick;
    const w = now();
    const r = rowOf(w, k.row);
    const free = r.fields.find((f) => !M.valOf(w, f));
    P.busy = true;
    const ok = await put(P.sel, P.week, free || r.fields[0], name);
    P.busy = false;
    if (!ok || P.pick !== k) return;
    k.q = '';
    P.readyAt = Date.now() + 350;
    const w2 = now();
    if (r.fields.some((f) => !M.valOf(w2, f))) return picker(); // წყვილი: მეორესაც აქვე ვირჩევთ
    const nx = free && nextEmpty(w2, r.id);
    if (nx) return showRow(nx.id, { id: r.id, label: r.label, names: r.fields.map((f) => M.valOf(w2, f)).join(', ') });
    closeModal(false);
    if (!missOf(w2)) toast(_t('ეს კვირა შევსებულია'));
  }
  const openWeek = (i) => {
    if (P.pick) closeModal(false);
    P.week = Number(i) || 0;
    P.tab = 'week';
  };

  function periodForm(isNew) {
    const cur = isNew ? null : period();
    const draft = cur || M.nextPeriod(cfg(), today());
    openModal({
      title: isNew ? _t('ახალი პერიოდი') : _t('პერიოდი'),
      body: V.form({ isNew, start: draft.start, weeks: draft.weeks.length, max: M.MAX_WEEKS, canDelete: !isNew }),
      onMount(m) {
        const form = $('#wkForm', m);
        form.addEventListener('click', async (e) => {
          if (!e.target.closest('[data-wkf="delete"]')) return;
          const ok = await confirmDialog(_t('პერიოდი {range} წაიშლება ყველა ჩანაწერით. გავაგრძელო?', { range: M.rangeLabel(cur, true) }), { okLabel: _t('პერიოდის წაშლა'), danger: true });
          if (!ok) return;
          const saved = await save(M.remove(cfg(), cur.start), _t('პერიოდი წაიშალა'));
          if (saved) closeModal(false);
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const start = String(fd.get('start') || '');
          if (!M.validDate(start)) return toast(_t('მიუთითეთ პირველი შეხვედრის თარიღი'), 'error');
          if (M.periodsOf(cfg()).some((x) => x.start === start && (!cur || x.start !== cur.start))) return toast(_t('ამ თარიღით პერიოდი უკვე არის'), 'error');
          const next = M.resize({ start, weeks: cur ? cur.weeks : [] }, fd.get('weeks'));
          const clash = M.overlaps(cfg(), next, cur ? cur.start : undefined);
          if (clash) return toast(_t('ეს კვირები უკვე სხვა პერიოდშია ({range}). შეცვალეთ თარიღი ან კვირების რაოდენობა.', { range: M.rangeLabel(clash, true) }), 'error');
          const lost = cur ? cur.weeks.slice(next.weeks.length).filter(M.filled).length : 0;
          if (lost && !(await confirmDialog(_t('ბოლო {n} კვირის ჩანაწერები წაიშლება. გავაგრძელო?', { n: lost }), { okLabel: _t('შენახვა'), danger: true }))) return;
          const saved = await save(M.put(cfg(), next, cur ? cur.start : undefined), isNew ? _t('პერიოდი შეიქმნა') : undefined);
          if (!saved) return;
          P.sel = start;
          P.week = null;
          closeModal(false);
          render();
        });
      },
    });
  }

  const acts = {
    new: () => canEdit() && periodForm(true),
    period: () => canEdit() && period() && periodForm(false),
    menu: () => terrMenuModal(_t('მოქმედებები'), model().menu),
    open: (start) => {
      if (P.pick) closeModal(false);
      P.sel = start;
      P.week = null;
      render();
    },
    tab: (id) => {
      if (P.pick) closeModal(false);
      P.tab = id;
      render();
    },
    week: (i) => {
      openWeek(i);
      render();
    },
    // მთლიანი ცხრილიდან: „კვირა|სტრიქონი“; სტრიქონის გარეშე მხოლოდ კვირა იხსნება
    go: (id) => {
      const [i, row] = String(id).split('|');
      openWeek(i);
      if (row && canEdit()) showRow(row);
      else render();
      window.scrollTo(0, 0);
    },
    pick: (id) => showRow(id),
    name: (name) => choose(name),
    off: (field) => P.pick && put(P.sel, P.week, field, ''),
    next: async () => {
      await flush();
      await queue;
      const nx = P.pick && nextEmpty(now(), P.pick.row);
      if (nx) showRow(nx.id);
      else closeModal(false);
    },
    done: () => closeModal(false),
    fill: () => {
      const p = period();
      if (!p || !canEdit()) return;
      const open = (i) => p.weeks[i] && M.dateOf(p, i) >= today() && missOf(p.weeks[i]) > 0;
      const i = tabOn() === 'week' && open(weekNo(p)) ? weekNo(p) : p.weeks.findIndex((w, n) => open(n));
      if (i < 0) return;
      openWeek(i);
      showRow(nextEmpty(p.weeks[i], '').id);
    },
    // ახლახან აკრეფილიც რომ მოხვდეს, ჯერ რიგი უნდა დაიცალოს
    print: () => queued(() => period() && printHtml(K.paper(period()))),
    view: () => {
      if (P.pick) closeModal(false);
      queued(() => {
        const p = period();
        if (p) paperView({ title: `${K.title()} — ${M.rangeLabel(p, true)}`, html: K.paper(p), file: `${K.title()} ${p.start}`, sheets: () => [M.sheet(p, { congregationName: state.settings.congregationName })] });
      });
    },
    xlsx: () => queued(() => period() && saveXlsx([M.sheet(period(), { congregationName: state.settings.congregationName })], K.title())),
  };
  // სტრიქონები, რომელთა რაოდენობა და ხანგრძლივობა იცვლება (შუა კვირა)
  if (K.add)
    Object.assign(acts, {
      add: async (sec) => {
        if (!period() || !canEdit()) return;
        if (P.pick) closeModal(false);
        const before = new Set(K.rows(now()).map((r) => r.id));
        if (!(await change(P.sel, P.week, (w) => K.add(w, sec)))) return;
        const fresh = K.rows(now()).find((r) => !before.has(r.id));
        if (fresh) showRow(fresh.id);
      },
      min: (n) => {
        const id = P.pick && P.pick.row;
        if (id) change(P.sel, P.week, (w) => (rowOf(w, id) ? K.setMin(w, id, rowOf(w, id).min + Number(n)) : w));
      },
      del: async () => {
        const id = P.pick && P.pick.row;
        if (!id) return;
        const { sel, week } = P;
        const w = now();
        const names = rowOf(w, id).fields.map((f) => M.valOf(w, f)).filter(Boolean);
        closeModal(false);
        if (names.length && !(await confirmDialog(_t('სტრიქონი წაიშლება სახელთან ერთად: {names}. გავაგრძელო?', { names: names.join(', ') }), { okLabel: _t('სტრიქონის წაშლა'), danger: true }))) return;
        if (await change(sel, week, (x) => K.del(x, id))) toast(_t('სტრიქონი წაიშალა'));
      },
    });

  weekNarrow.addEventListener('change', () => {
    if (view !== key) return;
    if (P.pick) closeModal(false);
    render();
  });
  return Object.assign(P, { canEdit, period, model, render, put, queued, actions: Object.fromEntries(Object.entries(acts).map(([k, fn]) => [`${pre}-${k}`, fn])) });
}
