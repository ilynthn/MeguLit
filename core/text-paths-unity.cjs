// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Text architecture ③, Unity path (docs/text-architecture.md). Unity games draw text from their own font atlases
   (TextMeshPro, uGUI), so Windows never sees a glyph. MeguLit loads a small BepInEx 5 plugin (native/unitytext,
   MeguLitUnityText.dll) that draws the dialogue component at alpha 0 and reports each character's box.
   The game folder is never touched: the game is started from a shadow folder that mirrors it (every folder a
   directory junction, every file a hard link, or a copy when the volume differs) and adds only UnityDoorstop
   (winhttp.dll + doorstop_config.ini) and BepInEx with the plugin, from the on-demand runtime pack "unity-text".
   Unity resolves <exe>_Data next to the program it was started as, so the shadow program loads the real data
   through the junction. BepInEx writes its config, cache and log inside the shadow folder only.
   IL2CPP games (GameAssembly.dll) get BepInEx 6 (IL2CPP build) and MeguLitUnityText.IL2CPP.dll from il2cpp-x64 / il2cpp-x86.
   A game that already ships its own BepInEx / doorstop is left alone (no mixing with someone else's mods). */
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {formatChars,parseChars,SAFE_AFTER}=require('./text-paths.cjs');

const OURS=new Set(['winhttp.dll','doorstop_config.ini','.doorstop_version','bepinex','dotnet','megulit','megulit-shadow.json','steam_appid.txt']);
function unityGame(exe){const dir=path.dirname(String(exe||'')),stem=path.basename(String(exe||''),path.extname(String(exe||'')));const data=path.join(dir,stem+'_Data');
 if(!fs.existsSync(data))return null;if(fs.existsSync(path.join(dir,'GameAssembly.dll')))return 'il2cpp';
 if(fs.existsSync(path.join(data,'Managed','Assembly-CSharp.dll'))||fs.existsSync(path.join(data,'Managed','UnityEngine.dll')))return 'mono';return null;}
function legacyDialogue(exe){
 const data=path.join(path.dirname(exe),path.basename(exe,path.extname(exe))+'_Data');
 const file=path.join(data,'Managed','Assembly-CSharp.dll');
 try{
  const size=fs.statSync(file).size;
  if(size>16*1024*1024)return false;
  const image=fs.readFileSync(file);
  return ['Assets.Scripts.Core.TextWindow','TextController','TextArea','BurikoTextModes','TextMeshPro'].every(name=>image.includes(name+'\0'));
 }catch{return false;}
}
function monoLoaderCompatible(exe){
 // BepInEx 5.4.23.6 can crash in ThreadingHelper.Initialize on Unity 5.2 before any plugin runs.
 const data=path.join(path.dirname(exe),path.basename(exe,path.extname(exe))+'_Data');
 const header=require('../services/original-engines/kit.cjs').head(path.join(data,'mainData'),96);
 const engine=require('../services/original-engines/unity-serialized.cjs').parseHeader(header)?.unity;
 return !/^5\.2\.\d+[abfp]\d+$/.test(engine||'');
}
function modded(exe){const dir=path.dirname(exe);return ['winhttp.dll','doorstop_config.ini','BepInEx','version.dll'].some(n=>fs.existsSync(path.join(dir,n)));}
/* PE machine: 0x14c x86, 0x8664 x64 */
function bits(exe){try{const fd=fs.openSync(exe,'r');try{const b=Buffer.alloc(4096);fs.readSync(fd,b,0,4096,0);const pe=b.readUInt32LE(0x3c);const m=b.readUInt16LE(pe+4);return m===0x8664?64:m===0x14c?32:0;}finally{fs.closeSync(fd);}}catch{return 0;}}

function linkFile(from,to,linkOnly=false){try{fs.linkSync(from,to);return "link";}catch(e){if(linkOnly)throw e;fs.copyFileSync(from,to);const s=fs.statSync(from);fs.utimesSync(to,s.atime,s.mtime);return "copy";}}
function linkDir(from,to){fs.symlinkSync(from,to,'junction');}
/* Mirror the game folder into shadow: every folder a junction, every file a hard link (a copy when the volume differs,
   unless linkOnly: then a failed link throws). Entries gone from the game are removed from the shadow (never anything
   inside a junction); names in OURS are left alone, and so is an entry written(name, stat) says the game made itself. */
function mirror(dir,shadow,{linkOnly=false,copyFiles=false,reserveBytes=0,ours=OURS,written=()=>false}={}){
 fs.mkdirSync(shadow,{recursive:true});
 /* entries that no longer exist in the game are removed from the shadow */
 const want=new Set(fs.readdirSync(dir).map(n=>n.toLowerCase()));
 /* never a recursive delete here: a junction removed that way would take the game's own files with it. A stale
    junction is removed as a link only (rmdir of the reparse point); a stale file is unlinked. */
 const stats={links:0,copies:0,junctions:0};
 if(copyFiles){let needed=reserveBytes;for(const n of fs.readdirSync(dir)){if(ours.has(n.toLowerCase()))continue;const from=path.join(dir,n),to=path.join(shadow,n),st=fs.statSync(from),t=fs.existsSync(to)?fs.lstatSync(to):null;if(t?.isFile()&&t.nlink>1)throw Error('UNITY_SHARED_SHADOW_FILE');if(st.isFile())needed+=st.size;}const space=fs.statfsSync(shadow);if(Number(space.bavail)*Number(space.bsize)-needed<10*1024**3)throw Error('UNITY_SHADOW_DISK_BUDGET');}
 const lst=p=>{try{return fs.lstatSync(p);}catch{return null;}};
 const drop=(p,t)=>{if(t.isSymbolicLink())fs.rmdirSync(p);else if(t.isFile())fs.unlinkSync(p);};
 for(const n of fs.readdirSync(shadow)){if(ours.has(n.toLowerCase())||want.has(n.toLowerCase()))continue;const p=path.join(shadow,n),t=lst(p);if(t&&!written(n,t))drop(p,t);}
 for(const n of fs.readdirSync(dir)){if(ours.has(n.toLowerCase()))continue;const from=path.join(dir,n),to=path.join(shadow,n),st=fs.statSync(from),t=lst(to);
  if(t){if(st.isDirectory()&&t.isSymbolicLink())continue;if(st.isFile()&&t.isFile()&&t.size===st.size&&Math.floor(t.mtimeMs/1000)===Math.floor(st.mtimeMs/1000))continue;if(t.isSymbolicLink()||t.isFile())drop(to,t);else continue;}
  if(st.isDirectory()){linkDir(from,to);stats.junctions++;}else if(st.isFile()){if(copyFiles){fs.copyFileSync(from,to);fs.utimesSync(to,st.atime,st.mtime);stats.copies++;}else linkFile(from,to,linkOnly)==='link'?stats.links++:stats.copies++;}}
 return stats;
}
/* (Re)build the shadow folder for one game. pack: the unpacked "unity-text" pack folder holding x86\ and x64\
   (each: winhttp.dll, doorstop_config.ini, BepInEx\core\...) and MeguLitUnityText.dll. Returns the shadow program.
   plugin(name): this launch's adapt component copy of a plugin file (services/adapt-components.cjs nativeFile), or nothing. */
function shadowKey(exe,kind,legacy=false){
 const pathKey=kind==='il2cpp'||kind==='form'||legacy?'-'+require('node:crypto').createHash('sha256').update(process.platform==='win32'?fs.realpathSync.native(exe).toLowerCase():fs.realpathSync.native(exe)).digest('hex').slice(0,20):'';
 return path.basename(exe).replace(/[^A-Za-z0-9._-]/g,'_')+'-'+fs.statSync(exe).size+pathKey;
}
/* #2601: where the shadows live. An elevated MeguLit in a locked installation keeps them in cache/, never under data/, which the desktop
   user can write and rename (services/elevation.cjs); every other one keeps data/ as before. Lookups of a running copy try both */
const shadowRoot=(root,locked=false)=>path.join(root,locked?'cache':'data','unity-shadow');
const shadowRoots=root=>[shadowRoot(root,false),shadowRoot(root,true)];
const EXECUTABLE=/\.(?:exe|dll|com|scr|cpl|ocx|sys|bat|cmd|ps1|vbs|vbe|js|jse|wsf|hta|msi|lnk|so|winmd|(?:exe|dll)\.config)$/i;
const plainFile=(p,t)=>t.isFile()&&t.nlink===1&&!EXECUTABLE.test(p);
/* What a game wrote beside its program (a save folder, a log, its settings) lives only in the shadow. The marker lists what MeguLit mirrored
   there, so anything else is the game's own and stays; a shadow from before the list keeps every file but programs. */
function mirrorGame(dir,shadow,options){
 let names=null;try{const m=JSON.parse(fs.readFileSync(path.join(shadow,'megulit-shadow.json'),'utf8'));if(Array.isArray(m.names))names=new Set(m.names);}catch{}
 const stats=mirror(dir,shadow,{...options,written:(n,t)=>!t.isSymbolicLink()&&(names?!names.has(n.toLowerCase()):plainFile(n,t))});
 return {stats,names:fs.readdirSync(dir).map(n=>n.toLowerCase()).filter(n=>!OURS.has(n))};
}
/* #2601: a shadow's first start in its locked place takes along what the game wrote in the old one (BepInEx/config too). The old place is
   writable by any program, so nothing that could run is taken, no link is followed, and BepInEx.cfg, which says what is loaded, is made
   anew. Copied aside and renamed when whole; the old folder is only read and stays as it is, whether this works or not. */
function carryOver(old,shadow,dir){
 const lst=p=>{try{return fs.lstatSync(p);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
 if(lst(shadow)||!lst(old)?.isDirectory())return;
 const tmp=shadow+'.moving',base=fs.realpathSync.native(old),game=new Set(fs.readdirSync(dir).map(n=>n.toLowerCase()));let files=0;
 const file=(from,to)=>{
  const fd=fs.openSync(from,'r');
  try{
   /* the file that was opened is the one at this place, not one a link put there in between leads to */
   const real=fs.realpathSync.native(from),a=fs.fstatSync(fd,{bigint:true}),b=fs.lstatSync(from,{bigint:true});
   if(path.relative(path.join(base,path.relative(old,from)),real)!==''||a.ino!==b.ino||a.dev!==b.dev||!b.isFile())throw Error('changed while it was copied');
   fs.mkdirSync(path.dirname(to),{recursive:true});const out=fs.openSync(to,'wx'),part=Buffer.alloc(1<<20);
   try{for(let n;(n=fs.readSync(fd,part,0,part.length,null))>0;)for(let done=0;done<n;)done+=fs.writeSync(out,part,done,n-done);}finally{fs.closeSync(out);}
   fs.utimesSync(to,Number(a.atimeMs)/1000,Number(a.mtimeMs)/1000);files++;
  }finally{fs.closeSync(fd);}
 };
 const walk=(from,to,skip=()=>false)=>{for(const n of fs.readdirSync(from)){if(skip(n.toLowerCase()))continue;const p=path.join(from,n),t=fs.lstatSync(p);
  if(t.isDirectory()){walk(p,path.join(to,n));}else if(plainFile(p,t))file(p,path.join(to,n));}};
 try{
  fs.rmSync(tmp,{recursive:true,force:true});
  walk(old,tmp,n=>OURS.has(n)||game.has(n));
  const config=path.join(old,'BepInEx','config');
  if(lst(path.join(old,'BepInEx'))?.isDirectory()&&lst(config)?.isDirectory())walk(config,path.join(tmp,'BepInEx','config'),n=>n==='bepinex.cfg');
  if(files)fs.renameSync(tmp,shadow);
 }catch(e){fs.rmSync(tmp,{recursive:true,force:true});throw Error('UNITY_SHADOW_MOVE_FAILED',{cause:e});}
}
function existingLegacyShadow(exe,shadowRoot){
 if(unityGame(exe)!=='mono'||!legacyDialogue(exe))return null;
 try{const file=path.join(shadowRoot,shadowKey(exe,'mono',true),path.basename(exe));return fs.existsSync(file)?file:null;}catch{return null;}
}
/* hook: no Doorstop / BepInEx (they crash Unity 5.2 before any plugin runs). The plugin and its port go to <shadow>\MeguLit and
   the hook DLL, already in the game for the 07th TextController, starts UnityTextBootstrap.Init from Unity's main thread. */
/* not fs.cpSync: Node 22 on Windows puts the copy in a folder with a garbled name when the path has Chinese or Japanese in it */
function copyTree(from,to){fs.mkdirSync(to,{recursive:true});for(const n of fs.readdirSync(from)){const a=path.join(from,n),b=path.join(to,n);if(fs.statSync(a).isDirectory())copyTree(a,b);else fs.copyFileSync(a,b);}}
function pluginFile(pack,plugin,name){return plugin?.(name)||path.join(pack,name);}
function makeHookShadow({exe,shadowRoot,pack,plugin,port,steamAppId,moveFrom}){
 const dir=path.dirname(exe);if(!fs.existsSync(pluginFile(pack,plugin,'MeguLitUnityText.dll')))throw Error('UNITY_PACK_MISSING plugin');if(modded(exe))throw Error('UNITY_ALREADY_MODDED');
 const shadow=path.join(shadowRoot,shadowKey(exe,'mono',true));if(moveFrom)carryOver(path.join(moveFrom,path.basename(shadow)),shadow,dir);
 const {stats,names}=mirrorGame(dir,shadow);
 /* a shadow made before for BepInEx would still start Doorstop through its winhttp.dll */
 for(const f of ['winhttp.dll','doorstop_config.ini','.doorstop_version'])fs.rmSync(path.join(shadow,f),{force:true});
 const textDir=path.join(shadow,'MeguLit');fs.mkdirSync(textDir,{recursive:true});
 fs.copyFileSync(pluginFile(pack,plugin,'MeguLitUnityText.dll'),path.join(textDir,'MeguLitUnityText.dll'));
 fs.writeFileSync(path.join(textDir,'MeguLitUnityText.port'),String(port));
 if(/^\d+$/.test(String(steamAppId||'')))fs.writeFileSync(path.join(shadow,'steam_appid.txt'),String(steamAppId));
 fs.writeFileSync(path.join(shadow,'megulit-shadow.json'),JSON.stringify({game:dir,exe:path.basename(exe),flavour:'hook',at:Date.now(),...stats,names}));
 return {exe:path.join(shadow,path.basename(exe)),shadow,flavour:'hook',textDir,...stats};
}
function makeShadow({exe,shadowRoot,pack,plugin,port,form=false,sourceScope=null,steamAppId=null,legacy=false,loader='doorstop',moveFrom=null}){
 const dir=path.dirname(exe),b=bits(exe),kind=unityGame(exe),arch=b===64?'x64':b===32?'x86':null;if(!arch)throw Error('UNITY_BITS');
 if(!kind)throw Error('UNITY_NOT_UNITY');
 if(loader==='hook'){if(kind!=='mono'||!legacy)throw Error('UNITY_HOOK_LOADER_LEGACY_ONLY');return makeHookShadow({exe,shadowRoot,pack,plugin,port,steamAppId,moveFrom});}
 /* IL2CPP: BepInEx 6 (IL2CPP build, own .NET runtime, interop assemblies generated on the first start inside the shadow) */
 const flavour=kind==='il2cpp'?'il2cpp-'+arch:arch,pluginName=kind==='il2cpp'?'MeguLitUnityText.IL2CPP.dll':'MeguLitUnityText.dll',pluginSource=pluginFile(pack,plugin,pluginName);
 if(!fs.existsSync(path.join(pack,flavour))||!fs.existsSync(pluginSource))throw Error('UNITY_PACK_MISSING '+flavour);if(modded(exe))throw Error('UNITY_ALREADY_MODDED');
 if(kind==='il2cpp'&&!/^[a-f0-9]{32}$/.test(sourceScope||''))throw Error('UNITY_IL2CPP_SESSION_REQUIRED');
 const shadow=path.join(shadowRoot,shadowKey(exe,form?'form':kind,legacy));
 let reserveBytes=0;if(kind==='il2cpp'){let count=0;const size=p=>{const st=fs.lstatSync(p);if(st.isSymbolicLink()||++count>5000)throw Error('UNITY_PACK_PATH');if(st.isDirectory())for(const n of fs.readdirSync(p))size(path.join(p,n));else reserveBytes+=st.size;if(reserveBytes>256*1024**2)throw Error('UNITY_PACK_BUDGET');};size(path.join(pack,flavour));reserveBytes+=fs.statSync(pluginSource).size+256*1024**2;}
 if(moveFrom)carryOver(path.join(moveFrom,path.basename(shadow)),shadow,dir);
 const {stats,names}=mirrorGame(dir,shadow,{copyFiles:kind==='il2cpp',reserveBytes});
 /* ours: doorstop + BepInEx (real files in the shadow) */
 const src=path.join(pack,flavour);
 for(const f of ['winhttp.dll','doorstop_config.ini'])fs.copyFileSync(path.join(src,f),path.join(shadow,f));
 copyTree(path.join(src,'BepInEx'),path.join(shadow,'BepInEx'));if(fs.existsSync(path.join(src,'dotnet')))copyTree(path.join(src,'dotnet'),path.join(shadow,'dotnet'));
 const plugins=path.join(shadow,'BepInEx','plugins','MeguLit');fs.mkdirSync(plugins,{recursive:true});
 fs.copyFileSync(pluginSource,path.join(plugins,pluginName));
 fs.writeFileSync(path.join(plugins,'MeguLitUnityText.port'),String(port));
 if(kind==='il2cpp')fs.writeFileSync(path.join(plugins,'MeguLitUnityText.auth'),sourceScope);
 /* quiet BepInEx: no console window, no log file growth beyond the default */
 const cfgDir=path.join(shadow,'BepInEx','config');fs.mkdirSync(cfgDir,{recursive:true});const cfg=path.join(cfgDir,'BepInEx.cfg');
 if(!fs.existsSync(cfg))fs.writeFileSync(cfg,'[Logging.Console]\nEnabled = false\n\n[Logging.Disk]\nEnabled = true\n'+(kind==='il2cpp'?'\n[IL2CPP]\nUpdateInteropAssemblies = true\nPreloadIL2CPPInteropAssemblies = true\n':''));
 /* a Steam game started from the shadow must not be restarted by Steam from its real folder (SteamAPI_RestartAppIfNecessary):
    steam_appid.txt in the shadow (and SteamAppId in the start environment, services/bridge.cjs) keep it here */
 if(/^\d+$/.test(String(steamAppId||'')))fs.writeFileSync(path.join(shadow,'steam_appid.txt'),String(steamAppId));
 fs.writeFileSync(path.join(shadow,'megulit-shadow.json'),JSON.stringify({game:dir,exe:path.basename(exe),flavour,at:Date.now(),...stats,names}));
 return {exe:path.join(shadow,path.basename(exe)),shadow,flavour,...stats};
}

/* The plugin's control socket: MeguLit listens on loopback, the plugin connects (Unity's Mono has no reliable named
   pipes on Windows). Lines in: ToMe_CHARS / ToMe_UNITY status. Lines out: HIDE 0|1, WANT <text>,
   WHEEL 0|1|2 (native/unitytext/WheelHold.cs),
   and for engine-draw (docs/engine-draw-protocol.md): DRAW roles= embed= zh=, EMB <sentence> TAB <ruby> TAB <Chinese>; in: ToMe_UNITY ask <sentence>. */
class UnityTextPath{
 constructor({onChars=()=>{},onStatus=()=>{},onSource=()=>{},onClear=()=>{},onForm=()=>{},form=null,sourceOnly=false,canary=null}={}){Object.assign(this,{onChars,onStatus,onSource,onClear,onForm,form,sourceOnly,canary});this.sock=null;this.on=false;this.wanted='';this.armed=false;this.drawCfg=null;this.kemco=new(require('./unity-kemco-source.cjs').UnityKemcoSource)({onSource:m=>this.onSource(m)});if(sourceOnly)this.il2cpp=new(require('./unity-il2cpp-source.cjs').UnityIl2CppSource)({onSource:m=>this.onSource(m),onClear:m=>this.onClear(m),canUse:o=>this.canSource?.(o)===true});}
 listen(){return new Promise((resolve,reject)=>{this.server=net.createServer(s=>this.accept(s));this.server.on('error',reject);this.server.listen(0,'127.0.0.1',()=>resolve(this.server.address().port));});}
 negotiateKemco(){try{this.kemco?.configure(!this.stopped&&this.drawCfg?.kemcoSprites===true,{force:true});}catch{try{this.onStatus('kemco source negotiation unavailable');}catch{}}this.kemcoPresence();}
 /* KEMCO's component came or went (core/hook-native.cjs kemcoOwnsText) */
 kemcoPresence(){const on=this.kemco?.present===true;if(on===!!this.kemcoSeen)return;this.kemcoSeen=on;try{this.onComponent?.(on);}catch{}}
 accept(s){if(this.stopped||this.sourceOnly&&this.sock){s.destroy();return;}if(this.sock)this.sock.destroy();this.sock=s;this.negotiateKemco();s.setEncoding('utf8');s.setNoDelay(true);let buf='';
  s.on('data',d=>{if(this.sock!==s)return;buf+=d;let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).replace(/\r$/,'');buf=buf.slice(i+1);this.line(line);}if(buf.length>200000)buf='';});
  s.on('close',()=>{if(this.sock===s){this.clearBacklog();this.updateForm('off');this.sock=null;clearInterval(this.sourceTimer);clearTimeout(this.legacyAlive);this.legacyAlive=null;this.il2cpp?.disconnect();this.negotiateKemco();}});s.on('error',()=>{});if(this.il2cpp){this.sourceTimer=setInterval(()=>this.push(),250);this.sourceTimer.unref?.();}this.push(true);}
 updateForm(packet){
  if(!this.form)return;
  const visible=packet!=='off',items=visible?require('./utage-form.cjs').formItems(this.form,packet):[];
  const old=this.formItems||new Map(),next=new Map(items.map(item=>[item.id,item]));
  if(visible!==!!this.formActive){this.formActive=visible;this.onFormState?.(visible);}
  for(const id of old.keys())if(!next.has(id))this.onForm({type:'artText',id,visible:false});
  for(const item of items)if(JSON.stringify(item)!==JSON.stringify(old.get(item.id)))this.onForm(item);
  this.formItems=next;
 }
 line(l){if(this.stopped)return;if(l.startsWith('ToMe_'))this.pluginResponded=true;
  if(this.form&&l.startsWith('ToMe_UNITY form\t')){this.updateForm(l.slice('ToMe_UNITY form\t'.length));return;}
  if(this.il2cpp){this.il2cpp.accept(l);this.push();return;}if(this.kemco?.accept(l)){this.kemcoPresence();return;}if(l.startsWith('ToMe_UNITY status ')){
   if(this.legacyDialogue&&this.canary&&l==='ToMe_UNITY status legacy TextArea hide=1'&&!this.legacyAlive){
    if(!this.armed){this.canary.arm('unity');this.armed=true;}
    this.legacyAlive=setTimeout(()=>{this.legacyAlive=null;this.canary.alive('unity');},SAFE_AFTER+50);this.legacyAlive.unref?.();
   }
   this.onStatus(l.slice(18));return;}
  if(l.startsWith('ToMe_UNITY tmpBox ')){
   const value=l.slice('ToMe_UNITY tmpBox '.length), base={type:'hookTextPos',engine:'unity_tmp_adv_v1',at:Date.now()};
   if(value==='clear'){this.onPosition?.({...base,clear:true});return;}
   const data=value.split(' ').map(Number);
   const [line,sw,sh,x0,y0,x1,y1,size]=data;
   if(data.length===8&&data.every(Number.isFinite)&&sw>0&&sh>0&&x1>x0&&y1>y0&&size>0)
    this.onPosition?.({...base,line,sw,sh,x0,y0,x1,y1,size});
   return;
  }
  const r=parseChars(l);if(!r||r.engine!=='unity')return;
  if(r.role==='log')this.backlogScreen=r.hidden?r:null;
  if(r.hidden&&this.canary){if(!this.armed){this.canary.arm('unity');this.armed=true;}else this.canary.alive('unity');}
  this.onChars(l);}
 clearBacklog(){
  const r=this.backlogScreen;if(!r)return;this.backlogScreen=null;
  this.onChars(require('./text-paths.cjs').formatChars({...r,hidden:false,id:'Ulog:',box:[0,0,0,0],rects:[],text:''}));
 }
 push(reset=false){if(this.stopped||!this.sock)return;if(this.form&&reset)this.sock.write('FORM '+[this.form.root,...this.form.nodes].join('\t')+'\n');
  if(this.il2cpp){
   const cmd=this.il2cpp.refresh();
   if(reset||cmd!==this.sourceCommand){this.sourceCommand=cmd;this.sock.write(cmd);}
   const wheel=this.il2cpp.enabled?(this.wheel||0):null;
   if(wheel!==null&&(reset||wheel!==this.sentWheel))this.sock.write('WHEEL '+this.il2cpp.scope+' '+wheel+'\n');
   this.sentWheel=wheel;
   return;
  }
  const controls=this.drawCfg&&(!this.drawCfg.kemcoSprites||reset)?this.drawLine()+(this.kemco?.command()||''):'';this.sock.write('WANT '+this.wanted.replace(/\r?\n/g,'\x1f')+'\nHIDE '+(this.on?1:0)+'\n'+(reset?'WHEEL '+(this.wheel||0)+'\n':'')+controls);}
 drawLine(){const c=this.drawCfg;return 'DRAW roles='+(c.roles?1:0)+' embed=0 zh=1'+(c.unityBacklog?' unityBacklog=1':'')+(c.kemcoSprites?' kemcoSprites=1':'')+(c.components?' components='+c.components.join(','):'')+'\n';}
 /* engine-draw: the switches (the plugin never draws MeguLit's text: embed=0 on the wire) */
 drawConfig(cfg){if(this.stopped)return;if(this.il2cpp){this.push();return;}const c={roles:cfg?.roles===true,...(cfg?.unityBacklog===true?{unityBacklog:true}:{}),kemcoSprites:cfg?.kemcoSprites===true,...(cfg?.unityComponents?.length?{components:cfg.unityComponents.slice()}:{})};if(JSON.stringify(c)===JSON.stringify(this.drawCfg))return;this.drawCfg=c;if(this.kemco)UnityTextPath.prototype.negotiateKemco.call(this);if(this.sock){this.sock.write(this.drawLine());const command=this.kemco?.command();if(command)this.sock.write(command);}}
 blockSource(message,owner){return this.kemco.block(message,owner);}
 blockIl2CppSource(message,owner){return this.il2cpp?this.il2cpp.block(message,owner):true;}
 stopIl2CppSource(){return this.il2cpp?this.stop():null;}
 hide(on){if(this.stopped)return;this.on=!!on;if(this.on&&this.canary&&!this.canary.allowed('unity')){this.on=false;this.onStatus('unity invisible drawing off for this game (crash canary)');}this.push();}
 want(text){if(this.stopped)return;this.wanted=String(text||'');this.push();}
 /* 0: the game reads the wheel; 1: every wheel is MeguLit's (the pointer is on a reader panel); 2: only an upward wheel is.
    Unity reads the wheel from Raw Input, which MeguLit's mouse hook cannot keep from the game, so the plugin drops it in the game. */
 wheelHold(mode){
  mode=mode===1||mode===2?mode:0;
  if(this.stopped||mode===(this.wheel||0))return;
  this.wheel=mode;
  if(this.il2cpp)this.push();
  else if(this.sock)this.sock.write('WHEEL '+mode+'\n');
 }
 formStarted(child){
  if(!this.form||!this.canary)return;
  this.canary.arm('unity');this.armed=true;
  this.formStartupTimer=setTimeout(()=>{
   if(child.exit)this.exited(child.exit.code??-1);
   else if(this.sock)this.canary.alive('unity');
  },require('./text-paths.cjs').SAFE_AFTER);
  this.formStartupTimer.unref?.();
 }
 exited(code){if(code!==0&&!this.stopped&&!this.pluginResponded)this.onStartupFailure?.();if(this.canary&&this.armed)this.canary.exited('unity',code);}
 stop(){
  if(this.stopping)return this.stopping;let resolve,reject;this.stopping=new Promise((ok,no)=>{resolve=ok;reject=no;});const pending=this.stopping;pending.catch(()=>{if(this.stopping===pending)this.stopping=null;});
  clearTimeout(this.formStartupTimer);this.clearBacklog();this.updateForm('off');this.stopped=true;this.il2cpp?.stop();clearInterval(this.sourceTimer);clearTimeout(this.legacyAlive);this.sourceCleanup?.();this.kemco.configure(false);this.on=false;this.drawCfg={roles:false};
  const s=this.sock,server=this.server;let done=false;const finish=error=>{if(done)return;done=true;clearTimeout(timer);if(error)reject(error);else resolve();};
  const timer=setTimeout(()=>{s?.destroy();finish(Error('READER_STOP_INCOMPLETE'));},2000);
  const close=()=>{if(!server?.listening){finish();return;}server.close(error=>finish(error));};
  if(s&&!s.destroyed){s.once('close',close);s.end(this.il2cpp?this.il2cpp.command():'HIDE 0\nDRAW roles=0 embed=0 zh=0\nWHEEL 0\n');}else close();return this.stopping;
 }
}

module.exports={unityGame,legacyDialogue,monoLoaderCompatible,existingLegacyShadow,shadowRoot,shadowRoots,modded,bits,mirror,shadowKey,makeShadow,UnityTextPath,formatChars};
