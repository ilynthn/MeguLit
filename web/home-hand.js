// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-11-13 (user: 右下封面条改成卡牌游戏的「手牌」) the showcase games sit as a hand of cards on an arc along the bottom right; the hovered card
   lifts while its neighbours give way, and picking one plays a card: the field card flies back into its slot (收牌) and the picked one flies onto the
   field (出牌). Ten flight styles share one spring (same mass and damping), are picked at random without repeating, can be interrupted from their
   current pose, and move only transform/opacity. */

/* 2026-11-13 (user: "我要的十种不同手牌和在场牌切换的不同…动画呢") each flight has one clear signature, readable at a glance:
   toss (high arc), flip (turns over, back shows mid-air), swing (pendulum), slap (fast, slams down with a squash), spin (one full turn),
   dive (dips into the table, rises up), edge (turns edge-on and slices across), trail (afterimages), pull (winds back, then shoots),
   float (lifts straight up, hangs, then glides). Each has its own length. */
/* 2026-12-17 首页「今日之牌」（home-cards.js）发牌又用上这里的飞行路线；手牌和场牌本身（createHand）没回来，这里只留路线。 */
export const HAND_VARIANTS=['toss','flip','swing','slap','spin','dive','edge','trail','pull','float'];

/* step response of a damped spring at normalised time q (0..1 of the flight) */
export function springAt(q,{zeta=.74,omega=11,T=.74}={}){const t=q*T;if(t<=0)return 0;const wd=omega*Math.sqrt(1-zeta*zeta),e=Math.exp(-zeta*omega*t);
 return 1-e*(Math.cos(wd*t)+zeta*omega/wd*Math.sin(wd*t));}

const lerp=(a,b,k)=>a+(b-a)*k,clamp01=q=>Math.max(0,Math.min(1,q)),ease=q=>1-Math.pow(1-clamp01(q),3),bell=q=>Math.sin(Math.PI*clamp01(q)),
 inOut=q=>{q=clamp01(q);return q<.5?4*q*q*q:1-Math.pow(-2*q+2,3)/2;};
/* pose of a flight of `kind` from A to B at normalised time q; poses are {x,y,r,s,rx,ry,o} in root pixels; q=1 is exactly B (so the hand-off to the
   real card has nothing left to settle) */
export function flightPose(kind,A,B,q){const dx=B.x-A.x,dy=B.y-A.y,dist=Math.hypot(dx,dy)||1,dir=Math.sign(dx||1),take=B.s<A.s;let nx=-dy/dist,ny=dx/dist;if(ny>0){nx=-nx;ny=-ny;}
 const turn=kind==='spin'?360*(take?-1:1):0,flipY=kind==='flip'?360:0;if(q>=1)return {x:B.x,y:B.y,r:B.r+turn,s:B.s,rx:0,ry:flipY,o:1};
 let p=springAt(q),from=A,lift=0,side=0,s0=0,r0=0,rx=0,ry=0,lead=null;
 /* two-stage flights: a first move away from the slot, then the spring from there */
 if(kind==='dive'){const h=take?.3:.24,dy0=take?80:-56,ds=take?.86:1.12;if(q<h){const k=ease(q/h);return {x:A.x,y:A.y+dy0*k,r:A.r*(1-k*.7),s:A.s*(1+(ds-1)*k),rx:-14*k,ry:0,o:1};}
  from={...A,y:A.y+dy0,r:A.r*.3,s:A.s*ds};p=springAt((q-h)/(1-h),{zeta:.66,omega:12});rx=-14*(1-Math.min(1,p));}
 if(kind==='float'){const h=.36,up=Math.min(160,dist*.3);if(q<h){const k=ease(q/h);return {x:A.x,y:A.y-up*k,r:A.r*(1-k),s:A.s*(1+.1*k),rx:0,ry:0,o:1};}
  from={...A,y:A.y-up,r:0,s:A.s*1.1};p=springAt((q-h)/(1-h),{zeta:.86,omega:9});}
 if(kind==='pull'){const h=.3;if(q<h){const k=bell(q/h*.5),back=.14*k;return {x:A.x-dx*back,y:A.y-dy*back,r:A.r-8*dir*k,s:A.s*(1-.08*k),rx:0,ry:0,o:1};}
  from={...A,x:A.x-dx*.14,y:A.y-dy*.14,r:A.r-8*dir,s:A.s*.92};p=springAt((q-h)/(1-h),{zeta:.55,omega:14});}
 if(kind==='slap')p=springAt(q,{zeta:.42,omega:17});
 const b=bell(Math.min(1,p));
 switch(kind){
  case 'toss':lift=.46;r0=-22*bell(q)*dir;break;
  case 'flip':lift=.22;ry=360*inOut(q/.78);s0=.07*bell(q);break;
  case 'swing':lift=.08;r0=32*Math.sin(3*Math.PI*q)*Math.pow(1-q,1.4)*dir;break;
  case 'slap':lift=.03;rx=22*clamp01(1-p);s0=p>1?-.5*(p-1):0;break;
  case 'spin':lift=.16;r0=turn*inOut(q);break;
  case 'edge':side=.22;lift=.05;ry=-84*bell(q)*dir;break;
  case 'trail':lift=.3;r0=-8*bell(q);break;
  case 'pull':lift=.04;break;
  default:break;}
 const x=lerp(from.x,B.x,p)+nx*dist*lift*b+ny*dist*side*b*dir,y=lerp(from.y,B.y,p)+ny*dist*lift*b-nx*dist*side*b*dir;
 /* growing onto the field the size leads the travel a little, shrinking into the hand it follows it */
 const sp=B.s>from.s&&kind!=='dive'&&kind!=='slap'?springAt(q,{zeta:.8,omega:12.5}):p;
 return {x,y,r:lerp(from.r,B.r,p)+r0,s:Math.max(.05,lerp(from.s,B.s,sp)*(1+s0)),rx,ry,o:1};}

export function flightFrames(kind,A,B,steps=30){return Array.from({length:steps+1},(_,i)=>flightPose(kind,A,B,i/steps));}
