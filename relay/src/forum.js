// SPDX-License-Identifier: GPL-3.0-or-later
/* #117 交流 board: players help each other. Schema: migrations/0010_forum.sql, 0013_forum_images.sql, 0050_forum_social.sql. Likes,
   follows, notices, hides and reports are in forum-social.js.
   - An app from before 0050 sends no x-megulit-forum header. It gets the answers it always got: a post without a title is given
     the start of its text, a spoiler only says that there is one (HELD), an adult topic is not there.
   - Reading is open to everyone (no token needed). Posting, replying and deleting need a signed-in account.
   - Abuse: per-account and per-IP limits (worker RATE forum-*), length caps, a local filter (links, e-mail, invisible
     characters, the short list of forum-words.js) and then a Workers AI text check (FORUM_MODEL). The AI must answer SAFE or
     name a reason (ADULT / ABUSE / SPAM); a named reason rejects the text and is returned to the writer. If the AI is
     missing, fails or answers something else, ordinary text still goes out (text boards should not go dark when the
     model is down), and text with a word worth a look waits (MODERATION_UNAVAILABLE): nobody has read it.
   - An author deletes their own post or reply; the maintainer deletes anything with the admin key
     (header x-megulit-admin: ADMIN_TOKEN, or LINK_SECRET when ADMIN_TOKEN is not set).
   ctx carries the worker helpers (json, fail, readJSON, hit, sha256, authenticate, avatarsFor). */
import {gameKey} from './validate.js';
import {refused,needsReview} from './forum-words.js';
import {inParts} from './community.js';
import {ID,WORK_ID,sec,viewer,account,viewOf,people,author,clip,cachedList,listChanged,hiddenFor,marksOf,markState,followsWork,markEdit,hidesRoute,noticesFor,reportItem,socialForumDeletes} from './forum-social.js';

export const FORUM={title:[2,60],body:[1,4000],reply:[1,2000],engine:24,game:120,page:20,replies:200,images:16,imageBytes:700*1024,imageSide:4096,quotes:3,quoteChars:120,search:40,searched:500,pages:50,hotDays:30};
export const WORK_TYPES=['game','novel','comic','video'],UNITS=['percent','chapter','episode','volume','done'];
export const HELD='有剧透，更新后可看 / ネタバレあり。更新すると読めます / Spoilers: update to read';
export const TAGS=['question','hook','guide','share','other'];
export const FORUM_MODEL='@cf/qwen/qwen3-30b-a3b-fp8';
const IMG=/^[0-9a-f]{32}$/;
const newId=()=>[...crypto.getRandomValues(new Uint8Array(8))].map(b=>b.toString(16).padStart(2,'0')).join('');
const invisible=ch=>{const c=ch.codePointAt(0);return (c<32&&c!==10)||c>=0x7f&&c<=0x9f||c>=0x200b&&c<=0x200c||c>=0x200e&&c<=0x200f||c>=0x2028&&c<=0x202e||c>=0x2060&&c<=0x206f||c===0xfeff;};
const LINK=/https?:|www\.|\.(?:com|net|org|cn|jp|io|me|cc|xyz|top|ru|tk|link|site)\b|[\w.+-]+@[\w-]+\.[a-z]{2,}|(?:qq|wx|vx|微信|wechat|line|tg|telegram)\s*[:：号]?\s*[\w-]{5,}/i;

/* One field of text → {ok,text} or {ok:false,error}. Multi-line allowed for bodies (at most 2 blank lines in a row). */
export function cleanText(value,[min,max],multiline,prefix){
 if(typeof value!=='string')return {ok:false,error:prefix+'_REQUIRED'};
 let text=value.normalize('NFC').replace(/\r\n?/g,'\n');
 text=multiline?text.split('\n').map(l=>l.replace(/[ \t]+/g,' ').trimEnd()).join('\n').replace(/\n{3,}/g,'\n\n').trim():text.replace(/\s+/g,' ').trim();
 if(!text)return {ok:false,error:prefix+'_REQUIRED'};
 const n=[...text].length;if(n<min||n>max)return {ok:false,error:prefix+'_LENGTH'};
 if([...text].some(invisible))return {ok:false,error:'TEXT_INVALID'};
 /* 2026-11-12 (user: fewer rules, just be kind; nothing illegal, nothing private): links are allowed, the automatic review still turns away ads and spam */
 if(refused(text))return {ok:false,error:'TEXT_BLOCKED'};
 return {ok:true,text};
}
export function validatePost(body){
 if(!body||typeof body!=='object'||Array.isArray(body))return {ok:false,error:'INVALID_BODY'};
 /* a title is optional: the list shows the start of the text instead */
 const title=body.title===undefined||body.title===null||typeof body.title==='string'&&!body.title.trim()?{ok:true,text:''}:cleanText(body.title,FORUM.title,false,'TITLE');if(!title.ok)return title;
 const text=cleanText(body.body,FORUM.body,true,'BODY');if(!text.ok)return text;
 const tag=TAGS.includes(body.tag)?body.tag:null;if(!tag)return {ok:false,error:'INVALID_TAG'};
 let game='',engine='';
 if(body.game!==undefined&&body.game!==''){game=typeof body.game==='string'?body.game.normalize('NFKC').replace(/\s+/g,' ').trim():'';if(!game||[...game].length>FORUM.game||/[<>]/.test(game)||[...game].some(invisible))return {ok:false,error:'INVALID_GAME'};}
 if(body.engine!==undefined&&body.engine!==''){engine=typeof body.engine==='string'?body.engine.trim():'';if(!/^[\w .+()\/-]{1,24}$/.test(engine))return {ok:false,error:'INVALID_ENGINE'};}
 const images=imageList(body.images);if(!images)return {ok:false,error:'INVALID_IMAGES'};
 const extra=readingFields(body);if(!extra.ok)return extra;
 let workType='',workId=null;
 if(body.work!==undefined&&body.work!==null){workType=body.work.type;workId=body.work.id;if(!WORK_TYPES.includes(workType)||typeof workId!=='string'||!WORK_ID.test(workId))return {ok:false,error:'INVALID_WORK'};}
 let progress='';
 if(body.progress!==undefined&&body.progress!==null){const {unit,value}=body.progress,top=unit==='percent'?100:9999;if(!UNITS.includes(unit)||unit!=='done'&&!(Number.isInteger(value)&&value>=1&&value<=top))return {ok:false,error:'INVALID_PROGRESS'};progress=unit==='done'?'done':unit+':'+value;}
 return {ok:true,value:{title:title.text,body:text.text,tag,game,gameKey:game?gameKey(game):'',engine,images,workType,workId,progress,...extra.value}};
}
/* what a post and a reply share: the spoiler and adult marks, and the lines quoted from the work */
function readingFields(body){
 if(body.spoiler!==undefined&&typeof body.spoiler!=='boolean')return {ok:false,error:'INVALID_SPOILER'};
 if(body.rating!==undefined&&!['all','adult'].includes(body.rating))return {ok:false,error:'INVALID_RATING'};
 const list=body.quotes===undefined||body.quotes===null?[]:body.quotes,quotes=[];
 if(!Array.isArray(list)||list.length>FORUM.quotes)return {ok:false,error:'INVALID_QUOTES'};
 for(const one of list){const line=cleanText(one,[1,FORUM.quoteChars],false,'QUOTE');if(!line.ok)return line.error==='TEXT_BLOCKED'?{ok:false,error:'QUOTE_BLOCKED'}:line;quotes.push(line.text);}
 if([...quotes.join('')].length>FORUM.quoteChars)return {ok:false,error:'QUOTE_LENGTH'};
 return {ok:true,value:{spoiler:body.spoiler===true?1:0,rating:body.rating==='adult'?'adult':'',quotes:quotes.length?JSON.stringify(quotes):''}};
}
export function validateReply(body){
 if(!body||typeof body!=='object'||Array.isArray(body))return {ok:false,error:'INVALID_BODY'};
 const text=cleanText(body.body,FORUM.reply,true,'BODY');if(!text.ok)return text;const images=imageList(body.images);if(!images)return {ok:false,error:'INVALID_IMAGES'};
 const extra=readingFields(body);if(!extra.ok)return extra;
 for(const [key,error]of [['replyTo','INVALID_REPLY_TO'],['mention','INVALID_MENTION']])if(body[key]!==undefined&&body[key]!==''&&!ID.test(String(body[key])))return {ok:false,error};
 return {ok:true,value:{body:text.text,images,replyTo:body.replyTo||'',mention:body.mention||'',...extra.value}};
}

/* ---- pictures ------------------------------------------------------------------------------------------------ */
/* 2026-11-12 (user: upload, paste or drop pictures into a post). The app encodes a WebP; the relay checks it with the
   vision model when it arrives and stores it in R2 only on a clean SAFE (no model, no picture). It belongs to its
   uploader until a post or reply names it; a cron removes the ones never used within a day and those of deleted posts. */
/* the list a post names: at most sixteen distinct picture ids, or null when malformed */
export function imageList(v){if(v===undefined||v===null)return [];if(!Array.isArray(v)||v.length>FORUM.images)return null;const out=[...new Set(v)];return out.every(x=>typeof x==='string'&&IMG.test(x))?out:null;}
/* WebP only; width and height from the VP8 / VP8L / VP8X header */
export function webpSize(b){
 if(!b||b.length<30)return null;const s=(a,n)=>String.fromCharCode(...b.subarray(a,a+n));if(s(0,4)!=='RIFF'||s(8,4)!=='WEBP')return null;const kind=s(12,4);
 if(kind==='VP8X')return {width:1+(b[24]|b[25]<<8|b[26]<<16),height:1+(b[27]|b[28]<<8|b[29]<<16)};
 if(kind==='VP8L'&&b[20]===0x2f){const v=(b[21]|b[22]<<8|b[23]<<16|b[24]<<24)>>>0;return {width:1+(v&0x3fff),height:1+((v>>>14)&0x3fff)};}
 if(kind==='VP8 '&&b[23]===0x9d&&b[24]===0x01&&b[25]===0x2a)return {width:(b[26]|b[27]<<8)&0x3fff,height:(b[28]|b[29]<<8)&0x3fff};
 return null;}
export const IMAGE_PROMPT='You moderate pictures attached to posts on a help forum for a Japanese-learning app used by visual novel players, some of them teenagers. Screenshots of games, menus, text, errors, settings and ordinary game scenes are fine. Answer with exactly one word. Answer ADULT if the picture shows nudity or partial nudity, underwear focus, sexual acts or poses, or sexualized characters (including drawn or anime characters). Answer SPAM if it is mainly an advertisement or a QR code, or shows contact details such as a phone number, an account handle or a group number. Answer GORE for graphic violence or gore. Otherwise answer SAFE.';
const IMAGE_VERDICTS={ADULT:'IMAGE_ADULT',SPAM:'IMAGE_SPAM',GORE:'IMAGE_GORE'};
export async function moderatePicture(env,bytes){
 if(!env.AI||typeof env.AI.run!=='function')return {approved:false,reason:'IMAGE_UNAVAILABLE'};
 let answer='';try{const out=await env.AI.run(env.AVATAR_MODEL||'@cf/meta/llama-3.2-11b-vision-instruct',{messages:[{role:'system',content:IMAGE_PROMPT},{role:'user',content:'One word: SAFE, ADULT, SPAM or GORE?'}],image:[...bytes],max_tokens:4,temperature:0});answer=String(out?.response??out?.result?.response??'');}
 catch{return {approved:false,reason:'IMAGE_UNAVAILABLE'};}
 const word=answer.trim().toUpperCase().replace(/[^A-Z]/g,'');if(word==='SAFE')return {approved:true,reason:''};
 for(const[k,v]of Object.entries(IMAGE_VERDICTS))if(word.startsWith(k))return {approved:false,reason:v};
 return {approved:false,reason:'IMAGE_UNCLEAR'};
}
/* POST /api/forum/images (body: the WebP) → {id,width,height} */
export async function forumImageUpload(request,env,ip,now,ctx){
 const me=await viewer(request,env,now,ctx);if(!me)return ctx.fail('UNAUTHORIZED',401);
 if(!await ctx.hit(env,'forum-img',me,now.getTime())||!await ctx.hit(env,'forum-ip',ip,now.getTime()))return ctx.fail('RATE_LIMITED',429);
 if(!/^image\/webp\b/i.test(request.headers.get('content-type')||''))return ctx.fail('IMAGE_TYPE',415);
 if(Number(request.headers.get('content-length')||0)>FORUM.imageBytes)return ctx.fail('IMAGE_TOO_LARGE',413);
 const bytes=new Uint8Array(await request.arrayBuffer());if(bytes.length>FORUM.imageBytes)return ctx.fail('IMAGE_TOO_LARGE',413);
 const size=webpSize(bytes);if(!size||!size.width||!size.height||size.width>FORUM.imageSide||size.height>FORUM.imageSide)return ctx.fail('IMAGE_INVALID');
 if(!env.BUCKET)return ctx.fail('IMAGE_UNAVAILABLE',503);
 const verdict=await moderatePicture(env,bytes);if(!verdict.approved)return ctx.fail(verdict.reason,422);
 const id=crypto.randomUUID().replace(/-/g,'');await env.BUCKET.put(`forum/${id}.webp`,bytes,{httpMetadata:{contentType:'image/webp'}});
 await env.DB.prepare('INSERT INTO forum_images(id,author,post_id,width,height,bytes,created_at) VALUES(?,?,?,?,?,?,?)').bind(id,me,'',size.width,size.height,bytes.length,sec(now)).run();
 return ctx.json({ok:true,id,width:size.width,height:size.height},201);
}
/* GET /api/forum/images/:id — only pictures of a post that can be seen, or of a reply that can be seen in such a post */
export async function forumImageGet(request,env,ip,now,ctx,id){
 if(!IMG.test(id))return ctx.fail('NOT_FOUND',404);if(!await ctx.hit(env,'forum-get',ip,now.getTime()))return ctx.fail('RATE_LIMITED',429);
 const row=await env.DB.prepare('SELECT 1 FROM forum_images i WHERE id=? AND (EXISTS (SELECT 1 FROM forum_posts p WHERE p.id=i.post_id AND p.deleted=0) OR EXISTS (SELECT 1 FROM forum_replies r JOIN forum_posts p ON p.id=r.post_id AND p.deleted=0 WHERE r.id=i.post_id AND r.deleted=0))').bind(id).first();if(!row)return ctx.fail('NOT_FOUND',404);
 const object=await env.BUCKET?.get(`forum/${id}.webp`);if(!object)return ctx.fail('NOT_FOUND',404);
 return new Response(object.body,{headers:{'content-type':'image/webp','cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});
}
/* the pictures a new post or reply names must be the writer's own unused ones */
async function claimImages(env,me,ids){
 if(!ids.length)return true;const {results}=await env.DB.prepare(`SELECT id FROM forum_images WHERE author=? AND post_id='' AND id IN (${ids.map(()=>'?').join(',')})`).bind(me,...ids).all();
 return results.length===ids.length;}
const attach=(env,ids,owner)=>ids.length?[env.DB.prepare(`UPDATE forum_images SET post_id=? WHERE id IN (${ids.map(()=>'?').join(',')})`).bind(owner,...ids)]:[];
const parseImages=v=>{try{const a=JSON.parse(v||'[]');return Array.isArray(a)?a.filter(x=>IMG.test(String(x))).slice(0,FORUM.images):[];}catch{return [];}};
async function dropImages(env,owners){
 for(const part of inParts(owners)){const marks=part.map(()=>'?').join(','),{results}=await env.DB.prepare(`SELECT id FROM forum_images WHERE post_id IN (${marks})`).bind(...part).all();
  for(const r of results)await env.BUCKET?.delete?.(`forum/${r.id}.webp`);if(results.length)await env.DB.prepare(`DELETE FROM forum_images WHERE post_id IN (${marks})`).bind(...part).run();}}
/* cron: pictures never used within a day, and those whose post or reply is gone (one hidden by reports may come back) */
export async function cleanupForumImages(env,now=new Date()){
 const {results}=await env.DB.prepare("SELECT i.id FROM forum_images i WHERE (i.post_id='' AND i.created_at<?) OR (i.post_id<>'' AND NOT EXISTS (SELECT 1 FROM forum_posts p WHERE p.id=i.post_id AND p.deleted IN (0,3)) AND NOT EXISTS (SELECT 1 FROM forum_replies r WHERE r.id=i.post_id AND r.deleted IN (0,3))) LIMIT 200").bind(sec(now)-86400).all();
 for(const r of results){await env.BUCKET?.delete?.(`forum/${r.id}.webp`);await env.DB.prepare('DELETE FROM forum_images WHERE id=?').bind(r.id).run();}
 return results.length;}

/* ---- AI text moderation --------------------------------------------------------------------------------------- */
export const TEXT_PROMPT='You moderate posts on a help forum for a Japanese-learning app used by visual novel players, some of them teenagers. Discussing games, Japanese, hooks, bugs and plot is fine, even of adult-rated games, as long as the text itself is not sexual. Answer with exactly one word: SAFE, ADULT (sexual or pornographic text, sexual content involving minors), ABUSE (insults, harassment, hate, threats, self-harm encouragement) or SPAM (advertising, selling, piracy or cheat sellers, contact handles, repeated junk). If none applies answer SAFE.';
/* a topic its writer marked adult: shown only to people who turned 显示成人向 on, so talking about it is fine and showing it is not */
export const ADULT_PROMPT='You moderate posts on a help forum for a Japanese-learning app used by visual novel players. The writer marked this text as an adult topic, and only adults who asked for adult topics see it. Talking about adult-rated games, that they have sexual scenes, and about sexual words or themes in them is fine. Answer with exactly one word: SAFE, ADULT (explicit description of sexual acts or bodies written to arouse, or any sexual content involving minors or characters who look or act like children), ABUSE (insults, harassment, hate, threats, self-harm encouragement) or SPAM (advertising, selling, piracy or cheat sellers, contact handles, repeated junk). If none applies answer SAFE.';
/* lines quoted from a work are read on their own: a character may threaten another, the writer of a post may not */
export const QUOTE_PROMPT='These are up to three short lines quoted from a published Japanese game, novel, comic or film on a help forum for a Japanese-learning app, some of its users teenagers. Characters may insult or threaten each other; that is fine. Answer with exactly one word: SAFE, ADULT (explicit sexual text, or any sexual content involving minors), ABUSE (hate speech or self-harm encouragement aimed at the reader, not a line of a story) or SPAM (an advertisement or contact details instead of a line of a story). If none applies answer SAFE.';
const VERDICTS={ADULT:'MODERATION_ADULT',ABUSE:'MODERATION_ABUSE',SPAM:'MODERATION_SPAM'};
/* the AI gave no verdict: only text without a word worth a look goes out, and nothing marked adult */
const unread=(text,strict)=>strict||needsReview(text)?{approved:false,reason:'MODERATION_UNAVAILABLE',checked:false}:{approved:true,reason:'',checked:false};
const refuse=(ctx,verdict)=>ctx.fail(verdict.reason,verdict.checked?422:503);
/* → {approved, reason, checked}. A named reason rejects; no binding, an error or an unclear answer is unread(). The whole text is
   sent (title and body are capped above): a tail cut off here would be published unread. */
export async function moderateText(env,text,{adult=false,prompt=adult?ADULT_PROMPT:TEXT_PROMPT}={}){
 if(!env.AI||typeof env.AI.run!=='function')return unread(text,adult);
 let answer='';
 try{const out=await env.AI.run(env.FORUM_MODEL||FORUM_MODEL,{messages:[{role:'system',content:prompt+' /no_think'},{role:'user',content:text}],max_tokens:8,temperature:0});answer=String(out?.response??out?.choices?.[0]?.message?.content??'');}
 catch{return unread(text,adult);}
 const word=answer.replace(/<think>[\s\S]*?<\/think>/g,'').trim().toUpperCase().replace(/[^A-Z]/g,'');
 for(const[k,v]of Object.entries(VERDICTS))if(word.startsWith(k))return {approved:false,reason:v,checked:true};
 return word==='SAFE'?{approved:true,reason:'',checked:true}:unread(text,adult);
}
/* the writer's own words, then the quoted lines; the code says which of the two was turned away (MODERATION_* or QUOTE_*) */
async function moderate(env,{text,quotes,adult}){
 const verdict=text?await moderateText(env,text,{adult}):{approved:true};if(!verdict.approved||!quotes)return verdict;
 const lines=await moderateText(env,parseQuotes(quotes).join('\n'),{adult,prompt:QUOTE_PROMPT});return lines.approved||!lines.checked?lines:{...lines,reason:lines.reason.replace('MODERATION','QUOTE')};
}

/* ---- helpers -------------------------------------------------------------------------------------------------- */
function isAdmin(request,env){
 const key=env.ADMIN_TOKEN||env.LINK_SECRET||'',given=request.headers.get('x-megulit-admin')||'';if(!key||given.length!==key.length)return false;
 let d=0;for(let i=0;i<key.length;i++)d|=key.charCodeAt(i)^given.charCodeAt(i);return d===0;
}
/* shown name: the leaderboard nickname, else 读者 + 4 hex of the hash (never the e-mail) */
async function nameOf(env,idHash){const row=await env.DB.prepare('SELECT name FROM leaderboard_users WHERE id_hash=?').bind(idHash).first();return row?.name||'#'+idHash.slice(0,4);}
const parseQuotes=v=>{try{const a=JSON.parse(v||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string').slice(0,FORUM.quotes):[];}catch{return [];}};
const progressOf=v=>{const [unit,n]=String(v||'').split(':');return UNITS.includes(unit)?{unit,...(n?{value:Number(n)}:{})}:null;};
/* what only a new app gets, of a post and of a reply */
const reading=(r,marks)=>({spoiler:!!r.spoiler,rating:r.rating==='adult'?'adult':'all',quotes:parseQuotes(r.quotes),edited:r.edited_at||0,likes:r.likes||0,learned:r.learned||0,marks:markState(marks,r.id)});
const about=r=>({work:r.work_id?{type:r.work_type,id:r.work_id}:null,progress:progressOf(r.progress)});
/* the title an old app shows */
const oldTitle=(r,lead)=>r.title||(r.spoiler?HELD:lead);
const lead=body=>[...body.replace(/\s+/g,' ').trim()].slice(0,60).join('');

/* GET /api/forum?game=&engine=&tag=&mine=1&page= and, since 0050, work=&sort=new|hot&follow=1&saved=1&q=&adult=1.
   Without sort the last answered come first, as ever. Lists that are the same for everybody are kept 60 s; what depends on the
   reader (their marks, whom they hid) is put on top of the kept list. */
export async function forumList(request,env,ip,now,ctx,url){
 /* which version answers, asked once per start of an app (services/forum.cjs talk): nothing is read for it */
 if(url.searchParams.get('probe')==='1')return ctx.json({ok:true,forum:2,posts:[]});
 const me=await viewer(request,env,now,ctx);if(!await ctx.hit(env,'forum-get',ip,now.getTime()))return ctx.fail('RATE_LIMITED',429);
 const p=url.searchParams,view=viewOf(request,url),own=['mine','follow','saved'].filter(key=>p.get(key)==='1'),
  where=[],args=[],and=(sql,...values)=>{where.push(sql);args.push(...values);};
 if(!view.adult)and("rating=''");
 const game=(p.get('game')||'').trim();if(game){if([...game].length>FORUM.game)return ctx.fail('INVALID_QUERY');}
 const engine=(p.get('engine')||'').trim();if(engine){if(engine.length>FORUM.engine)return ctx.fail('INVALID_QUERY');and("engine<>'' AND engine=? COLLATE NOCASE",engine);}
 const tag=p.get('tag')||'';if(tag){if(!TAGS.includes(tag))return ctx.fail('INVALID_QUERY');and('tag=?',tag);}
 const work=p.get('work')||'';if(work){if(!WORK_ID.test(work))return ctx.fail('INVALID_QUERY');}
 /* with both, the posts that only name the work count too: older ones, and those of someone whose copy has no id */
 if(work&&game)and('(work_id=? OR (work_id IS NULL AND game_key=?))',work,gameKey(game));else if(work)and('work_id=?',work);else if(game)and('game_key=?',gameKey(game));
 const sort=p.get('sort')||'';if(!['','new','hot'].includes(sort))return ctx.fail('INVALID_QUERY');
 if(own.length&&!me)return ctx.fail('UNAUTHORIZED',401);
 if(own.includes('mine'))and('author=?',me);
 /* works the reader follows, and people while their profile is public */
 if(own.includes('follow'))and('(work_id IN (SELECT work_id FROM work_follows WHERE account=?) OR author IN (SELECT f.followee FROM follows f JOIN profiles p ON p.id_hash=f.followee AND p.public=1 AND p.hidden=0 WHERE f.follower=?))',me,me);
 if(own.includes('saved'))and("id IN (SELECT target FROM forum_marks WHERE account=? AND kind='save')",me);
 if(sort==='hot')and('created_at>?',sec(now)-FORUM.hotDays*86400);
 /* the words searched for go nowhere but into this one query: no cache key, no log, no rate-limit row */
 const q=(p.get('q')||'').normalize('NFC').trim().toLowerCase();if([...q].length>FORUM.search)return ctx.fail('INVALID_QUERY');
 if(q&&!await ctx.hit(env,me?'forum-search':'forum-search-guest',me||ip,now.getTime()))return ctx.fail('RATE_LIMITED',429);
 const page=Math.max(0,Math.min(FORUM.pages-1,Number.parseInt(p.get('page')||'0',10)||0));
 const order={'':'active_at DESC',new:'created_at DESC',hot:'replies+likes+2*learned DESC,created_at DESC'}[sort];
 const columns='id,author,name,title,body,tag,game_title,engine,replies,created_at,active_at,images,work_type,work_id,progress,spoiler,rating,quotes,edited_at,likes,learned';
 /* the + keeps lists that match a few posts off the (deleted, …) indexes: in those orders SQLite would read every post to find them
    (validation/forum-social.test.cjs asks EXPLAIN QUERY PLAN) */
 const few=own.length||work&&game||(work||game||engine)&&sort,all=where.length?' AND '+where.join(' AND '):'';
 /* a search reads the last answered posts and no others, whatever else is asked for. A spoiler is found by its work only: finding it by
    its words would say what it says */
 if(q)and("instr(lower(CASE WHEN spoiler=0 THEN title||char(10)||body||char(10) ELSE '' END||game_title),?)>0",q);
 const from=q?`(SELECT ${columns},game_key FROM forum_posts WHERE deleted=0 ORDER BY active_at DESC LIMIT ${FORUM.searched}) WHERE ${where.join(' AND ')}`:`forum_posts WHERE ${few?'+':''}deleted=0${all}`;
 const read=async()=>{
  const {results}=await env.DB.prepare(`SELECT ${columns} FROM ${from} ORDER BY ${order},id LIMIT ? OFFSET ?`).bind(...args,FORUM.page+1,page*FORUM.page).all();
  const rows=results.slice(0,FORUM.page).map(({body,...r})=>({...r,excerpt:clip(body,120),lead:lead(body)})),who=await people(env,ctx,rows.map(r=>r.author));
  return {rows,more:results.length>FORUM.page&&page<FORUM.pages-1,avatars:[...who.avatars],pids:[...who.pids]};
 };
 const list=q||own.length?await read():await cachedList(JSON.stringify([view.adult,game&&gameKey(game),engine.toLowerCase(),tag,work,sort,page]),read);
 const who={avatars:new Map(list.avatars),pids:new Map(list.pids)},hidden=await hiddenFor(env,me),rows=list.rows.filter(r=>!hidden(r)),marks=view.fresh?await marksOf(env,me,rows.map(r=>r.id),true):new Map();
 return ctx.json({ok:true,page,more:list.more,signedIn:!!me,...(view.fresh?{forum:2}:{}),...(view.fresh&&work?{following:await followsWork(env,me,work)}:{}),posts:rows.map(r=>({id:r.id,
  ...(view.fresh?{title:r.title,excerpt:r.excerpt,pictures:parseImages(r.images).length,...about(r),...reading(r,marks)}:{title:oldTitle(r,r.lead),excerpt:r.spoiler?HELD:r.excerpt,pictures:r.spoiler?0:parseImages(r.images).length}),
  tag:r.tag,game:r.game_title,engine:r.engine,replies:r.replies,created:r.created_at,active:r.active_at,author:author(r,who,me)}))});
}
/* GET /api/forum/:id — floors count every reply ever made, so a number stays what it was after a deletion */
export async function forumGet(request,env,ip,now,ctx,id,url){
 if(!ID.test(id))return ctx.fail('NOT_FOUND',404);
 const me=await viewer(request,env,now,ctx),view=viewOf(request,url);if(!await ctx.hit(env,'forum-get',ip,now.getTime()))return ctx.fail('RATE_LIMITED',429);
 const post=await env.DB.prepare('SELECT * FROM forum_posts WHERE id=? AND deleted=0').bind(id).first();if(!post||post.rating==='adult'&&!view.adult)return ctx.fail('NOT_FOUND',404);
 const {results}=await env.DB.prepare('SELECT * FROM forum_replies WHERE post_id=? ORDER BY created_at,id LIMIT ?').bind(id,FORUM.replies).all();
 const who=await people(env,ctx,[post.author,...results.map(r=>r.author)]),hidden=await hiddenFor(env,me),marks=view.fresh?await marksOf(env,me,[id]):new Map();
 const floors=new Map(results.map((r,i)=>[r.id,i+1])),named=new Map([post,...results.filter(r=>!r.deleted&&!hidden({author:r.author}))].map(r=>[r.id,r.name]));
 const textOf=r=>view.fresh||!r.spoiler?{body:r.body,images:parseImages(r.images)}:{body:HELD,images:[]};
 /* a reply that is not shown keeps its place: an old app calls it deleted, a new one is told why */
 const reply=r=>{
  const why=r.deleted?'deleted':r.rating==='adult'&&!view.adult?'adult':hidden({author:r.author})?'hidden':'';
  if(why)return {id:r.id,[view.fresh?why:'deleted']:true,created:r.created_at,...(view.fresh?{floor:floors.get(r.id)}:{})};
  return {id:r.id,...textOf(r),created:r.created_at,author:author(r,who,me),...(view.fresh?{floor:floors.get(r.id),replyTo:floors.has(r.reply_to)?{id:r.reply_to,floor:floors.get(r.reply_to)}:null,mention:named.has(r.mention)?{id:r.mention,name:named.get(r.mention)}:null,...reading(r,marks)}:{})};
 };
 return ctx.json({ok:true,signedIn:!!me,post:{id:post.id,title:view.fresh?post.title:oldTitle(post,lead(post.body)),...textOf(post),tag:post.tag,game:post.game_title,engine:post.engine,replies:post.replies,created:post.created_at,active:post.active_at,author:author(post,who,me),...(view.fresh?{...about(post),...reading(post,marks)}:{})},replies:results.map(reply)});
}
async function writeGuard(request,env,ip,now,ctx,kind){
 const {me,readOnly}=await account(request,env,now,ctx);if(!me)return {error:ctx.fail('UNAUTHORIZED',401)};
 if(!await ctx.hit(env,kind,me,now.getTime())||!await ctx.hit(env,'forum-ip',ip,now.getTime())||!await ctx.hit(env,'forum-day',me,now.getTime()))return {error:ctx.fail('RATE_LIMITED',429)};
 const body=await ctx.readJSON(request,24*1024);if(body.error)return {error:ctx.fail(body.error,body.error==='PAYLOAD_TOO_LARGE'?413:400)};
 return {me,readOnly,value:body.value};
}
/* what the AI reads as the writer's own words */
const wordsOf=v=>[v.title,v.body].filter(Boolean).join('\n\n');
/* POST /api/forum */
export async function forumPost(request,env,ip,now,ctx){
 const g=await writeGuard(request,env,ip,now,ctx,'forum-post');if(g.error)return g.error;
 const checked=validatePost(g.value);if(!checked.ok)return ctx.fail(checked.error);const v=checked.value;
 const verdict=await moderate(env,{text:wordsOf(v),quotes:v.quotes,adult:!!v.rating});if(!verdict.approved)return refuse(ctx,verdict);
 if(!await claimImages(env,g.me,v.images))return ctx.fail('INVALID_IMAGES');
 const id=newId(),t=sec(now),name=await nameOf(env,g.me);
 await env.DB.batch([env.DB.prepare('INSERT INTO forum_posts(id,author,name,title,body,tag,game_key,game_title,engine,replies,created_at,active_at,deleted,ip_hash,images,work_type,work_id,progress,spoiler,rating,quotes) VALUES(?,?,?,?,?,?,?,?,?,0,?,?,0,?,?,?,?,?,?,?,?)').bind(id,g.me,name,v.title,v.body,v.tag,v.gameKey,v.game,v.engine,t,t,ip,v.images.length?JSON.stringify(v.images):'',v.workType,v.workId,v.progress,v.spoiler,v.rating,v.quotes),...attach(env,v.images,id)]);
 await listChanged();
 return ctx.json({ok:true,id},201);
}
/* POST /api/forum/:id/replies */
export async function forumReply(request,env,ip,now,ctx,id){
 if(!ID.test(id))return ctx.fail('NOT_FOUND',404);
 const g=await writeGuard(request,env,ip,now,ctx,'forum-reply');if(g.error)return g.error;
 const checked=validateReply(g.value);if(!checked.ok)return ctx.fail(checked.error);const v=checked.value;
 const post=await env.DB.prepare('SELECT id,replies,author,rating FROM forum_posts WHERE id=? AND deleted=0').bind(id).first();if(!post)return ctx.fail('NOT_FOUND',404);
 if(post.replies>=FORUM.replies)return ctx.fail('THREAD_FULL',409);
 /* the floor answered and the person meant, both by an item of this very thread */
 const authors=new Map([[id,post.author]]),asked=[v.replyTo,v.mention].filter(x=>x&&x!==id);
 if(asked.length)for(const r of (await env.DB.prepare('SELECT id,author FROM forum_replies WHERE id IN (?,?) AND post_id=? AND deleted=0').bind(asked[0],asked.at(-1),id).all()).results)authors.set(r.id,r.author);
 if(v.replyTo&&(v.replyTo===id||!authors.has(v.replyTo)))return ctx.fail('INVALID_REPLY_TO');if(v.mention&&!authors.has(v.mention))return ctx.fail('INVALID_MENTION');
 /* a reply to an adult topic is adult too, also if the topic is unmarked later */
 const rating=post.rating||v.rating,verdict=await moderate(env,{text:v.body,quotes:v.quotes,adult:!!rating});if(!verdict.approved)return refuse(ctx,verdict);
 if(!await claimImages(env,g.me,v.images))return ctx.fail('INVALID_IMAGES');
 const rid=newId(),t=sec(now),pics=v.images;
 await env.DB.batch([env.DB.prepare('INSERT INTO forum_replies(id,post_id,author,name,body,created_at,deleted,ip_hash,images,reply_to,mention,quotes,spoiler,rating) VALUES(?,?,?,?,?,?,0,?,?,?,?,?,?,?)').bind(rid,id,g.me,await nameOf(env,g.me),v.body,t,ip,pics.length?JSON.stringify(pics):'',v.replyTo,v.mention,v.quotes,v.spoiler,rating),...attach(env,pics,rid),
  env.DB.prepare('UPDATE forum_posts SET replies=replies+1,active_at=? WHERE id=?').bind(t,id),
  ...noticesFor(env,{me:g.me,post:id,postAuthor:post.author,floorAuthor:authors.get(v.replyTo),mentioned:authors.get(v.mention),reply:rid,at:t})]);
 await listChanged();
 return ctx.json({ok:true,id:rid},201);
}
/* PATCH /api/forum/:id and /api/forum/:id/replies/:rid — the author, any of the fields they wrote except pictures, and for a reply
   whom it answers. What is sent is laid over what is stored and checked like a new post; the AI reads it again only when the words or
   the adult mark changed. The thread does not move up, and nobody is told again. */
const EDITABLE={post:['title','body','tag','game','engine','work','progress','spoiler','rating','quotes'],reply:['body','spoiler','rating','quotes']};
const COLUMNS={title:'title',body:'body',tag:'tag',game:'game_title',gameKey:'game_key',engine:'engine',workType:'work_type',workId:'work_id',progress:'progress',spoiler:'spoiler',rating:'rating',quotes:'quotes'};
export async function forumEdit(request,env,ip,now,ctx,id,rid=''){
 if(!ID.test(id)||(rid&&!ID.test(rid)))return ctx.fail('NOT_FOUND',404);
 const g=await writeGuard(request,env,ip,now,ctx,'forum-edit');if(g.error)return g.error;if(g.readOnly)return ctx.fail('READ_ONLY_SESSION',403);
 if(!g.value||typeof g.value!=='object'||Array.isArray(g.value))return ctx.fail('INVALID_BODY');
 const row=rid?await env.DB.prepare('SELECT r.*,p.rating post_rating FROM forum_replies r JOIN forum_posts p ON p.id=r.post_id AND p.deleted=0 WHERE r.id=? AND r.post_id=?').bind(rid,id).first():await env.DB.prepare('SELECT * FROM forum_posts WHERE id=?').bind(id).first();
 if(!row||row.deleted)return ctx.fail('NOT_FOUND',404);if(row.author!==g.me)return ctx.fail('FORBIDDEN',403);
 const stored={body:row.body,spoiler:!!row.spoiler,rating:row.rating||'all',quotes:parseQuotes(row.quotes),...(rid?{}:{title:row.title,tag:row.tag,game:row.game_title,engine:row.engine,...about(row)})};
 const sent=Object.fromEntries(EDITABLE[rid?'reply':'post'].filter(key=>g.value[key]!==undefined).map(key=>[key,g.value[key]]));
 const checked=(rid?validateReply:validatePost)({...stored,...sent});if(!checked.ok)return ctx.fail(checked.error);
 const v={...checked.value,rating:row.post_rating||checked.value.rating},changed=Object.keys(COLUMNS).filter(key=>key in v&&v[key]!==row[COLUMNS[key]]);
 if(!changed.length)return ctx.json({ok:true,id:rid||id,edited:row.edited_at});
 const touched=(...keys)=>keys.some(key=>changed.includes(key));
 const verdict=await moderate(env,{text:touched('title','body','rating')?wordsOf(v):'',quotes:touched('quotes','rating')?v.quotes:'',adult:!!v.rating});if(!verdict.approved)return refuse(ctx,verdict);
 /* it may have been deleted or hidden while the AI was reading: a removed text does not come back */
 const t=sec(now),done=await env.DB.prepare(`UPDATE ${rid?'forum_replies':'forum_posts'} SET ${changed.map(key=>COLUMNS[key]+'=?').join(',')},edited_at=? WHERE id=? AND deleted=0 RETURNING id`).bind(...changed.map(key=>v[key]),t,rid||id).first();
 if(!done)return ctx.fail('NOT_FOUND',404);
 await listChanged();
 return ctx.json({ok:true,id:rid||id,edited:t});
}
/* DELETE /api/forum/:id and /api/forum/:id/replies/:rid — the author, or the maintainer with the admin key */
const BLANK="body='',images='',quotes=''",BLANK_POST=BLANK+",title='',work_type='',work_id=NULL,progress=''";
/* 3 (hidden by reports) is not gone: its writer and the maintainer can still delete it */
const removed=row=>row.deleted===1||row.deleted===2;
export async function forumDelete(request,env,ip,now,ctx,id,rid=''){
 if(!ID.test(id)||(rid&&!ID.test(rid)))return ctx.fail('NOT_FOUND',404);
 const admin=isAdmin(request,env),me=admin?'':await viewer(request,env,now,ctx);
 if(!admin&&!me)return ctx.fail('UNAUTHORIZED',401);
 if(!admin&&!await ctx.hit(env,'forum-reply',me,now.getTime()))return ctx.fail('RATE_LIMITED',429);
 const flag=admin?2:1,settle=subject=>admin?[env.DB.prepare("UPDATE moderation_queue SET resolved_at=? WHERE kind='forum' AND subject=? AND resolved_at=0").bind(sec(now),subject)]:[];
 if(rid){
  const row=await env.DB.prepare('SELECT author,deleted FROM forum_replies WHERE id=? AND post_id=?').bind(rid,id).first();if(!row||removed(row))return ctx.fail('NOT_FOUND',404);
  if(!admin&&row.author!==me)return ctx.fail('FORBIDDEN',403);
  await dropImages(env,[rid]);
  await env.DB.batch([env.DB.prepare(`UPDATE forum_replies SET deleted=?,${BLANK} WHERE id=?`).bind(flag,rid),env.DB.prepare('UPDATE forum_posts SET replies=MAX(0,replies-1) WHERE id=?').bind(id),...settle(rid)]);
  await listChanged();
  return ctx.json({ok:true});
 }
 const row=await env.DB.prepare('SELECT author,deleted FROM forum_posts WHERE id=?').bind(id).first();if(!row||removed(row))return ctx.fail('NOT_FOUND',404);
 if(!admin&&row.author!==me)return ctx.fail('FORBIDDEN',403);
 const {results:gone}=await env.DB.prepare('SELECT id FROM forum_replies WHERE post_id=?').bind(id).all();await dropImages(env,[id,...gone.map(r=>r.id)]);
 await env.DB.batch([env.DB.prepare(`UPDATE forum_posts SET deleted=?,${BLANK_POST} WHERE id=?`).bind(flag,id),env.DB.prepare(`UPDATE forum_replies SET deleted=?,${BLANK} WHERE post_id=? AND deleted IN (0,3)`).bind(flag,id),...settle(id)]);
 await listChanged();
 return ctx.json({ok:true});
}
/* router entry: path starts with /api/forum */
export async function forumRoute(request,env,ip,now,ctx,path){
 const parts=path.split('/').slice(3),m=request.method;
 if(parts[0]==='images'){if(parts.length===1)return m==='POST'?forumImageUpload(request,env,ip,now,ctx):ctx.fail('METHOD_NOT_ALLOWED',405);if(parts.length===2)return m==='GET'?forumImageGet(request,env,ip,now,ctx,parts[1]):ctx.fail('METHOD_NOT_ALLOWED',405);return ctx.fail('NOT_FOUND',404);}
 if(parts[0]==='hides'&&parts.length===1)return hidesRoute(request,env,now,ctx,new URL(request.url));
 if(!parts.length)return m==='GET'?forumList(request,env,ip,now,ctx,new URL(request.url)):m==='POST'?forumPost(request,env,ip,now,ctx):ctx.fail('METHOD_NOT_ALLOWED',405);
 if(parts.length===1)return m==='GET'?forumGet(request,env,ip,now,ctx,parts[0],new URL(request.url)):m==='PATCH'?forumEdit(request,env,ip,now,ctx,parts[0]):m==='DELETE'?forumDelete(request,env,ip,now,ctx,parts[0]):ctx.fail('METHOD_NOT_ALLOWED',405);
 if(parts.length===2&&parts[1]==='replies')return m==='POST'?forumReply(request,env,ip,now,ctx,parts[0]):ctx.fail('METHOD_NOT_ALLOWED',405);
 if(parts.length===3&&parts[1]==='replies')return m==='PATCH'?forumEdit(request,env,ip,now,ctx,parts[0],parts[2]):m==='DELETE'?forumDelete(request,env,ip,now,ctx,parts[0],parts[2]):ctx.fail('METHOD_NOT_ALLOWED',405);
 /* /api/forum/:id[/replies/:rid]/marks/:kind and …/report */
 const rid=parts[1]==='replies'?parts[2]:'',rest=parts.slice(rid?3:1);
 if(ID.test(parts[0])&&(!rid||ID.test(rid))){
  if(rest[0]==='marks'&&rest.length===2)return m==='PUT'||m==='DELETE'?markEdit(request,env,now,ctx,parts[0],rid,rest[1]):ctx.fail('METHOD_NOT_ALLOWED',405);
  if(rest[0]==='report'&&rest.length===1)return m==='POST'?reportItem(request,env,now,ctx,parts[0],rid):ctx.fail('METHOD_NOT_ALLOWED',405);
 }
 return ctx.fail('NOT_FOUND',404);
}
/* removes everything an account wrote, marked, followed, hid or reported, and the name on what stays as a gap in a thread */
export function forumDeletes(env,hashes){return [...socialForumDeletes(env,hashes),...hashes.flatMap(h=>[env.DB.prepare(`UPDATE forum_posts SET deleted=1,name='',ip_hash='',game_key='',game_title='',${BLANK_POST} WHERE author=?`).bind(h),env.DB.prepare(`UPDATE forum_replies SET deleted=1,name='',ip_hash='',${BLANK} WHERE author=?`).bind(h),env.DB.prepare("UPDATE forum_images SET post_id='' ,created_at=0 WHERE author=?").bind(h)])];}
