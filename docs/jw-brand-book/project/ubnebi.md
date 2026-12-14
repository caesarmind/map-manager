# ubnebi-ში გადატანა

უბნების აპის (`public/style.css`) ამჟამინდელი ცვლადები და მათი JW Library-ის შესატყვისი ტოკენები. გადადი ტოკენებზე ერთბაშად, `:root`-ის ერთი ბლოკით, და ნუ დატოვებ ორ სისტემას გვერდიგვერდ.

| ubnebi ცვლადი | დღეს | JW ტოკენი (ნათელი / მუქი) |
| --- | --- | --- |
| `--bg` | #f3f4f6 | `bg-default` #f1f1f1 / #000000 |
| `--panel` | #ffffff | `bg-card` #ffffff / #292929 |
| `--text` | #111827 | `text-default` #121212 / #ffffff |
| `--muted` | #6b7280 | `text-subdued` #626262 / #c0c0c0 |
| `--border` | #e5e7eb | `separator-default` #c0c0c0 / #8e8e8e (ჩარჩოებზე `border-subdued`) |
| `--primary` | #2563eb | `brand-accent` #5b3c88 / #c1a7e2 (ტექსტი მასზე — `brand-on-accent`) |
| `--primary-d` | #1e40af | `brand-purple-dark` #3f295e; მუქში `brand-accent-pressed` |
| `--radius` | 10px | `radius-none` ბარათებსა და ზოლებზე; `radius-control` 4px მხოლოდ ღილაკებსა და ველებზე |
| `--shadow` | 0 1px 3px … | არა — 1–2px `separator-default` ხაზი |
| `.topbar` | #1f2937, 56px, ჩრდილით | `bg-default`, 72px, ქვეშ 2px `separator-default`, იკონები `icon-emphasized-purple` |
| სხეულის შრიფტი | system-ui, 15px / 1.45 | `ui` ოჯახი, `body` 16px; რიდერისებრი ტექსტი — `sans` 16px / 1.5 |

უბნების სტატუსები (`--available`, `--assigned`, `--dueSoon`, `--overdue`) JW Library-ში ანალოგი არ აქვს — ეს ubnebi-ს საკუთარი სემანტიკური ფენაა. აიღე ისინი პალიტრიდან და დაარქვი საკუთარი სახელები, რომ აქცენტს არ დაემსგავსოს:

| სტატუსი | ტოკენი | რატომ |
| --- | --- | --- |
| თავისუფალი | `palette-jade-600` #179e54 / მუქში `palette-jade-400` | მწვანე, ჰაილაითის მწვანესგან (green) განსხვავებული ტონი |
| გაცემული | `palette-blue-500` #4a6da7 / `palette-blue-300` | ბმულის ლურჯი — „აქტიური, სხვისია“ |
| ვადა ახლოვდება | `palette-amber-700` #9d5d07 / `palette-amber-300` | შეხვედრის „მსახურების“ ამბერი უკვე ნიშნავს „ყურადღება“ |
| ვადაგადაცილებული | `palette-maroon-600` #942926 / `palette-maroon-300` | მუქი წითელი, არა სიგნალური red — სისტემაში red არ გამოიყენება |

სტატუსს ყოველთვის სიტყვაც ახლდეს (ჩიპი ტექსტით), არა მხოლოდ ფერი; ჩიპის ფონი — ამავე ტონის 50-ე საფეხური (`palette-jade-50` და ა.შ.), ტექსტი — 700-ე.
