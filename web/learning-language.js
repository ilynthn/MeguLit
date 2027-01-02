// SPDX-License-Identifier: GPL-3.0-or-later
/* 学习 → 单词 / 句子 / 学习统计 / 本地复习: one language at a time. The switch is there only when something was saved, looked up or read in
   more than one; the three pages share the choice, and it is kept on this PC. */
const KEY='megulit-learning-language',LABEL={zh:'学习的语言',en:'Language',ja:'学習する言語'};
export const keptLanguage=()=>{try{return localStorage.getItem(KEY)||'';}catch{return '';}};
export const languageName=(code,locale)=>{try{return new Intl.DisplayNames(locale,{type:'language'}).of(code)||code;}catch{return code;}};
/* → {language, bar}: '' and null while there is nothing to choose between */
export async function languageSwitch({api,locale='zh',onChange}){
 let list=[];try{list=await api('learning_languages');}catch{}
 if(!Array.isArray(list)||list.length<2)return {language:'',bar:null};
 const saved=keptLanguage(),language=list.some(one=>one.language===saved)?saved:list[0].language;
 const bar=document.createElement('div');bar.className='learning-language mg-subnav-track is-minor';bar.setAttribute('role','group');bar.setAttribute('aria-label',LABEL[locale]||LABEL.zh);
 for(const one of list){
  const button=document.createElement('button');button.type='button';button.dataset.language=one.language;button.textContent=languageName(one.language,locale);
  button.setAttribute('aria-pressed',String(one.language===language));
  button.addEventListener('click',()=>{if(one.language===language)return;try{localStorage.setItem(KEY,one.language);}catch{}onChange?.(one.language);});
  bar.append(button);
 }
 return {language,bar};
}
