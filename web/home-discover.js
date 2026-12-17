// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页。2026-12-17 店主：照 Steam 这类游戏平台的商店首页做，内容联网取（services/home-feed.cjs：VNDB 和 Bangumi 的公开数据）。
   顶上一条导航和搜索框（2026-12-17 店主：问候、等级和继续玩那一行删了，首屏全部留给牌桌）。
   外观照库：玻璃面板和圆角、酒红只给主按钮、金色做小强调、卡片悬停和库的封面一样上浮；背景压暗只听设置里的「背景变暗」。
   精选推荐是首屏的卡牌（home-cards.js）：竖版作品牌，翻开是信息牌（截图、简介、类型、评分、下载或开始游玩）。
   下半部分（2026-12-17 店主：「总感觉有点空洞」）：每段节奏不同，牌的样子和首屏一样（holo-card.js 的倾斜和反光），整页像一张桌子。
   牌桌下面一行最近七天的阅读（读了多久、多少字、查词、新词；都没有就不显示），点了去学习。
   已适配的游戏：The Seed 里的作品，竖版牌一排，确认过的在前（种子里没有日期，排不出「最近」）。
   新作与热门：三个分页（热门新作、新近发行、好评如潮），两列紧凑列表，指着一行才露出按钮。
   今天的一句：收藏的句子里按日期挑一句，日文带注音、译文和出处，点了去那部作品。
   因为你玩过 X：和最近玩的那部类型相同的高分作品，横版牌。按类型浏览：一个类型一张大横幅（截图、简介、按钮），下面一排竖版牌，点哪张横幅换成哪张。
   小说和漫画两栏，竖版牌。
   MeguLit 已适配的（在 The Seed 里）只在作品旁边标一个小字。成人作品在服务那边就去掉了。
   下载复用聚合搜索（remote-aggregate.js），按日文原版和中文版分开列，进度汇进下载页，卡片上也显示。
   搜索复用库的在线搜索（library-online.js），库里的命中在它上面。
   去 AI 感：不要眉标、数字下面的说明、宽字距小标签、解释副标题；背景不垫封面模糊；不加常驻循环动画。 */
import {qqPillHTML,wireQQCard} from './qq-group.js';
import {openSeedDialog} from './the-seed.js';
import {recentGames} from './home-library.js';
import {STAR_MARK} from './detail-head.js';
import {mountHomeCards,cleanFirst,plot} from './home-cards.js';
import {cardify} from './holo-card.js';
import {exAttr} from './example-ruby.js';
import {mergeGames,gameTitle,developerName,resolveSeedCover,openSeedCatalog} from './seed-catalog.js';

const W={
 zh:{search:'搜游戏、小说、漫画',play:'开始游玩',download:'下载',
  adapted:'已适配的游戏',quote:'今天的一句',
  week:({time,chars,looks,words})=>'最近七天'+[time||chars?'读了 '+[time,chars].filter(Boolean).join('、'):'',looks?`查了 ${looks} 次词`:'',words?`记下 ${words} 个新词`:''].filter(Boolean).join('，'),
  hours:(h,m)=>h?`${h} 小时${m?` ${m} 分钟`:''}`:`${m} 分钟`,big:n=>n>=1e4?`${Math.round(n/1e3)/10} 万字`:`${n} 字`,
  feat:'精选推荐',lists:'新作与热门',hot:'热门新作',fresh:'新近发行',top:'好评如潮',because:t=>`因为你玩过 ${t}`,genres:'按类型浏览',novels:'小说',manga:'漫画',more:'全部',
  ok:'已适配',okTip:'MeguLit 已经适配这部',score:(r,v)=>`VNDB ${r}，${v>=1e4?`${Math.round(v/1e3)/10} 万`:v}人评分`,list:'、',join:'，',
  offline:'连不上 VNDB，过一会儿再打开首页试试',local:'库里',seed:'The Seed 是什么',downloading:p=>`下载中 ${p}%`,queued:'排队中',done:'下载完成',failed:'下载失败',
  finding:'正在找下载源…',progress:(a,b)=>`正在找下载源，${a} / ${b} 个站`,found:n=>`找到 ${n} 个`,none:'下载站里没找到这部',japanese:'日文原版',chineseEd:'中文版',
  get:'下载',open:'打开',sites:'去下载站里找',close:'关闭'},
 en:{search:'Search games, novels and manga',play:'Play',download:'Download',
  adapted:'Games MeguLit supports',quote:"Today's line",
  week:({time,chars,looks,words})=>'In the last 7 days you '+new Intl.ListFormat('en',{type:'conjunction'}).format([time?`read for ${time}${chars?` (${chars})`:''}`:chars?`read ${chars}`:'',looks?`looked up ${looks} words`:'',words?`saved ${words} new words`:''].filter(Boolean)),
  hours:(h,m)=>h?`${h} h${m?` ${m} min`:''}`:`${m} min`,big:n=>`${n.toLocaleString('en')} characters`,
  feat:'Featured & Recommended',lists:'New & Trending',hot:'Popular new releases',fresh:'New releases',top:'Top rated',because:t=>`Because you played ${t}`,genres:'Browse by genre',novels:'Novels',manga:'Manga',more:'See all',
  ok:'Supported',okTip:'MeguLit supports this game',score:(r,v)=>`VNDB ${r} from ${v.toLocaleString('en')} ratings`,list:', ',join:'. ',
  offline:'Could not reach VNDB. Open the home page again in a moment.',local:'In your library',seed:'What is The Seed',downloading:p=>`Downloading ${p}%`,queued:'Queued',done:'Downloaded',failed:'Download failed',
  finding:'Looking for downloads…',progress:(a,b)=>`Looking for downloads, ${a} of ${b} sites`,found:n=>`${n} found`,none:'No download site has this one',japanese:'Japanese original',chineseEd:'Chinese',
  get:'Download',open:'Open',sites:'Search the download sites',close:'Close'},
 ja:{search:'ゲーム、小説、漫画を検索',play:'プレイ',download:'ダウンロード',
  adapted:'対応済みのゲーム',quote:'今日の一文',
  week:({time,chars,looks,words})=>'この7日間：'+[time||chars?'読書 '+[time,chars].filter(Boolean).join('・'):'',looks?`辞書 ${looks}回`:'',words?`新しい単語 ${words}個`:''].filter(Boolean).join('、'),
  hours:(h,m)=>h?`${h}時間${m?`${m}分`:''}`:`${m}分`,big:n=>n>=1e4?`${Math.round(n/1e3)/10}万字`:`${n}字`,
  feat:'注目のおすすめ',lists:'新作と人気作',hot:'人気の新作',fresh:'新着',top:'高評価',because:t=>`${t} をプレイしたあなたに`,genres:'ジャンルから探す',novels:'小説',manga:'漫画',more:'すべて',
  ok:'対応済み',okTip:'MeguLit が対応しています',score:(r,v)=>`VNDB ${r}（${v>=1e4?`${Math.round(v/1e3)/10}万`:v}人）`,list:'・',join:'、',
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
 const {model,api,invoke,locale,esc,onLaunch,onDetail,toast}=ctx,t=homeWords(locale),labels=model.workLabels||{};
 /* 先去掉不在了的游戏再取最近玩的（recentGames 只留五部） */
 const last=recentGames(model.games.filter(g=>g.available!==false))[0]||null;
 const cleanups=[],byId=new Map(),pools={};let online=null,hub=null,stopHub=null,pop=null,tab='hot';
 main.classList.add('hd-on');
 const nav=[['feat',t.feat],['seed',t.adapted],['lists',t.lists],['genres',t.genres],['books',`${t.novels}${t.list}${t.manga}`]];
 main.innerHTML=`<div class="hd" data-home-discover>
  <header class="hd-band"><div class="hd-in">
   <nav class="hd-bar">${nav.map(([k,l])=>`<button type="button" class="hd-nav" data-go="${k}">${esc(l)}</button>`).join('')}
    <label class="hd-search"><input type="search" data-hd-search placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" autocomplete="off" spellcheck="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></label></nav>
  </div></header>
  <div class="hd-body"><div class="hd-in">
   <p class="hd-offline" hidden>${esc(t.offline)}</p>
   <section class="hd-sec hd-feat" data-sec="feat" aria-label="${esc(t.feat)}" hidden><div class="hc-stage"></div></section>
   <button type="button" class="hd-study" data-study hidden><span></span><i aria-hidden="true">→</i></button>
   <section class="hd-sec hd-adapted" data-sec="seed" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.adapted)}</h2><button type="button" class="hd-all" data-seed-all>${esc(t.more)}</button></div><div class="hd-row"></div></section>
   <section class="hd-sec hd-lists" data-sec="lists" hidden><div class="hd-head hd-tabs" role="tablist" aria-label="${esc(t.lists)}">${[['hot',t.hot],['fresh',t.fresh],['top',t.top]].map(([k,l])=>
    `<button type="button" class="hd-tab" role="tab" data-tab="${k}" aria-selected="${k===tab}">${esc(l)}</button>`).join('')}</div>
    <div class="hd-items"></div></section>
   <section class="hd-sec hd-quote" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.quote)}</h2></div><div class="hd-q-box"></div></section>
   <section class="hd-sec hd-because" hidden><div class="hd-head"><h2 class="hd-h"></h2></div><div class="hd-caps"></div></section>
   <section class="hd-sec hd-genres" data-sec="genres" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.genres)}</h2><div class="hd-gtabs"></div></div><div class="hd-spot" hidden></div><div class="hd-row" hidden></div></section>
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
 const known=list=>{for(const w of list||[])if(!byId.has(w.vndb))byId.set(w.vndb,w);return list||[];};

 /* 光晕跟着最近玩的那部；还没玩过就是库里的第一部 */
 {const shown=model.games.filter(g=>g.available!==false&&!g.hidden),glow=last||shown.find(g=>g.cover)||shown[0];if(glow)ctx.onGame?.(glow);}

 /* 牌：和首屏同一种（.tv-card.tv-holo，倾斜、反光）。重画时把不在页面上的牌的监听停掉 */
 const tilts=new Map();
 function holo(box){for(const [c,stop] of tilts)if(!c.isConnected){stop();tilts.delete(c);}box.querySelectorAll('.tv-holo').forEach(c=>{if(!tilts.has(c))tilts.set(c,cardify(c));});}
 cleanups.push(()=>{for(const stop of tilts.values())stop();tilts.clear();});
 const face=img=>`<span class="tv-face"><img alt="" ${img}><i class="tv-foil"></i><i class="tv-glare"></i></span>`;
 /* 竖版牌：封面，下面作品名和一行小字 */
 const pcard=(attrs,img,title,small='',cls='')=>`<div class="hd-pc ${cls}"><button type="button" class="hd-pc-card tv-card tv-holo" ${attrs} aria-label="${esc(title)}">${face(img)}</button><b>${esc(title)}</b>${small?`<small>${esc(small)}</small>`:''}</div>`;

 /* 最近七天的阅读：读了多久、多少字、查了几次词、记下几个新词；都没有就整行不显示 */
 {const now=new Date(),from=new Date(now.getFullYear(),now.getMonth(),now.getDate()-6),day=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,start=day(from),today=day(now);
  Promise.all([api('learning_activity',{range:'week',date:today}).catch(()=>[]),api('vocabulary').catch(()=>[])]).then(([days,vocab])=>{if(!alive())return;
   const sum=k=>(Array.isArray(days)?days:[]).filter(d=>d.day>=start&&d.day<=today).reduce((a,d)=>a+(Number(d[k])||0),0);
   const secs=sum('seconds'),chars=sum('characters'),looks=sum('lookups'),words=(Array.isArray(vocab)?vocab:[]).filter(v=>Number(v.created_at)*1000>=from.getTime()).length;
   if(secs<60&&!chars&&!looks&&!words)return;
   const b=$('.hd-study');b.firstChild.textContent=t.week({time:secs>=60?t.hours(Math.floor(secs/3600),Math.floor(secs%3600/60)):'',chars:chars?t.big(chars):'',looks,words});b.hidden=false;});}

 /* 已适配的游戏：The Seed 里有安全封面的，一部一张竖版牌，确认过的在前；库里有的打开详情，没有的拿名字去搜。
    名字和封面要问 VNDB，所以首页的推荐取到了（联网功能开着、连得上）才取 */
 const paintAdapted=()=>api('seed_catalog').then(r=>{if(!alive())return;
  const owned=new Map(model.games.filter(g=>g.vndbId&&!g.hidden).map(g=>[g.vndbId,g])),order=s=>s==='verified'||s==='owner-ok'?0:s==='read'?1:2;
  const list=mergeGames(r?.games||[]).filter(g=>g.vndb&&g.cover==='safe'&&gameTitle(g,locale)).sort((a,b)=>order(a.status)-order(b.status)).slice(0,6);
  if(list.length<4)return;
  const box=$('.hd-adapted .hd-row');
  box.innerHTML=list.map(g=>{const own=owned.get(g.vndb),name=gameTitle(g,locale);return pcard(own?`data-detail="${esc(own.id)}"`:`data-find="${esc(name)}"`,`data-seed="${esc(g.vndb)}"`,name,developerName(g.developers?.[0]||{},locale));}).join('');
  box.querySelectorAll('img[data-seed]').forEach(img=>resolveSeedCover(api,img.dataset.seed,'safe').then(src=>{if(src&&alive())img.src=src;}));
  holo(box);$('.hd-adapted').hidden=false;}).catch(()=>{});

 /* 新作与热门：两列紧凑列表（先排满左列），按钮在指着那一行时才露出来 */
 function paintList(){
  const list=(pools[tab]||[]).filter(w=>w.shots.length).slice(0,10),box=$('.hd-items');
  root.querySelectorAll('.hd-tab').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===tab)));
  box.style.setProperty('--rows',String(Math.max(1,Math.ceil(list.length/2))));
  box.innerHTML=list.map(w=>`<div class="hd-item" data-card="${esc(w.vndb)}"><span class="hd-cap-img"><img alt="" data-lazy="${esc(w.shots[0].thumb)}"><span class="hd-prog" hidden><span></span><i></i></span></span>
   <span class="hd-item-text"><b lang="ja">${esc(w.title)}</b>${sub(w)?`<small>${esc(sub(w))}</small>`:''}<em>${esc([kinds(w,2).join(t.list),date(w)].filter(Boolean).join(' · '))}</em></span>
   <span class="hd-item-end"><span class="hd-item-info">${w.rating>0&&w.votes>=50?`<span class="hd-score">${w.rating.toFixed(1)}</span>`:''}${ok(w)}</span>${primary(w,'hd-mini')}</span></div>`).join('');
  lazy(box);paintStates();
 }

 /* 今天的一句：收藏的句子（有译文、出处在库里的），按日期每天换一句；日文由 example-ruby.js 注音 */
 api('sentences',{}).then(rows=>{if(!alive())return;
  const games=new Map(model.games.filter(g=>!g.hidden).map(g=>[g.id,g]));
  const pool=(Array.isArray(rows)?rows:[]).filter(s=>s.text&&s.translation&&String(s.text).length<=60&&games.has(s.game_id));if(!pool.length)return;
  const s=pool[Math.floor((Date.now()-new Date().getTimezoneOffset()*6e4)/864e5)%pool.length],g=games.get(s.game_id),box=$('.hd-q-box');
  box.innerHTML=`<button type="button" class="hd-q" data-detail="${esc(g.id)}"><span class="hd-q-card tv-card tv-holo">${face(g.cover?`src="${esc(g.cover)}"`:'')}</span>
   <span class="hd-q-text"><span class="hd-q-ja" lang="ja"${exAttr(s.text,null,esc)}>${esc(s.text)}</span><span class="hd-q-tr">${esc(s.translation)}</span><span class="hd-q-src">${esc(g.title)}</span></span></button>`;
  holo(box);$('.hd-quote').hidden=false;}).catch(()=>{});

 /* 横版牌：截图，下面作品名、类型、评分和按钮 */
 const capsule=w=>`<div class="hd-cap tv-card tv-holo" data-card="${esc(w.vndb)}"><div class="tv-face"><span class="hd-cap-img"><img alt="" data-lazy="${esc(w.shots[0].url)}"><span class="hd-prog" hidden><span></span><i></i></span></span>
  <div class="hd-cap-body"><b lang="ja">${esc(w.title)}</b><small>${esc(sub(w)||kinds(w,3).join(t.list))}</small>
   <div class="hd-cap-foot">${w.rating>0&&w.votes>=50?`<span class="hd-score">${w.rating.toFixed(1)}</span>`:''}${ok(w)}${primary(w,'hd-mini')}</div></div><i class="tv-foil"></i><i class="tv-glare"></i></div></div>`;
 function fillCaps(box,list){box.innerHTML=list.map(capsule).join('');box.hidden=!list.length;lazy(box);holo(box);paintStates();}

 /* 按类型浏览：标题旁几个类型；选中的类型一张大横幅（清楚的截图、简介、按钮），下面一排竖版牌，点哪张横幅换成哪张 */
 let genre='',spotted='';
 function paintGenres(){
  const pool=[...byId.values()],keys=Object.keys(labels.genres||{}).filter(k=>pool.some(w=>w.genres?.includes(k))).slice(0,6);
  if(keys.length<3)return;
  $('.hd-gtabs').innerHTML=keys.map(k=>`<button type="button" class="hd-gtab" data-genre="${esc(k)}" aria-pressed="false">${esc(labels.genres[k][locale]||labels.genres[k].zh)}</button>`).join('');
  /* 先选一个和「因为你玩过」不重的类型 */
  const mine=last?.work?.genres?.slice(0,2)||[];$('.hd-genres').hidden=false;pickGenre(keys.find(k=>!mine.includes(k))||keys[0]);
 }
 function pickGenre(key){
  genre=key;root.querySelectorAll('.hd-gtab').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.genre===key)));
  api('home_feed',{genres:[key]}).then(r=>{if(!alive()||genre!==key)return;const shown=new Set([...root.querySelectorAll('.hd-because [data-card]')].map(c=>c.dataset.card));
   const list=known(r?.genre).filter(w=>!w.gameId&&!shown.has(w.vndb)),lead=list.find(w=>w.shots.length);
   if(!lead){$('.hd-spot').hidden=$('.hd-genres .hd-row').hidden=true;return;}
   spot(lead);const box=$('.hd-genres .hd-row'),rest=list.filter(w=>w!==lead&&w.cover&&w.shots.length).slice(0,6);
   box.innerHTML=rest.map(w=>pcard(`data-spot="${esc(w.vndb)}"`,`data-lazy="${esc(w.cover)}"`,w.title,sub(w)||kinds(w,2).join(t.list))).join('');box.hidden=rest.length<3;lazy(box);holo(box);}).catch(()=>{});
 }
 function spot(w){
  const box=$('.hd-spot');spotted=w.vndb;box.hidden=false;
  box.innerHTML=`<img class="hd-spot-img" alt=""><div class="hd-spot-text"><h3 class="hd-spot-title" lang="ja">${esc(w.title)}</h3>${sub(w)?`<p class="hd-sub">${esc(sub(w))}</p>`:''}
   <p class="hd-spot-syn"></p><p class="hd-line">${esc([scoreLine(w,locale),date(w)].filter(Boolean).join(t.join))}</p><div class="hd-acts">${primary(w,'hd-mid')}${ok(w)}</div><p class="hd-state" data-state-for="${esc(w.vndb)}" hidden></p></div>`;
  root.querySelectorAll('.hd-genres [data-spot]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.spot===w.vndb)));
  cleanFirst(w,fetchImage).then(shots=>{if(alive()&&spotted===w.vndb&&shots[0])show(box.querySelector('.hd-spot-img'),shots[0].url);});
  api('home_synopsis',{vndb:w.vndb,title:w.title,latin:w.latin,locale}).then(s=>{const p=box.querySelector('.hd-spot-syn');if(p&&spotted===w.vndb&&s?.text){p.textContent=plot(s.text);p.lang=s.lang||'';}}).catch(()=>{});
  paintStates();
 }

 /* 小说（排行榜的轻小说榜）和漫画（Bangumi），竖版牌；在库里的打开详情，不在的拿名字去搜 */
 const book=(x,src)=>pcard(x.gameId?`data-detail="${esc(x.gameId)}"`:`data-find="${esc(locale==='zh'&&x.zh||x.title)}"`,src,locale==='zh'&&x.zh||x.title,'','hd-book');
 function fillShelf(col,items,src){const box=root.querySelector(`[data-col="${col}"]`);if(items.length<5)return;
  box.querySelector('.hd-shelf').innerHTML=items.slice(0,5).map(x=>book(x,src(x))).join('');lazy(box);holo(box);box.hidden=false;$('.hd-pair').hidden=false;}
 api('charts_view',{board:'ln',source:'bangumi'}).then(r=>{if(alive())fillShelf('ln',(r?.items||[]).filter(x=>x.cover),x=>`src="${esc(x.cover)}"`);}).catch(()=>{});

 api('home_feed').then(r=>{
  if(!alive())return;
  for(const k of ['hot','fresh','top'])pools[k]=known(r?.[k]);
  const feat=known(r?.spotlight).filter(w=>w.shots.length);
  if(!feat.length&&!pools.hot.length){$('.hd-offline').hidden=!r?.offline;return;}
  /* 首屏卡牌：推荐位的作品，不够七张时用热门里有封面和截图的补 */
  const deal=[...feat,...pools.hot.filter(w=>!feat.includes(w))].filter(w=>w.cover&&w.shots.length);
  if(deal.length>=3){$('.hd-feat').hidden=false;
   const cards=mountHomeCards($('.hc-stage'),{works:deal,api,locale,esc,fetchImage,sub,kinds,ok,primary,date,scoreLine:w=>scoreLine(w,locale),paintStates});
   if(cards)cleanups.push(cards.stop);}
  if(pools.hot.length){$('.hd-lists').hidden=false;paintList();}
  paintGenres();paintAdapted();
  /* 漫画去掉同一部的不同版本（「灌篮高手」和「灌篮高手 完全版」） */
  const seen=[];fillShelf('manga',(r?.manga||[]).filter(x=>{const k=fold(x.zh||x.title);if(seen.some(s=>k.startsWith(s)||s.startsWith(k)))return false;seen.push(k);return true;}),x=>`data-lazy="${esc(x.cover)}"`);
  watchDownloads();
 }).catch(()=>{$('.hd-offline').hidden=false;});

 /* 因为你玩过 X：最近玩的那部的前两种类型 */
 {const keys=(last?.work?.genres||[]).slice(0,2);
  if(keys.length)api('home_feed',{genres:keys}).then(r=>{if(!alive())return;const list=known(r?.genre).filter(w=>w.shots.length&&!w.gameId).slice(0,4);if(list.length<4)return;
   $('.hd-because .hd-h').textContent=t.because(last.title);fillCaps($('.hd-because .hd-caps'),list);$('.hd-because').hidden=false;
   const ids=new Set(list.map(w=>w.vndb));root.querySelectorAll('.hd-genres [data-spot]').forEach(c=>{if(ids.has(c.dataset.spot))c.closest('.hd-pc').remove();});}).catch(()=>{});}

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
  if(b.dataset.tab){tab=b.dataset.tab;return paintList();}
  if(b.dataset.spot){const w=byId.get(b.dataset.spot);if(w)spot(w);return;}
  if('study' in b.dataset)return ctx.navigate?.('learning');
  if('seedAll' in b.dataset)return openSeedCatalog({api,locale,esc,toast});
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
