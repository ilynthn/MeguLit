// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 (ピオフィオーレの晩鐘 -Ricordo-, Artemis IET). The EmbedArtemis hook reports the text the game prints and nothing
   about the text window, so the reader kept the last line where the game shows none: over the notice, the logos and the
   title after a soft reset (the engine's own key, or [reset]) and under the full-screen menu.

   The game's scripts say all of it themselves. The text window is one top-level layer (profile source.artemisDialogLayer,
   this game's POSZ_MAIN_WIN = 900) and the hook reports what the script tags do to top-level layers
   (native/megulithook/ArtemisTags.h -> HookBridge 'hookArtemisLayer'):
     visible  [lyprop id=900 visible=0/1]   the menu, the save and load screens and "hide window" switch the window off and on
     del      [lydel id=900]                the window is closed: a scene change, another window type, another speaker
     msg      [chgmsg id=900.1]             text is about to be printed into the window: it exists
     boot     the engine's boot routine     a reset or a load: every layer is gone and the boot script starts over

   The window is on screen when its layer exists and is not switched off. That is said to the reader as the engine's own
   'hookDialog' (the interface KiriKiri and CatSystem2 already use): the line leaves with the window and comes back with it.

   Between two lines of different speakers the scripts close the window and open a new one: measured live, [lydel id=900]
   and the next [lyprop id=900 visible=1] are 81 to 88 ms apart, on every such line. That is no absence. "Away" is said only
   once it has lasted SETTLE_MS; "back" is said at once and takes a pending "away" with it. The message carries settled:
   the reader need not wait out a blink a second time (core/immersion.cjs engine).

   Only the reader's layer follows this (as with the GPU page): engineDialog is left alone, so no line is ever taken for art
   text because of it. */
const SETTLE_MS=300;
function root(h){const id=h.profile?.engine==='artemis'?h.profile.source?.artemisDialogLayer:null;return Number.isSafeInteger(id)&&id>=0?String(id):null;}
function say(h,S,visible){
 clearTimeout(S.timer);S.timer=null;
 if(S.said===visible)return;
 S.said=visible;
 h.trace?.('artemis text window '+(visible?'on screen':'away ('+S.why+')'));
 h.emit({type:'hookDialog',engine:'artemis',visible,settled:true});
}
function receive(h,m){
 const id=root(h);if(!id)return;
 const S=h.artemisLayer??={exists:null,shown:true,said:null,timer:null,why:''};
 if(m.ev==='boot'){S.exists=false;S.shown=true;S.why='reset';}
 else if(m.ev==='del'&&m.id===id){S.exists=false;S.shown=true;S.why='closed';}
 else if(m.ev==='visible'&&m.id===id&&typeof m.visible==='boolean'){S.exists=true;S.shown=m.visible;if(!m.visible)S.why='switched off';}
 else if(m.ev==='msg'&&typeof m.id==='string'&&m.id.startsWith(id+'.'))S.exists=true;
 else return;
 if(S.exists&&S.shown){say(h,S,true);return;}
 if(S.said===false||S.timer)return;
 S.timer=setTimeout(()=>{if(h.artemisLayer===S)say(h,S,false);},SETTLE_MS);
 S.timer.unref?.();
}
/* the bound process changed: what was said about the old window no longer holds, and a hidden line is shown again so the
   next game does not start under it */
function reset(h){
 const S=h.artemisLayer;h.artemisLayer=null;if(!S)return;
 clearTimeout(S.timer);
 if(S.said===false)h.emit({type:'hookDialog',engine:'artemis',visible:true,settled:true});
}
/* the scripts have said whether the text window is on the screen: the picture (a wait marker that blinks) is not asked (core/hook-native.cjs textBoxKnown) */
const known=h=>typeof h.artemisLayer?.said==='boolean'&&root(h)!==null;
module.exports={receive,reset,known,SETTLE_MS};
