/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 栏宽无极拖动，库左栏和详情页分支图共用这一套（学 Steam 库左栏：跟手、不吸附，松手记住）。
   handle 是 role=separator 的拖动条。width() 读现在的宽度，clamp(px) 夹到上下限（传 ±Infinity 得到最窄 / 最宽），
   show(px) 只改样式，save(px) 记住，start() 在按下时、end() 在松手时调用（拖没拖动都调），调用方用它们在拖动中关掉宽度过渡。scale 是指针每移 1px 宽度变多少：左边贴住时是 1，居中向两边长时是 2。
   拖动中每帧最多改一次宽度（requestAnimationFrame），不重画页面；方向键一次 step（Shift 加大），Home / End 到最窄最宽。
   移动和松手听在 window 上：拖动中页面因为后台数据重画、换掉了拖动条，拖动也不会断。 */
export function bindPaneResize(handle, { width, clamp, show, save, start = () => {}, end = () => {}, scale = 1, step = 8, bigStep = 32, signal } = {}) {
  if (!handle) return;
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    try { handle.setPointerCapture(event.pointerId); } catch {}
    const startX = event.clientX, origin = width(), pointer = event.pointerId;
    let next = origin, frame = 0;
    const move = e => {
      if (e.pointerId !== pointer) return;
      next = clamp(origin + (e.clientX - startX) * scale);
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; show(next); });
    };
    const up = e => {
      if (e.pointerId !== pointer) return;
      removeEventListener('pointermove', move, true);
      removeEventListener('pointerup', up, true);
      removeEventListener('pointercancel', up, true);
      handle.classList.remove('is-dragging');
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      show(next);
      if (next !== origin) save(next);
      end();
    };
    handle.classList.add('is-dragging');
    start();
    addEventListener('pointermove', move, true);
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', up, true);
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
