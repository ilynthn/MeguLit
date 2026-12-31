// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 维护者 11-30：游戏以管理员权限运行时，MeguLit 弹窗请用户以管理员身份重新打开；勾「以后不再询问」则 Windows 确认一次，
   锁好安装目录（所有者 Administrators，Users 只读执行）并注册计划任务，之后打开不再询问。没勾就每次由 Windows 确认。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const E=require('../services/elevation.cjs');
/* The desktop host passes the desktop user's SID to the service (desktop/src/browser_access.rs) */
const DESKTOP_SID='S-1-5-21-1110-2220-3330-1001';
process.env.MEGULIT_DESKTOP_USER_SID=DESKTOP_SID;

function install(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-elev-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'MeguLit.exe');fs.writeFileSync(exe,'MZ');return {root,exe};
}
/* HKCU\...\Uninstall\MeguLit InstallLocation, as reg query prints it */
const installedAt=root=>({reg:()=>({code:0,stdout:'\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MeguLit\r\n    InstallLocation    REG_SZ    '+root+'\r\n\r\n',stderr:''})});
/* powershell.exe calls are administrator scripts; the read-only queries for the registered task and the local
   Administrators group are their own 'task-query' and 'group-query'. Unless a test says otherwise the desktop user is
   an administrator */
const query=args=>{const text=String(args.at(-1));return text.includes('Get-ScheduledTask')?'task-query':text.includes('Get-LocalGroupMember')?'group-query':'';};
const adminGroup=()=>({code:0,stdout:DESKTOP_SID+'\r\n',stderr:''});
function shell(handlers={}){
 const calls=[];
 const exec=async(file,args,options)=>{const name=query(args)||path.win32.basename(file);calls.push([name,...args]);const h=handlers[name]||(name==='group-query'?adminGroup:null);return h?h(args,options):{code:0,stdout:'',stderr:''};};
 return {calls,exec};
}

test('一次性管理员脚本：跳过整树备份，把整个安装目录交给 Administrators、Users 只读执行，最后注册最高权限计划任务',()=>{
 const script=E.enableScript({root:'C:\\Users\\P\\AppData\\Local\\MeguLit',exe:'C:\\Users\\P\\AppData\\Local\\MeguLit\\MeguLit.exe',sid:DESKTOP_SID});
 assert.doesNotMatch(script,/\/save\b/i,'新安装不遍历整树备份 ACL');
 const order=["/setowner '*S-1-5-32-544'",'/reset /T',"'*S-1-5-32-545:(OI)(CI)RX'",'RunLevel Highest','elevated-task.json'].map(k=>script.indexOf(k));
 assert.ok(order.every(i=>i>=0),order.join());
 assert.deepEqual([...order].sort((a,b)=>a-b),order,'owner → reset → lock → task → marker');
 assert.match(script,/\/inheritance:r \/grant:r '\*S-1-5-32-544:\(OI\)\(CI\)F' '\*S-1-5-18:\(OI\)\(CI\)F' '\*S-1-5-32-545:\(OI\)\(CI\)RX'/);
 assert.doesNotMatch(script,/S-1-5-32-545:\(OI\)\(CI\)(F|M)/,'users never get write on the install folder');
 assert.match(script,/-Argument '--from-task'/);
 /* 维护者：锁了也不影响用户自己调整——纯数据目录和根目录 json 给该用户修改权，会执行的目录不给 */
 assert.match(script,/@\('data','logs','The Seed','secrets'\)/);
 assert.match(script,/@\('data','logs','The Seed','secrets'\)[^\n]*\/grant '\*S-1-5-21-1110-2220-3330-1001:\(OI\)\(CI\)M'/);
 for(const code of ['services','core','native','runtime','cache','web','update'])assert.doesNotMatch(script,new RegExp(`'${code}'[^\\n]*${DESKTOP_SID}`),code+' stays read-only');
 assert.ok(script.indexOf("'*S-1-5-32-545:(OI)(CI)RX'")<script.indexOf("@('data'"),'data folders are opened after the lock');
 assert.doesNotMatch(script,/\/grant [^\n]+?\/T\b/,'继承已恢复，开放数据目录无需再逐文件授予权限');
 /* 11-30 实测：管理员进程里的 WebView2 会降回普通权限，浏览器数据目录锁成只读就白屏报 data directory 错 */
 for(const profile of ['webview-profile','webview-profile-admin','moji-web-profile-admin','kanji-go-profile-admin','webview-recovery'])assert.match(script,new RegExp(`'${profile}'[^\\n]*'\\*${DESKTOP_SID}:\\(OI\\)\\(CI\\)M'`),profile+' stays writable for the de-elevated WebView2');
 assert.ok(script.indexOf("'*S-1-5-32-545:(OI)(CI)RX'")<script.indexOf("'webview-profile'"),'profiles are opened after the lock');
 assert.match(script,/\$root=\(Get-Location\)\.ProviderPath;\$exe=Join-Path \$root 'MeguLit\.exe'/,'the install path stays out of the encoded script');
 const off=E.disableScript({root:'C:\\M',sid:DESKTOP_SID});
 assert.match(off,/else\{& \$icacls \$root \/reset \/T/);assert.match(off,/Unregister-ScheduledTask/);assert.match(off,/\/restore \$backup/);assert.match(off,new RegExp(`/setowner '\\*${DESKTOP_SID}'`));
});

/* 12-06 反馈（解压版）：锁目录后只按 whoami 打印的提权账户名授权。名字解析不到 WebView2 实际使用的账户时，
   cache/webview-profile-admin、cache/webview-recovery 和 data 对浏览器都只读，首页报 0x800700AA；计划任务没登记成功的
   每次 --take-over 启动都会重新锁一遍，所以手动放开权限、更新后又复发 */
test('锁目录后按宿主传来的桌面用户 SID 授权浏览器数据目录、备用目录和 data，不依赖解析账户名',async t=>{
 const unresolved='PC\\��';
 const script=E.enableScript({user:unresolved,sid:DESKTOP_SID});
 const grants=script.split('\n').filter(line=>line.includes('/grant ')&&!line.includes('/grant:r'));
 for(const dir of ["'data'","'webview-profile-admin'","'webview-recovery'","'*.json'"])
  assert.ok(grants.some(line=>line.includes(dir)&&line.includes(`'*${DESKTOP_SID}:`)),dir+' is granted to the desktop user SID');
 assert.ok(grants.every(line=>!/\$user\b|\$\{user\}/.test(line)),'no grant depends on resolving an account name');
 assert.throws(()=>E.enableScript({user:unresolved,sid:'PC\\P'}),/USER_UNKNOWN/,'only a SID is accepted');

 const {root,exe}=install(t);
 const high='Mandatory Label\\High Mandatory Level Label S-1-16-12288';
 const elevatedAccount='S-1-5-21-1110-2220-3330-500';
 for(const [passed,expected] of [[DESKTOP_SID,DESKTOP_SID],[undefined,elevatedAccount]]){
  const scripts=[];
  const runner=shell({...installedAt(root),whoami:args=>({code:0,stdout:args[0]==='/groups'?high:args[0]==='/user'?`"pc\\admin","${elevatedAccount}"\r\n`:'PC\\admin\r\n',stderr:''}),
   'powershell.exe':args=>{scripts.push(Buffer.from(args.at(-1),'base64').toString('utf16le'));return {code:0,stdout:'',stderr:''};}});
  if(passed)process.env.MEGULIT_DESKTOP_USER_SID=passed;else delete process.env.MEGULIT_DESKTOP_USER_SID;
  try{await E.enableSilent(root,exe,runner.exec);}finally{process.env.MEGULIT_DESKTOP_USER_SID=DESKTOP_SID;}
  assert.match(scripts[0],new RegExp(`'webview-recovery'[^\\n]*'\\*${expected}:\\(OI\\)\\(CI\\)M'`),
   passed?'the elevated service grants the desktop user the host passed, not its own account':'without the host it falls back to its own account SID');
 }
});

/* 12-07（#1949 未处理）：计划任务仍按 whoami 打印的名字注册。whoami 按控制台代码页输出（中文系统是 GBK），Node 按 UTF-8
   读成乱码；替别的用户提权的账户名也不是桌面用户。Task Scheduler 解析不到就拒绝注册，不写 elevated-task.json，
   之后每次 --take-over 启动、首页打开后都再跑一遍锁目录脚本。
   Task Scheduler 在这里按脚本实际传的 principal 模拟：只认得 SID 和能解析的账户名 */
const ADMIN_SID='S-1-5-21-1110-2220-3330-500';
function scheduler(root,{accounts={[DESKTOP_SID]:DESKTOP_SID,[ADMIN_SID]:ADMIN_SID,'PC\\张三':DESKTOP_SID,'PC\\admin':ADMIN_SID},refuse='0x80070534',admins=[ADMIN_SID,DESKTOP_SID]}={}){
 const state={task:null,scripts:0};
 const principal=script=>{
  const sid=/-UserId '(S-1-[\d-]+)'/.exec(script)?.[1];if(sid)return sid;
  const name=/\$user=\[Text\.Encoding\]::Unicode\.GetString\(\[Convert\]::FromBase64String\('([^']+)'\)\)/.exec(script)?.[1];
  return name?Buffer.from(name,'base64').toString('utf16le'):'';
 };
 const handlers={
  'powershell.exe':args=>{
   const script=Buffer.from(args.at(-1),'base64').toString('utf16le');state.scripts++;
   if(!/Register-ScheduledTask/.test(script))return {code:0,stdout:'',stderr:''};
   const account=accounts[principal(script)];
   if(!account)return {code:Number(/catch\{.*?;exit (\d+)\}/.exec(script)?.[1]||1),stdout:'',stderr:refuse+'\r\n'};
   state.task={exe:path.join(root,'MeguLit.exe'),account};
   fs.writeFileSync(path.join(root,'elevated-task.json'),JSON.stringify({exe:state.task.exe,priority:Number(/;priority=(\d+)\}/.exec(script)?.[1])||undefined}));
   return {code:0,stdout:'',stderr:''};
  },
  'task-query':()=>({code:0,stdout:state.task?Buffer.from(state.task.exe).toString('base64')+'\r\n':'',stderr:''}),
  schtasks:()=>({code:state.task?0:1,stdout:'',stderr:''}),
  'group-query':()=>({code:0,stdout:admins.join('\r\n')+'\r\n',stderr:''}),
 };
 return {state,handlers};
}
const HIGH='Mandatory Label\\High Mandatory Level Label S-1-16-12288';
const account=(name,sid)=>args=>({code:0,stdout:args[0]==='/groups'?HIGH:args[0]==='/user'?`"${name}","${sid}"\r\n`:name+'\r\n',stderr:''});
test('计划任务按桌面用户 SID 注册：中文账户名（GBK 输出）和替别的用户提权都能注册，第二次启动不再跑锁目录脚本',async t=>{
 if(process.platform!=='win32')return t.skip('Windows administrator startup');
 const byDefault=async()=>true;
 /* 「张三」in GBK as whoami prints it on a Chinese system, read by Node as UTF-8. The second desktop user is an
    administrator who elevated with another administrator account */
 const gbk=Buffer.concat([Buffer.from('PC\\'),Buffer.from([0xD5,0xC5,0xC8,0xFD])]).toString('utf8');
 for(const [label,whoami] of [['Chinese account name',account(gbk,DESKTOP_SID)],['elevated by another account',account('PC\\admin',ADMIN_SID)]]){
  const {root,exe}=install(t),{state,handlers}=scheduler(root);
  const start=()=>{const runner=shell({...installedAt(root),...handlers,whoami});return E.ensureDefault(root,exe,runner.exec,byDefault).then(result=>({result,runner}));};
  const first=await start();
  assert.equal(state.task?.account,DESKTOP_SID,label+': the task runs as the desktop user');
  assert.deepEqual(first.result,{silent:true},label);
  const second=await start();
  assert.ok(!second.runner.calls.some(c=>c[0]==='powershell.exe'),label+': the next --take-over start does not lock the installation again');
  assert.deepEqual(second.result,{silent:true});
 }
});
/* 2026-12-25：计划任务没写优先级，系统默认 7 就是「低于正常」，MeguLit、它的服务和它启动的游戏全都跟着低。游戏占满处理器时主进程
   一停就是一秒以上，云端实测一部 RPG Maker 的台词最多晚了 4 分钟 */
test('计划任务按正常优先级启动 MeguLit：新登记的带上，旧任务由管理员实例改一次，改失败下次再试',async t=>{
 if(process.platform!=='win32')return t.skip('Windows administrator startup');
 assert.match(E.enableScript({sid:DESKTOP_SID}),/New-ScheduledTaskSettingsSet [^\n]*-Priority 4\n/);
 const {root,exe}=install(t),marker=path.join(root,'elevated-task.json'),scripts=[];let code=1;
 fs.writeFileSync(marker,JSON.stringify({exe,sid:DESKTOP_SID}));
 const start=async()=>{const runner=shell({...installedAt(root),whoami:account('PC\\P',DESKTOP_SID),schtasks:()=>({code:0,stdout:'',stderr:''}),
  'powershell.exe':args=>{scripts.push(Buffer.from(args.at(-1),'base64').toString('utf16le'));return {code,stdout:'',stderr:''};}});
  assert.deepEqual(await E.ensureDefault(root,exe,runner.exec,async()=>true),{silent:true});};
 await start();
 assert.equal(scripts.length,1);assert.match(scripts[0],/Settings\.Priority=4\n[\s\S]*Set-ScheduledTask/);
 assert.ok(!/icacls \$|Register-ScheduledTask/.test(scripts[0]),'the installation is not locked again');
 assert.equal(JSON.parse(fs.readFileSync(marker,'utf8')).priority,undefined);
 code=0;await start();assert.equal(scripts.length,2,'refused once: tried again');
 assert.deepEqual(JSON.parse(fs.readFileSync(marker,'utf8')),{exe,sid:DESKTOP_SID,priority:4});
 await start();assert.equal(scripts.length,2,'done once');
 const main=fs.readFileSync(path.join(__dirname,'../desktop/src/main.rs'),'utf8');
 assert.ok(main.indexOf('"--from-task"){single_instance::normal_priority();}')>0&&main.indexOf('normal_priority()')<main.indexOf('single_instance::take_over(&root)'),'an old task\'s start is lifted before anything is started from it');
});
const version=(root,label)=>{fs.mkdirSync(path.join(root,'web'),{recursive:true});fs.writeFileSync(path.join(root,'web','about.js'),`export const VERSION='${label}';\n`);};
test('注册被拒时诊断记下原因，同一版本不再每次启动重锁、更新后再试一次；任务只在缺失或指向别的 exe 时重做，旧版账户名形式的记录照样认',async t=>{
 if(process.platform!=='win32')return t.skip('Windows administrator startup');
 const byDefault=async()=>true,whoami=account('PC\\P',DESKTOP_SID);
 const {root,exe}=install(t),{state,handlers}=scheduler(root,{accounts:{},refuse:'0x80070422'});
 version(root,'1.4.36');
 const start=()=>{const runner=shell({...installedAt(root),...handlers,whoami});return E.ensureDefault(root,exe,runner.exec,byDefault).then(result=>({result,runner}));};
 assert.deepEqual((await start()).result,{silent:false});
 const log=fs.readFileSync(path.join(root,'logs','elevation.log'),'utf8');
 assert.match(log,/task-register-failed exit=3 hresult=0x80070422/);
 assert.ok(!log.includes(root)&&!log.includes('PC\\P'),'no path or account name in the diagnostics');
 const again=await start();
 assert.ok(!again.runner.calls.some(c=>c[0]==='powershell.exe'),'a refused registration is not retried on every start');
 version(root,'1.4.37');
 assert.ok((await start()).runner.calls.some(c=>c[0]==='powershell.exe'),'after an update it is tried once more');
 assert.ok(!(await start()).runner.calls.some(c=>c[0]==='powershell.exe'),'then not again within that version');
 assert.equal(JSON.parse(fs.readFileSync(path.join(root,'data','elevation-task-failed.json'),'utf8')).version,'1.4.37');
 /* the settings switch still tries again */
 const retry=shell({...installedAt(root),...handlers,whoami});await E.enableSilent(root,exe,retry.exec);
 assert.ok(retry.calls.some(c=>c[0]==='powershell.exe'));

 /* the task is there for this exe: an old name-form marker still counts; a lost marker is only written back */
 const ok=install(t),task=scheduler(ok.root);task.state.task={exe:ok.exe,account:DESKTOP_SID};
 const startOk=()=>{const runner=shell({...installedAt(ok.root),...task.handlers,whoami});return E.ensureDefault(ok.root,ok.exe,runner.exec,byDefault).then(result=>({result,runner}));};
 fs.writeFileSync(path.join(ok.root,'elevated-task.json'),JSON.stringify({exe:ok.exe,user:'PC\\P'}));
 assert.deepEqual((await startOk()).result,{silent:true},'a marker from an older version');
 fs.rmSync(path.join(ok.root,'elevated-task.json'));
 const lost=await startOk();
 assert.ok(!lost.runner.calls.some(c=>c[0]==='powershell.exe'),'a lost marker does not lock the installation again');
 assert.deepEqual(lost.result,{silent:true},'the marker is written back');
 /* the task starts another exe (moved installation): set it up again */
 task.state.task={exe:path.join(ok.root,'..','elsewhere','MeguLit.exe'),account:DESKTOP_SID};fs.rmSync(path.join(ok.root,'elevated-task.json'));
 const moved=await startOk();
 assert.ok(moved.runner.calls.some(c=>c[0]==='powershell.exe'));
 assert.deepEqual(moved.result,{silent:true});
});

/* 维护者 12-07：标准用户输入管理员凭据提权时，计划任务给桌面用户也拿不到管理员令牌：不登记、不锁目录，每次照旧由 Windows 确认 */
test('桌面用户不是管理员（标准用户输入管理员凭据）：不登记计划任务、不锁目录，诊断记下原因，之后启动也不重跑',async t=>{
 if(process.platform!=='win32')return t.skip('Windows administrator startup');
 const byDefault=async()=>true,whoami=account('PC\\admin',ADMIN_SID);
 const {root,exe}=install(t),{state,handlers}=scheduler(root,{admins:[ADMIN_SID]});
 const start=()=>{const runner=shell({...installedAt(root),...handlers,whoami});return E.ensureDefault(root,exe,runner.exec,byDefault).then(result=>({result,runner}));};
 const first=await start();
 assert.deepEqual(first.result,{silent:false});
 assert.ok(!first.runner.calls.some(c=>c[0]==='powershell.exe'),'the installation is not locked');
 assert.equal(state.task,null,'no task is registered');
 assert.equal(fs.existsSync(path.join(root,'elevated-task.json')),false,'later starts keep asking Windows');
 const second=await start();
 assert.ok(!second.runner.calls.some(c=>c[0]==='powershell.exe'||c[0]==='group-query'),'nothing runs again on the next start');
 const log=fs.readFileSync(path.join(root,'logs','elevation.log'),'utf8');
 assert.deepEqual(log.trim().split('\n').map(line=>line.split(' ').slice(1).join(' ')),['task-skipped desktop-user-not-admin']);
 /* an administrator desktop user elevated by the same account never needs the group lookup */
 const own=install(t),mine=scheduler(own.root,{admins:[]});
 const runner=shell({...installedAt(own.root),...mine.handlers,whoami:account('PC\\P',DESKTOP_SID)});
 assert.deepEqual(await E.ensureDefault(own.root,own.exe,runner.exec,byDefault),{silent:true});
 assert.ok(!runner.calls.some(c=>c[0]==='group-query'));
});

test('计划任务只在记录的 exe 就是本 exe 且任务存在时使用；否则重开走 Windows 确认',async t=>{
 const {root,exe}=install(t);
 const none=shell();
 assert.equal(await E.silent(root,exe,none.exec),false,'no marker');
 fs.writeFileSync(path.join(root,'elevated-task.json'),JSON.stringify({exe:path.join(root,'Other.exe')}));
 assert.equal(await E.silent(root,exe,none.exec),false,'marker for another exe');
 fs.writeFileSync(path.join(root,'elevated-task.json'),'\ufeff'+JSON.stringify({exe}));
 const missing=shell({schtasks:()=>({code:1,stdout:'',stderr:''})});
 assert.equal(await E.silent(root,exe,missing.exec),false,'task deleted');
 const present=shell();
 assert.equal(await E.silent(root,exe,present.exec),true);
 const viaTask=shell();
 assert.deepEqual(await E.relaunch(root,exe,viaTask.exec),{started:true});
 assert.deepEqual(viaTask.calls.at(-1),['schtasks','/run','/tn',E.TASK],'silent: reopened through the task, no confirmation');
 fs.rmSync(path.join(root,'elevated-task.json'));
 const runas=shell();
 assert.deepEqual(await E.relaunch(root,exe,runas.exec),{started:true});
 assert.equal(runas.calls.at(-1)[0],'powershell.exe');
 assert.match(runas.calls.at(-1).at(-1),/-Verb RunAs -ArgumentList \(ConvertFrom-Json \$env:MEGULIT_ELEVATION_ARGS\)/);
 const declined=shell({'powershell.exe':()=>({code:1,stdout:'',stderr:'The operation was canceled by the user.'})});
 assert.deepEqual(await E.relaunch(root,exe,declined.exec),{started:false});
});

test('开启「不再询问」：Windows 确认被拒时什么都不改',async t=>{
 const {root,exe}=install(t);
 const declined=shell({...installedAt(root),whoami:()=>({code:0,stdout:'PC\\P\r\n',stderr:''}),'powershell.exe':()=>({code:1,stdout:'',stderr:''})});
 assert.deepEqual(await E.enableSilent(root,exe,declined.exec),{silent:false});
 assert.equal(fs.existsSync(path.join(root,'elevated-task.json')),false);
 assert.ok(declined.calls.some(c=>c[0]==='powershell.exe'&&/-Verb RunAs -WindowStyle Hidden -Wait/.test(c.at(-1))));
});

test('提权判断看令牌里的高完整性标签',async()=>{
 if(process.platform!=='win32')return;
 assert.equal(await E.elevated(async()=>({code:0,stdout:'Mandatory Label\\High Mandatory Level Label S-1-16-12288',stderr:''})),true);
 assert.equal(await E.elevated(async()=>({code:0,stdout:'Mandatory Label\\Medium Mandatory Level Label S-1-16-8192',stderr:''})),false);
});

test('administrator scripts are passed inline without leaving a PowerShell file in the temporary directory',async t=>{
 if(process.platform!=='win32')return t.skip('Windows administrator startup');
 const {root,exe}=install(t);
 const temp=path.join(root,'temp');
 fs.mkdirSync(temp);
 t.mock.method(os,'tmpdir',()=>temp);
 const user='PC\\O’Brian';
 for(const administrator of [false,true]){
  const scripts=[];
  const runner=shell({...installedAt(root),whoami:args=>({code:0,stdout:args[0]==='/groups'?
   administrator?'S-1-16-12288':'S-1-16-8192':user,stderr:''}),
   'powershell.exe':(args,options)=>{
    assert.deepEqual(fs.readdirSync(temp),[],'no script file exists when PowerShell starts');
    assert.equal(options.cwd,root);
    const encoded=administrator?args.at(-1):args.at(-1).match(/'-EncodedCommand','([A-Za-z0-9+/=]+)'/)?.[1];
    assert.ok(encoded);
    if(administrator)assert.equal(args.at(-2),'-EncodedCommand');
    else assert.match(args.at(-1),/-Verb RunAs /);
    scripts.push(Buffer.from(encoded,'base64').toString('utf16le'));
    return {code:0,stdout:'',stderr:''};
   }});
  await E.enableSilent(root,exe,runner.exec);
  await E.disableSilent(root,runner.exec);
  /* each goes to the installation first, wherever Windows started it (elevation-game-links.test.cjs runs them) */
  assert.deepEqual(scripts.map(script=>script.slice(script.indexOf('\n')+1)),[E.enableScript({sid:DESKTOP_SID}),E.disableScript({sid:DESKTOP_SID})]);
  for(const script of scripts)assert.equal(script.includes('Brian'),false,'no account name reaches the script');
 }
});

test('cancelling task removal leaves the current administrator startup setting in place',async t=>{
 const {root,exe}=install(t);
 fs.writeFileSync(path.join(root,'elevated-task.json'),JSON.stringify({exe}));
 const runner=shell({whoami:()=>({code:0,stdout:'PC\\P'}),'powershell.exe':()=>({code:1})});
 assert.deepEqual(await E.disableSilent(root,runner.exec),{silent:true});
 assert.equal(E.optedOut(root),false);
});

test('a removed startup task stays disabled even if restoring permissions fails',async t=>{
 const {root,exe}=install(t);
 const marker=path.join(root,'elevated-task.json');
 fs.writeFileSync(marker,JSON.stringify({exe}));
 const runner=shell({whoami:()=>({code:0,stdout:'PC\\P'}),'powershell.exe':()=>{
  fs.unlinkSync(marker);
  return {code:1};
 }});
 await assert.rejects(E.disableSilent(root,runner.exec),/ELEVATION_ACL_RESTORE_FAILED/);
 assert.equal(E.optedOut(root),true);
 assert.equal(await E.silent(root,exe,runner.exec),false);
});

test('主窗口：拒绝访问时弹一次，已是管理员不弹；勾不再询问先开任务再重开；桌面宿主按任务重开并接手旧实例',()=>{
 const app=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8');
 assert.match(app,/addEventListener\('megulit:hook-permission',\(\)=>\{elevationPrompt\(\)/);
 assert.match(app,/elevationAsked\.has\(String\(permission\.gameId\)\)/);
 assert.match(app,/if\(!state\?\.available\|\|state\.elevated\)return;/);
 const shared=fs.readFileSync(path.join(__dirname,'../web/elevation-prompt.js'),'utf8');
 assert.match(app,/data-elevation-setting/);
 for(const word of ['以后都以管理员身份打开，不再询问','以管理员身份运行，不再询问','Run as administrator without asking','管理者として実行し、確認しない'])assert.ok((app+shared).includes(word),word);
 const main=fs.readFileSync(path.join(__dirname,'../desktop/src/main.rs'),'utf8');
 assert.match(main,/if let Some\(code\)=single_instance::relaunch_elevated\(&root\)\{std::process::exit\(code\);\}/,'the starter exits with the code of the administrator instance, after it ended');
 assert.match(main,/arg=="--take-over"\|\|arg=="--from-task"\)\{single_instance::take_over/);
 const host=fs.readFileSync(path.join(__dirname,'../desktop/src/single_instance.rs'),'utf8');
 assert.match(host,/pub fn relaunch_elevated\(root:&Path\)->Option<i32>\{\s*if elevated\(\)\|\|separate_copy\(\)\{return None;\}/,'an elevated host never loops through the task');
 assert.match(host,/let started=match through_task\(root,&exe\)\{Some\(started\)=>started,None=>Started::Waitable\(elevated_default\(root,&exe,&off\)\?\)\}/,'the task first, then the default elevation');
 assert.match(host,/if own\.is_none\(\)\|\|own!=saved\{/,'the task is used only for the exe it was made for');
});

test('重启记录只在管理员接手时消费一次，拒绝过期、未来时间和无法识别的记录',async t=>{
 const {root}=install(t),data=path.join(root,'data');fs.mkdirSync(data);
 const file=path.join(data,'pending-attach.json'),now=1000000;
 const takeover=async()=>true,ordinary=async()=>false;
 E.rememberAttach(root,'fixture',now);
 assert.deepEqual(JSON.parse(fs.readFileSync(file)),{gameId:'fixture',at:now});
 assert.equal(await E.takePendingAttach(root,ordinary,()=>now),null);
 assert.deepEqual(await E.takePendingAttach(root,takeover,()=>now+119999),{gameId:'fixture',at:now});
 assert.equal(await E.takePendingAttach(root,takeover,()=>now),null);
 for(const at of [now-120000,now+1]){
  E.rememberAttach(root,'fixture',at);
  assert.equal(await E.takePendingAttach(root,takeover,()=>now),null);
  assert.equal(fs.existsSync(file),false);
 }
 fs.writeFileSync(file,'{');
 assert.equal(await E.takePendingAttach(root,takeover,()=>now),null);
 assert.equal(fs.existsSync(file),false);
});
test('等待接手时卡片保持三语进行中，只有同一游戏实连才显示重连成功',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {bindElevationAction,elevationWords,followElevationResume}=await import('../web/elevation-prompt.js');
 for(const words of Object.values(elevationWords)){
  const note={dataset:{}},go={},el={isConnected:true,querySelector:q=>q==='.elevation-note'?note:q==='[data-elevation-go]'?go:{checked:false}};
  bindElevationAction(el,async()=>({started:true}),{},words);
  await go.onclick();assert.equal(note.textContent,words.starting);
  t.mock.timers.tick(8000);assert.equal(note.textContent,words.retry);assert.equal(go.disabled,false);
 }
 const check=async states=>{const messages=[];await followElevationResume({gameId:'a',title:'ゲーム',at:Date.now()},async()=>states.shift(),msg=>messages.push(msg),'zh',async()=>{});return messages;};
 assert.deepEqual(await check([{attachedGameId:'other'},{attachedGameId:'a'}]),['已以管理员身份重新连接「ゲーム」']);
 assert.deepEqual(await check([{libraryOnly:true}]),[]);
});

test('接手启动才读提示，取消重启会撤回当前记录',async t=>{
 const {root}=install(t);fs.mkdirSync(path.join(root,'data'));
 const file=path.join(root,'data','pending-attach.json');
 const seen=[];
 const result=await E.relaunchForGame(root,'fixture',async()=>{
  seen.push(JSON.parse(fs.readFileSync(file)).gameId);return {started:false};
 });
 assert.deepEqual(seen,['fixture']);assert.deepEqual(result,{started:false});
 assert.equal(fs.existsSync(file),false);
});
test('同一进程已连接后状态才带游戏编号',()=>{
 const {Runtime}=require('../services/runtime.cjs');
 const hooks={pid:process.pid,state:{processAttached:false}};
 const state={reader:{gamePid:process.pid,gameId:'fixture',gal:{hooks}}};
 const connected=()=>Runtime.prototype.readerStatusRaw.call(state).attachedGameId;
 assert.equal(connected(),undefined);
 hooks.state.processAttached=true;assert.equal(connected(),'fixture');
 hooks.pid++;assert.equal(connected(),undefined);
});

/* 维护者 12-01「直接让 MeguLit 默认管理员运行」：没关掉就以管理员身份重开自己；管理员实例第一次打开登记计划任务，之后不再确认；
   设置里关掉才记下 data/elevation-off.json，桌面宿主看到它照常普通启动 */
test('默认以管理员身份运行：管理员实例自动登记计划任务，关掉后不再提权',async t=>{
 if(process.platform!=='win32')return;
 const {root,exe}=install(t);
 const byDefault=async()=>true,isolated=async()=>false;
 const high='Mandatory Label\High Mandatory Level Label S-1-16-12288',medium='Mandatory Label\Medium Mandatory Level Label S-1-16-8192';
 let registered=false;
 const admin=shell({...installedAt(root),whoami:args=>({code:0,stdout:args[0]==='/groups'?high:'PC\P\r\n',stderr:''}),
  'powershell.exe':()=>{registered=true;fs.writeFileSync(path.join(root,'elevated-task.json'),JSON.stringify({exe,priority:4}));return {code:0,stdout:'',stderr:''};},
  schtasks:()=>({code:registered?0:1,stdout:'',stderr:''})});
 const headless=shell({whoami:args=>({code:0,stdout:args[0]==='/groups'?high:'PC\\P\r\n',stderr:''}),schtasks:()=>({code:1,stdout:'',stderr:''})});
 assert.deepEqual(await E.ensureDefault(root,exe,headless.exec,isolated),{silent:false});
 assert.ok(!headless.calls.some(c=>c[0]==='powershell.exe'),'an elevated --headless-ui-check or other run not reopened by default never registers the task');
 assert.deepEqual(await E.ensureDefault(root,exe,admin.exec,byDefault),{silent:true});
 const run=admin.calls.find(c=>c[0]==='powershell.exe');
 assert.ok(run.includes('-EncodedCommand'),'already elevated: the script runs directly');
 assert.ok(!run.some(a=>/-Verb RunAs/.test(a)),'no second Windows confirmation');
 const again=admin.calls.length;await E.ensureDefault(root,exe,admin.exec,byDefault);
 assert.ok(!admin.calls.slice(again).some(c=>c[0]==='powershell.exe'),'registered once');

 const normal=install(t);
 const user=shell({whoami:args=>({code:0,stdout:args[0]==='/groups'?medium:'PC\P\r\n',stderr:''}),schtasks:()=>({code:1,stdout:'',stderr:''})});
 assert.deepEqual(await E.ensureDefault(normal.root,normal.exe,user.exec,byDefault),{silent:false});
 assert.ok(!user.calls.some(c=>c[0]==='powershell.exe'),'a normal instance never registers the task by itself');

 const off=shell({whoami:args=>({code:0,stdout:args[0]==='/groups'?high:'PC\P\r\n',stderr:''}),schtasks:()=>({code:1,stdout:'',stderr:''})});
 await E.disableSilent(root,off.exec);
 assert.equal(E.optedOut(root),true,'turning it off is remembered');
 const later=shell({whoami:args=>({code:0,stdout:args[0]==='/groups'?high:'PC\P\r\n',stderr:''}),schtasks:()=>({code:1,stdout:'',stderr:''})});
 await E.ensureDefault(root,exe,later.exec,byDefault);
 assert.ok(!later.calls.some(c=>c[0]==='powershell.exe'),'after turning it off nothing is registered again');
 const on=shell({...installedAt(root),whoami:args=>({code:0,stdout:args[0]==='/groups'?high:'PC\P\r\n',stderr:''})});
 await E.enableSilent(root,exe,on.exec);
 assert.equal(E.optedOut(root),false,'turning it back on clears the opt-out');

 const host=fs.readFileSync(path.join(__dirname,'../desktop/src/single_instance.rs'),'utf8');
 assert.match(host,/if off\.exists\(\)\|\|!default_elevation_for\(root,&exe,install_location\(\)\.as_deref\(\),false\)\{return None;\}\s*if after_closing\(root,true\)==Closing::Shown\{return Some\(0\);\}\s*let started=match through_task/,'both launch paths respect the opt-out and installed location');
 assert.match(host,/fn elevated_default\(root:&Path,exe:&Path,off:&Path\)->Option<Handle>\{[\s\S]*?if mutex_held\(root\)\{return None;\}/,'an already running instance never prompts again');
 assert.match(host,/ShellExecuteExW\(&mut info\)/);assert.match(host,/wide\("runas"/);assert.match(host,/wide\("--take-over"/);
 assert.match(host,/if !ok\{let _=std::fs::create_dir_all\(root\.join\("data"\)\);let _=std::fs::write\(off/,'declining the confirmation is remembered, no prompt on every start');
 const bridge=fs.readFileSync(path.join(__dirname,'../services/bridge.cjs'),'utf8');
 assert.match(bridge,/case 'elevation_resume':\{[\s\S]{0,200}ensureDefault\(root\)/);
});

/* 12-01 评审 #1623：
   1) 测试包启动器、开机自启、别的程序启动 MeguLit 后等它：默认提权重开时原进程马上退出，等待者以为 MeguLit 退了
   2) side-by-side 的测试版/副本也自动提权，丢了环境变量去关别的 MeguLit，还把全机共用的计划任务改指向自己、把自己目录锁成只有管理员可写 */
test('默认提权：原进程等管理员实例结束；测试版和副本不提权、不登记共用计划任务',async t=>{
 const main=fs.readFileSync(path.join(__dirname,'../desktop/src/main.rs'),'utf8'),host=fs.readFileSync(path.join(__dirname,'../desktop/src/single_instance.rs'),'utf8');
 assert.match(main,/if let Some\(code\)=single_instance::relaunch_elevated\(&root\)\{std::process::exit\(code\);\}/,'the started process stays until the administrator instance ends and exits with its code');
 assert.match(host,/mask:0x40\|0x100/,'runas keeps the new process handle (SEE_MASK_NOCLOSEPROCESS)');
 assert.match(host,/Started::Waitable\(handle\)=>\{let code=wait_exit\(handle\)/,'both the task and runas paths wait on the instance');
 assert.match(host,/fn separate_copy\(\)->bool\{std::env::var\("MEGULIT_SIDE_BY_SIDE"\)\.map\(\|v\|v=="1"\)[^}]*MEGULIT_TEST_BUILD/);
 assert.match(host,/if elevated\(\)\|\|separate_copy\(\)\{return None;\}/,'a side-by-side test build or copy never reopens itself as administrator');
 if(process.platform!=='win32')return;
 const high='Mandatory Label\\High Mandatory Level Label S-1-16-12288';
 const admin=(extra={})=>shell({whoami:args=>({code:0,stdout:args[0]==='/groups'?high:'PC\\P\r\n',stderr:''}),schtasks:()=>({code:1,stdout:'',stderr:''}),...extra});
 const byDefault=async()=>true,saved={side:process.env.MEGULIT_SIDE_BY_SIDE,build:process.env.MEGULIT_TEST_BUILD};
 t.after(()=>{for(const [k,v] of [['MEGULIT_SIDE_BY_SIDE',saved.side],['MEGULIT_TEST_BUILD',saved.build]])if(v===undefined)delete process.env[k];else process.env[k]=v;});
 delete process.env.MEGULIT_SIDE_BY_SIDE;delete process.env.MEGULIT_TEST_BUILD;
 /* a copy elsewhere: the installation is another folder */
 const copy=install(t),installed=install(t),elsewhere=admin(installedAt(installed.root));
 assert.deepEqual(await E.ensureDefault(copy.root,copy.exe,elsewhere.exec,byDefault),{silent:false});
 assert.ok(!elsewhere.calls.some(c=>c[0]==='powershell.exe'),'a copy outside the installed location never registers the shared task or locks its folder');
 assert.deepEqual(await E.enableSilent(copy.root,copy.exe,elsewhere.exec),{silent:false},'nor through the settings switch');
 const never=admin({reg:()=>({code:1,stdout:'',stderr:'ERROR: The system was unable to find the specified registry key or value.'})});
 await E.ensureDefault(copy.root,copy.exe,never.exec,byDefault);
 assert.ok(!never.calls.some(c=>c[0]==='powershell.exe'),'never installed: nothing registered');
 /* started side by side, even from the installed folder */
 for(const [k,v] of [['MEGULIT_SIDE_BY_SIDE','1'],['MEGULIT_TEST_BUILD','测试版']]){
  process.env[k]=v;const side=admin(installedAt(installed.root));
  await E.ensureDefault(installed.root,installed.exe,side.exec,byDefault);await E.enableSilent(installed.root,installed.exe,side.exec);
  assert.ok(!side.calls.some(c=>c[0]==='powershell.exe'),k+': a side-by-side instance never registers the shared task');
  delete process.env[k];
 }
 /* the installed folder registers it */
 let registered=false;
 const own=admin({...installedAt(installed.root.toUpperCase()+'\\'),'powershell.exe':()=>{registered=true;fs.writeFileSync(path.join(installed.root,'elevated-task.json'),JSON.stringify({exe:installed.exe}));return {code:0,stdout:'',stderr:''};},schtasks:()=>({code:registered?0:1,stdout:'',stderr:''})});
 assert.deepEqual(await E.ensureDefault(installed.root,installed.exe,own.exec,byDefault),{silent:true});
 assert.ok(own.calls.some(c=>c[0]==='reg'&&c.includes('InstallLocation')));
 /* a side-by-side copy never claims the installed location */
 const U=require('../services/uninstall.cjs'),env={test:process.env.NODE_TEST_CONTEXT,temp:process.env.TEMP,tmp:process.env.TMP};
 fs.mkdirSync(path.join(installed.root,'setup'));fs.writeFileSync(path.join(installed.root,'setup','uninstall.ps1'),'');
 /* registrable() skips test runs and folders inside %TEMP%: point %TEMP% at a sibling so the fixture counts as an install */
 const elsewhereTemp=path.join(installed.root,'..',path.basename(installed.root)+'-temp');
 delete process.env.NODE_TEST_CONTEXT;process.env.TEMP=process.env.TMP=elsewhereTemp;
 try{
  process.env.MEGULIT_SIDE_BY_SIDE='1';assert.equal(U._internal.registrable(installed.root),false,'side by side: no uninstall entry');
  delete process.env.MEGULIT_SIDE_BY_SIDE;assert.equal(U._internal.registrable(installed.root),true);
 }finally{for(const [k,v] of [['NODE_TEST_CONTEXT',env.test],['TEMP',env.temp],['TMP',env.tmp]])if(v===undefined)delete process.env[k];else process.env[k]=v;delete process.env.MEGULIT_SIDE_BY_SIDE;}
});
/* 12-01 评审 #1623：默认管理员后 MeguLit 在托盘里开着（管理员），用户再双击图标窗口不出来；测试版手动以管理员身份重开时丢了 side-by-side */
test('再次打开：已开着的 MeguLit 调到前台，不再提权；测试版手动提权保留 side-by-side',async t=>{
 const host=fs.readFileSync(path.join(__dirname,'../desktop/src/single_instance.rs'),'utf8'),main=fs.readFileSync(path.join(__dirname,'../desktop/src/main.rs'),'utf8');
 assert.match(host,/if elevated\(\)\|\|separate_copy\(\)\{return None;\}\s*\/\*[^*]*\*\/\s*if show_running\(root\)\{return Some\(0\);\}\s*let exe=/,'a normal start finds the open MeguLit before the task or runas');
 assert.match(host,/let shows=show_requests\(&root\);[\s\S]{0,300}if shows\.as_ref\(\)\.is_some_and\(\|s\|s\.taken\(\)\)\{crate::reveal\(&app\);\}/,'the open MeguLit shows its window when asked');
 assert.match(host,/if let Some\(pid\)=owner_pid\(root\)\{AllowSetForegroundWindow\(pid\);\}/,'the window may come to the front');
 assert.match(main,/for \(key,value\) in single_instance::copy_environment\(&std::env::args\(\)\.collect::<Vec<_>>\(\)\)\{std::env::set_var\(key,value\);\}\s*let root = root_directory\(\);/);
 const {root}=install(t),saved={side:process.env.MEGULIT_SIDE_BY_SIDE,build:process.env.MEGULIT_TEST_BUILD};
 t.after(()=>{for(const [k,v] of [['MEGULIT_SIDE_BY_SIDE',saved.side],['MEGULIT_TEST_BUILD',saved.build]])if(v===undefined)delete process.env[k];else process.env[k]=v;});
 const target=path.join(root,'O’Brian','MeguLit.exe');
 let forwarded;
 const runas=shell({'powershell.exe':(args,{env})=>{
  assert.match(args.at(-1),/-FilePath \$env:MEGULIT_ELEVATION_EXE -Verb RunAs/);
  assert.equal(args.at(-1).includes(target),false,'the path stays out of PowerShell source');
  assert.equal(env.MEGULIT_ELEVATION_EXE,target);
  forwarded=JSON.parse(env.MEGULIT_ELEVATION_ARGS);
  return {code:0};
 }});
 process.env.MEGULIT_SIDE_BY_SIDE='1';process.env.MEGULIT_TEST_BUILD='测试 版’';
 await E.relaunch(root,target,runas.exec);
 assert.deepEqual(forwarded,['--side-by-side','"--test-build=测试 版’"','--take-over']);
 delete process.env.MEGULIT_SIDE_BY_SIDE;delete process.env.MEGULIT_TEST_BUILD;
 await E.relaunch(root,target,runas.exec);
 assert.deepEqual(forwarded,['--take-over']);
});
