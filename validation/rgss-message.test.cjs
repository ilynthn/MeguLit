// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib');
const test=require('node:test'),assert=require('node:assert/strict');
const eng=require('../services/original-engines/rgss.cjs');
const {marshalInteger}=require('../core/rgss-scripts.cjs');
const F=require('./helpers/engine-fixtures-rgss.cjs');
const stub=[
 '$imported["YEA-MessageSystem"] = true','class Window_Message < Window_Base',
 ' def namebox_escape_characters(value)',' end',' def message_escape_characters(value)',' end','end',
 'raise "the reader must not run this script"',
].join('\n');
function scriptTable(source=stub,afterMain=false){
 const str=bytes=>Buffer.concat([Buffer.from('"'),marshalInteger(bytes.length),bytes]);
 const row=(id,name,ruby)=>Buffer.concat([Buffer.from('[\x08i'),marshalInteger(id),str(Buffer.from(name)),str(zlib.deflateSync(ruby))]);
 const rows=[row(1,'Message',source),row(2,'Main','')];
 return Buffer.concat([Buffer.from([4,8,91,7]),...(afterMain?rows.reverse():rows)]);
}
function map(lines){
 const commands=lines.flatMap(s=>[F.cmd(101,['',0,0,2]),F.cmd(401,[s])]);
 return F.marshal(F.map([[commands]]));
}
function fixture(t,lines,packed){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rgss-fields-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const data=path.join(dir,'Data'),scripts=path.join(data,'Scripts.rvdata2');
 fs.mkdirSync(data);
 const assets={'Data/Map001.rvdata2':map(lines),'Data/Scripts.rvdata2':scriptTable(),
  'Data/Actors.rvdata2':F.marshal([null,new F.RObj('RPG::Actor',{name:'春'})])};
 if(packed)fs.writeFileSync(path.join(dir,'Game.rgss3a'),F.rgssadV3(assets));
 else for(const [name,bytes] of Object.entries(assets))fs.writeFileSync(path.join(dir,name),bytes);
 return {dir,scripts,read:()=>eng.semanticScenes?.(dir)?.[0],index:()=>eng.parse(eng.engine.scenes(dir)[0].read())};
}
test('VX Ace manifest before Main enables YEA name boxes, frame waits, inline font style and actor faces',t=>{
 const g=fixture(t,['\\nc<\\N[1]>\\af[2]\\fb星\\fz[42]空\\fb\\fn[Serif]と\\fr月\\w[15]。','\\n5<？？？>冬。']);
 const before=g.index(),r=g.read()?.records;
 assert.deepEqual(r?.map(m=>m.text),['星空と月。','？？？','冬。']);
 assert.deepEqual([r[0].speakerRef,r[0].speakerDefault,r[0].speaker],['N[1]','春',undefined]);
 assert.deepEqual([r[0].speakerId,r[0].window.nameAlign,r[0].face],['1','center',{actorId:2}]);
 assert.deepEqual(r[0].controls,[{type:'pause',at:4,value:'15',unit:'frames'}]);
 assert.deepEqual(r[0].effects.map(e=>[e.type,e.start,e.end,e.value]),[['bold',0,2,'true'],['size',1,3,'42'],['font',2,3,'Serif']]);
 assert.equal(r[2].window.nameAlign,'right');
 assert.ok(eng.semanticSources(g.dir).includes(g.scripts));
 assert.ok(!eng.engine.sources(g.dir).includes(g.scripts));
 assert.deepEqual(g.index(),before);
});

test('RGSS3A plugin semantics use the same event stream as loose data, with loose Scripts taking precedence',t=>{
 const g=fixture(t,['\\nr<秋>\\fs雪\\fsは\\fi白\\fiい。','\\n<\\V[3]>名前。'],true);
 const before=g.index(),rows=g.read()?.records;
 assert.deepEqual(rows?.map(r=>r.text),['秋','雪は白い。','名前。']);
 assert.equal(rows[1].window.nameAlign,'right');
 assert.deepEqual(rows[1].effects.map(e=>[e.type,e.start,e.end]),[['shadow',0,1],['italic',2,3]]);
 assert.equal(rows[2].speakerRef,'V[3]');
 fs.writeFileSync(g.scripts,scriptTable('# removed'));
 assert.equal(g.read().records[0].speaker,undefined);
 assert.deepEqual(g.index(),before);
});

test('RGSS ignores script comments, disabled imports, scripts after Main and malformed tables, while preserving ordinary messages',t=>{
 const g=fixture(t,['\\n<夏>次。']);
 assert.equal(g.read()?.records[1]?.speaker,'夏');
 for(const bytes of [scriptTable('=begin\n'+stub+'\n=end'),scriptTable(stub.replace('true','false')),
  scriptTable(stub,true),scriptTable('__END__\n'+stub),scriptTable().subarray(0,20)]){
  fs.writeFileSync(g.scripts,bytes);
  const r=g.read().records[0];
  assert.equal(r.speaker,undefined);assert.equal(r.text,'次。');
 }
});

test('YEA AF zero and negative values select party positions without claiming a fixed actor or speaker',t=>{
 const g=fixture(t,['\\af[0]先頭。','\\af[-2]三人目。']);
 const rows=g.read()?.records;
 assert.deepEqual(rows?.map(r=>r.face),[{partyIndex:0},{partyIndex:2}]);
 assert.ok(rows.every(r=>!r.speaker&&!r.speakerId));
});
