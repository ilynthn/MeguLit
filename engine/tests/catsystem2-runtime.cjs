// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), assert=require('node:assert/strict');
const {HookNative}=require('../../core/hook-native.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');
const {bind}=require('../../services/script-model.cjs');

async function replay() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'catsystem2-replay-')), dir=path.join(root,'game');
  try {
    fs.mkdirSync(dir);
    fs.mkdirSync(path.join(root,'native'));
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(root,'native',path.basename(process.env.TEST_ENGINE)));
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
