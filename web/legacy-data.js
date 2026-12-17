// SPDX-License-Identifier: GPL-3.0-or-later
// v1.4.26 and earlier. Existing Anki notes are never bulk-renamed, and a restored
// UI snapshot can still contain settings under only their original keys.
export const legacyNamespace='tomoyo';
export const legacyUiPrefixes=[legacyNamespace+'-','tome-'+legacyNamespace+'-','tome-'];
// Older releases can still have their own copy. Keep existing copies in sync
// so an old value cannot undo a change when the file is opened again.
export function syncUiAliases(values,suffix,value){
 for(const prefix of legacyUiPrefixes){
  const key=prefix+suffix;
  if(prefix==='tome-'||Object.hasOwn(values,key))values[key]=value;
 }
}
export const mediaPrefix='(?:'+legacyNamespace+'|megulit)_';
const clip=new RegExp('^'+mediaPrefix+'(?:(g|s)_)?','i');
export function clipChannel(name){
 const m=clip.exec(name);
 return !m?'':m[1]?.toLowerCase()==='g'?'game':m[1]?'sentence':'word';
}
