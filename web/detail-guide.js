// SPDX-License-Identifier: GPL-3.0-or-later
/* The next step on a work's page (2026-12-16, owner: 「恢复日文」这类关键功能不要全藏在设置里，要在详情页上主动引导).
   One quiet glass card in the head, under the launch row: what this copy of the game is now, what can be done about it,
   and one button that does it. The checks and the actions are the page's own (cn-version-guide.js, japanese-fetch.js, the
   换成日文 and 零延迟翻译 dialogs); this only says it and calls them. 「不再提示」 hides it for this work in this state,
   so a game that turns into a Chinese build later says so again. The entries in the launch menu and the gear stay. */

const WORDS = {
  zh: {
    chinese: ['现在是汉化版', '阅读层读的是日文原文。换回日文原版后，汉化组的译文仍会配在旁边。', '换成日文'],
    missing: ['这一版可能缺少日文文本', '阅读层读不到日文时，可以从本机的日文原版导入，或者让 MeguLit 帮你找日文数据。', '找日文数据'],
    raw: ['这一版没有日文剧本', '阅读层在这里读不到日文。可以一键换成生肉：只换上日文剧本和数据，先备份，随时能还原。', '一键换成生肉'],
    japanese: ['日文原版，可以直接开始', '开着零延迟翻译，台词一出来就有译文；学习语言也可以只给这部作品单独选。', '翻译与学习语言'],
    close: '不再提示'
  },
  en: {
    chinese: ['This is a Chinese build', 'The reading layer reads the Japanese original. Switch back to the Japanese release and the group’s translation is still paired alongside.', 'Switch to Japanese'],
    missing: ['This release may lack Japanese text', 'If the reading layer finds no Japanese, import a Japanese original from this PC, or let MeguLit look for the Japanese data.', 'Find Japanese data'],
    raw: ['This release has no Japanese script', 'The reading layer cannot read Japanese here. Switch to the raw Japanese release: only the Japanese script and data are swapped in, after a backup, and you can undo it any time.', 'Switch to the raw release'],
    japanese: ['Japanese original, ready to go', 'With zero-latency translation on, every line comes with its translation; the study language can also be chosen for this work alone.', 'Translation and study language'],
    close: 'Don’t show again'
  },
  ja: {
    chinese: ['中国語版です', '読み取りレイヤーは日本語の原文を読みます。日本語版に戻しても、翻訳はそのまま横に付きます。', '日本語版へ'],
    missing: ['この版には日本語テキストがないかもしれません', '日本語が読み取れないときは、この PC の日本語版から取り込むか、MeguLit に日本語データを探させられます。', '日本語データを探す'],
    raw: ['この版には日本語のシナリオがありません', 'ここでは日本語を読み取れません。生の日本語版に切り替えられます：日本語のシナリオとデータだけを入れ替え、先にバックアップするので、いつでも元に戻せます。', '日本語版に切り替える'],
    japanese: ['日本語版です。すぐに始められます', 'ゼロ遅延翻訳をオンにすると、台詞が出た瞬間に訳が付きます。学習言語もこの作品だけ別に選べます。', '翻訳と学習言語'],
    close: '今後表示しない'
  }
};
export const detailGuideWords = locale => WORDS[locale] || WORDS.zh;

/* which step: cn is what cn_version_guide found (null while unknown), absent what jp_fetch_absence said */
export function guideState(cn, absent) {
  if (!cn) return '';
  if (cn.chinese) return 'chinese';
  if (absent === true) return 'raw';
  if (cn.japaneseData?.status === 'missing') return 'missing';
  return 'japanese';
}

const key = (id, state) => `megulit.detailGuide.${id}.${state}`;
const closed = (id, state) => { try { return localStorage.getItem(key(id, state)) === '1'; } catch { return false; } };

/* host: the card's place in the head. actions: { chinese, missing, raw, japanese } → what the button runs. Returns set(cn, absent). */
export function mountDetailGuide({ host, id, locale, esc, actions }) {
  const w = detailGuideWords(locale);
  let shown = '';
  const hide = () => { host.hidden = true; host.replaceChildren(); shown = ''; };
  function set(cn, absent) {
    const state = guideState(cn, absent);
    if (!state || !actions[state] || closed(id, state)) { hide(); return; }
    if (state === shown) return;
    shown = state;
    const [title, body, act] = w[state];
    host.dataset.state = state;
    host.innerHTML = `<div class="dh-guide-text"><b>${esc(title)}</b><p>${esc(body)}</p></div><div class="dh-guide-acts"><button type="button" class="dh-guide-go" data-guide-go>${esc(act)}</button><button type="button" class="dh-guide-close" data-guide-close aria-label="${esc(w.close)}" title="${esc(w.close)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
    host.hidden = false;
    host.querySelector('[data-guide-go]').onclick = () => actions[state]();
    host.querySelector('[data-guide-close]').onclick = () => { try { localStorage.setItem(key(id, state), '1'); } catch {} hide(); };
  }
  hide();
  return set;
}
