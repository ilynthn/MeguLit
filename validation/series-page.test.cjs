// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* the collection page (web/series-library.js renderDetail): the hero says the count once, keeps the original name and the
   developer on one line outside the game-detail grid (which put both on the same grid row, drawn on top of each other),
   and the reorder / remove tools only appear while managing */
const test=require('node:test'),assert=require('node:assert/strict');
function element(){const node={innerHTML:'',open:false,dataset:{},style:{},classList:{toggle(){},add(){},remove(){},contains:()=>false},setAttribute(){},addEventListener(){},
 querySelector:selector=>selector==='.series-cover'?null:element(),querySelectorAll:()=>[]};node.parentElement=node;return node;}
async function render(){
 const {createSeriesLibrary}=await import('../web/series-library.js');
 const games=[{id:'a',title:'星降る丘の約束',available:true,readingSeconds:3600,learnedWords:12},{id:'b',title:'月灯りの図書室',available:false}];
 const model={games,collections:{series:[{id:'s',name:'星降る丘シリーズ',originalName:'Hoshifuru Oka',developer:'Lumière Soft',aliases:[],count:2,sortMode:'custom'}],
  memberships:[{seriesId:'s',gameId:'a',customOrder:1,edition:'HD リマスター · 2022'},{seriesId:'s',gameId:'b',customOrder:2}],suggestions:[]}};
 const esc=value=>String(value??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
 const ui=createSeriesLibrary({model:()=>model,locale:()=>'zh',esc,icon:name=>`<svg data-icon="${name}"></svg>`,card:game=>`<div class="library-card"><button class="game-card" data-game="${game.id}">${esc(game.title)}</button></div>`,
  duration:s=>`${s}s`,number:n=>String(n),relativeTime:()=>'never',enhance(){},bindGames(){},back(){},api:async()=>({}),reload:async()=>{},toast(){}});
 const main=element();ui.renderDetail(main,'s');return main.innerHTML;
}
const count=(html,text)=>html.split(text).length-1;
test('合集页头部只显示一次作品数，原名和开发商在同一行，不再借用游戏详情页的网格',async()=>{
 const html=await render();
 assert.equal(count(html,'2 部作品'),1,'作品数在头部出现一次，作品区标题不再重复');
 assert.doesNotMatch(html,/class="[^"]*game-detail-hero/,'合集头部不套游戏详情页的网格（原名和开发商会被放进同一格互相覆盖）');
 const sub=/<p class="series-sub">(.*?)<\/p>/.exec(html);
 assert(sub,'原名和开发商有一行副标题');
 assert.match(sub[1],/Hoshifuru Oka/);assert.match(sub[1],/Lumière Soft/);
 assert.match(html,/data-series-manage[^>]*aria-expanded="false"/,'管理合集是头部的开关按钮');
 assert.match(html,/<dl class="series-stats">/,'合集统计和详情页一样放在头部右侧');
});
test('作品卡平时只留版本和安装状态，作品区默认不在管理模式，移出按钮有可读名称',async()=>{
 const html=await render();
 assert.match(html,/class="games-grid library-grid series-members"/,'平时作品区不是管理模式');
 assert.equal(count(html,'class="series-member-meta"'),2,'每张卡一行版本与安装状态');
 assert.match(html,/<span class="series-installed ">未安装<\/span>/);
 assert.match(html,/data-remove-member="a"[^>]*aria-label="移出合集"/,'移出按钮带可读名称');
});
