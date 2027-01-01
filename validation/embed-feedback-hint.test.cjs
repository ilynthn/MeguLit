// E346 (user 2026-11-10): when no stream of any engine can be embedded, MeguLit tells the user to send feedback
// with the game name and a screenshot instead of only saying the original stays visible.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const {HookControl}=require('../core/hook-control.cjs');

function readerNotices(){
 const visible=new Set(),timers=new Map(),collections=[];
 let next=0;
 const document={
  readyState:'complete',documentElement:{lang:'zh'},head:{append(){}},
  body:{classList:{toggle(){}},appendChild(n){visible.add(n);}},
  createElement:()=>({style:{},setAttribute(){},addEventListener(type,fn){this['on'+type]=fn;},remove(){visible.delete(this);}}),
  querySelectorAll:()=>[],querySelector:s=>[...visible].find(n=>s.slice(1).split('.').every(c=>n.className.split(' ').includes(c)))
 };
 const reader={galStatus(){}};
 require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'../web/reader/modules/hook-panel.js'),'utf8'),{
  window:{__megulitChinese:reader},document,MutationObserver:class{observe(){}},
  Set:class extends Set{constructor(...args){super(...args);collections.push(this);}},
  Map:class extends Map{constructor(...args){super(...args);collections.push(this);}},
  setTimeout(fn,ms){timers.set(++next,{fn,ms});return next;},clearTimeout(id){timers.delete(id);}
 });
 function fire(ms){
  for(const [id,timer] of [...timers])if(timer.ms===ms&&timers.delete(id))timer.fn();
 }
 return {send:reader.galStatus,visible,timers,fire,get:document.querySelector,retained:()=>collections.reduce((sum,c)=>sum+c.size,0)};
}

test('反复重启游戏不保留往局的提示标记或计时器',()=>{
 const r=readerNotices();
 for(let i=1;i<=100;i++)r.send({gameProcessId:7,gameStarted:String(i),sourceChinese:true,hookEmbedUnsupported:true,sharedAdaptation:i});
 assert.equal(r.visible.size,3);
 assert.ok(r.retained()<=6,'提示记录数量为 '+r.retained());
 assert.equal(r.timers.size,3);
 r.send({type:'gameClosed'});
 assert.equal(r.retained(),0);
 assert.equal(r.timers.size,0);
 assert.equal(r.visible.size,0);
});

test('换游戏立即撤回旧提示，同一局手动关闭和自然消失后都不重复提示',()=>{
 const r=readerNotices();
 const status={gameProcessId:7,gameStarted:'1',sourceChinese:true,hookEmbedUnsupported:true,sharedAdaptation:1};
 r.send(status);
 const n=r.get('.megulit-embed-feedback');
 n.onclick({stopPropagation(){}});n.onclick({stopPropagation(){}});
 r.fire(650);
 assert.equal(r.visible.size,2);
 assert.equal(r.timers.size,2);
 r.fire(8000);r.fire(650);
 assert.ok(r.get('.megulit-chinese-notice'));
 r.fire(20000);r.fire(650);
 r.send(status);
 assert.equal(r.visible.size,0);
 r.send({sourceForeign:true});
 assert.ok(r.get('.megulit-chinese-notice.is-foreign'));
 r.send({gameProcessId:8});
 assert.equal(r.visible.size,0);
 assert.equal(r.timers.size,0);
 r.send({sourceForeign:true,hookEmbedUnsupported:true});
 assert.equal(r.visible.size,2);
 r.send({sourceForeign:false,hookEmbedUnsupported:false});
 assert.equal(r.timers.size,0);
 assert.equal(r.visible.size,0);
});

function host(threads){const sent=[];return {sent,preferences:{hookHide:true,hookProfile:'read'},state:{gameProcessId:7,gameStarted:'t',bound:true},
 hooks:{state:{hookThreads:threads}},notify:m=>sent.push(m),send:()=>{},save(p){this.preferences=p;}};}

test('read-only streams with text end in the feedback hint, flagged for the caption and panel',()=>{
 let now=0;const h=host([{id:'a',name:'YU-RIS2',sample:'「こんにちは」',selected:true,embeddable:false}]);const c=new HookControl(h,()=>now);c.plan='read';c.running=true;
 c.apply();assert.equal(h.sent.at(-1).hookCheckState,'waiting');
 now=9000;c.apply();const last=h.sent.at(-1);
 assert.equal(last.hookEmbedUnsupported,true);assert.match(last.hookCheckMessage,/顶栏的「遇到问题？点这里反馈」.*游戏名和截图.*一天内/);
});

test('starting an embed clears the hint; an embeddable stream never shows it',()=>{
 let now=0;const h=host([{id:'e',name:'EmbedYURIS6',sample:'「こんにちは」',selected:true,embeddable:true}]);const c=new HookControl(h,()=>now);c.plan='read';c.running=true;
 c.apply();now=9000;c.apply();
 assert.ok(!h.sent.some(m=>m.hookEmbedUnsupported===true));assert.ok(h.sent.some(m=>m.hookProfile==='embed'&&m.hookEmbedUnsupported===false));
});

test('reader shows the hint once per game and keeps a feedback button in the panel',()=>{
 const ui=fs.readFileSync(path.join(__dirname,'..','web/reader/modules/hook-panel.js'),'utf8');
 assert.doesNotMatch(ui,/querySelector\('\.sentence-window'\)/,'no notice goes into the sentence window');assert.match(ui,/trackNotice\('feedback',n,8000\)/);
 assert.match(ui,/data-hook-feedback/);assert.match(ui,/github\.com\/ilynthn\/MeguLit\/issues/);
 for(const lang of ['zh:','ja:','en:'])assert.ok(ui.includes(lang),lang);
});

/* 2026-11-21 (owner, ファタモルガーナの館 incr11, screenshot orange-marker-27: 「已经隐藏了却显示了这个提示」 — a narrow brown box over 「う」 at the end of
   「君がどんな姿になっていようとも」 and over the translation). hook-events: 23:31:21.984 隐藏检查通过, 23:31:37.856 render mode embed -> custom (glyph
   mode blank, read-only stream), then 这个游戏暂时不能隐藏原文 every 2 s until 23:32:35. The original was hidden all along (glyph layer + MeguLit's own
   drawing on the game's place). */
const fata=over=>{const h=host([{id:'52c3a7:0:32',name:'KiriKiri2',sample:'君がどんな姿になっていようとも',selected:true,embeddable:false}]);
 h.hooks.enabled=true;h.hooks.route='custom';h.hooks.ownTextFn=()=>true;h.hooks.compositedFn=()=>false;Object.assign(h,over||{});return h;};
test('recorded ファタ 23:31:37: hidden by the glyph layer and redrawn in place, no "cannot hide" hint',()=>{
 let now=0;const h=fata();const c=new HookControl(h,()=>now);c.plan='read';c.running=true;c.apply();
 for(now=2000;now<=60000;now+=2000)c.apply();
 assert.ok(!h.sent.some(m=>m.hookEmbedUnsupported===true),'never flagged');assert.ok(!h.sent.some(m=>/暂时不能隐藏原文/.test(m.hookCheckMessage||'')));
 assert.ok(h.sent.some(m=>m.hookEmbedUnsupported===false&&/原文已隐藏/.test(m.hookCheckMessage||'')));
 /* the same game without that route (nothing hides it) still gets the hint */
 let t=0;const g=fata();g.hooks.enabled=false;g.hooks.route='read';const d=new HookControl(g,()=>t);d.plan='read';d.running=true;d.apply();t=9000;d.apply();
 assert.equal(g.sent.at(-1).hookEmbedUnsupported,true);
});
test('read mode chosen on purpose (self-check / text effects): the read-mode line, never "send feedback"; a stale hint is cleared',()=>{
 let now=0;const h=fata();h.hooks.enabled=false;h.hooks.route='read';const c=new HookControl(h,()=>now);c.plan='read';c.running=true;c.apply();now=9000;c.apply();
 assert.equal(h.sent.at(-1).hookEmbedUnsupported,true,'before: flagged');
 h.textEffectsHold={hookHide:true,why:'效果帧过多'};h.preferences={...h.preferences,hookHide:false};c.apply(true);
 const last=h.sent.filter(m=>'hookEmbedUnsupported' in m).at(-1);assert.equal(last.hookEmbedUnsupported,false);assert.match(last.hookCheckMessage,/已自动改为只显示译文：效果帧过多/);
 const ui=fs.readFileSync(path.join(__dirname,'..','web/reader/modules/hook-panel.js'),'utf8');
 /* d2765cbc (owner): no automatic path switches to read mode any more (textEffectsHold is never set by GalNative), so Alt+T has no
    automatic read state to spare from the feedback line; its read-mode hint is a separate line shown only while still hiding */
 assert.match(ui,/if\(m\.hookEmbedUnsupported===true\)captionFeedback\(\);/);assert.match(ui,/fx\.hidden=!\(state\.readModeHint===true&&state\.hookHide===true\)/);
});
test('the hint is its own fixed box, never inside the sentence window (an anchored line squeezed it into a strip at the line end)',()=>{
 const ui=fs.readFileSync(path.join(__dirname,'..','web/reader/modules/hook-panel.js'),'utf8'),f=ui.slice(ui.indexOf('function captionFeedback'),ui.indexOf('function captionFeedback')+1600);
 assert.ok(!/host\.appendChild\(n\)/.test(f));assert.match(f,/cssText\+=FIXED/);assert.match(ui,/const FIXED='position:fixed/);assert.match(f,/document\.body\.appendChild\(n\)/);
});
/* 2026-12-26: the verdict fell while a game was closing and was still there at its next start: for the first eight seconds the reader took the original
   for visible and did not paint its own letters, although the original was hidden from the first sentence on */
test('「不能隐藏原文」只算那一次启动的：重开游戏后第一句马上就能画出来',()=>{
 let now=0;const h=host([{id:'a',name:'WideCharToMultiByte',sample:'「こんにちは」',selected:true,embeddable:false}]);const c=new HookControl(h,()=>now);c.plan='read';c.running=true;
 c.apply();now=9000;c.apply();assert.equal(h.sent.at(-1).hookEmbedUnsupported,true);
 h.state={...h.state,gameProcessId:8,gameStarted:'u'};now=10000;c.apply();
 assert.equal(h.sent.filter(m=>'hookEmbedUnsupported' in m).at(-1).hookEmbedUnsupported,false,'said with the first check of the new run');
 now=19000;c.apply();assert.equal(h.sent.at(-1).hookEmbedUnsupported,true,'and found again if it still holds');
});
