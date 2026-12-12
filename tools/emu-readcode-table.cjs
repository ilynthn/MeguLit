// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Reads the per-game hook tables of the pinned LunaHook tree (emulators/yuzu_1.cpp, ppsspp_1.cpp, vita3k_1.cpp, PCSX2_1.cpp) and
   prints the read-code table of docs/engine-emulator-readcodes.md: per title, every hook with its guest address, encoding,
   argument and whether MeguLit writes the blanked line back into the guest string (the same rule as GuestDirect in
   native/megulithook/GuestTextHook.h, plus LunaHook's ReadUnityString rows and the setters native/megulithook/YuzuGuestText.h
   lists, both an IL2CPP System.String object).
     node tools/emu-readcode-table.cjs <LunaHook tree>\LunaHook\emulators [--emulators yuzu,ppsspp] > docs/engine-emulator-readcodes.md
   The LunaHook tree is not in this repository (native/megulithook/build-x64.cmd, MEGULIT_HOOK_TREE). */
const fs=require('node:fs'),path=require('node:path');

const EMULATORS={
 yuzu:{file:'yuzu_1.cpp',title:'yuzu / suyu / sudachi / sumi / citron / Eden（Switch）',id:'标题 ID',arg:n=>'x'+n,version:true,objectReader:'ReadUnityString'},
 ppsspp:{file:'ppsspp_1.cpp',title:'PPSSPP（PSP）',id:'光盘号',arg:n=>'a'+n,version:false},
 vita3k:{file:'vita3k_1.cpp',title:'Vita3K（PS Vita）',id:'标题 ID',arg:n=>'r'+n,version:false},
 pcsx2:{file:'PCSX2_1.cpp',title:'PCSX2（PS2）',id:'光盘号',arg:n=>'reg '+n,version:false},
};
const DIRECT_FLAGS=new Set(['CODEC_UTF16','CODEC_UTF8','CODEC_UTF32','FULL_STRING','USING_STRING','0']);

/* top-level commas only: {..}, (..) and "..." keep theirs */
function fields(text){
 const out=[];let depth=0,quote=false,cur='';
 for(const ch of text){
  if(ch==='"')quote=!quote;
  if(!quote){if('{('.includes(ch))depth++;if('})'.includes(ch))depth--;}
  if(ch===','&&!depth&&!quote){out.push(cur.trim());cur='';}else cur+=ch;
 }
 if(cur.trim())out.push(cur.trim());
 return out;
}
function ids(text){
 const hex=[...text.matchAll(/0x([0-9A-Fa-f]{16})(?:ull)?/g)].map(m=>m[1].toUpperCase());
 if(hex.length)return hex;
 return [...text.matchAll(/"([^"]+)"/g)].map(m=>m[1]);
}
function listedSetters(header){
 const table=(header.match(/static const GuestString table\[\] = \{([\s\S]*?)\};/)||[])[1]||'';
 return new Set([...table.matchAll(/\{0x([0-9A-Fa-f]+)ull, 0x([0-9A-Fa-f]+),/g)].map(m=>m[1].toUpperCase()+'@'+m[2].toUpperCase()));
}
const yuzuHeader=fs.readFileSync(path.join(__dirname,'..','native','megulithook','YuzuGuestText.h'),'utf8');
const fixes=new Map();
for(const m of yuzuHeader.matchAll(/\{0x([\dA-Fa-f]{16})ull, "([\d.]+)", 0x([\dA-Fa-f]+), (\d+), (\d+), '[tn]'\}/g)){
 fixes.set([m[1].toUpperCase(),m[2],m[3].toUpperCase(),'x'+m[4]].join('/'),'x'+m[5]);
}
function parse(source,emulator,listed){
 const body=source.slice(source.indexOf('emfunctionhooks_1[]'));
 const rows=[];let title='',comment=[];
 for(const raw of body.split(/\r?\n/)){
  const line=raw.trim();
  if(line.startsWith('//')){comment.push(line.replace(/^\/\/\s*/,''));continue;}
  const m=line.match(/^\{\s*(0[xX][0-9A-Fa-f]+)\s*,\s*\{(.*)\}\s*\}\s*,?\s*(?:\/\/\s*(.*))?$/);
  if(!m){if(line&&!line.startsWith('{'))comment=[];continue;}
  if(comment.length){title=comment[comment.length-1];comment=[];}
  const f=fields(m[2]);if(f.length<6)continue;
  const [type,offset,padding,reader,filter]=f,idText=f[5],version=emulator.version?f[6]:undefined;
  const flags=type.split('|').map(x=>x.trim()).filter(Boolean);
  const address=m[1].slice(2).toUpperCase();
  const codec=flags.includes('CODEC_UTF16')?'UTF-16':flags.includes('CODEC_UTF8')?'UTF-8':flags.includes('CODEC_UTF32')?'UTF-32':'Shift-JIS';
  const hasReader=!/^(0|nullptr|NULL)$/.test(reader);
  const titleIds=ids(idText);
  rows.push({title,ids:titleIds,address,codec,arg:/^\d+$/.test(offset)||/^0[xX][0-9A-Fa-f]+$/.test(offset)?emulator.arg(Number(offset)):offset,padding:/^(0|0[xX]0*)$/.test(padding)?'':padding,version:version===undefined?'':/nullptr|^0$/.test(version)?'全部':version.replace(/"/g,''),note:(m[3]||'').trim(),flags,reader:hasReader?reader:''});
 }
 /* object readers: the emulator's named one, and the reader of any row the header lists (it reads the same System.String object) */
 const objectReaders=new Set([emulator.objectReader,...rows.filter(r=>r.reader&&r.ids.some(id=>listed.has(id+'@'+r.address))).map(r=>r.reader)].filter(Boolean));
 for(const r of rows){
  if(emulator===EMULATORS.yuzu&&r.ids.length===1&&!r.reader&&!r.padding&&r.flags.length===1&&r.flags[0]==='CODEC_UTF8'){
   r.arg=fixes.get([r.ids[0],r.version,r.address,r.arg].join('/'))||r.arg;
  }
  if(!r.reader&&r.flags.every(x=>DIRECT_FLAGS.has(x)))r.write='写回';
  else if(r.reader&&r.codec==='UTF-16'&&objectReaders.has(r.reader))r.write='写回（IL2CPP 字符串对象）';
  else if(r.flags.includes('DIRECT_READ'))r.write='只读（轮询固定地址）';
  else if(r.flags.includes('USING_CHAR'))r.write='只读（逐字）';
  else if(r.reader)r.write='只读（自带读法 '+r.reader.replace(/\|/g,'\|')+'）';
  else r.write='只读（'+r.flags.filter(x=>!DIRECT_FLAGS.has(x)).join(' ')+'）';
 }
 return rows;
}
function table(rows,emulator){
 const byTitle=new Map();
 for(const r of rows){const key=r.title+'|'+r.ids.join(',');if(!byTitle.has(key))byTitle.set(key,{title:r.title,ids:r.ids,rows:[]});byTitle.get(key).rows.push(r);}
 const cell=s=>String(s).replace(/\|/g,'\\|');
 const lines=[`| 作品 | ${emulator.id} | 钩子：${emulator.version?'版本 ':''}客户机地址 · 编码 · 参数 · 写回 | 状态 |`,'|---|---|---|---|'];
 for(const t of byTitle.values()){
  const hooks=t.rows.map(r=>`${r.version?r.version+' ':''}\`${r.address}\` ${r.codec} ${r.arg}${r.padding?'+'+r.padding:''} ${r.write}${r.note?'（'+cell(r.note)+'）':''}`).join('<br>');
  const state=t.rows.some(r=>r.write.startsWith('写回'))?'未实机':'只读';
  lines.push(`| ${cell(t.title)} | ${t.ids.join('<br>')} | ${hooks} | ${state} |`);
 }
 return {lines,titles:byTitle.size,write:[...byTitle.values()].filter(t=>t.rows.some(r=>r.write.startsWith('写回'))).length,hooks:rows.length,writeHooks:rows.filter(r=>r.write.startsWith('写回')).length};
}
function main(argv){
 const dir=argv[0];if(!dir){console.error('usage: node tools/emu-readcode-table.cjs <LunaHook>/LunaHook/emulators [--emulators yuzu,ppsspp,vita3k,pcsx2]');return 2;}
 const at=argv.indexOf('--emulators'),wanted=at>=0?argv[at+1].split(','):Object.keys(EMULATORS);
 const listed=listedSetters(yuzuHeader);
 const out=['# 模拟器读码表（按作品）','',
  '本文件由 `node tools/emu-readcode-table.cjs <LunaHook 树>/LunaHook/emulators` 从固定版本的 LunaHook 各游戏表和 YuzuGuestText.h 的已核实参数生成，不要手改；说明见 [engine-emulator-embed.md](engine-emulator-embed.md)。',
  '','「写回」= 隐藏原文时 MeguLit 把这条钩子读到的客户机字符串原地换成等长空白（`native/megulithook/GuestText.h`）；「只读」= 只能读出台词，游戏里的原文藏不掉。状态「未实机」= 只做过静态核对和回放自测；实机验证过的作品记在 engine-emulator-embed.md 的「已验证」表。',''];
 for(const name of wanted){
  const emulator=EMULATORS[name];if(!emulator){console.error('unknown emulator '+name);return 2;}
  const rows=parse(fs.readFileSync(path.join(dir,emulator.file),'utf8'),emulator,name==='yuzu'?listed:new Set());
  const t=table(rows,emulator);
  out.push(`## ${emulator.title}`,'',`${t.titles} 部作品、${t.hooks} 条钩子；其中 ${t.write} 部作品的 ${t.writeHooks} 条钩子可写回。`,'',...t.lines,'');
 }
 process.stdout.write(out.join('\n'));
 return 0;
}
if(require.main===module)process.exitCode=main(process.argv.slice(2));
module.exports={parse,fields,EMULATORS,listedSetters};
