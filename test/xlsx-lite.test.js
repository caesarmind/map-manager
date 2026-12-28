'use strict';

// .xlsx ფაილის შემქმნელი (src/xlsx-lite.js): ZIP-ის აგებულება, XML და სტილები
const test = require('node:test');
const assert = require('node:assert/strict');

const xlsx = require('../src/xlsx-lite');

/** ZIP-ის ფაილები ცენტრალური კატალოგიდან: { სახელი: ტექსტი } (შეკუმშვა არ გამოიყენება) */
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50, 'ZIP-ის დასასრული');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = {};
  for (let i = 0; i < count; i++) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    assert.equal(view.getUint32(local, true), 0x04034b50);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    assert.equal(xlsx.crc32(data), crc, `CRC: ${name}`);
    out[name] = dec.decode(data);
    at += 46 + nameLen;
  }
  return out;
}

test('სვეტის ასოები და CRC', () => {
  assert.deepEqual([0, 25, 26, 27, 701, 702].map(xlsx.colName), ['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  assert.equal(xlsx.ref(2, 4), 'C5');
  assert.equal(xlsx.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('ფაილი სწორი ZIP-ია ყველა საჭირო ნაწილით', () => {
  const files = unzip(xlsx.build([{ name: 'ერთი', rows: [['a']] }, { name: 'ორი', rows: [] }]));
  assert.deepEqual(Object.keys(files), ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']);
  assert.match(files['xl/workbook.xml'], /<sheet name="ერთი" sheetId="1" r:id="rId1"\/><sheet name="ორი" sheetId="2" r:id="rId2"\/>/);
  assert.match(files['xl/_rels/workbook.xml.rels'], /rId3" Type="[^"]+\/styles"/);
  assert.match(files['[Content_Types].xml'], /sheet2\.xml/);
});

test('უჯრები: ტექსტი ეკრანირდება, სტილი და შერწყმა იწერება, ცარიელი უჯრა გამოტოვებულია', () => {
  const files = unzip(
    xlsx.build([
      {
        name: 'x',
        cols: [14, 22],
        landscape: true,
        merges: ['A1:B1', 'ცუდი'],
        rows: [[{ v: 'სათაური', s: 'head' }, { v: '', s: 'head' }], [null, { v: 'ნინო <ბერიძე> & "co"\u0001', s: 'f' }], [], ['უბრალო', '']],
      },
    ])
  );
  const sheet = files['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /<col min="2" max="2" width="22" customWidth="1"\/>/);
  assert.match(sheet, /<c r="A1" s="2" t="inlineStr"><is><t xml:space="preserve">სათაური<\/t><\/is><\/c><c r="B1" s="2"\/>/);
  // დის უჯრა: წითელი შევსება და შრიფტი (სტილი 16)
  assert.match(sheet, /<row r="2"><c r="B2" s="16" t="inlineStr"><is><t xml:space="preserve">ნინო &lt;ბერიძე&gt; &amp; &quot;co&quot;<\/t>/);
  assert.equal(sheet.includes('<row r="3">'), false);
  assert.match(sheet, /<row r="4"><c r="A4" s="0" t="inlineStr">/);
  assert.match(sheet, /<mergeCells count="1"><mergeCell ref="A1:B1"\/><\/mergeCells>/);
  assert.match(sheet, /orientation="landscape"/);
  // სტილების რაოდენობა ემთხვევა გამოცხადებულს
  const styles = files['xl/styles.xml'];
  assert.equal((styles.match(/<xf /g) || []).length, 1 + 17);
  assert.match(styles, /<fonts count="6">/);
  assert.equal((styles.match(/<fill>/g) || []).length, 8);
});

test('ფურცლის სახელები: აკრძალული ნიშნები, სიგრძე, გამეორება; ცარიელი სია — ერთი ფურცელი', () => {
  const files = unzip(xlsx.build([{ name: 'სტენდი: 12/2026' }, { name: 'სტენდი: 12/2026' }, { name: 'ა'.repeat(40) }, {}]));
  const names = [...files['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(names, ['სტენდი  12 2026', 'სტენდი  12 2026 2', 'ა'.repeat(31), 'Sheet4']);
  assert.ok(unzip(xlsx.build([]))['xl/worksheets/sheet1.xml']);
});

test('სტრიქონის სიმაღლე და ერთ გვერდზე მორგება', () => {
  const files = unzip(xlsx.build([{ name: 'ა', rows: [['x'], [], [{ v: 'y', s: 'vhead' }]], heights: { 1: 8, 2: 46 }, onePage: true }]));
  const sheet = files['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /<sheetPr><pageSetUpPr fitToPage="1"\/><\/sheetPr><sheetData>|<sheetPr><pageSetUpPr fitToPage="1"\/><\/sheetPr>/);
  assert.match(sheet, /<row r="2" ht="8" customHeight="1"><\/row>/);
  assert.match(sheet, /<row r="3" ht="46" customHeight="1"><c r="A3" s="7"/);
  assert.match(sheet, /fitToHeight="1"/);
  assert.match(files['xl/styles.xml'], /textRotation="90"/);
});

test('titleRows: ზედა სტრიქონები ყოველ დაბეჭდილ გვერდზე და ეკრანზე ადგილზე; სხვა ფურცელს არ ეხება', () => {
  const f = unzip(xlsx.build([{ name: 'ა', rows: [['1']] }, { name: "ბ'გ", rows: [['x'], ['y']], cols: [10], titleRows: 2 }]));
  assert.match(f['xl/workbook.xml'], /<\/sheets><definedNames><definedName name="_xlnm\.Print_Titles" localSheetId="1">'ბ''გ'!\$1:\$2<\/definedName><\/definedNames><\/workbook>/);
  assert.match(f['xl/worksheets/sheet2.xml'], /<sheetPr><pageSetUpPr fitToPage="1"\/><\/sheetPr><sheetViews>.*ySplit="2" topLeftCell="A3".*<\/sheetViews><cols>/);
  assert.match(f['xl/worksheets/sheet2.xml'], /paperSize="9".*fitToWidth="1" fitToHeight="0"/);
  assert.doesNotMatch(f['xl/worksheets/sheet1.xml'], /sheetViews|fitToPage/);
  assert.doesNotMatch(unzip(xlsx.build([{ name: 'ა', rows: [] }]))['xl/workbook.xml'], /definedNames/);
});

test('სახელის უჯრა: ძმის ლურჯია, დის წითელი — შევსებაც და შრიფტიც', () => {
  const f = unzip(xlsx.build([{ rows: [[{ v: 'გელა', s: 'm' }, { v: 'ნინო', s: 'f' }, { v: 'ვინმე', s: 'x' }]] }]));
  assert.deepEqual([...f['xl/worksheets/sheet1.xml'].matchAll(/<c r="[A-C]1" s="(\d+)"/g)].map((m) => m[1]), ['15', '16', '3']);
  const styles = f['xl/styles.xml'];
  const xfs = [...styles.split('<cellXfs')[1].matchAll(/<xf [^>]*fontId="(\d+)" fillId="(\d+)"/g)];
  const fonts = styles.match(/<font>.*?<\/font>/g);
  const fills = styles.match(/<fill>.*?<\/fill>/g);
  const look = (i) => [fonts[xfs[i][1]], fills[xfs[i][2]]].map((x) => (/ rgb="FF(\w+)"/.exec(x) || [])[1]);
  assert.deepEqual(look(15), ['213957', 'CEDCED']);
  assert.deepEqual(look(16), ['9D1421', 'FAD6DA']);
});

test('html: ბუფერის ცხრილი ფერადი უჯრებით, შერწყმული სათაურით და ეკრანირებული ტექსტით', () => {
  const h = xlsx.html({ cols: [14, 24], merges: ['A1:B1'], rows: [[{ v: 'დღე', s: 'head' }, { v: '', s: 'head' }], [{ v: '10:00 - 11:00', s: 'time' }, { v: 'ნინო <ბ>', s: 'f' }], [], [null, { v: 'გელა', s: 'm' }]] });
  assert.match(h, /<td colspan="2" style="[^"]*background:#e7e7e7[^"]*">დღე<\/td><\/tr>/);
  assert.match(h, /background:#fad6da;color:#9d1421;[^>]*>ნინო &lt;ბ&gt;<\/td>/);
  assert.match(h, /background:#cedced;color:#213957;[^>]*>გელა/);
  assert.equal((h.match(/<tr>/g) || []).length, 4);
  assert.match(h, /mso-number-format:'\\@'/);
});
