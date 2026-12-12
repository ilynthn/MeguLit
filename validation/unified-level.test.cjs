// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 (owner: the profile card said Lv.8 初级魔术师 342/600 经验 while 语法 said RANK 02 红魔族学徒 380/500 魔力):
   one level everywhere. The profile card (reader-class.js over the statistics), the grammar page's bar (learning_rewards)
   and the Anki review bar (xp_state, section review) show the same Lv, rank and experience, the old grammar mana is carried
   over so nobody drops, and the 红魔族 ranks, 魔力 and RANK are gone from the interface in every language. */
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {openStore}=require('../services/store.cjs');
const web=f=>fs.readFileSync(path.join(__dirname,'..','web',f),'utf8');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function seeded(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-level-'));fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
 const db=openStore(path.join(root,'store.sqlite'));t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 const at=Math.floor(Date.now()/1000)-2*86400;
 db.prepare("INSERT INTO games(id,title) VALUES('g1','千恋＊万花')").run();
 /* the profile before: 5 h and 97,100 characters = 2,542 = Lv.8 342/600 */
 db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters,sentences) VALUES(?,?,?,?,?,?)').run('g1',at,at+18000,18000,97100,900);
 /* the grammar page before: 380 mana */
 require('../services/learning-rewards.cjs').ensure(db);
 db.prepare("INSERT INTO learning_mana(kind,points,ref,at) VALUES('answer',380,'wa',?)").run(at);
 return {db,root};
}
const lvOf=html=>({level:Number(/data-xp-level>(\d+)</.exec(html)?.[1]),num:/data-xp-num>([^<]*)</.exec(html)?.[1].trim(),rank:/data-xp-rank>([^<]*)</.exec(html)?.[1]});

test('the profile card, the grammar page and the Anki review bar show one level and the same experience',async t=>{
 const {db,root}=seeded(t);
 const rc=await import('../web/reader-class.js'),g=await import('../web/grammar.js');
 /* the profile card: readerLevel over the statistics the profile page receives */
 const stats=require('../services/leaderboard.cjs').collectStats(db,new Date(),root).stats.all,profile=rc.readerLevel(stats,'');
 const profileRank=rc.rankTitle(profile.level,'zh','');
 /* the grammar page */
 const grammarHTML=g.listHTML({progress:{}},{locale:'zh',esc,level:'N5',rewards:require('../services/learning-rewards.cjs').state(db,root)});
 const want={level:profile.level,num:`${profile.into.toLocaleString('zh-CN')} / ${profile.need.toLocaleString('zh-CN')} 经验`,rank:profileRank};
 const shown=grammarHTML.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 assert.ok(shown.includes(`Lv. ${want.level} `)&&shown.includes(want.rank)&&shown.includes(want.num),`grammar page shows Lv.${want.level} ${want.rank} ${want.num} like the profile card; it shows: ${shown.slice(0,160)}`);
 const grammar=lvOf(grammarHTML);
 assert.deepEqual(grammar,want,'grammar page = profile card');
 /* the Anki review page */
 const {xpBarHTML}=await import('../web/xp.js');
 const anki=lvOf(xpBarHTML(require('../services/xp.cjs').state(db,root,{section:'review'}),{locale:'zh',esc,section:'review'}));
 assert.deepEqual(anki,want,'Anki review = profile card');
 /* nobody drops: the reading (2,542) and the old 380 mana are both kept */
 assert.ok(stats.xp>=2542+380,`carried over: ${stats.xp}`);
 assert.ok(profile.level>=8);
 /* the leaderboard upload carries the same level */
 const body=require('../services/leaderboard.cjs').collectStats(db,new Date(),root);
 assert.equal(rc.readerLevel(body.stats.all,'').level,profile.level);
});

test('no 红魔族 ranks, 魔力 or RANK in the interface, in any language',async()=>{
 /* strings only: comments may still tell the story */
 const strings=src=>src.replace(/\/\*[\s\S]*?\*\//g,'');
 for(const f of ['rewards.js','grammar.js','i18n.js','leaderboard-view.js','learning-level.js','profile-page.js'])assert.doesNotMatch(strings(web(f)),/红魔族|紅魔族|魔力|RANK \$\{/,f);
 const R=await import('../web/rewards.js');
 for(const locale of ['zh','ja','en']){
  const words=JSON.stringify(R.rewardWords(locale));
  assert.doesNotMatch(words,/红魔族|紅魔族|魔力|RANK|Mana|マナ|战利品/,locale);
  assert.doesNotMatch(R.albumHTML([],{locale,esc}),/红魔族|紅魔族|魔力|RANK|战利品/,locale);
 }
 const g=await import('../web/grammar.js'),rewards={level:8,into:342,need:600,total:2922,element:'',today:0,section:{id:'grammar',today:0},album:6};
 for(const locale of ['zh','ja','en'])assert.doesNotMatch(g.listHTML({progress:{}},{locale,esc,level:'N5',rewards}),/红魔族|紅魔族|魔力|RANK|Mana|战利品/,locale);
 assert.doesNotMatch(strings(web('xp.js')),/红魔族|紅魔族|魔力/);
 assert.equal('TITLES' in require('../services/learning-rewards.cjs'),false);
});
