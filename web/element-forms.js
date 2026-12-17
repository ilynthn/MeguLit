// SPDX-License-Identifier: GPL-3.0-or-later
/* The stage paints its gradient through this shared glyph mask. */
const cache=new Map();
export function glyphFor(ch,size){
 const key=ch+'|'+Math.round(size);if(cache.has(key))return cache.get(key);
 const w=Math.ceil(size*1.5),c=document.createElement('canvas');c.width=w;c.height=w;const x=c.getContext('2d');
 x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font=`600 ${Math.round(size)}px "Noto Serif SC","Noto Serif JP","Source Han Serif SC","Yu Mincho",serif`;x.fillText(ch,w/2,w/2+size*.04);
 const out={mask:c,w};cache.set(key,out);return out;
}
let tmpEl=null;const tmpCanvas=()=>tmpEl||(tmpEl=document.createElement('canvas'));
export function paintGlyph(ctx,g,cx,cy,texture,{glow='',blur=0,alpha=1}={}){
 const tmp=tmpCanvas();if(tmp.width!==g.w){tmp.width=g.w;tmp.height=g.w;}const t=tmp.getContext('2d');t.globalCompositeOperation='source-over';t.clearRect(0,0,g.w,g.w);texture(t,g.w);t.globalCompositeOperation='destination-in';t.drawImage(g.mask,0,0);
 ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=alpha;if(glow){ctx.shadowColor=glow;ctx.shadowBlur=blur;}ctx.drawImage(tmp,cx-g.w/2,cy-g.w/2);ctx.restore();
}
