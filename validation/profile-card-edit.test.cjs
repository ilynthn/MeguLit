'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 1.4.33 (店主: 「编辑资料」和下面的「资料卡内容」是两套入口，不知道去哪改；右上角空着): the 个人主页 drawer has one way
   into editing, the 编辑资料 switch on the card. Outside it nothing on the drawer edits the card; an empty banner invites
   a picture. Inside it the signature and favourite games change on the card (the add slot is MeguLit's own list, shown
   above the modal drawer so the mouse reaches it), each change is saved at once
   over the latest public switch, a refused signature stays with its reason, and 完成 shows the saved card. The sharing switch below saves over the card's latest contents. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startWeb,startEdge}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(file=>file&&fs.existsSync(file));

test('profile card: one edit entry, an empty banner invites a picture, edits on the card save at once and show after 完成',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-profile-edit-'));
 let server,browser;
 try{
  server=await startWeb({call:async()=>null});
  browser=await startEdge(path.join(temp,'edge'));
  const base=`http://127.0.0.1:${server.address().port}`;
  await browser.send('Page.navigate',{url:base+'/profile-card.css'});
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
    if(action==='leaderboard_view')return {state:'ok',local:{stats:{all:{characters:79135,seconds:52260,words:214,streak:12}}}};
    if(action==='leaderboard_library')return ['Alpha','Beta','Gamma'];
    if(action==='profile_covers')return {covers:{}};
    return null;};
   const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
   const {openProfilePanel}=await import('/profile-panel.js');
   const panel=window.panel=await openProfilePanel({api,locale:'en',esc,toast:()=>{}});
   await wait(()=>panel.querySelector('[data-edit-profile]')&&panel.querySelector('[name=profilePublic]'));
   const titles=()=>[...panel.querySelectorAll('.pcard [data-cover-title]')].map(li=>li.dataset.coverTitle);
   const view={entries:panel.querySelectorAll('[data-edit-profile]').length,label:panel.querySelector('[data-edit-profile]').textContent,
    editorsOutside:[...panel.querySelectorAll('[name=profileBio],[data-add-favorite],[data-remove-favorite],.profile-identity-form,[data-profile-public],select')].length,
    avatarEditable:panel.querySelector('[data-hero-avatar]').tagName==='BUTTON',invite:panel.querySelector('.pcard-banner-invite b')?.textContent||null,
    bio:panel.querySelector('.pcard-bio')?.textContent,favourites:titles()};
   return view;
  })()`);
  assert.deepEqual(view,{entries:1,label:'Edit profile',editorsOutside:0,avatarEditable:false,invite:'Add a banner',bio:'No signature yet',favourites:['Alpha']},'outside edit mode the card only shows; the empty banner invites a picture');
  const result=await browser.evaluate(`(async()=>{
   const wait=async predicate=>{for(let i=0;i<150&&!predicate();i++)await new Promise(r=>setTimeout(r,20));return predicate();};
   const panel=window.panel,saves=window.saves;
   const titles=()=>[...panel.querySelectorAll('.pcard [data-cover-title]')].map(li=>li.dataset.coverTitle);
   panel.querySelector('[data-edit-profile]').click();
   await wait(()=>panel.querySelector('[name=profileBio]')&&panel.querySelector('.pcard-cover-add .select-trigger'));
   const editing={pressed:panel.querySelector('[data-edit-profile]').getAttribute('aria-pressed'),label:panel.querySelector('[data-edit-profile]').textContent,
    avatarEditable:panel.querySelector('[data-hero-avatar]').tagName==='BUTTON',entries:panel.querySelectorAll('[data-edit-profile]').length,
    nativeSelectShown:[...panel.querySelectorAll('select')].some(s=>!s.hidden),addSlot:!!panel.querySelector('.pcard-cover-add .select-trigger')};

   const bio=panel.querySelector('[name=profileBio]');bio.value='One explosion a day';bio.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
   await wait(()=>saves.length===1);
   panel.querySelector('.pcard-cover-add .select-trigger').click();
   await wait(()=>document.querySelector('.select-popup [role=option]'));
   const offered=[...document.querySelectorAll('.select-popup [role=option]')].map(b=>b.textContent);
   /* the list is above the modal drawer, where the mouse reaches it */
   const first=document.querySelector('.select-popup [role=option]'),spot=first.getBoundingClientRect(),reachable=document.elementFromPoint(spot.left+spot.width/2,spot.top+spot.height/2)===first;
   [...document.querySelectorAll('.select-popup [role=option]')].find(b=>b.textContent==='Beta').click();
   await wait(()=>saves.length===2&&titles().length===2);
   const added={favourites:titles(),count:panel.querySelector('.pcard-covers').dataset.count};
   panel.querySelector('[data-remove-favorite="0"]').click();
   await wait(()=>saves.length===3&&titles().length===1);
   const removed=titles();

   const bio2=panel.querySelector('[name=profileBio]');bio2.value='BAD';bio2.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
   await wait(()=>!panel.querySelector('[data-card-error]').hidden);
   const refused={kept:panel.querySelector('[name=profileBio]')?.value,reason:panel.querySelector('[data-card-error]').textContent.length>0};
   panel.querySelector('[data-edit-profile]').click();
   await wait(()=>saves.length===5);await new Promise(r=>setTimeout(r,50));
   const stayed=panel.querySelector('[data-edit-profile]').getAttribute('aria-pressed');
   panel.querySelector('[name=profileBio]').value='One explosion a day';
   panel.querySelector('[data-edit-profile]').click();
   await wait(()=>!panel.querySelector('[name=profileBio]'));
   const done={pressed:panel.querySelector('[data-edit-profile]').getAttribute('aria-pressed'),bio:panel.querySelector('.pcard-bio')?.textContent,favourites:titles(),
    editorsOutside:[...panel.querySelectorAll('[name=profileBio],[data-add-favorite],[data-remove-favorite]')].length};

   const box=panel.querySelector('[name=profilePublic]');box.checked=false;box.dispatchEvent(new Event('change'));
   await wait(()=>saves.length===6);
   panel.close();
   return {editing,offered,reachable,added,removed,refused,stayed,done,saves:saves.map(s=>({bio:s.bio,favorites:s.favorites.map(f=>f.title),public:s.public}))};
  })()`);
  assert.deepEqual(result.editing,{pressed:'true',label:'Done',avatarEditable:true,entries:1,nativeSelectShown:false,addSlot:true},'the same switch turns into 完成; the add slot is MeguLit\'s own list');
  assert.deepEqual(result.offered,['Beta','Gamma'],'the list offers library games not already chosen');
  assert.equal(result.reachable,true,'the add list is not hidden under the modal drawer');
  assert.deepEqual(result.added,{favourites:['Alpha','Beta'],count:'3'});
  assert.deepEqual(result.removed,['Beta']);
  assert.deepEqual(result.refused,{kept:'BAD',reason:true},'a refused signature stays in the box with its reason');
  assert.equal(result.stayed,'true','完成 does not leave while the signature is refused');
  assert.deepEqual(result.done,{pressed:'false',bio:'One explosion a day',favourites:['Beta'],editorsOutside:0},'after 完成 the card shows what was saved');
  assert.deepEqual(result.saves,[
   {bio:'One explosion a day',favorites:['Alpha'],public:true},
   {bio:'One explosion a day',favorites:['Alpha','Beta'],public:true},
   {bio:'One explosion a day',favorites:['Beta'],public:true},
   {bio:'BAD',favorites:['Beta'],public:true},
   {bio:'BAD',favorites:['Beta'],public:true},
   {bio:'One explosion a day',favorites:['Beta'],public:false}],'every save keeps the other parts as last saved');
 }finally{await browser?.stop();server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
});
