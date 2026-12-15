// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const profiles = require('../core/profiles/index.cjs');
const prints = require('../core/game-print.cjs');
const cn = require('../The Seed/nscripter/tsukihime-v1-4/game.json');
const shared = {engine:'nscripter',exe:'Tsukihime.exe',exeSha256:cn.builds[0],vndb:'v7'};

test('月姫（月姬）两版汉化窗口与月箱日版分别取得各自的语言和差分', () => {
  const older = profiles.profileFor({...shared,title:'月姫(￣▽￣)'});
  const newer = profiles.profileFor({...shared,title:'月姫(-ω-)'});
  const jp = profiles.profileFor({engine:'nscripter',vndb:'v7',exe:'月姫.exe',
    exeSha256:'deac6aa9c2e000d6858af1ee2344853241a6c3fb8d2d27e8c7fd037e4f526183'});
  assert.deepEqual([older.gameKey,newer.gameKey,jp.gameKey],
    ['tsukihime-v1-4','tsukihime-v1-6','tsukihime-tsukibako']);
  assert.deepEqual([older.sourceLangs,newer.sourceLangs,jp.sourceLangs],[['zh-Hans'],['zh-Hans'],['ja']]);
  assert.equal(jp.lang.ja.annotation,'ruby');
  for (const profile of [older,newer,jp]) {
    assert.equal(profile.seedStatus,'skeleton');
    assert.equal(profile.source.scriptSemantics,true);
    assert.equal(profile.draw.nscripterBody,false);
  }
});

test('共用程序和封包时以当前脚本选择游戏差分，换脚本不沿用旧结果', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'script-variants-'));
  const old = process.env.MEGULIT_SEED_DIR;
  t.after(() => {
    if (old === undefined) delete process.env.MEGULIT_SEED_DIR;
    else process.env.MEGULIT_SEED_DIR = old;
    profiles.reload();
    fs.rmSync(root,{recursive:true,force:true});
  });
  const exe = path.join(root,'story.exe'), script = path.join(root,'0.txt');
  fs.writeFileSync(exe,'test executable');
  fs.writeFileSync(path.join(root,'arc.nsa'),Buffer.alloc(1<<20));
  const {exe:sha,pack} = prints.prints(exe);
  const seedDir = process.env.MEGULIT_SEED_DIR = path.join(root,'seeds');
  const source = n => '*define\ngame\n*start\n`edition '+n+'@\n';
  for (const n of [1,2]) {
    const slug = 'edition-'+n, dir = path.join(seedDir,'nscripter',slug);
    fs.mkdirSync(path.join(dir,'versions'),{recursive:true});
    fs.writeFileSync(script,source(n));
    const data = prints.dataPrint(root,['nscripter']);
    const doc = {schema:'megulit.game-diff',version:1,source:'official',engine:'nscripter',issuedAt:'',rev:1};
    if (n === 1) fs.writeFileSync(path.join(dir,'versions',sha+'.json'),JSON.stringify({
      ...doc,layer:'version',exe:'story.exe',key:sha,prints:{exe:sha},settings:{}
    }));
    fs.writeFileSync(path.join(dir,'game.json'),JSON.stringify({
      ...doc,layer:'game',key:pack,slug,mode:'hide',status:'skeleton',builds:[sha],prints:{pack,script:String(n).repeat(64)},
      match:{exe:['story.exe'],titles:[slug]},ext:{versionPrints:{[sha]:{data}}},settings:{page:{holdMs:1000*n}}
    }));
  }
  profiles.reload();
  assert.deepEqual(require('../core/profiles/seed.cjs').seeds().errors,[]);
  const input = {engine:'nscripter',exe,exeSha256:sha,title:'edition-1'};
  assert.equal(profiles.profileFor({...input,prints:{script:'1'.repeat(64)}}).page.holdMs,1000);
  assert.equal(profiles.profileFor(input).page.holdMs,2000);
  assert.equal(profiles.profileFor({...input,exeSha256:''}).page.holdMs,2000);
  fs.writeFileSync(script,source(1));
  assert.equal(profiles.profileFor({...input,title:'edition-2'}).page.holdMs,1000);
  fs.unlinkSync(script);
  assert.equal(profiles.profileFor({...input,title:'edition-2'}).page.holdMs,2000);
});
