// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 社区的四处小毛病：没有上榜词时的句子、今日配图的缓存、从别处点进来的那条新闻、第三方榜单限流后的冷却。不开浏览器。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const load=(f,fresh='')=>import(pathToFileURL(path.join(__dirname,'..',f)).href+fresh),charts=require('../services/charts.cjs');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const tick=()=>new Promise(r=>setTimeout(r,20));

test('一周没有上榜词时，三种语言各是一句通顺的话，不把栏目名拼进去',async()=>{
 const {hotHTML,leaderboardWords}=await load('web/leaderboard-view.js'),say=(category,l)=>hotHTML({state:'ok',settled:true,category,weeks:[],awards:[]},leaderboardWords(l),l,esc);
 const want={zh:['这一周还没有人查过单词','这一周还没有人查过短语','这一周还没有人查过短句'],ja:['この週はまだ誰も単語を調べていません','この週はまだ誰もフレーズを調べていません','この週はまだ誰も短文を調べていません'],en:['Nobody looked up any words this week','Nobody looked up any phrases this week','Nobody looked up any sentences this week']};
 for(const l of ['zh','ja','en'])['word','phrase','sentence'].forEach((c,i)=>assert.ok(say(c,l).includes(want[l][i]),l+' '+c+': '+say(c,l).replace(/<[^>]+>/g,' ')));
 assert.ok(say('','zh').includes('这一周还没有人查词'));
});

/* 只有今日这一页会碰到的那几个节点 */
function stage(t,{saved='',focus='',items=[]}){
 const store=v=>({getItem:k=>v[k]??null,setItem:(k,x)=>{v[k]=x;},removeItem:k=>{delete v[k];}}),seen=[],local={'megulit-daily-cat':saved};
 class Watcher{constructor(run){this.run=run;this.boxes=new Set();this.live=true;seen.push(this);}observe(b){this.boxes.add(b);}unobserve(b){this.boxes.delete(b);}disconnect(){this.boxes.clear();this.live=false;}}
 const old=Object.fromEntries(['localStorage','sessionStorage','IntersectionObserver','window'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 for(const [k,value] of Object.entries({localStorage:store(local),sessionStorage:store({'megulit-daily-focus':focus}),IntersectionObserver:Watcher,window:{addEventListener(){},removeEventListener(){}}}))Object.defineProperty(globalThis,k,{configurable:true,writable:true,value});
 t.after(()=>{for(const [k,d] of Object.entries(old))if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];});
 const classList={add(){},remove(){},toggle(){}},node=()=>({innerHTML:'',textContent:'',classList,querySelector:()=>null,querySelectorAll:()=>[]}),parts={top:node(),list:node()};
 const cf={classList},head={innerHTML:'',querySelectorAll:()=>[],querySelector:()=>({})};
 const body={querySelector:s=>s==='.cf'?cf:s==='[data-cf-head]'?head:parts[/data-cf="(\w+)"/.exec(s)?.[1]]||null};
 const api=async action=>action==='daily_view'?{state:'ok',news:{items},words:{words:[]}}:action==='front_releases'?{items:[]}:null;
 return {page:{querySelector:s=>s==='.lb-body'?body:null},parts,head,api,seen,local};
}
const story=(id,type)=>({title:'记事'+id,link:'https://a.test/'+id,source:'S',date:'2027-01-01',image:'',types:[type]});

test('从别处点进来的那条新闻不在记住的类型里时，直接看到它；记住的类型不改',async t=>{
 const front=await load('web/community-front.js','?focus'),s=stage(t,{saved:'novel',focus:'https://a.test/g',items:[story('n','novel'),story('g','game')]});
 await front.mountFront(s.page,{api:s.api,locale:'zh',esc});
 assert.match(s.parts.top.innerHTML,/cf-lead[\s\S]*?https:\/\/a\.test\/g/);assert.ok(s.parts.top.innerHTML.indexOf('记事g')<(s.parts.top.innerHTML+'记事n').indexOf('记事n'));
 assert.match(s.head.innerHTML,/data-cf-type="all" aria-pressed="true"/);assert.equal(s.local['megulit-daily-cat'],'novel');
});

test('今日的配图只留最近的几十张；换一次画面旧的观察停掉，离开社区全部放掉',async t=>{
 const front=await load('web/community-front.js','?pictures'),s=stage(t,{items:[story('g','game')]});let asked=0;
 const api=async(action,args)=>action==='daily_image'?(asked++,'data:image/png;base64,'+args.ref):s.api(action,args);
 await front.mountFront(s.page,{api,locale:'zh',esc});const first=s.seen.at(-1);
 const box=ref=>{const img={dataset:{dlThumb:ref}};return {querySelector:()=>img,classList:{add(){}},closest:()=>null,img};},show=async(w,refs)=>{const boxes=refs.map(box);w.run(boxes.map(target=>({isIntersecting:true,target})));await tick();assert.ok(boxes.every(b=>b.img.src));};
 const refs=Array.from({length:200},(_,i)=>'r'+i);
 await show(first,refs);assert.equal(asked,200);
 await show(first,['r199','r198']);assert.equal(asked,200,'刚看过的不重取');
 await show(first,['r0']);assert.equal(asked,201,'最早的已经放掉');
 await front.mountFront(s.page,{api,locale:'zh',esc});const second=s.seen.at(-1);assert.notEqual(second,first);assert.equal(first.live,false);assert.equal(second.live,true);
 front.leaveFront();assert.equal(second.live,false);
 await front.mountFront(s.page,{api,locale:'zh',esc});await show(s.seen.at(-1),['r199']);assert.equal(asked,202,'离开后不再占着');
 assert.match(require('./flat-source.cjs')(path.join(__dirname,'..','web','app.js')),/if\(route==='leaderboard'\)stopDetailPage=leaveFront;/,'离开社区这一页时会调用');
});

test('第三方榜单限流又没有存过的名单：十分钟内不再请求，用户点重试照样请求',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-front-cool-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:150}));
 const env={MEGULIT_RELAY_BASE:'https://relay.test'};let asked=0,status=429;const ask=(more={})=>charts.view(root,null,{board:'ln',source:'anilist',...more},{env,fetch:async()=>{asked++;return {ok:false,status,json:async()=>({}),headers:{get:()=>''}};}});
 assert.equal((await ask()).error,'HTTP_429');const once=asked;assert.ok(once>0);
 const again=await ask();assert.equal(again.error,'HTTP_429');assert.equal(again.state,'error');assert.equal(asked,once,'歇着的时候不请求');
 await ask({retry:true});assert.ok(asked>once,'自己点的重试放行');
 const {chartsHTML}=await load('web/charts-view.js');assert.match(chartsHTML(again,'zh',esc),/data-lb-retry/);
 const bridge=require('./flat-source.cjs')(path.join(__dirname,'..','services','bridge.cjs'));assert.match(bridge,/case 'charts_view':[^\n]*?retry:request\.retry===true/);
});
