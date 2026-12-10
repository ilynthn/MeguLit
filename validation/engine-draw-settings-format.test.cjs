// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* core/engine-draw.cjs settings(), the #cfg line of krkrControlText and EngineDraw.active went from one long line each to one key
   per line (2026-12-08: every engine PR touching a draw key conflicted on the whole line). Pure formatting: for every on/off
   combination of the draw keys the engines know (13 switches, 8192 profiles), each with and without roles / frames / a table,
   the settings object (its JSON, key order included: setProfile compares JSON), the control file and active are byte for byte
   what they were. DIGEST was recorded from the file before the change (main a560945f0) with MEGULIT_GOLDEN_WRITE=1.
   Re-recorded when '#hidename' moved after the #role lines (#2113, validation/engine-draw-control-order.test.cjs): only the control
   files with draw.hideNames on and #choiceframe / #role lines changed; every settings() object stayed the same.
   Before the move: b3758062e7c0379055efc03c27a68562f1d49582bc0bc4b41e184a248646a5da
   Re-recorded 2026-12-10 when draw.embedAll alone made the process active (Ren'Py hides names, captions and history without
   draw.embed: validation/renpy-embed-all.test.cjs): only `active` changed, for the profiles with embedAll and nothing else on.
   Before: 7526229507741ec3e40c5c87903c770d608f0046dd754ebe8f8c61aab6bc733f
   Re-recorded 2026-12-10 when draw.embed / draw.embedTranslation were retired (the game never draws MeguLit's text): settings()
   has no embed / zh, the #cfg line always says embed=0 zh=1 and has no table, so those two switches no longer change anything
   (validation/engine-draw.test.cjs checks the bytes). Before: dd29b6d55049baee0b71820236d437218abd4598973ce689ee9f5a8d99032306 */
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const ED=require('../core/engine-draw.cjs');
const DIGEST='f4044cd1266b9ece8c0037df5fde12e89517f53b7c2426ee376a17d96694d154';
const SWITCHES=[['draw','roles'],['draw','embed'],['draw','embedTranslation'],['page','reportClear'],['draw','advhdInput'],['draw','cmvsInput'],['draw','fvpInput'],
 ['draw','minoriInput'],['draw','spikechunsoftInput'],['draw','unityUiHide'],['draw','hideNames'],['draw','namePlates'],['draw','embedAll']];
const EXTRAS=[{},{draw:{viaRoles:['3d412,31e49=name','40000=choice','bad']},choice:{pageFrames:['^sel','x\ny',3]}},{draw:{engineTable:{engine:'mages',a:'1',b:[2,3],'bad key':1}}}];
function profile(bits,extra){
 const p={draw:{...(extra.draw||{})},page:{},choice:{...(extra.choice||{})}};
 SWITCHES.forEach(([d,k],i)=>{if(bits&(1<<i))p[d][k]=k==='embedTranslation'?false:true;});
 return p;
}
test('settings(), the control file and active are what they were for every draw-key combination',()=>{
 const h=crypto.createHash('sha256');let n=0;
 const entries=new Map([['今日は',{ruby:[[0,2,'きょう']],zh:'今天'}]]);
 for(let bits=0;bits<1<<SWITCHES.length;bits++)for(const extra of EXTRAS){
  const p=profile(bits,extra),cfg=ED.settings(p);
  const draw=new ED.EngineDraw({profile:p,transport:{write(){},stop(){}}});
  h.update(JSON.stringify(cfg)+'\n'+ED.krkrControlText(cfg,entries)+'\n'+draw.active+'\n');n++;
 }
 const got=h.digest('hex');
 if(process.env.MEGULIT_GOLDEN_WRITE==='1'){console.log('DIGEST',got,n);return;}
 assert.equal(n,8192*3);assert.equal(got,DIGEST);
});
