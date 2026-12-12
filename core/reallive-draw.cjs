// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* One measured RealLive typewriter surface. The engine keeps the backlog,
   its ruby and the name on other callers. Its upstream character stream is
   still the authority for the sentence, except that during fast-forward it
   can concatenate several pages. The last hidden page identifies the suffix. */
const {logLayout}=require('./profiles/engines/reallive.cjs');
const {formatChars}=require('./text-paths.cjs');
const RUN=/^ToMe_DRAWRUN engine=reallive line=(\d{1,10}) at=(\d{1,3}) n=(\d{1,3})( typing=1)? pen=([\d,;]+) text=([^\u0000-\u001f]{1,22})$/u;
function allowed(h){
 const d=h.profile?.draw;
 return h.profile?.engine==='reallive'&&!!(d?.sourceHide&1)&&h.hidingWanted===true&&logLayout(d);
}
function receive(h,raw){
 if(typeof raw!=='string'||raw.length>420||!allowed(h))return;
 const m=RUN.exec(raw);
 if(!m)return;
 const line=Number(m[1]),at=Number(m[2]),n=Number(m[3]);
 if(!line||line>0x7fffffff||n>384||at>=n)return;
 if(!at)h.reallivePage=null;
 const table=h.profile.draw.engineTable,[ox,oy,w,height,pitch,first,step]=table.textBox;
 const typing=!!m[4],page=at?h.reallivePage:{line,n,typing,rects:[],text:''};
 if(!page||page.line!==line||page.typing!==typing||(!typing&&page.n!==n)||page.rects.length!==at)return;
 const points=m[5].split(';'),chars=[...m[6]];
 if(points.length!==chars.length||at+chars.length>n)return;
 const boxes=[];
 for(let i=0;i<points.length;i++){
  const point=/^(\d{1,4}),(\d{1,4})$/.exec(points[i]);
  if(!point)return;
  const x=Number(point[1]),y=Number(point[2]);
  if(x>=w||y<first||y>=height||(y-first)%step||(!at&&!i&&(x||y!==first)))return;
  const half=/^[\x20-\x7e\uff61-\uff9f]$/.test(chars[i]);
  boxes.push([ox+x,oy+y,half?pitch/2:pitch,pitch]);
 }
 page.rects.push(...boxes);
 page.text+=m[6];
 h.reallivePage=page;
 if(page.rects.length!==n)return;
 const [sw,sh]=table.canvas;
 // A prefix is for painting only. It must never enter recognition,
 // translation, history, pairing, or the reader's hidden-line claiming.
 if(typing){
  h.emit({type:'hookCharRects',engine:'reallive',line,hidden:true,typing:true,sw,sh,viewport:[0,0,0,0],rects:page.rects.slice(),text:page.text});
  return;
 }
 page.time=h.now();
 h.charRects(formatChars({engine:'reallive',line,hidden:true,sw,sh,rects:page.rects,text:page.text}));
}
function current(h,m){
 const page=h.reallivePage;
 if(!page||page.time==null||page.used||m.origin==='history'||!allowed(h)||h.now()-page.time>2000)return m;
 const text=page.text.trim();
 if(!text||!m.text.trimEnd().endsWith(text))return m;
 page.used=true;
 return m.text.trim()===text?m:{...m,text};
}
module.exports={receive,current};
