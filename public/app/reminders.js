'use strict';
/* უბნების მენეჯერი — შეხსენების ტექსტი და გაგზავნა (WhatsApp, Viber, SMS). */

/* ---------------- reminders text ---------------- */
function reminderText(t) {
  const c = t.current;
  if (!c) return '';
  const tpl = t.status === 'overdue' ? state.settings.reminderOverdue : state.settings.reminderSoon;
  const vars = {
    name: c.memberName,
    number: t.number,
    territory: t.name || '',
    assignedAt: fmtDate(c.assignedAt),
    dueAt: fmtDate(c.dueAt),
    days: Math.abs(c.daysLeft),
  };
  return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

/* ---------- შეხსენების გაგზავნა: SMS / WhatsApp / Viber ----------
   ნომერი საერთაშორისო ფორმატში: „+“ ან „00“ — როგორც არის; 9 ციფრი (5XX…) — საქართველო, +995. */
const DEFAULT_COUNTRY_CODE = '995';
function phoneIntl(phone) {
  const raw = String(phone || '').trim();
  const d = raw.replace(/\D/g, '');
  if (!d) return '';
  if (raw.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  if (d.length === 9) return DEFAULT_COUNTRY_CODE + d;
  if (d.length === 10 && d.startsWith('0')) return DEFAULT_COUNTRY_CODE + d.slice(1);
  return d;
}

/** Views.sendMenu-ის model: ნომერი, შეხსენების ტექსტი და მოწყობილობა (iOS-ზე SMS-ის ბმული სხვაგვარია). */
function sendModel(t) {
  const c = t.current;
  if (!c || !c.memberPhone) return null;
  return {
    territoryId: t.id,
    memberName: c.memberName,
    memberPhone: c.memberPhone,
    text: reminderText(t),
    intl: phoneIntl(c.memberPhone),
    ios: /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent),
  };
}

/** „გაგზავნა“ ღილაკი უბნისთვის (ცარიელია, თუ წევრს ნომერი არ აქვს). */
const sendMenu = (t, cls = 'sm') => Views.sendMenu(sendModel(t), cls);

/** Viber-ს ბმულით ტექსტის ჩასმა ყველა ვერსიაში არ შეუძლია — ჯერ ვაკოპირებთ, მერე ვხსნით ჩატს ამ ნომრით. */
async function sendViber(territoryId) {
  const t = byId(state.territories, territoryId);
  if (!t || !t.current) return;
  const text = reminderText(t);
  try {
    await navigator.clipboard.writeText(text);
    toast(_t('ტექსტი დაკოპირდა — თუ Viber-ში თვითონ არ ჩაჯდა, ჩასვით'));
  } catch (e) {
    /* კოპირება ვერ მოხერხდა — draft-ით მაინც ვცდით */
  }
  location.href = `viber://chat?number=%2B${phoneIntl(t.current.memberPhone)}&draft=${encodeURIComponent(text)}`;
}

async function copyReminder(territoryId) {
  const t = byId(state.territories, territoryId);
  if (!t || !t.current) return;
  const text = reminderText(t);
  try {
    await navigator.clipboard.writeText(text);
    toast(_t('შეხსენების ტექსტი დაკოპირდა'));
  } catch (e) {
    window.prompt(_t('დააკოპირეთ ტექსტი:'), text);
  }
}
