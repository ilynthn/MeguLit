// SPDX-License-Identifier: GPL-3.0-or-later
/* 交流新界面（talk-view.js、talk-compose.js、talk-bell.js）的文字，三种语言同一套键。分类名和服务器错误还用 forum-view.js 的词表。 */
const W = {
  zh: {
    search: '搜帖子、作品、句子', searchGo: '搜索', say: '今天读到什么了？', sayWork: '读到这里，想说点什么？', picture: '图片', quote: '句子', work: '作品', publish: '发布', publishing: '发布中…',
    latest: '最新', hot: '最热', followed: '关注的', saved: '收藏的', mine: '我的', hidden: '不看的',
    reading: '你在看的', empty: '这里还没有帖子', emptySearch: '没找到', more: '加载更多',
    learned: '学到了', like: '喜欢', save: '收藏', reply: '回复', menu: '更多', replies: '{n} 条回复', edited: '编辑过', op: '楼主', floor: '{n} 楼', spoiler: '有剧透', adult: '成人话题',
    chapter: '第 {n} 章', volume: '第 {n} 卷', episode: '第 {n} 集', percent: ' {n}%', done: '结尾', readTo: '读到{at}', finished: '看完了', characters: '读到 {n} 字',
    foldSpoiler: '有剧透，先收着', fold: '聊到了{at}', foldMine: '聊到了{at}，你读到{mine}', open: '还是要看',
    translate: '看译文', hide: '收起译文', keep: '收藏这句', kept: '收藏了', words: '帖里的词', take: '收', taken: '已收', takeAll: '剩下 {n} 个都收进单词本', tookAll: '收进单词本了',
    toWork: '进讨论区', follow: '关注', following: '已关注', readers: '{n} 位读者在读', whole: '全部', upTo: '我读到的', rail: '读到哪', before: '前面', here: '你读到这里', after: '后面', count: '{n} 条', heldBack: '{n} 条先收着',
    answer: '回一句', send: '回复', sending: '发送中…', to: '回复 {name}', replyDeleted: '这条回复已删除', replyAdult: '这条是成人话题', replyHidden: '你不看这个人的发言',
    edit: '编辑', remove: '删除', removeSure: '再点一次就删掉', removed: '已删除', report: '举报', hidePost: '不看这条', hidePerson: '不看这个人', hiddenDone: '以后不显示了', showAgain: '恢复显示', nobodyHidden: '没有不看的',
    reportTitle: '哪里有问题？', reasons: { spoiler: '没标剧透', adult: '没标成人话题', harassment: '骂人或骚扰', spam: '广告', nudity: '露骨的内容', discrimination: '歧视', racism: '种族歧视', other: '别的' }, reasonMore: '想补充的话（可不填）', reported: '收到了，谢谢',
    posted: '发出去了', replied: '回复了', saveEdit: '保存', close: '关闭', cancel: '取消', addTitle: '加标题', title: '标题', text: '想说的', drop: '拿掉',
    findQuote: '搜收藏的句子', fromWords: '从单词的例句里拿', noQuotes: '还没有收藏的句子', tooLong: '太长了，一共最多 120 字', threeQuotes: '最多放 3 句',
    findWork: '搜库里的作品', useName: '就写「{name}」', talkTo: '聊到', none: '不写', units: { percent: '百分之几', chapter: '第几章', volume: '第几卷', episode: '第几集', done: '看完了' }, number: '数字', engine: '引擎',
    bell: '有人找你', allRead: '都看过了', quiet: '还没有人回你', kinds: { reply: '{name} 回复了你的帖子', floor: '{name} 回复了你', mention: '{name} 提到了你' }, offline: '暂时连不上联网服务', retry: '重试', back: '返回',
    QUOTE_BLOCKED: '引用的句子里有不能发的内容', QUOTE_LENGTH: '引用的句子太长了，一共最多 120 字', QUOTE_ADULT: '引用的句子没通过审核：疑似露骨内容', QUOTE_ABUSE: '引用的句子没通过审核', QUOTE_SPAM: '引用的句子没通过审核：疑似广告', MARK_ADULT: '像是成人话题，勾上「成人话题」再发一次',
    INVALID_WORK: '这部作品的编号不对，去掉再发一次', INVALID_PROGRESS: '读到哪填得不对', INVALID_REPLY_TO: '那一楼已经不在了', INVALID_MENTION: '那一楼已经不在了', READ_ONLY_SESSION: '这个登录只能看，请重新登录', TOO_MANY_FOLLOWS: '关注的作品太多了', TOO_MANY_HIDES: '不看的名单满了', CANNOT_HIDE_SELF: '不能不看自己', CANNOT_REPORT_SELF: '不能举报自己'
  },
  ja: {
    search: '投稿・作品・文を検索', searchGo: '検索', say: '今日はどこまで読みましたか？', sayWork: 'ここまで読んで、どうでしたか？', picture: '画像', quote: '文', work: '作品', publish: '投稿', publishing: '投稿中…',
    latest: '新着', hot: '人気', followed: 'フォロー中', saved: '保存した投稿', mine: '自分の投稿', hidden: '非表示リスト',
    reading: '読んでいる作品', empty: 'まだ投稿がありません', emptySearch: '見つかりませんでした', more: 'もっと見る',
    learned: '勉強になった', like: 'いいね', save: '保存', reply: '返信', menu: 'その他', replies: '返信 {n} 件', edited: '編集済み', op: '投稿者', floor: '{n} 番', spoiler: 'ネタバレ', adult: '成人向けの話題',
    chapter: '第 {n} 章', volume: '第 {n} 巻', episode: '第 {n} 話', percent: '{n}%', done: '最後', readTo: '{at}まで', finished: '読了', characters: '{n} 文字まで',
    foldSpoiler: 'ネタバレなので閉じてあります', fold: '{at}までの話です', foldMine: '{at}までの話です。あなたは{mine}まで', open: 'それでも読む',
    translate: '訳を見る', hide: '訳を閉じる', keep: 'この文を保存', kept: '保存しました', words: '投稿に出てきた語', take: '追加', taken: '追加済み', takeAll: '残り {n} 語をすべて単語帳へ', tookAll: '単語帳に追加しました',
    toWork: '話題を見る', follow: 'フォロー', following: 'フォロー中', readers: '{n} 人が読んでいます', whole: 'すべて', upTo: '読んだところまで', rail: 'どこまで', before: 'ここまで', here: 'いまここ', after: 'この先', count: '{n} 件', heldBack: '{n} 件は閉じています',
    answer: 'ひとこと返信', send: '返信', sending: '送信中…', to: '{name} への返信', replyDeleted: 'この返信は削除されました', replyAdult: 'この返信は成人向けの話題です', replyHidden: '非表示にした人の返信です',
    edit: '編集', remove: '削除', removeSure: 'もう一度押すと削除します', removed: '削除しました', report: '通報', hidePost: 'この投稿を表示しない', hidePerson: 'この人を表示しない', hiddenDone: 'これからは表示しません', showAgain: '表示に戻す', nobodyHidden: '非表示にしたものはありません',
    reportTitle: 'どこが問題ですか？', reasons: { spoiler: 'ネタバレの印がない', adult: '成人向けの印がない', harassment: '暴言・嫌がらせ', spam: '広告', nudity: '露骨な内容', discrimination: '差別', racism: '人種差別', other: 'その他' }, reasonMore: '補足（なくても大丈夫です）', reported: '受け取りました。ありがとうございます',
    posted: '投稿しました', replied: '返信しました', saveEdit: '保存', close: '閉じる', cancel: 'キャンセル', addTitle: 'タイトルを付ける', title: 'タイトル', text: '本文', drop: '外す',
    findQuote: '保存した文を検索', fromWords: '単語の例文から', noQuotes: '保存した文はまだありません', tooLong: '長すぎます。合わせて 120 文字までです', threeQuotes: '3 文までです',
    findWork: 'ライブラリの作品を検索', useName: '「{name}」と書く', talkTo: 'どこまでの話', none: '書かない', units: { percent: '何％', chapter: '第何章', volume: '第何巻', episode: '第何話', done: '読了' }, number: '数字', engine: 'エンジン',
    bell: 'お知らせ', allRead: 'すべて既読', quiet: 'まだ返信はありません', kinds: { reply: '{name} さんが投稿に返信しました', floor: '{name} さんが返信しました', mention: '{name} さんがあなたに触れました' }, offline: 'オンラインサービスに接続できません', retry: '再試行', back: '戻る',
    QUOTE_BLOCKED: '引用した文に使えない語があります', QUOTE_LENGTH: '引用が長すぎます。合わせて 120 文字までです', QUOTE_ADULT: '引用した文が審査を通りませんでした：露骨な内容の疑い', QUOTE_ABUSE: '引用した文が審査を通りませんでした', QUOTE_SPAM: '引用した文が審査を通りませんでした：宣伝の疑い', MARK_ADULT: '成人向けの話題のようです。「成人向けの話題」を選んでもう一度どうぞ',
    INVALID_WORK: '作品の番号が正しくありません。外してもう一度どうぞ', INVALID_PROGRESS: 'どこまでの話かが正しくありません', INVALID_REPLY_TO: 'その返信はもうありません', INVALID_MENTION: 'その返信はもうありません', READ_ONLY_SESSION: 'このログインは閲覧専用です。ログインし直してください', TOO_MANY_FOLLOWS: 'フォロー中の作品が多すぎます', TOO_MANY_HIDES: '非表示リストがいっぱいです', CANNOT_HIDE_SELF: '自分は非表示にできません', CANNOT_REPORT_SELF: '自分は通報できません'
  },
  en: {
    search: 'Search posts, works, lines', searchGo: 'Search', say: 'What did you read today?', sayWork: 'Got this far. Anything to say?', picture: 'Picture', quote: 'Line', work: 'Work', publish: 'Post', publishing: 'Posting…',
    latest: 'Latest', hot: 'Popular', followed: 'Following', saved: 'Saved', mine: 'Mine', hidden: 'Hidden',
    reading: 'What you’re reading', empty: 'No posts here yet', emptySearch: 'Nothing found', more: 'Load more',
    learned: 'Learned', like: 'Like', save: 'Save', reply: 'Reply', menu: 'More', replies: '{n} replies', edited: 'Edited', op: 'OP', floor: '#{n}', spoiler: 'Spoilers', adult: 'Adult topic',
    chapter: 'chapter {n}', volume: 'volume {n}', episode: 'episode {n}', percent: '{n}%', done: 'the end', readTo: 'Read to {at}', finished: 'Finished', characters: '{n} characters read',
    foldSpoiler: 'Has spoilers, kept closed', fold: 'Talks about {at}', foldMine: 'Talks about {at}; you’re at {mine}', open: 'Show anyway',
    translate: 'Translate', hide: 'Hide translation', keep: 'Save this line', kept: 'Saved', words: 'Words in this post', take: 'Add', taken: 'Added', takeAll: 'Add the other {n} to my words', tookAll: 'Added to your words',
    toWork: 'Open discussion', follow: 'Follow', following: 'Following', readers: '{n} reading now', whole: 'All', upTo: 'Up to where I am', rail: 'Where posts are', before: 'Earlier', here: 'You’re here', after: 'Later', count: '{n} posts', heldBack: '{n} kept closed',
    answer: 'Write a reply', send: 'Reply', sending: 'Sending…', to: 'Replying to {name}', replyDeleted: 'This reply was deleted', replyAdult: 'This reply is an adult topic', replyHidden: 'From someone you’ve hidden',
    edit: 'Edit', remove: 'Delete', removeSure: 'Click again to delete', removed: 'Deleted', report: 'Report', hidePost: 'Hide this post', hidePerson: 'Hide this person', hiddenDone: 'You won’t see it again', showAgain: 'Show again', nobodyHidden: 'Nothing hidden',
    reportTitle: 'What’s wrong with it?', reasons: { spoiler: 'Unmarked spoilers', adult: 'Unmarked adult topic', harassment: 'Insults or harassment', spam: 'Advertising', nudity: 'Explicit content', discrimination: 'Discrimination', racism: 'Racism', other: 'Something else' }, reasonMore: 'Anything to add (optional)', reported: 'Got it, thank you',
    posted: 'Posted', replied: 'Reply sent', saveEdit: 'Save', close: 'Close', cancel: 'Cancel', addTitle: 'Add a title', title: 'Title', text: 'Text', drop: 'Remove',
    findQuote: 'Search saved lines', fromWords: 'From your words’ examples', noQuotes: 'No saved lines yet', tooLong: 'Too long: 120 characters in total', threeQuotes: 'Up to 3 lines',
    findWork: 'Search your library', useName: 'Just write “{name}”', talkTo: 'Talks about', none: 'Not set', units: { percent: 'Percent', chapter: 'Chapter', volume: 'Volume', episode: 'Episode', done: 'Finished' }, number: 'Number', engine: 'Engine',
    bell: 'Replies to you', allRead: 'Mark all read', quiet: 'No replies yet', kinds: { reply: '{name} replied to your post', floor: '{name} replied to you', mention: '{name} mentioned you' }, offline: 'Cannot reach the online service right now', retry: 'Retry', back: 'Back',
    QUOTE_BLOCKED: 'The quoted line contains words that can’t be posted', QUOTE_LENGTH: 'Quotes are too long: 120 characters in total', QUOTE_ADULT: 'The quoted line was rejected: looks explicit', QUOTE_ABUSE: 'The quoted line was rejected', QUOTE_SPAM: 'The quoted line was rejected: looks like advertising', MARK_ADULT: 'This looks like an adult topic. Tick “Adult topic” and post again',
    INVALID_WORK: 'That work’s number is not valid; remove it and try again', INVALID_PROGRESS: 'Where you are is not valid', INVALID_REPLY_TO: 'That reply is gone', INVALID_MENTION: 'That reply is gone', READ_ONLY_SESSION: 'This sign-in can only read; sign in again', TOO_MANY_FOLLOWS: 'You follow too many works', TOO_MANY_HIDES: 'Your hidden list is full', CANNOT_HIDE_SELF: 'You can’t hide yourself', CANNOT_REPORT_SELF: 'You can’t report yourself'
  }
};
export const talkWords = locale => W[locale] || W.zh;
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
/* 「第 3 章」「40%」；done 是「结尾」 */
export const place = (progress, w) => !progress ? '' : progress.unit === 'done' ? w.done : fill(w[progress.unit], { n: progress.value });

/* 聊天要看得出先后，一小时内按分钟写；30 天以上写日期 */
export function ago(seconds, locale, now = Date.now()) {
  if (!seconds) return '';
  const lang = { zh: 'zh-CN', ja: 'ja-JP' }[locale] || 'en-US', minutes = Math.floor((now / 1000 - seconds) / 60), format = (value, unit) => new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-value, unit);
  if (minutes < 1) return { zh: '刚刚', ja: 'たった今' }[locale] || 'just now';
  if (minutes < 60) return format(minutes, 'minute');
  if (minutes < 1440) return format(Math.floor(minutes / 60), 'hour');
  return minutes < 43200 ? format(Math.floor(minutes / 1440), 'day') : new Date(seconds * 1000).toLocaleDateString(lang);
}

const ICONS = {
  reply: '<path d="M4 5h16v11H10l-4 4v-4H4z"/>', like: '<path d="M12 20S4 15 4 9.3A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3C20 15 12 20 12 20z"/>',
  learned: '<path d="M12 7c-2-2-5-2-8-1.5v13c3-.5 6-.5 8 1.5 2-2 5-2 8-1.5v-13C17 5 14 5 12 7zM12 7v13"/>', save: '<path d="M6 4h12v16l-6-4-6 4z"/>', menu: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="2.4"/>',
  picture: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M5 18l5-5 4 4 2-2 3 3"/>', quote: '<path d="M5 6h14M5 11h14M5 16h8"/>', work: '<path d="M5 4h11l3 3v13H5zM9 9h6M9 13h6"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>', bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 21h4"/>', fold: '<path d="M4 4l16 16M9 6a10 10 0 0 1 12 6 13 13 0 0 1-3 4M6 8a13 13 0 0 0-3 4 10 10 0 0 0 12 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', ok: '<path d="M5 12l5 5 9-10"/>', back: '<path d="M14 6l-6 6 6 6"/>'
};
export const icon = (name, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
