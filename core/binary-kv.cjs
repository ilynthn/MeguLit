// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Valve's binary KeyValues, the format of Steam's appcache/stats files (UserGameStatsSchema_<appid>.bin, UserGameStats_<account>_<appid>.bin).
   Written from the format as ValveKeyValue (MIT) and SteamAchievementManager (zlib) document it; no code is taken from them.
   Each entry is a type byte, a NUL-terminated UTF-8 name, then the value: 0 a nested object (closed by 8), 1 a NUL-terminated UTF-8 string,
   2 int32, 3 float32, 4 pointer (uint32), 5 a NUL-terminated UTF-16LE string, 6 colour (uint32), 7 uint64, 10 int64.
   8 closes an object; 11 also closes one in the alternate end marker some writers use. 64-bit values come back as strings (no precision loss). */
const END=8,END_ALT=11;
function parse(buffer){
 const bytes=Buffer.isBuffer(buffer)?buffer:Buffer.from(buffer);let at=0;
 const need=n=>{if(at+n>bytes.length)throw new Error('BINARY_KV_TRUNCATED');};
 const text=()=>{const end=bytes.indexOf(0,at);if(end<0)throw new Error('BINARY_KV_TRUNCATED');const value=bytes.toString('utf8',at,end);at=end+1;return value;};
 const wide=()=>{let end=at;while(end+1<bytes.length&&(bytes[end]||bytes[end+1]))end+=2;need(end+2-at);const value=bytes.toString('utf16le',at,end);at=end+2;return value;};
 function object(depth){
  if(depth>64)throw new Error('BINARY_KV_TOO_DEEP');
  const out={};
  while(at<bytes.length){
   const type=bytes[at++];if(type===END||type===END_ALT)return out;
   const key=text();
   switch(type){
    case 0:out[key]=object(depth+1);break;
    case 1:out[key]=text();break;
    case 2:need(4);out[key]=bytes.readInt32LE(at);at+=4;break;
    case 3:need(4);out[key]=bytes.readFloatLE(at);at+=4;break;
    case 4:case 6:need(4);out[key]=bytes.readUInt32LE(at);at+=4;break;
    case 5:out[key]=wide();break;
    case 7:need(8);out[key]=String(bytes.readBigUInt64LE(at));at+=8;break;
    case 10:need(8);out[key]=String(bytes.readBigInt64LE(at));at+=8;break;
    default:throw new Error('BINARY_KV_TYPE_'+type);
   }
  }
  if(depth)throw new Error('BINARY_KV_TRUNCATED');
  return out;
 }
 return object(0);
}
/* the inverse, for test fixtures: strings, int32 numbers and nested objects */
function write(value){
 const parts=[],name=key=>Buffer.from(String(key)+'\0','utf8');
 (function object(node){for(const [key,v] of Object.entries(node)){
  if(v&&typeof v==='object'){parts.push(Buffer.from([0]),name(key));object(v);parts.push(Buffer.from([END]));}
  else if(typeof v==='number'){const n=Buffer.alloc(4);n.writeInt32LE(v|0);parts.push(Buffer.from([2]),name(key),n);}
  else parts.push(Buffer.from([1]),name(key),Buffer.from(String(v)+'\0','utf8'));}})(value);
 parts.push(Buffer.from([END]));
 return Buffer.concat(parts);
}
module.exports={parse,write};
