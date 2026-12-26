// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* BGI / Ethornell: where the message window draws its dialogue (tools/engine-sigs/bgi-body.cjs, the reference of
   native/megulithook/BgiBodySig.h). The bytes are the message window's Draw, its typewriters and the place that empties the
   text layer of 素晴らしき日々 HD, each at its own address; native/megulithook/selftest/bgibody.cpp runs the C++ matcher on
   the same bytes. A build that does not match is left alone: no hook, the game draws its own text. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B=require('../tools/engine-sigs/bgi-body.cjs');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','engine-sigs','bgi-body.json'),'utf8'));
const SIZE=0x29000,baseOf=s=>Math.min(...s.pieces.map(p=>parseInt(p.va,16)))&~0xfff;
function image(s,edit=()=>{}){
 const b=Buffer.alloc(SIZE,0xcc),BASE=baseOf(s);
 for(const p of s.pieces)Buffer.from(p.hex,'hex').copy(b,parseInt(p.va,16)-BASE);
 edit(b,va=>parseInt(va,16)-BASE);return b;
}
test('the message window: one Draw for every typewriter, its text layer, the screen and the page clear',()=>{
 for(const [name,s] of Object.entries(fx.snippets)){
  const r=B.find(image(s),baseOf(s));
  assert.deepEqual({draw:'0x'+r.draw.toString(16),layer:r.layer,display:'0x'+r.display.toString(16),clears:r.clears.map(c=>'0x'+c.toString(16)),update:'0x'+r.update.toString(16),plane:r.plane,shown:'0x'+r.shown.toString(16),seen:r.seen},s.expect,name);
 }
});
test('near misses give nothing: no typewriter, another Draw, another argument layout',()=>{
 for(const [name,s] of Object.entries(fx.snippets)){
  assert.equal(B.find(image({pieces:s.pieces.slice(0,2)}),baseOf(s)),null,name+': nothing types into the window');
  assert.equal(B.find(image(s,(b,at)=>{b[at(s.expect.draw)]=0x90;}),baseOf(s)),null,name+': the call goes to no function');
  assert.equal(B.find(image(s,(b,at)=>{const o=at(s.expect.draw);for(let i=o;i<o+0x180;i++)if(b[i]===0xc2&&b[i+1]===0x1c)b[i+1]=0x18;}),baseOf(s)),null,name+': six arguments');
  assert.equal(B.find(image(s,(b,at)=>{b[at(s.expect.update)+17]=0xc3;}),baseOf(s)),null,name+': the changed rectangle is reported another way, so a hidden page could not come back at once');
 }
});
test('a build that asks in another way whether its window is on the screen keeps everything else, and says nothing about the window',()=>{
 for(const [name,s] of Object.entries(fx.snippets)){
  const odd=B.find(image(s,(b,at)=>{b[at(s.expect.shown)+24+1]=0x02;}),baseOf(s));
  assert.equal(odd.shown,null,name);assert.equal('0x'+odd.draw.toString(16),s.expect.draw,name);
  assert.equal(B.find(image(s,(b,at)=>{const o=at(s.expect.shown);b.copy(b,o+0x100,o,o+48);}),baseOf(s)).shown,null,name+': two places, neither is taken');
 }
});
test('the C++ selftest runs the same bytes',()=>{
 const header=fs.readFileSync(path.join(__dirname,'..','native','megulithook','selftest','bgibody-snippets.h'),'utf8');
 for(const s of Object.values(fx.snippets))for(const p of s.pieces)assert.ok(header.includes('{'+p.va+', "'+p.hex+'"}'),p.va);
});
