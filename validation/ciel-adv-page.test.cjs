// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 (群友, MeguLit 1.4.26, たいせつなきみのために、ぼくにできるいちばんのこと（只要你不再悲伤）, Ciel engine, LunaHook hook HBXN-20*0@3D1F7):
   the reader did not clear the sentence before; five or six sentences piled up, older ones above the current one. The game is ADV: its
   box holds one sentence and clears it at each click. The user's log: the Ciel stream now and then sends its whole scene buffer again
   (1078 chars = the scene twice, "source doubled collapsed", "merged skip text"), whose tail is the last two lines shown; the page rules
   (core/page-text.cjs, CHAOS;CHILD) took that for a page game's resend ("page text: page drawn again (2 lines)") and from then on every
   line was reported on the same page (hookPage same:true), so web/reader/modules/hook-reader.js kept up to six lines above the current
   one (reader-host.log: textTop stays 563.5 while the current line's first glyph goes 577 -> 703 -> 936 -> 1062 -> 1188).
   Replay: the same shape of stream (synthetic lines, no game script), core and the reader's page model both run as shipped. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {HookNative}=require('../core/hook-native.cjs');
const Profiles=require('../core/profiles/index.cjs');
const READER=fs.readFileSync(path.join(__dirname,'../web/reader/modules/hook-reader.js'),'utf8');

const SCENE=['【太郎】「おはよう、次郎」','始業のベルが鳴る少し前に教室へ入ると、太郎がこちらに手を振ってきた。','【太郎】「もう体は平気なのか？」','【次郎】「うん、もう大丈夫だよ」',
 '花子はいつも僕のことを気にかけてくれていて、とても優しい人だと思う。','さっきは自分のことで手一杯だったけれど、きっと花子も心配していたのだろう。'];
const NEXT=['昼休みになったら、花子の教室まで行ってお礼を言っておこう。','そう決めて席に着こうとした、その時だった。','「……え？」','目の前に広がっていた光景に、僕は思わず声を漏らした。'];

/* the reader's page model (hook-reader.js) in a bare DOM: what it keeps above the current line */
function reader(clock){const timers=[];const bridge={galStatus(){}};
 const document={documentElement:{},body:{classList:{toggle(){}}},head:{append(){}},createElement:()=>({}),querySelectorAll:()=>[],querySelector:()=>null};
 vm.runInNewContext(READER,{window:{__megulitChinese:bridge},document,Date:{now:()=>clock.now},MutationObserver:class{observe(){}},requestAnimationFrame(){},
  setTimeout:(fn,ms)=>{const t={at:clock.now+(ms||0),fn};timers.push(t);return t;},clearTimeout:t=>{const i=timers.indexOf(t);if(i>=0)timers.splice(i,1);}});
 bridge.galStatus({hookActive:true});
 const run=()=>{for(;;){timers.sort((a,b)=>a.at-b.at);const t=timers[0];if(!t||t.at>clock.now)break;timers.shift();t.fn();}};
 return {bridge,run};}

/* the Ciel stream as LunaHook hands it to core: one sentence per click, then the scene buffer twice in one text, then more sentences */
function replay(profile){const clock={now:1e6};const r=reader(clock),seen=[];
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{
   if(m.type==='hookPage')r.bridge.hookPage(m);
   else if(typeof m.hookSource==='string'&&m.hookSource)r.bridge.galStatus({...m,hookActive:true});
  },()=>{},()=>clock.now);
 h.trace=()=>{};h.send=()=>{};h.state={...h.state,hookActive:true,receivedText:true};if(profile)h.setProfile(profile);
 const send=text=>h.sourcePage({type:'hookSource',sourceName:'Ciel',sourceCode:'HBXN-20*0@3D1F7:Game.exe',origin:'live',text},'Ciel');
 const step=(text,ms)=>{clock.now+=ms;send(text);clock.now+=400;r.run();seen.push({text,above:Array.from(r.bridge.hookPageLines())});};
 for(const t of SCENE)step(t,4000);
 const scene=SCENE.join('');clock.now+=300;send(scene+scene);r.run();
 for(const t of NEXT)step(t,5000);
 return seen;}

/* 群友: 「有选择题的时候就会触发」「选完重进一下就正常了」: around a choice the Ciel stream sends the scene buffer again (the log's four
   resends are where the stacking began; MeguLit did not see the choice itself, choice=0); the page state then lasted the session */
test('Ciel (ADV): after a choice the scene buffer comes again; going on, every new sentence still clears the one before it',()=>{
 const seen=replay(Profiles.profileFor({engine:'Ciel'}));
 for(const s of seen)assert.deepEqual(s.above,[],'lines kept above 「'+s.text+'」');
});

/* the profile services/reader.cjs builds when a game in `files` binds (no library row engine), in its own MEGULIT_ROOT */
function built(files){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ciel-root-')),game=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ciel-game-'));
 const env={root:process.env.MEGULIT_ROOT,work:process.env.MEGULIT_WORK};process.env.MEGULIT_ROOT=root;process.env.MEGULIT_WORK=root;
 try{
  for(const f of [...files,'Game.exe']){const file=path.join(game,...f.split('/'));fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,f.endsWith('.exe')?'MZ':'');}
  const {Reader}=require('../services/reader.cjs');let got=null;
  Reader.prototype.applyGameProfile.call({root,gamePid:0,gal:{state:{},setGameProfile(p){got=p;}}},path.join(game,'Game.exe'),{id:1,title:'x',original:'{}'});
  return got;
 }finally{
  try{require('../services/self-check-live.cjs').stop?.();}catch{}
  for(const [k,v] of [['MEGULIT_ROOT',env.root],['MEGULIT_WORK',env.work]])if(v===undefined)delete process.env[k];else process.env[k]=v;
  fs.rmSync(root,{recursive:true,force:true});fs.rmSync(game,{recursive:true,force:true});
 }}

test('a Ciel game folder (LunaHook check sys/kidoku.dat, no library engine) runs with the Ciel engine diff, and its lines clear',()=>{
 const p=built(['sys/kidoku.dat','bg.arc']);
 assert.equal(p?.engine,'ciel');assert.match(p.layers,/\bengine\b/);assert.equal(p.page.presentation,'adv');
 for(const s of replay(p))assert.deepEqual(s.above,[],'lines kept above 「'+s.text+'」');
});

test('other engines keep the generic page rules: an undeclared stream that resends its page still stacks the page (CHAOS;CHILD)',()=>{
 const seen=replay(Profiles.profileFor({}));
 assert.equal(seen.length,SCENE.length+NEXT.length);
 for(const s of seen.slice(0,SCENE.length))assert.deepEqual(s.above,[]);
 assert.ok(seen.at(-1).above.length>0,'the page game keeps its earlier lines');
});

test('a reported continuation keeps the earlier page row while extending unquoted dialogue',()=>{
 const clock={now:1e6},{bridge,run}=reader(clock);
 const first='最初の行。',part='　目覚まし代りは',whole=part+'小鳥のさえずりだった。';
 bridge.hookPage({line:1,same:false});bridge.galStatus({hookSource:first,hookSequence:1});
 clock.now+=4000;bridge.hookPage({line:2,same:true});bridge.galStatus({hookSource:part,hookSequence:2});
 assert.deepEqual(Array.from(bridge.hookPageLines()),[first]);
 clock.now+=4000;bridge.galStatus({hookSource:whole,hookSequence:3,hookSourceContinues:part.trim().length});
 assert.equal(bridge.pagePositionReady(),true,'the current row has no new page boundary to wait for');
 clock.now+=300;run();
 assert.deepEqual(Array.from(bridge.hookPageLines()),[first]);
});

test('a player\'s ADV pick (page.presentation adv) on an engine without the declaration keeps the page rules: a page game still stacks',()=>{
 const confirmed=Profiles.profileFor({confirmedPresentation:'adv'});assert.equal(confirmed.page.presentation,'adv');
 assert.ok(replay(confirmed).at(-1).above.length>0,'a confirmed-ADV game whose box keeps several lines (CHAOS;CHILD) keeps them');
});

test('Ciel: a sentence ending in a comma is not continued by the next click (the box was cleared), other engines unchanged',()=>{
 const sources=profile=>{const clock={now:1e6},out=[];const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{if(typeof m.hookSource==='string'&&m.hookSource)out.push(m.hookSource);},()=>{},()=>clock.now);
  h.trace=()=>{};h.send=()=>{};h.state={...h.state,hookActive:true,receivedText:true};h.setProfile(profile);
  for(const t of ['昼休みになったら、花子の教室まで行って、','お礼を言っておこう。']){clock.now+=3000;h.sourcePage({type:'hookSource',sourceName:'Ciel',sourceCode:'HBXN-20*0@3D1F7:Game.exe',origin:'live',text:t},'Ciel');}
  return out;};
 assert.equal(sources(Profiles.profileFor({engine:'Ciel'})).at(-1),'お礼を言っておこう。','Ciel: the second click is its own sentence');
 assert.notEqual(sources(Profiles.profileFor({})).at(-1),'お礼を言っておこう。','other engines: the comma continuation as before');
});

test('a folder other LunaHook checks match (CMVS data/pack/*.cpz, whose engine file declares none) keeps the library answer',()=>{
 assert.equal(built(['data/pack/a.cpz']).engine,'unknown');
 assert.equal(built(['bg.arc']).engine,'unknown');
});
