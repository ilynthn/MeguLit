// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {gunzipSync} = require('node:zlib');
const {HookNative} = require('../../core/hook-native.cjs');
const {profileFor} = require('../../core/profiles/index.cjs');
const {bind} = require('../../services/script-model.cjs');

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
