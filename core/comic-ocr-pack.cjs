// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const run=promisify(execFile);
// 2: Manga OCR runs on ONNX Runtime. PyTorch, Transformers and the safetensors weights are no longer installed.
const version=2;
const base='kha-white/manga-ocr-base/resolve/82c77fb84369e0fce0d6e8f0ad96fa82646d0346/';
const onnx='onnx-community/manga-ocr-base-ONNX/resolve/f9023406bb2f6b17df67bc4a327c56ecd20611f0/onnx/';
const chars='muscgab/manga-ocr-charspot-small/resolve/72ca29202673880ca9c67b1c02c107535be4472b/';
const fast='https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/';
const hf=['https://hf-mirror.com/','https://huggingface.co/'];
const hfFiles=(folder,source,entries)=>entries.map(([name,size,sha256])=>({
  file:folder+'/'+name,size,sha256,urls:hf.map(url=>url+source+name)
}));
const weights=[
  ...hfFiles('manga-ocr-onnx',onnx,[
    ['encoder_model_int8.onnx',86967767,'ddd1af56963093795705fa38da6ce7e6567d1658e7c7359db7e13fcd37dbf279'],
    ['decoder_model_int8.onnx',29627936,'2e7177d2b0a59f1c612b694ed70c13971bee765cc2b2bc7bc9376e4753652f27']
  ]),
  ...hfFiles('manga-ocr-onnx',base,[
    ['vocab.txt',24072,'344fbb6b8bf18c57839e924e2c9365434697e0227fac00b88bb4899b78aa594d']
  ]),
  ...hfFiles('manga-ocr-charspot-small',chars,[
    ['config.json',645,'fbab49bfbfee9e9fee22e74288202a7928e268e9b03de185aa9e206614b0a65c'],
    ['model.onnx',43992111,'05fb79760f8e3dbc989b61f23a34c46b511818a2166573ce7e41d994f4403843'],
    ['vocab.json',62244,'9f72fc7852b1432bcb61b3b94b2e4cd8abef52b01e9051550a6a3070e2b314d5'],
    ['LICENSE',11358,'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'],
    ['LICENSE_MODEL',20850,'e66c269d4819aaab34b49ef5220c4ddab6756f21bb5180761a4eb8561f2b7bbd'],
    ['NOTICE.md',3097,'6f81dc2287f230c2d1329dd819552313d2e920e64d820c36f2a514073a449d35']
  ]),
  {file:'ctd.onnx',size:94669756,sha256:'1a86ace74961413cbd650002e7bb4dcec4980ffa21b2f19b86933372071d718f',
    urls:['https://github.com/zyddnys/manga-image-translator/releases/download/beta-0.3/comictextdetector.pt.onnx']},
  ...[
    ['eng.traineddata',4113088,'7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2'],
    ['jpn.traineddata',2471260,'1f5de9236d2e85f5fdf4b3c500f2d4926f8d9449f28f5394472d9e8d83b91b4d'],
    ['jpn_vert.traineddata',3037480,'bf1e2640954691797e2dc14f38533e601b59ee37958698ae0f0b81dc6f09c71b']
  ].map(([file,size,sha256])=>({file,size,sha256,urls:[fast+file]})),
  {file:'LICENSE.tessdata-fast',size:11358,sha256:'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',urls:[fast+'LICENSE']}
];
const modules=[
  ['bmp-js','0.1.0',43502,'2fcd95c52df269b230ee622cbae00ed1d576b6bbc15af7042ce7ca7600efdd89'],
  ['idb-keyval','6.3.0',8152,'ad954ae198923389ec250e730ba776d4eccc4d4c9acf6fd5a7114c0c80c43112'],
  ['is-url','1.2.4',2466,'405c35f4f482de299df33c8d0169f454f77e92be69cd8a6521c64977bf2398f9'],
  ['node-fetch','2.7.0',44644,'a70348669b01db602faf140e984e61b01c4380f9b4bf5e460b7960902412832b'],
  ['opencollective-postinstall','2.0.3',1947,'865d0227a25d1f944edfc4fa7d32eebd8ebdbd70c1ac2f64363e5bb16dd1bf35'],
  ['regenerator-runtime','0.13.11',8520,'96a0a849ceb83d2cd717d775dc60ddb7c2384564f76a75d0d1e6849af04c2b8c'],
  ['tesseract.js','6.0.1',616142,'4a208f2560a527ea9fc339ba2fdf125c13bca6638c194a149379601a1418d0ed'],
  ['tesseract.js-core','6.1.2',11339835,'1b5863e7d912de9fc639222a38ede7876b2344565f8ad8d9527b242b0d793e24'],
  ['tr46','0.0.3',64681,'164ae1eb32cea353551bbc7f9358dcaae4ffabbe65ec37a92ca464a9570a2a0a'],
  ['wasm-feature-detect','1.10.1',8426,'59b5b70799e6f82c0822ceec9d8aee4a9efd5687bc50b2be77cea1a950e780a5'],
  ['webidl-conversions','3.0.1',4727,'e4dfc34b40947c2cf0038cd95fa6de21f4dac93224a7ad8e169205f5c2e22da8'],
  ['whatwg-url','5.0.0',11073,'b09dc471f573a876eeac3902b8c1da62af5cdbbca2c6fba4a06f119f89cb7ed3'],
  ['zlibjs','0.3.1',1119325,'f0f47a703ce0ec4f254c1ae5da122cb02cc8048088d8064eb793a1c60d78521b']
].map(([name,release,size,sha256])=>({name,file:name+'.tgz',size,sha256,
  urls:[`https://registry.npmjs.org/${name}/-/${name}-${release}.tgz`]}));
const packages=['onnxruntime==1.26.0','opencv-python-headless==5.0.0.93','numpy==2.4.6','pillow==12.2.0'];
const sources=['https://pypi.org/simple','https://pypi.tuna.tsinghua.edu.cn/simple','https://mirrors.aliyun.com/pypi/simple/'];
const directory=root=>path.join(root,'runtime','comic-ocr');
const python=root=>path.join(root,'runtime','python','python.exe');
const hasWeights=dir=>weights.filter(item=>!/(?:LICENSE|NOTICE)/u.test(item.file))
  .every(item=>{try{return fs.statSync(path.join(dir,item.file)).size===item.size;}catch{return false;}});
const hasModules=dir=>modules.every(item=>fs.existsSync(path.join(dir,'node_modules',item.name,'package.json')));
function managedDirectory(root) {
  const dir=path.join(directory(root),'managed');
  if (!fs.existsSync(python(root))||!fs.existsSync(path.join(dir,`ready-${version}`))) return '';
  return hasWeights(dir)&&hasModules(dir)&&fs.existsSync(path.join(dir,'pylib','onnxruntime','__init__.py'))?dir:'';
}
function installed(root) {
  if (managedDirectory(root)) return true;
  const dir=directory(root);
  try {
    const manual=fs.readFileSync(path.join(dir,'python-path.txt'),'utf8').trim();
    return path.isAbsolute(manual)&&fs.existsSync(manual)&&hasWeights(dir)&&hasModules(dir);
  } catch {return false;}
}

async function verified(file,item) {
  try {
    if ((await fs.promises.stat(file)).size!==item.size) return false;
    const hash=createHash('sha256');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest('hex')===item.sha256;
  } catch {return false;}
}

async function transfer(item,dest,signal,progress,download) {
  try {
    await download({dest,urls:item.urls,size:item.size,sha256:item.sha256,signal,probeCapMs:9000,
      probeMs:1600,userAgent:'MeguLit-runtime',onProgress:({received})=>progress(received)});
    return;
  } catch(error) {
    signal.throwIfAborted();
    if (process.platform!=='win32') throw error;
  }
  // Windows curl provides a second HTTP client when the range probe cannot reach a redirect.
  const curl=path.join(process.env.SystemRoot||'C:/Windows','System32','curl.exe');
  const scratch=dest+'.transfer';
  let failure;
  const timer=setInterval(async()=>{
    try {progress(Math.min(item.size,(await fs.promises.stat(scratch)).size));}catch{}
  },500);
  try {
    for (const url of item.urls) {
      signal.throwIfAborted();
      try {
        await run(curl,['--fail','--location','--silent','--show-error','--noproxy','*','--connect-timeout','12',
          '--max-time','300','--output',scratch,url],{signal,windowsHide:true,timeout:310000});
        if (!await verified(scratch,item)) throw Error('COMIC_OCR_HASH_MISMATCH');
        await fs.promises.rename(scratch,dest);
        return;
      } catch(error) {failure=error;}
    }
    throw failure;
  } finally {
    clearInterval(timer);
    await fs.promises.unlink(scratch).catch(()=>{});
  }
}

async function install(root,job,{download=require('./fast-download.cjs').download,command=run}={}) {
  const py=python(root), node=path.join(root,'runtime','node.exe');
  if (!fs.existsSync(py)||!fs.existsSync(node)) throw Error('COMIC_OCR_BASE_REQUIRED');
  const dir=directory(root), stage=path.join(dir,'download-v'+version), ready=path.join(stage,'ready');
  const cache=path.join(stage,'archives'), tmp=path.join(stage,'tmp');
  await Promise.all([ready,cache,tmp].map(folder=>fs.promises.mkdir(folder,{recursive:true})));
  const signal=job.controller.signal;
  const env={...process.env,TEMP:tmp,TMP:tmp,TMPDIR:tmp,PIP_CONFIG_FILE:osNull()};
  const jobs=weights.map(item=>({item,base:ready})).concat(modules.map(item=>({item,base:cache})));
  const progress=new Map();
  job.total=jobs.reduce((size,{item})=>size+item.size,0);
  const track=(file,bytes)=>{progress.set(file,bytes);job.received=[...progress.values()].reduce((a,b)=>a+b,0);};
  for (let offset=0;offset<jobs.length;offset+=4) {
    const outcome=await Promise.allSettled(jobs.slice(offset,offset+4).map(async ({item,base})=>{
      signal.throwIfAborted();
      const dest=path.join(base,item.file);
      await fs.promises.mkdir(path.dirname(dest),{recursive:true});
      if (!await verified(dest,item)) {
        // Files an earlier version of the pack already holds are taken over, not downloaded again.
        const held=path.join(dir,'managed',item.file);
        if (base===ready&&await verified(held,item)) await fs.promises.copyFile(held,dest);
        else {
          try { await transfer(item,dest,signal,received=>track(item.file,received),download); }
          catch(error) {throw Error(`${item.file}: ${error.message}`,{cause:error});}
        }
      }
      track(item.file,item.size);
    }));
    const error=outcome.find(result=>result.status==='rejected');
    if (error) throw error.reason;
  }
  signal.throwIfAborted();
  job.stage='unpack';
  const cli={signal,env,windowsHide:true,timeout:12*60_000,maxBuffer:2*1024*1024};
  const tar=path.join(process.env.SystemRoot||'C:/Windows','System32','tar.exe');
  for (const item of modules) {
    const dest=path.join(ready,'node_modules',item.name);
    await fs.promises.mkdir(dest,{recursive:true});
    await command(tar,['-xzf',path.join(cache,item.file),'-C',dest,'--strip-components','1'],cli);
  }
  await require('./python-installer.cjs').ensurePip(py,root);
  const pylib=path.join(ready,'pylib');
  const probe="import sys; sys.path.insert(0,sys.argv[1]); import cv2, numpy, onnxruntime, PIL";
  let failure;
  for (const index of sources) {
    signal.throwIfAborted();
    try {
      await command(py,['-I','-m','pip','--isolated','install','--index-url',index,'--target',pylib,'--no-cache-dir',
        '--no-input','--disable-pip-version-check','--no-compile','--upgrade',...packages],cli);
      await command(py,['-I','-c',probe,pylib],cli);
      failure=null;
      break;
    } catch(error) {failure=error;}
  }
  if (failure) throw Error('COMIC_OCR_PYTHON_INSTALL_FAILED',{cause:failure});
  await command(node,['-e',"require(process.argv[1]).createWorker",path.join(ready,'node_modules','tesseract.js')],cli);
  signal.throwIfAborted();
  await fs.promises.writeFile(path.join(ready,`ready-${version}`),'');
  const target=path.join(dir,'managed'), backup=target+'.old-'+randomUUID();
  if (fs.existsSync(target)) await fs.promises.rename(target,backup);
  try { await fs.promises.rename(ready,target); }
  catch(error) { if (fs.existsSync(backup)) await fs.promises.rename(backup,target); throw error; }
  await Promise.all([backup,stage].map(folder=>fs.promises.rm(folder,{recursive:true,force:true}).catch(()=>{})));
}

const osNull=()=>process.platform==='win32'?'NUL':'/dev/null';
module.exports={installed,install,managedDirectory,weights,modules,packages};
