// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 (あやかしびと 体験版 / ゴア・スクリーミング・ショウ 体験版: hidden cold runs stood on the title, the game took none of the posted
   clicks) ColdDesk's clicks, keys and activation reach a game window on another desktop: native/ColdDesk.cs compiled unchanged with a
   second process as the game (validation/helpers/cold-desk-post-selftest.cjs) */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');

test('ColdDesk posts to the game from a thread set to the game\'s desktop',()=>{
 const desk=fs.readFileSync(path.join(__dirname,'..','native','ColdDesk.cs'),'utf8');
 for(const fn of ['Key','Move','Click','Activate'])assert.match(desk,new RegExp('static void '+fn+'\\([^)]*\\)\\{if\\(GameWin==IntPtr\\.Zero\\)return;OnDesk\\('),fn+' goes through the desktop thread');
 for(const fn of ['AnswerDialog','DeclineDialog','ReadGameDialog'])assert.match(desk,new RegExp('static void '+fn+'\\([^)]*\\)\\{OnDesk\\('),fn+' goes through the desktop thread');
 if(process.platform!=='win32')return;
 const compiler=path.join(process.env.WINDIR||'C:/Windows','Microsoft.NET/Framework64/v4.0.30319/csc.exe');
 const r=spawnSync(process.execPath,[path.join(__dirname,'helpers','cold-desk-post-selftest.cjs'),compiler],{windowsHide:true,encoding:'utf8',timeout:180000});
 assert.equal(r.status,0,[r.error?.message,r.signal,r.stdout,r.stderr].filter(Boolean).join('\n'));
 assert.match(r.stdout,/click, key and activation reach a game window on another desktop: pass/);});
