// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 WHITE ALBUM2（白色相簿2）: a save made while MeguLit hid the original held blanks, so the game without MeguLit opened it with an
   empty message and an empty row in its save list. The blanks were put into the script's string, and the game made its message, its
   backlog and its save of it. The line is hidden where its characters are drawn now (native/megulithook/LeafBody.h; what it does to the
   game's text is replayed by native/megulithook/selftest/leafbody.cpp). The game draws a loaded message without its script then, so
   the hook says that line itself, and whether the message is on the screen. Here: the reader takes both. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {replay}=require('./helpers/hook-replay.cjs'),Profiles=require('../core/profiles/index.cjs'),Body=require('../core/engine-body.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/\r\n/g,'\n');
const EXE='c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b',T=Date.UTC(2026,11,26,5,30);
const line=(t,text)=>({t:T+t,m:{type:'hookSource',text,sourceName:'EmbedLeaf',sourceCode:'EXHBXN0@51554:WA2.exe'}});
const said=(t,what)=>({t:T+t,m:{type:'hookEngineDraw',engine:'leaf',line:'ToMe_DRAWRUN engine=leaf '+what}});
const run=rows=>replay(rows,{name:'WA2.exe',profile:Profiles.profileFor({engine:'leaf',exe:'WA2.exe',exeSha256:EXE,title:'WHITE ALBUM2'})});
const shown=r=>r.events.filter(e=>typeof e?.hookSource==='string'&&e.hookSource).map(e=>e.hookSource);
const A='「昨日のレポート、もう出した？」',B='俺とは、関係のない場所だったはずなのに。';

test('a save loaded one line back: its line is read although it was the line before',()=>{
 assert.deepEqual(shown(run([line(0,A),line(4000,B),said(9000,'loaded=1'),line(9010,A)])),[A,B,A]);
 assert.deepEqual(shown(run([line(0,A),line(4000,B),line(9010,A)])),[A,B],'without the word of the game it is a line drawn again, as before');
});

test('the reader leaves and comes back with the message window',()=>{
 const r=run([line(0,A),said(3000,'window=0'),said(6000,'window=1')]);
 assert.deepEqual(r.events.filter(e=>e?.type==='hookDialog').map(e=>[e.engine,e.visible,e.reason]),[['leaf',false,'window'],['leaf',true,'window']]);
});

test('a line read after its window has left does not come back over the next scene',()=>{
 const {Immersion}=require('../core/immersion.cjs');let now=1e6;
 const hooks={profile:Profiles.profileFor({engine:'leaf',exe:'WA2.exe',exeSha256:EXE}),gamePid:()=>7,hidingWanted:true},reader=new Immersion(()=>{},()=>now);
 hooks.emit=m=>{if(m.type==='hookDialog')reader.engine(m.visible,m.engine,m.settled===true);};
 reader.configure({immersion:true,dialogDetection:'hook'});reader.undrawn=()=>Body.undrawn(hooks);
 const said=what=>Body.receive(hooks,'ToMe_DRAWRUN engine=leaf '+what);
 said('window=1');reader.source(A,'leaf','live');now+=2000;reader.tick();assert.equal(reader.visible,true);
 said('window=0');now+=90;reader.source(B,'leaf','live');now+=2000;reader.tick();
 assert.equal(reader.visible,false);
 said('window=1');now+=300;reader.tick();assert.equal(reader.visible,true,'the window comes with its line');
});

test('the save page lies over a line that stands: the scene probe looks for its return',()=>{
 const {GalNative}=require('../core/gal-native.cjs');
 const covered=(...lines)=>{
  const sent=[],hooks={profile:Profiles.profileFor({engine:'leaf',exe:'WA2.exe',exeSha256:EXE}),gamePid:()=>7,emit(){},hidingWanted:true,wanted:true};
  for(const what of lines)Body.receive(hooks,'ToMe_DRAWRUN engine=leaf '+what);
  GalNative.prototype.visualEvent.call({hooks,send:m=>sent.push(m),artScan(){}},{type:'dialogScene',visible:false});
  return sent.filter(m=>m.type==='visualActivity').at(-1);
 };
 assert.equal(covered('window=1').lineStands,true);
 assert.equal(covered().lineStands,undefined);
 assert.equal(covered('window=1','window=0').lineStands,undefined,'the message went: nothing comes back');
});

test('the bridge passes on what the Leaf hook says',()=>{
 assert.deepEqual(Body.parse('ToMe_DRAWRUN engine=leaf loaded=1'),{engine:'leaf',loaded:1});
 const re=/\{var body=Regex\.Match\(s\?\?"","([^"]+)"\);/.exec(read('native/HookBridge.cs'));
 for(const what of ['loaded=1','window=0','window=1'])assert.match('ToMe_DRAWRUN engine=leaf '+what,new RegExp(re[1]));
});

test('the hook writes no blank into the script\'s string, and is built and tested',()=>{
 const cpp=read('native/megulithook/Leaf.cpp'),at=cpp.indexOf('void hook2a(');
 assert.ok(at>0);const embed=cpp.slice(at,cpp.indexOf('\n  }\n',at));
 assert.ok(embed.indexOf('LeafBody::Answered(')>0&&embed.indexOf('LeafBody::Answered(')<embed.indexOf('s->ecx = '),'asked before the string is replaced');
 const b=read('native/megulithook/build-x86.cmd'),copy=/for %%F in \(Leaf\.cpp LeafBody\.h\) do copy [^\n]*engine32/.exec(b);
 assert.ok(copy&&copy.index<b.search(/^cmake -S /m));
 assert.match(read('native/megulithook/selftest/run.cmd'),/run-leaf\.cmd/);
});
