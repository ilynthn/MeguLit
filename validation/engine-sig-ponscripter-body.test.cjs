// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* PONScripter: the calls that put the message on its picture (tools/engine-sigs/ponscripter-body.cjs, the reference of the native matcher).
   A program that does not match is left alone: no hook, the game draws its own text. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B=require('../tools/engine-sigs/ponscripter-body.cjs'),{load,header}=require('../tools/engine-sigs/ponscripter-body-fixture.cjs'),fx=require('./fixtures/engine-sigs/ponscripter-body.json');
const engine=require('../core/engine-body.cjs'),Profiles=require('../core/profiles/index.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/\r\n/g,'\n');
const programs=Object.entries(fx.programs);
test('两个构建（GCC 4.8 和 15，一个单语言一个多语言）的每个位置都找到',()=>{
 assert.equal(programs.length,2);
 for(const [name,s] of programs)assert.deepEqual(B.find(load(s)),Object.fromEntries(Object.entries(s.expect).map(([k,v])=>[k,Number(v)])),name);
 assert.deepEqual(programs.map(([,s])=>Number(s.expect.language)>0),[false,true]);
});
test('少了任何一段画字代码就整部放弃，不装钩子',()=>{
 for(const [name,s] of programs)s.pieces.slice(0,7).forEach((p,i)=>assert.equal(B.find(load(s,i)),null,name+' without part '+i));
});
test('C++ 自测用的是同一批字节',()=>assert.equal(read('native/megulithook/selftest/ponscripterbody-snippets.h'),header(fx.programs)));
test('没人校准过的 PONScripter 游戏：引擎说句子由它自己给，阅读层就只听它，别的文本流不再当台词',()=>{
 const profile=Profiles.apply(Profiles.apply(Profiles.profileFor({engine:'nscripter'}),Profiles.loadEngine('nscripter').uncalibrated,'t'),Profiles.loadEngine('nscripter').uncalibratedReady,'t');
 const h={gamePid:()=>7,layoutFound(){},layoutNotNeeded(){}};
 assert.equal(engine.ownStream(profile,h),false,'the original nscr.exe keeps its own stream');
 engine.ready(h,'nscripter',engine.parse('ToMe_DRAWRUN engine=nscripter ready stream=own')?.ready===true);
 assert.equal(engine.ownStream(profile,h),true);
});
test('观察器编进 32 位钩子，在识别引擎时启动',()=>{
 assert.match(read('native/megulithook/build-x86.cmd'),/PonscripterBody\.h PonscripterBodySig\.h/);
 assert.match(read('native/megulithook/enginecontrol.cpp'),/^ {4}PonscripterBody::Arm\(\);/m);
});
