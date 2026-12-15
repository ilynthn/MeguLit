// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const tx=require('../core/launch-script-transaction.cjs');
const {normalizeLanguage}=require('./launch-options.cjs');
function location({db,id}){
 const exe=db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(id)?.executable;
 try{
  if(!exe||!path.isAbsolute(exe)||!fs.lstatSync(exe,{throwIfNoEntry:false})?.isFile())return null;
  return {exe,dir:fs.realpathSync.native(path.dirname(exe))};
 }catch{return null;}
}
function plan(root,{dir,exe}){
 const state=tx.snapshot(dir),backup=path.join(dir,'.megulit-japanese');
 let manifest=null;
 if(fs.existsSync(backup)){
  if(!fs.lstatSync(backup).isDirectory())return null;
  if(fs.existsSync(path.join(backup,'manifest.json'))){
   tx.readLocal(dir,'.megulit-japanese/manifest.json',1<<20);
   manifest=require('../core/japanese-restore.cjs')._internal.readManifest(dir);
   if(!manifest?.adapter)return null;
  }else if(fs.readdirSync(backup).some(name=>name!=='launch'))return null;
 }
 const files=fs.readdirSync(dir,{withFileTypes:true});
 const rpg=require('./original-engines/rpgmaker.cjs'),owners=[];
 if(rpg.dataDir(dir)&&!manifest)owners.push(()=>rpg.launchPlan(dir,state));
 if(files.some(e=>e.isFile()&&/^scene.*\.pck$/i.test(e.name))&&files.some(e=>e.isDirectory()&&/^dat$/i.test(e.name)))
  owners.push(()=>require('./original-engines/siglus-language.cjs').launchPlan(dir,state,manifest));
 if(files.some(e=>e.isDirectory()&&/_Data$/i.test(e.name))&&(!manifest||manifest.adapter==='utage-embedded'))
  owners.push(()=>require('./embedded-japanese.cjs').launchPlan(dir,state));
 if(!manifest&&files.some(e=>e.isDirectory()&&e.name==='game')){
  const renpy=require('./original-engines/renpy.cjs');
  if(renpy.inventory&&renpy.semanticSources(dir,root).length>1)owners.push(()=>renpy.inventory({root,exe}));
 }
 if(owners.length!==1)return null;
 const engine=owners[0]();
 if(!engine||state.active&&engine.edition!==state.active.edition)return null;
 return engine;
}
function summary(engine){
 const codes=list=>[...new Set((list||[]).map(normalizeLanguage).filter(Boolean))];
 const languages=codes(engine?.languages);
 return {languages:languages.length>1?languages:[],scriptLanguages:codes(engine?.scriptLanguages),
  current:normalizeLanguage(engine?.current),edition:engine?.edition||''};
}
// Detection is read-only. Missing, incomplete or conflicting evidence never
// manufactures a second track or a claim about releases elsewhere.
function inspect(root,game){
 try{return game&&plan(root,game);}catch{return null;}
}
function inventory(ctx){return summary(inspect(ctx.root,location(ctx)));}
// Compilation can visit large assets. The launcher remains responsive and
// receives only the small public summary, never table text or paths.
function query(ctx){
 const game=location(ctx);if(!game)return summary(null);
 return new Promise(resolve=>{
  const worker=require('node:child_process').fork(__filename,[],{
   execPath:process.execPath,execArgv:['--max-old-space-size=384'],windowsHide:true,stdio:['ignore','ignore','ignore','ipc']
  });
  const timer=setTimeout(()=>worker.kill(),50000);timer.unref();
  worker.once('message',resolve);
  worker.once('error',()=>resolve(summary(null)));
  worker.once('close',()=>{clearTimeout(timer);resolve(summary(null));});
  worker.send({root:ctx.root,game});
 });
}
if(require.main===module&&process.send)process.once('message',({root,game})=>{
 process.send(summary(inspect(root,game)),()=>process.disconnect());
});
function sourceBinding(ctx){return inspect(ctx.root,location(ctx))?.binding?.()||null;}
// Internal only. Never send a script, path or extraction function to the page.
function studySource(ctx){
 const game=location(ctx),engine=inspect(ctx.root,game);
 const source=engine?.studySource?.();
 return source?{...source,dir:game.dir,inventory:summary(engine),
  playable:installed=>!!engine.verified?.(installed.language,installed)}:null;
}
function validateInstalled(ctx){
 return !!inspect(ctx.root,location(ctx))?.verified?.(normalizeLanguage(ctx.language),ctx.installed);
}
async function begin(ctx,gameDir,io){
 const game=location(ctx);
 if(!game||game.dir!==fs.realpathSync.native(gameDir))return null;
 const engine=inspect(ctx.root,game),local=summary(engine);
 if(!engine?.build||ctx.edition&&ctx.edition!==local.edition)return null;
 const language=normalizeLanguage(ctx.language);
 if(!language||language===local.current)return null;
 let installed;
 if(!local.languages.includes(language)){
  if(!engine.verified||!ctx.source)return null;
  installed=await ctx.source.installed({root:ctx.root,db:ctx.db,id:ctx.id,language,local});
  if(!installed||!engine.verified(language,installed))return null;
 }
 const writes=engine.build(language,installed);
 const transaction=tx.begin(game.dir,{edition:local.edition,language,writes,anchors:engine.anchors},io);
 if(transaction)transaction.inventory={...local,current:language};
 return transaction;
}
module.exports={inventory,query,sourceBinding,studySource,validateInstalled,begin};
