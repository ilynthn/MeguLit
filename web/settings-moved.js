// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-07 settings shown on another page than the scope they are stored in. 后台准备加密剧本 (translation.scriptColdRun) has
   nothing to do with translating: it starts a KiriKiri Hxv4 game once in the background so its script can be read. It is shown
   under 游戏中 → 内嵌与 Hook and still saved to the translation scope, so the stored key and its default stay the same.
   The switch belongs to no form (form=), so the page's own autosave never sends it with the wrong scope; the settings search
   finds it by data-search-key. */
const T=(zh,en,ja)=>({zh,en,ja});
/* into: a switch of the target page whose tile row the moved switch joins (読取与显示 → 读取台词); without one it gets its own group */
export const MOVED={scriptColdRun:{from:'translation',to:'embedding',into:'autoGameStyle',title:T('加密剧本','Encrypted scripts','暗号化シナリオ'),
 short:T('KiriKiri Hxv4 游戏也能零延迟翻译','Zero-latency translation for KiriKiri Hxv4 games too','KiriKiri Hxv4 のゲームもゼロ遅延翻訳')}};
export const movedFrom=(scope,key)=>MOVED[key]?.from===scope;
/* the settings search sends a pick to the page the setting is shown on */
export const withMovedFields=data=>({...data,fields:data.fields.map(field=>movedFrom(field.scope,field.key)?{...field,scope:MOVED[field.key].to}:field)});
export function mountMovedSettings({form,section,data,locale,esc,api,help,saved,failed}){
 const l=['zh','en','ja'].includes(locale)?locale:'zh',page=form.querySelector('[data-page-panel]');if(!page)return [];
 const out=[];
 for(const [key,move] of Object.entries(MOVED)){
  if(move.to!==section)continue;const field=data.fields.find(f=>f.scope===move.from&&f.key===key);if(!field)continue;
  const tip=help?.(move.from,key,l)||'';
  const group=document.createElement('div');group.className='sc-group sc-moved';
  group.innerHTML=`<h3 class="panel-title sc-title">${esc(move.title[l])}</h3><div class="sc-tiles" style="--sc-cols:2"><label class="settings-row sc-tile" data-search-key="${esc(key)}" title="${esc(tip)}"><span class="setting-description"><span class="settings-label">${esc(field.label[l])}</span><small class="sc-sub">${esc(move.short[l])}</small></span><input class="switch" type="checkbox" form="megulit-moved-${esc(move.from)}" name="${esc(key)}" ${data.values?.[move.from]?.[key]!==false?'checked':''}></label></div>`;
  const row=group.querySelector('.sc-tile'),host=move.into&&form.elements.namedItem(move.into)?.closest('.sc-tiles');
  const box=host?row:group;if(host){host.append(row);host.style.setProperty('--sc-cols',String(host.querySelectorAll(':scope>.settings-row').length));}else page.append(group);
  const input=row.querySelector('input');
  for(const type of ['input','change'])box.addEventListener(type,event=>event.stopPropagation());
  input.addEventListener('change',async()=>{input.disabled=true;try{await api('settings_save',{scope:move.from,values:{[key]:input.checked}});await saved?.(move.from);}
   catch{input.checked=!input.checked;failed?.();}finally{input.disabled=false;}});
  out.push(box);
 }
 return out;
}
