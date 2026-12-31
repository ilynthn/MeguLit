// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const web=path.resolve(__dirname,'../web'),origin='http://launch-options.test';
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
test('launch choices on the real detail page, cancellation, remembering, resetting, and global default',async t=>{
 let chromium;
 try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'launch-picker-'));
 process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
 const store=require('../services/store.cjs'),choices=require('../services/launch-options.cjs'),db=store.openStore(root);
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:6});});
 db.prepare('INSERT INTO games(id,title) VALUES(?,?)').run('moon','月光邮局');
 const game={id:'moon',title:'月光邮局',engine:'Artemis',available:true,readingSeconds:2160,learnedWords:18,characters:3200,
  cover:origin+'/assets/default-background-dark.webp',lastPlayedAt:Math.floor(Date.now()/1000)};
 const home=store.home(db,root);
 home.games=[game];
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1480,height:900},reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  let language='zh';
  const calls=[],shots=process.env.MEGULIT_LAUNCH_SCREENSHOTS;
  const shot=async name=>{
   if(!shots)return;
   await page.evaluate(()=>document.fonts.ready);
   await page.screenshot({path:path.join(shots,name+'.png'),animations:'disabled'});
  };
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   const file=path.resolve(web,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
   if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return route.abort();
   return route.fulfill({path:file,contentType:types[path.extname(file)]||'application/octet-stream'});
  });
  await page.exposeFunction('testInvoke',async(command,args)=>{
   if(command!=='service'){calls.push(command==='window_action'?command+':'+args.action:command);return null;}
   const r=args.request;
   calls.push(r);
   switch(r.action){
    case 'home':return {...home,preferences:{...home.preferences,language},launchDefaults:choices.defaults(root)};
    // Exercise the four-language service contract even on the launch-only
    // branch. When the learning service is present, its real response wins.
    case 'launch_options':return {studyTools:['ja','en','ko','zh'],...choices.get(db,root,r.id),...(r.includeScripts&&{inventory:{current:'ja',scriptLanguages:['ja','en','fr','zh-Hans','zh-Hant'],languages:[]}})};
    case 'launch_options_save':return choices.save(db,root,r.id,r);
    case 'game_locale_mode':return {japanese:r.japanese};
    case 'learning_mode':return choices.setDefault(root,null,r.enabled);
    case 'launch_prepare':return choices.resolve(db,root,r.id,r);
    case 'launch':return {action:'launched'};
    case 'reader_status':return {ready:true,libraryOnly:!choices.defaults(root).learningMode};
    case 'xp_state':return {level:4,today:37,into:37,need:100};
    case 'learning_activity':return [{day:new Date().toLocaleDateString('sv-SE'),seconds:720}];
    case 'game_detail':return {game,info:{source:'本地'},counts:{sessions:2},sessions:[{id:1},{id:2}],sentences:[],words:[],reception:{reviews:[]},synopsis:{source:'',text:'山间小镇入夜以后，一间只在月光下开门的邮局亮起灯来'}};
    case 'tutorial_state':return {v:1,done:{},ever:{},step:{},asked:{},quiet:true};
    case 'site_updates':return [];
    case 'ui_state':return {'megulit-onboarding':'{"seen":true}'};
    case 'first_player':return {state:'off'};
    case 'game_enrich':return {};
    case 'game_reviews_summary':return {platforms:[]};
    default:return null;
   }
  });
  const version=/VERSION\s*=\s*['"]([^'"]+)/.exec(fs.readFileSync(path.join(web,'about.js'),'utf8'))[1];
  await page.addInitScript(v=>{
   localStorage.setItem('megulit.startupNoticeOff',v);
   window.completedLaunches=0;
   window.__MEGULIT_TEST_TRANSPORT__=async(command,args)=>{
    const result=await window.testInvoke(command,args||{});
    if(command==='reader_standby')window.readerStandby=true;
    if(command==='service'&&args?.request?.action==='launch')window.completedLaunches++;
    return result;
   };
  },version);
  await page.goto(origin+'/');
  await page.waitForFunction(()=>window.__MEGULIT_READY__&&document.querySelector('[data-home-discover]'));
  await page.waitForFunction(()=>window.readerStandby);
  assert.ok(calls.findIndex(r=>r.action==='elevation_resume')>=0);
  assert.ok(calls.findIndex(r=>r.action==='elevation_resume')<calls.findIndex(r=>r==='reader_standby'));
  /* 2026-12-18 the reader window is not made at start: the window bridge waits in standby, the window comes when it is needed */
  assert.equal(calls.includes('reader_open'),false,'no reader window at start');
  await page.evaluate(()=>window.__megulitTest.navigate('game'));
  const play=page.locator('[data-play="moon"]');
  // While the picker closes and saves the choice the button is still enabled.
  // Require the corresponding launch response before checking the idle button.
  const launched=count=>page.waitForFunction(n=>window.completedLaunches>=n&&
   document.querySelector('[data-play="moon"]')?.disabled===false,count);
  await play.waitFor();
  const gear=page.locator('[data-dh-menu=settings] summary');
  await page.waitForFunction(()=>document.querySelector('[data-launch-settings] small')?.textContent==='每次询问');
  const activeTab=page.locator('[data-detail-tab][aria-selected=true]');
  /* 2026-12-16 a game's page opens on 作品资料 (owner: 「动态不要优先于作品资料啊」) */
  assert.equal(await activeTab.getAttribute('data-detail-tab'),'overview');
  await shot('after');
  const toggle=page.locator('[data-learning-mode]'),options=page.locator('dialog[open] [data-launch-form]');
  const primary=async name=>{
   const submit=options.getByRole('button',{name,exact:true});
   assert.equal(await submit.locator('[aria-hidden=true]').textContent(),'✦');
   assert.ok(await submit.evaluate(button=>{
    const main=getComputedStyle(button),cancel=getComputedStyle(button.form.querySelector('[data-cancel]'));
    return main.backdropFilter.includes('blur')&&main.backgroundImage!==cancel.backgroundImage&&main.boxShadow!==cancel.boxShadow;
   }),'the glass primary action is distinct from cancel');
  };
  assert.ok(await toggle.evaluate(el=>el.matches('input.switch[type=checkbox][role=switch]')));
  assert.equal(await toggle.isChecked(),true);
  assert.equal(await toggle.getAttribute('aria-checked'),'true');
  assert.ok(await toggle.evaluate(el=>el.closest('label').dispatchEvent(
   new MouseEvent('mousedown',{bubbles:true,cancelable:true,button:0,detail:1}))), 'clicking the caption must not start a window drag');
  await toggle.dispatchEvent('dblclick');
  await play.click();
  await options.waitFor();
  assert.equal(await options.locator('[name=mode]:checked').inputValue(),'learn');
  assert.equal(await options.locator('[name=remember]').isChecked(),false);
  await primary('启动');
  assert.equal(await options.locator('.launch-row small').innerText(),'当前默认');
  await shot('study-launch');
  const study=options.locator('[name=studyLanguage]'),assist=options.locator('[name=assistLanguage]');
  const studyHint=options.locator('.study-languages > .launch-hint');
  async function checkHints(enabled,unavailable,hover){
   for(const tag of ['ja','en','ko','zh','zh-Hans','zh-Hant','fr']){
    await study.selectOption(tag);
    const message=await studyHint.innerText();
    assert.match(message,tag==='fr'?unavailable:enabled,tag);
    assert.match(message,hover,tag);
    assert.equal(message.includes('Anki'),tag!=='fr',tag);
   }
  }
  assert.equal(await study.count(),1);
  const sizes=await study.evaluate(select=>{
   const label=getComputedStyle(select.closest('label')),field=getComputedStyle(select);
   return [label.fontSize,label.lineHeight,label.fontWeight,field.fontSize];
  });
  assert.deepEqual(sizes,['12px','20px','500','14px']);
  assert.equal(await study.inputValue(),'ja');
  assert.equal(await assist.inputValue(),'zh');
  await checkHints(/点读.*查词/,/不支持点读/,/悬停/);
  await study.selectOption('fr');
  await assist.selectOption('zh-Hant');
  await options.locator('[data-swap-languages]').click();
  assert.equal(await study.inputValue(),'zh-Hant');
  assert.match(await studyHint.innerText(),/点读.*Anki/);
  assert.equal(await assist.inputValue(),'fr');
  await study.selectOption('fr');
  assert.equal(await assist.inputValue(),'zh-Hant','selecting the opposite side swaps the pair');
  await study.selectOption('en');
  await assist.selectOption('ja');
  const swap=options.locator('[data-swap-languages]');
  const icon=await swap.locator('svg').boundingBox();
  assert.ok(icon?.width>=16 && icon.height>=16);
  await page.mouse.move(20,20);
  await shot('study-launch-en');
  if(shots){
   const grid=await page.addStyleTag({content:'[data-launch-form]{background:repeating-linear-gradient(to right,rgba(241,160,112,.12) 0 calc(25% - 9px),transparent calc(25% - 9px) calc(25% + 3px))}'});
   await shot('study-launch-grid');
   await grid.evaluate(e=>e.remove());
  }
  await page.keyboard.press('Escape');
  await options.waitFor({state:'detached'});
  assert.equal(calls.some(r=>r.action==='launch'),false);
  await page.locator('.titlebar-end label').filter({has:toggle}).locator('span').click();
  await page.waitForFunction(()=>document.querySelector('[data-learning-mode]')?.getAttribute('aria-checked')==='false');
  assert.equal(await toggle.isChecked(),false);
  assert.equal(calls.includes('window_action:maximize'),false,'a double-click on the switch must not maximize the window');
  await shot('play-only');
  const learning=page.locator('[data-route=learning]');
  assert.ok(await learning.isVisible());
  assert.ok(await page.locator('[data-route=history]').isVisible());
  assert.ok(await page.locator('.dh-game-stats').isVisible());
  /* 2026-12-16 a game's page opens on 作品资料 (owner: 「动态不要优先于作品资料啊」) */
  assert.equal(await activeTab.getAttribute('data-detail-tab'),'overview');
  assert.ok(await page.locator('.dh-actions [data-jp-restore]').first().isVisible());
  await learning.click();
  await page.locator('#learning-content').waitFor();
  await page.locator('[data-route=home]').click();
  await page.locator('[data-home-discover]').waitFor();
  await page.evaluate(()=>window.__megulitTest.navigate('game'));
  await play.waitFor();
  const then=calls.length;
  await play.click();
  await launched(1);
  assert.equal(await options.count(),0);
  assert.deepEqual(calls.filter(r=>r.action==='launch').map(r=>r.mode),['play']);
  assert.equal(calls.slice(then).includes('reader_open')||calls.slice(then).includes('reader_standby'),false);
  // Explicitly opening the launch menu still allows editing the remembered choice.
  await gear.click();
  await page.locator('[data-launch-menu]').click();
  assert.equal(await options.locator('[name=mode]:checked').inputValue(),'play');
  assert.ok(await options.locator('[value=learn]').isDisabled());
  await options.locator('[name=remember]').check();
  assert.equal(await options.locator('header p').innerText(),game.title);
  await shot('choose');
  if(shots){
   const grid=await page.addStyleTag({content:'[data-launch-form]{background:repeating-linear-gradient(to right,rgba(241,160,112,.12) 0 calc(25% - 9px),transparent calc(25% - 9px) calc(25% + 3px))}'});
   await shot('choose-grid');
   await grid.evaluate(e=>e.remove());
  }
  await options.locator('[type=submit]').click();
  await launched(2);
  // A reader window already in flight must close before loading any overlay modules.
  await page.evaluate(()=>document.body.append(Object.assign(document.createElement('iframe'),{name:'reader-test'})));
  const overlay=await page.frame({name:'reader-test'}).evaluate(async()=>{
   document.body.innerHTML='<div id="reader-status"></div>';
   window.__TAURI_INTERNALS__={invoke:parent.testInvoke};
   await import(new URL('/reader/bootstrap.js',parent.location.href).href);
   return Array.from(document.scripts,s=>s.src).filter(src=>src.includes('/modules/'));
  });
  await page.locator('iframe[name=reader-test]').evaluate(frame=>frame.remove());
  assert.deepEqual(overlay,[],'no reader modules, including capsule, island-page and altt-compact');
  assert.ok(calls.slice(then).includes('window_action:reader_disabled'));
  assert.ok(!calls.slice(then).includes('reader_connect'));
  assert.deepEqual(calls.filter(r=>r.action==='launch').map(r=>r.mode),['play','play']);
  await page.waitForFunction(()=>document.querySelector('[data-play]')?.getAttribute('aria-busy')===null);
  await gear.click();
  assert.equal(await page.locator('[data-launch-settings] small').innerText(),'只玩游戏');
  if(shots)await page.locator('#toast.visible').waitFor({state:'detached'});
  await shot('gear');
  await page.locator('[data-launch-settings]').click();
  assert.equal(await options.locator('[name=mode]:checked').inputValue(),'play');
  await primary('保存');
  assert.equal(await options.locator('.launch-hint').innerText(),'改成「每次询问」后，下次启动会再问');
  await shot('settings');
  /* 2026-12-31 (user: 「游戏不能转日区启动了吗，找不到这个选项」): 启动选项 has the switch too, under the name players use */
  const region=options.locator('.launch-row').filter({hasText:'日文区域启动（转区）'}).locator('[name=japanese]');
  assert.equal(await region.isChecked(),false);
  await region.check();
  await options.locator('[value=ask]').check();
  await options.locator('[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('[data-locale]')?.checked);
  assert.deepEqual(calls.filter(r=>r.action==='game_locale_mode').map(r=>[r.id,r.japanese]),[['moon',true]]);
  await page.waitForFunction(()=>document.querySelector('[data-launch-settings] small')?.textContent==='每次询问');
  assert.equal(choices.get(db,root,'moon').saved.mode,'ask');
  await play.click();
  await launched(3);
  assert.equal(await options.count(),0);
  assert.equal(calls.slice(then).includes('reader_open')||calls.slice(then).includes('reader_standby'),false);
  await toggle.press('Space');
  await page.waitForFunction(()=>document.querySelector('[data-learning-mode]')?.getAttribute('aria-checked')==='true').catch(async error=>{
   const state=await page.evaluate(()=>{const all=[...document.querySelectorAll('[data-learning-mode]')],b=all[0];
    return {count:all.length,checked:b?.checked,aria:b?.getAttribute('aria-checked'),busy:b?.getAttribute('aria-busy'),disabled:b?.disabled,
     active:document.activeElement?.outerHTML?.slice(0,120),dialogs:document.querySelectorAll('dialog[open]').length};});
   const tail=calls.slice(-6).map(r=>typeof r==='string'?r:r.action);
   throw Object.assign(error,{message:error.message+' state='+JSON.stringify(state)+' calls='+JSON.stringify(tail)});
  });
  assert.ok(await page.locator('[data-route=learning]').isVisible());
  await page.setViewportSize({width:1120,height:700});
  assert.ok(await toggle.isVisible());
  await gear.click();
  await page.locator('[data-launch-menu]').click();
  assert.equal(await options.locator('[name=mode]:checked').inputValue(),'learn');
  await study.selectOption('en');
  await assist.selectOption('ja');
  await options.locator('[type=submit]').click();
  await options.waitFor({state:'detached'});
  await launched(4);
  assert.deepEqual(calls.filter(c=>c.action==='launch').at(-1).languages,['en','ja']);
  assert.equal(choices.get(db,root,'moon').saved.mode,'ask');
  await gear.click();
  await page.locator('[data-launch-settings]').click();
  await options.locator('[value=learn]').check();
  await study.selectOption('ko');
  await assist.selectOption('zh-Hans');
  await options.locator('[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('[data-launch-settings] small').textContent.includes('韩'));
  assert.deepEqual(choices.resolve(db,root,'moon',{}),{mode:'learn',languages:['ko','zh-Hans']});
  await gear.click();
  await page.locator('[data-launch-menu]').click();
  assert.equal(await study.inputValue(),'ko');
  assert.equal(await assist.inputValue(),'zh-Hans');
  await options.locator('[data-cancel]').click();
  assert.deepEqual(calls.filter(r=>r.action==='launch').map(r=>r.mode),['play','play','play','learn']);
  choices.save(db,root,'moon',{mode:'ask'});
  for(const [locale,mode,playLabel,saveLabel,tag,hint] of [
   ['en','Learning mode','Play','Save','Current default','Choose “Ask every time” to be asked again at the next launch'],
   ['ja','学習モード','起動','保存','現在の既定値','「毎回確認」に戻すと、次回の起動時にもう一度選べます']
  ]){
   language=locale;
   await page.reload();
   await page.waitForFunction(()=>window.__MEGULIT_READY__&&document.querySelector('[data-home-discover]'));
   await page.getByRole('switch',{name:mode,exact:true}).waitFor();
   await page.evaluate(()=>window.__megulitTest.navigate('game'));
   await play.click();
   await primary(playLabel);
   assert.equal(await options.locator('.launch-row small').innerText(),tag);
   if(locale==='en')await checkHints(/look up/i,/unavailable/i,/hover/i);
   else await checkHints(/辞書/,/未対応/,/カーソル/);
   await options.locator('[data-cancel]').click();
   await gear.click();
   await page.locator('[data-launch-settings]').click();
   await primary(saveLabel);
   assert.equal(await options.locator('.launch-hint').innerText(),hint);
   assert.ok(await options.evaluate(form=>form.scrollWidth<=form.clientWidth));
   await options.locator('[data-cancel]').click();
  }
  // 2026-12-16: the switch right after the picker closes. Closing a dialog drops [open] at once but fires its close event
  // (which ends the choice) a task later, and input runs ahead of that task: on a busy runner the switch was pressed in
  // that gap and the change was dropped without a word (CI: checked=false, no learning_mode call). Only a game that is
  // really starting may hold the switch, not a picker that is already gone.
  await options.locator('[data-cancel]').waitFor({state:'detached'});
  await play.click();
  await options.waitFor();
  const before=await toggle.getAttribute('aria-checked');
  await page.evaluate(()=>{document.querySelector('dialog[open]').close();document.querySelector('[data-learning-mode]').click();});
  await page.waitForFunction(was=>document.querySelector('[data-learning-mode]')?.getAttribute('aria-checked')===(was==='true'?'false':'true'),before,{timeout:5000});
 }finally{await browser.close();}
});
