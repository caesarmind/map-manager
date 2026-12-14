'use strict';

const fs = require('fs');
const path = require('path');

// UBNEBI_DATA — სხვა საქაღალდე (მაგ. დეველოპმენტისთვის ასლი, რომ მთავარ მონაცემებს არ შეეხოს)
const DATA_DIR = process.env.UBNEBI_DATA ? path.resolve(process.env.UBNEBI_DATA) : path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const CONGREGATION_DIR = path.join(DATA_DIR, 'congregation');
const KEEP_BACKUPS = 30;

const { normalize, DEFAULT_SETTINGS } = require('./domain');

function ensureDirs() {
  for (const dir of [DATA_DIR, UPLOADS_DIR, BACKUP_DIR, CONGREGATION_DIR]) fs.mkdirSync(dir, { recursive: true });
}

function load() {
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    const fresh = normalize(null);
    save(fresh);
    return fresh;
  }
  return normalize(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
}

let backedUpDay = null;

/** Once per day, keep a copy of the file as it was before the first change of that day. */
function dailyBackup() {
  const day = new Date().toISOString().slice(0, 10);
  if (backedUpDay === day || !fs.existsSync(DB_FILE)) return;
  const target = path.join(BACKUP_DIR, `db-${day}.json`);
  if (!fs.existsSync(target)) fs.copyFileSync(DB_FILE, target);
  backedUpDay = day;
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => /^db-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort();
  while (files.length > KEEP_BACKUPS) fs.unlinkSync(path.join(BACKUP_DIR, files.shift()));
}

function save(data) {
  ensureDirs();
  dailyBackup();
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function backupNow(data, label) {
  ensureDirs();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.writeFileSync(path.join(BACKUP_DIR, `db-${label}-${stamp}.json`), JSON.stringify(data, null, 2), 'utf8');
}

module.exports = {
  load,
  save,
  normalize,
  backupNow,
  DATA_DIR,
  DB_FILE,
  UPLOADS_DIR,
  BACKUP_DIR,
  CONGREGATION_DIR,
  DEFAULT_SETTINGS,
};
