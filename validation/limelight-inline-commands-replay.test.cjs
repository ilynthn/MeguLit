// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* ライムライト・レモネードジャム（聚光灯下的青柠恋曲）FANZA 1.10, KiriKiri Z + TextRender, live 2026-12-05: the game's scene text keeps
   TextRender inline commands (%n; opens 20 513 narration lines, %144;「――ベーシストっ」, ……%f$ハート$;#00ffadd6;♥%r」). The hook hands them
   over with the line, TextRender's side copy keeps them, and the script reader kept them in its records: the reader got
   「%n;ダイナミックなドラムと…」, hooked lines found no script line, and narration copies went to choice locate as options.
   Replays the recorded HookBridge messages of the prologue (fixtures/games/limelight-lemonade-jam) through HookNative with the
   script records the reader now gives (engine/src/kirikiri/scn.rs). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {replay}=require('./helpers/hook-replay.cjs');
const Profiles=require('../core/profiles/index.cjs');
const DIR=path.join(__dirname,'fixtures','games','limelight-lemonade-jam');
const rows=()=>fs.readFileSync(path.join(DIR,'fanza110-prologue.hook.jsonl'),'utf8').split(/\r?\n/).filter(Boolean).map(l=>JSON.parse(l));
const model=()=>JSON.parse(fs.readFileSync(path.join(DIR,'fanza110-script.json'),'utf8'));
const profile=()=>Profiles.profileFor({engine:'kirikiri',exe:'H:/games/lllj/limelight_lj_Crack.exe',title:'ライムライト・レモネードジャム'});
const MARKUP=/%[^\s。、]{0,12};|%r|#[0-9a-f]{0,8};/i;
/* what the reader is told: each line shown, and what the script says it is */
function shown(r){return r.events.filter(e=>typeof e?.hookSource==='string'&&e.hookSource).map(e=>({text:e.hookSource,kind:e.hookObservationKind||''}));}
const NARRATION=['そこは熱気に満たされていた。','あの瞬間のことは、あやふやにしか思い出せない。','押し寄せる熱に呑み込まれて、身体も火照っていたんだと思う。',
 '頭の中が真っ白で、何かを考えるような余裕もなかった。','それでも、あの瞬間を忘れられない。','アンプを通して響く、突き上げるようなベースの低音。','ダイナミックなドラムと、軽やかに走るギター。\nそして力強い歌声。'];

test('prologue: every narration line reaches the reader as the script line, without TextRender commands',()=>{
 const r=replay(rows(),{name:'limelight_lj_Crack.exe',profile:profile(),model:model()});const got=shown(r);
 for(const l of got)assert.doesNotMatch(l.text,MARKUP,'no inline command in the reader: '+JSON.stringify(l.text));
 assert.deepEqual(got.map(l=>l.text),NARRATION,'the scene file name at the start is no line either');
 for(const l of got)assert.equal(l.kind,'narration','the script knows the line: '+JSON.stringify(l.text));});

test('dialogue lines with a size or colour command read as their script line',()=>{
 const t=Date.UTC(2026,11,5,7);const code='ENHVXN-8@2188:limelight_lj_Crack.exe';
 const live=[{t,m:{type:'hookSource',text:'%144;「――ベーシストっ」',sourceName:'EmbedKrkrZ',sourceCode:code}},
  {t:t+3000,m:{type:'hookSource',text:'「こんな、感じとか、ですか……？　うっふ～ん……%f$ハート$;#00ffadd6;♥%r」',sourceName:'EmbedKrkrZ',sourceCode:code}}];
 const got=shown(replay(live,{name:'limelight_lj_Crack.exe',profile:profile(),model:model()}));
 assert.deepEqual(got.map(l=>l.text),['「――ベーシストっ」','「こんな、感じとか、ですか……？　うっふ～ん……♥」']);
 assert.deepEqual(got.map(l=>l.kind),['dialogue','dialogue']);});

test('TextRender\'s side copy of the narration just said is no choice candidate',()=>{
 const r=replay(rows(),{name:'limelight_lj_Crack.exe',profile:profile()});
 const added=r.traces.map(s=>/^choice aux \S+ role=\S* added=(\[.*\]) text=/.exec(s)).filter(Boolean).flatMap(m=>JSON.parse(m[1]));
 /* the copy of 「ダイナミックなドラムと…」 comes 4 ms before its line: a candidate until the line arrives, then dropped */
 const said=NARRATION.slice(0,-1);
 assert.deepEqual(added.filter(a=>said.some(l=>a.includes(l.slice(3)))),[],'narration already said offered as options');
 assert.deepEqual(r.locates,[],'nothing goes to choice locate');});
