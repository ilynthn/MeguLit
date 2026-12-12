// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const wolf=require('../services/original-engines/wolf.cjs');
const {ScriptLineSync,scriptFields}=require('../core/script-line-sync.cjs');

const join=(...items)=>Buffer.concat(items);
const u8=(...nums)=>Buffer.from(nums);
const i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
function string(s){
 const b=Buffer.from(s+'\0');
 return join(i32(b.length),b);
}
function command(code,args=[],strings=[],depth=0,route){
 return join(u8(args.length+1),i32(code),...args.map(i32),u8(depth,strings.length),
  ...strings.map(string),route?join(u8(1),Buffer.alloc(6),route):u8(0));
}
const set=(sys,n)=>command(121,[9000000+sys,n,0,0]);
const say=s=>command(101,[],[s]);
const menu=(...texts)=>command(102,[texts.length],texts);
const comment=command(103,[],['表示位置']);
const move=join(i32(1),u8(7,1),i32(3),u8(1,0));
function map(unicode,...pages){
 const body=join(string('町'),i32(0),i32(1),i32(1),i32(1),...(unicode?[i32(3),i32(3)]:[]),Buffer.alloc(12),
  u8(0x6f),i32(12345),i32(0),string('入口'),i32(0),i32(0),i32(pages.length),i32(0),
  ...pages.map(commands=>join(u8(0x79),i32(0),string(''),Buffer.alloc(47),move,
   i32(commands.length+1),...[...commands,command(0)].map(c=>unicode?join(c,u8(0)):c),
   i32(3),u8(0,0,0,0x7a))),u8(0x70,0x66));
 const head=join(Buffer.alloc(10),Buffer.from('WOLFM\0'));
 if(!unicode)return join(head,i32(0),i32(100),u8(101),body);
 // A single LZ4 literal run, including the two 3.739 size words.
 const length=body.length-15;
 const packed=join(u8(240),Buffer.alloc(Math.floor(length/255),255),u8(length%255),body);
 return join(head,i32(85),i32(103),u8(105),i32(body.length),i32(packed.length),packed);
}
const offline=(bytes,name='map.mps')=>wolf.parse(bytes,{name,fields:true}).models?.[0];

test('WOLF map settings distinguish the first character from the top centre of a 3.739 menu',()=>{
 const arms=[command(401,[2]),command(401,[3]),command(401,[4])];
 const bytes=map(true,[set(1,0),set(2,70),set(0,4),set(8,21),set(9,12),set(10,6),comment,say('夜明け。'),
  command(201,[],[],0,move),set(3,320),set(4,150),comment,command(102,[19],['\\s[0]','前へ','後ろへ']),
  arms[0],arms[1],command(401,[2],[],1),command(499,[],[],1),arms[2],command(499)]);
 const scene=offline(bytes);
 assert.deepEqual(scene?.records[0].window,{type:'custom',anchor:'top-left',x:0,y:70});
 const [line,a,b]=scene.records;
 assert.equal(line.face,4);
 assert.equal(line.size,21);
 assert.deepEqual(line.controls,[{at:0,type:'pause',value:'6',unit:'frames'},{at:0,type:'speed',value:'12',unit:'chars/s'}]);
 assert.deepEqual(a.window,{type:'custom',anchor:'top-center',x:320,y:150});
 assert.deepEqual(b.window,a.window);
 assert.deepEqual(scene.records.map(r=>r.text),['夜明け。','前へ','後ろへ']);
 assert.equal(scene.choices[0].after,0);
 assert.equal(a.targetKind,'byte');
 // The removed first option must not shift the other two branch slots.
 const raw=require('../services/original-engines/unityfs.cjs').lz4(bytes.subarray(33),bytes.readUInt32LE(25));
 assert.deepEqual([a.target,b.target],[raw.indexOf(arms[1]),raw.indexOf(arms[2])]);
 assert.deepEqual(wolf.parse(bytes).lines,['夜明け。','前へ','後ろへ']);
 assert.equal(wolf.parse(bytes,{name:'map.mps'}).models[0].records[1].window,undefined);
});

test('WOLF legacy coordinates require direct constants on the same complete page, depth and path',()=>{
 const good=map(false,[set(0,7),set(1,48),set(2,5),set(2,-1),comment,say('@1\n朝です。'),
  set(3,220),set(4,150),set(3,-1),menu('\\s[0]','帰る'),set(1,55)],[say('夜です。')]);
 const scene=offline(good);
 assert.deepEqual(scene?.records[0].window,{type:'custom',anchor:'top-left',x:48});
 assert.equal(scene.records[0].face,1);
 assert.deepEqual(scene.records[1].window,{type:'custom',anchor:'top-center',y:150});
 assert.equal(scene.records[1].target,undefined);
 assert.equal(scene.records[2].window,undefined);
 assert.deepEqual(wolf.parse(good).lines,['@1\n朝です。','','帰る','夜です。']);
 assert.deepEqual(wolf.parse(good).keys,['e0:m#1','e0:c#1','e0:c#2','e0:m#2']);
 const barriers=[command(121,[9000004,17,1600089,8192]),set(4,1000000),command(401,[2]),command(499),
  command(103,[],['別の階層'],1),command(201,[],[],0,move),command(999),set(4,-1)];
 for(const barrier of barriers){
  const bytes=map(false,[set(4,150),barrier,menu('進む')]);
  assert.equal(offline(bytes).records[0].window,undefined);
 }
 // A complete-looking 121 embedded in a comment or an incomplete page
 // does not establish the coordinate of the following command.
 const data=set(4,150),hidden=join(u8(1),i32(103),u8(0,1),i32(data.length+1),data,u8(0,0));
 assert.equal(offline(map(false,[hidden,menu('進む')])).records[0].window,undefined);
 for(const n of [1,2,3,8])assert.equal(offline(good.subarray(0,-n)).records[0].window,undefined);
});

test('WOLF 3.739 cancellation belongs to its closed menu and cannot fill an empty slot',()=>{
 const cancel=command(421,[0]),end=command(499);
 const menu3=menu('\\s[0]','朝','夜');
 const arms=[2,3,4].map(slot=>command(401,[slot]));
 // The nested branch uses the same slot numbers at a different depth.
 const child=[command(102,[2],['北','南'],1),command(401,[2],[],1),command(401,[3],[],1),
  command(421,[0],[],1),command(499,[],[],1)];
 const bytes=map(true,[menu3,arms[0],...child,arms[1],arms[2],cancel,end]);
 const scene=offline(bytes);
 assert.equal(scene?.choices[0].cancelTargetKind,'byte');
 const [outer,inner]=scene.choices;
 const raw=require('../services/original-engines/unityfs.cjs').lz4(bytes.subarray(33),bytes.readUInt32LE(25));
 assert.deepEqual([outer.cancelTarget,inner.cancelTarget],[raw.indexOf(cancel),raw.indexOf(child[3])]);
 assert.deepEqual(outer.options.map(o=>[o.text,o.target]),[['朝',raw.indexOf(arms[1])],['夜',raw.indexOf(arms[2])]]);
 assert.deepEqual(scene.records.map(r=>r.text),['朝','夜','北','南']);
 assert.equal(wolf.parse(bytes,{name:'a.mps'}).models[0].choices[0].cancelTarget,undefined);
 for(const tail of [[cancel],[cancel,cancel,end],[command(421,[1]),end],[cancel,command(499,[],[],1)],
  [cancel,comment,end],[command(401,[5]),cancel,end]]){
  const group=offline(map(true,[menu3,...arms,...tail])).choices[0];
  assert.equal(group.cancelTarget,undefined);
  assert.equal(group.cancelTargetKind,undefined);
  assert.equal(group.options[0].target,undefined);
 }
 const truncated=Buffer.from(bytes);
 truncated[truncated.length-1]=0; // valid LZ4, missing 0x66 map end
 const fallback=offline(truncated);
 assert.deepEqual(fallback.records.map(r=>r.text),['朝','夜','北','南']);
 assert.ok(fallback.records.every(r=>r.target==null&&r.targetKind==null));
 assert.ok(fallback.choices.every(g=>g.cancelTarget==null));
 assert.equal(wolf.parse(truncated,{name:'m.mps'}).models[0].records[0].targetKind,'byte');
 const wrongDepth=offline(map(true,[menu3,...arms,command(421,[0],[],1),end]));
 assert.equal(wrongDepth.choices[0].cancelTarget,undefined);
 assert.equal(wrongDepth.choices[0].options[0].targetKind,'byte');
 const empty=offline(map(true,[say('先へ。'),menu('\\s[0]'),arms[0],cancel,end]));
 assert.equal(empty.choices.length,0);
 assert.equal(empty.records.length,1);
});

test('WOLF Sys7 describes a visible initial slot only for a static menu',()=>{
 const bytes=map(true,[set(7,1),menu('朝','夕'),menu('次','後'),set(7,0),menu('\\s[2]','夜'),
  set(7,0),menu('第\\s[2]','夜'),set(7,2),menu('一','二'),set(7,0),menu('はい','いいえ')]);
 assert.deepEqual(offline(bytes)?.choices.map(g=>g.initialIndex),[1,undefined,undefined,undefined,undefined,0]);
 assert.equal(wolf.parse(bytes,{name:'m.mps'}).models[0].choices[0].initialIndex,undefined);
});

test('WOLF verified event pages do not execute message or choice bytes in a comment',()=>{
 for(const unicode of [false,true]){
  const fake=join(say('読まない'),menu('出さない'));
  const comment=join(u8(1),i32(103),u8(0,1),i32(fake.length+1),fake,u8(0,0));
  const bytes=map(unicode,[comment,say('朝が来る。')]);
  assert.deepEqual(offline(bytes)?.records.map(row=>row.text),['朝が来る。']);
  assert.equal(offline(bytes).choices.length,0);
 }
});

test('WOLF 102 carries styles across its own options, including changes after the last letter',()=>{
 const bytes=join(menu('<C>\\f[20]\\c[3]春\\!','夏\\f+[2]','秋\\f+[3]','冬','<R>\\f[16]空'),
  menu('次へ','<L>\\f[14]海','\\s[0]','山'),say('戻った。'));
 const scene=offline(bytes);
 assert.deepEqual(scene?.records.map(r=>r.align),['center','center','center','center','right',undefined,'left',undefined,undefined]);
 const [a,b,c,d,e,next]=scene.records;
 assert.equal(a.size,20);
 assert.equal(b.size,20);
 assert.deepEqual(b.effects.map(e=>[e.type,e.value]),[['size','20'],['palette','3']]);
 assert.equal(b.controls,undefined);
 assert.equal(c.effects.find(e=>e.type==='sizeDelta').value,'2');
 assert.equal(d.effects.find(e=>e.type==='sizeDelta').value,'5');
 assert.equal(e.effects.some(e=>e.type==='sizeDelta'),false);
 assert.equal(e.size,16);
 assert.equal(next.effects,undefined);
 assert.equal(wolf.parse(bytes,{name:'a.mps'}).models[0].records[1].effects,undefined);
});

test('WOLF sound settings, delays and local pixel controls retain their UTF-16 positions and do not identify a voice',()=>{
 const bytes=say('\\f[20]🌸\\wE[2]春\\N\\iS[42]\\se[<VOL=80/FREQ=90>SE/rain.ogg]\\.'+
  '\\sp[20]\\mx[-4]\\ax[5]\\space[11]\\r[雪,ゆき]。\\wE[9]\\se[<VOL=80>SE/next.ogg]');
 const row=offline(bytes)?.records[0];
 assert.equal(row?.size,20);
 assert.equal(row.text,'🌸春雪。');
 assert.deepEqual(row.readings,[{start:3,end:4,reading:'ゆき'}]);
 assert.deepEqual(row.effects.map(e=>[e.type,e.value,e.start,e.end]),[
  ['size','20',0,5],['outline','true',2,3],['outlineWidth','2',2,3],['outline','false',3,5]]);
 assert.deepEqual(row.controls,[
  {at:3,type:'icon',value:'42',pixelated:true},
  {at:3,type:'sound',value:'SE/rain.ogg',volumePercent:80,frequencyPercent:90},
  {at:3,type:'shortPause',value:'250ms'},{at:3,type:'speed',value:'20',unit:'chars/s'},
  {at:3,type:'offsetX',value:'-4',unit:'px'},{at:3,type:'textX',value:'5',unit:'px'},
  {at:3,type:'lineSpacing',value:'11',unit:'px'},{at:5,type:'sound',value:'<VOL=80>SE/next.ogg'}]);
 const fields=scriptFields(row);
 for(const k of ['voice','voiceOwner','window','backlog','read'])assert.equal(fields[k],'unknown');
 assert.equal(offline(say('字\\\\n面<b>そのまま</b>')).records[0].text,'字\\n面<b>そのまま</b>');
});

test('WOLF initial timing precedes an expanded variable and inline ruby size overrides Sys23',()=>{
 const bytes=map(true,[set(10,2),set(9,24),set(21,1),set(23,10),
  say('\\s[8]と\\r[雪,ゆき]に\\fR[14]\\r[花,はな]。')]);
 const scene=offline(bytes);
 assert.equal(scene?.records[0].controls?.[0].beforeRef,true);
 const seen=new ScriptLineSync([scene]).observe('桜と雪に花。');
 assert.deepEqual(seen.controls.map(c=>[c.type,c.at,c.value,c.unit]),[['pause',0,'2','frames'],['speed',0,'24','chars/s']]);
 assert.deepEqual(seen.readings.map(r=>[r.start,r.end]),[[2,3],[4,5]]);
 assert.deepEqual(seen.effects.filter(e=>e.type==='rubySize').map(e=>[e.start,e.end,e.value]),[[1,4,'10'],[4,6,'14']]);
 assert.deepEqual(seen.refs[0].effects,[{type:'shadowOffset',value:'1px'},{type:'rubySize',value:'10'}]);
 assert.ok(seen.effects.some(e=>e.type==='shadowOffset'&&e.value==='1px'));
 const old=offline(map(false,[set(23,10),say('\\r[雪,ゆき]の朝。')]));
 assert.equal(old.records[0].effects,undefined);
});

test('WOLF name lines accept string slots only, and only an observed matching slot can supply a name',()=>{
 const scene=offline(join(say('@3\n\\s[8]\r\n「私は\\s[8]だよ」'),say('\\sysS[12]\n『誰か来た』'),
  say('？？？\n「\\s[8]です」'),say('\\v[3]\n「数字」'),say('\\s[4]\n文字列'),say('\\cself[5]\n「マップ」')));
 assert.equal(scene?.records[0].speakerRef,'s[8]');
 const [first,second,name,hidden,num,unquoted,wrong]=scene.records;
 assert.deepEqual([first.kind,first.text,first.face],['dialogue','「私はだよ」',3]);
 assert.deepEqual(first.refs,[{start:3,end:3,ref:'s[8]'}]);
 assert.equal(scriptFields(first).speaker,'unknown');
 assert.equal(scriptFields(new ScriptLineSync([scene]).observe('「私は夏だよ」')).speaker,'夏');
 assert.equal(second.speakerRef,'sysS[12]');
 assert.equal(scriptFields(second).speaker,'unknown');
 assert.equal(name.kind,'speaker-name');
 assert.equal(scriptFields(hidden).hiddenName,true);
 for(const row of [num,unquoted,wrong])assert.equal(row.speakerRef,undefined);
 const common=offline(join(say('\\cself[5]\n「はじめまして」'),say('\\cself[4]\n「数値」'),
  say('@1\n「\\cself[8]」を手に入れた。')),'CommonEvent.dat');
 assert.deepEqual(common.records.map(r=>r.speakerRef),['cself[5]',undefined,undefined]);
 assert.deepEqual(common.records.map(r=>r.kind),['template','template','template']);
});

test('WOLF offline read and automatic binding have separate cached projections',async t=>{
 const bytes=map(false,[set(1,70),say('花が咲いた。')]);
 assert.equal(offline(bytes)?.records[0].window?.x,70);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'wolf-details-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'Game.exe'),mapDir=path.join(dir,'Data','MapData');
 fs.mkdirSync(mapDir,{recursive:true});fs.mkdirSync(path.join(dir,'Data','BasicData'));
 fs.writeFileSync(exe,'MZ');fs.writeFileSync(path.join(mapDir,'map.mps'),bytes);
 const scripts=require('../services/script-model.cjs'),hooks={setScriptModel(model){this.model=model;}};
 assert.equal(scripts.read(root,exe,'wolf')[0].records[0].window.x,70);
 await scripts.bind(hooks,root,exe,{engine:'wolfrpg',source:{scriptSemantics:true}});
 assert.deepEqual(hooks.model,wolf.semanticScenes(dir));
 assert.equal(hooks.model[0].records[0].window,undefined);
 assert.deepEqual(wolf.semanticScenes(dir,root,{live:true}),hooks.model);
 assert.deepEqual(wolf.semanticScenes(dir,root,{live:true,fields:true}),hooks.model);
 assert.equal(scripts.read(root,exe,'wolf')[0].records[0].window.x,70);
 assert.deepEqual(wolf.semanticSources(dir),wolf.sources(dir));
 assert.equal(fs.readdirSync(path.join(root,'cache','script-model')).length,2);
});

test('reference styles in WOLF preserve the active palette even when the next character resets it',()=>{
 const scene=offline(say('前\\c[3]\\s[1]\\c[0]後'));
 assert.ok(scene?.records[0]?.refs?.length);
 const sync=new ScriptLineSync([scene]);
 const fields=scriptFields(sync.observe('前さくら後'));
 assert.deepEqual(fields.effects.filter(s=>s.value==='3'),[{start:1,end:4,type:'palette',value:'3'}]);
 assert.deepEqual(fields.effects.filter(s=>s.value==='0'),[{start:4,end:5,type:'palette',value:'0'}]);
 assert.ok(!scene.records[0].effects.some(s=>s.value==='3'));
});
