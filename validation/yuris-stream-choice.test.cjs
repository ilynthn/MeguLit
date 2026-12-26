// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 (independent review of #2692) a YU-RIS build of the macro kind (0.555, Monochrome Empire) never ends a message with
   RETURNCODE: its message stream stays silent and YU-RIS2 (the TextOutA stream) is the only one that carries the dialogue. The
   uncalibrated layer took YU-RIS2 off the choice as soon as the game's data named CG, so nothing of such a game was read. The real
   HookBridge is run here with the profile the reader sends it. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs'),Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const TABLE={cg:1,cgX:3,cgY:4,canvas:[800,600]};
const LINE='それは、とても静かな朝だった。',NEXT='空には雲ひとつなく、風もない。',THIRD='遠くで鳥の声がするだけだ。';
let exe='',root='';
test.before(()=>{
 root=fs.mkdtempSync(path.join(os.tmpdir(),'yuris-streams-'));exe=path.join(root,'Replay.exe');
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:YurisStreamReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(n=>'/reference:'+n+'.dll'),
  path.join(__dirname,'helpers','YurisStreamReplay.cs'),
  ...['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'].map(n=>path.join(__dirname,'../native',n+'.cs'))]);
});
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
function reader(input={}){
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);
 h.trace=()=>{};h.identity='42|1';h.yurisTable={exe:'',table:TABLE};
 h.profileInput={engine:'yuris',...input};h.profileRun='42|1';h.profile=Profiles.profileFor(h.profileInput);
 return h;
}
const chosen=(profile,lines)=>execFileSync(exe,[JSON.stringify(profile),...lines.flat()],{cwd:root,windowsHide:true,timeout:60000,encoding:'utf8',
 env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root}}).trim().split(/\r?\n/);

test('a build whose message stream never speaks is read through YU-RIS2, as before the layer',t=>{
 const h=reader();t.after(()=>h.stop());
 assert.deepEqual(chosen(h.bridgeProfile(),[['YU-RIS2',LINE],['YU-RIS2',NEXT]]),['YU-RIS2','YU-RIS2']);
});

test('the message stream takes the dialogue at its first line, also from a font stream the title screen chose, and keeps it',t=>{
 const h=reader();t.after(()=>h.stop());
 assert.deepEqual(chosen(h.bridgeProfile(),[['EmbedYURISMessage','――…………。'],['YU-RIS2',LINE],['EmbedYURISMessage',NEXT]]),
  ['EmbedYURISMessage','EmbedYURISMessage','EmbedYURISMessage']);
 assert.deepEqual(chosen(h.bridgeProfile(),[['YU-RIS2',LINE],['EmbedYURISMessage','――…………。'],['YU-RIS2',NEXT]]),
  ['YU-RIS2','EmbedYURISMessage','EmbedYURISMessage']);
});

test('a game this PC had calibrated by itself, whose remembered stream is YU-RIS2, is handed to the message stream',t=>{
 const h=reader({auto:{calibrate:{positionSource:'glyph',hideMethod:'hide'},placement:{firstLineAnchor:'glyph'}}});t.after(()=>h.stop());
 assert.deepEqual(chosen(h.bridgeProfile(),[['YU-RIS2',LINE],['EmbedYURISMessage',NEXT],['YU-RIS2',NEXT],['EmbedYURISMessage',THIRD]]),
  ['YU-RIS2','EmbedYURISMessage','EmbedYURISMessage','EmbedYURISMessage']);
});

test('a build that keeps no positions where they are read goes back to the streams it had without the layer',t=>{
 const h=reader();t.after(()=>h.stop());
 const before=h.bridgeProfile();
 assert.equal(h.hookDrawProfile().draw.yurisBody,true);
 require('../core/yuris-draw.cjs').receive(h,'ToMe_DRAWRUN engine=yuris body=off');
 assert.match(h.profile.layers,/engine-uncalibrated\+advice-off/,'only what holds for every engine stays');
 assert.equal(h.profile.hide.preflight,Profiles.profileFor({}).hide.preflight,'its hide keys go too');
 assert.equal(h.hookDrawProfile().draw.yurisMessage,false,'the hook is asked for nothing');
 assert.deepEqual(chosen(before,[['EmbedYURISMessage',LINE],['profile',JSON.stringify(h.bridgeProfile())],['YU-RIS2',NEXT],['YU-RIS2',THIRD]]),
  ['EmbedYURISMessage','-','YU-RIS2','YU-RIS2']);
 // another run of the game starts with the layer again
 h.identity='43|2';h.profileRun='43|2';h.profile=Profiles.profileFor(h.runInput(h.profileInput,'43|2'));
 assert.match(h.profile.layers,/engine-uncalibrated/);assert.equal(h.hookDrawProfile().draw.yurisBody,true);
});

/* CatSystem2 (draw.cs2Plane): the same choice for the message window's text plane */
test('a CatSystem2 game nobody calibrated is read at its text plane, also after another stream spoke first',()=>{
 const profile={cs2Plane:true,keepStream:['^EmbedCS2Plane$']};
 assert.deepEqual(chosen(profile,[['EmbedCS2Plane','「……え？」'],['EmbedCS2',NEXT],['EmbedCS2Plane',LINE]]),['EmbedCS2Plane','EmbedCS2Plane','EmbedCS2Plane']);
 assert.deepEqual(chosen(profile,[['CatSystem2',LINE],['EmbedCS2Plane',LINE],['EmbedCS2',THIRD],['CatSystem2',NEXT],['EmbedCS2Plane',NEXT]]),
  ['CatSystem2','EmbedCS2Plane','EmbedCS2Plane','EmbedCS2Plane','EmbedCS2Plane']);
 assert.deepEqual(chosen(profile,[['EmbedCS2',LINE],['EmbedCS2',NEXT]]),['EmbedCS2','EmbedCS2'],'a build without such a plane: the script stream');
});

/* 2026-12-26 (cloud runs: two YU-RIS games and a CatSystem2 one showed every line 0.2 s after the original had left its box). The text
   host holds a line until its stream has been quiet for 180 ms, in case more characters are typed; a message these hooks hand over is
   finished. */
test('a stream that hands over the whole message is not waited on for more of it; every other stream still is',t=>{
 const h=reader();t.after(()=>h.stop());
 const profile=h.bridgeProfile(),plane={cs2Plane:true,keepStream:['^EmbedCS2Plane$']};
 assert.deepEqual(chosen(profile,[['EmbedYURISMessage',LINE],['quiet',''],['EmbedYURISMessage',NEXT],['quiet','']]),['EmbedYURISMessage','30','EmbedYURISMessage','30']);
 assert.deepEqual(chosen(plane,[['EmbedCS2Plane',LINE],['quiet','']]),['EmbedCS2Plane','30']);
 // the font stream a title screen chose types; the message stream takes over with its first line
 assert.deepEqual(chosen(profile,[['YU-RIS2',LINE],['quiet',''],['EmbedYURISMessage',NEXT],['quiet','']]),['YU-RIS2','180','EmbedYURISMessage','30']);
 assert.deepEqual(chosen(plane,[['EmbedCS2',LINE],['quiet','']]),['EmbedCS2','180']);
 // the same stream without the layer that makes it the message itself, and a layer withdrawn while it is read
 assert.deepEqual(chosen({},[['EmbedYURISMessage',LINE],['quiet','']]),['EmbedYURISMessage','180']);
 assert.deepEqual(chosen(plane,[['EmbedCS2Plane',LINE],['quiet',''],['profile','{}'],['quiet','']]),['EmbedCS2Plane','30','EmbedCS2Plane','180']);
});

/* 2026-12-26 (the same games: the first letter still came 0.1 s after the game would have shown its own). The game asks what to write in place
   of its message before it draws any of it; the text host gives the same text again later. */
test('整句在游戏问要写什么的那一刻就交给阅读层，文本组件随后送来的同一句不再报一遍',t=>{
 const h=reader();t.after(()=>h.stop());
 const plane={cs2Plane:true,keepStream:['^EmbedCS2Plane$']};
 for(const [profile,name] of [[h.bridgeProfile(),'EmbedYURISMessage'],[plane,'EmbedCS2Plane']]){
  const ask='ask:'+name,host='host:'+name;
  assert.deepEqual(chosen(profile,[[name,LINE],[ask,NEXT],[host,NEXT],[ask,THIRD],[host,THIRD]]).slice(1),[NEXT,'-',THIRD,'-'],name);
  assert.deepEqual(chosen(profile,[[name,LINE],[ask,NEXT],[ask,THIRD],[host,NEXT+THIRD]]).slice(1),[NEXT,THIRD,'-'],'the host took two messages together');
  assert.deepEqual(chosen(profile,[[name,LINE],[ask,NEXT],[ask,NEXT],[host,NEXT+NEXT]]).slice(1),[NEXT,'-','-'],'a message the engine sets twice');
  assert.deepEqual(chosen(profile,[[name,LINE],[host,NEXT]]).slice(1),[NEXT],'a message nothing was asked about');
 }
 // a stream that is not the message itself is read from the host alone, and so is one that is not chosen
 assert.deepEqual(chosen({},[['EmbedCS2',LINE],['ask:EmbedCS2',NEXT],['host:EmbedCS2',NEXT]]).slice(1),['-',NEXT]);
 assert.deepEqual(chosen(plane,[['EmbedCS2Plane',LINE],['EmbedCS2',LINE],['ask:EmbedCS2',NEXT]]).slice(2),['-']);
});
