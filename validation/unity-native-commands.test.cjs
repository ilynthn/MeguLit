// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const scripts=require('../services/script-model.cjs');
const assets=require('../services/original-engines/unity-assets.cjs');
const {isBody,scriptFields}=require('../core/script-line-sync.cjs');

function replay(t,lines){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'unity-story-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'Demo_Data/StreamingAssets/scenario01.txt'),data=Buffer.from(lines.join('\r\n'));
  fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);
  const original=assets.parse(data), model=assets.semanticScenes?.(dir)||[];
  if(model.length){
    assert.deepEqual(scripts.read(dir,path.join(dir,'Demo.exe'),'unity-assets'),model);
    assert.deepEqual(assets.parse(data),original);
  }
  return {original,model,records:model[0]?.records||[],choices:model[0]?.choices||[]};
}

test('Unity MesSta preserves named label jumps, dated hints, character ruby and notes outside the dialogue flow',t=>{
  const {records,original}=replay(t,[
    '#X(opening)','#L(5/3(水) 朝)','#MesName(%rbs春{はる}%rbe@s%rbs空{そら}%rbe)',
    '#MesSta(001,1)','風が吹いた。','#MesEnd()','#Tips(海辺の町,2,12,721)',
    '#Jump(coast)','#X(coast)','#MesSta()','朝になった。','#MesEnd()',
  ]);
  assert.deepEqual(records.map(r=>r.command||r.kind),['X','L','speaker-name','MesSta','Tips','Jump','X','MesSta']);
  assert.deepEqual(records.filter(isBody).map(r=>r.text),['風が吹いた。','朝になった。']);
  const [label,prompt,name,body,note,jump,,last]=records;
  assert.deepEqual([label.lineId,prompt.kind,prompt.text],['opening','ui','5/3(水) 朝']);
  assert.deepEqual(name.readings,[{start:0,end:1,reading:'はる'},{start:2,end:3,reading:'そら'}]);
  assert.deepEqual([body.speaker,body.voice,last.speaker],['春 空',undefined,undefined]);
  assert.equal(last.kind,'unknown');
  assert.deepEqual([note.kind,note.text,note.lineId],['ui','海辺の町','721']);
  assert.deepEqual([jump.target,scriptFields(jump).targetKind],['coast','label']);
  assert.deepEqual(original.lines,['風が吹いた。','朝になった。']);
});

test('Unity MesSta decodes exact choice arity, nesting, ruby and palette without manufacturing destinations',t=>{
  const {records,choices}=replay(t,[
    '#MesSta()','どこに行く？','#MesEnd()',
    '#Select(2,%co2<b>海</b>へ%coe,%rbs山(やま)%rbeへ(春,秋))',
    '#Jump(unknown)','#Select(3,不足,無効)','#Select(2,先へ,)','#Select(1,未完(',
    '#X(repeated)','#X(repeated)','#Jump(repeated)','#Jump(%current)',
  ]);
  assert.deepEqual(choices.map(g=>g.options.map(o=>o.text)),[['海へ','山へ(春,秋)']]);
  assert.equal(choices[0].after,records.find(isBody).index);
  const [a,b]=records.filter(row=>row.kind==='choice');
  assert.deepEqual(a.effects,[{type:'bold',value:'true',start:0,end:1},{type:'palette',value:'2',start:0,end:2}]);
  assert.deepEqual(b.readings,[{start:0,end:1,reading:'やま'}]);
  assert.ok(choices[0].options.every(option=>option.target===undefined));
  assert.ok(records.filter(r=>r.command==='Jump').every(r=>r.target===undefined));
});

test('Unity MesSta rejects resource-only and incomplete fragments while retaining complete blocks in order',t=>{
  const {records}=replay(t,[
    '#MesName(夏)','#MesSta()','最初の文。','#MesEnd()',
    '#Select(1,前へ)','#MesSta()','未確定。','#Select(2,一,二)','#Tips(未確定,1,1,2)',
    '#MesSta()','次の文。','#MesEnd()','#L(終わり)',
  ]);
  assert.deepEqual(records.filter(r=>r.kind!=='speaker-name').map(r=>r.text),['最初の文。','前へ','次の文。','終わり']);
  for(const input of [['#X(x)','#Select(1,選択肢)'],['#L(夕方)','#MesSta()','#MesEnd()'],
    ['#MesSta()','まだ終わらない。','#Tips(場所,1,1,2)']])assert.deepEqual(replay(t,input).model,[]);
});
