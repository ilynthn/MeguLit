// SPDX-License-Identifier: GPL-3.0-or-later
/* The next step on a work's page (2026-12-16, owner: 「恢复日文」这类关键功能不要全藏在设置里，要在详情页上主动引导).
   One line in the head, under the launch row, only when this copy needs something done: what it is, in a plain sentence, and the
   button that does it (2026-12-17, owner: 说明性的提示删掉，只留必要的操作入口). A Japanese original needs nothing, so nothing is said;
   its 零延迟翻译 button is in the launch row already. The checks and the actions are the page's own (cn-version-guide.js,
   japanese-fetch.js, the 换成日文 dialog); this only says it and calls them. 「不再提示」 hides it for this work in this state,
   so a game that turns into a Chinese build later says so again. The entries in the launch menu and the gear stay. */

const WORDS = {
  zh: {
    chinese: ['这是汉化版，换回日文原版才能读原文', '换成日文'],
    missing: ['这一版可能缺日文文本', '找日文数据'],
    original: ['这一版没有日文剧本', '一键换成日文原版'],
    close: '不再提示'
  },
  en: {
    chinese: ['This is a Chinese build; switch back to the Japanese release to read the original', 'Switch to Japanese'],
    missing: ['This release may be missing its Japanese text', 'Find Japanese data'],
    original: ['This release has no Japanese script', 'Switch to the Japanese original'],
    close: 'Don’t show again'
  },
  ja: {
    chinese: ['中国語版です。原文を読むには日本語版に戻してください', '日本語版へ'],
    missing: ['この版には日本語テキストがないかもしれません', '日本語データを探す'],
    original: ['この版には日本語のシナリオがありません', '日本語版に切り替える'],
    close: '今後表示しない'
  }
};
export const detailGuideWords = locale => WORDS[locale] || WORDS.zh;

/* which step: cn is what cn_version_guide found (null while unknown), absent what jp_fetch_absence said */
export function guideState(cn, absent) {
  if (!cn) return '';
  if (cn.chinese) return 'chinese';
  if (absent === true) return 'original';
  if (cn.japaneseData?.status === 'missing') return 'missing';
  return 'japanese';
}

/* the state name in the key a closed line is saved under: 'original' was saved as 'raw' before it got its present name, and still is */
const STORED = { original:'raw' };
const key = (id, state) => `megulit.detailGuide.${id}.${STORED[state] || state}`;
const closed = (id, state) => { try { return localStorage.getItem(key(id, state)) === '1'; } catch { return false; } };

/* host: the line's place in the head. actions: { chinese, missing, original } → what the button runs. Returns set(cn, absent). */
export function mountDetailGuide({ host, id, locale, esc, actions }) {
  const w = detailGuideWords(locale);
  let shown = '';
  const hide = () => { host.hidden = true; host.replaceChildren(); shown = ''; };
  function set(cn, absent) {
    const state = guideState(cn, absent);
    if (!state || !w[state] || !actions[state] || closed(id, state)) { hide(); return; }
    if (state === shown) return;
    shown = state;
    const [line, act] = w[state];
    host.dataset.state = state;
    host.innerHTML = `<p class="dh-guide-text">${esc(line)}</p><div class="dh-guide-acts"><button type="button" class="dh-guide-go" data-guide-go>${esc(act)}</button><button type="button" class="dh-guide-close" data-guide-close aria-label="${esc(w.close)}" title="${esc(w.close)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
    host.hidden = false;
    host.querySelector('[data-guide-go]').onclick = () => actions[state]();
    host.querySelector('[data-guide-close]').onclick = () => { try { localStorage.setItem(key(id, state), '1'); } catch {} hide(); };
  }
  hide();
  return set;
}
