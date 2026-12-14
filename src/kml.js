'use strict';

/**
 * KML ფაილები data/congregation/ საქაღალდეში (მხოლოდ სერვერისთვის).
 * თვითონ გარდამქმნელი src/kml-parse.js-შია და ბრაუზერშიც მუშაობს.
 */

const fs = require('fs');
const path = require('path');

const { CONGREGATION_DIR } = require('./db');
const { parseKml, polygonFeatures, safeName } = require('./kml-parse');

/** თავისუფალი სახელი: `ruka.kml`, `ruka-2.kml`, … */
function freeName(original) {
  let name = safeName(original) || 'territory.kml';
  if (!/\.kml$/i.test(name)) name += '.kml';
  fs.mkdirSync(CONGREGATION_DIR, { recursive: true });
  const ext = path.extname(name);
  const stem = name.slice(0, -ext.length);
  let candidate = name;
  for (let i = 2; fs.existsSync(path.join(CONGREGATION_DIR, candidate)); i++) candidate = `${stem}-${i}${ext}`;
  return candidate;
}

const exists = (file) => !!safeName(file) && fs.existsSync(path.join(CONGREGATION_DIR, safeName(file)));

const readText = (file) => fs.readFileSync(path.join(CONGREGATION_DIR, safeName(file)), 'utf8');

/** ერთი KML ფაილი → FeatureCollection. */
function readFile(file) {
  return parseKml(readText(file));
}

/** ფაილში არსებული საზღვრები (მხოლოდ Polygon). */
function shapes(file) {
  return polygonFeatures(readText(file));
}

/** საქაღალდეში მდებარე KML ფაილები და მათში არსებული საზღვრების რაოდენობა. */
function listFiles() {
  fs.mkdirSync(CONGREGATION_DIR, { recursive: true });
  return fs
    .readdirSync(CONGREGATION_DIR)
    .filter((f) => f.toLowerCase().endsWith('.kml'))
    .sort()
    .map((file) => {
      const st = fs.statSync(path.join(CONGREGATION_DIR, file));
      let names = [];
      try {
        names = shapes(file).map((f) => f.properties.name || '—');
      } catch (e) {
        /* გატეხილი ფაილი — უბრალოდ სიაში ჩანს */
      }
      return { file, size: st.size, modifiedAt: new Date(st.mtimeMs).toISOString(), names };
    });
}

module.exports = { parseKml, readFile, shapes, listFiles, safeName, freeName, exists, CONGREGATION_DIR };
