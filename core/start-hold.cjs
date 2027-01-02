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

/* exes: the game's own program(s), never a launcher: nothing joins a launcher, so nothing would let it go on. Resolves when the watch
   knows which programs already run (or cannot help). The returned stop() ends it */
async function arm({root,exes,trace=()=>{},spawn=require('node:child_process').spawn}){
 const {x86}=require('./locale-emulator.cjs'),all=[...new Set(exes)],stops=[];
 for(const bits of [32,64]){const own=all.filter(exe=>(x86(exe)?32:64)===bits);if(own.length)stops.push(await watch({root,bits,exes:own,trace,spawn}));}
 return ()=>stops.forEach(stop=>stop?.());
}
async function watch({root,bits,exes,trace,spawn}){
 const file=name=>path.join(root,'native',name),launcher=file(`MeguLitLaunch${bits}.exe`),dll=file(`MeguLitFont${bits}.dll`);
 const gone=require('./launch-helper.cjs').missing(root,[bits]);if(gone.length){trace('launch-helper-missing',{files:gone});return null;}
 let child;try{child=spawn(launcher,['--hold',dll,String(SECONDS),...exes],{windowsHide:true,stdio:['ignore','pipe','ignore']});}
 catch(error){trace('launch-helper-refused',{error:error.code||'spawn'});return null;}
 let running=true,stopped=false,rest='';
 await new Promise(resolve=>{
  const timer=setTimeout(resolve,READY_MS),done=()=>{clearTimeout(timer);resolve();};
  child.stdout?.on('data',data=>{
   const lines=(rest+data).split(/\r?\n/);rest=lines.pop();
   for(const line of lines){const m=/^(\d+)( failed)?$/.exec(line);if(m)trace('start-hold',{pid:Number(m[1]),held:!m[2]});else if(line==='ready')done();else if(line.startsWith('note '))trace('start-hold-note',{note:line.slice(5,120)});}
  });
  child.once('error',error=>{running=false;trace('launch-helper-refused',{error:error.code||'spawn'});done();});
  /* the watch is over before MeguLit ended it: a game that starts now is not held, and the log says so */
  child.once('exit',code=>{running=false;if(!stopped)trace('start-hold-over',{code});done();});
 });
 return ()=>{stopped=true;if(running)try{child.kill();}catch{}};
}
module.exports={wanted,arm};
