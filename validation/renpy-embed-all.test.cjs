// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Ren'Py embedAll (draw.embedAll, docs/engine-renpy-embed.md; owner 2026-12-08: 「对话框里不要出现任何游戏原文，只显示 MeguLit 的」):
   the production script native/MeguLitRenpy.py against the stand-in Ren'Py (native/renpytext/selftest/host.py --sink-full,
   no game), its records through the kernel (core/engine-draw.cjs, core/hook-native.cjs charRects) and the reader's answer
   (services/reader.cjs drawEmbed). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const TP=require('../core/text-paths.cjs'),ED=require('../core/engine-draw.cjs');
const root=path.join(__dirname,'..');
function python(){for(const [cmd,args] of [['python',['-I']],['py',['-3','-I']]]){const r=spawnSync(cmd,[...args,'-c','import sys;print(sys.version_info[0])'],{encoding:'utf8',windowsHide:true});if(r.status===0&&r.stdout.trim()==='3')return [cmd,args];}return null;}
const py=python();
function scenario(){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-renpy-full-'));
 try{
  const r=spawnSync(py[0],[...py[1],path.join(root,'native/renpytext/selftest/host.py'),'--sink-full',path.join(root,'native/MeguLitRenpy.py'),path.join(dir,'ctl.txt')],{encoding:'utf8',windowsHide:true,maxBuffer:1<<20});
  assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const LINE='今日は晴れ',NAME='春香';

test('Ren\'Py embedAll: while MeguLit hides the game text, no Text is ever drawn visible with the game\'s own string',{skip:!py&&'no Python 3'},()=>{
 const {host}=scenario();
 const restoreAt=host.restore_at;
 const before=host.shown.slice(0,restoreAt);
 assert.ok(before.length>=20,'the scenario drew the say window, a menu and the history screen');
 const leaked=before.filter(([text,visible])=>visible&&!/\{rb\}|\{size=/.test(text));
 assert.deepEqual(leaked,[],'every visible Text shows MeguLit\'s text (ruby tags, or the Chinese line)');
 assert.ok(before.some(([text,visible])=>text===LINE&&!visible),'the line waits invisible until its replacement comes');
 assert.ok(before.some(([text,visible])=>text===NAME&&!visible),'so does the speaker\'s name');
 assert.equal(host.what_1,'{rb}今日{/rb}{rt}きょう{/rt}は晴れ','the ruby comes first');
 assert.equal(host.name_1,'{rb}春香{/rb}{rt}はるか{/rt}','the name gets its ruby, never a translation');
 assert.equal(host.what_2,'{rb}今日{/rb}{rt}きょう{/rt}は晴れ\n{size=-4}{font=zh.ttf}今天晴朗{/font}{/size}','then the Chinese, as a smaller second paragraph');
 assert.deepEqual([...host.rollback].sort(),[['{rb}春香{/rb}{rt}はるか{/rt}',true],['{rb}今日{/rb}{rt}きょう{/rt}は晴れ\n{size=-4}{font=zh.ttf}今天晴朗{/font}{/size}',true]].sort(),
  'rollback / load rebuilds the Texts: the first frame of each already shows MeguLit\'s text');
 assert.equal(host.asked_rollback,2,'and nothing is asked again');
 assert.deepEqual(host.caps,['はい\n{size=-4}{font=zh.ttf}是{/font}{/size}','いいえ'],'a caption with its text shows it from its first frame; the other waits');
 assert.ok(before.some(([text,visible])=>text==='いいえ'&&!visible));
 assert.deepEqual(host.log,['昔の台詞','{rb}今日{/rb}{rt}きょう{/rt}は晴れ\n{size=-4}{font=zh.ttf}今天晴朗{/font}{/size}','{rb}春香{/rb}{rt}はるか{/rt}'],
  'history: a line said this run (and a name no longer in the control file) shows MeguLit\'s text; an older one waits');
 assert.ok(before.some(([text,visible])=>text==='昔の台詞'&&!visible));
 assert.deepEqual(host.restored,[LINE,NAME,LINE,'昔の台詞'],'MeguLit stops hiding: every Text has the game\'s own text back');
 assert.ok(host.tail.every(([,visible])=>visible),'and is drawn');
});

test('Ren\'Py embedAll records: the line is the game\'s (emb=2, Japanese boxes only), asks follow the line\'s own record',{skip:!py&&'no Python 3'},()=>{
 const {out,host}=scenario();
 const recs=out.filter(l=>l.startsWith('ToMe_CHARS ')).map(l=>TP.parseChars(l.replace(/\x1f/g,'\n')));
 assert.ok(recs.every(Boolean),'every record parses with the shared parser');
 const asks=recs.filter(r=>r.role==='system'&&r.id!=='A:shown').map(r=>[r.id,r.text]);
 const shown=recs.filter(r=>r.id==='A:shown');
 assert.ok(shown.length>=1&&shown.every(r=>r.hidden===true&&r.text===LINE),'a line that shows MeguLit text confirms to the bridge (hidden=1) that the original stays out of sight');
 assert.ok(recs.filter(r=>r.role==='system').every(r=>r.hidden===true),'every A: record says hidden=1 (HookBridge engine pass-through)');
 assert.deepEqual(asks,[['A:name',NAME],['A:line',LINE],['A:choice','いいえ'],['A:log','昔の台詞']],'each text asked for once');
 assert.ok(recs.every(r=>r.role!=='system'||(r.box.join()==='0,0,0,0'&&r.rects.length===0)));
 const firstLine=recs.findIndex(r=>!r.role&&r.text===LINE),askLine=recs.findIndex(r=>r.id==='A:line');
 assert.ok(firstLine>=0&&firstLine<askLine,'the line (with any ruby of the game) goes out before its ask');
 const lines=recs.filter(r=>!r.role&&r.text===LINE),last=lines.pop();
 assert.ok(lines.length>=2&&lines.every(r=>r.emb===2&&r.hidden===false&&r.rects.length===5),'the reader draws nothing of it, the boxes are the Japanese only');
 assert.ok(last.emb===undefined&&last.hidden===false,'MeguLit stopped hiding: the line goes out once more as the game\'s own');
 const names=recs.filter(r=>r.role==='name');
 assert.ok(names.length&&names.every(r=>r.emb===2&&r.text===NAME&&r.rects.length===2),'the name item is reported once it shows MeguLit\'s text');
 assert.deepEqual(host.asked_1,['A:name box=0,0,0,0 text='+NAME,'A:line box=0,0,0,0 text='+LINE]);
});

test('kernel: embedAll in the control header, asks with early answers, a sentence that left the table may be asked again',()=>{
 const writes=[],asks=[];
 const transport={write:(cfg,entries)=>writes.push(ED.krkrControlText(cfg,entries)),stop(){}};
 const d=new ED.EngineDraw({profile:{draw:{embed:true,embedAll:true,roles:true}},transport,onAsk:a=>asks.push(a)});
 assert.match(writes.at(-1),/^#cfg roles=1 embed=1 zh=1 embedAll=1\r\n/);
 assert.equal(new ED.EngineDraw({profile:{draw:{embed:true}},transport:{write:(c,e)=>writes.push(ED.krkrControlText(c,e)),stop(){}}}).cfg.embedAll,undefined);
 assert.match(writes.at(-1),/^#cfg roles=0 embed=1 zh=1\r\n/,'without the key the header is as before');
 assert.equal(d.ask(LINE,{role:'line',engine:'renpy'}),true);
 assert.deepEqual(asks,[{key:LINE,text:LINE,engine:'renpy',role:'line',early:true}]);
 assert.equal(d.line({engine:'renpy',text:LINE}),false,'a dialogue record of a text already asked for does not ask again');
 d.put(LINE,{ruby:[[0,2,'きょう']],zh:''});
 assert.equal(d.ask(LINE,{role:'line',engine:'renpy'}),false,'already answered: the answer goes out again instead');
 assert.ok(writes.at(-1).includes(LINE+'\t0:2:きょう\t'));
 for(let i=0;i<ED.MAX;i++)d.put('句'+i,{});
 assert.equal(d.entries.has(LINE),false);
 assert.equal(d.ask(LINE,{role:'log',engine:'renpy'}),true,'gone from the newest 64: asked again instead of waiting forever');
 const off=new ED.EngineDraw({profile:{draw:{embed:true}},transport:{write(){},stop(){}},onAsk:a=>asks.push(a)});
 assert.equal(off.ask('別の句',{role:'line'}),false,'without draw.embedAll an ask is ignored');
});

test('kernel: an A:<kind> record is an ask, never a UI item; an emb UI item keeps only its look-up copy',()=>{
 const {HookNative}=require('../core/hook-native.cjs');
 const seen=[],emitted=[];
 const hook={drawLog(){},emit:m=>emitted.push(m),gamePid:()=>4242,ensureEngineDraw:()=>({ask:(t,o)=>seen.push([t,o])}),engineDrawAsk:HookNative.prototype.engineDrawAsk};
 HookNative.prototype.charRects.call(hook,'ToMe_CHARS engine=renpy line=7 hidden=0 sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n=0 rects= role=system id=A:choice box=0,0,0,0 text=いいえ');
 assert.deepEqual(seen,[['いいえ',{role:'choice',engine:'renpy'}]]);
 assert.deepEqual(emitted,[],'nothing reaches the reader');
 const t=new ED.UiTracker({defer:()=>{}});
 const [m]=t.feed(TP.parseChars('ToMe_CHARS engine=renpy line=8 hidden=0 sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n=2 rects=10,20,24,30;34,20,24,30 role=name id=N:0 box=10,20,48,30 emb=2 text='+NAME));
 assert.equal(m.embedded,true);
 const [plain]=new ED.UiTracker({defer:()=>{}}).feed(TP.parseChars('ToMe_CHARS engine=renpy line=8 hidden=0 sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n=0 rects= role=choice id=C:0 box=10,20,48,30 text=はい'));
 assert.equal(plain.embedded,undefined,'a UI item the game drew as its own stays as before');
});

test('reader: an early ask is answered with the ruby at once and the Chinese after; a name gets its ruby only',async()=>{
 const {Reader}=require('../services/reader.cjs');
 const ER=require('../services/example-ruby.cjs'),keep=ER.exampleRuby;
 ER.exampleRuby=async(_,__,items)=>({items:items.map(it=>({text:it.text,spans:it.text===NAME?[{start:0,end:2,reading:'はるか'}]:[{start:0,end:2,reading:'きょう'}]}))});
 try{
  const replies=[],translated=[];
  const reader=Object.assign(Object.create(Reader.prototype),{runtime:{learning:()=>null},targetLanguage:()=>'zh',localTranslation:()=>'',zeroLatencyEnabled:()=>false,baseOptions:()=>({}),embedCached(){},
   chainTranslate:async text=>{translated.push(text);return {text:'今天晴朗'};},visualGeneration:0});
  reader.gal={hooks:{state:{},semanticTranslation:()=>true,drawEmbedReply:(k,o)=>replies.push([k,o])}};
  await reader.drawEmbed({key:LINE,text:LINE,engine:'renpy',role:'line',early:true});
  assert.deepEqual(replies,[[LINE,{ruby:[[0,2,'きょう']],zh:''}],[LINE,{ruby:[[0,2,'きょう']],zh:'今天晴朗'}]]);
  replies.length=0;translated.length=0;
  await reader.drawEmbed({key:NAME,text:NAME,engine:'renpy',role:'name',early:true});
  assert.deepEqual(replies,[[NAME,{ruby:[[0,2,'はるか']],zh:''}]]);assert.deepEqual(translated,[],'a name is never translated');
  replies.length=0;
  await reader.drawEmbed({key:'这是什么',text:'这是什么',engine:'renpy',role:'line',early:true});
  assert.deepEqual(replies,[['这是什么',{ruby:[],zh:''}]],'not Japanese: answered as it is, so it does not wait forever');
  assert.deepEqual(translated,[],'and not translated');
  replies.length=0;
  await reader.drawEmbed({key:LINE,text:LINE,engine:'krkr'});
  assert.deepEqual(replies,[[LINE,{ruby:[[0,2,'きょう']],zh:'今天晴朗'}]],'an ordinary ask: one answer, as before');
  replies.length=0;
  await reader.drawEmbed({key:'这是什么',text:'这是什么',engine:'krkr'});
  assert.deepEqual(replies,[],'an ordinary ask for a text that is not Japanese: no answer, as before');
 }finally{ER.exampleRuby=keep;}
});

test('the script stays ASCII (Ren\'Py 7 and older run it as Python 2 source without a coding line)',()=>{
 const src=fs.readFileSync(path.join(root,'native/MeguLitRenpy.py'));
 assert.ok(src.every(b=>b<0x80),'non-ASCII byte in native/MeguLitRenpy.py');
});

test('the script and the kernel compute the same key for every kind of blank (a mismatch would leave a text invisible)',{skip:!py&&'no Python 3'},()=>{
 const samples=['今日は\u00a0晴れ','今日は\u2005晴れ','今日は\u3000晴れ','今日\tは\r\n晴れ','\ufeff今日は晴れ\u202f','今日は\u205f晴れ\u2028','a\u000bb\u000cc\u001fd','{rb}今日{/rb}{rt}きょう{/rt}は 晴れ{w}'];
 const code=`import sys, json, runpy, os
host = runpy.run_path(os.path.join(sys.argv[1], 'native', 'renpytext', 'selftest', 'host.py'), run_name='keys_host')
host['install_fakes']()
sys._megulit_renpy_sink = lambda s: None
runpy.run_path(os.path.join(sys.argv[1], 'native', 'MeguLitRenpy.py'), run_name='keys_script')
src = json.loads(sys.stdin.buffer.read().decode('utf-8'))
sys.stdout.buffer.write(json.dumps([sys._megulit_renpy.key_str(s) for s in src]).encode('utf-8'))`;
 const r=spawnSync(py[0],[...py[1],'-c',code,root],{input:JSON.stringify(samples),encoding:'utf8',windowsHide:true});
 assert.equal(r.status,0,r.stderr);
 const got=JSON.parse(r.stdout);
 const want=samples.map(s=>ED.keyOf(s.replace(/\{rt\}.*?\{\/rt\}/g,'').replace(/\{[^{}]*\}/g,'')));
 assert.deepEqual(got,want);
});
