// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-07 settings shown on another page than the scope they are stored in. 后台准备加密剧本 (translation.scriptColdRun) has
   nothing to do with translating: it starts a KiriKiri Hxv4 game once in the background so its script can be read. It is shown
   under 游戏中 → 内嵌与 Hook and still saved to the translation scope, so the stored key and its default stay the same.
   The switch belongs to no form (form=), so the page's own autosave never sends it with the wrong scope; the settings search
   finds it by data-search-key. */
import {retired} from './settings-layout.js';
const T=(zh,en,ja)=>({zh,en,ja});
const FILTERS=T('内容过滤','Content filters','表示の制限'),FILTER_NOTE=T('录屏、直播或给别人看时打开。只改 MeguLit 自己的页面，游戏本身不受影响。','Turn on when recording, streaming or showing others. Only MeguLit\'s own pages change; the games stay as they are.','録画・配信・人に見せるときにオン。MeguLit 自身の画面だけが変わり、ゲームはそのままです。');
/* into: a switch of the target page whose tile row the moved switch joins (読取与显示 → 读取台词); without one it gets its own group */
export const MOVED={scriptColdRun:{from:'translation',to:'embedding',into:'autoGameStyle',title:T('加密剧本','Encrypted scripts','暗号化シナリオ'),
 short:T('KiriKiri Hxv4 游戏也能零延迟翻译','Zero-latency translation for KiriKiri Hxv4 games too','KiriKiri Hxv4 のゲームもゼロ遅延翻訳')},
 /* 2026-12-08 (owner: 「过滤也不该放在复习这边的，该放进常规」): neither filter has anything to do with review. 全年龄例句 is read by the
    grammar lessons (services/grammar.cjs, grammar-forms.cjs), 卡背过滤 R18 by the card back, the library covers and The Seed
    (services/card-wall.cjs, nsfw.cjs, seed-catalog.cjs). Both are shown on 界面与常规 and still saved to the study scope. */
 safe_examples:{from:'study',to:'general',title:FILTERS,note:FILTER_NOTE,fallback:false,
  short:T('学习页语法课里的例句和场景，不出现露骨的成人台词','Examples and scenes in the grammar lessons on the Study page never use explicit adult lines','学習ページの文法レッスンの例文と場面に、露骨な成人向けセリフを出しません')},
 safe_cg:{from:'study',to:'general',title:FILTERS,note:FILTER_NOTE,fallback:false,
  short:T('游戏详情页卡背只放判定安全的 CG；游戏库和 The Seed 的成人向封面一律遮住','Game page card backs show only CGs rated safe; adult covers in the Library and The Seed stay hidden','詳細ページのカード裏は安全と判定した CG だけ。ライブラリと The Seed の成人向け表紙は常に隠します')}};
export const movedFrom=(scope,key)=>MOVED[key]?.from===scope;
/* the settings search sends a pick to the page the setting is shown on */
/* settings nothing reads any more (web/settings-layout.js RETIRED) are left out */
export const withMovedFields=data=>({...data,fields:data.fields.filter(field=>!retired(field.scope,field.key)).map(field=>movedFrom(field.scope,field.key)?{...field,scope:MOVED[field.key].to}:field)});
/* form: a schema page, the switch joins it as a tile. host: 界面与常规 (web/app.js basicSettings), which has no schema form; the
   switches there are rows like its own, under one panel per title */
export function mountMovedSettings({form,host,section,data,locale,esc,api,help,saved,failed}){
 const l=['zh','en','ja'].includes(locale)?locale:'zh',page=host||form?.querySelector('[data-page-panel]');if(!page)return [];
 const out=[],panels=new Map();
 for(const [key,move] of Object.entries(MOVED)){
  if(move.to!==section)continue;const field=data.fields.find(f=>f.scope===move.from&&f.key===key);if(!field)continue;
  const tip=help?.(move.from,key,l)||'',checked=(data.values?.[move.from]?.[key]??move.fallback??true)!==false;
  const control=`<input class="switch" type="checkbox" form="megulit-moved-${esc(move.from)}" name="${esc(key)}" ${checked?'checked':''}>`;
  let row,box;
  if(host){
   let panel=panels.get(move.title.zh);
   if(!panel){panel=document.createElement('section');panel.className='panel sc-moved';panel.dataset.block='moved-'+move.from;panel.innerHTML=`<h2 class="panel-title">${esc(move.title[l])}</h2>${move.note?`<p class="settings-help sc-moved-note">${esc(move.note[l])}</p>`:''}`;
    panels.set(move.title.zh,panel);page.append(panel);}
   panel.insertAdjacentHTML('beforeend',`<label class="settings-row" data-search-key="${esc(key)}" title="${esc(tip)}"><div><div class="settings-label">${esc(field.label[l])}</div><div class="settings-help">${esc(move.short[l])}</div></div>${control}</label>`);
   row=panel.lastElementChild;box=row;
  }else{
   const group=document.createElement('div');group.className='sc-group sc-moved';
   group.innerHTML=`<h3 class="panel-title sc-title">${esc(move.title[l])}</h3><div class="sc-tiles" style="--sc-cols:2"><label class="settings-row sc-tile" data-search-key="${esc(key)}" title="${esc(tip)}"><span class="setting-description"><span class="settings-label">${esc(field.label[l])}</span><small class="sc-sub">${esc(move.short[l])}</small></span>${control}</label></div>`;
   row=group.querySelector('.sc-tile');const tiles=move.into&&form.elements.namedItem(move.into)?.closest('.sc-tiles');
   box=tiles?row:group;if(tiles){tiles.append(row);tiles.style.setProperty('--sc-cols',String(tiles.querySelectorAll(':scope>.settings-row').length));}else page.append(group);
  }
  const input=row.querySelector('input');
  for(const type of ['input','change'])box.addEventListener(type,event=>event.stopPropagation());
  input.addEventListener('change',async()=>{input.disabled=true;try{await api('settings_save',{scope:move.from,values:{[key]:input.checked}});await saved?.(move.from);}
   catch{input.checked=!input.checked;failed?.();}finally{input.disabled=false;}});
  out.push(box);
 }
 return out;
}
