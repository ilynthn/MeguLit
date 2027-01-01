// SPDX-License-Identifier: GPL-3.0-or-later
import {mountLearningLanguages,learningSummary} from './learning-languages.js';
import {localeChoice} from './game-language.js';
import {discRow,bindDiscRow} from './launch-disc.js';
const words={
 zh:{toggle:'学习模式',on:'开着：启动游戏时读取台词，在原文旁显示注音和译文；单独设置过启动方式的作品按它自己的设置',off:'关着：所有游戏按原样启动，不读取台词，也不显示注音和译文',locked:'请先在设置中关闭「仅使用库」',
 options:'启动选项',choose:'选择启动方式',learn:'带学习启动',play:'只玩游戏',ask:'每次询问',current:'跟随学习模式',default:'当前默认',
 reset:'改成「每次询问」后，下次启动会再问',
 learnHint:'读取台词，显示注音和译文',playHint:'仅启动游戏，关闭伴读和 Anki 联动',askHint:'每次启动前选择，默认跟随学习模式',
 remember:'记住这部作品的选择',edit:'之后可在作品详情右侧的「启动选项」中更改',start:'启动',cancel:'取消',save:'保存',failed:'无法保存启动选项，请重试',
 displayTitle:'这部游戏的台词怎么显示',embed:'替换游戏原文',cover:'用悬浮框盖住游戏对话框',untested:'这部游戏还没验证过。原文没藏住的话，可以换成悬浮框'},
 en:{toggle:'Learning mode',on:'On: starting a game reads its dialogue and shows furigana and translations beside it; games with their own launch setting follow it',off:'Off: every game starts as it is; no dialogue is read and nothing is shown',locked:'Turn off “Library only” in Settings first',
 options:'Launch options',choose:'Choose how to launch',learn:'Play and learn',play:'Play only',ask:'Ask every time',current:'Follow learning mode',default:'Current default',
 reset:'Choose “Ask every time” to be asked again at the next launch',
 learnHint:'Read dialogue with furigana and translations',playHint:'Start without the reader or Anki integration',askHint:'Ask at launch with the learning mode default selected',
 remember:'Remember my choice for this game',edit:'Change it later under Launch options on the game page',start:'Play',cancel:'Cancel',save:'Save',failed:'Could not save launch options. Please try again',
 displayTitle:'How should this game’s dialogue show?',embed:'Replace the game’s text',cover:'Show a floating box over the game’s dialogue box',untested:'This game hasn’t been checked yet. If its own text still shows, switch to the floating box'},
 ja:{toggle:'学習モード',on:'オン：ゲームを起動するとセリフを読み取り、原文の横に振り仮名と訳を表示します。起動方法を個別に設定した作品はその設定に従います',off:'オフ：どのゲームもそのまま起動し、セリフの読み取りも表示もしません',locked:'設定で「ライブラリのみ」をオフにしてください',
 options:'起動オプション',choose:'起動方法を選択',learn:'学習モードで起動',play:'ゲームのみ起動',ask:'毎回確認',current:'学習モードに従う',default:'現在の既定値',
 reset:'「毎回確認」に戻すと、次回の起動時にもう一度選べます',
 learnHint:'台詞を読み取り、ふりがなと訳文を表示します',playHint:'読書レイヤーと Anki 連携を使わずに起動します',askHint:'学習モードの設定を初期値にして、起動時に選びます',
 remember:'この作品の選択を記憶する',edit:'作品の詳細画面右側の「起動オプション」で変更できます',start:'起動',cancel:'キャンセル',save:'保存',failed:'起動オプションを保存できませんでした',
 displayTitle:'この作品のセリフの出し方',embed:'ゲームの原文を置き換える',cover:'フローティング枠を会話枠に重ねる',untested:'この作品はまだ確かめていません。原文が残って見えるときは、フローティング枠に切り替えてください'}
};
export function showLearningMode(state,locale){
 const b=document.querySelector('[data-learning-mode]'),w=words[locale],enabled=state?.learningMode!==false;
 if(!b)return;
 b.checked=enabled;
 b.setAttribute('aria-checked',String(enabled));
 b.disabled=!!state?.locked;
 /* 12-19 owner (「完全不知道这个开关是干什么的」): the current state's effect first, then the other one (services/launch-options.cjs: off starts every game play-only, saved per-game choices count only while on) */
 b.closest('label').title=state?.locked?w.locked:(enabled?[w.on,w.off]:[w.off,w.on]).join('\n');
}
export function mountLearningMode({host,state,locale,change}){
 const label=document.createElement('label'),w=words[locale];
 label.className='learning-mode';
 label.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/></svg><span>${w.toggle}</span>
  <input class="switch" type="checkbox" role="switch" data-learning-mode aria-label="${w.toggle}">`;
 // The whole label is interactive, including the compact icon in the draggable title bar.
 label.onmousedown=label.ondblclick=event=>event.stopPropagation();
 host.prepend(label);
 const b=label.querySelector('input');
 showLearningMode(state,locale);
 b.onchange=async()=>{
  const next=b.checked;
  // Only show a change confirmed by showLearningMode, even if a launch is already in progress.
  b.checked=!next;
  if(b.hasAttribute('aria-busy'))return;
  b.setAttribute('aria-busy','true');
  try{await change(next);}
  finally{b.removeAttribute('aria-busy');}
 };
}
/* 2026-12-22 (owner: 「不如启动的时候给个选择是开遮盖框还是原文替换」) how this game's dialogue is shown: replace the game's text, or
   cover its dialogue box with the reader frame (services/launch-display.cjs keeps it with the work, the same switch Alt+T turns).
   Asked once, the first time the game starts with learning; 启动选项 on its page changes it. Replacing is the product's default
   and is picked beforehand, so 启动 works at once (12-26: with nothing picked the button did nothing and the game seemed unable to start);
   the frame is only ever turned on by the user. When the library says embedding is not known to work here (embed-status.js), one line
   says what to do if the original still shows. */
const embedReady=kind=>kind==='verified'||kind==='supported';
function displayRows(w,display,embed,value=display.value){
 const doubt=!!embed&&!embedReady(embed);
 return `<fieldset data-launch-display aria-label="${w.displayTitle}">${['embed','cover'].map(v=>`<label class="launch-row">
  <input type="radio" name="display" value="${v}" ${v===value?'checked':''}><span><strong>${w[v]}</strong></span></label>`).join('')}
  ${doubt?`<p class="launch-hint">${w.untested}</p>`:''}</fieldset>`;
}
/* the question alone, when this launch needs no other choice */
function displayChoice({modal,locale,esc,title,display,embed}){
 const w=words[locale],dialog=modal(`<form data-launch-form data-launch-display-only method="dialog">
  <header><p>${esc(title||'')}</p><h2 id="launch-display-title">${w.displayTitle}</h2></header>
  ${displayRows(w,display,embed,display.value||'embed')}
  <p class="launch-hint">${w.edit}</p>
  <div class="dialog-actions"><button type="button" class="secondary" data-cancel>${w.cancel}</button>
  <button type="submit" class="primary mg-btn-primary"><span aria-hidden="true">✦</span>${w.start}</button></div>
 </form>`);
 dialog.classList.add('launch-options');
 dialog.setAttribute('aria-labelledby','launch-display-title');
 const form=dialog.querySelector('form');
 form.querySelector('[data-cancel]').onclick=()=>dialog.close();
 form.querySelector('[name=display]:checked')?.focus({preventScroll:true});
 return new Promise(resolve=>{
  let value=null;
  dialog.addEventListener('close',()=>resolve(value),{once:true});
  form.onsubmit=event=>{event.preventDefault();value=form.elements.display.value||null;dialog.close();};
 });
}
/* 2026-12-31 (user: 「游戏不能转日区启动了吗，找不到这个选项」): the Japanese-locale switch sat only at the end of the gear menu. It is about how
   the game starts, so 启动选项 has it too; both write the same setting */
function localeRow(locale,on){
 const {label,hint}=localeChoice(locale);
 return `<label class="launch-row"><input type="checkbox" name="japanese" ${on?'checked':''}><span><strong>${label}</strong><span>${hint}</span></span></label>`;
}
function dialogChoice({modal,state,locale,esc,api,invoke,id,settings=false,display=null,embed=''}){
 const w=words[locale],selected=settings?state.saved?.mode||'ask':state.mode;
 const row=mode=>`<label class="launch-row">
  <input type="radio" name="mode" value="${mode}" ${mode===selected?'checked':''} ${mode==='learn'&&(state.locked||!settings&&!state.learningMode)?'disabled':''}>
  <span><strong>${w[mode]}</strong>${mode===(state.learningMode?'learn':'play')?`<small>${w.default}</small>`:''}
  <span>${mode==='learn'&&state.locked?w.locked:w[mode+'Hint']}</span></span></label>`;
 const dialog=modal(`<form data-launch-form method="dialog">
  <header><p>${esc(state.title)}</p><h2 id="launch-title">${settings?w.options:w.choose}</h2></header>
  <fieldset aria-labelledby="launch-title">${settings?row('ask'):''}${row('learn')}${row('play')}</fieldset>
  ${display&&(settings?display.available:display.ask)?displayRows(w,display,embed,display.value||(settings?'':'embed')):''}
  ${settings?localeRow(locale,state.japanese):''}
  ${settings&&invoke?discRow(locale):''}
  <div data-launch-languages hidden></div>
  ${settings?`<p class="launch-hint">${w.reset}</p>`:`<div class="launch-memory">
   <label><input type="checkbox" name="remember">${w.remember}</label><p class="launch-hint">${w.edit}</p></div>`}
  <div class="dialog-actions"><button type="button" class="secondary" data-cancel>${w.cancel}</button>
  <button type="submit" class="primary mg-btn-primary"><span aria-hidden="true">✦</span>${settings?w.save:w.start}</button></div>
 </form>`);
 dialog.classList.add('launch-options');
 dialog.setAttribute('aria-labelledby','launch-title');
 const form=dialog.querySelector('form'),host=form.querySelector('[data-launch-languages]');
 const discHost=form.querySelector('[data-launch-disc]'),disc=discHost&&bindDiscRow({host:discHost,disc:state.disc,api,invoke,locale});
 let controls;
 function mountLanguages(){
  controls?.dispose();
  controls=null;
  host.hidden=true;
  if(form.elements.mode.value==='learn')controls=mountLearningLanguages({host,state,locale,esc,api,id});
 }
 /* at a launch the display question belongs to learning only; in 启动选项 it stays to change
    whatever the launch mode, since a play-only work may still be played with learning later */
 const pick=form.querySelector('[data-launch-display]');
 const syncDisplay=()=>{if(pick)pick.hidden=!settings&&form.elements.mode.value==='play';};
 for(const mode of form.querySelectorAll('[name=mode]'))mode.onchange=()=>{mountLanguages();syncDisplay();};
 mountLanguages();syncDisplay();
 form.querySelector('[data-cancel]').onclick=()=>dialog.close();
 form.querySelector(':checked')?.focus({preventScroll:true});
 return new Promise(resolve=>{
  let value=null;
  dialog.addEventListener('close',()=>{controls?.dispose();resolve(value);},{once:true});
  form.onsubmit=event=>{
   event.preventDefault();
   value={mode:form.elements.mode.value,...controls?.read(),remember:settings||form.elements.remember.checked,...(settings?{japanese:form.elements.japanese.checked,disc:disc?.read()}:{}),display:pick&&!pick.hidden&&form.elements.display.value||''};
   dialog.close();
  };
 });
}
/* embed: this game's embed-status kind (verified, supported, pending, …), '' when the caller does not know it */
export async function chooseLaunch({id,api,invoke,modal,locale,esc,force=false,settings=false,embed=''}){
 /* an unreadable answer stops the launch with its reason (launch-feedback.js): a first learning launch never goes on unasked */
 const displayState=()=>api('launch_display',{id});
 if(!settings&&!force){
  const quick=await api('launch_options',{id});
  if(!quick.ask){
   const choice=quick.saved?.mode===quick.mode?quick.saved:{mode:quick.mode};
   if(choice.mode!=='learn')return choice;
   const display=await displayState();
   if(!display?.ask)return choice;
   const picked=await displayChoice({modal,locale,esc,title:quick.title,display,embed});
   if(!picked)return null;
   await api('launch_display_save',{id,display:picked});
   return choice;
  }
 }
 /* only learning needs the display: an unreadable answer stops a learning start once the user picks it, never a play-only one */
 const [state,display]=await Promise.all([api('launch_options',{id,includeScripts:true}),displayState().then(value=>({value}),error=>({error}))]);
 const result=await dialogChoice({modal,state,locale,esc,api,invoke,id,settings,display:display.value,embed});
 if(!result)return null;
 const {remember,display:picked,japanese,disc,...choice}=result;
 if(display.error&&!settings&&choice.mode==='learn')throw display.error;
 if(picked&&picked!==display.value?.value)await api('launch_display_save',{id,display:picked});
 if(settings&&japanese!==!!state.japanese){
  const on=(await api('game_locale_mode',{id,japanese})).japanese===true;
  for(const box of document.querySelectorAll('[data-locale]'))box.checked=on;
 }
 if(disc!==undefined)await api('launch_disc_save',{id,image:disc});
 if(remember){
  const saved=await api('launch_options_save',{id,...choice});
  document.dispatchEvent(new CustomEvent('megulit-launch-options',{detail:{id,saved}}));
 }
 return choice;
}
export function mountLaunchSettings({host,id,api,invoke,modal,locale,esc,icon,toast,embed=''}){
 const w=words[locale],b=document.createElement('button');
 b.type='button';b.dataset.launchSettings='';b.setAttribute('aria-haspopup','dialog');
 b.innerHTML=`${icon('settings')}<span>${w.options}</span><small></small>`;
 host.prepend(b);
 let revision=0;
 const paint=state=>{
  if(!b.isConnected||!state)return;
  b.querySelector('small').textContent=learningSummary(state,locale)||(state.locked?w.play:state.saved?w[state.saved.mode]:state.ask?w.ask:w.current);
 };
 api('launch_options',{id}).then(state=>{if(!revision)paint(state);}).catch(()=>{});
 b.onclick=async()=>{
  try{await chooseLaunch({id,api,invoke,modal,locale,esc,settings:true,embed});}
  catch{toast(w.failed);}
 };
 const changed=e=>{if(e.detail.id===id){revision++;paint(e.detail.saved);}};
 document.addEventListener('megulit-launch-options',changed);
 return ()=>document.removeEventListener('megulit-launch-options',changed);
}
export function mountLaunchMenu(host,{button,id,locale,onLaunch,icon}){
 const more=document.createElement('button');
 more.type='button';more.dataset.launchMenu='';
 more.title=words[locale].choose;more.setAttribute('aria-label',more.title);more.setAttribute('aria-haspopup','dialog');
 more.innerHTML=icon('play')+words[locale].choose;more.disabled=button.disabled;
 more.onclick=()=>onLaunch(id,button,true);
 host.prepend(more);
}
