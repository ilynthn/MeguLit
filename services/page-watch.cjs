// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 真愛の百合は赤く染まる (first start in a virtual machine): the reader page was up and then its main thread stood still in the
   kernel for minutes. It had said ready, so the game's text stayed hidden and not one character was on screen.

   While a game is played the host asks the page something only its main thread can answer (desktop/src/reader_page.rs: Runtime.evaluate).
   - asked:    the host's own window thread has put the question. Only from there on is the page's silence counted: a host that is busy
               itself, one that cannot ask (an older MeguLit.exe, macOS) or none at all says nothing about the page.
   - answered: a page paused in a debugger and one in a hidden window answer too.
   A look that comes much later than it was due (the computer slept, this thread was held) starts the count again: the page had no more of
   that time than we did.
   covered(true) after COVER_MS of silence, replace() after REPLACE_MS; covered(false) when the page answers after all. */
const EVERY_MS=2500,LOOK_MS=1000,LATE_MS=1500,COVER_MS=5000,REPLACE_MS=8000,WELL_MS=60000,LOST_MS=10000;
class PageWatch{
 constructor({ask,covered,replace,well=()=>{},now=()=>performance.now()}){Object.assign(this,{ask,covered,replace,well,now});this.n=0;this.answered=0;this.timer=null;this.askedAt=0;this.reset();}
 reset(){this.silent=null;this.asking=0;this.stuck=false;this.replaced=false;this.wellSince=null;}
 start(){if(this.timer)return;this.reset();this.put();this.look(LOOK_MS);}
 stop(){clearTimeout(this.timer);this.timer=null;this.reset();}
 /* ask() says false when there is nothing to ask for: no game */
 put(){this.silent=null;this.askedAt=this.now();this.asking=++this.n;if(this.ask(this.asking)===false)this.asking=0;}
 look(ms){const at=this.now();this.timer=setTimeout(()=>{const passed=this.now()-at;this.look(LOOK_MS);this.step(passed,passed>ms+LATE_MS);},ms);this.timer.unref?.();}
 step(passed,late){
  const since=this.now()-this.askedAt;
  if(!this.asking){if(since>=EVERY_MS)this.put();return;}
  if(this.silent===null){if(since>=LOST_MS)this.put();return;}/* the host has not put it to the page yet */
  if(late){this.silent=0;return;}
  this.silent+=passed;
  if(!this.stuck&&this.silent>=COVER_MS){this.stuck=true;this.wellSince=null;this.covered(true);}
  if(this.stuck&&!this.replaced&&this.silent>=REPLACE_MS){this.replaced=true;this.replace();}
 }
 reply({n,stage}){
  if(!this.timer||!Number.isSafeInteger(n)||n>this.n)return;
  if(stage==='asked'){if(n===this.asking&&n>this.answered&&this.silent===null)this.silent=0;return;}
  if(stage!=='answered'||n<=this.answered)return;
  this.answered=n;if(n!==this.asking)return;
  this.asking=0;this.silent=null;
  if(this.stuck){this.stuck=false;this.replaced=false;this.covered(false);}
  this.wellSince??=this.now();if(this.now()-this.wellSince>=WELL_MS)this.well();
 }
}
module.exports={PageWatch,EVERY_MS,COVER_MS,REPLACE_MS};
