'use strict';
/* უბნების მენეჯერი — დაფა: მონაცემები (model). იერსახე: views/dashboard.js. */

/** შეხსენების სიის ერთი ჩანაწერი Views.reminderList-ისთვის. */
const reminderItem = (t) => ({ territory: t, send: sendModel(t) });

function dashboardModel() {
  const T = state.territories;
  const count = (s) => T.filter((t) => t.status === s).length;
  const byDays = (a, b) => a.current.daysLeft - b.current.daysLeft;
  const canT = can('territories');
  const canM = can('members');
  return {
    congName: state.settings.congregationName,
    total: T.length,
    activeMembers: state.members.filter((m) => m.active).length,
    counts: { available: count('available'), assigned: T.filter(isAssigned).length, dueSoon: count('dueSoon'), overdue: count('overdue') },
    // ცარიელი კრება — „საიდან დავიწყოთ“ მხოლოდ იმას აჩვენებს, რისი უფლებაც აქვს
    start: !T.length && !isViewer() && (canT || canM) ? { territories: canT, members: canM, settings: can('settings') } : null,
    overdue: T.filter((t) => t.status === 'overdue').sort(byDays).map(reminderItem),
    soon: T.filter((t) => t.status === 'dueSoon').sort(byDays).map(reminderItem),
    idle: T.filter((t) => !isAssigned(t))
      .sort((a, b) => (a.lastReturnedAt || '0').localeCompare(b.lastReturnedAt || '0'))
      .slice(0, 10),
  };
}

function renderDashboard() {
  $('#view-dashboard').innerHTML = Views.dashboard(dashboardModel());
}
