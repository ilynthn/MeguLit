// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页的内容（web/home-discover.js）：联网取 VNDB 和 Bangumi 的公开数据，不发库里的任何东西。
   先问中转（relay/src/home-feed.js：GET /api/home/feed、/api/home/feed?tags=、/api/home/manga、/api/home/img），
   中转在服务端筛好成人内容、缓存 12 小时；问不到时本机直连 VNDB 和 Bangumi，筛法相同。打开了成人内容的用户直接直连（中转只给全年龄）。
   - VNDB：近期热门（一年半内发行，按评分人数）、新作（半年内发行，按发行日）、好评如潮（评分人数过千，按评分）、
     某几种类型的高分作品（首页「因为你玩过 X」和「按类型浏览」）。只要日文原作。
   - Bangumi：漫画（按排名，只要整部作品，不要单卷）。小说用排行榜的轻小说榜（charts.cjs，已在中转上）。
   成人作品：设置里没打开成人内容时，只要出过全年龄版（有一个发行版 minage < 18）的作品，再逐部看 VNDB 的成人类标签（评分 ≥ 1 就算），
   查不到年龄的不要；Bangumi 只要 nsfw 为 false 的。
   推荐位要横版图：只用 VNDB 截图里色情和暴力评分都是 0 的，封面也一样；没有合格图的作品不进推荐位。
   哪部在 The Seed 里（MeguLit 已适配）、哪部已经在库里，在这里标上。
   结果存在 data/cache/home-feed.json，12 小时内直接用，旧的先给、后台再问；问失败了 10 分钟内不再问，
   一次都没问到过的（刚装好）只歇几秒，页面自己再来问；带 retry 来问的（页面的「再试一次」、网络恢复）不歇，马上问。
   漫画分区只问漫画（manga）：Bangumi 连得上就有，不受 VNDB 连不连得上影响；和 VNDB 一起取时漫画没取到，也在这里单独补。
   联网功能关着（没有中转地址，MEGULIT_RELAY_BASE=off 或 MEGULIT_OFFLINE=1，测试就是这样）时不联网，只用存下来的。
   图片走 image()：只取 VNDB 和 Bangumi 的图床，存进 data/cache/home-feed-img，给页面 data: 地址（应用的 CSP 只许本地和 data:）。 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {classify,GENRES,THEMES}=require('./game-classification.cjs');
const {relayBase}=require('./relay-config.cjs');
const HOUR=36e5,DAY=24*HOUR,FRESH=12*HOUR,RETRY=10*6e4,RETRY_EMPTY=2000,TIMEOUT=10000,MAX_IMAGE=4*1024*1024;
const BGM='https://api.bgm.tv/v0/subjects',BGM_AGENT='MeguLit/1.0 (+https://github.com/ilynthn/MeguLit)';
const IMAGE_HOSTS=new Set(['t.vndb.org','lain.bgm.tv']);
const FIELDS='title,alttitle,titles.lang,titles.title,released,rating,votecount,languages,developers.name,developers.original,'+
 'image.url,image.sexual,image.violence,screenshots.url,screenshots.thumbnail,screenshots.sexual,screenshots.violence,screenshots.dims,screenshots.release.languages.lang,'+
 'tags.id,tags.rating,tags.spoiler,tags.category';
const cacheFile=root=>path.join(root,'data','cache','home-feed.json');
const imageDir=root=>path.join(root,'data','cache','home-feed-img');
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const day=ms=>new Date(ms).toISOString().slice(0,10);
const clean0=img=>plain(img)&&img.sexual===0&&img.violence===0;
/* 封面按 VNDB 自己的「安全」档：评分是投票的平均值（0–2），不超过 0.4。要求正好 0 时，十几个人里有一个投了「有点性感」，
   全年龄作品的封面就空着（うみねこのなく頃に散 是 0.07）。截图照旧要正好 0，张数多，挑得出来 */
const safeCover=img=>plain(img)&&!!img.url&&[img.sexual,img.violence].every(v=>typeof v==='number'&&v>=0&&v<=.4);

function readCache(root){let v={};try{v=JSON.parse(fs.readFileSync(cacheFile(root),'utf8'));}catch{}return plain(v)?v:{};}
function writeCache(root,value){const file=cacheFile(root),tmp=file+'.'+process.pid+'.tmp';fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(tmp,JSON.stringify(value));fs.renameSync(tmp,file);}

/* 一部 VNDB 作品，留下页面要的；成人作品返回 null */
function work(x,{adultOk=false}={}){
 if(!plain(x)||!/^v\d+$/.test(String(x.id)))return null;
 const tags=(Array.isArray(x.tags)?x.tags:[]).filter(plain);
 if(!adultOk&&tags.some(t=>t.category==='ero'&&Number(t.rating)>=1))return null;
 const candidates=(Array.isArray(x.screenshots)?x.screenshots:[]).filter(s=>clean0(s)&&Array.isArray(s.dims)&&s.dims[0]>s.dims[1]&&s.url)
  .map(s=>{const languages=s.release?.languages?.map(l=>l.lang).filter(Boolean)||[];
   return {url:s.url,thumb:s.thumbnail||s.url,...(languages.length===1?{lang:languages[0]}:{})};});
 const shots=candidates.slice(0,6);
 /* Include a later single-language release when the default sample doesn't cover that UI language. */
 for(const lang of ['zh','en','ja']){const match=s=>s.lang?.split('-')[0]===lang;
  if(!shots.some(match)){const next=candidates.find(match);if(next)shots.push(next);}}
 const zh=(Array.isArray(x.titles)?x.titles:[]).find(t=>t?.lang==='zh-Hans')?.title||'';
 const dev=(Array.isArray(x.developers)?x.developers:[])[0]||{};
 const kinds=classify(tags.filter(t=>t.category!=='ero'&&/^g\d+$/.test(String(t.id))).map(t=>({id:Number(String(t.id).slice(1)),rating:Number(t.rating)||0,spoiler:Number(t.spoiler)||0,adult:false})));
 return {vndb:x.id,title:String(x.alttitle||x.title||''),latin:String(x.title||''),zh:String(zh),dev:String(dev.original||dev.name||''),devLatin:String(dev.name||dev.original||''),
  year:Number(String(x.released||'').slice(0,4))||0,released:String(x.released||''),rating:Number.isFinite(x.rating)?Math.round(x.rating*10)/100:0,votes:Number(x.votecount)||0,
  chinese:(Array.isArray(x.languages)?x.languages:[]).some(l=>/^zh/.test(l)),genres:kinds.genres,themes:kinds.themes,
  cover:safeCover(x.image)?x.image.url:'',shots,...(x.olang?{lang:String(x.olang).split('-')[0]}:{}),...(x.length_minutes>0?{minutes:Number(x.length_minutes)}:{})};
}
const ALL_AGES=['release','=',['minage','<',18]];
async function vndb(filters,sort,{fetch:fetcher,timeout=TIMEOUT,adultOk}={}){
 const {queryVndb}=require('./seed-catalog.cjs');
 if(!adultOk)filters=[...filters,ALL_AGES];
 const j=await queryVndb({filters,fields:FIELDS,sort,reverse:true,results:100},{fetch:fetcher,timeout});
 return j.results.map(x=>work(x,{adultOk})).filter(w=>w&&(w.cover||w.shots.length));
}
const genreTags=key=>(GENRES[key]||THEMES[key])?.tags||[];
const tagFilter=key=>{const tags=genreTags(key);return tags.length?['or',...tags.map(id=>['tag','=',['g'+id,0,1.8]])]:null;};
/* 中转给的是筛过的 VNDB 原样字段，这里照直连的结果一样整理 */
const works=list=>(Array.isArray(list)?list:[]).map(x=>work(x)).filter(w=>w&&(w.cover||w.shots.length));
/* 还没更新的中转只给评分正好是 0 的封面：空着的拿作品号直接问 VNDB 补上。首页在等，最多等两秒；问不到就空着，页面写作品名 */
async function fillCovers(list,{fetch:fetcher}={}){
 const bare=list.filter(w=>!w.cover),ids=[...new Set(bare.map(w=>w.vndb))].slice(0,100);if(!ids.length)return list;
 try{const any=ids.map(id=>['id','=',id]),{results}=await require('./seed-catalog.cjs').queryVndb({filters:any.length===1?any[0]:['or',...any],fields:'image.url,image.sexual,image.violence',results:100},{fetch:fetcher,timeout:2000});
  const found=new Map(results.filter(x=>safeCover(x?.image)).map(x=>[x.id,x.image.url]));for(const w of bare)w.cover=found.get(w.vndb)||'';}catch{}
 return list;
}
async function relayJson(root,route,{fetch:fetcher=fetch,timeout=TIMEOUT}={}){
 const r=await fetcher(relayBase(root)+route,{headers:{'User-Agent':BGM_AGENT},signal:AbortSignal.timeout(timeout)});
 if(!r.ok)throw Error('RELAY_HTTP_'+r.status);
 return r.json();
}
async function manga({fetch:fetcher=fetch,timeout=TIMEOUT}={}){
 const r=await fetcher(`${BGM}?type=1&cat=1001&series=true&sort=rank&limit=30`,{headers:{'User-Agent':BGM_AGENT},signal:AbortSignal.timeout(timeout)});
 if(!r.ok)throw Error('BANGUMI_HTTP_'+r.status);
 return mangaList(await r.json());
}
function mangaList(j){
 return (Array.isArray(j?.data)?j.data:j?.manga||[]).filter(x=>plain(x)&&x.nsfw===false&&(x.images?.common||x.images?.large))
  .map(x=>({id:'bgm'+x.id,title:String(x.name||''),zh:String(x.name_cn||''),cover:String(x.images.common||x.images.large),score:Number(x.rating?.score)||0}));
}
/* 哪部在 The Seed 里、哪部在库里 */
function mark(list,db){
 const seed=new Set(require('./seed-catalog.cjs').seedList().map(g=>g.vndb).filter(Boolean));
 for(const w of list)w.seed=seed.has(w.vndb);
 require('./charts.cjs').matchLibrary(list,db,'gal');
 return list;
}
/* 推荐位：近期热门和好评如潮交替，只要有四张以上合格横版截图的 */
function spotlight(hot,top){
 const out=[],seen=new Set();
 for(let i=0;out.length<8&&(i<hot.length||i<top.length);i++)for(const w of [hot[i],top[i]])if(w&&w.shots.length>=4&&!seen.has(w.vndb)&&out.length<8){seen.add(w.vndb);out.push(w);}
 return out;
}

const online=root=>process.env.MEGULIT_OFFLINE!=='1'&&!!relayBase(root);
let pending=new Map();
function refreshing(key,job){if(pending.has(key))return pending.get(key);const p=job().finally(()=>pending.delete(key));pending.set(key,p);return p;}
async function cached(root,key,now,job,{wait=false,retry=false}={}){
 const cache=readCache(root),entry=plain(cache[key])?cache[key]:null;
 const resting=entry?.failedAt>0&&now-entry.failedAt<(entry.data?RETRY:RETRY_EMPTY);
 const run=()=>refreshing(key,async()=>{try{const data=await job();const c=readCache(root);c[key]={at:now,data};writeCache(root,c);return data;}
  catch{const c=readCache(root);c[key]={...(plain(c[key])?c[key]:{}),failedAt:now};try{writeCache(root,c);}catch{}return null;}});
 if(entry?.data&&(now-entry.at<FRESH||!online(root)))return {data:entry.data,offline:false};
 if(!online(root))return {data:null,offline:true};
 if(entry?.data){if(!resting){const p=run();if(wait)await p;else p.catch(()=>{});}return {data:readCache(root)[key]?.data||entry.data,offline:false};}
 if(resting&&!retry)return {data:null,offline:true};
 const data=await run();return {data,offline:!data};
}

/* {spotlight, hot, fresh, top, manga, offline}；lang 是原文语言（默认日语）；genres 给了时只答 {genre:[作品], offline}（因为你玩过 X / 按类型浏览）；onlyManga 只答 {manga, offline}（漫画分区） */
async function feed(root,{db=null,lang='ja',genres=[],onlyManga=false,retry=false,fetch:fetcher,timeout,now=Date.now(),wait=false}={}){
 const adultOk=require('./nsfw.cjs').enabled(root),opts={fetch:fetcher,timeout,adultOk};
 const keys=[...new Set(genres)].filter(k=>tagFilter(k)).slice(0,2);
 /* 首页的语言分区：日语以外的直接问 VNDB（中转只有日文原作），人少的语言门槛放低；缓存各存各的 */
 const other=/^[a-z]{2}$/.test(lang)&&lang!=='ja'?lang:'',olang=other==='zh'?['or',['olang','=','zh'],['olang','=','zh-Hans'],['olang','=','zh-Hant']]:['olang','=',other||'ja'],own=other?':'+other:'',few=n=>other?Math.ceil(n/5):n;
 if(other&&onlyManga)return {manga:[],offline:false};
 if(genres.length){
  if(!keys.length)return {genre:[],offline:false};
  const r=await cached(root,'genre:'+keys.join('+')+own+(adultOk?':all':''),now,async()=>{
   if(!adultOk&&!other){const r=await relayJson(root,'/api/home/feed?tags='+keys.map(k=>genreTags(k).join('.')).join(','),opts).catch(()=>null);if(r)return fillCovers(works(r.genre).slice(0,24),opts);}
   const base=['and',olang,['votecount','>=',few(150)]];
   let list=await vndb([...base,...keys.map(tagFilter)],'rating',opts);
   if(list.length<8&&keys.length>1)list=await vndb([...base,tagFilter(keys[0])],'rating',opts);
   return list.slice(0,24);},{wait,retry});
  return {genre:mark(r.data||[],db),offline:r.offline};
 }
 const main='main'+own+(adultOk?':all':'');
 if(onlyManga&&!readCache(root)[main]?.data?.manga?.length){
  const r=await cached(root,'manga',now,async()=>{
   const books=await relayJson(root,'/api/home/manga',opts).then(mangaList).catch(()=>[]);
   const list=books.length?books:await manga({fetch:fetcher,timeout});if(!list.length)throw Error('NO_CONTENT');return list;},{wait,retry});
  return {manga:r.data||[],offline:r.offline};
 }
 const r=await cached(root,main,now,async()=>{
  if(!adultOk&&!other){
   const [r,b]=await Promise.all([relayJson(root,'/api/home/feed',opts).catch(()=>null),relayJson(root,'/api/home/manga',opts).then(mangaList).catch(()=>null)]);
   const hot=works(r?.hot),fresh=works(r?.fresh),top=works(r?.top);
   if(hot.length||top.length)await fillCovers([...hot,...fresh,...top],opts);
   if(hot.length||top.length)
    return {spotlight:spotlight(hot,top),hot:hot.slice(0,30),fresh:fresh.slice(0,30),top:top.slice(0,30),manga:b||await manga({fetch:fetcher,timeout}).catch(()=>[])};
  }
  const ja=olang,today=day(now);
  const hot=await vndb(['and',ja,['released','>=',day(now-540*DAY)],['released','<=',today],['votecount','>=',few(30)]],'votecount',opts);
  const fresh=await vndb(['and',ja,['released','>=',day(now-180*DAY)],['released','<=',today],['votecount','>=',3]],'released',opts);
  const top=await vndb(['and',ja,['votecount','>=',few(1000)]],'rating',opts);
  /* 连上了但一部都没有的不算取到，不存（存了首页 12 小时都是空的） */
  if(!hot.length&&!top.length)throw Error('NO_CONTENT');
  const books=other?[]:await manga({fetch:fetcher,timeout}).catch(()=>[]);
  return {spotlight:spotlight(hot,top),hot:hot.slice(0,30),fresh:fresh.slice(0,30),top:top.slice(0,30),manga:books};},{wait,retry});
 const d=r.data||{};if(onlyManga)return {manga:d.manga||[],offline:r.offline};
 return {spotlight:mark(d.spotlight||[],db),hot:mark(d.hot||[],db),fresh:mark(d.fresh||[],db),top:mark(d.top||[],db),manga:d.manga||[],offline:r.offline};
}

/* 一张 VNDB / Bangumi 的图，存在本地，给 data: 地址；别的地址一律不取。先经中转取，取不到直连 */
async function image(root,url,{fetch:fetcher=fetch,timeout=TIMEOUT}={}){
 let u;try{u=new URL(String(url));}catch{return null;}
 if(u.protocol!=='https:'||!IMAGE_HOSTS.has(u.hostname))return null;
 if(!online(root))fetcher=()=>Promise.reject(Error('OFFLINE'));
 const name=crypto.createHash('sha1').update(u.href).digest('hex'),file=path.join(imageDir(root),name);
 try{const b=fs.readFileSync(file);const nl=b.indexOf(10);return `data:${b.subarray(0,nl).toString()};base64,${b.subarray(nl+1).toString('base64')}`;}catch{}
 const get=async href=>{const r=await fetcher(href,{headers:{'User-Agent':BGM_AGENT},signal:AbortSignal.timeout(timeout)});
  const type=String(r.headers?.get?.('content-type')||'').split(';')[0].trim();
  if(!r.ok||!/^image\/(jpeg|png|webp|gif)$/.test(type))throw Error('BAD_IMAGE');
  const body=Buffer.from(await r.arrayBuffer());if(body.length>MAX_IMAGE)throw Error('IMAGE_TOO_LARGE');if(!body.length)throw Error('BAD_IMAGE');
  return {type,body};};
 const base=relayBase(root);
 const got=await (base?get(base+'/api/home/img?u='+encodeURIComponent(u.href)):Promise.reject()).catch(()=>get(u.href))
  /* 有的封面原图超过 4 MB（アマガミ 有 10 MB）：改取 VNDB 的小图 */
  .catch(error=>error.message==='IMAGE_TOO_LARGE'&&u.hostname==='t.vndb.org'&&u.pathname.startsWith('/cv/')?get(u.href.replace('/cv/','/cv.t/')):null).catch(()=>null);
 if(!got)return null;const {type,body}=got;
 fs.mkdirSync(imageDir(root),{recursive:true});fs.writeFileSync(file,Buffer.concat([Buffer.from(type+'\n'),body]));
 return `data:${type};base64,${body.toString('base64')}`;
}
/* 首页卡牌背面的简介：和作品详情页同一个来源（core/library.cjs 的 Synopses，按设置里的简介来源顺序），按 VNDB 作品号存；联网功能关着时不问 */
async function synopsis(root,vndb,{title='',latin='',locale='zh',synopses}={}){
 if(!/^v\d+$/.test(String(vndb))||!online(root))return null;
 const {Synopses}=require('../core/library.cjs');
 synopses??=new Synopses({config:path.join(root,'data','config')});
 return await synopses.get({mediaId:'home:'+vndb,titles:[title,latin].filter(Boolean),vndbId:vndb,lang:locale,sources:require('./info-source.cjs').forRoot(root,locale)});
}
/* 小说和漫画分区（2026-12-17 店主）的牌和列表要作者、简介、标签：Bangumi 条目，和小说的在线信息走同一条路
   （novel/bangumi-network.cjs：先直连，不通走中转的 /api/novel/bangumi/subjects；novel/online.cjs 的 subjectFrom 整理并转简体）。
   成人条目 normalizeSubject 就不要；结果在内存里留半小时。
   有的条目 Bangumi 上只有日文简介（SLAM DUNK 完全版），其余条目都是中文：这时用 Bangumi 标成「不同版本」的同一部作品的中文简介，
   都没有中文的才留日文 */
const KANA=/[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const subjects=new Map();
async function subject(root,id,{fetch:fetcher=fetch}={}){
 const n=String(id||'').replace(/^bgm:?/,'');if(!/^[1-9]\d{0,9}$/.test(n))throw Error('BAD_SUBJECT');
 const hit=subjects.get(n);if(hit&&Date.now()-hit.at<30*6e4)return hit.value;
 if(!online(root))throw Error('OFFLINE');
 const {routedFetch}=require('./novel/bangumi-network.cjs'),{subjectFrom}=require('./novel/online.cjs');
 const get=async url=>{const r=await routedFetch(root,fetcher,url);if(!r.ok)throw Error('BANGUMI_HTTP_'+r.status);return r.json();};
 const raw=await get(BGM+'/'+n),s=await subjectFrom(raw);if(!s)throw Error('NOT_A_BOOK');
 /* 找不同版本时连不上就不记这次的日文简介，下次打开再找 */
 let lasting=true;
 if(KANA.test(s.summary))s.summary=await chineseEdition(get,n).catch(()=>{lasting=false;return '';})||s.summary;
 const value={id:n,title:s.title,zh:s.alternate,author:s.author,artist:s.artist,publisher:s.publisher,isbn:s.isbn,year:Number(s.date.slice(0,4))||0,
  summary:s.summary.slice(0,1200),tags:s.tags,cover:s.coverUrl,score:s.score||0,votes:s.votes,comic:s.platform==='漫画'||!!s.artist,lang:require('../web/work-kind.js').workLanguage(raw),count:Number.parseInt(s.volumes,10)||0};
 subjects.delete(n);if(lasting)subjects.set(n,{at:Date.now(),value});while(subjects.size>200)subjects.delete(subjects.keys().next().value);
 return value;
}
async function chineseEdition(get,n){
 const {subjectFrom}=require('./novel/online.cjs');
 for(const r of (await get(BGM+'/'+n+'/subjects')).filter(r=>r?.type===1&&r.relation==='不同版本').slice(0,3)){
  const s=await subjectFrom(await get(BGM+'/'+Number(r.id)));if(s?.summary&&!KANA.test(s.summary))return s.summary;
 }
 return '';
}
module.exports={cached,online,FIELDS,feed,image,synopsis,subject,work,spotlight,cacheFile,imageDir};
