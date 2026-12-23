'use strict';
/* უბნების მენეჯერი — როლები და უფლებები ინტერფეისში. */

/* ---------------- rendering ---------------- */
const isViewer = () => !SERVER_MODE && LocalStore.meta.role === 'viewer';

/* ---------------- როლები: რას შეუძლია ამ მომხმარებელს ---------------- */
const can = (cap) => SERVER_MODE || !window.LocalStore || LocalStore.can(cap);
const ACTION_CAP = {
  'terr-add': 'territories',
  'terr-edit': 'territories',
  'terr-delete': 'territories',
  'terr-geom': 'territories',
  'note-add': 'map',
  'note-edit': 'map',
  'note-move': 'map',
  'note-delete': 'map',
  'note-resolve': 'map',
  'cong-add': 'map',
  'cong-rename': 'map',
  'cong-geom': 'map',
  'cong-delete': 'map',
  'cong-import': 'map',
  'cong-manage': 'map',
  assign: 'assign',
  return: 'assign',
  'quick-assign': 'assign',
  'quick-return': 'assign',
  reminded: 'assign',
  'paper-mark': 'assign',
  'asg-edit': 'history',
  'asg-delete': 'history',
  'member-add': 'members',
  'member-import': 'members',
  'member-sheet': 'members',
  'paper-import': 'history',
  'qr-scan': 'territories',
  'member-edit': 'members',
  'member-delete': 'members',
  'member-more': 'members',
  'member-mark': 'members',
  'member-marking': 'members',
  'member-picking': 'members',
  'member-pick-all': 'members',
  'member-bulk': 'members',
  'member-bulk-undo': 'members',
  'group-overseers': 'groups',
  'group-add': 'groups',
  'group-sheet': 'members',
  'group-edit': 'groups',
  'group-delete': 'groups',
  'stand-fill': 'stand',
  'stand-clear-empty': 'stand',
  'stand-slot-add': 'stand',
  'stand-auto': 'stand',
  'stand-clear-assigned': 'stand',
  'stand-clear-all': 'stand',
  'stand-refill': 'stand',
  'stand-open': 'stand',
  'stand-pattern-add': 'stand',
  'stand-pattern-edit': 'stand',
  'stand-pattern-del': 'stand',
};
/** რუკის ზედა ზოლის ხაზვის ღილაკები — უბნების შემქმნელის საქმე. */
const MAP_TOOL_CAP = {
  mapDraw: 'territories',
  mapEdit: 'territories',
  mapDel: 'territories',
  mapNoteInfo: 'map',
  mapNoteIssue: 'map',
  mapCongEdit: 'map',
};
/** როლით აკრძალული ღილაკები იმალება (ერთი გენერირებული სტილით). */
function applyCapStyle() {
  if (SERVER_MODE) return;
  const denied = Object.entries(ACTION_CAP)
    .filter(([, c]) => !can(c))
    .map(([a]) => `[data-action="${a}"]`);
  for (const [id, c] of Object.entries(MAP_TOOL_CAP)) if (!can(c)) denied.push(`#${id}`);
  if (!can('cards')) denied.push('a[href^="card.html"]');
  let el = document.getElementById('capStyle');
  if (!el) {
    el = document.createElement('style');
    el.id = 'capStyle';
    document.head.appendChild(el);
  }
  el.textContent = denied.length ? `${denied.join(',')}{display:none!important}` : '';
}
