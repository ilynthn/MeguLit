// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {execFile}=require('node:child_process');
const {client}=require('./remote-connections.cjs');
const endpoint='https://dl.megulit.com/japanese-data.json';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function validate(data) {
  if (data?.version!==1 || !Array.isArray(data.packages) || data.packages.length>5000) throw Error('JP_CATALOG_FORMAT');
  for (const p of data.packages) {
    if (!p || typeof p.vndbId!=='string' || !/^v[1-9]\d{0,8}$/.test(p.vndbId) || !sha(p.exeSha256) || !sha(p.sha256) ||
        !Number.isSafeInteger(p.size) || p.size<=0 || !['patch','langpack','original-data'].includes(p.kind) ||
        !['zip','7z','rar'].includes(p.format) || ![p.engine,p.release].every(v=>typeof v==='string'&&v.length&&v.length<=150) ||
        !Array.isArray(p.urls) || !p.urls.length || p.urls.length>5) throw Error('JP_CATALOG_FORMAT');
    for (const raw of p.urls) {
      if (typeof raw!=='string') throw Error('JP_CATALOG_URL');
      const url=new URL(raw);
      if (url.protocol!=='https:' || url.username || url.password || url.port || url.hash || url.search || url.href.length>2048 ||
          !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)) throw Error('JP_CATALOG_URL');
    }
  }
  return {version:1,packages:data.packages.map(({vndbId,exeSha256,sha256,size,kind,format,engine,release,urls})=>
    ({vndbId,exeSha256,sha256,size,kind,format,engine,release,urls}))};
}
async function load(root,network=client({address:endpoint,auth:'none'}),now=Date.now()) {
  const file=path.join(root,'cache','japanese-data.json');
  try {
    const cached=JSON.parse(fs.readFileSync(file,'utf8'));
    if (now>=cached.at && now-cached.at<6*3600000) return {from:'cache',...validate(cached.data)};
  } catch {}
  try {
    const reply=await network.request(endpoint,{max:2*1024**2,signal:AbortSignal.timeout(8000),headers:{'User-Agent':'MeguLit/1.0'}});
    const data=validate(JSON.parse(reply.bytes));
    try {
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file+'.tmp',JSON.stringify({at:now,data})); fs.renameSync(file+'.tmp',file);
    } catch {}
    return {from:'mirror',...data};
  } catch { return {from:'builtin',...validate(require('./japanese-data.json'))}; }
}
// Only a local operator can configure a command. Neither the UI, a site nor the downloaded manifest can supply it.
async function agent(root,{title,vndbId,release}) {
  const file=path.join(root,'data','config','japanese-agent.json');
  if (!fs.existsSync(file)) return [];
  const {enabled,command,args=[]}=JSON.parse(fs.readFileSync(file,'utf8'));
  if (enabled!==true) return [];
  if (typeof command!=='string'||!path.isAbsolute(command)||command.startsWith('\\\\')||!Array.isArray(args)||!args.every(a=>typeof a==='string')) throw Error('JP_AGENT_CONFIG');
  const result=await new Promise((resolve,reject)=>{
    const child=execFile(command,args,{windowsHide:true,shell:false,timeout:10000,maxBuffer:256*1024},
      (err,stdout)=>err?reject(Error('JP_AGENT_FAILED')):resolve(stdout));
    child.stdin.on('error',()=>{}); child.stdin.end(JSON.stringify({title,vndbId,release})+'\n');
  });
  return validate(JSON.parse(result)).packages.slice(0,20);
}
module.exports={validate,load,agent,endpoint};
