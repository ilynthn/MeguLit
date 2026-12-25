// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Settings files are JSON written by MeguLit, but a user may open one in an editor or PowerShell 5.1 (Set-Content -Encoding utf8)
   and save it back with a UTF-8 BOM. docs/assumptions-audit.md「设置存储与迁移」6: such a file read as {} and the next save
   replaced every value in it with the defaults. parse() drops the BOM; keepUnreadable() is called before a settings file is
   replaced: a file that is there but does not parse as an object is moved aside (name.unreadable-<time>.json), never written over. */
const fs=require('node:fs');

const parse=text=>JSON.parse(String(text).replace(/^\uFEFF/,''));
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);

/* the object in the file, or fallback when it is missing or unreadable */
function read(file,fallback={}){try{return parse(fs.readFileSync(file,'utf8'));}catch{return fallback;}}

/* the same for a file asked for with every message of a game: it is read again only once it has changed on the disk. Each call gives an object of its own */
const kept=new Map();
function readKept(file,fallback={}){
 let stamp;try{const s=fs.statSync(file);stamp=s.mtimeMs+'/'+s.size+'/'+s.ino;}catch{kept.delete(file);return fallback;}
 let was=kept.get(file);if(was?.stamp!==stamp){try{was={stamp,value:parse(fs.readFileSync(file,'utf8'))};}catch{kept.delete(file);return fallback;}kept.set(file,was);}
 return structuredClone(was.value);
}

/* Returns the path the unreadable file was moved to, or '' when the file is missing or reads as an object. */
function keepUnreadable(file){
 let text;try{text=fs.readFileSync(file,'utf8');}catch{return '';}
 try{if(isObject(parse(text)))return '';}catch{}
 const kept=`${file}.unreadable-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
 fs.renameSync(file,kept);
 console.warn(`settings file could not be read, kept as ${kept} before saving`);
 return kept;}

module.exports={parse,read,readKept,keepUnreadable,isObject};
