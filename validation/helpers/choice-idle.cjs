// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {GalNative}=require('../../core/gal-native.cjs');
const naninovel=require('../../core/naninovel-ui-source.cjs');

exports.choiceReplay=async function(t,engine,settle){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-choices-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const gal=new GalNative({native:dir,config:dir,hook:dir,logs:dir},0,()=>{});
 gal.state.bound=true;
 const hooks=gal.hooks,commands=[];
 gal.send=m=>commands.push(m);
 hooks.wanted=true;hooks.windowState={bound:true};hooks.lastSource='今日はどこへ行こうか。';
 const options=['明日へ進む','ここで休む'];
 if(engine==='Naninovel'){
  const panels=new Map();
  for(const [id,text] of options.entries())naninovel.choice(hooks,panels,{panel:'1',event:'add',id:String(id),text});
 }else{
  hooks.originalText={choiceGroupAfter:(_line,candidates)=>candidates.slice()};
  for(const text of [...options,options.join('／')])hooks.auxText({type:'hookAuxText',sourceName:engine,role:0,text});
  await settle();
 }
 return {commands,hooks};
};
