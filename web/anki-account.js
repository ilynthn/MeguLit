// SPDX-License-Identifier: GPL-3.0-or-later
/* 复习页侧边的一行：AnkiWeb 登没登录，登录或同步。数据来自 services/anki-account.cjs。
   登录 AnkiWeb、同步时选留哪一边，都在 Anki 自己的窗口里做，这里不收密码。Anki 里有几个用户时，在 设置 → Anki 里换（anki-settings-plain.js）。 */
import { WORDS, fill, messageOf, codeOf, buttonHTML, noteHTML, redraw } from './recommended-decks.js';

/* onChanged：同步过，牌组要重读 */
export function mountAccount(host, { api, esc, locale = 'zh', openAnki, onChanged }) {
  const w = WORDS[locale] || WORDS.zh, button = (...args) => buttonHTML(esc, ...args), note = (...args) => noteHTML(esc, ...args);
  let account = null, busy = false, said = '', windowOpen = false, asked = 0;
  const time = at => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(at);

  function lineHTML() {
    /* Anki 停在选用户的窗口：牌组也读不到，让用户去 Anki 里选 */
    if (!account.profile) return `<div class="ad-sync"><p>${esc(w.choose)}</p>${button('open', w.open)}</div>`;
    const choose = account.problem === 'choose', login = choose ? 'in' : account.login, out = !choose && (login === 'out' || (!login && account.syncedAt === 0));
    const state = out ? w.login.out : login === 'in' ? w.login.in : '', last = account.syncedAt ? fill(w.last, { t: time(account.syncedAt) }) : '';
    const action = windowOpen ? button('finished', w.finished) : choose ? button('sign-in', w.chooseIn) : out ? button('sign-in', w.signIn, { disabled: busy })
      : button('sync', busy || account.syncing ? w.syncing : w.sync, { disabled: busy || account.syncing });
    return `<div class="ad-sync"${last ? ` title="${esc(last)}"` : ''}><p><strong>${esc(w.web)}</strong>${state ? `<span>${esc(state)}</span>` : ''}</p>${action}</div>` +
      (windowOpen ? note(w.opened) : choose ? note(w.mustChoose, true) : account.problem === 'failed' ? note(w.failed, true) : said);
  }
  const draw = () => redraw(host, account?.connected && Array.isArray(account.profiles) ? lineHTML() : '');
  /* 读一次要抄整份收藏，慢：晚回来的旧回答不盖掉新的 */
  async function refresh() { const ticket = ++asked, next = await api('anki_account').catch(() => ({ connected: false })); if (ticket === asked) { account = next; draw(); } }
  async function sync() {
    if (busy) return;
    busy = true; said = ''; draw();
    let changed = false;
    try { said = (await api('anki_web_sync')).result === 'ok' ? note(w.synced) : ''; changed = true; } catch (error) { said = note(messageOf(codeOf(error), w), true); }
    busy = false;
    await refresh();
    if (changed) await onChanged();
  }
  const run = {
    sync,
    open: () => openAnki('overview'),
    async 'sign-in'() { windowOpen = true; draw(); await openAnki('sync'); },
    /* 用户在 Anki 里弄完了：MeguLit 拉起来的 Anki 收回后台，再同步一次看结果 */
    async finished() {
      windowOpen = false;
      if (account.ours) await api('anki_hide').catch(() => {});
      await sync();
    }
  };
  host.addEventListener('click', event => { const target = event.target.closest('button[data-do]'); if (target && !target.disabled) run[target.dataset.do]?.(); });
  return { refresh };
}
