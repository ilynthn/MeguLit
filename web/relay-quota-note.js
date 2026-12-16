// SPDX-License-Identifier: GPL-3.0-or-later
/* 服务器今日额度用完（Cloudflare 1027，services/relay-gate.cjs 在北京时间 8 点前挡住所有联网调用）时的一行说明。
   店主 12-16：顶栏常驻那枚莫名其妙；也别到处放，只放在用户本来就在用服务器、看到也不反感的地方：
   社区页顶、个人主页标题下、关于页赞助区标题下（那里本身就是赞助区，不再带按钮）。库、学习、设置、游戏里都不出现。
   app.js 每 5 秒问一次 relay_quota_status 调 setRelayQuotaSpent；换页后由 watchQuotaNote 的观察者补上。 */
const WORDS = {
 zh: { t: '今天服务器的额度用完了，排行、交流和热词北京时间 8 点恢复。', a: '觉得 MeguLit 好用的话，可以在关于页赞赏支持一下', b: '去赞赏' },
 ja: { t: '本日のサーバー利用枠を使い切りました。ランキング・交流・ホットワードは日本時間 9 時に戻ります。', a: 'MeguLit を気に入っていただけたら、「について」ページから応援できます', b: '応援する' },
 en: { t: 'Today’s server quota is used up. Rankings, posts and hot words come back at 08:00 Beijing time.', a: 'If you find MeguLit useful, you can leave a tip on the About page', b: 'Leave a tip' }
};
/* [页面根, 插在谁后面, 带不带「去赞赏」] */
const HOSTS = [['.leaderboard-page', ':scope>.lb-toprow', true], ['[data-profile-page]', ':scope>.pp-title', true], ['.ab-support', ':scope>h2', false]];
let spent = false, locale = 'zh', queued = false;
export function quotaNoteHTML(loc, button = true) {
 const n = WORDS[loc] || WORDS.zh;
 return `<p class="mg-quota" role="status"><i aria-hidden="true"></i><span>${n.t}${button ? n.a : ''}</span>${button ? `<button type="button" data-quota-support>${n.b}</button>` : ''}</p>`;
}
export function applyQuotaNote() {
 queued = false;
 for (const [root, anchor, button] of HOSTS) {
  const host = document.querySelector(root);if (!host) continue;
  const old = host.querySelector('.mg-quota');
  if (!spent) { old?.remove(); continue; }
  if (!old) host.querySelector(anchor)?.insertAdjacentHTML('afterend', quotaNoteHTML(locale, button));
 }
}
export function setRelayQuotaSpent(on, loc = 'zh') { spent = !!on; locale = loc; applyQuotaNote(); }
export function watchQuotaNote(root) {
 if (!root) return;
 new MutationObserver(() => { if (spent && !queued) { queued = true; requestAnimationFrame(applyQuotaNote); } }).observe(root, { childList: true, subtree: true });
}
