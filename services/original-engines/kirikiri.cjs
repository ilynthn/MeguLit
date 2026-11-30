// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {walk,files} = require('./kit.cjs');

const executable = root => path.join(root,'native',process.platform === 'win32' ? 'megulit-engine.exe' : 'megulit-engine');

function semanticSources(dir, root) {
  const archives = files(dir,{name:/\.xp3$/i,subs:['','arc'],max:Infinity});
  return [executable(root), ...archives.sort(), ...walk(dir,2,n=>/\.ks$/i.test(n)).sort()];
}

function sceneRecords(script) {
  const records = [], choices = [], at = new Map();
  for (const group of script.choices || []) {
    if (!at.has(group.after)) at.set(group.after, []);
    at.get(group.after).push(group);
  }
  function optionsAfter(line, after) {
    for (const group of at.get(line) || []) {
      choices.push({...group,after});
      for (const [n,option] of group.options.entries()) {
        records.push({...option,kind:'choice',index:records.length,id:group.id+'/'+n,choiceGroup:group.id});
      }
    }
  }
  optionsAfter(-1,-1);
  for (const line of script.lines) {
    if (line.speaker) records.push({id:line.id+'/speaker',kind:'speaker-name',text:line.speaker,index:records.length});
    const index = records.length;
    records.push({...line,index,lineId:line.index});
    optionsAfter(line.index,index);
  }
  return {name:script.name,records,choices};
}

function semanticScenes(dir, root) {
  // File output avoids a pipe limit for full-length games with several language tracks.
  const cache = path.join(root,'cache','script-model');
  fs.mkdirSync(cache,{recursive:true});
  const work = fs.mkdtempSync(path.join(cache,'extract-'));
  try {
    const output = path.join(work,'scripts.json');
    const result = spawnSync(executable(root),['dump',dir,'--out',output],{windowsHide:true,encoding:'utf8'});
    if (result.error) throw result.error;
    if ([2,3].includes(result.status)) return [];
    if (result.status !== 0) throw new Error('KiriKiri script reader exited with '+result.status);
    const {scripts} = JSON.parse(fs.readFileSync(output,'utf8'));
    return scripts.filter(s=>s.active).map(sceneRecords);
  } finally {
    fs.rmSync(work,{recursive:true,force:true});
  }
}

module.exports = {semanticScenes,semanticSources};
