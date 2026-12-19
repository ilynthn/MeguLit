// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 主页背景 (2026-12-07, owner on 1.4.36: 「主页背景这边也是」「背景那个横细线根本不知道在哪调」「不如多把几个移动到主页背景设置那边去」).
   The page was one switch, three hard-edged buttons and three long slider rows with no idea of the result. Now:
   - a small live copy of the home screen at the top (the picture with its blur, dimming and saturation, the home page glass
     with its line texture, the home glow) that follows every control at once;
   - 背景图片: the switch and the three actions as one row of glass capsules;
   - 首页光效 and its speed, moved here from 常规与外观 (still the preferences glow / glowSpeed);
   - 背景效果: blur, dimming, saturation, and 所有页面的背景细线, the horizontal lines on the glass of every page (the
     glassLines preference; 2026-12-08 it was the home page's own stripe, and 社区 / 历史 kept the lines of the global look).
   The schema rows (blur / dim / saturate) stay in the background form, so its autosave and the search work as before; the
   controls added here have no name and save through their own preference calls. */
import {veilOf,glassLines} from './page-veils.js';
import {mountHomePreview} from './home-preview.js';
const WORDS={
 zh:{lead:'管首页背后的图片、压暗、模糊和光效，改了立刻在左边的预览和首页生效',satHelp:'背景图的颜色浓淡，100 是原图，0 是黑白',speedHelp:'光在首页流动的快慢，越大越快',preview:'主页预览',image:'背景图片',effects:'背景效果',glow:'首页光效',glowHelp:'取上次游玩封面的颜色，从顶部栏向下蔓延',speed:'光效速度',lines:'所有页面的背景细线',linesHelp:'首页、社区、历史等所有页面共用这一个值，0 是没有',greeting:'晚上好'},
 en:{lead:'The picture behind the home page, its dimming, blur and the home glow. Changes show at once in the preview on the left and on the home page',satHelp:'How colourful the picture is; 100 is as it is, 0 is black and white',speedHelp:'How fast the glow moves on the home page; higher is faster',preview:'Home preview',image:'Background image',effects:'Background effects',glow:'Home glow',glowHelp:'Colours from the last-played cover, spreading down from the top bar',speed:'Glow speed',lines:'Background lines on every page',linesHelp:'One value for every page: home, community, history…; 0 is none',greeting:'Good evening'},
 ja:{lead:'ホームの背景画像、暗さ・ぼかし・ホームの光。変更は左のプレビューとホームにすぐ反映されます',satHelp:'背景画像の色の濃さ。100 で元のまま、0 で白黒',speedHelp:'ホームで光が流れる速さ。大きいほど速い',preview:'ホームのプレビュー',image:'背景画像',effects:'背景の効果',glow:'ホームの光',glowHelp:'前回のゲームの表紙の色がトップバーから広がります',speed:'光の速さ',lines:'全ページの背景の細い線',linesHelp:'ホーム・コミュニティ・履歴など全ページ共通。0 で線なし',greeting:'こんばんは'}};
export const homeBackgroundWords=locale=>WORDS[locale]||WORDS.zh;
const num=(v,f)=>Number.isFinite(Number(v))?Number(v):f;
/* what the 所有页面的背景细线 slider writes: the one stripe value every page draws; the page glass settings stay as they were */
export function homeLinesPatch(prefs,s){return {glassLines:s};}
const cell=(cls,key,label,help,control)=>`<label class="settings-row sc-cell ${cls}" data-search-key="${key}" title="${help}"><span class="setting-description"><span class="settings-label">${label}</span><small class="settings-help">${help}</small></span>${control}</label>`;
const slider=(min,max,step,value,label)=>`<span class="setting-slider"><input type="range" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}"><input type="number" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}"></span>`;
export function mountHomeBackground({content,form,controls,toggle,api,locale,toast,failed,onSaved,homeContext}){
 const w=homeBackgroundWords(locale),title=form.querySelector('.settings-section-title'),rowOf=key=>form.elements.namedItem(key)?.closest('.settings-row');
 const page=document.createElement('section');page.className='hb-page';
 page.innerHTML=`<p class="settings-help sc-lead">${w.lead}</p><div class="hb-top">
   <figure class="hb-preview" data-hb-preview role="img" aria-label="${w.preview}"></figure>
   <div class="hb-side"><h3 class="panel-title sc-title">${w.image}</h3><div class="hb-image"></div>
    <h3 class="panel-title sc-title">${w.glow}</h3><div class="sc-tiles hb-glow-tiles" style="--sc-cols:1">
     <label class="settings-row sc-tile" data-search-key="glow" title="${w.glowHelp}"><span class="setting-description"><span class="settings-label">${w.glow}</span><small class="settings-help">${w.glowHelp}</small></span><input class="switch" type="checkbox" checked></label></div>
    <div class="sc-cells" style="--sc-cols:1">${cell('hb-speed','glowSpeed',w.speed,w.speedHelp,slider(.25,3,'any',1,w.speed))}</div></div></div>
  <h3 class="panel-title sc-title">${w.effects}</h3><div class="sc-cells hb-effects" style="--sc-cols:2"></div>`;
 title.after(page);
 /* 背景图片: the switch row and the three actions from settings.js, the buttons as glass capsules */
 const image=page.querySelector('.hb-image'),enabled=toggle.closest('.settings-row');enabled.classList.add('sc-tile','hb-enabled');
 const actions=controls.querySelector('.review-controls');actions.className='hb-actions';actions.querySelectorAll('button').forEach(b=>{b.className='hb-capsule';});
 image.append(enabled,actions);controls.remove();
 /* 背景效果: the schema rows as cells, then the line texture */
 const effects=page.querySelector('.hb-effects');
 for(const key of ['blur','dim','saturate']){const row=rowOf(key);if(!row)continue;row.classList.add('sc-cell');let help=row.querySelector('.setting-description>.settings-help');if(!help&&key==='saturate'){help=document.createElement('small');help.className='settings-help';help.textContent=w.satHelp;row.querySelector('.setting-description')?.append(help);}if(help)row.title=help.textContent.trim();effects.append(row);}
 effects.insertAdjacentHTML('beforeend',cell('hb-lines','homeLines',w.lines,w.linesHelp,slider(0,100,1,0,w.lines)));
 const rest=form.querySelector('[data-page-panel]');if(rest&&!rest.querySelector('.settings-row'))rest.hidden=true;
 const glowBox=page.querySelector('[data-search-key="glow"] input'),speedRow=page.querySelector('.hb-speed'),speed=speedRow.querySelector('input[type=range]'),speedNum=speedRow.querySelector('input[type=number]');
 const lines=page.querySelector('[data-search-key="homeLines"] input[type=range]'),linesNum=lines.nextElementSibling;
 let prefs={};
 const edited=new Set();
 /* 2026-12-08 (owner: 「这个地方预览图也是假的 根本不真实预览」) the preview is the real home page (web/home-preview.js): blur, dimming,
    saturation, the picture's crop, the glow and its speed reach it through the same <html> variables as the home page; the glass is
    the home page's own, with the line slider's value while it moves */
 const preview=mountHomePreview(page.querySelector('[data-hb-preview]'),{context:homeContext,veil:()=>({...(veilOf(prefs,'home')||{a:.35,b:14}),s:Number(lines.value)/100})});
 const paint=()=>{preview.sync();speedRow.classList.toggle('sc-off',!glowBox.checked);};
 /* these controls save themselves; their events stay away from the background form and its autosave */
 for(const el of [glowBox,speed,speedNum,lines,linesNum])for(const type of ['input','change'])el.addEventListener(type,e=>e.stopPropagation());
 form.addEventListener('input',paint);
 /* one pending save for the three controls: a later change joins it instead of dropping the earlier one */
 let timer=0,pending={};const save=(values,ms)=>{pending={...pending,...values};clearTimeout(timer);timer=setTimeout(async()=>{const values=pending;pending={};try{prefs=await api('save_preferences',{values});await onSaved({scope:'home-background'});}catch{toast(failed);}},ms);};
 const pair=(range,number,onValue,ms)=>{range.addEventListener('input',()=>{number.value=String(Number(Number(range.value).toFixed(2)));onValue(Number(range.value),ms);});
  number.addEventListener('change',()=>{if(number.value===''||!Number.isFinite(Number(number.value)))return;range.value=number.value;number.value=String(Number(Number(range.value).toFixed(2)));onValue(Number(range.value),0);});};
 glowBox.addEventListener('change',()=>{edited.add('glow');document.documentElement.dataset.glow=glowBox.checked?'on':'off';paint();save({glow:glowBox.checked},0);});
 pair(speed,speedNum,(v,ms)=>{edited.add('speed');document.documentElement.style.setProperty('--glow-speed',v);paint();save({glowSpeed:v},ms);},350);
 pair(lines,linesNum,(v,ms)=>{edited.add('lines');paint();save(homeLinesPatch(prefs,v/100),ms);},350);
 /* This read may arrive after the first edit. It initializes untouched controls only; the preview follows what is currently displayed. */
 api('preferences').then(p=>{if(!page.isConnected)return;prefs=p||{};
  if(!edited.has('glow'))glowBox.checked=prefs.glow!==false;
  if(!edited.has('speed')){speed.value=String(num(prefs.glowSpeed,1));speedNum.value=String(Number(Number(speed.value).toFixed(2)));}
  if(!edited.has('lines')){const s=String(Math.round(glassLines(prefs)*100));lines.value=s;linesNum.value=s;}
  paint();}).catch(()=>toast(failed));
 paint();
 return page;
}
