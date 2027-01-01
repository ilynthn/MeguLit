// SPDX-License-Identifier: GPL-3.0-or-later
// Each ISLAND sentence owns its source, draw extent and asynchronous translation for the lifetime of its page.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{root.MeguLitIslandPage=api;api.install(root);}})(typeof window==='object'?window:this,function(){
 'use strict';
 // Engines that report per-line positions and pages: ISLAND (cs2), KiriKiri KAG message layers (krkr, E300) Ren'Py NVL pages (renpy, E301) and OCR-located pages of any other engine (ocr, E306).
 // E305 'nvl': full-screen games with no line positions or page turns (魔法使いの夜); lines stack in the text box (FLOW).
 const POSITIONED=new Set(['cs2','krkr','renpy','ocr','nitroplus']),FLOW=new Set(['nvl']),PAGED=new Set([...POSITIONED,...FLOW]);
 /* 2026-12-19 an engine whose page MeguLit may instead draw in the game picture (text-place.js, Nitroplus engine rows) is a page here
    only once its hook announced a page line: the hook does so for the reader window alone */
 const ANNOUNCED=new Set(['nitroplus']),announced=new Set(),paged=e=>PAGED.has(e)&&(!ANNOUNCED.has(e)||announced.has(e));
 /* E351 (user: auto calibration put WoH's overlay mid-line, offset right, over the game's own text). A full-screen page
    game draws on a fixed grid, the same at every window size: measured on two screenshots (1378 and 1546 px wide
    clients) WITCH ON THE HOLY NIGHT's text column starts at 14.45 % of the width, the first row's centre at 17.4 % of
    the height, rows 7.4 % apart, 27 cells of 2.57 % of the width per row (punctuation may hang in a 28th). A sentence
    that opens with the paragraph indent or a quote starts a new row; any other continues the row the last one ended
    on (「数分後。」 then 「お父さんが…」 on one row). The overlay is laid out on that grid, wrapped where the game wraps. */
 const GRIDS={woh:{left:.1445,top:.174,row:.074,pitch:.0257,cells:27,rows:11}};
 const OPENS=/^[\u3000「『“（(〝【]/,HANGS=/^[、。，．」』）)”〟】！？!?…]$/;
 /* E410: rows[i] from the game's script ('continue' = @x, 'new'), else the indent/quote guess. */
 function gridLayout(texts,cells,rows=[]){let row=0,col=0;const out=[];for(const [k,text]of texts.entries()){const chars=[...String(text||'')],how=rows[k];if(col>0&&(how==='new'||how!=='continue'&&OPENS.test(chars[0]||''))){row++;col=0;}const start={row,col},breaks=[];
  chars.forEach((c,i)=>{if(c==='\n'){row++;col=0;return;}const width=/[\x20-\x7e\uff61-\uff9f]/.test(c)?.5:1;if(col+width>cells+1e-6&&!(HANGS.test(c)&&col<=cells)){row++;col=0;breaks.push(i);}col+=width;});
  out.push({row:start.row,col:start.col,breaks,endRow:row,endCol:col});}return out;}
 const token=value=>{value=value.replace(/[ \u3000\r\n]/g,'');let h=2166136261;for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619);return h>>>0;};
 class Page{
  constructor(){this.reset();}
  reset(){this.records=[];this.reports=new Map();this.positions=new Map();this.sequence=0;this.line=0;this.floor=0;this.epoch=(this.epoch||0)+1;}
  source(text,sequence,nativeLine=0,original=text){
   const last=this.records.at(-1);if(last&&last.source===text&&last.sourceSequence===sequence&&(!nativeLine||last.line===nativeLine))return last;
   // A second delivery for a line already shown (same native line, same text) is that line, not another copy.
   if(nativeLine){const shown=this.records.find(p=>p.line===nativeLine&&p.source===text);if(shown)return shown;}
   const r={source:text,sequence:++this.sequence,sourceSequence:sequence,token:token(original),translation:'',state:'pending',position:null,settled:false,line:nativeLine||null};
   if(nativeLine&&nativeLine<this.floor){r.obsolete=true;return r;}
   this.records=this.records.filter(p=>p.position||p.settled||!p.timedOut);this.records.push(r);
   const report=nativeLine?this.reports.get(nativeLine):[...this.reports.values()].find(m=>m.token===r.token);
   if(report&&report.token===r.token){this.reports.delete(report.line);this.apply(r,report);}
   const pos=r.line?this.positions.get(r.line):[...this.positions.values()].find(m=>m.token===r.token);
   if(pos&&pos.token===r.token){r.position=pos;this.positions.delete(pos.line);}return r;
  }
  apply(r,m){if(!this.records.includes(r)||r.settled||r.token!==m.token)return false;r.settled=true;r.line=m.line;if(!m.same)this.records=this.records.filter(p=>p.sequence>=r.sequence||(p.line&&p.line>m.line));return true;}
  page(m){
   if(!m||typeof m.same!=='boolean'||!Number.isSafeInteger(m.token)||!Number.isSafeInteger(m.line)||m.line<=this.line)return false;
   // The same run restarted right away (same text, next native line, within 400 ms) is a re-composition of the line
   // just begun, not a page turn: clearing here erased the page's earlier lines (user report, Opus 5.5 2026-11-02).
   const now=Date.now(),prev=this.lastPage;this.lastPage={line:m.line,token:m.token,at:now};
   if(!m.same&&prev&&prev.token===m.token&&m.line===prev.line+1&&now-prev.at<400){
    this.line=m.line;for(const p of this.records)if(p.line===prev.line)p.line=m.line;
    const pos=this.positions.get(prev.line);if(pos){this.positions.delete(prev.line);this.positions.set(m.line,{...pos,line:m.line});}
    const rep=this.reports.get(prev.line);if(rep){this.reports.delete(prev.line);this.reports.set(m.line,{...rep,line:m.line});}
    return true;}
   this.line=m.line;const r=[...this.records].reverse().find(p=>p.token===m.token&&!p.settled&&(p.line==null||p.line===m.line));
   // Clear the old page at the native turn, even if its new source frame has not reached the host yet.
   if(!m.same){this.floor=m.line;this.epoch++;this.records=this.records.filter(p=>p===r||(p.line!=null?p.line>=m.line:r&&p.sequence>r.sequence));for(const [line]of this.positions)if(line<m.line)this.positions.delete(line);for(const [line]of this.reports)if(line<m.line)this.reports.delete(line);}
   if(r)return this.apply(r,m);this.reports.set(m.line,m);if(this.reports.size>64)this.reports.delete(this.reports.keys().next().value);return false;
  }
  // The sentence the game is on now: the newest one shown on the page (the newest at all before any has a place).
  // Full-screen pages dim every other sentence, as the game itself does (魔法使いの夜: read lines grey, the current one white).
  current(){const shown=this.records.filter(r=>r.position&&!r.obsolete),pool=shown.length?shown:this.records;let top=null;for(const r of pool)if(!top||r.sequence>top.sequence)top=r;return top;}
  past(r){return this.records.length>1&&this.records.includes(r)&&r!==this.current();}
  // FLOW pages: each line is shown at once (no page report will settle it) under the one before; the view turns the
  // page when the next line no longer fits (turn keeps only the newest line).
  /* E410: o.pageStart = the game's script clears the page before this line; o.index = its script line: a line already on
     the page (same script line, or the same longer text) is that line again, not another copy below it. */
  flow(text,sequence,o={}){const index=Number.isSafeInteger(o.index)&&o.index>=0?o.index:null;
   /* E423 (issue #97, WoH: "中文字幕会反复播放"). When the game redraws the page it is on (back from a menu, the backlog, a
     window switch) the hook hands the page's lines over again from the first one. That first line starts a page in the
     script, so the page was cleared and every line built anew: each translation typed itself out again. A page start
     whose script line is already on the page is that page being redrawn: nothing is cleared, nothing is typed again. */
   if(o.pageStart===true){const shown=index!==null?this.records.find(p=>p.index===index):null;if(shown)return shown;const last=this.records.at(-1);if(!(last&&last.source===text&&(index===null||last.index===index)&&this.records.length===1)){this.records=[];this.epoch++;}}
   else{const letters=s=>String(s||'').replace(/[^\p{L}\p{N}]/gu,'');const shown=this.records.find(p=>index!==null&&p.index!==undefined&&p.index!==null?p.index===index:p.source===text&&letters(text).length>=6);if(shown)return shown;}
   const r=this.source(text,sequence,0);if(index!==null)r.index=index;if(o.row==='continue'||o.row==='new')r.row=o.row;if(!r.obsolete){r.settled=true;r.at=Date.now();if(this.records.length>24)this.records=this.records.slice(-24);}return r;}
  turn(){const top=this.current();if(!top||this.records.length<2)return false;this.records=[top];this.epoch++;return true;}
  // E323: the game turned the page (wait marker moved up). The marker is seen a moment after the new page's first line
  // arrived, so a line younger than 1.5 s is that page's first line and stays; everything older goes.
  clearFlow(now=Date.now()){const keep=this.records.filter(r=>now-(r.at||0)<1500).slice(-1);if(!this.records.length)return false;this.records=keep;this.epoch++;return true;}
  position(m){
   if(!m||!/^(?:cs2_screen_v[13]|(?:krkr|renpy|ocr|nitroplus)_screen_v1)$/.test(m.engine)||!Number.isSafeInteger(m.token)||!Number.isSafeInteger(m.line)||m.line<this.floor||![m.x0,m.y0,m.x1,m.y1,m.size].every(Number.isFinite)||m.x0< -2000||m.y0< -2000||m.x1>10000||m.y1>10000||m.x1<m.x0||m.y1<m.y0||m.size<6||m.size>160)return false;
   const r=[...this.records].reverse().find(p=>p.token===m.token&&(p.line==null||p.line===m.line));
   if(r){if(m.replacementRequested===false&&r.position&&r.position.replacementRequested!==false)m={...m,replacementRequested:true};r.position=m;return true;}
   this.positions.set(m.line,m);if(this.positions.size>64)this.positions.delete(this.positions.keys().next().value);return false;
  }
 }
 // Injected at document start, before inject.js has created the bridge on DOMContentLoaded: wait for it instead of
 // giving up, or every ISLAND line falls back to the single-line reader.
 function install(w){const d=w.document,b=w.__megulitChinese;if(!b||!d.head){if(d&&!install.waiting){install.waiting=true;d.addEventListener('DOMContentLoaded',()=>{install.waiting=false;install(w);},{once:true});}return;}if(b.islandPage)return;const model=new Page();let active=false,engine='',root=null,source='',sequence=0,session=0,revision=0,scope='',scopeCurrent=null,scopeRevision=0,layoutQueued=false;const nodes=new Map(),requests=new Map(),timers=new Map();let flowObserver=null,flowGrid='';
  const send=m=>{try{w.__megulitTranslateRequest(JSON.stringify(m));}catch{}};
  const translationOn=()=>b.isEnabled?.()!==false&&b.isTranslationVisible?.()!==false;
  const pageScope=()=>{const next=translationOn()?'cs2:'+session+':'+model.epoch+':'+revision:'',row=model.current();
   const currentId=next&&row?.requested&&!row.preview&&row.requestScope===next?row.request:null;
   if(next!==scope){scope=next;scopeCurrent=null;scopeRevision=0;send({type:'pageTranslationScope',key:scope});}
   if(currentId!==scopeCurrent){scopeCurrent=currentId;send({type:'pageTranslationCurrent',key:scope,currentId,revision:++scopeRevision});}};
  function dropView(){for(const node of root?.querySelectorAll('.sentence-text,.megulit-cn-output')||[])w.MeguLitTypewriter?.stop(node);nodes.clear();root?.remove();root=null;}
  function reset(){for(const timer of timers.values())clearTimeout(timer);timers.clear();model.reset();requests.clear();dropView();source='';sequence=0;scope='';scopeCurrent=null;scopeRevision=0;session++;send({type:'pageTranslationScope',key:''});}
  function ensure(){if(root?.isConnected)return;dropView();const native=[...d.querySelectorAll('.sentence-window')].find(n=>!n.classList.contains('megulit-hook-reader'));if(!native)return;root=d.createElement('div');root.className='sentence-window megulit-hook-reader megulit-island-page';native.before(root);}
  /* E411 (user, WoH 『■■■■■―――』): a line with no letters (censor blocks, dashes, dots) is shown as it is; it asks for no translation. */
  function translate(r){if(r.studyLine)return;if(r.preview||!translationOn()||r.requested||!nodes.has(r))return;if(!/[\p{L}\p{N}]/u.test(r.source)){r.requested=true;r.state='ready';r.translation='';return;}r.requested=true;const id=++b.serial;r.request=id;r.requestScope=scope;requests.set(id,r);pageScope();send({id,text:r.source,speaker:r.speaker,pageKey:r.requestScope,options:b.options?.()||{}});}
  function synchronize(){if(!active)return;ensure();if(!root)return;d.body.classList.add('megulit-hook-reader-active','megulit-island-active');d.body.classList.toggle('megulit-flow-page',FLOW.has(engine));d.body.classList.toggle('megulit-flow-grid-page',FLOW.has(engine)&&!!GRIDS[flowGrid]);for(const [r,node]of nodes){if(!model.records.includes(r)){w.MeguLitTypewriter?.stop(node.querySelector('.sentence-text'));w.MeguLitTypewriter?.stop(node.querySelector('.megulit-cn-output'));node.remove();nodes.delete(r);for(const [id,value]of requests)if(value===r)requests.delete(id);clearTimeout(timers.get(r));timers.delete(r);}}
   pageScope();for(const r of model.records){if(r.requested&&r.state==='pending'&&r.requestScope!==scope){requests.delete(r.request);r.requested=false;}if(!nodes.has(r)){const node=d.createElement('div');node.className='megulit-island-pair';node.dataset.token=String(r.token);const jp=d.createElement('div');jp.className='sentence-text';for(const [i,c]of [...r.source].entries()){const span=d.createElement('span');span.className=/^\p{Script=Latin}$/u.test(c)?'char-token megulit-latin':'char-token';span.dataset.index=String(i);span.textContent=c;jp.append(span);}const row=d.createElement('div');row.className='megulit-cn-row';const cn=d.createElement('div');cn.className='megulit-cn-output';row.append(cn);node.append(jp,row);root.prepend(node);nodes.set(r,node);node.hidden=true;}
    const node=nodes.get(r),cn=node.querySelector('.megulit-cn-output');cn.hidden=!translationOn();/* E426 (user, WoH 1.4.2: the translation kept typing itself out, half way, again and again; reader-perf: \1800 DOM
       mutations every 2 s with no new line). A page may show a line's translation changed (the grid drops the translator's
       leading 「　」), so the box's text never equalled r.translation: every status message reset it and the next layout typed
       it again. The box is reset when the translation itself changes, not when what is shown differs from it. */
    if(r.studyLine){const tr=r.studyLine.assist;r.translation=tr?.text||'';r.state=tr?.state||'ready';b.markTranslationSource?.(cn,tr);cn.lang=r.studyLine.languages[1];}
    if(cn.dataset.translation!==r.translation){w.MeguLitTypewriter?.stop(cn);cn.textContent=r.translation;cn.dataset.translation=r.translation;delete cn.dataset.revealValue;}cn.dataset.state=r.state;
    if(r.settled||r.timedOut){clearTimeout(timers.get(r));timers.delete(r);translate(r);}else if(!timers.has(r))timers.set(r,setTimeout(()=>{timers.delete(r);if(!model.records.includes(r))return;r.timedOut=true;synchronize();},1200));}
   place();for(const [r,node]of nodes)if(r.cardinalPair)b.cardinalPair?.bind(r.cardinalPair,node.querySelector('.sentence-text'),node.querySelector('.megulit-cn-output'));scheduleLayout();w.__megulitHitRegionsRefresh?.();}
  let retryQueued=false;function scheduleRetry(){if(retryQueued)return;retryQueued=true;setTimeout(()=>{retryQueued=false;synchronize();},400);}
  let fontsLoaded=0;d.fonts?.addEventListener?.('loadingdone',()=>{fontsLoaded++;scheduleLayout();});
  function scheduleLayout(){if(layoutQueued)return;layoutQueued=true;w.requestAnimationFrame(()=>{layoutQueued=false;place();});}
  // Readings first, then the typewriter: the characters stay hidden while their furigana is attached (at most 300 ms;
  // a slower first tokenization still paints the readings when ready), so each reading appears with its characters.
  function revealWithRuby(jp){const chars=[...jp.querySelectorAll('.char-token')];for(const c of chars)c.classList.add('megulit-typewriter-pending');
   const go=()=>{if(jp.isConnected&&!jp.dataset.megulitRubyRevealed){jp.dataset.megulitRubyRevealed='1';w.MeguLitTypewriter?.reveal(jp,chars,{instant:false});}};
   const ready=b.prepareRuby?.(jp);if(!ready){go();return;}Promise.race([ready.catch(()=>false),new Promise(r=>setTimeout(r,80))]).then(go);}
  /* FLOW: no engine positions. Lines start at the top of the calibrated text box and each one sits under the last (its measured height, translation included), as the game itself writes them down the page. When the newest line runs past the bottom of the game area the earlier lines go (the page turned). */
  /* Issue 119: page modes take their text size from the game; a Japanese size the user set by hand (Alt+T or the home settings) wins, at the same scale as the normal reader. */
  function userSize(p,cn){if(p.sizeSource!=='user')return 0;const v=parseFloat(w.getComputedStyle(d.documentElement).getPropertyValue(cn?'--megulit-gal-cn-size':'--megulit-gal-jp-size'));return Number.isFinite(v)&&v>4?v:0;}
  function placeGrid(G){let info=b.galLayoutInfo?.(),p=b.galPreferences?.()||{},dpr=w.devicePixelRatio||1,cw=(info?.clientWidth||1280)/dpr,ch=(info?.clientHeight||720)/dpr,cx=(info?.clientX??0)/dpr,cy=(info?.clientY??0)/dpr,gw=Math.min(cw,ch*16/9),gh=gw*9/16,gx=cx+(cw-gw)/2,gy=cy+(ch-gh)/2,pitch=G.pitch*gw,rowH=G.row*gh,left=gx+G.left*gw,top0=gy+G.top*gh-rowH/2,current=model.current();let size=pitch*.92;{const own=userSize(p);if(own){const f=own/size;size=own;pitch*=f;rowH*=f;}}
   const readOnly=p.hookHide===false,dim=p.pageDimPast!==false,records=[...model.records].sort((a,c)=>a.sequence-c.sequence),lay=gridLayout(records.map(r=>r.source),G.cells,records.map(r=>r.row||''));
   /* The game turns the page before its grid runs out; if it did not report it (no wait marker), keep the newest line. */if(lay.length>1&&lay.at(-1).endRow>=G.rows&&records.at(-1)===current&&model.turn()){synchronize();return;}
   records.forEach((r,i)=>{const node=nodes.get(r);if(!node)return;const at=lay[i];node.hidden=false;node.classList.remove('megulit-island-wrap');node.classList.add('megulit-island-flow','megulit-flow-grid');node.classList.toggle('megulit-island-current',r===current);
    node.style.cssText='left:'+left+'px;top:'+(top0+at.row*rowH)+'px;width:'+((G.cells+1)*pitch)+'px;transform:none;';
    for(const [k,v]of Object.entries({'--megulit-flow-size':size+'px','--megulit-flow-row':rowH+'px','--megulit-flow-spacing':(pitch-size)+'px','--megulit-flow-indent':(at.col*pitch)+'px','--megulit-island-jp-size':size+'px','--megulit-island-cn-size':'var(--megulit-gal-cn-size,24px)','--megulit-island-align':'left','--megulit-island-cn-width':((G.cells+1)*pitch)+'px'}))node.style.setProperty(k,v);
    const paint=w.MeguLitGameStyle.paintFor(p,r.read===true,'');for(const [key,value]of Object.entries(w.MeguLitGameStyle.paintVariables(paint)))node.style.setProperty(key,value);
    node.classList.toggle('megulit-island-past',dim&&r!==current);node.classList.toggle('megulit-island-original-visible',readOnly);
    const jp=node.querySelector('.sentence-text');jp.style.minHeight='0px';
    /* The game's own row breaks, as line breaks before those characters (text-indent puts the first row where the last sentence ended). */const key=at.breaks.join(',');if(jp.__megulitFlowBreaks!==key){jp.__megulitFlowBreaks=key;for(const br of jp.querySelectorAll('.megulit-flow-br'))br.remove();for(const i of at.breaks){const c=jp.querySelector('.char-token[data-index="'+i+'"]');if(c){const br=d.createElement('br');br.className='megulit-flow-br';c.before(br);}}}
    if(!r.revealed){r.revealed=true;revealWithRuby(jp);}const cn=node.querySelector('.megulit-cn-output'),row=node.querySelector('.megulit-cn-row');if(row)row.hidden=cn.hidden;/* The translation's indent follows the original's place on the grid: a sentence that starts its row with the paragraph indent gets one, one that goes on after the last sentence gets none (the translator's own leading spaces are dropped). */const shown=r.translation?(at.col===0&&/^　/.test(String(r.source||''))?'　':'')+r.translation.replace(/^[ 　]+/,''):'';if(!cn.hidden&&r.state==='ready'&&shown&&cn.dataset.revealValue!==shown){cn.dataset.revealValue=shown;w.MeguLitTypewriter?.text(cn,shown);}});
   /* 2026-12-23: the translation of a sentence low on the grid ran out of the game, over its buttons. Only the current sentence shows one;
      it keeps to the room under its last row like any page line (fitTranslations). */
   {const end=gy+gh,cnSize=userSize(p,true)||parseFloat(w.getComputedStyle(d.documentElement).getPropertyValue('--megulit-gal-cn-size'))||24,gap=parseFloat(w.getComputedStyle(d.documentElement).getPropertyValue('--megulit-gal-gap')),length=(G.cells+1)*pitch;
    const lines=records.map((r,i)=>{const at=lay[i],node=nodes.get(r),l={r,node,vertical:false,size,cnSize,cnLength:length,i:left,b:top0+at.row*rowH,under:top0+(at.endRow+1)*rowH+(Number.isFinite(gap)?gap:4),box:{foot:glyph=>b.translationLimit?.(end,glyph)??end,end,start:Math.max(0,gy),inline:cx+cw}};
     l.at=Array.from({length:at.endRow-at.row+1},(_,q)=>{const b0=top0+(at.row+q)*rowH+(rowH-size)/2;return {l,b0,b1:b0+size,top:b0,i0:left+(q?0:at.col*pitch),i1:left+(at.row+q===at.endRow?at.endCol:G.cells)*pitch};});return l;}).filter(l=>l.node);
    fitTranslations(lines.filter(l=>l.r===current),lines.flatMap(l=>l.at),p);}
   w.__megulitHitRegionsRefresh?.();}
  function placeFlow(){const G=GRIDS[flowGrid];if(G){placeGrid(G);return;}const info=b.galLayoutInfo?.(),p=b.galPreferences?.()||{},dpr=w.devicePixelRatio||1,cw=(info?.clientWidth||1280)/dpr,ch=(info?.clientHeight||720)/dpr,cx=(info?.clientX??0)/dpr,cy=(info?.clientY??0)/dpr,x=Number.isFinite(info?.readerX)?info.readerX/dpr:cx+cw*.1,top=Number.isFinite(info?.readerY)?info.readerY/dpr:cy+ch*.08,width=Number.isFinite(info?.readerWidth)&&info.readerWidth>0?info.readerWidth/dpr:cw*.8,limit=cy+ch-ch*.03,current=model.current();let y=top,last=null;
   const readOnly=p.hookHide===false,dim=p.pageDimPast!==false;
   for(const r of [...model.records].sort((a,c)=>a.sequence-c.sequence)){const node=nodes.get(r);if(!node)continue;node.hidden=false;node.classList.add('megulit-island-wrap','megulit-island-flow');node.classList.toggle('megulit-island-current',r===current);
    /* E323: a translation typed out after its line was measured made the next line overlap it: re-lay the page whenever a pair changes height. */if(!node.__megulitFlowObserved&&typeof w.ResizeObserver==='function'){node.__megulitFlowObserved=true;(flowObserver||(flowObserver=new w.ResizeObserver(()=>scheduleLayout()))).observe(node);}
    node.style.cssText='left:'+x+'px;top:'+y+'px;width:'+Math.max(40,width)+'px;transform:none;';node.style.setProperty('--megulit-island-jp-size','var(--megulit-gal-jp-size,28px)');node.style.setProperty('--megulit-island-cn-size','var(--megulit-gal-cn-size,24px)');node.style.setProperty('--megulit-island-align','left');node.style.setProperty('--megulit-island-cn-width',Math.max(40,width)+'px');
    const paint=w.MeguLitGameStyle.paintFor(p,r.read===true,'');for(const [key,value]of Object.entries(w.MeguLitGameStyle.paintVariables(paint)))node.style.setProperty(key,value);
    node.classList.toggle('megulit-island-past',dim&&r!==current);node.classList.toggle('megulit-island-original-visible',readOnly);
    const jp=node.querySelector('.sentence-text');jp.style.minHeight='0px';if(!r.revealed){r.revealed=true;revealWithRuby(jp);}const cn=node.querySelector('.megulit-cn-output');/* E323: the 原文与译文间距 slider is the gap under each Japanese line only; without a translation the row takes no room. */const row=node.querySelector('.megulit-cn-row');if(row)row.hidden=cn.hidden;if(!cn.hidden&&r.state==='ready'&&r.translation&&cn.dataset.revealValue!==r.translation){cn.dataset.revealValue=r.translation;w.MeguLitTypewriter?.text(cn,r.translation);}
    // The game writes its lines one under the other with no extra space; the slider gap sits inside each pair.
    if(!cn.hidden){
     // Keep the space an older translation had when the next Japanese line first appeared.
     // One line is reserved for pending translations. Longer backfills scroll inside that space.
     const rowHeight=parseFloat(w.getComputedStyle(cn).lineHeight)||24;
     cn.style.minHeight=rowHeight+'px';
     if(r!==current && !cn.style.height)cn.style.height=Math.max(rowHeight,cn.getBoundingClientRect().height)+'px';
     if(r===current){
      cn.style.height='';
      const room=limit-cn.getBoundingClientRect().top;
      cn.style.maxHeight=Math.max(rowHeight,Math.floor(room))+'px';
     }else cn.style.maxHeight='';
     cn.style.overflowY='auto';
    }
    const h=node.getBoundingClientRect().height||0;last={r,bottom:y+h};y+=h;}
   if(last&&last.bottom>limit&&last.r===current&&model.turn()){synchronize();return;}
   w.__megulitHitRegionsRefresh?.();}
  /* 2026-12-23 (沙耶の唄 (沙耶之歌), ISLAND: a paragraph's translation was printed over the paragraphs after it). Until now nothing on a page
     asked how much room a line has: the Japanese took the reader's own row height, taller than the game's as soon as there are readings, so
     its rows ran down into the next paragraph, and the translation went under it at its full height. Now:
     1. The Japanese stands on the game's rows: first row on the reported top, the reported distance between the rows, the reported row
        breaks where the engine gives them. Its size never changes here; a reading fits between two rows (gal.js measureRuby).
     2. The translation has the room from the last Japanese row to the next row of any other line of the page (less that row's readings), or
        to b.translationLimit at the foot of the game. Rows written without a blank row between them leave none: then it takes the rest of
        the line's own last row, right of its last character. It never goes out of the game, onto its buttons or over another line; where not even
        one row is free it is not shown, except the line being read: that one then has a row on a plate right above its own first row,
        over a line already read (b.translationRowOver, text-place.js: one rule with its lines).
     3. What does not fit: with 译文自动缩小 on the row distance and the size (down to .8) give way if that shows all of it; otherwise, and
        always with it off, size and row distance are the user's, one row is shown (the whole rows that fit with 自动挪开 on) and the
        wheel brings the rest
        (game-fit.js data-scroll, interaction.js).
     4. With 「译文位置」 on 日文上面 the first place is the room over the line's first row, down from the row of another line above it (or the
        top of the game), one row of it at least; without that much it goes on with 2.
     Everything is measured along two axes, block (from row to row) and inline (along a row), so a page of columns (a position with
     vertical:true, rows running from right to left) is the same page turned: block = distance leftwards. */
  const KANJI=/[\u3400-\u9fff\uf900-\ufaff々〆ヶ]/;
  /* from the node's own corner in layout px: the page may be measured while the reader fades in scaled */
  function rowsOf(l){const rows=[],n=l.node.getBoundingClientRect(),zoom=(l.vertical?n.height/l.node.offsetHeight:n.width/l.node.offsetWidth)||1,inline=v=>l.i+(v-(l.vertical?n.top:n.left))/zoom;for(const c of l.node.querySelectorAll('.sentence-text .char-token')){if(!c.textContent.trim())continue;const q=c.getBoundingClientRect();if(!q.width||!q.height)continue;
    const at=l.vertical?-(q.left+q.right)/2:(q.top+q.bottom)/2,i0=inline(l.vertical?q.top:q.left),i1=inline(l.vertical?q.bottom:q.right);let row=rows.at(-1);
    if(!row||Math.abs(row.at-at)>(l.vertical?q.width:q.height)*.5)rows.push(row={at,i0,i1,kanji:false});row.i0=Math.min(row.i0,i0);row.i1=Math.max(row.i1,i1);if(KANJI.test(c.textContent))row.kanji=true;}return rows;}
  /* The rows an engine names (rows: [first character, x, y] each), when they are this text's. */
  function reportedRows(r,pos){const rows=pos.rows,n=[...r.source].length;return Array.isArray(rows)&&rows.length>0&&pos.count===n&&rows.every((q,i)=>Array.isArray(q)&&q.length===3&&q.every(Number.isFinite)&&q[0]<n&&(i?q[0]>rows[i-1][0]:q[0]===0))?rows:null;}
  function closeUp(node,rows,source,want,size){const jp=node.querySelector('.sentence-text'),name='--megulit-gal-jp-spacing',n=[...source].length;
   const key=[source,Math.round(want*10),size,rows?.length,jp.childNodes.length,w.getComputedStyle(jp).fontFamily].join('|');if(node.__megulitCloseUp===key)return;node.__megulitCloseUp=key;node.style.removeProperty(name);if(!rows)return;
   const range=d.createRange();range.selectNodeContents(jp);const wide=range.getBoundingClientRect().width;if(!(wide>want+1))return;
   const longest=Math.max(1,...rows.map((q,i)=>(rows[i+1]?.[0]??n)-q[0])),base=parseFloat(w.getComputedStyle(jp).letterSpacing)||0;
   node.style.setProperty(name,Math.max(-size*.16,base-(wide-want)/longest).toFixed(2)+'px');}
  function setBreaks(jp,rows){const at=(rows||[]).slice(1).map(q=>q[0]),key=at.join(',');if((jp.__megulitPageBreaks||'')===key)return;jp.__megulitPageBreaks=key;for(const br of jp.querySelectorAll('.megulit-page-br'))br.remove();
   for(const i of at){const c=jp.querySelector('.char-token[data-index="'+i+'"]');if(c){const br=d.createElement('br');br.className='megulit-page-br';(c.closest('.megulit-ruby-base')||c).before(br);}}}
  function settle(lines,p){
   for(const l of lines){l.seen=rowsOf(l);const n=l.rows?.length||l.seen.length,step=n>1?l.span/(n-1):0;l.pitch=step>=l.size*.95&&step<=l.size*3?step:0;}
   const steps=lines.map(l=>l.pitch).filter(Boolean).sort((a,c)=>a-c),common=steps[steps.length>>1]||0;
   for(const l of lines){if(!l.pitch)l.pitch=common||l.size*1.5;const n=l.rows?.length||l.seen.length||Math.round(l.span/l.pitch)+1;
    l.node.style.setProperty('--megulit-island-row',l.pitch+'px');l.node.style.setProperty('--megulit-island-lead',(l.size-l.pitch)/2+'px');
    l.at=Array.from({length:n},(_,i)=>({l,b0:l.b+i*l.pitch,b1:l.b+i*l.pitch+l.size,i0:l.seen[i]?.i0??l.i,i1:l.seen[i]?.i1??l.i+l.length,kanji:l.seen[i]?.kanji===true}));}
   /* a reading is measured against the row above it: again when a row of the page moved */
   const key=lines.map(l=>[l.b,l.pitch,l.size].map(v=>v.toFixed(1)).join('/')).join(' ');
   if(root.__megulitPageRows!==key){root.__megulitPageRows=key;for(const l of lines){const jp=l.node.querySelector('.sentence-text');if(jp.querySelector('.megulit-ruby-base'))b.measurePlacedRuby?.(jp);}}
   const only=d.body.classList.contains('megulit-gal-zh-only'),all=lines.flatMap(l=>l.at);
   for(const q of all){q.top=q.b0;if(only||p.furigana!==true||!q.kanji)continue;const above=Math.max(-Infinity,...all.filter(o=>o.b1<=q.b0+1).map(o=>o.b1));q.top-=Math.min(q.l.size*(.3+(Number(p.rubyScale)||.55)),q.b0-above);}
   fitTranslations(lines,all,p);}
  /* lines: those whose translation is placed; all: every row of Japanese on the page */
  function fitTranslations(lines,all,p){
   const only=d.body.classList.contains('megulit-gal-zh-only'),rootStyle=w.getComputedStyle(d.documentElement),ratio=(d.body.classList.contains('megulit-game-style')?1.65:1.3)+(parseFloat(rootStyle.getPropertyValue('--megulit-translation-line-offset'))||0),shrink=p.translationAutoShrink!==false;
   const current=model.current(),taken=[];
   for(const l of [...lines].sort((a,c)=>(c.r===current)-(a.r===current)||a.b-c.b)){
    const {node}=l,cn=node.querySelector('.megulit-cn-output'),row=node.querySelector('.megulit-cn-row'),scroller=l.vertical?row:cn,shown=cn.textContent.trim();
    const paint=f=>{node.classList.toggle('megulit-island-tail',f.tail===true);node.classList.toggle('megulit-island-over',f.over===true);node.classList.toggle('megulit-island-cn-none',f.none===true);row.classList.toggle('megulit-cn-plate',f.plate===true);
     for(const [k,v]of Object.entries({'--megulit-island-cn-size':f.size+'px','--megulit-island-cn-line':String(f.line),'--megulit-island-cn-width':f.length+'px','--megulit-island-tail-i':(f.tail?f.i-l.i:0)+'px','--megulit-island-tail-b':(f.tail?f.start-l.b:0)+'px'}))node.style.setProperty(k,v);
     if(!(f.max>0||node.__megulitFit?.fit.max>0))return;
     const max=l.vertical?'max-width':'max-height',flow=l.vertical?'overflow-x':'overflow-y';if(f.max>0){scroller.style.setProperty(max,f.max+'px','important');scroller.style.setProperty(flow,'auto','important');}else{scroller.style.removeProperty(max);scroller.style.removeProperty(flow);}
     scroller.toggleAttribute(l.vertical?'data-vscroll':'data-scroll',f.max>0);};
    const natural={size:l.cnSize,line:ratio,length:l.cnLength,i:l.i,max:0};
    if(!shown||cn.hidden||!b.translationRows||d.body.classList.contains('megulit-gal-ja-only')){paint(natural);node.__megulitFit=null;continue;}
    const last=l.at.at(-1),others=[...all.filter(q=>q.l!==l),...taken],floor=l.cnSize*(shrink?.8:1);
    const end=(start,i0,i1,limit)=>Math.min(limit,...others.filter(q=>q.i1>i0+1&&q.i0<i1-1&&q.b1>start+1).map(q=>q.top)),box=l.box,foot=box.foot(l.size);
    const under=only?l.b:l.under??last.b1+Math.max(0,parseFloat(rootStyle.getPropertyValue('--megulit-gal-gap'))||0),places=[{start:under,i:l.i,length:l.cnLength,room:end(under,l.i,l.i+l.cnLength,foot)-under}],over=depth=>{const pinned=Math.min(last.b1,(box.end??foot)-depth);return p.translationAutoPlace!==true&&last.b1-pinned<=l.cnSize*.5?Math.max(box.start,pinned):b.translationRowOver(l.at[0].top,box.start,foot,depth);};
    if(!only&&b.translationAbove?.()){/* the grid clears the node's style before each layout: measured like that, the scrolled translation would go back to its first row */if(node.__megulitFit)paint(node.__megulitFit.fit);
     const head=l.at[0],far=l.i+l.cnLength,top=l.under===undefined?head.top:Math.min(head.top,b.readingTop(node.querySelector('.sentence-text'),head.b0)),edge=top-Math.max(0,parseFloat(rootStyle.getPropertyValue('--megulit-gal-gap'))||0);
     places.unshift({tail:true,over:true,edge,start:edge,i:l.i,length:l.cnLength,room:edge-Math.max(box.start,...others.filter(q=>q.b0<head.b0-1&&q.i1>l.i+1&&q.i0<far-1).map(q=>q.b1))});}
    if(!only){/* the blank leading of its rows may reach into the space above and below the row; its characters stay beside the Japanese */
     const i=last.i1+l.size*.5,deepest=Math.max(foot,last.b1);let to=Math.min(box.inline,Math.max(l.i+l.cnLength,...all.map(q=>q.i1)));
     for(const q of others)if(q.b1>last.b0+1&&q.b0<last.b1-1&&q.i0>=last.i1-1)to=Math.min(to,q.i0-l.size*.5);
     if(to-i>=floor*6)places.push({tail:true,start:last.b0,i,length:to-i,room:end(last.b0,i,to,deepest)-last.b0});}
    if(l.r===current)places.push({tail:true,plate:true,start:over(l.cnSize*ratio),i:l.i,length:l.cnLength,room:l.cnSize*ratio});
    const css=w.getComputedStyle(cn),key=JSON.stringify([shown,places,l.cnSize,ratio,shrink,p.translationAutoPlace===true,l.vertical,css.fontFamily,css.fontWeight,css.letterSpacing,d.fonts?.status,fontsLoaded]);
    /* a character whose font is still on its way measures as nothing: a first fit waits for it (loadingdone lays the page out again) */
    if(d.fonts?.status==='loading'&&!node.__megulitFit){paint({...natural,none:true});continue;}
    if(node.__megulitFit?.key!==key){const at=[scroller.scrollTop,scroller.scrollLeft],same=node.__megulitFit?.text===shown;let fit=null;
     for(const f of places){const tight=Math.min(ratio,1.15);let room=0,deep=0;if(f.room<floor)continue;
      const tryAt=(size,line)=>{paint({...natural,...f,size,line});deep=l.vertical?cn.offsetWidth:cn.offsetHeight;room=f.plate?size*line:f.room+(f.over?(line-1)*size/2:f.tail?(line-1)*size:0);return deep<=room+.75;};
      const placed=(size,line,max=0)=>{if(f.over)f.start=f.edge-(max||deep);else if(f.plate)f.start=over(max||deep);else if(f.tail){const lead=(line-1)*size/2;f.start=last.b0-lead+Math.max(0,(l.size+2*lead-(max||deep))/2);}return {...f,size,line,max};};
      if(tryAt(l.cnSize,ratio)){fit=placed(l.cnSize,ratio);break;}
      if(shrink){if(tryAt(l.cnSize,tight)){fit=placed(l.cnSize,tight);break;}
       if(tryAt(floor,tight)){let lo=floor,hi=l.cnSize;while(hi-lo>.5){const mid=(lo+hi)/2;if(tryAt(mid,tight))lo=mid;else hi=mid;}tryAt(lo,tight);fit=placed(lo,tight);break;}}
      for(const line of shrink?[ratio,tight]:[ratio]){tryAt(l.cnSize,line);const rows=b.translationRows(cn,room),max=p.translationAutoPlace===true?rows:Math.min(rows,b.translationRow(cn));if(max>0){fit=placed(l.cnSize,line,max);break;}}
      if(fit)break;}
     fit={...natural,...(fit||{none:true})};paint(fit);node.__megulitFit={key,text:shown,fit};if(same){scroller.scrollTop=at[0];scroller.scrollLeft=at[1];}else scroller.scrollTop=scroller.scrollLeft=0;
    }else paint(node.__megulitFit.fit);
    const fit=node.__megulitFit.fit;b.gameFit?.refreshScroll?.(scroller);if(fit.none)continue;
    const deep=l.vertical?scroller.offsetWidth:scroller.offsetHeight;taken.push({l,b0:fit.start,top:fit.start,b1:fit.start+deep,i0:fit.i,i1:fit.i+fit.length});}
  }
  function place(){if(!active||!root)return;if(FLOW.has(engine)){placeFlow();return;}const info=b.galLayoutInfo?.(),p=b.galPreferences?.()||{},dpr=w.devicePixelRatio||1,cw=(info?.clientWidth||1280)/dpr,ch=(info?.clientHeight||720)/dpr,ox=(info?.clientX??((info?.readerX||0)-(p.x||0)*(info?.clientWidth||1280)/100))/dpr,oy=(info?.clientY??((info?.readerY||0)-(p.y||0)*(info?.clientHeight||720)/100))/dpr,ref=model.records.find(r=>r.position)?.position,bw=ref?.sw>0?ref.sw:1280,bh=ref?.sh>0?ref.sh:720,k=Math.min(cw/bw,ch/bh),left=ox+(cw-bw*k)/2,top=oy+(ch-bh*k)/2;
   /* NVL pages (every paged engine but ISLAND's ADV-style pages) dim earlier sentences unless the engine reports each line's own colour (then that colour already is the game's read/unread look) or the user turned it off. */const dim=engine!=='cs2'&&p.pageDimPast!==false&&!model.records.some(r=>r.position?.color);
   const lines=[];/* 内边距 is the reader box's: a page line has no box, so only what the user moved it by counts. A calibrated map was measured with it at 0. */const inset=w.__megulitTextPosition?.getMap?.()?{}:w.MeguLitGameStyle.defaults||{},padX=(Number(p.paddingX)||0)-(inset.paddingX||0),padY=(Number(p.paddingY)||0)-(inset.paddingY||0);
   const readOnly=p.hookHide===false;for(const r of model.records){const node=nodes.get(r);if(!node)continue;const pos=r.position;node.hidden=!pos;if(!pos)continue;let x,y,width,size;
    if(pos){const mapped=w.__megulitTextPosition?.mapExtent?.(pos);if(mapped){x=mapped.x/dpr+ox;y=mapped.y/dpr+oy;width=mapped.width/dpr;size=mapped.size/dpr;}else{x=left+pos.x0*k;y=top+pos.y0*k;width=(pos.x1-pos.x0+pos.size)*k;size=pos.size*k;}}
    const vertical=pos.vertical===true,scale=size/pos.size,own=userSize(p),many=!r.source.includes('\n')&&(vertical?pos.x1>pos.x0:pos.y1>pos.y0);let narrowed=false;
    width=Math.max(size*2,width+size*.6);const centered=!vertical&&model.records.filter(r=>r.position).length===1&&pos.y1===pos.y0&&Math.abs((pos.x0+pos.x1+pos.size)/2-bw/2)<=Math.max(12,pos.size*.75);
    x+=padX*k;{const tp=w.__megulitTextPosition,m0=tp?.getMap?.();/* One base for the whole life of the map (user: saving the work settings made the page jump, because the base switched from the session's first values to the map's). A map without one gets the current values written into it and saved. */if(m0&&!Number.isFinite(m0.px)){const fixed={...m0,px:Number(p.x)||0,py:Number(p.y)||0,pw:Number(p.width)||100};tp.setMap?.(fixed);try{w.__megulitTranslateRequest?.(JSON.stringify({type:'textPosMapSave',map:fixed,key:b.gameProfileKey?.()}));}catch{}}const m1=tp?.getMap?.(),base=Number.isFinite(m1?.px)?{x:m1.px,y:m1.py,w:m1.pw}:(w.__megulitPageBase||(w.__megulitPageBase={x:Number(p.x)||0,y:Number(p.y)||0,w:Number(p.width)||100}));x+=((Number(p.x)||0)-base.x)*cw/100;y+=((Number(p.y)||0)-base.y)*ch/100;if(base.w>0&&Number(p.width)>0)width*=Number(p.width)/base.w;narrowed=base.w>0&&Number(p.width)<base.w-.05;}y+=padY*k;width=Math.max(size*2,width-2*padX*k);/* ISLAND 2026-11-28 (owner: 「现在为啥老超出去会话框啊 原文我记得是两行啊」, a quoted line the game drew on two rows ran on one row over the SKIP/AUTO buttons): a line the game drew on more rows than its text has breaks wraps at its drawn width (megulit-island-wrap above, ISLAND included), and no line runs past the game's client on the right */{const room=ox+cw-x;if(!vertical&&room>=size*2)width=Math.min(width,room);}
    /* the engine's own row breaks when it gives them; else the text wraps at the drawn width. A size or width of the user's own wraps by itself. */const rows=many&&!narrowed&&!own?reportedRows(r,pos):null,wraps=narrowed||many;{const wrap=wraps&&!rows;if(node.classList.contains('megulit-island-wrap')!==wrap){node.classList.toggle('megulit-island-wrap',wrap);b.alignText?.();}}
    node.classList.add('megulit-island-rows');node.classList.toggle('megulit-island-vertical',vertical);node.querySelector('.megulit-cn-row').classList.toggle('megulit-vertical-row',vertical);setBreaks(node.querySelector('.sentence-text'),rows);
    const right=x+(pos.x1-pos.x0)*scale+size,column=Math.max(size*2,Math.min(oy+ch-y,(pos.y1-pos.y0+pos.size*1.6)*scale));
    for(const [key,value]of Object.entries(vertical?{left:right+'px',top:y+'px',width:'auto',height:column+'px',transform:'translateX(-100%)'}:{left:x+'px',top:y+'px',width:width+'px',height:'auto',transform:'none'}))node.style.setProperty(key,value);
    const grow=own?own/size:1;width*=grow;size*=grow;node.style.setProperty('--megulit-island-jp-size',size+'px');node.style.setProperty('--megulit-island-indent',(rows?((vertical?rows[0][2]-pos.y0:rows[0][1]-pos.x0)*scale):0)+'px');/* issue 468: a translation size the user set (home settings or Alt+T) is used as it is; the game's size only caps an automatic one */const cnSize=userSize(p,true)||d.body.classList.contains('megulit-game-style')&&parseFloat(w.getComputedStyle(d.documentElement).getPropertyValue('--megulit-gal-cn-size'))||Math.min(size, (p.translationSize||24)*k);node.style.setProperty('--megulit-island-align',centered?'center':'left');
    // The engine reports each line's own fill colour (read lines and unread lines differ in many games): follow it while
    // game style sync is on, otherwise keep the user's single text colour.
    const paint=w.MeguLitGameStyle.paintFor(p,r.read===true,pos.color||'');for(const [key,value]of Object.entries(w.MeguLitGameStyle.paintVariables(paint)))node.style.setProperty(key,value);
    /* the opacity and outline the game drew this page line with (read lines dimmed or outlined differently); furigana follows */
    {const lp=pos.style&&w.MeguLitGameStyle.linePaint?w.MeguLitGameStyle.linePaint(p,'',pos.color||'',pos.style):null;if(lp?.sampled)node.style.setProperty('--megulit-gal-color',lp.color);for(const key of ['--megulit-jp-stroke-color','--megulit-ruby-stroke-color'])if(lp?.sampled&&lp.edge)node.style.setProperty(key,lp.edge);else node.style.removeProperty(key);
     /* dark glyphs the game draws without an outline (text-position.js does the same for a single line) */
     const G=w.MeguLitGameStyle,plain=lp?lp.plain||'':pos.style?.look||pos.style?.edge||pos.style?.shadow?'':G.plainEdge?.(p,pos.color||(r.read===true&&p.readTextColor)||p.textColor)||'';node.classList.toggle('megulit-plain-outline',!!plain);if(plain){node.style.setProperty('--megulit-plain-edge',plain);/* over what paintVariables just set */for(const key of ['--megulit-gal-jp-stroke','--megulit-gal-cn-stroke'])node.style.setProperty(key,'max(.1em,1.4px)');}else node.style.removeProperty('--megulit-plain-edge');
     const bare=plain?false:lp?lp.bare===true:w.MeguLitGameStyle.bareInk?.(p,pos.color||'')===true;if(bare){for(const key of ['--megulit-jp-stroke-color','--megulit-ruby-stroke-color','--megulit-cn-stroke-color'])node.style.setProperty(key,'transparent');node.style.setProperty('--megulit-gal-text-shadow','none');node.style.setProperty('--megulit-gal-shadow','none');}
     else for(const key of ['--megulit-cn-stroke-color','--megulit-gal-shadow'])node.style.removeProperty(key);}
    // Translation wrap width (user, 2026-11-03: it ran far past the Japanese with no setting): 0 follows the Japanese
    // line's width; otherwise it may run on to that share of the game width (75 % by default, the old fixed value),
    // never narrower than the Japanese.
    const share=Number.isFinite(Number(p.translationWidth))?Number(p.translationWidth):75;
    /* the translation keeps to the same text area: a wrapped line's translation wraps at that line's width, any other never runs past the client's right edge */const cnLength=vertical?column:centered||share<=0||wraps?width:Math.max(width,Math.min(cw*share/100,ox+cw-x));
    lines.push({r,node,vertical,rows,size,cnSize,cnLength,span:(vertical?pos.x1-pos.x0:pos.y1-pos.y0)*scale*grow,b:vertical?-right:y,i:vertical?y:x,length:vertical?column:width,box:vertical?{foot:()=>-Math.max(0,ox)-8,end:-Math.max(0,ox),start:-Math.min(w.innerWidth,ox+cw),inline:oy+ch}:{foot:glyph=>b.translationLimit?.(oy+ch,glyph)??oy+ch,end:oy+ch,start:Math.max(0,oy),inline:ox+cw}});
    // Read-only capture keeps the original Japanese visible; the overlay owns only its Chinese in that mode. Decided by
    // the user's hide setting, not by each report's hidden flag: that flag is 0 for lines laid out before the stream
    // was selected and during skip bursts, and the game then still erases the original, leaving no Japanese at all.
    /* 2026-12-24 live test (沙耶の唄 (沙耶之歌)): a reading font wider than the game's ran past the game's right edge and its last
       characters were cut. The size stays the game's; the letters close up until the longest row is as wide as the game drew it. */
    if(engine==='nitroplus'&&!vertical)closeUp(node,own?null:rows||(many?null:[[0]]),r.source,(pos.x1-pos.x0+pos.size)*scale,size);
    node.classList.toggle('megulit-island-past',dim&&model.past(r));node.classList.toggle('megulit-island-original-visible',readOnly);const jp=node.querySelector('.sentence-text');if(!r.revealed){r.revealed=true;revealWithRuby(jp);}const cn=node.querySelector('.megulit-cn-output');if(!cn.hidden&&r.state==='ready'&&r.translation&&cn.dataset.revealValue!==r.translation){cn.dataset.revealValue=r.translation;w.MeguLitTypewriter?.text(cn,r.translation);}jp.style.minHeight=readOnly&&!vertical?((pos.y1-pos.y0+pos.size)*k)+'px':'0px';}
   settle(lines,p);
   w.__megulitHitRegionsRefresh?.();}
  b.pageTranslationActive=()=>active;
  b.updateStudyPage=line=>{if(!active)return false;const rec=model.records.findLast(r=>r.sourceSequence===line.hookSequence&&r.source===line.text);if(rec){rec.studyLine=line;synchronize();}return true;};
  b.refreshPageTranslations=()=>{if(!active)return false;revision++;for(const r of model.records){r.requested=false;r.translation='';r.state='pending';b.markTranslationSource?.(nodes.get(r)?.querySelector('.megulit-cn-output'),null);}requests.clear();synchronize();return true;};
  b.deliverPageTranslation=(id,text,error,message,context=null)=>{if(b.acceptTranslationTarget?.(context)===false)return true;const r=requests.get(id);if(!r)return false;requests.delete(id);if(!active||!model.records.includes(r))return true;/* E349: "Superseded sentence" showed under a line as its translation. */if(error&&/Superseded sentence|AbortError|aborted|已跳过过期/i.test(String(message||''))){r.requested=false;r.state='pending';scheduleRetry();return true;}/* 2026-12-24 live test (沙耶の唄 (沙耶之歌)): a failure arrives as a code, and TRANSLATION_UNAVAILABLE stood under the line */r.translation=error?(/^[A-Z][A-Z0-9_]{5,}/.test(message||'')?'翻译暂不可用 · Alt+T':message||''):String(text||'');b.markTranslationSource?.(nodes.get(r)?.querySelector('.megulit-cn-output'),error?null:context);b.refreshTranslationOrigin?.();r.state=error?'error':'ready';if(!error&&r.translation.trim())b.backlogTranslated?.(r.source,r.translation);b.lastTranslationError=error?message:'';synchronize();return true;};
  b.islandPage={model,/* text-place.js: the first line with its places is here, and this page has it */placed:()=>{if(active&&FLOW.has(engine))b.galStatus?.({hookActive:true});},/* the engine of the page now shown ('' when none): cover-frame.js lays its frame over a positioned page */pageEngine:()=>active?engine:'',accept(m,dialogue){if(m.type==='gameClosed'||m.hookSource===null){flowGrid='';if(m.type==='gameClosed')announced.clear();if(paged(engine)){active=false;engine='';reset();d.body.classList.remove('megulit-island-active','megulit-hook-reader-active');}return false;}
    if(typeof m.hookSourceEngine==='string'&&m.hookSourceEngine!==engine){if(paged(engine)){active=false;reset();d.body.classList.remove('megulit-island-active');}engine=m.hookSourceEngine;}
    if(!paged(engine))return false;
    // The coordinate page renderer already owns these rows and their translation.
    const spatial=!b.textPlaceEngineRowsActive?.()&&!(FLOW.has(engine)&&b.textPlaceComes?.())&&d.body.classList.contains('megulit-ui-translation')&&(b.isGalBound?.()??d.body.classList.contains('megulit-gal-bound'));
    if(active&&!spatial){const rec=model.current();active=false;for(const timer of timers.values())clearTimeout(timer);timers.clear();requests.clear();dropView();scope='';scopeCurrent=null;scopeRevision=0;send({type:'pageTranslationScope',key:''});d.body.classList.remove('megulit-island-active','megulit-hook-reader-active');if(typeof m.hookSource!=='string'){m.hookSource=source;m.hookSequence=sequence;if(rec?.speaker)m.hookSpeaker??=rec.speaker;if(rec?.studyLine)m.studyLine??=rec.studyLine;}}
    if(!active&&spatial){active=true;session++;}
    if(typeof m.hookSource==='string'){dialogue??=b.splitDialogue?.(m.hookSource,m);const next=dialogue?.text??m.hookSource,nextSequence=m.hookSequence??sequence+1;if(next.trim()&&(next!==source||nextSequence!==sequence)){source=next;sequence=nextSequence;if(typeof m.hookFlowGrid==='string')flowGrid=m.hookFlowGrid;const rec=FLOW.has(engine)?model.flow(next,nextSequence,{pageStart:m.hookFlowPageStart===true,index:m.hookSourceIndex,row:m.hookFlowRow}):model.source(next,nextSequence,m.hookSourceLine,m.studyLine?.original);if(m.studyLine)rec.studyLine=m.studyLine;rec.speaker=m.hookSpeaker||dialogue?.name;rec.preview=m.hookSourcePreview===true;rec.cardinalPair=m.cardinalPair;b.prefetchRuby?.(next);if(typeof m.hookSourceRead==='boolean')rec.read=m.hookSourceRead;if(active&&!rec.obsolete){b.sourceText=next;b.onSourceText?.(next);}}}
    if(m.hookSpeakerLate&&m.hookSpeaker){const rec=model.current();if(rec?.sourceSequence===m.hookSpeakerLate)rec.speaker=m.hookSpeaker;}
    else if(typeof m.hookSource!=='string'&&m.hookSourcePreview===false){const rec=model.current();if(rec)rec.preview=false;}
    if(!active)return false;
    synchronize();return true;},page(m){if(ANNOUNCED.has(m?.engine))announced.add(m.engine);if(!paged(m?.engine))return false;if(FLOW.has(m.engine)){if(m.same===false&&model.clearFlow())synchronize();return true;}model.page(m);synchronize();return true;},position(m){if(!/^(?:cs2_screen_v[13]|(?:krkr|renpy|ocr|nitroplus)_screen_v1)$/.test(m?.engine))return false;model.position(m);if(active)pageScope();place();scheduleLayout();return true;},refresh:()=>{place();b.cardinalPair?.refresh();scheduleLayout();},status:()=>({active,sequence,chars:source.length,rendered:!!root?.isConnected,pairs:model.records.length,positioned:model.records.filter(r=>r.position).length,typing:null})};
  const style=d.createElement('style');style.textContent=`
body.megulit-gal-bound .sentence-window.megulit-island-page{left:0!important;top:0!important;width:0!important;height:0!important;min-width:0!important;margin:0!important;padding:0!important;overflow:visible!important}
.megulit-island-pair[hidden]{display:none!important}
/* E349 (user: earlier lines are made transparent, not darker: 30 % opacity, colours unchanged). */
.megulit-island-pair{position:fixed;box-sizing:border-box;overflow:visible;background:transparent;transform-origin:top left;transition:opacity .6s ease}
.megulit-island-pair.megulit-island-past{opacity:var(--megulit-island-past-opacity,.3)}
/* FLOW pages wrap like the game: at the calibrated box width, strict kinsoku, continuation rows without the leading indent (the indent is the line's own first character). */
body.megulit-gal-bound .sentence-window .megulit-island-pair.megulit-island-flow .sentence-text,body.megulit-gal-bound .sentence-window .megulit-island-pair.megulit-island-flow .sentence-text[data-megulit-native-breaks]{white-space:pre-wrap!important;line-break:strict;word-break:normal;overflow-wrap:anywhere}
.megulit-island-pair.megulit-island-flow .megulit-cn-row[hidden]{display:none!important}
/* E352/E358: a line the game draws in translation is not drawn again on top; a line its font cannot draw (the game hides it) is
   drawn by MeguLit. While the game draws translations, a line not answered yet stays hidden until it is. */
/* E422 (user, WoH: the drag highlight flew off the screen): on a page the text window is a 0x0 point and each line is placed on
   its own; the dashed frame goes around the lines instead. */
body.megulit-box-dragging .sentence-window.megulit-island-page{outline:none!important}
body.megulit-box-dragging .sentence-window.megulit-island-page .megulit-island-pair:not([hidden]){outline:2px dashed var(--theme-primary,#e0495a)!important;outline-offset:2px}
/* E351 page grid: one fixed cell per character, the game's row height, its breaks only; a line's translation shows while it is the current line (an earlier one would cover the rows the game writes next). */
body.megulit-gal-bound .sentence-window .megulit-island-pair.megulit-flow-grid .sentence-text,body.megulit-gal-bound .sentence-window .megulit-island-pair.megulit-flow-grid .sentence-text.megulit-furigana,body.megulit-gal-bound .sentence-window .megulit-island-pair.megulit-flow-grid .sentence-text[data-megulit-native-breaks]{font-size:var(--megulit-flow-size)!important;line-height:var(--megulit-flow-row)!important;letter-spacing:var(--megulit-flow-spacing)!important;text-indent:var(--megulit-flow-indent)!important;white-space:pre!important;margin-top:0!important}
.megulit-island-pair.megulit-flow-grid.megulit-island-past .megulit-cn-row{display:none!important}
@media (prefers-reduced-motion:reduce){.megulit-island-pair{transition:none}}
body.megulit-gal-bound .megulit-island-pair .sentence-text{width:100%!important;font-size:var(--megulit-island-jp-size,28px)!important;line-height:var(--megulit-gal-line-height,1.25)!important;padding:0!important;letter-spacing:var(--megulit-gal-jp-spacing,0px)!important;text-indent:0!important;text-align:left!important}
body.megulit-gal-bound .megulit-island-pair .sentence-text{white-space:pre!important}/* a wrapped line (narrowed width, or drawn on more rows than its text has breaks) must win over the rule above in the bound reader, where its body selector made it the stronger one */body.megulit-gal-bound .megulit-island-pair.megulit-island-wrap .sentence-text,.megulit-island-pair.megulit-island-wrap .sentence-text{white-space:pre-wrap!important;line-break:strict;overflow-wrap:anywhere}
.megulit-island-pair .megulit-cn-output{font-size:var(--megulit-island-cn-size,24px)!important;line-height:var(--megulit-island-cn-line,calc(1.3 + var(--megulit-translation-line-offset,0)))!important;background-size:100% calc(var(--megulit-island-cn-line,calc(1.3 + var(--megulit-translation-line-offset,0))) * 1em)!important;text-align:var(--megulit-island-align,left)!important;text-align-last:auto!important;white-space:pre-wrap!important;text-indent:0!important}
body.megulit-gal-bound .megulit-island-pair .sentence-text.megulit-furigana{line-height:max(calc(var(--megulit-ruby-line) * 1em),var(--megulit-ruby-floor,0px))!important;margin-top:-.3em!important}
body.megulit-gal-bound .megulit-island-pair .sentence-text .megulit-ruby-base[data-megulit-reading]::before{font-size:min(var(--megulit-ruby-actual-size,.52em),var(--megulit-island-ruby-cap,999px))!important}
body.megulit-gal-bound .megulit-island-pair .megulit-cn-row{width:var(--megulit-island-cn-width,100%)!important;margin:var(--megulit-gal-gap,4px) 0 0!important}
/* a positioned page line (settle): the rows of the game, the reported top on the first character's box, nothing of the row's leading outside it */
body.megulit-gal-bound .sentence-window .megulit-island-pair.megulit-island-rows .sentence-text:is(.sentence-text,.megulit-furigana,[data-megulit-native-breaks]){line-height:var(--megulit-island-row)!important;margin-block:var(--megulit-island-lead)!important;margin-inline:0!important;text-indent:var(--megulit-island-indent,0px)!important}
body.megulit-gal-bound .sentence-window .megulit-island-pair.megulit-island-rows .megulit-cn-row{margin:0!important;margin-block-start:max(0px,var(--megulit-gal-gap,4px))!important;width:auto!important;inline-size:var(--megulit-island-cn-width,100%)!important}
body.megulit-gal-bound.megulit-gal-zh-only .sentence-window .megulit-island-pair.megulit-island-rows .megulit-cn-row{margin-block-start:0!important}
body.megulit-gal-bound .sentence-window .megulit-island-pair:is(.megulit-island-rows,.megulit-flow-grid).megulit-island-tail .megulit-cn-row{position:absolute!important;margin:0!important;inset:auto!important;inset-inline-start:var(--megulit-island-tail-i)!important;inset-block-start:var(--megulit-island-tail-b)!important}
body.megulit-gal-bound .sentence-window .megulit-island-pair:is(.megulit-island-rows,.megulit-flow-grid) .megulit-cn-output{font-size:var(--megulit-island-cn-size,24px)!important;line-height:var(--megulit-island-cn-line,1.3)!important;background-size:100% calc(var(--megulit-island-cn-line,1.3) * 1em)!important}
body.megulit-gal-bound .sentence-window .megulit-island-pair.megulit-island-tail:not(.megulit-island-over) .megulit-cn-output{text-align:start!important}
.megulit-island-pair.megulit-island-cn-none .megulit-cn-row{display:none!important}
.megulit-island-pair.megulit-island-vertical,.megulit-island-pair.megulit-island-vertical .megulit-cn-row.megulit-vertical-row{writing-mode:vertical-rl!important}
body.megulit-gal-bound .sentence-window .megulit-island-pair.megulit-island-vertical .sentence-text{width:auto!important;height:100%!important}
.megulit-island-pair.megulit-island-vertical .megulit-cn-row[data-vscroll]{overflow-y:hidden!important;overscroll-behavior:contain;scrollbar-width:none}
body.megulit-gal-bound .megulit-island-pair.megulit-island-vertical .sentence-text .megulit-ruby-base[data-megulit-reading]::before{writing-mode:vertical-rl;left:100%!important;top:50%!important;transform:translate(0,-50%)!important;font-size:min(var(--megulit-ruby-scale,.5em),calc(var(--megulit-island-row) - var(--megulit-island-jp-size)))!important}
.megulit-island-pair.megulit-island-original-visible .sentence-text{visibility:hidden!important;pointer-events:none!important}
`;d.head.append(style);w.addEventListener('resize',scheduleLayout);new MutationObserver(()=>{if(active&&model.records.length&&!root?.isConnected)synchronize();}).observe(d.documentElement,{childList:true,subtree:true});}
 return {Page,token,install,gridLayout,GRIDS};
});
