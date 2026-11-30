// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E341 07th Expansion / MangaGamer Unity engine (Steam ひぐらしのなく頃に 奉). Each bilingual line is:
     OutputLine(<日本語の名前|NULL>, "日本語", <English name|NULL>, "English", Line_WaitForInput);
   The Japanese string is the line (a sentence is often split over several calls and drawn one after another; the
   matcher joins consecutive lines). The second string is the translation slot: a Chinese patch puts its Chinese there,
   the stock release English, which is left alone (zero-latency translation then machine-translates the Japanese).
   <size=..> style tags are dropped; \" and \n are unescaped. */
const fs=require('node:fs'),path=require('node:path');
const KANA=/[ぁ-ゖァ-ヺ]/;
const STR='"((?:[^"\\\\]|\\\\.)*)"',ARG='(?:NULL|'+STR+')';
const MODE='(?:Line_\\w+|GetGlobalFlag\\s*\\(\\s*\\w+\\s*\\))';
const CALL=new RegExp('OutputLine\\(\\s*'+ARG+'\\s*,\\s*'+STR+'\\s*,\\s*'+ARG+'\\s*,\\s*'+STR+'\\s*,\\s*'+MODE+'\\s*\\)','g');
const unq=s=>s.replace(/\\n/g,'\n').replace(/\\(.)/g,'$1');
const stripStyle=s=>s.replace(/<[^>]*>/g,'');
const clean=s=>stripStyle(unq(s));
const chinese=t=>/[一-鿿]/.test(t)&&!KANA.test(t);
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

function parseCompiled(buf) {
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
  for (let i = 0; i < ordered.length; i++) {
    const offset = start + ordered[i];
    const limit = start + (ordered[i + 1] ?? dataSize);
    // Ch.1–3 use 16 and the later engine uses 17. The overlapping commands
    // in the other layout do not have the four leading bilingual arguments.
    if (offset + 4 > limit || buf.readUInt16LE(offset) !== 2) continue;
    const opcode = buf.readUInt16LE(offset + 2);
    if (opcode !== 16 && opcode !== 17) continue;
    cursor.offset = offset + 4;
    try {
      readLiteral(buf, cursor, limit, true);
      const ja = stripStyle(readLiteral(buf, cursor, limit).replace(/\\n/g, '\n'));
      readLiteral(buf, cursor, limit, true);
      const other = stripStyle(readLiteral(buf, cursor, limit).replace(/\\n/g, '\n'));
      if (!ja.trim()) continue;
      result.lines.push(ja);
      result.zh.push(chinese(other) ? other : '');
    } catch {
      // Dynamic arguments and malformed statements have no literal pair.
    }
  }
  return result;
}

function parse(buf) {
  return buf.toString('ascii', 0, 4) === 'MGSC' ? parseCompiled(buf) : parseText(buf);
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
  for (const {file, folder} of scripts) {
    if (folder !== 'Update' && folder !== 'CompiledUpdateScripts') continue;
    try {
      const {lines, zh} = parse(fs.readFileSync(file));
      if (lines.length >= 12 && zh.filter(Boolean).length > lines.length / 2) return 'Higurashi bilingual update';
    } catch {}
  }
  return '';
}

const higurashi={
 id:'higurashi',hint:'StreamingAssets/Scripts, Update and compiled Higurashi scripts',
 scenes:dir=>sourceFiles(dir).map(({file,name})=>({name,read:()=>fs.readFileSync(file)})),
 archives:()=>[],
 sources:dir=>sourceFiles(dir).map(({file})=>file),
 chineseScriptHint,
 parse,test:()=>false,
 // A Chinese patch's text in the second slot is the translation; English is not.
 patchLines(base){let any=false;const list=base.map(scene=>{const zh=scene.zh||[];if(!zh.some(Boolean))return scene;any=true;return {...scene,patched:true,lines:scene.lines.map((t,k)=>zh[k]||t)};});return any?list:null;},
 _internal:{clean},
};
module.exports=higurashi;
