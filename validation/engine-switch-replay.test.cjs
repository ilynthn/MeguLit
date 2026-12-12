// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const options=require('../services/engine-options.cjs');
const switches={
 kirikiri:{name:'hideNames',choice:'krkrLinkHide',log:'krkrBacklog'},yuris:{text:'yurisMessage'},
 cmvs:{name:'cmvsName'},softpal:{name:'softpalMessage'},majiro:{text:'majiroMessage'},
 nscripter:{text:'nscripterBody',choice:'nscripterChoice'},siglus:{text:1,name:2,choice:4,log:8},reallive:{text:1,name:2},
 artemis:{name:'auto-name',choice:'auto-choice',log:'artemisBacklog'},
 unity:{name:'unityNameHide',choice:'unityChoiceHide',log:'unityBacklog'},
 rpgmaker:{name:'webNameHide',choice:'webChoiceHide',log:'rpgmBacklog'},
 tyrano:{name:'webNameHide',choice:'webChoiceHide',log:'tyranoBacklog'},
 renpy:{name:'renpyNameHide',choice:'renpyChoiceHide',log:'renpyBacklog'}
};
for(const [engine,rules] of Object.entries(switches))test(engine+' switches survive a profile reload, independently for this executable',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'engine-switches-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const make=name=>{const executable=path.join(root,name+'.exe');fs.writeFileSync(executable,engine+name);return {engine,executable};};
 const game=make('one'),other=make('two'),baseline=await options.read(root,other);
 const ids=Object.keys(rules),key=await require('../core/auto-profile.cjs').exeKey(root,game.executable);
 const wanted=Object.fromEntries(ids.map(id=>[id,false]));
 await options.save(root,game,wanted);
 // Gray code: each step changes exactly one switch, including the final return to all off.
 for(let i=1;i<=2**ids.length;i++){
  const step=i%(2**ids.length),bits=step^(step>>1);
  const id=ids.find((k,j)=>wanted[k]!==!!(bits&(1<<j)));
  wanted[id]=!wanted[id];
  await options.save(root,game,{[id]:wanted[id]});
  const reloaded=await options.read(root,game);
  assert.deepEqual(Object.fromEntries(reloaded.options.map(x=>[x.id,x.on])),wanted);
  const user=options.layer(root,key),{draw}=require('../core/profiles/index.cjs').profileFor({engine,exe:game.executable,exeSha256:key,user});
  for(const [role,field] of Object.entries(rules)){
   const on=typeof field==='number'?!!(draw.sourceHide&field):engine==='artemis'&&field.startsWith('auto-')?draw.layerRoles.includes(field):draw[field];
   assert.equal(on,wanted[role],engine+' '+role+' '+bits);
  }
  if(engine==='reallive')assert.equal(draw.sourceHideProbe,bits!==0);
  if(engine==='artemis')assert.equal(draw.layerRoles.includes('auto'),false);
  if(engine==='rpgmaker'||engine==='tyrano')assert.equal(draw.webUiHide,false);
  if(engine==='renpy')assert.equal(draw.embedAll,false);
  if(engine==='nscripter')assert.equal(draw.nscripterText,false);
  if(engine==='cmvs')assert.equal(draw.cmvsMessage,false);
  if(engine==='kirikiri')assert.equal(draw.backlogSignal,false);
 }
 assert.deepEqual(await options.read(root,other),baseline);
});
