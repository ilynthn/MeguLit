// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const options=require('../services/engine-options.cjs');
const switches={
 kirikiri:{name:'hideNames',log:'backlogSignal'},yuris:{text:'yurisMessage'},
 cmvs:{name:'cmvsMessage'},softpal:{name:'softpalMessage'},majiro:{text:'majiroMessage'},
 nscripter:{text:'nscripterText'},siglus:{text:1,name:2,choice:4,log:8},reallive:{text:1,name:2},
 artemis:{nameChoice:'layerRoles',log:'artemisBacklog'},
 unity:{name:'unityNameHide',choice:'unityChoiceHide',log:'unityBacklog'},
 rpgmaker:{nameChoice:'webUiHide'},tyrano:{nameChoice:'webUiHide',log:'tyranoBacklog'},renpy:{all:'embedAll'}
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
   const on=typeof field==='number'?!!(draw.sourceHide&field):field==='layerRoles'?draw.layerRoles.includes('auto'):draw[field];
   assert.equal(on,wanted[role],engine+' '+role+' '+bits);
  }
  if(engine==='reallive')assert.equal(draw.sourceHideProbe,bits!==0);
  if(rules.nameChoice==='webUiHide')assert.equal(draw.roles,wanted.nameChoice);
 }
 assert.deepEqual(await options.read(root,other),baseline);
});
