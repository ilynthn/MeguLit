// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {executable,extract} = require('./rust-reader.cjs');
const {walk,files} = require('./kit.cjs');

function semanticSources(dir, root) {
  const archives = files(dir,{name:/\.xp3$/i,subs:['','arc'],max:Infinity});
  return [executable(root), ...archives.sort(), ...walk(dir,2,n=>/\.ks$|^config\.tjs$/i.test(n)).sort()];
}

function semanticScenes(dir, root) {
  return extract(root,(_work,output)=>['dump',dir,'--out',output]);
}

module.exports = {semanticSources,semanticScenes};
