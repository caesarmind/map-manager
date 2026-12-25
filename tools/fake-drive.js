/* ბრაუზერში ჩასატვირთი Google Drive-ის იმიტაცია — public/drive.js-ის ავტომატური შემოწმებისთვის
   (ნამდვილი Google-ის გარეშე). აჭერს fetch-ს googleapis.com-ზე და ანაცვლებს GIS/Picker-ს.
   მომხმარებელი: window.FakeDrive.me = 'a@x' (ცვლადია — ორი „ადამიანის“ სიმულაცია ერთ გვერდზე).
   ამ ფაილს პროდაქშენში არავინ ტვირთავს. */
(function () {
  'use strict';

  const FOLDER = 'application/vnd.google-apps.folder';
  const files = new Map(); // id → { id, name, mimeType, parents, appProperties, ownerEmail, trashed, content: Blob|null, permissions: [] }
  let seq = 1;
  const sessions = new Map(); // resumable upload სესიები
  const nid = (p) => `${p}${seq++}`;
  const FD = (window.FakeDrive = { me: 'a@x', files, log: [], listAccessible: true, aliases: {} });

  const bytes = (s) => new TextEncoder().encode(s);
  function indexOf(hay, needle, from) {
    outer: for (let i = from || 0; i <= hay.length - needle.length; i++) {
      for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
      return i;
    }
    return -1;
  }

  /** multipart/related → { metadata, blob } */
  async function parseMultipart(req) {
    const ct = req.headers.get('Content-Type') || '';
    const boundary = /boundary=([^;]+)/.exec(ct)[1];
    const buf = new Uint8Array(await req.arrayBuffer());
    const b = bytes(`--${boundary}`);
    const sep = bytes('\r\n\r\n');
    const p1 = indexOf(buf, b, 0);
    const h1 = indexOf(buf, sep, p1) + 4;
    const p2 = indexOf(buf, b, h1);
    const metadata = JSON.parse(new TextDecoder().decode(buf.slice(h1, p2)).trim());
    const h2 = indexOf(buf, sep, p2) + 4;
    const p3 = indexOf(buf, b, h2);
    const typeMatch = /Content-Type: ([^\r\n]+)/.exec(new TextDecoder().decode(buf.slice(p2, h2)));
    const blob = new Blob([buf.slice(h2, p3 - 2)], { type: typeMatch ? typeMatch[1] : 'application/octet-stream' });
    return { metadata, blob };
  }

  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const err = (status, message) => json(status, { error: { code: status, message } });

  const openedBy = new Map(); // email → ფაილები, რომლებიც ამ ადამიანმა აპით გახსნა
  const opened = (email) => {
    if (!openedBy.has(email)) openedBy.set(email, new Set());
    return openedBy.get(email);
  };
  function canSee(f) {
    if (f.ownerEmail === FD.me) return true;
    // გაზიარება მშობლის საქაღალდიდან მემკვიდრეობით
    const perms = allPerms(f);
    return perms.some((p) => p.type === 'anyone' || (FD.me && p.emailAddress === FD.me));
  }
  function allPerms(f) {
    let out = [...f.permissions];
    for (const pid of f.parents || []) {
      const p = files.get(pid);
      if (p) out = out.concat(allPerms(p));
    }
    return out;
  }
  const lagging = (f) => !!f.lag && f.lag.left > 0;
  function canEdit(f) {
    if (f.ownerEmail === FD.me) return true;
    return allPerms(f).some((p) => p.emailAddress === FD.me && p.role === 'writer');
  }
  // headRevisionId: ყოველი ახალი შიგთავსი (ჩაწერა, ტესტში პირდაპირ ჩანაცვლებაც) ახალ ნომერს იღებს — როგორც Drive-ში
  const revs = new WeakMap();
  let revSeq = 0;
  const revRun = Math.random().toString(36).slice(2, 8); // გადატვირთვის შემდეგ ძველ ნომრებს არ დაემთხვეს
  const revOf = (blob) => {
    if (!revs.has(blob)) revs.set(blob, `${revRun}-${++revSeq}`);
    return revs.get(blob);
  };
  /** შიგთავსის ჩაწერა = ახალი ვერსია (revisions), ავტორით — როგორც Drive-ში lastModifyingUser */
  function setContent(f, blob) {
    f.content = blob;
    f.revisions = f.revisions || [];
    f.revisions.push({ blob, by: FD.me, at: new Date().toISOString() });
  }
  const userOf = (email) => ({ kind: 'drive#user', emailAddress: email, displayName: email.split('@')[0], permissionId: `u-${email}` });

  function view(f, fields) {
    const out = { id: f.id, name: f.name, mimeType: f.mimeType, appProperties: f.appProperties, trashed: !!f.trashed, parents: f.parents, size: f.content ? String(f.content.size) : undefined, headRevisionId: f.content ? revOf(f.content) : undefined };
    out.owners = [userOf(f.ownerEmail)];
    out.capabilities = { canEdit: canEdit(f), canShare: f.ownerEmail === FD.me };
    out.webViewLink = `https://drive.google.com/drive/folders/${f.id}`;
    out.modifiedTime = new Date().toISOString();
    return out;
  }

  function matchQ(f, q) {
    if (/trashed=false/.test(q) && f.trashed) return false;
    if (/trashed=true/.test(q) && !f.trashed) return false;
    if (/'me' in owners/.test(q) && f.ownerEmail !== FD.me) return false;
    const parent = /'([^']+)' in parents/.exec(q);
    if (parent && !(f.parents || []).includes(parent[1])) return false;
    const name = /name='([^']+)'/.exec(q);
    if (name && f.name !== name[1]) return false;
    const mime = /mimeType='([^']+)'/.exec(q);
    if (mime && f.mimeType !== mime[1]) return false;
    const ap = /appProperties has \{ key='([^']+)' and value='([^']+)' \}/.exec(q);
    if (ap && (f.appProperties || {})[ap[1]] !== ap[2]) return false;
    return true;
  }

  async function handle(req) {
    const url = new URL(req.url);
    const path = url.pathname;
    FD.log.push(`${req.method} ${path}${url.search}`);
    if (path === '/oauth2/v3/userinfo') return json(200, { email: FD.me });

    // ---- upload (multipart) ----
    // resumable: სესიის გახსნა → Location; მერე PUT ბაიტებით
    if (path.startsWith('/upload/drive/v3/files') && url.searchParams.get('uploadType') === 'resumable') {
      const metadata = await req.json();
      const idMatch = /\/upload\/drive\/v3\/files\/([^/]+)/.exec(path);
      const sid = nid('s');
      sessions.set(sid, { metadata, fileId: idMatch ? idMatch[1] : null, type: req.headers.get('X-Upload-Content-Type') });
      return new Response('', { status: 200, headers: { Location: `https://www.googleapis.com/upload/fake-session/${sid}` } });
    }
    if (path.startsWith('/upload/fake-session/')) {
      const s = sessions.get(path.split('/').pop());
      if (!s) return err(404, 'no session');
      const blob = new Blob([await req.arrayBuffer()], { type: s.type || 'application/octet-stream' });
      if (s.fileId) {
        const f = files.get(s.fileId);
        if (!f || !canSee(f)) return err(404, 'File not found');
        if (!canEdit(f)) return err(403, 'The user does not have sufficient permissions');
        if (s.metadata.writersCanShare !== undefined && f.ownerEmail !== FD.me) return err(403, 'Only owner can change writersCanShare');
        Object.assign(f, { appProperties: { ...f.appProperties, ...(s.metadata.appProperties || {}) }, ...(s.metadata.writersCanShare !== undefined ? { writersCanShare: s.metadata.writersCanShare } : {}) });
        for (const k of Object.keys(f.appProperties)) if (f.appProperties[k] === null) delete f.appProperties[k];
        setContent(f, blob);
        return json(200, view(f));
      }
      const f = { id: nid('f'), name: s.metadata.name, mimeType: s.metadata.mimeType || blob.type, parents: s.metadata.parents || [], appProperties: s.metadata.appProperties || {}, ownerEmail: FD.me, trashed: false, content: null, permissions: [], writersCanShare: s.metadata.writersCanShare };
      setContent(f, blob);
      files.set(f.id, f);
      return json(200, view(f));
    }
    if (path.startsWith('/upload/drive/v3/files')) {
      const { metadata, blob } = await parseMultipart(req);
      const idMatch = /\/upload\/drive\/v3\/files\/([^/]+)/.exec(path);
      if (req.method === 'PATCH' && idMatch) {
        const f = files.get(idMatch[1]);
        if (!f || !canSee(f)) return err(404, 'File not found');
        if (!canEdit(f)) return err(403, 'The user does not have sufficient permissions');
        if (metadata.writersCanShare !== undefined && f.ownerEmail !== FD.me) return err(403, 'Only owner can change writersCanShare');
        Object.assign(f, { appProperties: { ...f.appProperties, ...(metadata.appProperties || {}) }, ...(metadata.writersCanShare !== undefined ? { writersCanShare: metadata.writersCanShare } : {}) });
        for (const k of Object.keys(f.appProperties)) if (f.appProperties[k] === null) delete f.appProperties[k];
        setContent(f, blob);
        return json(200, view(f));
      }
      const f = { id: nid('f'), name: metadata.name, mimeType: metadata.mimeType || blob.type, parents: metadata.parents || ['root'], appProperties: metadata.appProperties || {}, ownerEmail: FD.me, trashed: false, content: null, permissions: [], writersCanShare: metadata.writersCanShare };
      const parent = files.get((metadata.parents || [])[0]);
      if (parent && !canEdit(parent)) return err(403, 'Insufficient permissions for the parent');
      setContent(f, blob);
      files.set(f.id, f);
      return json(200, view(f));
    }

    if (path === '/drive/v3/about') return json(200, { user: userOf(FD.me) });

    // ---- permissions ----
    let m = /^\/drive\/v3\/files\/([^/]+)\/permissions(?:\/([^/]+))?$/.exec(path);
    if (m) {
      const f = files.get(m[1]);
      if (!f || !canSee(f)) return err(404, 'File not found');
      if (req.method === 'GET') {
        // როგორც Drive-ში: შვილზე მშობლისგან მემკვიდრეობით მიღებული უფლებებიც ჩანს (იგივე id-ით)
        const direct = [{ id: `u-${f.ownerEmail}`, type: 'user', role: 'owner', emailAddress: f.ownerEmail, displayName: f.ownerEmail.split('@')[0] }, ...f.permissions];
        const inherited = allPerms(f).filter((p) => !direct.some((d) => d.id === p.id || (p.emailAddress && d.emailAddress === p.emailAddress)));
        const det = (p, inh) => ({ permissionDetails: [{ permissionType: 'file', role: p.role, inherited: inh }] });
        // FD.permissionLag: საქაღალდის ცვლილების შემდეგ ფაილი ძველ მემკვიდრეობით უფლებას კიდევ ამდენ წაკითხვაზე აჩვენებს
        const late = lagging(f) ? [f.lag.old] : [];
        if (f.lag) f.lag.left--;
        // pendingOwner ფაილ-ფაილ ინიშნება — მემკვიდრეობით არ გადადის
        return json(200, {
          permissions: [
            ...direct.map((p) => ({ pendingOwner: false, ...p, ...det(p, false) })),
            ...[...inherited.filter((p) => !late.some((l) => l.id === p.id)), ...late.filter((l) => !direct.some((d) => d.id === l.id))].map((p) => ({ ...p, pendingOwner: false, ...det(p, true) })),
          ],
        });
      }
      // მფლობელობის მიღება: მხოლოდ საკუთარ, შეთავაზებულ (pendingOwner) უფლებაზე
      if (req.method === 'PATCH' && url.searchParams.get('transferOwnership') === 'true' && f.ownerEmail !== FD.me) {
        const body = await req.json();
        const mine = f.permissions.find((x) => x.id === m[2] && x.emailAddress === FD.me);
        if (body.role !== 'owner' || !mine || !mine.pendingOwner) return err(403, 'The user does not have sufficient permissions');
        const old = f.ownerEmail;
        // როგორც Drive-ში: საქაღალდესთან ერთად გადადის შიგნით არსებული ყველაფერი, რაც ძველ მფლობელს ეკუთვნის —
        // drive.file-ით ახალი მფლობელის აპს ყველა მათგანზე უნდა ჰქონდეს წვდომა
        const kids = [];
        const walk = (pid) => {
          for (const c of files.values()) if ((c.parents || []).includes(pid) && !c.trashed && c.ownerEmail === old) (kids.push(c), walk(c.id));
        };
        walk(f.id);
        const hidden = kids.find((c) => !opened(FD.me).has(c.id));
        if (hidden) return err(403, `The user has not granted the app ${'477877907876'} write access to the child file ${hidden.id}, which would be affected by the operation on the parent.`);
        for (const x of [f, ...kids]) {
          x.ownerEmail = FD.me;
          x.permissions = x.permissions.filter((p) => p.emailAddress !== FD.me);
          // ძველ მფლობელს ჩაწერის უფლება რჩება. თუ ფაილი მისსავე საქაღალდეში დევს (ანგარიშების ფაილები), ეს უფლება იმ
          // საქაღალდიდან მემკვიდრეობითია და ფაილის გატანისას ქრება (ნამდვილ Google-ზე ნანახი)
          const dir = (x.parents || []).map((id) => files.get(id)).find((p) => p && p.ownerEmail === old && p !== f && !kids.includes(p));
          if (!x.permissions.some((p) => p.emailAddress === old)) x.permissions.push({ id: `u-${old}`, type: 'user', role: 'writer', emailAddress: old, displayName: old.split('@')[0], ...(dir ? { via: dir.id } : {}) });
        }
        FD.log.push(`  owner ${f.name}: ${old} → ${FD.me}`);
        return json(200, { id: m[2], role: 'owner' });
      }
      if (f.ownerEmail !== FD.me) return err(403, 'The user does not have sufficient permissions');
      if (req.method === 'POST') {
        const body = await req.json();
        if (body.type === 'anyone') {
          const pa = { id: nid('p'), type: 'anyone', role: body.role };
          f.permissions.push(pa);
          return json(200, pa);
        }
        const canonical = (FD.aliases && FD.aliases[body.emailAddress]) || body.emailAddress;
        const p = { id: `u-${canonical}`, type: 'user', role: body.role, emailAddress: canonical, displayName: canonical.split('@')[0], pendingOwner: !!body.pendingOwner };
        f.permissions.push(p);
        FD.log.push(`  email → ${canonical}: ${url.searchParams.get('emailMessage')}`);
        return json(200, p);
      }
      if ((req.method === 'PATCH' || req.method === 'DELETE') && lagging(f) && f.lag.old.id === m[2]) {
        f.lag.left--;
        const reason = req.method === 'PATCH' ? 'cannotModifyInheritedPermission' : 'cannotDeletePermission';
        return json(403, { error: { code: 403, message: reason, errors: [{ reason }] } });
      }
      if (FD.permissionLag && (req.method === 'PATCH' || req.method === 'DELETE')) {
        const old = f.permissions.find((x) => x.id === m[2]);
        if (old) for (const c of files.values()) if ((c.parents || []).includes(f.id)) c.lag = { old: { ...old }, left: FD.permissionLag };
      }
      if (req.method === 'PATCH') {
        const body = await req.json();
        let p = f.permissions.find((x) => x.id === m[2]);
        if (!p) {
          // მემკვიდრეობითი უფლების შეცვლა შვილზე — Drive პირდაპირ ასლს ქმნის
          const inh = allPerms(f).find((x) => x.id === m[2]);
          if (!inh) return err(404, 'Permission not found');
          p = { ...inh };
          f.permissions.push(p);
        }
        if (body.role) p.role = body.role;
        if (body.pendingOwner !== undefined) {
          if (body.pendingOwner && p.role !== 'writer') return err(400, 'pendingOwner requires writer');
          p.pendingOwner = !!body.pendingOwner;
        }
        return json(200, p);
      }
      if (req.method === 'DELETE') {
        f.permissions = f.permissions.filter((x) => x.id !== m[2]);
        return new Response(null, { status: 204 });
      }
    }

    // ---- revisions (ვერსიები ავტორით) ----
    m = /^\/drive\/v3\/files\/([^/]+)\/revisions(?:\/([^/]+))?$/.exec(path);
    if (m && req.method === 'GET') {
      const f = files.get(m[1]);
      if (!f || !canSee(f)) return err(404, 'File not found');
      const revs = (f.revisions || []).map((r) => ({ id: revOf(r.blob), modifiedTime: r.at, lastModifyingUser: userOf(r.by), blob: r.blob }));
      if (!m[2]) return json(200, { revisions: revs.map(({ blob, ...r }) => ({ kind: 'drive#revision', ...r })) });
      const r = revs.find((x) => x.id === m[2]);
      if (!r) return err(404, 'Revision not found');
      if (url.searchParams.get('alt') === 'media') return new Response(r.blob, { status: 200, headers: { 'Content-Type': f.mimeType } });
      const { blob, ...meta } = r;
      return json(200, meta);
    }
    if (m && m[2] && req.method === 'DELETE') {
      const f = files.get(m[1]);
      if (!f || !canSee(f)) return err(404, 'File not found');
      if (f.ownerEmail !== FD.me) return err(403, 'The user does not have sufficient permissions');
      const at = (f.revisions || []).findIndex((r) => revOf(r.blob) === m[2]);
      if (at < 0) return err(404, 'Revision not found');
      if (f.revisions.length === 1) return err(400, 'The last revision cannot be deleted');
      f.revisions.splice(at, 1);
      return new Response(null, { status: 204 });
    }
    /** ტესტებისთვის: Drive ძველ ვერსიებს შლის (30 დღე) — ვტოვებთ მხოლოდ ბოლო keep ვერსიას */
    // (FD.pruneRevisions ქვემოთ)

    // ---- files ----
    // drive.file: „ჩემი Drive“-ის ფესვი პირდაპირ არ ჩანს (ნამდვილ Google-ზე 404)
    if (path === '/drive/v3/files/root') return err(404, 'File not found: root');
    m = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (m) {
      const f = files.get(m[1]);
      if (!f || !canSee(f)) return err(404, 'File not found');
      if (req.method === 'GET') {
        opened(FD.me).add(f.id);
        if (url.searchParams.get('alt') === 'media') {
          const range = /bytes=(\d+)-(\d+)?/.exec(req.headers.get('Range') || '');
          if (range && f.content) {
            const from = Number(range[1]);
            const to = range[2] ? Math.min(Number(range[2]), f.content.size - 1) : f.content.size - 1;
            return new Response(f.content.slice(from, to + 1), { status: 206, headers: { 'Content-Type': f.mimeType, 'Content-Range': `bytes ${from}-${to}/${f.content.size}` } });
          }
          return new Response(f.content, { status: 200, headers: { 'Content-Type': f.mimeType } });
        }
        return json(200, view(f));
      }
      if (req.method === 'PATCH') {
        if (!canEdit(f)) return err(403, 'The user does not have sufficient permissions');
        const body = await req.json();
        if (body.writersCanShare !== undefined && f.ownerEmail !== FD.me) return err(403, 'Only owner can change writersCanShare');
        if (body.name !== undefined) f.name = body.name;
        if (body.trashed !== undefined) f.trashed = !!body.trashed;
        if (body.writersCanShare !== undefined) f.writersCanShare = body.writersCanShare;
        if (body.appProperties) {
          f.appProperties = { ...f.appProperties, ...body.appProperties };
          for (const k of Object.keys(f.appProperties)) if (f.appProperties[k] === null) delete f.appProperties[k];
        }
        // საქაღალდეებს შორის გადატანა (addParents / removeParents) — მხოლოდ მფლობელს
        const add = url.searchParams.get('addParents');
        const rem = url.searchParams.get('removeParents');
        if (add || rem) {
          if (f.ownerEmail !== FD.me) return err(403, 'The user does not have sufficient permissions');
          if (rem) f.permissions = f.permissions.filter((p) => !p.via || !rem.split(',').includes(p.via));
          f.parents = [...(f.parents || []).filter((x) => !rem || !rem.split(',').includes(x)), ...(add ? add.split(',') : [])];
        }
        return json(200, view(f));
      }
      if (req.method === 'DELETE') {
        if (f.ownerEmail !== FD.me) return err(403, 'The user does not have sufficient permissions');
        files.delete(f.id);
        return new Response(null, { status: 204 });
      }
      if (req.method === 'POST' && /\/copy$/.test(path)) return err(400, 'not implemented');
    }
    if (path === '/drive/v3/files') {
      if (req.method === 'GET') {
        const q = url.searchParams.get('q') || '';
        const parentQ = /'([^']+)' in parents/.exec(q);
        if (parentQ && !FD.listAccessible && files.get(parentQ[1]) && files.get(parentQ[1]).ownerEmail !== FD.me) return json(200, { files: [] });
        // drive.file: ძებნაში ჩანს მხოლოდ აპის შექმნილი ან ერთხელ გახსნილი (Picker-ით არჩეული) ფაილი
        const appVisible = (f) => FD.listAccessible || parentQ || f.ownerEmail === FD.me || opened(FD.me).has(f.id);
        const out = [...files.values()].filter((f) => canSee(f) && appVisible(f) && matchQ(f, q)).map((f) => view(f));
        return json(200, { files: out });
      }
      if (req.method === 'POST') {
        const body = await req.json();
        const parent = files.get((body.parents || [])[0]);
        if (parent && !canEdit(parent)) return err(403, 'Insufficient permissions for the parent');
        const f = { id: nid('d'), name: body.name, mimeType: body.mimeType, parents: body.parents || ['root'], appProperties: body.appProperties || {}, ownerEmail: FD.me, trashed: false, content: null, permissions: [], writersCanShare: body.writersCanShare };
        files.set(f.id, f);
        return json(200, view(f));
      }
    }
    return err(404, `no route: ${req.method} ${path}`);
  }

  // ---- გვერდის გადატვირთვას უძლებს (sessionStorage) — ორი „მოწყობილობის“ სიმულაციისთვის ----
  const b64 = (buf) => {
    const u = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return btoa(s);
  };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  FD.save = async () => {
    const out = [];
    const enc = async (b) => (b ? { type: b.type, data: b64(await b.arrayBuffer()) } : null);
    for (const f of files.values()) {
      const revisions = [];
      for (const r of f.revisions || []) revisions.push({ ...r, blob: r.blob === f.content ? 'head' : await enc(r.blob) });
      out.push({ ...f, content: await enc(f.content), revisions });
    }
    sessionStorage.setItem('fakeDrive', JSON.stringify({ seq, me: FD.me, listAccessible: FD.listAccessible, files: out }));
  };
  (function restore() {
    const raw = sessionStorage.getItem('fakeDrive');
    if (!raw) return;
    const s = JSON.parse(raw);
    seq = s.seq;
    FD.me = s.me;
    FD.listAccessible = s.listAccessible;
    const dec = (c) => (c ? new Blob([unb64(c.data)], { type: c.type }) : null);
    for (const f of s.files) {
      const content = dec(f.content);
      const revisions = (f.revisions || []).map((r) => ({ ...r, blob: r.blob === 'head' ? content : dec(r.blob) }));
      files.set(f.id, { ...f, content, revisions });
    }
  })();

  FD.pruneRevisions = (id, keep) => {
    const f = files.get(id);
    if (f && f.revisions) f.revisions = f.revisions.slice(-keep);
  };

  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    const url = input instanceof Request ? input.url : String(input);
    if (/^https:\/\/www\.googleapis\.com\//.test(url)) {
      const req = new Request(url, init);
      const auth = req.headers.get('Authorization') || '';
      // შესვლის გარეშე — მხოლოდ „ბმულის მქონე ყველასთვის“ გაზიარებული ფაილის წაკითხვა (API გასაღებით, როგორც Drive-ში)
      const anon = req.method === 'GET' && /[?&]alt=media/.test(url) && !auth;
      if (!anon && !/^Bearer fake-/.test(auth)) return Promise.resolve(err(401, 'Invalid Credentials'));
      return handle(req);
    }
    return realFetch.call(window, input, init);
  };

  // ---- GIS + Picker ----
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: (opts) => ({
          requestAccessToken: () => setTimeout(() => opts.callback({ access_token: `fake-${FD.me}-${Date.now()}`, expires_in: 3600, scope: opts.scope }), 0),
        }),
        revoke: () => {},
      },
    },
    picker: {
      ViewId: { FOLDERS: 'folders', DOCS: 'docs' },
      Action: { PICKED: 'picked', CANCEL: 'cancel' },
      Feature: { MULTISELECT_ENABLED: 'multiselect' },
      DocsView: class {
        setOwnedByMe() {
          return this;
        }
        setIncludeFolders() {
          return this;
        }
        setSelectFolderEnabled() {
          return this;
        }
        setParent() {
          return this;
        }
        setFileIds() {
          return this;
        }
      },
      PickerBuilder: class {
        setDeveloperKey() {
          return this;
        }
        setAppId() {
          return this;
        }
        setOAuthToken() {
          return this;
        }
        setTitle() {
          return this;
        }
        enableFeature() {
          return this;
        }
        addView() {
          return this;
        }
        setCallback(cb) {
          this.cb = cb;
          return this;
        }
        build() {
          // FD.picks — რიგი (თითო Picker-ზე ერთი ჩანაწერი: დოკუმენტი ან დოკუმენტების მასივი); თუ არა — FD.pick
          return {
            setVisible: () =>
              setTimeout(() => {
                const next = FD.picks && FD.picks.length ? FD.picks.shift() : FD.pick;
                this.cb(next ? { action: 'picked', docs: Array.isArray(next) ? next : [next] } : { action: 'cancel' });
              }, 0),
          };
        }
      },
    },
  };
})();
