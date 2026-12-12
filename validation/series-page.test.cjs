// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* the collection page (web/series-library.js renderDetail): the hero says the count once, keeps the original name and the
   developer on one line outside the game-detail grid (which put both on the same grid row, drawn on top of each other),
   and the reorder / remove tools only appear while managing */
const test=require('node:test'),assert=require('node:assert/strict');
function element(){const node={innerHTML:'',open:false,dataset:{},style:{},classList:{toggle(){},add(){},remove(){},contains:()=>false},setAttribute(){},addEventListener(){},
 querySelector:selector=>selector==='.series-cover'?null:element(),querySelectorAll:()=>[]};node.parentElement=node;return node;}
const SERIES={games:[{id:'a',title:'星降る丘の約束',available:true,readingSeconds:3600,learnedWords:12},{id:'b',title:'月灯りの図書室',available:false}],
 series:{id:'s',name:'星降る丘シリーズ',originalName:'Hoshifuru Oka',developer:'Lumière Soft',aliases:[],count:2,sortMode:'custom'},
 memberships:[{seriesId:'s',gameId:'a',customOrder:1,edition:'HD リマスター · 2022'},{seriesId:'s',gameId:'b',customOrder:2}]};
/* The Shell Part I plus Part II twice (Steam and a Chinese build of one VNDB work) */
const SHELL={games:[{id:'p1',title:'The Shell Part I: Inferno',available:true},{id:'p2',title:'The Shell Part II: Purgatorio',available:true,readingSeconds:7200},
  {id:'zh',title:'虚ノ少女',available:false}],
 series:{id:'s',name:'The Shell',originalName:'殻ノ少女',aliases:[],count:3,works:2,kind:'series',sortMode:'release'},
 memberships:[{seriesId:'s',gameId:'p1',customOrder:1,work:'v810',releasedOn:'2008-11-28',language:'ja'},
  {seriesId:'s',gameId:'p2',customOrder:2,work:'v5922',releasedOn:'2013-06-28',edition:'Steam版',language:'ja'},
  {seriesId:'s',gameId:'zh',customOrder:3,work:'v5922',releasedOn:'2013-06-28',edition:'中文版 · 2013',language:'zh'}]};
async function render(fixture=SERIES){
 const {createSeriesLibrary}=await import('../web/series-library.js');
 const model={games:fixture.games,collections:{series:[fixture.series],memberships:fixture.memberships,suggestions:[]}};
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
 assert.match(html,/<ol class="series-members">/,'平时作品区不是管理模式');
 assert.equal(count(html,'class="series-member-meta"'),2,'每个版本一行版本、语言与安装状态');
 assert.match(html,/<span class="series-installed">未安装<\/span>/);
 assert.match(html,/data-remove-member="a"[^>]*aria-label="移出合集"/,'移出按钮带可读名称');
});
test('同一作品的几个版本（Steam版、中文版）归在一个作品条目下，作品按发售顺序排，每个版本能直接开始或找到游戏',async()=>{
 const html=await render(SHELL);
 assert.equal(count(html,'<li class="series-work '),2,'两部作品，不是三张一样的卡');
 assert.match(html,/系列合集<\/span><i[^>]*><\/i><span>2 部作品<\/span><i[^>]*><\/i><span>3 个版本/,'头部写清几部作品几个版本');
 const works=[...html.matchAll(/<li class="series-work [^"]*" data-member-id="([^"]+)" data-work-members="([^"]+)"/g)].map(m=>m[2]);
 assert.deepEqual(works,['p1','p2 zh'],'Part I 在前，Part II 的两个版本在同一条目里');
 const part2=html.slice(html.indexOf('data-work-members="p2 zh"'));
 assert.equal(count(part2,'<li class="series-version"'),2);
 assert.match(part2,/class="series-edition"[^>]*>Steam版</);assert.match(part2,/class="series-edition"[^>]*>中文版 · 2013</);
 assert.match(part2,/data-launch="p2"/,'装好的版本有开始按钮');assert.match(part2,/data-edit="zh"/,'找不到的版本有找到游戏按钮');
 assert.match(html,/<p class="series-sub"><span>殻ノ少女<\/span>/);
});
test('排序是页内的分段按钮，不是原生下拉框',async()=>{
 const html=await render(SHELL);
 assert.doesNotMatch(html,/<select/,'不出现白底原生下拉框');
 assert.match(html,/data-series-sort[^>]*>.*aria-checked="true" data-sort-mode="release"/,'当前排序方式标出来');
});
test('版本标签只用主题变量着色，浅色主题下也看得见',()=>{
 const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/series.css'),'utf8');
 const rules=[...css.matchAll(/([^{}]*\.series-edition[^{}]*)\{([^}]*)\}/g)];
 assert(rules.length,'有版本标签的样式');
 for(const [,selector,body] of rules){
  assert.doesNotMatch(body,/#[0-9a-f]{3,8}\b|rgba?\(|--accent-light/i,`${selector.trim()} 不写死颜色，也不用浅色主题下发白的 --accent-light`);
 }
 assert(rules.some(([,,body])=>/color:var\(--g-/.test(body)),'文字颜色来自 --g-* 主题变量');
});
