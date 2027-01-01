// SPDX-License-Identifier: GPL-3.0-or-later
/* 一部作品具体是什么（番剧、日剧、美剧、电影…）、原文是哪种语言，只在这里判断。首页、影视页、社区排行都调这一份；
   服务那边（services/home-works.cjs）require 同一个文件，所以这里不碰 document。
   - workKind(条目)：条目是 Bangumi 的原样资料（type、platform、meta_tags、tags、infobox），返回 VIDEO_FORMS 里的键；资料里判断不了的返回 'video'，不猜。
   - workLanguage(条目)：返回 'ja'、'en' 这样的语言代码；没有依据时返回 ''，不冒充。
   - kindName(键, 界面语言)：标签上写的字。 */
const NAMES = {
  game: ['游戏', 'Game', 'ゲーム'], novel: ['小说', 'Novel', '小説'], manga: ['漫画', 'Manga', '漫画'],
  anime: ['番剧', 'Anime', 'アニメ'], jdrama: ['日剧', 'Japanese drama', '日本ドラマ'], usdrama: ['美剧', 'US series', 'アメリカドラマ'],
  ukdrama: ['英剧', 'UK series', 'イギリスドラマ'], krdrama: ['韩剧', 'Korean drama', '韓国ドラマ'], cndrama: ['华语剧', 'Chinese drama', '中国語ドラマ'],
  westdrama: ['欧美剧', 'Western series', '海外ドラマ'], drama: ['电视剧', 'TV series', 'ドラマ'], film: ['电影', 'Film', '映画'],
  documentary: ['纪录片', 'Documentary', 'ドキュメンタリー'], animation: ['动画', 'Animation', '海外アニメ'],
  variety: ['综艺', 'Variety show', 'バラエティ'], stage: ['演出', 'Stage', '舞台・ライブ'], video: ['影视', 'Film & TV', '映像作品']
};
/* 影视下面直接点的那一排按这个顺序 */
export const VIDEO_FORMS = ['anime', 'jdrama', 'usdrama', 'ukdrama', 'krdrama', 'cndrama', 'westdrama', 'drama', 'film', 'documentary', 'animation', 'variety', 'stage', 'video'];
export const kindName = (kind, locale = 'zh') => (NAMES[kind] || NAMES.video)[{ en: 1, ja: 2 }[locale] || 0];

const KANA = /[\u3041-\u3096\u30a1-\u30fa]/, HANGUL = /\p{Script=Hangul}/u;
const list = value => Array.isArray(value) ? value : [];
const fact = (work, ...keys) => {
  const value = list(work?.infobox).find(row => keys.includes(row?.key))?.value;
  return String(Array.isArray(value) ? value.map(one => one?.v || '').filter(Boolean).join('、') : value || '');
};
const tagNames = work => [...list(work?.meta_tags), ...list(work?.tags).map(tag => typeof tag === 'string' ? tag : tag?.name)].filter(tag => typeof tag === 'string');
/* 写着好几个国家、好几种语言的，以第一个为准 */
const first = text => String(text || '').split(/[、,，/／;；]/)[0].trim();
const COUNTRIES = [['jp', /^日本/], ['us', /^美国|^美國|^USA?$|^アメリカ/i], ['gb', /^英国|^英國|^UK$|^イギリス/i], ['kr', /^(大韩民国|韩国|韓国|南韩)/], ['cn', /^(中国|中國|香港|台湾|台灣|华语|国产|国剧|港剧|台剧)/]];
const DRAMAS = { jp: 'jdrama', us: 'usdrama', gb: 'ukdrama', kr: 'krdrama', cn: 'cndrama' };
const codeOf = text => COUNTRIES.find(([, match]) => match.test(text))?.[0] || '';
function country(work) {
  const written = first(fact(work, '国家/地区', '国家', '地区', '制片国家/地区'));
  if (written) return codeOf(written) || 'other';
  /* 用户标签里「日本」「美国」同时有的，按标签排在前面的算（人多的在前） */
  return tagNames(work).map(tag => codeOf(tag.trim())).find(Boolean) || (HANGUL.test(work?.name || '') ? 'kr' : '');
}

export function workKind(work) {
  const type = Number(work?.type), platform = String(work?.platform || ''), tags = tagNames(work), from = country(work);
  if (type === 4) return 'game';
  if (type === 1) return /漫画|漫畫/.test(platform) ? 'manga' : /小说|小説/.test(platform) ? 'novel' : '';
  if (type !== 2 && type !== 6) return 'video';
  if (/纪录片|紀錄片/.test(platform) || list(work?.meta_tags).includes('纪录片') || tags.slice(0, 6).includes('纪录片')) return 'documentary';
  if (/电影|剧场版|劇場版|movie/i.test(platform) || list(work?.meta_tags).some(tag => /^(电影|剧场版)$/.test(tag))) return 'film';
  if (type === 2) return from === 'jp' ? 'anime' : from || list(work?.meta_tags).some(tag => tag === '欧美') ? 'animation' : KANA.test(work?.name || '') ? 'anime' : 'animation';
  if (/综艺/.test(platform)) return 'variety';
  if (/演出/.test(platform)) return 'stage';
  if (/日剧/.test(platform)) return 'jdrama';
  if (/华语剧/.test(platform)) return 'cndrama';
  if (DRAMAS[from]) return DRAMAS[from];
  if (/欧美剧/.test(platform)) return 'westdrama';
  return /剧|TV/i.test(platform) ? 'drama' : 'video';
}

/* 只有日文这样写的汉字 */
const SHINJITAI = /[戦発沢図続験圏総単広気経済竜桜剣恋転闘覚獣鉄駅聖込働凪辻峠榊]/;
const LANGUAGES = [['ja', /^(日语|日本语|日本語|日語|日文|japanese)/i], ['en', /^(英语|英語|英文|english)/i], ['ko', /^(韩语|韓語|韩文|朝鲜语|한국어|korean)/i],
  ['zh', /^(汉语|漢語|中文|国语|國語|普通话|粤语|闽南|四川话|华语|chinese|mandarin|cantonese)/i], ['fr', /^(法语|法語|french)/i], ['de', /^(德语|德語|german)/i],
  ['es', /^(西班牙语|spanish)/i], ['it', /^(意大利语|義大利語|italian)/i], ['ru', /^(俄语|俄語|russian)/i], ['pt', /^(葡萄牙语|portuguese)/i], ['th', /^(泰语|thai)/i]];
const SPOKEN = { jp: 'ja', us: 'en', gb: 'en', kr: 'ko', cn: 'zh' };
/* 光看作品名：假名是日语，谚文是韩语。拉丁字母和纯汉字的名字说明不了什么（很多日文作品用英文名） */
export const titleLanguage = title => HANGUL.test(title || '') ? 'ko' : KANA.test(title || '') ? 'ja' : '';
export function workLanguage(work) {
  const written = first(fact(work, '语言', '语言/地区', '对白语言'));
  const named = LANGUAGES.find(([, match]) => match.test(written))?.[0];
  if (named) return named;
  const own = titleLanguage(work?.name);
  if (own) return own;
  const from = SPOKEN[country(work)];
  if (from) return from;
  if (/日剧/.test(work?.platform || '') || tagNames(work).some(tag => /^(日漫|日本漫画|日本文学|日本小说|日本动画)$/.test(tag))) return 'ja';
  /* 书：出版社、作者、连载杂志是日文写的 */
  const people = fact(work, '出版社') + fact(work, '作者', '原作') + fact(work, '连载杂志', '文库', '书系');
  return Number(work?.type) === 1 && (KANA.test(people) || /講談社|集英社|小学館|電撃|角川|新潮社|白泉社|秋田書店|双葉社|徳間/.test(people) || SHINJITAI.test(work?.name || '')) ? 'ja' : '';
}
