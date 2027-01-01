'use strict';
/* Readings of numbers and number + counter (10分, 三百本, 4人).
   SudachiDict gives each token its reading on its own: 分 is always フン, and Arabic numerals are read digit by digit
   (10 = イチレイ, 34 = サンヨン), so 10分 was annotated 10ふん (user, 2026-11-23). The number is read here from its value,
   and the counter takes the sound change of the number's last part (いっぷん, さんぼん, ろっぴゃっぽん). */

const DIGITS = { '〇': 0, '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
const SMALL = { '十': 10, '百': 100, '千': 1000 };
const LARGE = { '万': 1e4, '億': 1e8 };

/* Value of 10, １０, 1,000, 三百, 二〇二六, 2万5千. null when it is not a plain whole number: 〇〇 is a placeholder (〇〇さん),
   adjacent kanji digits are an estimate (二三日 にさんにち, 四五人), and 万 or 億 with no number before it is 数万 or 何億. */
function parseNumber(text) {
  const s = String(text || '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[,，](?=\d{3})/g, '');
  if (!s || s.length > 16 || /^[〇零]+$/.test(s)) return null;
  if (/^\d+$/.test(s)) { const n = Number(s); return /^0\d/.test(s) || n >= 1e12 ? null : n; }
  // Positional kanji (二〇二六) has no unit characters and a zero in it.
  if (/^[一二三四五六七八九][〇零一二三四五六七八九]*[〇零][〇零一二三四五六七八九]*$/.test(s)) return Number([...s].map(c => DIGITS[c]).join(''));
  let total = 0, section = 0, digit = null;
  for (const c of s) {
    if (/\d/.test(c) || c in DIGITS) { if (digit !== null && !/\d/.test(c)) return null; digit = (digit !== null ? digit * 10 : 0) + (/\d/.test(c) ? Number(c) : DIGITS[c]); }
    else if (c in SMALL) { section += (digit === null ? 1 : digit) * SMALL[c]; digit = null; }
    else if (c in LARGE) { if (!section && digit === null) return null; total += (section + (digit || 0)) * LARGE[c]; section = 0; digit = null; }
    else return null;
  }
  const n = total + section + (digit || 0);
  return Number.isSafeInteger(n) && n < 1e12 ? n : null;
}

/* Kanji digits written in place without a zero (一五歳 is 15) count only before a counter, and two neighbouring digits do
   not: 二三日 and 四五人 are an estimate (so is 一二度, while 一二歳 for 12 then reads いちに). */
function placed(text) {
  if (!/^[一二三四五六七八九][一二三四五六七八九]+$/.test(String(text || ''))) return null;
  const d = [...text].map(c => DIGITS[c]);
  return d.length === 2 && d[1] === d[0] + 1 ? null : Number(d.join(''));
}

const ONES = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
const HUNDREDS = ['', 'ひゃく', 'にひゃく', 'さんびゃく', 'よんひゃく', 'ごひゃく', 'ろっぴゃく', 'ななひゃく', 'はっぴゃく', 'きゅうひゃく'];
const THOUSANDS = ['', 'せん', 'にせん', 'さんぜん', 'よんせん', 'ごせん', 'ろくせん', 'ななせん', 'はっせん', 'きゅうせん'];

/* The reading split into the part before the last element and that element, whose kind decides the counter's sound
   change: a digit 1–9 ('1'…'9'), or a unit when the lower places are zero ('10', '100', '1000', '万', '億'). */
function numberParts(n) {
  if (n === 0) return { head: '', tail: 'ぜろ', kind: '0' };
  const words = [];
  const below10000 = v => {
    const th = Math.floor(v / 1000), h = Math.floor(v / 100) % 10, t = Math.floor(v / 10) % 10, o = v % 10;
    if (th) words.push([THOUSANDS[th], '1000']);
    if (h) words.push([HUNDREDS[h], '100']);
    if (t) words.push([(t === 1 ? '' : ONES[t]) + 'じゅう', '10']);
    if (o) words.push([ONES[o], String(o)]);
  };
  // 一万 and 一億 keep いち (the ones place of the group); a bare 千 and 百 do not take it.
  const oku = Math.floor(n / 1e8), man = Math.floor(n / 1e4) % 1e4, rest = n % 1e4;
  if (oku) { below10000(oku); words.push(['おく', '億']); }
  if (man) { below10000(man); words.push(['まん', '万']); }
  if (rest) below10000(rest);
  const last = words.pop();
  return { head: words.map(w => w[0]).join(''), tail: last[0], kind: last[1] };
}

function readNumber(n) { const p = numberParts(n); return p.head + p.tail; }

/* gem: last-element kinds that become a small っ before the counter, with the counter's form after it.
   nasal: the counter's form after さん / せん / まん (三本 さんぼん); four: whether よん takes it too (四分 よんぷん).
   numbers: the forms 4, 7 and 9 take before this counter. exact: whole-number readings (0時 is れいじ). late: read
   after JMdict has joined its own words (第一章, 一球入魂), and joined with the number only when the reading is not simply the two
   after each other (一種類 いっしゅるい, but 三種類 stays 三 + 種類). */
const H = '1,6,8,10,100', K = '1,6,8,10,100', ST = '1,8,10', KS = '1,6,10,100';
const COUNTERS = {
  '分': { base: 'ふん', gem: [H, 'ぷん'], nasal: 'ぷん', four: true },
  '本': { base: 'ほん', gem: [H, 'ぽん'], nasal: 'ぼん' },
  '匹': { base: 'ひき', gem: [H, 'ぴき'], nasal: 'びき' },
  '杯': { base: 'はい', gem: [H, 'ぱい'], nasal: 'ばい' },
  '発': { base: 'はつ', gem: [H, 'ぱつ'], nasal: 'ぱつ' },
  '泊': { base: 'はく', gem: [H, 'ぱく'], nasal: 'ぱく' },
  '歩': { base: 'ほ', gem: [H, 'ぽ'], nasal: 'ぽ' },
  '品': { base: 'ひん', gem: [H, 'ぴん'], nasal: 'ぴん' },
  '個': { base: 'こ', gem: [K, 'こ'] },
  '回': { base: 'かい', gem: [K, 'かい'] },
  '階': { base: 'かい', gem: [K, 'かい'], nasal: 'がい' },
  '軒': { base: 'けん', gem: [K, 'けん'], nasal: 'げん' },
  '件': { base: 'けん', gem: [K, 'けん'] },
  'ヶ月': { base: 'かげつ', gem: [K, 'かげつ'] }, 'ヵ月': { base: 'かげつ', gem: [K, 'かげつ'] }, 'か月': { base: 'かげつ', gem: [K, 'かげつ'] },
  'カ月': { base: 'かげつ', gem: [K, 'かげつ'] }, 'ケ月': { base: 'かげつ', gem: [K, 'かげつ'] }, '箇月': { base: 'かげつ', gem: [K, 'かげつ'] },
  '歳': { base: 'さい', gem: [ST, 'さい'], exact: { 20: 'はたち' } },
  '才': { base: 'さい', gem: [ST, 'さい'] },
  '冊': { base: 'さつ', gem: [ST, 'さつ'] },
  '足': { base: 'そく', gem: [ST, 'そく'], nasal: 'ぞく' },
  '点': { base: 'てん', gem: [ST, 'てん'], exact: { 0: 'れいてん' } },
  '頭': { base: 'とう', gem: [ST, 'とう'] },
  '通': { base: 'つう', gem: [ST, 'つう'] },
  '秒': { base: 'びょう' }, '枚': { base: 'まい' }, '台': { base: 'だい' }, '度': { base: 'ど', exact: { 0: 'れいど' } }, '番': { base: 'ばん' },
  '倍': { base: 'ばい' }, '名': { base: 'めい' }, '割': { base: 'わり' }, '話': { base: 'わ' },
  '週間': { base: 'しゅうかん', gem: [ST, 'しゅうかん'] },
  '円': { base: 'えん', numbers: { 4: 'よ' } },
  '年': { base: 'ねん', numbers: { 4: 'よ' } },
  '人': { base: 'にん', numbers: { 4: 'よ' }, exact: { 1: 'ひとり', 2: 'ふたり' } },
  '時': { base: 'じ', numbers: { 4: 'よ', 7: 'しち', 9: 'く' }, exact: { 0: 'れいじ' } },
  '時半': { base: 'じはん', numbers: { 4: 'よ', 7: 'しち', 9: 'く' }, exact: { 0: 'れいじはん' }, late: true },
  '分間': { base: 'ふんかん', gem: [H, 'ぷんかん'], nasal: 'ぷんかん', four: true, late: true },
  '時間': { base: 'じかん', numbers: { 4: 'よ', 7: 'しち', 9: 'く' } },
  '月': { base: 'がつ', numbers: { 4: 'し', 7: 'しち', 9: 'く' }, only: n => n >= 1 && n <= 12 },
  '年間': { base: 'ねんかん', numbers: { 4: 'よ' }, late: true }, '年生': { base: 'ねんせい', numbers: { 4: 'よ' }, late: true },
  '人組': { base: 'にんぐみ', numbers: { 4: 'よ' }, exact: { 1: 'ひとりぐみ', 2: 'ふたりぐみ' }, late: true },
  '回戦': { base: 'かいせん', gem: [KS, 'かいせん'], late: true }, '巻': { base: 'かん', gem: [KS, 'かん'], late: true },
  '曲': { base: 'きょく', gem: [KS, 'きょく'], late: true }, '曲目': { base: 'きょくめ', gem: [KS, 'きょくめ'], late: true },
  '球': { base: 'きゅう', gem: [KS, 'きゅう'], late: true }, '級': { base: 'きゅう', gem: [KS, 'きゅう'], late: true },
  '章': { base: 'しょう', gem: [ST, 'しょう'], late: true }, '席': { base: 'せき', gem: [ST, 'せき'], late: true },
  '食': { base: 'しょく', gem: [ST, 'しょく'], late: true }, '体': { base: 'たい', gem: [ST, 'たい'], late: true },
  '周': { base: 'しゅう', gem: [ST, 'しゅう'], late: true }, '着': { base: 'ちゃく', gem: [ST, 'ちゃく'], late: true },
  '種類': { base: 'しゅるい', gem: [ST, 'しゅるい'], late: true }, '羽': { base: 'わ', late: true },
  '票': { base: 'ひょう', gem: [H, 'ぴょう'], nasal: 'びょう', late: true },
  /* rooms are counted with the native ひと, ふた: 一部屋 ひとへや, 二部屋 ふたへや. From three on the number is the plain one (三部屋 is said みへや
     as well, and さんへや more often) */
  '部屋': { base: 'へや', exact: { 1: 'ひとへや', 2: 'ふたへや' }, late: true },
  // The native count: SudachiDict reads 六つ むいつ.
  'つ': { base: 'つ', only: n => n >= 1 && n <= 9, exact: { 1: 'ひとつ', 2: 'ふたつ', 3: 'みっつ', 4: 'よっつ', 5: 'いつつ', 6: 'むっつ', 7: 'ななつ', 8: 'やっつ', 9: 'ここのつ' } },
  /* 一日 is いちにち or ついたち by meaning: ついたち only right after a month (numberTokens). */
  '日': { base: 'にち', numbers: { 7: 'しち', 9: 'く' }, lastFour: 'よっか', exact: { 2: 'ふつか', 3: 'みっか', 4: 'よっか', 5: 'いつか', 6: 'むいか', 7: 'なのか', 8: 'ようか', 9: 'ここのか', 10: 'とおか', 20: 'はつか' } },
};
for (const place of ['ヶ所', 'ヵ所', 'か所', 'カ所', 'ケ所', '箇所']) COUNTERS[place] = { base: 'かしょ', gem: [K, 'かしょ'], late: true };
/* The last element with a small っ: いち いっ, ろく ろっ, はち はっ, (に)じゅう (に)じゅっ, (さんび)ゃく (さんび)ゃっ. */
function geminated(tail, kind) {
  if (kind === '10') return tail.replace(/じゅう$/, 'じゅっ');
  if (kind === '100') return tail.replace(/く$/, 'っ');
  return { 1: 'いっ', 6: 'ろっ', 8: 'はっ' }[kind] || '';
}

/* Reading of number + counter, or '' when the counter is not one handled here. 十分 stays with the dictionary:
   it is usually じゅうぶん (enough), not ten minutes. */
function counterReading(numberText, counter) {
  const rule = COUNTERS[counter], n = parseNumber(numberText);
  // 日間 is the day count and かん: 三日間 みっかかん, 十日間 とおかかん.
  if (counter === '日間') { const days = counterReading(numberText, '日'); return days && days + 'かん'; }
  if (!rule || n === null || (numberText === '十' && counter === '分') || (rule.only && !rule.only(n))) return '';
  if (rule.exact?.[n]) return rule.exact[n];
  const { head, tail, kind } = numberParts(n);
  if (rule.lastFour && kind === '4') return head + rule.lastFour;
  if (rule.gem && rule.gem[0].split(',').includes(kind)) {
    const stem = geminated(tail, kind);
    if (stem) return head + stem + rule.gem[1];
  }
  if (rule.nasal && (kind === '3' || kind === '1000' || kind === '万' || (rule.four && kind === '4'))) return head + tail + rule.nasal;
  const digit = Number(kind);
  if (rule.numbers?.[digit] && /^[1-9]$/.test(kind)) return head + rule.numbers[digit] + rule.base;
  return head + tail + rule.base;
}

const kana = text => String(text || '').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
/* 何 before a counter that takes the sound change of さん and まん: 何匹 なんびき, 何軒 なんげん. */
const HOW_MANY = { '匹': 'びき', '本': 'ぼん', '杯': 'ばい', '発': 'ぱつ', '泊': 'ぱく', '歩': 'ぽ', '階': 'がい', '軒': 'げん', '足': 'ぞく', '票': 'びょう' };
/* 何分 is なんぷん (minutes), なにぶん (anyhow: 何分、急な話で, 何分慣れないもので) or なんぶん (何分の一). It is minutes only where the words
   around say so: あと何分, 何分 at the end of the sentence, before a particle or だ, 何分後, or a verb that takes a length of time. */
const LASTS = new Set(['経つ', 'たつ', '立つ', '待つ', 'かかる', '掛かる', '過ぎる', '耐える', '持つ', 'もつ', '遅れる', '続く', '残る', '寝る', '眠る', '休む', '走る', '歩く', '潜る', '煮る', '茹でる']);
/* どうぞ何分。: be so kind */
const please = (prev, next) => /^(?:どうぞ|なにとぞ|何卒)$/.test(prev?.surface) && (!next || next.grammar?.[0] === '補助記号');
function minutes(prev, next, after) {
  if (prev?.surface === 'あと' || prev?.surface === '後') return true;
  if (!next || /^[。！？!?」』]/.test(next.surface)) return true;
  if (['後', '前', '間', '何'].includes(next.surface)) return true;
  const [kind] = next.grammar || [];
  if (kind === '助詞') return !(next.surface === 'の' && after?.grammar?.[1] === '数詞') && !(next.surface === 'に' && after?.surface === 'も');
  return kind === '助動詞' || (kind === '動詞' && LASTS.has(next.base_form));
}
/* 十分 is one word read じゅうぶん (enough). It is ten minutes, じゅっぷん, before a word that measures time (十分前, 十分後, 十分くらい) and in
   あと十分, but not in このあと十分気をつけて. So it is
   - after an hour: 二時十分, 午後七時十分発 (朝の六時十分明るい is enough);
   - for the way there: 徒歩十分, 歩いて十分の駅, 駅から歩いて十分です, 車で十分かかる (車で十分だ, 駅まで十分だ may be enough);
   - before what only a time goes with: 十分しかない, 十分足らず, 十分も待った, 十分だけ休む;
   - at the head of the sentence, 十分かかる, 十分遅刻した, 十分で着く (圧力が十分かかっている, 余裕十分で勝つ are enough). */
const SPENT = ['待つ', '休む', '寝る', '眠る', '歩く', '走る'], PASSES = ['経つ', 'たつ', '過ぎる'];
const DONE = ['着く', '終わる', '終える', '済む', '済ませる', '戻る', '帰る', '片付く', '片付ける', '支度', '食べる'];
const RIDE = /^(?:車|バス|電車|自転車|タクシー|バイク|徒歩)$/;
const PLACE = /^(?:所|ところ|場所|距離|道のり|駅|町|街|村|公園|学校|店)$/;
const BREAK = /^(?:休憩|仮眠|昼寝|遅刻|遅れ|後)$/;
const TIMED = /^(?:頃|ころ|ごろ|前|過ぎ|すぎ|発|着|集合|出発|到着|発車|開始|開演|起床)$/;
const isTime = t => t?.readingSource === 'number' && /時$/.test(t.surface);
const isMark = t => t?.grammar?.[0] === '補助記号';
const isHead = t => !t || /^[。！？!?「『（]/.test(t.surface); // 手間は……十分かかった goes on
const onFoot = (tokens, i, how = ['て', 'と']) => how.includes(tokens[i - 1]?.surface) && ['歩く', '走る'].includes(tokens[i - 2]?.base_form);
/* 駅から歩いて: the clause says from where; 近いから歩いて says why, 朝から歩いて since when, 店からの帰りは歩いて may mean enough */
const START = /^(?:駅|公園|学校|店|家|うち|会社|高校|大学|病院|空港|ホテル|バス停|ここ|そこ|あそこ)$/;
const fromThere = (tokens, i) => tokens[i - 3]?.surface === 'から' && START.test(tokens[i - 4]?.surface);
function tenMinutes(before, prev, next, after, tokens, i) {
  const n = next?.surface || '', a = after?.surface || '', p = tokens[i - 1]?.surface;
  if (isTime(prev)) return !next || isMark(next) || TIMED.test(n) || ['助詞', '助動詞'].includes(next.grammar?.[0]) && n !== 'な';
  if ((p === '徒歩' || onFoot(tokens, i) && fromThere(tokens, i)) && (!next || isMark(next) || /^(?:です|でし|だ|だっ)$/.test(n))) return true;
  if (n === '未満' || n === 'しか' || n === '足ら' && a === 'ず' && !/^[がはもに]$/.test(p)) return true;
  if (n === 'も') return [...SPENT, ...PASSES, 'かかる', '遅れる'].includes(after?.base_form);
  if (n === 'が') return PASSES.includes(after?.base_form);
  if (n === 'だけ') return SPENT.includes((a === 'で' && tokens[i + 3]?.surface === 'も' ? tokens[i + 4] : after)?.base_form);
  if (isHead(tokens[i - 1]) && (n === '遅刻' || n === 'で' && DONE.includes(after?.base_form))) return true;
  if (next?.base_form === 'かかる' && !/^て/.test(a) && (isHead(tokens[i - 1]) || onFoot(tokens, i, ['て', 'と', 'ば']) || p === 'で' && RIDE.test(tokens[i - 2]?.surface))) return true;
  // 十分強そう is strong enough (強 a suffix in 十分強で着く), もう十分前を向いてる looks ahead
  if (/^(?:弱|強)$/.test(n)) return next.grammar?.[0] === '接尾辞';
  if (/^(?:前|後|以内|おき|ごと|毎|くらい|ぐらい|ほど|程|刻み)$/.test(n)) return !/^[をへ]$/.test(after?.surface || '');
  return prev?.surface === 'あと' && !/^[こそあ]の$/.test(before?.surface || '') &&
    (!next || /^[。、！？!?…―」』]/.test(next.surface) || ['助詞', '助動詞'].includes(next.grammar?.[0]) && !/^[にな]$/.test(next.surface));
}
// SudachiDict has 数百 as スーヒャク.
const roughNumber = token => kana(token.reading).replace(/^すー/, 'すう');
/* 数十, 何百 and the like before a counter take the sound change of the unit: 数十分 すうじゅっぷん, 数百本 すうひゃっぽん. */
function roughCount(token, counter) {
  const unit = /^[数何幾]([十百千])$/.exec(token.surface)?.[1], reading = roughNumber(token);
  if (!unit) return '';
  const number = '四' + unit, plain = readNumber(parseNumber(number)), counted = counterReading(number, counter);
  return counted && reading.slice(0, -1) + counted.slice(plain.length - 1);
}
/* 一月 to 十月 as a number of months: 一月ばかり, 三月ほど辛抱した, 一月の余, 二月に一度. Only where the words beside it can say nothing else; the
   month of the year is far more common (三月になる, もう二月だ, 三月も半ば). 一月や二月, 一月でも二月でも count together. */
const MONTHS = { 一: 'ひとつき', 二: 'ふたつき', 三: 'みつき', 四: 'よつき', 五: 'いつつき', 六: 'むつき', 七: 'ななつき', 八: 'やつき', 九: 'ここのつき', 十: 'とつき' };
const LASTED = /^(?:ばかり|許り|ほど(?!ほど)|程|あまり|余(?!寒)|くらい|ぐらい|足らず|たらず|以上|以内|かかっ|掛かっ|ぶり|振り|ごと|の(?:余|後|のち)|(?:に|の内に|のうちに)[一二三四五六七八九十幾数](?:度|回|遍|ぺん)|も(?:経|たっ|たつ|たた|会わ|逢わ|居|いた|考え|前|続|待)|を?経[てたち、っ]|(?:た[っつ](?:[てたと、]|うち)|たたない|たたぬ)|と(?:経た|たた)|(?:前|後)(?:に|から|まで|の|、))/;
/* a spell of a few months, not the summer: 三月の間, but 八月の間 */
const SPELL = /^(?:[のも](?:間|あいだ)|を過ご?し)/;
const YEAR = /(?:年の?|[年今昨翌来去同]年の?|の年の|旧暦?の?|陰暦の?|新暦の?|太陽暦の?|から|月|、)$/;
function monthCount(tokens, i) {
  const text = (a, b) => tokens.slice(Math.max(0, a), b).map(t => t?.surface || '').join('');
  const number = /^([一二三四五六七八九十])月$/.exec(tokens[i]?.surface || '')?.[1];
  if (!number || /[一二三四五六七八九十百〇]$/.test(text(i - 1, i))) return '';
  const few = k => /^[一二三四]/.test(tokens[k].surface) && SPELL.test(text(k + 1, k + 6));
  const lasted = k => (LASTED.test(text(k + 1, k + 6)) || few(k)) && !(/^(?:前|後|以[上内]|の?(?:間|あいだ|後|のち))/.test(text(k + 1, k + 3)) && YEAR.test(text(k - 3, k)));
  if (lasted(i)) return MONTHS[number];
  /* 一月や二月で, 一月でも二月でも */
  const month = k => /^[一二三四五六七八九十]月$/.test(tokens[k]?.surface || ''), joint = k => text(k, k + 2) === 'でも' ? 2 : /^(?:や|でも)$/.test(tokens[k]?.surface || '') ? 1 : 0;
  const both = (a, b) => month(a) && month(b) && (text(a + 1, b) === 'でも' || text(a + 1, b) === 'や') && (lasted(b) || /^で/.test(text(b + 1, b + 2)));
  const next = i + 1 + joint(i + 1), before = joint(i - 2) === 2 ? i - 3 : i - 2;
  if (joint(i + 1) && both(i, next) || both(before, i)) return MONTHS[number];
  return '';
}
/* Counts that are no numeral token + counter, as [reading, tokens it takes]. SudachiDict has 一回 as one word read いちかい, which is
   always いっかい, and reads the counter 話 of an episode number (第一話 だいいちわ) as the noun はなし (第一話が違う is 第一 + 話). */
function wholeCount(tokens, i) {
  const at = k => tokens[k] && tokens[k - 1] && (!Number.isInteger(tokens[k - 1].end) || tokens[k - 1].end === tokens[k].start) ? tokens[k] : null;
  const token = tokens[i], prev = at(i) && tokens[i - 1], next = at(i + 1), after = next && at(i + 2);
  const months = monthCount(tokens, i);
  if (months) return [months, 1];
  if (token?.surface === '十分' && (!token.readingSource || token.readingSource === 'dictionary')) return tenMinutes(prev && at(i - 1) && tokens[i - 2], prev, next, after, tokens, i) ? ['じゅっぷん', 1] : null;
  /* SudachiDict cuts 二十分待つ as 二 + 十分, enough; not FF7十分面白い, 選択肢二十分な */
  if (next?.surface === '十分' && !(after?.surface === 'な' && !/^[のん]/.test(at(i + 3)?.surface || '')) && isNumeral(token) && !/[0-9０-９]/.test(token.surface)) {
    const minutes = counterReading(token.surface + '十', '分');
    if (minutes) return [minutes, 2, recut];
  }
  /* SudachiDict has 一部 and 二部 as words and cuts 二部屋 as 二部 + 屋 (にぶや). 第二部屋 is the second room, だいに */
  if (next?.surface === '屋' && /部$/.test(token?.surface || '') && (!token.readingSource || token.readingSource === 'dictionary') && prev?.surface !== '第') {
    const said = counterReading(token.surface.slice(0, -1), '部屋');
    if (said) return [said, 2, rooms];
  }
  if (!token || token.readingSource) return null;
  if (token.surface === '八十' && next?.surface === '分') return ['はちじゅっぷん', 2]; // the name やそ in 八十分で終わる
  /* 徒歩十分の所 and 十分の休憩 are cut 十 + 分 */
  if (token.surface === '十' && next?.surface === '分' && after?.surface === 'の' && (isTime(prev) || prev?.surface === '徒歩' || (onFoot(tokens, i) || prev?.surface === 'で' && RIDE.test(tokens[i - 2]?.surface)) && PLACE.test(at(i + 3)?.surface) || BREAK.test(at(i + 3)?.surface))) return ['じゅっぷん', 2];
  if (token.surface === '一回') return ['いっかい', 1];
  // SudachiDict has 三軒 and 四軒 only as the names みのき and しけん. 四軒茶屋 is しけん, 三軒茶屋 さんげん.
  if (/^[三四]軒$/.test(token.surface)) return /^(?:さん|くん|ちゃん|君|様|氏|先輩|先生|屋)$/.test(next?.surface || '') || token.surface === '四軒' && /^茶/.test(next?.surface || '') ? null : [counterReading(token.surface[0], '軒'), 1];
  // 数十分の一 is a fraction, ぶん
  if (next && !next.readingSource && !(next.surface === '分' && after?.surface === 'の' && at(i + 3)?.grammar?.[1] === '数詞')) {
    const rough = roughCount(token, next.surface);
    if (rough && rough !== roughNumber(token) + kana(next.reading)) return [rough, 2];
  }
  if (token.surface === '数百' && roughNumber(token) !== kana(token.reading)) return [roughNumber(token), 1];
  if (token.surface === '話') return /^第[一二三四五六七八九十]+$/.test(prev?.surface || '') && !/^(?:が[違合通]|にな)/.test((next?.surface || '') + (after?.surface || '')) ? ['わ', 1] : null;
  if (token.surface === '何分') return !please(prev, next) && minutes(prev, next, after) ? ['なんぷん', 1] : null;
  if (token.surface !== '何' || !next || next.readingSource) return null;
  // the episode of a series; 何話 is otherwise what they are talking about (何話してるの)
  if (next.surface === '話') return prev?.surface === '第' || /^(?:まで|から|目|も|ある|分)$/.test(after?.surface || '') ? ['なんわ', 2] : null;
  if (next.surface === '分') return please(prev, after) ? ['なにぶん', 2] : minutes(prev, after, after && at(i + 3)) ? ['なんぷん', 2] : null;
  const form = HOW_MANY[next.surface];
  return form && form !== kana(next.reading) ? ['なん' + form, 2] : null;
}

/* 二部 + 屋 as 二 + 部屋: two rooms, not a shop of two parts */
function rooms(token, next) {
  const at = Number.isInteger(next.start) ? next.start - 1 : next.start, count = token.surface.slice(0, -1), part = { pitch: [], lexeme: null, reading_ambiguous: false };
  return [{ ...token, ...part, surface: count, reading: readNumber(parseNumber(count)), base_form: count, normalized: count, pos: '名詞', grammar: ['名詞', '数詞', '*', '*', '*', '*'], end: at },
    { ...next, ...part, surface: '部屋', reading: 'ヘヤ', base_form: '部屋', normalized: '部屋', pos: '名詞', grammar: ['名詞', '普通名詞', '一般', '*', '*', '*'], start: at }];
}
/* 二 + 十分 as 二十 + 分, so that a click finds the number and the minutes, not 十分 enough */
function recut(token, next) {
  const at = Number.isInteger(next.start) ? next.start + 1 : next.start, tens = token.surface + '十', part = { pitch: [], lexeme: null, reading_ambiguous: false };
  return [{ ...token, ...part, surface: tens, reading: readNumber(parseNumber(tens)), base_form: tens, normalized: tens, end: at },
    { ...next, ...part, surface: '分', reading: 'フン', base_form: '分', normalized: '分', pos: '名詞', grammar: ['名詞', '普通名詞', '助数詞可能', '*', '*', '*'], start: at }];
}
/* Tokens with numbers read by value and a number + counter joined into one word (readingSource 'number'), so furigana,
   the speech button and cards share one reading. The pieces stay as subtokens for dictionary lookup; the UniDic accent of
   the pieces does not fit the word, so speech estimates it. A numeral is a 数詞 token, or plain digits without part of
   speech. Tokens already read here pass through unchanged. A kanji numeral without a counter keeps the tokenizer's
   reading, which knows the native counts (六つ むっつ, 三日月 みかづき). */
const isNumeral = t => typeof t?.surface === 'string' && t.readingSource !== 'name' && t.readingSource !== 'game' && (Array.isArray(t.grammar) ? t.grammar[1] === '数詞' : /^[0-9０-９,，]+$/.test(t.surface)) && parseNumber(t.surface) !== null;
function join(token, next, reading) {
  const word = token.surface + next.surface;
  return { ...token, surface: word, reading, base_form: word, normalized: word, end: Number.isInteger(next.end) ? next.end : token.end,
    pitch: [], lexeme: null, reading_ambiguous: false, subtokens: [token, next], readingSource: 'number' };
}
/* Run twice (LocalLearning.tokenize): before the JMdict words are joined, and with late for the rest after it. */
function numberTokens(tokens, late = false) {
  if (!Array.isArray(tokens)) return tokens;
  const out = [];
  const zero = t => /^[〇零]$/.test(t?.surface || '') && t?.grammar?.[1] === '数詞';
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i], next = tokens[i + 1];
    // A score or a match-up: SudachiDict reads ０対２ and 5対5 with 対 as the pair counter ツイ (一対の).
    if (token?.surface === '対' && (isNumeral(tokens[i - 1]) || zero(tokens[i - 1])) && (isNumeral(next) || zero(next))) { out.push({ ...token, reading: 'たい', pitch: [], lexeme: null, readingSource: 'number' }); continue; }
    // 一対一 is 一対 (いっつい, a pair) + 一 there.
    if (token?.surface === '一対' && (!token.readingSource || token.readingSource === 'dictionary') && (isNumeral(next) || zero(next))) { out.push({ ...token, reading: 'いったい', pitch: [], lexeme: null, readingSource: 'number' }); continue; }
    const joins = typeof next?.surface === 'string' && next.readingSource !== 'game' && (!Number.isInteger(token?.end) || token.end === next.start);
    const whole = late && wholeCount(tokens, i);
    if (whole) {
      if (whole[2]) out.push(join(...whole[2](token, tokens[++i]), whole[0]));
      else if (whole[1] === 2) out.push(join(token, tokens[++i], whole[0]));
      else out.push({ ...token, reading: whole[0], pitch: [], lexeme: null, readingSource: 'number' });
      continue;
    }
    const plain = isNumeral(token), value = plain ? parseNumber(token.surface) : token?.grammar?.[1] === '数詞' ? placed(token.surface) : null;
    if (value === null || (token.readingSource === 'number' && (!late || token.subtokens))) { out.push(token); continue; }
    /* 分 of a fraction or a tenth is ぶ: 3分の1 さんぶんのいち, 八分咲き はちぶざき. */
    const after = tokens[i + 2], tenth = joins && next.surface === '分' && (after?.surface === 'の' && isNumeral(tokens[i + 3]) ? 'ぶん' : /^咲/.test(after?.surface || '') ? 'ぶ' : '');
    /* The first of a month (四月一日, 4月1日) is ついたち; 一日 on its own or after a month-count (1ヶ月1日) stays いちにち. */
    const last = out[out.length - 1], isMonth = last?.readingSource === 'number' && (Array.isArray(last.subtokens) && last.subtokens.length > 1 ? last.subtokens[1]?.surface === '月' : /月$/.test(last.surface || '') && !/[ヶヵかカケ箇個]月$/.test(last.surface || ''));
    const firstOfMonth = joins && next.surface === '日' && value === 1 && isMonth && (!Number.isInteger(last.end) || last.end === token.start);
    let joined = firstOfMonth ? 'ついたち' : tenth ? readNumber(value) + tenth : joins ? counterReading(plain ? token.surface : String(value), next.surface) : '';
    /* 十分間に合う and 十分間違い are じゅうぶん + 間 (SudachiDict splits them 十 + 分間 + に, 違い). */
    if (joins && token.surface + next.surface === '十分間' && (/^[違合]/.test(after?.surface || '') || after?.surface === 'に' && /^[合あ]/.test(tokens[i + 3]?.surface || '') && tokens[i + 3].grammar?.[0] === '動詞' && !/^(?:[こそあ]?の|わずか|たった)$/.test(last?.surface || ''))) {
      out.push({ ...token, reading: 'じゅう', readingSource: 'number' }, { ...next, reading: 'ぶんま', pitch: [], lexeme: null, readingSource: 'number' }); i++; continue;
    }
    if (joined && next.surface === '部屋' && last?.surface === '第' && (!Number.isInteger(last.end) || last.end === token.start)) joined = ''; /* the second room, だいに */
    if (joined && COUNTERS[next.surface]?.late && (!late || joined === kana(token.reading) + kana(next.reading))) joined = '';
    if (!joined && !(plain && /[0-9０-９〇零]/.test(token.surface))) { out.push(token); continue; }
    if (joined) {
      out.push(join(token, next, joined)); i++; continue;
    }
    out.push({ ...token, reading: readNumber(value), pitch: [], lexeme: null, readingSource: 'number' });
  }
  return out;
}

module.exports = { parseNumber, readNumber, counterReading, numberTokens, COUNTERS };
