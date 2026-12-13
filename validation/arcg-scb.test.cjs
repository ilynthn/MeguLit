// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const test=require('node:test');
const kit=require('../services/original-engines/kit.cjs');
const {engine}=require('../services/original-engines/arcg.cjs');
const registry=require('../services/original-engines/registry.cjs');
const {probeGame}=require('../services/adapter-probe-core.cjs');
const original=require('../services/original-text.cjs');

function frame(opcode,payload=Buffer.alloc(0)){
 return Buffer.concat([Buffer.from([payload.length+2,opcode]),payload]);
}
const start=()=>frame(0x07,Buffer.alloc(4));
const text=value=>frame(0x09,Buffer.concat([kit.encodeSjis(value),Buffer.from([0])]));
const end=()=>frame(0x40,Buffer.from([0]));
const page=(...parts)=>Buffer.concat([start(),...parts.map(text),frame(0x0a)]);
const scene=(...frames)=>Buffer.concat([...frames,end(),Buffer.alloc(7,0xff)]);

function scb(members){
 const header=Buffer.alloc(32),directory=Buffer.alloc(16);
 let offset=header.length;
 const index=members.map(([name,body])=>{
  const label=Buffer.from(name,'ascii'),entry=Buffer.alloc(2+label.length+8);
  entry[0]=2+label.length;
  label.copy(entry,1);
  entry.writeUInt32LE(offset,entry[0]);
  entry.writeUInt32LE(body.length,entry[0]+4);
  offset+=body.length;
  return entry;
 });
 directory[0]=4;
 directory.writeUInt32LE(offset+directory.length,4);
 directory.writeUInt32LE(members.length,8);
 const table=Buffer.concat([directory,...index,Buffer.alloc(4)]);
 header.write('ARCG');
 header.writeUInt32LE(0x10000,4);
 header.writeUInt32LE(offset,8);
 header.writeUInt32LE(table.length,12);
 header.writeUInt16LE(1,16);
 header.writeUInt32LE(members.length,18);
 return Buffer.concat([header,...members.map(([,body])=>body),table]);
}

function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'arcg-')),dir=path.join(root,'game');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(dir);
 const executable=path.join(dir,'game.exe');
 fs.writeFileSync(executable,'MZ');
 return {root,dir,executable};
}

test('flat ARCG scripts deliver complete dialogue pages through both entry points',t=>{
 const {root,dir,executable}=setup(t);
 const speaker=Buffer.concat([kit.encodeSjis('先生'),Buffer.from([0])]);
 const intro=scene(start(),frame(0x25,speaker),text('今日は'),
  text('いい天気ですね。'),frame(0x0a),page('公園に行きましょう。'));
 const table=Buffer.concat([page('設定用の文字です。'),frame(0x41)]);
 fs.writeFileSync(path.join(dir,'game.scb'),scb([['RegTbl',table],['intro',intro]]));
 fs.writeFileSync(path.join(dir,'media.arc'),scb([['media',scene(page('画像の文字です。'))]]));
 assert.deepEqual(registry.readersFor(dir),['arcg']);
 const probe=probeGame({dir,executable});
 assert.equal(probe.step,'ok');
 assert.equal(probe.detected,'arcg');
 assert.equal(probe.engines.find(item=>item.id==='arcg').scenes,1);
 assert.equal(probe.japaneseLines,2);

 const state=original.scanRunning(root,'1',executable);
 assert.equal(state.status,'native-japanese');
 assert.equal(state.runtime.engine,'arcg');
 assert.deepEqual(JSON.parse(fs.readFileSync(state.runtime.index,'utf8')).lines,
  ['今日はいい天気ですね。','公園に行きましょう。']);
});

test('ARCG rejects out-of-range indexes and incomplete or malformed pages',t=>{
 const {dir}=setup(t);
 const pathToScript=path.join(dir,'game.scb');
 const complete=page('読める文章です。');
 const orphan=frame(0x09,Buffer.concat([kit.encodeSjis('孤立した文字です。'),Buffer.from([0])]));
 const invalid=frame(0x09,Buffer.from([0x82,0]));
 const result=engine.parse(scene(orphan,frame(0x0a),start(),invalid,frame(0x0a),complete,start(),text('未完の文章です。')));
 assert.deepEqual(result.lines,['読める文章です。']);
 assert.deepEqual(engine.parse(complete).lines,[]);
 assert.deepEqual(engine.parse(Buffer.concat([complete,Buffer.from([255,0x40,0])])).lines,[]);

 const bytes=scb([['intro',scene(complete)]]);
 const index=bytes.readUInt32LE(8),first=index+16;
 const truncated=Buffer.from(bytes);
 truncated.writeUInt32LE(bytes.length,12);
 fs.writeFileSync(pathToScript,truncated);
 assert.deepEqual(engine.scenes(dir),[]);
 const outOfRange=Buffer.from(bytes);
 outOfRange.writeUInt32LE(index,first+outOfRange[first]);
 fs.writeFileSync(pathToScript,outOfRange);
 assert.deepEqual(engine.scenes(dir),[]);
});


test('ARCG checks exact magic and finds the valid SCB after unrelated files',t=>{
 const {root,dir,executable}=setup(t);
 const bytes=scb([['story',scene(page('見つけた台詞です。'))]]);
 const impostor=Buffer.from(bytes);
 Buffer.from([0xc1,0xd2,0xc3,0xc7]).copy(impostor);
 for(let i=0;i<64;i++)fs.writeFileSync(path.join(dir,'other-'+i+'.scb'),impostor);
 assert.deepEqual(registry.readersFor(dir),[]);
 assert.equal(probeGame({dir,executable}).detected,null);
 assert.equal(original.scanRunning(root,'1',executable).status,'unsupported');

 fs.writeFileSync(path.join(dir,'story.scb'),bytes);
 assert.deepEqual(registry.readersFor(dir),['arcg']);
 assert.equal(probeGame({dir,executable}).detected,'arcg');
 assert.equal(original.scanRunning(root,'1',executable).runtime.engine,'arcg');
});

test('a script from the registered engine takes priority over an ARCG side archive',t=>{
 const {root,dir,executable}=setup(t);
 const {scnpac}=require('./helpers/engine-fixtures-e.cjs');
 const seraphText=kit.encodeSjis('セラフの台詞です。\r\nこちらの台詞です。\r\n');
 fs.writeFileSync(path.join(dir,'ScnPac.dat'),scnpac([Buffer.concat([Buffer.alloc(4),seraphText])]));
 const bonus=scb([['bonus',scene(page('おまけの一行目。'),page('おまけの二行目。'),page('おまけの三行目。'))]]);
 const broken=Buffer.from(bonus),index=bonus.readUInt32LE(8);
 broken.writeUInt32LE(2,index+8);
 for(const [game,archive] of [['1',broken],['2',bonus]]){
  fs.writeFileSync(path.join(dir,'bonus.scb'),archive);
  assert.deepEqual(registry.readersFor(dir),['seraph']);
  const probe=probeGame({dir,executable});
  assert.equal(probe.detected,'seraph');
  assert.equal(probe.japaneseLines,2);
  const state=original.scanRunning(root,game,executable);
  assert.equal(state.runtime.engine,'seraph');
  assert.equal(state.runtime.japaneseLines,2);
 }
});

test('ARCG accepts an archive at the size limit and rejects one byte over it',t=>{
 const {dir}=setup(t);
 const file=path.join(dir,'story.scb');
 fs.writeFileSync(file,scb([['story',scene(page('上限内の台詞です。'))]]));
 fs.truncateSync(file,64<<20);
 assert.deepEqual(registry.readersFor(dir),['arcg']);
 assert.deepEqual(engine.scenes(dir).map(s=>s.name),['story']);
 fs.truncateSync(file,(64<<20)+1);
 assert.deepEqual(registry.readersFor(dir),[]);
 assert.deepEqual(engine.scenes(dir),[]);
});

test('ARCG stops reading a scene when its budget expires in the padding',t=>{
 const body=Buffer.concat([page('途中までの台詞です。'),end(),Buffer.alloc(192<<10,0xff)]);
 assert.equal(engine.parse(body).lines.length,1);
 let checks=0;
 t.mock.method(Date,'now',()=>++checks<=2?0:2);
 assert.deepEqual(engine.parse(body,{deadline:1}).lines,[]);
});

test('the voice catalog reads a named Ogg clip from the VPK companion',t=>{
 const {dir}=setup(t),data=Buffer.concat([Buffer.from('OggS'),Buffer.alloc(16)]);
 fs.writeFileSync(path.join(dir,'game.vpk'),scb([['000042',data]]));
 const cat=require('../services/game-voice.cjs').catalog(dir);
 assert.deepEqual(cat.get('000042')?.(),data);
 assert.equal(cat.get('000043'),null);
});

test('SCB binds one speaker and one VPK entry to a wrapped page and keeps choice-only scenes',t=>{
 const {dir}=setup(t);
 const field=s=>Buffer.concat([kit.encodeSjis(s),Buffer.from([0])]);
 const voice=Buffer.alloc(20);voice.write('test');voice.writeUInt32LE(4,12);voice.writeUInt32LE(32,16);
 const choice=(s,to)=>frame(0x24,Buffer.concat([Buffer.alloc(4),field(s),field(to),field('パネル')]));
 const intro=scene(frame(0x23,voice),frame(0x25,Buffer.concat([field('先生'),field('立ち絵')])),
  page('今日も','晴れだね。'),start(),frame(0x25,field('')),text('朝だった。'),frame(0x0a));
 const menu=scene(frame(0x24,Buffer.from('5b8400b40000004600','hex')),choice('行く','@next'),
  frame(0x2e,Buffer.from([4])),choice('待つ','@wait'));
 fs.writeFileSync(path.join(dir,'game.scb'),scb([['intro',intro],['menu',menu]]));
 fs.writeFileSync(path.join(dir,'game.vpk'),scb([['000042',Buffer.from('OggS')]]));
 const plain=engine.scenes(dir);
 assert.equal(plain.length,1);
 assert.deepEqual(plain[0].parse(),{lines:['今日も晴れだね。','朝だった。'],anchors:[]});
 assert.deepEqual(engine.sources(dir).map(f=>path.extname(f)),['.scb']);
 const [story,options]=engine.scenes(dir,{semantic:true});
 assert.deepEqual(story.parse().who,['先生','']);
 assert.deepEqual(story.parse().voices,['000042',null]);
 assert.deepEqual(options.parse().lines,[]);
 const [a,b]=require('../services/original-engines/arcg.cjs').semanticScenes(dir);
 assert.deepEqual(a.records.map(r=>r.text),['先生','今日も晴れだね。','朝だった。']);
 assert.deepEqual(b.choices[0].options,[{text:'行く',target:'@next',targetKind:'label'},{text:'待つ',target:'@wait',targetKind:'label'}]);
 assert.equal(b.choices[0].after,-1);
 voice.writeUInt32LE(9,12);
 assert.equal(engine.parse(scene(frame(0x23,voice),page('違う声です。'))).voices,undefined);
});

// Offline SCB flow. Arguments are encoded as in the SCB, not display
// positions: 01 R0 >= register word, immediate word; 04 ends the guard.
const string=value=>Buffer.concat([kit.encodeSjis(value),Buffer.from([0])]);
const route=label=>frame(0x21,string(label));
const flag=code=>frame(0x2e,Buffer.from([code]));
const testOp=(left,op,right,type='0')=>{
 const b=Buffer.alloc(9);b[0]=1;b.write('R'+type+op,1,'ascii');
 b.writeUInt16LE(left,5);b.writeUInt16LE(right,7);return frame(0x2e,b);
};
const button=(text,label)=>frame(0x24,Buffer.concat([Buffer.alloc(4),string(text),string(label),string('パネル')]));
const menuHeader=frame(0x24,Buffer.from('5b8400b40000004600','hex'));
const menu=(...entries)=>[flag(13),menuHeader,...entries,frame(0x3e,string('AutoSave')),flag(5)];
const detail=dir=>require('../services/original-engines/arcg.cjs').semanticScenes?.(dir,null,{fields:true})||[];

test('only the replayed Will ARCG version binds the guarded menu, with a reversible reading switch',async t=>{
 const {root,dir}=setup(t),exe=path.join(dir,'blackgold.exe');
 const {profileFor}=require('../core/profiles/index.cjs'),scripts=require('../services/script-model.cjs');
 const exeSha256='5b7c3a183df0c4c4c271c5f8687a3980342fdafe1de9233125701db48585a496';
 const input={engine:'Will ARCG',exe},profile=profileFor({...input,exeSha256});
 const intro=scene(page('朝だ。'),...menu(button('行く','@next'),testOp(17,'>=',14),button('待つ','@stay'),flag(4),button('戻る','@stay')));
 fs.writeFileSync(path.join(dir,'game.scb'),scb([['intro',intro],['stay',scene(page('夜だ。'))],['next',scene(page('昼だ。'))]]));
 const hooks={setScriptModel(model){this.model=model;}};
 for(const other of [profileFor(input),profileFor({...input,exeSha256:'1'.repeat(64)})]){
  await scripts.bind(hooks,root,exe,other);
  assert.equal(hooks.model,null);
 }
 assert.equal(profile.match,'exe');
 assert.equal(profile.source.scriptReading,true);
 await scripts.bind(hooks,root,exe,profile);
 const options=()=>hooks.model[0].choices[0].options;
 assert.equal(options()[1].conditional,true);
 const off=profileFor({...input,exeSha256,user:{source:{scriptReading:false}}});
 await scripts.bind(hooks,root,exe,off,false,true);
 assert.equal(options()[1].conditional,undefined);
});

test('SCB offline menus keep comparisons on the guarded button, never on a neighbour or the preceding page',t=>{
 const {root,dir,executable}=setup(t);
 const intro=page('朝だ。'),one=button('行く','@next'),two=button('待つ','@stay'),three=button('戻る','@stay');
 const order=[testOp(17,'>=',14),testOp(59,'=',1)];
 const data=scene(intro,...menu(one,...order,two,flag(4),three));
 const entries=[['intro',data],['stay',scene(page('夜だ。'))],['next',scene(page('昼だ。'))]];
 fs.writeFileSync(path.join(dir,'game.scb'),scb(entries));
 const scripts=require('../services/script-model.cjs');
 const model=detail(dir)[0],buttons=model?.choices[0]?.options;
 assert.equal(buttons?.[1]?.conditional,true);
 const at=intro.length+flag(13).length+menuHeader.length+one.length;
 const expected={at,tests:[
  {at,operator:'>=',left:{type:'R',word:17},right:{type:'0',word:14}},
  {at:at+11,operator:'=',left:{type:'R',word:59},right:{type:'0',word:1}},
 ],end:at+22+two.length};
 assert.deepEqual(buttons.map(o=>o.condition),[undefined,expected,undefined]);
 assert.deepEqual(model.records.map(r=>r.conditional),[undefined,undefined,true,undefined]);
 assert.deepEqual(model.records[2].condition,expected);
 assert.deepEqual(buttons.map(o=>o.target),['@next','@stay','@stay']);
 const {ScriptLineSync,scriptFields}=require('../core/script-line-sync.cjs');
 assert.deepEqual(scriptFields(model.records[2]).condition,expected);
 const reader=new ScriptLineSync([model]);
 reader.observe('朝だ。');
 assert.deepEqual(reader.choiceGroup(['行く','戻る']).options.map(o=>o.text),['行く','戻る']);
 assert.deepEqual(reader.choiceGroup(['行く','待つ','戻る']).options.map(o=>o.text),['行く','待つ','戻る']);
 assert.deepEqual(scripts.read(root,executable,'arcg')[0].choices,model.choices);
 const arcg=require('../services/original-engines/arcg.cjs'),live=arcg.semanticScenes(dir);
 assert.equal(live[0].choices[0].options[1].condition,undefined);
 assert.deepEqual(arcg.semanticScenes(dir,null,{fields:true,live:true}),live);
 assert.deepEqual(engine.parse(data),{lines:['朝だ。'],anchors:[]});
 assert.deepEqual(engine.sources(dir).map(f=>path.extname(f)),['.scb']);
});

test('SCB 21 transfers and 24 targets use exact members of their own archive and preserve instruction order',t=>{
 const {dir}=setup(t);
 const from=scene(route('!@one'),testOp(9,'>',7,'R'),route('@two'),flag(4),route('@missing'),
  route('@broken'),route('@dup'),route('@other'),route('@One'),...menu(button('進む','@two'),button('後で','@other')));
 fs.writeFileSync(path.join(dir,'game.scb'),scb([['flow',from],['one',scene(page('一つ。'))],
  ['two',scene(page('二つ。'))],['dup',scene(page('三つ。'))],['dup',scene(page('四つ。'))],
  ['broken',Buffer.concat([scene(page('五つ。')),Buffer.from([1])])],['only',scene(route('@flow'))]]));
 fs.writeFileSync(path.join(dir,'side.scb'),scb([['other',scene(page('別の話。'))]]));
 const models=detail(dir),main=models.find(m=>m.name==='flow');
 assert.equal(main?.records[0]?.role,'branch');
 assert.deepEqual(main.records.map(r=>r.target),['@one','@two',undefined,undefined,undefined,undefined,undefined,'@two',undefined]);
 assert.deepEqual(main.records.slice(0,2).map(r=>[r.mode,r.targetKind]),[['!@','label'],['@','label']]);
 assert.equal(main.records[0].lineId,0);
 assert.equal(main.records[1].lineId,route('!@one').length+11);
 assert.equal(main.records[1].condition.tests[0].right.type,'R');
 assert.equal(main.records[2].condition,undefined);
 assert.deepEqual(main.choices[0].options.map(o=>o.targetKind),['label',undefined]);
 assert.equal(main.choices[0].after,-1);
 assert.equal(models.find(m=>m.name==='only').records[0].target,'@flow');
 assert.ok(main.records.filter(r=>r.role==='branch').every(r=>r.text===''&&r.kind==='unknown'));
 assert.equal(engine.scenes(dir).some(s=>['flow','only'].includes(s.name)),false);
 assert.equal(require('../services/original-engines/arcg.cjs').semanticScenes(dir).some(m=>m.name==='only'),false);
});

test('SCB guards need a complete delimited menu, adjacent supported tests and a matching close',t=>{
 const {dir}=setup(t);
 const a=button('選ぶ','@next'),b=button('次へ','@next'),test1=testOp(0,'=',1),endTest=flag(4);
 const source=[
  menu(test1,a,endTest,b),menu(test1,a,b),menu(test1,frame(0x52),a,endTest,b),
  menu(testOp(1,'?',2),test1,a,endTest,b),menu(testOp(1,'=',2,'?'),a,endTest,b),
  menu(flag(1),test1,a,endTest,b),menu(test1,a,endTest,b).slice(1),
  menu(test1,a,endTest,b).slice(0,-1),[flag(13),test1,a,endTest,b,flag(5)],
  menu(test1,a,endTest,b,flag(13)),menu(test1,a,test1,b,endTest),menu(...Array(6).fill(test1),a,endTest,b),
 ];
 const files=source.map((ops,i)=>['x'+i,scene(...ops)]);
 fs.writeFileSync(path.join(dir,'game.scb'),scb([...files,['next',scene(page('お終い。'))]]));
 const all=detail(dir).filter(m=>m.name.startsWith('x'));
 assert.equal(all.find(m=>m.name==='x0')?.choices[0].options[0].conditional,true);
 assert.equal(all.length,files.length);
 for(const m of all.filter(m=>m.name!=='x0')){
  const rows=m.choices.flatMap(g=>g.options);
  assert.deepEqual(rows.map(o=>o.text),['選ぶ','次へ'],m.name);
  assert.ok(rows.every(o=>o.conditional==null&&o.condition==null),m.name);
 }
});
