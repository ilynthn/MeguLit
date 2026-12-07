// SPDX-License-Identifier: GPL-3.0-or-later
/* 阅读器里的分段切换共用这一个组件：阅读模式、文字方向、翻页方向、语言（日 / 中 / 日中 / 中日）、优先 / 并列、本书译文、目录页签。
   2026-12-08 店主：切换时「直接卡过去」。选中的底块是组里单独一块滑块（.nwb-seg-thumb），换选项时平移、伸缩到新按钮上
   （transform + width，约 200ms，CSS 过渡本身可打断：中途再点就从当前位置转向）；字色同步过渡。
   切换只改 aria-pressed 再挪滑块，不重画整组按钮，焦点和抽屉的滚动位置都不丢。样式在 novel-web-book.css 的 .nwb-seg。 */

/* items: [{ value, label, icon?, title?, disabled?, attrs? }]；attrs 是组上的属性（如 data-nwb-set="view"），item.attrs 是那个按钮自己的 */
export function segHtml({ attrs = '', cls = '', items, value, label = '', esc }) {
  const buttons = items.map(item => `<button type="button" data-value="${esc(item.value)}" aria-pressed="${item.value === value}"${item.attrs ? ' ' + item.attrs : ''}${item.title ? ` title="${esc(item.title)}"` : ''}${item.disabled ? ' disabled' : ''}>${item.icon || ''}<span>${esc(item.label)}</span></button>`).join('');
  return `<div class="nwb-seg${cls ? ' ' + cls : ''}" role="group"${label ? ` aria-label="${esc(label)}"` : ''} ${attrs}>${buttons}<i class="nwb-seg-thumb" aria-hidden="true"></i></div>`;
}

/* 把滑块摆到选中的按钮上；instant 时不走过渡（刚画出来、窗口变了） */
export function placeSeg(seg, instant = false) {
  const thumb = seg.querySelector(':scope > .nwb-seg-thumb');
  if (!thumb) return;
  const on = seg.querySelector(':scope > button[aria-pressed="true"]');
  if (!on || !on.offsetWidth) { thumb.style.opacity = '0'; return; }
  if (instant) thumb.dataset.still = '';
  thumb.style.opacity = '1';
  thumb.style.width = on.offsetWidth + 'px';
  thumb.style.height = on.offsetHeight + 'px';
  thumb.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
  if (instant) { void thumb.offsetWidth; delete thumb.dataset.still; }
}

export function placeSegs(root, instant = false) {
  for (const seg of root.querySelectorAll('.nwb-seg')) placeSeg(seg, instant);
}

/* 选中 value：只改按状态，滑块滑过去 */
export function pressSeg(seg, value) {
  for (const button of seg.querySelectorAll(':scope > button')) button.setAttribute('aria-pressed', String(button.dataset.value === value));
  placeSeg(seg);
}
