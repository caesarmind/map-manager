/* თარგმანები: ქართული გასაღები → { ru, en }. იხ. public/i18n.js */
/* src/domain.js — შეცდომები, როლები, ჟურნალის ჩანაწერები, შერწყმის ანგარიში, ნაგულისხმევი შეხსენებები */
I18N.add({
  // ნაგულისხმევი შეხსენებები (ცვლადები: {name} {number} {dueAt} {days})
  'გამარჯობა, {name}! შეგახსენებთ, რომ №{number} უბნის დაბრუნების ვადა იყო {dueAt} ({days} დღის გადაცილება). გთხოვთ, დააბრუნოთ უბანი პირველივე შესაძლებლობისთანავე. მადლობა!': {
    ru: 'Здравствуйте, {name}! Напоминаем, что участок № {number} нужно было сдать до {dueAt} (просрочено дней: {days}). Пожалуйста, сдайте участок при первой возможности. Спасибо!',
    en: 'Hello {name}! Just a reminder that territory No. {number} was due back on {dueAt} (days overdue: {days}). Please return it as soon as you can. Thank you!',
  },
  'გამარჯობა, {name}! შეგახსენებთ, რომ №{number} უბნის დაბრუნების ვადა არის {dueAt} (დარჩა {days} დღე). მადლობა!': {
    ru: 'Здравствуйте, {name}! Напоминаем, что срок сдачи участка № {number} — {dueAt} (осталось дней: {days}). Спасибо!',
    en: 'Hello {name}! Just a reminder that territory No. {number} is due back on {dueAt} (days left: {days}). Thank you!',
  },

  // რედაქტორის უფლებები და ჩაშენებული როლები
  'უბნების გაცემა, დაბრუნება, შეხსენება': { ru: 'Выдача и сдача участков, напоминания', en: 'Assigning and returning territories, reminders' },
  'გაცემის ისტორიის შესწორება და წაშლა': { ru: 'Исправление и удаление истории выдач', en: 'Editing and deleting assignment history' },
  'წევრების მართვა': { ru: 'Управление возвещателями', en: 'Managing publishers' },
  '„მსახურების ანგარიშები“ არცერთ ჩაშენებულ როლში არ შედის და როლის გარეშე რედაქტორსაც არ უჩანს. ვისაც უნდა უჩანდეს, ცალკე როლში მოუნიშნეთ.': {
    ru: '«Отчёты о служении» не входят ни в одну встроенную роль и не видны редактору без роли. Тому, кто должен их видеть, отметьте этот пункт в отдельной роли.',
    en: '“Field service reports” are not part of any built-in role and are hidden from an editor without a role. For someone who should see them, tick this box in a separate role.',
  },
  '„წევრების მართვა“ ჯგუფებსა და სამივე განრიგსაც მოიცავს, „პარამეტრები და იმპორტი“ კი განრიგებს. ამიტომ ეს მოსანიშნები მათთან ერთად თავისით ინიშნება. ვინც მხოლოდ დალაგების გრაფიკს ან განრიგს ადგენს, მონიშნეთ მხოლოდ ის ერთი.': {
    ru: '«Управление возвещателями» включает группы и все три графика, а «Настройки и импорт» включают графики. Поэтому эти флажки ставятся вместе с ними сами. Тому, кто составляет только график уборки или график встреч, отметьте только этот один пункт.',
    en: '“Managing publishers” also covers the groups and all three schedules, and “Settings and import” covers the schedules. So those boxes are ticked along with them. For someone who only makes the cleaning rota or a meeting schedule, tick just that one box.',
  },
  'უბნების მართვა (დამატება, რედაქტირება, საზღვარი, სურათი)': { ru: 'Управление участками (добавление, правка, граница, изображение)', en: 'Managing territories (add, edit, boundary, image)' },
  'უბნის ბარათები': { ru: 'Карточки участков', en: 'Territory cards' },
  'რუკის შენიშვნები და კრების ტერიტორია': { ru: 'Заметки на карте и территория собрания', en: 'Map notes and congregation territory' },
  'პარამეტრები და იმპორტი': { ru: 'Настройки и импорт', en: 'Settings and import' },
  'რედაქტორი — ყველაფერი': { ru: 'Редактор — всё', en: 'Editor — everything' },
  'უბნების მომსახურე': { ru: 'Служитель участков', en: 'Territory servant' },
  'უბნების მომსახურე — გაცემა და ისტორია': { ru: 'Служитель участков — выдача и история', en: 'Territory servant: assigning and history' },
  'უბნების შემქმნელი — საზღვრები, ბარათები, რუკა': { ru: 'Составитель участков — границы, карточки, карта', en: 'Territory creator: boundaries, cards, map' },
  'უბნების გაცემა': { ru: 'Выдача участков', en: 'Assigning territories' },
  'უბნების შექმნა': { ru: 'Создание участков', en: 'Creating territories' },
  'სტენდის პასუხისმგებელი': { ru: 'Ответственный за стенд', en: 'Cart witnessing coordinator' },
  'მდივანი — მაუწყებლები და ანგარიშები': { ru: 'Секретарь — возвещатели и отчёты', en: 'Secretary: publishers and reports' },
  'სამქადაგებლო ჯგუფების პასუხისმგებელი': { ru: 'Ответственный за группы проповеднического служения', en: 'Field service groups coordinator' },
  'შუა კვირის განრიგის პასუხისმგებელი': { ru: 'Ответственный за расписание встречи в будний день', en: 'Midweek meeting schedule coordinator' },
  'საგუშაგო განრიგის პასუხისმგებელი': { ru: 'Ответственный за график встреч в выходные', en: 'Weekend meeting schedule coordinator' },
  'შეხვედრების განრიგის პასუხისმგებელი': { ru: 'Ответственный за расписание встреч', en: 'Meeting schedules coordinator' },
  'დარბაზის დალაგების პასუხისმგებელი': { ru: 'Ответственный за уборку зала', en: 'Hall cleaning coordinator' },
  'უბნების გამცემი — მხოლოდ გაცემა/დაბრუნება': { ru: 'Выдача участков — только выдача/сдача', en: 'Territory assigner — assign/return only' },
  'არასწორი როლები': { ru: 'Неверные роли', en: 'Invalid roles' },
  'როლს სახელი სჭირდება': { ru: 'У роли должно быть название', en: 'A role needs a name' },
  'როლის id „{id}“ უკვე გამოყენებულია': { ru: 'ID роли «{id}» уже используется', en: 'Role ID “{id}” is already in use' },
  'არასწორი სახელები': { ru: 'Неверные имена', en: 'Invalid names' },
  'სახელები': { ru: 'Имена', en: 'Names' },
  'არასწორი როლების მინიჭება': { ru: 'Неверное назначение ролей', en: 'Invalid role assignment' },

  // ჟურნალი: ველის მნიშვნელობა
  'კი': { ru: 'да', en: 'yes' },
  'არა': { ru: 'нет', en: 'no' },

  // შეცდომები: ველები
  'არასწორი გეომეტრია': { ru: 'Неверная геометрия', en: 'Invalid geometry' },
  'სახელი აუცილებელია': { ru: 'Укажите имя', en: 'Name is required' },
  'უბნის ნომერი აუცილებელია': { ru: 'Укажите номер участка', en: 'Territory number is required' },
  'დასახელება აუცილებელია': { ru: 'Укажите название', en: 'Name is required' },
  'ტექსტი აუცილებელია': { ru: 'Введите текст', en: 'Text is required' },
  'არასწორი კოორდინატები': { ru: 'Неверные координаты', en: 'Invalid coordinates' },
  'არასწორი თარიღი': { ru: 'Неверная дата', en: 'Invalid date' },
  'არასწორი ფაილის ფორმატი': { ru: 'Неверный формат файла', en: 'Invalid file format' },

  // შეცდომები: ვერ მოიძებნა
  'წევრი ვერ მოიძებნა': { ru: 'Возвещатель не найден', en: 'Publisher not found' },
  'უბანი ვერ მოიძებნა': { ru: 'Участок не найден', en: 'Territory not found' },
  'ჩანაწერი ვერ მოიძებნა': { ru: 'Запись не найдена', en: 'Record not found' },
  'ტერიტორიის ნაწილი ვერ მოიძებნა': { ru: 'Часть территории не найдена', en: 'Territory section not found' },
  'შენიშვნა ვერ მოიძებნა': { ru: 'Заметка не найдена', en: 'Note not found' },
  'ბარათი ვერ მოიძებნა': { ru: 'Карточка не найдена', en: 'Card not found' },

  // შეცდომები: წევრები, უბნები, გაცემა
  'წევრს გაცემული უბანი აქვს — ჯერ დააბრუნეთ უბანი': { ru: 'У возвещателя есть выданный участок — сначала сдайте участок', en: 'This publisher has an assigned territory — return it first' },
  'უბანი №{number} უკვე არსებობს': { ru: 'Участок № {number} уже существует', en: 'Territory No. {number} already exists' },
  'უბანი გაცემულია — ჯერ დააბრუნეთ': { ru: 'Участок выдан — сначала сдайте его', en: 'The territory is assigned — return it first' },
  'ეს უბანი უკვე გაცემულია': { ru: 'Этот участок уже выдан', en: 'This territory is already assigned' },
  'დაბრუნების ვადა გაცემის თარიღზე ადრე ვერ იქნება': { ru: 'Срок сдачи не может быть раньше даты выдачи', en: 'The due date cannot be before the assignment date' },
  'უბანი უკვე დაბრუნებულია': { ru: 'Участок уже сдан', en: 'The territory has already been returned' },
  'დაბრუნების თარიღი გაცემის თარიღზე ადრე ვერ იქნება': { ru: 'Дата сдачи не может быть раньше даты выдачи', en: 'The return date cannot be before the assignment date' },
  'არასწორი დაბრუნების თარიღი': { ru: 'Неверная дата сдачи', en: 'Invalid return date' },
  'ვადა გაცემის თარიღზე ადრე ვერ იქნება': { ru: 'Срок не может быть раньше даты выдачи', en: 'The due date cannot be before the assignment date' },
  'დაბრუნება გაცემის თარიღზე ადრე ვერ იქნება': { ru: 'Сдача не может быть раньше даты выдачи', en: 'The return cannot be before the assignment date' },
  'ეს უბანი ამჟამად სხვაზეა გაცემული': { ru: 'Этот участок сейчас выдан другому возвещателю', en: 'This territory is currently assigned to someone else' },

  // KML
  'ფაილში საზღვარი (Polygon) ვერ მოიძებნა': { ru: 'В файле не найдено ни одной границы (Polygon)', en: 'No boundary (Polygon) found in the file' },
  'აირჩიეთ მაინც ერთი საზღვარი': { ru: 'Выберите хотя бы одну границу', en: 'Select at least one boundary' },
  'KML „{source}“ — {n} საზღვარი': {
    ru: { one: 'KML «{source}» — {n} граница', few: 'KML «{source}» — {n} границы', many: 'KML «{source}» — {n} границ', other: 'KML «{source}» — {n} границы' },
    en: { one: 'KML “{source}” — {n} boundary', other: 'KML “{source}” — {n} boundaries' },
  },

  // უბნის ბარათი
  'არასწორი კოორდინატი: {what}': { ru: 'Неверная координата: {what}', en: 'Invalid coordinate: {what}' },
  'ნახაზი #{n}': { ru: 'Объект № {n}', en: 'Drawing #{n}' },
  'არასწორი ფორმატი': { ru: 'неверный формат', en: 'invalid format' },
  'უცნობი სახეობა': { ru: 'неизвестный тип', en: 'unknown type' },
  'კომპასი': { ru: 'компас', en: 'compass' },
  'ჩარჩო': { ru: 'рамка', en: 'frame' },
  'ცენტრი': { ru: 'центр', en: 'centre' },
  'არასწორი ჩარჩო': { ru: 'Неверная рамка', en: 'Invalid frame' },
  'არასწორი ფონი': { ru: 'Неверный фон', en: 'Invalid base map' },
  'ფონის გამჭვირვალობა 0–1 უნდა იყოს': { ru: 'Прозрачность фона должна быть от 0 до 1', en: 'Base map opacity must be between 0 and 1' },
  'არასწორი რენტგენის პარამეტრები': { ru: 'Неверные параметры рентгена', en: 'Invalid X-ray settings' },
  'არასწორი კორპუსის პარამეტრები': { ru: 'Неверные параметры дома', en: 'Invalid building settings' },
  'ნახაზები სიაში უნდა იყოს': { ru: 'Объекты должны быть списком', en: 'Drawings must be a list' },
  'ძალიან ბევრი ნახაზი (მაქს. {max})': { ru: 'Слишком много объектов (макс. {max})', en: 'Too many drawings (max. {max})' },
  'უბნის ბარათი — {name}': { ru: 'Карточка участка — {name}', en: 'Territory card — {name}' },
  'უბნის ბარათი': { ru: 'Карточка участка', en: 'Territory card' },

  // პარამეტრები
  'უბნის ვადა უნდა იყოს 1–24 თვე': { ru: 'Срок участка должен быть от 1 до 24 месяцев', en: 'The territory period must be 1–24 months' },
  'შესვლის გარეშე დღეები უნდა იყოს 0–90': { ru: 'Дней без входа: от 0 до 90', en: 'Days without sign-in must be 0–90' },
  'გაფრთხილების დღეები უნდა იყოს 0–120': { ru: 'Дней до предупреждения: от 0 до 120', en: 'Warning days must be 0–120' },
  'უბნების მოძრაობა ქაღალდზე გადატანილად მოინიშნა': { ru: 'Движение участков отмечено как перенесённое на бумагу', en: 'Territory activity marked as copied to paper' },
  'პარამეტრები': { ru: 'Настройки', en: 'Settings' },
  'მონაცემების იმპორტი: {territories} უბანი, {members} წევრი, {assignments} გაცემა': {
    ru: 'Импорт данных: участков — {territories}, возвещателей — {members}, выдач — {assignments}',
    en: 'Data import: territories: {territories}, publishers: {members}, assignments: {assignments}',
  },

  // ჩანაწერების აღწერა (ჟურნალი, შერწყმის ანგარიში)
  'უბანი №{number}': { ru: 'Участок № {number}', en: 'Territory No. {number}' },
  'წევრი {name}': { ru: 'Возвещатель {name}', en: 'Publisher {name}' },
  'გაცემა №{number} → {member}': { ru: 'Выдача № {number} → {member}', en: 'Assignment No. {number} → {member}' },
  'კრების ტერიტორია „{name}“': { ru: 'Территория собрания «{name}»', en: 'Congregation territory “{name}”' },
  'შენიშვნა „{text}“': { ru: 'Заметка «{text}»', en: 'Note “{text}”' },
  'უბნის ბარათი [{id}]': { ru: 'Карточка участка [{id}]', en: 'Territory card [{id}]' },
  'პარამეტრი „{key}“': { ru: 'Настройка «{key}»', en: 'Setting “{key}”' },

  // შერწყმა (სინქრონიზაცია)
  'შეცვლილი': { ru: 'изменено', en: 'changed' },
  'წაშლილი': { ru: 'удалено', en: 'deleted' },
  'უბანი წაშლილია': { ru: 'участок удалён', en: 'territory deleted' },
  'წაშლილია სხვა მოწყობილობაზე': { ru: 'удалено на другом устройстве', en: 'deleted on another device' },
  'ავტომატურად დაბრუნებულია სინქრონიზაციისას — უბანი პარალელურად სხვაზეც გაიცა': {
    ru: 'Автоматически сдан при синхронизации — участок одновременно выдали и другому возвещателю',
    en: 'Returned automatically during sync — the territory was also assigned to someone else at the same time',
  },
  'უბანი №{before} → №{number}': { ru: 'Участок № {before} → № {number}', en: 'Territory No. {before} → No. {number}' },
  'ნათელი თემა': { ru: 'Светлая тема', en: 'Light theme' },
  'მუქი თემა': { ru: 'Тёмная тема', en: 'Dark theme' },
  "პრეზენტაცია": { ru: "Презентация", en: "Presentation" },
  'რუკის ბმული უნდა იწყებოდეს http:// ან https://-ით': { ru: 'Ссылка на карту должна начинаться с http:// или https://', en: 'The map link must start with http:// or https://' },
  'ახალი წვდომა: {what}': { ru: 'Новый доступ: {what}', en: 'New access: {what}' },
  'მოგვიანებით': { ru: 'Позже', en: 'Later' },
  'გასაგებია': { ru: 'Понятно', en: 'Got it' },
  'გაიხსნა: {what}': { ru: 'Открыто: {what}', en: 'Opened: {what}' },
  'თქვენი პასუხისმგებლობა შეიცვალა: {name}. გვერდები მენიუშია.': { ru: 'Ваша ответственность изменилась: {name}. Страницы — в меню.', en: 'Your responsibility changed: {name}. The pages are in the menu.' },
  'ფაილი არ მონიშნულა. დააჭირეთ „გახსნას“ და Google-ის ფანჯარაში მონიშნეთ ყველა ფაილი.': { ru: 'Файл не выбран. Нажмите «Открыть» и выберите все файлы в окне Google.', en: 'No file was selected. Press “Open” and select all the files in the Google window.' },
  'თუ ის პროგრამაში უკვე შესულია, ბმული არ სჭირდება.': { ru: 'Если этот человек уже вошёл в программу, ссылка ему не нужна.', en: 'If this person is already in the app, they do not need the link.' },
  'ეკრანის თავში გამოუჩნდება „ახალი წვდომა“ და ღილაკი „გახსნა“. Google ფაილების მონიშვნას ერთხელ მაინც სთხოვს.': { ru: 'Вверху экрана появится «Новый доступ» и кнопка «Открыть». Google всё же один раз попросит выбрать файлы.', en: '“New access” with an “Open” button appears at the top of their screen. Google still asks them to select the files once.' },
  'ის ახლა ყველა ჯგუფის ანგარიშებს ავსებს. კრების ბმულს თუ გახსნის, ანგარიშების გვერდი დაეხურება. რომ დარჩეს, „მდივანიც“ მოუნიშნეთ.': { ru: 'Сейчас этот человек заполняет отчёты всех групп. Если он откроет ссылку собрания, страница отчётов закроется. Чтобы она осталась, отметьте ему и «Секретарь».', en: 'This person currently fills in reports for all groups. Opening the congregation link closes the reports page. To keep it, tick “Secretary” as well.' },
  'აპიდან გასასვლელად კიდევ ერთხელ დააჭირეთ': { ru: 'Нажмите «Назад» ещё раз, чтобы выйти', en: 'Press Back again to leave the app' },
  'მონაცემები სხვა ფანჯარაში შეიცვალა. სცადეთ კიდევ ერთხელ.': { ru: 'Данные изменились в другом окне. Попробуйте ещё раз.', en: 'The data changed in another window. Please try again.' },
  'მონაცემები ჯერ არ იხსნება. შეიძლება პროგრამა სხვა ფანჯარაშიც ღიაა: დახურეთ ის, ან სცადეთ თავიდან.': { ru: 'Данные пока не открываются. Возможно, программа открыта и в другом окне: закройте его или попробуйте снова.', en: 'The data is not opening yet. The app may also be open in another window: close it, or try again.' },
  'საზღვარს სულ მცირე 3 წერტილი სჭირდება': { ru: 'Границе нужно не меньше 3 точек', en: 'A boundary needs at least 3 points' },
});
