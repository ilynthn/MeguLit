// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {gunzipSync} = require('node:zlib');
const {HookNative} = require('../../core/hook-native.cjs');
const {profileFor} = require('../../core/profiles/index.cjs');
const {bind} = require('../../services/script-model.cjs');

// Synthetic NWK bank. Two runs of 256 copies fill the first mono block.
// The tail tests positive and negative deltas, wide delta, reset and runs.
function voiceArchive() {
  const block=hex=>Buffer.concat([Buffer.from('6400'+hex,'hex'),Buffer.alloc(42)]);
  const first=block('f83ffe0f'),last=block('1150e005fc02011f00');
  const header=Buffer.alloc(52),size=header.length+first.length+last.length;
  header.writeUInt16LE(1);header.writeUInt16LE(16,2);
  [44100,5,1,2,1044,size,522,512,10,last.length,52,52+first.length].forEach((n,i)=>header.writeUInt32LE(n,4+i*4));
  const index=Buffer.alloc(16);
  [1,size,16,17].forEach((n,i)=>index.writeUInt32LE(n,i*4));
  return Buffer.concat([index,header,first,last]);
}

// Pass literal, computed, variable, unknown and silent lines through the
// production Rust reader before scanning a bank with a usable clip.
function checkUncertainVoice(root,dir) {
  const gv=require('../../services/game-voice.cjs');
  const {engine}=require('../../services/original-engines/reallive.cjs'),scenes=engine.scenes;
  const literal=Buffer.from('24ff31c7bf03','hex'); // 62900017
  const command=(op,args)=>Buffer.concat([Buffer.from([35,1,23,op,0,1,0,0,40]),args,Buffer.from([41])]);
  const voice=command(0,literal);
  const branch=Buffer.from([35,0,1,1,0,1,0,0,40,36,200,41,0,0,0,0]);
  branch.writeUInt32LE(branch.length+voice.length,branch.length-4); // may skip koe
  const cues=[
    voice,
    command(0,Buffer.concat([literal,Buffer.from([92,0,36,255,1,0,0,0])])),
    command(0,Buffer.from([36,200])),
    command(254,literal),
    Buffer.alloc(0),
    Buffer.concat([branch,voice]),
  ];
  const texts=['ああ','いい','うう','ええ','おお','がが'];
  const recording=require('../../validation/helpers/recordings.cjs').ogg({fill:7});
  try {
    engine.scenes=()=>cues.map((cue,i)=>({
      name:'SEEN000'+i,read:()=>Buffer.concat([cue,Buffer.from([130,160+2*i,130,160+2*i])])
    }));
    for(const text of texts.slice(1))assert.ok(gv.remember(root,text,recording));
    gv.scan(root,dir,{engine:'reallive'});
    gv._reset();
    assert.equal(gv.entry(root,texts[0])?.ref,'koe:62900017');
    for(const text of texts.slice(1)){
      assert.equal(gv.verdict(root,text),'unknown',text);
      assert.equal(gv.find(root,text)?.source,'runtime',text);
      assert.deepEqual(gv.find(root,text).data,recording);
    }
  } finally {engine.scenes=scenes;}
}

function checkVoice(root,dir,text) {
  const gv=require('../../services/game-voice.cjs');
  const folder=path.join(dir,'koe'),file=path.join(folder,'z0629.nwk');
  fs.mkdirSync(folder);
  fs.writeFileSync(file,voiceArchive());
  gv.scan(root,dir,{engine:'reallive'});
  assert.equal(gv.entry(root,text)?.ref,'koe:62900017');
  const clip=gv.find(root,text);
  assert.equal(clip.mime,'audio/wav');
  assert.equal(clip.data.readUInt32LE(24),44100);
  assert.equal(clip.data.readUInt32LE(40),1044);
  assert.deepEqual(Array.from({length:522},(_,i)=>clip.data.readInt16LE(44+2*i)),
    [...Array(512).fill(100),108,100,612,0,-16,-16,-16,-16,-16,-16]);
  // Same normalised words in the saved-line index cannot resolve a take.
  // The other take need not be present in the local voice archive.
  const reader=require('../../services/original-engines/rust-reader.cjs'),extract=reader.extract;
  const spoken=(body,voice)=>({kind:'dialogue',text:body,voice});
  try {
    reader.extract=()=>[{records:[
      spoken('同じ台詞。','62900017'),spoken('同じ台詞！','62900018'),
      spoken('無声の台詞','62900017'),spoken('無声の台詞。'),
      spoken('同じ台詞。続きだ','62900017'),
      spoken('同じ音声','62900017'),spoken('同じ音声。','62900017'),
    ]}];
    gv.scan(root,dir,{engine:'reallive'});
    assert.equal(gv.entry(root,'同じ台詞'),null);
    assert.equal(gv.verdict(root,'無声の台詞'),'unknown');
    assert.equal(gv.entry(root,'同じ音声')?.ref,'koe:62900017');
  } finally {reader.extract=extract;}
  checkUncertainVoice(root,dir);
  const misplaced=voiceArchive();misplaced.writeUInt32LE(3,8);
  fs.writeFileSync(file,misplaced);
  assert.equal(gv.catalog(dir).get('koe:62900017'),null);
  const bad=voiceArchive();bad.writeUInt32LE(4,16+8);
  fs.writeFileSync(file,bad);
  assert.equal(gv.catalog(dir).get('koe:62900017'),null);
  const short=voiceArchive();short.writeUInt32LE(52+45,16+48);
  fs.writeFileSync(file,short);
  assert.equal(gv.catalog(dir).get('koe:62900017')?.()??null,null);
  gv._reset();
}

// 智代アフター ～It's a Wonderful Life～（智代后记）, SEEN0628 bytecode SHA-256
// 2e117a5333ac56eea4aacb14ae870d7bf6294e2fa3095f2d1cf7a6695dd78fdd
// Bytes [1308,1712), [17404,17468) and the compiler footer, unchanged inside a rebuilt Seen.txt.
// 鬼畜眼鏡（鬼畜眼镜）: SEEN0101 [402,544) (see Rust test), SEEN0311 [7688,8065)
// SHA-256 of uncompressed SEEN0311: 33eec4d5937cf2e1cb32174d5dbfd60f84d137ea25d29e240ac1f01bdc5c48e4
async function replay() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'reallive-replay-'));
  try {
    const dir = path.join(root,'game'), native = path.join(root,'native');
    fs.mkdirSync(dir);
    fs.mkdirSync(native);
    fs.writeFileSync(path.join(dir,'Seen.txt'),gunzipSync(fs.readFileSync(path.join(__dirname,'reallive-sample.gz'))));
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(native,path.basename(process.env.TEST_ENGINE)));
    const hook = new HookNative({native:dir,hook:dir,logs:root},()=>{},()=>{});
    clearInterval(hook.timer);
    hook.trace = ()=>{};
    const exe = path.join(dir,'RealLive.exe');
    await bind(hook,root,exe,profileFor({engine:'reallive',exe}));
    assert.equal(hook.semanticTranslation('CGTM10'),false,'a graphics operand must not translate');
    const sync = hook.scriptSync;
    assert.equal(sync.observe('俺は子供のように、自慢してしまっていた。').kind,'narration');
    const text = '「じゃあ、今日はひとり立ち祝いか」';
    checkVoice(root,dir,text);
    const line = sync.observe('【智代】'+text);
    assert.deepEqual([line.kind,line.text,line.speaker,line.voice,line.id],['dialogue',text,'智代','62900017','SEEN0628#354']);
    assert.equal(sync.observe('智代').kind,'speaker-name');
    assert.equal(sync.observe(text).id,line.id);
    const group = sync.choiceGroup(['普通にキスをする']);
    assert.deepEqual(group.options.map(o=>o.text),['普通にキスをする','息にこだわる','唾液にこだわる']);
    assert.equal(sync.observe('息にこだわる').choiceGroup,group.id);
    assert.equal(hook.semanticTranslation('ＳｅｅｎＥｎｄ'),false);
    const conditional = sync.choiceGroup(['御堂の評判を聞く']);
    assert.deepEqual(conditional.options.map(o=>o.text),['御堂の評判を聞く']);
    const {ScriptLineSync}=require('../../core/script-line-sync.cjs');
    const menu=new ScriptLineSync([{records:[],choices:[{after:-1,options:[
      {text:'進む',target:'shown'},{text:'進む',target:'conditional',conditional:true},{text:'戻る',target:'back'}
    ]}]}]);
    assert.deepEqual(menu.choiceGroup(['進む','戻る']).options.map(o=>o.target),['shown','back']);
    assert.deepEqual(menu.choiceGroup(['進む','進む','戻る']).options.map(o=>o.target),['shown','conditional','back']);
    const quoted = '「ほら。いつまでも落ち込んでないで、元気出せって。な？　克哉」';
    hook.emitSource('【本多／？？】'+quoted,'live','RealLive',1);
    const [ruby] = hook.state.hookSourceReadings;
    assert.deepEqual([hook.state.hookSourceKind,hook.state.hookSpeaker,hook.state.hookSource,quoted.slice(ruby.start,ruby.end),ruby.reading],
      ['dialogue','本多／？？',quoted,'克哉','かつや']);
    // If even one replacement scene is unreadable the strict filter must not reject its text.
    const file = path.join(dir,'Seen.txt'), archive = fs.readFileSync(file);
    archive.writeInt32LE(0,archive.readUInt32LE(311*8));
    fs.writeFileSync(file,archive);
    await bind(hook,root,exe,profileFor({engine:'reallive',exe}),true);
    assert.equal(hook.semanticTranslation('未索引の台詞'),true);
    // Same six GBK bytes as the original reader's Chinese patch regression.
    // Rebuild its lone literal-only scenario with a valid textout instruction.
    const raw = Buffer.from('c4e3bac3a3a1','hex');
    const entry = Buffer.alloc(0x1d0 + 8 + 1 + raw.length);
    entry.writeUInt32LE(0x1d0); entry.writeUInt32LE(10002,4);
    entry.writeUInt32LE(0x1d0,32); entry.writeUInt32LE(raw.length,36);
    entry.writeUInt32LE(entry.length-0x1d0,40);
    const mask = require('../../services/original-engines/reallive.cjs').MASK;
    entry[0x1d8] = 255 ^ mask[8];
    raw.forEach((b,i)=>{entry[0x1d9+i] = b ^ mask[9+i];});
    const index = Buffer.alloc(80000);
    index.writeUInt32LE(index.length); index.writeUInt32LE(entry.length,4);
    fs.writeFileSync(file,Buffer.concat([index,entry]));
    await bind(hook,root,exe,profileFor({engine:'reallive',exe}),true);
    assert.equal(hook.semanticTranslation('你好！'),true,'a GBK edition must accept its live line');
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
}
replay().catch(error=>{console.error(error);process.exitCode=1;});
