// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 设置 → 翻译 → 本地模型, redesigned (owner: 「好多版本吧sakura 而且ollama不是运行环境吗」): a model and the program that
   runs it are two choices. The runtime is the engine (core/engines.cjs ENGINES[provider].runtime: builtin = MeguLit's own
   llama-server, ollama, lmstudio, custom = any OpenAI-compatible server); the model is one of the recommended files below
   (core/local-model-catalog.json) or whatever the runtime has loaded.
   This module is the one owner of what a model name means: which prompt format it takes (templateFor, promptTemplate) and which
   catalog entry it is. core/providers.cjs builds the request from promptTemplate; core/model-store.cjs downloads the catalog's
   files; core/hardware-advisor.cjs recommends among them; services/runtime.cjs local_models tags a runtime's models with it. */
const DATA=require('./local-model-catalog.json');
const {ENGINES}=require('./engines.cjs');

const MODELS=DATA.models;
const TEMPLATES=Object.keys(DATA.templates);
const PATTERNS=DATA.patterns.map(p=>({re:new RegExp(p.match,'i'),template:p.template}));
/* the localPrompt setting: auto follows the model name, or one format chosen by hand */
const PROMPT_CHOICES=['auto',...TEMPLATES];

const byId=id=>MODELS.find(m=>m.id===id)||null;
const byFile=file=>{const name=String(file||'').split(/[\\/]/).pop().toLowerCase();return MODELS.find(m=>m.file.toLowerCase()===name)||null;};

/* the prompt format a model takes, from its catalog id, its file name or the name a runtime gives it (an Ollama tag such as
   hf.co/SakuraLLM/Sakura-GalTransl-7B-v3.7:IQ4_XS, an LM Studio id); null: a general model, or one this list does not know */
function templateFor(name){
 const text=String(name||'').trim();if(!text)return null;
 const known=byId(text)||byFile(text);if(known)return known.template==='chat'?null:known.template;
 for(const p of PATTERNS)if(p.re.test(text))return p.template;
 return null;
}
/* made for Japanese to Chinese (Sakura, GalTransl): listed apart from the runtime's other models */
const suitable=name=>templateFor(name)!==null;

const runtimeOf=provider=>ENGINES[provider]?.runtime||null;

/* the format one request is built in. The Sakura engine always speaks one of the Sakura formats, its version following the model
   file MeguLit's server runs (options.localModel) or the model name, as since 2026-11-29. The other engines on this computer
   follow localPrompt: auto (by the model name), or one format chosen by hand; without the setting, the plain chat prompt they
   always had. Every other engine: chat. */
function promptTemplate(options={}){
 const provider=String(options.provider||''),name=String(options.localModel||options.model||'');
 if(provider==='sakura')return templateFor(name)||'sakura-v1';
 if(!runtimeOf(provider))return 'chat';
 const chosen=String(options.localPrompt||'chat');
 if(chosen==='auto')return templateFor(name)||'chat';
 return TEMPLATES.includes(chosen)?chosen:'chat';
}

/* settings saved before the redesign have no localPrompt: a chat engine on this computer keeps the plain chat prompt it had, so
   a Sakura model a user already runs in Ollama is asked exactly as before until the user picks a format. Derived on every read
   (core/preferences.cjs); the file is not rewritten, so nothing is lost if this ever goes wrong. */
function legacyPrompt(saved={}){
 if(Object.hasOwn(saved,'localPrompt'))return null;
 return ['llamacpp','ollama','lmstudio'].includes(saved.provider)?'chat':null;
}

/* the old engine choice as the two new ones: where it runs, which model, and the format it is asked in */
function localChoice(prefs={}){
 const runtime=runtimeOf(prefs.provider);if(!runtime)return null;
 const model=String(prefs.model||''),entry=runtime==='builtin'?byId(model)||byFile(model):null;
 return {runtime,provider:prefs.provider,model,catalog:entry?.id||null,template:promptTemplate(prefs)};
}

/* the engine a catalog model runs under in MeguLit's own server: the Sakura formats under the Sakura engine, a general model under
   the plain llama.cpp one */
const builtinProvider=id=>(byId(id)?.template||'chat')==='chat'?'llamacpp':'sakura';

module.exports={MODELS,TEMPLATES,PROMPT_CHOICES,byId,byFile,templateFor,suitable,runtimeOf,promptTemplate,legacyPrompt,localChoice,builtinProvider};
