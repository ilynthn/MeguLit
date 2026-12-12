// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 设置页的颜色与渐变控件 (user: 颜色选择器紧凑一点、成对的放一行、渐变起点直接在条上拖). Only the look and layout of the controls:
   every colour stays its own input[type=color] (web/reader/modules/color-picker.js turns it into a swatch + hex field and opens the
   picker), and every change still reaches the form as input / change events, so saving, undo and the preview need nothing new.
   - the picker opened from a settings colour gets a row of common subtitle colours under 最近使用
   - each gradient column (未读 / 已读) shows its two colours as one bar, and the 起点 slider is dragged on that bar */
export const PRESETS=['#FFFFFF','#FFFAF2','#F6E7C8','#FFD6E0','#CDE7FF','#A8C8FF','#1A1A1A','#B3263A'];
const WORDS={zh:{presets:'常用颜色',bar:'渐变预览：左边是文字顶部，右边是底部，拖动圆点改起点'},en:{presets:'Common colours',bar:'Gradient preview: left is the top of the text, right the bottom; drag the dot to move the start'},ja:{presets:'よく使う色',bar:'グラデーションの見本：左が文字の上、右が下。点をドラッグして開始位置を変える'}};
const word=(key,locale)=>(WORDS[locale]||WORDS.zh)[key];
const GRADIENTS=[['textGradientTop','textGradientBottom','textGradientStart'],['readTextGradientTop','readTextGradientBottom','readTextGradientStart']];
export const gradientPaint=(top,bottom,start)=>`linear-gradient(90deg,${top} 0%,${top} ${Math.max(0,Math.min(100,Number(start)||0))}%,${bottom} 100%)`;
export function mountGradientBars(form,locale='zh'){
 const stops=[];
 for(const [topKey,bottomKey,startKey] of GRADIENTS){
  const top=form.elements.namedItem(topKey),bottom=form.elements.namedItem(bottomKey),range=form.querySelector(`input[type=range][name="${startKey}"]`);
  if(!top||!bottom||!range||range.closest('.sc-grad-bar'))continue;
  const bar=document.createElement('span');bar.className='sc-grad-bar';bar.title=word('bar',locale);range.before(bar);bar.append(range);
  range.closest('.settings-row')?.classList.add('sc-grad-row');
  const paint=()=>{bar.style.setProperty('--sc-grad',gradientPaint(top.value||'#fffaf2',bottom.value||'#a8c8ff',range.value));bar.style.setProperty('--sc-grad-top',top.value||'#fffaf2');};
  paint();for(const input of [top,bottom,range])input.addEventListener('input',paint);
  /* values set without events (undo, profile switch, color-picker.js field typing) */const timer=setInterval(()=>{if(!bar.isConnected){clearInterval(timer);return;}paint();},500);stops.push(()=>clearInterval(timer));
 }
 return ()=>stops.forEach(stop=>stop());
}
/* the picker is one window on the page body (color-picker.js); when it opens for a colour of this form it gets the presets row. A preset
   is typed into the picker's own HEX box, so the picker, the field and the setting all follow the same path as typing a value. */
export function mountColorPresets(form,locale='zh'){
 let owner=null;
 const down=e=>{const field=e.target.closest?.('.megulit-color-field');owner=field&&form.contains(field)?field:e.target.closest?.('.megulit-color-panel')?owner:null;};
 const add=panel=>{if(!owner||panel.querySelector('.sc-color-presets'))return;const box=document.createElement('div');box.className='sc-color-presets';box.dataset.noI18n='';
  const label=document.createElement('small');label.textContent=word('presets',locale);box.append(label);
  for(const value of PRESETS){const chip=document.createElement('button');chip.type='button';chip.style.background=value;chip.title=value;chip.setAttribute('aria-label',value);
   chip.onclick=()=>{const hex=panel.querySelector('.megulit-color-hex input');if(!hex)return;hex.value=value;hex.dispatchEvent(new Event('input',{bubbles:true}));hex.dispatchEvent(new Event('change',{bubbles:true}));};box.append(chip);}
  const recent=panel.querySelector('.megulit-color-swatches');(recent||panel.lastElementChild)?.after(box);panel.classList.add('sc-color-panel');};
 const watch=new MutationObserver(list=>{for(const m of list)for(const node of m.addedNodes)if(node.nodeType===1&&node.classList.contains('megulit-color-panel'))add(node);});
 document.addEventListener('pointerdown',down,true);watch.observe(document.body,{childList:true});
 return ()=>{document.removeEventListener('pointerdown',down,true);watch.disconnect();};
}
export function mountSettingsColors({form,locale}){
 if(!form)return ()=>{};
 form.classList.toggle('sc-has-colors',!!form.querySelector('input[type=color]'));
 const stops=[mountGradientBars(form,locale),mountColorPresets(form,locale)];
 return ()=>stops.forEach(stop=>stop());
}
