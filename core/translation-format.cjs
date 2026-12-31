// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
function normalizeTranslation(value){
 return typeof value==='string'?value.replace(/\\r\\n|\\n|<br\s*\/?>/gi,'\n'):value;
}

// Some chat models put the draft and a correction in message.content itself.
// Never infer a final answer from length, language or the last paragraph.
const reasoningTag=/<\/?(?:think|thinking|analysis|reasoning)>/i;
const selfCorrection=/\bI (?:must|should|need to|have to) (?:only )?(?:output|return|provide|give) (?:only )?(?:the )?(?:final )?translation\b/i;
const reasoningHeader=/^[ \t]*(?:\*\*)?(?:analysis|reasoning|thinking|思考过程|翻译思路)[:：]/im;
const finalHeader=/(?:^|\n|[.!?。]\s+)[ \t]*(?:\*\*)?(?:(?:correct|final) (?:output|translation|answer)|最终译文|最终翻译)[:：](?:\*\*)?\s*/gi;
const explanation=/(?:^|\n)[ \t]*(?:\*\*)?(?:explanation|translation notes?|译文说明|翻译说明|解释)[:：]/i;
// A single heading can be game text. Only treat paired model sections,
// explicit reasoning tags or a translator's self-correction as commentary.
function hasModelCommentary(value){
 return typeof value==='string'&&(reasoningTag.test(value)||selfCorrection.test(value)||
  ((reasoningHeader.test(value)||explanation.test(value))&&value.search(finalHeader)>=0));
}
function modelTranslation(value){
 if(!hasModelCommentary(value))return value;
 let text=value;
 if(reasoningTag.test(text)){
  text=text.replace(/<(think|thinking|analysis|reasoning)>[\s\S]*?<\/\1>/gi,'').trim();
  if(reasoningTag.test(text))return ''; // incomplete or mismatched block
  if(!hasModelCommentary(text))return text;
 }
 const header=Array.from(text.matchAll(finalHeader)).at(-1);
 if(header)text=text.slice(header.index+header[0].length).trim();
 if(selfCorrection.test(text)||reasoningHeader.test(text))return '';
 const note=text.search(explanation);
 return note<0?text:text.slice(0,note).trim();
}

const dialoguePairs = {'「':'」', '『':'』', '“':'”'};
const dialogueOpen = {'」':'「', '』':'『', '”':'“'};
// Match quotes inside the text before deciding whether a mark at either edge frames the dialogue.
// The other edge can be on a later click. Two separately quoted phrases have no shared outer quote.
function dialogueEdges(text) {
 const first = text[0], last = text.at(-1);
 const closer = dialoguePairs[first], opener = dialogueOpen[last];
 if (!closer && !opener) return {open:'', close:''};
 const unmatched = [];
 for (const mark of text.slice(1, -1)) {
  if (dialogueOpen[mark] && unmatched.at(-1) === dialogueOpen[mark]) unmatched.pop();
  else if (dialogueOpen[mark] || dialoguePairs[mark]) unmatched.push(mark);
 }
 return {open:closer && !unmatched.includes(closer) ? first : '',
         close:opener && !unmatched.includes(opener) ? last : ''};
}

function dialogueQuotes(value, source) {
 if (typeof value !== 'string' || !value.includes('"') || typeof source !== 'string') return value;
 const ja = source.trim(), {open, close} = dialogueEdges(ja);
 const hasOpen = open === '「' || open === '『', hasClose = close === '」' || close === '』';
 // A number can end in an inch mark when the translation omits the dialogue quotes.
 const inchMark = hasClose && /\p{Nd}\s*"\s*$/u.test(value) && !/^\s*["「『“]/u.test(value) &&
  /インチ|吋|(?:^|[^a-z])inch(?:es)?\b|[0-9]\s*["″]/iu.test(ja.normalize('NFKC'));
 if (hasOpen) value = value.replace(/^(\s*)"/u, '$1' + (hasClose && value.trimEnd().endsWith('”') ? '“' : open));
 if (hasClose && !inchMark) value = value.replace(/"(\s*)$/u, (hasOpen && value.trimStart().startsWith('“') ? '”' : close) + '$1');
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
/* #2834 (9-nine-ここのつここのかここのいろ（9-nine-九次九日九重色）, DeepSeek, the reader in Chinese: the translations came out in English): a sentence with
   kana answered with English words and not one Chinese character is no Chinese translation. The words the line itself carries (names, OK,
   a title) are left out of the count. */
const latinWords = text => String(text || '').normalize('NFKC').match(/\p{Script=Latin}+(?:['’]\p{Script=Latin}+)*/gu) || [];
function englishAnswer(translation, source) {
 const output = String(translation || ''), input = String(source || '');
 if (han.test(output) || (bodyOf(input).match(kana) || []).length < 2) return false;
 const own = new Set(latinWords(input).map(w => w.toLowerCase()));
 const words = latinWords(output).filter(w => !own.has(w.toLowerCase()));
 return words.length >= 2 && words.some(w => /^\p{Ll}{2,}/u.test(w));
}
/* a line in another language than Chinese: English words, or two letters running of a script Chinese never uses */
const otherScript = /[\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Thai}\p{Script=Arabic}]{2}/u;
const foreignSentence = (translation, source) => englishAnswer(translation, source) || !han.test(String(translation || '')) && otherScript.test(String(translation || ''));
/* A script that comes with the game (its own languages, a patch, a restored Japanese edition) is Chinese only if its lines are: an English
   edition paired with the Japanese was shown as the Chinese translation. One word alone (a name, OK) says nothing about its language,
   so such a line goes with what the script's sentences were so far. seen: that script's own {chinese, foreign}. */
function scriptForeign(translation, source, seen) {
 const text = String(translation || '');
 if (han.test(text)) { seen.chinese++; return false; }
 if (foreignSentence(text, source)) { seen.foreign++; return true; }
 return seen.foreign > seen.chinese && latinWords(text).some(w => /\p{Ll}/u.test(w));
}
// Kana gives a reliable signal for an echo. Identical kanji-only names and words can be valid in Chinese.
function untranslatedJapanese(translation, source, target = 'zh') {
 if (/^zh/.test(target) && englishAnswer(translation, source)) return true;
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

/* 2026-12-22 (TRUE REMEMBRANCE live: 「…少女の名前を尋ね／る。」 came back with a second row holding only 「.」, 「…坂道になっ／ていた。」 as
   two sentences): a Japanese row the game's box wrapped is one sentence for the translator. A break is the box's when the row before
   it is about as long as the longest one and does not end a sentence; every other break is the author's and stays. */
function joinWraps(text,ended=null){
 const rows=String(text??'').split(/\r?\n/);if(rows.length<2||!/[぀-ヿ]/.test(text))return text;
 const size=rows.map(r=>[...r.trim()].length),full=Math.max(...size);let out=rows[0];
 for(let i=1;i<rows.length;i++){const before=rows[i-1].trimEnd(),next=rows[i];
  const wrapped=(ended?ended[i-1]===true:size[i-1]>=12&&size[i-1]>=full-3)&&next.trim()&&!/[。．！？!?…―」』）】♪]$/u.test(before)&&!/^[\s　「『（【]/u.test(next);
  out=wrapped?out.trimEnd()+next:out+'\n'+next;}
 return out;
}
/* 「………」, 「……！？」: no letter and no digit in it. It reads the same in every language, so it is its own translation and no engine is asked */
const wordless=text=>!!String(text??'').trim()&&!/[\p{L}\p{N}]/u.test(String(text));
module.exports={wordless,joinWraps,normalizeTranslation,modelTranslation,hasModelCommentary,dialogueEdges,dialogueQuotes,sentenceKey,sameSentence,untranslatedJapanese,englishAnswer,foreignSentence,scriptForeign,singleResult};
