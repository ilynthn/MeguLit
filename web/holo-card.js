// SPDX-License-Identifier: GPL-3.0-or-later
/* The tilting holo card (Steam-trading-card style): the home cover, the game, series and book detail covers and the
   leaderboard covers all use it. Markup: .tv-card.tv-holo > .tv-face > (cover) + i.tv-foil + i.tv-glare; styles in home-tv.css. */
/* 2026-11-27 (user: 倾斜不要锁死) the home cover can also be turned by hand. Gestures on it, told apart by how far the pointer moves:
   - click / double-click: the pointer barely moves (under SPIN_SLOP px); the home page opens the detail or draws a card
   - press and hold: the card dips towards the pointer (the press tilt), nothing else
   - press and drag on the card: it turns freely in 3D with the pointer (rubber band past ~60 degrees); drag on the ring just outside it: it rotates in its plane
   - let go after a drag: it keeps its speed, slows down and springs back to its resting angle
   A drag stamps data-spun-at, so the home page ignores the click and double-click that end it. */
const SPIN_SLOP=6,SPIN_RING=56,SPIN_GAIN=.42,SPIN_LIMIT=64;
const band=v=>{const a=Math.abs(v),k=SPIN_LIMIT*.7;if(a<=k)return v;const room=SPIN_LIMIT-k;return Math.sign(v)*(k+room*(1-Math.exp(-(a-k)/room)));};
export function cardify(card,opts){
 const face=card.querySelector('.tv-face');if(!face)return ()=>{};
 // Pages repaint and call this again on the same card: keep one controller per card.
 if(card.__tiltStop)return card.__tiltStop;
 const spin=!!(opts&&typeof opts==='object'&&opts.spin);
 /* opts.tilt scales the pointer tilt angles (default 1); the home page's dealt cards turn at 0.35 (2026-12-18 owner: 主角卡倾角减弱 65%) */
 const gain=opts&&typeof opts==='object'&&Number.isFinite(opts.tilt)?opts.tilt:1;
 /* opts.press scales how far a press sinks the card (the extra press tilt and the shrink; default 1) */
 const press=opts&&typeof opts==='object'&&Number.isFinite(opts.press)?opts.press:1;
 const host=card.closest('.tv-home')||card.parentElement;
 const initialTransition=face.style.transition;
 const state={rx:0,ry:0,scale:1,x:.5,y:.5,strength:0};
 let target={...state},pointer=null,pressed=false,dirty=false,frame=0,lastAt=0,stopped=false;
 /* free turning: angles, speeds (deg/s), and the drag in progress */
 const free={on:false,rx:0,ry:0,rz:0,vx:0,vy:0,vz:0};let drag=null;
 // One clock owns the tilt. A CSS transform transition would restart at every pointer sample.
 face.style.transition='box-shadow .3s';
 const neutral=()=>({rx:0,ry:0,scale:1,x:.5,y:.5,strength:0});
 const paint=()=>{
  if(free.on){face.style.transform=`rotateZ(${free.rz.toFixed(3)}deg) rotateX(${free.rx.toFixed(3)}deg) rotateY(${free.ry.toFixed(3)}deg) scale(1.02)`;
   const lx=Math.max(0,Math.min(1,.5+free.ry/120)),ly=Math.max(0,Math.min(1,.5-free.rx/120));
   face.style.setProperty('--px',`${(lx*100).toFixed(2)}%`);face.style.setProperty('--py',`${(ly*100).toFixed(2)}%`);
   face.style.setProperty('--hue',`${(((lx*360+free.rz)%360+360)%360).toFixed(1)}deg`);card.classList.add('touch');return;}
  face.style.transform=state.strength<.001&&!pressed?'':
   `rotateX(${state.rx.toFixed(3)}deg) rotateY(${state.ry.toFixed(3)}deg) scale(${state.scale.toFixed(5)})`;
  face.style.setProperty('--px',`${(state.x*100).toFixed(2)}%`);
  face.style.setProperty('--py',`${(state.y*100).toFixed(2)}%`);
  face.style.setProperty('--hue',`${(state.x*360).toFixed(1)}deg`);
  card.classList.toggle('touch',state.strength>.001);
 };
 function aim(){
  dirty=false;target=neutral();
  if(!pointer||document.hidden||card.dataset.busy)return;
  const r=card.getBoundingClientRect();if(!r.width||!r.height)return;
  const dx=Math.max(r.left-pointer.x,0,pointer.x-r.right);
  const dy=Math.max(r.top-pointer.y,0,pointer.y-r.bottom);
  const distance=Math.hypot(dx,dy),margin=64;
  if(distance>=margin)return;
  const near=1-distance/margin,strength=near*near*(3-2*near);
  const x=Math.max(0,Math.min(1,(pointer.x-r.left)/r.width));
  const y=Math.max(0,Math.min(1,(pointer.y-r.top)/r.height));
  const depth=pressed?1+.6*press:1;
  target={rx:(.5-y)*20*depth*strength*gain,ry:(x-.5)*20*depth*strength*gain,
   scale:1+(pressed?-.04*press:.03)*strength,x,y,strength};
 }
 /* after a drag the speed carries on and a spring pulls back to rest (a touch under-damped, so a hard flick swings past and settles) */
 function coast(dt){const k=46,c=10.5,s=dt/1000;let moving=false;
  for(const [a,v] of [['rx','vx'],['ry','vy'],['rz','vz']]){free[v]+=(-k*free[a]-c*free[v])*s;free[a]+=free[v]*s;
   if(Math.abs(free[a])>.05||Math.abs(free[v])>.6)moving=true;}
  if(!moving){free.on=false;free.rx=free.ry=free.rz=free.vx=free.vy=free.vz=0;Object.assign(state,{rx:0,ry:0,scale:1.02});dirty=true;}}
 function tick(now){
  frame=0;if(stopped)return;if(!card.isConnected){stop();return;}
  const elapsed=Math.max(0,now-lastAt);lastAt=now;
  if(free.on){if(drag){paint();return;}
   // Catch up over slow frames without taking an unstable step in the spring.
   for(let left=Math.min(elapsed,2000);left>0&&free.on;){const dt=Math.min(left,16);coast(dt);left-=dt;}
   paint();if(free.on||dirty)frame=requestAnimationFrame(tick);return;}
  if(dirty)aim();
  // Keep pointer entry smooth, but let a return to rest follow wall-clock time.
  const dt=target.strength?Math.min(32,elapsed):elapsed;
  const blend=1-Math.exp(-dt/100);
  let settled=true;
  for(const key of Object.keys(state)){
   state[key]+=(target[key]-state[key])*blend;
   const tolerance=key==='scale'?.0001:.001;
   if(Math.abs(target[key]-state[key])>tolerance)settled=false;
  }
  if(settled)Object.assign(state,target);
  paint();if(!settled)frame=requestAnimationFrame(tick);
 }
 // Gesture feedback must finish even when the window is visible but unfocused.
 function wake(){if(!stopped&&!frame){lastAt=performance.now();frame=requestAnimationFrame(tick);}}
 // Only the home page calls stop(). Elsewhere a card that left the page drops its listeners at its next event.
 function alive(){if(card.isConnected)return true;stop();return false;}
 function move(event){
  if(!alive()||event.pointerType==='touch')return;
  pointer={x:event.clientX,y:event.clientY};dirty=true;wake();
 }
 const angle=(x,y)=>{const r=card.getBoundingClientRect();return Math.atan2(y-(r.top+r.height/2),x-(r.left+r.width/2))*180/Math.PI;};
 function begin(event,ring){if(!spin||card.dataset.busy)return;
  drag={id:event.pointerId,x0:event.clientX,y0:event.clientY,ring,started:false,samples:[]};}
 function dragMove(event){if(!drag||event.pointerId!==drag.id||!alive())return;
  if(card.dataset.busy){cancelDrag();return;}
  if(!drag.started){if(Math.hypot(event.clientX-drag.x0,event.clientY-drag.y0)<SPIN_SLOP)return;drag.started=true;pressed=false;
   /* pick up from wherever the card is drawn now: the hover tilt, or a turn still coasting */
   if(!free.on){free.rx=state.rx;free.ry=state.ry;free.rz=0;}free.on=true;free.vx=free.vy=free.vz=0;
   drag.base={rx:free.rx,ry:free.ry,rz:free.rz};drag.x0=event.clientX;drag.y0=event.clientY;drag.a0=angle(event.clientX,event.clientY);
   card.dataset.spinning='1';host.dataset.spinning='1';}
  if(drag.ring){let a=angle(event.clientX,event.clientY)-drag.a0;a=((a+540)%360)-180;drag.base.rz+=a;drag.a0+=a;free.rz=drag.base.rz;}
  else{free.rx=band(drag.base.rx-(event.clientY-drag.y0)*SPIN_GAIN);free.ry=band(drag.base.ry+(event.clientX-drag.x0)*SPIN_GAIN);}
  const now=performance.now();drag.samples.push({t:now,rx:free.rx,ry:free.ry,rz:free.rz});while(drag.samples.length>2&&now-drag.samples[0].t>90)drag.samples.shift();
  if(frame){cancelAnimationFrame(frame);frame=0;}paint();}
 function release(){if(!drag)return;const d=drag;drag=null;if(!d.started)return;
  const s=d.samples,a=s[0],b=s[s.length-1],span=a&&b?Math.max(16,b.t-a.t):0;
  if(span&&performance.now()-b.t<60){free.vx=(b.rx-a.rx)/span*1000;free.vy=(b.ry-a.ry)/span*1000;free.vz=(b.rz-a.rz)/span*1000;}
  const cap=v=>Math.max(-900,Math.min(900,v));free.vx=cap(free.vx);free.vy=cap(free.vy);free.vz=cap(free.vz);
  free.rz=((free.rz%360)+540)%360-180;
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)free.vx=free.vy=free.vz=0;
  card.dataset.spunAt=String(Math.round(performance.now()));delete card.dataset.spinning;delete host.dataset.spinning;wake();}
 function cancelDrag(){drag=null;delete card.dataset.spinning;delete host.dataset.spinning;}
 function leave(){if(!alive())return;pointer=null;pressed=false;dirty=true;wake();}
 function down(event){if(event.button!==0||event.pointerType==='touch')return;pressed=true;move(event);begin(event,false);}
 /* the ring around the card: a press that starts just outside the card, not on a control */
 function hostDown(event){if(!spin||event.button!==0||event.pointerType==='touch'||card.contains(event.target))return;
  if(event.target.closest?.('button,a,input,select,textarea,[role="button"],.tv-left,.tv-rail,.tv-dock,.seed-banner'))return;
  const r=card.getBoundingClientRect(),dx=Math.max(r.left-event.clientX,0,event.clientX-r.right),dy=Math.max(r.top-event.clientY,0,event.clientY-r.bottom);
  if(Math.hypot(dx,dy)>SPIN_RING)return;begin(event,true);}
 function up(){if(!alive())return;release();if(!pressed)return;pressed=false;dirty=true;wake();}
 function geometry(){if(!alive())return;dirty=true;if(pointer)wake();}
 function visibility(){if(alive())reset();}
 function reset(){
  if(frame)cancelAnimationFrame(frame);frame=0;pointer=null;pressed=false;cancelDrag();
  free.on=false;free.rx=free.ry=free.rz=free.vx=free.vy=free.vz=0;
  target=neutral();Object.assign(state,target);paint();
 }
 const busy=new MutationObserver(()=>{if(card.dataset.busy)reset();else geometry();});
 busy.observe(card,{attributes:true,attributeFilter:['data-busy']});
 host.addEventListener('pointermove',move,{passive:true});
 host.addEventListener('pointerleave',leave);
 host.addEventListener('pointerdown',hostDown);
 card.addEventListener('pointerdown',down);
 window.addEventListener('pointermove',dragMove,{passive:true});
 window.addEventListener('pointerup',up);
 window.addEventListener('pointercancel',up);
 window.addEventListener('blur',leave);
 window.addEventListener('blur',up);
 window.addEventListener('resize',geometry);
 document.addEventListener('scroll',geometry,true);
 document.addEventListener('visibilitychange',visibility);
 function stop(){
  if(stopped)return;stopped=true;reset();busy.disconnect();
  host.removeEventListener('pointermove',move);host.removeEventListener('pointerleave',leave);host.removeEventListener('pointerdown',hostDown);
  card.removeEventListener('pointerdown',down);window.removeEventListener('pointermove',dragMove);
  window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);
  window.removeEventListener('blur',leave);window.removeEventListener('blur',up);window.removeEventListener('resize',geometry);
  document.removeEventListener('scroll',geometry,true);document.removeEventListener('visibilitychange',visibility);
  face.style.transition=initialTransition;delete card.__tiltStop;
 }
 card.__tiltStop=stop;
 return stop;
}
