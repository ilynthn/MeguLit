// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* YarnSpinner for Unity: Localization MonoBehaviours (_LocaleCode + _stringTable { keys, values }).
   Works both with TypeTree (AssetBundles) and stripped TypeTree (player sharedassets*.assets / resources.assets),
   pairing Japanese lines with Simplified (else Traditional) Chinese by Yarn line key ("line:..."). */
const fs=require('node:fs'),path=require('node:path');
const ufs=require('./unityfs.cjs'),ser=require('./unity-serialized.cjs');
const {stat}=require('./file-key.cjs');

const KANA=/[ぁ-ゖァ-ヺ]/,HAN=/[一-鿿]/;
const LOCALE=/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/i;
const ZH_ORDER=['zh-hans','zh-cn','zh_cn','zh','zh-sg','chs','sc','zh-hant','zh-tw','zh_tw','zh-hk','cht','tc'];
const MAX_PLAYER=256*1024*1024,MAX_NODE=96*1024*1024;
const RICH_TAG=/<\/?(?:color|size|b|i|u|s|sprite|ruby|rt|mark|alpha|cspace|indent|line-height|margin|mspace|noparse|pos|space|style|voffset|width)(?:=[^>]*)?>/gi;

const {dataDirs}=require('./unity-script-refs.cjs');

function hasYarnHint(dataDir){
 const managed=path.join(dataDir,'Managed');
 if(fs.existsSync(managed)){try{return fs.readdirSync(managed).some(n=>/^YarnSpinner/i.test(n));}catch{return false;}}
 return true;/* IL2CPP has no Managed/ */
}

function parseLocTree(buf,obj,clip){
 if(!obj.tree.some(n=>n.name==='_LocaleCode')||!obj.tree.some(n=>n.name==='_stringTable'))return null;
 let v;try{v=ser.readValue(buf,obj);}catch{return null;}
 if(!v||!v._stringTable||!Array.isArray(v._stringTable.keys)||!Array.isArray(v._stringTable.values))return null;
 const locale=String(v._LocaleCode||v.m_Name||'').trim();
 if(!LOCALE.test(locale)||v._stringTable.keys.length!==v._stringTable.values.length)return null;
 const loc={locale,keys:v._stringTable.keys.map(String),values:v._stringTable.values.map(x=>String(x??''))};
 if(clip&&!v._usesAddressableAssets&&v._containsLocalizedAssets!==0)require('./yarn-voices.cjs').attach(loc,v._assetTable,clip);
 return loc;
}

function parseLocRaw(buf,obj,version,clip){
 const hdr=version>=14?28:20;
 if(obj.size<hdr+16)return null;
 let p=obj.offset+hdr;const end=obj.offset+obj.size;
 const str=()=>{
  if(p+4>end)return null;
  const n=buf.readUInt32LE(p);p+=4;
  if(n>500000||p+n>end)return null;
  const raw=buf.subarray(p,p+n);
  for(const c of raw)if(c<9||(c>13&&c<32))return null;
  const s=raw.toString('utf8');if(s.includes('\ufffd'))return null;
  p=(p+n+3)&~3;return s;
 };
 const mName=str();if(mName===null)return null;
 const locale=str();if(!locale||locale.length>16||!LOCALE.test(locale))return null;
 if(p+4>end)return null;
 const nk=buf.readUInt32LE(p);p+=4;
 if(nk<1||nk>500000||p+nk*4>end)return null;
 const keys=[];
 for(let i=0;i<nk;i++){const k=str();if(k===null||!k||k.length>256)return null;keys.push(k);}
 if(p+4>end)return null;
 const nv=buf.readUInt32LE(p);p+=4;
 if(nv!==nk||p+nv*4>end)return null;
 const values=[];
 for(let i=0;i<nv;i++){const v=str();if(v===null)return null;values.push(v);}
 if(!keys.some(k=>k.startsWith('line:')||k.startsWith('shadow:')))return null;
 const loc={locale,keys,values};
 if(clip&&version>=14&&end<=buf.length)require('./yarn-project.cjs').rawVoices(buf,p,end,loc,clip);
 return loc;
}

function collectFromBuf(buf,out,projects){
 const r=ser.parse(buf);if(!r)return;
 const byId=new Map();
 const objects=projects&&require('./unity-script-refs.cjs').localObjects(buf,r);
 for(const o of r.objects){
  if(o.type!==114||o.size<44)continue;
  const loc=o.tree?parseLocTree(buf,o,objects?.clip):parseLocRaw(buf,o,r.version,r.little&&objects?.clip);
  if(loc&&loc.keys.length){
   out.push(loc);
   if(projects)byId.set(o.id,loc);
  }
 }
 if(projects)require('./yarn-project.cjs').collect(buf,r,objects,byId,projects,LOCALE);
}

function wantLocNode(head,semantic=false){
 const r=ser.parse(head);if(!r)return false;
 if(semantic===true&&r.objects.some(o=>o.type===114&&o.tree?.some(n=>n.name==='compiledYarnProgram')))return true;
 if(r.typeTree)return r.objects.some(o=>o.type===114&&o.size>=44&&o.tree&&o.tree.some(n=>n.name==='_LocaleCode')&&o.tree.some(n=>n.name==='_stringTable'));
 if(semantic===true&&r.objects.some(o=>o.type===114&&o.size>=44))return true;
 let maxEnd=0;
 for(const o of r.objects)if(o.type===114&&o.size>=256){const e=o.offset+o.size;if(e>maxEnd)maxEnd=e;}
 return maxEnd||false;
}

function splitSpeaker(raw){
 const s=String(raw||'');
 const m=/^([^:\n]{1,24}):([\s\S]*)$/.exec(s);
 if(m&&!/[<{\[\d。！？!?]/.test(m[1])&&!/^(?:https?|ftp)$/i.test(m[1]))return {speaker:m[1].trim(),body:m[2]};
 return {speaker:'',body:s};
}

function cleanText(raw){
 return String(raw||'')
  .replace(/\r\n/g,'\n')
  .replace(/<br\s*\/?>|｜/gi,'\n')
  .replace(RICH_TAG,'')
  .trim();
}

function cleanEntry(raw){
 const {speaker,body}=splitSpeaker(raw);
 return {speaker,text:cleanText(body)};
}

function pickLocales(byLocale){
 const stats=[...byLocale.entries()].map(([loc,map])=>{
  let kana=0,han=0,nonEmpty=0;
  for(const v of map.values()){const t=cleanText(v);if(!t)continue;nonEmpty++;if(KANA.test(t))kana++;else if(HAN.test(t))han++;}
  return {loc,map,kana,han,nonEmpty};
 }).filter(x=>x.nonEmpty>0);
 if(!stats.length)return null;
 const jaExplicit=stats.find(x=>/^ja\b/i.test(x.loc)&&x.kana>0);
 const byKana=stats.slice().sort((a,b)=>b.kana-a.kana||b.nonEmpty-a.nonEmpty)[0];
 const src=jaExplicit||(byKana.kana>=10?byKana:stats.slice().sort((a,b)=>b.nonEmpty-a.nonEmpty)[0]);
 const zhRank=l=>{const i=ZH_ORDER.indexOf(l.toLowerCase());return i<0?99:i;};
 const zh=stats.filter(x=>x.loc!==src.loc&&zhRank(x.loc)<99&&x.han>0).sort((a,b)=>zhRank(a.loc)-zhRank(b.loc))[0]||null;
 return {src,zh,others:stats.filter(x=>x.loc!==src.loc)};
}

function walkBundles(d,depth,out){let es;try{es=fs.readdirSync(d,{withFileTypes:true});}catch{return;}
 for(const e of es){const f=path.join(d,e.name);if(e.isDirectory()){if(depth>0&&!/^(Managed|Mono|il2cpp_data|Plugins|MonoBleedingEdge|Resources)$/i.test(e.name))walkBundles(f,depth-1,out);}else if(/\.(bundle|ab|unity3d)$/i.test(e.name))out.push(f);}}

const memo=new Map();
function pickTables(locs,strict=false){
 const byLocale=new Map();
 for(const loc of locs){
  const k=loc.locale.toLowerCase();
  let m=byLocale.get(k);if(!m){m=new Map();byLocale.set(k,m);}
  for(let i=0;i<loc.keys.length;i++)if(!m.has(loc.keys[i]))m.set(loc.keys[i],loc.values[i]);
 }
 const picked=pickLocales(byLocale);
 if(strict&&picked){
  // Loose scripts carry no project reference. A reused key is authoritative
  // only when all tables of the selected language agree on its text.
  const {loc,map}=picked.src;
  for(const table of locs)if(table.locale.toLowerCase()===loc)
   for(const [i,key] of table.keys.entries())if(map.get(key)!==table.values[i])map.delete(key);
 }
 return picked;
}
function loadDir(dir,opts={}){
 const dirs=dataDirs(dir,opts.semantic&&opts.exe).filter(hasYarnHint);
 if(!dirs.length)return {scenes:[],sources:[],foreignRows:[]};
 const players=[];
 for(const d of dirs){
  let names;try{names=fs.readdirSync(d);}catch{names=[];}
  for(const n of names)if(/^(?:resources\.assets|sharedassets\d+\.assets|level\d+)$/i.test(n))players.push(path.join(d,n));
 }
 players.sort();
 const files=scriptFiles(dirs,/\.yarn$/i);
 const projects=opts.semantic?[]:null;
 const compiled=opts.semantic?scriptFiles(dirs,/\.yarnc$/i):[];
 const pSig=[...players,...files,...compiled].map(f=>f+'|'+stat(f)).join('\n');
 const cacheKey=opts.semantic?dir+'\0semantic\0'+(opts.exe||''):dir;
 const hit=memo.get(cacheKey);
 let bundles,bSig=null;
 function listBundles(){
  bundles=[];
  for(const d of dirs)walkBundles(d,5,bundles);
  bundles.sort();bSig=bundles.map(f=>f+'|'+stat(f)).join('\n');
 }
 if(hit&&hit.pSig===pSig){
  if(hit.bSig===null)return hit.data;
  // A newly installed locale changes both coverage and voice bindings.
  // Re-stat only the old list for the legacy language-pair cache.
  if(opts.semantic)listBundles();
  if(hit.bSig===(opts.semantic?bSig:hit.bundles.map(f=>f+'|'+stat(f)).join('\n')))return hit.data;
 }

 const deadline=opts?.deadline||Infinity;let timedOut=false;
 const locs=[],used=[];
 const count=()=>locs.length+(projects?.length||0);
 for(const f of players){
  if(Date.now()>deadline){timedOut=true;break;}
  let sz=0;try{sz=fs.statSync(f).size;}catch{}if(!sz||sz>MAX_PLAYER)continue;
  let buf;try{buf=fs.readFileSync(f);}catch{continue;}
  const before=count();
  try{collectFromBuf(buf,locs,projects);}catch{}
  if(count()>before)used.push(f);
 }
 /* If player assets have no YarnSpinner tables yet, search Addressables/bundles (object-table pre-check skips media bundles). */
 if(!count()&&!timedOut){
  if(!bundles)listBundles();
  for(const f of bundles){
   if(Date.now()>deadline){timedOut=true;break;}
   let sz=0;try{sz=fs.statSync(f).size;}catch{}if(sz<64||sz>8*256*1024*1024)continue;
   let nodes;try{nodes=ufs.readMatchingNodes(f,head=>wantLocNode(head,opts.semantic),MAX_NODE);}catch{nodes=null;}
   if(!nodes||!nodes.length)continue;
   const before=count();
   for(const n of nodes)try{collectFromBuf(n.data,locs,projects);}catch{}
   if(count()>before)used.push(f);
  }
 }

 // 3.x stores its tables under the project, 2.x stores standalone locales.
 const tables=projects&&(files.length||compiled.length)
  ?[...new Set([...locs,...projects.flatMap(p=>p.tables)])]:locs;
 const picked=pickTables(tables,opts.semantic);
 const scenes=[],foreignRows=[],models=[];
 const sourceKeys=opts.semantic?new Set():null,names=new Map();
 for(const file of files){
  if(Date.now()>deadline){timedOut=true;break;}
  if(fs.statSync(file).size>MAX_NODE)continue;
  const source=fs.readFileSync(file,'utf8');
  models.push(...require('./yarn-nodes.cjs').parseNodes(source,picked?.src.map,splitSpeaker,opts.semantic,sourceKeys,names));
  used.push(file);
 }
 if(picked&&models.length){
  // Count distinct keys so repetitions cannot inflate localization coverage.
  // An empty localized string can suppress a row but still counts as a miss.
  const keys=sourceKeys??new Set(models.flatMap(m=>m.records.map(r=>r.key).filter(Boolean)));
  let matched=0;
  for(const key of keys)if(picked.src.map.get(key)?.trim())matched++;
  if(matched*2<=keys.size)models.length=0;
 }
 if(opts.semantic&&!models.some(m=>m.records.some(r=>['narration','dialogue','choice'].includes(r.kind))))models.length=0;
 if(models.length){
  const voices=opts.semantic&&require('./yarn-voices.cjs').resolve(tables,picked?.src);
  for(const model of models){
   const rows=model.records.filter(r=>r.kind!=='speaker-name');
   if(voices)for(const row of rows){
    const voice=voices.get(row.key);
    if(voice)row.voice=voice;
   }
   const lines=rows.map(r=>r.text),speakers=rows.map(r=>r.speaker||'');
   const zh=picked?.zh?rows.map(r=>cleanEntry(picked.zh.map.get(r.key)).text):[];
   for(const row of rows)for(const other of picked?.others||[]){
    const text=cleanEntry(other.map.get(row.key)).text;
    if(text)foreignRows.push([text,row.text]);
   }
   const payload=Buffer.from(JSON.stringify({lines,speakers,zh}));
   scenes.push({name:model.name,read:()=>payload});
  }
 }else if(picked){
  const lines=[],zh=[],speakers=[];
  for(const [key,raw] of picked.src.map){
   const e=cleanEntry(raw);if(!e.text)continue;
   const z=picked.zh?cleanEntry(picked.zh.map.get(key)||'').text:'';
   lines.push(e.text);zh.push(z);speakers.push(e.speaker);
   for(const o of picked.others){
    const ov=cleanEntry(o.map.get(key)||'').text;
    if(ov)foreignRows.push([ov,e.text]);
   }
  }
  if(lines.length){
   const payload=Buffer.from(JSON.stringify({lines,zh:picked.zh?zh:[],speakers}),'utf8');
   scenes.push({name:'yarn',read:()=>payload});
  }
 }
 if(projects&&!models.length){
  const {parseProgram}=require('./yarn-program.cjs'),{resolve}=require('./yarn-voices.cjs');
  for(const [i,{program,tables,shadows}] of projects.entries()){
   const src=pickTables(tables,true)?.src;
   if(src)models.push(...parseProgram(program,src.map,resolve(tables,src),projects.length>1?'project'+i+'/':'',shadows));
  }
  if(!models.length&&picked&&compiled.length){
   const voices=resolve(tables,picked.src);
   for(const file of compiled){
    if(Date.now()>deadline){timedOut=true;break;}
    try{
     if(fs.statSync(file).size>MAX_NODE)continue;
     const prefix=compiled.length>1?path.relative(dir,file).replaceAll('\\','/')+'/':'';
     models.push(...parseProgram(fs.readFileSync(file),picked.src.map,voices,prefix));
     used.push(file);
    }catch{}
   }
  }
 }
 const data={scenes,sources:used,foreignRows,models};
 if(!timedOut){memo.set(cacheKey,{pSig,bSig,bundles,data});if(memo.size>6)memo.delete(memo.keys().next().value);}
 return data;
}

function parse(buf){
 const doc=JSON.parse(Buffer.isBuffer(buf)?buf.toString('utf8'):String(buf));
 const out={lines:doc.lines||[],anchors:[]};
 if(Array.isArray(doc.zh)&&doc.zh.length)out.zh=doc.zh;
 if(Array.isArray(doc.speakers)&&doc.speakers.some(Boolean))out.speakers=doc.speakers;
 return out;
}

function patchLines(base){
 let any=false;
 const list=base.map(scene=>{
  const zh=scene.zh||[];if(!zh.some(Boolean))return scene;
  any=true;return {...scene,patched:true,lines:scene.lines.map((t,k)=>zh[k]||t)};
 });
 return any?list:null;
}

function foreign(dir){
 const key=require('../original-text.cjs').foreignKey,out=new Map(),seq=[];out.seq=seq;
 for(const [other,ja] of loadDir(dir).foreignRows){
  if(!KANA.test(ja)&&!HAN.test(ja))continue;
  const k=key(other);if(k.length<2)continue;
  seq.push([k,ja,other]);
  const had=out.get(k);
  if(!had||/^[「『（(]/.test(had)&&!/^[「『（(]/.test(ja))out.set(k,ja);
 }
 return out;
}

function scriptFiles(dirs,pattern){
 const files=[];
 for(const data of dirs)
  require('./kit.cjs').walk(path.join(data,'StreamingAssets'),5,n=>pattern.test(n),files);
 return files.sort();
}
function nodeFiles(dir){return scriptFiles(dataDirs(dir).filter(hasYarnHint),/\.yarn$/i);}
function hasScenario(dir,exe){
 const dirs=dataDirs(dir,exe).filter(hasYarnHint);
 if(!dirs.length)return false;
 const kit=require('./kit.cjs');
 // A shipped library alone is not a scenario. Do not take a confirmed
 // PRead game just because its Managed folder also includes Yarn.
 const loose=scriptFiles(dirs,/\.yarnc?$/i).some(f=>kit.size(f)>0);
 const players=dirs.filter(data=>kit.names(path.join(data,'Managed')).some(n=>/^YarnSpinner(?:\.[\w-]+)*\.dll$/i.test(n)));
 if(!loose&&!players.length)return false;
 const root=exe&&dirs.length===1&&!fs.existsSync(path.join(dir,'system.dat'))?dirs[0]:dir;
 if(require('./aokana.cjs').probe(root))return false;
 if(loose)return true;
 for(const data of players){
  for(const file of kit.names(data)){
   if(!/^(?:resources\.assets|sharedassets\d+\.assets|level\d+)$/i.test(file))continue;
   const head=kit.head(path.join(data,file),256);
   if(head&&ser.parseHeader(head))return true;
  }
  const bundles=[];walkBundles(data,5,bundles);
  if(bundles.some(f=>kit.head(f,8)?.toString('ascii')==='UnityFS\0'))return true;
 }
 return false;
}
module.exports={
 nodeFiles,hasScenario,
 semanticScenes:(dir,_root,options)=>loadDir(dir,{semantic:true,exe:options?.exe}).models||[],
 semanticSources:(dir,_root,options)=>loadDir(dir,{semantic:true,exe:options?.exe}).sources,
 id:'yarnspinner',semanticVersion:'yarn-program-2',
 hint:'<游戏>_Data（YarnSpinner Localization）',
 scenes:(dir,opts)=>loadDir(dir,opts).scenes,
 archives:()=>[],
 sources:dir=>loadDir(dir).sources,
 parse,
 test:()=>false,
 patchLines,
 foreign,
 _internal:{parseLocTree,parseLocRaw,cleanEntry,splitSpeaker,pickLocales,wantLocNode},
};
