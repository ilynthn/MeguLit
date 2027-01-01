// SPDX-License-Identifier: GPL-3.0-or-later
/* 排行榜 · 作品榜: one tab on the community page; the row under it switches the type (Galgame … films) and, at its right,
   whose ranking is shown. Data: bridge charts_view (services/charts.cjs). Each list keeps its own scores; they are never mixed.
   A row opens the work's MeguLit detail page when it is in the library, otherwise the source's page; novels and manga can be
   added to the library from the row. The credit line under the list is always there, in every state. */
export const CHART_BOARDS=['gal','otome','ln','manga','anime','jdrama','usdrama','film'];
export const CHART_SOURCES={gal:['vndb','bangumi'],otome:['vndb','bangumi'],ln:['bangumi','anilist'],manga:['bangumi','anilist','mangaupdates'],anime:['bangumi','bangumi-year','anilist'],jdrama:['bangumi','bangumi-year'],usdrama:['bangumi','bangumi-year'],film:['bangumi','bangumi-year']};
export const SOURCE_LINKS={vndb:{name:'VNDB',url:'https://vndb.org'},bangumi:{name:'Bangumi',url:'https://bgm.tv'},anilist:{name:'AniList',url:'https://anilist.co'},'bangumi-year':{name:'Bangumi',url:'https://bgm.tv'},mangaupdates:{name:'MangaUpdates',url:'https://www.mangaupdates.com'}};
const CW={
 zh:{gal:'Gal',ln:'轻小说',otome:'乙游',manga:'漫画',anime:'番剧',jdrama:'日剧',usdrama:'美剧',film:'电影',basis:'总榜，按评分',eps:'{n} 话',volumes:'{n} 卷',basisYear:'近一年首播或上映，按收藏人数',fans:'{n} 人收藏',add:'加入库',added:'在库里',addFail:'没加进去，过一会儿再试',srcAll:'{src} 总榜',srcYear:'{src} 近一年',galTitle:'Galgame 排行',lnTitle:'轻小说排行',otomeTitle:'乙女游戏排行',colRank:'名次',colWork:'作品',colScore:'评分',colVotes:'评价人数',votes:'{n} 人评价',
  credit:'排名数据来自 {src}，按其公开数据整理，与 MeguLit 无关，排名不代表 MeguLit 的立场',updated:'{date} 更新',stale:'暂时连不上，显示的是上次保存的排名（{date}）',
  pending:'这份排名还在整理中，明天再来看看',offline:'这个榜暂时打不开，别的榜不受影响',denied:'AniList 拒绝了请求（403）',limited:'AniList 请求过多，请稍后再试（429）',notReady:'联网服务还在准备中',retry:'重试',inLibrary:'在库中',openSource:'在 {src} 查看',empty:'暂时没有数据'},
 ja:{gal:'ギャルゲ',ln:'ラノベ',otome:'乙女ゲー',manga:'マンガ',anime:'TVアニメ',jdrama:'日本ドラマ',usdrama:'米国ドラマ',film:'映画',basis:'総合・評価順',eps:'全{n}話',volumes:'全{n}巻',basisYear:'この1年の放送・公開・登録者数順',fans:'{n} 人が登録',add:'ライブラリに追加',added:'ライブラリにあります',addFail:'追加できませんでした。しばらくしてからもう一度お試しください',srcAll:'{src} 総合',srcYear:'{src} この1年',galTitle:'ギャルゲーランキング',lnTitle:'ライトノベルランキング',otomeTitle:'乙女ゲームランキング',colRank:'順位',colWork:'作品',colScore:'評価',colVotes:'評価数',votes:'{n} 件の評価',
  credit:'ランキングのデータは {src} の公開データをもとに整理したもので、MeguLit とは関係がなく、MeguLit の見解を示すものではありません',updated:'{date} 更新',stale:'接続できないため、前回保存したランキング（{date}）を表示しています',
  pending:'このランキングは準備中です。明日また見てみてください',offline:'このランキングは今開けません。ほかのランキングは見られます',denied:'AniList にリクエストを拒否されました（403）',limited:'AniList へのリクエストが多すぎます。しばらくしてから再試行してください（429）',notReady:'オンラインサービスは準備中です',retry:'再試行',inLibrary:'ライブラリにあります',openSource:'{src} で見る',empty:'まだデータがありません'},
 en:{gal:'Galgame',ln:'Light novels',otome:'Otome',manga:'Manga',anime:'TV anime',jdrama:'Japanese drama',usdrama:'US series',film:'Films',basis:'All time, by score',eps:'{n} episodes',volumes:'{n} volumes',basisYear:'Released in the past year, by people following',fans:'{n} following',add:'Add to library',added:'In library',addFail:'Couldn\'t add it. Try again in a moment.',srcAll:'{src} all time',srcYear:'{src} past year',galTitle:'Galgame ranking',lnTitle:'Light novel ranking',otomeTitle:'Otome game ranking',colRank:'Rank',colWork:'Title',colScore:'Score',colVotes:'Ratings',votes:'{n} ratings',
  credit:'Ranking data comes from {src} and is compiled from its public data. It has nothing to do with MeguLit, and the ranking does not reflect MeguLit\'s views',updated:'Updated {date}',stale:'Cannot connect; showing the last saved ranking ({date})',
  pending:'This ranking is still being put together; check back tomorrow',offline:'This ranking cannot be opened right now. The others still work',denied:'AniList denied the request (403)',limited:'Too many requests to AniList. Try again later (429)',notReady:'Online services are still being set up',retry:'Retry',inLibrary:'In your library',openSource:'View on {src}',empty:'No data yet'}
};
export function chartWords(locale){return CW[locale]||CW.zh;}
const fill=(t,v)=>t.replace(/\{(\w+)\}/g,(_,k)=>v[k]??'');
const nf=locale=>new Intl.NumberFormat(locale==='zh'?'zh-CN':locale==='ja'?'ja-JP':'en-US');
const day=v=>{const t=Date.parse(v||'');return Number.isFinite(t)?new Date(t).toISOString().slice(0,10):'';};
/* 原名（中文名）: the Chinese name in full-width brackets after the original, only when it differs */
export function workName(x){const t=String(x?.title||''),z=String(x?.zh||'');return z&&z!==t?`${t}（${z}）`:t;}
/* a source with two lists of one type says which one it is: 总榜 or 近一年 */
const sourceName=(board,id,w)=>{const name=SOURCE_LINKS[id].name;return id==='bangumi-year'?fill(w.srcYear,{src:name}):id==='bangumi'&&CHART_SOURCES[board].includes('bangumi-year')?fill(w.srcAll,{src:name}):name;};
/* what the order means, for the note beside the switch */
export const basisOf=(source,locale)=>chartWords(locale)[source==='bangumi-year'?'basisYear':'basis'];
export function sourceSwitch(board,current,esc,locale){const list=CHART_SOURCES[board]||[],w=chartWords(locale);return `<div class="lb-seg mg-subnav-track is-minor" role="group" data-lb-group="source">${list.map(id=>`<button type="button" data-lb-source="${id}" aria-pressed="${id===current}">${esc(sourceName(board,id,w))}</button>`).join('')}</div>`;}
/* the one place the page names its source: what the order means and when it was read; it opens the source's site, and hovering gives the full credit */
export function basisHTML(source,date,locale,esc){const w=chartWords(locale),s=SOURCE_LINKS[source]||SOURCE_LINKS.vndb;return `<button type="button" class="cm-subrow-note cm-basis" data-lb-credit="${esc(source)}" data-lb-open="${esc(s.url)}" title="${esc(fill(w.credit,{src:s.name}))}">${esc([basisOf(source,locale),date&&fill(w.updated,{date})].filter(Boolean).join(' · '))}</button>`;}
/* no cover: a plain picture mark at list size */
export const BLANK_COVER='<span class="lb-chart-blank" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2zM5 17.5a2 2 0 0 1 2-2h11M9 8.5h5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
const regions=(list,locale)=>{try{const names=new Intl.DisplayNames([locale==='zh'?'zh-CN':locale],{type:'region',style:'short'});return list.map(k=>names.of(k)).join(locale==='en'?', ':'／');}catch{return '';}};
/* one ranked work as a row: rank, cover, 原名（中文名） with a small line under it, a value and a side note. Shared by the
   作品榜 and 阅读榜 · 按游戏; ranks 1–3 carry the podium's gold / silver / bronze. `attrs` is the button's data-* (escaped). */
export function rankRow({rank,cover,title,name,sub,value,side,attrs,owned,hint,lang='ja',extra=''},esc){
 const img=cover&&/^data:image\/(png|jpeg|webp|gif);base64,/.test(cover)?`<img src="${esc(cover)}" alt="" loading="lazy" decoding="async">`:BLANK_COVER;
 const cls=[owned?'is-owned':'',extra?'has-add':'',rank<=3?'is-top is-top-'+rank:''].filter(Boolean).join(' ');
 return `<li${cls?` class="${cls}"`:''}><button type="button" class="lb-chart-row" ${attrs} title="${esc(name+(hint?' · '+hint:''))}"><span class="leaderboard-rank">${rank}</span><span class="lb-chart-cover">${img}</span><span class="lb-chart-name"><span class="lb-chart-title"${lang?` lang="${esc(lang)}"`:''}>${esc(name)}</span><small>${sub}</small></span><strong class="lb-chart-score">${value}</strong><span class="lb-chart-votes">${side}</span></button>${extra}</li>`;
}
function row(x,source,w,locale,esc){
 const name=workName(x),src=SOURCE_LINKS[source]?.name||'',mine=x.gameId||x.mine,hint=mine?w.inLibrary:fill(w.openSource,{src});
 const year=source==='bangumi-year',n=v=>nf(locale).format(v||0);
 return rankRow({rank:x.rank,cover:x.cover,title:x.title,name,hint,lang:'lang'in x?x.lang:'ja',owned:!!mine,extra:!mine&&x.sid?`<button type="button" class="cm-add" data-lb-add="${esc(x.sid)}">${esc(w.add)}</button>`:'',attrs:x.gameId?`data-lb-game-id="${esc(x.gameId)}"`:x.mine?`data-lb-own="${esc(x.mine.kind+':'+x.mine.id)}"`:`data-lb-open="${esc(x.url)}"`,sub:esc([x.year||'',x.eps>1?fill(w.eps,{n:n(x.eps)}):'',x.volumes>1?fill(w.volumes,{n:n(x.volumes)}):'',x.regions?.length?regions(x.regions,locale):'',mine?w.added:''].filter(Boolean).join(' · ')),value:x.score?esc(Number(x.score).toFixed(source==='vndb'||source==='mangaupdates'?2:1)):'',side:esc(year?fill(w.fans,{n:n(x.fans)}):fill(w.votes,{n:n(x.votes)}))},esc);
}
/* the body of one chart tab: card with heading and status, the list, then the credit line */
export function chartsHTML(data,locale,esc){
 const w=chartWords(locale),board=CHART_BOARDS.includes(data?.board)?data.board:'gal',source=(CHART_SOURCES[board]||[]).includes(data?.source)?data.source:CHART_SOURCES[board][0];
 /* data.lang: one language only, for the language switch shared with the home page (not drawn here yet) */
 const items=(Array.isArray(data?.items)?data.items:[]).filter(x=>!data.lang||x.lang===data.lang),date=day(data?.updatedAt);
 const error=source==='anilist'?(data?.error==='HTTP_403'?w.denied:data?.error==='HTTP_429'?w.limited:''):'';
 const stale=fill(w.stale,{date:date||'—'});
 const status=data?.state==='stale'?`<p class="lb-note lb-charts-stale">${esc(error?error+' · '+stale:stale)}</p>`:'';
 let body;
 /* 2026-12-16 the top three as covers (the library's grid), the rest as Bangumi's rows: both names, year, score next to its votes */
 if(items.length)body=`<ol class="cm-chart-top" role="list">${items.slice(0,3).map(x=>row(x,source,w,locale,esc)).join('')}</ol>${items.length>3?`<ol class="leaderboard-list lb-rows lb-charts cm-chart-rows" role="list">${items.slice(3).map(x=>row(x,source,w,locale,esc)).join('')}</ol>`:''}`;
 else if(data?.state==='pending')body=`<p class="lb-empty">${w.pending}</p>`;
 else if(data?.state==='not-configured')body=`<p class="lb-empty">${w.notReady}</p>`;
 else body=`<div class="leaderboard-offline"><p>${esc(error||w.offline)}</p><button type="button" class="secondary" data-lb-retry>${w.retry}</button></div>`;
 /* no heading: the tab and the source switch above already name the list, the date sits at the right of the sub row */
 return `<section class="cm-charts leaderboard-charts" data-lb-board="${board}">${status}${body}</section>`;
}
