// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Text architecture ③, web path (docs/text-architecture.md). Games that run in their own Chromium (NW.js, Electron:
   TyranoScript, WebGAL, Monogatari, ink web, any DOM-text engine) lay out their dialogue as HTML text. MeguLit starts
   such a game with Chromium's remote debugging switch on a free loopback port and attaches over the DevTools protocol:
     - a page script (PAGE_SCRIPT, added for every new document as well) finds the message layer: the known message
       containers of the common engines first, otherwise the smallest visible element whose text is the current hook
       line (MeguLit sends it with want());
     - while MeguLit asks for it, that element's text is drawn transparent by one style rule (color /
       -webkit-text-fill-color transparent, no shadow or stroke): layout, wrapping, typewriter and click wait stay the
       game's own; nothing in the game's files, storage or saves is written;
     - after every change (typewriter included) each character's box is read with Range.getClientRects, converted from
       CSS pixels to client pixels (devicePixelRatio, transforms included by the browser) and reported as one
       ToMe_CHARS record (core/text-paths.cjs); hidden=1 only when the computed colour of every text node of the line is
       transparent at that moment.
   Canvas engines (RenJS / Phaser, PixiJS text) draw no DOM text: the page script reports "canvas" and this path stays
   off for them. Nothing here starts the game; services/bridge.cjs adds launchArgs() when the path is allowed. */
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),http=require('node:http');
const {formatChars}=require('./text-paths.cjs');
/* engine-draw: the RPG Maker MV/MZ reader (engine layer) rides along with the DOM page script */
const {evaluate}=require('./cdp-report.cjs');
const {RPGM_SCRIPT}=require('./text-paths-rpgm.cjs');

/* ---- which games: a Chromium shell next to the program (generic, any web engine) ---------------------------------- */
function chromiumShell(exe){const dir=path.dirname(String(exe||''));let names;try{names=fs.readdirSync(dir).map(n=>n.toLowerCase());}catch{return null;}
 const has=n=>names.includes(n);
 if(has('icudtl.dat')){
  if(has('nw.dll')||has('package.nw')||has('nw_elf.dll'))return 'nwjs';
  try{const res=fs.readdirSync(path.join(dir,'resources')).map(n=>n.toLowerCase());if(res.includes('app.asar')||res.includes('app'))return 'electron';}catch{}
 }
 return require('./nw-runtime.cjs').legacyNw(exe)?'nwjs':null;}
function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.unref();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>resolve(port));});});}
/* Chromium switches only: the game's own command line and package are not changed. */
function launchArgs(port){return ['--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1','--remote-allow-origins=http://127.0.0.1:'+port];}

/* ---- the page side --------------------------------------------------------------------------------------------------
   Runs in the game's page. Exposes window.__megulitText {hide(on), want(text), scan()} and reports through the CDP
   binding __megulitReport (JSON strings). Kept dependency-free and defensive: any failure leaves the page as it was. */
const PAGE_SCRIPT=String.raw`(function(){
 if(window.__megulitText)return;
 var KNOWN=['.message_inner','.tyrano_base .message_inner','#tyrano_base .message_inner','[data-content="dialog"]','text-box [data-content="text"]','#textBoxMain','[class*="TextBox_main"]','[class*="textbox_main"]','#story p:last-of-type','.story p:last-of-type','#dialogue','.dialogue-text','.textbox .text','#message','.message-text'];
 var S={done:true,on:false,wanted:'',el:null,line:0,last:'',live:false,first:null,timer:0,style:null,canvas:false,cfg:{roles:false,uiHide:false},ui:0,uiKey:{}};
 function send(o){try{window.__megulitReport(JSON.stringify(o));}catch(e){}}
 function norm(s){return String(s||'').replace(/[\s　]+/g,'');}
 function kag(){var k=window.TYRANO&&window.TYRANO.kag;return k&&k.stat&&typeof k.getMessageInnerLayer==='function'?k:null;}
 function connected(el){return !!(el&&(typeof el.isConnected==='boolean'?el.isConnected:document.documentElement.contains(el)));}
 function tyrano(el){return !!(kag()||el&&el.closest('.tyrano_base,#tyrano_base'));}
 function painted(el){try{for(var p=el;p;p=p.parentElement){var cs=getComputedStyle(p);if(cs.visibility==='hidden'||cs.visibility==='collapse'||cs.display==='none'||+cs.opacity===0)return false;}return true;}catch(e){return false;}}
 function visible(el){try{var r=el.getBoundingClientRect();return r.width>=4&&r.height>=4&&painted(el);}catch(e){return false;}}
 var UI_TEXT='.chara_name_area,.glink_button,.tyrano_button_text,[data-event-tag="glink"],[data-event-tag="link"]';
 function nameAreas(){try{var k=kag(),ns=k&&k.chara&&typeof k.chara.getCharaNameArea==='function'&&k.chara.getCharaNameArea();return ns?Array.prototype.slice.call(ns).slice(0,40):[];}catch(e){return [];}}
 function walker(el,body){var names=body?nameAreas():[];return document.createTreeWalker(el,NodeFilter.SHOW_TEXT,{acceptNode:function(n){var p=n.parentElement;if(!p||p.closest('rt,rp,script,style,.megulit-zh'))return 2;
  if(tyrano(p)){if(p.closest('.stroke,.dummy')&&p.closest('.char'))return 2;if(body&&(p.closest(UI_TEXT)||names.some(function(a){return a&&a.contains(p);})))return 2;}return 1;}});}
 function textOf(el,body){var out='',w=walker(el,body!==false);for(var n;(n=w.nextNode());)out+=n.data;return out;}
 function firstOf(el){var w=walker(el,true),n;while((n=w.nextNode()))if(norm(n.data))return n;return null;}
 function menuOpen(){var k=kag();if(!k||!k.layer||typeof k.layer.getMenuLayer!=='function')return false;try{var j=k.layer.getMenuLayer(),m=j&&(typeof j.get==='function'?j.get(0):j[0]);return !!(connected(m)&&m.children.length&&visible(m));}catch(e){return true;}}
 function pick(){
  var k=kag();if(k){if(menuOpen())return null;try{var own=k.getMessageInnerLayer(),el=own&&(typeof own.get==='function'?own.get(0):own[0]);return connected(el)&&visible(el)&&norm(textOf(el))?el:null;}catch(e){return null;}}
  for(var i=0;i<KNOWN.length;i++){var list;try{list=document.querySelectorAll(KNOWN[i]);}catch(e){continue;}for(var j=list.length-1;j>=0;j--){var el=list[j];if(visible(el)&&norm(textOf(el)))return el;}}
  var want=norm(S.wanted);if(want.length<2)return null;
  var best=null,bestLen=1e9,all=document.body?document.body.getElementsByTagName('*'):[];
  for(var k=0;k<all.length&&k<20000;k++){var e=all[k];if(/^(SCRIPT|STYLE|RT|RP|HTML|BODY)$/.test(e.tagName))continue;var t=norm(e.textContent);if(t.length<want.length||t.length>=bestLen)continue;
   if(t.indexOf(want)>=0||want.indexOf(t)===0&&t.length>=Math.min(want.length,4)){var tt=norm(textOf(e));if((tt.indexOf(want)>=0||want.indexOf(tt)===0)&&visible(e)){best=e;bestLen=t.length;}}}
  return best;}
 function ensureStyle(){if(connected(S.style))return;S.style=document.createElement('style');S.style.setAttribute('data-megulit','hide');
  S.style.textContent='[data-megulit-hide],[data-megulit-hide] *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;-webkit-text-stroke-color:transparent!important;text-decoration-color:transparent!important;caret-color:transparent!important}';
  (document.head||document.documentElement).appendChild(S.style);}
 /* draw.webUiHide (core/web-ui-text.cjs): while the original is hidden, the engine's name areas and choice buttons draw their text
    transparent too, from the moment they exist (one rule on a flag of <html>, no scan in between); the buttons, their pictures and
    their clicks stay the game's. The reader draws the text in place from the reported character boxes. */
 var CHOICES='.glink_button,[data-event-tag="glink"],[data-event-tag="link"]';
 var UI_HIDE='.chara_name_area,'+CHOICES;
 function uiHiding(){return S.on&&S.cfg.roles&&S.cfg.uiHide;}
 /* the name area only with the user's 名字牌也换成 MeguLit 的字 (core/name-plate.cjs: cfg.names); the glink choices with draw.webUiHide alone */
 function uiNames(){return S.on&&S.cfg.roles&&S.cfg.names===true;}
 function v4(){var k=kag();return k&&k.version>=400&&k.version<500;}
 function uiAttr(q){return q==='.chara_name_area'?'data-megulit-uinames':q.indexOf('[data-event-tag')===0?'data-megulit-uihide-v4':'data-megulit-uihide';}
 function uiStyle(){var h=document.documentElement;if(h&&h.hasAttribute){if(uiHiding()&&v4())h.setAttribute('data-megulit-uihide-v4','');else if(h.hasAttribute('data-megulit-uihide-v4'))h.removeAttribute('data-megulit-uihide-v4');}
  if(h&&h.hasAttribute&&!uiNames()&&h.hasAttribute('data-megulit-uinames'))h.removeAttribute('data-megulit-uinames');if(!uiHiding()&&h&&h.hasAttribute&&h.hasAttribute('data-megulit-uihide'))h.removeAttribute('data-megulit-uihide');
  if(!uiHiding()&&!uiNames())return;ensureStyle();if(S.style.textContent.indexOf('data-megulit-uihide')<0)S.style.textContent+=UI_HIDE.split(',').map(function(q){return 'html['+uiAttr(q)+'] '+q+',html['+uiAttr(q)+'] '+q+' *';}).join(',')+'{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;-webkit-text-stroke-color:transparent!important;text-decoration-color:transparent!important}';
  if(h){if(uiHiding())h.setAttribute('data-megulit-uihide','');if(uiNames())h.setAttribute('data-megulit-uinames','');}}
 function mixed(el){return tyrano(el)&&(!!el.querySelector(UI_TEXT)||nameAreas().some(function(a){return a&&el.contains(a);}));}
 /* cfg.stay (hide.webMarkStays, 2026-12-23: a new TyranoScript sentence showed the game's own text for one or two frames): the mark
    came off when the message emptied between two sentences, and the next one was marked by the scan 40 ms after its first
    character. With it the mark stays where the dialogue is drawn while the original is hidden: on the engine's message layer when
    the engine names it (from before the first sentence), else on the element the last line stood in. Text that arrives there is
    hidden in the task that inserts it; what may not be hidden there (a name area, a button) is released by the next scan as before. */
 function standing(){if(!S.cfg.stay||!S.on)return null;var k=kag();if(k){if(menuOpen())return null;try{var own=k.getMessageInnerLayer(),el=own&&(typeof own.get==='function'?own.get(0):own[0]);return connected(el)?el:null;}catch(e){return null;}}return connected(S.held)?S.held:null;}
 function apply(){uiStyle();if(S.el)S.held=S.el;var t=S.el||standing(),can=S.on&&t&&(!mixed(t)||uiHiding()&&(uiNames()||!nameAreas().concat(Array.prototype.slice.call(t.querySelectorAll('.chara_name_area'))).some(function(a){return a&&t.contains(a);})))&&textOf(t).length<=4000,old=document.querySelectorAll('[data-megulit-hide]');for(var i=0;i<old.length;i++)if(old[i]!==t||!can)old[i].removeAttribute('data-megulit-hide');
  if(can){ensureStyle();t.setAttribute('data-megulit-hide','');}}
 function transparent(c){var m=/rgba?\(([^)]*)\)/.exec(c||'');if(!m)return c==='transparent';var p=m[1].split(/[ ,\/]+/).filter(Boolean);return p.length>=4&&+p[3]===0;}
 function fits(m){if(!m||!m.rects.length||m.text.length>4000||m.rects.length>4000)return false;
  // Chromium 41 has codePointAt but no Array.from. Count supplementary characters once.
  var count=0;
  for(var i=0;i<m.text.length;i++){var cp=m.text.codePointAt(i);if(cp===10)continue;
   if(cp>=0xd800&&cp<=0xdfff)return false;if(cp>0xffff)i++;count++;}
  return count===m.rects.length;}
 function measure(el,body){
  if(!connected(el))return null;var dpr=window.devicePixelRatio||1,rects=[],text='',hidden=body?S.on&&el.hasAttribute('data-megulit-hide'):el.hasAttribute('data-megulit-logrow')||uiHiding()&&!!el.closest(CHOICES)||uiNames()&&!!el.closest('.chara_name_area'),prevTop=null,em=0,w=walker(el,body);
  for(var n;(n=w.nextNode());){var p=n.parentElement,cs=getComputedStyle(p);if(!painted(p))continue;
   if(hidden&&!(transparent(cs.color)&&transparent(cs.webkitTextFillColor||cs.color)||transparent(cs.webkitTextFillColor)))hidden=false;
   var d=n.data;for(var i=0;i<d.length;){var cp=d.codePointAt(i),len=cp>0xffff?2:1,ch=d.substr(i,len);
    if(!/[\s　​﻿]/.test(ch)){var r=document.createRange();r.setStart(n,i);r.setEnd(n,i+len);var b=r.getClientRects();
     if(b.length&&b[0].width>0&&b[0].height>0){var q=b[0];if(!em)em=(parseFloat(cs.fontSize)||0)*dpr;if(prevTop!==null&&Math.abs(q.top-prevTop)>q.height/2)text+='\n';prevTop=q.top;text+=ch;rects.push([q.left*dpr,q.top*dpr,q.width*dpr,q.height*dpr]);}}
    i+=len;}}
  return {rects:rects,text:text,hidden:hidden&&rects.length>0,sw:innerWidth*dpr,sh:innerHeight*dpr,em:em,color:gameColor(el,body),look:body?S.look:''};}
 /* The colour the game gives this line (read / unread colours), also while MeguLit hides it: the hide rule is lifted for one
    synchronous style read (nothing is painted in between) and put back. The first visible text node speaks for the line.
    2026-12-22 a name or a choice is read with the walk it is measured with (the dialogue's walk leaves their text out), and their
    rule hangs on the page root (data-megulit-uihide*, data-megulit-uinames): lifted the same way.
    A colour transition (塩味の夢の中（在咸味的梦中）'s choice buttons: transition all .4s) would give the read its start, transparent: the
    page's transitions are off for the read (data-megulit-still), and the hidden style is settled again before they come back, so
    none starts.
    A glyph whose fill is transparent and only its text-shadow shows (塩味の夢の中's choice buttons on hover: color:transparent,
    text-shadow #ff859d) looks the shadow's colour; that is the colour the player sees. */
 function hex(c){var m=/rgba?\(([^)]*)\)/.exec(c||'');if(!m)return '';var p=m[1].split(/[ ,\/]+/).filter(Boolean);if(p.length<3||p.length>=4&&+p[3]===0)return '';var s='';for(var i=0;i<3;i++){var v=Math.max(0,Math.min(255,Math.round(+p[i])));if(!(v>=0))return '';s+=(v<16?'0':'')+v.toString(16);}return s;}
 /* cfg.look (draw.webLook, 2026-12-24, 塩味の夢の中: pink letters with a pale shadow came back with a black outline): the outline and the
    shadows of the same text node, in shares of its font size: s:<width>:<rrggbbaa> and h:<x>:<y>:<blur>:<rrggbbaa>, 'none' = bare letters */
 function hexa(c){var a=/rgba?\(([^)]*)\)/.exec(c||''),h=hex(c);if(!h||!a)return '';var p=a[1].split(/[ ,\/]+/).filter(Boolean),v=p.length>=4?Math.max(0,Math.min(255,Math.round(+p[3]*255))):255;return h+(v<16?'0':'')+v.toString(16);}
 function lookOf(cs){var em=parseFloat(cs.fontSize)||0,out=[],w=parseFloat(cs.webkitTextStrokeWidth)||0,k,re=/(rgba?\([^)]*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/g,m,n=function(v){return Math.round(v/em*1000)/1000;};if(!(em>0))return '';
  if(w>0&&(k=hexa(cs.webkitTextStrokeColor)))out.push('s:'+n(w)+':'+k);
  while((m=re.exec(cs.textShadow||''))&&out.length<16)if((k=hexa(m[1])))out.push('h:'+n(+m[2])+':'+n(+m[3])+':'+n(+m[4])+':'+k);
  return out.join(';')||'none';}
 function gameColor(el,body){S.look='';var on=el.hasAttribute('data-megulit-hide'),h=document.documentElement,root=['data-megulit-uihide','data-megulit-uihide-v4','data-megulit-uinames'].filter(function(a){return h.hasAttribute(a);}),c='';
  if(on||root.length){ensureStyle();var st=S.style;if(st.textContent.indexOf('data-megulit-still')<0)st.textContent+='html[data-megulit-still] *{transition:none!important}';h.setAttribute('data-megulit-still','');}
  try{if(on)el.removeAttribute('data-megulit-hide');root.forEach(function(a){h.removeAttribute(a);});
   var w=walker(el,body!==false),n;while((n=w.nextNode()))if(/\S/.test(n.data)&&painted(n.parentElement))break;
   if(n){var cs=getComputedStyle(n.parentElement);if(S.cfg.look&&body)S.look=lookOf(cs);c=hex(cs.webkitTextFillColor)||hex(cs.color)||hex(cs.textShadow);}}catch(e){}
  try{if(on)el.setAttribute('data-megulit-hide','');root.forEach(function(a){h.setAttribute(a,'');});if(on||root.length)getComputedStyle(el).color;}catch(e){}
  h.removeAttribute('data-megulit-still');return c;}
 /* 2026-12-24 (MAMIYA: the reading of 花 stood on the name 老婆, centred right above the message): the lower edge of the name over the line's
    first row, client pixels; the reader's readings stay under it (over=, core/text-paths.cjs) */
 function nameOver(m){if(!S.cfg.line||!m.rects.length)return 0;var top=Infinity,low=0,left=Infinity,right=0;
  m.rects.forEach(function(r){if(r[1]<top){top=r[1];low=r[1]+r[3];}left=Math.min(left,r[0]);right=Math.max(right,r[0]+r[2]);});
  var list=nameAreas().concat(Array.prototype.slice.call(document.querySelectorAll('.chara_name_area'),0,40)),edge=0;
  list.forEach(function(el){if(!el||!visible(el))return;var d=window.devicePixelRatio||1,w=walker(el,false);
   for(var n;(n=w.nextNode());){if(!norm(n.data))continue;var g=document.createRange();g.selectNodeContents(n);var b=g.getBoundingClientRect(),y=b.bottom*d;
    if(b.width>0&&b.left*d<right&&b.right*d>left&&b.top*d<top&&y<(top+low)/2&&y>top-(low-top)*2)edge=Math.max(edge,y);}});
  return edge;}
 /* 2026-12-25 (a sentence broken with [r] low in its window: the strip every game keeps free for buttons nobody told MeguLit of
    (placement.translationButtonRows) left one row of a two-row translation): the lower edge of the box the message is set in, client pixels.
    The room down to it is the text's own; the buttons the engine keeps on its fixed layer end it where they stand under the message
    (foot=, core/text-paths.cjs). */
 function textFoot(el,m){if(!S.cfg.line||!m.rects.length)return 0;var d=window.devicePixelRatio||1,box=el.getBoundingClientRect(),foot=Math.min(box.bottom,innerHeight)*d,low=0;
  m.rects.forEach(function(r){low=Math.max(low,r[1]+r[3]);});
  Array.prototype.slice.call(document.querySelectorAll('.fixlayer'),0,60).forEach(function(n){if(!visible(n))return;var b=n.getBoundingClientRect();
   if(b.width>0&&b.left<box.right&&b.right>box.left&&b.bottom*d>low)foot=Math.min(foot,b.top*d);});
  return foot>low?foot:0;}
 function clearBody(){S.done=true;if(S.live)send({line:S.line,hidden:false,sw:innerWidth*(window.devicePixelRatio||1),sh:innerHeight*(window.devicePixelRatio||1),rects:[],text:''});S.live=false;S.last='';S.key='';S.first=null;}
 function scan(){S.timer=0;try{
  var el=pick();if(el!==S.el){clearBody();S.el=el;}apply();
  if(!el){if(!S.canvas&&document.querySelector('canvas')&&!document.querySelector(KNOWN.join(','))){S.canvas=true;send({status:'canvas'});}return;}
  /* cfg.line (source.textPath: the page is the line): TyranoScript's [r] rewrites the message (current_span.html(html+'<br />')), so
     every text node is new while the sentence goes on. A message that still begins with all of the sentence read so far is the
     same sentence; otherwise it was cut in two and its first half read as a line of its own. */
  var first=firstOf(el),same=S.cfg.line&&S.live&&!!S.last&&!!first&&norm(textOf(el)).indexOf(S.last)===0;
  if(S.live&&first!==S.first&&!same){clearBody();}S.first=firstOf(el);
  var m=measure(el,true);if(!fits(m)){el.removeAttribute('data-megulit-hide');clearBody();return;}var flat=norm(m.text);
  if(S.last&&flat.length<S.last.length){clearBody();S.first=firstOf(el);}
  if(!(S.last&&(flat.indexOf(S.last)===0||S.last.indexOf(flat)===0)))S.line++;
  /* TyranoScript says when the sentence is typed out (stat.is_adding_text): MeguLit takes the line then (core/rpgm-source.cjs) */
  var k=kag(),done=k?k.stat.is_adding_text!==true:undefined;S.done=done!==false;
  var over=nameOver(m),foot=textFoot(el,m);
  var key=S.line+'|'+m.text+'|'+m.hidden+'|'+m.color+'|'+m.em+'|'+done+'|'+Math.round(over)+'|'+Math.round(foot)+'|'+m.rects.map(function(q){return q.map(Math.round).join(',');}).join(';');
  if(key===S.key)return;S.key=key;S.last=flat;S.live=true;
  var o={line:S.line,hidden:m.hidden,sw:m.sw,sh:m.sh,rects:m.rects,text:m.text,em:m.em,color:m.color};if(done!==undefined)o.done=done;if(over)o.over=over;if(foot)o.foot=foot;send(o);
 }catch(e){send({status:'error '+(e&&e.message)});}}
 function later(){if(!S.timer)S.timer=setTimeout(function(){scan();if(uiHiding()||uiNames()||S.cfg.log)uiScan();},40);}
 /* Engine-owned UI stays visible and clickable; glyph rects keep wrapped rows out of the space between them. */
 var ROLE_SEL=[['name','.chara_name_area'],['choice',CHOICES],['button','.tyrano_button_text'],['log','.backlog_chara_name,.backlog_text']];
 function clearUi(){restoreLog([]);ROLE_SEL.forEach(function(rs){if(S.uiKey[rs[0]]&&S.uiKey[rs[0]]!=='[]')send({ui:true,line:++S.ui,hidden:false,sw:innerWidth*(window.devicePixelRatio||1),sh:innerHeight*(window.devicePixelRatio||1),role:rs[0],id:'D'+rs[0]+':',box:[0,0,0,0],rects:[],text:''});});S.uiKey={};}
 function restoreLog(keep){
  (S.logRows||[]).forEach(function(el){if(keep.indexOf(el)<0)el.removeAttribute('data-megulit-logrow');});S.logRows=keep;
 }
 function logBody(){
  var k=kag();if(!S.cfg.log||!k||!(k.version>=400&&k.version<600)||!menuOpen())return null;
  var menu=kag().layer.getMenuLayer(),root=typeof menu.get==='function'?menu.get(0):menu[0];
  return root.querySelector('.log_body');
 }
 function logItem(el,body,keep){
  if(el.querySelector('.backlog_chara_name,.backlog_text,.backlog_text_nameless,button,a,input,img'))return null;
  var b=el.getBoundingClientRect(),clip=body.getBoundingClientRect();
  if(!b.height||b.top<Math.max(0,clip.top)||b.bottom>Math.min(innerHeight,clip.bottom)||
     b.left<Math.max(0,clip.left)||b.right>Math.min(innerWidth,clip.right)||!painted(el))return null;
  ensureStyle();
  if(S.style.textContent.indexOf('data-megulit-logrow')<0)S.style.textContent+='[data-megulit-logrow],[data-megulit-logrow] *{color:transparent!important;-webkit-text-fill-color:transparent!important;-webkit-text-stroke-color:transparent!important;text-shadow:none!important}';
  el.setAttribute('data-megulit-logrow','');
  var m,d=window.devicePixelRatio||1;
  try{m=measure(el,false);}catch(e){el.removeAttribute('data-megulit-logrow');return null;}
  if(!fits(m)||m.rects.length>200||!m.hidden||m.rects.some(function(r){
   return r[0]<Math.max(0,clip.left)*d||r[1]<Math.max(0,clip.top)*d||
    r[0]+r[2]>Math.min(innerWidth,clip.right)*d||r[1]+r[3]>Math.min(innerHeight,clip.bottom)*d;
  })){el.removeAttribute('data-megulit-logrow');return null;}
  keep.push(el);
  return m;
 }
 /* with the choice grant the choices are reported before hiding starts too (hidden=0): MeguLit keeps its reader up for them
    (core/web-ui-text.cjs), and its surface then turns the hiding on; a game that clears its message for a choice hid the reader */
 function uiScan(){try{var waiting=!S.on&&S.cfg.roles&&S.cfg.uiHide;if(!S.on&&!waiting||(!S.cfg.roles&&!S.cfg.log))return;
  var menu=menuOpen(),body=menu&&logBody(),keep=[],dpr=window.devicePixelRatio||1,sw=innerWidth*dpr,sh=innerHeight*dpr;
  ROLE_SEL.forEach(function(rs){if(waiting&&rs[0]!=='choice')return;
   var isLog=rs[0]==='log',list=isLog?(body?body.querySelectorAll(v4()?rs[1]:rs[1]+',.backlog_text_nameless'):[]):(menu||!S.cfg.roles?[]:document.querySelectorAll(rs[1])),items=[];
   list=Array.prototype.slice.call(list);if(rs[0]==='name'&&!menu&&S.cfg.roles)nameAreas().forEach(function(a){if(list.indexOf(a)<0)list.push(a);});
   for(var i=0;i<list.length&&items.length<40;i++){var el=list[i];if(!visible(el))continue;
    var m=isLog?logItem(el,body,keep):measure(el,false);if(!fits(m))continue;
    var r=el.getBoundingClientRect();items.push({t:m.text,rects:m.rects,box:[r.left*dpr,r.top*dpr,r.width*dpr,r.height*dpr],hidden:m.hidden===true,em:m.em,color:m.color});}
   /* the style the reader draws with goes in the key: a choice that only changes its colour on hover (review of #2684) is reported again */
   var key=JSON.stringify(items.map(function(it){return [it.t,it.box.map(Math.round),it.rects.map(function(q){return q.map(Math.round);}),it.hidden,it.color,it.em];})),had=S.uiKey[rs[0]];if(had===key||had===undefined&&!items.length)return;S.uiKey[rs[0]]=key;var line=++S.ui;
   if(!items.length){send({ui:true,line:line,hidden:false,sw:sw,sh:sh,role:rs[0],id:'D'+rs[0]+':',box:[0,0,0,0],rects:[],text:''});return;}
   items.forEach(function(it,j){var o={ui:true,line:line,hidden:it.hidden,sw:sw,sh:sh,role:rs[0],id:'D'+rs[0]+':'+j,box:it.box,rects:it.rects,text:it.t,em:it.em,color:it.color};if(items.length>1)o.of=items.length;send(o);});});restoreLog(keep);
 }catch(e){}}
 /* the last character of a typewriter changes nothing in the page: the end of typing is looked for while a sentence is still typing */
 /* 2026-12-22 the engine the page runs, said once (WebTextPath.onEngine -> HookNative.learnEngine): a game the library names no engine for */
 function named(){if(S.named)return;var n=kag()?'tyrano':window.Utils&&/^M[VZ]$/.test(String(Utils.RPGMAKER_NAME||''))&&window.Window_Message?'rpgmaker':'';if(n){S.named=n;send({engineName:n});}}
 setInterval(function(){named();uiScan();if(S.on||S.live&&!S.done)later();},300);
 /* cfg.line (the page is the line): showing the original is no new sentence; the line stays and is reported again, shown by the game
    (review of #2684: cleared and read again under a new number, the reader took it for a new line) */
 window.__megulitText={hide:function(on){on=!!on;if(S.on&&!on){if(!S.cfg.line)clearBody();clearUi();}S.on=on;apply();S.key='';later();return S.on;},want:function(t){S.wanted=String(t||'');later();},scan:scan,
  config:function(c){c=c||{};var cfg={roles:c.roles===true,uiHide:c.uiHide===true,names:c.names===true,log:c.log===true,line:c.line===true,stay:c.stay===true,look:c.look===true};if(S.cfg.roles&&!cfg.roles||S.cfg.log&&!cfg.log)clearUi();S.cfg=cfg;apply();S.key='';later();return S.cfg;},
  /* what stands on the page is told once more, as it is (WebTextPath.wake) */
  again:function(){S.key='';S.uiKey={};later();},
  stop:function(){this.config({});this.hide(false);}};
 /* cfg.stay: a sentence may arrive in the very task that closes the menu, while nothing is marked: the observer runs before that task is
    painted, so the message layer is marked there and not 40 ms later */
 function changed(){later();if(S.cfg.stay&&S.on&&!document.querySelector('[data-megulit-hide]'))apply();}
 function observe(){try{new MutationObserver(changed).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','style']});}catch(e){}window.addEventListener('resize',later);window.addEventListener('scroll',function(){if(S.on&&S.cfg.log)uiScan();},true);later();}
 if(document.documentElement)observe();else document.addEventListener('DOMContentLoaded',observe);
 send({status:'ok'});
})();`;

/* ---- DevTools protocol -------------------------------------------------------------------------------------------- */
function getJson(port,p,timeout=2000){return new Promise((resolve,reject)=>{
 const req=http.get({host:'127.0.0.1',port,path:p},res=>{
  res.on('error',reject);
  if(res.statusCode!==200){req.destroy(Error('CDP_HTTP_'+res.statusCode));return;}
  const chunks=[];let bytes=0;
  res.on('data',chunk=>{bytes+=chunk.length;if(bytes>1024*1024)req.destroy(Error('CDP_LIST_TOO_LARGE'));else chunks.push(chunk);});
  res.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{reject(Error('CDP_INVALID_JSON'));}});
 });
 const timer=setTimeout(()=>req.destroy(Error('CDP_HTTP_TIMEOUT')),timeout);
 req.on('error',reject);req.on('close',()=>clearTimeout(timer));
});}
class Cdp{
 constructor(url,timeout){this.ws=new WebSocket(url);this.id=0;this.pending=new Map();this.handlers=new Set();
  this.ready=new Promise((resolve,reject)=>{this.openFailed=reject;this.ws.onopen=resolve;this.ws.onerror=()=>reject(Error('CDP_CONNECT'));});
  this.initTimer=setTimeout(()=>{const error=Error('CDP_INIT_TIMEOUT');this.openFailed(error);for(const p of this.pending.values())p.reject(error);this.pending.clear();},timeout);
  this.ws.onmessage=ev=>{let m;try{m=JSON.parse(ev.data);}catch{return;}if(m.id&&this.pending.has(m.id)){const p=this.pending.get(m.id);this.pending.delete(m.id);m.error?p.reject(Object.assign(Error(m.error.message),{code:m.error.code})):p.resolve(m.result);}else if(m.method)for(const h of this.handlers)h(m);};
  this.closed=new Promise(r=>{this.ws.onclose=()=>{clearTimeout(this.initTimer);this.isClosed=true;this.openFailed(Error('CDP_CLOSED'));for(const p of this.pending.values())p.reject(Error('CDP_CLOSED'));this.pending.clear();r();};});}
 send(method,params={}){if(this.isClosed)return Promise.reject(Error('CDP_CLOSED'));const id=++this.id;return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject});try{this.ws.send(JSON.stringify({id,method,params}));}catch(e){this.pending.delete(id);reject(e);}});}
 close(){try{this.ws.close();}catch{}}
}
async function restorePage(c){
 const result=await c.send('Runtime.evaluate',{expression:'window.__megulitText&&(window.__megulitText.stop?window.__megulitText.stop():window.__megulitText.hide(false));window.__megulitRpgm&&window.__megulitRpgm.config({roles:false,embed:false,zh:false});window.__megulitText&&window.__megulitText.config&&window.__megulitText.config({roles:false,embed:false,zh:false});',returnByValue:true});
 if(result?.exceptionDetails||result?.wasThrown)throw Error('READER_STOP_INCOMPLETE');
 for(const identifier of c.scriptIds||[])await c.send('Page.removeScriptToEvaluateOnNewDocument',{identifier});
}

/* One game: attaches to every page target, keeps hide / wanted in sync, turns reports into ToMe_CHARS lines. */
/* 2026-12-08 (旧夜今宵譚 -Trace tag-, RPG Maker MZ 1.10 on NW.js: the only page was chrome-extension://njgcanhfjdabfmnlmpmdedalocpafnhl/index.html and
    it is the game itself; excluding every extension page left the path unattached, eligible:0). An NW.js app runs as an extension
    whose id is 32 letters a-p: its HTML document is the game. DevTools, chrome: pages and other extension URLs stay out. */
const appPage=url=>!/^(devtools|chrome):/i.test(url)&&(!/^chrome-extension:/i.test(url)||/^chrome-extension:\/\/[a-p]{32}\/[^?#]*\.html?(?:[?#]|$)/i.test(url));
class WebTextPath{
 constructor({port,link=false,onChars=()=>{},onSource=()=>{},onStatus=()=>{},canary=null,now=()=>Date.now()}){Object.assign(this,{port,link,onChars,onSource,onStatus,canary,now});this.drawCfg=null;this.pages=new Map();this.on=false;this.wanted='';this.stopped=false;this.armed=false;this.client=null;this.rows=new Map();}
 /* a runtime with no debugging port: the page connects to MeguLit instead (core/nw-link.cjs), every document anew */
 async listen(){this.server=await require('./nw-link.cjs').listen(t=>{
   if(this.stopped||!appPage(t.url)){t.connection.close();return;}
   this.attachPage(t,10000).catch(e=>this.onStatus('attach '+e.message));});
  return this.server;}
 async attach({timeout=60000}={}){const until=this.now()+timeout;
  if(this.link){const details=this.discovery={phase:'no-page'};
   while(!this.stopped&&!this.pages.size&&this.now()<until)await new Promise(r=>setTimeout(r,100));
   details.phase=this.stopped?'stopped':this.pages.size?'ready':'no-page';return details.phase==='ready';}
  const details=this.discovery={phase:'no-endpoint',attempts:0};let patience=2000;
  while(!this.stopped&&this.now()<until){
   let list;details.attempts++;
   try{list=await getJson(this.port,'/json/list',Math.min(patience,until-this.now()));if(!Array.isArray(list))throw Error('CDP_INVALID_LIST');}
   catch(e){if(e.message==='CDP_HTTP_TIMEOUT')patience=Math.min(10000,patience*2);if(details.phase==='no-endpoint'||details.phase==='invalid-endpoint'){
     const invalid=/^CDP_(?:HTTP_\d+|INVALID_|LIST_TOO_LARGE)/.test(e.message);
     if(invalid||details.phase==='no-endpoint'){details.phase=invalid?'invalid-endpoint':'no-endpoint';details.reason=e.code||e.message;}
    }list=null;}
   if(list){
    const pages=list.filter(t=>t?.type==='page'),eligible=pages.filter(t=>t.webSocketDebuggerUrl&&appPage(t.url||''));
    Object.assign(details,{targets:list.length,pages:pages.length,extensionPages:pages.filter(t=>/^chrome-extension:/i.test(t.url||'')).length,eligible:eligible.length});
    if(details.phase!=='initialization'){details.phase='no-page';delete details.reason;}
    for(const t of eligible){
     if(this.stopped||this.now()>=until)break;
     if(this.pages.has(t.id))continue;
     details.phase='initialization';
     try{await this.attachPage(t,until-this.now());}
     catch(e){details.reason=e.code||(/^CDP_[A-Z_]+$/.test(e.message)?e.message:'CDP_INIT_FAILED');this.onStatus('attach '+e.message);if(details.restore==='unconfirmed')return false;}
    }
   }
   if(this.pages.size){details.phase='ready';delete details.reason;return true;}
   if(!this.stopped)await new Promise(r=>setTimeout(r,Math.max(0,Math.min(500,until-this.now()))));}
  if(this.stopped)details.phase='stopped';return false;}
 /* 2026-12-26 (an RPG Maker MV game on a slow machine: the page's port took the call and answered none of 24 within 2 s; MeguLit gave up
    after a minute and the whole session had no text) a page that is late is asked again for as long as the game runs: whoever started
    the game stops this path when the game ends (services/bridge.cjs joinEnginePath). onRound: each round's outcome, for the log */
 async attachWhileRunning({timeout=60000,pause=2000,onRound=()=>{}}={}){
  for(let round=1;;round++){
   const ok=await this.attach({timeout});onRound(ok,round);
   if(ok||this.stopped||this.discovery?.restore==='unconfirmed')return ok;
   await new Promise(r=>setTimeout(r,pause));if(this.stopped)return false;}}
 attachPage(t,timeout=60000){this.attaching??=new Set();const p=this.attachPageInner(t,timeout);this.attaching.add(p);p.then(()=>this.attaching.delete(p),()=>this.attaching.delete(p));return p;}
 async attachPageInner(t,timeout){if(this.stopped)return;const c=t.connection?t.connection.start(timeout):new Cdp(t.webSocketDebuggerUrl,timeout);this.connections??=new Set();this.connections.add(c);c.closed.then(()=>{if(this.pages.get(t.id)===c)this.pages.delete(t.id);this.connections.delete(c);if(t.connection)this.left(c);});const current=()=>{if(this.stopped)throw Error('READER_DISABLED');};try{await c.ready;current();
  c.handlers.add(m=>{if(m.method==='Runtime.bindingCalled'&&m.params?.name==='__megulitReport')this.report(m.params.payload,c);});
  c.handlers.add(m=>{if(m.method==='Runtime.executionContextsCleared')this.left(c);});
  await c.send('Runtime.enable');current();const bridge=require('./cdp-report.cjs'),channel=await bridge.reporter(c,{report:s=>this.report(s,c),active:()=>!this.stopped&&!c.isClosed,status:s=>this.onStatus(s)});current();
  await c.send('Page.enable').catch(error=>{if(!bridge.missingMethod(error))throw error;});current();c.scriptIds=[];let refresh=channel.legacy;for(const source of [PAGE_SCRIPT,RPGM_SCRIPT]){let result;try{result=await c.send('Page.addScriptToEvaluateOnNewDocument',{source});}catch(error){if(!bridge.missingMethod(error))throw error;refresh=true;}if(result?.identifier)c.scriptIds.push(result.identifier);current();}
  const resetSource=()=>{const {RpgmSource}=require('./rpgm-source.cjs');for(const [key,engine] of [['rpgmSource','rpgm'],['webSource','web']]){const old=c[key];if(old&&!old.cleared)this.onSource({engine,clear:true,line:old.line,owner:old.owner});c[key]=new RpgmSource(engine);}};const install=async()=>{current();resetSource();await channel.bootstrap();current();await bridge.evaluate(c,PAGE_SCRIPT);current();await bridge.evaluate(c,RPGM_SCRIPT);current();const ready=await bridge.evaluate(c,'!!(window.__megulitText&&window.__megulitRpgm)');if(ready?.result?.value!==true)throw Error('CDP_SCRIPT_REJECTED');current();await this.sync(c);current();await channel.drain();};
  c.installStarted=true;await install();current();clearTimeout(c.initTimer);this.pages.set(t.id,c);
  /* a reload or new document: the page script runs again; give it the current state */
  c.handlers.add(m=>{if(m.method==='Runtime.executionContextCreated')setTimeout(()=>{if(this.stopped)return;const p=refresh?install():(resetSource(),this.sync(c));this.attaching.add(p);p.finally(()=>this.attaching.delete(p)).catch(e=>this.onStatus('reload '+e.message));},300);});}catch(error){
   clearTimeout(c.initTimer);
   if(!this.stopped){
    let timer;try{if(c.installStarted||c.scriptIds?.length)await Promise.race([restorePage(c),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('CDP_RESTORE_TIMEOUT')),2000);})]);}
    catch{if(this.discovery)this.discovery.restore='unconfirmed';this.onStatus('initialization cleanup unconfirmed');}
    finally{clearTimeout(timer);c.close();}
   }throw error;}}
 evaluate(c,expression){return require('./cdp-report.cjs').evaluate(c,expression).catch(error=>{this.onStatus('web control failed: '+error.message);throw error;});}
 // Standalone probes have no overlay. A library launch must wait for the
 // matching reader window, even when the page attaches after the first raise.
 /* between: the reader's window is down only because no line is on show, and comes back with the next (services/reader.cjs
    layerRaise, the bridge's own word: native/GalWindowBridge.cs LoweredBetweenLines) */
 setSurface(surface,between=false){
  // Process queries may all fail even when CDP attached. Without a PID
  // there is no matching surface event, so retain the user's hide setting.
  if(this.stopped||!Number.isSafeInteger(this.owner?.pid)||this.owner.pid<=0)return;
  const ready=!!surface&&surface.pid===this.owner.pid&&(!this.owner.started||surface.started===this.owner.started);
  /* 2026-12-22 (塩味の夢の中（在咸味的梦中）: every click showed the game's own sentence) the reader lowers its window whenever the page
     clears its line (the empty box between two lines, a choice), and the game's text came back for the next sentence, typed in the
     game's own letters until the reader rose for it. With the page owning the line (source.textPath, core/rpgm-source.cjs) that is no
     surface lost: once the reader's window has stood over this game the text stays hidden. Any other way the reader goes (the
     player's cover switch, minimised, the game over it, unbound, closed, another game) or the user showing the original gives the
     game its text back: with no reader on show, a hidden line would leave nothing to read (product rule: the game first). */
  if(!ready&&between&&this.surfaceReady===true&&this.holdLowered?.()===true)return;
  if(ready===this.surfaceReady)return;
  this.surfaceReady=ready;
  for(const page of this.pages.values())this.sync(page).catch(()=>{});
 }
 /* 2026-12-24 (MAMIYA, TyranoScript: learning mode switched off and on again, and no sentence was read any more, only the game's own text
    stayed): switching it off ended this session, and only a start of the game makes one; the port and the token belong to that start.
    rest(): the page draws its own text, nothing it says is taken, the connection stays. wake(): the reader that opened since then has
    taken the session over (core/text-paths-launch.cjs attach); each page tells again what stands on it. */
 async rest(){
  if(this.stopped)return this.stop();if(this.resting)return;
  this.resting=true;this.on=false;this.surfaceReady=undefined;this.rows.clear();
  this.onSource({engine:'rpgm',clear:true,terminal:true});this.onSource({engine:'web',clear:true,terminal:true});
  let timer;
  try{
   const work=(async()=>{await Promise.allSettled([...(this.attaching||[])]);
    await Promise.all([...this.pages.values()].map(c=>evaluate(c,'window.__megulitText&&window.__megulitText.hide(false);window.__megulitRpgm&&window.__megulitRpgm.hide(false);')));})();
   work.catch(()=>{});await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('READER_REST_TIMEOUT')),2000);})]);
  }catch{return this.stop();}finally{clearTimeout(timer);}
 }
 async wake(){
  if(this.stopped||!this.resting)return false;this.resting=false;
  const {RpgmSource}=require('./rpgm-source.cjs');
  for(const c of this.pages.values()){c.rpgmSource=new RpgmSource('rpgm');c.webSource=new RpgmSource('web');}
  await Promise.allSettled([...this.pages.values()].map(c=>this.sync(c).then(()=>evaluate(c,'window.__megulitRpgm&&window.__megulitRpgm.again();window.__megulitText&&window.__megulitText.again();'))));
  return true;
 }
 sync(c){if(this.stopped)return Promise.resolve();const hide=this.on&&!this.resting&&this.surfaceReady!==false;return this.evaluate(c,'window.__megulitText&&(window.__megulitText.want('+JSON.stringify(this.wanted)+'),window.__megulitText.hide('+(hide?'true':'false')+'));'+(this.drawCfg?'window.__megulitRpgm&&window.__megulitRpgm.config('+JSON.stringify(this.drawCfg)+');window.__megulitText&&window.__megulitText.config&&window.__megulitText.config('+JSON.stringify(this.drawCfg)+');':'')+'window.__megulitRpgm&&window.__megulitRpgm.hide('+ (hide?'true':'false')+');');}
 /* Role permissions for the page scripts. */
 async drawConfig(cfg){
  const legacy=cfg?.roles===true&&cfg?.webUiHide===true;
  const names=(legacy||cfg?.webNameHide===true)&&cfg?.names===true,choices=legacy||cfg?.webChoiceHide===true;
  const roles=cfg?.roles===true||names||choices||cfg?.rpgmBacklog===true;
  const c={roles,...(cfg?.textPath===true?{line:true}:{}),...(roles&&!cfg.roles?{uiOnly:true}:{}),...(cfg?.roles===true&&cfg?.rpgmMessageOnly===true?{windows:false}:{}),...(cfg?.tyranoBacklog===true?{log:true}:{}),
   ...(cfg?.rpgmBacklog===true?{rpgmLog:true}:{}),...(choices?{uiHide:true}:{}),...(names?{names:true}:{}),...(cfg?.webMarkStays===true?{stay:true}:{}),...(cfg?.webRehide===true?{rehide:true}:{}),...(cfg?.webLook===true?{look:true}:{}),...(cfg?.rpgmUiSize===true?{uiSize:true}:{})};
  if(JSON.stringify(c)===JSON.stringify(this.drawCfg))return;this.drawCfg=c;await this.tell();}
 async hide(on){this.on=!!on;if(this.on&&this.canary&&!this.canary.allowed('web')){this.on=false;this.onStatus('web invisible drawing off for this game (crash canary)');}
  await this.tell();}
 async want(text){this.wanted=String(text||'');await this.tell();}
 /* 2026-12-25 (RPG Maker MZ: the game was closed, and the next one started was never read) the kernel gives these orders without waiting
    for them. The one that shows the original again goes out as the game closes: its page went away before the answer, nobody took the
    refusal, and Node ended the whole service with it. A page that is gone has nothing left to show; evaluate() has said why already.
    A page that is still there and refuses is the caller's to know (stop cannot claim it showed the original again). */
 async tell(){await Promise.all([...this.pages.values()].map(c=>this.sync(c).catch(e=>{if(e?.message!=='CDP_CLOSED')throw e;})));}
 /* placement.webPageBottom (2026-12-23, 旧夜今宵譚 -Trace tag-, RPG Maker MZ on NW.js: every line stood 31 px too high, on the message
    window's upper edge). NW.js draws the title bar itself, inside its window's client area: the client was 816x655, the page
    816x624. The page's pixels start below what the browser draws, at the client's bottom. A client of another width, or one the
    page fills, is taken as it was. */
 pageTop(o){if(!this.pageAtBottom?.()||!this.client)return 0;const [cw,ch]=this.client,d=ch-o.sh;return Math.abs(cw-o.sw)<=2&&d>2&&d<ch/3?d:0;}
 wire(o){const top=this.pageTop(o),down=r=>Array.isArray(r)?[r[0],r[1]+top,r[2],r[3]]:r;
  return formatChars({engine:o.engine==='rpgm'?'rpgm':'web',line:o.line,hidden:o.hidden,sw:o.sw,sh:o.sh+top,viewport:[0,0,o.sw,o.sh+top],rects:top?o.rects.map(down):o.rects,text:o.text,em:o.em,color:o.color,look:o.look,over:o.over>0?o.over+top:0,foot:o.foot>0?o.foot+top:0,role:o.role,id:o.id,box:top&&o.box&&o.text?down(o.box):o.box,sel:o.sel,of:o.of});}
 /* the window's client changed: what stands on the page is told again on its new place (the page itself saw no change to report) */
 setClient(w,h){if(!(w>0&&h>0)||this.client&&this.client[0]===w&&this.client[1]===h)return;const was=this.client;
  const tops=[...this.rows.values()].map(o=>[o,this.pageTop(o)]);this.client=[w,h];if(this.stopped||!was)return;
  for(const [o,top] of tops)if(this.pageTop(o)!==top)this.onChars(this.wire(o));}
 report(payload,connection){if(this.stopped)return;let o;try{o=JSON.parse(payload);}catch{return;}if(o.status){this.onStatus(o.status);return;}
  if(typeof o.engineName==='string'){this.engineKnown=true;this.engineName=o.engineName;this.onEngine?.(o.engineName);return;}
  if(this.resting||!Array.isArray(o.rects))return;
  if(o.hidden&&this.canary){if(!this.armed){this.canary.arm('web');this.armed=true;}else this.canary.alive('web');}
  const key=o.role||o.ui?String(o.id||o.role):'line';if(o.text){o.page=connection;this.rows.set(key,o);}else for(const k of [...this.rows.keys()])if(k===key||key!=='line'&&k.startsWith(key))this.rows.delete(k);
  const wire=this.wire(o);this.onChars(wire);
  /* a page that knows its sentence (RPG Maker's message window, TyranoScript's typing state) reads the line itself */
  const body=!o.role&&!o.ui;if(body&&(o.engine==='rpgm'&&o.text||typeof o.done==='boolean'))this.ownsLine=true;
  if(body&&o.done===false&&o.hidden&&o.text.trim())this.onTyped?.();
  const feed=connection&&body&&(o.engine==='rpgm'?connection.rpgmSource:connection.webSource);
  if(feed){const rec=require('./text-paths.cjs').parseChars(wire);if(rec)rec.done=o.engine==='rpgm'?o.done!==false:o.done===true;const source=rec&&feed.feed(rec);if(source)this.onSource(source);}}
 /* 2026-12-25 (RPG Maker MV, F5: the last sentence stood on the title screen for as long as it was up): a page that is loaded again takes what
    it showed with it and says nothing about that; the new one knows of no line to clear */
 left(connection){for(const o of [...this.rows.values()])if(o.page===connection)this.report(JSON.stringify({...o,page:undefined,hidden:false,rects:[],text:''}),connection);}
 exited(code){if(this.canary&&this.armed)this.canary.exited('web',code);}
 stop(){
  if(this.stopping)return this.stopping;
  this.stopped=true;this.on=false;
  const all=this.connections||new Set(this.pages.values());let timer;
  const work=(async()=>{
   await Promise.allSettled([...(this.attaching||[])]);
   const results=await Promise.allSettled([...all].map(restorePage));
   if(results.some(r=>r.status==='rejected'))throw Error('READER_STOP_INCOMPLETE');this.onSource({engine:'rpgm',clear:true,terminal:true});this.onSource({engine:'web',clear:true,terminal:true});
  })();
  this.stopping=Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('READER_STOP_INCOMPLETE')),2000);})]).finally(()=>{clearTimeout(timer);for(const c of all)c.close();all.clear();this.server?.close();this.pages.clear();});
  this.stopping.catch(()=>{});return this.stopping;
 }
}

module.exports={chromiumShell,freePort,launchArgs,PAGE_SCRIPT,WebTextPath,getJson};
