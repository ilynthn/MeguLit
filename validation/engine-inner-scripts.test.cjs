// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {zip}=require('./helpers/engine-fixtures.cjs');
const sc=require('../services/original-engines/scenes.cjs');
function folder(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-story-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
test('Light.vn reads explicit text in Scripts and refuses encrypted scenario entries',t=>{
 const dir=folder(t),file=path.join(dir,'game.vndat'),story='Scripts/chapter/01.txt';
 const files={[story]:'~背景 空.png\n"今日は晴れです。\n.よかった！\n~待機 100\n"また明日。"\n','Scripts/system/menu.txt':'"設定を変更します。','data.txt':'"消去する'};
 fs.writeFileSync(file,zip(files));assert.equal(sc.detect(dir),'lightvn');
 assert.equal(sc.ENGINES.lightvn.scenes(dir)[0].read().toString(),files[story]);
 assert.deepEqual(sc.read('lightvn',dir).flatMap(s=>s.lines),['今日は晴れです。\nよかった！','また明日。']);
 fs.writeFileSync(file,zip(files,{flagged:[story]}));assert.equal(sc.readable('lightvn',dir),false);
 assert.equal(sc.unsupportedReason(dir)?.code,'LIGHTVN_ENCRYPTED_SCRIPT');
});
for(const id of ['evbox','cpk'])test(id+' routes inner scenarios and discards UI, sound and movie resources',t=>{
 const dir=folder(t),file=path.join(dir,'story.cpk');
 const data=new Map([['ui/menu.txt','設定を初期化する。'],['dialog/01.ks','; コメントです\n【花】\n「朝ですよ」[p]'],['dialog/02.dtl','花: おはよう！'],['voice.awb','ボイス素材です。'],['opening.usm','動画素材です。'],['config.json','続きから始めます。']]);
 fs.writeFileSync(file,id==='cpk'?'CPK ':'EVB\0');
 const reader=require('../services/original-engines/'+(id==='cpk'?'cri-cpk':'evb')+'.cjs');
 const entries=Array.from(data,([name,text])=>({name,path:name.split('/'),size:Buffer.byteLength(text),original:Buffer.byteLength(text)}));
 t.mock.method(reader,'list',()=>id==='cpk'?entries:{files:entries});
 const reads=[];t.mock.method(reader,'read',(_,entry)=>{reads.push(entry.name);return Buffer.from(data.get(entry.name));});
 const result=sc.read(id,dir);
 assert.deepEqual(result.flatMap(s=>s.lines),['「朝ですよ」','おはよう！']);
 assert.deepEqual(result.map(s=>s.who),[['花'],['花']]);
 assert.deepEqual(reads,['dialog/01.ks','dialog/02.dtl']);
 const patched=sc.read(id,dir,new Map([['dialog/02.dtl',Buffer.from('小花: 早上好！')]]));
 assert.deepEqual(patched.map(s=>[s.patched,s.lines]),[[false,['「朝ですよ」']],[true,['早上好！']]]);
 for(const s of sc.ENGINES[id].scenes(dir))assert.equal(s.read().toString(),data.get(s.name));
});

const {cpk}=require('./helpers/scenario-containers.cjs');
function evbox(name,data){
 const h=Buffer.alloc(79),opt=Buffer.alloc(53);
 opt.writeUInt32LE(data.length,2);opt.writeUInt32LE(data.length,49);
 const table=Buffer.concat([Buffer.alloc(16),Buffer.from(name+'\0','utf16le'),Buffer.of(2),opt]);
 h.write('EVB\0');h.writeUInt32LE(table.length+15,64);h[76]=1;
 return Buffer.concat([h,table,Buffer.alloc(4),data]);
}
for(const [id,pack] of Object.entries({cpk,evbox}))test(id+' refreshes its real directory after replacing a script with media',t=>{
 const dir=folder(t),file=path.join(dir,'data.cpk'),data=Buffer.from('花: おはよう！');
 fs.writeFileSync(file,pack('intro.dtl',data));
 assert.deepEqual(sc.read(id,dir).flatMap(s=>s.lines),['おはよう！']);
 fs.writeFileSync(file,pack('intro.ogg',data));fs.utimesSync(file,100,100);
 assert.equal(sc.readable(id,dir),false);
});

test('EVB overrides and archive entries keep their own script grammar and Chinese lines',t=>{
 const dir=folder(t),file=path.join(dir,'patch.cpk'),eng=sc.ENGINES.evbox;
 for(const [name,raw,translated] of [
  ['intro.dtl','花: おはよう！','小花: 早上好！'],
  ['intro.txt','おはよう！','早上好！']
 ]){
  fs.writeFileSync(file,evbox(name,Buffer.from(raw)));
  const [s]=sc.read('evbox',dir,new Map([[name,Buffer.from(translated)]]));
  assert.equal(s.patched,true);
  assert.deepEqual(s.lines,['早上好！']);
  if(name.endsWith('.dtl'))assert.deepEqual(s.who,['小花']);
  const patch=folder(t),translatedFile=path.join(patch,'translated.cpk');
  fs.writeFileSync(translatedFile,evbox(name,Buffer.from(translated)));
  const ot=require('../services/original-text.cjs');
  const built=ot.buildPatch({runtime:{engine:'evbox',file:dir}},translatedFile);
  assert.equal(built.patched,1);
  assert.deepEqual(built.script.lines,['早上好！']);
  const [entry]=eng.archiveEntries(file);
  assert.deepEqual(entry.parse().lines,['おはよう！']);
  const [bad]=sc.read('evbox',dir,new Map([[name,Buffer.alloc(0)]]));
  assert.deepEqual([bad.patched,bad.lines],[false,['おはよう！']]);
 }
});
for(const [id,pack,archive,member] of [['cpk',cpk,'data/script.cpk','intro.scx'],['evbox',evbox,'einsteinAP.cpk','intro.bin']]){
 test(id+' limits the old scanner to legacy layouts with no readable typed scene',t=>{
  const dir=folder(t),file=path.join(dir,archive),raw=Buffer.from('今日はよく晴れていますね。');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const other=path.join(dir,'other.cpk');
  fs.writeFileSync(other,pack(member,raw));
  assert.equal(sc.readable(id,dir),false);
  fs.writeFileSync(file,pack(member,raw));
  assert.deepEqual(sc.read(id,dir).flatMap(s=>s.lines),[raw.toString()]);
  assert.ok(sc.ENGINES[id].sources(dir).includes(file));
  fs.writeFileSync(other,pack('intro.dtl',Buffer.from('花: また明日！')));
  assert.deepEqual(sc.read(id,dir).flatMap(s=>s.lines),['また明日！']);
  fs.writeFileSync(other,pack('intro.dtl',Buffer.from('[wait time="2"]')));
  assert.deepEqual(sc.read(id,dir).flatMap(s=>s.lines),[raw.toString()]);
  fs.writeFileSync(file,pack('menu.bin',raw));
  assert.equal(sc.readable(id,dir),false);
 });
}

for(const [id,pack] of Object.entries({cpk,evbox}))test(id+' recovers authored Dialogic and AIR events without changing the scene index',t=>{
 const dir=folder(t),root=folder(t),engine=sc.ENGINES[id];
 const native=require('../services/script-model.cjs');
 const write=(name,text)=>fs.writeFileSync(path.join(dir,name+'.cpk'),pack(name,Buffer.from(text)));
 write('aki.dch','{"@path":"res://addons/dialogic/Resources/character.gd","display_name":"？？？"}');
 write('intro.dtl',[
  '[voice path="res://a/01.ogg"]','aki: [color=#123456]空[/color]を見よう。',
  '- 東','\tjump Day','- 西','\tjump Night',
 ].join('\n'));
 write('next.was','__story\n@@message{"label":"秋","target":"textMain","voiceFile":"cv02.mp3"}\n\t「そうだね」');
 write('notes.txt','これは普通の文章だ。');
 write('menu.dtl','aki: 別の画面');
 write('title.ogg','これは音楽だ。');
 const before=sc.read(id,dir),sources=engine.sources(dir);
 assert.deepEqual(before.find(s=>s.name.endsWith('intro.dtl')).lines,['空を見よう。']);
 const model=()=>engine.semanticScenes?native.read(root,path.join(dir,'run.exe'),id):[];
 const all=model();
 const row=all?.find(s=>s.name.endsWith('intro.dtl')),say=row?.records.find(r=>r.kind==='dialogue');
 assert.equal(say?.text,'空を見よう。');
 assert.deepEqual([say.speakerId,say.speaker,say.voice],['aki','？？？','a/01']);
 assert.deepEqual(say.colors,[{start:0,end:1,color:'#123456'}]);
 assert.deepEqual(row.choices.map(g=>g.options.map(o=>[o.text,o.target,o.targetKind])),[[['東','Day','label'],['西','Night','label']]]);
 const other=all.find(s=>s.name.endsWith('next.was')).records.find(r=>r.kind==='dialogue');
 assert.deepEqual([other.text,other.speaker,other.voice,other.window.id],['「そうだね」','秋','cv02','textMain']);
 assert.equal(all.length,2);
 assert.deepEqual(sc.read(id,dir),before);
 assert.deepEqual(engine.sources(dir),sources);
 assert.ok(!engine.semanticSources(dir,root).some(f=>/(?:notes\.txt|menu\.dtl|title\.ogg)\.cpk$/.test(f)));
 write('aki.dch','{"@path":"res://addons/dialogic/Resources/character.gd","display_name":"秋"}');
 assert.equal(model().find(s=>s.name.endsWith('intro.dtl')).records.find(r=>r.kind==='dialogue').speaker,'秋');
});

for(const [id,pack] of Object.entries({cpk,evbox}))test(id+' uses TextIns arguments for LSB and keeps invalid LSB groups out of the dialogue stream',t=>{
 const dir=folder(t),root=folder(t),engine=sc.ENGINES[id];
 const bytes=fs.readFileSync(path.join(__dirname,'fixtures/livemaker/00000001.lsb'));
 fs.writeFileSync(path.join(dir,'chapter.cpk'),pack('scene.lsb',bytes));
 const read=()=>engine.semanticScenes?.(dir,root)??[];
 const [s]=read();
 assert.equal(s?.records.find(r=>r.text==='Wait for click')?.window?.id,'メッセージボックス');
 assert.equal(s.records.filter(r=>r.backlog===true).length,6);
 fs.writeFileSync(path.join(dir,'part.cpk'),pack('broken.lsb',bytes.subarray(0,-1)));
 fs.writeFileSync(path.join(dir,'intro.cpk'),pack('other.dtl',Buffer.from('秋: もしもし。')));
 assert.deepEqual(read().map(m=>m.name.split('/').at(-1)),['other.dtl']);
});
