// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 外挂字幕：认编码（UTF-8 / UTF-16 / Shift_JIS / GBK）、认格式（srt / vtt / ass），只留文字和时间。
   两种语言写在同一个文件里的（一句两行，或同一时间两条）拆成两条轨。
   轨：[{ start, end, text }]，时间是秒，按开始时间排好；这里不做偏移，偏移由播放页加。 */
const MAX_BYTES = 8 * 1024 * 1024, MAX_CUES = 20000, MAX_TEXT = 1000;
const { judge, script } = require('./languages.cjs');

const count = (text, re) => (text.match(re) || []).length;
/* 两种双字节编码都解得开时：日文看平假名片假名，中文看最常用的几十个字。Shift_JIS 错解 GBK 会冒出成片的半角片假名 */
const japaneseScore = text => 2 * count(text, /[\u3041-\u3096\u30a1-\u30fa]/g) - 3 * count(text, /[\uff61-\uff9f]/g);
const chineseScore = text => 3 * count(text, /[的一是不了在人有我他这们来你到说就那要为会都没么吗吧啊呢什个]/g) + 2 * count(text, /[\u3041-\u3096\u30a1-\u30fa]/g);
function strict(encoding, bytes) {
  try { return new TextDecoder(encoding, { fatal: true }).decode(bytes); } catch { return null; }
}
function decode(bytes) {
  if (bytes.length > MAX_BYTES) throw Error('VIDEO_SUBTITLE_SIZE');
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const utf8 = strict('utf-8', bytes);
  if (utf8 != null) return utf8.replace(/^\ufeff/, '');
  const candidates = [['shift_jis', japaneseScore], ['gb18030', chineseScore]]
    .flatMap(([encoding, score]) => { const text = strict(encoding, bytes); return text == null ? [] : [{ text, score: score(text) }]; })
    .sort((a, b) => b.score - a.score);
  /* 坏了几个字节的文件照样能看：两种都不严格合法时按坏字最少的那种 */
  return candidates[0]?.text ?? ['utf-8', 'shift_jis', 'gb18030'].map(encoding => new TextDecoder(encoding).decode(bytes))
    .sort((a, b) => count(a, /\ufffd/g) - count(b, /\ufffd/g))[0];
}

const seconds = value => {
  const match = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(String(value).trim());
  return match ? Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number('0.' + (match[4] || 0)) : NaN;
};
const ENTITIES = { amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"', apos: "'", lrm: '', rlm: '' };
/* 字幕也是外来的：这些式子里可以重复的部分都不许越过换行或下一个开头，不然一份全是空行或括号没收尾的文件能让它算上几分钟 */
const plain = text => text.replace(/<rt>(?:(?!<rt>)[\s\S])*?<\/rt>/gi, '').replace(/<\/?[a-z][^<>]*>|<\d[\d:.]*>/gi, '').replace(/\{\\[^{}]*\}/g, '')
  .replace(/&(amp|lt|gt|nbsp|quot|apos|lrm|rlm);/g, (_, name) => ENTITIES[name]);
const tidy = text => text.replace(/[\u200b-\u200f\u202a-\u202e\ufeff\0]/g, '').split('\n').map(line => line.replace(/[ \t\u3000]+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, MAX_TEXT);

function timed(text) {
  const cues = [], lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (let index = 0; index < lines.length; index++) {
    const match = /^\s*([\d:.,]+)\s*-->\s*([\d:.,]+)/.exec(lines[index]);
    if (!match) continue;
    const body = [];
    while (index + 1 < lines.length && lines[index + 1].trim() && !lines[index + 1].includes('-->')) body.push(lines[++index]);
    /* 少了空行的 srt：下一条的序号会粘在这一条末尾 */
    if (lines[index + 1]?.includes('-->') && body.length > 1 && /^\d+$/.test(body.at(-1).trim())) body.pop();
    cues.push({ start: seconds(match[1]), end: seconds(match[2]), text: tidy(plain(body.join('\n'))) });
  }
  return cues;
}
function ass(text) {
  const cues = [], styles = {}, stage = { x: 384, y: 288 };
  let format = null, events = false, look = null;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\s*\[/.test(line)) { events = /^\s*\[events\]/i.test(line); continue; }
    const size = /^\s*PlayRes([XY])\s*:\s*(\d+)/i.exec(line);
    if (size) { if (Number(size[2])) stage[size[1].toLowerCase()] = Number(size[2]); continue; }
    if (!events) {
      const row = /^\s*(Format|Style)\s*:\s*(.*)$/i.exec(line);
      if (row && /format/i.test(row[1])) look = row[2].split(',').map(name => name.trim().toLowerCase());
      else if (row && look) { const own = row[2].split(','), of = name => own[look.indexOf(name)]?.trim(); styles[of('name')] = { size: Number(of('fontsize')) || 0, an: Number(of('alignment')) || 2, color: colour(of('primarycolour')) }; }
      continue;
    }
    const head = /^\s*(Format|Dialogue)\s*:\s*(.*)$/i.exec(line);
    if (!head) continue;
    if (/format/i.test(head[1])) { format = head[2].split(',').map(name => name.trim().toLowerCase()); continue; }
    const names = format || ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
    const parts = head[2].split(','), fields = parts.slice(0, names.length - 1);
    const value = name => fields[names.indexOf(name)];
    const raw = parts.slice(names.length - 1).join(',');
    /* \p1 是用文字写的矢量图，不是台词 */
    if (/\{[^{}]*\\p[1-9]/.test(raw)) continue;
    const placed = /\{[^{}]*\\(pos|move|k[fo]?\d)/i.test(raw);
    cues.push({ start: seconds(value('start')), end: seconds(value('end')), placed: placed && sign(raw, styles[value('style')?.trim()] || {}, stage), text: tidy(raw.replace(/\{[^{}]*\}/g, '').replace(/\\N|\\n/g, '\n').replace(/\\h/g, ' ')) });
  }
  return cues;
}

/* ASS 的颜色是 &HBBGGRR */
const colour = value => { const hex = /&H([0-9a-f]{1,8})/i.exec(value || '')?.[1].padStart(6, '0').slice(-6); return hex ? '#' + hex.slice(4) + hex.slice(2, 4) + hex.slice(0, 2) : ''; };
/* 招牌、歌词摆在画面哪里：x、y 是占画面的几分之几，an 是小键盘上的九个方位，size 是占画面高的几分之几 */
function sign(raw, style, stage) {
  const number = '\\s*(-?[\\d.]+)\\s*', at = new RegExp('\\\\(?:pos|move)\\(' + number + ',' + number, 'i').exec(raw), pick = re => re.exec(raw)?.[1];
  const an = Number(pick(/\\an([1-9])/)) || style.an || 2, share = value => Math.round(value * 10000) / 10000;
  return { an, x: at ? share(at[1] / stage.x) : null, y: at ? share(at[2] / stage.y) : null, size: share((Number(pick(/\\fs([\d.]+)/)) || style.size || stage.y / 18) / stage.y), color: colour(pick(/\\1?c(&H[0-9a-f]+)/i)) || style.color || '' };
}
/* 摆在画面某处的字不是台词，单独放一层；整部都这么写的（从电视字幕转来的）照样是台词 */
function apart(cues) {
  const spoken = cues.filter(cue => !cue.placed);
  return spoken.length && spoken.length >= cues.length * 0.05 && (spoken.length >= cues.length * 0.3 || spoken.length >= 40) ? [spoken, cues.filter(cue => cue.placed)] : [cues, []];
}
/* 同一句话叠了几层（描边、阴影各一层）的只留一条 */
function clean(cues) {
  const seen = new Set();
  return cues.map(({ start, end, text, placed }) => ({ start, end, text, ...(placed ? { placed } : {}) })).filter(cue => Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.end > cue.start && cue.text)
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .filter(cue => { const key = cue.start.toFixed(2) + '|' + cue.end.toFixed(2) + '|' + cue.text; return !seen.has(key) && seen.add(key); })
    .slice(0, MAX_CUES);
}

/* 一句话被切成首尾相接的几条（中间有人插话、转格式时常见）：接回一句，不然字幕列表和按句跳都会重复 */
function joined(cues) {
  const last = new Map(), out = [];
  for (const cue of cues) {
    const before = last.get(cue.text);
    if (before && cue.start - before.end < 0.1) before.end = Math.max(before.end, cue.end); else { out.push(cue); last.set(cue.text, cue); }
  }
  return out;
}

const languageOf = cues => judge(cues.flatMap(cue => cue.text.split('\n')));

/* 双语的一条轨拆成两条：中文和另一种（日、英、韩）。一行有假名就是日文；中日两行都没有假名（「了解」「明白」）时按这个文件里日文多半在上还是在下 */
function split(cues) {
  const moments = new Map();
  for (const cue of cues) {
    const key = cue.start.toFixed(2) + '|' + cue.end.toFixed(2);
    if (!moments.has(key)) moments.set(key, { start: cue.start, end: cue.end, lines: [] });
    moments.get(key).lines.push(...cue.text.split('\n'));
  }
  const all = [...moments.values()].filter(one => one.lines.some(script)), pair = kind => all.filter(({ lines }) => lines.some(line => script(line) === kind) && lines.some(line => script(line) === 'han'));
  const [kind, mixed] = ['kana', 'hangul', 'latin'].map(one => [one, pair(one)]).sort((one, other) => other[1].length - one[1].length)[0];
  if (!all.length || mixed.length < all.length * 0.4) return null;
  const last = mixed.filter(({ lines }) => script(lines.at(-1)) === kind).length * 2 >= mixed.length;
  const theirs = [], zh = [];
  for (const { start, end, lines } of all) {
    let own = lines.filter(line => script(line) === kind), chinese = lines.filter(line => script(line) === 'han');
    if (kind === 'kana' && !own.length && lines.length > 1) {
      const half = Math.ceil(lines.length / 2);
      [chinese, own] = last ? [lines.slice(0, half), lines.slice(half)] : [lines.slice(half), lines.slice(0, half)];
    }
    if (own.length) theirs.push({ start, end, text: own.join('\n') });
    if (chinese.length) zh.push({ start, end, text: chinese.join('\n') });
  }
  return { [kind === 'kana' ? 'ja' : kind === 'hangul' ? 'ko' : languageOf(theirs) || 'en']: theirs, zh };
}

/* 自动生成的字幕一句分几次往上滚：上一条已经出过的行去掉，只留新出来的 */
function unroll(cues) {
  const out = [];
  let shown = [];
  for (const cue of cues) {
    const lines = cue.text.split('\n'), fresh = lines.filter(line => !shown.includes(line));
    shown = lines;
    if (fresh.length) out.push({ ...cue, text: fresh.join('\n') }); else if (out.length) out.at(-1).end = Math.max(out.at(-1).end, cue.end);
  }
  return out.map((cue, at) => out[at + 1] && cue.end > out[at + 1].start ? { ...cue, end: out[at + 1].start } : cue).filter(cue => cue.end > cue.start);
}

/* 返回 { tracks: { 语言: 轨 }, signs: 招牌和歌词 }，双语的有两条轨。language 是这条轨自己标的语言；标了也没用文字对得上时才信（标着中文、里面全是假名的不少），
   认不出是哪种就写成空串 */
function open(bytes, { automatic = false, language = '' } = {}) {
  const text = Buffer.isBuffer(bytes) || bytes instanceof Uint8Array ? decode(bytes) : String(bytes);
  let [cues, signs] = apart(/^[ \t]*\[events\]/im.test(text) && /^[ \t]*dialogue[ \t]*:/im.test(text) ? ass(text) : timed(text));
  cues = joined(clean(cues).map(({ start, end, text }) => ({ start, end, text }))); signs = clean(signs);
  if (automatic) cues = unroll(cues);
  if (!cues.length) throw Error('VIDEO_SUBTITLE_EMPTY');
  const found = languageOf(cues);
  return { tracks: split(cues) || { [['ja', 'ko', 'zh'].includes(found) ? found : language || found]: cues }, signs };
}
const read = (bytes, options) => open(bytes, options).tracks;

module.exports = { open, read, decode, languageOf, MAX_BYTES };
