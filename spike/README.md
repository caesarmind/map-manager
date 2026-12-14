# Drive spike — `drive.file` + Picker შემოწმება

ერთი გვერდი (`index.html`), რომელიც პასუხობს კითხვას: **მოწვეული მომხმარებლის აპი ხედავს თუ არა
გაზიარებული საქაღალდის შიგთავსს** (`db.json`, `images/…`), როცა საქაღალდეს Google Picker-ით ირჩევს
და აპს მხოლოდ `drive.file` scope აქვს. პასუხზეა დამოკიდებული, რომელ დიზაინს ავირჩევთ.

## 1. Google Cloud (ერთხელ, ~15 წუთი)

1. https://console.cloud.google.com → **ახალი პროექტი** (მაგ. `ubnebi`).
2. **APIs & Services → Library** → ჩართეთ **Google Drive API** და **Google Picker API**.
3. **Google Auth Platform (OAuth consent screen)**:
   - User type: **External**; App name: `უბნები`; support email — თქვენი.
   - Scopes → Add: `.../auth/drive.file`, `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`.
   - Audience → **Test users**: დაამატეთ A (მფლობელი), B (რედაქტორი) და, თუ გაქვთ, C (მნახველი) Gmail-ები.
     სანამ აპი „Testing“-შია, მხოლოდ ისინი შეძლებენ შესვლას.
4. **Credentials → Create credentials → OAuth client ID** → Web application:
   - Authorized JavaScript origins: `http://localhost:3001`
   - Authorized redirect URIs: არ სჭირდება.
   - დაიმახსოვრეთ **Client ID**.
5. **Credentials → Create credentials → API key** → Restrict:
   - Application restrictions: Websites → `http://localhost:3001/*`
   - API restrictions: **Google Picker API**.
   - დაიმახსოვრეთ **API key**.
6. **Project number** (არა project ID) — Dashboard-ის „Project info“ ბარათზე ან IAM & Admin → Settings.

## 2. გაშვება

```bash
node spike/serve.js
```

გახსენით http://localhost:3001, ჩასვით Client ID, API key, Project number → „შენახვა“.

## 3. ტესტის პროტოკოლი

**A — მფლობელი** (ერთ ბრაუზერში/პროფილში):

1. „შესვლა Google-ით“ A-ს ანგარიშით.
2. ჩაწერეთ B-ს (და C-ს) ელფოსტა → **A1–A5**: იქმნება `ubnebi-spike/` საქაღალდე, `db.json`, `images/` და ერთი სურათი.
3. **A6–A7**: საქაღალდე უზიარდება B-ს (writer) და C-ს (reader). Drive თავად აგზავნის წერილს — ეს „მოწვევის“ ტესტიცაა.

**B — რედაქტორი** (სხვა ბრაუზერში / ინკოგნიტოში / ტელეფონზე, იმავე მისამართზე):

1. კონფიგურაცია იგივე; „შესვლა“ B-ს ანგარიშით.
2. **B0** — Picker-ში „Shared with me“ → აირჩიეთ `ubnebi-spike`.
3. **B1–B8** — მთავარი ტესტი **B2**-ია (შვილების სია). შემდეგ წაკითხვა, განახლება, სურათის ატვირთვა.
4. „ანგარიშის კოპირება“ → გამომიგზავნეთ.

**C — მნახველი** (თუ არის): იგივე, რაც B; B4/B7 უნდა ჩავარდეს 403-ით — ეს სწორია.

**A ხელახლა**: **A8–A12** — ხედავს თუ არა მფლობელი B-ს ატვირთულ სურათს, შეუძლია თუ არა მისი
წაკითხვა და „მითვისება“ (`files.copy`). ანგარიში გამომიგზავნეთ.

## 4. სათადარიგო ტესტები (მხოლოდ თუ B2 ჩავარდა)

- **B9–B10**: B ირჩევს Picker-ით არა საქაღალდეს, არამედ თვითონ `db.json` ფაილს — მოწმდება ცალკეული ფაილის ხილვადობა.
- **B8**: A-ს ანგარიშიდან `db.json`-ის id ჩასვით ველში — მოწმდება, მუშაობს თუ არა პირდაპირ id-ით წვდომა Picker-ის გარეშე.

## რას ვიგებთ

| ტესტი | თუ ✅ | თუ ❌ |
|---|---|---|
| B2 (შვილების სია) | გეგმა უცვლელია: საქაღალდე + ცალკე სურათები | სურათები „anyone with link“ ბმულით ან სრული `drive` scope Testing-ში |
| B7 + A10 (owner ველი) | რედაქტორის სურათი რედაქტორს ეკუთვნის — მოსალოდნელი | — |
| A11–A12 (მითვისება) | მფლობელი სინქრონიზაციისას თავის ანგარიშში გადაიტანს სხვების სურათებს | სურათების ატვირთვა მხოლოდ მფლობელს |
| A6 (წერილი მოვიდა?) | მოწვევა Drive-ის წერილით მუშაობს | მოწვევის ბმულს აპი თავად აჩვენებს გასაგზავნად |

სპაიკის დასრულების შემდეგ `ubnebi-spike` საქაღალდე Drive-იდან წაშალეთ.
