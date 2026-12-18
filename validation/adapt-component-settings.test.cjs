// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {startWeb,startEdge} = require('./library-views-perf.cjs');
const available = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)','ProgramFiles'].map(key =>
  path.join(process.env[key] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));

test('online settings displays the applied work, version and source, and can disable it in all three languages',
 {skip:!available}, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'component-settings-'));
  process.env.MEGULIT_ROOT = root;
  process.env.MEGULIT_WORK = root;
  process.env.MEGULIT_RELAY_BASE = 'off';
  let server, browser;
  t.after(async () => {
    await browser?.stop();
    server?.close();
    await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});
  });
  const settings = new (require('../services/settings.cjs').Settings)(root).get();
  server = await startWeb();
  browser = await startEdge(path.join(root,'edge'));
  await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/settings.js'});
  const results = await browser.evaluate(`(async () => {
    const {renderSettings} = await import('/settings.js'), results = [];
    for (const locale of ['zh','en','ja']) {
      const main = document.createElement('main'); document.body.replaceChildren(main);
      const changes = [], channel = [], pack = {engine:'kirikiri', version:'7', work:{title:'テスト作品',vndb:'v123'}, source:'official', state:'applied'};
      const api = async (name,req) => {
        if (name === 'settings_get') return ${JSON.stringify(settings)};
        if (name === 'adapter_components_status') return [pack];
        if (name === 'adapter_component_enable') { changes.push(req); pack.state = req.enabled ? 'ready' : 'disabled'; }
        if (name === 'adapter_components_channel') { channel.push(req); return {test:req.test === true}; }
        return {};
      };
      await renderSettings({main,section:'online',api,locale,esc:String,toast:()=>{},heading:()=>'<div class="page-tools"></div>',isCurrent:()=>true,
        text:{settings:'Settings',serviceFailed:'Service failed'},onSaved:async()=>{}});
      const panel = main.querySelector('[data-adapt-components]');
      if (!panel) throw Error('Online settings is missing the adaptation components panel');
      const before = panel.innerText;
      await new Promise(r => setTimeout(r, 0));
      const early = panel.querySelector('[data-adapt-early]');
      const joinedBefore = early.checked, enabledBefore = !early.disabled;
      early.checked = true; early.dispatchEvent(new Event('change'));
      await new Promise(r => setTimeout(r, 0));
      await panel.querySelector('button').onclick();
      const after = panel.innerText;
      await panel.querySelector('button').onclick();
      results.push({before,after,changes,channel,joinedBefore,enabledBefore});
    }
    return results;
  })()`);
  for (const [index,{before,after,changes,channel,joinedBefore,enabledBefore}] of results.entries()) {
    for (const word of ['テスト作品','v123','kirikiri','v7',['官方镜像','official mirror','公式ミラー'][index],
      ['已应用','Applied','適用済み'][index],['抢先收适配更新','Early adaptation updates','適応アップデートを先行受信'][index]]) assert.ok(before.includes(word), before);
    assert.equal(joinedBefore,false);assert.equal(enabledBefore,true);
    assert.deepEqual(channel,[{},{test:true}],'the switch reads the current choice, then joins the test group');
    assert.ok(after.includes(['已停用','Disabled','無効'][index]), after);
    assert.deepEqual(changes,[false,true].map(enabled=>({engine:'kirikiri',vndb:'v123',enabled})));
  }
 });
