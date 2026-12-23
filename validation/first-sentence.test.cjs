// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 euphoria (YU-RIS, no seed): the opening line 「――…………………。」 has no kana. HookBridge chose a stream only on a line
   with kana, so the stream of the engine's display call was chosen at the second line, 66 s later; until then the game's own first
   line stood on the window and the reader was empty. source.firstSentence (on for a game nobody calibrated, whatever its engine):
   with no stream chosen yet, a line of a stream that writes back chooses it when it ends as a sentence. The rule itself runs in
   HookBridge and is checked by HookBridge --self-test (FirstSentenceSelfTest: the opening line with the key off and on, a read-only
   stream, labels and file names); here: who gets the key, that it reaches the bridge, and that the self-test is run. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../core/profiles/index.cjs'),{clean}=require('../core/profiles/domains.cjs'),{HookNative}=require('../core/hook-native.cjs'),{seededInput}=require('./helpers/kirikiri-seeded.cjs');
const bp=profile=>HookNative.prototype.bridgeProfile.call({profile});
const SRC=fs.readFileSync(path.join(__dirname,'../native/HookBridge.cs'),'utf8');

test('a game nobody calibrated hands firstSentence to HookBridge, whatever its engine; a calibrated one and the kernel do not',()=>{
 for(const input of [{engine:'yuris',exe:'D:/g/Unknown.exe'},{engine:'kirikiri'},{engine:'CatSystem2'},{exe:'D:/g/Unknown.exe'}]){
  const p=P.profileFor(input);assert.equal(p.source.firstSentence,true,JSON.stringify(input));assert.equal(bp(p).firstSentence,true,JSON.stringify(input));
  const known=seededInput(input);assert.equal(known.source.firstSentence,false,'a seed knows it: '+JSON.stringify(input));assert.equal('firstSentence' in bp(known),false);
 }
 assert.equal('firstSentence' in bp(P.profileFor({})),false,'the kernel');
 assert.equal('firstSentence' in bp(P.profileFor({engine:'yuris',official:{page:{holdMs:5}}})),false,'a diff somebody made for the game ends the advice');
 assert.equal('firstSentence' in bp(P.profileFor({engine:'yuris',auto:{source:{firstSentence:false}}})),false,'a later layer can turn it off');
 assert.deepEqual(clean({source:{firstSentence:true}}),{value:{source:{firstSentence:true}},rejected:[]});
 assert.deepEqual(clean({source:{firstSentence:'true'}}),{value:{},rejected:['source.firstSentence']});
});

test('a Chinese sentence never chooses the stream: Han without kana is refused, and the self-test covers it',()=>{
 const rule=SRC.match(/static bool FirstSentence\(Candidate c,string text\)\{.*/)[0];
 const [,han]=rule.match(/!Regex\.IsMatch\(t,"(\[㐀[^"]*\])"\)/)||[],[,kana]=rule.match(/\|\|Regex\.IsMatch\(t,"(\[ぁ[^"]*\])"\)/)||[];
 assert.ok(han&&kana,rule);const passes=t=>!new RegExp(han).test(t)||new RegExp(kana).test(t);
 for(const t of ['你好。','第一章。','「什么？」','约翰・史密斯。'])assert.equal(passes(t),false,t);
 for(const t of ['――…………………。','「……！」','「誰？　私は」','え？'])assert.equal(passes(t),true,t);
 assert.match(SRC,/foreach\(string label in new\[\]\{[^}]*"你好。","第一章。"/);
});

test('HookBridge: the key is read from the profile, decides the first line of a stream that writes back, and is self-tested',()=>{
 assert.match(SRC,/TryGetValue\("firstSentence",out av\)/,'read from the bridge profile');
 assert.match(SRC,/static bool FirstDialoguePiece\(Candidate c,string text\)\{\r?\n\s*if\(FirstSentence\(c,text\)\)return true;/,'the first-line rule asks it');
 assert.match(SRC,/static bool FirstSentence\(Candidate c,string text\)\{if\(!ProfileFirstSentence\|\|Selected!=""\|\|c==null\|\|!c\.embed\)return false;/,'only with the key, no stream chosen, a stream that writes back');
 assert.match(SRC,/if\(!FirstSentenceSelfTest\(\)\)\{Console\.Error\.WriteLine\("FAIL profile firstSentence"\);return 3;\}/,'--self-test covers it');
});
