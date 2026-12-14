ღილაკები — ხუთი ვარიანტი: ჩვეულებრივი (`bg-control`), პირველადი (`button-primary`), საშიში (`button-danger`), action (ჯგუფური, 40px) და ბმული-ღილაკი.

- **ზომა**: min-height 44px (`size-button`), ველი .8125em 1em, min-width 4.5em, ტექსტი 16px/1, letter-spacing .25px, antialiased; რადიუსი `radius-xs` 2px; ჩარჩო 1px.
- **ჩვეულებრივი**: `bg-control` + `border-default`, ტექსტი `text-default`; hover — gray-200 ფონი, gray-300 ჩარჩო, `shadow-control`; active — gray-300; focus — 1px `focus-ring`.
- **პირველადი**: `button-primary` ფონი და ჩარჩო, ტექსტი `text-on-primary`; hover/focus — blue-900 (მუქში blue-200), active — blue-1000; focus 2px blue-500 2px დაშორებით. ერთ ჯგუფში ერთი.
- **საშიში**: red-500, hover red-600, active red-700 — მხოლოდ შეუქცევად მოქმედებაზე, დადასტურებით.
- **action**: 40px, .875rem, `bg-card` + `border-subtle`, ტექსტი `link`, რადიუსი 0, ჯგუფში margin-right -1px; hover blue-100.
- **disabled**: opacity .6, `cursor: not-allowed`, ფონი უცვლელი. **loading**: gray-100 ფონი, 60%, 20px სპინერი მარცხნივ.
- **ჯგუფი** (`hub-buttons`): gap 8px; `--split` — დასაწყისი/დასასრული; მობილურზე (<768) პირველადი ღილაკები ეკრანის ბოლოში ფიქსირდება `bg-card` ზოლზე.
- **მომხმარებელი აწვდის**: წარწერას (ზმნა), ვარიანტს, მდგომარეობას; იკონიანს — 24px იკონა + წარწერა.
- **ნუ გააკეთებ**: ნუ დაამრგვალებ 2px-ზე მეტად; ნუ გამოიყენებ ნარინჯისფერს; ნუ დადებ ორ პირველადს ერთად; ნუ დაპატარავებ 44px-ზე.