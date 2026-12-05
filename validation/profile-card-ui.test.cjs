'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 1.4.32 the profile card in headless Edge: your own banner can be added (3:1 crop, WebP upload) and removed from the
   个人主页 drawer; another reader's card shows only what the service returned as public; the "sharing is on" corner
   card shows when the service says it applied the default, marks it seen, and does not show otherwise. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startWeb,startEdge}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(file=>file&&fs.existsSync(file));
const STYLES=`for(const name of ['background-crop.css','controls.css','leaderboard.css','profile-card.css']){const link=Object.assign(document.createElement('link'),{rel:'stylesheet',href:'/'+name});await new Promise(resolve=>{link.onload=resolve;document.head.append(link);});}`;
const wait=`const wait=async predicate=>{for(let i=0;i<150&&!predicate();i++)await new Promise(r=>setTimeout(r,20));return predicate();};`;

test('profile card: banner upload and removal, another reader shows only public parts, the sharing notice once',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-profile-card-'));
 let server,browser;
 try{
  server=await startWeb({call:async()=>null});
  browser=await startEdge(path.join(temp,'edge'));
  const base=`http://127.0.0.1:${server.address().port}`;
  await browser.send('Page.navigate',{url:base+'/profile-card.css'});
  for(let i=0;i<100&&!(await browser.evaluate(`document.readyState==='complete'&&!!document.head&&location.pathname.endsWith('.css')`).catch(()=>false));i++)await new Promise(r=>setTimeout(r,50));
  /* your own drawer: the empty banner's invitation opens edit mode and adds a banner through the crop window; change / remove then sit on the banner */
  const own=await browser.evaluate(`(async()=>{${STYLES}${wait}
   const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=600;const ctx=canvas.getContext('2d');ctx.fillStyle='#5a2030';ctx.fillRect(0,0,1200,600);ctx.fillStyle='#edb56e';ctx.fillRect(400,200,400,200);
   const png=await new Promise(resolve=>canvas.toBlob(resolve));
   const originalClick=HTMLInputElement.prototype.click;
   HTMLInputElement.prototype.click=function(){if(this.type!=='file')return originalClick.call(this);const files=new DataTransfer();files.items.add(new File([png],'banner.png',{type:'image/png'}));this.files=files.files;this.dispatchEvent(new Event('change'));};
   window.calls=[];
   const api=async(action,args)=>{window.calls.push(action);
    if(action==='account_status')return {configured:true,loggedIn:true,email:'reader@example.com'};
    if(action==='leaderboard_profile')return {configured:true,joined:true,name:'Reader',shareGames:true};
    if(action==='leaderboard_profile_get')return {state:'ok',joined:true,public:true,bio:'hello',favorites:[{title:'ATRI -My Dear Moments-'}]};
    if(action==='leaderboard_avatar_status')return {state:'ok',status:'none'};
    if(action==='leaderboard_banner_status')return {state:'ok',banner:null,image:''};
    if(action==='leaderboard_banner_set'){window.bannerUpload=args.data;return {state:'ok',status:'approved',image:args.data};}
    if(action==='leaderboard_banner_remove')return {state:'ok'};
    if(action==='leaderboard_view')return {state:'ok',local:{stats:{all:{characters:12345,seconds:7260,words:12,streak:3}}}};
    if(action==='profile_covers')return {covers:{}};
    if(action==='leaderboard_library')return [];
    return null;};
   const toasts=[];const profile=await import('/profile-panel.js');
   const panel=await profile.openProfilePanel({api,locale:'en',esc:s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),toast:m=>toasts.push(m)});
   await wait(()=>panel.querySelector('[data-banner-pick]'));
   const before={image:!!panel.querySelector('.pcard-banner img'),add:panel.querySelector('[data-banner-pick] b')?.textContent,remove:!!panel.querySelector('[data-banner-remove]'),
    figure:panel.querySelector('.pcard-fig-main b')?.textContent,favourite:panel.querySelector('[data-cover-title]')?.dataset.coverTitle};
   panel.querySelector('[data-banner-pick]').click();
   const crop=await wait(()=>document.querySelector('.avatar-crop.is-banner [data-ok]'));
   const frame=document.querySelector('.avatar-crop.is-banner .megulit-crop-stage i').getBoundingClientRect();
   document.querySelector('.avatar-crop [data-ok]').click();
   await wait(()=>panel.querySelector('.pcard-banner img'));
   const bytes=atob((window.bannerUpload||'').split(',')[1]||'');
   const img=new Image();img.src=window.bannerUpload||'';await img.decode().catch(()=>{});
   const after={image:panel.querySelector('.pcard-banner img')?.src===window.bannerUpload,change:panel.querySelector('[data-banner-pick]')?.textContent,remove:!!panel.querySelector('[data-banner-remove]'),
    webp:bytes.slice(0,4)==='RIFF'&&bytes.slice(8,12)==='WEBP',size:[img.naturalWidth,img.naturalHeight],fits:bytes.length<=160*1024,frameRatio:Math.round(frame.width/frame.height*10)/10,toast:toasts.at(-1)};
   panel.querySelector('[data-banner-remove]').click();
   await wait(()=>!panel.querySelector('.pcard-banner img'));
   const removed={image:!!panel.querySelector('.pcard-banner img'),add:panel.querySelector('[data-banner-pick] b')?.textContent,called:window.calls.includes('leaderboard_banner_remove'),toast:toasts.at(-1)};
   panel.close();
   return {crop:!!crop,before,after,removed};
  })()`);
  assert.deepEqual(own,{crop:true,
   before:{image:false,add:'Add a banner',remove:false,figure:'12,345',favourite:'ATRI -My Dear Moments-'},
   after:{image:true,change:'Change banner',remove:true,webp:true,size:[960,320],fits:true,frameRatio:3,toast:'Banner updated'},
   removed:{image:false,add:'Add a banner',called:true,toast:'Banner removed'}});

  /* another reader: the card shows what the service returned, and leaves out what it did not */
  const other=await browser.evaluate(`(async()=>{${wait}
   const social=await import('/leaderboard-social.js'),view=await import('/leaderboard-view.js');
   const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
   const banner='data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
   const shared={state:'ok',pid:'0123456789abcdef',name:'Haibara',avatar:null,banner:'b'.repeat(32),banners:{['b'.repeat(32)]:banner},bio:'one chapter a day',favorites:[{title:'サクラノ詩'}],
    recent:[{title:'サクラノ詩',last:0}],games:[{title:'サクラノ詩',characters:620000,seconds:1}],stats:{characters:1284000,seconds:3600,words:7,streak:2},level:23,element:'',followers:4,following:false,me:false,canFollow:true,avatars:{}};
   const read=()=>{const d=document.querySelector('.pcard-dialog');return {name:d.querySelector('.pcard-name')?.textContent,banner:d.querySelector('.pcard-banner img')?.getAttribute('src')===banner,
    level:d.querySelector('.pcard-rank b')?.textContent,bio:d.querySelector('.pcard-bio')?.textContent,figure:d.querySelector('.pcard-fig-main b')?.textContent,
    favourites:[...d.querySelectorAll('[data-cover-title]')].map(li=>li.dataset.coverTitle),games:[...d.querySelectorAll('.pcard-game-title')].map(e=>e.textContent),
    sections:[...d.querySelectorAll('.pcard-section h4')].map(h=>h.textContent),follow:d.querySelector('[data-follow]')?.textContent||null};};
   const open=async card=>{social.openProfileCard({pid:'0123456789abcdef',name:'Haibara'},{api:async a=>a==='leaderboard_card'?card:a==='profile_covers'?{covers:{}}:null,locale:'en',esc,toast:()=>{},avatarHTML:view.avatarHTML});
    await wait(()=>document.querySelector('.pcard-dialog .pcard-fig-main, .pcard-dialog .lb-note:not(:empty)')&&document.querySelector('.pcard-dialog .lb-note')?.textContent!=='…');await new Promise(r=>setTimeout(r,50));const out=read();document.querySelector('.pcard-dialog').close();await wait(()=>!document.querySelector('.pcard-dialog'));return out;};
   const full=await open(shared);
   const unshared=await open({...shared,games:[],recent:[],banner:null,banners:{}});
   const hidden=await open({state:'private'});
   return {full,unshared,hidden};
  })()`);
  assert.deepEqual(other.full,{name:'Haibara',banner:true,level:'23',bio:'one chapter a day',figure:'1,284,000',favourites:['サクラノ詩'],games:['サクラノ詩'],sections:['Favourite games','Most read','Reading lately'],follow:'Follow'});
  assert.deepEqual(other.unshared,{...other.full,banner:false,games:[],sections:['Favourite games']},'no games, no recent, no banner when not public');
  assert.deepEqual(other.hidden,{name:'Haibara',banner:false,favourites:[],games:[],sections:[],follow:null},'a private reader shows only the name from the row');

  /* the corner card: shown when the service applied the default (and marked seen at once), not when it was already done */
  const notice=await browser.evaluate(`(async()=>{
   const calls=[];let state='done';
   const api=async(action)=>{calls.push(action);return action==='sharing_defaults'?{state,shared:{leaderboard:true,games:true,profile:true}}:{state:'ok'};};
   const mod=await import('/sharing-notice.js?fresh');
   const done=await mod.showSharingNotice({api,locale:'zh',esc:String});
   const quiet={shown:!!document.querySelector('.sharing-notice'),calls:[...calls]};
   state='notice';calls.length=0;
   const fresh=await import('/sharing-notice.js?again');
   await fresh.showSharingNotice({api,locale:'zh',esc:String,openProfile:()=>{}});
   const card=document.querySelector('.sharing-notice');
   const shown={shown:!!card,items:card?.querySelectorAll('li').length,where:card?.querySelector('.sharing-notice-where')?.textContent,calls:[...calls]};
   card?.querySelector('[data-ok]').click();await new Promise(r=>setTimeout(r,300));
   calls.length=0;await fresh.showSharingNotice({api,locale:'zh',esc:String});
   return {done:done===null,quiet,shown,closed:!document.querySelector('.sharing-notice'),again:calls};
  })()`);
  assert.deepEqual(notice,{done:true,quiet:{shown:false,calls:['sharing_defaults']},
   shown:{shown:true,items:3,where:'不想公开的话，点右上角头像 › 共享与隐私，随时可以关掉。',calls:['sharing_defaults','sharing_notice_seen']},closed:true,again:[]});
 }finally{await browser?.stop();server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
});

/* one page in headless Edge for the checks below */
async function withPage(run){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-profile-card-'));
 let server,browser;
 try{
  server=await startWeb({call:async()=>null});
  browser=await startEdge(path.join(temp,'edge'));
  await browser.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/profile-card.css`});
  return await run(browser);
 }finally{await browser?.stop();server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
}

test('signing in from any entry (here the leaderboard\'s form, which only repaints) applies sharing and shows the notice',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const result=await withPage(browser=>browser.evaluate(`(async()=>{
  const calls=[];let noticeBeforeRepaint=null;
  const api=async action=>{calls.push(action);
   if(action==='account_password_login')return {ok:true};
   if(action==='sharing_defaults')return {state:'notice',shared:{leaderboard:true,games:true,profile:true}};
   return {state:'ok'};};
  const {mountEmailLogin}=await import('/account-ui.js');
  const box=document.createElement('div');document.body.append(box);
  await new Promise(done=>{
   mountEmailLogin(box,{api,locale:'en',esc:String,toast:()=>{},onDone:()=>{noticeBeforeRepaint=!!document.querySelector('.sharing-notice');done();}});
   box.querySelector('[data-mode="password"]').click();
   box.querySelector('[data-login-id]').value='reader';box.querySelector('[data-login-password]').value='secret';
   box.querySelector('[data-password-login]').click();
  });
  return {calls,noticeBeforeRepaint,items:document.querySelectorAll('.sharing-notice li').length};
 })()`));
 assert.deepEqual(result,{calls:['account_password_login','sharing_defaults','sharing_notice_seen'],noticeBeforeRepaint:true,items:3});
});

test('a favourite whose library cover is adult keeps the tag on a card and is veiled while adult content is off',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const result=await withPage(browser=>browser.evaluate(`(async()=>{${wait}
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
  const nsfw=await import('/nsfw.js');nsfw.initNsfw({api:async a=>a==='nsfw_state'?{on:false,setting:false}:null,locale:'en'});
  const social=await import('/leaderboard-social.js'),view=await import('/leaderboard-view.js');
  const card={state:'ok',pid:'0123456789abcdef',name:'Haibara',avatar:null,banner:null,banners:{},bio:'',favorites:[{title:'Adult'},{title:'Safe'}],recent:[],games:[],
   stats:{characters:1,seconds:1,words:0,streak:0},level:1,element:'',followers:0,following:false,me:false,canFollow:false,avatars:{}};
  social.openProfileCard({pid:'0123456789abcdef',name:'Haibara'},{api:async a=>a==='leaderboard_card'?card:a==='profile_covers'?{covers:{Adult:png+'#r18',Safe:png}}:null,locale:'en',esc:String,toast:()=>{},avatarHTML:view.avatarHTML});
  await wait(()=>document.querySelectorAll('.pcard-dialog .pcard-cover img').length===2&&document.querySelector('.pcard-dialog .nsfw-veil'));
  const cover=title=>{const img=document.querySelector('.pcard-dialog [data-cover-title="'+title+'"] img');return img?{tagged:img.getAttribute('src').endsWith('#r18'),veiled:img.classList.contains('nsfw-masked')&&!!img.nextElementSibling?.classList.contains('nsfw-veil')}:null;};
  return {adult:cover('Adult'),safe:cover('Safe')};
 })()`));
 assert.deepEqual(result,{adult:{tagged:true,veiled:true},safe:{tagged:false,veiled:false}});
});
