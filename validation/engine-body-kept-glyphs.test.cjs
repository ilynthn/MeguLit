// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 字只画一次、存成字图反复贴的老游戏（引擎没人认得）：按字藏的那层会在字图里留洞，所以一直不藏；学好位置后试藏两次，原文都在，
   整局放弃，那两句画了两层。引擎侧（native/megulithook/KeptGlyphs.h，自测 selftest/keptglyphs.cpp）找到贴字的那一步以后说一声，这里走到阅读层 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const record=(kind,m,text,x,y)=>`ToMe_DRAWRUN engine=keptglyphs ${kind}=${m} at=0 canvas=800,600 size=21 color=fff0f0e0 pen=${[...text].map((_,i)=>`${x+i%26*23},${y+Math.floor(i/26)*31},21`).join(';')} text=${text}`;
/* a game whose engine nobody knows, running, its text read from a stream nothing can be written back to */
function running(t,input={exe:'D:/g/old.exe'}){
 const g=live(t,Profiles.profileFor(input),{client:[800,600]}),run=g.hook.constructor.runOf(424243,'1');
 g.hook.setProfile(Profiles.profileFor(input),input,run);return g;
}
const found=g=>{g.hook.learnEngine('keptglyphs');B.ready(g.hook,'keptglyphs');g.place.profile=g.hook.profile;};
test('引擎没人认得的游戏：引擎侧找到贴字的那一步，学到一半也马上改走它，向游戏要的只有藏正文',t=>{
 const g=running(t);assert.equal(g.hook.profile.placement.calibrateThenHide,true);
 assert.doesNotMatch(ED.krkrControlText(ED.settings(g.hook.profile)),/body=1/);
 found(g);
 assert.match(g.hook.profile.layers,/engine-uncalibrated-ready/);assert.equal(g.hook.profile.placement.calibrateThenHide,false);
 assert.equal(ED.krkrControlText(ED.settings(g.hook.profile)).split('\r\n')[0],'#cfg roles=0 embed=0 zh=1 srcHide=1 body=1');
 assert.equal(g.hook.bridgeProfile().bodyStream,undefined,'文本还是原来那条流');
});
test('藏住的句子一层，画在游戏自己的位置：行首空格、每行字数、行距都是游戏的；清页一起收走',t=>{
 const g=running(t);found(g);g.hook.hidingWanted=true;
 const text='その男は、革張りの椅子に腰掛けながら、青年へと向けてそう口を開いた。';
 B.receive(g.hook,record('typing',1,text,63,501));B.receive(g.hook,record('body',1,text,63,501));
 const lines=g.page().lines;assert.equal(lines.length,1);assert.equal(lines[0].text,text);
 assert.deepEqual(lines[0].rects[0].slice(0,2),[63,501],'缩进的一格');
 assert.equal(lines[0].rects.filter(r=>r[1]===501).length,26,'第一行 26 字');
 assert.deepEqual(lines[0].rects[26].slice(0,2),[63,532],'行距 31');
 B.receive(g.hook,'ToMe_DRAWRUN engine=keptglyphs cleared=1');assert.deepEqual(g.page().lines,[]);
});
test('有自己那份配置的引擎、校准过的游戏：不换',t=>{
 const g=running(t,{engine:'bgi',exe:'D:/g/bgi.exe'});B.ready(g.hook,'bgi');const was=g.hook.profile;found(g);
 assert.equal(g.hook.profile,was);assert.match(g.hook.profile.layers,/engine-uncalibrated-ready/);
 const known=Profiles.profileFor({engine:'keptglyphs',layoutReady:'keptglyphs',exe:'D:/g/known.exe',officialGame:{source:{scriptReading:true}}});
 assert.doesNotMatch(ED.krkrControlText(ED.settings(known)),/body=1/);
});
test('观察器编进两个钩子，接在 GDI 藏字上，桥放行它的记录',()=>{
 for(const f of ['build-x86.cmd','build-x64.cmd'])assert.match(read('native/megulithook/'+f),/ KeptGlyphs\.h /);
 assert.match(read('native/megulithook/enginecontrol.cpp'),/^ {4}KeptGlyphs::Arm\(\);/m);
 assert.match(read('native/HookBridge.cs'),/ToMe_DRAWRUN engine=\([a-z|]*\|keptglyphs\) \(\?:body\|shown\|typing/);
 assert.match(read('native/HookBridge.cs'),/engine=keptglyphs found"\)return new\{type="hookEnginePackage",engine="keptglyphs"\}/);
});
