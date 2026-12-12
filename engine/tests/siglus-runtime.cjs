// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const os = require('node:os'), zlib = require('node:zlib');
const test = require('node:test');
const {profileFor} = require('../../core/profiles/index.cjs');
const {HookNative} = require('../../core/hook-native.cjs');
const {bind} = require('../../services/script-model.cjs');
const bridge = require('../../services/original-engines/rust-reader.cjs');

// 銀色、遥か（银色遥远）: compiled opcode excerpts with their original string
// IDs, read flags and source lines. Omitted code is padding. Each fixture records its full DAT hash.
function extract(root, scenes, settings={}) {
  return bridge.extract(root,(work,out)=>{
    const fields = [Buffer.from(JSON.stringify(settings))];
    for(const sc of scenes) fields.push(Buffer.from(sc.name),Buffer.from(sc.dat,'base64'),Buffer.from(sc.source));
    const input=path.join(work,'scenes.bin');
    fs.writeFileSync(input,Buffer.concat(fields.flatMap(b=>{const n=Buffer.alloc(4);n.writeUInt32LE(b.length);return [n,b];})));
    return ['parse','siglus',input,out];
  });
}

function explicitMessages(root) {
  const words=(...values)=>{
    const b=Buffer.alloc(4*values.length);
    values.forEach((v,i)=>b.writeInt32LE(v,i*4));
    return b;
  };
  const op=n=>Buffer.from([n]), push=(value,type=10)=>Buffer.concat([op(2),words(type,value)]);
  const name=i=>Buffer.concat([push(i,20),op(50)]);
  const text=i=>Buffer.concat([push(i,20),op(49),words(0)]);
  const call=(id,args=[],variant=args.length,read=false)=>Buffer.concat([
    op(8),push(id),...args.map(v=>push(v)),op(48),words(variant,args.length,...args.map(()=>10),0,0),read?words(0):words()
  ]);
  const code=Buffer.concat([
    // KOE preceding NAME binds to the new message even when the old line had no R.
    text(7),call(8,[2]),call(18,[51010,61],1,true),name(0),text(1),call(13),
    call(16,[44]),text(2),call(16),text(3),call(115),
    text(4),call(14),
    call(18,[61020,62],1,true),call(68),
    // set_mwnd(1 + 2) carries an expression, not a literal window number.
    op(8),push(8),push(1),push(2),op(34),words(10,10),op(1),op(48),words(1,1,10,0,0),
    text(5),call(21),call(11),
    // A typed set_namae and PRINT pair uses literal operands, without CD_NAME / CD_TEXT.
    call(8,[9]),call(16,[18]),call(18,[71030],0,true),
    op(8),push(156),push(0,20),op(48),words(0,1,20,0,0),
    op(8),push(12),push(8,20),op(48),words(1,1,20,0,0,0),
    call(12,[25],0,true),call(14),
    op(16),words(0),text(9),call(11),
    // A non-message instruction operand and a malformed tail must never produce dialogue.
    op(32),text(6),op(255),text(6)
  ]);
  const strings=['hidden','🌸花','光','空','春風','雨','誤読','前置き','得点','終わり'];
  let offset=0;
  const index=[],encoded=[];
  for (const [i,s] of strings.entries()) {
    index.push(words(offset,s.length));
    offset+=s.length;
    const b=Buffer.from(s,'utf16le');
    for(let j=0;j<b.length;j+=2)b.writeUInt16LE(b.readUInt16LE(j)^((i*0x7087)&65535),j);
    encoded.push(b);
  }
  const header=Buffer.alloc(132),table=Buffer.concat(index);
  const start=header.length+8;
  words(header.length,start,code.length,start+code.length,strings.length,start+code.length+table.length).copy(header);
  words(header.length,1,header.length+4,1).copy(header,29*4);
  const dat=Buffer.concat([header,words(0,1),code,table,...encoded]);
  const gameexe=['#MWND.002.WINDOW_POS = -12, 410','#MWND.002.WINDOW_SIZE = 1280, 206',
    '#MWND.002.MOJI_SIZE = 26','#MWND.002.NOVEL_MODE = 1'].join('\n');
  const [{records}]=extract(root,[{name:'commands',dat,source:'message'}],{gameexe,names:{hidden:'？？？'}});
  return records.filter(r=>r.kind!=='speaker-name');
}

function verifyPresentation([,a,b,c,d,e]) {
  assert.deepEqual(a.window,{type:'nvl',id:'2',x:-12,y:410,w:1280,h:206});
  assert.deepEqual(a.effects,[{type:'size',start:0,end:3,value:'26'},{type:'size',start:3,end:4,value:'44'},
    {type:'size',start:4,end:5,value:'26'}]);
  assert.equal(a.size,undefined);
  assert.deepEqual(a.controls,[{at:3,type:'wait'},{at:5,type:'wait'},{at:5,type:'page'},{at:5,type:'clear'}]);
  assert.deepEqual([b.window,b.size,b.voice,b.voiceOwner],[a.window,26,undefined,undefined]);
  assert.deepEqual(b.controls,[{at:2,type:'wait'},{at:2,type:'clear'}]);
  assert.deepEqual([c.window,c.size,c.voice,c.voiceOwner],[undefined,undefined,undefined,undefined]);
  assert.deepEqual([d.window,d.size,d.speaker,d.voice,d.voiceOwner],[{id:'9'},18,'？？？','71030',undefined]);
  assert.deepEqual([e.window,e.size,e.voice],[undefined,undefined,undefined]);
  assert.deepEqual(c.controls,[{at:1,type:'wait'},{at:1,type:'clear'}]);
}

test('Siglus compiled scenes reach the reader',async t=>{
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'siglus-replay-'));
  try {
    const native = path.join(root,'native');
    fs.mkdirSync(native);
    fs.copyFileSync(process.env.TEST_ENGINE, bridge.executable(root));
    const rows=explicitMessages(root);
    await t.test('PRINT is text but opcode-shaped operands and malformed tails are not',()=>{
      assert.deepEqual(rows.map(r=>r.text),['前置き','🌸花光空','春風','雨','得点25','終わり']);
    });
    await t.test('KOE belongs to the line after NAME even without a preceding R',()=>{
      const [intro,a]=rows;
      assert.deepEqual([intro.window,intro.voice,intro.voiceOwner],[undefined,undefined,undefined]);
      assert.deepEqual([a.speakerId,a.speaker,a.voice,a.voiceOwner],['hidden','？？？','51010','61']);
    });
    await t.test('window geometry, mixed font sizes and message flow',()=>verifyPresentation(rows));
    const hook = new HookNative({native,hook:root,logs:root},()=>{},()=>{});
    clearInterval(hook.timer); hook.trace = ()=>{};
    const profile=profileFor({engine:'SiglusEngine'});
    assert.equal(profile.source.scriptSemantics,true);
    const fixture=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'siglus-ginharu.gz'))));
    const records=extract(root,fixture);
    hook.setScriptModel(records);
    const line='「…それで、遅刻してしまったというわけか」';
    await t.test('an IF-dispatched menu keeps its real buttons and scene text',()=>{
      const body='空欄があります。';
      hook.emitSource(body,'live','SiglusEngine',1);
      assert.equal(hook.state.hookScriptFields?.kind,'narration');
      assert.equal(hook.state.hookScriptFields.read,'unknown');
      assert.equal(hook.state.hookSource,body);
      assert.equal(hook.state.hookSourceKind,'narration');
      assert.ok(hook.state.hookScriptId.startsWith('_00name_cng.dat#'));
      const choice=hook.scriptSync.choiceGroup(['名前を書きなおす']);
      assert.deepEqual(choice?.options.map(o=>[o.text,o.target]),[['これでＯＫ',undefined],['名前を書きなおす','#name_chg']]);
      assert.equal(hook.scriptSync.choiceGroup(['■位置ずらし用■']),null);
      assert.equal(hook.semanticTranslation(body),true);
    });
    await t.test('a standalone KOE survives the name opcode',()=>{
      const original=fixture[0];
      // Keep the trial's exact compiled bytes and read flags. Move only the source
      // annotation onto the preceding blank line so the body cannot restore voice.
      const source=original.source.replace(/\n([ \t]*\r?\n)(KOE\(110200022,061\))【体育教師】/,'\n$2$1【体育教師】');
      assert.notEqual(source,original.source);
      hook.setScriptModel(extract(root,[{...original,source}]));
      try {
        hook.emitSource(line,'live','SiglusEngine',2);
        assert.equal(hook.state.hookSpeaker,'体育教師');
        assert.equal(hook.scriptSync.observe(hook.state.hookSource).voice,'110200022');
        assert.equal(hook.scriptSync.observe(hook.state.hookSource).voiceOwner,'61');
        assert.equal(hook.scriptSync.observe('「…はい、すみません…」').voice,undefined);
      } finally {hook.setScriptModel(records);}
    });
    await t.test('a name-prefixed hook line resolves to the same authored position',()=>{
      const prefixed='【体育教師】'+line;
      const expected=hook.scriptSync.observe(line);
      assert.equal(hook.semanticTranslation(prefixed),true);
      hook.emitSource(prefixed,'live','SiglusEngine',3);
      assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker,
        hook.state.hookScriptId],[line,'dialogue','体育教師',expected.id]);
      assert.equal(hook.scriptSync.observe(prefixed).id,expected.id);
      assert.equal(hook.semanticTranslation('体育教師'),false);
    });
    hook.emitSource(line,'live','SiglusEngine',1);
    assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[line,'dialogue','体育教師']);
    assert.equal(hook.scriptSync.observe(line).voice,'110200022');
    assert.ok(hook.state.hookScriptId.startsWith(fixture[0].name+'#'));
    assert.equal(hook.scriptSync.observe('体育教師').kind,'speaker-name');
    assert.equal(hook.scriptSync.observe('…入学式には、ぎりぎり間に合った。').kind,'narration');
    assert.equal(hook.semanticTranslation('選択肢（挨拶する，様子を見る）'),false);
    assert.deepEqual(hook.scriptSync.choiceGroup(['様子を見る']).options.map(o=>o.text),['挨拶する','様子を見る']);
    const ruby=records.flatMap(s=>s.records).find(r=>r.readings?.some(v=>v.reading==='ゆづき'));
    assert.ok(ruby);
    const span=ruby.readings.find(v=>v.reading==='ゆづき');
    assert.equal(ruby.text.slice(span.start,span.end),'雪月');
    // Both existing Seeds can use a localized message database. Source binding must yield to it.
    fs.mkdirSync(path.join(root,'dat'));
    const dbs=require('../../validation/helpers/siglus-dbs-table.cjs');
    fs.writeFileSync(path.join(root,'dat','text00.dbs'),dbs([['【体育教師】',line,line,20]],[50,0,2,500]));
    fs.writeFileSync(path.join(root,'Scene.pck'),Buffer.alloc(92));
    for(const slug of ['clannad','summer-pockets']) {
      const seed=require('../../The Seed/siglus/'+slug+'/game.json');
      const exe=path.join(root,'SiglusEngine_Steam.exe');
      const previous=profileFor({engine:'siglus',exe,exeSha256:seed.builds[0],title:seed.match?.titles?.[0]});
      assert.equal(previous.gameKey,slug);
      await bind(hook,root,exe,previous,true);
      assert.equal(hook.scriptSync,null);
      assert.equal(hook.semanticTranslation(line),true);
      hook.emitSource(line,'live','SiglusEngine',2);
      assert.equal(hook.state.hookSource,line);
    }
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});
