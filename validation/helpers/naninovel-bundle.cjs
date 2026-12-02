// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {packBundle}=require('../../services/original-engines/utage-embedded.cjs')._internal;
const cat=(...parts)=>Buffer.concat(parts);
const i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const rid=n=>{const b=Buffer.alloc(8);b.writeBigInt64LE(BigInt(n));return b;};
const align=b=>cat(b,Buffer.alloc((4-b.length%4)%4));
const str=s=>align(cat(i32(Buffer.byteLength(s)),Buffer.from(s)));
const z=s=>Buffer.from(s+'\0');
const version='2022.3';
const vector=(name,type,children=[])=>['vector',name,[['Array','Array',[['int','size'],[type,'data',children]]]]];
function tree(root){
 const fields=[],strings=[];let bytes=0;
 function name(s){const pos=bytes,b=z(s);strings.push(b);bytes+=b.length;return pos;}
 function field([type,key,children=[]],level){
  const b=Buffer.alloc(32);b[2]=level;b[3]=Number(type==='Array');
  b.writeInt32LE(name(type),4);b.writeInt32LE(name(key),8);b.writeInt32LE(({int:4,SInt64:8})[type]??-1,12);fields.push(b);
  for(const child of children)field(child,level+1);
 }
 field(root,0);
 return cat(i32(fields.length),i32(bytes),...fields,...strings);
}
function bundles(){
 const managed=key=>vector(key,'managedReference',[['SInt64','rid']]);
 const record=[['SInt64','rid'],['ReferencedManagedType','type',[['string','class'],['string','ns'],['string','asm']]],['ReferencedObjectData','data']];
 const host=tree(['MonoBehaviour','Base',[
  ['string','path'],['TextMap','textMap',[['Dictionary','idToText',[vector('keys','string'),vector('values','string')]]]],
  ['Playlist','playlist',[managed('commands')]],managed('lines'),['ManagedReferencesRegistry','references',[['int','version'],vector('RefIds','ReferencedObject',record)]]
 ]]);
 const parameter=(key,type,children=[])=>['Parameter',key,[['int','hasValue'],[type,'value',children]]];
 const print=tree(['PrintTextModified','Base',[
  ['Spot','playbackSpot',[['int','lineIndex'],['int','inlineIndex']]],['int','indent'],
  parameter('AuthorId','string'),parameter('Text','LocalizableText',[vector('parts','TextPart',[['string','id'],['string','text']])])
 ]]);
 const id='Line1',text='<color=#9c8eff>【エマを疑え】</color>！';
 const data=cat(str('Trial'),i32(1),str(id),i32(1),str(text),i32(1),rid(1000),i32(0),
  i32(2),i32(1),rid(1000),str('PrintTextModified'),str('Scenario'),str('Game'),
  i32(274),i32(0),i32(0),i32(1),str('AnAn'),i32(1),i32(1),str(id),str(''));
 const before=align(cat(z(version),i32(19),Buffer.from([1]),i32(1),i32(114),Buffer.from([0,255,255]),Buffer.alloc(32),host,i32(0),i32(1)));
 const metadata=cat(before,rid(1),rid(0),i32(data.length),i32(0),i32(0),i32(0),i32(1),
  i32(-1),Buffer.alloc(3),Buffer.alloc(32),print,z('PrintTextModified'),z('Scenario'),z('Game'),z(''));
 const header=Buffer.alloc(48),start=48+align(metadata).length;
 header.writeUInt32BE(22,8);header.writeUInt32BE(metadata.length,20);
 header.writeBigUInt64BE(BigInt(start+data.length),24);header.writeBigUInt64BE(BigInt(start),32);
 const localization="; Japanese <ja> to Chinese <zh-Hans> localization document for 'Trial' Naninovel scenario script\n\n# Line1\n; "+text+'\n怀疑艾玛！';
 return [packBundle('CAB-script',cat(header,align(metadata),data),version),packBundle('CAB-locale',str(localization),version)];
}
module.exports={bundles};
