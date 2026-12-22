// SPDX-License-Identifier: GPL-3.0-or-later
import {trackIssue} from './issue-trackers.js';
/* The fault and stage lists and group() are services/yui.cjs's (validation/yui.test.cjs checks they match). */
/* the app's game-acquire reason codes (services/remote-games/failure.cjs), - for _; validation/yui-feedback.test.cjs keeps the two lists equal */
const DOWNLOAD_REASONS=['cancelled','disk-full','site-blocked','needs-proxy','password','volumes-missing','no-exe','network','corrupt','seven-zip','no-content','missing','unsafe-path','changed','not-japanese','engine-mismatch','release-mismatch','busy','incompatible','consent','limit','unknown'];
const LAUNCH_STEPS=['preflight','background-stop','launcher-start','locale-start','process-check','process-start','steam-launcher-wait','steam-restart-wait','window-wait','windows-features','windows-launch','other'];
const DOWNLOAD_STEPS=['checking','downloading','extracting','importing','other'];
export const faults=new Set(['instance-failed','runtime-unavailable','hot-reload-failed','desktop-failed','webview-failed','service-failed','service-timeout','service-disconnected','startup-failed','route-failed','frontend-error','frontend-rejection','frontend-rejection-service','frontend-rejection-abort','native-panic','document-timeout','reveal-timeout','game-hook-failed','game-hook-stopped','hook-components-missing',
 'game-launch-failed','game-launch-blocked','game-window-timeout','game-crashed','game-no-text',...DOWNLOAD_REASONS.map(r=>'download-'+r)]);
export const stages=new Set([...faults,'native-entry','process-start','runtime-ready','splash-start','webview-build-start','webview-built','service-start','service-replied','document','home-ready','content-painted','notice-open','notice-painted','notice-closed','hot-reload','first-window-ready','window-revealed','closed','service-home-start','service-home-done',
 'game-running',...LAUNCH_STEPS.map(s=>'launch-'+s),...DOWNLOAD_STEPS.map(s=>'download-'+s)]);
const PHASE={'native-entry':'boot','process-start':'boot','runtime-ready':'boot','splash-start':'boot','webview-build-start':'webview','webview-built':'webview','document':'webview',
 'service-start':'service','service-replied':'service','service-home-start':'service','service-home-done':'service','home-ready':'page','content-painted':'page','first-window-ready':'page','window-revealed':'page',
 'notice-open':'page','notice-painted':'page','notice-closed':'page','hot-reload':'page','closed':'closed','game-running':'game'};
/* 2026-12-12 the dedupe key (one GitHub issue each): it used to be the fault alone, so a frontend error while the page loaded
   and one long after it painted shared an issue, and every download failure would have been one. */
export function group(stage,previous){
 stage=String(stage||'');previous=String(previous||'');
 if(/^(?:game-(?:hook-failed|hook-stopped|no-text)|hook-components-missing)$/.test(stage))return stage;
 if(/^game-/.test(stage))return stage+':'+(/^launch-/.test(previous)?previous:'launch-other');
 if(/^download-/.test(stage))return stage+':'+(/^download-(?:checking|downloading|extracting|importing)$/.test(previous)?previous:'download-other');
 return stage+':'+(faults.has(previous)?'after-fault':PHASE[previous]||'other');
}
/* 2026-12-22 the name a group goes by in public GitHub issues (title, body, tracker line): the game-acquire faults and steps
   show as task-*, transfer for the step that moves the files. The group key in D1, the stage codes and the yui:<group>
   tracker id stay as they were; issues opened under the group key itself are still found by that marker. */
export function issueName(text){
 return String(text||'').replace(/(^|:)download-/g,'$1task-').replace(/(^|:)task-downloading$/,'$1task-transfer');
}
export async function yuiPost(request,env,{readJSON,fail,json,hit},ip,now){
 /* its own bucket (worker.js RATE.yui): a burst of failure reports never uses up the logs upload's 'diag' quota */
 if(!await hit(env,'yui',ip,now.getTime()))return fail('RATE_LIMITED',429);
 const {value:v,error}=await readJSON(request,512);
 if(error||!v||Object.keys(v).length!==4||typeof v.id!=='string'||!/^[a-f0-9]{64}$/.test(v.id)||!faults.has(v.stage)||!stages.has(v.previous)||!Number.isSafeInteger(v.ms)||v.ms<0||v.ms>86400000)return fail('INVALID_REPORT',400);
 await env.DB.prepare('INSERT INTO yui_events(id,stage,previous,ms,grp) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(v.id,v.stage,v.previous,v.ms,group(v.stage,v.previous)).run();
 return json({ok:true});
}
// A single D1 lease owns the GitHub write per group. On an ambiguous
// create response the next owner finds the marker before it attempts creation.
export async function syncYui(env){
 if(!env.DB||!env.GITHUB_TOKEN)return;
 const repo=env.GITHUB_REPO||'ilynthn/MeguLit';
 const gh=async(route,method='GET',body)=>{
  const r=await (env.fetch||fetch)('https://api.github.com/repos/'+repo+route,{method,headers:{authorization:'Bearer '+env.GITHUB_TOKEN,accept:'application/vnd.github+json','user-agent':'megulit-relay','content-type':'application/json'},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('YUI_GITHUB_'+r.status);return r.json();
 };
 const now=Date.now(),rows=await env.DB.prepare('SELECT grp FROM yui_groups WHERE synced<count AND lease<? LIMIT 12').bind(now).all();
 for(const {grp} of rows.results){
  const lease=Date.now()+120000;
  const row=await env.DB.prepare('UPDATE yui_groups SET lease=? WHERE grp=? AND lease<? AND synced<count RETURNING *').bind(lease,grp,Date.now()).first();
  if(!row)continue;
  const name=issueName(grp),markers=new Set(['<!-- megulit-yui:'+name+' -->','<!-- megulit-yui:'+grp+' -->']);
  const body='<!-- megulit-yui:'+name+' -->\nFailure: '+issueName(row.stage)+'\nGroup: '+name+'\nOccurrences: '+row.count+'\nLatest previous stage: '+issueName(row.previous)+'\nLatest elapsed time: '+row.ms+' ms';
  let number=row.issue;
  if(!number){
   for(let page=1;!number;page++){
    const items=await gh('/issues?state=all&labels=yui-report&per_page=100&page='+page);
    number=items.find(i=>!i.pull_request&&[...markers].some(m=>i.body?.startsWith(m)))?.number;
    if(items.length<100)break;
   }
  }
  if(number)await gh('/issues/'+number,'PATCH',{title:'[Yui] '+name,body});
  else number=(await gh('/issues','POST',{title:'[Yui] '+name,body,labels:['yui-report','diagnostics']})).number;
  if(!Number.isSafeInteger(number))throw Error('YUI_ISSUE_NUMBER');
  await env.DB.prepare('UPDATE yui_groups SET issue=?,synced=?,lease=0 WHERE grp=? AND lease=?').bind(number,row.count,grp,lease).run();
  /* 2026-11-26 a new failure group: listed in the [Yui] 汇总 tracker, its own issue closed (issue-trackers.js); the
     counts above keep going to the closed issue */
  if(!row.issue)await trackIssue(env,{id:'yui:'+grp,tracker:'yui-report',issue:number,name});
 }
}
