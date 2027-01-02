// SPDX-License-Identifier: GPL-3.0-or-later
(function installHookReader(){
 'use strict';if(!document.documentElement||!window.__megulitChinese?.galStatus){document.addEventListener('DOMContentLoaded',installHookReader,{once:true});return;}const b=window.__megulitChinese;if(b.hookReader)return;b.hookReader=true;if(!b.islandPage)window.MeguLitIslandPage?.install(window);let root,text='',active=false,recovering=false,sequence=0;
 const pageMetadata=new Map();
 let lineFields=null;
 const emptyColors=[];
 let colorSpans=emptyColors,colorOffset=0;
 function paintColors(nodes,spans=colorSpans,at=colorOffset){
  let range=0;
  for(const glyph of nodes){
   while(range<spans.length&&spans[range].end<=at)range++;
   const span=spans[range];
   if(span&&at>=span.start&&/^#[\da-f]{6}$/i.test(span.color)){
    glyph.dataset.inlineColor='';
    glyph.style.setProperty('--megulit-inline-color',span.color);
    if(span.edge){glyph.dataset.inlineEdge='';glyph.style.setProperty('--megulit-inline-edge',span.edge);}
    else {delete glyph.dataset.inlineEdge;glyph.style.removeProperty('--megulit-inline-edge');}
   }else if(glyph.dataset.inlineColor!==undefined){
    delete glyph.dataset.inlineColor;
    glyph.style.removeProperty('--megulit-inline-color');
    delete glyph.dataset.inlineEdge;
    glyph.style.removeProperty('--megulit-inline-edge');
   }
   at+=glyph.textContent.length;
  }
 }
 window.MeguLitTypewriter?.bindBridge(b);
 // Speaker metadata belongs in LOG; the reading overlay and its character indexes contain only dialogue.
 b.splitDialogue=(src,message)=>{
  const text=String(src||''),name=message?.hookSpeaker||'';
  if(message?.hookScriptReading&&message.hookScriptFields?.text===src)return {name,text,scriptReading:true};
  // Older messages carried the label inside the line. An explicit empty
  // speaker is authoritative, including for narration that ends in a quote.
  if(!message?.hookScriptReading&&!(message&&'hookSpeaker' in message)){
   const value=text.trim();
   const label=/^【([^【】\r\n]{1,40})】\s*([「『][\s\S]*)$/.exec(value)
    ||/^([^「『（(。、\r\n]{1,12})\r?\n\s*([「『（(][\s\S]*)$/.exec(value)
    ||/^([^\s「『（(]{1,10})([「『][\s\S]*[」』])$/.exec(value);
   if(label)return {name:label[1].trim(),text:label[2]};
  }
  return {name,text};
 };
 // Games that put several lines on one page (ISLAND) report per line whether it joins the page (hookPage, from the
 // engine draw hook, a few ms after the text). The page's earlier lines stay above the current one until the game
 // turns the page. A new line waits up to 150 ms for that report so the earlier lines never flash away and back.
 let page=[],pending=null,pageEngineAt=0,early=null,engine='',lastPageLine=0;
 const reports=new Map();
 /* 2026-11-19 (user: 「所有游戏都禁止复读」) last guard before the screen: a sentence (normalised, ruby base or reading form) already on
    the page is never appended again, and one frame holding it several times shows it once (line-once.js) */
 const once=src=>{const L=window.MeguLitLineOnce;if(!L)return src;const bare=L.stripStageNotes(src);return L.collapse(bare).text;};
 const onPage=(list,s)=>{const L=window.MeguLitLineOnce;return !!s&&list.some(x=>L?L.variant(x,s):x.replace(/\s+/g,'')===s.replace(/\s+/g,''));};
 const join=(list,old,next)=>!old||onPage(list,old)||onPage([next],old)?list.filter(x=>!onPage([next],x)):list.concat(old).filter(x=>!onPage([next],x));
 const token=value=>{value=value.replace(/[ \u3000\r\n]/g,'');let h=2166136261;for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619);return h>>>0;};
 /* 2026-12-26 (CatSystem2): the box was closed, a new line is here and waits for the engine's word on its page (up to 1.2 s). What stands in the document is the
    line of before the box closed: it is not shown again. The box closed over a menu brings no new line, and its line is back at once */
 let over=false;const lineOver=on=>{if(over===on)return;over=on;document.body.classList.toggle('megulit-line-over',on);window.__megulitHitRegionsRefresh?.(true);};
 const decide=same=>{if(!pending)return;const p=pending;pending=null;clearTimeout(p.timer);lineOver(false);page=same&&p.previous?join(p.page,p.previous,text):[];paint();window.__megulitTextPosition?.refresh?.();};
 const resetPage=()=>{lineOver(false);lineFields=null;pageMetadata.clear();boxCleared=true;if(pending)clearTimeout(pending.timer);pending=null;page=[];early=null;reports.clear();lastPageLine=0;pageEngineAt=0;engine='';};/* 2026-11-20 text-place.js: the game drew this line where a new page starts (not under the page's earlier lines): they go */b.hookPageReset=()=>{if(!page.length)return;page=[];paint();};
 b.hookPage=m=>{/* #468 the engine's page text shows the page was turned before the current line */if(m&&m.reset===true){b.hookPageReset();return;}if(b.islandPage?.page(m))return;if(!m||typeof m.same!=='boolean')return;
  if(Number.isSafeInteger(m.line)){if(m.line<=lastPageLine)return;lastPageLine=m.line;}
  pageEngineAt=Date.now();
  if(Number.isSafeInteger(m.token)&&m.token>=0){
   // A draw for a previous/next sentence must never settle the current sentence merely because it arrived nearby.
   reports.set(m.token,{same:m.same,at:Date.now()});for(const [key,r]of reports)if(Date.now()-r.at>5000||reports.size>64)reports.delete(key);
   if(pending&&pending.token===m.token){reports.delete(m.token);decide(m.same);}return;
  }
  if(pending&&pending.token===null)decide(m.same);else early={same:m.same,at:Date.now()};
 };
 /* 2026-11-19 (千恋＊万花 / ISLAND settings page: the page's typed-out preview text went into the reader) by state, not by content.
    Only evidence that the dialogue box is gone (the text window hidden, the box not in the scene, the engine saying so) holds a
    line that arrives once the box has been gone 0.8 s; an inferred hide (a lost wait marker in auto mode, skipping) never does.
    The newest held line is shown when the box comes back (a CG scene whose box returns with its next line, #114). Text typed out on a
    page while the box stays away (one piece the beginning of another) is dropped and never drawn later.
    2026-12-31 (a player: the game was on the next sentence, MeguLit on the one before): two sentences that came while the box was away,
    or one more than 3 s before it was back, were dropped as well, and the line of before stood there. */
 let hiddenAt=0,held=null,heldTexts=new Set(),replaying=false;
 const typedOut=texts=>{const all=[...texts].map(flat).filter(Boolean);return all.some(a=>all.some(c=>c.length>a.length&&c.startsWith(a)));};
 /* 2026-11-19 (素晴らしき日々 BGI 「やっぱり……いい女には、」+「たばこと」+「屋上と」…: the source grows one open quotation piece by piece and
    sends each stage as a new line, sequence + 1). A new line whose text starts with the line on screen (spaces aside) is that line
    growing when the line on screen is an open quotation (a 「『 not closed yet; a ？ inside it does not end it), the box was not cleared in between and
    the speaker is the same: the shown characters stay on their nodes and places and only the new ones are typed. */
 let continued=null,boxCleared=false,speaker='',lineSpeaker='';const flat=v=>String(v||'').replace(/[\s　]+/g,'');
 const openLine=v=>{const t=String(v||'').replace(/\s+$/,'');if(!t)return false;return Math.max(t.lastIndexOf('「'),t.lastIndexOf('『'))>Math.max(t.lastIndexOf('」'),t.lastIndexOf('』'));};
 const grows=(old,next)=>{const a=flat(old),c=flat(next);return !!a&&c.length>a.length&&c.startsWith(a)&&openLine(old);};const HIDDEN_HOLD_MS=800,GONE=/^(?:window|scene|engine)$/;
 const previous=b.galStatus;b.galStatus=m=>{
  const split=()=>m.studyLine?{name:m.hookSpeaker||'',text:m.hookSource,scriptReading:true}:typeof m.hookSource==='string'?b.splitDialogue(m.hookSource,m):null;let dialogue=split();
  // LOG can be notified synchronously by a page, or later by the rendered line.
  if(m.type==='gameClosed'||m.hookActive===false||m.hookSource===null||m.hookScriptReading===false)b.hookScriptDialogue=null;
  else if(dialogue)b.hookScriptDialogue=dialogue.scriptReading?dialogue:null;
  if(!replaying)previous(m);if((m.dialogVisible===false&&GONE.test(String(m.reason||'')))||m.type==='gameClosed'||m.hookSource===null)boxCleared=true;if(typeof m.dialogVisible==='boolean'){if(m.dialogVisible){hiddenAt=0;const h=held,texts=heldTexts;held=null;heldTexts=new Set();if(h&&!typedOut(texts)){replaying=true;try{b.galStatus(h);}finally{replaying=false;}}}else hiddenAt=GONE.test(String(m.reason||''))?(hiddenAt||Date.now()):0;}if(typeof m.hookSourceRead==='boolean')document.body.classList.toggle('megulit-line-read',m.hookSourceRead);if(b.islandPage?.accept(m,dialogue)){active=recovering=false;text='';resetPage();root?.remove();root=null;return;}
  dialogue??=split();/* the page let go of its line: it is this reader's now */
  if(m.type==='gameClosed'||m.hookSource===null){colorSpans=emptyColors;held=null;heldTexts=new Set();hiddenAt=0;speaker=lineSpeaker='';continued=null;document.body.classList.toggle('megulit-line-read',false);resetPage();text='';}
  if(m.hookActive===false||m.hookSource===''){
   lineFields=null;
   for(const metadata of pageMetadata.values())delete metadata.fields;
  }
  if(m.hookSpeakerLate===sequence&&m.hookSpeaker)lineSpeaker=m.hookSpeaker;
  if(m.hookColorSequence===sequence&&Array.isArray(m.hookSourceColors))colorSpans=m.hookSourceColors;
  if(typeof m.hookActive==='boolean')active=m.hookActive;if(typeof m.hookRecovering==='boolean')recovering=m.hookRecovering;
  if(typeof m.hookSourceEngine==='string'&&m.hookSourceEngine!==engine){if(engine)resetPage();engine=m.hookSourceEngine;}
  if(m.hookSource===text)held=null;/* the line on the page was said again after them: it is the newest */
  if(typeof m.hookSource==='string'&&hiddenAt&&Date.now()-hiddenAt>=HIDDEN_HOLD_MS&&m.hookSource!==text){held=m;heldTexts.add(m.hookSource);b.hookHiddenHeld=(b.hookHiddenHeld||0)+1;return;}
  if(dialogue){const next=dialogue.scriptReading?dialogue.text:once(dialogue.text),old=text,oldSequence=sequence;let reopened=false;sequence=Number.isSafeInteger(m.hookSequence)?m.hookSequence:next===text?sequence:sequence+1;/* the same line redrawn from its start (a shorter piece of what is shown) keeps the whole line: nothing is cut, nothing typed again */{const k=window.MeguLitLineOnce?.key||(v=>String(v||'').replace(/[\s　]+/g,''));text=sequence===oldSequence&&old&&k(next)&&k(next).length<k(old).length&&k(old).startsWith(k(next))?old:next;}
   if(text&&text!==old)b.prefetchRuby?.(text);/* before the sentence is laid out, 20 to 40 ms on a slow machine: its characters wait for the answer, and not for long (gal.js READINGS_MS) */
   for(const key of pageMetadata.keys())if(!page.includes(key)&&key!==pending?.previous)pageMetadata.delete(key);
   const hasInk=colorSpans.length||lineSpeaker;
   if(old&&old!==text&&(hasInk||lineFields))pageMetadata.set(old,{spans:colorSpans,offset:colorOffset,
    ...(hasInk&&{speaker:lineSpeaker}),...(lineFields&&{fields:lineFields})});
   // Ranges in the script refer to the exact displayed UTF-16 string.
   // A shorter redraw in the same sequence keeps the complete line above.
   if(text===next&&('hookScriptFields' in m||sequence!==oldSequence||text!==old)){
    const fields=m.hookScriptFields;
    lineFields=text&&fields?.text===text&&m.hookActive!==false&&m.type!=='gameClosed'?fields:null;
   }
   if(text===next&&('hookSourceColors' in m||sequence!==oldSequence||text!==old)){
    colorOffset=m.hookSource.lastIndexOf(text);
    colorSpans=colorOffset>=0&&Array.isArray(m.hookSourceColors)?m.hookSourceColors:emptyColors;
   }
   {const who=String(m.hookSpeaker||dialogue.name),before=flat(old),after=flat(text);
    const appended=Number(m.hookSourceContinues)>0&&before&&after.length>before.length&&after.startsWith(before);
    if(sequence===oldSequence){}else if(!boxCleared&&!(who&&speaker&&who!==speaker)&&(appended||grows(old,text)))continued=sequence;else continued=null;
    lineSpeaker=who;if(who)speaker=who;reopened=sequence!==oldSequence&&boxCleared;boxCleared=false;}
   if(b.textPlaceEngineRowsActive?.()){if(pending)clearTimeout(pending.timer);pending=null;lineOver(false);page=[];}
   else if(sequence!==oldSequence&&continued!==sequence){if(pending)decide(false);const key=/^(?:cs2|krkr|renpy|ocr)$/.test(engine)?token(m.studyLine?.original||next):null,report=key!==null?reports.get(key):early&&Date.now()-early.at<300?early:null;early=null;
    if(report&&Date.now()-report.at<5000){if(key!==null)reports.delete(key);page=report.same&&old?join(page,old,next):[];}
    else if((/^(?:cs2|krkr|renpy|ocr)$/.test(engine)||Date.now()-pageEngineAt<10*60*1000)&&next){pending={page,previous:old,token:key,timer:setTimeout(()=>decide(false),/^(?:cs2|krkr|renpy|ocr)$/.test(engine)?1200:150)};if(reopened&&old)lineOver(true);return;}else page=[];}}
  if(!pending){paint();window.__megulitTextPosition?.refresh?.();}};
 // Current native coordinates describe the current line. Earlier page lines occupy space above it in the DOM.
 b.pagePositionReady=()=>!pending;
 b.hookPageLines=()=>page.slice();
 // Expose the same matched fields for the current and earlier page lines.
 b.hookLineFields=(line=text)=>{
  if(!text)return null;
  if(line===text)return lineFields;
  return page.includes(line)?pageMetadata.get(line)?.fields??null:null;
 };
 b.hookLineSpeaker=line=>flat(line)===flat(text)?lineSpeaker:page.includes(line)?pageMetadata.get(line)?.speaker:undefined;
 b.currentPageToken=()=>/^(?:cs2|krkr|renpy|ocr)$/.test(engine)?token(b.studyLine?.original||text):null;
 b.pageHistoryHeight=()=>{const host=root?.querySelector('.megulit-page-lines');return host?.getBoundingClientRect?.().height||0;};
 function pageLines(sentence){let host=sentence.querySelector(':scope>.megulit-page-lines');if(!page.length){host?.remove();return;}if(!host){host=document.createElement('div');host.className='megulit-page-lines';host.__megulitKey='';}if(sentence.firstChild!==host)sentence.prepend(host);const key=page.join('\u0001');if(host.__megulitKey===key)return;host.__megulitKey=key;/* 2026-11-21 (owner, STEINS;GATE: 「所有上去的文字没办法点读和拖动来查」): one megulit-page-char per character, so a click or a drag on an earlier line of the page finds it (selection.js); not char-token, which the sentence's own passes count */host.replaceChildren(...page.map(line=>{const d=document.createElement('div');for(const c of [...line]){const s=document.createElement('span');s.className='megulit-page-char';s.textContent=c;d.append(s);}const ink=pageMetadata.get(line);if(ink)paintColors(d.children,ink.spans,ink.offset);/* 2026-11-21 (owner, STEINS;GATE): each earlier line keeps its own translation under it until the page turns. The row's height is reserved at once (one translation row, the user's size) and the text only shows in it when it is known, so a late translation never moves the Japanese */const tr=document.createElement('div');tr.className='megulit-page-tr';if(b.studyLine)tr.dataset.study='';tr.dataset.noI18n='';tr.__megulitKey=pageKey(line);tr.textContent=pageTr.get(tr.__megulitKey)||'';d.append(tr);return d;}));/* the same room as the current translation row (inject.js translationReserveFor), measured once the rows are in the page */for(const tr of host.querySelectorAll('.megulit-page-tr')){const h=window.__megulitChinese?.translationReserveFor?.([...(tr.parentElement?.querySelectorAll('.megulit-page-char')||[])].map(c=>c.textContent).join(''),tr);if(h>0)tr.style.minHeight=h+'px';}}
 const pageTr=new Map(),pageKey=t=>(b.studyLine?b.studyLine.languages.join('/')+'|':'')+String(t||'').replace(/\s+/g,'');
 /* the current sentence's translation, once ready, is remembered by its text; an earlier line shows it when it reaches the page */
 /* 2026-11-21 translation guard on the page: an earlier line without its translation is filled by its text (inject.js guard / backfill); the row keeps its reserved room, the Japanese does not move */
 b.pageTranslationFill=(text,tr)=>{const k=pageKey(text),t=String(tr||'').trim();if(!k||!t)return false;let hit=false;for(const n of document.querySelectorAll('.megulit-page-tr'))if(n.__megulitKey===k){hit=true;if(n.textContent!==t)n.textContent=t;}if(hit){pageTr.set(k,t);if(pageTr.size>300)pageTr.delete(pageTr.keys().next().value);}return hit;};
 let trQueued=false;function noteTr(){trQueued=false;const w=document.querySelector('.sentence-window.megulit-hook-reader'),s=w?.querySelector('.sentence-text:not(.megulit-old-line)'),o=w?.querySelector('.megulit-cn-output[data-state=ready]');if(s&&o){const k=pageKey(s.__megulitHookText),t=(o.textContent||'').trim();if(k&&t&&pageTr.get(k)!==t){pageTr.set(k,t);if(pageTr.size>300)pageTr.delete(pageTr.keys().next().value);}}for(const n of document.querySelectorAll('.megulit-page-tr')){const t=pageTr.get(n.__megulitKey)||'';if(n.textContent!==t)n.textContent=t;}}
 new MutationObserver(()=>{if(!trQueued){trQueued=true;requestAnimationFrame(noteTr);}}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-state']});
 {const st=document.createElement('style');st.textContent='.megulit-page-lines .megulit-page-tr{display:block;min-height:calc(var(--megulit-gal-cn-size,20px) * 1.35) /* until inject.js measures it */;font-size:var(--megulit-gal-cn-size,20px);line-height:1.35;white-space:normal;opacity:calc(.85 * var(--mg-translationOpacity,1))}';(document.head||document.documentElement).append(st);}
 /* the line only got longer: what stands there stays as it is, with its readings and on its places. Taken out and put back, the first half
    was gone until its readings and places were worked out again (サクラノ詩: the game adds the second half by itself) */
 function grow(sentence,nodes,from){
  const own=nodes[from-1].closest('.megulit-ruby-base')||nodes[from-1];
  for(const n of [...sentence.children])if(!n.matches('.char-token,.megulit-ruby-base,.megulit-page-lines'))n.remove();
  own.after(...nodes.slice(from));
 }
 function paint(){const native=[...document.querySelectorAll('.sentence-window')].find(n=>!n.classList.contains('megulit-hook-reader'));const use=(active||recovering)&&!!text&&!!native;document.body.classList.toggle('megulit-hook-reader-active',use);if(!use){if(root){window.MeguLitTypewriter?.stop(root.querySelector('.sentence-text'));root.remove();root=null;b.refresh?.();}return;}if(!root){root=document.createElement('div');root.className='sentence-window megulit-hook-reader';root.dataset.hookReader='';const sentence=document.createElement('div');sentence.className='sentence-text';root.append(sentence);native.before(root);}const sentence=root.querySelector('.sentence-text');if(sentence.dataset.sequence===String(sequence)&&sentence.__megulitHookText===text){if(sentence.__megulitColors!==colorSpans&&(colorSpans.length||sentence.__megulitColors?.length)){paintColors(sentence.querySelectorAll('.char-token'));sentence.__megulitColors=colorSpans;}pageLines(sentence);return;}/* 2026-11-19 (1.4.17 candidate, user: the typewriter 「像运行了两遍一样」): the same line again with more text (a part appended) or a corrected form keeps the characters it already showed, on their nodes and places, and types on after them; only a new line types from the start */const same=sentence.dataset.sequence===String(sequence)||continued===sequence,before=same?[...sentence.querySelectorAll('.char-token')]:[],was=[...(sentence.__megulitHookText||'')],now=[...text],typed=window.MeguLitTypewriter?.status(sentence),seen=same?(typed?typed.shown:was.length):0;let common=0;while(common<now.length&&common<was.length&&now[common]===was[common]&&before[common]?.textContent===now[common])common++;sentence.dataset.sequence=String(sequence);sentence.__megulitHookText=text;window.MeguLitTypewriter?.stop(sentence);const nodes=now.map((c,i)=>{if(i<common)return before[i];const span=document.createElement('span');span.className=/^\p{Script=Latin}$/u.test(c)?'char-token megulit-latin':'char-token';span.dataset.index=String(i);span.textContent=c;return span;});if(colorSpans.length||sentence.__megulitColors?.length)paintColors(nodes);sentence.__megulitColors=colorSpans;if(common&&common===before.length)grow(sentence,nodes,common);else sentence.replaceChildren(...nodes);pageLines(sentence);
  const instant=recovering || window.MeguLitProfile?.get?.('page.revealWholeLine',false) === true;
  /* page.rowsAsTyped: the rows on the page show each character as the game types it; a second typewriter would start over */
  const typedByGame=b.textPlaceEngineRowsActive?.()===true&&window.MeguLitProfile?.get?.('page.rowsAsTyped',false)===true&&window.MeguLitProfile.get('page.newestWaits',false)!==true/* there the line comes in with the reader's typewriter */;
  window.MeguLitTypewriter?.reveal(sentence,nodes,{instant,from:typedByGame?nodes.length:Math.max(Math.min(seen,common),b.takeShownAhead?.(text)||0)});
  if(!same)b.refresh?.();b.alignText?.();
  b.textPlaceFirstPaint?.(root,sentence);
 }
 b.hookReaderStatus=()=>b.pageTranslationActive?.()?b.islandPage.status():({active,recovering,sequence,chars:text.length,rendered:!!root?.isConnected,typing:window.MeguLitTypewriter?.status(root?.querySelector('.sentence-text'))||null});
 const style=document.createElement('style');style.textContent='body.megulit-hook-reader-active .sentence-window:not(.megulit-hook-reader){display:none!important}body.megulit-line-over .sentence-window.megulit-hook-reader{opacity:0!important}.megulit-hook-reader .sentence-text{white-space:pre-wrap}body:not(.megulit-inline-off):not(.megulit-readonly-hook) .sentence-window .sentence-text [data-inline-color]{-webkit-text-fill-color:var(--megulit-inline-color)!important;--megulit-gal-gradient:none}body:not(.megulit-inline-off):not(.megulit-readonly-hook) [data-inline-edge]{--megulit-jp-stroke-color:var(--megulit-inline-edge)}.megulit-hook-reader .char-token{position:relative;cursor:pointer;display:inline}.megulit-hook-reader .megulit-page-lines{display:block;text-indent:0}';document.head.append(style);new MutationObserver(()=>{if((active||recovering)&&text&&!root?.isConnected)paint();}).observe(document.documentElement,{childList:true,subtree:true});
})();
