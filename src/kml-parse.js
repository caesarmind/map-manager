/**
 * პატარა KML → GeoJSON გარდამქმნელი (გარე პაკეტების გარეშე).
 * წმინდა ლოგიკაა — მუშაობს Node-შიც და ბრაუზერშიც (window.Ubnebi.kml).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).kml = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

  function decode(text) {
    return String(text)
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#x([0-9a-f]+);/gi, (m, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (m, dec) => String.fromCodePoint(Number(dec)))
      .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (m, name) => ENTITIES[name])
      .trim();
  }

  /** ტეგის ყველა ბლოკი (შიგთავსით), სურვილისამებრ namespace-პრეფიქსით. */
  function blocks(xml, tag) {
    // ატრიბუტები „/“-ით არ უნდა მთავრდებოდეს: თვითდახურული <Placemark id="1" /> შემდეგ ბლოკს ყლაპავდა
    const re = new RegExp(`<(?:\\w+:)?${tag}(?=[\\s>])(?:[^>]*[^/>])?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'g');
    const out = [];
    let m;
    while ((m = re.exec(xml))) out.push(m[1]);
    return out;
  }

  /** ტეგის პირველი ბლოკი ან null. */
  function block(xml, tag) {
    const re = new RegExp(`<(?:\\w+:)?${tag}(?=[\\s>])(?:[^>]*[^/>])?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`);
    const m = re.exec(xml);
    return m ? m[1] : null;
  }

  /** KML-ის „lon,lat[,alt]“ სია → GeoJSON-ის [lon, lat] წერტილები. */
  function points(text) {
    const out = [];
    const split = (s) => s.split(/\s+/).filter((t) => /[^,]/.test(t));
    const whole = (t) => /^[^,]+,[^,]+/.test(t);
    const src = decode(text);
    let tokens = split(src);
    // „41.87, 42.50, 0“ — ჰარი კოორდინატებს შორისაა: ერთი წერტილი რამდენიმე ნაწილად იშლება (განედი 0 ხდებოდა).
    // თუ ყოველი ნაწილი ისედაც სრული წერტილია („41.87,42.50, 41.88,42.51“), მძიმე წერტილებს ყოფს და არ ეხება
    if (!tokens.every(whole)) tokens = split(src.replace(/\s*,\s*/g, ','));
    for (const token of tokens) {
      if (!whole(token)) continue;
      const [lon, lat] = token.split(',');
      const x = Number(lon);
      const y = Number(lat);
      if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y]);
    }
    return out;
  }

  /** GeoJSON მოითხოვს, რომ რგოლი დახურული იყოს. */
  function ring(text) {
    const pts = points(text);
    if (pts.length < 4) return pts.length >= 3 ? pts.concat([pts[0]]) : null;
    const [first] = pts;
    const last = pts[pts.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) pts.push([first[0], first[1]]);
    return pts;
  }

  function polygonCoords(xml) {
    const rings = [];
    const outer = block(xml, 'outerBoundaryIs');
    const outerRing = outer && block(outer, 'LinearRing');
    const first = outerRing && ring(block(outerRing, 'coordinates') || '');
    if (!first) return null;
    rings.push(first);
    for (const inner of blocks(xml, 'innerBoundaryIs')) {
      const lr = block(inner, 'LinearRing');
      const hole = lr && ring(block(lr, 'coordinates') || '');
      if (hole) rings.push(hole);
    }
    return rings;
  }

  function geometryOf(placemark) {
    const polygons = [];
    for (const poly of blocks(placemark, 'Polygon')) {
      const rings = polygonCoords(poly);
      if (rings) polygons.push(rings);
    }
    if (polygons.length === 1) return { type: 'Polygon', coordinates: polygons[0] };
    if (polygons.length > 1) return { type: 'MultiPolygon', coordinates: polygons };

    const lines = [];
    for (const line of blocks(placemark, 'LineString')) {
      const pts = points(block(line, 'coordinates') || '');
      if (pts.length >= 2) lines.push(pts);
    }
    if (lines.length === 1) return { type: 'LineString', coordinates: lines[0] };
    if (lines.length > 1) return { type: 'MultiLineString', coordinates: lines };

    const pt = block(placemark, 'Point');
    const single = pt && points(block(pt, 'coordinates') || '');
    if (single && single.length) return { type: 'Point', coordinates: single[0] };

    return null;
  }

  function propertiesOf(placemark) {
    const props = {};
    const name = block(placemark, 'name');
    if (name) props.name = decode(name);
    const description = block(placemark, 'description');
    if (description) props.description = decode(description);
    const extended = block(placemark, 'ExtendedData');
    if (extended) {
      const re = /<(?:\w+:)?Data\s[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?Data>/g;
      let m;
      while ((m = re.exec(extended))) {
        const value = decode(block(m[2], 'value') || '');
        if (value) props[m[1]] = value;
      }
    }
    return props;
  }

  /** KML ტექსტი → GeoJSON FeatureCollection. */
  function parseKml(text) {
    const features = [];
    for (const placemark of blocks(text, 'Placemark')) {
      const geometry = geometryOf(placemark);
      if (!geometry) continue;
      features.push({ type: 'Feature', properties: propertiesOf(placemark), geometry });
    }
    return { type: 'FeatureCollection', features };
  }

  /** ფაილში არსებული საზღვრები (მხოლოდ Polygon), იმავე რიგით, რომლითაც კლიენტი ირჩევს. */
  function polygonFeatures(text) {
    return parseKml(text).features.filter((f) => f.geometry && ['Polygon', 'MultiPolygon'].includes(f.geometry.type));
  }

  /** ფაილის სახელი საქაღალდიდან გაუსვლელად. */
  function safeName(name) {
    const base = String(name || '')
      .split(/[\\/]/)
      .pop()
      .replace(/[\/:*?"<>|]/g, '_')
      .trim();
    return base === '.' || base === '..' ? '' : base;
  }

  return { parseKml, polygonFeatures, safeName };
});
