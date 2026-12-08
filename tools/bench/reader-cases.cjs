// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Reader page cases (--edge --runtime): the real web/reader page in headless Edge (own profile, off-screen), bound to a fake
   game window, talking to a real services/reader.cjs Reader and the installed tokenizer in this process (the page's
   service calls go through a CDP binding instead of the desktop host). Each round delivers a new line the way the hook does
   (galStatus hookSource) and then clicks the line's first kanji word like a player.
     web.reader-line   line delivered -> its furigana drawn (note: -> its text drawn)
     web.reader-click  real mouse press on a word -> the word card on screen with its text */
const fs=require('node:fs'),path=require('node:path');
const F=require('./fixture.cjs');
const repo=path.resolve(__dirname,'..','..');
const req=rel=>require(path.join(repo,rel));
const LINES=['「それにしても、今日はずいぶんと暑いですね。」','俺は彼女の言葉を聞いて、思わず立ち止まってしまった。','窓の外では、桜の花びらが静かに舞い落ちていた。','「ねえ、明日の放課後、一緒に図書館へ行かない？」','そのうち上の二人が戻ってくるだろう、と私は考えていた。'];

async function open(ctx,label){
 const root=F.makeRoot(label);if(!F.linkRuntime(root,ctx.runtime))throw Error('--runtime must be an installed MeguLit runtime folder');process.env.MEGULIT_ROOT=root;
 const J=path.join(repo,'core','jmdict-index.cjs');/* with the dictionary index when this checkout has it (tools/bench/cases.cjs prebuiltIndex) */
 if(fs.existsSync(J)&&!process.env.MEGULIT_BENCH_NO_INDEX){const X=require(J),files=X.sourceFiles(path.join(root,'runtime','dictionaries')),name=path.basename(X.cacheFile(X.stampOf(files))),shared=path.join(require('node:os').tmpdir(),'megulit-bench-jmdict-index',name);if(!fs.existsSync(shared))X.build(files,shared);fs.linkSync(shared,path.join(root,'cache',name));}
 req('services/store.cjs').openStore(root).close();
 const {LocalLearning}=req('core/learning-native.cjs'),{Reader}=req('services/reader.cjs');
 const learning=new LocalLearning(root,()=>{});await learning.tokenize('準備');
 const runtime={root,folder:path.join(root,'data','config'),learning:()=>learning,emit(){},libraryOnly:()=>false};
 const reader=Object.assign(Object.create(Reader.prototype),{runtime,root,folder:runtime.folder,active:()=>true});
 const svc=async r=>{
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message')return await reader.message(r.message).catch(()=>({replies:[]}));
  if(r.action==='reader_invoke')return await reader.invoke(r.command,r.args);
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  return {};};
 const {startWeb}=req('validation/library-views-perf.cjs'),{launch}=req('services/cardinal/cdp.cjs'),{openAppPage}=req('validation/helpers/edge-page-ready.cjs');
 const web=await startWeb({call(){}}),browser=await launch({viewport:{width:1600,height:900}}),{page}=browser;
 await page.exposeFunction('benchService',r=>svc(r));
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>cmd==='service'?window.benchService(args?.request||{}):{}};});
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 await page.evaluate(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');
  b.galLayout({clientX:0,clientY:0,clientWidth:1600,clientHeight:900,readerX:200,readerY:640,readerWidth:1100,readerHeight:200,workBottom:900});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});document.body.classList.add('megulit-gal-bound');});
 return {root,learning,web,browser,page};
}
async function close(s){try{await s.browser?.close();}catch{}try{s.web?.close();}catch{}s.learning?.stop();await new Promise(r=>setTimeout(r,500));F.removeRoot(s.root);}
/* one new line: ms to its text and to its furigana */
function line(s,round){const text=LINES[round%LINES.length]+(round>=LINES.length?'　'+round:'');
 return s.page.evaluate(async([line,seq])=>{const b=window.__megulitChinese,t0=performance.now();let shown=0,ruby=0;
  b.galStatus({hookSourceOrigin:'live',hookSource:line,hookSequence:seq});
  for(;;){await new Promise(r=>requestAnimationFrame(r));const now=performance.now(),s=document.querySelector('.megulit-hook-reader .sentence-text');
   if(!shown&&s?.dataset.sequence===String(seq))shown=now-t0;if(shown&&s?.querySelector('.megulit-ruby-base[data-megulit-reading]')){ruby=now-t0;break;}if(now-t0>10000)break;}
  return {shown,ruby};},[text,1000+round]);}
/* a real press on the first kanji word: ms to the word card on screen */
async function click(s){
 /* the typewriter has shown the whole line: a letter still to come cannot be clicked */
 await s.page.evaluate(async()=>{const t0=performance.now();while(performance.now()-t0<8000&&document.querySelector('[data-megulit-typing="true"],.megulit-typewriter-pending'))await new Promise(r=>setTimeout(r,20));await new Promise(r=>setTimeout(r,100));});
 const at=await s.page.evaluate(()=>{const t=[...document.querySelectorAll('.megulit-hook-reader .char-token')].find(e=>/[一-龯]/.test(e.textContent)),r=t.getBoundingClientRect();
  window.__benchCard=0;window.__benchClick=0;addEventListener('pointerdown',()=>{window.__benchClick=performance.now();},{once:true,capture:true});
  window.__benchCardWatch?.disconnect();window.__benchCardWatch=new MutationObserver(()=>{const c=document.querySelector('.megulit-selection-card,.megulit-dictionary-card');if(c&&c.getBoundingClientRect().width>0&&c.textContent.trim().length>2&&!window.__benchCard)window.__benchCard=performance.now();});
  window.__benchCardWatch.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true});return {x:r.left+r.width/2,y:r.top+r.height/2};});
 for(const type of ['mouseMoved','mousePressed','mouseReleased'])await s.page.c.send('Input.dispatchMouseEvent',{type,x:at.x,y:at.y,...(type==='mouseMoved'?{}:{button:'left',clickCount:1})});
 const ms=await s.page.evaluate(async()=>{for(let i=0;i<250&&!window.__benchCard;i++)await new Promise(r=>setTimeout(r,20));window.__benchCardWatch.disconnect();return window.__benchCard?window.__benchCard-window.__benchClick:-1;});
 for(const type of ['keyDown','keyUp'])await s.page.c.send('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await s.page.evaluate(()=>new Promise(r=>setTimeout(r,300)));return ms;
}

module.exports=[
 {name:'web.reader-line',needs:'edge+runtime',title:'阅读层：收到一句台词到注音画出（真实页面+真实分词）',rounds:10,
  setup:ctx=>open(ctx,'reader-line'),
  async run(s,round){const r=await line(s,round);await click(s);return {ms:r.ruby,note:'text '+Math.round(r.shown)+' ms'};},teardown:close},
 {name:'web.reader-click',needs:'edge+runtime',title:'阅读层：点一个词到查词卡出现（真实鼠标事件）',rounds:10,
  setup:ctx=>open(ctx,'reader-click'),
  async run(s,round){await line(s,round);return {ms:await click(s),note:'press to card'};},teardown:close},
];
