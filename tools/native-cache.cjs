// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #2496: tools/Build.ps1 rebuilt every native component on every run: slow, and each rebuild changed the bytes. This decides,
   per component, whether the outputs of the last build can stay, and keeps the record of that build. Build.ps1 only calls it.

   A component is built again when
     - there is no record of it (first run, or the record file is gone)                      first
     - the toolchain changed (MEGULIT_NATIVE_TOOLS: compiler, SDK, linker flags, OS ...)    tools
     - its build parameters changed (the entry in native/native-builds.json, or the commands
       Build.ps1 runs for it)                                                                 params
     - a source file changed, was added or removed (content, not time): the listed sources, the build and
       self-test scripts, and every repository file those name or include (closure below)         sources
     - it now has other outputs                                                               outputs
     - an output is missing                                                                   missing
     - an output differs from what the last build of any component left there                 altered
     - a newer build waits beside an output (X.updated.exe: the old one was in use)           pending
     - an output lacks its marker, or is older than its sources' last commit (the two checks
       tools/native-stale.cjs and Release.ps1 make; a kept output must pass them)            marker / stale
     - another step wrote an output after this entry's own self-tests passed on it            writer
     - its sources are outside the repository (an entry with "requires": the LunaHook tree)   external
   and otherwise kept. -Full in Build.ps1 builds everything. Release.ps1's own checks are unchanged.

   Why a kept component may also skip its self-tests: the record is written only after the build and every self-test of the
   entry succeeded, and the digest covers the self-tests' own files. The record is dropped before a build starts, so a build
   that fails, is stopped, or fails its self-tests leaves none, and the next run builds and tests again. Sources edited while
   the build ran are not recorded either.

   Sources are what git lists under each path (tracked, and new files that are not ignored), so build products that git
   ignores (*.obj, *.dll, *.exe ...) in a source folder never count. "dir/*.cs" is that folder only, not its sub-folders.
   The record (.build-cache/native.json, ignored by git; MEGULIT_NATIVE_CACHE: another file) holds per component the
   digests of its sources, parameters and toolchain, and per output file the SHA-256 the last build left: two steps that
   write the same file (tools/build-reader-bridge.ps1 and the galwindowbridge entry) then agree on it.

   Usage (the step from MEGULIT_NATIVE_STEP as JSON {name, sources, outputs, params}, or an entry of native-builds.json):
     node tools/native-cache.cjs check  [--entry <name>] [--full]   exit 0: keep the outputs; 10: build (the reason is printed)
     node tools/native-cache.cjs record [--entry <name>]   after a good build: remember it
     node tools/native-cache.cjs files  [--entry <name>]   the files its digest covers */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const ROOT=path.join(__dirname,'..');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const fileHash=file=>sha(fs.readFileSync(file));

/* the files listed as a component's sources, relative to root with '/', sorted */
function sourceFiles(sources,root=ROOT){
 const specs=sources.map(s=>String(s).replace(/\\/g,'/')).map(s=>s.includes('*')?':(glob)'+s:':(literal)'+s);
 if(!specs.length)return [];
 const out=execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard','--',...specs],{cwd:root,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],maxBuffer:1<<26});
 return [...new Set(out.split('\0').filter(Boolean))].sort();
}
/* The files a component is really built and tested from: its sources, its scripts (seeds), and every repository file these name.
   native-builds.json lists the folder of a component, but builds also read native/shared/*.h, native/vsx86.cmd and another
   component's headers, self-tests run fixtures from elsewhere, and engine/ compiles in tables of services/. Followed: #include and
   quoted data files in C/C++, Rust include_str!/include_bytes!, any file name in a .cmd/.bat/.ps1 (a "*.ext", or a name made
   from a variable such as %%T.cpp, takes all of that kind under the script's folder), and require() and
   quoted file names in .cjs/.js/.py that something else names (a test script that only lies in a source folder counts itself). A name is looked up beside the file, then in each folder above it, and then anywhere: every
   file of that name counts. A file too many only means a build too many. */
const CLOSURE_ROOTS=['native','engine','tools','core','services','validation','setup'];
function references(rel,text){
 const names=[];const all=re=>{for(const m of text.matchAll(re))names.push(m[1]);};
 if(/\.(c|cc|cpp|h|hpp|inl|rc)$/i.test(rel)){all(/^[ \t]*#[ \t]*include[ \t]*["<]([^">\n]+)[">]/gm);all(/"([\w./-]+\.(?:py|json|lua|js|cjs|txt|png|bin|dat))"/g);}
 else if(/\.rs$/i.test(rel))all(/include(?:_str|_bytes)?!\s*\(\s*"([^"\n]+)"/g);
 else if(/\.(cmd|bat|ps1)$/i.test(rel)){
  text=text.replace(/^[ \t]*(?:@?rem\b|::|#).*$/gim,'').replace(/%~\w*0/g,'').replace(/%~?\w*[1-9]/g,'*').replace(/\$PSScriptRoot/g,'/').replace(/%\w+%|%%~?\w+|\$\{?\w+\}?/g,v=>/^%\w+%$/.test(v)?'/':'*');
  all(/([\w.*\\/-]*\.\w{1,5})\b/g);
 }else if(/\.(cjs|js|py)$/i.test(rel)){all(/require\(\s*['"](\.[^'"\n]+)['"]/g);all(/['"]([\w.\\/ -]+\.\w{1,5})['"]/g);}
 return names.map(n=>n.replace(/\\/g,'/').replace(/^\/+/,'')).map(n=>path.posix.basename(n).startsWith('.')?'*'+n.slice(n.lastIndexOf('.')):n);
}
const listings=new Map();
function listing(root){
 let l=listings.get(root);if(l)return l;
 const files=sourceFiles(CLOSURE_ROOTS,root),lower=new Map(files.map(f=>[f.toLowerCase(),f])),byName=new Map();
 for(const f of files){const n=path.posix.basename(f).toLowerCase();if(!byName.has(n))byName.set(n,[]);byName.get(n).push(f);}
 listings.set(root,l={files,lower,byName});return l;
}
function closure(sources,seeds=[],root=ROOT){
 listings.delete(root);const {files,lower,byName}=listing(root),seen=new Set(),named=new Set(seeds),queue=[...sourceFiles(sources,root),...seeds];
 const add=f=>{if(!named.has(f)){named.add(f);seen.delete(f);}queue.push(f);};
 while(queue.length){const rel=queue.pop();if(seen.has(rel))continue;seen.add(rel);
  if(/\.(cjs|js|py)$/i.test(rel)&&!named.has(rel))continue;
  let text;try{text=fs.readFileSync(path.join(root,rel),'latin1');}catch{continue;}
  const dir=path.posix.dirname(rel);
  for(const name of references(rel,text)){
   if(name.includes('*')){const ext=path.posix.extname(name).toLowerCase();for(const f of files)if(f.startsWith(dir+'/')&&(ext.includes('*')||f.toLowerCase().endsWith(ext)))add(f);continue;}
   let hit=null;for(let d=dir;;d=path.posix.dirname(d)){hit=lower.get(path.posix.normalize(d+'/'+name).toLowerCase());if(hit||d==='.')break;}
   if(hit)add(hit);else for(const f of byName.get(path.posix.basename(name).toLowerCase())||[])add(f);}}
 return [...seen].sort();
}
/* one digest over the names and contents (a file git still lists but that is gone counts as gone) */
function sourceDigest(step,root=ROOT){
 const h=crypto.createHash('sha256');
 for(const rel of closure(step.sources,step.seeds,root)){const f=path.join(root,rel);h.update(rel+'\0'+(fs.existsSync(f)?fileHash(f):'gone')+'\n');}
 return h.digest('hex');
}

function entryStep(name,root=ROOT){
 const entry=JSON.parse(fs.readFileSync(path.join(root,'native','native-builds.json'),'utf8')).find(e=>e.name===name);
 if(!entry)throw new Error('no entry '+name+' in native/native-builds.json');
 return {name:entry.name,sources:entry.sources,outputs:entry.outputs,params:JSON.stringify(entry),marker:entry.marker,fresh:true,seeds:[entry.build,...(entry.selftests||[])].filter(Boolean),external:!!entry.requires};
}

const VERSION=1;
function load(file){try{const m=JSON.parse(fs.readFileSync(file,'utf8'));if(m&&m.version===VERSION&&m.components&&m.outputs)return m;}catch{}return {version:VERSION,components:{},outputs:{}};}
function save(file,manifest){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(manifest,null,1)+'\n');fs.renameSync(tmp,file);}
const pendingOf=out=>out.replace(/(\.[^./]+)$/,'.updated$1');

/* {build:boolean, reason} for one step */
function decide(step,manifest,{root=ROOT,tools='',full=false}={}){
 if(full)return {build:true,reason:'full'};
 if(step.external)return {build:true,reason:'external'};
 const rec=manifest.components[step.name];
 if(!rec)return {build:true,reason:'first'};
 if(rec.tools!==sha(tools))return {build:true,reason:'tools'};
 if(rec.params!==sha(String(step.params||'')))return {build:true,reason:'params'};
 if(rec.sources!==sourceDigest(step,root))return {build:true,reason:'sources'};
 if(JSON.stringify(rec.outputs)!==JSON.stringify(step.outputs))return {build:true,reason:'outputs'};
 const since=step.fresh?require('./native-stale.cjs').sourceTime(step.sources,root):0;
 for(const out of step.outputs){const f=path.join(root,out);
  if(!fs.existsSync(f))return {build:true,reason:'missing',file:out};
  if(fs.existsSync(path.join(root,pendingOf(out))))return {build:true,reason:'pending',file:out};
  const data=fs.readFileSync(f);
  if(manifest.outputs[out]?.sha256!==sha(data))return {build:true,reason:'altered',file:out};
  if(step.fresh&&manifest.outputs[out].by!==step.name)return {build:true,reason:'writer',file:out};
  if(step.marker&&!data.includes(Buffer.from(step.marker,'latin1')))return {build:true,reason:'marker',file:out};
  if(since&&fs.statSync(f).mtimeMs+1000<since)return {build:true,reason:'stale',file:out};}
 return {build:false,reason:'unchanged'};
}

/* before a build: its old record goes, so a build that does not finish leaves none; returns the digest of what it builds from */
function begin(step,manifest,{root=ROOT}={}){
 delete manifest.components[step.name];
 return (manifest.building??={})[step.name]=sourceDigest(step,root);
}

/* after a good build. Not recorded (false) when an output is missing or a newer build waits beside it, or when a
   source changed since begin(): the next run builds. */
function record(step,manifest,{root=ROOT,tools=''}={}){
 const outs={},sources=sourceDigest(step,root),began=manifest.building?.[step.name];
 if(began!==undefined){delete manifest.building[step.name];if(began!==sources)return false;}
 for(const out of step.outputs){const f=path.join(root,out);
  if(!fs.existsSync(f)||fs.existsSync(path.join(root,pendingOf(out)))){delete manifest.components[step.name];return false;}
  outs[out]={sha256:fileHash(f),by:step.name};}
 manifest.components[step.name]={tools:sha(tools),params:sha(String(step.params||'')),sources,outputs:[...step.outputs]};
 Object.assign(manifest.outputs,outs);
 return true;
}

module.exports={sourceFiles,closure,sourceDigest,entryStep,decide,begin,record,load,save};

if(require.main===module){
 const [verb,...rest]=process.argv.slice(2),at=rest.indexOf('--entry');
 const root=ROOT,file=process.env.MEGULIT_NATIVE_CACHE||path.join(root,'.build-cache','native.json'),tools=process.env.MEGULIT_NATIVE_TOOLS||'';
 try{
  const step=at>=0?entryStep(rest[at+1],root):JSON.parse(process.env.MEGULIT_NATIVE_STEP||'null');
  if(!step||!step.name||!Array.isArray(step.sources)||!Array.isArray(step.outputs))throw new Error('no step: set MEGULIT_NATIVE_STEP or pass --entry');
  const manifest=load(file);
  if(verb==='files'){console.log(closure(step.sources,step.seeds,root).join('\n'));process.exit(0);}
  if(verb==='check'){const d=decide(step,manifest,{root,tools,full:rest.includes('--full')});
   if(d.build){begin(step,manifest,{root});save(file,manifest);}
   console.log(`${d.build?'build':'keep'} ${step.name}: ${d.reason}${d.file?' ('+d.file+')':''}`);process.exit(d.build?10:0);}
  if(verb==='record'){if(record(step,manifest,{root,tools}))console.log('recorded '+step.name);else console.log('not recorded '+step.name+': an output is missing, a newer build waits beside it, or a source changed during the build');
   save(file,manifest);process.exit(0);}
  throw new Error('usage: node tools/native-cache.cjs check|record|files [--entry <name>] [--full]');
 }catch(error){
  // no answer: Build.ps1 builds, and no old record may outlive a build that then fails
  try{fs.rmSync(file,{force:true});}catch{}
  console.error('native-cache: '+error.message);process.exit(2);}
}
