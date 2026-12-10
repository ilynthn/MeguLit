// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (女装山脈（女装山脉）, YU-RIS message stream): with Ctrl held the bridge gave every line of the skip burst back unchanged
   (E422 / E320); the stream asks once per line and the engine draws the answer into its text layer, so after Ctrl was let go the line
   the game stopped on stayed in the game's own text under the reader's until the next line. hide.skipHidden (YU-RIS engine layer:
   the message stream) keeps those lines hidden, answered at once. Replayed through the bridge's real answer path
   (validation/helpers/SkipRehideReplay.cs compiled with native/HookBridge.cs) and the reader's skip-burst path (core/hook-native.cjs). */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs');

const SKIPPED=12,STOPPED='「ここで止まった台詞だよ」';
let exe,root;
function bridge(t){
 if(exe)return exe;
 root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'skip-rehide-'));
 exe=path.join(root,'replay.exe');
 const sources=['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature',
  'TextPathCanary','GpuHideLayer'].map(name=>path.join(__dirname,'../native',name+'.cs'));
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:SkipRehideReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name=>'/reference:'+name+'.dll'),
  path.join(__dirname,'helpers/SkipRehideReplay.cs'),...sources]);
 return exe;
}
test.after(()=>{if(root)fs.rmSync(root,{recursive:true,force:true});});
function replay(t,profile,stream,mode='hide'){
 const cwd=fs.mkdtempSync(path.join(root||process.env.MEGULIT_TEST_TMP||os.tmpdir(),'run-'));
 const run=spawnSync(bridge(t),[stream,mode,String(SKIPPED)],{cwd,input:JSON.stringify(HookNative.prototype.bridgeProfile.call({profile})),
  encoding:'utf8',windowsHide:true,timeout:30000,env:{...process.env,MEGULIT_ROOT:cwd,MEGULIT_WORK:cwd}});
 assert.ifError(run.error);
 assert.equal(run.status,0,run.stdout+run.stderr);
 return JSON.parse(run.stdout.trim());
}
/* what the game draws for a line from the answer: nothing of the original when the answer is blanks (or MeguLit's marks), the
   original when the answer is empty (unchanged), the same text, or not there yet (the game waits) */
const blank=s=>typeof s==='string'&&s.length>0&&/^[\s　･・]+$/u.test(s);
const shows=rows=>rows.map(r=>blank(r.reply)?'hidden':r.reply===null?'waiting':'original');

/* the reader's side of the same run: the lines reach HookNative at the same pace with the skip key reported, and the line the game
   stops on is drawn by the reader once the burst settles */
function readerShows(t){
 t.mock.timers.enable({apis:['setTimeout']});let now=1000;const events=[];
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:path.join(os.tmpdir(),'megulit-no-log')},m=>events.push(m),()=>{},()=>now);hook.trace=()=>{};t.after(()=>hook.stop());
 const line=text=>hook.source({text,sourceName:'EmbedYURISMessage',origin:'live'},''),tick=ms=>{now+=ms;t.mock.timers.tick(ms);};
 line('「おはよう。今日も早いね」');tick(400);hook.skipHeld(true);
 for(let i=1;i<=SKIPPED;i++){line('飛ばした台詞その'+i+'です。');tick(15);}
 line(STOPPED);tick(15);hook.skipHeld(false);tick(1000);
 return events.filter(m=>typeof m.hookSource==='string'&&m.hookSource).map(m=>m.hookSource);
}

test('YU-RIS message stream: the line the game stops on after a fast-forward is hidden, and the reader draws it',t=>{
 const rows=replay(t,profileFor({engine:'yuris'}),'EmbedYURISMessage');
 assert.equal(rows.length,SKIPPED+3);
 const stopped=rows.find(r=>r.text===STOPPED);
 assert.equal(shows([stopped])[0],'hidden','the stopped line must not be drawn by the game: '+JSON.stringify(stopped.reply));
 assert.deepEqual(shows(rows),Array(rows.length).fill('hidden'),'no line of the skip shows the original');
 assert.equal(readerShows(t).at(-1),STOPPED,'the reader draws the stopped line');
});

test('YU-RIS message stream in embedded-translation mode: skip lines are hidden at once, never waiting on a translation',t=>{
 const rows=replay(t,profileFor({engine:'yuris'}),'EmbedYURISMessage','translate');
 const skip=rows.slice(2,SKIPPED+2);
 assert.equal(skip.at(-1).text,STOPPED);
 assert.deepEqual(shows(skip),Array(skip.length).fill('hidden'));
 assert.ok(skip.every(r=>!r.requested),'no translation asked for while skipping');
 assert.equal(shows([rows[0]])[0],'waiting','a line read at normal pace still waits for its translation');
 assert.equal(rows[0].requested,true);
 assert.equal(rows.at(-1).requested,true);
});

/* the base behaviour (E422): the first line after the key goes down is not quick yet and is hidden; every quick line of the burst,
   the stopped line too, goes back unchanged; the line after the release is hidden again */
const BASE=['hidden','hidden',...Array(SKIPPED-1).fill('original'),'original','hidden'];
test('without hide.skipHidden every line is answered as on base',t=>{
 assert.deepEqual(shows(replay(t,profileFor({engine:'bgi'}),'EmbedYURISMessage')),BASE,'an engine layer without the key');
 assert.deepEqual(shows(replay(t,profileFor({engine:'yuris'}),'EmbedYURIS6')),BASE,'YU-RIS register stream (サイコロジック: a skip written back crashed)');
 assert.deepEqual(shows(replay(t,profileFor({engine:'yuris',official:{hide:{skipHidden:[]}}}),'EmbedYURISMessage')),BASE,'a game diff turning it off');
 const translate=shows(replay(t,profileFor({engine:'bgi'}),'EmbedYURISMessage','translate'));
 assert.deepEqual(translate,['waiting','waiting',...Array(SKIPPED-1).fill('original'),'original','waiting'],'embedded translation');
});

test('hide.skipHidden is a game-diff key with a bounded RegExp list',()=>{
 const {clean}=require('../core/profiles/domains.cjs');
 assert.deepEqual(clean({hide:{skipHidden:['^EmbedYURISMessage$']}}).rejected,[]);
 assert.deepEqual(clean({hide:{skipHidden:'^EmbedYURISMessage$'}}).rejected,['hide.skipHidden']);
 assert.deepEqual(profileFor({engine:'yuris'}).hide.skipHidden,['^EmbedYURISMessage$']);
 const off=profileFor({engine:'yuris',official:{hide:{skipHidden:[]}}});
 assert.deepEqual(off.hide.skipHidden,[]);
 assert.equal('skipHidden' in HookNative.prototype.bridgeProfile.call({profile:off}),false,'an empty list is not sent');
 for(const engine of ['','bgi','siglus','reallive','kirikiri','artemis'])assert.deepEqual(profileFor({engine}).hide.skipHidden,[],engine);
});
