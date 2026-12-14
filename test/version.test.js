const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('ვერსია ერთნაირია package.json-ში, version.js-ში და CHANGELOG.md-ის თავში', () => {
  const pkg = JSON.parse(read('package.json')).version;
  const lock = JSON.parse(read('package-lock.json'));
  const js = /version: '([^']+)'/.exec(read('public/version.js'))[1];
  const cl = /^## (\d+\.\d+\.\d+)/m.exec(read('CHANGELOG.md'))[1];
  assert.match(pkg, /^\d+\.\d+\.\d+$/);
  assert.equal(js, pkg);
  assert.equal(cl, pkg);
  assert.equal(lock.version, pkg);
});
