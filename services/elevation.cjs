// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 维护者 11-30 决定：游戏以管理员权限运行时（常见原因是 Steam 设成了以管理员身份运行），MeguLit 也要以管理员身份运行
   才能读取它的文字。两条路都由用户每次在 Windows 确认（UAC），没有免确认的提权路径：
   - 以管理员身份重新打开：runas 启动同一个 MeguLit.exe（--take-over），新实例请当前实例退出后接手
   - 总是以管理员身份打开：等同「属性 → 兼容性 → 以管理员身份运行此程序」，即本用户 AppCompatFlags\Layers 里本 exe 的
     RUNASADMIN 标志；之后每次启动仍由 Windows 弹确认
   不建计划任务、不装服务。 */
const {execFile}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const LAYERS='HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Layers';

function exePath(root=process.env.MEGULIT_ROOT){
 if(!root)return null;
 const exe=path.join(root,'MeguLit.exe');
 return fs.existsSync(exe)?exe:null;
}
const run=(file,args,options={})=>new Promise(resolve=>execFile(file,args,{windowsHide:true,timeout:options.timeout||15000},(error,stdout,stderr)=>
 resolve({code:error?(typeof error.code==='number'?error.code:1):0,stdout:String(stdout||''),stderr:String(stderr||'')})));

/* High (S-1-16-12288) or System (S-1-16-16384) mandatory label in this process's token */
async function elevated(exec=run){
 if(process.platform!=='win32')return false;
 const result=await exec('whoami',['/groups']);
 return /S-1-16-12288|S-1-16-16384/.test(result.stdout);
}
/* Keep every other compatibility flag the user or Windows set on this exe; only RUNASADMIN is added or removed */
function withFlag(value,on){
 const parts=String(value||'').trim().split(/\s+/).filter(part=>part&&part!=='~'&&part.toUpperCase()!=='RUNASADMIN');
 if(on)parts.push('RUNASADMIN');
 return parts.length?'~ '+parts.join(' '):'';
}
async function readLayer(exe,exec=run){
 const result=await exec('reg',['query',LAYERS,'/v',exe]);
 if(result.code)return '';
 const line=result.stdout.split(/\r?\n/).find(row=>row.includes('REG_SZ'));
 return line?line.split('REG_SZ')[1].trim():'';
}
async function always(exe=exePath(),exec=run){
 if(!exe)return false;
 return /(^|\s)RUNASADMIN(\s|$)/i.test(await readLayer(exe,exec));
}
async function setAlways(on,exe=exePath(),exec=run){
 if(!exe)throw Error('EXE_NOT_FOUND');
 const next=withFlag(await readLayer(exe,exec),on===true);
 const result=next?await exec('reg',['add',LAYERS,'/v',exe,'/t','REG_SZ','/d',next,'/f'])
  :await exec('reg',['delete',LAYERS,'/v',exe,'/f']);
 if(result.code&&next)throw Error('ELEVATION_SETTING_FAILED');
 return always(exe,exec);
}
/* Windows shows its own confirmation. Declined or failed: started=false and this instance keeps running unchanged. */
async function relaunch(exe=exePath(),exec=run){
 if(!exe)throw Error('EXE_NOT_FOUND');
 const quoted=exe.replace(/'/g,"''");
 const result=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',
  `Start-Process -FilePath '${quoted}' -Verb RunAs -ArgumentList '--take-over'`],{timeout:180000});
 return {started:result.code===0};
}
module.exports={LAYERS,exePath,elevated,withFlag,always,setAlways,relaunch};
