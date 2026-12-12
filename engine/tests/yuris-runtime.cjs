// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {HookNative} = require('../../core/hook-native.cjs');
const {profileFor} = require('../../core/profiles/index.cjs');
const {bind} = require('../../services/script-model.cjs');

// Synthetic ERIS library and compiled scenario. Deliberately use a different
// command order, variable allocation and lookup table than the shipped game.
function erisArchive(fault) {
  const {sjis}=require('../../validation/helpers/engine-fixtures.cjs');
  const u16=n=>Buffer.from([n&255,n>>8]),u32=n=>Buffer.concat([u16(n),u16(n>>>16)]);
  const header=(magic,n,size)=>{const b=Buffer.alloc(size);b.write(magic);b.writeUInt32LE(450,4);b.writeUInt32LE(n,8);return b;};
  const token=(tag,b=Buffer.alloc(0))=>Buffer.concat([Buffer.from(tag),u16(b.length),b]);
  const op=t=>token(t,t===')'?Buffer.from([0]):undefined),num=i=>token('B',Buffer.from([i]));
  const ref=(prefix,i)=>token(prefix[0],Buffer.concat([Buffer.from(prefix[1]),u16(i)]));
  const int=i=>ref('H@',i),str=i=>ref('H$',i),lit=s=>token('M',sjis('"'+s+'"'));
  const at=(key,id,index)=>Buffer.concat([ref('V'+key,id),index,op(')')]);
  const arg=(kind,data,id=0)=>({kind,data,id}),word=s=>emit('WORD',arg(0,sjis(s)));
  const jump=n=>({kind:0,id:0,jump:n}),commands=[],programs=[],labels=[];
  let code=[];
  function emit(name,...args) {
    if(!commands.includes(name))commands.push(name);
    code.push({name,args});
  }
  const call=(name,...args)=>emit('GOSUB',arg(3,lit(name)),...args);
  const set=(name,type,a,b)=>emit(name,arg(type,a),arg(type,b));
  const label=name=>labels.push([name,code.length,programs.length]);
  const available=id=>Buffer.concat([str(id),lit(''),op('!')]);
  function branch(test,yes,no) {
    const alt=jump(0),end=jump(0);
    emit('IF',arg(1,test),alt,end);
    yes();
    if(no){emit('IFBLEND');alt.jump=code.length;no();}
    end.jump=code.length;
    emit('IFEND');
  }
  function finish(){
    const records=[],data=[],instructions=[];
    let offset=0;
    for(const c of code){
      instructions.push(Buffer.from([commands.indexOf(c.name),c.args.length,0,0]));
      for(const a of c.args){
        records.push(u16(a.id),u16(a.kind),u32(a.jump??a.data.length),u32(offset));
        if(a.data){offset+=a.data.length;data.push(a.data);}
      }
    }
    const parts=[Buffer.concat(instructions),Buffer.concat(records),Buffer.concat(data),Buffer.alloc(4*code.length)];
    const h=header('YSTB',code.length,32);
    parts.forEach((b,i)=>h.writeUInt32LE(b.length,12+4*i));
    programs.push(['yst'+String(programs.length).padStart(5,'0')+'.ybn',Buffer.concat([h,...parts])]);
    code=[];
  }
  const control=k=>Buffer.concat([at('$',22,num(1)),at('$',22,num(k)),op('+')]);
  const play=(n,v)=>call('es.SND',arg(1,num(n),1),arg(3,lit(v),22));
  play(21,'first');play(21,'spoken');play(11,'effect');
  word('葵「≪海／うみ≫だ」');emit('RETURNCODE');
  play(21,'left');play(22,'right');
  word('春');emit('_',arg(3,control(2)));word('夏');emit('_',arg(3,control(3)));
  word('秋');emit('_',arg(3,control(4)));word('冬');emit('RETURNCODE');
  word('断片');emit('_',arg(3,str(81)));word('末尾');emit('RETURNCODE');
  word('空「夜」');emit('RETURNCODE');
  finish();

  call('es.SEL.SET',arg(3,lit('北'),21),arg(3,lit('南'),22));
  emit('WAIT',arg(1,num(1)));
  const go=v=>emit('GO',arg(3,str(v)));
  branch(available(10),()=>{set('LET',1,int(5),num(1));go(10);});
  // Both UI modes dispatch through the same selected index. They can
  // use different locals, and the blocks test slot 2 *before* slot 1.
  function arm(slot,save){
    const key=save?52:54,other=key+1;
    const target=fault==='disagree'&&save?'North':slot===2?'South':'North';
    set('LET',3,str(key),lit(target));set('LET',3,str(other),lit(''));
    const route=n=>{if(save)call('es.POSDATA.SET');go(n);};
    branch(Buffer.concat([int(fault==='selector'?19:12),num(slot),op('=')]),()=>{
      branch(available(key),()=>route(key));
    },()=>{
      emit('ELSE',arg(1,available(other)),jump(0),jump(0));route(other);
    });
  }
  for(const i of [2,1])branch(int(14),()=>arm(i,false),()=>{emit('ELSE');arm(i,true);});
  // A late IF has a legitimate IFEND index greater than the remaining
  // resource bytes. The legacy reader skipped the whole file in this case.
  if(fault==='offset')code.find(c=>c.name==='IF').args[2].jump++;
  if(fault==='overrun')branch(int(7),()=>{});
  finish();
  label('North');word('朝');emit('RETURNCODE');
  if(fault!=='missing')label('South');
  word('夜');emit('RETURNCODE');finish();

  call('es.CHAR.NAME.MARK.SET',arg(3,lit('「'),21));
  call('es.CHAR.NAME',arg(3,lit('葵'),21),arg(3,lit('？？？'),22));
  call('es.CHAR.NAME',arg(3,lit('空'),21),arg(3,lit(''),22));
  label('es.SEL.BTN.SEL.ON');
  set('INT',1,int(9),at('@',1,num(1)));
  set('LET',3,str(10),at('$',90,int(9)));
  set('LET',1,int(12),int(9));emit('RETURN');
  label('es.SND');
  emit('INT',arg(3,int(31)),arg(1,at('@',1,num(1))));
  set('INT',1,int(32),Buffer.concat([int(31),num(1),op('-'),num(10),op('%'),num(1),op('+')]));
  set('STR',3,str(33),at('$',2,num(2)));
  set('INT',1,int(34),Buffer.concat([int(31),num(20),op('>'),int(31),num(30),op('S'),op('&')]));
  branch(int(fault==='bank'?35:34),()=>call('es.VoiceFileCheck',arg(1,int(32),1),arg(3,str(33),22)));
  emit('RETURN');
  label('es.TX.CRPREPLACE');
  for(const [i,c] of ['R','C','P'].entries()){
    branch(Buffer.concat([str(40),control(i+2),op('=')]),()=>{
      call('es._strreplace',arg(3,str(41),21),arg(3,lit(c),22),arg(1,int(7),3));
      set('LET',3,str(41),at('$',8,num(1)));
      call('es._strdel',arg(3,str(42),21),arg(1,int(9),2),arg(1,num(1),3));
      set('LET',3,str(42),at('$',8,num(1)));
    });
  }
  emit('RETURN');finish();
  const ysc=Buffer.concat([header('YSCM',commands.length,16),...commands.map(c=>Buffer.from(c+'\0\0'))]);
  const ysl=Buffer.concat([header('YSLB',labels.length,1036),...labels.flatMap(([name,i,n],key)=>
    [Buffer.from([name.length]),Buffer.from(name),u32(key),u32(i),u32(n)])]);
  const files=[['ysc.ybn',ysc],['ysl.ybn',ysl],...programs];
  let offset=files.reduce((n,[s])=>n+23+s.length,32);
  const entries=files.map(([name,data])=>{
    const b=Buffer.from(name).map(c=>c^255);
    const row=Buffer.concat([u32(0),Buffer.from([b.length^255]),b,u16(0),
      u32(data.length),u32(data.length),u32(offset),u32(0)]);
    offset+=data.length;
    return row;
  });
  const h=header('YPF',files.length,32);
  h.writeUInt32LE(entries.reduce((n,e)=>n+e.length,0),12);
  return Buffer.concat([h,...entries,...files.map(f=>f[1])]);
}
function erisGame(root,fault){
  const dir=path.join(root,'eris-'+(fault||'good'));
  fs.mkdirSync(path.join(dir,'pac'),{recursive:true});
  fs.writeFileSync(path.join(dir,'pac','ysbin.ypf'),erisArchive(fault));
  return dir;
}

async function verifyEris(root) {
  const {read}=require('../../services/script-model.cjs');
  const {scriptFields}=require('../../core/script-line-sync.cjs');
  const dir=erisGame(root),exe=path.join(dir,'demo.exe');
  const [scene,menu]=read(root,exe,'yuris');
  const [name,line,body,dynamic]=scene.records;
  assert.deepEqual([name.text,line.speaker,line.speakerId],['？？？','？？？','葵']);
  assert.equal(scriptFields(line).hiddenName,true);
  assert.deepEqual([line.text,line.voice,line.voiceTracks,line.readings],
    ['「海だ」','spoken',[{voice:'spoken',channel:1}],[{start:1,end:2,reading:'うみ'}]]);
  assert.deepEqual([body.kind,body.text,body.voice,body.voiceTracks,scriptFields(body).controls],
    ['narration','春\n夏秋冬',undefined,[{voice:'left',channel:1},{voice:'right',channel:2}],
      [{at:1,type:'break'},{at:3,type:'wait'},{at:4,type:'page'},{at:4,type:'clear'}]]);
  assert.equal(scene.records.length,4,'an unresolved _ expression is not a partial line');
  assert.deepEqual([dynamic.speakerId,dynamic.speaker,dynamic.text],['空',undefined,'「夜」']);
  assert.deepEqual(menu.choices[0].options,[
    {text:'北',target:'North',targetKind:'label'},{text:'南',target:'South',targetKind:'label'}
  ]);
  for(const fault of ['disagree','selector','missing','offset','overrun']){
    const source=erisGame(root,fault);
    const [,m]=read(root,path.join(source,'demo.exe'),'yuris');
    assert.deepEqual(m.choices[0].options,fault==='overrun'?menu.choices[0].options:[{text:'北'},{text:'南'}],fault);
  }
  const [wrongBank]=read(root,path.join(erisGame(root,'bank'),'demo.exe'),'yuris');
  assert.equal(wrongBank.records[1].voiceTracks,undefined,'an unrelated IF does not prove the channel');
  const live=Object.create(HookNative.prototype);
  await bind(live,root,exe,profileFor({engine:'yuris',exe}));
  const hit=live.scriptSync.observe('葵「海だ」');
  assert.deepEqual([hit.speaker,hit.voice,hit.id],['葵','spoken','yst00000.ybn#3']);
  assert.equal(live.scriptSync.observe('春\n夏秋冬'),undefined);
}

// OZMAFIA!!, Japanese update1, yst00108.ybn SHA-256
// da111fcfcddf516b82dd3d936382d1af37f13d5174a61b3ab03d14d7884a3300
// Original instructions 14,16–23,44–45,308–311 with their operands and line numbers.
// The fixture rebuilds the YPF, offsets and YSCM name directory without unused actions.
async function replay() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'yuris-replay-'));
  try {
    const dir = path.join(root,'game');
    fs.mkdirSync(path.join(dir,'pac'),{recursive:true});
    fs.copyFileSync(path.join(__dirname,'yuris-sample.ypf'),path.join(dir,'pac','ysbin.ypf'));
    fs.mkdirSync(path.join(root,'native'));
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(root,'native',path.basename(process.env.TEST_ENGINE)));
    await verifyEris(root);
    const exe = path.join(dir,'demo.exe'), hooks = Object.create(HookNative.prototype);
    await bind(hooks,root,exe,profileFor({engine:'yuris',exe}));
    assert.equal(hooks.semanticTranslation('fuka_03'),false,'a face graphic must not translate');
    assert.equal(hooks.semanticTranslation('洗濯物を干し終えた'),false,'partial dynamic message');
    assert.equal(hooks.semanticTranslation('は背伸びをし、空気を肺に取り入れた。'),false);
    const sync = hooks.scriptSync;
    const first = sync.observe('フーカ「いいお天気……」');
    assert.deepEqual([first.kind,first.speaker,first.text,first.id],
      ['dialogue','フーカ','「いいお天気……」','yst00108.ybn#1']);
    assert.equal(sync.observe('フーカ').kind,'speaker-name');
    assert.equal(sync.observe('空は高く、澄んだ青がどこまでも続いている。').kind,'narration');
    const group = sync.choiceGroup(['どうしたの？']);
    assert.deepEqual(group.options.map(o=>o.text),['どうしたの？','会いたかった']);
    assert.equal(sync.observe('会いたかった').choiceGroup,group.id);
    const voiced = sync.observe('「――僕らに必要なのは、お互いを知ることだと思う」');
    assert.deepEqual([voiced.speaker,voiced.voice,voiced.id],['アクセル','ax_ax1_001y_0010','yst00108.ybn#11']);

    // euphoria (Japanese), yst00126.ybn instructions 17–20, original operands.
    // SHA-256 5432629ea15d3297dc165cd18383fffadbcfd35023fd01d6f24e754c270a451b
    // Only the second archive is deliberately damaged (misaligned YSTB arguments).
    const rubyDir = path.join(root,'ruby-game'), pac = path.join(rubyDir,'pac');
    fs.mkdirSync(pac,{recursive:true});
    fs.copyFileSync(path.join(__dirname,'yuris-ruby.ypf'),path.join(pac,'ysbin.ypf'));
    const live = new HookNative({native:rubyDir,hook:rubyDir,logs:root},()=>{},()=>{});
    clearInterval(live.timer);
    live.trace = ()=>{};
    const rubyExe = path.join(rubyDir,'demo.exe'), profile = profileFor({engine:'yuris',exe:rubyExe});
    await bind(live,root,rubyExe,profile);
    live.emitSource('叶…叶じゃないか！','live','YU-RIS6',1);
    assert.deepEqual(live.state.hookScriptFields?.readings,[{start:0,end:1,reading:'かなえ'}]);
    const firstReadings = live.state.hookSourceReadings;
    fs.copyFileSync(path.join(__dirname,'yuris-bad-update.ypf'),path.join(pac,'update1.ypf'));
    await bind(live,root,rubyExe,profile,true);
    live.emitSource('制服姿の少女に俺は瞠目する。','live','YU-RIS6',2);
    assert.deepEqual({firstReadings,id:live.state.hookScriptId,readings:live.state.hookSourceReadings},{
      firstReadings:[{start:0,end:1,reading:'かなえ'}],id:'yst00126.ybn#0',
      readings:[{start:9,end:11,reading:'どうもく'}]
    });
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
replay().catch(error=>{console.error(error);process.exitCode=1;});
