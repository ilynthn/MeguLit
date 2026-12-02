// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-01 制服カノジョ3（制服女友3）, owner's 1130k run: on the WARNING screen the reader showed
   「0.330.111.51.50.330.331.51.50.10.11.401298E-45…」. HookBridge had one stream so far, the mscorlib String:IndexOf hook
   (stream name "String:String:String:String:"), and its lone-stream shortcut selected it with no dialogue check, so its float
   vectors went to the reader as the line. The dialogue of this game is TMP_Text.set_text. The version seed names the mscorlib String
   hooks in source.autoSelectSkip, and the lone-stream shortcut now honours that list like every other auto-select path
   (SoleCandidateSelfTest in HookBridge --self-test, run by native/Build-HookBridge.ps1 in CI). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../core/profiles/index.cjs'),Seed=require('../core/profiles/seed.cjs'),{HookNative}=require('../core/hook-native.cjs');
const SEIFUKU3='6ea5057778ca3b2e1b87af7249a4ec18009726345d7398bc9f38959c5a359faf';
const profile=sha=>P.profileFor({exe:'D:/games/seifuku3/SEIFUKU3.exe',exeSha256:sha,engine:'unity',title:'制服カノジョ3'});
const bp=p=>HookNative.prototype.bridgeProfile.call({profile:p});
// Stream names exactly as the owner's hook-diagnostics log printed them.
const GARBAGE='String:String:String:String:',DIALOGUE='TMP_Text:TMP_Text:ring:String:String:String:String:String:';
const lone=(skip,name)=>!/name|speaker/i.test(name)&&!skip.some(r=>r.test(name));

test('制服カノジョ3: the WARNING-screen String stream is never auto-selected, the TMP dialogue stream still is',()=>{
 assert.deepEqual(Seed.load().errors,[]);
 const p=profile(SEIFUKU3),skip=(bp(p).autoSelectSkip||[]).map(s=>new RegExp(s));
 assert.equal(lone(skip,GARBAGE),false,'the reader must not get the float vectors of the String hook as a line');
 for(const n of ['String:','String:String:','String:String:String:'])assert.equal(lone(skip,n),false,n);
 assert.equal(lone(skip,DIALOGUE),true,'TMP_Text keeps being taken as the dialogue');
 assert.equal(lone(skip,'Text:Text:String:String:'),true,'UGUI Text is not skipped');});

test('other games and builds keep the kernel default',()=>{
 assert.equal('autoSelectSkip' in bp(profile('0'.repeat(64))),false);
 assert.equal('autoSelectSkip' in bp(P.profileFor({engine:'unity',exe:'D:/x/other.exe',title:'other'})),false);});

test('HookBridge applies the list to the lone-stream shortcut too',()=>{
 const cs=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
 assert.match(cs,/Candidates\.Count==1\)\{Candidate only;if\(Candidates\.TryGetValue\(tp\.Key\(\),out only\)&&SoleCandidatePick\(only\.name\)\)/);
 assert.match(cs,/static bool SoleCandidatePick\(string name\)\{return !System\.Text\.RegularExpressions\.Regex\.IsMatch\(name\?\?"","name\|speaker"[^}]*&&!AutoSelectSkipped\(name\);\}/);
 assert.match(cs,/if\(!SoleCandidateSelfTest\(\)\)/,'checked by --self-test');});
