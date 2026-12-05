// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {macros, talkLua, ini} = require('./helpers/artemis-window-fixture.cjs');
const {pf8} = require('../core/artemis-language.cjs')._internal;
const original = require('../services/original-text.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');
const {findBrowser} = require('../services/cardinal/cdp.cjs');
const boxes = require('./helpers/script-layout-reader.cjs');

const japanese = ['……まだ何か？','ああ、ロッビィ。','部屋に戻った。'];
const chinese = ['……还有什么事吗？','啊啊，罗比。','回到了房间。'];
function script(lines,options) {
  return [
    '[chara_app_pf place="LEFT" chrdef="M"]',
    '[chara_app_pf place="RIGHT" chrdef="R"]',
    '[speaker_change_pf name="ロベルト" chrdef="R"]',
    '[maintxt_print2 text="'+lines[0]+'"]','[batch_pf]',
    '[speaker_change_pf name="マルコ" chrdef="M"]',
    '[maintxt_print2 text="'+lines[1]+'"]','[batch_pf]',
    '[maintxt_print2 text="'+lines[2]+'"]','[batch_pf]',
    ...options.map(option=>'[menutxt_set text="'+option+'"]'),
  ].join('\n');
}

test('Ricordo restores Japanese and moves both visible languages from Robert’s box to Marco’s', {skip:!findBrowser()}, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'megulit-iet-layout-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,'game'), exe=path.join(dir,'Ricordo.exe');
  fs.mkdirSync(dir);
  fs.writeFileSync(exe,'MZ');
  const entry=(name,text)=>({name,data:Buffer.from(text)});
  fs.writeFileSync(path.join(dir,'root.pfs'),pf8([
    entry('system.ini',ini),entry('system/adv_macro_pf.iet',macros),entry('system/adv_talk_msg.lua',talkLua),
    entry('scenario/100.iet',script(japanese,['こんにちは','さようなら'])),
  ]));
  fs.writeFileSync(path.join(dir,'root.pfs.112'),pf8([entry('scenario/100.iet',script(chinese,['你好','再见']))]));
  assert.equal(original.scanRunning(root,'game',exe).status,'ready');
  const shown=[], translations=new Map();
  let now=100000;
  const host=new HookNative({},event=>{
    if(event.hookSource)shown.push(event);
    if(event.type==='hookPatchTranslation')translations.set(event.japanese,event.chinese);
  },()=>{},()=>now);
  clearInterval(host.timer);
  host.trace=()=>{};
  host.profile=profileFor({engine:'artemis',exe:'Ricordo.exe',exeSha256:'7a33f61c0c102d4c1b934dd0867e5a61199032f29aa32cf8646e89d19c28fd51'});
  host.originalText=original.provider(root,exe,{id:'game'});
  for(const text of chinese){
    now+=2000;
    host.sourcePage({type:'hookSource',sourceName:'EmbedArtemis',text,ietPages:1},'EmbedArtemis');
  }
  assert.deepEqual(shown.map(e=>e.hookSource),japanese);
  const paired=shown.map(e=>translations.get(e.hookSource));
  assert.deepEqual(paired,chinese);
  const actual=await boxes(shown,undefined,paired);
  // The reader's window: Robert's box, Marco's box (240 px to the right), then the default box for the narration.
  assert.deepEqual(actual.map(b=>b.x),[115,355,100]);
  for(const [i,x] of [115,355].entries()){
    const {ja,zh}=actual[i];
    assert.equal(Math.round(ja.left),x,'the Japanese starts at the script’s text origin: '+JSON.stringify({i,ja}));
    // the translation's first glyph has its own side bearing: within 3 px of the Japanese above it
    assert.ok(Math.abs(zh.left-ja.left)<=3,'the translation starts under the Japanese: '+JSON.stringify({i,ja,zh}));
    assert.ok(zh.top>=ja.bottom-1,'the translation is below the Japanese: '+JSON.stringify({i,ja,zh}));
    for(const ink of [ja,zh]){
      assert.ok(ink.left>=x-3 && ink.right<=x+815 && ink.top>=541 && ink.bottom<=720,'inside the game’s text window: '+JSON.stringify({i,ink}));
    }
  }
  // Both languages moved with the box, by the same 240 px.
  assert.equal(Math.round(actual[1].ja.left-actual[0].ja.left),240);
  assert.ok(Math.abs(actual[1].zh.left-actual[0].zh.left-240)<=2,JSON.stringify(actual.map(b=>b.zh.left)));
});
