// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {textBundle}=require('./helpers/naninovel-bundle.cjs');
const {serializedFile}=require('./helpers/utage-book.cjs');
const {packBundle}=require('../services/original-engines/utage-embedded.cjs')._internal;
const scripts=require('../services/script-model.cjs');
const engines='../services/original-engines/';
const pwaat=require(engines+'pwaat.cjs'), gk=require(engines+'capcom-msg.cjs'), vgp=require(engines+'vgprompter.cjs');

function install(t,files) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'unity-commands-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const [name,data] of Object.entries(files)){
    const file=path.join(root,'Demo_Data/StreamingAssets',name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,data);
  }
  return root;
}
function read(engine,root) {
  const original=()=>({sources:engine.sources(root),scenes:engine.scenes(root).map(s=>[s.name,engine.parse(s.read())])});
  const before=original(), models=engine.semanticScenes?.(root)||[];
  assert.deepEqual(original(),before);
  return {models,original:before.scenes,rows:models.flatMap(scene=>scene.records)};
}
const word=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const encoded=s=>Array.from(s,c=>c.charCodeAt(0)+0x80);
function mdt(entries) {
  const offsets=[word(entries.length)],data=[];
  let at=(entries.length+1)*4;
  for(const row of entries){
    if(!row){offsets.push(word(0xffffffff));continue;}
    offsets.push(word(at));
    const bytes=Buffer.alloc(row.length*2);
    row.forEach((n,i)=>bytes.writeUInt16LE(n,i*2));
    data.push(bytes);
    at+=bytes.length;
  }
  const key=crypto.pbkdf2Sync('u8DurGE2','6BBGizHE',1000,32,'sha1');
  const cipher=crypto.createCipheriv('aes-128-cbc',key.subarray(0,16),key.subarray(16));
  return Buffer.concat([cipher.update(Buffer.concat([...offsets,...data])),cipher.final()]);
}

test('PWAAT records the speaker operand, palette, speed and wait frames at rendered positions',t=>{
  const ja=mdt([[0x0e,0x200,0x03,2,...encoded('朝'),0x0b,3,...encoded('だ'),0x0c,9,1,0x03,1,
    ...encoded('よ'),2,0x69,0x111,0x222,0x1e,0x333,0x444,0x555,...encoded('次'),0x2e],null,[...encoded('終'),0x0d]]);
  const zh=mdt([[...encoded('清晨'),2,...encoded('下页'),0x2e],null,[...encoded('完'),0x0d]]);
  const root=install(t,{'GS1/scenario/sc0_text.mdt':ja,'GS1/scenario/sc0_text_s.mdt':zh});
  const {rows,original}=read(pwaat,root);
  assert.deepEqual(original[0][1].lines,['朝だ\nよ','次','終']);
  const body=rows.filter(r=>r.role==='body');
  assert.deepEqual(body.map(r=>r.text),original[0][1].lines);
  const [a,b,c]=body;
  assert.equal(a.speakerId,'512');
  assert.equal(a.speaker,undefined);
  assert.equal(a.kind,'unknown');
  assert.deepEqual(a.effects.filter(e=>e.type==='palette').map(e=>[e.start,e.end,e.value]),[[0,3,'2'],[3,4,'1']]);
  assert.deepEqual(a.effects.find(e=>e.type==='speed'),{type:'speed',value:'3',unit:'framesPerChar',start:1,end:4});
  assert.deepEqual(a.controls,[{type:'pause',at:2,frames:9},{type:'wait',at:4},{type:'page',at:4}]);
  assert.deepEqual(b.controls,[{type:'clear',at:1}]);
  assert.equal(c.speakerId,undefined);
  assert.deepEqual(body.map(r=>r.langs?.['zh-Hans']),['清晨','下页','完']);
});

test('PWAAT verifies message slots and local byte addresses without turning control flow into choices',t=>{
  const main=[0x20,2,0x2a,6,2,3], jump=[0x35,1,6,...encoded('空'),0x0d];
  const root=install(t,{'GS2/scenario/ev01_mes.mdt':mdt([main,null,jump,
    [0x20,1,0x2c,99,0x35,1,2,0x35,0x80,6,...encoded('海'),0x0d]])});
  const {rows,models}=read(pwaat,root);
  const branches=rows.filter(r=>r.kind==='system'&&r.target!==undefined);
  assert.deepEqual(branches.map(r=>[r.targetKind,r.target]),[['index',2],['index',2],['index',3],['byte',20+main.length*2+6]]);
  assert.deepEqual(branches.slice(1,3).map(r=>[r.condition,r.selection]),[['6',true],['6',false]]);
  assert.deepEqual(models[0].choices,[]);
});

test('PWAAT ignores bad language companions and truncated instructions, with no names or sounds inferred from text',t=>{
  const root=install(t,{'GS3/scenario/sc2_text.mdt':mdt([[0x20,1,0x30,0x2345,...encoded('「風」'),0x0d],[0x1e,0x2222]]),
    'GS3/scenario/sc2_text_t.mdt':Buffer.from('broken'),'GS3/scenario/sc99_text.mdt':Buffer.from('other')});
  const records=(pwaat.semanticScenes?.(root)||[]).flatMap(s=>s.records);
  const rows=records.filter(r=>r.role==='body');
  assert.deepEqual(rows.map(r=>r.text),['「風」']);
  assert.equal(records.find(r=>r.command==='SetNextNumber').target,undefined);
  assert.ok(rows.every(r=>!r.speaker&&!r.voice&&!r.langs));
});

function scriptmessage(messages){
  const header=[messages.length],body=[];
  messages.forEach((ops,i)=>{
    const words=ops.flatMap(v=>typeof v==='string'?Array.from(v,c=>c.codePointAt(0)):v);
    header.push(i,i,i+20,words.length);
    body.push(...words);
  });
  return Buffer.concat([...header,...body].map(word));
}
const marker=0xffffff;
const gkBundle=(game,id,table)=>['aa/StandaloneWindows64/'+game+'_scriptmessage_'+id+'_assets_all_22ff.bundle',
  textBundle([[game+'_sce1',scriptmessage(table)]])];

test('Capcom GK1 separates page commands and icon operands from text, with message-local language pairing',t=>{
  const root=install(t,Object.fromEntries([
    gkBundle('gk1','jpn',[['朝\n🌸',[marker,0x29,0x57],'を押す',[marker,3,0],'次',[marker,4,0]],['空']]),
    gkBundle('gk1','sim',[['早上',[marker,3,0],'下页',[marker,4,0]],['天空']]),
  ]));
  const {rows,original}=read(gk,root);
  assert.deepEqual(original[0][1].lines,['朝\n🌸Wを押す次','空']);
  const body=rows.filter(r=>r.role==='body');
  assert.deepEqual(body.map(r=>r.text),['朝\n🌸を押す','次','空']);
  assert.deepEqual(body[0].controls,[{type:'icon',value:0x57,at:4},{type:'page',at:7}]);
  assert.deepEqual(body.map(r=>r.langs?.['zh-Hans']),['早上','下页','天空']);
  assert.ok(body.every(r=>r.kind==='unknown'&&!r.speaker&&!r.voice));
});

test('Capcom rejects unknown or truncated commands, preserves later slots and never applies the GK1 menu to GK2',t=>{
  const root=install(t,Object.fromEntries([
    gkBundle('gk1','jpn',[[[marker,0x99,0x3000],'不明'],[[marker,0x11,0x5555]],['本物']]),
    gkBundle('gk1','sim',[['一'],['二'],['正文']]),
    gkBundle('gk2','jpn',[[[marker,0x29,0x57],'別形式'],['次回']]),
  ]));
  const {rows}=read(gk,root);
  assert.deepEqual(rows.filter(r=>r.role==='body').map(r=>r.text),['本物','次回']);
  assert.equal(rows.find(r=>r.text==='本物').langs['zh-Hans'],'正文');
  assert.ok(rows.every(r=>!r.controls));
});

function language(code,groups,loose=false){
  const str=s=>{const b=Buffer.from(s);return Buffer.concat([word(b.length),b,Buffer.alloc((4-b.length%4)%4)]);};
  const data=[Buffer.alloc(28),str('Lines_'+code),word(groups.length)];
  for(const [name,lines] of groups)data.push(str(name),word(lines.length),...lines.map(([id])=>word(id)),
    word(lines.length),...lines.map(([,s])=>str(s)));
  const payload=Buffer.concat(data);
  return Buffer.from(packBundle('CAB-labels',loose?payload:serializedFile([payload]),'2019.4').map(byte=>byte^0x28));
}
const vgpDir='AssetBundles/Windows/';
test('VGPrompter retains per-label hashes, expression slots and text styling without declaring language rows to be dialogue',t=>{
  const root=install(t,{
    [vgpDir+'langja.cy']:language('ja',[['ch1',[[10,'朝の[player]さん<br><i>春</i>'],[20,'<color=#ff0000>花</color>']]]]),
    [vgpDir+'langzh-cn.cy']:language('zh-cn',[['ch1',[[20,'花朵'],[10,'早安[player]']]],['other',[[10,'别章']]]]),
  });
  const {rows,original,models}=read(vgp,root);
  assert.deepEqual(original[0][1].lines,['朝の[player]さん\n春','<color=#ff0000>花</color>']);
  assert.deepEqual(rows.map(r=>[r.lineId,r.text]),[[10,'朝のさん\n春'],[20,'花']]);
  assert.deepEqual(rows[0].refs,[{ref:'player',start:2,end:2}]);
  assert.deepEqual(rows[0].effects,[{type:'italic',value:'true',start:5,end:6}]);
  assert.deepEqual(rows[1].colors,[{start:0,end:1,color:'#ff0000'}]);
  assert.equal(rows[1].langs['zh-Hans'],'花朵');
  assert.equal(rows[0].langs?.['zh-Hans'],undefined);
  assert.ok(rows.every(r=>r.kind==='unknown'&&r.role!=='body'&&!r.speaker&&!r.target));
  assert.deepEqual(models[0].choices,[]);
});

test('VGPrompter refuses a different language object and conflicting hashes within a localized label',t=>{
  const root=install(t,{
    [vgpDir+'langja.cy']:language('ja',[['start',[[33,'表示'],[34,'春']]]]),
    [vgpDir+'langzh-tw.cy']:language('zh-tw',[['start',[[33,'一'],[33,'二'],[34,'春天']]]]),
  });
  const {rows}=read(vgp,root);
  assert.deepEqual(rows.map(r=>r.langs?.['zh-Hant']),[undefined,'春天']);
  const wrong=install(t,{[vgpDir+'langja.cy']:language('en',[['no',[[1,'Other']]]])});
  assert.deepEqual(vgp.semanticScenes(wrong),[]);
  const stray=install(t,{[vgpDir+'langja.cy']:language('ja',[['no',[[1,'日本語']]]],true)});
  assert.deepEqual(vgp.semanticScenes(stray),[]);
});

test('VGPrompter keeps styles and page offsets around multiple substitutions',t=>{
  const root=install(t,{[vgpDir+'langja.cy']:language('ja',[
    ['test',[[0xffffffff,'[a]<b>朝[b]夜</b><page><size=15>春</size>']]],
  ])});
  const [row]=read(vgp,root).rows;
  assert.equal(row?.text,'朝夜春');
  assert.equal(row.lineId,0xffffffff);
  assert.deepEqual(row.refs,[{ref:'a',start:0,end:0},{ref:'b',start:1,end:1}]);
  assert.deepEqual(row.effects.map(r=>[r.type,r.start,r.end]),[['bold',0,2],['size',2,3]]);
  assert.deepEqual(row.controls,[{type:'page',at:2}]);
});

test('PWAAT and Capcom MSG are explicit script readers and VGPrompter is offline-only',t=>{
  const files={
    'GS1/scenario/sc0_text.mdt':mdt([[...encoded('朝'),2]]),
    ...Object.fromEntries([gkBundle('gk1','jpn',[['昼',[marker,4,0]]])]),
    [vgpDir+'langja.cy']:language('ja',[['night',[[5,'夜']]]]),
  };
  const root=install(t,files),exe=path.join(root,'Demo.exe');
  assert.deepEqual([pwaat,gk,vgp].map(engine=>scripts.backend(exe,engine.id)),['pwaat','capcom-msg',null]);
  for(const [engine,word,role] of [[pwaat,'朝','body'],[gk,'昼','body'],[vgp,'夜','resource']]){
    const model=scripts.read(root,exe,engine.id);
    assert.deepEqual(model?.[0].records.map(row=>[row.text,row.role]),[[word,role]]);
    assert.deepEqual(scripts.read(root,exe,engine.id),model);
    assert.deepEqual(engine.semanticSources(root),engine.sources(root));
  }
  const empty=install(t,{});
  for(const engine of [pwaat,gk,vgp]){
    assert.equal(scripts.read(empty,path.join(empty,'Demo.exe'),engine.id),null);
    assert.deepEqual(engine.semanticSources(empty),[]);
  }
});

test('PWAAT records an in-page speaker change without assigning the whole line to either ID',t=>{
  const root=install(t,{'GS3/scenario/sc1_text.mdt':mdt([[
    0x0e,11,...encoded('空'),0x0e,22,...encoded('星'),0x0e,33,0x36,99,0x0d,
  ]])});
  const {rows}=read(pwaat,root);
  const body=rows.find(r=>r.role==='body');
  assert.deepEqual(body?.controls?.filter(c=>c.type==='speaker'),[
    {type:'speaker',at:0,speakerId:'11'},{type:'speaker',at:1,speakerId:'22'},
    {type:'speaker',at:2,speakerId:'33'}]);
  assert.equal(body.speakerId,undefined);
  assert.equal(body.speaker,undefined);
  assert.deepEqual(rows.filter(r=>r.target).map(r=>[r.target,r.targetKind]),[['99','label']]);
});

test('VGPrompter drops ambiguous source keys and never leaves a stale ruby pair across a variable',t=>{
  const root=install(t,{[vgpDir+'langja.cy']:language('ja',[
    ['test',[[3,'一'],[5,'<ruby=あさ>朝</ruby>[who]<ruby=よる>[word]</ruby><ruby=つき>月</ruby>']]],
    ['test',[[3,'二'],[8,'夜'],[8,'夜']]],
  ])});
  const {models,rows}=read(vgp,root);
  assert.deepEqual(rows.map(r=>r.lineId),[5,8]);
  assert.equal(models.length,1);
  assert.deepEqual(rows[0].ruby,[['朝','あさ'],['月','つき']]);
  assert.deepEqual(rows[0].readings,[{start:0,end:1,reading:'あさ'},{start:1,end:2,reading:'つき'}]);
  assert.deepEqual(rows[0].refs.map(r=>r.start),[1,1]);
});
