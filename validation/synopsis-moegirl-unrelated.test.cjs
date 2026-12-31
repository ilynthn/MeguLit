// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 ピオフィオーレの晩鐘 (虔诚之花的晚钟) showed a song as its synopsis: one of its names was 「ricordo」 and Moegirlpedia's
   「Ricordo」 is a song (Category:日本音乐作品), taken as the game's page because any existing page under any name counted. The owner:
   萌娘百科没有这个作品就别猜，没有就直接 Bangumi，没有的百科是灰色的不让点. Moegirlpedia answers are fakes of the real API answer;
   no network. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Synopses}=require('../core/library.cjs'),policy=require('../core/synopsis-policy.cjs'),sources=require('../services/info-source.cjs');
const tmp=()=>fs.mkdtempSync(path.join(process.env.MEGULIT_TMP||os.tmpdir(),'syn-mg-'));
const json=body=>({ok:true,json:async()=>body});
const SONG='《リコルド》是由しがない高校生创作、由Payton尚未演唱的歌曲，于2023年2月22日上线流媒体平台。同时作为C/W曲收录于2023年3月1日发售的第一张个人单曲《魔法》中。';
/* what zh.moegirl.org.cn answers for these names (2026-12-06): no page for the game's names, the song under 「ricordo」 */
const moegirlAnswer={query:{normalized:[{from:'ricordo',to:'Ricordo'}],pages:{
 '-1':{ns:0,title:'ピオフィオーレの晩鐘',missing:''},'-2':{ns:0,title:'Piofiore no Banshou',missing:''},
 '672667':{pageid:672667,ns:0,title:'Ricordo',extract:SONG,categories:[{ns:14,title:'Category:Payton尚未歌曲'},{ns:14,title:'Category:日本音乐作品'}]}}}};
const BANGUMI='1925年、イタリア南部の港町ブルローネ。教会で暮らす少女リリアーナは、ある日、街を牛耳る三つの組織の抗争に巻き込まれていく。';

test('a Moegirlpedia page under one of the names that is not a game is not the synopsis: Bangumi is, and Moegirlpedia counts as missing',async()=>{
 const s=new Synopses({config:tmp()},{fetcher:async url=>url.startsWith('https://zh.moegirl.org.cn/api.php')?json(moegirlAnswer):{ok:false},
  lookup:async()=>({text:'In 1925, in a southern Italian port town, a girl raised in a church is drawn into a war between three families.',alttitle:'ピオフィオーレの晩鐘',names:['Piofiore no Banshou','ピオフィオーレの晩鐘']}),
  bangumi:async()=>({text:BANGUMI,source:'Bangumi',lang:'ja',id:1,url:'https://bgm.tv/subject/1',name:'ピオフィオーレの晩鐘',nameCn:'虔诚之花的晚钟',score:6.4}),
  translate:async(t,l)=>l==='zh'?'1925年，意大利南部的港口城市。':''});
 await s.get({mediaId:'piofiore',titles:['ピオフィオーレの晩鐘','ricordo'],vndbId:'v21782',lang:'zh'});
 const shown=policy.views(s.read().piofiore,'zh',sources.order('auto','zh'));
 assert.ok(!shown.synopsis.text.includes('リコルド'),'the song is not shown as the synopsis');
 assert.equal(shown.synopsisChoices.moegirl.text,'','Moegirlpedia has no page for this game');
 assert.equal(shown.synopsis.text,BANGUMI,'no Moegirlpedia page: the Bangumi introduction, before the machine-translated VNDB text');
 assert.match(shown.synopsis.source,/^Bangumi/);
 assert.equal(shown.synopsisChoices.preferred,'bangumi');
});

test('a song cached as the synopsis before the fix (mg:1) is not shown and is not kept: the work is asked again and lands on Bangumi',async()=>{
 const config=tmp(),id='piofiore',identity={vndbId:'v21782'};
 /* what synopsis.json held after the wrong match: a fresh entry of the current policy, the song as its Moegirlpedia text */
 fs.writeFileSync(path.join(config,'synopsis.json'),JSON.stringify({[id]:{at:Date.now(),policy:policy.POLICY,mg:1,bg:1,vndbId:'v21782',src:{en:'VNDB'},en:'In 1925, a girl is drawn into a war between three families.',
  moegirl:{text:SONG,src:'萌娘百科 · CC BY-NC-SA 3.0',title:'Ricordo'}}}));
 /* the detail page draws from the cache before the sources answer (services/game-detail.cjs synopsisViews) */
 const cached=policy.views(policy.forWork(JSON.parse(fs.readFileSync(path.join(config,'synopsis.json'),'utf8'))[id],identity),'zh',sources.order('auto','zh'));
 assert.ok(!cached.synopsis.text.includes('リコルド'),'the cached song is not drawn');assert.equal(cached.synopsisChoices.moegirl.text,'');
 let asked=0;
 const s=new Synopses({config},{fetcher:async url=>{if(url.startsWith('https://zh.moegirl.org.cn/api.php')){asked++;return json(moegirlAnswer);}return {ok:false};},
  lookup:async()=>({text:'In 1925, a girl is drawn into a war between three families.',alttitle:'ピオフィオーレの晩鐘',names:['Piofiore no Banshou']}),
  bangumi:async()=>({text:BANGUMI,source:'Bangumi',lang:'ja',id:1,url:'https://bgm.tv/subject/1',name:'ピオフィオーレの晩鐘',nameCn:'虔诚之花的晚钟',score:6.4}),
  translate:async(t,l)=>l==='zh'?'1925年，一个少女被卷入三个家族的争斗。':''});
 await s.get({mediaId:id,titles:['ピオフィオーレの晩鐘','ricordo'],...identity,lang:'zh'});
 assert.equal(asked,1,'Moegirlpedia is asked again');
 const saved=s.read()[id];assert.equal(saved.moegirl,undefined,'the song is not carried into the new entry');
 const shown=policy.views(policy.forWork(saved,identity),'zh',sources.order('auto','zh'));
 assert.equal(shown.synopsis.text,BANGUMI);assert.equal(shown.synopsisChoices.preferred,'bangumi');
});

test('a game page reached by a name or a redirect still counts; a page reached by no name does not',async()=>{
 const {page}=require('../core/moegirl.cjs');
 const game={pageid:478806,ns:0,title:'虔诚之花的晚钟',extract:'《虔诚之花的晚钟》（日语：ピオフィオーレの晩鐘）是Idea Factory旗下乙女游戏品牌Otomate开发的一款乙女游戏，于2018年发售。',categories:[{ns:14,title:'Category:Nintendo Switch游戏'},{ns:14,title:'Category:乙女游戏'}]};
 const hit=await page(['ピオフィオーレの晩鐘','ricordo'],{kind:'game',fetcher:async()=>json({query:{normalized:[{from:'ricordo',to:'Ricordo'}],redirects:[{from:'ピオフィオーレの晩鐘',to:'虔诚之花的晚钟'}],pages:{...moegirlAnswer.query.pages,478806:game}}})});
 assert.equal(hit.title,'虔诚之花的晚钟');assert.equal(hit.url,'https://zh.moegirl.org.cn/'+encodeURIComponent('虔诚之花的晚钟'));
 assert.equal(await page(['ピオフィオーレの晩鐘'],{kind:'game',fetcher:async()=>json({query:{pages:{478806:game}}})}),null,'a page no name leads to');
});

test('the developer panel links Moegirlpedia only when it has the developer\'s page, never a search',async()=>{
 const P=require('../services/seed-producer.cjs'),root=tmp();
 const vndb={results:[{name:'Otomate',original:'オトメイト',aliases:[],description:'Otomate is a brand of Idea Factory making games for women.',extlinks:[{name:'website',url:'https://www.otomate.jp/'}]}]};
 const song={query:{pages:{1:{ns:0,title:'Otomate',extract:'《Otomate》是某位歌手演唱的歌曲，收录于其第一张专辑之中，发售于某年某月某日。',categories:[{ns:14,title:'Category:日本音乐作品'}]}}}};
 const info=await P.producer(root,'p1000',{fetch:async u=>u.includes('moegirl')?json(song):json(vndb),order:['moegirl','vndb']});
 assert.deepEqual(info.links.map(l=>l.kind),['vndb','site'],'no Moegirlpedia link');
 await assert.rejects(P.open(root,'p1000','moegirl',{spawnFn:()=>{throw Error('opened');}}),/INVALID_LINK/);
 const company={query:{pages:{1:{ns:0,title:'Otomate',extract:'Otomate（日文：オトメイト）是日本的一家游戏制作品牌，主要制作和发行女性向游戏。',categories:[{ns:14,title:'Category:乙女游戏公司'}]}}}};
 const found=await P.producer(tmp(),'p1000',{fetch:async u=>u.includes('moegirl')?json(company):json(vndb),order:['moegirl','vndb']});
 assert.deepEqual(found.links.map(l=>l.kind),['vndb','site','moegirl']);assert.equal(found.links[2].url,'https://zh.moegirl.org.cn/Otomate');assert.equal(found.source,'moegirl');
});

test('the source picker greys out a source without this work and opens on the first source that has it',async()=>{
 const {launch}=require('../services/cardinal/cdp.cjs');
 const web=path.resolve(__dirname,'../web'),origin='http://megulit-synopsis-glass.test';
 const css=[...fs.readFileSync(path.join(web,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>`<link rel="stylesheet" href="${m[1]}">`).join('');
 const state=policy.views({en:'In 1925, a girl is drawn into a war between three families.',src:{en:'VNDB'},
  bangumi:{text:BANGUMI,src:'Bangumi',lang:'ja',name:'ピオフィオーレの晩鐘',nameCn:'虔诚之花的晚钟',score:6.4,url:'https://bgm.tv/subject/1'}},'zh',sources.order('auto','zh'));
 const browser=await launch({viewport:{width:1100,height:620}}),{page}=browser;
 try{
  page.route(url=>{
   if(!url.startsWith(origin+'/'))return 'abort';
   const file=new URL(url).pathname.slice(1);
   if(!file)return {body:`<html lang="zh">${css}<body><main class="main" data-kids="dtv-bg"></main></body></html>`,headers:{'content-type':'text/html; charset=utf-8'}};
   const ext=path.extname(file),type=ext==='.js'?'text/javascript':ext==='.css'?'text/css':'';
   if(!type)return 'abort';
   try{return {body:fs.readFileSync(path.join(web,file)),headers:{'content-type':type+'; charset=utf-8'}};}
   catch{return {status:404};}
  });
  await page.goto(origin+'/');
  await page.evaluate(async state=>{
   /* the owner had picked 萌娘百科 on this game before */
   localStorage.setItem('megulit-synopsis-source:zh:g','moegirl');
   const {renderGamePage}=await import('/game-detail.js'),{enhanceSelects}=await import('/select-control.js'),empty=()=>{};
   const api=async action=>{if(action==='game_enrich')setTimeout(()=>{window.enriched=true;},50);return action==='game_detail'||action==='game_enrich'?{...state,game:{title:'ピオフィオーレの晩鐘',available:true},info:{},counts:{sessions:0},sessions:[],reception:{reviews:[]}}:null;};
   const main=document.querySelector('main');
   await renderGamePage({main,locale:'zh',id:'g',api,esc:String,icon:()=>'',cover:()=>'',number:String,datetime:String,relativeTime:()=>'',isCurrent:()=>true,
    onBack:empty,onRemove:empty,onEdit:empty,onLaunch:empty,toast:empty});
   enhanceSelects(main);
  },state);
  /* the sources have answered: the overview is drawn again without the loading text */
  await page.waitForFunction(()=>window.enriched===true);
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  const shots=process.env.MEGULIT_SYNOPSIS_GLASS_SCREENSHOTS;
  /* screenshots only: without motion the list is drawn at once (it fades in otherwise) */
  if(shots)await page.c.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  const shot=async name=>{if(shots)fs.writeFileSync(path.join(shots,name),Buffer.from((await page.c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));};
  await shot('synopsis-closed.png');
  const read=()=>page.evaluate(()=>({label:document.querySelector('.synopsis-actions .select-trigger').textContent,body:document.querySelector('#game-synopsis-body').textContent,
   rows:[...document.querySelectorAll('.select-popup>button')].map(b=>({name:b.querySelector('.select-name')?.textContent,note:b.querySelector('.select-note')?.textContent||'',disabled:b.disabled}))}));
  await page.evaluate(()=>document.querySelector('.synopsis-actions .select-trigger').click());
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  await shot('synopsis-open.png');
  const open=await read();
  assert.equal(open.label,'Bangumi','opens on Bangumi, the saved 萌娘百科 pick has nothing to show');
  assert.equal(open.body,BANGUMI);
  assert.deepEqual(open.rows,[{name:'Bangumi',note:'',disabled:false},{name:'萌娘百科',note:'没有收录',disabled:true},{name:'VNDB',note:'',disabled:false}]);
  await page.evaluate(()=>document.querySelectorAll('.select-popup>button')[1].click());
  const after=await read();
  assert.equal(after.label,'Bangumi','a greyed-out source cannot be picked');assert.equal(after.body,BANGUMI);
 }finally{await browser.close();}
});
