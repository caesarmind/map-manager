// ტოკენების გენერატორი: JW Library 15.9.36 (Windows) რესურსებიდან ამოღებული მნიშვნელობები → tokens.json
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', 'project', 'tokens.json');

// --- DesignSystemResources.xaml პალიტრა (dsres.js-ის ამონაწერი) ---
const ds = {};
for (const line of fs.readFileSync(path.join(__dirname, 'ds_palette.txt'), 'utf8').trim().split('\n')) {
  const [name, hex, alpha] = line.trim().split(/\s+/);
  let v = hex.toLowerCase();
  const m = /\(A=([0-9a-f]{2})\)/.exec(line);
  if (m && m[1] !== 'ff') v += m[1];
  ds[name] = v;
}
const HUES = ['Gray','Violet','Blue','Cyan','Amber','Gold','Maroon','Yellow','Green','Pink','Orange','Turquoise','Jade','Lime','Coral','Purple','Indigo','Red','Teal','Mint','Sage','Brown','CoolGray','WarmGray'];
const STEPS = [50,100,200,300,400,500,600,700,800,900];
const kebab = h => h.replace(/([a-z])([A-Z])/g, '$1$2').toLowerCase();
const P = (hue, step) => `{palette-${kebab(hue)}-${step}}`;

const hueUsage = {
  Gray: 'UI-ის ნეიტრალები: ფონები (50–100), გამყოფები (200), ჩამქრალი ტექსტი (600), იკონები (700), მუქი თემის ზედაპირები (800–900).',
  Violet: 'მუქი თემის აქცენტი (200), პროგრეს-ბარი (400), ინტერაქტიული ტექსტი (600), მენიუს hover (50 ნათელში / 900 მუქში), სანიშნე №2.',
  Blue: 'ბმულები: 500 ნათელ თემაში, 200 მუქში; სანიშნე №3. blue-500 = jw.org-ის ლურჯი.',
  Cyan: 'ცისფერი ჰაილაითი (200 ნათელში, 400 მუქში), ცისფერი ჩანაწერის ფონი (50).',
  Amber: 'შეხვედრის „ქრისტიანული მსახურება“ ნაწილი (700), snackbar-ის ტექსტი მუქში (300), სანიშნე №10 (800).',
  Gold: 'ძებნის შედეგის ჰაილაითი (300 ნათელში, 700 მუქში; რიდერში gold-400 @80%).',
  Maroon: 'შეხვედრის „ქრისტიანული ცხოვრება“ ნაწილი (600 ნათელში, 300 მუქში), სანიშნე №9.',
  Yellow: 'ყვითელი ჰაილაითი (200/400) და ჩანაწერის ფონი (50).',
  Green: 'მწვანე ჰაილაითი (200/400) და ჩანაწერის ფონი (50).',
  Pink: 'ვარდისფერი ჰაილაითი (200/400), ჩანაწერის ფონი (50), სანიშნე №1 (700/600).',
  Orange: 'ნარინჯისფერი ჰაილაითი (200/400) და ჩანაწერის ფონი (50).',
  Turquoise: 'სანიშნე №4 (500 ნათელში, 400 მუქში).',
  Jade: 'სანიშნეები №5 (700/600) და №6 (400/300).',
  Lime: 'სანიშნე №7 (400/300).',
  Coral: 'სანიშნე №8 (500/400).',
  Purple: 'პალიტრის სარეზერვო ტონი (ეს არ არის ბრენდის იისფერი — ის brand-purple-ია, violet-600/700-ს შორის).',
  Indigo: 'რიდერში ნანახი ბმულის ფერი (500 ნათელში, 200 მუქში).',
  Red: 'პალიტრის სარეზერვო ტონი; JW Library-ის UI-ში სემანტიკური როლი არ აქვს.',
  Teal: 'პალიტრის სარეზერვო ტონი; UI-ში პირდაპირ არ გამოიყენება.',
  Mint: 'პალიტრის სარეზერვო ტონი; UI-ში პირდაპირ არ გამოიყენება.',
  Sage: 'პალიტრის სარეზერვო ტონი; UI-ში პირდაპირ არ გამოიყენება.',
  Brown: 'პალიტრის სარეზერვო ტონი; UI-ში პირდაპირ არ გამოიყენება.',
  CoolGray: 'ცივი ნაცრისფრები — jw.org-ის დიზაინ-სისტემის ნაწილი; დესკტოპ-აპის UI-ში არ გამოიყენება.',
  WarmGray: 'თბილი ნაცრისფრები — jw.org-ის დიზაინ-სისტემის ნაწილი; დესკტოპ-აპის UI-ში არ გამოიყენება.',
};

const tokens = [];
const add = (name, value, usage) => tokens.push({ name, value, usage });
const both = v => v;
const lt = (light, dark) => ({ light, dark });

// ---------- ბრენდი ----------
add('brand-purple', '#5b3c88', 'JW Library-ის ფირმული იისფერი (jwlibrary_purple; Store-ის ფილის ფონიც). ნათელ თემაში: აქცენტი, აქტიური ნავიგაციის ზოლი, ღილაკები, ბმულები-აქცენტი. მუქ თემაში მის როლს brand-accent (violet-200) იღებს.');
add('brand-purple-dark', '#3f295e', 'ბრენდის იისფრის მუქი ვარიანტი (jwlibrary_purple_50 / primary_dark): დაჭერილი მდგომარეობა, სათაურის ზოლის მუქი ტონი.');
add('brand-accent', lt('{brand-purple}', P('Violet',200)), 'სისტემური აქცენტი (SystemAccentColor): ღილაკის ფონი, გადამრთველი, ნავიგაციის ინდიკატორი, ტაბის ხაზი. ნათელში brand-purple, მუქში violet-200 — ტექსტი მასზე შესაბამისად თეთრი/შავი.');
add('brand-accent-pressed', lt('#5b3c8866', '#c1a7e266'), 'აქცენტური ღილაკის დაჭერილი ფონი — brand-accent 40% გამჭვირვალობით (AccentButtonBackgroundPressed).');
add('brand-accent-tint', lt('#5b3c881e', '#c1a7e21e'), 'აქცენტის 12%-იანი ჩრდილი: არჩეული ნავიგაციის იკონის შევსება (icon_emphasized_fill_purple).');
add('brand-on-accent', lt('#ffffff', '#000000'), 'ტექსტი და იკონა brand-accent-ზე (AccentButtonForeground).');

// ---------- JW აპების ოჯახი ----------
add('family-jworg-blue', '#4a6da7', 'jw.org-ის ლურჯი (= blue-500). რიდერში ბმულების ფერი, jw.org-ის ბმულის იკონა „Online“ განყოფილებაში.');
add('family-jwlibrary-purple', '#5b3c88', 'JW Library (= brand-purple). ოჯახის სიაში იდენტიფიკატორი.');
add('family-jwlibrary-sl-orange', '#e48515', 'JW Library Sign Language-ის ნარინჯისფერი (jwLibraryOrange).');
add('family-jw-language-green', '#28b04b', 'JW Language-ის მწვანე.');
add('family-wol-blue', '#799fcc', 'Watchtower ONLINE LIBRARY-ის ღია ლურჯი (wolBlue).');
add('family-wt-library-maroon', '#723535', 'Watchtower Library-ის მუქი წითელი (wtLibraryMaroon).');
add('family-jw-stream-teal', '#3599a7', 'JW Stream-ის მომწვანო-ლურჯი.');
add('family-jw-apps-orange', '#e36600', 'JW Apps-ის ნარინჯისფერი.');
add('family-jw-docs-maroon', '#a43d3b', 'JW Docs-ის წითელი (= maroon-500).');

// ---------- ფონები (Colors.xaml → background_*) ----------
add('bg-content', lt('#ffffff', '#000000'), 'კონტენტის (რიდერის, გვერდის) ფონი: background_content. ტექსტი მასზე — text-default.');
add('bg-default', lt(P('Gray',50), '#000000'), 'აპის საერთო ფონი და სათაურის ზოლი (background_default; ეკრანზე გაზომილი #f1f1f1).');
add('bg-secondary', lt(P('Gray',50), P('Gray',900)), 'მეორეული ზედაპირი (BackgroundSecondaryColor): პანელები, სიების ფონი.');
add('bg-tertiary', lt(P('Gray',100), P('Gray',800)), 'მესამეული ზედაპირი (BackgroundTertiaryColor): ჩასმული ბლოკები, ტეგები.');
add('bg-card', lt('#ffffff', P('Gray',900)), 'ბარათის ფონი (background_card / CardBackground).');
add('bg-card-video', '#121212', 'ვიდეო-ბარათის ფონი ორივე თემაში (background_card_video).');
add('bg-pane', lt('#f8f8f8', '#1d1d1d'), 'გვერდითი პანელის (study pane) ფონი — პალიტრის გარეთ მყოფი ორი ზუსტი მნიშვნელობა (background_pane).');
add('bg-navigation', lt(P('Gray',100), P('Gray',900)), 'მარცხენა ნავიგაციის ზოლის ფონი (background_navigation; ეკრანზე გაზომილი #d8d8d8). იკონები მასზე — icon-default.');
add('bg-navigation-windows', lt(P('Gray',50), '#121212'), 'ნავიგაციის ალტერნატიული ფონი Windows-ის ვარიანტისთვის (background_navigation_windows).');
add('bg-subdued', lt(P('Gray',50), P('Gray',900)), 'ჩამქრალი ფონი: სექციების ფონი, outline-ღილაკის hover (background_subdued).');
add('bg-emphasized', lt(P('Gray',600), P('Gray',700)), 'გამოკვეთილი მუქი ფონი: ბეჯები, ნაცრისფერი დიალოგ-ღილაკი (background_emphasized). ტექსტი მასზე — text-emphasized.');
add('bg-placeholder', lt(P('Gray',400), P('Gray',700)), 'გამოსახულების ჩამტვირთავი/placeholder ფონი (background_placeholder).');
add('bg-disabled', lt(P('Gray',100), P('Gray',800)), 'გამორთული კონტროლის ფონი (BackgroundDisabled).');
add('bg-list-selected', lt(P('Gray',100), P('Gray',900)), 'სიაში არჩეული ელემენტის ფონი (ListItemSelectedBackground).');
add('bg-list-touch', '#cfd8dc99', 'სიის ელემენტზე დაჭერის ეფემერული ფონი — ცისფერ-ნაცრისფერი 60% (jwlibrary_list_touch).');
add('bg-menu', lt('#f1f1f10f', P('Gray',800)), 'კონტექსტური მენიუს ფონი: ნათელში gray-50 6%-იანი (აკრილის ქვეშ), მუქში gray-800 (background_menu).');
add('bg-menu-windows', lt(P('Gray',50), P('Gray',800)), 'მენიუს მყარი ფონი Windows-ზე (background_menu_windows).');
add('bg-menu-hover', lt(P('Violet',50), P('Violet',900)), 'მენიუს პუნქტის hover/ღია ქვემენიუ (MenuFlyoutItemRevealBackgroundPointerOver).');
add('bg-menu-selected', lt(P('Gray',200), P('Gray',800)), 'მენიუში არჩეული პუნქტი (menu_selected_windows).');
add('bg-modal', lt('#ffffff', P('Gray',800)), 'დიალოგის/მოდალის ფონი (background_modal).');
add('bg-modal-dim', '#00000080', 'მოდალის უკან გვერდის ჩაბნელება — შავი 50% (SystemControlPageBackgroundMediumAltMediumBrush).');
add('bg-snackbar', lt(P('Gray',800), P('Gray',50)), 'Snackbar-ის ფონი — ინვერსიული (background_snackbar). ტექსტი — text-snackbar, მოქმედება — link-snackbar.');
add('bg-miniplayer', lt(P('Gray',50), P('Gray',800)), 'მინი-პლეერის ზოლი (background_miniplayer).');
add('bg-media', lt('#000000', '#000000cc'), 'მედია-პლეერის ფონი (background_media).');
add('bg-textbox', lt(P('Gray',50), P('Gray',900)), 'ტექსტური ველის ფონი ჩვეულებრივ და ფოკუსში (TextControlBackground).');
add('bg-tag-note', lt('#d8d8d880', '#12121280'), 'ჩანაწერის ტეგის ფონი — gray-100 / ds-black 50% (background_tag_note).');
add('bg-tag', lt(P('Gray',100), P('Gray',800)), 'ტეგის ჩიპის ფონი (TagBackground).');

// ---------- ტექსტი ----------
add('text-default', lt('#121212', '#ffffff'), 'ძირითადი ტექსტი bg-content-ზე, bg-default-ზე, bg-card-ზე (text_default = design_system_black / white).');
add('text-subdued', lt(P('Gray',600), P('Gray',200)), 'მეორეული ტექსტი: ქვესათაურები, მეტამონაცემები, ბარათის ქვედა სტრიქონი (TextSubdued). bg-content-ზე 5.7:1.');
add('text-disabled', lt(P('Gray',300), P('Gray',600)), 'გამორთული ტექსტი (TextDisabled) — შეგნებულად დაბალი კონტრასტი.');
add('text-emphasized', '#ffffff', 'თეთრი ტექსტი მუქ ზედაპირზე: bg-emphasized, ბიბლიის თავების ბადე, ვიდეო-ბარათი (text_emphasized).');
add('text-emphasized-purple', lt('{brand-purple}', P('Violet',200)), 'აქცენტური ტექსტი: „Welcome to JW Library“, არჩეული ტაბი, აქტიური ბმულები (text_emphasized_purple).');
add('text-interactive', lt(P('Violet',600), P('Violet',200)), 'ინტერაქტიული ტექსტი — stepper-ღილაკები, ტექსტური ღილაკები (TextInteractive).');
add('text-linked', lt(P('Blue',500), P('Blue',200)), 'ბმულის ტექსტი UI-ში (TextLinked / link_default).');
add('text-on-accent-button', lt('#121212', '#ffffff'), 'ჩვეულებრივი (არააქცენტური) ღილაკის ტექსტი (ButtonText).');
add('text-menu', lt('#121212', '#ffffff'), 'მენიუს პუნქტის ტექსტი (text_menu).');
add('text-snackbar', lt('#ffffff', P('Amber',300)), 'Snackbar-ის ტექსტი bg-snackbar-ზე (text_snackbar).');
add('text-tabs', lt(P('Gray',700), P('Gray',50)), 'არაარჩეული ტაბის ტექსტი (text_tabs).');
add('text-button', '#ffffff', 'აქცენტური/მუქი ღილაკის ტექსტი (text_button).');

// ---------- შეხვედრის ნაწილები ----------
add('meeting-treasures', lt(P('Gray',600), P('Gray',100)), '„საუნჯე ღვთის სიტყვიდან“ — სექციის ტექსტი (text_treasures); იკონა ორივე თემაში gray-600.');
add('meeting-ministry', lt(P('Amber',700), '#ffffff'), '„ქრისტიანული მსახურება“ — სექციის ტექსტი (text_ministry); იკონა ორივე თემაში amber-700.');
add('meeting-living', lt(P('Maroon',600), P('Maroon',300)), '„ქრისტიანული ცხოვრება“ — სექციის ტექსტი (text_living_as_christians); იკონა ორივე თემაში maroon-600.');

// ---------- იკონები ----------
add('icon-default', lt(P('Gray',700), P('Gray',100)), 'ნაგულისხმევი იკონა bg-navigation-ზე და bg-default-ზე (icon_default; ეკრანზე გაზომილი #4f4f4f).');
add('icon-emphasized', '#ffffff', 'თეთრი იკონა მუქ ფონზე (icon_emphasized / icon_white).');
add('icon-emphasized-purple', lt('{brand-purple}', P('Violet',200)), 'აქცენტური იკონა — არჩეული ნავიგაციის პუნქტი (icon_emphasized_purple), შევსება brand-accent-tint.');
add('icon-menu', lt('#121212', '#ffffff'), 'იკონა კონტექსტურ მენიუში (icon_menu).');
add('icon-subtle', lt(P('Gray',200), P('Gray',800)), 'ძალიან ჩამქრალი იკონა/დეკორი (icon_gray).');
add('icon-subdued', lt(P('Gray',600), P('Gray',600)), 'ჩამქრალი იკონა — მაგ. ბარათის მეტა-ხაზზე (IconGray dark, IconSubdued).');
add('icon-toggle', lt('#ffffff', P('Gray',900)), 'გადამრთველის ბურთულა brand-accent-ზე (icon_toggle).');
add('icon-progress', '#926fbd', 'პროგრეს-ბარის შევსება ორივე თემაში — violet-400 (progress_bar_purple / icon_progress_bar).');
add('icon-progress-track', lt(P('Gray',100), P('Gray',100)), 'პროგრეს-ბარის უკანა ხაზი (progress_bar_inactive).');
add('icon-progress-download', lt(P('Gray',200), P('Gray',800)), 'ჩამოტვირთვის პროგრესის ხაზი (progress_bar_download).');

// ---------- ბმულები ----------
add('link-default', lt(P('Blue',500), P('Blue',200)), 'ბმული UI-ში და რიდერში (link_default; რიდერის --ds-link-color: #4a6da7 / #9fb9e3).');
add('link-visited', lt(P('Indigo',500), P('Indigo',200)), 'ნანახი ბმული რიდერში (--ds-link-color--visited: #504d7c / #a9a7c9).');
add('link-emphasized', lt('{brand-purple}', P('Violet',200)), 'აქცენტური ბმული (link_emphasized_purple).');
add('link-snackbar', '#c1a7e2', 'Snackbar-ის მოქმედების ბმული ორივე თემაში — violet-200 (link_snackbar_purple).');

// ---------- ღილაკები ----------
add('button-emphasized', lt('{brand-purple}', P('Violet',200)), 'პირველადი ღილაკის ფონი (button_emphasized / ButtonEmphasized). ტექსტი — brand-on-accent.');
add('button-default', lt(P('Gray',400), P('Gray',600)), 'ნეიტრალური ღილაკის ფონი (button_default).');
add('button-subdued', lt(P('Gray',500), P('Gray',400)), 'ჩამქრალი ღილაკის ფონი — ბიბლიის თავების ბადის უჯრები (button_subdued; ეკრანზე გაზომილი #757575). ტექსტი — text-emphasized.');
add('button-outline-fg', lt('{brand-purple}', P('Violet',200)), 'Outline-ღილაკის ტექსტი და 1px ჩარჩო; ფონი გამჭვირვალე, hover-ზე bg-subdued, pressed — brand-accent-pressed.');
add('button-hud-hover', lt(P('Gray',900), P('Gray',900)), 'HUD-ღილაკის hover მედია-პლეერზე (HudButtonPointerOverBrush = jwlibrary_gray_900).');

// ---------- ჩარჩოები და გამყოფები ----------
add('border-default', lt(P('Gray',300), P('Gray',300)), 'ჩვეულებრივი ჩარჩო (BorderDefault) — ორივე თემაში gray-300.');
add('border-subdued', lt(P('Gray',200), P('Gray',800)), 'მსუბუქი ჩარჩო (BorderSubdued).');
add('border-notes', lt(P('Gray',300), P('Gray',400)), 'ჩანაწერის ბარათის 1px ჩარჩო (border_notes; NoteBorderThickness = 1).');
add('border-menu', lt('#0000001a', '#ffffff1a'), 'მენიუს კონტური — შავი/თეთრი 10% (border_menu / MenuBorder).');
add('border-grid-cell', '#d5d5d5', 'ბიბლიის თავების ბადის უჯრებს შორის თხელი ხაზი (category_divider; ეკრანზე დადასტურებული).');
add('separator-default', lt(P('Gray',200), P('Gray',400)), 'სიის/სექციის გამყოფი ხაზი (separator_default). სათაურის ზოლის ქვეშ 2px ხაზი — ეკრანზე #c0c0c0.');
add('separator-menu', '#c0c0c0', 'მენიუს პუნქტების გამყოფი ორივე თემაში — gray-200 (MenuSeparator).');
add('separator-textbox-checked', lt(P('Blue',600), P('Blue',100)), 'რიდერის ჩამრთველის (checkbox) აქტიური ჩარჩო (--dc-input-borderColor--checked: #345996 / #c2d4f1).');

// ---------- ჩანაწერები (notes) ----------
const notes = [['gray', P('Gray',50), P('Gray',900)], ['yellow', P('Yellow',50), '#49400e'], ['green', P('Green',50), '#233315'], ['blue', P('Cyan',50), '#203646'], ['pink', P('Pink',50), '#401f2c'], ['orange', P('Orange',50), '#49290e'], ['purple', P('Violet',50), '#2d2438']];
for (const [n, l, d] of notes) add(`note-${n}`, lt(l, d), `ჩანაწერის (note) ფონი — „${n}“. ნათელში პალიტრის 50-ე საფეხური, მუქში ხელით შერჩეული მუქი ტონი (note_${n === 'blue' ? 'cyan' : n === 'purple' ? 'violet' : n}; რიდერის note-${n}-dark). ტექსტი — text-default.`);

// ---------- ჰაილაითები (რიდერი) ----------
const hl = [['yellow','Yellow'],['green','Green'],['blue','Cyan'],['pink','Pink'],['purple','Violet'],['orange','Orange']];
for (const [n, hue] of hl) add(`highlight-${n}`, lt(ds[hue+'200'] + '80', ds[hue+'400'] + '80'), `ტექსტის მონიშვნა (userMark) „${n}“: ${kebab(hue)}-200 @50% ნათელში, ${kebab(hue)}-400 @50% მუქში (რიდერის highlight-${n} / -dark). იკონა ამავე ტონებით (icon_${n === 'blue' ? 'cyan' : n === 'purple' ? 'violet' : n}).`);
add('highlight-search', lt(P('Gold',300), P('Gold',700)), 'ძებნის შედეგის მონიშვნა UI-ში (highlight_search); რიდერში — gold-400 @80% (search-term).');

// ---------- სანიშნეები ----------
const bm = [[1,'Pink',700,600],[2,'Violet',600,500],[3,'Blue',500,400],[4,'Turquoise',500,400],[5,'Jade',700,600],[6,'Jade',400,300],[7,'Lime',400,300],[8,'Coral',500,400],[9,'Maroon',500,400],[10,'Amber',800,700]];
for (const [i, hue, l, d] of bm) add(`bookmark-${i}`, lt(P(hue,l), P(hue,d)), `სანიშნე №${i} — 10 სლოტიდან (bookmark_${i}). მუქ თემაში ერთი საფეხურით ღიაა.`);

// ---------- ბიბლიის წიგნები ----------
add('bible-books-block1', '#3b3547', 'ბიბლიის წიგნების ბადე — ბლოკი 1 (ებრაულ-არამეული წერილები), bible_books_block1; ტექსტი თეთრი.');
add('bible-books-block2', '#746b84', 'ბიბლიის წიგნების ბადე — ბლოკი 2 (bible_books_block2).');
add('bible-books-block3', '#544c63', 'ბიბლიის წიგნების ბადე — ბლოკი 3 (bible_books_block3).');
add('bible-books-default', lt(P('Gray',400), P('Gray',600)), 'ბიბლიის წიგნის უჯრა ჩვეულებრივ (bible_books_default); გამორთული — gray-100 / gray-900.');
add('bible-chapter-text', '#ecebe7', 'თავის ნომრის ტექსტი ღია ტონში (bible_chapter_text); Store-ის მეორე ფილის ფონიც.');

// ---------- რიდერი (jw.org დიზაინ-სისტემის ტოკენები) ----------
add('reader-text', lt('#292929', '#ffffff'), 'რიდერის ძირითადი ტექსტი (--du-color--textDefault) — შენიშვნა: ნათელში gray-900 და არა ds-black.');
add('reader-text-subdued', lt('#626262', '#c0c0c0'), 'რიდერის მეორეული ტექსტი (--du-color--textSubdued).');
add('reader-bg', lt('#ffffff', '#121212'), 'რიდერის გვერდის ფონი (--du-bgPageDefault / --ds-content-bgColor).');
add('reader-bg-secondary', lt('#f1f1f1', '#292929'), 'რიდერის მეორეული ფონი — ჩარჩოები, ციტატის ბლოკები (--du-bgColor--bgSecondary).');
add('reader-bg-emphasized', lt('#757575', '#3c3c3c'), 'რიდერის გამოკვეთილი ფონი (--du-bgColor--bgEmphasized).');
add('reader-border', '#a7a7a7', 'რიდერის ჩარჩო ორივე თემაში (--du-borderColor--borderDefault = gray-300).');
add('reader-button-secondary-hover', lt('#e8effb', '#0a224b'), 'რიდერის მეორეული ღილაკის hover ფონი — blue-50 / blue-900 (--dc-button-secondary-bgColor--hover).');
add('reader-input-text', lt('#4f4f4f', '#ffffff'), 'რიდერის ველის ტექსტი (--dc-input-color).');
add('reader-verse-number', '#8e8e8e', 'მუხლის ნომერი / ruby-ტექსტი — gray-400 (რიდერის CSS).');

// ---------- პალიტრა ----------
add('palette-white', '#ffffff', 'სუფთა თეთრი (White).');
add('palette-black', '#000000', 'სუფთა შავი (Black) — მუქი თემის კონტენტის ფონი.');
add('palette-ds-black', '#121212', 'დიზაინ-სისტემის შავი (DsBlack): ნათელი თემის ტექსტი, მუქი თემის რიდერის ფონი.');
for (const hue of HUES) for (const step of STEPS) {
  const v = ds[hue + step]; if (!v) { console.error('missing', hue, step); continue; }
  add(`palette-${kebab(hue)}-${step}`, v, hueUsage[hue]);
}
for (const [pref, base, label] of [['alpha-black','TransparentBlack','შავი'],['alpha-white','TransparentWhite','თეთრი'],['alpha-dsblack','TransparentDsBlack','ds-black']]) {
  for (const step of STEPS) { const v = ds[base + step]; if (v) add(`${pref}-${step}`, v, `${label} ${step === 50 ? 5 : step / 10}% გამჭვირვალობით (${base}${step}) — სკრიმები, ჩრდილები, კონტურები.`); }
}

// ---------- ტიპოგრაფია ----------
const type = {
  fonts: [],
  families: {
    ui: '"Segoe UI Variable Text", "Segoe UI", system-ui, "Noto Sans Georgian", sans-serif',
    sans: '"Noto Sans Georgian", "Noto Sans", system-ui, sans-serif',
    serif: '"Noto Serif Georgian", "Noto Serif", Georgia, serif',
    icons: '"jw-icons-all", "jw-icons-external", sans-serif'
  },
  groups: [
    { name: 'აპის UI (XAML სტილები)', family: 'ui', styles: [
      { name: 'heading', fontSize: '28px', fontWeight: 700, sample: 'JW Library', usage: 'HeadingTextStyle — გვერდის მთავარი სათაური, „Welcome to JW Library“.' },
      { name: 'section-header', fontSize: '24px', fontWeight: 700, sample: 'რჩეულები', usage: 'SectionHeaderTextStyle — მთავარი გვერდის სექციები („Favorites“, „Teaching Toolbox“); ფერი text-default. ბმულიანი ვარიანტი (LinkedSectionHeader): brand-accent, ხაზგასმული, line-height 24px.' },
      { name: 'subheading', fontSize: '20px', fontWeight: 700, sample: 'ბიბლია (2020)', usage: 'SubheadingTextStyle — ბარათის სათაური, დიალოგის სათაური.' },
      { name: 'body', fontSize: '16px', fontWeight: 400, sample: 'ტექსტი ბარათსა და სიაში', usage: 'BodyTextStyle — ძირითადი UI ტექსტი; FontSizeBase = 16.' },
      { name: 'body-small', fontSize: '14px', fontWeight: 400, sample: 'მეორეული სტრიქონი', usage: 'BodySmallTextStyle — ბარათის ქვედა ხაზი, სიის მეორეული ტექსტი.' },
      { name: 'caption', fontSize: '12px', fontWeight: 400, sample: 'ხანგრძლივობა · 12 MB', usage: 'CaptionTextStyle / ItemSmallLabelStyle — მეტამონაცემები, ფერი text-subdued.' },
      { name: 'caption-small', fontSize: '10px', fontWeight: 400, sample: 'ბეჯი', usage: 'CaptionSmallTextStyle — ბეჯები, ინდექსები.' },
      { name: 'tab', fontSize: '16px', fontWeight: 400, sample: 'თავები', usage: 'TocUnselectedTabTextBlockStyle — ტაბის ტექსტი, margin 10px 0; ფერი text-tabs.' },
      { name: 'tab-selected', fontSize: '16px', fontWeight: 700, sample: 'შინაარსი', usage: 'TocSelectedTabTextBlockStyle — არჩეული ტაბი: იგივე ზომა, Bold, ქვეშ brand-accent ხაზი.' },
      { name: 'title-bar', fontSize: '16px', fontWeight: 700, sample: 'კანონი', usage: 'სათაურის ზოლში პუბლიკაციის სახელი — ეკრანზე Bold 16px; ქვეშ ქვესათაური ~13px text-subdued-ით („ბიბლია (2020)“). XAML-ის PivotTitleTextStyle (16/400, padding 10px 0) — ტაბის სათაურისთვის.' },
      { name: 'empty-state', fontSize: '16px', fontWeight: 400, sample: 'აქ ჯერ არაფერია', usage: 'EmptyStateFontSize — ცარიელი მდგომარეობის ტექსტი 48px იკონის ქვეშ.' },
    ] },
    { name: 'კონტენტი (რიდერი, ქართული)', family: 'sans', styles: [
      { name: 'content-body', fontSize: '16px', lineHeight: 1.5, fontWeight: 400, sample: 'დასაწყისში ღმერთმა შექმნა ცა და დედამიწა.', usage: 'პუბლიკაციის ტექსტი: .ms-GEORGIAN → NotoSansGeorgian, line-height 1.5, word-break normal. ზომას მომხმარებელი ცვლის.' },
      { name: 'content-scripture', family: 'serif', fontSize: '16px', lineHeight: 1.5, fontWeight: 400, sample: 'იმიტომ, რომ ღმერთმა ისე შეიყვარა ქვეყნიერება…', usage: 'ბიბლიის მუხლები, ციტატები, თემატური მუხლი (.verse, .scrp, p.themeScrp): აპში Wt-ClearTextGeorgian (საკუთრებული); ღია შემცვლელი — Noto Serif Georgian.' },
      { name: 'content-verse-number', fontSize: '12px', fontWeight: 700, sample: '16', usage: 'მუხლის/თავის ნომერი (.verseNum, .chapterNum) — ყოველთვის sans, ფერი reader-verse-number.' },
    ] },
    { name: 'იკონები', family: 'icons', styles: [
      { name: 'jw-icon', fontSize: '23px', fontWeight: 400, sample: 'jw-icons-all (PUA U+E600–U+E8A3)', usage: 'JwIconTextStyle — გლიფური იკონა 23px; შრიფტი საკუთრებულია და ამ სისტემას არ ახლავს.' },
    ] },
  ],
};

// ---------- სივრცე და ზომები ----------
const spacing = { note: 'მნიშვნელობები DIP-ებში (100%-ზე = px). „გაზომილი“ — 3816×2026 ეკრანის ანაბეჭდიდან, დანარჩენი — Resources.xaml/App.xaml-იდან.', tokens: [
  ['space-1', '4px', 'GridDefaultItemSpacing — ბადის ელემენტებს შორის ნაგულისხმევი დაშორება.'],
  ['space-2', '8px', 'CompactContainerMargin — კონტეინერის გვერდითი ველი კომპაქტურ (<600px) რეჟიმში; FilmstripItemSpacing.'],
  ['space-3', '10px', 'SettingItemInnerSpacing; ტაბისა და სათაურის ტექსტის ჰორიზონტალური padding (10px 0 10px 0).'],
  ['space-4', '16px', 'FontSizeBase-ის ტოლი ნაბიჯი — ტექსტური ბლოკების ვერტიკალური რიტმი.'],
  ['space-5', '20px', 'FilmstripCarouselPadding-ის გვერდითი ველი (20 0 20 10); FontSizeBasePlusOne.'],
  ['space-6', '24px', 'RegularContainerMargin — კონტეინერის გვერდითი ველი ფართო რეჟიმში; ContentDialogPadding (24 ყველა მხრიდან); FilmstripGroupSpacing; ჩამოტვირთვის იკონა 24px.'],
  ['size-icon', '24px', 'DownloadMediaIconSize; ნავიგაციისა და სათაურის ზოლის იკონები (~24px ვიზუალურად).'],
  ['size-card-button', '32px', 'CardButtonSize — ბარათის „⋯“ ღილაკი 32×32.'],
  ['size-appbar', '48px', 'AppBarThemeCompactHeight — ბრძანებათა ზოლის სიმაღლე; EmptyStateIconSize 48.'],
  ['size-thumb-sm', '56px', 'ReferenceMarkerThumbnailSize — მარკერის მინიატურა.'],
  ['size-filmstrip', '64px', 'FilmstripItemMaxWidth/Height (ჩვეულებრივი).'],
  ['size-nav-rail', '72px', 'გაზომილი: მარცხენა ნავიგაციის ზოლის სიგანე და თითო პუნქტის სიმაღლე (72×72).'],
  ['size-top-bar', '72px', 'გაზომილი: სათაურის ზოლის სიმაღლე bg-default-ზე, ქვეშ 2px separator (#c0c0c0).'],
  ['size-marker-ref', '72px', 'ReferenceMarkerHeight; ImageMarkerThumbnailHeight.'],
  ['size-pane-toggle', '76px', 'ToggleSplitViewPaneToggleButton Width/Height — გვერდითი პანელის გამხსნელი.'],
  ['size-filmstrip-selected', '80px', 'FilmstripItemMaxWidth/Height (არჩეული); VideoMarkerHeight.'],
  ['size-marker-image', '88px', 'ImageMarkerMinHeight.'],
  ['size-chapter-cell', '90px', 'გაზომილი: ბიბლიის თავების ბადის უჯრა 90×90, უჯრებს შორის 3px (border-grid-cell/თეთრი).'],
  ['size-compact-max', '280px', 'MaxCompactElementWidth — ელემენტის მაქს. სიგანე კომპაქტურ რეჟიმში.'],
  ['size-card-meeting-min', '300px', 'MeetingCardMinWidth.'],
  ['size-grid-column-min', '325px', 'UniformGridMinColumnWidth — ბარათების ბადის სვეტის მინ. სიგანე.'],
  ['size-card-min', '350px', 'UniversalRegularCardMinWidth.'],
  ['size-dialog', '359px', 'DialogWidth — დიალოგის სიგანე.'],
  ['bp-compact', '599px', 'CompactSizeThreshold — ამ სიგანემდე „Compact“ (ველი 8px), ზემოთ „Regular“ (ველი 24px).'],
].map(([name, value, usage]) => ({ name, value, usage })) };

const radius = { note: 'JW Library ბრტყელი, კუთხოვანი სისტემაა: ბარათებს, უჯრებს, ზოლებსა და ინდიკატორებს მომრგვალება არ აქვთ.', tokens: [
  { name: 'radius-none', value: '0px', usage: 'ბარათები, ბიბლიის თავებისა და წიგნების უჯრები, ნავიგაციის ინდიკატორი, სათაურის ზოლი, snackbar, ჩანაწერის ბარათი — ყველა სწორკუთხა (ეკრანზე დადასტურებული).' },
  { name: 'radius-control', value: '4px', usage: 'WinUI 2-ის ნაგულისხმევი ControlCornerRadius სისტემური ღილაკებისა და ველებისთვის; აპში მისი გადაფარვა არ მოიძებნა (ეკრანზე არ გადამოწმებულა).' },
  { name: 'radius-pill', value: '9999px', usage: 'მხოლოდ ტეგის ჩიპებისთვის რიდერის ვებ-ნაწილში; XAML UI-ში არ გამოიყენება.' },
] };

const opacity = { note: 'გამჭვირვალობის კოეფიციენტები, რომლებსაც აპი ფერზე ზემოდან ადებს (Opacity setter) ან ალფა-არხით ინახავს.', tokens: [
  { name: 'opacity-pressed', value: '0.4', usage: 'აქცენტური ღილაკის დაჭერა (AccentButtonBackgroundPressed), AppBarToggleButton hover.' },
  { name: 'opacity-dim', value: '0.5', usage: 'მოდალის ქვეშ ჩაბნელება; ტეგის ფონი (background_tag_note); flip-view ღილაკის ფონი.' },
  { name: 'opacity-list-touch', value: '0.6', usage: 'სიის ელემენტზე დაჭერის ფონი (jwlibrary_list_touch).' },
  { name: 'opacity-marker-list', value: '0.8', usage: 'მარკერების სია და მედია-ფონი (MarkerListBackground gray-900, background_media მუქში).' },
  { name: 'opacity-scrim', value: '0.15', usage: 'ბარათის სურათზე სკრიმი (CardScrimColor — შავი 15%).' },
  { name: 'opacity-tint', value: '0.12', usage: 'აქცენტის ჩრდილი არჩეული ნავიგაციის იკონის შევსებაში (…_20_opaque, რეალურად A=1E).' },
  { name: 'opacity-outline', value: '0.1', usage: 'მენიუს კონტური (border_menu).' },
  { name: 'opacity-highlight', value: '0.5', usage: 'ტექსტის ჰაილაითი რიდერში (userMark).' },
] };

const out = {
  name: 'JW Library', version: 1,
  meta: { source: 'JW Library for Windows 15.9.36 — Colors.xaml, DesignSystemResources.xaml, Resources.xaml, App.xaml (XBF), რიდერის ვებ-ბანდლი; ეკრანის ანაბეჭდით გადამოწმებული 2026-09-16' },
  color: { themes: [{ id: 'light', name: 'ნათელი' }, { id: 'dark', name: 'მუქი' }], tokens },
  type, spacing, radius, opacity,
};
// შემოწმება: უნიკალური სახელები, alias-ების არსებობა
const names = new Set(); for (const t of [...tokens, ...spacing.tokens, ...radius.tokens, ...opacity.tokens]) { if (names.has(t.name)) console.error('DUP', t.name); names.add(t.name); }
for (const t of tokens) for (const v of (typeof t.value === 'string' ? [t.value] : Object.values(t.value))) { const m = /^\{(.+)\}$/.exec(v); if (m && !names.has(m[1])) console.error('MISSING ALIAS', t.name, v); else if (!m && !/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(v)) console.error('BAD', t.name, v); }
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log('colors', tokens.length, 'written', OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + 'KB');
