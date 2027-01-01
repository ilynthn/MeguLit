// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Every service action the pages under web/ ask for must get through services/bridge.cjs and every dispatcher it is
   forwarded to (novel/index.cjs, runtime.cjs, japanese-actions.cjs ...). The unit tests of a service call it directly and
   never pass the bridge, so an action left out of bridge.cjs's case list only shows up in the desktop app, as
   UNKNOWN_ACTION (#2064 missed novel_web_import / novel_web_import_remove / novel_web_check that way).

   How: the pages are read for every way they call the service (api('x'), invoke('service',{request:{action:'x'}}) and
   the small wrappers around them); then each action is sent through the real bridge.cjs dispatch in a sandbox where
   every module, the database and the runtime are stand-ins. A stand-in that is handed the request itself is a forward:
   when its file is another dispatcher (it throws UNKNOWN_ACTION for what it does not know) the request is followed into
   that file the same way. An action counts as served when no dispatcher on its way answers UNKNOWN_ACTION. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const repo=path.join(__dirname,'..'),web=path.join(repo,'web'),services=path.join(repo,'services');

/* ---------- what the pages ask for ---------- */
const ACTION=/^[a-z][a-z0-9_]*[a-z0-9]$/;
/* wrappers that are not written as `name=(action,...)=>...'service'...` and so are not found by the scan below */
const EXTRA_WRAPPERS={'card-maker.js':['call']};
/* actions a page passes to a wrapper that answers them itself, without the service */
const NOT_SERVICE={
 /* profile-page.js coverApi: hands the game cards cached covers; it only ever asks the service for profile_covers */
 'profile-page.js':['game_covers'],
 /* home-discover.js: asked only when web/difficulty.js is there; that file and the action both arrive with #3013, which then drops this line */
 'home-discover.js':['work_difficulty'],
};
function webFiles(dir=web,out=[]){
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  const file=path.join(dir,entry.name);
  if(entry.isDirectory()){if(!['vendor','assets','fonts'].includes(entry.name))walk(file);continue;}
  if(/\.(?:js|mjs|html)$/.test(entry.name)&&!/\.min\./.test(entry.name))out.push(file);
 }
 function walk(d){webFiles(d,out);}
 return out;
}
/* the text of the first argument of the call whose '(' is at `open` */
function firstArgument(src,open){
 let depth=0,i=open+1,quote='';
 for(;i<src.length;i++){
  const c=src[i];
  if(quote){if(c==='\\'){i++;continue;}if(c===quote)quote='';continue;}
  if(c==='\''||c==='"'||c==='`'){quote=c;continue;}
  if('([{'.includes(c))depth++;
  else if(')]}'.includes(c)){if(!depth)break;depth--;}
  else if(c===','&&!depth)break;
 }
 return src.slice(open+1,i);
}
/* the two branches of a top-level `cond ? a : b`, so the words in the condition are not taken for actions */
function ternary(text){
 let depth=0,quote='',ask=-1,nested=0;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quote){if(c==='\\'){i++;continue;}if(c===quote)quote='';continue;}
  if(c==='\''||c==='"'||c==='`'){quote=c;continue;}
  if('([{'.includes(c))depth++;
  else if(')]}'.includes(c))depth--;
  else if(!depth&&c==='?'){if(text[i+1]==='?'||text[i+1]==='.'){i++;continue;}if(ask<0)ask=i;else nested++;}
  else if(!depth&&c===':'&&ask>=0){if(nested){nested--;continue;}return [text.slice(ask+1,i),text.slice(i+1)];}
 }
 return null;
}
function literals(text){
 const branches=ternary(text);if(branches)return branches.flatMap(literals);
 if(/\$\{/.test(text))return [];
 return [...text.matchAll(/'([^'\\\n]*)'|"([^"\\\n]*)"|`([^`\\\n]*)`/g)].map(m=>m[1]??m[2]??m[3]).filter(s=>ACTION.test(s));
}
function wrappersIn(src,rel){
 const names=new Set(['api',...(EXTRA_WRAPPERS[rel]||[])]);
 const definitions=/(?:\b(?:const|let|var)\s+|[,{;]\s*)([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(\s*action\b[^)]*\)\s*=>|function\s+([A-Za-z_$][\w$]*)\s*\(\s*action\b/g;
 for(const m of src.matchAll(definitions)){
  const body=src.slice(m.index,m.index+400);
  if(/['"]service['"]|\bapi\(\s*action\b/.test(body))names.add(m[1]||m[2]);
 }
 /* a file whose own `api` sends something else (reader/word-status.js: the reader's own commands) */
 for(const m of src.matchAll(/\b(?:const|let|var)\s+api\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/g))
  if(!/['"]service['"]/.test(src.slice(m.index,m.index+400)))names.delete('api');
 return names;
}
function frontActions(){
 const found=new Map(),add=(action,where)=>{if(!found.has(action))found.set(action,[]);found.get(action).push(where);};
 for(const file of webFiles()){
  const src=fs.readFileSync(file,'utf8'),rel=path.relative(web,file).replace(/\\/g,'/'),skip=new Set(NOT_SERVICE[rel]||[]);
  const line=index=>src.slice(0,index).split('\n').length;
  const names=[...wrappersIn(src,rel)].map(n=>n.replace(/\$/g,'\\$')).join('|');
  for(const m of src.matchAll(new RegExp(`(?<![\\w$])(?:${names})\\s*\\(`,'g')))
   for(const action of literals(firstArgument(src,m.index+m[0].length-1)))if(!skip.has(action))add(action,rel+':'+line(m.index));
  /* invoke('service',{request:{action:'x'}}) written out in place */
  for(const m of src.matchAll(/['"]service['"]\s*,\s*\{\s*request\s*:\s*\{\s*action\s*:\s*(['"])([a-z][a-z0-9_]*)\1/g))add(m[2],rel+':'+line(m.index));
 }
 return found;
}

/* ---------- what the service answers ---------- */
const UNKNOWN=/^UNKNOWN(?:_RUNTIME)?_ACTION$/;
const dispatchers=new Map();
const isDispatcher=file=>{if(!dispatchers.has(file))dispatchers.set(file,fs.existsSync(file)&&/UNKNOWN(?:_RUNTIME)?_ACTION/.test(fs.readFileSync(file,'utf8')));return dispatchers.get(file);};
class Forward extends Error{constructor(route){super('FORWARD');this.route=route;}}
/* a stand-in for anything: every property is another stand-in, every call returns one; handed the request, it is a forward */
function standIn(probe,label,fixed={}){
 return new Proxy(function(){},{
  get(_,key){
   if(Object.hasOwn(fixed,key))return fixed[key];
   if(key==='then'||key===Symbol.asyncIterator||key==='toJSON')return undefined;
   if(key===Symbol.toPrimitive)return()=>'';
   if(key===Symbol.iterator)return function*(){};
   if(key==='length'||key==='size')return 0;
   return standIn(probe,{...label,path:[...label.path,String(key)]});
  },
  apply(_,__,args){
   if(++probe.calls>20000)throw new Forward(null);
   if(args.includes(probe.request)){const route={...label,args};probe.routes.push(route);throw new Forward(route);}
   return standIn(probe,{...label,path:[...label.path,'()']});
  },
  construct(){return standIn(probe,{...label,path:[...label.path,'new']});},
  has(){return false;},set(){return true;},
 });
}
function load(file,probe){
 const module={exports:{}},dir=path.dirname(file);
 const req=id=>{
  if(id==='node:path'||id==='path')return path;
  const resolved=id.startsWith('.')?path.resolve(dir,id):id,module=!id.startsWith('.')||/\.(?:c?js|json)$/.test(resolved)?resolved:resolved+'.cjs';
  return standIn(probe,{module,path:[]});
 };
 req.resolve=id=>id;req.main=null;req.cache={};
 const quiet={log(){},warn(){},error(){},info(){},debug(){}},noTimer=()=>0;
 const sandbox={Buffer,console:quiet,setTimeout:noTimer,clearTimeout(){},setInterval:noTimer,clearInterval(){},setImmediate:noTimer,clearImmediate(){},queueMicrotask:noTimer,
  URL,URLSearchParams,TextEncoder,TextDecoder,AbortController,AbortSignal,structuredClone,fetch:standIn(probe,{module:'fetch',path:[]}),performance};
 vm.runInNewContext('(function(require,module,exports,__dirname,__filename,process){'+fs.readFileSync(file,'utf8')+'\n})',sandbox,{filename:file})
  (req,module,module.exports,dir,file,{env:{MEGULIT_ROOT:repo},pid:1,platform:'win32',arch:'x64',versions:process.versions,execPath:'node',cwd:()=>repo,on(){},once(){},emit(){},nextTick(){}});
 return module.exports;
}
/* where `action` ends: {served:true,via:[files]} or {served:false,refusedBy:file,via:[files]} */
async function follow(action){
 const via=[];let step={file:path.join(services,'bridge.cjs'),call:(exports,probe)=>exports.dispatch(probe.request,standIn(probe,{module:'<runtime>',path:[]}))};
 while(step){
  via.push(path.relative(repo,step.file).replace(/\\/g,'/'));
  const probe={request:{action},routes:[],calls:0};let error;
  /* an action that waits on a stand-in forever (a promise only a real module would settle) got past the refusal */
  let timer;try{await Promise.race([step.call(load(step.file,probe),probe),new Promise(r=>{timer=setTimeout(r,200);})]);}catch(e){error=e;}finally{clearTimeout(timer);}
  const route=probe.routes[0];
  if(error&&!route&&UNKNOWN.test(String(error.message)))return {served:false,refusedBy:via.at(-1),via};
  step=null;if(!route)break;
  if(route.module==='<runtime>'&&route.path.join('.')==='call')
   step={file:path.join(services,'runtime.cjs'),call:(exports,probe)=>exports.Runtime.prototype.call.call(standIn(probe,{module:'<this>',path:[]},{stopped:false}),probe.request)};
  else if(path.isAbsolute(route.module)&&isDispatcher(route.module)&&route.path.length){
   const at=route.path,index=route.args.indexOf(route.args.find(a=>a&&a.action===action));
   step={file:route.module,call:(exports,probe)=>{let fn=exports,self;for(const key of at){self=fn;fn=fn?.[key];}
    if(typeof fn!=='function')throw Error('NOT_A_DISPATCHER');
    return fn.apply(self,route.args.map((_,i)=>i===index?probe.request:standIn(probe,{module:'<arg'+i+'>',path:[]})));}};
  }
 }
 return {served:true,via};
}

/* ---------- exceptions, each with its reason ---------- */
/* page action → why it is not expected to pass the bridge */
const ALLOWED={
};

test('the probe tells a served action from one the bridge refuses',async()=>{
 assert.equal((await follow('remote_game_open_directory')).served,true,'download task directory is opened by id');
 const bogus=await follow('zz_no_such_action');
 assert.equal(bogus.served,false,'an unknown action is refused');assert.equal(bogus.refusedBy,'services/bridge.cjs');
 assert.equal((await follow('home')).served,true,'an action bridge.cjs answers itself');
 const novel=await follow('novel_shelf');assert.deepEqual(novel,{served:true,via:['services/bridge.cjs','services/novel/index.cjs']},'a novel action is followed into novel/index.cjs');
 const reader=await follow('reader_status');assert.equal(reader.served,true);assert.deepEqual(reader.via,['services/bridge.cjs','services/runtime.cjs'],'a runtime action is followed into runtime.cjs');
 const jp=await follow('jp_no_such_action');assert.deepEqual(jp,{served:false,refusedBy:'services/japanese-actions.cjs',via:['services/bridge.cjs','services/japanese-actions.cjs']},'a prefix route is followed too');
 assert.equal((await follow('novel_no_such_action')).served,false);
});

test('the scan finds the ways the pages call the service',()=>{
 const found=frontActions();
 for(const action of ['home','novel_shelf','reader_status','anki_connect_status','story_list'])assert.ok(found.has(action),action);
 assert.ok(found.size>200,'found '+found.size);
});

test('every service action a page asks for is let through bridge.cjs and answered behind it',async()=>{
 const found=frontActions(),missing=[];
 for(const [action,where] of [...found].sort(([a],[b])=>a.localeCompare(b))){
  if(Object.hasOwn(ALLOWED,action))continue;
  const result=await follow(action);
  if(!result.served)missing.push(`${action}: refused by ${result.refusedBy} (asked for at ${where.slice(0,3).join(', ')})`);
 }
 assert.deepEqual(missing,[],'add these actions to the case list in services/bridge.cjs (or the dispatcher named) so the desktop app passes them on');
 for(const action of Object.keys(ALLOWED))assert.ok(found.has(action),action+' is no longer asked for: drop it from ALLOWED');
});
