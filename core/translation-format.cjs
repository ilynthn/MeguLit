// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
function normalizeTranslation(value){
 return typeof value==='string'?value.replace(/\\r\\n|\\n|<br\s*\/?>/gi,'\n'):value;
}

// A script can split one speaker's opening and closing quote across two separate clicks.
const dialoguePairs = {'「':'」', '『':'』'};
const dialogueOpen = {'」':'「', '』':'『'};
function dialogueQuotes(value, source) {
 if (typeof value !== 'string' || !value.includes('"') || typeof source !== 'string') return value;
 const ja = source.trim(), open = ja[0], close = ja.at(-1), inside = ja.slice(1, -1);
 const hasOpen = dialoguePairs[open] && !inside.includes(dialoguePairs[open]);
 const hasClose = dialogueOpen[close] && !inside.includes(dialogueOpen[close]);
 if (hasOpen) value = value.replace(/^(\s*)"/u, '$1' + (hasClose && value.trimEnd().endsWith('”') ? '“' : open));
 if (hasClose) value = value.replace(/"(\s*)$/u, (hasOpen && value.trimStart().startsWith('“') ? '”' : close) + '$1');
 return value;
}

// #1128: ignore differences caused by spacing, quote brackets or a nearly identical drawn copy.
const sentenceKey = value => String(value || '').replace(/[\s　​「」『』“”"]/g, '');
const pairs = text => {
 const chars = [...text], out = new Set();
 for (let i = 1; i < chars.length; i++) out.add(chars[i - 1] + chars[i]);
 return out;
};
function sameSentence(a, b) {
 const x = sentenceKey(a), y = sentenceKey(b);
 if (!x || !y) return false;
 if (x === y) return true;
 if ([...x].length < 4 || [...y].length < 4) return false;
 const p = pairs(x), q = pairs(y);
 const shared = [...p].filter(pair => q.has(pair)).length;
 return shared >= 0.85 * Math.max(p.size, q.size);
}

const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const han = /\p{Script=Han}/u;
const bodyOf = text => text.normalize('NFKC').replace(/[\p{P}\p{S}\p{Z}\p{C}]/gu, '');
const wordApostrophes = /(?<=\p{Script=Latin})['’](?=\p{Script=Latin})/gu;
const quotes = /「[^」]*」|『[^』]*』|〈[^〉]*〉|《[^》]*》|“[^”]*”|‘[^’]*’|"[^"]*"|(?<!\p{Script=Latin})'[^']*'(?!\p{Script=Latin})/gu;
// Kana gives a reliable signal for an echo. Identical kanji-only names and words can be valid in Chinese.
function untranslatedJapanese(translation, source, target = 'zh') {
 const output = bodyOf(translation), input = bodyOf(source);
 if (!output.match(kana)) return target === 'en' && output === input && han.test(input);
 if (input.match(kana) && sameSentence(output, input)) return true;
 // An apostrophe in a Latin word (e.g. don't) is not a quotation mark.
 const outside = translation.replace(wordApostrophes, '').replace(quotes, '');
 const body = bodyOf(/\p{L}/u.test(outside) ? outside : translation);
 const count = (body.match(kana) || []).length;
 const length = [...body].length;
 return count > 0 && (count === length || count >= 2 && count / length >= 0.25);
}

// These endpoints take exactly one source. An indexed reply must belong to that slot.
function singleResult(rows) {
 if (!Array.isArray(rows) || rows.length !== 1) return undefined;
 const row = rows[0];
 return row?.index === undefined || row.index === 0 ? row : undefined;
}

module.exports={normalizeTranslation,dialogueQuotes,sentenceKey,sameSentence,untranslatedJapanese,singleResult};
