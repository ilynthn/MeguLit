// SPDX-License-Identifier: GPL-3.0-or-later
/* E407 choice overlay, for every engine. The host sends hookChoices {items:[{text,x0,y0,x1,y1}],sw,sh} once OCR has found
   each choice text (taken read-only from the hook's other streams) on its own row of the game picture; null clears it.
   Each choice keeps the game's own text (2026-11-13: nothing is covered); MeguLit adds the ruby over it and,
   the row, the translation right under it. The boxes are game pixels, re-read by the host while the choices are up,
   so a button that moves on hover or animation is followed. Nothing here takes pointer input: clicks reach the game. */
(function(root){
 'use strict';
 function rubyHtml(text,notes,original=false){
  const chars=[...String(text||'')],esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const list=(Array.isArray(notes)?notes:[]).filter(n=>n&&Number.isInteger(n.start)&&Number.isInteger(n.end)&&n.end>n.start&&n.end<=chars.length&&n.reading).sort((a,b)=>a.start-b.start);
  const source=s=>original&&s?'<span class="megulit-choice-source">'+esc(s)+'</span>':esc(s);
  let out='',i=0;
  for(const n of list){if(n.start<i)continue;out+=source(chars.slice(i,n.start).join(''))+'<ruby>'+source(chars.slice(n.start,n.end).join(''))+'<rt>'+esc(n.reading)+'</rt></ruby>';i=n.end;}
  return out+source(chars.slice(i).join(''));
 }
 /* game pixel box -> page CSS px, the same fit as the page view (island-page place()) */
 function mapBox(item,sw,sh,info,dpr){
  const cw=(info?.clientWidth||sw)/dpr,ch=(info?.clientHeight||sh)/dpr,ox=(info?.clientX||0)/dpr,oy=(info?.clientY||0)/dpr,k=Math.min(cw/sw,ch/sh),left=ox+(cw-sw*k)/2,top=oy+(ch-sh*k)/2;
  return {x:left+item.x0*k,y:top+item.y0*k,width:(item.x1-item.x0)*k,height:(item.y1-item.y0)*k};
 }
 function install(w){
  const d=w.document,b=w.__megulitChinese;if(!b||!d.body){if(d&&!install.waiting){install.waiting=true;d.addEventListener('DOMContentLoaded',()=>{install.waiting=false;install(w);},{once:true});}return;}
  if(b.choiceOverlay)return;
  let layer=null,current=null,request=0,translations=[],key='',layoutKey='';
  const send=m=>{try{w.__megulitTranslateRequest(JSON.stringify(m));}catch{}};
  const translationOn=()=>b.isEnabled?.()!==false&&b.isTranslationVisible?.()!==false;
  {const st=d.getElementById('megulit-choice-style')||d.createElement('style');st.id='megulit-choice-style';st.textContent=
   /* 2026-11-13 (user: never cover the game's text) the layer only adds: no backing, no mask, the game's own option stays as
      drawn. The Japanese copy is invisible (it only places the ruby over the game's glyphs); ruby above, translation below. */
   '.megulit-choice-layer{position:fixed;inset:0;pointer-events:none;z-index:30;background:none}'+
   '.megulit-choice{position:fixed;pointer-events:none;box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;background:none}'+
   'body.megulit-choice-look .megulit-choice-jp,body.megulit-choice-look .megulit-choice-buttons rt{pointer-events:auto;cursor:pointer}'+/* choiceTextToGame off */
   '.megulit-choice-jp{position:relative;white-space:nowrap;line-height:1;color:transparent;text-shadow:none;background:none}'+
   '.megulit-choice-jp rt{font-size:var(--mg-choice-ruby-px,calc(.5em * var(--mg-choice-ruby-scale,1)));font-family:var(--mg-choice-ruby-font,inherit);line-height:1;color:var(--megulit-gal-color,#fffaf2);text-shadow:var(--megulit-gal-shadow,0 0 2px #000,0 0 1px #000)}'+
   '.megulit-choice-jp rt>span{display:inline-block;transform:var(--mg-choice-ruby-flat,none)}'+/* a ruby text itself takes no transform */
   /* 2026-11-28 the option's furigana and translation take the offsets from Alt+T 外观 → 选项; the Japanese copy is invisible, so moving it moves only its furigana */
   '.megulit-choice-jp{translate:var(--mg-choice-ruby-x,0px) calc(var(--mg-choice-ruby-y,0px) + var(--mg-choice-ruby-fit-y,0px))}'+
   /* rubyRows: no room for a reading between the options' rows */
   '.megulit-choice-ruby-none .megulit-choice-jp rt{visibility:hidden}'+
   '.megulit-choice-cn{position:absolute;top:calc(100% + .1em);left:50%;transform:translateX(-50%);white-space:nowrap;color:var(--mg-choice-cn-color,var(--megulit-translation-color,#ffe9a8));font-family:var(--mg-choice-cn-font,inherit);translate:var(--mg-choice-cn-x,0px) var(--mg-choice-cn-y,0px);text-shadow:0 0 3px #000,0 0 2px #000,0 0 1px #000;font-size:.8em;line-height:1.2;background:none}'+
   /* options stacked line on line (CLANNAD's text box) leave no room below: the translation follows the option's last glyph on its row */
   '.megulit-choice-side .megulit-choice-cn{top:50%;left:calc(100% + .4em);transform:translateY(-50%)}'+
   /* 2026-12-05 (ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-）: a Chinese build read in Japanese) the game's caption is the translation,
      so the Japanese option is drawn, with its furigana, beside the caption instead of invisibly over it */
   '.megulit-choice-original .megulit-choice-jp{position:absolute;left:calc(100% + .5em);top:50%;transform:translateY(-50%);color:var(--megulit-gal-color,#fffaf2);text-shadow:var(--megulit-gal-shadow,0 0 2px #000,0 0 1px #000)}'+
   '.megulit-choice-original .megulit-choice-cn{left:calc(100% + .5em);top:calc(50% + .8em);transform:none}'+
   '.megulit-choice-summary{position:fixed;display:grid;gap:.2em;pointer-events:none;color:white;text-shadow:0 0 3px black,1px 1px 2px black;font:clamp(14px,2.2vh,26px)/1.3 sans-serif}'+
   '.megulit-choice-summary .megulit-choice-cn{position:static;transform:none;white-space:normal;font:inherit}'+
   /* the game cleared its text box for the options: the line MeguLit drew there goes while they are up */
   'body.megulit-choice-covers-line .sentence-window:not(.megulit-island-page),body.megulit-choice-only .sentence-window:not(.megulit-island-page){opacity:0!important;visibility:hidden!important}'+
   'body:is(.megulit-choice-covers-line,.megulit-choice-only) .sentence-window:not(.megulit-island-page),body:is(.megulit-choice-covers-line,.megulit-choice-only) .sentence-window:not(.megulit-island-page) *{pointer-events:none!important}'+
   /* the art-text scan reads the option rows as art text: its copies go while the options are up */
   'body.megulit-choices-up .megulit-art{visibility:hidden!important}';
   if(!st.isConnected)d.head.append(st);}
  /* the option settings of the current preferences, as variables on the layer; the font lists are the line's own (game-style.js) */
  const gameStyle=w.MeguLitGameStyle,num=(v,f)=>Number.isFinite(Number(v))?Number(v):f,cnScale=p=>num(p.choiceCnScale,100)/100;
  function paintStyle(p){if(!layer)return;const s=layer.style,set=(k,v)=>{if(v)s.setProperty(k,v);else s.removeProperty(k);};
   set('--mg-choice-cn-color',/^#[0-9a-f]{6}$/i.test(p.choiceCnColor||'')?p.choiceCnColor:'');set('--mg-choice-cn-font',p.choiceCnFont&&gameStyle?.chineseFonts?.[p.choiceCnFont]||'');
   set('--mg-choice-cn-x',num(p.choiceCnX,0)+'px');set('--mg-choice-cn-y',num(p.choiceCnY,0)+'px');
   set('--mg-choice-ruby-scale',String(num(p.choiceRubyScale,100)/100));set('--mg-choice-ruby-font',p.choiceRubyFont&&(gameStyle?.japaneseFonts?.[p.choiceRubyFont]||(p.choiceRubyFont==='round'?'Meiryo,sans-serif':p.choiceRubyFont==='gothic'?'"MS Gothic",sans-serif':p.choiceRubyFont==='mincho'?'"MS Mincho",serif':''))||'');
   set('--mg-choice-ruby-x',num(p.choiceRubyX,0)+'px');set('--mg-choice-ruby-y',num(p.choiceRubyY,0)+'px');}
  function clear(){d.body.classList.remove('megulit-choice-covers-line','megulit-choices-up');current=null;key='';layoutKey='';translations=[];known.clear();asked.clear();++request;layer?.remove();layer=null;w.__megulitHitRegionsRefresh?.();}
  const rubyOn=()=>b.galPreferences?.()?.furigana!==false;
  /* 2026-12-25 (RPG Maker MZ, a cloud run) the six options of one question came one after another over half a minute. Every new one began
     the list again: the translations on the screen went, those on their way no longer belonged to the list, and at the end the options
     had none. A translation belongs to the option's words: it stays while the question is up, in the language it was asked in. */
  const known=new Map(),asked=new Map();let context='';
  function translate(texts){
   if(current?.studyMenu){
    ++request;
    if(translationOn()||rubyOn())send({type:'choiceTranslations',request,items:texts,studyMenu:current.studyMenu,
     translate:translationOn(),furigana:rubyOn(),options:b.options?.()||{}});
   }else if(translationOn()&&(texts=texts.filter(text=>!known.get(text)?.text)).length){
    asked.set(++request,texts);if(asked.size>12)asked.delete(asked.keys().next().value);
    send({type:'choiceTranslations',request,items:texts,options:b.options?.()||{}});
   }
  }
  // The game's button already supplies one of the tracks (or a third language).
  // Only append missing tracks, preserving the launch order and the original hit area.
  function supplement(node,row){
   const extra=[row?.study,row?.assist].filter(part=>part?.text&&!part.displayed);
   node.replaceChildren();node.hidden=!translationOn()||!extra.length;
   for(const part of extra){
    if(node.childNodes.length)node.append(d.createElement('br'));
    const span=d.createElement('span');span.lang=part.language;
    span.innerHTML=rubyHtml(part.text,rubyOn()?part.ruby:[]);node.append(span);
   }
  }
  /* 2026-12-23 (Tokyo Pandora Gate（东京潘多拉之门）: the question 「どの場所にワープしますか？」 at y 562 went while the options stood at
     y 378-522, the message window was empty) what the options are judged against is the line as drawn. On the game's own place the
     reader's window is only the carrier of the line, with room for readings and the translation around it, far larger than the text:
     there it is the glyphs and the translation's own rows. In the reader's own box it is that box, as before. */
  function lineRects(win){
   const whole=win.getBoundingClientRect();
   if(!d.body.matches('.megulit-placed,.megulit-anchored'))return [whole];
   const out=[...win.querySelectorAll('.sentence-text .char-token')].map(n=>n.getBoundingClientRect());
   for(const cn of win.querySelectorAll('.megulit-cn-output')){const range=d.createRange();range.selectNodeContents(cn);out.push(...range.getClientRects());}
   const drawn=out.filter(r=>r.width>0&&r.height>0);
   return drawn.length?drawn:[whole];
  }
  function coverLine(boxes){
   const win=d.querySelector('.sentence-window:not(.megulit-island-page)'),rects=win?lineRects(win):[];
   const overlap=rects.some(r=>r.width>0&&boxes.some(q=>q.x<r.right&&q.x+q.width>r.left&&q.y<r.bottom&&q.y+q.height>r.top));
   d.body.classList.toggle('megulit-choice-covers-line',!!overlap);
  }
  /* 2026-12-25 (NScripter: a question on y 16, its options on 44 and 72; the last option's translation stood on the question's) a placed
     line with its options right under it has its translation below the last of them, with nothing kept free for theirs (text-place.js
     neighbours): theirs follow the options on their rows. Judged by the game's own rows, whichever translation comes first. */
  function underLine(boxes){
   const win=d.querySelector('.sentence-window:not(.megulit-island-page)');
   if(!win||!boxes.length||!d.body.matches('.megulit-placed,.megulit-anchored'))return null;
   const top=Math.min(...boxes.map(q=>q.y)),first=boxes.filter(q=>q.y<top+q.height/2),tall=Math.min(...boxes.map(q=>q.height));
   const over=[...win.querySelectorAll('.sentence-text .char-token')].map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0&&(r.top+r.bottom)/2<top&&first.some(q=>q.x<r.right&&q.x+q.width>r.left));
   if(!over.length)return null;
   const own=win.querySelector('.megulit-cn-row')?.getBoundingClientRect().height||0;
   const last=over.reduce((a,r)=>r.bottom>a.bottom?r:a);
   return top-last.bottom<Math.max(own,tall)+tall*.5?{x:last.left,y:last.top,width:last.width,height:last.height}:null;
  }
  // The choice scale is relative to the game's caption, not the dialogue font.
  // Keep that size when fitting is off, wrapping or moving the label inside the client.
  function keepSize(cn,game,box,side){
   const left=game.x+4,right=game.x+game.width-4,bottom=game.y+game.height;
   Object.assign(cn.style,{width:'max-content',maxWidth:Math.max(1,right-left)+'px',whiteSpace:'normal',overflowWrap:'anywhere'});
   const r=cn.getBoundingClientRect();
   let x=r.left,y=r.top;
   if(side){
    const after=box.x+box.width+6,before=box.x-r.width-6;
    if(after+r.width<=right||before>=left){
     x=after+r.width<=right?after:before;y=box.y+(box.height-r.height)/2;
    }
   }
   cn.style.marginLeft=(Math.max(left,Math.min(x,right-r.width))-r.left)+'px';
   cn.style.marginTop=(Math.max(game.y,Math.min(y,bottom-r.height))-r.top)+'px';
  }
  function resetFit(cn){
   Object.assign(cn.style,{width:'',maxWidth:'',whiteSpace:'',overflowWrap:'',marginLeft:'',marginTop:''});
  }
  function placeButtons(info,dpr,p){
   const boxes=current.items.map(({box})=>{
    if(!box)return null;
    const map=([x0,y0,x1,y1])=>mapBox({x0,y0,x1,y1},box.sw,box.sh,info,dpr);
    const button=map(box.button),glyphs=box.glyphs.map(map);
    const ink=glyphs.filter(g=>g.width>0&&g.height>0);
    if(!ink.length)return null;
    return {button,glyphs,size:map([0,0,0,box.size]).height,
     left:Math.min(...ink.map(g=>g.x)),right:Math.max(...ink.map(g=>g.x+g.width)),
     top:Math.min(...ink.map(g=>g.y)),bottom:Math.max(...ink.map(g=>g.y+g.height))};
   });
   const rubyScale=.45*num(p.choiceRubyScale,100)/100;
   coverLine(boxes.filter(Boolean).map(box=>box.button));
   current.items.forEach((item,i)=>{
    let node=layer.children[i];
    if(!node){
     node=d.createElement('div');node.className='megulit-choice';
     node.innerHTML='<div class="megulit-choice-jp"></div><div class="megulit-choice-cn"></div>';layer.append(node);
    }
    const box=boxes[i];
    node.style.display=box?'block':'none';
    if(!box)return;
    const {size,left,right,top,bottom,button}=box;
    Object.assign(node.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
    const jp=node.firstElementChild;
    // Only the displayed caption has per-character coordinates in the game.
    const rubyText=current.studyMenu?(item.displayText||item.text):item.displayText&&item.displayText!==item.text?'':item.text;
    if(current.studyMenu){
     delete jp.dataset.text;jp.textContent=rubyText;
     if(rubyOn())for(const note of translations[i]?.displayRuby||[]){
      const ruby=d.createElement('ruby'),rt=d.createElement('rt');
      ruby.dataset.start=note.start;ruby.dataset.end=note.end;rt.textContent=note.reading;
      ruby.append(rt);jp.append(ruby);
     }
    }else if(jp.dataset.text!==rubyText){
     jp.dataset.text=rubyText;jp.textContent=rubyText;
     if(rubyText)Promise.resolve(b.rubyAnnotations?.(rubyText)).then(notes=>{
      if(jp.dataset.text!==rubyText||!jp.isConnected)return;
      for(const note of notes||[]){
       const ruby=d.createElement('ruby'),rt=d.createElement('rt');
       ruby.dataset.start=note.start;ruby.dataset.end=note.end;rt.textContent=note.reading;
       ruby.append(rt);jp.append(ruby);
      }
      if(current)place();
     }).catch(()=>{});
    }
    for(const ruby of jp.children){
     const span=box.glyphs.slice(+ruby.dataset.start,+ruby.dataset.end).filter(g=>g.width>0);
     if(!span.length)continue;
     const first=span[0],row=span.filter(g=>g.y<first.y+first.height&&g.y+g.height>first.y);
     const x=(Math.min(...row.map(g=>g.x))+Math.max(...row.map(g=>g.x+g.width)))/2;
     Object.assign(ruby.style,{position:'absolute',display:'block',left:(x-left)+'px',top:(Math.min(...row.map(g=>g.y))-top)+'px',transform:'translate(-50%,-100%)'});
     Object.assign(ruby.firstChild.style,{display:'block',fontSize:(size*rubyScale)+'px'});
    }
    const cn=node.lastElementChild,translation=translations[i];
    resetFit(cn);
    if(current.studyMenu)supplement(cn,translation);
    else{cn.hidden=!translationOn()||!translation?.text;cn.textContent=translation?.text||'';}
    b.markTranslationSource?.(cn,translation);cn.title=translation?.provider||translation?.source||'';
    const below=boxes.filter(o=>o&&o.top>top&&o.button.x<button.x+button.width&&o.button.x+o.button.width>button.x);
    const limit=Math.min(...below.map(o=>Math.min(o.button.y,o.top-o.size*rubyScale)));
    const desired=size*.7*cnScale(p),offset=num(p.choiceCnY,0);
    const firstY=bottom+2;
    let y=Math.max(firstY,firstY+offset),font=desired;
    if(y+font>limit){
     if(p.translationAutoShrink!==false)font=Math.min(desired,Math.max(size*.55,limit-y));
     if(y+font>limit)y=Math.max(firstY,Math.min(button.y+button.height,limit)-font);
    }
    Object.assign(cn.style,{fontSize:font+'px',lineHeight:'1',top:(y-top)+'px',translate:'var(--mg-choice-cn-x,0px) 0px'});
    if(!cn.hidden&&p.translationAutoShrink===false){
     const {sw,sh}=item.box,game=mapBox({x0:0,y0:0,x1:sw,y1:sh},sw,sh,info,dpr);
     keepSize(cn,game,{x:left,y:top,width:right-left,height:bottom-top},y+font>limit);
    }
   });
   while(layer.children.length>current.items.length)layer.lastElementChild.remove();
   w.__megulitHitRegionsRefresh?.();
  }
  /* choiceTextToGame off (interaction.js): a click on an option's words opens the look-up card at the character under it, as on a line */
  function lookUp(jp){
   jp.addEventListener('click',e=>{
    e.preventDefault();e.stopPropagation();
    const at=[],walk=d.createTreeWalker(jp,4);let text='';
    for(let n;(n=walk.nextNode());)if(!n.parentElement.closest('rt'))for(let i=0;i<n.data.length;){const c=String.fromCodePoint(n.data.codePointAt(i)),r=d.createRange();r.setStart(n,i);r.setEnd(n,i+c.length);at.push(r);text+=c;i+=c.length;}
    let position=-1,near=Infinity;at.forEach((r,i)=>{const b=r.getBoundingClientRect(),x=Math.max(b.left-e.clientX,0,e.clientX-b.right);if(b.width&&x<near){near=x;position=i;}});
    if(position>=0)b.lookupAt?.({text,position,rects:(start,end)=>at.slice(start,end).map(r=>r.getBoundingClientRect()),point:{x:e.clientX,y:e.clientY}});
   });
  }
  function place(){
   if(!current){clear();return;}
   d.body.classList.add('megulit-choices-up');
   if(!layer||!layer.isConnected){layer=d.createElement('div');layer.className='megulit-choice-layer';d.body.append(layer);}
   const info=b.galLayoutInfo?.(),dpr=w.devicePixelRatio||1,p=b.galPreferences?.()||{},nodes=[...layer.children];paintStyle(p);
   if(!!current.buttonGeometry!==layer.classList.contains('megulit-choice-buttons')){
    layer.replaceChildren();nodes.length=0;layer.classList.toggle('megulit-choice-buttons',!!current.buttonGeometry);
   }
   if(current.buttonGeometry){
    placeButtons(info,dpr,p);return;
   }
   if(current.geometryPending){
    d.body.classList.add('megulit-choice-covers-line');
    const summary=nodes[0]?.matches('.megulit-choice-summary')?nodes[0]:d.createElement('div');
    if(!summary.isConnected){summary.className='megulit-choice-summary';layer.replaceChildren(summary);}
    const width=(info?.clientWidth||w.innerWidth*dpr)/dpr;
    summary.style.left=((info?.clientX||0)/dpr+width*.04)+'px';
    summary.style.top=((info?.clientY||0)/dpr+12)+'px';
    summary.style.maxWidth=(width*.92)+'px';
    current.items.forEach((item,i)=>{
     const cn=summary.children[i]||summary.appendChild(d.createElement('span')),row=translations[i];
     cn.className='megulit-choice-cn';cn.hidden=!translationOn()||!row?.text;
     if(current.studyMenu)supplement(cn,row);
     else{
      cn.replaceChildren();
      if(row?.text){
       const src=d.createElement('span'),tr=d.createElement('span');
       src.className='megulit-choice-source';src.textContent=item.text;
       tr.className='megulit-choice-target';tr.textContent=row.text;
       cn.append(src,'　',tr);
      }
     }
     b.markTranslationSource?.(cn,row);
    });
    while(summary.children.length>current.items.length)summary.lastElementChild.remove();
    w.__megulitHitRegionsRefresh?.();return;
   }
   if(nodes[0]?.matches('.megulit-choice-summary')){layer.replaceChildren();nodes.length=0;}
   /* rubyRows' size is set again below: the options are measured at the size the settings give */
   layer.style.removeProperty('--mg-choice-ruby-px');layer.style.removeProperty('--mg-choice-ruby-flat');layer.classList.remove('megulit-choice-ruby-none');
   /* one text size for every option, from the lowest row (OCR boxes differ by a few pixels; CLANNAD drew one option larger) */const low=Math.min(...current.items.map(it=>mapBox(it,current.sw,current.sh,info,dpr).height));
   coverLine(current.items.map(it=>mapBox(it,current.sw,current.sh,info,dpr)));
   /* 2026-12-24 (戦国ランス（战国兰斯）: 18 px options 32 px apart) options the engine places, with no room between them for a translation and
      the next one's reading: all the translations follow their options on the row */
   const boxesNow=current.drawn?current.items.map(it=>mapBox(it,current.sw,current.sh,info,dpr)):[],lowSize=Math.max(10,low*.86);
   const question=underLine(current.items.map(it=>mapBox(it,current.sw,current.sh,info,dpr))),crowded=!!question||boxesNow.some((a,i)=>boxesNow.some((c,j)=>j!==i&&c.y>a.y+a.height/2&&c.x<a.x+a.width&&c.x+c.width>a.x&&c.y-a.y-a.height<Math.max(12,lowSize*.8)*cnScale(p)*1.25+lowSize*.5));
   current.items.forEach((item,i)=>{
    let node=nodes[i];if(!node){node=d.createElement('div');node.className='megulit-choice';node.innerHTML='<div class="megulit-choice-jp"></div><div class="megulit-choice-cn"></div>';layer.append(node);lookUp(node.firstChild);}
    const box=mapBox(item,current.sw,current.sh,info,dpr),size=Math.max(10,low*.86);
    node.style.cssText='left:'+box.x+'px;top:'+box.y+'px;width:'+box.width+'px;height:'+box.height+'px;font-size:'+size+'px;font-family:'+(p.japaneseFont?'"'+String(p.japaneseFont).replace(/"/g,'')+'",':'')+'sans-serif';
    /* an option beside this one, read a pixel or two lower, is not the one under it */const half=(item.y1-item.y0)/2,next=current.items.slice(i+1).find(o=>o.y0>item.y0+half),gap=next?mapBox(next,current.sw,current.sh,info,dpr).y-(box.y+box.height):Infinity;/* an option OCR could not box may sit right under: then the translation stays on the row */node.classList.toggle('megulit-choice-side',crowded||gap<size*.8*1.25*.5||current.unboxed>0&&!next);const prev=current.items.slice(0,i).reverse().find(o=>o.y0<item.y0-half),before=prev?box.y-(mapBox(prev,current.sw,current.sh,info,dpr).y+mapBox(prev,current.sw,current.sh,info,dpr).height):Infinity;node.classList.toggle('megulit-choice-tight',Math.min(gap,before)<size*.3);
    const original=!current.studyMenu&&!!item.displayText&&item.displayText!==item.text;node.classList.toggle('megulit-choice-original',original);
    const jp=node.querySelector('.megulit-choice-jp');
    if(current.studyMenu){delete jp.dataset.text;jp.innerHTML=rubyHtml(item.displayText||item.text,rubyOn()?translations[i]?.displayRuby:[]);}
    else if(jp.dataset.text!==item.text||jp.dataset.doubt!==String(!!item.doubt)){jp.dataset.text=item.text;jp.dataset.doubt=String(!!item.doubt);jp.innerHTML=rubyHtml(item.text,[],original);
     const ask=item.text;/* a letter of it may be read wrong (core/choice-look.cjs): no reading rather than a wrong one */Promise.resolve(item.doubt?[]:b.rubyAnnotations?.(ask)).then(notes=>{if(jp.dataset.text===ask&&Array.isArray(notes)){jp.innerHTML=rubyHtml(ask,notes,original);if(current)place();}}).catch(()=>{});}
    /* 2026-11-13 the drawn text never runs past the game's own row (ファタ: 35 px text over a 168 px row spilled out) */const fit=()=>{/* measured with the furigana at its default size and font: a furigana set larger in 选项 must not shrink the copy off the game glyphs */const st=layer.style,keep=['--mg-choice-ruby-scale','--mg-choice-ruby-font'].map(k=>[k,st.getPropertyValue(k)]);for(const [k] of keep)st.removeProperty(k);const wide=jp.scrollWidth;for(const [k,v] of keep)if(v)st.setProperty(k,v);if(wide>0&&Math.abs(wide-box.width)>box.width*.04)node.style.fontSize=Math.max(10,Math.min(size*1.4,size*box.width/wide))+'px';};/* the invisible copy spans the game's row, so the ruby lands on the game's glyphs */if(original)node.style.fontSize=size+'px';else fit();
    const cn=node.querySelector('.megulit-choice-cn'),row=translations[i];cn.style.fontSize=Math.max(9,Math.max(12,size*.8)*cnScale(p))+'px';if(current.studyMenu)supplement(cn,row);else{cn.textContent=row?.text||'';cn.hidden=!translationOn()||!row?.text||original&&row.text.trim()===item.displayText.trim();}b.markTranslationSource?.(cn,row);cn.title=row?.provider||row?.source||'';
    resetFit(cn);
    /* an option with its own box is laid out by ownRows, at the player's size */
    if(!cn.hidden&&!Array.isArray(item.row)){
     const game=mapBox({x0:0,y0:0,x1:current.sw,y1:current.sh},current.sw,current.sh,info,dpr),right=game.x+game.width-4;
     const side=node.classList.contains('megulit-choice-side');
     if(side&&cn.getBoundingClientRect().right>right){
      let fs=parseFloat(cn.style.fontSize)||12;
      if(p.translationAutoShrink!==false)while(cn.getBoundingClientRect().right>right&&fs>11){fs-=1;cn.style.fontSize=fs+'px';}
      if(cn.getBoundingClientRect().right>right)node.classList.remove('megulit-choice-side');
     }
     if(p.translationAutoShrink===false)keepSize(cn,game,box,side&&!node.classList.contains('megulit-choice-side'));
    }
   });
   ownRows(info,dpr,p);
   rubyRows(info,dpr,p,question);
   onGround(info,dpr,p);
   for(const extra of nodes.slice(current.items.length))extra.remove();
   w.__megulitHitRegionsRefresh?.();
  }
  /* 2026-12-25 (cloud run: the pale yellow translations on a cream wall, hard to read) the line takes the ink the game picked for its box; an
     option read off the picture has none. How bright the picture is right under each translation (shades: 80 x 45 places over the whole
     picture, native/PageLocator.cs) picks a dark ink on a light ground, with the light rim the line's dark ink gets (game-style.js
     shadowFor). A colour the user picked stays and gets the rim that belongs to it. */
  const DARK='#4a2f00',LIGHT_GROUND=150;let shades=null,shadesOf='';
  function onGround(info,dpr,p){
   if(current.shades!==shadesOf){shadesOf=current.shades;try{shades=shadesOf?atob(shadesOf):null;}catch{shades=null;}if(shades?.length!==3600)shades=null;}
   const own=/^#[0-9a-f]{6}$/i.test(p.choiceCnColor||'')?p.choiceCnColor:'',game=mapBox({x0:0,y0:0,x1:current.sw,y1:current.sh},current.sw,current.sh,info,dpr);
   for(const cn of layer.querySelectorAll('.megulit-choice-cn')){
    cn.style.color=cn.style.textShadow=cn.style.webkitTextStroke='';if(!shades||cn.hidden)continue;
    const r=cn.getBoundingClientRect(),cell=(v,from,size,n)=>Math.max(0,Math.min(n-1,Math.floor((v-from)/size*n)));let sum=0,n=0;
    for(let y=cell(r.top,game.y,game.height,45),y1=cell(r.bottom-1,game.y,game.height,45);y<=y1;y++)for(let x=cell(r.left,game.x,game.width,80),x1=cell(r.right-1,game.x,game.width,80);x<=x1;x++){sum+=shades.charCodeAt(y*80+x);n++;}
    if(!(sum/n>LIGHT_GROUND))continue;
    /* 2026-12-25 (cloud run: it still looked pale) the rim eats into strokes one pixel wide: they are drawn a little heavier */
    if(w.MeguLitProfile?.get?.('page.rowsAsTyped',false)===true)cn.style.webkitTextStroke='.035em '+(own||DARK);
    if(!own)cn.style.color=DARK;cn.style.textShadow=gameStyle?.shadowFor?.(own||DARK,'outline')||'0 0 2px #fff,0 0 1px #fff';
   }
  }
  /* 2026-12-22 (Tokyo Pandora Gate（东京潘多拉之门）, RPG Maker MV: options on 36 px rows of 32 px glyphs) options that come with their own
     box (the row the game lets the player pick) keep their translations in that box: under the option when the box has the room, else
     after it on its row. When no option's box holds its translation, all of them go beside the options' column, each on its own row, on
     the side of the game with more room, inside the game. Guessed from the glyphs alone, the first option's translation was shrunk to
     11 px between the rows and the last one fell under the game's choice window. The size stays the player's: 译文自动缩小 off keeps it. */
  /* 2026-12-23 (Tokyo Pandora Gate（东京潘多拉之门）: four options of 32 px glyphs on 36 px rows, drawn in place at the game's size; a
     reading of half that size was printed over the option above and over its own glyphs, 「に」 showed under the first option) options
     that come with their own rows are drawn on the game's glyph places, so a reading takes the room the game left: from the ink of the
     option above to the ink of its own glyphs (a glyph's box has a little room over and under its ink), at one size for the whole
     list; under 6 px no option gets one, but right under their line (question) 4 px will do: 6 px, half a pixel over either edge. draw.placedRubyFit, as for the rows of a line (gal.js).
     question: the row of the line right above the first option, for options that follow their line (underLine).
     `drawn`: the engine said where the option's glyphs are, not OCR (AliceSoft, core/alice-draw.cjs): the same, without a row.
     2026-12-26 (#2203): so for boxes OCR read: their upper edge is the ink's, and the readings lay on the upper half of the kanji. */
  function rubyRows(info,dpr,p,question){
   const nodes=[...layer.children].slice(0,current.items.length),jps=nodes.map(n=>n.querySelector('.megulit-choice-jp'));
   for(const jp of jps)jp?.style.removeProperty('--mg-choice-ruby-fit-y');
   if(w.MeguLitProfile?.get?.('draw.placedRubyFit',false)!==true)return;
   const boxes=current.items.map(it=>mapBox(it,current.sw,current.sh,info,dpr)),own=num(p.choiceRubyY,0);
   let size=Infinity,room=Infinity;
   const bands=jps.map((jp,i)=>{const rts=jp?[...jp.querySelectorAll('rt')]:[];if(!rts.length)return null;
    const box=boxes[i],ink=box.height*.06,low=box.y+ink;
    let above=question?question.y+question.height*.94:-Infinity;boxes.forEach((q,j)=>{if(j!==i&&q.y+q.height<=box.y+box.height/2&&q.x<box.x+box.width&&q.x+q.width>box.x)above=Math.max(above,q.y+q.height-ink);});
    size=Math.min(size,...rts.map(rt=>parseFloat(getComputedStyle(rt).fontSize)||Infinity));room=Math.min(room,low-above-1);
    return {jp,rts,low};});
   if(!bands.some(Boolean))return;
   const wanted=size,over=question&&room<6&&room>=4&&size>=6?(5-room)/2:0;size=over?6:Math.min(size,room);
   if(size<6){layer.classList.add('megulit-choice-ruby-none');return;}
   /* 2026-12-25 (NScripter, 26 px glyphs on 28 px rows, nobody calibrated it: 6 px readings that nobody can read) as the readings of a line do
      (gal.js RUBY_FLAT): in little room a reading stays as wide as it can and is set flatter */
   const tall=size,want=wanted,share=tall/want,flat=share<1&&w.MeguLitProfile?.get?.('page.rowsAsTyped',false)===true;
   if(flat){size=share<.7?Math.max(Math.min(want,8),want*share/.7):want;layer.style.setProperty('--mg-choice-ruby-flat','scaleY('+tall/size+')');
    for(const band of bands)for(const rt of band?.rts||[])if(!rt.firstElementChild){const s=d.createElement('span');s.append(...rt.childNodes);rt.append(s);}}
   layer.style.setProperty('--mg-choice-ruby-px',size+'px');
   /* a reading's row box is taller than its font: the font's own box is in the middle of it */
   for(const band of bands)if(band){const bottom=Math.max(...band.rts.map(rt=>{const r=rt.getBoundingClientRect();return (r.top+r.bottom+tall)/2;}))-own,low=band.low+over;
    if(bottom>low)band.jp.style.setProperty('--mg-choice-ruby-fit-y',(low-bottom)+'px');}
  }
  function ownRows(info,dpr,p){
   const nodes=[...layer.children].slice(0,current.items.length);
   if(!nodes.length)return;
   const own=current.items.every(i=>Array.isArray(i.row)),rows=current.items.map(i=>mapBox(own?{x0:i.row[0],y0:i.row[1],x1:i.row[2],y1:i.row[3]}:i,current.sw,current.sh,info,dpr));
   const beside=rows.some((a,i)=>rows.some((c,j)=>j<i&&a.y<c.y+c.height/2&&c.y<a.y+a.height/2));
   if(!own&&!beside)return;
   const game=mapBox({x0:0,y0:0,x1:current.sw,y1:current.sh},current.sw,current.sh,info,dpr);
   const shown=nodes.map(n=>n.querySelector('.megulit-choice-cn')).map(cn=>cn&&!cn.hidden?cn:null);
   /* options side by side on buttons whose shape gave no box (hexagons): only a translation that lies on the other option or on its translation is moved */
   if(!own){const at=shown.map(cn=>cn&&cn.getBoundingClientRect()),hits=(a,c)=>a.x<c.x+c.width&&c.x<a.x+a.width&&a.y<c.y+c.height&&c.y<a.y+a.height;
    if(at.some((a,i)=>a&&(rows.some((r,j)=>j!==i&&hits(a,r))||at.some((c,j)=>c&&j<i&&hits(a,c)))))besideRows(nodes,rows,shown,p,game,info,dpr,()=>false);return;}
   for(const [i,n] of nodes.entries()){n.classList.remove('megulit-choice-side','megulit-choice-beside');if(shown[i])Object.assign(shown[i].style,{left:'',top:'',transform:'',width:'',maxWidth:'',whiteSpace:'',lineHeight:''});}
   const fits=side=>nodes.every((n,i)=>{const cn=shown[i];if(!cn)return true;n.classList.toggle('megulit-choice-side',side);const r=cn.getBoundingClientRect(),row=rows[i];
    return r.left>=row.x-1&&r.right<=row.x+row.width+1&&r.top>=row.y-1&&r.bottom<=row.y+row.height+1;});
   if(fits(false)||underRows(nodes,rows,shown,p)||fits(true))return;
   if(beside){besideRows(nodes,rows,shown,p,game,info,dpr,fits);return;}
   for(const n of nodes)n.classList.remove('megulit-choice-side');
   const x0=Math.min(...rows.map(r=>r.x)),x1=Math.max(...rows.map(r=>r.x+r.width)),before=x0-game.x,after=game.x+game.width-x1,left=before>after,room=Math.max(1,(left?before:after)-12);
   nodes.forEach((n,i)=>{const cn=shown[i];if(!cn)return;n.classList.add('megulit-choice-beside');const box=n.getBoundingClientRect(),row=rows[i];
    Object.assign(cn.style,{width:'max-content',maxWidth:room+'px',whiteSpace:'normal',transform:'none'});const r=cn.getBoundingClientRect();
    const x=left?x0-8-r.width:x1+8,y=Math.max(game.y,Math.min(game.y+game.height-r.height,row.y+(row.height-r.height)/2));
    Object.assign(cn.style,{left:(x-box.left)+'px',top:(y-box.top)+'px'});});
  }
  /* 2026-12-25 (a confirmation with two buttons side by side: はい, いいえ; the first translation stood between the buttons, the second on the
     line under them) buttons on one row have no free column beside them: the translations go after their option inside the button, else
     under all the buttons, else over them, at one size, off every other line on the game's picture (texts). */
  function besideRows(nodes,rows,shown,p,game,info,dpr,fits){
   const others=current.texts.map(([x0,y0,x1,y1])=>mapBox({x0,y0,x1,y1},current.sw,current.sh,info,dpr)).concat(rows);
   const own=Math.min(...shown.filter(Boolean).map(cn=>parseFloat(getComputedStyle(cn).fontSize)||12)),least=p.translationAutoShrink===false?own:Math.min(own,12);
   const put=(size,over)=>{const at=[];
    nodes.forEach((n,i)=>{const cn=shown[i];n.classList.remove('megulit-choice-side');if(!cn)return;const row=rows[i],box=n.getBoundingClientRect();
     Object.assign(cn.style,{fontSize:size+'px',lineHeight:'1.1',width:'max-content',maxWidth:'none',whiteSpace:'nowrap',transform:'none'});const r=cn.getBoundingClientRect();
     const x=row.x+(row.width-r.width)/2,y=over?row.y-r.height-1:row.y+row.height+1;Object.assign(cn.style,{left:(x-box.left)+'px',top:(y-box.top)+'px'});at.push({x,y,width:r.width,height:r.height});});
    const hits=(a,c)=>a.x<c.x+c.width&&c.x<a.x+a.width&&a.y<c.y+c.height&&c.y<a.y+a.height;
    return at.every((a,i)=>a.x>=game.x&&a.x+a.width<=game.x+game.width&&a.y>=game.y&&a.y+a.height<=game.y+game.height&&!others.some(o=>hits(a,o))&&!at.some((c,j)=>j<i&&hits(a,c)));};
   const plain=size=>{for(const cn of shown)if(cn)Object.assign(cn.style,{fontSize:size+'px',left:'',top:'',transform:'',width:'',maxWidth:'',whiteSpace:'',lineHeight:''});};
   for(let size=own;size>=least;size-=1){if(put(size,false)||put(size,true))return;plain(size);if(fits(true))return;}
   put(least,false);
  }
  /* 2026-12-23 (レイジングループ（人狼村之谜）: 122 px buttons round 48 px text) a button with room under its text, though not for the
     translation at the player's size: 译文自动缩小 makes all of them one smaller size that stays in the button, off its frame. A glyph box
     taller than its font has blank under the ink, which counts as room. */
  function underRows(nodes,rows,shown,p){
   if(p.translationAutoShrink===false||!shown.some(Boolean))return false;
   let size=Infinity;const blank=n=>Math.max(0,(n.getBoundingClientRect().height-(parseFloat(getComputedStyle(n).fontSize)||0))*.4);
   for(const n of nodes)n.classList.remove('megulit-choice-side');
   nodes.forEach((n,i)=>{const cn=shown[i];if(!cn)return;
    const own=parseFloat(getComputedStyle(cn).fontSize)||0,wide=cn.getBoundingClientRect().width,row=rows[i],frame=row.height*.13;
    size=Math.min(size,own,(row.y+row.height-frame-n.getBoundingClientRect().bottom+blank(n))/1.1,own*(row.width-frame*2)/Math.max(1,wide));});
   if(!(size>=12))return false;
   nodes.forEach((n,i)=>{if(shown[i])Object.assign(shown[i].style,{fontSize:size+'px',top:'calc(100% - '+blank(n)+'px)',lineHeight:'1.1'});});
   return true;
  }
  function accept(value,refresh=false){
   const geometryPending=value?.geometryPending===true;
   const buttonGeometry=value?.buttonGeometry===true;
   if(!Array.isArray(value?.items)||(!geometryPending&&!buttonGeometry&&!(value.sw>0&&value.sh>0))){clear();return;}
   const items=value.items.filter(i=>typeof i?.text==='string'&&i.text&&(buttonGeometry||geometryPending||i.x1>i.x0&&i.y1>i.y0)).slice(0,12);if(!items.length){clear();return;}
   const {studyMenu,languages}=value,drawn=value.drawn===true;
   const nextKey=JSON.stringify([translationOn(),studyMenu?languages:b.translationTarget?.(),studyMenu,rubyOn(),...items.map(i=>[i.text,i.displayText,i.choiceGroup,i.target,...(i.doubt?[true]:[])])]);
   const next={items,studyMenu,languages,geometryPending,buttonGeometry,drawn,texts:Array.isArray(value.texts)?value.texts:[],shades:typeof value.shades==='string'?value.shades:'',sw:value.sw,sh:value.sh,unboxed:Number(value.unboxed)||0};
   const geometry=JSON.stringify(next);
   if(!refresh&&nextKey===key&&geometry===layoutKey)return;
   layoutKey=geometry;current=next;
   if(nextKey!==key){key=nextKey;
    const now=JSON.stringify([b.translationTarget?.(),studyMenu]);if(now!==context){context=now;known.clear();asked.clear();}
    translations=studyMenu?[]:items.map(i=>translationOn()?known.get(i.text):undefined);translate(items.map(i=>i.text));}
   place();
  }
  b.deliverChoiceTranslations=(id,result)=>{
   if(current&&!current.studyMenu&&asked.has(id)&&!result?.studyMenu){
    const texts=asked.get(id);
    if(!translationOn()||result?.rows?.length!==texts.length||b.acceptTranslationTarget?.(result)===false)return;
    texts.forEach((text,i)=>{if(result.rows[i]?.text||!known.has(text)&&result.rows[i])known.set(text,result.rows[i]);});
    translations=current.items.map(i=>known.get(i.text));place();return;
   }
   if(id!==request||!current||result?.rows?.length!==current.items.length)return;
   if(current.studyMenu){
    if(result.studyMenu!==current.studyMenu||result.languages?.join()!==current.languages?.join())return;
   }else if(result.studyMenu||b.acceptTranslationTarget?.(result)===false)return;
   translations=result.rows.map((row,i)=>row||translations[i]);place();
  };
  const previous=b.galStatus;
  b.galStatus=m=>{previous?.(m);if(!m||typeof m!=='object')return;
   if(m.type==='gameClosed'||m.bound===false||m.hookSource===null&&!m.hookChoices){clear();return;}
   if(Object.prototype.hasOwnProperty.call(m,'hookChoices')){if(m.hookChoices?.items?.length)b.textPlaceTurnOver?.();accept(m.hookChoices);}};
  /* E407 diagnostics for lines drawn off the game's text (女装山脈: the replacement sat half a line above the original,
     which was not hidden): once per line, after it settles, log where the Japanese was drawn, the ruby room above it,
     the game's own ruby in the line and the hide check state, to reader-host.log. */
  let lineTimer=0,lastLine='',checkState='';
  function lineDiagnostic(text){
   const win=[...d.querySelectorAll('.sentence-window')].find(n=>!n.classList.contains('megulit-island-page')),jp=win?.querySelector('.sentence-text');if(!jp)return;
   const cs=getComputedStyle(jp),first=jp.querySelector('.char-token:not([data-megulit-leading-space])')?.getBoundingClientRect(),box=jp.getBoundingClientRect(),root=getComputedStyle(d.documentElement),info=b.galLayoutInfo?.()||{},dpr=w.devicePixelRatio||1,p=b.galPreferences?.()||{};
   const gameRuby=b.gameRuby&&typeof b.gameRuby==='object'?Object.keys(b.gameRuby).filter(k=>text.includes(k)):[];
   const cn=win.querySelector('.megulit-cn-output'),cr=cn?.getBoundingClientRect();
   send({type:'layoutDiagnostic',chars:[...text].length,furigana:jp.classList.contains('megulit-furigana'),rubyNodes:jp.querySelectorAll('[data-megulit-reading]').length,gameRuby:gameRuby.join(',').slice(0,200),
    ...(cr?.width?{translationSizeSetting:p.translationSize,translationBasePx:parseFloat(root.getPropertyValue('--megulit-gal-cn-size')),
     translationFontPx:parseFloat(getComputedStyle(cn).fontSize),translationWidthPx:Math.round(cr.width),translationBottomPx:Math.round(cr.bottom),translationState:cn.dataset.state}:{}),
    lineHeight:parseFloat(cs.lineHeight)||0,paddingTop:parseFloat(cs.paddingTop)||0,marginBottom:parseFloat(cs.marginBottom)||0,fontSize:parseFloat(cs.fontSize)||0,
    textTop:Math.round(box.top*10)/10,firstGlyphTop:first?Math.round(first.top*10)/10:-1,firstGlyphHeight:first?Math.round(first.height*10)/10:-1,
    textWidth:Math.round(box.width),settingWidth:p.width,firstGlyphLeft:first?Math.round(first.left):-1,
    engineRowBreaks:jp.querySelectorAll('br.megulit-row-br').length,estimatedPlacement:b.textPlaceStatus?.().line?.approx===true,
    readerY:parseFloat(root.getPropertyValue('--megulit-reader-y'))||0,readerYGame:Number.isFinite(info.readerY)?info.readerY/dpr:-1,clientY:Number.isFinite(info.clientY)?info.clientY/dpr:-1,
    rubyLift:parseFloat(jp.querySelector('[data-megulit-reading]')?.style.getPropertyValue('--megulit-ruby-lift'))||0,settingY:Number(p.y)||0,settingLineHeight:Number(p.lineHeight)||0,
    hideCheck:checkState,readMarked:d.body.classList.contains('megulit-line-read'),text:text.slice(0,60)});
  }
  const statusBefore=b.galStatus;
  b.galStatus=m=>{statusBefore?.(m);if(!m||typeof m!=='object')return;if(typeof m.hookCheckState==='string')checkState=m.hookCheckState;
   if(m.type==='gameClosed'||m.bound===false||m.hookSource===null){clearTimeout(lineTimer);lastLine='';return;}
   if(typeof m.hookSource==='string'&&m.hookSource.trim()&&m.hookSource!==lastLine){
    lastLine=m.hookSource;checkState='';clearTimeout(lineTimer);
    const text=m.hookSource;
    function measure(){
     if(lastLine!==text)return;
     // A moving frame has transient coordinates. Keep the measurement off the drag path.
     if(d.querySelector('.megulit-cover-frame[data-dragging]')){lineTimer=setTimeout(measure,200);return;}
     lineDiagnostic(text);
    }
    lineTimer=setTimeout(measure,2500);
   }
  };
  w.addEventListener('resize',()=>{if(current)place();});
  /* a changed option setting (Alt+T 外观 → 选项, a work's saved settings) repaints the options that are up */
  for(const name of ['applyGalPreferences','restoreGalSettings','previewGalPosition']){const before=b[name];if(typeof before!=='function')continue;b[name]=function(...args){const out=before.apply(this,args);if(current)place();return out;};}
  b.choiceOverlay={accept,clear,rubyHtml,refresh:()=>{if(current)accept(current,true);},active:()=>!!current};
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={rubyHtml,mapBox,install};
 if(root&&root.document)install(root);
})(typeof window!=='undefined'?window:null);
