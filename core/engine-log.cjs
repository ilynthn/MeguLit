// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 the game's own backlog (回想 / ログ) opened or closed, any engine (docs/hide-layers.md "Backlog channel").
   While the game shows its backlog page, the dialogue line MeguLit draws at the bottom does not belong on screen (女装山脈,
   YU-RIS live, #2027: the current line stayed over the backlog page); the backlog rows MeguLit draws in place (kind b) do.
   An engine hook that knows when its backlog page is up says so:
     ToMe_ENGINE_LOG engine=<id> ev=open      the backlog page is on screen
     ToMe_ENGINE_LOG engine=<id> ev=close     it is gone (the game's text window is back)
   HookBridge passes the line on as 'hookEngineLog' (EngineInfo). This module turns it into the engine's own text window
   signal the reader already follows whatever the immersion setting ('hookDialog' {engine, visible, settled}: KiriKiri,
   CatSystem2, Artemis use it; core/immersion.cjs engine): the sentence window goes away with ev=open and comes back with
   ev=close; the placed names, options and backlog rows are not part of the sentence window and stay.
   "Open" is said at once. "Close" is said after CLOSE_SETTLE_MS without another open: an engine that pages or scrolls its
   backlog may close and reopen it in one step, and the line must not blink in between.
   Lines laid out for the backlog page are the engine's to keep out of the dialogue stream (SiglusEngine: add_msg's caller;
   KiriKiri: #2035); this module only moves the reader's line. */
const CLOSE_SETTLE_MS=300;
const LINE=/^ToMe_ENGINE_LOG engine=([a-z0-9]{2,12}) ev=(open|close)$/;
function parse(line){const m=LINE.exec(String(line||''));return m?{engine:m[1],open:m[2]==='open'}:null;}
function state(h){return h.engineLog??={open:false,engine:null,timer:null};}
function say(h,S,open){
 clearTimeout(S.timer);S.timer=null;
 if(S.open===open)return;
 S.open=open;h.trace?.('engine backlog '+(open?'open':'closed')+' ('+S.engine+')');
 h.emit({type:'hookDialog',engine:S.engine,visible:!open,settled:true,reason:'backlog'});
}
function receive(h,line){
 const m=parse(line);if(!m)return;
 const S=state(h);
 if(m.open){S.engine=m.engine;say(h,S,true);return;}
 if(!S.open||S.engine!==m.engine){clearTimeout(S.timer);S.timer=null;return;}
 S.closedAt=h.now?.()||0;
 clearTimeout(S.timer);S.timer=setTimeout(()=>say(h,S,false),CLOSE_SETTLE_MS);S.timer.unref?.();
}
/* another process is bound, or the engine started over: a backlog said open is closed (the line comes back) */
function reset(h){const S=h.engineLog;if(!S)return;clearTimeout(S.timer);if(S.open)say(h,S,false);h.engineLog=null;}
/* 2026-12-26 (cloud run of a YU-RIS game: back from the backlog, the line went away again half a second later and stayed away). The click that
   closed the backlog changed the whole picture, which looks just like a page of the game's put over the line (native/GameSceneProbe.cs). The
   engine said what that click did. EARLY: the click is noticed on the bridge's next round, so the engine can be the first to know. */
const EARLY=250;
const closedBy=(h,input)=>input>0&&h?.engineLog?.closedAt>=input-EARLY;
module.exports={parse,receive,reset,closedBy,CLOSE_SETTLE_MS};
