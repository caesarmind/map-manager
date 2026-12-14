const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8');

/** i18n.js ბრაუზერის მსგავს გარემოში: ენა localStorage-იდან ან navigator-იდან. */
function load({ stored, nav = ['ka-GE'], search = '' } = {}) {
  const store = new Map(stored ? [['ubnebi.lang', stored]] : []);
  const ctx = {
    window: {},
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    navigator: { languages: nav, language: nav[0] },
    location: { search, href: 'http://x/' + search },
    URLSearchParams,
    Intl,
  };
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return ctx;
}

test('ნაგულისხმევი ქართულია, რუსული ბრაუზერი → რუსული', () => {
  assert.equal(load().I18N.lang, 'ka');
  assert.equal(load({ nav: ['en-US'] }).I18N.lang, 'ka');
  assert.equal(load({ nav: ['ru-RU', 'en'] }).I18N.lang, 'ru');
  assert.equal(load({ stored: 'en', nav: ['ru-RU'] }).I18N.lang, 'en');
  assert.equal(load({ search: '?lang=ru' }).I18N.lang, 'ru');
});

test('თარგმანი, ცვლადები და ქართულზე დაბრუნება', () => {
  const { I18N, _t } = load({ stored: 'ru' });
  I18N.add({ 'შენახვა': { ru: 'Сохранить', en: 'Save' }, 'გამარჯობა, {name}': { ru: 'Привет, {name}' } });
  assert.equal(_t('შენახვა'), 'Сохранить');
  assert.equal(_t('გამარჯობა, {name}', { name: 'გელა' }), 'Привет, გელა');
  assert.equal(_t('უცნობი {x}', { x: 1 }), 'უცნობი 1');
});

test('მრავლობითი ფორმები', () => {
  const ru = load({ stored: 'ru' });
  const en = load({ stored: 'en' });
  const e = { '{n} უბანი': { ru: { one: '{n} участок', few: '{n} участка', many: '{n} участков' }, en: { one: '{n} territory', other: '{n} territories' } } };
  ru.I18N.add(e);
  en.I18N.add(e);
  assert.deepEqual([1, 3, 5, 21].map((n) => ru._t('{n} უბანი', { n })), ['1 участок', '3 участка', '5 участков', '21 участок']);
  assert.deepEqual([1, 2].map((n) => en._t('{n} უბანი', { n })), ['1 territory', '2 territories']);
  const ka = load();
  ka.I18N.add(e);
  assert.equal(ka._t('{n} უბანი', { n: 5 }), '5 უბანი');
});
