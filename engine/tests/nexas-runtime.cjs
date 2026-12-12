// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const sample=require('./nexas-aikiss.json');
const {sjis}=require('../../validation/helpers/engine-fixtures.cjs');
const seed=require('../../The Seed/nexas/ai-kiss-3-sexy/game.json');
function word(n){const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;}
function excerpt({bare=false,decorated=false}={}){
  // Keep the original instruction and string indices; unused slots carry no game data.
  const code=Buffer.alloc(850*8);
  for(const [at,b64] of sample.code)Buffer.from(b64,'base64').copy(code,at*8);
  const strings=Array.from({length:24},()=>Buffer.alloc(0));
  for(const [index,b64] of sample.strings)strings[index]=Buffer.from(b64,'base64');
  if(decorated)strings[5]=sjis('　@r春菜@はるな@　');
  const program=bare?Buffer.concat([code.subarray(806*8,807*8),code.subarray(228*8,238*8),code.subarray(809*8,840*8)]):code;
  return Buffer.concat([...(bare?[]:[word(0)]),word(program.length/8),program,
    word(strings.length),...strings.flatMap(s=>[s,Buffer.alloc(1)])]);
}
// Synthetic scripts preserve the actual stack convention. The same strings
// occur in a different order in the table, and a decoy call in the first code
// section must not turn into a line of the second.
function program(calls,strings,utf8=false){
  const instructions=[];
  const add=(op,value)=>instructions.push(word(op),word(value));
  for(const [service,...args] of calls){
    for(const value of args){
      if(typeof value==='string'){add(0,strings.indexOf(value));add(5,1);}
      else {add(0,value);add(5,0);}
    }
    add(7,args.length*65536+service);
  }
  const init=[word(0),word(1),word(5),word(1),word(7),word(0x101aa)];
  return Buffer.concat([
    ...(utf8?[Buffer.from('VER-1.00\0'),word(0)]:[]),word(3),...init,word(instructions.length/2),...instructions,
    word(strings.length),...strings.flatMap(s=>{
      const bytes=utf8?Buffer.from(s):sjis(s);
      return [...(utf8?[word(bytes.length+1)]:[]),bytes,Buffer.alloc(1)];
    }),
  ]);
}

// CP932 with an EXTRA table. The same FUNC shape has different ids in
// two generations. This fixture exercises a typed concatenation, not a
// text scan: all entries share one pool and several are decoys.
function typedFixture(earlier=false,mixed=false) {
  const code=[],strings=['','未参照'];
  const op=(a,b)=>code.push(word(a),word(b));
  const push=value=>{
    const string=typeof value==='string';
    op(0,string?strings.push(value)-1:value);op(5,Number(string));
  };
  const call=(id,...args)=>{args.forEach(push);op(7,args.length*65536+id);};
  const message=earlier?0x69:0x6f,option=earlier?0x62:0x66;
  const concat=(prefix,body,suffix,operator=9)=>{
    push(1);push(2);push('蓮');
    op(0,strings.push(prefix)-1);op(4,0);
    op(0,strings.push(body)-1);op(6,1);op(operator,1);op(4,0);
    op(0,strings.push(suffix)-1);op(6,1);op(9,1);op(5,1);op(7,0x40000+message);
  };
  call(message,1,2,'','序文');
  if(mixed)call(0x69,3,4,'','別の世代');
  concat(earlier?'@s0410@vA1300012':'@d@m08@v12345678_a',
    earlier?'「@r雨@あめ@」':'ABC「青@i32空」','@k');
  if(earlier)call(0x6a,'次の行');
  else {op(0x42,1);call(0x71,'分岐後の別人');}
  call(option,0,'北',0);call(option,1,earlier?'@r南@みなみ@':'南',0);
  if(!earlier)call(0x67,0,0,1,0);
  call(earlier?0x6e:0x75,'通信中',0);
  call(0x17,'読み込み中');
  call(0x15,0,'完了');
  call(0x23,'通知',0);
  // Do not admit a second string, the wrong profile's service or an
  // expression with a displayable "control" prefix/suffix.
  call(earlier?0x75:0x6e,'別世代の呼出',0);
  call(0x23,'画像名','音声名');
  if(!earlier){call(option,1,'表示されない',0);call(0x67,0,0,1,'不正な表示引数');}
  call(option,'番号ではない','偽の項目',0);
  concat('本文','偽の本文','@k');concat('@m09','別の偽文','末尾');
  concat('@m09','別の演算子','@k',11);
  concat('@m9','欠けた引数','@k');
  concat(earlier?'@i10':'@s1000','別の制御','@k');
  concat('@v12345678extra','不明な音声','@k');
  return Buffer.concat([...(earlier?[word(1),word(7),word(0x4006f)]:[word(0)]),
    word(code.length/2),...code,word(strings.length),
    ...strings.flatMap(text=>[sjis(text),Buffer.alloc(1)])]);
}

function verifyTypedCalls(game,dir){
  const {read}=require('../../services/script-model.cjs');
  const {ScriptLineSync,isBody}=require('../../core/script-line-sync.cjs');
  const files={'extra.bin':typedFixture(),'earlier.bin':typedFixture(true),'conflict.bin':typedFixture(false,true)};
  for(const [name,data] of Object.entries(files))fs.writeFileSync(path.join(dir,name),data);
  const scenes=read(path.dirname(game),path.join(game,'game.exe'),'nexas');
  const scene=name=>scenes.find(s=>s.name===name+'.bin');
  const current=scene('extra'),old=scene('earlier');
  const spoken=current.records.filter(isBody);
  assert.deepEqual(spoken.map(o=>o.text),['序文','ABC「青空」']);
  assert.deepEqual([spoken[1].speaker,spoken[1].voice,spoken[1].voiceOwner],['蓮','12345678_a','蓮']);
  assert.deepEqual(spoken[1].controls,[
    {at:0,type:'unknown',value:'@d'},{at:0,type:'unknown',value:'@m08'},
    {at:5,type:'unknown',value:'@i32'},{at:7,type:'wait'},
  ]);
  const body=old.records.filter(isBody);
  assert.deepEqual(body.map(o=>o.text),['序文','「雨」','次の行']);
  assert.deepEqual([body[1].readings,body[1].voice,body[1].voiceOwner,body[1].controls],[
    [{start:1,end:2,reading:'あめ'}],'A1300012','蓮',[{at:0,type:'unknown',value:'@s0410'},{at:3,type:'wait'}],
  ]);
  assert.equal(body[2].speaker,undefined);
  assert.deepEqual([old.choices[0].after,old.choices[0].partial],[body[2].index,true]);
  assert.deepEqual(old.choices[0].options.map(o=>[o.text,o.conditional,o.target]),
    [['北',true,undefined],['南',true,undefined]]);
  const sync=new ScriptLineSync([old]);
  assert.equal(sync.choiceGroup(['南']),null);
  assert.equal(sync.observe('次の行').id,body[2].id);
  assert.equal(sync.optionsAfter('次の行北南'),null);
  assert.deepEqual(sync.choiceGroup(['南']).options,[old.choices[0].options[1]]);
  assert.deepEqual(old.choices[0].options[1].readings,[{start:0,end:1,reading:'みなみ'}]);
  assert.equal(sync.choiceGroup(['未観測']),null);
  for (const source of [current,old]){
    assert.equal(source.choices.length,1);
    assert.deepEqual(source.choices[0].options.map(o=>o.text),['北','南']);
    const notices=source.records.filter(r=>r.kind==='system');
    assert.deepEqual(notices.map(o=>o.text),['通信中','読み込み中','完了','通知']);
    assert.equal(notices.some(isBody),false);
    assert.equal(source.records.some(o=>o.text==='未参照'),false);
  }
  assert.deepEqual(scene('conflict').records.filter(isBody).map(r=>r.text),['序文']);
  assert.equal(scene('conflict').records.some(r=>r.kind==='system'),false);
  for(const name of Object.keys(files))fs.unlinkSync(path.join(dir,name));
}

function verifyFields(game,dir){
  const {read}=require('../../services/script-model.cjs');
  const fields=()=>read(path.dirname(game),path.join(game,'game.exe'),'nexas');
  const [actual]=fields();
  const spoken=actual.records.find(r=>r.kind==='dialogue');
  assert.deepEqual([spoken.speaker,spoken.voice,spoken.voiceOwner],['謎の声','37020000','謎の声']);
  assert.deepEqual(actual.choices[0].options.map(o=>o.target),[undefined,undefined],
    'selector indices and a truncated conditional are not choice targets');

  const name='燕@？？？',message='@vA_1「@r春@はる@@k」',notice='通信中',empty='',first='北',second='南';
  const dual=program([
    [0x1a9,name],[0x1aa,message],[0x1ab,message],[0x5e,'続く'],
    [0x56,0,first,0],[0x56,1,second,0],[0x1d,0,notice],
    [0x1a9,empty],[0x5d,5,6,7,'風の音'],[0x1ab,'別の履歴'],
    [0x1a9,3],[0x1aa,'可変名'],[0x18b,'効果音'],
  ],[empty,'ダミー',second,notice,first,message,name,'可変名','続く','風の音','別の履歴','効果音']);
  const verBody='@hFace_1🌟@t0100@r月@つき@@n空@k',multi='@vA@vB「声」';
  const ver=program([[0x6f,1,7,'春菜',verBody],[0x71,multi],[0x66,0,first,0],[0x67,0,0,1,0],[0x71,'後続']],
    [empty,'ダミー',verBody,multi,'春菜',first,'後続'],true);
  const only=program([[0x66,0,first,0],[0x66,1,0,0],[0x67,0,0,1,0]],[empty,'ダミー',first],true);
  const files={'dual.bin':dual,'ver.bin':ver,'only.bin':only};
  for(const [file,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,file),bytes);
  const list=fields(),get=name=>list.find(s=>s.name===name+'.bin');
  const {scriptFields}=require('../../core/script-line-sync.cjs');
  const old=get('dual'),lines=old.records.filter(r=>!['speaker-name','choice'].includes(r.kind));
  assert.deepEqual(lines.map(r=>[r.kind,r.text]),[
    ['dialogue','「春」'],['dialogue','続く'],['system',notice],['narration','風の音'],['unknown','可変名']
  ]);
  assert.deepEqual([lines[0].speakerId,lines[0].speaker,scriptFields(lines[0]).hiddenName,
    lines[0].voiceOwner,lines[0].backlog,lines[1].speakerId,lines[3].backlog,lines[4].role],
    ['燕','？？？',true,'燕',true,'燕',undefined,'body']);
  assert.deepEqual(old.choices[0].options.map(o=>o.text),[first,second]);
  assert.equal(old.choices[0].after,lines[1].index);
  const rich=get('ver').records.filter(r=>r.kind==='dialogue');
  assert.equal(rich.length,2);
  assert.deepEqual([rich[0].text,rich[0].readings,scriptFields(rich[0]).controls],[
    '🌟月\n空',[{start:2,end:3,reading:'つき'}],
    [{at:0,type:'face',value:'Face_1'},{at:2,type:'pause',value:'0100'},{at:3,type:'break'},{at:5,type:'wait'}]
  ]);
  assert.deepEqual([rich[1].speaker,rich[1].voice,rich[1].voiceTracks],
    ['春菜',undefined,[{voice:'A'},{voice:'B'}]]);
  assert.deepEqual(get('only').choices[0],{
    id:'only.bin#22/menu',after:-1,options:[{text:first}],partial:true,
  });
  for(const file of Object.keys(files))fs.unlinkSync(path.join(dir,file));
}

require('./semantic-replay.cjs')('nexas',async({game,hook,refresh})=>{
  const dir=path.join(game,'script');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,sample.scene),excerpt());
  verifyTypedCalls(game,dir);
  verifyFields(game,dir);
  await refresh(seed);
  const line='「蓮君……蓮君。わたしの声が聞こえていますか……」';
  hook.emitSource(line,'live','NeXAS',1);
  assert.equal(hook.state.hookScriptFields?.voice,'37020000');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSourceKind,hook.state.hookSpeaker,hook.state.hookScriptId],['dialogue','謎の声','01_01_00.bin#237']);
  assert.equal(hook.scriptSync.observe(line).voice,'37020000');
  assert.equal(hook.scriptSync.observe('謎の声').kind,'speaker-name');
  assert.equal(hook.scriptSync.observe('声が、聞こえる。\nここは一体……俺は、今どうなって……。').kind,'narration');
  assert.deepEqual(hook.scriptSync.choiceGroup(['１・ちょっと教えて欲しい']).options.map(o=>o.text),
    ['１・ちょっと教えて欲しい','２・当然みんなの事はちゃんと知ってる']);
  assert.equal(hook.scriptSync.observe('最初に戻りました'),undefined);
  const extra='パッチで加わった台詞です';
  fs.writeFileSync(path.join(dir,sample.scene),excerpt({bare:true,decorated:true}));
  await refresh(seed);
  assert.equal(hook.scriptSync.observe(line).speaker,'春菜');
  assert.equal(hook.scriptSync.observe('春菜').kind,'speaker-name');
  assert.deepEqual(hook.scriptSync.choiceGroup(['１・ちょっと教えて欲しい']).options.map(o=>o.text),
    ['１・ちょっと教えて欲しい','２・当然みんなの事はちゃんと知ってる']);
  fs.renameSync(dir,path.join(game,'unavailable'));
  await refresh(seed);assert.equal(hook.scriptSync,null);
  hook.emitSource(line,'live','NeXAS',2);assert.equal(hook.state.hookSource,line);
}).catch(e=>{console.error(e);process.exitCode=1;});
