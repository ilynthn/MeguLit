// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 下载源的文件名读成「干净的名字 + 标签」（services/remote-games/release-name.cjs，2026-12-18 店主：长文件名要好读，每条下载源标生肉熟肉、
   年份、平台、版本；规则只写一份，安装目录名 volumes.title 也用它）。样本是在线搜索真实返回过的文件名和标题。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../services/remote-games/release-name.cjs');
const { title } = require('../services/remote-games/volumes.cjs');

const LONG = '[MAGES.×Nitroplus（ニトロプラス）][20100826]STEINS;GATE[v2002][Windows][KFC特创组×无节操汉化组&V1.1＋修正][20120614][CHS].rar';
const read = name => { const r = parse(name); return { title:r.title, group:r.group, language:r.language, year:r.year, platforms:r.platforms, editions:r.editions, version:r.version }; };

test('真实的长文件名：作品名干净，汉化组单独拿出来，日期、语言、平台、版本变成标签，VNDB 作品号不当版本', () => {
  const r = parse(LONG);
  assert.deepEqual(read(LONG), { title:'STEINS;GATE', group:'KFC特创组×无节操汉化组', language:'translated', year:2010, platforms:['Windows'], editions:[], version:'v1.1' });
  assert.equal(r.vndb, 'v2002', '[v2002] 是 VNDB 作品号：拿来认作品，不显示成版本');
  assert.ok(!/20100826|20120614|CHS|Windows|v2002|MAGES|Nitroplus|\.rar/.test(r.title + r.group), '变成标签的片段和出品方不留在名字里');
  assert.equal(title(LONG), 'STEINS;GATE', '安装目录名用同一套规则');
});

test('其他真实写法：读得出的标上，读不出的不标，名字里的别名留着', () => {
  assert.deepEqual(read('[5pb. & Nitroplus] 命运石之门0／Steins;Gate 0【Steam官方中文】.part1.rar'),
    { title:'命运石之门0／Steins;Gate 0', group:'', language:'translated', year:null, platforms:[], editions:['官中', 'Steam'], version:null }, '官方中文是官中');
  assert.deepEqual(read('[5pb. & Nitroplus] 命运石之门0／Steins;Gate 0【科学社】[V2.00(7.25)最终版].part2.rar'),
    { title:'命运石之门0／Steins;Gate 0', group:'科学社', language:'translated', year:null, platforms:[], editions:['最终版'], version:'v2.00' });
  assert.deepEqual(read('[AVG]命运石之门0 汉化免安装版'), { title:'命运石之门0', group:'', language:'translated', year:null, platforms:[], editions:['免安装版'], version:null });
  assert.deepEqual(read('[100826][Nitro+] STEINS;GATE.rar'), { title:'STEINS;GATE', group:'', language:null, year:2010, platforms:[], editions:[], version:null }, '六位日期是年份');
  assert.deepEqual(read('千恋＊万花（生肉）'), { title:'千恋＊万花', group:'', language:'raw', year:null, platforms:[], editions:[], version:null });
  assert.deepEqual(read('STEINS;GATE RE:BOOT（命运石之门：重启）'), { title:'STEINS;GATE RE:BOOT（命运石之门：重启）', group:'', language:null, year:null, platforms:[], editions:[], version:null },
    '读不出标签的括号是别名，留着');
  assert.deepEqual(read('STEINS;GATE 0'), { title:'STEINS;GATE 0', group:'', language:null, year:null, platforms:[], editions:[], version:null }, '名字里的数字不是标签');
  assert.deepEqual(parse('命运石之门 (STEINS;GATE)').keys, ['命运石之门steinsgate', '命运石之门', 'steinsgate'], '中文名和原名都能拿来认作品');
  assert.equal(title('[170803][KEMCO] レイジングループ.7z'), 'レイジングループ');
});

/* 2026-12-18 审图：真红小站把文件放在「命运石之门(STEINS;GATE)」文件夹里，文件名却是「运石之门(STEINS;GATE)(…)」，
   三条都显示成缺字的名字，而且 Steam汉化版、Steam官中、原版汉化读成一样 */
test('站点把文件名开头切掉了字：按所在文件夹补全；括号里的官中、原版是不同的版本', () => {
  const folder = '命运石之门(STEINS;GATE)';
  const shown = name => { const r = parse(name, { folder }); return [r.title, ...r.editions].join(' '); };
  assert.deepEqual(['运石之门(STEINS;GATE)(Steam汉化版).7z', '运石之门(STEINS;GATE)(Steam官中).7z', '运石之门(STEINS;GATE)(原版汉化).7z'].map(shown),
    ['命运石之门(STEINS;GATE) Steam', '命运石之门(STEINS;GATE) 官中 Steam', '命运石之门(STEINS;GATE) 原版']);
  assert.deepEqual(parse('运石之门(STEINS;GATE)(Steam官中).7z', { folder }).keys, parse(folder).keys, '补全后和同一部作品认到一起');
  assert.equal(parse('命运石之门:ELITE(STEINS;GATE ELITE).7z', { folder }).title, '命运石之门:ELITE(STEINS;GATE ELITE)', '文件名本来完整的不动');
  assert.equal(parse('0（STEINS;GATE 0)(官中).7z', { folder:'命运石之门 0 (STEINS;GATE 0)' }).title, '0（STEINS;GATE 0)', '差得多的不算切掉，不乱补');
  assert.equal(parse('运石之门(STEINS;GATE).7z').title, '运石之门(STEINS;GATE)', '不知道文件夹时照原样');
  assert.deepEqual(read('[MAGES.×Nitroplus（ニトロプラス）][20151210]STEINS;GATE 0[v17102][PlayStation 3][科学社][20170727][CHS].rar').platforms, ['PS3']);
});

test('searchgal 从链接里拿到文件夹，缺字的文件名在结果里已经补全', () => {
  const { group } = require('../services/remote-games/searchgal.cjs');
  const url = name => 'https://example.invalid/files/' + encodeURIComponent('命运石之门(STEINS;GATE)') + '/' + encodeURIComponent(name);
  const site = group({ name:'真红小站', tags:['NoReq'], items:[{ name:'运石之门(STEINS;GATE)(原版汉化).7z', url:url('运石之门(STEINS;GATE)(原版汉化).7z') }] });
  assert.equal(site.items[0].release.title, '命运石之门(STEINS;GATE)');
  assert.equal(site.items[0].name, '运石之门(STEINS;GATE)(原版汉化).7z', '原文件名照旧留着，悬停能看到');
});
