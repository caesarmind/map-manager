/* ქაღალდის ჩანაწერებიდან (უბნების განაწილების ფურცელი) გაცემის ისტორიის შემოტანა:
   თარიღების გარჩევა, სახელების შედარება წევრების სიასთან, სტრიქონების შემოწმება.
   მუშაობს Node-შიც (ტესტები) და ბრაუზერშიც (window.Ubnebi.paperImport). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).paperImport = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');

  /** „15.03.17“, „15-03-2017“, „150317“, „5.3.17“ → '2017-03-15'; ვერ გაირჩა → null. ორნიშნა წელი: 20XX (მომავალში თუ გადის — 19XX). */
  function parseDate(s, todayIso) {
    const t = String(s || '').trim();
    if (!t) return null;
    let d, m, y;
    let x = t.match(/^(\d{1,2})\s*[.,\-/ ]\s*(\d{1,2})\s*[.,\-/ ]\s*(\d{2}|\d{4})$/);
    if (x) [, d, m, y] = x;
    else if ((x = t.match(/^(\d{2})(\d{2})(\d{2}|\d{4})$/))) [, d, m, y] = x;
    else if ((x = t.match(/^(\d{4})-(\d{2})-(\d{2})$/))) [, y, m, d] = x;
    else return null;
    d = Number(d);
    m = Number(m);
    y = Number(y);
    if (y < 100) {
      const nowY = Number(String(todayIso || new Date().toISOString()).slice(0, 4));
      y += 2000;
      if (y > nowY + 1) y -= 100;
    }
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const iso = `${y}-${pad(m)}-${pad(d)}`;
    const dt = new Date(`${iso}T00:00:00Z`);
    if (dt.getUTCDate() !== d) return null; // 31.02 და მისთ.
    return iso;
  }

  const normName = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[.,;:'"„“”()\-–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  /** ლევენშტეინის მსგავსება 0..1 */
  function sim(a, b) {
    if (a === b) return 1;
    if (!a || !b) return 0;
    const m = a.length;
    const n = b.length;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return 1 - prev[n] / Math.max(m, n);
  }

  /** სიტყვის მსგავსება: შემოკლება („აკობ“ ↔ „აკობია“, „ლ“ ↔ „ლელა“) თითქმის დამთხვევაა. */
  function wordSim(a, b) {
    if (a === b) return 1;
    const [s, l] = a.length <= b.length ? [a, b] : [b, a];
    if (s.length >= 1 && l.startsWith(s)) return s.length === 1 ? 0.75 : Math.max(0.85, sim(a, b));
    return sim(a, b);
  }

  /** ორი სახელის მსგავსება 0..1: სიტყვები წყვილ-წყვილად (რიგი არ აქვს მნიშვნელობა — „გვარი სახელი“ ჩანაწერებშიც ხდება). */
  function nameScore(read, full) {
    const A = normName(read).split(' ').filter(Boolean);
    const B = normName(full).split(' ').filter(Boolean);
    if (!A.length || !B.length) return 0;
    if (A.join(' ') === B.join(' ')) return 1;
    const pairScore = (a, b) => {
      // ერთი სიტყვა (მხოლოდ სახელი ან გვარი) — დიდი ალბათობით „მსგავსი“, არა „დამთხვეული“
      if (a.length === 1 || b.length === 1) return Math.max(...b.map((w) => wordSim(a[0], w)), ...a.map((w) => wordSim(w, b[0]))) * 0.7;
      const straight = (wordSim(a[0], b[0]) + wordSim(a[a.length - 1], b[b.length - 1])) / 2;
      const crossed = (wordSim(a[0], b[b.length - 1]) + wordSim(a[a.length - 1], b[0])) / 2;
      return Math.max(straight, crossed * 0.95);
    };
    return pairScore(A, B);
  }

  /**
   * უსიტყვოდ მისაღები მხოლოდ ზუსტი სახელი ან მისი შემოკლებაა. ერთი ასოთი განსხვავებული სახელი ხშირად სხვა
   * ადამიანია (თამარ/თამაზ, ნანა/ნინა, ბერიძე/ბერაძე), ამიტომ ის „მსგავსია“ და ადამიანმა უნდა დაადასტუროს.
   * სახელის დასაწყისი შემოკლებად ითვლება, თუ ერთი ასოა ან წერტილით წერია (ლია ≠ ლიანა); გვარის — ყოველთვის.
   */
  function sureName(read, full) {
    const B = normName(full).split(' ').filter(Boolean);
    const A = normName(read).split(' ').filter(Boolean);
    if (A.join(' ') === B.join(' ')) return true;
    if (A.length < 2 || B.length < 2) return false;
    const dotted = (w) => String(read).toLowerCase().includes(`${w}.`);
    const first = (r, f) => r === f || (f.startsWith(r) && (r.length === 1 || dotted(r)));
    const last = (r, f) => r === f || f.startsWith(r);
    const a0 = A[0];
    const a1 = A[A.length - 1];
    const b0 = B[0];
    const b1 = B[B.length - 1];
    return (first(a0, b0) && last(a1, b1)) || (first(a1, b0) && last(a0, b1));
  }

  /**
   * წაკითხული სახელის შედარება წევრებთან.
   * → { status: 'ok' | 'maybe' | 'none', memberId, candidates: [{ id, name, score }] }
   */
  function matchMember(read, members) {
    const scored = (members || [])
      .map((m) => ({ id: m.id, name: m.name, score: nameScore(read, m.name) }))
      .filter((c) => c.score >= 0.45)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    const best = scored[0];
    const second = scored[1];
    if (best && best.score >= 0.82 && (!second || best.score - second.score >= 0.12) && sureName(read, best.name)) return { status: 'ok', memberId: best.id, candidates: scored };
    if (best && best.score >= 0.55) return { status: 'maybe', memberId: best.id, candidates: scored };
    return { status: 'none', memberId: null, candidates: scored };
  }

  const groupKey = (s) => normName(s);

  /**
   * ერთი სტრიქონის შემოწმება. row = { territoryId, person: { kind: 'member'|'new'|'skip', memberId, name }, assigned, returned }
   * → პრობლემების სია [{ level: 'error'|'warn', code }]
   */
  function checkRow(row, ctx) {
    const out = [];
    if (row.person && row.person.kind === 'skip') return out;
    const today = ctx.today;
    if (!row.territoryId) out.push({ level: 'error', code: 'territory' });
    if (!row.person || (row.person.kind === 'member' && !row.person.memberId) || (row.person.kind === 'new' && !String(row.person.name || '').trim()))
      out.push({ level: 'error', code: 'person' });
    else if (row.person.kind === 'member' && row.person.confirmed === false) out.push({ level: 'warn', code: 'confirm' });
    else if (row.person.kind === 'new' && row.person.confirmed === false) out.push({ level: 'warn', code: 'unknown' });
    const a = parseDate(row.assigned, today);
    const r = row.returned ? parseDate(row.returned, today) : null;
    if (!a) out.push({ level: 'error', code: 'assigned' });
    if (row.returned && !r) out.push({ level: 'error', code: 'returned' });
    if (a && a > today) out.push({ level: 'error', code: 'future' });
    if (r && r > today) out.push({ level: 'error', code: 'future' });
    if (a && r && r < a) out.push({ level: 'error', code: 'order' });
    if (a && !row.returned) out.push({ level: 'warn', code: 'open' });
    if (a && r && (Date.parse(r) - Date.parse(a)) / 864e5 > 730) out.push({ level: 'warn', code: 'long' });
    return out;
  }

  /** წაკითხული ნომერი → უბანი. ჯერ ზუსტი; ნიშნების გარეშე („1-2“ = „12“) მხოლოდ მაშინ, როცა ერთადერთია. */
  function findTerritory(read, territories) {
    const exact = (s) => String(s || '').toLowerCase().replace(/[№\s]/g, '');
    const loose = (s) => String(s || '').toLowerCase().replace(/[^\da-zა-ჰ]/g, '');
    if (!loose(read)) return null;
    const same = (territories || []).find((t) => exact(t.number) === exact(read));
    if (same) return same;
    const near = (territories || []).filter((t) => loose(t.number) === loose(read));
    return near.length === 1 ? near[0] : null;
  }

  /** ერთ უბანზე ერთზე მეტი დაუბრუნებელი ან ერთმანეთზე გადამფარავი პერიოდები — გაფრთხილება. */
  function checkOverlaps(rows, today) {
    const byT = new Map();
    rows.forEach((row, i) => {
      if (!row.territoryId || (row.person && row.person.kind === 'skip')) return;
      const a = parseDate(row.assigned, today);
      if (!a) return;
      const r = row.returned ? parseDate(row.returned, today) : null;
      if (!byT.has(row.territoryId)) byT.set(row.territoryId, []);
      byT.get(row.territoryId).push({ i, a, r: r || '9999-12-31' });
    });
    const hits = new Set();
    for (const list of byT.values()) {
      list.sort((x, y) => (x.a < y.a ? -1 : 1));
      for (let k = 1; k < list.length; k++) if (list[k].a < list[k - 1].r) hits.add(list[k].i).add(list[k - 1].i);
    }
    return hits;
  }

  /** დაუბრუნებელი ჩანაწერი, რომლის შემდეგაც იმავე უბანზე სხვა გაცემაა — დაბრუნების თარიღი გამოტოვებულია. */
  function staleOpen(rows, today) {
    const out = new Set();
    rows.forEach((row, i) => {
      if (row.returned || !row.territoryId || (row.person && row.person.kind === 'skip')) return;
      const a = parseDate(row.assigned, today);
      if (!a) return;
      const later = rows.some((o, j) => j !== i && o.territoryId === row.territoryId && !(o.person && o.person.kind === 'skip') && (parseDate(o.assigned, today) || '') > a);
      if (later) out.add(i);
    });
    return out;
  }

  /** Gemini-სთვის: პასუხის JSON → სტრიქონები. ზედმეტ ტექსტს/```-ს იტანს. */
  function parseAiJson(text) {
    let t = String(text || '').trim();
    const f = t.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (f) t = f[1];
    const s = t.indexOf('{');
    const e = t.lastIndexOf('}');
    if (s >= 0 && e > s) t = t.slice(s, e + 1);
    const j = JSON.parse(t);
    const rows = Array.isArray(j) ? j : j.rows || [];
    return rows
      .map((x) => ({
        territory: String(x.territory == null ? '' : x.territory).trim(),
        name: String(x.name || '').trim(),
        assigned: String(x.assigned || '').trim(),
        returned: String(x.returned || '').trim(),
        note: String(x.note || '').trim(),
        archive: x.archive === true || x.archive === 'true',
      }))
      .filter((x) => x.territory || x.name || x.assigned);
  }

  function aiPrompt(memberNames, todayIso) {
    const list = memberNames && memberNames.length ? `\nKnown publishers of this congregation (prefer these exact spellings when the handwriting plausibly matches; otherwise write what you read):\n${memberNames.join('\n')}\n` : '';
    return `This photo is a Georgian congregation "territory assignment record" sheet (S-13, handwritten, Georgian Mkhedruli script).
Layout:
- 5 territories per sheet, side by side as columns. Each column's territory number is handwritten at its top, after "უბნის №" or "უბ. №". Use only the digits as "territory" (e.g. "54" even if a word follows it).
- Down each column, entries repeat as pairs of rows: first row = publisher name (spans the whole column), second row = two cells: date assigned | date returned (DD.MM.YY, sometimes with "," or "/" or a 4-digit year).
- The return cell may be empty (territory still out) or contain "XXX" — then put "" in "returned" and write "XXX" in "note".
- Many sheets have a thick coloured (usually pink) horizontal line drawn by hand across all columns. Entries ABOVE that line are the archive: mark them "archive": true. Entries BELOW it are current: "archive": false. If there is no such line, every entry is "archive": false.
- Ignore the printed sample box ("ნიმუში") at the top.
Reading rules:
- Some names are written over two lines or squeezed; join them into one name. A name may be only a first name.
- If a value is crossed out and rewritten, use the new value and say so in "note".
- If something is written in the wrong cell (e.g. a date in the name row, or the name and date on one line), put each value in the right field and mention it in "note".
- Never invent entries for empty rows. Never copy a date from a neighbouring column.
- Copy every digit of a date exactly as written, the year too. Do not "correct" a year to what seems likely: recent entries can be from this year or last year.${todayIso ? ` Today is ${todayIso}; no date is later than that.` : ''}
${list}
Return ONLY JSON: {"rows":[{"territory":"1","name":"…","assigned":"DD.MM.YY","returned":"DD.MM.YY or empty","archive":false,"note":""}]}
List rows column by column (left to right), top to bottom. Transcribe names in Georgian exactly as written. Write "note" in Georgian, briefly; leave it empty when nothing is unusual.`;
  }

  return { parseDate, normName, nameScore, matchMember, groupKey, checkRow, checkOverlaps, staleOpen, parseAiJson, aiPrompt, sim, findTerritory };
});
