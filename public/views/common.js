'use strict';
/* უბნების მენეჯერი — იერსახე (views): საერთო ნაწილები.
 *
 * წესი: public/views/*.js მხოლოდ HTML-ს აწყობს. ფუნქცია იღებს უბრალო ობიექტს (model) და აბრუნებს სტრიქონს.
 * აქ არ შეიძლება: state, can()/isViewer(), LocalStore, Drive, Sync, api(), $()/document, localStorage, toast.
 * შეიძლება: _t, I18N, APP, ico (icons.js) და ამ ფაილის ფუნქციები. ლოგიკა (მონაცემები, უფლებები,
 * ღილაკებზე რეაგირება) public/app/*.js-შია: ის model-ს ადგენს, Views.*()-ს იძახებს და HTML-ს სვამს.
 * წესს test/views.test.js ამოწმებს. */

const Views = {};

/* ---------- ფორმატირება (ლოგიკაც იყენებს) ---------- */
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' → 'DD.MM.YYYY'. სხვა ფორმატი (მაგ. სხვისი მოწყობილობიდან ჩამოსული დაზიანებული ველი) — '—':
    შედეგი HTML-ში esc-ის გარეშე ისმება, ამიტომ აქ ციფრებისა და წერტილების გარდა არაფერი უნდა გავიდეს. */
function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof iso === 'string' ? iso : '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '—';
}

/** თარიღი და დრო ჩვენებისთვის: დღეს — მხოლოდ დრო, სხვაგვარად — რიცხვიც. */
function fmtWhen(iso, full = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const date = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  if (!full && isToday) return time;
  return `${isToday ? _t('დღეს') : date} ${time}`;
}

/** დასარეკი ნომერი: ველში ორი ნომერი ან მინაწერიც შეიძლება ეწეროს („599…, 577…“, „599… (დედა 2)“) — პირველი აიღება. */
function phoneMain(phone) {
  const raw = String(phone || '').trim();
  const digits = (s) => s.replace(/\D/g, '').length;
  const first = raw.split(/[,;/|]|\((?![+\d])|\s{2,}|[a-zа-яა-ჰ]+/i).map((p) => p.trim()).find((p) => digits(p) >= 9) || raw;
  if (digits(first) <= 15) return first;
  const m = /(?:\+?995[\s-]*)?5(?:[\s-]*\d){8}/.exec(first); // ორი ნომერი გამყოფის გარეშე
  return m ? m[0] : first;
}

function daysLeftText(n) {
  if (n < 0) return _t('{n} დღით გადაცილებული', { n: -n });
  if (n === 0) return _t('ვადა დღეს იწურება');
  return _t('დარჩა {n} დღე', { n });
}

const terrTitle = (t) => `№${t.number}${t.name ? ' · ' + t.name : ''}`;

/** დროის ველი 24-საათიანი ჩანაწერით: type="time" ბრაუზერის ენის მიხედვით AM/PM-ს აჩვენებს. აკრეფილს normTime (app/ui.js) ასწორებს. */
const timeInput = (name, value, required) =>
  `<input name="${name}" type="text" inputmode="numeric" data-time maxlength="5" placeholder="00:00" autocomplete="off" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" title="${_t('24-საათიანი დრო, მაგ. 14:30')}"${required ? ' required' : ''} value="${esc(value || '')}">`;

/* ---------- გვერდის ნაწილები ---------- */
/** გვერდის სათაური ქვესათაურით და (არჩევით) მოქმედებებით მარჯვნივ — ბრენდ-ბუქის page__heading. */
const pageHead = (title, sub, actions = '') =>
  `<div class="page-head"><div><h1 class="page-title">${title}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div>${
    actions ? `<div class="btn-row" style="margin:0;padding:0">${actions}</div>` : ''
  }</div>`;
const panelHead = (title, icon, prefix = '') =>
  `<div class="panel-head"><h2>${prefix ? `<span class="prefix">${prefix}</span>` : ''}${title}</h2>${ico(icon, 'panel-icon')}</div>`;

/** ქვედა ზოლისთვის: · v2.10.0 (ისტორიის ბმული, აწყობის დრო მინიშნებაში) · © 2026 */
function appVersionHtml(app, build) {
  if (!app || !app.version) return '';
  const title = build ? ` title="${esc(_t('აწყობა: {build}', { build }))}"` : '';
  return ` · <a href="${app.changelog}" target="_blank" rel="noopener"${title}>v${app.version}</a> · © ${app.year}`;
}
