// SPDX-License-Identifier: GPL-3.0-or-later
(()=>{const r=e=>{const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)]};
const toks=[...document.querySelectorAll('.sentence-window .char-token')].filter(e=>e.textContent.trim());
const ex=[...document.querySelectorAll('.megulit-place-extra')].map(g=>({c:g.className.replace('megulit-place-extra','').trim(),t:g.textContent,r:[...g.children].map(r)}));
const shown=[...document.querySelectorAll('.megulit-cn-output')].filter(e=>e.getBoundingClientRect().width>0);
return JSON.stringify({cnRects:shown.map(r),text:toks.map(e=>e.textContent).join(''),rects:toks.map(r),extras:ex,cls:document.body.className,popup:!![...document.querySelectorAll('button')].find(b=>/Anki/.test(b.textContent)&&b.getBoundingClientRect().width>0),cn:shown.map(e=>e.textContent).join('|').slice(0,200)})})()
