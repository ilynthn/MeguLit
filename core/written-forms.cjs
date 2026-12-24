// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Words written in ways SudachiDict has no entry for. It cuts them, and the pieces are then read one by one. Each rule here covers a way of
   writing, not a word; get(spelling) gives the JMdict entries that list it (LocalLearning.listing). Runs on SudachiDict's tokens before numbers
   and JMdict words are joined. Changed tokens say readingSource 'context', so nothing after this guesses again.

   - 々 and 〻 alone are read キゴウ, the name of a mark: 馬鹿々々しい, 毎日々々, 窓々, 各〻. They repeat what comes before (marks()); 〆 is しめ.
   - An older okurigana writes one kana more than SudachiDict's entry, whose reading already has it: 噂さ うわさ + さ, 復た また + た, 於て おいて + て,
     何んと なん + んと. The kana belongs to the word (okurigana()).
   - An adverb without its okurigana: 大に is 大いに, 確に 確かに, 頻に 頻りに; SudachiDict reads the kanji as a noun of its own, だい, かく, ひん
     (adverbs()).
   - 米 after a number is metres, 米突 too (metres()).
   Counted on 611 Aozora Bunko texts: where the book prints ruby, 589 places put right, 4 wrong (直に ちょくに, 爽々しい, 漫に). */
const { numberTokens } = require('./counter-reading.cjs');
const HAN = /\p{Script=Han}/u, KANA = /^[ぁ-ゖー]+$/u;
const kana = s => String(s || '').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
const surf = t => String(t?.surface || '');
const pos = t => t?.grammar?.[0] || t?.pos || '';
const touches = (a, b) => !!a && !!b && (!Number.isInteger(a.end) || !Number.isInteger(b.start) || a.end === b.start);
const read = (t, reading, more) => ({ ...t, reading, readingSource: 'context', pitch: [], lexeme: null, reading_ambiguous: false, ...more });
/* next goes into token, which keeps its own dictionary form: 噂 + さ is still 噂 */
const absorb = (token, next, reading) => {
  const { subtokens, ...rest } = token;
  return { ...rest, surface: token.surface + next.surface, end: next.end, reading, readingSource: 'context', reading_ambiguous: false };
};

const MARK = /^[々〻]+$/u;
/* the kana an entry may put after a kanji that is written twice without it: 浮々 浮き浮き, 惚々 惚れ惚れ */
const BETWEEN = ['き', 'れ', 'り', 'み', 'し', 'え', 'ち', 'い', 'け', 'せ', 'く', 'ら'];
const VOICED = /^[かきくけこさしすせそたちつてとはひふへほ]/;
/* One reading for a spelling: that of the common entry where it is one (永々 ながなが, not えいえい), else the one that begins as the word before the mark
   is read, else the only one. */
function reading(entries, said, tail) {
  const all = [...new Set(entries.flatMap(e => (e.readings || []).map(kana)).filter(r => r.endsWith(tail)))];
  const common = [...new Set(entries.filter(e => e.priority?.length).map(e => kana(e.readings[0])))];
  const as = said && all.find(r => r.startsWith(said));
  const found = common.length === 1 && as && !common.includes(as) && !entries.some(e => e.priority?.length && e.readings.some(r => kana(r) === as)) ? common[0] : as || (new Set(entries.map(e => kana(e.readings[0]))).size === 1 ? all[0] : common.length === 1 ? common[0] : '');
  return found ? found.slice(0, found.length - tail.length) : '';
}
/* 々 after what it repeats: as many marks as the word has kanji repeat the word (馬鹿々々, 毎日々々), one repeats a kanji (窓々). A listed word has
   its own reading (甲斐々々しい かいがい, 稍々 やや, 活々 = 活き活き いきいき). A word of two kanji or more is otherwise said twice. One kanji is only where
   the second cannot be voiced (窓々 まどまど): 城々 may be しろじろ, and 々 then has no ruby rather than a wrong one. */
function marks(tokens, get) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    let mark = tokens[i];
    if (surf(mark) === '〆') { out.push(read(mark, 'しめ')); continue; }
    if (!MARK.test(surf(mark))) { out.push(mark); continue; }
    while (MARK.test(surf(tokens[i + 1])) && touches(mark, tokens[i + 1])) mark = { ...mark, surface: mark.surface + tokens[i + 1].surface, end: tokens[++i].end };
    const count = [...mark.surface].length;
    /* 一軒々々, 三度々々: the number and its counter are still two tokens here */
    const pair = out.slice(-2), counted = count > 1 && pair.length === 2 && pair[0].grammar?.[1] === '数詞' && touches(pair[0], pair[1]) && [...surf(pair[0]) + surf(pair[1])].length === count && surf(pair[0]) + surf(pair[1]) !== '一寸' ? numberTokens(pair, true) : [];
    const before = counted.length === 1 ? { ...counted[0], end: pair[1].end } : out.at(-1), word = surf(before), next = touches(mark, tokens[i + 1]) ? surf(tokens[i + 1]) : '';
    const blank = read(mark, '');
    if (counted.length === 1 && touches(before, mark)) {
      /* 五分々々 is the word 五分五分 ごぶごぶ */
      const twin = reading(get(word + word), '', ''), half = twin.slice(0, twin.length / 2);
      if (half && half + half === twin) { out.splice(-2, 2, read({ ...absorb(pair[0], pair[1], half), base_form: word, normalized: word }, half), read(mark, half, { base_form: word, normalized: word })); continue; }
      out.push(read(mark, kana(before.reading), { base_form: word, normalized: word })); continue;
    }
    if (!touches(before, mark) || !/^\p{Script=Han}+$/u.test(word) || [...word].length !== count) { out.push(blank); continue; }
    const said = kana(before.reading), plain = KANA.test(said) ? said : '', twice = [word + '々'.repeat(count), word + word];
    let found = '', base = '';
    const look = (spelling, tail) => { const entries = get(spelling); if (!found && entries.length && (found = reading(entries, plain, tail))) base = spelling; };
    if (/^し/.test(next)) for (const s of twice) look(s + 'しい', 'しい');
    for (const s of twice) look(s, '');
    /* 蒸々 is 蒸し蒸し むしむし before 蒸れ蒸れ where 蒸 is read むし; 離々たる is a Chinese word, not 離れ離れ */
    if (!found && count === 1 && next !== 'たる') {
      const kinds = BETWEEN.map(k => word + k + word + k), own = plain && kinds.find(k => get(k).some(e => kana(e.readings[0]) === plain + plain));
      for (const k of own ? [own] : kinds) look(k, '');
    }
    if (found && plain && count > 1 && found.startsWith(plain) && found.length > plain.length) { out.push(read(mark, found.slice(plain.length), { base_form: before.base_form, normalized: before.normalized })); continue; }
    if (found) { out[out.length - 1] = read({ ...absorb(before, mark, found), base_form: base, normalized: base }, found); continue; }
    const attested = get(word).flatMap(e => e.readings.map(kana));
    const again = plain && (count > 1 || !VOICED.test(plain) && ['名詞', '代名詞'].includes(pos(before)) && before.grammar?.[1] !== '固有名詞' && new Set(attested).size === 1 && attested[0] === plain);
    out.push(again ? read(mark, plain, { base_form: before.base_form, normalized: before.normalized }) : blank);
  }
  return out;
}

/* A kana that begins the next token and also ends the reading of a word written in kanji only is written twice in the ruby. It is the word's own
   where no word can stand there: た after an adverb (復た), て after a noun (於て), さ or ち as pieces of their own (噂さ, 形ち). Where a particle
   can, it is one: 母は, 人と, 国に, 私達から. */
const CONTENT = ['名詞', '代名詞', '動詞', '形容詞', '形状詞', '副詞', '連体詞', '接頭辞', '接続詞'];
/* tokens SudachiDict makes of a lone kana that belongs to nothing */
const PIECE = { た: ['助動詞'], き: ['助動詞'], り: ['助動詞'], る: ['助動詞'], む: ['助動詞'], れ: ['助動詞'], さ: ['接尾辞'], ら: ['接尾辞', '助動詞'], ち: ['名詞', '副詞'], み: ['名詞'], け: ['名詞'], ろ: ['名詞'],
  せ: ['接尾辞', '動詞'], え: ['感動詞'], ま: ['感動詞'], び: ['名詞'] };
function ownKana(token, next, after, said, split) {
  const k = said.at(-1), n = surf(next), alone = n === k, single = [...token.surface].length === 1, kind = pos(token), then = pos(next);
  if (/^何$/.test(token.surface)) return said === 'なん' && /^んと?$/.test(n);
  if (kind === '副詞' || kind === '接続詞' || kind === '連体詞') return alone && then !== '接頭辞' && (single || !/^[にとのはがもで]$/.test(k));
  if (kind === '形状詞') return alone && (/^[らりろめ]$/.test(k) || k === 'や' && /^(?:な|に|だ|です)/.test(surf(after)) || k === 'か' && !!after && pos(after) !== '補助記号');
  /* 眠むる, 儚ない, 偉らそう, 久しき; not 臭さ, 心細そう, 安すぎる */
  if (kind === '形容詞') return /^[むるらわろゆしなばよ]$/.test(k) && !/^(?:な|など|なら)$/.test(n);
  if (kind === '動詞') return String(token.base_form || '').startsWith(token.surface + k) || token.grammar?.[5] === '命令形' && then === '助動詞';
  if (!['名詞', '代名詞', '接尾辞', '接頭辞'].includes(kind)) return false;
  if (/^お[父母]$/.test(token.surface)) return alone && then === '感動詞';
  if (k === 'て') return /^て[はも]?$/.test(n) && then === '助詞';
  if (k === 'い') return /位$/.test(token.surface) && /^いで?$/.test(n) && (token.surface === '位' || /[くぐ]らい$/.test(said));
  if (k === 'し') return single && !split && said.length > 1 && (alone && then !== '名詞' || n === 'しゃ');
  if (!alone) return false;
  /* 皆な疲れて, 唯だ趣味の話: before の or at the end it is the copula (女なの, 無駄だ。) */
  if (k === 'な') return kind === '名詞' && !/形状詞可能/.test(token.grammar?.[2] || '') && CONTENT.includes(pos(after)) && touches(next, after);
  if (k === 'だ') return single && CONTENT.includes(pos(after)) && touches(next, after);
  return !!PIECE[k]?.includes(then) && !(k === 'さ' && kind !== '名詞');
}
/* the only reading JMdict has for a spelling: 於 is おいて, which SudachiDict reads オ (LocalLearning settles it so later) */
function only(word, get) {
  const all = new Set(get(word).flatMap(e => e.readings.map(kana)));
  return all.size === 1 ? [...all][0] : '';
}
/* 治む, 照し, 務むる are read as given names (おさむ, てらし). They are the verb where JMdict has it with that stem: 治める おさめる. Not 普し ひろし, 充る みつる, 小倉ら. */
const VERB = ['める', 'む', 'らす', 'す', 'える', 'れる', 'る', 'てる', 'い', 'らか'];
const isVerb = (token, said, get) => VERB.some(k => get(token.surface + k).some(e => e.readings.some(r => kana(r).startsWith(said.slice(0, -1)))));
function okurigana(tokens, get) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i], next = tokens[i + 1], first = surf(next)[0];
    if (!next || !touches(token, next) || !/^[ぁ-ゖ]/.test(first || '') || !HAN.test([...surf(token)].at(-1) || '')) { out.push(token); continue; }
    let said = kana(token.reading);
    if (said.at(-1) !== first && token.surface === token.base_form) said = only(token.surface, get);
    /* 話しない is 話す, 照して 照らす; 良え年して is 年 + して */
    const after = tokens[i + 2], does = first === 'し' && (/^て/.test(surf(after)) || pos(after) === '助動詞') && pos(next) === '動詞' && !isVerb(token, said, get);
    const split = does || touches(tokens[i - 1], token) && HAN.test([...surf(tokens[i - 1])].at(-1) || '') && get(surf(tokens[i - 1]) + token.surface).length > 0; // 耐 + 忍 + しきれ
    const other = get(token.surface + next.surface); // 鞭ち むちうち is a word of its own
    if (said && said.at(-1) === first && (token.grammar?.[1] !== '固有名詞' || isVerb(token, said, get)) && ownKana(token, next, after, said, split) && (pos(token) === '副詞' || !other.length || other.some(e => e.readings.some(r => kana(r) === said)))) {
      /* 皆な is みんな in 8 of the 9 places the ruby says it */
      const whole = (token.surface === '位' ? 'くらい' : token.surface === '皆' ? 'みんな' : said) + kana(surf(next)).slice(1);
      out.push(absorb(token, next, whole)); i++; continue;
    }
    out.push(token);
  }
  return out;
}

/* The kana an adverb in に is written with today, in the order they are tried: 直に is 直ぐに before 直ちに, as the printed ruby has it. */
const ADVERB = ['い', 'ぐ', 'ち', 'り', 'で'], ADJECTIVE = ['か', 'らか', 'やか', 'ん', 'た', 'み', 'い', 'め'];
/* a reading as the kanji's Chinese sound: だい, かく, ひん, じょ, と */
const SOUND = /^[ぁ-ゖ][ゃゅょ]?[いうんくきつち]?$/u;
const isAdverb = e => (e.pos || []).some(p => /^adverb/.test(p)), isNa = e => (e.pos || []).some(p => /^adjectival noun/.test(p));
const common = e => !!e.priority?.length;
function withKana(kanji, get) {
  for (const k of ADVERB) { const e = get(kanji + k + 'に').find(e => isAdverb(e)); if (e) return { stem: kana(e.readings[0]).slice(0, -1), adverb: true, noun: k === 'で' }; }
  const rather = get(kanji + 'い').some(e => (e.pos || []).some(p => /^adjective/.test(p))); // 長めに, 高めに are not 長に, 高に
  const found = ADJECTIVE.filter(k => k !== 'め' || !rather).flatMap(k => get(kanji + k).filter(e => isNa(e) && common(e)));
  return new Set(found.map(e => kana(e.readings[0]))).size === 1 ? { stem: kana(found[0].readings[0]) } : null;
}
function adverbs(tokens, get) {
  return tokens.map((token, i) => {
    const word = surf(token), next = tokens[i + 1], end = surf(next);
    if (!/^\p{Script=Han}$/u.test(word) || !/^[にと]$/.test(end) || !touches(token, next) || ['代名詞', '副詞', '動詞'].includes(pos(token)) || token.grammar?.[1] === '数詞') return token;
    const prev = touches(tokens[i - 1], token) ? tokens[i - 1] : null, after = touches(next, tokens[i + 2]) ? tokens[i + 2] : null, said = kana(token.reading);
    /* what comes before it makes it a noun: 学徒の徒に, お直に, この大に, 朝鮮や明に, ハガキ大に */
    if (prev && (HAN.test([...surf(prev)].at(-1)) || ['接頭辞', '連体詞', '形容詞'].includes(pos(prev)) || surf(prev) === 'や' || pos(prev) === '名詞' && /[ァ-ヶー]$/.test(surf(prev)))) return token;
    if (surf(after) === word || end === 'に' && /^(?:入る|入り|いる)$/.test(after?.base_form || '')) return token; // 将に将たる, 微に入り細に入り
    if (after && /^(?:は|も|まで|さえ|だけ)$/.test(surf(after))) return token;
    const own = get(word).filter(e => e.readings.some(r => kana(r) === said)), sound = SOUND.test(said);
    if (KANA.test(said) && !sound && pos(token) !== '形状詞') return token;
    const listed = get(word + end).filter(isAdverb), one = new Set(listed.map(e => kana(e.readings[0])));
    /* 将に まさに though 将 しょう is a noun: the spelling is the adverb's usual one (陸に for ろくに is marked rare) */
    const usual = listed.length && !listed.some(e => e.ke_inf?.[e.spellings.indexOf(word + end)]?.length) && sound && said.length > 1;
    if (one.size === 1 && (sound && !own.some(common) && !/^[陽陰]$/.test(word) || !KANA.test(said) || usual) && surf(prev) !== 'の' && !(end === 'と' && after && /^(?:い|云|言|思|す|し|考|呼)/.test(surf(after)))) return read(token, [...one][0].slice(0, -1));
    if (end === 'に' && after && get(word + end + (after.base_form || '')).some(e => e.readings.some(r => kana(r).startsWith(said + end)))) return token; // 斜に構える
    const full = end === 'に' && withKana(word, get);
    if (!full || surf(prev) === 'の' && !full.noun || full.adverb && /^(?:する|為る|なる|成る|ある)$/.test(after?.base_form || '')) return token;
    if (!full.adverb && (own.some(isNa) || token.grammar?.[1] === '固有名詞' && own.some(common))) return token; // 密に みつに
    return read(token, full.stem);
  }).map((t, i) => kana(t.reading) === kana(tokens[i].reading) && pos(t) !== '形状詞' ? tokens[i] : t); // SudachiDict reads 盛に right, さかん; the only 盛 JMdict has is もり
}

/* 五百米 ごひゃくメートル, 数米, 三千米突 (cut 米 + 突). Rice has a measure between: 一升の米. */
function metres(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i], prev = tokens[i - 1], next = tokens[i + 1];
    if (surf(token) !== '米' || !touches(prev, token) || !(prev.grammar?.[1] === '数詞' && !/つ$/.test(surf(prev)) || /^(?:[0-9０-９]+|[数何幾][十百千]?)$/.test(surf(prev)))) { out.push(token); continue; }
    const whole = surf(next) === '突' && touches(token, next);
    if (whole) i++;
    out.push(read(whole ? { ...absorb(token, next, ''), base_form: '米突', normalized: '米突' } : token, 'メートル'));
  }
  return out;
}

/* tokens of a line; get(spelling): the JMdict entries that list it */
function writtenForms(tokens, get) {
  if (!Array.isArray(tokens)) return tokens;
  return adverbs(okurigana(metres(marks(tokens, get)), get), get);
}

module.exports = { writtenForms };
