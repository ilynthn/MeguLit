// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 在线结果的文件名读成「干净的名字 + 标签」（services/remote-games/release-name.cjs：长文件名要好读，每条结果标出日文原版还是中文版、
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

/* 每条都要标出日文原版还是中文版。没有任何标记的按名字的文字判断：中文写的名字是中文版，其余是日文原版 */
test('其他真实写法：读得出的标上，没有标记的按名字判断日文原版还是中文版，名字里的别名留着', () => {
  assert.deepEqual(read('[5pb. & Nitroplus] 命运石之门0／Steins;Gate 0【Steam官方中文】.part1.rar'),
    { title:'命运石之门0／Steins;Gate 0', group:'', language:'translated', year:null, platforms:[], editions:['官中', 'Steam'], version:null }, '官方中文是官中');
  assert.deepEqual(read('[5pb. & Nitroplus] 命运石之门0／Steins;Gate 0【科学社】[V2.00(7.25)最终版].part2.rar'),
    { title:'命运石之门0／Steins;Gate 0', group:'科学社', language:'translated', year:null, platforms:[], editions:['最终版'], version:'v2.00' });
  assert.deepEqual(read('[AVG]命运石之门0 汉化免安装版'), { title:'命运石之门0', group:'', language:'translated', year:null, platforms:[], editions:['免安装版'], version:null });
  assert.deepEqual(read('[100826][Nitro+] STEINS;GATE.rar'), { title:'STEINS;GATE', group:'', language:'original', year:2010, platforms:[], editions:[], version:null }, '六位日期是年份');
  assert.deepEqual(read('千恋＊万花（日文）'), { title:'千恋＊万花', group:'', language:'original', year:null, platforms:[], editions:[], version:null });
  assert.deepEqual(read('STEINS;GATE RE:BOOT（命运石之门：重启）'), { title:'STEINS;GATE RE:BOOT（命运石之门：重启）', group:'', language:'translated', year:null, platforms:[], editions:[], version:null },
    '读不出标签的括号是别名，留着；别名是中文写的，算中文版');
  assert.deepEqual(read('STEINS;GATE 0'), { title:'STEINS;GATE 0', group:'', language:'original', year:null, platforms:[], editions:[], version:null }, '名字里的数字不是标签');
  assert.deepEqual(parse('命运石之门 (STEINS;GATE)').keys, ['命运石之门steinsgate', '命运石之门', 'steinsgate'], '中文名和原名都能拿来认作品');
  assert.equal(title('[170803][KEMCO] レイジングループ.7z'), 'レイジングループ');
});

/* 2026-12-18 审图：示例站甲把文件放在「命运石之门(STEINS;GATE)」文件夹里，文件名却是「运石之门(STEINS;GATE)(…)」，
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

test('聚合搜索从链接里拿到文件夹，缺字的文件名在结果里已经补全', () => {
  const { group } = require('../services/remote-games/aggregate.cjs');
  const url = name => 'https://example.invalid/files/' + encodeURIComponent('命运石之门(STEINS;GATE)') + '/' + encodeURIComponent(name);
  const site = group({ name:'示例站甲', tags:['NoReq'], items:[{ name:'运石之门(STEINS;GATE)(原版汉化).7z', url:url('运石之门(STEINS;GATE)(原版汉化).7z') }] });
  assert.equal(site.items[0].release.title, '命运石之门(STEINS;GATE)');
  assert.equal(site.items[0].name, '运石之门(STEINS;GATE)(原版汉化).7z', '原文件名照旧留着，悬停能看到');
});

/* 2026-12-19 店主截图（搜「魔女裁判」）：示例站丁、示例站戊、示例站丙、示例站己、示例站庚、示例站辛 的条目一个标签都没有，
   只有 files-a 的有；files-a 的 (iso+mds) 还留在名字里。每条都要标出日文原版还是中文版，镜像、补丁、全 CG 存档、版本也要标出来 */
test('截图里各站的条目都有标签：中文名是中文版，日文名是日文原版，iso+mds 是镜像', () => {
  const { group } = require('../services/remote-games/aggregate.cjs');
  const labels = (site, name) => {
    const r = group({ name:site, tags:[], items:[{ name, url:'https://example.invalid/' + encodeURIComponent(name) }] }).items[0].release;
    return [r.title, r.language, r.group, r.year, ...r.platforms, ...r.editions].filter(Boolean).join(' | ');
  };
  for (const site of ['示例站丁', '示例站戊', '示例站丙', '示例站己', '示例站庚'])
    assert.equal(labels(site, '魔法少女的魔女审判'), '魔法少女的魔女审判 | translated', site);
  assert.equal(labels('示例站辛', '魔法少女ノ魔女裁判'), '魔法少女ノ魔女裁判 | original');
  assert.equal(labels('月谣', '【官中】魔法少女的魔女审判／魔法少女ノ魔女裁判 [win+mac]'), '魔法少女的魔女审判／魔法少女ノ魔女裁判 | translated | Windows | Mac | 官中');
  assert.equal(labels('files-a', '魔女こいにっき 初回限定版 (iso+mds)'), '魔女こいにっき | original | 镜像 | 初回限定版');
  assert.equal(labels('files-a', 'いろは～秋の夕日に影ふみを～ (iso+mds)'), 'いろは～秋の夕日に影ふみを～ | original | 镜像');
  assert.equal(labels('files-a', 'フォーチュンクッキー (iso+mds)'), 'フォーチュンクッキー | original | 镜像');
  assert.equal(labels('files-a', '魔法少女メルル ～神々の至宝を求めて～ (ccd)'), '魔法少女メルル ～神々の至宝を求めて～ | original | 镜像');
  assert.equal(labels('files-a', '黒魔法少女サディスティック妖子 (bin+cue)'), '黒魔法少女サディスティック妖子 | original | 镜像');
  /* the words the owner listed, outside brackets too */
  assert.equal(labels('示例站丙', '白色相簿2 萌你妹汉化组'), '白色相簿2 | translated | 萌你妹汉化组');
  assert.equal(labels('示例站丙', '魔法少女ノ魔女裁判 全CG存档'), '魔法少女ノ魔女裁判 | original | 全CG存档');
  assert.equal(labels('示例站丙', '魔法少女ノ魔女裁判 补丁'), '魔法少女ノ魔女裁判 | original | 补丁');
  assert.equal(labels('示例站丁', '[ゆずソフト] 千恋＊万花 [Switch][繁中]'), '千恋＊万花 | translated | Switch');
  assert.equal(labels('示例站丁', 'Summer Pockets 通常版'), 'Summer Pockets | original | 通常版');
  assert.equal(labels('示例站丁', '魔女裁判.iso'), '魔女裁判 | original | 镜像');
});
