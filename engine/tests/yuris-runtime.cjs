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
  if(fault==='voices'){
    const say=(text,voice)=>{
      if(voice)play(21,voice);
      word(text);emit('RETURNCODE');
    };
    say('始まりの朝だ。','cv_scene_main001_1x_0010');
    say('同じ台詞。','cv_scene_main001_1x_0020');
    say('同じ台詞！','cv_scene_main001_1x_0030');
    say('同じ台詞。続きだ','cv_scene_main001_1x_0040');
    say('無声の台詞','cv_scene_main001_1x_0020');
    say('無声の台詞。');
    say('別の録音だ','cv_scene_main001_1x_0020');
    say('別の録音だ。','missing');
    say('また会おう','cv_scene_main001_1x_0050');
    say('また会おう。','cv_scene_main001_1x_0050');
  }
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
  call('es.CHAR.NAME',arg(3,lit('空'),21),arg(3,lit(''),22),arg(1,num(55),5));
  if(fault==='duplicate')call('es.CHAR.NAME',arg(3,lit('空'),21),arg(3,lit(''),22),arg(1,num(56),5));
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

  // CHAR.NAME stores display and PINT5 in parallel; CHAR.NAME.SEARCH
  // returns either the static display or the string at that slot.
  label('es.CHAR.NAME');
  const counter=Buffer.concat([at('@',35,num(0)),num(1),op('-')]);
  set('LET',3,at('$',23,counter),at('$',2,num(2)));
  set('LET',1,at('@',24,counter),at('@',1,num(5)));emit('RETURN');
  label('es.CHAR.NAME.SEARCH');
  set('STR',3,str(31),at('$',23,int(10)));
  const field=at('@',fault==='mismatch'?25:24,int(10));
  branch(Buffer.concat([field,num(0),op('Z')]),()=>set('LET',3,str(31),at('$',74,field)));
  emit('RETURN',arg(1,int(10)),arg(1,int(11)),arg(3,str(fault==='return'?32:31)));finish();

  const slot=(bank=74,n=55)=>emit('_',arg(3,at('$',bank,num(n))));
  word('空「詠');slot();word('≪星／ほし≫');emit('_',arg(3,control(2)));word('今');slot();word('。」');emit('RETURNCODE');
  slot();word('の朝だ。');emit('RETURNCODE');
  word('葵「');slot();word('だ」');emit('RETURNCODE');
  word('別の表');slot(75);emit('RETURNCODE');
  word('未登録');slot(74,56);emit('RETURNCODE');finish();

  if(fault==='edges'){
    const cue=k=>emit('_',arg(3,control(k))),br=()=>cue(2),end=()=>emit('RETURNCODE');
    word('≪春／はる≫風');br();end();
    br();word('葵「≪月／つき≫');br();word('星」');br();end();
    br();slot();word('の≪峰／みね≫を見た。');end();
    word('夜の');slot();br();end();
    slot();br();word('と歩く。');end();
    word('夜明け');br();slot();end();
    word('夕方');cue(3);br();cue(4);end();
    word('\n岬\n');end();
    cue(3);br();slot();word('なら始める。');end();
    word('未確認');cue(99);end();
    word('型違い');emit('_',arg(1,control(2)));end();
    br();end();finish();
  }

  if(fault==='voices'){
    const a='cv_scene_main001_1x_0010',b='cv_scene_main001_1x_0020';
    // Separate YSTB files: a join without playback on one path, a second
    // entry at WORD, and a dynamic channel alongside a proven clip.
    branch(int(7),()=>play(21,a));
    word('条件の後。');emit('RETURNCODE');finish();
    play(21,a);emit('GOTO',arg(3,lit('Join')));
    label('Other');play(21,b);label('Join');
    word('合流した。');emit('RETURNCODE');finish();
    play(21,a);call('es.SND',arg(1,num(22),1),arg(3,str(17),22));
    word('変数の音。');emit('RETURNCODE');
    play(21,b);call('es.SND',arg(1,int(8),1),arg(3,lit(a),22));
    word('行き先も変わる。');emit('RETURNCODE');
    label('New');play(21,a);word('次は確かだ。');emit('RETURNCODE');finish();
  }
  if(fault==='bank'){
    play(21,'spoken');play(30,'other');
    word('未確認の音。');emit('RETURNCODE');finish();
  }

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

function verifyRecordedLines(root) {
  const gv=require('../../services/game-voice.cjs'),dir=erisGame(root,'voices');
  const data=Buffer.from('OggS-sample-recording');
  for(const index of [1,2,3,4,5])fs.writeFileSync(path.join(dir,'cv_scene_main001_1x_00'+index+'0.ogg'),data);
  const recorded=require('../../validation/helpers/recordings.cjs').ogg();
  const uncertain=['条件の後。','合流した。','変数の音。','行き先も変わる。'];
  for(const text of uncertain)assert.ok(gv.remember(root,text,recorded));
  gv.scan(root,dir,{engine:'yuris'});
  assert.deepEqual(uncertain.map(text=>[text,gv.verdict(root,text),gv.find(root,text)?.source]),
    uncertain.map(text=>[text,'unknown','runtime']));
  for(const text of uncertain)assert.deepEqual(gv.find(root,text)?.data,recorded);
  assert.deepEqual(gv.find(root,'次は確かだ。')?.data,data);
  assert.deepEqual(gv.find(root,'始まりの朝だ。')?.data,data);
  assert.equal(gv.entry(root,'同じ台詞'),null);
  assert.equal(gv.verdict(root,'無声の台詞'),'unknown');
  assert.equal(gv.entry(root,'別の録音だ'),null);
  assert.equal(gv.entry(root,'また会おう')?.ref,'cv_scene_main001_1x_0050');
  const bank=erisGame(root,'bank'),text='未確認の音。';
  fs.writeFileSync(path.join(bank,'spoken.ogg'),data);
  assert.ok(gv.remember(root,text,recorded));
  gv.scan(root,bank,{engine:'yuris'});
  assert.equal(gv.verdict(root,text),'unknown');
  assert.deepEqual(gv.find(root,text)?.data,recorded);
  // A missing executable must not fall through to the text-only scanner
  // that cannot see branch entries in a compiled game.
  const reader=require('../../services/original-engines/yuris.cjs');
  assert.deepEqual(reader.voiceScenes(dir,dir,gv.keyOf),[{exactVoice:true,lines:[],voices:[]}]);
  gv._reset();
}

function verifyExplicitBreaks(root) {
  const {read}=require('../../services/script-model.cjs');
  const {scriptFields,ScriptLineSync}=require('../../core/script-line-sync.cjs');
  const reader=require('../../services/original-engines/yuris.cjs');
  const dir=erisGame(root,'edges'),exe=path.join(dir,'demo.exe');
  const scene=scenes=>scenes?.find(s=>s.name==='yst00006.ybn');
  const edge=scene(read(root,exe,'yuris'));
  const rows=edge?.records.filter(r=>r.kind!=='speaker-name');
  const br=at=>({at,type:'break'});
  assert.deepEqual(rows?.[0]?.controls,[br(2)],'the encoded final R survives ruby removal and edge trimming');
  assert.equal(rows.length,9,'unknown or mistyped expressions and a lone R cannot create a body');
  const [first,quoted,leading,trailing,before,after,mixed,raw]=rows;
  assert.deepEqual([first.text,first.readings],['春風',[{start:0,end:1,reading:'はる'}]]);
  assert.deepEqual([quoted.speaker,quoted.text,quoted.controls,scriptFields(quoted).controls],
    ['？？？','「月\n星」',[br(0),br(5)],[br(0),br(2),br(5)]]);
  assert.deepEqual(leading.controls,[{...br(0),beforeRef:true}]);
  assert.deepEqual(trailing.controls,[br(2)]);
  const sync=new ScriptLineSync([edge]);
  const filled=sync.observe('青葉の峰を見た。',true);
  assert.deepEqual([filled?.controls,filled?.readings],[[br(0)],[{start:3,end:4,reading:'みね'}]]);
  assert.deepEqual(sync.observe('夜の青葉',true)?.controls,[br(4)]);
  // A slot on the other side of the break keeps it inside the message.
  assert.deepEqual([before.text,before.refs[0].start,after.text,after.refs[0].start],['\nと歩く。',0,'夜明け\n',4]);
  assert.deepEqual(scriptFields(sync.observe('青葉\nと歩く。',true)).controls,[br(2)]);
  assert.deepEqual(scriptFields(sync.observe('夜明け\n青葉',true)).controls,[br(3)]);
  assert.deepEqual(mixed.controls,[{at:2,type:'wait'},br(2),{at:2,type:'page'},{at:2,type:'clear'}]);
  assert.deepEqual(sync.observe('青葉なら始める。',true)?.controls,[{at:0,type:'wait'},br(0)]);
  assert.deepEqual([raw.text,raw.controls],['岬',undefined],'literal whitespace is not an R instruction');
  const ordinary=scene(reader.semanticScenes(dir,root));
  assert.deepEqual(ordinary.records.map(r=>r.text),edge.records.map(r=>r.text));
  assert.equal(ordinary.records[0].controls,undefined);
  const live=reader.semanticScenes(dir,root,{live:true});
  assert.deepEqual(reader.semanticScenes(dir,root,{fields:true,live:true}),live);
  assert.deepEqual(scene(live).records.map(r=>r.text),['岬']);
}

async function verifyEris(root) {
  const {read}=require('../../services/script-model.cjs');
  const {scriptFields}=require('../../core/script-line-sync.cjs');
  const dir=erisGame(root),exe=path.join(dir,'demo.exe');
  const [scene,menu,,dynamicScene]=read(root,exe,'yuris');
  assert.ok(dynamicScene,'a registered player slot should preserve the whole message');
  const dynamicRows=dynamicScene.records.filter(r=>r.kind!=='speaker-name');
  assert.equal(dynamicRows.length,3);
  const [first,leading,masked]=dynamicRows;
  const ref='V$74[55]';
  assert.deepEqual([first.text,first.speakerId,first.speakerRef,first.speaker,first.refs],
    ['「詠星\n今。」','空',ref,undefined,[{start:2,end:2,ref},{start:5,end:5,ref}]]);
  assert.equal(scriptFields(first).speaker,'unknown');
  const {ScriptLineSync}=require('../../core/script-line-sync.cjs');
  const sync=new ScriptLineSync([dynamicScene]);
  assert.equal(sync.observe('「詠海星\n今山。」',true),undefined);
  const filled=sync.observe('「詠海星\n今海。」',true);
  assert.deepEqual([filled.id,scriptFields(filled).speaker,filled.readings,filled.refs],
    [first.id,'海',[{start:3,end:4,reading:'ほし'}],[{start:2,end:3,ref},{start:6,end:7,ref}]]);
  assert.equal(scriptFields(first).speaker,'unknown','the archived slot is unchanged');
  assert.deepEqual([leading.id,leading.refs,sync.observe('青 葉の朝だ。',true)?.text],
    ['yst00005.ybn#8',[{start:0,end:0,ref}],'青 葉の朝だ。']);
  assert.equal(masked.speakerRef,undefined);
  assert.equal(scriptFields(sync.observe('「海だ」',true)).speaker,'？？？');
  for(const fault of ['mismatch','duplicate','return']){
    const bad=read(root,path.join(erisGame(root,fault),'demo.exe'),'yuris');
    assert(!bad.some(s=>s.name==='yst00005.ybn'),fault);
    assert.equal(bad[0].records.at(-1).speakerRef,undefined);
  }
  const [name,line,body,dynamic]=scene.records;
  assert.deepEqual([name.text,line.speaker,line.speakerId],['？？？','？？？','葵']);
  assert.equal(scriptFields(line).hiddenName,true);
  assert.deepEqual([line.text,line.voice,line.voiceTracks,line.readings],
    ['「海だ」','spoken',[{voice:'spoken',channel:1}],[{start:1,end:2,reading:'うみ'}]]);
  assert.deepEqual([body.kind,body.text,body.voice,body.voiceTracks,scriptFields(body).controls],
    ['narration','春\n夏秋冬',undefined,[{voice:'left',channel:1},{voice:'right',channel:2}],
      [{at:1,type:'break'},{at:3,type:'wait'},{at:4,type:'page'},{at:4,type:'clear'}]]);
  assert.equal(scene.records.length,4,'an unresolved _ expression is not a partial line');
  assert.deepEqual([dynamic.speakerId,dynamic.speakerRef,dynamic.speaker,dynamic.text],['空',ref,undefined,'「夜」']);
  assert.equal(scriptFields(dynamic).speaker,'unknown','earlier observations cannot fill a different line');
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
  assert.equal(live.scriptSync.observe('青葉の朝だ。',true),undefined);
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
    verifyRecordedLines(root);
    verifyExplicitBreaks(root);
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
