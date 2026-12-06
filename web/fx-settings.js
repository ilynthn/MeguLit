// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-11-12 (user: a separate effects panel in Settings — everything on/off, each effect on/off, each effect's
   strength). Adds 特效 to the 外观与主页 group of the settings nav and draws its own page in the settings column: a
   master switch, then one row per effect with its own switch and a strength slider (20–150%). Settings are kept on
   this PC (fx-prefs.js) and take effect immediately. */
import {FX,readFx,writeFx} from './fx-prefs.js';
const L=()=>{const l=String(document.documentElement.lang||'zh');return l.startsWith('ja')?'ja':l.startsWith('en')?'en':'zh';};
const W={zh:{nav:'特效',title:'特效',lead:'只影响画面，不影响学习数据',all:'全部开启',allHint:'每个特效都播放',off:'全部关闭',offHint:'什么特效都不播放',each:'逐个开关',strength:'强度',strengthHint:'开着的特效可以单独调强弱',reset:'恢复默认'},
 ja:{nav:'エフェクト',title:'エフェクト',lead:'画面だけの設定で、学習データには影響しません',all:'すべてオン',allHint:'すべての演出を再生します',off:'すべてオフ',offHint:'演出を再生しません',each:'ひとつずつ',strength:'強さ',strengthHint:'オンの演出ごとに強さを調整できます',reset:'既定に戻す'},
 en:{nav:'Effects',title:'Effects',lead:'Only the look changes; your study data does not',all:'All on',allHint:'Every effect plays',off:'All off',offHint:'No effects play',each:'One by one',strength:'Strength',strengthHint:'Set the strength of each effect that is on',reset:'Reset to default'}};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* 2026-12-06 (owner: 「特效的设置也要优化」, nine long slider rows): two preset cards (全部开启 / 全部关闭), the effects as a grid of
   switches, and the strengths folded below, one slider per effect that is on. Same stored values (fx-prefs.js). */
let strengthOpen=false;
function render(content){
 const l=L(),w=W[l],v=readFx(),item=id=>v.items[id]||{},isOn=id=>item(id).on!==false,k=id=>Math.round((Number(item(id).k)||1)*100);
 const onCount=FX.filter(f=>isOn(f.id)).length,preset=!v.all?'off':onCount===FX.length?'all':'';
 const card=(id,name,hint,glyph)=>`<button type="button" class="veil-preset${preset===id?' active':''}" data-fx-preset="${id}" role="radio" aria-checked="${preset===id}"><span class="veil-sample fx-sample" data-kind="${id}"><b>${glyph}</b></span><span class="veil-preset-name">${name}</span><small>${hint}</small></button>`;
 content.innerHTML=`<h2 class="settings-section-title">${w.title}</h2>
  <section class="fx-panel">
   <p class="settings-help fx-lead">${w.lead}</p>
   <div class="veil-presets fx-presets" role="radiogroup" aria-label="${w.title}">${card('all',w.all,w.allHint,'✦✦✦')}${card('off',w.off,w.offHint,'—')}</div>
   <h3 class="panel-title sc-title">${w.each}<span class="fx-count">${v.all?onCount:0} / ${FX.length}</span></h3>
   <div class="sc-tiles fx-grid" style="--sc-cols:2">${FX.map(f=>`<label class="settings-row sc-tile fx-row${v.all?'':' is-off'}" data-fx="${f.id}" title="${esc(f.desc[l])}"><span class="setting-description"><span class="settings-label">${esc(f.name[l])}</span><small class="settings-help">${esc(f.desc[l])}</small></span><input class="switch" type="checkbox" ${isOn(f.id)?'checked':''} ${v.all?'':'disabled'} aria-label="${esc(f.name[l])}"></label>`).join('')}</div>
   <details class="settings-more sc-more fx-strength" ${strengthOpen?'open':''} ${v.all&&onCount?'':'hidden'}><summary><span class="settings-label">${w.strength}</span><small class="settings-help">${w.strengthHint}</small></summary>
    <div class="veil-custom fx-strengths">${FX.filter(f=>isOn(f.id)).map(f=>`<label class="veil-field" data-fx-k="${f.id}"><span>${esc(f.name[l])}</span><span class="setting-slider"><input type="range" min="20" max="150" step="5" value="${k(f.id)}" aria-label="${esc(f.name[l])} · ${w.strength}"><output>${k(f.id)}%</output></span></label>`).join('')}</div>
   </details>
   <div class="fx-foot"><button type="button" class="secondary" data-fx-reset>${w.reset}</button></div>
  </section>`;
 const write=next=>{writeFx(next);render(content);};
 const items=()=>Object.fromEntries(FX.map(f=>[f.id,{on:isOn(f.id),k:k(f.id)/100}]));
 content.querySelector('[data-fx-preset="all"]').onclick=()=>write({all:true,items:Object.fromEntries(FX.map(f=>[f.id,{on:true,k:k(f.id)/100}]))});
 content.querySelector('[data-fx-preset="off"]').onclick=()=>write({all:false,items:items()});
 content.querySelector('.fx-strength').ontoggle=e=>{strengthOpen=e.currentTarget.open;};
 for(const row of content.querySelectorAll('[data-fx]'))row.querySelector('.switch').onchange=e=>{const next=items();next[row.dataset.fx].on=e.currentTarget.checked;write({all:v.all,items:next});};
 for(const field of content.querySelectorAll('[data-fx-k]')){const rg=field.querySelector('input'),out=field.querySelector('output'),fill=()=>rg.style.setProperty('--fill',((rg.value-20)/130*100)+'%');
  fill();rg.oninput=()=>{out.textContent=rg.value+'%';fill();};rg.onchange=()=>{const next=items();next[field.dataset.fxK].k=Number(rg.value)/100;writeFx({all:v.all,items:next});v.items=next;};}
 content.querySelector('[data-fx-reset]').onclick=()=>write({all:true,items:{}});
}
function inject(){
 const nav=document.querySelector('.settings-nav');if(!nav||nav.querySelector('[data-fx-panel]'))return;
 const anchor=nav.querySelector('[data-section="background"]')||nav.querySelector('.settings-category-items [data-section]');if(!anchor)return;
 const b=document.createElement('button');b.type='button';b.dataset.fxPanel='';b.textContent=W[L()].nav;anchor.after(b);
 b.onclick=e=>{e.stopPropagation();const content=document.querySelector('.settings-layout>.settings-content');if(!content)return;
  nav.querySelectorAll('[data-section].active').forEach(x=>{x.classList.remove('active');x.removeAttribute('aria-current');});b.classList.add('active');b.setAttribute('aria-current','page');render(content);content.scrollTop=0;};
}
let raf=0;new MutationObserver(()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;inject();});}).observe(document.body,{childList:true,subtree:true});
