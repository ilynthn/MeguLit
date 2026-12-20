// SPDX-License-Identifier: GPL-3.0-or-later
import {mountLearningLanguages,learningSummary} from './learning-languages.js';
const words={
 zh:{toggle:'学习模式',on:'开着：启动游戏时读取台词，在原文旁显示注音和译文；单独设置过启动方式的作品按它自己的设置',off:'关着：所有游戏按原样启动，不读取台词，也不显示注音和译文',locked:'请先在设置中关闭「仅使用游戏库」',
 options:'启动选项',choose:'选择启动方式',learn:'带学习启动',play:'只玩游戏',ask:'每次询问',current:'跟随学习模式',default:'当前默认',
 reset:'改成「每次询问」后，下次启动会再问',
 learnHint:'读取台词，显示注音和译文',playHint:'仅启动游戏，关闭伴读和 Anki 联动',askHint:'每次启动前选择，默认跟随学习模式',
 remember:'记住这部作品的选择',edit:'之后可在作品详情右侧的「启动选项」中更改',start:'启动',cancel:'取消',save:'保存',failed:'无法保存启动选项，请重试'},
 en:{toggle:'Learning mode',on:'On: starting a game reads its dialogue and shows furigana and translations beside it; games with their own launch setting follow it',off:'Off: every game starts as it is; no dialogue is read and nothing is shown',locked:'Turn off “Library only” in Settings first',
 options:'Launch options',choose:'Choose how to launch',learn:'Play and learn',play:'Play only',ask:'Ask every time',current:'Follow learning mode',default:'Current default',
 reset:'Choose “Ask every time” to be asked again at the next launch',
 learnHint:'Read dialogue with furigana and translations',playHint:'Start without the reader or Anki integration',askHint:'Ask at launch with the learning mode default selected',
 remember:'Remember my choice for this game',edit:'Change it later under Launch options on the game page',start:'Play',cancel:'Cancel',save:'Save',failed:'Could not save launch options. Please try again'},
 ja:{toggle:'学習モード',on:'オン：ゲームを起動するとセリフを読み取り、原文の横に振り仮名と訳を表示します。起動方法を個別に設定した作品はその設定に従います',off:'オフ：どのゲームもそのまま起動し、セリフの読み取りも表示もしません',locked:'設定で「ライブラリのみ」をオフにしてください',
 options:'起動オプション',choose:'起動方法を選択',learn:'学習モードで起動',play:'ゲームのみ起動',ask:'毎回確認',current:'学習モードに従う',default:'現在の既定値',
 reset:'「毎回確認」に戻すと、次回の起動時にもう一度選べます',
 learnHint:'台詞を読み取り、ふりがなと訳文を表示します',playHint:'読書レイヤーと Anki 連携を使わずに起動します',askHint:'学習モードの設定を初期値にして、起動時に選びます',
 remember:'この作品の選択を記憶する',edit:'作品の詳細画面右側の「起動オプション」で変更できます',start:'起動',cancel:'キャンセル',save:'保存',failed:'起動オプションを保存できませんでした'}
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
function dialogChoice({modal,state,locale,esc,api,id,settings=false}){
 const w=words[locale],selected=settings?state.saved?.mode||'ask':state.mode;
 const row=mode=>`<label class="launch-row">
  <input type="radio" name="mode" value="${mode}" ${mode===selected?'checked':''} ${mode==='learn'&&(state.locked||!settings&&!state.learningMode)?'disabled':''}>
  <span><strong>${w[mode]}</strong>${mode===(state.learningMode?'learn':'play')?`<small>${w.default}</small>`:''}
  <span>${mode==='learn'&&state.locked?w.locked:w[mode+'Hint']}</span></span></label>`;
 const dialog=modal(`<form data-launch-form method="dialog">
  <header><p>${esc(state.title)}</p><h2 id="launch-title">${settings?w.options:w.choose}</h2></header>
  <fieldset aria-labelledby="launch-title">${settings?row('ask'):''}${row('learn')}${row('play')}</fieldset>
  <div data-launch-languages hidden></div>
  ${settings?`<p class="launch-hint">${w.reset}</p>`:`<div class="launch-memory">
   <label><input type="checkbox" name="remember">${w.remember}</label><p class="launch-hint">${w.edit}</p></div>`}
  <div class="dialog-actions"><button type="button" class="secondary" data-cancel>${w.cancel}</button>
  <button type="submit" class="primary mg-btn-primary"><span aria-hidden="true">✦</span>${settings?w.save:w.start}</button></div>
 </form>`);
 dialog.classList.add('launch-options');
 dialog.setAttribute('aria-labelledby','launch-title');
 const form=dialog.querySelector('form'),host=form.querySelector('[data-launch-languages]');
 let controls;
 function mountLanguages(){
  controls?.dispose();
  controls=null;
  host.hidden=true;
  if(form.elements.mode.value==='learn')controls=mountLearningLanguages({host,state,locale,esc,api,id});
 }
 for(const mode of form.querySelectorAll('[name=mode]'))mode.onchange=mountLanguages;
 mountLanguages();
 form.querySelector('[data-cancel]').onclick=()=>dialog.close();
 form.querySelector(':checked')?.focus({preventScroll:true});
 return new Promise(resolve=>{
  let value=null;
  dialog.addEventListener('close',()=>{controls?.dispose();resolve(value);},{once:true});
  form.onsubmit=event=>{
   event.preventDefault();
   value={mode:form.elements.mode.value,...controls?.read(),remember:settings||form.elements.remember.checked};
   dialog.close();
  };
 });
}
export async function chooseLaunch({id,api,modal,locale,esc,force=false,settings=false}){
 if(!settings&&!force){
  const quick=await api('launch_options',{id});
  if(!quick.ask)return quick.saved?.mode===quick.mode?quick.saved:{mode:quick.mode};
 }
 const state=await api('launch_options',{id,includeScripts:true});
 const result=await dialogChoice({modal,state,locale,esc,api,id,settings});
 if(!result)return null;
 const {remember,...choice}=result;
 if(remember){
  const saved=await api('launch_options_save',{id,...choice});
  document.dispatchEvent(new CustomEvent('megulit-launch-options',{detail:{id,saved}}));
 }
 return choice;
}
export function mountLaunchSettings({host,id,api,modal,locale,esc,icon,toast}){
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
  try{await chooseLaunch({id,api,modal,locale,esc,settings:true});}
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
