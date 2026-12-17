// SPDX-License-Identifier: GPL-3.0-or-later
/* 小说、漫画的语言版本在页面这边的说法：语言名、阅读器里正文和对照用哪两种语言、对照放前还是放后。
   不碰 DOM，下载流程（novel-language-download.js）和阅读器（novel-reader.js）共用，node 测试也直接导入。
   语言代码由服务端给（详情 editions[].language、搜索结果 item.language，都出自 services/novel/editions.cjs），这里不再解析书名或文本。

   阅读器偏好存在原来的 megulit-novel-reader 里，只加两个字段：
     pairs            { 正文语言: 对照语言 }，读者在语言对里选过才有
     counterpartFirst 对照放在正文前面（横排在上、竖排在右）
   旧偏好只有 bilingual：日文书照旧配中文，其他语言要读者自己选一次，旧书的读法不变。 */

export const LANGUAGES = ['ja', 'zh', 'en', 'ko'];
/* 双语只给小说；漫画只选要哪种语言 */
export const KINDS = { novel: { bilingual: true }, comic: { bilingual: false } };

const names = {
  zh: { ja: '日文', zh: '中文', en: '英文', ko: '韩文' },
  en: { ja: 'Japanese', zh: 'Chinese', en: 'English', ko: 'Korean' },
  ja: { ja: '日本語', zh: '中国語', en: '英語', ko: '韓国語' },
};
const marks = {
  zh: { ja: '日', zh: '中', en: '英', ko: '韩' },
  ja: { ja: '日', zh: '中', en: '英', ko: '韓' },
  en: { ja: 'JA', zh: 'ZH', en: 'EN', ko: 'KO' },
};

/* 一版书的语言：用服务端归一好的 language；旧接口只给 languages 原文时按开头认 */
const CODES = [['ja', /^(?:ja|jpn)/i], ['zh', /^(?:zh|chi|zho|cmn)/i], ['en', /^(?:en|eng)(?:[-_\s]|$)/i], ['ko', /^(?:ko|kor)(?:[-_\s]|$)/i]];
export const editionLanguage = edition => edition?.language || CODES.find(([, pattern]) => pattern.test(String(edition?.languages || '').trim()))?.[0] || '';

export const languageName = (lang, locale) => (names[locale] || names.zh)[lang] || lang;
/* 语言对的短名：日中、中日、英中；英文界面写 JA–ZH */
export function pairName(main, counterpart, locale) {
  const m = marks[locale] || marks.zh;
  const a = m[main] || main, b = m[counterpart] || counterpart;
  return locale === 'en' ? `${a}–${b}` : a + b;
}

/* 旧偏好 → 现在的形状；坏值丢掉，别的字段原样保留 */
export function readerPairPrefs(saved) {
  const prefs = saved && typeof saved === 'object' ? { ...saved } : {};
  const pairs = {};
  if (prefs.pairs && typeof prefs.pairs === 'object') {
    for (const [main, counterpart] of Object.entries(prefs.pairs)) {
      if (LANGUAGES.includes(main) && LANGUAGES.includes(counterpart) && main !== counterpart) pairs[main] = counterpart;
    }
  }
  prefs.pairs = pairs;
  prefs.counterpartFirst = prefs.counterpartFirst === true;
  return prefs;
}

/* 这本书读的时候对照用哪种语言。available：书架上同组、能逐句对照的其他语言。
   读者选过的优先；没选过时日文书配中文（和以前一样），其他语言不自动配 */
export function counterpartFor(prefs, main, available) {
  const present = new Set(available.filter(lang => lang !== main));
  const chosen = prefs?.pairs?.[main];
  if (chosen && present.has(chosen)) return chosen;
  if (main === 'ja' && present.has('zh')) return 'zh';
  return '';
}

/* 菜单里列的语言对：组里任意两种语言、两个方向都列，正文是 main 的排前面 */
export function pairOptions(main, languages) {
  const list = LANGUAGES.filter(lang => languages.includes(lang));
  const options = [];
  for (const a of list) for (const b of list) if (a !== b) options.push({ main: a, counterpart: b });
  return options.sort((x, y) => Number(y.main === main) - Number(x.main === main));
}

/* 选了一对之后偏好怎么改：记住这本书正文语言配的对照 */
export function choosePair(prefs, main, counterpart) {
  return { ...prefs, bilingual: true, pairs: { ...(prefs.pairs || {}), [main]: counterpart } };
}

/* 下载流程：读者这次要的语言（第一种是正文），书架上已有的语言不再要 */
export function wantedLanguages({ primary, second, bilingual, have = [] }) {
  const list = [primary, bilingual ? second : ''].filter(lang => LANGUAGES.includes(lang));
  return [...new Set(list)].filter(lang => !have.includes(lang));
}

/* 搜到的结果按语言分：language 为空的（书源没写）单独一组，读者自己判断 */
export function sourcesByLanguage(items, languages) {
  const groups = new Map(languages.map(lang => [lang, []]));
  const unknown = [];
  for (const item of items) {
    if (!item || item.readable === false || item.access === 'external' || item.source === 'local') continue;
    if (groups.has(item.language)) groups.get(item.language).push(item);
    else if (!item.language) unknown.push(item);
  }
  return { groups, unknown };
}
