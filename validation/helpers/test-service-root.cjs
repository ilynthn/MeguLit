// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-13 (the owner's Anki opened by itself during test runs) a service a test starts leaves the PC's Anki alone: its data
   folder has 随 MeguLit 启动 Anki off, unless the test saved that setting itself or asks for it ({anki:true}); a test that wants
   Anki started names a fake program in MEGULIT_TEST_FAKE_ANKI (tools/no-real-anki.cjs refuses anything else).
   Every helper and test that starts services/server.cjs calls this on the service's root first. */
const fs=require('node:fs'),path=require('node:path');
function quietAnki(root,{anki=false}={}){
 if(anki)return root;
 const folder=path.join(root,'data','config'),file=path.join(folder,'v4-preferences.json');
 let saved={};try{saved=JSON.parse(fs.readFileSync(file,'utf8'))||{};}catch{}
 if(typeof saved.ankiAutoStart!=='boolean'){fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(file,JSON.stringify({...saved,ankiAutoStart:false}));}
 return root;
}
module.exports={quietAnki};
