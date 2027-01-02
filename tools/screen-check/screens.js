'use strict';

/**
 * შესამოწმებელი ეკრანები.
 *   app: true — მთავარი აპი სადემონსტრაციო კრებით (index.html, „სცადეთ ანგარიშის გარეშე“). `run` გვერდზე
 *     სრულდება (JS გამოსახულება), აპის გლობალური ფუნქციებით: switchView, showTerritory, openSettingsAt…
 *   page: '…' — ცალკე გვერდი; `lang`-ის მიხედვით მისამართი შეიძლება იცვლებოდეს.
 *   wait — რამდენ ხანს ველოდებით გახსნის შემდეგ (ms); ready — JS პირობა, რომელიც უნდა შესრულდეს.
 * ახალი ეკრანის დამატება: ჩაამატეთ ობიექტი ამ სიაში.
 */

// დემო-კრებიდან: თავისუფალი უბანი, გაცემული უბანი და მისი გაცემა, პირველი მაუწყებელი
const FREE = `state.territories.find((t) => !t.current)`;
const TAKEN = `state.territories.find((t) => t.current)`;
const OPEN_ASSIGNMENT = `state.assignments.find((a) => !a.returnedAt)`;
const MEMBER = `state.members[0]`;

module.exports = [
  { id: 'welcome', label: 'მისასალმებელი (შესვლამდე)', welcome: true },

  { id: 'dashboard', label: 'დაფა', app: true, run: `switchView('dashboard')` },
  { id: 'menu', label: 'მენიუ (გახსნილი)', app: true, run: `document.body.classList.add('nav-open')`, wait: 400 },
  { id: 'territories', label: 'უბნები', app: true, run: `switchView('territories')` },
  { id: 'territory', label: 'უბნის ბარათი (დეტალები)', app: true, run: `showTerritory((${TAKEN}).id)` },
  { id: 'territory-edit', label: 'უბნის რედაქტირება', app: true, run: `territoryForm(${TAKEN})` },
  { id: 'assign', label: 'უბნის გაცემა', app: true, run: `assignForm((${FREE}).id)` },
  { id: 'return', label: 'უბნის დაბრუნება', app: true, run: `returnForm((${OPEN_ASSIGNMENT}).id)` },
  { id: 'quick-assign', label: 'სწრაფი გაცემა (ძებნა)', app: true, run: `quickAssignPicker()` },
  { id: 'reminders', label: 'შეხსენებები (ზარი)', app: true, run: `openReminders()` },
  { id: 'members', label: 'მაუწყებლები', app: true, run: `switchView('members')` },
  { id: 'member', label: 'მაუწყებლის ბარათი', app: true, run: `showMember((${MEMBER}).id)` },
  { id: 'member-edit', label: 'მაუწყებლის რედაქტირება', app: true, run: `memberForm(${MEMBER})` },
  { id: 'journal', label: 'ჟურნალი', app: true, run: `switchView('journal')` },
  { id: 'schedules', label: 'ცხრილები', app: true, run: `switchView('schedules')`, wait: 700 },
  { id: 'stand', label: 'სტენდი', app: true, run: `switchView('stand')`, wait: 700 },
  { id: 'reports', label: 'ანგარიშები', app: true, run: `switchView('reports')`, wait: 700 },
  { id: 'cleaning', label: 'დარბაზის დალაგება', app: true, run: `switchView('cleaning')`, wait: 700 },
  { id: 'midweek', label: 'შუა კვირის შეხვედრა', app: true, run: `switchView('midweek')`, wait: 700 },
  { id: 'meetings', label: 'საგუშაგო განრიგი', app: true, run: `switchView('meetings')`, wait: 700 },
  { id: 'finance', label: 'ფინანსები', app: true, run: `switchView('finance')`, wait: 700 },
  { id: 'stats', label: 'სტატისტიკა', app: true, run: `switchView('stats')`, wait: 700 },
  { id: 'map', label: 'უბნების რუკა', app: true, run: `switchView('map')`, wait: 1200 },
  { id: 'cong-manage', label: 'კრების ტერიტორია', app: true, run: `congregationManager()` },
  { id: 'settings', label: 'პარამეტრები', app: true, run: `openSettingsAt('')` },
  { id: 'settings-cong', label: 'პარამეტრები → კრება', app: true, run: `openSettingsAt('cong')` },
  { id: 'settings-access', label: 'პარამეტრები → წევრები და წვდომა', app: true, run: `openSettingsAt('access')` },
  { id: 'settings-drive', label: 'პარამეტრები → Drive და ასლები', app: true, run: `openSettingsAt('drive')` },
  // დემოში Drive გამორთულია, ამიტომ დაკავშირებული კრების პანელი მოგონილი მონაცემებით იხატება
  { id: 'settings-drive-on', label: 'პარამეტრები → Drive (დაკავშირებული კრება)', app: true, run: `(openSettingsAt('drive'), document.querySelector('#drivePanel').innerHTML = Views.settings.drivePanel({ config: driveConfigModel(), backup: { day: '2027-01-02' }, step: 'folder', email: 'konstantine.gelashvili@example.com', owner: true, roleLabel: _t('მფლობელი'), folder: { name: 'უბნები — სამხრეთი', webViewLink: '#' }, base: { rev: 128, updatedAt: '2027-01-01T20:07:00Z', updatedBy: 'konstantine.gelashvili@example.com' }, lastPullAt: '2027-01-01T20:07:00Z', lastPushAt: '2027-01-01T20:07:00Z', dirty: true, pending: 3, filesMissing: true }))` },
  { id: 'reports-account', label: 'ანგარიშები → ანგარიში (მხოლოდ ანგარიშებზე მოწვეული)', app: true, run: `(switchView('reports'), document.querySelector('#view-reports').innerHTML = Views.reports.account({ email: 'konstantine.gelashvili@example.com', signedIn: false, langSelect: I18N.langSelect('repLang') }))` },
  { id: 'settings-me', label: 'პარამეტრები → ამ მოწყობილობაზე', app: true, run: `openSettingsAt('me')` },
  { id: 'settings-help', label: 'პარამეტრები → დახმარება', app: true, run: `openSettingsAt('help')` },

  { id: 'about', label: 'პროგრამის შესახებ', page: () => 'about.html' },
  { id: 'features', label: 'შესაძლებლობები', page: () => 'features.html' },
  { id: 'how', label: 'როგორ მუშაობს', page: () => 'how.html' },
  { id: 'card', label: 'ბარათის დამხაზველი', page: () => 'card.html?new=1', wait: 1200 },
  { id: 'print', label: 'ბარათების ბეჭდვა', page: () => 'print.html', wait: 800 },
  { id: 'view', label: 'გაზიარებული რუკა (view.html)', page: () => 'view.html', share: true, wait: 1500, ready: `document.querySelector('.leaflet-container') || document.querySelector('.view-error, .error')` },
  { id: 'elders', label: 'პრეზენტაცია უხუცესებისთვის', page: () => 'elders/' },
];
