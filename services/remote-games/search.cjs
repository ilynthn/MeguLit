// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {randomUUID}=require('node:crypto');
const connections=require('../remote-connections.cjs');
const {archive,remotePath}=require('./paths.cjs');
const {selection,title,volume,visible}=require('./volumes.cjs');
const {failure}=require('./failure.cjs');
const {parse}=require('./release-name.cjs');
/* \{original\} \{translated\}: the words the local lists add (release-marks.cjs) */
const marks=require('../release-marks.cjs');
const {norm}=require('../../core/library.cjs');

function identities(root) {
  const lookup=new Map(),db=require('../store.cjs').openStore(root);
  try {
    for (const row of db.prepare('SELECT * FROM games WHERE removed_at IS NULL AND hidden_at IS NULL').all()) {
      let original;
      try { original=JSON.parse(row.original||'{}'); } catch { continue; }
      const vndbId=require('../game-metadata.cjs').workId(root,row,original);
      const id={workId:vndbId||'game:'+row.id,vndbId:vndbId||null};
      for (const name of [row.title,...(original.titleAliases||[]),...(original.library?.names||[])]) {
        const key=norm(String(name));
        if (key) lookup.set(key,lookup.has(key)&&lookup.get(key)?.workId!==id.workId?null:id);
      }
    }
  } finally { db.close(); }
  return lookup;
}
function describe(source,libraryId,row,lookup) {
  const name=row.title||title(row.name),url=source.urlFor(row.path);
  const version=[...row.name.matchAll(marks.pattern(/\{translated\}|\{original\}|汉化|漢化|中文|原版|日文|Steam|(?:^|\W)DL\b|补丁|patch|HD版|v\d+(?:\.\d+)+/gi))].map(m=>m[0].replace(/^\W(?=DL)/i,''));
  /* the section the site files this under (the index reader's tags: kind 'original' or 'translated', site-index.cjs) */
  const kind=row.tags?.find(t=>t.kind)?.kind;
  /* Japanese original or Chinese edition, year, platform and edition from the file name: release-name.cjs, the one set of rules */
  /* the site's own title names the work when it gives one; the file name still tells the labels */
  /* Native indexes already know their own language and may deliberately leave it unknown. Do not replace that with title inference. */
  const release=parse(row.name,{folder:String(row.path||'').split('/').at(-2)||undefined,inferLanguage:false});
  if (row.title) Object.assign(release,{title:row.title,keys:parse(row.title).keys});
  const language=row.language||(release.language==='translated'?'zh':release.language==='original'||/原版/.test(row.name)?'ja':
    kind==='original'?'ja':kind==='translated'?'zh':null);
  if (language==='zh'||language==='ja') release.language=language==='zh'?'translated':'original';
  const v=volume(row.name);
  return {site:source.site,libraryId,path:row.path,title:name,version:row.version||version.join(' ') || row.name,
    language,tags:row.tags||[],platform:row.platform||[],size:row.size,volumes:v&&!v.end?{type:v.type,index:v.index}:null,
    cover:row.cover||null,sourceUrl:url,release,vndbId:null,workId:null,...(row.vndbId?{vndbId:row.vndbId,workId:row.vndbId}:lookup.get(norm(name)))};
}
async function detail(service,libraryId,key) {
  const config=service.config(libraryId);
  if (config.protocol!=='site-index') throw connections.error('ADDRESS');
  const source=await service.open(config,AbortSignal.timeout(15000));
  const rows=source.patch && /^\/\d+$/.test(key)?await Array.fromAsync(source.list(key)):await selection(source,remotePath(key));
  if (!rows.length||rows[0].dir) throw connections.error('FORMAT');
  const files=rows.map(({path,name,size})=>({path,name,size}));
  const info=describe(source,libraryId,rows[0],identities(service.root));
  return {...info,files,description:rows[0].name,size:files.every(f=>f.size!=null)?files.reduce((n,r)=>n+r.size,0):null,
    volumes:files.length>1&&!source.patch?{type:volume(files[0].name).type,count:files.length}:info.volumes};
}
async function searchSource(source,id,query,lookup=new Map()) {
  const items=[];
  for await (const row of source.search('/',query)) {
    if (source.patch || !row.dir && visible(row) && archive(row.name)) items.push(describe(source,id,row,lookup));
    if (items.length>=300) break;
  }
  return items;
}
async function search(service,request) {
  const sessions=service.searches??=new Map();
  for (const [key,s] of sessions) if (Date.now()-s.at>60000) sessions.delete(key);
  const cursor=request.cursor||randomUUID();
  let session=sessions.get(cursor);
  if (!session) {
    if (request.cursor) throw connections.error('EXPIRED');
    const query=String(request.query||'').trim().slice(0,300);
    if (!query) throw connections.error('FORMAT');
    const libraries=service.libraries().filter(entry=>entry.protocol==='site-index');
    if (!libraries.length) return {items:[],errors:[],done:true,cursor:null};
    if (service.sites?.accepted()!==true) throw connections.error('CONSENT');
    if (sessions.size>=8) throw connections.error('LIMIT');
    const lookup=identities(service.root);
    session={pending:new Map(),at:Date.now()}; sessions.set(cursor,session);
    for (const {id} of libraries) {
      const signal=AbortSignal.timeout(12000);
      const run=async()=>{
        const source=await service.open(service.config(id),signal);
        return {id,items:await searchSource(source,id,query,lookup),errors:[]};
      };
      const timeout=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(connections.error('NETWORK')),{once:true}));
      session.pending.set(id,Promise.race([run(),timeout]).catch(e=>({id,items:[],errors:[{libraryId:id,...failure(service.root,e)}]})));
    }
  }
  if (session.busy) throw connections.error('EXPIRED');
  session.busy=true;
  try {
    const {id,items,errors}=await Promise.race(session.pending.values());
    session.pending.delete(id);
    const done=session.pending.size===0;
    if (done) sessions.delete(cursor);
    if (service.sites?.accepted()!==true) throw connections.error('CONSENT');
    return {items,errors,done,cursor:done?null:cursor};
  } finally { session.busy=false; }
}
module.exports={search,detail,searchSource};
