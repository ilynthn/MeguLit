// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');/* E577 shared engine kit */
/* E342 MAGES. engine (Steam STEINS;GATE): USRDIR/script.mpk holds one SC3 file per scene (.SCX). An SC3 file is
   "SC3\0", the offset of its string table, the offset of the table after it; each string runs to 0xFF. A byte 0x80-0xAF
   starts a two-byte glyph: (big-endian word & 0x7FFF) is an index into the game's font sheet, so the text is only
   readable with that sheet's character list (mages-charset-sghd.txt: LunaHook's charset_SGHD, the same list the hook
   uses for this game, copied from preserved/source/lunahoook-adapted/.../resource/mages, GPL like LunaHook). Control bytes follow the hook's reader (native/mages/readString.cpp):
   01 name 02, 09 ruby base 0A reading 0B, 04/15 expression, 0C/11/12/13 one 16-bit argument, 00 line break.
   A speaker name is its own line (【倫太郎】), so a hooked line with or without the name lines up (the matcher joins
   consecutive lines). Localized releases replace script.mpk. The original reader uses the Japanese release. */
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),{createHash}=require('node:crypto');
const KANA=/[ぁ-ゖァ-ヺ]/;
const {stat}=require('./file-key.cjs');
/* 2026-11-13 the MAGES games index their font sheets differently. LunaHook's lists for the Steam releases: sghd
   (STEINS;GATE), default (STEINS;GATE 0, CHAOS;CHILD), sglbp (Linear Bounded Phenogram), sgmde (My Darling's Embrace).
   Each script is decoded with every list and the one giving the most common Japanese words wins (a wrong list still
   gives kana, which sit at the same indexes, but scrambles the kanji). */
const CHARSETS=['sghd','default','sglbp','sgmde'],charsetMemo=new Map();
const charset=(id='sghd')=>{if(!charsetMemo.has(id))charsetMemo.set(id,fs.readFileSync(path.join(__dirname,'mages-charset-'+id+'.txt'),'utf8').replace(/[\r\n]/g,''));return charsetMemo.get(id);};
const COMMON=/言|思|見|自分|何|今|人|私|俺|時間|気|前|手|目|声|顔|設定|変更|保存|出|来|行|事|話|分|中|大|上|下/g;
/* hits of common words per list for one script */
function charsetScores(buf){const out={};if(buf.length<12||buf.toString('latin1',0,4)!=='SC3\0')return out;const so=buf.readUInt32LE(4),ro=buf.readUInt32LE(8);if(so<12||ro<so||ro>buf.length)return out;
 for(const id of CHARSETS){const cs=charset(id);let hit=0;for(let q=so;q+4<=ro;q+=4){const at=buf.readUInt32LE(q);if(at<buf.length)hit+=(decodeString(buf,at,cs).text.match(COMMON)||[]).length;}out[id]=hit;}
 return out;}
/* another list must clearly beat the default sghd: a few common characters also turn up by chance in scrambled text */
const bestOf=sc=>{const base=sc.sghd||0;let best='sghd',score=base;for(const id of CHARSETS)if(id!=='sghd'&&(sc[id]||0)>score&&(sc[id]||0)>=base*1.2+3){score=sc[id];best=id;}return best;};
/* a game uses one list: decided once per script.mpk over a sample of scenes (a short menu scene alone can mislead) */
const gameMemo=new Map();
function gameCharset(file){const key=file+'|'+stat(file);if(gameMemo.has(key))return gameMemo.get(key);const sum={};
 try{const list=mpkList(file).filter(e=>SCX(e.name)&&e.size>4000);for(const e of list.filter((_,k)=>k%Math.max(1,Math.floor(list.length/12))===0).slice(0,12)){const sc=charsetScores(mpkRead(file,e));for(const id in sc)sum[id]=(sum[id]||0)+sc[id];}}catch{}
 const id=bestOf(sum);gameMemo.set(key,id);return id;}
const tagged=(file,e)=>{const b=mpkRead(file,e);b.magesCharset=gameCharset(file);return b;};
function pickCharset(buf){return charset(buf&&CHARSETS.includes(buf.magesCharset)?buf.magesCharset:bestOf(charsetScores(buf)));}
// MPK v2: "MPK\0", version 2.0, entry count (u64), index at 0x40 of 256-byte entries (compression, id, offset, size,
// unpacked size, 224-byte name).
const listMemo=new Map();
/* E577 the MPK index is a kit table: 256-byte entries {u32 compressed, 4, u64 offset, u64 packed, u64 size, name[224]} */
const MPK_TABLE={magic:'MPK\0',count:{at:8,type:'u32le'},entries:0x40,encoding:'latin1',validate:(e,size)=>e.size>=0,
 fields:[{name:'flags',type:'u32le'},{type:'skip',size:4},{name:'offset',type:'u64le'},{name:'size',type:'u64le'},{name:'unpacked',type:'u64le'},{name:'name',type:'cstr',size:224}]};
function mpkList(file){const key=file+'|'+stat(file);if(listMemo.has(key))return listMemo.get(key);let out=null;
 try{if(kit.head(file,8).readUInt16LE(6)===2){const l=kit.table(file,MPK_TABLE);if(l&&l.length)out=l.map(e=>({compressed:e.flags!==0,offset:e.offset,packed:e.size,size:e.unpacked,name:e.name}));}}catch{out=null;}
 listMemo.set(key,out);if(listMemo.size>16)listMemo.delete(listMemo.keys().next().value);return out;}
function mpkRead(file,e){const b=kit.readAt(file,e.offset,e.packed);return e.compressed?zlib.inflateSync(b):b;}
// One SC3 string as display lines: the speaker's name (if any) and the text, with ruby pairs and unknown glyphs counted.
function decodeString(b,q,cs,readings){let text='',name='',miss=0;const ruby=[];
 const glyph=()=>{if(q+1>=b.length){q=b.length;miss++;return '';}const i=b.readUInt16BE(q)&0x7fff;q+=2;const c=cs[i];if(c===undefined){miss++;return '';}return c;};
 while(q<b.length&&b[q]!==0xff){const c=b[q];
  if(c>=0xb0){q++;continue;}
  if(c>=0x80){if(q+1>=b.length)break;text+=glyph();continue;}
  q++;
  if(c===0)text+='\n';
  else if(c===1){while(q<b.length&&b[q]!==2&&b[q]!==0xff){if(b[q]<0x20)q++;else if(b[q]>=0x80)name+=glyph();else q++;}if(b[q]===2)q++;}
  else if(c===4||c===0x15){let t=b[q];if(!t)q++;else{while(q<b.length&&t){if(t&0x80)q+=2+((t&0x60)>>5);else q+=2;t=b[q];}q++;}}
  else if(c===0x0c||c===0x11||c===0x12||c===0x13)q+=2;
  else if(c===9){let base='',reading='';
   while(q<b.length&&b[q]!==0x0b&&b[q]!==0xff){if(b[q]===0x0a){q++;while(q<b.length&&b[q]!==0x0b&&b[q]!==0xff){if(b[q]>=0x80)reading+=glyph();else q++;}}else if(b[q]>=0x80)base+=glyph();else q++;}
   if(b[q]===0x0b)q++;if(base&&reading){
    ruby.push([base,reading]);readings?.push({start:text.length,end:text.length+base.length,reading});
   }
   text+=base;}
 }
 return {name,text,miss,ruby};}
/* MAGES voices. An expression is a run of tokens ending in the two bytes 00 00: a byte with 0x80 set is a number of
   1, 2, 3 or 5 bytes ((b & 0x60) >> 5 picks the size), any other token is an operator and its priority (2 bytes).
   Mes (01 0C type ...) shows string lineId: type 0 = character expression, u16 lineId; types 1 and 3 put the voice
   expression first (voice, character, u16 lineId). A voice is an index into USRDIR/voice.mpk (STEINS;GATE: 7159 ->
   OKA_0102.OGG), so a line's voice reference is "mpkvoice_<index>" and audio() lists voice.mpk under those names. */
function expr(b,q,end){const vals=[];let constant=true;for(let n=0;n<64&&q+1<end;n++){const t=b[q];
  if(t&0x80){const len=[1,2,3,5][(t&0x60)>>5];if(q+len>end)return null;let v=t&0x1f;if(len===2)v=b[q+1]|(t&0x1f)<<8;else if(len===3)v=b[q+1]|b[q+2]<<8|(t&0x1f)<<16;else if(len===5)v=b.readInt32LE(q+1);vals.push(v);q+=len;}
  else{if(t===0&&b[q+1]===0)return {q:q+2,vals,constant:constant&&vals.length===1};constant=false;q+=2;}}
 return null;}
function mesVoices(b,so,nstr,emit){const out=new Map();if(so<16)return out;const code=b.readUInt32LE(12);if(code<12||code>=so)return out;
 for(let i=code;i+3<so;i++){if(b[i]!==1||b[i+1]!==0x0c)continue;const type=b[i+2];if(type>3)continue;
  /* the lineId is the u16 after the expressions, followed by the next instruction (01 xx) */
  for(let k=type&1?2:1;k<=3;k++){let q=i+3,first=null,character=null,ok=true;for(let j=0;j<k;j++){const r=expr(b,q,so);if(!r){ok=false;break;}if(j===0)first=r;if(j===(type&1))character=r;q=r.q;}
   if(!ok||q+3>so)continue;const id=b.readUInt16LE(q);if(id>=nstr||b[q+2]!==1)continue;
   const voice=type&1&&first.vals.length===1&&first.vals[0]>=0?'mpkvoice_'+first.vals[0]:null;
   if(voice&&!out.has(id))out.set(id,voice);
   emit?.(i,id,first.constant?voice:null,character.constant?character.vals[0]:null);
   i=q+1;break;}}
 return out;}
// A string may be shown repeatedly with different Mes operands. The
// original translation index stays in string-table order, this model does not.
function semanticScript(buf,name){
 if(buf.length<16||buf.toString('latin1',0,4)!=='SC3\0')return null;
 const so=buf.readUInt32LE(4),ro=buf.readUInt32LE(8);
 if(so<16||ro<so||ro>buf.length||(ro-so)%4)return null;
 const cs=pickCharset(buf),out=require('./scenario-events.cjs').scenario(name);
 mesVoices(buf,so,(ro-so)/4,(pos,id,voice,actor)=>{
  const at=buf.readUInt32LE(so+4*id);
  if(at<ro||at>=buf.length)return;
  const readings=[],d=decodeString(buf,at,cs,readings);
  if(d.miss)return;
  const left=d.text.match(/^\n*/)[0].length;
  for(const span of readings){span.start-=left;span.end-=left;}
  out.message(pos,d.text.replace(/^\n+|\n+$/g,''),d.name,voice,{
   ...(actor!=null&&actor>=0&&{speakerId:String(actor)}),
   ...(readings.length&&{readings,ruby:d.ruby}),
  });
 });
 return out.result().model;
}
function parse(buf){const lines=[],ruby=[],anchors=[],voices=[];let miss=0,glyphs=0;
 if(buf.length<12||buf.toString('latin1',0,4)!=='SC3\0')return {lines,anchors,ruby,miss};
 const so=buf.readUInt32LE(4),ro=buf.readUInt32LE(8),cs=pickCharset(buf);if(so<12||ro<so||ro>buf.length)return {lines,anchors,ruby,miss};
 let vm=new Map();try{vm=mesVoices(buf,so,(ro-so)>>2);}catch{}
 for(let s=so;s+4<=ro;s+=4){const at=buf.readUInt32LE(s);if(at>=buf.length)continue;const d=decodeString(buf,at,cs);miss+=d.miss;glyphs+=d.name.length+d.text.length;
  if(d.name){lines.push('【'+d.name+'】');ruby.push(null);}
  const t=d.text.replace(/^\n+|\n+$/g,'');if(t){voices[lines.length]=vm.get((s-so)>>2)||null;lines.push(t);ruby.push(d.ruby.length?d.ruby:null);}}
 const out={lines,anchors,ruby,miss,glyphs};if(voices.some(Boolean))out.voices=lines.map((_,i)=>voices[i]||null);return out;}
const voiceMpk=file=>/(^|[\\/])voice[^\\/]*\.mpk$/i.test(file);
/* voice.mpk clips under "mpkvoice_<index>" (what the script plays) and under their own names */
function audio(file){if(!voiceMpk(file))return null;const l=mpkList(file);if(!l)return null;const out=[];
 l.forEach((e,i)=>{if(!/\.(?:ogg|wav|opus)$/i.test(e.name))return;const read=()=>mpkRead(file,e);out.push({name:'mpkvoice_'+i+'.ogg',read},{name:e.name,read});});return out;}
const scriptMpk=dir=>{for(const f of [path.join(dir,'USRDIR','script.mpk'),path.join(dir,'script.mpk')])if(fs.existsSync(f)&&mpkList(f))return f;return null;};
const SCX=n=>/\.scx$/i.test(n);
// Steam build 4434295, Simplified and Traditional Chinese. Their glyph lists differ from the Japanese lists.
const CHINESE_SCRIPTS=new Map([
 [4213402,'406f844602c009b378633a26a89120c5ca741cc2dff49b45df484dee3cf11be7'],
 [4339081,'961cb6d6c7f8932f43aec2432d3e18329afeaef574eecd3accbf621a887be1d2'],
]);
const HAN=/\p{Unified_Ideograph}/u,LATIN_PROSE=/[a-z]{2,}\s+[a-z]{2,}/i;
const languageMemo=new Map();
function scriptLanguage(file){const stamp=stat(file),key=file+'|'+stamp;if(languageMemo.has(key))return languageMemo.get(key);let language='';
 try{const list=mpkList(file).filter(e=>SCX(e.name)&&e.size>4000);let lines=0,kana=0,latin=0,miss=0,glyphs=0;
  for(const e of list.filter((_,i)=>i%Math.max(1,Math.floor(list.length/12))===0).slice(0,12)){
   const p=parse(tagged(file,e));lines+=p.lines.length;miss+=p.miss;glyphs+=p.glyphs||0;
   for(const t of p.lines){if(KANA.test(t))kana++;else if(!t.startsWith('【')&&!HAN.test(t)&&LATIN_PROSE.test(t.normalize('NFKC')))latin++;}}
  if(lines>0&&kana>=lines*.5&&miss<=glyphs*.01)language='ja';
  else if(latin>=100&&latin>=lines*.6&&kana<lines*.05&&miss<=glyphs*.01)language='other';
  else{const digest=CHINESE_SCRIPTS.get(Number(stamp.split('|',1)[0]));
   if(digest&&createHash('sha256').update(fs.readFileSync(file)).digest('hex')===digest)language='other';
   else if(miss>=32&&miss>glyphs*.1)language='unmapped';}
 }catch{}
 languageMemo.set(key,language);return language;}
const mages={
 id:'mages',hint:'USRDIR\\script.mpk',
 scenes(dir){const f=scriptMpk(dir);if(!f||scriptLanguage(f)!=='ja')return [];
  return mpkList(f).filter(e=>SCX(e.name)).map(e=>({name:e.name,read:()=>tagged(f,e)})).sort((a,b)=>a.name.localeCompare(b.name));},
 unsupported(dir){const f=scriptMpk(dir);const lang=f&&scriptLanguage(f);return lang==='other'?'SCRIPT_NOT_JAPANESE':lang==='unmapped'?'MAGES_UNMAPPED_GLYPHS':'';},
 REASONS:{SCRIPT_NOT_JAPANESE:'这个版本的 MAGES 剧本不是日文。Steam 版可在游戏属性中将语言改为日本語。'},
 archives:()=>[],
 sources:dir=>{const f=scriptMpk(dir);return f?[f]:[];},
 parse:buf=>{const p=parse(buf),o={lines:p.lines,anchors:p.anchors,ruby:p.ruby};if(p.voices)o.voices=p.voices;return o;},
 audio,
 test:()=>false,
 patchLines:()=>null,
 _internal:{mpkList,mpkRead,decodeString,parseSc3:parse,charset,pickCharset,charsetScores,gameCharset,CHARSETS,expr,mesVoices},
};
Object.assign(mages,require('./scenario-events.cjs').semanticReader(mages,semanticScript));
mages._internal.semanticScript=semanticScript;
module.exports=mages;
