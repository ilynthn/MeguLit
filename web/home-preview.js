// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 主页背景's preview is the real home page (2026-12-08, owner: 「这个地方预览图也是假的 根本不真实预览」).
   The box used to hold a hand-drawn home (a red block and four grey bars for the top bar, 晚上好, five empty frames for
   the shelf) with its own copies of the blur, dimming and glass rules, so it never looked like the home page and every
   slider showed something else than the result. Now it is home-preview.html in an iframe the size of the window, scaled
   down to the box and not interactive:
   - the top bar, the background layer and the page glass are this window's own nodes, cloned;
   - home-discover.js draws the home into it from the same context as the home page (app.js homeContext()), with the user's own
     games and covers, or a few sample games when the library is empty; the home glow runs from the shown cover;
   - <html>'s attributes and inline variables (theme, glow on/off and speed, background blur / dimming / saturation, the
     picture's crop) follow this window's at every change, and the glass is the home page's own (veil()), so each control
     acts on the same stylesheet rules as on the home page. */
const SAMPLES={zh:['示例作品','第二部示例作品','第三部示例作品'],en:['Sample game','Second sample game','Third sample game'],ja:['サンプル作品','二作目のサンプル','三作目のサンプル']};
const SAMPLE_ID='megulit-preview-sample-';

/* the user's games when there are any to show, else sample games: their art is the home page's own gradient for a game without a cover */
export function previewModel(model,locale){const games=(model?.games||[]).filter(g=>g.available!==false&&!g.hidden);if(games.length)return model;
 const now=Date.now();return {...model,games:(SAMPLES[locale]||SAMPLES.zh).map((title,i)=>({id:SAMPLE_ID+i,title,cover:'',available:true,lastPlayedAt:now-i*86400000,readingSeconds:0,learnedWords:0}))};}

/* the shell around #main as the home page has it: this window's own nodes, cloned */
function buildShell(doc){const real=document,copy=(sel,deep)=>{const node=real.querySelector(sel);return node?doc.importNode(node,deep):null;};
 const app=copy('#app',false)||doc.createElement('div'),frame=copy('.app-frame',false)||doc.createElement('div'),bar=copy('.titlebar',true),back=copy('.app-backdrop',true),
  workspace=copy('.workspace',false)||doc.createElement('div'),cover=copy('.stage-cover',true),main=doc.createElement('main');
 app.removeAttribute('aria-busy');workspace.classList.remove('home-fade','fade-off');
 if(bar){bar.querySelectorAll('.grimoire-glow').forEach(glow=>{glow.replaceChildren();glow.classList.remove('ready');});
  bar.querySelectorAll('[aria-current]').forEach(tab=>tab.removeAttribute('aria-current'));
  bar.querySelector('#bar-tools')?.replaceChildren();}
 if(cover){cover.hidden=false;cover.dataset.stage='home';cover.dataset.glyphStage='home';cover.dataset.kind='';const glyph=cover.querySelector('.dtv-glyph');if(glyph)glyph.textContent='';}
 main.id='main';main.className='main home-page';main.tabIndex=-1;
 workspace.append(...[cover,main].filter(Boolean));frame.append(...[bar,workspace].filter(Boolean));app.append(...[back,frame].filter(Boolean));doc.body.replaceChildren(app);
 /* set once the bar is in the document, so grimoire.js moves the tab ink under 首页 as on the home page */
 bar?.querySelector('.top-tab[data-route="home"]')?.setAttribute('aria-current','page');
 return main;}

/* the preview runs only while someone is looking: on screen, in a shown window, and touched in the last IDLE ms */
const IDLE=12000,ACTIVITY=['pointermove','pointerdown','wheel','keydown','input'];

export function mountHomePreview(box,{context,veil,zoom}){
 const frame=document.createElement('iframe');frame.className='hp-frame';frame.src='home-preview.html';frame.tabIndex=-1;frame.inert=true;frame.setAttribute('aria-hidden','true');
 frame.setAttribute('scrolling','no');box.append(frame);
 let view=null,cover=null,painted='',watch=null,queued=0,onScreen=true,active=Date.now(),napTimer=0;
 /* zoom (设置 → 界面与常规): the chosen 界面尺寸 over the window's own, so the page is laid out as the window would be at that size */
 const fit=()=>{const z=Math.max(.25,Number(zoom?.())||1),w=Math.max(1,Math.round(innerWidth/z)),h=Math.max(1,Math.round(innerHeight/z));box.style.aspectRatio=`${w} / ${h}`;frame.style.width=w+'px';frame.style.height=h+'px';
  frame.style.transform=`scale(${box.clientWidth/w})`;};
 const awake=()=>onScreen&&!document.hidden&&Date.now()-active<IDLE;
 /* the glow is repainted only when its switch or the shown cover changes */
 const glow=()=>{if(!view||cover===null)return;const off=document.documentElement.dataset.glow==='off',key=off?'off':'on:'+cover;if(key===painted)return;painted=key;
  if(off)view.home.stopGlow();else view.home.paintGlow(cover);};
 const syncNow=()=>{queued=0;if(!box.isConnected){stop();return;}if(!view)return;const doc=view.doc,root=doc.documentElement,src=document.documentElement;
  for(const {name} of [...root.attributes])if(!src.hasAttribute(name))root.removeAttribute(name);
  for(const {name,value} of src.attributes)root.setAttribute(name,value);
  root.dataset.stage='home';if(doc.hidden)root.dataset.ui='hidden';
  const v=veil?.();if(v){root.style.setProperty('--glass-a',v.a);root.style.setProperty('--glass-s',v.s);root.style.setProperty('--glass-b',v.b+'px');}
  const back=doc.querySelector('.app-backdrop'),real=document.querySelector('.app-backdrop');if(back&&real)back.setAttribute('style',real.getAttribute('style')||'');
  glow();};
 /* many changes in one frame (a slider drag sets several variables) make one copy */
 const sync=()=>{if(!queued)queued=requestAnimationFrame(syncNow);};
 const wake=()=>{if(!view)return;const on=awake();view.win.megulitHomeFrameAwake?.(on);clearTimeout(napTimer);if(on)napTimer=setTimeout(wake,IDLE-(Date.now()-active)+50);syncNow();};
 const touched=()=>{const was=awake();active=Date.now();if(!was)wake();};
 const seen=new IntersectionObserver(entries=>{onScreen=entries.at(-1).isIntersecting;wake();});seen.observe(box);
 for(const type of ACTIVITY)document.addEventListener(type,touched,{capture:true,passive:true});document.addEventListener('visibilitychange',wake);
 const stop=()=>{cancelAnimationFrame(queued);clearTimeout(napTimer);watch?.disconnect();watch=null;resize.disconnect();seen.disconnect();removeEventListener('resize',fit);
  for(const type of ACTIVITY)document.removeEventListener(type,touched,{capture:true});document.removeEventListener('visibilitychange',wake);};
 const resize=new ResizeObserver(()=>{if(!box.isConnected){stop();return;}fit();});resize.observe(box);addEventListener('resize',fit);fit();
 frame.addEventListener('load',()=>draw().catch(error=>console.error('home preview',error)),{once:true});
 const draw=async()=>{const win=frame.contentWindow,home=await win?.megulitHomeFrame;if(!home||!box.isConnected)return;
  view={win,doc:win.document,home};const main=buildShell(view.doc);syncNow();
  watch=new MutationObserver(sync);watch.observe(document.documentElement,{attributes:true});
  const back=document.querySelector('.app-backdrop');if(back)watch.observe(back,{attributes:true,attributeFilter:['style']});
  const ctx=context();const api=(command,args)=>command==='game_detail'&&String(args?.id||'').startsWith(SAMPLE_ID)?Promise.resolve({}):ctx.api(command,args);
  const idle=()=>{};
  home.renderHome(main,{...ctx,api,model:previewModel(ctx.model,ctx.locale),navigate:idle,toast:idle,onLaunch:idle,onDetail:idle,onAdd:idle,savePreferences:async()=>{},
   onGame:g=>{cover=g?.cover||'';glow();}});
  wake();box.dataset.ready='1';};
 return {sync:syncNow,fit,frame};}
