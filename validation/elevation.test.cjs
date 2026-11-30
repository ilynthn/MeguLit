// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 维护者 11-30：游戏以管理员权限运行时，MeguLit 让用户以管理员身份重新打开，或勾「总是以管理员身份打开」。
   两条都只走 Windows 确认：runas 启动同一个 exe（--take-over）、本用户兼容性标志 RUNASADMIN。不建计划任务或服务。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('../services/elevation.cjs');
const EXE='C:\Users\Player\AppData\Local\MeguLit\MeguLit.exe';
function registry(initial){
 const store=new Map(initial?[[EXE,initial]]:[]),calls=[];
 const exec=async(file,args)=>{calls.push([file,...args]);
  if(file==='reg'&&args[0]==='query'){const v=store.get(args[3]);return v==null?{code:1,stdout:'',stderr:''}:{code:0,stdout:`\r\n${E.LAYERS}\r\n    ${args[3]}    REG_SZ    ${v}\r\n`,stderr:''};}
  if(file==='reg'&&args[0]==='add'){store.set(args[3],args[7]);return {code:0,stdout:'',stderr:''};}
  if(file==='reg'&&args[0]==='delete'){store.delete(args[3]);return {code:0,stdout:'',stderr:''};}
  return {code:0,stdout:'',stderr:''};};
 return {store,calls,exec};
}
test('「总是以管理员身份打开」只增删本 exe 的 RUNASADMIN，保留其他兼容性标志',async()=>{
 const r=registry('~ HIGHDPIAWARE');
 assert.equal(await E.setAlways(true,EXE,r.exec),true);
 assert.equal(r.store.get(EXE),'~ HIGHDPIAWARE RUNASADMIN');
 assert.equal(await E.setAlways(false,EXE,r.exec),false);
 assert.equal(r.store.get(EXE),'~ HIGHDPIAWARE');
 const empty=registry(null);
 assert.equal(await E.setAlways(true,EXE,empty.exec),true);
 assert.equal(empty.store.get(EXE),'~ RUNASADMIN');
 assert.equal(await E.setAlways(false,EXE,empty.exec),false);
 assert.equal(empty.store.has(EXE),false,'only flag removed: the value is deleted');
 assert.ok(empty.calls.every(c=>c[0]==='reg'),'no scheduled task, no service');
});
test('以管理员身份重新打开：runas 同一个 exe 并带 --take-over；Windows 确认被拒时照常运行',async()=>{
 const calls=[];
 const ok=await E.relaunch(EXE,async(file,args)=>{calls.push([file,...args]);return {code:0,stdout:'',stderr:''};});
 assert.deepEqual(ok,{started:true});
 assert.equal(calls[0][0],'powershell.exe');
 assert.match(calls[0].at(-1),/Start-Process -FilePath 'C:\Users\Player\AppData\Local\MeguLit\MeguLit\.exe' -Verb RunAs -ArgumentList '--take-over'/);
 const declined=await E.relaunch(EXE,async()=>({code:1,stdout:'',stderr:'The operation was canceled by the user.'}));
 assert.deepEqual(declined,{started:false});
});
test('提权判断看令牌里的高完整性标签',async()=>{
 if(process.platform!=='win32')return;
 assert.equal(await E.elevated(async()=>({code:0,stdout:'Mandatory Label\High Mandatory Level Label S-1-16-12288',stderr:''})),true);
 assert.equal(await E.elevated(async()=>({code:0,stdout:'Mandatory Label\Medium Mandatory Level Label S-1-16-8192',stderr:''})),false);
});
test('主窗口：拒绝访问时弹一次提示窗，设置里有同名开关；新实例 --take-over 先请旧实例退出',()=>{
 const app=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8');
 assert.match(app,/addEventListener\('megulit:hook-permission',\(\)=>\{elevationPrompt\(\)/);
 assert.match(app,/elevationAsked\.has\(String\(permission\.gameId\)\)/,'one prompt per game');
 assert.match(app,/if\(!state\?\.available\|\|state\.elevated\)return;/,'never prompts when already elevated');
 assert.match(app,/data-elevation-setting/);
 for(const lang of ['以管理员身份重新打开','Reopen as administrator','管理者として開き直す'])assert.ok(app.includes(lang));
 const main=fs.readFileSync(path.join(__dirname,'../desktop/src/main.rs'),'utf8');
 assert.match(main,/arg==\"--take-over\"\)\{single_instance::take_over\(&root\);\}/);
});
