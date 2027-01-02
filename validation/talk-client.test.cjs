process.env.MEGULIT_RELAY_BASE??='off';/* tests never reach the real relay */
// SPDX-License-Identifier: GPL-3.0-or-later
/* 交流的新版（web/talk-*.js、services/forum.cjs、services/talk-works.cjs）：旧服务器上照旧显示旧界面、不多问一句；
   发出去的只有写帖窗口里看得到的那些；没读到的先收着；楼层；成人话题只在开了成人显示时要；三种文字齐全。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite'),{pathToFileURL}=require('node:url');
const forum=require('../services/forum.cjs'),talkWorks=require('../services/talk-works.cjs');
const web=name=>import(pathToFileURL(path.join(__dirname,'../web',name)).href),read=name=>fs.readFileSync(path.join(__dirname,'../web',name),'utf8');
const tmp=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-talk-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;};
const ID='0123456789abcdef',account={accountId:'acc1',token:()=>'mgl_'+'A'.repeat(43),save(){}};
const relay=(base,answer)=>{const seen=[];return {seen,env:{MEGULIT_RELAY_BASE:base},account,fetch:async(url,init)=>{const u=new URL(url);seen.push({method:init.method,route:u.pathname+u.search,asks:new Headers(init.headers).get('x-megulit-forum'),body:init.body?JSON.parse(init.body):null});const [status,data]=answer(init.method,u);return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});}};};

test('旧服务器：一次就知道，十分钟内不再问，铃铛不出现；新服务器认得出来',async t=>{
 const root=tmp(t),old=relay('https://old.test',(m,u)=>u.pathname!=='/api/forum'?[404,{ok:false,error:'NOT_FOUND'}]:!u.searchParams.get('tag')||forum.TAGS.includes(u.searchParams.get('tag'))?[200,{posts:[]}]:[400,{ok:false,error:'INVALID_QUERY'}]);
 assert.deepEqual(await forum.talk(root,old),{ready:false,signedIn:true,adult:false});
 await forum.talk(root,old);assert.equal(old.seen.length,1);assert.equal(old.seen[0].asks,'2');assert.match(old.seen[0].route,/^\/api\/forum\?probe=1&tag=probe/,'问版本不拉一整页帖子：旧服务器当场退回，新服务器什么都不读');
 assert.deepEqual(await forum.notices(root,{count:true},old),{state:'none'});
 const now=relay('https://new.test',()=>[200,{forum:2,posts:[]}]);assert.equal((await forum.talk(root,now)).ready,true);assert.equal((await forum.talk(root,now)).ready,true);assert.equal(now.seen.length,1);
 const down=relay('https://down.test',()=>[503,{ok:false,error:'SERVER_ERROR'}]);assert.equal((await forum.talk(root,down)).ready,false);
});

test('发帖只带窗口里有的；没选作品、进度、句子时请求里就没有这些',async t=>{
 const root=tmp(t),o=relay('https://send.test',()=>[201,{ok:true,id:ID}]),{composePayload}=await web('talk-compose.js');
 const blank={titled:false,title:'写了又收起来',text:'只有正文',quotes:[],work:null,progress:null,spoiler:false,adult:false,tag:'',engine:'没选适配请求'};
 await forum.create(root,composePayload(blank),o);
 const plain=o.seen.at(-1).body;assert.equal(plain.body,'只有正文');assert.equal(plain.title,'');assert.equal(plain.game,'');assert.equal(plain.engine,'');assert.deepEqual(plain.images,[]);
 for(const key of ['work','progress','quotes','spoiler','rating'])assert.ok(!(key in plain),key);
 const full={...blank,titled:true,title:'标题',quotes:['親譲りの無鉄砲で'],work:{key:'book:novel-1',type:'novel',title:'坊っちゃん',id:'b3633',cover:'data:image/png;base64,AAAA',characters:900,progress:{unit:'chapter',value:4}},progress:{unit:'chapter',value:1},spoiler:true};
 await forum.create(root,composePayload(full),o);
 const sent=o.seen.at(-1).body;assert.deepEqual(sent.work,{type:'novel',id:'b3633'});assert.equal(sent.game,'坊っちゃん');assert.deepEqual(sent.progress,{unit:'chapter',value:1});assert.deepEqual(sent.quotes,['親譲りの無鉄砲で']);assert.equal(sent.spoiler,true);
 assert.ok(!/novel-1|data:image|900/.test(JSON.stringify(sent)),'库里的编号、封面、字数都不出去');
});

test('没读到的先收着，自己的帖子不收；读过了标着剧透也打开',async()=>{
 const {floors}=await web('talk-view.js'),{held}=await web('talk-fold.js'),at=(unit,value)=>({unit,value}),post=(progress,spoiler=false,mine=false)=>({author:{mine},progress,spoiler});
 assert.equal(held(post(at('chapter',10)),at('chapter',3)),'ahead');assert.equal(held(post(at('chapter',3),true),at('chapter',3)),'');
 assert.equal(held(post({unit:'done'}),at('percent',90)),'ahead');assert.equal(held(post({unit:'done'},true),{unit:'done'}),'');
 assert.equal(held(post(at('chapter',10)),null),'');assert.equal(held(post(null,true),null),'spoiler');assert.equal(held(post(at('chapter',10),true),at('percent',90)),'spoiler');
 assert.equal(held(post(at('chapter',10),true,true),at('chapter',1)),'');
 const r=(id,to)=>({id,replyTo:to?{id:to}:null}),out=floors([r('a'),r('b','a'),r('c'),r('d','b'),r('e','gone')]);
 assert.deepEqual(out.map(x=>[x.root.id,x.inside.map(y=>y.id)]),[['a',['b','d']],['c',[]],['e',[]]]);
});

test('「全部」只对选了它的那部作品，而且不展开作者标了剧透的',async()=>{
 const {folded}=await web('talk-fold.js'),at=value=>({unit:'chapter',value}),post=(value,spoiler)=>({author:{mine:false},progress:at(value),spoiler}),mine=at(3);
 assert.equal(folded(post(10,false),mine),true);assert.equal(folded(post(10,false),mine,true),false,'没读到的列出来');
 assert.equal(folded(post(10,true),mine,true),true,'标了剧透的还收着');assert.equal(folded({...post(1),progress:null,spoiler:true},null,true),true);assert.equal(folded(post(2,true),mine,true),false,'读过了的照旧打开');
 const view=read('talk-view.js');assert.match(view,/whole: new Set\(\)/);assert.match(view,/memory\.whole\.has\(workKey\(\)\)/);
});

test('「大家在聊」和交流页一样收着：标了剧透的、比你读到的远的，标题和正文都不露',async()=>{
 const {sidePostsHTML}=await web('community-front.js'),esc=String,post=(id,more={})=>({id,title:'标题'+id,excerpt:'正文'+id,author:{name:'甲',mine:false},created:1,replies:0,progress:null,spoiler:false,...more}),at=value=>({unit:'chapter',value});
 const posts=[post('a'),post('b',{spoiler:true}),post('c',{progress:at(9)}),post('d',{progress:at(2)}),post('e',{spoiler:true,author:{name:'我',mine:true}})],works={c:{progress:at(3)},d:{progress:at(3)}};
 for(const locale of ['zh','ja','en']){const html=sidePostsHTML(posts,{locale,esc,works});for(const id of ['a','d','e'])assert.ok(html.includes('标题'+id)&&html.includes('正文'+id),locale+id);for(const id of ['b','c'])assert.ok(!html.includes('标题'+id)&&!html.includes('正文'+id)&&html.includes(`data-cf-post="${id}"`),locale+id);}
 assert.match(sidePostsHTML(posts,{locale:'zh',esc,works}),/有剧透，先收着[\s\S]*聊到了第 9 章，你读到第 3 章/);
});

test('搜索：打字时不搜，按回车或点按钮才搜，同样的词不重复搜，清空就回到列表',async()=>{
 const {bindSearch}=await web('talk-view.js'),box={value:''},form={querySelector:()=>box},asked=[];bindSearch(form,words=>asked.push(words));const enter=()=>form.onsubmit({preventDefault(){}});
 for(const value of ['坊','坊っ','坊っちゃん']){box.value=value;box.oninput();}await new Promise(r=>setTimeout(r,900));assert.deepEqual(asked,[]);
 enter();enter();assert.deepEqual(asked,['坊っちゃん']);box.value='';box.oninput();assert.deepEqual(asked,['坊っちゃん','']);
});

test('三种文字一样齐，时间一小时内按分钟写',async()=>{
 const {talkWords,ago,place,fill}=await web('talk-words.js'),shape=(o,at='')=>Object.entries(o).flatMap(([k,v])=>v&&typeof v==='object'?shape(v,at+k+'.'):[at+k]).sort();
 const [zh,ja,en]=['zh','ja','en'].map(talkWords);assert.deepEqual(shape(ja),shape(zh));assert.deepEqual(shape(en),shape(zh));
 const now=1e12;assert.match(ago(now/1000-12*60,'zh',now),/12\s?分钟前/);assert.match(ago(now/1000-3*3600,'en',now),/3 hours ago/);
 assert.equal(fill(zh.readTo,{at:place({unit:'chapter',value:3},zh)}),'读到第 3 章');
});

test('本机对作品：按编号，没有编号按作品名；词从本机词典来，语法词不列',async t=>{
 const root=tmp(t),db=new DatabaseSync(path.join(root,'t.sqlite'));
 db.exec("CREATE TABLE vocabulary(spelling TEXT);INSERT INTO vocabulary VALUES('子供')");
 const token=(surface,reading='',base=surface)=>({surface,base_form:base,reading}),line=[token('小供','こども'),token('の'),token('時','とき'),token('から'),token('エンジン')];
 const runtime={learning:()=>({installed:()=>true,readings:{resolve:x=>x},tokenize:async()=>line})},asked=[];
 const book={小供:{readings:['こども'],spellings:['子供'],definitions:['孩子；儿童；小孩']},時:{readings:['とき'],spellings:['時'],definitions:['时间']}};
 const {words}=await talkWorks.quotes(db,runtime,['小供の時からエンジン'],async(l,base,surface,language)=>{asked.push([base,language]);return book[base]||null;},'zh');
 assert.deepEqual(asked,[['小供','zh'],['時','zh'],['エンジン','zh']]);
 assert.deepEqual(words.map(w=>[w.base,w.gloss,w.saved]),[['小供','孩子；儿童',true],['時','时间',false]]);db.close();
});

test('新界面的类名不碰工具页的 tk-；旧服务器时不换界面',()=>{
 for(const name of ['talk.css','talk-view.js','talk-compose.js','talk-bell.js'])assert.ok(!/[.\s"']tk-/.test(read(name)),name);
 assert.match(read('forum-view.js'),/forum_talk/);
});
