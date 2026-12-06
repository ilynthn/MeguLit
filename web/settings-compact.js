// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-06 (owner, on the 1.4.34 settings: 「特效 翻译 词典 查词 语音 也要优化 … 文字这边下面的设置也是太难用了 太长 全部都参考常规的」).
   The schema pages (翻译, 辞典与解释, 查词与高亮, 语音, 文字与注音, 内嵌与 Hook, 沉浸模式, 位置与 OCR, 游戏内面板) are laid out like
   常规与外观: small gold group titles, related switches as a grid of tiles, related sliders side by side, short choices as a
   segmented switch, rarely changed items folded under 高级, and the strength of a switch only shown while it is on.
   Presentation only: the same <label class="settings-row"> nodes are moved, every control keeps its name and value, so
   autosave, the settings search (it opens the enclosing <details>) and every other page script work as before. */
const T=(zh,en,ja)=>({zh,en,ja});
const ADVANCED=T('高级','Advanced','詳細');
/* a part is [kind, keys, columns]: rows = the usual one-per-line rows; tiles = switches in a grid; cells = label above
   control, side by side. A group is {title, parts}. more = keys folded under 高级. seg = selects drawn as a segmented
   switch. dep = key → the switch (or [select, values]) it belongs to; the row only shows while that is on. */
const SPEC={
 translation:{all:{groups:[{parts:[['tiles',['enabled','scriptTranslation','contextEnabled'],3],['rows',['learnerLanguage']]]}],
  more:['reviewEngine','localContext','contextLines','contextTokens','memoryTokens','memoryComplete','contextPrice','scriptColdRun'],
  seg:['learnerLanguage'],dep:{contextLines:'contextEnabled',contextTokens:'contextEnabled'}}},
 /* 游戏档案 (memoryTokens, memoryComplete) and the price run without 上下文翻译 (core/providers.cjs withMemory, services/game-memory-job.cjs), so they always show */
 lookup:{all:{groups:[
  {title:T('查词','Lookup','辞書引き'),parts:[['rows',['lookup_mode']],['tiles',['show_related_entries'],3]]},
  {title:T('高亮与标记','Highlighting','色分け・下線'),parts:[['tiles',['word_highlight_enabled','underline_mined_words','underline_names'],3],
   ['cells',['word_level_colors.0','word_level_colors.1','word_level_colors.2','word_level_colors.3','word_level_colors.4'],5],['cells',['status_underline_width'],2]]},
  {title:T('未掌握单词','Unknown words','未習得の単語'),parts:[['tiles',['track_unknown_words','treat_new_as_unknown'],3],['cells',['unknown_words_count','unknown_words_min_lookups'],2]]}],
  seg:['lookup_mode'],dep:{treat_new_as_unknown:'track_unknown_words',unknown_words_count:'track_unknown_words',unknown_words_min_lookups:'track_unknown_words'}}},
 speech:{all:{groups:[{title:T('朗读','Reading aloud','読み上げ'),parts:[['cells',['aivisSpeed','aivisVolume'],2],['tiles',['aivisAutoSpeak','aivisGpu'],3]]}],more:['aivisUrl']}},
 text:{
  display:{groups:[
   {title:T('显示','Display','表示'),parts:[['rows',['display']],['tiles',['translationInline','japaneseOneLine','autoScale'],3]]},
   {title:T('字号','Size','文字サイズ'),parts:[['cells',['japaneseSize','translationSize'],2]]},
   {title:T('字体','Fonts','フォント'),parts:[['cells',['japaneseFont','chineseFont'],2],['tiles',['japaneseBold','chineseBold'],3]]}],
   more:['englishEnabled','englishFont','englishBold','englishSize','englishSpacingPx'],moreTitle:T('英文单独样式','Separate English style','英語の個別スタイル'),
   seg:['display'],dep:{englishFont:'englishEnabled',englishBold:'englishEnabled',englishSize:'englishEnabled',englishSpacingPx:'englishEnabled'}},
  spacing:{groups:[
   {title:T('行距与间距','Line and gap','行間・間隔'),parts:[['cells',['lineHeight','translationLineHeight','gap','translationWidth'],2]]},
   {title:T('字距与边距','Letters and padding','字間・余白'),parts:[['cells',['japaneseSpacingPx','chineseSpacingPx','paddingX','paddingY'],2]]}]},
  ruby:{groups:[{parts:[['tiles',['furigana'],3],['cells',['rubyScale','rubyOffsetX','rubyOffsetY'],3],['rows',['rubyFont']]]}],
   dep:{rubyScale:'furigana',rubyOffsetX:'furigana',rubyOffsetY:'furigana',rubyFont:'furigana'}},
  typewriter:{groups:[{parts:[['tiles',['typewriter'],3],['cells',['typewriterSpeed'],2]]}],dep:{typewriterSpeed:'typewriter'}},
  effects:{groups:[
   {title:T('颜色与阴影','Colours and shadow','色・影'),parts:[['cells',['textColor','readTextColor'],2],['rows',['shadow']]]},
   {title:T('描边','Outlines','縁取り'),parts:[['tiles',['japaneseOutline','chineseOutline','rubyOutline','englishOutline'],4],
    ['cells',['japaneseOutlineWidth','chineseOutlineWidth','rubyOutlineWidth','englishOutlineWidth'],4],['cells',['japaneseOutlineColor','chineseOutlineColor','rubyOutlineColor','englishOutlineColor'],4]]}],
   seg:['shadow'],dep:{japaneseOutlineWidth:'japaneseOutline',japaneseOutlineColor:'japaneseOutline',chineseOutlineWidth:'chineseOutline',chineseOutlineColor:'chineseOutline',
    rubyOutlineWidth:'rubyOutline',rubyOutlineColor:'rubyOutline',englishOutlineWidth:'englishOutline',englishOutlineColor:'englishOutline'}},
  gradient:{groups:[
   {title:T('未读文字','Unread text','未読の文字'),parts:[['tiles',['textGradient'],3],['cells',['textGradientStart','textGradientTop','textGradientBottom'],3]]},
   {title:T('已读文字','Read text','既読の文字'),parts:[['tiles',['readTextGradient'],3],['cells',['readTextGradientStart','readTextGradientTop','readTextGradientBottom'],3]]}],
   dep:{textGradientStart:'textGradient',textGradientTop:'textGradient',textGradientBottom:'textGradient',readTextGradientStart:'readTextGradient',readTextGradientTop:'readTextGradient',readTextGradientBottom:'readTextGradient'}}},
 embedding:{all:{groups:[
  {title:T('读取与显示','Capture and display','取得・表示'),parts:[['rows',['textRenderer','hookProfile']],['tiles',['hookAutoStart','hookHide','hookFast','autoGameStyle'],2]]},
  {title:T('点击等待图标','Wait marker','クリック待ちアイコン'),parts:[['tiles',['hideWaitMarker','relocateWaitMarker'],2]]}],seg:['textRenderer']}},
 immersion:{all:{groups:[{parts:[['rows',['immersion','dialogDetection']]]}],seg:['dialogDetection'],dep:{dialogDetection:'immersion'}}},
 position:{
  reader:{groups:[{parts:[['cells',['x','y','width','height'],2]]}]},
  ocr:{groups:[{parts:[['cells',['scanX','scanY','scanWidth','scanHeight'],2]]}]}},
 panels:Object.fromEntries(['menu','log','card'].map(n=>[n,{groups:[
  {parts:[['rows',[`surfaces.${n}`]]]},
  {title:T('背景图','Picture','背景画像'),parts:[['cells',[`panels.${n}.blur`,`panels.${n}.dim`,`panels.${n}.saturate`],3]]},
  {title:T('毛玻璃','Frosted glass','すりガラス'),parts:[['cells',[`panels.${n}.glassBlur`,`panels.${n}.glassDim`,`panels.${n}.glassSaturate`],3]]},
  {title:T('面板','Panel','パネル'),parts:[['cells',[`panels.${n}.alpha`,`panels.${n}.radius`,`panels.${n}.border`],3]]}],seg:[`surfaces.${n}`]}]))
};
/* page scripts put helpers right after a row (the context presets after 上下文句数); they move with it */
const COMPANIONS=['context-estimate-box'];
const helpOf=row=>row.querySelector('.setting-description>.settings-help')?.textContent.trim()||'';
function take(row){const out=[row];let next=row.nextElementSibling;while(next&&COMPANIONS.some(c=>next.classList.contains(c))){out.push(next);next=next.nextElementSibling;}return out;}
function segmented(select,locale){
 const wrap=select.closest('.select-control')||select,label=select.closest('.settings-row')?.querySelector('.settings-label')?.textContent.trim()||'';
 const seg=document.createElement('span');seg.className='segmented sc-seg';seg.setAttribute('role','radiogroup');seg.setAttribute('aria-label',label);
 const draw=()=>{seg.replaceChildren(...[...select.options].map(o=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','radio');b.dataset.value=o.value;
  b.textContent=o.textContent.replace(/\s*[（(][^（()）]+[)）]\s*$/,'');b.setAttribute('aria-checked',String(o.value===select.value));b.disabled=select.disabled;
  b.onclick=event=>{event.preventDefault();if(select.value===o.value)return;select.value=o.value;select.dispatchEvent(new Event('change',{bubbles:true}));};return b;}));};
 draw();select.addEventListener('change',draw);wrap.after(seg);wrap.hidden=true;wrap.classList.add('sc-seg-source');
 return seg;
}
function dependsOn(form,rule){
 const [name,values]=Array.isArray(rule)?rule:[rule,null],control=form.elements.namedItem(name);if(!control)return null;
 return {control,on:()=>values?values.includes(control.value):control.checked};
}
/* returns the page panels it laid out (none when the section has no layout) */
export function compactSettings({form,section,locale='zh'}){
 const spec=SPEC[section];if(!form||!spec)return [];
 const l=['zh','en','ja'].includes(locale)?locale:'zh',done=[];
 form.classList.add('settings-compact');
 for(const panel of form.querySelectorAll('[data-page-panel]')){
  const plan=spec[panel.dataset.pagePanel];if(!plan||panel.dataset.compact)continue;
  panel.dataset.compact='true';
  const rowOf=key=>{const field=form.elements.namedItem(key);const row=field?.closest?.('.settings-row');return row&&panel.contains(row)?row:null;};
  const used=(plan.groups||[]).flatMap(g=>g.parts.flatMap(p=>p[1])).concat(plan.more||[]).map(rowOf).filter(Boolean);
  if(!used.length)continue;
  /* groups go where the first of their rows was, so headers page scripts put above them (翻译 通用翻译选项) stay above */
  const first=[...panel.querySelectorAll('.settings-row')].find(row=>used.includes(row));
  const anchor=document.createElement('span');anchor.hidden=true;first.before(anchor);
  const blocks=[];
  for(const group of plan.groups||[]){
   const box=document.createElement('div');box.className='sc-group';
   if(group.title){const h=document.createElement('h3');h.className='panel-title sc-title';h.textContent=group.title[l];box.append(h);}
   for(const [kind,keys,cols] of group.parts){
    const rows=keys.map(rowOf).filter(Boolean);if(!rows.length)continue;
    const part=document.createElement('div');part.className='sc-'+kind;if(cols)part.style.setProperty('--sc-cols',String(cols));
    for(const row of rows){row.classList.add(kind==='tiles'?'sc-tile':kind==='cells'?'sc-cell':'sc-row');const help=helpOf(row);if(help&&kind!=='rows')row.title=help;part.append(...take(row));}
    box.append(part);
   }
   if(box.querySelector('.settings-row'))blocks.push(box);
  }
  const moreRows=(plan.more||[]).map(rowOf).filter(Boolean);
  if(moreRows.length){
   const more=document.createElement('details');more.className='settings-more sc-more';
   const names=moreRows.map(r=>r.querySelector('.settings-label')?.textContent.trim()).filter(Boolean);
   more.innerHTML='<summary><span class="settings-label"></span><small class="settings-help"></small></summary>';
   more.querySelector('summary .settings-label').textContent=(plan.moreTitle||ADVANCED)[l];
   more.querySelector('summary .settings-help').textContent=names.slice(0,4).join(l==='en'?', ':'、')+(names.length>4?(l==='en'?'…':' …'):'');
   for(const row of moreRows){row.classList.add('sc-row');more.append(...take(row));}
   blocks.push(more);
  }
  anchor.replaceWith(...blocks);
  for(const key of plan.seg||[]){const select=form.elements.namedItem(key);if(select?.tagName==='SELECT'&&panel.contains(select))segmented(select,l);}
  for(const [key,rule] of Object.entries(plan.dep||{})){
   const row=rowOf(key),dep=dependsOn(form,rule);if(!row||!dep)continue;
   const sync=()=>row.classList.toggle('sc-off',!dep.on());sync();dep.control.addEventListener('change',sync);
  }
  done.push(panel);
 }
 /* 语音: character and emotion side by side; 读取已安装声音 joins 试听 on one line */
 if(section==='speech'){const choices=form.closest('.settings-content')?.querySelector('.speech-choices');const refresh=choices?.querySelector(':scope>[data-refresh]'),actions=choices?.querySelector('.speech-preview-actions');
  if(choices){choices.classList.add('sc-speech');choices.querySelectorAll(':scope>.settings-row').forEach(row=>row.classList.add('sc-cell'));if(refresh&&actions)actions.append(refresh);}}
 return done;
}
