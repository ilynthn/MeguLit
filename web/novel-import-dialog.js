// SPDX-License-Identifier: GPL-3.0-or-later
/* 「发现」书页的「导入书架」确认弹窗。外框用网盘 / NAS 连接弹窗那一套（remote-connections.css 的 .remote-connections-dialog），
   按钮是圆角毛玻璃（novel.css 的 .nv-glass-cta）。弹窗只管显示和按钮，导入的步骤由书页（web/novel-discover.js）驱动。 */

export function importDialog({ esc, kicker, title, author }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'remote-connections-dialog nv-import-dialog';
  dialog.setAttribute('aria-labelledby', 'nv-import-title');
  dialog.innerHTML = `<header class="rc-head"><span class="rc-kicker" data-import-kicker>${esc(kicker)}</span>
      <h2 id="nv-import-title">${esc(title)}</h2>${author ? `<p class="nv-import-author">${esc(author)}</p>` : ''}</header>
    <div class="rc-body nv-import-body" data-import-body aria-live="polite"></div>
    <div class="rc-actions dialog-actions nv-import-actions" data-import-actions></div>`;
  const body = dialog.querySelector('[data-import-body]');
  const actions = dialog.querySelector('[data-import-actions]');
  let open = true;
  let settle;
  const closed = new Promise(resolve => { settle = resolve; });
  /* 关掉就当场移出页面：close 事件是排队派发的，等它的话下一个弹窗可能已经开了，旧弹窗还留在页面里。Esc 关的走事件 */
  const finish = () => {
    if (!open) return;
    open = false;
    if (dialog.open) dialog.close();
    dialog.remove();
    settle();
  };
  dialog.addEventListener('close', finish, { once: true });
  document.body.append(dialog);
  dialog.showModal();

  return {
    element: dialog,
    closed,
    get open() { return open; },
    kicker(text) { dialog.querySelector('[data-import-kicker]').textContent = text; },
    /* html 由调用方拼好（已转义） */
    body(html) { body.innerHTML = html; return body; },
    busy(text) {
      body.innerHTML = `<p class="nv-import-busy" role="status"><span class="nv-import-spinner" aria-hidden="true"></span>${esc(text)}</p>`;
      for (const button of actions.querySelectorAll('button:not([data-import-dismiss])')) button.disabled = true;
    },
    /* [{ id, label, primary, dismiss, run }]：dismiss 的按钮关弹窗；run 的按钮由 run 自己决定关不关 */
    actions(list) {
      actions.replaceChildren(...list.map(item => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = item.primary ? 'nv-glass-cta' : 'nv-glass-cta nv-glass-quiet';
        button.textContent = item.label;
        if (item.dismiss) button.dataset.importDismiss = '';
        if (item.id) button.dataset.importAction = item.id;
        button.onclick = async () => {
          if (item.dismiss) { finish(); return; }
          await item.run?.();
        };
        return button;
      }));
      actions.querySelector('.nv-glass-cta:not(.nv-glass-quiet)')?.focus({ preventScroll: true });
    },
    close: finish,
  };
}
