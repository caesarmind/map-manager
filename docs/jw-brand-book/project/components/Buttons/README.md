ღილაკები — ოთხი ვარიანტი: აქცენტური (მთავარი მოქმედება), outline (მეორეული), ნაცრისფერი დიალოგ-ღილაკი (გაუქმება/უარყოფა) და ჩამქრალი უჯრა-ღილაკი (ბადეები).

- **აქცენტური** (AccentButton, PurpleDialogButtonStyle): ფონი `brand-accent`, ტექსტი `brand-on-accent`, ჩარჩო არა; pressed — `brand-accent-pressed` (აქცენტი 40%); disabled — `bg-disabled` + `text-disabled`. ერთ ეკრანზე ერთი.
- **Outline** (OutlineButtonStyle): გამჭვირვალე ფონი, 1px `button-outline-fg` ჩარჩო და იგივე ფერის ტექსტი; hover — `bg-subdued`, pressed — `brand-accent-pressed`; disabled — ჩარჩო და ტექსტი `text-disabled`.
- **ნაცრისფერი დიალოგ-ღილაკი** (GrayDialogButtonStyle): ფონი `bg-emphasized`, ტექსტი `text-emphasized`; დიალოგში აქცენტურის გვერდით, მარცხნივ.
- **ჩამქრალი უჯრა** (button_subdued): `button-subdued` ფონი, `text-emphasized` Bold ტექსტი, `radius-none` — ბიბლიის თავებისა და წიგნების ბადე; ცალკე მდგომად არ გამოიყენება.
- **ზომები**: სიმაღლე 40px, ტექსტი `body` 16/400, ჰორიზონტალური ველი 24px; ბარათის „⋯“ ღილაკი — `size-card-button` 32×32 უჩარჩოო (BorderlessButtonStyle). რადიუსი სისტემური `radius-control` (4px); უჯრებზე — 0.
- **ფოკუსი**: 2px მყარი `brand-accent` კონტური 2px დაშორებით (WinUI-ის ორმაგი ჩარჩოს ვებ-ეკვივალენტი).
- **მომხმარებელი აწვდის**: წარწერას (ზმნა), ვარიანტს, მდგომარეობას; იკონიანი ღილაკი — 24px იკონა + წარწერა, იკონა მარცხნივ.
- **ნუ გააკეთებ**: ნუ დაამრგვალებ pill-ად; ნუ დაადებ ჩრდილს; ნუ გამოიყენებ `brand-purple`-ს პირდაპირ მუქ თემაში — მხოლოდ `brand-accent`.
