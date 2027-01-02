// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 (群友: 「能不能不加 exe 的加 bat 结尾的呀」「exe 都不好使，只能用 .bat」): some games only start through a launch
   script (.bat / .cmd) or a shortcut (.lnk) that sets variables, changes folder, passes arguments or switches locale. The
   library record keeps the game program (process, hook, engine, play time are the game's, never cmd.exe's) and the script
   the user chose (original.library.launchScript), which starts it. This module is the one reader of those files:
   plan()      the program the script starts, its arguments, folder and the variables the script sets;
   discover()  when the script cannot be read that far, the program that really appears under the script's process tree. */
const fs=require('node:fs'),path=require('node:path'),{execFile}=require('node:child_process');

const SCRIPT=/\.(bat|cmd)$/i,LINK=/\.lnk$/i;
const isScript=file=>SCRIPT.test(String(file||''))||LINK.test(String(file||''));
/* locale switchers a script may start the game through: the game is the first program among their arguments */
const LOCALE_TOOL=/^(leproc|lrproc|ntleas\w*|apploc|localeemulator)\.exe$/i;
/* programs a script runs that are never the game */
const NOT_GAME=/^(cmd|conhost|explorer|reg|regedit|regsvr32|timeout|choice|taskkill|tasklist|xcopy|robocopy|attrib|subst|mshta|wscript|cscript|powershell|pwsh|rundll32|msiexec|start)\.exe$/i;
const systemRoot=()=>path.resolve(process.env.SystemRoot||process.env.windir||'C:\\Windows');
const inside=(file,dir)=>{const f=path.resolve(file).toLowerCase(),d=dir.toLowerCase().replace(/[\\/]+$/,'');return f===d||f.startsWith(d+path.sep);};
const isFile=file=>{try{return fs.statSync(file).isFile();}catch{return false;}};

/* ---- shortcuts (MS-SHLLINK) ---- */
function readLink(file){
 let b;try{b=fs.readFileSync(file);}catch{return null;}
 if(b.length<0x4c||b.readUInt32LE(0)!==0x4c)return null;
 const flags=b.readUInt32LE(0x14),unicode=(flags&0x80)!==0;let at=0x4c;
 if(flags&0x1){if(at+2>b.length)return null;at+=2+b.readUInt16LE(at);}
 let base='';
 if(flags&0x2){if(at+4>b.length)return null;const size=b.readUInt32LE(at),head=b.readUInt32LE(at+4),info=b.readUInt32LE(at+8);
  const z16=o=>{let e=o;while(e+1<b.length&&b.readUInt16LE(e))e+=2;return b.toString('utf16le',o,e);};
  const z8=o=>{let e=o;while(e<b.length&&b[e])e++;return b.subarray(o,e);};
  if(info&1){
   if(head>=0x24){const local=b.readUInt32LE(at+28),suffix=b.readUInt32LE(at+32);if(local)base=z16(at+local)+(suffix?z16(at+suffix):'');}
   if(!base){const local=z8(at+b.readUInt32LE(at+16)),suffix=z8(at+b.readUInt32LE(at+24));
    /* the ANSI form is in the system code page, unknown here: only taken when it is plain ASCII */
    if(![...local,...suffix].some(c=>c>0x7f))base=local.toString('latin1')+suffix.toString('latin1');}
  }
  at+=size;}
 const strings={};
 for(const [bit,key] of [[0x4,'name'],[0x8,'relative'],[0x10,'cwd'],[0x20,'args'],[0x40,'icon']]){
  if(!(flags&bit))continue;if(at+2>b.length)return null;const n=b.readUInt16LE(at);at+=2;
  const bytes=n*(unicode?2:1);strings[key]=unicode?b.toString('utf16le',at,at+bytes):b.toString('latin1',at,at+bytes);at+=bytes;}
 /* EnvironmentVariableDataBlock: the target as typed, with %VARIABLES% */
 let expandable='';
 while(at+8<=b.length){const size=b.readUInt32LE(at);if(size<4)break;const sig=b.readUInt32LE(at+4);
  if(sig===0xa0000001&&size>=0x314){let e=at+268;const end=at+268+520;while(e+1<end&&b.readUInt16LE(e))e+=2;expandable=b.toString('utf16le',at+268,e);}
  at+=size;}
 const expand=s=>String(s||'').replace(/%([^%]+)%/g,(m,k)=>{const v=envValue(process.env,k);return v===undefined?m:v;});
 const dir=path.dirname(file);
 const places=[expand(expandable),base,strings.relative?path.resolve(dir,strings.relative):''].filter(Boolean),target=places.find(isFile)||'';
 /* folder：指着文件夹的快捷方式（services/local-look.cjs 看那个文件夹） */
 const folder=target?'':places.find(t=>fs.statSync(t,{throwIfNoEntry:false})?.isDirectory())||'';
 return {target,...(folder?{folder}:{}),args:strings.args||'',cwd:strings.cwd?path.resolve(dir,expand(strings.cwd)):''};
}

/* ---- batch files ---- */
function envValue(env,name){const key=Object.keys(env).find(k=>k.toLowerCase()===String(name).toLowerCase());return key===undefined?undefined:env[key];}
/* cmd's own word splitting, enough for program lines: quotes group, the quotes themselves are dropped */
function words(text){const out=[];let cur='',quoted=false,any=false;
 for(const c of String(text)){if(c==='"'){quoted=!quoted;any=true;continue;}if(!quoted&&/\s/.test(c)){if(any||cur){out.push(cur);cur='';any=false;}continue;}cur+=c;any=true;}
 if(any||cur)out.push(cur);return out;}
/* the raw text of the first word (with its quotes) and the rest, as cmd would see it */
function splitFirst(text){const s=String(text).replace(/^\s+/,'');let i=0,quoted=false;for(;i<s.length;i++){if(s[i]==='"')quoted=!quoted;else if(!quoted&&/\s/.test(s[i]))break;}return [s.slice(0,i),s.slice(i).replace(/^\s+/,'')];}
/* & && || | outside quotes end one command */
function commands(line){const out=[];let cur='',quoted=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"')quoted=!quoted;
  if(!quoted&&(c==='&'||c==='|')){out.push(cur);cur='';if(line[i+1]===c)i++;continue;}cur+=c;}out.push(cur);return out.map(s=>s.trim()).filter(Boolean);}
function decodings(bytes){
 const out=[];if(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)return [bytes.subarray(3).toString('utf8')];
 try{out.push(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{}
 for(const label of ['gbk','shift_jis','big5'])try{out.push(new TextDecoder(label).decode(bytes));}catch{}
 return out.length?out:[bytes.toString('latin1')];
}
/* which program a token names, looked up the way the script would find it (its own folder, never PATH: a bare `reg` or
   `timeout` is a system command, not the game) */
function program(token,cwd){
 if(!token)return '';const t=token.replace(/\//g,'\\');
 const tries=/\.[a-z0-9]{1,4}$/i.test(t)?[t]:[t+'.exe',t+'.bat',t+'.cmd'];
 for(const name of tries){const file=path.isAbsolute(name)?name:path.resolve(cwd,name);if(isFile(file))return file;}
 return '';
}
function readScript(file,{cwd,args=[],depth=0,env}={}){
 let bytes;try{bytes=fs.readFileSync(file);}catch{return null;}
 let best=null;
 for(const text of decodings(bytes)){const r=interpret(file,text,{cwd:cwd||path.dirname(file),args,depth,env:env||{...process.env}});if(r.found.length||!best)best=r;if(r.found.length)break;}
 return best;
}
function interpret(file,text,{cwd,args,depth,env}){
 const vars={},found=[];let dir=cwd,skipped=0;
 const value=name=>{const own=Object.keys(vars).find(k=>k.toLowerCase()===name.toLowerCase());return own!==undefined?vars[own]:envValue(env,name);};
 const expand=s=>s.replace(/%%|%~([fdpnx]+)(\d)|%(\d|\*)|%([^%\s]+)%/gi,(m,mods,n2,n,name)=>{
  if(m==='%%')return '%';
  if(mods!==undefined){const f=n2==='0'?file:args[Number(n2)-1]||'';if(!f)return '';const full=path.resolve(dir,f);
   let out='';const p=path.parse(full);if(/f/i.test(mods))return full;if(/d/i.test(mods))out+=p.root.slice(0,2);if(/p/i.test(mods))out+=p.dir.slice(2).replace(/[\\/]+$/,'')+path.sep;if(/n/i.test(mods))out+=p.name;if(/x/i.test(mods))out+=p.ext;return out;}
  if(n!==undefined)return n==='*'?args.join(' '):n==='0'?file:args[Number(n)-1]||'';
  if(name.toLowerCase()==='cd')return dir;const v=value(name);return v===undefined?'':v;});
 for(const raw of text.split(/\r?\n/)){
  let line=raw.trim();if(!line||/^(::|:)/.test(line)||/^@?rem(\s|$)/i.test(line))continue;
  for(let cmd of commands(line)){
   cmd=expand(cmd.replace(/^@+/,'').trim());if(!cmd)continue;
   const [head,rest]=splitFirst(cmd),verb=head.replace(/"/g,'').toLowerCase();
   if(/^(echo|echo\.|pause|title|color|mode|cls|setlocal|endlocal|goto|exit|chcp|ver|shift)$/.test(verb)||/^[a-z]:$/.test(verb))continue;
   if(verb==='set'){if(/^\/[ap]\b/i.test(rest)){skipped++;continue;}const m=/^"?([^=" ]+)=(.*?)"?\s*$/.exec(rest);if(m)vars[m[1]]=m[2];continue;}
   if(verb==='cd'||verb==='chdir'||verb==='pushd'){const target=rest.replace(/^\/d\s+/i,'').replace(/"/g,'').trim();if(target)dir=path.resolve(dir,target);continue;}
   if(verb==='popd'){dir=cwd;continue;}
   let line2=cmd,cwdFor=dir;
   if(verb==='start'){const w=words(rest);let i=0;if(splitFirst(rest)[0].startsWith('"'))i=1;
    for(;i<w.length&&/^\//.test(w[i]);i++){const o=w[i].toLowerCase();if(o==='/d'){cwdFor=path.resolve(dir,w[++i]||'');}else if(/^\/d./.test(o))cwdFor=path.resolve(dir,w[i].slice(2));else if(/^\/(affinity|node)$/.test(o))i++;}
    line2=w.slice(i).map(a=>/\s/.test(a)?'"'+a+'"':a).join(' ');}
   else if(verb==='call')line2=rest;
   const tokens=words(line2);if(!tokens.length)continue;
   const exe=program(tokens[0],cwdFor);
   if(!exe){skipped++;continue;}
   if(SCRIPT.test(exe)){if(depth<3){const inner=readScript(exe,{cwd:cwdFor,args:tokens.slice(1),depth:depth+1,env:{...env,...vars}});if(inner){Object.assign(vars,inner.vars);found.push(...inner.found);skipped+=inner.skipped;}}continue;}
   if(!/\.exe$/i.test(exe)){skipped++;continue;}
   if(LOCALE_TOOL.test(path.basename(exe))){const i=tokens.findIndex((t,k)=>k>0&&/\.exe$/i.test(t)&&program(t,cwdFor));
    if(i>0){found.push({exe:program(tokens[i],cwdFor),args:tokens.slice(i+1),cwd:cwdFor,via:path.basename(exe)});}else skipped++;continue;}
   if(NOT_GAME.test(path.basename(exe))||inside(exe,systemRoot())){skipped++;continue;}
   found.push({exe,args:tokens.slice(1),cwd:cwdFor});
  }
 }
 return {found,vars,skipped,dir};
}

/* What a chosen launch file starts:
   {script, file, fileArgs, fileCwd}  how MeguLit starts it (the script itself; a shortcut's target, arguments and folder)
   {exe, args, cwd, env}              the game program it reaches, with the arguments and variables the script gives it
                                      (exe '' when the script cannot be read that far: discover() finds it at the first start)
   null when the file is not a launch script or it is gone. */
function plan(script){
 script=String(script||'');if(!isScript(script)||!path.isAbsolute(script)||!isFile(script))return null;
 let file=script,fileArgs=[],fileCwd=path.dirname(script);
 if(LINK.test(script)){const link=readLink(script);if(!link?.target)return null;file=link.target;fileArgs=words(link.args);fileCwd=link.cwd||path.dirname(link.target);
  if(/\.exe$/i.test(file)){
   if(LOCALE_TOOL.test(path.basename(file))){const i=fileArgs.findIndex(t=>/\.exe$/i.test(t)&&program(t,fileCwd));
    if(i>=0)return {script,file,fileArgs,fileCwd,exe:program(fileArgs[i],fileCwd),args:fileArgs.slice(i+1),cwd:fileCwd,env:{},via:path.basename(file)};}
   return {script,file,fileArgs,fileCwd,exe:file,args:fileArgs,cwd:fileCwd,env:{}};}
  if(!SCRIPT.test(file))return null;}
 const read=readScript(file,{cwd:fileCwd,args:fileArgs});
 const game=read?.found.at(-1);
 return {script,file,fileArgs,fileCwd,exe:game?.exe||'',args:game?.args||[],cwd:game?.cwd||fileCwd,env:read?.vars||{},...(game?.via?{via:game.via}:{}),skipped:read?.skipped||0};
}
const gameExecutable=script=>plan(script)?.exe||'';

/* ---- the process tree ---- */
/* every process with its parent, start time and program; Win32_Process keeps the parent id after the parent has ended,
   so a game a script started with `start` is still found once cmd.exe is gone */
function snapshot(){return new Promise(resolve=>{
 const ps="[Console]::OutputEncoding=[Text.Encoding]::UTF8;Get-CimInstance Win32_Process|ForEach-Object{\"$($_.ProcessId)`t$($_.ParentProcessId)`t$(if($_.CreationDate){$_.CreationDate.ToUniversalTime().ToString('o')})`t$($_.ExecutablePath)\"}";
 execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{windowsHide:true,encoding:'utf8',timeout:15000,maxBuffer:8<<20},(error,out)=>{
  if(error)return resolve(null);
  resolve(String(out).split(/\r?\n/).map(l=>{const [pid,ppid,at,exe]=l.split('\t');return {pid:Number(pid),ppid:Number(ppid),started:Date.parse(at||'')||0,exe:exe||''};}).filter(p=>p.pid>0));});});}
/* the game among the processes started under rootPid: not a system program, not a locale switcher (its child is the game) */
function gameUnder(list,rootPid,since=0){
 const byParent=new Map();for(const p of list){if(since&&p.started&&p.started<since-2000)continue;if(!byParent.has(p.ppid))byParent.set(p.ppid,[]);byParent.get(p.ppid).push(p);}
 const queue=[rootPid],seen=new Set();
 while(queue.length){const pid=queue.shift();if(seen.has(pid))continue;seen.add(pid);
  for(const p of (byParent.get(pid)||[]).sort((a,b)=>a.started-b.started)){
   const name=path.basename(p.exe||'');
   if(p.exe&&/\.exe$/i.test(name)&&!NOT_GAME.test(name)&&!LOCALE_TOOL.test(name)&&!inside(p.exe,systemRoot()))return p;
   queue.push(p.pid);}}
 return null;
}
/* Start a script that could not be read and wait for the program it starts (the game). Returns {exe,pid,child}. */
async function discover(planned,{start,known,lookup,list=snapshot,timeout=90000,interval=500,trace=()=>{},sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 const since=Date.now();
 const child=await start(planned.file,planned.fileArgs,planned.fileCwd);
 trace('launch-script-started',{script:path.basename(planned.script),pid:child.pid});
 // A previously discovered program can be recognized by its full path. If the script now starts something
 // else, follow this same child through the process tree without running the script again.
 if(known&&lookup){
  const match=await lookup();
  if(match){trace('launch-script-known',{exe:path.basename(known),pid:match.pid});return {exe:known,pid:match.pid,child};}
 }
 while(Date.now()-since<timeout){
  const procs=await list();const game=procs&&gameUnder(procs,child.pid,since);
  if(game){trace('launch-script-game',{exe:path.basename(game.exe),pid:game.pid});return {exe:game.exe,pid:game.pid,child};}
  if(child.exit&&procs&&!procs.some(p=>p.ppid===child.pid))throw Object.assign(Error('GAME_LAUNCH_FAILED'),{detail:'LAUNCH_SCRIPT_NO_GAME'});
  await sleep(interval);
 }
 throw Object.assign(Error('GAME_LAUNCH_FAILED'),{detail:'LAUNCH_SCRIPT_NO_GAME'});
}

/* how a .bat / .cmd is run: cmd.exe with the whole line quoted once (/s), no AutoRun (/d). With the process detached
   (services/game-readiness.cjs) cmd has no console, so no black window opens. */
function cmdLine(file,args=[]){
 const q=a=>{a=String(a);return !a||/[\s"&|<>^()@,;=]/.test(a)?'"'+a.replace(/"/g,'""')+'"':a;};
 return {file:path.join(systemRoot(),'System32','cmd.exe'),args:['/d','/s','/c','"'+[q(file),...args.map(q)].join(' ')+'"']};
}
module.exports={isScript,isBatch:file=>SCRIPT.test(String(file||'')),plan,gameExecutable,discover,gameUnder,snapshot,cmdLine,readLink,_internal:{words,interpret,program}};
