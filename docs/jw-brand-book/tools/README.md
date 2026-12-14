# ტოკენების წყარო — JW Library-ის რესურსების ამოღება

`project/tokens.json` ხელით არ იწერება: ის `gen_tokens.js`-ით იქმნება JW Library for Windows-ის
რესურსებიდან. ახალ ვერსიაზე გადასამოწმებლად:

1. პაკეტის საქაღალდე: `Get-AppxPackage -Name "*JWLibrary*"` → `InstallLocation`.
2. `resources.pri`-ის დამპი (Windows SDK-ის makepri):
   `makepri.exe dump /if "<InstallLocation>\resources.pri" /of pri\dump.xml /dt detailed /o`
3. `node extract_xbf.js pri/dump.xml xbf` — XBF ფაილები (კომპილირებული XAML) ამოიღება dump.xml-იდან.
4. `node dsres.js xbf/JWLibrary.Ui.Uwp__DesignSystemResources.xbf | grep 'type=0x802a' | awk '{print $1,$3,$4}' > ds_palette.txt`
   — პალიტრა (24 ტონი × 10 საფეხური, ალფა-რიგები, შრიფტის ზომები).
5. `node colors.js xbf/Colors.xbf` — სემანტიკური ფერები ნათელ/მუქ თემაში (`colors.json`).
6. `node xbfdump.js xbf/JWLibrary.Ui.Uwp__Resources.xbf` — სტილები, ზომები, ტიპოგრაფია (ტოლერანტული XBF2 დამპერი).
7. `node gen_tokens.js` — აწყობს `../project/tokens.json`-ს. სემანტიკური ტოკენების მნიშვნელობები
   სკრიპტშია ჩაწერილი (`colors.js`-ის ამონაწერიდან); ახალ ვერსიაზე ჯერ `colors.js`-ის შედეგს შეადარე.

ეკრანზე გაზომილი მნიშვნელობები (ნავიგაციის ზოლი 72px, სათაურის ზოლი 72px, ინდიკატორი 9×42,
თავების უჯრა 90px, ბრძანებების იისფერი იკონები) აპის PrintWindow-ანაბეჭდიდანაა (100% მასშტაბი).

XBF2 ფორმატის შენიშვნები (`xbfdump.js`): სტრიქონები UTF-16 null-ით; კვანძები — `0x14/0x17` StartObject,
`0x15/0x16` ობიექტი მნიშვნელობით, `0x21` End, `0x1a` SetValue, `0x1e` StaticResource, `0x24` ThemeResource,
`0x0f` გასაღებების ცხრილი / setter-ების სია, `0x30` Setter, `0x11/0x12/0x18` გადადებული მნიშვნელობა;
ტიპები: `0x03` float, `0x05` სტრიქონი (u16 id), `0x06` Thickness, `0x07` GridLength, `0x08` ფერი (BGRA), `0x09` inline სტრიქონი, `0x0b` enum.
