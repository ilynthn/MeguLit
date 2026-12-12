// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const engine=id=>require('../services/original-engines/'+id+'.cjs');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');

function game(t,files={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'unity-events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,data] of Object.entries(files)){
  const file=path.join(dir,'Demo_Data',name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,data);
 }
 return dir;
}

// One PRead entry, zero path, TOC and entry keys.
function pread(name,script){
 const key=engine('aokana')._internal.keyTable(0);
 function encode(buf){
  return buf.map((b,i)=>(((b^153)-key[i%89]-3)&255)^key[i%253]);
 }
 const header=Buffer.alloc(1024),toc=Buffer.alloc(16),names=Buffer.from(name+'\0'),data=Buffer.from(script);
 header.writeInt32LE(1,16);
 toc.writeUInt32LE(data.length);
 toc.writeUInt32LE(1040+names.length,12);
 return Buffer.concat([header,encode(toc),encode(names),encode(data)]);
}

test('Sprite BS5 selects the Japanese slot, keeps text styling and groups select indices without inventing destinations',t=>{
 const reader=engine('aokana');
 const source=[
  'scene 海.png','\u2402Morning\u2402朝になった。\u2402天亮了。',
  'voice0 voice/a_01.ogg','\u2402【A】：Hello\u2402【？？？】：花<color=#aa33ff><b>花</b></color><T 0>\\n<size=32>次の行</size>。//memo\u2402【？？？】：你好',
  'voice1 discarded','\u2405select 0:"Go" 1:"Stay"\u2405select 1:"待つ" 0:"行く" OUTLINE:"【選択肢】どうする？"\u2405select 0:"前进" 1:"等待"',
  '\u2402End\u2402これで終わり。\u2402结束。',
 ].join('\n');
 const dir=game(t,{'system.dat':pread('scripts/merge/ep.bs5','　差し替え前。'),'patch.dat':pread('scripts/merge/ep.bs5',source)});
 const [m]=reader.semanticScenes?.(dir)||[];
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Demo.exe');
 assert.equal(scripts.backend(exe,'unity'),'aokana');
 assert.equal(scripts.backend(exe,'aokana'),'aokana');
 assert.deepEqual(scripts.read(dir,exe,'aokana'),[m]);
 assert.deepEqual(m?.records.map(r=>r.kind),['narration','speaker-name','dialogue','ui','choice','choice','narration']);
 const f=scriptFields(m.records[2]);
 assert.deepEqual([f.speaker,f.hiddenName,f.voice,f.voiceOwner],['？？？',true,'voice/a_01','unknown']);
 assert.equal(f.text,'花花\n次の行。');
 assert.deepEqual(f.colors,[{start:1,end:2,color:'#aa33ff'}]);
 assert.deepEqual(f.effects,[{type:'bold',value:'true',start:1,end:2},{type:'size',value:'32',start:3,end:6}]);
 assert.deepEqual(f.controls,[{type:'break',at:2}]);
 assert.equal(m.records[3].text,'どうする？');
 assert.equal(isBody(m.records[3]),false);
 assert.equal(m.choices[0].after,2);
 assert.deepEqual(m.choices[0].options.map(o=>[o.text,o.target]),[['行く',undefined],['待つ',undefined]]);
 assert.deepEqual(m.records.slice(4,6).map(r=>[r.selection,r.langs.zh]),[[0,'前进'],[1,'等待']]);
 assert.equal(m.records[6].voice,undefined);
 assert.deepEqual(reader.semanticSources(dir),reader.engine.sources(dir));
 assert.deepEqual(reader.engine.parse(Buffer.from(source)).lines,['朝になった。','花花\n次の行。','どうする？','行く','待つ','これで終わり。']);
});

test('Sprite BS5 single-language commands consume deleted and cancelled voice references',t=>{
 const source=['voice1 voice_b','【春子】：「こんにちは」','voice0 voice_c','　@delete','　次の行。','voice1 fadeout','　風の音。','voice0 stop','// コメント','背景素材.png'].join('\n');
 const dir=game(t,{'system.dat':pread('scripts/jp/scene.bs5',source)});
 const [m]=engine('aokana').semanticScenes?.(dir)||[];
 assert.deepEqual(m?.records.map(r=>[r.text,r.voice]),[['春子',undefined],['「こんにちは」','voice_b'],['次の行。',undefined],['風の音。',undefined]]);
});

test('Unity chooses the executable’s game data and a stray Yarn DLL cannot mask a positive PRead archive',t=>{
 const dir=game(t,{'system.dat':pread('scripts/jp/scene.bs5','　朝になった。'),'Managed/YarnSpinner.Unity.dll':''});
 const exe=path.join(dir,'Demo.exe'),other=path.join(dir,'Other.exe');
 const scripts=require('../services/script-model.cjs'),yarn=engine('yarnspinner');
 assert.equal(yarn.hasScenario?.(dir,exe),false);
 assert.equal(scripts.backend(exe,'unity'),'aokana');
 const folder=path.join(dir,'Other_Data','StreamingAssets');
 fs.mkdirSync(folder,{recursive:true});
 fs.writeFileSync(path.join(folder,'start.yarn'),'title: Start\n---\n庭に出た。\n===');
 assert.equal(scripts.backend(exe,'unity'),'aokana');
 assert.equal(scripts.backend(other,'unity'),'yarnspinner');
 assert.equal(scripts.read(dir,other,'yarnspinner')[0].records[0].text,'庭に出た。');
 assert.equal(scripts.read(dir,exe,'yarnspinner'),null);
 assert.deepEqual(yarn.semanticSources(dir,null,{exe}),[]);
 const third=path.join(dir,'Third.exe'),next=path.join(dir,'Third_Data','StreamingAssets');
 fs.mkdirSync(next,{recursive:true});
 fs.writeFileSync(path.join(next,'start.yarn'),'title: Start\n---\n海に出た。\n===');
 assert.deepEqual(scripts.read(dir,third,'yarnspinner').map(m=>m.records[0].text),['海に出た。']);
 assert.deepEqual(scripts.read(dir,other,'yarnspinner').map(m=>m.records[0].text),['庭に出た。']);
});
