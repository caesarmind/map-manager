/**
 * უბნების მენეჯერი — პატარა .xlsx ფაილის შემქმნელი ბიბლიოთეკის გარეშე (Node-შიც და ბრაუზერშიც: window.Ubnebi.xlsx).
 *
 * build(sheets) → Uint8Array. sheets = [{ name, cols: [სიგანე სიმბოლოებში], rows: [[უჯრა | null]], merges: ['A1:C1'], landscape,
 *                                       heights: { სტრიქონის ინდექსი: სიმაღლე pt }, onePage (ერთ გვერდზე მორგება),
 *                                       titleRows: რამდენი ზედა სტრიქონი მეორდება ყოველ დაბეჭდილ გვერდზე (სიგანე ფურცელზე ეტევა, ზედა სტრიქონები ეკრანზეც ადგილზე რჩება) }]
 * უჯრა = ტექსტი ან { v: ტექსტი, s: სტილი }. სტილები: plain, head (ნაცრისფერი სათაური), m / f / x (სახელი ლურჯი, წითელი ან ნაცრისფერი წერტილით), na (ნაცრისფერი უჯრა),
 * green (მწვანე სათაური), title (მსხვილი, ჩარჩოს გარეშე), time (ცენტრში), vhead (ვერტიკალური სათაური), dark (მუქი ნაცრისფერი),
 * note (ტექსტი ჩარჩოს გარეშე, ზემოთ), intro (დახრილი, ცენტრში), ctitle (მსხვილი, ცენტრში), center (ცენტრში, ჩარჩოს გარეშე), num (მსხვილი ციფრი).
 * ფაილი ZIP-ია შეკუმშვის გარეშე; უბრალო ტექსტი უჯრაშივე წერია (inlineStr), წერტილიანი სახელები კი sharedStrings.xml-ში, როგორც თავად
 * Excel წერს: ფერს უჯრაში ჩაწერილ ტექსტზე ზოგი პროგრამა არ კითხულობს.
 *
 * html(sheet) → იგივე ფურცელი HTML ცხრილად, ფერებით — ბუფერისთვის (Excel-ში ჩასმისას წერტილები და ჩარჩოები რჩება).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).xlsx = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STYLE = { none: 0, plain: 1, head: 2, m: 3, f: 3, x: 3, na: 14, green: 4, title: 5, time: 6, vhead: 7, dark: 8, note: 9, intro: 10, ctitle: 11, center: 12, num: 13 };
  /** წერტილი უჯრის ტექსტის ნაწილია თავისი ფერით (rich text): Excel-ს უჯრაში ცალკე ნიშანი არ აქვს */
  const DOT = { m: '5F8BC3', f: 'EB5F6C', x: 'A6A6A6' };
  const enc = new TextEncoder();
  const esc = (s) =>
    String(s == null ? '' : s)
      // XML-ში აკრძალული მართვის სიმბოლოები ფაილს აფუჭებს
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  /** 0 → A, 25 → Z, 26 → AA */
  function colName(i) {
    let s = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  }
  const ref = (c, r) => `${colName(c)}${r + 1}`;

  /** ფურცლის სახელი: 31 სიმბოლომდე, აკრძალული ნიშნების გარეშე, გამეორების გარეშე */
  function sheetNames(sheets) {
    const used = new Set();
    return sheets.map((s, i) => {
      const base = String(s.name || `Sheet${i + 1}`).replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || `Sheet${i + 1}`;
      let name = base;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 28)} ${n}`;
      used.add(name.toLowerCase());
      return name;
    });
  }

  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';

  const border = '<border><left style="thin"><color rgb="FF777777"/></left><right style="thin"><color rgb="FF777777"/></right><top style="thin"><color rgb="FF777777"/></top><bottom style="thin"><color rgb="FF777777"/></bottom><diagonal/></border>';
  const fill = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const xf = (font, fillId, borderId, align, extra = '') =>
    `<xf numFmtId="0" fontId="${font}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="${extra === 'top' ? 'top' : 'center'}"${align ? ` horizontal="${align}"` : ''}${extra === 'up' ? ' textRotation="90"' : ' wrapText="1"'}/></xf>`;
  const stylesXml = () =>
    `${XML}<styleSheet xmlns="${NS}">` +
    '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    `<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('E7E7E7')}${fill('92D050')}${fill('BFBFBF')}${fill('A6A6A6')}</fills>` +
    `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${border}</borders>` +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="15"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(0, 0, 1)}${xf(1, 2, 1, 'center')}${xf(0, 0, 1)}${xf(1, 3, 1, 'center')}${xf(2, 0, 0)}${xf(0, 0, 1, 'center')}${xf(0, 4, 1, 'center', 'up')}${xf(1, 5, 1, 'center')}${xf(0, 0, 0, 'left', 'top')}${xf(3, 0, 0, 'center')}${xf(2, 0, 0, 'center')}${xf(0, 0, 0, 'center')}${xf(1, 0, 1, 'center')}${xf(0, 2, 1)}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  /** წერტილიანი სახელი sharedStrings-ში: აბრუნებს ნომერს, ერთნაირი სახელი ერთხელ იწერება. shared — Map(xml → ნომერი) */
  function sharedDot(shared, style, text) {
    const run = (color, s) => `<r><rPr><sz val="11"/>${color ? `<color rgb="FF${color}"/>` : ''}<rFont val="Calibri"/></rPr><t xml:space="preserve">${s}</t></r>`;
    const xml = `<si>${run(DOT[style], '● ')}${run('', esc(text))}</si>`;
    if (!shared.has(xml)) shared.set(xml, shared.size);
    return shared.get(xml);
  }

  function sheetXml(sheet, shared) {
    const rows = sheet.rows || [];
    const heights = sheet.heights || {};
    const cols = (sheet.cols || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Number(w) || 10}" customWidth="1"/>`).join('');
    const body = rows
      .map((row, r) => {
        const cells = (row || [])
          .map((cell, c) => {
            if (cell == null || cell === '') return '';
            const o = typeof cell === 'object' ? cell : { v: cell };
            const s = STYLE[o.s] || 0;
            const text = String(o.v == null ? '' : o.v);
            if (!text) return s ? `<c r="${ref(c, r)}" s="${s}"/>` : '';
            if (DOT[o.s]) return `<c r="${ref(c, r)}" s="${s}" t="s"><v>${sharedDot(shared, o.s, text)}</v></c>`;
            return `<c r="${ref(c, r)}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`;
          })
          .join('');
        const ht = Number(heights[r]) > 0 ? ` ht="${Number(heights[r])}" customHeight="1"` : '';
        return cells || ht ? `<row r="${r + 1}"${ht}>${cells}</row>` : '';
      })
      .join('');
    const merges = (sheet.merges || []).filter((m) => /^[A-Z]+\d+:[A-Z]+\d+$/.test(m));
    return (
      `${XML}<worksheet xmlns="${NS}">` +
      (sheet.onePage || sheet.titleRows ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : '') +
      (sheet.titleRows ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.titleRows}" topLeftCell="A${sheet.titleRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : '') +
      (cols ? `<cols>${cols}</cols>` : '') +
      `<sheetData>${body}</sheetData>` +
      (merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '') +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
      `<pageSetup paperSize="9" orientation="${sheet.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="${sheet.onePage ? 1 : 0}"/>` +
      '</worksheet>'
    );
  }

  /* ---------------- ZIP (შეკუმშვის გარეშე) ---------------- */
  let crcTable = null;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zip(files) {
    const parts = [];
    const central = [];
    let offset = 0;
    const u16 = (v) => [v & 0xff, (v >>> 8) & 0xff];
    const u32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = enc.encode(f.text);
      const crc = crc32(data);
      // ვერსია 2.0, UTF-8 სახელი (ბიტი 11), მეთოდი 0 (შენახვა), თარიღი 1980-01-01
      const common = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
      const local = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...common]);
      parts.push(local, name, data);
      central.push(new Uint8Array([0x50, 0x4b, 0x01, 0x02, ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
      offset += local.length + name.length + data.length;
    }
    const centralSize = central.reduce((n, p) => n + p.length, 0);
    const end = new Uint8Array([0x50, 0x4b, 0x05, 0x06, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(centralSize), ...u32(offset), ...u16(0)]);
    const all = [...parts, ...central, end];
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of all) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  /** ბეჭდვისას გასამეორებელი ზედა სტრიქონები (Print Titles) */
  function printTitles(list, names) {
    const out = list.map((s, i) => (s.titleRows ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(names[i].replace(/'/g, "''"))}'!$1:$${s.titleRows}</definedName>` : '')).join('');
    return out ? `<definedNames>${out}</definedNames>` : '';
  }

  function build(sheets) {
    const list = Array.isArray(sheets) && sheets.length ? sheets : [{ name: 'Sheet1', rows: [] }];
    const names = sheetNames(list);
    const shared = new Map();
    const pages = list.map((s) => sheetXml(s, shared));
    const files = [
      {
        name: '[Content_Types].xml',
        text:
          `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          (shared.size ? '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' : '') +
          list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
          '</Types>',
      },
      { name: '_rels/.rels', text: `${XML}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      {
        name: 'xl/workbook.xml',
        text: `${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${printTitles(list, names)}</workbook>`,
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        text:
          `${XML}<Relationships xmlns="${PKG}">` +
          list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
          `<Relationship Id="rId${list.length + 1}" Type="${REL}/styles" Target="styles.xml"/>` +
          (shared.size ? `<Relationship Id="rId${list.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/>` : '') +
          '</Relationships>',
      },
      { name: 'xl/styles.xml', text: stylesXml() },
      ...(shared.size ? [{ name: 'xl/sharedStrings.xml', text: `${XML}<sst xmlns="${NS}" uniqueCount="${shared.size}">${[...shared.keys()].join('')}</sst>` }] : []),
      ...pages.map((text, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, text })),
    ];
    return zip(files);
  }

  /* ---------------- ბუფერისთვის ---------------- */
  const LINE = 'border:.5pt solid #777777;white-space:nowrap;';
  const CSS = {
    plain: LINE,
    m: LINE,
    f: LINE,
    x: LINE,
    time: `${LINE}text-align:center;`,
    head: `${LINE}background:#e7e7e7;font-weight:bold;text-align:center;`,
    na: `${LINE}background:#e7e7e7;`,
    title: 'font-size:14pt;font-weight:bold;',
  };
  /** 'B2:D3' → { r, c, rows, cols } */
  function mergeBox(m) {
    const x = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(m);
    if (!x) return null;
    const col = (s) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    return { r: x[2] - 1, c: col(x[1]), rows: x[4] - x[2] + 1, cols: col(x[3]) - col(x[1]) + 1 };
  }
  /** სტილები მხოლოდ ისაა, რაც სტენდის ფურცელს სჭირდება (CSS); სხვა უჯრა უბრალო ტექსტად გადადის. */
  function html(sheet) {
    const rows = sheet.rows || [];
    const width = Math.max(0, ...rows.map((r) => (r || []).length));
    const boxes = (sheet.merges || []).map(mergeBox).filter(Boolean);
    const cell = (r, c) => {
      const box = boxes.find((b) => r >= b.r && r < b.r + b.rows && c >= b.c && c < b.c + b.cols);
      if (box && (box.r !== r || box.c !== c)) return '';
      const raw = (rows[r] || [])[c];
      const o = raw && typeof raw === 'object' ? raw : { v: raw };
      const text = esc(o.v);
      const span = box ? `${box.cols > 1 ? ` colspan="${box.cols}"` : ''}${box.rows > 1 ? ` rowspan="${box.rows}"` : ''}` : '';
      // „@“ — ტექსტი: დრო თარიღად ან რიცხვად არ გადაკეთდეს
      return `<td${span} style="${CSS[o.s] || ''}mso-number-format:'\\@';">${text && DOT[o.s] ? `<font color="#${DOT[o.s]}">●</font> ` : ''}${text}</td>`;
    };
    const cols = (sheet.cols || []).map((w) => `<col width="${Math.round((Number(w) || 10) * 8)}">`).join('');
    const body = rows.map((_, r) => `<tr>${Array.from({ length: width }, (_x, c) => cell(r, c)).join('')}</tr>`).join('');
    return `<meta charset="utf-8"><table style="border-collapse:collapse;font-family:Calibri,sans-serif;font-size:11pt;">${cols}${body}</table>`;
  }

  return { build, html, colName, ref, crc32, MIME: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
});
