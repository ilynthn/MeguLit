// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页（2026-12-17 店主选定的方向 B「编辑推荐」）。
   上面一行：问候和等级（原首页留下的身份感）、搜索框、继续上次玩的那部。
   中间：一部推荐作品，清楚的封面、日文原名、一句话的出处和评分、简介、直接下载；右边四部「因为你在玩 X」，点哪部换哪部。
   下面：The Seed 里能直接玩的作品，小说和乙女游戏两栏（排行榜 charts_view），最后是 The Seed 和交流群。
   推荐只用真实数据：The Seed 目录和 VNDB 评分、类型（services/seed-discover.cjs），和你最近玩的那部的类型、题材比对。
   下载复用聚合搜索（remote-aggregate.js 的 aggregateSearch / openResult），按日文原版和中文版分开列，开始后进度汇进下载页，
   卡片上也显示。搜索复用库的在线搜索（library-online.js，背后是 search-all.js），本地和 The Seed 的命中在它上面。
   2026-12-17 店主：去 AI 感。不要眉标、数字下面的说明、宽字距小标签、到处的胶囊描边毛玻璃、多余分隔线和图标；
   信息直接说，层级靠字号字重。文案像人说话，短、具体，不加解释副标题。背景不垫封面模糊，光晕和自定义背景照旧。 */
import {resolveSeedCover,savedMode,openSeedCatalog} from './seed-catalog.js';
import {openSeedDialog} from './the-seed.js';
import {qqPillHTML,wireQQCard} from './qq-group.js';
import {xpBarHTML} from './xp.js';
import {recentGames} from './home-library.js';

const W={
 zh:{search:'搜游戏、小说、漫画',play:'开始游玩',resume:t=>`继续玩 ${t}`,download:'下载',detail:'作品资料',because:t=>`因为你在玩 ${t}`,top:'评分最高的',
  also:l=>`也是${l}`,ready:'能直接玩',all:n=>`全部 ${n} 部`,more:'全部',novels:'小说',otome:'乙女游戏',inLibrary:'在库中',
  byline:(dev,year)=>[dev,year?`${year} 年`:''].filter(Boolean).join('，'),score:(r,v)=>`VNDB ${r}，${v>=1e4?`${Math.round(v/1e3)/10} 万`:v} 人评分`.replace(' 万 ',' 万'),chinese:'有中文版',join:'，',list:'、',end:'。',
  local:'库里',seed:'The Seed 是什么',downloading:p=>`下载中 ${p}%`,queued:'排队中',done:'下载完成',failed:'下载失败',
  finding:'正在找下载源…',progress:(a,b)=>`正在找下载源，${a} / ${b} 个站`,found:n=>`找到 ${n} 个`,none:'下载站里没找到这部',japanese:'日文原版',chineseEd:'中文版',
  get:'下载',open:'打开',sites:'去下载站里找',close:'关闭'},
 en:{search:'Search games, novels and manga',play:'Play',resume:t=>`Continue ${t}`,download:'Download',detail:'Details',because:t=>`Because you play ${t}`,top:'Highest rated',
  also:l=>`Also ${l}`,ready:'Ready to play',all:n=>`All ${n}`,more:'All',novels:'Novels',otome:'Otome games',inLibrary:'In library',
  byline:(dev,year)=>[dev,year].filter(Boolean).join(', '),score:(r,v)=>`rated ${r} on VNDB by ${v.toLocaleString('en')} people`,chinese:'Chinese release available',join:'; ',list:', ',end:'.',
  local:'In your library',seed:'What is The Seed',downloading:p=>`Downloading ${p}%`,queued:'Queued',done:'Downloaded',failed:'Download failed',
  finding:'Looking for downloads…',progress:(a,b)=>`Looking for downloads, ${a} of ${b} sites`,found:n=>`${n} found`,none:'No download site has this one',japanese:'Japanese original',chineseEd:'Chinese',
  get:'Download',open:'Open',sites:'Search the download sites',close:'Close'},
 ja:{search:'ゲーム、小説、漫画を検索',play:'プレイ',resume:t=>`${t} の続き`,download:'ダウンロード',detail:'作品情報',because:t=>`${t} をプレイ中のあなたに`,top:'評価が高い作品',
  also:l=>`同じく${l}`,ready:'すぐ遊べる',all:n=>`全 ${n} 作`,more:'すべて',novels:'小説',otome:'乙女ゲーム',inLibrary:'ライブラリにあります',
  byline:(dev,year)=>[dev,year?`${year}年`:''].filter(Boolean).join('、'),score:(r,v)=>`VNDB ${r}（${v>=1e4?`${Math.round(v/1e3)/10}万`:v}人）`,chinese:'中国語版あり',join:'、',list:'・',end:'。',
  local:'ライブラリ',seed:'The Seed とは',downloading:p=>`ダウンロード中 ${p}%`,queued:'待機中',done:'ダウンロード完了',failed:'ダウンロード失敗',
  finding:'ダウンロード先を探しています…',progress:(a,b)=>`ダウンロード先を探しています（${a} / ${b} サイト）`,found:n=>`${n} 件`,none:'どのサイトにも見つかりません',japanese:'日本語版',chineseEd:'中国語版',
  get:'ダウンロード',open:'開く',sites:'ダウンロードサイトで探す',close:'閉じる'}
};
export const homeWords=locale=>W[locale]||W.zh;

/* 文字比对：去掉空白和常见标点，全角半角统一 */
const fold=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/[\s　・·～〜~\-_:：!！?？「」『』()（）[\]【】]/g,'');
const tagsOf=work=>[...(work?.genres||[]),...(work?.themes||[])];
/* 一部作品的出处和评分，一句话：「NOVECT，2012 年。VNDB 8.79，1.2 万人评分，有中文版。」 */
export function workLine(w,locale){
 const t=homeWords(locale),dev=(w.developers||[]).map(d=>locale==='en'?d.name||d.original:d.original||d.name).filter(Boolean)[0]||'';
 const head=t.byline(dev,w.year||0),parts=[];
 if(w.rating>0&&w.votes>=50)parts.push(t.score(w.rating.toFixed(2),w.votes));
 if(w.chinese)parts.push(t.chinese);
 const tail=parts.join(t.join);
 if(locale==='en')return [head?head+'.':'',tail?tail[0].toUpperCase()+tail.slice(1)+'.':''].filter(Boolean).join(' ');
 return (head?head+t.end:'')+(tail?tail+t.end:'');
}
/* 推荐顺序：和最近玩的那部共有的类型、题材越多越靠前，其次按评分和人数 */
export function rankWorks(works,last){
 const mine=new Set(tagsOf(last?.work));
 const weight=w=>(w.rating||0)*Math.log10(10+(w.votes||0));
 return works.map(w=>({w,shared:tagsOf(w).filter(k=>mine.has(k))})).sort((a,b)=>b.shared.length-a.shared.length||weight(b.w)-weight(a.w)).map(x=>({...x.w,shared:x.shared}));
}
const editionOf=(name,alt)=>/汉化|漢化|中文|简体|簡體|繁體|繁体|简中|繁中|官中|\bch[st]\b/i.test(name)?'zh':/生肉|日文|日语|日版|原版/.test(name)||(alt&&fold(name).includes(fold(alt)))?'ja':'zh';
/* 聚合搜索的结果里，名字对得上这部作品的，按发行版分开 */
export function sourceGroups(groups,work){
 const keys=[work.alttitle,work.zh,work.title].map(fold).filter(k=>k.length>1),seen=new Set(),out={ja:[],zh:[]};
 for(const g of groups||[])for(const item of g.items||[]){
  const name=fold(item.name);if(!item.url||seen.has(item.url)||!keys.some(k=>name.includes(k)))continue;seen.add(item.url);
  out[editionOf(item.name,work.alttitle)].push({...item,site:g.name});
 }
 for(const k of ['ja','zh'])out[k].sort((a,b)=>Number(!!b.direct)-Number(!!a.direct));
 return out;
}
export function homeDiscoverSignature(model){return JSON.stringify([model.games.map(g=>[g.id,g.title,g.cover?.length,g.lastPlayedAt,g.lastLaunchedAt,g.available,tagsOf(g.work).join()]),model.preferences?.username||'']);}

const STARTED='megulit.homeDownloads';
const started=()=>{try{return JSON.parse(sessionStorage.getItem(STARTED)||'{}')||{};}catch{return {};}};
const remember=(vndb,name)=>{const all=started();if(name)all[vndb]=name;else delete all[vndb];try{sessionStorage.setItem(STARTED,JSON.stringify(all));}catch{}};

let live=null;
export function stopHomeDiscover(){if(!live)return;const l=live;live=null;l.stop();}

export function renderHomeDiscover(main,ctx){
 stopHomeDiscover();
 const {model,api,invoke,locale,esc,greeting,onLaunch,onDetail,toast}=ctx,t=homeWords(locale),mode=savedMode();
 const last=recentGames(model.games).find(g=>g.available!==false)||null;
 const cleanups=[];let works=[],hero=null,side=[],online=null,hub=null,stopHub=null,pop=null;
 main.classList.add('hd-on');
 main.innerHTML=`<div class="hd" data-home-discover>
  <header class="hd-top"><div class="hd-hello"><h1>${esc(greeting)}</h1><button type="button" class="hd-xp" data-xp-growth hidden></button></div>
   <label class="hd-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" data-hd-search placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" autocomplete="off" spellcheck="false"></label>
   ${last?`<div class="hd-cont"><button type="button" class="hd-cont-cover" data-detail="${esc(last.id)}" aria-label="${esc(last.title)}">${last.cover?`<img src="${esc(last.cover)}" alt="">`:''}</button><button type="button" class="hd-cont-go mg-btn" data-play="${esc(last.id)}"><span>${esc(t.resume(last.title))}</span></button></div>`:''}</header>
  <div class="hd-body">
   <section class="hd-hero" hidden><div class="hd-cover"></div><div class="hd-info"></div><aside class="hd-side"><h2 class="hd-h"></h2><div class="hd-picks"></div></aside></section>
   <section class="hd-shelf" hidden><div class="hd-head"><h2 class="hd-h">${esc(t.ready)}</h2><button type="button" class="hd-all" data-seed-all></button></div><div class="hd-row"></div></section>
   <section class="hd-charts" hidden></section>
   <footer class="hd-foot"><button type="button" class="hd-link" data-seed-about>${esc(t.seed)}</button>${qqPillHTML(locale,esc)}</footer>
  </div>
  <div class="hd-results" hidden><section class="hd-hits" data-hits="local" hidden><h2 class="hd-h">${esc(t.local)}</h2><div class="hd-row"></div></section>
   <section class="hd-hits" data-hits="seed" hidden><h2 class="hd-h">${esc(t.ready)}</h2><div class="hd-row"></div></section><div class="hd-online"></div></div></div>`;
 const root=main.querySelector('.hd'),$=s=>root.querySelector(s),input=$('[data-hd-search]');
 const alive=()=>live?.root===root&&root.isConnected;
 const cover=(img,src)=>{if(src&&alive()){img.src=src;img.hidden=false;}};
 const seedCover=(w,img)=>{if(w.gameId){const g=model.games.find(x=>x.id===w.gameId);if(g?.cover)return cover(img,g.cover);}resolveSeedCover(api,w.vndb,mode).then(src=>cover(img,src));};
 const name=w=>locale==='en'?w.title||w.alttitle:w.alttitle||w.title;
 const action=w=>w.gameId?`<button type="button" class="hd-act" data-play="${esc(w.gameId)}">${esc(t.play)}</button>`:`<button type="button" class="hd-act" data-get="${esc(w.vndb)}">${esc(t.download)}</button>`;

 /* 问候下面的等级，点开个人主页的成长（app.js 统一处理 data-xp-growth） */
 api('xp_state').then(x=>{const b=$('.hd-xp');if(!b||!alive())return;const h=xpBarHTML(x,{locale,esc,compact:true});if(h){b.innerHTML=h;b.hidden=false;}}).catch(()=>{});
 /* 光晕和原来的首页一样跟着一部游戏的封面：最近玩的那部；还没玩过就是库里的第一部（没有封面时是默认的光） */
 {const shown=model.games.filter(g=>g.available!==false&&!g.hidden),glow=last||shown.find(g=>g.cover)||shown[0];if(glow)ctx.onGame?.(glow);}

 function paintHero(w,animate=true){
  hero=w;const info=$('.hd-info'),box=$('.hd-cover');
  const labels=model.workLabels||{},kinds=[...(w.genres||[]).map(k=>labels.genres?.[k]),...(w.themes||[]).map(k=>labels.themes?.[k])].filter(Boolean).slice(0,4).map(l=>l[locale]||l.zh);
  const sub=locale==='en'?(w.alttitle&&w.title!==w.alttitle?w.title:''):locale==='zh'?w.zh:'';
  box.innerHTML=`<img alt="" hidden>`;seedCover(w,box.firstChild);
  info.innerHTML=`<h2 class="hd-title" lang="ja">${esc(w.alttitle||w.title)}</h2>${sub?`<p class="hd-sub">${esc(sub)}</p>`:''}<p class="hd-line">${esc(workLine(w,locale))}</p>
   ${kinds.length?`<p class="hd-kinds">${esc(kinds.join(t.list))}</p>`:''}<p class="hd-desc" hidden></p>
   <div class="hd-acts">${w.gameId?`<button type="button" class="mg-btn-primary" data-play="${esc(w.gameId)}">${esc(t.play)}</button><button type="button" class="mg-btn" data-detail="${esc(w.gameId)}">${esc(t.detail)}</button>`:`<button type="button" class="mg-btn-primary hd-get" data-get="${esc(w.vndb)}">${esc(t.download)}</button>`}</div>
   <p class="hd-state" data-state-for="${esc(w.vndb)}" hidden></p>`;
  root.querySelectorAll('.hd-pick').forEach(p=>p.classList.toggle('on',p.dataset.pick===w.vndb));
  api('seed_synopsis',{vndb:w.vndb,title:w.title,alttitle:w.alttitle,locale}).then(s=>{const p=info.querySelector('.hd-desc');if(hero!==w||!p||!s?.text)return;p.textContent=String(s.text).replace(/\s+/g,' ').trim();p.hidden=false;}).catch(()=>{});
  if(animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches)[box,info].forEach(el=>el.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'}));
  paintStates();
 }
 function paintPicks(){
  const box=$('.hd-picks'),labels=model.workLabels||{};
  box.innerHTML=side.map(w=>{const why=w.shared?.length?t.also(w.shared.slice(0,2).map(k=>labels.genres?.[k]?.[locale]||labels.themes?.[k]?.[locale]||labels.genres?.[k]?.zh||labels.themes?.[k]?.zh||k).join(t.list)):w.rating>0?`VNDB ${w.rating.toFixed(2)}`:'';
   return `<button type="button" class="hd-pick" data-pick="${esc(w.vndb)}"><img alt="" hidden><span><b lang="ja">${esc(name(w))}</b>${why?`<small>${esc(why)}</small>`:''}</span></button>`;}).join('');
  box.querySelectorAll('.hd-pick').forEach((b,i)=>seedCover(side[i],b.querySelector('img')));
 }
 function card(w){return `<div class="hd-card" data-card="${esc(w.vndb)}"><button type="button" class="hd-cv" data-pick="${esc(w.vndb)}" aria-label="${esc(name(w))}"><img alt="" hidden><span class="hd-prog" hidden><span></span><i></i></span></button><b lang="ja">${esc(name(w))}</b>${action(w)}</div>`;}
 function fillRow(row,list){row.innerHTML=list.map(card).join('');row.querySelectorAll('.hd-card').forEach((c,i)=>seedCover(list[i],c.querySelector('img')));}

 api('seed_discover').then(r=>{
  if(!alive())return;works=rankWorks((r?.works||[]).filter(w=>w.alttitle||w.title),last);
  if(!works.length)return;
  const fresh=works.filter(w=>!w.gameId),order=fresh.length?fresh:works;
  /* 右边四部：至少两部和最近玩的那部有共同的类型、题材时才说「因为你在玩」，否则列评分 7 分以上的 */
  const sharing=order.slice(1).filter(w=>w.shared.length),shares=sharing.length>=2;
  side=shares?sharing.slice(0,4):order.slice(1).filter(w=>w.rating>=7).sort((a,b)=>b.rating-a.rating).slice(0,4);
  $('.hd-side .hd-h').textContent=shares?t.because(last.title):t.top;
  $('.hd-hero').hidden=false;paintPicks();paintHero(order[0],false);
  const rest=works.filter(w=>w!==order[0]&&!side.includes(w)).sort((a,b)=>(b.rating||0)-(a.rating||0));
  if(rest.length){$('.hd-shelf').hidden=false;$('[data-seed-all]').textContent=t.all(works.length);fillRow($('.hd-shelf .hd-row'),rest.slice(0,7));}
  watchDownloads();
 }).catch(()=>{});

 /* 排行榜两栏：小说（Bangumi）、乙女游戏（VNDB）；在库里的打开详情，不在的拿名字去搜。
    VNDB 总榜不放：排行数据没有成人标记，首页又不能出现成人作品 */
 const BOARDS=[['ln','bangumi',t.novels],['otome','vndb',t.otome]];
 Promise.all(BOARDS.map(([board,source])=>api('charts_view',{board,source}).catch(()=>null))).then(list=>{
  if(!alive())return;const host=$('.hd-charts'),ready=list.map((r,i)=>[BOARDS[i],(r?.items||[]).filter(x=>x.cover)]).filter(([,items])=>items.length>=4);
  /* 只有一栏有封面时（排行图还没下完）占满一行 */
  const n=ready.length===1?7:4,cols=ready.map(([[board,,title],all])=>{const items=all.slice(0,n);
   return `<div class="hd-col"><div class="hd-head"><h2 class="hd-h">${esc(title)}</h2><button type="button" class="hd-all" data-charts="${board}">${esc(t.more)}</button></div><div class="hd-trio">${items.map(x=>
    `<button type="button" class="hd-chart" ${x.gameId?`data-detail="${esc(x.gameId)}"`:`data-find="${esc(locale==='zh'&&x.zh||x.title)}"`}><span class="hd-cv"><img src="${esc(x.cover)}" alt=""></span><b>${esc(locale==='zh'&&x.zh||x.title)}</b></button>`).join('')}</div></div>`;});
  if(!cols.length)return;host.innerHTML=cols.join('');host.style.setProperty('--cols',cols.length);host.style.setProperty('--n',n);host.hidden=false;
 });

 /* 下载源：聚合搜索这部的名字，对得上的按发行版列出来；直链进下载队列，其余在 MeguLit 的窗口里打开 */
 async function openSources(anchor,w){
  closePop();
  const {aggregateSearch,openResult}=await import('./remote-aggregate.js');if(!alive())return;
  const box=document.createElement('div');box.className='hd-pop';box.setAttribute('role','dialog');box.setAttribute('aria-label',name(w));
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
    onDownload:async()=>{remember(w.vndb,item.name);watchDownloads();closePop();},
    onBrowse:async route=>{closePop();const {openRemoteGames}=await import('./remote-games.js');await openRemoteGames({api,invoke,locale,route,onOpenGame:id=>onDetail(id)});}});};
  box.querySelector('[data-pop-sites]').onclick=()=>{closePop();ctx.openRemoteStorage?.(w.alttitle||w.title);};
  pop={box,search};
  search.start(w.alttitle||w.title,page=>{if(pop?.box!==box)return;groups.push(...(page.groups||[]));total=page.meta?.total||total;done=page.meta?.completed||done;paint(false);})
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

 /* 从首页开始的下载：只在有这样的下载时才问下载页的任务，卡片和推荐上显示进度 */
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
   for(const [vndb,file] of Object.entries(mine)){
    const task=tasks.find(x=>x.title===file||fold(m.taskName(x))===fold(String(file).replace(/\.(7z|zip|rar|tar|gz|iso)(\.\d+)?$/i,'')));
    if(!task){continue;}
    const pct=Math.round((task.fraction||0)*100);
    states.set(vndb,{pct,text:task.state==='done'?t.done:task.state==='failed'?t.failed:task.queued?t.queued:t.downloading(pct)});
    if(task.state==='done'||task.state==='failed')remember(vndb,'');
   }
   paintStates();
   if(!Object.keys(started()).length){const s=stopHub;stopHub=null;queueMicrotask(()=>s?.());}
  });
 }
 cleanups.push(()=>{stopHub?.();stopHub=null;});

 /* 搜索：库里的、The Seed 里的先列出来，下面是库的在线搜索（下载站、小说和漫画书源） */
 function searchFor(text){
  const words=text.trim(),key=fold(words),on=!!words;
  root.classList.toggle('is-searching',on);$('.hd-body').hidden=on;$('.hd-results').hidden=!on;closePop();
  if(!on){online?.query('');return;}
  const local=model.games.filter(g=>!g.hidden&&fold(g.title).includes(key)).slice(0,7);
  const seeds=works.filter(w=>[w.alttitle,w.title,w.zh].some(n=>fold(n).includes(key))).slice(0,7);
  const lh=$('[data-hits="local"]'),sh=$('[data-hits="seed"]');
  lh.hidden=!local.length;lh.querySelector('.hd-row').innerHTML=local.map(g=>`<div class="hd-card"><button type="button" class="hd-cv" data-detail="${esc(g.id)}" aria-label="${esc(g.title)}">${g.cover?`<img src="${esc(g.cover)}" alt="">`:''}</button><b>${esc(g.title)}</b><button type="button" class="hd-act" data-play="${esc(g.id)}">${esc(t.play)}</button></div>`).join('');
  sh.hidden=!seeds.length;fillRow(sh.querySelector('.hd-row'),seeds);paintStates();
  if(!online)import('./library-online.js').then(m=>{if(!alive()||online)return;
   online=m.mountLibraryOnline({main:root,pod:$('.hd-search'),api,invoke,locale,esc,toast,onOpenBook:ctx.openBookPage,openSettings:ctx.openSettings,games:()=>model.games,kinds:['games','books'],
    localCount:()=>local.length+seeds.length,onSeeAll:words=>ctx.openRemoteStorage?.(words),onOpenGame:id=>onDetail(id)});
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
  if(b.dataset.get){const w=works.find(x=>x.vndb===b.dataset.get);if(w)openSources(b,w);return;}
  if(b.dataset.pick){const w=works.find(x=>x.vndb===b.dataset.pick);if(!w)return;if(root.classList.contains('is-searching')){input.value='';searchFor('');}if(b.classList.contains('hd-cv'))main.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});if(w!==hero)paintHero(w);return;}
  if(b.dataset.find){input.value=b.dataset.find;searchFor(input.value);main.scrollTo({top:0});return;}
  if(b.dataset.charts)return ctx.openCharts?.(b.dataset.charts);
  if('seedAll' in b.dataset)return openSeedCatalog({api,locale,esc,toast});
  if('seedAbout' in b.dataset)return openSeedDialog({api,locale,esc,toast});
 });
 const qq=wireQQCard(root.querySelector('.qq-anchor'),{api,locale,toast});

 live={root,stop:()=>{cleanups.forEach(f=>{try{f();}catch{}});qq?.stop?.();main.classList.remove('hd-on');}};
 return stopHomeDiscover;
}
