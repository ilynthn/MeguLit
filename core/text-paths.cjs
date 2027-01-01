// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Text architecture ③ (docs/text-architecture.md, owner 2026-11-14: MeguLit draws all game text itself). For engines
   that do not take their glyphs from Windows (web pages, Unity, KiriKiri's own rasteriser and prerendered .tft fonts,
   Ren'Py) the game side hides the current line itself and reports where every character of it sits, so the
   compositor (②) can draw MeguLit's text on exactly those places. This module is the engine-agnostic part:
     - the char-rect record every path speaks (ToMe_CHARS, one line per sentence) and its parser,
     - the mapping from the game's own screen to the window's client area,
     - the per-line "hidden" confirmation (a line counts as hidden only once the game side says it drew it invisible),
     - the crash canary (a game that dies right after a path was switched on gets that path off on its next launch).
   Nothing here touches the game or its files. */
const fs=require('node:fs'),path=require('node:path');

/* gpu: layer 4 (native/gpuhide, feat/hide-gpu-proxy) speaks the same record, rects in back-buffer px */
const ENGINES=new Set(['krkr','renpy','web','unity','gpu','littlecheese','rpgm','rgss','reallive','nitroplus','yuris',/* engine-draw MAGES (core/mages-draw.cjs) */'mages',/* the hidden dialogue at the engine's own places (core/engine-body.cjs) */'siglus','bgi','majiro','malie','nexas','softpal','advhd','fvp',/* Nitroplus N2System (core/n2system-draw.cjs) */'n2system',/* AliceSoft System4 (core/alice-draw.cjs) */'alicesoft','nscripter','wolf','livemaker','dxlib','cmvs','ddsystem','lightvn','horkeye','med','qlie','luca','hunex','silky','rugp','gdi','keptglyphs',/* the characters an Artemis text layer laid out (core/unity-lines.cjs) */'artemis']);
/* engine-draw (docs/engine-draw-protocol.md): what a drawn run is in the game. Only `line` may be hidden or replaced; the
   others are annotated beside their box and their click area stays the game's */
const ROLES=new Set(['line','name','choice','button','menu','system','log']);
const MAX_RECTS=4000;

/* ---- record ------------------------------------------------------------------------------------------------------
   ToMe_CHARS engine=<e> line=N hidden=0|1 sw=W sh=H vx=X vy=Y vw=W vh=H n=K rects=x,y,w,h;... [color=rrggbb] [read=0|1] [dir=v] text=<\x1f = newline>
   color (optional): the colour the game's glyphs of this line really have, taken where hiding cannot reach it (KiriKiri TextRender:
   sampled from its text layer, whose pixels stay when the layer is at opacity 0; web: the computed colour with the hide rule lifted).
   read (optional): the game's own read flag for this line (KAG getCurrentRead). When the line is written back hidden nothing is drawn
   and no colour can be seen; the flag still says which of the game's two looks the line has (reader: text-position.js lineReadDrawn).
   solid (optional, after page= old=1): how much of a sentence already read the game still draws, percent (the picture shows through it).
   dir=v (optional): the line stands in columns, top to bottom, the columns right to left. A rect is then the character's cell in its column:
   w the column's thickness, h the advance down the column.
   rects: one per character of text (newlines left out), in game-screen pixels (0..sw, 0..sh), top-left origin.
   em (optional, just before text): the line's real font size, game-screen pixels. A glyph box only says how wide its glyph is, and
   a line of nothing but narrow marks (……, ・・・。) has no box as wide as its font; the page knows the size it set (web: computed
   font-size of the first painted text node).
   over (optional, last before text): the lower edge of a row the game keeps drawing itself right above the line (KiriKiri: the name on
   a message layer of its own), game-screen pixels: the reader's readings stay under it.
   typing (optional, last before text): the characters drawn so far of a sentence the game is still typing: for painting only, never read
   as a line; the whole sentence comes at its end under the same number.
   page, old (optional, gpu only, last before text): the sentence stands on this page together with the others told with the same number;
   old=1: above the newest one.
   vx..vh: where the game screen sits in the client area, client pixels; all 0 = unknown (aspect fit, centred). */
const num=v=>{const n=Number(v);return Number.isFinite(n)?Math.round(n*100)/100:0;};
/* look (optional, before text): how the engine paints the line's letters besides their colour, sizes in shares of the font size.
   w: the thickness of the strokes; g: the colours the letters run through from the upper edge of the character to the lower one */
const PART='(?:(?:[so]:[\\d.]{1,6}|h(?::-?[\\d.]{1,7}){3}):[0-9a-f]{8}|w:[\\d.]{1,6}|g(?::[0-9a-f]{6}){2})',LOOK=new RegExp('^(?:none(?:;w:[\\d.]{1,6})?(?:;g(?::[0-9a-f]{6}){2})?|'+PART+'(?:;'+PART+'){0,16})$');
function formatChars(r){
 const rects=(r.rects||[]).slice(0,MAX_RECTS).map(q=>q.map(num).join(',')).join(';');
 const v=r.viewport||[0,0,0,0];
 return 'ToMe_CHARS engine='+r.engine+' line='+(r.line|0)+' hidden='+(r.hidden?1:0)+' sw='+num(r.sw)+' sh='+num(r.sh)+
  ' vx='+num(v[0])+' vy='+num(v[1])+' vw='+num(v[2])+' vh='+num(v[3])+' n='+(r.rects||[]).length+' rects='+rects+(/^#?[0-9a-f]{6}$/i.test(r.color||'')?' color='+String(r.color).replace('#','').toLowerCase():'')+(typeof r.read==='boolean'?' read='+(r.read?1:0):'')+drawFields(r)+formatRuby(r.ruby,r.text||'',(r.rects||[]).length)+bitmapFields(r)+(Number(r.em)>0?' em='+num(r.em):'')+(LOOK.test(r.look||'')?' look='+r.look:'')+(r.vertical===true?' dir=v':'')+(Number(r.over)>0?' over='+num(r.over):'')+(Number(r.foot)>0?' foot='+num(r.foot):'')+(r.typing===true?' typing=1':'')+(Number.isSafeInteger(r.of)&&r.of>1&&r.of<1000?' of='+r.of:'')+(r.gone===true?' gone=1':'')+(r.engine==='gpu'&&r.page>0?' page='+r.page+(r.old===true?' old=1'+(r.solid>0&&r.solid<100?' solid='+num(r.solid):''):''):'')+inkField(r.inks)+' text='+String(r.text||'').replace(/\r?\n/g,'\x1f');
}
/* inks (optional, last before text): the characters of a line that are drawn in another colour than the rest, `first-end:rrggbb`, counted like rects */
function inkField(inks){return Array.isArray(inks)&&inks.length?' inks='+inks.slice(0,200).map(s=>s.start+'-'+s.end+':'+String(s.color).replace('#','').toLowerCase()).join(','):'';}
/* optional engine-draw fields, fixed order: role id box sel emb (each left out when it says nothing new) */
function drawFields(r){let s='';
 if(r.role&&ROLES.has(r.role)&&r.role!=='line')s+=' role='+r.role;
 if(r.id!=null&&/^[A-Za-z0-9:._-]{1,32}$/.test(String(r.id)))s+=' id='+r.id;
 if(Array.isArray(r.box)&&r.box.length===4&&r.box.every(Number.isFinite))s+=' box='+r.box.map(num).join(',');
 if(typeof r.sel==='boolean')s+=' sel='+(r.sel?1:0);
 if(r.emb===1||r.emb===2)s+=' emb='+r.emb;
 return s;}
/* a record's font size as a share of its glyph boxes' height (em / median box height), 0 when it has none: scaling to the client and
   the reader page moves boxes and font alike, so the share carries over while the pixels do not */
function emBox(r){const em=Number(r&&r.em),h=(Array.isArray(r&&r.rects)?r.rects:[]).map(q=>Number(q&&q[3])).filter(v=>v>0).sort((a,b)=>a-b);
 return em>0&&h.length?Math.round(em/h[h.length>>1]*1000)/1000:0;}
function bitmapFields(r){
 if(r.engine!=='littlecheese'||!Number.isSafeInteger(r.bitmapPage)||r.bitmapPage<0)return '';
 return ' bitmap='+r.bitmapPage+(Array.isArray(r.nativeCells)?' painted='+r.nativeCells.map(c=>c?'1':'0').join(''):'');
}
const RE=/^ToMe_CHARS engine=([a-z][a-z0-9]*) line=(\d+) hidden=([01]) sw=([\d.]+) sh=([\d.]+) vx=(-?[\d.]+) vy=(-?[\d.]+) vw=([\d.]+) vh=([\d.]+) n=(\d+) rects=([-\d.,;]*)(?: color=([0-9a-f]{6}))?(?: read=([01]))?(?: role=([a-z]+))?(?: id=([A-Za-z0-9:._-]{1,32}))?(?: box=(-?[\d.]+,-?[\d.]+,[\d.]+,[\d.]+))?(?: sel=([01]))?(?: emb=([012]))?(?: ruby=([^ ]+))?(?: bitmap=(\d{1,10})(?: painted=([01]+))?)?(?: em=([\d.]+))?(?: look=([^ ]+))?(?: dir=(v))?(?: over=([\d.]+))?(?: foot=([\d.]+))?(?: typing=(1))?(?: of=(\d{1,3}))?(?: gone=(1))?(?: page=(\d{1,10})(?: old=(1)(?: solid=(\d{1,2}))?)?)?(?: inks=(\d{1,4}-\d{1,4}:[0-9a-f]{6}(?:,\d{1,4}-\d{1,4}:[0-9a-f]{6}){0,199}))? text=(.*)$/;
function parseChars(line){
 const m=RE.exec(String(line||''));if(!m||!ENGINES.has(m[1]))return null;
 const rects=m[11]?m[11].split(';').slice(0,MAX_RECTS).map(s=>s.split(',').map(Number)):[];
 if(rects.some(q=>q.length!==4||q.some(n=>!Number.isFinite(n))))return null;
 const text=m[34].replace(/\x1f/g,'\n').slice(0,4000),role=m[14]||'line';
 if(!ROLES.has(role))return null;
 const box=m[16]?m[16].split(',').map(Number):null;
 /* a UI item may come as its box alone (the engine knows its text but did not lay it out glyph by glyph) */
 const boxOnly=role!=='line'&&box&&rects.length===0;
 if(rects.length!==Number(m[10])||!boxOnly&&rects.length!==[...text.replace(/\n/g,'')].length)return null;
 const ruby=m[19]===undefined?null:parseRuby(m[19],text,rects.length);if(m[19]!==undefined&&!ruby)return null;
 if(m[20]!==undefined&&m[1]!=='littlecheese'||m[21]&&
   (m[3]!=='0'||m[21].length!==rects.length||!m[21].includes('0')||!m[21].includes('1')))return null;
 return {type:'hookCharRects',engine:m[1],line:Number(m[2]),hidden:m[3]==='1',sw:Number(m[4]),sh:Number(m[5]),viewport:[m[6],m[7],m[8],m[9]].map(Number),rects,text,...(ruby?{ruby}:{}),...(m[12]?{color:'#'+m[12]}:{}),...(m[13]?{read:m[13]==='1'}:{}),
  ...(m[24]?{vertical:true}:{}),...(m[20]!==undefined?{bitmapPage:Number(m[20])}:{}),...(m[21]?{nativeCells:[...m[21]].map(c=>c==='1')}:{}),
  ...(m[27]?{typing:true}:{}),...(Number(m[28])>1?{of:Number(m[28])}:{}),...(m[29]?{gone:true}:{}),...(m[33]?{inks:m[33].split(',').map(s=>{const [,start,end,color]=/^(\d+)-(\d+):(.*)$/.exec(s);return {start:+start,end:+end,color:'#'+color};})}:{}),...(m[1]==='gpu'&&Number(m[30])>0?{page:Number(m[30]),...(m[31]?{old:true}:{}),...(m[32]?{solid:Number(m[32])}:{})}:{}),...(m[14]?{role}:{}),...(m[15]?{id:m[15]}:{}),...(box?{box}:{}),...(m[17]?{sel:m[17]==='1'}:{}),...(m[18]?{emb:Number(m[18])}:{}),...(Number(m[22])>0?{em:Number(m[22])}:{}),...(LOOK.test(m[23]||'')?{look:m[23]}:{}),...(Number(m[25])>0?{over:Number(m[25])}:{}),...(Number(m[26])>0?{foot:Number(m[26])}:{})};
}

/* ruby-v1: indices are codepoints paired with rects, not UTF16 offsets. A span cannot bridge a row break. */
function validReading(s){return typeof s==='string'&&s.length>0&&[...s].length<=160&&!/[\u0000-\u001f\u007f-\u009f]/u.test(s)&&!/[\ud800-\udfff]/u.test(s);}
function validRuby(spans,text,count){
 if(!Array.isArray(spans)||spans.length>64)return false;
 const chars=[...String(text)],positions=[];for(let i=0;i<chars.length;i++)if(chars[i]!=='\n')positions.push(i);
 if(positions.length!==count)return false;let end=0;
 for(let i=0;i<spans.length;i++){const s=spans[i];if(!Array.isArray(s)||s.length!==3||!Number.isSafeInteger(s[0])||!Number.isSafeInteger(s[1])||s[0]<end||s[1]<1||s[1]>80||s[0]+s[1]>count||!validReading(s[2]))return false;
  if(positions[s[0]+s[1]-1]-positions[s[0]]!==s[1]-1)return false;end=s[0]+s[1];}
 return true;
}
function formatRuby(spans,text,count){
 if(spans===undefined||Array.isArray(spans)&&spans.length===0)return '';
 if(!validRuby(spans,text,count))throw Error('INVALID_CHAR_RUBY');
 const field=spans.map(([start,len,reading])=>start+':'+len+':'+Buffer.from(reading,'utf16le').swap16().toString('hex')).join('|');
 if(field.length>8192)throw Error('INVALID_CHAR_RUBY');return ' ruby='+field;
}
function parseRuby(field,text,count){
 if(typeof field!=='string'||!field||field.length>8192)return null;
 const parts=field.split('|');if(parts.length>64)return null;const spans=[];
 for(const part of parts){const m=/^(0|[1-9]\d{0,3}):([1-9]\d?):([0-9a-f]+)$/.exec(part);if(!m||m[3].length%4)return null;
  spans.push([Number(m[1]),Number(m[2]),Buffer.from(m[3],'hex').swap16().toString('utf16le')]);}
 return validRuby(spans,text,count)?spans:null;
}
function rubyPairs(rec){
 if(!validRuby(rec.ruby,rec.text,rec.rects.length))return [];
 const chars=[...rec.text].filter(c=>c!=='\n');return rec.ruby.map(([start,len,reading])=>[chars.slice(start,start+len).join(''),reading,chars.slice(0,start).filter(c=>!/\s/u.test(c)).length]);
}

/* ---- geometry ----------------------------------------------------------------------------------------------------
   Game screen -> client pixels. The engine's own viewport wins; otherwise the game screen is fitted into the client
   area keeping its aspect ratio and centred (KiriKiri and Ren'Py letterbox that way). */
function viewportOf(rec,cw,ch){
 const v=rec.viewport||[0,0,0,0];
 // GlyphQuads reports the complete presented back buffer here, in buffer pixels.
 // Its cells follow the full client on each axis, just like the GPU page record.
 if(rec.engine==='gpu'&&cw>0&&ch>0&&rec.sw>0&&rec.sh>0&&
    v[0]===0&&v[1]===0&&v[2]===rec.sw&&v[3]===rec.sh)return [0,0,cw,ch];
 if(v[2]>0&&v[3]>0)return v;
 if(!(rec.sw>0&&rec.sh>0&&cw>0&&ch>0))return [0,0,cw||rec.sw,ch||rec.sh];
 const k=Math.min(cw/rec.sw,ch/rec.sh),w=rec.sw*k,h=rec.sh*k;return [(cw-w)/2,(ch-h)/2,w,h];
}
function toClient(rec,cw,ch){
 const [vx,vy,vw,vh]=viewportOf(rec,cw,ch),kx=rec.sw>0?vw/rec.sw:1,ky=rec.sh>0?vh/rec.sh:1;
 return (rec.rects||[]).map(([x,y,w,h])=>[vx+x*kx,vy+y*ky,w*kx,h*ky]);
}

/* ---- hidden confirmation -----------------------------------------------------------------------------------------
   The rule the other layers use (E667 glyph hide, E472 KiriKiri): MeguLit only takes a line over after the game side
   reported that very line drawn invisible. A path that never confirms within `grace` lines stays read-only. */
class HiddenGate{
 constructor({grace=3}={}){this.grace=grace;this.lines=new Map();this.misses=0;this.confirmed=false;}
 /* the latest record of a line decides (a game side that draws its text again sends hidden=0 for the same line) */
 report(rec){if(!rec)return false;const hidden=!!rec.hidden,fresh=!this.lines.has(rec.line);this.lines.delete(rec.line);this.lines.set(rec.line,hidden);
  if(this.lines.size>64)this.lines.delete(this.lines.keys().next().value);
  if(hidden){this.confirmed=true;this.misses=0;}else if(fresh&&++this.misses>=this.grace)this.confirmed=false;return hidden;}
 hidden(line){return this.lines.get(line)===true;}
}

/* ---- crash canary ------------------------------------------------------------------------------------------------
   data/text-paths/<exe name>-<exe size>.json (the key HookBridge uses for its per-game memory). Before a path hides
   anything it is armed; it is cleared once the game has run 20 s with it, or when the game quits. Only an exception
   exit code (NTSTATUS >= 0xC0000000, e.g. 0xC0000005) while armed turns that path off for the game's next launches; a
   kill (exit 1), a normal quit or an exit nobody saw is not a crash. Switching it on again is the user's call (reset()). */
const crash=code=>Number.isInteger(code)&&(code>>>0)>=0xC0000000&&(code>>>0)!==0xFFFFFFFF;
const SAFE_AFTER=20000;
function gameKey(exe){let size=0;try{size=fs.statSync(exe).size;}catch{}return path.basename(String(exe)).replace(/[^A-Za-z0-9._-]/g,'_')+'-'+size;}
class Canary{
 constructor(root,exe,{now=()=>Date.now()}={}){this.file=path.join(root,'data','text-paths',gameKey(exe)+'.json');this.now=now;}
 read(){try{return JSON.parse(fs.readFileSync(this.file,'utf8'))||{};}catch{return {};}}
 write(d){try{fs.mkdirSync(path.dirname(this.file),{recursive:true});const t=this.file+'.'+process.pid+'.tmp';fs.writeFileSync(t,JSON.stringify(d,null,1));fs.renameSync(t,this.file);}catch{}}
 /* at launch: an arm left by the last run (exit unseen) is cleared, not counted as a crash */
 settle(){const d=this.read(),armed=d.armed||{};let changed=false;d.off=d.off||{};
  for(const p of Object.keys(armed)){delete armed[p];changed=true;}
  d.armed=armed;if(changed)this.write(d);return d.off;}
 allowed(p){const d=this.read();return !(d.off&&d.off[p]);}
 arm(p){const d=this.read();d.armed=d.armed||{};if(!d.armed[p]){const t=this.now();d.armed[p]={at:t,alive:t};this.write(d);}}
 alive(p){const d=this.read(),a=d.armed?.[p];if(!a)return;a.alive=this.now();if(a.alive-a.at>=SAFE_AFTER)delete d.armed[p];this.write(d);}
 exited(p,code){const d=this.read(),a=d.armed?.[p];if(!a)return;if(crash(code)){d.off=d.off||{};d.off[p]={at:this.now(),reason:'game exited with code '+code+' '+Math.round((this.now()-a.at)/1000)+' s after '+p+' was switched on'};}delete d.armed[p];this.write(d);}
 reset(p){const d=this.read();if(d.off)delete d.off[p];if(d.armed)delete d.armed[p];this.write(d);}
}

module.exports={ENGINES,ROLES,formatChars,parseChars,emBox,formatRuby,parseRuby,validRuby,rubyPairs,viewportOf,toClient,HiddenGate,Canary,gameKey,SAFE_AFTER,crash};
