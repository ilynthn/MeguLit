// SPDX-License-Identifier: GPL-3.0-or-later
/* 社区「今日」：打开社区先看到的一页，日报也在这里（原来顶栏单独的一页）。
   左边是资讯（直接点类型）、大家在读的作品、今天更新或最近出的作品、更多资讯；右边一样宽裕地放人：交流里的帖子、这周读得
   最多的人，再下面是今日热词。点一下就进那一页。每一块各取各的数据，先到先画，取不到的那块不出现。
   数据：daily_view（services/daily.cjs）、front_releases（services/community-front.cjs）、forum_list、leaderboard_view。
   文章阅读、热词的画法在 daily-view.js；每日热词的整页在「热词 › 今日」（mountWords）。 */
import {facts} from './mini-facts.js';
import {chartWords} from './charts-view.js';
import {ago,figure,openReader,wordsHTML,rubyHTML,dailyWords} from './daily-view.js';

export const TYPES=['all','game','novel','manga','anime','jdrama','usdrama','film'];
/* 沿用日报记住分类的存储键；日报的三个旧值照样认 */
const TYPE_KEY='megulit-daily-cat',OLD={gal:'game',acg:'anime',ln:'novel',live:'jdrama'};
const W={
 zh:{all:'全部',game:'游戏',novel:'小说',today:'今天更新的番剧',recent:{game:'新出的游戏',novel:'新出的小说',manga:'新出的漫画',jdrama:'新的日剧',usdrama:'新的美剧',film:'新的电影'},
  words:'今日热词',posts:'大家在聊',reading:'大家在读',readBy:'{n} 位读者',topReader:'{name} 读得最多',write:'发帖',readers:'这周读得最多',seeAll:'全部',more:'再看一些',updated:'{t}更新',lastSeen:'没连上，这是 {t}的内容',refresh:'刷新',mine:'库里有《{t}》',mineTag:'在库中',
  offline:'暂时连不上联网服务',offlineHint:'连上网后会自动刷新',retry:'重试',none:'这一类今天没有新闻',replies:'{n} 条回复',read:'新闻',loadingNews:'正在取新闻'},
 ja:{all:'すべて',game:'ゲーム',novel:'小説',today:'今日更新のアニメ',recent:{game:'新作ゲーム',novel:'新刊の小説',manga:'新刊のマンガ',jdrama:'新作の国内ドラマ',usdrama:'新作の海外ドラマ',film:'新作映画'},
  words:'今日の注目ワード',posts:'みんなの話題',reading:'みんなが読んでいる作品',readBy:'読者 {n} 人',topReader:'いちばん読んだ人：{name}',write:'投稿する',readers:'今週よく読んだ人',seeAll:'すべて',more:'もっと見る',updated:'{t}に更新',lastSeen:'接続できないため、{t}の内容です',refresh:'更新',mine:'ライブラリにある「{t}」',mineTag:'ライブラリ',
  offline:'オンラインサービスに接続できません',offlineHint:'接続が戻ると自動で更新します',retry:'再試行',none:'この分類のニュースは今日はまだありません',replies:'返信 {n} 件',read:'ニュース',loadingNews:'ニュースを取得中'},
 en:{all:'All',game:'Games',novel:'Novels',today:'Anime airing today',recent:{game:'New games',novel:'New novels',manga:'New manga',jdrama:'New Japanese dramas',usdrama:'New US series',film:'New films'},
  words:'Words of the day',posts:'What people are talking about',reading:'What people are reading',readBy:'{n} readers',topReader:'{name} reads it most',write:'New post',readers:'Read most this week',seeAll:'See all',more:'Show more',updated:'Updated {t}',lastSeen:'Offline, showing what came {t}',refresh:'Refresh',mine:'In your library: {t}',mineTag:'In library',
  offline:'Cannot reach the online service right now',offlineHint:'This page refreshes when the connection is back',retry:'Retry',none:'No news of this kind today',replies:'{n} replies',read:'News',loadingNews:'Loading news'}
};
export const frontWords=locale=>W[locale]||W.zh;
/* 番剧、日剧、美剧、电影、漫画的叫法和作品榜是同一份 */
const typeName=(t,locale)=>frontWords(locale)[t]||chartWords(locale)[t];
const LIVE=new Set(['jdrama','usdrama','film']);
const fill=(t,v)=>t.replace(/\{(\w+)\}/g,(_,k)=>v[k]??'');
export function savedType(storage=globalThis.localStorage){let v='';try{v=storage?.getItem(TYPE_KEY)||'';}catch{}v=OLD[v]||v;return TYPES.includes(v)?v:'all';}

/* ---- 新闻的排法 ------------------------------------------------------------------------------------------------ */
const DROPPED=n=>n.sourceId==='inside'||n.source==='インサイド';
/* 进游戏这一类先看 4Gamer */
const DEFAULT_SOURCE='4Gamer.net';
/* 看得懂的语言：英文来源只给英文界面排在前面，中文、日文界面放在后面 */
const LATE=(n,locale)=>n.lang==='en'&&locale!=='en'?1:0;
/* 艺人、周边、活动的消息照样列出，但不放到最前面 */
const ASIDE=/紅白|歌手|主題歌|結婚|誕生日|訃報|逝去|グッズ|フィギュア|ポップアップ|POP ?UP|コラボカフェ|一番くじ|コスプレ/i,RECENT=14*864e5;
/* 越小越适合当头条：两周内和库里作品有关的，和日语有关的，游戏，动画小说漫画，别的 */
const leadRank=(n,locale)=>n.mine&&!(Date.now()-Date.parse(n.date)>RECENT)?0:LATE(n,locale)?6:ASIDE.test(n.title)?5:/日本語|Japanese language/i.test(n.title)?1:typesOf(n).includes('game')?2:typesOf(n).every(t=>LIVE.has(t))?4:3;
const typesOf=n=>n.types?.length?n.types:[{acg:'anime',ln:'novel'}[n.cat]||'game'];
/* 一类里按时间；「全部」各栏目轮流出，一个站一天几十条也不会占满整页。你在看在玩的作品永远在最前 */
export function arrange(items,type='all',{locale='zh',focus=''}={}){
 const list=(items||[]).filter(n=>!DROPPED(n)&&(type==='all'||typesOf(n).includes(type)));
 const first=list.filter(n=>n.mine),rest=list.filter(n=>!n.mine);let out;
 if(type==='all'){
  const lanes=new Map();for(const n of rest){const k=LATE(n,locale)?'z':n.cat||'gal';lanes.set(k,[...(lanes.get(k)||[]),n]);}
  const order=['gal','acg','ln',...[...lanes.keys()].filter(k=>!['gal','acg','ln','z'].includes(k)),'z'].map(k=>lanes.get(k)||[]);out=[];
  for(let i=0;out.length<rest.length;i++)for(const lane of order)if(lane[i])out.push(lane[i]);
 }else out=[...rest].sort((a,b)=>LATE(a,locale)-LATE(b,locale)||String(b.date||'').localeCompare(String(a.date||'')));
 if(type==='game'&&!first.length){const at=out.findIndex(n=>n.source===DEFAULT_SOURCE);if(at>0)out.unshift(...out.splice(at,1));}
 const all=[...first,...out];
 /* 头条：从首页点过来的那一条；没有就按和你的关系挑（leadRank），要有图，成人内容不当头条 */
 let lead=focus?all.findIndex(n=>n.link===focus):-1;
 if(lead<0){let best=9;all.slice(0,16).forEach((n,i)=>{const r=leadRank(n,locale);if((n.image||n.cover)&&!n.sensitive&&r<best){best=r;lead=i;}});}
 if(lead>0)all.unshift(...all.splice(lead,1));
 /* 头条旁边三条先放有图的；库里作品的消息不挪 */
 const pinned=all.findIndex((n,i)=>i>0&&!n.mine),from=pinned<0?all.length:pinned,near=all.slice(from,12);
 if(from<4)all.splice(from,near.length,...near.filter(n=>n.image&&!ASIDE.test(n.title)),...near.filter(n=>n.image&&ASIDE.test(n.title)),...near.filter(n=>!n.image));
 return all;
}
const mineLine=(n,w,esc)=>n.mine?`<span class="cf-mine">${esc(fill(w.mine,{t:n.mine.name}))}</span>`:'';
const meta=(n,w,locale,esc)=>`<span class="cf-meta"><b>${esc(n.source)}</b>${n.date?`<time datetime="${esc(n.date)}">${esc(ago(n.date,locale))}</time>`:''}${mineLine(n,w,esc)}</span>`;
const langOf=n=>n.lang==='en'?'en':'ja';
/* 没有配图就只排字；和库里作品有关的用那部作品的封面 */
const picture=(n,esc)=>n.image?figure(n,esc):n.cover?`<span class="dl-fig is-cover"><img src="${esc(n.cover)}" alt=""></span>`:'';
const story=(n,cls,w,locale,esc,tag='h3')=>`<article class="${cls}${n.image?'':n.cover?' has-cover':' is-plain'}"><a href="#" data-dl-open="${esc(n.link)}">${picture(n,esc)}<span class="cf-copy"><${tag} lang="${langOf(n)}">${esc(n.title)}</${tag}>${n.summary&&tag==='h2'?`<p lang="${langOf(n)}">${esc(n.summary)}</p>`:''}${meta(n,w,locale,esc)}</span></a></article>`;
const PAGE=12;
/* 竖封面的头条，文字下面还有地方：再放两条标题，不在下面的列表里重复 */
const split=list=>{const under=list[0]&&!list[0].image&&list[0].cover?2:0;return {next:list.slice(1,4),under:list.slice(4,4+under),rest:list.slice(4+under)};};
const lead=(n,under,w,locale,esc)=>story(n,'cf-lead',w,locale,esc,'h2').replace('</article>',`${under.length?`<div class="cf-under">${under.map(x=>story({...x,image:'',cover:''},'cf-item',w,locale,esc)).join('')}</div>`:''}</article>`);
/* 没有封面：作品名排成一张底板 */
const plate=(name,lang,esc)=>`<span class="cf-plate" aria-hidden="true"${lang?' lang="ja"':''}>${esc(name)}</span>`;
export function topHTML(list,{locale,esc}){const w=frontWords(locale);return list.length?`<div class="cf-top">${lead(list[0],split(list).under,w,locale,esc)}${list.length>1?`<div class="cf-next">${split(list).next.map(n=>story(n,'cf-item',w,locale,esc)).join('')}</div>`:''}</div>`:'';}
export function listHTML(list,shown,{locale,esc}){const w=frontWords(locale),rest=split(list).rest;if(!rest.length)return '';
 return `<section class="cf-list" aria-label="${w.read}">${rest.slice(0,shown).map(n=>story(n,'cf-item',w,locale,esc)).join('')}</section>${rest.length>shown?`<button type="button" class="secondary cf-more" data-cf-more>${w.more}</button>`:''}`;}
/* 一排作品：今天更新的动画，或这一类最近出的。在库里的排在前面，点开就是库里那部；别的去 Bangumi / VNDB */
const NAMES={zh:x=>x.zh||x.title,ja:x=>x.title,en:x=>x.title};
export function releasesHTML(data,{locale,esc}){const w=frontWords(locale);if(!data?.items?.length)return '';
 return `<section class="cf-works"><h3>${data.kind==='anime'?w.today:w.recent[data.kind]}</h3><ol>${data.items.map((x,i)=>{const name=(NAMES[locale]||NAMES.zh)(x),tag=x.mine?w.mineTag:'';
  return `<li><button type="button" ${x.mine?`data-cf-own="${i}"`:`data-cf-site="${esc(x.url)}"`} title="${esc(name)}"><span class="cf-cover" data-cf-cover="${esc(x.cover)}">${plate(name,name===x.title,esc)}</span><span class="cf-name"${name===x.title?' lang="ja"':''}>${esc(name)}</span>${tag?`<small class="cf-mine">${tag}</small>`:x.date&&data.kind!=='anime'?`<small>${esc(x.date.slice(5).replace('-','/'))}</small>`:''}</button></li>`;}).join('')}</ol></section>`;}
/* 右栏 */
const sideHead=(title,to,w)=>`<header><h3>${title}</h3><button type="button" class="cf-all" data-cf-tab="${to}">${w.seeAll}</button></header>`;
export function sideWordsHTML(words,{locale,esc}){const w=frontWords(locale);if(!words?.length)return '';
 return `<section class="cf-words">${sideHead(w.words,'hot',w)}<ol>${words.slice(0,10).map(x=>`<li><button type="button" data-dl-lookup="${esc(x.term)}"><span class="cf-term" lang="ja">${rubyHTML(x.term,x.reading,esc)}</span><small>${esc(x.gloss||dailyWords(locale).kinds[x.kind]||'')}</small></button></li>`).join('')}</ol></section>`;}
export function sidePostsHTML(posts,{locale,esc,avatarHTML=null,images={}}){const w=frontWords(locale);if(!posts?.length)return '';
 return `<section class="cf-posts"><header><h3>${w.posts}</h3><span class="cf-links"><button type="button" class="cf-all" data-cf-write>${w.write}</button><button type="button" class="cf-all" data-cf-tab="forum">${w.seeAll}</button></span></header><ol>${posts.slice(0,5).map(p=>`<li><button type="button" data-cf-post="${esc(p.id)}">${avatarHTML?avatarHTML(p.author,images,esc):''}<span class="cf-post"><strong>${esc(p.title)}</strong>${p.excerpt&&p.excerpt!==p.title?`<span class="cf-excerpt">${esc(p.excerpt)}</span>`:''}<small>${facts([p.author?.name,ago(new Date((p.active||p.created)*1000).toISOString(),locale),p.replies?fill(w.replies,{n:p.replies}):''],esc)}</small></span></button></li>`).join('')}</ol></section>`;}
/* 大家在读：阅读榜「按游戏」的数据，封面、几位读者、谁读得最多 */
export function readingHTML(games,{locale,esc,limit=12}){const w=frontWords(locale);games=(games||[]).filter(g=>!g.adult);if(!games.length)return '';
 return `<section class="cf-works cf-reading"><header><h3>${w.reading}</h3><button type="button" class="cf-all" data-cf-tab="games">${w.seeAll}</button></header><ol>${games.slice(0,limit).map(g=>{const name=locale==='zh'&&g.zh||g.title,cover=/^data:image\//.test(g.cover||'')?`<img src="${esc(g.cover)}" alt="" loading="lazy">`:plate(name,name===g.title,esc);
  return `<li><button type="button" ${g.gameId?`data-cf-game-id="${esc(g.gameId)}"`:`data-cf-game="${esc(g.title)}"`} title="${esc(name)}"><span class="cf-cover">${cover}</span><span class="cf-name"${name===g.title?' lang="ja"':''}>${esc(name)}</span><small>${esc(fill(w.readBy,{n:g.readers||0}))}</small>${g.top?.name?`<small class="cf-top-reader">${esc(fill(w.topReader,{name:g.top.name}))}</small>`:''}</button></li>`;}).join('')}</ol></section>`;}
export function sideReadersHTML(data,{locale,esc,avatarHTML,formatValue,person}){const w=frontWords(locale),list=(data?.board?.entries||[]).filter(e=>e.value>=60);if(!list.length)return '';
 return `<section class="cf-readers">${sideHead(w.readers,'board',w)}<ol>${list.slice(0,5).map(e=>`<li>${person(e,`${avatarHTML(e,data.avatars||{},esc)}<span class="leaderboard-name">${esc(e.name)}</span>`,esc)}<small>${esc(formatValue('seconds',e.value,locale))}</small></li>`).join('')}</ol></section>`;}

const REFRESH='<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export function frontSubRow(locale,esc,{type=savedType(),data=null,types=TYPES}={}){
 const w=frontWords(locale),at=data?.news?.updatedAt||data?.words?.updatedAt,when=at?ago(at,locale):'';
 return `<div class="lb-seg mg-subnav-track is-minor" role="group" data-cf-types>${types.map(t=>`<button type="button" data-cf-type="${t}" aria-pressed="${t===type}">${typeName(t,locale)}</button>`).join('')}</div>`
  +`<div class="forum-subrow-end cf-state"><small>${when?esc(fill(data.stale?w.lastSeen:w.updated,{t:when})):''}</small><button type="button" class="cf-refresh" data-cf-refresh title="${w.refresh}" aria-label="${w.refresh}">${REFRESH}</button></div>`;
}
const SKELETON='<div class="cf-top is-wait" aria-hidden="true"><span class="cf-lead"></span><span class="cf-next"><i></i><i></i><i></i></span></div>';
/* 只列有东西看的类型：有新闻，或有最近出的作品。还没取到新闻时先都列着 */
export const typesWith=(items,hasWorks=()=>false)=>TYPES.filter(t=>t==='all'||!items?.length||items.some(n=>!DROPPED(n)&&typesOf(n).includes(t))||hasWorks(t));
export const frontSkeleton=()=>`<div class="cf"><div class="cf-main"><div class="cf-news"><div class="cf-head" data-cf-head></div><div data-cf="top">${SKELETON}</div></div><div data-cf="reading"></div><div data-cf="works"></div><div data-cf="list"></div></div><aside class="cf-side"><div data-cf="posts"></div><div data-cf="readers"></div><div data-cf="words"></div></aside></div>`;

/* ---- 数据 ------------------------------------------------------------------------------------------------------ */
/* 再进来先画上次的，超过 FRESH 才再问 */
const FRESH=5*6e4,LOAD_LIMIT=25000,memo=new Map();
/* 新闻配图：滚到附近才向本机要；最近的 THUMBS 张记着，换类型不再闪，离开社区就放掉（leaveFront） */
const THUMBS=48,thumbs=new Map();let pictures=null;
function thumb(api,ref){
 const p=thumbs.get(ref)||api('daily_image',{ref}).catch(()=>'').then(src=>{if(!src&&thumbs.get(ref)===p)thumbs.delete(ref);return src;});
 thumbs.delete(ref);thumbs.set(ref,p);if(thumbs.size>THUMBS)thumbs.delete(thumbs.keys().next().value);return p;
}
export function leaveFront(){pictures?.disconnect();pictures=null;thumbs.clear();}
const asked=new Map();
function fetchPart(key,job,force){
 const hit=memo.get(key);if(!force&&hit&&Date.now()-hit.at<FRESH)return Promise.resolve(hit.value);
 if(!force&&asked.has(key))return asked.get(key);
 const p=Promise.resolve().then(job).then(value=>{if(value&&!['error','not-configured'].includes(value.state))memo.set(key,{at:value.stale||value.state==='stale'?0:Date.now(),value});return value;}).finally(()=>{if(asked.get(key)===p)asked.delete(key);});
 asked.set(key,p);return p;
}
const last=key=>memo.get(key)?.value||null;
/* Issue 129: never sit on the loading view. The service answers within ~12 s (8 s per relay request, 4 s for glosses); past LOAD_LIMIT the
   page says it cannot connect, and it loads again by itself when the connection comes back */
async function loadDaily(api,force){
 let timer;
 try{return await fetchPart('daily',()=>Promise.race([api('daily_view',{lazy:true,...(force?{force:true}:{})}),new Promise((_,no)=>{timer=setTimeout(()=>no(Error('DAILY_TIMEOUT')),LOAD_LIMIT);})]),force);}
 catch(e){return {state:'error',error:/TIMEOUT/.test(String(e?.message||''))?'TIMEOUT':'NETWORK'};}finally{clearTimeout(timer);}
}
/* one recovery listener at a time: a visit replaces the previous visit's listener instead of piling up */
let onlineBack=null;
function whenOnline(isCurrent,job){
 if(onlineBack)window.removeEventListener('online',onlineBack);
 onlineBack=function back(){if(!isCurrent()){window.removeEventListener('online',back);if(onlineBack===back)onlineBack=null;return;}job();};
 window.addEventListener('online',onlineBack);
}

/* page: the .leaderboard-page element; its .lb-body is ours while 今日 is open */
export async function mountFront(page,{api,locale,esc,toast,isCurrent=()=>true,lookup,openSettings,openWork=()=>{},openTab=()=>{},openPost=()=>{},openGame=()=>{},openBoardGame=()=>{},write=()=>{},readers=null,bindPeople=()=>{}}){
 const w=frontWords(locale),body=page.querySelector('.lb-body'),at={locale,esc};
 let type=savedType(),data=last('daily'),shown=PAGE,swap=0,focus='';
 try{focus=sessionStorage.getItem('megulit-daily-focus')||'';sessionStorage.removeItem('megulit-daily-focus');}catch{}
 const part=name=>body.querySelector(`[data-cf="${name}"]`);
 const drawn=new WeakMap();
 /* 右栏什么都没有、又没有新闻时，提示放在整页正中 */
 const alone=()=>body.querySelector('.cf')?.classList.toggle('is-alone',!!part('top')?.querySelector('.cf-none')&&!body.querySelector('.cf-side')?.textContent.trim());
 const put=(name,html)=>{const el=part(name);if(!el||drawn.get(el)===html)return null;drawn.set(el,html);el.innerHTML=html;alone();return el;};
 const openSite=url=>api('charts_open',{url}).catch(()=>toast?.(w.offline));
 const sub=()=>{const row=body.querySelector('[data-cf-head]');if(!row)return;row.innerHTML=frontSubRow(locale,esc,{type,data,types:typesWith(data?.news?.items,t=>t===type||!!last('works:'+t)?.items?.length)});
  row.querySelectorAll('[data-cf-type]').forEach(b=>b.onclick=()=>{if(b.dataset.cfType===type)return;type=b.dataset.cfType;shown=PAGE;focus='';try{localStorage.setItem(TYPE_KEY,type);}catch{}
   row.querySelectorAll('[data-cf-type]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
   const main=body.querySelector('.cf'),n=++swap;main?.classList.add('is-swap');setTimeout(()=>{if(n!==swap||!isCurrent())return;news();works();main?.classList.remove('is-swap');},140);});
  row.querySelector('[data-cf-refresh]').onclick=()=>load(true);};
 /* 图片到一张放一张 */
 const covers=root=>root.querySelectorAll('[data-cf-cover]').forEach(el=>{const url=el.dataset.cfCover;api('home_image',{url}).then(src=>{if(!src||!el.isConnected)return;const img=new Image();img.alt='';img.src=src;img.decode().then(()=>{if(el.isConnected)el.replaceChildren(img);}).catch(()=>{});}).catch(()=>{});});
 /* 配图常把标题字做在图里，裁掉就读不通：头条按图自己的比例放，小图裁得多的整张放进去 */
 const fit=(box,img)=>{const r=img.naturalWidth/img.naturalHeight;if(!r)return;if(box.closest('.cf-lead')&&r>=1.3)box.style.aspectRatio=String(Math.min(r,2.1));else if(r<1.55||r>2.05)box.classList.add('is-whole');};
 pictures?.disconnect();
 const watch=pictures=new IntersectionObserver(list=>{for(const e of list)if(e.isIntersecting){watch.unobserve(e.target);const box=e.target,img=box.querySelector('[data-dl-thumb]'),ref=img.dataset.dlThumb;
   thumb(api,ref).then(src=>{if(src){img.onload=()=>fit(box,img);img.src=src;}else{box.classList.add('dl-fig-fail');box.closest('.cf-item')?.classList.add('is-plain');}});}},{rootMargin:'400px'});
 const bindOpen=root=>{root?.querySelectorAll('.dl-fig:has(>[data-dl-thumb])').forEach(box=>watch.observe(box));root?.querySelectorAll('[data-dl-open]').forEach(a=>a.onclick=e=>{e.preventDefault();const item=data?.news?.items.find(n=>n.link===a.dataset.dlOpen);if(item)openReader(item,{api,locale,esc,toast,lookup,openSettings});});};
 function news(){
  if(!data)return;
  const items=data.news?.items||[];let list=arrange(items,type,{locale,focus});
  /* 点进来的那条不在记住的类型里：这次先看「全部」，记住的类型不改 */
  if(focus&&type!=='all'&&!list.some(n=>n.link===focus)&&items.some(n=>n.link===focus)){type='all';list=arrange(items,type,{locale,focus});sub();works();}
  /* 连上了、只是今天一条新闻都没有（有 news，items 是空的）：说没有新闻，不说连不上 */
  if(!items.length&&data.news){put('top',`<p class="cf-none">${w.none}</p>`);put('list','');return;}
  if(!items.length){
   const el=put('top',`<div class="cf-none"><p>${w.offline}</p><small>${w.offlineHint}</small><button type="button" class="secondary" data-cf-retry>${w.retry}</button></div>`);put('list','');
   el?.querySelector('[data-cf-retry]')?.addEventListener('click',()=>load(true));return;}
  bindOpen(put('top',topHTML(list,at)));if(list.length)more(list);else put('list',`<p class="cf-none">${w.none}</p>`);
  if(focus){const el=part('top')?.querySelector('.cf-lead');el?.classList.add('dl-focus');setTimeout(()=>el?.classList.remove('dl-focus'),2200);}
 }
 function more(list){const el=put('list',listHTML(list,shown,at));if(!el)return;bindOpen(el);el.querySelector('[data-cf-more]')?.addEventListener('click',()=>{shown+=PAGE*2;more(list);});}
 async function works(force=false){
  const kind=type==='all'?'anime':type,draw=value=>{const el=put('works',releasesHTML(value,at));if(!el)return;covers(el);
   el.querySelectorAll('[data-cf-site]').forEach(b=>b.onclick=()=>openSite(b.dataset.cfSite));
   el.querySelectorAll('[data-cf-own]').forEach(b=>b.onclick=()=>openWork(value.items[Number(b.dataset.cfOwn)].mine));};
  const here=()=>isCurrent()&&kind===(type==='all'?'anime':type);
  draw(last('works:'+kind));
  const value=await fetchPart('works:'+kind,()=>api('front_releases',{kind,...(force?{force:true}:{})}),force).catch(()=>null);
  if(here()&&value?.items?.length)draw(value);
 }
 /* 没有新闻的类型问一次有没有最近出的作品，有就把它列出来；选着的类型两样都没有就回到「全部」 */
 async function probe(){
  const items=data?.news?.items;if(!items?.length)return;const some=new Set(typesWith(items));let found=false;
  for(const t of TYPES)if(!some.has(t)){const had=!!last('works:'+t)?.items?.length,v=await fetchPart('works:'+t,()=>api('front_releases',{kind:t}),false).catch(()=>null);if(!isCurrent())return;
   if(v?.items?.length)found=found||!had;else if(type===t){type='all';found=true;news();works();}}
  if(found)sub();
 }
 function words(){const el=put('words',sideWordsHTML(data?.words?.words,at));el?.querySelectorAll('[data-dl-lookup]').forEach(b=>b.onclick=()=>lookup?.(b.dataset.dlLookup));tabs(el);}
 const tabs=el=>el?.querySelectorAll('[data-cf-tab]').forEach(b=>b.onclick=()=>openTab(b.dataset.cfTab));
 async function posts(force){const draw=v=>{const el=put('posts',sidePostsHTML(v?.posts,{...at,avatarHTML:readers?.avatarHTML,images:v?.avatars||{}}));tabs(el);el?.querySelector('[data-cf-write]')?.addEventListener('click',()=>write());el?.querySelectorAll('[data-cf-post]').forEach(b=>b.onclick=()=>openPost(b.dataset.cfPost));};
  draw(last('posts'));const v=await fetchPart('posts',()=>api('forum_list',{}),force).catch(()=>null);if(isCurrent()&&v?.posts)draw(v);}
 async function board(force){if(!readers)return;const draw=v=>{const el=put('readers',sideReadersHTML(v,{...at,...readers}));if(el){tabs(el);bindPeople(el,v?.avatars||{});}};
  draw(last('readers'));const v=await fetchPart('readers',readers.load,force).catch(()=>null);if(isCurrent()&&v?.board?.entries)draw(v);}
 async function reading(force){if(!readers?.games)return;const draw=v=>{const el=put('reading',readingHTML(v?.board?.games,at));if(!el)return;tabs(el);
   el.querySelectorAll('[data-cf-game-id]').forEach(b=>b.onclick=()=>openGame(b.dataset.cfGameId));el.querySelectorAll('[data-cf-game]').forEach(b=>b.onclick=()=>openBoardGame(b.dataset.cfGame));};
  draw(last('reading'));const v=await fetchPart('reading',readers.games,force).catch(()=>null);if(isCurrent()&&v?.board?.games)draw(v);}
 async function load(force=false){
  page.querySelector('[data-cf-refresh]')?.classList.add('is-busy');
  /* 本机存着上次的：先画出来，新的到了再换 */
  if(!data)api('daily_view',{lazy:true,cached:true}).then(v=>{if(!data&&v?.news?.items?.length&&isCurrent()){data=v;sub();page.querySelector('[data-cf-refresh]')?.classList.add('is-busy');news();words();}}).catch(()=>{});
  const daily=loadDaily(api,force).then(v=>{if(!isCurrent())return;if(v.news||!data?.news)data=v;else data={...data,stale:true};sub();news();words();});
  reading(force);works(force);posts(force);board(force);await daily;if(isCurrent())probe();
 }
 if(!body.querySelector('.cf'))body.innerHTML=frontSkeleton();
 sub();if(data){news();words();}
 whenOnline(isCurrent,()=>{if(!data?.news||data.stale)load(true);});
 await load();
}

/* 热词 › 今日：二十个词一整页，每个词能展开看读音、释义和出处 */
export async function mountWords(page,{api,locale,esc,toast,isCurrent=()=>true,lookup}){
 const w=frontWords(locale),body=page.querySelector('.lb-body');
 const draw=v=>{const list=v?.words?.words;
  if(!list?.length){body.innerHTML=`<div class="cf-none"><p>${v?.state==='ok'||v?.state==='empty'?dailyWords(locale).noWords:w.offline}</p><button type="button" class="secondary" data-cf-retry>${w.retry}</button></div>`;body.querySelector('[data-cf-retry]').onclick=()=>run(true);return;}
  body.innerHTML=`<section class="cf-wordpage">${wordsHTML(list,{esc,w:dailyWords(locale),locale})}${v.words.source?`<p class="cm-footnote">${esc(v.words.source)}</p>`:''}</section>`;
  body.querySelectorAll('[data-dl-word]').forEach(b=>b.onclick=()=>{const li=b.closest('.dl-word'),open=!li.classList.contains('open');body.querySelectorAll('.dl-word.open').forEach(x=>{x.classList.remove('open');x.querySelector('[aria-expanded]').setAttribute('aria-expanded','false');});if(open){li.classList.add('open');b.setAttribute('aria-expanded','true');}});
  body.querySelectorAll('[data-dl-lookup]').forEach(b=>b.onclick=()=>lookup?.(b.dataset.dlLookup));
  body.querySelectorAll('[data-dl-open]').forEach(a=>a.onclick=e=>{e.preventDefault();api('daily_open',{url:a.dataset.dlOpen}).catch(()=>toast?.(w.offline));});};
 async function run(force=false){const hit=last('daily');if(hit&&!force)draw(hit);const v=await loadDaily(api,force);if(isCurrent()&&(v.words||!hit))draw(v);}
 whenOnline(isCurrent,()=>run(true));
 await run();
}
