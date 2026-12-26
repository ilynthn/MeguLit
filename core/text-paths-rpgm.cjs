// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine layer of the RPG Maker MV / MZ web text path.
   The game draws everything on one canvas, so the reading happens in its own JavaScript (rpg_windows.js / rmmz_windows.js):
     - Window_Message: every glyph it draws goes through Bitmap.drawText on its contents; the sentence's characters and
       their boxes are reported at the pause (engine=rpgm, role line); with source.textPath also while it types hidden.
     - every other open window of the scene (draw.roles): Window_NameBox -> name, Window_ChoiceList -> choice, title /
       menu / options / save windows and other selectables -> menu, other command windows -> button, Window_Help ->
       system; each item's rect (itemLineRect / itemRectForText / itemRect) mapped to client pixels; one snapshot per
       window, an empty snapshot when it closes.
   Coordinates: the contents sprite's worldTransform (stage px) -> the canvas' CSS box -> device px (same space as the DOM
   path: sw = innerWidth * devicePixelRatio). Wrappers preserve the game's return values and exceptions; observation
   errors are bounded diagnostics. Nothing is installed until an explicit draw.roles grant. */
const RPGM_SCRIPT=String.raw`(function(){
 if(window.__megulitRpgm)return;
 var S={owner:null,uiWins:[],soon:0,cfg:{roles:false,uiHide:false},hide:false,line:0,ui:0,cur:null,msg:null,wins:{},seq:0,patched:false,errors:0};
 function send(o){o.engine='rpgm';try{window.__megulitReport(JSON.stringify(o));}catch(e){}}
 function observe(f){try{f();}catch(e){if(S.errors++<3)send({status:'rpgm observation failed'});}}
 function active(){return S.cfg.roles;}
 function messageActive(){return active()&&!S.cfg.uiOnly;}
 function chars(t){var s=String(t||''),out=[];for(var i=0;i<s.length;i++){var c=s.charCodeAt(i);if(c>=0xd800&&c<=0xdbff&&i+1<s.length){var d=s.charCodeAt(i+1);if(d>=0xdc00&&d<=0xdfff){out.push(s.substr(i,2));i++;continue;}}out.push(s.charAt(i));}return out;}
 function dpr(){return window.devicePixelRatio||1;}
 function isMZ(){return !!(window.Utils&&Utils.RPGMAKER_NAME==='MZ');}
 function stageToClient(x,y){var c=window.Graphics&&Graphics._canvas;if(!c||!(Graphics.width>0&&Graphics.height>0))throw Error('rpgm canvas unavailable');var r=c.getBoundingClientRect(),kx=r.width/Graphics.width,ky=r.height/Graphics.height,d=dpr();if(!(kx>0&&ky>0&&d>0))throw Error('rpgm canvas hidden');return [(r.left+x*kx)*d,(r.top+y*ky)*d,kx*d,ky*d];}
 function affineBox(t,x,y,ww,h){
  var a=t.a===undefined?1:t.a,b=t.b===undefined?0:t.b,c=t.c===undefined?0:t.c,d=t.d===undefined?1:t.d;
  var points=[[x,y],[x+ww,y],[x,y+h],[x+ww,y+h]].map(function(p){return stageToClient(a*p[0]+c*p[1]+t.tx,b*p[0]+d*p[1]+t.ty);});
  var xs=points.map(function(p){return p[0];}),ys=points.map(function(p){return p[1];});
  var out=[Math.min.apply(Math,xs),Math.min.apply(Math,ys),Math.max.apply(Math,xs)-Math.min.apply(Math,xs),Math.max.apply(Math,ys)-Math.min.apply(Math,ys)];
  if(!out.every(Number.isFinite)||out[2]<=0||out[3]<=0)throw Error('rpgm geometry');return out;
 }
 function rectOut(w,x,y,ww,h){
  var sp=w._windowContentsSprite||w._contentsSprite;
  if(!sp||!sp.worldTransform)throw Error('rpgm contents transform unavailable');
  var f=sp._frame||{x:0,y:0};return affineBox(sp.worldTransform,x-f.x,y-f.y,ww,h);
 }
 function winBox(w){if(!w.worldTransform)throw Error('rpgm window transform unavailable');return affineBox(w.worldTransform,0,0,w.width,w.height);}
 function scr(){var d=dpr();return [innerWidth*d,innerHeight*d];}
 function is(w,n){var C=window[n];return typeof C==='function'&&w instanceof C;}
 /* ---- the message: what it draws ---- */
 function newCur(w){S.cur={w:w,bmp:w.contents,hidden:S.hide&&S.cfg.roles,ink:[],inkBytes:0,rects:[],text:'',lastY:null,sent:false,line:0,cleared:false};}
 /* Only glyph operations are withheld. Face blits, icons, backgrounds and other windows keep drawing.
    Restoring replays the original drawText with its original Bitmap paint settings, without clearing the page. */
 var paintKeys=['fontFace','fontSize','fontBold','fontItalic','textColor','outlineColor','outlineWidth','paintOpacity'];
 function paint(b){return paintKeys.map(function(k){return b[k];});}
 function setPaint(b,p){paintKeys.forEach(function(k,i){b[k]=p[i];});}
 function restore(c){if(!c||!c.ink.length){if(c){c.hidden=false;c.full=null;}return;}
  if(c.w.contents!==c.bmp)throw Error('RPGM_RESTORE_BITMAP_CHANGED');
  var b=c.bmp,p=paint(b),ctx=b._context||b.context,alpha=ctx&&ctx.globalAlpha,full=c.full;c.full=null;
  if(full&&c.ink.length>=full.n&&put(b,full.canvas)){c.ink.splice(0,full.n);if(S.clearRect)S.clearRect.call(b,0,0,0,0);/* its texture is sent again */}
  try{while(c.ink.length){var q=c.ink[0];setPaint(b,q.paint);if(ctx&&typeof q.alpha==='number')ctx.globalAlpha=q.alpha;OD.apply(b,q.args);c.ink.shift();}}finally{setPaint(b,p);if(ctx&&typeof alpha==='number')ctx.globalAlpha=alpha;}
  c.inkBytes=0;c.hidden=false;
 }
 function visible(c,reason){restore(c);if(reason)send({status:reason});}
 /* cfg.rehide (hide.webRehide, 2026-12-23: Alt+H off and on again left the sentence on the page as the game's own text, under
    MeguLit's): a page that is shown keeps its picture without the glyphs. It is taken when the original is shown (the glyphs are
    still withheld then) or before the first glyph of a page that starts while the original is shown; face and icon blits made
    after that go on it too, and every glyph run drawn meanwhile is noted. Hiding again puts that picture back and holds the runs as
    withheld ink. The page as it stood is kept as well (c.full): showing the original once more puts those pixels back, since the
    game drew its glyphs and icons in an order a replay of the glyphs alone does not repeat (an icon drawn after a glyph covers the
    glyph's outline), and replays only what was withheld after that. Anything else drawn on the page in between (a
    fill, a partial clear) cannot be told from the glyphs: the picture is dropped and the page stays the game's, as before. */
 function canvasOf(b){return b&&(b._canvas||b.canvas);}
 function ctxOf(b){return b&&(b._context||b.context);}
 function picture(c){if(!S.cfg.rehide||!c||c.pic||c.w.contents!==c.bmp)return;var cv=canvasOf(c.bmp);if(!cv||!(cv.width>0&&cv.height>0))return;
  /* a canvas of the bitmap's own kind: drawn from another kind, the bitmap's later text came out with other edges */
  var k=copyOf(c.bmp);c.pic={canvas:k.canvas,ctx:k.ctx,runs:c.ink.slice(),bytes:c.inkBytes};}
 function copyOf(b){var cv=canvasOf(b),own=ctxOf(b),at=own&&typeof own.getContextAttributes==='function'?own.getContextAttributes():null;
  var k=document.createElement('canvas');k.width=cv.width;k.height=cv.height;var kx=at&&at.willReadFrequently?k.getContext('2d',{willReadFrequently:true}):k.getContext('2d');kx.drawImage(cv,0,0);return {canvas:k,ctx:kx};}
 function put(b,from){var cv=canvasOf(b),cx=ctxOf(b);if(!cv||!cx||cv.width!==from.width||cv.height!==from.height||typeof cx.drawImage!=='function')return false;
  cx.save();try{if(typeof cx.setTransform==='function')cx.setTransform(1,0,0,1,0,0);cx.globalAlpha=1;cx.globalCompositeOperation='copy';cx.drawImage(from,0,0);}finally{cx.restore();}return true;}
 function noted(c,b,args){var p=c.pic,n=String(args[0]===undefined?'':args[0]).length,cx=ctxOf(b);if(p.runs.length>=4000||p.bytes+n>16000){c.pic=null;return;}p.runs.push({args:Array.prototype.slice.call(args),paint:paint(b),alpha:cx?cx.globalAlpha:undefined});p.bytes+=n;}
 function rehide(c){if(!c||!c.pic||c.hidden||!S.cfg.roles||!S.cfg.rehide)return;var p=c.pic,cv=canvasOf(c.bmp),cx=ctxOf(c.bmp);c.pic=null;
  if(c.w.contents!==c.bmp||!cv||!cx||cv.width!==p.canvas.width||cv.height!==p.canvas.height||typeof cx.drawImage!=='function')return;
  var full=copyOf(c.bmp);if(!put(c.bmp,p.canvas))return;
  c.full={canvas:full.canvas,ctx:full.ctx,n:p.runs.length};c.ink=p.runs;c.inkBytes=p.bytes;c.hidden=true;if(S.clearRect)S.clearRect.call(c.bmp,0,0,0,0);/* the bitmap's own way to say it changed: its texture is sent again */}
 /* cfg.line, 2026-12-24 (a message that waits for a key in its middle, \!, and goes on in the same page): the sentence was told at the pause, and
    the next glyph counted as a redraw of the page: the original came back under the reader, whose line stayed the first half. Glyphs that
    start after the last one told go on with the same sentence; it is hidden, placed and told again with what is added. */
 function goesOn(c,args){var last=c.rects[c.rects.length-1],fs=c.bmp.fontSize;if(!last||!/[^\s　]/.test(String(args[0]===undefined?'':args[0])))return false;
  var y=args[2]+((args[4]||fs)-fs)/2;return y>last[1]+fs/2||Math.abs(y-last[1])<=fs/2&&args[1]>=last[0]+last[2]/2;}
 function drawOriginal(b,args){var c=S.cur;
  if(!c||b!==c.bmp||b!==c.w.contents||!c.hidden||!S.hide||!S.cfg.roles)return OD.apply(b,args);
  if(c.sent){if(S.cfg.line&&!/[^\s　]/.test(String(args[0]===undefined?'':args[0])))return OD.apply(b,args);/* MZ flushes an empty run after a pause */visible(c,'RPGM_HIDE_PAGE_REDRAW');return OD.apply(b,args);}
  var ctx=b._context||b.context,text=args[0],n=String(text===undefined?'':text).length;
  if(!ctx||typeof ctx.fillText!=='function'||typeof ctx.strokeText!=='function'||c.ink.length>=4000||c.inkBytes+n>16000||c.text.length+n>4000){visible(c,'RPGM_HIDE_UNSUPPORTED');return OD.apply(b,args);}
  var fill=ctx.fillText,stroke=ctx.strokeText,hits=0,q={args:Array.prototype.slice.call(args),paint:paint(b),alpha:ctx.globalAlpha};
  function withheld(){hits++;}
  try{ctx.fillText=withheld;ctx.strokeText=withheld;
   if(ctx.fillText!==withheld||ctx.strokeText!==withheld)throw Error('RPGM_HIDE_CONTEXT_READONLY');
  }catch(e){ctx.fillText=fill;ctx.strokeText=stroke;visible(c,'RPGM_HIDE_UNSUPPORTED');return OD.apply(b,args);}
  var result,failed=false;try{result=OD.apply(b,args);}catch(e){failed=true;throw e;}finally{ctx.fillText=fill;ctx.strokeText=stroke;if(hits){c.ink.push(q);c.inkBytes+=n;}if(failed)visible(c,'RPGM_HIDE_DRAW_FAILED');}
  if(!hits&&n&&/\S/.test(String(text)))visible(c,'RPGM_HIDE_NO_GLYPH_PROOF');return result;
 }
 function track(bmp,text,x,y,mw,lh,align){
  var c=S.cur,fs=bmp.fontSize,cs=chars(text),tw=bmp.measureTextWidth(text),width=mw||0xffffffff,k=tw>width?width/tw:1,drawn=tw*k,x0=x,prev=0,prefix='',gy=y+((lh||fs)-fs)/2;
  if(align==='center')x0=x+(width-drawn)/2;else if(align==='right')x0=x+width-drawn;
  for(var i=0;i<cs.length&&c.rects.length<4000;i++){var ch=cs[i];prefix+=ch;var end=bmp.measureTextWidth(prefix)*k,cw=end-prev;
   if(!/[\s　]/.test(ch)&&cw>0){var newline=c.lastY!==null&&Math.abs(gy-c.lastY)>fs/2;if(c.text.length+ch.length+(newline?1:0)>4000)break;if(newline)c.text+='\n';c.lastY=gy;c.text+=ch;c.rects.push([x0+prev,gy,cw,fs]);}
   prev=end;}
 }
 function publish(c){var hidden=c.hidden&&c.ink.length>0,s=scr(),rs=c.rects.map(function(r){return rectOut(c.w,r[0],r[1],r[2],r[3]);}),sig=JSON.stringify([hidden,s,rs.map(function(r){return r.map(Math.round);})]);
  if(c.sent&&!c.cleared&&c.sig===sig)return;if(!c.sent&&!c.line)c.line=++S.line;c.sent=true;c.cleared=false;c.sig=sig;send({line:c.line,hidden:hidden,sw:s[0],sh:s[1],rects:rs,text:c.text});}
 /* cfg.line (source.textPath, 2026-12-23): a message the engine types out was told only at its pause, and is hidden from its first
    glyph: until then nobody drew it. What stands so far is told while it types (done:false: drawn in place, no line to read yet). */
 function typing(w){var c=S.cur;if(!S.cfg.line||!messageActive()||!c||c.sent||c.w!==w||!c.rects.length||!sceneContains(SceneManager._scene,w,0))return;
  var hidden=c.hidden&&c.ink.length>0;if(hidden?c.told===c.rects.length:!c.told||c.told===-1)return;/* the original shown again in mid-sentence is told once */
  var s=scr(),rs=c.rects.map(function(r){return rectOut(c.w,r[0],r[1],r[2],r[3]);});if(!c.line)c.line=++S.line;c.told=hidden?c.rects.length:-1;c.cleared=false;
  send({line:c.line,hidden:hidden,sw:s[0],sh:s[1],rects:rs,text:c.text,done:false});}
 function flush(w){var c=S.cur;if(!active()||!c||c.sent||c.w!==w||!c.rects.length)return;publish(c);}
 function clearLine(){var c=S.cur;if(!c||!c.sent&&!c.told||c.cleared)return;var s=scr();send({line:c.line,hidden:false,sw:s[0],sh:s[1],rects:[],text:''});c.cleared=true;}
 function rendered(node){if(node.renderable!==false)return true;return !isMZ()&&window.PIXI&&/^v?2[.]/.test(String(PIXI.VERSION||''))&&typeof PIXI.DisplayObjectContainer==='function'&&node instanceof PIXI.DisplayObjectContainer;}
 function sceneContains(node,w,d){if(!node||d>8||node.visible===false||!rendered(node)||node.alpha===0)return false;if(node===w)return typeof w.isOpen!=='function'||w.isOpen();return (node.children||[]).some(function(c){return sceneContains(c,w,d+1);});}
 function syncLine(){var c=S.cur;if(!active()||!c||!c.sent&&!c.told)return;if(!sceneContains(SceneManager._scene,c.w,0)||c.w.contentsOpacity===0)clearLine();else if(c.sent)publish(c);}
 var OD=null;
 function patch(){
  if(S.patched)return true;
  if(!active()||!window.Utils||['MV','MZ'].indexOf(Utils.RPGMAKER_NAME)<0||!window.Window_Message||!window.Window_Base||!window.Bitmap||!window.SceneManager||!SceneManager._scene)return false;
  var required=[Bitmap.prototype.drawText,Bitmap.prototype.measureTextWidth,Window_Message.prototype.startMessage,Window_Message.prototype.updateMessage,Window_Message.prototype.startPause,Window_Message.prototype.terminateMessage,Window_Base.prototype.processEscapeCharacter];
  if(!required.every(function(f){return typeof f==='function';}))return false;
  S.patched=true;var WM=Window_Message.prototype,WB=Window_Base.prototype;
  OD=Bitmap.prototype.drawText;
  var oClear=Bitmap.prototype.clear;if(oClear)Bitmap.prototype.clear=function(){var r=oClear.apply(this,arguments),c=S.cur;if(c&&c.bmp===this){c.ink=[];c.inkBytes=0;c.hidden=false;c.pic=null;c.full=null;c.glyphs=false;}if(this.__mgOwner)cut(this);return r;};
  var oCR=Bitmap.prototype.clearRect;S.clearRect=oCR;if(oCR)Bitmap.prototype.clearRect=function(x,y,w,h){if(S.cur&&S.cur.bmp===this){restore(S.cur);S.cur.pic=null;}if(this.__mgOwner)cut(this,x,y,w,h);return oCR.apply(this,arguments);};
  var oBlt=Bitmap.prototype.blt;if(typeof oBlt==='function')Bitmap.prototype.blt=function(source,sx,sy,sw,sh,dx,dy,dw,dh){var r=oBlt.apply(this,arguments),c=S.cur;
   if(c&&c.bmp===this)['pic','full'].forEach(function(k){if(!c[k])return;try{var p=c[k].ctx;p.globalCompositeOperation='source-over';p.drawImage(source._canvas||source._image||source.canvas,sx,sy,sw,sh,dx,dy,dw||sw,dh||sh);}catch(e){c[k]=null;}});return r;};
  ['fillRect','fillAll','strokeRect','gradientFillRect','drawCircle','bltImage','adjustTone','rotateHue','blur'].forEach(function(name){var o=Bitmap.prototype[name];if(typeof o==='function')Bitmap.prototype[name]=function(){var c=S.cur;if(c&&c.bmp===this){c.pic=null;c.full=null;}return o.apply(this,arguments);};});
  Bitmap.prototype.drawText=function(text,x,y,maxWidth,lineHeight,align){var c0=S.cur;if(c0&&c0.bmp===this&&this===c0.w.contents){if(S.cfg.line&&c0.sent&&!c0.cleared&&active()&&goesOn(c0,arguments))c0.sent=false;if(S.cfg.rehide&&active()&&!c0.hidden&&!c0.glyphs)picture(c0);c0.glyphs=true;if(c0.pic&&!c0.hidden)noted(c0,this,arguments);}
   var o=S.owner,r=active()&&o&&o.contents===this&&uiRoot(o)?uiDraw(this,arguments,o):drawOriginal(this,arguments),self=this,c=S.cur;try{if(text!==undefined&&active()&&c&&c.w&&self===c.w.contents){
   if(!c.sent)track(self,String(text),x,y,maxWidth,lineHeight,align);
  }}catch(e){visible(c,'RPGM_HIDE_TRACK_FAILED');}return r;};
  /* which window is drawing: names and choices keep a ledger of their runs (uiDraw) */
  ['drawTextEx','drawText'].forEach(function(name){var o=WB[name];if(typeof o==='function')WB[name]=function(){var prev=S.owner;S.owner=this;try{return o.apply(this,arguments);}finally{S.owner=prev;}};});
  var oSM=WM.startMessage;WM.startMessage=function(){if(!messageActive())return oSM.apply(this,arguments);observe(function(){clearLine();S.cur=null;});var r=oSM.apply(this,arguments);
   S.msg=this;newCur(this);
   return r;};
  var oUM=WM.updateMessage;WM.updateMessage=function(){var r=oUM.apply(this,arguments),self=this;if(S.cfg.line)observe(function(){typing(self);});return r;};
  var oNP=WM.newPage;if(oNP)WM.newPage=function(){var r=oNP.apply(this,arguments),self=this;observe(function(){var c=S.cur;if(active()&&c&&c.w===self){flush(self);clearLine();newCur(self);}});return r;};
  var oSP=WM.startPause;WM.startPause=function(){var r=oSP.apply(this,arguments),self=this;observe(function(){flush(self);});return r;};
  /* 2026-12-22 (Tokyo Pandora Gate: a question asked with choices was hidden and never said) a message that asks (choices, a number,
     an item) starts its input at the end of its text instead of pausing: the sentence is complete there too */
  var oSI=WM.startInput;if(typeof oSI==='function')WM.startInput=function(){var r=oSI.apply(this,arguments),self=this;if(r)observe(function(){flush(self);});return r;};
  var oTM=WM.terminateMessage;WM.terminateMessage=function(){var self=this;observe(function(){flush(self);});var r=oTM.apply(this,arguments);observe(function(){if(S.cur&&S.cur.w===self){clearLine();S.cur=null;S.msg=null;}});return r;};
  setInterval(function(){observe(syncLine);observe(scan);},250);
  send({status:'rpgm ok '+(isMZ()?'MZ':'MV')});
  return true;
 }
 /* ---- names and choices hidden with the line (draw.webUiHide, core/web-ui-text.cjs) ----
    The window that is drawing is known from Window_Base.drawTextEx / drawText (S.owner); a name box (MZ Window_NameBox, and
    the MV plugins' class of the same name) or a choice list (Window_ChoiceList and the item windows plugins add to it) keeps
    a ledger of what it drew on its contents: each drawText call is one run with its glyph boxes. While the original is hidden
    the run's glyphs are withheld exactly like the message's (fillText / strokeText) and kept for replay; the window's frame,
    cursor and click handling stay the game's. The ledger reports the items with one box per character and hidden=1. */
 /* names only with the user's 名字牌也换成 MeguLit 的字 (core/name-plate.cjs: cfg.names); choices independently with cfg.uiHide */
 function uiHiding(role){return S.hide&&active()&&(role==='log'?S.cfg.rpgmLog:role==='name'?S.cfg.names:role==='choice'&&S.cfg.uiHide);}
 // Lunatlazur_BackLog keeps its class private. Match the scene's own window, never a
 // battle log or a similarly named selectable window. Its refresh replaces contents.
 function isBacklog(w){var scene=window.SceneManager&&SceneManager._scene;
  return S.cfg.rpgmLog&&scene&&scene._backLogWindow===w&&w.constructor.name==='Window_BackLog'&&
   typeof w.drawRows==='function'&&typeof w.refresh==='function';}
 function uiRoot(w){if(isBacklog(w))return {role:'log',root:w};
  for(var x=w,d=0;x&&d<5;x=x.parent,d++){if(is(x,'Window_NameBox'))return {role:'name',root:x};if(is(x,'Window_ChoiceList'))return {role:'choice',root:x};}return null;}
 function glyphsOf(b,text,x,y,mw,lh,align){var fs=b.fontSize,cs=chars(text),tw=b.measureTextWidth(text),width=mw||0xffffffff,k=tw>width?width/tw:1,drawn=tw*k,x0=x,prev=0,prefix='',gy=y+((lh||fs)-fs)/2,out=[];
  if(align==='center')x0=x+(width-drawn)/2;else if(align==='right')x0=x+width-drawn;
  for(var i=0;i<cs.length&&out.length<400;i++){prefix+=cs[i];var end=b.measureTextWidth(prefix)*k,cw=end-prev;if(!/[\s　]/.test(cs[i])&&cw>0)out.push({ch:cs[i],r:[x0+prev,gy,cw,fs]});prev=end;}return out;}
 function replay(b,q){var p=paint(b),ctx=b._context||b.context,alpha=ctx&&ctx.globalAlpha;try{setPaint(b,q.paint);if(ctx&&typeof q.alpha==='number')ctx.globalAlpha=q.alpha;OD.apply(b,q.args);}finally{setPaint(b,p);if(ctx&&typeof alpha==='number')ctx.globalAlpha=alpha;}}
 /* draws without its glyphs; null when the context cannot be swapped (then the game draws it, and it is not hidden) */
 function withheld(b,args){var ctx=b._context||b.context;if(!ctx||typeof ctx.fillText!=='function'||typeof ctx.strokeText!=='function')return null;
  var fill=ctx.fillText,stroke=ctx.strokeText,hits=0,q={args:Array.prototype.slice.call(args),paint:paint(b),alpha:ctx.globalAlpha};function none(){hits++;}
  try{ctx.fillText=none;ctx.strokeText=none;if(ctx.fillText!==none||ctx.strokeText!==none)throw Error('RPGM_HIDE_CONTEXT_READONLY');}catch(e){ctx.fillText=fill;ctx.strokeText=stroke;return null;}
  var r;try{r=OD.apply(b,args);}finally{ctx.fillText=fill;ctx.strokeText=stroke;}return {r:r,q:hits?q:null};}
 function uiDraw(b,args,w){
  /* only what lands on the bitmap: MV's textWidthEx measures by drawing below the contents */
  var gs=[];try{gs=glyphsOf(b,String(args[0]===undefined?'':args[0]),args[1],args[2],args[3],args[4],args[5]).filter(function(g){var r=g.r;return r[0]+r[2]>0&&r[1]+r[3]>0&&!(r[0]>=b.width)&&!(r[1]>=b.height);});}catch(e){}
  if(!gs.length)return OD.apply(b,args);
  var u=uiRoot(w),run={bmp:b,glyphs:gs,q:null,shown:true},r;
  if(u&&u.role==='log'){
   if(w.__mgLogBitmap!==b){w.__mgRuns=[];w.__mgLogBitmap=b;}
   if(gs.length>200||gs.some(function(g){var a=g.r;return a[0]<0||a[1]<0||a[0]+a[2]>b.width||a[1]+a[3]>b.height;}))return OD.apply(b,args);
  }
  var out=uiHiding(u&&u.role)&&(w.__mgRuns||[]).length<400?withheld(b,args):null;
  if(out&&out.q){run.q=out.q;run.shown=false;r=out.r;}else r=out?out.r:OD.apply(b,args);
  b.__mgOwner=w;var runs=w.__mgRuns||(w.__mgRuns=[]);if(runs.length<400)runs.push(run);
  if(S.uiWins.indexOf(w)<0){S.uiWins.push(w);while(S.uiWins.length>32)S.uiWins.shift();}
  /* report as soon as the window was rendered once at its new place (a moved window's transform is updated by the render) */
  if(!S.soon&&typeof requestAnimationFrame==='function')S.soon=requestAnimationFrame(function(){requestAnimationFrame(function(){S.soon=0;observe(scan);});});
  return r;}
 function boxOf(gs){var x=Math.min.apply(Math,gs.map(function(g){return g.r[0];})),y=Math.min.apply(Math,gs.map(function(g){return g.r[1];}));return [x,y,Math.max.apply(Math,gs.map(function(g){return g.r[0]+g.r[2];}))-x,Math.max.apply(Math,gs.map(function(g){return g.r[1]+g.r[3];}))-y];}
 function cut(b,x,y,ww,h){var w=b.__mgOwner;if(!w||!w.__mgRuns)return;w.__mgRuns=w.__mgRuns.filter(function(run){if(run.bmp!==b)return false;if(x===undefined)return false;var r=boxOf(run.glyphs);return r[0]>=x+ww||r[0]+r[2]<=x||r[1]>=y+h||r[1]+r[3]<=y;});}
 function restoreRuns(w){liveRuns(w).forEach(function(run){if(run.q){var q=run.q;run.q=null;run.shown=true;try{replay(run.bmp,q);}catch(e){}}});}
 function uiRestore(){S.uiWins.forEach(function(w){var u=uiRoot(w);if(!u||!uiHiding(u.role))restoreRuns(w);});}
 function liveRuns(w){return (w.__mgRuns||[]).filter(function(run){return run.bmp===w.contents;});}
 /* one item: the glyphs of some runs ([[window, runs], ...]) in drawing order; a new row where the glyphs step down */
 /* em: the font size of the item's glyphs on the screen (a glyph's box is as tall as its font), said with the record when cfg.uiSize */
 function uiItem(parts,box,sel){var text='',rects=[],lastY=null,hidden=false,n=0,em=0;
  parts.forEach(function(part){part[1].forEach(function(run){n++;hidden=n===1?!run.shown&&!!run.q:hidden&&!run.shown&&!!run.q;
   run.glyphs.forEach(function(g){if(lastY!==null&&Math.abs(g.r[1]-lastY)>g.r[3]/2)text+='\n';lastY=g.r[1];text+=g.ch;var q=rectOut(part[0],g.r[0],g.r[1],g.r[2],g.r[3]);if(q[3]>em)em=q[3];rects.push(q);});});});
  return {em:em,text:text,rects:rects,box:box||(rects.length?boxOf(rects.map(function(r){return {r:r};})):[0,0,0,0]),sel:sel===true,hidden:hidden};}
 /* item windows a plugin adds to the choice list (TKM_ChoiceList draws each option in one, the list's own contents transparent) */
 function uiSubs(w){return (w.children||[]).filter(function(c){return window.Window_Base&&c instanceof Window_Base&&c!==w&&c.visible!==false&&c.openness!==0&&c.contentsOpacity!==0&&liveRuns(c).length;});}
 function logItems(w){
  var rows=[],row=null;
  liveRuns(w).forEach(function(run){
   if(run.shown||!run.q)return;
   var r=run.glyphs[0].r;
   if(!row||Math.abs(row.y-r[1])>r[3]/2||row.count+run.glyphs.length>200){
    row={y:r[1],runs:[],count:0};rows.push(row);
   }
   row.count+=run.glyphs.length;row.runs.push(run);
  });
  try{return {role:'log',items:rows.map(function(row){return uiItem([[w,row.runs]]);})};}
  catch(e){restoreRuns(w);throw e;}
 }
 function uiItems(w){var u=uiRoot(w);if(!u||u.root!==w)return null;
  if(u.role==='log')return logItems(w);
  var subs=uiSubs(w),own=w.contentsOpacity===0?[]:liveRuns(w),all=own.slice();subs.forEach(function(c){all=all.concat(liveRuns(c));});
  if(!all.length||!(uiHiding(u.role)||all.some(function(run){return !run.shown;})))return null;
  var items=[];
  if(u.role==='name'){var it=uiItem([[w,own]].concat(subs.map(function(c){return [c,liveRuns(c)];})),winBox(w));if(it.rects.length)items.push(it);return {role:'name',items:items};}
  var sel=typeof w.index==='function'?w.index():-1,n=typeof w.maxItems==='function'?Math.min(w.maxItems()||0,40):0;
  if(own.length&&typeof w.itemRect==='function')for(var i=0;i<n;i++){var r=w.itemRect(i);if(!r)continue;var mine=own.filter(function(run){var b=boxOf(run.glyphs),cy=b[1]+b[3]/2;return cy>=r.y&&cy<r.y+r.height;});if(mine.length)items.push(uiItem([[w,mine]],rectOut(w,r.x,r.y,r.width,r.height),sel===i));}
  /* item windows in screen order; the cursor's option is the one inside the list's rect of its index */
  var cur=null;try{if(sel>=0&&typeof w.itemRect==='function'){var q=w.itemRect(sel);cur=rectOut(w,q.x,q.y,q.width,q.height);}}catch(e){}
  subs.map(function(c){return {c:c,box:winBox(c)};}).sort(function(p,q){return p.box[1]-q.box[1]||p.box[0]-q.box[0];}).forEach(function(o){var cx=o.box[0]+o.box[2]/2,cy=o.box[1]+o.box[3]/2;items.push(uiItem([[o.c,liveRuns(o.c)]],o.box,!!cur&&cx>=cur[0]&&cx<cur[0]+cur[2]&&cy>=cur[1]&&cy<cur[1]+cur[3]));});
  return {role:'choice',items:items.filter(function(it){return it.rects.length;})};}
 /* the user hid the original while a name or the choices were already drawn by the game: they draw themselves again, hidden */
 function uiRedraw(){if(!S.hide||!window.SceneManager)return;var list=[];collect(SceneManager._scene,0,list);list.forEach(function(w){observe(function(){var u=uiRoot(w);if(!u||u.root!==w||typeof w.refresh!=='function'||!uiHiding(u.role))return;var runs=liveRuns(w);(w.children||[]).forEach(function(c){runs=runs.concat(liveRuns(c));});if(u.role==='log'||runs.some(function(run){return run.shown;}))w.refresh();});});}
 /* ---- every other window: roles ---- */
 function roleOf(w){
  if(is(w,'Window_NameBox'))return 'name';if(is(w,'Window_ChoiceList'))return 'choice';if(is(w,'Window_Help'))return 'system';
  var menus=['Window_TitleCommand','Window_MenuCommand','Window_GameEnd','Window_Options','Window_SavefileList','Window_ItemCategory','Window_SkillType','Window_MenuStatus'];
  for(var i=0;i<menus.length;i++)if(is(w,menus[i]))return 'menu';
  if(is(w,'Window_Command'))return 'button';if(is(w,'Window_Selectable'))return 'menu';return 'system';}
 function clean(w,t){t=String(t||'');try{if(w.convertEscapeCharacters)t=w.convertEscapeCharacters(t);}catch(e){}return t.replace(/\x1b[A-Za-z]+(\[[^\]]*\])?|\x1b./g,'').replace(/\s+$/,'').replace(/^\s+/,'');}
 function itemText(w,i){var t='';try{if(typeof w.commandName==='function'&&w._list)t=w.commandName(i);else if(w._data&&w._data[i]&&w._data[i].name)t=w._data[i].name;}catch(e){}return clean(w,t);}
 function itemsOf(w){
  var role=roleOf(w),items=[];
  if(role==='name'||role==='system'&&!(typeof w.maxItems==='function')){var t=clean(w,w._name!==undefined?w._name:w._text);if(t)items.push({text:t,box:winBox(w)});return {role:role,items:items};}
  if(typeof w.maxItems!=='function'||typeof w.itemRect!=='function')return {role:role,items:items};
  var n=Math.min(w.maxItems()||0,40),ch=w.contents?w.contents.height:1e9,sel=typeof w.index==='function'?w.index():-1;
  for(var i=0;i<n;i++){var t=itemText(w,i);if(!t)continue;var f=w.itemLineRect||w.itemRectForText||w.itemRect,r=f.call(w,i);if(!r||r.y+r.height<0||r.y>ch)continue;items.push({text:t,box:rectOut(w,r.x,r.y,r.width,r.height),sel:sel===i});}
  return {role:role,items:items};}
 function collect(node,d,out){if(!node||d>8||node.visible===false||!rendered(node)||node.alpha===0)return;var ch=node.children||[];for(var i=0;i<ch.length;i++){var c=ch[i];if(window.Window_Base&&c instanceof Window_Base){if(c!==S.msg&&c.visible&&rendered(c)&&c.alpha!==0&&(c.contentsOpacity!==0||uiSubs(c).length)&&(typeof c.isOpen!=='function'||c.isOpen()))out.push(c);}else collect(c,d+1,out);}}
 function clearUi(){var s=scr();for(var k in S.wins){send({ui:true,line:++S.ui,hidden:false,sw:s[0],sh:s[1],role:S.wins[k].role,id:'W'+k+':',box:[0,0,0,0],rects:[],text:''});delete S.wins[k];}}
 function scanWindow(w,seen,s){var snap=uiItems(w)||(!S.cfg.uiOnly&&itemsOf(w));if(!snap||!snap.items.length||S.cfg.windows===false&&['choice','name','log'].indexOf(snap.role)<0)return;var id=w.__mgId||(w.__mgId=++S.seq);seen[id]=1;
  var sig=JSON.stringify([snap.role,s,S.cfg.uiSize,snap.items.map(function(it){return [it.text,it.box.map(Math.round),it.sel,it.hidden===true,(it.rects||[]).map(function(r){return r.map(Math.round);})];})]);if(S.wins[id]&&S.wins[id].sig===sig)return;S.wins[id]={sig:sig,role:snap.role};var line=++S.ui;
  snap.items.forEach(function(it,j){var o={ui:true,line:line,hidden:it.hidden===true,sw:s[0],sh:s[1],role:snap.role,id:'W'+id+':'+j,box:it.box,rects:it.rects||[],text:it.text,sel:it.sel===true};if(S.cfg.uiSize&&it.em>0)o.em=it.em;if(snap.items.length>1)o.of=snap.items.length;send(o);});}
 function scan(){
  if(!S.cfg.roles||!window.SceneManager)return;var list=[],seen={},s=scr();collect(SceneManager._scene,0,list);
  list.forEach(function(w){observe(function(){scanWindow(w,seen,s);});});
  for(var k in S.wins)if(!seen[k]){send({ui:true,line:++S.ui,hidden:false,sw:s[0],sh:s[1],role:S.wins[k].role,id:'W'+k+':',box:[0,0,0,0],rects:[],text:''});delete S.wins[k];}
 }
 window.__megulitRpgm={
  config:function(c){c=c||{};var next={roles:c.roles===true,uiHide:c.uiHide===true,names:c.names===true,rpgmLog:c.rpgmLog===true,uiOnly:c.uiOnly===true,windows:c.windows!==false,rehide:c.rehide===true,line:c.line===true,uiSize:c.uiSize===true};
   if(!next.roles||next.uiOnly&&messageActive()){restore(S.cur);observe(function(){clearUi();clearLine();S.cur=null;S.msg=null;if(t){clearInterval(t);t=0;}});}
   var redraw=next.roles&&['uiHide','names','rpgmLog'].some(function(k){return next[k]&&!(S.cfg.roles&&S.cfg[k]);});
   S.cfg=next;observe(uiRestore);if(active())startInstaller();if(redraw&&S.patched)observe(uiRedraw);return S.cfg;},
  hide:function(on){on=on===true;var was=S.hide;if(!on){if(S.cur&&S.cur.hidden&&S.cur.ink.length)observe(function(){picture(S.cur);});restore(S.cur);S.hide=false;uiRestore();}S.hide=on;if(on&&!was)observe(function(){rehide(S.cur);});if(on&&!was&&S.patched)observe(uiRedraw);if(S.cur&&S.cur.sent)publish(S.cur);return {requested:on,hidden:!!(S.cur&&S.cur.hidden&&S.cur.ink.length)};},
  again:function(){for(var k in S.wins)S.wins[k].sig='';if(S.cur&&S.cur.sent&&!S.cur.cleared)observe(function(){S.cur.sig='';publish(S.cur);});if(S.patched&&active())observe(uiRedraw);},
  state:function(){return {patched:S.patched,line:S.line,ui:S.ui,cfg:S.cfg};}
 };
 var tries=0,t=0;
 function startInstaller(){if(patch()||t)return;tries=0;t=setInterval(function(){if(patch()||++tries>600){clearInterval(t);t=0;}},200);}
})();`;

module.exports={RPGM_SCRIPT};
