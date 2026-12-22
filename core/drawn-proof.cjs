// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* source.drawnOnly (core/profiles/uncalibrated.cjs: a game nobody calibrated). The reader shows what the game is drawing on its
   window, so a line of a text stream needs a layer that saw the game draw it.

   2026-12-23 (モノクローム・エンパイア, YU-RIS, standing on its title page): one second after the start the bridge selected a read-only
   string stream; its first text was 149 characters the script had only loaded (ysr003, ==, ysr001 … プレートラント王国, 白炎 …).
   The glyph layer said the game had rasterised none of it, the GPU layer had no page, the page locator did not find it on the
   window; the reader showed it all the same, with a translation from the online provider.

   Which lines wait: a line the selected stream of the generic text hook hands over, when that stream cannot write back. A stream
   that writes back sits on the engine's own display call; a line an engine reader, a page model or the screen delivers comes with
   its draw. Everything else is as before.
   What counts as seen, each from the layer that owns it (HookNative.drawnSeen):
     glyph   the glyph layer matched rasterised characters to the line it was pushed (hookGlyphDots records)
     engine  an engine hook or the GPU layer reported the line's characters with their boxes (hookCharRects)
     page    a page model reported the line drawn; the page locator found it on the window (hookEngineLine)
   A line nobody saw is kept until the next one comes, in case its draw is reported after its text, and is never shown otherwise. */
/* without blanks (\s also takes U+3000 and U+FEFF), the zero-width space and the row mark of an engine record */
const flat=s=>String(s||'').replace(new RegExp('[\\s'+String.fromCharCode(0x200b,0x1f)+']+','g'),'');
/* how long a draw stands for a line that comes after it (a hook that fires once the engine has drawn) */
const SEEN_MS=3000;
/* is this draw the line's own? A layer that reports more than the line (a page of several lines) has drawn it; a layer that reports
   less (a line still being typed, a line the stream hands over with its speaker) must have drawn at least half of it: one name or
   one menu word that also stands in a long text is not that text on the window. */
function covers(drawn,line){
 if(!drawn||!line)return false;
 if(drawn===line)return true;
 if(drawn.length>=line.length)return line.length>=2&&drawn.includes(line);
 return drawn.length>=Math.max(2,line.length/2)&&line.includes(drawn);
}
class DrawnProof{
 constructor(){this.seen=[];this.held=null;}
 /* a layer saw the game draw this text */
 saw(text,layer,now){
  const f=flat(text);if(!f)return;
  const old=this.seen.find(s=>s.f===f);
  if(old){old.at=now;old.layer=layer;return;}
  this.seen.push({f,layer,at:now});if(this.seen.length>24)this.seen.shift();
 }
 /* the layer that saw this line, '' when none did */
 layerFor(text,now){
  const f=flat(text);
  for(let i=this.seen.length-1;i>=0;i--){const s=this.seen[i];if(now-s.at<=SEEN_MS&&covers(s.f,f))return s.layer;}
  return '';
 }
 hold(line){this.held=line;}
 /* the held line, if this draw is its own */
 take(text){
  const h=this.held;if(!h||!covers(flat(text),flat(h.text)))return null;
  this.held=null;return h;
 }
 reset(){this.seen=[];this.held=null;}
}
/* does this line wait for its draw? authority = the bridge's message of the line (HookNative.deliverSource) */
function waits(hook,origin,engine,nativeLine,authority){
 if(hook.profile?.source?.drawnOnly!==true||engine||nativeLine||authority?.drawnBy)return false;
 if(authority?.type!=='hookSource'||!(origin===undefined||origin===''||origin==='live'||origin==='history'))return false;
 const selected=(hook.state?.hookThreads||[]).find(t=>t&&t.selected===true);
 return !!selected&&selected.embeddable!==true;
}
module.exports={DrawnProof,waits,covers,flat};
