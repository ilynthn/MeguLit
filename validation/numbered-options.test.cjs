// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 WHITE ALBUM2（白色相簿2）：选项和台词走同一条文字流，一组选项接在上一句后面（「…。１．电话２．短信」），
   以前整组被当成下一句：游戏自己的选项被藏掉，画面上也没有原来那句。现在桥把带号的几行当选项送，原文留给游戏画。
   选项的识别框从「１．」开始，注音就偏左两个字；框要从选项本身开始（GalWindowBridge --self-test 里有同一条）。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),{cases}=require('./helpers/profile-cases.cjs'),{live}=require('./helpers/engine-body-live.cjs');
const native=f=>fs.readFileSync(path.join(__dirname,'..','native',f),'utf8');

test('只有选项带号的游戏把这件事告诉桥，别的游戏照旧',t=>{
 const wa2=Profiles.profileFor(cases(Profiles).find(([label])=>label.startsWith('game:white-album-2:'))[1]);
 assert.equal(live(t,wa2).hook.bridgeProfile().numberedOptions,true);
 for(const engine of ['leaf','siglus','kirikiri','bgi'])assert.equal(live(t,Profiles.profileFor({engine,exe:'Game.exe'})).hook.bridgeProfile().numberedOptions,undefined,engine);
});

test('带号的一行是选项，台词里的数字不是；桥的自检管着整组怎么拆',()=>{
 const bridge=native('HookBridge.cs'),row=new RegExp(bridge.match(/bool NumberedRow\(string text\)\{return [\w.]+\(text\?\?"",@"([^"]+)"/)[1]);
 for(const option of ['１．電話をかける','２．メールを送る'])assert.ok(row.test(option),option);
 for(const line of ['「もう１１月」','１１月も終わりだからな','電話をかける'])assert.ok(!row.test(line),line);
 assert.match(bridge,/NumberedSelfTest\(\)[^;]*[)&|]/);assert.ok(bridge.split('NumberedSelfTest()').length>2,'自检里跑它');
});

test('选项的框从号后面开始，选项自己带号的不动',()=>{
 const locator=native('PageLocator.cs'),number=new RegExp(locator.match(/Regex RowNumber = new [\w.]+\("([^"]+)"\)/)[1].replace(/\\\\/g,'\\'));
 assert.equal('１ ． 電 話'.match(number)[0].replace(/\s/g,''),'１．');assert.ok(!number.test('10年前の話'));
 assert.match(locator,/f\.First == f\.Last \? AfterNumber\(rows\[i\], option\)/);
 assert.match(locator,/if \(row\.Text == null \|\| RowNumber\.IsMatch\(option\)\) return row\.Box;/);
});
