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

/* the first choice (live 2026-12-05, バンド007_04月（ゲリラライブ）.ks after line 349): the option buttons reach no hook; TextRender's copy of
   the page gets their labels glued after the last line. Script lines and group as the script reader gives them. */
const CHOICE_SCENE=[{name:'バンド007_04月（ゲリラライブ）.ks',active:true,lines:[
 'なんとか教室に戻ってこれたが、\nゆっくりしてる暇はない。早く体育館に行こう。','とりあえず戻ったことだけ伝えるとして――','陽見さんに伝えるか、莉々子に伝えるか、どうしよう？','どちらとも、余裕はなさそうだけど……。','「お？　おかえり」']
 .map((text,index)=>({index,id:'バンド007_04月（ゲリラライブ）.ks#'+(346+index),kind:'narration',text,page:true})),
 choices:[{id:'バンド007_04月（ゲリラライブ）.ks@0',after:3,options:[{text:'陽見さん',target:'s007*part_007_sel1:1'},{text:'莉々子',target:'s007*part_007_sel1:2'}]}]}];
const choiceModel=()=>CHOICE_SCENE.map(require('../services/original-engines/rust-reader.cjs').sceneRecords);
const PAGE='なんとか教室に戻ってこれたが、\nゆっくりしてる暇はない。早く体育館に行こう。とりあえず戻ったことだけ伝えるとして――陽見さんに伝えるか、莉々子に伝えるか、どうしよう？どちらとも、余裕はなさそうだけど……。';
const line=(t,text)=>({t,m:{type:'hookSource',text,sourceName:'EmbedKrkrZ',sourceCode:'ENHVXN-8@2188:limelight_lj_Crack.exe'}});
const side=(t,text)=>({t,m:{type:'hookAuxText',text,sourceName:'TextRender',role:0}});
const T=Date.UTC(2026,11,5,7,24);

test('the studio guitar cue leaves each new dialogue line available to the reader',()=>{
 const name='limelight_lj.exe';
 const game=Profiles.profileFor({engine:'kirikiri',exe:name,exeSha256:'6fa87be4ca6a22aa68eb5714bba3f4819af640e747ad20da7d8a13324d5351ac'});
 const cue='♪ギター02(大学生？)';
 const lines=['「いつやるの？」','「隠さん、いいか？」','「え？　いいか、って？」','「ここでギターを弾くよ♪」'];
 const frames=[cue,lines[0]+lines[0]+cue,lines[1]+cue,lines[2]+lines[2]+cue,lines[3]];
 const messages=frames.map((text,i)=>({t:T+i*4000,m:{type:'hookSource',sourceName:'KiriKiriZ',text}}));
 const result=replay(messages,{name,profile:game});
 assert.deepEqual(shown(result).map(row=>row.text),lines);

 // The window probe hid the reader between advances. The next spoken line must show it again.
 const {Immersion}=require('../core/immersion.cjs');
 const visibility=[];
 const reader=new Immersion(event=>visibility.push(event.dialogVisible));
 reader.window(false);
 for(const [i,event] of result.events.entries()){
  if(result.times[i]>=T+8000 && result.times[i]<T+12000 && typeof event.hookSource==='string'){
   reader.source(event.hookSource,event.hookSourceEngine,event.hookSourceOrigin);
  }
 }
 assert.deepEqual(visibility,[false,true]);
 assert.equal(reader.currentText,lines[1]);
});

test('first choice: the options glued after the line before it go to the choice layer as the script\'s group',()=>{
 /* played: the line, then the options appear */
 let r=replay([line(T,CHOICE_SCENE[0].lines[2].text),side(T+40,PAGE.slice(0,PAGE.indexOf('どちらとも'))),line(T+3000,CHOICE_SCENE[0].lines[3].text),side(T+5000,PAGE+'陽見さん莉々子陽見さん莉々子')],{name:'limelight_lj_Crack.exe',profile:profile(),model:choiceModel()});
 assert.deepEqual(r.locates.map(l=>l.options),[['陽見さん','莉々子']]);
 /* skipping: the copy with the options comes 350 ms before the line it follows */
 r=replay([line(T,CHOICE_SCENE[0].lines[2].text),side(T+3000,PAGE+'陽見さん莉々子陽見さん莉々子'),line(T+3350,CHOICE_SCENE[0].lines[3].text)],{name:'limelight_lj_Crack.exe',profile:profile(),model:choiceModel()});
 assert.deepEqual(r.locates.map(l=>l.options),[['陽見さん','莉々子']]);});

test('a save loaded at the choice: the options alone, drawn twice, are that choice; the sound caption is no line',()=>{
 /* live 2026-12-05 07:40 after Q.LOAD: the dialogue stream gave the sound caption, TextRender only the two labels twice */
 const r=replay([line(T,'→→走る／道／靴（男）【遅い】'),side(T+800,'陽見さん莉々子陽見さん莉々子')],{name:'limelight_lj_Crack.exe',profile:profile(),model:choiceModel()});
 assert.deepEqual(r.locates.map(l=>l.options),[['陽見さん','莉々子']]);
 assert.deepEqual(shown(r).map(l=>l.text),[],'the caption of a sound effect is not read as a line');
 /* picked within a second: the line after the choice does not bring the choice back */
 const picked=replay([side(T,'陽見さん莉々子陽見さん莉々子'),line(T+900,'「お？　おかえり」')],{name:'limelight_lj_Crack.exe',profile:profile(),model:choiceModel()});
 assert.equal(picked.locates.length,1,JSON.stringify(picked.locates));
 /* the next line came with the caption glued to it (live 07:43:25) */
 const next=replay([line(T,'「お？　おかえり」→→走る／道／靴（男）【遅い】')],{name:'limelight_lj_Crack.exe',profile:profile()});
 assert.deepEqual(shown(next).map(l=>l.text),['「お？　おかえり」']);
 const own=replay([line(T,'「色々考えてみたんですが、\nバンド→ロック→タトゥー、かなっと」')],{name:'limelight_lj_Crack.exe',profile:profile()});
 assert.deepEqual(shown(own).map(l=>l.text),['「色々考えてみたんですが、\nバンド→ロック→タトゥー、かなっと」'],'the script\'s own arrows stay');
 /* without source.arrowSoundCaptions (every other game) arrow text stays as it is */
 const kernel=replay([line(T,'「お？　おかえり」→→走る／道／靴（男）【遅い】')],{name:'game.exe',profile:Profiles.profileFor({engine:'kirikiri',exe:'H:/g/game.exe'})});
 assert.deepEqual(shown(kernel).map(l=>l.text),['「お？　おかえり」→→走る／道／靴（男）【遅い】']);});

test('the line that names both options is no choice',()=>{
 const r=replay([line(T,CHOICE_SCENE[0].lines[1].text),line(T+3000,CHOICE_SCENE[0].lines[2].text),side(T+3040,PAGE.slice(0,PAGE.indexOf('どちらとも')))],{name:'limelight_lj_Crack.exe',profile:profile(),model:choiceModel()});
 assert.deepEqual(r.locates,[]);});

test('TextRender\'s side copy of the narration just said is no choice candidate',()=>{
 const r=replay(rows(),{name:'limelight_lj_Crack.exe',profile:profile()});
 const added=r.traces.map(s=>/^choice aux \S+ role=\S* added=(\[.*\]) text=/.exec(s)).filter(Boolean).flatMap(m=>JSON.parse(m[1]));
 /* the copy of 「ダイナミックなドラムと…」 comes 4 ms before its line: a candidate until the line arrives, then dropped */
 const said=NARRATION.slice(0,-1);
 assert.deepEqual(added.filter(a=>said.some(l=>a.includes(l.slice(3)))),[],'narration already said offered as options');
 assert.deepEqual(r.locates,[],'nothing goes to choice locate');});
