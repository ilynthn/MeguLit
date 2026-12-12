// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures-bundled.cjs');
const {engines,entries}=require('../services/original-engines/webbundle.cjs');
const rust=require('../services/original-engines/rust-reader.cjs');
const scripts=require('../services/script-model.cjs');
const config=JSON.stringify({scWidth:1280,scHeight:720,numMessageLayers:2,
 messageLayerCurrentPositionX:30,messageLayerCurrentPositionY:490,messageLayerCurrentWidth:1120,
 messageLayerCurrentHeight:190,messageLayerDefaultFontSize:28,messageLayerDefaultFontBold:true,messageLayerDefaultFontColor:'0x123456'});
const ns=[
 '; NS scenario','*first','[o2_iscript]','const debug = "見せないで。";','[o2_endscript]',
 '[name text="？？？"][ruby text="ほし"]星だ。[waitclick][r]夜だ。[p][cm]',
 '[link target=*go]進む[endlink][s]'
].join('\n');
const nv=['*start','[vo storage="voice_001"]','【優】','「あ、待って。」[p]','[endvo]','[cm]次の日の朝。[p]'].join('\n');
function fixture(t,files){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'web-kag-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game');
 F.writeTree(dir,files);
 return {root,dir};
}

// Verify both KAG handoffs without requiring a prebuilt Rust tool on the JS
// test runner. With a local cargo build, exercise the real script-model path too.
function replay(t,id,data,expected,check){
 const original=rust.extract, filename=path.basename(rust.executable(''));
 const target=process.env.CARGO_TARGET_DIR||path.resolve(__dirname,'../engine/target');
 const binary=['debug','release'].map(build=>path.join(target,build,filename)).find(f=>fs.existsSync(f));
 const input=[];
 t.mock.method(rust,'extract',(root,prepare)=>{
  const work=fs.mkdtempSync(path.join(root,'extract-')), out=path.join(work,'out.json');
  assert.deepEqual(prepare(work,out),['dump',work,'--out',out]);
  const names=fs.readdirSync(work).sort();
  assert.equal(names.length,expected.length);
  for(const [i,name] of names.entries()){
   assert.match(name,/^project\d+_\d+\.ks$/);
   assert.equal(fs.readFileSync(path.join(work,name),'utf8'),'\ufeff'+expected[i]);
  }
  input.push(...names);
  return binary?original(root,prepare):[];
 });
 for(const files of [data,{'resources/app.asar':F.asar(data)},{'package.nw':F.zip(data)}]){
  const {root,dir}=fixture(t,files);
  const before=entries(dir,true).map(e=>e.name);
  assert.ok(!before.some(n=>n.endsWith('.ks')));
  assert.equal(typeof engines[id]?.semanticScenes,'function');
  assert.ok(!Object.keys(engines).includes(id));
  if(binary){
   fs.mkdirSync(path.join(root,'native'));
   fs.copyFileSync(binary,rust.executable(root));
  }
  const model=scripts.read(root,path.join(dir,'Game.exe'),id);
  assert.deepEqual(entries(dir,true).map(e=>e.name),before);
  if(binary)check(model);
 }
 assert.equal(input.length,expected.length*3);
 if(binary)t.diagnostic('Verified with the compiled KAG reader');
}

test('novelsphere imports only the declared NS KAG project with initial geometry and script controls',t=>{
 const data={'Config.json':config,'data/scenario/first.ks':ns,'data/scenario/second.ks':'あくる日。[p]',
  'other/first.ks':'拾わない。[p]','index.html':'未使用タイトル'};
 const first='[position left=30 top=490 width=1120 height=190][deffont size=28 bold=true][resetfont][font color=0x123456]\n'+
  ns.replaceAll('o2_','').replace('waitclick','l');
 replay(t,'novelsphere',data,[first,'あくる日。[p]'],models=>{
  assert.deepEqual(models.map(m=>m.name),['data/scenario/first.ks','data/scenario/second.ks']);
  const rows=models[0].records.filter(r=>r.kind==='dialogue');
  assert.deepEqual(rows.map(r=>r.text),['星だ。','夜だ。']);
  assert.deepEqual([rows[0].speaker,rows[0].color,rows[0].size],['？？？','#123456',28]);
  assert.deepEqual(rows[0].window,{x:30,y:490,w:1120,h:190});
  assert.ok(rows[0].effects.some(e=>e.type==='bold'&&e.value==='true'&&e.start===0&&e.end===3));
  assert.deepEqual(rows[0].readings,[{start:0,end:1,reading:'ほし'}]);
  assert.deepEqual(rows[0].controls.map(c=>c.type),['wait','break']);
  assert.deepEqual(models[0].choices[0].options,[{text:'進む',target:'*go',targetKind:'label'}]);
  assert.ok(!JSON.stringify(models).includes('見せないで'));
  assert.ok(!JSON.stringify(models).includes('project0_'));
 });
});
test('NVLMaker keeps prelogue dialogue and [vo] distinct from the following narration',t=>{
 const data={'scenario/prelogue.ks':nv,'not-scenario/menu.ks':'拾わない。[p]'};
 replay(t,'nvlmaker',data,[nv],models=>{
  const [a,b]=models[0].records.filter(r=>r.kind!=='speaker-name');
  assert.deepEqual([a.kind,a.speaker,a.voice,a.text],['dialogue','優','voice_001','「あ、待って。」']);
  assert.deepEqual([b.kind,b.voice,b.text],['narration',undefined,'次の日の朝。']);
 });
});
test('NS and NVLMaker reject platform names, UI strings and unmarked generic KAG projects',t=>{
 for(const files of [
  {'novelsphere.js':'//engine','scenario/first.ks':'設定しよう。','scenario/prelogue.ks':'名前は？'},
  {'data/scenario/first.ks':'一般の物語。[p]','scenario/prelogue.ks':'一般の物語。[p]','Config.json':'{}'},
  {'script.js':'let text = "画面表示"','nvlmaker.js':'//engine','index.html':'表示画面'},
  {'package.nw':F.zip({'../scenario/prelogue.ks':nv,'../data/scenario/first.ks':ns})}
 ]){
  const {root,dir}=fixture(t,files);
  for(const id of ['novelsphere','nvlmaker']){
   assert.deepEqual(engines[id]?.semanticSources(dir,root),[]);
   assert.deepEqual(engines[id].semanticScenes(dir,root),[]);
   assert.equal(scripts.read(root,path.join(dir,'Game.exe'),id),null);
  }
 }
});
