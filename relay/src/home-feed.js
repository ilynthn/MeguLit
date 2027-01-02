// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页内容的中转（客户端是 services/home-feed.cjs）：VNDB 和 Bangumi 的公开数据在这里取、筛、缓存，客户端不必各自去问。
   GET /api/home/feed            近期热门、新作、好评如潮三张 VNDB 列表
   GET /api/home/feed?tags=a.b,c 某几种类型的高分作品；每组是一种类型的 VNDB 标签号（组内任一，组间都要），最多两组。
                                 类型和标签的对应只在客户端（services/game-classification.cjs），这里只认标签号
   GET /api/home/manga           Bangumi 漫画（按排名，只要整部作品）
   GET /api/home/img?u=<地址>    一张图，只取 t.vndb.org 和 lain.bgm.tv 的 https 图
   成人过滤在这里做，只给全年龄：VNDB 只要出过全年龄版（有一个发行版 minage < 18）、成人类标签评分都低于 1 的作品；
   截图只留色情、暴力评分都是 0 的横版，封面按 VNDB 的「安全」档（两项平均都不超过 0.4，和 services/home-feed.cjs 一样）；Bangumi 只要 nsfw 为 false 的。打开了成人内容的用户由客户端自己直连。
   作品原样给 VNDB 的字段（筛过的），类型归类留给客户端。结果放 Cloudflare 缓存：列表 12 小时，图片 7 天。 */
const VNDB='https://api.vndb.org/kana/vn',BGM='https://api.bgm.tv/v0/subjects';
const UA='ilynthn/MeguLit-relay (+https://github.com/ilynthn/MeguLit)';
const LIST_AGE=12*3600,IMG_AGE=7*86400,IMG_MAX=4*1024*1024,DAY=864e5;
export const IMAGE_HOSTS=new Set(['t.vndb.org','lain.bgm.tv']);
const FIELDS='title,alttitle,titles.lang,titles.title,released,rating,votecount,languages,developers.name,developers.original,'+
 'image.url,image.sexual,image.violence,screenshots.url,screenshots.thumbnail,screenshots.sexual,screenshots.violence,screenshots.dims,screenshots.release.languages.lang,'+
 'tags.id,tags.rating,tags.spoiler,tags.category';
const ALL_AGES=['release','=',['minage','<',18]];
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const clean0=img=>plain(img)&&img.sexual===0&&img.violence===0;
const safeCover=img=>plain(img)&&!!img.url&&[img.sexual,img.violence].every(v=>typeof v==='number'&&v>=0&&v<=.4);
const day=ms=>new Date(ms).toISOString().slice(0,10);

/* 一部 VNDB 作品筛成全年龄能给的样子；成人作品、没有合格图的返回 null */
export function safeWork(x){
 if(!plain(x)||!/^v\d+$/.test(String(x.id)))return null;
 const tags=(Array.isArray(x.tags)?x.tags:[]).filter(plain);
 if(tags.some(t=>t.category==='ero'&&Number(t.rating)>=1))return null;
 const screenshots=(Array.isArray(x.screenshots)?x.screenshots:[]).filter(s=>clean0(s)&&Array.isArray(s.dims)&&s.dims[0]>s.dims[1]&&s.url);
 const image=safeCover(x.image)?x.image:null;
 if(!image&&!screenshots.length)return null;
 return {...x,image,screenshots,tags:tags.filter(t=>t.category!=='ero').map(({id,rating,spoiler,category})=>({id,rating,spoiler,category}))};
}
export function safeManga(json){
 return (Array.isArray(json?.data)?json.data:[]).filter(x=>plain(x)&&x.nsfw===false&&(x.images?.common||x.images?.large))
  .map(x=>({id:x.id,name:String(x.name||''),name_cn:String(x.name_cn||''),images:{common:String(x.images.common||x.images.large)},rating:{score:Number(x.rating?.score)||0},nsfw:false}));
}
/* ?tags=1.2.3,4.5 → [[1,2,3],[4,5]]；不合格的给 null */
export function tagGroups(value){
 if(value==null)return [];
 const groups=String(value).split(',').map(g=>g.split('.').map(Number));
 if(groups.length>2||groups.some(g=>!g.length||g.length>40||g.some(n=>!Number.isSafeInteger(n)||n<1||n>9999999)))return null;
 return groups.map(g=>[...new Set(g)].sort((a,b)=>a-b));
}
const tagFilter=ids=>['or',...ids.map(id=>['tag','=',['g'+id,0,1.8]])];

async function vndb(filters,sort,fetcher){
 const r=await fetcher(VNDB,{method:'POST',headers:{'content-type':'application/json','user-agent':UA},body:JSON.stringify({filters:[...filters,ALL_AGES],fields:FIELDS,sort,reverse:true,results:100}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('VNDB_HTTP_'+r.status);
 const j=await r.json();if(!Array.isArray(j?.results))throw Error('VNDB_BAD_ANSWER');
 return j.results.map(safeWork).filter(Boolean);
}
export async function mainLists(fetcher=fetch,now=Date.now()){
 const ja=['olang','=','ja'],today=day(now);
 const hot=await vndb(['and',ja,['released','>=',day(now-540*DAY)],['released','<=',today],['votecount','>=',30]],'votecount',fetcher);
 const fresh=await vndb(['and',ja,['released','>=',day(now-180*DAY)],['released','<=',today],['votecount','>=',3]],'released',fetcher);
 const top=await vndb(['and',ja,['votecount','>=',1000]],'rating',fetcher);
 return {hot:hot.slice(0,40),fresh:fresh.slice(0,30),top:top.slice(0,40)};
}
export async function genreList(groups,fetcher=fetch){
 const base=['and',['olang','=','ja'],['votecount','>=',150]];
 let list=await vndb([...base,...groups.map(tagFilter)],'rating',fetcher);
 if(list.length<8&&groups.length>1)list=await vndb([...base,tagFilter(groups[0])],'rating',fetcher);
 return {genre:list.slice(0,24)};
}
export async function mangaList(fetcher=fetch){
 const r=await fetcher(`${BGM}?type=1&cat=1001&series=true&sort=rank&limit=30`,{headers:{'user-agent':UA},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('BANGUMI_HTTP_'+r.status);
 return {manga:safeManga(await r.json())};
}
/* Workers 在这个 compatibility_date 下不认 redirect:'error'，一写就抛错；用 manual，跳转的回答当作取不到 */
async function imageBytes(url,fetcher){
 const r=await fetcher(url,{headers:{'user-agent':UA,accept:'image/*'},redirect:'manual',signal:AbortSignal.timeout(10000)});
 const type=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(!r.ok||!/^image\/(jpeg|png|webp|gif)$/.test(type))throw Error('BAD_IMAGE');
 if(Number(r.headers.get('content-length'))>IMG_MAX)throw Error('IMAGE_TOO_LARGE');
 const body=new Uint8Array(await r.arrayBuffer());if(!body.length||body.length>IMG_MAX)throw Error('BAD_IMAGE');
 return {type,body};
}
export function imageUrl(value){
 let u;try{u=new URL(String(value||''));}catch{return '';}
 return u.protocol==='https:'&&IMAGE_HOSTS.has(u.hostname)&&!u.username&&!u.password&&!u.port?u.href:'';
}

/* path 是 /api/home/feed、/api/home/manga 或 /api/home/img */
export async function homeGet(url,{fail,ctx},fetcher=fetch,cache=globalThis.caches?.default,now=Date.now()){
 let job,key=new URL(url.origin+url.pathname);
 if(url.pathname==='/api/home/feed'){
  const groups=tagGroups(url.searchParams.get('tags'));if(!groups)return fail('HOME_INVALID_TAGS',400);
  if(groups.length){key.searchParams.set('tags',groups.map(g=>g.join('.')).join(','));job=()=>genreList(groups,fetcher);}
  else job=()=>mainLists(fetcher,now);
 }else if(url.pathname==='/api/home/manga')job=()=>mangaList(fetcher);
 else if(url.pathname==='/api/home/img'){
  const target=imageUrl(url.searchParams.get('u'));if(!target)return fail('HOME_IMAGE_NOT_ALLOWED',400);
  key.searchParams.set('u',target);job=()=>imageBytes(target,fetcher);
 }else return fail('NOT_FOUND',404);
 const request=new Request(key.href),saved=await cache?.match(request).catch(()=>null);
 if(saved)return saved;
 let response;
 try{
  const out=await job();
  response=out.body instanceof Uint8Array
   ?new Response(out.body,{headers:{'content-type':out.type,'cache-control':`public, max-age=${IMG_AGE}`,'x-content-type-options':'nosniff'}})
   :new Response(JSON.stringify({...out,updatedAt:new Date(now).toISOString()}),{headers:{'content-type':'application/json; charset=utf-8','cache-control':`public, max-age=${LIST_AGE}`}});
 }catch{return fail('HOME_UPSTREAM',502);}
 if(cache){const put=cache.put(request,response.clone()).catch(()=>{});if(ctx?.waitUntil)ctx.waitUntil(put);else await put;}
 return response;
}
