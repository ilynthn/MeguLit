// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Sites, load } = require('../services/remote-games/sites.cjs');
const { parse } = require('../services/remote-games/release-name.cjs');
const { startWeb, startEdge } = require('./library-views-perf.cjs');

const LONG = '[MAGES.×Nitroplus][20100826]STEINS;GATE[v2002][Windows][KFC特创组×无节操汉化组&V1.1＋修正][20120614][CHS].rar';
const files = [
  { name:LONG, direct:true, url:'https://example.invalid/1.7z' },
  { name:'短い作品', url:'https://example.invalid/2' },
  { name:'夜の物語', url:'https://example.invalid/3' },
  { name:LONG.replace('STEINS;GATE', 'STEINS;GATE 0') + ' — ' + 'X'.repeat(70), url:'https://example.invalid/4' }
].map((item, i) => i === 0 || i === 3 ? { ...item, release:parse(item.name) } : item);
const edgePaths = ['ProgramFiles(x86)','ProgramFiles'].map(key => process.env[key] && path.join(process.env[key],'Microsoft','Edge','Application','msedge.exe'));
const hasEdge = [process.env.MEGULIT_EDGE, ...edgePaths].some(p => p && fs.existsSync(p));

async function page(t, styles) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-download-feedback-'));
  let edge, web;
  t.after(async () => { await edge?.stop(); web?.close(); await fs.promises.rm(root, { recursive:true,force:true,maxRetries:10,retryDelay:100 }); });
  web = await startWeb();
  edge = await startEdge(path.join(root, 'edge'));
  await edge.send('Emulation.setDeviceMetricsOverride', { width:1920,height:1080,deviceScaleFactor:1,mobile:false });
  await edge.send('Page.navigate', { url:'http://127.0.0.1:' + web.address().port + '/remote-games.js' });
  await edge.evaluate('('+ (async hrefs => {
    while (!document.head) await new Promise(resolve=>setTimeout(resolve,10));
    for (const href of hrefs) {
      const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href;
      await new Promise((resolve, reject) => { link.onload = resolve; link.onerror = reject; document.head.append(link); });
    }
  }).toString() + ')(' + JSON.stringify(styles) + ')');
  return (fn, data) => edge.evaluate('(' + fn.toString() + ')(' + JSON.stringify(data) + ')');
}

test('A29: native-only work targets resolve an in-app route without opening a website', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-native-site-'));
  t.after(() => fs.rmSync(root, { recursive:true,force:true }));
  const pages = [];
  const sites = new Sites(root, { open:url => pages.push(url) });
  await assert.rejects(sites.page('https://www.board-c.invalid/galgame/8', { nativeOnly:true }), /HOSTED_CONSENT/);
  sites.consent(true);
  assert.equal((await sites.page('https://www.board-c.invalid/galgame/8', { nativeOnly:true })).route.path, '/8');
  await assert.rejects(sites.page('https://www.board-c.invalid/topic/8', { nativeOnly:true }), /HOSTED_SITEINDEX/);
  assert.deepEqual(pages, []);
  await sites.page('https://www.board-c.invalid/topic/8');
  assert.deepEqual(pages, ['https://www.board-c.invalid/topic/8'], 'the explicit website command still works');
});

test('A25: grouped download rows show the parsed local tags, not guesses', { skip:!hasEdge }, async t => {
  const evaluate = await page(t, ['/remote-games.css', '/remote-aggregate.css']);
  const tags = await evaluate(async items => {
    const { siteResults } = await import('/remote-aggregate.js');
    const box = document.createElement('div'); box.className = 'lo-panel'; document.body.append(box);
    const host = document.createElement('div'); box.append(host);
    siteResults(host, { locale:'zh', query:()=>'', onChoose:()=>{} }).add([{ name:'Source', items }]);
    return [...host.querySelectorAll('.ag-body > .ag-items .ag-item')].map(row => [...row.querySelectorAll('.ag-label')].map(tag => tag.textContent));
  }, files);
  assert.deepEqual(tags, [['熟肉','2010','Windows','v1.1'],[],[]], 'the parsed release chips appear even in site-group view');
});

test('A29: the site list shows names first; preconfigured native entries stay in the download browser', { skip:!hasEdge }, async t => {
  const evaluate = await page(t, ['/app.css','/remote-connections.css','/remote-games.css']);
  const actual = await evaluate(async sites => {
    const { openRemoteGames } = await import('/remote-games.js');
    const calls = [], libs = [];
    const api = async (_action, r) => {
      calls.push([r.operation,r.name]);
      if (r.operation === 'groups') return {groups:['games']};
      if (r.operation === 'list') return {libraries:libs};
      if (r.operation === 'sites') return {sites,accepted:true};
      if (r.operation === 'state') return {jobs:[],destination:'Games'};
      if (r.operation === 'save') { libs.push({id:'l',name:r.name,protocol:'site-index'}); return libs[0]; }
      if (r.operation === 'browse') return {items:[],cursor:null};
      if (r.operation === 'site_open') return {opened:true};
    };
    const dialog = await openRemoteGames({api,locale:'zh',invoke:async()=>{}});
    const wait = async selector => {
      for (let i=0;i<150;i++) { const item=dialog.querySelector(selector); if(item) return item; await new Promise(resolve=>setTimeout(resolve,10)); }
      throw Error('button not shown: '+selector);
    };
    const native = await wait('.rg-site[data-site=files-a]');
    const other = await wait('.rg-site[data-site="review-r"]');
    const visible = [native.textContent, native.nextElementSibling.textContent];
    other.click();
    await new Promise(resolve=>setTimeout(resolve,50));
    const webWasOpened = calls.some(([op]) => op === 'site_open');
    const matches = getComputedStyle(native).fontFamily;
    native.click();
    await wait('.rg-source[data-source=l]');
    dialog.close();
    return {visible,webWasOpened,saves:calls.filter(([op]) => op === 'save'),font:matches};
  }, load().map(s=>({...s,connect:s.id==='files-a'})));
  assert.deepEqual(actual.visible,['甲站','files-a.invalid']);
  assert.equal(actual.webWasOpened,false);
  assert.deepEqual(actual.saves,[['save','files-a.invalid']]);
  assert.match(actual.font,/Segoe UI|sans-serif/i);
});

test('A32: all locales show a human download error instead of HOSTED_NETWORK or raw exception details', { skip:!hasEdge }, async t => {
  const evaluate = await page(t, []);
  const out = await evaluate(async () => {
    const { openResult } = await import('/remote-aggregate.js');
    const out = [];
    for (const locale of ['zh','en','ja']) {
      const line = document.createElement('p'); document.body.append(line);
      for(const item of [{name:'A',libraryId:'l',path:'/a.zip'}, {name:'A',url:'https://example.invalid/a'}, {name:'A',url:'https://example.invalid/a.zip',direct:true}]) {
        await openResult(item,{ api:async()=>{throw Error('HOSTED_NETWORK');},locale,askConsent:()=>true,line });
        out.push(line.textContent);
      }
    }
    return out;
  });
  assert.deepEqual(out, ['连不上服务器','连不上服务器','连不上服务器','Cannot reach the server','Cannot reach the server','Cannot reach the server',
    'サーバーに接続できません','サーバーに接続できません','サーバーに接続できません']);
});

test('A33: expanding a site shows the full text of both the first rows and the ones in the drawer', { skip:!hasEdge }, async t => {
  const evaluate = await page(t, ['/app.css','/remote-games.css','/remote-aggregate.css']);
  const observed = await evaluate(async items => {
    const { siteResults } = await import('/remote-aggregate.js');
    const dialog = document.createElement('dialog'); dialog.className = 'remote-games-dialog';
    dialog.style.width = '620px'; document.body.append(dialog); dialog.showModal();
    const host = document.createElement('div'); dialog.append(host);
    siteResults(host, { locale:'zh',query:()=>'',onChoose:()=>{} }).add([{ name:'Source',items }]);
    host.querySelector('.ag-groups').style.gridTemplateColumns = '280px';
    const names = [...host.querySelectorAll('.ag-name')];
    const clipped = n => {
      const r = document.createRange(); r.selectNodeContents(n);
      const box = n.getBoundingClientRect(), viewport = n.closest('.ag-body').getBoundingClientRect();
      return n.scrollWidth > n.clientWidth + 1 || [...r.getClientRects()].some(c => c.right > Math.min(box.right,viewport.right) + 1 || c.bottom > box.bottom + 1);
    };
    const before = clipped(names[0]);
    const more = host.querySelector('.ag-more'); more.click();
    await new Promise(resolve=>setTimeout(resolve,350));
    const later = [names[0],names[3]].map(clipped);
    const text = [names[0],names[3]].map(n=>n.textContent);
    more.click();
    const after = clipped(names[0]);
    dialog.close();
    return {before,later,after,text};
  }, files);
  assert.deepEqual(observed, { before:true, later:[false,false], after:true, text:[files[0].name,files[3].name] });
});

test('A30: an unavailable game can be located or searched for again without attempting to launch', { skip:!hasEdge }, async t => {
  const evaluate = await page(t, ['/app.css','/detail-head.css','/remote-games.css','/remote-aggregate.css']);
  const data = await evaluate(async () => {
    const { renderGamePage } = await import('/game-detail.js');
    const { openRemoteGames } = await import('/remote-games.js');
    const main = document.createElement('main'); main.className = 'lm-detail'; document.body.append(main);
    const game = {id:'a',title:'星の旅路',available:false,engine:'KiriKiri',readingSeconds:0,characters:0};
    const gameData = { game,info:{names:[]},counts:{sessions:0},sessions:[],words:[],sentences:[] };
    const calls = [], edited = [], played = [];
    const api = async (a,r) => {
      if (a === 'game_detail' || a === 'game_enrich') return gameData;
      if (a === 'remote_game_library') {
        if (r.operation === 'aggregate_search') { calls.push(r.query); return { groups:[],done:true,meta:{total:0} }; }
        if (r.operation === 'list') return { libraries:[] };
        if (r.operation === 'state') return { jobs:[],destination:'Games' };
        if (r.operation === 'sites') return { sites:[],accepted:true };
      }
      return {};
    };
    const invoke = async()=>{}, stop = await renderGamePage({main,id:'a',tab:'sessions',api,invoke,locale:'zh',text:{},esc:String,icon:()=>'',number:String,
      cover:()=>'',duration:String,isCurrent:()=>true,onLaunch:id=>played.push(id),onEdit:id=>edited.push(id),
      onRedownload:aggregateQuery=>openRemoteGames({api,invoke,locale:'zh',aggregateQuery})});
    const locate = main.querySelector('[data-relocate]'), retry = locate.closest('.dh-primary-group').nextElementSibling;
    const label = retry?.textContent.trim();
    locate.click();
    if (label === '重新下载') retry.click();
    for(let i=0;i<100&&!calls.length&&label==='重新下载';i++) await new Promise(resolve=>setTimeout(resolve,10));
    const search = document.querySelector('dialog[open] .ag-search input')?.value;
    document.querySelector('dialog[open]')?.close();
    stop();
    return { label,edited,played,calls,search };
  });
  assert.deepEqual(data, {label:'重新下载',edited:['a'],played:[],calls:['星の旅路'],search:'星の旅路'});
});

test('A31: home download links stay above the tilted cards and remain clickable', { skip:!hasEdge }, async t => {
  const evaluate = await page(t, ['/app.css','/detail-head.css','/home-discover.css']);
  const result = await evaluate(async () => {
    const { renderHomeDiscover } = await import('/home-discover.js');
    const main = document.createElement('main'); main.style.cssText = 'position:relative;height:900px;overflow:auto'; document.body.append(main);
    const title = '星の旅路', name = title + '（日文版）';
    const shot = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const work = {vndb:'v77',title,latin:title,zh:'',genres:[],themes:[],shots:[{url:shot,thumb:shot}]};
    const operations = [];
    const api = async (action, r) => {
      if (action === 'home_feed') return {hot:[work]};
      if (action === 'home_image') return shot;
      if (action !== 'remote_game_library') return {};
      operations.push([r.operation, r.nativeOnly ?? null]);
      if (r.operation === 'sites') return {accepted:true};
      if (r.operation === 'aggregate_search') return {done:true,groups:[{name:'Source',items:[{name,url:'https://example.invalid/a'}]}],meta:{total:1,completed:1}};
      if (r.operation === 'site_page') throw Error('HOSTED_SITEINDEX');
      return {};
    };
    const until = async f => { for(let i=0;i<200;i++){ const v=f(); if(v)return v;await new Promise(resolve=>setTimeout(resolve,10)); } throw Error('home element not visible'); };
    const stop = renderHomeDiscover(main,{ model:{games:[],preferences:{}},api,invoke:async()=>{},locale:'zh',esc:String,onLaunch:()=>{},onDetail:()=>{} });
    const anchor = await until(() => main.querySelector('.hd-item [data-get]'));
    anchor.scrollIntoView({block:'center'});
    await new Promise(resolve=>requestAnimationFrame(resolve));
    anchor.click();
    const target = await until(() => main.querySelector('.hd-pop .hd-src'));
    await new Promise(resolve=>setTimeout(resolve,250));
    const bounds = target.getBoundingClientRect();
    const card = document.createElement('div'); card.className = 'hc-card is-info'; card.style.cssText = 'position:fixed;left:'+bounds.left+'px;top:'+bounds.top+'px;width:'+bounds.width+'px;height:'+bounds.height+'px;transform:translateZ(1px);z-index:120';
    main.querySelector('.hd').append(card);
    const hit = document.elementFromPoint(bounds.left+bounds.width/2,bounds.top+bounds.height/2);
    const visible = hit?.closest('.hd-src') === target, action = target.querySelector('em').textContent;
    hit?.click();
    if (visible) await until(() => operations.some(([op]) => op === 'site_page'));
    const call = operations.find(([op]) => op === 'site_page') || null;
    const status = target.closest('.hd-pop').querySelector('.hd-pop-line').textContent;
    const popup = getComputedStyle(target.closest('.hd-pop')).display;
    stop();
    return {visible,action,call,status,hit:hit?.outerHTML.slice(0,140),bounds:[bounds.x,bounds.y,bounds.width,bounds.height],popup,win:[innerWidth,innerHeight]};
  });
  const {visible,action,call,status}=result;
  assert.deepEqual({visible,action,call,status},{visible:true,action:'查看文件',call:['site_page',true],status:'这个来源暂不支持站内下载'},JSON.stringify(result));
});

test('正版商店与个人索引并存时，各自使用对应的打开方式', {skip:!hasEdge},async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'mixed-sites-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const {RemoteGames}=require('../services/remote-games/index.cjs');
  const app=new RemoteGames(root);
  const stores=require('../services/remote-games/download-sites.json').sites;
  const native=load().find(s=>require('../services/remote-connections.cjs').siteSupported(s.url));
  app.sites.visible=()=>stores;
  await app.handle({operation:'sites_consent',accepted:true});
  const defaults=await app.handle({operation:'sites'});
  app.sites.visible=()=>[...stores,native];
  const state=await app.handle({operation:'sites'});
  assert.equal(state.storefronts,false);
  const evaluate=await page(t,['/app.css','/remote-connections.css','/remote-games.css']);
  const actions=state=>evaluate(async state=>{
    const { openRemoteGames }=await import('/remote-games.js');
    const calls=[];
    const api=async (_,r)=>{
      if(r.operation==='groups') return {groups:['games']};
      if(r.operation==='list') return {libraries:[]};
      if(r.operation==='sites') return state;
      if(r.operation==='state') return {jobs:[],destination:'Games'};
      calls.push(r.operation==='save'?[r.operation,r.protocol,r.name]:[r.operation,r.site,r.host]);
      return {};
    };
    const dialog=await openRemoteGames({api,locale:'zh',invoke:async()=>{}});
    for(const item of state.sites) dialog.querySelector('[data-pane=empty] .rg-site[data-site='+item.id+']').click();
    dialog.close();
    return calls;
  },state);
  const expected=stores.map(s=>['site_open',s.id,s.hosts[0]]);
  assert.deepEqual(expected.map(e=>e[2]),['store.steampowered.com','www.dlsite.com','dlsoft.dmm.co.jp','www.gog.com']);
  assert.deepEqual(await actions(defaults),expected);
  assert.deepEqual(await actions(state),[...expected,['save','site-index',native.hosts[0]]]);
  app.sites.visible=()=>[{...stores[0],hosts:['other.invalid']}];
  assert.deepEqual(await actions(await app.handle({operation:'sites'})),[],'同名的其他地址不当作官方商店');
});

test('撤回授权后，已保存的个人连接在重新搜索前先请求确认', {skip:!hasEdge},async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'saved-search-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const {RemoteGames}=require('../services/remote-games/index.cjs');
  const app=new RemoteGames(root,{crypt:()=> 'fixture'});
  app.sources={...app.sources,search:''};
  await app.handle({operation:'sites_consent',accepted:true});
  await app.handle({operation:'save',protocol:'searchgal',address:'https://catalog.invalid/'});
  await app.handle({operation:'sites_consent',accepted:false});
  const evaluate=await page(t,['/app.css','/remote-connections.css','/remote-games.css']);
  const result=await evaluate(async ({sites,list})=>{
    const {openRemoteGames}=await import('/remote-games.js');
    const calls=[];
    const api=async (_,r)=>{
      if(r.operation==='sites')return sites;
      if(r.operation==='list')return list;
      if(r.operation==='state')return {jobs:[],destination:'Games'};
      if(r.operation==='groups')return {groups:['games']};
      calls.push(r.operation);
      return {done:true,groups:[]};
    };
    const dialog=await openRemoteGames({api,locale:'zh',invoke:async()=>{},aggregateQuery:'Example'});
    const consent=document.querySelector('.rg-consent[open]'), before=calls.slice();
    consent?.querySelector('[data-consent-accept]').click();
    for(let i=0;consent&&i<100&&!calls.includes('aggregate_search');i++)await new Promise(resolve=>setTimeout(resolve,10));
    dialog.close();
    return {shown:!!consent,before,calls};
  },{sites:await app.handle({operation:'sites'}),list:await app.handle({operation:'list'})});
  assert.deepEqual(result,{shown:true,before:[],calls:['sites_consent','aggregate_search']});
});
