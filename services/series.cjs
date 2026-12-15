'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
/* 2026-12-14 (CI of #2299) loaded once: autoGroup asks for it for every game in one synchronous transaction, and each require()
   looked for the module's package.json on disk again, which on a busy runner held the service for seconds at the end of a scan */
let recognitionModule=null;
const recognition=()=>recognitionModule??=require('../core/series-recognition.cjs');
const now=()=>Date.now(),modes=new Set(['story','release','name','recent','custom']);
function text(value,max=200){if(typeof value!=='string'||value.trim().length>max||/[\x00-\x08]/.test(value))throw Error('SERIES_INVALID');return value.trim();}
function transaction(db,fn){db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}}
function seriesRow(db,id){const row=db.prepare('SELECT * FROM series WHERE id=?').get(String(id));if(!row)throw Error('SERIES_NOT_FOUND');return row;}
function gameRows(db,ids){if(!Array.isArray(ids)||!ids.length||ids.length>5000)throw Error('SERIES_INVALID');const unique=[...new Set(ids.map(String))];return unique.map(id=>{
 const g=db.prepare('SELECT * FROM games WHERE id=? AND removed_at IS NULL').get(id);if(!g)throw Error('GAME_NOT_FOUND');return g;});}
function insertSeries(db,value){const name=text(value.name);if(!name)throw Error('SERIES_INVALID');const id='series-'+crypto.randomUUID(),t=now();db.prepare('INSERT INTO series(id,name,original_name,aliases,developer,recognition_key,source,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,
 name,value.originalName||'',JSON.stringify(value.aliases||[]),value.developer||'',value.key||null,value.source||'manual',t,t);return id;}
function assign(db,id,ids,source='manual',evidence=''){seriesRow(db,id);const games=gameRows(db,ids);let order=db.prepare('SELECT COALESCE(MAX(custom_order),0) n FROM series_memberships WHERE series_id=?').get(id).n;
 for(const game of games){const old=db.prepare('SELECT * FROM series_memberships WHERE game_id=?').get(game.id);if(source==='automatic'&&(old||db.prepare('SELECT blocked FROM series_overrides WHERE game_id=?').get(game.id)?.blocked))continue;
 if(old?.series_id===id){if(source==='manual')db.prepare("UPDATE series_memberships SET source='manual' WHERE game_id=?").run(game.id);continue;}db.prepare('INSERT INTO series_memberships(game_id,series_id,custom_order,source,evidence) VALUES(?,?,?,?,?) ON CONFLICT(game_id) DO UPDATE SET series_id=excluded.series_id,custom_order=excluded.custom_order,source=excluded.source,evidence=excluded.evidence,story_order=NULL,release_order=NULL').run(game.id,
 id,++order,source,evidence);if(source==='manual')db.prepare('DELETE FROM series_overrides WHERE game_id=?').run(game.id);db.prepare('DELETE FROM series_suggestions WHERE game_id=?').run(game.id);
 }db.prepare('UPDATE series SET updated_at=? WHERE id=?').run(now(),id);return {id};}
/* known: the library's work ids judged beforehand, a slice at a time (gameWorks) */
function autoGroup(db,root,known=null){const enabled=require('./store.cjs').readJSON(path.join(root,'data/config/library.json')).autoSeries!==false;if(!enabled)return {assigned:0,
 suggested:0};return transaction(db,()=>{let assigned=0,suggested=0;db.exec('DELETE FROM series_suggestions');
 const series=db.prepare('SELECT * FROM series').all();for(const game of db.prepare('SELECT * FROM games WHERE removed_at IS NULL').all()){
 if(db.prepare('SELECT game_id FROM series_memberships WHERE game_id=?').get(game.id)||db.prepare('SELECT blocked FROM series_overrides WHERE game_id=?').get(game.id)?.blocked)continue;
 const candidates=recognition().recognize(game,series);for(const c of candidates){if(db.prepare('SELECT 1 FROM series_ignored WHERE game_id=? AND series_key=?').get(game.id,
 c.key))continue;if(c.confidence>=.95){let row=series.find(s=>s.recognition_key===c.key||s.id===c.seriesId);if(!row&&c.rule){const aliases=c.rule.aliases.map(recognition().normalized),
 matches=series.filter(s=>[s.name,...JSON.parse(s.aliases)].some(a=>aliases.includes(recognition().normalized(a))));if(matches.length===1){row=matches[0];if(!row.recognition_key){
 db.prepare('UPDATE series SET recognition_key=? WHERE id=?').run(c.key,row.id);row.recognition_key=c.key;}}else if(matches.length>1){db.prepare('INSERT OR REPLACE INTO series_suggestions VALUES(?,?,?,?)').run(game.id,
 c.key,c.evidence,.7);suggested++;continue;}}if(!row){const id=insertSeries(db,{...c.rule,source:'automatic'});row=seriesRow(db,id);series.push(row);}assign(db,
 row.id,[game.id],'automatic',c.evidence);assigned++;break;}db.prepare('INSERT OR REPLACE INTO series_suggestions VALUES(?,?,?,?)').run(game.id,c.key,c.evidence,
 c.confidence);suggested++;}}
 /* 2026-12-12 works VNDB links as one series (前作・续作・FD) become one 合集 (services/series-relations.cjs) */
 assigned+=require('./series-relations.cjs').group(db,root,known);return {assigned,suggested};});}
/* the work ids for autoGroup, judged with the service free between slices (series-relations.cjs workIds); null when 合集 are not made
   automatically. db: a connection to read the games with, else one of its own */
async function gameWorks(root,db=null){
 if(require('./store.cjs').readJSON(path.join(root,'data/config/library.json')).autoSeries===false)return null;
 const own=!db;db??=require('./store.cjs').openStore(root);
 try{return await require('./series-relations.cjs').workIds(db,root);}finally{if(own)db.close();}
}
function coverData(root,file){if(!file||path.basename(file)!==file)return '';try{const source=path.join(root,'data/assets/series',file);return require('./assets.cjs').preview(source);
 }catch{return '';}}
/* the work a member belongs to (its installs are versions of one work) and the language of its text: the page shows one entry
   per work and says which versions it has */
function memberFacts(root,m){let original={};try{original=JSON.parse(m.original||'{}');}catch{}
 let work='';try{work=require('./game-metadata.cjs').workId(root,{id:m.game_id,title:m.title,executable:m.executable,source:m.game_source,original:m.original},original)||'';}catch{}
 if(!work&&/^vndb:v\d+$/.test(m.evidence||''))work=m.evidence.slice(5);
 const zh=/中文|漢化|汉化/.test(m.edition||'')||require('../core/library.cjs').isTranslated(m.executable||'');
 return {work:work||'game:'+m.game_id,language:zh?'zh':'ja'};}
function snapshot(db,root){const memberships=db.prepare('SELECT m.*,g.title,g.executable,g.original,g.source game_source FROM series_memberships m JOIN games g ON g.id=m.game_id WHERE g.removed_at IS NULL AND g.hidden_at IS NULL').all().map(m=>({...m,...memberFacts(root,m)}));
 return {series:db.prepare('SELECT * FROM series ORDER BY created_at,id').all().map(s=>{const own=memberships.filter(m=>m.series_id===s.id),works=new Set(own.map(m=>m.work)).size;
 /* kind: 'versions' = the installs of one work (Steam, retail, Chinese build); 'series' = two or more works */
 return {id:s.id,name:s.name,originalName:s.original_name,aliases:JSON.parse(s.aliases),
 developer:s.developer,cover:coverData(root,s.cover),sortMode:s.sort_mode,source:s.source,recognitionKey:s.recognition_key,count:own.length,works,kind:works<=1&&own.length>1?'versions':'series',nameLocked:!!s.name_locked};}),
 memberships:memberships.map(m=>({gameId:m.game_id,seriesId:m.series_id,storyOrder:m.story_order,releaseOrder:m.release_order,releasedOn:m.released_on,edition:m.edition,
 customOrder:m.custom_order,source:m.source,work:m.work,language:m.language})),suggestions:db.prepare('SELECT s.* FROM series_suggestions s JOIN games g ON g.id=s.game_id WHERE g.removed_at IS NULL AND g.hidden_at IS NULL AND NOT EXISTS(SELECT 1 FROM series_memberships m WHERE m.game_id=s.game_id)').all().map(s=>({
 gameId:s.game_id,key:s.series_key,evidence:s.evidence,confidence:s.confidence,name:recognition().catalog.find(c=>c.key===s.series_key)?.name||db.prepare('SELECT name FROM series WHERE id=?').get(s.series_key)?.name||s.series_key}))};
 }
function handle(db,root,r){if(r.action==='series_state')return snapshot(db,root);
 if(r.action==='series_cover'){const row=seriesRow(db,r.id),src=require('./assets.cjs').preview(r.path),match=/^data:image\/(png|jpeg|webp|gif|bmp);base64,(.+)$/s.exec(src);
  if(!match)throw Error('INVALID_IMAGE');const bytes=Buffer.from(match[2],'base64'),file=row.id+'-'+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,
  12)+'.'+(match[1]==='jpeg'?'jpg':match[1]),folder=path.join(root,'data/assets/series');fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,
  file),bytes);db.prepare('UPDATE series SET cover=?,updated_at=? WHERE id=?').run(file,now(),row.id);return {id:row.id};}
 return transaction(db,()=>{
  if(r.action==='series_create'){const games=gameRows(db,r.gameIds),id=insertSeries(db,{name:r.name});assign(db,id,games.map(g=>g.id));return {id};}
  if(r.action==='series_assign')return assign(db,String(r.id),r.gameIds);
  if(r.action==='series_remove'){seriesRow(db,r.id);const games=gameRows(db,r.gameIds);for(const game of games){const removed=db.prepare('DELETE FROM series_memberships WHERE game_id=? AND series_id=?').run(game.id,
   String(r.id));if(removed.changes)db.prepare('INSERT OR REPLACE INTO series_overrides VALUES(?,1)').run(game.id);}return {id:r.id};}
  if(r.action==='series_dissolve'){const row=seriesRow(db,r.id);for(const m of db.prepare('SELECT game_id FROM series_memberships WHERE series_id=?').all(r.id))db.prepare('INSERT OR REPLACE INTO series_overrides VALUES(?,1)').run(m.game_id);
   db.prepare('DELETE FROM series_suggestions WHERE series_key IN(?,?)').run(row.id,row.recognition_key);
   db.prepare('DELETE FROM series WHERE id=?').run(r.id);return {dissolved:r.id};}
  if(r.action==='series_update'){seriesRow(db,r.id);const v=r.values||{},allowed={name:'name',originalName:'original_name',developer:'developer',aliases:'aliases',
   sortMode:'sort_mode'};for(const [key,value]of Object.entries(v)){if(!allowed[key])throw Error('SERIES_INVALID');let clean=key==='aliases'?JSON.stringify(Array.isArray(value)?value.map(x=>text(x)):[]):text(value);
   if(key==='name'&&!clean||key==='sortMode'&&!modes.has(clean))throw Error('SERIES_INVALID');db.prepare('UPDATE series SET '+allowed[key]+'=?,updated_at=? WHERE id=?').run(clean,
   now(),r.id);
   /* a name the user gave is theirs: automatic naming (series-relations.cjs, library-dedupe.cjs) no longer replaces it */
   if(key==='name')db.prepare('UPDATE series SET name_locked=1 WHERE id=?').run(r.id);}return {id:r.id};}
  if(r.action==='series_order'){seriesRow(db,r.id);const rows=db.prepare('SELECT m.game_id FROM series_memberships m JOIN games g ON g.id=m.game_id WHERE m.series_id=? AND g.removed_at IS NULL AND g.hidden_at IS NULL').all(r.id),
   ids=r.gameIds;if(!Array.isArray(ids)||ids.length!==rows.length||new Set(ids).size!==ids.length||ids.some(id=>!rows.some(m=>m.game_id===id)))throw Error('SERIES_STALE_ORDER');
   ids.forEach((id,i)=>db.prepare('UPDATE series_memberships SET custom_order=? WHERE game_id=? AND series_id=?').run(i+1,id,r.id));db.prepare("UPDATE series SET sort_mode='custom',updated_at=? WHERE id=?").run(now(),
   r.id);return {id:r.id};}
  if(r.action==='series_member_update'){const member=db.prepare('SELECT * FROM series_memberships WHERE series_id=? AND game_id=?').get(r.id,r.gameId);if(!member)throw Error('SERIES_NOT_FOUND');
   for(const [key,value]of Object.entries(r.values||{})){const col={storyOrder:'story_order',releaseOrder:'release_order',releasedOn:'released_on',edition:'edition'}[key];
   if(!col)throw Error('SERIES_INVALID');let clean=value;if(/Order$/.test(key)){if(value!==null&&(!Number.isFinite(value)||Math.abs(value)>100000))throw Error('SERIES_INVALID');
   }else{clean=text(value,100);if(key==='releasedOn'&&clean&&(!/^\d{4}-\d{2}-\d{2}$/.test(clean)||!Number.isFinite(Date.parse(clean+'T00:00:00Z'))||new Date(clean+'T00:00:00Z').toISOString().slice(0,
   10)!==clean))throw Error('SERIES_INVALID');}db.prepare('UPDATE series_memberships SET '+col+'=? WHERE series_id=? AND game_id=?').run(clean,r.id,r.gameId);}return {
   id:r.id};}
  if(r.action==='series_suggestion'){const c=db.prepare('SELECT * FROM series_suggestions WHERE game_id=? AND series_key=?').get(r.gameId,r.key);if(!c)throw Error('SERIES_NOT_FOUND');
   if(r.accept){let row=db.prepare('SELECT * FROM series WHERE recognition_key=? OR id=?').get(r.key,r.key);if(!row){const rule=recognition().catalog.find(c=>c.key===r.key);
   if(!rule)throw Error('SERIES_NOT_FOUND');row=seriesRow(db,insertSeries(db,{...rule,source:'manual'}));}assign(db,row.id,[r.gameId]);}else{db.prepare('INSERT OR REPLACE INTO series_ignored VALUES(?,?)').run(r.gameId,
   r.key);db.prepare('DELETE FROM series_suggestions WHERE game_id=? AND series_key=?').run(r.gameId,r.key);}return {saved:true};}
  throw Error('UNKNOWN_SERIES_ACTION');
 });}
module.exports={handle,snapshot,autoGroup,gameWorks};
