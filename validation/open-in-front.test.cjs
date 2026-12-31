// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31: with MeguLit as administrator, 「打开所在目录」 opened the folder behind MeguLit's window (seen in a VM, 4 of 4 times).
   Only the program in front may hand the front on, and that is the desktop host: every request that opens something through
   core/explorer.cjs after a click has to be one the host hands the front on for. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

/* not a click on a button that opens something: launch hands the front on itself; the deck import runs from a timer
   while the reader is in another program, which must keep the front */
const OTHERWISE=new Set(['launch','grammar_bluebook_import']);
/* requests whose code is not on the line of their name in services/bridge.cjs */
const ELSEWHERE=['engine_wiki_open','jp_import_reveal','jp_restore_steam','library_open_directory','logs_export_reveal','novel_download_settings','novel_reveal_file','remote_game_open_directory','seed_producer_open'];

function opening(){
 const found=new Set(ELSEWHERE);let action='';
 for(const line of read('services/bridge.cjs').split('\n')){
  const name=/^\s*case '(\w+)'/.exec(line);if(name)action=name[1];
  if(/core\/explorer\.cjs'\)/.test(line)&&action&&!OTHERWISE.has(action))found.add(action);
 }
 return found;
}

test('whatever a button opens may come in front of MeguLit',()=>{
 const host=read('desktop/src/main.rs'),front=read('desktop/src/game_front.rs');
 assert.match(host,/if game_start \|\| game_front::opens\(&request\) \{ game_front::allow\(\); \}[\s\S]*?run_service\(root, request\)/,'before the service is asked');
 const listed=/pub fn opens\([\s\S]*?\n\}/.exec(front)?.[0]||'';
 const actions=opening();
 for(const known of ['open_source','cn_guide_fix','diagnostics_reveal','charts_open','daily_open'])assert.ok(actions.has(known),known+' found in the service');
 assert.deepEqual([...actions].filter(action=>!listed.includes('"'+action+'"')),[]);
});
