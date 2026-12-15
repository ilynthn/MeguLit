// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 (owner: the Alt+T header showed 「CLANNAD HD 4月14日(月)」, the window title with the game's own date, instead of the
   work): binding a program hands the reader page the title of its library row, the name its library card shows; a program
   with no library row hands over '' and the page keeps the window title. The page asking for its profile again (a reader
   page that started after the game was bound) gets the same title back. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('a bound program hands the page its library title, and nothing when it has no library row',t=>{
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'reader-work-title-'));
 const {openStore}=require('../services/store.cjs'),{Reader}=require('../services/reader.cjs');
 const exe=path.join(root,'CLANNAD','CLANNAD.exe');fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ');
 const db=openStore(root);
 try{db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run('g','CLANNAD',exe);}finally{db.close();}
 t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:100}));
 const calls=[],noop=()=>{};
 const reader={root,stats:{line:noop},pendingLines:null,emit:(type,event)=>{if(event?.method==='galWorkTitle')calls.push(event.args[0]);},
  bindNames:noop,applyGameProfile:noop,findTextSource:noop,sharedImport:noop,setWorkPrompt:noop,sendWorkTitle:Reader.prototype.sendWorkTitle};
 Reader.prototype.bindLibraryGame.call(reader,exe,7);
 assert.deepEqual(calls,['CLANNAD'],'the library title, not the window title');
 Reader.prototype.bindLibraryGame.call(reader,path.join(root,'other','other.exe'),8);
 assert.deepEqual(calls,['CLANNAD',''],'not in the library: the page keeps the window title');
});
