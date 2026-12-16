/* დიაგნოსტიკა: ბოლო შეცდომები (localStorage, 50 ჩანაწერი — გვერდის თავიდან ჩატვირთვის მერეც რჩება) და
 * „ტექნიკური ინფორმაციის“ ტექსტი, რომელსაც ადამიანი აკოპირებს და მფლობელს უგზავნის.
 * კრების მონაცემები (სახელები, ტელეფონები, მისამართები) აქ არ ხვდება, ტოკენები და გასაღებები — არც. */
(function () {
  const KEY = 'ubnebi.diag';
  const MAX = 50;

  // ტოკენი ან გასაღები შეცდომის ტექსტში ან ბმულში — ვჭრით
  const clean = (s, max = 400) =>
    String(s == null ? '' : s)
      .replace(/ya29\.[\w.-]+/g, '[token]')
      .replace(/Bearer\s+[\w.-]+/gi, 'Bearer [token]')
      // k= — დროებითი ბმულის (view.html#…&k=) გაშიფვრის გასაღები
      .replace(/\b(access_token|token|key|k|sig|signature)=[^&\s"']+/gi, '$1=[…]')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);

  function list() {
    try {
      const a = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) {
      return [];
    }
  }

  /** kind — მოკლე ტიპი (js, promise, drive, network, sync, toast, rejected...), msg — ტექსტი, where — სად. */
  function log(kind, msg, where) {
    try {
      const all = list();
      const e = { at: new Date().toISOString(), kind: clean(kind, 20), msg: clean(msg) };
      if (where) e.where = clean(where, 160);
      const last = all[all.length - 1];
      // ერთი და იგივე ზედიზედ (მაგ. ყოველ ავტომატურ ცდაზე) — ერთ ჩანაწერად, რაოდენობით
      if (last && last.kind === e.kind && last.msg === e.msg && last.where === e.where) {
        last.n = (last.n || 1) + 1;
        last.at = e.at;
      } else all.push(e);
      localStorage.setItem(KEY, JSON.stringify(all.slice(-MAX)));
    } catch (err) {
      /* სავსე ან დაბლოკილი localStorage — დიაგნოსტიკა პროგრამას არ უნდა აფერხებდეს */
    }
  }

  function clear() {
    try {
      localStorage.removeItem(KEY);
    } catch (e) {
      /* ignore */
    }
  }

  const fileOf = (f) => String(f || '').split('?')[0].split('/').slice(-2).join('/');
  const stackTop = (stack) => {
    const line = String(stack || '').split('\n').find((l) => /\.js/.test(l));
    const m = line && line.match(/([\w./-]+\.js):(\d+):(\d+)/);
    return m ? `${fileOf(m[1])}:${m[2]}:${m[3]}` : '';
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(
      'error',
      (ev) => {
        const t = ev.target;
        // ჩავარდნილი სკრიპტი ან სტილი (რუკის ფილები და სურათები — არა: ოფლაინში ისინი ბევრია და ხმაურია)
        if (t && t !== window && t.tagName) {
          if (t.tagName === 'SCRIPT' || t.tagName === 'LINK') log('resource', `${t.tagName.toLowerCase()} not loaded`, fileOf(t.src || t.href));
          return;
        }
        log('js', ev.message || (ev.error && ev.error.message), ev.filename ? `${fileOf(ev.filename)}:${ev.lineno}:${ev.colno}` : stackTop(ev.error && ev.error.stack));
      },
      true
    );
    window.addEventListener('unhandledrejection', (ev) => {
      const r = ev.reason;
      log('promise', (r && r.message) || r, r && r.stack ? stackTop(r.stack) : '');
    });
  }

  /* ---------------- ტექნიკური ინფორმაცია ---------------- */

  const safe = (fn, dflt = '?') => {
    try {
      const v = fn();
      return v === undefined || v === null || v === '' ? dflt : v;
    } catch (e) {
      return dflt;
    }
  };
  const pad = (n) => String(n).padStart(2, '0');
  // ადგილობრივი დრო საათის სარტყლით — ადამიანი რომ წერს „11-ზე გაიჭედა“, ასე ემთხვევა
  function when(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    const off = -d.getTimezoneOffset();
    const tz = `${off >= 0 ? '+' : '-'}${pad(Math.floor(Math.abs(off) / 60))}${off % 60 ? pad(Math.abs(off) % 60) : ''}`;
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} (UTC${tz})`;
  }
  function ago(iso) {
    if (!iso) return '';
    const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (!isFinite(min)) return '';
    if (min < 1) return ' — just now';
    if (min < 120) return ` — ${min} min ago`;
    if (min < 2880) return ` — ${Math.round(min / 60)} h ago`;
    return ` — ${Math.round(min / 1440)} days ago`;
  }
  const short = (id) => (id ? `…${String(id).slice(-6)}` : '—');
  const yesNo = (v) => (v ? 'yes' : 'no');

  function device() {
    const ua = navigator.userAgent || '';
    const touch = (navigator.maxTouchPoints || 0) > 0;
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (touch && /Macintosh/.test(ua));
    const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    return {
      kind: mobile ? 'phone/tablet' : 'computer',
      screen: `${screen.width}×${screen.height} @${window.devicePixelRatio || 1}x, window ${window.innerWidth}×${window.innerHeight}`,
      installed: standalone ? 'yes (installed app)' : 'no (browser tab)',
      inApp: /FBAN|FBAV|FB_IAB|Instagram|Messenger|Viber|Line\/|MicroMessenger|; wv\)/i.test(ua) ? ' — in-app browser!' : '',
    };
  }

  async function storage() {
    const out = { used: '?', persisted: '?' };
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const e = await navigator.storage.estimate();
        out.used = `${(e.usage / 1048576).toFixed(1)} MB of ${(e.quota / 1048576).toFixed(0)} MB`;
      }
      if (navigator.storage && navigator.storage.persisted) out.persisted = (await navigator.storage.persisted()) ? 'yes' : 'no — the browser may clear it';
    } catch (e) {
      /* ignore */
    }
    return out;
  }

  /** ტექსტი გასაგზავნად. ველების სახელები ინგლისურია — ერთნაირად იკითხება, რა ენაზეც არ უნდა იყოს პროგრამა. */
  async function report() {
    const L = [];
    const add = (k, v) => L.push(`${k}: ${v}`);
    const APP = window.UBNEBI_APP || {};
    const D = window.Drive;
    const S = window.Sync;
    const LS = window.LocalStore;
    const meta = safe(() => LS.meta, {});
    const data = safe(() => LS.data, null);
    const dev = device();

    L.push('— ubnebi: technical info —');
    add('time', when(new Date().toISOString()));
    add('version', `${APP.version || '?'}${window.UBNEBI_VERSION ? ` (build ${window.UBNEBI_VERSION})` : ''}`);
    add('page', `${location.origin}${location.pathname}`);
    add('language', `${safe(() => window.I18N.lang)} (browser ${navigator.language || '?'})`);
    add('browser', clean(navigator.userAgent, 300));
    add('device', `${dev.kind}${dev.inApp}, ${dev.screen}`);
    add('installed', dev.installed);
    add('online', yesNo(navigator.onLine));
    add('offline cache', navigator.serviceWorker ? (navigator.serviceWorker.controller ? 'active' : 'not active') : 'unsupported');

    const mode = window.UBNEBI_MODE === 'server' ? 'server' : safe(() => (typeof isDemo === 'function' && isDemo() ? 'demo' : ''), '') || (D && D.available() ? 'google drive' : 'local only');
    add('mode', mode);

    if (D) {
      L.push('');
      const st = D.state || {};
      add('account', st.email || meta.user || '— not signed in');
      const left = st.token && st.tokenExp ? Math.round((st.tokenExp - Date.now()) / 60000) : null;
      add('google session', D.signedIn() ? `valid, ${left} min left` : st.token ? 'expired' : st.email ? 'expired (sign-in needed)' : 'none');
      if (st.needConsent) add('google consent', 'Drive permission not granted (checkbox)');
      if (st.error) add('google error', clean(st.error));
      const f = st.folder;
      add('congregation', f ? `${f.name || '?'} (${short(f.id)})` : meta.drive ? `stored but not loaded: ${meta.drive.name} (${short(meta.drive.id)})` : '— none chosen');
      if (f) add('drive files', `db.json ${f.dbId ? 'ok' : 'MISSING'}, images.pack ${f.packId ? 'ok' : 'MISSING'}`);
      if (meta.dataOf && f && meta.dataOf !== f.id) add('WARNING', `local data belongs to another congregation (${short(meta.dataOf)})`);
      add('role', `${meta.role || '?'}${f && f.role ? ` (drive: ${f.role})` : ''}`);
      add('can do', safe(() => LS.capabilities().join(', ') || 'nothing (strict mode, no role)'));
      add('clock difference', st.clockSkewMs == null ? 'unknown' : `${Math.round(st.clockSkewMs / 1000)} s${Math.abs(st.clockSkewMs) > 300000 ? ' — TOO BIG, fix the device clock' : ''}`);
    }

    L.push('');
    if (data) {
      add('data', `rev ${data.rev || 0}, ${safe(() => data.territories.length, 0)} territories, ${safe(() => data.members.length, 0)} members, ${safe(() => data.assignments.length, 0)} assignment records`);
    }
    add('last download', `${when(meta.lastPullAt)}${ago(meta.lastPullAt)}`);
    add('last publish', `${when(meta.lastPushAt)}${ago(meta.lastPushAt)}`);
    const pending = await Promise.resolve(safe(() => LS.sync.pendingCount(), null)).catch(() => null);
    add('unpublished changes', meta.dirty ? `yes${pending != null ? ` (${pending})` : ''}` : 'no');
    if (S) {
      const ss = S.state || {};
      add('sync', `${ss.remote ? 'connected' : 'not connected'}${ss.busy ? `, busy: ${ss.busyText || '…'}` : ''}${ss.images ? `, images ${ss.images.done}/${ss.images.total}` : ''}`);
      if (ss.error) add('sync error', clean(ss.error));
    }
    add('drive version', short(meta.remoteSig));
    const sto = await storage();
    add('storage', sto.used);
    add('storage kept', sto.persisted);

    const errs = list();
    L.push('');
    L.push(`errors (${errs.length}${errs.length >= MAX ? `, last ${MAX}` : ''}):`);
    if (!errs.length) L.push('  none');
    for (const e of errs.slice().reverse()) L.push(`  ${when(e.at)} [${e.kind}]${e.n > 1 ? ` ×${e.n}` : ''} ${e.msg}${e.where ? ` @ ${e.where}` : ''}`);
    return L.join('\n');
  }

  const api = { log, list, clear, report, clean };
  if (typeof window !== 'undefined') window.Diag = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
