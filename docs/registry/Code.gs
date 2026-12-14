/**
 * უბნების მენეჯერი — კრებების აღრიცხვა (Google Apps Script, Google Sheet-ზე მიბმული).
 * ინსტრუქცია: docs/registry/README.md
 *
 * აპი აგზავნის { id, name, version }: id — კრების ანონიმური კოდი, name — კრების სახელი.
 * ფურცელი „კრებები“: კოდი | კრება | პირველად | ბოლოს | აქტიური დღეები | ვერსია
 * ფურცელი „შეჯამება“: სულ კრებები, აქტიური ბოლო 30 დღეში.
 */
const SHEET = 'კრებები';
const SUMMARY = 'შეჯამება';
const HEADER = ['კოდი', 'კრება', 'პირველად', 'ბოლოს', 'აქტიური დღეები', 'ვერსია'];

/** ერთხელ გაუშვით რედაქტორიდან (Run → setup): ქმნის ფურცლებს და შეჯამების ფორმულებს. */
function setup() {
  const book = SpreadsheetApp.getActive();
  const sheet = book.getSheetByName(SHEET) || book.insertSheet(SHEET);
  sheet.getRange(1, 1, 1, HEADER.length).setValues([HEADER]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  const sum = book.getSheetByName(SUMMARY) || book.insertSheet(SUMMARY);
  sum.getRange('A1:B2').setValues([
    ['სულ კრებები', `=COUNTA('${SHEET}'!A2:A)`],
    ['აქტიური ბოლო 30 დღეში', `=COUNTIF('${SHEET}'!D2:D, ">="&(TODAY()-30))`],
  ]);
  sum.getRange('A1:A2').setFontWeight('bold');
}

function doPost(e) {
  let d;
  try {
    d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return reply('bad json');
  }
  const id = String(d.id || '');
  if (!/^[0-9a-f]{16}$/.test(id)) return reply('bad id');
  const name = safe(String(d.name || '').trim().slice(0, 80));
  if (!name) return reply('no name');
  const version = safe(String(d.version || '').slice(0, 20));

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const book = SpreadsheetApp.getActive();
    const sheet = book.getSheetByName(SHEET);
    if (!sheet) return reply('run setup()');
    const now = new Date();
    const today = Utilities.formatDate(now, book.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
    const rows = Math.max(sheet.getLastRow() - 1, 0);
    const ids = rows ? sheet.getRange(2, 1, rows, 1).getValues().map((r) => r[0]) : [];
    const at = ids.indexOf(id);
    if (at < 0) {
      sheet.appendRow([id, name, now, now, 1, version]);
    } else {
      const r = at + 2;
      const last = sheet.getRange(r, 4).getValue();
      const lastDay = last instanceof Date ? Utilities.formatDate(last, book.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : '';
      const days = Number(sheet.getRange(r, 5).getValue()) || 0;
      sheet.getRange(r, 2, 1, 5).setValues([[name, sheet.getRange(r, 3).getValue(), now, lastDay === today ? days : days + 1, version]]);
    }
  } finally {
    lock.releaseLock();
  }
  return reply('ok');
}

/** ფორმულის ჩასმისგან დაცვა: =, +, -, @ თავში — ტექსტად. */
function safe(s) {
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
}

function reply(text) {
  return ContentService.createTextOutput(text);
}
