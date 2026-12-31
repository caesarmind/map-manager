'use strict';

/**
 * პუშ-შეტყობინებები (Vercel Function): /api/push
 *   GET                                                → { key }  საჯარო VAPID გასაღები
 *   POST { do: 'on',   channel, sub, topics, lang }    → 204  მოწყობილობის ჩაწერა (ან განახლება)
 *   POST { do: 'off',  channel, endpoint }             → 204  ამოწერა
 *   POST { do: 'send', channel, kind, from }           → { sent }  ყველას, ვინც ამ თემაზეა; from — გამგზავნის endpoint
 *
 * channel — შემთხვევითი კოდი კრების მონაცემებიდან (settings.push): ვინც კრების ფაილს ვერ ხედავს, ვერც ჩაეწერება და ვერც
 * გააგზავნის. საცავში მხოლოდ მისი ჰეშია. ტექსტი აქ არ მოდის: იგზავნება მხოლოდ სახეობა (KINDS), წინადადებას კი sw.js ადგენს.
 * ამიტომ სახელები, მისამართები და ანგარიშის რიცხვები სერვერზე არ ხვდება.
 * საცავი იგივე Upstash Redis-ია, რაც api/share.js-ს აქვს. VAPID გასაღებები პირველ გამოძახებაზე იქმნება და იქვე ინახება.
 */
// web-push ES მოდულია: Vercel-ის Node მას require-ით ვერ ტვირთავს (მთელი ფუნქცია ვარდებოდა)
const webpush = () => import('web-push');
const { upstashKv, readBody, send, sha } = require('./share.js');

const KINDS = { stand: 'schedules', midweek: 'schedules', meetings: 'schedules', cleaning: 'schedules', finance: 'schedules', reports: 'reports', paper: 'paper' };
const TOPICS = ['schedules', 'reports', 'paper'];
const WEEKLY = ['paper']; // შეხსენება: უბნები ხშირად გაიცემა, კრებას კი კვირაში ერთი მისდის
const WEEK = 7 * 86400 - 6 * 3600; // ცოტა ნაკლები, რომ იმავე დღეს, ოდნავ ადრე გაცემულმა უბანმაც გააგზავნოს
const LANGS = ['ka', 'ru', 'en'];
const TTL = 180 * 86400; // კრება, რომელსაც ნახევარი წელი არავინ გახსნის, თავისით იშლება
const MAX_DEVICES = 400;
const PER_IP = 120; // საათში; დარბაზის Wi-Fi-დან ბევრი ერთად ჩაეწერება
const PER_CHANNEL = 30; // გაგზავნა საათში
const PER_DAY = 5000; // ჩაწერა დღეში ყველა IP-დან ერთად
// სერვერი მხოლოდ ბრაუზერების პუშ-სერვისებს მიმართავს: სხვა მისამართზე მოთხოვნას ვერავინ გააგზავნინებს
const HOSTS = [/^fcm\.googleapis\.com$/, /^jmt17\.google\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

const okHost = (endpoint) => {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && HOSTS.some((h) => h.test(u.hostname));
  } catch (e) {
    return false;
  }
};
const b64 = (v, lo, hi) => typeof v === 'string' && v.length >= lo && v.length <= hi && /^[\w-]+=*$/.test(v);

function cleanSub(s) {
  const k = s && s.keys;
  if (!k || typeof s.endpoint !== 'string' || s.endpoint.length > 1000 || !okHost(s.endpoint)) return null;
  return b64(k.p256dh, 80, 100) && b64(k.auth, 20, 30) ? { endpoint: s.endpoint, keys: { p256dh: k.p256dh, auth: k.auth } } : null;
}

async function vapid(kv) {
  const read = async () => JSON.parse((await kv.cmd(['GET', 'push:vapid'])) || 'null');
  let keys = await read();
  if (!keys) {
    // ორმა ერთდროულად თუ სცადა, პირველის გასაღები რჩება
    await kv.cmd(['SET', 'push:vapid', JSON.stringify((await webpush()).generateVAPIDKeys()), 'NX']);
    keys = await read();
  }
  return keys;
}

/** პუშ-სერვისი საიტის მისამართს ითხოვს; ელფოსტას არ ვუთითებთ. */
const subject = (req) => `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || String(req.headers.host || 'example.com').split(':')[0]}`;

function createHandler(getKv, opts) {
  const deliver = (opts && opts.deliver) || (async (sub, body, options) => (await webpush()).sendNotification(sub, body, options));
  return async function handler(req, res) {
    const kv = typeof getKv === 'function' ? getKv() : getKv;
    if (!kv) return send(res, 503, { error: 'საიტის საცავი არ არის ჩართული' });
    try {
      if (req.method === 'GET') return send(res, 200, { key: (await vapid(kv)).publicKey });
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return send(res, 405, { error: 'method' });
      }
      const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim();
      if ((await kv.incr(`push:ip:${sha(ip)}`, 3600)) > PER_IP) return send(res, 429, { error: 'ძალიან ბევრი მოთხოვნა — სცადეთ მოგვიანებით' });
      const b = (await readBody(req)) || {};
      if (!b64(b.channel, 32, 64)) return send(res, 400, { error: 'channel' });
      const at = `push:c:${sha(b.channel)}`;

      if (b.do === 'on') {
        const sub = cleanSub(b.sub);
        const topics = TOPICS.filter((t) => Array.isArray(b.topics) && b.topics.includes(t));
        if (!sub || !topics.length) return send(res, 400, { error: 'sub' });
        const id = sha(sub.endpoint);
        if (!(await kv.cmd(['HEXISTS', at, id]))) {
          if ((await kv.cmd(['HLEN', at])) >= MAX_DEVICES) return send(res, 429, { error: 'ძალიან ბევრი მოწყობილობა' });
          if ((await kv.incr(`push:day:${new Date().toISOString().slice(0, 10)}`, 2 * 86400)) > PER_DAY) return send(res, 429, { error: 'დღევანდელი ლიმიტი ამოიწურა' });
        }
        await kv.cmd(['HSET', at, id, JSON.stringify({ sub, topics, lang: LANGS.includes(b.lang) ? b.lang : 'ka' })]);
        await kv.cmd(['EXPIRE', at, String(TTL)]);
        return send(res, 204);
      }
      if (b.do === 'off') {
        await kv.cmd(['HDEL', at, sha(b.endpoint || '')]);
        return send(res, 204);
      }
      if (b.do === 'send') {
        const topic = Object.hasOwn(KINDS, b.kind) ? KINDS[b.kind] : null;
        if (!topic) return send(res, 400, { error: 'kind' });
        if ((await kv.incr(`push:n:${sha(b.channel)}`, 3600)) > PER_CHANNEL) return send(res, 429, { error: 'ძალიან ბევრი შეტყობინება' });
        const list = (await kv.cmd(['HVALS', at])).map((x) => JSON.parse(x)).filter((x) => x.topics.includes(topic) && x.sub.endpoint !== b.from);
        if (!list.length) return send(res, 200, { sent: 0 });
        if (WEEKLY.includes(b.kind) && (await kv.incr(`push:${b.kind}:${sha(b.channel)}`, WEEK)) > 1) return send(res, 200, { sent: 0 });
        const keys = await vapid(kv);
        const options = { TTL: 2 * 86400, urgency: 'normal', topic: b.kind, timeout: 8000, vapidDetails: { subject: subject(req), ...keys } };
        const gone = [];
        const done = await Promise.allSettled(
          list.map((x) =>
            deliver(x.sub, JSON.stringify({ kind: b.kind, lang: x.lang }), options).catch((e) => {
              // მოწყობილობამ შეტყობინებები გამორთო ან პროგრამა წაშალა
              if (e.statusCode === 404 || e.statusCode === 410) gone.push(sha(x.sub.endpoint));
              throw e;
            })
          )
        );
        if (gone.length) await kv.cmd(['HDEL', at, ...gone]);
        return send(res, 200, { sent: done.filter((r) => r.status === 'fulfilled').length });
      }
      return send(res, 400, { error: 'do' });
    } catch (e) {
      const bad = e instanceof SyntaxError;
      return send(res, e.status || (bad ? 400 : 500), { error: e.status ? e.message : bad ? 'json' : 'server error' });
    }
  };
}

module.exports = createHandler(upstashKv);
Object.assign(module.exports, { createHandler, KINDS });
