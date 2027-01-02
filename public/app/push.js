'use strict';
/* უბნების მენეჯერი — პუშ-შეტყობინებები (სერვერი: api/push.js, ჩვენება: sw.js).

   settings.push — კრების შემთხვევითი კოდი: პირველად მფლობელი ქმნის, სტენდისა და ანგარიშების პასუხისმგებლებს კი საერთო
   ცხრილებიდან (src/board.js) მისდით. წვდომის მოხსნისას იცვლება, რომ ყოფილ წევრს შეტყობინებები აღარ მოუვიდეს.

   გაგზავნა: დამტკიცებისას შეტყობინება რიგში დგება და მიდის მხოლოდ მაშინ, როცა ცვლილება Drive-ზე უკვე ატვირთულია —
   თორემ ადამიანი გახსნიდა და ძველს ნახავდა. */
const PUSH_KEY = 'ubnebi.push'; // { on, skip: [თემა], channel, endpoint, sig, at } — ეს მოწყობილობა
const PUSH_QUEUE = 'ubnebi.push.queue'; // [{ kind, store, gid, at }]
const PUSH_RENEW = 7 * 86400000;
const PUSH_STALE = 2 * 86400000;

const pushRead = (k, empty) => {
  try {
    return JSON.parse(localStorage.getItem(k)) || empty;
  } catch (e) {
    return empty;
  }
};
const pushWrite = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) {
    /* */
  }
};
const pushMe = () => pushRead(PUSH_KEY, {});
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const pushChannel = () => (SERVER_MODE || isDemo() || !state ? '' : (schedSolo() ? schedBoard().push : state.settings.push) || '');
const pushOwner = () => !schedSolo() && !!hasDrive() && !!Drive.state.folder && Drive.state.folder.role === 'owner';
/** ანგარიშებზე მხოლოდ მას მისდის, ვინც ყველა ჯგუფს ხედავს (მდივანი, მფლობელი). */
const pushTopics = () => ['schedules', ...(reportsOn() && !repOwnOnly(false) ? ['reports'] : []), ...(pushPaperOn() ? ['paper'] : [])];
/** ჟურნალში გადატანა მას ახსენდება, ვინც უბნებს გასცემს, თუ კრება ქაღალდის ჟურნალს იყენებს (გადატანა ერთხელ მაინც მოინიშნა). */
const pushPaperOn = () => !schedSolo() && !isViewer() && can('assign') && !!state.settings.paperMarkAt;
const pushIsOn = () => !!pushMe().on && pushSupported() && Notification.permission === 'granted';

function pushState() {
  if (!pushSupported()) return pushIos() ? 'ios' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (!pushChannel()) {
    if (!schedSolo() && !(hasDrive() && Drive.state.folder)) return 'offline';
    if (!pushOwner()) return 'owner';
  }
  return pushIsOn() ? 'on' : 'off';
}
function pushBody() {
  const skip = pushMe().skip || [];
  return Views.push.body({ state: pushState(), first: !pushChannel(), topics: pushTopics().map((id) => ({ id, on: !skip.includes(id) })) });
}
function pushRepaint() {
  const now = pushState();
  $$('.push-body').forEach((el) => {
    el.innerHTML = pushBody();
    el.dataset.pushState = now;
  });
  const st = $('#notifStatus');
  if (st && 'Notification' in window) st.textContent = Views.settings.notifLabel(Notification.permission);
  if (view === 'dashboard') pushHint();
}
/** დაფის თავში: შეთავაზება, სანამ ჩართავს ან უარს იტყვის. მერე ყველა პარამეტრებიდან ცვლის. */
function pushHint() {
  const root = $('#view-dashboard');
  const old = $('#pushHint', root);
  const st = SERVER_MODE || isDemo() ? '' : pushState();
  // iPhone-ის მთავარ ეკრანზე დამატებას ზედა ბანერი უკვე სთხოვს — მეორე მის დახურვამდე იცდის
  const want = !pushMe().later && (st === 'off' || (st === 'ios' && !!pushChannel() && !$('.a2hs', root)));
  const body = $('.dash', root);
  // უკვე სწორად ხატია: თავიდან არ იხატება, რომ ღილაკზე დაჭერას ხელი არ შეეშალოს
  if (old && want && body && old.nextElementSibling === body) return;
  if (old) old.remove();
  if (want && body) body.insertAdjacentHTML('beforebegin', Views.push.hint());
}

async function pushCall(body) {
  const r = await fetch('api/push', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || _t('შეტყობინებების სერვისი ამ საიტზე ჩართული არ არის')), { status: r.status });
  return j;
}
const pushSig = (channel, endpoint) => JSON.stringify([channel, endpoint, pushTopics().filter((t) => !(pushMe().skip || []).includes(t)), I18N.lang]);

async function pushSubscribe() {
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error(_t('პროგრამა ჯერ ბოლომდე არ ჩატვირთულა. თავიდან გახსენით და სცადეთ.'));
  await navigator.serviceWorker.ready;
  const { key } = await pushCall();
  const want = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  let sub = await reg.pushManager.getSubscription();
  const have = sub && sub.options && sub.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey);
  if (sub && have && String(have) !== String(want)) {
    await sub.unsubscribe();
    sub = null;
  }
  return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
}
/** მოწყობილობის ჩაწერა სერვერზე; კრების კოდი თუ შეიცვალა, ძველიდან ამოიწერება. */
async function pushRegister() {
  const channel = pushChannel();
  const sub = await pushSubscribe();
  const was = pushMe();
  const topics = pushTopics().filter((t) => !(was.skip || []).includes(t));
  await pushCall({ do: 'on', channel, sub: sub.toJSON(), topics, lang: I18N.lang });
  if (was.channel && (was.channel !== channel || was.endpoint !== sub.endpoint)) await pushCall({ do: 'off', channel: was.channel, endpoint: was.endpoint }).catch(() => {});
  pushWrite(PUSH_KEY, { ...pushMe(), on: true, channel, endpoint: sub.endpoint, sig: pushSig(channel, sub.endpoint), at: Date.now() });
}

const pushNewCode = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function pushNewChannel() {
  await api('PUT', '/api/settings', { push: pushNewCode() });
  await refresh();
  scheduleAutoPush(500);
}
/** წვდომა მოეხსნა: კოდი იცვლება, დანარჩენი მოწყობილობები ახალზე თავისით გადადის. */
async function pushRotate() {
  if (pushChannel() && pushOwner()) await pushNewChannel().catch(() => {});
}

let pushWorking = false;
async function pushOn() {
  if (pushWorking) return;
  pushWorking = true;
  try {
    // iPhone ნებართვას მხოლოდ დაჭერისთანავე კითხულობს — სანამ სხვა რამეს დაველოდებით
    const p = await Notification.requestPermission();
    if (p !== 'granted') return;
    if (!pushChannel()) {
      await pushCall(); // სერვისი ამ საიტზე თუ არ არის, კოდი ტყუილად არ იქმნება
      await pushNewChannel();
    }
    await pushRegister();
    toast(_t('შეტყობინებები ჩართულია'));
  } catch (e) {
    toast(_t('შეტყობინებები ვერ ჩაირთო: {error}', { error: e.message }), 'error');
  } finally {
    pushWorking = false;
    pushRepaint();
  }
}
/** ამოწერა: სერვერიდანაც და ბრაუზერიდანაც. */
async function pushOff() {
  const was = pushMe();
  pushWrite(PUSH_KEY, { skip: was.skip, later: true });
  if (was.channel) await pushCall({ do: 'off', channel: was.channel, endpoint: was.endpoint }).catch(() => {});
  try {
    const reg = pushSupported() && (await navigator.serviceWorker.getRegistration());
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) await sub.unsubscribe();
  } catch (e) {
    /* სერვერზე უკვე აღარ წერია */
  }
}

document.addEventListener('change', async (e) => {
  const t = e.target.dataset && e.target.dataset.pushTopic;
  if (!t) return;
  const skip = new Set(pushMe().skip || []);
  if (e.target.checked) skip.delete(t);
  else skip.add(t);
  pushWrite(PUSH_KEY, { ...pushMe(), skip: [...skip] });
  if (!pushIsOn()) return;
  if (pushTopics().every((x) => skip.has(x))) {
    await pushOff();
    pushWrite(PUSH_KEY, { ...pushMe(), skip: [] });
    pushRepaint();
  } else pushTick();
});

/* ---------------- რიგი ---------------- */
/** store: 'main' | 'stand' | 'reports' — რომელი ფაილის ატვირთვას ელოდება */
function pushNotify(kind, store, gid) {
  if (!pushChannel()) return;
  pushDrop(kind, gid);
  pushWrite(PUSH_QUEUE, [...pushRead(PUSH_QUEUE, []), { kind, store, gid: gid || '', at: Date.now() }]);
  pushTick();
}
/** უბანი გაიცა ან დაბრუნდა: ქაღალდის ჟურნალში გადასატანია. სერვერი კვირაში ერთს აგზავნის. */
function pushPaper() {
  if (!SERVER_MODE && paperCount()) pushNotify('paper', 'main');
}
/** დამტკიცება გაუქმდა, სანამ გაიგზავნებოდა */
function pushDrop(kind, gid) {
  pushWrite(PUSH_QUEUE, pushRead(PUSH_QUEUE, []).filter((x) => !(x.kind === kind && x.gid === (gid || ''))));
}
function pushUploaded(x) {
  if (x.store === 'stand') return !StandStore.info.dirty;
  if (x.store === 'reports') return !ReportsStore.info.dirtyGroups.includes(x.gid);
  return !!hasSync() && !LocalStore.meta.dirty;
}
async function pushFlush() {
  for (const x of pushRead(PUSH_QUEUE, [])) {
    // ჩანაწერი წაიშალა ან გადატანილად მოინიშნა, სანამ გამოქვეყნდებოდა
    const moot = x.kind === 'paper' && !paperCount();
    if (moot || Date.now() - x.at > PUSH_STALE) pushDrop(x.kind, x.gid);
    else if (pushUploaded(x) && pushChannel()) {
      try {
        await pushCall({ do: 'send', channel: pushChannel(), kind: x.kind, from: pushMe().endpoint || '' });
      } catch (e) {
        if (!(e.status >= 400 && e.status < 500 && e.status !== 429)) return; // ქსელი ან სერვერი — შემდეგ ჯერზე
      }
      // გაგზავნისას თავიდან დამტკიცებული რიგში რჩება
      pushWrite(PUSH_QUEUE, pushRead(PUSH_QUEUE, []).filter((y) => !(y.kind === x.kind && y.gid === x.gid && y.at === x.at)));
    }
  }
}
/** ჩაწერა ახლდება, თუ კოდი, უფლებები ან ენა შეიცვალა, და კვირაში ერთხელ. */
async function pushKeep() {
  const me = pushMe();
  if (!me.on || pushWorking) return;
  if (!pushSupported() || Notification.permission !== 'granted') return pushOff();
  const channel = pushChannel();
  if (!channel || (me.sig === pushSig(channel, me.endpoint) && Date.now() - me.at < PUSH_RENEW)) return;
  await pushRegister();
}
let pushTimer = null;
let pushTicking = false;
function pushTick() {
  if (SERVER_MODE || isDemo()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    if (pushTicking) return pushTick();
    if (!state || navigator.onLine === false) return;
    pushTicking = true;
    try {
      await pushKeep();
    } catch (e) {
      if (window.Diag) Diag.log('push', e.message);
    }
    await pushFlush().catch(() => {});
    pushTicking = false;
  }, 800);
}
if (!SERVER_MODE) {
  // კრების კოდი სხვა მოწყობილობიდან მოვიდა (ან გაქრა): ღია პარამეტრები და დაფის შეთავაზება მაშინვე იცვლება.
  // ედრება იმას, რაც ეკრანზე ხატია, და არა ბოლოს ნანახ მდგომარეობას: გვერდი შეიძლება ფაილის ჩამოსვლამდე დაიხატა
  const pushWatch = () => {
    pushTick();
    try {
      if (!state) return;
      const now = pushState();
      if ($$('.push-body').some((el) => el.dataset.pushState !== now)) pushRepaint();
      else if (view === 'dashboard') pushHint();
    } catch (e) {
      /* პროგრამა ჯერ იტვირთება */
    }
  };
  for (const s of [window.Sync, window.StandStore, window.ReportsStore]) if (s) s.onChange(pushWatch);
  window.addEventListener('online', pushTick);
  // შეტყობინებას დააჭირა, პროგრამა კი უკვე ღიაა
  if ('serviceWorker' in navigator)
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.push && !userIsBusy()) pushActions['push-open'](e.data.push);
    });
}

const pushActions = {
  'push-on': () => pushOn(),
  'push-off': async () => {
    await pushOff();
    toast(_t('შეტყობინებები ამ მოწყობილობაზე გამოირთო'));
    pushRepaint();
  },
  'push-later': () => {
    pushWrite(PUSH_KEY, { ...pushMe(), later: true });
    pushHint();
    toast(_t('ჩართვა მერეც შეგიძლიათ პარამეტრებში'), 'info');
  },
  'push-setup': () => openModal({ title: _t('შეტყობინებები'), body: `<div class="push-body">${pushBody()}</div>` }),
  'push-open': (kind) => {
    if (kind === 'paper') {
      paperOpenJournal();
      return autoPull();
    }
    const to = kind === 'reports' ? 'reports' : 'schedules';
    if (to === 'schedules' && SCHED[kind]) Object.assign(schedView, { kind, key: '' });
    if (view === to) render();
    else switchView(to);
    autoPull();
  },
};
