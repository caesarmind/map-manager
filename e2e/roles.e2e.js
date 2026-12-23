'use strict';

/* =========================================================
   როლის წაშლა, რომელიც ვიღაცას აქვს: მფლობელი ირჩევს, რა მიენიჭოს. თავისით სრული რედაქტორი არავინ ხდება;
   „როლის გარეშე“ დარჩენილი წევრების სიაში გაფრთხილებით ჩანს.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let owner;
before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
  }
});
after(async () => {
  if (env) await env.stop();
});

const A = 'a@e2e.test';
const B = 'b@e2e.test';
const settled = `!Sync.state.busy && !LocalStore.meta.dirty`;

async function invite(name, email) {
  await owner.eval(`(closeModal(false), openSettingsAt('access'), true)`);
  await owner.waitFor(`document.querySelector('#drvInvite') && !Sync.state.busy`, { message: 'მოწვევის ფორმა' });
  await owner.eval(`(() => {
    const f = document.querySelector('#drvInvite');
    f.name.value = ${JSON.stringify(name)};
    f.email.value = ${JSON.stringify(email)};
    f.role.value = 'writer:dispatcher';
    f.querySelector('button[type=submit]').click();
    return true;
  })()`);
  await owner.waitFor(`document.querySelector('#inviteDoneLink')`, { message: `${email}: მოწვევა გაიგზავნა` });
}

/** საკუთარი როლი id-ით, მინიჭებული ამ მისამართებზე; გამოქვეყნებული. */
async function giveRole(id, name, emails) {
  await owner.eval(`(async () => {
    closeModal(false);
    const s = state.settings;
    const roleOf = { ...s.roleOf };
    for (const e of ${JSON.stringify(emails)}) roleOf[e] = ${JSON.stringify(id)};
    await api('PUT', '/api/settings', { roles: [...(s.roles || []), { id: ${JSON.stringify(id)}, name: ${JSON.stringify(name)}, caps: ['map'] }], roleOf });
    await refresh();
    await runSync('push');
    return true;
  })()`);
  await owner.waitFor(settled, { message: `როლი ${id} გამოქვეყნდა` });
}

async function pressDelete(id) {
  await owner.eval(`(openSettingsAt('roles'), true)`);
  await owner.waitFor(`document.querySelector('[data-role-del="${id}"]')`, { message: 'როლების რედაქტორი' });
  await owner.clickEl(`[data-role-del="${id}"]`);
}

const roleOf = (email) => owner.eval(`Ubnebi.domain.roleIdOf(state.settings, ${JSON.stringify(email)})`);
const caps = (email) => owner.eval(`[...Ubnebi.domain.capsOf(state.settings, ${JSON.stringify(email)})]`);

describe('როლის წაშლა, რომელიც ვიღაცას აქვს', { concurrency: false }, () => {
  it('კრება იქმნება და ორი ადამიანი ერთ როლს იღებს', async (t) => {
    if (skip) return t.skip(skip);
    owner = await env.person('owner@e2e.test');
    await owner.eval(`(async () => {
      await api('POST', '/api/members', { name: 'ნინო ბერიძე' });
      await refresh();
      openSettingsAt('drive');
      return true;
    })()`);
    await owner.waitFor(`document.querySelector('#drvLogin')`);
    await owner.clickEl('#drvLogin');
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'როლების კრება');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !LocalStore.meta.dirty && !Sync.state.busy && LocalStore.data.settings.standFileId`, { message: 'კრება შეიქმნა' });
    await invite('ანა', A);
    await invite('ბექა', B);
    await giveRole('r1', 'შენიშვნები', [A, B]);
    assert.deepEqual(await caps(A), ['map']);
  });

  it('წაშლა კითხულობს, რა მიენიჭოთ; გაუქმება არაფერს ცვლის', async (t) => {
    if (skip) return t.skip(skip);
    await pressDelete('r1');
    await owner.waitFor(`document.querySelector('#roleReplaceForm')`, { message: 'შეკითხვა' });
    const text = await owner.eval(`document.querySelector('#roleReplaceForm').textContent`);
    assert.ok(text.includes('ანა') && text.includes('ბექა') && text.includes('შენიშვნები'), 'ჩანს, ვის აქვს ეს როლი');
    assert.equal(await owner.eval(`document.querySelector('#roleReplaceForm').next.value`), '', 'არაფერია წინასწარ არჩეული');
    await owner.clickEl('#rrNo');
    await owner.waitFor(`!document.querySelector('#roleReplaceForm')`);
    assert.equal(await roleOf(A), 'r1');
  });

  it('„როლის გარეშე“: ვერაფერს ცვლის და წევრების სიაში გაფრთხილებით ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    await pressDelete('r1');
    await owner.waitFor(`document.querySelector('#roleReplaceForm')`);
    await owner.eval(`(document.querySelector('#roleReplaceForm').next.value = 'none', true)`);
    await owner.clickEl('#roleReplaceForm button[type=submit]');
    await owner.waitFor(`!state.settings.roles.some((r) => r.id === 'r1') && ${settled}`, { message: 'როლი წაიშალა და გამოქვეყნდა' });
    assert.deepEqual(await caps(A), [], 'სრული რედაქტორი არ გამხდარა');
    assert.deepEqual(await caps(B), []);
    await owner.eval(`(closeModal(false), openSettingsAt('access'), true)`);
    await owner.waitFor(`document.querySelectorAll('#drvMembers .role-warn').length >= 2`, { message: 'გაფრთხილება ორივესთან' });
    // სიიდანვე ენიჭება ახალი როლი
    await owner.eval(`(() => {
      const s = document.querySelector('#drvMembers select[data-email=${JSON.stringify(A)}]');
      s.value = 'writer:dispatcher';
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await owner.waitFor(`Ubnebi.domain.roleIdOf(state.settings, ${JSON.stringify(A)}) === 'dispatcher' && ${settled}`, { message: 'როლი მიენიჭა' });
    assert.deepEqual(await caps(A), ['assign']);
  });

  it('არჩეული როლი წაშლასთან ერთად ენიჭება', async (t) => {
    if (skip) return t.skip(skip);
    await giveRole('r2', 'ბარათები', [A]);
    await pressDelete('r2');
    await owner.waitFor(`document.querySelector('#roleReplaceForm')`);
    await owner.eval(`(document.querySelector('#roleReplaceForm').next.value = 'editor', true)`);
    await owner.clickEl('#roleReplaceForm button[type=submit]');
    await owner.waitFor(`!state.settings.roles.some((r) => r.id === 'r2') && ${settled}`, { message: 'როლი წაიშალა' });
    assert.equal(await roleOf(A), 'editor');
    const onDrive = await env.readJson(env.byName('db.json')[0]);
    assert.equal(onDrive.settings.roleOf[A], 'editor', 'Drive-ზეც');
    assert.ok(!onDrive.settings.roles.some((r) => r.id === 'r2'));
  });

  it('როლი, რომელიც არავის აქვს, ჩვეულებრივი დადასტურებით იშლება', async (t) => {
    if (skip) return t.skip(skip);
    await giveRole('r3', 'ცარიელი', []);
    await pressDelete('r3');
    await owner.waitFor(`document.querySelector('#modal-root .overlay') && !document.querySelector('#roleReplaceForm')`, { message: 'დადასტურება' });
    const text = await owner.eval(`document.querySelector('#modal-root .overlay').textContent`);
    assert.ok(!text.includes('რედაქტორი'), 'ძველი ტექსტი „რედაქტორი გახდება“ აღარ წერია');
  });
});
