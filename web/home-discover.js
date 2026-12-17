// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页。2026-12-17 店主：照 Steam 这类游戏平台的商店首页做，内容联网取（services/home-feed.cjs：VNDB 和 Bangumi 的公开数据）。
   顶上一行：问候和等级，右边是继续上次玩的那部（清楚的封面、作品名、库同款主按钮）；下面一条导航和搜索框。
   外观照库：玻璃面板和圆角、酒红只给主按钮、金色做小强调、卡片悬停和库的封面一样上浮；背景压暗只听设置里的「背景变暗」。
   精选推荐：左边大图（VNDB 截图，色情和暴力评分都是 0 的），右边作品名、四张截图、评分、类型、下载或开始游玩，左右翻页。
   新作与热门：三个分页（热门新作、新近发行、好评如潮），左边一列作品，右边是指着的那部的截图和按钮。
   因为你玩过 X：和最近玩的那部类型相同的高分作品。按类型浏览：几个类型，点哪个列哪个。小说和漫画两栏，竖版封面。
   MeguLit 已适配的（在 The Seed 里）只在作品旁边标一个小字。成人作品在服务那边就去掉了。
   下载复用聚合搜索（remote-aggregate.js），按日文原版和中文版分开列，进度汇进下载页，卡片上也显示。
   搜索复用库的在线搜索（library-online.js），库里的命中在它上面。
   去 AI 感：不要眉标、数字下面的说明、宽字距小标签、解释副标题；背景不垫封面模糊；不加常驻循环动画。 */
import {qqPillHTML,wireQQCard} from './qq-group.js';
import {openSeedDialog} from './the-seed.js';
import {xpBarHTML} from './xp.js';
import {recentGames} from './home-library.js';
import {STAR_MARK} from './detail-head.js';

const W={
 zh:{search:'搜游戏、小说、漫画',play:'开始游玩',resume:t=>`继续玩 ${t}`,again:'继续玩',download:'下载',
  feat:'精选推荐',lists:'新作与热门',hot:'热门新作',fresh:'新近发行',top:'好评如潮',because:t=>`因为你玩过 ${t}`,genres:'按类型浏览',novels:'小说',manga:'漫画',more:'全部',
  prev:'上一部',next:'下一部',ok:'已适配',okTip:'MeguLit 已经适配这部',score:(r,v)=>`VNDB ${r}，${v>=1e4?`${Math.round(v/1e3)/10} 万`:v}人评分`,list:'、',join:'，',
  offline:'连不上 VNDB，过一会儿再打开首页试试',local:'库里',seed:'The Seed 是什么',downloading:p=>`下载中 ${p}%`,queued:'排队中',done:'下载完成',failed:'下载失败',
  finding:'正在找下载源…',progress:(a,b)=>`正在找下载源，${a} / ${b} 个站`,found:n=>`找到 ${n} 个`,none:'下载站里没找到这部',japanese:'日文原版',chineseEd:'中文版',
  get:'下载',open:'打开',sites:'去下载站里找',close:'关闭'},
 en:{search:'Search games, novels and manga',play:'Play',resume:t=>`Continue ${t}`,again:'Continue',download:'Download',
  feat:'Featured & Recommended',lists:'New & Trending',hot:'Popular new releases',fresh:'New releases',top:'Top rated',because:t=>`Because you played ${t}`,genres:'Browse by genre',novels:'Novels',manga:'Manga',more:'See all',
  prev:'Previous',next:'Next',ok:'Supported',okTip:'MeguLit supports this game',score:(r,v)=>`VNDB ${r} from ${v.toLocaleString('en')} ratings`,list:', ',join:'. ',
  offline:'Could not reach VNDB. Open the home page again in a moment.',local:'In your library',seed:'What is The Seed',downloading:p=>`Downloading ${p}%`,queued:'Queued',done:'Downloaded',failed:'Download failed',
  finding:'Looking for downloads…',progress:(a,b)=>`Looking for downloads, ${a} of ${b} sites`,found:n=>`${n} found`,none:'No download site has this one',japanese:'Japanese original',chineseEd:'Chinese',
  get:'Download',open:'Open',sites:'Search the download sites',close:'Close'},
 ja:{search:'ゲーム、小説、漫画を検索',play:'プレイ',resume:t=>`${t} の続き`,again:'続きから',download:'ダウンロード',
  feat:'注目のおすすめ',lists:'新作と人気作',hot:'人気の新作',fresh:'新着',top:'高評価',because:t=>`${t} をプレイしたあなたに`,genres:'ジャンルから探す',novels:'小説',manga:'漫画',more:'すべて',
  prev:'前へ',next:'次へ',ok:'対応済み',okTip:'MeguLit が対応しています',score:(r,v)=>`VNDB ${r}（${v>=1e4?`${Math.round(v/1e3)/10}万`:v}人）`,list:'・',join:'、',
  offline:'VNDB につながりません。しばらくしてからもう一度開いてください',local:'ライブラリ',seed:'The Seed とは',downloading:p=>`ダウンロード中 ${p}%`,queued:'待機中',done:'ダウンロード完了',failed:'ダウンロード失敗',
  finding:'ダウンロード先を探しています…',progress:(a,b)=>`ダウンロード先を探しています（${a} / ${b} サイト）`,found:n=>`${n} 件`,none:'どのサイトにも見つかりません',japanese:'日本語版',chineseEd:'中国語版',
  get:'ダウンロード',open:'開く',sites:'ダウンロードサイトで探す',close:'閉じる'}
};
export const homeWords=locale=>W[locale]||W.zh;

/* 文字比对：去掉空白和常见标点，全角半角统一 */
const fold=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/[\s　・·～〜~\-_:：!！?？「」『』()（）[\]【】]/g,'');
const tagsOf=work=>[...(work?.genres||[]),...(work?.themes||[])];
/* 评分一句话：评分人数太少（新作）时不说 */
export function scoreLine(w,locale){return w.rating>0&&w.votes>=50?homeWords(locale).score(w.rating.toFixed(2),w.votes):'';}
const editionOf=(name,alt)=>/汉化|漢化|中文|简体|簡體|繁體|繁体|简中|繁中|官中|\bch[st]\b/i.test(name)?'zh':/生肉|日文|日语|日版|原版/.test(name)||(alt&&fold(name).includes(fold(alt)))?'ja':'zh';
/* 聚合搜索的结果里，名字对得上这部作品的，按发行版分开 */
export function sourceGroups(groups,work){
 const keys=[work.title,work.zh,work.latin].map(fold).filter(k=>k.length>1),seen=new Set(),out={ja:[],zh:[]};
 for(const g of groups||[])for(const item of g.items||[]){
  const name=fold(item.name);if(!item.url||seen.has(item.url)||!keys.some(k=>name.includes(k)))continue;seen.add(item.url);
  out[editionOf(item.name,work.title)].push({...item,site:g.name});
 }
 for(const k of ['ja','zh'])out[k].sort((a,b)=>Number(!!b.direct)-Number(!!a.direct));
 return out;
}
export function homeDiscoverSignature(model){return JSON.stringify([model.games.map(g=>[g.id,g.title,g.cover?.length,g.lastPlayedAt,g.lastLaunchedAt,g.available,tagsOf(g.work).join()]),model.preferences?.username||'']);}

const STARTED='megulit.homeDownloads';
const started=()=>{try{return JSON.parse(sessionStorage.getItem(STARTED)||'{}')||{};}catch{return {};}};
const remember=(vndb,id)=>{const all=started();if(id)all[vndb]=id;else delete all[vndb];try{sessionStorage.setItem(STARTED,JSON.stringify(all));}catch{}};

/* 图片从服务取（应用只许本地和 data: 的图），最近用过的留在内存里，换页回来不用再取 */
const images=new Map();
function keep(url,src){images.delete(url);images.set(url,src);while(images.size>48)images.delete(images.keys().next().value);}

let live=null;
export function stopHomeDiscover(){if(!live)return;const l=live;live=null;l.stop();}

export function renderHomeDiscover(main,ctx){
 stopHomeDiscover();
 const {model,api,invoke,locale,esc,greeting,onLaunch,onDetail,toast}=ctx,t=homeWords(locale),labels=model.workLabels||{};
 /* 先去掉不在了的游戏再取最近玩的（recentGames 只留五部） */
 const last=recentGames(model.games.filter(g=>g.available!==false))[0]||null;
 const cleanups=[],byId=new Map(),pools={};let feat=[],at=0,online=null,hub=null,stopHub=null,pop=null,tab='hot';
 main.classList.add('hd-on');
 const nav=[['feat',t.feat],['lists',t.lists],['genres',t.genres],['books',`${t.novels}${t.list}${t.manga}`]];
 main.innerHTML=`<div class="hd" data-home-discover>
  <header class="hd-band"><div class="hd-in">
   <div class="hd-top"><div class="hd-hello"><h1>${esc(greeting)}</h1><button type="button" class="hd-xp" data-xp-growth hidden></button></div>
    ${last?`<div class="hd-cont"><button type="button" class="hd-cont-cover" data-detail="${esc(last.id)}" aria-label="${esc(last.title)}">${last.cover?`<img src="${esc(last.cover)}" alt="">`:''}</button>
     <button type="button" class="hd-cont-title" data-detail="${esc(last.id)}">${esc(last.title)}</button>
     <div class="dh-primary-group hd-primary hd-mid"><button type="button" class="dh-primary hd-cont-go" data-play="${esc(last.id)}" aria-label="${esc(t.resume(last.title))}">${STAR_MARK}<span class="dh-label">${esc(t.again)}</span></button></div></div>`:''}</div>
   <nav class="hd-bar">${nav.map(([k,l])=>`<button type="button" class="hd-nav" data-go="${k}">${esc(l)}</button>`).join('')}
    <label class="hd-search"><input type="search" data-hd-search placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" autocomplete="off" spellcheck="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></label></nav>
  </div></header>
  <div class="hd-body"><div class="hd-in">
   <p class="hd-offline" hidden>${esc(t.offline)}</p>
   <section class="hd-sec hd-feat" data-sec="feat" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.feat)}</h2><div class="hd-dots"></div>
     <span class="hd-car-nav"><button type="button" class="mg-btn-icon hd-arrow" data-car="-1" aria-label="${esc(t.prev)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button><button type="button" class="mg-btn-icon hd-arrow" data-car="1" aria-label="${esc(t.next)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button></span></div>
    <div class="hd-slide"><div class="hd-main"><img alt=""></div><div class="hd-panel"></div></div></section>
   <section class="hd-sec hd-lists" data-sec="lists" hidden><div class="hd-head hd-tabs" role="tablist" aria-label="${esc(t.lists)}">${[['hot',t.hot],['fresh',t.fresh],['top',t.top]].map(([k,l])=>
    `<button type="button" class="hd-tab" role="tab" data-tab="${k}" aria-selected="${k===tab}">${esc(l)}</button>`).join('')}</div>
    <div class="hd-split"><div class="hd-items"></div><aside class="hd-peek"></aside></div></section>
   <section class="hd-sec hd-because" hidden><div class="hd-head"><h2 class="hd-h"></h2></div><div class="hd-caps"></div></section>
   <section class="hd-sec hd-genres" data-sec="genres" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.genres)}</h2></div><div class="hd-tiles"></div><div class="hd-caps" hidden></div></section>
   <section class="hd-sec hd-pair" data-sec="books" hidden>
    <div class="hd-col" data-col="ln" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.novels)}</h2><button type="button" class="hd-all" data-charts="ln">${esc(t.more)}</button></div><div class="hd-shelf"></div></div>
    <div class="hd-col" data-col="manga" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.manga)}</h2></div><div class="hd-shelf"></div></div></section>
   <footer class="hd-foot"><button type="button" class="hd-link" data-seed-about>${esc(t.seed)}</button>${qqPillHTML(locale,esc)}</footer>
  </div></div>
  <div class="hd-results" hidden><div class="hd-in"><section class="hd-hits" data-hits="local" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.local)}</h2></div><div class="hd-hitlist"></div></section><div class="hd-online"></div></div></div></div>`;
 const root=main.querySelector('.hd'),$=s=>root.querySelector(s),input=$('[data-hd-search]');
 const alive=()=>live?.root===root&&root.isConnected;
 const motion=()=>!matchMedia('(prefers-reduced-motion:reduce)').matches;

 /* 图片：一次最多取六张；看得到（或快看到）的才取 */
 const queue=[];let busy=0;
 const pump=()=>{while(busy<6&&queue.length){busy++;queue.shift()().finally(()=>{busy--;pump();});}};
 const fetchImage=url=>images.has(url)?Promise.resolve(images.get(url)):new Promise(done=>{queue.push(()=>api('home_image',{url}).then(src=>{if(src)keep(url,src);done(src||'');},()=>done('')));pump();});
 const show=(img,url)=>{if(!url){img.removeAttribute('src');return;}img.dataset.url=url;fetchImage(url).then(src=>{if(src&&alive()&&img.dataset.url===url){img.src=src;img.classList.add('in');}});};
 const watcher=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){watcher.unobserve(e.target);show(e.target,e.target.dataset.lazy);}},{root:main,rootMargin:'600px 0px'});
 const lazy=box=>box.querySelectorAll('img[data-lazy]').forEach(img=>watcher.observe(img));
 cleanups.push(()=>{watcher.disconnect();queue.length=0;});

 const sub=w=>locale==='zh'?w.zh:locale==='en'&&w.latin!==w.title?w.latin:'';
 const kinds=(w,n=4)=>[...(w.genres||[]).map(k=>labels.genres?.[k]),...(w.themes||[]).map(k=>labels.themes?.[k])].filter(Boolean).slice(0,n).map(l=>l[locale]||l.zh);
 const date=w=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(w.released||''))return w.year?String(w.year):'';try{return new Intl.DateTimeFormat(locale==='zh'?'zh-CN':locale,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(w.released+'T00:00:00Z'));}catch{return w.released;}};
 const ok=w=>w.seed?`<span class="hd-ok" title="${esc(t.okTip)}">${esc(t.ok)}</span>`:'';
 /* 主按钮和库的一样（detail-head.js 的 dh-primary）：在库里的开始游玩，不在的下载 */
 const primary=(w,size='')=>`<div class="dh-primary-group hd-primary ${size}"><button type="button" class="dh-primary" ${w.gameId?`data-play="${esc(w.gameId)}"`:`data-get="${esc(w.vndb)}"`}>${STAR_MARK}<span class="dh-label">${esc(w.gameId?t.play:t.download)}</span></button></div>`;
 const chips=w=>{const k=kinds(w);return k.length?`<p class="hd-chips">${k.map(x=>`<span>${esc(x)}</span>`).join('')}</p>`:'';};
 const known=list=>{for(const w of list||[])if(!byId.has(w.vndb))byId.set(w.vndb,w);return list||[];};

 api('xp_state').then(x=>{const b=$('.hd-xp');if(!b||!alive())return;const h=xpBarHTML(x,{locale,esc,compact:true});if(h){b.innerHTML=h;b.hidden=false;}}).catch(()=>{});
 /* 光晕跟着最近玩的那部；还没玩过就是库里的第一部 */
 {const shown=model.games.filter(g=>g.available!==false&&!g.hidden),glow=last||shown.find(g=>g.cover)||shown[0];if(glow)ctx.onGame?.(glow);}

 /* 精选推荐 */
 function slide(i,animate=true){
  if(!feat.length)return;at=(i+feat.length)%feat.length;const w=feat[at],panel=$('.hd-panel'),img=$('.hd-main img');
  show(img,w.shots[0]?.url);
  panel.innerHTML=`<h3 class="hd-title" lang="ja">${esc(w.title)}</h3>${sub(w)?`<p class="hd-sub">${esc(sub(w))}</p>`:''}
   <div class="hd-thumbs">${w.shots.slice(0,4).map((s,k)=>`<button type="button" class="hd-thumb${k?'':' on'}" data-shot="${k}" aria-label="${k+1}"><img alt="" data-lazy="${esc(s.thumb)}"></button>`).join('')}</div>
   <p class="hd-line">${esc([scoreLine(w,locale),w.dev].filter(Boolean).join(t.join))}</p>${chips(w)}
   <div class="hd-acts">${primary(w)}${ok(w)}</div><p class="hd-state" data-state-for="${esc(w.vndb)}" hidden></p>`;
  panel.querySelectorAll('img[data-lazy]').forEach(x=>show(x,x.dataset.lazy));
  root.querySelectorAll('.hd-dot').forEach((d,k)=>d.setAttribute('aria-current',String(k===at)));
  if(animate&&motion())[img,panel].forEach(el=>el.animate([{opacity:.4},{opacity:1}],{duration:200,easing:'ease-out'}));
  paintStates();
 }
 /* 指着右边的截图，大图换成那张 */
 root.addEventListener('pointerover',e=>{const b=e.target.closest?.('[data-shot]');if(!b||!root.contains(b))return;const w=feat[at],s=w?.shots[Number(b.dataset.shot)];if(!s)return;
  show($('.hd-main img'),s.url);root.querySelectorAll('.hd-thumb').forEach(x=>x.classList.toggle('on',x===b));});

 /* 新作与热门：一列作品，右边是指着的那部 */
 function paintList(){
  const list=(pools[tab]||[]).filter(w=>w.shots.length).slice(0,10),box=$('.hd-items');
  root.querySelectorAll('.hd-tab').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===tab)));
  box.innerHTML=list.map(w=>`<button type="button" class="hd-item" data-peek="${esc(w.vndb)}" data-card="${esc(w.vndb)}"><span class="hd-cap-img"><img alt="" data-lazy="${esc(w.shots[0].thumb)}"><span class="hd-prog" hidden><span></span><i></i></span></span>
   <span class="hd-item-text"><b lang="ja">${esc(w.title)}</b>${sub(w)?`<small>${esc(sub(w))}</small>`:''}<em>${esc(kinds(w,3).join(t.list))}</em></span>
   <span class="hd-item-end">${ok(w)}<span class="hd-date">${esc(date(w))}</span>${w.rating>0&&w.votes>=50?`<span class="hd-score">${w.rating.toFixed(1)}</span>`:''}</span></button>`).join('');
  lazy(box);if(list[0])peek(list[0]);paintStates();
 }
 function peek(w){
  const box=$('.hd-peek');if(box.dataset.for===w.vndb)return;box.dataset.for=w.vndb;
  root.querySelectorAll('.hd-item').forEach(b=>b.classList.toggle('on',b.dataset.peek===w.vndb));
  box.innerHTML=`<h3 class="hd-peek-title" lang="ja">${esc(w.title)}</h3>${sub(w)?`<p class="hd-sub">${esc(sub(w))}</p>`:''}
   <p class="hd-line">${esc([scoreLine(w,locale),date(w)].filter(Boolean).join(t.join))}</p>${chips(w)}<div class="hd-acts">${primary(w,'hd-mid')}${ok(w)}</div>
   <p class="hd-state" data-state-for="${esc(w.vndb)}" hidden></p><div class="hd-peek-shots">${w.shots.slice(0,4).map(s=>`<img alt="" data-lazy="${esc(s.url)}">`).join('')}</div>`;
  box.querySelectorAll('img[data-lazy]').forEach(x=>show(x,x.dataset.lazy));paintStates();
 }
 root.addEventListener('pointerover',e=>{const b=e.target.closest?.('[data-peek]');if(b&&root.contains(b)){const w=byId.get(b.dataset.peek);if(w)peek(w);}});

 /* 横版卡片：截图，下面作品名、类型、评分和按钮 */
 const capsule=w=>`<div class="hd-cap" data-card="${esc(w.vndb)}"><span class="hd-cap-img"><img alt="" data-lazy="${esc(w.shots[0].url)}"><span class="hd-prog" hidden><span></span><i></i></span></span>
  <div class="hd-cap-body"><b lang="ja">${esc(w.title)}</b><small>${esc(sub(w)||kinds(w,3).join(t.list))}</small>
   <div class="hd-cap-foot">${w.rating>0&&w.votes>=50?`<span class="hd-score">${w.rating.toFixed(1)}</span>`:''}${ok(w)}${primary(w,'hd-mini')}</div></div></div>`;
 function fillCaps(box,list){box.innerHTML=list.map(capsule).join('');box.hidden=!list.length;lazy(box);paintStates();}

 /* 按类型浏览：池子里有合格截图的类型，每个配一张截图 */
 let genre='';
 function paintTiles(){
  const pool=[...byId.values()].filter(w=>w.shots.length),used=new Set(),tiles=[];
  for(const key of Object.keys(labels.genres||{})){
   const w=pool.find(x=>x.genres?.[0]===key&&!used.has(x.vndb))||pool.find(x=>x.genres?.includes(key)&&!used.has(x.vndb));
   if(w){used.add(w.vndb);tiles.push([key,w]);}if(tiles.length===6)break;
  }
  if(tiles.length<3)return;
  const box=$('.hd-tiles');box.innerHTML=tiles.map(([key,w])=>`<button type="button" class="hd-tile" data-genre="${esc(key)}" aria-pressed="false"><img alt="" data-lazy="${esc(w.shots[Math.min(1,w.shots.length-1)].url)}"><b>${esc(labels.genres[key][locale]||labels.genres[key].zh)}</b></button>`).join('');
  /* 先选一个和「因为你玩过」不重的类型 */
  const mine=last?.work?.genres?.slice(0,2)||[];lazy(box);$('.hd-genres').hidden=false;pickGenre((tiles.find(([k])=>!mine.includes(k))||tiles[0])[0]);
 }
 function pickGenre(key){
  genre=key;root.querySelectorAll('.hd-tile').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.genre===key)));
  api('home_feed',{genres:[key]}).then(r=>{if(!alive()||genre!==key)return;const shown=new Set([...root.querySelectorAll('.hd-because [data-card]')].map(c=>c.dataset.card));
   fillCaps($('.hd-genres .hd-caps'),known(r?.genre).filter(w=>w.shots.length&&!w.gameId&&!shown.has(w.vndb)).slice(0,8));}).catch(()=>{});
 }

 /* 小说（排行榜的轻小说榜）和漫画（Bangumi），竖版封面放在干净的底色块上；在库里的打开详情，不在的拿名字去搜 */
 const book=(x,src)=>`<button type="button" class="hd-book" ${x.gameId?`data-detail="${esc(x.gameId)}"`:`data-find="${esc(locale==='zh'&&x.zh||x.title)}"`}><span class="hd-bk"><img alt="" ${src}></span><b>${esc(locale==='zh'&&x.zh||x.title)}</b></button>`;
 function fillShelf(col,items,src){const box=root.querySelector(`[data-col="${col}"]`);if(items.length<5)return;
  box.querySelector('.hd-shelf').innerHTML=items.slice(0,5).map(x=>book(x,src(x))).join('');lazy(box);box.hidden=false;$('.hd-pair').hidden=false;}
 api('charts_view',{board:'ln',source:'bangumi'}).then(r=>{if(alive())fillShelf('ln',(r?.items||[]).filter(x=>x.cover),x=>`src="${esc(x.cover)}"`);}).catch(()=>{});

 api('home_feed').then(r=>{
  if(!alive())return;
  for(const k of ['hot','fresh','top'])pools[k]=known(r?.[k]);
  feat=known(r?.spotlight).filter(w=>w.shots.length);
  if(!feat.length&&!pools.hot.length){$('.hd-offline').hidden=!r?.offline;return;}
  if(feat.length){$('.hd-dots').innerHTML=feat.map((w,k)=>`<button type="button" class="hd-dot" data-dot="${k}" aria-label="${esc(w.title)}"></button>`).join('');$('.hd-feat').hidden=false;slide(0,false);}
  if(pools.hot.length){$('.hd-lists').hidden=false;paintList();}
  paintTiles();
  /* 漫画去掉同一部的不同版本（「灌篮高手」和「灌篮高手 完全版」） */
  const seen=[];fillShelf('manga',(r?.manga||[]).filter(x=>{const k=fold(x.zh||x.title);if(seen.some(s=>k.startsWith(s)||s.startsWith(k)))return false;seen.push(k);return true;}),x=>`data-lazy="${esc(x.cover)}"`);
  watchDownloads();
 }).catch(()=>{$('.hd-offline').hidden=false;});

 /* 因为你玩过 X：最近玩的那部的前两种类型 */
 {const keys=(last?.work?.genres||[]).slice(0,2);
  if(keys.length)api('home_feed',{genres:keys}).then(r=>{if(!alive())return;const list=known(r?.genre).filter(w=>w.shots.length&&!w.gameId).slice(0,4);if(list.length<4)return;
   $('.hd-because .hd-h').textContent=t.because(last.title);fillCaps($('.hd-because .hd-caps'),list);$('.hd-because').hidden=false;
   const ids=new Set(list.map(w=>w.vndb));root.querySelectorAll('.hd-genres [data-card]').forEach(c=>{if(ids.has(c.dataset.card))c.remove();});}).catch(()=>{});}

 /* 下载源：聚合搜索这部的名字，对得上的按发行版列出来；直链进下载队列，其余在 MeguLit 的窗口里打开 */
 /* 连点两下「下载」：只有最后一次能打开弹窗 */
 let opening=0;
 async function openSources(anchor,w){
  closePop();const mine=++opening;
  const {aggregateSearch,openResult}=await import('./remote-aggregate.js');if(!alive()||mine!==opening)return;closePop();
  const box=document.createElement('div');box.className='hd-pop';box.setAttribute('role','dialog');box.setAttribute('aria-label',w.title);
  box.innerHTML=`<div class="hd-pop-list"></div><p class="hd-pop-line" role="status">${esc(t.finding)}</p><button type="button" class="hd-link" data-pop-sites>${esc(t.sites)}</button>`;
  root.append(box);place(box,anchor);
  const search=aggregateSearch(api),list=box.querySelector('.hd-pop-list'),line=box.querySelector('.hd-pop-line'),groups=[];let total=0,done=0;
  const paint=finished=>{const g=sourceGroups(groups,w),n=g.ja.length+g.zh.length;
   list.innerHTML=[['ja',t.japanese],['zh',t.chineseEd]].filter(([k])=>g[k].length).map(([k,label])=>`<section><h3>${esc(label)}</h3>${g[k].slice(0,6).map(item=>
    `<button type="button" class="hd-src" data-src="${esc(item.url)}"><span>${esc(item.site)}</span><small>${esc(item.name)}</small><em>${esc(item.direct||item.libraryId?t.get:t.open)}</em></button>`).join('')}</section>`).join('');
   list.querySelectorAll('[data-src]').forEach(b=>b.onclick=()=>{const item=[...g.ja,...g.zh].find(x=>x.url===b.dataset.src);if(item)choose(item);});
   line.textContent=finished?(n?t.found(n):t.none):total?t.progress(done,total):t.finding;place(box,anchor);};
  const choose=async item=>{const m=await import('./downloads-panel.js');
   await openResult(item,{api,invoke,locale,line,askConsent:()=>m.ensureConsent({api,locale}),
    onDownload:async job=>{if(job?.id)remember(w.vndb,job.id);watchDownloads();closePop();},
    onBrowse:async route=>{closePop();const {openRemoteGames}=await import('./remote-games.js');await openRemoteGames({api,invoke,locale,route,onOpenGame:id=>onDetail(id)});}});};
  box.querySelector('[data-pop-sites]').onclick=()=>{closePop();ctx.openRemoteStorage?.(w.title);};
  pop={box,search};
  search.start(w.title,page=>{if(pop?.box!==box)return;groups.push(...(page.groups||[]));total=page.meta?.total||total;done=page.meta?.completed||done;paint(false);})
   .then(state=>{if(state==='done'&&pop?.box===box)paint(true);}).catch(()=>{if(pop?.box===box)paint(true);});
 }
 /* 弹窗挂在按钮下面；下面放不下就放到上面，高度不超出窗口 */
 function place(box,anchor){const r=root.getBoundingClientRect(),a=anchor.getBoundingClientRect(),view=main.getBoundingClientRect(),width=Math.min(480,r.width-48);
  const below=view.bottom-a.bottom-24,above=a.top-view.top-24,up=below<240&&above>below,room=Math.max(200,Math.min(480,up?above:below));
  box.style.width=width+'px';box.style.maxHeight=room+'px';box.style.left=Math.max(24,Math.min(a.left-r.left,r.width-width-24))+'px';
  if(up){box.style.top='';box.style.bottom=(r.bottom-a.top+8)+'px';}else{box.style.bottom='';box.style.top=(a.bottom-r.top+8)+'px';}}
 function closePop(){if(!pop)return;pop.search.cancel();pop.box.remove();pop=null;}
 const outside=e=>{if(pop&&!pop.box.contains(e.target)&&!e.target.closest?.('[data-get]'))closePop();};
 const escape=e=>{if(e.key==='Escape'&&pop){e.stopPropagation();closePop();}};
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
 cleanups.push(()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);closePop();});

 /* 从首页开始的下载（记着下载队列给的任务 id）：只在有这样的下载时才问下载页的任务，卡片和推荐上显示进度 */
 const states=new Map();
 function paintStates(){
  for(const [vndb,s] of states){
   root.querySelectorAll(`[data-card="${CSS.escape(vndb)}"] .hd-prog`).forEach(p=>{p.hidden=!s.text;p.firstChild.textContent=s.text||'';p.lastChild.style.setProperty('--p',`${s.pct||0}%`);});
   root.querySelectorAll(`[data-state-for="${CSS.escape(vndb)}"]`).forEach(p=>{p.hidden=!s.text;p.textContent=s.text||'';});
  }
 }
 async function watchDownloads(){
  if(stopHub||!Object.keys(started()).length||!alive())return;
  const m=await import('./downloads-panel.js');if(!alive()||stopHub)return;
  hub??=m.createTaskHub(api);
  stopHub=hub.subscribe(tasks=>{
   const mine=started();states.clear();
   for(const [vndb,id] of Object.entries(mine)){
    const task=tasks.find(x=>x.kind==='game'&&x.id===id);
    if(!task)continue;
    const pct=Math.round((task.fraction||0)*100);
    states.set(vndb,{pct,text:task.state==='done'?t.done:task.state==='failed'?t.failed:task.queued?t.queued:t.downloading(pct)});
    if(task.state==='done'||task.state==='failed')remember(vndb,'');
   }
   paintStates();
   if(!Object.keys(started()).length){const s=stopHub;stopHub=null;queueMicrotask(()=>s?.());}
  });
 }
 cleanups.push(()=>{stopHub?.();stopHub=null;});

 /* 搜索：库里的先列出来，下面是库的在线搜索（下载站、小说和漫画书源） */
 function searchFor(text){
  const words=text.trim(),key=fold(words),on=!!words;
  root.classList.toggle('is-searching',on);$('.hd-body').hidden=on;$('.hd-results').hidden=!on;closePop();
  if(!on){online?.query('');return;}
  const local=model.games.filter(g=>!g.hidden&&fold(g.title).includes(key)).slice(0,6),lh=$('[data-hits="local"]');
  lh.hidden=!local.length;lh.querySelector('.hd-hitlist').innerHTML=local.map(g=>`<div class="hd-hit"><button type="button" class="hd-hit-cover" data-detail="${esc(g.id)}" aria-label="${esc(g.title)}">${g.cover?`<img src="${esc(g.cover)}" alt="">`:''}</button>
   <b>${esc(g.title)}</b><div class="dh-primary-group hd-primary hd-mini"><button type="button" class="dh-primary" data-play="${esc(g.id)}">${STAR_MARK}<span class="dh-label">${esc(t.play)}</span></button></div></div>`).join('');
  if(!online)import('./library-online.js').then(m=>{if(!alive()||online)return;
   online=m.mountLibraryOnline({main:root,pod:$('.hd-search'),api,invoke,locale,esc,toast,onOpenBook:ctx.openBookPage,openSettings:ctx.openSettings,games:()=>model.games,kinds:['games','books'],
    localCount:()=>local.length,onSeeAll:words=>ctx.openRemoteStorage?.(words),onOpenGame:id=>onDetail(id)});
   online.dock($('.hd-online'));online.query(input.value.trim());}).catch(error=>console.warn('home online',error));
  else online.query(words);
 }
 let timer=0;
 input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>searchFor(input.value),140);});
 input.addEventListener('keydown',e=>{if(e.key!=='Escape')return;e.preventDefault();input.value='';searchFor('');input.blur();});
 cleanups.push(()=>{clearTimeout(timer);online?.close();online=null;});

 root.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||!root.contains(b))return;
  if(b.dataset.play)return onLaunch(b.dataset.play,b);
  if(b.dataset.detail)return onDetail(b.dataset.detail);
  if(b.dataset.get){const w=byId.get(b.dataset.get);if(w)openSources(b,w);return;}
  if(b.dataset.car)return slide(at+Number(b.dataset.car));
  if(b.dataset.dot)return slide(Number(b.dataset.dot));
  if(b.dataset.tab){tab=b.dataset.tab;$('.hd-peek').dataset.for='';return paintList();}
  if(b.dataset.peek){const w=byId.get(b.dataset.peek);if(w)peek(w);return;}
  if(b.dataset.genre)return pickGenre(b.dataset.genre);
  if(b.dataset.go){if(root.classList.contains('is-searching')){input.value='';searchFor('');}
   const s=root.querySelector(`[data-sec="${b.dataset.go}"]:not([hidden])`);if(s)main.scrollTo({top:s.getBoundingClientRect().top-main.getBoundingClientRect().top+main.scrollTop-16,behavior:motion()?'smooth':'auto'});return;}
  if(b.dataset.find){input.value=b.dataset.find;searchFor(input.value);main.scrollTo({top:0});return;}
  if(b.dataset.charts)return ctx.openCharts?.(b.dataset.charts);
  if('seedAbout' in b.dataset)return openSeedDialog({api,locale,esc,toast});
 });
 const qq=wireQQCard(root.querySelector('.qq-anchor'),{api,locale,toast});

 live={root,stop:()=>{cleanups.forEach(f=>{try{f();}catch{}});qq?.stop?.();main.classList.remove('hd-on');}};
 return stopHomeDiscover;
}
