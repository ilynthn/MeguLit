// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), assert=require('node:assert/strict');
const {HookNative}=require('../../core/hook-native.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');
const {bind}=require('../../services/script-model.cjs');

// Typed CST operands. Keep the plain physical records for original-text
// pairing, including their historical handling of the shortest font preset.
async function verifyCommands(root,dir) {
  const {readScripts,sceneRecords}=require('../../services/original-engines/rust-reader.cjs');
  const writeFrame=require('../../services/original-engines/write-frame.cjs');
  const sj=require('../../services/original-engines/kit.cjs').encodeSjis;
  const {ScriptLineSync,scriptFields}=require('../../core/script-line-sync.cjs');
  const command=s=>[0x30,s], actor=s=>[0x21,s], body=s=>[0x20,s], click=[2,''], page=[3,''];
  const rows=[
    command('view 0 novel hist2'),command('pcm 0 remove'),command('pcm 1 old'),command('pcm 1 v1'),
    command('pcm 0 end 42'),command('pcm v2'),actor('？？？'),body('\\pc\\fss\\c0xff0000ff;青[空/そら]'),
    body('\\n庭\\c\\f20;空\\f+4;赤'),page,
    command('view 1'),command('pcm 0 v3'),body('\\pr\\f31;ひかり'),command('wait key'),
    command('pcm 2 end 150'),body('雪'),click,
    command('view 0 $dynamic'),actor('葵'),click,command('se rain'),body('\\pl外\\n\\pr雪'),command('wait 12'),
    command('pcm a'),command('pcm b'),command('pcm c'),body('\\fl大\\fn小'),click,
    body('\\c0x783412ef;月\\c白'),click,body('静かな朝。'),click,
  ];
  const data=Buffer.concat([Buffer.alloc(16),...rows.map(([tag,text])=>Buffer.concat([Buffer.from([1,tag]),sj(text),Buffer.from([0])]))]);
  function parse(mode) {
    return readScripts(root,(dir,out)=>{
      const input=path.join(dir,'input.bin'),fd=fs.openSync(input,'w');
      try {for(const buf of [Buffer.from('format.cst'),data,Buffer.alloc(0)])writeFrame(fd,buf);}
      finally {fs.closeSync(fd);}
      return ['parse',mode,input,out];
    })[0];
  }
  const physical=parse('catsystem2-original');
  assert.equal(physical.lines.length,8);
  assert.equal(physical.lines[0].text,'sc0xff0000ff;青空');
  assert.equal(physical.lines[3].voice,'2');
  // Exercise both consumers on one on-disk cache before inspecting
  // the richer fields. Neither path may replace the other's text keys.
  const head=Buffer.alloc(8+72),packed=require('node:zlib').deflateSync(data);
  head.write('KIF\0');head.writeUInt32LE(1,4);head.write('format.cst',8);
  head.writeUInt32LE(head.length,72);head.writeUInt32LE(packed.length+16,76);
  fs.writeFileSync(path.join(dir,'scene.int'),Buffer.concat([head,Buffer.from('CatScene'),Buffer.alloc(8),packed]));
  const exe=path.join(dir,'game.exe'),profile=profileFor({engine:'catsystem2',exe});
  const {read}=require('../../services/script-model.cjs');
  const [scene]=read(root,exe,'catsystem2',profile);
  let installed;
  await bind({setScriptModel(m){installed=m;}},root,exe,profile);
  const legacy=installed[0].records.filter(r=>r.kind!=='speaker-name');
  assert.equal(legacy[0].text,'sc0xff0000ff;青空\n庭c空f+4;赤');
  assert.equal(legacy[1].voice,'0');
  assert.equal(legacy[2].voice,'2');
  assert.equal(legacy[4].voice,'c');
  assert.deepEqual(read(root,exe,'catsystem2',profile)[0],scene);
  assert.equal(scene.records[1].text,'青空\n庭空赤');
  assert.deepEqual(scene.records.map(r=>r.text),sceneRecords(parse('catsystem2-fields')).records.map(r=>r.text));
  const sync=new ScriptLineSync([scene]);
  const main=scriptFields(sync.observe('青空\n庭空赤'));
  assert.equal(main?.hiddenName,true);
  assert.deepEqual(main.window,{id:'novel'});
  assert.deepEqual(main.readings,[{start:1,end:2,reading:'そら'}]);
  assert.deepEqual(main.colors,[{start:0,end:4,color:'#ff0000'}]);
  assert.equal(main.align,'center');
  assert.equal(main.size,'unknown');
  assert.deepEqual(main.effects,[{start:0,end:4,type:'size',value:'x-small'},
    {start:4,end:5,type:'size',value:'20'},{start:5,end:6,type:'size',value:'24'}]);
  assert.deepEqual(main.controls,[{at:2,type:'break'},{at:6,type:'wait'},{at:6,type:'page'}]);
  assert.equal(main.voice,'unknown');
  assert.equal(main.voiceOwner,'unknown');
  assert.deepEqual(main.voiceTracks,[{voice:'v1',channel:1},{voice:'v2'}]);
  const next=scriptFields(sync.observe('ひかり'));
  assert.deepEqual([next.window.id,next.size,next.align,next.voice],['meswnd',31,'right','v3']);
  assert.deepEqual(next.controls,[{at:3,type:'wait'}]);
  assert.deepEqual(next.voiceTracks,[{voice:'v3',channel:0}]);
  const snow=scriptFields(sync.observe('雪'));
  assert.deepEqual([snow.voice,snow.size,snow.align,snow.effects],Array(4).fill('unknown'));
  assert.deepEqual(snow.controls,[{at:1,type:'wait'}]);
  const mixed=scriptFields(sync.observe('外\n雪'));
  assert.deepEqual([mixed.align,mixed.window,mixed.speaker],['unknown','unknown','葵']);
  assert.deepEqual(mixed.effects,[{start:0,end:2,type:'align',value:'left'},{start:2,end:3,type:'align',value:'right'}]);
  assert.deepEqual(mixed.controls,[{at:1,type:'break'}]);
  assert.deepEqual(sync.observe('大小').voiceTracks,[{voice:'a'},{voice:'b'},{voice:'c'}]);
  const color=sync.observe('月白');
  assert.deepEqual(color.colors,[{start:0,end:1,color:'#ef1234'}]);
  assert.deepEqual(color.effects,[{start:0,end:1,type:'opacity',value:'120'}]);
  assert.equal(scriptFields(sync.observe('静かな朝。')).colors,'unknown');
}

async function replay() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'catsystem2-replay-')), dir=path.join(root,'game');
  try {
    fs.mkdirSync(dir);
    fs.mkdirSync(path.join(root,'native'));
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(root,'native',path.basename(process.env.TEST_ENGINE)));
    await verifyCommands(root,dir);
    // ISLAND, entries 1 (26–33), 17 (230–231) and 27 (entire menu).
    // Original compiled records, including the Chinese patch's corresponding
    // operands. The small KIF archives and CST offset directories are rebuilt.
    for (const [fixture,target] of [['ja','scene.int'],['zh','cnscene.int']]) {
      fs.copyFileSync(path.join(__dirname,'catsystem2-'+fixture+'.int'),path.join(dir,target));
    }
    const exe=path.join(dir,'demo.exe'), hooks=new HookNative({native:dir,hook:dir,logs:root},()=>{},()=>{});
    clearInterval(hooks.timer);
    hooks.trace=()=>{};
    await bind(hooks,root,exe,profileFor({engine:'catsystem2',exe}));
    assert.equal(hooks.semanticTranslation('rdraw 20'),false,'render command must not translate');
    hooks.emitSource('「蠢货，你已经无路可逃了。」','live','CatSystem2',1);
    assert.equal(hooks.state.hookScriptFields?.voice,'TYO_com01_034');
    assert.equal(hooks.state.hookScriptFields.read,'unknown');
    assert.deepEqual([hooks.state.hookSource,hooks.state.hookSpeaker,hooks.state.hookSourceKind],
      ['「愚か者が、もう逃げ場はないぞ」','町長','dialogue']);
    assert.equal(hooks.scriptSync.observe('町長').kind,'speaker-name');
    assert.equal(hooks.scriptSync.observe(hooks.state.hookSource).voice,'TYO_com01_034');
    assert.equal(hooks.scriptSync.observe('镇长挡住了前路，步步紧逼。').kind,'narration');
    hooks.emitSource('再这么玩下去，就会被黄昏的幽暗吞没，变得迷失方向。','live','CatSystem2',2);
    const from=hooks.state.hookSource.indexOf('誰彼');
    assert.ok(from>=0);
    assert.deepEqual(hooks.state.hookSourceReadings,[{start:from,end:from+2,reading:'たそがれ'}]);
    assert.equal(hooks.state.hookScriptId,'scene0001.cst#0');
    const group=hooks.scriptSync.choiceGroup(['左边！']);
    assert.deepEqual(group.options.map(o=>[o.text,o.langs['zh-Hans'],o.target]),[
      ['左だ！','左边！','com01_selA_1'],['右だ！','右边！','BAD_01']]);
    assert.equal(hooks.scriptSync.observe('右边！').kind,'choice');
    // Derive two review cases from the same packed records, keeping operand sizes.
    // The replacement reading and partially untranslated menu are constructed variants.
    const cs2=require('../../services/original-engines/catsystem2.cjs');
    const sj=require('../../services/original-engines/kit.cjs').encodeSjis;
    const {deflateSync}=require('node:zlib');
    for (const file of ['scene.int','cnscene.int']) {
      const where=path.join(dir,file), archive=fs.readFileSync(where);
      const entries=cs2._internal.kif(where), header=Buffer.from(archive.subarray(0,8+entries.length*72));
      const parts=[header];
      let offset=header.length;
      for (const [i,e] of entries.entries()) {
        const raw=cs2._internal.catScene(e.read());
        const read=sj('誰彼/たそがれ');
        for (let at=raw.indexOf(read);at>=0;at=raw.indexOf(read,at+read.length)) sj('誰彼/・・・・').copy(raw,at);
        if (file==='cnscene.int') {
          const at=raw.indexOf(Buffer.from('d3d2b1dfa3a1','hex')); // GBK 右边！
          if (at>=0) sj('右だ！').copy(raw,at);
        }
        const data=deflateSync(raw), h=Buffer.alloc(16);
        h.write('CatScene'); h.writeUInt32LE(data.length,8); h.writeUInt32LE(raw.length,12);
        header.writeUInt32LE(offset,8+i*72+64);
        header.writeUInt32LE(16+data.length,8+i*72+68);
        parts.push(h,data);
        offset+=16+data.length;
      }
      fs.writeFileSync(where,Buffer.concat(parts));
    }
    await bind(hooks,root,exe,profileFor({engine:'catsystem2',exe}),true);
    hooks.emitSource('再这么玩下去，就会被黄昏的幽暗吞没，变得迷失方向。','live','CatSystem2',3);
    const legacy=cs2.parse(cs2.scenes(dir,{root})[1].read());
    const marked=legacy.lines.findIndex(text=>text.includes('誰彼'));
    assert.ok(marked>=0);
    const observed=['左边！','右だ！'], mixed=hooks.scriptSync.choiceGroup(observed);
    assert.deepEqual({semantic:hooks.state.hookSourceReadings,original:legacy.ruby[marked],menu:mixed && hooks.scriptSync.displayOptions(mixed,observed)},
      {semantic:[],original:null,menu:observed});

    // The bad entry must not hide the next scene. Its complete records survive
    // a trailing pad byte and retain their own speaker and tab-delimited voice.
    fs.unlinkSync(path.join(dir,'cnscene.int'));
    const record=(type,text)=>Buffer.concat([Buffer.from([1,type]),text,Buffer.from([0])]);
    const good=deflateSync(Buffer.concat([Buffer.alloc(16),record(0x30,Buffer.from('pcm\tvoice_101')),
      record(0x21,sj('葵')),record(0x20,Buffer.concat([sj('最初の台詞。'),Buffer.from([0x82])])),
      record(0x20,sj('次の台詞。')),Buffer.from([0])]));
    const head=Buffer.alloc(8+2*72);
    head.write('KIF\0'); head.writeUInt32LE(2,4);
    const magic=Buffer.concat([Buffer.from('CatScene'),Buffer.alloc(8)]);
    const entries=[Buffer.concat([magic,Buffer.from('invalid deflate')]),Buffer.concat([magic,good])];
    let offset=head.length;
    for (const [i,entry] of entries.entries()) {
      head.write(`entry${i}.cst`,8+i*72);
      head.writeUInt32LE(offset,8+i*72+64);
      head.writeUInt32LE(entry.length,8+i*72+68);
      offset+=entry.length;
    }
    fs.writeFileSync(path.join(dir,'scene.int'),Buffer.concat([head,...entries]));
    const physical=cs2.parse(cs2.scenes(dir,{root})[1].read());
    assert.deepEqual(physical.lines,['最初の台詞。�','次の台詞。']);
    assert.deepEqual(physical.who,['葵','']);
    assert.deepEqual(physical.voices,['voice_101',null]);
    await bind(hooks,root,exe,profileFor({engine:'catsystem2',exe}),true);
    hooks.emitSource('次の台詞。','live','CatSystem2',4);
    assert.equal(hooks.state.hookSource,'次の台詞。');
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
replay().catch(e=>{console.error(e);process.exitCode=1;});
