'use strict';
/* უბნების მენეჯერი — ფინანსების ყოველთვიური განცხადება: გვერდი, ფორმა, ბეჭდვა.
   რიცხვები ხელით იწერება მზა ანგარიშიდან (settings.finance; იხ. src/finance.js). */

let finPick = ''; // არჩეული თვე ('YYYY-MM-01'); '' — გამოსაცხადებელი

const finCfg = () => state.settings.finance || { months: [] };
const finCanEdit = () => !isViewer() && can('finance');
/** „9 დეკემბერი“ ან „8–14 დეკემბერი“, თუ შეხვედრის დღე უცნობია. */
const finWhen = (w) => (w.from === w.to ? Ubnebi.meetings.longDate(w.from) : `${+w.from.slice(8, 10)}–${Ubnebi.meetings.longDate(w.to)}`);
/** თვე, რომელიც გვერდზეა გახსნილი; null — რიცხვები ჯერ არ წერია. */
const finMonth = () => Ubnebi.finance.get(finCfg(), finPick || Ubnebi.finance.dueMonth(todayNow()));
/** თვის დამტკიცების მდგომარეობა: 'none' | 'changed' | 'ok'. */
const finState = (m) => Ubnebi.schedules.status(Ubnebi.schedules.itemsOf(state.settings.approvedFinance), Ubnebi.schedules.ofFinance(m)).state;
/** განცხადება მოკლეა — დიდი შრიფტი, რომ დგომისას იკითხებოდეს. */
const FIN_FIT = { pt: 16, landscape: false, fits: true, pages: 1, wrap: false, stretch: 1 };
const finPaper = (m, congregationName = state.settings.congregationName || '') => Views.finance.paper({ congregationName, parts: Ubnebi.finance.parts(m) });
const finSave = (cfg, msg) => act(() => api('PUT', '/api/settings', { finance: cfg }), msg);

/** ნაშთი წინა თვეს თუ არ ემთხვევა — გასაფრთხილებელი ტექსტი, თორემ ''. */
function finMismatch(start, income, expense, balance) {
  const F = Ubnebi.finance;
  const want = F.expected(finCfg(), start, income, expense);
  if (want === null || balance === null || want === balance) return '';
  return _t('წინა თვის ნაშთით {want} უნდა დარჩეს, წერია {balance}. გადაამოწმეთ რიცხვები.', { want: F.money(want), balance: F.money(balance) });
}

function finModel() {
  const F = Ubnebi.finance;
  const today = todayNow();
  const start = finPick || F.dueMonth(today);
  const m = F.get(finCfg(), start);
  const w = F.when(start, state.settings.midweek);
  return {
    canEdit: finCanEdit(),
    congregationName: state.settings.congregationName || '',
    step: m ? schedStep('finance') : null,
    warn: m ? finMismatch(start, m.income, m.expense, m.balance) : '',
    cur: {
      id: start,
      label: F.label(start),
      has: !!m,
      parts: m ? F.parts(m) : [],
      when: finWhen(w),
      late: today > (m ? w.late : w.to),
      announced: m && m.announced ? fmtDate(m.announced) : '',
    },
    months: [...F.monthsOf(finCfg())].reverse().map((x) => ({
      id: x.start,
      label: F.label(x.start),
      income: F.money(x.income),
      expense: F.money(x.expense),
      balance: F.money(x.balance),
      announced: x.announced ? fmtDate(x.announced) : '',
      on: x.start === start,
    })),
  };
}

function renderFinance() {
  const el = $('#view-finance');
  if (el) el.innerHTML = Views.finance.page(finModel());
}

/** start — თვე; '' — ახალი, ფორმაში ირჩევა ბოლო 12 შეუვსებელიდან. */
function finForm(start) {
  const F = Ubnebi.finance;
  if (!finCanEdit()) return;
  const m = start ? F.get(finCfg(), start) : null;
  let months = null;
  if (!start) {
    const last = F.dueMonth(todayNow());
    // მიმდინარე თვეც: ანგარიში ზოგჯერ თვის ბოლო დღესვე დგება
    months = Array.from({ length: 13 }, (_, i) => F.shift(last, 1 - i)).filter((s) => !F.get(finCfg(), s)).map((s) => ({ id: s, label: F.label(s) }));
    if (!months.length) return toast(_t('ბოლო თვეები უკვე შევსებულია'));
  }
  openModal({
    title: start ? F.label(start) : _t('სხვა თვე'),
    body: Views.finance.form({ months, income: m ? F.plain(m.income) : '', expense: m ? F.plain(m.expense) : '', balance: m ? F.plain(m.balance) : '', canDelete: !!m }),
    onMount(el) {
      const form = $('#finForm', el);
      const check = $('#finCheck', el);
      const read = () => ({ start: start || form.elements.start.value, income: F.parse(form.elements.income.value), expense: F.parse(form.elements.expense.value), balance: F.parse(form.elements.balance.value) });
      const show = () => {
        const v = read();
        const want = F.expected(finCfg(), v.start, v.income, v.expense);
        const bad = finMismatch(v.start, v.income, v.expense, v.balance);
        check.textContent = bad || (want === null ? '' : v.balance === null ? _t('წინა თვის ნაშთით უნდა დარჩეს {want}.', { want: F.money(want) }) : _t('წინა თვის ნაშთს ემთხვევა.'));
        check.classList.toggle('fin-warn', !!bad);
      };
      form.addEventListener('input', show);
      form.addEventListener('change', show);
      show();
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const v = read();
        if (v.income === null || v.income < 0 || v.expense === null || v.expense < 0 || v.balance === null) return toast(_t('რიცხვი ასე ჩაწერეთ: 252.00'), 'error');
        // თვე თავიდან იკითხება: სანამ ფორმა ღია იყო, სინქრონიზაციას შეეძლო მისი შეცვლა
        const old = F.get(finCfg(), v.start);
        const ok = await finSave(F.put(finCfg(), { ...v, announced: old ? old.announced : '' }), _t('შენახულია'));
        if (!ok) return;
        finPick = v.start;
        closeModal(false);
        renderFinance();
      });
      const del = $('#finDelete', el);
      if (del)
        del.addEventListener('click', async () => {
          if (!(await confirmDialog(_t('წაიშალოს {month}?', { month: F.label(start) }), { okLabel: _t('წაშლა'), danger: true }))) return;
          // დამტკიცებული ასლიც: წაშლილი თვე სხვებთან აღარ უნდა ჩანდეს
          const ok = state.settings.approvedFinance;
          const body = { finance: F.remove(finCfg(), start), ...(ok ? { approvedFinance: Ubnebi.schedules.remove(ok, start) } : {}) };
          if (!(await act(() => api('PUT', '/api/settings', body), _t('წაიშალა')))) return;
          finPick = '';
          closeModal(false);
          renderFinance();
        });
    },
  });
}

const finMark = async (start, date) => {
  const F = Ubnebi.finance;
  const m = F.get(finCfg(), start);
  if (!m || !finCanEdit()) return;
  finPick = start; // მონიშვნის მერე იგივე თვე რჩება ღია
  await finSave(F.put(finCfg(), { ...m, announced: date }), date ? _t('მონიშნულია: გამოცხადდა') : _t('მონიშვნა მოიხსნა'));
};

const financeActions = {
  'fin-open': (id) => {
    finPick = id;
    renderFinance();
    window.scrollTo(0, 0);
  },
  'fin-add': () => finForm(''),
  'fin-edit': (id) => finForm(id),
  'fin-done': (id) => finMark(id, todayNow()),
  'fin-undone': (id) => finMark(id, ''),
  /** ფურცელი სურათად: ჩასასმელად ჩატში. თუ ბრაუზერი ბუფერში სურათს არ უშვებს — ჩამოიტვირთება. */
  'fin-copy': async (id) => {
    const m = Ubnebi.finance.get(finCfg(), id);
    if (!m) return;
    const image = paperImage(finPaper(m), FIN_FIT, true).then((r) => r.blob);
    try {
      if (await copyImageFile(image)) return toast(_t('სურათი დაკოპირდა — ჩასვით ჩატში'));
      saveFile(await image, `${_t('ფინანსები')} ${m.start.slice(0, 7)}.png`, 'image/png');
      toast(_t('სურათი ჩამოიტვირთა'));
    } catch (e) {
      toast(e.message, 'error');
    }
  },
  'fin-print': (id) => {
    const m = Ubnebi.finance.get(finCfg(), id);
    if (m) printHtml(finPaper(m), FIN_FIT);
  },
};
