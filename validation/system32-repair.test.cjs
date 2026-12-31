// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #2940: the switch 以管理员身份运行 changed the permissions of Windows' System32 folders (1.4.27 to 1.4.48). The repair runs here with the real
   PowerShell, icacls and compiler on a temporary folder laid out like Windows, damaged the way the switch did it. This PC's own System32 and
   its scheduled tasks are never touched: the two paths at the top of the script are replaced and the task cmdlets are stand-ins. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process');
const R=require('../services/system32-repair.cjs');
const windows=process.platform==='win32',ADMINS='S-1-5-32-544',HEAD='$sys=[Environment]::SystemDirectory;$win=Split-Path $sys;';
const SYSTEM=path.join(process.env.SystemRoot||'C:\\Windows','System32'),POWERSHELL=path.join(SYSTEM,'WindowsPowerShell','v1.0','powershell.exe');
const powershell=(script,env={})=>spawnSync(POWERSHELL,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{env:{...process.env,...env},encoding:'utf8',windowsHide:true,timeout:120000});
const icacls=(...args)=>execFileSync(path.join(SYSTEM,'icacls.exe'),[...args,'/C','/Q'],{windowsHide:true,stdio:'ignore'});
const whoami=(...args)=>execFileSync(path.join(SYSTEM,'whoami.exe'),args,{encoding:'utf8',windowsHide:true});
const component=(name,version,folders)=>`<?xml version="1.0" encoding="utf-8"?><assembly xmlns="urn:schemas-microsoft-com:asm.v3" manifestVersion="1.0"><assemblyIdentity name="${name}" version="${version}" language="neutral"/>
 <directories>${folders.map(([at],i)=>`<directory destinationPath="$(runtime.system32)\\${at}"><securityDescriptor name="S${i}"/></directory>`).join('')}</directories>
 <trustInfo><security><accessControl><securityDescriptorDefinitions>${folders.map(([,sddl],i)=>`<securityDescriptorDefinition name="S${i}" sddl="${sddl}" operationHint="replace"/>`).join('')}</securityDescriptorDefinitions></accessControl></security></trustInfo></assembly>`;

/* a Windows folder as the switch left it */
function damagedWindows(t){
 const sid=/S-1-\d+(-\d+)+/.exec(whoami('/user','/fo','csv','/nh'))[0],admin=/S-1-16-(12288|16384)/.test(whoami('/groups'));
 /* without administrator rights nothing can be given to Administrators: this account stands in for them */
 const owner=admin?ADMINS:sid,win=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-win-')),sys=path.join(win,'System32');
 t.after(()=>{try{icacls(win,'/reset','/T');}catch{}fs.rmSync(win,{recursive:true,force:true});});
 for(const name of ['Temp','Logs','WinSxS/Manifests','System32/config/Journal','System32/winevt/Logs','System32/later','System32/unknown','System32/cache/webview-profile'])fs.mkdirSync(path.join(win,name),{recursive:true});
 for(const name of ['config/HIVE','winevt/Logs/a.evtx','later/x','unknown/x'])fs.writeFileSync(path.join(sys,name),'content of '+name);
 const full=`(A;OICI;FA;;;${sid})(A;OICI;FA;;;SY)`,manifests=path.join(win,'WinSxS','Manifests'),arch={AMD64:'amd64',ARM64:'arm64',x86:'x86'}[process.env.PROCESSOR_ARCHITEW6432||process.env.PROCESSOR_ARCHITECTURE];
 const put=(file,...args)=>fs.writeFileSync(path.join(manifests,arch+'_'+file+'.manifest'),component(...args));
 put('core_1','core','10.0.9.1',[['config','D:P'+full+'(A;OICI;FR;;;WD)']]);/* an older component: not the one that counts */
 put('core_2','core','10.0.10.1',[['config\\','D:P'+full]]);put('events','events','10.0.1.1',[['winevt','D:P'+full+'(A;CI;FR;;;AU)'],['later','D:P'+full]]);
 fs.writeFileSync(path.join(sys,'elevated-task.json'),JSON.stringify({exe:path.join(sys,'MeguLit.exe'),sid,priority:4}));
 icacls(win,'/setowner','*'+owner,'/T');icacls(win,'/inheritance:r','/grant:r',`*${sid}:(OI)(CI)F`,'*S-1-5-18:(OI)(CI)F','*S-1-5-32-545:(OI)(CI)RX');
 return {win,sys,sid,owner};
}
const sddl=target=>{const r=powershell(`$p=$env:MEGULIT_ACL;$(if([IO.Directory]::Exists($p)){[IO.Directory]::GetAccessControl($p,'Access')}else{[IO.File]::GetAccessControl($p,'Access')}).GetSecurityDescriptorSddlForm('Access')`,{MEGULIT_ACL:target});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const run=({win,sys,owner})=>{
 assert.ok(R.SCRIPT.includes(HEAD));const q=s=>"'"+s.replaceAll("'","''")+"'";
 return powershell(['Get-ScheduledTask','Unregister-ScheduledTask'].map(name=>`function ${name}{}`).join('\n')+'\n'+R.SCRIPT.replace(HEAD,()=>`$sys=${q(sys)};$win=${q(win)};`).replaceAll(ADMINS,owner).replace('O:BAD:P(A;OICI;FA;;;BA)',`D:P(A;OICI;FA;;;${owner})`));
};

test('the folders get back what Windows recorded for them, and what is inside follows',{skip:!windows&&'Windows permissions'},t=>{
 const w=damagedWindows(t),at=name=>path.join(w.sys,name),users=/;;;BU\)/;
 icacls(at('later'),'/grant','*S-1-5-19:(OI)(CI)R');/* changed by someone after the switch */
 const later=sddl(at('later')),unknown=sddl(at('unknown'));
 assert.match(sddl(at('config/HIVE')),users,'the damage: every user reads it');assert.ok(R.damaged(w.sys));

 const r=run(w);assert.equal(r.status,0,r.stderr);

 for(const name of ['config','config/Journal','config/HIVE','winevt/Logs/a.evtx'])assert.doesNotMatch(sddl(at(name)),users,name);
 assert.match(sddl(at('config')),/^D:P/);assert.doesNotMatch(sddl(at('config')),/;;;WD\)/,'the newest component counts');
 assert.match(sddl(at('winevt')),/;;;AU\)/);
 assert.equal(sddl(at('later')),later,'changed since: left alone');assert.equal(sddl(at('unknown')),unknown,'no record: left alone');
 assert.equal(fs.readFileSync(at('config/HIVE'),'utf8'),'content of config/HIVE');
 assert.equal(R.damaged(w.sys),false);assert.ok(!fs.existsSync(at('elevated-task.json')));assert.ok(!fs.existsSync(at('cache')));
 assert.match(fs.readFileSync(path.join(w.win,'Logs','MeguLit-system32.txt'),'utf8'),/restored .*config/);assert.deepEqual(fs.readdirSync(path.join(w.win,'Temp')),[]);
});

test('a PC without the note, or with a note that is not the switch\'s, is not changed',{skip:!windows&&'Windows permissions'},t=>{
 const w=damagedWindows(t),note=path.join(w.sys,'elevated-task.json'),before=sddl(path.join(w.sys,'config'));
 for(const text of [null,'{}','not json',JSON.stringify({exe:'C:\\Program Files\\MeguLit\\MeguLit.exe'})]){
  if(text===null)fs.rmSync(note);else fs.writeFileSync(note,text);
  assert.equal(R.damaged(w.sys),false,String(text));assert.notEqual(run(w).status,0,String(text));assert.equal(sddl(path.join(w.sys,'config')),before);
 }
});

test('without a record for config nothing is changed, and the reader can try again',{skip:!windows&&'Windows permissions'},t=>{
 const w=damagedWindows(t),before=sddl(path.join(w.sys,'winevt'));
 for(const file of fs.readdirSync(path.join(w.win,'WinSxS','Manifests')))if(/_core_/.test(file))fs.rmSync(path.join(w.win,'WinSxS','Manifests',file));
 assert.notEqual(run(w).status,0);assert.equal(sddl(path.join(w.sys,'winevt')),before);assert.ok(R.damaged(w.sys));
});

test('the script starts once, only on a damaged PC, and the state says when it is over',async()=>{
 let broken=false,calls=0,end;const options={isDamaged:()=>broken,run:()=>{calls++;return new Promise(resolve=>{end=resolve;});}};
 assert.deepEqual(R.repair('x',options),{damaged:false,running:false});assert.equal(calls,0);
 broken=true;assert.deepEqual(R.repair('x',options),{damaged:true,running:true});R.repair('x',options);await new Promise(setImmediate);assert.equal(calls,1);
 broken=false;end();await new Promise(setImmediate);assert.deepEqual(R.status(options.isDamaged),{damaged:false,running:false});
});

test('the script fits on a command line when Windows is asked for administrator rights',async()=>{
 let longest=0;await require('../services/elevation.cjs').administrator('C:\\'+'x'.repeat(250),R.SCRIPT,1,async(file,args)=>{longest=Math.max(longest,args.join(' ').length);return {code:0,stdout:'',stderr:''};});
 assert.ok(longest>10000&&longest<30000,String(longest));
});

/* the settings row, with a small stand-in for the page */
const load=()=>{const source=fs.readFileSync(path.join(__dirname,'..','web','system32-repair.js'),'utf8').replace(/^import .*tools-page\.js';$/m,'const confirmDialog=null;');return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));};
function page(){
 const help={textContent:''},button={disabled:false},row={dataset:{},isConnected:false,querySelector:q=>q==='button'?button:help,remove(){this.isConnected=false;}};
 globalThis.document={createElement:()=>row};return {row,button,help,after:{isConnected:true,after:r=>{r.isConnected=true;}}};
}
test('the row shows only on a damaged PC, and nothing starts before the reader confirms',async t=>{
 t.after(()=>{delete globalThis.document;});const {mountSystem32Repair,system32Words}=await load(),esc=s=>s;
 const keys=Object.keys(system32Words.zh);for(const locale of ['en','ja'])assert.deepEqual(Object.keys(system32Words[locale]),keys);
 for(const [damagedNow,agreed,after,said] of [[false],[true,false,true,[]],[true,true,false,[system32Words.zh.done]],[true,true,true,[system32Words.zh.failed]]]){
  const p=page(),calls=[],toasts=[];let polls=0,damaged=damagedNow;
  await mountSystem32Repair(p.after,{locale:'zh',esc,toast:s=>toasts.push(s),confirm:async()=>agreed,wait:async()=>{},api:async(action,params)=>{calls.push([action,params]);
   if(action==='system32_repair')return {damaged:true,running:true};if(calls.some(([a])=>a==='system32_repair')&&++polls>2)damaged=after;return {damaged,running:polls===1||polls===2};}});
  assert.equal(p.row.isConnected,damagedNow);if(!damagedNow)continue;
  assert.ok(!calls.some(([action])=>action==='system32_repair'));await p.button.onclick();
  assert.deepEqual(calls.filter(([action])=>action==='system32_repair'),agreed?[['system32_repair',{confirmed:true}]]:[]);
  assert.deepEqual(toasts,said);assert.equal(p.row.isConnected,!(agreed&&!after));assert.equal(p.button.disabled,false);
 }
});
