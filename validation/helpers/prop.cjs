// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Property tests without a dependency (docs/bug-ledger.md, docs/assumptions-audit.md): a seeded generator, a few value
   generators that know how to shrink, and check(), which runs a property a fixed number of times from a fixed seed and, on a
   failure, shrinks the input to a small counterexample and throws it in the assertion message.
   Every run is reproducible: the seed and the count are in the test, MEGULIT_PROP_SEED / MEGULIT_PROP_RUNS override them
   locally (a longer hunt), CI uses the test's own numbers so its time stays bounded.
     const {check,gen}=require('./helpers/prop.cjs');
     check('name',gen.array(gen.int(0,9)),xs=>{assert.ok(...)},{seed:1,runs:200});
   A generator is {draw(rng), shrink(value)}: draw makes a value, shrink lists smaller candidates (simplest first). */

/* sfc32-like 32-bit generator (mulberry32): small, fast, the same numbers on every machine */
function rng(seed){let s=seed>>>0;const next=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
 next.int=(lo,hi)=>lo+Math.floor(next()*(hi-lo+1));next.pick=list=>list[Math.floor(next()*list.length)];return next;}

const gen={};
gen.const=v=>({draw:()=>v,shrink:()=>[]});
gen.int=(lo,hi)=>({draw:r=>r.int(lo,hi),
 shrink:v=>{const target=lo<=0&&hi>=0?0:lo;const out=[];if(v!==target)out.push(target);let d=Math.trunc((v-target)/2);while(d!==0){out.push(v-d);d=Math.trunc(d/2);}return [...new Set(out)].filter(x=>x>=lo&&x<=hi&&x!==v);}});
gen.bool=()=>({draw:r=>r()<.5,shrink:v=>v?[false]:[]});
gen.oneOf=list=>({draw:r=>r.pick(list),shrink:v=>{const i=list.indexOf(v);return i>0?list.slice(0,i):[];}});
/* one of several generators; shrinks within the generator that made the value is not tracked, so values shrink only to the first choices */
gen.frequency=pairs=>{const total=pairs.reduce((n,[w])=>n+w,0);return {draw:r=>{let x=r()*total;for(const [w,g] of pairs){if((x-=w)<0)return g.draw(r);}return pairs.at(-1)[1].draw(r);},
 shrink:v=>{for(const [,g] of pairs){const s=g.shrink(v);if(s.length)return s;}return [];}};};
gen.array=(item,{min=0,max=12}={})=>({draw:r=>{const n=r.int(min,max);const out=[];for(let i=0;i<n;i++)out.push(item.draw(r));return out;},
 shrink:xs=>{const out=[];if(xs.length>min){if(min===0&&xs.length>1)out.push([]);
  const half=Math.ceil(xs.length/2);if(xs.length-half>=min&&half<xs.length){out.push(xs.slice(half));out.push(xs.slice(0,xs.length-half));}
  for(let i=0;i<xs.length;i++)out.push([...xs.slice(0,i),...xs.slice(i+1)]);}
  for(let i=0;i<xs.length;i++)for(const s of item.shrink(xs[i]))out.push([...xs.slice(0,i),s,...xs.slice(i+1)]);
  return out;}});
gen.tuple=(...items)=>({draw:r=>items.map(g=>g.draw(r)),
 shrink:v=>{const out=[];items.forEach((g,i)=>{for(const s of g.shrink(v[i]))out.push(v.map((x,k)=>k===i?s:x));});return out;}});
gen.record=shape=>{const keys=Object.keys(shape);const t=gen.tuple(...keys.map(k=>shape[k]));const of=a=>Object.fromEntries(keys.map((k,i)=>[k,a[i]]));const to=o=>keys.map(k=>o[k]);
 return {draw:r=>of(t.draw(r)),shrink:v=>t.shrink(to(v)).map(of)};};
gen.map=(g,f)=>({draw:r=>f(g.draw(r)),shrink:()=>[]});
/* a string made of pieces of the alphabets given ('a' => ASCII letters, 'kana', 'kanji', ...), or of an explicit character list */
const ALPHABETS={
 ascii:[...'abcxyzABC019 .,!?-_/'],
 kana:[...'あいうかきくしたてなのはまやよらりるをんっゃゅょアイウカキクシタテナノハマヤラリルンッャーゝゞ'],
 kanji:[...'日本語漢字学生先時間人今何明後殺志那都荘行欲車内走道靴男遅々〆'],
 punct:[...'「」『』（）。、！？…‥・～ー―　'],
 wide:[...'ＡＢＣ０１２ａｂ'],
 astral:['𠮷','😀','𩸽'],
 control:['\n','\r','\t','\u0000','​','﻿'],
};
gen.char=(kinds=['ascii','kana','kanji','punct'])=>{const chars=kinds.flatMap(k=>ALPHABETS[k]||[k]);return gen.oneOf(chars);};
gen.string=(kinds,{min=0,max=16}={})=>{const a=gen.array(gen.char(kinds),{min,max});return {draw:r=>a.draw(r).join(''),shrink:s=>a.shrink([...s]).map(x=>x.join(''))};};
gen.bytes=({min=0,max=64}={})=>{const a=gen.array(gen.int(0,255),{min,max});return {draw:r=>Buffer.from(a.draw(r)),shrink:b=>a.shrink([...b]).map(x=>Buffer.from(x))};};

const show=v=>{try{return Buffer.isBuffer(v)?'<Buffer '+v.toString('hex')+'>':JSON.stringify(v,(k,x)=>Buffer.isBuffer(x)?'<'+x.toString('hex')+'>':typeof x==='bigint'?String(x):x);}catch{return String(v);}};
/* Runs prop(value) `runs` times; prop throws (assert) or returns false on a counterexample. Shrinks it (at most `budget` tries)
   and throws an AssertionError naming the seed, the run and the smallest failing input with the original message. */
function check(name,g,prop,{seed=1,runs=100,budget=2000}={}){
 seed=Number(process.env.MEGULIT_PROP_SEED||seed);runs=Number(process.env.MEGULIT_PROP_RUNS||runs);
 const r=rng(seed);
 const fails=v=>{try{return prop(v)===false?new Error('property returned false'):null;}catch(e){return e;}};
 for(let i=0;i<runs;i++){const value=g.draw(r);let err=fails(value);if(!err)continue;
  let best=value,tries=0,progress=true;
  while(progress&&tries<budget){progress=false;for(const c of g.shrink(best)){if(++tries>budget)break;const e=fails(c);if(e){best=c;err=e;progress=true;break;}}}
  const out=new Error(`${name}: counterexample after ${i+1} run(s) (seed ${seed}, ${tries} shrink tries)\n  input: ${show(best)}\n  ${String(err&&err.message||err).split('\n').join('\n  ')}`);
  out.counterexample=best;out.cause=err;throw out;}
 return runs;
}
/* check() for a property that awaits (a service with a fake network); the same seed, runs and shrinking */
async function checkAsync(name,g,prop,{seed=1,runs=50,budget=300}={}){
 seed=Number(process.env.MEGULIT_PROP_SEED||seed);runs=Number(process.env.MEGULIT_PROP_RUNS||runs);
 const r=rng(seed);
 const fails=async v=>{try{return (await prop(v))===false?new Error('property returned false'):null;}catch(e){return e;}};
 for(let i=0;i<runs;i++){const value=g.draw(r);let err=await fails(value);if(!err)continue;
  let best=value,tries=0,progress=true;
  while(progress&&tries<budget){progress=false;for(const c of g.shrink(best)){if(++tries>budget)break;const e=await fails(c);if(e){best=c;err=e;progress=true;break;}}}
  const out=new Error(`${name}: counterexample after ${i+1} run(s) (seed ${seed}, ${tries} shrink tries)\n  input: ${show(best)}\n  ${String(err&&err.message||err).split('\n').join('\n  ')}`);
  out.counterexample=best;out.cause=err;throw out;}
 return runs;
}
module.exports={rng,gen,check,checkAsync,show,ALPHABETS};
