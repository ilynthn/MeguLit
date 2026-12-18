/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 栏宽无极拖动，库左栏和详情页分支图共用这一套（学 Steam 库左栏：跟手、不吸附，松手记住）。
   handle 是 role=separator 的拖动条。width() 读现在的宽度，clamp(px) 夹到上下限（传 ±Infinity 得到最窄 / 最宽），
   show(px) 只改样式，save(px) 记住。scale 是指针每移 1px 宽度变多少：左边贴住时是 1，居中向两边长时是 2。
   拖动中每帧最多改一次宽度（requestAnimationFrame），不重画页面；方向键一次 step（Shift 加大），Home / End 到最窄最宽。 */
export function bindPaneResize(handle, { width, clamp, show, save, scale = 1, step = 8, bigStep = 32, signal } = {}) {
  if (!handle) return;
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    try { handle.setPointerCapture(event.pointerId); } catch {}
    const startX = event.clientX, start = width();
    let next = start, frame = 0;
    const move = e => {
      next = clamp(start + (e.clientX - startX) * scale);
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; show(next); });
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.classList.remove('is-dragging');
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      show(next);
      if (next !== start) save(next);
    };
    handle.classList.add('is-dragging');
    handle.addEventListener('pointermove', move, { signal });
    handle.addEventListener('pointerup', up, { once: true, signal });
    handle.addEventListener('pointercancel', up, { once: true, signal });
  }, { signal });
  handle.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const now = width(), delta = event.shiftKey ? bigStep : step;
    const next = event.key === 'Home' ? clamp(-Infinity) : event.key === 'End' ? clamp(Infinity) : clamp(now + (event.key === 'ArrowRight' ? delta : -delta));
    if (next === now) return;
    show(next);
    save(next);
  }, { signal });
}
