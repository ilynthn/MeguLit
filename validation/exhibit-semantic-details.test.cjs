// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {rld,rldSay,rldChoice,sjis}=require('./helpers/engine-fixtures-e.cjs');
const reader=require('../services/original-engines/exhibit.cjs');
const op=(op,variant=0,ints=[],strs=[])=>({op,variant,ints,strs});
const define=(id,name)=>op(0x30,0,[],[[id,0,1,name,...Array(10).fill('')].join(',')]);
const say=(id,name,text,variant=4)=>op(0x1c,variant,[id,67,...Array(variant===2?10:12).fill(0)],[name,text]);
const block=(id,guard='*',next=-1)=>op(5,2,[],[[id,33554432,next,guard,0,0,'*'].join(',')]);
const jump=(label,guard='*')=>op(0x14,1,[label],[guard]);
const call=(label,guard)=>op(0x16,1,[],[[label,guard,'*'].join(',')]);
const func=id=>op(0x2f,1,[id,1]);
const frame=id=>op(0x48,2,[],[id+',0']);
function area(id,x){
 const parts=Array(59).fill(0);
 parts[0]=id;parts.splice(7,4,x,50,640,180);
 return op(0x49,9,[],[parts.join(',')]);
}
function question(slots,mode=0,reg=1300){
 const results=Array(9).fill(-1),labels=Array(9).fill('*');
 for(const [i,value,caption] of slots){results[i]=value;labels[i]=caption;}
 return op(0x15,3,[],[[reg,mode,0,...results,-12345,-12345,...labels,'*','res\\g\\menu.gyu'].join('\t')]);
}
// Synthetic v3 editor files store 0x110 but begin commands at 0x114.
// Preserve all slot boundaries, including unused question captions.
function file(commands,seed,classic=false){
 const bytes=rld(commands);
 let offset=0x114;
 for(const cmd of commands){
  if(cmd.variant)bytes[offset+3]|=cmd.variant<<4;
  offset+=4+4*cmd.ints.length;
  for(const s of cmd.strs)offset+=(Buffer.isBuffer(s)?s:sjis(s)).length+1;
 }
 assert.equal(bytes.length,offset);
 if(!classic){bytes.writeUInt32LE(3,4);bytes.writeUInt32LE(0x110,8);}
 return seed?reader.crypt(bytes,seed):bytes;
}
function fixture(t,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rld-details-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files)){
  const dest=path.join(dir,name);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,bytes);
 }
 return dir;
}
// Compare the previous reader's actual output on the same script.
function read(dir,options={fields:true}){
 const models=reader.semanticScenes?.(dir,null,options)??reader.engine.scenes(dir).map(s=>({
  name:s.name,records:reader.parse(s.read()).lines.map(text=>({text})),choices:[],
 }));
 return Object.fromEntries(models.filter(m=>m.records.length).map(m=>[m.name,m]));
}
const line=(model,pos)=>model?.records.find(r=>r.lineId===pos);
const fields=row=>require('../core/script-line-sync.cjs').scriptFields(row);

test('ExHibit editor header, CID aliases and local window are offline only, without guessing voice',t=>{
 const seed=0xad2b78ea;
 const story=file([frame(1),say(3,'？？？','まだだよ。'),say(3,'*','待ってて。',2),
  say(3,'$noname$','ではまた。'),say(1,'記述','空が青い。'),say(2,'擬音','ざあざあ。'),
  op(0xf0,0,[67],['res\\s\\v\\67.v']),say(4,'*','もう一度。')],seed);
 const dir=fixture(t,{'defChara.rld':file([define(4,'別の人')]),'rld/defChara.rld':file([define(3,'春')],seed),
  'rld/def.rld':file([area(1,20),area(1,20)]),'rld/story.rld':story});
 const result=read(dir),m=result['story.rld'];
 assert.equal(line(m,1)?.text,'まだだよ。');
 assert.equal(line(m,1).speaker,'？？？');
 assert.equal(fields(line(m,1)).hiddenName,true);
 assert.equal(line(m,1).speakerId,'春');
 assert.deepEqual(line(m,1).window,{id:1,x:20,y:50,w:640,h:180});
 assert.equal(line(m,2).speaker,'春');
 assert.equal(line(m,3).speakerId,'春');
 assert.equal(fields(line(m,3)).speaker,'unknown');
 assert.equal(line(m,4).kind,'narration');
 assert.equal(fields(line(m,4)).speaker,'unknown');
 assert.equal(line(m,5).role,'effect');
 assert.equal(fields(line(m,7)).speakerId,'unknown');
 assert.equal(fields(line(m,7)).speaker,'unknown');
 for(const row of m.records){
  assert.equal(fields(row).voice,'unknown');assert.equal(fields(row).voiceOwner,'unknown');
 }
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'sample.exe');
 assert.equal(scripts.backend(exe,'exhibit'),'exhibit');
 assert.deepEqual(scripts.read(dir,exe,'exhibit'),Object.values(result));
 assert.deepEqual(scripts.read(dir,exe,'exhibit'),Object.values(result));
 assert.deepEqual(read(dir,{}),{});
 assert.deepEqual(read(dir,{fields:true,live:true}),{});
 assert.deepEqual(reader.semanticScript(story,'a',{fields:true,live:true}),reader.semanticScript(story,'a'));
 assert.deepEqual(reader.parse(story),{lines:[],anchors:[]});
});

test('ExHibit unresolved switches and links stay out of ruby and end any matching active style',t=>{
 const data=file([say(1,'記述','《C:1》前《C:R3》後《L:bad:2;1:res\\file》'),
  say(1,'記述','《L:broken》《I:4》《S:999999999999》《花:はな》だ。'),jump(0),call(0,'R2＝1')]);
 const m=read(fixture(t,{'control.rld':data}))['control.rld'];
 assert.equal(line(m,0)?.text,'前後');
 assert.deepEqual(line(m,0).effects,[{type:'palette',value:'1',start:0,end:1}]);
 assert.equal(fields(line(m,0)).readings,'unknown');
 assert.equal(line(m,1).text,'花だ。');
 assert.deepEqual(line(m,1).readings,[{start:0,end:1,reading:'はな'}]);
 assert.equal(fields(line(m,1)).effects,'unknown');
 assert.equal(fields(line(m,1)).size,'unknown');
 assert.equal(fields(line(m,2)).target,0);
 assert.equal(fields(line(m,2)).targetKind,'index');
 assert.equal(fields(line(m,3)).target,'unknown');
});

test('ExHibit local styles, links, ruby, breaks and clear use rendered character positions',t=>{
 const text='《C:2》《春:はる》が《C:0》\n《W:700》《I:1》来た《I:0》《W:0》《E:6》よ《E:0》。';
 const data=file([rldSay('記述',text),op(0x1e),rldSay('葵','《S:32》行こう《S:0》'),
  rldSay('葵','《L:進む:0;1:100》と《L:案内:2;0:https://example.invalid/》'),
  op(5,2,[],['100,33554432,-1,*,0,0,物語の始まり']),
  rldSay('*','one,two,three'),op(0x0c,0,[],['第一章']),
  op(0x71,2,[],['0,-1,-1,300,1,0,0,0,0,res\\g\\映像.avi,NULL'])],null,true);
 const dir=fixture(t,{'classic.rld':data}),m=read(dir)['classic.rld'];
 assert.equal(line(m,0)?.text,'春が\n来たよ。');
 assert.equal(line(m,0).kind,'narration');
 assert.equal(fields(line(m,0)).speaker,'unknown');
 assert.deepEqual(line(m,0).readings,[{start:0,end:1,reading:'はる'}]);
 assert.deepEqual(line(m,0).ruby,[['春','はる']]);
 assert.deepEqual(line(m,0).effects,[
  {type:'palette',value:'2',start:0,end:2},
  {type:'italic',value:'true',start:3,end:5},{type:'weight',value:'700',start:3,end:5},
  {type:'emphasis',value:'6',start:5,end:6},
 ]);
 assert.deepEqual(fields(line(m,0)).controls,[{type:'break',at:2},{type:'clear',at:7}]);
 assert.equal(fields(line(m,2)).size,32);
 assert.equal(line(m,3).text,'進むと案内');
 assert.deepEqual(line(m,3).effects,[{type:'link',start:0,end:2,target:4,targetKind:'index'},
  {type:'link',start:3,end:5}]);
 assert.equal(fields(line(m,3)).ruby,'unknown');
 assert.equal(line(m,'4.title').text,'物語の始まり');
 assert.equal(line(m,'4.title').kind,'title');
 assert.equal(line(m,5).text,'one,two,three');
 assert.equal(line(m,6).kind,'title');
 assert.equal(line(m,7),undefined);
 assert.deepEqual(reader.parse(data).lines,['記述','C春がC\nWI来たIWEよE。','葵','S行こうS','葵','LとL']);
 assert.deepEqual(read(dir,{}),read(dir,{fields:true,live:true}));
});

test('ExHibit Q SELECT keeps sparse result slots apart from CMD_JUMP and CMD_CALL addresses',t=>{
 const q=question([[0,10,'東へ'],[2,11,'《西:にし》へ'],[8,99,'戻る']],1);
 const data=file([block(100),say(1,'記述','道は二つ。'),q,jump(100,'R1300＝-1 ; R1300＝99'),
  jump(200,'R1300＝10'),call(300,'R1300＝11'),jump(100),block(200),say(3,'夏','南だ。'),
  func(300),say(4,'冬','北だ。'),op(0x17)]);
 const m=read(fixture(t,{'menu.rld':data}))['menu.rld'];
 assert.equal(m?.choices.length,1);
 assert.equal(m.choices[0].after,line(m,1).index);
 assert.deepEqual(m.choices[0].options.map(o=>[o.text,o.selection,o.setExpression,o.target,o.targetKind]),[
  ['東へ',0,'R1300=10',7,'index'],['西へ',2,'R1300=11',9,'index'],['戻る',8,'R1300=99',0,'index'],
 ]);
 const choices=m.records.filter(r=>r.kind==='choice');
 assert.deepEqual(choices[1].ruby,[['西','にし']]);
 assert.equal(fields(choices[1]).targetKind,'index');
 assert.deepEqual(m.records.filter(r=>r.role==='branch').map(r=>[r.lineId,r.command,r.condition,r.target]),[
  [3,0x14,'R1300＝-1 ; R1300＝99',0],[4,0x14,'R1300＝10',7],
  [5,0x16,'R1300＝11',9],[6,0x14,undefined,0],
 ]);
 assert.ok(!JSON.stringify(m).includes('.gyu'));
});

test('ExHibit guarded alternate menus share dispatch only through the matching neutral merge',t=>{
 const q=question([[0,10,'表側']]),alt=question([[0,10,'600;裏側;0;0;true;res\\g\\button.gyu']],130);
 const pair=[block(101,'R1200＝0'),q,block(102,'R1200＝1'),alt];
 const tail=[jump(500,'R1300＝10'),block(500)];
 const dir=fixture(t,{'paired.rld':file([...pair,block(103),...tail]),
  'unmerged.rld':file([...pair,...tail]),
  'overwrite.rld':file([q,alt,...tail]),
  'unrelated.rld':file([q,block(40,'Q3≧104',50),...tail,block(50)]),
  'unknown.rld':file([q,block(40,'T[4]'),...tail]),
  'override.rld':file([q,op(6,0,[1300,10]),...tail]),
  'different.rld':file([q,jump(500,'R1200＝10'),...tail]),
  'ambiguous.rld':file([q,jump(500,'R1300＝10'),...tail]),
  'compound.rld':file([q,jump(500,'R1300＝10 & R2＝1'),...tail]),
 });
 const scenes=read(dir);
 assert.deepEqual(scenes['paired.rld']?.choices.map(g=>g.options[0].target),[6,6]);
 assert.deepEqual(scenes['paired.rld'].choices.map(g=>g.options[0].text),['表側','裏側']);
 for(const [name,scene] of Object.entries(scenes))if(name!=='paired.rld'){
  const row=scene.choices[0].options[0];
  assert.equal(row.setExpression,'R1300=10',name);
  assert.equal(row.target,undefined,name);
  assert.equal(row.targetKind,undefined,name);
 }
 assert.equal(scenes['overwrite.rld'].choices[1].options[0].target,3);
 assert.equal(line(scenes['unrelated.rld'],1).condition,'Q3≧104');
});

test('ExHibit ambiguous or missing IDs, dynamic labels and mismatched menu shapes never invent targets',t=>{
 const q=question([[4,8,'青へ']]),dispatch=jump(8,'R1300＝8');
 const broken=question([[4,8,'青へ']]);broken.strs[0]+='\tnoise';
 const dir=fixture(t,{'duplicate.rld':file([q,dispatch,block(8),func(8)]),
  'missing.rld':file([q,dispatch,block(7)]),
  'dynamic.rld':file([q,dispatch,block('R4'),block(8)]),
  'later.rld':file([q,dispatch,block(8),block('R4')]),
  'wrongjump.rld':file([q,dispatch,func(8)]),
  'wrongcall.rld':file([q,call(8,'R1300＝8'),block(8)]),
  'malformed.rld':file([broken,question([[1,2,'bad;shape']],130),question([[0,1,'unverified']],99),
   say(1,'記述','戻った。')]),
  'classic.rld':file([rldChoice(['*','どこへ']),dispatch,block(8)],null,true),
  'auto.rld':file([q,dispatch,block(7),block(-1)]),
  'typed.rld':file([op(0x14,0,[70]),op(0x16,0,[80]),op(5,0,[70]),op(0x2f,0,[80])]),
 });
 const scenes=read(dir);
 assert.equal(scenes['auto.rld']?.choices[0]?.options[0]?.target,3);
 for(const name of ['duplicate','missing','dynamic','later','wrongjump','wrongcall','classic']){
  const m=scenes[name+'.rld'];
  assert.equal(m.choices[0].options[0].target,undefined,name);
  if(name!=='classic')assert.equal(fields(line(m,1)).target,'unknown',name);
 }
 assert.deepEqual(scenes['malformed.rld'].records.map(row=>row.text),['戻った。']);
 assert.deepEqual(scenes['typed.rld'].records.map(r=>[r.command,r.target]),[[0x14,2],[0x16,3]]);
});

test('ExHibit scenario changes preserve guards at their command and use only local entry labels',t=>{
 const change=(name,guard='*',entry=0)=>op(0x11,2,[],[[name,guard,entry].join(',')]);
 const dir=fixture(t,{'rld/story.rld':file([question([[0,10,'次へ']]),change('route','R1300＝10'),
  change('missing','Q3≧10'),change('unrelated'),change('route','*',9),change('route')]),
  'rld/route.rld':file([say(1,'記述','移動した。')]),
  'dat/unrelated.rld':file([say(1,'記述','別の脚本。')])});
 const m=read(dir)['story.rld'];
 assert.equal(line(m,1)?.target,'route.rld');
 assert.equal(fields(line(m,1)).targetKind,'label');
 assert.equal(m.choices[0].options[0].target,undefined);
 assert.deepEqual(m.records.filter(r=>r.role==='branch').map(r=>[r.lineId,r.command,r.condition,r.target]),[
  [1,0x11,'R1300＝10','route.rld'],[2,0x11,'Q3≧10',undefined],[3,0x11,undefined,undefined],
  [4,0x11,undefined,undefined],[5,0x11,undefined,'route.rld'],
 ]);
 assert.deepEqual(m.records.filter(r=>r.text).map(r=>r.text),['次へ']);
});

test('ExHibit does not carry unreachable names, recording hints or frame state into a branch destination',t=>{
 const dir=fixture(t,{'def.rld':file([area(1,20),area(1,25),area(2,50)]),
  'defChara.rld':file([define(3,'春'),define(3,'冬')]),
  'guard.rld':file([frame(1),say(3,'*','一つ。'),jump(90),frame(2),say(3,'別名','間の行。'),
   op(0xf0,0,[67]),block(90),say(3,'*','二つ。'),frame(2),block(91,'S1＝1',100),say(1,'記述','三つ。'),
   block(100),frame(2),op(0x48,2,[],['x,0']),say(1,'記述','四つ。')]),
 });
 const m=read(dir)['guard.rld'];
 assert.deepEqual(line(m,1)?.window,{id:1});
 assert.equal(fields(line(m,1)).speakerId,'unknown');
 assert.equal(line(m,4).window.x,50);
 for(const key of ['speaker','speakerId','voice','voiceOwner','window'])assert.equal(fields(line(m,7))[key],'unknown');
 assert.equal(line(m,9).condition,'S1＝1');
 assert.equal(fields(line(m,10)).window,'unknown');
 assert.equal(fields(line(m,14)).window,'unknown');
});

test('ExHibit fails closed for impossible companion headers and incomplete instructions',t=>{
 const data=file([say(1,'記述','短いよ。')]);
 const absolute=Buffer.concat([data.subarray(0,0x110),data.subarray(0x114)]);
 const invalid=Buffer.from(data);invalid.writeUInt32LE(4,16);
 const wrong=Buffer.from(data);wrong.writeUInt32LE(999,4);
 const dir=fixture(t,{'good.rld':data,'wrong.rld':wrong,'broken.rld':invalid,
  'absolute.rld':absolute,'truncated.rld':data.subarray(0,data.length-1),
  'junk.rld':Buffer.concat([data,Buffer.alloc(1)])});
 const scenes=read(dir);
 assert.deepEqual(Object.keys(scenes),['absolute.rld','good.rld']);
 assert.equal(line(scenes['absolute.rld'],0).text,'短いよ。');
 assert.deepEqual(Object.keys(read(dir,{})),['absolute.rld']);
});
