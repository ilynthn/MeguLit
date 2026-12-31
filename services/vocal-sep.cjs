'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
// E455 voice separation for clips recorded from the game's sound (player, 2026-11-12: the card's voice carried the BGM).
// A local MDX-Net vocal model (UVR-MDX-NET-Voc_FT, MIT, 66.8 MB) runs in MeguLit's own Python with numpy and onnxruntime
// (installed once into data/vocal-sep/pylib with pip). Everything is fetched the first time it is needed, in the
// background; until then callers get null and keep the recording as it is. One clip at a time.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto'),{execFile}=require('node:child_process');
const MODEL={repository:'LeeAeron/uvr_mdx-net',revision:'aec129801d2f6d8c44e27d1524991dddfb0988ab',name:'UVR-MDX-NET-Voc_FT.onnx',size:66762490,sha256:'534b2070fcc7df514b13ef660dc8cbb328679c2374d04354a5c42bb14ecce111'};
const PACKAGES=['numpy==2.5.4','onnxruntime==1.31.1'];
const HF=['https://huggingface.co','https://hf-mirror.com','https://dl.megulit.com/hf','https://cn-dl.megulit.com/hf'];
const Memory=require('../core/memory-pressure.cjs');
const {withPipIndex}=require('../core/python-installer.cjs');
const dir=root=>path.join(root,'data','vocal-sep'),modelPath=root=>path.join(dir(root),MODEL.name),pylib=root=>path.join(dir(root),'pylib');
const pythonExe=()=>{if(process.env.MEGULIT_VOCAL_PYTHON)return process.env.MEGULIT_VOCAL_PYTHON;try{const own=require('../core/layout.cjs').python;if(fs.existsSync(own))return own;}catch{}return null;};
const script=path.join(__dirname,'vocal-sep.py');
let preparing=null,failedAt=0,lastError='';const log=(root,m)=>{try{fs.appendFileSync(path.join(root,'logs','vocal-sep.log'),new Date().toISOString()+' '+m+'\n');}catch{}};
function ready(root){try{return fs.statSync(modelPath(root)).size===MODEL.size&&fs.existsSync(path.join(pylib(root),'onnxruntime'))&&fs.existsSync(path.join(pylib(root),'numpy'))&&!!pythonExe();}catch{return false;}}
function run(file,args,timeout,low=false){return new Promise((resolve,reject)=>{const child=execFile(file,args,{windowsHide:true,timeout,maxBuffer:8<<20},(e,out,err)=>e?reject(Object.assign(e,{stderr:String(err||'')})):resolve(String(out||'')));
 if(low)try{os.setPriority(child.pid,os.constants.priority.PRIORITY_LOW);}catch{}});}
/* 2026-11-19: core/fast-download.cjs measures every source at once and pulls the fast ones in parallel Range pieces; a
   slow or silent connection moves to another source, finished pieces survive a retry. Size and SHA-256 still decide. */
async function fetchHfModel(root,m,file,urls,log){
 try{log(root,m.name+' from '+urls.length+' sources');await require('../core/fast-download.cjs').download({urls,dest:file,size:m.size,sha256:m.sha256,log:line=>log(root,m.name+' '+line)});}
 catch(e){throw Error('MODEL_DOWNLOAD_FAILED '+String((e.last&&e.last.message)||e.message||''));}
}
async function fetchModel(root){
 const file=modelPath(root);if(fs.existsSync(file)&&fs.statSync(file).size===MODEL.size)return;
 await fetchHfModel(root,MODEL,file,HF.map(source=>source+'/'+MODEL.repository+'/resolve/'+MODEL.revision+'/'+MODEL.name),log);}
async function installPackages(root){
 const py=pythonExe();if(!py)throw Error('PYTHON_MISSING');const target=pylib(root);if(fs.existsSync(path.join(target,'onnxruntime'))&&fs.existsSync(path.join(target,'numpy')))return;
 await withPipIndex(async index=>{
  log(root,'pip '+index);fs.rmSync(target,{recursive:true,force:true});
  try{await run(py,['-I','-m','pip','install','--disable-pip-version-check','--no-warn-script-location','--only-binary=:all:','--target',target,'--index-url',index,...PACKAGES],600000);}
  catch(e){log(root,'pip failed '+index+' '+String(e.stderr||e.message).slice(-300));throw e;}
 }).catch(error=>{throw Error('PACKAGES_FAILED '+error.message);});}
// Fetch the model and packages once; a failure waits ten minutes before another try.
function prepare(root){if(ready(root))return Promise.resolve(true);if(process.env.MEGULIT_VOCAL_NO_FETCH)return Promise.resolve(false);if(preparing)return preparing;if(Date.now()-failedAt<600000)return Promise.resolve(false);
 fs.mkdirSync(dir(root),{recursive:true});preparing=(async()=>{try{await Promise.all([fetchModel(root),installPackages(root)]);log(root,'ready');return ready(root);}catch(e){failedAt=Date.now();lastError=e.message;log(root,'prepare failed '+e.message);return false;}finally{preparing=null;}})();return preparing;}
/* The game comes first (#2893, #2810: every line read started one of these, and skipping lined them up for minutes on half the processor).
   One clip at a time, at low priority. A card's clip goes before the clips kept for lines (line:true); of those only the newest waits, and
   one a newer line pushed out resolves to null at once, so its recording is kept as it is. A line's clip starts only once no other line has
   come for CALM_MS: lines skipped through (skip mode, clicks one after the other) start none, and the game's effects have the processor. */
const CALM_MS=1500,cards=[];let line=null,busy=false,calm=null;
/* What one separation needs free (NEEDS_MB of vocal-sep.py, which looks once more itself). commitFree: asks what Windows can still promise,
   from a program that runs anyway, so a computer without that memory starts no Python for each line. It is asked again for every clip: the
   first one after the memory is back is separated. */
const NEEDS_MB=3072;let tooFull=false;
async function enough(root,commitFree){const free=await commitFree?.();if(!Number.isFinite(free))return true;
 const full=free<NEEDS_MB;if(full!==tooFull){tooFull=full;log(root,full?'not started: '+free+' MB of memory free, '+NEEDS_MB+' needed; recordings are kept as they are':'memory is back: '+free+' MB free');}return !full;}
function next(){if(busy)return;const job=cards.shift()||(line?.calm?line:null);if(!job)return;if(job===line)line=null;busy=true;job.work().then(job.resolve,()=>job.resolve(null)).finally(()=>{busy=false;next();});}
function queued(work,forLine,calmMs){return new Promise(resolve=>{const job={work,resolve};if(forLine){line?.resolve(null);line=job;clearTimeout(calm);calm=setTimeout(()=>{job.calm=true;next();},calmMs);}else cards.push(job);next();});}
// Separate one WAV clip (Buffer or base64). Resolves to a WAV Buffer of the voice alone, or null when not ready, failed or pushed out.
function isolate(root,wav,{line:forLine=false,commitFree,calmMs=CALM_MS}={}){const input=Buffer.isBuffer(wav)?wav:Buffer.from(String(wav||''),'base64');if(input.length<1000)return Promise.resolve(null);
 if(!ready(root)){prepare(root);return Promise.resolve(null);}
 return queued(async()=>{if(Memory.held()||!await enough(root,commitFree))return null;const id=createHash('sha1').update(input).digest('hex').slice(0,12),src=path.join(dir(root),'in-'+id+'.wav'),dst=path.join(dir(root),'out-'+id+'.wav');
  try{fs.writeFileSync(src,input);const started=Date.now();await run(pythonExe(),['-I',script,pylib(root),modelPath(root),src,dst],120000,true);const out=fs.readFileSync(dst);log(root,'isolated '+(input.length/48000).toFixed(1)+' s in '+(Date.now()-started)+' ms');return out.length>44?out:null;}
  catch(e){if(Memory.short(e.stderr,{cpuOnly:true}))Memory.note();log(root,'isolate failed '+String(e.stderr||e.message).slice(-300));return null;}
  finally{fs.rmSync(src,{force:true});fs.rmSync(dst,{force:true});}},forLine,calmMs);}
const status=root=>({ready:ready(root),preparing:!!preparing,error:lastError});
module.exports={isolate,prepare,ready,status,MODEL,PACKAGES,NEEDS_MB};
