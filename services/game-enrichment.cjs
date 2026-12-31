'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
/* E290 (user, 2026-11-10: 月姬 v1.4 / 月姬 v1.6 / 月姬PLUS+DISC had no cover): folder titles from Chinese releases carry
   release tags ([001229][TYPE-MOON]), version suffixes (v1.6) and Chinese forms of Japanese kanji (姬 for 姫). The search
   also tries the cleaned title, its Japanese spelling, and a program name that is itself a title (Tsukihime.exe, 月姫.exe). */
const JP_FORMS={'姬':'姫','樱':'桜','櫻':'桜','剑':'剣','劍':'剣','战':'戦','戰':'戦','乐':'楽','樂':'楽','圣':'聖','龙':'竜','龍':'竜','恶':'悪','惡':'悪','灵':'霊','靈':'霊','恋':'恋','戀':'恋','变':'変','變':'変','亚':'亜','亞':'亜','缘':'縁','緣':'縁','壳':'殻','殼':'殻','饰':'飾','实':'実','實':'実','学':'学','學':'学','国':'国','國':'国','经':'経','經':'経','县':'県','縣':'県','杀':'殺','狱':'獄','嘱':'嘱','囑':'嘱'};
const cleanTitle=t=>String(t||'').replace(/^\s*(?:[\[［【(（][^\]］】)）]{1,40}[\]］】)）]\s*)+/,'').replace(/\s*(?:[vV]er(?:sion)?\.?\s*|[vV])\d+(?:\.\d+)*[a-z]?\s*$/,'').replace(/\s*[\[［【(（](?:汉化|漢化|中文|简体|繁體|繁体|完全汉化)[^\]］】)）]*[\]］】)）]\s*$/,'').trim();
const jpForm=t=>Array.from(t,c=>JP_FORMS[c]||c).join('');
const GENERIC_EXE=/^(?:game|gamepro|start|launcher|play|main|setup|config|bgi|siglusengine.*|reallive|nscr.*|advhd|cs2|malie|lightvn|renpy|nw|krkr.*|tvp.*|system|app|run)$/i;
function candidates(game){const lib=game.original.library||{},exeName=path.win32.basename(game.row.executable).replace(/\.exe$/i,''),exe=exeName.toLowerCase();const precise={rance01:'ランス01 光をもとめて',rance02:'ランス02改 反逆の少女たち',rance03:'ランス03 リーザス陥落'};
 const raw=[precise[exe],game.row.title,...(lib.names||[]),game.original.media?.title].filter(Boolean).flatMap(t=>[t,...String(t).split(/\s+\/\s+/)]);
 const cleaned=raw.map(cleanTitle).filter(Boolean),spelled=cleaned.map(jpForm);
 const program=/^[A-Za-z][A-Za-z0-9 +'!-]{4,40}$/.test(exeName)&&!GENERIC_EXE.test(exeName)&&!/_(?:chs|cht|cn|sc|tc|en)$/i.test(exeName)||/[ぁ-ゖァ-ヺ一-鿿]/.test(exeName)&&exeName.length<=40&&!/設定|设置|設置|起動|启动|啟動|体験版|汉化|漢化|中文|補丁|补丁|パッチ|ツール|マニュアル|インスト/.test(exeName)?[exeName]:[];
 const {meaningless}=require('../core/own-title.cjs');
 return [...new Set([...spelled.filter((t,i)=>t!==cleaned[i]),...raw,...cleaned,...program])].filter(t=>!meaningless(t)&&(t=>t.length>2||t.length===2&&/[぀-鿿]/.test(t))(t)).slice(0,8);}
// Games under <Steam>\steamapps\common\<dir> carry their appid in steamapps\appmanifest_<id>.acf, even when the
// library found them through a plain folder scan. The appid is the most reliable key for VNDB and covers.
const {steamAppidFor}=require('../core/library.cjs');
// Exact title (case/width-insensitive, symbols kept) or "title + subtitle" first; symbol-stripped equality
// only for titles long enough not to collide ("eden*" must not become "Eden"). VNDB aliases count like other
// titles: a folder is often named by one (千恋万花 for 千恋＊万花). Up to four Latin letters are initials that many works share: as an
// alias they count only when the game's own title agrees (core/own-title.cjs), and a match that title speaks against does not count.
const plain=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
function pickVn(found,title,own=null,names=[]){
 const O=require('../core/own-title.cjs'),{beginsAnother,oneWord}=require('../core/library-title.cjs'),results=own?found.filter(v=>!O.contradicts(own,v,names)):found;
 const q=plain(title),loose=normalize(title),main=v=>[v.title,v.alttitle].filter(Boolean),all=v=>[...main(v),...(v.titles||[]).map(x=>x.title),...(v.aliases||[])].filter(Boolean);
 const short=q.length<=4&&oneWord(q);
 // append discs, fan discs, trials: only when nothing else fits
 const extra=v=>main(v).some(n=>/append|fan ?disc|ファンディスク|追加ディスク|特典|体験版|trial|demo|re:graphic/i.test(n));
 const prefix=n=>{const t=plain(n);return q.length>=3&&!beginsAnother(q,n)&&(t.startsWith(q+' ')||t.startsWith(q+':')||t.startsWith(q+' -')||t.startsWith(q+' －'));};
 /* one word that begins the names of several works (Umineko) says which series, not which work */
 const shared=oneWord(q)&&!q.includes(' ')&&results.filter(v=>!extra(v)&&main(v).some(n=>{const t=plain(n);return t.startsWith(q)&&!/^[a-z0-9]/.test(t.slice(q.length));})).length>1;
 const aliased=v=>all(v).some(n=>plain(n)===q)&&(!short||!!own&&O.confirms(own,v));
 return results.find(v=>main(v).some(n=>plain(n)===q))
  ||(shared?null:results.find(v=>!extra(v)&&main(v).some(prefix)))
  ||results.find(v=>!extra(v)&&aliased(v))
  ||results.find(aliased)
  ||(loose.length>=6?results.find(v=>all(v).some(n=>normalize(n)===loose)):null)||null;
}
async function json(fetcher,url,options={},timeoutMs=10000){const r=await fetcher(url,{...options,signal:AbortSignal.timeout(timeoutMs)});if(!r.ok)throw Error('METADATA_NETWORK');return r.json();}
const post=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
// A VNDB entry typed by the user: "v12345", "12345" or a vndb.org link. Empty clears it; anything else is refused.
function vndbIdFrom(value){const text=String(value??'').trim();if(!text)return '';const m=/^(?:https?:\/\/(?:www\.)?vndb\.org\/)?v?(\d{1,7})(?:[/?#].*)?$/i.exec(text);if(!m||!Number(m[1]))throw Error('INVALID_VNDB_ID');return 'v'+Number(m[1]);}
// VNDB presentation tags. Brief NVL Scenes describes a mixed presentation.
function layoutFromTags(tags){
 const ids=new Set((Array.isArray(tags)?tags:[]).filter(t=>!t?.lie&&t?.rating>=2).map(t=>t.id));
 if(ids.has('g355')||(ids.has('g32')&&ids.has('g43')))return 'mixed';
 if(ids.has('g32'))return 'adv';
 if(ids.has('g43'))return 'nvl';
 return 'unknown';
}
class GameEnrichment{
 constructor(root,emit=()=>{},fetcher=fetch,translate=null){
  this.root=root;this.emit=emit;this.abort=new AbortController();
  const {signal}=this.abort;
  this.fetch=(url,options={})=>{
   signal.throwIfAborted();
   return fetcher(url,{...options,signal:options.signal?AbortSignal.any([signal,options.signal]):signal});
  };
  this.network={fetcher:this.fetch,signal};
  this.running=new Map();this.byGame=new Map();this.queue=[];this.file=path.join(root,'data/config/game-reception.json');
  this.synopses=new(require('../core/library.cjs').Synopses)({config:path.join(root,'data/config')},{
   ...this.network,...(translate?{translate}:{}),
   bangumi:titles=>require('../core/bangumi.cjs').work(titles,this.network)
  });
 }
 stop(){this.closed=true;this.queue.length=0;this.abort.abort();return Promise.allSettled(this.running.values());}
 enqueue(ids,refresh=false){if(this.closed)return;this.refreshIds??=new Set();for(const id of ids){if(refresh)this.refreshIds.add(id);if(!this.queue.includes(id))this.queue.push(id);}if(!this.pumping)this.pump();}
 async pump(){
  // 主窗收到一次通知就重新取整个作品库。后台队列排空后一起通知，详情页独立发起的请求仍立即通知。
  this.pumping=true;
  const changed=new Set();
  try{
   while(!this.closed&&this.queue.length){
    const id=this.queue.shift(),refresh=!!this.refreshIds?.delete(id);
    try{await this.ensure(id,require('./store.cjs').publicPreferences(this.root).language,refresh,changed);}catch{}
   }
  }finally{
   this.pumping=false;
   if(!this.closed&&changed.size)this.emit('library-updated',changed.size===1?{id:[...changed][0]}:{ids:[...changed]});
  }
 }
 /* A forced refresh asked while a run for the game is still fetching (details opened, then the VNDB entry corrected in the
    edit dialog) runs again once that run ends: the run read the row before the edit, and joining it lost the correction. */
 ensure(id,locale='zh',refresh=false,changed){if(this.closed)return Promise.reject(Error('RUNTIME_STOPPED'));const key=id+':'+locale;
  if(this.running.has(key)){if(!refresh)return this.running.get(key);this.again??=new Map();let next=this.again.get(key);
   if(!next){next=this.running.get(key).catch(()=>{}).then(()=>{this.again.delete(key);return this.ensure(id,locale,true,changed);});this.again.set(key,next);}return next;}
  const previous=this.byGame.get(id);
  // All languages share the game's metadata and cover. Re-read them after an earlier language finishes.
  const run=()=>{if(this.closed)throw Error('RUNTIME_STOPPED');return this.run(id,locale,refresh,changed);};
  const job=(previous?previous.catch(()=>{}).then(run):run()).finally(()=>{
   this.running.delete(key);if(this.byGame.get(id)===job)this.byGame.delete(id);
  });
  this.running.set(key,job);this.byGame.set(id,job);return job;}
 async run(id,locale,refresh,changed){const store=require('./store.cjs');let db=store.openStore(this.root),game;try{const row=db.prepare('SELECT * FROM games WHERE id=? AND removed_at IS NULL').get(id);if(!row)throw Error('GAME_NOT_FOUND');game={row,original:JSON.parse(row.original||'{}')};}finally{db.close();}
  const updated=()=>changed?changed.add(id):this.emit('library-updated',{id});
  // A VNDB entry the user set (save_game) wins over every automatic match and is kept outside `library`, which each
  // library scan rewrites. When it differs from the last match, the cover and synopsis follow it like a correction.
  const key=await require('../core/auto-profile.cjs').exeKey(this.root,game.row.executable);
  const manualVnid=vndbIdFrom(game.original.vndbManual||'');
  const lib=game.original.library||{},knownAppid=String(lib.appid||'')||steamAppidFor(game.row.executable);
  const O=require('../core/own-title.cjs'),T=require('../core/library-title.cjs'),own=O.ownTitles(game.row.executable),given=T.fallbackNames(game.row.executable),stated=[...own.engine,...own.program].slice(0,3);
  let vn=null,appid=knownAppid,cover='',rejected=false;let titles=[...new Set([...candidates(game),...stated])];const previousVnid=String(lib.vndbId||'');
  let vndbSteamAppid=appid&&lib.vndbSteamAppid===appid?appid:null;
  const seedVnid=manualVnid?'':require('./library-profile.cjs').seedVndb(this.root,game.row,game.original,key);
  let vnid=manualVnid||(vndbSteamAppid&&previousVnid)||seedVnid||(!appid?previousVnid:'');
  const coverPresent=!!store.imageData(this.root,'covers',game.row.cover);
  const cache=store.readJSON(this.file),savedCache=cache[id];
  const savedVn=savedCache?.matchedVnid??savedCache?.vndb?.url?.split('/').pop();
  const cached=(!appid&&!manualVnid&&!seedVnid)||(vnid&&savedVn===vnid)?savedCache:undefined;
  /* 2026-12-19 (owner: the fans spun on every start) a game with no cover is fetched again only when the last run found a
     work to take one from (coverKey); one that matched nothing waited for no cover and ran every request again on each
     startup and library pass */
  if(!refresh&&Array.isArray(cached?.reviews?.[locale])&&Date.now()-cached.at<86400000&&(coverPresent||!cached.coverKey)){
   await this.synopses.get({mediaId:game.row.legacy_id??id,titles,vndbId:vnid,appid,lang:locale});
   if(this.closed)throw Error('RUNTIME_STOPPED');
   if(this.retitle(id,{key,vnid}))updated();
   return this.result(id,locale,cached);
  }
  // A Steam appid identifies the exact VNDB entry; it also corrects an earlier wrong title match.
  if(!manualVnid&&/^\d+$/.test(appid))try{const r=await json(this.fetch,'https://api.vndb.org/kana/release',post({filters:['extlink','=',['steam',Number(appid)]],fields:'vns.id',results:5}));const id=r.results?.flatMap(x=>x.vns||[])[0]?.id;vnid=id||seedVnid;vndbSteamAppid=id?appid:null;}catch{}
  if(manualVnid)vndbSteamAppid=null;
  if(refresh&&!manualVnid&&!seedVnid&&!/^\d+$/.test(appid)&&vnid===previousVnid)vnid='';
  const layoutKnown=require('./presentation.cjs').known(this.root,key,game.row,lib,vnid);
  /* the work's library facts (brand, tags, length, languages) ride on the same request; services/game-metadata.cjs keeps them */
  const tagFields=','+require('./game-metadata.cjs').FIELDS;
  const byId=async v=>{const r=await json(this.fetch,'https://api.vndb.org/kana/vn',post({filters:['id','=',v.startsWith('v')?v:'v'+v],fields:'title,alttitle,titles.title,aliases,image.url,rating,votecount,extlinks.url'+tagFields}));return r.results?.[0];};
  try{if(/^v?\d+$/.test(vnid))vn=await byId(vnid);
   /* an earlier automatic match the game's own title speaks against is taken back, with the names it left here */
   if(vn&&!manualVnid&&!seedVnid&&!steamAppidFor(game.row.executable)&&lib.source!=='steam'&&O.contradicts(own,vn,given)){rejected=true;vn=null;vnid='';appid='';vndbSteamAppid=null;/* a Steam id here came from that work's store link */
    titles=[...new Set([...candidates({row:{...game.row,title:path.win32.basename(path.win32.dirname(game.row.executable))},original:{}}),...stated])];}
   if(!vn&&!vnid&&!appid)for(const title of titles){const r=await json(this.fetch,'https://api.vndb.org/kana/vn',post({filters:['search','=',title],fields:'title,alttitle,titles.title,aliases,image.url,rating,votecount,extlinks.url'+tagFields,results:8,sort:'searchrank'}));vn=pickVn(r.results||[],title,own,given);if(vn)break;}
   /* a refresh searched without looking at the recorded match: the same question for it */
   if(refresh&&!rejected&&!manualVnid&&!appid&&previousVnid&&vn?.id!==previousVnid){const before=vnid===previousVnid?null:await byId(previousVnid);if(before)rejected=O.contradicts(own,before,given);}
  }catch{}
  // A failed title recheck leaves the recorded non-Steam match in place. The synopsis cache uses that same identity.
  if(!vn&&!appid&&!vnid&&!rejected)vnid=previousVnid;
  if(vn){vnid=vn.id;cover=vn.image?.url||'';const steam=(vn.extlinks||[]).map(x=>x.url).find(u=>/^https:\/\/store\.steampowered\.com\/app\/\d+/.test(u));if(steam&&!appid)appid=/\/app\/(\d+)/.exec(steam)[1];}
  if(vnid&&!appid)try{const r=await json(this.fetch,'https://api.vndb.org/kana/release',post({filters:['vn','=', ['id','=',vnid]],fields:'extlinks.url',results:20}));const steam=(r.results||[]).flatMap(v=>v.extlinks||[]).map(v=>v.url).find(u=>/^https:\/\/store\.steampowered\.com\/app\/\d+/.test(u));if(steam)appid=/\/app\/(\d+)/.exec(steam)[1];}catch{}
  // VNDB linked this work to the store page, including when we found the work by its folder title.
  if(!knownAppid&&appid&&!manualVnid)vndbSteamAppid=appid;
  let steamScore=null,reviews=[],critic=null,steamCover='';
  if(/^\d+$/.test(appid))try{const language={zh:'schinese',ja:'japanese',en:'english'}[locale]||'all';const data=await json(this.fetch,`https://store.steampowered.com/appreviews/${appid}?json=1&filter=all&language=${language}&purchase_type=all&num_per_page=3`);const summary=await json(this.fetch,`https://store.steampowered.com/appreviews/${appid}?json=1&filter=all&language=all&purchase_type=all&num_per_page=0`);const total=summary.query_summary?.total_reviews||0,positive=summary.query_summary?.total_positive||0;steamScore={positive,total,percent:total?Math.round(positive/total*100):null,url:`https://store.steampowered.com/app/${appid}/#app_reviews_hash`,language};
   let items=data.reviews||[];if(!items.length&&language!=='english'){const fallback=await json(this.fetch,`https://store.steampowered.com/appreviews/${appid}?json=1&filter=all&language=english&purchase_type=all&num_per_page=3`);items=fallback.reviews||[];}
   reviews=items.slice(0,3).map(r=>({text:String(r.review||'').replace(/<[^>]*>|\[[^\]]+\]/g,'').split(/\s+/).slice(0,25).join(' ').slice(0,/schinese|japanese/.test(r.language||'')?40:180),helpful:Number(r.votes_up)||0,positive:!!r.voted_up,url:`https://steamcommunity.com/profiles/${String(r.author?.steamid||'').replace(/\D/g,'')}/recommended/${appid}/`,language:r.language||language}));steamCover=`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900.jpg`;
  }catch{}
  for(const review of reviews)if(review.text&&review.language!==({zh:'schinese',ja:'japanese',en:'english'}[locale])){const translated=await require('../core/library.cjs').machine(review.text,locale,'auto',this.network);if(translated)review.translatedText=translated;}
  // A corrected match (new VNDB id, or a Steam appid that differs from what the cover came from) replaces the old cover.
  // A cover the user picked (game_cover) is never replaced.
  const corrected=!!previousVnid&&vnid.replace(/^v/,'')!==previousVnid.replace(/^v/,''),coverKey=/^\d+$/.test(appid)?'steam:'+appid:(vnid?'vndb:'+vnid:''),replaceCover=!game.original.coverCustom&&!!coverKey&&(corrected||(!!cached?.coverKey&&cached.coverKey!==coverKey));
  // The Steam capsule comes first. Newer Steam apps keep it under a hashed folder and the plain path answers 404,
  // so the VNDB cover is tried next.
  let file='';if(!coverPresent||replaceCover){const folder=path.dirname(game.row.executable);for(const name of game.row.executable?['cover.jpg','cover.png','folder.jpg','jacket.jpg','封面.jpg','封面.png']:[]){const p=path.join(folder,name);try{const src=require('./assets.cjs').preview(p);file=this.saveCover(id,src);if(file)break;}catch{}}for(const url of [steamCover,cover]){if(file||!url)continue;try{const r=await this.fetch(url,{signal:AbortSignal.timeout(12000)});if(r.ok){const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length<=12*1024*1024){const ext=bytes[0]===255&&bytes[1]===216?'jpeg':bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'png':'';if(ext)file=this.saveCover(id,`data:image/${ext};base64,`+bytes.toString('base64'));}}}catch{}}}
  /* the library's work ids for the 合集, judged a slice at a time before the write below (series.cjs gameWorks) */
  const known=await require('./series.cjs').gameWorks(this.root);
  if(this.closed)throw Error('RUNTIME_STOPPED');db=store.openStore(this.root);try{const current=db.prepare('SELECT original FROM games WHERE id=?').get(id);if(!current)throw Error('GAME_NOT_FOUND');const original=JSON.parse(current.original||'{}');if(rejected){this.forget(db,id,original,own);if(!original.coverCustom){game.row.cover='';db.prepare("UPDATE games SET cover='' WHERE id=?").run(id);}}if(vn)require('./game-metadata.cjs').save(db,vn);original.library={...original.library,vndbId:vnid||(appid||rejected?null:original.library?.vndbId),appid:appid||(rejected?null:original.library?.appid),...(appid?{vndbSteamAppid}:{}),...(vn?{...(key&&!layoutKnown&&Array.isArray(vn.tags)?{presentation:{key,vnid:vn.id,mode:layoutFromTags(vn.tags)}}:{}),names:[...new Set([...(rejected?[]:original.library?.names||[]),vn.title,vn.alttitle,...(vn.titles||[]).map(t=>t.title)].filter(Boolean))],release_date:vn.released,developer:(vn.developers||[]).map(d=>d.name).join(' / ')}:{})};db.prepare("UPDATE games SET original=?,cover=CASE WHEN cover='' OR cover=? THEN ? ELSE cover END WHERE id=?").run(JSON.stringify(original),coverPresent&&!(replaceCover&&file)?'__keep__':game.row.cover,file||game.row.cover,id);
   if(vn?.released&&/^\d{4}-\d{2}-\d{2}$/.test(vn.released))db.prepare("UPDATE series_memberships SET released_on=? WHERE game_id=? AND released_on='' AND release_order IS NULL").run(vn.released,id);
   require('./series.cjs').autoGroup(db,this.root,known);
  }finally{db.close();}
  this.retitle(id,{key,vnid,vn});
  await this.synopses.get({mediaId:game.row.legacy_id??id,titles,vndbId:vnid,appid,lang:locale,refresh:refresh||corrected,rejectLegacy:corrected||!!manualVnid&&previousVnid!==vnid});
  if(this.closed)throw Error('RUNTIME_STOPPED');const value={...cached,matchedVnid:vnid,coverKey:coverKey||cached?.coverKey,at:Date.now(),vndb:vn?{rating:Number.isFinite(vn.rating)?vn.rating/10:null,votes:vn.votecount||0,url:`https://vndb.org/${vnid}`}:(corrected?null:cached?.vndb||null),steam:steamScore||cached?.steam||null,critic,reviews:{...cached?.reviews,[locale]:reviews.length?reviews:cached?.reviews?.[locale]||[]}};
  delete value.synopses;delete value.synopsisPolicy;
  // Preserve other games completed while this network request was in flight.
  const latest=store.readJSON(this.file);latest[id]=value;fs.mkdirSync(path.dirname(this.file),{recursive:true});fs.writeFileSync(this.file+'.tmp',JSON.stringify(latest));fs.renameSync(this.file+'.tmp',this.file);
  /* a background run tells the library only when it changed what it shows: one that found the same as last time asked
     every window to load the whole library again for nothing. A refresh someone asked for is always shown */
  const saved=(v=>JSON.stringify({...v,at:0,synopses:undefined,synopsisPolicy:undefined}));
  db=store.openStore(this.root);let now;try{now=db.prepare('SELECT title,cover,original FROM games WHERE id=?').get(id);}finally{db.close();}
  if(refresh||!now||now.title!==game.row.title||now.cover!==game.row.cover||now.original!==game.row.original||saved(value)!==saved(savedCache))updated();
  return this.result(id,locale,value);
 }
 /* what a match that was taken back left on the game: its names, dates and title. The title is then the game's own, or the folder's. */
 forget(db,id,original,own){
  const T=require('../core/library-title.cjs'),row=db.prepare('SELECT title,executable FROM games WHERE id=?').get(id),lib={...original.library},wrong=new Set([original.vndbTitle,...(lib.names||[])].filter(Boolean));
  for(const k of ['names','release_date','developer','presentation'])delete lib[k];original.library=lib;delete original.vndbTitle;
  if(Array.isArray(original.titleAliases))original.titleAliases=original.titleAliases.filter(t=>!wrong.has(t));
  if(T.sourceOf(row.title,row.executable,original)==='user'&&!(!original.titleSource&&wrong.has(row.title)))return;
  const title=own.engine[0]||path.win32.basename(path.win32.dirname(row.executable));original.titleSource=own.engine[0]?'own':'folder';
  db.prepare('UPDATE games SET title=? WHERE id=?').run(title,id);
 }
 /* the library title follows the work once the seed match or the VNDB match is known (core/library-title.cjs): a folder or
    program name, or a scan's name, becomes the work's name; a name the user typed stays. VNDB's name is remembered in
    original.vndbTitle, so a run that answers from the cache still has it. true when the title changed */
 retitle(id,{key='',vnid='',vn=null}={}){const T=require('../core/library-title.cjs'),db=require('./store.cjs').openStore(this.root);try{
  const row=db.prepare('SELECT title,executable,original FROM games WHERE id=?').get(id);if(!row)return false;
  const original=JSON.parse(row.original||'{}'),lib=original.library||{},named=T.vndbTitle(vn);
  if(named)original.vndbTitle=named;
  const seed=T.seedTitle({executable:row.executable,title:row.title,engine:lib.engine,exeSha256:key,vndb:vnid||lib.vndbId||''});
  const work=T.workTitle({seed,vn:original.vndbTitle?{title:original.vndbTitle}:null}),O=require('../core/own-title.cjs');
  const up=T.upgrade({title:row.title,executable:row.executable,original},work||O.better(O.ownTitles(row.executable),row.title),work?'work':'own');
  if(up){db.prepare('UPDATE games SET title=?,original=? WHERE id=?').run(up.title,JSON.stringify(up.original),id);return true;}
  if(named)db.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify(original),id);
  return false;}catch{return false;}finally{db.close();}}
 saveCover(id,src){const m=/^data:image\/(png|jpeg);base64,(.+)$/s.exec(src);if(!m)return '';const file='enriched-'+crypto.createHash('sha256').update(id).digest('hex').slice(0,16)+(m[1]==='png'?'.png':'.jpg'),folder=path.join(this.root,'data/assets/covers');fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,file),Buffer.from(m[2],'base64'));return file;}
 result(id,locale,value){const db=require('./store.cjs').openStore(this.root);try{const result=require('./game-detail.cjs').detail(db,this.root,id,locale);result.reception={vndb:value.vndb,steam:value.steam,critic:value.critic,reviews:value.reviews?.[locale]||[],at:value.at};return result;}finally{db.close();}}
}
/* 2026-11-27 MeguLit-Adapter (tools/megulit-adapter/identify.cjs): the work and its releases from VNDB, one owner for VNDB queries.
   vndbReleases({titles, appid, vnid}, fetcher, {timeoutMs}) -> {vnid, how:'given'|'steam'|'title', title, zh:'<Chinese title>',
   releases:[{rid, title, engine, langs, patch, official, released, platforms, ext:{steam, dlsite, dmm}}]} | null. A title match counts only
   through pickVn (the library's rules); nothing is guessed. Network errors and timeouts throw, so the caller can ask a person */
async function vndbReleases({titles=[],appid='',vnid=''}={},fetcher=globalThis.fetch,{timeoutMs=8000}={}){
 let id=/^v?\d+$/.test(String(vnid||''))?(String(vnid).startsWith('v')?String(vnid):'v'+vnid):'',how=id?'given':'';let vn=null;
 const VN_FIELDS='title,alttitle,titles.title,titles.lang,aliases';
 if(!id&&/^\d+$/.test(String(appid||''))){const r=await json(fetcher,'https://api.vndb.org/kana/release',post({filters:['extlink','=',['steam',Number(appid)]],fields:'vns.id',results:5}),timeoutMs);id=r.results?.flatMap(x=>x.vns||[])[0]?.id||'';if(id)how='steam';}
 if(!id)for(const t of titles){const r=await json(fetcher,'https://api.vndb.org/kana/vn',post({filters:['search','=',t],fields:VN_FIELDS,results:8,sort:'searchrank'}),timeoutMs);vn=pickVn(r.results||[],t);if(vn){id=vn.id;how='title';break;}}
 if(!id)return null;
 if(!vn){const r=await json(fetcher,'https://api.vndb.org/kana/vn',post({filters:['id','=',id],fields:VN_FIELDS}),timeoutMs);vn=r.results?.[0]||null;}
 const r=await json(fetcher,'https://api.vndb.org/kana/release',post({filters:['vn','=',['id','=',id]],fields:'title,engine,languages.lang,patch,official,released,platforms,extlinks.url',results:100}),timeoutMs);
 const ext=urls=>{const u=(urls||[]).map(x=>x.url||'');return {steam:(/store\.steampowered\.com\/app\/(\d+)/.exec(u.find(x=>/steampowered/.test(x))||'')||[])[1]||'',dlsite:u.find(x=>/dlsite\.com/.test(x))||'',dmm:u.find(x=>/dmm\.(co\.jp|com)/.test(x))||''};};
 const releases=(r.results||[]).map(x=>({rid:x.id,title:x.title||'',engine:x.engine||'',langs:(x.languages||[]).map(l=>l.lang),patch:!!x.patch,official:!!x.official,released:x.released||'',platforms:x.platforms||[],ext:ext(x.extlinks)}));
 const zh=(vn?.titles||[]).find(t=>/^zh/.test(t.lang||''))?.title||'';
 /* ja: the original title (alttitle is VNDB's original-script title; a Japanese entry in titles otherwise) */
 const ja=vn?.alttitle||(vn?.titles||[]).find(t=>t.lang==='ja')?.title||'';
 return {vnid:id,how,title:vn?.title||'',ja,zh,releases};}
/* the name the add dialog fills in for a picked program (bridge game_title_lookup): the seed's work name when this copy matches a
   seed, else VNDB's original-script name for the folder or program name, else the title the game states, else the folder name.
   -> {title, source:'seed'|'vndb'|'own'|'folder'} */
async function lookupTitle(root,executable,fetcher=globalThis.fetch,{timeoutMs=6000}={}){
 const T=require('../core/library-title.cjs'),folder=(String(executable).split(/[\\/]+/).filter(Boolean).at(-2)||'').trim();
 let fallback={title:folder,source:'folder'};
 if(!path.isAbsolute(executable)||!/\.exe$/i.test(executable)||!fs.statSync(executable,{throwIfNoEntry:false})?.isFile())return fallback;
 const O=require('../core/own-title.cjs'),own=O.ownTitles(executable),given=T.fallbackNames(executable);
 if(O.better(own,folder))fallback={title:O.better(own,folder),source:'own'};
 const key=await require('../core/auto-profile.cjs').exeKey(root,executable);
 const seed=T.seedTitle({executable,title:folder,exeSha256:key});if(seed)return {title:seed,source:'seed'};
 try{for(const title of new Set([...candidates({row:{executable,title:folder},original:{}}).slice(0,3),...own.engine,...own.program].slice(0,5))){
  const r=await json(fetcher,'https://api.vndb.org/kana/vn',post({filters:['search','=',title],fields:'title,alttitle,titles.title,aliases',results:8,sort:'searchrank'}),timeoutMs);
  const vn=pickVn(r.results||[],title,own,given);if(vn&&T.vndbTitle(vn))return {title:T.vndbTitle(vn),source:'vndb'};}}catch{}
 return fallback;}
module.exports={lookupTitle,layoutFromTags,GameEnrichment,candidates,steamAppidFor,pickVn,vndbIdFrom,cleanTitle,jpForm,vndbReleases};
