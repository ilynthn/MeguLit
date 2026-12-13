// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Builds core/engine-wiki.json (the engine encyclopedia: game detail → 技术资料 → 游戏引擎, and Tools → 引擎百科) from
   Galgame-Engine-Collect by 2439905184 (https://github.com/2439905184/Galgame-Engine-Collect), CC BY-NC-SA 4.0.
   The data stays under CC BY-NC-SA 4.0 and says so in its own "source" block; this script is GPL like the rest of the code.

   Usage: node tools/gen-engine-wiki.cjs [<folder with table.md, 各大引擎代表游戏.md, unpack.md, tools.md>]
   Without a folder the four files are fetched from the pinned COMMIT below. To take a newer upstream, change COMMIT,
   run it, and check the names the script reports as new against ALIASES.

   What the conversion changes (also written into the data file's source.changes):
   - the rows of the four files are merged per engine; names that are the same engine (krkr / krkr2, nnnConfig / NNNConfig,
     the two FelineSystem2 rows) become one entry and keep every original spelling in `names`
   - 是否开源 / 是否免费开放使用 are read as yes / no / unknown; a cell that says more than that is kept word for word as a note
   - links are split out of the cells; 未知 and 无 become empty; 位置 in the Valkyria author cell is read as 未知 (a typo)
   - `engine` is the MeguLit engine id of the entry, from ALIASES only: a name that is not listed there gets none, and
     the card then shows no MeguLit support instead of a guess */
const fs=require('node:fs'),path=require('node:path');

const REPO='2439905184/Galgame-Engine-Collect';
const COMMIT='436a621aa2400d0c5c53a3cdb6da6cae6a09bbc2';
const FILES={table:'table.md',games:'各大引擎代表游戏.md',unpack:'unpack.md',tools:'tools.md'};
const OUT=path.join(__dirname,'..','core','engine-wiki.json');

/* folded source name -> the entry it belongs to. key: the entry id in the data file; engine: the MeguLit engine id
   (core/profiles/index.cjs engineId) when the source and MeguLit mean the same engine, else none; name: the display name
   when the source cell carries more than the name. validation/engine-wiki.test.cjs checks every engine id is one MeguLit has. */
const ALIASES={
 nscripter:{key:'nscripter',engine:'nscripter'},
 catsystem2:{key:'catsystem2',engine:'catsystem2'},
 renspy:{key:'renpy',engine:'renpy',name:"Ren'Py"},renpy:{key:'renpy',engine:'renpy',name:"Ren'Py"},
 krkr:{key:'kirikiri',engine:'kirikiri',name:'KiriKiri (krkr)'},krkr2:{key:'kirikiri',engine:'kirikiri',name:'KiriKiri (krkr)'},
 majiro:{key:'majiro',engine:'majiro',name:'Majiro'},
 'フリーウェア版maliever44':{key:'malie',engine:'malie',name:'Malie'},
 artemisengine:{key:'artemis',engine:'artemis'},
 favorite:{key:'favorite',engine:'fvp'},
 cmvs:{key:'cmvs',engine:'cmvs'},
 valkyria:{key:'valkyria',engine:'valkyria'},
 lightvn:{key:'lightvn',engine:'lightvn'},
 monogatari:{key:'monogatari',engine:'monogatari'},
 naninovel:{key:'naninovel',engine:'naninovel'},
 utage:{key:'utage',engine:'utage'},
 tyranobuilder:{key:'tyrano',engine:'tyrano'},
 nnnconfig:{key:'nnnconfig',name:'NNNConfig'},
 /* named like MeguLit's Musica (PAZ), but the source gives it to minori and MeguLit's is ぱれっと: not the same for sure */
 musica:{key:'musica'}
};
const fold=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[（(][^）)]*[）)]/g,'').replace(/引擎/g,'').replace(/[^a-z0-9぀-ヿ㐀-鿿]/g,'');

/* a cell -> [text | {t,u}]: markdown links and bare addresses become links, the rest stays text */
function rich(cell){
 const out=[],s=String(cell||'').trim(),re=/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s|<>()（）]+)/g;let at=0,m;
 const text=t=>{t=t.replace(/\s+/g,' ');if(t.trim())out.push(t);};
 while((m=re.exec(s))){text(s.slice(at,m.index));const u=(m[2]||m[3]).replace(/[.,;，。；]+$/,'');out.push({t:((m[1]||'').trim()||u).replace(/^https?:\/\//,'').replace(/\/$/,''),u});at=m.index+m[0].length;}
 text(s.slice(at));
 if(out.length&&typeof out[0]==='string')out[0]=out[0].trimStart();
 const last=out.length-1;if(last>=0&&typeof out[last]==='string')out[last]=out[last].trimEnd();
 return out;
}
const links=cell=>rich(cell).filter(x=>typeof x==='object');
const UNKNOWN=new Set(['未知','位置','不清楚','不知道','无','']);
/* 是否开源 / 是否免费开放使用 -> yes / no / unknown, and the cell itself when it says more */
function yesNo(cell,kind){
 const s=String(cell||'').trim();
 let v='unknown';
 if(kind==='open'){if(/闭源/.test(s)||/^否/.test(s))v='no';else if(/开源/.test(s)||/^是/.test(s))v='yes';}
 else if(/^是/.test(s))v='yes';else if(/^否/.test(s)||/收费|商业/.test(s))v='no';
 const plain=['是','否','开源','闭源','不清楚','不知道',''].includes(s);
 return plain?{value:v}:{value:v,note:s};
}
function rows(md){
 return String(md).split(/\r?\n/).filter(l=>l.trim().startsWith('|')).map(l=>l.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim()))
  .filter((r,i)=>i>0&&!r.every(c=>/^:?-{3,}:?$/.test(c)||c===''));
}

function build(src){
 const entries=new Map(),order=[],unknown=new Set();
 const entry=raw=>{
  const f=fold(raw),a=ALIASES[f];if(!a)unknown.add(raw);
  const key=a?.key||f;let e=entries.get(key);
  if(!e){e={key,name:a?.name||String(raw).trim(),names:[],...(a?.engine?{engine:a.engine}:{}),author:[],open:{value:'unknown'},free:{value:'unknown'},sites:[],games:[],unpack:[]};entries.set(key,e);order.push(key);}
  if(!e.names.includes(String(raw).trim()))e.names.push(String(raw).trim());
  return e;
 };
 const better=(old,next)=>old.value==='unknown'&&next.value!=='unknown'||!old.note&&next.note&&old.value===next.value?next:old;
 for(const [name,author,open,free,site] of rows(src.table)){
  if(!name)continue;const e=entry(name);
  const who=UNKNOWN.has(String(author||'').trim())?[]:rich(author);if(!e.author.length)e.author=who;
  e.open=better(e.open,yesNo(open,'open'));e.free=better(e.free,yesNo(free,'free'));
  for(const l of links(site))if(!e.sites.some(x=>x.u===l.u))e.sites.push(l);
 }
 for(const [name,games] of rows(src.games)){if(!name||!games)continue;const e=entry(name);
  for(const g of games.split(/[、，,]/).map(s=>s.trim()).filter(Boolean))e.games.push(rich(g));}
 for(const [name,tools] of rows(src.unpack)){if(!name||!String(tools||'').trim())continue;entry(name).unpack.push(rich(tools));}
 const tools=String(src.tools||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{const m=/^([^:：]+)[:：]\s*(.*)$/.exec(l);
  return m?{name:m[1].trim(),links:links(m[2])}:{name:l,links:[]};}).filter(t=>t.name);
 for(const e of entries.values()){if(e.names.length===1&&e.names[0]===e.name)delete e.names;}
 const data={
  source:{
   project:'Galgame-Engine-Collect',author:'2439905184',url:'https://github.com/'+REPO,commit:COMMIT,
   files:Object.values(FILES),license:'CC BY-NC-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-nc-sa/4.0/',language:'zh-CN',
   notice:'Engine data from Galgame-Engine-Collect by 2439905184, CC BY-NC-SA 4.0. Converted by tools/gen-engine-wiki.cjs; this file stays under CC BY-NC-SA 4.0.',
   changes:['rows of the four files merged per engine; spellings of the same engine (krkr / krkr2, nnnConfig / NNNConfig, two FelineSystem2 rows) kept in names',
    'open source and free use read as yes / no / unknown; longer cells kept word for word as a note',
    'display names: Ren\'s py shown as Ren\'Py, krkr as KiriKiri (krkr), the Majiro and Malie cells by the engine name (the original cell stays in names)',
    'links split out of the cells; 未知 and 无 left empty; 位置 in the Valkyria author cell read as 未知',
    'engine: the MeguLit engine id, added by MeguLit from its own alias table (not part of the source)']
  },
  engines:order.map(k=>entries.get(k)),tools
 };
 return {data,unknown:[...unknown]};
}

async function load(dir){
 const src={};
 for(const [k,f] of Object.entries(FILES)){
  if(dir){src[k]=fs.readFileSync(path.join(dir,f),'utf8');continue;}
  const r=await fetch('https://raw.githubusercontent.com/'+REPO+'/'+COMMIT+'/'+encodeURIComponent(f));
  if(!r.ok)throw Error(f+': HTTP '+r.status);src[k]=await r.text();
 }
 return src;
}

if(require.main===module)load(process.argv[2]).then(src=>{
 const {data,unknown}=build(src);
 fs.writeFileSync(OUT,JSON.stringify(data,null,1)+'\n');
 console.log(OUT+': '+data.engines.length+' engines, '+data.engines.filter(e=>e.engine).length+' matched to MeguLit engines');
 if(unknown.length)console.log('names without an alias (shown without MeguLit support): '+unknown.join(', '));
}).catch(e=>{console.error(e.message);process.exitCode=1;});

module.exports={build,rich,yesNo,fold,ALIASES,COMMIT};
