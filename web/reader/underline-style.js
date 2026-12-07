// SPDX-License-Identifier: GPL-3.0-or-later
/* The one place that turns 标记下划线宽度 (lookup.status_underline_width, 0–5 px) into a word's underline style; the reader
   (word-status.js) and the settings preview (settings-previews.js) both draw with it. Chromium rounds text-decoration-thickness
   up to one device pixel, so 0.3 px and 1 px looked the same: below one device pixel the line stays one device pixel thick and
   its colour fades to the width's share of that pixel instead. 0 draws nothing. */
export function underlineStyle(width,color='',dpr=1){
 const w=Math.max(0,Math.min(5,Number(width)||0)),ratio=Number(dpr)>0?Number(dpr):1,device=w*ratio;
 if(!w)return {textDecoration:'none',textDecorationColor:color,textDecorationThickness:'0px'};
 if(device>=1)return {textDecoration:'underline',textDecorationColor:color,textDecorationThickness:w+'px'};
 return {textDecoration:'underline',textDecorationColor:`color-mix(in srgb, ${color||'currentColor'} ${Math.round(device*100)}%, transparent)`,textDecorationThickness:1/ratio+'px'};
}
