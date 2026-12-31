/* სადემონსტრაციო რეჟიმის კლიენტი (tools/demo.js ამატებს config.js-ში): Google-ის შესვლის, თანხმობის,
   ფაილის არჩევის (Picker) და წერილების იმიტაცია. Drive-ის მოთხოვნები ლოკალურ სერვერზე მიდის (/__gapi). */
(function () {
  'use strict';
  const DEMO = window.UBNEBI_DEMO;
  const G = 'https://www.googleapis.com';

  /* ---- „თავიდან დაწყების“ შემდეგ ამ მოწყობილობის მეხსიერება იშლება ---- */
  try {
    if (localStorage.getItem('demo.epoch') !== String(DEMO.epoch)) {
      const accounts = localStorage.getItem('demo.accounts');
      localStorage.clear();
      if (accounts) localStorage.setItem('demo.accounts', accounts);
      localStorage.setItem('demo.epoch', String(DEMO.epoch));
      indexedDB.deleteDatabase('ubnebi');
    }
  } catch (e) {
    /* ignore */
  }

  /* ---- Drive API → ლოკალური ყალბი Drive ---- */
  const origFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input && input.url;
    if (url && url.startsWith(G)) return origFetch('/__gapi' + url.slice(G.length), init);
    return origFetch(input, init);
  };

  /* ---- ფანჯრები ---- */
  const css = `
  .demo-scrim{position:fixed;inset:0;background:#0008;z-index:10000;display:flex;align-items:center;justify-content:center;padding:1rem}
  .demo-dlg{background:#fff;color:#202124;width:100%;max-width:420px;border-radius:8px;box-shadow:0 8px 32px #0006;font-family:Roboto,Arial,'Noto Sans Georgian',sans-serif;overflow:hidden}
  .demo-dlg header{padding:1.25rem 1.5rem .5rem;text-align:center}
  .demo-g{font-size:1.5rem;font-weight:500;letter-spacing:-.5px}
  .demo-g b:nth-child(1){color:#4285f4}.demo-g b:nth-child(2){color:#ea4335}.demo-g b:nth-child(3){color:#fbbc05}.demo-g b:nth-child(4){color:#4285f4}.demo-g b:nth-child(5){color:#34a853}.demo-g b:nth-child(6){color:#ea4335}
  .demo-dlg h3{font-size:1.25rem;font-weight:400;margin:.5rem 0 .25rem;color:#202124}
  .demo-dlg p,.demo-dlg label,.demo-dlg span,.demo-dlg div{color:inherit}
  .demo-dlg .sub{color:#5f6368;font-size:.9rem;margin:0}
  .demo-dlg .body{padding:.5rem 1.5rem 1rem}
  .demo-acc{display:flex;gap:.75rem;align-items:center;width:100%;border:0;border-bottom:1px solid #e0e0e0;background:none;padding:.75rem .25rem;cursor:pointer;text-align:left;font:inherit;color:inherit}
  .demo-acc:hover{background:#f1f3f4}
  .demo-ava{width:32px;height:32px;border-radius:50%;background:#1a73e8;color:#fff;display:grid;place-items:center;font-weight:500;flex:none}
  .demo-dlg input[type=email]{width:100%;box-sizing:border-box;border:1px solid #dadce0;border-radius:4px;padding:.75rem;font:inherit;margin:.75rem 0 .5rem;background:#fff;color:#202124;min-height:0;box-shadow:none}
  .demo-dlg .row{display:flex;justify-content:flex-end;gap:.5rem;padding:.75rem 1.5rem 1.25rem}
  .demo-btn{border:0;border-radius:4px;padding:.55rem 1.25rem;font:inherit;font-weight:500;cursor:pointer;background:none;color:#1a73e8}
  .demo-btn.primary{background:#1a73e8;color:#fff}
  .demo-btn:disabled{opacity:.5;cursor:default}
  .demo-perm{display:flex;gap:.75rem;align-items:flex-start;border:1px solid #dadce0;border-radius:4px;padding:.75rem;margin:.75rem 0;font-size:.95rem}
  .demo-perm input{margin-top:.2rem}
  .demo-note{background:#fef7e0;color:#5f4b00;font-size:.8rem;padding:.5rem 1.5rem;margin:0}
  .demo-dlg.wide{max-width:560px}
  .demo-file{display:flex;gap:.75rem;align-items:center;width:100%;border:0;border-bottom:1px solid #e0e0e0;background:none;padding:.65rem .25rem;cursor:pointer;text-align:left;font:inherit;color:inherit}
  .demo-file.sel{background:#e8f0fe}
  .demo-file .ic{width:28px;height:28px;border-radius:4px;display:grid;place-items:center;flex:none;color:#fff;font-size:.75rem;font-weight:700}
  .demo-file .meta{color:#5f6368;font-size:.8rem}
  .demo-tabs{display:flex;gap:1rem;border-bottom:1px solid #e0e0e0;padding:0 1.5rem}
  .demo-tabs button{border:0;background:none;padding:.6rem 0;font:inherit;color:#5f6368;cursor:pointer;border-bottom:3px solid transparent}
  .demo-tabs button.on{color:#1a73e8;border-color:#1a73e8}
  .demo-empty{color:#5f6368;padding:1.5rem .25rem;text-align:center}
  .dh-bar{position:fixed;left:.75rem;bottom:.75rem;z-index:9000;background:#202124;color:#fff;border-radius:6px;padding:.4rem .5rem;display:flex;gap:.35rem;align-items:center;font:13px/1.3 'Noto Sans Georgian',Arial,sans-serif;box-shadow:0 2px 10px #0005;flex-wrap:wrap;max-width:calc(100vw - 1.5rem)}
  @media (min-width:900px){.dh-bar{left:calc(220px + .75rem);max-width:calc(100vw - 220px - 1.5rem)}} /* გვერდითა მენიუს არ ეფარება */
  @media (max-width:899px){body.nav-open .dh-bar{display:none}}
  .dh-bar b{background:#f9ab00;color:#202124;border-radius:3px;padding:.1rem .35rem}
  .dh-bar button,.dh-bar a{background:#3c4043;color:#fff;border:0;border-radius:4px;padding:.3rem .55rem;font:inherit;cursor:pointer;text-decoration:none}
  .dh-bar button:hover,.dh-bar a:hover{background:#5f6368}
  .dh-bar .cnt{background:#ea4335;border-radius:9px;padding:0 .4rem;margin-left:.25rem}
  .demo-mail{border:1px solid #e0e0e0;border-radius:6px;padding:.75rem;margin:.5rem 0;font-size:.92rem}
  .demo-mail .from{color:#5f6368;font-size:.8rem}
  .demo-dev{display:block;padding:.55rem .25rem;border-bottom:1px solid #e0e0e0;color:#1a73e8;text-decoration:none}
  .demo-dev.cur{color:#202124;font-weight:500}
  `;
  const el = (html) => {
    const d = document.createElement('div');
    d.innerHTML = html.trim();
    return d.firstChild;
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  function ready(fn) {
    if (document.body) fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }
  ready(() => document.head.appendChild(el(`<style>${css}</style>`)));
  const logo = '<div class="demo-g"><b>G</b><b>o</b><b>o</b><b>g</b><b>l</b><b>e</b></div>';
  const note = '<p class="demo-note">დემო: ეს Google-ის ფანჯრის იმიტაციაა. ნამდვილ საიტზე აქ Google-ის ნამდვილი ფანჯარა გაიხსნება.</p>';
  function modal(html, cls = '') {
    const s = el(`<div class="demo-scrim"><div class="demo-dlg ${cls}">${html}${note}</div></div>`);
    document.body.appendChild(s);
    return s;
  }
  const accounts = () => {
    try {
      return JSON.parse(localStorage.getItem('demo.accounts') || '[]');
    } catch (e) {
      return [];
    }
  };
  const remember = (email) => {
    const list = accounts().filter((a) => a !== email);
    list.unshift(email);
    localStorage.setItem('demo.accounts', JSON.stringify(list.slice(0, 6)));
  };
  const emailOf = (token) => (/^fake-(.+)-\d+$/.exec(token || '') || [])[1] || '';

  /** ანგარიშის არჩევა → (პირველად) თანხმობა. */
  function chooseAccount(done) {
    const list = accounts();
    const s = modal(`<header>${logo}<h3>ანგარიშის არჩევა</h3><p class="sub">„კრების მენეჯერში“ გადასასვლელად</p></header>
      <div class="body">
        ${list.map((a) => `<button class="demo-acc" data-acc="${esc(a)}"><span class="demo-ava">${esc(a[0].toUpperCase())}</span><span>${esc(a)}</span></button>`).join('')}
        <form><input type="email" required placeholder="${list.length ? 'სხვა ანგარიში — ელფოსტა' : 'ელფოსტა, მაგ. giorgi@gmail.com'}"><div style="text-align:right"><button class="demo-btn primary">შემდეგი</button></div></form>
      </div>
      <div class="row"><button class="demo-btn" data-cancel>გაუქმება</button></div>`);
    const finish = (email) => {
      s.remove();
      if (!email) return done(null);
      email = email.trim().toLowerCase();
      remember(email);
      const consented = localStorage.getItem('demo.consent.' + email);
      if (consented) return done(email);
      consent(email, (ok) => {
        if (ok) localStorage.setItem('demo.consent.' + email, '1');
        done(ok ? email : null);
      });
    };
    s.querySelectorAll('[data-acc]').forEach((b) => b.addEventListener('click', () => finish(b.dataset.acc)));
    s.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      finish(e.target.querySelector('input').value);
    });
    s.querySelector('[data-cancel]').addEventListener('click', () => finish(null));
    setTimeout(() => s.querySelector('input').focus(), 0);
  }
  function consent(email, done) {
    const s = modal(`<header>${logo}<h3>„კრების მენეჯერს“ სურს წვდომა თქვენს Google-ის ანგარიშზე</h3><p class="sub">${esc(email)}</p></header>
      <div class="body">
        <label class="demo-perm"><input type="checkbox" checked><span>Google Drive-ის მხოლოდ იმ ფაილების ნახვა, რედაქტირება, შექმნა და წაშლა, რომლებსაც ამ აპით იყენებთ</span></label>
        <p class="sub">აპი თქვენს სხვა ფაილებს ვერ ხედავს — მხოლოდ კრების საქაღალდეს, რომელსაც თავად შექმნის ან თქვენ აირჩევთ.</p>
      </div>
      <div class="row"><button class="demo-btn" data-no>გაუქმება</button><button class="demo-btn primary" data-yes>გაგრძელება</button></div>`);
    const box = s.querySelector('input');
    box.addEventListener('change', () => (s.querySelector('[data-yes]').disabled = !box.checked));
    s.querySelector('[data-yes]').addEventListener('click', () => {
      s.remove();
      done(true);
    });
    s.querySelector('[data-no]').addEventListener('click', () => {
      s.remove();
      done(false);
    });
  }

  /** Picker: საქაღალდე („ჩემი“ / „გაზიარებული“) ან ფაილები საქაღალდის შიგნით. */
  async function openPicker(cfg, cb) {
    const who = emailOf(cfg.token);
    const view = cfg.views[0] || {};
    const folders = view.id === 'folders' && !view.ids;
    let tab = 'shared';
    let sel = [];
    const load = (v) => fetch(`/__demo/picker?who=${encodeURIComponent(who)}&view=${v.ids ? 'ids' : v.id}&parent=${encodeURIComponent(v.parent || '')}&ids=${encodeURIComponent(v.ids || '')}`).then((r) => r.json());
    const s = modal(`<header>${logo}<h3>${esc(cfg.title || 'არჩევა')}</h3><p class="sub">Google Drive · ${esc(who)}</p></header>
      ${folders ? '<div class="demo-tabs"><button data-tab="shared" class="on">ჩემთან გაზიარებული</button><button data-tab="mine">ჩემი დისკი</button></div>' : ''}
      <div class="body"><div data-list></div></div>
      <div class="row"><button class="demo-btn" data-cancel>გაუქმება</button><button class="demo-btn primary" data-ok disabled>არჩევა</button></div>`, 'wide');
    const box = s.querySelector('[data-list]');
    const okBtn = s.querySelector('[data-ok]');
    let items = [];
    const draw = () => {
      const shown = folders ? items.filter((f) => (tab === 'shared' ? f.shared : !f.shared)) : items;
      box.innerHTML = shown.length
        ? shown
            .map((f) => {
              const isFolder = f.mimeType === 'application/vnd.google-apps.folder';
              const color = isFolder ? '#5f6368' : f.name.endsWith('.json') ? '#1a73e8' : '#188038';
              return `<button class="demo-file ${sel.includes(f.id) ? 'sel' : ''}" data-id="${esc(f.id)}"><span class="ic" style="background:${color}">${isFolder ? '▤' : f.name.split('.').pop().slice(0, 4).toUpperCase()}</span>
                <span><div>${esc(f.name)}</div><div class="meta">${f.shared ? 'მფლობელი: ' + esc(f.owner) : 'ჩემი'}</div></span></button>`;
            })
            .join('')
        : `<div class="demo-empty">${folders && tab === 'shared' ? 'თქვენთან ჯერ არაფერი გაუზიარებიათ. შეამოწმეთ ფოსტა — მოწვევა მოვიდა?' : 'ცარიელია'}</div>`;
      box.querySelectorAll('[data-id]').forEach((b) =>
        b.addEventListener('click', () => {
          const id = b.dataset.id;
          if (cfg.multi) sel = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
          else sel = [id];
          okBtn.disabled = !sel.length;
          draw();
        })
      );
    };
    s.querySelectorAll('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        tab = b.dataset.tab;
        s.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
        draw();
      })
    );
    s.querySelector('[data-cancel]').addEventListener('click', () => {
      s.remove();
      cb({ action: 'cancel' });
    });
    okBtn.addEventListener('click', () => {
      s.remove();
      cb({ action: 'picked', docs: items.filter((f) => sel.includes(f.id)).map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType })) });
    });
    items = await load(view);
    if (!folders) sel = items.map((f) => f.id); // ფაილები — ორივე წინასწარ მონიშნული
    okBtn.disabled = !sel.length;
    draw();
  }

  /* ---- window.google: GIS (შესვლა) + Picker ---- */
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: (o) => ({
          requestAccessToken: () =>
            chooseAccount((email) => {
              if (!email) return o.error_callback && o.error_callback({ type: 'popup_closed' });
              o.callback({ access_token: `fake-${email}-${Date.now()}`, expires_in: 3600, scope: o.scope });
            }),
        }),
        revoke: () => {},
      },
    },
    picker: {
      ViewId: { FOLDERS: 'folders', DOCS: 'docs' },
      Action: { PICKED: 'picked', CANCEL: 'cancel' },
      Feature: { MULTISELECT_ENABLED: 'multiselect' },
      DocsView: class {
        constructor(id) {
          this.id = id;
        }
        setOwnedByMe() {
          return this;
        }
        setIncludeFolders() {
          return this;
        }
        setSelectFolderEnabled() {
          return this;
        }
        setParent(p) {
          this.parent = p;
          return this;
        }
        setFileIds(ids) {
          this.ids = ids;
          return this;
        }
      },
      PickerBuilder: class {
        constructor() {
          this.cfg = { views: [], multi: false };
        }
        setDeveloperKey() {
          return this;
        }
        setAppId() {
          return this;
        }
        setOAuthToken(t) {
          this.cfg.token = t;
          return this;
        }
        setTitle(t) {
          this.cfg.title = t;
          return this;
        }
        enableFeature(f) {
          if (f === 'multiselect') this.cfg.multi = true;
          return this;
        }
        addView(v) {
          this.cfg.views.push(v);
          return this;
        }
        setCallback(cb) {
          this.cb = cb;
          return this;
        }
        build() {
          return { setVisible: () => openPicker(this.cfg, this.cb) };
        }
      },
    },
  };

  /* ---- დემოს ზოლი: მოწყობილობები, ფოსტა, თავიდან დაწყება ---- */
  const currentEmail = () => {
    try {
      const t = JSON.parse(localStorage.getItem('ubnebi.gtoken') || 'null');
      return t && t.email;
    } catch (e) {
      return null;
    }
  };
  async function mailFor(email) {
    if (!email) return [];
    return fetch(`/__demo/mail?who=${encodeURIComponent(email)}`).then((r) => r.json());
  }
  function showMail(list, email) {
    const others = DEMO.devices.filter((d) => !d.current);
    const s = modal(`<header>${logo.replace('Google', 'Gmail')}<h3>შემოსული წერილები</h3><p class="sub">${esc(email || 'ჯერ არ ხართ შესული')}</p></header>
      <div class="body">${
        list.length
          ? list
              .map(
                (m) => `<div class="demo-mail"><div class="from">${esc(m.from)} (Google Drive) · ${new Date(m.at).toLocaleString('ka-GE')}</div>
              <p><b>${esc(m.from)}</b> გაგიზიარათ საქაღალდე: <b>${esc(m.folder)}</b> (${m.role === 'reader' ? 'ნახვა' : 'რედაქტირება'})</p>
              ${m.message ? `<p>„${esc(m.message).replace(/https?:\/\/localhost:\d+\/(\S*)/g, (_, rest) => `<a href="${location.origin}/${rest.replace(/&amp;/g, '&')}">${location.origin}/${rest}</a>`)}“</p>` : ''}</div>`
              )
              .join('')
          : '<div class="demo-empty">წერილები არ არის. მოწვევა მფლობელის მოწყობილობიდან იგზავნება: პარამეტრები → „მოწვევა“.</div>'
      }
      <p class="sub">დემოში წერილის ბმული მფლობელის მისამართზე მიუთითებს — მოწვეულის „ტელეფონი“ ესაა: ${others.map((d) => `<a href="${d.url}">${esc(d.label)}</a>`).join(', ')}</p></div>
      <div class="row"><button class="demo-btn primary" data-close>დახურვა</button></div>`);
    s.querySelector('[data-close]').addEventListener('click', () => s.remove());
  }
  function showDevices() {
    const s = modal(`<header><h3>დემოს „მოწყობილობები“</h3><p class="sub">თითოს თავისი მეხსიერება აქვს, Drive კი საერთოა</p></header>
      <div class="body">${DEMO.devices.map((d) => `<a class="demo-dev ${d.current ? 'cur' : ''}" href="${d.url}" ${d.current ? '' : 'target="_blank"'}>${esc(d.label)} — ${esc(d.url)}${d.current ? ' (ეს)' : ''}</a>`).join('')}</div>
      <div class="row"><button class="demo-btn primary" data-close>დახურვა</button></div>`);
    s.querySelector('[data-close]').addEventListener('click', () => s.remove());
  }
  async function drawBar() {
    let bar = document.querySelector('.dh-bar');
    if (!bar) {
      bar = el('<div class="dh-bar"></div>');
      document.body.appendChild(bar);
    }
    const email = currentEmail();
    const list = await mailFor(email).catch(() => []);
    bar.innerHTML = `<b>დემო</b><span>${esc(DEMO.device)}</span>
      <button data-dev>მოწყობილობები</button>
      <button data-mail>ფოსტა${list.length ? `<span class="cnt">${list.length}</span>` : ''}</button>
      <button data-reset title="ყველა მოწყობილობის და Drive-ის გასუფთავება">თავიდან დაწყება</button>`;
    bar.querySelector('[data-dev]').addEventListener('click', showDevices);
    bar.querySelector('[data-mail]').addEventListener('click', () => showMail(list, email));
    bar.querySelector('[data-reset]').addEventListener('click', async () => {
      if (!confirm('დემოს ყველა მონაცემი წაიშლება (Drive, წერილები, ყველა „მოწყობილობა“). გავაგრძელოთ?')) return;
      await fetch('/__demo/reset', { method: 'POST' });
      localStorage.clear();
      indexedDB.deleteDatabase('ubnebi');
      location.reload();
    });
  }
  ready(() => {
    drawBar();
    setInterval(drawBar, 4000);
  });
})();
