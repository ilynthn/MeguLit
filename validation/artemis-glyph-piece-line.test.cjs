// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 (QQ, v1.4.43, ハミダシクリエイティブ（常轨脱离Creative）, Alt+T「隐藏游戏原文」+ 读取台词并替换原文): the original went
   away, but MeguLit drew only 「い」 and the translation 「是的」. Log: every Artemis2 glyph answered blank ("glyph piece hidden
   Artemis2 chars=1" x30), then "coalesced source batch chars=37 final=1" and "source chars=1": the pieces had been recorded as
   lines, so the flushed line was cut down to its newest glyph. Replayed through the real bridge (HookBridge.OnEmbed per glyph, then
   OnOutput with the flush) and HookNative: the reader gets each whole line, reported as written back, so it draws it in place. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const {replay}=require('./helpers/hook-replay.cjs');

const profile=profileFor({engine:'artemis',exe:'D:/games/hamidashi/hamidashi.exe',title:'ハミダシクリエイティブ',
 exeSha256:'541452b152b02c4e242f09dc31ef5061629318b31e85881e9084b5cba6fbfac7'});
const bridge=p=>HookNative.prototype.bridgeProfile.call({profile:p});
// lines of the same session, read before hiding was switched on (hook-events "script noise line kept")
const lines=['ピックアップってなんだよ。','「よちよち」','「よちち。まだ引く？」'];

test('隐藏原文时 Artemis2 逐字写回，阅读层拿到并画出整句，不是最后一个字',t=>{
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'artemis-pieces-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'Replay.exe');
 const sources=['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:ArtemisGlyphPieceReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(n=>'/reference:'+n+'.dll'),
  path.join(__dirname,'helpers','ArtemisGlyphPieceReplay.cs'),...sources.map(n=>path.join(__dirname,'../native',n+'.cs'))]);
 assert.deepEqual(bridge(profile).embedGlyphPieces,['^Artemis2$']);
 const flush=(...extra)=>{
  const run=spawnSync(exe,[JSON.stringify(bridge(profile)),lines.join('\n'),...extra],{cwd:root,windowsHide:true,timeout:30000,
   env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root},encoding:'utf8'});
  assert.ifError(run.error);assert.equal(run.status,0,run.stderr);
  const messages=run.stdout.trim().split(/\r?\n/).map(l=>JSON.parse(l));
  const sent=messages.filter(m=>m.type==='hookSource');
  assert.deepEqual(sent.map(m=>m.text),lines,'each flush reaches the reader whole');
  assert.ok(sent.every(m=>m.parts===undefined),'one line, not one page part per glyph');
  // the line's own write-back verdict, sent just before it (a repeated glyph was answered by the hook's cache, not asked again)
  const verdicts=lines.map(line=>{const at=messages.findIndex(m=>m.type==='hookSource'&&m.text===line);
   const v=messages.slice(0,at).reverse().find(m=>m.type==='hookWriteback');return [v?.text,v?.replaced];});
  return {sent,verdicts};
 };
 const hidden=flush();
 // every glyph was written back blank, so the whole line counts as written back: the reader draws it where the game's was
 assert.deepEqual(hidden.verdicts,lines.map(line=>[line,true]));
 const {events}=replay(hidden.sent.map((m,i)=>({m,t:1000+i*2000})),{profile,name:'hamidashi.exe'});
 assert.deepEqual([...new Set(events.filter(e=>e.hookSource).map(e=>e.hookSource))],lines,'the reader shows (and translates) each whole line');
 // skip key held: every glyph passed through, the game draws the line itself and the reader does not draw over it
 assert.deepEqual(flush('skip').verdicts,lines.map(line=>[line,false]));
});
