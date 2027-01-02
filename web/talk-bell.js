// SPDX-License-Identifier: GPL-3.0-or-later
/* 有人回复你：顶栏的铃铛亮一个小点。点开才看得到内容，不弹窗、不出声。
   只在登录以后、窗口在前台时问，10 分钟一次；数字没变就拉长到 30 分钟。服务器还没有提醒（旧版）或没登录时，铃铛不出现。 */
import {talkWords, fill, ago, icon} from './talk-words.js';

const MINUTE = 60 * 1000, FIRST = 20 * 1000, SOON = 10 * MINUTE, LATER = 30 * MINUTE;
export function mountBell(before, { api, locale, esc, toast, openPost, avatarHTML = () => '' }) {
  const w = talkWords(locale), stop = new AbortController(), { signal } = stop;
  const bell = document.createElement('div'); bell.className = 'tlk-bell'; bell.hidden = true;
  bell.innerHTML = `<button type="button" aria-label="${w.bell}" aria-haspopup="dialog" aria-expanded="false">${icon('bell', 16)}<i hidden></i></button><div class="tlk-bellpop" popover role="dialog" aria-label="${w.bell}"></div>`;
  before.after(bell); bell.onmousedown = bell.ondblclick = event => event.stopPropagation();
  const button = bell.querySelector('button'), dot = bell.querySelector('i'), pop = bell.querySelector('.tlk-bellpop');
  let unread = -1, due = Date.now() + FIRST, timer = 0, asking = false;
  const show = n => { unread = n; dot.hidden = !n; button.setAttribute('aria-label', n ? `${w.bell} ${n}` : w.bell); };
  async function ask() {
    if (asking) return; asking = true;
    try {
      const answer = await api('forum_notices', { count: true }).catch(() => null);
      if (signal.aborted) return;
      /* 没登录只查了本机，一分钟后再看一眼；旧服务器和别的错都等 30 分钟 */
      if (answer?.state === 'login' || answer?.state === 'not-configured') { bell.hidden = true; due = Date.now() + MINUTE; return; }
      if (answer?.state !== 'ok') { if (answer?.state === 'none') bell.hidden = true; due = Date.now() + LATER; return; }
      const same = answer.unread === unread; bell.hidden = false; show(answer.unread); due = Date.now() + (same ? LATER : SOON);
    } finally { asking = false; }
  }
  const tick = () => { if (!document.hidden && document.hasFocus() && Date.now() >= due) void ask(); };
  timer = setInterval(tick, 5000); addEventListener('focus', tick, { signal });
  const place = () => { const r = button.getBoundingClientRect(); pop.style.top = r.bottom + 8 + 'px'; pop.style.left = Math.max(8, Math.min(r.right - pop.offsetWidth + 24, innerWidth - pop.offsetWidth - 8)) + 'px'; };
  async function open() {
    pop.innerHTML = '<span class="spinner"></span>'; pop.showPopover(); button.setAttribute('aria-expanded', 'true'); place();
    const answer = await api('forum_notices').catch(() => null); if (signal.aborted || !pop.matches(':popover-open')) return;
    if (answer?.state !== 'ok') { pop.innerHTML = `<p class="tlk-none">${w.offline}</p>`; return; }
    show(answer.unread);
    pop.innerHTML = `<header><h3>${w.bell}</h3>${answer.unread ? `<button type="button" data-all>${w.allRead}</button>` : ''}</header>${answer.notices.length ? `<ul>${answer.notices.map(one => `<li><button type="button" data-id="${esc(one.id)}" data-post="${esc(one.post.id)}" class="${one.read ? '' : 'is-new'}"><span class="tlk-av is-s">${avatarHTML(one.author, answer.avatars, esc)}</span><span class="tlk-says"><b>${esc(fill(w.kinds[one.kind], { name: one.author.name }))}</b><span>${esc(one.spoiler ? w.foldSpoiler : one.excerpt)}</span></span><time>${esc(ago(one.created, locale))}</time></button></li>`).join('')}</ul>` : `<p class="tlk-none">${w.quiet}</p>`}`;
    place();
    const read = async ids => { try { await api('forum_notices_read', ids ? { ids } : {}); show(ids ? Math.max(0, unread - ids.length) : 0); } catch { toast(w.offline); } };
    pop.querySelector('[data-all]')?.addEventListener('click', async event => { event.currentTarget.hidden = true; await read(); pop.querySelectorAll('.is-new').forEach(row => row.classList.remove('is-new')); });
    pop.querySelectorAll('[data-id]').forEach(row => { row.onclick = () => { if (row.classList.contains('is-new')) void read([row.dataset.id]); pop.hidePopover(); openPost(row.dataset.post); }; });
  }
  let wasOpen = false;
  button.addEventListener('pointerdown', () => { wasOpen = pop.matches(':popover-open'); });
  button.onclick = () => { if (wasOpen) { wasOpen = false; if (pop.matches(':popover-open')) pop.hidePopover(); return; } void open(); };
  pop.addEventListener('toggle', event => button.setAttribute('aria-expanded', String(event.newState === 'open')));
  addEventListener('resize', () => { if (pop.matches(':popover-open')) place(); }, { signal });
  return { ask, stop() { clearInterval(timer); stop.abort(); bell.remove(); } };
}
