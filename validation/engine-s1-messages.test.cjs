// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const E=require('./helpers/engine-fixtures-e.cjs');
const F=require('./helpers/engine-fixtures-f4a.cjs');
const G=require('./helpers/engine-fixtures-f4b.cjs');
const {u16,u32}=F;
const reader=id=>require('../services/original-engines/'+id+'.cjs');
const fields=row=>require('../core/script-line-sync.cjs').scriptFields(row);
function game(t,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'s1-msg-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [file,bytes] of Object.entries(files)){
  const f=path.join(dir,file);fs.mkdirSync(path.dirname(f),{recursive:true});
  fs.writeFileSync(f,bytes);
 }
 return dir;
}
function scene(id,dir){
 const scenes=reader(id).semanticScenes?.(dir)||[];
 assert.ok(scenes.length,id+' missing displayed lines');
 const scripts=require('../services/script-model.cjs');
 assert.equal(scripts.backend(path.join(dir,'Story.exe'),id),id);
 return scenes[0];
}
const words=m=>m.records.map(r=>r.text);
const choices=m=>m.choices.map(g=>[g.after,g.options.map(o=>o.text)]);

test('EAGLS statements accept bare and numbered literals, never command arguments or cross-label names',t=>{
 const lines=['$start','#？？？','&1"「誰？」"','Set(1,"台詞ではない。")','#夏','$again','"雨の庭。"','#春=1','"「待って」"'];
 for(const encrypt of [true,false]){
  const data=E.eaglsDat(lines,{encrypt});
  const {pak,idx}=E.scpack({'s01.dat':data});
  const dir=game(t,{'Script/SCPACK.PAK':pak,'Script/SCPACK.IDX':idx});
  const m=scene('eagls',dir);
  assert.deepEqual(words(m),['？？？','「誰？」','雨の庭。','春','「待って」']);
  assert.equal(fields(m.records[1]).hiddenName,true);
  assert.equal(fields(m.records[1]).voice,'unknown');
  assert.equal(m.records[2].kind,'narration');
  assert.equal(m.records[4].speaker,'春');
  assert.deepEqual(reader('eagls').semanticSources(dir).map(f=>path.extname(f)).sort(),['.IDX','.PAK']);
  assert.ok(reader('eagls').parse(data).lines.includes('台詞ではない。'));
 }
});

test('Circus adv32 MES uses the selected version name opcode, encrypted and plain text and repeated ruby ranges',t=>{
 for(const newer of [false,true]){
  const data=G.mes([{cmd:'se01',name:'？？？',say:'庭｛庭／にわ｝\\n｛庭／てい｝。'},{plain:'朝になる。'}],{newer});
  const dir=game(t,{'AdvData/story.pck':G.pck({'intro.mes':data})});
  const m=scene('circus',dir);
  assert.deepEqual(words(m),['？？？','庭庭\n庭。','朝になる。']);
  assert.deepEqual(m.records.map(r=>r.kind),['speaker-name','dialogue','narration']);
  const row=fields(m.records[1]);
  assert.equal(row.hiddenName,true);
  assert.deepEqual(row.readings,[{start:1,end:2,reading:'にわ'},{start:3,end:4,reading:'てい'}]);
  assert.deepEqual(row.controls,[{at:2,type:'break'}]);
  assert.deepEqual(reader('circus').parse(data).lines,words(m));
  const cut=data.subarray(0,data.lastIndexOf(G.sjis('朝になる。'))+4);
  assert.deepEqual(words(scene('circus',game(t,{'cut.mes':cut}))),words(m).slice(0,2));
 }
});

test('STCM2L binds D4 to consecutive D2 lines, E7 choices, 1C1 page and 79D0 parameter 3 place labels',t=>{
 const data=F.stcm2([{op:0x50,strs:['背景素材']},{op:0xd4,strs:['？？？']},{op:0xd2,strs:['白い','無関係']},
  {op:0xd2,strs:['花だ。']},{op:0xd3},{op:0xe7,strs:['見る']},{op:0xe7,strs:['帰る']},
  {op:0x79d0,strs:['一','二','三','庭園']},{op:0x1c1},{op:0xd3},{op:0xd2,strs:['夜になる。']}]);
 const m=scene('stcm2',game(t,{'scene.dat':data}));
 assert.deepEqual(words(m),['？？？','白い\n花だ。','見る','帰る','庭園','夜になる。']);
 assert.deepEqual(choices(m),[[1,['見る','帰る']]]);
 assert.equal(fields(m.records[1]).hiddenName,true);
 assert.equal(fields(m.records[2]).target,'unknown');
 assert.equal(m.records[4].kind,'ui');
 assert.equal(m.records[4].role,'place');
 assert.equal(m.records[5].kind,'narration');
 assert.deepEqual(m.records[5].controls,[{type:'page',at:0}]);
 assert.ok(reader('stcm2').parse(data).lines.includes('背景素材'));
 for(const localCall of [true,false]){
  const bad=F.stcm2([{op:0xd2,strs:['台詞ではない。']}]);
  if(localCall)bad.writeUInt32LE(1,0x50);else bad.writeUInt32LE(0x51,0x50+16);
  assert.deepEqual(reader('stcm2').semanticScenes(game(t,{'bad.dat':bad})),[]);
 }
});

test('PJADV groups 010108 choices around 030003 prompts and takes each speaker from its own 800003',t=>{
 const {scenario,textdata}=F.pjadvPair([{name:'？？？',say:'どこへ？'},{prompt:'一つ選んでください'},
  {choice:'水辺'},{choice:'庭先'},{say:'風が吹く。'},{choice:'戻る'}]);
 const dir=game(t,{'archive.dat':F.gamedat({'scenario.dat':scenario,'textdata.bin':textdata})});
 const m=scene('pjadv',dir);
 assert.deepEqual(words(m),['？？？','どこへ？','一つ選んでください','水辺','庭先','風が吹く。','戻る']);
 assert.equal(fields(m.records[1]).hiddenName,true);
 assert.equal(m.records[2].kind,'ui');
 assert.equal(m.records[2].role,'prompt');
 assert.deepEqual(choices(m),[[1,['水辺','庭先']],[5,['戻る']]]);
 assert.equal(m.records[5].kind,'narration');
 assert.deepEqual(reader('pjadv').parse(reader('pjadv').pack(scenario,textdata)).lines,words(m));
 const bad=Buffer.from(scenario);
 bad.writeUInt32LE(17,0x20+12);
 const loose=game(t,{'scenario.dat':bad,'textdata.bin':textdata});
 assert.deepEqual(words(scene('pjadv',loose)),words(m).slice(2));
});

// The same SYS4 structures as eushully-age.test.cjs. Deliberately reorder
// the string pool and include a string no Print instruction references.
function age(unknown){
 const pool=[],offsets=new Map();
 let length=0;
 for(const s of ['未使用の素材','にわ','庭','？？？','白い','花だ。','雨の庭。']){
  const data=F.sjis(s),line=Buffer.alloc(Math.ceil((data.length+1)/4)*4);
  data.copy(line);offsets.set(s,length/4);length+=line.length;
  pool.push(line.map(x=>x^255));
 }
 const ops=[[0x6e,2,'？？？'],[0x6e,0,'白い'],[0x6f,0],[0x196,0,'庭','にわ'],[0x6e,0,'花だ。'],[2],
  ...(unknown?[[0xffee]]:[]),[0x6e,0,'雨の庭。'],[2]];
 const words=ops.reduce((n,op)=>n+1+2*(op.length-1),0),head=Buffer.alloc(0x3c);
 head.write('SYS4');head.writeUInt32LE(0x1c,0x20);head.writeUInt32LE(words,0x28);
 const code=ops.flatMap(([op,...params])=>[u32(op),...params.flatMap(x=>typeof x==='number'?[u32(0),u32(x)]:[u32(2),u32(words+offsets.get(x))])]);
 return Buffer.concat([head,...code,...pool]);
}
test('AGE Print(2) / Print(0), PrintNewline, PrintFurigana, no fallback to unused pool strings',t=>{
 for(const unknown of [false,true]){
  const script=age(unknown),dir=game(t,{'script/A001.bin':script,'Sys4Ini.bin':Buffer.alloc(0)});
  const m=scene('eushully',dir);
  assert.deepEqual(words(m),['？？？','白い\n庭花だ。',...(unknown?[]:['雨の庭。'])]);
  const row=fields(m.records[1]);
  assert.equal(row.hiddenName,true);
  assert.deepEqual(row.ruby,[['庭','にわ']]);
  assert.deepEqual(row.readings,[{start:3,end:4,reading:'にわ'}]);
  assert.deepEqual(row.controls,[{type:'break',at:2}]);
  assert.ok(reader('eushully').semanticSources(dir).includes(path.join(dir,'Sys4Ini.bin')));
  if(!unknown)assert.deepEqual(reader('eushully').parse(script).lines,['？？？','白い庭花だ。','雨の庭。']);
 }
});

// The older F4a fixtures use arbitrary command numbers for the shape-only
// index. Set the SP and LB_EN opcodes from their respective OPCODE.txt.
function lucaOp(op,record){const b=Buffer.from(record);b[2]=op;return b;}
const command=(op,raw=Buffer.alloc(0))=>Buffer.concat([u16(4+raw.length),Buffer.from([op,0]),raw,Buffer.alloc(raw.length&1)]);
test('Luca SP MESSAGE 22 carries a voice id, WAIT/CLEAR control flow, SELECT 25 separates options with $d',t=>{
 const message=F.lucaScriptSP([{voice:734,say:'霧の庭。'}]);
 const choice=F.lucaScriptSP([{choice:'水辺$d庭先'}]);
 const data=Buffer.concat([message,lucaOp(0x22,message),command(0x24),command(0x23),lucaOp(0x25,choice)]);
 const dir=game(t,{'files/SCRIPT.PAK':F.lucaPak({'A00':data})});
 const m=scene('luca',dir);
 assert.deepEqual(words(m),['霧の庭。','水辺','庭先']);
 assert.equal(m.records[0].voice,'734');
 assert.equal(fields(m.records[0]).speaker,'unknown');
 assert.deepEqual(m.records[0].controls,[{type:'wait',at:4},{type:'clear',at:4}]);
 assert.deepEqual(choices(m),[[0,['水辺','庭先']]]);
 assert.deepEqual(reader('luca').parse(data).lines,['霧の庭。','霧の庭。','水辺庭先']);
 const bad=lucaOp(0x22,message);
 bad.writeUInt16LE(999,8);
 assert.deepEqual(reader('luca').semanticScenes(game(t,{'files/script/A00':bad})),[]);
});
test('Luca LB_EN MESSAGE 1F and SELECT 21 keep Japanese and English attached to the same event',t=>{
 const data=F.lucaScriptEN([{say:'霧の庭。',en:'Foggy garden.'}]);
 const msg=lucaOp(0x1f,data);
 msg.writeUInt16LE(345,4);
 const menu=command(0x21,Buffer.concat([u16(8),Buffer.alloc(6),Buffer.from('行く$d残る\0Go$dStay\0'),Buffer.alloc(6)]));
 const dir=game(t,{'files/script/B02':Buffer.concat([data,msg,menu])});
 const m=scene('luca',dir);
 assert.deepEqual(words(m),['霧の庭。','行く','残る']);
 assert.deepEqual(m.records.map(r=>r.langs.en),['Foggy garden.','Go','Stay']);
 assert.equal(m.records[0].voice,'345');
 assert.equal(fields(m.records[1]).target,'unknown');
 assert.deepEqual(choices(m),[[0,['行く','残る']]]);
});
