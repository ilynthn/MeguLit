// SPDX-License-Identifier: GPL-3.0-or-later
/* Pages drawn with the striped glass layer over the user's own wallpaper. One global look (a preset or the user's own
   values) covers every page; a page can leave it and keep its own opacity and blur. The stripes (--glass-s) are one value
   for every page, glassLines, set in 主页背景 → 所有页面的背景细线 (2026-12-08, owner: 「社区、历史这边还是有黑线」). Settings →
   Appearance and home draws both. A new page in the same style only needs a row here and in services/store.cjs PAGE_VEILS. */
export const PAGE_VEILS=[
 {key:'home',route:'home',a:.35,s:0,b:14,label:{zh:'首页',en:'Home',ja:'ホーム'}},
 {key:'detail',route:'',a:.25,s:0,b:8,label:{zh:'作品详情',en:'Game detail',ja:'作品詳細'}},
 {key:'leaderboard',route:'leaderboard',a:.3,s:0,b:10,label:{zh:'社区',en:'Community',ja:'コミュニティ'}},
 {key:'history',route:'history',a:.3,s:0,b:10,label:{zh:'历史',en:'History',ja:'履歴'}}
];
/* 标准 is each page's own default above; the others give every page the same values */
export const VEIL_PRESETS={clear:{a:.15,s:0,b:6},standard:null,rich:{a:.5,s:0,b:18}};
export const VEIL_PRESET_IDS=['clear','standard','rich','custom'];
export const VEIL_CUSTOM_DEFAULT={a:.3,s:0,b:10};
const PARTS=[['a',1],['b',40]];
/* 2026-11-11 every other page (library, learning, daily, tools, settings, about) stands on the same glass at its default strength */
const PAGE_DEFAULT={a:.3,s:0,b:10};
/* 2026-12-16 the work detail page stands on the home glass, so its top shows the same clean glow as home (owner: 「顶部光晕上面莫名其妙被糊了一层屎」
   / 「要和首页顶部看起来是同一个效果」). The 作品详情 row keeps its stored values but no longer has its own page or settings tab. */
const STAGE_ALIAS={game:'home'};
export const stageFor=route=>STAGE_ALIAS[route]||PAGE_VEILS.find(p=>p.route&&p.route===route)?.key||'page';
const SHOWN=()=>PAGE_VEILS.filter(p=>p.route);
const shownOwn=keys=>keys.filter(k=>SHOWN().some(p=>p.key===k));
const num=(x,f)=>Number.isFinite(Number(x))&&x!==''&&x!=null?Number(x):f;
const triple=(v,d)=>({a:num(v?.a,d.a),s:num(v?.s,d.s),b:num(v?.b,d.b)});
export const veilPreset=prefs=>VEIL_PRESET_IDS.includes(prefs?.pageVeilPreset)?prefs.pageVeilPreset:'standard';
export const veilOwnPages=prefs=>Array.isArray(prefs?.pageVeilOwn)?prefs.pageVeilOwn.filter(k=>PAGE_VEILS.some(p=>p.key===k)):[];
/* what the global look gives one page (or the other pages, key 'page'); null leaves the stylesheet default */
export function globalVeil(prefs,key){const preset=veilPreset(prefs),d=PAGE_VEILS.find(p=>p.key===key);
 if(preset==='custom')return triple(prefs?.pageVeilCustom,VEIL_CUSTOM_DEFAULT);if(VEIL_PRESETS[preset])return {...VEIL_PRESETS[preset]};return d?{a:d.a,s:d.s,b:d.b}:null;}
/* the stripe strength every page draws (services/store.cjs migrates the old per-page and preset stripes into it) */
export const glassLines=prefs=>{const v=Number(prefs?.glassLines);return Number.isFinite(v)?Math.max(0,Math.min(1,v)):0;};
function ownOrGlobal(prefs,key){const d=PAGE_VEILS.find(p=>p.key===key);if(d&&veilOwnPages(prefs).includes(key))return triple((prefs?.pageVeils||{})[key],d);return globalVeil(prefs,key);}
export function veilOf(prefs,key){const v=ownOrGlobal(prefs,key);return v?{...v,s:glassLines(prefs)}:null;}
export function applyVeil(prefs,key=document.documentElement.dataset.stage){const v=veilOf(prefs,key),r=document.documentElement.style;r.setProperty('--glass-s',glassLines(prefs));if(!v){for(const k of ['--glass-a','--glass-b'])r.removeProperty(k);return;}r.setProperty('--glass-a',v.a);r.setProperty('--glass-b',v.b+'px');}

const WORDS={
 zh:{title:'页面玻璃',help:'压在页面背景上的半透明玻璃：不透明度和玻璃后面的模糊。所有页面默认跟随这里；背景横细线在「主页背景 → 所有页面的背景细线」统一调',clear:'清透',standard:'标准',rich:'浓郁',custom:'自定义',
  clearHint:'背景更透',standardHint:'各页默认',richHint:'更沉、更糊',customHint:'自己调',a:'不透明度',s:'条纹',b:'模糊',perPage:'按页面单独调整',perPageHint:'某一页想和别的页不一样时再开',
  own:n=>`${n} 个页面单独调整`,follow:'跟随全局',followHint:'关掉后这一页用下面自己的数值',sample:'あ'},
 en:{title:'Page glass',help:'The translucent glass over each page’s background: opacity and the blur behind it. Every page follows this unless set on its own; the fine horizontal lines are one setting for all pages, in Home background → Background lines on every page',clear:'Clear',standard:'Standard',rich:'Rich',custom:'Custom',
  clearHint:'More background',standardHint:'Each page’s default',richHint:'Deeper, more blur',customHint:'Your own',a:'Opacity',s:'Lines',b:'Blur',perPage:'Adjust pages separately',perPageHint:'Only when one page should look different',
  own:n=>n===1?'1 page set on its own':`${n} pages set on their own`,follow:'Follow global',followHint:'Off: this page uses its own values below',sample:'あ'},
 ja:{title:'ページのガラス',help:'各ページの背景に重ねる半透明のガラス：濃さと奥のぼかし。どのページも基本はここに従います。背景の細い横線は「ホーム背景 → 全ページの背景の細い線」でまとめて調整します',clear:'クリア',standard:'標準',rich:'濃いめ',custom:'カスタム',
  clearHint:'背景を透かす',standardHint:'各ページの既定',richHint:'深め・ぼかし強め',customHint:'自分で調整',a:'濃さ',s:'走査線',b:'ぼかし',perPage:'ページごとに調整',perPageHint:'特定のページだけ変えたいときに',
  own:n=>`${n} ページを個別に調整中`,follow:'全体に従う',followHint:'オフにするとこのページは下の値を使います',sample:'あ'}};
export const veilWords=locale=>WORDS[locale]||WORDS.zh;
const fmt=(part,v)=>part==='b'?`${Math.round(v)} px`:`${Math.round(v*100)}%`;
const pos=(part,v)=>part==='b'?v/40*100:v*100;
/* A compact slider: the range carries no name, the hidden number field holds the stored value, and the value sits in a
   small pill beside the track that takes typed input. */
export function pillSliderHTML({name,part,value,label,disabled=false}){const max=part==='b'?40:1;
 return `<span class="setting-slider pill-slider" data-pill-slider data-part="${part}"><input type="range" min="0" max="100" step="1" value="${Math.round(pos(part,value))}" aria-label="${label}" style="--fill:${pos(part,value)}%" ${disabled?'disabled':''}><input class="value-pill" inputmode="decimal" value="${fmt(part,value)}" aria-label="${label}" ${disabled?'disabled':''}><input type="number" hidden name="${name}" min="0" max="${max}" step="any" value="${value}" ${disabled?'disabled':''}></span>`;}
export function setPillSlider(el,value,disabled){const part=el.dataset.part,[range,pill,field]=el.querySelectorAll('input');if(value!=null){field.value=String(value);range.value=String(Math.round(pos(part,value)));pill.value=fmt(part,value);range.style.setProperty('--fill',pos(part,value)+'%');}
 if(disabled!=null){for(const i of [range,pill,field])i.disabled=disabled;el.classList.toggle('is-off',disabled);}}
export function bindPillSlider(el){const part=el.dataset.part,[range,pill,field]=el.querySelectorAll('input');
 const commit=(v,type)=>{const max=part==='b'?40:1,next=Math.max(0,Math.min(max,Number(v.toFixed(part==='b'?0:2))));setPillSlider(el,next);field.dispatchEvent(new Event(type,{bubbles:true}));};
 range.addEventListener('input',e=>{e.stopPropagation();commit(part==='b'?Number(range.value)/100*40:Number(range.value)/100,'input');});
 range.addEventListener('change',e=>{e.stopPropagation();field.dispatchEvent(new Event('change',{bubbles:true}));});
 pill.addEventListener('focus',()=>pill.select());pill.addEventListener('input',e=>e.stopPropagation());
 pill.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();pill.blur();}if(e.key==='Escape'){setPillSlider(el,Number(field.value));pill.blur();}});
 pill.addEventListener('change',e=>{e.stopPropagation();const raw=parseFloat(String(pill.value).replace(',','.'));if(!Number.isFinite(raw)){setPillSlider(el,Number(field.value));return;}
  commit(part==='b'?raw:(raw>1||/%/.test(pill.value)?raw/100:raw),'change');});}
const previewHTML=(v,label,hint,id,active)=>`<button type="button" class="veil-preset${active?' active':''}" data-veil-preset="${id}" aria-pressed="${active}"><span class="veil-sample" style="--va:${v.a};--vs:${v.s};--vb:${v.b}px"><i></i><b>${WORDS.zh.sample}</b></span><span class="veil-preset-name">${label}</span><small>${hint}</small></button>`;
export function veilSettingsHTML(prefs,locale){
 const t=veilWords(locale),lines=glassLines(prefs),preset=veilPreset(prefs),own=veilOwnPages(prefs),custom=triple(prefs?.pageVeilCustom,VEIL_CUSTOM_DEFAULT),home=PAGE_VEILS[0];
 const cards=VEIL_PRESET_IDS.map(id=>{const v=id==='custom'?custom:id==='standard'?home:VEIL_PRESETS[id];return previewHTML({...v,s:lines},t[id],t[id+'Hint'],id,id===preset);}).join('');
 const globalRows=PARTS.map(([part])=>`<label class="veil-field"><span>${t[part]}</span>${pillSliderHTML({name:`pageVeilCustom_${part}`,part,value:custom[part],label:`${t.custom} · ${t[part]}`})}</label>`).join('');
 const tabs=SHOWN().map((p,i)=>`<button type="button" role="tab" data-veil-page="${p.key}" aria-selected="${i===0}" class="${own.includes(p.key)?'is-own':''}">${p.label[locale]||p.label.zh}</button>`).join('');
 const pages=SHOWN().map((p,i)=>{const mine=own.includes(p.key),v=veilOf(prefs,p.key),name=p.label[locale]||p.label.zh;
  return `<div class="veil-page" data-veil-page-panel="${p.key}" ${i?'hidden':''}><label class="veil-follow"><span><b class="veil-follow-name">${t.follow}</b><small class="settings-help">${t.followHint}</small></span><input type="checkbox" class="switch" name="veilFollow_${p.key}" ${mine?'':'checked'} aria-label="${name} · ${t.follow}"></label>
   <div class="veil-fields">${PARTS.map(([part])=>`<label class="veil-field"><span>${t[part]}</span>${pillSliderHTML({name:`veil_${p.key}_${part}`,part,value:v[part],label:`${name} · ${t[part]}`,disabled:!mine})}</label>`).join('')}</div></div>`;}).join('');
 return `<div class="settings-row veil-block" data-veil-settings><div class="veil-head"><div class="settings-label">${t.title}</div><div class="settings-help">${t.help}</div></div>
  <input type="hidden" name="pageVeilPreset" value="${preset}"><div class="veil-presets" role="radiogroup" aria-label="${t.title}">${cards}</div>
  <div class="veil-custom" data-veil-custom ${preset==='custom'?'':'hidden'}>${globalRows}</div>
  <details class="veil-pages" ${shownOwn(own).length?'open':''}><summary><span>${t.perPage}</span><small class="settings-help" data-veil-own-count>${shownOwn(own).length?t.own(shownOwn(own).length):t.perPageHint}</small></summary>
   <div class="veil-tabs" role="tablist">${tabs}</div>${pages}</details></div>`;
}
/* the glass settings as the form now has them, for the live preview */
export function veilPrefsFromForm(form,prefs){const read=name=>{const el=form.elements[name];return el?Number(el.value):undefined;};
 const pageVeilPreset=VEIL_PRESET_IDS.includes(form.elements.pageVeilPreset?.value)?form.elements.pageVeilPreset.value:veilPreset(prefs);
 const pageVeilCustom=triple({a:read('pageVeilCustom_a'),s:read('pageVeilCustom_s'),b:read('pageVeilCustom_b')},triple(prefs?.pageVeilCustom,VEIL_CUSTOM_DEFAULT));
 const pageVeilOwn=PAGE_VEILS.filter(p=>{const el=form.elements[`veilFollow_${p.key}`];return el?!el.checked:veilOwnPages(prefs).includes(p.key);}).map(p=>p.key);
 const pageVeils={};for(const p of PAGE_VEILS){const cur=triple((prefs?.pageVeils||{})[p.key],p),v={};for(const [part] of PARTS){const r=read(`veil_${p.key}_${part}`);v[part]=Number.isFinite(r)?r:cur[part];}pageVeils[p.key]=v;}
 return {pageVeilPreset,pageVeilCustom,pageVeilOwn,pageVeils,glassLines:glassLines(prefs)};}
/* wires the block: preset cards, the custom row, page tabs and each page's follow switch. onPreview(key) shows one page's
   glass behind the settings while it is being adjusted. */
export function bindVeilSettings(form,prefs,locale,onPreview=()=>{}){const root=form.querySelector('[data-veil-settings]');if(!root)return;const t=veilWords(locale);
 root.querySelectorAll('[data-pill-slider]').forEach(bindPillSlider);
 const presetField=form.elements.pageVeilPreset,custom=root.querySelector('[data-veil-custom]');
 const paintCustom=()=>{const v=veilPrefsFromForm(form,prefs).pageVeilCustom,s=root.querySelector('[data-veil-preset=custom] .veil-sample');s.style.setProperty('--va',v.a);s.style.setProperty('--vs',glassLines(prefs));s.style.setProperty('--vb',v.b+'px');};
 const followers=()=>{const now=veilPrefsFromForm(form,prefs);for(const p of SHOWN()){if(now.pageVeilOwn.includes(p.key))continue;const g=globalVeil(now,p.key);
  root.querySelectorAll(`[data-veil-page-panel="${p.key}"] [data-pill-slider]`).forEach(el=>setPillSlider(el,g[el.dataset.part]));}};
 root.querySelectorAll('[data-veil-preset]').forEach(button=>button.addEventListener('click',()=>{presetField.value=button.dataset.veilPreset;
  root.querySelectorAll('[data-veil-preset]').forEach(b=>{const on=b===button;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  custom.hidden=presetField.value!=='custom';followers();onPreview('page');presetField.dispatchEvent(new Event('change',{bubbles:true}));}));
 /* dragging fires input, a value typed into a pill fires change: both refresh the sample and every page that follows */
 const customChanged=()=>{paintCustom();followers();onPreview('page');};custom.addEventListener('input',customChanged);custom.addEventListener('change',customChanged);
 const show=key=>{root.querySelectorAll('[data-veil-page]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.veilPage===key)));root.querySelectorAll('[data-veil-page-panel]').forEach(p=>p.hidden=p.dataset.veilPagePanel!==key);};
 root.querySelectorAll('[data-veil-page]').forEach(b=>b.addEventListener('click',()=>{show(b.dataset.veilPage);onPreview(b.dataset.veilPage);}));
 const count=root.querySelector('[data-veil-own-count]');
 for(const p of SHOWN()){const panel=root.querySelector(`[data-veil-page-panel="${p.key}"]`),box=form.elements[`veilFollow_${p.key}`];
  box.addEventListener('change',()=>{panel.querySelectorAll('[data-pill-slider]').forEach(el=>setPillSlider(el,null,box.checked));if(box.checked)followers();
   root.querySelector(`[data-veil-page="${p.key}"]`).classList.toggle('is-own',!box.checked);const n=shownOwn(veilPrefsFromForm(form,prefs).pageVeilOwn).length;count.textContent=n?t.own(n):t.perPageHint;onPreview(p.key);});
  for(const type of ['input','change'])panel.addEventListener(type,e=>{if(e.target!==box)onPreview(p.key);});}
}
