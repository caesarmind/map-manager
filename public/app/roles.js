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
  'asg-edit': 'history',
  'asg-delete': 'history',
  'member-add': 'members',
  'member-import': 'members',
  'member-edit': 'members',
  'member-delete': 'members',
};
/** როლით აკრძალული ღილაკები იმალება (ერთი გენერირებული სტილით). */
function applyCapStyle() {
  if (SERVER_MODE) return;
  const denied = Object.entries(ACTION_CAP)
    .filter(([, c]) => !can(c))
    .map(([a]) => `[data-action="${a}"]`);
  if (!can('cards')) denied.push('a[href^="card.html"]');
  let el = document.getElementById('capStyle');
  if (!el) {
    el = document.createElement('style');
    el.id = 'capStyle';
    document.head.appendChild(el);
  }
  el.textContent = denied.length ? `${denied.join(',')}{display:none!important}` : '';
}
