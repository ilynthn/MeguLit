// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-07 (owner: 「那个位置与ocr根本不知道干啥的 … 游戏内面板这个设置也是太乱根本看不懂要干啥」).
   阅读框位置: a 16:9 picture of the game screen with the text area and the OCR area drawn on it. The boxes follow the sliders,
   and dragging a box (or one of its corners) moves the sliders, so both stay one value.
   游戏内面板: only the sliders of the chosen background style show, and the preview marks the part a group changes.
   Presentation only: the values are the form's own sliders, saved by the page's autosave as before. */
import {homeImage} from './settings-preview.js';
const T=(zh,en,ja)=>({zh,en,ja});
const AREAS={reader:['x','y','width','height'],ocr:['scanX','scanY','scanWidth','scanHeight']};
const WORDS={
 map:T('游戏画面示意','Game screen','ゲーム画面のイメージ'),
 reader:T('文字框','Text area','字幕領域'),ocr:T('OCR 区域','OCR area','OCR 領域'),
 hint:T('拖动方框移动位置，拖四角改大小；也可以用下面的滑条。','Drag a box to move it and its corners to resize it, or use the sliders below.','枠をドラッグで移動、四隅で大きさを変更できます。下のスライダーでも調整できます。'),
 short:[T('横向位置','Horizontal position','横位置'),T('纵向位置','Vertical position','縦位置'),T('宽度','Width','幅'),T('高度','Height','高さ')],
 style:T('背景样式','Background style','背景のスタイル')
};
const pick=(words,l)=>words[l]||words.zh;
const locale=l=>['zh','en','ja'].includes(l)?l:'zh';

export function mountPositionMap({form,locale:lang}){
 const l=locale(lang),panel=form?.querySelector('[data-page-panel]');if(!panel||panel.querySelector('.pos-map'))return null;
 const range=key=>form.elements.namedItem(key);
 if(!Object.values(AREAS).flat().every(key=>range(key)?.type==='range'))return null;
 /* the group already says 文字框 / OCR 区域, so its cells keep the short name */
 for(const keys of Object.values(AREAS))keys.forEach((key,i)=>{const label=range(key).closest('.settings-row')?.querySelector('.settings-label');if(label)label.textContent=pick(WORDS.short[i],l);});
 const map=document.createElement('div');map.className='pos-map';
 map.innerHTML=`<div class="pos-screen" role="group" aria-label="${pick(WORDS.map,l)}"><div class="pos-scene" aria-hidden="true" style="background-image:${homeImage()}"><span class="pos-dialog"></span></div>${['ocr','reader'].map(area=>`<div class="pos-rect" data-area="${area}" tabindex="0" aria-label="${pick(WORDS[area],l)}"><span class="pos-tag">${pick(WORDS[area],l)}</span>${['nw','ne','sw','se'].map(h=>`<i class="pos-handle" data-handle="${h}"></i>`).join('')}</div>`).join('')}</div><p class="pos-hint">${pick(WORDS.hint,l)}</p>`;
 /* the picture on the left, the two groups of sliders on its right */
 const pair=panel.querySelector('.sc-pair'),layout=document.createElement('div');layout.className='pos-layout';(pair||panel.firstElementChild)?.before(layout);layout.append(map);if(pair)layout.append(pair);
 const screen=map.querySelector('.pos-screen'),rect=area=>map.querySelector(`.pos-rect[data-area="${area}"]`);
 const value=key=>Number(range(key).value);
 const draw=()=>{for(const [area,[x,y,w,h]] of Object.entries(AREAS)){const box=rect(area);box.style.left=value(x)+'%';box.style.top=value(y)+'%';box.style.width=value(w)+'%';box.style.height=value(h)+'%';}};
 const clamp=(key,v)=>{const r=range(key);return Math.min(Number(r.max),Math.max(Number(r.min),v));};
 const set=(key,v,type='input')=>{const r=range(key),next=String(Number(clamp(key,v).toFixed(2)));if(r.value===next&&type==='input')return;r.value=next;r.dispatchEvent(new Event(type,{bubbles:true}));};
 const focus=area=>{map.dataset.active=area||'';panel.querySelectorAll('.sc-group[data-group]').forEach(g=>g.classList.toggle('pos-active',g.dataset.group===area));};
 /* a box follows its sliders; touching a group's slider marks its box */
 form.addEventListener('input',event=>{const area=Object.keys(AREAS).find(a=>AREAS[a].includes(event.target?.name));if(area)focus(area);draw();});
 form.addEventListener('change',draw);
 panel.querySelectorAll('.sc-group[data-group]').forEach(group=>{group.addEventListener('pointerenter',()=>focus(group.dataset.group));group.addEventListener('focusin',()=>focus(group.dataset.group));});
 /* drag a box to move it, a corner to resize it; the edge across from the corner stays put */
 for(const area of Object.keys(AREAS)){
  const box=rect(area),[kx,ky,kw,kh]=AREAS[area];
  box.addEventListener('pointerdown',event=>{
   if(event.button!==0)return;event.preventDefault();box.focus({preventScroll:true});focus(area);
   const handle=event.target.closest('.pos-handle')?.dataset.handle||'',size=screen.getBoundingClientRect(),start={x:value(kx),y:value(ky),w:value(kw),h:value(kh)},sx=event.clientX,sy=event.clientY;
   box.setPointerCapture?.(event.pointerId);box.dataset.dragging='true';
   const move=e=>{const dx=(e.clientX-sx)/size.width*100,dy=(e.clientY-sy)/size.height*100;
    if(!handle){set(kx,start.x+dx);set(ky,start.y+dy);return;}
    if(handle.includes('e'))set(kw,start.w+dx);
    if(handle.includes('s'))set(kh,start.h+dy);
    if(handle.includes('w')){const w=clamp(kw,start.w-dx);set(kw,w);set(kx,start.x+start.w-w);}
    if(handle.includes('n')){const h=clamp(kh,start.h-dy);set(kh,h);set(ky,start.y+start.h-h);}};
   const end=()=>{box.removeEventListener('pointermove',move);box.removeEventListener('pointerup',end);box.removeEventListener('pointercancel',end);delete box.dataset.dragging;
    for(const key of AREAS[area])set(key,value(key),'change');};
   box.addEventListener('pointermove',move);box.addEventListener('pointerup',end);box.addEventListener('pointercancel',end);
  });
  /* arrow keys move the focused box by 1 %; with Shift they resize it */
  box.addEventListener('keydown',event=>{const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];if(!step)return;event.preventDefault();focus(area);
   if(event.shiftKey){set(kw,value(kw)+step[0],'change');set(kh,value(kh)+step[1],'change');}else{set(kx,value(kx)+step[0],'change');set(ky,value(ky)+step[1],'change');}draw();});
 }
 draw();
 return map;
}

/* 游戏内面板: which slider groups a background style uses; the preview marks the layer a slider changes (settings-preview.js) */
const USES={image:['image','panel'],glass:['glass','panel'],both:['image','glass','panel'],plain:['panel']};
export function mountPanelSurfaces({form,locale:lang}){
 const l=locale(lang);
 for(const panel of form.querySelectorAll('[data-page-panel]')){
  const select=form.elements.namedItem(`surfaces.${panel.dataset.pagePanel}`);if(!select||!panel.contains(select))continue;
  const label=select.closest('.settings-row')?.querySelector('.settings-label');if(label)label.textContent=pick(WORDS.style,l);
  const sync=()=>{const uses=USES[select.value]||USES.image;panel.querySelectorAll('.sc-group[data-group]').forEach(group=>{if(group.dataset.group!=='surface')group.classList.toggle('sc-off',!uses.includes(group.dataset.group));});};
  select.addEventListener('change',sync);sync();
 }
}

/* every 游戏中 page starts with one sentence on what it is for (owner: 「什么东西到底是管什么的根本不知道」) */
const INTRO={
 text:T('游戏里 MeguLit 字幕的样子：显示什么、多大、什么字体，行距、间距和颜色。指着或拖动哪一项，下面的预览就标出它改的地方。','How MeguLit\'s subtitles look in the game: what they show, size, font, spacing and colours. Point at or drag a setting and the preview marks what it changes.','ゲーム中の MeguLit の字幕の見た目：表示内容、大きさ、フォント、間隔、色。項目を指すかドラッグすると、プレビューに変わる部分が示されます。'),
 embedding:T('MeguLit 怎么拿到游戏的台词，以及显示时游戏自己的原文、翻页图标和对话框怎么处理。右边的小画面会跟着开关变化。','How MeguLit gets the game\'s lines, and what happens to the game\'s own text, click icon and dialogue box while it shows them. The small screens follow the switches.','MeguLit がゲームの台詞を取得する方法と、表示中のゲーム自身の原文・クリック待ちアイコン・会話枠の扱い。右の小さな画面がスイッチに合わせて変わります。'),
 position:T('游戏画面上的两块区域：MeguLit 的字幕显示在哪里（文字框），无法 Hook 时从哪里识别文字（OCR 区域）。可以直接在画面里拖。','Two areas of the game screen: where MeguLit shows its subtitles (text area), and where it reads text from when the game can\'t be hooked (OCR area). Drag them right on the picture.','ゲーム画面の 2 つの範囲：MeguLit の字幕を出す場所（字幕領域）と、Hook できないときに文字を読み取る場所（OCR 領域）。画面上で直接ドラッグできます。'),
 panels:T('游戏里 MeguLit 弹出的三种面板的背景和外框。先在上面选面板，再选背景样式，下面只列出这种样式用得到的滑条。','The background and frame of the three panels MeguLit opens in the game. Pick a panel above, then its background style; only the sliders that style uses are listed.','ゲーム中に MeguLit が開く 3 つのパネルの背景と枠。上でパネルを選び、背景のスタイルを選ぶと、そのスタイルで使うスライダーだけが表示されます。'),
 hotkeys:T('在游戏里叫出 MeguLit 各项功能的快捷键。','The shortcuts that call up MeguLit\'s functions in the game.','ゲーム中に MeguLit の機能を呼び出すショートカット。')
};
export function mountPageIntro({content,section,locale:lang}){
 const words=INTRO[section],title=content?.querySelector('.settings-section-title');if(!words||!title||content.querySelector('.sc-page-intro'))return null;
 const p=document.createElement('p');p.className='sc-page-intro';p.textContent=pick(words,locale(lang));title.after(p);return p;
}

/* 读取与显示: small game screens that show what 隐藏游戏原文, the wait-marker switches and 沉浸模式 do, following the switches */
const DEMO={
 game:T('游戏原文','Game text','ゲームの原文'),sub:T('MeguLit 字幕','MeguLit subtitle','MeguLit の字幕'),
 textShown:T('游戏原文：照常显示，会和字幕叠在一起','Game text: still shown, under the subtitle','ゲームの原文：表示されたまま（字幕と重なります）'),textHidden:T('游戏原文：已隐藏，只看 MeguLit 字幕','Game text: hidden, only MeguLit\'s subtitle','ゲームの原文：非表示（MeguLit の字幕だけ）'),
 markerStay:T('翻页图标：留在游戏对话框里','Click icon: stays in the game box','クリック待ちアイコン：ゲームの会話枠のまま'),markerHidden:T('翻页图标：已隐藏','Click icon: hidden','クリック待ちアイコン：非表示'),markerMoved:T('翻页图标：挪到字幕末尾','Click icon: moved to the end of the subtitle','クリック待ちアイコン：字幕の末尾へ移動'),
 talking:T('对话中','In dialogue','会話中'),cg:T('看 CG、过场时','During a CG or cut-scene','CG・演出中'),
 immersionOn:T('对话框一消失，字幕也跟着藏起来','When the dialogue box goes, the subtitle hides too','会話枠が消えると字幕も隠れます'),immersionOff:T('字幕一直留在画面上','The subtitle always stays on screen','字幕は常に画面に残ります')
};
const LINE='黒より黒く、闇より暗き漆黒に';
function screen(image,{gameText=true,marker='stay',box=true,sub=true}={}){
 return `<div class="emb-screen" style="background-image:${image}">${box?`<div class="emb-game"><span class="emb-game-text" ${gameText?'':'data-off'}>${LINE}</span>${marker==='stay'?'<b class="emb-marker">▼</b>':''}</div>`:''}${sub?`<div class="emb-sub"><span>${LINE}</span><small>比黑色更黑，比黑暗更暗的漆黑</small>${marker==='moved'?'<b class="emb-marker">▼</b>':''}</div>`:'<div class="emb-sub" data-off><span>&nbsp;</span></div>'}</div>`;
}
export function mountReadingDemo({form,locale:lang}){
 const l=locale(lang),el=name=>form.elements.namedItem(name);
 const groupOf=name=>el(name)?.closest('.sc-group');
 const hide=groupOf('hookHide'),immersion=groupOf('immersion');if(!hide&&!immersion)return null;
 const image=homeImage(),demos=[];
 const add=(group,draw)=>{if(!group)return;const demo=document.createElement('div');demo.className='emb-demo';demo.setAttribute('aria-hidden','true');group.classList.add('emb-demo-group');group.append(demo);demos.push([demo,draw]);};
 add(hide,demo=>{const gameText=!el('hookHide')?.checked,marker=el('hideWaitMarker')?.checked?'hidden':el('relocateWaitMarker')?.checked?'moved':'stay';
  demo.innerHTML=`${screen(image,{gameText,marker})}<p class="emb-caption"><span>${pick(gameText?DEMO.textShown:DEMO.textHidden,l)}</span><span>${pick(marker==='hidden'?DEMO.markerHidden:marker==='moved'?DEMO.markerMoved:DEMO.markerStay,l)}</span></p>`;
  demo.dataset.state=[gameText?'text':'no-text',marker].join(' ');});
 add(immersion,demo=>{const on=!!el('immersion')?.checked;
  demo.innerHTML=`<div class="emb-pair"><figure>${screen(image,{gameText:false,marker:'moved'})}<figcaption>${pick(DEMO.talking,l)}</figcaption></figure><figure>${screen(image,{box:false,sub:!on})}<figcaption>${pick(DEMO.cg,l)}</figcaption></figure></div><p class="emb-caption"><span>${pick(on?DEMO.immersionOn:DEMO.immersionOff,l)}</span></p>`;
  demo.dataset.state=on?'immersion':'always';});
 const draw=()=>demos.forEach(([demo,fn])=>fn(demo));
 form.addEventListener('change',draw);draw();
 return demos.map(([demo])=>demo);
}
