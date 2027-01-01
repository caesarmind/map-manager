/* =========================================================
   უბნების მენეჯერი — Google Drive, როგორც კრების საერთო საცავი

   კრება = საქაღალდე მფლობელის Drive-ში:
     უბნები — <კრება>/
       db.json      ← მონაცემები; ვერსია (rev) ფაილის appProperties.rev-შია, რომ
                      კონფლიქტი ერთი პატარა მოთხოვნით შემოწმდეს
       images.pack  ← ყველა სურათი ერთ ფაილში (src/imagepack.js) — drive.file უფლება საქაღალდის
                      შვილებზე არ ვრცელდება, ამიტომ მოწვეული ორ ფაილს ერთხელ ირჩევს

   ავტორიზაცია — Google Identity Services (token model, მხოლოდ drive.file scope):
   აპი ხედავს მხოლოდ იმ ფაილებს, რომლებიც თავად შექმნა ან მომხმარებელმა Picker-ით აირჩია.
   მოწვევა — Drive-ის გაზიარება (permissions), წერილს Drive თავად აგზავნის.

   Sync.js-ისთვის ეს ფაილი იძლევა Drive.remote-ს: fetch / store / imageIndex / readImage / writeImages.
   ========================================================= */
(function () {
  'use strict';

  if (window.UBNEBI_MODE === 'server') return;

  const { imagepack } = window.Ubnebi;

  const SCOPE = 'https://www.googleapis.com/auth/drive.file openid email profile';
  const API = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  const FOLDER = 'application/vnd.google-apps.folder';
  const APP_KEY = 'ubnebi'; // appProperties — ჩვენი საქაღალდეების ამოსაცნობად
  const TOKEN_KEY = 'ubnebi.gtoken';
  const CFG_KEY = 'ubnebi.google';
  const CREATING_KEY = 'ubnebi.creating';

  /* ---------------- კონფიგურაცია ---------------- */
  // აწყობისას config.js-ში ჩაწერილი (google.config.json) ან ხელით შენახული (პარამეტრები)
  function config() {
    let local = null;
    try {
      local = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
    } catch (e) {
      local = null;
    }
    const c = { ...(window.UBNEBI_GOOGLE || {}), ...(local || {}) };
    if (!c.clientId) return null;
    // Project number = OAuth client id-ის რიცხვითი პრეფიქსი
    if (!c.appId) c.appId = (String(c.clientId).match(/^(\d+)-/) || [])[1] || '';
    return c;
  }
  function saveConfig(c) {
    if (c && c.clientId) localStorage.setItem(CFG_KEY, JSON.stringify(c));
    else localStorage.removeItem(CFG_KEY);
  }

  /* ---------------- მდგომარეობა ---------------- */
  const state = {
    email: null,
    token: null,
    tokenExp: 0,
    folder: null, // { id, name, webViewLink, ownerEmail, role, dbId, packId }
    error: null,
    needConsent: false, // წინა შესვლისას Drive-ის უფლება არ მოგვცეს — შემდეგზე თანხმობის ეკრანი ძალით
    clockSkewMs: null, // ამ მოწყობილობის საათი მინუს Google-ის საათი (ბოლო ჩაწერისას); კონფლიქტს updatedAt წყვეტს
  };

  /** ჩაწერის პასუხის modifiedTime Google-ის საათია: ვადარებთ მოთხოვნის შუა მომენტს. */
  function noteServerTime(modifiedTime, sentAt) {
    const server = Date.parse(modifiedTime || '');
    if (!Number.isFinite(server)) return;
    state.clockSkewMs = Math.round((sentAt + Date.now()) / 2 - server);
  }
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn(state));

  const signedIn = () => !!state.token && Date.now() < state.tokenExp - 60000;
  const connected = () => signedIn() && !!state.folder;

  /* ---------------- Google-ის სკრიპტები ---------------- */
  const scripts = new Map();
  function loadScript(src) {
    if (!scripts.has(src)) {
      scripts.set(
        src,
        new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = src;
          s.async = true;
          s.onload = resolve;
          s.onerror = () => {
            // ჩავარდნა არ ინახება: უინტერნეტოდ გახსნილმა პროგრამამ ინტერნეტის დაბრუნებისას თავიდან უნდა სცადოს
            scripts.delete(src);
            s.remove();
            reject(new Error(_t('ვერ ჩაიტვირთა {src}', { src })));
          };
          document.head.appendChild(s);
        })
      );
    }
    return scripts.get(src);
  }
  // თუ ბიბლიოთეკა უკვე არის (ან ტესტში ჩანაცვლებულია), ხელახლა არ იტვირთება
  const loadGis = () => (window.google && window.google.accounts ? Promise.resolve() : loadScript('https://accounts.google.com/gsi/client'));
  // ინტერნეტი დაბრუნდა — GIS წინასწარ იტვირთება, რომ შესვლის დაწკაპუნებაზე მზად იყოს
  if (typeof window !== 'undefined') window.addEventListener('online', () => config() && loadGis().catch(() => {}));
  const loadPicker = () =>
    window.google && window.google.picker
      ? Promise.resolve()
      : loadScript('https://apis.google.com/js/api.js').then(() => new Promise((res) => window.gapi.load('picker', res)));

  /* ---------------- ავტორიზაცია ---------------- */
  function restoreToken() {
    try {
      const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
      if (t && t.email) state.email = t.email;
      if (t && t.token && t.exp > Date.now() + 60000) {
        state.token = t.token;
        state.tokenExp = t.exp;
      }
    } catch (e) {
      /* ignore */
    }
  }
  function saveToken() {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: state.token, exp: state.tokenExp, email: state.email }));
  }

  /** ფონური მოთხოვნა: მომხმარებელს ახლახან არაფერზე დაუჭერია (ან გვერდი დამალულია), ანუ Google-ის ფანჯარას ის არ ელოდება. */
  const TOKEN_WAIT_MS = 120000;
  function unattended() {
    const ua = typeof navigator !== 'undefined' && navigator.userActivation;
    return (typeof document !== 'undefined' && document.visibilityState === 'hidden') || !!(ua && !ua.isActive);
  }

  /** GIS-ის popup-ის გაშვება სინქრონულად (დაწკაპუნების კონტექსტში, რომ iPhone/Safari-მ არ დაბლოკოს).
   *  ფონურ მოთხოვნას ვადა აქვს: თუ Google არც პასუხს აბრუნებს და არც შეცდომას, სინქრონიზაცია სამუდამოდ „მიმდინარე“ რჩებოდა.
   *  დაწკაპუნებით დაწყებულ შესვლას ვადა არ აქვს — ადამიანი შეიძლება პაროლს კრეფდეს. */
  function requestToken(c, prompt, hint) {
    return new Promise((settle, fail) => {
      const wait = unattended() ? window.__tokenWaitMs || TOKEN_WAIT_MS : 0;
      let timer = null;
      const resolve = (v) => (clearTimeout(timer), settle(v));
      const reject = (e) => (clearTimeout(timer), fail(e));
      if (wait) timer = setTimeout(() => fail(new Error(_t('Google-მა შესვლას არ უპასუხა. დააჭირეთ „შესვლას“ და სცადეთ თავიდან.'))), wait);
      const cfg = {
        client_id: c.clientId,
        scope: SCOPE,
        callback: (r) => (r && r.access_token ? resolve(r) : reject(new Error((r && r.error_description) || (r && r.error) || _t('შესვლა ვერ მოხერხდა')))),
        error_callback: (e) =>
          reject(
            new Error(
              e && e.type === 'popup_closed'
                ? _t('შესვლის ფანჯარა დაიხურა')
                : e && e.type === 'popup_failed_to_open'
                  ? _t('ბრაუზერმა Google-ის შესვლის ფანჯარა დაბლოკა. მისამართის ზოლში დააჭირეთ დაბლოკილი ფანჯრის ნიშანს, აირჩიეთ „ყოველთვის დაშვება“ ამ საიტისთვის და შესვლას თავიდან დააჭირეთ.')
                  : (e && e.message) || _t('შესვლა ვერ მოხერხდა')
            )
          ),
      };
      if (hint) cfg.hint = hint;
      const client = window.google.accounts.oauth2.initTokenClient(cfg);
      const req = { prompt: prompt || '' };
      if (hint) req.hint = hint;
      client.requestAccessToken(req);
    });
  }

  /**
   * ტოკენის მოთხოვნა. prompt: '' — ჩუმად (თუ თანხმობა უკვე იყო, hint-ით ანგარიშის არჩევის გარეშე),
   * 'consent' / 'select_account' — ფანჯრით. ბრაუზერი popup-ს მხოლოდ მომხმარებლის დაწკაპუნებაზე უშვებს.
   */
  async function signIn(prompt) {
    const c = config();
    if (!c) throw new Error(_t('Google-ის კონფიგურაცია არ არის (Client ID)'));
    const p = state.needConsent ? 'consent' : prompt || '';
    const bound = state.folder && state.folder.accountEmail ? state.folder.accountEmail : '';
    const hint = p === 'select_account' ? '' : bound || state.email || '';
    if (!(window.google && window.google.accounts)) await loadGis();
    return adopt(await requestToken(c, p, hint));
  }

  /** Google-ის პასუხის მიღება (შესვლის ფანჯრიდან ან სრული გვერდიდან): უფლებისა და ანგარიშის შემოწმება, ტოკენის შენახვა. */
  async function adopt(resp) {
    const bound = state.folder && state.folder.accountEmail ? state.folder.accountEmail : '';
    // Google უფლებებს ცალ-ცალკე ჩამრთველებით აჩვენებს — Drive-ის გარეშე ტოკენი გამოუსადეგარია
    const granted = String(resp.scope || '').split(/\s+/);
    if (!granted.includes('https://www.googleapis.com/auth/drive.file')) {
      state.needConsent = true;
      notify();
      throw new Error(_t('Google-ის ფანჯარაში Drive-ის უფლება არ იყო მონიშნული. შედით თავიდან და მონიშნეთ „See, edit, create, and delete only the specific Google Drive files you use with this app“'));
    }
    const u = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${resp.access_token}` } }).then((r) => r.json());
    const email = u.email || null;
    // წვდომა მოხსნილია: სხვა ანგარიშით შესვლა დაშვებულია, კრება მასზე მხოლოდ მაშინ გადადის, თუ მართლა უჩანს (regained)
    if (bound && email && !LocalStore.meta.lost && window.Ubnebi.domain.canonEmail(email) !== window.Ubnebi.domain.canonEmail(bound)) {
      throw new Error(_t('ეს კრება სხვა ანგარიშითაა დაკავშირებული ({email}). შედით იმავე ანგარიშით ან ჯერ მოხსენით კრება ამ მოწყობილობაზე.', { email: bound }));
    }
    state.needConsent = false;
    state.token = resp.access_token;
    state.tokenExp = Date.now() + (Number(resp.expires_in) || 3600) * 1000;
    state.email = email;
    saveToken();
    await LocalStore.sync.setUser(state.email);
    if (state.folder && !state.folder.accountEmail && state.email) {
      await saveFolder({ ...state.folder, accountEmail: state.email });
    }
    state.error = null;
    notify();
    return state.email;
  }

  /** გასვლა მხოლოდ ამ მოწყობილობაზე: oauth2.revoke() Google-ის თანხმობას ყველა მოწყობილობაზე გააუქმებდა. */
  function signOut() {
    state.token = null;
    state.tokenExp = 0;
    localStorage.removeItem(TOKEN_KEY);
    picked.clear();
    notify();
  }

  function reset() {
    state.email = null;
    state.token = null;
    state.tokenExp = 0;
    state.folder = null;
    state.error = null;
    state.needConsent = false;
    packHeader = null;
    picked.clear();
    notify();
  }

  function ensureToken() {
    if (signedIn()) return Promise.resolve(state.token);
    // ვადა გავიდა — სინქრონულად ვიწყებთ signIn-ს, რომ დაწკაპუნების კონტექსტი (iPhone) არ დაიკარგოს
    return signIn('').then(() => state.token);
  }

  /* ---------------- Drive REST ---------------- */
  class DriveError extends Error {
    constructor(status, message) {
      super(message);
      this.name = 'DriveError';
      this.status = status;
    }
  }

  async function drive(method, path, opts, retry = true) {
    const o = opts || {};
    const token = await ensureToken();
    const u = new URL(path.startsWith('http') ? path : API + path);
    for (const [k, v] of Object.entries(o.query || {})) if (v !== undefined) u.searchParams.set(k, v);
    const headers = { Authorization: `Bearer ${token}`, ...(o.headers || {}) };
    let body = o.body;
    if (body && !(body instanceof Blob) && !(body instanceof FormData) && typeof body !== 'string') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const what = `${method} ${u.pathname.replace(/^\/(upload\/)?drive\/v3/, '').replace(/[\w-]{20,}/g, (id) => '…' + id.slice(-6))}`;
    let res;
    try {
      res = await fetch(u, { method, headers, body, cache: 'no-store' });
    } catch (e) {
      if (window.Diag) Diag.log('network', `${what}: ${e.message}`);
      throw e;
    }
    if (res.status === 401 && retry) {
      // Google-მა ტოკენი არ მიიღო: შენახულსაც ვივიწყებთ, თორემ გვერდის გახსნაზე ან სხვა ჩანართის ჩაწერაზე (adoptStored) ბრუნდებოდა
      state.token = null;
      state.tokenExp = 0;
      saveToken();
      return drive(method, path, opts, false);
    }
    if (!res.ok) throw await failure(res, what);
    if (o.raw) return res;
    if (res.status === 204) return null;
    return res.json();
  }

  /** Drive-ის შეცდომის პასუხი → DriveError გასაგები ტექსტით (reason — Google-ის მიზეზის კოდი). */
  async function failure(res, what) {
    let msg = `HTTP ${res.status}`;
    let reason = '';
    try {
      const err = (await res.json()).error || {};
      msg = err.message || msg;
      reason = (err.errors && err.errors[0] && err.errors[0].reason) || '';
    } catch (e) {
      /* პასუხი JSON არ არის */
    }
    if (window.Diag) Diag.log('drive', `${what} → ${res.status}: ${msg}`);
    const e = new DriveError(res.status, describeError(res.status, msg, reason));
    e.reason = reason;
    return e;
  }

  const BUSY_REASONS = ['userRateLimitExceeded', 'rateLimitExceeded', 'sharingRateLimitExceeded', 'dailyLimitExceeded'];

  function describeError(status, msg, reason) {
    // 403 ყოველთვის უფლებას არ ნიშნავს: Google ამავე კოდით ამბობს, რომ ადგილი გათავდა ან მოთხოვნა ბევრია
    if (reason === 'storageQuotaExceeded' || reason === 'teamDriveFileLimitExceeded')
      return _t('Google Drive სავსეა: კრების მფლობელმა ადგილი უნდა გაათავისუფლოს (drive.google.com → „საცავი“). მანამდე ცვლილებები მხოლოდ ამ მოწყობილობაზე ინახება.');
    if (BUSY_REASONS.includes(reason)) return _t('Drive: ძალიან ბევრი მოთხოვნა — სცადეთ ცოტა ხანში');
    // გაზიარება მისამართზე, რომელზეც Google-ის ანგარიში არ არის (Google-ის ინგლისური პასუხის ნაცვლად)
    if (/no Google account|not a valid Google account|Google account associated/i.test(msg))
      return _t('ამ მისამართზე Google-ის ანგარიში ვერ მოიძებნა. შეამოწმეთ მართლწერა. თუ მისამართი სწორია, მოწვეულმა ჯერ ამ ელფოსტით Google-ის ანგარიში უნდა შექმნას (accounts.google.com) ან Gmail-ის მისამართი მოგცეთ.');
    if (status === 403) return _t('Drive: უფლება არ არის ({msg})', { msg });
    if (status === 404) {
      return state.email
        ? _t('Drive: ფაილი ვერ მოიძებნა — შესაძლოა წაშლილია, წვდომა მოხსნილია ან სხვა ანგარიშით ხართ შესული ({email})', { email: state.email })
        : _t('Drive: ფაილი ვერ მოიძებნა — შესაძლოა წაშლილია ან წვდომა მოხსნილია');
    }
    if (status === 429) return _t('Drive: ძალიან ბევრი მოთხოვნა — სცადეთ ცოტა ხანში');
    return `Drive: ${msg}`;
  }

  /* ---------------- ატვირთვა ---------------- */
  const MULTIPART_MAX = 4 * 1024 * 1024; // Drive-ის multipart ლიმიტი 5 MB-ია; დიდი ფაილი — resumable

  /** multipart/related — მეტამონაცემები + შიგთავსი ერთ მოთხოვნაში (შექმნა ან განახლება). */
  function multipart(method, path, metadata, blob, query) {
    const boundary = `ubnebi${Math.random().toString(36).slice(2)}`;
    const head =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`;
    const body = new Blob([head, blob, `\r\n--${boundary}--`]);
    return drive(method, path, {
      query: { ...(query || {}), uploadType: 'multipart' },
      body,
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    });
  }

  /** resumable — დიდი ფაილებისთვის (images.pack): ჯერ სესია, მერე ბაიტები ერთი PUT-ით. */
  async function resumable(method, path, metadata, blob, query) {
    const type = blob.type || 'application/octet-stream';
    const res = await drive(method, path, {
      query: { ...(query || {}), uploadType: 'resumable' },
      body: metadata,
      headers: { 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(blob.size) },
      raw: true,
    });
    const location = res.headers.get('Location');
    if (!location) throw new DriveError(500, _t('Drive: ატვირთვის სესია ვერ გაიხსნა'));
    const put = await fetch(location, { method: 'PUT', headers: { 'Content-Type': type, Authorization: `Bearer ${await ensureToken()}` }, body: blob });
    if (!put.ok) {
      const e = await failure(put, 'PUT upload');
      throw e.reason ? e : new DriveError(put.status, _t('Drive: ატვირთვა ვერ დასრულდა (HTTP {status})', { status: put.status }));
    }
    return put.json();
  }

  const upload = (method, path, metadata, blob, query) =>
    blob.size > MULTIPART_MAX ? resumable(method, path, metadata, blob, query) : multipart(method, path, metadata, blob, query);

  const FOLDER_FIELDS = 'id,name,webViewLink,capabilities(canEdit,canShare),owners(emailAddress,displayName),trashed,appProperties';
  const FILE_FIELDS = 'id,name,size,trashed,appProperties,headRevisionId,md5Checksum,modifiedTime';
  const children = (parentId, extra) =>
    drive('GET', '/files', {
      query: { q: `'${parentId}' in parents and trashed=false${extra ? ' and ' + extra : ''}`, fields: `files(${FILE_FIELDS},mimeType)`, pageSize: 100 },
    }).then((r) => r.files || []);

  /* ---------------- კრება (საქაღალდე) ----------------
     drive.file უფლება ფაილ-ფაილ იძლევა წვდომას: საქაღალდის არჩევა შვილებზე არ ვრცელდება.
     ამიტომ კრება = საქაღალდე + ორი ფაილი (db.json, images.pack), რომლებსაც მფლობელი ქმნის,
     მოწვეული კი Picker-ით ერთხელ ირჩევს; რედაქტორები ფაილებს მხოლოდ ანახლებენ. */
  const DB_NAME = 'db.json';
  const PACK_NAME = 'images.pack';

  function roleOf(meta) {
    if ((meta.owners || []).some((o) => o.emailAddress === state.email)) return 'owner';
    return meta.capabilities && meta.capabilities.canEdit ? 'editor' : 'viewer';
  }

  async function saveFolder(folder) {
    if (folder && !folder.accountEmail) folder = { ...folder, accountEmail: state.email || LocalStore.meta.user || '' };
    state.folder = folder;
    await LocalStore.sync.setDrive(
      folder ? { id: folder.id, name: folder.name, dbId: folder.dbId, packId: folder.packId, accountEmail: folder.accountEmail || '' } : null
    );
    // მოხსნისას (folder = null) როლი რჩება: მოხსნამ უფლებები არ უნდა გაზარდოს
    if (folder) await LocalStore.sync.setRole(folder.role);
    notify();
  }

  /** კრების ფაილების id-ები საქაღალდის თვისებებში (მფლობელის აპი წერს): სიაში მოწვეულს ისინი არ უჩანს, id-ით კი პოულობს. */
  function hintOf(meta) {
    const p = meta.appProperties || {};
    return { dbId: p.dbId || null, packId: p.packId || null };
  }

  function folderInfo(meta) {
    const owner = (meta.owners || [])[0] || {};
    return { id: meta.id, name: meta.name, webViewLink: meta.webViewLink, ownerEmail: owner.emailAddress || '', ownerName: owner.displayName || '', role: roleOf(meta), hint: hintOf(meta) };
  }

  /** საქაღალდის მეტამონაცემები + როლი (გახსნისას და ყოველ განახლებაზე მოწმდება). */
  async function inspectFolder(id) {
    const meta = await drive('GET', `/files/${id}`, { query: { fields: FOLDER_FIELDS } });
    if (meta.trashed) throw new DriveError(404, _t('კრების საქაღალდე წაშლილია (ნაგავში)'));
    return folderInfo(meta);
  }

  /**
   * ამ ანგარიშს კრების საქაღალდე აღარ უჩანს? სხვა შეცდომა (ინტერნეტი, ლიმიტი, ერთი ფაილის 404, ნაგავში გადატანილი
   * საქაღალდე) ამას არ ნიშნავს. მფლობელს არასოდეს ვუმალავთ: თუ საქაღალდე წაიშალა, მისი ასლი შეიძლება ერთადერთია.
   */
  async function accessGone() {
    if (!state.folder || !signedIn() || LocalStore.meta.role === 'owner') return false;
    try {
      await drive('GET', `/files/${state.folder.id}`, { query: { fields: 'id' } });
      return false;
    } catch (e) {
      return e instanceof DriveError && (e.status === 404 || (e.status === 403 && e.reason === 'insufficientFilePermissions'));
    }
  }

  /** საქაღალდე ისევ უჩანს (შესაძლოა სხვა ანგარიშს) — კრება ამ ანგარიშს ებმის. */
  const regained = () => saveFolder({ ...state.folder, accountEmail: state.email || state.folder.accountEmail });

  /** თუ ერთი სახელით ორი ფაილია (მაგ. ხელით დაკოპირებული), ყველა მოწყობილობა ერთსა და იმავეს ირჩევს: მეტი ვერსიით, მერე id-ით. */
  function pickFile(list, name) {
    const rev = (f) => Number((f.appProperties && f.appProperties.rev) || 0);
    const same = list.filter((f) => f.name === name).sort((a, b) => rev(b) - rev(a) || (a.id < b.id ? -1 : 1));
    return same[0] ? same[0].id : null;
  }

  /** საქაღალდის თვისებაში ჩაწერილი ფაილი, თუ ამ აპს უჩანს. */
  async function hinted(hint, key, name) {
    const m = hint && hint[key] ? await fileMeta(hint[key]) : null;
    return m && m.name === name ? m.id : null;
  }

  /** ადრე (სხვა მოწყობილობაზე) არჩეული ფაილი: საქაღალდის სიაში მოწვეულს ის არ უჩანს, საერთო ძებნაში კი ჩანს.
   *  მხოლოდ ამ საქაღალდის ფაილი ვარგა: ადამიანს სხვა კრების db.json-იც შეიძლება უჩანდეს. */
  async function searchFile(folderId, name) {
    const r = await drive('GET', '/files', { query: { q: `name='${name}' and trashed=false`, fields: `files(${FILE_FIELDS},parents)`, pageSize: 100 } });
    return pickFile((r.files || []).filter((f) => (f.parents || []).includes(folderId)), name);
  }

  /** საქაღალდის ორი ფაილის მოძებნა — მფლობელს ყველა უჩანს, მოწვეულს მხოლოდ არჩეულები. */
  async function locateFiles(folderId, hint) {
    const out = { dbId: null, packId: null };
    try {
      const kids = await children(folderId);
      out.dbId = pickFile(kids, DB_NAME);
      out.packId = pickFile(kids, PACK_NAME);
    } catch (e) {
      /* სია ვერ წავიკითხეთ — ქვემოთ id-ით და ძებნით ვცდით */
    }
    for (const [key, name] of [['dbId', DB_NAME], ['packId', PACK_NAME]]) {
      if (out[key]) continue;
      try {
        out[key] = (await hinted(hint, key, name)) || (await searchFile(folderId, name));
      } catch (e) {
        /* ვერ ვიპოვეთ — ფაილებს Picker-ით აირჩევს */
      }
    }
    return out;
  }

  function readCreating() {
    try {
      return JSON.parse(localStorage.getItem(CREATING_KEY) || 'null');
    } catch (e) {
      return null;
    }
  }
  function writeCreating(v) {
    try {
      if (v) localStorage.setItem(CREATING_KEY, JSON.stringify(v));
      else localStorage.removeItem(CREATING_KEY);
    } catch (e) {
      /* ignore */
    }
  }

  async function createCongregation(name, data) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error(_t('კრების დასახელება აუცილებელია'));
    await ensureToken();
    // წინა შეწყვეტილი მცდელობა: იგივე სახელით ვაგრძელებთ, სხვა სახელით — ძველ დაუსრულებელს ვშლით
    const prev = readCreating();
    let folderId = null;
    let existing = { dbId: null, packId: null };
    if (prev && prev.id && (!prev.email || prev.email === state.email)) {
      if (prev.name === clean) {
        const m = await fileMeta(prev.id);
        if (m) {
          folderId = prev.id;
          existing = await locateFiles(folderId);
        } else writeCreating(null);
      } else {
        await drive('DELETE', `/files/${prev.id}`).catch(() => {});
        writeCreating(null);
      }
    }
    if (!folderId) {
      // ჯერ 'creating' ნიშნით იქმნება, რომ შუაში გაწყვეტისას listMine()-ში ცარიელი კრება არ გამოჩნდეს
      const created = await drive('POST', '/files', {
        query: { fields: 'id' },
        body: { name: `უბნები — ${clean}`, mimeType: FOLDER, writersCanShare: false, appProperties: { [APP_KEY]: 'creating', congregation: clean } },
      });
      folderId = created.id;
      writeCreating({ id: folderId, name: clean, email: state.email || '' });
    }
    try {
      // ორივე ფაილი მაშინვე იქმნება writersCanShare:false-ით, რომ რედაქტორმა ცალკე ვერ გააზიაროს
      let dbId = existing.dbId;
      if (!dbId) {
        const db = await multipart(
          'POST',
          `${UPLOAD}/files`,
          { name: DB_NAME, parents: [folderId], mimeType: 'application/json', writersCanShare: false, appProperties: { rev: '0', [APP_KEY]: 'db' } },
          new Blob([JSON.stringify(data || {})], { type: 'application/json' }),
          { fields: 'id' }
        );
        dbId = db.id;
      }
      let packId = existing.packId;
      if (!packId) {
        const packParts = imagepack.empty().parts;
        const pk = await multipart(
          'POST',
          `${UPLOAD}/files`,
          { name: PACK_NAME, parents: [folderId], mimeType: 'application/octet-stream', writersCanShare: false, appProperties: { [APP_KEY]: 'images' } },
          new Blob(packParts, { type: 'application/octet-stream' }),
          { fields: 'id' }
        );
        packId = pk.id;
      }
      const meta = await drive('PATCH', `/files/${folderId}`, {
        query: { fields: FOLDER_FIELDS },
        body: { appProperties: { [APP_KEY]: 'congregation', congregation: clean, dbId, packId } },
      });
      writeCreating(null);
      await saveFolder({ ...folderInfo(meta), dbId, packId });
      return state.folder;
    } catch (e) {
      const deleted = await drive('DELETE', `/files/${folderId}`).then(
        () => true,
        () => false
      );
      if (deleted) writeCreating(null);
      throw e;
    }
  }

  /** ამ აპით შექმნილი/გახსნილი კრების საქაღალდეები (drive.file — მხოლოდ ისინი ჩანს). */
  async function listMine() {
    const r = await drive('GET', '/files', {
      query: {
        q: `mimeType='${FOLDER}' and appProperties has { key='${APP_KEY}' and value='congregation' } and trashed=false`,
        fields: 'files(id,name,owners(emailAddress),modifiedTime)',
        pageSize: 50,
      },
    });
    return r.files || [];
  }

  const SIDE_RE = /^(stand|reports(-.+)?)\.json$/;
  /** სტენდისა და ანგარიშების ფაილები, რომლებიც ამ ადამიანმა აპით უკვე გახსნა (სხვა მოწყობილობაზეც): კრების საქაღალდე
   *  ყველას არ აქვს, ზოგს მხოლოდ ფაილი ეზიარება. აბრუნებს [{ id, name }]. */
  async function listSide() {
    const out = [];
    for (const kind of ['stand', 'reports']) {
      const r = await drive('GET', '/files', { query: { q: `appProperties has { key='${APP_KEY}' and value='${kind}' } and trashed=false`, fields: 'files(id,name)', pageSize: 100 } });
      out.push(...(r.files || []).filter((f) => SIDE_RE.test(f.name)));
    }
    return out;
  }
  /** სტენდის ან ანგარიშების ფაილის არჩევა: ids — მხოლოდ ამათგან, თუ არა — გაზიარებულებიდან. აბრუნებს, აირჩია თუ არა. */
  async function pickSide(ids, title) {
    const docs = ids
      ? await pick('ids', { ids, multi: true, title: _t('აირჩიეთ თქვენი ჯგუფის ფაილი (reports-…) და დააჭირეთ „Select“') })
      : await pick('files', { multi: true, mime: 'application/json', title: title || _t('მონიშნეთ reports.json და თქვენი ჯგუფის reports-… (ან stand.json) და დააჭირეთ „Select“') });
    if (!docs) return false;
    if (!docs.some((d) => SIDE_RE.test(d.name))) throw new Error(_t('აირჩიეთ ფაილი reports.json ან stand.json'));
    return true;
  }

  async function connect(folderId) {
    const info = await inspectFolder(folderId);
    const files = await locateFiles(folderId, info.hint);
    packHeader = null;
    await saveFolder({ ...info, ...files });
    return state.folder;
  }

  async function disconnect() {
    packHeader = null;
    await saveFolder(null);
  }

  const filesMissing = () => !state.folder || !state.folder.dbId || !state.folder.packId;

  /* ---------------- Picker ---------------- */
  async function pick(kind, opts) {
    const c = config();
    const o0 = opts || {};
    // სრული გვერდიდან ახლახან დაბრუნებული არჩევანი: იგივე მოქმედება თავიდან გაეშვა და პასუხს აქ იღებს
    if (returned && Date.now() - returned.at < 120000) {
      const docs = returned.docs;
      returned = null;
      return docs;
    }
    returned = null;
    if (fullPage()) return pickGo(kind, o0);
    if (!c || !c.apiKey || !c.appId) throw new Error(_t('Picker-ისთვის საჭიროა API key და Project number (პარამეტრები)'));
    await ensureToken();
    await loadPicker();
    const gp = window.google.picker;
    const o = opts || {};
    return new Promise((resolve) => {
      const views = [];
      if (kind === 'ids') {
        // მოწვევის ბმულიდან: მხოლოდ კრების საქაღალდე და მისი ორი ფაილი, ერთ ფანჯარაში
        views.push(new gp.DocsView(gp.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(true).setFileIds(o.ids.join(',')));
      } else if (kind === 'folder') {
        views.push(new gp.DocsView(gp.ViewId.FOLDERS).setOwnedByMe(false).setIncludeFolders(true).setSelectFolderEnabled(true));
        views.push(new gp.DocsView(gp.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true));
      } else {
        // კონკრეტული საქაღალდის შიგთავსი — მოწვეული ორივე ფაილს ერთად ნიშნავს
        const v = new gp.DocsView(gp.ViewId.DOCS).setIncludeFolders(false);
        if (o.parent) v.setParent(o.parent);
        else v.setOwnedByMe(false);
        if (o.mime) v.setMimeTypes(o.mime);
        views.push(v);
      }
      let b = new gp.PickerBuilder()
        .setDeveloperKey(c.apiKey)
        .setAppId(c.appId)
        .setOAuthToken(state.token)
        .setTitle(o.title || (kind === 'folder' ? _t('აირჩიეთ კრების საქაღალდე („უბნები — …“)') : _t('მონიშნეთ ორივე ფაილი: db.json და images.pack')))
        .setCallback((d) => {
          if (d.action === gp.Action.PICKED) resolve(d.docs || []);
          else if (d.action === gp.Action.CANCEL) resolve(null);
        });
      // Picker-ის ენა: რუსულ/ინგლისურ ინტერფეისზე — იგივე; ქართულზე Google თავად ირჩევს
      if (window.I18N && I18N.lang !== 'ka') b = b.setLocale(I18N.lang);
      if (o.multi) b = b.enableFeature(gp.Feature.MULTISELECT_ENABLED);
      for (const v of views) b = b.addView(v);
      b.build().setVisible(true);
    });
  }

  /* ---------------- არჩევა Google-ის სრულ გვერდზე ----------------
     iPhone-ზე ჩაშენებული ფანჯარა (Picker) არ არის საიმედო: ბრაუზერი მას Google-ის ქუქებს უბლოკავს („Can't access your
     Google Account“) ან ფაილებს არ აჩვენებს. ამიტომ იქ ადამიანი Google-ის გვერდზე გადადის, ირჩევს და უკან ბრუნდება:
     მისამართის ბოლოში (#…) მოდის არჩეული ფაილების id-ები და ტოკენი. ტოკენი სერვერზე არ გადის, როგორც ჩვეულებრივი შესვლისას. */
  const GO_KEY = 'ubnebi.pickGo';
  const FULL_KEY = 'ubnebi.pickFull'; // '1' / '0': ხელით ჩართვა ან გამორთვა (ტესტი, სხვა მოწყობილობა)
  const FULL_ORIGINS = ['https://jwmanager.vercel.app'];
  let returned = null; // { docs, at }
  let resumeTag = '';
  function fullPage() {
    const forced = localStorage.getItem(FULL_KEY);
    if (forced === '1' || forced === '0') return forced === '1';
    // Google მხოლოდ წინასწარ ჩაწერილ მისამართზე აბრუნებს (OAuth client → Authorized redirect URIs)
    if (!FULL_ORIGINS.includes(location.origin)) return false;
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  }
  /** რა გაგრძელდეს დაბრუნების მერე (ღილაკის სელექტორი საწყის ეკრანზე). */
  const resumeWith = (tag) => void (resumeTag = tag || '');
  function pickGo(kind, o) {
    const c = config();
    if (!c) throw new Error(_t('Google-ის კონფიგურაცია არ არის (Client ID)'));
    const st = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(GO_KEY, JSON.stringify({ state: st, at: Date.now(), resume: resumeTag }));
    const p = new URLSearchParams({ client_id: c.clientId, scope: SCOPE, redirect_uri: `${location.origin}/`, response_type: 'token', prompt: 'consent', trigger_onepick: 'true', state: st });
    if (o.multi) p.set('allow_multiple', 'true');
    if (kind === 'ids') p.set('file_ids', o.ids.join(','));
    if (kind === 'ids' || kind === 'folder') p.set('allow_folder_selection', 'true');
    if (kind === 'folder') p.set('mimetypes', FOLDER);
    else if (o.mime) p.set('mimetypes', o.mime);
    if (state.email) p.set('login_hint', state.email);
    const url = `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
    if (window.__pickGoTo) window.__pickGoTo(url); // ტესტი: გვერდი არ იცვლება
    else location.assign(url);
    return new Promise(() => {}); // გვერდი იცვლება; გაგრძელება დაბრუნების მერე (pickBack)
  }
  // დაბრუნებული პასუხი მისამართიდან მაშინვე იშლება: ტოკენი ისტორიაში და ბმულში არ რჩება
  const backRaw = (() => {
    const h = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    if (!h.get('state') || !(h.get('access_token') || h.get('error'))) return null;
    history.replaceState(null, '', location.pathname + location.search);
    return h;
  })();
  let backDone = false;
  /** გაშვებისას: სრული გვერდიდან დაბრუნება. აბრუნებს null-ს ან { error } | { resume, count }. */
  async function pickBack() {
    if (!backRaw || backDone) return null;
    backDone = true;
    let go = null;
    try {
      go = JSON.parse(localStorage.getItem(GO_KEY) || 'null');
    } catch (e) {
      go = null;
    }
    localStorage.removeItem(GO_KEY);
    // სხვისი ან ძველი პასუხი (state არ ემთხვევა) არ მიიღება
    if (!go || go.state !== backRaw.get('state') || Date.now() - go.at > 30 * 60000) return null;
    if (!backRaw.get('access_token')) return { error: _t('ფაილი არ აირჩა') };
    try {
      await adopt({ access_token: backRaw.get('access_token'), expires_in: backRaw.get('expires_in'), scope: backRaw.get('scope') });
    } catch (e) {
      return { error: e.message };
    }
    const ids = String(backRaw.get('picked_file_ids') || '').split(',').filter(Boolean);
    const docs = [];
    for (const id of ids) {
      const m = await drive('GET', `/files/${id}`, { query: { fields: 'id,name,mimeType' } }).catch(() => null);
      if (m) docs.push({ id: m.id, name: m.name, mimeType: m.mimeType });
    }
    for (const d of docs) picked.set(d.id, d.name);
    if (!docs.length) return { error: _t('ფაილი არ აირჩა') };
    returned = { docs, at: Date.now() };
    return { resume: go.resume || '', count: docs.length };
  }

  /** მოწვეული უერთდება: ირჩევს გაზიარებულ საქაღალდეს; თუ შიგთავსი არ ჩანს — მერე ორივე ფაილს. */
  async function joinByPicker() {
    const docs = await pick('folder');
    if (!docs) return null;
    const doc = docs[0];
    if (docs.some((d) => SIDE_RE.test(d.name))) return { side: true }; // საქაღალდის ნაცვლად თავისი ფაილი აირჩია
    if (doc.mimeType !== FOLDER) throw new Error(_t('აირჩიეთ საქაღალდე, არა ფაილი'));
    await connect(doc.id);
    if (!state.folder.dbId) await pickFiles();
    return state.folder;
  }

  /**
   * მოწვევის პირადი ბმულით შეერთება (?join=<საქაღალდე>&f=<db>,<pack>,<stand>).
   * თუ ეს საქაღალდე აპს უკვე ხელმისაწვდომია (მაგ. სხვა მოწყობილობაზე არჩეული) — პირდაპირ;
   * თუ არა — Picker მხოლოდ ამ ელემენტებს აჩვენებს, ადამიანი ყველას ნიშნავს და „Select“ (ტელეფონზე — სათითაოდ).
   */
  async function joinByLink(folderId, fileIds) {
    try {
      await connect(folderId);
      if (!filesMissing()) return state.folder;
      picked.set(folderId, '');
      if (state.folder.dbId) picked.set(state.folder.dbId, DB_NAME);
      if (state.folder.packId) picked.set(state.folder.packId, PACK_NAME);
    } catch (e) {
      /* ჯერ არ ჩანს — Picker-ით */
    }
    const files = (fileIds || []).filter(Boolean);
    const ids = [folderId, ...files].filter((id) => !picked.has(id));
    const left = await pickAll(ids, [folderId, ...files.slice(0, 2)], _t('კრების მოწვევა: მონიშნეთ ყველა (საქაღალდე და ფაილები) და დააჭირეთ „Select“'), pickedNames());
    if (left.includes(folderId)) return null;
    try {
      await connect(folderId);
    } catch (e) {
      picked.clear(); // წვდომა მოხსნილია: შემდეგ ცდაზე ყველაფერი თავიდან აირჩევა
      throw e;
    }
    const next = { ...state.folder };
    for (const id of files) {
      if (picked.get(id) === DB_NAME) next.dbId = id;
      else if (picked.get(id) === PACK_NAME) next.packId = id;
    }
    await saveFolder(next);
    // ძველ ბმულში ფაილები არ წერია, ან ჩაწერილი ფაილი Drive-ზე აღარ არის (ფანჯარა ცარიელი იყო) — მაშინ საქაღალდის შიგნიდან
    if (!state.folder.dbId || (filesMissing() && files.length < 2)) {
      let failed = null;
      try {
        await pickFiles();
      } catch (e) {
        failed = e;
      }
      if (!state.folder.dbId) {
        // ფანჯარა შუა გზაზე დახურა: ნახევრად გახსნილი კრება არ რჩება, არჩეული კი შემდეგ ცდაზე აღარ მოეთხოვება
        await disconnect();
        if (failed) throw failed;
        return null;
      }
    }
    return state.folder;
  }

  /** ამ გვერდზე უკვე არჩეული ფაილები (id → სახელი): შუა გზაზე დახურული შეერთება იქიდან გრძელდება. */
  const picked = new Map();

  /**
   * ყველა ფაილის არჩევა. ტელეფონზე Google-ის ფანჯარა ერთ ჯერზე მხოლოდ ერთს ნიშნავს,
   * ამიტომ დარჩენილებზე ის თავიდან იხსნება. need — აუცილებლები: როცა რამდენიმე ერთად მოინიშნა და
   * ესენი უკვე არის, დანარჩენს აღარ ვთხოვთ. აბრუნებს აურჩეველ id-ებს (ფანჯარა დახურა).
   */
  async function pickAll(ids, need, title, already) {
    let left = [...ids];
    const done = [...(already || [])]; // სახელები: ფანჯრის სათაურსა და ეკრანზე ჩანს, რა არის უკვე არჩეული
    const show = (on) => {
      state.picking = on && done.length ? { done: [...done], left: left.length } : null;
      notify();
    };
    try {
      while (left.length) {
        show(true);
        const docs = await pick('ids', { ids: left, multi: left.length > 1, title: done.length ? _t('არჩეულია: {done}. დარჩა {n}: აირჩიეთ შემდეგი და დააჭირეთ „Select“', { done: done.join(', '), n: left.length }) : title });
        if (!docs) break;
        for (const d of docs) picked.set(d.id, d.name);
        const rest = left.filter((id) => !docs.some((d) => d.id === id));
        if (rest.length === left.length) break;
        done.push(...docs.map((d) => d.name).filter(Boolean));
        left = rest;
        if (docs.length > 1 && !left.some((id) => need.includes(id))) break;
      }
    } finally {
      show(false);
    }
    return left;
  }

  /** ამ გვერდზე უკვე არჩეულის სახელები (შუა გზაზე დახურული არჩევის ეკრანისთვის). */
  const pickedNames = () => [...picked.values()].filter(Boolean);

  /** db.json და images.pack-ის არჩევა საქაღალდის შიგნიდან (Picker პირდაპირ იქ იხსნება), ერთად ან სათითაოდ. */
  async function pickFiles() {
    if (!state.folder) throw new Error(_t('ჯერ კრება აირჩიეთ'));
    let done = false;
    do {
      const { dbId, packId } = state.folder;
      const name = dbId && !packId ? PACK_NAME : packId && !dbId ? DB_NAME : '';
      // id-ები თუ ვიცით, ფანჯარა პირდაპირ ამ ფაილებს აჩვენებს: გაზიარებული საქაღალდის შიგთავსი მოწვეულს შეიძლება ცარიელი დახვდეს
      const hint = state.folder.hint || {};
      const ids = [!dbId && hint.dbId, !packId && hint.packId].filter(Boolean);
      const known = ids.length === [dbId, packId].filter((x) => !x).length && ids.length > 0;
      const docs = await pick(known ? 'ids' : 'files', { ...(known ? { ids } : { parent: state.folder.id }), multi: true, title: name ? _t('აირჩიეთ ფაილი {name} და დააჭირეთ „Select“', { name }) : '' });
      if (!docs) return done;
      const next = { ...state.folder };
      for (const d of docs) {
        if (d.name === DB_NAME) next.dbId = d.id;
        else if (d.name === PACK_NAME) next.packId = d.id;
      }
      if (next.dbId === dbId && next.packId === packId) {
        if (done) return true; // მეორე წრეზე იგივე ფაილი აირჩია: რაც არის, იმით იხსნება
        throw new Error(_t('აირჩიეთ ფაილები სახელით db.json და images.pack'));
      }
      packHeader = null;
      await saveFolder(next);
      done = true;
    } while (filesMissing());
    return true;
  }

  /* ---------------- გაზიარება ---------------- */
  /** ჩემი permission id: ფაილების უფლებებში Drive ადამიანს ამით აღნიშნავს. */
  async function myId() {
    const r = await drive('GET', '/about', { query: { fields: 'user(permissionId)' } });
    return (r.user && r.user.permissionId) || '';
  }

  async function members() {
    if (!state.folder) return [];
    const r = await drive('GET', `/files/${state.folder.id}/permissions`, { query: { fields: 'permissions(id,type,role,emailAddress,displayName)' } });
    return (r.permissions || []).filter((p) => p.type === 'user');
  }

  async function invite(email, role, message) {
    if (!state.folder) throw new Error(_t('ჯერ კრება აირჩიეთ'));
    const clean = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error(_t('არასწორი ელფოსტა'));
    return drive('POST', `/files/${state.folder.id}/permissions`, {
      query: { sendNotificationEmail: 'true', emailMessage: message || '', fields: 'id,role,emailAddress' },
      body: { role: role === 'reader' ? 'reader' : 'writer', type: 'user', emailAddress: clean },
    });
  }

  /* ყოფილ მფლობელს (გადაცემის შემდეგ) db.json-სა და images.pack-ზე საკუთარი, პირდაპირი უფლება რჩება —
     საქაღალდის უფლების შეცვლა მათ არ ეხება. ამიტომ როლის შეცვლა და მოხსნა ჯერ საქაღალდეზე ხდება,
     მერე კი ფაილებზე, თუ იქ უფლება კიდევ დარჩა (მემკვიდრეობითი საქაღალდესთან ერთად უკვე შეიცვალა). */
  // საქაღალდის უფლების შეცვლის შემდეგ Drive ფაილის სიაში ძველ (მემკვიდრეობით) უფლებას ცოტა ხანს კიდევ აჩვენებს,
  // შეცვლაზე კი „Permission not found“-ს აბრუნებს — ეს უკვე გაქრა, შეცდომა არ არის (ნამდვილ Google-ზე ნანახი)
  const gone404 = (p) =>
    p.catch((e) => {
      if (!(e instanceof DriveError && e.status === 404)) throw e;
    });

  /* მემკვიდრეობითი უფლება საქაღალდესთან ერთად თვითონ იცვლება, ოღონდ ფაილზე ძველი როლი ორიოდე წამს კიდევ ჩანს; მისი შეცვლა ან წაშლა კი
     403-ს აბრუნებს (ნამდვილ Google-ზე ნანახი). ამიტომ მხოლოდ ფაილის საკუთარ უფლებას ვეხებით. */
  const isInherited = (p) => !!(p.permissionDetails && p.permissionDetails.length) && p.permissionDetails.every((d) => d.inherited);
  // ფაილზე საკუთარი უფლებაც და მემკვიდრეობითიც თუ არის, Drive უარს ამბობს, სანამ საქაღალდის ცვლილება ფაილამდე მივა — ვიცდით და ვიმეორებთ
  const LAG_REASONS = ['cannotModifyInheritedPermission', 'cannotDeletePermission'];
  async function settled(run) {
    for (let i = 0; ; i++) {
      try {
        return await gone404(run());
      } catch (e) {
        if (i >= 5 || !LAG_REASONS.includes(e.reason)) throw e;
        await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
      }
    }
  }

  async function directLeft(permissionId) {
    const out = [];
    const own = (r) => (r.permissions || []).find((x) => x.id === permissionId && !isInherited(x));
    for (const [key, name] of [['dbId', DB_NAME], ['packId', PACK_NAME]]) {
      const f = await locate(key, name);
      if (!f) continue;
      const p = own(await drive('GET', `/files/${f.id}/permissions`, { query: { fields: 'permissions(id,role,permissionDetails)' } }));
      if (p) out.push({ fileId: f.id, role: p.role });
    }
    const sid = standHint();
    if (sid && (await fileMeta(sid))) {
      const p = own(await drive('GET', `/files/${sid}/permissions`, { query: { fields: 'permissions(id,role,permissionDetails)' } }));
      if (p) out.push({ fileId: sid, role: p.role });
    }
    return out;
  }

  /** მფლობელობის გადმოცემის მერე საქაღალდე ძველი მფლობელის „ჩემს Drive“-ში რჩება და ის უფლებას იქიდან იღებს: Drive მის მოხსნასა და
      როლის შეცვლაზე უარს ამბობს (შემოწმებულია ნამდვილ Google-ზე). ამიტომ საქაღალდე ჩვენს Drive-ში გადმოგვაქვს; სხვების უფლება რჩება. */
  async function ownPlace() {
    const m = await drive('GET', `/files/${state.folder.id}`, { query: { fields: 'parents,ownedByMe' } });
    if (m.ownedByMe && !(m.parents || []).length) await drive('PATCH', `/files/${state.folder.id}`, { query: { addParents: 'root', fields: 'id' }, body: {} });
  }

  async function changeRole(permissionId, role) {
    // მნახველს ანგარიშები არ ეკუთვნის. ფაილები კრების საქაღალდის გარეთაა და საქაღალდის როლი მათ არ ეხება — ცალკე იხსნება,
    // და პირველი: თუ ვერ მოიხსნა, საქაღალდეზე ჯერ არაფერი შეცვლილა და მცდელობა თავიდან მეორდება
    if (role !== 'writer') await reports.drop(permissionId);
    await ownPlace();
    const res = await drive('PATCH', `/files/${state.folder.id}/permissions/${permissionId}`, { query: { fields: 'id,role' }, body: { role } });
    for (const x of await directLeft(permissionId)) {
      if (x.role !== role && x.role !== 'owner') await settled(() => drive('PATCH', `/files/${x.fileId}/permissions/${permissionId}`, { query: { fields: 'id,role' }, body: { role } }));
    }
    return res;
  }

  async function revoke(permissionId) {
    // ანგარიშების ფაილები კრების საქაღალდის გარეთაა და ცალკე ეზიარება — მათზეც იხსნება, და პირველი: თუ რომელიმეზე
    // ვერ მოიხსნა, ადამიანი წევრების სიაში რჩება და მოხსნა თავიდან მეორდება (თორემ სიიდან გაქრებოდა, ფაილი კი დარჩებოდა)
    await reports.drop(permissionId);
    await ownPlace();
    try {
      await drive('DELETE', `/files/${state.folder.id}/permissions/${permissionId}`);
    } catch (e) {
      if (e.status !== 404) throw e; // საქაღალდეზე უკვე მოხსნილია (შეწყვეტილი მცდელობა) — ფაილებს მაინც ვამოწმებთ
    }
    for (const x of await directLeft(permissionId)) {
      if (x.role !== 'owner') await settled(() => drive('DELETE', `/files/${x.fileId}/permissions/${permissionId}`));
    }
  }

  /* ---------------- მფლობელობის გადაცემა ----------------
     Drive-ში მფლობელობა ფაილ-ფაილ გადადის: საქაღალდე, db.json, images.pack. მფლობელი სთავაზობს
     (pendingOwner), ახალი მფლობელი თავისი აპიდან იღებს (transferOwnership) — ასე ორივე ჩვეულებრივ
     Gmail-ზე მუშაობს (შემოწმებულია ნამდვილ Google-ზე, spike/transfer.html). ძველი მფლობელი რედაქტორი ხდება. */
  const canonOf = (e) => window.Ubnebi.domain.canonEmail(e);
  /** დაშიფრულ კრებაში ანგარიშების სარჩევი ყველას ჩაწერით აქვს: „მივიღე“ ფაილის თვისებებში იწერება (secure-files.js). */
  const encrypted = () => !!window.Devices && Devices.secureOn();

  /** ანგარიშების ფაილები (სარჩევი და ჯგუფები), რომლებიც ამ აპს უჩანს. */
  async function reportIds() {
    const rep = [];
    const rid = LocalStore.reportsHint ? LocalStore.reportsHint() : null;
    if (rid && (await fileMeta(rid))) {
      rep.push(rid);
      try {
        const idx = await reports.fetch(rid);
        for (const g of (idx && idx.groups) || []) if (g && g.fileId && (await fileMeta(g.fileId))) rep.push(g.fileId);
      } catch (e) {
        /* სარჩევი ვერ წაიკითხა — მხოლოდ ის გადადის */
      }
    }
    return rep;
  }

  async function kitIds() {
    if (!state.folder) throw new Error(_t('კრება არ არის არჩეული'));
    const db = await locate('dbId', DB_NAME);
    const pack = await locate('packId', PACK_NAME);
    // სტენდის ცხრილიც კრების ფაილია — მფლობელობასთან ერთად გადადის (თუ ამ აპს უჩანს)
    const sid = standHint();
    const st = sid ? await fileMeta(sid) : null;
    // ანგარიშების ფაილებიც (სარჩევი და ჯგუფები) — თუ ამ აპს უჩანს
    const rep = await reportIds();
    return [state.folder.id, db && db.id, pack && pack.id, st && st.id, ...rep].filter(Boolean);
  }

  async function permOf(fileId, email) {
    const r = await drive('GET', `/files/${fileId}/permissions`, { query: { fields: 'permissions(id,type,role,emailAddress,pendingOwner)' } });
    const c = canonOf(email);
    return (r.permissions || []).find((p) => p.type === 'user' && p.emailAddress && canonOf(p.emailAddress) === c) || null;
  }

  /* Drive საქაღალდესთან ერთად შიგთავსსაც გადასცემს, ახალი მფლობელის აპს კი (drive.file) ყოველდღიური ასლების
     საქაღალდე არ უჩანს — მისი გამო მთელი გადაცემა უარყოფილია (შემოწმებულია ნამდვილ Google-ზე). ამიტომ
     შეთავაზებისას „ასლები“ ძველი მფლობელის Drive-ის ფესვში გადადის (მისი რჩება), გაუქმებისას — ბრუნდება. */
  const PARKED_PROP = 'ubnebiBackupsOf';
  async function parkBackups(on) {
    const f = state.folder;
    // drive.file-ით „ჩემი Drive“-ის ფესვი (files/root) არ ჩანს, მისი id კი კრების საქაღალდის მშობელია
    const meta = await drive('GET', `/files/${f.id}`, { query: { fields: 'parents' } });
    const rootId = (meta.parents && meta.parents[0]) || 'root';
    if (on) {
      const dirs = await children(f.id, `mimeType='${FOLDER}' and appProperties has { key='${APP_KEY}' and value='backups' }`);
      for (const d of dirs) {
        await drive('PATCH', `/files/${d.id}`, {
          query: { addParents: rootId, removeParents: f.id, fields: 'id' },
          body: { name: `${BACKUP_DIR} — ${f.name}`, appProperties: { [APP_KEY]: 'backups-parked', [PARKED_PROP]: f.id } },
        });
      }
      return dirs.length;
    }
    const r = await drive('GET', '/files', {
      query: { q: `mimeType='${FOLDER}' and appProperties has { key='${PARKED_PROP}' and value='${f.id}' } and trashed=false`, fields: 'files(id,parents)' },
    });
    for (const d of r.files || []) {
      await drive('PATCH', `/files/${d.id}`, {
        query: { addParents: f.id, removeParents: (d.parents || []).join(',') || rootId, fields: 'id' },
        body: { name: BACKUP_DIR, appProperties: { [APP_KEY]: 'backups', [PARKED_PROP]: null } },
      });
    }
    return (r.files || []).length;
  }

  /** ანგარიშების ფაილები, რომლებიც ამ ადამიანს ცალკე მოწვევით აქვს (სარჩევი — წაკითხვით). როლით მიცემული აქ არ შედის. */
  async function invitedReports(ids, email) {
    const out = [];
    for (const id of ids) {
      const p = await permOf(id, email);
      if (id === ids[0] && (!p || (p.role !== 'reader' && !encrypted()))) return [];
      if (p) out.push(id);
    }
    return out;
  }

  /** შეთავაზებისას მიცემული წვდომა ანგარიშებზე უკან: რჩება had (ცალკე მოწვევა); როლით ან ყველა ჯგუფზე მოწვეულს — ყველაფერი. */
  async function ungrantReports(email, { had, role } = {}) {
    if (role) return;
    const ids = await reportIds();
    if (!ids.length) return;
    const full = window.Ubnebi.reports.normalizeIndex(await reports.fetch(ids[0])).full || [];
    const keep = had || [];
    // სარჩევი ბოლოს: თუ შუაში გაწყდა, თავიდან ცდა დანარჩენსაც პოულობს
    for (const id of [...ids.slice(1), ids[0]]) {
      const p = await permOf(id, email);
      if (!p || p.role === 'owner') continue;
      const all = full.includes(p.id);
      if (!all && !keep.includes(id)) await reports.revoke(id, p.id);
      else if (id === ids[0] && p.role === 'writer' && !encrypted()) await drive('PATCH', `/files/${id}/permissions/${p.id}`, { query: { fields: 'id,role' }, body: { role: 'reader' } });
    }
  }

  /** on=true — შეთავაზება (ადამიანი რედაქტორი უნდა იყოს); აბრუნებს had-ს (ანგარიშების რომელი ფაილები ჰქონდა ცალკე მოწვევით).
      on=false — გაუქმება. o = { had, role } — role: ანგარიშები როლითაც ეკუთვნის. */
  async function offerOwnership(email, on, o) {
    if (on) {
      // ჯერ შემოწმება, რომ ადამიანს წვდომა აქვს — ასლები მანამდე არ გადავიტანოთ
      if (!(await permOf(state.folder.id, email))) throw new Error(_t('{email} კრებაზე წვდომა არ აქვს', { email }));
      // ანგარიშების ფაილები კრების საქაღალდის გარეთაა: ახალ მფლობელს ცალკე ეზიარება, თორემ ვერ გადაეცემა
      const rep = await reportIds();
      const had = rep.length ? await invitedReports(rep, email) : [];
      try {
        await reports.grant(rep, [email]);
        await parkBackups(true);
        await setPending(email, true);
      } catch (e) {
        // შეთავაზება შუაში ჩავარდა — ასლები უკან ბრუნდება და დასმული ნიშნები იხსნება, რომ ნახევრად არ დარჩეს
        await setPending(email, false).catch(() => {});
        await parkBackups(false).catch(() => {});
        await ungrantReports(email, { ...o, had }).catch(() => {});
        throw e;
      }
      return had;
    }
    await setPending(email, false);
    await ungrantReports(email, o);
    await parkBackups(false);
  }

  /** შეთავაზების შემდეგ შექმნილი ფაილები (ახალი ჯგუფის ანგარიშები, სტენდის ცხრილი) — ახალ მფლობელს ისინიც ეთავაზება. */
  async function offerFiles(ids, email) {
    await reports.grant(ids, [email]);
    await setPending(email, true, ids);
  }

  async function setPending(email, on, only) {
    for (const id of only || (await kitIds())) {
      const p = await permOf(id, email);
      if (!p) {
        if (on) throw new Error(_t('{email} კრებაზე წვდომა არ აქვს', { email }));
        continue;
      }
      if (p.role === 'owner' || (!on && !p.pendingOwner)) continue;
      // გაუქმებისას როლი არ იცვლება: ამასობაში მნახველად გადაყვანილი ისევ რედაქტორი არ უნდა გახდეს
      await drive('PATCH', `/files/${id}/permissions/${p.id}`, { query: { fields: 'id,role,pendingOwner' }, body: { role: on ? 'writer' : p.role, pendingOwner: !!on } });
    }
  }

  /** ახალი მფლობელის მხარე. შეწყვეტის შემდეგ თავიდან გაშვება უსაფრთხოა: უკვე მიღებულს გამოტოვებს. */
  async function acceptOwnership() {
    const about = await drive('GET', '/about', { query: { fields: 'user(permissionId,emailAddress)' } });
    const pid = about.user && about.user.permissionId;
    const me = canonOf(state.email || (about.user && about.user.emailAddress));
    // კრება საქაღალდე, db.json და images.pack-ია. სტენდის ან ანგარიშების ფაილი თუ ვერ გადმოვიდა (მაგ. შეთავაზების
    // შემდეგ შეიქმნა), მიღება არ ჩერდება: სანახევროდ გადაცემულ კრებას არც ძველი მფლობელი ეყოლებოდა და არც ახალი
    const left = [];
    const ids = await kitIds();
    const core = new Set([state.folder.id, state.folder.dbId, state.folder.packId]);
    for (const id of ids) {
      let name = '';
      try {
        const f = await drive('GET', `/files/${id}`, { query: { fields: 'name,owners(emailAddress)' } });
        name = f.name || '';
        if ((f.owners || []).some((o) => canonOf(o.emailAddress) === me)) continue;
        await drive('PATCH', `/files/${id}/permissions/${pid}`, { query: { transferOwnership: 'true', fields: 'id,role' }, body: { role: 'owner' } });
      } catch (e) {
        if (core.has(id) || !(e instanceof DriveError)) throw e;
        left.push(name || id);
      }
    }
    const info = await inspectFolder(state.folder.id);
    await saveFolder({ ...state.folder, ...info });
    if (info.role !== 'owner') return null;
    // თუ ადრე ამ კრების მფლობელი ვიყავი, ჩემი მაშინ გატანილი ასლები საქაღალდეში ბრუნდება
    await parkBackups(false).catch(() => {});
    await ownPlace().catch((e) => window.Diag && Diag.log('drive', e.message));
    // ძველი მფლობელის ბოლო ვერსიის დრო Drive-ის საათით (არა მოწყობილობის): ამის შემდეგ მისი ვერსიები რედაქტორისაა
    let until = null;
    try {
      const hist = await remote.revisions();
      const last = hist && hist.list[hist.list.length - 1];
      until = (last && last.at) || null;
    } catch (e) {
      /* ისტორია არ ჩანს */
    }
    return { until: until || new Date().toISOString(), left };
  }

  /** ძველი მფლობელის წვდომის მოხსნა სამივე ფაილზე. თავიდან გაშვება უსაფრთხოა. */
  async function removeEverywhere(email) {
    let pid = null;
    for (const id of await kitIds()) {
      const p = await permOf(id, email);
      if (p && p.role !== 'owner') pid = p.id;
    }
    if (pid) await revoke(pid);
  }

  /* ---------------- დროებითი ბმულები ----------------
     დაშიფრული ასლი მფლობელის Drive-ის ფესვში (კრების საქაღალდის გარეთ), „ბმულის მქონე ყველას“ წაკითხვით.
     Drive „ყველას“ წვდომაზე ვადას არ უშვებს, ამიტომ ვადაგასულს მფლობელის აპი შლის (shareCleanup). */
  const SHARE_PROP = 'ubnebiShare';

  async function shareUpload(bytes, expiresAt) {
    const meta = { name: `ubnebi-share-${Date.now()}.bin`, mimeType: 'application/octet-stream', appProperties: { [SHARE_PROP]: '1', expiresAt } };
    const f = await multipart('POST', `${UPLOAD}/files`, meta, new Blob([bytes], { type: 'application/octet-stream' }), { fields: 'id' });
    try {
      await drive('POST', `/files/${f.id}/permissions`, { query: { fields: 'id' }, body: { type: 'anyone', role: 'reader' } });
    } catch (e) {
      await drive('DELETE', `/files/${f.id}`).catch(() => {});
      throw e;
    }
    return f.id;
  }

  async function shareDelete(id) {
    try {
      await drive('DELETE', `/files/${id}`);
    } catch (e) {
      if (!(e instanceof DriveError && e.status === 404)) throw e;
    }
  }

  /** ამ ანგარიშის ყველა დროებითი ბმულის ფაილი: [{ id, expiresAt }] */
  async function shareList() {
    const r = await drive('GET', '/files', {
      query: { q: `'me' in owners and appProperties has { key='${SHARE_PROP}' and value='1' } and trashed=false`, fields: 'files(id,appProperties)', spaces: 'drive' },
    });
    return (r.files || []).map((f) => ({ id: f.id, expiresAt: (f.appProperties || {}).expiresAt || '' }));
  }

  /** ვადაგასულების წაშლა; აბრუნებს წაშლილების რაოდენობას. */
  async function shareCleanup(now) {
    const t = now || Date.now();
    let n = 0;
    for (const f of await shareList()) {
      if (f.expiresAt && Date.parse(f.expiresAt) <= t) {
        await shareDelete(f.id);
        n++;
      }
    }
    return n;
  }

  /* ---------------- ყოველდღიური ასლები ----------------
     Drive ჩვეულებრივი ფაილის ძველ ვერსიებს 30 დღეში ან 100 ახალი ვერსიის შემდეგ შლის, ავტომატური
     გამოქვეყნება კი ვერსიებს სწრაფად ხარჯავს. ამიტომ მფლობელის აპი დღეში ერთხელ საერთო ასლს ინახავს
     კრების საქაღალდის ქვესაქაღალდეში „ასლები“: ბოლო BACKUP_DAYS დღე და თითო თვეზე ერთი, BACKUP_MONTHS თვე.
     აღდგენა: ფაილის ჩამოტვირთვა Drive-იდან → პარამეტრები → იმპორტი. */
  const BACKUP_DIR = 'ასლები';
  const BACKUP_PREFIX = 'backup-jw-'; // სარეზერვო ასლის სახელის თავი: Drive-ის სიაში აქტუალური ფაილისგან გასარჩევად
  const BACKUP_DAYS = 14;
  const BACKUP_MONTHS = 12;
  const BACKUP_KEY = 'ubnebi.backupDay';

  /** რომელი ასლები რჩება: names — '<prefix>-YYYY-MM-DD.json'; აბრუნებს წასაშლელების სიას. */
  function backupsToDrop(names, prefix = 'db', ext = 'json') {
    const re = new RegExp(`^${prefix}-(\\d{4}-\\d{2}-\\d{2})\\.${ext}$`);
    const days = names.map((n) => (re.exec(n) || [])[1]).filter(Boolean).sort().reverse();
    const keep = new Set(days.slice(0, BACKUP_DAYS));
    const months = new Map(); // თვე → ამ თვის პირველი ასლი
    for (const d of [...days].reverse()) if (!months.has(d.slice(0, 7))) months.set(d.slice(0, 7), d);
    [...months.values()].sort().reverse().slice(0, BACKUP_MONTHS).forEach((d) => keep.add(d));
    return days.filter((d) => !keep.has(d)).map((d) => `${prefix}-${d}.${ext}`);
  }

  const BACKUP_STATE = 'ubnebi.backupState';
  /** ბოლო ასლი ამ მოწყობილობიდან: { day, error } — პარამეტრებში საჩვენებლად. */
  function backupState(next) {
    const f = state.folder;
    if (!f) return null;
    let all = {};
    try {
      all = JSON.parse(localStorage.getItem(BACKUP_STATE) || '{}') || {};
      if (next) localStorage.setItem(BACKUP_STATE, JSON.stringify({ ...all, [f.id]: { ...all[f.id], ...next } }));
    } catch (e) {
      /* localStorage არ არის */
    }
    return next ? { ...all[f.id], ...next } : all[f.id] || null;
  }

  /** ერთი ასლი საქაღალდეში dirId, ძველების გაწმენდით. */
  async function putBackup(dirId, prefix, day, json, sealed) {
    const existing = await children(dirId, "appProperties has { key='" + APP_KEY + "' and value='backup' }");
    const ext = sealed ? 'ubnebi' : 'json';
    const bare = `${prefix}-${day}.${ext}`;
    const name = BACKUP_PREFIX + bare;
    // ძველი სახელით (წინსართის გარეშე) შენახული ასლები გადაერქმევა: ჯგუფის ფაილს (reports-….json) რომ არ ჰგავდეს
    const old = new RegExp(`^${prefix}-\\d{4}-\\d{2}-\\d{2}\\.${ext}$`);
    for (const x of existing) {
      if (!old.test(x.name)) continue;
      const to = BACKUP_PREFIX + x.name;
      if (existing.some((y) => y.name === to)) continue; // ორივე სახელით არის: ძველი ქვევით წაიშლება, როცა ვადა გაუვა
      await drive('PATCH', `/files/${x.id}`, { body: { name: to } })
        .then(() => (x.name = to))
        .catch(() => {});
    }
    const strip = (n) => (n.startsWith(BACKUP_PREFIX) ? n.slice(BACKUP_PREFIX.length) : n);
    const blob = sealed || new Blob([JSON.stringify(json)], { type: 'application/json' });
    if (!existing.some((x) => strip(x.name) === bare)) {
      await upload('POST', `${UPLOAD}/files`, { name, parents: [dirId], mimeType: blob.type, writersCanShare: false, appProperties: { [APP_KEY]: 'backup' } }, blob, { fields: 'id' });
    }
    const drop = new Set(backupsToDrop([...existing.map((x) => strip(x.name)), bare], prefix, ext));
    for (const x of existing) if (drop.has(strip(x.name))) await drive('DELETE', `/files/${x.id}`).catch(() => {});
  }

  function backupsDone() {
    try {
      return JSON.parse(localStorage.getItem(BACKUP_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }
  /** დღევანდელი ასლი ჯერ გასაკეთებელია? */
  const backupDue = (day) => !!state.folder && backupsDone()[state.folder.id] !== day;

  async function backupDir() {
    const f = state.folder;
    const dirs = await children(f.id, `mimeType='${FOLDER}' and appProperties has { key='${APP_KEY}' and value='backups' }`);
    if (dirs[0]) return dirs[0].id;
    const made = await drive('POST', '/files', {
      query: { fields: 'id' },
      body: { name: BACKUP_DIR, mimeType: FOLDER, parents: [f.id], writersCanShare: false, appProperties: { [APP_KEY]: 'backups' } },
    });
    return made.id;
  }
  /** დაშიფრული კრების დღის ასლი: აღდგენის ფურცლის კოდით დაშიფრული სარეზერვო ფაილი (Devices.backup). */
  async function sealedBackup(blob, day) {
    const f = state.folder;
    if (!f || f.role !== 'owner' || !signedIn() || !encrypted() || !Devices.keep() || !backupDue(day)) return false;
    await putBackup(await backupDir(), 'kreba', day, null, blob);
    localStorage.setItem(BACKUP_KEY, JSON.stringify({ ...backupsDone(), [f.id]: day }));
    backupState({ day, error: null });
    return true;
  }

  /** დღის ასლი (მხოლოდ მფლობელი; დღეში ერთხელ). json — საერთო ასლი, როგორც Drive-ზეა. more = { stand, reports }:
      სტენდის ცხრილი იმავე საქაღალდეში ინახება, ანგარიშები კი თავის საქაღალდეში, რომელსაც მხოლოდ მფლობელი ხედავს.
      აბრუნებს true-ს, თუ შეინახა. */
  async function dailyBackup(json, day, more) {
    const f = state.folder;
    if (!f || f.role !== 'owner' || !signedIn() || !json || encrypted()) return false;
    if (!backupDue(day)) return false;
    const dirId = await backupDir();
    await putBackup(dirId, 'db', day, json);
    if (more && more.stand) await putBackup(dirId, 'stand', day, { ubnebiBackup: 'stand', doc: more.stand });
    if (more && more.reports) await putBackup(await reports.dir(), 'reports', day, { ubnebiBackup: 'reports', groups: more.reports });
    if (more && more.missing) {
      // სტენდი ან ანგარიშები ამ მოწყობილობაზე ჯერ არ არის: დღე ღია რჩება და შემდეგ სინქრონიზაციაზე ის ნაწილი ემატება
      backupState({ day, error: more.missing });
      return false;
    }
    localStorage.setItem(BACKUP_KEY, JSON.stringify({ ...backupsDone(), [f.id]: day }));
    backupState({ day, error: null });
    return true;
  }

  /* ---------------- ფაილები (db.json, images.pack) ---------------- */
  /** ფაილის მეტამონაცემები id-ით; თუ წაშლილია ან აღარ ჩანს — null. */
  async function fileMeta(id) {
    if (!id) return null;
    try {
      const m = await drive('GET', `/files/${id}`, { query: { fields: FILE_FIELDS } });
      return m.trashed ? null : m;
    } catch (e) {
      if (e instanceof DriveError && e.status === 404) return null;
      throw e;
    }
  }

  /** db.json / images.pack — ცნობილი id-ით, თუ არა — საქაღალდის სიიდან (მფლობელს უჩანს). */
  async function locate(key, name) {
    const f = state.folder;
    if (!f) throw new Error(_t('კრება არ არის არჩეული'));
    const known = f[key];
    let m = await fileMeta(known);
    if (m) return m;
    if (f[key]) {
      f[key] = null;
      await saveFolder({ ...f });
    }
    const id = pickFile(await children(f.id, `name='${name}'`), name) || (await hinted(f.hint, key, name)) || (await untrash(f, name, known));
    if (!id) return null;
    await saveFolder({ ...f, [key]: id });
    return fileMeta(id);
  }

  /** მფლობელის აპი ფაილების id-ებს საქაღალდეზე წერს (ერთხელ, ან როცა შეიცვალა), რომ მოწვეულის ახალმა მოწყობილობამ
      ისინი ხელახლა არჩევის გარეშე იპოვოს. ვერ ჩაიწერა — სინქრონიზაცია ამას არ ელოდება. */
  async function stampIds(hint) {
    const f = state.folder;
    if (!f || f.role !== 'owner') return;
    const p = {};
    for (const key of ['dbId', 'packId']) if (f[key] && f[key] !== (hint && hint[key])) p[key] = f[key];
    if (!Object.keys(p).length) return;
    try {
      await drive('PATCH', `/files/${f.id}`, { query: { fields: 'id' }, body: { appProperties: p } });
    } catch (e) {
      if (window.Diag) Diag.log('drive', `file ids: ${e.message}`);
    }
  }

  /** ფაილი ნაგავშია: მფლობელის აპი მას იქიდან აბრუნებს. ახალი რომ შეექმნა, ძველის აღდგენის შემდეგ საქაღალდეში ორი
      db.json იქნებოდა და მოწყობილობები სხვადასხვა ფაილზე გააგრძელებდნენ. აბრუნებს id-ს ან null-ს (სამუდამოდ წაშლილია). */
  async function untrash(f, name, known) {
    if (f.role !== 'owner') return null;
    const seen = known ? await gone404(drive('GET', `/files/${known}`, { query: { fields: FILE_FIELDS } })) : null;
    let id = seen && seen.trashed ? seen.id : null;
    if (!id) {
      const r = await drive('GET', '/files', { query: { q: `'${f.id}' in parents and trashed=true and name='${name}'`, fields: `files(${FILE_FIELDS})`, pageSize: 100 } });
      id = pickFile(r.files || [], name);
    }
    if (!id) return null;
    await drive('PATCH', `/files/${id}`, { query: { fields: 'id' }, body: { trashed: false } });
    if (window.Diag) Diag.log('drive', `${name} was in the trash — restored`);
    return id;
  }

  const media = (id, range) =>
    drive('GET', `/files/${id}`, { query: { alt: 'media' }, headers: range ? { Range: `bytes=${range[0]}-${range[1]}` } : {}, raw: true });

  /** db.json-ის ვერსიის ნიშანი; თუ Drive არცერთს არ აბრუნებს — null (მაშინ ყოველთვის ჩამოვტვირთავთ). */
  const sigOf = (m) => (m && (m.headRevisionId || m.md5Checksum)) || null;

  let packHeader = null; // ბოლოს წაკითხული სათავე: { id, index, dataStart }

  const remote = {
    get name() {
      return state.folder ? state.folder.name : 'drive';
    },
    /** კრების იდენტიფიკატორი — ამ მოწყობილობის მონაცემები ამ კრებისაა თუ სხვისი (sync.js) */
    get id() {
      return state.folder ? state.folder.id : null;
    },

    /**
     * მხოლოდ ვერსია — ორი პატარა მოთხოვნა, db.json-ის ჩამოტვირთვის გარეშე. sig = headRevisionId:
     * Drive მას ყოველ ჩაწერაზე ცვლის, ვერსიის აღდგენაზეც (Manage versions), appProperties კი — არა.
     */
    async head() {
      // როლი ყოველ შემოწმებაზე მოწმდება — გაზიარება შეიძლება შეიცვალა
      const info = await inspectFolder(state.folder.id);
      if (['role', 'name', 'ownerEmail'].some((k) => info[k] !== state.folder[k])) await saveFolder({ ...state.folder, ...info });
      const db = await locate('dbId', DB_NAME);
      if (!db) return null;
      await stampIds(info.hint);
      return { db, rev: Number((db.appProperties && db.appProperties.rev) || 0), sig: sigOf(db) };
    },

    async fetch(head) {
      const h = head && head.db ? head : await remote.head();
      if (!h) return null;
      const data = await media(h.db.id).then((r) => r.json());
      const rev = Number((h.db.appProperties && h.db.appProperties.rev) || data.rev || 0);
      // sig ჩამოტვირთვამდე წავიკითხეთ: თუ შუაში ვინმემ ჩაწერა, შემდეგ შემოწმებაზე უბრალოდ თავიდან ჩამოვტვირთავთ
      return { rev, data, sig: h.sig };
    },

    /**
     * db.json-ის ვერსიები ავტორებით (ძველიდან ახლისკენ) — ვინ რა ატვირთა, Drive-ის მიხედვით (sync.js ამოწმებს,
     * ჰქონდა თუ არა ავტორს ამის უფლება). owner — ფაილის მფლობელი. null — ისტორია არ ჩანს.
     */
    ownerEmail: () => (state.folder && state.folder.ownerEmail) || null,

    async revisions() {
      const db = await locate('dbId', DB_NAME);
      if (!db) return null;
      const f = await drive('GET', `/files/${db.id}`, { query: { fields: 'owners(emailAddress,permissionId)' } });
      const owner = (f.owners || [])[0] || {};
      const list = [];
      let pageToken;
      do {
        const r = await drive('GET', `/files/${db.id}/revisions`, {
          query: { fields: 'nextPageToken,revisions(id,modifiedTime,lastModifyingUser(emailAddress,permissionId))', pageSize: 1000, ...(pageToken ? { pageToken } : {}) },
        });
        for (const x of r.revisions || []) {
          const u = x.lastModifyingUser || {};
          list.push({ id: x.id, at: x.modifiedTime || null, email: u.emailAddress ? String(u.emailAddress).toLowerCase() : null, pid: u.permissionId || null });
        }
        pageToken = r.nextPageToken;
      } while (pageToken);
      return { owner: { email: owner.emailAddress ? String(owner.emailAddress).toLowerCase() : null, pid: owner.permissionId || null }, list };
    },

    /** ერთი ძველი ვერსიის შიგთავსი (JSON). */
    async revisionData(revId) {
      const db = await locate('dbId', DB_NAME);
      return drive('GET', `/files/${db.id}/revisions/${encodeURIComponent(revId)}`, { query: { alt: 'media' }, raw: true }).then((r) => r.json());
    },

    async store(data, expectedRev) {
      const db = await locate('dbId', DB_NAME);
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const isOwner = state.folder && state.folder.role === 'owner';
      const props = { ...(isOwner ? { writersCanShare: false } : {}), appProperties: { rev: String(data.rev), [APP_KEY]: 'db' } };
      if (db) {
        const current = Number((db.appProperties && db.appProperties.rev) || 0);
        if (current !== expectedRev) throw new window.Sync.Conflict();
        const sentAt = Date.now();
        const saved = await upload('PATCH', `${UPLOAD}/files/${db.id}`, props, blob, { fields: 'id,headRevisionId,md5Checksum,modifiedTime' });
        noteServerTime(saved.modifiedTime, sentAt);
        return { rev: data.rev, sig: sigOf(saved) };
      } else {
        // მოწვეულმა db.json ვერ იპოვა (შიგთავსი არ უჩანს) — მეორე ფაილი არ უნდა შეიქმნას
        if (!isOwner) throw new Error(_t('db.json ვერ მოიძებნა — პარამეტრებში დააჭირეთ „ფაილების არჩევა“'));
        const made = await upload('POST', `${UPLOAD}/files`, { name: DB_NAME, parents: [state.folder.id], mimeType: 'application/json', writersCanShare: false, ...props }, blob, { fields: 'id,headRevisionId,md5Checksum' });
        await saveFolder({ ...state.folder, dbId: made.id });
        return { rev: data.rev, sig: sigOf(made) };
      }
    },

    /** სურათების ინდექსი remote-ზე: { id: size } — images.pack-ის სათავიდან (Range). null — პაკეტი არ ჩანს. */
    async imageIndex() {
      const p = await locate('packId', PACK_NAME);
      if (!p) {
        packHeader = null;
        return null;
      }
      let buf = new Uint8Array(await media(p.id, [0, 65535]).then((r) => r.arrayBuffer()));
      let h = imagepack.readHeader(buf);
      if (h.need) {
        buf = new Uint8Array(await media(p.id, [0, h.need - 1]).then((r) => r.arrayBuffer()));
        h = imagepack.readHeader(buf);
      }
      packHeader = { id: p.id, sig: sigOf(p), modifiedTime: p.modifiedTime || null, index: h.index, dataStart: h.dataStart };
      const out = {};
      for (const [id, e] of Object.entries(h.index)) out[id] = e[1];
      return out;
    },

    packInfo: () => (packHeader ? { sig: packHeader.sig, modifiedTime: packHeader.modifiedTime } : null),

    /** პაკეტის ახლანდელი ვერსია Drive-ზე (ერთი პატარა მოთხოვნა). თუ ბოლოს წაკითხულ სათავეს აღარ ემთხვევა —
        სათავე ძველია: წაკითხული დიაპაზონები აღარ ვარგა (sync.js ჯგუფს თავიდან ჩამოტვირთავს). */
    async packSig() {
      const m = packHeader ? await fileMeta(packHeader.id) : null;
      const sig = sigOf(m);
      if (packHeader && sig !== packHeader.sig) packHeader = null;
      return sig;
    },

    /** ერთი სურათი პაკეტიდან — მხოლოდ მისი ბაიტები (Range). */
    async readImage(id) {
      if (!packHeader) await remote.imageIndex();
      const r = packHeader && imagepack.rangeOf(packHeader, id);
      if (!r) throw new Error(_t('სურათი პაკეტში არ არის'));
      const buf = await media(packHeader.id, [r[0], r[1]]).then((x) => x.arrayBuffer());
      return new Blob([buf], { type: r[2] });
    },

    /** პაკეტის სრულად გადაწერა — ზუსტად ეს სურათები. entries: [{ id, blob }]. */
    async writeImages(entries, expectedSig) {
      const items = [];
      for (const e of entries) items.push({ id: e.id, type: e.blob.type || 'image/jpeg', bytes: new Uint8Array(await e.blob.arrayBuffer()) });
      const built = imagepack.build(items);
      const blob = new Blob(built.parts, { type: 'application/octet-stream' });
      const p = await locate('packId', PACK_NAME);
      if (p && expectedSig && sigOf(p) && sigOf(p) !== expectedSig) throw new window.Sync.Conflict();
      const isOwner = state.folder && state.folder.role === 'owner';
      const props = { ...(isOwner ? { writersCanShare: false } : {}), appProperties: { [APP_KEY]: 'images', count: String(items.length) } };
      if (p) await upload('PATCH', `${UPLOAD}/files/${p.id}`, props, blob, { fields: 'id' });
      else {
        if (!isOwner) throw new Error(_t('images.pack ვერ მოიძებნა — პარამეტრებში დააჭირეთ „ფაილების არჩევა“'));
        const made = await upload('POST', `${UPLOAD}/files`, { name: PACK_NAME, parents: [state.folder.id], mimeType: 'application/octet-stream', writersCanShare: false, ...props }, blob, { fields: 'id' });
        await saveFolder({ ...state.folder, packId: made.id });
      }
      packHeader = null;
    },
  };

  /* db.json დაშიფრულ კრებაში (public/secure.js): შიგთავსი და თვისებები ცალ-ცალკე. */
  const DROP_MAX = 30; // ერთ სინქრონიზაციაზე წასაშლელი ძველი ვერსიები
  const files = {
    meta: fileMeta,
    read: (id) => media(id).then((r) => r.json()),
    async write(id, obj, props, kind) {
      const isOwner = state.folder && state.folder.role === 'owner';
      const sentAt = Date.now();
      const saved = await upload('PATCH', `${UPLOAD}/files/${id}`, { ...(isOwner ? { writersCanShare: false } : {}), appProperties: { [APP_KEY]: kind, ...props } }, new Blob([JSON.stringify(obj)], { type: 'application/json' }), { fields: 'id,headRevisionId,md5Checksum,modifiedTime' });
      noteServerTime(saved.modifiedTime, sentAt);
      return saved;
    },
    /** მხოლოდ თვისებები (null — წაშლა): შიგთავსი და ვერსიები უცვლელია. */
    props: (id, p) => drive('PATCH', `/files/${id}`, { query: { fields: 'id' }, body: { appProperties: p } }),
    /** ახლანდელზე ძველი ვერსიების წაშლა (მხოლოდ მფლობელს შეუძლია). აბრუნებს, რამდენი დარჩა. */
    async dropOld(id) {
      const m = await fileMeta(id);
      if (!m) return 0;
      const list = [];
      let pageToken;
      do {
        const r = await drive('GET', `/files/${id}/revisions`, { query: { fields: 'nextPageToken,revisions(id)', pageSize: 1000, ...(pageToken ? { pageToken } : {}) } });
        list.push(...(r.revisions || []));
        pageToken = r.nextPageToken;
      } while (pageToken);
      const at = list.findIndex((x) => x.id === m.headRevisionId);
      const old = at > 0 ? list.slice(0, at) : [];
      let done = 0;
      for (const x of old.slice(0, DROP_MAX)) {
        await gone404(drive('DELETE', `/files/${id}/revisions/${encodeURIComponent(x.id)}`, { raw: true }));
        done++;
      }
      return old.length - done;
    },
  };
  const db = {
    meta: () => locate('dbId', DB_NAME),
    packMeta: () => locate('packId', PACK_NAME),
    read: files.read,
    async write(obj, props) {
      const m = await locate('dbId', DB_NAME);
      if (!m) throw new Error(_t('db.json ვერ მოიძებნა — პარამეტრებში დააჭირეთ „ფაილების არჩევა“'));
      return files.write(m.id, obj, props, 'db');
    },
    props: (p) => files.props(state.folder.dbId, p),
    dropOld: () => files.dropOld(state.folder.dbId),
    /** ღია დღიური ასლები: კრების, სტენდისა და ანგარიშების. go — წაშლა; აბრუნებს რაოდენობას. */
    async openBackups(go) {
      const dirs = await children(state.folder.id, `mimeType='${FOLDER}' and appProperties has { key='${APP_KEY}' and value='backups' }`);
      const rep = await drive('GET', '/files', { query: { q: `'me' in owners and mimeType='${FOLDER}' and appProperties has { key='${REPORTS_DIR_PROP}' and value='${state.folder.id}' } and trashed=false`, fields: 'files(id)' } });
      let n = 0;
      for (const d of [...dirs, ...(rep.files || [])])
        for (const x of await children(d.id, `appProperties has { key='${APP_KEY}' and value='backup' }`)) {
          if (!/^(backup-jw-)?(db|stand|reports)-\d{4}-\d{2}-\d{2}\.json$/.test(x.name)) continue;
          if (go) await gone404(drive('DELETE', `/files/${x.id}`));
          n++;
        }
      return n;
    },
    /** დაშიფრული დღიური ასლები. go — წაშლა. */
    async sealedBackups(go) {
      const dirs = await children(state.folder.id, `mimeType='${FOLDER}' and appProperties has { key='${APP_KEY}' and value='backups' }`);
      let n = 0;
      for (const d of dirs)
        for (const x of await children(d.id, `appProperties has { key='${APP_KEY}' and value='backup' }`)) {
          if (!/^(backup-jw-)?kreba-\d{4}-\d{2}-\d{2}\.ubnebi$/.test(x.name)) continue;
          if (go) await gone404(drive('DELETE', `/files/${x.id}`));
          n++;
        }
      return n;
    },
  };

  /* ---------------- გახსნისას ---------------- */
  const storedFolder = () => {
    const saved = LocalStore.meta.drive;
    if (!saved || !saved.id) return null;
    const accountEmail = saved.accountEmail || LocalStore.meta.user || '';
    return { id: saved.id, name: saved.name, dbId: saved.dbId || null, packId: saved.packId || null, role: LocalStore.meta.role || 'editor', ownerEmail: '', accountEmail, webViewLink: null };
  };

  /**
   * სხვა ჩანართმა კრება შეცვალა, მოხსნა ან მოწყობილობიდან წაშალა — ეს ჩანართიც იმავე კრებაზე გადადის.
   * თორემ ძველ კრებაზე დარჩენილი ჩანართი ახალ მონაცემებს „სხვა კრებისად“ ჩათვლიდა და გაუქმებისას
   * საერთო კავშირს მოხსნიდა. აბრუნებს, შეიცვალა თუ არა.
   */
  function adoptStored() {
    const next = storedFolder();
    const same = (next && next.id) === (state.folder && state.folder.id) && (next && next.dbId) === (state.folder && state.folder.dbId) && (next && next.packId) === (state.folder && state.folder.packId);
    restoreToken();
    if (same) return false;
    state.folder = next;
    packHeader = null;
    notify();
    return true;
  }

  async function restore() {
    restoreToken();
    const saved = storedFolder();
    if (saved) state.folder = saved;
    if (!state.email && LocalStore.meta.user) state.email = LocalStore.meta.user;
    // GIS წინასწარ იტვირთება, რომ დაწკაპუნებისას (მაგ. iPhone-ზე) requestAccessToken სინქრონულად გაეშვას
    if (config()) loadGis().catch(() => {});
    notify();
  }

  /* ---------------- სტენდის ცხრილი (stand.json) ----------------
     ცალკე ფაილი კრების საქაღალდეში. სტენდის პასუხისმგებელს უფლება მხოლოდ ამ ფაილზე ეძლევა
     (არა საქაღალდეზე), ამიტომ db.json-სა და images.pack-ს ვერ ხსნის. ფაილის id კრების პარამეტრებში
     წერია (settings.standFileId) — მოწვეული რედაქტორი და ახალი მფლობელი მას Picker-ით ნიშნავენ. */
  const STAND_NAME = 'stand.json';
  class StandConflict extends Error {}
  const standHint = () => (LocalStore.standHint ? LocalStore.standHint() : null);
  const stand = {
    Conflict: StandConflict,

    /** მფლობელი ქმნის ფაილს (ან პოულობს უკვე შექმნილს). აბრუნებს id-ს. */
    async create(doc) {
      const f = state.folder;
      if (!f) throw new Error(_t('ჯერ კრება აირჩიეთ'));
      if (f.role !== 'owner') throw new Error(_t('სტენდის ცხრილის ფაილს კრების მფლობელი ქმნის'));
      const kids = await children(f.id, `name='${STAND_NAME}'`);
      if (kids[0]) return kids[0].id;
      const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
      const made = await upload(
        'POST',
        `${UPLOAD}/files`,
        { name: STAND_NAME, parents: [f.id], mimeType: 'application/json', writersCanShare: false, appProperties: { rev: String(doc.rev || 0), [APP_KEY]: 'stand' } },
        blob,
        { fields: 'id,headRevisionId,md5Checksum' }
      );
      return made.id;
    },

    /** მხოლოდ ვერსია. null — ფაილი ამ ანგარიშს (ან ამ აპს) არ უჩანს. */
    async head(id) {
      const m = await fileMeta(id);
      return m ? { id: m.id, rev: Number((m.appProperties && m.appProperties.rev) || 0), sig: sigOf(m) } : null;
    },

    fetch: (id) => media(id).then((r) => r.json()),

    async store(id, doc, expectedRev) {
      const m = await fileMeta(id);
      if (!m) throw new Error(_t('სტენდის ცხრილის ფაილი ვერ მოიძებნა'));
      if (Number((m.appProperties && m.appProperties.rev) || 0) !== expectedRev) throw new StandConflict();
      const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
      const saved = await upload('PATCH', `${UPLOAD}/files/${id}`, { appProperties: { rev: String(doc.rev), [APP_KEY]: 'stand' } }, blob, { fields: 'id,headRevisionId,md5Checksum,modifiedTime' });
      return { rev: doc.rev, sig: sigOf(saved) };
    },

    /** drive.file: მოწვეულს ფაილი მანამ არ უჩანს, სანამ Google-ის ფანჯარაში არ მონიშნავს. */
    async pick(id) {
      if (await fileMeta(id)) return true;
      const docs = await pick('ids', { ids: [id], title: _t('სტენდის ცხრილი: მონიშნეთ ფაილი stand.json და დააჭირეთ „Select“') });
      if (!docs) return false;
      return !!(await fileMeta(id));
    },

    /** ვის აქვს უფლება მხოლოდ ამ ფაილზე (კრების საქაღალდის წევრების გარეშე). */
    async people(id) {
      const r = await drive('GET', `/files/${id}/permissions`, { query: { fields: 'permissions(id,type,role,emailAddress,displayName)' } });
      const inFolder = new Set((state.folder ? await members() : []).map((p) => p.id));
      return (r.permissions || []).filter((p) => p.type === 'user' && p.role !== 'owner' && !inFolder.has(p.id));
    },

    invite(id, email, message) {
      const clean = String(email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error(_t('არასწორი ელფოსტა'));
      return drive('POST', `/files/${id}/permissions`, {
        query: { sendNotificationEmail: 'true', emailMessage: message || '', fields: 'id,role,emailAddress' },
        body: { role: 'writer', type: 'user', emailAddress: clean },
      });
    },

    revoke: (id, permissionId) => gone404(drive('DELETE', `/files/${id}/permissions/${permissionId}`)),
  };

  /* ---------------- მსახურების ანგარიშები (reports.json + reports-<ჯგუფი>.json) ----------------
     ცალკე ფაილები კრების საქაღალდეში: სარჩევი და თითო ჯგუფის ფაილი. ანგარიშების პასუხისმგებელს უფლება
     მხოლოდ ამ ფაილებზე ეძლევა (სარჩევზე — წაკითხვის), ამიტომ db.json-ს ვერ ხსნის. სარჩევის id კრების
     პარამეტრებშია (settings.reportsFileId), ჯგუფების ფაილების id-ები — სარჩევში. */
  class ReportsConflict extends Error {}
  const REPORTS_DIR_PROP = 'ubnebiReportsOf';
  const reports = {
    Conflict: ReportsConflict,
    INDEX: 'reports.json',
    groupName: (groupId) => `reports-${groupId}.json`,

    /** ანგარიშების ცალკე საქაღალდე მფლობელის Drive-ზე, კრების საქაღალდის გარეთ: კრების გაზიარება მასზე
        არ ვრცელდება, ამიტომ ანგარიშებს მხოლოდ ის ხედავს, ვისაც ფაილი ცალკე გაუზიარდა. აბრუნებს id-ს. */
    async dir() {
      const f = state.folder;
      if (!f) throw new Error(_t('ჯერ კრება აირჩიეთ'));
      const r = await drive('GET', '/files', {
        query: { q: `mimeType='${FOLDER}' and appProperties has { key='${REPORTS_DIR_PROP}' and value='${f.id}' } and trashed=false`, fields: 'files(id,owners(emailAddress))' },
      });
      const me = canonOf(state.email);
      const mine = (r.files || []).find((d) => (d.owners || []).some((o) => canonOf(o.emailAddress) === me));
      if (mine) return mine.id;
      const made = await drive('POST', '/files', {
        query: { fields: 'id' },
        body: { name: `${f.name} · ${_t('ანგარიშები')}`, mimeType: FOLDER, writersCanShare: false, appProperties: { [APP_KEY]: 'reports-dir', [REPORTS_DIR_PROP]: f.id } },
      });
      return made.id;
    },

    /** ფაილების გადატანა ანგარიშების საქაღალდეში (ძველი ვერსიით კრების საქაღალდეში შექმნილი, ან მფლობელობის
        გადაცემის შემდეგ — ახალი მფლობელის საქაღალდეში). მხოლოდ ჩემი ფაილები; აბრუნებს გადატანილთა რაოდენობას. */
    async relocate(ids) {
      const dirId = await reports.dir();
      const me = canonOf(state.email);
      let moved = 0;
      for (const id of ids.filter(Boolean)) {
        const m = await gone404(drive('GET', `/files/${id}`, { query: { fields: 'id,parents,owners(emailAddress)' } }));
        if (!m || !(m.owners || []).some((o) => canonOf(o.emailAddress) === me)) continue;
        const parents = m.parents || [];
        if (parents.length === 1 && parents[0] === dirId) continue;
        const query = { addParents: dirId, fields: 'id' };
        if (parents.length) query.removeParents = parents.join(',');
        await drive('PATCH', `/files/${id}`, { query, body: {} });
        moved++;
      }
      return moved;
    },

    /** ვისაც როლით ანგარიშების უფლება აქვს (მაგ. მდივანი), ფაილები ცალკე ეზიარება — საქაღალდიდან აღარ მოდის. */
    async grant(ids, emails) {
      for (const id of ids.filter(Boolean)) {
        const r = await drive('GET', `/files/${id}/permissions`, { query: { fields: 'permissions(id,type,role,emailAddress)' } });
        const perms = (r.permissions || []).filter((p) => p.type === 'user' && p.emailAddress);
        for (const e of emails) {
          const p = perms.find((x) => canonOf(x.emailAddress) === canonOf(e));
          if (!p) await reports.share(id, e, 'writer', false);
          // ადრე მხოლოდ წაკითხვით მოწვეული (მაგ. ჯგუფის ზედამხედველი სარჩევზე) — როლით ჩაწერაც ეკუთვნის
          else if (p.role === 'reader') await gone404(drive('PATCH', `/files/${id}/permissions/${p.id}`, { query: { fields: 'id,role' }, body: { role: 'writer' } }));
        }
      }
    },

    /** ერთი ადამიანის მოხსნა ანგარიშების ყველა ფაილიდან (სარჩევი და ჯგუფები), რომლებიც ამ აპს უჩანს.
        სარჩევი ბოლოს: თუ შუაში გაწყდა, ადამიანი სარჩევით ისევ ჩანს და თავიდან ცდა დანარჩენსაც პოულობს. */
    async drop(permissionId) {
      const ids = await reportIds();
      // მფლობელობის გადმოცემის მერე ფაილები ჯერ ძველი მფლობელის საქაღალდეშია და უფლება იქიდანაც მოსდის: სანამ ჩვენთან არ გადმოვა,
      // Drive მოხსნაზე უარს ამბობს (ნამდვილ Google-ზე ნანახი)
      if (ids.length && state.folder && state.folder.role === 'owner') await reports.relocate(ids);
      for (const id of [...ids.slice(1), ...ids.slice(0, 1)]) {
        const r = await gone404(drive('GET', `/files/${id}/permissions`, { query: { fields: 'permissions(id,role)' } }));
        const p = r && (r.permissions || []).find((x) => x.id === permissionId);
        if (p && p.role !== 'owner') await settled(() => reports.revoke(id, permissionId));
      }
    },

    /** ვისაც როლით ანგარიშები აღარ ეკუთვნის: წვდომა ყველა ფაილზე იხსნება. keep — permission id-ები, რომლებიც ცალკეც არიან მოწვეული.
        სარჩევი მხოლოდ წაკითხვით ერთ ჯგუფზე მოწვეულს აქვს (როლით — ჩაწერით): ის არ იხსნება, თუნდაც ეს მოწყობილობა ჯერ ძველ როლს იმახსოვრებდეს. */
    async dropEmails(emails, keep, ids) {
      const gone = new Set(emails.map(canonOf));
      const list = ids || (await reportIds());
      if (!gone.size || !list.length) return;
      if (encrypted()) {
        // სარჩევი აქ ყველას ჩაწერით აქვს: ცალკე, ერთ ჯგუფზე მოწვეული ისაა, ვისაც სარჩევი აქვს და ყველა ჯგუფის ფაილი — არა
        const have = [];
        for (const id of list) have.push(new Set((await reports.people(id)).map((p) => canonOf(p.emailAddress || ''))));
        for (const e of [...gone]) if (have[0].has(e) && have.some((s) => !s.has(e))) gone.delete(e);
      }
      for (const id of list) {
        const r = await gone404(drive('GET', `/files/${id}/permissions`, { query: { fields: 'permissions(id,type,role,emailAddress)' } }));
        for (const p of (r && r.permissions) || []) {
          if (id === list[0] && p.role === 'reader' && p.emailAddress) gone.delete(canonOf(p.emailAddress));
          if (p.type === 'user' && p.role !== 'owner' && p.emailAddress && gone.has(canonOf(p.emailAddress)) && !(keep || []).includes(p.id)) await reports.revoke(id, p.id);
        }
      }
    },

    /** მფლობელი ქმნის ფაილს ანგარიშების საქაღალდეში (ან პოულობს უკვე შექმნილს იმავე სახელით). აბრუნებს id-ს. */
    async create(name, doc) {
      const f = state.folder;
      if (!f) throw new Error(_t('ჯერ კრება აირჩიეთ'));
      if (f.role !== 'owner') throw new Error(_t('ანგარიშების ფაილებს კრების მფლობელი ქმნის'));
      const dirId = await reports.dir();
      const byName = `name='${name.replace(/'/g, "\\'")}'`;
      const kids = await children(dirId, byName);
      if (kids[0]) return kids[0].id;
      // ძველი ვერსიით კრების საქაღალდეში შექმნილი — გადმოდის
      const old = await children(f.id, byName);
      if (old[0]) {
        await reports.relocate([old[0].id]);
        return old[0].id;
      }
      const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
      const made = await upload(
        'POST',
        `${UPLOAD}/files`,
        { name, parents: [dirId], mimeType: 'application/json', writersCanShare: false, appProperties: { rev: String(doc.rev || 0), [APP_KEY]: 'reports' } },
        blob,
        { fields: 'id,headRevisionId,md5Checksum' }
      );
      return made.id;
    },

    /** მხოლოდ ვერსია. null — ფაილი ამ ანგარიშს (ან ამ აპს) არ უჩანს. */
    async head(id) {
      const m = await fileMeta(id);
      return m ? { id: m.id, rev: Number((m.appProperties && m.appProperties.rev) || 0), sig: sigOf(m) } : null;
    },

    fetch: (id) => media(id).then((r) => r.json()),

    async store(id, doc, expectedRev) {
      const m = await fileMeta(id);
      if (!m) throw new Error(_t('ანგარიშების ფაილი ვერ მოიძებნა'));
      if (Number((m.appProperties && m.appProperties.rev) || 0) !== expectedRev) throw new ReportsConflict();
      const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
      const saved = await upload('PATCH', `${UPLOAD}/files/${id}`, { appProperties: { rev: String(doc.rev), [APP_KEY]: 'reports' } }, blob, { fields: 'id,headRevisionId,md5Checksum,modifiedTime' });
      return { rev: doc.rev, sig: sigOf(saved) };
    },

    /** drive.file: მოწვეულს ფაილები მანამ არ უჩანს, სანამ Google-ის ფანჯარაში არ მონიშნავს — ყველას ერთად. */
    async pick(ids) {
      const missing = [];
      for (const id of ids) if (!(await fileMeta(id))) missing.push(id);
      if (!missing.length) return true;
      const left = await pickAll(missing, missing, _t('ანგარიშები: მონიშნეთ ყველა ფაილი (reports…) და დააჭირეთ „Select“'));
      if (left.length === missing.length) return false;
      for (const id of missing) if (!(await fileMeta(id))) return false;
      return true;
    },

    /** რომელი ფაილები არ უჩანს ამ აპს (Picker-ით მოსანიშნი). */
    async hidden(ids) {
      const out = [];
      for (const id of ids) if (!(await fileMeta(id))) out.push(id);
      return out;
    },

    /** ვის აქვს უფლება ამ ფაილზე. ფაილი კრების საქაღალდის გარეთაა, ამიტომ ყველა აქ ჩამოთვლილი ცალკეა მოწვეული. */
    async people(id) {
      const r = await drive('GET', `/files/${id}/permissions`, { query: { fields: 'permissions(id,type,role,emailAddress,displayName)' } });
      return (r.permissions || []).filter((p) => p.type === 'user' && p.role !== 'owner');
    },

    /** ფაილზე უფლების მიცემა. notify — Google-ის წერილი (ერთი მოწვევისას მხოლოდ ერთ ფაილზე ვაგზავნით). */
    share(id, email, role, notify, message) {
      const clean = String(email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error(_t('არასწორი ელფოსტა'));
      const query = { sendNotificationEmail: notify ? 'true' : 'false', fields: 'id,role,emailAddress' };
      if (notify && message) query.emailMessage = message;
      return drive('POST', `/files/${id}/permissions`, { query, body: { role: role === 'reader' ? 'reader' : 'writer', type: 'user', emailAddress: clean } });
    },

    revoke: (id, permissionId) => gone404(drive('DELETE', `/files/${id}/permissions/${permissionId}`)),
  };

  window.Drive = {
    state,
    available: () => !!config(),
    config,
    saveConfig,
    signedIn,
    connected,
    filesMissing,
    signIn,
    signOut,
    reset,
    ensureToken,
    restore,
    adoptStored,
    createCongregation,
    listMine,
    listSide,
    pickSide,
    pickBack,
    resumeWith,
    connect,
    disconnect,
    joinByPicker,
    accessGone,
    regained,
    pickedNames,
    joinByLink,
    pickFiles,
    members,
    myId,
    invite,
    changeRole,
    revoke,
    offerOwnership,
    offerFiles,
    acceptOwnership,
    removeEverywhere,
    shareUpload,
    shareDelete,
    shareList,
    shareCleanup,
    dailyBackup,
    sealedBackup,
    backupDue,
    backupState,
    backupsToDrop,
    remote,
    files,
    setFileRole: (id, permissionId, role) => drive('PATCH', `/files/${id}/permissions/${permissionId}`, { query: { fields: 'id,role' }, body: { role } }),
    db,
    stand,
    reports,
    onChange: (fn) => listeners.add(fn),
  };
})();
