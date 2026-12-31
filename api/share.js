'use strict';

/**
 * დროებითი ბმულების საცავი საიტზე (Vercel Function): /api/share
 *   POST   { data: base64url, expiresAt, ownerKey }  → { id }
 *   GET    ?id=…                                     → { data, expiresAt } ან 404
 *   DELETE ?id=…  (X-Owner-Key: …)                   → 204
 *
 * სერვერი ინახავს მხოლოდ ბრაუზერში დაშიფრულ ბაიტებს; გასაღები ბმულის # ნაწილშია და აქ არასდროს მოდის.
 * ჩანაწერს ვადა საცავშივე აქვს (Redis EX) — ვადის გასვლისას თავისით იშლება.
 * საცავი: Upstash Redis (Vercel Marketplace) — KV_REST_API_URL/KV_REST_API_TOKEN ან UPSTASH_REDIS_REST_URL/TOKEN.
 * ლოკალურად და ტესტებში — memoryKv().
 */
const crypto = require('crypto');

// base64url სტრიქონის ზომა. 156 უბნიანი კრება შეკუმშვისა და დაშიფვრის შემდეგ ≈ 54 KB-ია: 512 KB ათმაგი მარაგია
const MAX_BYTES = 512 * 1024;
const MAX_DAYS = 30;
const RATE_PER_HOUR = 30; // ახალი ბმული ერთი IP-დან საათში
// ყველა IP-დან ერთად დღეში მიღებული ბაიტები. ჩანაწერი მაქს. 30 დღე ცოცხლობს, ამიტომ საცავში ერთდროულად
// ≈ 30 × ეს ზღვარია: 8 MB-ზე ≈ 240 MB, რაც Upstash-ის უფასო 256 MB-ში ეტევა (≈ 150 ჩვეულებრივი ბმული დღეში)
const DAILY_BYTES = (Number(process.env.SHARE_DAILY_MB) || 8) * 1024 * 1024;

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const newId = () => crypto.randomBytes(16).toString('base64url');

function upstashKv() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const cmd = async (args) => {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || `Upstash HTTP ${r.status}`);
    return j.result;
  };
  return {
    cmd,
    get: (k) => cmd(['GET', k]),
    set: (k, v, ttl) => cmd(['SET', k, v, 'EX', String(ttl), 'NX']),
    del: (k) => cmd(['DEL', k]),
    incr: async (k, ttl, by = 1) => {
      const n = await cmd(['INCRBY', k, String(by)]);
      if (n === by) await cmd(['EXPIRE', k, String(ttl)]);
      return n;
    },
  };
}

/** მეხსიერებაში — ლოკალური სერვერები და ტესტები. now() — ტესტებისთვის დროის გადასაწევად. */
function memoryKv(now) {
  const clock = now || Date.now;
  const m = new Map();
  const live = (k) => {
    const e = m.get(k);
    if (e && e.until <= clock()) m.delete(k);
    return m.get(k);
  };
  /** Redis-ის ბრძანებები, რომლებსაც api/push.js იყენებს. */
  const cmd = async ([op, k, ...a]) => {
    const e = live(k);
    if (op === 'GET') return e ? e.v : null;
    if (op === 'SET') return e && a.includes('NX') ? null : (m.set(k, { v: a[0], until: Infinity }), 'OK');
    if (op === 'EXPIRE') return e ? ((e.until = clock() + a[0] * 1000), 1) : 0;
    if (op === 'HSET') {
      const h = e || { v: new Map(), until: Infinity };
      h.v.set(a[0], a[1]);
      m.set(k, h);
      return 1;
    }
    if (op === 'HVALS') return e ? [...e.v.values()] : [];
    if (op === 'HLEN') return e ? e.v.size : 0;
    if (op === 'HEXISTS') return e && e.v.has(a[0]) ? 1 : 0;
    if (op === 'HDEL') return e ? a.filter((f) => e.v.delete(f)).length : 0;
    throw new Error(`memoryKv: ${op}`);
  };
  return {
    cmd,
    map: m,
    get: async (k) => (live(k) ? live(k).v : null),
    set: async (k, v, ttl) => {
      if (live(k)) return null;
      m.set(k, { v, until: clock() + ttl * 1000 });
      return 'OK';
    },
    del: async (k) => (m.delete(k) ? 1 : 0),
    incr: async (k, ttl, by = 1) => {
      const e = live(k) || { v: 0, until: clock() + ttl * 1000 };
      e.v += by;
      m.set(k, e);
      return e.v;
    },
  };
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (body === undefined) return res.end();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BYTES + 4096) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function createHandler(getKv, opts) {
  const o = opts || {};
  const clock = o.now || Date.now;
  return async function handler(req, res) {
    const kv = typeof getKv === 'function' ? getKv() : getKv;
    if (!kv) return send(res, 503, { error: 'საიტის საცავი არ არის ჩართული' });
    const url = new URL(req.url, 'http://x');
    const id = url.searchParams.get('id') || '';
    const key = (x) => `share:${x}`;
    try {
      if (req.method === 'GET') {
        if (!/^[\w-]{16,40}$/.test(id)) return send(res, 404, { error: 'not found' });
        const raw = await kv.get(key(id));
        if (!raw) return send(res, 404, { error: 'not found' });
        const rec = JSON.parse(raw);
        if (Date.parse(rec.expiresAt) <= clock()) return send(res, 404, { error: 'expired' });
        return send(res, 200, { data: rec.data, expiresAt: rec.expiresAt });
      }
      if (req.method === 'POST') {
        const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim();
        if ((await kv.incr(`rl:${sha(ip)}`, 3600)) > RATE_PER_HOUR) return send(res, 429, { error: 'ძალიან ბევრი მოთხოვნა — სცადეთ მოგვიანებით' });
        const b = await readBody(req);
        const data = typeof b.data === 'string' ? b.data : '';
        const exp = Date.parse(b.expiresAt);
        const ttl = Math.ceil((exp - clock()) / 1000);
        if (!data || !/^[\w-]+$/.test(data)) return send(res, 400, { error: 'data' });
        if (data.length > MAX_BYTES) return send(res, 413, { error: 'ზედმეტად დიდია' });
        if (!(ttl > 0) || ttl > MAX_DAYS * 86400 + 3600) return send(res, 400, { error: 'expiresAt' });
        if (typeof b.ownerKey !== 'string' || b.ownerKey.length < 16) return send(res, 400, { error: 'ownerKey' });
        const day = new Date(clock()).toISOString().slice(0, 10);
        if ((await kv.incr(`bytes:${day}`, 2 * 86400, data.length)) > (o.dailyBytes || DAILY_BYTES)) {
          return send(res, 429, { error: 'დღევანდელი ლიმიტი ამოიწურა — გამოიყენეთ Drive-ზე ბმული ან სცადეთ ხვალ' });
        }
        const nid = newId();
        await kv.set(key(nid), JSON.stringify({ data, expiresAt: new Date(exp).toISOString(), owner: sha(b.ownerKey) }), ttl);
        return send(res, 200, { id: nid });
      }
      if (req.method === 'DELETE') {
        const raw = await kv.get(key(id));
        if (!raw) return send(res, 204);
        if (JSON.parse(raw).owner !== sha(req.headers['x-owner-key'] || '')) return send(res, 403, { error: 'forbidden' });
        await kv.del(key(id));
        return send(res, 204);
      }
      res.setHeader('Allow', 'GET, POST, DELETE');
      return send(res, 405, { error: 'method' });
    } catch (e) {
      return send(res, e.status || 500, { error: e.status ? e.message : 'server error' });
    }
  };
}

module.exports = createHandler(upstashKv);
module.exports.createHandler = createHandler;
module.exports.memoryKv = memoryKv;
Object.assign(module.exports, { upstashKv, readBody, send, sha });
module.exports.MAX_BYTES = MAX_BYTES;
