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
  };
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn(state));

  const signedIn = () => !!state.token && Date.now() < state.tokenExp - 30000;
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
          s.onerror = () => reject(new Error(_t('ვერ ჩაიტვირთა {src}', { src })));
          document.head.appendChild(s);
        })
      );
    }
    return scripts.get(src);
  }
  // თუ ბიბლიოთეკა უკვე არის (ან ტესტში ჩანაცვლებულია), ხელახლა არ იტვირთება
  const loadGis = () => (window.google && window.google.accounts ? Promise.resolve() : loadScript('https://accounts.google.com/gsi/client'));
  const loadPicker = () =>
    window.google && window.google.picker
      ? Promise.resolve()
      : loadScript('https://apis.google.com/js/api.js').then(() => new Promise((res) => window.gapi.load('picker', res)));

  /* ---------------- ავტორიზაცია ---------------- */
  function restoreToken() {
    try {
      const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
      if (t && t.token && t.exp > Date.now() + 60000) {
        state.token = t.token;
        state.tokenExp = t.exp;
        state.email = t.email || null;
      }
    } catch (e) {
      /* ignore */
    }
  }
  function saveToken() {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: state.token, exp: state.tokenExp, email: state.email }));
  }

  /**
   * ტოკენის მოთხოვნა. prompt: '' — ჩუმად (თუ თანხმობა უკვე იყო), 'consent' / 'select_account' — ფანჯრით.
   * ბრაუზერი popup-ს მხოლოდ მომხმარებლის დაწკაპუნებაზე უშვებს — ამიტომ ავტომატურად არ ვიძახებთ.
   */
  async function signIn(prompt) {
    const c = config();
    if (!c) throw new Error(_t('Google-ის კონფიგურაცია არ არის (Client ID)'));
    await loadGis();
    const resp = await new Promise((resolve, reject) => {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: c.clientId,
        scope: SCOPE,
        callback: (r) => (r && r.access_token ? resolve(r) : reject(new Error((r && r.error_description) || (r && r.error) || _t('შესვლა ვერ მოხერხდა')))),
        error_callback: (e) => reject(new Error(e && e.type === 'popup_closed' ? _t('შესვლის ფანჯარა დაიხურა') : (e && e.message) || _t('შესვლა ვერ მოხერხდა'))),
      });
      client.requestAccessToken({ prompt: prompt || '' });
    });
    // Google უფლებებს ცალ-ცალკე ჩამრთველებით აჩვენებს — Drive-ის გარეშე ტოკენი გამოუსადეგარია
    const granted = String(resp.scope || '').split(/\s+/);
    if (!granted.includes('https://www.googleapis.com/auth/drive.file')) {
      state.needConsent = true;
      notify();
      throw new Error(_t('Google-ის ფანჯარაში Drive-ის უფლება არ იყო მონიშნული. შედით თავიდან და მონიშნეთ „See, edit, create, and delete only the specific Google Drive files you use with this app“'));
    }
    state.needConsent = false;
    state.token = resp.access_token;
    state.tokenExp = Date.now() + (Number(resp.expires_in) || 3600) * 1000;
    const u = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${state.token}` } }).then((r) => r.json());
    state.email = u.email || null;
    saveToken();
    await LocalStore.sync.setUser(state.email);
    state.error = null;
    notify();
    return state.email;
  }

  function signOut() {
    if (state.token && window.google && window.google.accounts) {
      try {
        window.google.accounts.oauth2.revoke(state.token);
      } catch (e) {
        /* ignore */
      }
    }
    state.token = null;
    state.tokenExp = 0;
    localStorage.removeItem(TOKEN_KEY);
    notify();
  }

  async function ensureToken() {
    if (signedIn()) return state.token;
    // ვადა გავიდა — ჩუმად ვცდილობთ; თუ ბრაუზერმა popup დაბლოკა, შეცდომა ზოლში ჩანს
    await signIn('');
    return state.token;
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
    const res = await fetch(u, { method, headers, body, cache: 'no-store' });
    if (res.status === 401 && retry) {
      state.token = null;
      return drive(method, path, opts, false);
    }
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        msg = (j.error && j.error.message) || msg;
      } catch (e) {
        /* ignore */
      }
      throw new DriveError(res.status, describeError(res.status, msg));
    }
    if (o.raw) return res;
    if (res.status === 204) return null;
    return res.json();
  }

  function describeError(status, msg) {
    if (status === 403) return _t('Drive: უფლება არ არის ({msg})', { msg });
    if (status === 404) return _t('Drive: ფაილი ვერ მოიძებნა — შესაძლოა წაშლილია ან წვდომა მოხსნილია');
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
    if (!put.ok) throw new DriveError(put.status, _t('Drive: ატვირთვა ვერ დასრულდა (HTTP {status})', { status: put.status }));
    return put.json();
  }

  const upload = (method, path, metadata, blob, query) =>
    blob.size > MULTIPART_MAX ? resumable(method, path, metadata, blob, query) : multipart(method, path, metadata, blob, query);

  const FOLDER_FIELDS = 'id,name,webViewLink,capabilities(canEdit,canShare),owners(emailAddress,displayName),trashed,appProperties';
  const FILE_FIELDS = 'id,name,size,trashed,appProperties,headRevisionId,md5Checksum';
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
    state.folder = folder;
    await LocalStore.sync.setDrive(folder ? { id: folder.id, name: folder.name, dbId: folder.dbId, packId: folder.packId } : null);
    // მოხსნისას (folder = null) როლი რჩება: მოხსნამ უფლებები არ უნდა გაზარდოს
    if (folder) await LocalStore.sync.setRole(folder.role);
    notify();
  }

  /** საქაღალდის მეტამონაცემები + როლი (გახსნისას და ყოველ განახლებაზე მოწმდება). */
  async function inspectFolder(id) {
    const meta = await drive('GET', `/files/${id}`, { query: { fields: FOLDER_FIELDS } });
    if (meta.trashed) throw new DriveError(404, _t('კრების საქაღალდე წაშლილია (ნაგავში)'));
    const owner = (meta.owners || [])[0] || {};
    return { id: meta.id, name: meta.name, webViewLink: meta.webViewLink, ownerEmail: owner.emailAddress || '', ownerName: owner.displayName || '', role: roleOf(meta) };
  }

  /** საქაღალდის ორი ფაილის მოძებნა — მფლობელს ყველა უჩანს, მოწვეულს მხოლოდ არჩეულები. */
  async function locateFiles(folderId) {
    const out = { dbId: null, packId: null };
    try {
      for (const f of await children(folderId)) {
        if (f.name === DB_NAME) out.dbId = f.id;
        if (f.name === PACK_NAME) out.packId = f.id;
      }
    } catch (e) {
      /* სია ვერ წავიკითხეთ — ფაილებს Picker-ით აირჩევს */
    }
    return out;
  }

  async function createCongregation(name, data) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error(_t('კრების დასახელება აუცილებელია'));
    const folder = await drive('POST', '/files', {
      query: { fields: FOLDER_FIELDS },
      body: { name: `უბნები — ${clean}`, mimeType: FOLDER, writersCanShare: false, appProperties: { [APP_KEY]: 'congregation', congregation: clean } },
    });
    // ორივე ფაილი მაშინვე იქმნება (ცარიელი), რომ მოწვეულებმა ერთხელ აირჩიონ და მერე მხოლოდ განახლდეს
    const db = await multipart(
      'POST',
      `${UPLOAD}/files`,
      { name: DB_NAME, parents: [folder.id], mimeType: 'application/json', appProperties: { rev: '0', [APP_KEY]: 'db' } },
      new Blob([JSON.stringify(data || {})], { type: 'application/json' }),
      { fields: 'id' }
    );
    const packParts = imagepack.empty().parts;
    const pk = await multipart(
      'POST',
      `${UPLOAD}/files`,
      { name: PACK_NAME, parents: [folder.id], mimeType: 'application/octet-stream', appProperties: { [APP_KEY]: 'images' } },
      new Blob(packParts, { type: 'application/octet-stream' }),
      { fields: 'id' }
    );
    const info = await inspectFolder(folder.id);
    await saveFolder({ ...info, dbId: db.id, packId: pk.id });
    return state.folder;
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

  async function connect(folderId) {
    const info = await inspectFolder(folderId);
    const files = await locateFiles(folderId);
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

  /** მოწვეული უერთდება: ირჩევს გაზიარებულ საქაღალდეს; თუ შიგთავსი არ ჩანს — მერე ორივე ფაილს. */
  async function joinByPicker() {
    const docs = await pick('folder');
    if (!docs) return null;
    const doc = docs[0];
    if (doc.mimeType !== FOLDER) throw new Error(_t('აირჩიეთ საქაღალდე, არა ფაილი'));
    await connect(doc.id);
    if (filesMissing()) await pickFiles();
    return state.folder;
  }

  /**
   * მოწვევის პირადი ბმულით შეერთება (?join=<საქაღალდე>&f=<db>,<pack>).
   * თუ ეს საქაღალდე აპს უკვე ხელმისაწვდომია (მაგ. სხვა მოწყობილობაზე არჩეული) — პირდაპირ;
   * თუ არა — Picker მხოლოდ ამ სამ ელემენტს აჩვენებს, ადამიანი სამივეს ნიშნავს და „Select“.
   */
  async function joinByLink(folderId, fileIds) {
    try {
      await connect(folderId);
      if (!filesMissing()) return state.folder;
    } catch (e) {
      /* ჯერ არ ჩანს — Picker-ით */
    }
    const ids = [folderId, ...(fileIds || [])].filter(Boolean);
    const docs = await pick('ids', { ids, multi: true, title: _t('კრების მოწვევა: მონიშნეთ სამივე (საქაღალდე, db.json, images.pack) და დააჭირეთ „Select“') });
    if (!docs) return null;
    await connect(folderId);
    const next = { ...state.folder };
    for (const d of docs) {
      if (d.name === DB_NAME) next.dbId = d.id;
      else if (d.name === PACK_NAME) next.packId = d.id;
    }
    await saveFolder(next);
    if (filesMissing()) await pickFiles();
    return state.folder;
  }

  /** db.json და images.pack-ის არჩევა საქაღალდის შიგნიდან (Picker პირდაპირ იქ იხსნება). */
  async function pickFiles() {
    if (!state.folder) throw new Error(_t('ჯერ კრება აირჩიეთ'));
    const docs = await pick('files', { parent: state.folder.id, multi: true });
    if (!docs) return false;
    const next = { ...state.folder };
    for (const d of docs) {
      if (d.name === DB_NAME) next.dbId = d.id;
      else if (d.name === PACK_NAME) next.packId = d.id;
    }
    if (next.dbId === state.folder.dbId && next.packId === state.folder.packId) {
      throw new Error(_t('აირჩიეთ ფაილები სახელით db.json და images.pack'));
    }
    packHeader = null;
    await saveFolder(next);
    return true;
  }

  /* ---------------- გაზიარება ---------------- */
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

  async function changeRole(permissionId, role) {
    return drive('PATCH', `/files/${state.folder.id}/permissions/${permissionId}`, { query: { fields: 'id,role' }, body: { role } });
  }

  async function revoke(permissionId) {
    return drive('DELETE', `/files/${state.folder.id}/permissions/${permissionId}`);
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
    let m = await fileMeta(f[key]);
    if (m) return m;
    if (f[key]) {
      f[key] = null;
      await saveFolder({ ...f });
    }
    const kids = await children(f.id, `name='${name}'`);
    if (!kids[0]) return null;
    await saveFolder({ ...f, [key]: kids[0].id });
    return fileMeta(kids[0].id);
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
      if (info.role !== state.folder.role || info.name !== state.folder.name) await saveFolder({ ...state.folder, ...info });
      const db = await locate('dbId', DB_NAME);
      if (!db) return null;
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

    async store(data, expectedRev) {
      const db = await locate('dbId', DB_NAME);
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const props = { appProperties: { rev: String(data.rev), [APP_KEY]: 'db' } };
      if (db) {
        const current = Number((db.appProperties && db.appProperties.rev) || 0);
        if (current !== expectedRev) throw new window.Sync.Conflict();
        const saved = await upload('PATCH', `${UPLOAD}/files/${db.id}`, props, blob, { fields: 'id,headRevisionId,md5Checksum' });
        return { rev: data.rev, sig: sigOf(saved) };
      } else {
        // მოწვეულმა db.json ვერ იპოვა (შიგთავსი არ უჩანს) — მეორე ფაილი არ უნდა შეიქმნას
        if (state.folder.role !== 'owner') throw new Error(_t('db.json ვერ მოიძებნა — პარამეტრებში დააჭირეთ „ფაილების არჩევა“'));
        const made = await upload('POST', `${UPLOAD}/files`, { name: DB_NAME, parents: [state.folder.id], mimeType: 'application/json', ...props }, blob, { fields: 'id,headRevisionId,md5Checksum' });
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
      packHeader = { id: p.id, index: h.index, dataStart: h.dataStart };
      const out = {};
      for (const [id, e] of Object.entries(h.index)) out[id] = e[1];
      return out;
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
    async writeImages(entries) {
      const items = [];
      for (const e of entries) items.push({ id: e.id, type: e.blob.type || 'image/jpeg', bytes: new Uint8Array(await e.blob.arrayBuffer()) });
      const built = imagepack.build(items);
      const blob = new Blob(built.parts, { type: 'application/octet-stream' });
      const p = await locate('packId', PACK_NAME);
      const props = { appProperties: { [APP_KEY]: 'images', count: String(items.length) } };
      if (p) await upload('PATCH', `${UPLOAD}/files/${p.id}`, props, blob, { fields: 'id' });
      else {
        if (state.folder.role !== 'owner') throw new Error(_t('images.pack ვერ მოიძებნა — პარამეტრებში დააჭირეთ „ფაილების არჩევა“'));
        const made = await upload('POST', `${UPLOAD}/files`, { name: PACK_NAME, parents: [state.folder.id], mimeType: 'application/octet-stream', ...props }, blob, { fields: 'id' });
        await saveFolder({ ...state.folder, packId: made.id });
      }
      packHeader = null;
    },
  };

  /* ---------------- გახსნისას ---------------- */
  async function restore() {
    restoreToken();
    const saved = LocalStore.meta.drive;
    if (saved && saved.id) {
      state.folder = { id: saved.id, name: saved.name, dbId: saved.dbId || null, packId: saved.packId || null, role: LocalStore.meta.role || 'editor', ownerEmail: '', webViewLink: null };
    }
    if (!state.email && LocalStore.meta.user) state.email = LocalStore.meta.user;
    notify();
  }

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
    restore,
    createCongregation,
    listMine,
    connect,
    disconnect,
    joinByPicker,
    joinByLink,
    pickFiles,
    members,
    invite,
    changeRole,
    revoke,
    remote,
    onChange: (fn) => listeners.add(fn),
  };
})();
