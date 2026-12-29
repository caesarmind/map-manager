'use strict';

/**
 * ლოკალური სერვერი — HTTP-ადაპტერი src/domain.js-ის ლოგიკაზე.
 * მონაცემები data/-ში (db.json, uploads/, congregation/); ლოგიკა თვითონ domain.js-შია
 * და იგივე კოდი ბრაუზერშიც მუშაობს (public/store.js).
 */

// --data=<საქაღალდე> — მონაცემების სხვა საქაღალდე (იხ. src/db.js); db-ს ჩატვირთვამდე უნდა დადგეს
const dataArg = process.argv.find((a) => a.startsWith('--data='));
if (dataArg) process.env.UBNEBI_DATA = dataArg.slice(7);

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { exec } = require('child_process');
const multer = require('multer');

const db = require('./src/db');
const kml = require('./src/kml');
const domain = require('./src/domain');
const { localDate } = require('./src/dates');

const PORT = Number(process.env.PORT) || 3000;
// სერვერს პაროლი არ აქვს: ნაგულისხმევად მხოლოდ ამ კომპიუტერიდან იხსნება. ქსელიდან (მაგ. ტელეფონით) — HOST=0.0.0.0
const HOST = process.env.HOST || '127.0.0.1';
const app = express();

let data = db.load();
const persist = () => db.save(data);
const uuid = () => crypto.randomUUID();
const ctx = () => domain.makeCtx({ user: null });

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const h = (fn) => (req, res, next) => {
  try {
    fn(req, res, next);
  } catch (err) {
    next(err);
  }
};
const str = (v, fallback = '') => (v === undefined || v === null ? fallback : String(v).trim());

function removeUpload(filename) {
  if (!filename) return;
  fs.promises.unlink(path.join(db.UPLOADS_DIR, filename)).catch(() => {});
}

/* ---------------- static ---------------- */
app.use(express.json({ limit: '20mb' }));
// ბრაუზერი სერვერულ რეჟიმში მუშაობს — მონაცემები ამ სერვერიდან მოაქვს
app.get('/config.js', (req, res) => {
  res.type('application/javascript').send("window.UBNEBI_MODE = 'server';\n");
});
app.use(express.static(path.join(__dirname, 'public')));
app.use('/src', express.static(path.join(__dirname, 'src')));
app.use('/vendor/leaflet', express.static(path.join(__dirname, 'node_modules', 'leaflet', 'dist')));
app.use('/vendor/leaflet-rotate', express.static(path.join(__dirname, 'node_modules', 'leaflet-rotate', 'dist')));
app.use(
  '/vendor/geoman',
  express.static(path.join(__dirname, 'node_modules', '@geoman-io', 'leaflet-geoman-free', 'dist'))
);
app.use('/vendor/jsqr', express.static(path.join(__dirname, 'node_modules', 'jsqr', 'dist')));
app.use('/vendor/qrcode', express.static(path.join(__dirname, 'node_modules', 'qrcode-generator', 'dist')));
app.use('/vendor/fonts', express.static(path.join(__dirname, 'node_modules', '@fontsource', 'noto-sans-georgian', 'files')));
app.use('/uploads', express.static(db.UPLOADS_DIR));

// მხოლოდ რასტრული სურათები: SVG /uploads-იდან გახსნისას სკრიპტს გაუშვებდა
const IMAGE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif', 'image/bmp': '.bmp' };

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, db.UPLOADS_DIR),
    filename: (req, file, cb) => {
      cb(null, `${uuid()}${IMAGE_EXT[file.mimetype]}`); // გაფართოება ტიპიდან: ფაილის სახელით .svg ან .html ვერ შემოვა
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (IMAGE_EXT[file.mimetype]) cb(null, true);
    else cb(new HttpError(400, 'მხოლოდ სურათის ატვირთვაა შესაძლებელი'));
  },
});

/** კრების ტერიტორიის KML — ინახება data/congregation/-ში საკუთარი სახელით. */
const uploadKml = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(db.CONGREGATION_DIR, { recursive: true });
      cb(null, db.CONGREGATION_DIR);
    },
    // busboy ფაილის სახელს latin1-ად აბრუნებს — ქართული ასოებისთვის UTF-8-ად ვაბრუნებთ
    filename: (req, file, cb) => cb(null, kml.freeName(Buffer.from(file.originalname, 'latin1').toString('utf8'))),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/\.kml$/i.test(file.originalname)) cb(null, true);
    else cb(new HttpError(400, 'მხოლოდ KML ფაილის ატვირთვაა შესაძლებელი'));
  },
});

/* ---------------- read ---------------- */
const imageUrl = (id) => `/uploads/${id}`;
const snapshot = () => domain.snapshot(data, { imageUrl });

app.get('/api/data', (req, res) => res.json(snapshot()));
app.get('/api/log', (req, res) => res.json({ entries: [...data.log].reverse() }));
app.get('/api/reminders', (req, res) => res.json(domain.reminders(data, { imageUrl })));

/* ---------------- კრების ტერიტორია ---------------- */
app.use('/congregation-kml', express.static(db.CONGREGATION_DIR));

app.get('/api/congregation', (req, res) => res.json(domain.congregationGeoJson(data)));

/** data/congregation/ საქაღალდეში ხელით ჩაგდებული KML ფაილები. */
app.get(
  '/api/congregation/files',
  h((req, res) => res.json({ files: kml.listFiles() }))
);

app.post(
  '/api/congregation',
  h((req, res) => {
    const part = domain.congregation.create(data, req.body, ctx());
    persist();
    res.status(201).json(part);
  })
);

app.put(
  '/api/congregation/:id',
  h((req, res) => {
    const part = domain.congregation.update(data, req.params.id, req.body, ctx());
    persist();
    res.json(part);
  })
);

app.delete(
  '/api/congregation/:id',
  h((req, res) => {
    domain.congregation.remove(data, req.params.id, ctx());
    persist();
    res.json({ ok: true });
  })
);

app.post(
  '/api/congregation/import',
  h((req, res) => {
    const body = req.body || {};
    const file = kml.safeName(str(body.file));
    if (!file || !kml.exists(file)) throw new HttpError(404, 'ფაილი ვერ მოიძებნა');
    const indexes = Array.isArray(body.indexes) ? body.indexes.map(Number).filter(Number.isInteger) : null;
    const added = domain.congregation.importFeatures(data, kml.shapes(file), file, indexes, ctx());
    persist();
    res.json({ added });
  })
);

/** ატვირთვა მხოლოდ ინახავს ფაილს — რომელი საზღვრები დაემატოს, მომხმარებელი ირჩევს. */
app.post(
  '/api/congregation/upload',
  uploadKml.single('kml'),
  h((req, res) => {
    if (!req.file) throw new HttpError(400, 'ფაილი არ აირჩა');
    let shapes;
    try {
      shapes = kml.shapes(req.file.filename);
    } catch (err) {
      shapes = [];
    }
    if (!shapes.length) {
      fs.promises.unlink(path.join(db.CONGREGATION_DIR, req.file.filename)).catch(() => {});
      throw new HttpError(400, 'ფაილში საზღვარი (Polygon) ვერ მოიძებნა');
    }
    res.status(201).json({ file: req.file.filename, shapes: shapes.length });
  })
);

/* ---------------- რუკის შენიშვნები (პინები) ---------------- */
app.post(
  '/api/notes',
  h((req, res) => {
    const note = domain.notes.create(data, req.body, ctx());
    persist();
    res.status(201).json(note);
  })
);

app.put(
  '/api/notes/:id',
  h((req, res) => {
    const note = domain.notes.update(data, req.params.id, req.body, ctx());
    persist();
    res.json(note);
  })
);

app.delete(
  '/api/notes/:id',
  h((req, res) => {
    domain.notes.remove(data, req.params.id, ctx());
    persist();
    res.json({ ok: true });
  })
);

/* ---------------- members ---------------- */
app.post(
  '/api/members',
  h((req, res) => {
    const member = domain.members.create(data, req.body, ctx());
    persist();
    res.status(201).json(member);
  })
);

app.put(
  '/api/members/:id',
  h((req, res) => {
    const member = domain.members.update(data, req.params.id, req.body, ctx());
    persist();
    res.json(member);
  })
);

app.delete(
  '/api/members/:id',
  h((req, res) => {
    domain.members.remove(data, req.params.id, ctx());
    persist();
    res.json({ ok: true });
  })
);

/* ---------------- territories ---------------- */
app.post(
  '/api/territories',
  upload.single('image'),
  h((req, res) => {
    try {
      const body = { ...(req.body || {}), image: req.file ? req.file.filename : null };
      const territory = domain.territories.create(data, body, ctx());
      persist();
      res.status(201).json(territory);
    } catch (err) {
      if (req.file) removeUpload(req.file.filename);
      throw err;
    }
  })
);

app.put(
  '/api/territories/:id',
  upload.single('image'),
  h((req, res) => {
    try {
      const before = domain.territories.get(data, req.params.id).image;
      const body = { ...(req.body || {}), image: req.file ? req.file.filename : undefined };
      const territory = domain.territories.update(data, req.params.id, body, ctx());
      // სურათი შეიძლება რამდენიმე უბანს ჰქონდეს — ვშლით მხოლოდ თუ სხვა აღარავის აქვს
      if (before && before !== territory.image && !data.territories.some((x) => x.image === before)) removeUpload(before);
      persist();
      res.json(territory);
    } catch (err) {
      if (req.file) removeUpload(req.file.filename);
      throw err;
    }
  })
);

app.put(
  '/api/territories/:id/card-lost',
  h((req, res) => {
    const territory = domain.territories.setCardLost(data, req.params.id, !!(req.body && req.body.lost), ctx());
    persist();
    res.json(territory);
  })
);

app.put(
  '/api/territories/:id/card-print',
  h((req, res) => {
    const territory = domain.territories.setCardPrint(data, req.params.id, !!(req.body && req.body.print), ctx());
    persist();
    res.json(territory);
  })
);

app.put(
  '/api/territories/:id/issue',
  h((req, res) => {
    const territory = domain.territories.setIssue(data, req.params.id, req.body ? req.body.text : '', ctx(), !!(req.body && req.body.print));
    persist();
    res.json(territory);
  })
);

app.put(
  '/api/territories/:id/geometry',
  h((req, res) => {
    const territory = domain.territories.setGeometry(data, req.params.id, req.body ? req.body.geometry : null, ctx());
    persist();
    res.json(territory);
  })
);

app.delete(
  '/api/territories/:id',
  h((req, res) => {
    const territory = domain.territories.remove(data, req.params.id, ctx());
    if (territory.image && !data.territories.some((x) => x.image === territory.image)) removeUpload(territory.image);
    persist();
    res.json({ ok: true });
  })
);

/* ---------------- assignments ---------------- */
app.post(
  '/api/assignments',
  h((req, res) => {
    const assignment = domain.assignments.create(data, req.body, ctx());
    persist();
    res.status(201).json(assignment);
  })
);

app.post(
  '/api/assignments/import',
  h((req, res) => {
    const r = domain.assignments.importHistory(data, req.body, ctx());
    persist();
    res.json(r);
  })
);

app.post(
  '/api/assignments/:id/return',
  h((req, res) => {
    const a = domain.assignments.returnTerritory(data, req.params.id, req.body, ctx());
    persist();
    res.json(a);
  })
);

app.post(
  '/api/assignments/:id/reminded',
  h((req, res) => {
    const a = domain.assignments.markReminded(data, req.params.id, ctx());
    persist();
    res.json(a);
  })
);

app.put(
  '/api/assignments/:id',
  h((req, res) => {
    const a = domain.assignments.update(data, req.params.id, req.body, ctx());
    persist();
    res.json(a);
  })
);

app.delete(
  '/api/assignments/:id',
  h((req, res) => {
    domain.assignments.remove(data, req.params.id, ctx());
    persist();
    res.json({ ok: true });
  })
);

/* ---------------- უბნის ბარათები ---------------- */
app.get(
  '/api/cards/:id',
  h((req, res) => res.json(domain.cards.get(data, req.params.id)))
);

app.put(
  '/api/cards/:id',
  h((req, res) => {
    const card = domain.cards.put(data, req.params.id, req.body, ctx());
    persist();
    res.json(card);
  })
);

app.delete(
  '/api/cards/:id',
  h((req, res) => {
    domain.cards.remove(data, req.params.id, ctx());
    persist();
    res.json({ ok: true });
  })
);

/* ---------------- settings ---------------- */
app.put(
  '/api/settings',
  h((req, res) => {
    const s = domain.settings.update(data, req.body, ctx());
    persist();
    res.json(s);
  })
);

/* ---------------- backup ---------------- */
app.get('/api/export', (req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="ubnebi-backup-${localDate()}.json"`);
  res.json(data);
});

app.post(
  '/api/import',
  h((req, res) => {
    const next = domain.importData(req.body, ctx(), data);
    db.backupNow(data, 'before-import');
    data = next;
    persist();
    res.json({ ok: true });
  })
);

/* ---------------- errors ---------------- */
app.use((req, res) => res.status(404).json({ error: 'გვერდი ვერ მოიძებნა' }));
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: `ფაილის ატვირთვის შეცდომა: ${err.message}` });
  }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || 'სერვერის შეცდომა' });
});

app.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`კრების მენეჯერი გაშვებულია: ${url}`);
  console.log(`მონაცემები: ${db.DATA_DIR}`);
  const overdue = snapshot().territories.filter((t) => t.status === 'overdue');
  if (overdue.length) {
    console.log(
      `⚠  ვადაგადაცილებული უბანი: ${overdue.length} — ${overdue
        .map((t) => `№${t.number} (${t.current.memberName})`)
        .join(', ')}`
    );
  }
  if (process.argv.includes('--open')) {
    const cmd =
      process.platform === 'win32'
        ? `start "" "${url}"`
        : process.platform === 'darwin'
          ? `open "${url}"`
          : `xdg-open "${url}"`;
    exec(cmd);
  }
});
