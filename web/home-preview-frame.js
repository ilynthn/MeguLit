// SPDX-License-Identifier: GPL-3.0-or-later
/* Runs inside home-preview.html, the iframe of 设置 → 主页背景's preview (web/home-preview.js).
   The frame is its own document, so its own copies of home-discover.js and grimoire.js draw the home page and the home glow with
   the same code and stylesheets as the home page, while the main window's single live home and glow stay untouched. */
const host=window.parent;

/* the decorative-motion gate (idle-gate.js) asks document.hasFocus(); this frame never holds the focus, the main window does */
document.hasFocus=()=>host.document.hasFocus();
{const relay=event=>dispatchEvent(new Event(event.type));for(const type of ['focus','blur'])host.addEventListener(type,relay);
 addEventListener('pagehide',()=>{for(const type of ['focus','blur'])host.removeEventListener(type,relay);});}

/* asleep (web/home-preview.js decides: the preview is off screen, the window is hidden, or nobody has touched the page for a
   while) the frame reads as a hidden document, so the home sleeps the way it does in a minimised window: the glow
   (grimoire.js), the depth and card motion (home-depth.js, holo-card.js) and, through idle-gate.js's data-ui="hidden", every
   CSS animation and backdrop blur (app.css) */
{let awake=true;const hidden=()=>host.document.hidden||!awake,announce=()=>document.dispatchEvent(new Event('visibilitychange'));
 Object.defineProperty(document,'hidden',{configurable:true,get:hidden});
 Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>hidden()?'hidden':'visible'});
 host.document.addEventListener('visibilitychange',announce);addEventListener('pagehide',()=>host.document.removeEventListener('visibilitychange',announce));
 window.megulitHomeFrameAwake=value=>{if(!!value===awake)return;awake=!!value;announce();};}

/* the stylesheets are index.html's own list, as the main window has loaded them */
const sheets=[...host.document.querySelectorAll('head link[rel=stylesheet],head style')].map(node=>document.importNode(node,true));
document.head.append(...sheets);
const loaded=Promise.all(sheets.filter(node=>node.localName==='link').map(link=>new Promise(done=>{if(link.sheet)return done();link.onload=link.onerror=done;})));

window.megulitHomeFrame=Promise.all([import('./home-discover.js'),import('./grimoire.js'),loaded]).then(([{renderHomeDiscover},{paintGlow,stopGlow}])=>({renderHome:renderHomeDiscover,paintGlow,stopGlow}));
