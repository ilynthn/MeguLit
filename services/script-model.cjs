// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {Worker, isMainThread, parentPort, workerData} = require('node:worker_threads');
const {stat} = require('./original-engines/file-key.cjs');
const components = require('./adapt-components.cjs');

function backend(exe, engine, scope = components.moduleScope(null)) {
  if (engine==='renpy') return engine;
  if (engine==='majiro') return engine;
  if (engine==='catsystem2') return engine;
  if (engine==='shiinario') return engine;
  if (['kirikiri','artemis','yuris','cmvs','nscripter','reallive','bgi'].includes(engine)) return engine;
  if (engine==='softpal') return engine;
  if (engine==='siglus') return 'siglus-pck';
  if (engine==='qlie') return engine;
  if (engine==='tyrano') return engine;
  return require('../core/profiles/index.cjs').unityFramework(exe, id=>scope.requireAdapt('core/profiles/engines/'+id+'.cjs')) || null;
}

function load({root, exe, id, previous, force, snapshot, speakerNote = ''}) {
  const dir = path.dirname(exe), reader = components.moduleScope(snapshot).requireAdapt('services/original-engines/'+id+'.cjs');
  const hash = crypto.createHash('sha256').update((reader.semanticVersion || 'semantic-v3')+'/'+id+'/'+dir);
  if (snapshot) hash.update('/adapt-component/'+snapshot.digest);
  if (speakerNote) hash.update(JSON.stringify(speakerNote));
  for (const file of reader.semanticSources(dir, root)) hash.update(JSON.stringify([path.relative(dir,file),stat(file)]));
  const cache = path.join(root,'cache','script-model');
  const fingerprint = hash.digest('hex');
  if (!force && fingerprint === previous) return {fingerprint};
  const name = path.join(cache,fingerprint+'.json');
  if (!force && fs.existsSync(name)) return {fingerprint,model:JSON.parse(fs.readFileSync(name,'utf8'))};
  const model = reader.semanticScenes(dir, root, speakerNote);
  if (!model.some(scene=>scene.records.some(row=>row.kind==='dialogue'||row.kind==='narration'))) {
    if (force) fs.rmSync(name,{force:true});
    return {fingerprint,model:null};
  }
  fs.mkdirSync(cache,{recursive:true});
  const temp = name+'.'+crypto.randomUUID()+'.tmp';
  try { fs.writeFileSync(temp,JSON.stringify(model)); fs.renameSync(temp,name); }
  finally { fs.rmSync(temp,{force:true}); }
  return {fingerprint,model};
}

function bind(hooks,root,exe,profile,force=false) {
  const session = components.forGame(exe);
  const id = exe && profile?.source?.scriptSemantics ? backend(exe, profile.engine, session) : null;
  const speakerNote = id === 'nscripter' ? profile.source.scriptSpeakerCommentPrefix || '' : '';
  let binding = hooks.semanticBinding;
  if (!binding || binding.exe !== exe || binding.id !== id || binding.session !== session || binding.speakerNote !== speakerNote) {
    if (binding?.exe !== exe) hooks.semanticHeld = null;
    binding = hooks.semanticBinding = {exe,id,session,speakerNote,fingerprint:null,work:Promise.resolve()};
    hooks.setScriptModel(null);
    hooks.semanticPending = !!id;
    if (!id && hooks.semanticHeld) {
      const held = hooks.semanticHeld;
      hooks.semanticHeld = null;
      hooks.emitSource(...held);
    }
  }
  if (!id) return;
  binding.work = binding.work.then(refresh);
  return binding.work;

  async function refresh() {
    if (hooks.semanticBinding !== binding) return;
    hooks.semanticPending = force || !binding.fingerprint;
    let result;
    try {
      const worker = new Worker(__filename,{workerData:{root,exe,id,speakerNote,previous:binding.fingerprint,force,snapshot:session?.snapshot}});
      result = await new Promise((resolve,reject) => {
        worker.once('message',resolve);
        worker.once('error',reject);
        worker.once('exit',code => reject(Error('Script reader exited without a result ('+code+')')));
      });
    } catch (error) {
      hooks.trace?.('script model: '+error.message);
      if (hooks.semanticBinding === binding) session?.finish('reader-crash');
      result = {fingerprint:null,model:null};
    }
    if (hooks.semanticBinding !== binding) return;
    hooks.semanticPending = false;
    binding.fingerprint = result.fingerprint;
    if ('model' in result) hooks.setScriptModel(result.model);
    const held = hooks.semanticHeld;
    hooks.semanticHeld = null;
    if (held) hooks.emitSource(...held);
  }
}
function read(root, exe, id) { return load({root,exe,id,snapshot:components.forGame(exe)?.snapshot}).model; }
if (!isMainThread && workerData?.id && workerData.exe) parentPort.postMessage(load(workerData));
module.exports = {bind,read,backend};
