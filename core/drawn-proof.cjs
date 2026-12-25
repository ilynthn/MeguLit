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
   Only while the glyph layer is there to say so (2026-12-23 review of #2686: in read mode, with the floating frame, with no window
   bound or hiding off nothing reports a draw, and a game with a read-only stream showed no line at all): the bridge marks each line
   it delivers with glyphWatch, true when the font layer in the game is connected and armed for it and MeguLit does not itself keep
   the draw from happening (HookBridge GlyphWitness: a stream confirmed hide-only, a skipped draw call). Without that mark the line is
   shown as it comes. A layer is a witness once it has seen the game draw one of its lines. Until then (an engine that keeps its glyphs or draws from
   textures; KiriKiri 2 without KAG, whose draw call MeguLit empties before a glyph is made: its first two lines stood in neither the
   game nor the reader) a line that reads as a sentence is shown as it comes, and a text that does not (a table of names and file
   names, a menu word, a resource name: readsAsLine) waits. After that, BLIND lines in a row nobody saw are shown again until a layer sees one of them.
   What counts as seen, each from the layer that owns it (HookNative.drawnSeen):
     glyph   the glyph layer matched rasterised characters to the line it was pushed (hookGlyphDots records): most of them, or the
             first ones in a row (a line being typed). One common kana that a menu drew is not the line
     engine  an engine hook or the GPU layer reported the line's characters with their boxes (hookCharRects)
     page    a page model reported the line drawn; the page locator found it on the window (hookEngineLine)
   A line nobody saw is kept until the next one comes, in case its draw is reported after its text, and is never shown otherwise. */
/* without blanks (\s also takes U+3000 and U+FEFF), the zero-width space and the row mark of an engine record */
const flat=s=>String(s||'').replace(new RegExp('[\\s'+String.fromCharCode(0x200b,0x1f)+']+','g'),'');
/* how long a draw stands for a line that comes after it (a hook that fires once the engine has drawn) */
const SEEN_MS=3000;
/* and how long the draw of a line may follow its text: until then the line before it stays in the reader (HookNative.undrawn) */
const DRAW_AFTER_MS=600;
/* so many lines in a row that no layer saw: the armed layer cannot see this game draw */
const BLIND=2;
/* 2026-12-25 (a Majiro game nobody calibrated, cloud run): the engine layer had seen 110 lines when the player opened the settings, which type three
   sentences about themselves over and over. The third was let through and stood on the title page as the first line. An engine layer that has seen so
   many lines (KNOWN) sees this game draw: it takes more texts it did not see, each another one, to say it no longer does */
const KNOWN=8,BLIND_KNOWN=6;
/* does this read as a sentence of a message box: every row of it has Japanese (a script's file name or an operator does not), and it has a
   sentence's marks or a sentence's length (セーブ, 白炎, プレートラント王国 have neither) */
const SENTENCE_CHARS=12;
function readsAsLine(text){return (/[。、！？!?「」『』（）…―—]/.test(text||'')||flat(text).length>=SENTENCE_CHARS)&&String(text||'').split(/[\r\n\u001f]+/).filter(r=>flat(r)).every(r=>/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]|[…―—]/.test(r));}
/* is this draw the line's own? A layer that reports more than the line (a page of several lines) has drawn it; a layer that reports
   less (a line still being typed, a line the stream hands over with its speaker) must have drawn at least half of it: one name or
   one menu word that also stands in a long text is not that text on the window. */
function covers(drawn,line){
 if(!drawn||!line)return false;
 if(drawn===line)return true;
 if(drawn.length>=line.length)return line.length>=2&&drawn.includes(line);
 return drawn.length>=Math.max(2,line.length/2)&&line.includes(drawn);
}
/* do the glyphs the font layer matched (indices into the line it was pushed) say the line itself was drawn? */
function glyphsDraw(text,indices){
 const drawn=new Set(indices),line=[];for(let i=0;i<text.length;i++)if(flat(text[i]))line.push(i);
 if(!line.length)return false;
 const hits=line.filter(i=>drawn.has(i)).length;
 return hits*2>=line.length||line.length>3&&line.slice(0,3).every(i=>drawn.has(i));
}
class DrawnProof{
 constructor(){this.reset();}
 /* a layer saw the game draw this text; engine + line: the engine record it came with */
 saw(text,layer,now,engine='',line=0){
  const f=flat(text);if(!f)return;
  if(this.passed&&covers(f,flat(this.passed)))this.proven=true;
  const old=this.seen.find(s=>s.f===f);
  if(old){old.at=now;old.layer=layer;if(engine){old.engine=engine;old.line=line;}return;}
  this.seen.push({f,layer,at:now,engine,line});if(this.seen.length>24)this.seen.shift();
 }
 /* the engine took this line, and what stood before it, off the window: whichever layer saw those texts, they are drawn no more, and the
    same words coming again need a draw of their own */
 cleared(engine,line){
  const gone=this.seen.filter(s=>s.engine===engine&&s.line<=line);
  this.seen=this.seen.filter(s=>!gone.some(g=>g===s||covers(g.f,s.f)&&s.engine!==engine));
 }
 /* the layer that saw this line, '' when none did */
 layerFor(text,now){
  const f=flat(text);
  for(let i=this.seen.length-1;i>=0;i--){const s=this.seen[i];if(now-s.at<=SEEN_MS&&covers(s.f,f)){this.shown(s.layer,f);return s.layer;}}
  return '';
 }
 shown(layer,f){this.unseen.clear();this.proven=true;if(layer==='engine'&&f!==this.lastEngine){this.lastEngine=f;this.byEngine++;}}
 hold(line){this.unseen.add(flat(line.text));this.held=line;}
 /* no layer has seen any of this game's lines yet: a line that reads as one is shown, and is what a draw reported later is held against */
 unproven(text){if(this.proven||!readsAsLine(text))return false;this.passed=text;return true;}
 /* a newer line went to the reader: a draw reported late for the one still waiting may not bring that back over it */
 release(){this.held=null;}
 /* the armed layer has seen none of the last lines: it cannot tell for this game */
 get blind(){return this.unseen.size>=(this.byEngine>=KNOWN?BLIND_KNOWN:BLIND);}
 /* the held line, if this draw is its own */
 take(text,layer){
  const h=this.held;if(!h||!covers(flat(text),flat(h.text)))return null;
  this.held=null;this.shown(layer,flat(h.text));return h;
 }
 reset(){this.seen=[];this.held=null;this.unseen=new Set();this.byEngine=0;this.lastEngine='';this.passed='';this.proven=false;}
}
/* does this line wait for its draw? authority = the bridge's message of the line (HookNative.deliverSource) */
function waits(hook,origin,engine,nativeLine,authority){
 if(hook.profile?.source?.drawnOnly!==true||engine||nativeLine||authority?.drawnBy)return false;
 if(authority?.type!=='hookSource'||authority.glyphWatch!==true||!(origin===undefined||origin===''||origin==='live'||origin==='history'))return false;
 const selected=(hook.state?.hookThreads||[]).find(t=>t&&t.selected===true);
 return !!selected&&selected.embeddable!==true;
}
module.exports={DRAW_AFTER_MS,DrawnProof,waits,covers,glyphsDraw,readsAsLine,flat};
