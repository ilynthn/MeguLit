// SPDX-License-Identifier: GPL-3.0-or-later
/* Fit the translation inside the game client, above the game's own buttons.
   Text-place owns positioned rows. This module measures the reader box, handles
   multi-paragraph OCR notices and provides the common scroll and fade indicators.
   Client coordinates arrive in physical pixels of the overlay surface. */
(function(root){
 'use strict';
 const MIN=.6,MARGIN=4;
 /* win: {top,bottom} of the drawn block (CSS px); client: {top,bottom}; fit: current scale.
    Returns {fit, shift, room}: the next scale, how far to move the block up (<= 0) and, when the block still does not
    fit at the smallest scale and moved up to the client top, the height left for the translation (else 0). */
 /* 2026-11-19 (千恋＊万花, box at y 82 %: two- and three-row sentences moved their first row up 45-65 px and short ones dropped
    back, user: 「位置不要到处跑」「只有在显示不下中文的时候才小」). jp: {top,bottom} of the Japanese alone. The Japanese stands in for
    the game's own rows: its size and first row never change, long sentences wrap downwards. Only the translation gives way:
    when this sentence's translation does not fit above the client bottom it is made smaller once (down to 60 %, sized from
    the translation's own height); if it still does not fit, only the translation scrolls where at least one row fits. Both are
    for this sentence only. Without jp (older callers) the block is scaled and moved as before. */
 function plan(win,client,fit,jp){
  const limit=client.bottom-MARGIN,over=win.bottom-limit;
  if(!(over>0))return {fit,shift:0,room:0};
  if(jp&&Number.isFinite(jp.bottom)){const cn=Math.max(0,win.bottom-Math.max(win.top,jp.bottom));
   if(fit>MIN+.005&&cn>0){const next=Math.max(MIN,Math.floor(fit*Math.max(0,cn-over)/cn*100)/100);if(next<fit-.005)return {fit:next,shift:0,room:0};}
   return {fit,shift:0,room:over};}
  const height=win.bottom-win.top,avail=limit-win.top;
  if(fit>MIN+.005&&height>0&&avail>0){const next=Math.max(MIN,Math.floor(fit*avail/height*100)/100);if(next<fit-.005)return {fit:next,shift:0,room:0};}
  const up=Math.min(over,Math.max(0,win.top-(client.top+MARGIN)));
  return {fit,shift:-up,room:over>up?over-up:0};
 }
 function install(w){
  const d=w.document,b=w.__megulitChinese;
  if(!b){d.addEventListener('DOMContentLoaded',()=>install(w),{once:true});return;}
  if(b.gameFit)return;
  const css=d.createElement('style');css.id='megulit-game-fit-style';
  /* 2026-11-16 (user: 不要自动调日文字体大小): the Japanese keeps its size; only the translation is made smaller */
  /* 2026-11-21 (owner's recording 08:28, 千恋＊万花 incr11: 「ずっと座っていたせいか…」 had its translation cut to a 3 px strip for the whole line, and
     one line's translation was 25 px while its neighbours were 22 px): a fit decided in the gap between two lines, while text-place.js had
     released the anchor and the reader stood on its own place, stayed on the next lines, which text-place.js places itself. The rules never
     apply to a line text-place.js places or anchors (text-place.js uses the same client and button limits) */
  const own=':not(.megulit-anchored):not(.megulit-placed)';
  const measured='html body.megulit-gal-bound'+own+' .sentence-window.megulit-hook-reader.megulit-engine-font:not(.megulit-ocr-notice):not(.megulit-dialogue-band):not(.megulit-island-page)';
  const band=' .sentence-window.megulit-hook-reader.megulit-dialogue-band .megulit-cn-output[data-state=ready]';
  css.textContent=
   // The measured pitch already includes the game's leading. The reader otherwise adds half its default leading as margins.
   measured+'{--megulit-gal-jp-size:var(--megulit-engine-font-size)}'+
   measured+'.megulit-engine-pitch .sentence-text{line-height:var(--megulit-engine-row-height)!important;margin-block:0!important}'+
   // Ruby layout measures its minimum pitch before it paints the readings on these bases.
   measured+'.megulit-engine-pitch .sentence-text.megulit-furigana:has(.megulit-ruby-base){line-height:max(calc(var(--megulit-engine-row-height) * 1em),var(--megulit-ruby-floor,0px))!important}'+
   'html body.megulit-gal-bound'+band+',html body.megulit-gal-bound'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page):not(.megulit-ocr-notice) .megulit-cn-output[data-state=ready]{'+
    '-webkit-text-stroke-width:calc(var(--megulit-gal-cn-stroke,var(--megulit-cn-stroke,0px)) * var(--megulit-fit,1))!important;'+
    'letter-spacing:calc(var(--megulit-gal-cn-spacing,0px) * var(--megulit-fit,1))!important}'+
   'html body.megulit-gal-bound'+band+'{min-height:0!important;font-size:calc(var(--megulit-gal-cn-size,24px) * var(--megulit-fit,1))!important}'+
   'html body.megulit-gal-bound .sentence-window .megulit-cn-output{cursor:default}'+ // a click on it is the game's (interaction.js)
   'html body.megulit-gal-bound.megulit-fit-room'+band+'{max-height:var(--megulit-fit-room)!important;overflow-y:auto!important}'+
   'html body.megulit-gal-bound .megulit-cn-row.megulit-fit-block .megulit-cn-output:not([hidden]){display:block!important}'+
   // A late glyph map can take over before check() resets the previous reader offset.
   // Only the reader box and the measured dialogue band use that offset.
   'html body.megulit-gal-bound.megulit-cn-above'+own+' .sentence-window:not(.megulit-island-page) .megulit-cn-row,'+
   'html body.megulit-gal-bound.megulit-cn-above .sentence-window.megulit-dialogue-band .megulit-cn-row{translate:0 var(--megulit-cn-offset)!important}'+
   'html body.megulit-gal-bound'+own+' .sentence-window:not(.megulit-island-page) .megulit-cn-output[data-state=ready]{min-height:0!important}'+
   'html body.megulit-gal-bound.megulit-fit-on'+own+' .sentence-window:not(.megulit-island-page) .megulit-cn-output{font-size:calc(var(--megulit-gal-cn-size,24px) * var(--megulit-fit,1))!important}'+
   'html body.megulit-gal-bound.megulit-fit-up'+own+' .sentence-window:not(.megulit-island-page){top:calc(var(--megulit-reader-y,0px) + var(--megulit-fit-shift,0px))!important}'+
   /* Artemis can try a tighter pitch and wider rows before scrolling. */
   'html body.megulit-gal-bound.megulit-fit-tight'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page) .megulit-cn-row{line-height:1.2!important}'+
   'html body.megulit-gal-bound.megulit-fit-tight'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page) .megulit-cn-output{line-height:1.2!important;padding-block:calc((.45 + var(--megulit-translation-line-offset,0)) * .5em)!important}'+
   'html body.megulit-gal-bound.megulit-fit-wide'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page) .megulit-cn-row{width:var(--megulit-fit-wide-width)!important;max-width:none!important}'+
   'html body.megulit-gal-bound.megulit-fit-beside .sentence-window.megulit-hook-reader:not(.megulit-island-page) .megulit-cn-output{max-width:var(--megulit-fit-beside)!important}'+
   'html body.megulit-gal-bound.megulit-fit-room'+own+' .sentence-window:not(.megulit-island-page) .megulit-cn-output{min-height:0!important;max-height:var(--megulit-fit-room,4em)!important;overflow-y:auto!important;overscroll-behavior:contain}'+
   /* 2026-12-06 (QQ, ピオフィオーレの晩鐘 -Ricordo-: 「中文字幕的范围好小，不像日文可以一整行」, 「译文换行宽度」 had no effect): the reader's own box
      took 译文换行宽度 nowhere, so the translation always wrapped at the Japanese box's width (60 % of the client there). A width the user
      set (text-place.js userRowLayout, the default 75 is not set) is the translation's width here too: % of the game client, from the
      Japanese's left edge, inside the client */
   'html body.megulit-gal-bound.megulit-cn-user-width'+own+' .sentence-window:not(.megulit-island-page):not(.megulit-ocr-notice) .megulit-cn-row{width:var(--megulit-cn-user-width)!important;max-width:none!important;translate:var(--megulit-cn-dx,0px) var(--megulit-cn-offset,0px)!important}'+
   /* 中文紧随日文 with the Japanese on one line: the translation fills the rows after the Japanese's, so the paragraph's right edge is the
      translation's width (the one-line Japanese is not wrapped by it and is fitted to the box, gal.js japaneseOneLineFit) */
   'html body.megulit-gal-bound.megulit-cn-user-width.megulit-inline-translation.megulit-jp-one-line'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page){padding-right:calc(var(--megulit-gal-pad-x,20px) + var(--megulit-cn-inline-cut,0px))!important}'+
   'html body.megulit-gal-bound'+own+' .sentence-window.megulit-ocr-notice{translate:var(--notice-x,0px) var(--notice-shift,0px)!important;max-width:var(--notice-width)!important;box-sizing:border-box!important;max-height:var(--notice-height)!important;overflow-y:auto!important;overscroll-behavior:contain}';
  // Reserve a clear column for the CSS chevron. The second mask keeps that column
  // opaque even at the bottom edge of a one-line view.
  // Keep the body of the last line legible, even when only one line fits.
  // A tall scrolling surface should fade only the edge of its last line, too.
  /* 2026-12-27 (maintainer): the lower quarter of the last visible row darkens away like a vignette and breathes with the arrow. Eight steps
     each way: the box is painted ten times a second at most, not at every frame */
  const fade='linear-gradient(to bottom,var(--megulit-fade-top,#000),#000 min(20%,.2lh),#000 calc(100% - max(0px,(1lh - 1em)/2) - var(--megulit-fade-deep,.25em)),var(--megulit-fade-bottom,#000) calc(100% - max(0px,(1lh - 1em)/2)))';
  const scroller='html body.megulit-gal-bound :is(.megulit-art-cn,.megulit-cn-output,.megulit-cn-row,.sentence-window.megulit-ocr-notice)';
  css.textContent+='@property --megulit-fade-deep{syntax:"<length>";inherits:false;initial-value:0px}'+scroller+'{scrollbar-width:none}'+scroller+'::-webkit-scrollbar{display:none}'+
   scroller+'[data-scroll]{pointer-events:auto;box-sizing:border-box!important;overscroll-behavior:contain;'+
    'padding-right:1.1em!important;mask-image:'+fade+',linear-gradient(#000,#000);'+
    'mask-size:100% 100%,1.1em 100%;mask-position:0 0,100% 0;mask-repeat:no-repeat}'+
   scroller+'[data-fade-top]{--megulit-fade-top:transparent}'+
   scroller+'[data-more]{--megulit-fade-bottom:transparent;--megulit-fade-deep:.25em}'+
   scroller+'[data-scroll][data-more]{animation:megulit-more-fade 1.6s steps(8) infinite}'+
   scroller+'[data-scroll][data-more]::after{content:"";display:block;position:sticky;bottom:.36em;width:.28em;height:.28em;flex:none;margin:-.64em -.68em .36em auto;box-sizing:border-box;'+
    'border:solid currentColor;border-width:0 .09em .09em 0;pointer-events:none;filter:drop-shadow(0 0 .06em rgba(0,0,0,.75));'+
    'transform:rotate(45deg);animation:megulit-more-hint 1.6s ease-in-out infinite}'+
   /* a translation set in columns (.megulit-vertical-row, island-page.js and text-place.js) goes on to the left: the same fade and hint, turned */
   scroller+'[data-vscroll]{pointer-events:auto;box-sizing:border-box!important;overscroll-behavior:contain;'+
    'padding-bottom:1.1em!important;mask-image:'+fade.replace('to bottom','to left')+',linear-gradient(#000,#000);'+
    'mask-size:100% 100%,100% 1.1em;mask-position:0 0,0 100%;mask-repeat:no-repeat}'+
   scroller+'[data-vscroll][data-more]::after{content:"";display:block;position:sticky;left:.3em;width:.42em;height:.42em;margin:auto -.78em -.78em .36em;box-sizing:border-box;'+
    'border:solid currentColor;border-width:0 0 .09em .09em;pointer-events:none;filter:drop-shadow(0 0 .06em rgba(0,0,0,.75));transform:rotate(45deg);opacity:.85}'+
   '@keyframes megulit-more-fade{0%,100%{--megulit-fade-deep:.14em}50%{--megulit-fade-deep:.32em}}'+
   '@keyframes megulit-more-hint{0%,100%{transform:translateY(-.06em) rotate(45deg);opacity:.55}50%{transform:translateY(.12em) rotate(45deg);opacity:1}}'+
   '@media (prefers-reduced-motion:reduce){'+scroller+'[data-scroll][data-more]::after{animation:none;opacity:.85}'+scroller+'[data-scroll][data-more]{animation:none}}';
  (d.head||d.documentElement).append(css);
  const flag=(n,k,on)=>{if(on!==n.hasAttribute(k))n.toggleAttribute(k,on);};
  const more=n=>{if(!n?.matches?.('.megulit-art-cn,.megulit-cn-output,.megulit-cn-row,.sentence-window.megulit-ocr-notice'))return;const s=w.getComputedStyle(n),scroll=(s.overflowY==='auto'||s.overflowY==='scroll')&&n.scrollHeight>n.clientHeight+1;
   const across=n.hasAttribute('data-vscroll'),at=across?-n.scrollLeft:n.scrollTop,rest=across?n.scrollWidth-n.clientWidth-at:n.scrollHeight-n.clientHeight-at;
   flag(n,'data-scroll',scroll);flag(n,'data-fade-top',(scroll||across)&&at>1);flag(n,'data-more',(scroll||across)&&rest>(across?parseFloat(s.lineHeight)/2||2:2));};
  d.addEventListener?.('scroll',e=>more(e.target),true);
  /* a translation that changes starts at its top (a reused box keeps the old one's scroll position otherwise) */
  function refreshScroll(n){
   if(n.__megulitScrollText!==n.textContent){n.__megulitScrollText=n.textContent;if(n.scrollTop)n.scrollTop=0;if(n.scrollLeft)n.scrollLeft=0;}
   more(n);
  }
  const moreAll=()=>{for(const n of d.querySelectorAll('.sentence-window .megulit-cn-output,.sentence-window .megulit-cn-row,.sentence-window.megulit-ocr-notice'))refreshScroll(n);};
  let fit=1,shift=0,room=0,cnOffset=0,line='',frame=0,clientGeometry='',tight=false,wide=false;
  let notice=false,noticeWindow=null,noticeShift=0,blockRow=null,tall=false;
  const main=()=>{
   const windows=[...d.querySelectorAll('.sentence-window:not(.megulit-island-page):not([hidden])')];
   return windows.find(n=>n.classList.contains('megulit-hook-reader'))||windows[0];
  };
  function set(){const r=d.documentElement.style,c=d.body.classList;
   r.setProperty('--megulit-fit',String(fit));r.setProperty('--megulit-fit-shift',shift+'px');r.setProperty('--megulit-fit-room',Math.max(0,room)+'px');
   r.setProperty('--megulit-cn-offset',cnOffset+'px');c.toggle('megulit-cn-above',cnOffset!==0);
   c.toggle('megulit-fit-on',fit<1);c.toggle('megulit-fit-up',shift<0);c.toggle('megulit-fit-room',room>0);w.__megulitHitRegionsRefresh?.();}
  function clearNotice(){
   if(!noticeWindow)return;
   noticeWindow.classList.remove('megulit-ocr-notice');
   for(const key of ['data-scroll','data-more','data-fade-top'])noticeWindow.removeAttribute(key);
   for(const key of ['--notice-height','--notice-shift','--notice-width','--notice-x'])noticeWindow.style.removeProperty(key);
   noticeWindow.scrollTop=0;noticeWindow=null;noticeShift=0;
   w.__megulitHitRegionsRefresh?.();
  }
  function clearBlock(){if(blockRow){blockRow.classList.remove('megulit-fit-block');blockRow=null;}}
  function reset(){clearNotice();clearBlock();relax(false,false);if(fit===1&&shift===0&&room===0&&cnOffset===0)return;fit=1;shift=0;room=0;cnOffset=0;set();}
  function relax(t,wd){tight=t;wide=wd;d.body.classList.toggle('megulit-fit-tight',t);d.body.classList.toggle('megulit-fit-wide',wd);}
  // OCR joins the paragraphs of an opening notice into one screen. Place the whole clickable block inside the client.
  /* stay (placement.insideClient: a line whose Japanese alone runs past the client): the block keeps its place and shows the rows that
     fit under it, the rest on the wheel; it moves up only as far as two rows of the Japanese need. */
  function fitNotice(win,client,stay=false){
   if(noticeWindow!==win){clearNotice();noticeWindow=win;}
   win.classList.add('megulit-ocr-notice');
   const left=Math.max(0,client.left),right=Math.min(w.innerWidth,client.right);
   win.style.setProperty('--notice-width',Math.max(1,right-left)+'px');
   const box=win.getBoundingClientRect(),naturalTop=box.top-noticeShift;
   const x=box.left-(parseFloat(win.style.getPropertyValue('--notice-x'))||0);
   win.style.setProperty('--notice-x',Math.min(right-box.width-x,Math.max(0,left-x))+'px');
   const source=win.querySelector('.sentence-text');
   const padding=parseFloat(w.getComputedStyle(win).paddingBottom)||0;
   const jpHeight=source.getBoundingClientRect().bottom-box.top+win.scrollTop+padding;
   const cn=win.querySelector('.megulit-cn-output[data-state=ready]:not([hidden])');
   const content=cn?Math.max(jpHeight,cn.getBoundingClientRect().bottom-box.top+win.scrollTop+padding):jpHeight;
   const rowHeight=parseFloat(w.getComputedStyle(source).lineHeight)||(parseFloat(w.getComputedStyle(source).fontSize)||16)*1.5;
   const need=stay?Math.min(content,source.getBoundingClientRect().top-box.top+win.scrollTop+2*rowHeight):content;
   const top=Math.max(client.top+MARGIN,Math.min(naturalTop,client.bottom-MARGIN-need));
   const room=Math.max(1,client.bottom-MARGIN-top);
   // Tall notices have one scroll surface for the Japanese and the translation.
   // End its first view at a whole line of whichever paragraph reaches the edge.
   const last=jpHeight<=room&&cn?cn:source;
   const start=last.getBoundingClientRect().top-box.top+win.scrollTop;
   const rows=b.translationRows(last,room-start);
   win.style.setProperty('--notice-height',(rows?start+rows:Math.min(room,start>0?start:room))+'px');
   if(Math.abs(top-box.top)>.1){
    noticeShift=top-naturalTop;win.style.setProperty('--notice-shift',noticeShift+'px');w.__megulitHitRegionsRefresh?.();
   }
  }
  function measure(win){let top=Infinity,bottom=-Infinity;
   for(const n of [win,...win.querySelectorAll('.sentence-text,.megulit-cn-output')]){if(n.hidden)continue;const r=n.getBoundingClientRect();if(!(r.height>0))continue;top=Math.min(top,r.top);bottom=Math.max(bottom,r.bottom);}
   return Number.isFinite(top)?{top,bottom}:null;
  }
  // The pending translation reserves space using earlier lines. It is not the height of this translation.
  // Measure the actual output at its live width, with the Japanese already pinned in normal flow.
  /* one row of the translation at its present size, with its padding (b.translationRows gives it back as one row) */
  const oneRow=cn=>{const cs=w.getComputedStyle(cn);return (parseFloat(cs.lineHeight)||(parseFloat(cs.fontSize)||16)*1.4)+(parseFloat(cs.paddingTop)||0)+(parseFloat(cs.paddingBottom)||0)+.5;};
  /* stay: the translation keeps its place under the line (cover mode in place, cover-frame.js): never moved above it. The same for every
     game unless 「译文放不下时自动挪开」 is on; one that does not fit then shows one row, the wheel brings the rest (2026-12-27, maintainer) */
  function fitTranslation(cn,limit,win,client,engineBox,stay=false,icons=null){
   let next=1,cap=0,offset=0;const above=b.translationAbove?.()===true;
   const cnRow=cn?.closest('.megulit-cn-row');
   const scrolledTo=cn?.scrollTop||0;
   clearBlock();relax(false,false);d.body.classList.remove('megulit-fit-beside');
   if(cn?.dataset.state==='ready'&&!cn.hidden&&cn.textContent.trim()&&cn.getClientRects().length){
    const current=cn.getBoundingClientRect();
    const left=Math.max(0,client.left),right=Math.min(w.innerWidth,client.right),top=Math.max(0,client.top);
    if(!above&&fit===1&&cnOffset===0&&shift===0&&room===0&&current.bottom<=limit&&current.top>=top&&current.left>=left&&current.right<=right)return;
    const base=parseFloat(w.getComputedStyle(cn).getPropertyValue('--megulit-gal-cn-size'));
    if(!(base>0))return;
    const inline=cn.style;
    const saved=['font-size','--megulit-fit','min-height','max-height'].map(k=>[k,inline.getPropertyValue(k),inline.getPropertyPriority(k)]);
    /* measuring lifts the height cap, which would put a scrolled translation back at its top on every frame */
    cn.removeAttribute('data-scroll');
    try{
     inline.setProperty('min-height','0','important');inline.setProperty('max-height','none','important');
     const measureAt=scale=>{
      inline.setProperty('--megulit-fit',String(scale));
      inline.setProperty('font-size',base*scale+'px','important');
      return cn.getBoundingClientRect();
     };
     const prefs=b.galPreferences?.()||{};
     const adaptive=prefs.translationAutoShrink!==false,moves=prefs.translationAutoPlace===true;
     const jp=win.querySelector('.sentence-text');
     const compact=adaptive&&w.MeguLitProfile?.get?.('placement.translationAbove',true)===false;
     const jpSize=parseFloat(w.getComputedStyle(jp).fontSize)||base;
     const min=!adaptive?1:compact?Math.min(1,.55*jpSize/base):MIN;
     // A non-replaced inline cannot be translated or scrolled. Keep inline wrapping
     // while it fits, then measure only the overflowing translation as its own block.
     const inlineFlow=cnRow&&w.getComputedStyle(cn).display==='inline';
     // A span in a block row (TMP) moves with the row even before it becomes
     // scrollable. A genuinely inline row ignores translate until it is a block.
     const rowOffset=()=>cnRow&&w.getComputedStyle(cnRow).display!=='inline'?cnOffset:0;
     /* 「译文位置」 on 日文上面: right over the first row, at the user's size; what does not fit there shows one row (自动挪开 on: the rows that
        fit), the wheel brings the rest. Without room for a row it goes under the line as ever */
     const overLine=()=>{
      const chars=[...jp.querySelectorAll('.char-token')].map(n=>n.getBoundingClientRect()).filter(q=>q.height&&q.width);
      if(!chars.length)return false;
      if(inlineFlow&&!blockRow){blockRow=cnRow;blockRow.classList.add('megulit-fit-block');}
      const head=Math.min(...chars.map(q=>q.top)),foot=Math.max(...chars.map(q=>q.bottom)),row=oneRow(cn),lead=Math.max(0,(row-base)/2);
      let rect=measureAt(1);const previous=rowOffset();
      const edge=b.translationEdgeOver(head,b.readingTop(jp,head),rect.top-previous-foot,jpSize*.2,lead);
      const found=b.roomOver(rect,top,head,edge,row-lead,jpSize);if(!found)return false;
      const space=found.to-found.from+lead;next=1;
      if(rect.height>space&&adaptive){let low=min*1000,high=1000;next=min;
       if(measureAt(min).height<=space)while(high-low>1){const mid=Math.floor((low+high)/2);if(measureAt(mid/1000).height<=space)low=mid;else high=mid;next=low/1000;}
       rect=measureAt(next);}
      if(rect.height>space){cap=b.translationRows(cn,space);if(!moves)cap=Math.min(cap,b.translationRows(cn,oneRow(cn)));if(!cap)return false;}
      offset=found.to-(cap||rect.height)-(rect.top-previous);return true;
     };
     if(!above||!overLine()){
     if(inlineFlow){
      const r=measureAt(min);
      if(r.bottom>limit+rowOffset()||r.top<top+rowOffset()||r.left<left||r.right>right){
       blockRow=cnRow;blockRow.classList.add('megulit-fit-block');
      }
     }
     const previous=rowOffset();
     offset=Math.max(0,top+previous-cn.getBoundingClientRect().top);
     if(icons&&!offset){
      /* the blank over and under its characters is no room lost: a row that would reach the icons moves up under the line */
      const one=measureAt(min),row=oneRow(cn),lead=Math.max(0,(row-base*min)/2);
      limit=Math.min(icons.limit,icons.y+lead);
      offset=-Math.max(0,Math.min(one.top-previous+lead-icons.foot-2,one.top-previous+row-limit+4/* and not touching them, where the line leaves room */));
     }
     const at=limit+previous-offset;
     /* the blank under the characters of the last row is no room it needs: a second row two pixels short was not shown at all */
     const blank=scale=>Math.max(0,(oneRow(cn)-base*scale)/2),foot=scale=>measureAt(scale).bottom-blank(scale);
     // Breaks are discrete. Find the largest fitting size rather than scaling by height.
     function largest(floor){
      if(foot(1)<=at)return 1;
      if(floor>=1||foot(floor)>at)return 0;
      let low=floor*1000,high=1000;
      while(high-low>1){
       const mid=Math.floor((low+high)/2);
       if(foot(mid/1000)<=at)low=mid;else high=mid;
      }
      return low/1000;
     }
     next=largest(min);
     // A measured dialogue box may fit the entire translation at a supported smaller size.
     if(!next&&engineBox&&adaptive&&!compact&&12/prefs.translationSize<min)next=largest(12/prefs.translationSize);
     if(!next&&compact){
      // Artemis can try tighter and then wider rows, still respecting its 55 % floor.
      const left=(cnRow||cn).getBoundingClientRect().left;
      d.documentElement.style.setProperty('--megulit-fit-wide-width',Math.max(1,Math.floor(client.right-left-MARGIN*2))+'px');
      relax(true,false);next=largest(min);
      if(!next){relax(true,true);next=largest(min);}
     }
     if(!next){
      next=min;
      const smallest=measureAt(min);
      cap=b.translationRows(cn,at-smallest.top);
      if(!moves)cap=Math.min(cap,b.translationRows(cn,oneRow(cn)));
      /* 2026-12-18 live test (WHITE ALBUM2, cover mode in place, a line of three rows): with no room for a row under the line the
         translation went above it, onto the scene with nothing under it. In place it stays in the box under the line: a row of it at
         least, the rest scrolled with the wheel (the owner: 放不下就原位露一两行，下沿渐隐，可以滚轮看，不搬到上方，不挪到框外) */
      /* 2026-12-26 (WHITE ALBUM2 without text recognition, a line of three rows): that row ran out of the window, over its buttons */
      /* what must lie inside the window is its characters: the blank over them may reach up to the Japanese, the blank under them past the edge */
      let room=stay||!moves;
      if(!cap&&room){
       const row=oneRow(cn),lead=moves?0:Math.max(0,(row-base*min)/2),start=smallest.top-previous+offset,past=start+row-lead-Math.min(client.bottom,w.innerHeight);
       const foot=Math.max(...[...jp.querySelectorAll('.char-token')].map(n=>n.getBoundingClientRect()).filter(q=>q.height).map(q=>(q.top+q.bottom+jpSize)/2));
       /* 2027-01-01 (サクラノ詩（樱之诗）, three rows down to the edge of the window: the translation went above the box, over the name): with
          the switch off it stays under the line. Where not even the characters of one row fit there, they end at the window's edge. Only a
          line that leaves less than half a character under it (it ends on that edge itself) has no under: the row would lie on the Japanese */
       room=past<=1||!moves&&past<=start+lead-foot+base*.5;
       /* and off the game's own buttons (told, or the strip kept for them), as far as the line leaves room */
       const keys=moves?[]:(b.gameButtonBoxes?.()||[]).filter(k=>k[0]<smallest.right&&k[0]+k[2]>smallest.left&&k[1]>foot).map(k=>k[1]);
       if(room)offset-=Math.max(past>1?past:0,0,Math.min(start+row-lead-Math.min(...keys,moves?Infinity:limit),start+lead-foot-2));
      }
      if(!cap&&room){
       cap=b.translationRows(cn,oneRow(cn));
       /* beside the game's own buttons, not over them */
       const buttons=b.textPlaceButtonArea?.({left:client.left,top:client.top,width:client.right-client.left,height:client.bottom-client.top}),start=smallest.left;
       if(buttons&&start<buttons.left&&smallest.right>buttons.left-MARGIN){
        d.documentElement.style.setProperty('--megulit-fit-beside',Math.max(1,Math.floor(buttons.left-start-MARGIN))+'px');
        d.body.classList.add('megulit-fit-beside');
       }
      }
      if(!cap){
       // Restore the user width, pitch and size when moving above. A compact trial
       // must not widen the next line or change the position of the Japanese.
       relax(false,false);
       next=1;
       let rect=measureAt(1);
       const edge=Math.min(limit,jp.getBoundingClientRect().top-MARGIN);
       const upper=b.translationUpperEdge?.(edge,rect,MARGIN)??edge;
       const first=Math.max(0,client.top)+MARGIN;
       const above=upper-first;
       if(rect.height>above&&adaptive){next=min;rect=measureAt(min);}
       if(rect.height>above)cap=b.translationRows(cn,above);
       if(!cap&&rect.height>above){
        // A page filling the client can leave neither a line below nor one above.
        const h=limit-first;
        cap=rect.height>h?b.translationRows(cn,h)||Math.max(1,h):0;
        offset=first-(rect.top-previous);
       }else offset=upper-(rect.top-previous)-(cap||rect.height);
      }
     }
     }
    }finally{for(const [k,v,p] of saved){if(v)inline.setProperty(k,v,p);else inline.removeProperty(k);}}
   }
   if(next!==fit||shift!==0||cap!==room||offset!==cnOffset){fit=next;shift=0;room=cap;cnOffset=offset;set();}
   // The gutter can cause one more wrap. Restore scroll only after it is present.
   if(cap)cn.setAttribute('data-scroll','');
   if(scrolledTo&&cn.scrollTop!==scrolledTo)cn.scrollTop=scrolledTo;
  }
  let dialogueMetrics=null;
  // Apply the engine's em only to ordinary dialogue in the reader box. Real glyph placement owns its own metrics.
  function applyDialogueMetrics(win,info,dpr) {
   const prefs=b.galPreferences?.()||{}, m=dialogueMetrics;
   const follow=m && prefs.sizeSource!=='user' && prefs.autoGameStyle!==false;
   win.classList.toggle('megulit-engine-font',!!follow);
   win.classList.toggle('megulit-engine-pitch',!!follow && m.step>0 && prefs.lineHeight==null);
   if(!follow)return;
   const size=m.size*(prefs.autoScale===false?1280:info.clientWidth/dpr)/m.width;
   win.style.setProperty('--megulit-engine-font-size',size+'px');
   if(m.step>0)win.style.setProperty('--megulit-engine-row-height',String(m.step/m.size));/* the hook knows the size of a layer's text, not its line step */
  }
  let userWidth=0,inlineCut=0,clientShift=0;
  /* 2026-12-06 (QQ, 1.4.35, たいせつなきみのために、ぼくにできるいちばんのこと（为了重要的你，我能做到的最好的事）, fixed box, no engine positions: the
     translation ran past the box onto the game's Skip/Auto/Q-Save menu, 「文字换行」「调不了了」): the user width (% of the game client) was
     cut at the client's right edge only, so a box narrowed to the game's frame (文字换行宽度) did not hold the translation. The box the
     user sets is where the text lives: the translation wraps at the user width, never past the box's right edge (nor the client's); a
     game whose measured box is narrower than its own text rows declares placement.translationPastBox (the client's edge only, #1888). */
  function wrapWidth(win,info,dpr){
   const share=b.textPlaceUserRowLayout?.(b.galPreferences?.()||{})?.width||0;
   let next=0,cut=0,dx=0;
   if(win.querySelector('.megulit-cn-row')&&info.clientWidth>0){
    const width=info.clientWidth/dpr,box=win.getBoundingClientRect(),pad=parseFloat(w.getComputedStyle(win).paddingLeft)||0;
    const origin=(info.clientX||0)/dpr,left=Math.max(0,origin),right=Math.min(w.innerWidth,origin+width);
    // Even a default-width box can extend past the client after moving the reader.
    // Leave the Japanese where it is and wrap only the translation.
    const x=Math.max(left,Math.min(box.left+pad,right-80));
    dx=x-box.left-pad;
    const pastBox=w.MeguLitProfile?.get?.('placement.translationPastBox',false)===true;
    const room=Math.max(1,right-x);
    const inner=Math.max(1,box.width-pad*2);
    if(share>0){
     const available=Math.min(room-8,pastBox?Infinity:inner);
     next=Math.min(room,Math.round(Math.max(80,Math.min(available,width*share/100))));
     cut=Math.max(0,Math.floor(available-next));
    }else if(dx||inner>room)next=Math.min(inner,room);
   }
   if(dx!==clientShift){clientShift=dx;d.documentElement.style.setProperty('--megulit-cn-dx',dx+'px');}
   if(cut!==inlineCut){inlineCut=cut;d.documentElement.style.setProperty('--megulit-cn-inline-cut',cut+'px');}
   if(next===userWidth)return;userWidth=next;
   if(next>0)d.documentElement.style.setProperty('--megulit-cn-user-width',next+'px');else d.documentElement.style.removeProperty('--megulit-cn-user-width');
   d.body.classList.toggle('megulit-cn-user-width',next>0);
  }
  function check(){frame=0;
   if(!d.body?.classList.contains('megulit-gal-bound')){reset();return;}
   if(d.body.classList.contains('megulit-surface-pending'))return;
   /* 2026-11-15 in-place drawing (text-place.js): every character sits on the game's own place and the window fills the client, so there is nothing to fit; measuring it shrank the text and switched the translation's height limit on and off every frame (the translation's second line flashed) */
   const win=main();
   const placed=d.body.classList.contains('megulit-placed'), anchored=d.body.classList.contains('megulit-anchored')||b.textPlaceOwns?.()===true;
   if(placed||(anchored&&!win?.classList.contains('megulit-dialogue-band'))){reset();return;}
   const info=b.galLayoutInfo?.();if(!win||!info||!(info.clientHeight>0))return;
   const dpr=Math.max(.5,Number(w.devicePixelRatio)||1),client={top:info.clientY/dpr,bottom:(info.clientY+info.clientHeight)/dpr,left:info.clientX/dpr,right:(info.clientX+info.clientWidth)/dpr};
   const geometry=[info.clientX,info.clientY,info.clientWidth,info.clientHeight,dpr].join(':');
   if(geometry!==clientGeometry){clientGeometry=geometry;reset();}
   if(win.classList.contains('megulit-hook-reader'))applyDialogueMetrics(win,info,dpr);
   const jp=win.querySelectorAll('.sentence-text')[0];
   if(jp){
    const cn=win.querySelector('.megulit-cn-output');
    if(!notice&&!cn){reset();return;}
    const glyph=parseFloat(w.getComputedStyle(jp).fontSize)||0;
    const edge=b.translationLimit(client.bottom,glyph);
    if(notice){fitNotice(win,{...client,bottom:edge});return;}
    /* 2026-12-23 (モノクローム・エンパイア: a text of fourteen rows ran from the reader's box down over the desktop and the taskbar): the
       Japanese alone does not end inside the game client, so the whole block becomes one scroll surface inside it, where it stands */
    if(w.MeguLitProfile?.get?.('placement.insideClient',false)===true){
     const r=jp.getBoundingClientRect();
     if(!tall&&r.height>0&&r.bottom>Math.min(client.bottom,w.innerHeight)+.5){tall=true;reset();}
     if(tall){fitNotice(win,{...client,bottom:edge},true);return;}
    }
    wrapWidth(win,info,dpr);
    const engineBox=win.matches(measured);
    // translationLimit already clips to the client, viewport and button strip. Only a
    // measured box has its own padding. A decorative margin must not cost a full row.
    const inset=engineBox?parseFloat(w.getComputedStyle(win).paddingInlineStart)||0:0;
    /* cover mode in place (cover-frame.js): the translation lies in the game's dialogue box, under the line drawn on its rows */
    const inPlace=b.coverFrameInPlace?.()||null;
    /* a window whose own data says where its text ends has no button of its own above that, and keeps the translation under the line */
    const own=b.textPlaceOwnBottom?.(win)??null;
    let limit=Math.min(Math.max(own??edge,edge),client.bottom-inset,w.innerHeight-inset,b.textPlaceDialogueBottom?.(win)??Infinity,inPlace?.bottom??Infinity);
    /* ... but its data does not say where the menu's icons are (2026-12-25, a CatSystem2 game: they lie inside the text's own end) */
    let icons=null;
    if(own!=null&&cn&&b.drawnUnder){const c=cn.getBoundingClientRect(),foot=Math.max(...[...jp.querySelectorAll('.char-token')].map(n=>n.getBoundingClientRect()).filter(q=>q.height).map(q=>(q.top+q.bottom+glyph)/2)),y=b.drawnUnder(foot,c.left,c.right);
     if(y-4<limit){icons={foot,y:y-4,limit};limit=y-4;}
     /* an area measured on the game's window ends where its buttons begin: they count like the icons seen on a picture */
     else if(b.textPlaceMeasuredArea?.())icons={foot,y:limit,limit:Infinity};}
    fitTranslation(cn,limit,win,client,engineBox,!!inPlace||own!=null,icons);return;
   }
   /* measured with the current shift taken out, so moving up is decided again from the real place */
   const m=measure(win);if(!m)return;const box={top:m.top-shift,bottom:m.bottom-shift};
   const roomNow=room;if(roomNow>0){/* the translation was cut to roomNow: its full height decides */const cn=win.querySelector('.megulit-cn-output');if(cn&&cn.scrollHeight>cn.clientHeight)box.bottom+=cn.scrollHeight-cn.clientHeight;}
   // Legacy, unanchored block without a separate Japanese node.
   const keep=b.galPreferences?.()?.translationAutoShrink===false;
   const p=plan(box,client,keep?MIN:fit);
   const cn=win.querySelector('.megulit-cn-output');
   const left=cn&&p.room>0?(cn.scrollHeight||cn.getBoundingClientRect().height)-p.room:0;
   const nf=keep?1:Math.min(fit,p.fit),ns=Math.min(shift,p.shift);
   const nr=left>0?b.translationRows(cn,left):0;
   if(nf!==fit||ns!==shift||nr!==room){fit=nf;shift=ns;room=nr;set();schedule();}
  }
  function schedule(){if(!frame)frame=(w.requestAnimationFrame||(f=>setTimeout(f,16)))(()=>{check();moreAll();});}
  const ro=w.ResizeObserver?new w.ResizeObserver(schedule):null;let watched=null;
  const content=w.MutationObserver?new w.MutationObserver(schedule):null;
  const watch=()=>{const win=main();if(win!==watched){
   ro?.disconnect();content?.disconnect();watched=win;
   if(win){ro?.observe(win);for(const n of win.querySelectorAll('.sentence-text,.megulit-cn-output'))ro?.observe(n);
    content?.observe(win,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-state']});}
  }};
  const before=b.galStatus;
  b.galStatus=m=>{before?.(m);if(!m||typeof m!=='object')return;
   if(m.type==='gameClosed'||m.bound===false)dialogueMetrics=null;
   else if(Object.hasOwn(m,'hookDialogueMetrics'))dialogueMetrics=m.hookDialogueMetrics;
   if(m.type==='gameClosed'||m.hookSource===null){notice=false;tall=false;line='';reset();}
   /* a new line starts its translation at the top */
   if(typeof m.hookSource==='string'&&m.hookSource!==line){line=m.hookSource;reset();notice=false;tall=false;for(const n of d.querySelectorAll('.sentence-window .megulit-cn-output,.sentence-window .megulit-cn-row'))if(n.scrollTop)n.scrollTop=0;}
   if(typeof m.hookSource==='string'&&typeof m.hookSourceOrigin==='string'){
    const next=m.hookSourceOrigin==='ocr'&&line.includes('\n');
    if(next!==notice){notice=next;reset();}
   }
   watch();schedule();};
  const layoutBefore=b.galLayout;
  if(typeof layoutBefore==='function')b.galLayout=layout=>{const r=layoutBefore(layout);watch();schedule();return r;};
  w.addEventListener('resize',schedule);
  if(w.MutationObserver)new w.MutationObserver(()=>{watch();schedule();}).observe(d.body||d.documentElement,{childList:true});
  b.gameFit={check,schedule,refreshScroll,state:()=>({fit,shift,room})};
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={plan,MIN,MARGIN,install};
 if(root&&root.document)install(root);
})(typeof window!=='undefined'?window:null);
