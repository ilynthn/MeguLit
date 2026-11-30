// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {Worker, isMainThread, parentPort, workerData} = require('node:worker_threads');
const {stat} = require('./original-engines/file-key.cjs');

function backend(exe) {
  const data = path.join(path.dirname(exe),path.parse(exe).name+'_Data');
  if (fs.existsSync(path.join(data,'Managed','Utage.dll'))) return 'utage';
  return null;
}

function read(root, exe, id) {
  const dir = path.dirname(exe), reader = require('./original-engines/'+id+'.cjs');
  const hash = crypto.createHash('sha256').update('semantic-v1/'+id+'/'+dir);
  for (const file of reader.semanticSources(dir)) hash.update(JSON.stringify([path.relative(dir,file),stat(file)]));
  const cache = path.join(root,'cache','script-model');
  const name = path.join(cache,hash.digest('hex')+'.json');
  if (fs.existsSync(name)) return JSON.parse(fs.readFileSync(name,'utf8'));
  const model = reader.semanticScenes(dir);
  if (!model.some(scene=>scene.records.some(row=>row.kind==='dialogue'||row.kind==='narration'))) return null;
  fs.mkdirSync(cache,{recursive:true});
  const temp = name+'.'+crypto.randomUUID()+'.tmp';
  try { fs.writeFileSync(temp,JSON.stringify(model)); fs.renameSync(temp,name); }
  finally { fs.rmSync(temp,{force:true}); }
  return model;
}

function bind(hooks,root,exe) {
  if (exe===hooks.semanticExe) return;
  const generation = (hooks.semanticGeneration || 0) + 1;
  hooks.semanticGeneration = generation;
  hooks.semanticExe = exe;
  hooks.setScriptModel(null);
  const id = exe && backend(exe);
  hooks.semanticPending = !!id;
  hooks.semanticHeld = null;
  if (!id) return;
  const worker = new Worker(__filename,{workerData:{root,exe,id}});
  function finish(model) {
    if (hooks.semanticGeneration!==generation) return;
    hooks.semanticPending = false;
    hooks.setScriptModel(model);
    const held = hooks.semanticHeld;
    hooks.semanticHeld = null;
    if (held) hooks.emitSource(...held);
  }
  worker.once('message',finish);
  worker.once('error',error=>{hooks.trace?.('script model: '+error.message);finish(null);});
}
if (!isMainThread && workerData?.id && workerData.exe) parentPort.postMessage(read(workerData.root,workerData.exe,workerData.id));
module.exports = {bind,read,backend};
