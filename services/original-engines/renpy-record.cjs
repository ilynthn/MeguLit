// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Shared checks for decoded records. Keep the caller’s error code and field context.
const {types:{isMap}}=require('node:util');
const PROFILE='renpy-8.4.0.25071206';
const SHAPES=Object.freeze(['none','dict','tuple:none,none','tuple:none,dict','tuple:dict,none','tuple:dict,dict']);
const PYCODE_SHAPES=Object.freeze(['pycode:tuple4','pycode:tuple5','pycode:tuple6','pycode:tuple7']);
function recordChecks(fail){
 function record(value,required,optional,code){
  if(!value||Object.getPrototypeOf(value)!==Object.prototype)fail(code);
  const keys=Reflect.ownKeys(value);
  if(required.some(key=>!Object.hasOwn(value,key))||keys.some(key=>!required.includes(key)&&!optional.includes(key)))fail(code);
  for(const key of keys)if(!Object.hasOwn(Object.getOwnPropertyDescriptor(value,key),'value'))fail(code);
 }
 function mapping(value,code){if(!isMap(value)||Object.getPrototypeOf(value)!==Map.prototype)fail(code);}
 function instance(value,code,field){
  record(value,['kind','className','state','stateShape'],['stateKind'],code);
  if(value.kind!=='instance'||typeof value.className!=='string'||!/^renpy\.ast\.[A-Za-z_][A-Za-z0-9_]{0,100}$/.test(value.className)||/[\r\n]/.test(value.className))fail(code,field);
  mapping(value.state,code);
  if(value.className==='renpy.ast.PyCode'){
   if(value.stateKind!=='pycode-opaque'||!PYCODE_SHAPES.includes(value.stateShape))fail(code,field);
  }else if(!SHAPES.includes(value.stateShape)||Object.hasOwn(value,'stateKind'))fail(code,field);
 }
 return {record,mapping,instance};
}
module.exports={PROFILE,recordChecks};
