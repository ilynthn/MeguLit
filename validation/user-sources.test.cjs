// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {RemoteGames}=require('../services/remote-games/index.cjs');
const remote=require('../services/remote-connections.cjs');
const crypt=(op,v)=>Buffer.from(v,op==='seal'?'utf8':'base64').toString(op==='seal'?'base64':'utf8');
function setup(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'own-sites-')), opened=[];
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const start=()=>new RemoteGames(root,{crypt,openSite:url=>opened.push(url)});
  return {start,root,opened};
}
test('新用户只预填正版商店，未配置时搜索不外发',async t=>{
  const {start,root}=setup(t),app=start();
  const initial=await app.handle({operation:'sites'});
  assert.equal(initial.storefronts,true);
  assert.equal(initial.configured,false);
  assert.deepEqual(initial.sites.map(s=>s.id),['steam','dlsite','fanza','gog']);
  await assert.rejects(app.handle({operation:'site_open',site:'steam'}),/HOSTED_CONSENT/);
  assert.equal(require('../services/remote-games/searchgal.json').address,'');
  const own=require('../services/source-config.cjs').read(root);
  assert.deepEqual([own.indexes,own.books,own.rules,own.search],[[],[],{},'']);
  assert.equal(fs.readFileSync(path.join(__dirname,'../services/jp-original-sites.txt'),'utf8').split(/\r?\n/).filter(s=>s.trim()&&!s.startsWith('#')).length,0);
  const page=await app.handle({operation:'aggregate_search',query:'abc'});
  assert.equal(page.done,true);assert.deepEqual(page.groups,[]);assert.equal(page.error,null);
});
test('用户添加的网站跨重启保留，打开需同意，移除后失效',async t=>{
  const {start,opened}=setup(t),app=start();
  const req={operation:'save',protocol:'website',address:'shelf.invalid/path?a=1'};
  for(const address of ['https://user:pwd@shelf.invalid','javascript:alert(1)','file:///a','http://shelf.invalid']){
    await assert.rejects(app.handle({...req,address}),/HOSTED_ADDRESS/);
  }
  const saved=await app.handle(req);
  const next=start(), action={operation:'open_website',libraryId:saved.id};
  assert.deepEqual((await next.handle({operation:'list'})).libraries,[saved]);
  await assert.rejects(next.handle(action),/HOSTED_CONSENT/);
  assert.deepEqual(opened,[]);
  await next.handle({operation:'sites_consent',accepted:true});
  await next.handle({...action,address:'https://other.invalid/'});
  assert.deepEqual(opened,['https://shelf.invalid/path?a=1']);
  await next.handle({operation:'remove',libraryId:saved.id});
  await assert.rejects(next.handle(action),/HOSTED_LIBRARY/);
});
test('手填索引通过原搜索接口返回结果，移除后停止请求',async t=>{
  const {start}=setup(t),app=start(),sent=[];
  t.mock.method(remote,'client',cfg=>({stream:async(url,opts)=>{
    sent.push([url,opts.payload]);return {ok:true,body:[Buffer.from('data: {"total":1}\ndata: {"result":{"name":"A","tags":[],"items":[{"name":"Example","url":"https://shelf.invalid/123"}]},"done":true}\n')]};
  }}));
  const save={operation:'save',protocol:'searchgal',address:'https://catalog.invalid/sub/'};
  await assert.rejects(app.handle(save),/HOSTED_CONSENT/);
  await app.handle({operation:'sites_consent',accepted:true});
  const {id}=await app.handle(save);
  const next=start(),query={operation:'aggregate_search',query:'Example'};
  await next.handle({operation:'sites_consent',accepted:false});
  const state=await next.handle({operation:'sites'});
  assert.equal(state.accepted,false);
  assert.equal(state.configured,true,'撤回同意后仍能识别已保存的连接');
  assert.deepEqual((await next.handle(query)).groups,[]);
  assert.equal(sent.length,0);
  await next.handle({operation:'sites_consent',accepted:true});
  const page=await next.handle(query);
  assert.deepEqual(sent,[['https://catalog.invalid/sub/gal','game=Example']]);
  assert.equal(page.groups[0].items[0].name,'Example');
  await next.handle({operation:'remove',libraryId:id});
  assert.equal((await next.handle({operation:'sites'})).configured,false);
  assert.deepEqual((await next.handle(query)).groups,[]);
  assert.equal(sent.length,1);
});
test('隐藏商店后重启仍生效，未知条目不能改写列表',async t=>{
  const {start}=setup(t),app=start();
  await app.handle({operation:'hide_site',site:'steam'});
  await assert.rejects(app.handle({operation:'hide_site',site:'missing'}),/HOSTED_ADDRESS/);
  assert.deepEqual((await start().handle({operation:'sites'})).sites.map(s=>s.id),['dlsite','fanza','gog']);
});
test('本机配置跨进程加载，错误导入不覆盖原配置',async t=>{
  const {start,root}=setup(t),app=start(),cfg=require('./helpers/reader-sources.json');
  const save=data=>app.handle({operation:'set_sources',text:JSON.stringify(data)});
  const {parse,read}=require('../services/source-config.cjs');
  // the local configuration only addresses what an installed pack describes
  await assert.rejects(save(cfg),/HOSTED_FORMAT/);
  fs.mkdirSync(path.join(root,'data','site-packs'),{recursive:true});
  fs.copyFileSync(path.join(__dirname,'helpers','site-pack.json'),path.join(root,'data','site-packs','test.json'));
  const parsed=parse(cfg,read(root));
  assert.equal(parsed.books[0].name,new URL(cfg.books[0].api).hostname);
  assert.equal(parsed.books.find(row=>row.id==='novelia').name,'MT D');
  await save(cfg);
  await assert.rejects(save({version:1,indexes:[{id:'otoame',hosts:['board-e.invalid'],archivePassword:'x'}]}),/HOSTED_FORMAT/);
  await assert.rejects(save({version:1,token:'example'}),/HOSTED_FORMAT/);
  await assert.rejects(save({version:1,books:[{...cfg.books[0],script:'invalid'}]}),/HOSTED_FORMAT/);
  for(const search of ['javascript:alert(1)','http://catalog.invalid','https://user:pw@catalog.invalid']){
    await assert.rejects(save({version:1,search}),/HOSTED_FORMAT/);
  }
  const child=require('node:child_process').spawnSync(process.execPath,['-e',[
    "const cfg=require('./services/source-config.cjs').current;",
    "const connections=require('./services/remote-connections.cjs');",
    "console.log(JSON.stringify([cfg.books.length, cfg.sites.length, connections.siteSupported('https://www.files-a.invalid/')]))"
  ].join('')],{cwd:path.join(__dirname,'..'),env:{...process.env,MEGULIT_ROOT:root},windowsHide:true,encoding:'utf8'});
  assert.equal(child.status,0,child.stderr);
  assert.deepEqual(JSON.parse(child.stdout),[cfg.books.length,cfg.sites.length,true]);
});

test('已有的可选索引缺少本机配置时保留原地址，可手动打开或移除',async t=>{
  const {start,root,opened}=setup(t);
  const old=require('node:child_process').spawnSync(process.execPath,['-e',[
    "require('./validation/helpers/source-fixture.cjs');",
    "const c=require('./services/remote-connections.cjs');",
    "const saved=c.save(process.env.MEGULIT_ROOT,{protocol:'site-index',address:'https://files-a.invalid/',name:'old'},",
    "(op,v)=>Buffer.from(v,op==='seal'?'utf8':'base64').toString(op==='seal'?'base64':'utf8'));",
    "console.log(saved.id);"
  ].join('')],{cwd:path.join(__dirname,'..'),env:{...process.env,MEGULIT_ROOT:root},windowsHide:true,encoding:'utf8'});
  assert.equal(old.status,0,old.stderr);
  const app=start(),libraryId=old.stdout.trim();
  assert.deepEqual((await app.handle({operation:'list'})).libraries,[{id:libraryId,name:'old',protocol:'website'}]);
  assert.deepEqual((await app.handle({operation:'search',query:'test'})).items,[]);
  await assert.rejects(app.handle({operation:'download',libraryId,path:'/test.zip'}),/HOSTED_ADDRESS/);
  assert.deepEqual(opened,[]);
  await app.handle({operation:'sites_consent',accepted:true});
  await app.handle({operation:'open_website',libraryId});
  assert.deepEqual(opened,['https://files-a.invalid/']);
  await app.handle({operation:'remove',libraryId});
  assert.deepEqual((await app.handle({operation:'list'})).libraries,[]);
});

test('三语入门说明按个人连接和已有译本引导阅读', async () => {
  const { webMessages } = await import('../web/novel-web.js');
  const { topicById, topicText } = await import('../web/tutorial-catalog.js');
  for (const [locale, connection, edition] of [
    ['zh', '个人连接', '配对译文'], ['en', 'personal connection', 'Paired translation'], ['ja', '自分の接続', '対訳']
  ]) {
    const words = webMessages(locale);
    assert.ok(words.sourcesHelp.includes(connection), locale + ' 说明中文来源条件');
    assert.equal(words.from.linovelib, edition);
    assert.equal(words.prefs.linovelib, edition);
    const help = topicText(topicById('add-remote'), locale);
    assert.ok(help.summary.includes(connection), locale + ' 说明使用自己的连接');
    assert.ok(topicText(topicById('no-japanese'), locale).steps.some(s => s.includes('Steam')));
  }
});

test('个人连接的离线示例使用保留域名', () => {
  const dir = path.join(__dirname, 'fixtures', 'remote-games');
  for (const file of fs.readdirSync(dir, {withFileTypes:true})) {
    if (!file.isFile() || !/\.(html|json|xml)$/i.test(file.name)) continue;
    const text = fs.readFileSync(path.join(dir, file.name), 'utf8');
    for (const [url] of text.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
      const host = new URL(url).hostname;
      assert.ok(host.endsWith('.invalid') || /(^|\.)example\.(org|com|net)$/.test(host), file.name);
    }
  }
});
