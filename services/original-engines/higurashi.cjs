// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E341 07th Expansion / MangaGamer Unity engine (Steam ひぐらしのなく頃に 奉). Each bilingual line is:
     OutputLine(<日本語の名前|NULL>, "日本語", <English name|NULL>, "English", Line_WaitForInput);
   The Japanese string is the line (a sentence is often split over several calls and drawn one after another; the
   matcher joins consecutive lines). The second string is the translation slot: a Chinese patch puts its Chinese there,
   the stock release English, which is left alone (zero-latency translation then machine-translates the Japanese).
   <size=..> style tags are dropped; \" and \n are unescaped. */
const fs=require('node:fs'),path=require('node:path');
const {chinese}=require('./higurashi-rows.cjs');
const STR='"((?:[^"\\\\]|\\\\.)*)"',ARG='(?:NULL|'+STR+')';
const MODE='(?:Line_\\w+|GetGlobalFlag\\s*\\(\\s*\\w+\\s*\\))';
const CALL=new RegExp('OutputLine\\(\\s*'+ARG+'\\s*,\\s*'+STR+'\\s*,\\s*'+ARG+'\\s*,\\s*'+STR+'\\s*,\\s*'+MODE+'\\s*\\)','g');
const unq=s=>s.replace(/\\n/g,'\n').replace(/\\(.)/g,'$1');
const stripStyle=s=>s.replace(/<[^>]*>/g,'');
const clean=s=>stripStyle(unq(s));
function parseText(buf){const text=buf.toString('utf8'),lines=[],zh=[],anchors=[];let m;CALL.lastIndex=0;
 while((m=CALL.exec(text))){const ja=clean(m[2]);if(!ja.trim())continue;lines.push(ja);const other=clean(m[4]);zh.push(chinese(other)?other:'');}
 for(const a of text.matchAll(/^\s*(?:void\s+\w+|(?:Jump|Call)\w*\([^)]*\))/gm))anchors.push(a[0].trim());
 return {lines,anchors,zh};}

// MGSC v1 stores a block table and a statement-offset table ahead of the bytecode.
// Read only literal OutputLine statements at those offsets. No script is executed.
function readString(buf, cursor, limit) {
  let length = 0;
  for (let shift = 0; shift < 35 && cursor.offset < limit; shift += 7) {
    const byte = buf[cursor.offset++];
    length += (byte & 127) * 2 ** shift;
    if (byte & 128) continue;
    const end = cursor.offset + length;
    if (end > limit) break;
    const text = buf.toString('utf8', cursor.offset, end);
    cursor.offset = end;
    return text;
  }
  throw new RangeError('Invalid MGSC string');
}

function readLiteral(buf, cursor, limit, nullable = false) {
  if (cursor.offset + 2 > limit) throw new RangeError('Missing MGSC variable');
  const type = buf.readUInt16LE(cursor.offset);
  cursor.offset += 2;
  if (nullable && type === 1) return ''; // BurikoValueType.Null
  if (type !== 3) throw new RangeError('Expected MGSC string variable');
  return readString(buf, cursor, limit);
}

// if (GetGlobalFlag(GLanguage)==1): its false branch assigns the Japanese labels.
const languageHead=Buffer.from('03000800000006000500050009474c616e67756167650200ffffffff00020001000000','hex');
function readItems(buf,start,offset,limit){
  const cursor={offset:start+buf.readUInt32LE(offset+languageHead.length)},items=new Map();
  if(cursor.offset<offset+languageHead.length+4||cursor.offset>=limit)return null;
  try{
    while(cursor.offset+4<=limit&&buf.readUInt32LE(cursor.offset)===0x00050005){
      cursor.offset+=4;
      const array=readString(buf,cursor,limit);
      if(cursor.offset+7>limit||buf.readUInt16LE(cursor.offset)!==2)return null;
      const index=buf.readInt32LE(cursor.offset+2);cursor.offset+=7;
      if(index<0||index>=256)return null;
      if(!items.has(array))items.set(array,[]);
      items.get(array)[index]=readLiteral(buf,cursor,limit);
    }
  }catch{return null;}
  return items;
}
function selectedItems(buf,offset,limit,items){
  if(offset+12>limit||buf.readUInt16LE(offset+4)!==2||buf.readUInt16LE(offset+10)!==5)return;
  const cursor={offset:offset+12};
  let name;try{name=readString(buf,cursor,limit);}catch{return;}
  // The Select operand is the entire array, not a single computed element.
  if(cursor.offset+7>limit||buf.readUInt16LE(cursor.offset)!==2||
     buf.readInt32LE(cursor.offset+2)!==-1||buf[cursor.offset+6]!==0)return;
  const labels=items.get(name),count=buf.readInt32LE(offset+6);
  if(count>0&&labels?.length===count&&labels.filter(Boolean).length===count)return labels;
}
function parseCompiled(buf, name, withTargets) {
  const b = name && require('./higurashi-rows.cjs').builder(name,withTargets);
  const events=b&&withTargets&&require('./higurashi-mgsc.cjs');
  const result = {lines: [], anchors: [], zh: []};
  if (buf.length < 20 || buf.readUInt32LE(4) !== 1) return result;
  const blockCount = buf.readUInt32LE(8);
  const lineCount = buf.readUInt32LE(12);
  const dataSize = buf.readUInt32LE(16);
  const start = buf.length - dataSize;
  const table = start - lineCount * 4;
  if (table < 20 || blockCount > (table - 20) / 5) return result;
  const cursor = {offset: 20};
  try {
    for (let i = 0; i < blockCount; i++) {
      const block = readString(buf, cursor, table);
      if (cursor.offset + 4 > table) throw new RangeError('Missing MGSC block offset');
      cursor.offset += 4;
      result.anchors.push('void ' + block);
    }
  } catch {
    return {lines: [], anchors: [], zh: []};
  }
  if (cursor.offset !== table) return {lines: [], anchors: [], zh: []};
  const offsets = new Set();
  for (let i = 0; i < lineCount; i++) {
    offsets.add(buf.readUInt32LE(table + i * 4));
  }
  const ordered = [...offsets].filter(offset => offset < dataSize).sort((a, b) => a - b);
  const layout=events&&events.layout(buf,start,ordered,readLiteral);
  const exits=events&&new Map();
  let outputOpcode, items, guard;
  if(b)result.model=b.scene;
  for (let i = 0; i < ordered.length; i++) {
    const offset = start + ordered[i];
    const limit = start + (ordered[i + 1] ?? dataSize);
    // Ch.1–3 use 16 and the later engine uses 17. The overlapping commands
    // in the other layout do not have the four leading bilingual arguments.
    if (offset + 4 > limit) {b?.clearVoice();continue;}
    // A conditional block can end between consecutive OutputLine entries.
    // The source reader closes the pending fragment at the same brace.
    const exit=exits?(exits.get(offset)??(buf.readUInt16LE(offset-6)===1?exits.get(offset-6):undefined)):undefined;
    if(exit!=null){
      if(!exit||!b.continuous())b.endLine();
      b.clearVoice();
    }
    const branch=events&&buf.readUInt16LE(offset)===3&&events.guard(buf,offset,limit,start);
    if (b && (buf.readUInt16LE(offset)!==2 || buf.readUInt16LE(offset+2)!==outputOpcode)&&
        (!branch?.japanese||!b.continuous())) b.endLine();
    if(events&&buf.readUInt16LE(offset)!==2){
      b.clearVoice();
      if(buf.readUInt16LE(offset)===3){
        if(branch){
          exits.set(branch.end,branch.noElse);
          guard={...branch,end:Math.max(branch.end,guard?.end||0)};
        }
      }else if(buf.readUInt16LE(offset)===0){
        b.resetStyle();guard=undefined;
      }
    }
    if(b&&buf.readUInt16LE(offset)===3&&offset+languageHead.length+4<=limit&&
       buf.subarray(offset,offset+languageHead.length).equals(languageHead))
      items=readItems(buf,start,offset,limit);
    if(buf.readUInt16LE(offset)!==2)continue;
    const opcode = buf.readUInt16LE(offset + 2);
    // A true arm may finish with the compiler's jump over an else arm.
    // Keep overrides in both arms conditional through their common exit.
    if(guard?.end===limit-6&&offset+12<=limit&&buf.readUInt16LE(limit-12)===6&&buf.readUInt16LE(limit-6)===1){
      const skip=start+buf.readUInt32LE(limit-10);
      if(skip>=limit&&skip<=buf.length){guard.end=skip;exits.set(skip,false);}
    }
    if(events&&events.voiceLayout.has(opcode)){
      events.voice(buf,offset,limit,opcode,readLiteral,b);
      continue;
    }
    if(events&&opcode!==16&&opcode!==17)b.clearVoice();
    if(events){
      if(opcode>=6&&opcode<=9)b.resetStyle();
      const event=events.message(buf,offset,limit,opcode,layout||outputOpcode,readLiteral,guard);
      if(event){
        if(event.command==='OutputLineAll')b.shared(ordered[i],event.who,event.text,event.mode);
        else if(event.args)b.style(ordered[i],event.command,event.args,event.conditional);
        else b.instruction(ordered[i],event.command);
        continue;
      }
    }
    // Preserve the old chapter 1–3 index in the non-semantic path.
    if(b && !events && outputOpcode===16){
      if(opcode===outputOpcode+2){b.instruction(ordered[i],'ClearMessage');continue;}
      if(opcode===outputOpcode+5){b.instruction(ordered[i],'DisableWindow');continue;}
    }
    const select=(opcode===24&&(outputOpcode===16||events&&outputOpcode==null))||
      (events&&outputOpcode!==16&&(opcode===25||opcode===26||opcode===28));
    if(items&&select){
      const labels=selectedItems(buf,offset,limit,items);
      if(labels){
        const targets=events?events.sectionTargets(buf,start,ordered,i+1,labels.length,opcode,readLiteral):[];
        b.options(ordered[i],labels,targets);
      }
      items=null;continue;
    }
    if (opcode !== 16 && opcode !== 17) continue;
    cursor.offset = offset + 4;
    try {
      const who=readLiteral(buf,cursor,limit,true);
      const raw=readLiteral(buf,cursor,limit,true);
      readLiteral(buf,cursor,limit,true);
      const translated=readLiteral(buf,cursor,limit,true);
      outputOpcode=opcode;
      const mode=events?events.mode(buf,cursor,limit):undefined;
      b?.output(ordered[i],who,raw,translated,mode,opcode);
      const ja=stripStyle(raw.replace(/\\n/g,'\n'));
      const other=stripStyle(translated.replace(/\\n/g,'\n'));
      if (!ja.trim()) continue;
      result.lines.push(ja);
      result.zh.push(chinese(other) ? other : '');
    } catch {
      // Dynamic arguments and malformed statements have no literal pair.
      b?.endLine();
      b?.clearVoice();
    }
  }
  return result;
}

function parse(buf,name,withTargets=true) {
  const compiled=buf.toString('ascii',0,4)==='MGSC';
  const result=compiled?parseCompiled(buf,name,withTargets):parseText(buf);
  if(name&&!compiled)result.model=require('./higurashi-rows.cjs').parseText(buf.toString('utf8'),name,withTargets);
  // The installed index also serializes the legacy model. Extra TMP
  // properties from the shared renderer belong only to the opt-in model.
  if(!withTargets&&result.model)for(const row of result.model.records){
    delete row.effects;
    delete row.controls;
  }
  return result;
}

function sourceFiles(dir) {
  let names;
  try { names = fs.readdirSync(dir, {withFileTypes: true}); } catch { return []; }
  const layers = [
    ['CompiledScripts', '.mg'], ['Scripts', '.txt'],
    ['CompiledUpdateScripts', '.mg'], ['Update', '.txt'], ['CompiledChineseScripts', '.mg'],
  ];
  const files = [];
  for (const entry of names) {
    if (!entry.isDirectory() || !/_Data$/i.test(entry.name)) continue;
    const assets = path.join(dir, entry.name, 'StreamingAssets');
    const selected = new Map();
    for (const [folder, suffix] of layers) {
      const layer = path.join(assets, folder);
      let scripts;
      try { scripts = fs.readdirSync(layer, {withFileTypes: true}); } catch { continue; }
      for (const script of scripts) {
        if (!script.isFile() || path.extname(script.name).toLowerCase() !== suffix) continue;
        const key = path.basename(script.name, path.extname(script.name)).toLowerCase();
        const file = path.join(layer, script.name);
        const previous = selected.get(key);
        if (folder === 'Update' && previous?.folder === 'CompiledUpdateScripts') {
          const update = fs.statSync(file, {throwIfNoEntry: false});
          const compiled = fs.statSync(previous.file, {throwIfNoEntry: false});
          if (!update || (compiled && update.mtimeMs <= compiled.mtimeMs)) continue;
        }
        selected.set(key, {file, folder, name: key + '.txt'});
      }
    }
    files.push(...selected.values());
  }
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

function chineseScriptHint(dir) {
  const scripts = sourceFiles(dir);
  if (scripts.some(({folder}) => folder === 'CompiledChineseScripts')) return 'Higurashi CompiledChineseScripts';
  // Some translations replace the 07th-Mod update scripts in place.
  for (const {file, name, folder} of scripts) {
    if (folder !== 'Update' && folder !== 'CompiledUpdateScripts') continue;
    try {
      const {model} = parse(fs.readFileSync(file),name);
      const rows = model?.records.filter(row=>row.kind==='dialogue'||row.kind==='narration') || [];
      if (rows.length >= 12 && rows.filter(row=>row.langs?.['zh-Hans']).length > rows.length / 2) return 'Higurashi bilingual update';
    } catch {}
  }
  return '';
}

const higurashi={
 semanticVersion:'semantic-v7',
 id:'higurashi',hint:'StreamingAssets/Scripts, Update and compiled Higurashi scripts',
 scenes:dir=>sourceFiles(dir).map(({file,name})=>({name,read:()=>fs.readFileSync(file),parse:()=>parse(fs.readFileSync(file),name,false)})),
 archives:()=>[],
 sources:dir=>sourceFiles(dir).map(({file})=>file),
 hasChineseScripts:dir=>sourceFiles(dir).some(({folder})=>folder==='CompiledChineseScripts'),
 semanticSources:dir=>sourceFiles(dir).map(s=>s.file),
 semanticScenes:(dir,_root,options)=>sourceFiles(dir).map(({file,name})=>
   parse(fs.readFileSync(file),name,!options?.live).model).filter(Boolean),
 chineseScriptHint,
 parse,test:()=>false,
 // A Chinese patch's text in the second slot is the translation; English is not.
 patchLines(base){let any=false;const list=base.map(scene=>{const zh=scene.zh||[];if(!zh.some(Boolean))return scene;any=true;return {...scene,patched:true,lines:scene.lines.map((t,k)=>zh[k]||t)};});return any?list:null;},
 _internal:{clean},
};
module.exports=higurashi;
