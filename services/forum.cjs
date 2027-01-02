// SPDX-License-Identifier: GPL-3.0-or-later
/* #117 交流 board, the app side of relay/src/forum.js. Reading works signed out (the token is sent when there is one so
   the relay can mark your own posts); writing needs the MeguLit account. Every reply from the relay is re-checked here
   before it reaches the page. Bridge actions: forum_list / forum_get / forum_post / forum_reply / forum_delete. */
const lb=require('./leaderboard.cjs');

const TAGS=['question','hook','guide','share','other'];
const ID=/^[0-9a-f]{16}$/,AVATAR=/^[0-9a-f]{32}$/,PID=/^[0-9a-f]{16}$/,PIC=/^[0-9a-f]{32}$/;
const fs=require('node:fs'),path=require('node:path');
const pics=v=>Array.isArray(v)?[...new Set(v.filter(x=>PIC.test(String(x))))].slice(0,16):[];
const str=(v,n)=>String(v??'').slice(0,n);
const int=v=>Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Math.round(Number(v)||0)));
/* ---- the relay since 0050_forum_social.sql ----
   Every forum request says which app is asking (x-megulit-forum: 2), and adult=1 while the R18 display is on (services/nsfw.cjs). A relay that
   knows the header answers a list with forum: 2; one that does not keeps its old answers, and the page then shows the old 交流 with none
   of the new parts. What it answered is kept in memory: yes for good, no for ten minutes.
   talk() is asked by every detail page, so its question costs no list: a new relay answers probe=1 without reading anything, and one from
   before turns the unknown tag away. */
const spoken=new Map(),ASK_AGAIN=10*60*1000;
const adultShown=root=>{try{return require('./nsfw.cjs').enabled(root);}catch{return false;}};
function ask(root,method,route,body,options={},needLogin=true){
 if(method==='GET'&&adultShown(root))route+=(route.includes('?')?'&':'?')+'adult=1';
 return lb.socialCall(root,method,route,body,{...options,headers:{'x-megulit-forum':'2'}},needLogin);}
const heard=(root,options,fresh)=>{const base=lb.config(root,options.env,options).base;if(base&&(fresh||!spoken.get(base)?.fresh))spoken.set(base,{fresh,at:Date.now()});return fresh;};
async function talk(root,options={}){
 const c=lb.config(root,options.env,options),out=ready=>({ready,signedIn:signedIn(root,options),adult:adultShown(root)});if(!c.configured)return out(false);
 const known=spoken.get(c.base);if(known&&(known.fresh||Date.now()-known.at<ASK_AGAIN))return out(known.fresh);
 const res=await ask(root,'GET','/api/forum?probe=1&tag=probe',undefined,options,false),fresh=res.state==='ok'&&Number(res.data.forum)>=2;
 return out(fresh||res.state==='ok'||res.error==='INVALID_QUERY'?heard(root,options,fresh):false);}
const UNITS=['percent','chapter','episode','volume','done'],WORK_TYPES=['game','novel','comic','video'],WORK_ID=/^(?:v[1-9]\d{0,6}|b[1-9]\d{0,7})$/,REPORTS=['discrimination','nudity','racism','harassment','spam','other','spoiler','adult'];
const cleanWork=w=>WORK_TYPES.includes(w?.type)&&WORK_ID.test(String(w?.id||''))?{type:w.type,id:w.id}:null;
const cleanProgress=p=>!UNITS.includes(p?.unit)?null:p.unit==='done'?{unit:'done'}:Number.isInteger(p.value)&&p.value>=1&&p.value<=(p.unit==='percent'?100:9999)?{unit:p.unit,value:p.value}:null;
const cleanQuotes=q=>(Array.isArray(q)?q:[]).filter(x=>typeof x==='string'&&x.trim()).slice(0,3).map(x=>str(x,240));
const cleanMarks=m=>({like:m?.like===true,learned:m?.learned===true,save:m?.save===true});
/* what a post and a reply both carry since 0050 */
const reading=r=>({spoiler:r.spoiler===true,adult:r.rating==='adult',quotes:cleanQuotes(r.quotes),edited:int(r.edited),likes:int(r.likes),learned:int(r.learned),marks:cleanMarks(r.marks)});
const person=a=>({name:str(a?.name,32)||'?',avatar:AVATAR.test(String(a?.avatar||''))?a.avatar:null,pid:PID.test(String(a?.pid||''))?a.pid:null,mine:a?.mine===true});
const signedIn=(root,options={})=>!!lb.identity(root,options);
function cleanPost(p,full=false){
 if(!p||!ID.test(String(p.id||'')))return null;
 return {id:p.id,title:str(p.title,60),...(full?{body:str(p.body,4000),images:pics(p.images)}:{excerpt:str(p.excerpt,130),pictures:Math.min(16,int(p.pictures))}),tag:TAGS.includes(p.tag)?p.tag:'other',game:str(p.game,120),engine:str(p.engine,24),replies:int(p.replies),created:int(p.created),active:int(p.active),author:person(p.author),work:cleanWork(p.work),progress:cleanProgress(p.progress),...reading(p)};
}
async function images(root,people,options){const ids=people.map(p=>p?.avatar).filter(Boolean);return ids.length?await lb.avatarImages(root,ids,options).catch(()=>({})):{};}

/* list({game,engine,tag,mine,page}) → {state:'ok',posts,more,page,signedIn,avatars} | {state:'not-configured'|'error'|...} */
async function list(root,{game='',engine='',tag='',mine=false,page=0,work='',sort='',follow=false,saved=false,q:words=''}={},options={}){
 const q=new URLSearchParams();
 if(game)q.set('game',str(game,120));if(engine)q.set('engine',str(engine,24));if(TAGS.includes(tag))q.set('tag',tag);if(mine)q.set('mine','1');if(int(page))q.set('page',String(Math.min(500,int(page))));
 if(WORK_ID.test(work))q.set('work',work);if(['new','hot'].includes(sort))q.set('sort',sort);if(follow)q.set('follow','1');if(saved)q.set('saved','1');if(String(words).trim())q.set('q',[...String(words).trim()].slice(0,40).join(''));
 const res=await ask(root,'GET','/api/forum'+(q.toString()?'?'+q:''),undefined,options,mine===true||follow===true||saved===true);if(res.state!=='ok')return {...res,signedIn:signedIn(root,options)};
 const fresh=heard(root,options,Number(res.data.forum)>=2);
 const posts=(Array.isArray(res.data.posts)?res.data.posts:[]).slice(0,20).map(p=>cleanPost(p)).filter(Boolean);
 return {state:'ok',fresh,...(WORK_ID.test(work)?{following:res.data.following===true}:{}),posts,more:res.data.more===true,page:int(res.data.page),signedIn:signedIn(root,options),avatars:await images(root,posts.map(p=>p.author),options)};
}
async function get(root,id,options={}){
 if(!ID.test(String(id||'')))return {state:'error',error:'NOT_FOUND'};
 const res=await ask(root,'GET','/api/forum/'+id,undefined,options,false);if(res.state!=='ok')return res;
 const post=cleanPost(res.data.post,true);if(!post)return {state:'error',error:'BAD_RESPONSE'};
 const replies=(Array.isArray(res.data.replies)?res.data.replies:[]).slice(0,200).filter(r=>ID.test(String(r?.id||''))).map(r=>{const floor=int(r.floor),place=floor?{floor}:{},gone=['deleted','adult','hidden'].find(key=>r[key]===true);if(gone)return {id:r.id,[gone]:true,created:int(r.created),...place};
  return {id:r.id,body:str(r.body,2000),images:pics(r.images),created:int(r.created),author:person(r.author),...place,replyTo:ID.test(String(r.replyTo?.id||''))?{id:r.replyTo.id,floor:int(r.replyTo.floor)}:null,mention:ID.test(String(r.mention?.id||''))?{id:r.mention.id,name:str(r.mention.name,32)}:null,...reading(r)};});
 return {state:'ok',post,replies,signedIn:signedIn(root,options),avatars:await images(root,[post.author,...replies.map(r=>r.author)],options),pictures:await pictures(root,[...post.images,...replies.flatMap(r=>r.images||[])],options)};
}
/* writes: an error code from the relay is thrown as FORUM_<CODE> so the page can show its message */
const thrown=res=>{if(res.state==='login')throw Error('FORUM_UNAUTHORIZED');if(res.state==='not-configured')throw Error('FORUM_NOT_CONFIGURED');if(res.state!=='ok')throw Error('FORUM_'+(res.error||'NETWORK'));return res;};
/* only what the writer set travels: no work, no progress, no quotes unless they are on the form */
const extras=v=>{const work=cleanWork(v.work),progress=cleanProgress(v.progress),quotes=cleanQuotes(v.quotes);return {...(work?{work}:{}),...(progress?{progress}:{}),...(v.spoiler===true?{spoiler:true}:{}),...(v.adult===true?{rating:'adult'}:{}),...(quotes.length?{quotes}:{})};};
async function create(root,{title,body,tag,game='',engine='',images:attached=[],...more}={},options={}){
 const res=thrown(await ask(root,'POST','/api/forum',{title:str(title,200),body:str(body,8000),tag:TAGS.includes(tag)?tag:'other',game:str(game,120),engine:str(engine,24),images:pics(attached),...extras(more)},options));
 return {state:'ok',id:ID.test(String(res.data.id||''))?res.data.id:null};
}
async function reply(root,id,body,options={},attached=[],more={}){
 if(!ID.test(String(id||'')))throw Error('FORUM_NOT_FOUND');
 const res=thrown(await ask(root,'POST',`/api/forum/${id}/replies`,{body:str(body,4000),images:pics(attached),...extras({spoiler:more.spoiler,adult:more.adult,quotes:more.quotes}),...(ID.test(String(more.replyTo||''))?{replyTo:more.replyTo}:{}),...(ID.test(String(more.mention||''))?{mention:more.mention}:{})},options));return {state:'ok',id:res.data.id||null};
}
async function remove(root,id,replyId='',options={}){
 if(!ID.test(String(id||''))||(replyId&&!ID.test(String(replyId))))throw Error('FORUM_NOT_FOUND');
 thrown(await lb.socialCall(root,'DELETE',`/api/forum/${id}`+(replyId?`/replies/${replyId}`:''),undefined,options));return {state:'ok'};
}
const item=(id,replyId='')=>{if(!ID.test(String(id||''))||(replyId&&!ID.test(String(replyId))))throw Error('FORUM_NOT_FOUND');return `/api/forum/${id}`+(replyId?`/replies/${replyId}`:'');};
/* the author's own words again; a field that is not given stays as it is */
async function edit(root,id,replyId,patch={},options={}){
 const body={body:str(patch.body,8000),spoiler:patch.spoiler===true,...(adultShown(root)?{rating:patch.adult===true?'adult':'all'}:{}),quotes:cleanQuotes(patch.quotes),...(replyId?{}:{title:str(patch.title,200),tag:TAGS.includes(patch.tag)?patch.tag:'other',progress:cleanProgress(patch.progress)})};
 thrown(await ask(root,'PATCH',item(id,replyId),body,options));return {state:'ok'};}
async function mark(root,{id,reply:replyId='',kind,on}={},options={}){
 if(!['like','learned','save'].includes(kind))throw Error('FORUM_NOT_FOUND');
 const res=thrown(await ask(root,on?'PUT':'DELETE',item(id,replyId)+'/marks/'+kind,undefined,options));return {state:'ok',on:on===true,likes:int(res.data.likes),learned:int(res.data.learned)};}
async function followWork(root,id,on,options={}){if(!WORK_ID.test(String(id||'')))throw Error('FORUM_INVALID_WORK');
 return {state:'ok',following:thrown(await ask(root,on?'PUT':'DELETE','/api/works/'+id+'/follow',undefined,options)).data.following===true};}
/* notices(): what the bell shows; count: only how many are new. A relay without them answers 404, which is {state:'none'} */
async function notices(root,{count=false}={},options={}){
 const res=await ask(root,'GET','/api/notices'+(count?'?count=1':''),undefined,options);if(res.state!=='ok')return ['NOT_FOUND','HTTP_404'].includes(res.error)?{state:'none'}:res;
 const unread=Math.min(99,int(res.data.unread));if(count)return {state:'ok',unread};
 const rows=(Array.isArray(res.data.notices)?res.data.notices:[]).slice(0,30).filter(n=>ID.test(String(n?.id||''))&&ID.test(String(n?.post?.id||''))).map(n=>({id:n.id,kind:['reply','floor','mention'].includes(n.kind)?n.kind:'reply',created:int(n.created),read:n.read===true,author:person(n.author),
  spoiler:n.reply?.spoiler===true,excerpt:str(n.reply?.excerpt,130),post:{id:n.post.id,title:str(n.post.title||n.post.excerpt,70)}}));
 return {state:'ok',unread,notices:rows,avatars:await images(root,rows.map(n=>n.author),options)};}
async function noticesRead(root,ids,options={}){thrown(await ask(root,'POST','/api/notices/read',Array.isArray(ids)?{ids:ids.filter(id=>ID.test(String(id))).slice(0,50)}:{},options));return {state:'ok'};}
async function hides(root,options={}){const res=thrown(await ask(root,'GET','/api/forum/hides',undefined,options));
 return {state:'ok',hides:(Array.isArray(res.data.hides)?res.data.hides:[]).filter(h=>ID.test(String(h?.id||''))).map(h=>({kind:h.kind==='person'?'person':'post',id:h.id,name:str(h.name,60)}))};}
async function hide(root,{kind,id,on}={},options={}){if(!ID.test(String(id||'')))throw Error('FORUM_NOT_FOUND');
 thrown(await ask(root,on?'PUT':'DELETE',`/api/forum/hides?${kind==='person'?'person':'post'}=${id}`,undefined,options));return {state:'ok'};}
async function report(root,{id,reply:replyId='',kind,reason=''}={},options={}){if(!REPORTS.includes(kind))throw Error('FORUM_INVALID_KIND');
 thrown(await ask(root,'POST',item(id,replyId)+'/report',{kind,reason:str(reason,200)},options));return {state:'ok'};}
/* 2026-11-12 (user) pictures: the page sends a WebP data URL it encoded (at most 700 KB); the relay checks it before
   keeping it. Shown pictures come back as data URLs (the page's CSP allows no remote images), cached on disk by id. */
async function uploadImage(root,data,options={}){
 const b64=String(data||'').replace(/^data:image\/webp;base64,/,'');if(!/^[A-Za-z0-9+/=]+$/.test(b64)||b64.length>960000)throw Error('FORUM_IMAGE_TOO_LARGE');
 const bytes=Buffer.from(b64,'base64');if(bytes.length<30||bytes.length>700*1024||bytes.toString('latin1',0,4)!=='RIFF'||bytes.toString('latin1',8,12)!=='WEBP')throw Error('FORUM_IMAGE_INVALID');
 const c=lb.config(root,options.env,options);if(!c.configured)throw Error('FORUM_NOT_CONFIGURED');const who=lb.identity(root,options);if(!who)throw Error('FORUM_UNAUTHORIZED');
 const res=thrown(await lb.relayCall(c.base+'/api/forum/images',{method:'POST',body:bytes,type:'image/webp'},options.fetch||fetch,who));
 if(!PIC.test(String(res.data.id||'')))throw Error('FORUM_BAD_RESPONSE');
 try{const dir=path.join(root,'data','cache','forum-images');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,res.data.id+'.webp'),bytes);}catch{}
 return {state:'ok',id:res.data.id};
}
const PICTURE_CACHE=300;
async function pictures(root,ids,options={}){
 const c=lb.config(root,options.env,options),out={},dir=path.join(root,'data','cache','forum-images');if(!c.configured)return out;
 const wanted=[...new Set(ids.filter(id=>PIC.test(String(id||''))))].slice(0,400),missing=[];
 for(const id of wanted){try{out[id]='data:image/webp;base64,'+fs.readFileSync(path.join(dir,id+'.webp')).toString('base64');}catch{missing.push(id);}}
 for(let i=0;i<missing.length;i+=6)await Promise.all(missing.slice(i,i+6).map(async id=>{const res=await lb.relayCall(c.base+'/api/forum/images/'+id,{method:'GET'},options.fetch||fetch,null,true);
  if(res.state!=='ok'||res.bytes.length>700*1024||res.bytes.toString('latin1',8,12)!=='WEBP')return;out[id]='data:image/webp;base64,'+res.bytes.toString('base64');
  try{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,id+'.webp'),res.bytes);}catch{}}));
 if(missing.length)try{const files=fs.readdirSync(dir).map(name=>({name,t:fs.statSync(path.join(dir,name)).mtimeMs})).sort((a,b)=>b.t-a.t);for(const f of files.slice(PICTURE_CACHE))fs.rmSync(path.join(dir,f.name),{force:true});}catch{}
 return out;
}
function status(root,options={}){const c=lb.config(root,options.env,options);return {configured:c.configured,signedIn:signedIn(root,options)};}
module.exports={TAGS,status,talk,list,get,create,reply,edit,remove,mark,followWork,notices,noticesRead,hides,hide,report,uploadImage,pictures};
