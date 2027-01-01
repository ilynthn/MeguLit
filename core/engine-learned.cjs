// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 what a native layer that knows no engine worked out about this very exe (native/megulithook/EngineLearned.h: GdiGlyphBody.h,
   KeptGlyphs.h; native/gpuhide/GlyphQuads.h Known), or one whose engine does not say which text box is the dialogue (LightVnBody.h), kept from one start of the game to the next: a game may show its first sentences itself
   the first time learning mode is on, never again after that. Beside the calibration record of the exe's hash
   (core/auto-profile.cjs learnedStore), on this PC only; clearing the calibration clears it.
     in   hookEngineDraw  `ToMe_DRAWRUN engine=<gdi|keptglyphs|lightvn|bgi|qlie|artemis> learned v=1 key=value ...`   (`learned none`: it does not hold any more; bgi and qlie
          know their engine and keep only where messages begin, native/megulithook/BgiBody.h and QlieBody.h Start; artemis the text layer the lines stand in, ArtemisLines.h Keep)
          hookLearned     {layer:'gpu', text}
          core/drawn-pieces.cjs  {layer 'pieces', `v=1 split=1`}: the game stops inside a row of its text stream; read there, sent nowhere
          core/alice-draw.cjs  {layer 'alicesoft'}: the windows a System 3.x game writes its messages in; they go out as its own `#alice window` lines
     in   the font probe's hookFont (services/reader.cjs engineFont, recallFont)
     out  `#learned <engine> v=1 ...` in the game's control file (core/engine-draw.cjs), {type:'learned',layer:'gpu',text} to the bridge
   What the text says is the layer's own business, and so is checking it against the game before anything is hidden with it. */
const Profiles=require('./profiles/index.cjs');
const LAYERS=['gdi','keptglyphs','lightvn','bgi','qlie','artemis','gpu','font','pieces','alicesoft'],NATIVE=['gdi','keptglyphs','lightvn','bgi','qlie','artemis'],KEY={artemis:'draw.artemisLines',bgi:'draw.engineBody',qlie:'draw.engineBody',gpu:'hide.gpuRemember',font:'draw.fontRemember',pieces:'source.drawnPieces',alicesoft:'draw.aliceText'};
const TEXT=/^v=1(?: [a-z][a-z0-9]{0,11}=[-\w.,:;]{1,400}){1,40}$/i;
const valid=text=>typeof text==='string'&&text.length<=900&&TEXT.test(text);
/* lightvn: a game of that engine nobody calibrated, and nobody made a diff for */
const uncalibrated=p=>p?.engine==='lightvn'&&Profiles.get(p,'draw.engineBody',false)===true&&/engine-uncalibrated/.test(String(p.layers||''));
const allowed=(h,layer)=>LAYERS.includes(layer)&&(layer==='lightvn'?uncalibrated(h.profile):Profiles.get(h.profile,KEY[layer]||'draw.glyphWatch',false)===true);
/* the exe's hash is known and belongs to this very run (services/self-check-live.cjs bindKey), else nothing is read or written */
const storage=h=>{const s=h.learnedStorage,run=h.constructor.runOf;return s&&(h.target?.pid&&s.run===run(h.target.pid,h.target.started)||s.run===run(h.pid,h.started))?s:null;};
/* `ToMe_DRAWRUN engine=<e> learned <text>` -> the text, '' for any other line */
const said=line=>/^ToMe_DRAWRUN engine=[a-z]{2,16} learned (.{4,900})$/.exec(String(line||''))?.[1]||'';
function keep(h,layer,text){
 const s=storage(h);if(!s||!allowed(h,layer)||text!=='none'&&!valid(text))return false;
 h.trace?.('layer learned '+layer+(text==='none'?': dropped':''));
 try{return s.save(layer,text==='none'?null:text);}catch{return false;}}
/* 2027-01-01 (Dark Blue): up to 1.4.48 the GPU layer could take the page-turn mark, one quad in the corner, for a line of one character and keep it
   as the dialogue's place; every later start hid nothing. GlyphQuads.h Report starts the area at 0 and ends it eight glyph heights right of what it
   learned on, or at the target's right edge if that is further. Past the edge the text therefore says how wide that was: one quad, and nothing seen
   since began anywhere else. An area that ends at the edge does not say it, and is left alone */
const ONE=/^v=1 rt=(\d+),\d+,\d+ bb=\d+,\d+ area=0,-?\d+,(\d+),(\d+) gh=([\d.]+) from=(-?\d+),(-?\d+),(-?\d+),(-?\d+) tex=/;
function oneQuad(text){
 const m=ONE.exec(text);if(!m)return false;const [rt,w,h,gh,left,right,high,low]=m.slice(1).map(Number),wide=w-8*gh-left;
 return w>rt&&left===right&&high===low&&Math.abs(h-4*gh)<=2&&wide>0&&wide<=gh*1.25;}
/* what the run started with: a layer reads it once, and saying something new must not rewrite the control file under it */
function kept(h,layer){
 const s=storage(h);if(!s||!allowed(h,layer))return '';
 if(h.learnedAtStart?.storage!==s)h.learnedAtStart={storage:s,texts:{}};
 const texts=h.learnedAtStart.texts;
 if(!(layer in texts)){let v='';try{v=s.load(layer)||'';if(layer==='gpu'&&oneQuad(v)){v='';h.trace?.('layer learned gpu: dropped, one quad');s.save(layer,null);}}catch{}texts[layer]=valid(v)?v:'';}
 return texts[layer];}
/* the control file's lines */
const lines=h=>NATIVE.map(l=>[l,kept(h,l)]).filter(([,t])=>t).map(([l,t])=>'#learned '+l+' '+t);
/* the graphics layer has no control file: the bridge gets its text once per bridge process, after the profile */
function offer(h){
 if(!h.process?.stdin?.writable||h.learnedOffer?.process===h.process)return;const text=kept(h,'gpu');if(!text)return;
 h.learnedOffer={process:h.process};h.send({type:'learned',layer:'gpu',text});
 queueMicrotask(()=>{if(h.gpuKnown?.())try{h.onGpuKnown?.();}catch(e){h.trace?.('graphics layer known: '+(e?.message||e));}});}
const LINE=/^#learned (?:gdi|keptglyphs|lightvn|bgi|qlie|artemis) (v=1 .+)$/;
const isLine=l=>typeof l==='string'&&valid(LINE.exec(l)?.[1]);
/* the face the font probe named (native/fontprobe: only after 30 characters, so the first sentences of every start were in another face, the one
   the last game had left in the settings). in: the probe's hookFont; out: the same message again, of the probe's rank, so what it reports in
   this run goes over it */
function keepFont(h,m){
 const face=String(m.face||''),size=Number(m.size)||0,weight=Number(m.weight)||0;if(!face||face.length>64)return false;
 const text='v=1 src='+(/^[a-z]{1,8}$/.test(m.engine)?m.engine:'gdi')+' size='+size+' weight='+weight+' face='+Buffer.from(face,'utf8').toString('hex');
 return keep(h,'font',text);}
function font(h){
 const m=/^v=1 src=([a-z]{1,8}) size=(\d{1,4}) weight=(\d{1,4}) face=((?:[0-9a-f]{2}){1,200})$/.exec(kept(h,'font'));if(!m)return null;
 return {type:'hookFont',engine:m[1],probe:true,remembered:true,face:Buffer.from(m[4],'hex').toString('utf8'),size:+m[2],weight:+m[3],bold:+m[3]>=600,prerendered:''};}
module.exports={LAYERS,storage,keepFont,font,valid,said,keep,kept,offer,lines,isLine};
