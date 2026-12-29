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
    congName: 'ტესტი <b>', total: 2, activeMembers: 1, terr: true, focus: { mode: 'mine', names: ['მდივანი'] },
    todo: { items: [{ tone: 'late', title: 'უბნები', lead: '1 უბანს <u>', rows: [{ title: '№3 · გელა <b>', meta: '3 დღე' }], more: 2, action: 'goto-terr', id: 'overdue' }], calm: [], busy: false },
    mine: { cards: [{ id: 'midweek', title: 'შუა კვირა', icon: 'calendar', view: 'midweek', more: 'განრიგი', tone: 'warn', pct: 75, lead: 'ორი კვირა <i>', tasks: [], alert: '' }], calm: [{ title: 'სტენდი <b>', lead: 'შევსებულია', view: 'stand', tone: 'ok' }] },
    duties: ['მფლობელი <b>'], stats: true,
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
  assert.match(html, /მფლობელი &lt;b&gt;/);
  assert.match(html, /width:75%/);
  assert.match(html, /კიდევ 1 საქმე რიგზეა[\s\S]*სტენდი &lt;b&gt;/);
  assert.match(html, /data-action="goto-view" data-id="midweek"/);
  // „მოსაგვარებელი“: ეკრანირებული, ბმული იქ მიდის, სადაც საქმე გვარდება, და ყველაფერზე ზემოთაა
  assert.match(html, /todo__row--late" href="#" data-action="goto-terr" data-id="overdue"/);
  assert.match(html, /1 უბანს &lt;u&gt;/);
  assert.match(html, /გელა &lt;b&gt; <i>3 დღე<\/i>/);
  assert.match(html, /და კიდევ 2/);
  assert.ok(html.indexOf('todo__list') < html.indexOf('focus-block') && html.indexOf('todo__list') < html.indexOf('class="stats"'));
  // უბნებზე პასუხისმგებელი რომ არ არის: უბნების მთვლელები და გაცემის ღილაკები არ ჩანს
  const plain = (todo) => ctx.Views.dashboard({ congName: 'კ', total: 2, activeMembers: 1, terr: false, focus: null, mine: null, todo });
  assert.doesNotMatch(plain(null), /quick-assign|class="stats"|class="home-section todo"/);
  // მოსაგვარებელი არ არის: ყველაფერი რიგზეა — ერთი სტრიქონი; სანამ იტვირთება, „არაფერია“ არ წერია
  const ok = { title: 'სტენდი', lead: 'შევსებულია', view: 'stand', tone: 'ok' };
  assert.match(plain({ items: [], calm: [ok], busy: false }), /ყველაფერი რიგზეა · 1 საქმე/);
  assert.match(plain({ items: [], calm: [ok, { ...ok, tone: '' }], busy: false }), /მოსაგვარებელი არაფერია[\s\S]*დანარჩენი 2 საქმე/);
  assert.doesNotMatch(plain({ items: [], calm: [], busy: true }), /არაფერია|რიგზეა/);
  assert.match(html, /ლია &lt;b&gt;/);
  assert.match(html, /6 <span>\/ 9<\/span>/);
  assert.match(html, /width:67%/);
  assert.match(html, /2 უბანი 6 თვეზე მეტხანს/);
  // „გასაცემი“: ბოლოს ვინ დააბრუნა
  // ტელეფონის სია: გვარი და დაგვიანება ეკრანირებული ტექსტით, ღილაკი სტატუსის მიხედვით; ერთადერთი ფილტრი არ ჩანს
  const taken = { id: 't3', number: 3, name: '', status: 'overdue', current: { id: 'a3', memberId: 'm1', memberName: 'გელა <b>', memberPhone: '', assignedAt: '2026-01-01', dueAt: '2026-05-01', daysLeft: -3 } };
  const phone = ctx.Views.territories.list({ items: [taken, { id: 't4', number: 4, name: '', status: 'available', current: null }], total: 2 });
  assert.match(phone, /გელა &lt;b&gt;<small class="c-overdue">3 დღე გადაცდა/);
  assert.match(phone, /data-action="return" data-id="a3"/);
  assert.match(phone, /data-action="assign" data-id="t4"/);
  assert.equal(ctx.Views.territories.chips({ found: null, active: 'all', chips: [{ id: 'all', n: 2 }] }), '');
  assert.doesNotMatch(ctx.Views.territories.panel({ t: taken, notes: [], history: [], canAssign: false, canHistory: false }), /data-action="(return|asg-edit)"/, 'უფლების გარეშე დაბრუნება არ ჩანს');
  // კომპიუტერის ცხრილი და ნიშანი „ხარვეზი აქვს“: ეკრანირებული; ჩაწერა მხოლოდ უფლებით
  const bad = { id: 't2', number: 7, name: 'ცენტრი', status: 'available', geometry: {}, current: null, lastReturnedAt: '2026-05-18', lastMemberName: 'ნინო <i>', issue: { text: 'აკლია "3" <b>', at: '2026-05-20' } };
  const table = ctx.Views.territories.list({ items: [bad], total: 1, table: { kind: 'free', sort: { k: 'back', d: 1 } } });
  assert.match(table, /18\.05\.2026<\/td><td class="tw-x">ნინო &lt;i&gt;/);
  assert.match(table, /class="tp-tag" title="აკლია &quot;3&quot; &lt;b&gt;">ხარვეზი აქვს/);
  assert.match(table, /aria-sort="ascending"><button data-action="terr-sort" data-id="back"/);
  assert.match(ctx.Views.territories.list({ items: [taken, bad], total: 2, table: { kind: 'found', sort: { k: 'num', d: -1 } } }), /გელა &lt;b&gt;/);
  assert.match(ctx.Views.territories.issueBox(bad, false), /აკლია &quot;3&quot; &lt;b&gt;/);
  assert.doesNotMatch(ctx.Views.territories.issueBox(bad, false), /data-action/);
  assert.match(ctx.Views.territories.issueBox(bad, true), /data-action="terr-issue-done"/);
  assert.equal(ctx.Views.territories.issueBox(taken, false), '');
  assert.match(ctx.Views.territories.issueBox(taken, true), /data-action="terr-issue"/);
  // ბარათის ნიშნები: დაკარგულზე ბოლო მფლობელი და ორი გზა, დასაბეჭდზე „დაიბეჭდა“; უფლების გარეშე ღილაკები არ ჩანს
  const lostCard = ctx.Views.territories.cardBox({ ...bad, cardLostAt: '2026-05-21' }, true);
  assert.match(lostCard, /ბოლოს ჰქონდა: ნინო &lt;i&gt;/);
  assert.match(lostCard, /data-action="terr-card-lost"[\s\S]*data-action="terr-card-print"/);
  assert.doesNotMatch(ctx.Views.territories.cardBox({ ...taken, cardLostAt: '2026-05-21' }, false), /data-action|ბოლოს ჰქონდა/);
  // გაცემის ბლოკი: დასაბეჭდზეც და დაკარგულზეც ღილაკი ჩაკეტილია; „მოიძებნა“ მხოლოდ დაკარგულზეა
  const asg = (m) => ctx.Views.assignments.assignForm({ today: '2026-05-21', dueAt: '2026-09-21', months: 4, people: '', ...m });
  assert.match(asg({ cardLost: true }), /id="asgLock"[\s\S]*value="found"[\s\S]*value="printed"[\s\S]*type="submit" class="btn primary" disabled/);
  assert.match(asg({ cardPrint: true }), /id="asgLock"[\s\S]*type="submit" class="btn primary" disabled/);
  assert.doesNotMatch(asg({ cardPrint: true }), /value="found"/);
  assert.doesNotMatch(asg({}), /asgLock|disabled/);
  const toPrint = ctx.Views.territories.cardBox({ ...bad, cardPrintAt: '2026-05-21' }, true);
  assert.match(toPrint, /ბარათი დასაბეჭდია \(21\.05\.2026-დან\)/);
  assert.doesNotMatch(toPrint, /terr-card-lost/);
  assert.equal(ctx.Views.territories.cardBox(bad, true), '');
  assert.match(ctx.Views.territories.issueDoneForm(bad), /აკლია &quot;3&quot; &lt;b&gt;[\s\S]*name="print" checked/);
  assert.match(ctx.Views.territories.form(null), /value="print" selected/);
  assert.match(ctx.Views.territories.form(bad), /value="" selected/);
  assert.match(ctx.Views.territories.form({ ...bad, cardLostAt: '2026-05-21' }), /value="lost" selected/);
  assert.match(ctx.Views.territories.chips({ found: null, active: 'print', chips: [{ id: 'all', n: 2 }, { id: 'print', n: 1 }] }), /data-id="print" aria-pressed="true">დასაბეჭდია/);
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

test('ico(): წარწერა ტექსტია — მაუწყებლის სახელი ანგარიშების ცხრილში HTML-ად არ იწერება', () => {
  const ctx = { _t: (s) => s, I18N: {}, APP: {}, document: { getElementById: () => ({}), body: {} } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(DIR, '..', 'icons.js'), 'utf8'), ctx);
  const bad = '"><img src=x onerror=alert(1)>';
  const label = ctx.ico('more', '', `${bad}: მოქმედებები`);
  assert.doesNotMatch(label, /<img/);
  assert.match(label, /&lt;img src=x onerror=alert\(1\)&gt;: მოქმედებები/);
  assert.match(ctx.ico('more', '', 'A & B'), /A &amp; B/);
  vm.runInContext(['common.js', 'reports.js'].map((f) => fs.readFileSync(path.join(DIR, f), 'utf8')).join('\n;\n') + '\n;this.Views = Views;', ctx);
  const row = { id: 'm1', name: bad, done: '', studies: 0, note: bad, pioneer: false };
  for (const canEdit of [true, false]) {
    const html = ctx.Views.reports.table({ id: 'g1', canEdit, rows: [row] }, { month: '2026-12' });
    assert.doesNotMatch(html, /<img/, `canEdit=${canEdit}`);
  }
});
