'use strict';
/* Owner 2026-11-21: Alt+T sliders hard to grab / did not move. The press area is 20 px tall (the drawn rail stays thin), and a
   value code writes back right after the user's input is logged (kind=sliderOverwrite) */
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const W=f=>fs.readFileSync(path.join(__dirname,'..','web','reader',f),'utf8');
test('slider press area and overwrite diagnostic',()=>{
 assert.match(W('host-surface.css'),/\.megulit-cn-dialog input\[type=range\]\{height:20px!important;background-size:100% 4px!important;background-position:0 50%!important/);
 const a=W('modules/altt-compact.js');
 assert.match(a,/kind:'sliderOverwrite'/);assert.match(a,/performance\.now\(\)-r\.at<300&&String\(v\)!==String\(r\.v\)/);assert.match(a,/desc\.set\.call\(this,v\);/,'the write still happens');
});

test('Alt+T paints a 9px diamond inside a 15px grab box in every slider state',()=>{
 const rules=[...W('modules/controls-b.js').matchAll(/\.megulit-cn-dialog input\[type=range\]([^{]*)::-webkit-slider-thumb\{([^}]*)\}/g)];
 const base=rules.find(([,state])=>!state)?.[2]||'';
 const width=Number(/width:(\d+)px/.exec(base)?.[1]),height=Number(/height:(\d+)px/.exec(base)?.[1]);
 const edge=Number(/border:(\d+)px solid transparent/.exec(base)?.[1]);
 assert.equal(width-2*edge,9,'the transparent border belongs to the grab box only');
 assert.deepEqual([width,height,edge],[15,15,3]);
 assert.match(base,/rotate\(45deg\)/);
 assert.match(base,/background:[^;]*padding-box/);
 assert.match(base,/box-shadow:inset 0 0 0 1px var\(--mgc-gold\)/);
 for(const name of ['hover','active','disabled']){
  const style=rules.find(([,state])=>state.startsWith(':'+name))?.[2]||'';
  assert.match(style,/background:(?:transparent|[^;]*padding-box)!important/);
  assert.match(style,/box-shadow:inset 0 0 0 1px [^;,]+!important/);
  assert.doesNotMatch(style,/(?:border(?:-[\w-]+)?|width|height|transform):/);
 }
 assert.ok(!rules.some(([,state])=>state.includes('focus-visible')),'keyboard focus belongs to the input');
});
