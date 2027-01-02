// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 社区「今日」（web/community-front.js）：
   - releases()：今天更新的动画（Bangumi 每日放送），和最近出的小说、漫画、日剧、美剧、电影（Bangumi 搜索）、游戏（首页同一份 VNDB 新作，home-feed.cjs）。
     都是应用已经在用的公开接口，只问「某一类最近出了什么」，不带库里的任何东西。结果存 data/cache/front-releases.json，
     FRESH 内直接用，连不上时用上次的。
   - libraryIndex()：库里在看在玩的作品，只在本机拿来和新闻标题、上面的作品名比对，不发出去。 */
const fs=require('node:fs'),path=require('node:path');
const {relayBase}=require('./relay-config.cjs');
const KINDS=['anime','jdrama','usdrama','film','novel','manga','game'];
const FRESH=6*36e5,RETRY=6e4,DAY=864e5,BACK=60,AHEAD=10;
/* back：往回看几天。美剧一季只有几部，多看一阵 */
const SEARCH={jdrama:{type:6,meta_tags:['日本','电视剧'],platform:'日剧'},usdrama:{type:6,meta_tags:['美国','电视剧'],platform:'欧美剧',back:180},film:{type:6,meta_tags:['电影'],platform:'电影'},novel:{type:1,tag:['轻小说']},manga:{type:1,tag:['漫画']}};
/* Bangumi 的 nsfw 标记漏得不少：书名、标签像成人向的也不要 */
const ADULT=/R-?18|18禁|成人|アダルト|デリヘル|エロ|H漫|工口|官能|凌辱|不倫|NTR|寝取|セフレ|ソープ/i;
const file=root=>path.join(root,'data','cache','front-releases.json');
const text=(v,n)=>typeof v==='string'?v.replace(/[\x00-\x1f]+/g,' ').trim().slice(0,n):'';
const cover=v=>{const u=String(v||'').replace(/^http:/,'https:');return /^https:\/\/lain\.bgm\.tv\/[\w./-]+\.(?:jpe?g|png|webp)$/i.test(u)?u:'';};
/* 日本的日期：放送表和发售日都按它算 */
const japan=now=>new Date(now+9*36e5);
const weekday=now=>japan(now).getUTCDay()||7;
const day=ms=>japan(ms).toISOString().slice(0,10);

function work(x,kind){
 const title=text(x?.name,160);if(!title||!Number.isSafeInteger(x?.id)||x.nsfw===true)return null;
 if(ADULT.test([title,x.name_cn,...(Array.isArray(x.tags)?x.tags.map(t=>t?.name):[])].join(' ')))return null;
 const image=cover(x.images?.common)||cover(x.images?.large);if(!image)return null;
 return {kind,id:'bgm:'+x.id,title,zh:text(x.name_cn,160),cover:image,date:text(x.air_date||x.date,10),url:'https://bgm.tv/subject/'+x.id,
  score:Number(x.rating?.score)||0,heat:Number(x.collection?.doing)||Number(x.rating?.total)||0,platform:text(x.platform,12)};
}
/* 七天的表整份存着，换了一天不用再问 */
const calendar=j=>(Array.isArray(j)?j:[]).flatMap(d=>(Array.isArray(d?.items)?d.items:[]).map(x=>{const w=work(x,'anime');return w&&{...w,weekday:Number(d?.weekday?.id)||0};})).filter(Boolean);

async function ask(root,kind,now,fetcher){
 const {routedFetch}=require('./novel/bangumi-network.cjs');
 const json=async(url,init)=>{const r=await routedFetch(root,fetcher,url,init,init?{timeout:15000}:{});if(!r.ok)throw Error('BANGUMI_HTTP_'+r.status);return r.json();};
 if(kind==='anime')return calendar(await json('https://api.bgm.tv/calendar'));
 const q=SEARCH[kind],body=JSON.stringify({keyword:'',sort:'heat',filter:{type:[q.type],...(q.tag?{tag:q.tag}:{meta_tags:q.meta_tags}),air_date:['>='+day(now-(q.back||BACK)*DAY),'<='+day(now+AHEAD*DAY)],nsfw:false}});
 const list=(await json('https://api.bgm.tv/v0/search/subjects?limit=40',{method:'POST',headers:{'content-type':'application/json'},body})).data;
 return (Array.isArray(list)?list:[]).filter(x=>!q.platform||x?.platform===q.platform).map(x=>work(x,kind)).filter(Boolean).slice(0,24);
}
function read(root){try{const v=JSON.parse(fs.readFileSync(file(root),'utf8'));return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}}
function write(root,kind,entry){const f=file(root);try{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f+'.tmp',JSON.stringify({...read(root),[kind]:entry}));fs.renameSync(f+'.tmp',f);}catch{}}

async function releases(root,db,{kind,force=false}={},{fetch:fetcher=fetch,env=process.env,now=Date.now()}={}){
 if(!KINDS.includes(kind))throw Error('INVALID_KIND');
 if(kind==='game'){
  const r=await require('./home-feed.cjs').feed(root,{db,retry:force,fetch:fetcher});
  const items=r.fresh.filter(w=>w.cover).slice(0,24).map(w=>({kind,id:w.vndb,title:w.title,zh:w.zh,cover:w.cover,date:w.released,url:'https://vndb.org/'+w.vndb,score:w.rating,heat:w.votes,platform:'',...(w.gameId?{mine:{kind:'game',id:w.gameId}}:{})}));
  return {kind,items,state:items.length?'ok':r.offline?'error':'empty'};
 }
 const saved=read(root)[kind],online=env.MEGULIT_OFFLINE!=='1'&&!!relayBase(root,env);
 let items=Array.isArray(saved?.items)?saved.items:null,state=items?'ok':'error';
 if(online&&(force||!items||!(now-saved.at<FRESH))&&(force||!(now-saved?.failedAt<RETRY)))
  try{items=await ask(root,kind,now,fetcher);state='ok';write(root,kind,{at:now,items});}
  catch{write(root,kind,{...(saved||{}),failedAt:now});if(items)state='stale';}
 if(!items)return {kind,items:[],state};
 const today=weekday(now),index=libraryIndex(db);
 const list=(kind==='anime'?items.filter(w=>w.weekday===today).sort((a,b)=>b.heat-a.heat):items).map(w=>{const mine=index.title(w.title)||index.title(w.zh);return mine?{...w,mine}:w;});
 return {kind,items:[...list.filter(w=>w.mine),...list.filter(w=>!w.mine)].slice(0,24),state:list.length?state:state==='ok'?'empty':state};
}

/* ---- 和库里的作品比对（只在本机） ------------------------------------------------------------------------------ */
const fold=v=>String(v||'').normalize('NFKC').toLowerCase();
const norm=v=>fold(v).replace(/[\s\p{P}\p{S}]+/gu,'');
/* 「〜 第1巻」「〜 (10)」「〜 Season 2」指的是同一部作品 */
const series=v=>fold(v).replace(/\s*(?:第\s*[\d一二三四五六七八九十]+\s*[巻卷話话集部期季]|\(\s*\d+\s*\)|season\s*\d+|vol\.?\s*\d+|[\s　]\d{1,3}[巻卷]?)\s*.*$/u,'').trim();
const quoted=v=>[...fold(v).matchAll(/[「『“"《【]([^」』”"》】]+)[」』”"》】]/gu)].map(m=>norm(series(m[1])));
const escape=v=>v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function libraryIndex(db){
 const works=new Map(),add=(names,mine)=>{for(const n of names){const s=series(n),k=norm(s);if(k.length>1&&!works.has(k))works.set(k,{...mine,name:text(names[0],80),ascii:/^[\x20-\x7e]+$/.test(s)?new RegExp('(?<![a-z0-9])'+s.split(/[^a-z0-9]+/).filter(Boolean).map(escape).join('[^a-z0-9]*')+'(?![a-z0-9])'):null});}};
 const all=sql=>{try{return db?db.prepare(sql).all():[];}catch{return [];}},json=v=>{try{return JSON.parse(v||'{}')||{};}catch{return {};}};
 /* 看完、玩完和弃了的不算「在看在玩」 */
 const left=new Set(all("SELECT item_id FROM library_item_statuses WHERE status IN ('finished','dropped')").map(r=>r.item_id));
 for(const r of all('SELECT id,title,original FROM games WHERE removed_at IS NULL AND hidden_at IS NULL')){if(left.has('game:'+r.id))continue;const o=json(r.original);
  add([r.title,o.vndbTitle,...(Array.isArray(o.titleAliases)?o.titleAliases:[]),...(Array.isArray(o.library?.names)?o.library.names:[])],{kind:'game',id:r.id});}
 for(const r of all("SELECT id,title,original FROM novels WHERE status='active' AND source!='hosted-preview' ORDER BY COALESCE(last_opened_at,added_at) DESC")){if(left.has('book:'+r.id))continue;const o=json(r.original);
  add([r.title,o.originalTitle,...(Array.isArray(o.aliases)?o.aliases:[])].filter(v=>typeof v==='string'),{kind:'book',id:r.id});}
 for(const r of all('SELECT id,title,original FROM video_works WHERE removed_at IS NULL AND listed=1'))if(!left.has('book:video:'+r.id))add([r.title,r.original],{kind:'video',id:r.id});
 const give=w=>({kind:w.kind,id:w.id,name:w.name});
 return {
  size:works.size,
  /* 作品名对作品名：整个一样才算 */
  title(v){const w=works.get(norm(series(v)));return w?give(w):null;},
  /* 新闻标题：引号里就是作品名，或者名字够长、整个出现在标题里。「こころ」这种短词只认引号 */
  news(v){
   for(const q of quoted(v)){const w=works.get(q);if(w)return give(w);}
   const line=fold(v),flat=norm(v);
   for(const [k,w] of works)if(w.ascii?k.length>=8&&w.ascii.test(line):k.length>=5&&flat.includes(k))return give(w);
   return null;
  }
 };
}
module.exports={releases,libraryIndex,calendar,KINDS,weekday};
