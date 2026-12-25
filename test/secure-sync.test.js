'use strict';

/* დაშიფრული db.json რამდენიმე მოწყობილობაზე (public/secure.js), ყალბი Drive-ით: წაშლის წესები docs/device-storage-plan.md-დან. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, create, invite, form } = require('../tools/test-devices');

const names = (w) => Array.from(w.LocalStore.data.members, (m) => m.name).sort(); // vm-ის მასივი ჩვენსაში გადმოდის
const add = (w, name) => w.api('POST', '/api/members', { name });
const sync = async (w) => {
  const r = await w.Sync.pull();
  if (!w.LocalStore.meta.dirty) return r;
  return w.Sync.push();
};
async function secured(people = []) {
  const W = world();
  const o = await W.device('owner@x.ge');
  o.localStorage.setItem('ubnebi.secure', '1');
  const folder = await create(o, 'ვაკე');
  await add(o, 'ნინო ბერიძე');
  await o.Devices.refresh();
  const code = await o.Devices.prepare();
  await o.Devices.finish(code.slice(-4));
  await o.Sync.push();
  await o.Drive.dailyBackup(o.LocalStore.data, '2027-01-01', null); // ღია დღიური ასლი ჩართვამდე
  for (const [email, role] of people) await invite(o, email, role);
  const file = () => W.file('db.json');
  const raw = async () => JSON.parse(await file().content.text());
  /** ყველაფერი, რასაც გატეხილი ანგარიში წაიკითხავს: ფაილი და მისი ვერსიები */
  const leaked = async (what) => {
    for (const b of [file().content, ...file().revisions.map((r) => r.blob)]) if ((await b.text()).includes(what)) return true;
    return false;
  };
  const join = async (email) => {
    const w = await W.device(email);
    await w.join(folder.id);
    return w;
  };
  const approve = async (w, by = o) => {
    await by.Sync.pull();
    await by.Devices.approve(w.Devices.view.me);
    await by.Sync.push();
  };
  const member = async (email) => {
    const w = await join(email);
    await approve(w);
    await w.Sync.pull();
    return w;
  };
  assert.equal((await o.Secure.turnOn()).status, 'pushed');
  return { W, o, folder, code, file, raw, leaked, join, approve, member };
}

test('ჩართვის მერე Drive-ზე ღია აღარაფერია, ძველ ვერსიებშიც; ძველი აპი ფაილს არ გადაწერს', async () => {
  const s = await secured();
  assert.equal(await s.leaked('ბერიძე'), false);
  assert.equal(await s.o.Drive.db.openBackups(), 0, 'დღიური ასლებიც წაიშალა');
  const raw = await s.raw();
  assert.equal(s.o.Ubnebi.domain.tooNew(raw), true);
  assert.equal(raw.secure.lock, undefined, 'სხვა მოწყობილობა არ არის: ასადები არაფერია');
  assert.equal(s.file().revisions.length, 1);
  assert.equal((await s.o.Sync.pull()).status, 'current');
});

test('ახალი ტელეფონი დადასტურებამდე ვერაფერს კითხულობს; მერე იღებს და ასლი იშლება', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.join('g@x.ge');
  assert.equal(g.Devices.view.state, 'wait');
  assert.equal((await g.Sync.pull()).status, 'locked');
  assert.deepEqual(names(g), []);
  await s.approve(g);
  assert.ok((await s.raw()).secure.lock);
  assert.equal(await s.leaked('ბერიძე'), false);
  assert.deepEqual([...s.o.Secure.status.waiting], [g.Devices.view.me]);
  assert.equal((await g.Sync.pull()).status, 'updated');
  assert.deepEqual(names(g), ['ნინო ბერიძე']);
  await s.o.Sync.pull();
  assert.equal((await s.raw()).secure.lock, undefined, 'ყველამ მიიღო');
  assert.equal(s.file().revisions.length, 1);
  assert.equal((await g.Sync.pull()).status, 'current');
});

test('ორივე მხარის ცვლილება მიდის და მოდის; როლი მოქმედებს', async () => {
  const s = await secured([['g@x.ge', 'editor'], ['d@x.ge', 'dispatcher']]);
  const g = await s.member('g@x.ge');
  const d = await s.member('d@x.ge');
  await add(g, 'გიორგი');
  await g.Sync.push();
  await sync(s.o);
  await sync(d);
  assert.deepEqual(names(d), ['გიორგი', 'ნინო ბერიძე']);
  // გამცემი აპის გვერდის ავლით როლს იცვლის
  await d.LocalStore.sync.atomic(async () => {
    const x = structuredClone(d.LocalStore.data);
    x.settings.roleOf['d@x.ge'] = 'editor';
    await d.LocalStore.sync.replace(x, { dirty: true });
  });
  await d.Sync.push();
  await sync(g);
  assert.equal(g.LocalStore.data.settings.roleOf['d@x.ge'], 'dispatcher');
});

test('ერთდროული გამოქვეყნება: გადაფარული ცვლილება ბრუნდება', async () => {
  const s = await secured([['a@x.ge', 'editor'], ['b@x.ge', 'editor']]);
  const a = await s.member('a@x.ge');
  const b = await s.member('b@x.ge');
  await sync(a);
  await add(a, 'ანა');
  await add(b, 'ბექა');
  // Drive-ს პირობითი ჩაწერა არ აქვს: b-ს ჩაწერა a-სას ფარავს, თუმცა შემოწმებისას ფაილი უცვლელი იყო
  const before = await b.Drive.db.meta();
  const write = b.Drive.db.write;
  const meta = b.Drive.db.meta;
  let raced = false;
  b.Drive.db.write = async (...x) => {
    if (!raced) {
      raced = true;
      await a.Sync.push();
    }
    return write(...x);
  };
  await b.Sync.push();
  b.Drive.db.write = write;
  assert.ok(before && meta);
  for (let i = 0; i < 3; i++) for (const w of [a, b, s.o]) await sync(w);
  for (const w of [a, b, s.o]) assert.deepEqual(names(w), ['ანა', 'ბექა', 'ნინო ბერიძე']);
});

test('ტელეფონი, რომელმაც ვერ მოასწრო: ითხოვს, ვისაც აქვს, თავიდან დებს; მისი ცვლილებაც არ იკარგება', async () => {
  const s = await secured([['g@x.ge', 'editor'], ['b@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  await s.o.Sync.pull();
  await add(s.o, 'ახალი');
  await s.o.Sync.push();
  await b.Sync.pull();
  // ვადა გავიდა: g-ს ჯერ არ მიუღია, ასლს ნებისმიერი შლის
  const cur = await s.raw();
  const { rev, wid } = cur;
  await b.Drive.db.write({ ...cur, secure: { ...cur.secure, until: new Date(Date.now() - 1000).toISOString() } }, { rev: String(rev), wid, sec: '1' });
  await b.Sync.pull();
  assert.equal((await s.raw()).secure.lock, undefined);
  await add(g, 'ჩემი');
  assert.equal((await g.Sync.push()).status, 'missed');
  assert.equal(g.LocalStore.meta.dirty, true);
  await b.Sync.pull();
  assert.ok((await s.raw()).secure.lock);
  await sync(g);
  await sync(s.o);
  assert.deepEqual(names(s.o), ['ახალი', 'ნინო ბერიძე', 'ჩემი']);
  assert.deepEqual(names(g), names(s.o));
});

test('წაშლის მომენტში მოსული ახალი ასლი არ იკარგება', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  const write = s.o.Drive.db.write;
  s.o.Drive.db.write = async (...x) => {
    s.o.Drive.db.write = write;
    await add(g, 'ამ წამს');
    await g.Sync.push();
    return write(...x); // მფლობელის „ცარიელი“ ფარავს ახალს
  };
  await s.o.Sync.pull();
  assert.equal(s.o.Drive.db.write, write, 'წაშლა დაიწყო');
  await g.Sync.pull();
  await s.o.Sync.pull();
  assert.deepEqual(names(s.o), ['ამ წამს', 'ნინო ბერიძე']);
});

test('გატეხილი Gmail: ღია ან ძველი ფაილი, ყალბი ასლი და შეცვლილი სია არავის უფუჭებს მონაცემს', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  await s.o.Sync.pull();
  const old = await s.raw();
  await add(g, 'გიორგი');
  await g.Sync.push();
  await sync(s.o);
  const put = (obj, props) => s.o.Drive.db.write(obj, props);
  const good = ['გიორგი', 'ნინო ბერიძე'];
  const fine = async (why) => {
    g.Sync.configure(g.Drive.remote); // აპი თავიდან გაიხსნა: შეკეთების მთვლელი ნულიდან
    await sync(g);
    assert.deepEqual(names(g), good, why);
    const raw = await s.raw();
    assert.equal(raw.secure && raw.secure.stamp.wid, g.LocalStore.data.wid, `${why}: ნამდვილი ასლი დაბრუნდა`);
  };
  // ღია ფაილი ყალბი როლებით
  const plain = structuredClone(g.LocalStore.data);
  plain.members = [];
  plain.rev = 90;
  plain.wid = 'evil';
  await put(plain, { rev: '90', wid: null, sec: null });
  await fine('ღია ფაილი');
  // ღია ფაილი, ნიშნები კი ხელუხლებელია (Drive-ის გვერდიდან ახალი ვერსიის ატვირთვა)
  await put(plain, {});
  await fine('ღია ფაილი ძველი ნიშნით');
  // ძველი ასლი
  await put(old, { rev: String(old.rev), wid: old.wid, sec: '1' });
  await fine('ძველი ასლი');
  // ყალბი ავტორი
  const K = g.Ubnebi.keys;
  const evil = await K.device();
  const data = { ...plain, wid: 'w-evil' };
  const cur = await s.raw();
  const copy = await g.Ubnebi.secure.make({ dev: evil, root: cur.secure.devices.root, data, base: null, trail: [], at: new Date().toISOString() });
  await put({ ...cur, wid: 'w-evil', rev: 90, secure: { ...cur.secure, stamp: copy.stamp, lock: await K.lock(copy.body, g.Devices.recipients(), 'w-evil') } }, { rev: '90', wid: 'w-evil', sec: '1' });
  await fine('ყალბი ავტორი');
});

test('უცხო მოწყობილობა მფლობელის პაროლით: ვერ კითხულობს და თავს სანდოდ ვერ აქცევს', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  const thief = await s.join('owner@x.ge');
  assert.equal((await thief.Sync.pull()).status, 'locked');
  assert.deepEqual(names(thief), []);
  await assert.rejects(thief.Secure.turnOff());
  await assert.rejects(thief.Devices.approve(thief.Devices.view.me));
  // თავიდან მომზადებაც: მონაცემი არ აქვს
  const code = await thief.Devices.prepare();
  await assert.rejects(thief.Devices.finish(code.slice(-4)));
  await add(g, 'გიორგი');
  await g.Sync.push();
  assert.equal((await thief.Sync.pull()).status, 'locked');
  assert.equal(await s.leaked('გიორგი'), false);
});

test('გათიშული მოწყობილობა ახალ ასლს ვეღარ ხსნის და ვერც აქვეყნებს', async () => {
  const s = await secured([['g@x.ge', 'editor'], ['b@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  await s.o.Sync.pull();
  await s.o.Devices.revoke(g.Devices.view.me);
  await add(s.o, 'საიდუმლო');
  await s.o.Sync.push();
  assert.equal((await g.Sync.pull()).status, 'locked');
  assert.equal(g.Devices.view.state, 'revoked');
  await add(g, 'ხმაური');
  assert.equal((await g.Sync.push()).status, 'locked');
  await b.Sync.pull();
  assert.deepEqual(names(b), ['ნინო ბერიძე', 'საიდუმლო']);
});

test('გამორთვა მფლობელის ხელმოწერით: ყველა ისევ ღია ფაილზე მუშაობს', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  await s.o.Secure.turnOff();
  assert.equal((await s.raw()).secure, undefined);
  assert.equal((await g.Sync.pull()).status, 'updated');
  assert.equal(g.Secure.on, false);
  await add(g, 'გიორგი');
  assert.equal((await g.Sync.push()).status, 'pushed');
  await s.o.Sync.pull();
  assert.deepEqual(names(s.o), ['გიორგი', 'ნინო ბერიძე']);
  assert.equal((await s.raw()).secure, undefined);
  assert.equal(s.file().appProperties.sec, undefined);
  await s.o.Secure.turnOn();
  assert.equal((await g.Sync.pull()).status, 'updated');
  assert.equal(g.Secure.on, true);
  assert.equal(await s.leaked('გიორგი'), false);
});

test('ყველა მოწყობილობა დაიკარგა: სარეზერვო ფაილი და ფურცელი კრებას აბრუნებს', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const b = await s.o.Devices.backup({});
  const bytes = new Uint8Array(await b.blob.arrayBuffer());
  await add(s.o, 'ფაილის მერე');
  await s.o.Sync.push();
  const n = await s.join('owner@x.ge');
  const r = await n.Devices.restore(await n.Devices.openBackup(bytes, s.code));
  assert.deepEqual([r.keeper, r.takeOver], [true, true]);
  assert.equal((await n.Secure.takeOver()).status, 'pushed');
  assert.deepEqual(names(n), ['ნინო ბერიძე']);
  assert.equal(n.LocalStore.data.settings.roleOf['g@x.ge'], 'editor', 'როლებიც ფაილიდანაა');
  const g = await s.join('g@x.ge');
  await s.approve(g, n);
  await g.Sync.pull();
  assert.deepEqual(names(g), ['ნინო ბერიძე']);
  assert.equal(await s.leaked('ბერიძე'), false);
});

test('ფაილიდან აღდგენილ ახალ კომპიუტერთან სხვის უფრო ახალი მოდის შეკითხვის გარეშე, აქ შეცვლილიც რჩება', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  await s.o.Sync.pull();
  const b = await s.o.Devices.backup({});
  const bytes = new Uint8Array(await b.blob.arrayBuffer());
  await add(s.o, 'ფაილის მერე');
  await s.o.Sync.push();
  await g.Sync.pull();
  await s.o.Sync.pull();
  assert.equal((await s.raw()).secure.lock, undefined);
  for (const edit of [false, true]) {
    const n = await s.join('owner@x.ge');
    const r = await n.Devices.restore(await n.Devices.openBackup(bytes, s.code));
    assert.deepEqual([r.keeper, r.takeOver], [true, true]);
    assert.notEqual((await n.Sync.pull()).status, 'foreign');
    assert.deepEqual(names(n), ['ნინო ბერიძე']);
    if (edit) await add(n, 'აღდგენის მერე');
    for (let i = 0; i < 3; i++) for (const w of [g, n]) {
      assert.notEqual((await w.Sync.pull()).status, 'foreign');
      if (w.LocalStore.meta.dirty) await w.Sync.push();
    }
    const want = ['ნინო ბერიძე', 'ფაილის მერე', ...(edit ? ['აღდგენის მერე'] : [])].sort();
    for (const w of [g, n]) assert.deepEqual(names(w).sort(), want);
  }
  assert.equal(await s.leaked('ბერიძე'), false);
});

test('მნახველი დაშიფრულს ვერ კითხულობს და ფაილს არ ეხება', async () => {
  const s = await secured();
  await s.o.Drive.invite('v@x.ge', 'reader', '');
  const v = await s.W.device('v@x.ge');
  assert.equal((await v.join(s.folder.id)).status, 'viewer');
  assert.equal(v.Devices.view.state, 'viewer');
});

test('ღია ფაილზე დაბრუნებას მფლობელის ხელმოწერა სჭირდება, ძველი „გამორთვა“ კი მეორედ არ გამოდგება', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  await s.o.Secure.turnOff();
  const open = await s.raw();
  await g.Sync.pull();
  await s.o.Secure.turnOn();
  await g.Sync.pull();
  await s.o.Drive.db.write(open, { rev: String(open.rev), sec: null, wid: null });
  await g.Sync.pull();
  assert.equal(g.Secure.on, true);
  assert.ok((await s.raw()).secure, 'დაშიფრული ასლი დაბრუნდა');
});

test('დაკარგული ტელეფონის ნაცვლად ახალი: ძველის აღნიშვნა აღარ იცდება', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  await s.o.Sync.pull();
  await s.o.Devices.revoke(g.Devices.view.me);
  await s.o.Sync.push();
  const n = await s.member('g@x.ge');
  await s.o.Sync.pull();
  assert.equal((await s.raw()).secure.lock, undefined);
  assert.deepEqual(names(n), ['ნინო ბერიძე']);
});

test('წევრი ძველი მეთოდიდან გადმოდის: გამოუგზავნელი ცვლილება დადასტურებას ელოდება და არ იკარგება', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  await s.o.Secure.turnOff();
  const g = await s.join('g@x.ge');
  await g.Sync.pull();
  assert.deepEqual(names(g), ['ნინო ბერიძე']);
  await add(g, 'ჩემი');
  await add(s.o, 'მფლობელის');
  assert.equal((await s.o.Secure.turnOn()).status, 'pushed');
  assert.equal((await g.Sync.push()).status, 'locked');
  assert.deepEqual(names(g), ['ნინო ბერიძე', 'ჩემი']);
  assert.equal(await s.leaked('ჩემი'), false);
  await s.approve(g);
  await sync(g);
  await sync(s.o);
  assert.deepEqual(names(s.o), ['მფლობელის', 'ნინო ბერიძე', 'ჩემი']);
});

test('ერთდროულ ატვირთვაზე Drive ერთის შიგთავსს და მეორის ნიშანს ტოვებს: არცერთი ცვლილება არ იკარგება', async () => {
  for (const [content, mark] of [['a', 'b'], ['b', 'a']]) {
    const s = await secured([['a@x.ge', 'editor'], ['b@x.ge', 'editor']]);
    const w = { a: await s.member('a@x.ge'), b: await s.member('b@x.ge') };
    await sync(w.a);
    // ორივე ერთ ასლზე აშენებს: b-ს ჩაწერა ზუსტად a-ს ატვირთვისას ხდება
    const write = w.b.Drive.db.write;
    const put = {};
    let first = true;
    w.a.Drive.db.write = ((orig) => async (o, p) => ((put.a = { o, p }), orig(o, p)))(w.a.Drive.db.write);
    w.b.Drive.db.write = async (o, p) => {
      if (first) {
        first = false;
        await w.a.Sync.push();
        put.b = { o, p };
      }
      return write(o, p);
    };
    await add(w.a, 'ანა');
    await add(w.b, 'ბექა');
    await w.b.Sync.push();
    await s.o.Drive.db.write(put[content].o, { rev: String(put[mark].o.rev), wid: put[mark].o.wid, sec: '1' });
    // შეკეთების მთვლელი ამაზე არ უნდა დაიხარჯოს: ეს თავდასხმა არ არის
    for (let i = 0; i < 3; i++) for (const x of [w.a, w.b, s.o]) await sync(x);
    for (const x of [w.a, w.b, s.o]) assert.deepEqual(names(x), ['ანა', 'ბექა', 'ნინო ბერიძე'], `შიგთავსი ${content}, ნიშანი ${mark}`);
  }
});

test('ზედიზედ ორი გამოქვეყნება გადაიფარა: არცერთი არ იკარგება, ძველ მეთოდშიც', async () => {
  // ნამდვილ Google-ზე ნანახი: Drive სხვის ჩაწერას დაგვიანებით აჩვენებს და მეორე გამოქვეყნებაც ძველზე შენდება
  for (const secure of [false, true]) {
    const s = await secured([['g@x.ge', 'editor']]);
    if (!secure) await s.o.Secure.turnOff();
    const g = secure ? await s.member('g@x.ge') : await s.join('g@x.ge');
    await sync(g);
    await sync(s.o);
    await add(g, 'გიორგი');
    let raced = false;
    const race = (obj, name) => {
      const orig = obj[name];
      obj[name] = async (...x) => {
        if (!raced) {
          raced = true;
          await add(s.o, 'პირველი');
          await s.o.Sync.push();
          await add(s.o, 'მეორე');
          await s.o.Sync.push();
        }
        return orig(...x);
      };
    };
    if (secure) race(g.Drive.db, 'write');
    else {
      const f = g.fetch;
      g.fetch = async (u, i) => {
        if (!raced && i && i.method === 'PATCH' && String(u).includes('/upload/')) {
          raced = true;
          await add(s.o, 'პირველი');
          await s.o.Sync.push();
          await add(s.o, 'მეორე');
          await s.o.Sync.push();
        }
        return f(u, i);
      };
    }
    await g.Sync.push();
    assert.equal(raced, true);
    for (let i = 0; i < 3; i++) for (const w of [s.o, g]) await sync(w);
    for (const w of [s.o, g]) assert.deepEqual(names(w), ['გიორგი', 'მეორე', 'ნინო ბერიძე', 'პირველი'], secure ? 'დაშიფრული' : 'ჩვეულებრივი');
  }
});

test('ჩვეულებრივ კრებაში ჩაგდებული ყალბი „დაშიფრული“ ფაილი მოწყობილობებს სამუდამოდ არ კეტავს', async () => {
  const W = world();
  const o = await W.device('owner@x.ge');
  const folder = await create(o, 'ვაკე');
  await add(o, 'ნინო');
  await o.Sync.push();
  await invite(o, 'g@x.ge', 'editor');
  const g = await W.device('g@x.ge');
  await g.join(folder.id);
  await g.Sync.pull();
  const good = JSON.parse(await W.file('db.json').content.text());
  // ბოროტი რედაქტორი (ან გატეხილი ანგარიში) db.json-ში ყალბ გარსს დებს
  const evil = await o.Ubnebi.keys.device();
  const fake = { schemaVersion: 3, rev: 99, wid: 'x', secure: { stamp: { wid: 'x', rev: 99, by: evil.id, at: 'x', h: 'x', sig: 'x' }, devices: { root: evil.sign, list: {} }, by: evil.id, until: '2099-01-01' } };
  await o.Drive.db.write(fake, { rev: '99', wid: 'x', sec: '1' });
  await g.Sync.pull().catch(() => {});
  assert.deepEqual(names(g), ['ნინო']);
  // მფლობელი ნამდვილ ფაილს აბრუნებს
  await o.Drive.db.write(good, { rev: String(good.rev), wid: null, sec: null });
  await add(o, 'ახალი');
  await o.Sync.pull().catch(() => {});
  await o.Sync.push();
  const r = await g.Sync.pull();
  assert.equal(g.Secure.on, false);
  assert.deepEqual([r.status, names(g)], ['updated', ['ახალი', 'ნინო']]);
});

test('ძველი, გადაფარული ტოტის ნამდვილი ასლის უკან ჩადება მონაცემს უკან არ აბრუნებს', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  await sync(s.o);
  const before = await s.raw();
  const beforeProps = { ...s.file().appProperties };
  await add(g, 'ტოტი');
  await g.Sync.push();
  const branch = await s.raw(); // ნამდვილი ხელმოწერით; მფლობელი მას ვერ ნახავს
  const props = { ...s.file().appProperties };
  // მფლობელის ჩაწერამ ის გადაფარა (Drive-მა g-ს ასლი დაგვიანებით აჩვენა)
  await s.o.Drive.db.write(before, { rev: beforeProps.rev, wid: beforeProps.wid, sec: '1' });
  for (let i = 0; i < 8; i++) {
    await add(s.o, `ახალი${i}`);
    await s.o.Sync.push();
  }
  for (let i = 0; i < 2; i++) for (const w of [g, s.o]) await sync(w);
  const want = names(s.o);
  assert.ok(want.includes('ტოტი') && want.includes('ახალი7'));
  await s.o.Drive.db.write(branch, { rev: props.rev, wid: props.wid, sec: '1' });
  for (const w of [g, s.o]) {
    w.Sync.configure(w.Drive.remote);
    await sync(w);
    assert.deepEqual(names(w), want);
  }
  assert.equal((await s.raw()).wid, s.o.LocalStore.data.wid, 'ნამდვილი ასლი დაბრუნდა');
});

test('ძალიან ძველი ნამდვილი ასლის უკან ჩადება: მოწყობილობები მას არ იღებენ', async () => {
  const s = await secured([['g@x.ge', 'editor']]);
  const g = await s.member('g@x.ge');
  await add(s.o, 'ძველი');
  await s.o.Sync.push();
  const old = await s.raw();
  const props = { ...s.file().appProperties };
  assert.ok(old.secure.lock, 'ძველ ასლში g-ს გასაღები დევს');
  await sync(g);
  // ისე ბევრი გამოქვეყნება, რომ ძველი ნიშანი ნიშნების სიიდან ამოვარდეს
  for (let i = 0; i < s.o.Ubnebi.domain.WID_MAX + 2; i++) {
    await s.o.api('PUT', '/api/settings', { congregationName: `ვაკე ${i}` });
    await s.o.Sync.push();
  }
  await add(s.o, 'ახალი');
  await s.o.Sync.push();
  await sync(g);
  assert.ok(!g.LocalStore.data.wids.includes(old.wid));
  await s.o.Drive.db.write(old, { rev: props.rev, wid: props.wid, sec: '1' });
  g.Sync.configure(g.Drive.remote);
  await sync(g);
  assert.deepEqual(names(g), ['ახალი', 'ნინო ბერიძე', 'ძველი']);
  assert.equal(g.LocalStore.data.settings.congregationName, `ვაკე ${s.o.Ubnebi.domain.WID_MAX + 1}`);
  assert.equal((await s.raw()).wid, g.LocalStore.data.wid, 'ნამდვილი ასლი დაბრუნდა');
});

test('გადაფარვის მერე შერწყმა იმ ასლიდან ითვლება, რომელიც მეორე მხარემ ნამდვილად ნახა: ახალი ველი ძველით არ იცვლება', async () => {
  // ნამდვილ Google-ზე ნანახი: მფლობელი სახელს ცვლის, მეორე იმავე უბნის შენიშვნას. მეორემ მფლობელის წინა გამოქვეყნება ნახა
  for (const secure of [false, true]) {
    const s = await secured([['g@x.ge', 'editor']]);
    if (!secure) await s.o.Secure.turnOff();
    const g = secure ? await s.member('g@x.ge') : await s.join('g@x.ge');
    const t = await s.o.api('POST', '/api/territories', form({ number: '1', name: 'N0' }));
    await s.o.Sync.push();
    await sync(g);
    const name = (w) => w.LocalStore.data.territories[0];
    await s.o.api('PUT', `/api/territories/${t.id}`, form({ number: '1', name: 'N1' }));
    await s.o.Sync.push();
    await sync(g); // g-მ N1 ნახა
    await s.o.api('PUT', `/api/territories/${t.id}`, form({ number: '1', name: 'N2' }));
    await new Promise((r) => setTimeout(r, 5));
    await g.api('PUT', `/api/territories/${t.id}`, form({ number: '1', notes: 'შენიშვნა' }));
    // g-ს ატვირთვა მფლობელის მეორე გამოქვეყნებას ფარავს
    let raced = false;
    const push2 = async () => {
      if (raced) return;
      raced = true;
      await s.o.Sync.push();
    };
    if (secure) {
      const w = g.Drive.db.write;
      g.Drive.db.write = async (...x) => (await push2(), w(...x));
    } else {
      const f = g.fetch;
      g.fetch = async (u, i) => {
        if (i && i.method === 'PATCH' && String(u).includes('/upload/')) await push2();
        return f(u, i);
      };
    }
    await g.Sync.push();
    assert.equal(raced, true);
    for (let i = 0; i < 3; i++) for (const w of [s.o, g]) await sync(w);
    for (const w of [s.o, g]) assert.deepEqual([name(w).name, name(w).notes], ['N2', 'შენიშვნა'], secure ? 'დაშიფრული' : 'ჩვეულებრივი');
  }
});
