// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {gunzipSync}=require('node:zlib');
const {bind}=require('../../services/script-model.cjs');
const {HookNative}=require('../../core/hook-native.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');
const {ps2a}=require('../../validation/helpers/engine-fixtures-d.cjs');

// PS2A format fixture. Commands pop arguments in reverse push order.
// The message helper receives body / voice / speaker / flags / id (body at frame-24).
function windowScript(dynamic,historyOnly=false) {
  const {sjis}=require('../../validation/helpers/engine-fixtures.cjs');
  const words=[],pool=[];
  const op=(...values)=>words.push(...values);
  const push=(type,tag,n)=>op(type,tag,n&0xffff,n>>>16,0x20f,0x430);
  const int=n=>push(0x200,0x100,n),slot=n=>push(0x201,0x122,n);
  const str=value=>{push(0x201,0x120,pool.length);pool.push(...sjis(value),0);};
  const command=(id,...args)=>{for(const x of args.reverse())typeof x==='function'?x():int(x);op(id);};
  str('夜の{空/そら}\\n星を見た。');str('voice.ogg');str('？？？');int(0);int(37);op(0x410,0,0x413,0);
  const label=2*words.length,body=()=>slot(24),variable=()=>push(0x200,0x108,0);
  if (!historyOnly) {
    command(0x215d,2,7,-4,302,816,156,1024,576);
    command(0x2143,2,28);
    command(0x2146,2,0x2051af,0xffff00);
    command(0x2145,2,8,16,800,135);
    command(0x214f,2,14,21);
    if(dynamic) {
      command(0x2143,2,variable);
      command(0x2146,2,variable,0);
      command(0x214f,2,variable,21);
    }
    command(0x2152,2,0,body);
  }
  command(0x2136,()=>slot(16),()=>slot(20),dynamic?()=>slot(16):body,()=>str(''),0,0,0,0,0,0);
  if (!historyOnly) command(0x2153,dynamic?1:2,37,0);
  op(0x411,20);
  const buf=Buffer.alloc(52+words.length*2);
  buf.write('PS2A');buf.writeUInt32LE(48,4);buf.writeUInt32LE(1,16);
  buf.writeUInt32LE(2*words.length,20);buf.writeUInt32LE(pool.length,28);
  buf.writeUInt32LE(label,48);words.forEach((w,i)=>buf.writeUInt16LE(w,52+i*2));
  return Buffer.concat([buf,Buffer.from(pool)]);
}

function verifyFields(root) {
  const dir=path.join(root,'fields');
  fs.mkdirSync(dir);
  for(const tag of ['fixed','variable'])fs.writeFileSync(path.join(dir,tag+'.ps3'),windowScript(tag==='variable'));
  fs.writeFileSync(path.join(dir,'history.ps3'),windowScript(false,true));
  const reader=require('../../services/original-engines/cmvs.cjs');
  const scenes=reader.semanticScenes(dir,root);
  const line=name=>scenes.find(s=>s.name===name+'.ps3').records.find(r=>r.kind==='dialogue');
  const fixed=line('fixed'),dynamic=line('variable');
  assert.equal(fixed.text,'夜の空\n星を見た。');
  assert.equal(fixed.speaker,'？？？');
  assert.equal(fixed.voice,'voice.ogg');
  assert.deepEqual(fixed.readings,[{start:2,end:3,reading:'そら'}]);
  assert.deepEqual(fixed.window,{id:'2',x:-4,y:302,w:816,h:156});
  assert.deepEqual([fixed.size,fixed.color,fixed.backlog],[28,'#2051af',true]);
  assert.deepEqual(fixed.controls,[{at:0,type:'cursor',x:14,y:21},{at:fixed.text.length,type:'wait'}]);
  const fields=require('../../core/script-line-sync.cjs').scriptFields(fixed);
  assert.equal(fields.hiddenName,true);
  assert.deepEqual(fields.controls.map(c=>c.type),['cursor','break','wait']);
  assert.equal(dynamic.window.id,'2');
  const history=scenes.find(s=>s.name==='history.ps3').records;
  assert.deepEqual(history.map(r=>[r.kind,r.text,r.backlog,r.speaker,r.voice]),[
    ['system',fixed.text,true,undefined,undefined]]);
  assert.equal(require('../../core/script-line-sync.cjs').isBody(history[0]),false);
  const live=reader.semanticScenes(dir,root,{live:true}).find(s=>s.name==='history.ps3').records;
  assert.deepEqual(live.map(r=>r.kind),['speaker-name','dialogue']);
  // A variable setter supersedes an earlier literal. Other windows and strings are not evidence.
  for(const key of ['size','color','backlog','controls','voiceOwner'])assert.equal(dynamic[key],undefined,key);
}

// ハピメア（幸福噩梦） Japanese Web trial v1.01, sky032.ps3 unpacked SHA-256
// c5cd77fb8d5d16a7f6ea45aab3313909392f9a04764576819e5c4cbafd50ab0f.
// Original message and button helper bodies (labels 40 and 158), their calls, movie resource call,
// branch destinations and selected string operands at their original offsets. Other code is padding.
function verifyMenus(root) {
  const dir=path.join(root,'menus');
  fs.mkdirSync(dir);
  const trial=gunzipSync(fs.readFileSync(path.join(__dirname,'cmvs-hapymaher.gz')));
  const base=48+4*trial.readUInt32LE(16);
  fs.writeFileSync(path.join(dir,'original.ps3'),trial);
  // Preserve the labels and all branch boundaries but sever one link in the
  // path button 1+i -> selected id -> global[64] = id-1 -> caller's switch.
  const broken=[
    ['variable',248514,64,65],['bias',175440,1,2],['duplicate',248534,1,0],
    ['system',175370,0,1],['label',174234,4,8],['group',175326,0,1],['overwritten',175790,65,64],
  ];
  for(const [key,at,expected,wrong] of broken) {
    assert.equal(trial.readUInt32LE(base+at),expected);
    const b=Buffer.from(trial);
    b.writeUInt32LE(wrong,base+at);
    fs.writeFileSync(path.join(dir,key+'.ps3'),b);
  }
  const scenes=require('../../services/original-engines/cmvs.cjs').semanticScenes(dir,root);
  const menu=name=>scenes.find(s=>s.name===name+'.ps3').choices[0].options;
  const options=menu('original');
  assert.deepEqual(options.map(o=>[o.target,o.targetKind]),[['original.ps3@248548','byte'],['original.ps3@248592','byte']]);
  for(const [key] of broken){
    assert.deepEqual(menu(key).map(o=>o.text),options.map(o=>o.text));
    assert(menu(key).every(o=>o.target==null && o.targetKind==null),key);
  }
}

async function replay() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cmvs-replay-'));
  try {
    const dir=path.join(root,'game'), native=path.join(root,'native');
    fs.mkdirSync(dir); fs.mkdirSync(native);
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(native,path.basename(process.env.TEST_ENGINE)));
    verifyFields(root);
    verifyMenus(root);
    const good=path.join(dir,'sky032.ps3');
    fs.writeFileSync(good,gunzipSync(fs.readFileSync(path.join(__dirname,'cmvs-hapymaher.gz'))));
    // Aoi Tori's recorded whole-line source from CmvsFirstGlyphFlowSelfTest.
    // Only the hook text is from the game; the unsupported PS2A layout is a format fixture.
    const legacy='『どうしてあの時、私を助けてくれなかったの？』';
    fs.writeFileSync(path.join(dir,'legacy.ps3'),ps2a([legacy]));
    const exe=path.join(dir,'cmvs32.exe'),hook=new HookNative({native:dir,hook:dir,logs:root},()=>{},()=>{});
    clearInterval(hook.timer); hook.trace=()=>{};
    await bind(hook,root,exe,profileFor({engine:'cmvs',exe}));
    assert.equal(hook.semanticTranslation(legacy),false,'a skipped scene must not disable strict sync for good scenes');
    hook.emitSource(legacy,'live','CMVS',1);
    assert.equal(hook.state.hookObservationKind,'unknown');
    assert.equal(hook.semanticTranslation('sf01.cmv'),false,'movie resource must not translate');
    const line='「あとは高エネルギーで電荷がゼロになるとか。夢が広がるわよね」';
    hook.emitSource(line,'live','CMVS',1);
    assert.equal(hook.state.hookScriptFields?.voice,'yasky032002.ogg');
    assert.equal(hook.state.hookScriptFields.read,'unknown');
    assert.equal(hook.state.hookScriptFields.voiceOwner,'unknown');
    assert.equal(hook.state.hookScriptFields.backlog,true);
    assert.deepEqual(hook.state.hookScriptFields.window,{id:'0'});
    assert.deepEqual(hook.state.hookScriptFields.controls,[{at:line.length,type:'wait'}]);
    assert.deepEqual([hook.state.hookSource,hook.state.hookSpeaker,hook.state.hookSourceKind,hook.state.hookScriptId],
      [line,'弥生','dialogue','sky032.ps3#12419@194178']);
    assert.equal(hook.scriptSync.observe(line).voice,'yasky032002.ogg');
    assert.equal(hook.scriptSync.observe('弥生').kind,'speaker-name');
    assert.equal(hook.scriptSync.observe('それは放課後、相変わらずの科学部で透はＰＣを使って卒業制作のデータをまとめていて。').kind,'narration');
    const group=hook.scriptSync.choiceGroup(['我慢する']);
    assert.deepEqual(group.options.map(o=>o.text),['我慢出来ない','我慢する']);
    const chosen=hook.scriptSync.observe('我慢する');
    assert.deepEqual([chosen.choiceGroup,chosen.target,chosen.targetKind],[group.id,'sky032.ps3@248592','byte']);

    fs.unlinkSync(good);
    const seed=require('../../The Seed/cmvs/aoi-tori/game.json');
    const profile=profileFor({engine:'cmvs',exe,title:'アオイトリ',exeSha256:seed.builds[0]});
    assert.equal(profile.gameKey,seed.slug);
    assert.equal(profile.source.scriptSemantics,true);
    assert.equal(profile.source.firstGlyphSiblings,true);
    hook.profile=profile;
    const loading=bind(hook,root,exe,profile,true);
    await Promise.resolve(); // The worker is reading; the first live line arrives in the meantime.
    assert.equal(hook.semanticPending,true);
    hook.emitSource(legacy,'live','CMVS',2);
    await loading;
    assert.equal(hook.scriptSync,null);
    assert.equal(hook.semanticTranslation(legacy),true);
    assert.equal(hook.state.hookSource,legacy);
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
replay().catch(e=>{console.error(e);process.exitCode=1;});
