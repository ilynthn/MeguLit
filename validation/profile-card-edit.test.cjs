'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 1.4.33 (店主: 「编辑资料」和下面的「资料卡内容」是两套入口；签名根本不需要单开一个设置，直接点就可以设置了): your own
   card on the 个人主页 page is edited where it shows. There is no edit mode and no signature / favourite-game fields
   below the card; an empty banner invites a picture. Clicking the signature turns it into a box: Enter saves and the
   card shows the new one at once, Esc puts the old one back, leaving the box saves, a refusal keeps the text with its
   reason. The games end with a + slot (MeguLit's own list, where the mouse reaches it) and × takes
   one off. Every save keeps the other parts as last saved, and the sharing switch below saves over the card's latest. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startWeb,startEdge}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(file=>file&&fs.existsSync(file));

test('profile card: edited in place (no edit mode, no duplicate fields), an empty banner invites a picture, each change shows at once',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-profile-edit-'));
 let server,browser;
 try{
  server=await startWeb({call:async()=>null});
  browser=await startEdge(path.join(temp,'edge'));
  const base=`http://127.0.0.1:${server.address().port}`;
  await browser.send('Page.navigate',{url:base+'/profile-card.css'});
  for(let i=0;i<100&&!(await browser.evaluate(`document.readyState==='complete'&&!!document.head&&location.pathname.endsWith('.css')`).catch(()=>false));i++)await new Promise(r=>setTimeout(r,50));
  const view=await browser.evaluate(`(async()=>{
   for(const name of ['app.css','background-crop.css','controls.css','leaderboard.css','profile-card.css']){const link=Object.assign(document.createElement('link'),{rel:'stylesheet',href:'/'+name});await new Promise(resolve=>{link.onload=resolve;document.head.append(link);});}
   const wait=async predicate=>{for(let i=0;i<150&&!predicate();i++)await new Promise(r=>setTimeout(r,20));return predicate();};
   let profile={state:'ok',joined:true,public:true,bio:'',favorites:[{title:'Alpha',vndb:''}]};
   const saves=window.saves=[];
   const api=async(action,args)=>{
    if(action==='account_status')return {configured:true,loggedIn:true,email:'reader@example.com'};
    if(action==='leaderboard_profile')return {configured:true,joined:true,name:'Reader',shareGames:true};
    if(action==='leaderboard_profile_get')return profile;
    if(action==='leaderboard_profile_save'){saves.push(JSON.parse(JSON.stringify(args)));if(args.bio==='BAD')throw Error('LEADERBOARD_BIO_BLOCKED');profile={...profile,bio:args.bio,favorites:args.favorites,public:args.public};return profile;}
    if(action==='leaderboard_avatar_status')return {state:'ok',status:'none'};
    if(action==='leaderboard_banner_status')return {state:'ok',image:''};
    if(action==='profile_local')return {configured:true,joined:true,name:'Reader',shareGames:true,stats:{characters:79135,seconds:52260,words:214,streak:12},games:[],avatar:{status:'',image:''},banner:''};
    if(action==='leaderboard_library')return ['Alpha','Beta','Gamma'];
    if(action==='profile_covers')return {covers:{}};
    return null;};
   const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
   const {mountProfilePage}=await import('/profile-page.js');
   const panel=window.panel=document.createElement('div');panel.className='main';document.body.append(panel);
   await mountProfilePage(panel,{api,locale:'en',esc,toast:()=>{}});
   await wait(()=>panel.querySelector('.pcard-fig-main')&&panel.querySelector('[name=profilePublic]')&&(panel.querySelector('.pcard-cover-add .select-trigger')||panel.querySelector('[data-edit-profile]')));
   return {editMode:panel.querySelectorAll('[data-edit-profile],[aria-pressed]').length,
    fieldsBelowCard:[...panel.querySelectorAll('[data-editor] :is([name=profileBio],[data-add-favorite],[data-remove-favorite],[data-profile-public])')].length,
    openBox:!!panel.querySelector('[name=profileBio]'),invite:panel.querySelector('.pcard-banner-invite b')?.textContent||null,
    bio:panel.querySelector('[data-bio-edit]')?.textContent||null,avatar:panel.querySelector('[data-hero-avatar]').tagName,name:panel.querySelector('[data-hero-name]')?.tagName||null,
    favourites:[...panel.querySelectorAll('.pcard [data-cover-title]')].map(li=>li.dataset.coverTitle),addSlot:!!panel.querySelector('.pcard-cover-add .select-trigger')};
  })()`);
  assert.deepEqual(view,{editMode:0,fieldsBelowCard:0,openBox:false,invite:'Add a banner',bio:'Click to write a signature',avatar:'BUTTON',name:'BUTTON',favourites:['Alpha'],addSlot:true},
   'no edit mode and nothing below the card edits it; the banner invites a picture; signature, picture, name and + are on the card');

  const result=await browser.evaluate(`(async()=>{
   const wait=async predicate=>{for(let i=0;i<150&&!predicate();i++)await new Promise(r=>setTimeout(r,20));return predicate();};
   const panel=window.panel,saves=window.saves,box=()=>panel.querySelector('[name=profileBio]'),bio=()=>panel.querySelector('[data-bio-edit]')?.textContent;
   const titles=()=>[...panel.querySelectorAll('.pcard [data-cover-title]')].map(li=>li.dataset.coverTitle);
   const press=key=>box().dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));

   panel.querySelector('[data-bio-edit]').click();
   const opened=document.activeElement===box();
   box().value='One explosion a day';press('Enter');
   await wait(()=>!box()&&saves.length===1);
   const saved=bio();

   panel.querySelector('[data-bio-edit]').click();box().value='never mind';press('Escape');
   const escaped={box:!!box(),bio:bio(),saves:saves.length};

   panel.querySelector('[data-bio-edit]').click();box().value='BAD';press('Enter');
   await wait(()=>!panel.querySelector('[data-card-error]').hidden);
   const refused={kept:box()?.value,reason:panel.querySelector('[data-card-error]').textContent.length>0};
   /* leaving the box (a headless page has no focus to lose, so the event is sent) */
   box().value='Two explosions';box().dispatchEvent(new FocusEvent('blur'));
   await wait(()=>!box()&&saves.length===3);
   const blurred={bio:bio(),error:panel.querySelector('[data-card-error]').hidden};

   panel.querySelector('.pcard-cover-add .select-trigger').click();
   await wait(()=>document.querySelector('.select-popup [role=option]'));
   const offered=[...document.querySelectorAll('.select-popup [role=option]')].map(b=>b.textContent);
   const first=document.querySelector('.select-popup [role=option]'),spot=first.getBoundingClientRect(),reachable=document.elementFromPoint(spot.left+spot.width/2,spot.top+spot.height/2)===first;
   [...document.querySelectorAll('.select-popup [role=option]')].find(b=>b.textContent==='Beta').click();
   await wait(()=>saves.length===4&&titles().length===2);
   const added={favourites:titles(),count:panel.querySelector('.pcard-covers').dataset.count};
   panel.querySelector('[data-remove-favorite="0"]').click();
   await wait(()=>saves.length===5&&titles().length===1);
   const removed=titles();

   const toggle=panel.querySelector('[name=profilePublic]');toggle.checked=false;toggle.dispatchEvent(new Event('change'));
   await wait(()=>saves.length===6);
   panel.remove();
   return {opened,saved,escaped,refused,blurred,offered,reachable,added,removed,saves:saves.map(s=>({bio:s.bio,favorites:s.favorites.map(f=>f.title),public:s.public}))};
  })()`);
  assert.equal(result.opened,true,'a click on the signature opens a box with the cursor in it');
  assert.equal(result.saved,'One explosion a day','Enter saves and the card shows the new signature at once');
  assert.deepEqual(result.escaped,{box:false,bio:'One explosion a day',saves:1},'Esc puts the old signature back without saving');
  assert.deepEqual(result.refused,{kept:'BAD',reason:true},'a refused signature stays in the box with its reason');
  assert.deepEqual(result.blurred,{bio:'Two explosions',error:true},'leaving the box saves');
  assert.deepEqual(result.offered,['Beta','Gamma'],'the + list offers library games not already chosen');
  assert.equal(result.reachable,true,'the + list is not hidden under anything');
  assert.deepEqual(result.added,{favourites:['Alpha','Beta'],count:'3'});
  assert.deepEqual(result.removed,['Beta']);
  assert.deepEqual(result.saves,[
   {bio:'One explosion a day',favorites:['Alpha'],public:true},
   {bio:'BAD',favorites:['Alpha'],public:true},
   {bio:'Two explosions',favorites:['Alpha'],public:true},
   {bio:'Two explosions',favorites:['Alpha','Beta'],public:true},
   {bio:'Two explosions',favorites:['Beta'],public:true},
   {bio:'Two explosions',favorites:['Beta'],public:false}],'every save keeps the other parts as last saved');
 }finally{await browser?.stop();server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
});

/* PR #1853 review: saves go out over the network, so the reader keeps working while one is on the way. Two games taken
   off before the first save returns both stay off (each change starts from the latest one, not from the last saved
   list), and a signature typed on after Enter is not wiped out when the first save comes back; a second Enter saves it. */
test('profile card: changes made while a save is still on the way are kept',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-profile-race-'));
 let server,browser;
 try{
  server=await startWeb({call:async()=>null});
  browser=await startEdge(path.join(temp,'edge'));
  const base=`http://127.0.0.1:${server.address().port}`;
  await browser.send('Page.navigate',{url:base+'/profile-card.css'});
  for(let i=0;i<100&&!(await browser.evaluate(`document.readyState==='complete'&&!!document.head&&location.pathname.endsWith('.css')`).catch(()=>false));i++)await new Promise(r=>setTimeout(r,50));
  const result=await browser.evaluate(`(async()=>{
   for(const name of ['app.css','controls.css','leaderboard.css','profile-card.css']){const link=Object.assign(document.createElement('link'),{rel:'stylesheet',href:'/'+name});await new Promise(resolve=>{link.onload=resolve;document.head.append(link);});}
   const sleep=ms=>new Promise(r=>setTimeout(r,ms));
   const wait=async predicate=>{for(let i=0;i<150&&!predicate();i++)await sleep(20);return predicate();};
   let profile={state:'ok',joined:true,public:true,bio:'',favorites:['Alpha','Beta','Gamma'].map(title=>({title,vndb:''}))};
   /* each save waits until the test lets it through, like a slow network */
   const saves=[],gates=[];
   const release=async()=>{for(let i=0;i<10;i++){while(gates.length)gates.shift()();await sleep(30);}};
   const api=async(action,args)=>{
    if(action==='account_status')return {configured:true,loggedIn:true,email:'reader@example.com'};
    if(action==='leaderboard_profile')return {configured:true,joined:true,name:'Reader',shareGames:true};
    if(action==='leaderboard_profile_get')return profile;
    if(action==='leaderboard_profile_save'){saves.push(JSON.parse(JSON.stringify(args)));await new Promise(r=>gates.push(r));profile={...profile,bio:args.bio,favorites:args.favorites,public:args.public};return profile;}
    if(action==='leaderboard_avatar_status')return {state:'ok',status:'none'};
    if(action==='leaderboard_banner_status')return {state:'ok',image:''};
    if(action==='profile_local')return {configured:true,joined:true,name:'Reader',shareGames:true,stats:{characters:79135,seconds:52260,words:214,streak:12},games:[],avatar:{status:'',image:''},banner:''};
    if(action==='leaderboard_library')return ['Alpha','Beta','Gamma','Delta'];
    if(action==='profile_covers')return {covers:{}};
    return null;};
   const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
   const {mountProfilePage}=await import('/profile-page.js');
   const panel=document.createElement('div');panel.className='main';document.body.append(panel);
   await mountProfilePage(panel,{api,locale:'en',esc,toast:()=>{}});
   await wait(()=>panel.querySelector('.pcard-fig-main')&&panel.querySelector('[name=profilePublic]')&&panel.querySelector('[data-remove-favorite]'));
   const titles=()=>[...panel.querySelectorAll('.pcard [data-cover-title]')].map(li=>li.dataset.coverTitle);
   const removeGame=title=>panel.querySelector('.pcard [data-cover-title="'+title+'"] [data-remove-favorite]').click();
   const box=()=>panel.querySelector('[name=profileBio]'),bio=()=>panel.querySelector('[data-bio-edit]')?.textContent;
   const press=key=>box().dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));

   /* two games off, the first save still on the way */
   removeGame('Alpha');await sleep(30);removeGame('Beta');await sleep(30);
   await release();
   const games={shown:titles(),saved:profile.favorites.map(f=>f.title),sent:saves.map(s=>s.favorites.map(f=>f.title))};
   saves.length=0;

   /* Enter, then typing on while that save is on the way */
   panel.querySelector('[data-bio-edit]').click();box().value='First';press('Enter');await sleep(30);
   box().value='First and more';
   await release();
   const typedOn={box:box()?.value??null,error:panel.querySelector('[data-card-error]').hidden};
   if(box()){press('Enter');await release();}
   const typedOnSaved={bio:bio(),box:!!box()};

   /* Enter again while the save of the first Enter is on the way */
   panel.querySelector('[data-bio-edit]').click();box().value='Second';press('Enter');await sleep(30);
   box().value='Second, changed';press('Enter');
   await release();
   const enteredTwice={bio:bio(),box:!!box()};
   panel.remove();
   return {games,typedOn,typedOnSaved,enteredTwice,bioSaves:saves.map(s=>s.bio),savedBio:profile.bio,savedGames:profile.favorites.map(f=>f.title)};
  })()`);
  assert.deepEqual(result.games.shown,['Gamma'],'both games taken off stay off on the card');
  assert.deepEqual(result.games.saved,['Gamma'],'both games taken off stay off on the server');
  assert.deepEqual(result.games.sent,[['Beta','Gamma'],['Gamma']],'the second change starts from the first');
  assert.deepEqual(result.typedOn,{box:'First and more',error:true},'text typed after Enter stays in the box when the first save returns');
  assert.deepEqual(result.typedOnSaved,{bio:'First and more',box:false},'Enter then saves what was typed on');
  assert.deepEqual(result.enteredTwice,{bio:'Second, changed',box:false},'an Enter during a save is not dropped');
  assert.deepEqual(result.bioSaves,['First','First and more','Second','Second, changed']);
  assert.equal(result.savedBio,'Second, changed');
  assert.deepEqual(result.savedGames,['Gamma'],'the signature saves keep the games as last changed');
 }finally{await browser?.stop();server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
});
