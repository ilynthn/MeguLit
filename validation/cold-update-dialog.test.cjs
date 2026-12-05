// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* ライムライト・レモネードジャム（聚光灯下的青柠恋曲）FANZA 1.10, cold test 2026-12-05: at start the game asks in a standard dialog
   「最新の修正パッチが提供されています。ゲームを終了して修正パッチのダウンロードページを開きますか？」 (Yes / No). The run reported the dialog,
   left it open and stopped after one line. A dialog offering an update is now declined with its No, by ColdDesk on a hidden run and by
   the helper (services/cold-input.ps1) on a visible one; any other dialog is still only reported. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const run=require('../services/cold-test-run.cjs');
const tmp=()=>fs.mkdtempSync(path.join(process.env.MEGULIT_TMP||os.tmpdir(),'cold-update-'));
const UPDATE='#1001 "ライムライト・レモネードジャム" 最新の修正パッチが提供されています。\nゲームを終了して修正パッチのダウンロードページを開きますか？ no-ok';
const QUIT='#1002 "ライムライト・レモネードジャム" ゲームを終了しますか？ no-ok';

/* ColdDesk / the helper as the cold test sees them; `answer` is the dialog report a "dialog" command gets */
function fakeDesk(answer){const sent=[];const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();child.exitCode=null;
 child.stdin.on('data',b=>{for(const l of String(b).split('\n').filter(Boolean)){sent.push(l);
  if(l==='kill')setImmediate(()=>{child.stdout.write(JSON.stringify({type:'ended',why:'killed'})+'\n');child.stdout.end();child.emit('exit',0);});
  if(answer&&/^dialog(?: |$)/.test(l))child.stdout.write(JSON.stringify({type:'dialog',what:answer})+'\n');
  if(l.startsWith('shot '))child.stdout.write(JSON.stringify({type:'shot',ok:true,path:l.split(' ').slice(2).join(' '),w:160,h:90,black:false})+'\n');}});
 child.kill=()=>{};setImmediate(()=>{child.stdout.write(JSON.stringify({type:'started',pid:4242,started:'1'})+'\n');child.stdout.write(JSON.stringify({type:'window',hwnd:'777',w:1024,h:576})+'\n');});return {spawn:()=>child,sent};}
function fakeInput(answer){const sent=[];const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();
 child.stdin.on('data',b=>{for(const l of String(b).split('\n').filter(Boolean)){sent.push(l);if(answer&&/^dialog /.test(l))child.stdout.write(JSON.stringify({type:'dialog',what:answer})+'\n');}});
 child.kill=()=>{};return {spawn:()=>child,sent};}
const alive=p=>{const k=setInterval(()=>{},50);return p.finally(()=>clearInterval(k));};
class QuietHook{configure(){}tick(){}stop(){}}
class Wait{next(obs){return obs.t>=3600?[{do:'end',why:'test'}]:[];}}
const once=(opts,deps)=>alive(run.runOne({exe:'H:/g/limelight_lj_Crack.exe',runDir:path.join(tmp(),'run'),budgetMs:60000,...opts},{helper:'ColdDesk.exe',Hook:QuietHook,layout:{native:tmp()},tick:20,Driver:Wait,...deps}));

test('hidden run: the game\'s update offer is declined by ColdDesk',async()=>{
 const desk=fakeDesk(UPDATE),inp=fakeInput('');
 const r=await once({inputFallback:{inputCtlDir:'',foreground:false}},{spawn:desk.spawn,inputSpawn:inp.spawn});
 assert.ok(desk.sent.includes('dialogno 1001'),desk.sent.join(' | '));
 assert.equal(r.input.dialogs[0].declined,true);assert.match(r.input.dialogs[0].what,/修正パッチ/);});

test('visible run: the helper declines it',async()=>{
 const desk=fakeDesk(''),inp=fakeInput(UPDATE);
 await once({inputFallback:{inputCtlDir:'',foreground:true}},{spawn:desk.spawn,inputSpawn:inp.spawn});
 assert.ok(inp.sent.includes('dialogno 4242 1001'),inp.sent.join(' | '));assert.ok(!desk.sent.some(l=>l.startsWith('dialogno')));});

test('any other dialog is only reported',async()=>{
 const desk=fakeDesk(QUIT),inp=fakeInput('');
 const r=await once({inputFallback:{inputCtlDir:'',foreground:false}},{spawn:desk.spawn,inputSpawn:inp.spawn});
 assert.ok(!desk.sent.some(l=>l.startsWith('dialogno')),desk.sent.join(' | '));assert.equal(r.input.dialogs[0].declined,undefined);
 assert.deepEqual(run.updatePrompt('#7 "名前入力" edit="" ok'),[],'a text dialog is the name entry\'s');
 assert.deepEqual(run.updatePrompt('#8 "Game" A new version is available. Download it now? no-ok'),['8']);
 assert.deepEqual(run.updatePrompt('#8 "Game" no'),[],'already declined');});

test('with another Yes/No dialog open, only the update offer gets its No',async()=>{
 const desk=fakeDesk(UPDATE+' | '+QUIT),inp=fakeInput('');
 await once({inputFallback:{inputCtlDir:'',foreground:false}},{spawn:desk.spawn,inputSpawn:inp.spawn});
 assert.ok(desk.sent.includes('dialogno 1001'),desk.sent.join(' | '));
 assert.ok(!desk.sent.some(l=>/^dialogno .*1002/.test(l)),'the quit prompt is left alone');});
