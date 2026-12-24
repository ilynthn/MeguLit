'use strict';
/* Words whose reading SudachiDict cannot tell from the word alone, read from the words around them (readingSource 'context').
   Run in LocalLearning.tokenize, so furigana, the speech button and lookup share the reading.

   生 (#1123, user 2026-11-24: 生に縋ろう annotated なまにすがろう, it is せいにすがろう): SudachiDict gives the lone noun 生
   its 形状詞 reading ナマ everywhere. Life (せい) is the noun taking を / に / へ (生を受ける, 生に縋る, 生への執着), or が / は / も /
   と after の (人の生は短い). Raw (なま) is 生で, 生の + noun (生の声), an order (生をもう１つ), a compound (生ビール, one token) and every other place.
   Checked on 3522 game lines with these patterns: 52 of 53 生 changes right (the order above was the one wrong).
   人気 (ひとけ): のない / の無い / の少ない / の絶えた is the presence of people (人気のない廊下); 人気がない stays にんき (not popular).
   Only these patterns: a rule that guesses more turns right readings wrong.

   Phrases (user 2026-11-26: 何時の間にか annotated なんじのあいだ, it is いつのまにか) are JMdict words; LocalLearning.dictionaryWords
   joins the tokens of any JMdict word before this runs (何時の間にか, いつの間にっ, 一寸 from 一 + 寸), so no phrase is listed here.
   何 is なに wherever it is the pronoun and nothing said with it needs なん (何を, 何か, 何、, 何その顔, 何してるの, 何食べる): see saidNan.
   SudachiDict reads the pronoun ナン everywhere. JMdict lists なにか first for 何か; a writer who means なんか writes it in kana (308,573
   lines of 11 games: なんか 2241 times, なにか 1201). 言う read ゆう by SudachiDict is いう, the reading JMdict lists first
   (って言う, と言うか); ゆう is how it is said, and a writer who means ゆう writes it in kana.
   何時 alone is いつ (when) or なんじ (what time); SudachiDict reads it イツ or ナンドキ, which is never the clock time of today.
   It is なんじ only where the time of day is plain: 今(、/は/って) 何時, 何日の / 明日の 何時, 何時？ / 何時だ。 / 何時だと思ってる,
   何時くらい, 何時に + anything but なる / も / は (何時に寝た, but 何時になったら is いつ), 何時の便 / 電車, 何時から何時まで.
   何時でも is いつ. Everything else keeps the reading SudachiDict gave (何時も, 何時か, 何時まで, 何時頃 are JMdict words read いつ…).
   Also: 彼処 アスコ is あそこ (the reading the reader knows), 矢張 ヤバリ (逆転裁判's 矢張政志) is やはり, 一寸 before たり, or の + 虫 / 光陰 / 先 / 身, is
   いっすん (一寸たりとも), 出来 シュッタイ before an ending (料理出来なくない) is でき.
   SudachiDict already reads 何処 何故 其処 此処 一寸(adverb) 兎に角 矢張り 流石 呉々も 可笑しい 出来る 所謂 暫く 勿論 成程 一体 right.
   立ち上る is たちのぼる (smoke, steam, a smell), and so SudachiDict and JMdict read it; older novels also write 立ち上がる so (私は驚いて
   立ち上った). It is たちあがる only where the subject is a person (standsUp): the nearest が / は / も before it in the sentence follows
   a person word, the verb does not modify a noun (彼は立ち上る煙を見た) and does not go on to rise or vanish (立ち上って消えてゆく).
   All 43 game lines with it stay たちのぼる, 4 of the 5 in novels become たちあがる (the fifth has a katakana name SudachiDict does not know).
   Checked on 10083 lines from 54 games (E:\MeguLit\data\original-text, every line with one of these words, 出来 lines sampled):
   263 tokens changed, none wrong (間→ま 7, 何時→なんじ 137, 何時→いつ 1, 矢張 112, 彼処 4, 一寸 1, 出来 1); the details are in
   validation/context-reading.test.cjs. */
const kanaOf = s => [...String(s || '')].map(c => { const n = c.codePointAt(0); return n >= 0x30a1 && n <= 0x30f6 ? String.fromCodePoint(n - 0x60) : c; }).join('');
const touches = (a, b) => !!a && !!b && (!Number.isInteger(a.end) || !Number.isInteger(b.start) || a.end === b.start);
const surf = t => String(t?.surface || '');
const fixed = t => !t || typeof t.surface !== 'string' || t.readingSource === 'name' || t.readingSource === 'number' || t.readingSource === 'game';

/* 何 stays なん:
   - before a counter or a noun (何匹, 何種類; 何色 is a word of its own), also where SudachiDict takes the counter for a verb (何｜回し｜た,
     何｜発し｜た) or an adjective (何クール), and in 何か国語;
   - before a particle or an ending that starts with t / d / n (何で, 何だ, 何の, 何と, 何つった), before じゃ, や, っす, す, っつう and the
     particles ぞ, ば, ばい (何じゃそりゃ, 何やねん, 何やそれ, 何すか, 何ぞ), in either kana (何スか, 何ンだ);
   - before だ, です, な after a pause (何……だと, 何、ですって), and 何……でもない;
   - as a digit (3対何, 十何; not after a count: 三人何を話してた).
   何やんだ and 何やろう are 何(を)やる.
   何やかや is なにやかや. Everything else (か, を, a verb, an adjective, an adverb, a mark, the end of the line) follows なに. */
const WORDS = new Set(['動詞', '形容詞', '形状詞', '副詞', '連体詞', '代名詞', '接続詞', '補助記号']);
const PAUSE = /^[…‥．.―—─ー～〜、，,。っッ\s]*$/; // SudachiDict splits … into three tokens, two of them empty
function saidNan(tokens, i) {
  const at = k => touches(tokens[k - 1], tokens[k]) ? tokens[k] : null, prev = i > 0 && at(i) ? tokens[i - 1] : null;
  if (/^(?:対|[0-9０-９一二三四五六七八九十百千]+)$/.test(surf(prev))) return true;
  const next = at(i + 1);
  if (!next) return false;
  const [kind] = next.grammar || [], n = kanaOf(surf(next)), after = kanaOf(surf(at(i + 2)));
  if (PAUSE.test(surf(next))) {
    let k = i + 1;
    while (at(k) && PAUSE.test(surf(tokens[k]))) k++;
    const said = kanaOf(surf(at(k)));
    if (said === 'で' && kanaOf(surf(at(k + 1))) === 'も') return /^(?:な|無|ね[えぇ])/.test(kanaOf(surf(at(k + 2))));
    return at(k)?.grammar?.[0] === '助動詞' && /^(?:だ|で|な$)/.test(said);
  }
  if (/^(?:回[しせ]|点し|着し|発[しす]|倍す)/.test(n) || n === 'くーる') return true;
  // なのっ, のっ, だーっ, じゃぁ, やとっ: an ending drawn out or cut short, which SudachiDict takes for a verb, an adverb or a conjunction
  if (/^(?:な?のっ|だー|じゃ|やとっ)/.test(n)) return true;
  if (WORDS.has(kind)) return false;
  if (!['助詞', '助動詞', '感動詞'].includes(kind)) return n !== 'さ';
  if (n === 'か') return after === '国語' && surf(at(i + 3)) !== 'の';
  if (/^か[国月所条]/.test(n) || /^[たちつてとだぢづでどなにぬねのん]/.test(n)) return true;
  if (/^(?:じゃ|っ[すつち]|ぞ$|ばい?$)/.test(n)) return true;
  if (n === 'す') return after === 'か' || after === 'よ';
  if (n === 'やろう' || n === 'や' && after === 'ん' && kanaOf(surf(at(i + 3))) === 'だ') return false;
  return /^や/.test(n) && (kind === '助動詞' || n === 'や') && !/^か/.test(after);
}

const RULES = [
  { surface: '生', from: 'なま', to: 'せい', when: (prev, next, after) => {
    const n = surf(next);
    /* an order is beer: 生をもう１つ, 生を一つ, 生をください */
    if (n === 'を' && /^(?:もう|一つ|ひとつ|二つ|ふたつ|[0-9０-９一二三]|ください|下さい|お願い|頼)/.test(surf(after))) return false;
    if (['を', 'に', 'へ'].includes(n)) return true;
    return ['が', 'は', 'も', 'と'].includes(n) && surf(prev) === 'の';
  } },
  { surface: '人気', from: 'にんき', to: 'ひとけ', when: (prev, next, after) =>
    surf(next) === 'の' && /^(?:な[いくかけ]|無[いくかけし]|少な|絶え|途絶え)/.test(surf(after)) },
  { surface: '彼処', from: 'あすこ', to: 'あそこ', alone: true, when: () => true },
  { surface: '矢張', from: 'やばり', to: 'やはり', alone: true, when: () => true },
  { surface: '一寸', from: 'ちょっと', to: 'いっすん', when: (prev, next, after) => surf(next) === 'たり' || (surf(next) === 'の' && /^(?:虫|光陰|先|身)/.test(surf(after))) },
  { surface: '出来', from: 'しゅったい', to: 'でき', when: (prev, next) => /^[なずまたてるれよそ]/.test(surf(next)) },
  { surface: '何', from: 'なん', to: 'なに', pitch: [1], alone: true, when: (prev, next, after, tokens, i) => tokens[i].grammar?.[0] === '代名詞' && !saidNan(tokens, i) },
  { surface: '言う', from: 'ゆう', to: 'いう', alone: true, when: () => true },
];

const DAYS = new Set(['何日', '明日', '今日', '昨日', '明後日', '今夜', '今晩']);
const RIDES = new Set(['便', '飛行機', '電車', '列車', 'バス', '新幹線']);
const ITSU = /^何時(?:か|まで|までも|頃|ごろ)?$/;

/* なんじ or いつ for 何時 (or a JMdict word starting with it) at i, '' where the words around do not tell */
function whatTime(tokens, i) {
  const token = tokens[i], next = tokens[i + 1], after = tokens[i + 2];
  const n = touches(token, next) ? surf(next) : '', a = n && touches(next, after) ? surf(after) : '';
  if (n === 'で' && a === 'も') return 'いつ';
  /* 今 何時, 今、何時, 今は何時, 今って、何時 */
  let k = i - 1, skipped = 0;
  while (k >= 0 && skipped < 2 && touches(tokens[k], tokens[k + 1]) && ['、', '，', ',', 'は', 'って'].includes(surf(tokens[k]))) { k--; skipped++; }
  const before = k >= 0 && touches(tokens[k], tokens[k + 1]) ? surf(tokens[k]) : '';
  if (before === '今' || before === 'いま') return 'なんじ';
  const p1 = i > 0 && touches(tokens[i - 1], token) ? surf(tokens[i - 1]) : '', p2 = p1 && i > 1 && touches(tokens[i - 2], tokens[i - 1]) ? surf(tokens[i - 2]) : '';
  if (p1 === 'の' && DAYS.has(p2)) return 'なんじ';
  if (p1 === 'から' && p2.startsWith('何時')) return 'なんじ';
  if (n === 'から' && a.startsWith('何時')) return 'なんじ';
  if (surf(token) !== '何時') return '';
  if (/^[？?！!ぃィー]/.test(n)) return 'なんじ';
  if (n === 'だ' && (!a || ['と', 'よ', 'っけ'].includes(a) || /^[？?！!。」…‥、]/.test(a))) return 'なんじ';
  if (['くらい', 'ぐらい', '位'].includes(n)) return 'なんじ';
  if (n === 'に' && a && !/^(?:な|も|は)/.test(a)) return 'なんじ';
  if (n === 'の' && RIDES.has(a)) return 'なんじ';
  /* ナンドキ is SudachiDict's noun 何時, the time; as 何時なの / 何時なんだ / 何時だろ it is the clock (何時だろうが is whenever) */
  if (kanaOf(token.reading) === 'なんどき' && (n === 'な' && /^[のん]/.test(a) || /^だろ/.test(n) && a !== 'が')) return 'なんじ';
  return '';
}

const RISE = /^立ち?上[らりるれろっつ]/;
const PERSON = /(?:さん|ちゃん|くん|君|様|氏|殿|先生|たち|達|[人男女者子娘父母兄姉弟妹])$/;
function isPerson(token) {
  const g = token?.grammar || [];
  if (g[0] === '代名詞') return !/^[こそあど此其何]/.test(surf(token)) || surf(token) === 'あなた';
  return token?.readingSource === 'name' || g[2] === '人名' || ['名詞', '接尾辞'].includes(g[0]) && PERSON.test(surf(token));
}
function standsUp(tokens, i) {
  const next = tokens[i + 1], after = tokens[i + 2];
  if (surf(tokens[i]).endsWith('る') && ['名詞', '接頭辞', '代名詞'].includes(next?.grammar?.[0])) return false;
  if (/^[てで]$/.test(surf(next)) && /^(?:消|く|来|き|ゆ|行|い[くきっ])/.test(surf(after))) return false;
  if (surf(tokens[i - 1]) === 'の') return false;
  for (let k = i - 1; k > 0; k--) {
    if (/^[。！？!?」』]/.test(surf(tokens[k]))) return false;
    if (['が', 'は', 'も'].includes(surf(tokens[k])) && tokens[k].grammar?.[0] === '助詞' && /名詞|接尾辞/.test(tokens[k - 1].grammar?.[0] || '')) return isPerson(tokens[k - 1]);
  }
  return false;
}

function contextReadings(tokens) {
  if (!Array.isArray(tokens)) return tokens;
  const out = tokens.slice();
  /* the UniDic accent belonged to the old reading; speech estimates the new one */
  const set = (i, reading, pitch = []) => { if (kanaOf(out[i].reading) !== reading) out[i] = { ...out[i], reading, readingSource: 'context', pitch, lexeme: null, reading_ambiguous: false }; };
  for (let i = 0; i < out.length; i++) {
    const token = out[i];
    if (fixed(token) || token.readingSource === 'context') continue;
    if (ITSU.test(token.surface)) {
      const said = kanaOf(token.reading), stem = ['なんどき', 'なんじ', 'いつ'].find(r => said.startsWith(r))?.length ?? -1;
      const to = stem < 0 ? '' : whatTime(out, i);
      if (to) set(i, to + said.slice(stem));
      continue;
    }
    if (RISE.test(token.surface) && kanaOf(token.reading).startsWith('たちのぼ') && standsUp(out, i)) {
      set(i, 'たちあが' + kanaOf(token.reading).slice(4));
      out[i] = { ...out[i], base_form: '立ち上がる', normalized: '立ち上がる' };
      continue;
    }
    const rule = RULES.find(r => r.surface === token.surface && kanaOf(token.reading) === r.from);
    if (!rule) continue;
    const prev = out[i - 1], next = out[i + 1], after = out[i + 2];
    if (!rule.alone && (!touches(token, next) || (after && !touches(next, after) && rule.surface === '人気'))) continue;
    if (!rule.when(prev && touches(prev, token) ? prev : null, next, after, out, i)) continue;
    set(i, rule.to, rule.pitch);
  }
  return out;
}

module.exports = { contextReadings };
