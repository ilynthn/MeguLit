// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const {garbledSource}=require('./text-sanity.cjs');
const segment=/^[A-Za-z_][A-Za-z0-9_.-]{0,39}$/;
const method=/^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/;

function codes(profile){
 const table=profile?.draw?.engineTable;
 if(profile?.engine!=='unity'||table?.engine!=='naninovel'||!Array.isArray(table.uiBody)||
    !segment.test(table.assembly||'')||!segment.test(table.namespace||''))return [];
 return [...new Set(table.uiBody.slice(0,8).flatMap(entry=>{
  const match=typeof entry==='string'&&entry.length<=40&&method.exec(entry);
  return match?['HMF2@'+table.assembly+':'+table.namespace+':'+match[1]+':'+match[2]+':1:JIT:UNITY']:[];
 }))];
}

function receive(hooks,m){
 if(hooks.windowState?.bound!==true||hooks.wanted===false||hooks.streamProbe||
    hooks.skipKey||!codes(hooks.profile).includes(m.code)||typeof m.text!=='string'||m.text.length>4000)return;
 const {cleanSource}=require('./hook-native.cjs');
 const text=cleanSource(hooks.stripHookAnnotations(m.text),'',m.code).trim();
 if(!/[ぁ-ヺ㐀-鿿]/u.test(text)||garbledSource(text,{controls:false}))return;
 hooks.trace('naninovel ui body chars='+text.length);
 hooks.emitSource(text,'naninovel-ui','naninovel-ui');
}
module.exports={codes,receive};
