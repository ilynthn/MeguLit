// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const writeFrame = require('./write-frame.cjs');
const {spawnSync} = require('node:child_process');

// A game launch whose adapt component ships the engine program compiles this module with that snapshot (adapt-components.cjs).
const executable = root => module.adaptSnapshot?.native?.get('native/megulit-engine.exe') ||
  path.join(root,'native',process.platform === 'win32' ? 'megulit-engine.exe' : 'megulit-engine');

function sceneRecords(script) {
  const records = [], choices = [], at = new Map();
  for (const group of script.choices || []) {
    if (!at.has(group.after)) at.set(group.after, []);
    at.get(group.after).push(group);
  }
  function optionsAfter(line, after) {
    for (const group of at.get(line) || []) {
      const options=group.options.map(o=>o.target && !o.targetKind ? {...o,targetKind:'label'} : o);
      choices.push({...group,after,options});
      for (const [n,option] of options.entries()) {
        records.push({...option,kind:'choice',index:records.length,id:group.id+'/'+n,choiceGroup:group.id});
      }
    }
  }
  optionsAfter(-1,-1);
  for (const line of script.lines) {
    // A history entry can store a name without ever showing a nameplate.
    if (line.speaker && line.role !== 'history' && line.role !== 'notext') records.push({
      id:line.id+'/speaker',kind:'speaker-name',text:line.speaker,index:records.length,
      ...(line.speakerColor && {color:line.speakerColor}),
    });
    const index = records.length;
    records.push({...line,index,lineId:line.index});
    optionsAfter(line.index,index);
  }
  return {name:script.name,records,choices};
}

function readScripts(root, argumentsFor, cache = path.join(root,'cache','script-model')) {
  // File output avoids a pipe limit for full-length games with several language tracks.
  fs.mkdirSync(cache,{recursive:true});
  const work = fs.mkdtempSync(path.join(cache,'extract-'));
  try {
    const output = path.join(work,'scripts.json');
    /* ライムライト・レモネードジャム（聚光灯下的青柠恋曲）first launch: the game launcher (MeguLit.exe --spawn-outside-job, alive as long as the
       game) was created while this dump ran and inherited the dump's stdout/stderr pipes, so spawnSync waited for the game to close and
       every line waited for the script model meanwhile. The result is the file; the reader gets no pipe anyone could hold open. */
    const result = spawnSync(executable(root),argumentsFor(work,output),{windowsHide:true,stdio:'ignore'});
    if (result.error) throw result.error;
    if ([2,3].includes(result.status)) return [];
    if (result.status !== 0) throw new Error('Script reader exited with '+result.status);
    const {scripts} = JSON.parse(fs.readFileSync(output,'utf8'));
    return scripts;
  } finally {
    fs.rmSync(work,{recursive:true,force:true});
  }
}

function extract(root, argumentsFor, project=sceneRecords) {
  return readScripts(root,argumentsFor).filter(s=>s.active).map(project);
}

function framed(root, engine, scenes, project) {
  return extract(root,(work,out)=>{
    const input=path.join(work,'scenes.bin'), fd=fs.openSync(input,'w');
    try {
      for (const scene of scenes) {writeFrame(fd, Buffer.from(scene.name));writeFrame(fd, scene.read());}
    } finally {fs.closeSync(fd);}
    return ['parse',engine,input,out];
  },project);
}
module.exports = {executable,extract,readScripts,sceneRecords,framed};
