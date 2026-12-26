// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (user: 菜单啊选项啥的字体和颜色还有位置可以自定义吗): the text MeguLit adds to menus, galleries, system screens and pictures
   (web/reader/modules/art-text.js) takes its fonts and its translation's colour, size, side and offsets from Alt+T 文字 → 菜单
   (game-style.js menu* keys). With the defaults it is drawn exactly as before; the values are reader text settings, cleaned like
   the others and saved per work. The option groups (选项译文, 选项注音) and this one each have 恢复原版.
   The page tests run the real modules in headless Edge; skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {openAppPage}=require('./helpers/edge-page-ready.cjs'),scenes=require('./helpers/menu-text-scenes.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const KEYS=['menuJpFont','menuCnFont','menuCnColor','menuCnScale','menuCnPlace','menuCnX','menuCnY'];
const DEFAULTS=['','','',100,'auto',0,0];

test('menu text settings: defaults keep the old look, values are cleaned the same in the app and the reader, and a work saves them',()=>{
 for(const file of ['core/game-style.js','web/reader/modules/game-style.js']){
  const style=require(path.join(ROOT,file));
  assert.deepEqual(KEYS.map(k=>style.defaults[k]),DEFAULTS,file+': defaults change nothing');
  assert.deepEqual(KEYS.map(k=>style.clean({})[k]),DEFAULTS,file+': settings saved before these keys existed read as the defaults');
  const c=style.clean({menuJpFont:'yuMincho',menuCnFont:'kaiti',menuCnColor:'#FF3366',menuCnScale:999,menuCnPlace:'side',menuCnX:-999,menuCnY:'7'});
  assert.deepEqual(KEYS.map(k=>c[k]),['yuMincho','kaiti','#FF3366',200,'side',-200,7],file+': clamped to their ranges');
  const bad=style.clean({menuJpFont:'Arial"',menuCnFont:'nope',menuCnColor:'red;x:y',menuCnScale:'big',menuCnPlace:'top',menuCnX:'',menuCnY:null});
  assert.deepEqual(KEYS.map(k=>bad[k]),DEFAULTS,file+': anything else falls back');
 }
 for(const file of ['core/game-profile.js','web/reader/modules/game-profile.js']){
  const profile=require(path.join(ROOT,file)),prefs={menuJpFont:'yuMincho',menuCnFont:'kaiti',menuCnColor:'#112233',menuCnScale:120,menuCnPlace:'below',menuCnX:5,menuCnY:-5};
  assert.deepEqual(profile.pick(prefs,'text'),prefs,file+': saved with a work\'s text settings');
  const session=new profile.Session();session.load('work','',{},null);
  assert.equal(session.dirty({menuCnPlace:'side'},null),true,file+': a changed menu setting is an unsaved change of the work');
 }
});

const {startEdge}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));

test('menu and interface text: drawn as before with the defaults, and each setting changes what the player sees',{skip:!hasEdge&&'Edge not installed',timeout:180000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-menu-text-'));let browser;
 try{
  browser=await startEdge(path.join(temp,'edge'));
  await browser.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await scenes.open(browser,[read('web/reader/modules/game-style.js'),read('web/reader/modules/art-text.js')]);await scenes.draw(browser);
  const snap=()=>browser.evaluate(scenes.SNAP);
  /* the settings as Alt+T leaves them (cleaned), then what is up follows */
  const set=async(values,furigana=false)=>{await browser.evaluate(`(async()=>{window.__prefs={...window.MeguLitGameStyle.clean(${JSON.stringify(values)}),furigana:${furigana}};window.__megulitChinese.refreshArtLook?.();
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));})()`);return snap();};
  const before=JSON.parse(read('validation/fixtures/menu-text-default-look.json'));
  const base=await snap();
  assert.deepEqual(base,before,'no settings: every translation and redrawn original where and how it was before the settings existed');
  assert.deepEqual(await set({}),before,'the defaults, set explicitly: the same');
  const cn=list=>list.filter(n=>!n.kind.includes('megulit-art-ja')),ja=list=>list.filter(n=>n.kind.includes('megulit-art-ja'));
  assert.equal(cn(base).length,8);assert.equal(ja(base).length,1);

  let v=await set({menuCnColor:'#ff3366'});
  assert.deepEqual(cn(v).map(n=>n.color),cn(base).map(()=>'rgb(255, 51, 102)'),'translation colour: every kind of menu text');
  assert.deepEqual(ja(v),ja(base),'the original keeps the game\'s colour');
  assert.deepEqual(cn(v).map(n=>[n.left,n.top,n.size]),cn(base).map(n=>[n.left,n.top,n.size]),'a colour moves and resizes nothing');

  v=await set({menuCnScale:150});
  for(const [i,n] of cn(v).entries())assert.ok(Math.abs(n.size-cn(base)[i].size*1.5)<.05,'translation size 150%: '+n.of+' '+n.size+' vs '+cn(base)[i].size);
  assert.deepEqual(ja(v),ja(base),'the original keeps its size');

  v=await set({menuCnFont:'kaiti'});
  for(const n of cn(v))assert.match(n.font,/^KaiTi/,'translation font: '+n.of);
  assert.deepEqual(ja(v),ja(base),'the original keeps its font');

  v=await set({menuJpFont:'yuGothic'});
  assert.match(ja(v)[0].font,/^"Yu Gothic"/,'original font');
  assert.match(await browser.evaluate(`getComputedStyle(document.querySelector('.megulit-art-row')).fontFamily`),/^"Yu Gothic"/,'the furigana rows over the game\'s menu take it too');
  assert.deepEqual(cn(v),cn(base),'the translations are untouched');

  const rects=`[...document.querySelectorAll('.megulit-art .megulit-art-cn,.megulit-art .megulit-form-translation')].map(n=>{const r=n.getBoundingClientRect();return [r.left,r.top];})`;
  await set({});const still=await browser.evaluate(rects);
  v=await set({menuCnX:30,menuCnY:-12});const moved=await browser.evaluate(rects);
  assert.deepEqual(moved.map((r,i)=>[Math.round(r[0]-still[i][0]),Math.round(r[1]-still[i][1])]),still.map(()=>[30,-12]),'offsets: every translation moves by the set amount');
  assert.deepEqual(ja(v).map(n=>n.translate),['none'],'the original stays on the game\'s glyphs');

  const at=(list,of)=>list.filter(n=>n.of===of&&!n.kind.includes('megulit-art-ja')).map(n=>[n.left,n.top]);
  v=await set({menuCnPlace:'side'});
  assert.deepEqual(at(v,'menu:sys'),[[226,60]],'beside: the menu translation right of its block, level with it');
  assert.deepEqual(at(v,'para'),[[486,380]],'beside: the paragraph translation right of its line');
  assert.notDeepEqual(at(v,'label'),at(base,'label'),'beside: a control label\'s translation leaves its place under the label');
  assert.deepEqual(at(v,'list'),at(base,'list'),'a list was beside its rows already');
  assert.deepEqual(at(v,'page'),at(base,'page'),'a page with its own official layout keeps it');

  v=await set({menuCnPlace:'below'});
  assert.deepEqual(at(v,'list'),[[60,214],[60,260]],'below: each list translation under its own row');
  for(const of of ['menu:sys','para','page','label'])assert.deepEqual(at(v,of),at(base,of),'below is where '+of+' was already');

  assert.deepEqual(await set({}),before,'back to the defaults: as before again');

  /* text on a picture that comes with its readings (furigana on): the furigana MeguLit draws over the game's line takes the
     chosen font, and stays where the game's own glyphs put it */
  await set({},true);
  const picture={id:'pic',source:'ocr',visible:true,sw:1366,sh:768,rows:[{text:'魔女の記録',x:60,y:620,w:200,h:30,color:'#ffffff',ruby:{'魔女':'まじょ','記録':'きろく'}}]};
  const readings=`[...document.querySelectorAll('.megulit-art-item[data-art-id=pic]>span')].map(n=>{const s=getComputedStyle(n);return {text:n.textContent,font:s.fontFamily,left:n.style.left,width:n.style.width,bottom:n.style.bottom,size:n.style.fontSize};})`;
  await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(picture)+')');
  const plain=await browser.evaluate(readings);
  assert.deepEqual(plain.map(n=>n.text),['まじょ','きろく'],'furigana over the picture text');
  assert.equal(plain[0].font,await browser.evaluate('getComputedStyle(document.body).fontFamily'),'no font chosen: the furigana font is not set, as before');
  await set({menuJpFont:'yuGothic'},true);
  const chosen=await browser.evaluate(readings);
  assert.deepEqual(chosen.map(n=>n.font.split(',')[0]),['"Yu Gothic"','"Yu Gothic"'],'original and furigana font: the furigana over picture text takes it');
  assert.deepEqual(chosen.map(({font,...at})=>at),plain.map(({font,...at})=>at),'and each reading stays over its word');

  /* a control label at the game's right edge: 旁边 puts its translation on the side that has room, inside the game */
  await set({});
  await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify({id:'label-edge',controlLabel:true,visible:true,sw:1366,sh:768,translation:'音量',rows:[{text:'音量',x:1270,y:300,w:80,h:28}]})+')');
  await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify({id:'label-left',controlLabel:true,visible:true,sw:1366,sh:768,translation:'音量',rows:[{text:'音量',x:100,y:300,w:80,h:28}]})+')');
  const labels=`Object.fromEntries(['label-left','label-edge'].map(id=>{const n=document.querySelector('.megulit-art-item[data-art-id="'+id+'"] .megulit-form-translation'),r=n.getBoundingClientRect(),p=n.parentElement.getBoundingClientRect();return [id,{left:r.left,right:r.right,labelLeft:p.left,labelRight:p.right,middle:Math.round(r.top+r.height/2-p.top-p.height/2)}];}))`;
  await set({menuCnPlace:'side'});
  const beside=await browser.evaluate(labels);
  assert.ok(beside['label-edge'].right<=beside['label-edge'].labelLeft&&beside['label-edge'].left>=0,'at the right edge: left of the label, inside the game: '+JSON.stringify(beside['label-edge']));
  assert.ok(beside['label-left'].left>=beside['label-left'].labelRight&&beside['label-left'].right<=1366,'more room on the right: right of the label: '+JSON.stringify(beside['label-left']));
  assert.deepEqual([beside['label-left'].middle,beside['label-edge'].middle],[0,0],'level with the label on either side');
  await set({});
 }finally{await browser?.stop();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});

const STUB=`<script>window.__sent=[];window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message'){window.__sent.push(r.message);return {replies:[]};}return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}

test('Alt+T 文字 → 菜单: every control changes the menu text that is up, is saved, survives a restart, and 恢复原版 undoes it',{skip:!hasEdge&&'Edge not installed',timeout:240000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-menu-text-ui-'));let server,cdp;
 try{
  server=await serve();cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  const url=`http://127.0.0.1:${server.address().port}/reader/index.html`;
  /* a bound game with a menu up: an engine menu block and a list of short rows */
  const game=`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});
   b.galLayout({clientX:0,clientY:0,clientWidth:1366,clientHeight:768,readerX:110,readerY:540,readerWidth:1140,readerHeight:170,surfaceWidth:1366,surfaceHeight:768});
   for(const m of ${JSON.stringify(scenes.SCENES.filter(m=>['menu:sys','list','hidden'].includes(m.id)))})b.artText(m);})()`;
  await openAppPage(cdp,'reader',url);await cdp.evaluate(game);
  let up=false;for(let i=0;i<40&&!up;i++){await sleep(100);up=await cdp.evaluate(`document.querySelectorAll('.megulit-art .megulit-art-cn').length===4`);}
  assert.ok(up,'menu translations drawn');
  const READ=`(()=>{const q=id=>document.querySelector('.megulit-art-item[data-art-id="'+id+'"] .megulit-art-cn'),cn=q('menu:sys'),row=q('list'),ja=document.querySelector('.megulit-art .megulit-art-ja'),s=getComputedStyle(cn),r=cn.getBoundingClientRect(),w=row.getBoundingClientRect();
   return {color:s.color,size:parseFloat(s.fontSize),font:s.fontFamily,x:r.left,y:r.top,rowColor:getComputedStyle(row).color,rowX:w.left,rowY:w.top,jaFont:getComputedStyle(ja).fontFamily};})()`;
  const at=async()=>{await sleep(150);return cdp.evaluate(READ);};
  const base=await at();
  assert.deepEqual([base.color,base.rowColor,Math.round(base.x),Math.round(base.y)],['rgb(255, 255, 255)','rgb(255, 233, 168)',60,104],'untouched: the game\'s colours, under the block');

  await cdp.evaluate(`window.__megulitChinese.toggleGalMenu()`);await sleep(800);
  await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] [data-menu-key=text]').click()`);
  let built=false;for(let i=0;i<40&&!built;i++){await sleep(100);built=await cdp.evaluate(`!!document.querySelector('.megulit-cn-dialog[open] [data-menu-category=text] details[data-text-menu-text] [data-look-group=menu-text]')`);}
  assert.ok(built,'the group is on the 文字 page, in its own pane');
  const where=await cdp.evaluate(`(()=>{const d=document.querySelector('.megulit-cn-dialog[open]'),g=d.querySelector('[data-look-group=menu-text]'),tabs=[...d.querySelectorAll('[data-menu-category=text] .mg-subtabs[data-ac-id=text] button')];
   tabs.at(-1).click();return {tab:tabs.at(-1).textContent,title:g.querySelector('.megulit-look-title').textContent,keys:[...g.querySelectorAll('[data-choice-key]')].map(n=>n.dataset.choiceKey).filter((k,i,a)=>a.indexOf(k)===i).sort(),
    places:[...g.querySelectorAll('[data-place-pick]')].map(n=>n.textContent),reset:g.querySelector('[data-look-reset]').textContent,
    optionResets:[...d.querySelectorAll('.megulit-look-choice [data-look-reset]')].map(n=>n.dataset.lookReset+':'+n.textContent).sort()};})()`);
  assert.deepEqual(where,{tab:'选项与菜单',title:'菜单与界面文字',keys:[...KEYS].sort(),places:['自动','下方','旁边'],reset:'恢复原版',optionResets:['cn:恢复原版','ruby:恢复原版']},'one control per setting, and 恢复原版 on every group');
  await sleep(300);
  assert.ok(await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] [data-look-group=menu-text]').getBoundingClientRect().height>100`),'the 菜单 tab shows the group');

  const G=`.megulit-cn-dialog[open] [data-look-group=menu-text] `;
  const ui=(selector,value,event='change')=>cdp.evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(G)}+${JSON.stringify(selector)});if(!n)throw Error('missing ${selector}');n.value=${JSON.stringify(String(value))};n.dispatchEvent(new Event('${event}',{bubbles:true}));})()`);
  const click=selector=>cdp.evaluate(`document.querySelector(${JSON.stringify(G)}+${JSON.stringify(selector)}).click()`);
  const SAVED=`(()=>{const s=JSON.parse(localStorage.getItem('megulit-gal-settings')||'{}'),c=window.__sent.filter(m=>m.type==='galConfigure').at(-1)?.settings||{};return {s,c};})()`;
  const saved=async(key,value)=>{const {s,c}=await cdp.evaluate(SAVED);assert.equal(s[key],value,key+' kept as the default');assert.equal(c[key],value,key+' sent to the app');};
  const sample=p=>cdp.evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(G)}+'.megulit-look-menutext-cn')).${p}`);

  await ui('input[type=color][data-choice-key=menuCnColor]','#ff3366','input');let v=await at();
  assert.deepEqual([v.color,v.rowColor],['rgb(255, 51, 102)','rgb(255, 51, 102)'],'translation colour');await saved('menuCnColor','#ff3366');
  assert.equal(await sample('color'),'rgb(255, 51, 102)','the sample follows');
  await click('[data-look-follow=menuCnColor]');v=await at();
  assert.deepEqual([v.color,v.rowColor],[base.color,base.rowColor],'back to the game\'s colours');await saved('menuCnColor','');

  await ui('[data-choice-num=menuCnScale]',150);v=await at();
  assert.ok(Math.abs(v.size-base.size*1.5)<.1,'translation size 150%: '+v.size+' vs '+base.size);await saved('menuCnScale',150);
  await ui('input[type=range][data-choice-key=menuCnScale]',100,'input');v=await at();assert.equal(v.size,base.size,'and back with the slider');

  await ui('select[data-choice-key=menuCnFont]','kaiti');v=await at();assert.match(v.font,/^KaiTi/,'translation font');await saved('menuCnFont','kaiti');
  await ui('select[data-choice-key=menuJpFont]','yuGothic');v=await at();assert.match(v.jaFont,/^"Yu Gothic"/,'original font');await saved('menuJpFont','yuGothic');
  await ui('select[data-choice-key=menuCnFont]','');await ui('select[data-choice-key=menuJpFont]','');v=await at();
  assert.deepEqual([v.font,v.jaFont],[base.font,base.jaFont],'both fonts follow the line again');

  await click('[data-place-pick=side]');v=await at();
  assert.deepEqual([Math.round(v.x),Math.round(v.y)],[226,60],'beside the block');await saved('menuCnPlace','side');
  assert.equal(await cdp.evaluate(`document.querySelector(${JSON.stringify(G)}+'[data-place-pick=side]').getAttribute('aria-selected')`),'true','the chosen side is marked');
  await click('[data-place-pick=below]');v=await at();
  assert.deepEqual([Math.round(v.x),Math.round(v.y),Math.round(v.rowX),Math.round(v.rowY)],[60,104,60,214],'under the block, and under each list row');await saved('menuCnPlace','below');
  await click('[data-place-pick=auto]');v=await at();
  assert.deepEqual([Math.round(v.x),Math.round(v.y),Math.round(v.rowX),Math.round(v.rowY)],[60,104,Math.round(base.rowX),Math.round(base.rowY)],'automatic again');await saved('menuCnPlace','auto');

  await ui('input[type=range][data-choice-key=menuCnX]',30,'input');await ui('[data-choice-num=menuCnY]',-12);v=await at();
  assert.deepEqual([Math.round(v.x-base.x),Math.round(v.y-base.y),Math.round(v.rowX-base.rowX),Math.round(v.rowY-base.rowY)],[30,-12,30,-12],'offsets move every translation');
  await saved('menuCnX',30);await saved('menuCnY',-12);
  await ui('[data-choice-num=menuCnY]',-500);await saved('menuCnY',-120);

  /* a restart: the saved settings are in force for the next menu */
  await ui('input[type=color][data-choice-key=menuCnColor]','#33ccff','input');await sleep(300);
  await openAppPage(cdp,'reader',url);await cdp.evaluate(game);
  up=false;for(let i=0;i<40&&!up;i++){await sleep(100);up=await cdp.evaluate(`document.querySelectorAll('.megulit-art .megulit-art-cn').length===4`);}
  v=await at();
  assert.deepEqual([v.color,Math.round(v.x-base.x),Math.round(v.y-base.y)],['rgb(51, 204, 255)',30,-120],'after reopening the reader the menu text still has them');

  /* a work's saved settings restored by the app reach the menu text that is up, and the page */
  await cdp.evaluate(`window.__megulitChinese.restoreGalSettings({menuCnColor:'#ff3366',menuCnX:0,menuCnY:0,menuCnScale:120})`);v=await at();
  assert.deepEqual([v.color,Math.round(v.x-base.x),Math.round(v.y-base.y)],['rgb(255, 51, 102)',0,0],'restored work settings applied');
  await cdp.evaluate(`window.__megulitChinese.toggleGalMenu()`);await sleep(800);
  await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] [data-menu-key=text]').click()`);await sleep(900);
  assert.equal(await cdp.evaluate(`document.querySelector(${JSON.stringify(G)}+'[data-choice-num=menuCnScale]').value`),'120','the page shows the restored value');

  /* 恢复原版: this group's keys only */
  await cdp.evaluate(`window.__megulitChinese.applyGalPreferences({choiceCnX:25})`);
  await click('[data-look-reset]');v=await at();
  assert.deepEqual({...v},{...base},'恢复原版: the menu text is as it was untouched');
  for(const [i,k] of KEYS.entries())await saved(k,DEFAULTS[i]);
  await saved('choiceCnX',25);
  await cdp.evaluate(`document.querySelector('.megulit-cn-dialog[open] .megulit-look-choice [data-look-reset=cn]').click()`);await sleep(150);
  await saved('choiceCnX',0);
 }finally{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});

/* 2026-12-24 戦国ランス（战国兰斯）: what a character says in a battle, in a white balloon whose rows stand 2 px apart, for two seconds: the reading
   of the second row was drawn over the row above the first, the translation was white on white, and the line before stayed half a second over the next */
test('a line in a battle balloon: readings only where there is room, the translation in the game\'s colour, gone at once',{skip:!hasEdge&&'Edge not installed',timeout:180000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-battle-line-'));let browser;
 try{
  browser=await startEdge(path.join(temp,'edge'));
  await browser.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await scenes.open(browser,["window.__prefs={furigana:true};window.__megulitChinese.rubyAnnotations=t=>[{start:0,end:2,reading:'かな'}];1",read('web/reader/modules/game-style.js'),read('web/reader/modules/art-text.js')]);
  const line={id:'ui:menu:talk:1.0',source:'engine',role:'menu',speech:true,visible:true,sw:1366,sh:768,translation:'这场仗我不会输',
   rows:[{text:'合戦だから',x:100,y:200,w:120,h:24,color:'#201008'},{text:'合戦だから',x:100,y:226,w:120,h:24,color:'#201008'}]};
  const seen=await browser.evaluate(`(async()=>{window.__megulitChinese.artText(${JSON.stringify(line)});await new Promise(r=>setTimeout(r,300));
   const cn=document.querySelector('.megulit-art-cn');
   const up={readings:[...document.querySelectorAll('.megulit-art-reading')].map(n=>getComputedStyle(n).visibility),color:cn&&getComputedStyle(cn).color};
   window.__megulitChinese.artText({id:'ui:menu:talk:1.0',visible:false});return {...up,left:document.querySelectorAll('.megulit-art-item').length};})()`);
  assert.deepEqual(seen.readings,['visible','hidden'],'the second row has no room for its reading');
  assert.equal(seen.color,'rgb(32, 16, 8)');assert.equal(seen.left,0);
 }finally{await browser?.stop();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});
