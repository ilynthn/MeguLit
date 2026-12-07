// SPDX-License-Identifier: GPL-3.0-or-later
// E219: keep --v on every range input so the track shows the crimson filled part
/* 2026-12-08 (owner: 光效速度 thumb at 3, red fill stuck near the left): settings code writes range.value / min / max from
   script after the slider is in the page, which fires no input event, so --v kept the value the slider was created with.
   Any write of value, min or max (property or attribute) now repaints the fill. */
const fill=el=>{const min=+el.min||0,max=+el.max||100;el.style.setProperty('--v',((+el.value-min)/(max-min||1)*100)+'%');};
const sweep=root=>root.querySelectorAll?.('input[type=range]').forEach(fill);
const proto=HTMLInputElement.prototype;
for(const key of ['value','valueAsNumber','min','max']){const d=Object.getOwnPropertyDescriptor(proto,key);if(!d?.set)continue;
 Object.defineProperty(proto,key,{...d,set(v){d.set.call(this,v);if(this.type==='range')fill(this);}});}
document.addEventListener('input',e=>{if(e.target.matches?.('input[type=range]'))fill(e.target);},true);
new MutationObserver(list=>{for(const m of list){if(m.type==='attributes'){if(m.target.matches?.('input[type=range]'))fill(m.target);continue;}
 for(const n of m.addedNodes)if(n.nodeType===1){if(n.matches('input[type=range]'))fill(n);else sweep(n);}}})
 .observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['value','min','max']});
sweep(document);
