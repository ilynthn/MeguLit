'use strict';
// Automatic hiding of the reading layer when the game shows no dialogue.
// CS2 (ISLAND) reports its message sprite's visibility (ToMe_DIALOG). The sprite blinks off and on within one draw
// burst for every line, so only an "off" that lasts 600 ms with no "on" and no new line hides the layer (OP, CG,
// window hidden); markers and screen comparison are not used while the engine reports this.
// Never hides on a reading pause alone. Modes:
//  hook   – only an explicit empty-text signal from the hook hides it
//  visual – calibrated dialog-box edge comparison
//  marker – the game's waiting marker (▼): once it has been seen for the current line and then
//           disappears without a new line following, the dialogue box is gone (CG, menu, transition).
//           If the marker is never seen for a line, nothing is hidden.
/* 2026-11-19 (user: Alt+T kept switching the subtitles and the game's text box, after more than twenty fixes). One place
   decides whether the reading layer shows: set(). Every caller names its source. FACT sources are what the game or the
   player really did (engine signal, hook text, a new line, choices, settings, a key or click); every other source, also
   one added later and not listed here, is an INFERENCE from what the screen looks like (wait marker, box probes, scene
   compare). While the context is frozen (MeguLit's menu or a word card is open, the game is not in front, and SETTLE ms
   after the game is back) an inference can neither hide nor show the layer and collects no evidence: opening or closing
   the Alt+T menu changes focus, z-order and the picture the probes read, and each earlier fix closed only the one probe
   that had just misread it. */
const FACT=new Set(['engine','hook','line','choices','config','bind','input','return']),SETTLE=500,RETURN=2500,ANSWERED=250;
/* the engine's own word that it draws the line again (core/engine-body.cjs, page typed also core/hook-native.cjs and core/rpgm-source.cjs) */
const ENGINE_BACK=/^scene page (?:put back|typed)$/;
class Immersion{
 constructor(emit,now=Date.now){this.emit=emit;this.now=now;this.thawAt=0;this.deferred={};this.visible=true;this.pending=null;this.enabled=false;this.mode='hook';this.target='';this.markerPresent=false;this.resetLine();}
 // markerPresent mirrors the screen and is kept: the native side reports only changes, and a new line's marker is
 // often detected a little before the hook text arrives.
 resetLine(){this.lineAt=this.now?this.now():0;/* 2026-11-19 (1.4.17 live, 千恋＊万花 / 死に逝く君: the subtitle vanished ~30 s into a line the player was still reading, the animated wait marker no longer detected) a line the player's own click or key brought up is read by hand: no marker loss alone closes it */const byHand=this.inputAt!=null&&this.lineAt-this.inputAt<3000;/* 2026-12-26: one line without a click between lines read by hand is a click that was not seen (a busy PC), not the game's auto mode */this.manualLine=byHand;this.missedClick=!byHand&&this.lastByHand===true;this.lastByHand=byHand;this.lineLength=0;this.markerSeen=false;this.markerGoneAt=0;this.drawnAt=0;this.markerAdvanceAt=null;this.markerReturnAt=0;this.typing=false;this.lineReadyAt=this.lineAt;this.currentText='';}
 frozen(){return this.contextActive===false||this.menuOpen===true||this.thawAt>0&&this.now()<this.thawAt;}
 /* 2026-11-19 (user, 千恋＊万花: the original showed for a moment now and then). The reading layer is away because the game's text window is
    not on screen: the game took it away for a staged pause (log 11:20:44.415 "text window hidden: box 73%, picture 0%", the next line 2.8 s
    later) or changed the scene (11:20:32.916 "scene changed 80%, box 59%"). There is no text to give back to the game then, and giving it
    back made the game draw the next line itself before the hide was on again. Not this: a skip (the game shows its own fast-forward),
    a marker or a focus change, where the layer is away while the game's text is still there to read. */
    /* 2026-11-21 (owner's recording 08:28, 千恋＊万花 incr11, hook-diagnostics 23:28:17.47-21.31): a skip counts too, until the next line shows the
    layer. The hide layers stand down while the key is held anyway (the game shows its own fast-forward); the layer was hidden for the skip at
    17.88, the key let go at 19.06, the next line delivered after the skip burst settled (20.07) and shown 0.7 s later (20.80): 1.6 s of
    "lost" samples had passed, the bridge gave the text back at 20.49 and the game drew 「観光に来たわけじゃないんだから…」 itself under the
    returning layer until 21.31. A layer away for a skip has nothing to give back either. */
 /* 2026-12-22 (TRUE REMEMBRANCE live): so does a layer with no line at all, before the first one or after a page was retired, in a game
    whose profile says so (hide.awayWithoutLine, awayWithoutLine() set by the reader service). The title screen's marker went, 1.6 s of
    "lost" samples passed over a black screen, and the game drew the first line itself. */
 /* 2026-12-24 (NScripter): and one that left with the game's own text window, said by the engine, in the same games: a line that
    comes after a menu or a scene without the window was drawn by the game itself. */
 /* enginePage (reader service, core/overlay-placement.cjs): an engine that reports its cleared line knows better than the wait marker. While
    it says the line stands, a marker that blinks out after a click hides nothing (the page was hidden 1.2 s into a line still on screen,
    and the game drew the next one itself); once it says the line is gone, there is nothing to give back. */
 awayByDialog(){return this.visible===false&&((this.currentText===''||this.engineSignal===false&&this.reason==='engine')&&this.awayWithoutLine?.()===true||this.enginePage?.()===false||this.reason==='skip'||this.skipAt==null&&(this.windowHidden===true||this.sceneHidden===true&&!this.sceneLost||this.coverHidden===true));}
 /* how much longer (ms) the reader's window may stay up without a line: the line has gone from the game's page and nothing else has happened,
    so the next one is on its way. Not a scene, a page of the game's over the line, a cover gone or a skip.
    windowPast: the text window was away, and a line has been shown since. The probe does not always say that the window is back, and every line
    after that counted as one whose window is away (2026-12-25, cloud run: 160 ms of empty box).
    unread: no line of this run has come yet. The title screen and the question before a save is loaded take far longer than a pause between
    two lines; the window was put away under them, and putting it up again was 0.9 s of an empty box at the very first sentence (2027-01-01,
    Fate/stay night REMASTERED: a save loaded after a restart). */
 waitsForLine(ms){if(this.visible!==false||!/^(?:hook|leave|engine|marker)$/.test(this.reason||'')||this.sceneHidden||this.windowHidden&&!this.windowPast||this.coverHidden||this.skipAt!=null)return 0;return this.unread?ms:Math.max(0,this.awayAt+ms-this.now());}
 /* 2026-12-25 (KiriKiri live: back from the settings page neither the game's text nor MeguLit's stood there). The engine still has the line
    on its page and the player did something under the changed picture; the scene probe looks for RETURN ms after that (native
    ObservationPlan.ReturnWindowMs). Not found by then: the line may be on screen without the layer, so the game gets its text back. */
 sceneSearch(){if(this.sceneHidden&&!this.sceneLost&&this.inputAt!=null&&this.inputAt>this.sceneAt&&this.now()-this.inputAt>=RETURN&&this.enginePage?.()===true)this.sceneLost=true;}
 /* an inference that arrived while frozen: a hide is dropped, a "shown again" of the text window or the scene is kept for the thaw */
 refuse(source,visible,why=''){if(visible&&(source==='window'||source==='scene'||source==='cover'))this.deferred[source]=why;else delete this.deferred[source];this.onDecision?.({refused:true,source,visible,why,frozen:this.contextActive===false?'context':this.menuOpen?'menu':'settling'});return false;}
 /* the menu was opened or closed (reader service): frozen while it is open and for a while after, with or without a native context report */
 menu(open){this.menuOpen=open===true;this.freeze();}
 freeze(ms=900){this.thawAt=Math.max(this.thawAt,this.now()+ms);this.forget();}
 forget(){this.markerReturnAt=0;this.markerSeen=false;this.markerGoneAt=0;this.drawnAt=0;this.inputAt=null;if(this.pending&&!FACT.has(this.pending.source))this.pending=null;}
 /* 2026-11-19 16:17 (user: back from another window, nothing was left). A hide that rested only on a missing wait marker
    (the weakest inference) does not outlive leaving and coming back: its evidence was thrown away when the context
    froze, so nothing could ever lift it again before the next line. The player coming back is a fact: the current line
    shows; the probes start over and may hide it again on fresh evidence. A hide the engine, the scene or the text
    window asked for stays, and so does one while the player holds skip. */
 thaw(){this.thawAt=0;this.forget();const d=this.deferred;this.deferred={};if('window' in d)this.window(true,d.window);if('scene' in d)this.scene(true,d.scene);if('cover' in d)this.cover(true,d.cover);
  if(!this.visible&&this.hiddenByMarker&&!this.sceneHidden&&!this.windowHidden&&this.skipAt==null&&!(this.engineLive()&&this.engineSignal===false)){this.hiddenByMarker=false;this.set(true,'','return');}
  if(this.markerPresent)this.marker(true);}
 configure(v){const enabled=v.immersion===true,mode=['hook','visual','marker'].includes(v.dialogDetection)?v.dialogDetection:'hook';if(enabled!==this.enabled||mode!==this.mode){this.enabled=enabled;this.mode=mode;this.pending=null;this.skipAt=null;this.sceneHidden=false;this.coverHidden=false;this.resetLine();if(enabled&&this.engineSignal===false)this.evidence(false,'engine');else this.set(true,'','config');}}
 bind(target){if(target!==this.target){this.target=target;this.unread=!!target;this.resumeAt=0;this.pending=null;this.markerPresent=false;this.engineSignal=null;this.engineText=undefined;this.skipAt=null;this.sceneHidden=false;this.coverHidden=false;this.thawAt=0;this.menuOpen=false;this.deferred={};this.resetLine();this.set(true,'','bind');}}
 /* 2026-11-13 choices on screen (hookChoices): MeguLit draws over them, so the reader is not hidden while they are up */
 /* 2026-12-23 (Tokyo Pandora Gate live): the text window was gone while the player walked, then a question and its options came 0.64 s
    apart. The question was still waiting for its 0.7 s (showWhenDrawn), so the options took it for the old line of a hidden window and
    dropped it for as long as they stood. Options on screen are drawn: a new line still waiting is shown with them. */
 /* 2026-12-25 (NScripter's own backlog opened at a choice): on the way back the engine puts its text window up and the options right after it, before
    the window's own 150 ms (resumeAt) are over. The line above the options is back with them, not left out for as long as they stand. */
 /* left: the engine took its options off the screen and no line came with that. The window it had put away before them is still away, so is the line */
 choices(on,left=false){this.choiceUp=on===true;if(this.choiceUp)this.drawn();if(this.choiceUp&&!this.visible&&this.resumeAt&&this.engineSignal===true)this.set(true,'','engine');if(this.pageOver){if(!this.choiceUp)this.choiceOnly=false;return;}if(this.choiceUp&&!this.visible){this.set(true,'','choices');this.choiceOnly=true;this.emit({dialogVisible:true,choiceOnly:true});}else if(!this.choiceUp&&this.choiceOnly){this.choiceOnly=false;/* 2026-12-25 (3days（三天）, live: a name on the save page passed for options, and once they were gone the line stood on that page and took the click on its LOAD button) the reader was here for the options alone: without them it is as the engine said, its text window is away */if(this.engineSignal===false&&this.awayWithoutLine?.()===true){this.set(false,'engine','engine');return;}if(left&&(this.windowHidden||this.sceneHidden||this.engineSignal===false)){this.set(false,'window','window');return;}this.emit({dialogVisible:true,choiceOnly:false});}}
 /* a hide while choices are up keeps the reader for them but not its dialogue line (the game hid its text box) */set(visible,why='',source='unknown'){if(this.visible!==visible&&!FACT.has(source)&&this.frozen())return this.refuse(source,visible,why);if(!visible&&this.choiceUp&&!this.pageOver){if(!this.choiceOnly){this.choiceOnly=true;this.emit({dialogVisible:true,choiceOnly:true});}return;}if(visible&&this.choiceOnly&&(!this.choiceUp||source==='engine')){this.choiceOnly=false;/* 2026-12-25 (CHAOS;HEAD（混沌之脑）: a chat log stood on the screen like a list of options, and the lines the characters spoke meanwhile were hidden by the game and not drawn here) the engine says its text window is back: the line is drawn beside the options */if(this.choiceUp&&this.visible)this.emit({dialogVisible:true,choiceOnly:false});}this.reason=visible?'':why;this.showAt=0;if(visible){this.pageOver=false;this.windowPast=true;this.hiddenByMarker=false;this.coverHidden=false;this.markerAdvanceAt=null;this.markerReturnAt=0;this.hiddenByAuto=false;this.resumeAt=0;}if(this.visible!==visible){this.visible=visible;if(!visible)this.awayAt=this.now();this.onDecision?.({source,visible,why});this.emit(visible?{dialogVisible:true,...(this.choiceOnly&&{choiceOnly:true})}:{dialogVisible:false,reason:why||'unknown'});}}
 // CS2 re-sends the current line's text several times per line and again on redraws: only a different line counts as
 // a new line, or a repeat would cancel every pending hide (OP, CG) right after the sprite went off.
 input(){this.inputAt=this.now();}
 /* A game may stop drawing its waiting marker while unfocused or under our menu; that is not a hidden dialogue box. */
 context(active){if(typeof active!=='boolean'||active===this.contextActive)return;this.contextActive=active;this.markerPresent=false;this.thawAt=active?Math.max(this.thawAt,this.now()+SETTLE):0;this.forget();}
 /* Issue 127 (user: with blurred translations, hovering back and forth over them sometimes lost the subtitles). The pointer on
    MeguLit's own text means the line is being read: a marker that left meanwhile (many engines drop it while the pointer
    moves) does not hide the layer, and a marker hide already in place is lifted. */
 reading(){this.readingAt=this.now();if(this.enabled&&this.hiddenByMarker&&!this.visible&&!this.sceneHidden&&this.skipAt==null){this.hiddenByMarker=false;this.markerGoneAt=0;this.set(true,'','input');}}
 skip(held){if(!this.enabled)return;if(held){this.skipAt??=this.now();}else{if(this.skipAt!=null)this.skipped={from:this.skipAt,to:this.now()};this.skipAt=null;}}
 /* 2026-12-24 live test (沙耶の唄 (沙耶之歌)): Ctrl alone skips nothing there; the key let go, the same sentence still stood on the page and the
    layer stayed away until the next one. Two seconds without a new line after the key: nothing was skipped, the line is back. */
 skipEnded(){const s=this.skipped;if(!s||this.skipAt!=null||this.now()-s.to<2000)return;this.skipped=null;
  if(!this.visible&&this.reason==='skip'&&this.currentText&&this.lineAt<s.from&&this.enginePage?.()!==false/* the engine cleared it: nothing to come back to */&&!this.sceneHidden&&!this.windowHidden&&!this.coverHidden)this.set(true,'','input');}
 /* E422 (user, WoH: the layer still hid by itself; reader log: "scene changed 98%"). A scene hide that came before the first
    page line stayed: once the game was known as a page game every "scene back" was ignored. The page game is known from
    the hook (flowGame) before any line, and a hide already in place is lifted. */
 /* 2026-12-25 (3days（三天）, live): how a game lays out its text is a guess from its script. Taken for a page game, its title screen and save page never
    took the line away, though the scene probe had seen both. In a game nobody calibrated, an engine that says when its line leaves the page knows better. */
 isFlow(){return this.flow===true||this.flowGame?.()===true&&!(this.awayWithoutLine?.()===true&&typeof this.enginePage?.()==='boolean');}
 /* E578 (live beta39, ダストマニア, immersion off): the player hid the game's text window and MeguLit's line stayed on the bare
    picture. The text window is followed whatever the immersion switch says; a flow page has no text window. */
 /* page: one of the game's own pages, opened by the player, lies over everything (page.coveredByPage). 2026-12-25 (cloud run, the backlog opened at a
    choice): it lies over the options as well, so they go with the line and come back with it. */
 window(visible,why='window',page=false){if(typeof visible!=='boolean'||this.isFlow())return;if(this.frozen())return this.refuse('window',visible,why);this.windowHidden=!visible;if(!visible){this.windowPast=false;this.pageOver=page===true;this.pending=null;this.set(false,why,'window');}else if(!this.sceneHidden&&this.skipAt==null)this.set(true,'','window');}
 /* 2026-12-18 cover mode (owner: the frame stayed over a CG, and 像游戏原框 drew the empty box's picture there). The bridge follows the
    line's text under the frame on the game's picture (native/TextPresence.cs CoverTextWatch, after GameSentenceMiner): the text
    gone (a CG, the game's menu, the player hiding its text window) takes the frame and the line away, whatever the immersion
    switch says and on a page too (the bridge only watches while the user has cover mode on); the same text back brings them
    back, and so does a new line. An
    inference: refused while frozen like the others, and an engine that reports its own text window decides instead. */
 cover(visible,why='cover'){
  if(typeof visible!=='boolean')return;
  if(this.frozen())return this.refuse('cover',visible,why);
  if(!visible){if(this.engineLive())return;this.coverHidden=true;this.pending=null;this.set(false,why,'cover');return;}
  if(!this.coverHidden)return;this.coverHidden=false;
  /* 2026-12-18 (euphoria, right click hide/show): the line's own text seen back under the frame is the text window back, so the
     scene probe's window or scene hide it outlived goes with it (that probe watches a paused capture and never reports the return) */
  this.windowHidden=false;this.sceneHidden=false;
  if(this.skipAt==null)this.set(true,'','cover');
 }
 scene(visible,why='scene',recover=false){
  if(typeof visible!=='boolean')return;
  /* 2026-12-26 (Light.vn, cloud runs: at the options, a right click put the text window away and the next one brought it back). The line was cleared, so
     the reader stayed for the options alone, and the picture's word for a scene does not end that; the engine's does, or the box stands empty.
     It ends the text window's hide as well, whatever the immersion switch says: the scene probe is told and says no more of it */
  const engine=visible&&ENGINE_BACK.test(why);
  if(!this.enabled&&!(engine&&(this.windowHidden||this.choiceOnly)))return;
  if(this.frozen())return this.refuse('scene',visible,why);
  if(this.isFlow()){if(this.sceneHidden){this.sceneHidden=false;if(this.skipAt==null)this.set(true,'','scene');}return;}
  // The marker disappeared on the way into the menu. Its old timeout
  // cannot disprove a confirmed return. Keep the live presence signal.
  if(recover&&visible&&this.sceneHidden){this.markerSeen=false;this.markerGoneAt=0;this.drawnAt=0;}
  this.sceneHidden=!visible;this.sceneLost=false;this.sceneAt=this.now();
  if(!visible){this.pending=null;this.resumeAt=0;this.set(false,why,'scene');}
  else{if(engine)this.windowHidden=false;if(this.skipAt==null)this.set(true,'',engine?'engine':'scene');}
 }
 /* E323: a flow page (WoH) has no dialogue box; the box probes (auto box, scene) hid and showed the layer at random there. */
 source(text,engine,origin){
  // A confirmed page end also retires the duplicate check. A title
  // screen can be followed by a load of exactly the same sentence.
  if(text===''&&origin==='page-retired'){this.resetLine();return;}
  const flow=engine==='nvl';if(flow&&this.sceneHidden){this.sceneHidden=false;this.hiddenByMarker=false;this.hiddenByAuto=false;}this.flow=flow;if(this.sceneHidden&&text===this.currentText){/* laid out anew since the scene went (core/gal-native.cjs putSince) */if(!text||this.putSince?.(text)!==true)return;this.resetLine();}/* E282 (user: 爱上火车 kept the layer on the title screen): KiriKiri redraws hand the same line over again and again; only a different line restarts the line timers */if(engine!=='cs2'&&!this.withdrawn&&typeof text==='string'&&text.trim()&&text===this.currentText&&this.now()-this.lineAt<60000)return;/* 2027-01-01 (a save loaded from the title): the sentence was taken back with the stream it had come down, and came down the right one at once. As the line already there it did not stop the hide that waits 0.6 s */if(typeof text==='string')this.withdrawn=text==='';if(engine==='cs2'&&typeof text==='string'){if(text===this.engineText)return;this.engineText=text;}if(engine==='cs2'){this.engineSignal=true;this.pending=null;}if(typeof text==='string'&&text.trim()){this.pending=null;this.unread=false;this.resetLine();this.currentText=text;this.lineLength=[...text].length;this.lineReadyAt=this.lineAt+Math.min(15000,Math.max(0,(this.lineLength-40)*35));this.sceneHidden=false;this.coverHidden=false;if(this.skipAt==null)this.showWhenDrawn();}else if(typeof text==='string'&&text==='')this.evidence(false,origin==='leave'?'leave':'hook');}
 /* E277 (user, 2026-11-09): the hook often reads the next line while the game is still in a transition or on a black
    screen, and the layer showed before the game drew a single character. While the layer is auto-hidden, a new line
    shows it only once something proves it is on screen (wait marker, dialog box, engine signal, scene) or after
    0.7 s at the latest, so games without those signals still show it. */
 /* engineDrew (reader service, draw.engineBody): the engine has already said where the line it left undrawn stands on its page */
 /* 2026-12-26 (cloud run of a CatSystem2 game: every line after its window had been away stood empty 0.2 s longer than the game's own): the engine
    has said that its text window is up again and that is only waiting out a blink (resumeAt, 150 ms). A new line in that window is no blink.
    Not the GPU layer's window: that layer says itself when the new line is on its page (lineDrawn), and the page has to be there first. */
 /* 2027-01-02: and while the reader's window is kept for the next line (waitsForLine), no word of the game's about its text window. Since the sentence
    itself goes with a hide (host-surface.css megulit-dialog-gone) those 0.7 s were an empty page at the start of the new line. Not where the game
    shows its own text: there is something to read meanwhile. */
 awaited(){return this.gameTextHidden?.()===true&&/^(?:hook|leave|marker)$/.test(this.reason||'')&&this.waitsForLine(4000)>0;}
 windowUp(){return this.resumeAt>0&&this.engineSignal===true&&this.engineBy!=='gpu';}
 showWhenDrawn(){if(!this.enabled||this.visible||!this.sceneHidden&&this.skipAt==null&&(this.engineDrew?.()===true||this.windowUp()||this.awaited())){this.set(true,'','line');return;}this.showAt=this.now()+700;}
 /* 2026-12-23 (塩味の夢の中（在咸味的梦中）, TyranoScript: the reader's text went away in the middle of every sentence) a page that reports its line
    while it types (page.lineAhead) clears it and types the next one at once, while its text arrives as a source only when it is typed out. The
    clear alone hid the reader 350 ms into the typing, and the game's text is hidden: nobody drew the sentence. The page drawing a
    new sentence takes that hide back, and one that was only inferred from the picture; the text window or scene gone, or a skip, stays. */
 /* 2026-12-25: so does one whose text was withdrawn (leave) while the engine has it on its page. The mark that has gone was the last line's: it says
    nothing about this one. */
 /* 2027-01-02 (an RPG Maker VX game, cloud run): a text window that was away before another line was shown is over (windowPast). It counted for the rest of the
    run, and the same sentence said again, which is no new source, stood in an empty box until the page was turned: 7 of 41. */
 lineDrawn(){if(/^(?:hook|leave)$/.test(this.pending?.source))this.pending=null;this.markerSeen=false;this.markerGoneAt=0;if(!this.visible&&/^(?:hook|leave|marker|visual|auto)$/.test(this.reason)&&!this.sceneHidden&&!(this.windowHidden&&!this.windowPast)&&this.skipAt==null)this.set(true,'','line');else this.drawn();}
 drawn(){if(this.showAt&&!this.sceneHidden&&this.skipAt==null)this.set(true,'','line');}
 reveal(text,typing){if(text!==this.currentText||typeof typing!=='boolean')return;this.typing=typing;if(typing){this.markerSeen=false;this.markerGoneAt=0;this.drawnAt=0;}else this.lineReadyAt=Math.min(this.lineReadyAt,this.now());}
 /* E411 (user, WoH: the layer kept hiding by itself). A full-screen page has no dialogue box to see: the visual box edge
    and the auto box never hide it. */
 evidence(visible,source){if(!FACT.has(source)&&this.frozen())return this.refuse(source,visible);if(!this.enabled||visible&&(this.sceneHidden||this.skipAt!=null))return;if(!visible&&this.isFlow()&&(source==='visual'||source==='auto'))return;if(this.engineLive()&&source!=='engine')return;if(visible){this.pending=null;this.set(true,'',source);}else if(!this.pending||this.pending.source!==source)this.pending={at:this.now(),source};}
 // A marker that comes back after a marker-based hide means the same line's dialogue box is back (window restored
 // after Hide W., a menu or the backlog closed): show the layer again instead of waiting for the next line.
 // The engine signal covers only the window it watches (ISLAND: the narration page). Lines drawn elsewhere (ADV box,
 // OP credits) report no visibility at all: for those lines fall back to the wait marker instead of never hiding.
 /* boxKnown (reader service, HookNative.textBoxKnown): an engine that reports every change of its text window is asked for as long as the
    line stands. 2026-12-24 (CatSystem2 live): its wait marker blinks, the picture took that for a closed window 1.4 s into a line, and the
    game's text was hidden: an empty box. */
 engineLive(){return this.boxKnown?.()===true||this.engineSignal!=null&&(this.engineAt||0)>=this.lineAt-1500;}
 /* settled (2026-12-06, Artemis): the sender has already waited out a window that only blinks (core/artemis-dialog-layer.cjs), so its "away" hides at once instead of after the 600 ms a raw engine signal waits */
 engine(visible,engine,settled=false){if(!/^[a-z][a-z0-9_-]{1,40}$/i.test(engine||'')||typeof visible!=='boolean')return;this.engineAt=this.now();this.engineSignal=visible;this.engineBy=engine;/* 2026-11-12 (user: our text must do what the game's does) when the engine itself shows or hides its text window, so do our lines, whatever the immersion setting */if(!this.enabled){this.set(visible,visible?'':'engine','engine');return;}if(visible){this.drawn();if(this.sceneHidden||this.skipAt!=null)return;this.pending=null;if(this.visible)this.set(true,'','engine');else if(!this.resumeAt)this.resumeAt=this.now()+150;}else{this.resumeAt=0;if(settled===true){this.pending=null;this.set(false,'engine','engine');}else this.evidence(false,'engine');}}
 // E263: the auto-calibrated box probe (any game, no setup). A visible wait marker or an engine signal wins.
 autoBox(visible){if(!this.enabled||typeof visible!=='boolean'||this.engineLive()||this.isFlow())return;if(this.frozen())return this.refuse('auto',visible);if(visible){this.drawn();if(this.hiddenByAuto){this.hiddenByAuto=false;if(!this.sceneHidden&&this.skipAt==null)this.set(true,'','auto');}if(this.pending?.source==='auto')this.pending=null;return;}if(this.typing||this.present())return;this.hiddenByAuto=true;this.evidence(false,'auto');}
 marker(present){
  if(this.contextActive===false||this.engineLive())return;
  // Keep the screen mirror while settling. Only draw conclusions after thaw.
  this.markerPresent=!!present;
  if(!present)this.markerReturnAt=0;
  if(this.frozen())return;
  if(present)this.drawn();
  if(this.typing||this.now()<this.lineReadyAt)return;
  if(!present){if(this.markerSeen)this.markerGoneAt=this.now();return;}
  this.markerSeen=true;
  if(!this.hiddenByMarker||!this.enabled||this.mode!=='marker'||this.sceneHidden||this.skipAt!=null)return;
  // Long after an advance a brief animation (e.g. a title card) can look like a
  // marker. Require a sustained return for the old line only. A new source,
  // user reading or an ordinary hover still brings the text back immediately.
  if(this.markerAdvanceAt!=null&&this.now()-this.markerAdvanceAt>2500){if(!this.markerReturnAt)this.markerReturnAt=this.now()+1500;}
  else this.set(true,'','marker');
 }
 markerDrawn(){if(this.frozen())return;this.drawn();if(this.engineLive()||this.typing||this.now()<this.lineReadyAt)return;this.drawnAt=this.now();this.markerSeen=true;}
 present(){return this.markerPresent||this.now()-this.drawnAt<1500;}
 tick(){
  if(this.thawAt&&this.contextActive!==false&&!this.menuOpen&&this.now()>=this.thawAt)this.thaw();
  if(!this.enabled)return;
  if(this.skipAt!=null&&this.now()-this.skipAt>=350){this.set(false,'skip','input');return;}
  this.skipEnded();
  this.sceneSearch();
  if(this.sceneHidden)return;
  /* undrawn (reader service, core/engine-body.cjs): the engine tells the window by the characters of the message, so a line that has none on the
     screen has gone with it (WHITE ALBUM2（白色相簿2）, skipping: the line was read just after its window had left, and it stood over the next scene) */
  if(this.showAt&&this.now()>=this.showAt&&this.undrawn?.()!==true){this.set(true,'','line');return;}
  // A show precedes a new line. Let its confirmed source replace the old page before restoring the layer.
  if(this.resumeAt&&this.now()>=this.resumeAt){this.resumeAt=0;this.set(true,'','engine');}
  if(this.pending&&this.now()-this.pending.at>=(this.pending.source==='engine'?600:350)){const why=this.pending.source;this.pending=null;this.set(false,why,why);return;}
  if(this.engineLive()||this.frozen())return;
  if(this.hiddenByMarker&&this.markerPresent&&this.markerReturnAt&&this.now()>=this.markerReturnAt&&this.skipAt==null)this.set(true,'','marker');
  /* E411: on a full-screen page the wait marker leaves at every click while the page's text stays (reader log: "marker"
     hides every few seconds); its absence is no sign that the text is gone. Skip and the page's own lines still decide. */
  if(this.isFlow())return;
  if(this.typing||this.now()<this.lineReadyAt)return;
  // A marker still on screen 0.4 s into a line belongs to this line (the previous one is cleared when the game advances).
  if(this.mode==='marker'&&!this.markerSeen&&this.markerPresent&&this.now()-this.lineAt>=400)this.markerSeen=true;
  if(this.mode!=='marker'||!this.visible||!this.markerSeen||this.present())return;
  // The marker has left: give the next line time to arrive (clicking on normally produces it within ~0.2 s).
  if(this.enginePage?.()===true)return;
  const gone=Math.max(this.markerGoneAt,this.drawnAt?this.drawnAt+1500:0);
  /* E277: 0.6 s, not 1.2 s (user: the layer stayed up well into the transition) */
  /* #114 (user: hovering a game's own settings button, or a button outside the window, made the layer vanish): many
     engines drop the wait marker while the pointer is over their buttons. Without a click, Space or Enter in the game
     shortly before, a missing marker only hides after 8 s (auto mode, a long hover); after such an advance input 0.6 s. */
  /* 2026-12-26 (千恋＊万花（千恋万花）, a slow PC: the box stood empty for seconds, 2 lines in 8). The click that brought this line was taken for one
     that left it: the last line's marker was still in the picture when the line came, and its going hid the new line. Only a click after the
     line came leaves it; the bridge may report the click that brought it a moment late (ANSWERED).
     Only for a line the engine has put in its text window (enginePlaced, reader service): the settings page's sample text comes the same way,
     and there the marker went because the box did. That holds where the engine says what stands in its text window. Where it never does
     (enginePlaced null), the same was done to real lines: 2027-01-02, うみねこのなく頃に EP1（海猫鸣泣之时）, whose marker stands behind the last
     character, in another place on every line: half of the lines went at their own click, one for 18 s. */
  const says=this.enginePlaced?.(this.currentText)??null,placed=says===true,unread=this.gameTextHidden?.()===true;
  const advanced=this.inputAt!=null&&(!placed&&!(says===null&&unread)||this.inputAt>this.lineAt+ANSWERED)&&this.inputAt>=gone-2500&&this.inputAt<=gone+600;
  if(this.readingAt!=null&&this.now()-this.readingAt<3000)return;
  /* gameTextHidden (reader service): the game does not show its own text, so a line taken away is nowhere to be read. A marker that is not seen is
     no more than that; without a click that leaves the line it takes nothing away, however long */
  if(gone&&this.now()-gone>=(advanced?600:this.manualLine||placed&&this.missedClick||unread?Infinity:8000)){
   if(this.set(false,'marker','marker')!==false){this.hiddenByMarker=true;this.markerAdvanceAt=advanced?this.inputAt:null;this.markerReturnAt=0;}
  }
 }
}
module.exports={Immersion,FACT,SETTLE};
