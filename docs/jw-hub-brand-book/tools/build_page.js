// ბრენდ-ბუქის გვერდის აწყობა: project/brandbook.src.html + tokens.css + recipes.css + tokens.json → project/brandbook.html
// ჩანაცვლებები შაბლონში: <!-- @tokens.css -->, <!-- @recipes.css -->, <!-- @palette -->, <!-- @swatches:<group> -->, <!-- @date -->,
// <!-- @cardsym --> (უბნის ბარათის SVG ნიმუშები — gen_card_mock.js)
const fs = require('fs');
const path = require('path');
const P = (...p) => path.join(__dirname, '..', 'project', ...p);
const tokens = JSON.parse(fs.readFileSync(P('tokens.json'), 'utf8'));
const colors = tokens.color.tokens;
const byName = Object.fromEntries(colors.map(t => [t.name, t]));

function val(name, theme) {
  const t = byName[name]; if (!t) throw new Error('no token ' + name);
  const v = typeof t.value === 'string' ? t.value : (t.value[theme] ?? t.value.light);
  const m = /^\{(.+)\}$/.exec(v); return m ? val(m[1], theme) : v;
}
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// პალიტრის მატრიცა: 7 ტონი × საფეხურები
const HUES = ['gray', 'blue', 'jw-blue', 'green', 'orange', 'red', 'yellow'];
const HUE_KA = { gray: 'ნაცრისფერი', blue: 'ლურჯი', 'jw-blue': 'jw.org ლურჯი', green: 'მწვანე', orange: 'ნარინჯისფერი', red: 'წითელი', yellow: 'ყვითელი' };
const STEPS = ['0', '50', '100', '150', '200', '300', '400', '500', '600', '700', '800', '900', '1000'];
let palette = '<div class="pal">';
palette += '<div class="pal__row pal__row--head"><span></span>' + STEPS.map(s => `<span>${s}</span>`).join('') + '</div>';
for (const h of HUES) {
  palette += `<div class="pal__row"><span class="pal__hue">${HUE_KA[h]}<code>${h}</code></span>`;
  for (const s of STEPS) {
    const n = `${h}-${s}`;
    if (!byName[n]) { palette += '<span class="pal__cell pal__cell--none"></span>'; continue; }
    palette += `<span class="pal__cell" style="--c:var(--${n})" title="${n}: ${val(n, 'light')} / ${val(n, 'dark')}"></span>`;
  }
  palette += '</div>';
}
palette += '</div>';

// სემანტიკური ჯგუფები
const GROUPS = {
  brand: ['brand-orange', 'brand-jw-blue'],
  ground: ['bg-page', 'bg-card', 'bg-top-nav', 'bg-side-nav', 'bg-footer', 'bg-control', 'bg-input', 'bg-popover', 'bg-input-error', 'bg-scrim'],
  text: ['text-default', 'text-heading', 'text-subdued', 'text-label', 'text-section', 'text-disabled', 'text-on-top-nav', 'text-on-primary'],
  interact: ['link', 'link-hover', 'link-nav', 'button-primary', 'button-danger', 'bg-hover', 'bg-selected', 'bg-active', 'focus-ring', 'border-selected', 'switch-on', 'step-badge'],
  border: ['border-card', 'border-default', 'border-subtle', 'border-input'],
  status: ['status-success', 'status-warning', 'status-error', 'status-info', 'progress'],
  badge: ['badge-default-bg', 'badge-neutral-bg', 'badge-error-bg', 'badge-error-text', 'badge-success-bg', 'badge-success-text', 'badge-warning-bg', 'badge-warning-text'],
};
function swatches(group) {
  return '<div class="swatches">' + GROUPS[group].map(n => {
    const t = byName[n]; const l = val(n, 'light'), d = val(n, 'dark');
    const ref = typeof t.value === 'string' ? '' : [t.value.light, t.value.dark].map(v => (/^\{(.+)\}$/.exec(v) || [])[1]).filter(Boolean);
    const alias = ref && ref.length ? ` · ${[...new Set(ref)].join(' / ')}` : '';
    let short = t.usage.split(/:| — |\. /)[0].trim();
    if ((short.match(/\(/g) || []).length > (short.match(/\)/g) || []).length) short = short.slice(0, short.lastIndexOf('(')).trim();
    short = esc(short.replace(/[.,]$/, ''));
    return `<div class="swatch"><i style="--c:var(--${n})"></i><div><b>${n}</b><code>${l === d ? l : l + ' / ' + d}${alias}</code><small>${short}</small></div></div>`;
  }).join('') + '</div>';
}

let html = fs.readFileSync(P('brandbook.src.html'), 'utf8');
html = html.replace('<!-- @tokens.css -->', () => fs.readFileSync(P('tokens.css'), 'utf8').trim());
html = html.replace('<!-- @recipes.css -->', () => fs.readFileSync(P('recipes.css'), 'utf8').trim());
html = html.replace('<!-- @palette -->', () => palette);
html = html.replace('<!-- @cardsym -->', () => require('./gen_card_mock').symbols(P()));
html = html.replace(/<!-- @swatches:([a-z]+) -->/g, (_, g) => swatches(g));
html = html.replace(/<!-- @date -->/g, new Date().toISOString().slice(0, 10));
html = html.replace('<!-- @count -->', `${colors.length} ფერი · ${tokens.spacing.tokens.length} სივრცე · ${tokens.radius.tokens.length} რადიუსი · ${tokens.shadow.tokens.length} ჩრდილი`);
const left = html.match(/<!-- @[a-z.:]+ -->/g);
if (left) throw new Error('unreplaced: ' + left.join(', '));
fs.writeFileSync(P('brandbook.html'), html);
console.log('brandbook.html →', (html.length / 1024).toFixed(0), 'KB');
// artifact-ვარიანტი: გამომქვეყნებელი თავად უმატებს doctype/html/head/body-ს — აქ მხოლოდ title/link/style + body-ს შიგთავსი
const inner = html.replace(/^[\s\S]*?<title>/, '<title>').replace(/<\/head>\s*<body>/, '').replace(/<\/body>\s*<\/html>\s*$/, '');
fs.writeFileSync(P('brandbook.artifact.html'), inner);
console.log('brandbook.artifact.html →', (inner.length / 1024).toFixed(0), 'KB');
