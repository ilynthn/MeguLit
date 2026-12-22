// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 搜索结果显示入口自带的标签: a row from a list entry shows what the site itself says about it. files-a: the name its
   root page gives the section the file is in (前win汉化, 新win汉化, 日文硬盘集合…), and from that name the Japanese original or the translation.
   files-d: the language and type fields of its search API. Nothing is guessed: a section the page does not name has no tag. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const { provider } = require('../services/remote-games/providers.cjs');
const connections = require('../services/remote-connections.cjs');
const { startWeb, startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE,...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '','Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));
const fixture = name => fs.readFileSync(path.join(__dirname,'fixtures','remote-games',name));
const crypt = (op,x) => op === 'seal' ? Buffer.from(x).toString('base64') : Buffer.from(x,'base64').toString();
const temp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(),'site-tags-')); t.after(() => fs.rmSync(dir,{ recursive:true,force:true })); return dir; };

test('the storage browser shows site tags as capsules in three languages, raw and translated told apart by colour', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'site-tags-ui-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root,{ recursive:true,force:true,maxRetries:10,retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root,'edge'));
  await browser.send('Page.navigate',{ url:'http://127.0.0.1:' + web.address().port + '/remote-games.js' });
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const { openRemoteGames } = await import('/remote-games.js');
    for (const href of ['/controls-b-tokens.css','/remote-connections.css','/remote-games.css']) { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = href; await new Promise(done => { css.onload = css.onerror = done; document.head.append(css); }); }
    const until = async (fn, what) => { for (let i = 0; i < 300; i++) { if (fn()) return; await new Promise(r => setTimeout(r,10)); } throw Error('UI wait timed out: ' + what); };
    const rows = [
      { path:'/files-a/zd/0001-0500/沙耶の唄.rar',name:'沙耶の唄.rar',dir:false,size:312644578,modified:1734919427493,kind:'archive',tags:[{ kind:'translated' },{ text:'新win汉化' }] },
      { path:'/pub0/5/沙耶の唄 (files).rar',name:'沙耶の唄 (files).rar',dir:false,size:687098923,modified:1740729508038,kind:'archive',tags:[{ kind:'original' },{ text:'日文硬盘集合' }] },
      { path:'/patch/6512',name:'沙耶の唄 人工汉化补丁',dir:true,size:null,modified:null,kind:'folder',tags:[{ group:'language',code:'ja',kind:'original' },{ group:'type',code:'manual' },{ group:'type',code:'brand-new' }] },
      { path:'/files-a/0/tools/沙耶工具.zip',name:'沙耶工具.zip',dir:false,size:1,modified:null,kind:'archive' }];
    const out = {};
    for (const locale of ['zh','en','ja']) {
      document.body.replaceChildren();
      const api = async (action,req) => {
        switch (req.operation) {
          case 'groups': return { groups:['games'] };
          case 'list': return { libraries:[{ id:'s1',name:'files-a.invalid',protocol:'site-index' }] };
          case 'state': return { jobs:[],destination:'D:/Games' };
          case 'sites': return { sites:[],accepted:true };
          case 'browse': return req.query ? { items:rows,cursor:null } : { items:[],cursor:null };
        }
        return {};
      };
      const d = await openRemoteGames({ api,locale,invoke:async () => [] });
      await until(() => d.querySelector('[data-source=s1]'),'source');
      d.querySelector('[data-source=s1]').click();
      await until(() => d.dataset.mode === 'browse','browse');
      d.querySelector('input[type=search]').value = '沙耶';
      d.querySelector('form.rg-search').requestSubmit();
      await until(() => d.querySelectorAll('.remote-entries li').length === 4,'rows');
      const lis = [...d.querySelectorAll('.remote-entries li')];
      const pills = li => [...li.querySelectorAll('.rg-tag')].map(p => [p.textContent,p.dataset.kind || '',getComputedStyle(p).color]);
      out[locale] = { rows:lis.map(pills), label:lis[0].querySelector('.rg-tags').getAttribute('aria-label'),
        title:lis[1].querySelector('.rg-tag[data-kind=original]').title, oneLine:lis.slice(0,2).every(li => li.querySelector('.rg-tags').getBoundingClientRect().height < 30) };
      d.querySelector('[data-close]').click();
    }
    return JSON.stringify(out);
  })()`));
  const words = { zh:['中文版','日文原版','日文','人工翻译','入口标签'], en:['Chinese','Japanese original','Japanese','Human translation','Entry tags'], ja:['中国語版','日本語原版','日本語','人力翻訳','入口のタグ'] };
  for (const [locale,[translated,original,japanese,manual,label]] of Object.entries(words)) {
    const [zd,galgame,patch,tools] = out[locale].rows;
    assert.deepEqual(zd.map(p => p.slice(0,2)),[[translated,'translated'],['新win汉化','']],locale);
    assert.deepEqual(galgame.map(p => p.slice(0,2)),[[original,'original'],['日文硬盘集合','']],locale);
    assert.deepEqual(patch.map(p => p.slice(0,2)),[[japanese,'original'],[manual,'']],locale + ': a type with no words is left out');
    assert.deepEqual(tools,[],locale + ': an untagged row has no capsules');
    assert.notEqual(zd[0][2],galgame[0][2],locale + ': the Japanese original and the translation have different colours');
    assert.notEqual(zd[0][2],zd[1][2],locale + ': the kind stands out from the plain site name');
    assert.equal(out[locale].label,label); assert.ok(out[locale].title,locale); assert.ok(out[locale].oneLine,locale);
  }
});
