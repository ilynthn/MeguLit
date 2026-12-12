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

const words=(...values)=>{
  const b=Buffer.alloc(4*values.length);
  values.forEach((v,i)=>b.writeInt32LE(v,i*4));
  return b;
};
const op=n=>Buffer.from([n]), push=(value,type=10)=>Buffer.concat([op(2),words(type,value)]);
function explicitMessages(root) {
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
  const dat=sceneData(code,strings);
  const gameexe=['#MWND.002.WINDOW_POS = -12, 410','#MWND.002.WINDOW_SIZE = 1280, 206',
    '#MWND.002.MOJI_SIZE = 26','#MWND.002.NOVEL_MODE = 1'].join('\n');
  const [{records}]=extract(root,[{name:'commands',dat,source:'message'}],{gameexe,names:{hidden:'？？？'}});
  return records.filter(r=>r.kind!=='speaker-name');
}

function sceneData(code,strings,labels=[]) {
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
  const start=header.length+8+4*labels.length;
  words(header.length,start,code.length,start+code.length,strings.length,start+code.length+table.length).copy(header);
  if(labels.length) words(header.length+8,labels.length).copy(header,7*4);
  words(header.length,1,header.length+4,1).copy(header,29*4);
  return Buffer.concat([header,words(0,1,...labels),code,table,...encoded]);
}

const join=(...parts)=>Buffer.concat(parts);
const line=n=>join(op(1),words(n));
const literal=i=>push(i,20);
const text=i=>join(literal(i),op(49),words(0));
const pop=form=>join(op(3),words(form));
const cmd=(id,args=[],{variant=0,member,ret=0,named=[],flag=false}={})=>join(
  op(8),push(id),...(member==null?[]:[push(member)]),...args,op(48),
  words(variant,args.length,...args.map(a=>a.readInt32LE(1)).reverse(),named.length,...[...named].reverse(),ret),
  flag?words(0):words()
);

function offlineMenu({receiver=90,extra=words(),invalidLabel=false,named=4,compare=16,firstIndex=2,
  defaultArm=false,badFallback=false}={}) {
  const strings=['山へ','余白','海へ','先頭'];
  const ref=n=>join(op(8),push(27),push(-1),push(n));
  const testCase=(idx,label)=>join(op(4),words(10),push(idx),op(34),words(10,10),op(compare),op(17),words(label));
  const assignment=join(op(32),words(13,10,1));
  const go=id=>join(op(16),words(id));
  const head=join(text(3),cmd(14),line(1),ref(90),
    cmd(76,[literal(0),literal(1),push(3),push(4),literal(2),push(1),push(2),push(2)],{named:[named],ret:10,flag:true}),
    assignment,line(2),cmd(1),pop(0),line(3),cmd(11),pop(0),extra,
    line(4),ref(receiver),op(5),testCase(firstIndex,1),testCase(0,2),pop(10),go(3));
  // A real case can assign a flag before jumping, so its entry is the
  // compiler-generated POP rather than the last goto's destination.
  const first=join(pop(10),line(5),ref(3),push(1),assignment,go(0));
  const second=join(pop(10),line(6),go(0));
  const code=join(head,first,second,defaultArm?join(line(7),cmd(11),pop(0),go(0)):words(),op(22));
  const labels=[code.length-1,head.length,head.length+first.length+(invalidLabel?1:0),
    head.length+first.length+second.length-(badFallback?1:0)];
  const dat=sceneData(code,strings,labels);
  const source='C[90]=selbtn(山へ,余白,3,4,海へ,1,2,sync_type=2)\nselpoint\nclear\nSWITCH(C[90]){\ncase(02) C[3]=1\ncase(00)\n}';
  return {scene:{name:'selection',dat,source},labels};
}

test('Siglus explicit field frames follow the compiled menu result and separate saved history from new messages',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'siglus-fields-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'native'));
  fs.copyFileSync(process.env.TEST_ENGINE,bridge.executable(root));
  const read=(sc,fields=true)=>extract(root,[sc],{fields})[0];

  await t.test('SELBTN keeps visible indices and maps each comparison to a byte offset including case side effects',()=>{
    const {scene,labels}=offlineMenu();
    const m=read(scene);
    const expected=[['山へ','selection@'+labels[2],'byte'],['海へ','selection@'+labels[1],'byte']];
    assert.deepEqual(m?.choices[0]?.options.map(o=>[o.text,o.target,o.targetKind]),expected);
    assert.deepEqual(m.records.filter(r=>r.kind==='choice').map(o=>[o.text,o.target,o.targetKind]),expected);
    assert.equal(m.choices[0].after,0);
    assert.deepEqual(read(scene,false).records.map(r=>r.text),['先頭']);
  });

  await t.test('an overwritten register, other condition, intervening call or mid-operand label cannot prove a switch target',()=>{
    for(const mutation of [{receiver:91},{invalidLabel:true},{badFallback:true},{compare:17},{extra:cmd(74,[literal(0)])},
      {extra:join(line(3),op(8),push(27),push(-1),push(90),push(1),op(32),words(13,10,1))}]){
      const m=read(offlineMenu(mutation).scene);
      assert.deepEqual(m?.choices[0]?.options.map(o=>[o.text,o.target]),[['山へ',undefined],['海へ',undefined]]);
    }
    assert.deepEqual(read(offlineMenu({named:999}).scene).choices,[]);
  });

  await t.test('an unmatched item follows the compiled default or exit, never a case with the wrong number',()=>{
    for(const defaultArm of [true,false]){
      const {scene,labels}=offlineMenu({firstIndex:14,defaultArm});
      const actual=read(scene)?.choices[0]?.options.map(o=>o.target);
      assert.deepEqual(actual,['selection@'+labels[2],'selection@'+labels[3]]);
      assert.equal(labels[0]===labels[3],!defaultArm);
    }
  });

  await t.test('a typed IF on the same slot has a fallthrough too, while a later unrelated IF proves nothing',()=>{
    const strings=['進む','戻る','余白','start_hook'];
    const ref=n=>join(op(8),push(83),push(0),push(-1),push(n));
    const selection=join(line(1),ref(2),cmd(76,[push(18),literal(0),literal(1),push(2),
      push(4),literal(2),push(3),push(4),literal(3),push(2)],{named:[2,4],variant:1,ret:10,flag:true}),
      op(32),words(13,10,1));
    const show=join(line(6),op(16),words(0),op(16),words(1));
    const menu=(key=2,extraLabel=false,invalid=false)=>{
      const head=join(selection,line(5),ref(key),op(5),push(1),op(34),words(10,10),op(16),op(18),words(2));
      const code=join(head,show,line(7),op(22)),end=head.length+show.length;
      const labels=[0,end,end+(invalid?1:0)];
      if(extraLabel)labels.push(selection.length);
      const source='L[2]=selbtn(18,\n進む,戻る,2,4,\n余白,3,4,sel_start_call_scn="start_hook",sync_type=2\n)\nIF(L[2]==1){\ngoto #again\n}';
      return {options:read({name:'if',dat:sceneData(code,strings,labels),source})?.choices[0]?.options,end};
    };
    const {options,end}=menu();
    assert.deepEqual(options?.map(o=>[o.text,o.target,o.targetKind]),[['進む','if@'+end,'byte'],['戻る','#again','label']]);
    for(const m of [menu(3),menu(2,true),menu(2,false,true)]) {
      assert.deepEqual(m.options?.map(o=>o.target),[undefined,undefined]);
    }
  });

  const history=(member,args=[],variant=0)=>join(cmd(145,args,{member,variant}),pop(0));
  const strings=['場面名','確認','🌸朝','葵','保存した台詞','次の朝','追記'];
  const code=join(cmd(74,[literal(0)]),cmd(0,[literal(1)]),cmd(54,[push(9)]),
    cmd(18,[push(21)],{flag:true}),text(2),cmd(85),cmd(54,[push(1500)]),cmd(11),
    history(2),line(2),history(4,[push(421),push(12)],1),line(3),history(5,[literal(3)]),line(4),history(3,[literal(4)]),
    text(5),cmd(55,[push(360)],{ret:10}),cmd(14),op(22));
  const scene={name:'fields',dat:sceneData(code,strings),source:'message'};
  await t.test('an explicit PCK read enables detailed frames and cannot seed the live worker cache',async t=>{
    const source=require('../../services/original-engines/siglus-source.cjs');
    const pck=require('../../services/original-engines/siglus-pck.cjs');
    const scripts=require('../../services/script-model.cjs');
    const exe=path.join(root,'SiglusEngine.exe');
    // Only the caller sees the synthetic unpacked pair. The worker opens
    // an empty pack and must never receive the caller's offline rows.
    fs.writeFileSync(path.join(root,'Scene.pck'),Buffer.alloc(92));
    t.mock.method(source,'sources',()=>[{name:'fields.ss',raw:Buffer.from('\uFEFFmessage','utf16le')}]);
    t.mock.method(pck.engine,'scenes',()=>[{name:'fields.dat',read:()=>scene.dat}]);
    const offline=scripts.read(root,exe,'siglus-pck');
    assert.deepEqual(offline?.[0]?.records.map(r=>r.text),['場面名','確認','🌸朝','保存した台詞','次の朝']);
    const live=pck.semanticScenes(root,root,{live:true});
    assert.deepEqual(live,extract(root,[{...scene,name:'fields.dat'}]));
    const hooks={setScriptModel(model){this.model=model;}};
    await bind(hooks,root,exe,{engine:'siglus',source:{scriptSemantics:true}});
    assert.equal(hooks.semanticBinding.id,'siglus-pck');
    assert.ok(hooks.semanticBinding.fingerprint);
    assert.equal(hooks.model,null);
    assert.deepEqual(scripts.read(root,exe,'siglus-pck'),offline);
  });

  await t.test('SET_TITLE, MESSAGE_BOX and MSGBK writes have distinct non-body roles and do not bind a live name',()=>{
    const m=read(scene);
    assert.deepEqual(m?.records.map(r=>[r.kind,r.text]),[['title','場面名'],['system','確認'],['narration','🌸朝'],
      ['recollection','保存した台詞'],['narration','次の朝']]);
    const log=m.records[3];
    assert.deepEqual([log.role,log.backlog,log.speaker,log.voice,log.voiceOwner],['history',true,'葵','421','12']);
    assert.equal(m.records[4].speaker,undefined);
    assert.equal(m.records[4].voice,undefined);
    const {isBody}=require('../../core/script-line-sync.cjs');
    assert.deepEqual(m.records.filter(isBody).map(r=>r.text),['🌸朝','次の朝']);
    assert.deepEqual(read(scene,false).records.map(r=>r.text),['🌸朝','次の朝']);
  });
  await t.test('a timed wait stays at the active UTF-16 offset and a voice wait does not imply a new clip',()=>{
    const m=read(scene),row=m.records.find(r=>r.text==='🌸朝');
    assert.deepEqual(row.controls,[{type:'waitVoice',at:3},{type:'pause',at:3,value:'1500ms'},{type:'clear',at:3}]);
    assert.equal(row.voice,'21');
    assert.equal(m.records.at(-1).controls[0].value,'360ms');
    assert.deepEqual(read(scene,false).records[0].controls,[{type:'clear',at:3}]);
  });
  await t.test('a branch, a different log entry and unresolved operands cannot lend a speaker, voice or duration',()=>{
    const code=join(history(2),history(5,[literal(3)]),history(4,[push(11)]),history(2),
      history(3,[literal(4)]),history(5,[literal(3)]),op(16),words(0),history(3,[literal(6)]),
      cmd(74,[push(3)]),text(5),cmd(54,[push(-1)]),cmd(54,[push(0)]),cmd(55,[push(8)]),
      cmd(99,[],{ret:10}),cmd(14),op(22));
    const m=read({name:'barriers',dat:sceneData(code,strings),source:'message'});
    assert.deepEqual(m?.records.map(r=>r.text),['保存した台詞','追記','次の朝']);
    assert.ok(m.records.every(r=>!r.speaker&&!r.voice));
    assert.deepEqual(m.records[2].controls.map(c=>c.type),['waitVoice','wait','clear']);
  });
  await t.test('a branch joining inside the log or just before a wait breaks the association',()=>{
    const start=join(history(2),history(5,[literal(3)]),history(4,[push(11)]));
    const body=join(start,line(2),history(3,[literal(4)]),text(2));
    const code=join(body,cmd(54,[push(1000)]),cmd(11),history(1,[literal(6)]),op(22));
    const m=read({name:'joins',dat:sceneData(code,strings,[start.length,body.length]),source:'message'});
    assert.deepEqual(m?.records.map(r=>[r.role,r.text,r.voice,r.speaker]),[
      ['history','保存した台詞',undefined,undefined],[undefined,'🌸朝',undefined,undefined],
      ['history','追記',undefined,undefined]]);
    assert.deepEqual(m.records[1].controls,[{type:'clear',at:3}]);
  });
});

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
