// SPDX-License-Identifier: GPL-3.0-or-later
/* 小说、漫画的语言版本在页面这边的说法：语言名、阅读器里正文和对照用哪两种语言、对照放前还是放后。
   不碰 DOM，下载流程（novel-language-download.js）和阅读器（novel-reader.js）共用，node 测试也直接导入。
   语言代码由服务端给（详情 editions[].language、搜索结果 item.language，都出自 services/novel/editions.cjs），这里不再解析书名或文本。

   阅读器偏好存在原来的 megulit-novel-reader 里，只加两个字段：
     pairs            { 正文语言: 对照语言 }，读者在语言对里选过才有
     counterpartFirst 对照放在正文前面（横排在上、竖排在右）
   旧偏好只有 bilingual：日文书照旧配中文，其他语言要读者自己选一次，旧书的读法不变。

   简体和繁体中文是两种语言（zh-Hans / zh-Hant，服务端 editions.variantOf 定），能配成简繁对照。
   旧偏好里写的 zh 指「中文，哪种字形都行」，照旧能用。 */

export const LANGUAGES = ['ja', 'zh-Hans', 'zh-Hant', 'en', 'ko'];
/* 双语只给小说；漫画只选要哪种语言 */
export const KINDS = { novel: { bilingual: true }, comic: { bilingual: false } };

const names = {
  zh: { ja: '日文', 'zh-Hans': '简体中文', 'zh-Hant': '繁体中文', zh: '中文', en: '英文', ko: '韩文' },
  en: { ja: 'Japanese', 'zh-Hans': 'Simplified Chinese', 'zh-Hant': 'Traditional Chinese', zh: 'Chinese', en: 'English', ko: 'Korean' },
  ja: { ja: '日本語', 'zh-Hans': '簡体中国語', 'zh-Hant': '繁体中国語', zh: '中国語', en: '英語', ko: '韓国語' },
};
const marks = {
  zh: { ja: '日', 'zh-Hans': '简', 'zh-Hant': '繁', zh: '中', en: '英', ko: '韩' },
  ja: { ja: '日', 'zh-Hans': '簡', 'zh-Hant': '繁', zh: '中', en: '英', ko: '韓' },
  en: { ja: 'JA', 'zh-Hans': 'SC', 'zh-Hant': 'TC', zh: 'ZH', en: 'EN', ko: 'KO' },
};

/* 一版书或一条搜索结果的语言：用服务端给的 variant（中文分简繁），没有时用归一好的 language；
   旧接口只给 languages 原文时按开头认，中文看有没有写繁体地区 */
const CODES = [['ja', /^(?:ja|jpn)/i], ['zh-Hant', /^(?:zh|chi|zho|cmn)[-_](?:hant|tw|hk|mo)\b/i], ['zh-Hans', /^(?:zh|chi|zho|cmn)/i],
  ['en', /^(?:en|eng)(?:[-_\s]|$)/i], ['ko', /^(?:ko|kor)(?:[-_\s]|$)/i]];
export const editionLanguage = edition => edition?.variant ||
  CODES.find(([, pattern]) => pattern.test(String(edition?.language || edition?.languages || '').trim()))?.[0] || '';
/* 简体、繁体都算中文：查书源、换字形时用 */
export const languageFamily = lang => String(lang || '').startsWith('zh') ? 'zh' : lang;
export const chineseScript = lang => lang === 'zh-Hant' ? 'Hant' : lang === 'zh-Hans' ? 'Hans' : '';

export const languageName = (lang, locale) => (names[locale] || names.zh)[lang] || lang;
/* 语言对的短名：日简、日繁、简繁、英简；英文界面写 JA–SC */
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
      /* 旧偏好的 zh 作正文时简繁两种都照用；作对照时留着，counterpartFor 再按书架上有的字形取 */
      for (const from of main === 'zh' ? ['zh-Hans', 'zh-Hant'] : [main]) {
        const valid = LANGUAGES.includes(from) && (counterpart === 'zh' ? languageFamily(from) !== 'zh' : LANGUAGES.includes(counterpart) && from !== counterpart);
        if (!valid) continue;
        if (main === 'zh') pairs[from] ??= counterpart;
        else pairs[from] = counterpart;
      }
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
  const chinese = ['zh-Hans', 'zh-Hant'].find(lang => present.has(lang)) || '';
  if (chosen === 'zh') return chinese;
  if (chosen && present.has(chosen)) return chosen;
  if (main === 'ja') return chinese;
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

/* 搜到的结果按语言分（中文按服务端判断的字形分进简体、繁体）：没写语言的单独一组，读者自己判断 */
export function sourcesByLanguage(items, languages) {
  const groups = new Map(languages.map(lang => [lang, []]));
  const unknown = [];
  for (const item of items) {
    if (!item || item.readable === false || item.access === 'external' || item.source === 'local') continue;
    const lang = editionLanguage(item);
    if (groups.has(lang)) groups.get(lang).push(item);
    else if (!lang) unknown.push(item);
  }
  return { groups, unknown };
}

/* 换字形：同一个译本只把中文字形换成简体或繁体，不换译本（opencc-js 词组级转换，web/vendor/opencc-js）。
   cn↔tw 两个方向的词典条目都不改字数，段内位置和对齐偏移照旧。第一次用到才加载词典 */
const converters = new Map();
export function scriptConverter(script) {
  if (!['Hans', 'Hant'].includes(script)) return Promise.resolve(null);
  if (!converters.has(script)) converters.set(script, import('./vendor/opencc-js/opencc.js')
    .then(OpenCC => OpenCC.Converter(script === 'Hant' ? { from: 'cn', to: 'tw' } : { from: 'tw', to: 'cn' })));
  return converters.get(script);
}
