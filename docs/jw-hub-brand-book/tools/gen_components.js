// Design System artifact-ის კომპონენტების ფაილები: project/components/<Name>/{preview.html, README.md}
// მარკაპი იგივეა, რაც brandbook.src.html-ში; ყოველი preview bundle.css-ის (= recipes.css) hub- კლასებს იყენებს.
const fs = require('fs');
const path = require('path');
const C = (...p) => path.join(__dirname, '..', 'project', 'components', ...p);
const FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;500;700&family=Noto+Sans+Georgian:wght@400;500;700&display=swap">';
const BASE = 'html, body { margin: 0; background: var(--bg-page); color: var(--text-default); font: 400 16px/1.45 var(--font-sans); } *, *::before, *::after { box-sizing: border-box; } svg { vertical-align: middle; }';
const ICONS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
<symbol id="i-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></symbol>
<symbol id="i-search" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></symbol>
<symbol id="i-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></symbol>
<symbol id="i-info" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></symbol>
<symbol id="i-check-circle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></symbol>
<symbol id="i-alert" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v4M12 17h.01"/></symbol>
<symbol id="i-error" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/></symbol>
<symbol id="i-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></symbol>
<symbol id="i-globe" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></symbol>
<symbol id="i-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01"/></symbol>
<symbol id="i-doc" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></symbol>
<symbol id="i-grid" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><rect x="13" y="13" width="8" height="8"/></symbol>
<symbol id="i-people" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5c3 0 5.5 1.8 5.5 5"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></symbol>
<symbol id="i-sort" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 9 4-4 4 4M8 15l4 4 4-4"/></symbol>
<symbol id="i-bell" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></symbol>
<symbol id="i-mic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></symbol>
<symbol id="i-calendar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/></symbol>
</svg>`;
const doc = (marker, style, body) => `${marker}\n${FONT}\n<style>\n${BASE}\n${style}\n</style>\n${ICONS}\n${body}\n`;
const write = (name, preview, readme) => { fs.writeFileSync(C(name, 'preview.html'), preview); if (readme) fs.writeFileSync(C(name, 'README.md'), readme); console.log(name); };

// ---------- Cover ----------
write('Cover', `<!-- @dsCard height=288 -->
${FONT}
<style>
  html, body { margin: 0; background: var(--bg-page); color: var(--text-default); font-family: var(--font-sans); }
  .cover { position: relative; width: 960px; height: 288px; overflow: hidden; background: var(--bg-page); }
  svg { position: absolute; inset: 0; width: 960px; height: 288px; display: block; }
  .nav { fill: var(--bg-top-nav); } .tile { fill: var(--brand-orange); } .side { fill: var(--bg-side-nav); }
  .card { fill: var(--bg-card); stroke: var(--border-card); stroke-width: 1; } .sel { fill: var(--border-selected); }
  .ok { fill: var(--badge-success-bg); } .warn { fill: var(--badge-warning-bg); } .err { fill: var(--badge-error-bg); }
  .blue { fill: var(--button-primary); } .line { fill: var(--gray-200); } .dim { fill: var(--gray-150); }
  .name { position: absolute; left: 24px; bottom: 44px; margin: 0; font-size: 64px; line-height: 1; font-weight: 500; color: var(--text-heading); white-space: nowrap; }
  .tag { position: absolute; left: 26px; bottom: 22px; margin: 0; font-size: 13px; color: var(--text-subdued); }
</style>
<div class="cover">
  <!--
    blocks: bg-top-nav band 480×48 (size-top-nav) with the 48×48 brand-orange tile at its left edge; bg-side-nav column 120×240 (≈ size-side-nav scaled) with a 4px border-selected rail on its active row; three bg-card cards on the ground with 1px border-card, one carrying a 4px border-selected top bar; three badge tints (success/warning/error) as 8px-radius pills; a button-primary block 96×44 (size-button)
    arrangement: the app shell read left to right — the dark top band, then the side column, then cards — the one composition only JW Hub has; blocks flush, corners 0/2/3/8 by role (radius-none, radius-xs, radius-sm, radius-lg)
    pattern: "app chrome in miniature → the shell itself is the mark: a dark band with an orange square, a grey column, white cards"
    scales: band 48 = size-top-nav, tile 48, column 120 = size-side-nav/1.83, cards 16px padding = space-4, gap 8 = space-2, button 44 = size-button, badge radius 8 = radius-lg
  -->
  <svg viewBox="0 0 960 288" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect class="nav" x="480" y="0" width="480" height="48"/>
    <rect class="tile" x="480" y="0" width="48" height="48"/>
    <rect class="side" x="480" y="48" width="120" height="240"/>
    <rect class="sel" x="480" y="96" width="4" height="28"/>
    <rect class="dim" x="484" y="96" width="116" height="28"/>
    <rect class="line" x="500" y="72" width="70" height="6" rx="0"/><rect class="line" x="500" y="136" width="60" height="6"/><rect class="line" x="500" y="156" width="80" height="6"/>
    <rect class="card" x="616.5" y="64.5" width="160" height="96" rx="3"/><rect class="sel" x="616" y="64" width="161" height="4"/>
    <rect class="line" x="632" y="84" width="90" height="8"/><rect class="line" x="632" y="100" width="60" height="6"/><rect class="ok" x="632" y="124" width="72" height="20" rx="8"/>
    <rect class="card" x="792.5" y="64.5" width="152" height="96" rx="3"/>
    <rect class="line" x="808" y="84" width="80" height="8"/><rect class="line" x="808" y="100" width="56" height="6"/><rect class="err" x="808" y="124" width="96" height="20" rx="8"/>
    <rect class="card" x="616.5" y="176.5" width="328" height="96" rx="3"/>
    <rect class="line" x="632" y="196" width="120" height="8"/><rect class="line" x="632" y="212" width="200" height="6"/><rect class="warn" x="632" y="236" width="88" height="20" rx="8"/>
    <rect class="blue" x="832" y="216" width="96" height="44" rx="2"/>
  </svg>
  <h1 class="name">JW Hub</h1>
  <p class="tag">ერთი ნარინჯისფერი ფილა, ნეიტრალური ნაცრისფრები, ლურჯი ინტერაქცია.</p>
</div>
`);

// ---------- TopNav ----------
write('TopNav', doc('<!-- @dsCard group="გარსი" height=150 subtitle="48px ზოლი bg-top-nav-ზე: brand-orange ფილა (220px ჰამბურგერით ან 48×48), სათაური 16px, uppercase ბმულები, 48×48 იკონ-ღილაკები" -->', '.wrap { display: grid; gap: 1rem; padding: 1rem; }', `<div class="wrap">
<div class="hub-top-nav">
  <div class="hub-top-nav__start">
    <span class="hub-top-nav__brand hub-top-nav__brand--side-nav" aria-label="ლოგოს ადგილი"><button type="button" class="hub-top-nav__hamburger" aria-label="მენიუ"><svg width="24" height="24"><use href="#i-menu"/></svg></button></span>
    <span class="hub-top-nav__title">განცხადებები</span>
    <ul class="hub-top-nav__items"><li class="hub-top-nav__item hub-top-nav__item--active"><a class="hub-top-nav__link" href="#">ჩემი</a></li><li class="hub-top-nav__item"><a class="hub-top-nav__link" href="#">კრების</a></li></ul>
  </div>
  <div class="hub-top-nav__end">
    <button type="button" class="hub-top-nav__icon-btn" aria-label="ენა"><svg><use href="#i-globe"/></svg></button>
    <button type="button" class="hub-top-nav__icon-btn" aria-label="დახმარება"><svg><use href="#i-help"/></svg></button>
    <button type="button" class="hub-top-nav__icon-btn" aria-label="პროფილი"><svg><use href="#i-user"/></svg></button>
  </div>
</div>
<div class="hub-top-nav">
  <div class="hub-top-nav__start"><span class="hub-top-nav__brand hub-top-nav__brand--striped" aria-label="ლოგოს ადგილი (არაპროდუქციული)"></span><span class="hub-top-nav__title">საწყისი გვერდი · სატესტო გარემო</span></div>
  <div class="hub-top-nav__end"><button type="button" class="hub-top-nav__icon-btn" aria-label="პროფილი"><svg><use href="#i-user"/></svg></button></div>
</div>
</div>`), `ზედა ნავიგაცია — 48px ზოლი \`bg-top-nav\`-ზე (ნათელში gray-900, ერთადერთი მუქი ზედაპირი; მუქში gray-100), მარცხნივ \`brand-orange\` ფილა (48×48, გვერდითი ნავიგაციით 220px ჰამბურგერითურთ), სათაური 16px/400, მარჯვნივ 48×48 იკონ-ღილაკები.

- **ფილა**: 48×48 \`brand-orange\`, მარჯვნივ 16px (® ნიშნიანზე 32px) ველი. გვერდითი ნავიგაციის მქონე გვერდზე \`--side-nav\`: ≥900px 220px სიგანე, მარჯვნივ 48px, ჰამბურგერი ფილის შიგნით; უფრო ვიწროზე სიგანე შიგთავსისაა. ლოგო თავად სავაჭრო ნიშანია და სისტემას არ ახლავს — ფილა ცარიელია, სახელი \`hub-top-nav__title\`-ში. არაპროდუქციულ გარემოში \`--striped\` (135° 10%-იანი დაშტრიხვა).
- **ბმულები ზოლში** (\`__items\`): .875rem uppercase, ველი .5rem 1rem, ფერი gray-50; hover — gray-1000 ფონი; აქტიური — gray-700. მუქში ფერები ბრუნდება (bundle.css-ში).
- **იკონ-ღილაკები**: 48×48, 28px იკონა, \`text-on-top-nav\`; hover/focus — gray-1000 ფონი gray-50 იკონით. ყოველთვის \`aria-label\`-ით.
- **სათაური** არასოდეს იჭრება ორ ხაზად — \`text-overflow: ellipsis\`.
- **მომხმარებელი აწვდის**: სათაურს, ბმულების სიას (0–4), მარჯვენა ღილაკებს (ენა, დახმარება, პროფილი).
- **ნუ გააკეთებ**: ნუ დაადებ ჩრდილს; ნუ შეცვლი სიმაღლეს; ნუ ჩასვამ ნარინჯისფერს ფილის გარეთ; ნუ ჩაწერ ლოგოს ტექსტს ფილაში.`);

// ---------- SideNav ----------
write('SideNav', doc('<!-- @dsCard group="გარსი" height=330 subtitle="220px bg-side-nav; თავი uppercase 14px/700; ბმული link-nav; არჩეული — 4px link-nav ზოლი და gray-150 ფონი" -->', '.wrap { display: flex; gap: 1.5rem; padding: 1rem; } .hub-side-nav { min-height: 290px; }', `<div class="wrap">
<nav class="hub-side-nav">
  <a class="hub-side-nav__context-link" href="#"><svg width="20" height="20"><use href="#i-grid"/></svg> საწყისი გვერდი</a>
  <p class="hub-side-nav__header">განცხადებები</p>
  <ul class="hub-side-nav__items">
    <li class="hub-side-nav__item hub-side-nav__item--active"><a class="hub-side-nav__link" href="#">ჩემი განცხადებები</a></li>
    <li class="hub-side-nav__item"><a class="hub-side-nav__link" href="#">კრების განცხადებები</a></li>
    <li class="hub-side-nav__item"><a class="hub-side-nav__link" href="#">არქივი</a></li>
  </ul>
  <p class="hub-side-nav__header">ადმინისტრირება</p>
  <ul class="hub-side-nav__items">
    <li class="hub-side-nav__item"><a class="hub-side-nav__link" href="#">მომხმარებლები</a></li>
    <li class="hub-side-nav__item"><a class="hub-side-nav__link" href="#">პარამეტრები</a></li>
  </ul>
</nav>
<div class="hub-page" style="flex:1;padding:1rem 0">
  <div class="hub-breadcrumb" style="margin-bottom:1rem"><a href="#">‹ საწყისი გვერდი</a></div>
  <h1 class="hub-page-title">ჩემი განცხადებები</h1>
  <p class="hub-subheading" style="font-size:1.25rem">კრება · ზუგდიდი</p>
  <p>განცხადების გაგზავნისა და განახლებისთვის ეს განყოფილება გამოიყენე.</p>
</div>
</div>`), `გვერდითი ნავიგაცია — 220px სვეტი \`bg-side-nav\`-ზე (gray-100), 14px ტექსტი, ≥900px sticky; ზემოთ კონტექსტური ბმული (16px, იკონით), შემდეგ სექციები uppercase თავებით.

- **თავი** (\`__header\`): .875rem/700 uppercase, letter-spacing .025rem, \`text-default\`, მარცხნივ 1rem.
- **ბმული** (\`__link\`): \`link-nav\` (blue-700), ველი .4rem .4rem .4rem .75rem, მარცხნივ 4px გამჭვირვალე ჩარჩო; hover/focus — gray-150 ფონი (მუქში gray-200), ფერი უცვლელი, ხაზგასმის გარეშე.
- **არჩეული** (\`__item--active\`): 4px \`link-nav\` ზოლი მარცხნივ, gray-150 ფონი, ტექსტი \`text-default\` — ერთი პუნქტი ერთდროულად.
- **გვერდის სათაური** სვეტის გვერდით: \`hub-page-title\` 26→31px/500, ქვესათაური 23→26px/400 \`text-subdued\`; breadcrumb ზემოთ \`bg-footer\` ზოლზე.
- **ჩაკეცვა**: სიგანე 220 → 0, .3s ease; ჰამბურგერი ზედა ზოლში.
- **მომხმარებელი აწვდის**: სექციებს (თავი + 1–8 ბმული), აქტიურ პუნქტს, კონტექსტურ ბმულს.
- **ნუ გააკეთებ**: ნუ დაამატებ იკონებს პუნქტებზე (მხოლოდ კონტექსტურ ბმულს აქვს); ნუ გამოიყენებ \`link\`-ს (blue-600) — აქ \`link-nav\`-ია; ნუ დაამრგვალებ.`);

// ---------- Buttons ----------
write('Buttons', doc('<!-- @dsCard group="კონტროლები" height=330 subtitle="ჩვეულებრივი, პირველადი, საშიში, action, ბმული; 44px; disabled = opacity .6; loading = სპინერი" -->', '.states { display: grid; gap: .75rem 1rem; grid-template-columns: 11rem repeat(3, auto); align-items: center; padding: 1.5rem; font-size: .8125rem; color: var(--text-subdued); } .states > b { color: var(--text-default); font-weight: 400; font-size: .9375rem; }', `<div class="states">
  <span></span><span>ჩვეულებრივი</span><span>გამორთული</span><span>იტვირთება</span>
  <b>ჩვეულებრივი</b><button class="hub-button" type="button">გაუქმება</button><button class="hub-button" type="button" disabled>გაუქმება</button><button class="hub-button hub-button--loading" type="button"><span class="hub-spinner hub-spinner--small"></span> გაუქმება</button>
  <b>პირველადი --primary</b><button class="hub-button hub-button--primary" type="button">შენახვა</button><button class="hub-button hub-button--primary" type="button" disabled>შენახვა</button><button class="hub-button hub-button--loading" type="button"><span class="hub-spinner hub-spinner--small"></span> შენახვა</button>
  <b>საშიში --danger</b><button class="hub-button hub-button--danger" type="button">წაშლა</button><button class="hub-button hub-button--danger" type="button" disabled>წაშლა</button><span>მხოლოდ შეუქცევადზე</span>
  <b>action --action</b><span class="hub-buttons hub-buttons--actions"><button class="hub-button hub-button--action" type="button">რედაქტირება</button><button class="hub-button hub-button--action" type="button">გაზიარება</button><button class="hub-button hub-button--action hub-button--icon-only" type="button" aria-label="მეტი"><svg><use href="#i-chevron"/></svg></button></span><span>40px, radius 0</span><span></span>
  <b>ბმული --link</b><button class="hub-button hub-button--link" type="button">ყველას ნახვა</button><button class="hub-button hub-button--link" type="button" disabled>ყველას ნახვა</button><span></span>
  <b>იკონით --has-icon</b><button class="hub-button hub-button--has-icon" type="button"><svg><use href="#i-plus"/></svg> დამატება</button><button class="hub-button hub-button--has-icon hub-button--icon-only" type="button" aria-label="ძიება"><svg><use href="#i-search"/></svg></button><span></span>
</div>`), `ღილაკები — ხუთი ვარიანტი: ჩვეულებრივი (\`bg-control\`), პირველადი (\`button-primary\`), საშიში (\`button-danger\`), action (ჯგუფური, 40px) და ბმული-ღილაკი.

- **ზომა**: min-height 44px (\`size-button\`), ველი .8125em 1em, min-width 4.5em, ტექსტი 16px/1, letter-spacing .25px, antialiased; რადიუსი \`radius-xs\` 2px; ჩარჩო 1px.
- **ჩვეულებრივი**: \`bg-control\` + \`border-default\`, ტექსტი \`text-default\`; hover — gray-200 ფონი, gray-300 ჩარჩო, \`shadow-control\`; active — gray-300; focus — 1px \`focus-ring\`.
- **პირველადი**: \`button-primary\` ფონი და ჩარჩო, ტექსტი \`text-on-primary\`; hover/focus — blue-900 (მუქში blue-200), active — blue-1000; focus 2px blue-500 2px დაშორებით. ერთ ჯგუფში ერთი.
- **საშიში**: red-500, hover red-600, active red-700 — მხოლოდ შეუქცევად მოქმედებაზე, დადასტურებით.
- **action**: 40px, .875rem, \`bg-card\` + \`border-subtle\`, ტექსტი \`link\`, რადიუსი 0, ჯგუფში margin-right -1px; hover blue-100.
- **disabled**: opacity .6, \`cursor: not-allowed\`, ფონი უცვლელი. **loading**: gray-100 ფონი, 60%, 20px სპინერი მარცხნივ.
- **ჯგუფი** (\`hub-buttons\`): gap 8px; \`--split\` — დასაწყისი/დასასრული; მობილურზე (<768) პირველადი ღილაკები ეკრანის ბოლოში ფიქსირდება \`bg-card\` ზოლზე.
- **მომხმარებელი აწვდის**: წარწერას (ზმნა), ვარიანტს, მდგომარეობას; იკონიანს — 24px იკონა + წარწერა.
- **ნუ გააკეთებ**: ნუ დაამრგვალებ 2px-ზე მეტად; ნუ გამოიყენებ ნარინჯისფერს; ნუ დადებ ორ პირველადს ერთად; ნუ დაპატარავებ 44px-ზე.`);

// ---------- Fields ----------
write('Fields', doc('<!-- @dsCard group="კონტროლები" height=520 subtitle="ველი (radius 0, 1px border-input, focus 1px focus-ring), ლეიბლი 14px/700, შეცდომა, ჩამრთველი/რადიო, გადამრთველი, ფილტრ-pill, pill" -->', '.wrap { display: grid; gap: 1.5rem; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); padding: 1.5rem; background: var(--bg-card); } .row { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }', `<div class="wrap">
  <div>
    <label class="hub-field"><span class="hub-field__label">სახელი და გვარი</span><input class="hub-field__input" type="text" value="გოგია, არჩილი"><span class="hub-field__description">როგორც პირადობაშია.</span></label>
    <label class="hub-field"><span class="hub-field__label">ტელეფონი <span class="hub-field__optional">(არასავალდებულო)</span></span><input class="hub-field__input hub-phone" type="tel" placeholder="+995 5__ __ __ __"></label>
    <div class="hub-field hub-field--error"><label class="hub-field__label" for="f-email">ელფოსტა</label><input class="hub-field__input" id="f-email" type="email" value="arch@"><p class="hub-message hub-message--error"><svg><use href="#i-error"/></svg> მიუთითე სწორი ელფოსტა.</p></div>
    <div class="hub-field"><span class="hub-field__label">ძიება</span><div class="hub-field__clearable"><input class="hub-field__input" type="search" value="ზუგდიდი"><button class="hub-field__clear" type="button" aria-label="გასუფთავება"><svg width="16" height="16"><use href="#i-close"/></svg></button></div></div>
  </div>
  <div>
    <p class="hub-field__label">კატეგორია</p>
    <label class="hub-check"><input type="checkbox" checked><span class="hub-check__box"></span><span class="hub-check__text">გამომცხადებელი</span></label>
    <label class="hub-check"><input type="checkbox"><span class="hub-check__box"></span><span class="hub-check__text">დამხმარე პიონერი</span></label>
    <label class="hub-check hub-check--radio"><input type="radio" name="r" checked><span class="hub-check__box"></span><span class="hub-check__text">ერთი წლით</span></label>
    <label class="hub-check hub-check--radio"><input type="radio" name="r"><span class="hub-check__box"></span><span class="hub-check__text">უვადოდ</span></label>
    <p class="hub-field__label" style="margin-top:1rem">ჩასმული (--contained)</p>
    <label class="hub-check hub-check--contained" style="margin-bottom:.5rem"><input type="radio" name="c" checked><span class="hub-check__box" style="border-radius:50%"></span><span class="hub-check__text"><span class="hub-check__title">საკუთარი კრება</span><span class="hub-check__desc">მხოლოდ ამ კრების უბნები.</span></span></label>
    <label class="hub-check hub-check--contained"><input type="radio" name="c"><span class="hub-check__box" style="border-radius:50%"></span><span class="hub-check__text"><span class="hub-check__title">ყველა კრება</span><span class="hub-check__desc">რაიონის მასშტაბით.</span></span></label>
  </div>
  <div>
    <p class="hub-field__label">გადამრთველი და ფილტრები</p>
    <div class="row"><button class="hub-switch hub-switch--active" type="button"><span class="hub-switch-track"><span class="hub-switch-track__handle"></span></span><span class="hub-switch__value">ვადაგადაცილებულები</span></button><button class="hub-switch" type="button"><span class="hub-switch-track"><span class="hub-switch-track__handle"></span></span><span class="hub-switch__value">არქივი</span></button></div>
    <div class="row" style="margin-top:.75rem"><button class="hub-filter-pill hub-filter-pill--active" type="button"><span>სტატუსი:</span><span class="hub-filter-pill__value">გაცემული</span><span><svg width="16" height="16"><use href="#i-chevron"/></svg></span></button><button class="hub-filter-pill" type="button"><span>წევრი</span><span><svg width="16" height="16"><use href="#i-chevron"/></svg></span></button><button class="hub-filter-pill" type="button"><span>ფილტრები</span><span class="hub-filter-badge">2</span></button></div>
    <p class="hub-field__label" style="margin-top:1rem">pill</p>
    <div class="row" style="gap:.25rem"><span class="hub-pill">ზუგდიდი<button class="hub-pill__remove" type="button" aria-label="წაშლა"><svg><use href="#i-close"/></svg></button></span><span class="hub-pill hub-pill--primary">გაცემული<button class="hub-pill__remove" type="button" aria-label="წაშლა"><svg><use href="#i-close"/></svg></button></span></div>
  </div>
</div>`), `ველები — ტექსტური ველი, ლეიბლი და აღწერა, შეცდომის მდგომარეობა, ჩამრთველი/რადიო (ცალკე და ჩასმული), გადამრთველი, ფილტრ-pill და pill.

- **ველი**: ველი .625rem, 1px \`border-input\` (ნათელში gray-200 — სუსტი, წყაროს არჩევანი; მუქში gray-600), რადიუსი 0, ფონი \`bg-input\`; focus — 1px \`focus-ring\`; disabled — ტექსტი \`text-label\`. რიცხვითი — 5rem სიგანე; ძიება — გასუფთავების ღილაკით (\`link\` ფერი) მარჯვნივ.
- **ლეიბლი**: .875rem/700 \`text-label\`, 4px ველის ზემოთ; ფოკუსზე \`text-heading\`; „(არასავალდებულო)“ 400 წონით. **აღწერა** ველის ქვეშ .875rem \`text-subdued\`.
- **შეცდომა**: 1px \`status-error\` ჩარჩო + \`bg-input-error\` (ნათელში yellow-50); ჯგუფზე — 4px ზოლი მარცხნივ; შეტყობინება 14px \`hub-message--error\` იკონით ველის ქვეშ.
- **ჩამრთველი**: 16px უჯრა, 1px blue-900 ჩარჩო, 3px რადიუსი (რადიო — წრე, არჩეული 5px ჩარჩო), ნიშანი \`link\`; \`--contained\` — ბარათისებრი ლეიბლი \`border-subtle\`-ით, არჩეული \`bg-hover\` ფონი + blue-300 ჩარჩო + Bold სათაური.
- **გადამრთველი**: ბილიკი 2em×1em gray-200, ჩართული \`switch-on\`; სახელური gray-0 (მუქში gray-800), .1s. ტექსტი \`link-hover\`, ჩართული Bold.
- **ფილტრ-pill**: 4px რადიუსი, \`border-subtle\`, ტექსტი \`link-hover\`; აქტიური — \`bg-selected\` ფონი, Bold მნიშვნელობა; hover blue-100/200. მთვლელი — \`hub-filter-badge\`.
- **pill** (არჩეული მნიშვნელობა): 17px რადიუსი, .875rem/700, gray-100 (მუქში gray-300); \`--primary\` — \`link-nav\` ფონი. წაშლის ღილაკი შიგნით.
- **მომხმარებელი აწვდის**: ლეიბლს, მნიშვნელობას, აღწერას/შეცდომას, ვარიანტებს.
- **ნუ გააკეთებ**: ნუ დაამრგვალებ ველს; ნუ დადებ შეცდომას ველის ზემოთ; ნუ გამოიყენებ placeholder-ს ლეიბლის ნაცვლად.`);

// ---------- Cards ----------
write('Cards', doc('<!-- @dsCard group="ზედაპირები" height=560 subtitle="bg-card, 1px border-card, 3px; სტატუსის 4px ზოლი; შეცდომიანი; ცარიელი ბარათი; სტატისტიკის ბარათები" -->', '.wrap { padding: 1.5rem; display: grid; gap: 1rem; } .g { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); }', `<div class="wrap">
<div class="g">
  <div class="hub-card">
    <div class="hub-card__header"><div><span class="hub-prefix">კრება</span><h4 class="hub-card__title"><a href="#">ზუგდიდი</a></h4></div><svg class="hub-card__icon"><use href="#i-people"/></svg></div>
    <div class="hub-card__body"><div class="hub-data__label">გამომცხადებელი</div><div class="hub-data__value">124</div><div class="hub-data__label" style="margin-top:.5rem">უბნები</div><div class="hub-data__value">156 · <span class="hub-empty-value">დაუბრუნებელი — არა</span></div></div>
    <div class="hub-card__footer hub-card__footer--end"><button class="hub-button hub-button--link" type="button">დეტალები</button></div>
  </div>
  <div class="hub-card hub-card--clickable hub-card--selected-h"><div class="hub-card__header"><h4 class="hub-card__title">არჩეული (--selected-h)</h4><button class="hub-card__collapse hub-card__collapse--expanded" type="button" aria-label="ჩაკეცვა"><svg width="24" height="24"><use href="#i-chevron"/></svg></button></div><div class="hub-card__body">4px border-selected ზოლი; hover — bg-hover.</div></div>
  <div class="hub-card hub-card--success-h"><div class="hub-card__header"><h4 class="hub-card__title">წარმატება</h4></div><div class="hub-card__body">--success-h · status-success</div></div>
  <div class="hub-card hub-card--warning-h"><div class="hub-card__header"><h4 class="hub-card__title">გაფრთხილება</h4></div><div class="hub-card__body">--warning-h · status-warning</div></div>
  <div class="hub-card hub-card--error"><div class="hub-card__header"><h4 class="hub-card__title">შეცდომა</h4></div><div class="hub-card__body">--error: status-error ჩარჩო, bg-input-error</div></div>
  <div class="hub-card hub-card--loading"><div class="hub-card__header"><h4 class="hub-card__title">იტვირთება</h4></div><div class="hub-card__body">--loading: opacity .6</div></div>
</div>
<div class="g">
  <div class="hub-card"><div class="hub-card__banner hub-card__banner--info"><span class="hub-card__banner-title">ბანერი (--info)</span><p style="margin:.25rem 0 .75rem">bg-hover ფონზე; --warning — badge-warning-bg.</p><button class="hub-button" type="button">გასაგებია</button></div></div>
  <a class="hub-empty-card hub-empty-card--primary" href="#"><svg><use href="#i-plus"/></svg> ახალი უბნის დამატება</a>
  <div class="hub-empty-card"><span>ჩანაწერები არ არის<br><span class="hub-empty-card__help">დაამატე პირველი ბმულით</span></span></div>
</div>
<div class="hub-stats">
  <div class="hub-stat hub-stat--clickable"><div class="hub-stat__label">თავისუფალი</div><div class="hub-stat__value">38</div></div>
  <div class="hub-stat hub-stat--clickable"><div class="hub-stat__label">გაცემული</div><div class="hub-stat__value">112</div></div>
  <div class="hub-stat hub-stat--clickable hub-stat--warning"><div class="hub-stat__label">ვადა ახლოვდება</div><div class="hub-stat__value">9</div></div>
  <div class="hub-stat hub-stat--clickable hub-stat--error"><div class="hub-stat__label">ვადაგადაცილებული</div><div class="hub-stat__value">3</div></div>
</div>
</div>`), `ბარათი — \`bg-card\` ზედაპირი 1px \`border-card\` ჩარჩოთი (ნათელში 5% შავი) და 3px რადიუსით, ჩრდილის გარეშე; სათაური, სურვილისამებრ პრეფიქსი და 36px იკონა, სხეული, ფუტერი.

- **ანატომია**: header (ველი 16px 16px 0, ქვეშ 12px) — პრეფიქსი 14px uppercase \`text-subdued\` + სათაური 17→19px/700 (ბმულად \`link\`) + იკონა 36px \`text-subdued\` მარჯვნივ; body (0 16px, 16px ვერტიკალურად); footer (0 16px 16px), ღილაკები მარჯვნივ \`--end\`-ით.
- **დაწკაპუნებადი** (\`--clickable\`): hover \`bg-hover\` .25s, სათაური \`link-hover\`. **ჩაკეცვადი**: collapse-ღილაკი \`link\` ფერით, ისარი 180° .5s.
- **სტატუსის ზოლი**: 4px ზემოთ (\`--*-h\`) ან მარცხნივ (\`--*-v\`): \`border-selected\`, \`status-success\`, \`status-warning\`, \`status-error\`. **შეცდომიანი** (\`--error\`): 1px \`status-error\` + \`bg-input-error\`. **loading**: 60%, pointer-events none.
- **ბანერი**: \`--info\` \`bg-hover\`, \`--warning\` \`badge-warning-bg\`; სათაური 17px/700.
- **ცარიელი ბარათი**: 2px წყვეტილი gray-500, \`text-subdued\`, 32px ველი; \`--primary\` — \`link\` ფერი და ჩარჩო; hover \`bg-hover\`. დამხმარე ტექსტი 14px.
- **სტატისტიკა** (\`hub-stat\`): ჯგუფში gap 0 (ჩარჩოები ერთდება), ლეიბლი 16px \`text-subdued\`, მნიშვნელობა 1.2rem; \`--warning\` \`badge-warning-bg\`, \`--error\` red-50.
- **მონაცემთა წყვილი**: ლეიბლი 14px \`text-subdued\`, მნიშვნელობა 16px; ცარიელი — italic.
- **მომხმარებელი აწვდის**: სათაურს (ბმულით თუ გვერდი აქვს), პრეფიქსს, იკონას, სხეულს, 0–2 მოქმედებას.
- **ნუ გააკეთებ**: ნუ დაადებ ჩრდილს; ნუ დაამრგვალებ 3px-ზე მეტად; ნუ გახდი მთელ ბარათს ბმულად, თუ შიგნით სხვა ღილაკია; ნუ დატოვებ სტატუსის ზოლს სიტყვის გარეშე.`);

// ---------- Feedback ----------
write('Feedback', doc('<!-- @dsCard group="უკუკავშირი" height=470 subtitle="badge-ების წყვილები; notification 4px ზოლით; toast (ნათელში სტატუსის ფონი, მუქში ჩარჩო); inline message" -->', '.wrap { padding: 1.5rem; background: var(--bg-card); } .g { display: grid; gap: 1.5rem; grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr)); }', `<div class="wrap">
<div class="hub-badges" style="margin-bottom:1.5rem"><span class="hub-badge">ნეიტრალური</span><span class="hub-badge hub-badge--default">3 ახალი</span><span class="hub-badge hub-badge--success">გაგზავნილია</span><span class="hub-badge hub-badge--warning">ვადა ახლოვდება</span><span class="hub-badge hub-badge--error">ვადაგადაცილებული</span><span class="hub-badge hub-badge--default hub-badge--large">დიდი · 17px</span></div>
<div class="g">
  <div>
    <div class="hub-notification hub-notification--info"><div class="hub-notification__header"><svg class="hub-notification__icon"><use href="#i-info"/></svg><span class="hub-notification__title">ინფორმაცია</span><button class="hub-notification__close" type="button" aria-label="დახურვა"><svg><use href="#i-close"/></svg></button></div><div class="hub-notification__body">მარცხენა 4px ზოლი status-info; ფონი bg-card.</div></div>
    <div class="hub-notification hub-notification--success"><div class="hub-notification__header"><svg class="hub-notification__icon"><use href="#i-check-circle"/></svg><span class="hub-notification__title">შენახულია</span></div></div>
    <div class="hub-notification hub-notification--warning"><div class="hub-notification__header"><svg class="hub-notification__icon"><use href="#i-alert"/></svg><span class="hub-notification__title">გაფრთხილება</span></div></div>
    <div class="hub-notification hub-notification--error"><div class="hub-notification__header"><svg class="hub-notification__icon"><use href="#i-error"/></svg><span class="hub-notification__title">შეცდომა</span></div></div>
    <div class="hub-notification hub-notification--reminder"><div class="hub-notification__header"><svg class="hub-notification__icon"><use href="#i-bell"/></svg><span class="hub-notification__title">შეხსენება</span></div></div>
  </div>
  <div>
    <div class="hub-toast hub-toast--success"><svg><use href="#i-check-circle"/></svg><span>განცხადება გაიგზავნა.</span></div>
    <div class="hub-toast hub-toast--info"><svg><use href="#i-info"/></svg><span>ახალი ვერსია ხელმისაწვდომია.</span></div>
    <div class="hub-toast hub-toast--warning"><svg><use href="#i-alert"/></svg><span>3 უბანს ვადა 2 კვირაში გასდის.</span></div>
    <div class="hub-toast hub-toast--error"><svg><use href="#i-error"/></svg><span>ვერ შეინახა — სცადე თავიდან.</span></div>
    <p class="hub-message" style="margin-top:1rem"><svg><use href="#i-info"/></svg> ჩვეულებრივი შეტყობინება ველის ქვეშ.</p>
    <p class="hub-message hub-message--success"><svg><use href="#i-check-circle"/></svg> შენახულია.</p>
    <p class="hub-message hub-message--error"><svg><use href="#i-error"/></svg> მიუთითე სწორი ელფოსტა.</p>
  </div>
</div>
</div>`), `უკუკავშირი — badge (სტატუსის ჩიპი), notification (ბარათი 4px ზოლით), toast (მოკლე შეტყობინება კუთხეში) და inline message (ველის ქვეშ). ხუთი სახეობა: info, success, warning, error, reminder (+ note).

- **badge**: 14px/500, ველი 4px 8px, 8px რადიუსი, nowrap. წყვილები: \`--default\` \`badge-default-bg\`/\`text-default\`; \`--success\` green-50/green-900; \`--warning\` orange-50/orange-1000; \`--error\` red-100/red-900 (მუქში red-1000); უმოდიფიკატორო — gray-600 ფონი. ტექსტის გარეშე არ არსებობს. \`--large\` 17→19px.
- **notification**: \`bg-card\`, 1px ჩარჩო + 4px მარცხენა ზოლი სტატუსის ფერით; თავი 8px (≥768px 12px) ველით — 24px იკონა (სტატუსის ფერი), სათაური 17→19px, დახურვა \`link\` ფერით; სხეული იკონის ქვეშ. \`--note\` — gray-300 ჩარჩო, gray-400 იკონა; \`--reminder\` — გაფრთხილების ფერით.
- **toast**: max 20rem, 8px (≥768px 16px) ველი, 3px რადიუსი, 24px იკონა; ნათელში სტატუსის ფერი ფონია თეთრი ტექსტით, მუქში gray-200 ფონი და სტატუსის ჩარჩო/იკონა. შემოდის მარჯვნიდან .25s ease-in (\`--enter\`), ერთმანეთს ქვეშ 8px.
- **message**: 14px, იკონა 16px სტატუსის ფერით; უსტატუსო — \`text-label\`; შეცდომა/გაფრთხილება ველის ქვეშ 4px.
- **ფერი**: ყოველთვის \`status-*\` ტოკენიდან, არა პალიტრიდან — მუქში ისინი თავად იცვლება (success green-400, warning orange-200, error red-600, info blue-500).
- **მომხმარებელი აწვდის**: სახეობას, სათაურს, ტექსტს, დახურვადობას.
- **ნუ გააკეთებ**: ნუ დააყრდნობ სტატუსს მარტო ფერს (სიტყვა + იკონა); ნუ დადებ toast-ში ღილაკს; ნუ გამოიყენებ ნარინჯისფერ badge-ს დეკორად.`);

// ---------- Table ----------
write('Table', doc('<!-- @dsCard group="ზედაპირები" height=280 subtitle="თავი 700 + 2px ხაზი; უჯრა 8px; --striped bg-page; --hover gray-100; დალაგების აქტიური სვეტი link; ცარიელი italic" -->', '.wrap { padding: 1rem; }', `<div class="wrap">
<table class="hub-table hub-table--bordered hub-table--striped hub-table--hover">
  <caption class="hub-table__caption" style="padding:.5rem">უბნები — 4 ჩანაწერი</caption>
  <thead><tr><th><button class="hub-table__sort hub-table__sort--active" type="button">№ <svg><use href="#i-sort"/></svg></button></th><th><button class="hub-table__sort" type="button">სახელი <svg><use href="#i-sort"/></svg></button></th><th>ვისთანაა</th><th>ვადა</th><th>სტატუსი</th></tr></thead>
  <tbody>
    <tr><td>12</td><td><a class="hub-link" href="#">რუსთაველის ქ. 1–40</a></td><td>დათო ა.</td><td class="hub-phone">2026-11-02</td><td><span class="hub-badge hub-badge--default">გაცემული</span></td></tr>
    <tr><td>13</td><td><a class="hub-link" href="#">რუსთაველის ქ. 41–80</a></td><td class="hub-empty-value">—</td><td class="hub-empty-value">—</td><td><span class="hub-badge hub-badge--success">თავისუფალი</span></td></tr>
    <tr><td>14</td><td><a class="hub-link" href="#">კოსტავას ქ.</a></td><td>ლელა ს.</td><td>2026-09-30</td><td><span class="hub-badge hub-badge--warning">ვადა ახლოვდება</span></td></tr>
    <tr><td>15</td><td><a class="hub-link" href="#">კორპ. 1 · სად. 1</a></td><td>ნინო კ.</td><td>2026-08-01</td><td><span class="hub-badge hub-badge--error">ვადაგადაცილებული</span></td></tr>
  </tbody>
</table>
</div>`), `ცხრილი — \`bg-card\` ფონზე (მუქში გამჭვირვალე), თავი 700 წონით და 2px gray-100 ხაზით, უჯრები 8px ველით; ვარიანტები: \`--bordered\` (1px gray-100 ხაზები), \`--striped\` (კენტი რიგები \`bg-page\`), \`--hover\` (რიგი gray-100), \`--condense\` (4px).

- **caption** ზემოთ, მარცხნივ, 14px \`text-subdued\`. **დალაგება**: თავის ღილაკი უჩარჩოო, 14px ისრით; hover \`link-hover\`, აქტიური სვეტი \`link\`.
- **უჯრა**: ტექსტი \`text-default\`; ბმული \`link\`; ცარიელი — italic \`text-subdued\` („—“); თარიღი/ნომერი \`hub-phone\` (ltr, nowrap); სტატუსი badge-ით.
- **მუქი თემა**: ხაზები gray-300, ფონი გამჭვირვალე — ცხრილი გვერდის ფონზე ზის.
- **მობილური** (<768): რიგები ბარათებად იშლება (\`--responsive-cards\` წყაროში): ყოველი უჯრა სვეტის სახელით \`text-subdued\`-ით. აქ — გარე კონტეინერი \`overflow-x: auto\`.
- **მომხმარებელი აწვდის**: სვეტებს (რომელია დალაგებადი), რიგებს, caption-ს.
- **ნუ გააკეთებ**: ნუ დაამრგვალებ; ნუ დადებ ჩრდილს; ნუ გამოიყენებ ფერს რიგის მდგომარეობისთვის — badge-ს სვეტში.`);

// ---------- HomeLinks ----------
write('HomeLinks', doc('<!-- @dsCard group="მთავარი გვერდი" height=420 subtitle="goto ძიება (52px, 20px ტექსტი, 8px, shadow-search); ბმულთა ბლოკი 8px რადიუსით; ჯგუფის ბარათი home-link-ებით" -->', '.wrap { padding: 1.5rem; display: grid; gap: 1.5rem; grid-template-columns: 1fr 260px; } .group { padding-bottom: .5rem; border: 1px solid var(--gray-150); border-radius: var(--radius-lg); background: var(--bg-card); } .group .hub-home-link, .group .hub-home-heading { margin: 0 .5rem; padding-left: .5rem; padding-right: .5rem; }', `<div class="wrap">
<div>
  <div class="hub-goto hub-goto--raised" style="margin-bottom:1.5rem">
    <svg class="hub-goto__icon"><use href="#i-search"/></svg>
    <input class="hub-goto__input" type="search" placeholder="ძებნა" value="უბნები" aria-label="ძებნა">
    <button class="hub-goto__mic" type="button" aria-label="ხმით"><svg><use href="#i-mic"/></svg></button>
    <div class="hub-goto__quick"><a href="#">ჩემი პროფილი</a><a href="#">დაბინავების სია</a><a href="#">JW დოკუმენტები</a><a href="#">ჩემი განცხადებები</a></div>
  </div>
  <div class="group">
    <div class="hub-groups-header" style="border-radius:8px 8px 0 0"><div><span class="hub-home-prefix">კრება</span><h3 class="hub-groups-header__heading">ზუგდიდი</h3></div><svg class="hub-groups-header__icon"><use href="#i-people"/></svg></div>
    <a class="hub-home-link" href="#">საკუთარი ტერიტორია</a><a class="hub-home-link" href="#">შეხვედრის განრიგი</a><a class="hub-home-link" href="#">ძებნა</a><a class="hub-home-link" href="#">ადმინისტრირება</a>
  </div>
</div>
<div>
  <p class="hub-home-heading" style="padding:0"><svg width="16" height="16"><use href="#i-calendar"/></svg> სამომავლო გეგმები</p>
  <ul class="hub-link-block">
    <li><a class="hub-link-block__item hub-link-block__item--sidebar" href="#"><span><span class="hub-link-block__prefix">შაბ, 3 ოქტ. 2026</span><br><span class="hub-link-block__title">სარაიონო კონგრესი</span></span><span class="hub-badge hub-badge--error">ვადაგადაცილებული</span></a></li>
    <li><a class="hub-link-block__item hub-link-block__item--sidebar" href="#"><span><span class="hub-link-block__prefix">ხუთ, 15 ოქტ. 2026</span><br><span class="hub-link-block__title">უბნის დაბრუნება</span></span><span class="hub-link-block__due">2 კვირა</span></a></li>
  </ul>
  <p class="hub-home-heading" style="padding:0;margin-top:1.5rem"><svg width="16" height="16"><use href="#i-doc"/></svg> ახალი დოკუმენტები</p>
  <ul class="hub-link-block"><li><span class="hub-link-block__item hub-link-block__item--sidebar hub-link-block__item--disabled">ახალი დოკუმენტები არ გაქვთ</span></li></ul>
</div>
</div>`), `მთავარი გვერდის ელემენტები — ძიების ველი (\`goto\`), ჯგუფის ბარათი ბმულების სიით და ბმულთა ბლოკი (სიახლეები, დოკუმენტები, კალენდარი) გვერდით პანელში.

- **ძიება**: max 1068px (\`size-home\`), 8px რადიუსი; ველი 52px — 20px ტექსტი \`link-hover\` ფერით (მუქში \`text-default\` gray-200 ფონზე), 48px მარცხნივ 24px იკონისთვის (\`link-nav\`), მიკროფონი მარჯვნივ \`link\`; გახსნისას \`shadow-search\` და გვერდის სკრიმი \`bg-scrim\`. ქვეშ სწრაფი ბმულები 14px \`link-nav\`, hover \`bg-hover\`; სიის სათაური 12px/700.
- **ჯგუფის ბარათი**: \`bg-card\`, 8px რადიუსი, 1px gray-150 ჩარჩო, თავი gray-100 ფონზე, მუქში უფონო (პრეფიქსი 14px, მუქში \`text-section\` + სათაური 16px/700 \`text-section\` + 36px იკონა), ქვეშ \`hub-home-link\`-ები — 16px \`link\`, 8px ველი და 8px გვერდითი დაშორება, hover \`bg-hover\` + \`link-nav\`, active \`bg-active\`.
- **ბმულთა ბლოკი**: ელემენტები 1px \`border-subtle\` ჩარჩოთი ერთმანეთს ეკვრის, პირველი/ბოლო 8px რადიუსით; პრეფიქსი 14px \`text-subdued\`, სათაური 16px; მარჯვნივ badge ან ვადა 14px; hover \`bg-hover\` + \`link-nav\` (მუქში blue-100/blue-300), active \`bg-active\`. \`--sidebar\` — სვეტად, ≥768px უჩარჩოო. \`--disabled\` — გამჭვირვალე, italic \`text-disabled\`.
- **სექციის სათაური**: 16px/700 \`text-section\`, 16px იკონით, ქვეშ 16px.
- **მომხმარებელი აწვდის**: ჯგუფებს (სახელი, პრეფიქსი, იკონა, 2–8 ბმული), ბლოკის ელემენტებს (პრეფიქსი, სათაური, badge/ვადა).
- **ნუ გააკეთებ**: ნუ დაამრგვალებ ბლოკის შუა ელემენტებს; ნუ დადებ ბლოკს ჩრდილს; ნუ გახდი სექციის სათაურს ბმულად — „მეტის ნახვა“ ცალკე.`);
console.log('done');
