// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (perf, docs/perf-baseline.md): the parsed entries of jmdict.json (68 MB). Two indexes are built from it, the
   lookup index of core/learning-native.cjs and the reading index of core/reading.cjs, both during the first tokenize; each
   parsed the whole file on its own (about 1.3 s and 300 MB of heap each, on the service's main thread). The file is now
   parsed once and the entries are handed to both; they are kept a minute after a load (while the file's size and time stay
   the same) so the second index built right after the first finds them, then only the indexes hold what they need. Callers
   read the entries and never change them. */
const fs=require('node:fs');
const KEEP_MS=60000;
const recent=new Map();
function entries(file){
 const st=fs.statSync(file),stamp=st.size+'|'+st.mtimeMs,hit=recent.get(file);
 if(hit?.stamp===stamp)return hit.entries;if(hit)clearTimeout(hit.timer);
 const list=JSON.parse(fs.readFileSync(file,'utf8'));
 const timer=setTimeout(()=>recent.delete(file),KEEP_MS);timer.unref?.();
 recent.set(file,{entries:list,stamp,timer});return list;
}
module.exports={entries};
