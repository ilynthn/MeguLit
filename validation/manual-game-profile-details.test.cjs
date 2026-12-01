// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-manual-profile-'));
process.env.MEGULIT_ROOT=root;
process.env.MEGULIT_SEED_DIR=path.join(root,'seeds');
const slug='higurashi-hou-ch2-watanagashi',seedDir=path.join(process.env.MEGULIT_SEED_DIR,'unity',slug);
const exe=path.join(root,'patched','HigurashiEp02.exe');
fs.mkdirSync(path.join(root,'patched','HigurashiEp02_Data','StreamingAssets','Scripts'),{recursive:true});
fs.writeFileSync(exe,'MZ fixture');
fs.mkdirSync(seedDir,{recursive:true});
fs.writeFileSync(path.join(seedDir,'game.json'),JSON.stringify({
 schema:'megulit.game-diff',version:1,key:'b'.repeat(64),layer:'game',source:'official',mode:'hide',settings:{},
 exe:'',engine:'unity',app:'diff-maker/5',issuedAt:'',prints:{},seedFormat:1,status:'skeleton',slug,
 builds:[],match:{exe:['HigurashiEp02.exe'],titles:['Watanagashi']},ext:{adapter:{vndb:'v67'}},rev:1
}));
const {openStore}=require('../services/store.cjs'),{Reader}=require('../services/reader.cjs');
const {profileFor}=require('../core/profiles/index.cjs'),{detail}=require('../services/game-detail.cjs');
const {GameEnrichment}=require('../services/game-enrichment.cjs');
const db=openStore(root);
db.prepare("INSERT INTO games(id,title,executable,source,original) VALUES('g','Patched copy',?,'manual','{}')").run(exe);
test.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});

test('the next details view keeps the bound engine and matched Seed after the empty exit profile',()=>{
 const runtime={root,folder:path.join(root,'data/config'),config:()=>({}),emit(){},services:()=>({gameEvent:async()=>{}})};
 const reader=new Reader(runtime);
 reader.gameExe=exe;reader.gal={hooks:{profileInput:{exe}}};
 const profile=profileFor({engine:'Unity',exe,folder:path.dirname(exe)});
 assert.equal(profile.gameKey,slug);
 reader.event({gameProfile:profile});
 reader.gal.hooks.profileInput={exe:''};
 reader.event({gameProfile:profileFor({})});
 const data=detail(db,root,'g','en');
 assert.match(data.game.engine,/unity/i);
 assert.equal(data.info.runtimeProfile.gameKey,slug);
 assert.match(data.info.runtimeProfile.layers,/higurashi/);
 assert.match(data.info.runtimeProfile.layers,/seed-skeleton/);
});

test('manual game enrichment gets the cover and synopsis by the Seed VNDB ID, including on refresh',async t=>{
 const requests=[];
 const network=async(url,options={})=>{
  if(String(url).endsWith('/kana/vn')){
   const {filters}=JSON.parse(options.body);requests.push(filters);
   return Response.json({results:filters[0]==='id'?[{id:filters[2],title:'Fixture',description:'The fixture synopsis.',image:{url:'https://fixture.invalid/cover.jpg'}}]:[]});
  }
  if(String(url).endsWith('/cover.jpg'))return new Response(Buffer.from([255,216,255,224]));
  return Response.json({results:[],list:[]});
 };
 t.mock.method(globalThis,'fetch',network);
 const meta=new GameEnrichment(root,()=>{},network,async()=>'');
 meta.synopses.moegirl=meta.synopses.bangumi=async()=>null;
 for(const refresh of [false,true]){
  const result=await meta.ensure('g','en',refresh);
  assert.equal(result.game.vndbId,'v67');assert.match(result.game.cover,/^data:image\/jpeg/);
  assert.equal(result.synopsis.text,'The fixture synopsis.');
 }
 assert.ok(requests.length);assert.ok(requests.every(f=>f[0]==='id'&&f[2]==='v67'));
 db.prepare("UPDATE games SET original=json_set(original,'$.vndbManual','v123') WHERE id='g'").run();
 const corrected=await meta.ensure('g','en',true);
 assert.equal(corrected.game.vndbId,'v123');
});
