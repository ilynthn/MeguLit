process.env.MEGULIT_RELAY_BASE??='off';/* tests never reach the real relay */
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2027-01-02 交流: posts and replies used the nickname list by fragments, so ordinary questions and the titles of three adapted works could
   not be posted. What is read here: a post through forumPost with a stubbed account and AI, and the verdict the writer sees. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const load=name=>import(pathToFileURL(path.join(__dirname,'..','relay','src',name)).href);
const TITLES=require('./fixtures/forum-adapted-titles.json');
const FINE=['このルートは R18 版だけですか','R18 补丁要打在哪个目录','18禁版和全年龄版剧情有差吗','这段 H 场景可以跳过吗','カロリーってどう読むの','フロリダの話','グロリアが好き','「殺すぞ」は「殺す」の強い言い方？','死ねばいいのに、の文法が知りたい','変態王子と笑わない猫。読了','エロゲで日本語を勉強してる','エロマンガ先生 第3巻','ロリータ読み終わった','这女主好变态啊哈哈','我真是个废物，这句都读不懂','我用的是 sexton 字体','Dickens を読んだ','管理员能看下这个吗','Megulit 官方群在哪','淫魔って何て読む','主角是弱智吧','この作品、レイプ描写があるので注意','你妈妈说的这句话怎么译','台独立したサーバー','人狼村の終盤が辛い','この子、ヘンタイって言われてる場面'];
/* refused here whatever the AI says */
const REFUSED=['你这个傻逼','傻 逼','fuck you','F U C K 你妈逼','nmsl','约炮吗','裸聊加我','未成年的色情图','萝莉色情','小学生のセックス','child porn','loli hentai','低价代充，加微信 abc12345','出售账号 QQ：12345678'];
/* left to the AI, and never published while it is silent */
const WAITS=['死ね','消えろ','去死吧','你就是个垃圾人','porn','エロ動画','ロリコン','巨乳'];
const ai=answer=>({AI:{run:async()=>({response:answer})}}),down={AI:{run:async()=>{throw Error('down');}}};

async function send(env,text,kind='post'){
 const forum=await load('forum.js'),written=[];
 const db={prepare:sql=>({bind:(...a)=>({sql,a,first:async()=>/FROM forum_posts/.test(sql)?{id:'a'.repeat(16),replies:0}:null,all:async()=>({results:[]})})}),batch:async list=>{written.push(...list);}};
 const reply=(data,status=200)=>({status,data});
 const ctx={json:reply,fail:(error,status=400)=>reply({error},status),hit:async()=>true,sha256:async v=>v,authenticate:async()=>({account:{id:'1'}}),readJSON:async r=>({value:r})};
 const now=new Date('2027-01-02T04:00:00Z'),e={DB:db,...env};
 const r=kind==='post'?await forum.forumPost({title:'想问一下',body:text,tag:'other'},e,'ip',now,ctx):await forum.forumReply({body:text},e,'ip',now,ctx,'a'.repeat(16));
 assert.equal(written.length>0,r.status===201,'only an accepted text is stored: '+text);return r;
}

test('ordinary talk about games and Japanese is published, as a post and as a reply',async()=>{
 const stopped=[];for(const s of FINE)for(const kind of ['post','reply']){const r=await send(ai('SAFE'),s,kind);if(r.status!==201)stopped.push(`${kind} ${r.data.error} ${s}`);}
 assert.deepEqual(stopped,[]);
});
test('every adapted title can be posted',async()=>{
 assert.equal(TITLES.length,205);
 const stopped=[];for(const s of TITLES)if((await send(ai('SAFE'),s)).status!==201)stopped.push(s);
 assert.deepEqual(stopped,[]);
});
test('abuse, soliciting, ads, obscenity and sexual content about minors are refused even when the AI says SAFE',async()=>{
 for(const s of REFUSED)for(const kind of ['post','reply'])assert.equal((await send(ai('SAFE'),s,kind)).data.error,'TEXT_BLOCKED',s);
});
test('the AI verdict still refuses what the short list leaves to it',async()=>{
 for(const s of WAITS){const r=await send(ai('ABUSE'),s);assert.deepEqual([r.status,r.data.error],[422,'MODERATION_ABUSE'],s);}
});
test('AI down, missing or unclear: text worth a look waits, ordinary text goes out',async()=>{
 for(const env of [down,{},ai('hm')]){
  for(const s of WAITS)for(const kind of ['post','reply']){const r=await send(env,s,kind);assert.deepEqual([r.status,r.data.error],[503,'MODERATION_UNAVAILABLE'],s);}
  for(const s of ['カロリーってどう読むの','フロリダの話','グロリアが好き','エロゲで日本語を勉強してる','ロリータ読み終わった','Dickens を読んだ','我用的是 sexton 字体','你妈妈说的这句话怎么译','台独立したサーバー'])assert.equal((await send(env,s)).status,201,s);
 }
});
test('the AI reads the whole text, tail included',async()=>{
 let seen='';await send({AI:{run:async(_m,o)=>{seen=o.messages[1].content;return {response:'SAFE'};}}},'😀'.repeat(3990)+'最後の一言');assert.ok(seen.endsWith('最後の一言'));
});
test('nicknames keep their own list',async()=>{
 const {cleanName}=await load('validate.js');for(const s of ['カロリー','R18酱','废物酱'])assert.equal(cleanName(s).error,'NAME_BLOCKED',s);
});
