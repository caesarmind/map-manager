'use strict';

/**
 * მინიმალური სტატიკური სერვერი: node tools/static.js [საქაღალდე=dist] [პორტი=3002]
 * გამოიყენება აწყობილი (dist/) ვერსიის ლოკალურად სანახავად — სერვერული API-ს გარეშე.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.kml': 'application/vnd.google-earth.kml+xml',
};

/**
 * „ყალბი Drive“ სინქრონიზაციის გასასინჯად (public/sync.js → FakeRemote): ერთი დოკუმენტი მეხსიერებაში.
 *   GET    /__remote/db  → { rev, data } ან 404
 *   PUT    /__remote/db  (If-Match: <rev>) → { rev } ან 409, თუ rev აღარ ემთხვევა
 *   DELETE /__remote/db  → გასუფთავება
 * ორი „მომხმარებლის“ სიმულაცია: http://localhost:3002 და http://127.0.0.1:3002 — ცალკე IndexedDB, საერთო remote.
 */
let fakeRemote = null;
const shareMod = require(path.join(__dirname, '..', 'api', 'share.js'));
const shareApi = shareMod.createHandler(shareMod.memoryKv());
const pushApi = require(path.join(__dirname, '..', 'api', 'push.js')).createHandler(shareMod.memoryKv());
const fakeImages = new Map(); // id → Buffer  (/__remote/images/<id>: PUT / GET)
function handleFakeImage(req, res, id) {
  if (req.method === 'PUT') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      fakeImages.set(id, Buffer.concat(chunks));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, size: fakeImages.get(id).length }));
    });
    return;
  }
  if (req.method === 'DELETE') {
    fakeImages.delete(id);
    res.writeHead(204);
    return res.end();
  }
  const buf = fakeImages.get(id);
  if (!buf) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
  res.end(buf);
}
function handleFakeRemote(req, res) {
  const json = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };
  if (req.method === 'GET') return fakeRemote ? json(200, fakeRemote) : json(404, { error: 'empty' });
  if (req.method === 'DELETE') {
    fakeRemote = null;
    fakeImages.clear();
    return json(200, { ok: true });
  }
  if (req.method === 'PUT') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const expected = Number(req.headers['if-match'] || 0);
      const current = fakeRemote ? fakeRemote.rev : 0;
      if (expected !== current) return json(409, { error: 'conflict', rev: current });
      let data;
      try {
        data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch (e) {
        return json(400, { error: 'bad json' });
      }
      fakeRemote = { rev: current + 1, data };
      console.log(`  remote ← rev ${fakeRemote.rev} (${fakeRemote.data.updatedBy || '—'})`);
      json(200, { rev: fakeRemote.rev });
    });
    return;
  }
  json(405, { error: 'method' });
}

function serve(root, port) {
  root = path.resolve(root);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (p === '/__remote/db') return handleFakeRemote(req, res);
    if (p === '/api/share') return shareApi(req, res); // დროებითი ბმულები — მეხსიერებაში (საიტზე Upstash)
    if (p === '/api/push') return pushApi(req, res);
    if (p === '/__remote/images') {
      const idx = {};
      for (const [id, buf] of fakeImages) idx[id] = buf.length;
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(idx));
    }
    if (p.startsWith('/__remote/images/')) return handleFakeImage(req, res, p.slice('/__remote/images/'.length));
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(root, p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('not found');
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  server.listen(port, () => console.log(`${root} → http://localhost:${port}`));
  return server;
}

if (require.main === module) serve(process.argv[2] || 'dist', Number(process.argv[3]) || Number(process.env.PORT) || 3002);

module.exports = { serve };
