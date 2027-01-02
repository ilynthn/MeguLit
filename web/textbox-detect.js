/* 2026-11-13 (user: "以后只要有对话框 除非用户主动截图 否则不要拿来当卡牌") fallback check for automatically captured pictures: a game
   dialogue box shows as a full-width band in the lower part of the frame with a straight top edge, an even backdrop and
   small high-contrast text strokes inside. Pictures that look like that are never used as cards. Works on a small RGBA sample. */
const luma=(d,i)=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
export function hasTextBox(data,w,h){if(!data||w<16||h<16)return false;const L=(x,y)=>luma(data,(y*w+x)*4);
 /* 1. a straight horizontal edge across most of the width somewhere in 50-85% of the height */
 let edgeRow=-1,best=0;for(let y=Math.floor(h*.5);y<Math.floor(h*.85);y++){let on=0;for(let x=0;x<w;x++)if(Math.abs(L(x,y+1)-L(x,y-1))>18)on++;const share=on/w;if(share>best){best=share;edgeRow=y;}}
 if(best<.72)return false;
 /* 2. below it: an even backdrop (most pixels near the band's median) with some strong text strokes */
 const y0=edgeRow+2,y1=Math.min(h-1,edgeRow+Math.max(4,Math.floor(h*.22)));if(y1-y0<3)return false;const vals=[];
 for(let y=y0;y<y1;y++)for(let x=1;x<w-1;x++)vals.push(L(x,y));const sorted=[...vals].sort((a,b)=>a-b),med=sorted[sorted.length>>1];
 const even=vals.filter(v=>Math.abs(v-med)<22).length/vals.length,strokes=vals.filter(v=>Math.abs(v-med)>70).length/vals.length;
 return even>.55&&strokes>.02&&strokes<.4;}
export function imageHasTextBox(img,{canvas=()=>document.createElement('canvas')}={}){try{const w=96,h=Math.max(16,Math.round(96*(img.naturalHeight||4)/(img.naturalWidth||3))),c=canvas();
 c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,w,h);return hasTextBox(x.getImageData(0,0,w,h).data,w,h);}catch{return false;}}
/* 2027-01-02（店主：大图别选满屏文字的截图）画面上的字行。缩到 480 宽，找比左右都亮（或都暗）的细笔画；一行里笔画连着铺开一段、
   高度像一行字的，算一行。答每一行的位置 at（0 顶 1 底）和宽度 width（占画面的几成）。缩略图只有一百多像素宽，字已经糊成一片，要用大图量。 */
const SCAN=480,CELL=12,REACH=4;
export function textLines(data,w,h,dark=false){const cells=Math.floor(w/CELL),wide=new Uint16Array(h),P=new Float32Array(w),out=[];
 for(let y=0;y<h;y++){for(let x=0;x<w;x++){const v=luma(data,(y*w+x)*4);P[x]=dark?255-v:v;}
  let run=0,gap=0;
  for(let c=0;c<cells;c++){let stroke=false;
   for(let x=c*CELL;x<(c+1)*CELL&&!stroke;x++){if(P[x]<=150)continue;let left=255,right=255;
    for(let k=1;k<=REACH;k++){left=Math.min(left,P[Math.max(0,x-k)]);right=Math.min(right,P[Math.min(w-1,x+k)]);}
    stroke=P[x]-Math.max(left,right)>60;}
   if(stroke){run++;gap=0;if(run>wide[y])wide[y]=run;}else if(++gap>1)run=0;}}
 const on=y=>y<h&&wide[y]>=7;
 for(let y=0;y<h;y++){if(!on(y))continue;const top=y;let most=0;while(on(y)||on(y+1)){most=Math.max(most,wide[y]);y++;}
  if(y-top>=5&&y-top<=20)out.push({at:top/h,width:most/cells});}
 return out;}
/* 当大图合不合适：0 没看到字；1 说不准（上半截有一长行，也可能是人群、招牌）；2 下面有对话框或台词；3 满屏文字（上半截有两长行以上） */
export function textLevel(data,w,h){const both=[textLines(data,w,h),textLines(data,w,h,true)],upper=Math.max(...both.map(list=>list.filter(l=>l.at<.6&&l.width>=.4).length));
 return upper>1?3:both.some(list=>list.some(l=>l.at>=.6&&l.width>=.32))?2:upper;}
export function imageTextLevel(img,{canvas=()=>document.createElement('canvas')}={}){try{const c=canvas();c.width=SCAN;c.height=Math.max(16,Math.round(SCAN*(img.naturalHeight||9)/(img.naturalWidth||16)));
 const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(img,0,0,c.width,c.height);const level=textLevel(x.getImageData(0,0,c.width,c.height).data,c.width,c.height);
 return level<2&&imageHasTextBox(img,{canvas})?2:level;}catch{return 1;}}
