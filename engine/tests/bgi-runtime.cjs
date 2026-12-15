// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {profileFor} = require('../../core/profiles/index.cjs');
const {HookNative} = require('../../core/hook-native.cjs');
const {bind} = require('../../services/script-model.cjs');
const {executable} = require('../../services/original-engines/rust-reader.cjs');

// A record menu has four stores per option. The ID and two button coordinates
// are not captions, and a record is not a choice until select consumes its array.
function verifyRecordMenus(root) {
  const {framed}=require('../../services/original-engines/rust-reader.cjs');
  const {ScriptLineSync}=require('../../core/script-line-sync.cjs');
  const {sjis,u32}=require('../../validation/helpers/engine-fixtures-f4a.cjs');
  function scene(name) {
    const code=[],pool=[],refs=[],base=0x90;
    function ref(text){refs.push(code.length);pool.push(sjis(text+'\0'));code.push(0);}
    function source(){if(name!=='direct'){code.push(0x7f);ref('scene.bss');code.push(0x168);}}
    function body(text){code.push(0,1,0,1,0,0,0,0,3);ref(text);code.push(0x140);}
    body('どこに行こうか？');
    const gate=code.length+3;
    if(name==='gated'||name==='branch')code.push(0,1,1,0,0x19,0);
    if(name==='before'||name==='pause')code.push(0x164);
    if(name!=='branch'){
      const labels=name==='single'?['森へ行く']:['森へ行く','湖へ行く'];
      for(const [i,label] of labels.entries()){
        const fields=['area'+(name==='same-id'?0:i),80,100+80*i,label];
        for(const [j,value] of fields.entries()){
          source();
          code.push(2,name==='other-array'&&i&&j===2?base+4:base,0,name==='gap'&&i?2:i,0,
            name==='stride'?12:16,0x22,0x20,0,name==='offset'&&j===3?8:4*j,0x20);
          if(typeof value==='string'){
            if(name==='bad-ref'&&j===3)code.push(3,0xffffffff);
            else{code.push(3);ref(name==='empty'&&i&&j===3?'':value);}
          }else code.push(name==='variable'&&j===1?2:0,value);
          code.push(9,2);
        }
      }
      source();
      if(!['before','pause','no-setup'].includes(name)){code.push(0x164);source();}
      if(name==='pause'){code.push(0x151);source();}
      else if(name!=='direct'){code.push(0,1,0x16c);source();}
      if(name==='interrupted')body('途中の台詞');
      if(name==='assign')code.push(2,8);
      code.push(2,name==='wrong-base'?base+4:base,0,name==='count'?3:labels.length,name==='chapter'?0x169:0x168);
      if(name==='assign')code.push(9,2);
      else if(name==='direct')code.push(0,0,0x30,1,code.length*4+28+44,0x19,0);
      else if(name!=='unused')code.push(2,12,10,2);
      if(name==='gated')code[gate]=code.length*4;
    }
    body('進んだ。');
    if(name==='branch')code[gate]=code.length*4;
    code.push(0x11);
    const head=Buffer.alloc(32);head.write('BurikoCompiledScriptVer1.00');head.writeUInt32LE(4,28);
    let addr=code.length*4;
    for(const [i,at] of refs.entries()){code[at]=addr;addr+=pool[i].length;}
    return Buffer.concat([head,...code.map(u32),...pool]);
  }
  const valid=['local','direct','assign','before','pause','gated'];
  const invalid=['chapter','stride','offset','other-array','gap','same-id','variable','bad-ref',
    'empty','interrupted','wrong-base','count','unused','single','no-setup','branch'];
  for(const mode of ['bgi','bgi-fields']){
    const rows=framed(root,mode,[...valid,...invalid].map(name=>({name,read:()=>scene(name)})));
    assert.deepEqual(rows.map(s=>s.name),[...valid,...invalid]);
    for(const s of rows){
      if(invalid.includes(s.name)){
        assert.deepEqual(s.choices,[],s.name);
        assert.equal(s.records.at(-1).text,'進んだ。');
        continue;
      }
      assert.deepEqual(s.records.map(r=>r.text),['どこに行こうか？','森へ行く','湖へ行く','進んだ。'],s.name);
      assert.deepEqual(s.choices.map(g=>g.after),[0]);
      assert.ok(s.choices[0].options.every(o=>!o.target));
      const sync=new ScriptLineSync([s]);
      sync.observe('どこに行こうか？');
      assert.equal(sync.choiceGroup(['area0']),null);
      assert.deepEqual(sync.choiceGroup(['森へ行く']).options.map(o=>o.text),
        s.name==='gated'?['森へ行く']:['森へ行く','湖へ行く']);
    }
  }
}

// Original code and string offsets in aiy00060, SHA-256
// 5a2e135ef62e6f4ce5ab2281afae1a3ade0c4666aa2391932cb8a5e2092a5e80.
// Three short message sites, their callable voice wrapper and one two-way choice.
// Unrelated instructions, debug source paths and string-pool entries are zeroed.
// The replay fixture keeps the original 0x160 menu but removes both
// branches. Fill a short section of that padding with synthetic dispatches.
function verifyMenuTargets(root,data) {
  verifyRecordMenus(root);
  const {framed}=require('../../services/original-engines/rust-reader.cjs');
  const start=0x85f0+4, base=28+data.readUInt32LE(28);
  assert.equal(data.readUInt32LE(base+start-4),0x160);
  const scenes=[], expected=[];
  for(const variant of ['direct','work','different-work','different-slot','duplicate','inside','wrong-condition','past-code']){
    const pc=()=>start+words.length*4;
    const words=[], offsets=[], name='menu-'+variant;
    if(variant==='work'||variant==='different-work'){
      words.push(0,9,0xe0,0x7f,0,1);
      words.push(1,pc()+12,0x18,0x7f,0,2,0,variant==='work'?9:10,0xe1);
    }
    words.push(2,12,0x0a,2,0x7f,0,3);
    for(const ordinal of [1,0]){
      const slot=variant==='different-slot'&&!ordinal?16:12;
      const miss=words.length+8;
      words.push(0,variant==='duplicate'?1:ordinal,2,slot,8,2,0x30,1,0,0x19,variant==='wrong-condition'?1:0);
      offsets[ordinal]=name+'@'+pc().toString(16);
      words.push(0x7f,0,4,0,1);
      words[miss]=variant==='inside'?pc()-4:variant==='past-code'?0x18000:pc();
    }
    const copy=Buffer.from(data);
    words.forEach((v,i)=>copy.writeUInt32LE(v,base+start+i*4));
    scenes.push({name,read:()=>copy});
    expected.push(variant==='direct'||variant==='work'?offsets.map(v=>[v,'byte']):[[undefined,undefined],[undefined,undefined]]);
  }
  const actual=framed(root,'bgi',scenes).map(scene=>scene.choices[0].options.map(o=>[o.target,o.targetKind]));
  assert.deepEqual(actual,expected);
}

// Independently assembled compact VM registrations. A service's argument
// checks must actually reference the right labels, not just share their pool.
function programs(services, fault='') {
  const {sjis,u16,u32}=require('../../validation/helpers/engine-fixtures-f4a.cjs');
  const bytes=[], refs=[], labels=new Map(), strings=new Map();
  function rel(op,key){refs.push([bytes.length,key]);bytes.push(op,0,0);}
  function literal(s){strings.set(s,sjis(s+'\0'));rel(5,s);}
  bytes.push(0x10,0,0,0x20,0x11);
  for(const id of services){
    bytes.push(2,...u32(0x600),1,...u16(id),0,2,0x29,0x20);
    rel(6,id);bytes.push(9,2);
  }
  bytes.push(0x17);
  for(const id of services){
    const frame=id===0x1a5?4:id===0x1a8?16:12, done='end'+id;
    labels.set(id,bytes.length);
    bytes.push(0x10,0,frame,0x20,0x11);
    const args=id===0x1a5?[null]:id===0x1a8?[['チャンネル番号',0,8],null,['ボリューム',0,129]]:
      id===0x14c?[['フォント番号',0,2],['フォントサイズ',8,201],['フォントの太さ',0,2]]:
      ['赤','緑','青'].map(c=>['モノローグカラー（'+c+'）',0,256]);
    for(const [n,arg] of args.entries()){
      bytes.push(2,...u32(arg?0x100:0x104),8,2,0x16,4,...u16(frame-4*n),10,2);
    }
    for(const [n,arg] of args.entries()){
      if(!arg)continue;
      const [label,min,limit]=arg;
      bytes.push(4,...u16(frame-4*n),8,2,0,min,1,...u16(limit));
      literal(fault==='wrong-label'&&id===0x14c&&n===1?'音量':label);
      bytes.push(2,...u32(0x108),8,2,0x16);
      rel(6,fault==='jump'&&id===0x14c&&n===0?id:done);
      bytes.push(0x15,1);
    }
    if(id===0x1a5){
      literal(fault==='se'?'data03xxx.arc':'data04xxx.arc');
      bytes.push(4,4,0,8,2,2,...u32(0x80),8,2,0x16);rel(6,done);bytes.push(0x15,1);
      bytes.push(0,0,4,fault==='slot'?8:4,0,8,2,1,128,0);
      rel(6,'sub');bytes.push(0x16);
    }else if(id===0x14e){
      bytes.push(2,...u32(0x800),2,...u32(0x400),0x20);
      bytes.push(4,12,0,8,2,0,fault==='order'?8:16,0x29,4,8,0,8,2,0,8,0x29,0x26,4,4,0,8,2,0x26,9,2);
    }else if(id===0x1a8){
      bytes.push(4,4,0,4,8,0,8,2,1,128,0,4,12,0,8,2);
      rel(6,'sub');bytes.push(0x16);rel(6,done);bytes.push(0x15,1);
      literal(fault==='se'?'data03xxx.arc':'data04xxx.arc');
      bytes.push(4,12,0,8,2,2,...u32(0x80),8,2,0x16);rel(6,done);bytes.push(0x15,1);
      for(const offset of [16,12,8])bytes.push(4,offset,0,8,2);
      rel(6,'sub');bytes.push(0x16);
    }else{
      bytes.push(2,...u32(0x400),8,2,1,...u16(128),0,78,0x20,8,1,4,8,0,8,2);
      const prop=[2,...u32(0x800),2,...u32(0x300),0x20];
      bytes.push(...prop,0,3,0x20,8,1,4,fault==='wrong-weight'?8:4,0,8,2);
      bytes.push(...prop,0,6,0x20,8,0,0,0,0x91,0x88);
    }
    labels.set(done,bytes.length);
    bytes.push(0,0,0x10,0,frame,0x21,0x11,0x17);
  }
  labels.set('sub',bytes.length);bytes.push(0x17);
  strings.set('フォントサイズ',sjis('フォントサイズ\0'));
  for(const [key,buf] of strings){labels.set(key,bytes.length);bytes.push(...buf);}
  const code=Buffer.from(bytes);
  for(const [at,key] of refs)code.writeInt16LE(labels.get(key)-at,at+1);
  return Buffer.concat([u32(16),u32(code.length),Buffer.alloc(8),code]);
}

function archive(entries) {
  const head=Buffer.alloc(16+32*entries.length);
  head.write('PackFile    ');head.writeUInt32LE(entries.length,12);
  let offset=0;
  for(const [n,[name,bytes]] of entries.entries()){
    const at=16+32*n;head.write(name,at);head.writeUInt32LE(offset,at+16);
    head.writeUInt32LE(bytes.length,at+20);offset+=bytes.length;
  }
  return Buffer.concat([head,...entries.map(e=>e[1])]);
}

function directVoice(root){
  const gv=require('../../services/game-voice.cjs'), bgi=require('../../services/original-engines/bgi.cjs');
  const {sjis,u32}=require('../../validation/helpers/engine-fixtures-f4a.cjs');
  const game=path.join(root,'direct'), system=path.join(game,'sysprg.arc');
  fs.mkdirSync(game);
  const words=[],pool=[],refs=[];
  function str(text){refs.push(words.length+1);words.push(3,0);pool.push(sjis(text+'\0'));}
  function say(name,text,wait,interrupt=false){
    if(name){str(name);words.push(0x1a5);}
    if(interrupt)words.push(0,1,0x110);
    words.push(0,wait,0,wait,0,0,0,0);str(text);words.push(0x140);
  }
  say('first','「青い',0);
  say('second','空の',0);
  say(null,'下で」',1);
  say('first','別の画面',1,true);
  say('lost','声のない文',1);
  const head=Buffer.alloc(32);head.write('BurikoCompiledScriptVer1.00');head.writeUInt32LE(4,28);
  let at=words.length*4;
  for(const [i,n] of refs.entries()){words[n]=at;at+=pool[i].length;}
  const script=Buffer.concat([head,...words.map(u32),...pool]);
  fs.writeFileSync(path.join(game,'data01000.arc'),archive([['scene',script]]));
  const records=()=>bgi.semanticScenes(game,root,{fields:true})[0].records;
  for(const fault of ['se','slot','']){
    fs.writeFileSync(system,archive([['scrsnd._bp',programs([0x1a5],fault)]]));
    const rows=records();
    assert.deepEqual(rows.map(r=>r.voice),fault?Array(5).fill(undefined):['first','second',undefined,undefined,'lost']);
    if(!fault)assert.deepEqual(rows[0].voiceTracks,[{voice:'first',channel:0}]);
  }
  const fsb=require('../../services/original-engines/fsb5.cjs');
  const table=require('node:zlib').inflateRawSync(fs.readFileSync(path.join(__dirname,'../../services/original-engines/fsb-vorbis-setups.bin')));
  const crc=table.readUInt32LE(0),setup=fsb.setupFor(crc);
  const block=fsb.modeFlags(setup,2)[0]?2048:256;
  function clip(text){
    const packet=Buffer.from('\0'+text),body=Buffer.concat([Buffer.from([packet.length,0]),packet]);
    const data=fsb.toOgg({channels:2,rate:44100,crc,samples:block-8,data:Buffer.concat([body,body,body])});
    const header=Buffer.alloc(64);header.writeUInt32LE(64);header.write('bw  ',4);header.writeUInt32LE(data.length,8);
    return Buffer.concat([header,data]);
  }
  const a=clip('a-voice'),b=clip('b-voice');
  fs.writeFileSync(path.join(game,'data04000.arc'),archive([['first',a],['second',b],['lost',a.subarray(0,a.length-1)],['conflict',a]]));
  fs.writeFileSync(path.join(game,'data04001.arc'),archive([['first',a],['conflict',b]]));
  fs.writeFileSync(path.join(game,'data03000.arc'),archive([['lost',b]]));
  assert.deepEqual(gv.gameDir(game),{dir:game,engine:'bgi'});
  assert.equal(gv.catalog(game).get('conflict'),null);
  assert.equal(gv.scan(root,game).engine,'bgi');
  assert.deepEqual(gv.find(root,'「青い').data,a.subarray(64));
  const whole=gv.find(root,'「青い空の下で」');
  assert.equal(whole.mime,'audio/ogg');
  assert.ok(whole.data.indexOf('a-voice')>0&&whole.data.indexOf('b-voice')>whole.data.indexOf('a-voice'));
  assert.equal(whole.data.readBigInt64LE(whole.data.lastIndexOf('OggS')+6),BigInt(5*block/2));
  assert.throws(()=>fsb.modeFlags(setup.subarray(0,12),2),/VORBIS_EOF/);
  assert.equal(gv.find(root,'別の画面'),null);
  assert.equal(gv.find(root,'声のない文'),null);
  gv._reset();
}

function fieldScript(){
  const {sjis,u32}=require('../../validation/helpers/engine-fixtures-f4a.cjs');
  const code=[],pool=[],refs=[];
  function str(s){refs.push(code.length+1);code.push(3,0);pool.push(sjis(s+'\0'));}
  function message(text,name){
    code.push(0,1,0,1,0,0);
    if(name)str(name);else code.push(0,0);
    str(text);code.push(0x140);
  }
  code.push(0,0x56,0,0x34,0,0x12,0x14e, 0,0,0,32,0,1,0x14c);
  message('<ruby 星,ほし>☆<B><C AAbbCC>星</c></b><cr><t 2><Rひかり>光</r>星');
  code.push(0,255,0,0,0,255,0x14e);
  code.push(0,128);str('a01');code.push(0,3,0x1a8);
  message('「本当？」','？？？');
  for(const [channel,name] of [[1,'b01'],[3,'c02']]){
    code.push(0,128);str(name);code.push(0,channel,0x1a8);
  }
  message('「一緒に」','二人');
  code.push(0,128);str('before');code.push(0,4,0x1a8,0,1,0x110);
  message('別の場面');
  code.push(0,128);str('bad');code.push(0,8,0x1a8);
  message('別の声');
  const head=Buffer.alloc(32);head.write('BurikoCompiledScriptVer1.00');head.writeUInt32LE(4,28);
  let addr=code.length*4;
  for(const [n,at] of refs.entries()){code[at]=addr;addr+=pool[n].length;}
  return Buffer.concat([head,...code.map(u32),...pool]);
}

// Log requests have text and an optional name, but no message display.
// The companion window must read the ring that the message routine fills.
function historyPrograms(fault=''){
  const {u16,u32}=require('../../validation/helpers/engine-fixtures-f4a.cjs');
  const program=bytes=>Buffer.concat([u32(16),u32(bytes.length),Buffer.alloc(8),Buffer.from(bytes)]);
  const p=[],rel=[],labels=new Map();
  function address(key){rel.push([p.length,key]);p.push(6,0,0);}
  function mark(key){labels.set(key,p.length);}
  const push=x=>[2,...u32(x)],short=x=>[1,...u16(x)],local=x=>[4,x,0,8,2];
  const base=0x12000,record=0x3500,snapshot=0x24000,ring=444,size=2048;
  p.push(0x10,0,0,0x20,0x11,...push(0x2000),...short(0x143),0,2,0x29,0x20);
  address('dispatch');p.push(9,2,0x17);
  mark('dispatch');p.push(0x10,0,8,0x20,0x11);
  mark('retry');p.push(...push(0xa00),8,2);address('begin');p.push(0x15,1,...short(0x300),8,2);
  address('begin');p.push(0x15,0,0x80,0x5f);address('retry');p.push(0x14);
  mark('begin');p.push(...push(snapshot),...push(base),...push(0x5000),0x60,...push(0xa04),0,1,9,2);
  for(const slot of [8,4])p.push(...push(0x4000),8,2,0x16,4,slot,0,10,2);
  p.push(...local(8),...local(4),0,1,0,fault==='disabled'?0:1);address('record');
  p.push(0x16,0,0,0x10,0,8,0x21,0x11,0x17);
  mark('record');p.push(0x10,0,84,0x20,0x11);
  for(const slot of [72,76,80,84])p.push(4,slot,0,10,2);
  for(const slot of [84,fault==='wrong-text'?72:80]){
    p.push(...push(base),...push(record),0x20,...short(1808),0x20,...local(60),0x20,...local(slot),0x6a,...local(slot),0x68);
  }
  p.push(...push(snapshot),...push(record),0x20,...push(base),...push(record),0x20,...short(size),0x60);
  p.push(...short(ring),8,2,...push(snapshot),0x80,0x9c,0x10,0,84,0x21,0x11,0x17);
  for(const [at,key] of rel)p.splice(at+1,2,...u16((labels.get(key)-at)&0xffff));
  const reader=[0x10,0,8,0x20,0x11,4,8,0,...short(ring),8,2,0x80,0x9a,
    ...local(8),...short(fault==='other-ring'?ring+4:ring),8,2,...local(4),0x80,0x9d,0x17];
  const log=[0x10,0,8,0x20,0x11,...push(snapshot),...push(base),...push(record),0x20,...short(size),0x60,
    4,4,0,...short(ring),8,2,0x80,0x9a,6,5,0,fault==='dead'?0x17:0x16,0x17,...reader];
  return [['scrmsg._bp',program(p)],['logwnd._bp',program(log)],['scrsnd._bp',programs([0x1a8])]];
}

function logScript(){
  const {sjis,u32}=require('../../validation/helpers/engine-fixtures-f4a.cjs');
  const words=[],strings=[],refs=[];
  const str=s=>{refs.push(words.length+1);strings.push(sjis(s+'\0'));words.push(3,0);};
  function body(s){words.push(0,1,0,1,0,0,0,0);str(s);words.push(0x140);}
  body('始まり');
  words.push(0,120);str('hist01');words.push(0,2,0x1a8);
  str('歴史の本文');str('記録の人');words.push(0x143);
  words.push(2,16,0,0,0,4,0x22,0x20);str('進む');words.push(9,2,2,16,0,1,0x160);
  str('次の記録');words.push(0,0,0x143);
  body('次の地の文');
  // The old wrapper heuristic accepts this direct call. A proven service
  // must not carry it across a log request or a malformed message frame.
  const wrappers=[];
  for(const withLog of [true,false]){
    str('orphan');words.push(1);wrappers.push(words.length);words.push(0,0x1a);
    if(withLog){str('中間記録');words.push(0,0,0x143);body('別の本文');}
    else{words.push(0,0);str('短い引数');words.push(0x140);}
  }
  const pc=words.length*4,exit=pc+24*4;
  for(const i of wrappers)words[i]=pc;
  words.push(0x10,0,8,0x20,0x11,2,4,10,2,1,exit,0x1e,0,128,2,4,8,2,0,0,0x1a8,1,exit,0x18,0x1f,0x10,0,8,0x21,0x11,0x1b);
  const head=Buffer.alloc(32);head.write('BurikoCompiledScriptVer1.00');head.writeUInt32LE(4,28);
  let at=words.length*4;
  for(const [i,n] of refs.entries()){words[n]=at;at+=strings[i].length;}
  return Buffer.concat([head,...words.map(u32),...strings]);
}

function verifyHistory(root){
  const bgi=require('../../services/original-engines/bgi.cjs'),{read}=require('../../services/script-model.cjs');
  const {isBody}=require('../../core/script-line-sync.cjs');
  const game=path.join(root,'history'),exe=path.join(game,'BGI.exe'),system=path.join(game,'sysprg.arc');
  fs.mkdirSync(game);
  fs.writeFileSync(path.join(game,'data01000.arc'),archive([['scene',logScript()]]));
  const live=bgi.semanticScenes(game,root)[0];
  assert.equal(live.records.find(r=>r.text==='別の本文').voice,'orphan');
  assert.equal(live.records.find(r=>r.text==='短い引数').voice,'orphan');
  fs.writeFileSync(system,archive(historyPrograms()));
  const enhanced=read(root,exe,'bgi')[0],rows=enhanced.records;
  const logs=rows.filter(r=>r.role==='history');
  assert.equal(logs.length,3,'log requests are retained independently of game dialogue');
  assert.deepEqual(rows.map(r=>r.text),['始まり','歴史の本文','進む','次の記録','次の地の文','中間記録','別の本文','短い引数']);
  assert.deepEqual(rows.map(r=>r.index),rows.map((_,i)=>i));
  assert.deepEqual(rows.filter(isBody).map(r=>r.id),live.records.filter(isBody).map(r=>r.id));
  assert.deepEqual(rows.filter(isBody).map(r=>r.voice),[undefined,undefined,undefined,undefined]);
  assert.equal(rows.some(r=>r.kind==='speaker-name'||r.text==='記録の人'),false);
  for(const r of logs){
    assert.equal(r.kind,'system');assert.equal(isBody(r),false);
    assert.equal(r.backlog,undefined);
  }
  assert.deepEqual([logs[0].speaker,logs[0].voice,logs[1].speaker],['記録の人','hist01',undefined]);
  assert.deepEqual(logs[0].voiceTracks,[{voice:'hist01',channel:2}]);
  assert.deepEqual(logs[2].voiceTracks,[{voice:'orphan',channel:0}]);
  assert.equal(enhanced.choices[0].after,1);
  assert.equal(live.choices[0].after,0);
  assert.deepEqual(bgi.semanticScenes(game,root)[0],live);
  const window=path.join(game,'logwnd._bp');
  fs.writeFileSync(window,Buffer.from('replacement'));
  const unknownWindow=read(root,exe,'bgi')[0];
  assert.equal(unknownWindow.records.some(r=>r.role==='history'||r.voice==='orphan'),false);
  fs.unlinkSync(window);
  for(const fault of ['other-ring','disabled','wrong-text','dead','missing-window']){
    let entries=historyPrograms(fault);
    if(fault==='missing-window')entries=entries.filter(e=>e[0]!=='logwnd._bp');
    fs.writeFileSync(system,archive(entries));
    const partial=bgi.semanticScenes(game,root,{fields:true})[0];
    assert.equal(partial.records.some(r=>r.role==='history'||r.voice==='orphan'),false,fault);
    assert.equal(partial.choices[0].after,0);
  }
}

async function verifyFields(root) {
  const bgi=require('../../services/original-engines/bgi.cjs');
  const {read}=require('../../services/script-model.cjs');
  const game=path.join(root,'fields'),exe=path.join(game,'BGI.exe'),system=path.join(game,'sysprg.arc');
  fs.mkdirSync(game);
  fs.writeFileSync(path.join(game,'data01000.arc'),archive([['scene',fieldScript()]]));
  const offline=()=>read(root,exe,'bgi')[0].records.filter(r=>r.kind!=='speaker-name');
  const first=offline()[0];
  assert.equal(first.text,'☆星光星');
  assert.deepEqual(first.readings,[{start:1,end:2,reading:'ほし'},{start:2,end:3,reading:'ひかり'},{start:3,end:4,reading:'ほし'}]);
  assert.deepEqual(first.colors,[{start:1,end:2,color:'#aabbcc'}]);
  assert.deepEqual(first.effects,[{start:1,end:2,type:'bold',value:'true'}]);
  assert.deepEqual(first.controls,[{at:2,type:'cursor',value:'left'},{at:2,type:'delay',value:'2'}]);
  assert.equal(first.size,undefined);
  assert.equal(first.color,undefined);
  const live=bgi.semanticScenes(game,root);
  assert.match(live[0].records[0].text,/^<ruby /);
  const before=bgi.semanticSources(game,root);
  const msg=programs([0x14c,0x14e]),snd=programs([0x1a8]);
  fs.writeFileSync(system,archive([['scrmsg._bp',msg],['scrsnd._bp',snd]]));
  assert.deepEqual(bgi.semanticSources(game,root),before);
  assert.deepEqual(bgi.semanticSources(game,root,{fields:true}),[...before,system]);
  const [narration,spoken,together,separate,bad]=offline();
  assert.deepEqual([narration.size,narration.color],[32,'#123456']);
  assert.deepEqual(narration.effects.map(({start,end,type,value})=>[start,end,type,value]),[
    [0,1,'bold','false'],[1,2,'bold','true'],[2,4,'bold','false']]);
  assert.deepEqual([spoken.speaker,spoken.voice,spoken.voiceOwner,spoken.color,spoken.size],['？？？','a01',undefined,undefined,undefined]);
  assert.deepEqual(spoken.voiceTracks,[{voice:'a01',channel:3}]);
  assert.deepEqual(together.voiceTracks,[{voice:'b01',channel:1},{voice:'c02',channel:3}]);
  for(const row of [together,separate,bad])assert.equal(row.voice,undefined);
  assert.equal(separate.voiceTracks,undefined);
  assert.equal(bad.voiceTracks,undefined);
  assert.deepEqual(bgi.semanticScenes(game,root),live);
  const hook=new HookNative({native:path.join(root,'native'),hook:root,logs:root},()=>{},()=>{});
  clearInterval(hook.timer);hook.trace=()=>{};
  await bind(hook,root,exe,profileFor({engine:'Ethornell'}),true);
  assert.equal(hook.scriptSync.observe('「本当？」').voiceTracks,undefined);
  assert.deepEqual(offline()[1].voiceTracks,[{voice:'a01',channel:3}]);
  const loose=path.join(game,'scrmsg._bp');
  fs.writeFileSync(loose,Buffer.from('unknown program'));
  assert.equal(offline()[0].color,undefined);
  assert.deepEqual(offline()[1].voiceTracks,[{voice:'a01',channel:3}]);
  assert.deepEqual(bgi.semanticSources(game,root),before);
  fs.unlinkSync(loose);
  assert.equal(offline()[0].color,'#123456');
  const {verifiedPrograms}=require('../../services/original-engines/bgi-services.cjs');
  function verify(rows){return verifiedPrograms([system],()=>rows.map(([name,data])=>({name,data})),bgi.dsc);}
  for(const fault of ['wrong-label','jump','wrong-weight']){
    assert.equal(verify([['scrmsg._bp',programs([0x14c,0x14e],fault)]]),4);
  }
  assert.equal(verify([['scrmsg._bp',programs([0x14c,0x14e],'order')]]),2);
  assert.equal(verify([['scrsnd._bp',programs([0x1a8],'se')]]),0);
  assert.equal(verify([['scrsnd._bp',snd],['scrsnd._bp',snd]]),0);
  assert.equal(verify([['scrmsg._bp',programs([0x14c,0x14c])]]),0);
  const oversized=Buffer.alloc(0x220);
  oversized.write('DSC FORMAT 1.00');oversized.writeUInt32LE(0xffffffff,0x14);
  assert.equal(verify([['scrmsg._bp',oversized]]),0);
  fs.writeFileSync(system,archive([['scrmsg._bp',msg.subarray(0,32)]]));
  const changed=offline();
  assert.equal(changed[0].size,undefined);
  assert.equal(changed[1].voiceTracks,undefined);
  assert.deepEqual(bgi.semanticScenes(game,root),live);
}

async function replay() {
  const profile=profileFor({engine:'Ethornell'});
  assert.equal(profile.source.scriptSemantics,true);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bgi-model-'));
  try {
    const native=path.join(root,'native'), game=path.join(root,'trial'), exe=path.join(game,'BGI.exe');
    fs.mkdirSync(native);fs.mkdirSync(game);
    fs.copyFileSync(process.env.TEST_ENGINE,executable(root));
    const data=require('node:zlib').gunzipSync(fs.readFileSync(path.join(__dirname,'bgi-eustia.gz')));
    verifyHistory(root);
    await verifyFields(root);
    directVoice(root);
    verifyMenuTargets(root,data);
    const header=Buffer.alloc(48);
    header.write('PackFile    ');header.writeUInt32LE(1,12);header.write('aiy00060',16);header.writeUInt32LE(data.length,36);
    fs.writeFileSync(path.join(game,'data01000.arc'),Buffer.concat([header,data]));
    const hook=new HookNative({native,hook:root,logs:root},()=>{},()=>{});
    clearInterval(hook.timer);hook.trace=()=>{};
    await bind(hook,root,exe,profile,true);
    const text='「んん～、よく寝ました」';
    hook.emitSource(text,'live','BGI',1);
    assert.equal(hook.state.hookScriptFields?.voice,'aiy010000710');
    assert.equal(hook.state.hookScriptFields.read,'unknown');
    assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[text,'dialogue','少女']);
    assert.equal(hook.scriptSync.observe(text).voice,'aiy010000710');
    assert.equal(hook.scriptSync.observe('少女').kind,'speaker-name');
    assert.equal(hook.scriptSync.observe('少女が目を覚ましたのは、昼前だった。').kind,'narration');
    const ruby=hook.scriptSync.observe('訝しみつつも穏やかな笑顔で応じた。');
    assert.deepEqual(ruby.readings,[{start:0,end:1,reading:'いぶか'}]);
    assert.ok(hook.state.hookScriptId.startsWith('aiy00060@'));
    assert.deepEqual(hook.scriptSync.choiceGroup(['機嫌を取る']).options.map(o=>o.text),['機嫌を取る','機嫌を取らない']);
    assert.equal(hook.semanticTranslation('aiy010000710'),false);
    fs.writeFileSync(path.join(game,'aiy00060'),data);
    for(const slug of ['subahibi','aiyoku-no-eustia']){
      const seed=require('../../The Seed/bgi/'+slug+'/game.json');
      const previous=profileFor({engine:'BGI',exe,exeSha256:seed.builds[0],title:seed.match.titles[0]});
      assert.equal(previous.gameKey,slug);
      await bind(hook,root,exe,previous);
      assert.equal(hook.scriptSync,null);
      hook.emitSource('差し替えた場面','live','BGI',2);
      assert.equal(hook.state.hookSource,'差し替えた場面');
    }
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}
// The retail release of the same work: its voice routine checks the voice switches first and plays its last parameter (frame
// 0x20, the string at 0x1c) about sixty words in; the trial's routine above has one parameter. The words are the routine's
// own instructions (debug-line markers left out); the three strings are the first voiced line of aiy00060.
async function retailVoice() {
  const profile=profileFor({engine:'Ethornell'});
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bgi-retail-'));
  try {
    const native=path.join(root,'native'), game=path.join(root,'retail'), exe=path.join(game,'BGI.exe');
    fs.mkdirSync(native);fs.mkdirSync(game);
    fs.copyFileSync(process.env.TEST_ENGINE,executable(root));
    const routine=[0x10,0,0x20,0x20,0x11, 2,0x1c,0xa,2,1,0xfff0,0x1e, 2,8,2,0x18,9,2, 0,2,0,3,2,0x1c,8,2,2,8,8,2,0x99,
      2,4,2,8,8,2,0xa8,9,2, 0,0x80,2,0x1c,8,2,0,0,0x1a8, 0x1f,0x10,0,0x20,0x21,0x11,0x1b];
    const voice=Buffer.from('aiy010000710\0','latin1');
    const name=Buffer.from([0x8f,0xad,0x8f,0x97,0]);                                   // 少女
    const text=Buffer.from([0x81,0x75,0x82,0xf1,0x82,0xf1,0x81,0x60,0x81,0x41,0x82,0xe6,0x82,0xad,0x90,0x51,0x82,0xdc,0x82,0xb5,0x82,0xbd,0x81,0x76,0]); // 「んん～、よく寝ました」
    const site=routine.length*4, pool=site+11*4, v=pool, n=v+voice.length, t=n+name.length;
    const code=Buffer.alloc(pool);
    [...routine, 3,v,1,0,0x1a, 3,n,3,t,0x140, 0x1f].forEach((w,i)=>code.writeUInt32LE(w,i*4));
    const head=Buffer.alloc(32);head.write('BurikoCompiledScriptVer1.00');head.writeUInt32LE(4,28);
    const data=Buffer.concat([head,code,voice,name,text]);
    const header=Buffer.alloc(48);
    header.write('PackFile    ');header.writeUInt32LE(1,12);header.write('aiy00060',16);header.writeUInt32LE(data.length,36);
    fs.writeFileSync(path.join(game,'data01000.arc'),Buffer.concat([header,data]));
    const hook=new HookNative({native,hook:root,logs:root},()=>{},()=>{});
    clearInterval(hook.timer);hook.trace=()=>{};
    await bind(hook,root,exe,profile,true);
    const line=hook.scriptSync.observe('「んん～、よく寝ました」');
    assert.equal(line.kind,'dialogue');
    assert.equal(line.voice,'aiy010000710','the retail voice routine: the line keeps the voice played before it');
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}
replay().then(retailVoice).catch(e=>{console.error(e);process.exitCode=1;});
