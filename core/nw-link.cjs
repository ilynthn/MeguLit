// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Text architecture ③, web path without a debugging port (docs/text-architecture.md).
   2026-12-24 (two RPG Maker MV games, one of them in the cloud run): the NW.js 0.29 that RPG Maker MV puts next to every game takes
   --remote-debugging-port and opens nothing; its nw.dll has no DevTools server. No line was read and nothing could be drawn in place.
   Such a game starts from a shadow folder: directories are junctions, files hard links, package.json is MeguLit's copy with NW.js's own
   inject_js_start field. NW.js runs that script in every document before the page's first script, the script connects to a loopback
   port with this launch's token, and answers the few DevTools methods core/text-paths-web.cjs uses, so the page scripts and everything
   after them are the same as with the port. The game folder gets no file; the name in package.json, and with it the profile folder and
   the page's origin (localStorage), stays the game's own. */
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto');
const SCRIPT='megulit-link.js',MARKER='megulit-shadow.json',OWN=['package.json',SCRIPT,MARKER];

/* The DevTools server prints this line when it listens; a runtime built without the server lacks the text. */
function hasDebugServer(dll){
 const want=Buffer.from('DevTools listening on');let fd;
 try{fd=fs.openSync(dll,'r');const chunk=Buffer.alloc(8<<20);let keep=0,at=0;
  for(;;){const n=fs.readSync(fd,chunk,keep,chunk.length-keep,at);if(!n)return false;at+=n;const end=keep+n;
   if(chunk.subarray(0,end).includes(want))return true;keep=Math.min(want.length-1,end);chunk.copyWithin(0,end-keep,end);}
 }catch{return true;}finally{if(fd!==undefined)fs.closeSync(fd);}
}
/* The game's package.json when this start can carry the script, else null. */
function linkable(exe){
 const dir=path.dirname(exe),dll=path.join(dir,'nw.dll');
 if(!fs.existsSync(dll)||hasDebugServer(dll))return null;
 let pkg;try{pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8').replace(/^\uFEFF/,''));}catch{return null;}
 if(!pkg||typeof pkg.main!=='string'||/^[a-z]+:/i.test(pkg.main)||pkg.inject_js_start||pkg.nodejs===false)return null;
 /* RPG Maker MV saves into save\ beside its page. Beside the program that folder has to exist already: a new one would be made in the
    shadow folder and the player's saves would not be in the game's own. */
 if(!path.dirname(path.normalize(pkg.main)).replace(/^\.$/,'')&&!fs.existsSync(path.join(dir,'save')))return null;
 return pkg;
}
function shadowDir(exe,shadowRoot=null){
 const real=fs.realpathSync.native(exe),key=crypto.createHash('sha256').update(real.toLowerCase()).digest('hex').slice(0,16);
 return path.join(shadowRoot||path.join(path.parse(real).root,'MeguLit-Shadow'),path.basename(exe).replace(/[^A-Za-z0-9._-]/g,'_')+'-nw-'+key);
}
/* 2026-12-31 (user, 1.4.48: 「iso 文件不能识别了吗，更新后打开游戏就不能内嵌字幕了」): a mounted disc image takes no folder and no hard link, an
   exFAT drive no link. The game then started without the script while its profile waits for the page's lines, so nothing was read. The
   shadow of such a game is in MeguLit's own folder: the files beside the program are copied, its folders stay junctions. An elevated
   MeguLit in a locked installation uses cache/, which only administrators can change (as text-paths-unity.cjs shadowRoot). */
const ownRoot=(root,locked=false)=>path.join(root,locked?'cache':'data','nw-shadow');
/* the program of every shadow this game has: where it runs when it is already open */
function existingShadows(exe,root){return [null,ownRoot(root,false),ownRoot(root,true)].flatMap(base=>{try{const file=path.join(shadowDir(exe,base),path.basename(exe));return fs.existsSync(file)?[file]:[];}catch{return [];}});}
/* copy: the files may be copied where they cannot be linked (the shadow is on another drive) */
function makeShadow(options){
 const shadow=shadowDir(options.exe,options.shadowRoot),there=fs.existsSync(shadow);
 try{return build(options,shadow);}catch(error){if(!there)discard(shadow);throw error;}
}
/* a shadow that was not finished: its links and files go, never what a link leads to */
function discard(shadow){
 try{for(const n of fs.readdirSync(shadow)){const p=path.join(shadow,n);if(fs.lstatSync(p).isSymbolicLink())fs.rmdirSync(p);else fs.unlinkSync(p);}fs.rmdirSync(shadow);}catch{}
}
/* room for the copies and 1 GB more: a full system drive stops more than this game */
function roomFor(dir,shadow){
 fs.mkdirSync(shadow,{recursive:true});
 const bytes=fs.readdirSync(dir,{withFileTypes:true}).reduce((sum,e)=>sum+(e.isFile()?fs.statSync(path.join(dir,e.name)).size:0),0),space=fs.statfsSync(shadow);
 if(Number(space.bavail)*Number(space.bsize)<bytes+1024**3)throw Error('NW_SHADOW_DISK_FULL');
}
function build({exe,pkg,port,token,copy=false},shadow){
 const dir=path.dirname(exe),marker=path.join(shadow,MARKER);
 if(copy)roomFor(dir,shadow);
 /* what the game itself wrote here in an earlier run is not ours to remove: only names linked before may go */
 let linked=null;try{linked=JSON.parse(fs.readFileSync(marker,'utf8')).names;}catch{}
 const made=fs.existsSync(shadow)?fs.readdirSync(shadow).filter(n=>!OWN.includes(n.toLowerCase())&&!(Array.isArray(linked)&&linked.includes(n.toLowerCase()))):[];
 const ours=new Set([...OWN,...made.map(n=>n.toLowerCase())]),stats=require('./text-paths-unity.cjs').mirror(dir,shadow,{linkOnly:!copy,ours});
 /* a junction to a network drive is made and leads nowhere */
 for(const e of fs.readdirSync(dir,{withFileTypes:true}))if(e.isDirectory())fs.readdirSync(path.join(shadow,e.name));
 fs.writeFileSync(path.join(shadow,'package.json'),JSON.stringify({...pkg,inject_js_start:SCRIPT}));
 fs.writeFileSync(path.join(shadow,SCRIPT),pageLink(port,token));
 fs.writeFileSync(marker,JSON.stringify({game:dir,exe:path.basename(exe),at:Date.now(),names:fs.readdirSync(dir).map(n=>n.toLowerCase()).filter(n=>!ours.has(n)),...stats}));
 return {exe:path.join(shadow,path.basename(exe)),shadow,...stats};
}

/* ---- the page's end ---- */
const RESTORE='window.__megulitText&&(window.__megulitText.stop?window.__megulitText.stop():window.__megulitText.hide(false));window.__megulitRpgm&&window.__megulitRpgm.config({roles:false,embed:false,zh:false});';
function linkScript(port,token,restore){
 if(window.top!==window||window.__megulitLink||typeof require!=='function')return;
 var s,rest='',ended=false;
 try{s=require('net').connect(port,'127.0.0.1');}catch(e){return;}
 window.__megulitLink=true;
 function put(o){try{if(!ended)s.write(JSON.stringify(o)+'\n');}catch(e){}}
 /* MeguLit is gone, however it went: the game draws its own text again */
 function end(){if(ended)return;ended=true;try{window.eval(restore);}catch(e){}}
 function answer(m){
  var p=m.params||{};
  if(m.method==='Runtime.evaluate'){var v;try{v=window.eval(p.expression);}catch(e){return {result:{},exceptionDetails:{text:String(e)}};}
   return {result:v===undefined||typeof v==='function'?{type:'undefined'}:{value:v}};}
  if(m.method==='Runtime.addBinding'){window[p.name]=function(v){put({method:'Runtime.bindingCalled',params:{name:p.name,payload:String(v)}});};return {};}
  return {}; /* enable; scripts for the next document: that document connects by itself */
 }
 s.setEncoding('utf8');s.setNoDelay(true);
 s.on('connect',function(){put({hello:token,url:String(location.href)});});
 s.on('data',function(d){rest+=d;for(var i;(i=rest.indexOf('\n'))>=0;){var line=rest.slice(0,i),m;rest=rest.slice(i+1);try{m=JSON.parse(line);}catch(e){continue;}
  var r;try{r=answer(m);JSON.stringify(r);}catch(e){r={result:{},exceptionDetails:{text:String(e)}};}put({id:m.id,result:r});}});
 s.on('error',end);s.on('close',end);
 window.addEventListener('unload',function(){ended=true;try{s.destroy();}catch(e){}});
}
const pageLink=(port,token)=>'('+linkScript+')('+JSON.stringify(port)+','+JSON.stringify(token)+','+JSON.stringify(RESTORE)+');\n';

/* ---- MeguLit's end: one page, with the interface of the DevTools connection in core/text-paths-web.cjs ---- */
class PageConnection{
 constructor(socket){this.socket=socket;this.id=0;this.pending=new Map();this.handlers=new Set();this.ready=Promise.resolve();
  this.closed=new Promise(done=>socket.once('close',()=>{clearTimeout(this.initTimer);this.isClosed=true;for(const p of this.pending.values())p.reject(Error('CDP_CLOSED'));this.pending.clear();done();}));}
 start(timeout){this.initTimer=setTimeout(()=>this.close(),timeout);this.initTimer.unref?.();return this;}
 receive(m){const p=m.id&&this.pending.get(m.id);if(p){this.pending.delete(m.id);p.resolve(m.result);}else if(m.method)for(const h of this.handlers)h(m);}
 send(method,params={}){if(this.isClosed)return Promise.reject(Error('CDP_CLOSED'));const id=++this.id;return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject});this.socket.write(JSON.stringify({id,method,params})+'\n');});}
 close(){this.socket.destroy();}
}
/* onPage({id,url,connection}) for every document of the game that knows the token */
function listen(onPage){
 const token=crypto.randomBytes(16).toString('hex'),sockets=new Set();let n=0;
 const server=net.createServer(socket=>{
  sockets.add(socket);socket.setEncoding('utf8');socket.setNoDelay(true);let rest='',page=null;
  const late=setTimeout(()=>socket.destroy(),5000);late.unref?.();
  socket.on('error',()=>{});socket.on('close',()=>{clearTimeout(late);sockets.delete(socket);});
  socket.on('data',d=>{rest+=d;if(rest.length>(page?16<<20:4096)){socket.destroy();return;}
   for(let i;(i=rest.indexOf('\n'))>=0;){const line=rest.slice(0,i);rest=rest.slice(i+1);let m;try{m=JSON.parse(line);}catch{socket.destroy();return;}
    if(page){page.receive(m);continue;}
    if(m?.hello!==token){socket.destroy();return;}
    clearTimeout(late);page=new PageConnection(socket);onPage({id:'link-'+(++n),url:String(m.url||''),connection:page});}});
 });
 return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.unref();resolve({port:server.address().port,token,close(){server.close();for(const s of sockets)s.destroy();}});});});
}
module.exports={hasDebugServer,linkable,makeShadow,ownRoot,existingShadows,shadowDir,listen,pageLink,SCRIPT};
