// SPDX-License-Identifier: GPL-3.0-or-later
/* 统一库的弹出菜单：左栏「添加」和条目的右键菜单共用一个。毛玻璃圆角面板，和网盘弹窗那一套一样的质感。
   items: [{ id, label, icon?, danger?, disabled?, checked?, hint? } | 'sep']；onPick(id) 在点选或回车时调用一次，然后菜单关掉。
   带 checked 的选项默认单选，multiple 为 true 时多选。focusId 是重画后继续操作的选项。
   at: { x, y }（右键处）或 anchor（按钮：菜单贴在按钮上方或下方，放不下就换边）。上下键移动、Home/End、Esc 关、点外面关；关掉以后焦点回到打开它的元素
   （returnTo，默认是打开它的按钮或打开时有焦点的元素；页面重画后重新打开时传新按钮）。
   host：菜单挂在哪，默认 body；在模态对话框里打开时传那个对话框，否则菜单落在对话框外面点不到。 */
let open = null;

/* scope：只关挂在这块界面里的菜单。作品库重画时传自己的根节点，顶栏的应用菜单（锚点在顶栏）不跟着被关掉，
   否则后台刷新一次作品库，用户刚打开的「MeguLit」菜单就在眼前消失 */
export function closeLibraryMenu(scope = null) {
  if (!open) return;
  if (scope && open.anchor && !scope.contains(open.anchor)) return;
  const { menu, controller, returnTo, trigger } = open;
  trigger?.setAttribute('aria-expanded', 'false');
  open = null;
  controller.abort();
  menu.remove();
  if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
}

export function openLibraryMenu({ items, onPick, anchor = null, at = null, drop = false, label = '', multiple = false, focusId, esc, icon = () => '', returnTo = null, host = document.body }) {
  const trigger = anchor?.hasAttribute('aria-expanded') ? anchor : null;
  if (trigger && open?.trigger === trigger) { closeLibraryMenu(); return; }
  closeLibraryMenu();
  trigger?.setAttribute('aria-expanded', 'true');
  const menu = document.createElement('div');
  menu.className = 'lm-menu';
  menu.setAttribute('role', 'menu');
  if (label) menu.setAttribute('aria-label', label);
  menu.innerHTML = items.map(item => item === 'sep' ? '<hr role="separator">'
    : `<button type="button" ${typeof item.checked === 'boolean' ? `role="${multiple ? 'menuitemcheckbox' : 'menuitemradio'}" aria-checked="${item.checked}"` : 'role="menuitem"'} class="lm-menu-item${item.danger ? ' is-danger' : ''}" data-menu="${esc(item.id)}"${item.disabled ? ' disabled' : ''}>${icon(item.icon)}<span>${esc(item.label)}</span>${item.hint ? `<small>${esc(item.hint)}</small>` : ''}</button>`).join('');
  host.append(menu);
  /* 弹窗有 backdrop-filter 又裁掉溢出：fixed 会按弹窗定位，菜单跑到框外看不见。放进浏览器的顶层就不受它管 */
  if (host !== document.body && menu.showPopover) { menu.popover = 'manual'; menu.style.margin = menu.style.border = '0'; menu.style.inset = 'auto'; menu.showPopover(); }
  const controller = new AbortController(), signal = controller.signal;
  open = { menu, controller, trigger, anchor, returnTo: returnTo || trigger || document.activeElement };
  if (drop === 'start') menu.style.minWidth = Math.max(192, anchor.offsetWidth) + 'px';
  if (focusId) menu.style.animation = 'none';

  /* 位置：右键在指针处，按钮在按钮上下（drop：小按钮的下拉，在按钮下方、右边对齐）；都夹在窗口里 */
  const box = { width: menu.offsetWidth, height: menu.offsetHeight }, pad = 8; /* offset 尺寸不受进场缩放影响 */
  let x, y;
  if (at) { x = at.x; y = at.y; }
  else {
    const r = anchor.getBoundingClientRect();
    if (drop) {
      x = drop === 'start' ? r.left : r.right - box.width; y = r.bottom + 4;
      if (y + box.height > innerHeight - pad) y = r.top - box.height - 4;
    } else {
      x = r.left; y = r.top - box.height - pad;
      if (y < pad) y = r.bottom + pad;
    }
  }
  x = Math.max(pad, Math.min(innerWidth - box.width - pad, x));
  y = Math.max(pad, Math.min(innerHeight - box.height - pad, y));
  menu.style.left = Math.round(x) + 'px';
  menu.style.top = Math.round(y) + 'px';

  const buttons = () => [...menu.querySelectorAll('.lm-menu-item:not([disabled])')];
  const first = buttons();
  (first.find(button => button.dataset.menu === focusId) || first[0])?.focus({ preventScroll: true });
  menu.addEventListener('click', event => {
    const button = event.target.closest('.lm-menu-item');
    if (!button || button.disabled) return;
    const id = button.dataset.menu;
    closeLibraryMenu();
    onPick(id);
  }, { signal });
  menu.addEventListener('keydown', event => {
    const list = buttons(), index = list.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeLibraryMenu(); return; }
    if (event.key === 'Tab') { event.preventDefault(); closeLibraryMenu(); return; }
    const next = event.key === 'ArrowDown' ? list[(index + 1) % list.length] : event.key === 'ArrowUp' ? list[(index - 1 + list.length) % list.length]
      : event.key === 'Home' ? list[0] : event.key === 'End' ? list.at(-1) : null;
    if (next) { event.preventDefault(); next.focus(); }
  }, { signal });
  /* 下一拍再听外面的按下，免得打开它的那一下就把它关了 */
  setTimeout(() => {
    if (open?.menu !== menu) return;
    document.addEventListener('pointerdown', event => { if (!menu.contains(event.target) && !trigger?.contains(event.target)) closeLibraryMenu(); }, { signal, capture: true });
    addEventListener('blur', closeLibraryMenu, { signal });
    addEventListener('resize', closeLibraryMenu, { signal });
    document.addEventListener('scroll', closeLibraryMenu, { signal, capture: true });
  });
  return menu;
}
