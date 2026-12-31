/* Service worker — აპის „გარსი“ ოფლაინაც იხსნება. ვერსიას build-dist.js წერს. */
const VERSION = '__BUILD__';
const CACHE = `ubnebi-${VERSION}`;
const SHELL = [
  './',
  'index.html',
  'apple-touch-icon.png',
  'version.js',
  'diag.js',
  'i18n.js',
  'i18n/shell.js',
  'app-shell.js',
  'shell.css',
  'i18n/common.js',
  'i18n/app.js',
  'i18n/views.js',
  'i18n/stand.js',
  'i18n/reports.js',
  'i18n/cleaning.js',
  'i18n/finance.js',
  'i18n/meetings.js',
  'i18n/midweek.js',
  'i18n/schedules.js',
  'i18n/focus.js',
  'i18n/devices.js',
  'i18n/push.js',
  'i18n/card.js',
  'i18n/about.js',
  'about.html',
  'i18n/features.js',
  'features.html',
  'i18n/how.js',
  'how.html',
  'i18n/elders.js',
  'elders/',
  'tokens.css',
  'style.css',
  'site.css',
  'icons.js',
  'theme.js',
  'views/common.js',
  'views/reminders.js',
  'views/push.js',
  'views/dashboard.js',
  'views/ui.js',
  'views/sync.js',
  'views/welcome.js',
  'views/territories.js',
  'views/assignments.js',
  'views/members.js',
  'views/paper.js',
  'views/settings.js',
  'views/access.js',
  'views/devices.js',
  'views/map.js',
  'views/congregation.js',
  'views/notes.js',
  'views/journal.js',
  'views/stats.js',
  'views/stand.js',
  'views/reports.js',
  'views/cleaning.js',
  'views/finance.js',
  'views/weekplan.js',
  'views/meetings.js',
  'views/midweek.js',
  'views/schedules.js',
  'app/core.js',
  'app/sync-ui.js',
  'app/ui.js',
  'app/reminders.js',
  'app/roles.js',
  'app/devices.js',
  'app/stand.js',
  'app/reports.js',
  'app/weekplan.js',
  'app/cleaning.js',
  'app/finance.js',
  'app/meetings.js',
  'app/midweek.js',
  'app/paper-image.js',
  'app/schedules.js',
  'app/focus.js',
  'app/welcome.js',
  'app/offers.js',
  'app/shell.js',
  'app/back.js',
  'app/search.js',
  'app/dashboard.js',
  'app/territories.js',
  'app/assignments.js',
  'app/members.js',
  'app/paper.js',
  'app/qrscan.js',
  'app/settings.js',
  'app/access.js',
  'app/handover.js',
  'app/share.js',
  'share-core.js',
  'view.html',
  'view.js',
  'app/map.js',
  'app/congregation.js',
  'app/notes.js',
  'app/map-draw.js',
  'app/push.js',
  'app/main.js',
  'app/journal.js',
  'store.js',
  'demo-map.js',
  'demo-seed.js',
  'drive.js',
  'sheet.js',
  'stand-store.js',
  'reports-store.js',
  'sync.js',
  'devices.js',
  'secure.js',
  'secure-files.js',
  'secure-pack.js',
  'compare.js',
  'registry.js',
  'stats-calc.js',
  'app/stats.js',
  'config.js',
  'mapkit.js',
  'manifest.webmanifest',
  // ბარათის რედაქტორი
  'card.html',
  'card.css',
  'fonts.css',
  'card/model.js',
  'card/render.js',
  'card/xray.js',
  'card/tools.js',
  'card/editor.js',
  'card/print.js',
  'print.html',
  'print.css',
  'vendor/qrcode/qrcode.js',
  'vendor/fonts/noto-sans-georgian-georgian-400-normal.woff2',
  'vendor/fonts/noto-sans-georgian-georgian-500-normal.woff2',
  'vendor/fonts/noto-sans-georgian-georgian-700-normal.woff2',
  'vendor/fonts/noto-sans-georgian-latin-400-normal.woff2',
  'vendor/fonts/noto-sans-georgian-latin-500-normal.woff2',
  'vendor/fonts/noto-sans-georgian-latin-700-normal.woff2',
  'src/dates.js',
  'src/kml-parse.js',
  'src/roles.js',
  'src/keys.js',
  'src/domain.js',
  'src/secure.js',
  'src/imagepack.js',
  'src/table-parse.js',
  'src/paper-import.js',
  'src/offers.js',
  'src/board.js',
  'src/stand.js',
  'src/reports.js',
  'src/cleaning.js',
  'src/finance.js',
  'src/meetings.js',
  'src/midweek.js',
  'src/schedules.js',
  'src/search.js',
  'src/xlsx-lite.js',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet-rotate/leaflet-rotate.js',
  'vendor/geoman/leaflet-geoman.css',
  'vendor/geoman/leaflet-geoman.min.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      // cache: 'reload' — ბრაუზერის ჩვეულებრივი ქეშიდან ძველი ფაილი ახალ ვერსიაში არ მოხვდება
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ubnebi-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* „გარსი“ (SHELL) ყოველთვის ერთი აწყობიდანაა: ფაილები ამ ვერსიის ქეშიდან მოდის, ახალი ვერსია კი ფონურად მთლიანად
   ჩამოდის და მერე ერთიანად ცვლის ძველს. ადრე თითო ფაილი ცალ-ცალკე ქსელიდან იკითხებოდა და სუსტი ინტერნეტისას
   (ან გამოქვეყნების მომენტში) გვერდზე ძველი და ახალი კოდი ერთმანეთს ერეოდა.
   დანარჩენი ფაილები: ქსელი პირველია, ქეში — ოფლაინ. რუკის ფილებს და Google API-ს არ ეხება. */
const SHELL_PATHS = new Set(SHELL.map((u) => new URL(u, self.registration.scope).pathname));

/** ქეშიდან პასუხი; გადამისამართებულ პასუხს ბრაუზერი გვერდის გახსნისას არ იღებს — ასლი კეთდება. */
async function fromShell(req) {
  const hit = await (await caches.open(CACHE)).match(req, { ignoreSearch: true });
  if (!hit || !hit.redirected) return hit;
  return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: hit.headers });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // /api/ (დროებითი ბმულები და სხვა) ქეშში არ ინახება: გაუქმებული ბმული ოფლაინ არ უნდა იხსნებოდეს,
  // ignoreSearch-ით კი ერთი ბმულის პასუხი მეორისად ჩაითვლებოდა
  if (url.origin !== self.location.origin || url.pathname.includes('/__remote/') || url.pathname.includes('/api/')) return;
  if (SHELL_PATHS.has(url.pathname)) {
    e.respondWith(fromShell(url.href).then((hit) => hit || fetch(req)));
    return;
  }
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === 'navigate') return (await fromShell('index.html')) || Response.error();
        return Response.error();
      })
  );
});

/* ---------------- პუშ-შეტყობინებები ----------------
   სერვერიდან მხოლოდ სახეობა და ენა მოდის ({ kind, lang }, api/push.js); წინადადება აქ იწერება. */
const PUSH_TEXT = {
  ka: { app: 'კრების მენეჯერი', stand: 'დამტკიცდა სტენდის ცხრილი', midweek: 'დამტკიცდა შუა კვირის შეხვედრის განრიგი', meetings: 'დამტკიცდა საგუშაგოს განრიგი', cleaning: 'დამტკიცდა დარბაზის დალაგების გრაფიკი', finance: 'დამტკიცდა ფინანსების განცხადება', reports: 'ჯგუფის ანგარიში გამოიგზავნა', paper: 'უბნების მოძრაობა ჟურნალში გადასატანია', other: 'კრების მონაცემები განახლდა' },
  ru: { app: 'Менеджер собрания', stand: 'Утверждён график стенда', midweek: 'Утверждён график встречи в будний день', meetings: 'Утверждён график изучения «Сторожевой башни»', cleaning: 'Утверждён график уборки зала', finance: 'Утверждено объявление о финансах', reports: 'Группа отправила отчёт', paper: 'Движение участков нужно перенести в журнал', other: 'Данные собрания обновлены' },
  en: { app: 'Congregation Manager', stand: 'The cart schedule was approved', midweek: 'The midweek meeting schedule was approved', meetings: 'The Watchtower schedule was approved', cleaning: 'The hall cleaning schedule was approved', finance: 'The finance announcement was approved', reports: 'A group report was sent in', paper: 'Territory changes need copying to the paper record', other: 'Congregation data was updated' },
};
self.addEventListener('push', (e) => {
  let m = {};
  try {
    m = e.data.json();
  } catch (err) {
    /* შეტყობინება მაინც უნდა გამოჩნდეს, თორემ ბრაუზერი ჩაწერას აუქმებს */
  }
  const t = PUSH_TEXT[m.lang] || PUSH_TEXT.ka;
  const kind = m.kind !== 'app' && t[m.kind] ? m.kind : 'other';
  e.waitUntil(self.registration.showNotification(t.app, { body: t[kind], icon: 'icon-192.png', tag: `ubnebi-${kind}`, renotify: true, data: { kind } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { kind } = e.notification.data || {};
  const root = new URL('./', self.registration.scope).pathname;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
      const open = list.find((c) => [root, `${root}index.html`].includes(new URL(c.url).pathname));
      if (!open) return self.clients.openWindow(kind && kind !== 'other' ? `./#go=do:push-open:${kind}` : './');
      await open.focus();
      if (kind && kind !== 'other') open.postMessage({ push: kind });
    })
  );
});
