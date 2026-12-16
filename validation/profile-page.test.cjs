// SPDX-License-Identifier: GPL-3.0-or-later
/* 个人主页 is a page of its own (2026-12-07, 店主: 上面留空还是没解决 整体抽屉形式太奇怪了 … 不如给个人主页单开一个页面呢;
   社区页「我的主页」和「编辑个人主页」硬边框也丑). The real app in headless Edge, with the real local service and the
   profile / relay actions answered here: every way in (the picture at the right of the top bar, Settings → 个人主页, and on
   the 社区 page the same top-bar 个人主页 and 编辑个人主页) opens the page, never a drawer; the card starts at the top of the page;
   2026-12-16 the 社区 page no longer has its own 我的主页 chip (owner: the top bar already has 个人主页), so it is not a way in;
   the signature, the favourite games and the banner are edited on the card and saved with the same values as before;
   each sharing switch shows at once what others see; another reader's page is read-only. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const OTHER='0123456789abcdef';

function relay(){
 const calls=[];
 const stats={characters:79198,seconds:24060,words:14,streak:8,reviews:3,study:1};
 const now=Math.floor(Date.now()/1000);
 const profile={state:'ok',joined:true,public:true,bio:'',favorites:[{title:'Alpha',vndb:''}]};
 const answers={
  account_status:()=>({configured:true,loggedIn:true,email:'reader@example.com'}),
  account_me:()=>({email:'reader@example.com',username:'',hasPassword:false}),
  leaderboard_profile:()=>({configured:true,joined:true,name:'魚魚棟',shareGames:true}),
  /* the card's first frame: what this PC has (the same numbers as leaderboard_view's local part below) */
  profile_local:()=>({configured:true,joined:true,name:'魚魚棟',shareGames:true,account:true,stats,currentStreak:8,games:[{title:'Alpha',characters:52000,seconds:16000,last:now-7200},{title:'Beta',characters:21000,seconds:6000,last:now-86400*3}],avatar:{status:'',image:''},banner:''}),
  leaderboard_profile_get:()=>({...profile}),
  leaderboard_profile_save:r=>Object.assign(profile,{bio:r.bio,favorites:r.favorites,public:r.public}),
  leaderboard_avatar_status:()=>({state:'ok',status:'none'}),
  leaderboard_banner_status:()=>({state:'ok',image:''}),
  leaderboard_banner_set:r=>({state:'ok',status:'approved',image:r.data}),
  reader_class_get:()=>({element:''}),
  leaderboard_library:()=>['Alpha','Beta','Gamma'],
  profile_covers:()=>({covers:{}}),
  profile_chip:()=>({name:'魚魚棟',self:{avatar:null},avatars:{}}),
  sharing_defaults:()=>({state:'done'}),
  leaderboard_card:r=>({state:'ok',pid:r.pid,name:'加持',level:12,element:'',bio:'今天也在读',followers:3,following:false,canFollow:true,me:false,avatars:{},
   stats:{characters:5021,seconds:720,words:4,streak:2},favorites:[{title:'Gamma'}],games:[{title:'Gamma',characters:5021,seconds:720}],recent:[{title:'Gamma',last:now-3600}],banners:{},banner:''}),
  leaderboard_view:r=>({state:'ok',configured:true,account:true,joined:true,name:'魚魚棟',tab:r.tab||'board',self:{avatar:null},avatars:{},
   board:{state:'ok',entries:[{rank:1,pid:OTHER,name:'加持',value:720,level:12},{rank:2,pid:'fedcba9876543210',name:'魚魚棟',value:600,level:8,me:true}],me:{rank:2,value:600}},
   local:{stats:{all:stats,week:stats,month:stats},currentStreak:8,totals:{words:14},games:[{title:'Alpha',characters:52000,seconds:16000,last:now-7200},{title:'Beta',characters:21000,seconds:6000,last:now-86400*3}]},
   social:{state:'ok',following:[],kindred:[],avatars:{}}})
 };
 return {calls,profile,answers};
}

async function openApp(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-profile-page-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const real=startService(root),fake=relay();let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await real.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 const service={warm:real.warm,call:async request=>{const answer=fake.answers[request.action];if(!answer)return real.call(request);fake.calls.push(JSON.parse(JSON.stringify(request)));return answer(request);}};
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(`(async()=>{window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
  window.__wait=async(read,what)=>{const deadline=Date.now()+20000;let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
  window.__quiet=()=>document.querySelectorAll('dialog[open]').forEach(d=>{try{d.close();}catch{}d.remove();});
  /* the page as the reader sees it: drawn, with no drawer or other window over it, the card's distance from the top */
  window.__profile=async()=>{const page=await __wait(()=>document.querySelector('#main .profile-page:not(.is-other) .pcard .pcard-fig-main')&&document.querySelector('#main [name=profilePublic]')&&document.querySelector('#main .profile-page'),'the 个人主页 page');
   /* the page slides in; measured once its entrance has finished */
   await Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().endTime!==Infinity).map(a=>a.finished.catch(()=>{})));await __sleep(100);const main=document.querySelector('#main').getBoundingClientRect(),first=page.querySelector('.pcard').getBoundingClientRect();
   return {page:true,drawers:document.querySelectorAll('dialog.profile-panel,.profile-panel').length,windows:document.querySelectorAll('dialog[open]').length,gap:Math.round(first.top-main.top),
    topMe:document.querySelector('[data-top-me]').getAttribute('aria-current')};};
  return 1;})()`);
 return {browser,fake};
}

test('every way in opens the 个人主页 page, which starts at the top and has no drawer',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser}=await openApp(t);
 const page={page:true,drawers:0,windows:0,topMe:'page'};
 const pick=r=>({page:r.page,drawers:r.drawers,windows:r.windows,topMe:r.topMe});

 const fromTop=await browser.evaluate(`(async()=>{__quiet();await window.__megulitTest.navigate('home');__quiet();(await __wait(()=>document.querySelector('[data-top-me]'),'the top bar picture')).click();return __profile();})()`);
 assert.deepEqual(pick(fromTop),page,'the picture at the right of the top bar');
 assert.ok(fromTop.gap<32,`the card starts at the top of the page, not under an empty strip (${fromTop.gap} px)`);

 const fromSettings=await browser.evaluate(`(async()=>{__quiet();await window.__megulitTest.navigate('settings');__quiet();
  const row=await __wait(()=>document.querySelector('.settings-nav [data-section="personal"]'),'the 个人主页 row');row.closest('details').open=true;
  const out=row.classList.contains('settings-nav-out')&&!!row.querySelector('svg');row.click();const r=await __profile();
  let stored='';try{stored=localStorage.getItem('megulit-settings-section');}catch{}return {...r,navRow:out,stored};})()`);
 assert.deepEqual(pick(fromSettings),page,'Settings → 个人主页');
 assert.equal(fromSettings.navRow,true,'个人主页 in the settings nav is a row that leads out, with an arrow');
 assert.equal(fromSettings.stored,'online','coming back to Settings shows 联网服务, not a bounce to the page');

 for(const entry of ['[data-top-me]','[data-lb-profile]']){
  const r=await browser.evaluate(`(async()=>{__quiet();await window.__megulitTest.navigate('leaderboard');__quiet();
   await __wait(()=>document.querySelector('.leaderboard-page [data-lb-profile]'),'the 社区 page');const chips=document.querySelectorAll('.leaderboard-page :is(.lb-mychip,[data-lb-me])').length;
   const b=await __wait(()=>document.querySelector('${entry}'),'${entry}');await __sleep(300);const cs=getComputedStyle(b);
   const look={radius:cs.borderTopLeftRadius,blur:cs.backdropFilter.includes('blur'),clip:cs.clipPath};b.click();return {...(await __profile()),look,chips};})()`);
  assert.deepEqual(pick(r),{...page,topMe:'page'},entry+' on the 社区 page');
  assert.equal(r.chips,0,'the 社区 page has no 我的主页 chip of its own');
  if(entry==='[data-lb-profile]')assert.deepEqual(r.look,{radius:'999px',blur:true,clip:'none'},entry+' is a frosted glass capsule, not a hard-edged box');
 }
});

test('the card is edited in place on the page and saves the same values; the switches show what others see',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser,fake}=await openApp(t);
 await browser.evaluate(`(async()=>{__quiet();await window.__megulitTest.navigate('home');__quiet();document.querySelector('[data-top-me]').click();await __profile();return 1;})()`);
 const saves=()=>fake.calls.filter(c=>c.action==='leaderboard_profile_save').map(({bio,favorites,public:open})=>({bio,favorites:favorites.map(f=>f.title),public:open}));
 /* 2026-12-13 (CI of d1ce7c2b8: the second save was not there yet) the card shows a change before its save is back (PR #1853),
    so the save can reach the service after the card has changed: what was saved is read once the saves have come in */
 const saved=async count=>{const deadline=Date.now()+20000;while(saves().length<count){if(Date.now()>deadline)assert.fail(`${saves().length} of ${count} saves reached the service`);await new Promise(r=>setTimeout(r,50));}return saves();};

 /* the signature: click, type, Enter; the card shows it at once */
 const bio=await browser.evaluate(`(async()=>{const card=document.querySelector('#main .pcard');card.querySelector('[data-bio-edit]').click();
  const box=card.querySelector('[name=profileBio]');box.value='一日一爆裂';box.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await __wait(()=>!card.querySelector('[name=profileBio]'),'the signature saved');return card.querySelector('[data-bio-edit]').textContent;})()`);
 assert.equal(bio,'一日一爆裂');

 /* a favourite game from the + slot */
 const games=await browser.evaluate(`(async()=>{const card=document.querySelector('#main .pcard');(await __wait(()=>card.querySelector('.pcard-cover-add .select-trigger'),'the + slot')).click();
  const option=await __wait(()=>[...document.querySelectorAll('.select-popup [role=option]')].find(b=>b.textContent==='Beta'),'Beta in the list');option.click();
  await __wait(()=>card.querySelectorAll('[data-cover-title]').length===2,'two games on the card');return [...card.querySelectorAll('[data-cover-title]')].map(li=>li.dataset.coverTitle);})()`);
 assert.deepEqual(games,['Alpha','Beta']);
 assert.deepEqual(await saved(2),[{bio:'一日一爆裂',favorites:['Alpha'],public:true},{bio:'一日一爆裂',favorites:['Alpha','Beta'],public:true}],'each save keeps the other parts as last saved');
 assert.deepEqual(fake.calls.filter(c=>c.action==='leaderboard_profile_save').at(-1).favorites,[{title:'Alpha',vndb:''},{title:'Beta',vndb:''}],'the games keep their stored shape');

 /* the banner: pick, crop 3:1, upload as WebP; the card shows it */
 const banner=await browser.evaluate(`(async()=>{const canvas=document.createElement('canvas');canvas.width=900;canvas.height=300;const ctx=canvas.getContext('2d');ctx.fillStyle='#7a2433';ctx.fillRect(0,0,900,300);
  const png=await new Promise(r=>canvas.toBlob(r));const click=HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click=function(){if(this.type!=='file')return click.call(this);const files=new DataTransfer();files.items.add(new File([png],'banner.png',{type:'image/png'}));this.files=files.files;this.dispatchEvent(new Event('change'));};
  document.querySelector('#main [data-banner-pick]').click();(await __wait(()=>document.querySelector('.avatar-crop.is-banner [data-ok]'),'the crop window')).click();
  const img=await __wait(()=>document.querySelector('#main .pcard-banner img'),'the banner on the card');HTMLInputElement.prototype.click=click;return img.getAttribute('src');})()`);
 const sent=fake.calls.find(c=>c.action==='leaderboard_banner_set');
 assert.match(sent?.data||'',/^data:image\/webp;base64,/,'the banner goes up as WebP, as before');
 assert.equal(banner,sent.data,'the card shows the banner at once');

 const beforeSwitch=saves().length;
 /* what others see: turning the card's switch off veils the parts it hides and the row says 仅自己; 别人看到的 draws the
    card as a visitor gets it */
 const seen=await browser.evaluate(`(async()=>{const page=document.querySelector('#main .profile-page'),pill=name=>page.querySelector('[name='+name+']').closest('.settings-row').querySelector('.pp-see')?.textContent;
  const before={card:page.dataset.seeCard,pill:pill('profilePublic'),games:pill('leaderboardShareGames')};
  const veil=()=>getComputedStyle(page.querySelector('.pcard-figs'),'::before').backdropFilter;
  const plain=veil();page.querySelector('[name=profilePublic]').click();await __wait(()=>page.dataset.seeCard==='off','the card switch off');await __sleep(300);
  const off={card:page.dataset.seeCard,pill:pill('profilePublic'),veiled:veil().includes('blur')&&!plain.includes('blur')};
  page.querySelector('[data-pp-view=visitor]').click();await __sleep(100);
  const visitor={body:getComputedStyle(page.querySelector('.pcard-body')).display,note:getComputedStyle(page.querySelector('[data-note=card]')).display,
   edit:[...page.querySelectorAll('.pcard [data-banner-pick],.pcard .pcard-cover-add')].some(el=>el.checkVisibility())};
  page.querySelector('[data-pp-view=self]').click();page.querySelector('[name=profilePublic]').click();await __wait(()=>page.dataset.seeCard==='on','the card switch on');
  return {before,off,visitor,after:{card:page.dataset.seeCard,pill:pill('profilePublic')}};})()`);
 assert.deepEqual(seen,{before:{card:'on',pill:'公开',games:'公开'},off:{card:'off',pill:'仅自己',veiled:true},
  visitor:{body:'none',note:'block',edit:false},after:{card:'on',pill:'公开'}});
 assert.deepEqual((await saved(beforeSwitch+2)).slice(beforeSwitch).map(s=>s.public),[false,true],'the switch saves through the same store as the card');
});

test('another reader\'s 个人主页 is the same page, read-only',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser}=await openApp(t);
 const other=await browser.evaluate(`(async()=>{__quiet();await window.__megulitTest.navigate('leaderboard');__quiet();
  (await __wait(()=>document.querySelector('[data-lb-person][data-pid="${OTHER}"]'),'the other reader')).click();
  const page=await __wait(()=>document.querySelector('#main .profile-page.is-other')&&document.querySelector('#main .pcard.is-other .pcard-figs')&&document.querySelector('#main .profile-page.is-other'),'their page');
  return {name:page.querySelector('.pcard-name').textContent,bio:page.querySelector('.pcard-bio').textContent,follow:page.querySelector('[data-follow]')?.textContent||null,
   edit:page.querySelectorAll('[data-bio-edit],[data-banner-pick],[data-hero-avatar],[data-hero-name],[data-add-favorite],[data-remove-favorite],[name=profilePublic]').length,
   drawers:document.querySelectorAll('dialog.profile-panel,dialog.pcard-dialog').length,windows:document.querySelectorAll('dialog[open]').length,
   sections:[...page.querySelectorAll('.pcard-section h4')].map(h=>h.textContent),topMe:document.querySelector('[data-top-me]').getAttribute('aria-current')};})()`);
 assert.deepEqual(other,{name:'加持',bio:'今天也在读',follow:'关注',edit:0,drawers:0,windows:0,sections:['最喜欢的游戏','读得最多','最近在玩'],topMe:null});
});
