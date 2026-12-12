/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 the reader's level-up note. The service (reader.cjs xpCheck) calls bridge.xpMoment when the unified level rises
   while a game is being read. Game first: the note sits in the top-right corner, takes no focus, is a pass region in
   interaction.js (painted, every click goes to the game), fades in once and out after about 3 s, and is never redrawn while
   shown, so it cannot flicker. A class change (Lv.20 with no element yet) only changes the words. Settings can turn it off
   (reader|xp_level_note, checked in the service). */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else try{api.install(root);}catch(error){console.error('xp-note',error);}})(typeof window==='object'?window:this,function(){
 'use strict';
 const W={zh:{up:'升级',cls:'可以转职了',hint:'在主界面「个人主页」选择元素',xp:'经验'},en:{up:'Level up',cls:'Class change ready',hint:'Choose an element on your profile',xp:'XP'},ja:{up:'レベルアップ',cls:'転職できます',hint:'プロフィールで属性を選べます',xp:'経験値'}};
 const SHOW_MS=3000,FADE_MS=400;
 function words(lang){return W[lang]||W.zh;}
 function text(p,lang){const w=words(lang),lv=Math.max(1,Math.floor(Number(p?.level)||1)),rank=String(p?.rank||'').slice(0,24);return {title:p?.classUp?w.cls:w.up,line:'Lv.'+lv+(rank?' '+rank:''),sub:p?.classUp?w.hint:''};}
 function install(win){
  const doc=win.document;let node=null,timer=0,queued=null;
  function style(){if(doc.getElementById('megulit-xp-note-style'))return;const s=doc.createElement('style');s.id='megulit-xp-note-style';s.textContent='.megulit-xp-note{position:fixed;top:14px;right:16px;z-index:2147483000;pointer-events:none;user-select:none;display:grid;gap:2px;min-width:132px;max-width:240px;padding:9px 14px 10px;border-radius:12px;background:rgba(24,18,16,.78);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 6px 20px rgba(0,0,0,.28);color:#f6eee4;font:500 12px/1.35 system-ui,"Microsoft YaHei UI","Yu Gothic UI",sans-serif;opacity:0;transform:translateY(-4px);transition:opacity '+FADE_MS+'ms ease,transform '+FADE_MS+'ms ease}.megulit-xp-note[data-on]{opacity:1;transform:none}.megulit-xp-note b{font-size:11px;letter-spacing:.08em;color:#e9c98f;font-weight:600}.megulit-xp-note span{font-size:15px;font-weight:600}.megulit-xp-note small{font-size:11px;opacity:.72}.megulit-xp-note[data-class] b{color:#ffb38a}@media (prefers-reduced-motion:reduce){.megulit-xp-note{transition:none;transform:none}}';(doc.head||doc.documentElement).appendChild(s);}
  function hide(){if(!node)return;const n=node;n.removeAttribute('data-on');timer=win.setTimeout(()=>{n.remove();if(node===n)node=null;win.__megulitHitRegionsRefresh?.();if(queued){const q=queued;queued=null;show(q);}},FADE_MS);}
  function show(p){
   if(node){queued=p;return;}
   style();const lang=win.__megulitI18n?.get?.()||'zh',t=text(p,lang);
   node=doc.createElement('div');node.className='megulit-xp-note';node.setAttribute('aria-hidden','true');if(p?.classUp)node.setAttribute('data-class','');
   for(const [tag,value] of [['b',t.title],['span',t.line],['small',t.sub]])if(value){const e=doc.createElement(tag);e.textContent=value;node.appendChild(e);}
   (doc.body||doc.documentElement).appendChild(node);win.__megulitHitRegionsRefresh?.();
   win.requestAnimationFrame(()=>{node?.setAttribute('data-on','');});
   win.clearTimeout(timer);timer=win.setTimeout(hide,SHOW_MS);
  }
  const bridge=win.__megulitChinese||(win.__megulitChinese={});bridge.xpMoment=p=>{try{show(p||{});}catch(error){console.error('xp-note',error);}};
 }
 return {install,text,words,SHOW_MS};
});
