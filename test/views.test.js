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
    congName: 'ტესტი <b>', total: 2, activeMembers: 1, terr: true, compact: false, focus: { mode: 'mine', names: ['მდივანი'] },
    blocks: [{ id: 'midweek', title: 'შუა კვირა', icon: 'calendar', view: 'midweek', more: 'განრიგი', tone: 'warn', lead: 'ორი კვირა <i>', rows: [{ title: '4 იანვარი', meta: 'არ არის', warn: true }], alert: '' }],
    counts: { available: 1, assigned: 1, dueSoon: 0, overdue: 1 },
    start: null,
    recent: [{ kind: 'return', date: '2026-05-18', territory: { id: 't9', number: 9, name: 'პარკი' }, memberName: 'ლია <b>' }],
    coverage: { done: 6, total: 9, pct: 67, stale: 2, avgDays: 81 },
  });
  assert.match(html, /ტესტი &lt;b&gt;/);
  assert.doesNotMatch(html, /data-action="assign"/, 'გასაცემი სია დაფაზე აღარ არის — „უბნები → გასაცემი“ ჩანართშია');
  assert.match(html, /№9 · პარკი/);
  assert.match(html, /data-action="focus-mode" data-id="all"/);
  assert.match(html, /ორი კვირა &lt;i&gt;/);
  assert.match(html, /data-action="goto-view" data-id="midweek"/);
  // უბნებზე პასუხისმგებელი რომ არ არის: უბნების მთვლელები და გაცემის ღილაკები არ ჩანს
  const lean = ctx.Views.dashboard({ congName: 'კ', total: 2, activeMembers: 1, terr: false, compact: true, focus: null, blocks: [] });
  assert.doesNotMatch(lean, /quick-assign|class="stats"/);
  assert.match(html, /ლია &lt;b&gt;/);
  assert.match(html, /6 <span>\/ 9<\/span>/);
  assert.match(html, /width:67%/);
  assert.match(html, /2 უბანი 6 თვეზე მეტხანს/);
  // „გასაცემი“: ბოლოს ვინ დააბრუნა
  const row = ctx.Views.territories.row({ id: 't2', number: 7, name: 'ცენტრი', status: 'available', geometry: {}, lastReturnedAt: '2026-05-18', lastMemberName: 'ნინო <i>' }, { available: 'გასაცემი' });
  assert.match(row, /№7 · ცენტრი/);
  assert.match(row, /18\.05\.2026 · ნინო &lt;i&gt;/);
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
