'use strict';
/* ქაღალდის ფურცლიდან გაცემის ისტორიის შემოტანა: ფოტო → Gemini (კრების საკუთარი გასაღებით, პირდაპირ ბრაუზერიდან)
   → ცხრილი წევრების სიასთან შედარებით → გადამოწმება → შემოტანა (POST /api/assignments/import). */

const PAPER_KEY = 'ubnebi.geminiKey';
const PAPER_NAMES = 'ubnebi.geminiNames';
// ფურცელზე წაკითხული სახელი → წევრი, რომელიც გადამმოწმებელმა დაადასტურა (შემდეგ ფურცელზე თავად ემთხვევა)
const PAPER_ALIASES = 'ubnebi.paperAliases';
// უახლესიდან ძველისკენ; დატვირთულია (503) ან არ არის (404) — შემდეგს ვცდით
const PAPER_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-flash-latest', 'gemini-3-flash-preview'];

const paperStore = {
  get key() {
    try {
      return localStorage.getItem(PAPER_KEY) || '';
    } catch (e) {
      return '';
    }
  },
  set key(v) {
    try {
      if (v) localStorage.setItem(PAPER_KEY, v);
      else localStorage.removeItem(PAPER_KEY);
    } catch (e) {
      /* პირადი რეჟიმი */
    }
  },
  get names() {
    try {
      return localStorage.getItem(PAPER_NAMES) === '1';
    } catch (e) {
      return false;
    }
  },
  set names(v) {
    try {
      localStorage.setItem(PAPER_NAMES, v ? '1' : '0');
    } catch (e) {
      /* */
    }
  },
  get aliases() {
    try {
      return JSON.parse(localStorage.getItem(PAPER_ALIASES) || '{}') || {};
    } catch (e) {
      return {};
    }
  },
  set aliases(v) {
    try {
      localStorage.setItem(PAPER_ALIASES, JSON.stringify(v));
    } catch (e) {
      /* */
    }
  },
};

/** ფოტოს შემცირება (გრძელი მხარე ≤ 2400px) და base64 JPEG. */
async function paperImageData(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.88));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function paperGemini(file, { signal, onModel }) {
  const PI = Ubnebi.paperImport;
  const data = await paperImageData(file);
  const names = paperStore.names ? state.members.map((m) => m.name).filter(Boolean) : [];
  const body = JSON.stringify({
    contents: [{ parts: [{ text: PI.aiPrompt(names, state.today || Ubnebi.dates.localDate()) }, { inline_data: { mime_type: 'image/jpeg', data } }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0 },
  });
  let lastErr = null;
  for (const model of PAPER_MODELS) {
    onModel(model);
    let res;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': paperStore.key },
        body,
        signal,
      });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      lastErr = new Error(_t('Google-თან კავშირი ვერ დამყარდა'));
      continue;
    }
    const j = await res.json().catch(() => ({}));
    if (res.ok) {
      const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
      return PI.parseAiJson(parts.map((p) => p.text || '').join(''));
    }
    const msg = (j.error && j.error.message) || res.statusText;
    if (res.status === 400 || res.status === 401 || res.status === 403) throw new Error(_t('Gemini-მ გასაღები არ მიიღო: {msg}', { msg }));
    lastErr = new Error(res.status === 429 ? _t('Gemini-ის უფასო ლიმიტი ამოიწურა — სცადეთ მოგვიანებით') : _t('Gemini დატვირთულია — სცადეთ რამდენიმე წუთში'));
  }
  throw lastErr || new Error(_t('Gemini ვერ წაიკითხა'));
}

function paperImportForm() {
  const PI = window.Ubnebi && Ubnebi.paperImport;
  if (!PI) return toast(_t('მოდული ვერ ჩაიტვირთა'), 'error');
  const today = state.today || Ubnebi.dates.localDate();
  const territories = [...state.territories]
    .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }))
    .map((t) => ({ id: t.id, number: String(t.number), label: t.name ? `№${t.number} · ${t.name}` : `№${t.number}` }));
  const members = [...state.members].sort((a, b) => a.name.localeCompare(b.name)).map((m) => ({ id: m.id, name: m.name, active: m.active !== false }));
  let rows = [];
  let file = null;
  let abort = null;
  let timer = null;

  const terrByNumber = (n) => (PI.findTerritory(n, territories) || {}).id || '';
  const aliases = paperStore.aliases;
  const fromAi = (x) => {
    const m = PI.matchMember(x.name, members);
    const learned = aliases[PI.normName(x.name)];
    const person = learned && members.some((mm) => mm.id === learned)
      ? { kind: 'member', memberId: learned, confirmed: true }
      : m.status === 'ok'
        ? { kind: 'member', memberId: m.memberId, confirmed: true }
        : m.status === 'maybe'
          ? { kind: 'member', memberId: m.memberId, confirmed: false }
          : { kind: x.name ? 'new' : 'member', memberId: null, name: x.name, confirmed: false };
    return {
      territoryId: terrByNumber(x.territory),
      readTerritory: x.territory ? `№${x.territory}` : '',
      readName: x.name,
      note: x.note,
      person,
      candidates: m.candidates.map((c) => ({ id: c.id, name: c.name })),
      assigned: x.assigned,
      returned: x.returned,
    };
  };
  const blankRow = (prev) => ({
    territoryId: prev ? prev.territoryId : '',
    readTerritory: '',
    readName: '',
    note: '',
    person: { kind: 'member', memberId: null },
    candidates: [],
    assigned: '',
    returned: '',
  });

  openModal({
    title: _t('ისტორიის შემოტანა ქაღალდიდან'),
    wide: true,
    body: Views.paper.form({ hasKey: !!paperStore.key, sendNames: paperStore.names, keyHint: paperStore.key ? `${paperStore.key.slice(0, 4)}…${paperStore.key.slice(-4)}` : '' }),
    onClose: () => {
      if (abort) abort.abort();
      clearInterval(timer);
    },
    onMount(el) {
      const statusEl = $('#paperStatus', el);
      const tableEl = $('#paperTable', el);
      const readBtn = $('#paperRead', el);
      const submit = $('#paperSubmit', el);
      const summaryEl = $('#paperSummary', el);
      const photoBox = $('#paperPhoto', el);

      const syncReadBtn = () => (readBtn.disabled = !file || !paperStore.key || !!abort);
      const setStatus = (html, kind) => {
        statusEl.className = `paper__status${kind ? ` paper__status--${kind}` : ''}`;
        statusEl.innerHTML = html;
      };

      const issuesOf = (overlaps) => {
        const stale = PI.staleOpen(rows, today);
        return rows.map((r, i) => {
          let iss = PI.checkRow(r, { today });
          if (stale.has(i)) iss = iss.filter((x) => x.code !== 'open').concat({ level: 'error', code: 'stale' });
          else if (overlaps.has(i)) iss.push({ level: 'warn', code: 'overlap' });
          // დაუბრუნებელი ჩანაწერი, მაშინ როცა უბანი პროგრამაში უკვე გაცემულია — ვერ შემოვა
          const t = r.territoryId && state.territories.find((x) => x.id === r.territoryId);
          // (ზუსტად ის გაცემა კი უბრალოდ გამოიტოვება; და თუ მის დაბრუნებას ეს ფურცელი იძლევა — თავისუფალია)
          const isCurrent = (x) =>
            t.current.assignedAt === PI.parseDate(x.assigned, today) &&
            (x.person.kind === 'member' ? x.person.memberId === t.current.memberId : PI.normName(x.person.name) === PI.normName(t.current.memberName));
          const freed = t && t.current && rows.some((x) => x.territoryId === t.id && x.person.kind !== 'skip' && x.returned && isCurrent(x));
          if (r.person.kind !== 'skip' && t && t.current && !r.returned && !freed && !isCurrent(r)) iss.push({ level: 'error', code: 'busy' });
          // „მსგავსი“ — რეცენზენტმა უნდა დაადასტუროს
          return iss.map((x) => (x.code === 'confirm' || x.code === 'unknown' ? { ...x, level: 'error' } : x));
        });
      };
      const render = () => {
        const overlaps = PI.checkOverlaps(rows, today);
        const issues = issuesOf(overlaps);
        tableEl.innerHTML = Views.paper.table({ territories, members, rows: rows.map((r, i) => ({ ...r, issues: issues[i] })) });
        const sum = { ok: 0, warn: 0, err: 0, skip: 0 };
        rows.forEach((r, i) => {
          if (r.person.kind === 'skip') sum.skip++;
          else if (issues[i].some((x) => x.level === 'error')) sum.err++;
          else if (issues[i].length) sum.warn++;
          else sum.ok++;
        });
        summaryEl.innerHTML = rows.length ? Views.paper.summary(sum) : '';
        submit.disabled = !!sum.err || !(sum.ok + sum.warn);
        submit.innerHTML = `${ico('save')}${_t('შემოტანა ({n})', { n: sum.ok + sum.warn })}`;
      };

      /* ---- ფოტო ---- */
      $('#paperFile', el).addEventListener('change', (e) => {
        file = e.target.files[0] || null;
        $('.paper__thumb', photoBox)?.remove();
        if (file) {
          const img = document.createElement('img');
          img.className = 'paper__thumb';
          img.alt = _t('ფურცლის ფოტო');
          img.src = URL.createObjectURL(file);
          img.addEventListener('click', () => img.classList.toggle('is-big'));
          photoBox.appendChild(img);
        }
        syncReadBtn();
        if (file && !paperStore.key) setStatus(_t('ფოტოს წასაკითხად ჩასვით Gemini-ის გასაღები ქვემოთ — ან შეავსეთ ხელით, ფოტოს ყურებით.'), 'info');
      });

      /* ---- გასაღები ---- */
      $('#paperKeySave', el).addEventListener('click', () => {
        const v = $('#paperKey', el).value.trim();
        if (!v) return toast(_t('ჩასვით გასაღები'), 'error');
        paperStore.key = v;
        $('#paperKey', el).value = '';
        $('#paperKey', el).placeholder = `${v.slice(0, 4)}…${v.slice(-4)}`;
        $('.paper__key', el).open = false;
        $('.paper__key summary', el).lastChild.textContent = _t('Gemini-ის გასაღები შენახულია ამ მოწყობილობაზე');
        syncReadBtn();
        toast(_t('გასაღები შენახულია ამ მოწყობილობაზე'));
      });
      $('#paperKeyDel', el)?.addEventListener('click', () => {
        paperStore.key = '';
        $('#paperKeyDel', el).remove();
        $('#paperKey', el).placeholder = 'AIza… / AQ.…';
        syncReadBtn();
        toast(_t('გასაღები წაიშალა'));
      });
      $('#paperNames', el).addEventListener('change', (e) => (paperStore.names = e.target.checked));

      /* ---- წაკითხვა ---- */
      readBtn.addEventListener('click', async () => {
        if (!file || !paperStore.key) return;
        abort = new AbortController();
        syncReadBtn();
        const t0 = Date.now();
        let model = '';
        const tick = () => setStatus(`<span class="spinner"></span> ${esc(_t('Gemini კითხულობს ფურცელს ({model}) — {s} წმ. ჩვეულებრივ 1–3 წუთი სჭირდება.', { model, s: Math.round((Date.now() - t0) / 1000) }))}`, 'info');
        timer = setInterval(tick, 1000);
        try {
          const got = await paperGemini(file, {
            signal: abort.signal,
            onModel: (m) => {
              model = m;
              tick();
            },
          });
          if (!got.length) throw new Error(_t('ფურცელზე ჩანაწერები ვერ მოიძებნა'));
          // ფერადი ხაზის ზემოთ — არქივი, არ შემოგვაქვს
          const cur = got.filter((x) => !x.archive);
          const archived = got.length - cur.length;
          rows = rows.filter((r) => r.readName || r.assigned || r.returned).concat(cur.map(fromAi));
          markModalDirty(); // ამოკითხული ცხრილი შემთხვევით არ უნდა დაიკარგოს
          const need = rows.filter((r) => r.person.confirmed === false).length;
          setStatus(
            `${ico('check')} ${esc(_t('წაკითხულია {n} ჩანაწერი. შეამოწმეთ თითოეული ფოტოსთან შედარებით; {need} საჭიროებს თქვენს გადაწყვეტილებას.', { n: cur.length, need }))}${
              archived ? ' ' + esc(_t('ხაზის ზემოთ {n} ჩანაწერი არქივია და გამოტოვებულია.', { n: archived })) : ''
            }`,
            'ok'
          );
          render();
        } catch (e) {
          if (e.name !== 'AbortError') setStatus(`${ico('error')} ${esc(e.message)}`, 'err');
        } finally {
          clearInterval(timer);
          abort = null;
          syncReadBtn();
        }
      });

      $('#paperManual', el).addEventListener('click', () => {
        rows.push(blankRow(rows[rows.length - 1]));
        render();
        const trs = $$('tbody tr', tableEl);
        trs[trs.length - 1]?.querySelector('select')?.focus();
      });

      /* ---- ცხრილის რედაქტირება ---- */
      const rowOf = (t) => {
        const tr = t.closest('tr[data-i]');
        return tr ? Number(tr.dataset.i) : -1;
      };
      /** ერთი სახელის გადაწყვეტილება — იგივე წაკითხულ სახელიან ყველა სტრიქონზე, რომელიც ჯერ არ დასტურდება. */
      const applyToSame = (i, person) => {
        const k = PI.groupKey(rows[i].readName);
        rows.forEach((r, j) => {
          if (j === i || !k || PI.groupKey(r.readName) !== k) return;
          if (r.person.kind === 'member' && r.person.confirmed !== false && r.person.memberId) return;
          r.person = { ...person };
        });
      };
      tableEl.addEventListener('change', (e) => {
        const i = rowOf(e.target);
        if (i < 0) return;
        const f = e.target.dataset.f;
        const r = rows[i];
        if (f === 'territoryId') r.territoryId = e.target.value;
        else if (f === 'assigned' || f === 'returned') r[f] = e.target.value.trim();
        else if (f === 'newName') {
          r.person = { kind: 'new', name: e.target.value.trim(), confirmed: true };
          applyToSame(i, r.person);
        } else if (f === 'person') {
          const v = e.target.value;
          r.person = v === 'new' ? { kind: 'new', name: r.person.name || r.readName, confirmed: true } : v === 'skip' ? { kind: 'skip' } : { kind: 'member', memberId: v.slice(2), confirmed: true };
          applyToSame(i, r.person);
        }
        render();
      });
      // თარიღი: „150317“ → „15.03.17“ ველიდან გასვლისას
      tableEl.addEventListener(
        'blur',
        (e) => {
          const f = e.target.dataset && e.target.dataset.f;
          if (f !== 'assigned' && f !== 'returned') return;
          const v = e.target.value.trim();
          if (/^\d{6}$/.test(v)) e.target.value = `${v.slice(0, 2)}.${v.slice(2, 4)}.${v.slice(4)}`;
        },
        true
      );
      tableEl.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if (btn.id === 'paperAddRow') {
          rows.push(blankRow(rows[rows.length - 1]));
          return render();
        }
        const i = rowOf(btn);
        if (i < 0) return;
        if (btn.hasAttribute('data-del')) rows.splice(i, 1);
        else if (btn.hasAttribute('data-confirm')) {
          rows[i].person.confirmed = true;
          applyToSame(i, rows[i].person);
        }
        render();
      });

      /* ---- შემოტანა ---- */
      submit.addEventListener('click', async () => {
        const payload = rows
          .filter((r) => r.person.kind !== 'skip')
          .map((r) => ({
            territoryId: r.territoryId,
            memberId: r.person.kind === 'member' ? r.person.memberId : undefined,
            newName: r.person.kind === 'new' ? r.person.name : undefined,
            assignedAt: PI.parseDate(r.assigned, today),
            returnedAt: r.returned ? PI.parseDate(r.returned, today) : null,
            notes: r.note ? _t('ქაღალდიდან: {note}', { note: r.note }) : _t('ქაღალდიდან'),
          }));
        submit.disabled = true;
        let res = null;
        const ok = await act(async () => {
          res = await api('POST', '/api/assignments/import', { rows: payload });
        });
        if (ok && res) {
          // დადასტურებული სახელები ვიმახსოვრებთ: იგივე ხელწერა შემდეგ ფურცელზე თავად დაემთხვევა
          const learned = paperStore.aliases;
          for (const r of rows) if (r.readName && r.person.kind === 'member' && r.person.memberId && r.person.confirmed !== false) learned[PI.normName(r.readName)] = r.person.memberId;
          paperStore.aliases = learned;
          closeModal(false);
          toast(
            _t('შემოვიდა {added} ჩანაწერი{skipped}{members}', {
              added: res.added + (res.updated ? _t(' (+{n} დაბრუნება)', { n: res.updated }) : ''),
              skipped: res.skipped ? _t(', {n} უკვე იყო', { n: res.skipped }) : '',
              members: res.newMembers ? _t(', {n} ახალი მაუწყებელი', { n: res.newMembers }) : '',
            })
          );
        } else submit.disabled = false;
      });
    },
  });
}
