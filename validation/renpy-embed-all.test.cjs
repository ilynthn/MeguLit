// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Ren'Py embedAll (draw.embedAll, docs/engine-renpy-embed.md). Owner 2026-12-10: 「任何游戏都不让游戏自己画 MeguLit 的字」 — 内嵌 =
   对话框、名字、选项、回想里不出现游戏原文 + 阅读层原位画. The production script native/MeguLitRenpy.py against the stand-in Ren'Py
   (native/renpytext/selftest/host.py --sink-full, no game), its records through the kernel (core/text-paths.cjs, core/engine-draw.cjs
   UiTracker, core/engine-log.cjs, core/hook-native.cjs). Before 2026-12-10 the script gave every Text MeguLit's ruby and Chinese
   ({rb}{rt}, {size=-N}) through Text.set_text and the game laid them out with its own font. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const TP=require('../core/text-paths.cjs'),ED=require('../core/engine-draw.cjs');
const root=path.join(__dirname,'..');
function python(){for(const [cmd,args] of [['python',['-I']],['py',['-3','-I']]]){const r=spawnSync(cmd,[...args,'-c','import sys;print(sys.version_info[0])'],{encoding:'utf8',windowsHide:true});if(r.status===0&&r.stdout.trim()==='3')return [cmd,args];}return null;}
const py=python();
let ran=null;
function scenario(control,mode=control?'--sink-roles':'--sink-full'){
 if(!control&&ran)return ran;
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-renpy-full-'));
 try{
  const r=spawnSync(py[0],[...py[1],path.join(root,'native/renpytext/selftest/host.py'),mode,path.join(root,'native/MeguLitRenpy.py'),path.join(dir,'ctl.txt'),...(control?[control]:[])],{encoding:'utf8',windowsHide:true,maxBuffer:1<<20});
  assert.equal(r.status,0,r.stderr);return control?JSON.parse(r.stdout):ran=JSON.parse(r.stdout);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const LINE='今日は晴れ',NAME='春香',BUTTON='セーブ';

test('custom RenPy history follows the configured screen and grants name, captions and log independently',{skip:!py&&'no Python 3'},()=>{
 const P=require('../core/profiles/index.cjs');
 for(const key of ['renpyBacklog','renpyNameHide','renpyChoiceHide']){
  const draw={[key]:true,engineTable:{engine:'renpy',historyScreen:'story_log'}};
  const profile=P.profileFor({engine:'renpy',user:{draw}});
  const {host,out}=scenario(ED.krkrControlText(ED.settings(profile)));
  const recs=records(out).filter(r=>r?.text&&r.hidden);
  assert.deepEqual(recs.filter(r=>r.id?.startsWith('H:')).map(r=>r.text),key==='renpyBacklog'?['昔の台詞',NAME,LINE]:[]);
  if(key==='renpyBacklog')assert.deepEqual(recs.find(r=>r.id==='H:0').rects[0].slice(0,2),[150,100]);
  assert.equal(recs.find(r=>!r.role||r.role==='line').rects[0][2],24,'drawable to virtual scaling only once');
  if(key==='renpyNameHide')assert.equal(recs.find(r=>r.role==='name').rects[0][2],20);
  if(key==='renpyChoiceHide')assert.equal(recs.find(r=>r.role==='choice').rects[0][2],24);
  assert.equal(recs.some(r=>r.role==='name'),key==='renpyNameHide');
  assert.equal(recs.some(r=>r.role==='choice'),key==='renpyChoiceHide');
  assert.equal(out.includes('ToMe_ENGINE_LOG engine=renpy ev=close'),key==='renpyBacklog');
  const during=host.shown.slice(0,host.restore_at);
  assert.equal(during.find(([t])=>t===NAME)[1],key!=='renpyNameHide');
  assert.equal(during.find(([t])=>t==='はい')[1],key!=='renpyChoiceHide');
  assert.equal(during.find(([t])=>t==='昔の台詞')[1],key!=='renpyBacklog');
  assert.ok(host.tail.every(([,visible])=>visible));
 }
});
const records=out=>out.filter(l=>l.startsWith('ToMe_CHARS ')).map(l=>TP.parseChars(l));

test('RenPy scrolling leaves a clipped Text native and reuses its cached render when fully visible',{skip:!py&&'no Python 3'},()=>{
 for(const control of ['#cfg embedAll=1\r\n','#cfg renpyBacklog=1\r\n#table renpy historyScreen=story_log\r\n']){
  const {frames,restored}=scenario(control,'--sink-scroll');
  const expected=['native','reader','native','reader','native','native','outside',
   'native','reader','native','reader','native','native'];
  assert.equal(frames.length,expected.length);
  let shown=[];
  for(const [i,[alpha,uniform,out]] of frames.entries()){
   const log=records(out).filter(r=>r.id?.startsWith('H:'));
   if(log.length)shown=log.filter(r=>r.text).map(r=>r.text.replace(/\n/g,''));
   const full=expected[i]==='reader';
   if(expected[i]!=='outside')assert.deepEqual([alpha,uniform],full?[0,0]:[1,1],'native visibility on frame '+i);
   assert.deepEqual(shown,full?['昔の台詞']:[],'no missing or duplicate text on frame '+i);
  }
  assert.equal(restored,true);
 }
});

test('Ren\'Py embedAll: while MeguLit hides the game text the game draws none of the line, the name, the captions or the history, and never MeguLit\'s text',{skip:!py&&'no Python 3'},()=>{
 const {host}=scenario();
 const during=host.shown.slice(0,host.restore_at);
 assert.ok(during.length>=20,'the scenario drew the say window, a menu and the history screen');
 assert.deepEqual([...new Set(during.filter(([,visible])=>visible).map(([text])=>text))],[BUTTON],'only a Text that is no line, name or caption (a quick menu button) is drawn by the game');
 assert.ok(during.every(([text])=>!/\{rb\}|\{rt\}|\{size=|\{font=/.test(text)),'no Text ever holds MeguLit\'s ruby or translation');
 assert.equal(host.set_calls,0,'Text.set_text is never called: the game\'s own strings stay in every Text');
 assert.deepEqual(host.log_texts,['昔の台詞',LINE,NAME],'the history Texts keep the game\'s strings');
 assert.ok(host.tail.every(([,visible])=>visible),'MeguLit stops hiding: every Text is drawn again');
});

test('Ren\'Py embedAll records: the reader draws the line, the name, the captions and the history rows at the game\'s places',{skip:!py&&'no Python 3'},()=>{
 const {out}=scenario();
 const recs=records(out);
 assert.ok(recs.every(Boolean),'every record parses with the shared parser');
 assert.ok(recs.every(r=>r.emb===undefined),'nothing says the game drew MeguLit\'s text (emb)');
 assert.ok(recs.every(r=>!/^A:/.test(r.id||'')),'nothing is asked for: the game waits for no replacement');
 const line=recs.find(r=>!r.role&&r.text===LINE);
 assert.ok(line&&line.hidden===true&&line.rects.length===5,'the line goes out hidden=1 with a box per character: the reader draws it');
 const name=recs.find(r=>r.role==='name'&&r.text===NAME);
 assert.ok(name&&name.hidden===true&&name.rects.length===2&&name.id==='N:0','the name: hidden=1, a box per character');
 const caps=recs.filter(r=>r.role==='choice'&&r.text);
 assert.deepEqual(caps.map(r=>[r.id,r.text,r.hidden,r.rects.length]),[['C:0','はい',true,2],['C:1','いいえ',true,3]],'the captions with a destination, the title left out');
 const log=recs.filter(r=>r.role==='system'&&/^H:\d+$/.test(r.id));
 assert.deepEqual(log.map(r=>r.text),['昔の台詞',NAME,LINE],'the history rows in view; the row scrolled out of the viewport is not drawn');
 assert.ok(log.every(r=>r.hidden===true)&&new Set(log.map(r=>r.line)).size===1,'one snapshot, every row hidden=1');
 const open=out.indexOf('ToMe_ENGINE_LOG engine=renpy ev=open'),close=out.indexOf('ToMe_ENGINE_LOG engine=renpy ev=close');
 assert.ok(open>=0&&close>open,'the history screen up and gone is said on the shared backlog channel');
 const after=records(out.slice(close));
 assert.ok(after.some(r=>r.role==='system'&&r.id==='H:'&&!r.text),'the history rows are cleared when it closes');
 const last=recs.filter(r=>!r.role&&r.text===LINE).pop();
 assert.equal(last.hidden,false,'MeguLit stopped hiding: the line goes out once more as the game\'s own');
});

test('kernel: the history rows and the name are drawn by the reader in place, and embedAll alone writes the control file',()=>{
 const t=new ED.UiTracker({defer:()=>{}});
 const [name]=t.feed(TP.parseChars('ToMe_CHARS engine=renpy line=8 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n=2 rects=10,20,24,30;34,20,24,30 role=name id=N:0 box=10,20,48,30 text='+NAME));
 assert.equal(name.originalHidden,true);assert.equal(name.embedded,undefined);
 assert.deepEqual(name.rows,[{text:NAME,x:10,y:20,w:48,h:30}]);
 const [row]=t.feed(TP.parseChars('ToMe_CHARS engine=renpy line=9 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n=4 rects=200,150,22,32;222,150,22,32;244,150,22,32;266,150,22,32 role=system id=H:0 box=200,150,88,32 text=昔の台詞'));
 assert.equal(row.originalHidden,true);assert.equal(row.role,'system');
 const writes=[];
 new ED.EngineDraw({profile:{draw:{embedAll:true}},transport:{write:(c,e)=>writes.push(ED.krkrControlText(c,e)),stop(){}}});
 assert.match(writes.at(-1)||'',/^#cfg roles=0 embed=0 zh=1 embedAll=1\r\n/,'the script learns of embedAll without draw.embed');
 assert.equal(typeof ED.EngineDraw.prototype.ask,'undefined','no replacement is asked for any more');
});

test('kernel: with draw.embedAll the reader draws no second name above its line (the name is drawn in place)',()=>{
 const {HookNative}=require('../core/hook-native.cjs');
 const plate=(profile,hookHideNames=false)=>Object.assign(Object.create(HookNative.prototype),{enabled:true,route:'custom',profile,preferences:{hookHideNames}}).speakerPlate(NAME);
 assert.equal(plate({}),false);
 assert.equal(plate({},true),true);
 assert.equal(plate({draw:{embedAll:true}},true),false);
 assert.equal(plate({draw:{embedAll:true}}),false);
});

test('the script stays ASCII (Ren\'Py 7 and older run it as Python 2 source without a coding line)',()=>{
 const src=fs.readFileSync(path.join(root,'native/MeguLitRenpy.py'));
 assert.ok(src.every(b=>b<0x80),'non-ASCII byte in native/MeguLitRenpy.py');
});
