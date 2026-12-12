// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const sample=require('./fvp-world.json');
const seed=slug=>require('../../The Seed/fvp/'+slug+'/game.json');
async function verifyFormatter(game,world,hook,refresh) {
  const root=path.dirname(game);
  const reader=require('../../services/original-engines/fvp.cjs');
  const {sjis}=require('../../validation/helpers/engine-fixtures.cjs');
  const dir=path.join(root,'formatter'),file=path.join(dir,'sample.hcb');
  fs.mkdirSync(dir);
  const read=bytes=>{
    fs.writeFileSync(file,bytes);
    return reader.semanticScenes(dir,root)[0];
  };
  const data=[],commands=[['TextPrint',2],['TextClear',1],['InputGetDown',0],['TextBuff',3],
    ['TextSize',3],['TextPos',3],['TextColor',4],['ColorSet',5],['TextFunction',4],['HistorySet',2]];
  const byte=(...v)=>Buffer.from(v),integer=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
  const str=s=>{const b=sjis(s);return Buffer.concat([byte(14,b.length+1),b,byte(0)]);};
  const push=n=>n===null?byte(8):Buffer.isBuffer(n)?n:typeof n==='string'?str(n):
    n>=-128&&n<128?byte(12,n):Buffer.concat([byte(10),integer(n)]);
  let at=4;
  const fn=(argc,...ops)=>{
    const start=at,b=Buffer.concat([byte(1,argc,0),...ops,byte(4)]);
    at+=b.length;data.push(b);return start;
  };
  const invoke=n=>Buffer.concat([byte(2),integer(n)]);
  const sys=(name,...args)=>{
    const id=commands.findIndex(c=>c[0]===name);
    assert.equal(commands[id][1],args.length);
    return Buffer.concat([...args.map(push),byte(3,id,0)]);
  };
  const local=i=>byte(16,i);
  const wrapper=(...ops)=>{
    const formatter=fn(4,sys('TextPrint',8,'「'),...ops,sys('TextPrint',8,'」'));
    return fn(4,...[-5,-4,-3,-2].map(local),invoke(formatter));
  };
  const formatted=wrapper(sys('TextBuff',2,720,200),sys('TextSize',2,28,11),
    sys('ColorSet',6,16,34,250,255),sys('TextColor',2,6,null,null),
    sys('TextClear',2),sys('TextPos',2,9,12),sys('TextFunction',2,0,2,2),
    sys('TextSize',8,40,11),sys('TextPrint',2,local(-5)),sys('HistorySet',1,local(-5)),
    sys('HistorySet',2,12345),sys('HistorySet',null,null),sys('TextClear',2));
  const disabled=wrapper(sys('TextFunction',3,0,0,0),sys('TextPrint',3,local(-5)),sys('HistorySet',1,local(-5)));
  const stripped=wrapper(sys('TextFunction',4,0,1,1),sys('TextPrint',4,local(-5)));
  const other=wrapper(sys('TextSize',5,33,11),sys('TextPrint',5,local(-4)),
    sys('HistorySet',1,local(-4)),sys('HistorySet',null,null));
  const message=(fn,text)=>Buffer.concat([str(text),byte(8,8,8),invoke(fn)]);
  // A plate has separate display and history strings. Resolve its parameter
  // selector and the speaker wrapper without revealing the history alias.
  const global=n=>byte(15,n,0),store=n=>byte(21,n,0),jump=(op,n)=>Buffer.concat([byte(op),integer(n)]);
  const plate=fn(2,local(-3),store(7),sys('TextClear',8),sys('TextPrint',8,global(7)));
  const check=Buffer.concat([local(-3),push(1),byte(25,34)]);
  const hidden=Buffer.concat([str('？？？'),str('内部の名前'),invoke(plate)]);
  const shown=Buffer.concat([str('陽'),push(null),invoke(plate)]);
  const fallback=at+3+check.length+5+hidden.length+5;
  const actor=fn(3,check,jump(7,fallback),hidden,jump(6,fallback+shown.length),shown,local(-4),store(9));
  const masked=fn(3,local(-4),push(1),byte(25),local(-2),invoke(actor));
  const five=fn(5,str('全員'),push(null),invoke(plate),local(-6),store(9));
  const queued=wrapper(global(18),local(-5),byte(26),store(18));
  const print=fn(0,sys('TextPrint',2,global(18)),sys('HistorySet',2,global(9)));
  const say=(speaker,voice,selector,text)=>Buffer.concat([push(voice),push(selector),push(null),invoke(speaker),
    message(queued,text),invoke(print)]);
  const entry=fn(0,message(formatted,'お[はな|花]{3}よ{0}！'),message(disabled,'[いろ|色]{5}'),
    message(stripped,'[はる|春]です{2}'),message(other,'別の引数です'),
    str('引数外の文字列'),byte(8,8,8,8),invoke(formatted),
    say(actor,22,null,'陽が話す'),say(masked,42,null,'秘密です'),say(actor,53,global(23),'条件つき'),
    push(62),byte(8,8,8,8),invoke(five),message(queued,'話す人が変わる'),invoke(print));
  const table=commands.map(([name,arity])=>Buffer.concat([byte(arity,name.length+1),Buffer.from(name),byte(0)]));
  const sample=Buffer.concat([integer(at),...data,integer(entry),Buffer.alloc(6),byte(1,0,commands.length,0),...table]);
  const source=path.join(game,'World.hcb');
  fs.writeFileSync(source,sample);
  const [{records:all}]=require('../../services/script-model.cjs').read(root,path.join(game,'game.exe'),'fvp');
  const records=all.filter(r=>r.kind!=='speaker-name');
  assert.deepEqual(records.map(r=>r.text),['お花よ！','[いろ|色]{5}','春です','別の引数です','陽が話す','秘密です','条件つき','話す人が変わる']);
  const [a,b,c,d]=records;
  assert.deepEqual(a.window,{id:'2',w:720,h:200});
  assert.deepEqual([a.size,a.color,a.voice,a.voiceOwner,a.backlog,a.read],[28,'#1022fa','000012345',undefined,true,undefined]);
  assert.deepEqual(a.readings,[{start:1,end:2,reading:'はな'}]);
  assert.deepEqual(a.controls,[{at:0,type:'clear'},{at:0,type:'cursor',x:9,y:12},
    {at:2,type:'pause',value:'300ms'},{at:3,type:'wait'},{at:4,type:'clear'}]);
  assert.deepEqual([b.size,b.backlog,b.readings,b.controls,c.readings,c.controls],
    [undefined,undefined,undefined,undefined,undefined,undefined]);
  assert.deepEqual([d.window,d.size,d.backlog,d.voice],[undefined,undefined,undefined,undefined]);
  assert.deepEqual(records.slice(4).map(r=>[r.speaker,r.voice,r.window?.id]),
    [['陽','000000022','2'],['？？？','000000042','2'],[undefined,'000000053','2'],['全員','000000062','2']]);
  assert.ok(!all.some(r=>r.text==='内部の名前'));
  assert.equal(records[5].backlog,undefined); // HistorySet(2, voice) never commits this entry.
  // Refresh of the same file uses the old live presentation and a separate cache key.
  await refresh();
  const prior=hook.scriptSync.observe('秘密です');
  assert.equal(prior.kind,'dialogue');
  assert.deepEqual([prior.speaker,prior.voice,prior.window],[undefined,undefined,undefined]);
  assert.ok(hook.scriptSync.observe('お花{3}よ{0}！'));
  assert.equal(hook.scriptSync.observe('話す人が変わる').kind,'narration');
  fs.writeFileSync(source,world);
  // Use the trial's actual dispatcher. An edge into an operand cannot name a destination.
  const corrupt=Buffer.from(world);
  assert.equal(corrupt[0xe11ba],6);
  corrupt.writeUInt32LE(0xe11bc,0xe11bb);
  const options=read(corrupt).choices[0].options;
  assert.deepEqual([options[0].target,options[0].targetKind],[undefined,undefined]);
  assert.equal(options[1].target,'sample.hcb#e2311');
}

require('./semantic-replay.cjs')('fvp',async({game,hook,refresh})=>{
  const b=Buffer.alloc(sample.size);
  for(const [at,s] of sample.slices)Buffer.from(s,'base64').copy(b,at);
  fs.writeFileSync(path.join(game,'World.hcb'),b);
  await refresh(seed('irotoridori-no-sekai'));
  const speech='――皆さん、席についてください';
  hook.emitSource(speech,'live','FVP',1);
  assert.equal(hook.state.hookScriptFields?.speaker,'担任教師');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[speech,'dialogue','担任教師']);
  assert.equal(hook.scriptSync.observe('担任教師').kind,'speaker-name');
  const spoken=hook.scriptSync.observe('「違います！」');
  assert.deepEqual([spoken.kind,spoken.voice],['dialogue','002002490']);
  assert.equal(hook.scriptSync.observe('澪は小走りに厨房へと。').kind,'narration');
  const ruby=hook.scriptSync.observe('涼風に舞い、');
  assert.deepEqual(ruby.readings,[{start:0,end:2,reading:'すずかぜ'}]);
  assert.equal(hook.scriptSync.choiceGroup(['加奈','澪']).options[0].targetKind,'byte');
  assert.deepEqual(hook.scriptSync.choiceGroup(['加奈','澪']).options.map(o=>[o.text,o.target]),[
    ['加奈','World.hcb#e11fe'],['澪','World.hcb#e2311'],['つかさ','World.hcb#e3192'],['あゆむ','World.hcb#e83bd']]);
  await verifyFormatter(game,b,hook,refresh);
  // A packaged translation belongs to the existing paired reader.
  fs.writeFileSync(path.join(game,'cnpack'),Buffer.alloc(4));
  for(const slug of ['irotoridori-no-hikari-hd','irotoridori-no-hikari-chs','irotoridori-no-sekai']) {
    await refresh(seed(slug));assert.equal(hook.scriptSync,null);
    hook.emitSource(speech,'live','FVP',2);assert.equal(hook.state.hookSource,speech);
  }
}).catch(e=>{console.error(e);process.exitCode=1;});
