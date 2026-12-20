const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const DIR = path.join(__dirname, '..', 'public', 'views');
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js'));

/** კომენტარები და სტრიქონების შიგთავსი არ ითვლება — მხოლოდ კოდი. */
const codeOnly = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""');

// იერსახის ფაილებს მონაცემებთან, უფლებებთან და DOM-თან შეხება არ აქვთ — ეს app/*.js-ის საქმეა
const FORBIDDEN = [
  'state', 'can', 'isViewer', 'LocalStore', 'Drive', 'Sync', 'api', 'act', 'refresh', 'render',
  'document', 'window', 'localStorage', 'navigator', 'location', 'fetch', 'toast', 'openModal', '\\$', '\\$\\$',
];

test('views/*.js მხოლოდ HTML-ს აწყობს (state, უფლებები, DOM — არა)', () => {
  assert.ok(files.includes('common.js'));
  for (const f of files) {
    const code = codeOnly(fs.readFileSync(path.join(DIR, f), 'utf8'));
    for (const name of FORBIDDEN) {
      const re = new RegExp(`(^|[^\\w.$])${name}\\s*[.(\\[]`, 'm');
      assert.doesNotMatch(code, re, `${f}: იერსახის ფაილი არ უნდა იყენებდეს „${name.replace(/\\/g, '')}“-ს`);
    }
  }
});

test('views იტვირთება Node-ში და აწყობს HTML-ს მხოლოდ model-იდან', () => {
  const ctx = { _t: (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s), ico: (n) => `<i class="${n}"></i>`, I18N: {}, APP: {} };
  vm.createContext(ctx);
  // classic script-ების მსგავსად: ერთ საერთო გლობალურ სივრცეში, common.js პირველი
  const order = ['common.js', ...files.filter((f) => f !== 'common.js')];
  vm.runInContext(order.map((f) => fs.readFileSync(path.join(DIR, f), 'utf8')).join('\n;\n') + '\n;this.Views = Views;', ctx);
  const html = ctx.Views.dashboard({
    congName: 'ტესტი <b>', total: 2, activeMembers: 1,
    counts: { available: 1, assigned: 1, dueSoon: 0, overdue: 1 },
    start: null,
    idle: [{ id: 't2', number: 7, name: 'ცენტრი' }],
  });
  assert.match(html, /ტესტი &lt;b&gt;/);
  assert.match(html, /№7 · ცენტრი/);
  assert.doesNotMatch(html, /data-action="reminded"/, 'შეხსენებები დაფაზე აღარ არის — ზედა ზოლის ზარშია');
  // შეხსენებების ფანჯარა (ზარი)
  const rem = ctx.Views.remindersPanel({
    overdue: [{ territory: { id: 't1', number: 5, name: '', status: 'overdue', current: { id: 'a1', memberId: 'm1', memberName: 'გელა', memberPhone: '', assignedAt: '2026-01-01', dueAt: '2026-05-01', daysLeft: -3 } }, send: null }],
    soon: [],
  });
  assert.match(rem, /№5/);
  assert.match(rem, /3 დღით გადაცილებული/);
  assert.match(ctx.Views.remindersPanel({ overdue: [], soon: [] }), /ყველაფერი რიგზეა/);  // თარიღი HTML-ში esc-ის გარეშე ისმება: არათარიღი არ უნდა გავიდეს
  const fmt = vm.runInContext('[fmtDate("2026-05-01"), fmtDate("1-1-<img src=x>"), fmtDate(null), fmtWhen("<img>")]', ctx);
  assert.deepEqual(fmt, ['01.05.2026', '—', '—', '—']);
});
