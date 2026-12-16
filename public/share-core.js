/* დროებითი ბმული (სარაიონოსთვის და სხვ.): კრების მონაცემების შემოკლებული ასლი,
   დაშიფრული ბრაუზერში (AES-GCM, 256 ბიტი). გასაღები მხოლოდ ბმულის # ნაწილშია —
   ბრაუზერი მას სერვერზე არ აგზავნის, ამიტომ საცავი (Drive ან საიტი) მხოლოდ დაშიფრულ ბაიტებს ხედავს.
   იყენებს მთავარი აპიც (ბმულის შექმნა) და view.html (ნახვა); Node-შიც მუშაობს (ტესტები). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.UbnebiShare = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = 1;
  const MAX_DAYS = 30;

  /**
   * ასლში მიდის მხოლოდ ის, რაც სანახავად საჭიროა: ტელეფონები, ელფოსტები, სურათები,
   * ბარათები, როლები და „ვინ შეცვალა“ არ მიდის.
   */
  function buildPayload(data, opts) {
    const o = opts || {};
    const s = data.settings || {};
    return {
      v: VERSION,
      createdAt: o.now || new Date().toISOString(),
      expiresAt: o.expiresAt,
      data: {
        schemaVersion: data.schemaVersion,
        rev: data.rev,
        updatedAt: data.updatedAt,
        settings: { congregationName: s.congregationName || '', warnDays: s.warnDays, defaultMonths: s.defaultMonths },
        members: (data.members || []).map((m) => ({ id: m.id, name: m.name, active: m.active })),
        territories: (data.territories || []).map((t) => ({
          id: t.id,
          number: t.number,
          name: t.name,
          description: t.description,
          notes: t.notes,
          geometry: t.geometry,
          createdAt: t.createdAt,
        })),
        assignments: (data.assignments || []).map((a) => ({
          id: a.id,
          territoryId: a.territoryId,
          territoryNumber: a.territoryNumber,
          memberId: a.memberId,
          memberName: a.memberName,
          assignedAt: a.assignedAt,
          dueAt: a.dueAt,
          returnedAt: a.returnedAt,
        })),
        notes: (data.notes || [])
          .filter((n) => !n.resolvedAt)
          .map((n) => ({ id: n.id, type: n.type, text: n.text, lat: n.lat, lng: n.lng, territoryId: n.territoryId, createdAt: n.createdAt })),
        congregation: (Array.isArray(data.congregation) ? data.congregation : []).map((c) => ({ id: c.id, name: c.name, geometry: c.geometry })),
        cards: [],
        images: [],
      },
    };
  }

  const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;

  function b64url(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64url(str) {
    const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(s + '==='.slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function pipe(bytes, stream) {
    const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await res.arrayBuffer());
  }

  /** payload → { bytes: iv(12) + შიფრი, key: base64url } */
  async function encrypt(payload) {
    const c = subtle();
    if (!c) throw new Error('ამ ბრაუზერს დაშიფვრა არ შეუძლია');
    const raw = new TextEncoder().encode(JSON.stringify(payload));
    const zipped = await pipe(raw, new CompressionStream('gzip'));
    const keyBytes = globalThis.crypto.getRandomValues(new Uint8Array(32));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await c.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
    const enc = new Uint8Array(await c.encrypt({ name: 'AES-GCM', iv }, key, zipped));
    const bytes = new Uint8Array(12 + enc.length);
    bytes.set(iv, 0);
    bytes.set(enc, 12);
    return { bytes, key: b64url(keyBytes) };
  }

  async function decrypt(bytes, keyStr) {
    const c = subtle();
    if (!c) throw new Error('ამ ბრაუზერს გაშიფვრა არ შეუძლია');
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const key = await c.importKey('raw', fromB64url(keyStr), 'AES-GCM', false, ['decrypt']);
    let zipped;
    try {
      zipped = new Uint8Array(await c.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, key, u.subarray(12)));
    } catch (e) {
      throw new Error('ბმული დაზიანებულია ან გასაღები არასწორია');
    }
    const raw = await pipe(zipped, new DecompressionStream('gzip'));
    return JSON.parse(new TextDecoder().decode(raw));
  }

  /** #-ის შემდეგი ნაწილი: s = საცავი (d — Drive, w — საიტი), i = ფაილის id, k = გასაღები, e = ვადა (ms) */
  function makeHash(link) {
    return `s=${link.store}&i=${encodeURIComponent(link.id)}&k=${link.key}&e=${Date.parse(link.expiresAt)}`;
  }
  function parseHash(hash) {
    const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    const store = p.get('s');
    const id = p.get('i');
    const key = p.get('k');
    const e = Number(p.get('e'));
    if (!['d', 'w'].includes(store) || !id || !key || !e) return null;
    return { store, id, key, expiresAt: new Date(e).toISOString() };
  }

  const expired = (expiresAt, now) => Date.parse(expiresAt) <= (now || Date.now());
  const expiryFor = (days, now) => new Date((now || Date.now()) + Math.min(Math.max(Number(days) || 7, 1), MAX_DAYS) * 86400000).toISOString();

  return { VERSION, MAX_DAYS, buildPayload, encrypt, decrypt, makeHash, parseHash, expired, expiryFor, b64url, fromB64url };
});
