// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {GameStyleSync}=require('../core/game-style-sync.cjs'),tools=require('../core/game-profile.js');
const {localCapsule}=require('../core/profiles/defaults.cjs');
const capsule=require('../web/reader/modules/capsule.js');
const root=path.join(__dirname,'..'),base='http://megulit.test/web/reader/index.html';

test('the capsule inherits the local appearance defaults and stays out of imported text and placement',()=>{
 assert.deepEqual(capsule.appearance({},localCapsule),{size:'m',opacity:.6,expand:'hover'});
 assert.deepEqual(capsule.appearance({size:'x',opacity:2,expand:'none'}),{size:'m',opacity:1,expand:'hover'});
 assert.deepEqual(capsule.appearance({size:'s',opacity:.29,expand:'click'}),{size:'s',opacity:.3,expand:'click'});
 const prefs=capsule.profile({...capsule.clean({style:'c',c:{corner:'br'}}),...capsule.appearance({size:'s'})});
 for(const api of [tools,require('../web/reader/modules/game-profile.js')]){
  assert.deepEqual(api.pick(prefs),prefs);
  for(const part of ['text','position','embed','base'])assert.deepEqual(api.pick(prefs,part),{});
 }
});

test('a drag leaves calibration untouched and the same work file and history retain the confirmed appearance',t=>{
 const config=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'megulit-capsule-'));
 t.after(()=>fs.rmSync(config,{recursive:true,force:true}));
 const a='a'.repeat(64),b='b'.repeat(64),events=[];
 const open=(key)=>{const sync=new GameStyleSync({config},m=>events.push(m));
  sync.configure({},{gameProcessId:1,gameStarted:'1',gameStyleKey:key});return sync;};
 const sync=open(a),before=sync.effective(null);
 assert.equal(sync.saveProfile({capsuleX:.35,japaneseSize:70},'capsule',a),true);
 assert.equal(sync.profile.textSavedAt,0);assert.equal(sync.profile.positionSavedAt,0);
 assert.deepEqual(sync.effective(sync.profile),{...before,capsuleX:.35});
 assert.equal(sync.saveProfile({japaneseSize:45,capsuleSize:'s',capsuleOpacity:.35,capsuleExpand:'click'},'all',a),true);
 assert.equal(sync.saveProfile({capsuleSize:'l'},'all',a),true);
 const same=open(a);
 assert.equal(same.profile.prefs.japaneseSize,45);assert.equal(same.profile.prefs.capsuleX,.35);
 assert.equal(same.profile.prefs.capsuleSize,'l');assert.equal(same.profile.history[1].prefs.capsuleSize,'s');
 assert.equal(events.at(-1).gameStyleEffectivePrefs.capsuleOpacity,.35);
 open(b);assert.equal(events.at(-1).gameStyleEffectivePrefs.capsuleSize,undefined);
});

let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const frames=p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const work=(p,key,prefs={})=>p.evaluate(([key,prefs])=>window.readerEvent({type:'gameStyleStatus',gameStyleState:'profile',
 gameStyleKey:key,gameStyleIdentity:'launch-'+key,gameStyleEffectivePrefs:prefs}),[key,prefs]);
const reply=(p,state,index)=>p.evaluate(([state,index])=>{
 const m=window.saves.at(index);
 window.readerEvent({type:'gameStyleStatus',gameStyleState:state,gameStyleSaveId:m.saveId,
  gameStyleKey:m.key,gameStyleEffectivePrefs:m.prefs,gameStyleSavedAt:Date.now()});
},[state,index]);
const bind=async(p,profile)=>{
 await p.waitForFunction(()=>window.__MEGULIT_READER_READY__);
 await p.evaluate(()=>window.readerEvent({type:'bound',bound:true,regionAck:true,interfaceMode:'translation'}));
 await work(p,'one',profile);
 await p.waitForFunction(()=>window.__megulitCapsule?.state().visible&&+getComputedStyle(document.querySelector('.mg-cap-b')).opacity>0);
 await p.evaluate(()=>document.fonts.ready);
};
const prefs=p=>p.evaluate(()=>window.__megulitCapsule.prefs());
const reader=(name,run)=>test(name,{skip:!chromium&&'no playwright-core'},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1.5,reducedMotion:'reduce'});
  await p.route('**/*',route=>{
   const url=new URL(route.request().url()),f=path.join(root,decodeURIComponent(url.pathname));
   return url.origin===new URL(base).origin&&f.startsWith(path.join(root,'web')+path.sep)&&fs.existsSync(f)
    ?route.fulfill({path:f}):route.fulfill({status:404,body:''});
  });
  await p.addInitScript(capsule=>{
   const callbacks=[];window.saves=[];window.glass=[];
   if(!localStorage.getItem('megulit-capsule'))localStorage.setItem('megulit-capsule',JSON.stringify({a:{x:.35}}));
   window.__TAURI_INTERNALS__={transformCallback:f=>callbacks.push(f),invoke:async(cmd,args)=>{
    if(args?.event==='reader-event')window.readerEvent=payload=>callbacks[args.handler-1]({payload});
    if(cmd!=='service')return;
    const {action,message:m}=args.request;
    if(action==='home')return {preferences:{language:'zh'},games:[]};
    if(action==='ui_state')return {'megulit-onboarding':JSON.stringify({stopped:true})};
    if(action==='reader_bootstrap')return {engines:[],native:{new_game_tip:false},readerLayout:{capsule}};
    if(action!=='reader_message')return {};
    if(m.type==='gameStyleConfirm')window.saves.push(m);
    if(m.type==='galGlass')window.glass.push(m.rects);
    if(m.type==='configure')return {replies:[{method:'configured',args:[true,'',m.configureId]}]};
    if(m.type==='galHitRegions'){
     if(window.holdRegion&&m.seq){window.pendingRegion=m;return {replies:[]};}
     window.regions=m.regions;
     if(m.seq)return {replies:[{method:'galStatus',args:[{type:'regionShown',seq:m.seq}]}]};
    }
    return {replies:[]};
   }};
  },localCapsule);
  await p.goto(base);await bind(p);await run(p);
 }finally{await browser.close();}
});
async function openSettings(p){
 await p.evaluate(()=>window.__megulitChinese.openSettings());
 await p.locator('.megulit-cn-dialog[open] [data-menu-key=misc]').first().click();
 await p.waitForSelector('[data-menu-category=misc]>.megulit-look',{state:'attached'});
 const tab=p.locator('[data-ac-id=appearance] [data-ac-key=capsule]');
 await tab.click();
 await p.locator('[data-cap-size-value=l]').waitFor({state:'visible'});
}

reader('Alt+T previews the capsule, cancels edits and commits only the confirmed work on reload',async p=>{
 const start=await prefs(p);
 assert.equal(start.a.x,.35,'the old draggable position still applies');
 await openSettings(p);
 assert.equal(await p.locator('[data-cap-reset]').isVisible(),true);
 await p.locator('[data-cap-size-value=l]').click();
 await p.locator('[data-cap-pos-value="1"]').click();
 await p.locator('[data-cap-open-value=click]').click();
 const number=p.locator('[data-cap-num=opacity]');
 await number.fill('45');await number.press('Enter');
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='0.45');
 const appearance=await p.evaluate(()=>[document.querySelector('[data-cap-alpha]').value,
  window.__megulitCapsule.rect().w,document.querySelector('[data-cap-pos-value="1"]').getAttribute('aria-selected'),
  window.__megulitChinese.calibrationState().preview,window.saves.length]);
 assert.deepEqual(appearance,['45',56,'true',true,0]);
 await p.locator('[data-cancel]').first().click();
 assert.deepEqual(await prefs(p),start);
 await p.locator('[data-cap-size-value=s]').click();
 await p.locator('[data-cap-open-value=click]').click();
 await p.locator('[data-cap-alpha]').press('End');
 const submit=p.locator('footer button[type=submit]'),saved=await prefs(p);
 assert.equal(saved.size,'s');assert.equal(saved.opacity,1);
 await submit.click();await reply(p,'saveFailed',0);
 assert.equal(await p.evaluate(()=>window.__megulitChinese.calibrationState().preview),true);
 await submit.click();await reply(p,'saved',0);
 assert.equal(await p.evaluate(()=>window.__megulitChinese.calibrationState().saving),true);
 assert.equal(await p.evaluate(()=>localStorage.getItem('megulit-capsule:one')),null);
 await reply(p,'saved',1);
 const confirmed=await p.evaluate(()=>window.saves.at(-1).prefs);
 assert.deepEqual(tools.pick(confirmed,'capsule'),capsule.profile(saved));
 await work(p,'two');assert.deepEqual(await prefs(p),start);
 await work(p,'one',confirmed);assert.deepEqual(await prefs(p),saved);
 await p.locator('[data-cap-style=c]').click();
 assert.equal(await p.locator('[data-cap-open-value=hover]').isDisabled(),true);
 assert.equal(await p.locator('[data-cap-pos-value]').count(),4);
 await p.locator('[data-cap-pos-value=br]').click();assert.equal((await prefs(p)).c.corner,'br');
 await p.locator('[data-cap-style=b]').click();await p.locator('[data-cap-pos-value=left]').click();
 assert.deepEqual((await prefs(p)).b,{side:'left',y:.42});
 await p.keyboard.press('Escape');await p.waitForSelector('.megulit-cn-dialog',{state:'detached'});
 assert.deepEqual(await prefs(p),saved);
 await p.reload();await bind(p,confirmed);assert.deepEqual(await prefs(p),saved);
 assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('megulit-capsule'))),['megulit-capsule']);
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('megulit-capsule'))),{a:{x:.35}});
});

reader('capsule saves: unfolding before the fold reply stays unfolded on reload',async p=>{
 await p.evaluate(()=>window.__megulitCapsule.set({on:false}));
 const r=await p.evaluate(()=>window.__megulitCapsule.rect());
 await p.mouse.click(r.x+r.w/2,r.y+r.h/2);
 assert.equal((await prefs(p)).on,true);
 assert.equal(await p.evaluate(()=>window.saves.length),1);
 await reply(p,'saved',0);
 const latest=await p.evaluate(()=>window.saves.at(-1));
 assert.equal(latest.part,'capsule');
 await p.reload();await bind(p,latest.prefs);
 assert.equal(await p.evaluate(()=>window.__megulitCapsule.state().folded),false,'reopening the game must keep the last unfold');
});

reader('capsule saves: retain the last drag during alignment and never transfer it to another work',async p=>{
 await p.clock.install();
 const aligning=await p.evaluate(()=>{
  const b=window.__megulitChinese,c=window.__megulitCapsule;
  b.gameStyleStatus({gameStyleState:'measured',gameStyleKey:'one',gameStylePurpose:'position',
   gameStyle:{width:1280,height:800,inkLeft:120,inkTop:400,style:{x:8,y:55}}});
  c.set({a:{x:.4}},{relayout:true});c.set({a:{x:.65}},{relayout:true});
  return b.calibrationState().aligning;
 });
 assert.equal(aligning,true);
 await p.clock.runFor(900);
 const saves=await p.evaluate(()=>window.saves);
 assert.deepEqual(saves.map(s=>[s.key,s.part,s.prefs.capsuleX]),[['one','capsule',.65]]);
 await p.evaluate(()=>window.__megulitCapsule.set({on:false}));
 await work(p,'two');await reply(p,'saved',0);
 assert.equal((await prefs(p)).on,true);
 assert.equal(await p.evaluate(()=>window.saves.length),1);
});

reader('capsule saves: work confirmation and failure do not undo a newer fold or a later drag',async p=>{
 await p.evaluate(()=>{
  window.__megulitChinese.saveGameProfileFromMenu();
  window.__megulitCapsule.set({on:false});
 });
 await reply(p,'saved',0);
 assert.equal((await prefs(p)).on,false,'the earlier full save must not reopen the handle');
 await p.evaluate(()=>window.__megulitCapsule.set({a:{x:.6}},{relayout:true}));
 await openSettings(p);await p.locator('[data-cap-size-value=l]').click();
 assert.equal((await prefs(p)).size,'l');
 await reply(p,'saveFailed',1);
 const last=await p.evaluate(()=>window.saves.at(-1));
 assert.equal(last.part,'capsule');assert.equal(last.prefs.capsuleX,.6);
 assert.equal(last.prefs.capsuleSize,'m','a later Alt+T preview must stay out of the queued drag');
 await reply(p,'saved',2);
 await p.reload();await bind(p,last.prefs);
 assert.equal((await prefs(p)).a.x,.6);assert.equal((await prefs(p)).on,false);
});

reader('all three type sizes fit their clips at the right edge and the brand stays centred',async p=>{
 await p.evaluate(()=>window.__megulitCapsule.hold('open'));
 for(const [size,height,font] of [['s',36,12],['m',44,14],['l',52,17]]){
  await p.evaluate(size=>window.__megulitCapsule.set({a:{x:1},size},{relayout:true,restore:true}),size);
  await p.waitForFunction(size=>document.querySelector('#mg-cap').dataset.size===size&&
   getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='1',size);
  const s=await p.evaluate(()=>{
   const q=document.querySelector('.mg-cap-s'),r=q.getBoundingClientRect(),brand=q.querySelector('.mg-cap-brand').getBoundingClientRect();
   return [r.height,parseFloat(getComputedStyle(q).fontSize),Math.round(innerWidth-r.right),
    Math.abs((brand.left+brand.right-r.left-r.right)/2),q.querySelectorAll('.mg-cap-g button .mg-cap-i path').length];
  });
  assert.deepEqual(s.slice(0,2),[height,font]);
  assert.ok(s[2]>=10&&s[2]<=11&&s[3]<1&&s[4]>=6,JSON.stringify(s));
 }
});

reader('the MeguLit capsule sits its letters in the middle of the pill at every size and style',async p=>{
 /* owner 12-18: 「小胶囊排版有问题 下面太空」 - the brand letters sat high with empty room under them. Measured as the middle of
    the capital letters (cap top to baseline) against the middle of the brand pill. */
 const centre=()=>p.evaluate(()=>{
  const b=document.querySelector('#mg-cap .mg-cap-brand'),label=[...b.querySelectorAll('span')].find(s=>s.textContent.trim()==='MeguLit');
  const mark=document.createElement('i');mark.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';label.append(mark);
  const base=mark.getBoundingClientRect().top;mark.remove();
  const ctx=document.createElement('canvas').getContext('2d'),css=getComputedStyle(label);
  ctx.font=css.fontWeight+' '+css.fontSize+' '+css.fontFamily;
  const cap=ctx.measureText('MLt').actualBoundingBoxAscent,r=b.getBoundingClientRect();
  return Math.round(((base-cap/2)-(r.top+r.height/2))*10)/10;
 });
 for(const style of ['a','b'])for(const size of ['s','m','l']){
  await p.evaluate(([style,size])=>window.__megulitCapsule.set({style,size},{rebuild:true}),[style,size]);
  await p.evaluate(()=>window.__megulitCapsule.hold('open'));
  await p.waitForFunction(size=>document.querySelector('#mg-cap').dataset.size===size&&
   getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='1',size);
  const off=await centre();
  assert.ok(Math.abs(off)<=.5,style+' '+size+': letters '+off+'px off the middle of the pill');
 }
});

reader('the glass plate waits for an image covering the bar, drops partial frames and stops reading at idle',async p=>{
 await p.evaluate(()=>window.__megulitCapsule.hold('open'));
 await p.waitForFunction(()=>window.glass.at(-1)?.length&&getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='1');
 const requests=await p.evaluate(()=>window.glass.at(-1));
 assert.equal(requests.length,1);assert.equal(requests[0].blur,24);assert.equal(requests[0].saturate,125);
 const picture=complete=>p.evaluate(complete=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=4;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,4,4);
  window.__megulitChinese.glassFrame({x:0,y:0,w:innerWidth*devicePixelRatio*(complete?1:.5),h:innerHeight*devicePixelRatio,image:canvas.toDataURL('image/jpeg').split(',')[1]});
 },complete);
 const plate=()=>p.evaluate(()=>{const s=document.querySelector('.mg-cap-s');
  return [getComputedStyle(s,'::before').backgroundColor,getComputedStyle(s.querySelector('.mg-cap-glass>b')).opacity];});
 const solid=['rgba(20, 14, 16, 0.86)','0'];
 assert.deepEqual(await plate(),solid);await picture(false);assert.deepEqual(await plate(),solid);
 await picture(true);
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.mg-cap-glass>b')).opacity==='1');
 assert.deepEqual(await plate(),['rgba(18, 13, 15, 0.7)','1']);
 await picture(false);
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.mg-cap-glass>b')).opacity==='0');
 assert.deepEqual(await plate(),solid);
 await p.evaluate(()=>{const c=window.__megulitCapsule;c.hold('');c.set({on:false});});
 await p.waitForFunction(()=>window.__megulitCapsule.state().folded&&window.glass.at(-1)?.length===0);
 assert.equal(await p.evaluate(()=>window.saves.at(-1).part),'capsule');
 assert.equal(await p.evaluate(()=>window.saves.at(-1).prefs.japaneseSize),undefined);
});

reader('a large click-to-open capsule stays within the applied window, including a narrow game',async p=>{
 await p.clock.install();
 for(const style of ['a','b','c']){
  await p.mouse.move(600,650);
  await p.evaluate(style=>window.__megulitCapsule.set({style,size:'l',opacity:.6,expand:'click'},{rebuild:true}),style);
  await frames(p);
  const r=await p.evaluate(()=>window.__megulitCapsule.rect());
  const x=r.x+r.w/2,y=r.y+r.h/2;
  await p.mouse.move(x,y);
  // The original hover path uses a short intent delay. Move the test clock past it.
  await p.clock.fastForward(300);
  assert.equal(await p.evaluate(()=>window.__megulitCapsule.state().state),'rest');
  await p.mouse.click(x,y);
  await p.waitForFunction(()=>window.__megulitCapsule.state().state==='open'&&
   getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='1');
  await frames(p);
  const result=await p.evaluate(()=>{
   const s=document.querySelector('.mg-cap-s'),r=s.getBoundingClientRect(),d=devicePixelRatio;
   return {visible:window.regions.some(g=>g.x<=r.left*d&&g.y<=r.top*d&&g.x+g.width>=r.right*d&&g.y+g.height>=r.bottom*d),
    menu:!!document.querySelector('.megulit-cn-dialog[open]'),size:document.querySelector('#mg-cap').dataset.size};
  });
  assert.deepEqual(result,{visible:true,menu:false,size:'l'},style);
 }
 await p.mouse.move(600,650);
 await p.setViewportSize({width:420,height:540});
 await p.evaluate(()=>{window.__megulitCapsule.set({style:'a'});window.__megulitCapsule.hold('open');});
 await p.waitForFunction(()=>window.__megulitCapsule.state().state==='open'&&getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='1');
 const r=await p.locator('#mg-cap .mg-cap-s').boundingBox();
 assert.ok(r.x>=9&&r.x+r.width<=411,'the complete bar fits without clipping either end');
 assert.equal((await prefs(p)).size,'l','fitting a small window does not overwrite the preference');
});

reader('growing only the game under a left-aligned bar reacquires its wider region before painting',async p=>{
 await p.evaluate(()=>{
  window.sizeGame=w=>{
   const d=devicePixelRatio;
   window.__megulitChinese.galLayout({clientX:0,clientY:0,clientWidth:w*d,clientHeight:460*d,
    readerX:100*d,readerY:350*d,readerWidth:340*d,readerHeight:100*d,surfaceWidth:innerWidth*d,surfaceHeight:innerHeight*d});
  };
  window.sizeGame(480);
  window.__megulitCapsule.set({a:{x:0},size:'l'},{relayout:true});
  window.__megulitCapsule.hold('open');
 });
 const bar=p.locator('#mg-cap .mg-cap-s');
 await p.waitForFunction(()=>window.__megulitCapsule.state().state==='open'&&getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='1');
 const narrow=await bar.boundingBox();
 assert.ok(narrow.width<=461&&narrow.x<12,'the compact bar fits flush to the left inset');
 await p.evaluate(()=>{window.holdRegion=true;window.sizeGame(940);});
 await p.waitForFunction(w=>window.pendingRegion||document.querySelector('.mg-cap-s').getBoundingClientRect().width>w+1,narrow.width);
 const before=await p.evaluate(()=>[document.querySelector('.mg-cap-s').getBoundingClientRect().width,
  Number(getComputedStyle(document.querySelector('.mg-cap-b')).opacity)]);
 assert.deepEqual(before,[narrow.width,1],'the complete old bar stays visible until the wider region is applied');
 await p.evaluate(()=>{
  window.holdRegion=false;
  window.regions=window.pendingRegion.regions;
  window.readerEvent({type:'regionShown',seq:window.pendingRegion.seq});
 });
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.mg-cap-b')).opacity==='1');
 const wide=await bar.boundingBox();
 assert.ok(wide.width>narrow.width&&Math.abs(wide.x-narrow.x)<1,'the bar can grow without moving');
 assert.ok(await p.evaluate(()=>{const r=document.querySelector('.mg-cap-s').getBoundingClientRect(),d=devicePixelRatio;
  return window.regions.some(g=>g.x<=r.left*d&&g.y<=r.top*d&&g.x+g.width>=r.right*d&&g.y+g.height>=r.bottom*d);}));
});

reader('faint word markers do not inherit the white outline of dark dialogue',async p=>{
 await p.evaluate(()=>{
  const host=document.createElement('div');host.className='sentence-text';
  host.style.cssText='position:fixed;top:200px;left:50px;font-size:32px;color:black;text-shadow:-1px 0 #fff,1px 0 #fff,0 -1px #fff,0 1px #fff';
  document.body.append(host);
  const c=document.createElement('span');c.className='char-token';c.textContent='分';host.append(c);
  window.__megulitChinese={localTokenize:async()=>[{surface:'分',start:0,end:1}]};
  window.__megulitInvoke=async cmd=>cmd==='get_settings'?{word_highlight_enabled:true,underline_mined_words:true,status_underline_width:.26,word_level_colors:['#6c7086']}:[{spelling:'分',status:0}];
  window.dispatchEvent(new Event('megulit-word-status-changed'));
 });
 await p.waitForFunction(()=>document.querySelector('.char-token[data-word-status="0"]'));
 const result=await p.evaluate(()=>{
  const el=document.querySelector('.char-token[data-word-status="0"]'),line=getComputedStyle(el,'::before'),style=getComputedStyle(el);
  return {decoration:style.textDecorationLine,outline:style.textShadow,colour:line.backgroundColor,height:parseFloat(line.height),hit:line.pointerEvents};
 });
 assert.notEqual(result.outline,'none');
 assert.equal(result.decoration,'none');
 assert.equal(result.hit,'none');
 assert.ok(result.height>0&&result.height<=1);
 assert.match(result.colour,/108, 112, 134|0.4235/);
});
