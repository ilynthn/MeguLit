// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子的 MAGES. 游戏：引擎的对话页观察器以前只在有地址表的五部游戏里打开，而且只读不藏。引擎文件的未校准层让它按
   对话页的结构找到画字函数，正文画成全透明（记录带 hid=1），每个字的位置在提交时报出来；名字和选项仍由游戏画。
   记录行由 native/megulithook/MagesDraw.h 发出（selftest/magesgate.cpp 断言谁画、谁不画）。没有这类游戏的样本，未实机。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),D=require('../core/mages-draw.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const UNSEEDED=Profiles.profileFor({engine:'mages',exe:'Game.exe'});
const cs=[...require('../services/original-engines/mages.cjs')._internal.charset('sghd')];
const code=ch=>({'<':'8001','>':'8002','(':'8009','|':'800a',')':'800b'})[ch]||cs.indexOf(ch).toString(16).padStart(4,'0');
const glyphs=s=>[...s].filter(c=>!'<>(|)'.includes(c)).length;
function commit(g,seq,from,text,x,y,{hid=true,page=0}={}){
 const n=glyphs(text);
 g.hook.magesDraw(`ToMe_DRAWRUN engine=mages ev=add page=${page} seq=${seq} role=${page===7?'choice':'line'} from=${from} n=${n} scale=1.5${hid?' hid=1':''} codes=${[...text].map(code).join('')}`);
 g.hook.magesDraw(`ToMe_DRAWBOX engine=mages page=${page} seq=${seq} at=${from} rects=${Array.from({length:n},(_,k)=>`${x+30*k},${y},30,45`).join(';')} color=${Array(n).fill('ffffff').join(',')} flag=${Array(n).fill(0).join(',')}`);
}

test('没有种子的 MAGES 游戏：控制文件要求观察对话页、藏正文；五部有种子的游戏与原来一字不差',()=>{
 assert.match(UNSEEDED.layers,/engine-uncalibrated/);
 assert.equal(ED.krkrControlText(ED.settings(UNSEEDED)).split('\r\n')[0],'#cfg roles=1 embed=0 zh=1 srcHide=1 body=1');
 const dir=path.join(__dirname,'..','The Seed','mages');let seeds=0;
 for(const game of fs.readdirSync(dir))for(const f of fs.readdirSync(path.join(dir,game,'versions'))){
  const p=Profiles.profileFor({engine:'mages',exe:'Game.exe',exeSha256:f.replace('.json','')});seeds++;
  assert.doesNotMatch(p.layers,/engine-uncalibrated/,game);assert.equal(Profiles.get(p,'draw.engineBody',null),false,game);assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ body=/,game);
 }
 assert.ok(seeds>=5);
});

test('正文画在引擎排的位置上，读音跟着自己的字；名字还是游戏画的，不算进正文',t=>{
 const g=live(t,UNSEEDED,{client:[1280,720]});
 commit(g,1,0,'<岡部>(世界|せかい)の声',150,900);
 const p=g.page();
 assert.equal(p.engineRows,true);assert.deepEqual(p.lines.map(l=>l.text),['世界の声']);
 assert.deepEqual(g.hook.sourceRuby.get('世界の声'),[['世界','せかい',0]]);
 assert.ok(g.events.some(e=>e.type==='hookDrawUi'&&e.role==='name'&&e.text==='岡部'),'名字只在旁边标注');
});

test('一句分几次提交是同一句；清页时收走；选项不当正文',t=>{
 const g=live(t,UNSEEDED,{client:[1280,720]});
 commit(g,1,0,'まゆり',150,900);commit(g,1,3,'の声',240,900);
 assert.deepEqual(g.page().lines.map(l=>l.text),['まゆりの声']);
 g.hook.magesDraw('ToMe_DRAWRUN engine=mages ev=clear page=0 seq=1');assert.deepEqual(g.page().lines,[]);
 commit(g,1,0,'はい',600,400,{hid:false,page:7});assert.deepEqual(g.page().lines,[]);
});

test('游戏自己画的页不重画',t=>{
 const g=live(t,UNSEEDED,{client:[1280,720]});commit(g,1,0,'まゆり',150,900,{hid:false});
 assert.equal(g.sent.filter(m=>m.type==='textPlacePage'&&m.lines.length).length,0);
});

test('字表里没有对应文字的图形字留给游戏画，阅读层在它的位置空一格',t=>{
 const g=live(t,UNSEEDED,{client:[1280,720]}),at=cs.findIndex(c=>c>='\ue000'&&c<'\uf900');assert.ok(at>0);
 commit(g,1,0,'の'+cs[at]+'声',150,900);assert.deepEqual(g.page().lines.map(l=>l.text),['の　声']);
});

test('剧本量出来的字码表先和文本流对上两句才藏；对不上、没对过时引擎照常画字，阅读层不画认错的字',t=>{
 const {mpk}=require('./helpers/scenario-containers.cjs'),M=require('../services/original-engines/mages.cjs')._internal,list=[...M.charset('sgmde')];
 const text=[...'俺は大きな声で言った。前に出て、上を見て、下を見た。'],body=Buffer.alloc(text.length*2+1,0xff);text.forEach((c,i)=>body.writeUInt16BE(0x8000|list.indexOf(c),i*2));
 const n=700,head=Buffer.alloc(16+n*4);head.write('SC3\0',0,'latin1');head.writeUInt32LE(12,4);head.writeUInt32LE(12+n*4,8);for(let i=0;i<n;i++)head.writeUInt32LE(head.length+i*body.length,12+i*4);
 const page=(seq,s)=>{const c=[...s].map(ch=>list.indexOf(ch).toString(16).padStart(4,'0')).join(''),k=[...s].length;
  g.hook.magesDraw(`ToMe_DRAWRUN engine=mages ev=add page=0 seq=${seq} role=line from=0 n=${k} scale=1.5 codes=${c}`);
  g.hook.magesDraw(`ToMe_DRAWBOX engine=mages page=0 seq=${seq} at=0 rects=${Array.from({length:k},(_,i)=>`${30*i},900,30,45`).join(';')} color=${Array(k).fill('ffffff').join(',')} flag=${Array(k).fill(0).join(',')}`);};
 const kana='あのひとはだれなのでしょうか',kana2='それはここにありますからね';
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-mages-cs-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const g=live(t,UNSEEDED),first=()=>ED.krkrControlText(ED.settings(g.hook.hookDrawProfile())).split('\r\n')[0];
 g.hook.enabled=true;g.hook.profileInput={folder:dir};assert.equal(first(),'#cfg roles=1 embed=0 zh=1');
 fs.mkdirSync(path.join(dir,'USRDIR'));fs.writeFileSync(path.join(dir,'USRDIR','script.mpk'),mpk([['STORY.SCX',Buffer.concat([head,...Array(n).fill(body)])]]));
 assert.equal(D.charsetOf(dir),'sgmde');
 g.hook.state.hookSource=kana;page(1,kana);g.hook.state.hookSource=kana2;page(2,kana2);assert.equal(first(),'#cfg roles=1 embed=0 zh=1','各字码表的假名都一样，只对上假名不算');
 page(1,'俺は大きな声で言った。');g.hook.state.hookSource='まったく別の言葉だった。';page(2,'前に出て、上を見て。');
 assert.equal(first(),'#cfg roles=1 embed=0 zh=1','没对上：不藏');assert.equal(g.sent.filter(m=>m.type==='textPlacePage'&&m.lines.length).length,0);
 g.hook.state.hookSource='前に出て、上を見て。';page(3,'下を見た大きな声だ');assert.equal(first(),'#cfg roles=1 embed=0 zh=1','对上一句还不够');
 g.hook.state.hookSource='下を見た大きな声だ';g.hook.magesDraw('ToMe_DRAWRUN engine=mages ev=clear page=0 seq=3');
 const unread=/^#cfg roles=1 embed=0 zh=1 srcHide=1 body=1 unread=([\d,-]+)$/.exec(first())?.[1];
 const last=list.length;assert.ok(unread?.startsWith('102-127,')&&unread.endsWith(','+last+'-'),'没有文字的图形字和字表以外的字由游戏画：'+unread);
});
