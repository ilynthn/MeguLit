// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 ときめきメモリアル Girl's Side 4th Heart（心跳回忆 GS4）on Eden with its table rows switched off, read by the hook's
   generic Unity setters (#2537). Three things went wrong live: the typewriter's steps came as one string 「（わ（わた（わたし…」 and
   the reader got nothing; a debug console (a Unity text the game fills with its CRIWARE log) was selected before the dialogue; and
   a click during the typewriter finished the line through another caller of the same component, so the dialogue stream stopped at
   「…俺は暫くひとり」 and the whole line went to the auxiliary text. The fixture is what HookBridge received live (one U+001E after
   each setter call, native/megulithook/YuzuEngine.cpp); it is replayed through the real bridge and HookNative. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const ED=require('../core/engine-draw.cjs');
const {replay}=require('./helpers/hook-replay.cjs');

const profile=profileFor({engine:'Yuzu',exe:'D:/emu/eden/eden.exe',title:"ときめきメモリアル Girl's Side 4th Heart"});
const fixture=path.join(__dirname,'fixtures','gs4-yuzu-unity-setters.json');
const DIALOGUE='2005653f630:0:e13e511231da54a0';
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('Switch 层默认开 Unity 通用 setter：控制文件带 #yuzuunity，桥接拿到 CRIWARE 日志行规则；全局默认不变',()=>{
 assert.equal(profile.engine,'yuzu');
 assert.equal(profile.source.yuzuUnitySetters,true,'the Switch layer (core/profiles/engines/yuzu.cjs) turns the generic setters on');
 assert.equal(profileFor({}).source.yuzuUnitySetters,false,'the kernel default stays off');
 assert.deepEqual(profileFor({}).source.logStreamLines,[],'the kernel default names no log');
 assert.match(ED.krkrControlText(ED.settings(profile),new Map()),/\r\n#yuzuunity\r\n/,'the hook is told through the control file');
 assert.doesNotMatch(ED.krkrControlText(ED.settings(profileFor({engine:'unity'})),new Map()),/#yuzuunity/,'only the yuzu engine');
 assert.deepEqual(HookNative.prototype.bridgeProfile.call({profile}).logStreamLines,['^\\[CRIWARE\\] ']);
 const engine=read('native/megulithook/YuzuEngine.cpp');
 assert.match(engine,/UnitySettersWanted\(control\)/,'the hook reads #yuzuunity from the control file');
 assert.match(engine,/!TitleHasRows\(title\)/,'a title the table has rows for keeps its own hooks');
 assert.match(engine,/u'\\x1e'/,'each generic setter call ends with U+001E');
 assert.doesNotMatch(engine,/MEGULIT_GUEST_ENGINE|MEGULIT_GUEST_SKIP_TABLE/,'no environment switch');
});

test('GS4 实机消息回放：打字机各步取最后整句，CRIWARE 日志不当台词，点击补全的整句仍在台词流，每句只进阅读层一次',t=>{
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'gs4-setters-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'Replay.exe');
 const sources=['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:YuzuUnitySetterReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(n=>'/reference:'+n+'.dll'),
  path.join(__dirname,'helpers','YuzuUnitySetterReplay.cs'),...sources.map(n=>path.join(__dirname,'../native',n+'.cs'))]);
 const run=spawnSync(exe,[JSON.stringify(HookNative.prototype.bridgeProfile.call({profile})),fixture,DIALOGUE],{cwd:root,windowsHide:true,
  timeout:60000,maxBuffer:64<<20,env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root},encoding:'utf8'});
 assert.ifError(run.error);assert.equal(run.status,0,run.stderr);
 const rows=run.stdout.trim().split(/\r?\n/).map(l=>JSON.parse(l));
 const texts=rows.filter(r=>r.m.type==='hookSource'||r.m.type==='hookAuxText').map(r=>r.m);
 assert.ok(texts.every(m=>!m.text.includes('\u001e')),'no setter-call separator reaches the reader');
 assert.ok(texts.every(m=>!m.text.includes('[CRIWARE]')),'the debug console is never the dialogue nor auxiliary text');
 const whole='で、父さんたちはまだアッチで仕事してる。\nこっちの骨董屋にはおじいちゃんがいるし、\n俺は暫くひとりで自宅の方に住むことにした。';
 assert.ok(texts.some(m=>m.type==='hookSource'&&m.text===whole),'the line a click finished is the dialogue stream\'s line');
 assert.ok(!texts.some(m=>m.type==='hookAuxText'&&m.text===whole),'... not an auxiliary text');
 const {events}=replay(rows.map(r=>({t:1000+r.t,m:r.m})),{profile,name:'eden.exe'});
 const shown=events.filter(e=>Object.prototype.hasOwnProperty.call(e,'hookSource')&&e.hookSource).map(e=>e.hookSource);
 const from=shown.indexOf('（わたしも明日から高校一年生。');
 assert.ok(from>=0,'the first line reaches the reader');
 assert.deepEqual(shown.slice(from),[
  '（わたしも明日から高校一年生。','名門『はばたき学園』の入学式か……','ドキドキするなぁ）',
  '４月からこっちの高校に通うの、もうダメかと思ったけど、なんとかギリギリで間に合った。',
  'で、父さんたちはまだアッチで仕事してる。','こっちの骨董屋にはおじいちゃんがいるし、俺は暫くひとりで自宅の方に住むことにした。',
  'あの大きなおうちにひとりで暮らすの？','じゃあ、もし困ったことがあったら――','それより。',
  '……おまえ、覚えてる？','あの時のこと。','あの時……？'],'each sentence of the game\'s box once, in order, none cut short');
});
