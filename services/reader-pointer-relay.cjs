// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-11 (QQ 2026-12-10, 新手引导点不动 at high display scaling): over a game, a press on MeguLit's layer is kept from the game by the
   pointer gate (native/ReaderPointerGate.cs) and relayed to the reader page: bridge -> this service -> desktop/src/reader_pointer.rs ->
   DevTools Input.dispatchMouseEvent, which takes CSS px. The press arrives in the layer's physical pixels.

   One owner for the conversion: the reader page. It already turns its CSS px into physical px with its own devicePixelRatio for the
   hit regions (web/reader/modules/interaction.js) and sends that ratio with them; a relayed press is turned back with the same ratio
   (cssX, cssY). The desktop side used to divide by its window scale factor times the page zoom, which is the same number only while
   Windows and WebView2 agree on the layer's monitor (mixed DPI, a layer spanning monitors, a scale change not yet applied).

   Each relayed press and release is also logged to logs/reader-pointer.log with how long it waited between the gate and this
   service (waitMs, the bridge stamps the moment it took the press) and how long this service's event loop was held since the
   previous one (loopMaxMs): a press the page never saw is then told apart from one that waited behind other work. Numbers only. */
const path=require('node:path'),logSink=require('../core/log-sink.cjs');
const validRatio=v=>Number.isFinite(v)&&v>=.25&&v<=8?v:0;
/* the event for the desktop side, with the press in the page's CSS px when the page has said its ratio */
function relayPoint(message,pageRatio){
 const ratio=validRatio(pageRatio),x=Number(message?.x),y=Number(message?.y);
 if(!ratio||!Number.isFinite(x)||!Number.isFinite(y))return message;
 return {...message,cssX:x/ratio,cssY:y/ratio};
}
let loop=null;
function loopDelay(){
 if(!loop){try{loop=require('node:perf_hooks').monitorEventLoopDelay({resolution:10});loop.enable();}catch{loop=false;}}
 if(!loop)return null;const max=Math.round(loop.max/1e6);loop.reset();return max;
}
const LOGGED=new Set(['mousePressed','mouseReleased','lookupDragStart','lookupDragEnd']);
function relayLog(root,message,pageRatio,now=Date.now()){
 if(!root||!LOGGED.has(message?.kind))return null;
 const sent=Number(message.sent),entry={at:new Date(now).toISOString(),type:'relay',kind:message.kind,button:Number.isInteger(message.button)?message.button:-1,
  waitMs:Number.isFinite(sent)&&sent>0?Math.max(0,now-sent):null,loopMaxMs:loopDelay(),ratio:validRatio(pageRatio)||null};
 try{logSink.append(path.join(root,'logs','reader-pointer.log'),JSON.stringify(entry)+'\n',{rotate:1<<20,rotateSuffix:'.1'});}catch{}
 return entry;
}
/* start measuring at once, so the first press already says how the loop has been */
loopDelay();
module.exports={relayPoint,relayLog,validRatio};
