import {messages} from './i18n.js';
import * as selectMotion from './library-select-motion.js';
/* filter (web/library-filters.js libraryFilter): while a filter is on, collections open up and every game that passes is listed on its own */
export function libraryEntries(model,query='',selecting=false,filter=null){
 const state=model.collections||{series:[],memberships:[],suggestions:[]},term=query.normalize('NFKC').toLocaleLowerCase().trim(),matches=values=>values.some(v=>String(v||'').normalize('NFKC').toLocaleLowerCase().includes(term));
 const memberIds=new Set(state.memberships.map(m=>m.gameId));
 if(filter?.active())return {series:[],games:model.games.filter(g=>filter.passes(g)&&(!term||matches([g.title,...(g.aliases||[])]))),suggestions:[]};
 return {series:selecting?[]:state.series.filter(s=>s.count>0&&(!term||matches([s.name,s.originalName,...s.aliases]))),games:model.games.filter(g=>term?matches([g.title,...(g.aliases||[])]):selecting||!memberIds.has(g.id)),
  suggestions:state.suggestions};
}
export function sortMembers(games,members,mode,locale){
 const byId=new Map(members.map(m=>[m.gameId,m])),fallback=(a,b)=>(byId.get(a.id)?.customOrder??0)-(byId.get(b.id)?.customOrder??0)||a.title.localeCompare(b.title,
  locale)||a.id.localeCompare(b.id);
 const value=g=>{const m=byId.get(g.id);if(mode==='story')return m.storyOrder;if(mode==='release')return m.releaseOrder??(m.releasedOn?Date.parse(m.releasedOn)/86400000:null);
  return null;};
 return [...games].sort((a,b)=>{if(mode==='name')return a.title.localeCompare(b.title,locale)||fallback(a,b);if(mode==='recent')return (b.lastPlayedAt||0)-(a.lastPlayedAt||0)||fallback(a,
  b);if(mode==='story'||mode==='release'){const x=value(a),y=value(b);if(x==null&&y!=null)return 1;if(x!=null&&y==null)return -1;if(x!=null&&y!=null&&x!==y)return x-y;
  }return fallback(a,b);});
}
export function createSeriesLibrary(env){
 const selected=new Set(),managementOpen=new Set();let selecting=false;
 const w=()=>messages[env.locale()].series,esc=env.esc,icon=env.icon;
 const state=()=>env.model().collections||{series:[],memberships:[],suggestions:[]};
 const commit=async(action,params)=>{try{const result=await env.api(action,params);await env.reload();return result;}catch(error){env.toast(w().failed);throw error;
  }};
 function image(series){if(series.cover)return series.cover;const work=membersOf(series).works.find(work=>work.games.some(g=>g.cover));
  return work?leadOf(work).cover||work.games.find(g=>g.cover).cover:'';}
 /* 2026-12-12 (owner: 合集卡和普通卡几乎一样、合集页大片空白难看难用). A 合集 holds works; the installs of one work (Steam, retail,
    a Chinese build: the membership's work, services/series.cjs) are versions of that work, never counted as two works. */
 function membersOf(series,pending=null){
  const ms=pending?pending.ids.map((gameId,i)=>({gameId,customOrder:i,work:'game:'+gameId})):state().memberships.filter(m=>m.seriesId===series.id);
  const byId=new Map(env.model().games.map(g=>[g.id,g]));
  const games=sortMembers(ms.map(m=>byId.get(m.gameId)).filter(Boolean),ms,series.sortMode||'custom',env.locale());
  const works=[],at=new Map();
  for(const game of games){const member=ms.find(m=>m.gameId===game.id),key=member?.work||'game:'+game.id;
   if(!at.has(key)){at.set(key,works.length);works.push({key,games:[],members:[]});}
   const work=works[at.get(key)];work.games.push(game);work.members.push(member);}
  return {members:ms,games,works};
 }
 /* the install that stands for a work: one that is there to play, with a cover */
 const leadOf=work=>work.games.find(g=>g.available&&g.cover)||work.games.find(g=>g.available)||work.games.find(g=>g.cover)||work.games[0];
 const isVersions=(series,works,games)=>series.kind==='versions'||works.length===1&&games.length>1;
 const sumOf=(games,key)=>games.reduce((n,g)=>n+(g[key]||0),0);
 const lastOf=games=>Math.max(0,...games.map(g=>g.lastPlayedAt||0));
 function collectionCard(series,cls='',pending=null){
  const {games,works}=membersOf(series,pending),sw=w(),versions=!pending&&isVersions(series,works,games),front=pending?pending.src:image(series);
  /* the stack behind the front cover: the other works' covers, or for the versions of one work the edge of the same cover */
  const backs=(versions?[front]:works.map(work=>leadOf(work).cover).filter(src=>src&&src!==front)).filter(Boolean).slice(0,2);
  const seconds=sumOf(games,'readingSeconds'),words=sumOf(games,'learnedWords'),installed=games.filter(g=>g.available).length,size=versions?sw.versions(games.length):sw.count(works.length||games.length);
  return `<div class="library-card series-collection ${versions?'is-versions':'is-series'} ${cls}" data-series-drop="${esc(series.id)}"><button class="game-card" data-series="${esc(series.id)}" aria-label="${esc(series.name+' · '+size)}"><span class="cover-frame" data-layers="${backs.length}">${backs.map((src,i)=>`<span class="series-layer" style="--layer:${i+1}" aria-hidden="true"><img src="${esc(src)}" alt="" loading="lazy"></span>`).join('')}${front?`<img class="cover" src="${esc(front)}" alt="" loading="lazy">`:`<span class="hero-placeholder">${icon('library')}</span>`}<span class="game-hover"><strong>${esc(series.name)}</strong><span>${sw.installedCount} · ${installed}/${games.length}</span><span>${sw.totalReading} · ${env.duration(seconds)}</span><span>${sw.totalWords} · ${env.number(words)}</span><span>${sw.lastPlayed} · ${env.relativeTime(lastOf(games))}</span></span></span><span class="game-caption mq-box"><span class="mq">${esc(series.name)}</span></span><span class="library-card-meta"><span class="series-caption"><span class="series-kind">${icon('layers')}${esc(versions?sw.versionsKind:sw.seriesKind)}</span><span class="series-count">${esc(size)}</span></span><span class="library-card-numbers"><span class="series-installed-count" title="${esc(sw.installedCount)}">${esc(sw.installedOf(installed,games.length))}</span>${seconds?`<span title="${esc(sw.totalReading)}">${icon('clock')}${env.duration(seconds)}</span>`:''}</span></span></button></div>`;
 }
 function gameCard(game,member,manage=false,cls=''){const order=selected.has(game.id)?[...selected].indexOf(game.id)+1:0,sw=w();return `<div class="series-game ${order?'is-selected':''} ${cls}" data-member-id="${esc(game.id)}" draggable="true">${manage?'':marks(order)}${env.card(game,true)}${member?`<div class="series-member-meta">${member.edition?`<span class="series-edition" title="${esc(member.edition)}">${esc(member.edition)}</span>`:''}<span class="series-installed ${game.available?'available':''}">${esc(game.available?sw.installed:sw.missing)}</span></div>`:''}${manage&&member?`<div class="series-member-tools" role="group" aria-label="${esc(sw.orderEdit)}"><button type="button" data-order-move="up" data-id="${esc(game.id)}" title="${esc(sw.up)}" aria-label="${esc(sw.up)}">↑</button><button type="button" data-order-move="down" data-id="${esc(game.id)}" title="${esc(sw.down)}" aria-label="${esc(sw.down)}">↓</button><button type="button" data-remove-member="${esc(game.id)}" title="${esc(sw.remove)}" aria-label="${esc(sw.remove)}">${icon('close')}</button></div><details class="series-order-editor"><summary>${sw.orderEdit}</summary>${[['storyOrder','number',sw.storyNumber],['releaseOrder','number',sw.releaseNumber],['releasedOn','date',sw.releaseDate],['edition','text',sw.edition]].map(([key,type,label])=>`<label><span>${label}</span><input data-member-field="${key}" data-id="${esc(game.id)}" type="${type}" ${type==='number'?'step="any"':''} value="${esc(member[key]??'')}" placeholder="${esc(sw.unknown)}"></label>`).join('')}</details>`:''}</div>`;
  }
 function bindGames(target,seriesId=null,ordered=[]){
  env.bindGames(target);
  target.querySelectorAll('[data-member-id]').forEach(node=>bindMember(node,seriesId,ordered));
 }
 function bindMember(node,seriesId=null,ordered=[]){
   node.addEventListener('click',event=>{if(!selecting)return;event.preventDefault();event.stopImmediatePropagation();toggleOne(node);},{capture:true});
   
   node.ondragstart=event=>{if(selecting){event.preventDefault();return;}event.dataTransfer.setData('application/x-megulit-game',node.dataset.memberId);event.dataTransfer.effectAllowed='move';};
   /* ordered: the 合集's works as groups of game ids (a work's versions move together) */
   if(seriesId){node.ondragover=event=>{if(state().series.find(s=>s.id===seriesId)?.sortMode==='custom'){event.preventDefault();node.classList.add('series-drop-target');
    }};node.ondragleave=()=>node.classList.remove('series-drop-target');node.ondrop=async event=>{event.preventDefault();node.classList.remove('series-drop-target');
    if(state().series.find(s=>s.id===seriesId)?.sortMode!=='custom')return;const id=event.dataTransfer.getData('application/x-megulit-game'),
    from=ordered.findIndex(g=>g.includes(id)),to=ordered.findIndex(g=>g.includes(node.dataset.memberId));if(from<0||to<0||from===to)return;const next=[...ordered],[moved]=next.splice(from,1);
    next.splice(to,0,moved);await commit('series_order',{id:seriesId,gameIds:next.flat()}).catch(()=>{});};}
 }
 /* Blueprint selection marks: ticks, frame and hover check. Hidden until .lib-selecting. (2026-11-14: no running-number tag; no numbering in the UI) */
 function marks(){return `<span class="bp-sel" aria-hidden="true"><i class="bp-ticks"></i><i class="bp-frame"></i><i class="bp-box">${icon('check')}</i></span>`;}
 function countParts(){const probe=987654321,text=String(w().selected(probe)),at=text.indexOf(String(probe));return at<0?[text,'']:[text.slice(0,at).trim(),text.slice(at+String(probe).length).trim()];}
 const backLabel=()=>({zh:'返回',en:'Back',ja:'戻る'})[env.locale()]||'Back';
 /* the bar: count, then either the two actions or the inline name field (no modal: naming needs neither interruption nor protected focus) */
 function barHTML(){const [pre,post]=countParts(),sw=w();return `<div class="bp-bar" role="toolbar" aria-label="${esc(sw.select)}"><i class="bp-rule" aria-hidden="true"></i><span class="bp-tagline" aria-hidden="true"><span class="bp-code"><i></i></span><span class="bp-label">select</span></span><span class="bp-count-wrap" aria-live="polite" aria-label="${esc(sw.selected(selected.size))}">${pre?`<span>${esc(pre)}</span>`:''}<span class="bp-count"><span>${selected.size}</span></span>${post?`<span>${esc(post)}</span>`:''}</span><span class="bp-actions"><button type="button" class="bp-create" data-create ${selected.size<2?'disabled':''}>${icon('layers')}<span>${esc(sw.create)}</span></button><button type="button" class="bp-cancel" data-select-cancel>${esc(sw.cancel)}</button></span><form class="bp-name" hidden><input class="bp-input" name="name" required maxlength="200" autocomplete="off" placeholder="${esc(sw.name)}" aria-label="${esc(sw.name)}"><button class="bp-create" type="submit" data-name-confirm>${icon('layers')}<span>${esc(sw.create)}</span></button><button type="button" class="bp-cancel" data-name-back>${esc(backLabel())}</button></form></div>`;}
 function bindBar(root){const bar=root.querySelector('.bp-bar');if(!bar)return;const form=bar.querySelector('.bp-name'),input=form.querySelector('input');
  bar.querySelector('[data-create]').addEventListener('click',()=>{if(selected.size<2)return;bar.classList.add('is-naming');form.hidden=false;selectMotion.naming(bar,true);input.focus();});
  const back=()=>{bar.classList.remove('is-naming');form.hidden=true;selectMotion.naming(bar,false);bar.querySelector('[data-create]')?.focus();};
  bar.querySelector('[data-name-back]').addEventListener('click',back);input.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();back();}});
  form.addEventListener('submit',e=>{e.preventDefault();const name=input.value.trim();if(!name){input.focus();return;}form.querySelector('[data-name-confirm]').disabled=true;createInPlace(root,name,[...selected]);});
  bar.querySelector('[data-select-cancel]').addEventListener('click',()=>toggleSelection(root));}
 function bindCollection(node){node.querySelector('[data-series]')?.addEventListener('click',()=>env.openSeries(node.dataset.seriesDrop));
  node.ondragover=e=>{e.preventDefault();node.classList.add('series-drop-target');};node.ondragleave=()=>node.classList.remove('series-drop-target');
  node.ondrop=async e=>{e.preventDefault();node.classList.remove('series-drop-target');const id=e.dataTransfer.getData('application/x-megulit-game');if(env.model().games.some(g=>g.id===id))await commit('series_assign',
   {id:node.dataset.seriesDrop,gameIds:[id]}).catch(()=>{});};}
 const nodeOf=(root,id)=>root.querySelector(`.series-game[data-member-id="${CSS.escape(id)}"]`);
 /* one card: class toggle, update the bar. No re-render. */
 function toggleOne(node){const root=node.closest('#library-results')||node.parentElement,id=node.dataset.memberId,on=!selected.has(id),before=selected.size;
  if(on)selected.add(id);else selected.delete(id);
  node.classList.toggle('is-selected',on);node.querySelector('.game-card')?.setAttribute('aria-pressed',String(on));
  root.classList.toggle('bp-has',selected.size>0);syncBar(root,before);selectMotion.toggle(node,on);}
 function syncBar(root,before){const bar=root.querySelector('.bp-bar');if(!bar)return;selectMotion.count(bar,selected.size,before);
  bar.querySelector('.bp-count-wrap')?.setAttribute('aria-label',w().selected(selected.size));const b=bar.querySelector('[data-create]');if(!b)return;const was=b.disabled;b.disabled=selected.size<2;if(was&&!b.disabled)selectMotion.arm(b);
  if(selected.size<2&&bar.classList.contains('is-naming'))bar.querySelector('[data-name-back]')?.click();}
 function clearPicks(root){for(const id of selected){const n=nodeOf(root,id);if(!n)continue;n.classList.remove('is-selected');n.querySelector('.game-card')?.removeAttribute('aria-pressed');}selected.clear();}
 function setModeClasses(root,on){root.classList.toggle('lib-selecting',on);root.classList.toggle('bp-has',on&&selected.size>0);if(on){clearTimeout(layerTimer);root.classList.add('bp-layers');}else dropLayers(root);}
 let layerTimer=0;
 function dropLayers(root){clearTimeout(layerTimer);layerTimer=setTimeout(()=>{if(selecting)return;if(selectMotion.isBusy())return dropLayers(root);(window.requestIdleCallback||setTimeout)(()=>{if(!selecting)root.classList.remove('bp-layers');});},400);}
 /* the plain grid renders both modes at once: collection cards carry .bp-norm-only, games that already sit in a collection
    carry .bp-sel-only, so entering or leaving the mode is a class toggle and never inserts or removes cards (a mid-grid
    insert restyles every following card, ~50 ms). */
 const inPlace=root=>!!root?.classList.contains('lib-list')&&!!root.querySelector(':scope>.library-grid')&&!root.querySelector('.series-suggestions');
 const modeOnly=grid=>!!grid.querySelector(':scope>:is(.bp-sel-only,.bp-norm-only)');
 async function toggleSelection(root){if(!root||selectMotion.isBusy())return;
  if(!inPlace(root)||(selecting&&env.libraryView?.()!=='list')){selecting=!selecting;selected.clear();renderLibrary(root);if(selecting)selectMotion.enter(root,()=>{});return;}
  const grid=root.querySelector('.library-grid'),reflow=modeOnly(grid);
  if(!selecting){selecting=true;selected.clear();root.querySelector('.library-empty-hint')?.remove();await selectMotion.prepare();
   await selectMotion.enter(root,()=>{const on=()=>{root.insertAdjacentHTML('beforeend',barHTML());bindBar(root);setModeClasses(root,true);};if(reflow)selectMotion.flip(grid,on);else on();});return;}
  await selectMotion.leave(root,()=>{const off=()=>{selecting=false;clearPicks(root);root.querySelector('.bp-bar')?.remove();setModeClasses(root,false);};if(reflow)selectMotion.flip(grid,off);else off();});env.onSelectionDone?.();}
 /* create from the bar. One cut at t=0: the picked cards become members (.bp-sel-only, they stay in the DOM) and a
    placeholder collection card is appended (CSS order puts collections first), so the grid changes once and never shifts
    again. The stack animation runs straight through; the service result only fills the placeholder in. */
 async function createInPlace(root,name,ids){const grid=root.querySelector('.library-grid'),nodes=ids.map(id=>nodeOf(root,id)).filter(Boolean);
  const src=nodes[0]?.querySelector('img.cover')?.getAttribute('src')||'';
  const job=env.api('series_create',{name,gameIds:ids}).then(async result=>{await env.refresh();return result;});
  let card=null;
  await selectMotion.create({root,nodes,apply:()=>{selecting=false;clearPicks(root);nodes.forEach(n=>n.classList.add('bp-sel-only'));setModeClasses(root,false);
   grid.insertAdjacentHTML('beforeend',collectionCard({id:'',name,count:ids.length},'bp-norm-only bp-pending',{src,ids}));card=grid.lastElementChild;return card;}});
  try{const result=await job,series=state().series.find(s=>s.id===result.id);if(!series||!card)throw Error('SERIES_MISSING');
   const t=document.createElement('template');t.innerHTML=collectionCard(series,'bp-norm-only');card.dataset.seriesDrop=series.id;card.classList.remove('bp-pending');
   card.replaceChildren(...t.content.firstElementChild.childNodes);bindCollection(card);settle(grid,card);/* the manage view draws itself again with the new collection */setTimeout(()=>env.onSelectionDone?.(),900);}
  catch{env.toast(w().failed);card?.remove();nodes.forEach(n=>n.classList.remove('bp-sel-only'));}}
 function settle(grid,card){setTimeout(()=>(window.requestIdleCallback||setTimeout)(()=>{if(!card.isConnected||selectMotion.isBusy())return;const first=[...grid.children].find(n=>!n.classList.contains('series-collection'));if(first&&card.compareDocumentPosition(first)&Node.DOCUMENT_POSITION_PRECEDING)grid.insertBefore(card,first);}),1600);}
 function renderLibrary(target){if(!target)return;const model=env.model(),query=env.search(),entries=libraryEntries(model,query,selecting,env.filter?.());for(const id of selected)if(!model.games.some(g=>g.id===id))selected.delete(id);
  const scroll=target.querySelector('.library-grid')?.scrollTop||0;
  const suggestions=!selecting&&entries.suggestions.length?`<details class="series-suggestions"><summary>${w().suggest} · ${entries.suggestions.length}</summary>${entries.suggestions.map((s,i)=>`<div><span>${esc(model.games.find(g=>g.id===s.gameId)?.title||'')} → ${esc(s.name)}</span><button class="text-button" data-suggest="${i}" data-accept="true">${w().accept}</button><button class="text-button" data-suggest="${i}" data-accept="false">${w().dismiss}</button></div>`).join('')}</details>`:'';
  let cards;
  if(selecting||env.libraryView?.()==='list'){const normal=libraryEntries(model,query,false,env.filter?.()),picking=libraryEntries(model,query,true,env.filter?.()),inNormal=new Set(normal.games.map(g=>g.id)),inPicking=new Set(picking.games.map(g=>g.id));
   cards=normal.series.map(s=>collectionCard(s,'bp-norm-only')).join('')+model.games.filter(g=>inNormal.has(g.id)||inPicking.has(g.id)).map(g=>gameCard(g,null,false,!inNormal.has(g.id)?'bp-sel-only':!inPicking.has(g.id)?'bp-norm-only':'')).join('');}
  else cards=entries.series.map(s=>collectionCard(s)).join('')+entries.games.map(g=>gameCard(g)).join('');
  /* the bar goes last: inserting it before the grid would restyle every card (sibling invalidation) */
  target.innerHTML=`${suggestions}<div class="games-grid library-grid">${cards}</div>${selecting?barHTML():''}`;
  bindGames(target);bindBar(target);target.classList.toggle('bp-has',selecting&&selected.size>0);if(selecting)target.classList.add('bp-layers');
  target.querySelectorAll('[data-series-drop]').forEach(bindCollection);
  target.querySelectorAll('[data-suggest]').forEach(b=>b.onclick=()=>{const s=entries.suggestions[Number(b.dataset.suggest)];commit('series_suggestion',{gameId:s.gameId,
   key:s.key,accept:b.dataset.accept==='true'}).catch(()=>{});});
  if(!entries.games.length&&!entries.series.length)target.insertAdjacentHTML('beforeend',`<p class="settings-help library-empty-hint">${esc(env.text().noResults)}</p>`);
  const grid=target.querySelector('.games-grid');
  env.onLibraryRendered?.(grid,selecting);
  if(target.classList.contains('lib-list'))grid.scrollTop=scroll;
 }
 function createCollection(ids){const dialog=env.modal(`<h2>${w().create}</h2><form><label class="form-label">${w().name}<input class="form-input" name="name" required maxlength="200" autofocus></label><div class="dialog-actions"><button type="button" class="secondary" data-cancel>${w().close}</button><button class="primary" type="submit">${w().create}</button></div></form>`);
  dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();const name=dialog.querySelector('input').value.trim();
  if(!name)return;const b=dialog.querySelector('[type=submit]');b.disabled=true;try{const result=await commit('series_create',{name,gameIds:ids});selecting=false;
  selected.clear();dialog.close();env.openSeries(result.id);}catch{b.disabled=false;}};}
 function chooseCollection(ids){const dialog=env.modal(`<h2>${w().addTo}</h2><div class="series-picker">${state().series.map(s=>`<button class="secondary" data-pick-series="${esc(s.id)}">${esc(s.name)}</button>`).join('')||`<p class="settings-help">${w().noCollections}</p>`}<button class="text-button" data-new>${w().create}</button><button class="text-button" data-close>${w().close}</button></div>`);
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.querySelector('[data-new]').onclick=()=>{dialog.close();createCollection(ids);};dialog.querySelectorAll('[data-pick-series]').forEach(b=>b.onclick=async()=>{
  b.disabled=true;try{await commit('series_assign',{id:b.dataset.pickSeries,gameIds:ids});dialog.close();}catch{b.disabled=false;}});}
 /* a version note as the service wrote it (Steam版 · 中文版 · 2013) in the page's language */
 const editionText=text=>String(text||'').split(' · ').map(part=>w().editionWords?.[part]||part).join(' · ');
 const yearOf=work=>{const years=work.games.map(g=>g.work?.year).filter(Boolean);if(years.length)return Math.min(...years);const date=work.members.map(m=>m?.releasedOn).find(Boolean);return date?Number(date.slice(0,4)):0;};
 /* VNDB's length buckets (services/game-classification.cjs) in hours, for a rough "how far" line; labelled as an estimate */
 const BUCKET_HOURS={1:1,2:6,3:20,4:40,5:60};
 const lengthLabel=len=>env.model().workLabels?.length?.[len]?.[env.locale()]||'';
 function versionRow(game,member){const sw=w(),edition=member?.edition?editionText(member.edition):'',zh=member?.language==='zh',lang=zh&&/中文|漢化|汉化/.test(member?.edition||'')?'':zh?sw.langZh:sw.langJa;
  return `<li class="series-version" data-version="${esc(game.id)}"><span class="series-member-meta">${edition?`<span class="series-edition" title="${esc(member.edition)}">${esc(edition)}</span>`:''}${lang?`<span class="series-lang">${esc(lang)}</span>`:''}<span class="series-installed${game.available?' available':''}">${esc(game.available?sw.installed:sw.missing)}</span></span><span class="series-version-actions">${game.available?`<button type="button" class="series-play" data-launch="${esc(game.id)}" aria-label="${esc(sw.play+' · '+game.title+(edition?' · '+edition:''))}">${icon('play')}<span>${esc(sw.play)}</span></button>`:`<button type="button" class="series-locate" data-edit="${esc(game.id)}" title="${esc(sw.locateHint)}">${esc(sw.locate)}</button>`}<span class="series-member-tools"><button type="button" data-remove-member="${esc(game.id)}" title="${esc(sw.remove)}" aria-label="${esc(sw.remove)}">${icon('close')}</button></span></span>${member?`<details class="series-order-editor"><summary>${sw.orderEdit}</summary>${[['storyOrder','number',sw.storyNumber],['releaseOrder','number',sw.releaseNumber],['releasedOn','date',sw.releaseDate],['edition','text',sw.edition]].map(([key,type,label])=>`<label><span>${label}</span><input data-member-field="${key}" data-id="${esc(game.id)}" type="${type}" ${type==='number'?'step="any"':''} value="${esc(member[key]??'')}" placeholder="${esc(sw.unknown)}"></label>`).join('')}</details>`:''}</li>`;}
 function workCard(work){const sw=w(),lead=leadOf(work),year=yearOf(work),seconds=sumOf(work.games,'readingSeconds'),last=lastOf(work.games),
  len=work.games.map(g=>g.work?.length).find(Boolean)||0,ratio=len&&seconds?Math.min(1,seconds/3600/BUCKET_HOURS[len]):0,aka=[...new Set(work.games.map(g=>g.title).filter(t=>t&&t!==lead.title))];
  return `<li class="series-work series-game" data-member-id="${esc(lead.id)}" data-work-members="${esc(work.games.map(g=>g.id).join(' '))}" draggable="true"><button type="button" class="series-work-cover" data-game="${esc(lead.id)}" aria-label="${esc(lead.title)}">${lead.cover?`<img class="cover" src="${esc(lead.cover)}" alt="" loading="lazy">`:`<span class="hero-placeholder">${icon('library')}</span>`}</button><div class="series-work-body"><div class="series-work-head">${year?`<span class="series-work-year">${year}</span>`:''}<h3><button type="button" class="series-work-title" data-game="${esc(lead.id)}">${esc(lead.title)}</button></h3>${aka.length?`<p class="series-work-aka">${aka.map(esc).join(' / ')}</p>`:''}</div><p class="series-work-progress"><span>${seconds?esc(sw.readFor(env.duration(seconds))):esc(sw.unplayed)}</span>${last?`<span>${esc(env.relativeTime(last))}</span>`:''}${len?`<span class="series-work-length" title="${esc(sw.lengthHint)}">${esc(lengthLabel(len))}</span>`:''}</p>${ratio?`<i class="series-work-bar" style="--p:${ratio.toFixed(3)}" title="${esc(sw.lengthHint)}" aria-hidden="true"></i>`:''}<ul class="series-versions" aria-label="${esc(sw.versionsLabel)}">${work.games.map((g,k)=>versionRow(g,work.members[k])).join('')}</ul></div><span class="series-work-tools" role="group" aria-label="${esc(sw.orderEdit)}"><button type="button" data-order-move="up" data-id="${esc(lead.id)}" title="${esc(sw.up)}" aria-label="${esc(sw.up)}">↑</button><button type="button" data-order-move="down" data-id="${esc(lead.id)}" title="${esc(sw.down)}" aria-label="${esc(sw.down)}">↓</button></span></li>`;}
 const SORTS=['release','story','name','recent','custom'];
 function renderDetail(main,id){selecting=false;selected.clear();const s=state().series.find(s=>s.id===id);if(!s){env.back();return;}
  const {members,games,works}=membersOf(s),sw=w(),managing=managementOpen.has(id),versions=isVersions(s,works,games);
  const seconds=sumOf(games,'readingSeconds'),words=sumOf(games,'learnedWords'),last=lastOf(games),installed=games.filter(g=>g.available).length;
  const years=works.map(yearOf).filter(Boolean),span=years.length?Math.min(...years)===Math.max(...years)?String(years[0]):`${Math.min(...years)} – ${Math.max(...years)}`:'';
  const sub=[s.originalName,s.developer,span].filter(Boolean).map(v=>`<span>${esc(v)}</span>`).join('<i aria-hidden="true"></i>');
  /* the hero's fan: the 合集's own cover in front, then the other works */
  const fan=[...new Set([s.cover,...works.map(work=>leadOf(work).cover)].filter(Boolean))].slice(0,3),src=fan[0]||'';
  /* one press to go on: the install played last, else the first one there to play */
  const playable=games.filter(g=>g.available),next=[...playable].sort((a,b)=>(b.lastPlayedAt||0)-(a.lastPlayedAt||0))[0]?.lastPlayedAt?[...playable].sort((a,b)=>(b.lastPlayedAt||0)-(a.lastPlayedAt||0))[0]:playable[0];
  const hint=managing&&s.sortMode==='custom'&&works.length>1?sw.drag:s.sortMode==='story'&&members.some(m=>m.storyOrder==null)?sw.noStory:s.sortMode==='release'&&works.some(work=>!yearOf(work))?sw.noRelease:'';
  main.innerHTML=`<button class="text-button detail-back" data-series-back>← ${sw.back}</button><div class="dtv-bg" aria-hidden="true" style="--dtv-cover:${src?`url(&quot;${esc(src)}&quot;)`:'none'}"></div><div class="series-page" data-kind="${versions?'versions':'series'}"><section class="series-hero"><div class="series-fan" data-count="${fan.length||1}" aria-hidden="true">${fan.length?fan.map((cover,i)=>`<span class="series-fan-card" style="--i:${i}"><img src="${esc(cover)}" alt=""></span>`).join(''):`<span class="series-fan-card series-cover-blank" style="--i:0">${icon('library')}</span>`}</div><div class="series-title"><div class="series-eyebrow"><span>${esc(versions?sw.versionsKind:sw.collection)}</span><i aria-hidden="true"></i><span>${esc(versions?sw.versions(games.length):sw.count(works.length))}</span>${!versions&&games.length>works.length?`<i aria-hidden="true"></i><span>${esc(sw.versions(games.length))}</span>`:''}</div><h1>${esc(s.name)}</h1>${sub?`<p class="series-sub">${sub}</p>`:''}<dl class="series-stats"><div><dt>${sw.installedCount}</dt><dd>${installed}<small>/ ${games.length}</small></dd></div><div><dt>${sw.totalReading}</dt><dd>${env.duration(seconds)}</dd></div><div><dt>${sw.totalWords}</dt><dd>${env.number(words)}</dd></div><div><dt>${sw.lastPlayed}</dt><dd class="is-text">${env.relativeTime(last)}</dd></div></dl><div class="series-hero-actions">${next?`<button type="button" class="series-continue" data-launch="${esc(next.id)}"><span class="series-continue-mark" aria-hidden="true">✦</span><span>${esc((next.lastPlayedAt?sw.resume:sw.begin)(next.title))}</span></button>`:''}<button type="button" class="series-manage-toggle${managing?' is-on':''}" data-series-manage aria-expanded="${managing}" aria-controls="series-management">${icon(managing?'check':'edit')}<span>${managing?sw.manageDone:sw.manage}</span></button></div></div></section><details class="series-management" id="series-management" ${managing?'open':''}><summary>${sw.manage}</summary><div class="series-management-fields">${[['name',sw.name],['originalName',sw.original],['developer',sw.developer]].map(([key,label])=>`<label>${label}<input data-series-field="${key}" value="${esc(s[key])}" maxlength="200"></label>`).join('')}<label>${sw.aliases}<textarea data-series-field="aliases" rows="2">${esc(s.aliases.join('\n'))}</textarea></label></div><div class="series-cover-row"><button type="button" class="series-tool danger" data-series-dissolve>${sw.dissolve}</button><button type="button" class="series-tool" data-series-cover>${sw.cover}</button><button type="button" class="series-tool" data-series-add>${sw.add}</button></div></details><div class="series-members-head"><h2>${sw.works}</h2>${hint?`<p class="series-hint">${hint}</p>`:''}<div class="series-sort" role="radiogroup" aria-label="${esc(sw.sort)}" data-series-sort>${SORTS.map(k=>`<button type="button" role="radio" aria-checked="${k===s.sortMode}" data-sort-mode="${k}" title="${esc(sw[k==='name'?'nameSort':k])}">${esc(sw.sortShort[k])}</button>`).join('')}</div></div><ol class="series-members${managing?' is-managing':''}">${works.map(workCard).join('')}</ol>${!games.length?`<p class="settings-help">${sw.empty}</p>`:''}</div>`;
  {const panel=main.querySelector('.series-management'),toggle=main.querySelector('[data-series-manage]');panel.ontoggle=()=>{const on=panel.open;if(on===managementOpen.has(id))return;if(on)managementOpen.add(id);else managementOpen.delete(id);renderDetail(main,id);};toggle.onclick=()=>{panel.open=!panel.open;};}
  main.querySelector('[data-series-back]').onclick=env.back;
  main.querySelectorAll('[data-sort-mode]').forEach(b=>b.onclick=()=>{if(b.dataset.sortMode!==s.sortMode)commit('series_update',{id,values:{sortMode:b.dataset.sortMode}}).catch(()=>{});});
  main.querySelectorAll('[data-series-field]').forEach(input=>input.onchange=()=>commit('series_update',{id,values:{[input.dataset.seriesField]:input.dataset.seriesField==='aliases'?input.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean):input.value}}).catch(()=>{}));
  main.querySelector('[data-series-cover]').onclick=async()=>{try{const p=await env.invoke('pick_image');if(p)await commit('series_cover',{id,path:p});}catch{}};
  main.querySelector('[data-series-add]').onclick=()=>{const dialog=env.modal(`<h2>${sw.choose}</h2><div class="series-picker">${env.model().games.map(g=>`<label><input type="checkbox" data-series-member="${esc(g.id)}" ${members.some(m=>m.gameId===g.id)?'checked':''}>${esc(g.title)}</label>`).join('')}</div><button class="secondary" data-close>${sw.close}</button>`);
   dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.querySelectorAll('[data-series-member]').forEach(b=>b.onchange=()=>commit(b.checked?'series_assign':'series_remove',{id,gameIds:[b.dataset.seriesMember]}).catch(()=>b.checked=!b.checked));};
  main.querySelector('[data-series-dissolve]').onclick=()=>{const dialog=env.modal(`<h2>${sw.dissolveTitle}</h2><p>${sw.dissolveHint}</p><div class="dialog-actions"><button class="secondary" data-no>${sw.close}</button><button class="primary" data-yes>${sw.confirm}</button></div>`);
   dialog.querySelector('[data-no]').onclick=()=>dialog.close();dialog.querySelector('[data-yes]').onclick=async e=>{e.target.disabled=true;try{await commit('series_dissolve',{id});dialog.close();env.back();}catch{e.target.disabled=false;}};};
  /* order moves whole works: the versions of one work stay together */
  const groups=works.map(work=>work.games.map(g=>g.id));
  bindGames(main,id,groups);
  main.querySelectorAll('[data-remove-member]').forEach(b=>b.onclick=()=>commit('series_remove',{id,gameIds:[b.dataset.removeMember]}).catch(()=>{}));
  main.querySelectorAll('[data-member-field]').forEach(input=>input.onchange=()=>commit('series_member_update',{id,gameId:input.dataset.id,values:{[input.dataset.memberField]:input.type==='number'?input.value===''?null:Number(input.value):input.value}}).catch(()=>{}));
  main.querySelectorAll('[data-order-move]').forEach(b=>b.onclick=()=>{const from=groups.findIndex(g=>g.includes(b.dataset.id)),to=from+(b.dataset.orderMove==='up'?-1:1);
   if(from<0||to<0||to>=groups.length)return;const next=[...groups];[next[from],next[to]]=[next[to],next[from]];commit('series_order',{id,gameIds:next.flat()}).catch(()=>{});});
 }
 return {renderLibrary,renderDetail,toggleSelection,chooseCollection};
}
