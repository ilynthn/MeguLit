// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const cp=require('node:child_process');

function checkLayoutProfile(profile){
 if(fs.existsSync(path.join(profile,'DevToolsActivePort')))throw Error('EDGE_PROFILE_ALREADY_HAS_DEBUG_PORT');
}

let ownerImage;
function launchLayoutBrowser(executable,args,profile){
 if(process.platform!=='win32')return cp.spawn(executable,args,{stdio:'ignore',windowsHide:true});
 fs.mkdirSync(profile,{recursive:true});
 const owner=path.join(fs.mkdtempSync(path.join(profile,'test-owner-')),'BrowserJob.exe');
 if(ownerImage)fs.writeFileSync(owner,ownerImage);
 else {
  const compiler=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  cp.execFileSync(compiler,['/nologo','/out:'+owner,path.resolve(__dirname,'../../tools/RunOnTestDesktop.cs'),path.resolve(__dirname,'../../probe-layout-lock/LockTrace.cs')],{windowsHide:true});
  ownerImage=fs.readFileSync(owner);
 }
 const child=cp.spawn(owner,[String(process.pid),'--wait-tree',executable,...args],{stdio:['pipe','ignore','inherit'],windowsHide:true});
 child.stdin?.on('error',()=>{}); // The job may already be empty when the control pipe closes.
 return child;
}

const exited=child=>child.exitCode!==null||child.signalCode!==null;
function jobError(child){
 if(child.stdin && child.exitCode!==0)return Error('EDGE_JOB_EXIT '+(child.signalCode??child.exitCode));
}
async function stopLayoutProcess(child){
 if(!exited(child)){
  const stopped=require('node:events').once(child,'exit');
  // The Windows owner terminates the job and waits for its active process count
  // to reach zero. Killing the owner itself could release us before the workers.
  if(child.stdin)child.stdin.end();
  else child.kill();
  await stopped;
 }
 const error=jobError(child);
 if(error)throw error;
}

// Edge can leave its launcher and continue under a separate browser PID.
function stopLayoutBrowser(socket,launcher){
 let stopping;
 return ()=>stopping??=new Promise((resolve,reject)=>{
  let disconnected=false;
  const finish=(error=jobError(launcher))=>{clearTimeout(timer);socket.removeEventListener('close',onClose);launcher.removeListener('exit',onExit);if(error)reject(error);else resolve();};
  const onExit=()=>{if(disconnected)finish();};
  const onClose=()=>{disconnected=true;if(exited(launcher))finish();};
  const fallback=()=>{
   try{socket.close();}catch{}
   stopLayoutProcess(launcher).then(finish,finish);
  };
  const timer=setTimeout(fallback,3000);
  launcher.once('exit',onExit);socket.addEventListener('close',onClose,{once:true});
  if(socket.readyState!==1){fallback();return;}
  try{socket.send(JSON.stringify({id:0,method:'Browser.close'}));}catch{fallback();}
 });
}
module.exports={launchLayoutBrowser,stopLayoutBrowser,stopLayoutProcess,checkLayoutProfile};
