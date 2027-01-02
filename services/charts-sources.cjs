// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 作品榜里由本机直接读的公开榜单（charts.cjs 决定什么时候问、怎么存）。只读公开排行，不带库里的任何东西，也不带用户信息。
   每家都查过官方说明（2027-01-02）：
     Bangumi       api.bgm.tv/v0 的作品搜索，不用密钥，User-Agent 要写应用名和项目主页。总榜按它自己的排名；近一年按首播日期和收藏人数。
     AniList       graphql.anilist.co，非商业或月收入 150 美元以内免费，目前每分钟 30 次；不许批量搬数据，所以一天一次、只取前 50。
     MangaUpdates  api.mangaupdates.com/v1，公开、不用密钥；搜索每秒 2 次，要缓存、写明来源并链回作品页，不许批量搬库或拿去训练模型。
   没接的：TMDB、MyAnimeList（要密钥）；IMDb（数据文件只许个人非商业使用）；TVmaze（没有排行接口，也没有评分人数）；
   ErogameScape（没有公开接口，只有给人用的 SQL 页面）。各家分数各算各的，不合并。 */
const DAY=864e5,LIMIT=50,PAGE=20,TIMEOUT=10000;
const AGENT='ilynthn/MeguLit (https://github.com/ilynthn/MeguLit)';
const BANGUMI={
 manga:{type:1,meta:['漫画','系列'],platform:'漫画'},
 anime:{type:2,meta:['日本','TV'],platform:'TV'},
 jdrama:{type:6,meta:['日本','电视剧'],platform:'日剧'},
 usdrama:{type:6,meta:['美国','电视剧'],platform:'欧美剧'},
 film:{type:6,meta:['电影'],platform:'电影'}
};
const ANILIST={anime:{type:'ANIME',format:'TV',least:5000},manga:{type:'MANGA',format:'MANGA',least:3000},ln:{type:'MANGA',format:'NOVEL',least:1500}};
const ADULT=/R-?18|18禁|成人|アダルト|エロ|H漫|工口|官能/i;
const ADULT_GENRES=new Set(['Adult','Hentai','Smut']);
const str=(v,n)=>typeof v==='string'?v.replace(/[\x00-\x1f]+/g,' ').trim().slice(0,n):'';
const num=v=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):0;
const image=(v,host)=>{try{const u=new URL(String(v||'').replace(/^http:/,'https:'));return u.protocol==='https:'&&(u.hostname===host||u.hostname.endsWith('.'+host))?u.href:'';}catch{return '';}};
const places=[['ja',/日本/],['en',/美国|英国|加拿大|澳大利亚/],['ko',/韩国/],['zh',/中国|香港|台湾/],['fr',/法国/]];
const REGIONS=[['JP',/日本/],['US',/美国/],['GB',/英国/],['FR',/法国/],['DE',/德国/],['IT',/意大利/],['KR',/韩国/],['CN',/^中国(?:大陆)?$/],['HK',/香港/],['TW',/台湾/],['CA',/加拿大/],['AU',/澳大利亚/]];
/* 作品的语言：首页的语言分区合并后按它筛（chartsHTML 的 lang）；看不出来就空着，不猜 */
const langOf=(board,tags)=>board==='film'?(places.filter(([,re])=>tags.some(t=>re.test(t))).map(([k])=>k)[0]||''):board==='usdrama'?'en':'ja';
const ranked=list=>list.slice(0,LIMIT).map((x,i)=>({rank:i+1,...x}));

function bangumiItem(x,board){
 const title=str(x?.name,160);if(!title||!Number.isSafeInteger(x?.id)||x.platform!==BANGUMI[board].platform)return null;
 const tags=[...(Array.isArray(x.meta_tags)?x.meta_tags:[]),...(Array.isArray(x.tags)?x.tags.map(t=>t?.name):[])].map(String);
 return {id:'bgm:'+x.id,title,zh:str(x.name_cn,160),score:num(x.rating?.score),votes:num(x.rating?.total),fans:Object.values(x.collection||{}).reduce((n,v)=>n+num(v),0),
  year:Number(/^\d{4}/.exec(x.date||'')?.[0])||0,lang:langOf(board,tags),...(BANGUMI[board].type===1?{volumes:num(x.volumes)}:board==='film'?{regions:REGIONS.filter(([,re])=>(x.meta_tags||[]).some(t=>re.test(t))).map(([k])=>k).slice(0,2)}:{eps:num(x.total_episodes)||num(x.eps)}),img:image(x.images?.common,'lain.bgm.tv'),url:'https://bgm.tv/subject/'+x.id,...(x.nsfw===true||ADULT.test([title,...tags].join(' '))?{adult:true}:{})};
}
async function bangumi(root,board,recent,{fetcher,now}){
 const {routedFetch}=require('./novel/bangumi-network.cjs'),q=BANGUMI[board],day=ms=>new Date(ms+9*36e5).toISOString().slice(0,10),out=new Map();
 const filter={type:[q.type],meta_tags:q.meta,...(recent?{air_date:['>='+day(now-365*DAY),'<='+day(now)]}:{rank:['>0']})};
 const page=async offset=>{
  const r=await routedFetch(root,fetcher,`https://api.bgm.tv/v0/search/subjects?limit=${PAGE}&offset=${offset}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({keyword:'',sort:recent?'heat':'rank',filter})},{timeout:25000});
  if(!r.ok)throw Error('HTTP_'+r.status);
  const list=(await r.json())?.data;if(!Array.isArray(list))throw Error('SOURCE_ERROR');
  return list;
 };
 /* the search answers in two to six seconds a page: the first three are asked together, more only when rows were dropped */
 const take=list=>{for(const x of list){const one=bangumiItem(x,board);if(one&&!out.has(one.id))out.set(one.id,one);}return list.length===PAGE;};
 let more=(await Promise.all([0,PAGE,2*PAGE].map(page))).map(take).every(Boolean);
 for(let offset=3*PAGE;more&&offset<6*PAGE&&out.size<LIMIT;offset+=PAGE)more=take(await page(offset));
 return ranked([...out.values()]);
}
const ANILIST_QUERY=`query($n:Int,$type:MediaType,$format:MediaFormat,$least:Int){Page(page:1,perPage:$n){media(type:$type,format:$format,countryOfOrigin:"JP",isAdult:false,sort:SCORE_DESC,popularity_greater:$least){id title{native romaji} averageScore episodes volumes startDate{year} coverImage{large medium} stats{scoreDistribution{amount}}}}}`;
async function anilist(board,{fetcher}){
 const r=await fetcher('https://graphql.anilist.co',{method:'POST',redirect:'error',headers:{'content-type':'application/json',accept:'application/json','user-agent':'MeguLit'},body:JSON.stringify({query:ANILIST_QUERY,variables:{n:LIMIT,...ANILIST[board]}}),signal:AbortSignal.timeout(TIMEOUT)});
 if(!r.ok)throw Error('HTTP_'+r.status);
 const j=await r.json();if(Array.isArray(j?.errors)&&j.errors.length)throw Error('SOURCE_ERROR');
 return ranked((Array.isArray(j?.data?.Page?.media)?j.data.Page.media:[]).map(m=>({id:Number.isSafeInteger(m?.id)?'al:'+m.id:'',title:str(m?.title?.native||m?.title?.romaji,160),zh:'',score:Math.min(10,Math.round(num(m?.averageScore))/10),
  votes:(Array.isArray(m?.stats?.scoreDistribution)?m.stats.scoreDistribution:[]).reduce((n,d)=>n+num(d?.amount),0),year:Number.isInteger(m?.startDate?.year)?m.startDate.year:0,eps:num(m?.episodes),volumes:num(m?.volumes),lang:'ja',img:image(m?.coverImage?.large,'anilist.co')||image(m?.coverImage?.medium,'anilist.co'),url:`https://anilist.co/${board==='anime'?'anime':'manga'}/${m?.id}`})).filter(x=>x.id&&x.title&&x.score>0));
}
async function mangaupdates({fetcher}){
 const r=await fetcher('https://api.mangaupdates.com/v1/series/search',{method:'POST',redirect:'error',headers:{'content-type':'application/json',accept:'application/json','user-agent':AGENT},body:JSON.stringify({orderby:'rating',perpage:LIMIT,type:['Manga']}),signal:AbortSignal.timeout(TIMEOUT)});
 if(!r.ok)throw Error('HTTP_'+r.status);
 const list=(await r.json())?.results;if(!Array.isArray(list))throw Error('SOURCE_ERROR');
 return ranked(list.map(({record:x}={})=>({id:Number.isSafeInteger(x?.series_id)?'mu:'+x.series_id:'',title:str(x?.title,160),zh:'',score:num(x?.bayesian_rating),votes:num(x?.rating_votes),year:Number(/^\d{4}/.exec(x?.year||'')?.[0])||0,lang:'ja',
  img:image(x?.image?.url?.original,'mangaupdates.com'),url:String(x?.url||''),...((Array.isArray(x?.genres)?x.genres:[]).some(g=>ADULT_GENRES.has(g?.genre))?{adult:true}:{})})).filter(x=>x.id&&x.title&&x.score>0&&/^https:\/\/www\.mangaupdates\.com\/series\//.test(x.url)));
}
/* 这份榜是不是本机直接读的（其余的走 relay） */
const handles=(board,source)=>source==='anilist'||source==='mangaupdates'||source==='bangumi-year'||source==='bangumi'&&!!BANGUMI[board];
async function load(root,board,source,{fetcher=fetch,now=Date.now()}={}){
 return source==='anilist'?anilist(board,{fetcher}):source==='mangaupdates'?mangaupdates({fetcher}):bangumi(root,board,source==='bangumi-year',{fetcher,now});
}
module.exports={handles,load,BANGUMI,ANILIST,AGENT};
