// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Every profile the repository can resolve without a running game: the bare kernel, each engine file with no game, each game file and
   seed (skeletons included) by its own exe hashes or name, and each seed version file by its hash. One flat key -> value map per case,
   so two builds can be compared key by key (validation/profile-snapshot.test.cjs; its fixture was written from main with the same
   cases). Profiles: a core/profiles/index.cjs module, of this tree or of another. */
const fs=require('node:fs'),path=require('node:path');
function flat(v,at='',out={}){
 if(v&&typeof v==='object'&&!Array.isArray(v)){const keys=Object.keys(v);if(!keys.length&&at)out[at]='{}';for(const k of keys)flat(v[k],at?at+'.'+k:k,out);return out;}
 out[at]=JSON.stringify(v===undefined?null:v);return out;
}
function cases(Profiles){
 const out=[['none',{}]];
 for(const file of fs.readdirSync(Profiles.ENGINE_DIR).filter(f=>f.endsWith('.cjs')).sort()){
  const id=require(path.join(Profiles.ENGINE_DIR,file)).engine;if(id)out.push(['engine:'+id,{engine:id}]);
 }
 for(const g of [...Profiles.games()].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)){
  const m=g.match||{},hashes=(m.exeSha256||[]).map(String);
  if(hashes.length)hashes.forEach(h=>out.push(['game:'+g.key+':'+h.slice(0,12),{engine:g.engine,exeSha256:h}]));
  /* a seed with no exe hash is known by its prints (script, title, VNDB id) */
  else out.push(['game:'+g.key,{engine:g.engine,exe:'D:/g/'+((m.exe||[])[0]||'game.exe'),title:(m.titles||[]).find(t=>typeof t==='string')||'',prints:{...(m.prints||{})}}]);
 }
 const versions=[...require(path.join(Profiles.ENGINE_DIR,'..','seed.cjs')).seeds().versions.keys()].sort();
 for(const h of versions)out.push(['version:'+h.slice(0,12),{exeSha256:h}]);
 return out;
}
/* the fixture: the bare kernel's map in full, each case as the keys that differ from it (and the kernel keys it lacks) */
function snapshot(Profiles){
 const base=flat(Profiles.profileFor({})),out={base,cases:{}};
 for(const [label,input] of cases(Profiles)){
  const f=flat(Profiles.profileFor(input)),set={};for(const [k,v] of Object.entries(f))if(base[k]!==v)set[k]=v;
  out.cases[label]={input,set,gone:Object.keys(base).filter(k=>!(k in f))};
 }
 return out;
}
module.exports={flat,cases,snapshot};
/* node validation/helpers/profile-cases.cjs <a tree with core/ and The Seed/> <fixture.json>: writes the fixture from that tree */
if(require.main===module){
 const [tree,file]=process.argv.slice(2);
 fs.writeFileSync(file,JSON.stringify(snapshot(require(path.resolve(tree,'core','profiles','index.cjs'))))+'\n');
}
