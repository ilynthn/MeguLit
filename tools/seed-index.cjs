// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Writes "The Seed/index.json" (core/profiles/seed.cjs indexOf): what the program reads from the seed files, made once when a
   package is built so a start reads one file instead of every seed. Release.ps1 runs it before packing. The index is a build
   output: git ignores it and nothing on the user's machine writes it.
     node tools/seed-index.cjs [--seed <The Seed folder>] [--out <file>]   (default: this checkout's The Seed, <seed>/index.json) */
const fs=require('node:fs'),path=require('node:path');
const seed=require('../core/profiles/seed.cjs');
function write(dir=seed.SEED_DIR,out=path.join(dir,seed.INDEX)){
 const index=seed.indexOf(dir),tmp=out+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(index));fs.renameSync(tmp,out);
 return {out,files:index.files.length,games:index.games.length,versions:index.versions.length};
}
if(require.main===module){
 const {values}=require('node:util').parseArgs({options:{seed:{type:'string'},out:{type:'string'}}});
 const dir=path.resolve(values.seed||seed.SEED_DIR);
 const r=write(dir,values.out?path.resolve(values.out):undefined);
 console.log('seed index: '+r.files+' files, '+r.games+' games, '+r.versions+' versions -> '+r.out);
}
module.exports={write};
