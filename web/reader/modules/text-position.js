// SPDX-License-Identifier: GPL-3.0-or-later
// Live tracking of where the game draws its dialogue. Engine draw hooks report each line's extent in the engine's own
// units (hookTextPos, see ToMeTextPos.h). A position sync pairs those units with where the original text was measured
// on screen, once per game, which gives a scale and an offset (saved per game executable). With "follow original text
// coordinates" on, every new line then moves the text box to the mapped place; moves are previews, not saved settings.
(function install(){
 'use strict';const b=window.__megulitChinese;if(!b){document.addEventListener('DOMContentLoaded',install,{once:true});return;}if(b.textPosition)return;
 const send=m=>{try{window.__megulitTranslateRequest(JSON.stringify(m));}catch{}};
 const repaint=()=>window.__megulitStyleSyncPaint?.();
 let measuredBox=null, scriptBox=null, scriptText="";
 let identity='',map=null,last=null,lastAt=0,cal=null,following=false,applied='',baseWidth=null,setWidth=null,dropped=null;
 // Engine units are pixels of the game's own canvas: a value far outside any canvas means the hook read something that
 // is not a coordinate (an early ISLAND build reported a pointer), and must never move the text box.
 const unit=v=>Number.isFinite(v)&&Math.abs(v)<=20000;
 const plausibleMap=v=>!!v&&[v.s,v.bx,v.by,v.dx,v.dy].every(Number.isFinite)&&v.s>.1&&v.s<10&&Math.abs(v.bx)<=20000&&Math.abs(v.by)<=20000&&Math.abs(v.dx)<=20000&&Math.abs(v.dy)<=20000&&v.cw>0&&v.ch>0;
 const api={
  resetSession(nextIdentity){stateStyle.clear();ownStyle=drawnInk=null;readState='';endAlpha=1;scriptBox=measuredBox=map=last=cal=null;lastAt=0;following=false;applied='';baseWidth=setWidth=dropped=null;if(nextIdentity!==undefined)identity=String(nextIdentity);b.lineColorReset?.();repaint();},
  dialogueArea(text){return scriptBox && (text===undefined || text===scriptText) ? scriptBox : measuredBox;},
  refresh(){if(last)b.textPosition(last,true);},
  mapExtent(m){if(!plausibleMap(map)||map.engine!==m.engine)return null;const l=b.galLayoutInfo?.(),kx=(l?.clientWidth||map.cw)/map.cw,ky=(l?.clientHeight||map.ch)/map.ch;return {x:(map.s*m.x0+map.bx)*kx,y:(map.s*m.y0+map.by)*ky,width:map.s*(m.x1-m.x0+m.size)*kx,size:map.s*m.size*ky};},
  getMap:()=>map?{...map}:null,
  followState:()=>({baseWidth,setWidth,dropped:dropped?{...dropped}:null}),
  state:()=>({source:!!last&&Date.now()-lastAt<15*60*1000,calibrated:!!map&&(!last||map.engine===last.engine)||/_adv_v1$|^cs2_screen_v3$/.test(String(last?.engine||''))&&last.sw>0&&last.sh>0,following:following&&!cal}),
  setMap(value){map=plausibleMap(value)?value:null;repaint();},
  startCalibration(){cal={x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity,size:0,engine:'',lines:new Map()};},
  cancelCalibration(){cal=null;},
  // target: where the original's first glyph ink was measured (client px) and the measured text width; prefs: the
  // corrected box. Scale = measured width / reported width; offsets make the reported top-left land on the ink.
  finishCalibration(target,prefs,options={}){let c=cal;cal=null;
   if(c&&Number.isFinite(prefs.width)){baseWidth=prefs.width;setWidth=null;}
   // A measured sample is paired with that exact sentence's final extent. Do not calibrate using the union of
   // unrelated pages/positions, or one late event will distort every later coordinate.
   if(c?.lines&&Array.isArray(target.samples)){const pairs=target.samples.map(s=>({sample:s,line:c.lines.get(s.token)})).filter(p=>p.line&&p.sample.textWidth>0);if(!pairs.length)return;
    pairs.sort((a,b)=>a.line.y0-b.line.y0||a.line.x0-b.line.x0);const pair=pairs[0];c=pair.line;target={...target,...pair.sample};}
   if(!c||!Number.isFinite(c.x0)||!(target.width>0)||!(target.height>0))return;
   const reported=c.x1-c.x0+c.size,measured=Number(target.textWidth)||0;let s=reported>0&&measured>0?measured/reported:target.width/1280;s=Math.max(.1,Math.min(10,s));
   const next={px:Number(prefs.x),py:Number(prefs.y),pw:Number(prefs.width),engine:c.engine,s,bx:target.inkLeft-s*c.x0,by:target.inkTop-s*c.y0,dx:target.inkLeft-prefs.x*target.width/100,dy:target.inkTop-prefs.y*target.height/100,cw:target.width,ch:target.height};
   if(!plausibleMap(next))return;map=next;if(options.persist!==false)send({type:'textPosMapSave',map:next,key:b.gameProfileKey?.()});repaint();return next;}
 };
 window.__megulitTextPosition=api;
 /* Only the source knows whether it hid a name together with its line or the user requested replacement.
    On hookSpeakerPlate the reader shows the speaker just above the line, in the line's colour (the speaker's colour from 分角色 or the game). Placed on its own (fixed): the
    line's size and place never move for it; read mode, a hidden reader line, a line without a speaker and a closed game remove it. */
 let plateOn=false,plateTries=0,plateTimer=0;
 /* fixed to the screen at the first row of the line on screen (the hook reader window is a full-screen frame in the placed and page
    modes, and clips in the dialogue band): just above that row and its furigana, flush with its first character; measured again
    while it is shown, so it follows the line when the text box moves. Nothing of the line's own layout changes for it. */
 const shown=n=>!!n&&(typeof n.checkVisibility!=='function'||n.checkVisibility({visibilityProperty:true,opacityProperty:true}));
 const plateAt=el=>{const host=document.querySelector('.sentence-window.megulit-hook-reader');if(!shown(host)){el.style.visibility='hidden';return;}
  /* the line on screen: its first character (the live line of a page), else the translation when only Chinese is shown */
  const s=host.querySelector('.sentence-text:not(.megulit-old-line)'),tok=shown(s)?s.querySelector('.char-token:not([data-megulit-leading-space])')||s:null,cn=host.querySelector('.megulit-cn-output');
  const first=tok&&shown(tok)?tok:shown(cn)?cn:null,r=first?.getBoundingClientRect();if(!r||(!r.width&&!r.height)){el.style.visibility='hidden';return;}
  // Utage paints the speaker's RGB on the dialogue glyphs after applying contrast and user settings.
  const speakerInk=useSpeakerColors&&first===tok&&tok.hasAttribute('data-inline-color')&&
   !document.body.matches('.megulit-inline-off,.megulit-readonly-hook')?getComputedStyle(tok).webkitTextFillColor:'';
  el.style.setProperty('--megulit-gal-line-color',speakerInk);
  let top=r.top;if(first===tok)for(const n of s.querySelectorAll('rt,.char-token')){const q=n.getBoundingClientRect();if(q.height&&q.bottom<=r.bottom+1&&q.top<top&&q.top>=r.top-r.height*1.2)top=q.top;}
  const h=el.offsetHeight||0,y=Math.max(2,top-h-6),x=Math.max(2,r.left);el.style.left=Math.round(x)+'px';el.style.top=Math.round(y)+'px';el.style.visibility='';};
 const frame=f=>typeof requestAnimationFrame==='function'?requestAnimationFrame(f):setTimeout(f,16);
 const plate=()=>{const name=plateOn?String(lineSpeaker||'').replace(/[\s　]+/g,' ').trim().slice(0,24):'';
  /* nothing to show: nothing to touch (no plate was ever made in most sessions) */
  if(!name){if(plateTimer){clearInterval(plateTimer);plateTimer=0;}document.querySelector?.('.mg-speaker-plate')?.remove();return;}
  let el=document.querySelector('.mg-speaker-plate');
  if(!document.querySelector('.sentence-window.megulit-hook-reader')){/* the line's window is built when the line is painted: look again for a few frames */if(plateTries++<20)frame(plate);return;}plateTries=0;
  if(!document.getElementById('mg-speaker-plate-style')){const st=document.createElement('style');st.id='mg-speaker-plate-style';
   st.textContent='.mg-speaker-plate{position:fixed;z-index:2147480000;max-width:60vw;padding:1px 12px 2px 10px;border-left:3px solid var(--megulit-gal-line-color,var(--theme-text,#f3f3f5));border-radius:4px 8px 8px 4px;background:rgba(20,22,27,.68);color:var(--megulit-gal-line-color,var(--theme-text,#f3f3f5));font-size:calc(var(--megulit-gal-jp-size,28px) * .62);font-weight:700;line-height:1.5;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;-webkit-text-stroke:0}';
   document.head.append(st);}
  if(!el){el=document.createElement('div');el.className='mg-speaker-plate';el.style.visibility='hidden';document.body.append(el);}if(el.textContent!==name)el.textContent=name;
  plateAt(el);frame(()=>plateAt(el));if(!plateTimer)plateTimer=setInterval(()=>{const x=document.querySelector('.mg-speaker-plate');if(x)plateAt(x);else{clearInterval(plateTimer);plateTimer=0;}},250);};
 api.speakerPlate=()=>document.querySelector('.mg-speaker-plate')?.textContent||'';
 const priorStatus=b.galStatus;b.galStatus=m=>{
  if ('hookSource' in m || m.type==='gameClosed' || m.hookActive===false) {
   const layout=m.hookSourceLayout;
   scriptBox=m.hookSource && m.hookActive!==false && layout && [layout.x,layout.y,layout.w,layout.h,...(Array.isArray(layout.client)?layout.client:[])].every(unit) &&
    layout.w>0 && layout.h>0 && layout.client?.length===2 && layout.client.every(n=>n>0) ? layout : null;
   const body=scriptBox && (b.splitDialogue?.(m.hookSource,m).text ?? m.hookSource);
   scriptText=body ? body.replace(/[\s\u200b\ufeff]/gu,'') : '';
   b.textPlaceLayoutChanged?.();
  }
  if('hookSource' in m)inlineColorSpeaker=m.hookColorSpeaker||'';
  /* the speaker of the line this message brings (or names late): set before the line is painted */if(typeof m.hookSource==='string'){lineSpeaker=typeof m.hookSpeaker==='string'?m.hookSpeaker:'';useSpeakerColors=m.hookUseSpeakerColors===true;lineInk=useSpeakerColors?speakerSpan(m.hookSourceColors,m.hookSource):null;lineScript=typeof m.hookScriptColor==='string'&&/^#[0-9a-f]{6}$/i.test(m.hookScriptColor)?m.hookScriptColor:'';plateOn=m.hookSpeakerPlate===true&&!!m.hookSource.trim();plateTries=0;plate();document.body?.classList.toggle('megulit-line-choice',m.hookLineChoices===true);/* interaction.js: its words are options */}else if(m.hookSpeakerLate&&typeof m.hookSpeaker==='string'&&m.hookSpeaker){lineSpeaker=m.hookSpeaker;plateOn=m.hookSpeakerPlate===true;plateTries=0;plate();if(colorSource)setTimeout(repaintCurrent,0);}else if(useSpeakerColors&&m.hookColorSequence!=null&&m.hookColorSequence===colorSequence&&Array.isArray(m.hookSourceColors)){lineInk=speakerSpan(m.hookSourceColors,colorSource);if(colorSource)setTimeout(repaintCurrent,0);}if(m.type==='gameClosed'||m.hookSource===null){plateOn=false;plate();}else if(typeof m.hookSpeakerPlate==='boolean'&&typeof m.hookSource!=='string'&&!m.hookSpeakerLate){/* the hide switched on or off with the line still up */plateOn=m.hookSpeakerPlate;plateTries=0;plate();}if(typeof m.hookSourceRead==='boolean')readState=m.hookSourceReadOrigin==='engine'?(m.hookSourceRead?'read':'unread'):'';else if(typeof m.hookSource==='string'){readState='';if(m.hookSourceRead===null)document.body.classList.remove('megulit-line-read');}
  /* the engine named the state of the sentence already on screen (no new source with it): paint it again under that state */
  if(typeof m.hookSourceRead==='boolean'&&m.hookSourceReadOrigin==='engine'&&typeof m.hookSource!=='string'&&colorSource)repaintCurrent();if(m.type==='gameClosed'){api.resetSession('');}else if(m.hookSource===null||typeof m.hookSource==='string'&&!m.hookSource.trim())b.lineColorReset?.();else if(typeof m.hookSource==='string')b.lineColorFor?.(m.hookSource,m.hookSequence);else if(m.gameStarted||m.gameProcessId){const old=identity.split('|'),next=String(m.gameProcessId||old[0]||'')+'|'+String(m.gameStarted||old[1]||'');if(identity&&next!==identity)api.resetSession(next);identity=next;}
  // The history marker can arrive after TextRender has identified this exact draw as read.
  if(typeof m.hookSourceRead==='boolean'&&m.hookSourceReadOrigin!=='engine'&&engineRead?.draw&&applyRead()){
   m={...m,hookSourceRead:engineRead.read,hookSourceReadOrigin:'engine'};
  }
  return priorStatus?.(m);};
 // ISLAND (CS2) reports dialogue in its message texture: pages sit in 720-high slots of a tall texture (y 4364-4837
 // seen for one on-screen page), and the message layer is drawn about 63 px right and 8 px down on the 1280x720
 // canvas (measured against the game's own screenshots). Normalized coordinates are reported as cs2_screen_v3, so
 // position maps calibrated on the old raw values are never applied to them.
 const cs2Canvas=m=>{if(m?.engine!=='cs2_screen_v2'||![m.y0,m.y1,m.x0,m.x1].every(Number.isFinite))return m;const slot=Math.floor(m.y0/720)*720;return {...m,engine:'cs2_screen_v3',x0:m.x0+63,x1:m.x1+63,y0:m.y0-slot+8,y1:m.y1-slot+8,sw:1280,sh:720};};
 /* E550 (user, ファタモルガーナの館: calibration failed, the box sat at the default place, every line white). An engine that
    reports its own canvas size with a line (sw/sh, ADV mode: <engine>_adv_v1) needs no calibration: canvas pixels map to the
    client by the uniform scale the engine uses (letterbox centred), and the box is placed so its first glyph lands on the
    line's first glyph. A calibrated map for the same engine still wins. */
 const inkOffset=()=>{const text=document.querySelector('.sentence-text'),tok=text?.querySelector('.char-token:not([data-megulit-leading-space])')||text;if(!tok)return {x:0,y:0};const r=tok.getBoundingClientRect(),
  root=getComputedStyle(document.documentElement),rx=parseFloat(root.getPropertyValue('--megulit-reader-x')),ry=parseFloat(root.getPropertyValue('--megulit-reader-y'));
  if(!r.width||!Number.isFinite(rx)||!Number.isFinite(ry))return {x:0,y:0};const size=parseFloat(getComputedStyle(tok).fontSize)||r.height,dpr=Math.max(.5,Number(window.devicePixelRatio)||1);
  return {x:(r.left-rx)*dpr,y:(r.top+Math.max(0,r.height-size)/2-ry)*dpr};};
 /* 2026-11-19 (ISLAND with its own hook, rig2 live: every line sat at the style box's default place, next to the name plate,
    because no calibration had ever stored a map) the CatSystem2 lines are canvas pixels too (1280x720 after cs2Canvas): they
    map like an ADV canvas until a calibration exists */
 const canvasMap=(m,layout,ink)=>{if(!/_adv_v1$|^cs2_screen_v3$/.test(String(m?.engine||''))||!(m.sw>0&&m.sh>0))return null;const cw=layout?.clientWidth,ch=layout?.clientHeight;if(!(cw>0&&ch>0))return null;
  const s=Math.min(cw/m.sw,ch/m.sh);return {engine:m.engine,s,bx:(cw-s*m.sw)/2,by:(ch-s*m.sh)/2,dx:ink?.x||0,dy:ink?.y||0,cw,ch,implicit:true};};
 api.canvasMap=canvasMap;
 /* E550 per-line colour: the colour the engine drew this line with (KiriKiri chColor: narration grey, speech white), else the
    colour learned for its kind (speech in 「」 or narration) at calibration, else the text colour. */
 /* A colour belongs to a draw transaction, never to a wall-clock cache. Source can arrive on either side of begin. */
 let colorSource='',colorSequence=null,colorDraw=null,latestDraw=null,retiredDraw=null,waitingDraw=false;
 const sourceToken=text=>text?window.MeguLitIslandSource?.token(text)??null:null;
 /* Read styles: every sentence is painted from its own evidence (the engine's draw call, else the game's pixels: fill, opacity,
    outline). A sentence with none takes the last reliable sample of the same engine-reported read state, never the other state's
    and never a guess; with no state or no sample the saved colours apply. Furigana reads the same variables. */
 const stateStyle=new Map();let readState='',pixelPaint=null,endAlpha=1,lineSpeaker='',inlineColorSpeaker='',lineScript='',useSpeakerColors=false,lineInk=null,ownStyle=null,drawnInk=null;
 /* 2026-12-01 制服カノジョ3（制服女友3）: an engine that colours its lines by speaker (hookUseSpeakerColors: Utage's character table) sends
    the speaker's colour as one inline span over the line (the same span hook-reader.js paints on the glyphs, with the outline the
    contrast check gave it); the 70% rule is core game-style-sync observe's for a line's ink */
 const speakerSpan=(spans,text)=>Array.isArray(spans)&&spans.find(s=>s&&/^#[0-9a-f]{6}$/i.test(s.color)&&s.end-s.start>=String(text||'').length*.7)||null;
 /* Colour rule (2026-11-29, 群友 1.4.26: the line went between the user's colour and the game's while one sentence was on screen): a colour
    the user picked (分角色 for that speaker, else colorSource 'user' from Alt+T / Settings) paints every line, whatever the game draws later;
    only without one, and with 同步原文样式 on, a line takes the game's own colour. The game's colour is still read for 分角色 and the read
    states either way, so it never decides what is painted while the user's colour applies. */
 /* The weight whose upright strokes are nearest to the game's (stem: their width in shares of the font size, core/glyph-look.cjs), measured as
    native/GlyphLook.cs does it, on the same characters every time: the weight does not change from sentence to sentence. Light letters come out
    of the browser thicker than dark ones of the same weight (white by a fifth), so they are measured as bright as the line is; canvas letters
    are like the page's own only on a canvas without transparency */
 const STROKES='の一日中見国は本い大し人た東け',strokes=new Map(),WEIGHTS=[400,700,350,450,300,500,550,600,650,800,900],LIGHT=8;
 const lightness=color=>{const c=/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(String(color||''))?.slice(1).map(v=>(parseInt(v,16)/255)**2.2);return c?Math.round((.2126*c[0]+.7152*c[1]+.0722*c[2])**(1/2.2)*(LIGHT-1)):LIGHT-1;};
 function strokeOf(weight,size,family,light,skew){const font=weight+' '+size+'px '+family,key=light+' '+skew+' '+font;if(strokes.has(key))return strokes.get(key);
  const c=document.createElement('canvas'),w=c.width=Math.ceil(size*1.25)*STROKES.length,h=c.height=Math.ceil(size*1.5),x=c.getContext('2d',{alpha:false});if(!x)return 0;
  const ink=Math.round(light*255/(LIGHT-1)),paper=ink<128?255:0;x.fillStyle=`rgb(${paper},${paper},${paper})`;x.fillRect(0,0,w,h);x.fillStyle=`rgb(${ink},${ink},${ink})`;
  if(skew)x.setTransform(1,0,skew,1,0,0);x.font=font;x.textBaseline='middle';[...STROKES].forEach((ch,i)=>x.fillText(ch,Math.ceil(size*1.25)*i,h/2));
  const px=x.getImageData(0,0,w,h).data,runs=[];for(let y=0;y<h;y++){let sum=0,most=0;for(let i=0;i<=w;i++){const v=i<w?(px[(y*w+i)*4+1]-paper)/(ink-paper):0;if(v>.05){sum+=v;most=Math.max(most,v);}else{if(most>=.6&&sum<=size*.3)runs.push(sum);sum=most=0;}}}
  runs.sort((a,z)=>a-z);const at=runs.length<8?0:runs[runs.length>>1]/size;if(strokes.size>256)strokes.clear();strokes.set(key,at);return at;}
 /* The reader's font comes in after the first line may stand: until then the canvas draws another one, whose strokes say nothing about it */
 const waited=new Set();let weighed=null;
 function lettersReady(font){const fonts=document.fonts;if(!fonts?.check||fonts.check(font,STROKES))return true;
  if(!waited.has(font)){waited.add(font);fonts.load(font,STROKES).then(()=>{if(weighed)weigh(...weighed);}).catch(()=>{});return false;}
  return fonts.status!=='loading';}
 /* letters set narrower than their font (text-place.js, the cells' width over the font size): so are their upright strokes */
 let squeezed=1,placed=0,share=1;
 /* and the size they are placed at: the line's own is the reader's setting, and a bold MS Gothic of 26 px was weighed as one of 17 px, where the browser draws
    every weight thicker, and came out plain (2026-12-25, S51 after a load and after a restart) */
 /* cell: how high the game's cells are, which the strokes were measured in shares of; a font set smaller or larger than them to be as high as the
    game's letters needs strokes as thick, not as large a share of its own size */
 b.letterSet=(size,by,cell=size)=>{const wide=by>0&&Math.abs(by-squeezed)>=.04,of=size>0&&cell>0?cell/size:1,tall=size>0&&(Math.round(size)!==placed||Math.abs(of-share)>=.04);if(!wide&&!tall)return;if(wide)squeezed=by;if(tall){placed=Math.round(size);share=of;}if(weighed)weigh(...weighed);};
 /* another font (gal.js): its strokes are others at the same weight */
 b.letterFont=()=>{if(weighed)weigh(...weighed);};
 function weigh(stem,color){weighed=stem>0?[stem,color]:null;const weight=weighed&&(set=>b.lineWeight(set?stem*share:stem,color,set))(document.body.classList.contains('megulit-placed')?placed:0)||0,root=document.documentElement.style;
  document.body.classList.toggle('megulit-line-weight',!!weight);if(weight)root.setProperty('--megulit-gal-line-weight',String(weight));else root.removeProperty('--megulit-gal-line-weight');}
 /* the plain and the bold face first: a font that has no others draws the weights between as one of the two */
 b.lineWeight=(stem,color,set=0)=>{const el=document.querySelector('.sentence-window .sentence-text');if(!el)return 0;const s=getComputedStyle(el),size=set||Math.max(12,Math.round(parseFloat(s.fontSize)||0)),light=lightness(color);
  /* the page draws the outlines of MS Gothic and MS Mincho by a skew one cannot see (gal.js --megulit-gal-jp-outlines); without it the canvas
     takes their bitmaps, one pixel wide at every weight but the bold one (cloud run 2026-12-25: a plain line came out bold) */
  const skew=Number(/^matrix\([^,]+,[^,]+,\s*([^,]+),/.exec(s.transform)?.[1])||0;
  if(!lettersReady(size+'px '+s.fontFamily))return 0;
  let best=0,off=Infinity;for(const weight of WEIGHTS){const at=strokeOf(weight,size,s.fontFamily,light,skew)*squeezed;if(at&&Math.abs(at-stem)<off-.003){best=weight;off=Math.abs(at-stem);}}return best;};
 let painted=null,plainPaint={};
 const plainOutline=()=>{const p=b.galPreferences?.()||{},of=window.MeguLitGameStyle?.plainEdge,base=plainPaint.read&&p.readTextColor||p.textColor,
  edge=plainPaint.color?plainPaint.plain&&of?.(p,plainPaint.color)||'':of?.(p,base)||'',root=document.documentElement.style;
  document.body.classList.toggle('megulit-plain-outline',!!edge);if(edge)root.setProperty('--megulit-plain-edge',edge);else root.removeProperty('--megulit-plain-edge');};
 b.plainOutline=plainOutline; /* the outline settings changed (gal.js) */
 const paintLine=(color,text,style)=>{const gs=window.MeguLitGameStyle,p=b.galPreferences?.()||{},root=document.documentElement.style,mineAll=p.colorSource==='user',game=mineAll?{...p,colorSource:''}:p;
  /* 2026-11-29 a sentence the game neither drew nor showed in pixels takes the colour its script writes it in (KAG [font color], Artemis
     {"font", color}; hookScriptColor), under the same rules as a drawn colour (同步原文样式, the user's colour first); it is that line's own,
     so no read state and no 分角色 colour is learned from it. The engine's read state comes first: a read line keeps the colour sampled
     for that state, or the read colour the user saved (read yellow, never the script's grey) */
  const readFirst=!!readState&&(stateStyle.has(readState)||readState==='read'&&!!p.readTextColor);
  const fromScript=!color&&!style&&!!text&&!!lineScript&&!readFirst;if(fromScript)color=lineScript;
  /* draw.ownFill (2026-12-24, black text on a white box, now and then a sentence in the reader's own white): what the engine's draw call
     said stays until it says something else. A sentence it has not told of yet (its text came first, or it grew on the same page) is
     painted in the colour of the engine's last draw; nothing is learned from it */
  const carried=!color&&!style&&!!text&&ownStyle?.state===readState&&!readFirst;if(carried)style=ownStyle.style;
  /* draw.colorStays: the same for a colour read off the game's letters, which is told some frames after the text. Speaker colours know better */
  const told=!!color&&!!text&&text===colorSource&&!typedInk&&pixelFor(text);if(told?.drawn)drawnInk={color:told.color,style:told.style,state:readState};
  const stays=!carried&&!color&&!style&&!!text&&!readFirst&&!useSpeakerColors&&drawnInk?.state===readState&&globalThis.MeguLitProfile?.get?.('draw.colorStays',false)===true;if(stays){color=drawnInk.color;style=drawnInk.style;}
  let paint=gs?.linePaint?gs.linePaint(game,text||'',color,style||null):null;if(!gs?.linePaint&&gs?.lineColor){const c=gs.lineColor(game,text||'',color);paint=c?{color:c,edge:'',sampled:!!color}:null;}
  if(paint?.sampled&&readState&&!fromScript&&!carried&&!stays&&!style?.trial)stateStyle.set(readState,paint);
  else if(!color&&!style&&text&&readState&&p.autoGameStyle!==false&&stateStyle.has(readState))paint=stateStyle.get(readState);
  const seen=paint;if(mineAll)paint=null;
  /* 2026-11-28 per-speaker colours (speaker-colors.js): the colour the game drew this speaker's line with is learned for the work's
     分角色 list; a colour the user picked for the speaker paints the line instead, read state and the game's outline kept */
  let speakerOverride=false;
  /* the line's speaker colour paints the whole sentence like a colour the engine drew it in: the glyphs already carry it inline
     (hook-reader.js), the furigana and the translation follow --megulit-gal-line-color (owner 12-01: 「译文和注音也用同一个角色色」).
     Not through lineColor: a dark speaker colour (実桜 #003c3c) is the fill here, never an outline, and the glyphs show it with
     the contrast outline in its span. */
  if(useSpeakerColors&&lineInk&&!mineAll&&!readFirst&&!color&&!style&&p.autoGameStyle!==false)paint={color:lineInk.color.toLowerCase(),edge:lineInk.edge||'',sampled:true,plain:lineInk.edge?'':gs?.plainEdge?.(p,lineInk.color)||''};
  const who=text&&String(lineSpeaker||inlineColorSpeaker||'').trim();
  if(who){
   /* the speaker's colour the line itself carries is the game's own colour for that speaker (分角色) */
   if(useSpeakerColors&&lineInk)b.speakerColorsLearn?.(who,lineInk.color);
   else if(seen?.sampled&&seen.color&&!fromScript&&!carried&&!stays&&(!useSpeakerColors||color||style))b.speakerColorsLearn?.(who,seen.color);
   const remembered=useSpeakerColors&&!mineAll&&!readFirst&&!color&&!style&&!lineInk&&b.speakerColorsSeen?.(who);
   if(remembered)paint=gs?.linePaint?.(p,text,remembered);
   const mine=b.speakerColorsOverride?.(who);
   if(mine){speakerOverride=true;paint={color:mine,edge:paint?.edge||'',sampled:false,plain:!paint||paint.plain?gs?.plainEdge?.(p,mine)||'':''};}
  }
  // A full-line Utage speaker span also paints every glyph inline. Let the
  // current read palette through, keeping individual coloured words intact.
  const readSpeaker=readState==='read'&&(readFirst||fromScript)&&useSpeakerColors&&lineInk&&lineInk.start===0&&lineInk.end===String(text||'').length;
  document.body.classList.toggle('megulit-inline-off',mineAll||speakerOverride||readSpeaker||p.autoGameStyle===false);
  painted=paint&&(speakerOverride||style?.own===true)?{text:compact(text),paint}:null;
  /* nobody said how the game outlines this line (draw.plainOutline, gal.js) */
  plainPaint=paint||{read:readState==='read'};plainOutline();
  const on=!!paint?.color,bare=on&&paint.bare===true,lineEdge=bare?'transparent':on&&paint.edge||'',edge=!!lineEdge;document.body.classList.toggle('megulit-line-color',on);document.body.classList.toggle('megulit-line-edge',edge);
  const shadow=on&&typeof paint.glow==='string'?paint.glow:bare?'none':on&&typeof paint.shadow==='string'?paint.shadow:'';document.body.classList.toggle('megulit-line-shadow',!!shadow);if(shadow)root.setProperty('--megulit-gal-line-shadow',shadow);else root.removeProperty('--megulit-gal-line-shadow');
  /* the engine told every copy under its glyphs: the line and its readings look like the game's own text, without the reader's stroke */const copies=on&&paint.copies||'';document.body.classList.toggle('megulit-line-copies',!!copies);if(copies)root.setProperty('--megulit-gal-line-copies',copies);else root.removeProperty('--megulit-gal-line-copies');
  /* the width of the game's own outline (half of a stroke lies under the letter), and the weight whose strokes are as thick as the game's */
  /* BORDER: the smoothed pixel at the letter's border is half the letter's, whose fill lies over the stroke: the same outline measured a fifth of a
     pixel thinner on every side than the game's (2026-12-25, five games) */const BORDER=.2,stroke=on&&paint.stroke>0?'calc('+(paint.stroke*2).toFixed(3)+'em + '+BORDER*2+'px)':'';document.body.classList.toggle('megulit-line-stroke',!!stroke);if(stroke)root.setProperty('--megulit-gal-line-stroke',stroke);else root.removeProperty('--megulit-gal-line-stroke');
  /* letters that run from one colour to another (core/glyph-look.cjs run): the fill is a background seen through the letter, so what goes under
     the letter is laid on by filters (gal.js gradientOutline): a stroke or a shadow would show through it */
  const run=on&&paint.run||'',shades=[];if(run){const size=parseFloat(getComputedStyle(document.querySelector('.sentence-window .sentence-text')||document.documentElement).fontSize)||24;
   if(edge&&!bare)b.gradientOutline?.('line',true,(paint.stroke||.03)*size+BORDER,lineEdge.slice(0,7));if(edge&&!bare)shades.push('var(--megulit-gradient-line-outline)');
   for(const part of String(paint.glow||'').split(','))if(/^[-\d.]+em /.test(part))shades.push('drop-shadow('+part+')');
   root.setProperty('--megulit-gal-line-run','linear-gradient(to bottom,'+run+')');root.setProperty('--megulit-gal-line-filter',shades.join(' ')||'none');}
  document.body.classList.toggle('megulit-line-run',!!run);
  weigh(on&&p.japaneseFontSource!=='user'&&paint.stem>0?paint.stem:0,paint?.color);
  if(on)root.setProperty('--megulit-gal-line-color',paint.color);else root.removeProperty('--megulit-gal-line-color');
  if(edge)root.setProperty('--megulit-gal-line-edge',lineEdge);else root.removeProperty('--megulit-gal-line-edge');};
 api.lineStyleState=()=>({readState,states:Object.fromEntries(stateStyle),pixel:pixelPaint});
 api.paintLine=paintLine;
 /* page.lineColors: an earlier line of the page has the colour and the outline of its own record, `dim` as bright (0 = as they are), under the
    same rules as the newest one: nothing of it when the user chose the colours; mine: what the line was painted with while it was the newest one,
    when the engine's own draw call or the user's colour for its speaker said it (the page's record knows of neither) */
 b.linePainted=text=>painted?.text&&painted.text===compact(text)?painted.paint:null;
 const OLD_LOOK=['--megulit-gal-color','--megulit-gal-gradient','--megulit-gal-fill','--megulit-gal-text-shadow','--megulit-jp-stroke-color','--megulit-ruby-stroke-color'];
 b.oldLineLook=(node,l,dim,mine)=>{const gs=window.MeguLitGameStyle,p=b.galPreferences?.()||{},key=[l.color,l.look,l.solid,dim,mine&&JSON.stringify(mine),p.colorSource,p.autoGameStyle].join('|');
  if(node.__megulitLook===key)return;node.__megulitLook=key;for(const name of OLD_LOOK)node.style.removeProperty(name);node.style.removeProperty('opacity');
  if(p.colorSource==='user'||p.autoGameStyle===false)return;
  /* the game lets the picture show through what has been read (ToMe_CHARS solid): so does the copy */if(l.solid>0)node.style.setProperty('opacity',String(l.solid/100));
  if(!mine&&!l.color)return;
  const paint=mine||gs?.linePaint?.(p,l.text||'',l.color,l.look?{fill:l.color,look:l.look}:null);if(!paint)return;
  const dark=css=>dim>0?String(css).replace(/#([0-9a-f]{6})/gi,(_,c)=>'#'+c.match(/../g).map(v=>Math.round(parseInt(v,16)*dim).toString(16).padStart(2,'0')).join('')):css,set=(name,value)=>node.style.setProperty(name,value);
  set('--megulit-gal-color',dark(paint.color));set('--megulit-gal-gradient','none');set('--megulit-gal-fill','currentColor');
  if(typeof paint.glow==='string')set('--megulit-gal-text-shadow',dark(paint.glow));
  const edge=paint.bare?'transparent':paint.edge?dark(paint.edge):paint.plain||'';if(edge)for(const name of OLD_LOOK.slice(4))set(name,edge);};
 /* The game's own pixels for a sentence, one slot for both ways of seeing them: the engine side reading the glyphs it just drew
    (ToMe_CHARS color, live 死に逝く君、館に芽吹く憎悪: TextRender, read yellow -> new white, chColor white for both) and the helper
    measuring the game window (core/game-style-sync.cjs lineStyle). Used when no engine draw call claimed the sentence.
    The source may carry ruby readings, a speaker name or stage notes the game does not draw, and a page that grew by a sentence
    draws the earlier ones too: most characters of either text found in the other is a match. */
 const compact=t=>String(t||'').replace(/\s+/g,''),sameText=(src,drawn)=>{const a=[...compact(src)],d=[...compact(drawn)];if(!a.length||!d.length)return false;
  const left=new Map();for(const c of a)left.set(c,(left.get(c)||0)+1);let hit=0;for(const c of d){const n=left.get(c);if(n){hit++;left.set(c,n-1);}}return hit>=Math.ceil(Math.min(a.length,d.length)*.8);};
 const placementClaims=new Map();let sourceGeneration=0,currentPlacement=null;
 const retired=x=>x?.draw&&placementClaims.has(x.draw)&&placementClaims.get(x.draw)!==sourceGeneration;
 const matchesSample=(x,src)=>!!x&&!!src&&!retired(x)&&(!x.draw||!currentPlacement||currentPlacement===x.draw)&&(x.token!=null?x.token===sourceToken(src):x.draw?compact(src)===compact(x.text):sameText(src,x.text));
 function claimPlacement(x){if(!x?.draw)return;currentPlacement=x.draw;placementClaims.set(x.draw,sourceGeneration);if(placementClaims.size>64)placementClaims.delete(placementClaims.keys().next().value);}
 const pixelFor=src=>matchesSample(pixelPaint,src)?pixelPaint:null;let pixelEarly=[],typedInk=null;
 /* a sample that is not the current sentence's is either late (dropped at the next source) or early (its source comes next): it waits
    beside the current one and never replaces it. A page can be drawn several sentences at a time before the first of them
    arrives (素晴らしき日々, full-screen pages: only the last kept its colour, the rest stood in the reader's white), so each of them waits */
 const pixelSeen=(sample)=>{if(retired(sample))return;if(matchesSample(sample,colorSource))pixelPaint=sample;else{pixelEarly.push(sample);if(pixelEarly.length>24)pixelEarly.shift();}const own=pixelFor(colorSource);claimPlacement(own);if(own&&!typedInk /* the next one is on the screen already, being typed */&&!(colorDraw?.claimed&&(colorDraw.color||colorDraw.style)))paintLine(own.color,colorSource,own.style);else if(!typedInk&&own?.style?.look&&colorDraw?.style?.own)paintLine(colorDraw.color,colorSource,drawStyle(colorSource));};
 /* the engine's draw call names the colours and says nothing of how wide the outline came out or how thick the letters of its font are: that is
    what the game's own picture said of the line (core/glyph-look.cjs) */
 const drawStyle=src=>{const style=colorDraw?.style,look=style?.own&&!style.look&&pixelFor(src)?.style?.look;
  return look?{...style,look:style.edge?look.replace(/^(o:[\d.]+:)[0-9a-f]{6}/i,'$1'+style.edge.slice(1)):look}:style;};
 /* look (core/text-paths.cjs): the engine's own outline and shadows of these letters */
 const lookStyle=(color,look)=>typeof look==='string'&&look?{fill:color,look}:null;
 b.lineColorDrawn=(text,color,draw,look)=>{if(!/^#[0-9a-f]{6}$/i.test(String(color)))return;pixelSeen({text:String(text||''),token:draw?sourceToken(text):null,draw,color,style:lookStyle(color,look),drawn:true});};
 /* page.lineAhead: the page draws its sentence before the text arrives as a source: with no sentence of the reader's own up, the row
    on the page already has the colour the sentence will have (the user's own colour still wins, paintLine) */
 b.lineColorAhead=(text,color,look)=>{if(!colorSource&&text&&/^#[0-9a-f]{6}$/i.test(String(color)))paintLine(color,String(text),lookStyle(color,look));};
 /* a row still being typed says its colour before its sentence arrives (Dark Blue, lines read before: typed in the last line's colour, white when the
    text came, green again with its place). It is painted from its first character, and the sentence takes it over. Whose line it is and whether it
    was read is not known yet: nothing is learned from it */
 b.lineColorTyped=(text,color,look)=>{
  if(!text||!/^#[0-9a-f]{6}$/i.test(String(color)))return;
  const own=!!colorSource&&(compact(text)===compact(colorSource)||[...compact(text)].length>1&&compact(colorSource).startsWith(compact(text)));
  if(pixelEarly.at(-1)?.typed)pixelEarly.pop();
  const style=lookStyle(color,look),sample={text:String(text),token:null,color,style,typed:true};
  if(own){typedInk=null;pixelSeen(sample);return;}
  pixelEarly.push(sample);if(pixelEarly.length>24)pixelEarly.shift();
  typedInk=sample;paintTyped();
 };
 const paintTyped=()=>{
  const was=[readState,lineSpeaker,inlineColorSpeaker,lineScript,lineInk];readState=lineSpeaker=inlineColorSpeaker=lineScript='';lineInk=null;
  paintLine(typedInk.color,typedInk.text,typedInk.style);
  [readState,lineSpeaker,inlineColorSpeaker,lineScript,lineInk]=was;
 };
 b.lineStyleSample=m=>{const style=m.style&&typeof m.style==='object'&&/^#[0-9a-f]{6}$/i.test(m.style.fill||'')?m.style:null,byText=typeof m.text==='string'&&!!m.text.trim();if(!style||!Number.isSafeInteger(m.sourceToken)&&!byText)return;
  const sample=Number.isSafeInteger(m.sourceToken)?{text:'',token:m.sourceToken,color:style.fill,style}:{text:m.text,token:null,color:style.fill,style};
  /* read off the picture while settings wait to be saved (game-style-sync-ui.js): it goes with them when they are discarded, and what it took the place of comes back */
  if(m.origin==='pixel'&&b.calibrationState?.().preview===true){sample.trial=true;sample.style={...style,trial:true};if(matchesSample(sample,colorSource)){const was=pixelFor(colorSource);sample.under=was?.trial?was.under:was;}}
  pixelSeen(sample);}; /* by text: the draw colour of a blank-glyph / GPU-hidden line (core/hook-native.cjs glyphColor) */
 /* The game's own read flag for a line (ToMe_CHARS read=, KAG getCurrentRead): which of the game's two looks the sentence has, also
    when the line is written back hidden and nothing of it is ever drawn (live 千恋＊万花, hide mode: no pixels, no colour, the reader
    stayed white on read lines). It sets the read state of the matching sentence: the sentence then takes the last real sample of that
    state, else the saved read / unread colours, and a sample that does arrive is remembered under the right state. */
 let engineRead=null,readEarly=null;
 const repaintCurrent=()=>{if(typedInk){paintTyped();return;}if(!colorSource)return;if(colorDraw?.claimed&&(colorDraw.color||colorDraw.style)){paintLine(colorDraw.color,colorSource,drawStyle(colorSource));return;}const own=pixelFor(colorSource);paintLine(own?.color||'',colorSource,own?.style);};
 b.lineColorRepaint=repaintCurrent; /* 分角色: a colour changed for a speaker applies to the line on screen at once */
 const applyRead=()=>{if(!matchesSample(engineRead,colorSource))return false;claimPlacement(engineRead);readState=engineRead.read?'read':'unread';document.body.classList.toggle('megulit-line-read',engineRead.read);return true;};
 b.lineReadDrawn=(text,read,draw)=>{
  if(typeof read!=='boolean')return;
  const sample={text:String(text||''),token:draw?sourceToken(text):null,draw,read};
  if(retired(sample))return;
  if(draw&&!matchesSample(sample,colorSource)){readEarly=sample;return;}
  engineRead=sample;if(applyRead())repaintCurrent();
 };
 /* the settings a calibration brought are discarded. Everything else known of the sentence on screen stays: the engine says its colour once, and サクラノ詩（樱之诗） had
    its black letters in the reader's white until the next click */
 b.lineColorDiscard=()=>{pixelEarly=pixelEarly.filter(x=>!x.trial);if(pixelPaint?.trial)pixelPaint=pixelPaint.under||null;repaintCurrent();};
 b.lineColorReset=()=>{placementClaims.clear();currentPlacement=null;engineRead=readEarly=typedInk=null;pixelPaint=null;pixelEarly=[];colorSource='';colorSequence=null;colorDraw=latestDraw=retiredDraw=null;waitingDraw=false;paintLine('','');};
 b.lineColorFor=(text,sequence)=>{const next=String(text||''),seq=Number.isSafeInteger(sequence)?sequence:null;
  if(next===colorSource&&(seq===null||seq===colorSequence))return;
  const previousNativeRead=engineRead?.draw&&matchesSample(engineRead,colorSource);
  typedInk=null;sourceGeneration++;currentPlacement=null;colorSource=next;colorSequence=seq;
  if(matchesSample(readEarly,next))engineRead=readEarly;
  readEarly=null;
  if(!applyRead()&&previousNativeRead)document.body.classList.toggle('megulit-line-read',false);
  if(!pixelFor(next)){let at=pixelEarly.findLastIndex(x=>matchesSample(x,next)&&compact(x.text)===compact(next));if(at<0&&matchesSample(pixelEarly.at(-1),next))at=pixelEarly.length-1; /* a loose match (ruby, a stage note) only for the newest */pixelPaint=at>=0?pixelEarly[at]:null;}
  claimPlacement(pixelPaint); /* pixels seen before their source arrived stay; another sentence's never carry over */
  if(colorDraw&&!colorDraw.claimed&&colorDraw.sourceToken!=null&&colorDraw.sourceToken===sourceToken(next)){colorDraw.claimed=true;waitingDraw=false;paintLine(colorDraw.color,next,drawStyle(next));return;}
  /* A draw already claimed by the previous sequence is retired: a late end for it must not recolour this one, even with the same text. */
  retiredDraw=colorDraw?.claimed?{engine:colorDraw.engine,line:colorDraw.line}:null;colorDraw=null;waitingDraw=true;{const own=pixelFor(next);paintLine(own?.color||'',next,own?.style);}
 };
 const lineColor=m=>{
  if(!/_adv_v1$/.test(String(m.engine||''))||!Number.isSafeInteger(m.line))return;
  if(latestDraw?.engine===m.engine&&m.line<latestDraw.line)return;
  const same=latestDraw?.engine===m.engine&&latestDraw.line===m.line;
  const matches=Number.isSafeInteger(m.sourceToken)&&m.sourceToken===sourceToken(colorSource);
  if(m.phase==='end'&&!same&&!Number.isSafeInteger(m.sourceToken))return;
  if(retiredDraw?.engine===m.engine&&retiredDraw.line===m.line)return;
  if(!same||!colorDraw&&matches){latestDraw={engine:m.engine,line:m.line};colorDraw={...latestDraw,claimed:waitingDraw,color:'',style:null,sourceToken:null};waitingDraw=false;}
  /* A late end for the previous source cannot recolour a sentence waiting for its own begin. */
  if(!colorDraw||colorDraw.engine!==m.engine||colorDraw.line!==m.line)return;
  if(typeof m.color==='string'&&/^#[0-9a-f]{6}$/i.test(m.color))colorDraw.color=m.color;
  if(m.style&&typeof m.style==='object'&&/^#[0-9a-f]{6}$/i.test(m.style.fill||'')){
   /* A game that fades characters in starts each one faint: the opacity at the first character is not the sentence's (live ファタモルガーナの館: begin 20 %, end opaque). Until the end says so it counts only when the last finished sentence was dimmed the same. */
   /* Rule (engine side decides, native/krkrtext/script.inc st.fade): an opacity below 1 marked animated is not the sentence's yet and
      is painted opaque; unmarked it is the game's dimming and applies at once, at a begin as well. One exception keeps a dimmed run
      steady: an animated opacity equal to the last settled one is taken as the same dimming. */
   const a=Number(m.style.alpha),dim=a<.98,settled=m.style.animated!==true;if(settled)endAlpha=Number.isFinite(a)?a:1;colorDraw.style=dim&&!settled&&!(Math.abs(a-endAlpha)<.03)?{...m.style,alpha:1}:{...m.style,animated:false};} if(m.style?.own===true)ownStyle={style:colorDraw.style,state:readState}; /* the engine side sends the end again when the opacity rises after it */
  if(Number.isSafeInteger(m.sourceToken)){colorDraw.sourceToken=m.sourceToken;colorDraw.claimed=matches;}
  if(colorDraw.claimed){const own=colorDraw.color||colorDraw.style?null:pixelFor(colorSource);paintLine(colorDraw.color||own?.color||'',colorSource,drawStyle(colorSource)||own?.style);}
 };
 b.textPosition=(m,refresh=false)=>{/* an engine that reports a screen line with its own colour and source token (CatSystem2 layout, page lines) is draw evidence for that
     sentence in the single-line reader too: into the pixel slot, behind an ADV draw transaction */
  if(m&&!refresh&&/_screen_v[12]$/.test(String(m.engine||''))&&Number.isSafeInteger(m.token)&&m.token>0&&typeof m.color==='string'&&/^#[0-9a-f]{6}$/i.test(m.color))pixelSeen({text:'',token:m.token,color:m.color,style:m.style&&typeof m.style==='object'?m.style:null});
  if(m?.engine==='unity_tmp_adv_v1'&&m.clear){
   measuredBox=null;if(last?.engine===m.engine){last=null;following=false;}
   b.textPlaceLayoutChanged?.();repaint();return;
  }
  m=cs2Canvas(m);
  if(!m||![m.x0,m.y0,m.x1,m.y1].every(unit)||m.x1<m.x0||m.y1<m.y0||!Number.isFinite(m.size)||m.size<=0||m.size>256)return;const firstSource=!last;last=m;lastAt=Date.now();
  if(m.engine==='unity_tmp_adv_v1'){
   measuredBox={x:m.x0,y:m.y0,w:m.x1-m.x0,h:m.y1-m.y0,client:[m.sw,m.sh],size:m.size};
   b.textPlaceLayoutChanged?.();if(firstSource)repaint();
  }
  if(!refresh)lineColor(m);
  if(cal){if(Number.isSafeInteger(m.token)&&m.token>=0)cal.lines.set(m.token,{...m});cal.engine=m.engine;cal.x0=Math.min(cal.x0,m.x0);cal.y0=Math.min(cal.y0,m.y0);cal.x1=Math.max(cal.x1,m.x1);cal.y1=Math.max(cal.y1,m.y1);cal.size=Math.max(cal.size,m.size||0);return;}
  if(b.textPlaceUsesDialogueArea?.()||document.body.classList.contains('megulit-box-dragging')){following=false;return;}
  if(b.islandPage?.position(m)){repaint();return;}
  /* ADV lines (E550) arrive as the game starts drawing, before their text: no page token to match */
  if(!/_adv_v1$/.test(m.engine)){if(b.pagePositionReady?.()===false)return;const currentToken=b.currentPageToken?.();if(currentToken!=null&&m.token!==currentToken)return;}
  const layout0=b.galLayoutInfo?.(),use=map&&map.engine===m.engine?map:canvasMap(m,layout0,inkOffset()); /* E422 follows automatically once calibrated; no switch */
  if(!use){if(following||firstSource){following=false;repaint();}return;}
  // The game window may have been resized since calibration: the mapping scales with the client size.
  const layout=layout0,cw=layout?.clientWidth||use.cw,ch=layout?.clientHeight||use.ch,kx=cw/use.cw,ky=ch/use.ch;
  const boxX=(use.s*m.x0+use.bx-use.dx)*kx,boxY=(use.s*m.y0+use.by-use.dy)*ky-(b.pageHistoryHeight?.()||0)*(window.devicePixelRatio||1);
  const x=Math.round(Math.max(0,Math.min(95,boxX*100/cw))*10)/10,y=Math.round(Math.max(0,Math.min(95,boxY*100/ch))*10)/10,key=x+','+y;
  /* 2026-11-20 (user, a third-party game: after loading a save the text sat at the right edge, 「しばらく / 喪服の男 / 遺族と礼」 one
     short row under the other; Alt+T and calibration did not hold). Following a line used to move only x/y and keep the width, so a
     start far right pushed the rest of every row past the game window and only the first glyphs of each row showed. The width now
     follows the place: the box's own width (the one the user, a calibration or the profile set, never a width set here) as long as
     it fits, else up to the window's right edge. A place that leaves less than half that width (at most 30 %) to the right edge or
     starts below 95 % is never dialogue (a redraw from mid-line or a menu caption reported right after a load, a scene jump, a
     return from the save menu) and is dropped. Any other place, a real switch between layouts included, applies at once. */
  const current=Number(b.galPreferences?.()?.width);if(Number.isFinite(current)&&(baseWidth===null||current!==setWidth))baseWidth=current;
  const width=Math.max(5,Math.min(100,baseWidth||60)),rawX=boxX*100/cw,rawY=boxY*100/ch;
  if(100-rawX<Math.min(width,60)/2||rawY>95){dropped={x:Math.round(rawX*10)/10,y:Math.round(rawY*10)/10,at:Date.now()};return;}
  const fit=Math.round(Math.min(width,100-x)*10)/10,next=Number.isFinite(current)&&fit!==current?fit:undefined;
  if(key!==applied||next!==undefined){applied=key;if(next!==undefined)setWidth=next;b.previewGalPosition?.(next!==undefined?{x,y,width:next}:{x,y});}
  if(!following){following=true;repaint();}
 };
})();
