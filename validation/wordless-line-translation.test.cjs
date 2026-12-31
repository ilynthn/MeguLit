// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* User feedback on 1.4.48: a line of nothing but dots was sent to the AI translator. It reads the same in every language. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Reader}=require('../services/reader.cjs');

test('只有省略号和标点的一句不请求翻译，译文就是原样标点；有假名的照常翻译',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-wordless-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const sent=[];
 const reader=Object.assign(Object.create(Reader.prototype),{root,folder:root,gal:null,workPrompt:'',visualGeneration:0,gameId:null,
  active:()=>true,targetLanguage:()=>'zh-CN',loadKeys(){},zeroLatencyEnabled:()=>false,gameMemoryView:()=>null,emit(){},
  runtime:{local:()=>({status:()=>({installed:false})}),models:()=>({status:()=>({models:[]})})},
  translator:()=>({translate:async text=>{sent.push(text);return '啊……';}})});
 for(const text of ['………','「……」','「……！？」','――――。','♪～'])
  assert.equal((await reader.chainTranslate(text,{provider:'google'})).text,text);
 assert.deepEqual(sent,[]);
 assert.equal((await reader.chainTranslate('「……っ」',{provider:'google'})).text,'啊……');
 assert.deepEqual(sent,['「……っ」']);
});
