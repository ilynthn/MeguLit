// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// stdout is one JSON document. Only --pick starts a transfer. Repeating it resumes the same archive in --out.
const path=require('node:path');
const {parseArgs}=require('node:util');
const {provider}=require('../services/remote-games/providers.cjs');
const {searchSource}=require('../services/remote-games/search.cjs');
const {Downloads}=require('../services/remote-games/downloads.cjs');
const {failure}=require('../services/remote-games/failure.cjs');
const usage='node tools/site-index-fetch.cjs <关键词> [--pick N] [--original|--any] --out <目录> [--accept-disclaimer]';
async function consent() {
  if (!process.stdin.isTTY) return false;
  const rl=require('node:readline/promises').createInterface({input:process.stdin,output:process.stderr});
  try { return (await rl.question('MEGULIT_SOURCE_URL 指向的是第三方网站，与 MeguLit 无关。请确认有权下载所选内容。输入 YES 继续 > ')).trim()==='YES'; }
  finally { rl.close(); }
}
async function run(args,open=provider) {
  let parsed;
  try {
    parsed=parseArgs({args,allowPositionals:true,options:{pick:{type:'string'},out:{type:'string'},original:{type:'boolean'},
      any:{type:'boolean'},'accept-disclaimer':{type:'boolean'}}});
  } catch { return {ok:false,reasonCode:'usage',detail:usage}; }
  const {values:v,positionals}=parsed,query=positionals[0]?.trim();
  if (positionals.length!==1 || !query || query.length>300 || v.original&&v.any ||
      v.pick!==undefined && (!/^[1-9]\d*$/.test(v.pick)||!v.out)) return {ok:false,reasonCode:'usage',detail:usage};
  if (!v['accept-disclaimer']&&!await consent()) return {ok:false,reasonCode:'consent',detail:'请先确认第三方站点声明，非交互模式请显式传入 --accept-disclaimer'};
  // the state folder of this tool's transfers: repeating --pick with the same --out resumes from it
  const out=path.resolve(v.out||'.'),root=path.join(out,'.megulit-site-index');
  const config={protocol:'site-index',address:process.env.MEGULIT_SOURCE_URL,auth:'none'};
  try {
    const source=await open(config,AbortSignal.timeout(20000));
    // original = the reader tags the row as the Japanese original (site-index.cjs tags)
    const original=row=>row.tags.some(t=>t.kind==='original');
    const items=(await searchSource(source,source.site,query))
      .filter(row=>!v.original||original(row))
      .map((row,i)=>({...row,pick:i+1,original:original(row)}));
    if (!v.pick) return {ok:true,items};
    const selected=items[Number(v.pick)-1];
    if (!selected) return {ok:false,reasonCode:'missing',detail:'没有对应的版本序号',items};
    const jobs=new Downloads(root,(_,signal)=>open(config,signal),undefined,{extractOnly:true});
    jobs.setDestination(out);
    const job=jobs.start(source.site,selected.path);
    const stop=()=>void jobs.action(job.id,'cancel');
    process.once('SIGINT',stop);
    try {
      if (['paused','error'].includes(job.status)) await jobs.action(job.id,'resume');
      while (jobs.running) await jobs.running.done;
      const result=jobs.state().jobs.find(j=>j.id===job.id);
      return {ok:result.status==='done',selected,...result};
    } finally { process.removeListener('SIGINT',stop); }
  } catch(e) { return {ok:false,...failure(root,e)}; }
}
if (require.main===module) run(process.argv.slice(2)).then(result=>{
  process.stdout.write(JSON.stringify(result)+'\n');
  if (!result.ok) process.exitCode=1;
});
module.exports={run};
