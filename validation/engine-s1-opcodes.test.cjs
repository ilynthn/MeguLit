// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {kaguya4,kaguyaEarly}=require('./helpers/engine-fixtures-d.cjs');
const {u32}=require('./helpers/engine-fixtures-c.cjs');
const reader=id=>require('../services/original-engines/'+id+'.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'s1-commands-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [file,bytes] of Object.entries(files)){
  const f=path.join(dir,file);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes);
 }
 return dir;
}
const fields=row=>require('../core/script-line-sync.cjs').scriptFields(row);
const texts=m=>m?.records.map(r=>r.text);

// Like engine-fixtures-a's nnnSpt, with independently addressed VOICE,
// STORYNAME and SELECT data. First table holds messages, second strings.
function spt(commands,messages,strings){
 const code=commands.flatMap(op=>[op.length+1,...op]);
 const head=new Array(24).fill(0);
 head[0]=head.length;head[1]=0x66660001;head[2]=0x55550001;
 head[4]=messages.length;head[5]=head.length+code.length;
 head[6]=strings.length;head[7]=head[5]+messages.length;
 const data=[];let at=head[7]+strings.length;
 const table=[...messages,...strings].map(s=>{
  const start=at,raw=sjis(s),bytes=Buffer.alloc(Math.ceil((raw.length+1)/4)*4);
  raw.copy(bytes);data.push(bytes);at+=bytes.length/4;
  return start;
 });
 return Buffer.concat([...head.map(u32),...code.map(u32),...table.map(u32),...data]).map(b=>b^255);
}
const cmd=0x66660006,fn=0x66660007;
const print=n=>[cmd,0x22220001,n,0,0],voice=(n,ch=0)=>[fn,0x33330008,2,n,ch];
test('System-NNN callback order separates title, VOICE channels, PRINT name and window, SELECT prompt and options',t=>{
 const nnn=reader('systemnnn');
 const data=spt([[fn,0x33330051,1,0],[fn,0x33330054,1,3],voice(1),print(1),
  [cmd,0x22220006,2,3,4,5,0,0,0,1],voice(1),voice(2,1),print(0),
  voice(1),voice(-1),print(1),[fn,0x22220001,1,0,0]],
  ['名前に見える\r\n朝になる。','？？？\r\n「誰？」'],
  ['第九章','voice/v001.ogg','v002','!行き先を選択','左へ','右へ']);
 const dir=game(t,{'spt/main.spt':data,'spt/namecol.xtx':sjis('？？？,255,0,120\r\n')});
 const [m]=nnn.semanticScenes?.(dir)||[];
 assert.deepEqual(texts(m),['第九章','？？？','「誰？」','行き先を選択','左へ','右へ','名前に見える\n朝になる。','？？？','「誰？」']);
 assert.deepEqual(m.records.map(r=>r.kind),['title','speaker-name','dialogue','ui','choice','choice','unknown','speaker-name','dialogue']);
 assert.equal(fields(m.records[2]).hiddenName,true);
 assert.equal(m.records[2].window.id,3);
 assert.equal(m.records[2].voice,'voice/v001');
 assert.equal(m.records[3].role,'prompt');
 assert.equal(m.choices[0].after,2);
 assert.deepEqual(m.choices[0].options.map(o=>o.text),['左へ','右へ']);
 assert.equal(fields(m.records[4]).target,'unknown');
 assert.equal(fields(m.records[6]).voice,'unknown');
 assert.deepEqual(m.records[6].voiceTracks,[{voice:'voice/v001',channel:0},{voice:'v002',channel:1}]);
 assert.equal(fields(m.records[8]).voice,'unknown');
 assert.ok(nnn.semanticSources(dir).includes(path.join(dir,'spt/namecol.xtx')));
 assert.equal(nnn.semanticScript(data,'main').records[1].kind,'unknown');
 assert.ok(nnn.parse(data).lines.includes('!行き先を選択'));
});

const ctl=0x66660002,arm=n=>[ctl,0x55560008,0x90000000+n],open=skip=>[ctl,0xa000007b,skip];
const close=[ctl,0xa000007d],select=[cmd,0x22220006,2,0,1,0];
test('System-NNN matches one-based SELECT labels to CASE bodies, skipping a braced arm without following inner CASEs',()=>{
 const ops=[[cmd,0x22220006,2,2,0,1,1234,2,500,1],open(41),arm(2),open(20),print(0),arm(1),print(1),
  close,arm(1),print(2),close];
 const at=i=>4*(24+ops.slice(0,i).reduce((pos,op)=>pos+op.length+1,0));
 const data=spt(ops,['朝。','昼。','夕方。'],['左へ','右へ','!どちら？']);
 const m=reader('systemnnn').semanticScript?.(data,'route');
 assert.deepEqual(texts(m),['どちら？','左へ','右へ','朝。','昼。','夕方。']);
 const choices=m.records.filter(r=>r.kind==='choice').map(fields);
 assert.deepEqual(choices.map(r=>[r.selection,r.targetKind,r.target]),[[1,'byte',at(9)],[2,'byte',at(3)]]);
 assert.deepEqual(m.choices[0].options.map(o=>[o.selection,o.targetKind,o.target]),[[1,'byte',at(9)],[2,'byte',at(3)]]);
});

test('System-NNN never uses SELECT timer fields, invalid skips, other namespaces or data past the last instruction as targets',()=>{
 const read=(ops,strings=['左へ','右へ'])=>reader('systemnnn').semanticScript?.(spt(ops,['朝。'],strings),'route');
 const choices=ops=>read(ops)?.records.filter(r=>r.kind==='choice').map(r=>fields(r).target);
 assert.deepEqual(choices([select,[cmd,0x55560008,1],print(0)]),['unknown','unknown']);
 assert.deepEqual(choices([select,arm(1)]),['unknown','unknown']);
 assert.deepEqual(choices([select,arm(1),open(0),print(0),arm(2),print(0)]),[4*(24+7+4),'unknown']);
 assert.deepEqual(choices([select,arm(1),open(5),print(0),arm(2),print(0)]),[4*(24+7+4),'unknown']);
 const m=read([select,arm(1),print(0),arm(2),print(0)],['','左へ']);
 assert.equal(m.records[0].text,'左へ');
 assert.equal(m.records[0].selection,2);
 assert.equal(m.records[0].target,4*(24+7+4+6+4));
});

test('System-NNN preserves literal voice channels, replaces and stops individual tracks and clears stale state at boundaries',()=>{
 const ops=[voice(0,1),voice(1,2),voice(2,1),print(0),
  voice(2,2),voice(1,1),voice(-1,1),[fn,0x33330054,1,0],print(0),
  voice(1),[fn,0x33330008,4,2,1,100,1],print(0),
  voice(2),[fn,0x33330008,2,0,0,1],print(0),
  voice(0),[fn,0x333300ff,1,0],print(0),
  voice(1),[cmd,0x22220006,1,3,0],print(0),
  voice(0),[cmd,0x22220006,8,3,0],print(0),
  voice(1),[fn,0x33330008,3,1,0],print(0),
  voice(0),voice(1,-1),print(0),
  [fn,0x33330008,1,0],print(0),print(0)];
 const data=spt(ops,['朝。'],['a.ogg','b.ogg','c.ogg','選ぶ']);
 const m=reader('systemnnn').semanticScript?.(data,'voice');
 const lines=m?.records.filter(r=>r.kind!=='choice').map(fields);
 assert.deepEqual(lines?.map(r=>r.voice),['unknown','c','b','unknown','unknown','unknown','unknown','unknown','unknown','a','unknown']);
 assert.deepEqual(lines[0].voiceTracks,[{voice:'b',channel:2},{voice:'c',channel:1}]);
 assert.deepEqual(lines[1].voiceTracks,[{voice:'c',channel:2}]);
 assert.equal(lines[1].window.id,0);
 assert.deepEqual(lines[2].voiceTracks,[{voice:'b',channel:0}]);
 assert.ok(lines.slice(3).every(r=>r.voiceTracks==='unknown'));
 assert.equal(lines[4].window,'unknown');
 assert.equal(fields(m.records.find(r=>r.kind==='choice')).voice,'unknown');
 assert.ok(lines.every(r=>r.voiceOwner==='unknown'));
});

test('System-NNN ruby length digits, emphasis, inline colors and unresolved protagonist fields keep exact ranges',()=>{
 const data=spt([print(0),print(1)],['白#赤白花#［２しらはな］#強・・］#青空#［1そら］#改#姓の#名。','花#［２はな］。'],[]);
 const m=reader('systemnnn').semanticScript?.(data,'intro');
 assert.deepEqual(texts(m),['白白花空\nの。','花。']);
 const row=fields(m.records[0]);
 assert.deepEqual(row.readings,[{start:1,end:3,reading:'しらはな'},{start:3,end:4,reading:'そら'}]);
 assert.deepEqual(row.ruby,[['白花','しらはな'],['空','そら']]);
 assert.deepEqual(row.colors,[{start:1,end:3,color:'#ff0000'},{start:3,end:4,color:'#0000ff'}]);
 assert.deepEqual(row.effects,[{start:1,end:3,type:'emphasis',value:'・・'}]);
 assert.deepEqual(row.refs,[{start:5,end:5,ref:'#姓'},{start:6,end:6,ref:'#名'}]);
 assert.deepEqual(row.controls,[{at:4,type:'break'}]);
 assert.equal(fields(m.records[1]).readings,'unknown');
});

test('KaGuYa ver4 takes UTF-16 voice references from the indexed block, keeping multiple clips and no unplaced choices',()=>{
 const k=reader('kaguya');
 const data=kaguya4([{name:'春',msgs:['雨。','雲。']}],['未配置'],{key:0x45});
 const m=k.semanticScript?.(data,'intro');
 assert.equal(m?.records?.[1]?.voice,'v001');
 assert.equal(m.records[3].voice,'v001');
 assert.deepEqual(m.choices,[]);
 assert.deepEqual(k.parse(data).lines,['春','雨。','春','雲。','未配置']);
 const block=(s,voiceBytes)=>{
  const b=sjis(s),body=Buffer.concat([u32(b.length),b,voiceBytes]);
  return Buffer.concat([u32(body.length),body]);
 };
 const header=Buffer.concat([Buffer.from('[SCR-MESSAGE]ver4.0'),Buffer.alloc(2),u32(0),u32(0),u32(2)]);
 const script=Buffer.concat([header,block('雲。',Buffer.concat([Buffer.from([2]),Buffer.from('a.ogg\0b.ogg\0','utf16le')])),
  block('雨。',Buffer.from([1,65,0,66])),u32(1),u32(-1),Buffer.from([3]),u32(1),u32(0),u32(1)]);
 const paired=k.semanticScript(script,'scene');
 assert.deepEqual(texts(paired),['雨。','雲。','雨。']);
 assert.deepEqual(paired.records[1].voiceTracks,[{voice:'a'},{voice:'b'}]);
 assert.ok(paired.records.every(r=>fields(r).voice==='unknown'));
});

test('KaGuYa early choice blocks stay between their surrounding message blocks',()=>{
 const data=kaguyaEarly([{name:'春',texts:['どこへ？']},{choice:'海へ'},{choice:'山へ'},{name:'夏',texts:['あそこへ。']}]);
 const m=reader('kaguya').semanticScript?.(data,'intro');
 assert.deepEqual(texts(m),['春','どこへ？','海へ','山へ','夏','あそこへ。']);
 assert.equal(m.choices[0].after,1);
 assert.deepEqual(m.choices[0].options.map(o=>o.text),['海へ','山へ']);
 assert.equal(fields(m.records[2]).target,'unknown');
});

test('ExHIBIT title 0C and screen overlay 71 stay outside dialogue and 15 preserves reading positions per option',()=>{
 const {rld,rldSay,rldChoice}=require('./helpers/engine-fixtures-e.cjs');
 const ex=reader('exhibit');
 const cmd=(op,s)=>({op,ints:[],strs:[s]});
 const data=rld([cmd(0x0c,'001 庭の章 [1]'),cmd(0x30,'1,0,1,内部名,,,,,,,,,,'),
  rldSay('？？？','庭に行く？'),cmd(0x71,'一瞬の光。'),cmd(0x71,'event041.png'),
  rldChoice(['庭の《庭:にわ》へ','戻る']),rldSay('*','朝になる。')]);
 const m=ex.semanticScript?.(data,'intro');
 assert.deepEqual(texts(m),['001 庭の章 [1]','？？？','庭に行く？','一瞬の光。','庭の庭へ','戻る','朝になる。']);
 assert.deepEqual(m.records.map(r=>r.kind),['title','speaker-name','dialogue','ui','choice','choice','narration']);
 assert.deepEqual(m.records[4].readings,[{start:2,end:3,reading:'にわ'}]);
 assert.equal(m.choices[0].after,2);
 assert.equal(fields(m.records[2]).speakerId,'unknown');
 assert.deepEqual(ex.parse(data).lines,['？？？','庭に行く？','庭の庭へ','戻る','朝になる。']);
});
