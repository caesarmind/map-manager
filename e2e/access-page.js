'use strict';
/* „წევრები და წვდომა“ გვერდის საერთო ნაბიჯები e2e ტესტებისთვის. */

/** „წევრები და წვდომა“: მოწვევის ფორმა (key — ბოქსი; '' — პასუხისმგებლობები ფორმაში ინიშნება). */
async function openInvite(page, key = '') {
  await page.eval(`(closeModal(false), openSettingsAt('access'), true)`);
  await page.waitFor(`accessData && accessData.sep && document.querySelector('#drvMembers .acc-boxes') && !Sync.state.busy`, { message: 'წევრების სია' });
  await page.eval(`(accessGo({ p: 'add', r: ${JSON.stringify(key)} }), true)`);
  await page.waitFor(`document.querySelector('#drvInvite')`, { message: 'მოწვევის ფორმა' });
}
/** ადამიანის გვერდი ელფოსტით. */
async function openPerson(page, email) {
  await page.eval(`(closeModal(false), openSettingsAt('access'), true)`);
  const find = `accessPeople().find((p) => p.email === ${JSON.stringify(email)})`;
  await page.waitFor(`accessData && accessData.sep && ${find} && !Sync.state.busy`, { message: `${email}: სიაში ჩანს` });
  await page.eval(`(accessGo({ p: 'person', id: ${find}.id }), true)`);
  await page.waitFor(`document.querySelector('#drvMembers .acc-title')`);
}
/** როლი ადამიანის გვერდიდან: mode — 'editor' | 'reader' | საკუთარი როლი; „უბნების გამცემი“ ახალ არჩევანში აღარ არის და პირდაპირ ენიჭება. */
async function changeRole(page, email, mode) {
  await openPerson(page, email);
  await page.eval(`(() => {
    const x = document.querySelector('#accPerson input[name=mode][value="${mode}"]');
    if (!x) return void accessBusy(null, () => accessChange(accessPerson(accessNav.id), { drive: 'writer', role: '${mode}' })), true;
    x.click();
    document.querySelector('#accPerson button[type=submit]').click();
    const yes = document.querySelector('#cfYes'); // „მხოლოდ ნახვა“ საქმეებს ხსნის და ჯერ კითხულობს
    if (yes) yes.click();
    return true;
  })()`);
}

module.exports = { openInvite, openPerson, changeRole };
