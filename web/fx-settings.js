// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-11-12 (user: a separate effects panel in Settings — everything on/off, each effect on/off, each effect's
   strength). Adds 特效 to the 外观与主页 group of the settings nav and draws its own page in the settings column: a
   master switch, then one row per effect with its own switch and a strength slider (20–150%). Settings are kept on
   this PC (fx-prefs.js) and take effect immediately. */
import {FX,readFx,writeFx} from './fx-prefs.js';
const L=()=>{const l=String(document.documentElement.lang||'zh');return l.startsWith('ja')?'ja':l.startsWith('en')?'en':'zh';};
const W={zh:{nav:'特效',title:'特效',lead:'管词典、练习、转职、游戏库和关于页里的动画，只影响画面，不影响学习数据。鼠标移到左边小窗上看演示，点一下再播一次',all:'全部开启',allHint:'每个特效都播放',off:'全部关闭',offHint:'什么特效都不播放',each:'逐个开关',strength:'强度',reset:'恢复默认',play:'播放演示',offDemo:'特效已全部关闭'},
 ja:{nav:'エフェクト',title:'エフェクト',lead:'辞書・練習・転職・ライブラリ・アプリ情報の演出。画面だけの設定で、学習データには影響しません。左の小窓にマウスを乗せると見本が流れ、クリックでもう一度再生します',all:'すべてオン',allHint:'すべての演出を再生します',off:'すべてオフ',offHint:'演出を再生しません',each:'ひとつずつ',strength:'強さ',reset:'既定に戻す',play:'見本を再生',offDemo:'演出はすべてオフです'},
 en:{nav:'Effects',title:'Effects',lead:'Animations in the dictionary, practice, class change, library and About pages. Only the look changes, not your study data. Hover a thumbnail to see the effect; click to play it again',all:'All on',allHint:'Every effect plays',off:'All off',offHint:'No effects play',each:'One by one',strength:'Strength',reset:'Reset to default',play:'Play the preview',offDemo:'All effects are off'}};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* 2026-12-06 (owner: 「特效的设置也要优化」, nine long slider rows): two preset cards (全部开启 / 全部关闭) and the effects as a grid.
   2026-12-07 (owner: 「逗我呢这一个这么大位置 而且我需要预览啊 这特效谁知道是啥」): the folded 强度 grid stretched every slider into a
   300 px cell, and a name alone does not say what an effect looks like. Each card now carries a small looping demo of its
   effect (a still frame until the pointer is on it or it is clicked; nothing plays with 全部关闭 or reduced motion) and its
   own one-line strength slider, shown while the effect is on. Same stored values (fx-prefs.js). */
/* the demo pieces; the motion is CSS (settings-fx.css), keyed by data-kind */
const DEMO={dictImpact:'<i class="bar"></i><i class="pill"></i><i class="spark s1"></i><i class="spark s2"></i><i class="spark s3"></i>',
 dictField:'<b>あ</b><b>語</b><b>か</b><b>読</b><b>な</b><b>ま</b>',
 explosion:'<i class="pit"></i><i class="blast"></i><i class="smoke m1"></i><i class="smoke m2"></i><i class="smoke m3"></i>',
 heal:'<i class="pit"></i><i class="drop d1"></i><i class="drop d2"></i><i class="drop d3"></i><i class="petal p1"></i><i class="petal p2"></i><i class="petal p3"></i><i class="petal p4"></i>',
 rite:'<i class="ring"></i>'+Array.from({length:8},(_,i)=>`<i class="mote" style="--a:${i*45}deg"></i>`).join('')+'<i class="core"></i>',
 wallBlur:'<span class="wall">'+'<i></i>'.repeat(7)+'</span>',
 cardTilt:'<span class="card"><i></i></span>',
 aboutReel:'<span class="reel"><b data-t="M">M</b></span><i class="scan"></i>'};
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function render(content){
 const l=L(),w=W[l],v=readFx(),item=id=>v.items[id]||{},isOn=id=>item(id).on!==false,k=id=>Math.round((Number(item(id).k)||1)*100);
 const onCount=FX.filter(f=>isOn(f.id)).length,preset=!v.all?'off':onCount===FX.length?'all':'';
 const card=(id,name,hint,glyph)=>`<button type="button" class="veil-preset${preset===id?' active':''}" data-fx-preset="${id}" role="radio" aria-checked="${preset===id}"><span class="veil-sample fx-sample" data-kind="${id}"><b>${glyph}</b></span><span class="veil-preset-name">${name}</span><small>${hint}</small></button>`;
 const fxCard=f=>{const on=v.all&&isOn(f.id),name=esc(f.name[l]);
  return `<div class="fx-card${on?' is-on':''}${v.all?'':' is-off'}" data-fx="${f.id}">
   <button type="button" class="fx-demo" data-kind="${f.id}" style="--k:${k(f.id)/100}" aria-label="${w.play} · ${name}" title="${v.all?w.play:w.offDemo}" ${v.all?'':'aria-disabled="true"'}><span class="fx-stage">${DEMO[f.id]||''}</span></button>
   <label class="settings-row fx-main" title="${esc(f.desc[l])}"><span class="setting-description"><span class="settings-label">${name}</span><small class="settings-help">${esc(f.desc[l])}</small></span><input class="switch" type="checkbox" ${isOn(f.id)?'checked':''} ${v.all?'':'disabled'} aria-label="${name}"></label>
   ${on?`<label class="fx-k" data-fx-k="${f.id}"><span>${w.strength}</span><span class="setting-slider"><input type="range" min="20" max="150" step="5" value="${k(f.id)}" aria-label="${name} · ${w.strength}"><output>${k(f.id)}%</output></span></label>`:''}
  </div>`;};
 content.innerHTML=`<h2 class="settings-section-title">${w.title}</h2>
  <section class="fx-panel">
   <p class="settings-help fx-lead sc-lead">${w.lead}</p>
   <div class="veil-presets fx-presets" role="radiogroup" aria-label="${w.title}">${card('all',w.all,w.allHint,'✦✦✦')}${card('off',w.off,w.offHint,'—')}</div>
   <h3 class="panel-title sc-title">${w.each}<span class="fx-count">${v.all?onCount:0} / ${FX.length}</span></h3>
   <div class="fx-grid">${FX.map(fxCard).join('')}</div>
   <div class="fx-foot"><button type="button" class="hb-capsule" data-fx-reset>${w.reset}</button></div>
  </section>`;
 const write=next=>{writeFx(next);render(content);};
 const items=()=>Object.fromEntries(FX.map(f=>[f.id,{on:isOn(f.id),k:k(f.id)/100}]));
 content.querySelector('[data-fx-preset="all"]').onclick=()=>write({all:true,items:Object.fromEntries(FX.map(f=>[f.id,{on:true,k:k(f.id)/100}]))});
 content.querySelector('[data-fx-preset="off"]').onclick=()=>write({all:false,items:items()});
 for(const row of content.querySelectorAll('[data-fx]'))row.querySelector('.fx-main .switch').onchange=e=>{const next=items();next[row.dataset.fx].on=e.currentTarget.checked;write({all:v.all,items:next});};
 /* a demo plays once on hover or click; an effect that is off plays only when clicked */
 for(const demo of content.querySelectorAll('.fx-demo')){const id=demo.dataset.kind;let timer=0;
  const play=()=>{if(!v.all||reduced())return;demo.classList.remove('is-playing');void demo.offsetWidth;demo.classList.add('is-playing');clearTimeout(timer);timer=setTimeout(()=>demo.classList.remove('is-playing'),1700);};
  demo.addEventListener('pointerenter',()=>{if(isOn(id))play();});demo.addEventListener('focus',()=>{if(isOn(id))play();});demo.onclick=play;}
 for(const field of content.querySelectorAll('[data-fx-k]')){const rg=field.querySelector('input'),out=field.querySelector('output'),demo=field.closest('.fx-card').querySelector('.fx-demo'),fill=()=>rg.style.setProperty('--fill',((rg.value-20)/130*100)+'%');
  fill();rg.oninput=()=>{out.textContent=rg.value+'%';fill();demo.style.setProperty('--k',rg.value/100);};rg.onchange=()=>{const next=items();next[field.dataset.fxK].k=Number(rg.value)/100;writeFx({all:v.all,items:next});v.items=next;};}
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
