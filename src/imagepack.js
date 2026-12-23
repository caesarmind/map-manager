/**
 * images.pack — კრების ყველა სურათი ერთ ფაილში.
 *
 * რატომ ერთი ფაილი: Google Drive-ის drive.file უფლება ფაილ-ფაილ იძლევა წვდომას და საქაღალდის
 * არჩევა მის შიგთავსზე არ ვრცელდება — მოწვეულს 156 ცალკე სურათს ვერ ავარჩევინებთ, ერთ ფაილს კი კი.
 *
 * ფორმატი (ბაიტები):
 *   [0..7]   "UBNPACK1"
 *   [8..11]  ინდექსის სიგრძე N (uint32, little-endian)
 *   [12..12+N) ინდექსი — JSON (UTF-8): { "<id>": [offset, size, "image/jpeg"], … }
 *   [12+N..) სურათების ბაიტები ერთმანეთის მიყოლებით; offset — ამ ნაწილის დასაწყისიდან
 *
 * ჩამოტვირთვისას ჯერ სათავე იკითხება (Range), მერე მხოლოდ ნაკლული სურათების ბაიტები.
 * მუშაობს Node-შიც და ბრაუზერშიც (window.Ubnebi.imagepack).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).imagepack = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAGIC = 'UBNPACK1';
  const HEADER = 12;

  const enc = (s) => new TextEncoder().encode(s);
  const dec = (b) => new TextDecoder().decode(b);

  /**
   * ააწყობს პაკეტს. entries: [{ id, type, bytes: Uint8Array }] — აბრუნებს { parts: Uint8Array[], index, size }.
   * parts ერთმანეთის მიყოლებით არის ფაილი (Blob-ად: new Blob(parts)).
   */
  // სურათის ტიპი პაკეტის სარჩევიდან მოდის, ანუ მას ნებისმიერი რედაქტორი წერს. SVG ან HTML ტიპით
  // შენახული ფაილი ახალ ჩანართში გახსნისას სკრიპტს გაუშვებდა, ამიტომ მხოლოდ რასტრული ტიპები რჩება.
  const RASTER = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'];
  const safeType = (type) => (RASTER.includes(String(type || '').toLowerCase()) ? String(type).toLowerCase() : 'image/jpeg');

  function build(entries) {
    const index = {};
    let offset = 0;
    for (const e of entries) {
      index[e.id] = [offset, e.bytes.length, safeType(e.type)];
      offset += e.bytes.length;
    }
    const indexBytes = enc(JSON.stringify(index));
    const head = new Uint8Array(HEADER);
    head.set(enc(MAGIC), 0);
    new DataView(head.buffer).setUint32(8, indexBytes.length, true);
    const parts = [head, indexBytes, ...entries.map((e) => e.bytes)];
    return { parts, index, size: HEADER + indexBytes.length + offset };
  }

  /** სათავის წაკითხვა. bytes — ფაილის დასაწყისი (მინიმუმ 12 ბაიტი). აბრუნებს { index, dataStart } ან { need } თუ ინდექსი ბოლომდე არ არის. */
  function readHeader(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b.length < HEADER) return { need: HEADER };
    if (dec(b.subarray(0, 8)) !== MAGIC) throw new Error('images.pack: უცნობი ფორმატი');
    const n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(8, true);
    if (b.length < HEADER + n) return { need: HEADER + n };
    const index = n ? JSON.parse(dec(b.subarray(HEADER, HEADER + n))) : {};
    return { index, dataStart: HEADER + n };
  }

  /** ბაიტების დიაპაზონი ფაილში ერთი სურათისთვის: [from, to] (ორივე ჩათვლით — HTTP Range-ის სტილი). */
  function rangeOf(header, id) {
    const e = header.index[id];
    if (!e) return null;
    return [header.dataStart + e[0], header.dataStart + e[0] + e[1] - 1, safeType(e[2])];
  }

  /** სრული პაკეტიდან ერთი სურათის ამოღება. */
  function extract(header, bytes, id) {
    const r = rangeOf(header, id);
    if (!r) return null;
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    return { bytes: b.subarray(r[0], r[1] + 1), type: r[2] };
  }

  const empty = () => build([]);

  return { MAGIC, HEADER, RASTER, safeType, build, readHeader, rangeOf, extract, empty };
});
