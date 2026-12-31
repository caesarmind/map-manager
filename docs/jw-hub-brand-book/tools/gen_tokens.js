// JW Hub-ის ტოკენების გენერატორი → ../project/tokens.json
// წყარო: hub.jw.org/home/styles-ND5WM2YB.css (:root პალიტრა ნათელ/მუქ თემაში) და კომპონენტების წესები;
// სემანტიკური როლები ამ ფაილშია აღწერილი (იხ. README.md ამავე საქაღალდეში).
// გამოყენება: node gen_tokens.js [--css styles.css] [--contrast]
//   --css       პალიტრა ხელახლა ამოიღოს CSS-ის :root წესებიდან (ჩაშენებულის ნაცვლად) და შეადაროს
//   --contrast  დაბეჭდოს კონტრასტის ცხრილი README-სთვის
const fs = require('fs');
const path = require('path');

// ---------- პალიტრა (:root, ნათელი) და მუქი თემის გადაფარვა ----------
const STEPS = ['50', '100', '150', '200', '300', '400', '500', '600', '700', '800', '900', '1000'];
const LIGHT = {
  gray: { 0: '#ffffff', 50: '#f4f4f4', 100: '#e8e8e8', 150: '#e0e0e0', 200: '#d1d1d1', 300: '#b5b5b5', 400: '#999999', 500: '#8d8d8d', 600: '#6f6f6f', 700: '#5e5e5e', 800: '#474747', 900: '#333333', 1000: '#262626' },
  blue: { 50: '#f3f6fb', 100: '#e7edf6', 150: '#dbe5f1', 200: '#cedced', 300: '#a9c1df', 400: '#84a6d1', 500: '#5f8bc3', 600: '#4171ae', 700: '#386195', 800: '#2a4970', 900: '#213957', 1000: '#18293f' },
  'jw-blue': { 50: '#dee7f1', 100: '#8ba3cc', 200: '#7f9ac6', 300: '#7491c1', 400: '#6888bc', 500: '#5c7eb7', 600: '#5075b2', 700: '#4a6da7', 800: '#45659b', 900: '#405e8f', 1000: '#103245' },
  green: { 50: '#dff8ef', 100: '#c3f1cf', 150: '#8ce5a2', 200: '#62db81', 300: '#39d25f', 400: '#2bbe50', 500: '#28b04a', 600: '#25a244', 700: '#1f8639', 800: '#1b7933', 900: '#155d27', 1000: '#0f411b' },
  orange: { 50: '#ffefe3', 100: '#ffddc1', 150: '#ffca9f', 200: '#ffb77d', 300: '#ffa55b', 400: '#ff9239', 500: '#ff7f17', 600: '#ff7606', 700: '#f46e00', 800: '#e36600', 900: '#c15700', 1000: '#9f4700' },
  red: { 50: '#fce7e9', 100: '#f8c9cd', 150: '#f29ca4', 200: '#eb5f6c', 300: '#e53243', 400: '#ca1a2a', 500: '#bb1827', 600: '#ac1624', 700: '#9d1421', 800: '#8e121e', 900: '#700e17', 1000: '#520a11' },
  yellow: { 50: '#fff7da', 100: '#fff0b8', 150: '#ffeda7', 200: '#ffe685', 300: '#ffdf63', 400: '#ffdb52', 500: '#ffd430', 600: '#ebba00', 700: '#c99f00', 800: '#a78400', 900: '#856a00', 1000: '#634f00' },
};
// მუქ თემაში სკალა ამობრუნებულია (50 ↔ 1000); gray-0/50 შავია, 150-ს 100-ის მნიშვნელობა აქვს
const DARK = {
  gray: { 0: '#000000', 50: '#000000', 100: '#262626', 150: '#262626', 200: '#333333', 300: '#474747', 400: '#5e5e5e', 500: '#6f6f6f', 600: '#8d8d8d', 700: '#999999', 800: '#b5b5b5', 900: '#d1d1d1', 1000: '#e0e0e0' },
  blue: { 50: '#18293f', 100: '#213957', 150: '#213957', 200: '#2a4970', 300: '#386195', 400: '#4171ae', 500: '#5f8bc3', 600: '#84a6d1', 700: '#a9c1df', 800: '#cedced', 900: '#dbe5f1', 1000: '#e7edf6' },
  'jw-blue': { 50: '#103245', 100: '#405e8f', 150: '#405e8f', 200: '#45659b', 300: '#4a6da7', 400: '#5075b2', 500: '#5c7eb7', 600: '#6888bc', 700: '#7491c1', 800: '#7f9ac6', 900: '#8ba3cc', 1000: '#dee7f1' },
  green: { 50: '#0f411b', 100: '#155d27', 150: '#155d27', 200: '#1b7933', 300: '#1f8639', 400: '#25a244', 500: '#28b04a', 600: '#2bbe50', 700: '#39d25f', 800: '#62db81', 900: '#8ce5a2', 1000: '#c3f1cf' },
  orange: { 50: '#9f4700', 100: '#c15700', 150: '#c15700', 200: '#e36600', 300: '#f46e00', 400: '#ff7606', 500: '#ff7f17', 600: '#ff9239', 700: '#ffa55b', 800: '#ffb77d', 900: '#ffca9f', 1000: '#ffddc1' },
  red: { 50: '#520a11', 100: '#700e17', 150: '#700e17', 200: '#8e121e', 300: '#9d1421', 400: '#ac1624', 500: '#bb1827', 600: '#ca1a2a', 700: '#e53243', 800: '#eb5f6c', 900: '#f29ca4', 1000: '#f8c9cd' },
  yellow: { 50: '#634f00', 100: '#856a00', 150: '#856a00', 200: '#a78400', 300: '#c99f00', 400: '#ebba00', 500: '#ffd430', 600: '#ffdb52', 700: '#ffdf63', 800: '#ffe685', 900: '#ffeda7', 1000: '#fff0b8' },
};
const HUE_KA = {
  gray: 'ნაცრისფერი (ნეიტრალური, უქვეტონო)', blue: 'ლურჯი — ინტერაქციის ფერი', 'jw-blue': 'jw.org-ის ლურჯი',
  green: 'მწვანე — წარმატება/პროგრესი', orange: 'ნარინჯისფერი — JW Hub-ის ბრენდი და გაფრთხილება',
  red: 'წითელი — შეცდომა/საშიში მოქმედება', yellow: 'ყვითელი — ხაზგასმა და შეცდომიანი ველის ფონი',
};
// კონკრეტული როლები საფეხურების მიხედვით (CSS-ის კომპონენტებიდან)
const STEP_ROLE = {
  'gray-0': 'ბარათის, ცხრილის, ველის ფონი ნათელში; მუქში სუფთა შავი (ბარათი gray-100-ზე გადადის).',
  'gray-50': 'გვერდის ფონი (body), popper-ის და მოდალის ფონი; ტექსტი მუქ ღილაკებზე.',
  'gray-100': 'გვერდითი ნავიგაციისა და ჩვეულებრივი ღილაკის ფონი, ცხრილის ხაზები; მუქში — ბარათი, ზედა ზოლი, ფუტერი.',
  'gray-150': 'ფუტერისა და breadcrumb-ის ფონი, ბარათის/ბმულთა ბლოკის ჩარჩო, badge--default.',
  'gray-200': 'ველისა და ღილაკის ჩარჩო, გამყოფი (divider), გადამრთველის ბილიკი; მუქში ღილაკისა და ველის ფონი.',
  'gray-300': 'ჩარჩო hover-ზე, საფეხურის ბეჯი, სქროლბარი; მუქში ბარათის ჩარჩო.',
  'gray-400': 'note-ტიპის შეტყობინების იკონა.',
  'gray-500': 'ცარიელი ბარათის წყვეტილი ჩარჩო, ძიების იკონა, გამორთული ბმულის ტექსტი.',
  'gray-600': 'მეორეული ტექსტი: ველის აღწერა, ქვესათაური, ცხრილის წარწერა, ცარიელი მნიშვნელობა (italic).',
  'gray-700': 'ველის ლეიბლი, გვერდითი ნავიგაციის ტექსტი, breadcrumb-ის აქტიური პუნქტი.',
  'gray-800': 'სექციის სათაური მთავარ გვერდზე, „ჩატვირთვა“ ღილაკის ტექსტი.',
  'gray-900': 'ძირითადი ტექსტი (body), ზედა ნავიგაციის ფონი ნათელში, ღილაკის ტექსტი.',
  'gray-1000': 'გვერდის სათაური, ფუტერის ტექსტი, ზედა ნავიგაციის hover; მუქში ტექსტი ღილაკებზე.',
  'blue-50': 'hover-ფონი ბარათებზე, ბმულებზე, ველებზე; ინფო-ბანერი; ცარიელი ბარათის hover.',
  'blue-100': 'აქტიური ფილტრი/გადამრთველი, მენიუს hover, ფილტრის მთვლელი; ბმულთა ბლოკის hover მუქში.',
  'blue-150': 'active (დაჭერილი) ფონი ბმულებსა და ბარათებზე, აქტიური ფილტრის hover.',
  'blue-200': 'ფილტრის ჩარჩო hover-ზე, გადამრთველის active; მუქში პირველადი ღილაკის hover.',
  'blue-300': 'არჩეული ბარათის ჩარჩო, გადამრთველის hover; მუქში პირველადი ღილაკის ფონი.',
  'blue-400': 'გამოსახულების ფონი; ბმულთა ბლოკის active ჩარჩო მუქში.',
  'blue-500': 'ინფო-იკონა მუქში, არჩეული ბარათის ზოლი მუქში, პრეფიქსის hover.',
  'blue-600': 'ბმული, ფოკუსის ჩარჩო, სვეტის დალაგების აქტიური ღილაკი, ჩამრთველის ნიშანი, არჩეული ბარათის ზოლი.',
  'blue-700': 'პირველადი ღილაკი, გვერდითი ნავიგაციისა და breadcrumb-ის ბმული, „ზემოთ“ ღილაკი, pill--primary.',
  'blue-800': 'ბმულის hover, ფილტრის ტექსტი, გადამრთველის ტექსტი, სპინერი, პირველადი ღილაკის hover.',
  'blue-900': 'პირველადი ღილაკის ფოკუსი, ჩამრთველის ჩარჩო, ფილტრის აქტიური ტექსტი.',
  'blue-1000': 'პირველადი ღილაკის active.',
  'jw-blue-700': 'jw.org-ის ლურჯი #4a6da7 (.jw-org-blue) — მხოლოდ jw.org-ის ბმულის/ლოგოს გვერდით.',
  'green-50': 'badge--success-ის ფონი.',
  'green-200': 'პროგრესის ზოლი მუქში.',
  'green-400': 'პროგრესის ზოლი; მუქში წარმატების იკონა/ჩარჩო.',
  'green-700': 'წარმატების იკონა, notification--success ჩარჩო, toast-success, პროგრესის წრე.',
  'green-900': 'badge--success-ის ტექსტი.',
  'orange-50': 'badge--warning-ისა და გაფრთხილების ბანერის ფონი.',
  'orange-100': 'გაფრთხილების სტატისტიკის hover; პროგრესი მუქში.',
  'orange-200': 'მუქში გაფრთხილების იკონა/ჩარჩო/toast.',
  'orange-500': 'გაფრთხილების პროგრესის ზოლი, მიკროფონის აქტიური მდგომარეობა.',
  'orange-600': 'გაფრთხილების პროგრესის წრე.',
  'orange-800': 'JW Hub-ის ბრენდის ნარინჯისფერი (#e36600, .jw-hub-orange): ლოგოს ფილა; გაფრთხილების იკონა, ჩარჩო, toast-warning.',
  'orange-1000': 'badge--warning-ისა და გაფრთხილების მნიშვნელობის ტექსტი.',
  'red-100': 'badge--error-ის ფონი (ვადაგადაცილებული).',
  'red-200': 'შეცდომის პროგრესის ზოლი.',
  'red-400': 'შეცდომის იკონა, შეცდომიანი ველის ჩარჩო, notification--error, toast-error, პროგრესის წრე.',
  'red-500': 'საშიში ღილაკი (button--danger).',
  'red-600': 'საშიში ღილაკის hover; მუქში შეცდომის ჩარჩო/იკონა.',
  'red-700': 'საშიში ღილაკის active.',
  'red-800': 'შეცდომიანი მნიშვნელობის ტექსტი (data__pair--error).',
  'red-900': 'badge--error-ის ტექსტი.',
  'red-1000': 'badge--error-ის ტექსტი მუქში.',
  'yellow-50': 'შეცდომიანი ველის/ბარათის ფონი ნათელში.',
  'yellow-100': 'ხაზგასმის ანიმაცია (emphasisAnimation).',
};

function paletteTokens() {
  const out = [];
  for (const hue of Object.keys(LIGHT)) {
    const steps = hue === 'gray' ? ['0', ...STEPS] : STEPS;
    for (const s of steps) {
      const name = `${hue}-${s}`;
      const l = LIGHT[hue][s], d = DARK[hue][s];
      if (!l) continue; // jw-blue-150 წყაროში მხოლოდ მუქ თემაშია — ნათელი მნიშვნელობის გარეშე ტოკენი არ იქმნება
      const role = STEP_ROLE[name] ? ' ' + STEP_ROLE[name] : ' პალიტრის საფეხური; UI-ში სემანტიკური ტოკენით მიმართე.';
      out.push({ name, value: l === d ? l : { light: l, dark: d }, usage: `${HUE_KA[hue]}, საფეხური ${s}.${role}${l === d ? ' ორივე თემაში ერთი და იგივე.' : ''}` });
    }
  }
  return out;
}

// ---------- სემანტიკური ტოკენები ----------
const A = (l, d) => (d && d !== l ? { light: `{${l}}`, dark: `{${d}}` } : `{${l}}`);
const SEMANTIC = [
  { name: 'brand-orange', value: '#e36600', usage: 'JW Hub-ის ბრენდის ნარინჯისფერი (.jw-hub-orange, = orange-800 ნათელში): ლოგოს ფილა ზედა ზოლში — 48×48, გვერდითი ნავიგაციის მქონე გვერდზე ≥900px 220px სიგანის ბლოკი ჰამბურგერით; ორივე თემაში უცვლელი. სხვაგან UI-ში არ გამოიყენება — გაფრთხილება ცალკე status-warning-ს იყენებს.' },
  { name: 'brand-jw-blue', value: '#4a6da7', usage: 'jw.org-ის ლურჯი (.jw-org-blue): ფუტერში jw.org-ის ლოგოს ფილა და login.jw.org-ის ღილაკები. Hub-ის ინტერფეისში აქცენტი არაა — ინტერაქცია blue-სკალაზეა.' },
  { name: 'bg-page', value: A('gray-50'), usage: 'გვერდის ფონი (body): ნათელში ღია ნეიტრალური #f4f4f4, მუქში სუფთა შავი. site.webmanifest-ში ჯერ ისევ ძველი თბილი ფერებია (#f8f8f7 / #373433).' },
  { name: 'bg-card', value: A('gray-0', 'gray-100'), usage: 'ბარათი, ბმულთა ბლოკი, ცხრილი, ველი, გვერდითი პანელი მთავარ გვერდზე. ნათელში თეთრი gray-0, მუქში gray-100 (#262626) — ბარათი ფონისგან ტონით განსხვავდება, ჩრდილის გარეშე.' },
  { name: 'bg-top-nav', value: A('gray-900', 'gray-100'), usage: 'ზედა ნავიგაციის ზოლი (48px): ნათელში მუქი gray-900 #333333 — ერთადერთი მუქი ზედაპირი ნათელ თემაში; მუქში gray-100.' },
  { name: 'bg-side-nav', value: A('gray-100'), usage: 'გვერდითი ნავიგაცია (220px): gray-100; ბმულის hover/აქტიური — gray-150, მუქში gray-200.' },
  { name: 'bg-footer', value: A('gray-150'), usage: 'ფუტერი (layout__footer): gray-150; მუქში ზემოდან 1px gray-200 ხაზი.' },
  { name: 'bg-control', value: A('gray-100', 'gray-200'), usage: 'ჩვეულებრივი ღილაკის ფონი: gray-100 ნათელში, gray-200 მუქში; hover — ერთი საფეხურით მუქი (gray-200 / gray-300), active — gray-300 / gray-200.' },
  { name: 'bg-input', value: A('gray-0', 'gray-200'), usage: 'ტექსტური ველი, ჩამრთველი, გასუფთავების ღილაკი: ნათელში თეთრი, მუქში gray-200 (#333333).' },
  { name: 'bg-input-error', value: A('yellow-50', 'gray-200'), usage: 'შეცდომიანი ველის/ბარათის ფონი — ნათელში ღია ყვითელი yellow-50 წითელ ჩარჩოსთან ერთად; მუქში ფონი არ იცვლება.' },
  { name: 'bg-hover', value: A('blue-50'), usage: 'hover-ფონი ინტერაქციულ ზედაპირებზე: ბარათი (card--clickable), ბმულთა ბლოკი, ველი, ცარიელი ბარათი, პროცესის სექცია, ინფო-ბანერი.' },
  { name: 'bg-selected', value: A('blue-100'), usage: 'არჩეული/აქტიური მდგომარეობის ფონი: აქტიური ფილტრი და გადამრთველი, მენიუს hover, expander-ის აქტიური თავი, ფილტრის მთვლელი.' },
  { name: 'bg-active', value: A('blue-150'), usage: 'დაჭერილი (active) ფონი ბმულებზე, ბარათებზე, აქტიური ფილტრის hover.' },
  { name: 'bg-popover', value: A('gray-50', 'gray-100'), usage: 'popper/მოდალის ფონი: gray-50 ნათელში (gray-200 ჩარჩოთი და 0 0 5px ჩრდილით), gray-100 მუქში.' },
  { name: 'bg-scrim', value: { light: '#f8f8f899', dark: '#00000099' }, usage: 'ფონის ჩაბნელება ღია ძიების მენიუს უკან (home:before): ნათელში 60% თეთრი blur-ით, მუქში 60% შავი.' },
  { name: 'text-default', value: A('gray-900'), usage: 'ძირითადი ტექსტი (body, ღილაკი, ბარათის ტექსტი, შეტყობინება): gray-900 — ნათელში #333333, მუქში #d1d1d1 (არასდროს სუფთა თეთრი).' },
  { name: 'text-heading', value: A('gray-1000'), usage: 'გვერდის სათაური (page__heading, 500), ფუტერის ტექსტი, პროფილის სახელი, ველის ლეიბლი ფოკუსზე.' },
  { name: 'text-subdued', value: A('gray-600', 'gray-700'), usage: 'მეორეული ტექსტი: ქვესათაური, ველის აღწერა, ბარათის პრეფიქსი (uppercase), ცხრილის caption, ცარიელი მნიშვნელობა italic-ით. მუქში gray-700.' },
  { name: 'text-label', value: A('gray-700'), usage: 'ველის ლეიბლი (.875rem 700), გვერდითი ნავიგაციის ჩვეულებრივი ტექსტი, breadcrumb-ის მიმდინარე პუნქტი, „არასავალდებულო“ წარწერა.' },
  { name: 'text-section', value: A('gray-800'), usage: 'სექციის სათაური მთავარ გვერდზე (home-heading, 1rem 700) და ჯგუფის სათაური; პრეფიქსი მუქში.' },
  { name: 'text-disabled', value: A('gray-500'), usage: 'გამორთული ბმულთა ბლოკის ტექსტი (italic), ძიების შეტყობინება, სწრაფი კლავიშის მინიშნება. ღილაკი გამორთვისას ფერს არ იცვლის — opacity .6.' },
  { name: 'text-on-top-nav', value: A('gray-100', 'gray-1000'), usage: 'ზედა ზოლის სათაური და იკონები: ნათელში gray-100 მუქ ზოლზე, მუქში gray-1000 (#e0e0e0). ბმულები ზოლში uppercase .875rem, gray-50 ფერით.' },
  { name: 'text-on-primary', value: A('gray-50', 'gray-1000'), usage: 'ტექსტი პირველად/საშიშ ღილაკზე და pill--primary-ზე: ნათელში gray-50 (ღია ნეიტრალური), მუქში gray-1000 (ღია ნაცრისფერი, არა შავი).' },
  { name: 'link', value: A('blue-600'), usage: 'ბმული ტექსტში და ბარათში, button--link, ბარათის collapse-ღილაკი, ცარიელი ბარათის იკონა, სვეტის აქტიური დალაგება. ხაზგასმის გარეშე, hover-ზე ხაზგასმული.' },
  { name: 'link-hover', value: A('blue-800'), usage: 'ბმულის hover/focus, ფილტრის და გადამრთველის ტექსტი, expander-ის თავი, სპინერი, ძიების ველის ტექსტი.' },
  { name: 'link-nav', value: A('blue-700'), usage: 'გვერდითი ნავიგაციისა და breadcrumb-ის ბმული, ფუტერის ბმული, ბმულთა ბლოკის hover-ტექსტი, ფილტრის მთვლელის ტექსტი.' },
  { name: 'button-primary', value: A('blue-700', 'blue-300'), usage: 'პირველადი ღილაკის ფონი და ჩარჩო: ნათელში blue-700 #386195, მუქში blue-300 (#386195 — იგივე ფერი, სკალა ამობრუნებულია). hover/focus — blue-900 / blue-200, active — blue-1000.' },
  { name: 'button-danger', value: A('red-500'), usage: 'საშიში ღილაკი (წაშლა, გაუქმება შეუქცევადად): red-500 #bb1827 ორივე თემაში; hover red-600, active red-700. ტექსტი text-on-primary.' },
  { name: 'border-card', value: { light: '#0000000d', dark: '#474747' }, usage: 'ბარათის ჩარჩო: ნათელში 5% შავი (თითქმის უხილავი — ბარათს ფონის ტონი გამოყოფს), მუქში gray-300. ბმულთა ბლოკზე ნათელში gray-150.' },
  { name: 'border-default', value: A('gray-200'), usage: '1px ჩარჩო ველზე, ჩვეულებრივ ღილაკზე, fieldset--bordered-ზე, popper-ზე; divider 2px 50%-ით.' },
  { name: 'border-subtle', value: A('gray-150', 'gray-300'), usage: 'ბმულთა ბლოკის, action-ღილაკის, expander-ის, ფილტრ-pill-ის ჩარჩო; მუქში gray-300 (action-ღილაკზე gray-200). ცხრილის ხაზები gray-100 / gray-300.' },
  { name: 'border-input', value: A('gray-200', 'gray-600'), usage: 'ტექსტური ველის ჩარჩო: ნათელში gray-200, მუქში gray-600 (#8d8d8d) — ველი მუქ ფონზე ხილული უნდა დარჩეს.' },
  { name: 'border-selected', value: A('blue-600', 'blue-500'), usage: 'არჩეული ბარათის .25rem ზოლი (ზემოთ ან მარცხნივ), ჩამრთველის ჩარჩო; მუქში blue-500.' },
  { name: 'focus-ring', value: A('blue-600'), usage: 'ფოკუსის კონტური: 1px solid blue-600 ველებზე, ღილაკებზე, ჩამრთველებზე; პირველად ღილაკზე 2px blue-500 2px დაშორებით.' },
  { name: 'status-success', value: A('green-700', 'green-400'), usage: 'წარმატება: notification--success ჩარჩო, toast-success, შეტყობინების იკონა, პროცესის დასრულებული ნაბიჯი, პროგრესის წრე. მუქში green-400.' },
  { name: 'status-warning', value: A('orange-800', 'orange-200'), usage: 'გაფრთხილება და შეხსენება: notification--warning/--reminder ჩარჩო, toast-warning, იკონა, card--warning ზოლი. ნათელში იგივე #e36600, რაც ბრენდის ნარინჯისფერი; მუქში orange-200 (#e36600 ისევ).' },
  { name: 'text-warning', value: A('orange-1000', 'orange-600'), usage: 'გაფრთხილების ტექსტი (პატარა ასოები). status-warning ტექსტად სუსტია (3.4:1 ნათელში, 4.4:1 მუქში), ამიტომ ტექსტს ეს ფერი აქვს, იკონასა და ჩარჩოს — status-warning. ubnebi-ს დამატებაა, Hub-ში ცალკე არ არის.' },
  { name: 'text-success', value: A('green-800', 'green-600'), usage: 'წარმატების ტექსტი („✓ გაგზავნილია“): ყველა ფონზე ≥4.5:1, არჩეულ სტრიქონზეც. იკონასა და ჩარჩოს — status-success. ubnebi-ს დამატება.' },
  { name: 'text-error', value: A('red-400', 'red-900'), usage: 'შეცდომის და წაშლის ტექსტი: მუქში status-error ბარათზე მხოლოდ 2.7:1-ია. იკონასა და ჩარჩოს — status-error. ubnebi-ს დამატება.' },
  { name: 'status-error', value: A('red-400', 'red-600'), usage: 'შეცდომა: notification--error, toast-error, შეცდომიანი ველის ჩარჩო და ზოლი, სიმბოლოთა მთვლელი, card--error ზოლი. მუქში red-600 (#ca1a2a — იგივე ფერი).' },
  { name: 'status-info', value: A('blue-600', 'blue-500'), usage: 'ინფორმაცია: notification--info ჩარჩო, toast-info, იკონა; მუქში blue-500.' },
  { name: 'badge-default-bg', value: A('gray-150', 'gray-200'), usage: 'ნეიტრალური badge-ის ფონი (badge--default), ტექსტი text-default.' },
  { name: 'badge-neutral-bg', value: A('gray-600'), usage: 'უმოდიფიკატორო badge: gray-600 ფონი, ტექსტი gray-50 ნათელში / gray-1000 მუქში.' },
  { name: 'badge-error-bg', value: A('red-100'), usage: 'badge--error (ვადაგადაცილებული, home-link-block__age--late): red-100 ფონი.' },
  { name: 'badge-error-text', value: A('red-900', 'red-1000'), usage: 'badge--error-ის ტექსტი: red-900 ნათელში, red-1000 მუქში.' },
  { name: 'badge-success-bg', value: A('green-50'), usage: 'badge--success ფონი green-50.' },
  { name: 'badge-success-text', value: A('green-900'), usage: 'badge--success ტექსტი green-900 ორივე თემაში.' },
  { name: 'badge-warning-bg', value: A('orange-50'), usage: 'badge--warning ფონი orange-50 (და გაფრთხილების სტატისტიკის ბარათი).' },
  { name: 'badge-warning-text', value: A('orange-1000'), usage: 'badge--warning ტექსტი orange-1000; იგივე ფერით data__pair--warning მნიშვნელობა.' },
  { name: 'progress', value: A('green-400', 'green-200'), usage: 'პროგრესის ზოლის შევსება (progress-bar): green-400; ბილიკი gray-100 / gray-300; გაფრთხილება orange-500 / orange-100, შეცდომა red-200.' },
  { name: 'switch-on', value: A('blue-600', 'blue-300'), usage: 'ჩართული გადამრთველის ბილიკი; გამორთული — gray-200 ჩარჩოთი; სახელური gray-0 / gray-800.' },
  { name: 'step-badge', value: A('gray-300'), usage: 'ნაბიჯების ბეჯი (28px წრე): gray-300 ფონი, აქტიური — blue-700 / blue-300, გასავლელი — blue-150 ფონი blue-700 ტექსტით.' },
];

// ---------- ტიპოგრაფია ----------
const TYPE = {
  fonts: [],
  families: {
    sans: '"Noto Sans Georgian", "Noto Sans", Arial, "Arial Unicode MS", sans-serif',
    serif: '"Noto Serif Georgian", "Noto Serif", Georgia, serif',
    mono: 'monospace',
  },
  groups: [
    { name: 'გვერდის სათაურები (page__heading, 500; ≥768px უფრო დიდი)', family: 'sans', styles: [
      { name: 'page-title', fontSize: '31px', lineHeight: 1.25, fontWeight: 500 },
      { name: 'page-title-compact', fontSize: '26px', lineHeight: 1.25, fontWeight: 500 },
      { name: 'heading-secondary', fontSize: '26px', lineHeight: 1.25, fontWeight: 500 },
      { name: 'heading-secondary-compact', fontSize: '23px', lineHeight: 1.25, fontWeight: 500 },
      { name: 'heading-tertiary', fontSize: '22px', lineHeight: 1.25, fontWeight: 500 },
      { name: 'heading-tertiary-compact', fontSize: '20px', lineHeight: 1.25, fontWeight: 700 },
      { name: 'subheading', fontSize: '26px', lineHeight: 1.25, fontWeight: 400 },
      { name: 'subheading-secondary', fontSize: '22px', lineHeight: 1.25, fontWeight: 400 },
    ] },
    { name: 'ბარათი და სექციები', family: 'sans', styles: [
      { name: 'card-title', fontSize: '19px', lineHeight: 1.25, fontWeight: 700 },
      { name: 'card-title-compact', fontSize: '17px', lineHeight: 1.25, fontWeight: 700 },
      { name: 'section-heading', fontSize: '16px', lineHeight: 1.45, fontWeight: 700 },
      { name: 'prefix-heading', fontSize: '14px', lineHeight: 1.25, fontWeight: 400, letterSpacing: '0.4px', textTransform: 'uppercase' },
      { name: 'stat-value', fontSize: '19.2px', lineHeight: 1.25, fontWeight: 400 },
      { name: 'stat-value-large', fontSize: '20px', lineHeight: 1.25, fontWeight: 400 },
    ] },
    { name: 'ტექსტი', family: 'sans', styles: [
      { name: 'body', fontSize: '16px', lineHeight: 1.45, fontWeight: 400 },
      { name: 'body-large', fontSize: '19px', lineHeight: 1.45, fontWeight: 400 },
      { name: 'body-large-compact', fontSize: '17px', lineHeight: 1.45, fontWeight: 400 },
      { name: 'small', fontSize: '14px', lineHeight: 1.45, fontWeight: 400 },
      { name: 'label', fontSize: '14px', lineHeight: 1.45, fontWeight: 700 },
      { name: 'message', fontSize: '14px', lineHeight: 1.45, fontWeight: 400 },
      { name: 'list-heading', fontSize: '12px', lineHeight: 1.45, fontWeight: 700 },
    ] },
    { name: 'ნავიგაცია და კონტროლები', family: 'sans', styles: [
      { name: 'top-nav-title', fontSize: '16px', lineHeight: 1.45, fontWeight: 400 },
      { name: 'top-nav-link', fontSize: '14px', lineHeight: 1.45, fontWeight: 400, textTransform: 'uppercase' },
      { name: 'side-nav-link', fontSize: '14px', lineHeight: 1.45, fontWeight: 400 },
      { name: 'side-nav-header', fontSize: '14px', lineHeight: 1.45, fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase' },
      { name: 'button', fontSize: '16px', lineHeight: 1, fontWeight: 400, letterSpacing: '0.25px' },
      { name: 'button-action', fontSize: '14px', lineHeight: 1, fontWeight: 400, letterSpacing: '0.25px' },
      { name: 'badge', fontSize: '14px', lineHeight: 1.45, fontWeight: 500 },
      { name: 'pill', fontSize: '14px', lineHeight: 1.45, fontWeight: 700 },
      { name: 'search-input', fontSize: '20px', lineHeight: 1.45, fontWeight: 400 },
      { name: 'search-input-compact', fontSize: '18px', lineHeight: 1.45, fontWeight: 400 },
      { name: 'step-badge-large', fontSize: '23px', lineHeight: 1, fontWeight: 700 },
    ] },
  ],
};

// ---------- სივრცე, ზომები, წყვეტები ----------
const SPACING = [
  { name: 'space-1', value: '4px', usage: '.25rem — ჩარჩოს ზოლი (არჩეული ბარათი), ლეიბლსა და ველს შორის, ბეჯების დაშორება, pills-list gap.' },
  { name: 'space-2', value: '8px', usage: '.5rem — ბადის (grid) ნახევარი ღობე, ღილაკებს შორის (buttons gap), ცხრილის უჯრის ველი, notification-ის ველი, toast-ის ველი.' },
  { name: 'space-3', value: '12px', usage: '.75rem — ბმულთა ბლოკის ვერტიკალური ველი, ფილტრების gap, ჰამბურგერის ველი, ჩამრთველის ფილის ველი.' },
  { name: 'space-4', value: '16px', usage: '1rem — ბარათის შიდა ველი, გვერდის ველი მობილურზე, margin-1/padding-1, სექციებს შორის, popper-ის ველი.' },
  { name: 'space-6', value: '24px', usage: '1.5rem — margin-2/padding-2, გვერდის ვერტიკალური ველი ≥768px, ბმულთა ბლოკის ჰორიზონტალური ველი ≥992px.' },
  { name: 'space-8', value: '32px', usage: '2rem — გვერდის ჰორიზონტალური ველი ≥768px და ვერტიკალური ≥992px, ცარიელი ბარათის ველი, გვერდითი პანელის ველი.' },
  { name: 'space-12', value: '48px', usage: '3rem — margin-3/padding-3, გვერდის ჰორიზონტალური ველი ≥992px, მთავარი გვერდის სექციებს შორის.' },
  { name: 'space-16', value: '64px', usage: '4rem — მთავარი გვერდის გვერდითი ველი ≥992px, ქვედა ველი.' },
  { name: 'size-top-nav', value: '48px', usage: 'ზედა ნავიგაციის სიმაღლე; მისი ყოველი ელემენტი (ლოგოს ფილა, იკონ-ღილაკები) 48px სიმაღლისაა; ფილა გვერდითი ნავიგაციით ≥900px — 220px სიგანის.' },
  { name: 'size-side-nav', value: '220px', usage: 'გვერდითი ნავიგაციის სიგანე (min = max); ≥900px sticky, ქვემოთ ჩაკეცვადი.' },
  { name: 'size-button', value: '44px', usage: 'ღილაკის მინიმალური სიმაღლე (min-height) — შეხების სამიზნე; action-ღილაკი 40px.' },
  { name: 'size-icon', value: '24px', usage: 'იკონის ნაგულისხმევი ზომა; ზედა ზოლში 28px, ბარათის სათაურში 36px, ტექსტში 16–18px, ბეჯში 14px.' },
  { name: 'size-container-small', value: '496px', usage: 'container--small — ფორმები, დიალოგები; popper-ის max-width.' },
  { name: 'size-container-medium', value: '736px', usage: 'container--medium — გვერდის სათაური და ტექსტური კონტენტი.' },
  { name: 'size-container-large', value: '976px', usage: 'container--large — ცხრილები, ბარათების ბადე.' },
  { name: 'size-home', value: '1068px', usage: 'მთავარი გვერდის სვეტისა და ძიების ველის max-width; ბმულთა ბლოკი 1280px.' },
  { name: 'size-search', value: '52px', usage: 'მთავარი გვერდის ძიების ველის სიმაღლე ≥768px (20px ტექსტი, 12px 16px ველი, 48px მარცხნივ იკონისთვის).' },
  { name: 'grid-gutter', value: '16px', usage: '16-სვეტიანი flex-ბადე (grid__item--N, N = 1…16, ნაბიჯი 6.25%); სვეტებს შორის 1rem (.5rem თითო მხარეს).' },
  { name: 'bp-medium', value: '768px', usage: 'წყვეტა „medium“: ≥768px გვერდის ველი 1.5rem 2rem, სათაურები დიდი ზომით, ღილაკები აღარ არის ეკრანის ბოლოში ფიქსირებული.' },
  { name: 'bp-side-nav', value: '900px', usage: '≥900px გვერდითი ნავიგაცია sticky და ლოგოს ფილა 220px სიგანისაა.' },
  { name: 'bp-large', value: '992px', usage: 'წყვეტა „large“: ≥992px გვერდის ველი 2rem 3rem, მთავარი გვერდის ველი 4rem.' },
];

const RADIUS = [
  { name: 'radius-none', value: '0px', usage: 'ტექსტური ველი, action-ღილაკი, ზედა ზოლის ელემენტები, გვერდითი პანელი — ბრტყელი კიდეები.' },
  { name: 'radius-xs', value: '2px', usage: 'ჩვეულებრივი/პირველადი ღილაკი, popper, სწრაფი კლავიშის მინიშნება.' },
  { name: 'radius-sm', value: '3px', usage: 'ბარათი, toast, ჩამრთველი (checkbox), skeleton, ფილტრის მთვლელი, პროცესის სექცია.' },
  { name: 'radius-md', value: '4px', usage: 'expander, ფილტრ-pill, გადამრთველი, ბმულის (home-link) hover-ფონი, დახურვის ღილაკი.' },
  { name: 'radius-lg', value: '8px', usage: '.5rem — badge, მთავარი გვერდის ბმულთა ბლოკი (პირველი/ბოლო ელემენტი), ძიების ველი და მენიუ.' },
  { name: 'radius-pill', value: '17px', usage: 'pill (არჩეული მნიშვნელობა წაშლის ღილაკით).' },
  { name: 'radius-full', value: '1000px', usage: 'წრე: ნაბიჯის ბეჯი, „ზემოთ“ ღილაკი (40px), გადამრთველის სახელური, სპინერი, ავატარი.' },
];

const SHADOW = [
  { name: 'shadow-none', value: 'none', usage: 'ბარათი, ველი, ზოლები — ჩრდილი არ აქვს; სიბრტყეებს ფონის ტონი და 1px ჩარჩო ყოფს.' },
  { name: 'shadow-control', value: '0 1px 2px #0000005e', usage: 'ღილაკის hover/focus და fieldset--raised — ერთადერთი ჩრდილი კონტროლებზე.' },
  { name: 'shadow-popover', value: '0 0 5px #0003', usage: 'popper (მენიუ, პროფილის ბარათი) gray-200 ჩარჩოსთან ერთად.' },
  { name: 'shadow-search', value: '#0003 0 12px 28px, #0000001a 0 2px 4px, #ffffff0d 0 0 0 1px inset', usage: 'მთავარი გვერდის ძიების კონტეინერი გახსნისას (goto__container--raised); მუქში ქვევით 1px თეთრი inset ხაზი.' },
  { name: 'shadow-overlay-dark', value: '0 .25rem 1rem -.5rem #000', usage: 'ჩამოსაშლელი overlay მუქ თემაში ≥768px.' },
];

// ---------- კონტრასტი ----------
function lum(hex) {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map(c => c + c).join('') : h.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return ((x + 0.05) / (y + 0.05)).toFixed(1); }
function resolve(tokens, name, theme) {
  const t = tokens.find(x => x.name === name); if (!t) throw new Error('no token ' + name);
  let v = typeof t.value === 'string' ? t.value : (t.value[theme] ?? t.value.light);
  const m = /^\{(.+)\}$/.exec(v); return m ? resolve(tokens, m[1], theme) : v;
}
const PAIRS = [
  ['text-default', 'bg-page'], ['text-default', 'bg-card'], ['text-heading', 'bg-page'], ['text-subdued', 'bg-card'], ['text-subdued', 'bg-page'],
  ['text-label', 'bg-card'], ['link', 'bg-card'], ['link-nav', 'bg-side-nav'], ['text-on-top-nav', 'bg-top-nav'], ['text-on-primary', 'button-primary'],
  ['text-on-primary', 'button-danger'], ['text-default', 'bg-control'], ['badge-error-text', 'badge-error-bg'], ['badge-success-text', 'badge-success-bg'],
  ['badge-warning-text', 'badge-warning-bg'], ['text-disabled', 'bg-card'], ['focus-ring', 'bg-card'], ['border-input', 'bg-card'],
];

// ---------- აწყობა ----------
const all = [...paletteTokens(), ...SEMANTIC];
const tokens = {
  name: 'JW Hub', version: 1,
  meta: { source: 'hub.jw.org/home (Angular, „pattern“ ბიბლიოთეკა): styles-ND5WM2YB.css — :root პალიტრა ნათელ/მუქ თემაში, კომპონენტების წესები; site.webmanifest; vernacular.css (შრიფტები). ეკრანზე გადამოწმებული 2026-12-30 (მუქი თემა, 100%; ნათელი — CSS-იდან).' },
  color: { themes: [{ id: 'light', name: 'ნათელი' }, { id: 'dark', name: 'მუქი' }], tokens: all },
  type: TYPE,
  spacing: { tokens: SPACING },
  radius: { tokens: RADIUS },
  shadow: { tokens: SHADOW },
};

if (process.argv.includes('--css')) {
  const css = fs.readFileSync(process.argv[process.argv.indexOf('--css') + 1], 'utf8');
  const roots = [...css.matchAll(/:root\{([^}]+)\}/g)].map(m => Object.fromEntries(m[1].split(';').filter(Boolean).map(d => d.split(':').map(s => s.trim())).map(([k, v]) => [k.replace('--color-', ''), v])));
  const [light, dark] = roots; let diff = 0;
  for (const t of paletteTokens()) {
    const l = typeof t.value === 'string' ? t.value : t.value.light, d = typeof t.value === 'string' ? t.value : t.value.dark;
    const nl = (light[t.name] || '').toLowerCase().replace('#000', '#000000'), nd = ((dark[t.name] || light[t.name]) || '').toLowerCase().replace(/^#000$/, '#000000');
    if (nl !== l || nd !== d) { diff++; console.log('განსხვავება', t.name, l, d, '→ CSS:', nl, nd); }
  }
  console.log(diff ? diff + ' განსხვავება' : 'პალიტრა CSS-ს ემთხვევა');
}
if (process.argv.includes('--contrast')) {
  console.log('| წყვილი | ნათელი | მუქი |\n| --- | --- | --- |');
  for (const [f, b] of PAIRS) console.log(`| \`${f}\` / \`${b}\` | ${contrast(resolve(all, f, 'light'), resolve(all, b, 'light'))}:1 | ${contrast(resolve(all, f, 'dark'), resolve(all, b, 'dark'))}:1 |`);
}

const names = new Set();
for (const t of [...all, ...SPACING, ...RADIUS, ...SHADOW]) { if (names.has(t.name)) throw new Error('duplicate ' + t.name); names.add(t.name); }
const outPath = path.join(__dirname, '..', 'project', 'tokens.json');
fs.writeFileSync(outPath, JSON.stringify(tokens, null, 1));
console.log(all.length, 'ფერი,', SPACING.length, 'სივრცე,', RADIUS.length, 'რადიუსი,', SHADOW.length, 'ჩრდილი →', outPath);

// ---------- tokens.css: CSS ცვლადები ორივე თემისთვის ----------
// ნათელი — :root; მუქი — prefers-color-scheme (თუ data-theme="light" არ აყენებს) და :root[data-theme="dark"]
function cssValue(v) { const m = /^\{(.+)\}$/.exec(v); return m ? `var(--${m[1]})` : v; }
function themeLines(theme, onlyDiff) {
  const lines = [];
  for (const t of all) {
    const v = typeof t.value === 'string' ? t.value : (t.value[theme] ?? t.value.light);
    const other = typeof t.value === 'string' ? t.value : t.value.light;
    if (onlyDiff && v === other) continue;
    lines.push(`  --${t.name}: ${cssValue(v)};`);
  }
  return lines;
}
const nonColor = [...SPACING, ...RADIUS, ...SHADOW].map(t => `  --${t.name}: ${t.value};`);
const fontLines = Object.entries(TYPE.families).map(([k, v]) => `  --font-${k}: ${v};`);
// color-scheme: „only light“ — ჩაშენებული ბრაუზერის (Viber, Messenger… Android WebView) ავტომატური
// მუქი რეჟიმი ნათელ გვერდს თვითონ აღარ „აბნელებს“; მუქ თემაზე ჩვენი მუქი ტოკენები ირთვება
const css = `/* JW Hub — ტოკენები. გენერირებულია tools/gen_tokens.js-ით; ხელით არ შეცვალო. */
:root {
  color-scheme: only light;
${themeLines('light', false).join('\n')}
${nonColor.join('\n')}
${fontLines.join('\n')}
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
${themeLines('dark', true).map(l => '  ' + l).join('\n')}
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
${themeLines('dark', true).join('\n')}
}
`;
fs.writeFileSync(path.join(__dirname, '..', 'project', 'tokens.css'), css);
console.log('tokens.css →', css.length, 'ბაიტი');
// აპიც იმავე ტოკენებს იყენებს (public/style.css მათზე დგას) — ასლი public/-ში
const pub = path.join(__dirname, '..', '..', '..', 'public');
if (fs.existsSync(pub)) { fs.writeFileSync(path.join(pub, 'tokens.css'), css); console.log('public/tokens.css განახლდა'); }
