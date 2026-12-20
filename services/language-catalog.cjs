// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const {language,base}=require('../core/study-languages.cjs');
const {archive,remotePath}=require('./remote-games/paths.cjs');
const volumes=require('./remote-games/volumes.cjs');
const sites=require('./source-config.cjs').current.indexes.filter(s=>!s.driver);
const tx=require('../core/launch-script-transaction.cjs');

function work({root,db,id},local){
 const row=db.prepare('SELECT * FROM games WHERE id=? AND removed_at IS NULL').get(id);
 if(!row?.executable||!path.isAbsolute(row.executable)||!/\.exe$/i.test(row.executable))return null;
 let original;
 try{original=JSON.parse(row.original||'{}')||{};}catch{return null;}
 const record=require('./game-detail.cjs').workIdentity(root,row,original);
 const appid=/^[1-9]\d{0,10}$/.test(record.appid)?String(record.appid):'';
 const vndbId=/^v[1-9]\d{0,8}$/.test(record.vndbId)?record.vndbId:'';
 if(!vndbId&&!appid)return null;
 // A user-edited game name, folder, executable, script text and local digest
 // are never sent to a site. Search only by public metadata or public ID.
 let title='';
 if(vndbId&&db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='vndb_works'").get())
  title=db.prepare('SELECT title FROM vndb_works WHERE vndb_id=? AND missing=0').get(vndbId)?.title||'';
 const query=typeof title==='string'&&title.length<=180&&!/[\\/\x00-\x1f]/.test(title)&&title.trim()||vndbId||appid;
 const edition=local.edition||'',engine=edition.split(':')[0];
 const release=/^r[1-9]\d+$/.test(original.vndbReleaseId)?original.vndbReleaseId:'';
 return {appid,vndbId,query,release,edition,engine,platform:'windows',
  key:tx.sha(JSON.stringify([id,vndbId,appid,release,edition,engine,'windows',path.resolve(row.executable)]))};
}

const labels=new Map([['zh-cn','zh-Hans'],['zh-tw','zh-Hant'],['jp','ja'],['kr','ko']]);
const langLabels=[
 [/简体中文|简中|簡體中文|simplified chinese/i,'zh-Hans'],[/繁體中文|繁体中文|繁中|traditional chinese/i,'zh-Hant'],
 [/日本語|日文|日语|\bJapanese\b/i,'ja'],[/한국어|韩语|韩文|\bKorean\b/i,'ko'],
 [/英语|英文|\bEnglish\b/i,'en'],[/法语|法文|\bFrench\b/i,'fr'],[/西班牙语|\bSpanish\b/i,'es']
];
function normalize(label){
 const v=String(label||'').trim();
 return langLabels.find(([pattern])=>pattern.test(v))?.[1]||
  labels.get(v.toLowerCase())||language(v);
}
function matchesLanguage(tag,codes){
 return codes.includes(tag)||tag===base(tag)&&codes.some(t=>base(t)===tag);
}
function evidence(game,wanted,row,patch){
 if(!game||!wanted||!row||typeof row.name!=='string')return null;
 if(row.dir&&!patch||!row.dir&&(!archive(row.name)||!volumes.visible(row)))return null;
 const tags=Array.isArray(row.tags)?row.tags:[];
 if(tags.some(t=>t.group==='type'&&['machine','machine_polishing','ai','crack','save','mod','fix','decensor','image'].includes(t.code)))return null;
 const platform=[row.platform].flat().filter(x=>typeof x==='string').join(' ');
 const label=[row.name,row.title,row.version,row.release,platform].filter(x=>typeof x==='string').join(' ');
 if(/(?:\b(?:Switch|NSW|PS[1-5PV]|PSP|Vita|Android|iOS|MacOS|Linux|Xbox|DLC|demo|trial|fan[ -]?disc|side[ -]?story)\b|外传|外傳|外伝|番外|体験版|试玩|移动版|安卓版|機翻|机翻)/i.test(label))return null;
 const hasSteam=/\bsteam(?:\s*app(?:id)?)?\b/i.test(label);
 const appids=[...new Set([row.appid,row.steamAppId,...Array.from(label.matchAll(/\b(?:steam(?:\s*app(?:id)?)?|app(?:\s*id)?)\s*[:=#\s-]+\s*(\d{2,11})\b/gi),m=>m[1])].filter(Boolean).map(String))];
 const ids=[...new Set([row.vndbId,...Array.from(label.matchAll(/(?:\bVNDB[:\s-]*|\[)(v[1-9]\d{0,8})\b(?!\.)/gi),m=>m[1].toLowerCase())].filter(Boolean))];
 if(appids.length>1||ids.length>1||appids.length&&appids[0]!==game.appid||ids.length&&game.vndbId&&ids[0]!==game.vndbId)return null;
 if(!(game.appid&&appids.includes(game.appid))&&!(game.vndbId&&ids.includes(game.vndbId)))return null;
 if(game.appid&&!appids.length&&!hasSteam||!game.appid&&hasSteam)return null;
 if(game.release&&row.releaseId!==game.release)return null;
 if(!/\b(?:win(?:dows)?(?:32|64)?|pc)\b/i.test(platform+' '+label)&&!/电脑版|電腦版/.test(label))return null;
 if(row.engine&&row.engine!==game.engine||row.edition&&row.edition!==game.edition)return null;
 if(game.engine!=='siglus'&&/\bsiglus(?:engine)?\b/i.test(label)||game.engine!=='rpgmaker'&&/\brpg\s*maker\b/i.test(label))return null;
 const explicit=[row.language].flat().concat(tags.filter(t=>t.group==='language').map(t=>t.code)).map(normalize).filter(Boolean);
 const marked=langLabels.filter(([pattern])=>pattern.test(label)).map(([,code])=>code);
 if(!matchesLanguage(wanted,explicit.length?explicit:marked)||marked.length&&!matchesLanguage(wanted,marked))return null;
 const kind=patch||/\bpatch\b|补丁|補丁/i.test(label)?'patch':'edition';
 return {source:kind,language:wanted};
}
function sources(){
 return sites.map(site=>({id:site.id,open:signal=>require('./remote-games/providers.cjs').provider({
  protocol:'site-index',address:'https://'+site.hosts[0]+site.root,auth:'none'},signal)}));
}
// Directory IDs may be reused for a different release. Bind the confirmation
// to what the catalog actually said about the resource, without persisting URLs.
function version(row){
 return tx.sha(JSON.stringify([row.name,row.title,row.dir,row.size,row.modified,row.version,row.platform,row.tags,
  row.appid,row.steamAppId,row.vndbId,row.language,row.release,row.releaseId,row.engine,row.edition]));
}
async function search(game,lang,catalogs=sources(),permitted=()=>true){
 const candidates=[],seen=new Set();
 let rejected=0,errors=0;
 for(const catalog of catalogs){
  if(!permitted())break;
  try{
   const signal=AbortSignal.timeout(15000),source=await catalog.open(signal);
   if(!permitted())break;
   let scanned=0;
   for await(const row of source.search('/',game.query)){
    if(++scanned>300)break;
    const hit=evidence(game,lang,row,!!source.patch);
    if(!hit){rejected++;continue;}
    const key=remotePath(row.path);
    if(seen.has(catalog.id+'\0'+key))continue;
    seen.add(catalog.id+'\0'+key);
    const size=Number.isSafeInteger(row.size)&&row.size>0?row.size:null;
    candidates.push({...hit,site:catalog.id,title:game.query,size,key,catalog,dir:!!row.dir,modified:row.modified,version:version(row)});
   }
  }catch{errors++;}
 }
 candidates.sort((a,b)=>Number(a.source==='edition')-Number(b.source==='edition')||(a.size??Infinity)-(b.size??Infinity));
 return {candidates:candidates.slice(0,20),errors,rejected};
}
async function files(candidate,signal){
 const source=await candidate.catalog.open(signal);
 let rows;
 if(candidate.dir||candidate.modified==null){
  let count=0,matched=false;
  for await(const row of source.search('/',candidate.title)){
   if(++count>300)break;
   if(remotePath(row.path)!==candidate.key)continue;
   if(matched||version(row)!==candidate.version)throw Error('SOURCE_CHANGED');
   matched=true;
  }
  if(!matched)throw Error('SOURCE_CHANGED');
 }
 if(candidate.dir){
  if(!source.patch)throw Error('SOURCE_CHANGED');
  rows=await Array.fromAsync(source.list(candidate.key));
  if(rows.length!==1)throw Error('SOURCE_AMBIGUOUS');
 }else{
  rows=await volumes.selection(source,candidate.key);
  const item=rows[0];
  if(item.path!==candidate.key||candidate.size!=null&&item.size!==candidate.size||
    candidate.modified!=null&&item.modified!==candidate.modified)throw Error('SOURCE_CHANGED');
 }
 if(!rows.length||rows.some(r=>r.dir)||!archive(rows[0].name))throw Error('SOURCE_FORMAT');
 const plan=await require('./remote-games/downloads.cjs').inventory(source,rows[0],signal,rows);
 return {source,files:plan.files.map(f=>f.item),total:plan.total};
}
module.exports={work,evidence,search,files,matchesLanguage};
