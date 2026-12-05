// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-06 (#1843, the dialogue replay on CI) The reader page shows no text until a game binds, and its renderer loads a
   system font family the first time a line is laid out in it. So the capsule, the menu chrome and the game's line loaded
   theirs (Microsoft YaHei UI, Yu Gothic UI, Cascadia Mono, the configured Japanese / translation / reading faces) inside the
   first bound frame: a synchronous layout of about 105 ms on a fast PC (60 ms of it loading families), while the first line
   waited for it; 32 ms once the families were loaded.
   warmFonts lays out a hidden sample of every face the page already names, before the reader reports ready: the elements
   that carry text (with that text, so the faces a character falls back to are loaded too) and the game-text faces of the
   saved preferences. A loaded family stays loaded for the life of the renderer; nothing is drawn. -> the number of faces */
const GAME_FACES=['--megulit-gal-jp-font','--megulit-gal-cn-font','--megulit-ruby-font','--megulit-en-font'];
const GAME_SAMPLE='あア亜漢中文Aa0「」、。';
export function warmFonts(doc=document){
 const view=doc.defaultView,faces=new Map();
 const add=(style,weight,family,text)=>{if(!family)return;const key=style+'\n'+weight+'\n'+family;faces.set(key,(faces.get(key)||'')+text);};
 for(const el of doc.body.querySelectorAll('*')){
  let text='';for(const node of el.childNodes)if(node.nodeType===3)text+=node.textContent;text=text.trim();
  if(!text)continue;const cs=view.getComputedStyle(el);add(cs.fontStyle,cs.fontWeight,cs.fontFamily,text.slice(0,80));
 }
 const root=view.getComputedStyle(doc.documentElement);
 for(const name of GAME_FACES)for(const weight of ['400','700'])add('normal',weight,root.getPropertyValue(name).trim(),GAME_SAMPLE);
 if(!faces.size)return 0;
 const box=doc.createElement('div');box.setAttribute('aria-hidden','true');
 box.style.cssText='position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;white-space:nowrap;contain:strict';
 for(const [key,text] of faces){const [style,weight,family]=key.split('\n'),span=doc.createElement('span');
  span.style.fontStyle=style;span.style.fontWeight=weight;span.style.fontFamily=family;span.style.fontSize='16px';span.textContent=[...new Set(text)].join('');box.append(span);}
 doc.body.append(box);box.getBoundingClientRect();box.remove();
 return faces.size;
}
