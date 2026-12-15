// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Nitroplus system.dll draws into a window-local bitmap. Its paragraphs
// arrive as runs, split both at wraps and at pauses in the typewriter.
const {formatChars} = require('./text-paths.cjs');
const RUN = /^ToMe_DRAWRUN engine=nitroplus run=(\d{1,10}) site=([a-f0-9]{1,8}) role=(line|-) win=([a-f0-9]{1,8}) n=(\d{1,2}) x0=(\d{1,4}) y0=(\d{1,4}) x1=(\d{1,4}) y1=(\d{1,4})( hid=1)? raw=([a-f0-9]{4,320})$/;
const sjis = new TextDecoder('shift_jis'), gbk = new TextDecoder('gbk');
function decode(raw, cp) {
 // The engine consumes pairs even for deliberate mojibake (two
 // half-width characters in one call). Only the padding byte is absent.
 const bytes = Buffer.from(raw,'hex').filter(b=>b!==0);
 return (cp === 936 ? gbk : sjis).decode(bytes);
}

function grid(profile) {
 const t = profile?.draw?.engineTable;
 if (profile?.engine !== 'nitroplus' || t?.engine !== 'nitroplus' ||
     !Array.isArray(t.surface) || t.surface.length !== 2 || !t.surface.every(v=>Number.isInteger(v) && v>0 && v<=8192) ||
     !Array.isArray(t.canvas) || t.canvas.length !== 2 || !Array.isArray(t.textBox) || t.textBox.length !== 8 ||
     ![...t.canvas,...t.textBox].every(v=>Number.isInteger(v) && v >= 0 && v <= 8192)) return null;
 const [sw,sh] = t.canvas, [left,top,w,h,size,step,firstX,firstY] = t.textBox;
 if (size < 8 || step < size || firstX + size > w || firstY + size > h || left+w > sw || top+h > sh) return null;
 return {sw,sh,left,top,w,h,size,step,firstX,firstY,choiceSite:t.choiceSite};
}

function ready(h, profile) {
 return h.hidingWanted === true && h.enabled === true && !h.preflight && !!grid(profile) &&
  typeof h.originalText?.drawLine === 'function' &&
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
   for (const ch of run.text) {
    const w=advance(ch,g.size);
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
 if (state.line) h.charRects(formatChars({engine:'nitroplus',line:state.line,sw:g.sw,sh:g.sh,hidden:false,rects:[],text:''}));
 state.line=0;
 state.last=null;
 state.pending=null;
}

function reset(h) {
 const g=grid(h.profile);
 if (h.nitroplusDraw && g) clear(h,h.nitroplusDraw,g);
 h.nitroplusDraw=null;
}

function receive(h, line) {
 if (typeof line !== 'string' || line.length > 490 || !(h.sourceHideWanted() & 1)) return;
 const m = RUN.exec(line), g = grid(h.profile);
 if (!g || !m) return;
 const seq=+m[1], win=m[4], count=+m[5], x=+m[6], y=+m[7], end=+m[8];
 if (!seq || seq>0x7fffffff || !count || count>80 || m[11].length!==4*count ||
     end<x || end>g.w || y!==+m[9] || y<g.firstY || (y-g.firstY)%g.step || y+g.size>g.h) return;
 const pid = h.gamePid();
 let state = h.nitroplusDraw;
 if (m[3]!=='line') {
  // A choice window is painted by the game. Retire the previous page.
  if (state && seq>state.seq && m[2]===g.choiceSite) { clear(h,state,g); state.seq=seq; }
  return;
 }
 const text=decode(m[11],h.scriptCodepage);
 if (!text.trim() || !m[10]) return;
 if (!state || state.pid!==pid || state.win!==win || state.provider!==h.originalText)
  state=h.nitroplusDraw={pid,win,provider:h.originalText,seq:0};
 if (state.seq>=seq) return;
 const last=state.pending, run={text,x,y};
 const next=last && state.seq+1===seq && last.text.length<512 &&
  ((y===last.y && x>last.end) || (y===last.y+g.step && x===g.firstX));
 state.seq=seq;
 if (state.line && (y<state.y || y===state.y && !next && x===g.firstX && !state.last.startsWith(text))) clear(h,state,g);
 const part=next ? {...last,text:last.text+text,runs:[...last.runs,run],y,end} : {text,x,top:y,y,end,runs:[run]};
 state.pending=part;
 const provider=state.provider;
 let exact=provider.drawLine(part.text);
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
 if (!exact && next && (exact=provider.drawLine(text))) {
  // A load or skip can interrupt a paragraph just before a new complete line.
  Object.assign(part,{text,x,top:y,runs:[run]});
 }
 if (!exact) return;
 state.pending=null;
 if (state.last===part.text && state.y===part.top && state.x===part.x) return;
 const pair=h.resolveSource(exact,true);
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
 state.last=part.text; state.line=seq; state.y=part.top; state.x=part.x;
 h.charRects(formatChars({engine:'nitroplus',line:seq,sw:g.sw,sh:g.sh,hidden:true,rects,text:shown}));
 h.emitSource(shown,'live','nitroplus',seq);
}
module.exports={receive,ready,reset};
