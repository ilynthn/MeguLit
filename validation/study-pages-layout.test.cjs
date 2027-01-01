// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 owner, on 学习 and 社区 after 1.4.44:
   「搜索栏这么窄？ 词典也要优化」「优化 啥都看不见 难用」「这改的太难用太丑了 而且基本上很多地方滚轮都滚不下去了」
   「社区和学习的不少次级菜单都要优化同步」
   词典: the language picker was a full-row select (app.css .select-control{width:100%}) and squeezed the search box to a
   few dozen pixels. 成长: level-up dates and the 怎么获得经验 table were too faint to read. The tab rows of 学习 and 社区 were
   loose grey words, each page with its own look. Now every secondary and tertiary row is the shared .mg-subnav-track
   capsule (subtabs.css), the search box takes the row, and the 成长 text meets WCAG AA on its card.
   The service is a stub; nothing is read from or written to a user directory. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const DAY=86400,NOW=Math.floor(Date.UTC(2026,11,16)/1000);
const word=(base,i)=>({key:base+'|'+base,base,reading:base,count:120-i*7,meaning:'意味 '+(i+1),jlpt:'N'+(1+i%5),games:[{title:'テスト作品'}],lastAt:NOW-i*DAY});
const BASES=['どう','言う','見る','思う','分かる','来る','行く','知る','聞く','待つ','話す','書く','読む','帰る','持つ','使う','作る','始める'];
const STUB={
 home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}},
 xp_state:{level:17,into:14,need:600,today:8,album:3,element:''},
 xp_growth:{level:17,into:14,need:600,today:8,element:'',
  todayRows:[{kind:'read',n:5},{kind:'lookup',n:3}],weekRows:[{kind:'read',n:40},{kind:'lookup',n:12},{kind:'save',n:6}],
  days:Array.from({length:14},(_,i)=>({day:'12-'+String(i+3).padStart(2,'0'),xp:(i*13)%40})),
  levelUps:Array.from({length:8},(_,i)=>({level:17-i,at:NOW-i*3*DAY})),
  rules:require('../services/xp-rules.cjs').RULES},
 reading_insights:{lines:4449,frequent:BASES.map(word),pending:[],weekly:BASES.slice(0,12).map(word),games:[],jlpt:[],counting:false},
 unknown_words:BASES.slice(0,10).map((surface,i)=>({surface,lookups:20-i})),
 vocabulary:BASES.slice(0,6).map((word,i)=>({word,reading:word,sentence:'テストの台詞',game_title:'テスト作品',created_at:NOW-i*DAY})),
 learning_activity:Array.from({length:14},(_,i)=>({day:'2026-12-'+String(i+3).padStart(2,'0'),lookups:(i*7)%30})),
 learning_level:{level:'N3'},learning_goal:{goal:{goals:['fun']}},grammar_report:{progress:{}},hidden_games:[],
 sentences:[],anki_status:{connected:false},update_required_status:null,
};

/* the selected tab shows one sign only, its glass pill: no underline, no bar under or inside a tab (owner: 「这里咋有个红线」) */
const UNDERLINES=`JSON.stringify((()=>{const out=[];const walk=root=>{for(const t of root.querySelectorAll('.mg-subnav-track,.esr-f'))for(const b of t.querySelectorAll(':scope>button')){if(!b.checkVisibility())continue;
 const name=b.dataset.tab||b.dataset.lbTab||b.textContent.trim().slice(0,8),c=getComputedStyle(b);
 if(b.matches('.active,.on,[aria-pressed=true],[aria-selected=true],[aria-checked=true]')){if(c.borderBottomWidth!==c.borderTopWidth||c.borderBottomColor!==c.borderTopColor)out.push(name+': border-bottom '+c.borderBottomWidth+' '+c.borderBottomColor);if(c.boxShadow!=='none')out.push(name+': shadow '+c.boxShadow);}
 for(const p of ['::before','::after']){const s=getComputedStyle(b,p);if(s.content==='none'||s.content==='normal'||s.display==='none')continue;const w=parseFloat(s.width)||0,h=parseFloat(s.height)||0;if(w>h&&w>4)out.push(name+': '+p+' bar '+w+'x'+h);}
 for(const e of b.querySelectorAll('*')){if(!e.checkVisibility())continue;const r=e.getBoundingClientRect();if(r.height>0&&r.height<=4&&r.width>4)out.push(name+': line '+(e.className||e.tagName)+' '+Math.round(r.width)+'x'+r.height);}}
 for(const e of root.querySelectorAll('*'))if(e.shadowRoot)walk(e.shadowRoot);};walk(document);return out;})())`;

test('学习 and 社区: one shared tab component, a wide dictionary search, readable 成长, every subpage scrolls',{skip:!hasEdge&&'Edge not installed',timeout:240000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),WEB=path.join(__dirname,'..','web');
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname);const file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});r.end(fs.readFileSync(file));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-study-pages-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1600,height:760,deviceScaleFactor:1,mobile:false});
 /* an empty shelf asks for game folders once (first-run.js); on a slow runner that dialog opened after the clean-up below and
    took the wheel from the page (CI of cf676ba: 读过的词 never scrolled). This profile has had its first run. */
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`try{localStorage.setItem('megulit-first-run-folders','1');}catch{}const STUB=${JSON.stringify(STUB)};
  window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};
   if(q.action==='leaderboard_view')return {configured:false,local:{stats:{week:{}},totals:{words:0}}};if(q.action==='forum_list')return {state:'ok',posts:[],more:false};if(q.action==='forum_status')return {signedIn:false};
   return q.action in STUB?structuredClone(STUB[q.action]):(/^(vocabulary|unknown_words|learning_activity|sentences)/.test(q.action)?[]:{});};`});
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');
 const ev=expr=>browser.evaluate(expr);
 const until=async(expr,label)=>{for(let i=0;i<300;i++){if(await ev(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label+' '+await ev("JSON.stringify({page:document.querySelector('#main')?.innerText.slice(0,300),dialogs:[...document.querySelectorAll('dialog[open]')].map(d=>d.className),tab:document.querySelector('#main>.tabs [aria-selected=true],#main>.tabs .active')?.dataset.tab})").catch(String));};
 await ev("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}),1");
 await ev("document.querySelector('[data-route=\"learning\"]').click()");
 await until("!!document.querySelector('#main>.tabs [data-tab=\"dictionary\"]')",'the study tabs');
 const open=async(tab,ready)=>{await ev(`document.querySelector('#main>.tabs [data-tab="${tab}"]').click()`);await until(`!!document.querySelector(${JSON.stringify(ready)})`,tab);await new Promise(r=>setTimeout(r,400));await ev('document.getAnimations().forEach(a=>{try{a.finish()}catch{}}),1');};

 /* the study tab row: one capsule, groups split by a hairline, the open tab filled */
 const nav=JSON.parse(await ev(`JSON.stringify((()=>{const tabs=[...document.querySelectorAll('#main>.tabs [data-tab]:not([data-subtab-tool])')];const track=document.querySelector('#main>.tabs .mg-subnav-track');
  const on=tabs.find(b=>b.classList.contains('active'))||tabs[0],off=tabs.find(b=>b!==on);const bg=e=>{const c=getComputedStyle(e);return c.backgroundImage!=='none'||!/rgba\\(0, 0, 0, 0\\)|transparent/.test(c.backgroundColor);};
  return {count:tabs.length,inTrack:tabs.filter(b=>track?.contains(b)).length,groups:document.querySelectorAll('#main>.tabs [data-group-start]').length,
   onFilled:bg(on),offFilled:bg(off),radius:parseFloat(getComputedStyle(on).borderTopLeftRadius),h:on.getBoundingClientRect().height};})())`));
 assert.ok(nav.count>=8&&nav.inTrack===nav.count,'every study tab sits in the one capsule: '+JSON.stringify(nav));
 assert.ok(nav.groups>=2,'the groups are split: '+JSON.stringify(nav));
 assert.ok(nav.onFilled&&!nav.offFilled&&nav.radius>=14&&nav.h>=32,'the open tab is a filled pill, the others are not: '+JSON.stringify(nav));
 assert.deepEqual(JSON.parse(await ev(UNDERLINES)),[],'学习 tabs: no line under the selected tab');

 /* 词典: the search box takes the row, the language picker stays small at its left */
 await open('dictionary','#lookup-form');
 const dict=JSON.parse(await ev(`JSON.stringify((()=>{const f=document.querySelector('#lookup-form'),i=f.querySelector('input:not([type=hidden])'),s=f.querySelector('.select-control')||f.querySelector('select');
  const r=e=>e.getBoundingClientRect();return {input:r(i).width,select:r(s).width,form:r(f).width,left:r(s).left<r(i).left,sameRow:Math.abs(r(s).top-r(i).top)<8};})())`));
 assert.ok(dict.input>=400&&dict.input>dict.select*3,'the search box is the widest thing on the row: '+JSON.stringify(dict));
 assert.ok(dict.select<=200&&dict.left&&dict.sameRow,'the language picker is a small control left of the box: '+JSON.stringify(dict));

 /* 成长 (on the 个人主页 since 2026-12-16, reached by the old 成长 links): every line on the cards reaches 4.5:1 against the card */
 await ev("(()=>{const b=document.createElement('button');b.dataset.xpGrowth='';document.body.append(b);b.click();b.remove();})(),1");
 await until("!!document.querySelector('#pp-growth .xp-growth .xp-ups')",'成长 on the profile');await new Promise(r=>setTimeout(r,400));await ev('document.getAnimations().forEach(a=>{try{a.finish()}catch{}}),1');
 const contrast=JSON.parse(await ev(`JSON.stringify((()=>{
  const css=getComputedStyle(document.documentElement);
  const rgba=s=>{const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.fillStyle=s;x.fillRect(0,0,1,1);const d=x.getImageData(0,0,1,1).data;return [d[0],d[1],d[2],d[3]/255];};
  const over=(f,b)=>[0,1,2].map(i=>f[i]*f[3]+b[i]*(1-f[3]));
  const lum=c=>{const v=c.map(x=>{x/=255;return x<=0.03928?x/12.92:((x+0.055)/1.055)**2.4;});return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2];};
  const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+0.05)/(y+0.05);};
  const ground=rgba(css.getPropertyValue('--mgc-plate-2').trim()||css.getPropertyValue('--mgc-plate').trim()||'#191315');
  const out=[];for(const e of document.querySelectorAll('.xp-growth .xp-card :is(h3,li span,li small,li b,th,td,p)')){if(!e.checkVisibility()||!e.textContent.trim())continue;
   let o=1;for(let n=e;n&&n!==document.documentElement;n=n.parentElement)o*=+getComputedStyle(n).opacity;const f=rgba(getComputedStyle(e).color);f[3]*=o;
   out.push({sel:e.tagName.toLowerCase()+'.'+(['xp-ups','xp-how','xp-src','xp-days'].find(k=>e.closest('.'+k))||''),text:e.textContent.trim().slice(0,12),ratio:Math.round(ratio(over(f,ground),ground)*100)/100,size:parseFloat(getComputedStyle(e).fontSize)});}
  return out;})())`));
 assert.ok(contrast.length>=20,'the growth cards were measured: '+contrast.length);
 const faint=contrast.filter(c=>c.ratio<4.5);
 assert.deepEqual(faint,[],'成长 text under 4.5:1');
 const small=contrast.filter(c=>c.size<12);
 assert.deepEqual(small,[],'成长 text under 12px');
 const ups=contrast.filter(c=>c.sel==='small.xp-ups');
 assert.ok(ups.length>=8,'every level-up has its date: '+ups.length);

 /* 读过的词: 收录 / 已掌握 are glass pills, not a solid red block */
 await ev("document.querySelector('[data-route=\"learning\"]').click()");await until("!!document.querySelector('#main>.tabs [data-tab=\"readwords\"]')",'back to the study tabs');
 await open('readwords','.ri-word .ri-save');
 const pill=JSON.parse(await ev(`JSON.stringify((()=>{const b=document.querySelector('.ri-word .ri-save'),k=document.querySelector('.ri-word .ri-known'),c=getComputedStyle(b);
  return {radius:parseFloat(c.borderTopLeftRadius),h:b.getBoundingClientRect().height,bg:c.backgroundColor,knownRadius:parseFloat(getComputedStyle(k).borderTopLeftRadius)};})())`));
 const alpha=s=>{const m=/rgba?\(([^)]+)\)/.exec(s);const p=m?m[1].split(',').map(Number):[0,0,0,0];return p.length>3?p[3]:1;};
 assert.ok(pill.radius>=pill.h/2-1&&pill.knownRadius>=12,'收录 and 已掌握 are pills: '+JSON.stringify(pill));
 assert.ok(alpha(pill.bg)<0.6,'收录 is see-through glass, not a solid block: '+JSON.stringify(pill));

 /* every study subpage scrolls to its end with the mouse wheel */
 for(const [tab,ready] of [['readwords','.ri-word'],['dictionary','.dict-home .dh-days'],['grammar','.gm-page']]){
  await open(tab,ready);
  const box=JSON.parse(await ev(`JSON.stringify((()=>{let s=document.querySelector('#learning-content');while(s&&!(s.scrollHeight>s.clientHeight+4&&/auto|scroll/.test(getComputedStyle(s).overflowY)))s=s.parentElement;
   s=s||document.scrollingElement;const r=document.querySelector('#learning-content').getBoundingClientRect();window.__scroller=s;s.scrollTop=0;return {x:Math.round(r.left+r.width/2),y:Math.round(Math.min(innerHeight-40,r.top+200)),max:s.scrollHeight-s.clientHeight};})())`));
  if(box.max<=0)continue;
  for(let i=0;i<Math.ceil(box.max/300)+6;i++){await browser.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:box.x,y:box.y,deltaX:0,deltaY:400});await new Promise(r=>setTimeout(r,60));}
  await new Promise(r=>setTimeout(r,500));
  const end=await ev('Math.ceil(window.__scroller.scrollTop+window.__scroller.clientHeight)>=window.__scroller.scrollHeight-2');
  assert.ok(end,tab+' scrolls to its end with the wheel: '+JSON.stringify(box));
 }

 /* no page repeats the name of the tab it sits under as its heading (owner: 「都进交流了左上角还放个交流」) */
 const labels=JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#main>.tabs [data-tab]:not([data-subtab-tool])')].map(b=>[b.dataset.tab,[...b.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim()]))`));
 assert.ok(labels.length>=8,'the study tabs: '+JSON.stringify(labels));
 for(const [tab,label] of labels){
  await ev(`document.querySelector('#main>.tabs [data-tab="${tab}"]').click()`);await new Promise(r=>setTimeout(r,900));
  const heads=JSON.parse(await ev(`JSON.stringify((()=>{const out=[];const walk=root=>{for(const h of root.querySelectorAll('h1,h2,h3'))if(h.checkVisibility())out.push(h.textContent.replace(/\\s+/g,''));for(const e of root.querySelectorAll('*'))if(e.shadowRoot)walk(e.shadowRoot);};const c=document.querySelector('#learning-content');if(c)walk(c);return out;})())`));
  const same=heads.filter(h=>h===label.replace(/\s+/g,'')||h.startsWith(label.replace(/\s+/g,'')+'·'));
  assert.deepEqual(same,[],tab+': a heading repeats the tab name '+label);
 }

 /* 社区: the board tabs and their filters use the same component as 学习 */
 await ev("document.querySelector('[data-route=\"leaderboard\"]')?.click()");
 await until("!!document.querySelector('.leaderboard-page .lb-seg[data-lb-group=\"tab\"]')",'the community tabs');
 const community=JSON.parse(await ev(`JSON.stringify((()=>{const top=document.querySelector('.leaderboard-page .lb-seg[data-lb-group="tab"]'),study=document.querySelector('#main>.tabs .mg-subnav-track');
  const look=e=>{const c=getComputedStyle(e);return [c.borderTopLeftRadius,c.paddingTop,c.backdropFilter||c.webkitBackdropFilter,c.display].join('|');};
  return {topIsTrack:top.classList.contains('mg-subnav-track'),sameLook:!study||look(top)===look(study)};})())`));
 assert.ok(community.topIsTrack&&community.sameLook,'社区 tabs are the shared capsule: '+JSON.stringify(community));
 assert.deepEqual(JSON.parse(await ev(UNDERLINES)),[],'社区 tabs and filters: no line under the selected one');
 assert.equal(await ev("document.querySelectorAll('.leaderboard-page .lb-mychip,.leaderboard-page [data-lb-me]').length"),0,'no 我的主页 / 注册 · 登录 chip: the top bar has 个人主页');

 /* 交流 signed out: 我的帖子 / 发帖 sit at the right of the tab row and both open the sign-in popup instead of a standing chip
    (the full check of every tab is community-page.test.cjs) */
 await ev("document.querySelector('[data-lb-tab=\"forum\"]').click()");
 await until("!!document.querySelector('.lb-toprow-end [data-forum-mine]')",'the 交流 row');
 const row=JSON.parse(await ev(`JSON.stringify((()=>{const m=document.querySelector('[data-forum-mine]').getBoundingClientRect(),t=document.querySelector('.lb-toprow [data-lb-group="tab"]').getBoundingClientRect(),dy=Math.round(m.top+m.height/2-(t.top+t.height/2));return {dy,sameRow:Math.abs(dy)<8,heading:[...document.querySelectorAll('.lb-body :is(h1,h2,h3)')].map(h=>h.textContent.trim())};})())`));
 assert.ok(row.sameRow,'我的帖子 / 发帖 are on the row of the tabs: '+JSON.stringify(row));
 assert.ok(!row.heading.some(h=>/^交流/.test(h)),'no 交流 heading under the 交流 tab: '+JSON.stringify(row));
 for(const b of ['[data-forum-mine]','[data-forum-new]']){
  await ev(`document.querySelector('${b}').click()`);
  await until("!!document.querySelector('dialog.mg-login-dialog[open] [data-login-email]')",b+' signed out opens the sign-in');
  await ev("document.querySelector('dialog.mg-login-dialog').close(),1");
 }
});

test('every tab row and segmented switch in 学习 and 社区 uses the shared component',()=>{
 const W=f=>fs.readFileSync(path.join(__dirname,'..','web',f),'utf8');
 const want=[['leaderboard-view.js',/lb-seg\$\{NAV_CLASS\[name\]/],['leaderboard-view.js',/lb-tabs mg-subnav-track is-minor/],['forum-view.js',/mg-subnav-track is-minor/],
  ['charts-view.js',/mg-subnav-track is-minor/],['grammar.js',/gm-levels mg-subnav-track is-minor/],['statistics-grimoire.js',/stg-rs mg-subnav-track is-minor/],
  ['anki-review.js',/ad-seg mg-subnav-track is-minor is-fill/],['sentences-page.js',/mg-subnav-track is-minor/],['kana/kana.js',/kn-voice-seg mg-subnav-track is-minor/],
  ['kana/kana.js',/\.\.\/subtabs\.css/],['kana/views/index.js',/mg-subnav-track is-minor/],['kana/views/gojuon.js',/mg-subnav-track is-minor/],
  ['kana/views/games.js',/mg-subnav-track is-minor/],['kana/views/records.js',/mg-subnav-track is-minor/],['app.js',/class="tabs subtabs mg-subnav"><div class="mg-subnav-track"/],
  ['statistics-grimoire.js',/stg-tabs mg-subnav-track is-minor/],['anki-review.js',/anki-seg mg-subnav-track is-minor is-fill/],['anki-review.js',/anki-seg anki-seg-5 mg-subnav-track is-minor is-fill/],
  ['anki-review.js',/hud-dock-seg mg-subnav-track is-minor is-fill/],['account-ui.js',/login-modes mg-subnav-track is-minor/]];
 for(const [file,re] of want)assert.match(W(file),re,file);
 assert.match(W('subtabs.css'),/\.mg-subnav-track/);
 assert.match(W('index.html'),/<link rel="stylesheet" href="study-pages\.css">/);
});
