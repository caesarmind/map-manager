# ტოკენების წყარო — JW Hub-ის სტილების ამოღება

`project/tokens.json` და `project/tokens.css` ხელით არ იწერება: ორივეს `gen_tokens.js` აწყობს. წყარო — hub.jw.org-ის საჯარო სტატიკური ფაილები (გვერდის ჩონჩხი ავტორიზაციის გარეშეც იტვირთება; მხოლოდ მონაცემები მოითხოვს შესვლას):

1. ჩონჩხი და სტილები:
   `curl -sL https://hub.jw.org/home/ka -o index.html` → `<link rel="stylesheet" href="styles-XXXX.css">` და `site.webmanifest` (theme_color #373433, background_color #f8f8f7 — მანიფესტში ძველი თბილი ფერები დარჩა, პალიტრა უკვე ნეიტრალურია).
   `curl -sL https://hub.jw.org/home/styles-XXXX.css -o styles.css` (~270 KB; `:root` პალიტრა ნათელ თემაში და `@media (prefers-color-scheme: dark)` გადაფარვა).
2. შრიფტები: `https://cdh.azureedge.net/assets/pattern/fonts/v2/vernacular.<hash>.css` — `@font-face`-ები b.jw-cdn.org-იდან (NotoSans, NotoSansGeorgian, WTClearText…), `.lang-ka { font-family: NotoSansGeorgian, NotoSans, sans-serif }`.
3. `node parse_css.js styles.css rules.json` — CSS-ის გაბრტყელება `{media, sel, decl}` სიად (ჩადგმული @media და @keyframes-ის გათვალისწინებით), რომ კომპონენტის წესები ორივე თემისთვის ერთად ამოიკითხო:
   `node -e "require('./rules.json').filter(r=>/^\.button/.test(r.sel)).forEach(r=>console.log(r.media,r.sel,r.decl))"`.
4. `node gen_tokens.js --css styles.css --contrast` — პალიტრას ჩაშენებულ ასლს ადარებს (განსხვავებას ბეჭდავს), კონტრასტის ცხრილს README-სთვის აგენერირებს და `../project/tokens.json` + `tokens.css`-ს წერს. სემანტიკური როლები (რომელი საფეხური რას აკეთებს) სკრიპტშია ჩაწერილი კომპონენტების წესებიდან — ახალ ვერსიაზე ჯერ `.button`, `.card`, `.top-nav`, `.side-nav`, `.badge`, `.notification`, `.field` წესები შეადარე.

ეკრანზე გაზომილი მნიშვნელობები (ზედა ზოლი 48px, გვერდითი ნავიგაცია 220px, არჩეული პუნქტის 4px ზოლი, გვერდის სათაური 31px/500, ძიების ველი 52px, ბარათი #262626 მუქში) Chrome-ის ავტორიზებული სესიიდანაა, მუქი თემა, 100% მასშტაბი, 2026-12-30. ნათელი თემა ეკრანზე არ გადამოწმებულა — მხოლოდ CSS-იდან.

მთავარი გვერდის საკუთარი კომპონენტები (`home-link-block`, `goto` ძიება, `home-sidebar`) იმავე გლობალურ CSS-შია; Angular-ის ჩადგმული სტილები (`styles:[...]` JS-ჩანქებში) მხოლოდ დამხმარე კლასებს შეიცავს (`extract_styles.js`-ით ამოსაღები, თუ დაგჭირდა).

## უბნის ბარათის ნიმუში (ბრენდ-ბუქის „უბნის ბარათი“ სექცია)

ბეჭდვის ბარათის დიზაინი ბრენდ-ბუქში SVG-ით არის დახატული, არა აპის რენდერერით — რომ სპეციფიკაცია ტოკენებით იკითხებოდეს და ეკრანზეც სუფთად მასშტაბირდებოდეს:

1. `python card_sample.py` — `data-dev/db.json`-იდან №21 (სრული რუკა) და №101 (კორპუსი) ბარათების ჩარჩოს იღებს, OSM-ის ფილებს იმავე მობრუნებით აწყობს, რასაც `public/card/render.js`, და წერს `project/card-sample-21.jpg`, `card-sample-101.jpg` (75 %, JPEG 82) და `project/card-sample.json` (საზღვარი, ნახაზები, QR-ის მოდულები, კომპასის კუთხე — ბარათის პიქსელებში). საჭიროა Pillow და qrcode; ფილები `%TEMP%/ubnebi-osm-tiles`-ში ქეშირდება. ნიმუშის ნახაზები json-ში ხელით არის შერჩეული (სახლები 12/14, ერთი ისარი) — გადაწერისას თავიდან დაამატე.
2. `gen_card_mock.js` — json + jpg → ორი `<symbol>` (`#pc-21`, `#pc-101`), დიზაინის ტოკენები (`T`) და ნახაზების სტილი (`STYLE`) ერთ ადგილას; `build_page.js` მას `<!-- @cardsym -->`-ის ადგილას სვამს, სექციის ანატომიის ბარათები კი `<use href="#pc-21">`-ს ჭრიან `viewBox`-ით.
3. `node build_page.js` → `brandbook.html` / `brandbook.artifact.html`; artifact-ის განახლებისას jpg-ები `files`-ით ქვეყნდება (`card-sample-21.jpg`, `card-sample-101.jpg`).

დიზაინი აპში ჯერ არ არის გადატანილი — `public/card/render.js` ძველ (№21) დიზაინს ხატავს; გადატანისას `T`/`STYLE` მნიშვნელობები იქ გადადის.
