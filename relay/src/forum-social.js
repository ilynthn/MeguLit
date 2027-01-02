// SPDX-License-Identifier: GPL-3.0-or-later
/* 交流, everything around a post (migration 0050_forum_social.sql): likes, 学到了 and saves, followed works, notices, hidden posts and
   people, reports. Posts and replies themselves are in forum.js, which uses the helpers at the top of this file.
   - Every endpoint here needs a signed-in account; a website session (scope read) may only read.
   - Accounts never leave the relay: a person is named by one of their posts or replies.
   - Nothing is written twice: pressing again, following again or reporting again writes no row.
   ctx carries the worker helpers (json, fail, readJSON, hit, sha256, authenticate, avatarsFor). */
import {REPORT_KINDS,cleanReportReason} from './validate.js';
import {inParts} from './community.js';

export const ID=/^[0-9a-f]{16}$/,WORK_ID=/^(?:v[1-9]\d{0,6}|b[1-9]\d{0,7})$/;
export const sec=now=>Math.floor(now.getTime()/1000);
export const SOCIAL={follows:500,hides:500,notices:30,noticeDays:60,unread:99};
const MARKS=['like','learned','save'],COUNTED={like:'likes',learned:'learned'};
const KINDS=[...REPORT_KINDS,'spoiler','adult'];

/* ---- who is asking, and with which app ------------------------------------------------------------------------- */
export async function viewer(request,env,now,ctx){return (await account(request,env,now,ctx)).me;}
export async function account(request,env,now,ctx){const auth=await ctx.authenticate(request,env,now).catch(()=>null);return auth?{me:await ctx.sha256('account:'+auth.account.id),readOnly:auth.session?.scope==='read'}:{me:'',readOnly:false};}
/* An app that knows spoilers and adult topics sends x-megulit-forum: 2, and adult=1 while 显示成人向 is on. Without the header it
   would show any text it is given, so it gets neither. */
export function viewOf(request,url){const fresh=Number(request.headers.get('x-megulit-forum'))>=2;return {fresh,adult:fresh&&url.searchParams.get('adult')==='1'};}
/* → {me} or {error: the answer}; `kind` is the rate limit of the action */
async function writer(request,env,now,ctx,kind){
 const {me,readOnly}=await account(request,env,now,ctx);if(!me)return {error:ctx.fail('UNAUTHORIZED',401)};
 if(readOnly)return {error:ctx.fail('READ_ONLY_SESSION',403)};
 return await ctx.hit(env,kind,me,now.getTime())?{me}:{error:ctx.fail('RATE_LIMITED',429)};
}
export async function people(env,ctx,hashes){
 const list=[...new Set(hashes)],pids=new Map();if(!list.length)return {avatars:new Map(),pids};
 for(const part of inParts(list))for(const r of (await env.DB.prepare(`SELECT id_hash,pid FROM profiles WHERE public=1 AND hidden=0 AND id_hash IN (${part.map(()=>'?').join(',')})`).bind(...part).all()).results)pids.set(r.id_hash,r.pid);
 return {avatars:await ctx.avatarsFor(env,list),pids};
}
export const author=(row,who,me)=>({name:row.name,avatar:who.avatars.get(row.author)||null,pid:who.pids.get(row.author)||null,mine:!!me&&row.author===me});
export const clip=(body,n)=>{const t=[...body.replace(/\s+/g,' ')];return t.length>n?t.slice(0,n).join('')+'…':t.join('');};

/* ---- the 60 s list cache (Cache API, one per Cloudflare location; absent in tests and on workers.dev) ------------- */
const CACHE='https://megulit-relay.internal/forum/';
const keep=(cache,key,text,seconds)=>cache.put(CACHE+key,new Response(text,{headers:{'content-type':'application/json','cache-control':'max-age='+seconds}})).catch(()=>{});
/* every stored list carries the current turn in its key. A write starts a new turn, so its writer sees it at once; elsewhere
   the lists are at most 60 s old. The turn outlives every list stored before it. */
export async function cachedList(key,make){
 const cache=globalThis.caches?.default;if(!cache)return make();
 const turn=await cache.match(CACHE+'turn').then(r=>r?.text()).catch(()=>'')||'0',full='list?'+turn+'&'+key;
 const stored=await cache.match(CACHE+full).then(r=>r?.json()).catch(()=>null);if(stored)return stored;
 const value=await make();await keep(cache,full,JSON.stringify(value),60);return value;
}
export async function listChanged(){const cache=globalThis.caches?.default;if(cache)await keep(cache,'turn',crypto.randomUUID(),120);}

/* the post or reply an address names, while it is visible */
async function target(env,id,rid){
 const row=rid?await env.DB.prepare('SELECT r.id,r.post_id,r.author,r.deleted FROM forum_replies r JOIN forum_posts p ON p.id=r.post_id AND p.deleted=0 WHERE r.id=? AND r.post_id=?').bind(rid,id).first()
  :await env.DB.prepare('SELECT id,id post_id,author,deleted FROM forum_posts WHERE id=?').bind(id).first();
 return row&&!row.deleted?{...row,table:rid?'forum_replies':'forum_posts'}:null;
}

/* ---- likes, 学到了, saves ----------------------------------------------------------------------------------------- */
/* PUT / DELETE /api/forum/:id/marks/:kind and /api/forum/:id/replies/:rid/marks/:kind */
export async function markEdit(request,env,now,ctx,id,rid,kind){
 if(!MARKS.includes(kind))return ctx.fail('NOT_FOUND',404);
 const w=await writer(request,env,now,ctx,'forum-mark');if(w.error)return w.error;
 const row=await target(env,id,rid);if(!row)return ctx.fail('NOT_FOUND',404);
 const on=request.method==='PUT',key=[w.me,row.post_id,row.id,kind],marked='EXISTS (SELECT 1 FROM forum_marks WHERE account=? AND post_id=? AND target=? AND kind=?)',column=COUNTED[kind];
 /* the count moves only when the mark does: both in one transaction, the count first, while it can still see whether there was one */
 await env.DB.batch([
  ...(column?[env.DB.prepare(`UPDATE ${row.table} SET ${column}=${on?column+'+1':`MAX(0,${column}-1)`} WHERE id=? AND ${on?'NOT ':''}${marked}`).bind(row.id,...key)]:[]),
  on?env.DB.prepare('INSERT INTO forum_marks(account,post_id,target,kind,created_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING').bind(...key,sec(now))
   :env.DB.prepare('DELETE FROM forum_marks WHERE account=? AND post_id=? AND target=? AND kind=?').bind(...key)]);
 const counts=await env.DB.prepare(`SELECT likes,learned FROM ${row.table} WHERE id=?`).bind(row.id).first();
 return ctx.json({ok:true,kind,on,likes:counts?.likes||0,learned:counts?.learned||0});
}
/* what the reader marked: Map target → {like,learned,save} */
export async function marksOf(env,me,posts,ownOnly=false){
 const marks=new Map();if(!me||!posts.length)return marks;
 const {results}=await env.DB.prepare(`SELECT target,kind FROM forum_marks WHERE account=? AND post_id IN (${posts.map(()=>'?').join(',')})${ownOnly?' AND target=post_id':''}`).bind(me,...posts).all();
 for(const r of results)marks.set(r.target,{...marks.get(r.target),[r.kind]:true});
 return marks;
}
export const markState=(marks,id)=>{const m=marks.get(id)||{};return {like:!!m.like,learned:!!m.learned,save:!!m.save};};

/* ---- followed works ----------------------------------------------------------------------------------------------- */
/* PUT / DELETE /api/works/:id/follow */
export async function workFollow(request,env,now,ctx,id){
 if(!WORK_ID.test(id))return ctx.fail('NOT_FOUND',404);
 if(!['PUT','DELETE'].includes(request.method))return ctx.fail('METHOD_NOT_ALLOWED',405);
 const w=await writer(request,env,now,ctx,'forum-mark');if(w.error)return w.error;
 if(request.method==='DELETE'){await env.DB.prepare('DELETE FROM work_follows WHERE account=? AND work_id=?').bind(w.me,id).run();return ctx.json({ok:true,following:false});}
 if(!await followsWork(env,w.me,id)){
  if((await env.DB.prepare('SELECT COUNT(*) n FROM work_follows WHERE account=?').bind(w.me).first())?.n>=SOCIAL.follows)return ctx.fail('TOO_MANY_FOLLOWS',409);
  await env.DB.prepare('INSERT INTO work_follows(account,work_id,created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING').bind(w.me,id,sec(now)).run();
 }
 return ctx.json({ok:true,following:true});
}
export const followsWork=async(env,me,id)=>!!me&&!!await env.DB.prepare('SELECT 1 FROM work_follows WHERE account=? AND work_id=?').bind(me,id).first();

/* ---- hidden posts and people ---------------------------------------------------------------------------------------- */
/* PUT / DELETE /api/forum/hides?post=<id> or ?person=<a post or reply of theirs>; GET lists them, so they can be shown again */
export async function hidesRoute(request,env,now,ctx,url){
 if(request.method==='GET'){
  const {me}=await account(request,env,now,ctx);if(!me)return ctx.fail('UNAUTHORIZED',401);
  if(!await ctx.hit(env,'forum-get',me,now.getTime()))return ctx.fail('RATE_LIMITED',429);
  const {results}=await env.DB.prepare("SELECT h.kind,h.via id,h.created_at,h.target,p.title,u.name FROM forum_hides h LEFT JOIN forum_posts p ON h.kind='post' AND p.id=h.target LEFT JOIN leaderboard_users u ON h.kind='person' AND u.id_hash=h.target WHERE h.account=? ORDER BY h.created_at DESC").bind(me).all();
  return ctx.json({ok:true,hides:results.map(r=>({kind:r.kind,id:r.id,created:r.created_at,name:r.kind==='post'?r.title||'':r.name||'#'+r.target.slice(0,4)}))});
 }
 if(!['PUT','DELETE'].includes(request.method))return ctx.fail('METHOD_NOT_ALLOWED',405);
 const kind=url.searchParams.has('person')?'person':'post',id=url.searchParams.get(kind)||'';if(!ID.test(id))return ctx.fail('INVALID_QUERY');
 const w=await writer(request,env,now,ctx,'forum-mark');if(w.error)return w.error;
 /* the post someone was hidden from may be gone by the time they are shown again: via finds the row without it */
 const gone=()=>env.DB.prepare('DELETE FROM forum_hides WHERE account=? AND kind=? AND (via=? OR target=COALESCE((SELECT author FROM forum_posts WHERE id=?),(SELECT author FROM forum_replies WHERE id=?)))').bind(w.me,kind,id,id,id).run();
 if(request.method==='DELETE'){await gone();return ctx.json({ok:true,hidden:false});}
 const row=await env.DB.prepare(kind==='post'?'SELECT author FROM forum_posts WHERE id=? AND deleted=0':'SELECT author FROM forum_posts WHERE id=?1 AND deleted=0 UNION ALL SELECT author FROM forum_replies WHERE id=?1 AND deleted=0').bind(id).first();
 if(!row)return ctx.fail('NOT_FOUND',404);if(kind==='person'&&row.author===w.me)return ctx.fail('CANNOT_HIDE_SELF');
 if((await env.DB.prepare('SELECT COUNT(*) n FROM forum_hides WHERE account=?').bind(w.me).first())?.n>=SOCIAL.hides)return ctx.fail('TOO_MANY_HIDES',409);
 await env.DB.prepare('INSERT INTO forum_hides(account,kind,target,via,created_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING').bind(w.me,kind,kind==='post'?id:row.author,id,sec(now)).run();
 return ctx.json({ok:true,hidden:true});
}
/* → a test for rows with id and author */
export async function hiddenFor(env,me){
 if(!me)return ()=>false;
 const {results}=await env.DB.prepare('SELECT target FROM forum_hides WHERE account=?').bind(me).all(),set=new Set(results.map(r=>r.target));
 return row=>set.has(row.id)||set.has(row.author);
}

/* ---- notices -------------------------------------------------------------------------------------------------------- */
/* Statements for a new reply: one notice per person, the closest reason (mention, then floor, then post). Not to the writer, and not to
   someone who hid the writer. Likes give no notice: each would be two more rows written on every press. */
export function noticesFor(env,{me,post,postAuthor,floorAuthor,mentioned,reply,at}){
 const reasons=new Map([[postAuthor,'reply'],[floorAuthor,'floor'],[mentioned,'mention']]);
 return [...reasons].filter(([to])=>to&&to!==me).map(([to,kind])=>env.DB.prepare("INSERT INTO notices(account,created_at,reply_id,post_id,kind,actor) SELECT ?1,?2,?3,?4,?5,?6 WHERE NOT EXISTS (SELECT 1 FROM forum_hides WHERE account=?1 AND kind='person' AND target=?6)").bind(to,at,reply,post,kind,me));
}
/* hiding someone or a post takes back what they already sent; showing them again brings it back */
const shown=(kind,target)=>` AND NOT EXISTS (SELECT 1 FROM forum_hides h WHERE h.account=n.account AND h.kind='${kind}' AND h.target=n.${target})`;
const NOTICES="FROM notices n JOIN forum_replies r ON r.id=n.reply_id AND r.deleted=0 JOIN forum_posts p ON p.id=n.post_id AND p.deleted=0 WHERE n.account=? AND n.created_at>?"+shown('person','actor')+shown('post','post_id');
const allAges=view=>view.adult?'':" AND r.rating='' AND p.rating=''";
/* GET /api/notices?page=&adult=1 ; ?count=1 answers only the number, which is what an app asks for now and then */
export async function noticesGet(request,env,now,ctx,url){
 const {me}=await account(request,env,now,ctx);if(!me)return ctx.fail('UNAUTHORIZED',401);
 if(!await ctx.hit(env,'forum-get',me,now.getTime()))return ctx.fail('RATE_LIMITED',429);
 const view=viewOf(request,url),since=sec(now)-SOCIAL.noticeDays*86400;
 const unread=(await env.DB.prepare(`SELECT COUNT(*) n FROM (SELECT 1 ${NOTICES} AND n.read_at=0${allAges(view)} LIMIT ${SOCIAL.unread})`).bind(me,since).first())?.n||0;
 if(url.searchParams.get('count')==='1')return ctx.json({ok:true,unread});
 const page=Math.max(0,Math.min(50,Number.parseInt(url.searchParams.get('page')||'0',10)||0));
 const {results}=await env.DB.prepare(`SELECT n.reply_id id,n.kind,n.actor author,n.created_at,n.read_at,r.name,r.body,r.spoiler,p.id post,p.title,p.body lead,p.spoiler covered ${NOTICES}${allAges(view)} ORDER BY n.created_at DESC,n.reply_id LIMIT ? OFFSET ?`).bind(me,since,SOCIAL.notices+1,page*SOCIAL.notices).all();
 const rows=results.slice(0,SOCIAL.notices),who=await people(env,ctx,rows.map(r=>r.author));
 return ctx.json({ok:true,page,more:results.length>SOCIAL.notices,unread,notices:rows.map(r=>({id:r.id,kind:r.kind,created:r.created_at,read:!!r.read_at,author:author(r,who,me),
  /* a spoiler is named, never quoted; a reply to one talks about it too */
  reply:{spoiler:!!(r.spoiler||r.covered),excerpt:r.spoiler||r.covered?'':clip(r.body,120)},post:{id:r.post,title:r.title,excerpt:r.title||r.covered?'':clip(r.lead,60)}}))});
}
/* POST /api/notices/read {ids?} : those, or all of them */
export async function noticesRead(request,env,now,ctx){
 const w=await writer(request,env,now,ctx,'forum-mark');if(w.error)return w.error;
 const body=await ctx.readJSON(request,4*1024);if(body.error)return ctx.fail(body.error,body.error==='PAYLOAD_TOO_LARGE'?413:400);
 const ids=body.value?.ids;if(ids!==undefined&&(!Array.isArray(ids)||ids.length>50||!ids.every(id=>ID.test(String(id)))))return ctx.fail('INVALID_BODY');
 if(!ids||ids.length)await env.DB.prepare(`UPDATE notices SET read_at=? WHERE account=? AND read_at=0${ids?` AND reply_id IN (${ids.map(()=>'?').join(',')})`:''}`).bind(sec(now),w.me,...(ids||[])).run();
 return ctx.json({ok:true});
}
/* cron, once a day */
export async function cleanupNotices(env,now=new Date()){await env.DB.prepare('DELETE FROM notices WHERE created_at<=?').bind(sec(now)-SOCIAL.noticeDays*86400).run();}

/* ---- reports --------------------------------------------------------------------------------------------------------- */
/* POST /api/forum/:id/report and /api/forum/:id/replies/:rid/report {kind, reason?}. One per person and item, never changed afterwards.
   At REPORT_THRESHOLD (3) different people it is hidden (deleted=3, the text is kept) and waits in moderation_queue;
   README has the commands that show it again or remove it. */
export async function reportItem(request,env,now,ctx,id,rid){
 const {me,readOnly}=await account(request,env,now,ctx);if(!me)return ctx.fail('UNAUTHORIZED',401);if(readOnly)return ctx.fail('READ_ONLY_SESSION',403);
 const body=await ctx.readJSON(request,4*1024);if(body.error)return ctx.fail(body.error,body.error==='PAYLOAD_TOO_LARGE'?413:400);
 const kind=String(body.value?.kind||'');if(!KINDS.includes(kind))return ctx.fail('INVALID_KIND');
 const reason=cleanReportReason(body.value?.reason);if(!reason.ok)return ctx.fail(reason.error);
 const row=await target(env,id,rid);if(!row)return ctx.fail('NOT_FOUND',404);if(row.author===me)return ctx.fail('CANNOT_REPORT_SELF');
 if(await env.DB.prepare('SELECT 1 FROM forum_reports WHERE target=? AND reporter=?').bind(row.id,me).first())return ctx.json({ok:true,already:true});
 if(!await ctx.hit(env,'forum-report',me,now.getTime()))return ctx.fail('RATE_LIMITED',429);
 const t=sec(now),enough=Math.max(1,Math.min(100,Number(env.REPORT_THRESHOLD)||3));
 await env.DB.batch([
  env.DB.prepare('INSERT INTO forum_reports(target,reporter,kind,reason,created_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING').bind(row.id,me,kind,reason.reason,t),
  /* the queue row first: it is written only by the report that is about to hide the item */
  env.DB.prepare(`INSERT INTO moderation_queue(kind,subject,reason,created_at,resolved_at) SELECT 'forum',?1,(SELECT group_concat(kind,', ') FROM forum_reports WHERE target=?1 AND settled=0),?2,0 WHERE (SELECT COUNT(*) FROM forum_reports WHERE target=?1 AND settled=0)>=?3 AND EXISTS (SELECT 1 FROM ${row.table} WHERE id=?1 AND deleted=0)`).bind(row.id,t,enough),
  env.DB.prepare(`UPDATE ${row.table} SET deleted=3 WHERE id=?1 AND deleted=0 AND (SELECT COUNT(*) FROM forum_reports WHERE target=?1 AND settled=0)>=?2`).bind(row.id,enough)]);
 await listChanged();
 return ctx.json({ok:true});
}

/* ---- account deletion -------------------------------------------------------------------------------------------------- */
/* Statements that remove everything above for these accounts; other people's counts go down with the marks. */
export function socialForumDeletes(env,hashes){
 const mine=`IN (${hashes.map(()=>'?').join(',')})`,run=(sql,times=1)=>env.DB.prepare(sql).bind(...Array(times).fill(hashes).flat());
 const less=(column,kind,table,post)=>`${column}=MAX(0,${column}-(SELECT COUNT(*) FROM forum_marks m WHERE m.account ${mine} AND m.post_id=${table}.${post} AND m.target=${table}.id AND m.kind='${kind}'))`;
 return [...[['forum_posts','id','='],['forum_replies','post_id','<>']].map(([table,post,same])=>run(`UPDATE ${table} SET ${less('likes','like',table,post)},${less('learned','learned',table,post)} WHERE id IN (SELECT target FROM forum_marks WHERE account ${mine} AND target${same}post_id AND kind<>'save')`,3)),
  run(`DELETE FROM forum_marks WHERE account ${mine}`),run(`DELETE FROM work_follows WHERE account ${mine}`),
  run(`DELETE FROM notices WHERE account ${mine} OR actor ${mine}`,2),run(`DELETE FROM forum_hides WHERE account ${mine} OR target ${mine}`,2),
  run(`DELETE FROM forum_reports WHERE reporter ${mine} OR target IN (SELECT id FROM forum_posts WHERE author ${mine} UNION ALL SELECT id FROM forum_replies WHERE author ${mine})`,3)];
}
