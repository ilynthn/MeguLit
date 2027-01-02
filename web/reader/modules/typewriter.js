// SPDX-License-Identifier: GPL-3.0-or-later
// Reveal paint only: the full sentence remains available to translation, lookup and Anki.
(function(root,factory){
 const api=factory(root);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MeguLitTypewriter=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
 'use strict';
 const rate=v=>Math.max(5,Math.min(120,Number(v)||35));
 /* gate(shown,want,whole): how far the reveal may go now (2026-12-14: a glyph waits until the window region can show it, see
    web/reader/modules/interaction.js __megulitRegion.paintable). whole: the rest of the line appears together, or not yet. While held,
    the typing clock stands still, so the next glyphs keep their pace instead of jumping in at once. */
 function createReveal({now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout,update=()=>{},done=()=>{},gate=null}={}){
  let timer=null,serial=0,total=0,shown=0,base=0,started=0,speed=35,running=false,whole=false;
  const clear=()=>{if(timer!==null)cancel(timer);timer=null;};
  const paint=count=>{if(count!==shown){shown=count;update(shown,total);}};
  /* the first character takes no step: typing starts with it, it does not wait to start. With a place from the engine placed() saw to that; a line
     without one (CatSystem2, and every line placed alone) stood empty for a step and a frame more, 35 to 55 ms on a slow computer. The same once
     the gate lets go of it */
  const begin=()=>now()-(shown?0:1000/speed+1);
  const allow=want=>gate&&want>shown?Math.max(shown,Math.min(want,gate(shown,want,whole))):want;
  function tick(id){timer=null;if(!running||id!==serial)return;
   const want=whole?total:Math.min(total,base+Math.floor(Math.max(0,now()-started)*speed/1000)),allowed=allow(want);
   paint(allowed);if(allowed<want&&!whole){base=shown;started=begin();}
   if(shown>=total){running=false;done();return;}
   timer=schedule(()=>tick(id),Math.min(50,1000/speed));
  }
  return {
   start(length,{speed:next=35,instant=false,from=0}={}){
    clear();serial++;total=Math.max(0,Math.floor(Number(length)||0));shown=base=Math.max(0,Math.min(total,Math.floor(Number(from)||0)));speed=rate(next);started=begin();whole=!!instant;
    shown=allow(whole?total:Math.max(shown,Math.min(1,total)));running=shown<total;update(shown,total);
    if(running){const id=serial;timer=schedule(()=>tick(id),Math.min(50,1000/speed));}else done();
   },
   finish(){if(!running)return;whole=true;if(allow(total)<total){clear();const id=serial;timer=schedule(()=>tick(id),Math.min(50,1000/speed));return;}clear();serial++;running=false;paint(total);done();},
   /* the text has its place on the screen now: its first character is due at once, not a step and a frame later (2026-12-25: every page turn
      stood empty for that long, 70 to 90 ms on a slow computer) */
   placed(){if(!running||shown)return;if(!whole)started=Math.min(started,now()-1000/speed-1);clear();tick(serial);},
   stop(){clear();serial++;running=false;},
   setSpeed(next){speed=rate(next);if(running){base=shown;started=now();clear();const id=serial;timer=schedule(()=>tick(id),Math.min(50,1000/speed));}},
   status:()=>({running,shown,total,speed})
  };
 }
 let enabled=true,speed=35,fade=0,skipping=false,styleInstalled=false;
 const active=new Map();
 function ensureStyle(){
  if(styleInstalled||!root.document)return;const host=root.document.head||root.document.documentElement;if(!host)return;
  const style=root.document.createElement('style');style.textContent='.megulit-typewriter-pending{opacity:0!important;pointer-events:none!important;transition:none!important}[data-megulit-typing=true] .char-token,[data-megulit-typing=true]>*{transition:opacity var(--megulit-reveal-fade,70ms) linear}[data-megulit-revealed]:not([data-megulit-typing=true]) .char-token,[data-megulit-revealed]:not([data-megulit-typing=true])>.megulit-translation-char{transition-property:none!important}@media (prefers-reduced-motion:reduce){[data-megulit-typing=true] .char-token,[data-megulit-typing=true]>*{transition:none}}[data-megulit-typing=true]>.megulit-inline-wait{visibility:hidden!important}.megulit-reveal-fade{animation:megulit-reveal-fade var(--megulit-ruby-fade,0ms) ease-out}@keyframes megulit-reveal-fade{from{opacity:0}}@media (prefers-reduced-motion:reduce){.megulit-reveal-fade{animation:none}}';host.appendChild(style);styleInstalled=true;
 }
 function stop(element){const state=active.get(element);if(!state)return;state.controller.stop();active.delete(element);}
 function finishAll(native=false){const now=root.performance?.now?.()||0;for(const state of [...active.values()])if(!native||now-state.started>=120)state.controller.finish();}
 function stopAll(){for(const [element,state]of active){state.controller.stop();delete element.dataset.megulitTyping;}active.clear();}
 /* from: the first characters are already on screen (the same line grew or was corrected): they stay shown and the typing goes on after them */
 /* 2026-12-14 (owner: 「直接闪现出来看着很不舒服」): with the typewriter off, the characters a line shows at once fade in together with their
    readings over the Alt+T fade (gal.js --megulit-ruby-fade), instead of appearing in one frame. Ctrl skipping and callers that ask for
    the whole line at once (recovery, page.revealWholeLine) still show it at once. */
 function reveal(element,nodes,{instant=false,from=0}={}){
  ensureStyle();stop(element);nodes=[...nodes];from=Math.max(0,Math.min(nodes.length,Math.floor(Number(from)||0)));let painted=from;
  const fadeIn=fade>0&&!enabled&&!skipping&&!instant;
  for(const [i,node]of nodes.entries()){if(i>=from)node.classList.remove('megulit-reveal-fade');node.classList.toggle('megulit-typewriter-pending',i>=from);}
  const state={controller:null,started:root.performance?.now?.()||0};
  state.controller=createReveal({gate(shown,want,whole){if(!skipping&&!whole)want=Math.max(shown,root.__megulitChinese?.readingsReady?.(element,state.started,nodes,want)??want);/* a kanji comes with its reading */const paintable=root.__megulitRegion?.paintable;if(!paintable)return want;let i=shown;while(i<want&&paintable(nodes[i]))i++;return whole&&i<want?shown:i;},schedule:root.requestAnimationFrame?fn=>root.requestAnimationFrame(()=>fn()):undefined,cancel:root.cancelAnimationFrame?id=>root.cancelAnimationFrame(id):undefined,
   update(count,total){
    for(let i=painted;i<count;i++){if(state.first&&!i&&enabled)nodes[i].style.transition='none';nodes[i].classList.remove('megulit-typewriter-pending');if(fadeIn){const node=nodes[i];node.classList.add('megulit-reveal-fade');node.addEventListener('animationend',e=>{if(e.target===node&&e.animationName==='megulit-reveal-fade')node.classList.remove('megulit-reveal-fade');});}}
    painted=count;element.dataset.megulitTyping=String(count<total);if(count===0||count===total)root.dispatchEvent?.(new root.CustomEvent('megulit-reveal-progress',{detail:{typing:count<total}}));element.dataset.megulitRevealed=String(count);
    root.__megulitHitRegionsRefresh?.();root.__megulitRevealStep?.(element);
   },
   done(){delete element.dataset.megulitTyping;if(active.get(element)===state)active.delete(element);}
  });
  active.set(element,state);state.first=!from;state.controller.start(nodes.length,{speed,from,instant:instant||!enabled||skipping});state.first=false;
 }
 function text(element,value,{instant=false,from=0}={}){
  stop(element);const nodes=[...String(value)].map(character=>{const span=root.document.createElement('span');span.className=/^\p{Script=Latin}$/u.test(character)?'megulit-translation-char megulit-latin':'megulit-translation-char';span.textContent=character;return span;});
  element.replaceChildren(...nodes);reveal(element,nodes,{instant,from});
 }
 function configure(options={}){
  const next=options.enabled!==false,newSpeed=rate(options.speed);fade=Math.max(0,Math.min(1000,Number(options.fade)||0));
  if(enabled&&!next)finishAll();enabled=next;
  if(newSpeed!==speed){speed=newSpeed;for(const state of active.values())state.controller.setSpeed(speed);}
 }
 function setSkipping(value){skipping=!!value;if(skipping)finishAll();}
 function bindBridge(bridge){
  if(bridge.typewriterInstalled)return;bridge.typewriterInstalled=true;
  bridge.completeTypewriter=finishAll;
  const previous=bridge.galStatus;bridge.galStatus=message=>{
   previous?.(message);
   if(message.type==='readerInput'){
    if(typeof message.skipHeld==='boolean')setSkipping(message.skipHeld);
    // Native polling may deliver the advance click just after the next sentence starts.
    if(message.complete)finishAll(true);
   }
   if(message.type==='gameClosed'||message.hookSource===null){stopAll();skipping=false;}
  };
  const doc=root.document;if(!doc)return;
  const controls='input,textarea,select,button,a,[contenteditable],.megulit-cn-dialog,.megulit-backlog,.megulit-selection-card,.lookup-tooltip';

  doc.addEventListener('keydown',event=>{
   if(event.target?.closest?.(controls)||event.altKey||event.metaKey)return;
   if(event.key==='Control')setSkipping(true);
   if(event.code==='Space'||event.key==='Enter')finishAll();
  },true);
  doc.addEventListener('keyup',event=>{if(event.key==='Control')setSkipping(false);},true);
  root.addEventListener?.('blur',()=>setSkipping(false));
 }
 return {createReveal,reveal,text,stop,finishAll,configure,bindBridge,setSkipping,/* characters a second, 0: a line comes at once */pace:()=>enabled&&!skipping?rate(speed):0,placed(element){const state=active.get(element);if(!state)return;state.first=true;state.controller.placed();state.first=false;},status:element=>active.get(element)?.controller.status()||null};
});
