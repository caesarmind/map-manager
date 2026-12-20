'use strict';
/* უბნების მენეჯერი — დაფა: მონაცემები (model). იერსახე: views/dashboard.js. */

/** შეხსენების სიის ერთი ჩანაწერი Views.reminderList-ისთვის. */
const reminderItem = (t) => ({ territory: t, send: sendModel(t) });

/* iPhone/iPad-ის ბრაუზერში (არა მთავარი ეკრანიდან) Apple საიტის მონაცემებს კვირის უმოქმედობის შემდეგ შლის —
   ერთხელ ვაჩვენებთ, როგორ დაემატოს მთავარ ეკრანზე (მერე ეს წესი აღარ მოქმედებს). */
const A2HS_KEY = 'ubnebi.a2hs';
function needsA2hs() {
  if (SERVER_MODE || isDemo() || !window.LocalStore) return false;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  if (!ios || standalone) return false;
  try {
    if (localStorage.getItem(A2HS_KEY)) return false;
  } catch (e) {
    return false;
  }
  return !!(LocalStore.meta.drive || LocalStore.meta.dataOf);
}

/** შეხსენებები (ზედა ზოლის ზარი): ვადაგადაცილებული და ვადამოახლოებული უბნები, ყველაზე სასწრაფო — პირველი. */
function remindersModel() {
  const T = state.territories;
  const byDays = (a, b) => a.current.daysLeft - b.current.daysLeft;
  return {
    overdue: T.filter((t) => t.status === 'overdue').sort(byDays).map(reminderItem),
    soon: T.filter((t) => t.status === 'dueSoon').sort(byDays).map(reminderItem),
  };
}

function openReminders() {
  openModal({ title: _t('შეხსენებები'), wide: true, body: '<div id="remindersPanel"></div>', onMount: renderReminders });
}

/** გახსნილი შეხსენებების ფანჯარა ცვლილების შემდეგ (მაგ. „შეხსენებულია“) ახლდება. */
function renderReminders() {
  const el = $('#remindersPanel');
  if (!el) return;
  // მხოლოდ ცვლილებისას ვხატავთ: თორემ ყოველი განახლება ღია „გაგზავნა“ მენიუს ხურავს
  const html = Views.remindersPanel(remindersModel());
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}

function dashboardModel() {
  const T = state.territories;
  const count = (s) => T.filter((t) => t.status === s).length;
  const canT = can('territories');
  const canM = can('members');
  return {
    congName: state.settings.congregationName,
    // „სალამი, ლევან!“ — თუ მფლობელმა ჩემი სახელი მიუთითა
    hello: SERVER_MODE ? null : Ubnebi.domain.firstName(state.settings, (window.Drive && Drive.state.email) || (window.LocalStore && LocalStore.meta.user)),
    a2hs: needsA2hs(),
    // მკაცრი რეჟიმი და ჩემთვის როლი ვერ მოიძებნა — რატომ ვერაფერს ვცვლი
    noRole:
      !SERVER_MODE && !isViewer() && !!state.settings.strictRoles && LocalStore.meta.role !== 'owner' && !LocalStore.capabilities().length
        ? { email: LocalStore.meta.user || '' }
        : null,
    total: T.length,
    activeMembers: state.members.filter((m) => m.active).length,
    counts: { available: count('available'), assigned: T.filter(isAssigned).length, dueSoon: count('dueSoon'), overdue: count('overdue') },
    // ცარიელი კრება — „საიდან დავიწყოთ“ მხოლოდ იმას აჩვენებს, რისი უფლებაც აქვს
    start: !T.length && !isViewer() && (canT || canM) ? { territories: canT, members: canM, settings: can('settings') } : null,
    idle: T.filter((t) => !isAssigned(t))
      .sort((a, b) => (a.lastReturnedAt || '0').localeCompare(b.lastReturnedAt || '0'))
      .slice(0, 10),
  };
}

function renderDashboard() {
  $('#view-dashboard').innerHTML = Views.dashboard(dashboardModel());
}
