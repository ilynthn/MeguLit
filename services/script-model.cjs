// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {Worker, isMainThread, parentPort, workerData} = require('node:worker_threads');
const {stat} = require('./original-engines/file-key.cjs');
const components = require('./adapt-components.cjs');

const webReaders=['webgal','monogatari','vnmaker','narrat','renjs','twine','ink','bitsy','gbstudio','gdevelop','construct','html5','htmlvn','novelsphere','nvlmaker','decker','love','defold','solar2d','cocos'];
// These ids select readers with semanticSources / semanticScenes. Keep
// automatic discovery confined to the dedicated Unity probes below.
const scriptReaders=new Set([
  'systemnnn','liar','silky','aokana','whale','kaguya','exhibit','entis','mages','mages-cpk','arcg','ddsystem',
  'rpgmaker','rgss','wolf','yarnspinner','java',...webReaders,
  'renpy','majiro','nexas','catsystem2','shiinario','kirikiri','artemis','yuris','cmvs','nscripter',
  'reallive','bgi','softpal','advhd','willadv','siglus-pck','qlie','malie','tyrano','fvp',
  'pwaat','capcom-msg',
  'unity-assets','unity-text','aoi','cyberworks','kid','yaneurao','dxlib','rpgpaper','ohrrpgce',
  'alicesoft','system4','eagls','circus','eushully','pjadv','stcm2','luca','hsp','ags',
  'nekosdk','yuka','lcse','lucifen','ikura','stuff','slg','tanuki','glib2',
  'gamemaker','clickteam','srpg','xna','director',
  'air-was','godot-dialogic','escude','gss','azsys','lightvn','livemaker',
  'paz','tmrhiro',
  'bluegale','interheart','seraph','ism',
  'avg32','marble','ast',
  'bruns','hunex','rugp','sia','kogado','ivory-ntk',
  'plaintext',
  'nitroplus-n4','nitro-pak','nitro-npa','nitro-npk',
]);
function backend(exe, engine, scope = components.moduleScope(null)) {
  if (['suika2','nvlist','vnds','pymo','pywright','instead','airnovel'].includes(engine)) return 'plaintext';
  if (engine==='adventurecreator'||engine==='gamecreator') return 'unity-assets';
  if (engine==='willarcg') return 'arcg';
  if (engine==='musica') return 'paz';
  if (engine==='garbro' && exe) {
    // Ivory is registered under the archive provider. Only its script.pk
    // signature selects NTK, never an unrelated archive from the same tool.
    const garbro=scope.requireAdapt('services/original-engines/garbro.cjs');
    return garbro.archives(path.dirname(exe)).some(garbro.isIvoryScript)?'ivory-ntk':null;
  }
  if (engine==='visualnovelmaker'||engine==='vnmaker') return 'vnmaker';
  if (engine==='wolfrpg') return 'wolf';
  if (engine==='siglus') return 'siglus-pck';
  if (scriptReaders.has(engine)) return engine;
  if (engine==='libgdx') return 'java';
  const framework=require('../core/profiles/index.cjs').unityFramework(exe, id=>scope.requireAdapt('core/profiles/engines/'+id+'.cjs'));
  if(framework)return framework;
  if(engine==='unity'){
    const dir=path.dirname(exe);
    if(scope.requireAdapt('services/original-engines/yarnspinner.cjs').hasScenario(dir,exe))return 'yarnspinner';
    if(scope.requireAdapt('services/original-engines/aokana.cjs').probe(dir))return 'aokana';
    return 'unity-assets';
  }
  return null;
}

function optionsFor(id,profile,session,exe){
  if(id==='willadv')return {wsc:true};
  if(id==='system4')return path.basename(exe,path.extname(exe));
  if(id==='yarnspinner')return {exe,discover:profile?.engine==='unity'};
  if(id==='unity-assets'||id==='bgi')return {exe};
  if(id==='nscripter')return profile?.source?.scriptSpeakerCommentPrefix || '';
  if(id==='naninovel')return (session || components.moduleScope(null)).requireAdapt('services/original-engines/naninovel.cjs').semanticOptions?.(profile);
}
// A resource can be inspected offline even when no instruction displays
// it. Only callers of read() request this extra scope.
const resourceReaders = new Set(['vgprompter','re-pak','spike-wad','drv3']);
// Readers with a separate projection for instruction details.
const fieldReaders = new Set([
  'advhd','willadv','kaguya','bgi','tyrano','renpy','iga','aquaplus','aquaplus-pck','leaf-pak',
  'vnmaker','ddsystem','wolf','exhibit','arcg','webgal','monogatari','majiro','yuris',
]);
/* saved: only what was kept of these files, {missing} when there is none. check: read them again and say whether that still holds */
function load({root, exe, id, previous, force, saved, check, snapshot, options}) {
  const dir = path.dirname(exe), scope=components.moduleScope(snapshot);
  const moduleId = id==='willadv'?'advhd':id==='nitro-npk'?'npk':id==='livemaker'?'livemaker-reader':
    id==='spike-wad'?'spike-rows':id==='drv3'?'drv3-rows':id;
  // Ordinary CPK/EVB detection also covers non-story resources. Only
  // an explicit read may select an inner script by its member type.
  const reader = id==='cpk'||id==='evbox'
    ? scope.requireAdapt('services/original-engines/archive-scan.cjs').ENGINES[id]
    : webReaders.includes(id)
    ? scope.requireAdapt('services/original-engines/webbundle.cjs').engines[id]
    : scope.requireAdapt('services/original-engines/'+moduleId+'.cjs');
  // A DLL or an incomplete node file is only a hint. Validate in the worker
  // where Yarn already loads its project while computing the source list.
  if (id==='yarnspinner' && options?.discover && !reader.semanticScenes(dir,root,options).length) {
    return load({root,exe,id:'unity-assets',previous,force,saved,check,snapshot,options:{exe}});
  }
  const hash = crypto.createHash('sha256').update('fields-v2/'+(reader.semanticVersion || 'semantic-v3')+'/'+id+'/'+dir);
  if (snapshot) hash.update('/adapt-component/'+snapshot.digest);
  if (options) hash.update(JSON.stringify(options));
  for (const file of reader.semanticSources(dir, root, options)) hash.update(JSON.stringify([path.relative(dir,file),stat(file)]));
  const cache = path.join(root,'cache','script-model');
  const fingerprint = hash.digest('hex');
  // A second RPG folder can be replaced or removed while the base map stays
  // unchanged. Only the current, fully verified set may serve a paired launch.
  if (!options?.studyEdition && !force && !check && fingerprint === previous) return {fingerprint};
  const name = path.join(cache,fingerprint+'.json');
  if (!options?.studyEdition && !force && !check && fs.existsSync(name)) {
    try { return {fingerprint,model:JSON.parse(fs.readFileSync(name,'utf8'))}; }
    catch (error) { if (!saved) throw error; }
  }
  if (saved) return {missing:true};
  const model = reader.semanticScenes(dir, root, options);
  const {isBody}=require('../core/script-line-sync.cjs');
  const resources=resourceReaders.has(id) && options?.resources===true;
  if (!model.some(scene=>scene.choices?.some(group=>group.options.length)||scene.records.some(row=>
    isBody(row) || row.official&&row.kind==='ui' || resources&&row.role==='resource'))) {
    /* kept too: a game without a readable script does not wait for that answer again */
    return keep(null);
  }
  return keep(model);

  function keep(model) {
    if (options?.studyEdition) return {fingerprint,model};
    const text = JSON.stringify(model);
    try { if (check && fs.readFileSync(name,'utf8') === text) return {fingerprint,same:true}; } catch {}
    fs.mkdirSync(cache,{recursive:true});
    const temp = name+'.'+crypto.randomUUID()+'.tmp';
    try { fs.writeFileSync(temp,text); fs.renameSync(temp,name); }
    finally { fs.rmSync(temp,{force:true}); }
    return {fingerprint,model};
  }
}

function detailOptions(id,options) {
  if(id==='kirikiri')return {fields:true,source:id};
  if(id==='naninovel')return {...options,exactRid:true};
  return fieldReaders.has(id)?{...options,fields:true}:options;
}

function bind(hooks,root,exe,profile,force=false,onlyIfChanged=false,study) {
  const session = components.forGame(exe);
  const id = exe && profile?.source?.scriptSemantics
    ? (profile.engine==='unity' && profile.source.uiTextRoute==='naninovel' ? 'naninovel' : backend(exe,profile.engine,session)) : null;
  // An opted-in reader uses the same instruction projection as read().
  // Keep the legacy binding and its cache key intact for other profiles.
  const extra=id==='rpgmaker'&&study?.inventory?.edition ? {studyEdition:study.inventory.edition} : optionsFor(id,profile,session,exe);
  const options=profile?.source?.scriptReading===true ? detailOptions(id,extra)
    : ['higurashi','artemis','catsystem2','cmvs','fvp','malie','yuris','qlie','nexas','utage','naninovel','siglus-pck'].includes(id)
    ? {...extra,live:true} : extra;
  const optionKey=JSON.stringify(options);
  let binding = hooks.semanticBinding;
  if (!binding || binding.exe !== exe || binding.id !== id || binding.session !== session || binding.optionKey !== optionKey) {
    if (binding?.exe !== exe) hooks.semanticHeld = null;
    binding = hooks.semanticBinding = {exe,id,session,optionKey,fingerprint:null,work:Promise.resolve()};
    hooks.setScriptModel(null);
    hooks.semanticPending = !!id;
    if (!id && hooks.semanticHeld) {
      const held = hooks.semanticHeld;
      hooks.semanticHeld = null;
      hooks.emitSource(...held);
    }
  } else if(onlyIfChanged) return binding.work;
  if (!id) return;
  const wanted = force;
  binding.work = binding.work.then(refresh);
  return binding.work;

  async function refresh() {
    if (hooks.semanticBinding !== binding) return;
    /* 2026-12-26 a game's launch, its first window and each later one asked for a rebuild: the same script was read two or three times
       over, and its lines waited each time. Once read for this game it is read again only when its files changed */
    const force = wanted && !(binding.built && !options?.studyEdition);
    /* The first start after an update (group report: no translation for a minute or two, then fine): each session read the whole script anew before its
       first line, whatever was saved; 6 s for 93,000 lines on a fast PC, minutes on a cold disk. What was read before is used at once now, and
       read again behind the lines: a newer reader, or a file it does not watch, still gets its say (check below) */
    const saved = !options?.studyEdition;
    hooks.semanticPending = force || !binding.fingerprint;
    /* ライムライト・レモネードジャム（聚光灯下的青柠恋曲）first launch: every line waited for the script model for minutes and the log said
       nothing about it; how long the reader waits for the model is traced */
    const started = Date.now();
    const read = mode => new Promise((resolve,reject) => {
      const worker = new Worker(__filename,{workerData:{root,exe,id,options,previous:binding.fingerprint,...mode,snapshot:session?.snapshot}});
      worker.once('message',resolve);
      worker.once('error',reject);
      worker.once('exit',code => reject(Error('Script reader exited without a result ('+code+')')));
    });
    let result, kept = false, waiting;
    try {
      if (saved) result = await read({saved});
      kept = !!result && !result.missing;
      if (!kept && hooks.semanticBinding === binding) {
        if (hooks.semanticPending) {
          hooks.trace?.('script model loading '+id+(force?' (rebuild)':''));
          waiting = waitNotice(hooks,binding);
        }
        result = await read({force:force || saved});
      }
    } catch (error) {
      hooks.trace?.('script model: '+error.message);
      if (hooks.semanticBinding === binding) session?.finish('reader-crash');
      result = {fingerprint:null,model:null};
    }
    clearInterval(waiting);
    if (hooks.semanticBinding !== binding) return;
    if (hooks.semanticPending) hooks.trace?.('script model '+('model' in result ? (result.model ? 'ready rows='+result.model.reduce((n,s)=>n+s.records.length,0) : 'none') : 'unchanged')+' ms='+(Date.now()-started)+(hooks.semanticHeld ? ' (a held line goes on)' : ''));
    hooks.semanticPending = false;
    binding.fingerprint = result.fingerprint;
    if (force || !result.model && 'model' in result) binding.built = !!result.model;
    if ('model' in result) hooks.setScriptModel(result.model);
    const held = hooks.semanticHeld;
    hooks.semanticHeld = null;
    if (held) hooks.emitSource(...held);
    if (!force || !kept) return;
    try { result = await read({check:true}); }
    catch (error) { hooks.trace?.('script model check: '+error.message); return; }
    if (hooks.semanticBinding !== binding) return;
    hooks.trace?.('script model checked '+('model' in result ? 'changed' : 'same')+' ms='+(Date.now()-started));
    binding.fingerprint = result.fingerprint;
    if ('model' in result) hooks.setScriptModel(result.model);
    binding.built = !!hooks.scriptSync || !!hooks.menuTranslations;
  }
}

/* A script read for the first time: its lines wait. Said once, when a line has waited for a second (services/reader.cjs onScriptWait) */
function waitNotice(hooks,binding) {
  let since=0;
  const timer=setInterval(()=>{
    if (hooks.semanticBinding!==binding) { clearInterval(timer); return; }
    if (!hooks.semanticHeld) { since=0; return; }
    since ||= Date.now();
    if (Date.now()-since<1000) return;
    clearInterval(timer);
    hooks.onScriptWait?.();
  },200);
  timer.unref?.();
  return timer;
}
function read(root, exe, id, profile) {
  const session=components.forGame(exe);
  const options=optionsFor(id,profile,session,exe);
  if (['kirikiri-cx','kirikiri-dump','kirikiri-ks','kirikiri-lang'].includes(id)) {
    return load({root,exe,id:'kirikiri',snapshot:session?.snapshot,options:{fields:true,source:id}}).model;
  }
  return load({root,exe,id,snapshot:session?.snapshot,
    options:resourceReaders.has(id)?{resources:true}:detailOptions(id,options)}).model;
}
if (!isMainThread && workerData?.id && workerData.exe) parentPort.postMessage(load(workerData));
module.exports = {bind,read,backend};
