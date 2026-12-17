// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Explicit decoded-root validation only. This module is not a reader or AST extractor.
const {PROFILE,recordChecks}=require('./renpy-record.cjs');
const SCRIPT_VERSION=5003000;
const LIMITS=Object.freeze({statements:50000,keyBytes:4096});
const mapSize=Object.getOwnPropertyDescriptor(Map.prototype,'size').get;
const mapHas=Map.prototype.has,mapGet=Map.prototype.get;
function fail(code){const error=Error('RENPY_COMPILED_ROOT_'+code);error.code=error.message;throw error;}
const {record,mapping,instance}=recordChecks(fail);
function array(value,code){if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype)fail(code);}
function tagged(value,kind,fields,code){record(value,['kind',...fields],[],code);if(value.kind!==kind)fail(code);}
function validateRoot(value,options={}){
 record(options,[],['profile','limits'],'OPTIONS');
 if(options.profile!==PROFILE)fail('PROFILE');
 const limits={...LIMITS};
 if(Object.hasOwn(options,'limits')){
  record(options.limits,[],Object.keys(LIMITS),'LIMITS');
  for(const [key,limit]of Object.entries(options.limits)){
   if(!Number.isSafeInteger(limit)||limit<1||limit>LIMITS[key])fail('LIMITS');
   limits[key]=limit;
  }
 }
 tagged(value,'tuple',['items'],'ROOT_UNSUPPORTED');array(value.items,'ROOT_UNSUPPORTED');
 if(value.items.length!==2||!Object.hasOwn(value.items,0)||!Object.hasOwn(value.items,1))fail('ROOT_UNSUPPORTED');
 const data=value.items[0],stmts=value.items[1];
 tagged(data,'dict',['entries'],'METADATA_UNSUPPORTED');mapping(data.entries,'METADATA_UNSUPPORTED');
 if(mapSize.call(data.entries)!==3||!['version','key','deferred_parse_errors'].every(key=>mapHas.call(data.entries,key)))fail('METADATA_KEYS_UNSUPPORTED');
 if(mapGet.call(data.entries,'version')!==SCRIPT_VERSION)fail('VERSION_UNSUPPORTED');
 const key=mapGet.call(data.entries,'key');let keyKind,keyBytes;
 if(key==='unlocked'){keyKind='unlocked';keyBytes=8;}
 else if(Buffer.isBuffer(key)&&key.length){keyKind='bytes';keyBytes=key.length;}
 else fail('KEY_UNSUPPORTED');
 if(keyBytes>limits.keyBytes)fail('BUDGET_KEY_BYTES');
 const errors=mapGet.call(data.entries,'deferred_parse_errors');
 tagged(errors,'defaultdict',['factory','entries'],'DEFERRED_ERRORS_UNSUPPORTED');mapping(errors.entries,'DEFERRED_ERRORS_UNSUPPORTED');
 if(errors.factory!=='list'||mapSize.call(errors.entries)!==0)fail('DEFERRED_ERRORS_UNSUPPORTED');
 tagged(stmts,'list',['items'],'STATEMENTS_UNSUPPORTED');array(stmts.items,'STATEMENTS_UNSUPPORTED');
 if(stmts.items.length>limits.statements)fail('BUDGET_STATEMENTS');
 for(let index=0;index<stmts.items.length;index++){
  if(!Object.hasOwn(stmts.items,index))fail('STATEMENT_UNSUPPORTED');
  instance(stmts.items[index],'STATEMENT_UNSUPPORTED');
 }
 return {root:value,data,stmts,metadata:{profile:PROFILE,scriptVersion:SCRIPT_VERSION,keyKind,keyBytes,statementCount:stmts.items.length,
  statementValidation:'top-level-shape-only',compilerIdentityVerified:false,astSemanticsVerified:false,bodyCoverageVerified:false}};
}
module.exports={PROFILE,SCRIPT_VERSION,LIMITS,validateRoot};
