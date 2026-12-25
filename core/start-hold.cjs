// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* hide.startHold: a game MeguLit starts waits at its first window until the hooks are in, so a game that opens on its first line shows it
   with the original hidden (native/fontprobe/StartHold.h). MeguLitLaunch --hold watches for the game's process beside whatever starts it
   (directly, through Steam, Locale Emulator or a launcher), so the start itself is not changed; HookBridge lets the game go on. */
const fs=require('node:fs'),path=require('node:path');
const SECONDS=90,READY_MS=800;

/* not for a game whose text MeguLit reads from inside the game's own engine: a web page, a Unity player */
function fits(exe){
 const dir=path.dirname(exe),name=path.basename(exe,path.extname(exe));
 if(require('./text-paths-web.cjs').chromiumShell(exe))return false;
 return !fs.existsSync(path.join(dir,'UnityPlayer.dll'))&&!fs.existsSync(path.join(dir,name+'_Data'));
}
function wanted(profile,exe){return require('./profiles/index.cjs').get(profile,'hide.startHold',false)===true&&fits(exe);}

/* Resolves when the watcher knows which programs already run (or cannot help); the returned stop() ends a watch that is no longer needed */
async function arm({root,exes,trace=()=>{},spawn=require('node:child_process').spawn}){
 const bits=require('./locale-emulator.cjs').x86(exes[0])?32:64,file=name=>path.join(root,'native',name);
 const launcher=file(`MeguLitLaunch${bits}.exe`),dll=file(`MeguLitFont${bits}.dll`);
 if(!fs.existsSync(launcher)||!fs.existsSync(dll))return null;
 let child;try{child=spawn(launcher,['--hold',dll,String(SECONDS),...new Set(exes)],{windowsHide:true,stdio:['ignore','pipe','ignore']});}
 catch(error){trace('start-hold-failed',{error:error.code||'spawn'});return null;}
 let running=true;
 await new Promise(resolve=>{
  const timer=setTimeout(resolve,READY_MS),done=()=>{clearTimeout(timer);resolve();};
  child.stdout?.on('data',done);
  child.once('error',error=>{running=false;trace('start-hold-failed',{error:error.code||'spawn'});done();});
  child.once('exit',code=>{running=false;trace('start-hold',{held:code===0,code});done();});
 });
 return ()=>{if(running)try{child.kill();}catch{}};
}
module.exports={wanted,arm};
