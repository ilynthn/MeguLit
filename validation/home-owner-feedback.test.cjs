
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const asset=rgb=>'data:image/png;base64,'+png(160,90,rgb,[240,220,200]).toString('base64');
const bookAsset=asset([65,85,110]),localThumb=asset([110,30,70]),other=asset([30,110,70]),localFull=asset([45,10,100]);
const works=[1,2,3].map(n=>({vndb:'v'+n,title:'作品 '+n,cover:bookAsset,rating:8,votes:600,genres:['drama'],themes:[],
 shots:[{url:'ja'+n,thumb:'jt'+n,lang:'ja'},{url:'en'+n,thumb:'et'+n,lang:'en'},...Array.from({length:5},(_,i)=>({url:'u'+n+'x'+i,thumb:'ut'+n+'x'+i})),{url:'zh'+n,thumb:'zt'+n,lang:'zh-Hans'}]}));
const feed={spotlight:works,hot:works,fresh:works,top:works,manga:[],offline:false};
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test('店主反馈：真实首页入口的精选、QQ 浮层和共用控件',{skip:!hasEdge&&'Edge unavailable',timeout:120000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-home-feedback-')),root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge,release;
 const full=new Promise(r=>{release=()=>r(localFull);});
 t.after(async()=>{release();await edge?.stop();web?.close();await service.stop();await wait(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const exe=path.join(temp,'fixture.exe');fs.writeFileSync(exe,'MZ');
 await service.call({action:'save_game',title:'已有游戏',executable:exe});
 let releaseFeed;
 const pendingFeed=new Promise(resolve=>{releaseFeed=()=>resolve(feed);});
 const call=service.call;
 service.call=(r,ms)=>{
  if(r.action==='home_feed')return r.genres?.length?Promise.resolve({genre:works,offline:false}):pendingFeed;
  if(r.action==='home_image')return r.url==='zh1'?full:Promise.resolve(r.url.startsWith('zt')?localThumb:other);
  if(r.action==='home_synopsis')return Promise.resolve({text:'同じ村で暮らす三人の物語。',lang:'ja'});
  return call(r,ms);
 };
 web=await startWeb(service);edge=await startEdge(path.join(temp,'edge'));
 const {send,evaluate}=edge;
 await send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:[
  'window.deal=[];',
  'const _a=Element.prototype.animate;',
  "Element.prototype.animate=function(keys,opts){if(opts?.id==='hc-deal')deal.push(opts.duration+opts.delay);return _a.call(this,keys,opts);};",
 ].join('\n')});
 await openAppPage(edge,'home','http://127.0.0.1:'+web.address().port+'/#%7B%7D');
 const until=async js=>{const end=Date.now()+18000;while(Date.now()<end){if(await evaluate(js))return;await wait(60);}throw Error('页面状态未到：'+js);};
 await until("!!document.querySelector('.hd-pending:not([hidden])')");
 const pending=await evaluate(`(()=>{
  const visible=()=>!document.querySelector('.hd-pending').hidden;
  document.querySelector('.hd-sw[data-part=manga]').click();
  const onManga=visible();
  document.querySelector('.hd-sw[data-part=game]').click();
  return [onManga,visible()];
 })()`);
 releaseFeed();
 await until("!!document.querySelector('.hc-card.is-info .hc-shot.in')");
 await t.test('游戏推荐尚未载入时切到漫画再返回，提示保持到推荐就绪',async()=>{
  assert.deepEqual(pending,[false,true]);
  assert.equal(await evaluate("document.querySelector('.hd-pending').hidden"),true);
 });
 await evaluate("document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});1");

 await t.test('A26 首页先按类型浏览；精选牌不叠镭射，发牌不拖过半秒',async()=>{
  const out=await evaluate("(()=>{const q=s=>document.querySelector(s),y=s=>q(s).getBoundingClientRect().top;const rules=getComputedStyle(q('.hc-card.is-info .dtv-back'),'::after');return {genresFirst:!!(q('.hd-part[data-part=game] .hd-genres').compareDocumentPosition(q('.hd-part[data-part=game] .hd-lists'))&Node.DOCUMENT_POSITION_FOLLOWING),shines:[...document.querySelectorAll('.hc-card :is(.tv-foil,.tv-glare)')].filter(e=>getComputedStyle(e).display!=='none').length,panelLine:rules.content,lastDeal:Math.max(...deal)};})()");
  assert.deepEqual(out,{genresFirst:true,shines:0,panelLine:'none',lastDeal:440},'类型先出现、没有多余光层、三张牌 440ms 就位');
 });

 await t.test('榜单和精选都按界面语言选图，没有对应版本时优先日语原版',async()=>{
  const order=await evaluate(`(async()=>{const {cleanFirst}=await import('/home-cards.js');
   const shots=['ru',null,'ja','en','zh-Hans'].map(lang=>({lang,thumb:'lang-'+lang}));
   const list=async (rows,locale)=>(await cleanFirst({shots:rows},async()=>null,locale)).map(s=>s.lang);
   return [await list(shots,'zh-CN'),await list(shots.slice(0,4),'zh'),await list(shots,'en')];})()`);
  assert.deepEqual(order.map(row=>row[0]),['zh-Hans','ja','en']);
  assert.equal(await evaluate("document.querySelector('.hd-item .hd-cap-img img').dataset.lazy||document.querySelector('.hd-item .hd-cap-img img').dataset.url"),'zt1');
 });
 await t.test('A28 中文预览先露同语言的缩略图，大图晚到不盖过后点的图',async()=>{
  const current="document.querySelector('.hc-card.is-info .hc-shot')";
  assert.equal(await evaluate(current+'.dataset.url'),'zh1','先展示中文发行版的截图');
  assert.equal(await evaluate(current+'.src'),localThumb,'大图未收到前已看见正确预览');
  await evaluate("document.querySelector('.hc-card.is-info .hc-thumb:nth-child(2)').click();1");
  release();
  await until(current+'.src==='+JSON.stringify(other));
  assert.notEqual(await evaluate(current+'.dataset.url'),'zh1','离开的预览不会被旧请求切回');
  await until("!document.querySelector('.hc-card.is-info').getAnimations({subtree:true}).some(a=>a.playState==='running')");
  const tilt=await evaluate(`(()=>{const x=document.querySelector('.hc-card.is-info'),r=x.getBoundingClientRect();x.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'mouse',button:0,clientX:r.left+r.width*.85,clientY:r.top+r.height*.85,bubbles:true}));x.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:r.left+r.width*.85,clientY:r.top+r.height*.85,bubbles:true}));return true;})()`);
  assert.equal(tilt,true);await wait(400);
  const scale=await evaluate("Number((document.querySelector('.hc-card.is-info .tv-face').style.transform.match(/scale\\(([^)]+)/)||[])[1])");
  assert.ok(scale>=.987&&scale<1,'按下时主角卡只轻微下沉：'+scale);
 });
 release();

 await t.test('A20 保留的关注列表安静刷新两次，按一次只关注一次',async()=>{
  const out=await evaluate(`(async()=>{const {bindSocial}=await import('/leaderboard-social.js');
   const el=document.createElement('div');el.innerHTML='<button data-lb-follow="reader-test" data-on="1">关注</button>';
   document.body.append(el);const b=el.firstElementChild,calls=[],toasts=[];let refresh=0;
   const opt={locale:'zh',api:async(a,x)=>{calls.push([a,x.on]);return{state:calls.length===1?'ok':'rate'};},toast:s=>toasts.push(s),
    rerender:()=>{b.textContent='已关注';refresh++;}};
   bindSocial(el,opt);bindSocial(el,opt);b.click();await new Promise(r=>setTimeout(r,0));
   const out={calls,toasts,refresh,text:b.textContent};el.remove();return out;})()`);
  assert.deepEqual(out,{calls:[['leaderboard_follow',true]],toasts:[],refresh:1,text:'已关注'});
 });

 await t.test('A34 主界面用自绘滚动条和拖动指针，不反复显示可见标签',async()=>{
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:380,y:14,button:'none',buttons:0,pointerType:'mouse'});
  await wait(200);
  await evaluate("(()=>{const footer=document.createElement('div');footer.style.height='100vh';document.querySelector('#main').append(footer);return 1;})()");
  await until("document.querySelector('#main').scrollHeight>document.querySelector('#main').clientHeight");
  const styles=await evaluate("(()=>{const a=document.querySelector('#main'),corner=document.querySelector('.corner-nw');return {width:getComputedStyle(a,'::-webkit-scrollbar').width,thumb:getComputedStyle(a,'::-webkit-scrollbar-thumb').boxShadow,cursor:getComputedStyle(corner).cursor};})()");
  await evaluate(`(()=>{const toolbar=document.createElement('div');toolbar.style='position:fixed;z-index:2147483647;top:150px;left:12px;background:#222;color:#fff';toolbar.innerHTML='<button id="repeat" title="See details">See  details</button><button id="only" aria-label="窗口提示" title="窗口提示">…</button><button id="clipped" style="width:40px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="有很长很长的可见名字">有很长很长的可见名字</button>';document.body.append(toolbar);return 1;})()`);
  const hover=async id=>{const pos=await evaluate("(()=>{const r=document.getElementById("+JSON.stringify(id)+").getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()");
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',...pos,button:'none',buttons:0,pointerType:'mouse'});await wait(580);return evaluate("document.querySelector('.megu-tip.on')?.textContent||''");};
  const result={width:styles.width,branded:styles.thumb.includes('rgb(200, 50, 60)'),resize:styles.cursor.includes('resize-nwse.svg'),
   repeat:await hover('repeat'),icon:await hover('only'),clipped:await hover('clipped')};
  assert.deepEqual(result,{width:'16px',branded:true,resize:true,repeat:'',icon:'窗口提示',clipped:'有很长很长的可见名字'},
   '真实主界面使用自绘滚动条/缩放指针，保留必要提示，只省略完全可见的重复标签 '+styles.thumb);
 });
 await t.test('A27 QQ 提示卡完整显示在标题栏和主内容上方',async()=>{
  const state="(()=>{const q=s=>document.querySelector(s),p=q('.qq-titlebar .qq-pill'),c=q('.qq-titlebar .qq-card'),m=q('.learning-mode'),main=q('#main');return {exists:!!p,old:!!q('.hd-foot .qq-pill'),x:p?.getBoundingClientRect().left,px:p?.getBoundingClientRect().right,py:p?.getBoundingClientRect().top,ly:m.getBoundingClientRect().left,w:main.clientWidth,h:main.clientHeight,t:main.getBoundingClientRect().top,open:c&&!c.hidden};})()";
  const before=await evaluate(state);
  assert.equal(before.exists,true,'入口在主窗口顶栏而不是页脚');assert.equal(before.old,false);
  assert.ok(before.px<=before.ly,'QQ 在学习模式左边');assert.equal(before.open,false);
  const p=await evaluate(`(()=>{const b=document.querySelector('.qq-titlebar .qq-pill'),r=b.getBoundingClientRect(),h=b.closest('.titlebar-end').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,inside:r.top>=Math.max(0,h.top)-.5&&r.bottom<=h.bottom+.5,r:r.toJSON(),h:h.toJSON(),anchor:b.parentElement.getBoundingClientRect().toJSON(),css:[getComputedStyle(b).margin,getComputedStyle(b).translate,getComputedStyle(b).height,getComputedStyle(b).display,getComputedStyle(b).alignSelf]};})()`);
  assert.equal(p.inside,true,'整个 QQ 按钮都在可见顶栏第一行 '+JSON.stringify(p));
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y,button:'none',buttons:0,pointerType:'mouse'});
  await until("!!document.querySelector('.qq-titlebar .qq-card.qq-card-in')");await wait(300);
  const after=await evaluate(state);assert.deepEqual([after.w,after.h,after.t],[before.w,before.h,before.t],'浮层不挤动视口');
  const visible=await evaluate(`(()=>{const b=document.querySelector('.qq-titlebar .qq-card'),r=b.getBoundingClientRect(),p=document.querySelector('.qq-titlebar .qq-pill').getBoundingClientRect();
   const center=sel=>{const o=b.querySelector(sel),g=o.getBoundingClientRect();return{x:Math.round(g.left+g.width/2),y:Math.round(g.top+g.height/2)};};
   const pic=center('.qq-qr'),join=center('[data-qq-open]'),hit=q=>document.elementFromPoint(q.x,q.y);
   return {anchored:p.left+p.width/2>=r.left&&p.left+p.width/2<=r.right&&r.top>=p.bottom-1,
    qr:hit(pic)===b.querySelector('.qq-qr'),bottom:!!hit(join)?.closest('[data-qq-open]'),join};})()`);
  assert.deepEqual([visible.anchored,visible.qr,visible.bottom],[true,true,true],'卡片正下方，二维码中心和最下方按钮能真正命中');
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...visible.join,button:'none',buttons:0,pointerType:'mouse'});
  await wait(400);
  assert.equal((await evaluate(state)).open,true,'指针进入浮层底部不关闭');
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:3,y:500,button:'none',buttons:0,pointerType:'mouse'});
  await until("!document.querySelector('.qq-titlebar .qq-card').matches(':popover-open')");
 });


});
