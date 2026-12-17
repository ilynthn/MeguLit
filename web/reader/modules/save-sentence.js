// SPDX-License-Identifier: GPL-3.0-or-later
// 收藏句子: the shared save path for the drag-selection lookup card (v4.js adds the button there). It saves the whole
// line the selection sits in, that line's translation, and the game the reader is attached to (decided by the
// service). Same on every engine and in both layouts: the line is the one the reader drew (.sentence-text).
// Every Anki card also keeps its line (source auto); the service does that and v4.js shows the hint via markSaved.
(function installSaveSentence(){
 'use strict';
 const b=window.__megulitChinese;if(!b){setTimeout(installSaveSentence,200);return;}if(b.saveSentenceInstalled)return;b.saveSentenceInstalled=true;
 const T={
  zh:{save:'☆ 收藏句子',saved:'★ 已收藏',savedTitle:'已收藏到 学习 → 句子，点击取消',saveTitle:'把这一整句和译文收藏到 学习 → 句子',removed:'已取消收藏',failed:'收藏失败：',also:'已同时收藏句子'},
  ja:{save:'☆ 文を保存',saved:'★ 保存済み',savedTitle:'学習 → 文 に保存済み。クリックで解除',saveTitle:'この文と訳文を 学習 → 文 に保存',removed:'保存を解除しました',failed:'保存に失敗しました：',also:'文も保存しました'},
  en:{save:'☆ Save sentence',saved:'★ Saved',savedTitle:'Saved to Learning → Sentences; click to remove',saveTitle:'Save this whole line and its translation to Learning → Sentences',removed:'Removed',failed:'Could not save: ',also:'Sentence saved too'}
 };
 const t=()=>T[window.__megulitI18n?.get?.()]||T.zh;
 const known=new Map(),waiting=new Map(),MAX_STATES=512;
 function remember(text,saved){
  known.delete(text);known.set(text,saved);
  if(known.size>MAX_STATES)known.delete(known.keys().next().value);
 }
 function release(text,p){
  const list=waiting.get(text),index=list?.indexOf(p)??-1;
  if(index<0)return;
  clearTimeout(p.timer);list.splice(index,1);
  if(!list.length)waiting.delete(text);
 }
 function plain(node){const chars=node.querySelectorAll('.char-token');if(chars.length)return Array.from(chars,c=>c.textContent).join('').trim();const copy=node.cloneNode(true);for(const r of copy.querySelectorAll('rt,rp'))r.remove();return copy.textContent.trim();}
 function translationNear(node){let p=node.parentElement;for(let i=0;p&&i<4;i++,p=p.parentElement){const out=p.querySelector('.megulit-cn-output');if(out){if(['pending','error'].includes(out.dataset.state)||out.hidden)return '';const v=out.textContent.trim();return v==='翻译中…'?'':v;}}return '';}
 /* the translation drawn beside the line whose text is `text` */
 function translationOf(text){const want=String(text||'').replace(/\s+/g,'');for(const node of document.querySelectorAll('.sentence-text'))if(plain(node).replace(/\s+/g,'')===want)return translationNear(node);return '';}
 function request(type,text,translation,studyLine){
  text=String(text||'').trim();if(!text)return Promise.reject(Error('INVALID_SENTENCE'));
  return new Promise((resolve,reject)=>{
   const list=waiting.get(text)||[],p={resolve,reject};
   list.push(p);waiting.set(text,list);
   p.timer=setTimeout(()=>{release(text,p);reject(Error('TIMEOUT'));},10000);
   try{window.__megulitTranslateRequest(JSON.stringify({type,text,translation:translation??translationOf(text),...(studyLine&&{studyLine})}));}
   catch(error){release(text,p);reject(error);}
  });
 }
 b.sentenceState=(text,saved,error,created)=>{
  text=String(text).trim();
  const p=waiting.get(text)?.[0];if(p)release(text,p);
  if(error){p?.reject(Error(error));return;}
  remember(text,!!saved);p?.resolve({saved:!!saved,created:!!created});
  for(const f of listeners)try{f(text);}catch{}
 };
 const listeners=new Set();
 const api={
  t,translationOf,
  isSaved:text=>known.get(String(text||'').trim()),
  state:text=>request('sentenceState',text,''),
  save:(text,translation,studyLine)=>request('sentenceSave',text,translation,studyLine),
  remove:text=>request('sentenceDelete',text,''),
  markSaved:text=>{remember(String(text||'').trim(),true);for(const f of listeners)try{f(text);}catch{}},
  onChange:f=>{listeners.add(f);return()=>listeners.delete(f);}
 };
 b.savedSentences=api;
 /* the main app deleted one from 学习 → 句子 */
 addEventListener('megulit-sentences-changed',()=>{known.clear();for(const f of listeners)try{f('');}catch{}});
})();
