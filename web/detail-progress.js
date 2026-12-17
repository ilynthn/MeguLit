// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-17 进度 tab of the detail page: one row per progress source (services/game-progress.cjs; Steam achievements now, CG and endings later),
   then the items of the chosen row. Unlocked first, newest first; locked ones greyed; a hidden one that is still locked keeps its name and
   description to itself until the reader asks to see them. Icons come in after the list (game_progress_icons) and are cached by the service. */
const L={
 zh:{tab:'进度',sources:{'steam-achievements':'Steam 成就'},kinds:{achievements:'成就',cg:'CG',endings:'结局'},hidden:n=>`还有 ${n} 个隐藏成就`,show:'显示',hideAgain:'收起',hiddenName:'隐藏成就',
  none:'这部作品还没有可显示的进度',failed:'暂时读不到进度',unlockedOn:d=>`${d} 解锁`,all:'全部解锁'},
 en:{tab:'Progress',sources:{'steam-achievements':'Steam achievements'},kinds:{achievements:'Achievements',cg:'CG',endings:'Endings'},hidden:n=>`${n} hidden achievement${n===1?'':'s'} left`,show:'Show',hideAgain:'Hide',hiddenName:'Hidden achievement',
  none:'No progress to show for this game yet',failed:'Could not read the progress',unlockedOn:d=>`Unlocked ${d}`,all:'All unlocked'},
 ja:{tab:'進捗',sources:{'steam-achievements':'Steam 実績'},kinds:{achievements:'実績',cg:'CG',endings:'エンディング'},hidden:n=>`非公開の実績があと ${n} 個`,show:'表示',hideAgain:'閉じる',hiddenName:'非公開の実績',
  none:'この作品で表示できる進捗はまだありません',failed:'進捗を読み込めませんでした',unlockedOn:d=>`${d} に解除`,all:'すべて解除'}};
export const progressWords=locale=>L[locale]||L.zh;
export const trackName=(track,locale)=>{const t=progressWords(locale);return t.sources[track.source]||t.kinds[track.kind]||track.kind;};
/* the library card's and the side panel's short form: "7 / 31" */
export const progressShort=progress=>progress&&progress.total>0?`${progress.done} / ${progress.total}`:'';
const percent=(done,total)=>total>0?Math.round(done/total*100):0;
const day=(seconds,locale)=>new Date(seconds*1000).toLocaleDateString(document.documentElement.lang||({zh:'zh-CN',ja:'ja-JP',en:'en-US'})[locale]||undefined,{year:'numeric',month:'long',day:'numeric'});

function itemsHTML(track,{esc,locale,reveal}){
 const t=progressWords(locale),done=track.items.filter(item=>item.done).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
 const open=track.items.filter(item=>!item.done&&!item.hidden),secret=track.items.filter(item=>!item.done&&item.hidden);
 const row=item=>`<li class="gp-item${item.done?' is-done':' is-locked'}"><span class="gp-icon" data-icon="${esc(item.icon||'')}" aria-hidden="true"></span><span class="gp-text"><b>${esc(item.name)}</b>${item.desc?`<span>${esc(item.desc)}</span>`:''}</span>${item.done&&item.doneAt?`<time datetime="${new Date(item.doneAt*1000).toISOString()}" title="${esc(t.unlockedOn(day(item.doneAt,locale)))}">${esc(day(item.doneAt,locale))}</time>`:''}</li>`;
 const secretRow=secret.length?(reveal?secret.map(row).join('')+`<li class="gp-secret"><span class="gp-icon is-secret" aria-hidden="true"></span><span>${esc(t.hidden(secret.length))}</span><button type="button" class="text-button" data-gp-reveal="0">${esc(t.hideAgain)}</button></li>`
  :`<li class="gp-secret"><span class="gp-icon is-secret" aria-hidden="true"></span><span>${esc(t.hidden(secret.length))}</span><button type="button" class="text-button" data-gp-reveal="1">${esc(t.show)}</button></li>`):'';
 return `<ol class="gp-list">${done.map(row).join('')}${open.map(row).join('')}${secretRow}</ol>`;
}
function tracksHTML(tracks,current,{esc,locale}){
 const t=progressWords(locale),pick=tracks.length>1;
 return `<div class="gp-tracks"${pick?' role="tablist"':''}>${tracks.map((track,i)=>{const p=percent(track.done,track.total),tag=pick?'button':'div';
  return `<${tag} class="gp-track${i===current?' is-current':''}"${pick?` type="button" role="tab" aria-selected="${i===current}" data-gp-track="${i}"`:''}><span class="gp-track-name">${esc(trackName(track,locale))}</span>`
   +`<span class="gp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${track.total}" aria-valuenow="${track.done}" aria-label="${esc(trackName(track,locale))}"><i style="width:${p}%"></i></span>`
   +`<span class="gp-count"><b>${track.done}</b> / ${track.total}</span><span class="gp-note">${track.done===track.total?esc(t.all):track.lastAt?esc(t.unlockedOn(day(track.lastAt,locale))):''}</span></${tag}>`;}).join('')}</div>`;
}
export function mountProgress(target,{api,id,locale,esc,isCurrent=()=>true}){
 const t=progressWords(locale);let alive=true,tracks=[],current=0,reveal=false;const icons=new Map();
 const paint=()=>{const box=target.querySelector('.gp-body');if(!box)return;box.innerHTML=itemsHTML(tracks[current],{esc,locale,reveal});fill();};
 const fill=()=>target.querySelectorAll('.gp-icon[data-icon]').forEach(node=>{const src=icons.get(node.dataset.icon);if(src&&!node.firstChild){const img=new Image();img.alt='';img.decoding='async';img.src=src;node.append(img);}});
 const loadIcons=async track=>{const keys=[...new Set(track.items.map(item=>item.icon).filter(key=>key&&!icons.has(key)))];if(!keys.length)return;
  const r=await api('game_progress_icons',{id,source:track.source,keys}).catch(()=>null);if(!alive||!r?.icons)return;for(const [key,src] of Object.entries(r.icons))icons.set(key,src);fill();};
 target.innerHTML=`<div class="gp" aria-busy="true"></div>`;
 api('game_progress',{id,locale}).then(r=>{if(!alive||!isCurrent())return;tracks=Array.isArray(r?.tracks)?r.tracks:[];const root=target.querySelector('.gp');root.removeAttribute('aria-busy');
  if(!tracks.length){root.innerHTML=`<p class="gp-empty">${esc(t.none)}</p>`;return;}
  root.innerHTML=tracksHTML(tracks,current,{esc,locale})+`<div class="gp-body"></div>`;paint();loadIcons(tracks[current]);
  root.addEventListener('click',event=>{const pick=event.target.closest('[data-gp-track]'),more=event.target.closest('[data-gp-reveal]');
   if(pick){current=Number(pick.dataset.gpTrack)||0;reveal=false;root.querySelector('.gp-tracks').outerHTML=tracksHTML(tracks,current,{esc,locale});paint();loadIcons(tracks[current]);}
   else if(more){reveal=more.dataset.gpReveal==='1';paint();}});
 }).catch(()=>{if(alive)target.querySelector('.gp').outerHTML=`<p class="gp-empty">${esc(t.failed)}</p>`;});
 return ()=>{alive=false;};
}
