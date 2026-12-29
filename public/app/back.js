'use strict';
/* კრების მენეჯერი — ტელეფონის (ბრაუზერის) „უკან“ ღილაკი.
   ჯერ ხურავს გახსნილ ფანჯარას, მერე აბრუნებს წინა გვერდზე, მთავარი გვერდიდან კი აპიდან მხოლოდ მეორე დაჭერაზე გადის.
   მთავარი გვერდი ყველასთვის დაფაა.

   ისტორიაში ჩანაწერები ასე დგას: 0 — „გასასვლელი“, 1 — მთავარი გვერდი, შემდეგ გახსნილი გვერდები და ბოლოს (თუ ღიაა) ფანჯარა.
   გვერდები და ფანჯრები აქ არაფერს აცნობებენ: backSync ეკრანს უყურებს და ისტორიას მას უსადაგებს. */

const BACK_HINT = 6000; // ამდენ ხანს მოქმედებს მეორე დაჭერა
let backTop = 0; // ბოლო ჩანაწერის ნომერი
let backLast = null; // მიმდინარე ჩანაწერი (სხვა კოდმა history.replaceState-ით რომ წაშალოს)
let backMoving = null; // ჩვენივე history.go() — popstate ამ დროს მომხმარებლისა არ არის
let backMovingTimer = 0;
let backHintTimer = 0;

const backHome = () => 'dashboard';
const backNavOpen = () => document.body.classList.contains('nav-open') && window.matchMedia('(max-width: 899px)').matches;
/** ტელეფონზე მაუწყებლების მონიშვნა: „უკან“ ჩვეულებრივ სიას აბრუნებს */
const backPicking = () => view === 'members' && memberPicking && memberNarrow.matches;
/** „წევრები და წვდომა“: ბოქსის, ფორმის ან ადამიანის გვერდიდან „უკან“ ერთი საფეხურით აბრუნებს */
const backAccess = () => (view === 'settings' ? $('#drvMembers > .ctx-link[data-acc]') : null);
const backLayer = () => !!(lightbox || $('#modal-root').firstElementChild || backNavOpen() || backPicking() || backAccess());
function backCloseTop() {
  if (lightbox) closeLightbox();
  else if ($('#modal-root').firstElementChild) softCloseModal(); // შეუნახავ ტექსტზე ჯერ აფრთხილებს
  else if (backNavOpen()) $('#navScrim').click();
  else if (backPicking()) memberGroupActions['member-picking']('');
  else backAccess().click();
}

function backWrite(how, i, v, layer = false) {
  backLast = { ubnebi: 1, i, view: v, layer };
  history[how](backLast, '');
  if (how === 'pushState') backTop = i;
}
function backGo(n, then) {
  backMoving = then || (() => {});
  clearTimeout(backMovingTimer);
  backMovingTimer = setTimeout(() => (backMoving = null), 1500);
  history.go(n);
}
/** ახალი ჩანაწერი. Chrome ეკრანზე შეხების გარეშე დამატებულს „უკან“-ზე გამოტოვებს, ამიტომ თუ წინ უკვე დგას ჩანაწერი, მას ვიყენებთ. */
function backPush(i, v, layer) {
  const touched = !navigator.userActivation || navigator.userActivation.isActive;
  if (!touched && backTop >= i) backGo(1, () => backWrite('replaceState', i, v, layer));
  else backWrite('pushState', i, v, layer);
}

function backSync() {
  if (backMoving || !backLast) return;
  if (!history.state || !history.state.ubnebi) history.replaceState(backLast, '');
  const home = backHome();
  const layer = backLayer();
  let at = (backLast = history.state);
  if (at.i === 0) {
    if (view === home && !layer) return;
    clearTimeout(backHintTimer);
    backPush(1, home);
    return backSync();
  }
  if (at.layer) {
    if (view === at.view) return layer ? undefined : backGo(-1);
    backWrite('replaceState', at.i, view); // ფანჯრიდან სხვა გვერდზე გადავიდა: ფანჯრის ჩანაწერი გვერდისა ხდება
    at = backLast;
  }
  if (view === home) {
    if (at.i > 1) return backGo(1 - at.i, () => backWrite('replaceState', 1, home));
    if (at.view !== home) backWrite('replaceState', 1, home); // როლი შეიცვალა და მთავარი გვერდიც
  } else if (view !== at.view) {
    backPush(at.i + 1, view);
    return backSync();
  }
  if (layer) backPush(backLast.i + 1, view, true);
}

function backPopped() {
  clearTimeout(backHintTimer);
  if (backMoving) {
    const then = backMoving;
    backMoving = null;
    then();
    return backSync();
  }
  const at = history.state;
  if (!at || !at.ubnebi) return backSync();
  backLast = at;
  if (!at.layer && backLayer()) {
    backCloseTop();
    return backLayer() ? backGo(1) : backSync(); // გაფრთხილება, ან ქვეშ კიდევ ერთი ფანჯარაა
  }
  if (at.i === 0) {
    toast(_t('აპიდან გასასვლელად კიდევ ერთხელ დააჭირეთ'), 'info');
    backHintTimer = setTimeout(() => backGo(1), BACK_HINT);
    return;
  }
  if (at.view !== view) {
    leaveMapThen(() => {
      view = at.view;
      render();
      if (!SERVER_MODE) renderSync();
      window.scrollTo(0, 0);
    });
  }
  backSync();
}

/** init()-ის ბოლოს, როცა პირველი გვერდი უკვე ჩანს. */
function startBack() {
  const at = history.state;
  if (at && at.ubnebi && at.i > 0) {
    backLast = at; // გვერდი თავიდან ჩაიტვირთა — ისტორია უკვე არსებობს
    backTop = at.i;
  } else {
    backWrite('replaceState', 0, backHome());
    backWrite('pushState', 1, backHome());
  }
  window.addEventListener('popstate', backPopped);
  // გაფრთხილების მერე ისევ აპში მუშაობს — „მეორე დაჭერა“ უქმდება
  document.addEventListener(
    'click',
    () => {
      if (backMoving || !history.state || !history.state.ubnebi || history.state.i !== 0) return;
      clearTimeout(backHintTimer);
      backGo(1);
    },
    true
  );
  const seen = new MutationObserver(backSync);
  seen.observe($('#modal-root'), { childList: true });
  seen.observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] });
  $$('.view').forEach((s) => seen.observe(s, { attributes: true, attributeFilter: ['hidden'] }));
  backSync();
}
