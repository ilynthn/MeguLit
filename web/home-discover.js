// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页。2026-12-17 店主：照 Steam 这类游戏平台的商店首页做，内容联网取（services/home-feed.cjs：VNDB 和 Bangumi 的公开数据）。
   顶上左边是分区切换（游戏、小说、漫画，和「新作与热门」同一种文字切换），右边一个搜索胶囊，搜的范围跟着分区走
   （2026-12-17 店主：问候、等级和继续玩那一行删了；板块导航那条横栏和牌桌割裂，也删了；「可以换成切换不同分区的首页展示 整体和游戏的一样」）。
   每个分区是一整套首页：牌桌发牌、主角牌和抽屉、下面的区块。换分区时牌收回牌堆，再发新分区的牌；记住上次停在哪个分区。
   小说用排行榜的轻小说榜（charts.cjs，Bangumi），漫画用 Bangumi 漫画（home-feed.cjs）；作者、简介、标签逐部问 Bangumi（home_subject），
   主角牌左边是封面大图，抽屉里作者、简介、标签、在线读（拿日文名搜小说漫画来源）和加入库（作为待读书，和发现页同一个 novel_wish_add）。
   外观照库：玻璃面板和圆角、酒红只给主按钮、金色做小强调、卡片悬停和库的封面一样上浮；背景压暗只听设置里的「背景变暗」。
   精选推荐是首屏的卡牌（home-cards.js）：竖版作品牌，翻开是信息牌（截图、简介、类型、评分、下载或开始游玩）。
   下半部分（2026-12-17 店主：「总感觉有点空洞」）：每段节奏不同，牌的样子和首屏一样（holo-card.js 的倾斜和反光），整页像一张桌子。
   新作与热门：和别的区块一样的标题，旁边三个文字切换（热门新作、新近发行、好评如潮，选中的下面一条细金线；按类型浏览也用它），两列紧凑列表，指着一行才露出按钮。
   因为你玩过 X：和最近玩的那部类型相同的高分作品，横版牌。按类型浏览：一个类型一张大横幅（截图、简介、按钮），下面一排竖版牌，点哪张横幅换成哪张。
   MeguLit 已适配的（在 The Seed 里）只在作品旁边标一个小字。成人作品在服务那边就去掉了。
   下载复用聚合搜索（remote-aggregate.js），按日文原版和中文版分开列，进度汇进下载页，卡片上也显示。
   搜索复用库的在线搜索（library-online.js），库里的命中在它上面。
   去 AI 感：不要眉标、数字下面的说明、宽字距小标签、解释副标题；背景不垫封面模糊；不加常驻循环动画。 */
import {openSeedDialog} from './the-seed.js';
import {recentGames} from './home-library.js';
import {recommend,tasteOf} from './home-recommend.js';
import {STAR_MARK} from './detail-head.js';
import {mountHomeCards,cleanFirst,localizedShots,plot} from './home-cards.js';
import {cardify} from './holo-card.js';
import {scriptConverter} from './novel-language-pair.js';

const W={
 zh:{parts:'分区',part:{game:'游戏',novel:'小说',manga:'漫画'},search:{game:'搜游戏',novel:'搜小说',manga:'搜漫画'},play:'开始游玩',download:'下载',
  read:{novel:'在线读',manga:'在线看'},wish:'加入库',inLib:'在库里',wishFail:'没加进去，过一会儿再试',bhot:'热门',bfresh:'新作',btop:'高分',
  bscore:(r,v)=>`Bangumi ${r}${v?`，${v} 人评分`:''}`,bgenres:{romance:'恋爱',fantasy:'奇幻',school:'校园',scifi:'科幻',mystery:'推理',action:'热血',daily:'日常'},
  feat:'精选推荐',lists:'新作与热门',hot:'热门新作',fresh:'新近发行',top:'好评如潮',because:t=>`因为你玩过 ${t}`,genres:'按类型浏览',more:'全部',
  ok:'已适配',okTip:'MeguLit 已经适配这部',score:(r,v)=>`VNDB ${r}，${v>=1e4?`${Math.round(v/1e3)/10} 万`:v}人评分`,list:'、',join:'，',
  loadingGames:'正在加载游戏推荐…',offline:'推荐暂时连不上，网络通了会自己换回来',again:'再试一次',trying:'正在重试…',
  resume:{game:'接着玩',novel:'接着读',manga:'接着看'},added:'最近加的',detail:'详情',openBook:'打开',lastPlay:x=>`上次玩：${x}`,lastRead:x=>`上次打开：${x}`,readTo:n=>`读到 ${n}%`,
  empty:{game:'库里还没有游戏',novel:'库里还没有小说',manga:'库里还没有漫画'},emptyHint:{game:'电脑上已经装好的游戏，加进来就能玩',novel:'电脑上有小说文件的话，导入就能读',manga:'电脑上有漫画文件的话，导入就能看'},addGame:'添加游戏',addBook:'导入小说和漫画',local:'库里',seed:'The Seed 是什么',downloading:p=>`下载中 ${p}%`,queued:'排队中',done:'下载完成',failed:'下载失败',
  finding:'正在找来源…',progress:(a,b)=>`正在找来源，${a} / ${b} 个站`,found:n=>`找到 ${n} 个`,none:'清单入口里没找到这部',japanese:'日文原版',chineseEd:'中文版',
  get:'下载',open:'查看文件',sites:'去清单入口找',close:'关闭'},
 en:{parts:'Sections',part:{game:'Games',novel:'Novels',manga:'Manga'},search:{game:'Search games',novel:'Search novels',manga:'Search manga'},play:'Play',download:'Download',
  read:{novel:'Read online',manga:'Read online'},wish:'Add to library',inLib:'In library',wishFail:"Couldn't add it. Try again in a moment.",bhot:'Popular',bfresh:'Newest',btop:'Top rated',
  bscore:(r,v)=>`Bangumi ${r}${v?` from ${v.toLocaleString('en')} ratings`:''}`,bgenres:{romance:'Romance',fantasy:'Fantasy',school:'School',scifi:'Sci-fi',mystery:'Mystery',action:'Action',daily:'Slice of life'},
  feat:'Featured & Recommended',lists:'New & Trending',hot:'Popular new releases',fresh:'New releases',top:'Top rated',because:t=>`Because you played ${t}`,genres:'Browse by genre',more:'See all',
  ok:'Supported',okTip:'MeguLit supports this game',score:(r,v)=>`VNDB ${r} from ${v.toLocaleString('en')} ratings`,list:', ',join:'. ',
  loadingGames:'Loading game recommendations…',offline:"Can't load recommendations right now. They'll come back once you're connected.",again:'Try again',trying:'Trying…',
  resume:{game:'Keep playing',novel:'Keep reading',manga:'Keep reading'},added:'Recently added',detail:'Details',openBook:'Open',lastPlay:x=>`Last played: ${x}`,lastRead:x=>`Last opened: ${x}`,readTo:n=>`${n}% read`,
  empty:{game:'No games in your library yet',novel:'No novels in your library yet',manga:'No manga in your library yet'},emptyHint:{game:'Add a game already on your PC and start playing',novel:'Import a novel file from your PC and start reading',manga:'Import manga files from your PC and start reading'},addGame:'Add a game',addBook:'Import novels and manga',local:'In your library',seed:'What is The Seed',downloading:p=>`Downloading ${p}%`,queued:'Queued',done:'Downloaded',failed:'Download failed',
  finding:'Looking for downloads…',progress:(a,b)=>`Looking for downloads, ${a} of ${b} sites`,found:n=>`${n} found`,none:'None of your list entries has this one',japanese:'Japanese original',chineseEd:'Chinese',
  get:'Download',open:'Browse files',sites:'Look in list entries',close:'Close'},
 ja:{parts:'カテゴリ',part:{game:'ゲーム',novel:'小説',manga:'漫画'},search:{game:'ゲームを検索',novel:'小説を検索',manga:'漫画を検索'},play:'プレイ',download:'ダウンロード',
  read:{novel:'オンラインで読む',manga:'オンラインで読む'},wish:'ライブラリに追加',inLib:'ライブラリにあります',wishFail:'追加できませんでした。しばらくしてからもう一度お試しください',bhot:'人気',bfresh:'新作',btop:'高評価',
  bscore:(r,v)=>`Bangumi ${r}${v?`（${v}人）`:''}`,bgenres:{romance:'恋愛',fantasy:'ファンタジー',school:'学園',scifi:'SF',mystery:'ミステリー',action:'バトル',daily:'日常'},
  feat:'注目のおすすめ',lists:'新作と人気作',hot:'人気の新作',fresh:'新着',top:'高評価',because:t=>`${t} をプレイしたあなたに`,genres:'ジャンルから探す',more:'すべて',
  ok:'対応済み',okTip:'MeguLit が対応しています',score:(r,v)=>`VNDB ${r}（${v>=1e4?`${Math.round(v/1e3)/10}万`:v}人）`,list:'・',join:'、',
  loadingGames:'おすすめのゲームを読み込み中…',offline:'おすすめを読み込めません。つながったら自動で元に戻ります',again:'もう一度試す',trying:'読み込み中…',
  resume:{game:'続きをプレイ',novel:'続きを読む',manga:'続きを読む'},added:'最近追加した作品',detail:'詳細',openBook:'開く',lastPlay:x=>`前回のプレイ：${x}`,lastRead:x=>`前回開いた日時：${x}`,readTo:n=>`${n}% まで読みました`,
  empty:{game:'ライブラリにゲームがまだありません',novel:'ライブラリに小説がまだありません',manga:'ライブラリに漫画がまだありません'},emptyHint:{game:'パソコンにあるゲームを追加すれば、すぐに遊べます',novel:'パソコンにある小説ファイルを取り込めば、すぐに読めます',manga:'パソコンにある漫画ファイルを取り込めば、すぐに読めます'},addGame:'ゲームを追加',addBook:'小説や漫画を取り込む',local:'ライブラリ',seed:'The Seed とは',downloading:p=>`ダウンロード中 ${p}%`,queued:'待機中',done:'ダウンロード完了',failed:'ダウンロード失敗',
  finding:'ダウンロード先を探しています…',progress:(a,b)=>`ダウンロード先を探しています（${a} / ${b} サイト）`,found:n=>`${n} 件`,none:'どのサイトにも見つかりません',japanese:'日本語版',chineseEd:'中国語版',
  get:'ダウンロード',open:'ファイルを見る',sites:'リストの入口で探す',close:'閉じる'}
};
export const homeWords=locale=>W[locale]||W.zh;
/* dealWait：小说、漫画分区发牌前最多等前七部的作者、简介多久（毫秒）；测试把它调短，不用真等两秒半。
   feedRetry：没取到时隔多久自己再问，问完最后一个就一直按最后一个的间隔问；localWait：第一次问了这么久还没回答，先摆出库里的 */
export const homeTiming={dealWait:2500,feedRetry:[3000,8000,20000,40000,60000,60000,300000],localWait:4000};

/* 文字比对：去掉空白和常见标点，全角半角统一 */
const fold=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/[\s　・·～〜~\-_:：!！?？「」『』()（）[\]【】]/g,'');
const tagsOf=work=>[...(work?.genres||[]),...(work?.themes||[])];
/* 评分一句话：评分人数太少（新作）时不说 */
export function scoreLine(w,locale){return w.rating>0&&w.votes>=50?homeWords(locale).score(w.rating.toFixed(2),w.votes):'';}
/* which release a result is: the service reads it from the name (release.language, services/remote-games/release-name.cjs); a result
   without it is told by the words in its name */
const editionOf=(name,alt,release)=>release?.language==='translated'?'zh':release?.language==='original'?'ja':/汉化|漢化|中文|简体|簡體|繁體|繁体|简中|繁中|官中|\bch[st]\b/i.test(name)?'zh':/日文|日语|日版|原版/.test(name)||(alt&&fold(name).includes(fold(alt)))?'ja':'zh';
/* 聚合搜索的结果里，名字对得上这部作品的，按发行版分开 */
export function sourceGroups(groups,work){
 const keys=[work.title,work.zh,work.latin].map(fold).filter(k=>k.length>1),seen=new Set(),out={ja:[],zh:[]};
 for(const g of groups||[])for(const item of g.items||[]){
  const name=fold(item.name);if(!item.url||seen.has(item.url)||!keys.some(k=>name.includes(k)))continue;seen.add(item.url);
  out[editionOf(item.name,work.title,item.release)].push({...item,site:g.name});
 }
 for(const k of ['ja','zh'])out[k].sort((a,b)=>Number(!!b.direct)-Number(!!a.direct));
 return out;
}
/* 2026-12-19 (owner: 主页会莫名其妙地时不时重新加载) 首页整页重画（牌重新发、在线列表重取）只在它画出来的东西变了时做：
   最近玩的那部（首屏、光晕、「因为你玩过」）、玩过的作品和它们的类型（推荐口味）、库里有哪些游戏（牌上开始游玩还是下载）、类型标签名、用户名。
   原来签名里是每部游戏的封面、标签、可用状态，后台补资料（封面、VNDB 标签、改名）一改到任何一部就整页重画，
   每次切回窗口取一次首页数据都可能撞上。搜索读当前的游戏列表（ctx.games），不靠重画更新。
   服务每次给的游戏顺序不一定相同，签名里的列表按名字排好再比。 */
export function homeDiscoverSignature(model){
 const games=model.games||[],shown=games.filter(g=>g.available!==false&&!g.hidden),last=recentGames(games.filter(g=>g.available!==false))[0]||null;
 const glow=last||shown.find(g=>g.cover)||shown[0]||null;
 const played=games.filter(g=>g.readingSeconds>0||g.characters>0||g.lastPlayedAt).map(g=>(g.vndbId||g.id)+':'+tagsOf(g.work).join()).sort();
 return JSON.stringify([last&&[last.id,last.title,last.cover?.length,tagsOf(last.work).join()],glow&&[glow.id,glow.cover?.length],played,
  games.map(g=>g.id+(g.hidden?':hidden':'')).sort(),Object.keys(model.workLabels?.genres||{}).join(),model.preferences?.username||'']);
}

/* 分区：上次停在哪个记在本机（只是界面状态） */
const PARTS=['game','novel','manga'],PART_KEY='megulit.homePart';
const readPart=()=>{try{const p=localStorage.getItem(PART_KEY);return PARTS.includes(p)?p:'game';}catch{return 'game';}};
/* 小说和漫画的类型：Bangumi 的用户标签里认这几类 */
const BOOK_GENRES=[['romance',/恋爱|恋愛|爱情|纯爱|ラブコメ/],['fantasy',/奇幻|魔法|异世界|異世界|ファンタジー/],['school',/校园|学园|学園|青春/],['scifi',/科幻|^SF$|机战/],
 ['mystery',/推理|悬疑|侦探|ミステリ/],['action',/热血|战斗|バトル|冒险/],['daily',/日常|搞笑|喜剧|コメディ/]];
/* 牌上只放说内容的标签：去掉「轻小说」「日本」这种人人都有的、「坑」「神作」这种评价、作品名、出版社和作者名、年份 */
const NOISE=/^(轻小说|小说|轻文学|ライトノベル|ラノベ|漫画|日漫|日本|日本漫画|系列|单行本|小说化|文库本|完结|已完结|连载中|未完结|.*坑|神作|经典|名作|佳作|有生之年|中文|台版|简体|繁体|日版|东立|长鸿|角川|.*文库|.*文庫|.*社|.*出版|\d+年?.*)$/;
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
 /* 搜索用当前的游戏列表：数据刷新但首页没重画时也搜得到新名字 */
 const games=()=>ctx.games?.()||model.games;
 /* 先去掉不在了的游戏再取最近玩的（recentGames 只留五部） */
 const last=recentGames(model.games.filter(g=>g.available!==false))[0]||null;
 const cleanups=[],byId=new Map(),pools={};let online=null,hub=null,stopHub=null,pop=null,tab='hot',part=readPart();
 main.classList.add('hd-on');
 main.innerHTML=`<div class="hd" data-home-discover>
  <header class="hd-band"><div class="hd-in"><div class="hd-band-row">
   <div class="hd-switch hd-parts" role="tablist" aria-label="${esc(t.parts)}">${PARTS.map(k=>`<button type="button" class="hd-sw" role="tab" data-part="${k}" aria-selected="${k===part}">${esc(t.part[k])}</button>`).join('')}</div>
   <label class="hd-search"><input type="search" data-hd-search placeholder="${esc(t.search[part])}" aria-label="${esc(t.search[part])}" autocomplete="off" spellcheck="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></label>
  </div></div></header>
  <div class="hd-body"><div class="hd-in">
   <p class="hd-pending" role="status" hidden>${esc(t.loadingGames)}</p>
   <div class="hd-offline" hidden><p role="status">${esc(t.offline)}</p><button type="button" class="hd-all" data-feed-again>${esc(t.again)}</button></div>
   <section class="hd-sec hd-feat" data-sec="feat" hidden><div class="hd-feat-in"><div class="hd-head"><h2 class="hd-h">${esc(t.feat)}</h2></div><div class="hc-stage"></div></div></section>
   <div class="hd-lower"><div class="hd-lower-in"><div class="hd-part" data-part="game"${part==='game'?'':' hidden'}>
   <div class="hd-local" hidden></div>
   <section class="hd-sec hd-genres" data-sec="genres" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.genres)}</h2><div class="hd-switch" data-genres></div></div><div class="hd-spot" hidden></div><div class="hd-row" hidden></div></section>
   <section class="hd-sec hd-because" hidden><div class="hd-head"><h2 class="hd-h"></h2></div><div class="hd-caps"></div></section>
   <section class="hd-sec hd-lists" data-sec="lists" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.lists)}</h2><div class="hd-switch" role="tablist" aria-label="${esc(t.lists)}">${[['hot',t.hot],['fresh',t.fresh],['top',t.top]].map(([k,l])=>
    `<button type="button" class="hd-sw" role="tab" data-tab="${k}" aria-selected="${k===tab}">${esc(l)}</button>`).join('')}</div></div>
    <div class="hd-items"></div></section>
   </div>
${['novel','manga'].map(k=>`<div class="hd-part" data-part="${k}"${part===k?'':' hidden'}>
    <div class="hd-local" hidden></div>
    <section class="hd-sec hd-genres" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.genres)}</h2><div class="hd-switch" data-bgenres></div></div><div class="hd-spot is-book" hidden></div><div class="hd-row" hidden></div></section>
    <section class="hd-sec hd-lists" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.lists)}</h2><div class="hd-switch" role="tablist" aria-label="${esc(t.lists)}">${[['hot',t.bhot],['fresh',t.bfresh],['top',t.btop]].map(([b,l])=>
     `<button type="button" class="hd-sw" role="tab" data-btab="${b}" aria-selected="${b==='hot'}">${esc(l)}</button>`).join('')}</div>${k==='novel'?`<button type="button" class="hd-all" data-charts="ln">${esc(t.more)}</button>`:''}</div>
     <div class="hd-items"></div></section>
</div>`).join('')}
   </div></div>
   <footer class="hd-foot"><button type="button" class="hd-link" data-seed-about>${esc(t.seed)}</button></footer>
  </div></div>
  <div class="hd-results" hidden><div class="hd-in"><section class="hd-hits" data-hits="local" hidden><h2 class="hd-hits-h">${esc(t.local)}<span class="hd-hits-n"></span></h2><div class="hd-hitlist"></div></section><div class="hd-online lm-online"></div></div></div></div>`;
 const root=main.querySelector('.hd'),$=s=>root.querySelector(s),G=s=>root.querySelector('.hd-part[data-part="game"] '+s),input=$('[data-hd-search]');
 const alive=()=>live?.root===root&&root.isConnected;
 const motion=()=>!matchMedia('(prefers-reduced-motion:reduce)').matches;

 /* 合用同一个图片请求；正要显示的预览先于排队中的封面。 */
 const queue=[],pending=new Map();let busy=0;
 const pump=()=>{while(busy<6&&queue.length){busy++;const job=queue.shift();job.running=true;
  Promise.resolve().then(()=>api('home_image',{url:job.url})).then(src=>{if(src)keep(job.url,src);job.done(src||'');},()=>job.done(''))
   .finally(()=>{pending.delete(job.url);busy--;pump();});}};
 function fetchImage(url,priority=false){
  if(String(url).startsWith('data:'))return Promise.resolve(url);
  if(images.has(url))return Promise.resolve(images.get(url));
  let job=pending.get(url);
  if(job){if(priority&&!job.running){const i=queue.indexOf(job);if(i>0){queue.splice(i,1);queue.unshift(job);}}return job.promise;}
  job={url};job.promise=new Promise(done=>{job.done=done;});pending.set(url,job);
  if(priority)queue.unshift(job);else queue.push(job);pump();return job.promise;
 }
 const show=(img,url)=>{if(!url){img.removeAttribute('src');return;}img.dataset.url=url;fetchImage(url).then(src=>{if(src&&alive()&&img.dataset.url===url){img.src=src;img.classList.add('in');}});};
 const watcher=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){watcher.unobserve(e.target);show(e.target,e.target.dataset.lazy);}},{root:main,rootMargin:'600px 0px'});
 const lazy=box=>box.querySelectorAll('img[data-lazy]').forEach(img=>watcher.observe(img));
 cleanups.push(()=>{watcher.disconnect();for(const job of queue.splice(0)){pending.delete(job.url);job.done('');}});

 const sub=w=>locale==='zh'?w.zh:locale==='en'&&w.latin!==w.title?w.latin:'';
 const kinds=(w,n=4)=>[...(w.genres||[]).map(k=>labels.genres?.[k]),...(w.themes||[]).map(k=>labels.themes?.[k])].filter(Boolean).slice(0,n).map(l=>l[locale]||l.zh);
 const date=w=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(w.released||''))return w.year?String(w.year):'';try{return new Intl.DateTimeFormat(locale==='zh'?'zh-CN':locale,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(w.released+'T00:00:00Z'));}catch{return w.released;}};
 const ok=w=>w.seed?`<span class="hd-ok" title="${esc(t.okTip)}">${esc(t.ok)}</span>`:'';
 /* 主按钮和库的一样（detail-head.js 的 dh-primary）：在库里的开始游玩，不在的下载 */
 const primary=(w,size='')=>`<div class="dh-primary-group hd-primary ${size}"><button type="button" class="dh-primary" ${w.gameId?`data-play="${esc(w.gameId)}"`:`data-get="${esc(w.vndb)}"`}>${STAR_MARK}<span class="dh-label">${esc(w.gameId?t.play:t.download)}</span></button></div>`;
 const known=list=>(list||[]).map(work=>{
  const w={...work,shots:localizedShots(work.shots||[],locale)};
  if(!byId.has(w.vndb))byId.set(w.vndb,w);
  return w;
 });

 /* 光晕跟着最近玩的那部；还没玩过就是库里的第一部 */
 {const shown=model.games.filter(g=>g.available!==false&&!g.hidden),glow=last||shown.find(g=>g.cover)||shown[0];if(glow)ctx.onGame?.(glow);}

 /* 牌：和首屏同一种（.tv-card.tv-holo，倾斜、反光）。重画时把不在页面上的牌的监听停掉 */
 const tilts=new Map();
 function holo(box){for(const [c,stop] of tilts)if(!c.isConnected){stop();tilts.delete(c);}box.querySelectorAll('.tv-holo').forEach(c=>{if(!tilts.has(c))tilts.set(c,cardify(c));});}
 cleanups.push(()=>{for(const stop of tilts.values())stop();tilts.clear();});
 const face=img=>`<span class="tv-face"><img alt="" ${img}></span>`;
 /* 竖版牌：封面，下面作品名和一行小字 */
 const pcard=(attrs,img,title,small='',cls='',art=face(img))=>`<div class="hd-pc ${cls}"><button type="button" class="hd-pc-card tv-card tv-holo" ${attrs} aria-label="${esc(title)}">${art}</button><b>${esc(title)}</b>${small?`<small>${esc(small)}</small>`:''}</div>`;

 /* 新作与热门：两列紧凑列表（先排满左列），按钮在指着那一行时才露出来 */
 function paintList(){
  const list=(pools[tab]||[]).filter(w=>w.shots.length).slice(0,10),box=G('.hd-items');
  root.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===tab)));
  box.style.setProperty('--rows',String(Math.max(1,Math.ceil(list.length/2))));
  box.innerHTML=list.map(w=>`<div class="hd-item" data-card="${esc(w.vndb)}"><span class="hd-cap-img"><img alt="" data-lazy="${esc(w.shots[0].thumb)}"><span class="hd-prog" hidden><span></span><i></i></span></span>
   <span class="hd-item-text"><b lang="ja">${esc(w.title)}</b>${sub(w)?`<small>${esc(sub(w))}</small>`:''}<em>${esc([kinds(w,2).join(t.list),date(w)].filter(Boolean).join(' · '))}</em></span>
   <span class="hd-item-end"><span class="hd-item-info">${w.rating>0&&w.votes>=50?`<span class="hd-score">${w.rating.toFixed(1)}</span>`:''}${ok(w)}</span>${primary(w,'hd-mini')}</span></div>`).join('');
  lazy(box);paintStates();
 }

 /* 横版牌：截图，下面作品名、类型、评分和按钮 */
 const capsule=w=>`<div class="hd-cap tv-card tv-holo" data-card="${esc(w.vndb)}"><div class="tv-face"><span class="hd-cap-img"><img alt="" data-lazy="${esc(w.shots[0].url)}"><span class="hd-prog" hidden><span></span><i></i></span></span>
  <div class="hd-cap-body"><b lang="ja">${esc(w.title)}</b><span class="hd-cap-sub">${esc(sub(w)||kinds(w,3).join(t.list))}</span>
   <div class="hd-cap-foot">${w.rating>0&&w.votes>=50?`<span class="hd-score">${w.rating.toFixed(1)}</span>`:''}${ok(w)}${primary(w,'hd-mini')}</div></div></div></div>`;
 function fillCaps(box,list){box.innerHTML=list.map(capsule).join('');box.hidden=!list.length;lazy(box);holo(box);paintStates();}

 /* 按类型浏览：标题旁几个类型；选中的类型一张大横幅（清楚的截图、简介、按钮），下面一排竖版牌，点哪张横幅换成哪张 */
 let genre='',spotted='';
 function paintGenres(){
  const pool=[...byId.values()],keys=Object.keys(labels.genres||{}).filter(k=>pool.some(w=>w.genres?.includes(k))).slice(0,6);
  if(keys.length<3)return;
  G('[data-genres]').innerHTML=keys.map(k=>`<button type="button" class="hd-sw" data-genre="${esc(k)}" aria-pressed="false">${esc(labels.genres[k][locale]||labels.genres[k].zh)}</button>`).join('');
  /* 先选一个和「因为你玩过」不重的类型 */
  const mine=last?.work?.genres?.slice(0,2)||[];G('.hd-genres').hidden=false;pickGenre(keys.find(k=>!mine.includes(k))||keys[0]);
 }
 function pickGenre(key){
  genre=key;root.querySelectorAll('[data-genre]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.genre===key)));
  api('home_feed',{genres:[key]}).then(r=>{if(!alive()||genre!==key)return;const shown=new Set([...root.querySelectorAll('.hd-because [data-card]')].map(c=>c.dataset.card));
   const list=known(r?.genre).filter(w=>!w.gameId&&!shown.has(w.vndb)),lead=list.find(w=>w.shots.length);
   if(!lead){G('.hd-spot').hidden=G('.hd-genres .hd-row').hidden=true;return;}
   /* 横幅那部也留在下面一排里（选中），点过别的还能点回来（Codex #2529 P2） */
   const box=G('.hd-genres .hd-row'),rest=list.filter(w=>w.cover&&w.shots.length).slice(0,6);
   box.innerHTML=rest.map(w=>pcard(`data-spot="${esc(w.vndb)}"`,`data-lazy="${esc(w.cover)}"`,w.title,sub(w)||kinds(w,2).join(t.list))).join('');box.hidden=rest.length<3;lazy(box);holo(box);spot(lead);}).catch(()=>{});
 }
 function spot(w){
  const box=G('.hd-spot');spotted=w.vndb;box.hidden=false;
  box.innerHTML=`<img class="hd-spot-img" alt=""><div class="hd-spot-text"><h3 class="hd-spot-title" lang="ja">${esc(w.title)}</h3>${sub(w)?`<p class="hd-sub">${esc(sub(w))}</p>`:''}
   <p class="hd-spot-syn"></p><p class="hd-line">${esc([scoreLine(w,locale),date(w)].filter(Boolean).join(t.join))}</p><div class="hd-acts">${primary(w,'hd-mid')}${ok(w)}</div><p class="hd-state" data-state-for="${esc(w.vndb)}" hidden></p></div>`;
  root.querySelectorAll('.hd-genres [data-spot]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.spot===w.vndb)));
  cleanFirst(w,fetchImage,locale).then(shots=>{if(alive()&&spotted===w.vndb&&shots[0])show(box.querySelector('.hd-spot-img'),shots[0].url);});
  api('home_synopsis',{vndb:w.vndb,title:w.title,latin:w.latin,locale}).then(s=>{const p=box.querySelector('.hd-spot-syn');if(p&&spotted===w.vndb&&s?.text){p.textContent=plot(s.text);p.lang=s.lang||'';}}).catch(()=>{});
  paintStates();
 }

 /* 游戏分区：推荐位和热门（首屏的牌），下面的榜、因为你玩过、按类型浏览；第一次进这个分区时才取 */
 /* 没取到（刚装好、网络还没通）：说一句连不上，先摆出库里的作品（showLocal）；隔一阵自己再问，点「再试一次」、系统说网络恢复了、
    切回窗口时马上问，取到了收掉这些、接着往下排。三个分区各问各的，每个分区一个循环 */
 const loops={},missing=new Set();
 const wake=(kind,asked=false)=>{const l=loops[kind];if(!l)return;l.again=true;l.asked||=asked;l.go?.();notice();};
 const wakeAll=()=>{for(const kind of PARTS)wake(kind);},seen=()=>{if(!document.hidden)wakeAll();};
 window.addEventListener('online',wakeAll);document.addEventListener('visibilitychange',seen);
 cleanups.push(()=>{window.removeEventListener('online',wakeAll);document.removeEventListener('visibilitychange',seen);});
 function notice(){const b=$('[data-feed-again]'),busy=!!loops[part]?.asked;$('.hd-offline').hidden=!missing.has(part);b.disabled=busy;b.textContent=busy?t.trying:t.again;}
 async function untilReached(kind,ask){
  const l=loops[kind]={again:false,asked:false,go:null},slow=setTimeout(()=>showLocal(kind),homeTiming.localWait);
  cleanups.push(()=>{clearTimeout(slow);l.go?.();});
  for(let i=0;;i++){
   /* 点的那次至少转半秒：断网时马上就失败，按钮一闪看不出试过 */
   const asked=l.asked;l.again=false;
   const [r]=await Promise.all([ask(i>0).catch(()=>null),asked&&new Promise(done=>setTimeout(done,500))]);
   clearTimeout(slow);if(!alive())return null;
   if(r){delete loops[kind];missing.delete(kind);notice();const box=localBox(kind);box.hidden=true;box.innerHTML='';wakeAll();return r;}
   /* 问的途中又点了：那一次可能是断网时发出去的，接着再问一次 */
   if(!l.again)l.asked=false;
   if(kind==='game')gameSettled=true;
   missing.add(kind);notice();showLocal(kind);
   if(!l.again)await new Promise(done=>{const timer=setTimeout(done,homeTiming.feedRetry[Math.min(i,homeTiming.feedRetry.length-1)]);l.go=()=>{clearTimeout(timer);done();};});
   l.go=null;if(!alive())return null;
  }
 }

 /* 连不上时先给他自己库里的：最近打开的一部是横幅（和小说漫画的类型横幅同一个样子），其余的和最近加的是竖版牌，点了去详情；
    库里没有这一类时给添加的入口 */
 const localBox=kind=>root.querySelector(`.hd-part[data-part="${kind}"]>.hd-local`);
 async function localItems(kind){
  if(kind==='game')return games().filter(g=>g.available!==false&&!g.hidden).map(g=>({id:g.id,work:g.workId||g.id,title:g.title,sub:zhName(g),cover:g.cover,at:g.lastPlayedAt||g.lastLaunchedAt||0,added:g.addedOrder||0,
   small:kinds(g.work||{},2).join(t.list),game:g}));
  const books=await api('novel_shelf',{locale,peek:true}).then(r=>r?.books||[],()=>[]);
  return books.filter(b=>(b.classification?.kind==='comic')===(kind==='manga')).map(b=>({id:b.id,work:b.id,title:b.title,sub:'',cover:b.cover,at:b.lastOpenedAt||0,added:b.addedAt||0,small:b.author||'',percent:Math.round((b.progress?.percent||0)*100)}));
 }
 async function showLocal(kind){
  const box=localBox(kind);if(!alive()||!loops[kind]||box.childElementCount)return settle(kind);
  const seenWorks=new Set(),items=(await localItems(kind)).sort((a,b)=>b.at-a.at||b.added-a.added).filter(x=>!seenWorks.has(x.work)&&seenWorks.add(x.work));
  /* 没有封面的用库里那套布面封面（novel-shelf.js 的 plainCover，样式在 novel-plain-cover.css） */
  const plain=items.some(x=>!x.cover)?(await import('./novel-shelf.js').catch(()=>null))?.plainCover:null;
  if(plain&&!document.querySelector('link[href$="novel-plain-cover.css"]'))document.head.append(Object.assign(document.createElement('link'),{rel:'stylesheet',href:'novel-plain-cover.css'}));
  if(!alive()||!loops[kind]||box.childElementCount)return;
  const open=x=>`${kind==='game'?'data-detail':'data-book'}="${esc(x.id)}"`,art=x=>x.cover||!plain?face(x.cover?`src="${esc(x.cover)}"`:'hidden'):`<span class="tv-face">${plain({title:x.title,author:kind==='game'?'':x.small},esc,kind==='manga'?'is-comic':'')}</span>`,row=list=>`<div class="hd-row">${list.map(x=>pcard(open(x),'',x.title,x.small,'',art(x))).join('')}</div>`;
  const played=items.filter(x=>x.at),[lead,...rest]=played,again=rest.slice(0,6),shown=new Set([lead,...again]),added=items.filter(x=>!shown.has(x)).sort((a,b)=>b.added-a.added).slice(0,played.length?6:12);
  const section=(title,html)=>`<section class="hd-sec"><div class="hd-head"><h2 class="hd-h">${esc(title)}</h2></div>${html}</section>`;
  const when=x=>ctx.relativeTime?(kind==='game'?t.lastPlay:t.lastRead)(ctx.relativeTime(x.at)):'';
  const banner=x=>`<div class="hd-spot is-book"><div class="hd-spot-text"><h3 class="hd-spot-title" lang="ja">${esc(x.title)}</h3>${x.sub?`<p class="hd-sub">${esc(x.sub)}</p>`:''}
    <p class="hd-spot-syn"></p><p class="hd-line">${esc([x.small,when(x),x.percent?t.readTo(x.percent):''].filter(Boolean).join(' · '))}</p>
    <div class="hd-acts">${kind==='game'?primary({gameId:x.id},'hd-mid')+`<button type="button" class="dh-secondary hd-wish" ${open(x)}>${esc(t.detail)}</button>`
     :`<div class="dh-primary-group hd-primary hd-mid"><button type="button" class="dh-primary" ${open(x)}>${STAR_MARK}<span class="dh-label">${esc(t.openBook)}</span></button></div>`}</div></div>
    <span class="hd-spot-card tv-card tv-holo">${art(x)}</span></div>`;
  box.innerHTML=items.length?(lead?section(t.resume[kind],banner(lead)+(again.length?row(again):'')):'')+(added.length?section(t.added,row(added)):'')
   :`<section class="hd-sec hd-empty"><h2 class="hd-h">${esc(t.empty[kind])}</h2><p>${esc(t.emptyHint[kind])}</p><div class="dh-primary-group hd-primary hd-mid"><button type="button" class="dh-primary" data-local-add="${kind}">${STAR_MARK}<span class="dh-label">${esc(kind==='game'?t.addGame:t.addBook)}</span></button></div></section>`;
  box.hidden=false;holo(box);settle(kind);
  if(lead?.game)synopsisOf(lead.game).then(s=>{const p=box.querySelector('.hd-spot-syn');if(p&&s){p.textContent=s.text;p.lang=s.lang;}});
 }
 /* 牌桌空着：收起来，放开换分区时钉住的高度 */
 function settle(kind){if(!alive()||kind!==part||!loops[kind])return;if(missing.has(kind))$('.hd-pending').hidden=true;if(cards)return;$('.hd-feat').hidden=true;glides.forEach(g=>g.release());}

 let gameRequest=null,gameSettled=false,missedOnce=false;
 const gameDeal=()=>gameRequest??=(because(),untilReached('game',retry=>{missedOnce=retry;return api('home_feed',retry?{retry}:undefined).then(r=>r&&!r.offline&&(r.hot?.length||r.spotlight?.length)?r:null);})).then(r=>{
  if(!alive())return [];
  if(missedOnce)because(true);
  for(const k of ['hot','fresh','top'])pools[k]=known(r?.[k]);
  const feat=known(r?.spotlight).filter(w=>w.shots.length);
  if(pools.hot.length){G('.hd-lists').hidden=false;paintList();}
  paintGenres();watchDownloads();
  /* 首屏卡牌（精选推荐）：推荐位、热门、好评、新作里有封面和截图的，按本地游玩记录排（home-recommend.js）。
     玩过的看时长和读过的字数，口味取它们的类型和题材；玩过的那部不再推荐，库里的排到最后 */
  const played=model.games.filter(g=>g.readingSeconds>0||g.characters>0||g.lastPlayedAt);
  const taste=tasteOf(played.map(g=>({tags:[...(g.work?.genres||[]),...(g.work?.themes||[])],weight:1+Math.log1p((g.readingSeconds||0)/3600)+Math.log1p((g.characters||0)/1e4)})));
  const pool=[...new Set([...feat,...pools.hot,...pools.top,...pools.fresh])].filter(w=>w.cover&&w.shots.length);
  return recommend(pool,{key:w=>w.vndb,tags:w=>[...(w.genres||[]),...(w.themes||[])],score:w=>w.rating,votes:w=>w.votes,owned:w=>!!w.gameId,taste,done:new Set(played.map(g=>g.vndbId).filter(Boolean))});
 }).catch(error=>{console.warn('home feed',error);return [];}).finally(()=>{gameSettled=true;});
 const gameCards=works=>({works,api,locale,esc,fetchImage,sub,kinds,ok,primary,date,scoreLine:w=>scoreLine(w,locale),paintStates});

 /* 因为你玩过 X：最近玩的那部的前两种类型 */
 function because(retry=false){const keys=(last?.work?.genres||[]).slice(0,2);
  if(keys.length)api('home_feed',{genres:keys,...(retry?{retry}:{})}).then(r=>{if(!alive())return;const list=known(r?.genre).filter(w=>w.shots.length&&!w.gameId).slice(0,4);if(list.length<4)return;
   G('.hd-because .hd-h').textContent=t.because(last.title);fillCaps(G('.hd-because .hd-caps'),list);G('.hd-because').hidden=false;
   const ids=new Set(list.map(w=>w.vndb));root.querySelectorAll('.hd-genres [data-spot]').forEach(c=>{if(ids.has(c.dataset.spot))c.closest('.hd-pc').remove();});}).catch(()=>{});}

 /* 小说和漫画分区：列表来自排行榜的轻小说榜和 Bangumi 漫画；作者、简介、标签逐部问 Bangumi（一次最多四部，问过的记在条目上） */
 const shelves={},asks=[];let asking=0;
 const askNext=()=>{while(asking<4&&asks.length){asking++;asks.shift()().finally(()=>{asking--;askNext();});}};
 /* Bangumi 的中文简介常是台版繁体：简体界面下转成简体（小说双语对照那套 opencc，第一次用到才加载词典）；日文简介不动。
    本来就是简体的不转：换掉的字够多（至少三个、占汉字的 3%）才算繁体。「著」一律不换（简繁混着写的简介里，tw→cn 会把「所著」改成「所着」） */
 const traditional=(a,b)=>{let n=0,han=0;for(let i=0;i<a.length;i++){if(/\p{Script=Han}/u.test(a[i]))han++;if(a[i]!==b[i])n++;}return n>=3&&n>=han*.03;};
 const hans=text=>locale==='zh'&&text&&!/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)?scriptConverter('Hans').then(c=>{let out=c?c(text):text;if(out.length===text.length)out=[...out].map((x,i)=>text[i]==='著'?'著':x).join('');return traditional(text,out)?out:text;},()=>text):Promise.resolve(text);
 const detail=it=>it.asked??=new Promise(done=>{asks.push(()=>api('home_subject',{id:it.sid}).then(async d=>{if(d)Object.assign(it,{author:String(d.author||d.artist||'').replace(/\s*[（(][^）)]*[）)]/g,''),summary:await hans(d.summary||''),
  tags:d.tags||[],big:d.cover||'',year:it.year||d.year||0,score:it.score||d.score||0,votes:it.votes||d.votes||0,publisher:d.publisher||'',isbn:d.isbn||'',comic:d.comic});done(it);},()=>done(it)));askNext();});
 /* 漫画去掉同一部的不同版本（「灌篮高手」和「灌篮高手 完全版」） */
 const distinct=list=>{const seen=[];return list.filter(x=>{const k=fold(x.zh||x.title);if(seen.some(s=>k.startsWith(s)||s.startsWith(k)))return false;seen.push(k);return true;});};
 const loadShelf=kind=>shelves[kind]??=untilReached(kind,retry=>(kind==='novel'
  ?api('charts_view',{board:'ln',source:'bangumi'}).then(r=>(r?.items||[]).filter(x=>x.cover&&/^bgm:\d+$/.test(x.id)).map(x=>({kind:'novel',key:'bgm'+x.id.slice(4),sid:x.id.slice(4),title:x.title,zh:x.zh,cover:x.cover,score:x.score,votes:x.votes,year:x.year})))
  :api('home_feed',{manga:true,...(retry?{retry}:{})}).then(r=>distinct(r?.manga||[]).filter(x=>/^bgm\d+$/.test(x.id)).map(x=>({kind:'manga',key:x.id,sid:x.id.slice(3),title:x.title,zh:x.zh,cover:x.cover,score:x.score,votes:0,year:0})))).then(list=>list.length?list:null)).then(list=>list||[]);
 const bsub=w=>locale==='zh'&&w.zh&&w.zh!==w.title?w.zh:'';
 /* Bangumi 的标签换成类型的键（和书架分类、按类型浏览同一套：romance、fantasy…），精选推荐拿它和阅读记录比口味 */
 const bookKeys=w=>BOOK_GENRES.filter(([,re])=>(w.tags||[]).some(x=>re.test(x))).map(([k])=>k);
 const tagsFor=(w,n)=>(w.tags||[]).filter(x=>!NOISE.test(x)&&![w.author,w.publisher].some(p=>p&&p.includes(x))&&![w.title,w.zh].some(p=>p&&fold(p).includes(fold(x)))).slice(0,n);
 const bscore=w=>w.score>0?`<span class="hd-score" title="${esc(t.bscore(w.score.toFixed(1),w.votes))}">${w.score.toFixed(1)}</span>`:'';
 const byline=w=>[w.author,w.year||''].filter(Boolean).join(' · ');
 /* 在线读：拿日文名去搜小说漫画来源（搜索框的范围就是这个分区）；加入库：作为待读书 */
 const readBtn=(w,kind,size)=>`<div class="dh-primary-group hd-primary ${size}"><button type="button" class="dh-primary" data-find="${esc(w.title)}">${STAR_MARK}<span class="dh-label">${esc(t.read[kind])}</span></button></div>`;
 /* 已经在库里的（之前加过，或这次刚加的，书号记在条目上）直接是「在库里」，点了打开那本书（Codex #2531 P2） */
 const wishBtn=(w,cls)=>w.bookId?`<button type="button" class="dh-secondary ${cls}" data-book="${esc(w.bookId)}">${esc(t.inLib)}</button>`:`<button type="button" class="dh-secondary ${cls}" data-wish="${esc(w.key)}">${esc(t.wish)}</button>`;
 const bookById=new Map();
 function bookPart(kind){
  const P=root.querySelector(`.hd-part[data-part="${kind}"]`),q=s=>P.querySelector(s),items=[];let btab='hot',bgenre='',spotKey='';
  const lists={hot:()=>items,fresh:()=>items.filter(w=>w.year).sort((a,b)=>b.year-a.year),top:()=>items.filter(w=>w.score>0).sort((a,b)=>b.score-a.score)};
  function paint(){const list=lists[btab]().slice(0,10),box=q('.hd-items');
   P.querySelectorAll('[data-btab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.btab===btab)));
   box.style.setProperty('--rows',String(Math.max(1,Math.ceil(list.length/2))));
   box.innerHTML=list.map(w=>`<div class="hd-item is-book" data-card="${esc(w.key)}"><span class="hd-cap-img"><img alt="" data-lazy="${esc(w.big||w.cover)}"></span>
    <span class="hd-item-text"><b lang="ja">${esc(w.title)}</b>${bsub(w)?`<small>${esc(bsub(w))}</small>`:''}<em>${esc(byline(w))}</em></span>
    <span class="hd-item-end"><span class="hd-item-info">${bscore(w)}</span>${readBtn(w,kind,'hd-mini')}</span></div>`).join('');lazy(box);}
  /* 按类型浏览：标签对得上的类型（够排满一排的六部优先，不够两类时至少四部）；选中的类型一张横幅（左边字，右边清楚的封面牌），下面一排竖版牌 */
  function genres(){const count=re=>items.filter(w=>w.summary&&w.tags?.some(x=>re.test(x))).length,enough=n=>BOOK_GENRES.filter(([,re])=>count(re)>=n).map(([k])=>k);
   const keys=(enough(6).length>=2?enough(6):enough(4)).slice(0,6);
   if(keys.length<2)return;q('[data-bgenres]').innerHTML=keys.map(k=>`<button type="button" class="hd-sw" data-bgenre="${k}" aria-pressed="false">${esc(t.bgenres[k])}</button>`).join('');
   q('.hd-genres').hidden=false;pick(keys[0]);}
  function pick(k){bgenre=k;P.querySelectorAll('[data-bgenre]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.bgenre===k)));
   const re=BOOK_GENRES.find(g=>g[0]===k)[1],list=items.filter(w=>w.tags?.some(x=>re.test(x))&&w.summary);if(!list.length)return;
   /* 横幅那部也留在下面一排里（选中），点过别的还能点回来 */
   const row=q('.hd-genres .hd-row'),rest=list.slice(0,6);
   row.innerHTML=rest.map(w=>pcard(`data-bspot="${esc(w.key)}"`,`data-lazy="${esc(w.big||w.cover)}"`,w.title,bsub(w)||w.author||'')).join('');row.hidden=rest.length<3;lazy(row);holo(row);spot(list[0]);}
  function spot(w){spotKey=w.key;const box=q('.hd-spot');box.hidden=false;
   box.innerHTML=`<div class="hd-spot-text"><h3 class="hd-spot-title" lang="ja">${esc(w.title)}</h3>${bsub(w)?`<p class="hd-sub">${esc(bsub(w))}</p>`:''}
    <p class="hd-spot-syn" lang="${/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(w.summary)?'ja':'zh'}">${esc(plot(w.summary))}</p><p class="hd-line">${esc(byline(w))}</p>
    <div class="hd-acts">${readBtn(w,kind,'hd-mid')}${wishBtn(w,'hd-wish')}</div></div>
    <span class="hd-spot-card tv-card tv-holo">${face(`data-lazy="${esc(w.big||w.cover)}"`)}</span>`;lazy(box);holo(box);mark();}
  const mark=()=>P.querySelectorAll('[data-bspot]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.bspot===spotKey)));
  /* 主角牌抽屉里的字：作者和年份、简介、评分和标签；简介和标签问到了再填 */
  const text=w=>`<h3 class="hc-title" lang="ja">${esc(w.title)}</h3>${bsub(w)?`<p class="hc-sub">${esc(bsub(w))}</p>`:''}<p class="hc-by"></p><p class="hc-syn"></p><p class="hc-meta"></p>
   <div class="hc-acts">${readBtn(w,kind,'hd-mid')}${wishBtn(w,'hc-more')}</div>`;
  const fill=(w,box)=>detail(w).then(()=>{if(box.dataset.for!==w.key)return;box.querySelector('.hc-by').textContent=byline(w);
   const syn=box.querySelector('.hc-syn');syn.textContent=plot(w.summary||'');syn.lang=/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(w.summary||'')?'ja':'zh';
   box.querySelector('.hc-meta').innerHTML=bscore(w)+tagsFor(w,3).map(x=>`<span class="hc-kind">${esc(x)}</span>`).join('');});
  let ready=null;
  return {deal:()=>ready??=loadShelf(kind).then(async list=>{
    if(!alive())return [];items.push(...list);for(const w of list)bookById.set(w.key,w);if(!list.length)return [];
    q('.hd-lists').hidden=false;paint();
    /* 哪些已经作为待读书在库里 */
    const owned=await api('novel_wish_find',{provider:'bangumi',ids:list.map(w=>w.sid)}).catch(()=>({}));for(const w of list)if(owned?.[w.sid])w.bookId=owned[w.sid];
    /* 精选推荐（home-recommend.js）：口味来自书架上这一类书的阅读记录（打开过、读到的进度，类型和题材），只读本地（peek 不拉起后台补全）。
       前三十部的标签最多等 homeTiming.dealWait（两秒半），排好取前十七部发牌（首屏一手牌按栏宽最多摆这么多）；读过的不再推荐，库里的排到最后 */
    const shelf=api('novel_shelf',{locale,peek:true}).then(r=>r?.books||[],()=>[]);
    const pool=list.slice(0,30);await Promise.race([Promise.all(pool.map(detail)),new Promise(r=>setTimeout(r,homeTiming.dealWait))]);
    Promise.all(pool.map(detail)).then(()=>{if(alive()){genres();paint();}});
    const read=(await shelf).filter(b=>b.classification?.kind===(kind==='novel'?'novel':'comic')).map(b=>({b,weight:(b.lastOpenedAt?1:0)+3*(b.progress?.percent||0)})).filter(x=>x.weight>0);
    const taste=tasteOf(read.map(({b,weight})=>({tags:[...(b.classification.genres||[]),...(b.classification.themes||[])],weight})));
    const readIds=new Set(read.flatMap(({b})=>[b.id,...(b.editions||[]).map(e=>e.id)]));
    /* 发的就是这些条目本身：两秒半后才到的作者、简介也接得回牌上（Codex #2531 P2） */
    return recommend(pool,{key:w=>w.key,tags:bookKeys,score:w=>w.score,votes:w=>w.votes,owned:w=>!!w.bookId,taste,done:new Set(pool.filter(w=>w.bookId&&readIds.has(w.bookId)).map(w=>w.key))}).slice(0,17);}),
   cards:works=>({book:true,works,api,locale,esc,fetchImage,text,fill,art:w=>detail(w).then(()=>w.big||w.cover),paintStates:()=>{}}),
   tab:k=>{btab=k;paint();},genre:pick,spot:k=>{const w=bookById.get(k);if(w)spot(w);}};
 }
 const partsOf={novel:bookPart('novel'),manga:bookPart('manga')};
 /* 归哪类看条目来自哪个分区，不看现在停在哪个分区（等作者、简介时换了分区也不错；Codex #2531 P2） */
 async function wish(b){const w=bookById.get(b.dataset.wish);if(!w||b.disabled)return;b.disabled=true;const bookKind=w.kind==='manga'?'comic':'novel';
  try{await detail(w);const {bookId}=await api('novel_wish_add',{provider:'bangumi',id:w.sid,title:w.title,author:w.author,intro:w.summary,cover:w.big,url:'https://bgm.tv/subject/'+w.sid,
    year:w.year?String(w.year):'',publisher:w.publisher,isbn:w.isbn,bookKind});w.bookId=bookId;
   root.querySelectorAll(`[data-wish="${CSS.escape(w.key)}"]`).forEach(x=>{x.textContent=t.inLib;x.dataset.book=bookId;delete x.dataset.wish;x.disabled=false;});}
  catch{b.disabled=false;toast?.(t.wishFail);}}

 /* 换分区：牌收回牌堆（home-cards.js 的 gather），新分区的数据到了再发；下面的区块跟着换，搜索的范围也跟着换 */
 let cards=null,dealing=0;
 /* 换分区时首屏的牌和下面的区块不跳（2026-12-18 店主：切游戏、小说、漫画时下面那块的高度变化太生硬）：换的那一阵，牌桌和下面这块各自钉住高度、只长不缩
    （旧牌收走、新牌发上来之间牌桌是空的）；换好后从旧高度平滑过渡到新高度（.is-gliding），过渡完放开，平时高度照常跟着内容走 */
 function glider(outer,inner){let hold=false,h=0;
  const clear=()=>{outer.style.height='';outer.classList.remove('is-gliding');};
  const go=n=>{const from=outer.getBoundingClientRect().height;h=n;
   if(!motion()||Math.abs(from-n)<1){if(hold)outer.style.height=n+'px';else clear();return;}
   outer.style.height=from+'px';outer.classList.add('is-gliding');outer.getBoundingClientRect();outer.style.height=n+'px';};
  const ro=new ResizeObserver(()=>{if(!outer.style.height)return;const n=inner.offsetHeight;if(n===h||hold&&n<h)return;go(n);});
  ro.observe(inner);cleanups.push(()=>ro.disconnect());
  outer.addEventListener('transitionend',e=>{if(e.target===outer&&e.propertyName==='height'&&!hold)clear();});
  return {hold(){hold=true;h=outer.getBoundingClientRect().height;outer.style.height=h+'px';},release(){hold=false;go(inner.offsetHeight);}};}
 const glides=[glider($('.hd-feat'),$('.hd-feat-in')),glider($('.hd-lower'),$('.hd-lower-in'))];
 async function showPart(next,first=false){
  if(!first)glides.forEach(g=>g.hold());
  part=next;try{localStorage.setItem(PART_KEY,next);}catch{}
  root.querySelectorAll('[data-part]').forEach(el=>{if(el.classList.contains('hd-sw'))el.setAttribute('aria-selected',String(el.dataset.part===next));else el.hidden=el.dataset.part!==next;});
  /* 换上来的那块淡入，不是一下子冒出来 */
  if(!first&&motion())$(`.hd-part[data-part="${next}"]`).animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:320,easing:'cubic-bezier(.2,.7,.2,1)'});
  input.placeholder=t.search[next];input.setAttribute('aria-label',t.search[next]);
  if(input.value.trim())searchFor(input.value);
  $('.hd-pending').hidden=next!=='game'||gameSettled;notice();
  const mine=++dealing,works=next==='game'?gameDeal():partsOf[next].deal();
  if(cards){await cards.gather();if(mine!==dealing||!alive())return;cards.stop();cards=null;$('.hc-stage').innerHTML='';}
  if(!localBox(next).hidden)settle(next);
  const list=await works;if(mine!==dealing||!alive())return;
  $('.hd-pending').hidden=true;
  cards=list.length>=3?mountHomeCards($('.hc-stage'),next==='game'?gameCards(list):partsOf[next].cards(list)):null;$('.hd-feat').hidden=!cards;
  glides.forEach(g=>g.release());
 }
 cleanups.push(()=>{dealing++;cards?.stop();cards=null;asks.length=0;});
 showPart(part,true);

 /* 下载源：直链进下载队列，原生目录列文件。下载按钮不打开普通网页。 */
 /* 连点两下「下载」：只有最后一次能打开弹窗 */
 let opening=0;
 async function openSources(anchor,w){
  closePop();const mine=++opening;
  const {aggregateSearch,openResult}=await import('./remote-aggregate.js');if(!alive()||mine!==opening)return;closePop();
  const box=document.createElement('div');box.className='hd-pop';box.popover='manual';box.setAttribute('role','dialog');box.setAttribute('aria-label',w.title);
  box.innerHTML=`<div class="hd-pop-list"></div><p class="hd-pop-line" role="status">${esc(t.finding)}</p><button type="button" class="hd-link" data-pop-sites>${esc(t.sites)}</button>`;
  root.append(box);box.showPopover();place(box,anchor);
  const search=aggregateSearch(api),list=box.querySelector('.hd-pop-list'),line=box.querySelector('.hd-pop-line'),groups=[];let total=0,done=0;
  const paint=finished=>{const g=sourceGroups(groups,w),n=g.ja.length+g.zh.length;
   list.innerHTML=[['ja',t.japanese],['zh',t.chineseEd]].filter(([k])=>g[k].length).map(([k,label])=>`<section><h3>${esc(label)}</h3>${g[k].slice(0,6).map(item=>
    `<button type="button" class="hd-src" data-src="${esc(item.url)}"><span>${esc(item.site)}</span><small>${esc(item.name)}</small><em>${esc(item.direct||item.fetch||item.libraryId?t.get:t.open)}</em></button>`).join('')}</section>`).join('');
   list.querySelectorAll('[data-src]').forEach(b=>b.onclick=()=>{const item=[...g.ja,...g.zh].find(x=>x.url===b.dataset.src);if(item)choose(item);});
   line.textContent=finished?(n?t.found(n):t.none):total?t.progress(done,total):t.finding;place(box,anchor);};
  const choose=async item=>{const m=await import('./downloads-panel.js');
   await openResult(item,{api,invoke,locale,line,translated:editionOf(item.name,w.title,item.release)==='zh',nativeOnly:true,askConsent:()=>m.ensureConsent({api,locale}),
    onDownload:async job=>{if(job?.id)remember(w.vndb,job.id);watchDownloads();closePop();},
    onBrowse:async route=>{closePop();const {openRemoteGames}=await import('./remote-games.js');await openRemoteGames({api,invoke,locale,route,onOpenGame:id=>onDetail(id)});}});};
  box.querySelector('[data-pop-sites]').onclick=()=>{closePop();ctx.openRemoteStorage?.(w.title);};
  pop={box,search,anchor};
  search.start(w.title,page=>{if(pop?.box!==box)return;groups.push(...(page.groups||[]));total=page.meta?.total||total;done=page.meta?.completed||done;paint(false);})
   .then(state=>{if(state==='done'&&pop?.box===box)paint(true);}).catch(()=>{if(pop?.box===box)paint(true);});
 }
 /* The popover is in the top layer, outside the card transforms and stacking contexts, so it uses viewport coordinates. */
 function place(box,anchor){
  const a=anchor.getBoundingClientRect(),view=main.getBoundingClientRect();
  const left=Math.max(0,view.left)+16,right=Math.min(innerWidth,view.right)-16;
  const top=Math.max(0,view.top)+16,bottom=Math.min(innerHeight,view.bottom)-16;
  const width=Math.max(0,Math.min(480,right-left)),below=bottom-a.bottom-8,above=a.top-top-8,up=below<240&&above>below;
  box.style.width=width+'px';box.style.maxHeight=Math.max(0,Math.min(480,up?above:below))+'px';
  box.style.left=Math.max(left,Math.min(a.left,right-width))+'px';
  if(up){box.style.top='auto';box.style.bottom=(innerHeight-a.top+8)+'px';}
  else{box.style.bottom='auto';box.style.top=(a.bottom+8)+'px';}
 }
 function closePop(){if(!pop)return;const {search,box}=pop;pop=null;search.cancel();box.hidePopover();box.remove();}
 const reposition=()=>{
  if(!pop)return;
  const {box,anchor}=pop,r=anchor.getBoundingClientRect(),v=main.getBoundingClientRect();
  if(!anchor.isConnected||r.bottom<=v.top||r.top>=v.bottom){closePop();return;}
  place(box,anchor);
 };
 const outside=e=>{if(pop&&!pop.box.contains(e.target)&&!e.target.closest?.('[data-get]'))closePop();};
 const escape=e=>{if(e.key==='Escape'&&pop){e.stopPropagation();closePop();}};
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
 main.addEventListener('scroll',reposition,{passive:true});window.addEventListener('resize',reposition);
 cleanups.push(()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);
  main.removeEventListener('scroll',reposition);window.removeEventListener('resize',reposition);closePop();});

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

 /* 搜索：库里的先列出来，下面是库页的在线搜索，同一个组件、同一种搜法（library-online.js 统一库那套：游戏的清单入口和小说漫画来源一起搜，
    同名作品合成一条带封面和各个来源；样式是库的 .lm-online）。2026-12-18 店主：首页在线搜不出来、结果太丑，要和库里现在的在线搜索一样。
    库里的每部一行：中等大小的封面、名字、中文名、几行简介和开始游玩 */
 const HAN=/\p{Script=Han}/u,KANA=/[\p{Script=Hiragana}\p{Script=Katakana}]/u;
 const zhName=g=>locale==='zh'?(g.aliases||[]).find(a=>a!==g.title&&HAN.test(a)&&!KANA.test(a))||'':'';
 const synopses=new Map(),synopsisOf=g=>{if(!/^v\d+$/.test(g.vndbId||''))return Promise.resolve(null);
  if(!synopses.has(g.vndbId))synopses.set(g.vndbId,api('home_synopsis',{vndb:g.vndbId,title:g.title,locale}).then(s=>s?.text?{text:plot(s.text),lang:s.lang||''}:null,()=>null));return synopses.get(g.vndbId);};
 let localHits=0;
 function searchFor(text){
  const words=text.trim(),key=fold(words),on=!!words;
  root.classList.toggle('is-searching',on);$('.hd-body').hidden=on;$('.hd-results').hidden=!on;closePop();
  if(!on){localHits=0;online?.query('');return;}
  const local=part==='game'?games().filter(g=>!g.hidden&&[g.title,...(g.aliases||[])].some(n=>fold(n).includes(key))).slice(0,6):[],lh=$('[data-hits="local"]');
  localHits=local.length;lh.hidden=!local.length;lh.querySelector('.hd-hits-n').textContent=String(local.length);
  lh.querySelector('.hd-hitlist').innerHTML=local.map(g=>`<div class="hd-hit" data-hit="${esc(g.id)}"><button type="button" class="hd-hit-cover" data-detail="${esc(g.id)}" aria-label="${esc(g.title)}">${g.cover?`<img src="${esc(g.cover)}" alt="">`:''}</button>
   <div class="hd-hit-text"><b lang="ja">${esc(g.title)}</b>${zhName(g)?`<small>${esc(zhName(g))}</small>`:''}<p class="hd-hit-syn" hidden></p>
    <div class="dh-primary-group hd-primary hd-mini"><button type="button" class="dh-primary" data-play="${esc(g.id)}">${STAR_MARK}<span class="dh-label">${esc(t.play)}</span></button></div></div></div>`).join('');
  for(const g of local)synopsisOf(g).then(s=>{const p=[...lh.querySelectorAll('.hd-hit')].find(h=>h.dataset.hit===g.id)?.querySelector('.hd-hit-syn');if(p&&s){p.textContent=s.text;p.lang=s.lang;p.hidden=false;}});
  if(!online)import('./library-online.js').then(m=>{if(!alive()||online)return;
   online=m.mountLibraryOnline({main:root,pod:$('.hd-search'),api,invoke,locale,esc,toast,onOpenBook:ctx.openBookPage,openSettings:ctx.openSettings,games,kinds:['games','books'],
    localCount:()=>localHits,onSeeAll:words=>ctx.openRemoteStorage?.(words),onOpenGame:id=>onDetail(id),onAddResource:ctx.addResource,onOpenVideo:ctx.openVideo});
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
  if(b.dataset.part){if(b.dataset.part!==part)showPart(b.dataset.part);return;}
  if(b.dataset.tab){tab=b.dataset.tab;return paintList();}
  if(b.dataset.btab)return partsOf[part]?.tab(b.dataset.btab);
  if(b.dataset.bgenre)return partsOf[part]?.genre(b.dataset.bgenre);
  if(b.dataset.bspot)return partsOf[part]?.spot(b.dataset.bspot);
  if(b.dataset.wish)return wish(b);
  if(b.dataset.book)return ctx.openBookPage?.(b.dataset.book);
  if(b.dataset.spot){const w=byId.get(b.dataset.spot);if(w)spot(w);return;}
  if(b.dataset.genre)return pickGenre(b.dataset.genre);
  if(b.dataset.find){input.value=b.dataset.find;searchFor(input.value);main.scrollTo({top:0});return;}
  if(b.dataset.charts)return ctx.openCharts?.(b.dataset.charts);
  if('feedAgain' in b.dataset)return wake(part,true);
  if(b.dataset.localAdd)return b.dataset.localAdd==='game'?ctx.onAdd?.():ctx.navigate?.('novel','local');
  if('seedAbout' in b.dataset)return openSeedDialog({api,locale,esc,toast});
 });

 live={root,stop:()=>{cleanups.forEach(f=>{try{f();}catch{}});main.classList.remove('hd-on');}};
 return stopHomeDiscover;
}
