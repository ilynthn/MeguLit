// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {reveal,open}=require('../core/explorer.cjs');
function start(){
 const calls=[],events=[];
 const spawn=(exe,args,options)=>{calls.push({exe,args,options});return {on:(name,handler)=>{events.push(name);handler(Error('no explorer'));},unref:()=>events.push('unref')};};
 return {calls,events,spawn};
}
/* explorer.exe opens Documents when a space, comma or '=' is outside the quotes (measured on Windows 11, 2026-11-28) */
for(const file of ['C:\\games\\f.txt','C:\\a b\\f 1.txt','C:\\a,b\\f,1.txt','C:\\a=b\\f=1.txt','C:\\视 觉\\a & (b).iso','E:\\']){
 test('Explorer gets the quotes around the path itself: '+file,()=>{
  for(const [run,arg,hide] of [[reveal,'/select,"'+file+'"',true],[open,'"'+file+'"',undefined]]){
   const s=start();run(file,s.spawn);
   assert.equal(s.calls.length,1);
   assert.equal(s.calls[0].exe,'explorer.exe');
   assert.deepEqual(s.calls[0].args,[arg]);
   assert.deepEqual({...s.calls[0].options},{...(hide?{windowsHide:true}:{}),windowsVerbatimArguments:true,detached:true,stdio:'ignore'});
   assert.deepEqual(s.events,['error','unref'],'a missing explorer.exe is not an uncaught error');
  }
 });
}
test('a path that would end the quotes starts nothing',()=>{
 for(const run of [reveal,open]){const s=start();assert.throws(()=>run('C:\\a" /root,"C:\\b',s.spawn),/INVALID_PATH/);assert.equal(s.calls.length,0);}
});
test('every caller goes through core/explorer.cjs',()=>{
 const root=path.join(__dirname,'..'),found=[];
 for(const dir of ['services','core'])for(const name of fs.readdirSync(path.join(root,dir),{recursive:true})){
  const file=path.join(root,dir,String(name));if(!file.endsWith('.cjs')||file===path.join(root,'core','explorer.cjs'))continue;
  if(fs.readFileSync(file,'utf8').includes('/select,'))found.push(String(name));
 }
 assert.deepEqual(found,[]);
 const bridge=fs.readFileSync(path.join(root,'services','bridge.cjs'),'utf8');
 for(const [action,call] of [["request.kind==='reveal'",'reveal(file,spawn)'],["case 'diagnostics_reveal'",'reveal(file,spawn)'],["case 'logs_export_reveal'",'reveal(file,spawn)'],["case 'grammar_bluebook_import'",'open(file,spawn)']]){
  const from=bridge.slice(bridge.indexOf(action));
  assert.ok(from.slice(0,1400).includes("require('../core/explorer.cjs')."+call),action);
 }
});
