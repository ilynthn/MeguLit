// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-14 引擎百科 (店主: 把 Galgame-Engine-Collect 的引擎资料做成引擎百科). One engine card, opened from game detail →
   技术资料 → 游戏引擎 and from the list page under Tools. The service (services/engine-wiki.cjs) hands the entries of
   core/engine-wiki.json (Galgame-Engine-Collect, CC BY-NC-SA 4.0, written in Chinese) and MeguLit's own support for the
   engine; this page only draws them. The source text stays Chinese in every interface language and is marked so. */

const T={
 zh:{
  title:'引擎百科',lede:'常见 galgame 引擎的作者、授权、官网、代表作和解包工具，以及 MeguLit 现在对它支持到哪一步。',
  search:'搜索引擎、作者、代表作',back:'返回工具',count:n=>n+' 个引擎',empty:'没有匹配的引擎',loading:'正在读取引擎资料…',failed:'引擎资料读取失败',
  filters:{open:'开源',free:'免费使用'},any:'全部',
  fields:{author:'作者或厂商',open:'是否开源',free:'能否免费使用',site:'官网',games:'代表作',unpack:'相关解包工具',names:'原表写法',note:'原表备注'},
  open:{yes:'开源',no:'闭源',unknown:'不明'},free:{yes:'可以免费使用',no:'不能免费使用',unknown:'不明'},
  chipFree:{yes:'免费',no:'不免费'},none:'原表没有写',
  support:'MeguLit 支持',supportRows:{detected:'游戏库自动识别',reader:'离线读取剧本',layer:'引擎层设置',seeds:'The Seed 已适配'},
  on:'已支持',off:'暂无',seeds:(n,v)=>n?n+' 部'+(v?'，其中 '+v+' 部已实测':''):'还没有',seedChip:n=>'MeguLit · Seed '+n+' 部',knownChip:'MeguLit 能识别',
  unmatched:'这个引擎还没和 MeguLit 的引擎名对上，不显示支持程度。',notInWiki:'Galgame-Engine-Collect 还没收录这个引擎，下面只有 MeguLit 自己的支持情况。',
  credit:'资料来自 Galgame-Engine-Collect（CC BY-NC-SA 4.0）',sourceLang:'',close:'关闭',tools:'相关开发 / 翻译工具',
  card:'打开引擎卡'
 },
 en:{
  title:'Engine encyclopedia',lede:'Who made the common visual novel engines, their license, website, well-known games and unpacking tools, and how far MeguLit supports each one.',
  search:'Search engines, authors, games',back:'Back to Tools',count:n=>n+(n===1?' engine':' engines'),empty:'No engine matches',loading:'Loading engine data…',failed:'Could not load the engine data',
  filters:{open:'Open source',free:'Free to use'},any:'All',
  fields:{author:'Author or company',open:'Open source',free:'Free to use',site:'Website',games:'Well-known games',unpack:'Unpacking tools',names:'Names in the source',note:'Source remark'},
  open:{yes:'Open source',no:'Closed source',unknown:'Unknown'},free:{yes:'Free to use',no:'Not free',unknown:'Unknown'},
  chipFree:{yes:'Free',no:'Not free'},none:'Not given in the source',
  support:'MeguLit support',supportRows:{detected:'Recognised in the library',reader:'Reads scripts offline',layer:'Engine layer',seeds:'Adapted in The Seed'},
  on:'Yes',off:'Not yet',seeds:(n,v)=>n?n+(n===1?' game':' games')+(v?', '+v+' verified':''):'None yet',seedChip:n=>'MeguLit · Seed '+n,knownChip:'MeguLit detects it',
  unmatched:'This engine is not matched to a MeguLit engine name yet, so no support is shown.',notInWiki:'Galgame-Engine-Collect has no entry for this engine; only MeguLit\'s own support is shown.',
  credit:'Data from Galgame-Engine-Collect (CC BY-NC-SA 4.0)',sourceLang:'Source text in Chinese',close:'Close',tools:'Related development and translation tools',
  card:'Open engine card'
 },
 ja:{
  title:'エンジン事典',lede:'よく使われるノベルゲームエンジンの作者、ライセンス、公式サイト、代表作、展開ツール、そして MeguLit がどこまで対応しているか。',
  search:'エンジン・作者・代表作を検索',back:'ツールに戻る',count:n=>n+' 件のエンジン',empty:'一致するエンジンがありません',loading:'エンジン情報を読み込み中…',failed:'エンジン情報を読み込めませんでした',
  filters:{open:'オープンソース',free:'無料で使用'},any:'すべて',
  fields:{author:'作者・開発元',open:'オープンソース',free:'無料で使えるか',site:'公式サイト',games:'代表作',unpack:'展開ツール',names:'原表の表記',note:'原表の備考'},
  open:{yes:'オープンソース',no:'クローズドソース',unknown:'不明'},free:{yes:'無料で使える',no:'無料では使えない',unknown:'不明'},
  chipFree:{yes:'無料',no:'有料'},none:'原表に記載なし',
  support:'MeguLit の対応',supportRows:{detected:'ライブラリで自動判別',reader:'シナリオをオフラインで読む',layer:'エンジン層の設定',seeds:'The Seed で対応済み'},
  on:'対応',off:'未対応',seeds:(n,v)=>n?n+' 作品'+(v?'（うち '+v+' 作品は実機確認済み）':''):'まだなし',seedChip:n=>'MeguLit · Seed '+n+' 作品',knownChip:'MeguLit で判別可',
  unmatched:'このエンジンはまだ MeguLit のエンジン名と対応付けていないため、対応状況は表示しません。',notInWiki:'Galgame-Engine-Collect にはこのエンジンの項目がありません。MeguLit の対応状況だけを表示します。',
  credit:'資料：Galgame-Engine-Collect（CC BY-NC-SA 4.0）',sourceLang:'原文は中国語',close:'閉じる',tools:'関連する開発・翻訳ツール',
  card:'エンジンカードを開く'
 }
};
export const engineWikiWords=locale=>T[locale]||T.zh;

/* a source cell: text and links ({t,u}); links open through the service, which opens only addresses the data holds */
const richHTML=(segments,esc)=>(segments||[]).map(s=>typeof s==='string'?esc(s):`<button type="button" class="ew-link" data-ew-url="${esc(s.u)}">${esc(s.t)}</button>`).join('');
const plain=segments=>(segments||[]).map(s=>typeof s==='string'?s:s.t).join('');
const zh=(html,cls='')=>`<span class="ew-src${cls?' '+cls:''}" lang="zh-CN">${html}</span>`;

function supportHTML(support,w,esc){
 if(!support)return `<p class="ew-note-line">${esc(w.unmatched)}</p>`;
 const flag=(k)=>`<li data-ew-support="${k}" data-on="${support[k]?1:0}"><span>${esc(w.supportRows[k])}</span><b>${esc(support[k]?w.on:w.off)}</b></li>`;
 const n=support.seeds?.games||0,v=support.seeds?.verified||0;
 return `<ul class="ew-support">${['detected','reader','layer'].map(flag).join('')}<li data-ew-support="seeds" data-on="${n?1:0}"><span>${esc(w.supportRows.seeds)}</span><b>${esc(w.seeds(n,v))}</b></li></ul>`;
}

/* the card body. entry: a wiki entry or null; support: MeguLit's support or null; label: the game's engine label */
export function engineCardHTML({entry,support,label=''},locale,esc){
 const w=engineWikiWords(locale),none=`<span class="ew-none">${esc(w.none)}</span>`;
 const name=entry?.name||label||'—';
 const fact=(k,html)=>`<div class="ew-fact" data-ew-fact="${k}"><dt>${esc(w.fields[k])}</dt><dd>${html}</dd></div>`;
 const yn=(k,v)=>`<span class="ew-state" data-state="${esc(v?.value||'unknown')}">${esc(w[k][v?.value]||w[k].unknown)}</span>`;
 const list=(items,k)=>items?.length?`<section class="ew-block" data-ew-block="${k}"><h3>${esc(w.fields[k])}</h3><ul class="ew-chips">${items.map(i=>`<li>${zh(richHTML(i,esc))}</li>`).join('')}</ul></section>`:'';
 const notes=entry?[entry.open?.note,entry.free?.note].filter(Boolean):[];
 const body=entry?`<dl class="ew-facts">
   ${fact('author',entry.author?.length?zh(richHTML(entry.author,esc)):none)}
   ${fact('open',yn('open',entry.open))}${fact('free',yn('free',entry.free))}
   ${fact('site',entry.sites?.length?entry.sites.map(s=>`<button type="button" class="ew-link" data-ew-url="${esc(s.u)}">${esc(s.t)}</button>`).join('<br>'):none)}
  </dl>
  ${notes.length?`<section class="ew-block" data-ew-block="note"><h3>${esc(w.fields.note)}</h3>${notes.map(n=>`<p class="ew-remark">${zh(esc(n))}</p>`).join('')}</section>`:''}
  ${list(entry.games,'games')}${list(entry.unpack,'unpack')}`:`<p class="ew-note-line">${esc(w.notInWiki)}</p>`;
 const aka=entry?.names?.length?`<p class="ew-aka">${esc(w.fields.names)}：${zh(entry.names.map(esc).join(' / '))}</p>`:'';
 return `<header class="ew-card-head"><span class="ew-kicker">${esc(w.title)}</span>${entry&&w.sourceLang?`<span class="ew-lang">${esc(w.sourceLang)}</span>`:''}
  <h2 ${entry?'lang="zh-CN"':''}>${esc(name)}</h2>${aka}</header>
  <div class="ew-card-body">${body}<section class="ew-block ew-support-block" data-ew-block="support"><h3>${esc(w.support)}</h3>${supportHTML(support,w,esc)}</section></div>
  ${entry?`<footer class="ew-credit"><button type="button" class="ew-link" data-ew-url="https://github.com/2439905184/Galgame-Engine-Collect">${esc(w.credit)}</button></footer>`:''}`;
}

const bindLinks=(root,api)=>root.querySelectorAll('[data-ew-url]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();api('engine_wiki_open',{url:b.dataset.ewUrl}).catch(()=>{});}));

/* opens the card; give {entry,support} from the list, or {engine} (a game's engine label) to ask the service */
export async function openEngineCard({api,locale,esc,entry,support,engine}){
 const w=engineWikiWords(locale);
 document.querySelectorAll('dialog.ew-dialog').forEach(d=>{try{d.close();}catch{}d.remove();});
 const d=document.createElement('dialog');d.className='ew-dialog';d.setAttribute('aria-label',w.title);
 const close=()=>{try{d.close();}catch{}d.remove();};
 const paint=card=>{d.innerHTML=`<button type="button" class="ew-close" data-ew-close aria-label="${esc(w.close)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>${engineCardHTML(card,locale,esc)}`;
  d.querySelector('[data-ew-close]').onclick=close;bindLinks(d,api);};
 d.addEventListener('click',e=>{if(e.target===d)close();});d.addEventListener('close',()=>d.remove());
 if(entry||support)paint({entry,support});else{d.innerHTML=`<p class="ew-note-line">${esc(w.loading)}</p>`;}
 document.body.append(d);d.showModal();
 if(!entry&&!support){
  try{const r=await api('engine_wiki',{engine:String(engine||'')});if(d.isConnected)paint({entry:r?.entry||null,support:r?.support||null,label:engine});}
  catch{if(d.isConnected)d.innerHTML=`<p class="ew-note-line">${esc(w.failed)}</p>`;}
 }
 d.querySelector('[data-ew-close]')?.focus({preventScroll:true});
 return d;
}

/* ---------- the list page (Tools → 引擎百科) ---------- */
export function engineWikiPageHTML(locale,esc){
 const w=engineWikiWords(locale);
 const seg=(k,vals)=>`<div class="ew-filter" role="group" aria-label="${esc(w.filters[k])}"><span>${esc(w.filters[k])}</span>${vals.map(([v,label])=>`<button type="button" data-ew-filter="${k}" data-value="${v}" aria-pressed="${v===''}">${esc(label)}</button>`).join('')}</div>`;
 return `<div class="grimoire-page tk-page ew-page"><button type="button" class="tk-go tk-quiet ew-back" data-ew-back><span aria-hidden="true">←</span>${esc(w.back)}</button>
  <header class="tk-head"><div class="tk-head-text"><h1>${esc(w.title)}</h1><p class="tk-lede">${esc(w.lede)}</p></div>
  <label class="tk-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input type="search" data-tools-search data-ew-search placeholder="${esc(w.search)}" aria-label="${esc(w.search)}" autocomplete="off" spellcheck="false"></label></header>
  <div class="ew-bar">${seg('open',[['',w.any],['yes',w.open.yes],['no',w.open.no]])}${seg('free',[['',w.any],['yes',w.chipFree.yes],['no',w.chipFree.no]])}<span class="ew-count" data-ew-count aria-live="polite"></span></div>
  <div class="ew-grid" data-ew-list><p class="tk-empty">${esc(w.loading)}</p></div><p class="tk-empty" data-ew-empty hidden>${esc(w.empty)}</p>
  <section class="ew-tools" data-ew-tools hidden></section>
  <p class="ew-page-credit"><button type="button" class="ew-link" data-ew-url="https://github.com/2439905184/Galgame-Engine-Collect">${esc(w.credit)}</button></p></div>`;
}

const haystack=e=>[e.name,...(e.names||[]),e.engine||'',plain(e.author),...(e.games||[]).map(plain),...(e.unpack||[]).map(plain),...(e.sites||[]).map(s=>s.t)].join(' ').toLowerCase();

function itemHTML(e,w,esc){
 const chip=(cls,text,state='')=>`<span class="ew-chip ${cls}"${state?` data-state="${esc(state)}"`:''}>${esc(text)}</span>`;
 const chips=[e.open?.value!=='unknown'?chip('ew-chip-open',w.open[e.open.value],e.open.value):'',e.free?.value!=='unknown'?chip('ew-chip-free',w.chipFree[e.free.value],e.free.value):'',
  e.support?.seeds?.games?chip('ew-chip-seed',w.seedChip(e.support.seeds.games)):e.support?.detected?chip('ew-chip-seed',w.knownChip):''].join('');
 return `<button type="button" class="ew-item" data-ew-key="${esc(e.key)}" data-open="${esc(e.open?.value||'unknown')}" data-free="${esc(e.free?.value||'unknown')}" data-search="${esc(haystack(e))}" aria-label="${esc(w.card+' · '+e.name)}">
  <span class="ew-item-name" lang="zh-CN">${esc(e.name)}</span><span class="ew-item-by" lang="zh-CN">${esc(plain(e.author)||w.none)}</span><span class="ew-chips-row">${chips}</span></button>`;
}

/* onBack: back to the Tools page */
export function mountEngineWiki(page,{api,locale,esc,onBack}){
 if(!page)return;const w=engineWikiWords(locale),alive=()=>page.isConnected;
 const box=page.querySelector('[data-ew-list]'),search=page.querySelector('[data-ew-search]'),empty=page.querySelector('[data-ew-empty]'),count=page.querySelector('[data-ew-count]');
 const state={open:'',free:''};let entries=[];
 page.querySelector('[data-ew-back]').onclick=()=>onBack?.();
 bindLinks(page.querySelector('.ew-page-credit'),api);
 const filter=()=>{const words=search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);let shown=0;
  box.querySelectorAll('.ew-item').forEach(item=>{const hit=words.every(x=>item.dataset.search.includes(x))&&(!state.open||item.dataset.open===state.open)&&(!state.free||item.dataset.free===state.free);item.hidden=!hit;if(hit)shown++;});
  empty.hidden=shown>0||!entries.length;count.textContent=entries.length?w.count(shown):'';};
 search.addEventListener('input',filter);
 search.addEventListener('keydown',e=>{if(e.key==='Escape'&&search.value){e.stopPropagation();search.value='';filter();}});
 page.querySelectorAll('[data-ew-filter]').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.ewFilter;state[k]=b.dataset.value;
  page.querySelectorAll(`[data-ew-filter="${k}"]`).forEach(x=>x.setAttribute('aria-pressed',String(x===b)));filter();}));
 return api('engine_wiki').then(r=>{if(!alive())return;entries=r?.engines||[];
  box.innerHTML=entries.map(e=>itemHTML(e,w,esc)).join('');
  box.querySelectorAll('.ew-item').forEach(item=>item.addEventListener('click',()=>{const e=entries.find(x=>x.key===item.dataset.ewKey);if(e)openEngineCard({api,locale,esc,entry:e,support:e.support});}));
  const tools=r?.tools||[],host=page.querySelector('[data-ew-tools]');
  if(tools.length){host.innerHTML=`<h2>${esc(w.tools)}</h2><ul>${tools.map(t=>`<li lang="zh-CN"><b>${esc(t.name)}</b>${(t.links||[]).map(l=>`<button type="button" class="ew-link" data-ew-url="${esc(l.u)}">${esc(l.t)}</button>`).join('')}</li>`).join('')}</ul>`;host.hidden=false;bindLinks(host,api);}
  filter();
 }).catch(()=>{if(alive())box.innerHTML=`<p class="tk-empty">${esc(w.failed)}</p>`;});
}
