// SPDX-License-Identifier: GPL-3.0-or-later
/* 一集叫什么：上面一行作品原文的标题，下面一行界面语言的译名。详情页、播放器的分集面板、接着看都从这里取。
   标题由 services/video/titles.cjs 取来，来源自己写的（媒体服务器上的）也算一份，文件名不算。
   都没有就返回空的，用的地方自己写「第 N 集」。 */
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u, HAN = /\p{Script=Han}/u, LATIN = /\p{Script=Latin}/u, HANGUL = /\p{Script=Hangul}/u;
const PLAIN = /^(?:(?:episode|ep\.?|folge|chapter|エピソード)\s*#?\d+|第?\s*[\d一二三四五六七八九十百]+\s*[集话話回화회]|#?\d+(?:\.\d+)?|tba|tbd|未定)$/i;
const FILES = ['link', 'local', 'dav', 'list'];
const same = (a, b) => [a, b].map(one => one.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')).reduce((x, y) => x === y);
/* 来源自己写的标题：去掉前面的序号，「第 3 集」这种不算标题 */
function given(one, source) {
  if (FILES.includes(source)) return '';
  const text = Number.isFinite(one.number) ? one.title.replace(new RegExp(`^0*${one.number}(?:\\s*[.．、:：-]\\s*|$)`), '').trim() : one.title;
  return PLAIN.test(text.normalize('NFKC')) ? '' : text;
}
/* 全是汉字的看不出是中文还是日文：和已经知道的日文一样就是日文，原文是日文而又不一样的是中文 */
function tongue(text, row, origin) {
  if (KANA.test(text)) return 'ja';
  if (HANGUL.test(text)) return 'ko';
  if (HAN.test(text)) return row.ja && same(text, row.ja) ? 'ja' : origin === 'ja' ? row.ja ? 'zh' : '' : 'zh';
  return LATIN.test(text) ? 'en' : '';
}
function row(one, work) {
  const { titles, episodes } = work.info || {}, old = !titles?.rows[one.id] && Number.isFinite(one.number) ? episodes?.find(item => item.n === one.number) : null;
  /* 以前只存了 Bangumi 的中文名和原名 */
  return { said: titles?.rows[one.id] || (old ? { own: old.name, zh: old.cn, about: old.about, ...(KANA.test(old.name || '') ? { ja: old.name } : {}) } : {}), origin: titles?.origin || (KANA.test(old?.name || '') ? 'ja' : '') };
}
export function episodeTitle(one, work, locale) {
  const { said, origin } = row(one, work), own = given(one, work.source), language = own ? tongue(own, said, origin) : '', from = origin || (said.own ? tongue(said.own, {}, '') : language);
  const known = { ...said, ...(language ? { [language]: own } : {}) };
  const main = (from && known[from]) || said.own || '', translated = from === locale ? '' : known[locale] || '';
  if (!main) return { main: translated || own || known.en || known.zh || known.ja || '', sub: '', lang: translated ? locale : language };
  return { main, sub: translated && !same(main, translated) ? translated : '', lang: from };
}
/* 「第 3 集 · 原文标题」，一行写完 */
export const episodeLine = (one, work, locale, number) => [Number.isFinite(one.number) ? number(one.number) : '', episodeTitle(one, work, locale).main].filter(Boolean).join(' · ');
export const episodeStory = (one, work) => row(one, work).said.about || '';
