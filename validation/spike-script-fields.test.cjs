// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const scripts=require('../services/script-model.cjs');
const {isBody,scriptFields}=require('../core/script-line-sync.cjs');
const {cpk}=require('./helpers/scenario-containers.cjs');
const wad=require('../services/original-engines/spike-wad.cjs');
const {engine:drv3}=require('../services/original-engines/drv3.cjs');
const join=(...parts)=>Buffer.concat(parts);
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
function game(t){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'spike-fields-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
function read(dir,engine){
 const file=path.resolve(__dirname,'../services/original-engines/',
  engine===wad?'spike-rows.cjs':'drv3-rows.cjs');
 if(fs.existsSync(file))return require(file).semanticScenes(dir,null,{resources:true});
 // The previous readers only exposed the physical string tables.
 return engine.scenes(dir).map(s=>({name:s.name,records:engine.parse(s.read()).lines.map(text=>({text})),choices:[]}));
}
function offline(dir,engine,models){
 const exe=path.join(dir,'Game.exe');
 assert.deepEqual(scripts.read(dir,exe,engine.id),models);
 assert.deepEqual(scripts.read(dir,exe,engine.id),JSON.parse(JSON.stringify(models)));
 assert.equal(scripts.backend(exe,engine.id),null);
 const reader=engine===wad?require('../services/original-engines/spike-rows.cjs'):
  require('../services/original-engines/drv3-rows.cjs');
 assert.deepEqual(reader.semanticScenes(dir),[]);
 assert.deepEqual(reader.semanticScenes(dir,null,{resources:true,live:true}),[]);
 assert.deepEqual(reader.semanticSources(dir,null,{resources:true}),engine.sources(dir));
}
const legacy=(dir,engine)=>engine.scenes(dir).map(s=>engine.parse(s.read()));

function archive(dir,edition,name,commands,strings){
 const code=Buffer.from([0x70,0,strings.length>>8,strings.length&255,...commands.flatMap(c=>[0x70,...c])]);
 const data=strings.map(t=>Buffer.from('\ufeff'+t+'\0','utf16le'));
 let offset=8+strings.length*4;
 const indices=data.map(b=>{const p=u32(offset);offset+=b.length;return p;});
 const text=join(u32(strings.length),...indices,u32(edition===2?0:offset),...data);
 const lin=join(u32(2),u32(16),u32(16+code.length),u32(16+code.length+text.length),code,text);
 const member=Buffer.from('Dr'+edition+'/data/us/script/scene.lin');
 fs.writeFileSync(path.join(dir,name+'.wad'),join(Buffer.from('AGAR'),u32(1),u32(1),u32(0),
  u32(1),u32(member.length),member,u32(lin.length),Buffer.alloc(12),u32(0),lin));
}
const text=i=>[2,i>>8,i&255],speaker=id=>[0x21,id],label=id=>[0x2a,id&255,id>>8],go=id=>[0x34,id&255,id>>8];
test('DR1 LIN plays Text by ID with a separate voice owner, palette, narration and matching translation',t=>{
 const dir=game(t);
 const commands=[[6,0x70,2,0,1,0x70,0x21,3,0],speaker(30),[8,7,3,1,0x70,80],
  text(2),[0x3b],[0x3a],speaker(23),text(0),speaker(3),[8,2,4,0,1,100],text(4096),text(2)];
 archive(dir,1,'first',commands,['風が吹く','使われない','あ<CLT 4>🌸春<CLT>\nだ']);
 archive(dir,1,'second',commands,['起风了','未使用','春天']);
 const before=legacy(dir,wad),models=read(dir,wad),rows=models[0]?.records;
 assert.deepEqual(rows?.map(r=>[r.kind,r.text,r.messageSerial,r.langs?.zh]),[
  ['dialogue','あ🌸春\nだ',2,'春天'],['narration','風が吹く',0,'起风了'],['unknown','あ🌸春\nだ',2,'春天']]);
 const first=scriptFields(rows[0]),repeat=scriptFields(rows[2]);
 assert.deepEqual([first.speakerId,first.speaker,first.hiddenName,first.voice,first.voiceOwner,first.read],
  ['30','unknown',true,'368','7','unknown']);
 assert.deepEqual(first.voiceTracks,[{voice:'368',voiceOwner:'7',chapter:3,volume:80}]);
 assert.deepEqual(first.effects,[{start:1,end:4,type:'palette',value:'4'}]);
 assert.deepEqual(first.controls,[{at:4,type:'break'},{at:6,type:'wait'}]);
 assert.deepEqual([repeat.speakerId,repeat.voice,repeat.controls],['unknown','unknown',[{at:4,type:'break'}]]);
 assert.notEqual(first.id,repeat.id);
 assert.deepEqual(before,[{lines:['風が吹く','使われない','あ🌸春\nだ'],anchors:[],zh:['起风了','未使用','春天']}]);
 offline(dir,wad,models);
 assert.deepEqual(legacy(dir,wad),before);
});

test('LIN indexes the same visible button captions as the selected stream without moving translations or palette spans',t=>{
 const dir=game(t);
 const code=[speaker(23),text(0),text(1),[0x25,18,4],[0x2b,1],text(2),[0x3b],[0x2b,2],text(3),[0x3b],[0x2b,255]];
 // The leading button and empty colour runs follow the DR1 WideCharToMultiByte sample in #2325.
 archive(dir,1,'first',code,['<CLT 23><CLT><CLT 3>%CTRL_EXIT_RETURN%<CLT><CLT 23>を押して頂くと、\n<CLT>',
  '%HLP_SELECT%','<CLT 4>こ🌸<PAD=OK>こ<CLT><R 2>へ','あちらへ100%']);
 archive(dir,1,'second',code,['%CTRL_EXIT_RETURN%按下后','图标','<PAD=OK>这里','那里']);
 const model=read(dir,wad)[0],body=model.records.filter(isBody);
 assert.deepEqual(body.map(r=>r.text),['を押して頂くと、']);
 assert.deepEqual(body[0].refs,[{start:0,end:0,ref:'%CTRL_EXIT_RETURN%'}]);
 assert.deepEqual(body[0].effects,[{type:'palette',value:'23',start:0,end:8}]);
 assert.deepEqual(model.choices[0].options.map(o=>[o.selection,o.text,o.langs.zh]),[[1,'こ🌸こへ','这里'],[2,'あちらへ100%','那里']]);
 const option=model.records.find(r=>r.kind==='choice');
 assert.deepEqual(option.effects,[{type:'palette',value:'4',start:0,end:4}]);
 assert.deepEqual(option.refs,[{start:3,end:3,ref:'PAD=OK'}]);
 assert.deepEqual(option.controls,[{type:'tag',at:4,value:'<R 2>'}]);
 assert.deepEqual(legacy(dir,wad),[{lines:['を押して頂くと、','こ🌸こへ','あちらへ100%'],anchors:[],zh:['按下后','这里','那里']}]);
 offline(dir,wad,[model]);
});

test('LIN clips outer line breaks without losing interior breaks, literal percents or icon positions',t=>{
 const dir=game(t);
 archive(dir,1,'edge',[speaker(23),text(0)],[
  '<CLT 1>\n<CLT>%START%あ<R=mark>\r\n<CLT 3>い100%\n<CLT>%END%',
 ]);
 const row=read(dir,wad)[0].records[0];
 assert.equal(row.text,'あ\nい100%');
 assert.deepEqual(row.refs,[{ref:'%START%',start:0,end:0},{ref:'%END%',start:7,end:7}]);
 assert.deepEqual(row.controls,[{type:'tag',at:1,value:'<R=mark>'}]);
 assert.deepEqual(row.effects,[{type:'palette',value:'3',start:2,end:7}]);
 assert.deepEqual(legacy(dir,wad)[0].lines,[row.text]);
});

test('DR2 LIN distinguishes game parameters from input and verifies arm entries instead of guessing the common exit',t=>{
 const dir=game(t),frame=[0x4c],choose=n=>[0x2b,n];
 const code=[[0x3a,0x70,2,0,3],speaker(27),text(0),frame,[0x4b],[0x25,18,4],
  choose(1),text(1),frame,go(0x207),go(9),choose(2),text(2),frame,speaker(56),text(3),go(9),
  choose(3),text(4),frame,go(404),choose(4),text(5),frame,go(7),
  choose(18),choose(19),text(6),frame,choose(255),label(9),label(0x207),label(7),label(7)];
 archive(dir,2,'chapter',code,['はじまり','こちら','そちら','聞こえる','遠くへ','手前へ','どれですか']);
 const before=legacy(dir,wad),model=read(dir,wad)[0],rows=model?.records;
 assert.equal(model?.choices.length,1);
 assert.equal(model.choices[0].after,0);
 const entry=20+code.slice(0,code.findIndex(c=>c[0]===0x21&&c[1]===56)).reduce((sum,c)=>sum+1+c.length,0);
 assert.deepEqual(model.choices[0].options.map(o=>[o.text,o.selection,o.targetKind,o.target]),[
  ['こちら',1,'label','519'],['そちら',2,'byte',entry],['遠くへ',3,undefined,undefined],['手前へ',4,undefined,undefined]]);
 assert.deepEqual(rows.filter(isBody).map(r=>[r.kind,r.text,r.hiddenName]),[
  ['narration','はじまり',undefined],['dialogue','聞こえる',true]]);
 assert.deepEqual(rows[0].controls,[{type:'wait',at:4}]);
 assert.equal(rows.at(-1).role,'prompt');
 assert.deepEqual(legacy(dir,wad),before);
});
test('DR1 PC skips measured fixed operands without losing the following lines or turning their bytes into choices',t=>{
 const dir=game(t);
 const build=require('./fixtures/engines/danganronpa-pc.json').builds[0];
 const widths=Buffer.from(build.snippets.find(s=>s.name==='operand-width-table').hex,'hex');
 // Derive the input boundaries from the measured PC table, independently
 // of the parser. Payloads include apparent Text and Choice instructions.
 const ops=[0x07,0x12,0x13,0x16,0x17,0x18,0x24,0x28,0x31];
 const fixed=ops.map(op=>[op,...[0x70,2,0,4,0x70,0x2b,1,0x70,2,0,4,0x70,0x21,3].slice(0,widths[op])]);
 const code=[speaker(6),[8,5,1,0,1,80],...fixed,text(0),speaker(23),text(1),
  [0x25,18,4],[0x2b,1],text(2),[0x3b],go(9),[0x2b,2],text(3),[0x3b],go(8),
  [0x2b,255],label(8),label(9)];
 archive(dir,1,'fixed',code,['ここから','どちらに行く？','右へ','左へ','未使用の台詞']);
 const model=read(dir,wad)[0];
 assert.deepEqual(model.records.filter(isBody).map(r=>[r.text,r.kind,r.speakerId,r.voice]),[
  ['ここから','unknown',undefined,undefined],['どちらに行く？','narration','23',undefined]]);
 assert.deepEqual(model.choices[0].options.map(o=>[o.selection,o.text,o.target]),[[1,'右へ','9'],[2,'左へ','8']]);
 assert.deepEqual(model.records.filter(r=>r.kind==='choice').map(r=>r.messageSerial),[2,3]);
 offline(dir,wad,[model]);
});

test('an incomplete fixed operand or an unverified zero width leaves the LIN table as resources',t=>{
 for(const tail of [[0x18,0x70,2,0,1],[0x1d]]){
  const dir=game(t);
  archive(dir,1,'uncertain',[speaker(3),text(0),tail],['ここまで','未確認']);
  const model=read(dir,wad)[0];
  assert.deepEqual(model.records.map(r=>[r.role,r.text]),[['resource','ここまで'],['resource','未確認']]);
  assert.deepEqual(model.choices,[]);
 }
});

test('unsupported LIN framing does not resynchronize on operand bytes or change the selected language set',t=>{
 const dir=game(t),other=game(t);
 archive(dir,1,'text',[[0x7e,0x70,2,0,0]],['表示されない']);
 archive(other,1,'text',[text(0)],['English only']);
 const model=read(dir,wad)[0];
 assert.deepEqual(model?.records.map(r=>[r.role,r.text]),[['resource','表示されない']]);
 assert.equal(model.records.some(isBody),false);
 assert.deepEqual(read(other,wad),[]);
 assert.equal(scripts.read(other,path.join(other,'Game.exe'),'spike-wad'),null);
});

test('LIN reads joined flag checks and state checks across 70 operand bytes without leaking voice state',t=>{
 const dir=game(t);
 const check=[0x35,0,0x70,1,2,7,0,4,0,1],state=[0x36,0,8,3,0x70,0x3c];
 archive(dir,1,'condition',[speaker(6),[8,3,1,0,3,90],check,[0x3c],go(2),go(1),
  label(1),text(1),state,[0x3c],go(1),go(8),label(2),speaker(3),
  [8,1,2,0,3,70],[8,2,2,0,4,80],text(0)],['あとで','はじめに']);
 const rows=read(dir,wad)[0]?.records;
 assert.deepEqual(rows?.map(r=>r.command),['GoToLabel','GoToLabel','Text','GoToLabel','GoToLabel','Text']);
 assert.deepEqual(rows[0].condition,{source:'flag',result:true,terms:[
  {id:112,comparison:'==',value:2,next:'and'},{id:4,comparison:'!=',value:1}]});
 assert.deepEqual(rows[3].condition,{source:'state',result:true,terms:[{id:8,comparison:'>=',value:0x703c}]});
 assert.deepEqual(rows.filter(r=>r.conditional).map(r=>[r.condition.result,r.target]),[
  [true,'2'],[false,'1'],[true,'1'],[false,undefined]]);
 assert.deepEqual(rows.filter(isBody).map(r=>[r.speakerId,r.voice,r.voiceOwner]),
  [[undefined,undefined,undefined],['3',undefined,undefined]]);
 assert.deepEqual(rows.at(-1).voiceTracks.map(v=>v.voice),['3','4']);
});

function stx(entries){
 const head=Buffer.alloc(32);
 head.write('STXTJPLL');head.writeUInt32LE(1,8);head.writeUInt32LE(32,12);
 head.writeUInt32LE(8,16);head.writeUInt32LE(entries.length,20);
 const index=[],text=[];
 let offset=32+8*entries.length;
 for(const [id,s] of entries){
  const data=Buffer.from(s+'\0','utf16le');
  index.push(u32(id),u32(offset));text.push(data);offset+=data.length;
 }
 return join(head,...index,...text);
}
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
function wrd(commands,keys=[],labels=[]){
 const code=[],offsets=[],local=[];
 let p=0;
 for(const [op,...args] of commands){
  if(op===0x14)offsets.push(u16(p));
  if(op===0x4a)local.push(u16(args[0]),u16(p));
  const inst=Buffer.from([0x70,op,...args.flatMap(n=>[n>>8,n&255])]);
  code.push(inst);p+=inst.length;
 }
 function pool(list){
  return join(...list.map(s=>join(Buffer.from([Buffer.byteLength(s)]),Buffer.from(s+'\0'))));
 }
 const names=pool(labels);
 const e=32+p,o=e+2*local.length,n=o+2*offsets.length;
 return join(u16(Math.max(0,...commands.filter(c=>c[0]===0x46).map(c=>c[1]))),
  u16(labels.length),u16(keys.length),u16(local.length/2),u32(0),u32(e),u32(o),u32(n),u32(n+names.length),u32(0),
  ...code,...local,...offsets,names,pool(keys));
}
function partition(dir,seq,chapter,files){
 const head=Buffer.alloc(0x50),parts=[head];
 head.write('CPS.');head.writeUInt32LE(files.length,0x28);
 const pad=b=>join(b,Buffer.alloc((16-b.length%16)%16));
 for(const [name,data,declared] of files){
  const h=Buffer.alloc(32);
  const chunks=[];
  if(declared==='compressed'||declared==='short')for(let i=0;i<data.length;i+=8)chunks.push(Buffer.from([255]),data.subarray(i,i+8));
  let body=chunks.length?join(...chunks):data;
  if(declared==='short')body=body.subarray(0,-1);
  h.writeUInt16LE(declared==='invalid'?3:declared?2:1);h.writeUInt32LE(body.length,4);
  h.writeUInt32LE(typeof declared==='number'?declared:data.length,8);
  h.writeUInt32LE(Buffer.byteLength(name),12);
  parts.push(h,pad(Buffer.from(name+'\0')),pad(body));
 }
 fs.writeFileSync(path.join(dir,'partition_data_win'+seq+'.cpk'),cpk('wrd_script/'+chapter+'.SPC',join(...parts)));
}
const loc=id=>[0x46,id],chn=id=>[0x1d,id],btn=[0x47],chk=id=>[0x0a,id];

test('V3 external WRD binds same-chapter STX by LOC ID, not table order, and isolates multilingual layers',t=>{
 const dir=game(t),words=stx([[7,'出番なし'],[1,'あした'],[112,'<CLT=cltSky>朝🌸<CLT>\nです']]);
 partition(dir,0,'A/chap_text_JP',[['line.stx',words]]);
 partition(dir,1,'A/chap',[['line.wrd',wrd([[0x14,0],chn(0),[0x19,1,2],[0x36],loc(112),btn,
  chn(0),[0x19,1,2],loc(99),loc(1),btn,loc(112)],['actor_A','cue_01','vol_s'],['start'])]]);
 partition(dir,2,'B/chap',[['line.wrd',wrd([chn(0),loc(7)],['wrong'])]]);
 partition(dir,3,'A/chap_text_US',[['line.stx',stx([[1,'English']])],['line.wrd',wrd([loc(1)])]]);
 const before=legacy(dir,drv3),models=read(dir,drv3),rows=models[0]?.records;
 assert.deepEqual(rows?.map(r=>[r.kind,r.messageSerial,r.text]),[
  ['dialogue',112,'朝🌸\nです'],['unknown',1,'あした'],['unknown',112,'朝🌸\nです']]);
 assert.equal(models.length,1);
 const first=scriptFields(rows[0]),bare=scriptFields(rows[1]);
 assert.deepEqual([first.command,first.speakerId,first.speaker,first.voice,first.voiceOwner,first.backlog],
  ['LOC','actor_A','unknown','cue_01','unknown',true]);
 assert.deepEqual(first.voiceTracks,[{voice:'cue_01',volume:'vol_s'}]);
 assert.deepEqual(first.effects,[{type:'palette',value:'cltSky',start:0,end:3}]);
 assert.deepEqual(first.controls,[{type:'break',at:3},{type:'wait',at:6}]);
 assert.deepEqual([bare.speakerId,bare.voice,bare.backlog],['unknown','unknown','unknown']);
 assert.deepEqual(scriptFields(rows[2]).controls,[{type:'break',at:3}]);
 assert.ok(rows.every(isBody));
 assert.deepEqual(before.map(s=>s.lines),[['あした','出番なし','朝🌸\nです'],['English']]);
 offline(dir,drv3,models);
 assert.deepEqual(legacy(dir,drv3),before);
});

test('V3 LOC and STX agree on visible controls, with separate choice IDs and UTF-16 emphasis',t=>{
 const dir=game(t);
 const code=wrd([chn(0),loc(1),btn,chk(1),loc(2),chk(2),loc(3),chk(3),loc(4)],
  ['actor','Choice1','Choice2','ChkTimeOut']);
 const words=stx([[1,'きみ%HLP_SELECT%は\n<CLT=cltMIND>🌸<CLT>'],[2,'<CLT 3>戻る<CLT>%BTN_2%'],
  [3,'<PAD=LEFT>戻る'],[4,'時間切れ100%']]);
 partition(dir,0,'trial/x_text_JP',[['line.stx',words],['line.wrd',code]]);
 const model=read(dir,drv3)[0],body=model.records.filter(isBody);
 assert.deepEqual(body.map(r=>r.text),['きみは\n🌸']);
 assert.deepEqual(body[0].effects,[{type:'palette',value:'cltMIND',start:4,end:6}]);
 assert.deepEqual(scriptFields(body[0]).controls,[{type:'break',at:3},{type:'wait',at:6}]);
 assert.deepEqual(model.choices[0].options.map(o=>[o.selection,o.text,o.refs[0].start]),[['1','戻る',2],['2','戻る',0]]);
 assert.equal(model.records.at(-1).role,'timeout');
 assert.deepEqual(legacy(dir,drv3)[0].lines,['きみは\n🌸','戻る','戻る','時間切れ100%']);
 offline(dir,drv3,[model]);
});

test('V3 local WRD wins, CHK answers stay apart from timeout and independent jumps',t=>{
 const dir=game(t),keys=['actor_B','ChkQuestion','Choice1','Choice2','ChkTimeOut','start','absent'];
 const labels=['start'];
 const code=wrd([[0x14,0],chk(1),chn(0),loc(5),btn,chk(2),loc(3),chk(3),loc(2),chk(4),loc(1),
  [0x15,5],[0x15,6],[0x4b,9],[0x4b,10],[0x4a,9]],keys,labels);
 partition(dir,0,'A/x_text_JP',[['line.stx',stx([[1,'遅い'],[2,'右へ'],[3,'左へ'],[5,'どちらですか']])],['LINE.wrd',code]]);
 partition(dir,1,'A/x',[['line.wrd',wrd([loc(1)])]]);
 const model=read(dir,drv3)[0];
 assert.equal(model?.choices.length,1);
 assert.deepEqual(model.choices[0].options.map(o=>[o.text,o.selection,o.target]),[['左へ','1',undefined],['右へ','2',undefined]]);
 assert.equal(model.choices[0].after,0);
 assert.deepEqual(model.records.filter(isBody).map(r=>[r.text,r.speakerId]),[['どちらですか','actor_B']]);
 assert.equal(model.records[3].kind,'system');
 assert.deepEqual(model.records.filter(r=>r.role==='branch').map(r=>[r.command,r.targetKind,r.target]),[
  ['JMP','label','start'],['JMP',undefined,undefined],['JMN','byte',code.readUInt32LE(12)-4],['JMN',undefined,undefined]]);
});

test('V3 unresolved tables and conflicting WRDs are offline resources, never lines',t=>{
 const dir=game(t),words=stx([[5,'さくら']]),script=wrd([chn(0),loc(5)],['actor']);
 const file=['line.stx',words],local=['line.wrd',script];
 partition(dir,0,'A/x_text_JP',[file]);
 partition(dir,1,'A/x',[local]);
 partition(dir,2,'A/x',[local]);
 partition(dir,3,'B/y_text_JP',[file,local,local]);
 partition(dir,4,'B/z_text_JP',[file,['line.wrd',script.subarray(0,24)]]);
 partition(dir,5,'B/s_text_JP',[file,['line.wrd',script,0x70000000]]);
 partition(dir,6,'B/bad_text_JP',[['line.stx',stx([[5,'曖昧'],[5,'複数']])],local]);
 partition(dir,7,'B/only_text_JP',[file]);
 const models=read(dir,drv3),all=models.flatMap(m=>m.records);
 assert.equal(all.length,5);
 assert.ok(all.every(r=>r.role==='resource'&&!isBody(r)&&r.lineId===5&&!r.speakerId));
 offline(dir,drv3,models);
});

test('V3 does not complete missing compressed operands or text terminators with implicit zeroes',t=>{
 const dir=game(t),words=stx([[0,'星が降る']]),code=wrd([loc(0)]);
 partition(dir,0,'A/a_text_JP',[['line.stx',words,'short'],['line.wrd',code]]);
 partition(dir,1,'A/b_text_JP',[['line.stx',words],['line.wrd',code,'short']]);
 partition(dir,2,'A/c_text_JP',[['line.stx',words],['line.wrd',code,'invalid']]);
 partition(dir,3,'A/d_text_JP',[['line.stx',words],['line.wrd',code,'compressed']]);
 const before=legacy(dir,drv3),models=read(dir,drv3);
 assert.deepEqual(models.map(s=>[s.name,s.records[0].role]),[
  ['b_text_JP/line','resource'],['c_text_JP/line','resource'],['d_text_JP/line','body']]);
 assert.deepEqual(legacy(dir,drv3),before);
 assert.equal(before.length,4);
});

test('V3 invalid directory offsets do not authorize jumping into operands or unknown labels',t=>{
 const dir=game(t),code=wrd([[0x14,0],chn(0),loc(1),[0x15,1],[0x4b,4],[0x4a,4]],['speaker','go'],['go']);
 code.writeUInt16LE(2,code.readUInt32LE(16));
 code.writeUInt16LE(6,code.readUInt32LE(12)+2);
 partition(dir,0,'A/t_text_JP',[['line.stx',stx([[1,'おはよう']])],['line.wrd',code]]);
 const rows=read(dir,drv3)[0]?.records;
 assert.deepEqual(rows?.map(r=>[r.command,r.target]),[['LOC',undefined],['JMP',undefined],['JMN',undefined]]);
});

test('V3 compressed siblings keep voice tracks separate and reject ambiguous or out-of-scope branch numbers',t=>{
 const dir=game(t),words=stx([[3,'ここ<PAD=OK>へ'],[8,'あとで']]);
 const code=wrd([[0x14,0],chn(0),[0x19,1,2],[0x19,3,2],loc(8),[0x4b,2],
  [0x4a,2],[0x4a,2],[0x4b,3],[0x14,1],[0x4a,3],[0x15,4],loc(3)],
  ['lead','line_A','default','line_B','duplicate'],['duplicate','duplicate']);
 partition(dir,0,'A/n_text_JP',[['line.stx',words,'compressed']]);
 partition(dir,1,'A/n',[['line.wrd',code,'compressed']]);
 const rows=read(dir,drv3)[0]?.records;
 assert.deepEqual(rows?.map(r=>r.command),['LOC','JMN','JMN','JMP','LOC']);
 assert.deepEqual(rows.filter(r=>r.role==='branch').map(r=>r.target),[undefined,undefined,undefined]);
 const first=scriptFields(rows[0]);
 assert.deepEqual(first.voiceTracks.map(c=>c.voice),['line_A','line_B']);
 assert.deepEqual([first.voice,first.voiceOwner],['unknown','unknown']);
 assert.equal(rows.at(-1).text,'ここへ');
 assert.deepEqual(rows.at(-1).refs,[{ref:'PAD=OK',start:2,end:2}]);
});

test('V3 permits shared STX text offsets, rejects duplicate tables and prevents large repeated projections',t=>{
 const dir=game(t),data=stx([[2,'同じです'],[5,'別の文字']]);
 data.writeUInt32LE(data.readUInt32LE(36),44);
 const code=wrd([chn(0),loc(5),loc(2)],['lead']);
 partition(dir,0,'A/n_text_JP',[['line.stx',data],['line.wrd',code]]);
 partition(dir,1,'A/x_text_JP',[['line.stx',data],['LINE.stx',data],['line.wrd',code]]);
 partition(dir,2,'A/y_text_JP',[['line.stx',stx([[1,'<CLT=blue>空<CLT>'.repeat(1024)]])],
  ['line.wrd',wrd(Array.from({length:140},()=>loc(1)))]]);
 const models=read(dir,drv3);
 assert.deepEqual(models.map(m=>m.records.map(r=>r.role)),[
  ['body','body'],['resource','resource'],['resource','resource']]);
 assert.deepEqual(models[0].records.map(r=>[r.text,r.messageSerial]),[['同じです',5],['同じです',2]]);
});

test('replacing a separate WRD invalidates only the offline interpretation of an unchanged V3 text table',t=>{
 const dir=game(t),exe=path.join(dir,'Game.exe');
 partition(dir,0,'A/m_text_JP',[['line.stx',stx([[1,'はじめ'],[2,'おわり']])]]);
 const before=legacy(dir,drv3);
 assert.deepEqual(read(dir,drv3)[0]?.records.map(r=>r.role),['resource','resource']);
 assert.equal(scripts.read(dir,exe,'drv3')[0].records.some(isBody),false);
 partition(dir,1,'A/m',[['line.wrd',wrd([loc(2)])]]);
 assert.deepEqual(scripts.read(dir,exe,'drv3')[0].records.map(r=>r.text),['おわり']);
 partition(dir,1,'A/m',[['line.wrd',wrd([chn(0),loc(1)],['second'])]]);
 assert.deepEqual(scripts.read(dir,exe,'drv3')[0].records.map(r=>[r.text,r.speakerId]),[['はじめ','second']]);
 assert.deepEqual(legacy(dir,drv3),before);
});
