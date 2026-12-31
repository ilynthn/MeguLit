// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 developer panel of the Seed catalog (web/seed-catalog.js): a short introduction and links for one developer.
   The introduction is VNDB's own description of the producer (public API), cut to 2-3 sentences, VNDB markup removed, with the
   source named by the page. The links: the VNDB producer page, the official website and the Japanese Wikipedia page when VNDB lists
   them, and the developer's Moegirlpedia page (zh.moegirl.org.cn, CC BY-NC-SA) when core/moegirl.cjs finds one (2026-12-06: no search link
   when there is no page, owner: 没有的不让点). Links are opened by the service from
   this cached answer, never from an address the page hands over (open(root,pid,kind)). Only the producer id goes to VNDB.
   Kept in data/config/seed-producers.json: found 30 days, a miss 7 days, a failed ask not repeated for 10 minutes. */
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const {publicUrl}=require('./seed-logo.cjs');
const PID=/^p\d{1,7}$/,DAY=864e5,FRESH=30*DAY,MISS=7*DAY,RETRY=10*6e4,TIMEOUT=8000,MAX_INTRO=360;
const cacheFile=root=>path.join(root,'data','config','seed-producers.json');
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function readCache(root){try{const v=JSON.parse(fs.readFileSync(cacheFile(root),'utf8'));return plain(v)?{p:plain(v.p)?v.p:{},failedAt:Number.isFinite(v.failedAt)?v.failedAt:0}:{p:{},failedAt:0};}catch{return {p:{},failedAt:0};}}
function writeCache(root,v){const f=cacheFile(root),tmp=f+'.'+process.pid+'.tmp';fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(tmp,JSON.stringify(v));fs.renameSync(tmp,f);}
/* VNDB text markup -> plain text: [From ...] source lines and [spoiler] blocks go, [url=..]text[/url] keeps its text, then 2-3 sentences */
function intro(raw){let t=String(raw||'');
 t=t.replace(/\[From\s+\[url=[^\]]*\][^\]]*\[\/url\]\][^\n]*/gi,'').replace(/\[From[^\]]*\]/gi,'').replace(/\[spoiler\][\s\S]*?\[\/spoiler\]/gi,'')
  .replace(/\[url=[^\]]*\]([^\[]*)\[\/url\]/gi,'$1').replace(/\[\/?(?:b|i|u|s|raw|quote|code)\]/gi,'').replace(/\[[^\]]{0,40}\]/g,'');
 const paras=t.split(/\n\s*\n/).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean);if(!paras.length)return '';
 const sentences=(paras[0]+' '+(paras[1]||'')).match(/[^.!?。！？]+[.!?。！？]+["'”’)」』]*|[^.!?。！？]+$/g)||[paras[0]];
 let out='';for(const s of sentences){const next=(out?out+' ':'')+s.trim();if(out&&(next.length>MAX_INTRO||out.split(/(?<=[.!?。！？])/).length>=3))break;out=next;}
 return out.length>MAX_INTRO?out.slice(0,MAX_INTRO).replace(/\s+\S*$/,'')+'…':out;}
function build(pid,x){
 const links=[{kind:'vndb',url:'https://vndb.org/'+pid}];
 const ext=(Array.isArray(x.extlinks)?x.extlinks:[]).filter(l=>plain(l)&&typeof l.url==='string');
 const site=ext.find(l=>l.name==='website'),ja=ext.find(l=>l.name==='jawiki');
 if(site&&publicUrl(site.url))links.push({kind:'site',url:publicUrl(site.url).href});
 const jw=ja&&publicUrl(ja.url);if(jw&&/^ja\.wikipedia\.org$/i.test(jw.hostname)&&jw.protocol==='https:')links.push({kind:'jawiki',url:jw.href});
 return {pid,name:String(x.name||'').slice(0,120),original:String(x.original||'').slice(0,120),aliases:(Array.isArray(x.aliases)?x.aliases:[]).filter(a=>typeof a==='string'&&a.length<=80).slice(0,3),intro:intro(x.description),source:'VNDB',links};}
/* the Chinese UI takes the introduction from Moegirlpedia (CC BY-NC-SA 3.0, the page's own first lines through the MediaWiki "extracts"
   API, 2-3 sentences, the page linked); the other languages, and a developer with no page there, keep VNDB's */
async function moegirlIntro(fetcher,info,timeout){const names=[info.name,info.original,...(info.aliases||[])];
 const page=await require('../core/moegirl.cjs').page(names,{kind:'company',fetcher,timeout,min:20,max:4});const text=page&&intro(page.extract);
 return text?{title:page.title.slice(0,120),intro:text,url:page.url,kind:'company'}:null;}
/* 2026-11-28 Bangumi's own introduction of the developer (a Bangumi company entry whose name equals the VNDB name or original name,
   core/bangumi.cjs), 2-3 sentences, its page linked. {id,url,intro}, null when Bangumi has no such entry, undefined when it could not be asked (asked again next time) */
async function bangumiIntro(fetcher,info,timeout){let hit;try{hit=await require('../core/bangumi.cjs').company([info.original,info.name,...(info.aliases||[])],{fetcher,timeout,raise:true});}catch{return undefined;}
 const text=hit&&intro(hit.summary);return text?{id:hit.id,url:hit.url,intro:text}:null;}
const ORDER=o=>Array.isArray(o)?o:o?['moegirl','vndb']:['vndb'];
const wantsBangumi=list=>list.some(s=>s==='bangumi'||s==='bangumi-zh');
/* the introductions the order needs and the cache lacks (undefined = never asked; null = asked, none) */
async function fill(fetcher,info,list,timeout){let changed=false;
 /* a page found before 2026-12-06 was taken under any name, whatever it was about: asked again */
 if(info.zh&&info.zh.kind!=='company')info.zh=undefined;
 if(list.includes('moegirl')&&info.zh===undefined&&fetcher){info.zh=await moegirlIntro(fetcher,info,timeout);changed=true;}
 if(wantsBangumi(list)&&info.bgm===undefined&&fetcher){const bgm=await bangumiIntro(fetcher,info,timeout);if(bgm!==undefined){info.bgm=bgm;changed=true;}}
 return changed;}
/* what the page gets: the first introduction of the order (services/info-source.cjs order); Moegirlpedia's comes with its page link,
   Bangumi's adds a link to its page. An order without VNDB and no other introduction gives no introduction, the links stay. */
function view(info,order){if(!info)return null;const list=ORDER(order),chinese=t=>require('../core/bangumi.cjs').language(t)==='zh';
 const page=info.zh?.kind==='company'?info.zh:null,own=info.links.filter(l=>l.kind!=='moegirl'&&l.kind!=='bangumi'),wiki=own.findIndex(l=>l.kind==='jawiki');
 /* Moegirlpedia is linked only when it has the developer's page (cached answers from before kept a search link) */
 if(page)own.splice(wiki<0?own.length:wiki,0,{kind:'moegirl',url:page.url});
 const links=info.bgm?[...own,{kind:'bangumi',url:info.bgm.url}]:own;
 for(const s of list){
  if(s==='moegirl'&&page)return {...info,intro:page.intro,source:'moegirl',links};
  if((s==='bangumi'||s==='bangumi-zh'&&chinese(info.bgm?.intro))&&info.bgm)return {...info,links,intro:info.bgm.intro,source:'bangumi'};
  if(s==='vndb'&&info.intro)return {...info,links};
 }
 return list.includes('vndb')?{...info,links}:{...info,links,intro:'',source:''};}
/* -> {pid,name,original,intro,source,links:[{kind,url}]} or null; a stale answer is returned when the ask fails */
async function producer(root,pid,{fetch:fetcher=globalThis.fetch,now=Date.now(),timeout=TIMEOUT,locale='',moegirl=locale==='zh',order=ORDER(moegirl)}={}){
 if(!PID.test(String(pid||'')))return null;const c=readCache(root),e=c.p[pid];
 if(e&&now-e.at<(e.miss?MISS:FRESH)){if(e.miss)return null;if(await fill(fetcher,e.info,order,timeout))writeCache(root,c);return view(e.info,order);}
 if(!fetcher||now-c.failedAt<RETRY)return e&&!e.miss?view(e.info,order):null;
 try{const r=await fetcher('https://api.vndb.org/kana/producer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({filters:['id','=',pid],fields:'name,original,aliases,description,extlinks.url,extlinks.name',results:1}),signal:AbortSignal.timeout(timeout)});
  if(!r.ok)throw Error('VNDB_HTTP_'+r.status);const j=await r.json();if(!Array.isArray(j?.results))throw Error('VNDB_BAD_ANSWER');
  const x=j.results[0];c.failedAt=0;c.p[pid]=plain(x)?{at:now,info:build(pid,x)}:{at:now,miss:true};if(!c.p[pid].miss)await fill(fetcher,c.p[pid].info,order,timeout);writeCache(root,c);return c.p[pid].miss?null:view(c.p[pid].info,order);}
 catch{c.failedAt=now;try{writeCache(root,c);}catch{}return e&&!e.miss?view(e.info,order):null;}}
/* open one link of the cached answer in the system browser (never in the app) */
async function open(root,pid,kind,{spawnFn=spawn}={}){const e=PID.test(String(pid||''))&&readCache(root).p[pid];const link=e&&!e.miss&&(kind==='bangumi'&&e.info.bgm?{url:e.info.bgm.url}:kind==='moegirl'?(e.info.zh?.kind==='company'?{url:e.info.zh.url}:null):e.info.links.find(l=>l.kind===kind));if(!link)throw Error('INVALID_LINK');
 const u=new URL(link.url);if(!/^https?:$/.test(u.protocol)||u.username||u.password)throw Error('INVALID_LINK');
 await require('../core/explorer.cjs').browse(u,spawnFn);return {opened:true};}
module.exports={producer,open,intro,build,view};
