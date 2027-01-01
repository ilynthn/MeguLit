// SPDX-License-Identifier: GPL-3.0-or-later
// PageLocator supplies the game's row rectangles. Readings and translations over a
// visible original leave the pointer with the game, including on clickable title cards.
(function installArtText(){
 'use strict';
 if(!document.body||!window.__megulitChinese){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installArtText,{once:true});else setTimeout(installArtText,50);return;}
 const b=window.__megulitChinese;if(b.artText)return;
 const style=document.createElement('style');
 style.textContent=`.megulit-art{position:fixed;inset:0;pointer-events:none;z-index:40}
html body.megulit-fullscreen-menu .sentence-window{display:none!important}
.megulit-art-item{position:absolute;inset:0;transition:opacity .45s ease;opacity:0}
.megulit-art-item.is-shown{opacity:1}
.megulit-art .megulit-art-row{position:absolute;white-space:pre;line-height:1;pointer-events:none;margin:0;padding:0;font-family:var(--mg-menu-jp-font,var(--megulit-gal-jp-font,"MS Mincho",serif));transform:var(--megulit-gal-jp-outlines,none)}
.megulit-art-reading{position:absolute;bottom:calc(100% + var(--art-reading-rise));transform:translateX(-50%);font-size:var(--art-reading-size);line-height:1;letter-spacing:normal;color:var(--megulit-gal-color,#fffaf2);text-shadow:var(--megulit-gal-shadow,0 0 2px #000)}
.megulit-art-row.is-tight .megulit-art-reading{visibility:hidden}
[data-catalog-facing-pages] .megulit-art-reading{transform:translateX(-50%) scaleX(var(--art-ruby-scale,1));font:normal var(--art-reading-size)/1 var(--mg-menu-jp-font,var(--megulit-ruby-font,sans-serif))}
.megulit-art-cn{position:absolute;white-space:pre-wrap;text-align:center;pointer-events:none;font-family:var(--mg-menu-cn-font,var(--megulit-gal-cn-font,"Microsoft YaHei",sans-serif));color:#fff;text-shadow:0 0 3px rgba(0,0,0,.9),0 0 8px rgba(0,0,0,.6);line-height:1.35}
.megulit-art-block{position:absolute;display:flex;box-sizing:border-box;padding:.55em .8em;border-radius:.4em;pointer-events:none;white-space:pre-wrap;overflow-wrap:anywhere;text-align:left;line-height:1.3;font-family:var(--mg-menu-cn-font,var(--megulit-gal-cn-font,"Microsoft YaHei",sans-serif))}
.megulit-art-block>div{flex:1;min-height:0;overflow:hidden}
.megulit-art-block-part+.megulit-art-block-part{margin-top:.65em}
.megulit-art-block-head{font-weight:700}
.megulit-art-block-head.is-source{font-family:var(--mg-menu-jp-font,var(--megulit-gal-jp-font,"MS Mincho",serif))}
.megulit-art-cn.is-late{animation:megulit-art-late .45s ease}@keyframes megulit-art-late{from{opacity:0}}
.megulit-art-ja{position:absolute;white-space:pre-wrap;pointer-events:auto;line-height:1.3;font-family:var(--mg-menu-jp-font,var(--megulit-gal-jp-font,"Yu Mincho","MS Mincho",serif));transform:var(--megulit-gal-jp-outlines,none)}`;
 style.textContent+=`
.megulit-form-label{position:absolute;writing-mode:horizontal-tb;white-space:nowrap;pointer-events:none;color:#fff;text-shadow:0 0 2px #222,0 0 4px #222;line-height:1;text-align:center}
.megulit-form-label span{position:absolute;transform:translateX(-50%);white-space:nowrap}
.megulit-form-reading{bottom:100%;font-size:50%;font-family:var(--mg-menu-jp-font,var(--megulit-gal-jp-font,serif))}
.megulit-form-translation{top:100%;left:50%;font-size:70%;font-family:var(--mg-menu-cn-font,var(--megulit-gal-cn-font,sans-serif))}
.megulit-form-label.is-side .megulit-form-translation{top:50%;left:calc(100% + .3em);transform:translateY(-50%)}
.megulit-form-label.is-side.is-side-left .megulit-form-translation{left:auto;right:calc(100% + .3em)}
.megulit-art.is-moved :is(.megulit-art-cn,.megulit-form-translation,.megulit-art-block){translate:var(--mg-menu-cn-x,0px) var(--mg-menu-cn-y,0px)}
.megulit-art-column-reading{position:absolute;writing-mode:vertical-rl;white-space:nowrap;line-height:1;pointer-events:none;transform:translateY(-50%);paint-order:stroke fill;font-family:var(--mg-menu-jp-font,var(--megulit-ruby-font,sans-serif))}
body:not(.megulit-ui-translation) .megulit-form-translation{display:none}`;
 document.head.append(style);
 const layer=document.createElement('div');layer.className='megulit-art';layer.setAttribute('aria-live','off');document.body.append(layer);
 const items=new Map();
 /* Facing pages size translations by the shares used below for a row's own label, a picture line and a menu block. */
 const LABEL_CN=.85,PARAGRAPH_CN=.8,MENU_CN=.72,BLOCK_CN=.6;
 /* 2026-12-03 Alt+T 文字 → 菜单与界面 (game-style.js menu* keys): the fonts, and the translation's size, colour, side and offsets. Read here
    only; with the defaults every value below is the one the code used before (scale 1, no colour, 'auto', no offset). */
 const gameStyle=window.MeguLitGameStyle,num=(v,f)=>Number.isFinite(Number(v))?Number(v):f;
 const lookOf=p=>({shrink:p.translationAutoShrink!==false,scale:Math.max(.5,Math.min(2,num(p.menuCnScale,100)/100)),color:/^#[0-9a-f]{6}$/i.test(p.menuCnColor||'')?p.menuCnColor:'',place:p.menuCnPlace==='below'||p.menuCnPlace==='side'?p.menuCnPlace:'auto',
   jp:p.menuJpFont&&gameStyle?.japaneseFonts?.[p.menuJpFont]||'',cn:p.menuCnFont&&gameStyle?.chineseFonts?.[p.menuCnFont]||'',x:num(p.menuCnX,0),y:num(p.menuCnY,0)}),look=()=>lookOf(b.galPreferences?.()||{});
 let lookKey=JSON.stringify(lookOf({}));
 function paintLook(l){const s=layer.style,set=(k,v)=>{if(v)s.setProperty(k,v);else s.removeProperty(k);};
  set('--mg-menu-jp-font',l.jp);set('--mg-menu-cn-font',l.cn);set('--mg-menu-cn-x',l.x?l.x+'px':'');set('--mg-menu-cn-y',l.y?l.y+'px':'');layer.classList.toggle('is-moved',!!(l.x||l.y));}
 /* a changed setting (Alt+T, a work's saved settings) redraws what is up, in place */
 b.refreshArtLook=()=>{const l=look(),key=JSON.stringify(l);if(key===lookKey)return;lookKey=key;paintLook(l);for(const item of [...items.values()])if(item.artMessage)show(item.artMessage);};
 /* E578 (live beta38, ダストマニア: the menu translations sat at the monitor's right edge, 2.4x too large): the overlay can span the whole
    monitor, so the picture PageLocator read (sw x sh, the game's client pixels) maps into the game's client rect inside it, as
    choice-overlay mapBox does, never onto the whole overlay. Everything drawn here stays inside that rect. */
 const geo=m=>{const sw=+m.sw||1,sh=+m.sh||1,info=b.galLayoutInfo?.()||{},dpr=window.devicePixelRatio||1,cw=(+info.clientWidth||0)/dpr||innerWidth,ch=(+info.clientHeight||0)/dpr||innerHeight,ox=(+info.clientX||0)/dpr,oy=(+info.clientY||0)/dpr,k=Math.min(cw/sw,ch/sh);return {k,left:ox+(cw-sw*k)/2,top:oy+(ch-sh*k)/2,w:sw*k,h:sh*k};};
 function showControlLabel(m,row,g,item){
  item.dataset.controlLabel='';
  const el=document.createElement('div');
  el.className='megulit-form-label';
  const height=row.h*g.k;
  Object.assign(el.style,{left:(g.left+row.x*g.k)+'px',top:(g.top+row.y*g.k)+'px',
   width:row.w*g.k+'px',height:height+'px',fontSize:height+'px'});
  const cn=document.createElement('span');cn.className='megulit-form-translation';cn.textContent=m.translation||'';
  const l=look();if(l.scale!==1)cn.style.fontSize=70*l.scale+'%';if(l.color)cn.style.color=l.color;el.classList.toggle('is-side',l.place==='side');
  /* beside the label on the side with more room in the picture, as for a list's rows: a label at the right edge gets it on its left */
  el.classList.toggle('is-side-left',l.place==='side'&&g.left+g.w-(g.left+(row.x+row.w)*g.k)<row.x*g.k);
  el.append(cn);item.append(el);layer.append(item);items.set(m.id,item);item.classList.add('is-shown');
  const annotate=async()=>{
   const notes=m.ruby||await b.rubyAnnotations?.(row.text);
   if(!el.isConnected||!b.galPreferences?.().furigana)return;
   el.querySelectorAll('.megulit-form-reading').forEach(node=>node.remove());
   for(const n of notes||[]){
    const reading=document.createElement('span');reading.className='megulit-form-reading';
    reading.textContent=n.reading;reading.style.left=(50*(n.start+n.end)/[...row.text].length)+'%';el.append(reading);
   }
  };
  item.refreshReading=enabled=>{if(enabled)annotate().catch(()=>{});else el.querySelectorAll('.megulit-form-reading').forEach(node=>node.remove());};
  item.refreshReading(!!b.galPreferences?.().furigana);
 }
 let formRuby=true;
 b.refreshFormRuby=enabled=>{if(formRuby===enabled)return;formRuby=enabled;for(const item of items.values())item.refreshReading?.(enabled);};
 let rubyEnabled=b.galPreferences?.().furigana!==false,rubyRevision=0;
 /* 2026-12-25 (a KAG page nobody calibrated: two [link] options of 24 px on rows 30 px apart, left on the game's screen, had their
    translations and no reading) the options of a list get theirs at one size, in the room the game left between the ink of one and
    the ink of the next (a row's box has a little room over and under it); under 6 px none gets one. As choice-overlay rubyRows. */
 const INK=.06;
 function optionReadings(rows){
  const options=rows.filter(({row})=>row.parentElement.dataset.option!==undefined);
  const size=Math.min(...options.map(({box})=>{
   const above=rows.filter(p=>p.box.top<box.top&&p.box.left<box.right&&box.left<p.box.right).map(p=>p.box.bottom-p.box.height*INK);
   return Math.min(box.height*.5,box.top+box.height*INK-Math.max(...above)-1);
  }));
  return size>=6?size:0;
 }
 function fitReadings(){
  const rows=[...layer.querySelectorAll('[data-menu-text]')].map(row=>({row,box:row.getBoundingClientRect()}));
  rows.sort((a,b)=>a.box.top-b.box.top);
  const placed=[],options=optionReadings(rows);
  for(const line of rows){
   const {row,box}=line;
   if(row.parentElement.dataset.option!==undefined){
    row.classList.toggle('is-tight',!options);
    row.style.setProperty('--art-reading-size',options+'px');
    row.style.setProperty('--art-reading-rise',-box.height*INK+'px');
    line.readingTop=options?box.top+box.height*INK-options:box.top;
    placed.push(line);continue;
   }
   const above=placed.filter(p=>p.box.top<box.top&&p.box.left<box.right&&box.left<p.box.right);
   const gap=box.top-Math.max(...above.map(p=>p.box.bottom));
   const size=Math.max(box.height*.3,Math.min(box.height*.5,gap));
   let bottom=box.top;
   // At the floor, move above occupied lines, including their reading band.
   for(const prev of above.reverse()){
    if(bottom-size<prev.box.bottom&&bottom>prev.readingTop)bottom=prev.readingTop;
   }
   /* 2026-12-24 (戦国ランス（战国兰斯）, 24 px rows 26 px apart: the reading of the second row stood over the first) the rows of what a
      character says: a reading without room over its own words is left out */
   row.classList.toggle('is-tight',row.parentElement.dataset.speech!==undefined&&gap<box.height*.25);
   if(row.classList.contains('is-tight'))bottom=box.top;
   row.style.setProperty('--art-reading-size',size+'px');
   row.style.setProperty('--art-reading-rise',(box.top-bottom)+'px');
   line.readingTop=bottom-size;
   placed.push(line);
  }
  fitMenuTranslations(placed.map(({box,readingTop})=>({left:box.left,right:box.right,top:readingTop,bottom:box.bottom})));
 }
 /* One open page uses one placement for all its paragraph translations: under each paragraph at the column's left edge,
    the same at the smaller menu size, one column beside the originals, then one block in the widest free band of the
    open book. The page keeps the placement chosen on its first screen until another entry is shown. */
 const pageStates=new Map();
 // CSS applies the user's offset after layout. Keep the book's measurements in the game's coordinate space so
 // a translated heading does not shift the free band a second time.
 function translationBox(node){
  const box=node.getBoundingClientRect(),{x,y}=look();
  return {left:box.left-x,right:box.right-x,top:box.top-y,bottom:box.bottom-y};
 }
 function lockPage(item){
  const state=pageStates.get(item.pageKey);
  if(state&&state.entry===item.entry&&state.tier)state.locked=true;
 }
 function fitMenuTranslations(occupied){
  for(const n of layer.querySelectorAll('[data-menu-heading]'))occupied.push(translationBox(n));
  const pages=new Map();
  for(const cn of [...layer.querySelectorAll('[data-menu-paragraph]')].sort((a,b)=>a.anchor.top-b.anchor.top)){
   const key=cn.anchor.pageLeft+':'+cn.anchor.pageRight;
   if(!pages.has(key))pages.set(key,[]);
   pages.get(key).push(cn);
  }
  for(const block of layer.querySelectorAll('.megulit-art-block'))if(!pages.has(block.dataset.page))block.remove();
  for(const [key,page] of pages)fitPageTranslations(key,page,occupied);
 }
 function fitPageTranslations(key,page,occupied){
  const gap=4,reported=page.find(cn=>cn.anchor.view)?.anchor||page[0].anchor;
  const {pageLeft,pageRight,g,entry,view,controls,floor}=reported;
  const shrink=look().shrink;
  let state=pageStates.get(key);
  if(!state||state.entry!==entry||state.shrink!==shrink)pageStates.set(key,state={entry,shrink,locked:false,tier:'',band:null});
  const colLeft=Math.min(...page.map(cn=>cn.anchor.left)),colRight=Math.max(...page.map(cn=>cn.anchor.right));
  const size=Math.min(...page.map(cn=>cn.anchor.size)),wide=colRight-colLeft,spine=g.left+g.w/2;
  const smaller=share=>shrink?Math.max(floor,size*share/PARAGRAPH_CN):size;
  // Beyond a page's outer edge the picture may hold tabs and buttons. The spine side of the column is paper; the outer
  // side is used only as far as the game's own scroll view reaches.
  const outer=edge=>view?Math.abs(edge-(edge===colRight?view.right:view.left))-gap:0;
  const roomRight=pageLeft===spine?outer(colRight):pageRight-colRight-2*gap,roomLeft=pageRight===spine?outer(colLeft):colLeft-pageLeft-2*gap;
  const hits=(a,b)=>a.left<b.right+gap&&a.right+gap>b.left&&a.top<b.bottom+gap&&a.bottom+gap>b.top;
  // Each paragraph keeps its own translation node. A row cut by the scroll view still follows the page's placement.
  const each=(px,box,min=0)=>forced=>{
   const boxes=[];
   const fits=page.every(cn=>{
    const [x,y,w]=box(cn.anchor);
    if(!forced&&w<Math.min(wide,min))return false;
    for(const [p,v] of [['left',x],['top',y],['width',w],['font-size',px]])cn.style.setProperty(p,v+'px','important');
    cn.style.setProperty('display','block','important');
    const rect=translationBox(cn);
    if(!forced&&!cn.anchor.continues&&(rect.bottom>g.top+g.h||[occupied,controls,boxes].some(list=>list.some(r=>hits(rect,r)))))return false;
    boxes.push(rect);return true;
   });
   return fits&&boxes;
  };
  const below=px=>each(px,a=>[a.left,a.bottom+gap,colRight-a.left]);
  const layouts={
   below:below(size),
   compact:below(smaller(MENU_CN)),
   right:each(size,a=>[colRight+gap,a.top,Math.min(wide,roomRight)],5*size),
   left:each(size,a=>[colLeft-gap-Math.min(wide,roomLeft),a.top,Math.min(wide,roomLeft)],5*size),
   block:forced=>fitPageBlock(key,page,state,forced?state.band:freeBand(page,reported,occupied,gap,5*smaller(MENU_CN)),smaller(MENU_CN),smaller(BLOCK_CN)),
   over:below(size)
  };
  const order=state.locked?[state.tier]:['below',...(shrink?['compact']:[]),...(roomLeft>roomRight?['left','right']:['right','left']),'block','over'];
  for(const tier of order){
   const boxes=layouts[tier](state.locked||tier==='over')||state.locked&&layouts.over(true);
   if(!boxes)continue;
   state.tier=tier;occupied.push(...boxes);break;
  }
  if(state.tier!=='block')layer.querySelector('.megulit-art-block[data-page="'+key+'"]')?.remove();
 }
 /* Where the page's translations fit as one block: the tallest band that no known text or control crosses. With the
    game's scroll view reported, the facing page offers a column of the view's width centred on that page's own text,
    from the view's top down to the controls under it. Without it, only the paragraphs' column and its mirror are paper. */
 function freeBand(page,{pageLeft,pageRight,g,view,controls},occupied,gap,least){
  const spine=g.left+g.w/2,single=pageLeft===spine||pageRight===spine,areas=[];
  if(view&&single){
   const onRight=pageLeft===spine,facing=occupied.filter(r=>onRight?r.right<=spine:r.left>=spine);
   const centre=facing.length?(Math.min(...facing.map(r=>r.left))+Math.max(...facing.map(r=>r.right)))/2:2*spine-(view.left+view.right)/2;
   const margin=Math.max(0,onRight?view.left-spine:spine-view.right);
   const half=Math.min((view.right-view.left)/2,Math.abs(spine-centre)-margin);
   const under=controls.filter(r=>r.top>=view.bottom).map(r=>r.top);
   if(half>0)areas.push([centre-half,centre+half,view.top,under.length?Math.min(...under)-gap:view.bottom]);
   areas.push([view.left,view.right,view.top,view.bottom]);
  }else{
   const left=Math.min(...page.map(cn=>cn.anchor.left)),right=Math.max(...page.map(cn=>cn.anchor.right));
   const top=Math.min(...page.map(cn=>cn.anchor.top)),bottom=Math.max(...page.map(cn=>cn.anchor.bottom));
   areas.push([left,right,top,bottom]);
   if(single)areas.push([2*spine-right,2*spine-left,top,bottom]);
  }
  let best=null;
  for(const [x0,x1,top,bottom] of areas){
   const taken=[...occupied,...controls].filter(r=>r.left<x1+gap&&r.right+gap>x0&&r.top<bottom&&r.bottom>top).sort((a,b)=>a.top-b.top);
   let y=top;
   for(const r of [...taken,{top:bottom+gap,bottom}]){
    const band={left:x0,right:x1,top:y,bottom:r.top-gap};
    if(band.bottom-band.top>=least&&(!best||band.bottom-band.top>best.bottom-best.top))best=band;
    y=Math.max(y,r.bottom+gap);
   }
  }
  return best;
 }
 function fitPageBlock(key,page,state,band,size,least){
  if(!band)return null;
  state.band=band;
  let block=layer.querySelector('.megulit-art-block[data-page="'+key+'"]');
  if(!block){
   block=document.createElement('div');block.className='megulit-art-block';block.dataset.page=key;
   const view=document.createElement('div');view.append(document.createElement('div'));block.append(view);layer.append(block);
  }
  const clip=block.firstChild,flow=clip.firstChild,first=page[0].anchor,plain=text=>String(text).replace(/<[^>]*>|\s/g,'');
  for(const [p,v] of [['left',band.left],['top',band.top],['width',band.right-band.left],['maxHeight',band.bottom-band.top]])block.style[p]=v+'px';
  // On its own plate the text needs neither a halo nor a lighter ink.
  block.style.color=first.ink;block.style.textShadow=first.shadow;block.style.background=first.plate;
  flow.replaceChildren(...page.map(cn=>{
   cn.style.setProperty('display','none','important');
   const lines=cn.textContent.split('\n'),titled=/^【[^】]+】$/.test(lines[0].trim());
   const part=document.createElement('div'),head=document.createElement('div'),body=document.createElement('div');
   part.className='megulit-art-block-part';head.className='megulit-art-block-head';
   if(titled)head.textContent=lines.shift();
   else{
    // A paragraph without its own heading is found by the opening of its original.
    const source=plain(cn.anchor.text);
    head.dataset.noI18n='';head.classList.add('is-source');
    head.textContent=/^【[^】]+】/.exec(source)?.[0]||[...source].slice(0,6).join('')+'…';
   }
   body.textContent=lines.join('\n');part.append(head,body);return part;
  }));
  flow.style.transform=clip.style.webkitMaskImage='';
  block.style.fontSize=size+'px';
  if(least<size&&flow.offsetHeight>clip.clientHeight)block.style.fontSize=least+'px';
  const extra=flow.offsetHeight-clip.clientHeight;
  if(extra>0){
   // The block follows the game's scroll: the share of text hidden above the view against the share hidden below it.
   const last=page.at(-1).anchor,start=plain(first.text),end=plain(last.text);
   const from=start.indexOf(plain(first.rowTexts[0])),to=end.lastIndexOf(plain(last.rowTexts.at(-1)));
   const above=from>0?from/start.length:0;
   const under=to<0?(last.continues?.5:0):Math.max(0,1-(to+plain(last.rowTexts.at(-1)).length)/end.length);
   const share=above+under>0?above/(above+under):0;
   flow.style.transform='translateY('+(-extra*share)+'px)';
   // Text continuing past an edge fades out there.
   clip.style.webkitMaskImage='linear-gradient(to bottom,'+(share>0?'transparent,#000 1.3em':'#000')+','+(share<1?'#000 calc(100% - 1.3em),transparent':'#000')+')';
  }
  return [translationBox(block)];
 }
 function annotateMenuRow(row){
  const text=row.dataset.menuText,revision=rubyRevision;
  row.replaceChildren();
  if(!rubyEnabled)return;
  Promise.resolve(b.rubyAnnotations?.(text)).then(notes=>{
   if(revision!==rubyRevision||!row.isConnected||!notes?.length)return;
   const chars=[...text],ctx=document.createElement('canvas').getContext('2d');
   const font=getComputedStyle(row);
   ctx.font=font.fontSize+' '+font.fontFamily;
   const width=ctx.measureText(text).width;
   for(const {start,end,reading} of notes){
    const from=ctx.measureText(chars.slice(0,start).join('')).width;
    const to=ctx.measureText(chars.slice(0,end).join('')).width;
    const note=document.createElement('span');note.className='megulit-art-reading';note.textContent=reading;
    note.style.left=((from+to)*50/width)+'%';row.append(note);
    if(row.parentElement.hasAttribute('data-catalog-facing-pages')){
     const span=row.clientWidth*(to-from)/width;
     if(note.offsetWidth>span&&span>0)note.style.setProperty('--art-ruby-scale',String(span/note.offsetWidth));
    }
   }
  }).catch(()=>{});
 }
 /* the readings of a row that is a column stand beside its words, on the right as in a book; the translation has the left */
 function columnReadings(item,rows,g,ink){
  item.refreshReading=enabled=>{
   item.querySelectorAll('.megulit-art-column-reading').forEach(n=>n.remove());
   if(enabled)for(const r of rows)Promise.resolve(b.rubyAnnotations?.(r.text)).then(notes=>{
    if(!item.isConnected||b.galPreferences?.().furigana===false||item.querySelector('.megulit-art-column-reading[data-row="'+rows.indexOf(r)+'"]'))return;
    const n=[...r.text].length,size=r.w*g.k*.45;
    for(const {start,end,reading} of notes||[]){
     const note=document.createElement('span');note.className='megulit-art-column-reading';note.dataset.row=rows.indexOf(r);note.textContent=reading;note.dataset.noI18n='';
     Object.assign(note.style,{fontSize:size+'px',left:(g.left+(r.x+r.w)*g.k)+'px',top:(g.top+(r.y+r.h*(start+end)/2/n)*g.k)+'px',color:ink,webkitTextStroke:(size*.25).toFixed(1)+'px rgba(0,0,0,.85)'});
     item.append(note);
    }
   }).catch(()=>{});
  };
  queueMicrotask(()=>item.refreshReading(b.galPreferences?.().furigana!==false));
 }
 b.refreshArtRuby=enabled=>{
  if(rubyEnabled===enabled)return;
  rubyEnabled=enabled;rubyRevision++;
  for(const row of layer.querySelectorAll('[data-menu-text]'))annotateMenuRow(row);
 };
 function remove(id,immediate){const it=items.get(id);if(!it)return;items.delete(id);if(it.words)fitTexts();if(it.pageKey)lockPage(it);if(immediate||it.dataset.controlLabel!==undefined){it.remove();return;}if(it.dataset.artId.startsWith('menu:')||it.dataset.speech!==undefined){it.remove();fitReadings();return;}it.classList.remove('is-shown');setTimeout(()=>{it.remove();if(it.querySelector('[data-menu-text]'))fitReadings();},500);}
 function placePageTranslation(item, rows, layout, g, ink, shadow) {
  const font = layout.fontSize*g.k*look().scale;
  function block(text, x, y, width) {
   const n=document.createElement('div');
   n.className='megulit-art-cn';
   n.textContent=text;
   Object.assign(n.style,{left:x+'px',top:y+'px',width:width+'px',fontSize:font+'px',lineHeight:'1.35',
    textAlign:'left',color:ink,textShadow:shadow});
   item.append(n);
   return n;
  }
  for(const r of rows.slice(0,layout.headingRows)){
   const x=g.left+(r.x+r.w)*g.k+font*.6;
   block(r.zh,x,g.top+(r.y+r.h/2)*g.k-font*1.35/2,g.left+g.w-x);
  }
  const bodyRows=rows.slice(layout.headingRows);
  const x=Math.min(...bodyRows.map(r=>r.x)),right=Math.max(...bodyRows.map(r=>r.x+r.w));
  const y=g.top+Math.max(...bodyRows.map(r=>r.y+r.h))*g.k+font*.2;
  const body=block(bodyRows.map(r=>r.zh).join('\n'),g.left+x*g.k,y,(right-x)*g.k);
  const limit=g.top+layout.buttonTop*g.k-12;
  requestAnimationFrame(()=>{
   if(look().shrink){
    const floor=Math.ceil(font*.85),step=Math.max(1,Math.round(font*.03));
    for(let size=font;size>floor&&body.getBoundingClientRect().bottom>limit;){
     size=Math.max(floor,size-step);body.style.fontSize=size+'px';
    }
   }
   if(body.getBoundingClientRect().bottom>limit){
    body.style.maxHeight=Math.max(0,limit-y)+'px';body.style.overflowY='auto';
   }
  });
 }
 /* 2026-12-25 (CHAOS;HEAD（混沌之脑）: a chat log on the screen, its rows 7 px apart, each translation over the next row) the translation of
    text the engine told of keeps off all the other text it told of. Where the place under its own words is taken it stands beside them:
    on the right, on the left if only that side holds all of it, else on the wider side, as many whole rows as fit, and the wheel brings
    the rest (interaction.js, as for the dialogue's translation) */
 let fitting=false;
 function fitTexts(){if(fitting)return;fitting=true;queueMicrotask(()=>{fitting=false;
  const own=[...items.values()].filter(i=>i.isConnected&&i.words).sort((a,b)=>a.words.top-b.words.top||a.words.left-b.words.left),taken=own.flatMap(i=>i.words.rows.map(r=>({...r,item:i})));
  const {x:dx,y:dy}=look(),gap=4;
  for(const item of own){
   const cn=item.querySelector(':scope>.megulit-art-cn[data-apart]');if(!cn)continue;
   const {left,right,top,bottom,g}=item.words,set=(k,v)=>cn.style.setProperty(k,v,'important'),others=taken.filter(r=>r.item!==item);
   for(const [k,v] of Object.entries(cn.place))set(k,v);
   for(const k of ['max-height','overflow-y','overflow-wrap'])cn.style.removeProperty(k);
   cn.removeAttribute('data-scroll');cn.removeAttribute('data-more');cn.removeAttribute('data-fade-top');
   /* the characters themselves: the leading over the first line and under the last may reach into another text's place */
   const ink=()=>{const n=document.createRange();n.selectNodeContents(cn);const r=n.getBoundingClientRect(),box=cn.getBoundingClientRect(),s=getComputedStyle(cn),lead=Math.max(0,(parseFloat(s.lineHeight)-parseFloat(s.fontSize))/2||0);return {left:r.left-dx,right:r.right-dx,top:box.top-dy+lead,bottom:box.bottom-dy-lead};};
   const hits=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
   let box=ink();
   /* it reaches a little into the text below: up by that much, as long as its characters stay under its own words */
   const over=Math.max(0,...others.filter(r=>r.top>=bottom&&hits(box,r)).map(r=>box.bottom-r.top));if(over&&box.top-over>=bottom-.5){set('top',parseFloat(cn.style.top)-over+'px');box=ink();box.bottom-=.5;}
   if(others.some(r=>hits(box,r))){
    const line=parseFloat(getComputedStyle(cn).lineHeight)||1,size=parseFloat(getComputedStyle(cn).fontSize);
    const sides=[true,false].map(onRight=>{
     const near=others.filter(r=>r.top<bottom&&r.bottom>top&&(onRight?r.left>=right:r.right<=left)),from=onRight?right+size*.5:Math.max(g.left,...near.map(r=>r.right+gap)),to=onRight?Math.min(g.left+g.w,...near.map(r=>r.left-gap)):left-size*.5;
     /* from the row above to the row below: over its own words, or in its way */
     const column=others.filter(r=>r.left<Math.max(to,right)&&r.right>Math.min(from,left)),ceiling=Math.max(g.top,...column.filter(r=>r.bottom<=top).map(r=>r.bottom)),floor=Math.min(g.top+g.h,...column.filter(r=>r.top>=bottom).map(r=>r.top));
     return {onRight,from,room:to-from,ceiling,height:floor-ceiling};});
    const put=s=>{set('left',s.from+'px');set('width',Math.max(1,s.room)+'px');set('text-align',s.onRight?'left':'right');set('overflow-wrap','anywhere');
     const need=cn.scrollHeight;return {need,whole:s.room>=size*6&&need<=s.height+1};};
    let side=sides.find(s=>put(s).whole);const whole=!!side;side??=sides[0].room>=sides[1].room?sides[0]:sides[1];
    const {need}=put(side),height=whole?need:Math.max(1,Math.floor((side.height+1)/line))*line;
    set('top',Math.max(side.ceiling,Math.min((top+bottom-height)/2,side.ceiling+side.height-height))+'px');
    if(!whole){set('text-align','left');set('max-height',height+'px');set('overflow-y','auto');cn.setAttribute('data-scroll','');}
   }
   b.gameFit?.refreshScroll?.(cn);
   taken.push({...ink(),item});
  }
  window.__megulitHitRegionsRefresh?.(true);
 });}
 /* an item read again (OCR art scan: a poem growing line by line, a better read) is replaced in place, without a new fade */
 function show(m){
  const old=items.get(m.id),hadCn=!!old?.querySelector('.megulit-art-cn');if(old){items.delete(m.id);old.remove();}
  const rows=Array.isArray(m.rows)?m.rows.filter(r=>r&&typeof r.text==='string'&&r.text.trim()&&Number.isFinite(r.x)&&Number.isFinite(r.y)):[];
  if(!rows.length)return;
  const g=geo(m),item=document.createElement('div');item.className='megulit-art-item';item.dataset.artId=String(m.id);item.artMessage=m;if(m.speech===true)item.dataset.speech='';if(m.role==='choice')item.dataset.choice='';/* the game's to pick (interaction.js) */
  const l=look();
  if(m.controlLabel){showControlLabel(m,rows[0],g,item);return;}
  const menu=m.source==='engine'&&m.role==='menu';
  /* an option the game draws itself: its readings over the game's glyphs, as a menu's rows get them */
  const option=m.source==='engine'&&m.role==='choice'&&m.originalHidden!==true&&m.boxOnly!==true&&!rows.some(r=>r.vertical===true);
  if(option)item.dataset.option='';
  const facingPages=menu&&String(m.id).startsWith('menu:')&&b.gameProfile?.draw?.catalogFacingPages===true;
  if(facingPages)item.dataset.catalogFacingPages='';
  let top=Infinity,bottom=0,left=Infinity,right=0;
  for(const r of rows){
   if(menu||option){
    const row=document.createElement('div');row.className='megulit-art-row';row.dataset.noI18n='';row.dataset.menuText=r.text;
    row.style.left=(g.left+r.x*g.k)+'px';row.style.top=(g.top+r.y*g.k)+'px';
    row.style.width=r.w*g.k+'px';row.style.height=row.style.fontSize=r.h*g.k+'px';
    item.append(row);annotateMenuRow(row);
   }else if(r.ruby&&b.galPreferences?.().furigana){
    const size=Math.max(8,r.h*g.k);
    const ctx=document.createElement('canvas').getContext('2d');
    const font=getComputedStyle(layer).getPropertyValue('--megulit-gal-jp-font').trim()||'"MS Mincho",serif';
    ctx.font=size+'px '+font;
    const scale=r.w*g.k/ctx.measureText(r.text).width;
    // The source boxes surround painted pixels. Snap their edges to the physical
    // raster before sizing ruby in the free rows between them.
    const dpr=window.devicePixelRatio||1;
    const topInk=Math.ceil((g.top+r.y*g.k)*dpr)/dpr;
    const above=rows.filter(p=>p.y<r.y&&p.x<r.x+r.w&&p.x+p.w>r.x)
     .map(p=>({left:g.left+p.x*g.k,right:g.left+(p.x+p.w)*g.k,top:g.top+p.y*g.k,
      bottom:Math.floor((g.top+(p.y+p.h)*g.k)*dpr)/dpr})).sort((a,b)=>b.bottom-a.bottom);
    const preferred=Math.max(8,size*.48);
    const rubySize=above.length?Math.max(size*.30,Math.min(preferred,topInk-above[0].bottom)):preferred;
    for(const [word,kana] of Object.entries(r.ruby)){
     const before=r.text.slice(0,r.text.indexOf(word));
     const wordLeft=g.left+r.x*g.k+ctx.measureText(before).width*scale;
     const wordRight=g.left+r.x*g.k+ctx.measureText(before+word).width*scale;
     const reading=document.createElement('span');reading.className='megulit-picture-reading';reading.textContent=kana;
     let rubyBottom=topInk;
     if(above.length&&rubyBottom-rubySize<above[0].bottom){
      rubyBottom=topInk;
      // At the 30% floor, overflow upwards only into a gap in this word's column.
      for(const p of above)if(wordLeft<p.right&&wordRight>p.left&&rubyBottom>p.top&&rubyBottom-rubySize<p.bottom)rubyBottom=p.top;
     }
     Object.assign(reading.style,{position:'absolute',pointerEvents:'none',textAlign:'center',whiteSpace:'nowrap',
      color:r.color||'#fff',textShadow:'0 0 2px #222',fontSize:rubySize+'px',lineHeight:'1',
      left:wordLeft+'px',width:wordRight-wordLeft+'px',bottom:(innerHeight-rubyBottom)+'px'});
     /* 原文与注音字体: the furigana over text on a picture is drawn in it; where each sits still comes from the game's drawn line */if(l.jp)reading.style.fontFamily=l.jp;
     if(rubySize<preferred)reading.style.clipPath='inset(0 -100%)';
     item.append(reading);
    }
   }
   top=Math.min(top,g.top+r.y*g.k);bottom=Math.max(bottom,g.top+(r.y+r.h)*g.k);left=Math.min(left,g.left+r.x*g.k);right=Math.max(right,g.left+(r.x+r.w)*g.k);
  }
  if(m.source==='engine'&&!menu)item.words={left,right,top,bottom,g,rows:rows.map(r=>({left:g.left+r.x*g.k,right:g.left+(r.x+r.w)*g.k,top:g.top+r.y*g.k,bottom:g.top+(r.y+r.h)*g.k}))};
  /* 2026-11-13 (user: openings bilingual for every game, "译文设计和特效要尽量和原文一样"): the second line takes the drawn
     line's look as PageLocator read it (ink colour, halo, size, centred or flush left) and sits right under it (above it
     when the line is low on the screen); the item fades in and out with the line. A foreign group (the game drew the line
     in another language) shows its Japanese line that way instead, readable like the reader's own text. */
  const ink=(rows.find(r=>/^#[0-9a-f]{6}$/i.test(r.color||''))||{}).color||'#ffffff',halo=(rows.find(r=>/^#[0-9a-f]{6}$/i.test(r.glow||''))||{}).glow||'';
  const lum=c=>{const n=parseInt(c.slice(1),16);return ((n>>16&255)*.3+(n>>8&255)*.59+(n&255)*.11)/255;};
  /* a halo the colour of the ink (a soft glow) is drawn as that glow; a distinct one (dark outline) a bit tighter */const shadowOf=ink=>halo?(Math.abs(lum(halo)-lum(ink))>.08?'0 0 2px '+halo+',0 0 6px '+halo+',0 0 12px '+halo:'0 0 6px '+halo+',0 0 14px '+halo+',0 0 22px rgba(255,255,255,.6)'):(lum(ink)>.55?'0 0 3px rgba(0,0,0,.85),0 0 8px rgba(0,0,0,.5)':'0 0 3px rgba(255,255,255,.85),0 0 8px rgba(255,255,255,.5)'),shadow=shadowOf(ink);
  /* the translation in the colour picked for menu text, with the edge that keeps that colour readable */const cnInk=l.color||ink,cnShadow=l.color?shadowOf(l.color):shadow;
  const rowH=Math.min(...rows.map(r=>r.h*g.k)),gameW=g.w,gameRight=g.left+g.w,cx=g.left+gameW/2,half=gameW*.46,centred=Math.abs((left+right)/2-cx)<gameW*.05,low=bottom+rowH*1.6>g.top+g.h*.97;
  // A field that spans the gutter can use the full game area.
  const pageLeft=facingPages&&left>=cx?cx:g.left,pageRight=facingPages&&right<=cx?cx:gameRight;
  if(facingPages&&m.paragraph){
   // The same entry drawn at other rows has been scrolled.
   item.pageKey=pageLeft+':'+pageRight;item.entry=m.entryText;item.rowsKey=JSON.stringify(rows.map(r=>[r.x,r.y,r.w,r.h]));
   if(old?.pageKey&&old.rowsKey!==item.rowsKey)lockPage(old);
  }
  /* inline !important: the synced game style paints .sentence-text with its own alignment, colour and stroke */
  const set=(el,p,v)=>el.style.setProperty(p,v,'important');
  const place=(el,size,lines,ink=ink0,shadow=shadow0)=>{set(el,'font-size',size+'px');set(el,'color',ink);set(el,'text-shadow',shadow);set(el,'-webkit-text-stroke-width','0');set(el,'position','absolute');set(el,'display','block');set(el,'margin','0');set(el,'padding','0');set(el,'background','none');
   if(centred){set(el,'left',(cx-half)+'px');set(el,'width',(2*half)+'px');set(el,'text-align','center');}else{const x=Math.min(Math.max(g.left+4,left),gameRight-164);set(el,'left',Math.max(g.left+4,x)+'px');set(el,'width',Math.max(40,gameRight-Math.max(g.left+4,x)-4)+'px');set(el,'text-align','left');}
   set(el,'top',clampY(low?top-size*1.4*lines-size*.25:bottom+size*.3,size*1.4*lines)+'px');};
  const clampY=(y,height)=>Math.max(g.top,Math.min(y,g.top+g.h-height));
  const ink0=ink,shadow0=shadow;
  /* 'below' / 'side' chosen in Alt+T; the game's own second line (shown) keeps its pairing */const catalogLayout=facingPages&&(m.paragraph||/^menu:(?:title|detail)(?::|$)/.test(m.id));
  const movable=!catalogLayout&&!String(m.shown||'').trim(),side=movable&&l.place==='side',under=movable&&l.place==='below';
  const shown=String(m.shown||'').trim();
  function japanese(text){
   const ja=document.createElement('div');ja.className='sentence-text megulit-art-ja';ja.dataset.noI18n='';
   if(l.jp)ja.style.setProperty('font-family',l.jp,'important');
   for(const ch of [...text]){const s=document.createElement('span');if(l.jp)s.style.setProperty('font-family',l.jp,'important');s.className='char-token';s.textContent=ch;s.style.setProperty('color',ink,'important');s.style.setProperty('-webkit-text-fill-color',ink,'important');s.style.setProperty('text-shadow',shadow,'important');s.style.setProperty('-webkit-text-stroke-width','0','important');s.style.setProperty('filter','none','important');s.style.setProperty('background','none','important');ja.append(s);}
   return ja;
  }
  if(shown){
   const ja=japanese(String(m.text||''));
   place(ja,Math.max(12,rowH*.92),1);item.append(ja);
  }else if(m.originalHidden===true){
   for(const r of rows){
    const ja=japanese(r.text);
    set(ja,'left',(g.left+r.x*g.k)+'px');set(ja,'top',(g.top+r.y*g.k)+'px');set(ja,'width',(r.w*g.k)+'px');
    set(ja,'font-size',(r.h*g.k)+'px');set(ja,'line-height','1');set(ja,'white-space','pre');
    set(ja,'display','flex');set(ja,'justify-content','space-between');item.append(ja);
   }
  }
  const translation=String(m.translation||'').trim();
  /* E578 (ダストマニア right-click menu: 11 items read as one group got one translation, items merged and overlapping): a list of short rows comes
     with one translation per row (services/reader.cjs artList), each set beside its own row at that row's glyph size, inside the game */
  /* a row that is a column (rec.vertical: 装甲悪鬼村正's options, one plate a column): the translation stands as a column of its own, close on
     its left, from the same height down; what does not fit in the game's height goes on in the next column to the left. It crosses
     the plate's edge, and the plate under the pointer lights up nearly white: a drawn outline, not the soft shadow, keeps it readable */
  if(rows.every(r=>r.vertical===true)){
   columnReadings(item,rows,g,cnInk);
   if(document.body.classList.contains('megulit-ui-translation')!==false)rows.forEach((r,i)=>{
    const tr=String((Array.isArray(m.rowTranslations)&&m.rowTranslations.length===rows.length?m.rowTranslations[i]:rows.length===1?translation:'')||'').trim();if(!tr)return;
    const size=Math.max(12,r.w*g.k*.7)*l.scale,y=g.top+r.y*g.k,cn=document.createElement('div');cn.className='megulit-art-cn megulit-art-cn-column';cn.textContent=tr;
    for(const [p,v] of [['position','absolute'],['display','block'],['margin','0'],['padding','0'],['background','none'],['writing-mode','vertical-rl'],['text-orientation','mixed'],['text-align','left'],['white-space','normal'],['overflow-wrap','anywhere'],['line-height','1.2'],['width','max-content'],['color',cnInk],['text-shadow',cnShadow],['-webkit-text-stroke',(size*.2).toFixed(1)+'px rgba(0,0,0,.85)'],['paint-order','stroke fill'],['font-size',size+'px'],['top',y+'px'],['max-height',Math.max(size*4,g.top+g.h-y-4)+'px'],['right',(innerWidth-(g.left+r.x*g.k)+2)+'px']])set(cn,p,v);
    item.append(cn);
   });
   if(old)item.classList.add('is-shown');layer.append(item);items.set(m.id,item);if(!old)requestAnimationFrame(()=>item.classList.add('is-shown'));
   return;
  }
  /* beside: an option of a list the engine set row under row, the next one right below it */
  const rowCn=m.beside===true&&rows.length===1?[translation]:m.rowTranslations;
  const perRow=Array.isArray(rowCn)&&rowCn.length===rows.length&&!shown;
  if(perRow&&document.body.classList.contains('megulit-ui-translation')!==false)rows.forEach((r,i)=>{const tr=String(rowCn[i]||'').trim();if(!tr)return;
   const cn=document.createElement('div');cn.className='megulit-art-cn megulit-art-cn-row';cn.textContent=tr;const h=r.h*g.k,x0=g.left+r.x*g.k,x1=x0+r.w*g.k,y=g.top+r.y*g.k;let size=Math.max(10,h*.85);size*=l.scale;
   set(cn,'white-space','nowrap');set(cn,'color',cnInk);set(cn,'text-shadow',cnShadow);set(cn,'-webkit-text-stroke-width','0');set(cn,'margin','0');set(cn,'padding','0');set(cn,'background','none');set(cn,'line-height','1');set(cn,'font-size',size+'px');set(cn,'top',clampY(y+(h-size)/2,size)+'px');
   /* under its own row, from the row's left edge */if(under){const room=Math.max(20,gameRight-x0-6);set(cn,'top',clampY(y+h+2,size)+'px');set(cn,'left',x0+'px');set(cn,'max-width',room+'px');set(cn,'text-align','left');
    fitRow(room);return;}
   /* beside the row on the side with more room in the picture: rows at the right edge (menus) get it on their left */
   const roomR=gameRight-x1-6,roomL=x0-g.left-6,right=roomR>=roomL;set(cn,'text-align',right?'left':'right');if(right){set(cn,'left',(x1+6)+'px');set(cn,'max-width',Math.max(20,roomR)+'px');}else{set(cn,'left',g.left+'px');set(cn,'width',Math.max(20,roomL)+'px');}
   fitRow(Math.max(20,right?roomR:roomL));
   function fitRow(room){
    item.append(cn);
    requestAnimationFrame(()=>{
     if(!cn.isConnected)return;
     if(l.shrink){
      while(cn.scrollWidth>room&&size>9){size-=1;set(cn,'font-size',size+'px');}
     }else if(cn.scrollWidth>room){
      set(cn,'white-space','normal');set(cn,'overflow-wrap','anywhere');set(cn,'line-height','1.2');
      const height=cn.getBoundingClientRect().height;
      set(cn,'top',clampY(under?y+h+2:y+(h-height)/2,height)+'px');
     }
    });
   }
  });
  else if(m.translationLayout&&translation&&translation===m.presetZh&&document.body.classList.contains('megulit-ui-translation')){
   placePageTranslation(item,rows,m.translationLayout,g,cnInk,cnShadow);
  }else if((m.paragraphEnd!==false||facingPages&&m.paragraph&&m.translationSource==='official')&&translation&&translation!==shown&&document.body.classList.contains('megulit-ui-translation')!==false){
   const cn=document.createElement('div');cn.className='megulit-art-cn';cn.textContent=translation;
   const size=(menu?Math.max(14,...rows.map(r=>r.h*g.k*.72)):Math.max(12,rowH*(shown?.7:.8)))*l.scale;
   place(cn,size,Math.max(1,Math.ceil([...translation].length*size/(g.w*.9))),cnInk,cnShadow);
   if(under&&!menu)set(cn,'top',clampY(bottom+size*.3,size*1.4*Math.max(1,Math.ceil([...translation].length*size/(g.w*.9))))+'px');
   /* beside the block, on the side with more room in the picture, starting level with its first row */
   if(side){const roomR=gameRight-right-6,roomL=left-g.left-6,onRight=roomR>=roomL,room=Math.max(40,onRight?roomR:roomL);
    set(cn,'left',(onRight?right+6:Math.max(g.left,left-6-room))+'px');set(cn,'width',room+'px');set(cn,'text-align',onRight?'left':'right');set(cn,'line-height','1.3');set(cn,'overflow-wrap','anywhere');
    set(cn,'top',clampY(top,size*1.3*Math.max(1,Math.ceil([...translation].length*size/room)))+'px');
   }else if(menu){
    set(cn,'left',left+'px');set(cn,'width',(right-left)+'px');set(cn,'text-align','left');
    set(cn,'top',(bottom+4)+'px');set(cn,'line-height','1.3');set(cn,'overflow-wrap','anywhere');
    // The row box can be taller than its glyphs. The translation stays below the original's size and one step lighter.
    const glyph=Math.max(...rows.map(r=>Math.min(r.h,r.w/[...r.text].length)*g.k));
    // 15 px in a 1600 px wide game is the smallest size these translations are read at.
    const floor=15*g.w/1600*l.scale,facingSize=ratio=>Math.max(floor,glyph*ratio*l.scale);
    const picture=b=>({left:g.left+b[0]*g.k,top:g.top+b[1]*g.k,right:g.left+b[2]*g.k,bottom:g.top+b[3]*g.k}),four=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite);
    const facingInk=()=>set(cn,'color',l.color||'color-mix(in srgb,'+cnInk+' calc(var(--megulit-picture-text-opacity,.7)*100%),transparent)');
    if(facingPages&&m.paragraph){
     facingInk();
     cn.dataset.menuParagraph='';cn.anchor={left,right,top,bottom,pageLeft,pageRight,g,size:facingSize(PARAGRAPH_CN),continues:m.paragraphEnd===false,
      entry:m.entryText,text:m.text,rowTexts:rows.map(r=>r.text),ink:cnInk,shadow:l.color?cnShadow:'',floor,
      // A light plate under dark ink, a dark one under light ink.
      plate:lum(cnInk)>.55?'rgba(34,30,32,.88)':'rgba(233,225,209,.88)',
      view:four(m.view)?picture(m.view):null,controls:(Array.isArray(m.controls)?m.controls:[]).filter(four).map(picture)};
    }else if(facingPages&&rows.length===1&&/^menu:(?:title|detail)(?::|$)/.test(m.id)){
     facingInk();set(cn,'font-size',facingSize(LABEL_CN)+'px');
     cn.dataset.menuHeading='';set(cn,'width','max-content');set(cn,'max-width',Math.max(1,pageRight-pageLeft-8)+'px');set(cn,'text-align','center');
    }
   }
   if(m.image&&!side)requestAnimationFrame(()=>{
    const below=g.top+g.h-bottom,above=top-g.top,room=Math.max(above,below)-4;
    const h=cn.getBoundingClientRect().height;
    if(l.shrink&&h>room&&room>0)set(cn,'font-size',size*room/h+'px');
    const height=cn.getBoundingClientRect().height;
    let y=clampY(below>=above||under?bottom+2:top-height-2,height);
    // At the requested size the font's ink can extend past its line boxes.
    if(!l.shrink){
     const range=document.createRange();range.selectNodeContents(cn);
     const ink=range.getBoundingClientRect(),offset=ink.top-cn.getBoundingClientRect().top;
     y=clampY(y+offset,ink.height)-offset;
    }
    set(cn,'top',y+'px');
   });
   if(shown){const jaEl=item.querySelector('.megulit-art-ja');if(jaEl)cn.style.top=(parseFloat(jaEl.style.top)+(low?-size*1.45:rowH*1.2))+'px';}
   /* E540: the translation that arrives after its line fades in on its own */if(old&&!hadCn)cn.classList.add('is-late');item.append(cn);
   if(item.words&&!shown&&!side&&!under){cn.dataset.apart='';cn.place=Object.fromEntries(['left','top','width','text-align'].map(k=>[k,cn.style.getPropertyValue(k)]));}
  }
  if(old)item.classList.add('is-shown');layer.append(item);items.set(m.id,item);if(!old)requestAnimationFrame(()=>item.classList.add('is-shown'));
  if(item.words)fitTexts();
  if(menu){
   const heading=item.querySelector('[data-menu-heading]');
   if(heading){
    const width=heading.getBoundingClientRect().width;
    set(heading,'left',Math.max(pageLeft+4,Math.min((left+right-width)/2,pageRight-width-4))+'px');
   }
   fitReadings();
  }else if(option)fitReadings();
 }
 /* settings already in force when the reader starts */b.refreshArtLook();
 b.artText=m=>{try{if(m?.menuOpen===true||m?.role==='choice'&&m.visible===true)b.textPlaceTurnOver?.();if(typeof m?.menuOpen==='boolean'){document.body.classList.toggle('megulit-fullscreen-menu',m.menuOpen);return;}if(m?.clear===true){document.body.classList.remove('megulit-fullscreen-menu');items.clear();pageStates.clear();layer.replaceChildren();return;}if(!m||m.id==null)return;if(m.visible===true)show(m);else remove(m.id,m.source==='image'||m.gone===true);}catch{}};
})();
