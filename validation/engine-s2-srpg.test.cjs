// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,ScriptLineSync,isBody}=require('../core/script-line-sync.cjs');
const crypto=require('node:crypto');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.srpg;
const file=path.join(__dirname,'../services/original-engines/srpg.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const z=n=>Buffer.alloc(n*4);
const d=n=>{const b=z(1);b.writeUInt32LE(n>>>0);return b;};
const cat=(...data)=>Buffer.concat(data.map(item=>typeof item==='number'?d(item):item));
const list=(...records)=>cat(records.length,...records.map((record,i)=>cat(i,record)));
const str=text=>{const b=Buffer.from(text+'\0','utf16le');return cat(b.length,b);};
const legend=name=>cat(z(2),str(name),str('これは説明欄です。'));
const conditional=cat(1,0x10,z(5));
function cmd(op,payload,guard=0){
 return cat(op,0x10000,str('コメントです。'),guard,501,payload);
}
function event(commands,guard=0,type=4){
 return cat(type,z(3),list(cat(guard,list(...commands))),str('編集用のデータです。'),legend('イベント名'));
}
function unit(name,v){
 return cat(z(40),Buffer.alloc(2),z(7),legend(name),z(21),1,0, // stats, no growth table, custom
  list(),list(),list(),list(),v>=1169?list():z(0),list(),list(),list(),list(),
  v>=1188?z(2):z(0),v>=1189?z(1):z(0),list(),list(),list());
}
function map(commands,v){
 return cat(1,1,0,z(7),z(16),z(2),str('マップ名です。'),0,legend('マップです。'),
  list(str('村を守る。')),list(str('味方の全滅。')),list(cat(legend('内部スイッチです。'),1)),
  z(6),list(),list(),list(),list(event(commands)),list(),list(),list(),list(),
  0,list(),z(5),list(),list(),list(),v>=1162?z(2):z(0));
}

function database(){
 const classData=cat(z(7),list(),0,list(),list(),1,1,0,list(),list(),list(),list(),
  z(2),0,0,z(11),list(),z(16),1,list(),0,0,0,legend('剣士'));
 const itemBase=cat(z(7),1,1,list(),0,list(),legend('道具'),0,0,0,0);
 const weapon=cat(itemBase,z(13),0,list(),0,list(),list(),list(),z(4),list(),list());
 const item=cat(itemBase,16,list(),list(),list(),z(7),list(),0,list());
 const skill=cat(33,z(5),z(7),0,0,0,0,0,legend('魔法'),z(6),list(),0,list());
 const state=cat(z(13),list(),1,0,legend('回復'),0,0);
 const terrain=cat(z(2),0,1,Buffer.of(0,0),list(cat(z(6),0,0,list(),0,0,list(),z(24),legend('雪原'))));
 return cat(list(classData),list(weapon),list(item),list(skill),list(state),list(terrain),list());
}
function project({maps=[],common=[],v=1322,encrypted=false,players=[],npcs=[]}={}){
 const header=Buffer.alloc(168);
 header.write('SDTS');
 header.writeUInt32LE(v,8);
 const optional=(v>=1184?12:0)+(v>=1283?10:0)+(v>=1188?6:0)+(v>=1250?1:0);
 const animExtra=(v>=1158?1:0)+(v>=1166?1:0)+(v>=1179?3:0)+(v>=1279?2:0);
 let data=cat(Buffer.alloc(16),255,0,list(...maps.map(c=>map(c,v))),
  list(),list(),v>=1278?list():z(0),list(...common),list(),list(),Buffer.alloc(10),z(optional),
  z(4),z(16),z(3),z(10),0,z(8+animExtra),list(...players.map(s=>unit(s,v))),
  v>=1322?database():z(7),list(),list(...npcs.map(s=>cat(0,legend(s),list()))),z(9));
 if(encrypted){
  header.writeUInt32LE(1,4);
  const token=v>=1301?'_dynamic':'keyset';
  const digest=crypto.createHash('md5').update(Buffer.from(token,'utf16le').subarray(0,token.length)).digest();
  data=legacy.rc4(digest,data);
 }
 return cat(header,data);
}

test('SRPG map opening commands resolve unit/NPC namespaces and preserve message controls without indexing editor labels',t=>{
 const spoken=String.raw`\fs[21]\vo[aki01]\C[2]聞いて\C[0]\wa[12]`+
  '\r\n'+String.raw`\fw[1]春\fw[0]だよ。\fs[0]\at[40]`;
 const b=project({players:['？？？'],npcs:['春'],maps:[[
  cmd(101,cat(str('最初の章'),z(7))),
  cmd(509,cat(z(2),str('コンソール専用。'),0)),
  cmd(0,cat(2,0,0,0,str(spoken))),
  cmd(3,cat(0,1,0,str('待ってください。'))),
  cmd(2,cat(z(5),str('朝になった。'))),
  cmd(102,cat(0,str('保存が終わりました。'),z(7)))
 ]]});
 const dir=game(t,{'data.dts':b}),before=legacy.parse(b);
 assert.ok(before.lines.includes('コメントです。'));
 const rows=reader.semanticScenes?.(dir)?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.kind),['title','dialogue','dialogue','narration','system']);
 const [,a,b2,n]=rows;
 assert.deepEqual(rows.map(r=>r.text),['最初の章','聞いて\n春だよ。','待ってください。','朝になった。','保存が終わりました。']);
 assert.equal(a.speaker,'？？？');
 assert.equal(a.speakerId,'unit:0');
 assert.equal(scriptFields(a).hiddenName,true);
 assert.equal(a.face.position,2);
 assert.equal(a.voice,'aki01');
 assert.equal(scriptFields(a).voiceOwner,'unknown');
 assert.equal(a.size,21);
 assert.deepEqual(a.effects.map(e=>[e.type,e.start,e.end,e.value]),[
  ['palette',0,3,'2'],['weight',4,5,'1'],['size',0,8,'21']
 ]);
 assert.deepEqual(scriptFields(a).controls,[
  {at:3,type:'pause',frames:12},{at:3,type:'break'},{at:8,type:'page',auto:true,frames:40}
 ]);
 assert.equal(b2.speaker,'春');
 assert.equal(b2.speakerId,'npc:0');
 assert.equal(scriptFields(n).speaker,'unknown');
 assert.ok(!isBody(rows[0])&&!isBody(rows[4]));
 assert.deepEqual(legacy.parse(b),before);
 assert.deepEqual(reader.semanticSources(dir),legacy.sources(dir));
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'demo.exe');
 assert.equal(scripts.backend(exe,'srpg'),'srpg');
 const saved=scripts.read(dir,exe,'srpg');
 assert.deepEqual(saved.flatMap(s=>s.records),rows);
 assert.deepEqual(scripts.read(dir,exe,'srpg'),JSON.parse(JSON.stringify(saved)));
});

test('SRPG encrypted common event resolves dynamic references and choices without fabricating jump addresses',t=>{
 const data=project({v:1140,encrypted:true,common:[event([
  cmd(0,cat(1,0,3,0,str(String.raw`\actは\pdb[7]に\va1[12]円を渡した。`)),conditional),
  cmd(103,cat(list(cat(str('引き返す'),z(3),0),cat(str('ここで待つ'),z(3),conditional)),0)),
  cmd(2,cat(z(5),str('雨が上がった。')))
 ])]});
 const dir=game(t,{'data.dts':data});
 const scene=reader.semanticScenes?.(dir)?.[0];
 assert.deepEqual(scene?.records.map(r=>r.kind),['dialogue','choice','choice','narration']);
 const row=scene.records[0];
 assert.equal(row.conditional,true);
 assert.equal(row.text,'はに円を渡した。');
 assert.equal(scriptFields(row).speaker,'unknown');
 assert.deepEqual(row.refs.map(r=>[r.start,r.end,r.ref]),[[0,0,'act'],[1,1,'pdb[7]'],[2,2,'va1[12]']]);
 assert.deepEqual(scene.choices.map(g=>g.after),[0]);
 assert.deepEqual(scene.choices[0].options.map(o=>[o.text,o.conditional,o.target]),[
  ['引き返す',undefined,undefined],['ここで待つ',true,undefined]
 ]);
});

test('SRPG voice and wait offsets bracket a substituted name without assuming its owner',t=>{
 const phrase=String.raw`\vo[before]\wa[15]\act\vo[after]\wa[5]さんですね。`;
 const data=project({common:[event([cmd(0,cat(1,0,3,0,str(phrase)))])]});
 const dir=game(t,{'data.dts':data});
 const scene=reader.semanticScenes?.(dir)?.[0];
 assert.equal(scene?.records[0].text,'さんですね。');
 const fields=scriptFields(new ScriptLineSync([scene]).observe('美咲さんですね。'));
 assert.deepEqual(fields.voiceTracks,[{at:0,voice:'before'},{at:2,voice:'after'}]);
 assert.deepEqual(fields.controls.map(c=>[c.at,c.frames]),[[0,15],[2,5]]);
 assert.equal(fields.voiceOwner,'unknown');
});

test('SRPG unsupported class layouts and truncated event data cannot emit embedded string-pool messages',t=>{
 const real=event([cmd(2,cat(z(5),str('確定した一文。')))],conditional);
 const bad=event([cmd(2,cat(z(5),str('未完のページです。'))),cmd(33333,str('未対応の指令。'))]);
 const dir=game(t,{'data.dts':project({common:[real,bad]})});
 const scenes=reader.semanticScenes?.(dir)??[];
 assert.deepEqual(scenes.flatMap(s=>s.records.map(r=>[r.text,r.conditional])),[['確定した一文。',true]]);
 const archive=project({common:[real]});
 const end=archive.indexOf(Buffer.from('イベント名','utf16le'));
 assert.ok(end>0);
 for(const invalid of [archive.subarray(0,end),project({v:9999,common:[real]})]){
  const tmp=game(t,{'data.dts':invalid});
  assert.deepEqual(reader.semanticScenes(tmp),[]);
 }
});

test('SRPG unrecognized plugin arguments and an incomplete database never supply a speaker or voice filename',t=>{
 const raw=project({npcs:['仮の表示名'],maps:[[
  cmd(3,cat(0,1,0,str('\\unknown[7]誤って読まない。'))),
  cmd(3,cat(0,1,0,str('\\vo[one]夜。\\vo[two]朝。'))),
  cmd(0,cat(1,2,0,0,str('発言者未指定。')))
 ]]});
 const at=raw.indexOf(Buffer.from('仮の表示名','utf16le'));
 assert.ok(at>0);
 const dir=game(t,{'data.dts':raw.subarray(0,at+2)});
 const rows=reader.semanticScenes?.(dir)?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['夜。朝。','発言者未指定。']);
 assert.equal(scriptFields(rows[0]).speaker,'unknown');
 assert.equal(rows[0].speakerId,'npc:0');
 assert.equal(scriptFields(rows[0]).voice,'unknown');
 assert.deepEqual(rows[0].voiceTracks,[{at:0,voice:'one'},{at:2,voice:'two'}]);
 assert.equal(rows[1].kind,'unknown');
 assert.ok(isBody(rows[1]));
 assert.equal(scriptFields(rows[1]).speakerId,'unknown');
});
