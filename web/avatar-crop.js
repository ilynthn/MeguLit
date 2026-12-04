// SPDX-License-Identifier: GPL-3.0-or-later
/* E388 leaderboard avatar: pick a picture, choose the square to keep in a crop window that works like the background
   crop (drag the frame, wheel or slider to zoom, click to centre, drag the title bar), see it as a circle, then encode
   a still WebP of at most 256 px / 64 KB and upload it. Used from Settings › 联网服务 and from the 排行榜 page. */
import {zoomProgress,zoomFromProgress} from './background-crop.js';
export const AVATAR_LIMIT=64*1024;
/* 1.4.32 profile banners: 3:1, sent as a 960×320 WebP of at most 160 KB (relay/src/validate.js validateBanner) */
export const BANNER={aspect:3,width:960,height:320,limit:160*1024};
const T={
 zh:{title:'调整头像范围',hint:'拖动选框选择区域，滚轮或滑条缩放；右边是排行榜上显示的样子',zoom:'放大程度',preview:'预览',cancel:'取消',ok:'确认上传',
  unreadable:'读不出这张图片',tooSmall:'图片太小了，至少要 32×32',tooBig:'图片压缩后仍然太大，换一张试试',offline:'暂时连不上联网服务',
  approved:'头像已通过审核',rejected:'头像没有通过审核',appealWhere:'觉得判断错了，可以在 设置 › 个人主页 里申诉',pending:'头像审核中',
  bannerTitle:'调整背景图范围',bannerHint:'拖动选框选择区域，滚轮或滑条缩放；右边是资料卡顶部的样子',bannerOk:'确认上传',bannerTooSmall:'图片太小了，至少要 480×160'},
 ja:{title:'アイコンの範囲を調整',hint:'枠をドラッグして範囲を選び、ホイールかスライダーで拡大。右側がランキングでの見え方です',zoom:'拡大度',preview:'プレビュー',cancel:'キャンセル',ok:'アップロード',
  unreadable:'この画像を読み込めません',tooSmall:'画像が小さすぎます（32×32 以上）',tooBig:'圧縮しても大きすぎます。別の画像をお試しください',offline:'オンラインサービスに接続できません',
  approved:'アイコンが審査を通過しました',rejected:'アイコンは審査を通過しませんでした',appealWhere:'判定が間違いだと思ったら、設定 › プロフィール から確認を依頼できます',pending:'アイコンを審査中',
  bannerTitle:'背景画像の範囲を調整',bannerHint:'枠をドラッグして範囲を選び、ホイールかスライダーで拡大。右側がプロフィールカード上部での見え方です',bannerOk:'アップロード',bannerTooSmall:'画像が小さすぎます（480×160 以上）'},
 en:{title:'Adjust your picture',hint:'Drag the frame to choose the area; zoom with the wheel or slider. On the right is how it looks on the leaderboard',zoom:'Enlargement',preview:'Preview',cancel:'Cancel',ok:'Upload',
  unreadable:'Could not read this picture',tooSmall:'The picture is too small (at least 32×32)',tooBig:'Still too large after compression; try another picture',offline:'Cannot reach the online service right now',
  approved:'Picture approved',rejected:'Picture not approved',appealWhere:'If the check got it wrong, ask for a review in Settings › Profile',pending:'Picture being checked',
  bannerTitle:'Adjust your banner',bannerHint:'Drag the frame to choose the area; zoom with the wheel or slider. On the right is how the top of your profile card looks',bannerOk:'Upload',bannerTooSmall:'The picture is too small (at least 480×160)'}
};
export const avatarCropWords=locale=>T[locale]||T.zh;
/* Largest zoom: the kept square never gets smaller than 64 px of the source (or 5×). */
export const maxAvatarZoom=(width,height)=>Math.max(1,Math.min(5,Math.min(width,height)/64));
/* the largest aspect-shaped box that fits the picture (aspect = width / height; 1 for avatars, 3 for banners) */
const fitBox=(width,height,aspect)=>{const w=Math.min(width,height*aspect);return {w,h:w/aspect};};
/* Largest zoom for a banner: the kept box never gets narrower than 320 px of the source (or 4×). */
export const maxBannerZoom=(width,height)=>Math.max(1,Math.min(4,fitBox(width,height,BANNER.aspect).w/320));
/* Crop {x,y,zoom} (x/y 0–100 = where the box sits in the free space) to a source rectangle {sx,sy,sw,sh}. */
export function cropBox(width,height,crop={},aspect=1){
 const top=aspect===1?maxAvatarZoom(width,height):maxBannerZoom(width,height),zoom=Math.max(1,Math.min(top,Number(crop.zoom)||1)),box=fitBox(width,height,aspect),sw=box.w/zoom,sh=box.h/zoom;
 const clamp=v=>Math.max(0,Math.min(100,Number.isFinite(Number(v))?Number(v):50));
 return {sx:(width-sw)*clamp(crop.x)/100,sy:(height-sh)*clamp(crop.y)/100,sw,sh};
}
/* the square form the avatar code and its tests use: {sx,sy,side} */
export function cropRect(width,height,crop={}){const r=cropBox(width,height,crop,1);return {sx:r.sx,sy:r.sy,side:r.sw};}
/* Inverse of cropBox for the frame's left/top (fractions of the picture): the x/y that put the box there. */
export function cropFromFrame(width,height,zoom,left,top,aspect=1){
 const box=fitBox(width,height,aspect),fx=width-box.w/zoom,fy=height-box.h/zoom,clamp=v=>Math.max(0,Math.min(100,v));
 return {x:fx>0.5?clamp(left*width/fx*100):50,y:fy>0.5?clamp(top*height/fy*100):50,zoom};
}
let active=null;
/* Opens the crop window; resolves to {sx,sy,side} (square) or {sx,sy,sw,sh} (banner: aspect 3) or null when cancelled. */
export function openAvatarCrop({src,width,height,locale='zh',confirmLabel,aspect=1}){
 active?.();
 const w=avatarCropWords(locale),banner=aspect!==1,title=banner?w.bannerTitle:w.title;
 return new Promise(resolve=>{
  const box=document.createElement('dialog');box.style.margin='0';box.className='megulit-crop avatar-crop'+(banner?' is-banner':'');box.dataset.noI18n='';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',title);
  box.innerHTML='<header><span></span><button type="button" data-x>×</button></header><div class="avatar-crop-body"><div class="megulit-crop-stage"><img alt=""><i></i></div><figure class="avatar-crop-preview"><span><img alt=""></span><figcaption></figcaption></figure></div><label class="megulit-crop-zoom"><span></span><input type="range" min="0" max="100" step="any"><output></output></label><small></small><footer><button type="button" data-cancel></button><button type="button" data-ok></button></footer>';
  const $=q=>box.querySelector(q),stage=$('.megulit-crop-stage'),img=$('.megulit-crop-stage img'),frame=$('.megulit-crop-stage i'),zoom=$('input'),out=$('output'),ring=$('.avatar-crop-preview span'),thumb=$('.avatar-crop-preview img');
  $('header span').textContent=title;$('.megulit-crop-zoom span').textContent=w.zoom;$('small').textContent=banner?w.bannerHint:w.hint;$('figcaption').textContent=w.preview;$('[data-cancel]').textContent=w.cancel;$('[data-ok]').textContent=confirmLabel||w.ok;$('[data-x]').setAttribute('aria-label',w.cancel);
  const top=banner?maxBannerZoom(width,height):maxAvatarZoom(width,height),toProgress=z=>zoomProgress(1+(z-1)*4/Math.max(1e-9,top-1||1)),fromProgress=p=>top<=1?1:1+(zoomFromProgress(p)-1)*(top-1)/4;
  let c={x:50,y:50,zoom:1};
  const draw=()=>{const r=cropBox(width,height,c,aspect),p=toProgress(c.zoom);
   frame.style.left=r.sx/width*100+'%';frame.style.top=r.sy/height*100+'%';frame.style.width=r.sw/width*100+'%';frame.style.height=r.sh/height*100+'%';
   zoom.value=String(p);zoom.style.setProperty('--range-fill',p+'%');out.textContent=Math.round(p)+'%';zoom.disabled=top<=1;
   const k=ring.clientWidth/r.sw||0;thumb.style.width=width*k+'px';thumb.style.height=height*k+'px';thumb.style.left=-r.sx*k+'px';thumb.style.top=-r.sy*k+'px';};
  const frameNow=()=>{const r=cropBox(width,height,c,aspect);return {left:r.sx/width,top:r.sy/height,width:r.sw/width,height:r.sh/height};};
  const moveTo=(left,topFrac)=>{c=cropFromFrame(width,height,c.zoom,left,topFrac,aspect);draw();};
  const setZoom=z=>{const g=frameNow();c.zoom=Math.max(1,Math.min(top,z));const n=frameNow();moveTo(g.left+(g.width-n.width)/2,g.top+(g.height-n.height)/2);};
  const finish=ok=>{if(active!==cancel)return;active=null;box.close();box.remove();resolve(ok?(banner?cropBox(width,height,c,aspect):cropRect(width,height,c)):null);};
  const cancel=()=>finish(false);
  active=cancel;
  box.addEventListener('cancel',e=>{e.preventDefault();cancel();});
  box.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.target.closest?.('button')){e.preventDefault();finish(true);}});
  $('[data-x]').onclick=$('[data-cancel]').onclick=cancel;$('[data-ok]').onclick=()=>finish(true);
  zoom.oninput=()=>setZoom(fromProgress(zoom.value));
  stage.addEventListener('wheel',e=>{e.preventDefault();setZoom(c.zoom*(e.deltaY<0?1.08:1/1.08));},{passive:false});
  /* Clicking the picture centres the frame there and keeps dragging from that point. */
  stage.addEventListener('pointerdown',e=>{if(e.target===frame)return;const r=stage.getBoundingClientRect(),g=frameNow();moveTo((e.clientX-r.left)/r.width-g.width/2,(e.clientY-r.top)/r.height-g.height/2);frame.dispatchEvent(new PointerEvent('pointerdown',{clientX:e.clientX,clientY:e.clientY,pointerId:e.pointerId,bubbles:true}));});
  frame.addEventListener('pointerdown',e=>{e.preventDefault();try{frame.setPointerCapture(e.pointerId);}catch{}const r=stage.getBoundingClientRect(),g=frameNow(),sx=e.clientX,sy=e.clientY;frame.classList.add('megulit-dragging');
   const move=ev=>moveTo(g.left+(ev.clientX-sx)/r.width,g.top+(ev.clientY-sy)/r.height),up=()=>{frame.classList.remove('megulit-dragging');frame.removeEventListener('pointermove',move);frame.removeEventListener('pointerup',up);};frame.addEventListener('pointermove',move);frame.addEventListener('pointerup',up);});
  const head=$('header');head.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;e.preventDefault();try{head.setPointerCapture(e.pointerId);}catch{}const r=box.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;
   const move=ev=>{box.style.left=Math.max(8,Math.min(ev.clientX-dx,innerWidth-r.width-8))+'px';box.style.top=Math.max(8,Math.min(ev.clientY-dy,innerHeight-r.height-8))+'px';},up=()=>{head.removeEventListener('pointermove',move);head.removeEventListener('pointerup',up);};head.addEventListener('pointermove',move);head.addEventListener('pointerup',up);});
  const maxW=Math.min(420,innerWidth-200),maxH=Math.min(340,innerHeight-260),k=Math.min(maxW/width,maxH/height);
  stage.style.width=Math.max(120,Math.round(width*k))+'px';stage.style.height=Math.max(120,Math.round(height*k))+'px';
  img.src=thumb.src=src;document.body.append(box);box.showModal();
  box.style.left=Math.max(8,(innerWidth-box.offsetWidth)/2)+'px';box.style.top=Math.max(8,(innerHeight-box.offsetHeight)/2)+'px';draw();$('[data-ok]').focus();
 });
}
/* Encodes the chosen square as a still WebP: always 256 px (a small crop is scaled up so every avatar looks the same),
   then 192 / 128 px and lower quality only if it does not fit 64 KB. */
export function encodeAvatar(image,{sx,sy,side}){
 for(const size of [256,192,128])for(const quality of [.86,.76,.64,.5]){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(image,sx,sy,side,side,0,0,canvas.width,canvas.height);
  const data=canvas.toDataURL('image/webp',quality);if(!data.startsWith('data:image/webp;base64,'))return '';
  if(Math.floor((data.length-23)*3/4)<=AVATAR_LIMIT)return data;
 }
 return 'TOO_BIG';
}
/* File → crop window → encode. Resolves to a data URL, '' (cancelled) or throws Error(unreadable|tooSmall|tooBig). */
export async function cropAvatarFile(file,locale,confirmLabel){
 const url=URL.createObjectURL(file);
 try{
  let image;try{image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url;});}catch{throw new Error('unreadable');}
  if(Math.min(image.naturalWidth,image.naturalHeight)<32)throw new Error('tooSmall');
  const rect=await openAvatarCrop({src:url,width:image.naturalWidth,height:image.naturalHeight,locale,confirmLabel});if(!rect)return '';
  const data=encodeAvatar(image,rect);if(!data)throw new Error('unreadable');if(data==='TOO_BIG')throw new Error('tooBig');return data;
 }finally{URL.revokeObjectURL(url);}
}
/* 1.4.32 the chosen 3:1 box as a still 960×320 WebP within 160 KB, lowering quality (then size) until it fits */
export function encodeBanner(image,{sx,sy,sw,sh}){
 for(const scale of [1,.75])for(const quality of [.86,.78,.68,.56,.45]){
  const canvas=document.createElement('canvas');canvas.width=Math.round(BANNER.width*scale);canvas.height=Math.round(BANNER.height*scale);const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(image,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
  const data=canvas.toDataURL('image/webp',quality);if(!data.startsWith('data:image/webp;base64,'))return '';
  if(Math.floor((data.length-23)*3/4)<=BANNER.limit)return data;
 }
 return 'TOO_BIG';
}
/* File → 3:1 crop window → encode. Resolves to a data URL, '' (cancelled) or throws Error(unreadable|bannerTooSmall|tooBig). */
export async function cropBannerFile(file,locale){
 const url=URL.createObjectURL(file);
 try{
  let image;try{image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url;});}catch{throw new Error('unreadable');}
  if(image.naturalWidth<480||image.naturalHeight<160)throw new Error('bannerTooSmall');
  const w=avatarCropWords(locale),rect=await openAvatarCrop({src:url,width:image.naturalWidth,height:image.naturalHeight,locale,confirmLabel:w.bannerOk,aspect:BANNER.aspect});if(!rect)return '';
  const data=encodeBanner(image,rect);if(!data)throw new Error('unreadable');if(data==='TOO_BIG')throw new Error('tooBig');return data;
 }finally{URL.revokeObjectURL(url);}
}
/* Opens the system file picker; resolves to the chosen File or null. */
export function pickImageFile(){
 return new Promise(resolve=>{const input=document.createElement('input');input.type='file';input.accept='image/png,image/jpeg,image/webp,image/gif';input.hidden=true;
  let done=false;const end=file=>{if(done)return;done=true;input.remove();resolve(file||null);};
  input.onchange=()=>end(input.files?.[0]);input.addEventListener('cancel',()=>end(null));document.body.append(input);input.click();});
}
/* The whole flow for the 排行榜 page: pick, crop, upload, tell the result. Resolves to the bridge reply or null. */
export async function changeAvatar({api,locale,toast,onBusy=()=>{}}){
 const w=avatarCropWords(locale),file=await pickImageFile();if(!file)return null;
 let data;try{data=await cropAvatarFile(file,locale);}catch(error){toast(w[error.message]||w.unreadable);return null;}if(!data)return null;
 onBusy(true);
 try{const r=await api('leaderboard_avatar_set',{data});if(r?.state&&r.state!=='ok'){toast(w.offline);return r;}
  toast(r.status==='approved'?w.approved:r.status==='rejected'?w.rejected+' · '+w.appealWhere:w.pending);return r;}
 catch{toast(w.offline);return null;}finally{onBusy(false);}
}
