// SPDX-License-Identifier: GPL-3.0-or-later
/* 顶栏第一行文字入口最右边的「遇到问题？点这里反馈」（店主 12-31：原来的「帮助」不显眼）。点开的是反馈窗口，点击在 app.js 里接。
   一行放得下就写整句，放不下时换成短写法，先让出自己的宽度，不挤别的入口。教程、报错提示里提到这个按钮时用的是整句，
   改这里的字要一起改（validation/topbar-feedback.test.cjs 会查）。 */
export const TOPBAR_FEEDBACK = {
  zh: { full: '遇到问题？点这里反馈', short: '反馈' },
  en: { full: 'Having trouble? Send feedback', short: 'Feedback' },
  ja: { full: '困ったときはこちら', short: '困ったとき' }
};

export function topbarFeedbackHTML(locale) {
  const w = TOPBAR_FEEDBACK[locale] || TOPBAR_FEEDBACK.zh;
  return `<button type="button" class="top-tab top-feedback" data-top-feedback aria-label="${w.full}">${w.full}</button>`;
}

/* 窗口宽度、提示胶囊、字体、挪进来的「历史」都会改变剩下的宽度，所以量实际排版，不按窗口宽度猜 */
export function fitTopbarFeedback(bar, locale) {
  const w = TOPBAR_FEEDBACK[locale] || TOPBAR_FEEDBACK.zh;
  const button = bar.querySelector('[data-top-feedback]'), util = bar.querySelector('.top-tabs-util'), main = bar.querySelector('.top-tabs-main');
  const over = row => row.scrollWidth > row.clientWidth + 1;
  const fit = () => { button.textContent = w.full; if (over(util) || over(main)) button.textContent = w.short; };
  const sizes = new ResizeObserver(fit);
  for (const node of [bar, util, main, ...bar.querySelectorAll('.top-tab:not(.top-feedback)')]) sizes.observe(node);
  return () => sizes.disconnect();
}
