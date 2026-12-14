/* თარიღების დამხმარე ფუნქციები — მუშაობს Node-შიც და ბრაუზერშიც (window.Ubnebi.dates). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).dates = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');

  function localDate(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function parse(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addMonths(iso, months) {
    const [y, m, d] = iso.split('-').map(Number);
    const first = new Date(y, m - 1 + Number(months), 1);
    const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    first.setDate(Math.min(d, lastDay));
    return localDate(first);
  }

  function daysBetween(fromIso, toIso) {
    return Math.round((parse(toIso) - parse(fromIso)) / 86400000);
  }

  function validDate(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const d = parse(v);
    if (Number.isNaN(d.getTime())) return null;
    return localDate(d) === v ? v : null;
  }

  return { localDate, addMonths, daysBetween, validDate };
});
