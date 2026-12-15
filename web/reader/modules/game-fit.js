// SPDX-License-Identifier: GPL-3.0-or-later
/* E542 (user, CLANNAD HD prologue, embed mode): a narration page of eight sentences (the game queues them all before one
   click wait, so they arrive as one line) was drawn at the game's own size from the message box down: four lines, the
   last on the window border, and the translation under it on the desktop above the taskbar. Every engine: the dialogue
   that MeguLit draws over a bound game stays inside the game's client area. When it would cross the bottom edge, the
   text (Japanese and translation together, so they keep the game's proportions) is made smaller, down to 60 %; if that
   is not enough the block moves up, never above the client top; what still does not fit is the translation, which then
   scrolls inside the room that is left. A new line starts again at full size, so a page turn clears the shrink with the
   text. Coordinates: layout clientX/Y/Width/Height are physical pixels of the overlay surface (GalWindowBridge). */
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
     apply to a line text-place.js places or anchors (it fits those against the work area itself) */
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
   'html body.megulit-gal-bound.megulit-fit-room'+band+'{max-height:var(--megulit-fit-room)!important;overflow-y:auto!important}'+
   'html body.megulit-gal-bound.megulit-cn-above .sentence-window.megulit-hook-reader .megulit-cn-row{translate:0 var(--megulit-cn-offset)!important}'+
   'html body.megulit-gal-bound'+own+' .megulit-hook-reader:not(.megulit-island-page):not(.megulit-ocr-notice) .megulit-cn-output[data-state=ready]{min-height:0!important}'+
   'html body.megulit-gal-bound.megulit-fit-on'+own+' .sentence-window:not(.megulit-island-page) .megulit-cn-output{font-size:calc(var(--megulit-gal-cn-size,24px) * var(--megulit-fit,1))!important}'+
   'html body.megulit-gal-bound.megulit-fit-up'+own+' .sentence-window:not(.megulit-island-page){top:calc(var(--megulit-reader-y,0px) + var(--megulit-fit-shift,0px))!important}'+
   /* placement.translationAbove false: what the translation gives up, in order, before it runs over the box's lower edge */
   'html body.megulit-gal-bound.megulit-fit-tight'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page) .megulit-cn-row{line-height:1.2!important}'+
   'html body.megulit-gal-bound.megulit-fit-tight'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page) .megulit-cn-output{line-height:1.2!important;padding-block:calc((.45 + var(--megulit-translation-line-offset,0)) * .5em)!important}'+
   'html body.megulit-gal-bound.megulit-fit-wide'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page) .megulit-cn-row{width:var(--megulit-fit-wide-width)!important;max-width:none!important}'+
   'html body.megulit-gal-bound.megulit-fit-room'+own+' .sentence-window:not(.megulit-island-page) .megulit-cn-output{min-height:0!important;max-height:var(--megulit-fit-room,4em)!important;overflow-y:auto!important;overscroll-behavior:contain}'+
   /* 2026-12-06 (QQ, ピオフィオーレの晩鐘 -Ricordo-: 「中文字幕的范围好小，不像日文可以一整行」, 「译文换行宽度」 had no effect): the reader's own box
      took 译文换行宽度 nowhere, so the translation always wrapped at the Japanese box's width (60 % of the client there). A width the user
      set (text-place.js userRowLayout, the default 75 is not set) is the translation's width here too: % of the game client, from the
      Japanese's left edge, inside the client */
   'html body.megulit-gal-bound.megulit-cn-user-width'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page) .megulit-cn-row{width:var(--megulit-cn-user-width)!important;max-width:none!important}'+
   /* 中文紧随日文 with the Japanese on one line: the translation fills the rows after the Japanese's, so the paragraph's right edge is the
      translation's width (the one-line Japanese is not wrapped by it and is fitted to the box, gal.js japaneseOneLineFit) */
   'html body.megulit-gal-bound.megulit-cn-user-width.megulit-inline-translation.megulit-jp-one-line'+own+' .sentence-window.megulit-hook-reader:not(.megulit-island-page){padding-right:calc(var(--megulit-gal-pad-x,20px) + var(--megulit-cn-inline-cut,0px))!important}'+
   'html body.megulit-gal-bound'+own+' .sentence-window.megulit-ocr-notice{translate:0 var(--notice-shift,0px)!important;box-sizing:border-box!important;max-height:var(--notice-height)!important;overflow-y:auto!important;overscroll-behavior:contain}';
  /* 2026-12-06 (owner: 译文放不下时在日文下方滚动; 「用边缘渐隐 … 不要滚动条 太出戏」): a translation that scrolls has no scroll bar;
     its top edge fades while there is more above and its bottom edge while there is more below (the 对话记录 list fades the same
     way, backlog.js), and the whole box takes the wheel (gaps between characters included; interaction.js keeps it from the game).
     Every reader path: this box and text-place.js rows */
  const fade='linear-gradient(to bottom,var(--megulit-fade-top,#000),#000 .9em,#000 calc(100% - .9em),var(--megulit-fade-bottom,#000))';
  css.textContent+='html body.megulit-gal-bound :is(.megulit-cn-output,.megulit-cn-row){scrollbar-width:none}'+
   'html body.megulit-gal-bound :is(.megulit-cn-output,.megulit-cn-row)::-webkit-scrollbar{display:none}'+
   'html body.megulit-gal-bound :is(.megulit-cn-output,.megulit-cn-row)[data-scroll]{pointer-events:auto;-webkit-mask-image:'+fade+';mask-image:'+fade+'}'+
   'html body.megulit-gal-bound :is(.megulit-cn-output,.megulit-cn-row)[data-fade-top]{--megulit-fade-top:transparent}'+
   'html body.megulit-gal-bound :is(.megulit-cn-output,.megulit-cn-row)[data-more]{--megulit-fade-bottom:transparent}';
  (d.head||d.documentElement).append(css);
  const flag=(n,k,on)=>{if(on!==n.hasAttribute(k))n.toggleAttribute(k,on);};
  const more=n=>{if(!n?.matches?.('.megulit-cn-output,.megulit-cn-row'))return;const s=w.getComputedStyle(n),scroll=(s.overflowY==='auto'||s.overflowY==='scroll')&&n.scrollHeight>n.clientHeight+1;
   flag(n,'data-scroll',scroll);flag(n,'data-fade-top',scroll&&n.scrollTop>1);flag(n,'data-more',scroll&&n.scrollHeight-n.clientHeight-n.scrollTop>2);};
  d.addEventListener?.('scroll',e=>more(e.target),true);
  /* a translation that changes starts at its top (a reused box keeps the old one's scroll position otherwise) */
  const moreAll=()=>{for(const n of d.querySelectorAll('.sentence-window .megulit-cn-output,.sentence-window .megulit-cn-row')){const text=n.textContent;if(n.__megulitScrollText!==text){n.__megulitScrollText=text;if(n.scrollTop)n.scrollTop=0;}more(n);}};
  let fit=1,shift=0,room=0,cnOffset=0,line='',frame=0,clientGeometry='',tight=false,wide=false;
  let notice=false,noticeWindow=null,noticeShift=0,blockRow=null;
  const main=()=>{
   const windows=[...d.querySelectorAll('.sentence-window:not(.megulit-island-page):not([hidden])')];
   return windows.find(n=>n.classList.contains('megulit-hook-reader'))||windows[0];
  };
  function set(){const r=d.documentElement.style,c=d.body.classList;
   r.setProperty('--megulit-fit',String(fit));r.setProperty('--megulit-fit-shift',shift+'px');r.setProperty('--megulit-fit-room',Math.max(0,room)+'px');
   r.setProperty('--megulit-cn-offset',cnOffset+'px');c.toggle('megulit-cn-above',cnOffset<0);
   c.toggle('megulit-fit-on',fit<1);c.toggle('megulit-fit-up',shift<0);c.toggle('megulit-fit-room',room>0);w.__megulitHitRegionsRefresh?.();}
  function clearNotice(){
   if(!noticeWindow)return;
   noticeWindow.classList.remove('megulit-ocr-notice');
   noticeWindow.style.removeProperty('--notice-height');noticeWindow.style.removeProperty('--notice-shift');
   noticeWindow.scrollTop=0;noticeWindow=null;noticeShift=0;
   w.__megulitHitRegionsRefresh?.();
  }
  function clearBlock(){if(blockRow){blockRow.classList.remove('megulit-fit-block');blockRow=null;}}
  function reset(){clearNotice();clearBlock();relax(false,false);if(fit===1&&shift===0&&room===0&&cnOffset===0)return;fit=1;shift=0;room=0;cnOffset=0;set();}
  function relax(t,wd){tight=t;wide=wd;d.body.classList.toggle('megulit-fit-tight',t);d.body.classList.toggle('megulit-fit-wide',wd);}
  // OCR joins the paragraphs of an opening notice into one screen. Place the whole clickable block inside the client.
  function fitNotice(win,client){
   if(noticeWindow!==win){clearNotice();noticeWindow=win;}
   win.classList.add('megulit-ocr-notice');
   const box=win.getBoundingClientRect(),naturalTop=box.top-noticeShift;
   const source=win.querySelector('.sentence-text');
   const jpHeight=source.getBoundingClientRect().bottom-box.top+win.scrollTop+
     (parseFloat(w.getComputedStyle(win).paddingBottom)||0);
   const top=Math.max(client.top+MARGIN,Math.min(naturalTop,client.bottom-MARGIN-jpHeight));
   win.style.setProperty('--notice-height',Math.max(1,client.bottom-MARGIN-top)+'px');
   if(Math.abs(top-box.top)>.1){
    noticeShift=top-naturalTop;win.style.setProperty('--notice-shift',noticeShift+'px');w.__megulitHitRegionsRefresh?.();
   }
  }
  function measure(win){let top=Infinity,bottom=-Infinity;
   for(const n of [win,...win.querySelectorAll('.sentence-text,.megulit-cn-output')]){if(n.hidden)continue;const r=n.getBoundingClientRect();if(!(r.height>0))continue;top=Math.min(top,r.top);bottom=Math.max(bottom,r.bottom);}
   let jt=Infinity,jb=-Infinity;for(const n of win.querySelectorAll('.sentence-text')){if(n.hidden)continue;const r=n.getBoundingClientRect();if(!(r.height>0))continue;jt=Math.min(jt,r.top);jb=Math.max(jb,r.bottom);}
   return Number.isFinite(top)?{top,bottom,jp:Number.isFinite(jt)?{top:jt,bottom:jb}:null}:null;}
  // The pending translation reserves space using earlier lines. It is not the height of this translation.
  // Measure the actual output at its live width, with the Japanese already pinned in normal flow.
  function fitTranslation(cn,limit,win,client,engineBox){
   let next=1,cap=0,offset=0,lift=0;
   const cnRow=cn?.closest('.megulit-cn-row');
   clearBlock();relax(false,false);
   if(cn?.dataset.state==='ready'&&!cn.hidden&&cn.textContent.trim()&&cn.getClientRects().length){
    if(fit===1&&cnOffset===0&&shift===0&&room===0&&cn.getBoundingClientRect().bottom<=limit)return;
    const base=parseFloat(w.getComputedStyle(cn).getPropertyValue('--megulit-gal-cn-size'));
    if(!(base>0))return;
    const inline=cn.style;
    const saved=['font-size','--megulit-fit','min-height','max-height'].map(k=>[k,inline.getPropertyValue(k),inline.getPropertyPriority(k)]);
    /* measuring lifts the height cap, which would put a scrolled translation back at its top on every frame */
    const scrolledTo=cn.scrollTop;
    try{
     inline.setProperty('min-height','0','important');inline.setProperty('max-height','none','important');
     const measureAt=scale=>{
      inline.setProperty('--megulit-fit',String(scale));
      inline.setProperty('font-size',base*scale+'px','important');
      return cn.getBoundingClientRect();
     };
     const prefs=b.galPreferences?.()||{};
     let min=prefs.translationAutoShrink===false?1:MIN;
     // A non-replaced inline cannot be translated or scrolled. Keep inline wrapping
     // while it fits, then measure only the overflowing translation as its own block.
     const inlineFlow=cnRow&&w.getComputedStyle(cn).display==='inline';
     if(inlineFlow&&measureAt(min).bottom>limit){blockRow=cnRow;blockRow.classList.add('megulit-fit-block');}
     // A previously translated block still has the old offset (a lifted box its lift) while it is measured.
     const at=limit+(inlineFlow&&!blockRow?0:cnOffset)+shift;
     /* 2026-12-15 (owner, WHITE ALBUM2（白色相簿2）: 「又到上面去了」, then 「我不是都说了嘛 而且现在也可以啊 就是过长了可以只展示一行或者两行
        下半渐隐提示用滚轮上下看的啊」, 「全部游戏都应该这样啊」): a translation that does not fit stays right under its Japanese, every
        game, and shows the rows the room there holds; the rest is read with the wheel (the fade above; interaction.js keeps the wheel
        from the game). Where not even one row fits under the Japanese inside the client (three rows of large Japanese at the box's
        bottom), the reader's own box moves up by what is missing, never past the client top, so one whole row is inside the game. A box
        on the game's own dialogue area (anchored) does not move: one row shows under it on the free monitor space below the window, as
        text-place.js does. Only where the screen has no row under it either does it still go above (the rule below) */
     const movable=!d.body.classList.contains('megulit-anchored')&&!d.body.classList.contains('megulit-placed');
     const under=rect=>{
      const below=Math.max(0,Math.floor(at-rect.top)),row=parseFloat(w.getComputedStyle(cn).lineHeight)||base*next;
      if(below>=row){cap=below;return true;}
      if(movable){
       const jpTop=win.querySelector('.sentence-text').getBoundingClientRect().top-shift;
       lift=Math.max(0,Math.min(Math.ceil(row-below),Math.floor(jpTop-client.top-MARGIN)));
       cap=Math.max(1,below+lift);return true;
      }
      if(Math.floor(w.innerHeight-MARGIN-(rect.top-cnOffset))>=row){cap=Math.ceil(row);return true;}
      return false;
     };
     const full=measureAt(1);
     if(full.bottom>at){
      let smallest=measureAt(min);
      // In the game's own dialogue box, prefer a complete translation below the original
      // when a size supported by the reader can fit it. Otherwise keep the usual scrolling size.
      if(engineBox&&min===MIN&&smallest.bottom>at){
       const floor=12/prefs.translationSize;
       if(floor<min){
        const compact=measureAt(floor);
        if(compact.bottom<=at){min=floor;smallest=compact;}
        else measureAt(min);
       }
      }
      if(smallest.bottom>at){
       next=min;
       if(!under(smallest)){
        const below=Math.max(0,Math.floor(at-smallest.top));
        const edge=Math.min(limit,win.querySelector('.sentence-text').getBoundingClientRect().top-MARGIN);
        const upperEdge=b.translationUpperEdge?.(edge,full,MARGIN)??edge;
        const above=Math.max(0,Math.floor(upperEdge-Math.max(0,client.top)-MARGIN));
        if(above>below){
         // At the top there can be room for the user's full font size.
         const rect=full.height<=above?full:smallest;
         if(rect===full)next=1;
         cap=rect.height>above?above:0;
         offset=Math.floor(upperEdge-(rect.top-cnOffset)-Math.min(above,rect.height));
        }else cap=below;
       }
      }else{
       // Line breaks are discrete. A ratio of box heights can skip a larger size that still fits.
       let low=min*1000,high=1000;
       while(high-low>1){
        const mid=Math.floor((low+high)/2);
        if(measureAt(mid/1000).bottom<=at)low=mid;else high=mid;
       }
       next=low/1000;
      }
     }
     /* 2026-12-06 (owner, ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）: 「译文怎么飞上面去了」; 「这都是开启自适应才会这样的」): with
        placement.translationAbove false the translation never goes above its Japanese. When the rule above would move it there (or,
        with 译文超出窗口边缘自动缩小 on, make it smaller than 55 % of the Japanese size), it stays under it: with that switch on it is
        made smaller down to that floor, then its rows closer, then its rows as wide as the client allows; what is still left runs over
        the box's lower edge. With it off it keeps the user's size, spacing and width */
     if(w.MeguLitProfile?.get?.('placement.translationAbove',true)===false){
      const jp=parseFloat(w.getComputedStyle(win.querySelector('.sentence-text')).fontSize)||base;
      const floor=Math.min(1,Math.max(.05,.55*jp/base));
      if(offset!==0||prefs.translationAutoShrink!==false&&next<floor-.001){
       offset=0;cap=0;next=1;lift=0;
       if(prefs.translationAutoShrink!==false){
        const largest=(floor)=>{if(measureAt(1).bottom<=at)return 1;if(measureAt(floor).bottom>at)return 0;
         let low=Math.round(floor*1000),high=1000;while(high-low>1){const mid=Math.floor((low+high)/2);if(measureAt(mid/1000).bottom<=at)low=mid;else high=mid;}return low/1000;};
        const left=(cnRow||cn).getBoundingClientRect().left;
        d.documentElement.style.setProperty('--megulit-fit-wide-width',Math.max(80,Math.floor(client.right-left-MARGIN*2))+'px');
        let found=0;
        for(const [t,wd] of [[false,false],[true,false],[true,true]]){relax(t,wd);found=largest(floor);if(found)break;}
        /* the floor itself runs out of the game picture: what is still left scrolls under the Japanese at that floor (2026-12-15: it
           was made 12 px and ran out of the window) */
        if(found)next=found;else{next=floor;under(measureAt(floor));}
       }
      }
     }
    }finally{for(const [k,v,p] of saved){if(v)inline.setProperty(k,v,p);else inline.removeProperty(k);}if(scrolledTo&&cn.scrollTop!==scrolledTo)cn.scrollTop=scrolledTo;}
   }
   const nextShift=lift?-lift:0;
   if(next!==fit||shift!==nextShift||cap!==room||offset!==cnOffset){fit=next;shift=nextShift;room=cap;cnOffset=offset;set();}
  }
  let dialogueMetrics=null;
  // Apply the engine's em only to ordinary dialogue in the reader box. Real glyph placement owns its own metrics.
  function applyDialogueMetrics(win,info,dpr) {
   const prefs=b.galPreferences?.()||{}, m=dialogueMetrics;
   const follow=m && prefs.sizeSource!=='user' && prefs.autoGameStyle!==false;
   win.classList.toggle('megulit-engine-font',!!follow);
   win.classList.toggle('megulit-engine-pitch',!!follow && prefs.lineHeight==null);
   if(!follow)return;
   const size=m.size*(prefs.autoScale===false?1280:info.clientWidth/dpr)/m.width;
   win.style.setProperty('--megulit-engine-font-size',size+'px');
   win.style.setProperty('--megulit-engine-row-height',String(m.step/m.size));
  }
  let userWidth=0,inlineCut=0;
  /* 2026-12-06 (QQ, 1.4.35, たいせつなきみのために、ぼくにできるいちばんのこと（为了重要的你，我能做到的最好的事）, fixed box, no engine positions: the
     translation ran past the box onto the game's Skip/Auto/Q-Save menu, 「文字换行」「调不了了」): the user width (% of the game client) was
     cut at the client's right edge only, so a box narrowed to the game's frame (文字换行宽度) did not hold the translation. The box the
     user sets is where the text lives: the translation wraps at the user width, never past the box's right edge (nor the client's); a
     game whose measured box is narrower than its own text rows declares placement.translationPastBox (the client's edge only, #1888). */
  function wrapWidth(win,info,dpr){
   const share=b.textPlaceUserRowLayout?.(b.galPreferences?.()||{})?.width||0;let next=0,cut=0;
   if(share>0&&win?.querySelector('.megulit-cn-row')&&info?.clientWidth>0){const width=info.clientWidth/dpr,box=win.getBoundingClientRect(),pad=parseFloat(w.getComputedStyle(win).paddingLeft)||0;
    const x=box.left+pad,pastBox=w.MeguLitProfile?.get?.('placement.translationPastBox',false)===true;
    const right=Math.min((info.clientX||0)/dpr+width-8,pastBox?Infinity:box.right-pad);
    next=Math.round(Math.max(80,Math.min(right-x,width*share/100)));cut=Math.max(0,Math.floor(right-x-next));}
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
   if(placed||(anchored&&!win?.classList.contains('megulit-dialogue-band'))){reset();return;}/* 2026-11-20 (user, CHAOS;CHILD: 「译文为啥都这么小」): a line anchored on the game's own place is fitted by text-place.js against the monitor's work area (translation at most 15 % smaller); fitting it again to the game client shrank two-row sentences' translation to 60 % */
   const info=b.galLayoutInfo?.();if(!win||!info||!(info.clientHeight>0))return;
   const dpr=Math.max(.5,Number(w.devicePixelRatio)||1),client={top:info.clientY/dpr,bottom:(info.clientY+info.clientHeight)/dpr,left:info.clientX/dpr,right:(info.clientX+info.clientWidth)/dpr};
   const geometry=[info.clientX,info.clientY,info.clientWidth,info.clientHeight,dpr].join(':');
   if(geometry!==clientGeometry){clientGeometry=geometry;reset();}
   if(win.classList.contains('megulit-hook-reader'))applyDialogueMetrics(win,info,dpr);
   if(notice){fitNotice(win,client);return;}
   if(win.classList.contains('megulit-hook-reader')&&win.querySelector('.sentence-text')){
    wrapWidth(win,info,dpr);
    const engineBox=win.matches(measured);
    const inset=engineBox?Math.max(MARGIN,parseFloat(w.getComputedStyle(win).paddingInlineStart)||0):MARGIN;
    const limit=Math.min(Math.min(client.bottom,w.innerHeight)-inset,b.textPlaceDialogueBottom?.(win)??Infinity);
    fitTranslation(win.querySelector('.megulit-cn-output'),limit,win,client,engineBox);return;
   }
   /* measured with the current shift taken out, so moving up is decided again from the real place */
   const m=measure(win);if(!m)return;const box={top:m.top-shift,bottom:m.bottom-shift};
   const roomNow=room;if(roomNow>0){/* the translation was cut to roomNow: its full height decides */const cn=win.querySelector('.megulit-cn-output');if(cn&&cn.scrollHeight>cn.clientHeight)box.bottom+=cn.scrollHeight-cn.clientHeight;}
   const p=plan(box,client,fit,m.jp?{top:m.jp.top-shift,bottom:m.jp.bottom-shift}:null);
   let nextRoom=0;if(p.room>0){const cn=win.querySelector('.megulit-cn-output');if(cn){const full=cn.scrollHeight||cn.getBoundingClientRect().height;nextRoom=Math.max(0,Math.floor(full-p.room));/* less than one row of the translation left: cutting it shows a strip nobody can read, and left whole it runs out of the game window;
     the block moves up by what is missing (never past the client top) and one whole row is shown, the rest scrolls (2026-12-15, every game) */const cnStyle=w.getComputedStyle(cn),rowH=parseFloat(cnStyle.lineHeight)||parseFloat(cnStyle.fontSize)*1.4||0;
    if(nextRoom<rowH){const lift=Math.min(Math.ceil(rowH-nextRoom),Math.max(0,Math.floor(box.top-client.top-MARGIN)));if(lift>0)p.shift=Math.min(p.shift,-lift);nextRoom=nextRoom+lift>=full?0:Math.max(1,nextRoom+lift);}}}
   /* within one sentence the result only tightens (a translation arriving in parts, a resize pass): it never flips back and forth */
   /* Alt+T 「译文放不下时自动缩小」 off: the block is moved and cut, never scaled */
   if(b.galPreferences?.()?.translationAutoShrink===false)p.fit=1;
   const nf=Math.min(fit,p.fit),ns=Math.min(shift,p.shift),nr=Math.max(room,nextRoom);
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
   if(m.type==='gameClosed'||m.hookSource===null){notice=false;line='';reset();}
   /* a new line starts its translation at the top */
   if(typeof m.hookSource==='string'&&m.hookSource!==line){line=m.hookSource;reset();notice=false;for(const n of d.querySelectorAll('.sentence-window .megulit-cn-output,.sentence-window .megulit-cn-row'))if(n.scrollTop)n.scrollTop=0;}
   if(typeof m.hookSource==='string'&&typeof m.hookSourceOrigin==='string'){
    const next=m.hookSourceOrigin==='ocr'&&line.includes('\n');
    if(next!==notice){notice=next;reset();}
   }
   watch();schedule();};
  const layoutBefore=b.galLayout;
  if(typeof layoutBefore==='function')b.galLayout=layout=>{const r=layoutBefore(layout);watch();schedule();return r;};
  w.addEventListener('resize',schedule);
  if(w.MutationObserver)new w.MutationObserver(()=>{watch();schedule();}).observe(d.body||d.documentElement,{childList:true});
  b.gameFit={check,schedule,state:()=>({fit,shift,room})};
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={plan,MIN,MARGIN,install};
 if(root&&root.document)install(root);
})(typeof window!=='undefined'?window:null);
