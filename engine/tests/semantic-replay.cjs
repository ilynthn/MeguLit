// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {profileFor}=require('../../core/profiles/index.cjs');
const {HookNative}=require('../../core/hook-native.cjs');
const {bind}=require('../../services/script-model.cjs');
const {executable}=require('../../services/original-engines/rust-reader.cjs');

module.exports=async function replay(engine,run) {
  const profile=profileFor({engine});
  assert.equal(profile.source.scriptSemantics,true);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),engine+'-model-'));
  try {
    const native=path.join(root,'native'), game=path.join(root,'trial'), exe=path.join(game,'game.exe');
    fs.mkdirSync(native);fs.mkdirSync(game);fs.copyFileSync(process.env.TEST_ENGINE,executable(root));
    const hook=new HookNative({native,hook:root,logs:root},()=>{},()=>{});
    clearInterval(hook.timer);hook.trace=()=>{};
    async function refresh(seed) {
      const selected=seed?profileFor({engine,exe,exeSha256:seed.builds[0],prints:seed.prints}):profile;
      if(seed)assert.equal(selected.gameKey,seed.slug);
      await bind(hook,root,exe,selected,true);
    }
    await run({game,hook,refresh});
  }finally{fs.rmSync(root,{recursive:true,force:true});}
};
