'use strict';
/* უბნების მენეჯერი — ახალი წვდომა ბმულის გარეშე: ზოლი „ახალი წვდომა: … — გახსნა“ ეკრანის თავში.
   მფლობელის მხარე: ვის რა უკვე აქვს და შეთავაზების ჩაწერა (src/offers.js). Google-ის ფანჯარაში ერთი მონიშვნა მაინც საჭიროა:
   drive.file უფლებით პროგრამა ახალ ფაილს მანამ ვერ ხედავს. */

/* ---------------- მფლობელი ---------------- */
/** მოწვევამდე: რომელი ცალკე ფაილი აქვს ამ ადამიანს უკვე → { stand, reports }. ვერ გაიგო — ბმული მაინც რჩება. */
async function offerCarriers(email) {
  const canon = Ubnebi.domain.canonEmail;
  const has = async (ready, id, people) => {
    try {
      return !!(id && ready) && (await people(id)).some((p) => canon(p.emailAddress || '') === canon(email));
    } catch (e) {
      return false;
    }
  };
  const [stand, reports] = await Promise.all([has(window.StandStore, StandStore.info.fileId, Drive.stand.people), has(window.ReportsStore, ReportsStore.info.fileId, Drive.reports.people)]);
  return { stand, reports };
}
/** change(offers) → ახალი სია, იმ ფაილ(ებ)ში, რომლებიც მითითებულია; need(offers) — საჭიროა თუ არა ჩაწერა. აბრუნებს, ჩაიწერა თუ არა.
 *  სია მთლიანად იცვლება, ამიტომ ჯერ Drive-იდან ახლდება: მეორე მოწყობილობაზე ამასობაში დამატებული შეთავაზება არ იკარგება. */
async function offerWrite(where, change, need = () => true) {
  try {
    if (where.stand) {
      await StandStore.sync();
      if (need(StandStore.doc.offers)) {
        await StandStore.mutate((doc) => void (doc.offers = change(doc.offers)));
        await StandStore.sync();
      }
    }
    if (where.reports) {
      await ReportsStore.sync();
      if (need(ReportsStore.index.doc.offers)) {
        await ReportsStore.setOffers(change);
        await ReportsStore.sync();
      }
    }
    return !!(where.stand || where.reports);
  } catch (e) {
    return false; // შემდეგ სინქრონიზაციაზე აიტვირთება; მანამდე ბმული მუშაობს
  }
}
/** offer = { to, kind, ids, only, label }. იგივე ფაილში თავის თავზე არ იწერება (სტენდის მფლობელს სტენდი უკვე აქვს). */
const offerSend = (carriers, offer) =>
  offer.to
    ? offerWrite({ stand: carriers.stand && offer.kind !== 'stand', reports: carriers.reports }, (o) => Ubnebi.offers.put(o, { ...offer, name: state.settings.congregationName || '' }, new Date().toISOString()))
    : Promise.resolve(false);
/** წვდომა მოიხსნა — დარჩენილი შეთავაზებაც იშლება. */
const offerDrop = (pid) => {
  const has = (o) => !!o && o.list.some((x) => x.to === pid);
  return offerWrite({ stand: !!StandStore.info.fileId, reports: !!ReportsStore.info.fileId }, (o) => Ubnebi.offers.drop(o, pid, new Date().toISOString()), has);
};

/* ---------------- მოწვეული ---------------- */
const OFFER_ME = 'ubnebi.driveMe'; // { email, id }: ჩემი Drive permission id
const OFFER_DONE = 'ubnebi.offersDone'; // უკვე გახსნილი: მოწყობილობიდან მერე მოხსნილი თავიდან რომ არ შემოგვთავაზოს
const OFFER_ROLE = 'ubnebi.myRole'; // { of, id }: ბოლოს ნანახი როლი
const offerView = { asking: false, later: new Set() };
const offerRead = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) || d;
  } catch (e) {
    return d;
  }
};
const offerKeep = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) {
    /* შემდეგ გახსნაზე თავიდან იკითხება */
  }
};
const offerKey = (o) => `${o.kind}|${o.ids[0]}|${o.at}`;

function offerOpened(o) {
  if (o.kind === 'stand') return standMode() && LocalStore.meta.stand.fileId === o.ids[0];
  if (o.kind === 'folder') return !!Drive.state.folder;
  const cur = reportsMode() && LocalStore.meta.reports;
  if (!cur || cur.fileId !== o.ids[0]) return false;
  return !cur.only || (o.only && o.ids.slice(1).every((id) => cur.only.includes(id)));
}
/** ფაილებიდან ჩემთვის განკუთვნილი და ჯერ გაუხსნელი. */
function offersForMe() {
  const lists = [standMode() && StandStore.doc.offers, reportsMode() && ReportsStore.index.doc.offers].filter((o) => o && o.list.length);
  const email = Drive.state.email || '';
  if (!lists.length || !email) return [];
  const me = offerRead(OFFER_ME, {});
  if (me.email !== email) {
    if (!offerView.asking && Drive.signedIn()) {
      offerView.asking = true;
      Drive.myId()
        .then((id) => (offerKeep(OFFER_ME, { email, id }), (offerView.asking = false), renderOffers()))
        .catch(() => setTimeout(() => (offerView.asking = false), 30000));
    }
    return [];
  }
  const done = offerRead(OFFER_DONE, []);
  return Ubnebi.offers.forMe(lists, me.id).filter((o) => !offerOpened(o) && !done.includes(offerKey(o)) && !offerView.later.has(offerKey(o)));
}
const offerText = (o) =>
  o.kind === 'stand' ? _t('სტენდის ცხრილი') : o.kind === 'reports' ? _t('ანგარიშები: {groups}', { groups: o.label || _t('ყველა ჯგუფი') }) : [o.name || _t('კრება'), o.label].filter(Boolean).join(' · ');

/** კრების წევრს როლი შეუცვალეს: გვერდები უკვე მენიუშია, ამას მხოლოდ ვეუბნებით. */
function offerRole() {
  const f = Drive.state.folder;
  if (!f || f.role !== 'editor' || !LocalStore.meta.lastPullAt) return null;
  const id = Ubnebi.domain.roleIdOf(state.settings, Drive.state.email) || '';
  const of = `${f.id}|${Drive.state.email}`;
  const seen = offerRead(OFFER_ROLE, {});
  if (seen.of !== of || !id) {
    if (id) offerKeep(OFFER_ROLE, { of, id }); // პირველი გახსნა: სიახლე არ არის
    return null;
  }
  if (seen.id === id) return null;
  const role = Ubnebi.domain.allRoles(state.settings).find((r) => r.id === id);
  return role ? { action: 'offer-role', id, text: _t('თქვენი პასუხისმგებლობა შეიცვალა: {name}. გვერდები მენიუშია.', { name: _t(role.name) }), label: _t('გასაგებია') } : null;
}

function offerRows() {
  if (SERVER_MODE || !hasDrive() || !window.StandStore || !window.ReportsStore || !state) return [];
  const rows = offersForMe().map((o) => ({ action: 'offer-open', id: offerKey(o), text: _t('ახალი წვდომა: {what}', { what: offerText(o) }), label: _t('გახსნა'), later: true }));
  if (standMode() || reportsMode()) return rows;
  const role = offerRole();
  if (role) rows.push(role);
  // როლით მიცემული ფაილი, რომელიც ამ მოწყობილობაზე ჯერ არ მონიშნულა. თვითონ გვერდზე იგივე შეტყობინება უკვე წერია
  if (view !== 'stand' && standOn() && StandStore.state.needPick) rows.push({ action: 'stand-repick', text: _t('ახალი წვდომა: {what}', { what: _t('სტენდის ცხრილი') }), label: _t('გახსნა') });
  if (view !== 'reports' && reportsOn() && (ReportsStore.state.needPick || []).length) rows.push({ action: 'rep-repick', text: _t('ახალი წვდომა: {what}', { what: _t('ანგარიშები') }), label: _t('გახსნა') });
  return rows;
}

function renderOffers() {
  const el = $('#offerBar');
  if (!el) return;
  const html = Views.offers(offerRows());
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
  el.hidden = !html;
}

async function offerOpen(key) {
  const o = offersForMe().find((x) => offerKey(x) === key);
  if (!o) return renderOffers();
  const inv = { kind: o.kind, id: o.ids[0], files: o.ids.slice(1), name: o.name, only: o.only };
  const busy = { stand: _t('ცხრილი იხსნება…'), reports: _t('ანგარიშები იხსნება…'), folder: _t('კრებას ვუერთდებით…') }[o.kind];
  await welcomeStep(busy, async () => {
    const ok = o.kind === 'stand' ? await standJoin(inv) : o.kind === 'reports' ? await reportsJoin(inv) : await joinCongregation(inv);
    // უარი ან მოუნიშნავი ფაილი: ზოლი რჩება, მოწვეულის ძველი გვერდი კი ისევ მუშაობს
    if (!ok) {
      welcome.noAccess = null;
      return toast(_t('ფაილი არ მონიშნულა. დააჭირეთ „გახსნას“ და Google-ის ფანჯარაში მონიშნეთ ყველა ფაილი.'), 'info');
    }
    offerKeep(OFFER_DONE, [...offerRead(OFFER_DONE, []), key].slice(-50));
    toast(_t('გაიხსნა: {what}', { what: offerText(o) }));
  });
}

const offerActions = {
  'offer-open': (key) => offerOpen(key),
  'offer-later': (key) => {
    offerView.later.add(key); // პროგრამის შემდეგ გახსნაზე ისევ გამოჩნდება
    renderOffers();
  },
  'offer-role': (id) => {
    offerKeep(OFFER_ROLE, { of: `${Drive.state.folder.id}|${Drive.state.email}`, id });
    renderOffers();
  },
};
if (window.StandStore) StandStore.onChange(renderOffers);
if (window.ReportsStore) ReportsStore.onChange(renderOffers);
