// SPDX-License-Identifier: GPL-3.0-or-later
// TJS run by KrkrText.cpp through Scripts.eval on the game's own thread. It wraps each KAG message layer's processCh
// and clear and the window's showLineBreak / showPageBreak, and reports one sentence at a time (begin: first character
// drawn; end: the click wait or the layer being cleared) with where the game drew it, in game-screen pixels:
//   ToMe_KRKR begin|end line=N same=0|1 nvl=0|1 x0= y0= x1= y1= size= sw= sh= n= [text=...]
// same=0 when the layer was cleared since its last sentence (a new page). nvl=1 for message layers at least 45 % of the
// screen high (full-screen pages); layers under 20 % (name plates) are not reported. Nothing the game saves is
// touched: the state lives in global.__megulitKrkrState and every wrapper falls back to the game's own method.
// Field names follow the KAG3 MessageLayer (lineLayer, lineLayerPos, lineLayerOriginY, lineLayerBase, fontSize,
// marginR, vertical); a layer without lineLayer is measured with its x / y cursor. Vertical text is not reported.
// The pieces below are separate literals (KrkrText.cpp ScriptParts, joined at run time): MSVC limits one piece to 8,190
// wide units and a concatenated literal to 32,767.
// The end text keeps the game's own line breaks: a character drawn on a new row starts with a newline.
// E321/E550: begin and end lines carry color=rrggbb, the layer's chColor for the sentence's last character: games draw read and
// unread text in different colours, and the reader paints each page line in the colour the game used.
// Text architecture ③ (docs/text-architecture.md): every sentence also ends with one record holding the box of each
// character it drew (x, y, the drawing font's width of the character, the font size), in game-screen pixels:
//   ToMe_CHARS engine=krkr line=N hidden=0|1 sw= sh= vx=0 vy=0 vw=0 vh=0 n= rects=x,y,w,h;... text=...
// (with #typed also while it is typed, typing=1 before text=: the characters drawn so far)
// hidden=1 only when the sentence's glyphs really went through the opacity-0 drawing below (st.hid grew) and it is still on.
LR"MGLT((function(){
 try {
  if(typeof global.kag!='Object' || global.kag===void || global.kag===null) return 'wait kag';
  var k=global.kag;
  if(typeof k.fore!='Object' || k.fore===void) return 'wait fore';
  /* 2026-11-12 (ファタモルガーナの館: "メンバ __megulitKrkrState が見つかりません"): reading a missing member throws on some
     KiriKiri builds; typeof does not */
  var st=(typeof global.__megulitKrkrState=='Object')?global.__megulitKrkrState:void;
  if(st===void) {
   st=%['stopped'=>0,'stopFor'=>0,'runFor'=>0,'skipped'=>0,'drawArgs'=>void,'drawOp'=>0,'drawLo'=>256,'drawQuiet'=>0,'lastEnd'=>void,'charsSent'=>0,'charsErr'=>'','trWrapped'=>0,'trLine'=>0,'trText'=>'','trKey'=>'','trOp'=>void,'trT'=>void,'trOwner'=>void,'trRec'=>void,'skippedCls'=>'','lastFont'=>'','pfontName'=>void,'art'=>0,'artText'=>'','artSeen'=>[],'calls'=>0,'hid'=>0,'link'=>0,'choiceDraws'=>0,'clears'=>0,'wrapped'=>[],'recs'=>[],'active'=>void,'lastVis'=>-1,'timer'=>void,'line'=>0,'report'=>global.__megulitKrkrReport,'kag'=>k,'hooked'=>0,'oldLB'=>void,'oldPB'=>void,'oldPBC'=>void];
   st.screen=function(){
    var sw=+this.kag.scWidth,sh=+this.kag.scHeight;
    if(!(sw>0) || !(sh>0)) {sw=+this.kag.primaryLayer.width;sh=+this.kag.primaryLayer.height;}
    return [sw,sh];
   } incontextof st;
   st.abs=function(L){
    var ax=0,ay=0,l=L;
    for(var i=0;i<16;i++) {var p=l.parent;if(p===void || p===null) break;ax+=l.left;ay+=l.top;l=p;}
    return [ax,ay];
   } incontextof st;
   st.send=function(kind,rec,x0,x1){
    if(rec.role=='name') return; /* engine-draw: a name plate is no sentence of the page */
    var s='ToMe_KRKR '+kind+' line='+rec.line+' same='+rec.same+' nvl='+rec.nvl+' x0='+int(x0)+' y0='+int(rec.y0)+' x1='+int(x1)+' y1='+int(rec.y1)+' size='+int(rec.size)+' sw='+int(rec.sw)+' sh='+int(rec.sh)+' n='+rec.n;
    if(rec.color>=0) {var h='',v=rec.color;for(var i=0;i<6;i++) {h='0123456789abcdef'.charAt(v&15)+h;v=v>>4;} s+=' color='+h;}
    if(typeof rec.paint=='String' && rec.paint!='') s+=' paint='+rec.paint;
    if(kind=='end') s+=' text='+rec.text;
    this.report(s);
   } incontextof st;
   /* What this sentence is really drawn with, for the reader to paint it the same (read / unread colours, dimming, outline):
      paint=f:rrggbbaa[,e:rrggbbaa:width:level][,s:rrggbbaa:dx:dy:width:level]. From the arguments of the line layer's own drawText call
      (this.drawArgs, kept by __megulitDraw before anything is changed); a layer that is not wrapped reports the KAG fields
      processCh draws from (chColor, edge / edgeColor / edgeExtent / edgeEmphasis, shadow / shadowColor). */
   st.hex=function(v,n){var h='';v=int(v);for(var i=0;i<n;i++) {h='0123456789abcdef'.charAt(v&15)+h;v=v>>4;} return h;} incontextof st;
   st.paintOf=function(L){
    try {
     var a=this.drawArgs;this.drawArgs=void;
     if(a!==void && a.count>=4) {
      /* a game that fades each character in draws it several times with a rising opacity: the sentence's opacity is the
         highest one it was drawn with (a dimmed read line is drawn at one constant opacity) */
      var op=a.count>4?+a[4]:255;if(op<this.drawOp) op=this.drawOp;if(op<0) op=0;if(op>255) op=255;
      var s='f:'+this.hex(+a[3]&0xffffff,6)+this.hex(op,2);
      var lv=a.count>6?+a[6]:0,deep=lv;if(lv>255) lv=255; /* deep: over 255 the soft shadow is laid on that many times as thick */
      if(lv>0) {
       var sc=a.count>7?(+a[7]&0xffffff):0,sw=a.count>8?+a[8]:0,ox=a.count>9?+a[9]:0,oy=a.count>10?+a[10]:0;
       if(ox==0 && oy==0) s+=',e:'+this.hex(sc,6)+this.hex(lv,2)+':'+int(sw)+':'+int(deep);
       else s+=',s:'+this.hex(sc,6)+this.hex(lv,2)+':'+int(ox)+':'+int(oy)+':'+int(sw)+':'+int(deep);
      }
      return op<255?s+',a:1':s; /* not settled until st.fade says so */
     }
     if(typeof L.chColor!='Integer') return '';
     var s='f:'+this.hex(L.chColor&0xffffff,6)+'ff';
     if(L.edge && typeof L.edgeColor=='Integer') {var em=(typeof L.edgeEmphasis=='Integer')?+L.edgeEmphasis:255;if(em>255) em=255;if(em>0) s+=',e:'+this.hex(L.edgeColor&0xffffff,6)+this.hex(em,2)+':'+((typeof L.edgeExtent=='Integer')?int(L.edgeExtent):1);}
     else if(L.shadow && typeof L.shadowColor=='Integer') s+=',s:'+this.hex(L.shadowColor&0xffffff,6)+'ff:2:2';
     return s;
    } catch(e) {return '';}
   } incontextof st;
)MGLT", LR"MGLT(
   /* where the game drew the character that is being typed: [line layer, x, text] of its first draw */
   st.pen=void;
   st.track=function(rec,ch,lm,p0,oy,nativeRuby){
    var L=rec.target;
    if(L.vertical) return;
    var scr=this.screen(),sw=scr[0],sh=scr[1],role='line';
    if(!(sw>0) || !(sh>0)) return;
    /* The same layers are excluded from the dialogue whether or not the caller wants role reports. */
    var il=-1;try {if(typeof L.inLink!='undefined') il=+L.inLink;} catch(e) {}
    var link=il>=0 && this.cfg.lineNoWait,choice=il>=0 || this.choicePage(L);if(choice && !this.cfg.roles && !link) return;
    /* #linenowait: the options begin, so the sentence above them is complete; no click wait will say so */
    if(link && rec.n>0) this.flush(rec);
    if(!choice && this.nameLayer(L,sh)) {if(this.cfg.nameRows) this.plateLow(rec,lm,oy);if(!this.cfg.roles && !this.cfg.hideName) return;role='name';}
    var size=+L.fontSize;
    if(!(size>0)) {size=+L.font.height;if(size<0) size=-size;} /* no Math here: in a function bound to the state dictionary a bare global name reads as void */
    if(!(size>0)) return;
    var cx,cy;
    if(lm) {
     var ll=L.lineLayer;
     /* the sentence ran on to a new row: this character stands where the game drew it (a game's own row indent moves the pen, not the
        layer). 4 is where KAG itself starts a row, for a line layer whose drawText is not ours yet. */
     if(+L.lineLayerOriginY!=oy) {var pen=this.pen;p0=(pen!==void && pen[0]===ll && pen[2]===''+ch)?pen[1]:4;}
     else if(+L.lineLayerPos==p0) return;
     cx=ll.left+p0;cy=ll.top+(+L.lineLayerBase)-size;
    } else {
     if(+L.y!=oy) {cx=+L.x-L.font.getTextWidth(ch);cy=+L.y;}
     else {if(+L.x==p0) return;cx=p0;cy=oy;}
    }
    var a=this.abs(L);cx+=a[0];cy+=a[1];
    /* engine-draw: a character drawn inside [link]...[endlink] (KAG MessageLayer.inLink >= 0) is a choice, never dialogue */
    if(link && !this.cfg.roles) {this.linkCh(rec,L,il,ch,cx,cy,size,sw,sh);return;}
    if(this.cfg.roles) {if(il>=0) {this.linkCh(rec,L,il,ch,cx,cy,size,sw,sh);return;}if(this.choicePage(L)) {this.linkCh(rec,L,'R'+int(cy),ch,cx,cy,size,sw,sh);return;}}
    if(rec.n==0) {
     if(role=='line') this.fontReport(L);
     /* the name plate over it is complete: reported now */
     if(role=='line' && this.cfg.hideName) for(var ni=0;ni<this.recs.count;ni++) {var nr=this.recs[ni];if(nr!==rec && nr.n>0 && nr.role=='name') this.flush(nr);}
     /* #namelayer: the row another message layer got right above this sentence, with no click wait in between, is its name plate */
     if(role=='line' && this.cfg.nameRows && !choice) this.plateSeen(rec,cy);
     rec.role=role;rec.rb=[];rec.nh=0;rec.tn=0;
     rec.line=++this.line;this.active=rec;rec.x0=cx;rec.y0=cy;rec.x1=cx;rec.y1=cy;rec.size=size;rec.text='';rec.sw=sw;rec.sh=sh;
     rec.nvl=L.height>=sh*0.45?1:0;rec.same=rec.cleared?0:1;rec.cleared=false;rec.rs='';rec.cn=0;rec.hc=0;
     rec.color=-1;rec.paint=''; /* never the previous draw's */
     {var pt=this.paintOf(L);if(pt!='') rec.paint=pt;}
     if(typeof L.chColor=='Integer') rec.color=L.chColor&0xffffff; /* E550: begin carries the colour too (narration grey / speech white), before the line is shown */
     var right=a[0]+L.width-(+L.marginR)-size;
     if(!(right>cx)) right=cx;
     rec.bx0=cx;rec.bx1=right;rec.settled=0;
     this.send('begin',rec,cx,right);
    }
    if(this.cfg.strings && ch.length>1) cx=this.stringBoxes(rec,ch,L,cx,cy,size,role,sw,sh);
    else if(ch!='\n' && ch!='\r') {
     if(rec.n>0 && cy!=rec.ly) rec.text+='\n';rec.text+=ch;
     var cw=size;try {cw=+this.drawFont(L).getTextWidth(ch);} catch(e) {cw=size;}if(!(cw>0)) cw=size;
     /* blanks get no box (the record's text has none); a character counts as hidden when it was drawn while hiding was on */
     if(ch!=' ' && ch!='　' && ch!="\t") {if(role=='line' && typeof nativeRuby=='String' && nativeRuby!='' && rec.rb.count<64) rec.rb.add([rec.cn,1,nativeRuby]);rec.rs+=(rec.cn>0?';':'')+int(cx)+','+int(cy)+','+int(cw)+','+int(size);rec.cn++;if(role=='line' && this.hideMsg()) rec.hc++;if(role=='name' && this.nameHide()) rec.nh++;}
    }
    rec.ly=cy;
    rec.n++;rec.nq=0;
    {var pt=this.paintOf(L);if(rec.settled && this.drawLo!=this.drawOp) rec.settled=0;if(pt!='') rec.paint=rec.settled?this.settle(pt):pt;}
    if(typeof L.chColor=='Integer') rec.color=L.chColor&0xffffff;
    if(cx<rec.x0) rec.x0=cx;
    if(cx>rec.x1) rec.x1=cx;
    if(cy<rec.y0) rec.y0=cy;
    if(cy>rec.y1) rec.y1=cy;
    /* #typed: told as it is drawn, not at the next 100 ms tick: the game's wait mark stood there before the last characters did */
    if(this.cfg.typed && role=='line') {try {var T=global.System.getTickCount();if(!(T-this.typedAt<30)) {this.typedAt=T;this.typed();}} catch(e) {}}
   } incontextof st;
   st.chars=function(rec,typing){
    if(!(rec.cn>0)) return;
    /* the glyphs stay as drawn: a sentence is hidden when every one of its characters went through the opacity-0 draw */
    var h=(rec.role!='name' && rec.hc>=rec.cn)?1:0;if(!typing) this.charsSent++;
    if(rec.role=='name' && rec.nh>=rec.cn) h=1; /* draw.hideNames: every glyph of the plate went through the opacity-0 draw */
    var t='',row='',c;
    for(var j=0;j<rec.text.length;j++) {c=rec.text.charAt(j);if(c=="\n") {if(row!='') t+=(t!=''?"\n":'')+row;row='';} else if(c!=' ' && c!='　' && c!="\t") row+=c;}
    if(row!='') t+=(t!=''?"\n":'')+row;
    var head='ToMe_CHARS engine=krkr line='+rec.line+' hidden='+h+' sw='+int(rec.sw)+' sh='+int(rec.sh)+' vx=0 vy=0 vw=0 vh=0 n='+rec.cn+' rects='+rec.rs;
    /* the font size goes with the part too: without it the reader sized the part by its boxes and the whole sentence by its font */
    if(typing) {if(h) this.report(head+((this.cfg.strings || this.cfg.nameRows)?this.sizeWire(rec):'')+' typing=1 text='+t);return;}
    var prefix=head+(rec.role=='name'?((h && rec.color>=0)?' color='+this.hex(rec.color,6):'')+' role=name':'');var rubyField=this.rubyWire(rec.rb);
    if((prefix+rubyField+' text='+t).length>=28000) rubyField='';
    if(rec.role!='name' && (this.cfg.strings || this.cfg.nameRows)) rubyField+=this.sizeWire(rec);
    this.report(prefix+rubyField+' text='+t);
    if(rec.role!='name' && this.cfg.giveBack && this.wires.count<64) this.wires.add([rec.target,rec.line,prefix.substring(prefix.indexOf(' sw='))+' text='+t]);
    if(rec.role!='name') rec.sentLine=rec.line; else if(this.cfg.hideName) {rec.nameSent=1;rec.nameOff=0;rec.nameTail=prefix.substring(prefix.indexOf(' hidden='))+' text='+t;}
   } incontextof st;
)MGLT", LR"MGLT(
   /* #typed (page.rowsAsTyped, 2026-12-25: a sentence of two parts took 1.4 s to type out, drawn at opacity 0, and its place was told only at
      its end: the box stood empty that long): the part of the sentence drawn so far, with its boxes, at every tick that added to it. The
      record of the whole sentence still comes at its end, under the same number */
   st.typed=function(){
    var a=this.active;if(!this.cfg.typed || a===void || a===null || a.role!='line' || !(a.cn>0) || a.tn==a.cn) return;
    a.tn=a.cn;this.chars(a,1);
   } incontextof st;
   /* draw.hideNames (owner 2026-12-08: nothing of the game's own text in the dialogue box): the name plate's text is drawn at opacity 0 like
      the dialogue and reported hidden=1 with its colour, so the reader draws the name at its place. The reader's name must leave with the
      game's: an empty name snapshot when the plate is cleared or its layer is no longer shown, the record again when it is back */
   st.nameHide=function(){return (this.cfg.hideName && this.hideMsg())?1:0;} incontextof st;
   st.nameGone=function(rec){
    if(!rec.nameSent || rec.nameOff) return;rec.nameOff=1;var scr=this.screen();
    this.report('ToMe_CHARS engine=krkr line='+(++this.line)+' hidden=0 sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 n=0 rects= role=name box=0,0,0,0 text=');
   } incontextof st;
   st.nameQuiet=function(){if(!this.cfg.hideName) return;for(var i=0;i<this.recs.count;i++) {var r=this.recs[i];if(r.n>0 && r.role=='name' && ++r.nq>=2) this.flush(r);}} incontextof st;
   st.nameTick=function(){
    if(!this.cfg.hideName) return;
    for(var i=0;i<this.recs.count;i++) {
     var r=this.recs[i];if(!r.nameSent || !isvalid r.target) continue;
     var v=this.shown(r.target);
     if(!v) this.nameGone(r);
     else if(r.nameOff) {r.nameOff=0;this.report('ToMe_CHARS engine=krkr line='+(++this.line)+r.nameTail);}
    }
   } incontextof st;
   /* 2026-11-21 (owner's recording, ファタモルガーナの館 1.4.22 v3, 02:57Z: after every click the line just read came back for about
      0.7 s in white without ruby, and now and then the game's own text took over): the game clears its message layer at the click
      ([cm] -> MessageLayer.clear) after the sentence was already reported (its end came at the click wait), so nothing said the
      line had left the screen. The placement kept it as the current line while the reader moved on, and the reader's orphan path
      drew that hidden line from its boxes after 450 ms (or gave way to the game when it could not). With page.reportClear (the
      game's diff, control file #clearline) the cleared line is reported once more, empty and not hidden: it leaves the placement */
   st.clearSent=function(rec){
    if(!this.cfg.clear || !(rec.sentLine>0) || rec.sentLine!=rec.line) return;
    rec.sentLine=0;this.clears++;
    this.report('ToMe_CHARS engine=krkr line='+rec.line+' hidden=0 sw='+int(rec.sw)+' sh='+int(rec.sh)+' vx=0 vy=0 vw=0 vh=0 n=0 rects= text=');
   } incontextof st;
)MGLT", LR"MGLT(
   st.flush=function(rec,clearing){
    /* a name plate is no sentence: its record only (no end line, no fade follow-up, the sentence's opacity tracking left alone) */
    if(rec.n>0 && rec.role=='name') {try {this.chars(rec);} catch(e) {this.charsErr=e.message;}rec.n=0;rec.text='';rec.rs='';rec.cn=0;rec.hc=0;rec.nh=0;rec.settled=0;return;}
    /* kept for st.fade: a game that fades characters in is still raising their opacity after the click wait began */
    if(rec.n>0) {try {this.lastEnd=%['line'=>rec.line,'same'=>rec.same,'nvl'=>rec.nvl,'y0'=>rec.y0,'y1'=>rec.y1,'size'=>rec.size,'sw'=>rec.sw,'sh'=>rec.sh,'n'=>rec.n,'color'=>rec.color,'paint'=>rec.paint,'text'=>rec.text,'x0'=>rec.x0,'x1'=>rec.x1,'op'=>this.drawOp,'lo'=>this.drawLo,'q'=>0,'done'=>(this.drawOp>=255 || rec.settled)?1:0];} catch(e) {this.lastEnd=void;}}
    if(rec.n>0) {this.send('end',rec,rec.x0,rec.x1);try {this.chars(rec);} catch(e) {this.charsErr=e.message;}}
    if(rec.n>0) rec.said=rec.text;if(clearing) rec.said='';
    rec.n=0;rec.text='';rec.rs='';rec.cn=0;rec.hc=0;rec.settled=0;this.drawOp=0;this.drawLo=256;this.drawQuiet=0;
   } incontextof st;
   /* the finished sentence was drawn again with a higher opacity (fade-in still running): its end record is sent again with the
      opacity it has now, so the reader never keeps a sentence at the faint first step */
   /* Is a sentence drawn below full opacity dimmed (read text) or still fading in? One draw cannot tell, so the paint carries
      a:1 ("opacity not settled") until it is known, and the reader paints such a sentence opaque:
        - draws at different opacities = a fade-in: it settles only at full opacity;
        - every draw at one opacity and nothing drawn for three ticks (0.3 s) = dimmed: settled, a:1 dropped, sent again
          (as a begin while the sentence is still being typed, as an end after its click wait began).
      Run every 100 ms from the visibility timer. */
   st.settle=function(p){p=''+p;var n=p.length;return (n>4 && p.substring(n-4)==',a:1')?p.substring(0,n-4):p;} incontextof st;
   st.fade=function(){
    var a=this.active;
    if(a!==void && a!==null && a.n>0) {
     this.lastEnd=void;
     if(this.drawQuiet<1000) this.drawQuiet++;
     if(!a.settled && this.drawQuiet>=3 && this.drawOp>0 && this.drawOp<255 && this.drawLo==this.drawOp && (''+a.paint).substring(0,2)=='f:') {a.settled=1;a.paint=this.settle(a.paint);this.send('begin',a,a.bx0,a.bx1);}
     return;
    }
    var r=this.lastEnd;if(r===void || r===null) return;
    var p=''+r.paint;if(p.length<10 || p.substring(0,2)!='f:') return;
    if(this.drawOp>0) {
     if(this.drawLo<r.lo) r.lo=this.drawLo;
     var up=this.drawOp>r.op;if(up) r.op=this.drawOp;
     this.drawOp=0;this.drawLo=256;r.q=0;
     if(up) {p=this.settle(p);r.paint=p.substring(0,8)+this.hex(r.op>255?255:r.op,2)+p.substring(10)+(r.op<255?',a:1':'');r.done=r.op>=255?1:0;this.send('end',r,r.x0,r.x1);}
     return;
    }
    if(r.done) return;
    if(++r.q>=3 && r.op<255 && r.lo==r.op) {r.done=1;r.paint=this.settle(p);this.send('end',r,r.x0,r.x1);}
   } incontextof st;
   st.flushAll=function(){for(var i=0;i<this.recs.count;i++) this.flush(this.recs[i]);} incontextof st;
   /* 2026-11-12 (user: the game must think it draws its text while the output is ours): while MeguLit asks for it
      (__megulitKrkrHide()==1, only with HookBridge connected), a message layer draws its glyphs, ruby and shadows at opacity
      0. Layout, wrapping and the click wait are the engine's own; MeguLit draws the readable text at the reported place.
      Never break the game (a probe that wrapped a layer twice once raised "メンバ old が見つかりません"): each layer is
      wrapped once, its own method is kept on the layer (__mgOld), the wrapper is bound to that layer, and when it is called
      on anything else, or anything fails, the engine's native Layer.drawText draws with the game's own arguments. */
   st.hideOn=function(){try {return typeof global.__megulitKrkrHide=='Object' && global.__megulitKrkrHide()==1;} catch(e) {return false;}} incontextof st;
   st.hideMsg=function(){return this.hideOn();} incontextof st;
   /* engine-draw roles: a name plate or [link] text is never hidden (the reader only annotates it, the game keeps drawing it) */
)MGLT", LR"MGLT(
   /* a choice page = a message layer showing a frame picture the game's diff names (choice.pageFrames, regular expressions on
      MessageLayer.frameGraphic; ファタモルガーナの館: ^選択肢$, the frame its [choice] macro puts on message0). No list = no choice page */
   st.choicePage=function(P){try {var rs=this.cfg.choiceFrames;if(typeof rs!='Object' || rs===void || rs.count==0 || typeof P.frameGraphic=='undefined') return false;var f=''+P.frameGraphic;if(f=='') return false;for(var i=0;i<rs.count;i++) if(rs[i].test(f)) return true;return false;} catch(e) {return false;}} incontextof st;
   st.uiDraw=function(ll){
    try {var P=this.cfg.lineNoWait?this.ownerOf(ll):ll.parent;if(P===void || P===null || !isvalid P) return '';
     if(typeof P.inLink!='undefined' && +P.inLink>=0) return 'link';
     /* 2026-11-21 (ファタモルガーナの館: an option box without its text): the
        options are plain message text on a choice page (no [link]), drawn as the game asks like link text */
     if(this.choicePage(P)) return 'choice';
     return this.nameLayer(P,this.screen()[1])?'name':'';} catch(e) {return '';}
   } incontextof st;
   if(typeof global.__megulitDraw!='Object') global.__megulitDraw=function(args*){
    var self=this,old=void;
    try {if(typeof self.__mgOld=='Object') old=self.__mgOld;} catch(e) {}
    if(old===void) old=global.Layer.drawText;
    try {
     var st=global.__megulitKrkrState;
     if(typeof st=='Object' && st!==void) {
      if(self.__mgKind=='msg') {
       st.calls++;if(st.cfg.window) st.goOn();
       {var d=[];d.assign(args);st.drawArgs=d;if(st.pen===void && d.count>2) st.pen=[self,+d[0],''+d[2]];var o=d.count>4?+d[4]:255;if(o>st.drawOp) st.drawOp=o;if(o<st.drawLo) st.drawLo=o;st.drawQuiet=0;}
       /* 2026-11-21 (ファタモルガーナの館 incr11 23:33:41Z: the option 「……おはよう………………」 was drawn at opacity 0 with the dialogue and
          nothing drew it back: link text has no click wait, so no sentence end, no box). Text drawn while the message layer is
          inside a link (KAG MessageLayer.inLink >= 0) is a choice button: the game draws it as it is (its text and its click area
          stay), the choice overlay adds ruby and translation next to it. engine-draw: one rule with the role report (st.uiDraw):
          link text and name plates, whether or not roles are reported */
       var ui=st.uiDraw(self);if(ui=='link') st.link++;else if(ui=='choice') st.choiceDraws++;
       /* draw.hideNames: a name plate goes the dialogue's way */
       if(ui=='name' && st.nameHide()) ui='';
       if(st.hideMsg() && ui=='') {
        var a=[];a.assign(args);
        while(a.count<7) a.add(a.count==4?255:(a.count==5?true:0));
        /* off the layer too: one engine's drawText paints its stroke whatever the opacity and the level say */
        if(st.cfg.giveBack) {st.keep(self,a);a[0]=-32000;}
        a[4]=0;a[6]=0;st.hid++;
        return (old incontextof self)(a*);
       }
       if(st.given!==void) st.given.dirty=1;
      } else st.art++;
     }
    } catch(e) {}
    return (old incontextof self)(args*);
   };
   /* hide.giveBack (2026-12-22, TRUE REMEMBRANCE: Alt+H showed an empty box until the next click, because the glyphs drawn at opacity 0
      were never drawn). The hidden draws of the page are kept until the game clears it. When MeguLit stops asking, they are drawn as the
      game asked for them: on the line layer while it still stands on that row, on the message layer itself once KAG has laid the row down
      there. The pictures from before are kept and put back when it asks again. If the game drew in between, its text stays: the
      sentences are reported once more as drawn by the game (hidden=0). */
   st.kept=[];st.wires=[];st.given=void;
   st.fontOf=function(f){return [''+f.face,+f.height,+f.bold,+f.italic,+f.strikeout,+f.underline,+f.angle];} incontextof st;
   st.fontTo=function(f,a){f.face=a[0];f.height=a[1];f.bold=a[2];f.italic=a[3];f.strikeout=a[4];f.underline=a[5];f.angle=a[6];} incontextof st;
   /* the message layer a line layer writes for: not always its parent (KAGEX puts a text layer in between), and it is the one the game clears */
   st.ownerOf=function(ll){return typeof ll.__mgOwner=='Object'?ll.__mgOwner:ll.parent;} incontextof st;
   st.keep=function(ll,a){
    try {
     if(this.kept.count>=2000) return;
     var d=[];d.assign(a);this.kept.add([ll,ll.parent,+ll.left,+ll.top,d,this.fontOf(ll.font),this.ownerOf(ll)]);
    } catch(e) {}
   } incontextof st;
   st.keepClear=function(P){
    for(var i=this.kept.count-1;i>=0;i--) if(this.kept[i][6]===P) this.kept.erase(i);
    for(var i=this.wires.count-1;i>=0;i--) if(this.wires[i][0]===P) this.wires.erase(i);
    if(this.kept.count==0) this.giveEnd();
   } incontextof st;
   st.giveEnd=function(){
    var g=this.given;this.given=void;if(g===void) return;
    for(var i=0;i<g.pairs.count;i++) try {if(isvalid g.pairs[i][1]) invalidate g.pairs[i][1];} catch(e) {}
   } incontextof st;
   /* one hidden draw, drawn as the game asked for it: on the line layer while it still stands on that row, else on the message layer */
   st.giveOne=function(k,g){
    var T=k[0],d=[];d.assign(k[4]);
    if(!isvalid T || !isvalid k[1]) return;
    if(+T.left!=k[2] || +T.top!=k[3]) {T=k[1];d[0]=+d[0]+k[2];d[1]=+d[1]+k[3];}
    if(g!==void) {
     var seen=0;for(var j=0;j<g.pairs.count;j++) if(g.pairs[j][0]===T) {seen=1;break;}
     if(!seen) {var c=new global.Layer(this.kag,this.kag.primaryLayer);c.visible=false;c.assignImages(T);g.pairs.add([T,c]);}
    }
    var was=this.fontOf(T.font),face=T.face;
    /* KAG leaves the message layer's drawing face on the link map (dfProvince) */
    try {if(T!==k[0]) T.face=global.dfAuto;this.fontTo(T.font,k[5]);(global.Layer.drawText incontextof T)(d*);} catch(e) {this.charsErr='give '+e.message;}
    this.fontTo(T.font,was);if(T!==k[0]) T.face=face;
   } incontextof st;
   st.giveLayer=function(P){for(var i=0;i<this.kept.count;i++) if(this.kept[i][6]===P) this.giveOne(this.kept[i],void);this.keepClear(P);} incontextof st;
   st.giveTick=function(){
    var on=this.hideOn(),g=this.given;
    if(!on && g===void && this.kept.count>0) {
     g=%['pairs'=>[],'dirty'=>0];this.given=g;
     for(var i=0;i<this.kept.count;i++) this.giveOne(this.kept[i],g);
    } else if(on && g!==void) {
     if(!g.dirty) for(var i=0;i<g.pairs.count;i++) {var p=g.pairs[i];if(isvalid p[0]) p[0].assignImages(p[1]);}
     else {
      for(var i=0;i<this.wires.count;i++) this.report('ToMe_CHARS engine=krkr line='+this.wires[i][1]+' hidden=0'+this.wires[i][2]);
      this.kept=[];this.wires=[];
     }
     this.giveEnd();
    }
   } incontextof st;
   st.wrapAs=function(o,kind){
    try {
     if(o===void || o===null || !isvalid o || typeof o.drawText!='Object') return;
     if(typeof o.__mgKind=='String') {if(kind=='msg') o.__mgKind='msg';return;}
     /* 2026-11-12 (千恋＊万花: "Member checkUpdate does not exist" at start.ks 43 after a custom message-layer class got our
        drawText): only the plain Layer a message layer draws its line on (lineLayer, new Layer in KAG) is touched, never a
        message-layer class (a game's own subclass keeps its methods; such a game is embedded the other ways). */
     var isL=0,isK=0,isM=0;
     try {isL=(o instanceof "Layer")?1:0;} catch(e) {isL=2;}
     try {isK=(o instanceof "KAGLayer")?1:0;} catch(e) {isK=2;}
     try {isM=(o instanceof "MessageLayer")?1:0;} catch(e) {isM=2;}
     if(isL!=1 || isM!=0) {this.skipped++;this.skippedCls='L'+isL+'K'+isK+'M'+isM;return;}
     o.__mgOld=o.drawText;o.__mgKind=kind;
     o.drawText=(global.__megulitDraw incontextof o);
     if(kind=='msg') this.wrapped.add(o); else this.artSeen.add(o);
    } catch(e) {}
   } incontextof st;
   st.wrapDraw=function(o){this.wrapAs(o,'msg');} incontextof st;
   st.artWalk=function(L,d){
    try {
     if(L===void || L===null || d>8 || !isvalid L) return;
     this.wrapAs(L,'art');
     var c=L.children;if(typeof c!='Object' || c===void) return;
     for(var i=0;i<c.count && i<64;i++) this.artWalk(c[i],d+1);
    } catch(e) {}
   } incontextof st;
)MGLT", LR"MGLT(
   st.install=function(L){
    try {if(typeof L.lineLayer=='Object') {this.wrapDraw(L.lineLayer);if(typeof L.lineLayer.__mgKind=='String') L.lineLayer.__mgOwner=L;}} catch(e) {}
    for(var i=0;i<this.recs.count;i++) if(this.recs[i].target===L) return;
    if(typeof L.processCh!='Object') return;
    var rec=%['target'=>L,'st'=>this,'oldCh'=>L.processCh,'oldClear'=>void,'n'=>0,'text'=>'','said'=>'','line'=>0,'same'=>0,'cleared'=>true,'nvl'=>0,'x0'=>0,'y0'=>0,'x1'=>0,'y1'=>0,'size'=>0,'sw'=>0,'sh'=>0,'ly'=>0,'color'=>-1,'paint'=>'','role'=>'line','ra'=>[],'args'=>void,'lk'=>void,'lkDirty'=>0,'lkQuiet'=>0,'lkSw'=>0,'lkSh'=>0,'head'=>'','tt'=>'','sentLine'=>0,'nameSent'=>0,'nameOff'=>0,'nameTail'=>'','nq'=>0,'nh'=>0,'low'=>0];
    rec.ch=function(ch){
     /* engine-draw: the Chinese drawn under the last sentence goes when the next sentence of the same page starts */
     var L=this.target,lm=false,p0=0,oy=0,nativeRuby='';
     try {if(typeof L.currentRuby=='String') nativeRuby=''+L.currentRuby;} catch(e) {}
     try {
      var t=typeof L.lineLayerPos;
      if(typeof L.lineLayer=='Object' && L.lineLayer!==void && L.lineLayer!==null && (t=='Integer' || t=='Real')) {lm=true;p0=+L.lineLayerPos;oy=+L.lineLayerOriginY;}
      else {p0=+L.x;oy=+L.y;}
     } catch(e) {}
     this.st.pen=void;
     if(typeof this.oldCh!='Object') return (global.MessageLayer.processCh incontextof this)(...);
     var result=(this.oldCh incontextof L)(...);
     try {this.st.track(this,ch,lm,p0,oy,nativeRuby);} catch(e) {}
     return result;
    } incontextof rec;
    rec.clr=function(){
     try {this.st.flush(this,true);this.st.clearSent(this);this.st.keepClear(this.target);this.cleared=true;if(this.st.cfg.hideName) {this.st.nameGone(this);this.nameSent=0;}this.st.linkClear(this);} catch(e) {}
     if(typeof this.oldClear!='Object') return (global.MessageLayer.clear incontextof this)(...);
     return (this.oldClear incontextof this.target)(...);
    } incontextof rec;
    /* the page is also emptied without clear(): a text that runs over the page's end (KAG clearLayer) */
    rec.wipe=function(){
     try {this.st.keepClear(this.target);} catch(e) {}
     return (this.oldWipe incontextof this.target)(...);
    } incontextof rec;
    /* the game copies a page onto the other one ([backlay], the end of a transition): st.copied */
    rec.asg=function(){
     var a=(this.oldAsg incontextof this.target)(...);
     try {this.st.copied(this);} catch(e) {}
     return a;
    } incontextof rec;
    if(typeof L.assign=='Object' && typeof L.comp!='undefined') {rec.oldAsg=L.assign;L.assign=rec.asg;}
    if(this.cfg.giveBack && typeof L.clearLayer=='Object') {rec.oldWipe=L.clearLayer;L.clearLayer=rec.wipe;}
    L.processCh=rec.ch;
    if(typeof L.clear=='Object') {rec.oldClear=L.clear;L.clear=rec.clr;}
    this.recs.add(rec);
   } incontextof st;
)MGLT", LR"MGLT(
   st.lb=function(){if(typeof this.oldLB!='Object') return (global.KAGWindow.showLineBreak incontextof this)(...);try {this.flushAll();this.plateWait();} catch(e) {} return (this.oldLB incontextof this.kag)(...);} incontextof st;
   st.pb=function(){if(typeof this.oldPB!='Object') return (global.KAGWindow.showPageBreak incontextof this)(...);try {this.flushAll();this.plateWait();} catch(e) {} return (this.oldPB incontextof this.kag)(...);} incontextof st;
   st.pbc=function(){if(typeof this.oldPBC!='Object') return (global.KAGWindow.showPageBreakAndClear incontextof this)(...);try {this.flushAll();this.plateWait();} catch(e) {} return (this.oldPBC incontextof this.kag)(...);} incontextof st;
   /* 2026-11-12 (user, ファタモルガーナの館: the last line stayed on screen through the opening, where the game had hidden its
      text window): every 100 ms the layer of the latest sentence is checked on the front page, itself and every parent
      visible and not transparent; a change is reported as ToMe_DIALOG engine=krkr visible=0|1. */
   st.shown=function(L){
    try {
     var fore=this.kag.fore.messages,on=false;
     for(var i=0;i<fore.count;i++) if(fore[i]===L) {on=true;break;}
     if(!on) return 0;
     var l=L;
     for(var i=0;i<16;i++) {
      if(!l.visible) return 0;
      if(typeof l.opacity!='undefined' && +l.opacity<=0) return 0;
      var p=l.parent;if(p===void || p===null) break;l=p;
     }
     return 1;
    } catch(e) {return 1;}
   } incontextof st;
   /* Text architecture ③, engines on the TextRender plugin (textrender.dll; Yuzusoft KiriKiri Z, live 千恋＊万花
      2026-11-14): the message layer's text is drawn natively into its textLayer, never through processCh / drawText.
      TextRender.done (wrapped once on the class, which reaches every instance) is followed by getCharacters(0, n):
      each entry has text, x, y (render box), cw, size. The box sits at the message layer's margins; PreRenderFontEx
      pads its glyph cells by resizePadding. Hiding = that textLayer at opacity 0 (only the dialogue is on it), back
      to the game's own opacity as soon as MeguLit stops asking. */
   st.trLayer=function(){
    try {
     var c=this.kag.current;if(c!==void && c!==null && isvalid c && typeof c.textLayer=='Object' && c.textLayer!==void && c.textLayer!==null) return c;
     var ms=this.kag.fore.messages;for(var i=0;i<ms.count;i++) {var L=ms[i];if(L.visible && typeof L.textLayer=='Object' && L.textLayer!==void && L.textLayer!==null) return L;}
    } catch(e) {}
    return void;
   } incontextof st;
   st.trOwn=function(inst,L){
    try {if(inst===L.textLayer || (typeof inst.textLayer=='Object' && inst.textLayer!==void && inst.textLayer===L.textLayer)) return true;
     /* 2026-11-19 live 千恋＊万花: the plugin's renderers are bound to no layer (no textLayer member); one is the dialogue's
        only while KAG is writing to that very message layer */
     return typeof inst.textLayer=='undefined' && L===this.kag.current;} catch(e) {return false;}
   } incontextof st;
   st.trRestore=function(){
    try {if(this.trOp!==void && isvalid this.trT) {if(this.trT.opacity==0) this.trT.opacity=this.trOp;}} catch(e) {}
    this.trOp=void;this.trT=void;
   } incontextof st;
   /* A TextRender buffer can hold both dialogue and clickable link text. Keep that buffer visible while
      the engine owns links; opacity zero would erase choices together with the dialogue. */
   st.trUi=function(L){try {return typeof L.numLinks!='undefined' && +L.numLinks>0;} catch(e) {return false;}} incontextof st;
   st.trHide=function(){
    try {
     if(typeof this.trRolesOff=='Object') this.trRolesOff();
     var L=this.trLayer();
     /* 2026-11-26 (integration live test, 死に逝く君、館に芽吹く憎悪, every line of 血塗れの男: trwhy switch cur=f0 owner=b0): the game writes the
        line on the back page and [trans] copies that page onto the front one, so the glyphs on screen are the front twin's, never rendered
        there. The record moves to the front twin and that one is hidden (same line, same boxes) instead of the line being retired */
     if(this.trRec!==void && L!==void && this.trOwner!==L && this.shown(L) && this.trTwin(this.trOwner,L)) {this.trRestore();this.trOwner=L;if(this.trAllL!==void) {this.trAllL=L;try {L.__mgTrAll=this.trAll;} catch(e) {}}this.trNote('carry');}
     if(this.trRec!==void && (L===void || this.trOwner!==L || !this.shown(L))) {this.trNote(L===void?'away':(this.trOwner!==L?'switch':'unshown'));this.trClear(this.trOwner);return;}
     if(L===void || this.trOwner!==L || this.trRec===void) {this.trRestore();return;}
     if(this.trUi(L)) {this.trClear(L);return;}
     var T=L.textLayer,on=this.hideOn();
     if(this.trUi(L)) on=false;
     if(this.trT!==void && this.trT!==T) this.trRestore();
     if(on) {if(this.trOp===void || this.trT!==T) {this.trT=T;this.trOp=T.opacity;}
      /* a value other than 0 was set by the game since the last tick (its text window came back after a scene change): that is the game's own opacity now */
      if(T.opacity!=0) this.trOp=T.opacity;if(T.opacity!=0) T.opacity=0;}
     else this.trRestore();
     /* the line on screen changes its hidden state without a new render: send its record again */
     var h=(on && T.opacity==0)?1:0;
     if(this.trRec!==void && h!=this.trRec[0]) {this.trRec[0]=h;var r=this.trRec;this.trKey='';this.report('ToMe_CHARS engine=krkr line='+r[1]+' hidden='+h+r[2]);}
    } catch(e) {}
   } incontextof st;
)MGLT", LR"MGLT(
   st.trTwin=function(a,b){try {var bk=this.kag.back.messages,fr=this.kag.fore.messages;for(var i=0;i<bk.count && i<fr.count;i++) if(bk[i]===a) return fr[i]===b;} catch(e) {}return false;} incontextof st;
   st.trNote=function(k){
    try {if(typeof this.trWhy!='Object' || this.trWhy===void) this.trWhy=%[];var n=(+this.trWhy[k])+1;this.trWhy[k]=n;
     if(n==1 || n==2 || n==4 || n==8 || n==16 || n==64 || n==256) this.report('ToMe_KRKR status trwhy '+k+'='+n+' sent='+(+this.charsSent));} catch(e) {}
   } incontextof st;
)MGLT", LR"MGLT(
   st.trClear=function(L){
    if(typeof this.linkRestore=='Object') this.linkRestore(L);
    try {L.__mgTrAll=void;} catch(e) {}
    if(this.trOwner!==L) return;
    var line=this.trRec!==void?this.trRec[1]:0,scr=this.screen();this.trRestore();
    this.trRec=void;this.trText='';this.trKey='';this.trPts=void;this.trCol=void;this.trAll=void;this.trAllL=void;
    if(line>0) this.report('ToMe_CHARS engine=krkr line='+line+' hidden=0 sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 n=0 rects= text=');
   } incontextof st;
   st.trDone=function(inst){
    try {
     /* 2026-11-19 why a TextRender line was not reported (live 千恋＊万花: no record at all, the reader stayed in its own box): counted per reason, on the status line */
     if(typeof this.trWhy!='Object' || this.trWhy===void) this.trWhy=%[];
     var L=this.trLayer();if(L===void) {this.trNote('layer');return;}if(!this.trOwn(inst,L)) {this.trNote('own');return;}
     var scr=this.screen();if(!(scr[1]>0)) {this.trNote('scr');return;}if(L.height<scr[1]*0.2) {this.trNote('small');return;}if(!this.shown(L)) {this.trClear(L);this.trNote('hid');return;}
     var cs=(inst.getCharacters incontextof inst)(0,100000);if(typeof cs!='Object' || cs===null) {this.trClear(L);this.trNote('empty');return;}
     if(cs.count==0) {this.trClear(L);this.trNote('empty');return;}
     if(cs.count>4000) {this.trClear(L);this.trNote('limit');return;}
     var a=this.abs(L),ox=a[0]+(+L.marginL),oy=a[1]+(+L.marginT),pad=0;
     try {var pf=L.textLayer._preRenderFontEx;if(typeof pf=='Object' && pf!==void && typeof pf.resizePadding=='Integer') pad=pf.resizePadding;} catch(e) {}
     var rs='',n=0,t='',ly=void,all=[],pts=[],top=0;
     for(var i=0;i<cs.count;i++) {
      var c=cs[i],ch=''+c.text;if(ch=='' || ch==' ' || ch=='　' || ch=="\t" || ch=="\n") continue;
      var y=+c.y;if(ly!==void && y!=ly) t+="\n";ly=y;t+=ch;
      if(n==0) top=[oy+y+pad,+c.size];
      rs+=(n>0?';':'')+int(ox+(+c.x))+','+int(oy+y+pad)+','+int(+c.cw)+','+int(+c.size);n++;
      if(all.count<4000) all.add([ox+(+c.x),oy+y+pad,+c.cw,+c.size,ch]);
     }
     /* 2026-11-21 (owner incr9, 千恋＊万花): a line written back blank (the hide fell back to write-back) lays out only spaces: counted, so the status line says so */
     if(n==0) {this.trClear(L);this.trNote('blank');return;}
     /* A mixed link buffer stays native. Retire its dialogue proof and retain glyphs only for the choice producer. */
     if(this.trUi(L)) {if(this.trOwner!==void) this.trClear(this.trOwner);this.trRestore();this.trAll=all;this.trAllL=L;L.__mgTrAll=all;return;}
     if(this.trOwner!==L) {if(this.trOwner!==void) this.trClear(this.trOwner);this.trRestore();this.trRec=void;this.trOwner=L;this.trText='';this.trKey='';}
     var flat=t.replace(/\n/g,'');
     var from=0;
     if(!(this.trText!='' && (flat.indexOf(this.trText)==0 || this.trText.indexOf(flat)==0))) {this.trLine++;this.trCol=void;this.trTry=0;}
     /* a page that grew by a sentence: its colour is that sentence's own (a read line above a new one keeps its yellow) */
     else if(flat.length>this.trText.length+1 && flat.indexOf(this.trText)==0) {from=this.trText.length;this.trCol=void;this.trTry=0;}
     for(var i=from;i<all.count && pts.count<6;i++) pts.add(all[i]);
     var T=L.textLayer,h=(this.hideOn() && T.opacity==0)?1:0,scr=this.screen();
     var over=this.cfg.nameEdge?this.trOver(L,top[0],top[1]):0;if(over>0) t=' over='+over+' text='+t;else t=' text='+t;
     var key=this.trLine+'|'+h+'|'+rs+'|'+t;if(key==this.trKey) return;this.trKey=key;this.trText=flat;this.charsSent++;if(this.cfg.window) this.goOn();
     this.trPts=pts;this.trAbsL=a;this.trTailA=' sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 n='+n+' rects='+rs;this.trTailB=t;
     var tail=this.trTailA+(this.trCol!==void?' color='+this.trCol:'')+this.trTailB;
      var record='ToMe_CHARS engine=krkr line='+(100000+this.trLine)+' hidden='+h+tail;
      /* The native report function drops records at 28000 UTF-16 units. Never hide a snapshot it cannot forward. */
      if(record.length>=28000) {this.trClear(L);this.trNote('wire');return;}
     this.trRec=[h,100000+this.trLine,tail];
      this.report(record);
     this.trAll=all;this.trAllL=L;
     /* Keep link characters with their actual message-layer owner, not whichever layer rendered last. */
     L.__mgTrAll=all;
     this.trHide();
    } catch(e) {try {if(L!==void && this.trOwner===L) this.trClear(L);} catch(ignored) {}this.charsErr='tr '+e.message;}
   } incontextof st;
)MGLT", LR"MGLT(
   /* 2026-11-19 live 死に逝く君、館に芽吹く憎悪: a TextRender game paints read lines yellow and new ones white without touching
      chColor, so the record carries the colour the glyphs really have: the most common opaque pixel inside the first
      characters' boxes of the (possibly opacity-0) text layer, sampled once the typewriter has drawn them. */
   st.trSample=function(){
    if(this.trRec===void || this.trCol!==void || this.trPts===void || this.trOwner===void) return;
    if(this.trTry===void) this.trTry=0;if(++this.trTry>40) return;
    var T=this.trOwner.textLayer;if(typeof T!='Object' || T===void || T===null) return;
    /* a text layer that is not a child of its message layer is that layer's own buffer, laid at the message layer's origin */
    var at=T.parent===this.trOwner?this.abs(T):this.trAbsL,cnt=%[],rep=%[],best='',bn=0,bestL='',bnL=0,lit=0,lv=-1,lb=0,w=+T.imageWidth,hh=+T.imageHeight,amin=this.trTry>10?0x40:0xc0,need=this.trPts.count<=4?3:6;
    for(var i=0;i<this.trPts.count;i++) {
     var p=this.trPts[i];
     for(var gy=1;gy<=6;gy++) for(var gx=1;gx<=6;gx++) {
      var x=int(p[0]-at[0]+p[2]*gx/7),y=int(p[1]-at[1]+p[3]*gy/7);
      if(x<0 || y<0 || x>=w || y>=hh) continue;
      var px=T.getMainPixel(x,y),rgb=px&0xffffff;
      /* a buffer drawn with holdAlpha keeps alpha 0: there the glyph body is its brightest pixel (edges blend to the background) */
      if(rgb!=0) {lit++;var lum=((rgb>>16)&255)+((rgb>>8)&255)+(rgb&255);if(lum>lv) {lv=lum;lb=rgb;}}
      /* a short sentence that fades in (live 死に逝く君: 窃盗。 器物破損。 got no colour) has few glyph pixels, still half transparent,
         in several anti-aliased shades: after a second half-transparent pixels count too (their colour is already the glyph's),
         and near shades are one colour (5 bits a channel, reported as the first full value seen) */
      if(((px>>24)&255)<amin) continue;
      var k=''+(((rgb>>19)&31)<<10 | ((rgb>>11)&31)<<5 | ((rgb>>3)&31)),c=cnt[k];if(c===void) {c=0;rep[k]=rgb;}c++;cnt[k]=c;if(c>bn) {bn=c;best=''+rep[k];}
      /* the most common colour that is not near black, kept apart: a dark outline can outnumber a thin fill */
      if(((rgb>>16)&255)+((rgb>>8)&255)+(rgb&255)>=144 && c>bnL) {bnL=c;bestL=''+rep[k];}
     }
    }
    /* opaque glyph pixels already have their final colour: taken at the first tick (live 死に逝く君: 父親が死んだ。 was on screen for
       170 ms and got none); the brightest-pixel fallback still waits for the typewriter and any fade-in */
    /* ToMe_KRKR colorlog: one diagnostic record a sentence, what the sampler saw (HookBridge writes it to the log). Its own
       record: the status line is left alone (a status change stopped this path on live 千恋＊万花, see the report). */
    if(this.trTry==20 && bn<need && lit<3) this.report('ToMe_KRKR colorlog line='+this.trRec[1]+' col=- try=20 opaque='+bn+'/'+need+' lit='+lit);
    if(bn<need && (lit<3 || this.trTry<3)) return; /* a few ticks in: the typewriter and any fade-in have drawn the first glyphs */
    var h='',v=bn>=need?+best:lb,dk=0;
    /* the outline or shadow pass is drawn first and is near black; the reader drops a near-black colour as an outline, which
       leaves the sentence with no colour at all. A brighter colour holding a third as many pixels is the text. */
    if(bn>=need && bestL!='' && bnL*3>=bn) {var bd=+best;if(((bd>>16)&255)+((bd>>8)&255)+(bd&255)<144) {v=+bestL;dk=1;}}
    for(var i=0;i<6;i++) {h='0123456789abcdef'.charAt(v&15)+h;v=v>>4;}
    this.report('ToMe_KRKR colorlog line='+this.trRec[1]+' col='+h+' try='+this.trTry+' opaque='+bn+'/'+need+' lit='+lit+' bright='+bnL+' dark='+dk);
    this.trCol=h;var r=this.trRec;r[2]=this.trTailA+' color='+h+this.trTailB;this.trKey='';
    this.report('ToMe_CHARS engine=krkr line='+r[1]+' hidden='+r[0]+r[2]);
   } incontextof st;
   st.trWrap=function(){
    try {
     if(this.trWrapped || typeof global.TextRender!='Object' || global.TextRender===void) return;
     if(typeof global.TextRender.done!='Object' || typeof global.TextRender.getCharacters!='Object') return;
     /* bound to no context, so `this` is the TextRender instance the game calls done on; installed once per run */
     if(typeof global.__megulitTrHook!='Object') global.__megulitTrHook=function(args*){
      var r=(global.__megulitTrDone incontextof this)(args*);
      try {var st=global.__megulitKrkrState;if(typeof st=='Object' && st!==void) st.trDone(this);} catch(e) {}
      return r;
     };
     var d=global.TextRender.done;
     if(typeof global.__megulitTrDone!='Object') global.__megulitTrDone=d;
     global.TextRender.done=(global.__megulitTrHook incontextof null);
     this.trWrapped=1;
    } catch(e) {this.charsErr='trwrap '+e.message;}
   } incontextof st;
)MGLT", LR"MGLT(
   /* engine-draw (docs/engine-draw-protocol.md, owner 2026-11-21: the game's own renderer draws MeguLit's dialogue; buttons
      and choices are only reported, never replaced). MeguLit writes the control file global.__megulitKrkrCtlPath (set by
      KrkrText.cpp, UTF-16LE, read every 500 ms; no file = the behaviour before engine-draw):
      roles: name plates (role=name), [link] text (role=choice, one record per link) and ButtonLayer captions (role=button)
      are reported as ToMe_CHARS with role / id / box. Older headers and replacement rows can still be read. */
   st.cfg=%['roles'=>0];st.ctlRaw='';st.ctlTick=0;st.uiLine=0;st.btnKey='';st.nameKey='';st.trLinkKey='';st.trAll=void;st.trAllL=void;
   /* KAG3 has no name role. Both processCh and drawText must agree about the small message layer. */
   /* #strings (2026-12-23, a KAG3 name macro): [emb] hands its whole string to one processCh, which draws it with one drawText. One box for
      several characters made the record unreadable and the sentence (a name, or a line with the player's name in it) had no place at all. */
   st.stringBoxes=function(rec,ch,L,cx,cy,size,role,sw,sh){
    var f=this.drawFont(L),at=cx,x=cx;if(rec.n>0 && cy!=rec.ly) rec.text+="\n";
    for(var i=0;i<ch.length;i++) {
     var c=ch.charAt(i),to=x+size;try {to=cx+(+f.getTextWidth(ch.substring(0,i+1)));} catch(e) {to=x+size;}if(!(to>x)) to=x+size;
     if(c!="\n" && c!="\r") {rec.text+=c;at=x;
      if(c!=' ' && c!='　' && c!="\t") {rec.rs+=(rec.cn>0?';':'')+int(x)+','+int(cy)+','+int(to-x)+','+int(size);rec.cn++;if(role=='line' && this.hideMsg()) rec.hc++;if(role=='name' && this.nameHide()) rec.nh++;}}
     x=to;
    }
    return at;
   } incontextof st;
   /* #namelayer (2026-12-23, a KAG3 game whose name plate is a message layer as tall as a text window, so its height does not tell):
      every sentence is [current layer=message1] name [current layer=message0] sentence. The name went out as a sentence of its own, was
      hidden with it and nothing drew it. Such a layer is a name plate from then on, on both pages, and goes the way of every name plate
      (nameLayer); what was already hidden on it is drawn as the game asked. A click wait on the layer says it carries sentences after all. */
   st.plates=[];
   st.isPlate=function(P){for(var i=0;i<this.plates.count;i++) if(this.plates[i]===P) return true;return false;} incontextof st;
   st.plateSeen=function(rec,cy){
    for(var i=0;i<this.recs.count;i++) {
     var r=this.recs[i];if(r===rec || r.n==0 || r.role!='line' || r.cn==0 || r.cn>16 || r.text.indexOf("\n")>=0) continue;
     if(!isvalid r.target || this.isPlate(r.target) || r.y0>=cy) continue;
     this.plates.add(r.target);
     var ps=[this.kag.fore.messages,this.kag.back.messages];
     for(var p=0;p<2;p++) for(var j=0;j<ps[p].count;j++) if(ps[p][j]===r.target && j<ps[1-p].count) this.plates.add(ps[1-p][j]);
     r.low=r.y1+r.size;r.n=0;r.text='';r.rs='';r.cn=0;r.hc=0;if(!this.nameHide()) this.giveLayer(r.target);
    }
   } incontextof st;
   /* a proportional face's boxes are its advances: the sentence's font size is said beside them (em=) */
   st.sizeWire=function(rec){
    var s=this.cfg.strings && rec.size>0?' em='+int(rec.size):'',low=this.cfg.nameRows?this.lowOver(rec):0;
    return low>0?s+' over='+int(low):s;
   } incontextof st;
   /* the lower edge of the name the game draws right over a sentence (over=): a reading of the first row takes the room between the two */
   st.plateLow=function(rec,lm,oy){var L=rec.target;rec.low=this.abs(L)[1]+(lm?L.lineLayer.top+(+L.lineLayerBase):oy+(+L.fontSize));rec.cleared=false;} incontextof st;
   st.lowOver=function(rec){
    var low=0;
    for(var i=0;i<this.recs.count;i++) {var r=this.recs[i];if(r!==rec && r.low>low && !r.cleared && r.low<=rec.y0+rec.size*0.4 && r.low>rec.y0-rec.size*2 && isvalid r.target && this.shown(r.target)) low=r.low;}
    return low;
   } incontextof st;
   st.plateWait=function(){
    var c=this.kag.current;if(!this.plates.count || !this.isPlate(c)) return;
    var ps=[this.kag.fore.messages,this.kag.back.messages],o=void;
    for(var p=0;p<2;p++) for(var j=0;j<ps[p].count;j++) if(ps[p][j]===c && j<ps[1-p].count) o=ps[1-p][j];
    for(var i=this.plates.count-1;i>=0;i--) if(this.plates[i]===c || this.plates[i]===o) this.plates.erase(i);
   } incontextof st;
   st.nameLayer=function(P,sh){return sh>0 && P.height<sh*0.2 || this.plates.count>0 && this.isPlate(P);} incontextof st;
   /* ruby-v1, shared with TextRender: [[rect codepoint start,length,reading],...]. No pixel/hide authority. */
   st.rubyWire=function(spans){
    if(typeof spans!='Object' || spans===void || spans===null || spans.count==0 || spans.count>64) return '';
    var out='',end=0;
    for(var i=0;i<spans.count;i++) {
     var s=spans[i];if(typeof s!='Object' || s.count!=3) return '';
     var start=+s[0],len=+s[1],rd=s[2];if(start!=int(start) || len!=int(len) || start<end || len<1 || len>80 || start+len>4000 || typeof rd!='String' || rd=='' || rd.length>320) return '';
     var hex='',cp=0;
     for(var j=0;j<rd.length;j++) {
      var c=rd.charAt(j),u=#c;if(u<32 || (u>=127 && u<=159)) return '';
      if(u>=0xd800 && u<=0xdbff) {if(j+1>=rd.length) return '';var next=rd.charAt(j+1),v=#next;if(v<0xdc00 || v>0xdfff) return '';}
      else if(u>=0xdc00 && u<=0xdfff) {if(j==0) return '';var prev=rd.charAt(j-1),v=#prev;if(v<0xd800 || v>0xdbff) return '';}
      if(!(u>=0xdc00 && u<=0xdfff)) cp++;if(cp>160) return '';
      var h='';for(var k=0;k<4;k++) {h='0123456789abcdef'.charAt(u&15)+h;u=u>>4;}hex+=h;
     }
     out+=(i>0?'|':'')+int(start)+':'+int(len)+':'+hex;if(out.length>8192) return '';end=start+len;
    }
    return out!=''?' ruby='+out:'';
   } incontextof st;
)MGLT", LR"MGLT(
   /* #window gone (the profile changed in the run, or MeguLit stopped asking): a stop already said is taken back, or the kernel and the
      bridge go on taking every line for a page of a standing script (nothing reports stopped=0 without #window) */
   st.ctlOff=function(){this.cfg=%['roles'=>0];if(this.stopped) this.stopSay(0,0);} incontextof st;
   st.ctl=function(){
    var p=global.__megulitKrkrCtlPath;if(typeof p!='String' || p=='') {this.ctlOff();return;}
    var a;try {a=[].load(p);} catch(e) {this.ctlRaw='';this.ctlOff();return;}
    var raw=a.join("\n");if(raw==this.ctlRaw) return;this.ctlRaw=raw;
    if(a.count<1 || a.count>4000 || raw.length>524288) {this.ctlOff();return;}
    var t=''+a[0];if(t.length>0 && #t==0xfeff) t=t.substring(1);
    if(t!='#cfg' && t.substring(0,5)!='#cfg ') {this.ctlOff();return;}
    if(t.length>100) {this.ctlOff();return;}
    var c=%['roles'=>0],seen=0,tail=t.substring(4);
    while(tail!='') {
     if(tail.charAt(0)!=' ') {this.ctlOff();return;}tail=tail.substring(1);var cut=tail.indexOf(' '),one=cut<0?tail:tail.substring(0,cut);tail=cut<0?'':tail.substring(cut);
     var bit=0;if(one=='roles=0' || one=='roles=1') {bit=1;c.roles=one=='roles=1'?1:0;}
     else if(one=='embed=0' || one=='embed=1') bit=2;
     else if(one=='zh=0' || one=='zh=1') bit=4;
     else if(one=='advhdInput=0' || one=='advhdInput=1') bit=8;
     else {this.ctlOff();return;}
     if((seen&bit)!=0) {this.ctlOff();return;}seen=seen|bit;
    }
    for(var i=1;i<a.count;i++) {
     t=''+a[i];if(t=='') continue;
     if(t.indexOf('#cfg')==0) {this.ctlOff();return;}
     if(t.charAt(0)=='#') {
      if(t=='#clearline') c.clear=1;
      else if(t=='#giveback') c.giveBack=1;
      else if(t=='#linenowait') c.lineNoWait=1;
      else if(t=='#typed') c.typed=1;
      else if(t=='#strings') c.strings=1;
      else if(t=='#namelayer') c.nameRows=1;
      else if(t=='#nameedge') c.nameEdge=1;
      else if(t=='#window') c.window=1;
      else if(t=='#hidename') c.hideName=1;
      else if(t=='#krkrlinks') c.hideLinks=1;
      else if(t=='#backlog') c.backlog=1;
      else if(t=='#krkrhistory') c.historyRows=1;
      else if(t.indexOf('#choiceframe ')==0) {try {if(typeof c.choiceFrames!='Object') c.choiceFrames=[];if(c.choiceFrames.count<20) c.choiceFrames.add(new global.RegExp(t.substring(13)));} catch(e) {}}
      continue;
     }
    }
    this.cfg=c;if(this.stopped && !c.window) this.stopSay(0,0);
   } incontextof st;
   /* ---- roles: [link] text ---- */
   st.linkCh=function(rec,L,id,ch,cx,cy,size,sw,sh){
    /* KAG3: inLink is 0 inside every link, numLinks counts the ones before it */
    if(this.cfg.lineNoWait && id===0 && typeof L.numLinks!='undefined') id=+L.numLinks;
    if(rec.lk===void || rec.lk===null) rec.lk=%[];
    var o=rec.lk[id],first=o===void;if(first) {o=%['bx'=>[],'cn'=>0,'t'=>'','x0'=>cx,'y0'=>cy,'x1'=>cx,'y1'=>cy,'ly'=>cy];rec.lk[id]=o;}
    rec.lkDirty=1;rec.lkQuiet=0;rec.lkSw=sw;rec.lkSh=sh;
    /* a centred or right-aligned row moves with every character KAG adds to it (MessageLayer.getLineLayerLeftOffset): the characters before
       this one stand where the row is now, not where they were drawn (2026-12-26, ファタモルガーナの館: the options' boxes began in their middle) */
    try {if(typeof L.lineLayer=='Object' && L.lineLayer!==void && L.lineLayer!==null) {var at=+L.lineLayer.left;if(rec.lkRow!==void && rec.lkRow==cy && at!=rec.lkLeft) this.linkMove(rec,cy,at-rec.lkLeft);rec.lkRow=cy;rec.lkLeft=at;}} catch(e) {}
    if(ch=="\n" || ch=="\r" || ch==' ' || ch=='　' || ch=="\t") return;
    var cw=size;try {cw=+this.drawFont(L).getTextWidth(ch);} catch(e) {cw=size;}if(!(cw>0)) cw=size;
    if(o.cn>0 && cy!=o.ly) o.t+="\n";o.ly=cy;o.t+=ch;
    if(o.cn==0) o.x0=cx;o.bx.add([cx,cy,cw,size]);o.cn++;
    if(cx<o.x0) o.x0=cx;if(cy<o.y0) o.y0=cy;if(cx+cw>o.x1) o.x1=cx+cw;if(cy+size>o.y1) o.y1=cy+size;
    /* #linenowait alone: the row's place is asked for at once, and its first character has it (id ends in '.': the text is not whole) */
    if(first && !this.cfg.roles) this.sendLinks(rec,id);
   } incontextof st;
   st.linkMove=function(rec,y,by){
    var ks=[];ks.assign(rec.lk);
    for(var i=0;i+1<ks.count;i+=2) {
     var o=ks[i+1],b=o.bx;if(b.count==0) continue;
     for(var j=0;j<b.count;j++) if(b[j][1]==y) b[j][0]+=by;
     o.x0=b[0][0];o.x1=b[0][0]+b[0][2];
     for(var k=1;k<b.count;k++) {if(b[k][0]<o.x0) o.x0=b[k][0];if(b[k][0]+b[k][2]>o.x1) o.x1=b[k][0]+b[k][2];}
    }
   } incontextof st;
   st.linkRects=function(b){var s='';for(var i=0;i<b.count;i++) s+=(i>0?';':'')+int(b[i][0])+','+int(b[i][1])+','+int(b[i][2])+','+int(b[i][3]);return s;} incontextof st;
   st.layerIx=function(rec){for(var i=0;i<this.recs.count;i++) if(this.recs[i]===rec) return i;return 0;} incontextof st;
   /* one snapshot = every link of the layer under one line number; the reader replaces its older snapshot with it */
   st.sendLinks=function(rec,begun){
    rec.lkDirty=0;rec.lkOff=0;if(rec.lk===void || rec.lk===null) return;
    var ix=this.layerIx(rec),line=++this.uiLine,ks=[],kl=-1;ks.assign(rec.lk);
    try {if(typeof rec.target.keyLink=='Integer') kl=+rec.target.keyLink;} catch(e) {}
    for(var i=0;i+1<ks.count;i+=2) {
     var id=ks[i],o=ks[i+1];if(o.cn==0) continue;
     this.report('ToMe_CHARS engine=krkr line='+line+' hidden=0 sw='+int(rec.lkSw)+' sh='+int(rec.lkSh)+' vx=0 vy=0 vw=0 vh=0 n='+o.cn+' rects='+this.linkRects(o.bx)+' role=choice id=L'+ix+':'+id+(begun!==void && ''+begun==''+id?'.':'')+' box='+int(o.x0)+','+int(o.y0)+','+int(o.x1-o.x0)+','+int(o.y1-o.y0)+(kl>=0?' sel='+(kl==+id?1:0):'')+' text='+o.t);
    }
   } incontextof st;
   /* the layer was cleared: its links are gone (an empty snapshot) */
   st.linkClear=function(rec){
    if(rec.lk===void || rec.lk===null) return;rec.lk=void;rec.lkDirty=0;rec.lkRow=void;if(!rec.lkOff) this.linkGone(rec);
   } incontextof st;
   /* the layer with the options left the screen without being cleared (a transition to the other page, the player hiding the text window):
      the options go with it, and are told again when it is back (2026-12-26, ファタモルガーナの館: they stood over the next two lines) */
   st.linkTick=function(){
    for(var i=0;i<this.recs.count;i++) {
     var r=this.recs[i];if(r.lk===void || r.lk===null || r.lkDirty || !isvalid r.target) continue;
     if(this.shown(r.target)) {if(r.lkOff) this.sendLinks(r);}
     else if(!r.lkOff) {r.lkOff=1;this.linkGone(r);}
    }
   } incontextof st;
   st.linkGone=function(rec){
    var scr=this.screen();
    this.report('ToMe_CHARS engine=krkr line='+(++this.uiLine)+' hidden=0 sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 n=0 rects= role=choice id=L'+this.layerIx(rec)+': box=0,0,0,0 text=');
   } incontextof st;
   /* ---- roles: ButtonLayer captions on the front page (text buttons; picture buttons carry no text) ---- */
   st.btnWalk=function(L,d,out){
    try {
     if(L===void || L===null || d>6 || out.count>=40 || !isvalid L || !L.visible) return;
     var isB=0;try {isB=(L instanceof "ButtonLayer")?1:0;} catch(e) {isB=0;}
     if(isB && typeof L.caption=='String' && L.caption!='') {var a=this.abs(L);out.add('box='+int(a[0])+','+int(a[1])+','+int(L.width)+','+int(L.height)+' text='+L.caption);}
     var c=L.children;if(typeof c!='Object' || c===void || c===null) return;
     for(var i=0;i<c.count && i<128;i++) this.btnWalk(c[i],d+1,out);
    } catch(e) {}
   } incontextof st;
   st.btnScan=function(){
    var out=[],key='',scr=this.screen();
    this.btnWalk(this.kag.fore.base,0,out);
    for(var i=0;i<out.count;i++) key+=out[i]+"\x01";
    if(key==this.btnKey) return;this.btnKey=key;
    var line=++this.uiLine,head='ToMe_CHARS engine=krkr line='+line+' hidden=0 sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 n=0 rects= role=button';
    if(out.count==0) {this.report(head+' box=0,0,0,0 text=');return;}
    for(var i=0;i<out.count;i++) this.report(head+' id=B'+i+' '+out[i]);
   } incontextof st;
)MGLT", LR"MGLT(
)MGLT", LR"MGLT(
   /* ---- engine-draw, KiriKiri Z TextRender (Yuzusoft; members read from 千恋＊万花's MessageLayer / TextRender bytecode: nameLayer,
      processNameText, links / numLinks / keyLink, defaultChColor / defaultEdge / defaultEdgeColor / defaultRubySize) ---- */
   /* name plate: the name the layer was given (processNameText / processName, wrapped on the instance, the game's own method
      always called) and the plate's box; one snapshot per change, an empty one when the plate goes */
   st.nameWrap=function(L){
    try {
     if(typeof L.__mgName!='undefined') return;L.__mgName='';
     var names=['processNameText','processName'];
     for(var i=0;i<names.count;i++) {
      var n=names[i];if(typeof L[n]!='Object') continue;
      var old=L[n],o=%['L'=>L,'old'=>old];
      o.fn=function(args*){try {var a=args.count>0?args[0]:void;var s=(typeof a=='String')?a:((typeof a=='Object' && a!==void && a!==null && typeof a.text=='String')?a.text:'');if(typeof a=='String' || (typeof a=='Object' && a!==void && a!==null && typeof a.text=='String')) this.L.__mgName=s;} catch(e) {}var r=(this.old incontextof this.L)(args*);try {var st=global.__megulitKrkrState;if(typeof st=='Object' && st!==void && st.cfg.hideName) st.nameTake(this.L);} catch(e) {}return r;} incontextof o;
      L[n]=o.fn;
     }
    } catch(e) {}
   } incontextof st;
   st.nameScan=function(){
    var out='',ix=0,scr=this.screen(),ms=this.kag.fore.messages,hid=0,col='';
    for(var i=0;i<ms.count && i<8;i++) {
     var L=ms[i];if(!isvalid L || typeof L.textLayer!='Object') continue;this.nameWrap(L);
     var nl=void;try {nl=L.nameLayer;} catch(e) {nl=void;}
     var t=''+L.__mgName;if(t=='' || nl===void || nl===null || !isvalid nl || !nl.visible || !this.shown(L)) continue;
     var a=this.nameAbs(nl,L),m=void;try {if(typeof L.__mgNm=='Object' && L.__mgNm!==void) m=L.__mgNm;} catch(e) {m=void;}
     if(m!==void) {hid=1;if(m[4]>=0) col=' color='+this.hex(m[4],6);out='box='+int(a[0]+m[0])+','+int(a[1]+m[1])+','+int(m[2]-m[0])+','+int(m[3]-m[1])+' text='+this.nameText(nl,t,m[2]-m[0]);}
     else out='box='+int(a[0])+','+int(a[1])+','+int(nl.width)+','+int(nl.height)+' text='+t;
     ix=i;break;
    }
    var key=(hid?'1'+col:'')+out;if(key==this.nameKey) return;this.nameKey=key;
    var head='ToMe_CHARS engine=krkr line='+(++this.uiLine)+' hidden='+hid+' sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 n=0 rects='+col+' role=name';
    this.report(head+(out==''?' id=N: box=0,0,0,0 text=':' id=N:'+ix+' '+out));
   } incontextof st;
   /* Only the text child is ours to dim. KAG's message layer still owns the link rectangles, cursor and input. */
   st.linkPaint=[];
   st.linkRestore=function(owner){
    var keep=[];
    for(var i=0;i<this.linkPaint.count;i++){
     var p=this.linkPaint[i];if(owner!==void && p[0]!==owner) {keep.add(p);continue;}
     try {var T=p[1];if(isvalid T && T.opacity==0) T.opacity=p[2];} catch(e) {}
    }
    this.linkPaint=keep;
   } incontextof st;
   /* Retire only TextRender-owned UI groups on permission loss. KAG's L groups and buttons have their own producers. */
   st.trRolesOff=function(){
    if(typeof this.cfg!='Object') return;
    if(this.linkPaint.count && (!this.cfg.hideLinks || !this.hideOn())) this.linkRestore();
    if(this.cfg.roles) return;
    var prev=this.cfg.hideLinks?void:this.trLinkGroups,named=typeof this.nameKey=='String' && this.nameKey!='' && !this.cfg.hideName;
    if(!named && (typeof prev!='Object' || prev===void || prev.count==0)) return;
    var scr=this.screen(),head='ToMe_CHARS engine=krkr line='+(++this.uiLine)+' hidden=0 sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 n=0 rects=';
    if(named) this.nameKey='';
    if(!this.cfg.hideLinks) {this.trLinkKey='';this.trLinkGroups=[];}
    if(named) this.report(head+' role=name id=N: box=0,0,0,0 text=');
    if(typeof prev=='Object' && prev!==void) for(var i=0;i<prev.count;i++) this.report(head+' role=choice id=K'+prev[i]+': box=0,0,0,0 text=');
   } incontextof st;
   /* KAG links on a TextRender layer: the hot spots (links[i].x / y / w / h, one entry a row) and the characters inside them */
   st.trLinkScan=function(){
    var scr=this.screen(),ms=this.kag.fore.messages,items=[],groups=[],key='',hide=this.cfg.hideLinks && this.hideOn();
    var dims=' sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 ';
    var saved=this.linkPaint,keep=[],used=[];
    for(var i=0;i<ms.count && i<8;i++) {
     var L=ms[i];if(!isvalid L || typeof L.textLayer!='Object' || !this.shown(L)) continue;
     var n=0;try {n=+L.numLinks;} catch(e) {n=0;}if(!(n>0) || typeof L.links!='Object') continue;
     var a=this.abs(L),kl=-1;try {if(typeof L.keyLink!='undefined') kl=+L.keyLink;} catch(e) {}
     var start=items.count,covered=[],complete=hide && n<=16,all=void;
     try {if(typeof L.__mgTrAll=='Object') all=L.__mgTrAll;} catch(e) {}
     if(all===void && this.trAllL===L) all=this.trAll;
     for(var j=0;j<n && j<16;j++) {
      var lk=L.links[j];if(lk===void || lk===null || typeof lk.x!='Object') continue;
      var x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
      for(var r=0;r<lk.x.count;r++) {var x=a[0]+(+lk.x[r]),y=a[1]+(+lk.y[r]),w=+lk.w[r],hh=+lk.h[r];if(x<x0) x0=x;if(y<y0) y0=y;if(x+w>x1) x1=x+w;if(y+hh>y1) y1=y+hh;}
      if(!(x1>x0)) continue;
      /* Test each engine hot-spot row separately. Its union box can contain unrelated text between rows. */
      var t='',rs='',cn=0,ly=void;if(all!==void) for(var c=0;c<all.count;c++) {var q=all[c],cx=q[0]+q[2]/2,cy=q[1]+q[3]/2,inside=false;
       for(var r=0;r<lk.x.count;r++) {var x=a[0]+(+lk.x[r]),y=a[1]+(+lk.y[r]);if(cx>=x && cx<x+(+lk.w[r]) && cy>=y && cy<y+(+lk.h[r])) {inside=true;break;}}
       if(inside) {
        if(complete) {
         if(c<covered.count && covered[c]) complete=false;
         if(q[0]<0 || q[1]<0 || int(q[2])<=0 || int(q[3])<=0 || q[0]+q[2]>scr[0] || q[1]+q[3]>scr[1] || q[4].length!=1) complete=false;
         covered[c]=1;
        }
        if(ly!==void && q[1]!=ly) t+="\n";ly=q[1];t+=q[4];rs+=(cn>0?';':'')+int(q[0])+','+int(q[1])+','+int(q[2])+','+int(q[3]);cn++;}}
      if(t=='') continue;
      var seen=false;for(var g=0;g<groups.count;g++) if(groups[g]==i) seen=true;if(!seen) groups.add(i);
      var rec='n='+cn+' rects='+rs+' role=choice id=K'+i+':'+j+' box='+int(x0)+','+int(y0)+','+int(x1-x0)+','+int(y1-y0)+(kl>=0?' sel='+(kl==j?1:0):'')+' text='+t;items.add(rec);
      if(cn>200 || rec.length>=28000) complete=false;
     }
     /* A caption gap, overlapping hit boxes, or one unrelated glyph keeps the entire buffer native. */
     var hid=0;
     if(complete && items.count-start==n && all!==void && covered.count==all.count) {
      for(var c=0;c<all.count;c++) if(!covered[c]) complete=false;
      var T=L.textLayer;
      if(complete && T!==L) {
       if(T.opacity>0) {saved.add([L,T,T.opacity]);T.opacity=0;}
       if(T.opacity==0) for(var z=saved.count-1;z>=0;z--) if(saved[z][0]===L && saved[z][1]===T) {
        if(!hid) keep.add(saved[z]);used[z]=1;hid=1;
       }
      }
     }
     for(var j=start;j<items.count;j++) {items[j]=' hidden='+hid+dims+items[j];key+=items[j];}
    }
    this.linkPaint=[];
    for(var z=0;z<saved.count;z++) if(z>=used.count || !used[z]) this.linkPaint.add(saved[z]);
    this.linkRestore();this.linkPaint=keep;
    if(key==this.trLinkKey) return;this.trLinkKey=key;
    var prev=this.trLinkGroups;this.trLinkGroups=groups;
    var head='ToMe_CHARS engine=krkr line='+(++this.uiLine);
    if(typeof prev=='Object' && prev!==void) for(var p=0;p<prev.count;p++) {var seen=false;for(var g=0;g<groups.count;g++) if(groups[g]==prev[p]) seen=true;if(!seen) this.report(head+' hidden=0'+dims+'n=0 rects= role=choice id=K'+prev[p]+': box=0,0,0,0 text=');}
    if(items.count==0) return;
    for(var i=0;i<items.count;i++) this.report(head+items[i]);
   } incontextof st;
)MGLT", LR"MGLT(
   /* ---- draw.hideNames on the TextRender route (live 千恋＊万花 2026-12-08: the plate is MessageLayer.nameLayer, a RelativeLayer of its own
      (MyCustomNameLayer, 792x53 at 450,13 beside a message layer at 0,817, no children); at opacity 0 the name was gone and nothing else).
      The name's pixels are taken off the plate the moment the game has drawn them: copied into a layer of ours, the plate cleared, and put
      back when MeguLit stops asking. The plate's opacity, visibility and place are never touched, so the game's fades and moves run as
      always; the record carries the ink's box, its colour and hidden=1, and the reader draws the name there ---- */
   st.nmAny=0;
   st.nameAbs=function(nl,L){
    try {if(nl.parent===L) return this.abs(nl);
     /* a RelativeLayer: left / top are relative to its owner message layer, whatever its parent is */
     var o=L;try {if(typeof nl.owner=='Object' && nl.owner!==void && nl.owner!==null && isvalid nl.owner) o=nl.owner;} catch(e) {o=L;}
     var a=this.abs(o);return [a[0]+(+nl.left),a[1]+(+nl.top)];} catch(e) {return this.abs(nl);}
   } incontextof st;
   /* what is drawn on a plate: [x0,y0,x1,y1,rrggbb or -1] of its pixels (every sx-th column of every sy-th row), void when it is empty;
      quick = stop at the first pixel found */
   st.nameInk=function(B,sx,sy,quick){
    var w=+B.imageWidth,h=+B.imageHeight;if(!(w>0) || !(h>0) || w>4096 || h>1024) return void;
    var x0=w,y0=h,x1=-1,y1=-1,cnt=%[],rep=%[],best='',bn=0;
    for(var y=0;y<h;y+=sy) for(var x=0;x<w;x+=sx) {
     /* a layer's alpha is its mask (getMaskPixel); getMainPixel gives the colour alone (official KiriKiri Z 1.4.0r2: a pixel filled with
        0xff112233 reads back 0x112233) */
     if(+B.getMaskPixel(x,y)<0x60) continue;
     if(quick) return [x,y,x+1,y+1,-1];
     if(x<x0) x0=x;if(x>x1) x1=x;if(y<y0) y0=y;if(y>y1) y1=y;
     var rgb=B.getMainPixel(x,y)&0xffffff;if(((rgb>>16)&255)+((rgb>>8)&255)+(rgb&255)<144) continue; /* an outline or a shadow is not the text's colour */
     var k=''+(((rgb>>19)&31)<<10 | ((rgb>>11)&31)<<5 | ((rgb>>3)&31)),c=cnt[k];if(c===void) {c=0;rep[k]=rgb;}c++;cnt[k]=c;if(c>bn) {bn=c;best=''+rep[k];}
    }
    if(x1<0) return void;
    /* the ink reaches at most one step less than a whole step past the outermost samples */
    return [x0>=sx?x0-sx+1:0,y0>=sy?y0-sy+1:0,x1+sx<w?x1+sx:w,y1+sy<h?y1+sy:h,best!=''?+best:-1];
   } incontextof st;
   /* #nameedge: the lower edge of the name the game draws itself over the first row of a sentence (over=; the plate is a layer of its own, whose
      box is taller than its writing: the ink counts). 0: no name, not shown, away from the row, or taken off by us. Read once for a line, a
      plate found empty is looked at again (every 12th pixel of every 6th row) */
   st.trOver=function(L,y,size){
    try {
     var nl=L.nameLayer;if(typeof nl!='Object' || nl===void || nl===null || !isvalid nl || !nl.visible) return 0;
     if(typeof L.__mgNm=='Object' && L.__mgNm!==void) return 0;
     if(this.overLine!=this.trLine || this.overOf!==nl) {this.overLine=this.trLine;this.overOf=nl;this.overAt=0;}
     if(!(this.overAt>0)) {
      if(this.nameInk(nl,12,6,true)===void) return 0;
      var ink=this.nameInk(nl,3,2,false);if(ink===void) return 0;
      this.overAt=this.nameAbs(nl,L)[1]+ink[3];
     }
     return this.overAt<=y+size*0.4 && this.overAt>y-size*2?int(this.overAt):0;
    } catch(e) {return 0;}
   } incontextof st;
   /* the string on the plate: what the game handed over, the plate's own currentName, or the name in the plate's brackets (千恋＊万花 draws
      【 将臣 】 for 将臣): the candidate the plate's font measures closest to the ink. A bracket's ink fills only its inner half, so half an
      em comes off the measure at each bracketed end (real font on KiriKiri Z: 【 将臣 】 measures 195, its ink is 161 wide) */
   st.nameText=function(nl,s,inkW){
    var c=[],best=''+s,bd=1e9;
    try {if(typeof nl.currentName=='String' && nl.currentName!='') c.add(''+nl.currentName);} catch(e) {}
    c.add(''+s);c.add('【'+s+'】');c.add('【 '+s+' 】');
    var em=0;try {em=+nl.font.height;if(em<0) em=-em;} catch(e) {em=0;}
    for(var i=0;i<c.count;i++) {var tw=0,t=c[i];try {tw=+nl.font.getTextWidth(t);} catch(e) {tw=0;}if(!(tw>0)) continue;
     if('「『（【［〈《'.indexOf(t.charAt(0))>=0) tw-=em/2;if('」』）】］〉》'.indexOf(t.charAt(t.length-1))>=0) tw-=em/2;
     var d=tw>inkW?tw-inkW:inkW-tw;if(d<bd) {bd=d;best=t;}}
    return best;
   } incontextof st;
   st.nameTake=function(L){
    try {
     var nl=void;try {nl=L.nameLayer;} catch(e) {nl=void;}
     if(nl===void || nl===null || !isvalid nl) return;
     if(!this.cfg.hideName || !this.nameHide()) {this.nameGive(L);return;}
     var ink=this.nameInk(nl,3,2,false);
     if(ink===void) return; /* nothing drawn since the plate was emptied (by us, or by the game for a line without a speaker) */
     var w=int(+nl.imageWidth),h=int(+nl.imageHeight),b=void;
     try {if(typeof L.__mgNmB=='Object' && L.__mgNmB!==void && isvalid L.__mgNmB) b=L.__mgNmB;} catch(e) {b=void;}
     if(b===void) {b=new global.Layer(this.kag,this.kag.primaryLayer);b.visible=false;L.__mgNmB=b;}
     b.setImageSize(w,h);b.copyRect(0,0,nl,0,0,w,h);
     nl.fillRect(0,0,w,h,0);
     L.__mgNm=[ink[0],ink[1],ink[2],ink[3],ink[4],w,h];this.nmAny=1;
     this.nameScan();
    } catch(e) {this.charsErr='name '+e.message;}
   } incontextof st;
   /* MeguLit stopped asking: the name goes back on the plate we emptied, when the game has not drawn on it since */
   st.nameGive=function(L){
    try {
     if(typeof L.__mgNm!='Object' || L.__mgNm===void) return;
     var m=L.__mgNm,nl=L.nameLayer,b=void;L.__mgNm=void;
     if(typeof L.__mgNmB=='Object' && L.__mgNmB!==void && L.__mgNmB!==null) b=L.__mgNmB;
     if(nl===void || nl===null || b===void || !isvalid nl || !isvalid b) return;
     if(int(+nl.imageWidth)==m[5] && int(+nl.imageHeight)==m[6] && this.nameInk(nl,12,6,true)===void) nl.copyRect(0,0,b,0,0,m[5],m[6]);
    } catch(e) {}
   } incontextof st;
   /* every tick while the key is on (and once more after it went off): both pages' plates, so a name the game draws by another way than
      processName, or on the back page before a transition, is taken too */
   st.nameWatch=function(){
    var pages=[this.kag.fore,this.kag.back],hide=this.cfg.hideName && this.nameHide();
    for(var p=0;p<pages.count;p++) {
     var ms=void;try {ms=pages[p].messages;} catch(e) {ms=void;}if(typeof ms!='Object' || ms===void || ms===null) continue;
     for(var i=0;i<ms.count && i<8;i++) {
      var L=ms[i];if(!isvalid L || typeof L.textLayer!='Object') continue;this.nameWrap(L);
      if(!hide) {this.nameGive(L);continue;}
      var nl=void;try {nl=L.nameLayer;} catch(e) {nl=void;}
      if(nl!==void && nl!==null && isvalid nl && this.nameInk(nl,12,6,true)!==void) this.nameTake(L);
     }
    }
    if(!hide) this.nmAny=0;
    this.nameScan();
   } incontextof st;
)MGLT", LR"MGLT(
   /* draw.backlogSignal (the backlog channel, docs/hide-layers.md): KAG's own flag for its message history page (MainWindow.historyShowing,
      KAG3 and the Yuzusoft KAG alike, read in ファタモルガーナの館's MainWindow.tjs and live in 千恋＊万花) is followed every tick; a change is
      said once as ToMe_ENGINE_LOG engine=krkr ev=open|close. The key going off while the page is up says close */
   st.logOpen=0;st.historyPaint=void;st.historyKey='';
   st.historyRestore=function(){
    var p=this.historyPaint;this.historyPaint=void;
    if(p!==void) {try {var M=p[0];if(isvalid M && M.opacity==0) M.opacity=p[1];} catch(e) {}}
    if(this.historyKey!='') {
     this.historyKey='';
     var scr=this.screen();
     this.report('ToMe_CHARS engine=krkr line='+(++this.uiLine)+' hidden=0 sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 n=0 rects= role=log id=H: box=0,0,0,0 text=');
    }
   } incontextof st;
   /* ExtendedHistoryLayer has a hit-transparent child for the text alone. Use the
      same visible line range and indent as the engine. Never fade the parent. */
   st.historyScan=function(){
    var H=this.kag.historyLayer;
    if(typeof H!='Object' || !isvalid H || !H.visible || H.verticalView) return 0;
    var M=H.messageLayer;
    if(typeof M!='Object' || !isvalid M || M===H || M.parent!==H || !M.visible || M.hitThreshold!=256) return 0;
    var p=this.historyPaint;
    if(p!==void && (p[0]!==M || M.opacity!=0)) this.historyRestore();
    if(this.historyPaint===void && !(M.opacity>0)) return 0;
    var top=+H.controlHeight+(+H.marginT),left=+H.marginL,step=+H.lineHeight,at=+H.dispStart;
    var count=H.everypage?+H.repageLine:(H.dataLines<H.dispLines?+H.dataLines:+H.dispLines);
    var page=H.everypage?H.getPage(at):void,sz=+M.font.height;if(sz<0) sz=-sz;
    if(!(sz>0 && step>=sz && at>=0 && count>0 && count<=64 && top>=0 && left>=0)) return 0;
    var scr=this.screen(),a=this.abs(M),rows=[],dims=' hidden=1 sw='+int(scr[0])+' sh='+int(scr[1])+' vx=0 vy=0 vw=0 vh=0 ',key=dims;
    for(var i=0;i<count;i++){
     var t=H.everypage?page[i]:H.getLine(at+i);
     if(typeof t!='String' || t.length>200) return 0;
     if(t=='') continue;
     var x=left+(H.everypage?+H.getLineStart2(at,i):+H.getLineStart(at+i)),y=top+step*i;
     var px=a[0]+x,py=a[1]+y,w=0,rects='';
     if(!(x>=0 && px>=0 && py>=0 && y+sz<=M.height && py+sz<=scr[1])) return 0;
     for(var j=0;j<t.length;j++){
      var c=t.charAt(j);if(#c<32 || (#c>=0xd800 && #c<=0xdfff)) return 0;
      var end=+M.font.getTextWidth(t.substring(0,j+1));
      if(!(end>w && x+end<=M.width && px+end<=scr[0])) return 0;
      rects+=(j?';':'')+int(px+w)+','+int(py)+','+int(end-w)+','+int(sz);w=end;
     }
     var row='n='+t.length+' rects='+rects+' role=log id=H:'+i+' box='+int(px)+','+int(py)+','+int(w)+','+int(sz)+' text='+t;
     rows.add(row);key+=row;
    }
    if(rows.count==0) return 0;
    if(this.historyPaint===void) {this.historyPaint=[M,M.opacity];M.opacity=0;if(M.opacity!=0) return 0;}
    if(this.historyKey!=key) {
     var head='ToMe_CHARS engine=krkr line='+(++this.uiLine)+dims;
     for(var i=0;i<rows.count;i++) this.report(head+rows[i]);
     this.historyKey=key;
    }
    return 1;
   } incontextof st;
)MGLT", LR"MGLT(
   st.logTick=function(){
    var on=0;if(this.cfg.backlog) {try {if(typeof this.kag.historyShowing!='undefined' && this.kag.historyShowing) on=1;} catch(e) {on=0;}}
    /* KAGEX opens its history, save and settings pages as dialogs of the window: no line of the dialogue belongs over one */
    if(!on && this.cfg.giveBack) {try {var D=this.kag.currentDialog;if(typeof D=='Object' && D!==void && D!==null && isvalid D) on=1;} catch(e) {}}
    if(on!=this.logOpen) {
     this.logOpen=on;
     this.report('ToMe_ENGINE_LOG engine=krkr ev='+(on?'open':'close'));
    }
    try {if(on && this.cfg.historyRows && this.hideOn() && this.historyScan()) return;} catch(e) {}
    if(this.historyPaint!==void || this.historyKey!='') this.historyRestore();
   } incontextof st;
   /* #window (2026-12-23/24, a settings page's own text preview was read, hidden and drawn as the dialogue): the script has stopped ([s],
      KAGWindow.inSleep) for a second and the message layers got nothing in that time: what is drawn from now on is no sentence of the
      story. A sentence or options already up stay as they are. Over at the first character of the message path, or when the script has
      run for a second (a click on a menu runs a moment and stops again) */
   st.stopSay=function(on,ran){this.stopped=on;this.stopFor=this.runFor=0;this.report('ToMe_SCRIPT engine=krkr stopped='+on+' ran='+ran);} incontextof st;
   st.stopTick=function(){
    if(this.kag.inSleep) {this.runFor=0;if(!this.stopped && ++this.stopFor>=10) this.stopSay(1,0);}
    else {this.stopFor=0;if(this.stopped && ++this.runFor>=10) this.stopSay(0,1);}
   } incontextof st;
   st.goOn=function(){this.stopFor=0;if(this.stopped) this.stopSay(0,0);} incontextof st;
   /* 2026-12-26 (a KAG3 game with a load page of its own, a picture laid over the text window, which stays open under it): the old line
      was drawn across the save slots. A sentence with opaque pixels of a layer above its window at both ends and in the middle of its
      first and last row is not on the screen. x, y: in the parent of c. Layer types: 1 opaque, 2 alpha, 12 additive alpha */
   st.paintAt=function(c,x,y,deep){
    if(!c.visible || typeof c.opacity!='undefined' && +c.opacity<255) return 0;
    x-=+c.left;y-=+c.top;if(!(x>=0 && y>=0 && x<c.width && y<c.height)) return 0;
    try {
     var ty=+c.type;
     if(c.hasImage && (ty==1 || ty==2 || ty==12)) {
      var ix=int(x-(+c.imageLeft)),iy=int(y-(+c.imageTop));
      if(ix>=0 && iy>=0 && ix<c.imageWidth && iy<c.imageHeight && (ty==1 || +c.getMaskPixel(ix,iy)>=250)) return 1;
     }
    } catch(e) {}
    if(deep>0) {var k=c.children;for(var i=0;i<k.count;i++) if(this.paintAt(k[i],x,y,deep-1)) return 1;}
    return 0;
   } incontextof st;
   st.covered=function(r){
    var z=+r.size;if(!(z>0) || !(r.x1>=r.x0) || !(r.y1>=r.y0)) return 0;
    var xs=[r.x0+z/2,(r.x0+r.x1+z)/2,r.x1+z/2],ys=[r.y0+z/2,r.y1+z/2],up=[],l=r.target;
    for(var i=0;i<16;i++) {
     var p=l.parent;if(p===void || p===null) break;
     var a=this.abs(p),k=p.children;
     for(var j=0;j<k.count;j++) if(k[j]!==l && k[j].visible && +k[j].order>+l.order) up.add([k[j],a[0],a[1]]);
     l=p;
    }
    if(up.count==0) return 0;
    for(var i=0;i<xs.count;i++) for(var j=0;j<ys.count;j++) {
     var on=0;for(var n=0;n<up.count && !on;n++) on=this.paintAt(up[n][0],xs[i]-up[n][1],ys[j]-up[n][2],2);
     if(!on) return 0;
    }
    return 1;
   } incontextof st;
)MGLT", LR"MGLT(
   st.vis=function(){
    try {if(this.cfg.backlog || this.logOpen) this.logTick();} catch(e) {}
    try {if(this.ctlTick%5==2) {if(this.cfg.roles || this.cfg.hideName) this.nameScan();if(this.cfg.roles || this.cfg.hideLinks) this.trLinkScan();if(this.cfg.hideName) this.nameTick();}} catch(e) {this.linkRestore();}
    try {if(++this.ctlTick%5==1) this.ctl();} catch(e) {}
    try {if(this.cfg.hideName) this.nameQuiet();} catch(e) {}
    try {if(this.cfg.hideName || this.nmAny) this.nameWatch();} catch(e) {}
    try {for(var i=0;i<this.recs.count;i++) {var r=this.recs[i];if(r.lkDirty && ++r.lkQuiet>=2) this.sendLinks(r);}} catch(e) {}
    try {this.linkTick();} catch(e) {}
    try {if(this.cfg.roles && this.ctlTick%10==3) this.btnScan();} catch(e) {}
    /* #linenowait: the script has stopped ([s], KAGWindow.inSleep): what the message layer holds is the whole sentence. So it is when the
       game drew its page again by itself and stands at the click wait it was at (KAGWindow.inStable; back from a settings page) */
    try {if(this.cfg.lineNoWait && (this.kag.inSleep || typeof this.kag.inStable!='undefined' && this.kag.inStable)) {var q=this.active;if(q!==void && q!==null && q.n>0) this.flush(q);}} catch(e) {}
    try {this.typed();} catch(e) {this.charsErr=e.message;}
    try {if(this.cfg.window) this.stopTick();} catch(e) {}
    try {this.trHide();} catch(e) {}
    try {this.giveTick();} catch(e) {this.kept=[];this.given=void;this.charsErr='give '+e.message;}
    try {this.fade();} catch(e) {}
    try {this.trSample();} catch(e) {this.trTry=99;}
    try {
     var r=this.active;if(r===void || r===null || !isvalid r.target) return;
     /* a layer that never counted as shown while it held a sentence is one this game builds another way: it says nothing by being away */
     var v=this.shown(r.target),q=r;if(!v) {q=this.twin(r);v=q===void?0:1;}if(v) r.seen=1;else if(!r.seen) v=1;
     try {if(v && q!==void && this.covered(q)) v=0;} catch(e) {}
     if(v!=this.lastVis) {this.lastVis=v;this.report('ToMe_DIALOG engine=krkr visible='+v);}
    } catch(e) {}
   } incontextof st;
   /* 2026-12-26 (真愛の百合は赤く染まる): [current withback=true] writes every character on the front page and then on the back one. The last layer
      written is the back page's, so the sentence on screen counted as away, and nobody showed it. It is up while either page shows it */
   st.twin=function(r){
    var t=r.n>0?r.text:r.said;if(t===void || t=='') return void;
    for(var i=0;i<this.recs.count;i++) {var o=this.recs[i];if(o!==r && (o.n>0?o.text:o.said)==t && isvalid o.target && this.shown(o.target)) return o;}
    return void;
   } incontextof st;
   /* 2026-12-26 (cloud, a KAG3 game, back from its load page): KAG turns its pages by copying the front one to the back ([backlay]: MessageLayer
      assign(comp)) and changing their places. The sentence then stands on a layer nothing was written on: it counted as away, its box stayed empty,
      and what Alt+H gave back lacked the characters drawn before the copy. The copy has the sentence too, and its hidden draws */
   st.copied=function(r){
    var D=r.target,S=D.comp,o=void;
    for(var i=0;i<this.recs.count;i++) if(this.recs[i].target===S) {o=this.recs[i];break;}
    if(o===void || o===r) return;
    if(o.role=='line' && !(r.n>0)) {
     r.said=o.n>0?o.text:o.said;
     r.x0=o.x0;r.y0=o.y0;r.x1=o.x1;r.y1=o.y1;r.size=o.size;
    }
    if(!this.cfg.giveBack) return;
    if(this.given!==void) {this.given.dirty=1;return;}
    this.keepClear(D);
    for(var i=0,n=this.kept.count;i<n && this.kept.count<2000;i++) {
     var k=this.kept[i];if(k[6]!==S || k[1]!==S) continue;
     if(k[0]===S.lineLayer) this.kept.add([D.lineLayer,D,k[2],k[3],k[4],k[5],D]);else if(k[0]===S) this.kept.add([D,D,k[2],k[3],k[4],k[5],D]);
    }
   } incontextof st;
   /* the face the latest sentence was drawn with, reported when it changes (checked with every refresh) */
   /* E475: the font that draws is the KAG lineLayer's (MessageLayer.userFace, e.g. ＭＳ Ｐ明朝), not the message layer's own
      (ＭＳ Ｐゴシック in ファタモルガーナの館); a game may also map pre-rendered glyphs over it with [mappfont storage=x.tft]
      (KAGWindow.mapPrerenderedFont), found read-only in first.ks. Nothing is wrapped or written. */
   st.drawFont=function(L){var f=void;try {if(typeof L.lineLayer=='Object' && L.lineLayer!==void && L.lineLayer!==null) f=L.lineLayer.font;} catch(e) {f=void;}if(f===void || f===null) f=L.font;return f;} incontextof st;
   st.pfont=function(){if(this.pfontName!==void) return this.pfontName;this.pfontName='';try {var a=[].load('first.ks');for(var i=0;i<a.count && i<4000;i++) {var t=''+a[i],j=t.indexOf('mappfont');if(j<0 || t.charAt(0)==';') continue;var m=/storage\s*=\s*["']?([^"'\s\]]+)/.exec(t.substring(j));if(m!==void && m!==null && m.count>1) {this.pfontName=''+m[1];break;}}} catch(e) {}return this.pfontName;} incontextof st;
   st.fontReport=function(L){try {var f=this.drawFont(L),face=''+f.face,h=+f.height;if(h<0) h=-h;h=int(h);var b=f.bold?1:0,key=face+'/'+h+'/'+b;if(face!='' && key!=this.lastFont) {this.lastFont=key;var pf=this.pfont();this.report('ToMe_KRKR font size='+h+' bold='+b+(pf!=''?' pfont='+pf:'')+' face='+face);}return key;} catch(e) {return 'err '+e.message;}} incontextof st;
   st.fontCheck=function(){var r=this.active;if(r===void || r===null) return;this.fontReport(r.target);} incontextof st;
   st.fontNow=function(){var r=this.active;if(r===void || r===null) return '-';return this.fontReport(r.target);} incontextof st;
   st.refresh=function(){
    try {
     var k=this.kag;
     if(global.kag!==k) return 'kag changed';
     if(!this.hooked) {
      if(typeof k.showLineBreak=='Object') {this.oldLB=k.showLineBreak;k.showLineBreak=this.lb;}
      if(typeof k.showPageBreak=='Object') {this.oldPB=k.showPageBreak;k.showPageBreak=this.pb;}
      if(typeof k.showPageBreakAndClear=='Object') {this.oldPBC=k.showPageBreakAndClear;k.showPageBreakAndClear=this.pbc;}
      this.hooked=1;
     }
     if(!this.trWrapped) {this.trWrap();
     }
     if(this.timer===void && typeof global.Timer=='Object') {
      try {this.timer=new global.Timer(this.vis,'');this.timer.interval=100;this.timer.enabled=true;} catch(e) {this.timer=null;}
     }
     for(var i=this.recs.count-1;i>=0;i--) if(!isvalid this.recs[i].target) this.recs.erase(i);
     for(var i=this.wrapped.count-1;i>=0;i--) if(!isvalid this.wrapped[i]) this.wrapped.erase(i);
     for(var i=this.artSeen.count-1;i>=0;i--) if(!isvalid this.artSeen[i]) this.artSeen.erase(i);
     var pages=[k.fore,k.back];
     for(var i=0;i<pages.count;i++) {
      var ms=pages[i].messages;
      if(typeof ms!='Object' || ms===void || ms===null) continue;
      for(var j=0;j<ms.count && j<32;j++) this.install(ms[j]);
     }
     return 'ok layers='+this.recs.count+' lines='+this.line+' wait='+(this.oldLB!==void?1:0)+(this.oldPB!==void?1:0)+' wrapped='+this.wrapped.count+' tr='+(this.trWrapped?1:0)+(typeof this.trWhy=='Object' && this.trWhy!==void?'/layer'+(+this.trWhy.layer)+'/own'+(+this.trWhy.own)+'/scr'+(+this.trWhy.scr)+'/small'+(+this.trWhy.small)+'/hid'+(+this.trWhy.hid)+'/empty'+(+this.trWhy.empty)+'/blank'+(+this.trWhy.blank):'')+'/sent'+(+this.charsSent)+(this.charsErr!==void?'/err:'+this.charsErr:'')+' draws='+this.calls+' hidden='+this.hid+' link='+this.link+' choice='+(+this.choiceDraws)+' clr='+(+this.clears)+' art='+this.art+' artLayers='+this.artSeen.count+' font='+this.fontNow()+' chars='+this.charsSent+(this.charsErr!=''?' charsErr='+this.charsErr:'')+' stop='+(this.kag.inSleep?1:0)+(this.stopped?'/held':'')+' plates='+this.plates.count+' skipped='+this.skipped+(this.skippedCls!=''?'('+this.skippedCls+')':'');
    } catch(e) {return 'error '+e.message;}
   } incontextof st;
   global.__megulitKrkrState=st;
  }
  return st.refresh();
 } catch(e) {return 'error '+e.message;}
})())MGLT"
