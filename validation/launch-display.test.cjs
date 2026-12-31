// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 (owner: 「不如启动的时候给个选择是开遮盖框还是原文替换」) the first learning launch of a game asks how its dialogue is
   shown (replace the game's text, or the cover frame); the answer is the work's own cover-mode switch and is not asked again. */
require('./helpers/floating-box.cjs'); /* 悬浮框 offered */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const web=path.resolve(__dirname,'../web'),origin='http://launch-display.test';
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const profilesFile=root=>path.join(root,'data','config','game-style-profiles.json');
const readProfiles=root=>JSON.parse(fs.readFileSync(profilesFile(root),'utf8'));

function setup(t,prefix){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),prefix));
 process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
 const store=require('../services/store.cjs'),db=store.openStore(root);
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:6});});
 const exe=path.join(root,'game','moon.exe');
 fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'moon program');
 db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run('moon','月光邮局',exe);
 db.prepare('INSERT INTO games(id,title) VALUES(?,?)').run('nofile','没有程序');
 return {root,db,store,exe};
}

test('the display answer is the work’s own cover switch, kept beside its other settings and announced to the reader',async t=>{
 const {root,db,exe}=setup(t,'launch-display-');
 const display=require('../services/launch-display.cjs'),key=await require('../core/auto-profile.cjs').exeKey(root,exe);
 assert.deepEqual(await display.state(db,root,'nofile'),{available:false,ask:false,value:''},'no program file: nothing to ask about');
 assert.deepEqual(await display.state(db,root,'moon'),{available:true,ask:true,value:''});
 /* another work's settings and this work's own are left as they were */
 fs.mkdirSync(path.dirname(profilesFile(root)),{recursive:true});
 const other='b'.repeat(64);
 fs.writeFileSync(profilesFile(root),JSON.stringify({version:3,entries:{[other]:{name:'其他',prefs:{coverFrame:true}},[key]:{name:'月光邮局',prefs:{japaneseSize:40},textSavedAt:5}}}));
 let reloaded=0;const runtime={reader:{gal:{styleSync:{reloadProfiles:()=>reloaded++}}}};
 assert.deepEqual(await display.save(db,root,'moon','cover',runtime),{available:true,ask:false,value:'cover'});
 assert.equal(reloaded,1,'the running reader reads the file again before its next save');
 let doc=readProfiles(root);
 assert.deepEqual(doc.entries[other],{name:'其他',prefs:{coverFrame:true}});
 assert.deepEqual(doc.entries[key].prefs,{japaneseSize:40,coverFrame:true,coverFrameSource:'user'});
 assert.equal(doc.entries[key].textSavedAt,5);
 assert.deepEqual(await display.state(db,root,'moon'),{available:true,ask:false,value:'cover'});
 await display.save(db,root,'moon','embed');
 assert.deepEqual(readProfiles(root).entries[key].prefs,{japaneseSize:40,coverFrame:false,coverFrameSource:'user'});
 assert.deepEqual(await display.state(db,root,'moon'),{available:true,ask:false,value:'embed'});
 await assert.rejects(display.save(db,root,'moon','auto'),/LAUNCH_DISPLAY_INVALID/);
 /* a frame the user turned on in Alt+T is an answer too */
 fs.writeFileSync(profilesFile(root),JSON.stringify({version:3,entries:{[key]:{name:'月光邮局',prefs:{coverFrame:true}}}}));
 assert.deepEqual(await display.state(db,root,'moon'),{available:true,ask:false,value:'cover'});
 /* the reader keeps the mark through its own cleaning and profile handling, so its next save does not drop it */
 for(const dir of ['../core','../web/reader/modules']){
  assert.equal(require(dir+'/game-style.js').clean({coverFrame:true,coverFrameSource:'user'}).coverFrameSource,'user');
  assert.equal(require(dir+'/game-profile.js').pick({coverFrameSource:'user'},'embed').coverFrameSource,'user');
 }
 /* an unreadable file is never replaced */
 fs.writeFileSync(profilesFile(root),'{broken');
 await assert.rejects(display.save(db,root,'moon','cover'),/LAUNCH_DISPLAY_UNAVAILABLE/);
 assert.equal(fs.readFileSync(profilesFile(root),'utf8'),'{broken');
});

test('a new work answered only for its display still starts its text at the new-work place, not the built-in one',async t=>{
 const {root,db,exe}=setup(t,'launch-display-place-');
 const display=require('../services/launch-display.cjs'),key=await require('../core/auto-profile.cjs').exeKey(root,exe);
 const {GameStyleSync}=require('../core/game-style-sync.cjs'),config=path.dirname(profilesFile(root));
 const placeOf=()=>{const sync=new GameStyleSync({config},()=>{});sync.profileKey=key;const p=sync.effective(sync.profiles[key]);return {x:p.x,y:p.y,width:p.width};};
 const fresh=placeOf();
 assert.deepEqual(fresh,{x:20,y:76,width:60},'a work with no settings starts at the new-work place');
 for(const pick of ['cover','embed']){
  await display.save(db,root,'moon',pick);
  assert.deepEqual(placeOf(),fresh,pick+': answering the display question does not count as a saved text place');
 }
 /* a work whose text the user did place keeps it */
 const doc=readProfiles(root);doc.entries[key].prefs={...doc.entries[key].prefs,x:7,y:81,width:70};doc.entries[key].positionSavedAt=1;
 fs.writeFileSync(profilesFile(root),JSON.stringify(doc));
 assert.deepEqual(placeOf(),{x:7,y:81,width:70});
});

test('a work started through a language launcher keeps its display answer on the program the reader binds to',async t=>{
 const {root,db}=setup(t,'launch-display-fata-');
 /* a multilingual KiriKiri release: the library holds fata_jp.exe, which starts the shared fata.exe and exits */
 const dir=path.join(root,'fata'),launcher=path.join(dir,'fata_jp.exe'),engine=path.join(dir,'fata.exe');
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(engine,'shared engine program');
 for(const file of ['data.xp3','data_jp.xp3'])fs.writeFileSync(path.join(dir,file),'fixture');
 fs.writeFileSync(launcher,Buffer.concat([Buffer.from('MZ'),Buffer.from('fata.exe\0-language=jp\0','utf16le')]));
 db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run('fata','ファタモルガーナの館',launcher);
 const display=require('../services/launch-display.cjs');
 /* the key the reader reads: the SHA-256 of the running process's program (GalWindowBridge ExecutableHash) */
 const bound=require('node:crypto').createHash('sha256').update(fs.readFileSync(engine)).digest('hex');
 const {GameStyleSync}=require('../core/game-style-sync.cjs');
 const readerPrefs=()=>{const sync=new GameStyleSync({config:path.dirname(profilesFile(root))},()=>{});sync.profileKey=bound;return sync.profile?.prefs||{};};
 assert.deepEqual(await display.state(db,root,'fata'),{available:true,ask:true,value:''});
 await display.save(db,root,'fata','cover');
 assert.equal(readerPrefs().coverFrame,true,'the floating box the user picked is on when the game runs');
 assert.deepEqual(await display.state(db,root,'fata'),{available:true,ask:false,value:'cover'});
 /* the reader's own Alt+T switch on that program is the same answer */
 const doc=readProfiles(root);doc.entries={[bound]:{name:'fata',prefs:{coverFrame:false,coverFrameSource:'user'}}};
 fs.writeFileSync(profilesFile(root),JSON.stringify(doc));
 assert.deepEqual(await display.state(db,root,'fata'),{available:true,ask:false,value:'embed'});
});

test('launching asks once how the dialogue is shown, play-only never asks, and 启动选项 changes it',async t=>{
 let chromium;
 try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const {root,db,store,exe}=setup(t,'launch-display-ui-');
 const choices=require('../services/launch-options.cjs'),display=require('../services/launch-display.cjs');
 const key=await require('../core/auto-profile.cjs').exeKey(root,exe);
 /* no hookSupport: the library says embedding is not known to work for this game yet */
 const game={id:'moon',title:'月光邮局',engine:'Artemis',available:true,readingSeconds:2160,learnedWords:18,characters:3200,
  cover:origin+'/assets/default-background-dark.webp',lastPlayedAt:Math.floor(Date.now()/1000)};
 const home=store.home(db,root);
 home.games=[game];
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  let language='zh';
  const calls=[],shots=process.env.MEGULIT_LAUNCH_SCREENSHOTS;
  const shot=async name=>{if(!shots)return;await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:path.join(shots,name+'.png'),animations:'disabled'});};
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   const file=path.resolve(web,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
   if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return route.abort();
   return route.fulfill({path:file,contentType:types[path.extname(file)]||'application/octet-stream'});
  });
  await page.exposeFunction('testInvoke',async(command,args)=>{
   if(command!=='service'){calls.push(command);return null;}
   const r=args.request;
   calls.push(r);
   switch(r.action){
    case 'home':return {...home,preferences:{...home.preferences,language},launchDefaults:choices.defaults(root)};
    case 'launch_options':return {studyTools:['ja','en','ko','zh'],...choices.get(db,root,r.id),...(r.includeScripts&&{inventory:{current:'ja',scriptLanguages:['ja'],languages:[]}})};
    case 'launch_options_save':return choices.save(db,root,r.id,r);
    case 'launch_display':return display.state(db,root,r.id);
    case 'launch_display_save':return display.save(db,root,r.id,r.display);
    case 'learning_mode':return choices.setDefault(root,null,r.enabled);
    case 'launch_prepare':return choices.resolve(db,root,r.id,r);
    case 'launch':return {action:'launched'};
    case 'reader_status':return {ready:true,libraryOnly:!choices.defaults(root).learningMode};
    case 'xp_state':return {level:4,today:37,into:37,need:100};
    case 'learning_activity':return [];
    case 'game_detail':return {game,info:{source:'本地'},counts:{sessions:2},sessions:[],sentences:[],words:[],reception:{reviews:[]},synopsis:{source:'',text:''}};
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
    if(command==='service'&&args?.request?.action==='launch')window.completedLaunches++;
    return result;
   };
  },version);
  const open=async()=>{
   await page.goto(origin+'/');
   await page.waitForFunction(()=>window.__MEGULIT_READY__&&document.querySelector('[data-home-discover]'));
   await page.evaluate(()=>window.__megulitTest.navigate('game'));
   await page.locator('[data-play="moon"]').waitFor();
  };
  await open();
  const play=page.locator('[data-play="moon"]'),options=page.locator('dialog[open] [data-launch-form]');
  const pick=options.locator('[data-launch-display]'),submit=options.locator('[type=submit]');
  const launched=n=>page.waitForFunction(n=>window.completedLaunches>=n&&document.querySelector('[data-play="moon"]')?.disabled===false,n);
  const saves=()=>calls.filter(r=>r.action==='launch_display_save').map(r=>r.display);
  /* 启动选项 closes its dialog first and saves after: its last request (the launch choice, sent once the display is saved) marks the end */
  const optionSaves=()=>calls.filter(r=>r.action==='launch_options_save').length;
  const settled=async n=>{for(let i=0;i<400&&optionSaves()<n;i++)await new Promise(r=>setTimeout(r,25));assert.ok(optionSaves()>=n,'启动选项 saved');};

  /* a new game: the launch picker carries the question, replacing (the default) already picked, so 启动 starts the game at once */
  await play.click();
  await options.waitFor();
  assert.equal(await options.locator('[name=mode]:checked').inputValue(),'learn');
  assert.ok(await pick.isVisible());
  assert.deepEqual(await pick.locator('[name=display]').evaluateAll(list=>list.map(i=>i.value)),['embed','cover']);
  assert.deepEqual(await pick.locator('strong').allInnerTexts(),['替换游戏原文','用悬浮框盖住游戏对话框']);
  assert.equal(await pick.locator('.launch-hint').innerText(),'这部游戏还没验证过。原文没藏住的话，可以换成悬浮框');
  assert.equal(await pick.locator('[name=display]:checked').inputValue(),'embed','the floating box is never picked for the user');
  assert.equal(await submit.isDisabled(),false,'启动 works without another click');
  await shot('launch-new-game');
  await options.locator('[value=play]').check();
  assert.equal(await pick.isVisible(),false,'only playing: no display question');
  assert.equal(await submit.isDisabled(),false);
  await options.locator('[value=learn]').check();
  assert.ok(await pick.isVisible());
  await pick.locator('[value=cover]').check();
  assert.equal(await submit.isDisabled(),false);
  await submit.click();
  await launched(1);
  assert.deepEqual(saves(),['cover']);
  assert.equal(readProfiles(root).entries[key].prefs.coverFrame,true,'the work starts with its cover frame on');
  assert.deepEqual(calls.filter(r=>r.action==='launch').map(r=>r.mode),['learn']);

  /* answered: a learning launch goes straight through */
  choices.save(db,root,'moon',{mode:'learn'});
  await play.click();
  await launched(2);
  assert.equal(await options.count(),0);
  assert.deepEqual(saves(),['cover']);

  /* play-only never asks, even unanswered */
  fs.writeFileSync(profilesFile(root),JSON.stringify({version:3,entries:{}}));
  choices.save(db,root,'moon',{mode:'play'});
  await play.click();
  await launched(3);
  assert.equal(await options.count(),0);

  /* a learning launch that needs no other choice asks the question alone; cancel starts nothing */
  choices.save(db,root,'moon',{mode:'learn'});
  await play.click();
  await options.waitFor();
  assert.equal(await options.getAttribute('data-launch-display-only'),'');
  assert.equal(await options.locator('h2').innerText(),'这部游戏的台词怎么显示');
  assert.equal(await options.locator('[name=mode]').count(),0);
  assert.equal(await submit.isDisabled(),false);
  await shot('launch-display-only');
  await options.locator('[data-cancel]').click();
  await options.waitFor({state:'detached'});
  assert.equal(calls.filter(r=>r.action==='launch').length,3,'cancel starts nothing');
  await play.click();
  await submit.click();
  await launched(4);
  assert.deepEqual(saves(),['cover','embed']);
  assert.deepEqual(await display.state(db,root,'moon'),{available:true,ask:false,value:'embed'});

  /* 启动选项 on the game page shows the answer and changes it for the next start */
  await page.locator('[data-dh-menu=settings] summary').click();
  await page.locator('[data-launch-settings]').click();
  await options.waitFor();
  assert.equal(await pick.locator('[name=display]:checked').inputValue(),'embed');
  await shot('launch-settings');
  await pick.locator('[value=cover]').check();
  let savedBefore=optionSaves();
  await submit.click();
  await options.waitFor({state:'detached'});
  await settled(savedBefore+1);
  assert.deepEqual(saves(),['cover','embed','cover']);
  assert.equal(readProfiles(root).entries[key].prefs.coverFrame,true);

  /* a work kept to play-only: a launch never asks, but 启动选项 still shows the display choice and changes it */
  choices.save(db,root,'moon',{mode:'play'});
  if(!await page.locator('[data-launch-settings]').isVisible())await page.locator('[data-dh-menu=settings] summary').click();
  await page.locator('[data-launch-settings]').click();
  await options.waitFor();
  assert.equal(await options.locator('[name=mode]:checked').inputValue(),'play');
  assert.ok(await pick.isVisible(),'the display choice stays in 启动选项 for a play-only work');
  assert.equal(await pick.locator('[name=display]:checked').inputValue(),'cover');
  await pick.locator('[value=embed]').check();
  savedBefore=optionSaves();
  await submit.click();
  await options.waitFor({state:'detached'});
  await settled(savedBefore+1);
  assert.deepEqual(saves(),['cover','embed','cover','embed']);
  assert.deepEqual(await display.state(db,root,'moon'),{available:true,ask:false,value:'embed'});
  assert.equal(choices.get(db,root,'moon').saved?.mode,'play','still play-only');

  /* the answer cannot be read: the launch stops and says why, it does not go on unasked */
  choices.save(db,root,'moon',{mode:'learn'});
  fs.writeFileSync(profilesFile(root),'{broken');
  const before=calls.filter(r=>r.action==='launch').length;
  await page.evaluate(()=>{document.querySelector('#toast').textContent='';});
  await play.click();
  await page.waitForFunction(()=>document.querySelector('#toast')?.textContent);
  assert.equal(await page.locator('#toast').innerText(),'读取这部游戏的台词显示方式失败，游戏没有启动。请检查设置文件后重试');
  assert.equal(await options.count(),0);
  assert.equal(calls.filter(r=>r.action==='launch').length,before,'nothing started');
  assert.equal(await play.isDisabled(),false,'the button can be pressed again');

  /* a work asked about every start: an unreadable answer does not stop playing only, and still stops learning */
  choices.save(db,root,'moon',{mode:'ask'});
  await page.evaluate(()=>{document.querySelector('#toast').textContent='';});
  await play.click();
  await options.waitFor();
  assert.equal(await pick.count(),0,'no display question without a readable answer');
  await options.locator('[value=play]').check();
  await submit.click();
  await launched(before+1);
  assert.deepEqual(calls.filter(r=>r.action==='launch').map(r=>r.mode).slice(-1),['play'],'play only starts');
  /* that start says 游戏已启动: it is read and cleared here, so the toast waited for below belongs to the next start */
  await page.waitForFunction(()=>document.querySelector('#toast')?.textContent);
  assert.equal(await page.locator('#toast').innerText(),'游戏已启动');
  await page.evaluate(()=>{document.querySelector('#toast').textContent='';});
  await play.click();
  await options.waitFor();
  assert.equal(await options.locator('[name=mode]:checked').inputValue(),'learn');
  await submit.click();
  await page.waitForFunction(()=>document.querySelector('#toast')?.textContent);
  assert.equal(await page.locator('#toast').innerText(),'读取这部游戏的台词显示方式失败，游戏没有启动。请检查设置文件后重试');
  assert.equal(calls.filter(r=>r.action==='launch').length,before+1,'learning does not start');
  assert.equal(await play.isDisabled(),false);
  choices.save(db,root,'moon',{mode:'learn'});

  /* the same words in English and Japanese */
  for(const [locale,rows,title] of [['en',['Replace the game’s text','Show a floating box over the game’s dialogue box'],'How should this game’s dialogue show?'],
   ['ja',['ゲームの原文を置き換える','フローティング枠を会話枠に重ねる'],'この作品のセリフの出し方']]){
   language=locale;
   fs.writeFileSync(profilesFile(root),JSON.stringify({version:3,entries:{}}));
   await open();
   await play.click();
   await options.waitFor();
   assert.equal(await options.locator('h2').innerText(),title);
   assert.deepEqual(await pick.locator('strong').allInnerTexts(),rows);
   assert.ok(await options.evaluate(form=>form.scrollWidth<=form.clientWidth));
   await shot('launch-display-only-'+locale);
   await options.locator('[data-cancel]').click();
  }
 }finally{await browser.close();}
});
