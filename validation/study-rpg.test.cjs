// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'study-rpg-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
const store=require('../services/store.cjs'),launch=require('../services/launch-language.cjs');
const options=require('../services/launch-options.cjs');
const {Reader}=require('../services/reader.cjs'),{ScriptLineSync}=require('../core/script-line-sync.cjs');
const {bind}=require('../services/script-model.cjs');
const study=require('../services/study-dialogue.cjs');
const {text:samples,commands}=require('./helpers/study-rpg-script.cjs');
test.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}));
function pack(dir,language,change=()=>{}){
  const list=commands(language,'王子');
  const files={'System.json':{locale:'ja',gameTitle:'日本語のメニュー',versionId:7},
    'MapInfos.json':[null,{id:1,name:'森'}],'Map001.json':{events:[null,{id:7,pages:[{list}]}]}};
  change(files,list);
  const data=path.join(dir,'data');
  fs.mkdirSync(data,{recursive:true});
  for(const [name,value] of Object.entries(files))fs.writeFileSync(path.join(data,name),JSON.stringify(value));
  return path.join(data,'Map001.json');
}
function demo(t){
  const dir=fs.mkdtempSync(path.join(root,'game-')),id=path.basename(dir),exe=path.join(dir,'Game.exe');
  fs.writeFileSync(exe,'test only');
  const db=store.openStore(root);
  db.prepare('INSERT INTO games(id,title,executable) VALUES (?,?,?)').run(id,'Map',exe);
  t.after(()=>db.close());
  const ctx={root,db,id},events=[];
  const runtime={root,folder:root,config:()=>({}),libraryOnly:()=>false,emit:(type,m)=>{if(type==='reader-event')events.push(m);}};
  const hooks={setScriptModel(m){this.scriptSync=m&&new ScriptLineSync(m);}};
  const reader=new Reader(runtime);
  Object.assign(reader,{gameId:id,gal:{hooks},prefs:()=>({})});
  const profile={engine:'rpgmaker',source:{scriptSemantics:true}};
  async function start(languages){
    const inventory=launch.inventory(ctx);
    runtime.launchChoice={mode:'learn',id,languages,inventory};
    await bind(hooks,root,exe,profile,false,false,runtime.launchChoice);
    study.bind(reader,exe,profile);
    return inventory;
  }
  return {dir,ctx,reader,runtime,hooks,start,events};
}
for(const lang of Object.keys(samples))test('RPG uses verified '+lang+' event dialogue and options independently of Japanese names, menu and sound',async t=>{
  const d=demo(t);pack(d.dir,lang);
  const inventory=await d.start([lang,'ja']);
  assert.equal(inventory.current,lang);
  assert.deepEqual(inventory.scriptLanguages,[lang]);
  const [body,option]=samples[lang];
  assert.equal(d.hooks.studyBody(body),true);
  assert.equal(d.hooks.studyBody(option),false);
  assert.equal(d.hooks.studyBody('王子'),false);
  assert.equal(d.hooks.scriptSync.languageRow(body,'body').lang,lang);
  assert.equal(d.hooks.scriptSync.languageRow(option,'choice').lang,lang);
});
test('a dominant RPG language below the track threshold can identify the current script but never enable a switch',async t=>{
  const d=demo(t);
  const short=(_,list)=>{list.find(c=>c.code===405).parameters[0]='...';};
  pack(d.dir,'en',short);
  pack(path.join(d.dir,'translations','ko'),'ko');
  const inventory=launch.inventory(d.ctx);
  assert.equal(inventory.current,'en');
  assert.deepEqual(inventory.scriptLanguages,['ko']);
  assert.deepEqual(inventory.languages,[]);
  // A sibling in the same language cannot certify the running copy.
  pack(path.join(d.dir,'translations','en'),'en');
  assert.deepEqual(launch.inventory(d.ctx).languages,[]);
  assert.equal(await launch.begin({...d.ctx,language:'ko'},d.dir),null);
});
test('RPG matches command and branch IDs across validated folders, never installs a language during study',async t=>{
  const d=demo(t),map=pack(d.dir,'en'),original=fs.readFileSync(map);
  const peer=path.join(d.dir,'languages','parallel');
  pack(peer,'ko');
  pack(path.join(d.dir,'translations','fr'),'fr');
  const inventory=await d.start(['ko','fr']);
  assert.deepEqual(inventory.scriptLanguages,['en','fr','ko']);
  const [line,...items]=samples.en;
  const selected=study.choice(d.reader);
  study.present(d.reader,{hookSource:line,hookSequence:3,hookActive:true},selected);
  const shown=d.events.at(-1).studyLine;
  assert.deepEqual([shown.original,shown.text,shown.assist.text],[line,samples.ko[0],samples.fr[0]]);
  const choices=await d.reader.choiceTranslations({items});
  assert.deepEqual(choices.rows.map(c=>[c.study.text,c.assist.text]),items.map((_,i)=>[samples.ko[i+1],samples.fr[i+1]]));
  assert.ok(d.hooks.scriptSync.choiceGroup(samples.fr.slice(1)));
  assert.deepEqual(fs.readFileSync(map),original);
  assert.equal(fs.existsSync(path.join(d.dir,'.megulit-japanese')),false);
  pack(peer,'ko',(_,list)=>{list[5].parameters[2]=false;});
  await d.start(['ko','fr']);
  const mismatch=d.hooks.scriptSync.languageRow(line,'body');
  assert.equal(mismatch.langs.ko,undefined);
  assert.equal(mismatch.langs.fr,samples.fr[0]);
});
test('a play-only switch is restored before learning refreshes the current language',async t=>{
  const d=demo(t),map=pack(d.dir,'en'),original=fs.readFileSync(map);
  pack(path.join(d.dir,'sibling'),'fr');
  const idle={running:()=>false,atomic:require('../services/embedded-japanese.cjs')._internal.atomic};
  const tx=await launch.begin({...d.ctx,language:'fr'},d.dir,idle);
  assert.ok(tx);
  tx.commit();
  assert.equal(launch.inventory(d.ctx).current,'fr');
  const old=await options.details(d.ctx.db,root,d.runtime,d.ctx.id);
  const observed=old.inventory.edition;
  await options.run(d.ctx.db,root,d.runtime,d.ctx.id,{mode:'learn',languages:['fr','en']},async(db,id,runtime,ignored,{prepareScripts})=>{
    assert.equal(prepareScripts,undefined);
    assert.equal(runtime.launchChoice.inventory.current,'fr');
    require('../core/launch-script-transaction.cjs').reset(d.dir,idle);
    await options.refreshStudy(db,root,runtime,id);
    assert.equal(runtime.launchChoice.inventory.current,'en');
    assert.equal(runtime.launchChoice.inventory.edition,observed);
    return {action:'launched'};
  });
  assert.deepEqual(fs.readFileSync(map),original);
});
