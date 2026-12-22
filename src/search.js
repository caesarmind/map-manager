/* უბნების მენეჯერი — საერთო ძებნა: უბნები, მაუწყებლები, გვერდები. სუფთა ლოგიკა (DOM-ის გარეშე).
   რას ხედავს მომხმარებელი, გამომძახებელი წყვეტს: აქ მხოლოდ ის მოდის, რისი ჩვენებაც შეიძლება. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).search = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
  /** მოთხოვნა: „№12“, „#12“ და „12“ ერთი და იგივეა. */
  const query = (s) => norm(s).replace(/^[№#]\s*/, '');
  /** უბნის ნომერი: ციფრები და, სურვილისამებრ, ერთი ასო („12“, „12ა“). */
  const isNumber = (q) => /^\d+[^\s\d]?$/.test(q);
  const numCmp = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  /** ყველა სიტყვა უნდა შედიოდეს ტექსტში (რიგს მნიშვნელობა არ აქვს). */
  const hasAll = (hay, tokens) => tokens.every((t) => hay.includes(t));
  /** უკეთესი — ის, სადაც რომელიმე სიტყვა მოთხოვნით იწყება. */
  const startsRank = (text, q) => (norm(text).split(' ').some((w) => w.startsWith(q)) ? 0 : 1);

  /**
   * src = { territories: [{ id, number, name, holder }], members: [{ id, name }], pages: [{ id, label, keys }] }
   * აბრუნებს { territories, members, pages } — იგივე ობიექტები, თითო ჯგუფში არაუმეტეს limit.
   * ნომრით ძებნისას მხოლოდ უბნები ბრუნდება: ზუსტი დამთხვევა პირველია, შემდეგ ისინი, რაც ამ ციფრებით იწყება.
   */
  function search(text, src, limit = 6) {
    const q = query(text);
    const out = { territories: [], members: [], pages: [] };
    if (!q) return out;
    const T = (src && src.territories) || [];
    if (isNumber(q)) {
      out.territories = T.filter((t) => norm(t.number).startsWith(q))
        .sort((a, b) => (norm(a.number) === q ? 0 : 1) - (norm(b.number) === q ? 0 : 1) || numCmp(a.number, b.number))
        .slice(0, limit);
      return out;
    }
    const tokens = q.split(' ');
    const first = tokens[0];
    out.territories = T.filter((t) => hasAll(norm(`${t.number} ${t.name || ''} ${t.holder || ''}`), tokens))
      .sort((a, b) => startsRank(a.name, first) - startsRank(b.name, first) || numCmp(a.number, b.number))
      .slice(0, limit);
    out.members = ((src && src.members) || [])
      .filter((m) => hasAll(norm(m.name), tokens))
      .sort((a, b) => startsRank(a.name, first) - startsRank(b.name, first) || norm(a.name).localeCompare(norm(b.name)))
      .slice(0, limit);
    out.pages = ((src && src.pages) || [])
      .filter((p) => hasAll(norm(`${p.label} ${p.keys || ''}`), tokens))
      .sort((a, b) => startsRank(a.label, first) - startsRank(b.label, first))
      .slice(0, limit);
    return out;
  }

  /** ტექსტის ნაწილები მონიშვნისთვის: [{ text, hit }]. მონიშნულია მოთხოვნის პირველი დამთხვევა. */
  function highlight(text, q) {
    const s = String(text == null ? '' : text);
    const needle = query(q).split(' ')[0];
    const i = needle ? s.toLowerCase().indexOf(needle) : -1;
    if (i < 0) return [{ text: s, hit: false }];
    return [
      { text: s.slice(0, i), hit: false },
      { text: s.slice(i, i + needle.length), hit: true },
      { text: s.slice(i + needle.length), hit: false },
    ].filter((p) => p.text);
  }

  return { search, highlight, query, isNumber };
});
