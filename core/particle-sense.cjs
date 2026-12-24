// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A particle has many senses and one card. Where the words around it leave no doubt, the senses it may have there head the card: 行くから待て is
   because, not from; いいな is no prohibition; 〜と思う is no if. Where they do not (子供でもいい, 彼と本を読む) the order of the dictionary stays.
   By JMdict entry, the definitions that say so, in Chinese and in English. */
const SENSES = {
  と: [1008490, { with: [/^与.*一起/, /^with$/], quote: [/表示引用/, /^used for quoting/] }],
  から: [1002980, { because: [/^因为/, /^because$/], after: [/^自从/, /^after$/] }],
  の: [1469800, { thing: [/名词化/, /^nominalizes/], ask: [/表示疑问/, /^indicates question/], end: [/^表示(?:确定的结论|感情|疑问)/, /^indicates (?:a confident|emotional|question)/] }],
  が: [2028930, { but: [/^但是|引言|缓和/, /^(?:but|however|\(and\) yet|though|although|while)$|introductory|softens/] }],
  では: [1008450, { at: [/^在；于/, /^(?:at|in)$/] }],
  な: [2029110, { ask: [/^（接动词连用形/, /^do$/], call: [/^喂；/, /^(?:hey|listen|look|say)$/], say: [/^（句末/, /^(?:I tell you!|you know|wow|ooh|right\?|.*n't (?:it|you|you think)\?)$/] }],
  さ: [2029120, { say: [/断定/, /assertion/], come: [/^来；/, /^come/] }],
};
/* what is said, thought or written; after a noun only the first of them, as 彼と考える may be thinking together */
const NAMED = /^(?:思う|言う|呼ぶ|名乗る)$/;
const SAID = /^(?:思う|言う|呼ぶ|名乗る|聞く|考える|書く|叫ぶ|答える|感じる|信じる|呟く)$/;
/* what takes two: 友達と話す, 彼と結婚する */
const TOGETHER = /^(?:一緒|いっしょ|同じ|おなじ)$/, DONE_WITH = /^(?:話す|会う|遊ぶ|付き合う|暮らす|別れる|出会う|戦う|踊る|帰る|歩く)$/, SHARED = /^(?:結婚|喧嘩|デート|会話|相談|握手)$/;
const BETWEEN = /^(?:会話|関係|仲|喧嘩|デート|結婚|時間|出会い|思い出|別れ|戦い|違い|生活|暮らし)$/; // 友達との会話; 絶対との約束 is what was promised
const ABOUT = /^(?:噂|名|名前|説|報告)$/; // 犯人は俺との噂
const WHEN = /^(?:聞く|考える|書く|叫ぶ|答える|感じる|呟く)$/; // 目を閉じると感じる: when
const SOUND = /々$|^(?:自然|不思議|っこ|[^さく]ん)$|^(.{2,})\1$/u; // 意気揚々と, トタトタと, がんと, まっこと
const is = (t, ...kinds) => kinds.includes(t?.grammar?.[0]);
const mark = t => !t || is(t, '補助記号', '空白');
const closes = t => /^終止形/.test(t?.grammar?.[5]);
/* a verb, or what is inflected as one: 怖がる, 食べている, 嘘を吐く, of which SudachiDict makes a noun */
const verbal = t => is(t, '動詞') || t?.grammar?.[1] === '動詞的' || is(t, '助動詞') && !/^助動詞-(?!レル)/.test(t.grammar[4]) || is(t, '名詞') && /を/.test(t.surface);
/* a sentence may end here, and が and から join it to the next: not 治りが早い, 奥深くから, 慌てようから, nor the す of ありすが, the ず of 恥知らずが and the ん of 佐藤さんが, read as endings */
/* many names and things in kana are cut as a verb (のぞむ, たける, くない, おいた); in kana only everyday verbs, adjectives and だ, です, ます are sure */
const KANA = /^(?:いる|ある|する|やる|できる|わかる|なる|くれる|もらう|いく|くる|しまう)$/;
const sure = (p, before) => /\p{Script=Han}/u.test(before.surface) || is(p, '形容詞') || before.parts.some(t => /^助動詞-(?:ダ|デス|マス|タイ|レル)$/.test(t.grammar?.[4])) || KANA.test(before.parts[0].base_form);
const joins = (p, before) => closes(p) && sure(p, before) && before.surface !== 'くない' && !/さん$/.test(before.surface) && !/^[すず]$/.test(p.surface);
const WHICH = /^(?:何|なに|なん|どこ|どう|どれ|どっち|どの|どんな|誰|だれ|いつ|なぜ|何故)$/;
/* 何してるの。 asks; 何か言ったの。, 誰も来ないの。, なんでもないの。 and どこで売っているかわからないの。 do not */
const asks = said => {
  const words = said.slice(said.findLastIndex(mark) + 1).flatMap(t => t.parts), k = words.findIndex(t => WHICH.test(t.surface)), text = words.slice(k).map(t => t.surface).join('');
  if (k < 0 || /^..?だって(?!言|いう)/u.test(text)) return false; // いつだってしてあげたいの
  const why = /^(?:どうして|なんで|なぜ)(?!も)/.test(text); // どうして誰も来ないの。
  return !words.slice(k + 1).some(t => is(t, '助詞') && (/^(?:か|やら)$/.test(t.surface) || t.surface === 'も' && !why));
};

/* which senses, from the words around; '' keeps the order of the dictionary */
function particleSense(word, said, rest) {
  const before = said.at(-1), p = before?.parts.at(-1), [after, next] = rest, then = after?.surface || '';
  const opens = !p || /^[「『（(。！？!?―]$/.test(p.surface), ends = /^(?:[。！!」』]|)$/.test(then);
  switch (word.surface) {
    case 'と': {
      if (/^思わず/.test(then) || next?.surface === '存分') return ''; // 彼を見ると思わず笑う
      const noun = is(p, '名詞', '代名詞', '接尾辞'), does = then === 'しか' ? next : after, verb = does?.normalized;
      if (noun ? NAMED.test(verb) : !is(p, '副詞') && p?.grammar?.[1] !== 'タリ' && SAID.test(verb) && !(WHEN.test(verb) && closes(p) && (verbal(p) || p.normalized === 'ない' || /(?:な[いかく]|ません|しま[うっ])/.test(does.surface)))) return 'quote'; // but はっきりと言う, 淡々と答える, 聞かれると答える
      if (!noun || /数詞/.test(p.grammar.join()) || SOUND.test(p.surface) || before.surface === said.at(-2)?.surface) return ''; // 何度と; はむ｜はむと
      if (TOGETHER.test(does?.surface) || DONE_WITH.test(verb) || SHARED.test(after?.suru_noun?.surface) || is(p, '代名詞') && after?.suru_noun?.surface === '約束') return 'with'; // 結婚する is one word
      return then === 'の' && !ABOUT.test(next?.surface) && (is(p, '代名詞') || p.grammar[1] === '固有名詞' || /(?:さん|くん|たち|^様|達)$/.test(p.surface) || BETWEEN.test(next?.surface)) ? 'with' : ''; // 天才との噂; 彼と映画 and 俺と妹 may be with or and
    }
    case 'から': return joins(p, before) || is(p, '助動詞') && /^意志推量形/.test(p.grammar[5]) ? 'because' : p?.grammar?.[1] === '接続助詞' ? 'after' : '';
    case 'の':
      if (!is(p, '動詞', '形容詞', '助動詞')) return '';
      if (/^[はがをも]$/.test(then)) return 'thing';
      return /^[！!]*[？?]/.test(rest.map(t => t.surface).join('')) || ends && asks(said) ? 'ask' : ends && !/^(?:若い|いう)$/.test(p.base_form) ? 'end' : ''; // 預かってるの、渡そうか; 若いの is a man, こういうの a thing
    case 'が': return word.parts[0].grammar[1] === '接続助詞' && joins(p, before) && !is(after, '名詞', '代名詞') && !/^(?:[良い]い|よかろう|[！!])/.test(then) ? 'but' : ''; // 相まみえるが宿命, 行こうが行くまいが, 行くがいい, 言われるがまま, この出来そこないが！
    case 'では': return /^(?:[こど]こ|あそこ)$/.test(p?.surface) || p?.grammar?.[2] === '地名' ? 'at' : '';
    case 'さ':
      if (opens) return then === '、' && next && !/^[さサ]/.test(next.reading) ? 'come' : ''; // さ、さっき; さ、佐藤さん
      return closes(p) && ends ? 'say' : ''; // それがさ、
  }
  if (!/^な[ぁあー]*$/.test(word.surface)) return '';
  if (!is(word.parts[0], '助詞', '感動詞') || /^(?:[にい][ぃっ]*|ちゃん)$/.test(then)) return ''; // 綺麗な｜ありす; なーに, なーちゃん
  if (opens) return word.surface !== 'な' ? 'call' : ''; // な、なんで
  if (mark(p) || /^(?:な+|け?ん|す|ず|そう)$/.test(p.surface) || /(?:言う|こく)$/.test(before.surface)) return ''; // なななな、なんで; ふ、ざ…けんな; 暴れんな; 急がすな; 遠慮もせずな; 嬉しそうな……; そう言うな is one word
  if (!verbal(p)) return 'say';
  return /^連用形/.test(p.grammar[5]) && !/ん$/.test(p.surface) && ends && p.normalized !== '出来る' ? 'ask' : ''; // 行きな, but よこしな｜さい, がまんできな……; 行くな, 裏切んな and 来るなぁ forbid, or 行くなぁ wonders
}
function withSense(word, said, rest) {
  const kind = particleSense(word, said, rest);
  if (!kind) return word;
  const [id, senses] = SENSES[/^な/.test(word.surface) ? 'な' : word.surface];
  return { ...word, sense: { id, said: senses[kind] } };
}
/* the definitions with those of the sense first, the others in their order; the parts of speech written on a definition go with it */
function senseFirst(entry, sense, language) {
  if (sense?.id !== entry.id) return entry;
  const said = sense.said[language === 'en' ? 1 : 0], all = entry.definitions.map((text, i) => ({ text, sense: entry.senses?.[i], rank: said.test(text) ? 0 : 1 })).sort((a, b) => a.rank - b.rank);
  return { ...entry, definitions: all.map(d => d.text), ...(entry.senses ? { senses: all.map(d => d.sense) } : {}) };
}
module.exports = { withSense, senseFirst };
