// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 进度来源的通用接口（services/game-progress.cjs）和进度页的画法（web/detail-progress.js）：任何一个来源有数据就有进度；
   各来源自带标题；总数未知时只给完成数；列表项可以没有图；库卡片的线按 rank 取 Steam 成就 > 结局 > CG 里有总数且有完成的那个。
   来源是测试里写的假来源，不读 Steam，不联网。 */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const progress=require('../services/game-progress.cjs');
const web=()=>import(pathToFileURL(path.join(__dirname,'..','web','detail-progress.js')).href);
const esc=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const GAME={id:'game-a',source:'manual',executable:'',original:'{}'},db={prepare:()=>({get:id=>id===GAME.id?GAME:undefined})};
const source=(id,kind,rank,summary,track)=>({id,kind,rank,title:{zh:id+' 中',en:id+' en',ja:id+' 日'},summary:()=>summary,track:()=>track});
const ENDINGS=source('endings','endings',20,{done:2,total:7},Promise.resolve({done:2,total:7,items:[{id:'e1',name:'雪の日',done:true,doneAt:1700000000},{id:'e2',name:'花の日',done:false},{id:'e3',name:'真実',desc:'最後の扉',done:false,hidden:true}]}));
const CG=source('cg','cg',30,{done:12,total:null},{done:12,total:null,items:[{id:'c1',name:'CG 01',done:true,icon:'c1'}]});
const EMPTY=source('routes','routes',25,{done:0,total:null},{done:0,total:null,items:[]});
const NONE=source('steam-achievements','achievements',10,null,null);

test('摘要：有数据的来源按 rank 排，没有数据的不算；总数未知记成 null', ()=>{
 assert.deepEqual(progress.summary('',GAME,[NONE,ENDINGS,EMPTY,CG]).map(one=>[one.source,one.done,one.total,one.title.zh]),[['endings',2,7,'endings 中'],['cg',12,null,'cg 中']]);
 assert.equal(progress.summary('',GAME,[NONE,EMPTY]),null,'哪个来源都没数据时没有进度');
});

test('详情页轨道：标题用界面语言，异步来源也收，项目原样带回', async ()=>{
 const {tracks}=await progress.tracks(db,'','game-a','ja',[NONE,ENDINGS,EMPTY,CG]);
 assert.deepEqual(tracks.map(track=>[track.source,track.title,track.done,track.total]),[['endings','endings 日',2,7],['cg','cg 日',12,null]]);
 assert.equal(tracks[0].items.length,3);
 assert.deepEqual(await progress.icons(db,'','game-a','endings',['x']),{icons:{}},'没有图的来源不给图');
});

test('库卡片的线：Steam 成就 > 结局 > CG，只取有总数且有完成的', async ()=>{
 const {progressLine}=await web();
 const steam={source:'steam-achievements',done:3,total:40},endings={source:'endings',done:2,total:7},cg={source:'cg',done:12,total:null};
 assert.equal(progressLine([steam,endings,cg]),steam);
 assert.equal(progressLine([{...steam,done:0},endings,cg]),endings,'Steam 成就一个没解锁时用结局');
 assert.equal(progressLine([cg]),null,'只有总数未知的来源时不画线');
 assert.equal(progressLine(null),null);
});

test('进度页：总数未知只写完成数不画进度条；没有图的项目不留图位；隐藏结局不剧透', async ()=>{
 const {progressTracksHTML,progressItemsHTML,progressShort}=await web();
 const tracks=[{source:'endings',kind:'endings',title:'结局',done:2,total:7,lastAt:null,items:(await ENDINGS.track()).items},{source:'cg',kind:'cg',title:'CG',done:12,total:null,lastAt:null,items:CG.track().items}];
 const rows=progressTracksHTML(tracks,0,{esc,locale:'zh'});
 assert.match(rows,/<span class="gp-track-name">结局<\/span><span class="gp-bar"[^>]*aria-valuemax="7"[^>]*><i style="width:29%"><\/i><\/span><span class="gp-count"><b>2<\/b> \/ 7<\/span>/);
 assert.match(rows,/<span class="gp-track-name">CG<\/span><span class="gp-bar-none" aria-hidden="true"><\/span><span class="gp-count"><b>12<\/b><\/span>/);
 assert.equal((rows.match(/data-gp-track=/g)||[]).length,2,'两个来源时可以切换');
 assert.deepEqual([progressShort({done:2,total:7}),progressShort({done:12,total:null})],['2 / 7','12']);
 const list=progressItemsHTML(tracks[0],{esc,locale:'zh'});
 assert.ok(!list.includes('gp-icon'),'整条轨道都没有图时不留图位');
 assert.match(list,/class="gp-item is-done no-icon"><span class="gp-text"><b>雪の日<\/b><\/span><time/);
 assert.ok(!/真実|最後の扉/.test(list),'还没达成的隐藏结局不露名字和说明');
 assert.match(list,/还有 1 个结局没达成/);
 assert.match(progressItemsHTML(tracks[0],{esc,locale:'zh',reveal:true}),/<b>真実<\/b><span>最後の扉<\/span>/);
 assert.match(progressItemsHTML({...tracks[1],kind:'achievements'},{esc,locale:'en'}),/<span class="gp-icon" data-icon="c1"/,'有图的来源照常留图位');
 assert.match(progressItemsHTML(tracks[1],{esc,locale:'en'}),/<ol class="gp-cg" data-story-nsfw><li class="gp-cg-tile is-done"[^>]*><span class="gp-cg-art" data-icon="c1">/,'有图的 CG 排成网格，跟回想页一样听 NSFW 开关');
});
