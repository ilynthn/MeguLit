// SPDX-License-Identifier: GPL-3.0-or-later
/* 详情页（游戏、小说、漫画、影视）的「讨论」标签：只有这一个小文件跟着详情页载入，点开标签才载入整个交流。
   服务器还不认识这一版时 talkReady() 是 null，页面就不放这个标签。 */
export const talkTab = locale => ({ zh: '讨论', ja: '話題', en: 'Discussion' })[locale] || 'Discussion';
export const talkReady = api => api('forum_talk').catch(() => null).then(info => info?.ready ? info : null);
export function mountWorkTalk(host, { api, locale, esc, toast, isCurrent, work }) {
  let talk = null, stopped = false; host.innerHTML = '<div class="lb-loading"><span class="spinner"></span></div>';
  void Promise.all([talkReady(api), import('./talk-view.js'), import('./leaderboard-view.js')]).then(([info, { createTalk }, board]) => {
    if (stopped || !isCurrent()) return;
    talk = createTalk(host, { api, locale, esc, toast, isCurrent, avatarHTML: board.avatarHTML, inDetail: true, back: true, base: { name: 'work', ...work }, readers: title => board.readersOf(api, title) });
    return talk.open({ name: 'work', ...work }, info || {});
  }).catch(error => console.error('work talk', error));
  return () => { stopped = true; talk?.stop(); };
}
