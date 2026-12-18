// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const {scriptFiles}=require('../../../services/original-engines/naninovel.cjs');
function matches(exe){return scriptFiles(path.dirname(exe)).length>0;}

const {garbledSource}=require('../../text-sanity.cjs');
// Only a declared body setter supplies this evidence. A JSON message
// cannot mark itself, and a held frame must still match the same words.
const debateFrame=Symbol('Naninovel body setter');
function debateMarker(authority,text,sync){
 return authority?.[debateFrame]===text&&sync?.multipleBodies(text)?debateFrame:null;
}
function unidentifiedDebate(state,text){
 return !!state.hookSource&&state.hookScriptFields?.[debateFrame]===state.hookSource&&
  state.hookSource.trim()===String(text||'').trim();
}
const segment=/^[A-Za-z_][A-Za-z0-9_.-]{0,39}$/;
const method=/^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/;

const tmp='HMF2@Unity.TextMeshPro:TMPro:TMP_Text:SetText:1:JIT:UNITY';
function sources(profile){
 const table=profile?.draw?.engineTable, methods=new Map(), callers=new Map();
 // Previously released Seeds may declare the framework only in their version table.
 const route=profile?.source?.uiTextRoute??table?.engine;
 if(profile?.engine==='unity'&&route==='naninovel'&&table?.engine==='naninovel'&&segment.test(table.assembly||'')&&segment.test(table.namespace||'')){
  function add(entry,slot){
   const match=typeof entry==='string'&&entry.length<=40&&method.exec(entry);
   if(match)methods.set('HMF2@'+table.assembly+':'+table.namespace+':'+match[1]+':'+match[2]+':1:JIT:UNITY',slot);
  }
  if(Array.isArray(table.uiBody))for(const entry of table.uiBody)add(entry,'dialogue');
  for(const slot of ['title','description','detail']){
   add(table[slot],slot);
   const sites=table[slot+'Sites'];
   if(Array.isArray(sites))for(const rva of sites)if(typeof rva==='string'&&/^[a-f0-9]{1,8}$/.test(rva))callers.set(rva,slot);
  }
 }
 const loads=new Map();
 if(callers.size&&Array.isArray(table.paragraphSites))
  for(const site of table.paragraphSites)callers.set(site,'paragraphs');
 if(callers.size&&Array.isArray(table.paragraphLoads)&&/^[0-9a-f]{64}$/.test(table.assemblySha256))
  for(const rva of table.paragraphLoads)if(/^[a-f0-9]{1,8}$/.test(rva))loads.set('HMF2@'+rva.toUpperCase()+':GameAssembly.dll','paragraphs');
 return {methods,callers,loads};
}
function bridgeSettings(profile){
 const {methods,callers,loads}=sources(profile),codes=[...methods.keys()];
 if(callers.size)codes.push(tmp);
 const settings={};
 if(codes.length)settings.naninovelUi=codes;
 if(callers.size)settings.naninovelMenuSites=[...callers.keys()];
 if(loads.size){
  settings.naninovelParagraphLoads=[...loads.keys()];
  settings.naninovelAssemblySha256=profile.draw.engineTable.assemblySha256;
 }
 const table=profile?.draw?.engineTable;
 if(profile?.engine==='unity'&&table?.engine==='naninovel'&&/^[0-9a-f]{64}$/.test(table.assemblySha256)&&
    /^[0-9a-f]{1,8}$/.test(table.printerStorySite||'')&&/^[0-9a-f]{1,8}$/.test(table.printerRedrawSite||'')&&
    table.printerStorySite!==table.printerRedrawSite){
  settings.naninovelAssemblySha256=table.assemblySha256;
  settings.naninovelStorySite=table.printerStorySite;
  settings.naninovelRedrawSite=table.printerRedrawSite;
 }
 if(methods.size&&segment.test(table.catalogRoot||'')){
  const slots=Object.fromEntries([...methods,...loads].filter(([,slot])=>slot!=='dialogue'));
  for(const [ctx,slot] of callers)slots[tmp+'#'+ctx]=slot;
  const labels={};
  for(const [key,name] of Object.entries(table.catalogLabels||{})){
   if(name.length>80||!method.test(name))continue;
   const m=method.exec(key);
   const code=m?'HMF2@'+table.assembly+':'+table.namespace+':'+m[1]+':'+m[2]+':1:JIT:UNITY':
    callers.has(key)?tmp+'#'+key:'HMF2@'+key.toUpperCase()+':GameAssembly.dll';
   if(slots[code])labels[code]=name;
  }
  settings.naninovelCatalog={assembly:table.assembly,namespace:table.namespace,root:table.catalogRoot,slots,labels};
 }
 return settings;
}

function receive(hooks,m){
 if(hooks.windowState?.bound!==true||hooks.wanted===false||hooks.streamProbe||
    hooks.skipKey||typeof m.text!=='string'||m.text.length>4000)return;
 const {methods,callers,loads}=sources(hooks.profile);
 const slot=m.code===tmp?callers.get(m.ctx):methods.get(m.code)||loads.get(m.code);
 if(!slot)return;
 const {cleanSource}=require('../../hook-native.cjs');
 // Carry TMP colours through the same cleanup as the regular printer.
 // This is still a read-only side event, never a selected hookSource.
 const capture=slot==='dialogue'&&hooks.profile.source?.inlineColors?{}:null;
 // A static field's blank lines are authored paragraph boundaries, even when several occur in one setter.
 const clean=value=>cleanSource(hooks.stripHookAnnotations(value),'',':JIT:UNITY',capture,slot==='dialogue').trim();
 const text=clean(m.text);
 if(!text||garbledSource(text,{controls:false}))return;
 if(!/[ぁ-ヺ㐀-鿿]/u.test(text)){
  // A pause or a localized caption can have no Japanese letters. Only
  // the script can distinguish such a line from a timer or a button.
  if(slot==='dialogue'){
   if(!hooks.scriptSync||!hooks.semanticTranslation(text))return;
  }else if(!hooks.officialTranslation?.(text,'ui'))return;
 }
 if(slot!=='dialogue'){
  if(m.geometry){
   const g=m.geometry;
   const rows=g.rows.map(([from,end,l,t,r,b])=>{
    const rowText=clean(m.text.slice(from,end));
    // Measure through the row's last glyph so cleanup includes its markup
    // and preserves its paragraph boundary in the displayed UTF-16 string.
    const start=slot==='paragraphs'&&m.text!==text?clean(m.text.slice(0,end)).length-rowText.length:from;
    return {text:rowText,start,x:l,y:t,w:r-l,h:b-t};
   }).filter(row=>row.text&&row.w>0&&row.h>0);
   hooks.showMenuGeometry(slot,text,{...g,rows});return;
  }
  const table=hooks.profile.draw.engineTable;
  if(m.code===tmp&&table.leftColumnSites?.includes(m.ctx))hooks.locateMenu(slot,text,'left');
  else if(loads.has(m.code)&&table.rightColumnLoads?.some(rva=>m.code==='HMF2@'+rva.toUpperCase()+':GameAssembly.dll'))hooks.locateMenu(slot,text,'right');
  else hooks.locateMenu(slot,text);
  return;
 }
 hooks.trace('naninovel ui body chars='+text.length);
 hooks.emitSource(text,'naninovel-ui','naninovel-ui',0,{...capture,[debateFrame]:text});
}

const frameworkMenus=new Set(['BacklogPanel','GameSettingsMenu','SaveLoadMenu','CGGalleryPanel','PauseUI','TitleMenu'].map(name=>'Naninovel.UI.'+name));
function menuVisibility(hooks,open,m){
 if(hooks.profile?.source?.uiTextRoute!=='naninovel')return;
 // A log closed while switching windows must release its existing pause.
 if(hooks.windowState?.bound!==true&&(m.visible!==false||!open.has(m.panel)))return;
 const table=hooks.profile.draw?.engineTable;
 if(!frameworkMenus.has(m.component)&&!table?.fullScreenMenus?.some(name=>table.namespace+'.'+name===m.component))return;
 const before=open.size>0;
 if(m.visible)open.add(m.panel);else open.delete(m.panel);
 if(before!==(open.size>0)){hooks.naninovelMenuOpen=open.size>0;hooks.menuVisibility(hooks.naninovelMenuOpen);}
}

module.exports={
 engine:'naninovel',
 parent:'unity',
 matches,
 /* ocrDialogue (2026-12-18, player, 魔法少女ノ魔女裁判: security software held the hook back; meanwhile picture recognition read the game's
    own dialogue box and MeguLit drew a second, larger copy under the original it could not hide): a Naninovel line comes from the printer
    hook, and the picture only ever shows the original that hook hides. Until the hook is attached the game's text stays as it is. */
 settings:{source:{scriptSemantics:true,uiTextRoute:'naninovel',ocrDialogue:false}},
 bridgeSettings,receive,menuVisibility,debateMarker,unidentifiedDebate,
};
