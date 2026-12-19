// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 (owner: 月姫 only showed VNDB; Bangumi, 批評空間 and 2DFan cannot all lack it). The answers below are the real ones the
   three sites gave on 2026-12-19 for the library entry 月姫 (folder 月姬 v1.4), trimmed to the fields the lookup reads:
   - Bangumi's v0 search hides R18 works from anonymous requests (no 1908 月姫 in its first page, v0/subjects/1908 is 404);
     the legacy search lists 1908 月姫 with its score.
   - 批評空間 moved to erogamescape.org; the old host turns the POST into a GET through a 301 and only the empty form comes back.
   - 2DFan sends every anonymous request to its login page. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {GameReviews}=require('../services/game-reviews.cjs');

const TITLES=['月姫','月姬 v1.4','Tsukihime','月姬'];
const LEGACY={results:1000,list:[
 {id:46874,type:4,name:'月姫 -A piece of blue glass moon-',name_cn:'月姬 -A piece of blue glass moon-',rating:{score:8.2,total:2049}},
 {id:96131,type:4,name:'月姫PLUS-DISC',name_cn:'月姬 PLUS-DISC',rating:{score:6.5,total:262}},
 {id:1908,type:4,name:'月姫',name_cn:'月姬',rating:{score:8.2,total:2632}},
 {id:385984,type:4,name:'月姫 -The other side of red garden-',name_cn:'月姬 -The other side of red garden-',rating:{score:8,total:4}}]};
const V0={total:10,data:[[385984,'月姫 -The other side of red garden-','月姬 -The other side of red garden-'],[605159,'月姫打 -Minus Disc-',''],
 [408886,'十三月のふたり姫','十三月的双人公主'],[705608,'夜は眠れない/月姫編',''],[22683,'月華繚乱ROMANCE','月华缭乱ROMANCE']].map(([id,name,name_cn])=>({id,name,name_cn}))};
const EGS_FORM='<div id="form_main"><form action="/~ap2/ero/toukei_kaiseki/sql_for_erogamer_form.php" method="post"><textarea name="sql">SELECT id FROM brandlist WHERE id = \'1\'</textarea></form></div>';
const EGS_ROWS='<div id="query_result"><div id="query_result_main"><table>\n<tr><th>id</th><th>gamename</th><th>median</th><th>count2</th></tr>\n<tr><td>1610</td><td>月姫</td><td>85</td><td>2386</td></tr>\n</table>\n</div></div>';
const EGS_SCORE='<div id="query_result_main"><table>\n<tr><th>median</th><th>average2</th><th>count2</th></tr>\n<tr><td>85</td><td>83</td><td>2386</td></tr>\n</table>\n</div>';

function sites({egsNew=EGS_ROWS}={}){
 return async(url,options={})=>{
  const u=new URL(url);
  if(u.host==='api.bgm.tv'&&u.pathname.startsWith('/search/subject/'))return Response.json(LEGACY);
  if(u.host==='api.bgm.tv'&&u.pathname==='/v0/search/subjects')return Response.json(V0);
  if(u.host==='api.bgm.tv')return Response.json({title:'Not Found',description:'resource can\'t be found in the database or has been removed'},{status:404});
  if(u.host==='2dfan.com')return {ok:true,status:200,redirected:true,url:'https://2dfan.com/login?gate=sg',text:async()=>'<main class="nexus-main">用户登录</main>'};
  if(u.host==='erogamescape.dyndns.org')return new Response(EGS_FORM);
  if(u.host==='erogamescape.org'){const sql=decodeURIComponent(String(options.body).slice(4));return new Response(/where id=/.test(sql)?EGS_SCORE:egsNew);}
  if(u.host==='api.vndb.org'&&u.pathname==='/kana/vn')return Response.json({results:[{rating:81.7,votecount:11849}]});
  if(u.host==='api.vndb.org')return Response.json({results:[],more:false});
  throw Error('unexpected request '+url);
 };
}
function reviews(t,fetcher){
 require('../core/bangumi.cjs')._reset();
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-review-tsukihime-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const service=new GameReviews(root,fetcher);
 service.game=id=>({id,titles:TITLES,title:'月姫',vndb:'v7',vndbManual:'',appid:''});
 return service;
}
const shown=platforms=>Object.fromEntries(platforms.map(p=>[p.key,p.available?`${p.value}/${p.scale} ${p.matched||''}`.trim():p.error?'获取失败':'未收录']));

test('月姫: Bangumi and 批評空間 show their scores; 2DFan behind its login page is a failure, not 未收录',async t=>{
 const service=reviews(t,sites());
 const {platforms}=await service.summary('game');
 const view=shown(platforms);
 assert.equal(view.bangumi,'8.2/10 月姬');
 assert.equal(view.egs,'85/100 月姫');
 assert.equal(view.vndb,'8.2/10');
 assert.equal(view.twodfan,'获取失败');
 assert.equal(service.readSources().game.twodfan,undefined,'a login page must not be remembered as "no such game"');
 assert.equal(platforms.find(p=>p.key==='egs').url,'https://erogamescape.org/~ap2/ero/toukei_kaiseki/game.php?game=1610');
});

test('a 批評空間 answer without the result table is a failed lookup, not an empty one',async t=>{
 const service=reviews(t,sites({egsNew:EGS_FORM}));
 const {platforms}=await service.summary('game');
 assert.equal(shown(platforms).egs,'获取失败');
 assert.equal(service.readSources().game.egs,undefined);
});

/* 12-19 (owner: CLANNAD has no 批評空間 score either) a match remembered before the move: the score query went to the old host and
   came back as the form, so the score showed — and 0 votes. Real row for 3454 CLANNAD on 2026-12-19. */
test('CLANNAD: a 批評空間 match remembered from before still gets its score',async t=>{
 const service=reviews(t,async(url,options={})=>{const u=new URL(url);
  if(u.host==='erogamescape.dyndns.org')return new Response(EGS_FORM);
  if(u.host==='erogamescape.org')return new Response('<div id="query_result_main"><table>\n<tr><th>median</th><th>average2</th><th>count2</th></tr>\n<tr><td>90</td><td>87</td><td>3304</td></tr>\n</table>\n</div>');
  throw Error('offline');});
 service.game=id=>({id,titles:['CLANNAD','クラナド'],title:'CLANNAD',vndb:'',vndbManual:'',appid:''});
 service.saveSource('game','egs',{id:'3454',title:'CLANNAD',at:Date.now()});
 const egs=(await service.summary('game')).platforms.find(p=>p.key==='egs');
 assert.deepEqual([egs.value,egs.votes],[90,3304]);
});

/* Bangumi's legacy search takes the keyword in the path: Fate/stay night (even as %2F) answered its real "Not Found" */
test('Fate/stay night: the slash in the name does not hide it from Bangumi',async t=>{
 const service=reviews(t,async url=>{const u=new URL(url);
  if(u.host==='api.bgm.tv'&&u.pathname.startsWith('/search/subject/')){
   if(/%2F|\//i.test(u.pathname.slice('/search/subject/'.length)))return Response.json({request:u.pathname+u.search,code:404,error:'Not Found'});
   return Response.json({results:3,list:[{id:935,type:4,name:'Fate/stay night',name_cn:'',rating:{score:8.3,total:5639}},
    {id:540115,type:4,name:'Fate/stay night [Realta Nua]',name_cn:'命运之夜[Realta Nua]',rating:{score:8.2,total:6}},
    {id:122157,type:4,name:'Fate/stay night＋hollow ataraxiaセット',name_cn:'',rating:{score:8.9,total:15}}]});}
  if(u.host==='api.bgm.tv')return Response.json({title:'Not Found'},{status:404});
  throw Error('offline');});
 service.game=id=>({id,titles:['Fate/stay night','フェイト/ステイナイト'],title:'Fate/stay night',vndb:'',vndbManual:'',appid:''});
 assert.equal(shown((await service.summary('game')).platforms).bangumi,'8.3/10 Fate/stay night');
});
