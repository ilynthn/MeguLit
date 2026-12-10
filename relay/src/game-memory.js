// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-10 (owner: 游戏档案少花 token，全网每部游戏只补一次) shared game profiles: what players' models filled in comes in to a
   review queue; the one document per game we checked and signed offline (tools/sign-game-memory.cjs) goes out. The relay holds no
   signing key and the app checks every signature (services/game-memory-share.cjs), so a breach of the relay can hand out nothing
   the app accepts. The document's shape: core/game-memory-share.cjs (the same file the app runs). Tables: migrations/0046.

   Public (the app):
     POST /api/game-memory/submit   {version:1,key,characters,terms}   202; cleaned to the shared fields, one row per game and reporter
     GET  /api/game-memory?key=      {schema:'megulit.game-memory-feed',version:1,key,doc}   404 when there is none
   Ours (Authorization: Bearer ADAPTER_ADMIN_TOKEN), used by tools/sign-game-memory.cjs:
     GET  /api/game-memory/pending   {items:[{key,rev,submissions:[{id,at,characters,terms}]}]}   games waiting, oldest first; rev = the
                                     signed revision there is now (0 for none)
     POST /api/game-memory/signed    {doc}   a signed document with a higher rev than the current one; clears that game's queue
     POST /api/game-memory/reject    {key}   clears that game's queue */
import share from '../../core/game-memory-share.cjs';
export const MEMORY_LIMITS={body:share.LIMITS.body,signed:share.LIMITS.body+4096,pending:50,perKey:5};
const sec=now=>Math.floor(now.getTime()/1000);
function same(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
const ours=(request,env)=>!!env.ADAPTER_ADMIN_TOKEN&&same(request.headers.get('authorization')||'','Bearer '+env.ADAPTER_ADMIN_TOKEN);

async function submit(request,env,ip,now,{json,fail,hit,readJSON}){
 if(!await hit(env,'memory-submit',ip,now.getTime()))return fail('RATE_LIMITED',429);
 const body=await readJSON(request,MEMORY_LIMITS.body);if(body.error)return fail(body.error,body.error==='PAYLOAD_TOO_LARGE'?413:400);
 const v=body.value;if(v?.version!==1)return fail('INVALID_SUBMISSION');
 const s=share.submission(v.key,v);if(!s)return fail('INVALID_SUBMISSION');
 await env.DB.prepare('INSERT INTO game_memory_submissions(game_key,reporter,body,created_at) VALUES(?,?,?,?) ON CONFLICT(game_key,reporter) DO UPDATE SET body=excluded.body,created_at=excluded.created_at')
  .bind(s.key,ip,JSON.stringify({characters:s.characters,terms:s.terms}),sec(now)).run();
 return json({ok:true},202);
}
async function feed(env,url,{json,fail}){
 const key=url.searchParams.get('key')||'';if(!share.KEY.test(key))return fail('INVALID_KEY');
 const row=await env.DB.prepare('SELECT body FROM game_memory_signed WHERE game_key=?').bind(key).first();if(!row)return fail('NOT_FOUND',404);
 let doc;try{doc=JSON.parse(row.body);}catch{return fail('NOT_FOUND',404);}
 return json({schema:'megulit.game-memory-feed',version:1,key,doc},200,{'cache-control':'public, max-age=3600'});
}
async function pending(env,{json}){
 const keys=(await env.DB.prepare('SELECT game_key,MIN(created_at) AS first FROM game_memory_submissions GROUP BY game_key ORDER BY first LIMIT ?').bind(MEMORY_LIMITS.pending).all()).results||[];
 const items=[];
 for(const {game_key:key} of keys){
  const rows=(await env.DB.prepare('SELECT id,body,created_at FROM game_memory_submissions WHERE game_key=? ORDER BY created_at DESC LIMIT ?').bind(key,MEMORY_LIMITS.perKey).all()).results||[];
  const rev=(await env.DB.prepare('SELECT rev FROM game_memory_signed WHERE game_key=?').bind(key).first())?.rev||0;
  items.push({key,rev,submissions:rows.map(r=>{let b={};try{b=JSON.parse(r.body);}catch{}return {id:r.id,at:r.created_at,characters:b.characters||[],terms:b.terms||[]};})});
 }
 return json({items});
}
async function signed(request,env,now,{json,fail,readJSON}){
 const body=await readJSON(request,MEMORY_LIMITS.signed);if(body.error)return fail(body.error,body.error==='PAYLOAD_TOO_LARGE'?413:400);
 const doc=body.value?.doc,v=share.validate(doc);if(!v.ok)return fail('INVALID_DOCUMENT_'+v.error,422);if(!share.signed(doc))return fail('UNSIGNED',422);
 const old=(await env.DB.prepare('SELECT rev FROM game_memory_signed WHERE game_key=?').bind(doc.key).first())?.rev||0;if(doc.rev<=old)return fail('STALE_REV',409);
 await env.DB.prepare('INSERT INTO game_memory_signed(game_key,rev,body,updated_at) VALUES(?,?,?,?) ON CONFLICT(game_key) DO UPDATE SET rev=excluded.rev,body=excluded.body,updated_at=excluded.updated_at')
  .bind(doc.key,doc.rev,JSON.stringify(doc),sec(now)).run();
 await env.DB.prepare('DELETE FROM game_memory_submissions WHERE game_key=?').bind(doc.key).run();
 return json({ok:true,key:doc.key,rev:doc.rev});
}
async function reject(request,env,{json,fail,readJSON}){
 const body=await readJSON(request,1024);const key=body.value?.key;if(!share.KEY.test(String(key||'')))return fail('INVALID_KEY');
 await env.DB.prepare('DELETE FROM game_memory_submissions WHERE game_key=?').bind(key).run();return json({ok:true});
}
export async function memoryRoute(request,env,ip,now,url,path,tools){
 const {fail,hit}=tools;
 if(path==='/api/game-memory'&&request.method==='GET')return await hit(env,'daily',ip,now.getTime())?feed(env,url,tools):fail('RATE_LIMITED',429);
 if(path==='/api/game-memory/submit'&&request.method==='POST')return submit(request,env,ip,now,tools);
 if(!['/api/game-memory/pending','/api/game-memory/signed','/api/game-memory/reject'].includes(path))return null;
 if(!ours(request,env))return fail('UNAUTHORIZED',401);
 if(path==='/api/game-memory/pending'&&request.method==='GET')return pending(env,tools);
 if(path==='/api/game-memory/signed'&&request.method==='POST')return signed(request,env,now,tools);
 if(path==='/api/game-memory/reject'&&request.method==='POST')return reject(request,env,tools);
 return null;
}
