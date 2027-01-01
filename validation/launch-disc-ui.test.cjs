// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The disc image of a boxed game on the real pages: picked, changed and taken away in 启动选项, and the way out when a start had no disc. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const web=path.resolve(__dirname,'../web'),origin='http://launch-disc.test';
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
test('a disc image is chosen in the launch options, and a start without its disc leads to the next step',async t=>{
 let chromium;
 try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'launch-disc-ui-'));
 process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
 const store=require('../services/store.cjs'),choices=require('../services/launch-options.cjs'),discs=require('../services/launch-disc.cjs'),db=store.openStore(root);
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:6});});
 db.prepare('INSERT INTO games(id,title) VALUES(?,?)').run('moon','月光邮局');choices.save(db,root,'moon',{mode:'play'});
 const images=['月光邮局 DISC1.iso','月光邮局 修正版.iso','封面.txt'].map(name=>{const file=path.join(root,name);fs.writeFileSync(file,'fixture');return file;});
 fs.mkdirSync(path.join(root,'game'));for(const f of ['REALLIVE.EXE','SEEN.TXT'])fs.writeFileSync(path.join(root,'game',f),'fixture');
 const home=store.home(db,root);
 home.games=[{id:'moon',title:'月光邮局',/* not known before the first line is read */engine:'',available:true,readingSeconds:60,learnedWords:0,characters:0,lastPlayedAt:1}];
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1480,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(20000);
  let language='zh',pick=null,outcome=()=>({action:'launched'}),installed=false;const calls=[],shots=process.env.MEGULIT_LAUNCH_SCREENSHOTS;
  const shot=async name=>{if(shots){await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:path.join(shots,name+'.png'),animations:'disabled'});}};
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
   const file=path.resolve(web,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
   if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return route.abort();
   return route.fulfill({path:file,contentType:types[path.extname(file)]||'application/octet-stream'});
  });
  await page.exposeFunction('testInvoke',async(command,args)=>{
   if(command==='pick_patch_file')return pick;
   if(command!=='service')return null;
   const r=args.request;calls.push(r);
   switch(r.action){
    case 'home':return {...home,preferences:{...home.preferences,language},launchDefaults:choices.defaults(root)};
    case 'launch_options':return {...choices.get(db,root,r.id),...(r.includeScripts&&{inventory:{current:'ja',scriptLanguages:['ja'],languages:[]}})};
    case 'launch_options_save':return choices.save(db,root,r.id,r);
    case 'launch_disc_check':return {image:discs.check(r.image)};
    case 'launch_disc_save':return {disc:discs.save(root,r.id,r.image)};
    case 'launch_disc_support':return {support:discs.support(path.join(root,'game','REALLIVE.EXE'))};
    case 'launch_disc_install':if(!installed){installed=true;throw Error('DISC_DRIVER_INSTALL_FAILED');}return {ready:true};
    case 'launch':return outcome();
    case 'reader_status':return {ready:true,libraryOnly:false};
    case 'game_detail':return {game:home.games[0],info:{source:'本地'},counts:{sessions:0},sessions:[],sentences:[],words:[],reception:{reviews:[]},synopsis:{source:'',text:''}};
    case 'xp_state':return {level:1,today:0,into:0,need:100};
    case 'learning_activity':case 'site_updates':return [];
    case 'tutorial_state':return {v:1,done:{},ever:{},step:{},asked:{},quiet:true};
    case 'ui_state':return {'megulit-onboarding':'{"seen":true}'};
    case 'first_player':return {state:'off'};
    case 'game_enrich':return {};
    case 'game_reviews_summary':return {platforms:[]};
    default:return null;
   }
  });
  const version=/VERSION\s*=\s*['"]([^'"]+)/.exec(fs.readFileSync(path.join(web,'about.js'),'utf8'))[1];
  await page.addInitScript(v=>{
   localStorage.setItem('megulit.startupNoticeOff',v);window.heard={};const handlers=[];
   window.__TAURI_INTERNALS__={transformCallback:fn=>handlers.push(fn)-1};
   window.__MEGULIT_TEST_TRANSPORT__=(command,args)=>{if(command==='plugin:event|listen')window.heard[args.event]=handlers[args.handler];return window.testInvoke(command,JSON.parse(JSON.stringify(args||{})));};
  },version);
  const open=async()=>{await page.goto(origin+'/');await page.waitForFunction(()=>window.__MEGULIT_READY__&&document.querySelector('[data-home-discover]'));await page.evaluate(()=>window.__megulitTest.navigate('game'));await page.locator('[data-play="moon"]').waitFor();};
  await open();
  const play=page.locator('[data-play="moon"]'),row=page.locator('dialog[open] [data-launch-disc]'),name=row.locator('[data-disc-name]');
  const settings=async()=>{await page.locator('[data-dh-menu=settings] summary').click();await page.locator('[data-launch-settings]').click();await row.waitFor();};
  const save=async()=>{await page.locator('dialog[open] [type=submit]').click();await row.waitFor({state:'detached'});};
  const kept=()=>discs.read(root,'moon')?.image||'';
  const settle=async want=>{for(let i=0;i<100&&kept()!==want;i++)await page.waitForTimeout(20);assert.equal(kept(),want);};

  await settings();assert.match(await name.innerText(),/要插盘/);assert.equal(await row.locator('[data-disc-clear]').isVisible(),false);await shot('disc-none');
  pick=images[2];await row.locator('[data-disc-pick]').click();await page.waitForFunction(()=>document.querySelector('[data-disc-name]').textContent.includes('打不开'));
  pick=images[0];await row.locator('[data-disc-pick]').click();await page.waitForFunction(()=>document.querySelector('[data-disc-name]').textContent==='月光邮局 DISC1.iso');
  await shot('disc-picked');assert.equal(kept(),'','nothing is kept before 保存');
  await page.locator('dialog[open] [data-cancel]').click();await row.waitFor({state:'detached'});assert.equal(kept(),'');
  await settings();await row.locator('[data-disc-pick]').click();await page.waitForFunction(()=>document.querySelector('[data-disc-name]').textContent.endsWith('.iso'));await save();await settle(images[0]);
  await settings();await save();assert.equal(calls.filter(r=>r.action==='launch_disc_save').length,1,'saving without touching the disc leaves it alone');assert.equal(choices.get(db,root,'moon').saved.mode,'play');

  /* the image was moved: the start fails with one sentence, a new pick starts the game again */
  fs.renameSync(images[0],images[0]+'.moved');
  await settings();assert.match(await name.innerText(),/找不到了/);await page.locator('dialog[open] [data-cancel]').click();await row.waitFor({state:'detached'});
  outcome=()=>{if(kept()===images[0])throw Error('DISC_LAUNCH_IMAGE');return {action:'launched'};};
  const dialog=page.locator('dialog[open]'),starts=()=>calls.filter(r=>r.action==='launch').length;
  await play.click();await dialog.locator('[data-disc-pick]').waitFor();assert.match(await dialog.locator('p').innerText(),/重新选一下/);await shot('disc-moved');
  pick=images[1];await dialog.locator('[data-disc-pick]').click();await settle(images[1]);await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
  for(let i=0;i<100&&starts()<2;i++)await page.waitForTimeout(20);assert.equal(starts(),2,'started again with the new image');

  /* started, but the mounting tool is missing: said once the game is up; a failed install can be tried again */
  await page.waitForFunction(()=>document.querySelector('[data-play="moon"]')?.disabled===false);
  outcome=()=>({action:'launched',disc:'DISC_LAUNCH_TOOL'});await play.click();
  const install=dialog.locator('[data-disc-install]');await install.waitFor();await shot('disc-tool');await install.click();await page.waitForFunction(()=>document.querySelector('dialog[open] p').textContent.includes('没装上'));
  await install.click();await install.waitFor({state:'detached'});assert.equal(starts(),3);

  /* the game itself asks for its disc after it came up */
  const ask=code=>page.evaluate(code=>window.heard['launch-disc']({payload:{id:'moon',code}}),code);
  await ask('GAME_DISC_REJECTED');await dialog.locator('p').waitFor();assert.match(await dialog.locator('p').innerText(),/不认/);await shot('disc-rejected');
  await dialog.getByRole('button',{name:'看厂商的说明'}).click();for(let i=0;i<50&&!calls.some(r=>r.action==='open_source');i++)await page.waitForTimeout(20);
  assert.equal(new URL(calls.find(r=>r.action==='open_source').url).hostname,'visual-arts.jp');
  await dialog.locator('[data-launch-close]').click();await ask('GAME_DISC_REQUIRED');await dialog.locator('[data-disc-pick]').waitFor();await shot('disc-required');await dialog.locator('[data-launch-close]').click();

  await settings();await row.locator('[data-disc-clear]').click();assert.match(await name.innerText(),/要插盘/);await save();await settle('');
  discs.save(root,'moon',images[1]);const long=path.join(root,'とても長い名前のディスクイメージ'.repeat(4)+'.iso');fs.writeFileSync(long,'');discs.save(root,'moon',long);
  for(const [locale,label] of [['en','Disc image'],['ja','ディスクイメージ']]){
   language=locale;await open();await settings();assert.equal(await row.locator('strong').innerText(),label);await shot('disc-'+locale);
   assert.ok(await row.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.closest('form').scrollWidth<=el.closest('form').clientWidth),locale+' fits');
  }
 }finally{await browser.close();}
});
