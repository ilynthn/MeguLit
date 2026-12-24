// SPDX-License-Identifier: GPL-3.0-or-later
/* Every frame the reader page shows, while the script turns pages: a character that is on the screen stays there, at its size, until the line goes.
   No picture shows this, a frame or two is enough for a person to see it twitch. Off again with window.__cloudSteady.stop() */
(()=>{window.__cloudSteady?.stop();const out={frames:0,lines:0,retyped:[],sizes:[],across:[],moves:0,away:0};let run=true,peak=null,drop=null;const usual=new Map();
const px=v=>Math.round(v*10)/10,one=(a,b)=>a.length>1&&b.length>1&&(a.startsWith(b)||b.startsWith(a)),keep=(l,v)=>{if(l.length<40)l.push(v)};
/* where a line stands: how many rows and how far apart, which row or column of the page it begins in, and whether older lines are above it. Not for upright text: its box grows sideways, the same spot is now the first column, now the third */
const first=l=>l.now.get(Math.min(...l.now.keys()));
const place=l=>{const v=[...l.now.values()],a=first(l),f=a.f,up=v.some((q,i)=>i&&Math.abs(q.x-v[i-1].x)<f*.3&&q.y-v[i-1].y>f*.6&&q.y-v[i-1].y<f*2),rows=[];for(const q of v){const p=up?q.x:q.y;if(!rows.some(o=>Math.abs(o-p)<f*.6))rows.push(p)}rows.sort((p,q)=>p-q);return up?'':[Math.round(f),rows.length,rows.length>1?Math.round(rows[1]-rows[0]):0,Math.round(a.y/f),l.old].join()};
/* the readings of a whole line, against the lines before it that stand the same way: a long reading over one letter is squeezed, the largest of several is not */
const across=l=>{const v=[...l.now.values()].filter(q=>q.r);if(v.length<3)return;const r=Math.max(...v.map(q=>q.r)),k=place(l);if(!k)return;const was=usual.get(k);if(was===undefined)usual.set(k,r);else if(Math.abs(was-r)>.6){keep(out.across,{line:out.lines,text:l.text.slice(0,16),from:px(was),to:px(r)});usual.set(k,r)}};
/* the same words once more in the next row or column are another line */
const again=(l,now)=>{const a=first(l),b=now.get(0);return !!a&&!!b&&l.now.has(0)&&a.c===b.c&&(Math.abs(a.x-b.x)>a.f*.9||Math.abs(a.y-b.y)>a.f*.9)};
const look=()=>{if(!run)return;requestAnimationFrame(look);out.frames++;const at=performance.now(),toks=[...document.querySelectorAll('.sentence-window .sentence-text:not(.megulit-old-line) .char-token')].filter(e=>e.textContent.trim()),text=toks.map(e=>e.textContent).join(''),now=new Map();
 toks.forEach((e,i)=>{const r=e.getBoundingClientRect();if(!r.width||!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))return;const b=e.closest('.megulit-ruby-base[data-megulit-reading]'),s=b&&b.querySelector('.char-token')===e?getComputedStyle(b,'::before'):null;
  now.set(i,{c:e.textContent,f:parseFloat(getComputedStyle(e).fontSize),x:r.left,y:r.top,r:s&&s.visibility==='visible'&&s.content!=='none'?parseFloat(s.fontSize):0})});
 const n=now.size,old=!!document.querySelector('.sentence-window .megulit-old-line .char-token');
 if(peak&&(!n||one(text,peak.text)&&n<=peak.n/2&&peak.n-n>=3)){if(!drop&&peak.n>=3)drop={at,n};else if(drop&&n>drop.n&&!drop.back)drop.back=at;return}
 if(!n)return;
 if(!peak||!one(text,peak.text)||again(peak,now)){if(peak)across(peak);out.lines++;peak={text,n,now,old};drop=null;return}
 if(drop){const gap=Math.round((drop.back||at)-drop.at);if(gap<1000)keep(out.retyped,{line:out.lines,gap,from:peak.n,left:drop.n,text:text.slice(0,16)});else out.away++;drop=null}
 for(const [i,a] of peak.now){const b=now.get(i);if(!b||a.c!==b.c)continue;if(Math.abs(a.f-b.f)>.3)keep(out.sizes,{line:out.lines,c:a.c,from:px(a.f),to:px(b.f)});if(a.r&&b.r&&Math.abs(a.r-b.r)>.3)keep(out.sizes,{line:out.lines,c:a.c,reading:true,from:px(a.r),to:px(b.r)});if(Math.abs(a.x-b.x)>1.5||Math.abs(a.y-b.y)>1.5)out.moves++}
 for(const [i,b] of now)peak.now.set(i,b);peak.text=text.length>=peak.text.length?text:peak.text;peak.n=Math.max(peak.n,n)};
window.__cloudSteady={stop(){run=false;if(peak)across(peak);return JSON.stringify(out)}};requestAnimationFrame(look);return 1})()
