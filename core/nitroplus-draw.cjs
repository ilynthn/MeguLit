// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Nitroplus system.dll draws into a window-local bitmap. Its paragraphs
// arrive as runs, split both at wraps and at pauses in the typewriter.
const {formatChars} = require('./text-paths.cjs');
const RUN = /^ToMe_DRAWRUN engine=nitroplus run=(\d{1,10}) site=([a-f0-9]{1,8}) role=(line|log|-) win=([a-f0-9]{1,8}) n=(\d{1,2}) x0=(\d{1,4}) y0=(\d{1,4}) x1=(\d{1,4}) y1=(\d{1,4})( hid=1)?(?: acp=(\d{1,5}))? raw=([a-f0-9]{4,320})$/;
const sjis = new TextDecoder('shift_jis'), gbk = new TextDecoder('gbk');
// system.dll steps with the C runtime's _ismbblead, so the ANSI code page of
// the game process decides how many bytes one pen position covers. In 936 every
// byte from 81 is a lead byte and two half-width kana share one position. In 932
// they are not, one kana is one position, and the second byte the hook copied
// already belongs to the next glyph.
const lead = (byte,acp) => acp===932 ? (byte>=0x81 && byte<=0x9f) || (byte>=0xe0 && byte<=0xfc) :
 [936,949,950].includes(acp) && byte>=0x81 && byte<=0xfe;
// tail = how many characters the last pen position covers
function decode(raw, cp, acp) {
 const bytes = Buffer.from(raw,'hex'), pens = [];
 for (let i=0;i<bytes.length;i+=2) {
  // Runs recorded before the hook reported acp= were all read as pairs.
  const pair=bytes[i+1] && (!acp || lead(bytes[i],acp));
  pens.push(bytes.subarray(i,i+(pair?2:1)));
 }
 const text=b=>(cp === 936 ? gbk : sjis).decode(b);
 return {text:text(Buffer.concat(pens)),tail:Math.max(1,text(pens.at(-1)).length)};
}

function grid(profile,log=false) {
 const t = profile?.draw?.engineTable;
 const box=log?t?.logBox:t?.textBox;
 const surface=log?t?.logSurface:t?.surface;
 if (profile?.engine !== 'nitroplus' || t?.engine !== 'nitroplus' ||
     !Array.isArray(surface) || surface.length !== 2 || !surface.every(v=>Number.isInteger(v) && v>0 && v<=8192) ||
     !Array.isArray(t.canvas) || t.canvas.length !== 2 || !Array.isArray(box) || box.length !== 8 ||
     ![...t.canvas,...box].every(v=>Number.isInteger(v) && v >= 0 && v <= 8192)) return null;
 const [sw,sh] = t.canvas, [left,top,w,h,size,step,firstX,firstY] = box;
 if (size < 8 || step < size || firstX + size > w || firstY + size > h || left+w > sw || top+h > sh) return null;
 return {sw,sh,left,top,w,h,size,step,firstX,firstY,choiceSite:t.redrawSites?.[1],choiceBox:t.choiceBox};
}

function ready(h, profile) {
 return h.hidingWanted === true && h.enabled === true && !h.preflight && !!grid(profile) &&
  (!profile.draw.engineTable.logSurface || !!grid(profile,true)) &&
  h.originalText?.drawComplete === true && typeof h.originalText.drawLine === 'function' &&
  (h.scriptCodepage === 932 && h.originalText.kind === 'patch' || h.scriptCodepage === 936 && h.originalText.kind === 'original');
}

const advance = (ch,size) => /[\x20-\x7e\uff61-\uff9f]/.test(ch) ? size/2 : size;
const width = (text,size) => [...text].reduce((n,c)=>n+advance(c,size),0);

function boxes(shown, part, g) {
 const indent = width(part.text.match(/^\s*/u)[0],g.size);
 const start = part.x+indent;
 const cells = [];
 // Keep the engine's wrap points, including hanging punctuation, when
 // drawing the same text. The translation can occupy a different number
 // of cells. Fit the original into the rows the game gave that paragraph.
 if (shown === part.text.trim()) {
  for (const run of part.runs) {
   let x=run.x;
   // The pen can use a proportional font. Its last origin is measured,
   // not the right edge of the last glyph (two half-width ones in 936).
   const span=width(run.text.slice(0,-run.tail),g.size);
   const scale=span && run.end>x ? (run.end-x)/span : 1;
   for (const ch of run.text) {
    const w=advance(ch,g.size)*scale;
    cells.push([g.left+x,g.top+run.y,w,g.size]);
    x+=w;
   }
  }
  return cells.slice(part.text.length-part.text.trimStart().length).slice(0,shown.length);
 }
 const available = g.w-start+(g.w-g.firstX)*((part.y-part.top)/g.step);
 const pitch = Math.min(g.size,available/Math.ceil(width(shown,g.size)/g.size));
 let x=start, y=part.top;
 for (const ch of shown) {
  const w=advance(ch,pitch);
  if (x+w>g.w+0.01 && y<part.y) { x=g.firstX; y+=g.step; }
  cells.push([g.left+x,g.top+y,w,g.size]);
  x+=w;
 }
 return cells;
}

function clear(h,state,g) {
 if (state.line) state.newPage=true;
 if (state.line) h.charRects(formatChars({engine:'nitroplus',line:state.line,sw:g.sw,sh:g.sh,hidden:false,rects:[],text:''}));
 state.line=0;
 state.last=null;
 state.pending=null;
}

// Buttons are drawn again on hover. Loading a save on a choice can give
// us just the hovered caption, so require a unique group from the script.
function choice(h,state,g,label) {
 const box=g.choiceBox;
 if(!Array.isArray(box)||box.length!==4||!box.every(v=>Number.isInteger(v)&&v>0))return;
 const [cx,cy,pitch,size]=box;
 const key=state.provider.kind==='original'?'chinese':'japanese';
 const groups=state.provider.drawChoices?.().filter(group=>group.some(b=>b[key]===label));
 if(groups?.length!==1 || state.buttons===groups[0] && h.state.hookChoices)return;
 const items=groups[0].map((b,i)=>{
  const text=b.japanese,displayText=b[key],w=width(displayText,size),y=cy+i*pitch;
  return {text,displayText,x0:cx-w/2,y0:y-size/2,x1:cx+w/2,y1:y+size/2};
 });
 if(items.some(b=>!b.text||!b.displayText||b.x0<0||b.x1>g.sw||b.y0<0||b.y1>g.sh))return;
 state.buttons=groups[0];
 (h.choice||(h.choice=h.newChoiceCapture())).active=true;
 h.notify({hookChoices:{items,sw:g.sw,sh:g.sh,scriptGroup:true,at:h.now()}});
}

function dropLog(h,state,close) {
 if(!state?.log)return;
 for(const id of state.log.ids)h.glyphExtra({type:'hookGlyphExtra',state:'gone',id});
 state.log=null;
 if(close)require('./engine-log.cjs').receive(h,'ToMe_ENGINE_LOG engine=nitroplus ev=close');
}

// Backlog redraws start at the top, including a scroll by just one entry.
// Keep the page and script cursor intact. RETURN does not redraw either.
function backlog(h,state,g,run) {
 if(!state.log||run.y<=state.log.y){
  dropLog(h,state,false);
  require('./engine-log.cjs').receive(h,'ToMe_ENGINE_LOG engine=nitroplus ev=open');
  state.log={ids:[],pending:null};
 }
 const log=state.log;
 log.y=run.y;
 if(!run.text.trim())return;
 if(!log.pending)log.pending={text:'',runs:[],x:run.x,top:run.y};
 const part=log.pending;
 part.y=run.y;part.text+=run.text;part.runs.push(run);
 let shown=state.provider.drawHistory(part.text);
 if(!shown && part.runs.length>1 && (shown=state.provider.drawHistory(run.text))){
  // A scrolled page can start inside an entry. Do not attach the next entry to it.
  Object.assign(part,{text:run.text,x:run.x,top:run.y,runs:[run]});
 }
 if(!shown)return;
 const id=930000000+part.top;
 log.ids.push(id);
 h.glyphExtra({type:'hookGlyphExtra',state:'placed',id,kind:'b',text:shown,rects:boxes(shown,part,g),canvas:[g.sw,g.sh]});
 log.pending=null;
}

// A fast-forward paints many complete pages per second. Sending every
// skipped sentence to the reader queues translations in front of the
// first choice. Keep the last physical page, including all of its rows.
const TURN_MS=300;
function cancelTurns(state){
 if(!state)return;
 clearTimeout(state.turnTimer);
 state.held=null;
 state.turns=0;
}
function publishPage(h,state) {
 const rows=state.held;
 cancelTurns(state);
 if(rows && h.nitroplusDraw===state)for(const row of rows)receive(h,row,true);
}
function skipPage(h,state,g,line,x,y,seq){
 if(x===g.firstX && y===g.firstY){
  const now=h.now();
  state.turns=now-state.turnedAt<TURN_MS?state.turns+1:1;
  state.turnedAt=now;
  if(state.turns>=3 || state.held){
   clear(h,state,g);
   state.held=[];
   clearTimeout(state.turnTimer);
   state.turnTimer=setTimeout(()=>publishPage(h,state),TURN_MS);
   state.turnTimer.unref?.();
  }
 }
 if(!state.held)return false;
 if(state.held.length<512)state.held.push(line);
 state.heldSeq=seq;
 return true;
}

function reset(h) {
 cancelTurns(h.nitroplusDraw);
 const g=grid(h.profile);
 dropLog(h,h.nitroplusDraw,true);
 if (h.nitroplusDraw?.buttons) h.clearChoices('Nitroplus stopped');
 if (h.nitroplusDraw && g) clear(h,h.nitroplusDraw,g);
 h.nitroplusDraw=null;
}

function receive(h, line, replay=false) {
 if (typeof line !== 'string' || line.length > 490) return;
 if (!(h.sourceHideWanted() & 1)) {
  // 2026-12-24 live test: read on with the hide off, switched back on: the page from before lay over the line the game
  // had drawn itself. A row the game drew visibly ends the reader's page.
  const own=RUN.exec(line);
  if (own && own[3]==='line' && !own[10] && +own[1]>0 && h.ownTextFn?.()!==true)
   h.emit({type:'hookPage',engine:'nitroplus',line:+own[1],same:false,token:0,at:h.now()});
  return;
 }
 const close=/^ToMe_DRAWRUN engine=nitroplus run=(\d{1,10}) log=closed$/.exec(line);
 if(close){
  const state=h.nitroplusDraw;
  if(state && +close[1]>state.seq && +close[1]<=0x7fffffff){
   state.seq=+close[1];
   dropLog(h,state,true);
  }
  return;
 }
 const m = RUN.exec(line), g = grid(h.profile,m?.[3]==='log');
 if (!g || !m) return;
 const seq=+m[1], win=m[4], count=+m[5], x=+m[6], y=+m[7], end=+m[8];
 if (!seq || seq>0x7fffffff || !count || count>80 || m[12].length!==4*count) return;
 // A closing bracket hangs past the edge. With a proportional font the pen
 // can already stand beyond the box when it does, by less than one cell.
 if (m[3]!=='-' && (end<x || end>=g.w+g.size || y!==+m[9] || y<g.firstY || (y-g.firstY)%g.step || y+g.size>g.h)) {
  if (m[10]) {
   h.nitroplusRejected=(h.nitroplusRejected||0)+1;
   h.trace?.('nitroplus geometry rejected='+h.nitroplusRejected+' run='+seq+' x='+x+'..'+end+' y='+y+'..'+m[9]);
  }
  return;
 }
 const pid = h.gamePid();
 let state = h.nitroplusDraw;
 if(!state || state.pid!==pid || state.provider!==h.originalText || (m[3]==='line' && state.win && state.win!==win)){
  if(state)reset(h);
  state=h.nitroplusDraw={pid,provider:h.originalText,seq:0,newPage:true};
 }
 if(state.seq>=seq || state.held&&state.heldSeq>=seq)return;
 if(!replay){
  if(m[3]==='log')publishPage(h,state);
  else if(m[2]===g.choiceSite)cancelTurns(state);
  else if(m[3]==='line'&&skipPage(h,state,g,line,x,y,seq))return;
 }
 const {text,tail}=decode(m[12],h.scriptCodepage,+m[11]);
 if(m[3]==='-'){
  if(m[2]===g.choiceSite){
   clear(h,state,g);
   state.seq=seq;
   choice(h,state,g,text.trim());
  }
  return;
 }
 if(m[3]==='log'){
  state.seq=seq;
  backlog(h,state,g,{text,x,y,end,tail});
  return;
 }
 if (!text.trim() || !m[10]) return;
 state.win=win;
 if(state.buttons){h.clearChoices('Nitroplus dialogue');state.buttons=null;}
 const last=state.pending, run={text,x,y,end,tail};
 // A pause can fall on a complete shorter script line. Keep its row id
 // while the following glyphs still extend a literal script prefix.
 const next=last && state.seq+1===seq && last.text.length<512 &&
  ((y===last.y && x>last.end) || (y===last.y+g.step && x===g.firstX)) &&
  (!last.matched || state.provider.drawPrefix?.(last.text+text));
 state.seq=seq;
 if (state.line && (y<state.y || y===state.y && !next && x===g.firstX && !state.last.startsWith(text))) clear(h,state,g);
 const part=next ? {...last,text:last.text+text,runs:[...last.runs,run],y,end} : {text,x,top:y,y,end,runs:[run],line:seq};
 state.pending=part;
 const provider=state.provider;
 const paragraph=provider.drawParagraph?.(part.text);
 let exact=paragraph?part.text.trim():provider.drawLine(part.text);
 // A long paragraph can straddle two physical pages. Only accept a
 // literal prefix at the bottom, or its literal suffix after a turn.
 let fragment=false;
 if (!exact && (y+g.step+g.size>g.h || part.top===g.firstY)) {
  const full=provider.sayaPageLine?.(part.text);
  const piece=part.text.trim();
  if (full && (y+g.step+g.size>g.h && full.startsWith(piece) || part.top===g.firstY && full.endsWith(piece))) {
   exact=full;
   fragment=true;
  }
 }
 if (!exact && next && !last.matched && (exact=provider.drawLine(text))) {
  // A load or skip can interrupt a paragraph just before a new complete line.
  Object.assign(part,{text,x,top:y,runs:[run],line:seq});
 }
 if (!exact) return;
 part.matched=true;
 if (state.last===part.text && state.y===part.top && state.x===part.x) return;
 const pair=paragraph||h.resolveSource(exact,true);
 if (provider.kind==='original' && (!pair?.japanese || !['exact','high'].includes(pair.status))) return;
 // The patch retains kana inside Chinese sentences. A verified running
 // script record wins over the generic language guess for those lines.
 let scriptPair=pair;
 if (provider.kind==='original' && pair.alreadyJapanese && pair.ruby?.length) {
  const captured=require('../services/original-engines/nitro-pak.cjs').translationBody(exact,pair.ruby);
  if (captured!==exact && require('../services/align-sample.cjs').translated(captured,pair.japanese))
   scriptPair={...pair,captured,alreadyJapanese:false};
 }
 if (provider.kind==='patch' || !scriptPair.alreadyJapanese)
  h.originalTextFor(exact,null,{scriptPair});
 const full=provider.kind==='original' ? scriptPair.japanese : exact;
 const shown=fragment && full===exact ? part.text.trim() : full;
 if (!shown) return;
 const rects=boxes(shown,part,g);
 if (pair?.ruby?.length) {
  const map=h.sourceRuby||(h.sourceRuby=new Map());
  map.set(shown,pair.ruby);
  if (map.size>64) map.delete(map.keys().next().value);
 }
 state.last=part.text; state.line=part.line; state.y=part.top; state.x=part.x;
 h.charRects(formatChars({engine:'nitroplus',line:part.line,sw:g.sw,sh:g.sh,hidden:true,rects,text:shown}));
 // A full page keeps its earlier paragraphs: the reader's page (island-page.js) stacks each one where
 // the game drew it, the same protocol KiriKiri and Ren'Py pages use, and starts over when the page clears.
 // Drawn in the game picture (text-place.js), the page is the in-place drawing's.
 if (rects.length && h.ownTextFn?.()!==true) {
  const token=require('./island-source.js').token(shown),at=h.now(),same=!state.newPage;
  state.newPage=false;
  h.emit({type:'hookPage',engine:'nitroplus',line:part.line,same,token,at});
  // The rows as the game broke them: [first character, x, y] each.
  const rows=rects.flatMap((r,i)=>i && r[1]===rects[i-1][1] ? [] : [[i,r[0],r[1]]]);
  h.emit({type:'hookTextPos',engine:'nitroplus_screen_v1',line:part.line,token,rows,x0:Math.min(...rects.map(r=>r[0])),y0:Math.min(...rects.map(r=>r[1])),
   x1:Math.max(...rects.map(r=>r[0])),y1:Math.max(...rects.map(r=>r[1])),size:g.size,sw:g.sw,sh:g.sh,count:[...shown].length,at});
 }
 h.emitSource(shown,'live','nitroplus',part.line);
}
module.exports={receive,ready,reset};
