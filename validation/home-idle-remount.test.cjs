// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 (owner: 主页会莫名其妙地时不时重新加载) the home page fetches its data again whenever the window gets the focus
   (web/app.js refreshFocusedHome) and whenever the library changes in the background (library-updated). It is redrawn from scratch
   (cards dealt again, online lists fetched again) when homeDiscoverSignature changes. The signature held every game's cover, tags
   and availability, so background enrichment of any game (a cover fetched, VNDB tags, a Chinese name) redrew the whole page the next
   time the user came back to the window. Measured on a copy of the owner's library: 66 games enriched in the first 25 s, the home
   redrawn once with nothing on it changed; with the narrower signature, the service listing the same games in another order
   between two reads redrew it four times in a minute.
   This test plays ten idle minutes: a focus refresh every 30 s through the real createHomeRefresh, while the background changes
   games the home does not show. The home must not be redrawn once. What it does show (the last played game, its cover, a new game,
   a game played) still redraws it. */
const test=require('node:test'),assert=require('node:assert/strict');

const cover=n=>'data:image/png;base64,'+'A'.repeat(n);
function library(){
 const games=[];
 for(let i=0;i<40;i++)games.push({id:'game-'+i,title:'作品'+i,cover:i%3?cover(100+i):'',available:true,hidden:false,vndbId:'v'+(100+i),
  lastPlayedAt:i<4?1_800_000_000_000-i*86400000:0,lastLaunchedAt:0,readingSeconds:i<4?3600*(4-i):0,characters:0,
  work:{genres:i<4?['romance']:[],themes:[]}});
 return {games,workLabels:{genres:{romance:{zh:'恋爱'},fantasy:{zh:'奇幻'}}},preferences:{username:'reader'}};
}
const clone=m=>JSON.parse(JSON.stringify(m));
/* what the service's background passes do to games the home page does not show */
const enrich=[
 m=>{m.games[10].cover=cover(5000);},                               // a cover fetched (VNDB / Steam)
 m=>{m.games[11].work={genres:['fantasy'],themes:['school']};},      // VNDB tags arrived for an unplayed game
 m=>{m.games[12].title='作品十二（中文名）';},                         // a name from the metadata pass
 m=>{m.games[13].available=false;},                                  // a drive went to sleep
 m=>{m.games[13].available=true;},
 m=>{m.games[14].cover='';m.games[15].cover=cover(321);},
 m=>{m.games.reverse();},                                           // the service listed the same games in another order
];

/* app.js home(): redraw only when the signature changed (the same guard), counted */
function homePage(signature){
 let shown=null,redraws=0;
 return {render(model){const s=signature(model);if(shown!==null&&s===shown)return;if(shown!==null)redraws++;shown=s;},get redraws(){return redraws;}};
}

test('home: ten idle minutes of focus refreshes while the background enriches other games never redraw the page',async()=>{
 const {homeDiscoverSignature}=await import('../web/home-discover.js');
 const {createHomeRefresh}=await import('../web/home-refresh.js');
 let server=library(),model=clone(server);
 const page=homePage(homeDiscoverSignature);page.render(model);
 const refresh=createHomeRefresh({load:async()=>clone(server),view:()=>'home:1',apply:next=>{model=next;page.render(model);}});
 for(let second=30;second<=600;second+=30){
  enrich[(second/30)%enrich.length](server);
  await refresh();
 }
 assert.equal(page.redraws,0,'the home page was redrawn while idle');
 assert.ok(model.games.some(g=>g.title==='作品十二（中文名）'),'the page still holds the newest data (search reads it)');
});

test('home: what the page shows still redraws it — the last played game, its cover, a new game, a first play',async()=>{
 const {homeDiscoverSignature}=await import('../web/home-discover.js');
 const changes={
  'another game played last':m=>{m.games[7].lastLaunchedAt=1_900_000_000_000;},
  'the last played game gets a cover':m=>{m.games[0].cover=cover(999);},
  'the last played game renamed':m=>{m.games[0].title='新しい名前';},
  'a game added':m=>{m.games.push({...m.games[39],id:'game-new'});},
  'a game hidden':m=>{m.games[20].hidden=true;},
  'a game played for the first time (taste)':m=>{m.games[30].readingSeconds=60;},
  'the last played game uninstalled':m=>{m.games[0].available=false;},
 };
 for(const [name,change] of Object.entries(changes)){
  const before=library(),after=clone(before);change(after);
  assert.notEqual(homeDiscoverSignature(after),homeDiscoverSignature(before),name);
 }
});
