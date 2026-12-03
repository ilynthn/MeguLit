// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const cp=require('node:child_process'), path=require('node:path'), fs=require('node:fs');
const spawn=cp.spawn, rm=fs.rmSync;
let target, observer;
cp.spawn=function(exe,args,opts){
 const child=spawn.apply(this,arguments);
 if(path.basename(exe)==='BrowserJob.exe'){
  target=args.find(s=>s.startsWith('--user-data-dir=')).slice(16);
  const name=path.basename(path.dirname(target));
  console.error('LAUNCH '+new Date().toISOString()+' '+name+' owner='+child.pid);
  observer=spawn(process.env.LAYOUT_LOCK_PROBE,[target],{stdio:['pipe','ignore','inherit'],windowsHide:true});
  child.on('exit',(code,sig)=>console.error('OWNER EXIT '+new Date().toISOString()+' '+name+' code='+code+' signal='+sig));
 }
 return child;
};
fs.rmSync=function(dir){
 if(!target || (dir!==target && dir!==path.dirname(target)))return rm.apply(this,arguments);
 try{return rm.apply(this,arguments);}
 catch(e){console.error('RM FAILED '+new Date().toISOString()+' '+e.code+' '+path.relative(target,e.path));throw e;}
 finally{console.error('RM RETURNED '+new Date().toISOString()+' '+path.basename(path.dirname(target)));observer.stdin.end();}
};
const WS=globalThis.WebSocket;
globalThis.WebSocket=class extends WS{send(raw){
 if(JSON.parse(raw).method==='Browser.close'){
    console.error('BROWSER.CLOSE '+new Date().toISOString()+' '+path.basename(path.dirname(target)));
    if(process.env.LAYOUT_LOCK_UNRESPONSIVE==='1')return;
 }
 return super.send(raw);
}};
