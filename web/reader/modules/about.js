// SPDX-License-Identifier: GPL-3.0-or-later
// About dialog: MeguLit's own card with its links, then a credits roll read from web/credits.json (add names there, not here).
(function installAbout(){
 'use strict';
 if(window.__megulitAbout)return;
 if(!document.documentElement||!document.body){document.addEventListener('DOMContentLoaded',installAbout,{once:true});return;}
 window.__megulitAbout=true;
 const T={
  zh:{date:'2026年10月26日',title:'MeguLit',credit:'Galgame 阅读与日语学习工具',version:'版本',tome:'MeguLit',megulitBy:'魚魚棟',megulitDesc:'Galgame 阅读层与覆盖翻译、原文隐藏、自动注音、点读查词、AI 讲解与义项归纳、Anki 制卡、语音朗读、游戏原版字体导入和多种翻译引擎',license:'均以 GPL-3.0 许可发布',bili:'bilibili',qqQR:'二维码',thanks:'特别鸣谢',rollLabel:'致谢名单，悬停暂停，滚轮翻看'},
  en:{date:'Oct 26, 2026',title:'MeguLit',credit:'A visual novel reader and Japanese study tool',version:'Version',tome:'MeguLit',megulitBy:'魚魚棟',megulitDesc:'Reader overlay and translation for visual novels, original-text hiding, auto furigana, click lookups, AI explanations and sense summaries, Anki cards, text-to-speech, game font import and many translation engines',license:'All released under GPL-3.0',bili:'bilibili',qqQR:'QR code',thanks:'With thanks to',rollLabel:'Credits. Hover to pause, scroll to browse'},
  ja:{date:'2026年10月26日',title:'MeguLit',credit:'ギャルゲー読書・日本語学習ツール',version:'バージョン',tome:'MeguLit',megulitBy:'魚魚棟',megulitDesc:'ギャルゲー用の読書レイヤーと翻訳オーバーレイ、原文隠し、自動ふりがな、クリック辞書、AI 解説・語義まとめ、Anki カード作成、読み上げ、ゲームフォント取り込み、多数の翻訳エンジン',license:'すべて GPL-3.0 で公開',bili:'bilibili',qqQR:'QR コード',thanks:'スペシャルサンクス',rollLabel:'クレジット。ホバーで一時停止、ホイールでスクロール'}
 };
 const open=url=>{try{const inv=window.__TAURI_INTERNALS__?.invoke;if(inv){inv('plugin:opener|open_url',{url}).catch(()=>navigator.clipboard?.writeText(url));return;}}catch{}try{navigator.clipboard.writeText(url);}catch{}};
 const style=document.createElement('style');style.textContent=`
 .about-modal.megulit-about-modal{width:min(620px,calc(100vw - 32px))!important;max-width:none!important}
 .about-modal.megulit-about-modal .about-links{display:none!important}
 .about-modal.megulit-about-modal .about-logo{display:none!important}
 .about-modal.megulit-about-modal .about-body{display:block!important}
 .megulit-credits{display:flex;flex-direction:column;gap:10px;margin-top:4px}
 .megulit-credit{padding:12px 14px;border-radius:12px;border:1px solid color-mix(in srgb,var(--theme-text,#eee) 10%,transparent);background:color-mix(in srgb,var(--theme-text,#eee) 3%,transparent)}
 .megulit-credit.main{border-color:color-mix(in srgb,var(--theme-primary,#e0495a) 45%,transparent);background:color-mix(in srgb,var(--theme-primary,#e0495a) 7%,transparent)}
 .megulit-credit-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
 .megulit-credit-head b{font-size:14.5px}
 .megulit-credit-head span{font-size:12px;color:var(--theme-textSecondary,#999)}
 .megulit-credit-head span strong{color:var(--theme-text,#eee)}
 .about-modal.megulit-about-modal .credit{display:none!important}
 .megulit-credit{text-align:left}
 .megulit-about-page{max-width:640px;padding:6px 0 48px}
 .megulit-about-page h2{margin:0 0 10px;font-size:24px;font-weight:800;color:var(--theme-text,#eee)}
 .megulit-about-version{display:flex;align-items:baseline;gap:10px;margin-bottom:18px;color:var(--theme-textSecondary,#999);font-size:12.5px}
 .megulit-about-version b{font-size:20px;color:var(--theme-text,#eee)}
 .megulit-credit p{margin:5px 0 8px;font-size:12px;line-height:1.6;color:var(--theme-textSecondary,#aaa)}
 .megulit-credit-links{display:flex;gap:14px;flex-wrap:wrap}
 .megulit-credit-links button{all:unset;cursor:pointer;font-size:12.5px;font-weight:600;color:var(--megulit-picture-accent,var(--theme-primary,#e0495a))}
 .megulit-credit-links button:hover{text-decoration:underline}
 .megulit-roll-label{margin:14px 0 0;font-size:11px;font-weight:600;letter-spacing:.16em;text-align:center;color:var(--megulit-gold,#d6b46a)}
 .megulit-roll{position:relative;height:240px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;outline:none;text-align:center;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 16%,#000 84%,transparent 100%);mask-image:linear-gradient(to bottom,transparent 0,#000 16%,#000 84%,transparent 100%)}
 .megulit-roll::-webkit-scrollbar{display:none}
 .megulit-roll:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,var(--theme-primary,#e0495a) 55%,transparent);border-radius:10px}
 .megulit-roll-track{padding:150px 12px 170px}
 .megulit-roll-group{margin:0 0 30px}
 .megulit-roll-head{margin:0 0 12px;font-size:11.5px;font-weight:600;letter-spacing:.14em;color:var(--megulit-gold,#d6b46a)}
 .megulit-roll-item{margin:0 0 10px;line-height:1.45}
 .megulit-roll-item b{display:block;font-family:'Noto Serif JP',serif;font-size:14px;font-weight:600;color:var(--theme-text,#eee);overflow-wrap:anywhere}
 .megulit-roll-item span{display:block;margin-top:1px;font-size:11.5px;color:var(--theme-textSecondary,#999);overflow-wrap:anywhere}
 .megulit-roll.static{height:auto;overflow:visible;-webkit-mask-image:none;mask-image:none;text-align:left}
 .megulit-roll.static .megulit-roll-track{padding:4px 0 0}
 .megulit-roll.static .megulit-roll-group{margin:0 0 18px}
 .megulit-roll.static .megulit-roll-item{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;margin:0 0 6px}
 .megulit-roll.static .megulit-roll-item b{display:inline;font-size:13px}
 .megulit-roll.static .megulit-roll-item span{display:inline;margin:0}
 .megulit-roll-label{text-align:center}
 .megulit-roll-label:has(+.megulit-roll.static){text-align:left}
 .megulit-qq{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin-top:10px;padding-top:9px;border-top:1px solid color-mix(in srgb,var(--theme-text,#eee) 8%,transparent);font-size:12.5px}
 .megulit-qq[hidden]{display:none}
 .megulit-qq-label{color:var(--theme-textSecondary,#999)}
 .megulit-qq-no{font-size:13.5px;font-weight:600;letter-spacing:.04em;font-variant-numeric:tabular-nums;color:var(--theme-text,#eee)}
 .megulit-qq button{all:unset;cursor:pointer;font-size:12.5px;font-weight:600;color:var(--megulit-picture-accent,var(--theme-primary,#e0495a))}
 .megulit-qq button:hover{text-decoration:underline}
 .megulit-qq button:focus-visible{outline:2px solid currentColor;outline-offset:2px;border-radius:3px}
 .megulit-qq-state{font-size:12px;color:var(--theme-textSecondary,#999)}.megulit-qq-state:empty{display:none}
 .megulit-credit-note{font-size:11px;color:var(--theme-textSecondary,#888);margin-top:2px}`;
 (document.head||document.documentElement).appendChild(style);
 function card(main,name,by,desc,links,note){const c=document.createElement('div');c.className='megulit-credit'+(main?' main':'');const head=document.createElement('div');head.className='megulit-credit-head';const b=document.createElement('b');b.textContent=name;const s=document.createElement('span');s.append('by ');const st=document.createElement('strong');st.textContent=by;s.append(st);head.append(b,s);const p=document.createElement('p');p.textContent=desc;const l=document.createElement('div');l.className='megulit-credit-links';for(const [label,url] of links){const btn=document.createElement('button');btn.type='button';btn.textContent=label;btn.title=url;btn.onclick=()=>open(url);l.append(btn);}c.append(head,p);if(note){const n=document.createElement('small');n.className='megulit-credit-based';n.textContent=note;c.append(n);}c.append(l);return c;}
 function decorate(modal){
  const lang=window.__megulitI18n?.get?.()||'zh',t=T[lang]||T.zh;
  if(modal.dataset.megulitAboutLang===lang)return;modal.dataset.megulitAboutLang=lang;modal.classList.add('megulit-about-modal');
  const h=modal.querySelector('.modal-title');if(h)h.textContent=t.title;
  const credit=modal.querySelector('.credit');if(credit)credit.textContent=t.credit;
  const label=modal.querySelector('.version-label');if(label)label.textContent=t.version;
  // Show MeguLit's own version; keep the original version and date before hiding the labels.
  const value=modal.querySelector('.version-value'),date=modal.querySelector('.version-date');
  if(value&&!modal.dataset.originalVersion){modal.dataset.originalVersion=value.textContent.trim();modal.dataset.originalDate=(date?.textContent||'').trim();}
  for(const node of [label,value,date])if(node){node.textContent='';node.hidden=true;}
  if(modal.dataset.originalVersion)try{localStorage.setItem('megulit-version',JSON.stringify([modal.dataset.originalVersion,modal.dataset.originalDate||'']));}catch{}
  modal.querySelector('.megulit-credits')?.remove();
  (modal.querySelector('.about-info')||modal.querySelector('.about-body')||modal).append(credits(t));
 }
 /* Credits roll: the list (web/credits.json) and its motion come from web/credits-roll.js, shared with the main About
    page; this page draws the rows (name, then author · note) and never links them. */
 let roller=null;
 const credRoll=()=>roller||(roller=import('/credits-roll.js').catch(()=>{roller=null;return null;}));
 function fillRoll(track,data,lang,pick){
  track.replaceChildren();
  for(const g of data.groups||[]){const items=(g.items||[]).filter(i=>i&&pick(i.name,lang));if(!items.length)continue;
   const sec=document.createElement('section');sec.className='megulit-roll-group';sec.dataset.group=String(g.id||'');
   const h=document.createElement('div');h.className='megulit-roll-head';h.textContent=pick(g.title,lang);sec.append(h);
   for(const i of items){const row=document.createElement('div');row.className='megulit-roll-item';const n=document.createElement('b');n.textContent=pick(i.name,lang);row.append(n);
    const sub=[i.by,pick(i.note,lang)].filter(Boolean).join(' · ');if(sub){const s=document.createElement('span');s.textContent=sub;row.append(s);}sec.append(row);}
   track.append(sec);}
 }
 /* QQ 交流群 in MeguLit's own entry (owner 2026-11-29: 在关于页的我那个介绍里面 加入个qq群群号复制和展示二维码功能 /
    我说的是alt+t): the number with 复制, and 二维码 opening the home capsule's card (web/qq-group.js, web/qq-group.css). The
    card leaves the panel for a fixed layer (.megulit-qq-pop, a hit region like .mg-select-pop) so the panel's scrolling cannot
    cut it, and is placed inside the game window: under the button, else above it, shrunk when the window is too small. */
 let qqMod=null;
 const qqLoad=()=>qqMod||(qqMod=import('/qq-group.js').then(m=>{if(!document.querySelector('link[data-megulit-qq]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/qq-group.css';l.dataset.megulitQq='';document.head.append(l);}return m;}).catch(()=>{qqMod=null;return null;}));
 const qqEsc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const qqApi=async(action,params)=>{const inv=window.__TAURI_INTERNALS__?.invoke;if(!inv)return {opened:false};return inv('service',{request:{action,...params}});};
 function qqPlace(card,btn){const pop=card.parentElement,m=8,g=8,vw=innerWidth,vh=innerHeight;pop.style.transform='';
  const w=card.offsetWidth,h=card.offsetHeight,k=Math.min(1,(vw-2*m)/w,(vh-2*m)/h),W=w*k,H=h*k,b=btn.getBoundingClientRect();
  const clampX=x=>Math.max(m,Math.min(vw-m-W,x)),clampY=y=>Math.max(m,Math.min(vh-m-H,y));
  /* under the button, else above it, else beside it (left, then right), else in the middle of the window */
  let x=clampX(b.left+b.width/2-W/2),y;
  if(b.bottom+g+H<=vh-m)y=b.bottom+g;else if(b.top-g-H>=m)y=b.top-g-H;
  else if(b.left-g-W>=m){x=b.left-g-W;y=clampY(b.top+b.height/2-H/2);}else if(b.right+g+W<=vw-m){x=b.right+g;y=clampY(b.top+b.height/2-H/2);}
  else{x=(vw-W)/2;y=(vh-H)/2;}
  pop.style.left=Math.round(x)+'px';pop.style.top=Math.round(y)+'px';pop.style.transform=k<1?'scale('+k+')':'';}
 function qqRow(t){
  const lang=window.__megulitI18n?.get?.()||'zh',row=document.createElement('div');row.className='megulit-qq';row.dataset.noI18n='';row.hidden=true;
  /* the panel may be put on the page a little after it is built: wait for the row to be on the page (a few seconds at most) */
  const attached=()=>new Promise(r=>{let n=0;const k=()=>{if(row.isConnected)r(true);else if(++n>300)r(false);else requestAnimationFrame(k);};k();});
  qqLoad().then(async m=>{if(!m||!await attached())return;const w=m.qqWords(lang);
   const label=document.createElement('span');label.className='megulit-qq-label';label.textContent=w.label;
   const no=document.createElement('span');no.className='megulit-qq-no';no.textContent=m.QQ_GROUP;
   const copy=document.createElement('button');copy.type='button';copy.dataset.megulitQqCopy='';copy.textContent=w.copy;copy.setAttribute('aria-label',w.copy+' '+m.QQ_GROUP);
   const qr=document.createElement('button');qr.type='button';qr.dataset.megulitQqQr='';qr.textContent=t.qqQR;qr.setAttribute('aria-expanded','false');qr.setAttribute('aria-controls','megulit-qq-card');
   const state=document.createElement('span');state.className='megulit-qq-state';state.setAttribute('aria-live','polite');
   row.replaceChildren(label,no,copy,qr,state);row.hidden=false;
   const pop=document.createElement('div');pop.className='megulit-qq-pop';pop.innerHTML=m.qqCardHTML(lang,qqEsc,{id:'megulit-qq-card',src:'/'+m.QQ_QR});document.body.append(pop);
   const card=pop.firstElementChild,say=text=>{clearTimeout(say.t);state.textContent=text;say.t=setTimeout(()=>{state.textContent='';},1800);};
   const write=text=>navigator.clipboard.writeText(text);
   /* the card follows the button while open and closes with the menu (also while it fades out) or the tab; once the row is
      gone (the panel is rebuilt) the card, its listeners and this check go too */
   let ctl=null,fast=false;
   const gone=()=>!row.isConnected,away=()=>!qr.getClientRects().length||!!qr.closest('[data-leaving]');
   const end=()=>{clearInterval(tick);ctl?.stop();removeEventListener('keydown',esc,true);clearTimeout(say.t);pop.remove();};
   const check=()=>{if(gone()){end();return;}if(card.hidden){if(fast){fast=false;clearInterval(tick);tick=setInterval(check,1000);}return;}
    if(away()){ctl.show(false);return;}qqPlace(card,qr);};
   let tick=setInterval(check,1000);
   const place=(c,btn)=>{qqPlace(c,btn);if(!fast){fast=true;clearInterval(tick);tick=setInterval(check,100);}requestAnimationFrame(()=>{if(!c.hidden)c.querySelector('[data-qq-copy]')?.focus({preventScroll:true});});};
   ctl=m.wireQQCard(row,{api:qqApi,locale:lang,toast:say,copy:write,trigger:'[data-megulit-qq-qr]',hover:false,card,place});
   /* as with the select lists (polish.js), Esc closes the card and not the whole menu: window capture runs before the menu's handler */
   const esc=e=>{if(gone()){end();return;}if(e.key!=='Escape'||card.hidden)return;e.preventDefault();e.stopImmediatePropagation();ctl.show(false);qr.focus({preventScroll:true});};
   addEventListener('keydown',esc,true);
   copy.addEventListener('click',async()=>{try{await write(m.QQ_GROUP);say(w.copiedShort);}catch{say(w.manual);}});
  });
  return row;
 }
 function credits(t){
  const lang=window.__megulitI18n?.get?.()||'zh';
  const box=document.createElement('div');box.className='megulit-credits';box.dataset.noI18n='';
  const own=card(false,t.tome,t.megulitBy,t.megulitDesc,[['GitHub','https://github.com/ilynthn'],[t.bili,'https://space.bilibili.com/10739534']]);own.append(qqRow(t));box.append(own);
  const label=document.createElement('div');label.className='megulit-roll-label';label.textContent=t.thanks;
  const roll=document.createElement('div');roll.className='megulit-roll';roll.tabIndex=0;roll.setAttribute('role','region');roll.setAttribute('aria-label',t.rollLabel);
  const track=document.createElement('div');track.className='megulit-roll-track';roll.append(track);
  const note=document.createElement('div');note.className='megulit-credit-note';note.textContent=t.license;
  box.append(label,roll,note);
  label.hidden=roll.hidden=true;
  credRoll().then(m=>m?m.loadCredits().then(data=>{if(!data)return;label.hidden=roll.hidden=false;fillRoll(track,data,lang,m.pickText);m.rollCredits(roll);}):null);
  return box;
 }
 // Settings page "关于" tab: title, version and the same credits.
 window.__megulitAboutPanel=()=>{const lang=window.__megulitI18n?.get?.()||'zh',t=T[lang]||T.zh;let ver='1.4.0',date='2026年 10月 18日';try{const v=JSON.parse(localStorage.getItem('megulit-version')||'null');if(v){ver=v[0]||ver;date=v[1]||date;}}catch{}
  const wrap=document.createElement('div');wrap.className='megulit-about-page';wrap.dataset.noI18n='';const h=document.createElement('h2');h.textContent=t.title;const vl=document.createElement('div');vl.className='megulit-about-version';const lab=document.createElement('span');lab.textContent=t.version;const val=document.createElement('b');val.textContent='';const dt=document.createElement('span');dt.className='date';dt.textContent=t.date;vl.append(lab,val,dt);wrap.append(h,credits(t));return wrap;};
 /* the language is picked on this very page: it is written again in the new one */
 addEventListener('megulit-language-change',()=>{for(const page of document.querySelectorAll('.megulit-about-page'))page.replaceWith(window.__megulitAboutPanel());});
 const scan=()=>{for(const m of document.querySelectorAll('.about-modal'))decorate(m);};
 new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true});
 const prev=window.__megulitI18n?.set;if(prev)window.__megulitI18n.set=v=>{prev(v);for(const m of document.querySelectorAll('.about-modal'))delete m.dataset.megulitAboutLang;scan();};
 scan();
})();
