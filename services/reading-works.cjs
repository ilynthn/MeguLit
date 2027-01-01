// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「大家在读」的作品认到 VNDB 的哪一部：阅读榜只给作品名，这里按名字（一字不差才算）问出作品号、封面、中文名和有没有全年龄版。
   只问榜上公开的作品名，不带库里的东西。结果存 data/cache/reading-works.json，认到的留 30 天，没认到的 3 天后再问。
   没开「显示成人向」时，只有成人版的作品标 adult，页面不列它（和首页同一条规矩，home-feed.cjs ALL_AGES）；封面只用 VNDB 评为安全的。 */
const fs=require('node:fs'),path=require('node:path');
const DAY=864e5,KEEP=30*DAY,MISS=3*DAY,COOL=6e5,MAX=24,SEARCHES=3,BUDGET=2500;
const file=root=>path.join(root,'data','cache','reading-works.json');
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
const read=root=>{try{const v=JSON.parse(fs.readFileSync(file(root),'utf8'));return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}};
/* 过期的（认到的 30 天、没认到的 3 天）写回时去掉，最多留 LIMIT 部：榜上的作品一周一周换，只加不删的话这份文件一直变大 */
const LIMIT=500;
function write(root,value,now=Date.now()){const f=file(root),kept=Object.entries(value).filter(([,v])=>v&&now-v.at<(v.id?KEEP:MISS)).sort((a,b)=>b[1].at-a[1].at).slice(0,LIMIT);
 try{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f+'.tmp',JSON.stringify(Object.fromEntries(kept)));fs.renameSync(f+'.tmp',f);}catch{}}
const busy=new Map(),failed=new Map();
/* 先在本机认作品号：已适配目录（seed-catalog.cjs）存过几百部的名字。认不出的才按名字去搜，一次打开最多搜 SEARCHES 部：
   VNDB 按查询花的时间限量，名字搜索最费。搜失败了，已经认到作品号的照样存下来。 */
function localIds(root){
 const out=new Map();let vn={};try{vn=require('./seed-catalog.cjs').readCache(root).vn;}catch{}
 for(const [id,v] of Object.entries(vn))if(!v.miss)for(const t of [v.alttitle,v.title]){const k=norm(t);if(k&&!out.has(k))out.set(k,id);}
 return out;
}
async function ask(root,titles,{fetcher,now}){
 const {queryVndb}=require('./seed-catalog.cjs'),opts={fetch:fetcher,timeout:8000},any=list=>list.length===1?list[0]:['or',...list];
 const local=localIds(root),ids=new Map(),miss=[];let error=null,searched=0;
 for(const t of titles){const id=local.get(norm(t));if(id)ids.set(t,id);}
 const keep=async()=>{
  const list=[...new Set(ids.values())],each=any(list.map(id=>['id','=',id]));if(!list.length)return;
  const found=new Map((await queryVndb({filters:each,fields:'title,titles.lang,titles.title,image.url,image.sexual,image.violence',results:100},opts)).results.map(x=>[x.id,x]));
  const open=new Set((await queryVndb({filters:['and',each,['release','=',['minage','<',18]]],fields:'title',results:100},opts)).results.map(x=>x.id));
  const saved=read(root);
  for(const [t,id] of ids){const x=found.get(id);if(x)saved[norm(t)]={at:now,id,zh:(x.titles||[]).find(v=>v.lang==='zh-Hans')?.title||'',cover:x.image&&x.image.sexual===0&&x.image.violence===0?x.image.url:'',adult:!open.has(id)};}
  write(root,saved,now);ids.clear();
 };
 await keep();
 for(const t of titles){if(local.has(norm(t))||searched>=SEARCHES)continue;searched++;
  try{const hit=(await queryVndb({filters:['search','=',t],fields:'title,alttitle,titles.title',results:10},opts)).results.find(x=>[x.alttitle,x.title,...(x.titles||[]).map(v=>v.title)].some(v=>norm(v)===norm(t)));if(hit)ids.set(t,hit.id);else miss.push(t);}
  catch(e){error=e;break;}}
 if(miss.length){const saved=read(root);for(const t of miss)saved[norm(t)]={at:now};write(root,saved,now);}
 await keep();if(error)throw error;
}
/* games：阅读榜的作品，已经带上库里和榜单缓存里有的封面。到时间没问完就先给现有的，下次打开就有 */
async function fill(root,games,{fetch:fetcher=fetch,env=process.env,now=Date.now()}={}){
 const adultOk=require('./nsfw.cjs').enabled(root),online=env.MEGULIT_OFFLINE!=='1'&&!!require('./relay-config.cjs').relayBase(root,env);
 const job=(async()=>{
  const saved=read(root),ask1=games.slice(0,MAX).filter(g=>!(g.gameId&&g.cover)).sort((a,b)=>!!a.cover-!!b.cover).map(g=>g.title).filter(t=>{const v=saved[norm(t)];return norm(t).length>1&&!(v&&now-v.at<(v.id?KEEP:MISS));});
  if(online&&ask1.length&&!(now-failed.get(root)<COOL)){if(!busy.has(root))busy.set(root,ask(root,ask1,{fetcher,now}).catch(()=>{failed.set(root,now);}).finally(()=>busy.delete(root)));await busy.get(root);}
 })();
 const wait=(p,ms)=>{let timer;return Promise.race([p,new Promise(r=>{timer=setTimeout(r,ms);timer.unref?.();})]).finally(()=>clearTimeout(timer));};
 await wait(job,BUDGET);
 const saved=read(root),out=games.map(g=>{const v=saved[norm(g.title)];return v?.id?{...g,vndb:v.id,zh:g.zh||(v.zh&&norm(v.zh)!==norm(g.title)?v.zh:''),...(v.adult&&!adultOk&&!g.gameId?{adult:true,cover:''}:{})}:g;});
 if(online)await wait(Promise.all(out.slice(0,MAX).map(async g=>{const url=saved[norm(g.title)]?.cover;if(g.cover||g.adult||!url)return;const src=await require('./home-feed.cjs').image(root,url,{fetch:fetcher}).catch(()=>'');if(src)g.cover=src;})),BUDGET);
 return out.map(g=>({...g}));
}
module.exports={fill};
