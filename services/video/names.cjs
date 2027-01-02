// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 从文件名里认出片名、第几季和第几集。认不出片名就给空的，由用户自己起名；不联网。 */
const TAG = /^(?:\d{3,4}[pi]|[248]k|\d{3,4}x\d{3,4}|x26[45]|h\.?26[45]|hevc(?:-?10(?:bit)?)?|avc|av1|10-?bit|8-?bit|ma10p|hi10p|main10|flac|aac|ac3|e-?ac-?3|dts|opus|mp3|ddp?\d?(?:\.\d)?|web-?(?:rip|dl)|bd-?rip|blu-?ray|bdmv|bd|dvd-?rip|dvd|tv-?rip|remux|hdr10?|sdr|chs|cht|gb|big5|jpn?|jp-?sc|jp-?tc|sub(?:s|bed)?|dub|multi|v\d|mkv|mp4|[0-9a-f]{8})$/i;
const EPISODE = [
  [/\bS(\d{1,2})[ ._-]*E(\d{1,4})(?:v\d)?\b/i, 2, 1], [/第\s*(\d{1,4}(?:\.5)?)\s*[話话集回]/u, 1], [/(?:^|[ ._-])(?:EP?|#)\s*(\d{1,4}(?:\.5)?)(?:v\d)?(?=$|[ ._\-[(])/i, 1],
  [/\[(\d{1,3}(?:\.5)?)(?:v\d|\s*END)?\]/i, 1], [/\s[-–—]\s*(\d{1,4}(?:\.5)?)(?:v\d)?(?=$|[ ._[(])/, 1], [/^(\d{1,3})$/, 1], [/[ _](\d{2,3})(?:v\d)?$/, 1]
];
const SEASON = [/第\s*([一二三四五六七八九十\d]+)\s*[期季]/u, /\b(\d)(?:st|nd|rd|th) Season\b/i, /\bSeason\s*(\d{1,2})\b/i, /\bS(\d{1,2})\b(?!\s*E?\d)/i, /シーズン\s*(\d{1,2})/u];

function parse(value) {
  let text = String(value || '').normalize('NFKC').replace(/\.(mkv|mp4|m4v|webm|mov|m2ts|ts|avi|m3u8|m4b|m4a|mp3|aac|flac|ogg|opus|wav)$/i, '').replace(/(?<=[\d\])】])\s*(END|完)$/i, '').trim(), episode = null, season = null;
  if (!/\s/.test(text)) text = text.replace(/_/g, ' ').replace(/(?<=\D)\.|\.(?=\D)/g, ' ');
  for (const [pattern, at, seasonAt] of EPISODE) {
    const hit = pattern.exec(text);
    if (!hit) continue;
    episode = Number(hit[at]); if (seasonAt) season = Number(hit[seasonAt]);
    /* 集数后面的是这一集的题目和规格，不是片名；[05] 这种放在片名括号后面的照样切掉 */
    text = text.slice(0, hit.index) || text.slice(hit.index + hit[0].length);
    break;
  }
  if (season === null) for (const pattern of SEASON) { const hit = pattern.exec(text); if (hit) { const cn = '一二三四五六七八九十'.indexOf(hit[1]); season = cn >= 0 ? cn + 1 : Number(hit[1]) || null; break; } }
  const boxes = [];
  let bare = text.replace(/[[【(]([^\]】)]*)[\]】)]/g, (_, inside) => { boxes.push(inside.trim()); return ' '; });
  bare = bare.split(/\s+/).filter(word => !TAG.test(word)).join(' ').replace(/^[\s\-–—.,]+|[\s\-–—.,]+$/g, '');
  /* 整个名字都写在括号里（[组名][片名][05][1080p]）：第一格是组名，第二格才是片名 */
  const title = bare || boxes.filter(one => one && !one.split(/[\s_&,]+/).every(word => TAG.test(word)))[boxes.length > 1 ? 1 : 0] || '';
  return { title: /^\d*$/.test(title) || /^(index|playlist|master|video|stream|output|movie|file|new folder|新建文件夹)$/i.test(title) ? '' : title.slice(0, 200), season, episode };
}
/* 「第几季」按界面语言写；服务器自己起了名字的季照原样 */
const PLAIN = /^(?:season|シーズン|第)?\s*\d+\s*(?:季|期)?$/i, EXTRA = /^(?:season 0|specials?|特别篇|特別編|スペシャル)$/i;
const SAID = { zh: ['特别篇', n => `第 ${n} 季`], en: ['Specials', n => `Season ${n}`], ja: ['スペシャル', n => `シーズン ${n}`] };
const seasonName = (name, number, locale) => { const [extra, say] = SAID[locale] || SAID.zh; return EXTRA.test(name) || !name && number === 0 ? extra : number > 0 && (!name || PLAIN.test(name)) ? say(number) : name; };
const fold = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

/* 季另外写在片名后面，片名里就不留；只写着「第2期」的留着 */
const bare = (title, season) => season === null ? title : SEASON.reduce((text, pattern) => text.replace(pattern, ' '), title).replace(/\s+/g, ' ').trim() || title;
/* 一堆文件（{ id, name }）归成几部：片名和季都一样、又都写着集数的算一部，其余各算一部。按原来的先后排，分集按集数排 */
function together(files, place) {
  const groups = new Map(), home = parse(place);
  for (const file of files) {
    const known = parse(file.name), episode = Number.isFinite(known.episode), season = known.season ?? (episode ? home.season : null), key = episode ? fold(known.title) + '#' + (season ?? '') : '=' + file.id;
    if (!groups.has(key)) { const guess = bare(known.title || (episode ? home.title : ''), season); groups.set(key, { key, guess, season, title: guess || (episode && place) || file.name.replace(/\.[a-z0-9]{2,4}$/i, ''), files: [] }); }
    groups.get(key).files.push({ ...file, number: known.episode });
  }
  for (const one of groups.values()) one.files.sort((a, b) => a.number - b.number);
  return [...groups.values()];
}
/* 第二季起把季写在片名后面 */
const titled = (one, locale) => one.season > 1 || one.season === 0 ? one.title + ' ' + seasonName('', one.season, locale) : one.title;

module.exports = { parse, bare, fold, seasonName, together, titled };
