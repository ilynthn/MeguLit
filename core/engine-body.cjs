// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.engineBody: the dialogue an engine's own text layout left undrawn, drawn by the reader where the engine put it, for a game
   nobody calibrated. The engine side (native/megulithook/SiglusDraw.h, BgiDraw.h, MajiroDraw.h, MagesDraw.h, MalieBody.h, NexasBody.h) knows each character
   and its place on the game's canvas; this module makes one ToMe_CHARS record a message of it and reports the page's end:
     - one message (what the game shows up to a click wait) is one line; its rows may come one record after another,
     - a page keeps its messages until the engine clears it (a full screen text page shows several paragraphs together), then the
       last line is sent once more, empty and not hidden (page.reportClear).
   Nothing here touches the game, and nothing goes out while MeguLit does not hide the game's text.
   All of them but Siglus say it in one record format (HookBridge EngineInfo 'hookEngineDraw'; the readings of a message come first):
     ToMe_DRAWRUN engine=<e> ruby=<message> at=<first character> n=<characters> text=<reading>
     ToMe_DRAWRUN engine=<e> body=<message> at=<characters before this record> canvas=<w>,<h> size=<h> color=<aarrggbb|-: not known> [edge=<rrggbb: its outline>]
       pen=<x,y,w;...> text=<one character a pen>
       a message said again from its first character, with the same text, stands at other places now (its window moved)
     ToMe_DRAWRUN engine=<e> typing=<message> at= ...   like body=, for characters still being typed: painted, never read as a line
     ToMe_DRAWRUN engine=<e> shown=<message> at= ...    like body=, for a message the game draws itself while nothing is hidden
     ToMe_DRAWRUN engine=<e> cleared=<message>
     ToMe_DRAWRUN engine=<e> restored=<message>         the hide was withdrawn: the page up to that message is the game's own again
     ToMe_DRAWRUN engine=<e> window=0|1                 the game took its text window away with the page still on it (a menu, its backlog,
                                                        save and load) or put it back: the reader's page goes and comes with it. BGI also says 1
                                                        for the window its first line is typed into (windowTold); 2: gone with the page cleared already (NScripter)
     ToMe_DRAWRUN engine=<e> font=<weight> size=<px> face=<name>  the font the undrawn dialogue has (draw.engineWeight), before its first character
     ToMe_DRAWRUN engine=<e> loaded=<message>           the text stream's next line is the message of a save that was just loaded, not one drawn
                                                        again: it is read even if it was said before (Leaf, which says nothing else but window)
     ToMe_DRAWRUN engine=<e> ready [stream=own]         the text layout of this build was found, said once a connection; own: its line comes
                                                        from the observer's stream too */
const {formatChars}=require('./text-paths.cjs'),Profiles=require('./profiles/index.cjs'),GlyphLook=require('./glyph-look.cjs');
const ENGINES=new Set(['siglus','bgi','majiro','mages','reallive','softpal','advhd','fvp','malie','nexas','nscripter','wolf','livemaker','dxlib','cmvs','ddsystem','lightvn','horkeye','med','qlie','luca','hunex','silky','rugp','keptglyphs','gdi']);
/* the observers that read the message window themselves (native/megulithook/WolfBody.h, LiveMakerBody.h, DxLibBody.h, DDSystemBody.h, MalieBody.h, NexasBody.h, CmvsBody.h, RugpBody.h) and the stream they
   write its text to (BodyStream.h): with it there, the engine's other text hooks only repeat or cut up the same line. An engine whose
   builds differ in this (RealLive: RealliveMaxBody.h) says so when it is ready, `ready stream=own` */
const OWN_STREAM='MeguLitBody';
const ownStream=(profile,h)=>asked(profile)&&(profile.hide?.drawsHidden===true||Profiles.loadEngine(profile.engine).streamFirst===true)&&/* streamFirst: the engine is only named once its stream is there */
 (Profiles.loadEngine(profile.engine).bodyStream===OWN_STREAM||h?.engineLayout?.own===true&&h.engineLayout.engine===profile.engine&&h.engineLayout.pid===(h.gamePid?.()||0));
const MAX_CELLS=2000;/* of one record; a longer message goes on as another line of the page */
/* the profile asks for it: the engine's dialogue left undrawn at the source, its places reported */
function asked(profile){const d=profile?.draw;return ENGINES.has(profile?.engine)&&d?.engineBody===true&&(profile.engine==='nscripter'?Profiles.loadEngine('nscripter').bodyEnabled(d):(d.sourceHide&1)===1);}
/* hidingWanted is false while the text stream is still being found, but the engine side already leaves the line undrawn then (HookNative
   sourceHideWanted, the read plan): what it was told decides. The first line of a game was painted without its place otherwise */
const allowed=h=>asked(h.profile)&&(h.hidingWanted===true||(h.sourceHideSent&1)===1);
/* one game process: the numbers of the next one start over */
const bareText=t=>String(t||'').replace(/[\s\u3000]+/g,'');
const state=h=>{const pid=h.gamePid?.()||0;return h.engineBody?.pid===pid?h.engineBody:h.engineBody={pid,line:0,message:null,shown:null};};
/* cells = [{ch, rect:[x,y,w,h]}] of `message` (any key that names it), on a canvas [w,h]; more cells of the same message go on it.
   ruby = [[first cell, cells, reading]] the game sets over them */
function add(h,{engine,message,canvas,cells,color,look,ruby=[]}){
 if(!allowed(h)||engine!==h.profile.engine||!Array.isArray(canvas)||!cells.length)return;
 const s=state(h);s.placed=true;
 const last=s.message?.key===message?s.message:null;
 if(!last||last.cells.length+cells.length>MAX_CELLS){const was=last?null:sameRow(h,s,cells);s.message={key:message,line:was?.line??++s.line,from:last?last.from+last.cells.length:0,cells:[],ruby:[],at:h.now?.()||0,...(was&&{was})};}
 const m=s.message;
 m.ruby.push(...ruby.map(([at,n,reading])=>[at+m.cells.length,n,reading]));
 m.cells.push(...cells);m.canvas=canvas;m.color=color||m.color;m.look=look||m.look;s.last=m;
 /* where the text of this page begins (core/choice-look.cjs): kept once the page is emptied */
 const top=Math.min(...cells.map(c=>c.rect[1]));if(!s.begins||s.begins.over)s.begins={top,size:cells[0].rect[3],height:canvas[1]};else s.begins.top=Math.min(s.begins.top,top);
 publish(h);unsaid(h);
}
/* characters of a message the game is still typing: a prefix for painting only, under the number the whole line will have. It must never
   enter recognition, translation or history */
function typing(h,m){
 const s=state(h);s.placed=true;
 if(!m.at)s.typing={key:m.typing,cells:[],left:bareText(s.left)};
 const t=s.typing;
 if(!t||t.key!==m.typing||t.cells.length!==m.at||m.at+m.cells.length>MAX_CELLS)return;
 t.cells.push(...m.cells);t.last=m;t.at=h.now?.()||0;
 /* 2026-12-25 (徒花異譚（徒花异谭）, skipped into its opening movie): each character sent the whole line again, this process fell behind the game, and the lines went on over
    the movie for 2.6 s. Behind (HookNative.keepsUp), the characters that wait are told together */
 /* 2027-01-02 (マブラヴ（Muv-Luv）, the picture changes between two rows): the game empties its page and draws all of it again, 129 characters in 10 ms. Each of
    them sent the page so far to the reader, which showed its first one to three letters for half a second. What stood on the page that went is told
    together, once all of it is there or AGAIN_MS after it began; the rest of such a page is told once a turn.
    An opening 「 alone says nothing: most sentences of a conversation begin like the one before, and each waited with its box empty */
 const now=t.left.length>=4?bareText(t.cells.map(c=>c.ch).join('')):'',old=/[\p{L}\p{N}]/u.test(now)&&now!==t.left&&t.left.startsWith(now);
 if(old&&now.length>=4)t.again=true;
 if(h.behind||old||t.again&&now!==t.left){
  if(old&&!h.behind){if(!t.late)setTimeout(()=>tellTyped(h,s,t),AGAIN_MS).unref?.();}
  else if(!t.soon){t.soon=true;setImmediate(()=>{t.soon=false;tellTyped(h,s,t);});}
  t.late=true;return;
 }
 tellRow(h,s,t,m);
}
const AGAIN_MS=50;
function tellTyped(h,s,t){if(!t?.late)return;t.late=false;if(h.engineBody===s&&s.typing===t&&!t.gone)tellRow(h,s,t,t.last);}
function tellRow(h,s,t,m){
 const em=fontOf(h,t.cells)||knownEm(s,t.cells);/* the size the whole line will have: 21 px boxes of a 22 px font were typed at 21 and grew when the line was whole */
 const row={type:'hookCharRects',engine:m.engine,...(em?{em}:{}),line:s.message?.key===m.typing?s.message.line:s.line+1,hidden:true,typing:true,sw:m.canvas[0],sh:m.canvas[1],viewport:[0,0,0,0],rects:t.cells.map(c=>c.rect),...(m.color?{color:'#'+m.color}:{}),look:m.look,text:t.cells.map(c=>c.ch).join('')};
 t.line=row.line;GlyphLook.comes(h,row);h.lineOnPage?.(row);h.emit(GlyphLook.dress(h,row));if(first(h,s)&&!t.lets){t.lets=setTimeout(()=>{if(h.engineBody===s&&s.typing===t&&!t.gone&&first(h,s))h.layoutHold(false);},PAINTED_MS);t.lets.unref?.();}returned(h,row.text,true);comes(h,t,m.canvas);h.nativeLog?.release?.();
}
/* 2026-12-25 (Dark Blue, the first sentence after the title screen: 0.6 to 1.3 seconds of an empty box). The title or a load screen had put the
   reader away for its picture, and only the text of a sentence brought it back, which comes once the sentence is typed out. The two layers that know
   no engine leave out the dialogue page alone (KeptGlyphs.h, BodyPage.h replays), so characters typed on it are the page on the screen. A backlog can
   look like a page being typed for a moment: once a page of this process is known, only one that begins at the same height counts */
const NAMELESS=h=>['keptglyphs','gdi'].includes(h.profile?.engine);
function comes(h,t,canvas){
 if(t.came||!h.sceneAway||!NAMELESS(h)||!allowed(h)||!t.cells.some(c=>c.ch.trim()))return;
 const [,top,,size]=t.cells[0].rect,b=h.engineBody.begins;
 if(b&&b.height===canvas[1]&&Math.abs(b.top-top)>size)return;
 t.came=true;h.emit({type:'dialogScene',visible:true,box:false,reason:'page typed'});
}
/* the first message these two layers leave out: it is on nobody's screen while the reader still stands aside for the line before, which the game drew
   (3days（三天）: two seconds without a sentence, until its text had come whole). Its characters are on the reader's page by now, and the page is all
   the reader shows until the text is there */
const PAINTED_MS=50;/* the page is painted with the next frame, and the line before would flash up until then */
const first=(h,s)=>['keptglyphs','gdi'].includes(h.profile?.engine)&&!s.message&&h.state?.hookGameDraws===true&&!h.layoutFor?.();
/* 2026-12-25 (Dark Blue: found while a line was on the screen, and that line's text came a moment later: the reader drew it in its default box over the
   game's own): the two layers that know no engine take over from the next line on, and report each character they leave out. Until the first report
   of this process nothing is left out, so the line is the game's and the reader does not draw it (HookNative.lineOnPage lets it back in) */
/* 2026-12-25 (a Majiro game nobody calibrated, cloud run): the same for an engine side that has found its text layout. Its first line can be drawn before
   the page it stands on shows, so it is told late, and the reader's copy lay across the game's own for three seconds. Not where the text goes back
   blank: that line is on nobody's screen without a report */
function notYet(h){
 const own=!['keptglyphs','gdi'].includes(h.profile?.engine);
 if(!asked(h.profile)||h.preferences?.hookHide===false||own&&(h.engineLayout?.engine!==h.profile.engine||h.engineLayout.pid!==(h.gamePid?.()||0)||h.glyphBlanking?.()||h.leftOut?.(h.state?.hookSource)))return false;
 const s=state(h);return own?!s.placed:!s.typing&&!s.message;
}
/* what is reported on the page may let the reader back in: not yet, and not for the first characters of a line whose text is still on its way, or
   the line before is drawn once more, at the place of whatever was seen last (the GPU layer's: the mark that waits for a click) */
function lets(h,text){
 if(!['keptglyphs','gdi'].includes(h.profile?.engine))return true;
 const bare=t=>String(t||'').replace(/[\s\u3000]+/g,''),t=bare(text),line=bare(h.state?.hookSource);
 return !notYet(h)&&line.startsWith(t)&&(t.length>1||t===line);
}
/* The page the engine cleared last is being put on the screen again: its backlog or a menu was over it and is closed. The scene probe, which hid
   the layer for that picture, stopped looking when the page was cleared, so it is told (Dark Blue, a game that empties its window for the
   backlog: back from it, the game's text stayed hidden and nobody drew the line) */
/* 2027-01-01 (魔法使いの夜（魔法使之夜）: 「データ無し」 and 「セーブしますか？」 of the save page were taken for options, and their translations stayed on the sentence
   until the next one): what was found on the picture after this page had been cleared stood on whatever lay over it, and that is gone now. Options that
   were up before it (a right click hid both) stay, and so does what the engine or the script named itself */
function strayChoices(h,left,t){
 if(!(t.length>=4||t===left)||!left.startsWith(t)&&!(left.length>=4&&t.startsWith(left))||h.naninovelOptions||h.engineOptions)return;
 const since=h.pageClearedAt||0,shown=h.state?.hookChoices,asked=h.choice?.items||[];
 if(shown?!shown.scriptGroup&&!shown.buttonGeometry&&shown.at>=since:asked.length&&asked.every(x=>x.at>=since))h.clearChoices('the page they were not on is back');
}
function returned(h,text,typed=false){
 const s=state(h),left=s.left,t=text.trim();if(!left||!t)return;
 strayChoices(h,left,t);
 if(!left.startsWith(t)){if(!typed)s.left='';return;}/* the backlog may have been taken for a page being typed for a moment */
 if(t.length<4&&t!==left)return;
 s.left='';s.back={from:s.leftAt?.at,at:h.now?.()||0,same:s.leftAt?.top?.every((v,i)=>v===s.page?.[0]?.top?.[i])===true};h.emit({type:'dialogScene',visible:true,box:false,reason:'page put back'});
}
/* the characters typed so far of a message the reader was painting while the hide was on: the hide is off now, so the game draws that message
   itself (native/megulithook/BodyPage.h setHide says nothing of a message still typed). The reader's part of it would stand over the game's
   own until the page turns: it goes. A message that came whole keeps its line */
function untype(h){
 const s=h.engineBody,t=s?.typing;if(!t?.line||s.message?.key===t.key)return;
 const line=t.line;t.line=0;h.emit({type:'hookCharRects',engine:h.profile.engine,line,hidden:false,rects:[],text:'',retire:true});
}
/* the same font size, and the letters of a proportional font moved the middle width (a Majiro game nobody calibrated, cloud run: 31, two characters
   more and 32, and the whole line changed its size): the size first seen for boxes as high stays */
const SAME_EM=.15;
/* the font size of a row with no full-width character (「>>8」 on 素晴らしき日々's message boards): its boxes are half as wide and higher than
   the font, so the size is the one the last row with boxes as high was set in; 0: the boxes say it themselves, or nothing is known */
const WIDE=/[\u3000-\u30ff\u3400-\u9fff\uff01-\uff60]/,middle=v=>v.sort((a,b)=>a-b)[v.length>>1];
/* the engine side's own word for it (draw.bodySizeIsFont): the boxes are as high as the font it set */
const fontOf=(h,cells)=>h.profile.draw.bodySizeIsFont===true?middle(cells.map(c=>c.rect[3])):0;
function emOf(s,cells){
 const high=middle(cells.map(c=>c.rect[3])),wide=cells.filter(c=>WIDE.test(c.ch)).map(c=>c.rect[2]);
 if(wide.length){const em=middle(wide),was=(s.ems??=new Map()).get(high);if(was&&was!==em&&Math.abs(em-was)<=was*SAME_EM)return was;s.ems.set(high,em);if(s.ems.size>32)s.ems.delete(s.ems.keys().next().value);
  return wide.filter(w=>w!==em).length*3>wide.length?em:0;}/* told for every row of such a font: a sentence over two messages has one size */
 return s.ems?.get(high)||0;
}
/* the same size for a row of which only the first characters are there: too few to say a new size, so nothing is noted */
function knownEm(s,cells,exact=false){
 if(exact)return middle(cells.map(c=>c.rect[3]));
 const was=s.ems?.get(middle(cells.map(c=>c.rect[3])))||0,wide=cells.filter(c=>WIDE.test(c.ch)).map(c=>c.rect[2]);
 return was&&(!wide.length||Math.abs(middle(wide)-was)<=was*SAME_EM)?was:0;
}
/* the message's places are said again (its text window moved) */
function move(h,cells){const m=h.engineBody?.message;if(!m||!allowed(h)||cells.length!==m.from+m.cells.length)return;m.cells=cells.slice(m.from);publish(h);}
/* readings the engine sets over a message it has told already. at = where in the message they are counted from */
function readings(h,key,at,list){const m=h.engineBody?.message;if(m?.key!==key||!allowed(h)||at<m.from)return;m.ruby.push(...list.map(([i,n,reading])=>[at-m.from+i,n,reading]));publish(h);}
/* a message the page has already, said once more: its window shook or slid and rests somewhere else now. It moves, nothing is taken away */
function said(h,m){
 const s=state(h);if(!m.at)s.again={key:m.body,cells:[]};
 const a=s.again,whole=s.message;if(a?.key!==m.body||a.cells.length!==m.at)return;
 a.cells.push(...m.cells);if(a.cells.length<whole.from+whole.cells.length)return;
 s.again=null;if(!whole.from&&a.cells.every((c,i)=>c.ch===whole.cells[i]?.ch))move(h,a.cells);
}
/* a whole message comes in several records (NScripter: ten characters each) after its characters were typed one by one: the ones already typed
   stay until the records have caught up, or the first of them took the rest off the screen for a frame or two */
function typed(s,m){
 const t=s.typing,w=m.was?.cells;
 if(w&&w.length>m.cells.length&&m.cells.every((c,i)=>c.ch===w[i].ch))return [...m.cells,...w.slice(m.cells.length)];/* a row said again (redraw) */
 return !m.from&&t?.key===m.key&&t.cells.length>m.cells.length&&m.cells.every((c,i)=>c.ch===t.cells[i].ch)?[...m.cells,...t.cells.slice(m.cells.length)]:m.cells;
}
function publish(h){
 const s=state(h),m=s.message,cells=typed(s,m),text=cells.map(c=>c.ch).join('');
 if(!text.trim())return;
 const em=fontOf(h,cells)||emOf(s,cells),line={engine:h.profile.engine,line:m.line,hidden:true,...(em?{em}:{}),sw:m.canvas[0],sh:m.canvas[1],rects:cells.map(c=>c.rect),color:m.color,look:m.look,text};
 let record;
 try{record=formatChars({...line,ruby:m.ruby});}catch{record=formatChars(line);}/* a reading the record cannot carry: the line goes without */
 if(m.sent===record)return;
 m.sent=record;{h.emptiedAt=0;const page=s.page??=[],row=page.find(p=>p.key===m.key&&p.from===m.from);const box=c=>c.rect,at={top:box(cells[0]),low:box(cells.at(-1))};if(row)Object.assign(row,at,{text,ruby:m.ruby});else{const typed=!m.from&&s.typing?.key===m.key&&!s.typing.gone?s.typing.row:null;page.push(Object.assign(typed||{key:m.key,from:m.from,given:m.was?.given===true,came:h.now?.()||Date.now()},{text,line:m.line,cells,ruby:m.ruby,over:h.pageOver===true,...at}));}if(page.length>64)page.shift();}
 s.shown={engine:line.engine,line:m.line,hidden:false,sw:line.sw,sh:line.sh,rects:[],text:''};h.charRects(record);returned(h,text);
}
/* a message the game draws itself (nothing is hidden now): the reader leaves the Japanese to it, and takes its readings and translation
   away with it when the page is cleared (clear) */
function shown(h,m){
 untype(h);const s=state(h),was=s.game?.key===m.shown?s.game:null;
 if(m.at!==(was?was.cells.length:0)||m.at+m.cells.length>MAX_CELLS)return;
 const g=s.game=was||{key:m.shown,line:++s.line,cells:[]};
 g.cells.push(...m.cells);s.last=g;h.emptiedAt=0;unsaid(h);
 g.beside=allowed(h);g.told={type:'hookCharRects',engine:m.engine,line:g.line,hidden:false,sw:m.canvas[0],sh:m.canvas[1],viewport:[0,0,0,0],rects:g.cells.map(c=>c.rect),color:m.color,text:g.cells.map(c=>c.ch).join('')};
 h.emit({...g.told,...(g.beside&&{beside:true})});/* one line left to the game while it is being hidden (the skip key): its translation goes under it */
}
/* one click can put several messages on the page (素晴らしき日々's message boards: the poster's row, then the post) while the text stream hands
   over only the last of them. The ones before it are lines too and come before it: -> their texts, each given once */
function before(h,text){
 const page=h.engineBody?.page;if(!page||!allowed(h))return [];
 const bare=t=>String(t||'').replace(/[\s\u3000]+/g,''),want=bare(text);if(!want)return [];
 let at=page.length;while(at-->0&&bare(page[at].text)!==want);
 if(at<0)return [];
 const read=h.engineBody.read||[];/* the page said again after the hide was off for a moment */
 const out=page.slice(0,at).filter(p=>!p.given&&!read.includes(p.text)&&/[\p{L}\p{N}]/u.test(p.text)).map(p=>p.text);
 for(const p of page.slice(0,at+1))p.given=true;
 return out;
}
/* the text stream cuts by its own pauses, and a piece of it can begin in the middle of a message and run on into the next one (a Majiro game
   nobody calibrated, cloud run: 「俺の仕事場は…さら」, then 「されている場所にあった。」 over two messages; the second was read as a line of its own, and its
   translation lay on the first row). A message is one line: -> the text from the beginning of the message it starts in.
   Some scripts also end a message in the middle of a sentence and set the rest on the next row, a pause later (「…タイヤが鳴らす甲高い」「音。…」): the
   message above goes with it when it is long enough to be no name, has no mark that ends a sentence, and stands on the row right above */
const OPEN_MIN=10,JOIN_MAX=200;
/* the messages on the page, and the one being typed on it: the stream's pieces can be there before the message has come to rest (Dark Blue:
   the first time a character is used the game stops to draw its picture, and the stream took the pause for the end of the line; the first
   half lost its readings, and only the second was translated) */
function written(s){
 const t=s?.typing,page=s?.page;if(!t?.cells.length||t.gone||page?.some(p=>p.key===t.key))return page;
 Object.assign(t.row??={key:t.key,from:0,given:false},{text:t.cells.map(c=>c.ch).join(''),top:t.cells[0].rect,low:t.cells.at(-1).rect});
 return [...page||[],t.row];
}
function runsOn(a,b){
 const {continues}=require('./sentence-pieces.cjs'),t=a.text.trimEnd();
 return [...t].length>=OPEN_MIN&&!/[。．！？!?…―—─」』）)】\]♪☆★～~]$/.test(t)&&continues(b.text)&&!!a.low&&!!b.top&&b.top[1]>a.low[1]&&b.top[1]-a.low[1]<=a.low[3]*2.2;
}
/* 2026-12-25 (a Siglus game nobody calibrated, cloud run: 「“」, the name with its reading, 「”というのが、…」 printed 0.1 s apart): the script prints one
   sentence in several messages, each right after the last character of the one before, on the same row. Whatever the pieces end with, they are
   one sentence; read as three they were three translations, and the skip hold kept the last two back for 0.4 s. A piece that comes later has had
   its click and stays a sentence of its own */
const BESIDE_MS=900;
/* 2026-12-31 (the same game, its cloud runs read again): the script goes on once the text before is typed out, so the pause grows with that text. 1 character
   0.05 s, 7 characters 0.18 s, 17 characters 0.36 s, 23 characters 0.48 s: 20 ms a character and a frame or two. Twice that for a text speed set slower */
const CHAR_MS=40,FRAMES_MS=150;
const typedOut=a=>FRAMES_MS+[...a.text].length*CHAR_MS;
function beside(h,a,b){
 if(!a.low||!b.top||!(b.came-a.came<=Math.max(BESIDE_MS,typedOut(a)))||!String(h.profile?.layers||'').split('+').includes('engine-uncalibrated'))return false;
 const [x,y,w,size]=a.low;return Math.abs(b.top[1]-y)<=size/4&&Math.abs(b.top[0]-x-w)<=size/2;
}
/* 2026-12-27 (銀色、遥か（银色，遥远）: 「雪月と優子さんが家に引っ越してきたのは。」, a line break, 「１年前の春休み。」, and the reader had the last row alone): the script prints the rows
   of one message as texts of their own and waits for the player only after the last (Siglus: the line break command between two texts, some 30000 times in that
   game). Where the engine works like that (page.breakRunsOn), what stands on the row below, put there with no click and no pause in between, is the same line
   whatever the row above ends with. While the skip key is held every message comes without a click. The row above has to be typed out first (typedOut);
   「そうだ。」 and a sentence 0.4 s after it on the next row are two (one-row-pieces.test.cjs) */
function below(h,a,b){
 if(!a.low||!b.top||h.profile?.page?.breakRunsOn!==true||h.skipKey||!(b.came-a.came<=typedOut(a))||(h.advanceTimes||[]).some(t=>t>a.came&&t<=b.came))return false;
 return b.top[1]>a.low[1]&&b.top[1]-a.low[1]<=a.low[3]*2.2;
}
/* the readings of the pieces belong to the sentence they make (services/reader.cjs looks them up under its text) */
function keepReadings(h,line,rows){
 const pairs=[],size=t=>[...t].filter(c=>c.trim()).length;let before=0;
 for(const {text,ruby=[]} of rows){const chars=[...text];for(const [i,n,reading] of ruby)pairs.push([chars.slice(i,i+n).join(''),reading,before+size(chars.slice(0,i).join(''))]);before+=size(text);}
 if(!pairs.length)return;const map=h.sourceRuby||(h.sourceRuby=new Map());map.set(line,pairs);while(map.size>64)map.delete(map.keys().next().value);
}
const sameLine=(h,a,b)=>beside(h,a,b)||below(h,a,b);
function whole(h,text){
 const page=written(h.engineBody);if(!page?.length||!allowed(h))return text;
 const bare=t=>String(t||'').replace(/[\s\u3000]+/g,''),want=bare(text);if(!want)return text;
 const open=page.at(-1),t=h.engineBody.typing;
 if(open===t?.row&&want.length>1&&bare(open.text).startsWith(want)&&bare(open.text)!==want){open.given=true;return open.text;}
 let at=page.length,tail='';
 while(at-->0&&tail.length<want.length)tail=bare(page[at].text)+tail;
 /* the stream hands over the first row while the rows below it are on the page already */
 if(!tail.endsWith(want)){
  let i=page.length-1;while(i>=0&&bare(page[i].text)!==want)i--;
  if(i<0||!page[i+1]||!below(h,page[i],page[i+1]))return text;
  let end=i+1;while(page[end+1]&&sameLine(h,page[end],page[end+1]))end++;
  return whole(h,page[end].text);
 }
 const own=tail.length===want.length;let from=at+1,n=tail.length;
 let row=false;
 while(from>0&&(sameLine(h,page[from-1],page[from])?row=true:runsOn(page[from-1],page[from]))&&(n+=page[from-1].text.length)<=JOIN_MAX)from--;
 if(own&&from===at+1)return text;
 const rows=page.slice(from);for(const p of rows)p.given=true;
 const line=rows.map(p=>p.text).join('');h.engineBody.besideLine=row?line:null;keepReadings(h,line,rows);return line;
}
/* the line that goes to the reader now begins with the very row the last one began with, and says more: that line went on (a Majiro game nobody
   calibrated, cloud run: the script sets the second half a pause later, and the reader took the whole for a new line, emptied it and typed it again) */
/* the line whole() has just put together from pieces of one row, or from the rows of one message */
const onRow=(h,line)=>!!line&&h.engineBody?.besideLine===line;
function grown(h,text){
 const s=h.engineBody,page=written(s);if(!page?.length||!allowed(h))return false;
 const bare=t=>String(t||'').replace(/[\s\u3000]+/g,''),want=bare(text);let at=page.length,tail='';
 while(at-->0&&tail.length<want.length)tail=bare(page[at].text)+tail;
 const was=s.said;s.said=want&&tail===want?{row:page[at+1],text:want}:null;
 return !!was&&!!s.said&&was.row===s.said.row&&want.length>was.text.length&&want.startsWith(was.text);
}
/* the text is a message the engine has just put on the page and nobody read yet, whatever it says: 「…」 after 「…」 is the next piece of the
   sentence, not the last one drawn again (core/sentence-pieces.cjs) */
function fresh(h,text){
 const m=current(h,text);if(!m||m.key===h.engineBody.heard)return false;
 h.engineBody.heard=m.key;return true;
}
/* the message the engine put on the page last, when the text is that one. So 「…」, an answer, 「…」 again is a line of its own and not the one
   before the answer drawn again (core/page-text.cjs) */
function current(h,text){
 const s=h.engineBody;if(!s||!allowed(h))return null;
 const m=s.message&&!(s.typing?.key>s.message.key)?s.message:s.typing,bare=t=>String(t||'').replace(/[\s\u3000]+/g,'');
 return m&&bare(m.cells.map(c=>c.ch).join(''))===bare(text)?m:null;
}
/* the text that has just come is the message those two layers have on the page, typed out or still being typed, and it comes for the first time: it
   stands on the screen, however often it was read before (core/hook-native.cjs source: an earlier line waits 0.4 s in case it is the game's LOG) */
function here(h,text){
 const s=h.engineBody;if(!s||!NAMELESS(h)||!allowed(h))return false;
 const open=s.typing&&!s.typing.gone&&!(s.message?.key>=s.typing.key),m=open?s.typing:s.message;if(!m)return false;
 const bare=t=>String(t||'').replace(/[\s\u3000]+/g,''),want=bare(text),line=bare(m.cells.map(c=>c.ch).join('')),said=m.key+'|'+want;
 if(!want||s.handed===said||line!==want&&!(open&&Math.min(line.length,want.length)>1&&(want.startsWith(line)||line.startsWith(want))))return false;
 s.handed=said;return true;
}
/* 2026-12-25 (NScripter, cloud run: a save loaded, and its line stood there empty): the engine cleared its page and is typing this text where that page
   began. The text comes with the first characters, long before the message is whole (OverlayPlacement.turnedTo). The two layers that know no engine
   see a backlog typed too: they have here() */
function turnedTo(h,text){
 const s=h.engineBody,t=s?.typing,top=s?.leftAt?.top;if(!top||!t?.cells.length||t.gone||s.message?.key>=t.key||NAMELESS(h)||!allowed(h))return false;
 const bare=v=>String(v||'').replace(/[\s\u3000]+/g,''),line=bare(t.cells.map(c=>c.ch).join('')),at=t.cells[0].rect;
 return !!line&&bare(text).startsWith(line)&&at[3]===top[3]&&Math.abs(at[0]-top[0])<=2&&Math.abs(at[1]-top[1])<=2;
}
/* 2027-01-01 (マブラヴ（Muv-Luv）, a save loaded in a new run): the game put the line before on its page, cleared it 38 ms later and put the line of the save
   there. The text stream ran the two together (43 characters for the 36 on the page), and that took the place of the line that stood there right. What the
   engine has cleared just now and what stands on its page are both known: the cleared text in front goes, and the line begun again behind it */
const GONE_MS=3000;
function standingOnly(h,text){
 const s=h.engineBody,want=bareText(text);if(!s?.gone?.length||!want||!allowed(h))return text;
 const now=h.now?.()||Date.now(),gone=s.gone.filter(g=>now-g.at<=GONE_MS).map(g=>g.text).join(''),page=(written(s)||[]).map(p=>bareText(p.text));
 const stands=page.map((_,i)=>page.slice(i).join('')).filter(Boolean);
 if(!gone||stands.some(t=>t.startsWith(want)||want.startsWith(t)&&t.startsWith(want.slice(t.length))))return text;
 for(let n=Math.min(gone.length,want.length-1);n>1;n--){
  if(!gone.endsWith(want.slice(0,n)))continue;
  const rest=want.slice(n),line=stands.find(t=>rest.startsWith(t)||rest.length>1&&t.startsWith(rest));if(!line)continue;
  const again=rest.length>line.length&&line.startsWith(rest.slice(line.length))?line.length:rest.length;
  /* the same part of the text as it came, its white space kept */
  const all=String(text);let at=0,from=-1,to=all.length;
  for(let i=0;i<all.length;i++)if(!/[\s\u3000]/.test(all[i])){if(at===n)from=i;if(++at===n+again){to=i+1;break;}}
  h.trace?.('text of a line the engine has cleared left out: '+JSON.stringify(want.slice(0,Math.min(n,24))));
  return all.slice(from,to);
 }
 return text;
}
/* the hook folds a text of one character repeated (「…………」) to that character before it is handed over: the message the engine has just put on
   the page says how many there were */
function unfolded(h,text){
 const m=allowed(h)&&h.engineBody?.message,line=m?m.cells.map(c=>c.ch).join('').replace(/[\s\u3000]+/g,''):'',chars=[...new Set(String(text||'').replace(/[\s\u3000]+/g,''))];
 return chars.length===1&&line.length>[...text].length&&[...line].every(c=>c===chars[0])?line:text;
}
/* Wolf RPG writes a line character by character, each with its outline, and again in every picture: 「朝だ。」 comes back from the text
   conversion as 「朝朝朝朝だだだだ」 and 「朝朝だ朝だ」. Every character is one of the line's, and there more often than the line has it: no option.
   Nor is the line begun again and again, a character further each time (「おき「おきな) */
function overdrawn(line,text){
 const all=[...String(line||'').replace(/\s+/g,'')],want=[...String(text||'').replace(/\s+/g,'')];
 let at=-1,begun=0;
 for(const c of want){if(c===all[at+1])at++;else if(at>=0&&c===all[at]);else if(c===all[0])at=0;else{begun=0;break;}if(!at)begun++;}
 if(begun>1&&all.length>1&&want.length>3)return true;
 const count=t=>{const n=new Map();for(const c of String(t||''))if(c.trim())n.set(c,(n.get(c)||0)+1);return n;},has=count(line),got=count(text);
 return got.size>1&&[...got].every(([c,n])=>has.has(c)&&n>has.get(c));
}
/* a piece of the line the game is still typing, from a stream that has no whole lines (the system's text conversion: 「幸福が永遠に続けと、」, each
   character twice from the glyph calls): the sentence is not said yet, so nothing else knows that it is one, and it was looked for as an option */
function piece(h,text){
 const s=h.engineBody,t=s?.typing;if(allowed(h)&&[t,s?.message].some(m=>m?.cells&&overdrawn(m.cells.map(c=>c.ch).join(''),text)))return true;
 if(!t||!allowed(h)||s.message?.key>=t.key)return false;
 const line=t.cells.map(c=>c.ch).filter(c=>c.trim()).join(''),want=[...String(text||'').replace(/\s+/g,'')];
 const once=want.length%2===0&&want.every((c,i)=>i%2?c===want[i-1]:true)?want.filter((c,i)=>i%2===0).join(''):'';
 return !!want.length&&(line.includes(want.join(''))||!!once&&line.includes(once));
}
/* A fast skip can end on a line the text stream never hands over (素晴らしき日々: the last lines before a choice). The engine's own record says
   which message is on the page: once the skip key is up and it has stood there without its line, it is delivered from the record */
const UNSAID_MS=700,letters=t=>String(t||'').replace(/[^\p{L}\p{N}]/gu,'');
function unsaid(h){
 const s=h.engineBody;if(!s)return;
 clearTimeout(s.owed);
 if(!s.last||h.skipKey||!Profiles.loadEngine(h.profile?.engine)?.bodyStream)return;
 const {last}=s;
 s.owed=setTimeout(()=>{
  if(h.engineBody!==s||s.last!==last||h.skipKey)return;
  const text=last.cells.map(c=>c.ch).join(''),want=letters(text),said=letters(h.state.hookSource);
  /* what the skip burst handed over can be several lines run together, the standing one last (穢翼のユースティア（秽翼的尤斯蒂娅）: no translation) */
  const joined=h.burstSequence!==undefined&&h.burstSequence===h.state.hookSequence&&said.length>want.length&&!letters((s.page||[]).map(p=>p.text).join('')).includes(said);
  if(last.from||!want||said&&(said.includes(want)&&!joined||want.includes(said)))return;
  h.trace?.('the line on the page never came as text: '+JSON.stringify(text.slice(0,24)));
  h.deliverBody(whole(h,text));
 },UNSAID_MS);s.owed.unref?.();
}
/* `text` is the whole message the engine last put in the message window */
function stands(h,text){const last=h.engineBody?.last;return !!last&&!last.from&&allowed(h)&&!!letters(text)&&letters(last.cells.map(c=>c.ch).join(''))===letters(text);}
/* the engine turned the page since this line was shown: it says when a page is cleared and what stands on it, and the line is not there.
   (a BGI game nobody calibrated, cloud run: 「…だが、」, a click, 「目も眩むような…」 on a page of its own. The comma made one sentence of the two, longer
   than the page, and the line stood there without its readings and translation) */
function turned(h,line){
 if((h.pageClearedAt||0)>(h.lastSourceAt||0))return true;/* said also while the game draws the line itself */
 const s=h.engineBody;if(!s||s.page===undefined||!allowed(h))return false;
 const bare=t=>String(t||'').replace(/[\s\u3000]+/g,''),want=bare(line);
 return !!want&&!bare((s.page||[]).map(p=>p.text).join('')).includes(want);
}
/* the engine put this line on its page while the picture still said that a page of the game (its backlog) is over the line: the backlog is closed,
   its rows never come this way (a Majiro game nobody calibrated, cloud run: back from the backlog, the line stood there without readings and translation) */
function putBack(h,text){
 const bare=t=>String(t||'').replace(/[\s\u3000]+/g,''),want=bare(text);
 return !!want&&allowed(h)&&bare((h.engineBody?.page||[]).filter(p=>p.over).map(p=>p.text).join('')).includes(want);
}
/* 2027-01-01 (魔法使いの夜（魔法使之夜）, HuneX; native/megulithook/BodyPage.h setHide, EngineBodyStanding.h): while an engine lays out its next sentence the hide
   can be off for one frame. The page is cleared, said as drawn by the game, and 12 ms later said once more as left out. Taken one by one the reader let its page go
   at the second and had new rows at the third: nothing for 0.1 s, each reading faded in again. It is one page that stands: what the game is said to draw
   waits REDRAW_MS for the page to be said again, and a row said again keeps its line number and all its characters */
const REDRAW_MS=50;
const inked=cells=>cells.map(c=>c.ch).join('').replace(/\s/g,'');
const redrawing=(h,s)=>s?.redraw&&(h.now?.()||Date.now())-s.redraw.at<=REDRAW_MS*4?s.redraw:null;
function sameRow(h,s,cells){
 const r=redrawing(h,s);if(!r)return null;
 const text=inked(cells),[x,y]=cells[0].rect,at=r.rows.findIndex(p=>text&&inked(p.cells).startsWith(text)&&p.cells[0].rect[0]===x&&p.cells[0].rect[1]===y);
 if(at<0){s.redraw=null;return null;}
 return r.rows.splice(at,1)[0];
}
/* the game draws one of the rows it had just cleared. -> true: told later, if the page is not said again by then */
function waits(h,m){
 const s=h.engineBody,r=allowed(h)&&redrawing(h,s);if(!r)return false;
 const text=inked(m.cells);if(!r.held&&!r.rows.some(p=>inked(p.cells).includes(text)))return false;
 if(!r.held){r.held=[];r.timer=setTimeout(()=>{if(h.engineBody===s&&s.redraw===r)release(h);},REDRAW_MS);r.timer.unref?.();}
 r.held.push(m);return true;
}
function release(h){const s=h.engineBody,r=s?.redraw;if(!r?.held)return;s.redraw=null;clearTimeout(r.timer);for(const m of r.held)shown(h,m);}
/* the page is said again: what the game drew for that frame is over */
function hiddenAgain(h){const r=h.engineBody?.redraw;if(r?.held){clearTimeout(r.timer);r.held=null;}}
function pageTaken(h){
 const s=h.engineBody;if(!s)return;hiddenAgain(h);
 if(s.page?.some(p=>p.cells))s.redraw={at:h.now?.()||Date.now(),rows:s.page.filter(p=>p.cells)};else if(!redrawing(h,s))s.redraw=null;
}
/* the engine cleared the page */
function clear(h){
 const s=h.engineBody;if(!s)return;
 if(s.game){const line=s.game.line;s.game=null;h.emit({type:'hookCharRects',engine:h.profile.engine,line,hidden:false,rects:[],text:'',gameDrawn:true});}
 const shown=s.shown;if(s.page?.length){(s.gone||=[]).push({text:bareText(s.page.map(p=>p.text).join('')),at:h.now?.()||Date.now()});if(s.gone.length>8)s.gone.shift();s.left=s.page.map(p=>p.text).join('').trim();s.leftAt={at:h.now?.()||0,top:s.page[0].top};}s.message=null;s.shown=null;s.page=null;if(s.begins)s.begins.over=true;if(s.typing)s.typing.gone=true;s.read=null;s.last=null;clearTimeout(s.owed);
 if(shown)h.charRects(formatChars(shown));
}
/* the engine painted the page it had left out: the reader keeps to its translation, as for any line the game shows itself */
function restored(h){
 const s=h.engineBody,m=s?.message,read=s?.page?.map(p=>p.text);clear(h);if(!m)return;
 s.read=read;s.page=undefined;/* the page still stands, only not told: turned() has no answer */
 const line={engine:h.profile.engine,line:++s.line,hidden:false,sw:m.canvas[0],sh:m.canvas[1],rects:m.cells.map(c=>c.rect),color:m.color,look:m.look,text:m.cells.map(c=>c.ch).join('')};
 s.shown={...line,rects:[],text:''};s.game={line:line.line,told:{type:'hookCharRects',...line,viewport:[0,0,0,0]}};/* its clear is told as the game's own: the translation goes with the line */h.charRects(formatChars(line));
}
/* the hide is on again (Alt+H twice) and the line on the screen is still the one the game drew meanwhile: its translation goes under it, and the
   Japanese stays the game's (2026-12-26, CLANNAD（克兰娜德）: nothing of MeguLit's was there until the next line) */
function hidesAgain(h){
 const g=h.engineBody?.game;if(!g?.told||g.beside||!allowed(h))return;
 g.beside=true;h.emit({...g.told,beside:true});
}
/* their hook knows the text window by the characters of the message itself, drawn or left out: while it is up, the line stands */
const CHARACTERS=new Set(['leaf']);
/* the game's text window: the reader follows it whatever the immersion setting (core/immersion.cjs engine); the page itself stands */
function textWindow(h,engine,shown){
 if(shown&&Profiles.loadEngine(engine)?.windowTold===true)h.engineBodyWindow=h.gamePid?.()||0;
 if(CHARACTERS.has(engine))h.engineCharacters=shown?h.gamePid?.()||-1:0;
 if((h.engineBodyAway===undefined)===shown)return;
 h.engineBodyAway=shown?undefined:engine;h.engineBodyAwayAt=h.now?.()||0;
 h.trace?.('text window '+(shown?'back':'away')+' ('+engine+')');
 h.emit({type:'hookDialog',engine,visible:shown,settled:true,reason:'window'});
}
/* the engine set the message of a save a moment ago; its line comes on the text stream right after it */
const LOADED_MS=1500,loaded=h=>h.engineLoadedAt!==undefined&&(h.now?.()||0)-h.engineLoadedAt<LOADED_MS;
/* the engine says itself when an earlier line is the message again: it types it on its page, or a save was loaded (Leaf). Without that word it is drawn again */
const tellsNew=profile=>asked(profile)||profile?.engine==='leaf';
/* its text window is away, and the page on it comes back with it */
function keeps(h){return h.engineBodyAway!==undefined&&h.engineBody?.page?.length>0&&allowed(h)&&Profiles.loadEngine(h.engineBodyAway)?.windowKeepsPage===true;}
/* the game's own save or load page: the engine put its text window away and the game wrote a date at that time (each slot carries the day it was
   saved). The names of chapters on the slots are no options (3days（三天）: the reader came back for one of them, over the page) */
const DATE=/(?:19|20)\d\d\s?[/.-]\s?\d{1,2}\s?[/.-]\s?\d{1,2}/;
function dated(h,text){if(DATE.test(String(text||'')))h.datedAt=h.now?.()||0;}
function slots(h){return Profiles.get(h.profile,'hide.awayWithoutLine',false)===true&&h.engineBodyAway!==undefined&&h.datedAt!==undefined&&h.datedAt>=h.engineBodyAwayAt-1000;}
/* the game's backlog, #2203 (穢翼のユースティア（秽翼的尤斯蒂娅）): its rows passed for options, the reader came back over the page for them, and scrolled
   on, the line of the moment stood in the list. The text window is away, or a page lies over the line, and what was found is what was read
   before: two of those lines, or the very line of the moment, which is no option of its own. Known as the backlog it stays that until the text
   window is back: further up are lines of another day, which nobody here has read */
function backlog(h,items){
 const away=h.engineBodyAway!==undefined;if(!away&&h.pageOver!==true||!allowed(h))return false;
 if(away&&h.backlogAwayAt===h.engineBodyAwayAt)return true;
 const flat=h.constructor.flat,now=flat(h.lastSource),said=new Set([...(h.recentSources||[]),...(h.pastLines?.at?.keys()||[])]);
 const read=new Set(items.map(i=>flat(i.text)).filter(t=>[...t].length>=6&&(t===now||said.has(t))));
 if(read.size<2&&!(now&&read.has(now)))return false;
 if(away)h.backlogAwayAt=h.engineBodyAwayAt;return true;
}
function reset(h){h.engineLoadedAt=h.engineCharacters=undefined;h.backlogAwayAt=undefined;h.engineBodyWindow=h.datedAt=undefined;if(h.engineBodyAway!==undefined)textWindow(h,h.engineBodyAway,true);h.engineBody=null;h.engineBodyMissed=null;}
/* the engine side found the text layout of this build. Siglus also needs the game's canvas, MAGES the character list its codes are read
   with: those say it again (no engine) when they have it */
const PLACES={siglus:h=>require('./siglus-draw.cjs').canPlace(h),mages:h=>require('./mages-draw.cjs').confirmed(h)};
function ready(h,engine,own=false){
 if((engine==='keptglyphs'||engine==='gdi')&&h.profile?.engine!==engine)return;/* a game with an engine file of its own stays that engine's: KeptGlyphs.h and GdiGlyphBody.h know no engine; of the two, the one named first */
 const pid=h.gamePid?.()||0;
 if(engine)h.engineLayout={pid,engine,own};
 const e=h.engineLayout?.pid===pid?h.engineLayout.engine:'';
 if(e&&(!PLACES[e]||PLACES[e](h))){h.layoutFound(e);h.layoutNotNeeded(e);}
}
/* the layer was ready with what it knew from an earlier start of the game (core/engine-learned.cjs) and the game does not do that now: it learns
   again, and the game is measured like one nothing is known of */
function lost(h,engine){
 if(h.engineLayout?.engine!==engine)return;h.engineLayout=null;reset(h);h.layoutLost(engine);
}
/* -> {ruby|body|shown|cleared|restored|loaded: <message>, ...} or {window: 0|1|2}, null for anything else */
function parse(line){
 const s=String(line||'');let m;
 if(s.length>1000)return null;
 if((m=/^ToMe_DRAWRUN engine=([a-z]+) (cleared|restored|loaded)=(\d{1,10})$/.exec(s)))return {engine:m[1],[m[2]]:Number(m[3])};
 if((m=/^ToMe_DRAWRUN engine=([a-z]+) font=(\d{1,4}) size=(\d{1,4}) face=([^\t]{1,64})$/u.exec(s)))return {engine:m[1],font:{weight:Number(m[2]),size:Number(m[3]),face:m[4]}};
 if((m=/^ToMe_DRAWRUN engine=([a-z]+) window=([0-2])$/.exec(s)))return {engine:m[1],window:Number(m[2])};
 if((m=/^ToMe_DRAWRUN engine=([a-z]+) ruby=(\d{1,10}) at=(\d{1,4}) n=(\d{1,2}) text=(.+)$/u.exec(s)))return {engine:m[1],ruby:Number(m[2]),at:Number(m[3]),n:Number(m[4]),text:m[5]};
 if((m=/^ToMe_DRAWRUN engine=([a-z]+) ready(?: stream=own)?$/.exec(s)))return {engine:m[1],ready:true};
 m=/^ToMe_DRAWRUN engine=([a-z]+) (body|typing|shown)=(\d{1,10}) at=(\d{1,4}) canvas=(\d{3,4}),(\d{3,4}) size=(\d{1,3}) color=(?:-|[0-9a-f]{2}([0-9a-f]{6}))(?: edge=([0-9a-f]{6}))? pen=([-\d,;]+) text=(.*)$/u.exec(s);
 if(!m)return null;
 const pens=m[10].split(';').map(p=>p.split(',').map(Number)),chars=[...m[11]],size=Number(m[7]);
 if(pens.length!==chars.length||!size||pens.some(p=>p.length!==3||!p.every(Number.isFinite)||p[2]<0))return null;
 /* a glyph's picture can be wider than its step (an outline, a shadow): the next character on the row starts where the engine put it */
 const cells=pens.map(([x,y,w],i)=>{const next=pens[i+1],step=next&&next[1]===y&&next[0]>x?next[0]-x:w;return {ch:chars[i],rect:[x,y,Math.max(1,Math.min(w||step,step)),size]};});
 return {engine:m[1],[m[2]]:Number(m[3]),at:Number(m[4]),canvas:[Number(m[5]),Number(m[6])],color:m[8],...(m[9]?{look:'s:0.03:'+m[9]+'ff'}:{}),cells};
}
/* the message window itself is read: what stands in it says whether the game speaks Japanese (core/hook-native.cjs japaneseGuard), and no text stream does.
   2026-12-26 (RealLive, cloud run: the glyph call of the system was the stream, three rows of the save page without kana took the reader's Japanese away
   for good, and the engine went on hiding) */
const KANA=/[ぁ-ヺ]/;
const judges=h=>allowed(h)&&h.engineLayout?.engine===h.profile.engine&&h.engineLayout.pid===(h.gamePid?.()||0);
/* a stream's text without Japanese says nothing then */
const mute=(h,text)=>!KANA.test(String(text||''))&&judges(h);
/* text of a stream that carries every glyph of the game (glyphStreams of the engine file), and it is not in the window: a row of a page, the backlog */
const holds=(line,want)=>!!line&&(line.includes(want)||want.includes(line));
/* 2027-01-01 (サクラノ詩（樱之诗）, the save page from the title): the same hook carries the message under one number and everything else the game writes
   under another (bodyStream of the engine file, 'name:number'). The bridge had taken the other one, and the dates and first words in the
   save slots were read as a line of the game */
function besideBody(h,engine,name){
 const own=String(engine?.bodyStream||'').split('|').filter(s=>s===name||s.startsWith(name+':'));if(!own.length||own.includes(name))return false;
 const id=String((h.state?.hookThreads||[]).find(t=>t.selected)?.id||h.streamTo||''),[,,role]=id.split(':');
 return role!==undefined&&!own.includes(name+':'+parseInt(role,16));
}
function offPage(h,name,text){
 const engine=Profiles.loadEngine(h.profile?.engine);if(!engine?.glyphStreams?.test(String(name||''))&&!besideBody(h,engine,String(name||''))||!judges(h))return false;
 const s=h.engineBody,bare=t=>[...String(t||'').replace(/[\s　]+/g,'')],raw=bare(text),twice=raw.length%2===0&&raw.every((c,i)=>i%2===0||c===raw[i-1]);
 const want=(twice?raw.filter((c,i)=>i%2===0):raw).join('');if(!want||s?.pid!==(h.gamePid?.()||0))return true;
 return ![s.message,s.typing].some(m=>m?.cells&&holds(bare(m.cells.map(c=>c.ch).join('')).join(''),want))&&!(s.page||[]).some(p=>holds(bare(p.text).join(''),want));
}
/* a message that goes on over several records counts once without kana; kana in any of them is Japanese */
function speaks(h,m){const text=m.cells.map(c=>c.ch).join('');if(m.at===0||KANA.test(text)){h.languageCheck(text);h.japaneseGuard(text);}}
/* 2027-01-01 (a Light.vn game nobody calibrated, cloud run: an empty box for its first sentence): the engine side leaves a message undrawn from its first
   character, and its record can come while this side still puts the run's profile together or changes from looking to hiding. Nothing took it then, and
   nobody drew the line. Such a record is kept for a moment and read once the hide stands, unless the engine took the message back or cleared it */
const MISSED_MS=3000;
function keepMissed(h,m,line){
 if(m.body===undefined&&m.ruby===undefined){if(m.typing===undefined)h.engineBodyMissed=null;return;}
 const pid=h.gamePid?.()||0,at=h.now?.()||0;let k=h.engineBodyMissed;if(!k||k.pid!==pid||k.engine!==m.engine)k=h.engineBodyMissed={pid,engine:m.engine,lines:[]};
 if(k.lines.length<200)k.lines.push({line,at});
}
function missed(h){
 const k=h.engineBodyMissed;if(!k||!allowed(h)||h.profile.engine!==k.engine)return;h.engineBodyMissed=null;
 if(k.pid!==(h.gamePid?.()||0)||h.engineBody?.message||h.engineBody?.typing&&!h.engineBody.typing.gone)return;/* a later one is on the page already */
 const now=h.now?.()||0,lines=k.lines.filter(x=>now-x.at<=MISSED_MS);if(!lines.length)return;
 h.trace?.('engine body: '+lines.length+' record(s) from before the hide stood');for(const x of lines)receive(h,x.line);
}
function receive(h,line){
 const m=parse(line);if(!m||m.ready)return;
 /* the engine's own word about its dialogue: over what the font probe counted, and kept for the next start (services/reader.cjs engineFont) */
 if(m.font){if(m.engine===h.profile?.engine&&Profiles.get(h.profile,'draw.engineWeight',false)===true)h.emit({type:'hookFont',engine:m.engine,own:true,...m.font,bold:m.font.weight>=600,prerendered:''});return;}
 if(!allowed(h)||m.engine!==h.profile.engine)keepMissed(h,m,line);else if(h.engineBodyMissed){if(m.body!==undefined||m.ruby!==undefined||m.typing!==undefined)missed(h);else h.engineBodyMissed=null;}
 if(m.engine!==h.profile?.engine)return;
 if(m.body!==undefined)speaks(h,m);
 if(m.typing===undefined&&h.engineBody)tellTyped(h,h.engineBody,h.engineBody.typing);
 if(m.cleared!==undefined){pageTaken(h);clear(h);h.pageClearedAt=h.now?.()||0;h.pageEmptied();return;}
 if(m.restored!==undefined){restored(h);return;}
 if(m.shown!==undefined){if(!waits(h,m))shown(h,m);return;}
 if(m.loaded!==undefined){h.engineLoadedAt=h.now?.()||0;return;}
 /* a page cleared already, and now its window too: no next page is waited for with the old one (text-place.js turnOver) */
 if(m.window===2){if(allowed(h))h.emit({type:'hookWindowShut'});return;}
 if(m.window!==undefined){textWindow(h,m.engine,m.window===1);return;}
 if(!allowed(h)){release(h);return;}
 if(m.typing!==undefined||m.body!==undefined)hiddenAgain(h);
 if(m.typing!==undefined){typing(h,m);return;}
 const s=state(h);
 if(m.ruby!==undefined){if(s.readings?.message!==m.ruby)s.readings={message:m.ruby,list:[]};if(s.readings.list.length<200)s.readings.list.push([m.at,m.n,m.text]);return;}
 if(s.message?.key===m.body&&m.at<s.message.from+s.message.cells.length){said(h,m);return;}
 /* a record that was lost would shift every reading after it: the message goes on only where the last record ended */
 if(m.at!==(s.message?.key===m.body?s.message.from+s.message.cells.length:0))return;
 const list=s.readings?.message===m.body?s.readings.list:[];
 add(h,{engine:m.engine,message:m.body,canvas:m.canvas,cells:m.cells,color:m.color,look:m.look,ruby:list.filter(r=>r[0]>=m.at&&r[0]<m.at+m.cells.length).map(r=>[r[0]-m.at,r[1],r[2]])});
}
/* this engine says every time its text window leaves or comes back: the picture is not asked about the box (core/hook-native.cjs textBoxKnown) */
const windowTold=h=>h?.engineBodyWindow!==undefined&&h.engineBodyWindow===(h.gamePid?.()||0)&&allowed(h);
/* a line this module placed is on the game's page now */
const standing=h=>!!h&&allowed(h)&&!!h.engineBody?.shown;
/* the game still puts the characters of its message on the screen, whatever lies over them (its save page) */
const characters=h=>!!h?.engineCharacters&&h.engineCharacters===(h.gamePid?.()||-1),undrawn=h=>h?.engineCharacters===0;
/* the line on the page was put there after `input` (ms) */
/* the page the engine cleared before this input stands again, where it stood, since the input: that is what changed the picture, no page over it.
   2026-12-25 (cloud run: a right click hid text window and options, the next one showed them; the reader was put away for the line's own
   return). The bridge looks at the button some 100 ms after the game had it. A backlog writes the line at a place of its own */
const EARLY=250,backSince=(h,input)=>{const b=h?.engineBody?.back;return input>0&&standing(h)&&b?.same===true&&b.from<input-EARLY&&b.at>=input-EARLY;};
const standingSince=(h,input)=>input>0&&standing(h)&&h.engineBody.message?.at>=input;
/* 2027-01-01 (魔法使いの夜（魔法使之夜）, a new background while the sentence was typed: the picture looked like a page over the line, and the whole page was gone for 0.35 s):
   characters the engine puts on its page at this moment are on the screen. A menu stops them */
const TYPED_MS=150,typingSince=(h,input)=>{const t=h&&allowed(h)&&!['keptglyphs','gdi'].includes(h.profile.engine)?h.engineBody?.typing:null;return input>0&&!!t&&!t.gone&&t.key!==h.engineBody.message?.key&&t.at>=input&&(h.now?.()||0)-t.at<=TYPED_MS;};
/* the text window came up around that click and the engine began a new line in it after: the picture shows the window still coming up, no page over it.
   2026-12-26 (Majiro, cloud run: back at the title and a new game; the click fell 0.1 s after the window, and the first line stayed away until the next) */
const RISE=600,openedWith=(h,input)=>standingSince(h,input)&&h.engineBodyAway===undefined&&h.engineBodyAwayAt>=input-RISE;
module.exports={loaded,missed,tellsNew,characters,undrawn,openedWith,judges,mute,offPage,onRow,windowTold,dated,slots,backlog,keeps,standingSince,typingSince,backSince,notYet,lets,lost,untype,whole,grown,putBack,OWN_STREAM,ownStream,parse,receive,ready,standing,ENGINES,asked,allowed,add,move,readings,textWindow,clear,restored,hidesAgain,before,fresh,here,turnedTo,current,piece,standingOnly,unfolded,turned,unsaid,stands,reset};
