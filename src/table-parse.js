/* ცხრილური ტექსტის (Excel-იდან ჩასმული, CSV/TSV) გარჩევა და წევრების სიად გადაქცევა.
   მუშაობს Node-შიც (ტესტები) და ბრაუზერშიც (window.Ubnebi.tableParse). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).tableParse = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** სვეტის როლები და მათი ამოსაცნობი სათაურები (ქართული/ინგლისური/რუსული, რეგისტრი უმნიშვნელოა). */
  const FIELDS = {
    name: { label: 'სახელი, გვარი', heads: ['სახელი', 'გვარი', 'სახელი და გვარი', 'სახელი, გვარი', 'წევრი', 'წევრები', 'მაუწყებელი', 'მაუწყებლები', 'გვარი, სახელი', 'გვარი სახელი', 'გვარი და სახელი', 'name', 'full name', 'member', 'имя', 'фио'] },
    phone: { label: 'ტელეფონი', heads: ['ტელეფონი', 'ტელ', 'ტელ.', 'მობილური', 'ნომერი', 'phone', 'mobile', 'tel', 'телефон'] },
    email: { label: 'ელფოსტა', heads: ['ელფოსტა', 'ელ-ფოსტა', 'ელ. ფოსტა', 'მეილი', 'email', 'e-mail', 'mail', 'почта'] },
    notes: { label: 'შენიშვნა', heads: ['შენიშვნა', 'შენიშვნები', 'კომენტარი', 'notes', 'note', 'comment', 'comments', 'примечание'] },
    active: { label: 'სტენდი', heads: ['სტენდი', 'stand', 'cart', 'стенд', 'აქტიური', 'სტატუსი', 'active', 'status', 'статус'] },
    skip: { label: '— გამოტოვება', heads: [] },
  };
  const ORDER = ['name', 'phone', 'email', 'notes'];
  const INACTIVE_WORDS = ['არა', 'არააქტიური', 'პასიური', 'no', 'false', '0', 'inactive', 'нет', '-', '—'];

  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

  /** გამყოფის ამოცნობა: ტაბი (Excel), მერე ;, მერე , — რომელიც ყველა სტრიქონში ერთნაირად ჩნდება. */
  function detectDelimiter(lines) {
    for (const d of ['\t', ';', ',']) {
      const counts = lines.map((l) => splitLine(l, d).length);
      if (counts[0] > 1 && counts.every((c) => c === counts[0])) return d;
    }
    for (const d of ['\t', ';', ',']) if (lines.some((l) => l.includes(d))) return d;
    return '\t';
  }

  /** ერთი სტრიქონის დაშლა — ბრჭყალებიანი ველები (CSV) გათვალისწინებულია. */
  function splitLine(line, d) {
    const out = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === d) {
        out.push(cur);
        cur = '';
      } else cur += c;
    }
    out.push(cur);
    return out.map((v) => v.replace(/\s*\n\s*/g, ' ').trim());
  }

  /** სტრიქონებად დაყოფა. ბრჭყალებში ჩასმული უჯრა (Excel-ში Alt+Enter) შიგნით გადატანას შეიძლება შეიცავდეს. */
  function splitRows(text) {
    const out = [];
    let start = 0;
    let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c !== '"') continue;
        if (text[i + 1] === '"') i++;
        else q = false;
      } else if (c === '"' && (i === start || '\t;,'.includes(text[i - 1]))) q = true;
      else if (c === '\n') {
        out.push(text.slice(start, i));
        start = i + 1;
      }
    }
    if (q) return text.split('\n'); // დაუხურავი ბრჭყალი უბრალოდ ტექსტია
    out.push(text.slice(start));
    return out;
  }

  const isContact = (v) => /@/.test(v) || /^[+(\d][\d\s()+-]{5,}$/.test(v);
  /** ბუფერიდან: Excel ყოველთვის ტაბს სვამს. ; და , მხოლოდ მაშინ ყოფს, როცა ტექსტი აშკარად ცხრილია (სათაური, ან
      ერთი სვეტი საკონტაქტოა და სხვა არა) — თორემ „599…, 577…“ ერთ უჯრაში მეზობელ სვეტს წაშლიდა. */
  function pasteDelimiter(lines) {
    if (lines.some((l) => l.includes('\t'))) return '\t';
    const d = detectDelimiter(lines);
    if (d === '\t') return d;
    const rows = lines.map((l) => splitLine(l, d));
    const n = rows[0].length;
    if (n < 2 || rows.some((r) => r.length !== n)) return '\t';
    if (rows[0].filter((c) => fieldForHeader(c)).length >= 2) return d;
    const contact = rows[0].map((_, i) => rows.some((r) => r[i]) && rows.every((r) => !r[i] || isContact(r[i])));
    return contact.includes(true) && contact.includes(false) ? d : '\t';
  }

  /** ტექსტი → { delimiter, rows: string[][] }. ცარიელი სტრიქონები გამოტოვებულია; { paste: true } — რჩება:
      სვეტის ჩასმისას ცარიელი უჯრა ადგილს იკავებს, თორემ მომდევნო მნიშვნელობები სხვის სტრიქონში აიწეოდა. */
  function parse(text, opts) {
    const paste = !!(opts && opts.paste);
    let all = splitRows(String(text || '').replace(/\r\n?/g, '\n'));
    if (all.length > 1 && !all[all.length - 1]) all = all.slice(0, -1);
    const filled = all.filter((l) => l.trim());
    if (!filled.length) return { delimiter: '\t', rows: [] };
    const lines = paste ? all : filled;
    const delimiter = paste ? pasteDelimiter(filled) : detectDelimiter(filled);
    const rows = lines.map((l) => splitLine(l, delimiter));
    const width = Math.max(...rows.map((r) => r.length));
    for (const r of rows) while (r.length < width) r.push('');
    return { delimiter, rows };
  }

  /** სათაურის სტრიქონია? — თუ უჯრებიდან რომელიმე ცნობილ სათაურს ემთხვევა. */
  function fieldForHeader(cell) {
    const c = norm(cell);
    if (!c) return null;
    for (const key of Object.keys(FIELDS)) if (FIELDS[key].heads.includes(c)) return key;
    return null;
  }
  function isHeader(row) {
    return row.some((c) => fieldForHeader(c));
  }

  /** სახელის სვეტი სათაურით ვერ ამოიცნო — პირველი უცნობი სვეტი, ნუმერაციის („№“, „#“) გარდა. */
  const isNumberHead = (cell) => /^(№|#|n|no|nr|ნ|n°|რიგ(ითი)?|п\/п|№\s*п\/п)\.?$/.test(norm(cell));
  const nameFallback = (row, keys) => {
    const free = keys.findIndex((k, i) => k === 'skip' && !isNumberHead(row[i]));
    if (free >= 0) keys[free] = 'name';
  };

  /** წევრების რედაქტირების ცხრილის დამატებითი სვეტები (სიის იმპორტში არ არის): სათაური → გასაღები. */
  const MEMBER_HEADS = {
    gender: ['ძმა / და', 'ძმა/და', 'სქესი', 'gender', 'sex', 'brother / sister', 'пол', 'брат / сестра'],
    pioneer: ['პიონერი', 'pioneer', 'пионер'],
    groupId: ['ჯგუფი', 'სამქადაგებლო ჯგუფი', 'group', 'service group', 'группа'],
  };
  /** სვეტის სათაურიც შეიძლება იყოს და უჯრის მნიშვნელობაც — მარტო ეს სიტყვები სტრიქონს სათაურად არ აქცევს. */
  const AMBIGUOUS_HEADS = { 'ძმა': 'gender', 'და': 'gender', 'პიონერი': 'pioneer', 'pioneer': 'pioneer', 'пионер': 'pioneer' };

  /**
   * წევრების ცხრილში ჩასმული ბლოკის პირველი სტრიქონი → სვეტების გასაღებები, ან null, თუ ეს სათაური არ არის.
   * სათაურად ითვლება მხოლოდ მაშინ, როცა ერთი მაინც ცალსახა სათაურია („სახელი“, „ტელეფონი“, „სქესი“…).
   */
  function memberHeaderKeys(row) {
    let sure = false;
    const keys = row.map((cell) => {
      const c = norm(cell);
      if (Object.prototype.hasOwnProperty.call(AMBIGUOUS_HEADS, c)) return AMBIGUOUS_HEADS[c];
      const key = Object.keys(MEMBER_HEADS).find((k) => MEMBER_HEADS[k].includes(c)) || fieldForHeader(c);
      if (key) sure = true;
      return key || 'skip';
    });
    if (!sure) return null;
    if (!keys.includes('name')) nameFallback(row, keys);
    return keys;
  }

  /** სვეტების ავტომატური მინიჭება: სათაურიდან, თუ არის; თორემ რიგით — სახელი, ტელეფონი, ელფოსტა, შენიშვნა. */
  function guessMapping(rows) {
    if (!rows.length) return { header: false, mapping: [] };
    const header = isHeader(rows[0]);
    const width = rows[0].length;
    const mapping = [];
    if (header) {
      for (let i = 0; i < width; i++) mapping.push(fieldForHeader(rows[0][i]) || 'skip');
      if (!mapping.includes('name')) nameFallback(rows[0], mapping);
    } else {
      const body = rows;
      for (let i = 0; i < width; i++) mapping.push(ORDER[i] || 'skip');
      // ტელეფონის/ელფოსტის მსგავსი სვეტი რიგის მიუხედავად ამოიცნობა
      for (let i = 0; i < width; i++) {
        const col = body.map((r) => r[i]).filter(Boolean);
        if (!col.length) continue;
        if (col.every((v) => /@/.test(v))) mapping[i] = 'email';
        else if (col.every((v) => /^[+\d][\d\s()-]{5,}$/.test(v))) mapping[i] = 'phone';
      }
      // ერთი როლი ორ სვეტს არ უნდა ჰქონდეს (ბოლო რჩება)
      for (const key of ['name', 'phone', 'email']) {
        const idx = mapping.map((m, i) => (m === key ? i : -1)).filter((i) => i >= 0);
        for (const i of idx.slice(0, -1)) mapping[i] = 'skip';
      }
      if (!mapping.includes('name')) mapping[0] = 'name';
    }
    return { header, mapping };
  }

  /** ტელეფონის ნომრის მოწესრიგება: ქართული მობილური → "5XX XX XX XX"; დანარჩენი — როგორც არის. */
  function normalizePhone(v) {
    const s = String(v || '').trim();
    if (!s) return '';
    let d = s.replace(/[\s()-]/g, '');
    if (d.startsWith('+995')) d = d.slice(4);
    else if (d.startsWith('995') && d.length === 12) d = d.slice(3);
    if (/^5\d{8}$/.test(d)) return `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)}`;
    return s;
  }

  function parseActive(v) {
    const c = norm(v);
    if (!c) return true;
    return !INACTIVE_WORDS.includes(c);
  }

  /**
   * სტრიქონები + სვეტების მინიჭება → წევრების ჩანაწერები სტატუსით.
   * existingNames — უკვე არსებული წევრების სახელები (დუბლიკატები გამოიტოვება).
   * აბრუნებს [{ row, name, phone, email, notes, active, status: 'ok'|'empty'|'exists'|'duplicate' }].
   */
  function toMembers(rows, mapping, header, existingNames) {
    const seen = new Set((existingNames || []).map(norm));
    const body = header ? rows.slice(1) : rows;
    const out = [];
    body.forEach((r, i) => {
      const m = { row: i + (header ? 2 : 1), name: '', phone: '', email: '', notes: '', active: true, status: 'ok' };
      mapping.forEach((key, col) => {
        const v = r[col] || '';
        // „სახელი“ და „გვარი“ ცალ-ცალკე სვეტებად — ერთიანდება სვეტების რიგით
        if (key === 'name') m.name = `${m.name} ${v}`.replace(/\s+/g, ' ').trim();
        else if (key === 'phone') m.phone = normalizePhone(v);
        else if (key === 'email') m.email = v.trim();
        else if (key === 'notes') m.notes = m.notes ? `${m.notes} ${v.trim()}`.trim() : v.trim();
        else if (key === 'active') m.active = parseActive(v);
      });
      if (!m.name) m.status = 'empty';
      else if (seen.has(norm(m.name))) m.status = existingNames && existingNames.some((n) => norm(n) === norm(m.name)) ? 'exists' : 'duplicate';
      else seen.add(norm(m.name));
      out.push(m);
    });
    return out;
  }

  const PHONE = /[+(]?\d[\d\s()-]{5,}\d/;
  const EMAIL = /[^\s,;<>()]+@[^\s,;<>()]+\.[^\s,;<>()]+/;
  /** ერთი სტრიქონი თავისუფალი სიიდან → [სახელი, ტელეფონი, ელფოსტა, შენიშვნა]. ნომერი თავში („3.“) და პუნქტის ნიშანი იშლება. */
  function listRow(line) {
    let phone = '';
    let email = '';
    const text = [];
    const bare = line.replace(/^\s*(?:[-–—•*]\s*|\d{1,3}\s*[.)]\s*|\d{1,3}\s+(?=[^\d\s+(]))/, '');
    for (const cell of splitLine(bare, bare.includes('\t') ? '\t' : bare.includes(';') ? ';' : ',')) {
      let c = cell;
      const e = EMAIL.exec(c);
      if (e && !email) (email = e[0]), (c = c.replace(e[0], ' '));
      const p = PHONE.exec(c);
      if (p && !phone) (phone = p[0].trim()), (c = c.replace(p[0], ' '));
      if (!c.includes('(')) c = c.replace(/\)/g, ' '); // „(577 …)“: ნომრის შემდეგ მარტო ფრჩხილი რჩება
      c = c.replace(/\s+/g, ' ').replace(/^[\s\-–—:,.()]+|[\s\-–—:,(]+$/g, '');
      if (c) text.push(c);
    }
    // სახელი და გვარი ცალკე უჯრებში: „ნინო | ბერიძე“
    if (text.length > 1 && !/\s/.test(text[0]) && !/\s/.test(text[1])) text.splice(0, 2, `${text[0]} ${text[1]}`);
    return [text[0] || '', phone, email, text.slice(1).join('; ')];
  }

  /**
   * ტელეფონზე ჩასმული სია (Excel-იდან, მესენჯერიდან, ჩანაწერიდან): თითო სტრიქონზე ერთი მაუწყებელი → იგივე, რაც toMembers.
   * სათაურიანი ცხრილი სვეტებით იკითხება; დანარჩენი — სტრიქონ-სტრიქონ, ტელეფონი და ელფოსტა ტექსტში ამოიცნობა.
   */
  function parseList(text, existingNames) {
    const clean = String(text || '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ');
    const { rows } = parse(clean);
    if (!rows.length) return [];
    const heads = memberHeaderKeys(rows[0]);
    if (heads) return toMembers(rows, heads, true, existingNames).filter((m) => m.name || m.phone || m.email);
    const lines = splitRows(clean.replace(/\r\n?/g, '\n')).filter((l) => l.trim());
    return toMembers(lines.map(listRow), ORDER, false, existingNames);
  }

  return { FIELDS, parse, parseList, guessMapping, memberHeaderKeys, toMembers, normalizePhone, parseActive, splitLine, detectDelimiter };
});
