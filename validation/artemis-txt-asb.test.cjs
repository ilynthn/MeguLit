// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const scenes=require('../services/original-engines/scenes.cjs');
function asb(items){const parts=[Buffer.from('ASB\0\0'),u32(items.length)];const str=s=>{const b=Buffer.from(s,'utf8');return Buffer.concat([u32(b.length),b,Buffer.from([0])]);};
 for(const it of items){if(it.label){parts.push(u32(1),str(it.label));continue;}parts.push(u32(0),str(it.cmd),u32(1),u32(Object.keys(it.a||{}).length));for(const [k,v] of Object.entries(it.a||{}))parts.push(str(k),str(v));}
 return Buffer.concat(parts);}
function u32(v){const b=Buffer.alloc(4);b.writeUInt32LE(v);return b;}
function pf8(files){const names=Object.keys(files);let idx=[u32(names.length)];let size=4;for(const n of names)size+=4+Buffer.byteLength(n)+4+8;size+=4+8*names.length+8;
 let off=7+size;const data=[];const ents=[];for(const n of names){const nb=Buffer.from(n);ents.push(Buffer.concat([u32(nb.length),nb,u32(0),u32(off),u32(files[n].length)]));data.push(files[n]);off+=files[n].length;}
 const index=Buffer.concat([u32(names.length),...ents,u32(0),Buffer.alloc(8*names.length+8)]);const key=crypto.createHash('sha1').update(index).digest();
 const enc=data.map(b=>{const c=Buffer.from(b);for(let i=0;i<c.length;i++)c[i]^=key[i%20];return c;});
 const head=Buffer.alloc(7);head.write('pf8');head.writeUInt32LE(index.length,3);return Buffer.concat([head,index,...enc]);}
test('Artemis plain-text scenario/*.txt inside a pf8 archive',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'art-'));
 const txt='*start\r\n; comment\r\n[name 春香]\r\n「おはよう、今日はいい天気だね」[r]\r\nそう言って笑った。\r\n\r\n[sel_text text="右へ行く"]\r\n[bg file="a.png"]\r\n';
 fs.writeFileSync(path.join(dir,'root.pfs'),pf8({['system\\readme.txt']:Buffer.from('not a scenario'),['scenario\\s01.txt']:Buffer.from(txt,'utf8')}));
 const list=scenes.ENGINES.artemis.scenes(dir);assert.deepStrictEqual(list.map(s=>s.name),['s01.txt']);
 const p=scenes.ENGINES.artemis.parse(list[0].read());
 assert.deepStrictEqual(p.lines,['「おはよう、今日はいい天気だね」\nそう言って笑った。','右へ行く']);
 fs.rmSync(dir,{recursive:true,force:true});});
test('Artemis compiled .asb: print runs, ruby base, sel_text',()=>{
 const b=asb([{label:'top'},{cmd:'name',a:{'0':'春香'}},{cmd:'print',a:{data:'今日は'}},{cmd:'ruby',a:{text:'いい'}},{cmd:'print',a:{data:'良い'}},{cmd:'/ruby'},{cmd:'print',a:{data:'天気だね'}},{cmd:'p'},{cmd:'sel_text',a:{text:'帰る'}}]);
 const p=scenes.ENGINES.artemis.parse(b);assert.deepStrictEqual(p.lines,['今日は良い天気だね','帰る']);});
test('Artemis Lua .ast still goes through parseAst',()=>{
 const p=scenes.ENGINES.artemis.parse(Buffer.from('astver = 2.0\nast = { block_00000 = { {"text"}, text = { "こんにちは" } } }','utf8'));assert.ok(p.lines.includes('こんにちは'));});
test('loose scenario/*.txt without Artemis evidence is not claimed',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'art-'));fs.mkdirSync(path.join(dir,'scenario'));fs.writeFileSync(path.join(dir,'scenario','a.txt'),'あいう');
 assert.strictEqual(scenes.ENGINES.artemis.scenes(dir).length,0);fs.writeFileSync(path.join(dir,'scenario','main.iet'),'x');
 assert.strictEqual(scenes.ENGINES.artemis.scenes(dir).length,1);fs.rmSync(dir,{recursive:true,force:true});});

const JA_LINES=[
 '「おはよう、今日はいい天気だね」',
 'そう言って笑った。',
 '「これから学校へ行こうか」',
 '「うん、急がないと遅刻しちゃうよ」',
 '二人は駅に向かって歩き出した。',
 '「昨日見た映画、すごく面白かったね」',
];
const ZH_LINES=[
 '「早上好，今天天气真好啊」',
 '她这样说着笑了起来。',
 '「我们现在去学校吧」',
 '「嗯，不快点的话要迟到了」',
 '两人朝着车站的方向走了过去。',
 '「昨天看的电影真是太有趣了」',
];
test('Artemis IET reads dialogue and choices from scenario files and pairs the Japanese base with the Chinese overlay',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'art-iet-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 function scenario(lines){return [
  '*intro','[flag_set name="管理" num="0"]','[speaker_change_pf name="春香" chrdef="HARU"]',
  '[maintxt_print text="'+lines[0].slice(0,3)+'"]','[maintxt_print2 text="'+lines[0].slice(3)+'"]','[batch_pf]',
  ...lines.slice(1,4).flatMap(line=>['[maintxt_print2 text="'+line+'"]','[batch_pf]']),
  '[menutxt_set text="'+lines[4]+'" file="200"]','[menutxt_set_flag nId="1" text="'+lines[5]+'"]'
 ].join('\r\n');}
 for(const [file,lines] of [['root.pfs',JA_LINES],['root.pfs.112',ZH_LINES]]){
  fs.writeFileSync(path.join(dir,file),pf8({'scenario\\100.iet':Buffer.from(scenario(lines)),'system\\menu.iet':Buffer.from(scenario(lines))}));
 }
 const [scene]=scenes.read('artemis',dir);
 const pages=lines=>[lines[0].slice(0,3)+'\n'+lines[0].slice(3),...lines.slice(1)];
 assert.deepEqual(scene?.lines,pages(ZH_LINES));
 assert.deepEqual(scene.who,['春香','','','','','']);
 assert.equal(scene.roles,'bbbbcc');
 assert.deepEqual(scene.anchors,['intro']);
 assert.deepEqual(scenes.ENGINES.artemis.originalLines(dir),pages(JA_LINES));
 assert.deepEqual(scenes.ENGINES.artemis.scenes(dir).map(s=>s.name),['100.iet']);
 const result=require('../services/adapter-probe-core.cjs').probeGame({dir,executable:path.join(dir,'game.exe'),title:'sample'});
 assert.equal(result.engines.find(e=>e.id==='artemis')?.dialogueLines,6);
});
function txtScene(lines){return '*start\r\n[name 春香]\r\n'+lines.map(l=>l+'\r\n').join('\r\n');}
function asbScene(lines){return asb([{label:'top'},...lines.flatMap(l=>[{cmd:'print',a:{data:l}},{cmd:'p'}])]);}
function mkGame(setup){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'art-under-')),root=fs.mkdtempSync(path.join(os.tmpdir(),'art-root-'));
 const exe=path.join(dir,'game.exe');fs.writeFileSync(exe,'MZ');setup(dir);
 return {dir,root,exe,clean(){fs.rmSync(dir,{recursive:true,force:true});fs.rmSync(root,{recursive:true,force:true});}};
}

test('Artemis originalLines adopts underlying Japanese scenario/*.txt and .asb across .pfs overlays',()=>{
 const {probeGame}=require('../services/adapter-probe-core.cjs'),ot=require('../services/original-text.cjs');
 const ja=[],zh=[];for(let i=0;i<10;i++){ja.push(...JA_LINES);zh.push(...ZH_LINES);}
 // 1. pf8 scenario/*.txt overlay (root.pfs Japanese + root.pfs.010 Chinese, including case difference S01.TXT / s01.txt)
 const gTxt=mkGame(dir=>{
  fs.writeFileSync(path.join(dir,'root.pfs'),pf8({['scenario\\S01.TXT']:Buffer.from(txtScene(ja),'utf8')}));
  fs.writeFileSync(path.join(dir,'root.pfs.010'),pf8({['scenario\\s01.txt']:Buffer.from(txtScene(zh),'utf8')}));
 });
 try{
  assert.deepStrictEqual(scenes.read('artemis',gTxt.dir).flatMap(s=>s.lines),zh);
  assert.deepStrictEqual(scenes.ENGINES.artemis.originalLines(gTxt.dir),ja);
  const r=probeGame({dir:gTxt.dir,executable:gTxt.exe,title:'t'},{budgetMs:30000});
  assert.strictEqual(r.step,'ok',JSON.stringify(r.engines));
  assert.strictEqual(r.detail,'artemis');
  assert.strictEqual(r.original,'layer');
  assert.strictEqual(r.japaneseLines,ja.length);
  const s=ot.scanRunning(gTxt.root,'art-txt',gTxt.exe);
  assert.strictEqual(s.status,'ready',JSON.stringify(s));
  assert.strictEqual(s.original?.auto,true);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(s.original.index,'utf8')).lines,ja);
 }finally{gTxt.clean();}
 // 2. pf8 compiled .asb overlay (root.pfs Japanese + root.pfs.010 Chinese)
 const gAsb=mkGame(dir=>{
  fs.writeFileSync(path.join(dir,'root.pfs'),pf8({['scenario\\s01.asb']:asbScene(ja)}));
  fs.writeFileSync(path.join(dir,'root.pfs.010'),pf8({['scenario\\s01.asb']:asbScene(zh)}));
 });
 try{
  assert.deepStrictEqual(scenes.read('artemis',gAsb.dir).flatMap(s=>s.lines),zh);
  assert.deepStrictEqual(scenes.ENGINES.artemis.originalLines(gAsb.dir),ja);
  const r=probeGame({dir:gAsb.dir,executable:gAsb.exe,title:'t'},{budgetMs:30000});
  assert.strictEqual(r.step,'ok',JSON.stringify(r.engines));
  assert.strictEqual(r.detail,'artemis');
  assert.strictEqual(r.original,'layer');
  assert.strictEqual(r.japaneseLines,ja.length);
  const s=ot.scanRunning(gAsb.root,'art-asb',gAsb.exe);
  assert.strictEqual(s.status,'ready',JSON.stringify(s));
  assert.strictEqual(s.original?.auto,true);
 }finally{gAsb.clean();}
});

test('Artemis originalLines adopts underlying Japanese when loose scenario/*.txt or .asb overrides root.pfs',()=>{
 const {probeGame}=require('../services/adapter-probe-core.cjs'),ot=require('../services/original-text.cjs');
 const ja=[],zh=[];for(let i=0;i<10;i++){ja.push(...JA_LINES);zh.push(...ZH_LINES);}
 const gLooseTxt=mkGame(dir=>{
  fs.writeFileSync(path.join(dir,'root.pfs'),pf8({['scenario\\s01.txt']:Buffer.from(txtScene(ja),'utf8')}));
  fs.mkdirSync(path.join(dir,'scenario'),{recursive:true});
  fs.writeFileSync(path.join(dir,'scenario','s01.txt'),Buffer.from(txtScene(zh),'utf8'));
 });
 try{
  assert.deepStrictEqual(scenes.ENGINES.artemis.originalLines(gLooseTxt.dir),ja);
  const r=probeGame({dir:gLooseTxt.dir,executable:gLooseTxt.exe,title:'t'},{budgetMs:30000});
  assert.strictEqual(r.step,'ok',JSON.stringify(r.engines));
  assert.strictEqual(r.original,'layer');
  assert.strictEqual(r.japaneseLines,ja.length);
  const s=ot.scanRunning(gLooseTxt.root,'art-ltxt',gLooseTxt.exe);
  assert.strictEqual(s.status,'ready',JSON.stringify(s));
  assert.strictEqual(s.original?.auto,true);
 }finally{gLooseTxt.clean();}
 const gLooseAsb=mkGame(dir=>{
  fs.writeFileSync(path.join(dir,'root.pfs'),pf8({['scenario\\s01.asb']:asbScene(ja)}));
  fs.mkdirSync(path.join(dir,'scenario'),{recursive:true});
  fs.writeFileSync(path.join(dir,'scenario','s01.asb'),asbScene(zh));
 });
 try{
  assert.deepStrictEqual(scenes.ENGINES.artemis.originalLines(gLooseAsb.dir),ja);
  const r=probeGame({dir:gLooseAsb.dir,executable:gLooseAsb.exe,title:'t'},{budgetMs:30000});
  assert.strictEqual(r.step,'ok',JSON.stringify(r.engines));
  assert.strictEqual(r.original,'layer');
  assert.strictEqual(r.japaneseLines,ja.length);
  const s=ot.scanRunning(gLooseAsb.root,'art-lasb',gLooseAsb.exe);
  assert.strictEqual(s.status,'ready',JSON.stringify(s));
  assert.strictEqual(s.original?.auto,true);
 }finally{gLooseAsb.clean();}
});

test('Artemis single-layer Chinese/Japanese .txt/.asb and Chinese-over-Chinese packs do not mis-adopt originals',()=>{
 const {probeGame}=require('../services/adapter-probe-core.cjs'),ot=require('../services/original-text.cjs');
 const ja=[],zh=[];for(let i=0;i<10;i++){ja.push(...JA_LINES);zh.push(...ZH_LINES);}
 const gZhOnly=mkGame(dir=>{
  fs.writeFileSync(path.join(dir,'root.pfs'),pf8({['scenario\\s01.txt']:Buffer.from(txtScene(zh),'utf8'),['scenario\\s02.asb']:asbScene(zh)}));
 });
 try{
  assert.strictEqual(scenes.ENGINES.artemis.originalLines(gZhOnly.dir),null);
  const r=probeGame({dir:gZhOnly.dir,executable:gZhOnly.exe,title:'t'},{budgetMs:30000});
  assert.strictEqual(r.step,'chinese-build');assert.strictEqual(r.original,null);
  const s=ot.scanRunning(gZhOnly.root,'art-zh',gZhOnly.exe);
  assert.strictEqual(s.status,'chinese-only');assert.ok(!s.original);
 }finally{gZhOnly.clean();}
 const gZhOverZh=mkGame(dir=>{
  fs.writeFileSync(path.join(dir,'root.pfs'),pf8({['scenario\\s01.txt']:Buffer.from(txtScene(zh),'utf8')}));
  fs.writeFileSync(path.join(dir,'root.pfs.010'),pf8({['scenario\\s01.txt']:Buffer.from(txtScene(zh),'utf8')}));
 });
 try{
  assert.strictEqual(scenes.ENGINES.artemis.originalLines(gZhOverZh.dir),null);
  const r=probeGame({dir:gZhOverZh.dir,executable:gZhOverZh.exe,title:'t'},{budgetMs:30000});
  assert.strictEqual(r.step,'chinese-build');assert.strictEqual(r.original,null);
 }finally{gZhOverZh.clean();}
 const gJaOnly=mkGame(dir=>{
  fs.writeFileSync(path.join(dir,'root.pfs'),pf8({['scenario\\s01.txt']:Buffer.from(txtScene(ja),'utf8'),['scenario\\s02.asb']:asbScene(ja)}));
 });
 try{
  assert.strictEqual(scenes.ENGINES.artemis.originalLines(gJaOnly.dir),null);
  const r=probeGame({dir:gJaOnly.dir,executable:gJaOnly.exe,title:'t'},{budgetMs:30000});
  assert.strictEqual(r.step,'ok');assert.strictEqual(r.original,null);assert.strictEqual(r.japaneseLines,ja.length*2);
 }finally{gJaOnly.clean();}
});

test('Artemis sources() and fingerprint track loose scenario/*.txt and .asb while keeping .pfs/.ast-only games identical',()=>{
 const ot=require('../services/original-text.cjs');
 const ja=[],zh=[];for(let i=0;i<10;i++){ja.push(...JA_LINES);zh.push(...ZH_LINES);}
 // Adding loose scenario/s01.txt next to root.pfs changes sources() and invalidates scanRunning cache
 const g=mkGame(dir=>{
  fs.writeFileSync(path.join(dir,'root.pfs'),pf8({['scenario\\s01.txt']:Buffer.from(txtScene(ja),'utf8')}));
 });
 try{
  const srcBefore=scenes.ENGINES.artemis.sources(g.dir);
  assert.deepStrictEqual(srcBefore,[path.join(g.dir,'root.pfs')]);
  const fpBefore=scenes.fingerprint('artemis',g.dir);
  const sBefore=ot.scanRunning(g.root,'art-fp',g.exe);
  assert.strictEqual(sBefore.status,'native-japanese');
  fs.mkdirSync(path.join(g.dir,'scenario'),{recursive:true});
  const looseTxt=path.join(g.dir,'scenario','s01.txt');
  fs.writeFileSync(looseTxt,Buffer.from(txtScene(zh),'utf8'));
  const srcAfter=scenes.ENGINES.artemis.sources(g.dir);
  assert.deepStrictEqual(srcAfter,[path.join(g.dir,'root.pfs'),looseTxt]);
  assert.notStrictEqual(scenes.fingerprint('artemis',g.dir),fpBefore);
  const sAfter=ot.scanRunning(g.root,'art-fp',g.exe);
  assert.strictEqual(sAfter.status,'ready',JSON.stringify(sAfter));
  assert.strictEqual(sAfter.original?.auto,true);
 }finally{g.clean();}
 // Games with only .pfs or only .ast keep the exact same sources() as before; bare scenario/*.txt without Artemis evidence is still ignored
 const gAstOnly=mkGame(dir=>{
  fs.mkdirSync(path.join(dir,'scenario'),{recursive:true});
  fs.writeFileSync(path.join(dir,'scenario','s01.ast'),'astver = 2.0\nast = { text = { "こんにちは" } }\n');
  fs.writeFileSync(path.join(dir,'scenario','notes.txt'),'plain text without pfs or iet');
 });
 try{
  assert.deepStrictEqual(scenes.ENGINES.artemis.sources(gAstOnly.dir),[path.join(gAstOnly.dir,'scenario','s01.ast')]);
 }finally{gAstOnly.clean();}
});

const scripts=require('../services/script-model.cjs');
const {isBody,scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');
const artReader=require('../services/original-engines/artemis.cjs');
function commandGame(t,files){
 const g=mkGame(dir=>fs.writeFileSync(path.join(dir,'root.pfs'),pf8(files)));
 t.after(g.clean);
 return {...g,model:()=>scripts.read(g.root,g.exe,'artemis')};
}

test('Artemis ASB keeps name slots, history, ruby and choices separate in offline command order',t=>{
 const bytes=asb([
  {label:'top'},{cmd:'name',a:{0:'H01',1:'？？？'}},{cmd:'print',a:{data:'夜🌙の'}},
  {cmd:'ruby',a:{text:'うみ'}},{cmd:'print',a:{data:'海'}},{cmd:'/ruby'},{cmd:'print',a:{data:'だよ。'}},{cmd:'p'},
  {cmd:'RegisterTextToHistory',a:{0:'H01',1:'履歴にだけ残す'}},
  {cmd:'sel_text',a:{text:'戻る'}},{cmd:'sel_text',a:{text:'進む'}},
  {label:'road'},{cmd:'print',a:{data:'ここは暗い。'}},{cmd:'p'},
 ]);
 const game=commandGame(t,{'scenario\\a.asb':bytes,'scenario\\b.iet':bytes});
 const before=scenes.read('artemis',game.dir);
 const result=game.model();
 assert.deepStrictEqual(result?.map(m=>m.name),['a.asb','b.iet']);
 for(const model of result){
  assert.deepStrictEqual(model.records.map(r=>r.kind),['speaker-name','dialogue','system','choice','choice','narration']);
  const row=scriptFields(model.records[1]);
  assert.deepStrictEqual([row.speakerId,row.speaker,row.hiddenName,row.text],['H01','？？？',true,'夜🌙の海だよ。']);
  assert.deepStrictEqual(row.readings,[{start:4,end:5,reading:'うみ'}]);
  assert.deepStrictEqual(row.ruby,[['海','うみ']]);
  assert.equal(row.backlog,'unknown');
  assert.equal(model.records[2].backlog,true);
  assert.equal(model.records[2].role,'history');
  assert.ok(!isBody(model.records[2]));
  assert.deepStrictEqual(model.choices.map(g=>[g.after,...g.options.map(o=>o.text)]),[[1,'戻る','進む']]);
  assert.equal(scriptFields(model.records[3]).target,'unknown');
 }
 assert.deepStrictEqual(artReader.semanticScenes(game.dir,game.root,{live:true}),[]);
 assert.deepStrictEqual(scenes.read('artemis',game.dir),before);
 assert.deepStrictEqual(before[0].lines,['夜🌙の海だよ。','履歴にだけ残す','戻る','進む','ここは暗い。']);
});
test('Artemis SCP binds variable print, inline ruby, repeated names and voice without treating Lua, comments or macro bodies as story',t=>{
 const text=[
  '*start','[name 春香]','「[print data=$player]さんは[ルビ rb="海/うみ"]が好き？」[r]','次の行だよ。','',
  '[lua]','local dialog = "これはコード"','[/lua]','[macro name="作業"]','定義内の文字','[/macro]',
  '[var name="名前にしない" data=0]','#UI test','[夏 name="？？？" voice="vo/n01.ogg"]',
  '「初めまして」','', '[dialog title="入力" message="設定です"]',
  '[sel_text text="橋;の]右"] // 末尾','[sel_text text="駅へ"]','',
  '[name $player]','「ただいま」','', '[未知マクロ]','誰かな。',
 ].join('\r\n');
 const game=commandGame(t,{'scenario\\script.txt':Buffer.from(text),'scenario\\noise.txt':Buffer.from('設定\n文字列\n本文\n')});
 const models=game.model();
 assert.deepStrictEqual(models?.map(m=>m.name),['script.txt']);
 const [m]=models,body=m.records.filter(isBody);
 assert.deepStrictEqual(body.map(r=>r.text),['「さんは海が好き？」\n次の行だよ。','「初めまして」','「ただいま」','誰かな。']);
 const observed=scriptFields(new ScriptLineSync(models).observe('「凛子さんは海が好き？」\n次の行だよ。'));
 assert.deepStrictEqual([observed.speaker,observed.refs[0].value,observed.readings[0].start,observed.controls],['春香','凛子',6,[{at:12,type:'break'}]]);
 assert.deepStrictEqual([body[1].speakerId,body[1].speaker,body[1].voice,body[1].voiceTracks[0].file],['夏','？？？','vo/n01','vo/n01.ogg']);
 assert.equal(body[2].speakerRef,'$player');
 assert.equal(body[3].kind,'unknown');
 assert.equal(m.records.find(r=>r.text==='設定です').kind,'system');
 assert.deepStrictEqual(m.choices[0].options.map(o=>o.text),['橋;の]右','駅へ']);
 assert.deepStrictEqual(artReader.semanticScenes(game.dir,game.root,{live:true}),[]);
});
test('Artemis damaged commands never contribute a prefix, invented reading, duplicated role or missing target',t=>{
 const good=asb([{cmd:'print',a:{data:'本物ですよ。'}},{cmd:'p'}]);
 const badCount=Buffer.from(good);badCount.writeUInt32LE(7,5);
 const badNul=Buffer.from(good);badNul[22]=1;
 const badUtf8=Buffer.from(good);badUtf8[badUtf8.indexOf(Buffer.from('本物'))]=0xff;
 const names=asb([{cmd:'name',a:{0:'春'}},{cmd:'name',a:{0:'秋'}},{cmd:'print',a:{data:'二人の声'}},{cmd:'p'}]);
 const files={'scenario\\names.asb':names,'scenario\\menu.asb':asb([{cmd:'sel_text',a:{text:'決定'}}])};
 for(const [i,data] of [badCount,badNul,badUtf8,good.subarray(0,-1),Buffer.concat([good,Buffer.of(1)]),
  asb([{cmd:'print',a:{data:'前半'}},{cmd:'ruby',a:{text:'よみ'}},{cmd:'print',a:{data:'読み'}}])].entries())files['bad'+i+'.asb']=data;
 for(const [i,tag] of ['[lua]','[/lua]','[sel_text text="未閉鎖]','[sel_text text="甲" text="乙"]'].entries()){
  files['scenario\\bad'+i+'.txt']=Buffer.from('*start\n[name 春]\n前半だよ。\n\n'+tag);
 }
 const models=commandGame(t,files).model();
 assert.deepStrictEqual(models?.map(m=>m.name),['menu.asb','names.asb']);
 assert.equal(models[0].choices[0].after,-1);
 assert.equal(models[1].records.at(-1).kind,'unknown');
 assert.equal(scriptFields(models[1].records.at(-1)).speaker,'unknown');
});
test('Artemis ASB and TXT semantic reads use the same underlying Japanese layer and never a translated command position',t=>{
 const pack=lines=>pf8({'scenario\\s01.asb':asbScene(lines),'scenario\\s02.txt':Buffer.from(txtScene(lines))});
 const g=mkGame(dir=>{
  fs.writeFileSync(path.join(dir,'root.pfs'),pack(JA_LINES));
  fs.writeFileSync(path.join(dir,'root.pfs.010'),pack(ZH_LINES));
 });
 t.after(g.clean);
 const result=scripts.read(g.root,g.exe,'artemis');
 assert.deepStrictEqual(result?.map(m=>m.records.filter(isBody).map(r=>r.text)),[JA_LINES,JA_LINES]);
 assert.deepStrictEqual(scenes.read('artemis',g.dir).flatMap(s=>s.lines),ZH_LINES.concat(ZH_LINES));
});

test('Artemis mixed projects preserve IET destination labels even when a file contains no text command',t=>{
 const g=commandGame(t,{
  'scenario\\100.iet':Buffer.from('*top\n[menutxt_set text="先に進む" file="700" label="start"]'),
  'scenario\\700.iet':Buffer.from('*start\n[var name="control" data=1]\n*next\n[file_change file="701"]'),
  'scenario\\b.txt':Buffer.from('*top\n[name 春]\n雨が降ってるよ。\n'),
 });
 const result=g.model();
 assert.deepStrictEqual(result?.map(m=>m.name),['100.iet','700.iet','b.txt']);
 assert.deepStrictEqual(result[1].records.map(r=>r.label),['700#start','700#next']);
 assert.equal(result[1].records.some(isBody),false);
 assert.equal(result[2].records.at(-1).speaker,'春');
 assert.deepStrictEqual(artReader.semanticScenes(g.dir,g.root,{live:true}),[]);
});

test('Artemis SCP nested conditions keep branch ownership without evaluating script variables',t=>{
 const source=['*entry','[if estimate="$route==1"]','[name 春]','春の道だよ。','[else]',
  '[loop estimate="$i < 3"]','[name 秋]','秋の道だよ。','[/loop]','[/if]','またいつか。'].join('\n');
 const result=commandGame(t,{'scenario\\intro.iet':Buffer.from(source)}).model();
 const rows=result?.[0].records.filter(isBody);
 assert.deepStrictEqual(rows?.map(r=>[r.speaker,r.condition?.arm]),[['春','then'],['秋','loop'],[undefined,undefined]]);
 assert.equal(rows[1].condition.outer.at,rows[0].condition.at);
 assert.equal(rows[1].condition.outer.arm,'else');
 assert.equal(rows[1].condition.expression,'$i < 3');
 assert.equal(rows[1].conditional,true);
});
