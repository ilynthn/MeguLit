// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-19 (user, 素晴らしき日々 BGI: 「やっぱり……いい女には、」「たばこと」「屋上と」「……そして」「ヒラヒラ服だわね……」」 is one sentence the game adds to
   its box piece by piece, one click each; the reader showed four sentences replacing each other). The grown line also
   resolves in the script as one capture (Matcher steps over the resource lines between the messages), so its translation
   is the whole sentence's. Any engine.
   Engine evidence first: a \x05 continuation is joined in the bridge (HookSourceFrames), a page the engine turns or leaving
   the dialogue screen ends the sentence (reset), a new speaker name starts a new one. The text rule is only the fallback
   and stays narrow: the previous line of the same stream is inside an open 「『 (narration without a full stop never joins),
   and the piece does not open a new line (indent, bracket, a name before a bracket). */
const flat=s=>String(s||'').replace(/[\s　]+/g,'');
const NEW_LINE=/^[　 「『（(【［[]/,NAMED_QUOTE=/^[^「『」』。、\s]{1,16}[「『]/;
function unfinished(text){const t=String(text||'').trimEnd();if(!t||/[。．！？!?）)】]$/.test(t))return false;
 let depth=0;for(const c of t){if(c==='「'||c==='『')depth++;else if(c==='」'||c==='』')depth=Math.max(0,depth-1);}
 return depth>0;}
function continues(piece){const t=String(piece||'').replace(/^\n+/,'');return !!t.trim()&&!NEW_LINE.test(t)&&!NAMED_QUOTE.test(t);}
/* Parts of one sentence (joined by PART) in one run of text; only words written with spaces get one between them. */
const PART='\u001e';
function joinRuns(parts){return parts.map(p=>p.trim()).filter(Boolean).reduce((a,b)=>a&&/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Hangul}\d,.!?;:…]$/u.test(a)&&/^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Hangul}\d]/u.test(b)?a+' '+b:a+b,'');}
class SentencePieces{
 constructor(now=()=>Date.now(),{within=60000,max=400}={}){this.now=now;this.within=within;this.max=max;this.last=this.shown=null;}
 /* The line to deliver for this piece: the grown sentence, or the piece itself. speaker: the name the engine gave with it. fresh: the engine
    says that it is a new message, so it is no redraw of the last piece even when it says the same (「…」 one click after 「…」). page: the
    engine puts it on the page of the piece before, on a row of its own (BGI \x05, sent as a message of its own 0.4 s later: サクラノ詩). */
 take(stream,piece,speaker='',speakerAt=Infinity,fresh=false,page=false){const now=this.now(),L=this.shown||this.last,p=String(piece??''),who=String(speaker||'');let out=p;
  /* 2026-11-19 (installed 1.4.17, 素晴らしき日々, pieces 1.8 s apart): the name of the previous piece came after that piece and was still
     recent, so it read as a new speaker and the line did not grow. Only a name that came after the previous piece is a new one. */
  const newName=who&&L&&speakerAt>L.at&&who!==L.speaker;
  if(page&&L&&L.stream===stream&&!newName&&flat(p)&&L.text.length+p.length<this.max){const a=flat(L.text),b=flat(p);
   out=a.endsWith(b)&&!fresh?L.text:L.text.trimEnd()+'\n'+p.replace(/^\n+/,'');}
  else if(L&&L.stream===stream&&now-L.at<this.within&&!newName&&unfinished(L.text)&&continues(p)){const a=flat(L.text),b=flat(p);
   if(b.startsWith(a))out=p; /* the engine sent the grown sentence itself */
   else if(!fresh&&a.endsWith(b))out=L.text; /* the last piece again (a redraw): nothing new */
   else if(L.text.length+p.length<=this.max)out=L.text+p;}
  const grew=out!==p&&!!L;this.last={stream,rows:grew&&(page||!!L.rows),text:out,at:now,speaker:grew?L.speaker||who:who,pieces:grew?(out===L.text?L.pieces:[...L.pieces,p]):[p]};this.shown=null;return out;}
 /* a line the script holds whole goes past take(): it is still what stands on the page a later piece is added to */
 onPage(stream,text){if(flat(text))this.shown={stream,text:String(text),at:this.now(),speaker:'',pieces:[String(text)]};}
 /* The pieces the current grown line was made of (for a translation pieced together when the whole line has none), or null. */
 piecesOf(text){const L=this.last;return L&&L.pieces.length>1&&flat(L.text)===flat(text)?L.pieces.slice():null;}
 /* The line grew inside one run of text; pieces the engine puts on rows of their own (page) keep their rows. */
 inline(text){return !this.last?.rows&&!!this.piecesOf(text);}
 /* The script may hold every piece as a line of its own: an open quotation goes on in it all the same (素晴らしき日々, each piece with its own voice). */
 open(stream,piece){const L=this.shown||this.last;return !!L&&L.stream===stream&&unfinished(L.text)&&continues(piece);}
 /* A name given just after a line (a name stream flushed later than the text) belongs to that line. */
 nameAfter(name,at=this.now()){const L=this.shown||this.last;if(L&&!L.speaker&&name&&at-L.at>=0&&at-L.at<=1000)L.speaker=String(name);}
 reset(){this.last=this.shown=null;}
}
module.exports={SentencePieces,PART,joinRuns,unfinished,continues};
