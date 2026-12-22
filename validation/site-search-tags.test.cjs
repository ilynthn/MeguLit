// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 2026-12-14 搜索结果显示站点自带的标签: a row from a download site shows what the site itself says about it. shinnku: the name its
   root page gives the section the file is in (前win汉化, 新win汉化, 生肉硬盘集合…), and from that name raw (生肉) or translated (熟肉).
   moyu: the language and type fields of its search API. Nothing is guessed: a section the page does not name has no tag. */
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

test('shinnku rows carry the name of the section the site files them under, and raw or translated from that name', async t => {
  const root = temp(t), calls = [];
  const s = new RemoteGames(root,{ crypt,open:(cfg,signal) => provider(cfg,signal,{ request:async url => {
    calls.push(String(url));
    return { bytes:fixture(String(url).includes('/search?') ? 'shinnku-tagged-results.html' : 'shinnku-sections.html') };
  } }) });
  s.sites = { accepted:() => true };
  const { id:libraryId } = connections.save(root,{ protocol:'site-index',address:'https://www.files-a.invalid/' },crypt);
  const { items } = await s.handle({ operation:'browse',libraryId,query:'沙耶' });
  const tags = Object.fromEntries(items.map(i => [i.path.split('/').slice(1,-1).join('/'),i.tags]));
  assert.deepEqual(tags['shinnku/zd/0001-0500'],[{ kind:'translated' },{ text:'新win汉化' }]);
  assert.deepEqual(tags['galgame0/5/2017年4月'],[{ kind:'raw' },{ text:'生肉硬盘集合' }],'markup inside the link text is not part of the name');
  assert.deepEqual(tags['shinnku/0/win'],[{ kind:'translated' },{ text:'前win汉化' }]);
  assert.deepEqual(tags['shinnku/0/apk'],[{ text:'apk集合' }],'a section name that says neither raw nor translated is only a name');
  assert.equal(tags['shinnku/0/tools'],undefined,'a section the page does not name has no tag');
  /* the names are read once, not on every search */
  await s.handle({ operation:'browse',libraryId,query:'沙耶' });
  assert.equal(calls.filter(u => u === 'https://www.files-a.invalid/files').length,1);
  assert.equal(calls.filter(u => u.includes('/search?')).length,2);
  /* the download panel's search reads the language from the same tags, not from the folder names */
  const batch = await s.handle({ operation:'search',query:'沙耶' });
  const language = Object.fromEntries(batch.items.map(i => [i.path.split('/').slice(1,4).join('/'),i.language]));
  assert.equal(language['galgame0/5/2017年4月'],'ja'); assert.equal(language['shinnku/zd/0001-0500'],'zh'); assert.equal(language['shinnku/0/win'],'zh');
  assert.equal(language['shinnku/0/apk'],null); assert.equal(language['shinnku/0/tools'],null);
  assert.deepEqual(batch.items.find(i => i.path.startsWith('/galgame0/')).tags,[{ kind:'raw' },{ text:'生肉硬盘集合' }]);
});

test('moyu rows carry its own language and type fields; values the window has no words for are left out', async t => {
  const root = temp(t);
  const search = JSON.parse(fixture('moyu-search.json'));
  search.data.items[0].type = ['manual','other','brand-new'];
  search.data.items[0].language = ['zh-Hans','other'];
  const s = new RemoteGames(root,{ crypt,open:(cfg,signal) => provider(cfg,signal,{ request:async url => {
    const u = new URL(url);
    return { bytes:u.pathname === '/' ? fixture('moyu-home.html') : Buffer.from(JSON.stringify(search)) };
  } }) });
  s.sites = { accepted:() => true };
  const { id:libraryId } = connections.save(root,{ protocol:'site-index',address:'https://files-d.invalid/' },crypt);
  const expected = [{ group:'language',code:'zh-Hans',kind:'translated' },{ group:'type',code:'manual' }];
  const { items } = await s.handle({ operation:'browse',libraryId,query:'心跳文学部' });
  assert.deepEqual(items[0].tags,expected);
  assert.deepEqual((await s.handle({ operation:'search',query:'心跳文学部' })).items[0].tags,expected);
  /* the homepage listing has no such fields: no tags */
  assert.equal((await s.handle({ operation:'browse',libraryId })).items[0].tags,undefined);
});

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
      { path:'/shinnku/zd/0001-0500/沙耶の唄.rar',name:'沙耶の唄.rar',dir:false,size:312644578,modified:1734919427493,kind:'archive',tags:[{ kind:'translated' },{ text:'新win汉化' }] },
      { path:'/galgame0/5/沙耶の唄 (files).rar',name:'沙耶の唄 (files).rar',dir:false,size:687098923,modified:1740729508038,kind:'archive',tags:[{ kind:'raw' },{ text:'生肉硬盘集合' }] },
      { path:'/patch/6512',name:'沙耶の唄 人工汉化补丁',dir:true,size:null,modified:null,kind:'folder',tags:[{ group:'language',code:'ja',kind:'raw' },{ group:'type',code:'manual' },{ group:'type',code:'brand-new' }] },
      { path:'/shinnku/0/tools/沙耶工具.zip',name:'沙耶工具.zip',dir:false,size:1,modified:null,kind:'archive' }];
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
        title:lis[1].querySelector('.rg-tag[data-kind=raw]').title, oneLine:lis.slice(0,2).every(li => li.querySelector('.rg-tags').getBoundingClientRect().height < 30) };
      d.querySelector('[data-close]').click();
    }
    return JSON.stringify(out);
  })()`));
  const words = { zh:['熟肉','生肉','日文','人工翻译','站点标签'], en:['Translated','Raw','Japanese','Human translation','Site tags'], ja:['翻訳版','日本語版','日本語','人力翻訳','サイトのタグ'] };
  for (const [locale,[translated,raw,japanese,manual,label]] of Object.entries(words)) {
    const [zd,galgame,patch,tools] = out[locale].rows;
    assert.deepEqual(zd.map(p => p.slice(0,2)),[[translated,'translated'],['新win汉化','']],locale);
    assert.deepEqual(galgame.map(p => p.slice(0,2)),[[raw,'raw'],['生肉硬盘集合','']],locale);
    assert.deepEqual(patch.map(p => p.slice(0,2)),[[japanese,'raw'],[manual,'']],locale + ': a type with no words is left out');
    assert.deepEqual(tools,[],locale + ': an untagged row has no capsules');
    assert.notEqual(zd[0][2],galgame[0][2],locale + ': raw and translated have different colours');
    assert.notEqual(zd[0][2],zd[1][2],locale + ': the kind stands out from the plain site name');
    assert.equal(out[locale].label,label); assert.ok(out[locale].title,locale); assert.ok(out[locale].oneLine,locale);
  }
});
