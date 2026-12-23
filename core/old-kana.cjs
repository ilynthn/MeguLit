// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Lines written in historical kana (青空文庫 novels, some games): 云はれた, 答へた, 思ひ出した, 立つて, 用ゐる.
   SudachiDict reads some of them as classical verbs (答ふ コタヘ, 云ふ イハ), which JMdict does not list, and cuts the rest
   (立ち上つた: 立ち / 上 カミ / つ / た). The words are the modern ones, so the line is read again with those kana in modern
   spelling. Every replacement is one character for one character: the positions stay, and the surfaces come back from the text
   as written; token.modern keeps the modern spelling, for the dictionary.

   Only a kana inside or at the end of a word that has kanji is replaced, and only where the first reading says it is old:
   - は行 after the kanji of a word: SudachiDict inflects it in ハ行 (云は, 答へ, 思ふ), or reads that kana as わ行 (思ひ出 オモイデ);
   - ひ / ふ / へ between two kanji of a verb (思ひ出す, 食ひ止める);
   - ゐ / ゑ in such a word, or cut from it (植 / ゑ / る; ゐ only in 用ゐる and 率ゐる, the verbs that have it: 人ゐる is two words);
   - a lone つ between a kanji and た / て, which must then be read as the っ of a verb (賣つて, 立ち上つた). 保つため, 経つたび and
     三つたたいて never get here: 保つ, 経つ and 三つ are one token. */
const KANJI = /[\p{Script=Han}々]/u;
const HA = { は: 'わ', ひ: 'い', ふ: 'う', へ: 'え', ほ: 'お' }, WI = { ゐ: 'い', ゑ: 'え' };
const NUMERAL = /[一二三四五六七八九十百千万幾]$/u;
const hira = s => String(s || '').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));

/* the は行 kana of a word that its reading says as わ行: 思ひ出 おもいで → [1]; a は at the end is the particle, still written so (或いは, 又は) */
function saidAsWa(chars, reading) {
  const at = chars.map((c, i) => i).filter(i => i > 0 && HA[chars[i]] && !(chars[i] === 'は' && i === chars.length - 1));
  if (!at.length || !/^[\p{Script=Han}々ぁ-ゖ]+$/u.test(chars.join(''))) return [];
  const spelled = modern => new RegExp('^' + chars.map((c, i) => KANJI.test(c) ? '.+' : modern && at.includes(i) ? HA[c] : c).join('') + '$', 'u');
  return !spelled(false).test(reading) && spelled(true).test(reading) ? at : [];
}

/* code point index → modern kana; refused: positions a second reading did not confirm */
function changes(text, tokens, refused) {
  const chars = [...text], map = new Map();
  tokens.forEach((t, k) => {
    if (!t || !Number.isInteger(t.start) || !Number.isInteger(t.end)) return;
    const own = chars.slice(t.start, t.end), prev = tokens[k - 1], next = tokens[k + 1], last = own.length - 1;
    if (KANJI.test(own.join('')) && own.length > 1) {
      own.forEach((c, i) => { if (i && WI[c]) map.set(t.start + i, WI[c]); });
      if (t.pos === '動詞') own.forEach((c, i) => { if (/[ひふへ]/.test(c) && KANJI.test(own[i - 1] || '') && KANJI.test(own[i + 1] || '')) map.set(t.start + i, HA[c]); });
      if (/ハ行/.test(t.grammar?.[4] || '') && last > 0 && HA[own[last]]) map.set(t.start + last, HA[own[last]]);
      else for (const i of saidAsWa(own, hira(t.reading))) map.set(t.start + i, HA[own[i]]);
    }
    if (prev?.end === t.start && (own[0] === 'ゑ' && KANJI.test(chars[t.start - 1]) || own[0] === 'ゐ' && /[用率]/.test(chars[t.start - 1]))) map.set(t.start, WI[own[0]]);
    const before = chars[t.end - 2] || '', after = next?.start === t.end ? next.surface : '';
    const lone = own.length === 1 && prev?.end === t.start, ending = t.pos === '動詞' && own.length > 1;
    if (own[last] === 'つ' && (lone || ending) && KANJI.test(before) && !NUMERAL.test(before) && /^(?:た|て|たり|たら)$/.test(after)) map.set(t.end - 1, 'っ');
  });
  for (const i of refused) map.delete(i);
  return map;
}

const covers = (tokens, i) => tokens.find(t => t.start <= i && i < t.end);
const written = (t, chars) => Number.isInteger(t.start) && Number.isInteger(t.end) ? { ...t, surface: chars.slice(t.start, t.end).join('') } : t;

/* tokens of text as SudachiDict gives them; read(line) reads another line the same way */
async function modernTokens(text, tokens, read) {
  if (!Array.isArray(tokens) || !/[はひふへほつゐゑ]/.test(text)) return tokens;
  const chars = [...text], refused = new Set();
  for (let round = 0; round < 2; round++) {
    const map = changes(text, tokens, refused);
    if (!map.size) return tokens;
    const again = await read(chars.map((c, i) => map.get(i) || c).join(''));
    const wrong = [...map].filter(([i, c]) => c === 'っ' && !(t => t?.pos === '動詞' && t.end === i + 1 && /促音便/.test(t.grammar?.[5] || ''))(covers(again, i)));
    if (!wrong.length) return again.map(t => {
      const own = written(t, chars);
      return own.surface === t.surface ? t : { ...own, modern: t.surface, ...(t.subtokens ? { subtokens: t.subtokens.map(p => written(p, chars)) } : {}) };
    });
    for (const [i] of wrong) refused.add(i);
  }
  return tokens;
}

module.exports = { modernTokens };
