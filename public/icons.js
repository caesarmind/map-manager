/* იკონები — კონტურული, 24px ბადეზე, 2px ხაზი, currentColor (JW Hub-ის ბრენდ-ბუქი: docs/jw-hub-brand-book).
   ერთი sprite ყველა გვერდისთვის; ico('name') აბრუნებს <svg><use> მარკაპს. ემოჯი ინტერფეისში არ გამოიყენება. */
(function () {
  'use strict';
  const P = {
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    alert: '<path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v4M12 17h.01"/>',
    error: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5c3 0 5.5 1.8 5.5 5"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="m3 7 9 6 9-6"/>',
    note: '<path d="M4 4h16v12l-4 4H4z"/><path d="M16 20v-4h4"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="1"/><path d="M15 9V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h4"/>',
    message: '<path d="M4 5h16v11H9l-5 4z"/>',
    print: '<path d="M7 8V3h10v5M7 17H4v-6h16v6h-3"/><rect x="7" y="14" width="10" height="7"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="1"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 9"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="1"/><circle cx="9" cy="11" r="2"/><path d="M6 17c0-1.7 1.3-3 3-3s3 1.3 3 3M14 10h4M14 14h4"/>',
    map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
    pin: '<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    shape: '<path d="M12 3 21 9.5 17.5 20h-11L3 9.5z"/>',
    'pen-tool': '<path d="m12 19 7-7 3 3-7 7-3-3z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><circle cx="11" cy="11" r="2"/>',
    edit: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17z"/><path d="m13.5 6.5 3 3"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    send: '<path d="m21 3-9 9M21 3l-6 18-3-9-9-3z"/>',
    'hand-out': '<path d="M12 3v11M7 9l5-6 5 6"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    return: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 19h16"/>',
    upload: '<path d="M12 15V4M7 9l5-5 5 5"/><path d="M4 19h16"/>',
    folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
    file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',
    doc: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    palette: '<path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5S14 15 15.5 15H17a4 4 0 0 0 4-4 8 8 0 0 0-9-8z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-left': '<path d="m15 6-6 6 6 6"/>',
    'chevron-right': '<path d="m9 6 6 6-6 6"/>',
    'arrow-up': '<path d="M12 19V5M5 12l7-7 7 7"/>',
    'arrow-down': '<path d="M12 5v14M5 12l7 7 7-7"/>',
    'arrow-left': '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    'rotate-ccw': '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
    'rotate-cw': '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
    refresh: '<path d="M20 12a8 8 0 0 1-14.5 4.6M4 12a8 8 0 0 1 14.5-4.6"/><path d="M20 4v4h-4M4 20v-4h4"/>',
    navigation: '<path d="m3 11 18-8-8 18-2-8z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5M3 17l9 5 9-5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="M3 3l18 18M10.5 6.2A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.6M6.6 6.6C3.8 8.4 2 12 2 12s3.5 6 10 6c1.4 0 2.6-.3 3.7-.7"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    save: '<path d="M4 4h12l4 4v12H4z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    home: '<path d="m3 11 9-8 9 8v10h-6v-6H9v6H3z"/>',
    grid: '<rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><rect x="13" y="13" width="8" height="8"/>',
    stand: '<rect x="6" y="3" width="12" height="11" rx="1"/><path d="M9 7h6M9 10h4M9 14l-2 7M15 14l2 7M8 18h8"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="1"/><path d="M3 10.5h18M15.5 15.5h2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    logout: '<path d="M9 4H5v16h4M14 8l4 4-4 4M18 12H9"/>',
    login: '<path d="M15 4h4v16h-4M10 8l4 4-4 4M14 12H5"/>',
    'zoom-in': '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>',
    'zoom-out': '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/>',
    move: '<path d="M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4"/>',
    hexagon: '<path d="M12 2.5 20.5 7.5v9L12 21.5 3.5 16.5v-9z"/>',
    'x-square': '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="m9 9 6 6M15 9l-6 6"/>',
    'arrow-up-right': '<path d="M7 17 17 7M8 7h9v9"/>',
    circle: '<circle cx="12" cy="12" r="8"/>',
    'circle-dot': '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
    hash: '<path d="M9 3 7 21M17 3l-2 18M3 9h18M3 15h18"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    'map-pin-off': '<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><path d="m3 3 18 18"/>',
    square: '<rect x="4" y="4" width="16" height="16"/>',
    dashed: '<path d="M3 12h3M9 12h3M15 12h3M21 12h0"/>',
    waves: '<path d="M2 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
    text: '<path d="M5 6h14M12 6v14M9 20h6"/>',
    'arrow-right': '<path d="M5 12h14M12 5l7 7-7 7"/>',
    hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 0 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.5L3.3 16a2 2 0 0 1 2.8-2.8L8 15"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
    sparkles: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8z"/>',
    building: '<rect x="5" y="3" width="14" height="18"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M11 21v-3h2v3"/>',
  };
  const svg = Object.entries(P)
    .map(([k, d]) => `<symbol id="i-${k}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</symbol>`)
    .join('') +
    // პროგრამის ლოგო — „დარბაზი და ხალხი“ (საკუთარი viewBox)
    '<symbol id="i-logo" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 21 24 9l17 12"/><path d="M16.5 38.5V37a7.5 7.5 0 0 1 15 0v1.5M7.5 38.5v-1a6 6 0 0 1 5.5-6M40.5 38.5v-1a6 6 0 0 0-5.5-6"/><g fill="currentColor" stroke="none"><circle cx="24" cy="23" r="4"/><circle cx="12.5" cy="26.5" r="3"/><circle cx="35.5" cy="26.5" r="3"/></g></symbol>' +
    // JW Hub-ის ენის იკონა (top-nav__language-switcher) — შევსებული, საკუთარი viewBox
    '<symbol id="i-language" viewBox="21 23 214 192" fill="currentColor"><path d="M144.669,112.987c-2.917,3.234-4.405,6.647-4.405,10.199c0,2.184,0.734,3.93,2.202,5.299c1.469,1.369,3.363,2.063,5.676,2.063c2.907,0,6.29-1.23,10.14-3.671c-1.468-7.997-2.342-15.062-2.609-21.134C151.257,107.352,147.605,109.732,144.669,112.987zM164.096,103.879c0.536,6.747,1.092,12.164,1.707,16.312c3.085-3.135,6.151-8.83,9.207-17.046c-0.417-0.06-1.141-0.119-2.094-0.119C169.83,103.025,166.894,103.304,164.096,103.879zM77.508,114.178L95.843,114.178L86.586,89.254zM223.577,23.354H32.433c-5.854,0-10.616,4.742-10.616,10.596v138.054c0,5.854,4.762,10.616,10.616,10.616h72.747l-9.872,32.027l70.772-32.027h57.497c5.864,0,10.606-4.763,10.606-10.616V33.949C234.184,28.096,229.441,23.354,223.577,23.354zM85.901,52.702h17.065L88.055,69.966h-9.624L85.901,52.702zM106.072,140.749l-5.873-15.26H73.34l-5.536,15.26H53.407l26.164-67.172h14.356l26.908,67.172H106.072zM195.746,134.24c-4.563,5.179-10.478,9.227-17.76,12.184l-4.861-8.096c14.01-5.597,20.994-12.105,20.994-19.507c0-3.115-0.973-5.993-2.917-8.612c-1.965-2.619-4.515-4.425-7.67-5.477c-3.998,11.668-9.188,20.142-15.587,25.439c0.536,1.746,1.31,3.453,2.342,5.14l-8.335,3.572l-1.319-3.394c-4.117,2.619-8.682,3.949-13.722,3.949c-4.236,0-7.839-1.469-10.735-4.366c-2.927-2.957-4.386-6.688-4.386-11.212c0-5.933,2.113-11.291,6.35-16.033c4.228-4.803,9.883-8.354,16.947-10.696c-0.09-2.063-0.109-5.278-0.109-9.584l-18.019,2.143l-1.002-8.434l19.13-2.282l0.675-11.509l8.989,0.556c-0.397,2.262-0.755,5.517-1.102,9.763l27.691-3.313l1.191,8.532l-29.161,3.751l0.169,8.572c2.302-0.754,5.715-1.131,10.239-1.131c7.72,0,14.466,2.262,20.211,6.807c5.725,4.544,8.603,10.259,8.603,17.125C202.593,123.683,200.33,129.061,195.746,134.24z"/></symbol>';
  function inject() {
    if (document.getElementById('ico-sprite')) return;
    const holder = document.createElement('div');
    holder.innerHTML = `<svg id="ico-sprite" width="0" height="0" style="position:absolute" aria-hidden="true">${svg}</svg>`;
    document.body.insertBefore(holder.firstChild, document.body.firstChild);
  }
  if (document.body) inject();
  else document.addEventListener('DOMContentLoaded', inject);
  /** ico('edit') → <svg class="ico"><use href="#i-edit"/></svg>; cls — დამატებითი კლასი, label — sr-only წარწერა */
  const plain = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // label ჩვეულებრივი ტექსტია (მაგ. მაუწყებლის სახელი) — HTML-ად არასდროს იწერება, გამომძახებელი წინასწარ არ ამუშავებს
  window.ico = function (name, cls, label) {
    if (!P[name] && name !== 'logo') name = 'circle';
    return `<svg class="ico${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>${label ? `<span class="sr-only">${plain(label)}</span>` : ''}`;
  };
  /** Google-ის ფერადი „G“ — შესვლის ღილაკებისთვის (Google-ის ბრენდინგის წესით ლოგო არ იცვლება) */
  window.googleG = function () {
    return '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  };
  window.ICONS = Object.keys(P);
})();
