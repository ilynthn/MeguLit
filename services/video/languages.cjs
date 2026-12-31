// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 一条字幕或音轨是哪种语言：先看它自己的语言标记，再看名字，都没有就看文字。只到语言（ja、en、zh），不分地区。 */
const OTHERS = { chi: 'zh', chs: 'zh', cht: 'zh', cmn: 'zh', jp: 'ja', fre: 'fr', ger: 'de', dut: 'nl', cze: 'cs', gre: 'el', rum: 'ro', per: 'fa', may: 'ms', ice: 'is', slo: 'sk' };
const NAMES = [
  ['ja', /(^|[._\-\s([])(ja|jpn|jp|japanese|日本語|日文|日语|日語)([._\-\s)\]]|$)/i],
  ['zh', /(^|[._\-\s([])(zh|zh-?[a-z]+|chi|chs|cht|sc|tc|chinese|中文|简体|簡體|繁體|繁体|简中|繁中|国语|國語|汉语|粤语)([._\-\s)\]]|$)/i],
  ['en', /(^|[._\-\s([])(en|eng|english|英语|英文|英語)([._\-\s)\]]|$)/i],
  ['ko', /(^|[._\-\s([])(ko|kor|korean|한국어|韩语|韓語|韓国語)([._\-\s)\]]|$)/i]
];
function tongue({ language = '', label = '', name = '' } = {}) {
  const tag = String(language).trim().replaceAll('_', '-').toLowerCase(), first = tag.split('-')[0];
  if (first && !['und', 'mul', 'zxx', 'mis'].includes(first)) {
    if (OTHERS[first]) return OTHERS[first];
    try { const found = new Intl.Locale(tag).maximize().language; if (/^[a-z]{2,3}$/.test(found)) return OTHERS[found] || found; } catch { /* 标记写坏了就看名字 */ }
  }
  return NAMES.find(([, match]) => match.test(label || name))?.[0] || '';
}

const KANA = /[\u3041-\u3096\u30a1-\u30fa]/, HANGUL = /\p{Script=Hangul}/u, HAN = /\p{Script=Han}/u, LATIN = /\p{Script=Latin}/u;
const script = text => KANA.test(text) ? 'kana' : HANGUL.test(text) ? 'hangul' : HAN.test(text) ? 'han' : LATIN.test(text) ? 'latin' : /\p{L}/u.test(text) ? 'other' : '';
const COMMON = {
  en: /\b(the|you|and|is|it|what|that|to|of|i'm|don't|are|this|have|was)\b/gi, es: /\b(que|de|no|es|la|el|los|está|por|una|qué|para)\b/gi, fr: /\b(je|vous|pas|est|que|les|une|c'est|dans|pour|nous|ça)\b/gi,
  de: /\b(ich|nicht|das|ist|und|sie|der|die|wir|ein|mit|zu)\b/gi, it: /\b(che|non|di|è|sono|per|una|il|mi|questo|cosa|ho)\b/gi, pt: /\b(que|não|você|é|uma|para|eu|com|isso|está|um|ele)\b/gi
};
const OWN = [['ru', /\p{Script=Cyrillic}/u], ['th', /\p{Script=Thai}/u], ['ar', /\p{Script=Arabic}/u], ['he', /\p{Script=Hebrew}/u], ['el', /\p{Script=Greek}/u], ['hi', /\p{Script=Devanagari}/u]];
/* lines：一条轨里的文字。日文三成以上的行有假名就算（纯汉字的短句很多） */
function judge(lines) {
  const counts = {};
  for (const line of lines) { const one = script(line); if (one) counts[one] = (counts[one] || 0) + 1; }
  const { kana = 0, hangul = 0, han = 0, latin = 0, other = 0 } = counts;
  if (kana && kana >= (kana + han) * 0.3 && kana + han >= latin * 0.3) return 'ja';
  if (hangul && hangul >= (hangul + latin + han) * 0.3) return 'ko';
  if (han && han >= latin * 0.3) return 'zh';
  const text = lines.join('\n');
  if (other > latin) return OWN.find(([, match]) => match.test(text))?.[0] || '';
  const [best] = Object.entries(COMMON).map(([tag, words]) => [tag, (text.match(words) || []).length]).sort((a, b) => b[1] - a[1]);
  return latin && best[1] ? best[0] : '';
}
module.exports = { tongue, judge, script };
