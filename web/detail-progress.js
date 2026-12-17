// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-17 进度 tab of the detail page, for any game that has progress from any source (services/game-progress.cjs: Steam achievements,
   endings, routes, CG). One row per source with its own title; the chosen row's items below it. Done items first, newest first; the rest
   greyed; a hidden item that is not done keeps its name and description to itself until the reader asks. Items may have no picture, and
   a source may not know its total (then only the done count shows). Pictures come in after the list (game_progress_icons). */
const L={
 zh:{tab:'进度',hidden:{achievements:n=>`还有 ${n} 个隐藏成就`,endings:n=>`还有 ${n} 个结局没达成`,routes:n=>`还有 ${n} 条隐藏路线`,cg:n=>`还有 ${n} 张没解锁`,other:n=>`还有 ${n} 个隐藏项目`},
  show:'显示',hideAgain:'收起',locked:'未解锁',variants:n=>`差分 ${n} 张`,none:'这部作品还没有可显示的进度',failed:'暂时读不到进度',
  allDone:{achievements:'全部解锁',other:'全部完成'},lastOn:{achievements:d=>`${d} 解锁`,other:d=>`${d} 达成`}},
 en:{tab:'Progress',hidden:{achievements:n=>`${n} hidden achievement${n===1?'':'s'} left`,endings:n=>`${n} ending${n===1?'':'s'} not reached yet`,routes:n=>`${n} hidden route${n===1?'':'s'} left`,cg:n=>`${n} CG not unlocked yet`,other:n=>`${n} hidden item${n===1?'':'s'} left`},
  show:'Show',hideAgain:'Hide',locked:'Locked',variants:n=>`${n} variant${n===1?'':'s'}`,none:'No progress to show for this game yet',failed:'Could not read the progress',
  allDone:{achievements:'All unlocked',other:'All done'},lastOn:{achievements:d=>`Unlocked ${d}`,other:d=>`Reached ${d}`}},
 ja:{tab:'進捗',hidden:{achievements:n=>`非公開の実績があと ${n} 個`,endings:n=>`未到達のエンディングがあと ${n} 個`,routes:n=>`非公開のルートがあと ${n} 本`,cg:n=>`未解放の CG があと ${n} 枚`,other:n=>`非公開の項目があと ${n} 個`},
  show:'表示',hideAgain:'閉じる',locked:'未解放',variants:n=>`差分 ${n} 枚`,none:'この作品で表示できる進捗はまだありません',failed:'進捗を読み込めませんでした',
  allDone:{achievements:'すべて解除',other:'すべて達成'},lastOn:{achievements:d=>`${d} に解除`,other:d=>`${d} に達成`}}};
export const progressWords=locale=>L[locale]||L.zh;
const byKind=(table,kind)=>table[kind]||table.other;
/* "7 / 31", or "7" when the total is not known */
export const progressShort=progress=>progress?(progress.total>0?`${progress.done} / ${progress.total}`:String(progress.done)):'';
/* a library summary's title ({zh,en,ja}) or a track's (already a string) */
export const progressTitle=(progress,locale)=>typeof progress?.title==='string'?progress.title:String(progress?.title?.[locale]||progress?.title?.en||'');
/* the library card's line: the best-ranked summary (game.progress is in rank order) with a known total and something done */
export const progressLine=progress=>(Array.isArray(progress)?progress:[]).find(one=>one.total>0&&one.done>0)||null;
const percent=(done,total)=>total>0?Math.round(done/total*100):0;
const day=(seconds,locale)=>new Date(seconds*1000).toLocaleDateString(globalThis.document?.documentElement.lang||({zh:'zh-CN',ja:'ja-JP',en:'en-US'})[locale]||undefined,{year:'numeric',month:'long',day:'numeric'});

/* the CG track with pictures: a grid in the gallery's order, an unlocked CG as its thumbnail (its number until the picture comes, or when it
   has none), a locked one as a card back that tells nothing. data-story-nsfw: the pictures follow the NSFW switch as on the 回想 page.
   Variants of one scene (items sharing a group) take one cell: its first unlocked picture, "×5" (or "2/5" while some are locked) in the
   corner; a click opens the variants right after it, as the 回想 page does. A scene with nothing unlocked is one card back. */
const LOCK='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3"/></svg>';
function cgGridHTML(track,{esc,t}){
 const art=item=>`<span class="gp-cg-art"${item.icon?` data-icon="${esc(item.icon)}"`:''}><span class="gp-cg-name">${esc(item.name)}</span></span>`;
 const tile=(item,more='')=>item.done?`<li class="gp-cg-tile is-done"${more} title="${esc(item.name)}">${art(item)}</li>`
  :`<li class="gp-cg-tile is-locked"${more} aria-label="${esc(t.locked)}"><span class="gp-cg-back">${LOCK}</span></li>`;
 const runs=[];for(const item of track.items){const last=runs[runs.length-1];if(item.group&&last&&last[0].group===item.group)last.push(item);else runs.push([item]);}
 const span=run=>{const a=/^CG (\d+)$/.exec(run[0].name),b=/^CG (\d+)$/.exec(run[run.length-1].name);return a&&b?`CG ${a[1]}–${b[1]}`:run[0].name;};
 const scene=run=>{const done=run.filter(item=>item.done);if(!done.length)return tile(run[0]);const g=esc(run[0].group),name=span(run);
  return `<li class="gp-cg-tile is-done is-scene" title="${esc(name)}"><button type="button" class="gp-cg-open" data-gp-scene="${g}" aria-expanded="false" aria-label="${esc(name+' · '+t.variants(run.length))}">${art({...done[0],name})}<span class="gp-cg-count">${done.length===run.length?'×'+run.length:done.length+'/'+run.length}</span></button></li>`
   +run.filter(item=>item!==done[0]).map(item=>tile(item,` data-gp-of="${g}" hidden`)).join('');};
 return `<ol class="gp-cg" data-story-nsfw>${runs.map(run=>run.length>1?scene(run):tile(run[0])).join('')}</ol>`;
}
export function progressItemsHTML(track,{esc,locale,reveal=false}){
 const t=progressWords(locale),pictures=track.items.some(item=>item.icon);
 if(track.kind==='cg'&&pictures)return cgGridHTML(track,{esc,t});
 const done=track.items.filter(item=>item.done).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
 const open=track.items.filter(item=>!item.done&&!item.hidden),secret=track.items.filter(item=>!item.done&&item.hidden);
 const picture=item=>pictures?`<span class="gp-icon" data-icon="${esc(item.icon||'')}" aria-hidden="true"></span>`:'';
 const row=item=>`<li class="gp-item${item.done?' is-done':' is-locked'}${pictures?'':' no-icon'}">${picture(item)}<span class="gp-text"><b>${esc(item.name)}</b>${item.desc?`<span>${esc(item.desc)}</span>`:''}</span>${item.done&&item.doneAt?`<time datetime="${new Date(item.doneAt*1000).toISOString()}">${esc(day(item.doneAt,locale))}</time>`:''}</li>`;
 const left=byKind(t.hidden,track.kind)(secret.length),mark=pictures?'<span class="gp-icon is-secret" aria-hidden="true"></span>':'';
 const secretRow=!secret.length?'':reveal?secret.map(row).join('')+`<li class="gp-secret">${mark}<span>${esc(left)}</span><button type="button" class="text-button" data-gp-reveal="0">${esc(t.hideAgain)}</button></li>`
  :`<li class="gp-secret">${mark}<span>${esc(left)}</span><button type="button" class="text-button" data-gp-reveal="1">${esc(t.show)}</button></li>`;
 return `<ol class="gp-list">${done.map(row).join('')}${open.map(row).join('')}${secretRow}</ol>`;
}
export function progressTracksHTML(tracks,current,{esc,locale}){
 const t=progressWords(locale),pick=tracks.length>1;
 return `<div class="gp-tracks"${pick?' role="tablist"':''}>${tracks.map((track,i)=>{const tag=pick?'button':'div',known=track.total>0;
  const note=known&&track.done===track.total?byKind(t.allDone,track.kind):track.lastAt?byKind(t.lastOn,track.kind)(day(track.lastAt,locale)):'';
  return `<${tag} class="gp-track${i===current?' is-current':''}"${pick?` type="button" role="tab" aria-selected="${i===current}" data-gp-track="${i}"`:''}><span class="gp-track-name">${esc(track.title)}</span>`
   +(known?`<span class="gp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${track.total}" aria-valuenow="${track.done}" aria-label="${esc(track.title)}"><i style="width:${percent(track.done,track.total)}%"></i></span>`:'<span class="gp-bar-none" aria-hidden="true"></span>')
   +`<span class="gp-count"><b>${track.done}</b>${known?` / ${track.total}`:''}</span><span class="gp-note">${esc(note)}</span></${tag}>`;}).join('')}</div>`;
}
export function mountProgress(target,{api,id,locale,esc,isCurrent=()=>true}){
 const t=progressWords(locale);let alive=true,tracks=[],current=0,reveal=false;const icons=new Map(),asked=new Map();
 const paint=()=>{const box=target.querySelector('.gp-body');if(!box)return;box.innerHTML=progressItemsHTML(tracks[current],{esc,locale,reveal});fill();};
 /* a picture whose answer changed (its #r18 tag, once the game's age rating is in) is put in anew: web/nsfw.js veils a picture as it comes in */
 const fill=()=>target.querySelectorAll('.gp-icon[data-icon],.gp-cg-art[data-icon]').forEach(node=>{const src=icons.get(node.dataset.icon),old=node.querySelector('img');if(!src||old?.dataset.src===src)return;
  if(old){if(old.nextElementSibling?.classList.contains('nsfw-veil'))old.nextElementSibling.remove();old.remove();}
  const img=new Image();img.alt='';img.decoding='async';img.dataset.src=src;img.src=src;node.append(img);node.classList.add('has-picture');});
 const loadIcons=async(track,all=false)=>{const keys=[...new Set(track.items.map(item=>item.icon).filter(key=>key&&(all||!icons.has(key))))];if(!keys.length)return;
  const r=await api('game_progress_icons',{id,source:track.source,keys}).catch(()=>null);if(!alive||!r?.icons)return;for(const [key,src] of Object.entries(r.icons))icons.set(key,src);fill();
  /* thumbnails still being made in the background (the 回想 page's thumbnailer), or the game's age rating not in yet (checking: the
     pictures shown are veiled until it is, Codex #2521): ask again a while, for every picture while the rating is checked */
  if((r.pending>0||r.checking)&&(asked.get(track.source)||0)<40){asked.set(track.source,(asked.get(track.source)||0)+1);setTimeout(()=>{if(alive&&tracks[current]===track)loadIcons(track,!!r.checking);},2500);}};
 target.innerHTML=`<div class="gp" aria-busy="true"></div>`;
 api('game_progress',{id,locale}).then(r=>{if(!alive||!isCurrent())return;tracks=Array.isArray(r?.tracks)?r.tracks:[];const root=target.querySelector('.gp');root.removeAttribute('aria-busy');
  if(!tracks.length){root.innerHTML=`<p class="gp-empty">${esc(t.none)}</p>`;return;}
  root.innerHTML=progressTracksHTML(tracks,current,{esc,locale})+`<div class="gp-body"></div>`;paint();loadIcons(tracks[current]);
  root.addEventListener('click',event=>{const pick=event.target.closest('[data-gp-track]'),more=event.target.closest('[data-gp-reveal]'),scene=event.target.closest('[data-gp-scene]');
   if(scene){const open=scene.getAttribute('aria-expanded')!=='true';scene.setAttribute('aria-expanded',String(open));scene.closest('li').classList.toggle('is-open',open);
    root.querySelectorAll(`[data-gp-of="${CSS.escape(scene.dataset.gpScene)}"]`).forEach(node=>{node.hidden=!open;});return;}
   if(pick){current=Number(pick.dataset.gpTrack)||0;reveal=false;root.querySelector('.gp-tracks').outerHTML=progressTracksHTML(tracks,current,{esc,locale});paint();loadIcons(tracks[current]);}
   else if(more){reveal=more.dataset.gpReveal==='1';paint();}});
 }).catch(()=>{if(alive)target.querySelector('.gp').outerHTML=`<p class="gp-empty">${esc(t.failed)}</p>`;});
 return ()=>{alive=false;};
}
