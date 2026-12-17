// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页推荐（web/home-discover.js）要的 The Seed 作品资料：评分、人数、年份、有没有中文版、类型和题材、是不是成人作品。
   只问 The Seed 里写着的公开 VNDB 作品号（core/profiles/seed.cjs），不发库里的任何东西；库里玩过什么、和哪部像，在页面里算；哪部已经在库里，用排行榜同一套对照（charts.cjs matchLibrary），给出 gameId。
   答案存在 data/config/seed-discover.json：30 天内算新的，旧的先拿来用、后台再问；问失败了 10 分钟内不再问。
   类型和题材的归类用 game-classification.cjs，和库的筛选同一张表；成人作品 = VNDB 的成人类标签评分 ≥ 1，或封面不是全年龄
   （seed-catalog.cjs 的 safe），设置里没打开成人内容时不返回。 */
const fs=require('node:fs'),path=require('node:path');
const {classify}=require('./game-classification.cjs');
const DAY=864e5,FRESH=30*DAY,RETRY=10*6e4,PAGE=100,TIMEOUT=8000;
const FIELDS='rating,votecount,released,languages,titles.lang,titles.title,tags.id,tags.rating,tags.spoiler,tags.category';
const VID=/^v\d{1,7}$/;
const cacheFile=root=>path.join(root,'data','config','seed-discover.json');
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function readCache(root){
 let v={};try{v=JSON.parse(fs.readFileSync(cacheFile(root),'utf8'));}catch{}
 const out={vn:{},failedAt:Number.isFinite(v?.failedAt)?v.failedAt:0};
 if(plain(v?.vn))for(const [id,e] of Object.entries(v.vn))if(VID.test(id)&&plain(e)&&Number.isFinite(e.at))out.vn[id]=e;
 return out;
}
function writeCache(root,value){const file=cacheFile(root),tmp=file+'.'+process.pid+'.tmp';fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(tmp,JSON.stringify(value));fs.renameSync(tmp,file);}
/* one VNDB answer, kept to what the page shows */
function clean(x){
 const tags=(Array.isArray(x?.tags)?x.tags:[]).filter(t=>plain(t)&&/^g\d+$/.test(String(t.id))).map(t=>({id:Number(String(t.id).slice(1)),rating:Number(t.rating)||0,spoiler:Number(t.spoiler)||0,adult:t.category==='ero'}));
 const zh=(Array.isArray(x?.titles)?x.titles:[]).find(t=>t?.lang==='zh-Hans')?.title;
 const languages=Array.isArray(x?.languages)?x.languages.map(String):[];
 return {rating:Number.isFinite(x?.rating)?Math.round(x.rating*10)/100:0,votes:Number.isFinite(x?.votecount)?x.votecount:0,year:Number(String(x?.released||'').slice(0,4))||0,
  zh:typeof zh==='string'?zh.slice(0,200):'',chinese:languages.some(l=>/^zh/.test(l)),adult:tags.some(t=>t.adult&&t.rating>=1),tags:tags.filter(t=>!t.adult).map(t=>[t.id,t.rating,t.spoiler])};
}
let pending=null;
async function refresh(root,ids,{fetch:fetcher,timeout=TIMEOUT,now}){
 if(pending)return pending;
 pending=(async()=>{
  const {queryVndb}=require('./seed-catalog.cjs');
  try{
   const got={};
   for(let i=0;i<ids.length;i+=PAGE){const part=ids.slice(i,i+PAGE);const j=await queryVndb({filters:part.length===1?['id','=',part[0]]:['or',...part.map(id=>['id','=',id])],fields:FIELDS,results:PAGE},{fetch:fetcher,timeout});
    for(const x of j.results)if(part.includes(x?.id))got[x.id]=clean(x);}
   const cache=readCache(root);for(const id of ids)cache.vn[id]=got[id]?{...got[id],at:now}:{miss:true,at:now};writeCache(root,cache);return true;
  }catch{const cache=readCache(root);cache.failedAt=now;try{writeCache(root,cache);}catch{}return false;}
 })().finally(()=>{pending=null;});
 return pending;
}
/* {works:[{vndb, slug, status, engine, title, alttitle, developers, zh, rating, votes, year, chinese, genres, themes, gameId?}], offline}
   The Seed 目录（seed-catalog.cjs catalog）给名字、开发商和封面能不能看；这里补上评分和类型。没有封面的、成人的不返回。 */
async function discover(root,{db=null,seeds,fetch:fetcher,timeout,now=Date.now(),wait=false}={}){
 const catalog=await require('./seed-catalog.cjs').catalog(root,{seeds,fetch:fetcher,timeout,now});
 const adultOk=require('./nsfw.cjs').enabled(root);
 const games=catalog.games.filter(g=>g.vndb&&(g.cover==='safe'||(adultOk&&g.cover==='nsfw')));
 const ids=[...new Set(games.map(g=>g.vndb))];
 let cache=readCache(root);
 const missing=ids.filter(id=>!cache.vn[id]),stale=ids.filter(id=>cache.vn[id]&&now-cache.vn[id].at>=FRESH);
 const resting=cache.failedAt>0&&now-cache.failedAt<RETRY;let offline=catalog.offline;
 if(missing.length&&!resting){offline=!(await refresh(root,[...missing,...stale],{fetch:fetcher,timeout,now}))||offline;cache=readCache(root);}
 else if(stale.length&&!resting){const p=refresh(root,stale,{fetch:fetcher,timeout,now});if(wait){await p;cache=readCache(root);}else p.catch(()=>{});}
 const seen=new Set(),works=[];
 for(const g of games){
  const v=cache.vn[g.vndb];if(seen.has(g.vndb)||!v||v.miss||(v.adult&&!adultOk))continue;seen.add(g.vndb);
  const tags=(v.tags||[]).map(([id,rating,spoiler])=>({id,rating,spoiler,adult:false}));
  works.push({vndb:g.vndb,slug:g.slug,status:g.status,engine:g.engine,title:g.title,alttitle:g.alttitle,developers:g.developers,zh:v.zh||'',rating:v.rating,votes:v.votes,year:v.year,chinese:v.chinese,...classify(tags)});
 }
 require('./charts.cjs').matchLibrary(works,db,'gal');
 return {works,offline};
}
/* 推荐卡的简介：和详情页同一套（core/library.cjs Synopses，VNDB、萌娘百科、Bangumi，按界面语言翻译），按作品号存成 seed:<vid> */
async function synopsis(root,id,{title='',alttitle='',locale='zh',synopses}={}){
 if(!VID.test(String(id)))return null;
 const {Synopses}=require('../core/library.cjs');
 synopses??=new Synopses({config:path.join(root,'data','config')});
 return await synopses.get({mediaId:'seed:'+id,titles:[alttitle,title].filter(Boolean),vndbId:id,lang:locale});
}
module.exports={discover,synopsis,clean,readCache,cacheFile};
