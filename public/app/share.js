'use strict';
/* დროებითი ბმული სანახავად (სარაიონო და სხვ.): შექმნა, სია, გაუქმება.
   დაშიფვრა — share-core.js; საცავი — Drive (Drive.shareUpload) ან საიტი (/api/share); იერსახე — Views.settings.sharePanel.
   ბმულების სია ამ მოწყობილობაზე ინახება (localStorage) — გასაღებები სხვაგან არსად იწერება. */

const SHARES_KEY = 'ubnebi.shares';
const SHARE_STORE_KEY = 'ubnebi.shareStore';
let shareCreated = '';
let shareCleanupDone = false;

function sharesLoad() {
  try {
    const list = JSON.parse(localStorage.getItem(SHARES_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}
const sharesSave = (list) => localStorage.setItem(SHARES_KEY, JSON.stringify(list));
const shareUrl = (l) => new URL(`view.html#${UbnebiShare.makeHash(l)}`, location.href).href;
/** ბმულის შექმნა: კრებასთან დაკავშირებულ მოწყობილობაზე — მხოლოდ მფლობელს (მისი ბმულები მას უჩანს და შეუძლია გააუქმოს). */
const shareAllowed = () => !!(window.LocalStore && LocalStore.can('owner'));
const shareDriveOk = () => !isDemo() && !!(window.Drive && Drive.available() && Drive.signedIn());

/** ვადაგასული ფაილები მფლობელის Drive-იდან — ერთხელ სესიაში (Drive „ყველას“ წვდომაზე ვადას თვითონ არ უშვებს). */
function shareCleanupOnce() {
  if (shareCleanupDone || !shareDriveOk()) return;
  shareCleanupDone = true;
  Drive.shareCleanup().catch(() => {
    shareCleanupDone = false;
  });
}

async function shareCreate(days, store) {
  if (!shareAllowed()) throw new Error(_t('დროებით ბმულს კრების მფლობელი ქმნის'));
  const expiresAt = UbnebiShare.expiryFor(days);
  const payload = UbnebiShare.buildPayload(await LocalStore.copyData(), { expiresAt });
  const { bytes, key } = await UbnebiShare.encrypt(payload);
  const link = { store, key, expiresAt, createdAt: new Date().toISOString() };
  if (store === 'd') {
    link.id = await Drive.shareUpload(bytes, expiresAt);
  } else {
    link.ownerKey = UbnebiShare.b64url(crypto.getRandomValues(new Uint8Array(24)));
    const res = await fetch('api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: UbnebiShare.b64url(bytes), expiresAt, ownerKey: link.ownerKey }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
    link.id = j.id;
  }
  sharesSave([...sharesLoad(), link]);
  return shareUrl(link);
}

async function shareRevoke(link) {
  if (link.store === 'd') await Drive.shareDelete(link.id);
  else {
    const res = await fetch(`api/share?id=${encodeURIComponent(link.id)}`, { method: 'DELETE', headers: { 'X-Owner-Key': link.ownerKey || '' } });
    if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
  }
  sharesSave(sharesLoad().filter((l) => !(l.store === link.store && l.id === link.id)));
}

function renderSharePanel() {
  const box = $('#sharePanel');
  if (!box) return;
  box.hidden = !shareAllowed();
  if (box.hidden) return;
  const list = sharesLoad().filter((l) => !UbnebiShare.expired(l.expiresAt));
  sharesSave(list);
  const driveOk = shareDriveOk();
  let store = localStorage.getItem(SHARE_STORE_KEY) || (driveOk ? 'd' : 'w');
  if (store === 'd' && !driveOk) store = 'w';
  box.innerHTML = Views.settings.sharePanel({
    driveOk,
    store,
    days: 7,
    created: shareCreated,
    links: list.map((l, n) => ({ n, url: shareUrl(l), store: l.store, expiresAt: l.expiresAt })),
  });

  $('#shareForm', box).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = $('#shareCreate', box);
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      localStorage.setItem(SHARE_STORE_KEY, f.store.value);
      shareCreated = await shareCreate(Number(f.days.value), f.store.value);
      renderSharePanel();
      toast(_t('ბმული შეიქმნა'));
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
    }
  });
  // box (#sharePanel) ყოველ გადახატვაზე იგივე ელემენტია — ჩანაცვლება და არა დამატება, რომ მსმენელები არ დაგროვდეს
  box.onclick = async (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      try {
        await navigator.clipboard.writeText(copy.dataset.copy);
        toast(_t('დაკოპირდა'));
      } catch (err) {
        toast(_t('კოპირება ვერ მოხერხდა — მონიშნეთ და დააკოპირეთ ხელით'), 'error');
      }
      return;
    }
    const rv = e.target.closest('[data-share-revoke]');
    if (rv) {
      const link = list[Number(rv.dataset.shareRevoke)];
      if (!link) return;
      const ok = await confirmDialog(_t('ბმული გაუქმდება და ის, ვისაც გაუგზავნეთ, ვეღარ გახსნის. გავაგრძელოთ?'), { okLabel: _t('გაუქმება'), danger: true });
      if (!ok) return;
      try {
        await shareRevoke(link);
        if (shareCreated === shareUrl(link)) shareCreated = '';
        renderSharePanel();
        toast(_t('ბმული გაუქმდა'));
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  };
  shareCleanupOnce();
}

/** „ამ მოწყობილობიდან წაშლა“: მოქმედი ბმულები უქმდება (რამდენიც მოესწრება) და სია გასაღებებით იშლება. */
async function shareForgetAll() {
  const list = sharesLoad().filter((l) => !UbnebiShare.expired(l.expiresAt));
  const all = Promise.all(list.map((l) => shareRevoke(l).catch(() => {})));
  await Promise.race([all, new Promise((r) => setTimeout(r, 5000))]);
  localStorage.removeItem(SHARES_KEY);
  localStorage.removeItem(SHARE_STORE_KEY);
  shareCreated = '';
}

if (window.Drive) Drive.onChange(() => shareCleanupOnce());
