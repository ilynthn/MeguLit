// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E642 Luca System (Prototype's PC ports of Key / Visual Arts titles: files\SCRIPT.PAK). Family F4a.
   Format reference (read, not copied): wetor/LuckSystem (MIT) pak/pak.go, script/script.go, game/operator/{LB_EN,SP,util}.go.
     *.PAK   u32 header length, u32 file count, u32 id start, u32 block size, 4 × u32, u32 flags @0x20; the entry table
             starts at the first dword (from 0x20 on) equal to header length / block size (the first entry's offset in
             blocks): count × {u32 offset in blocks, u32 length}. Flag 0x200: names, NUL-separated, from the offset in
             the dword just before the table
     script  a list of code lines until the end: u16 length (with these 4 bytes), u8 opcode, u8 fixed-parameter flag,
             then length - 4 bytes (plus one pad byte when the length is odd). Flag 1 / 2: one / two u16 fixed params
             come first. The opcode numbers differ per title (LuckSystem loads them from a per-game OPCODE list), so the
             reader does not depend on them: MESSAGE is u16 voice id + the text, SELECT u16 × 4 + the text, and the text
             is, by title, a u16 character count + UTF-16LE (SP), a NUL-terminated UTF-8 / Shift-JIS string, or two of
             them (Japanese, then English: LB_EN). A code line whose first string after its leading u16s reads as
             Japanese or Chinese text is a shown line; the first such string is taken, in code order. */
const kit=require('./kit.cjs');

function list(file){const h=kit.head(file,0x400);if(h.length<0x28)return null;const hl=h.readUInt32LE(0),count=h.readUInt32LE(4),bs=h.readUInt32LE(12),flags=h.readUInt32LE(32);
 if(hl<0x28||hl>64<<20||!count||count>200000||!bs||hl%bs)return null;const size=kit.size(file),head=kit.readAt(file,0,hl);if(head.length<hl)return null;
 let p=32;while(p+4<=hl&&head.readUInt32LE(p)!==hl/bs)p+=4;if(p+count*8>hl)return null;
 const out=[];for(let i=0;i<count;i++){const offset=head.readUInt32LE(p+i*8)*bs,len=head.readUInt32LE(p+i*8+4);if(offset+len>size)return null;out.push({name:String(i),offset,size:len});}
 if(flags&0x200){let q=head.readUInt32LE(p-4);for(const e of out){const z=head.indexOf(0,q);if(z<0||z>hl)break;e.name=head.toString('latin1',q,z);q=z+1;}}
 return out;}
function codes(b){const out=[];let p=0;while(p+4<=b.length){const len=b.readUInt16LE(p);if(len<4||p+len>b.length)return null;out.push({op:b[p+2],fixed:b[p+3],raw:b.subarray(p+4,p+len)});p+=(len+1)&~1;}return p>=b.length-1?out:null;}
const TEXTY=/[ぁ-ゖァ-ヺ一-鿿]/,BAD=/[\u0000-\u0008\u000b\u000c\u000e-\u001f�]/;
/* the first string of a code line's parameters, if it is shown text: {bytes, enc} */
/* a byte string that reads as text in UTF-8, Shift-JIS or GBK */
const ok=t=>TEXTY.test(t)&&!BAD.test(t);
const readable=b=>{try{if(ok(new TextDecoder('utf-8',{fatal:true}).decode(b)))return true;}catch{}return ['shift_jis','gbk'].some(e=>ok(new TextDecoder(e).decode(b)));};
/* three passes over the parameter start (after the fixed params and up to four u16s): a u16-counted UTF-16 string that
   ends near the end of the line, then a C string that reads as UTF-8 / Shift-JIS / GBK text, then a NUL-terminated
   UTF-16 string */
function textOf(c){const r=c.raw,skip=c.fixed>=2?4:c.fixed?2:0,last=Math.min(skip+8,r.length-2);
 for(let s=skip;s<=last;s+=2){const L=r.readUInt16LE(s);if(L&&s+2+L*2<=r.length&&r.length-(s+2+L*2)<=12){const t=r.toString('utf16le',s+2,s+2+L*2);if(ok(t))return {text:t};}}
 for(let s=skip;s<=last;s+=2){const z=r.indexOf(0,s),bytes=r.subarray(s,z<0?r.length:z);if(bytes.length>=2&&bytes.some(x=>x>=0x80)&&!bytes.some(x=>x<0x20&&x!==0x0a)&&readable(bytes))return {bytes};}
 /* an ASCII name ("bg01") also reads as two CJK characters in UTF-16: such a string needs kana or a byte above 0x7F */
 for(let s=skip;s<=last;s+=2){let e=s;while(e+1<r.length&&!(r[e]===0&&r[e+1]===0))e+=2;if(e>s){const t=r.toString('utf16le',s,e);if(ok(t)&&(/[ぁ-ゖァ-ヺ]/.test(t)||r.subarray(s,e).some(x=>x>=0x80)))return {text:t};}}
 return null;}
function parse(buf){const b=Buffer.isBuffer(buf)?buf:Buffer.from(buf),cs=codes(b);if(!cs||!cs.length)return {lines:[],anchors:[]};const found=[];
 for(const c of cs){const t=textOf(c);if(t)found.push(t);}
 let dec=null;const raw=found.filter(x=>x.bytes).map(x=>x.bytes);if(raw.length){try{new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(raw.slice(0,4000)));dec=new TextDecoder('utf-8');}catch{dec=kit.decoder(raw);}}
 const lines=[];for(const x of found){let t=x.text??dec.decode(x.bytes);if(!TEXTY.test(t)||BAD.test(t))continue;t=kit.trimBoth(t.replace(/\$[A-Za-z]/g,''));if(t)lines.push(t);}
 return {lines,anchors:[]};}
const isScriptName=n=>!/^(_?varstr|_?varnum|_?cgmode|_?scrcnt|_?scenario|_?buildver|_?taskscr|_?tips)$/i.test(n);
const engine=kit.engine({id:'luca',hint:'files\\SCRIPT.PAK',
 archives:{name:/^script\.pak$/i,subs:['files',''],list:f=>{const l=list(f);return l&&l.length?l.filter(e=>isScriptName(e.name)):null;}},
 loose:{name:/^[A-Z0-9_]+$/,subs:['files/script']},parse,test:n=>/^[A-Z0-9_]+$/.test(n)});
// The SP and LB_EN opcode lists are different. Verify both the opcode
// (zero-based line in LuckSystem data/{SP,LB_EN}/OPCODE.txt) and all
// parameter boundaries before assigning a format to a script.
function message(code){
 const sp=code.op===0x22||code.op===0x25;
 if(!sp&&code.op!==0x1f&&code.op!==0x21)return null;
 const choice=code.op===(sp?0x25:0x21);
 const r=code.raw.subarray(2*Math.min(code.fixed,2)),at=choice?8:2,tail=choice?6:1;
 if(r.length<at+2+tail)return null;
 let text,en;
 if(sp){
  const end=at+2+r.readUInt16LE(at)*2;
  if(end+tail!==r.length)return null;
  text=r.toString('utf16le',at+2,end);
 }else{
  const jpEnd=r.indexOf(0,at),enEnd=r.length-tail-1;
  if(jpEnd<at||r.indexOf(0,jpEnd+1)!==enEnd)return null;
  try{
   const dec=new TextDecoder('utf-8',{fatal:true});
   text=dec.decode(r.subarray(at,jpEnd));
   en=dec.decode(r.subarray(jpEnd+1,enEnd));
  }catch{return null;}
 }
 if(!text.trim()||BAD.test(text))return null;
 return {sp,choice,text,en,id:r.readUInt16LE(0)};
}
function scriptScene(buf,name){
 const commands=codes(buf);
 if(!commands)return null;
 const messages=commands.map(message);
 const formats=new Set(messages.filter(Boolean).map(m=>m.sp));
 if(formats.size!==1)return null;
 const scene=require('./scenario-events.cjs').scenario(name);
 for(const [i,m] of messages.entries()){
  if(!m)continue;
  if(m.choice){
   // SELECT stores the result in a variable. Its first u16 isn't a jump.
   const options=m.text.split('$d'),en=m.en?.split('$d');
   scene.select(i,options.map((text,j)=>({text:text.trim(),
    ...(en?.length===options.length&&en[j]&&{langs:{en:en[j]}})})).filter(o=>o.text));
   continue;
  }
  const text=m.text.trim(),controls=[];
  for(let j=i+1;j<commands.length;j++){
   const {op,raw,fixed}=commands[j];
   if(raw.length!==2*Math.min(fixed,2))break;
   if(op===(m.sp?0x23:0x20))controls.push({at:text.length,type:'clear'});
   else if(m.sp&&op===0x24)controls.push({at:text.length,type:'wait'});
   else break;
  }
  scene.message(i,text,'',m.id&&m.id!==0xffff?String(m.id):null,{kind:'unknown',role:'body',
   ...(m.en&&{langs:{en:m.en}}),...(controls.length&&{controls})});
 }
 return scene.result().model;
}
/* The clips of one voice\*.PAK, for the voice catalog (game-voice.cjs), named by the number a message plays them with:
   member i answers to the header's first id + i (Fushi's luca_pak.h; checked on LOOPERS, whose 4568 clips are all plain Ogg).
   An older member is "OGGPAK\0", then {u32 rate, u32 length, Ogg stream}: the same line at several rates, the best one is kept. */
function audio(file){
 if(!/(?:^|[\\/])voice[^\\/]*\.pak$/i.test(file))return null;
 const l=list(file);
 if(!l)return null;
 const first=kit.readAt(file,8,4).readUInt32LE(0);
 return l.map((e,i)=>({name:'luca/'+(first+i)+'.ogg',read:()=>stream(kit.readAt(file,e.offset,e.size))}));
}
function stream(b){
 if(b.toString('latin1',0,7)!=='OGGPAK\0')return b;
 let best=null,rate=0;
 for(let p=7;p+8<=b.length;){
  const r=b.readUInt32LE(p),n=b.readUInt32LE(p+4);
  if(!n||p+8+n>b.length)break;
  if(r>rate){rate=r;best=b.subarray(p+8,p+8+n);}
  p+=8+n;
 }
 return best;
}
/* Opcode 0x24 of the 64-bit releases (LOOPERS): three u16 (code line, message number, voice number; 0 = none), then the text
   once per language: a positive count is that many UTF-16 units and a NUL, a negative one that many UTF-8 bytes and a NUL.
   A u8 and a u32 end the line, which must be used up exactly. */
function voicedMessage(code){
 if(code.op!==0x24||code.fixed!==3||code.raw.length<13)return null;
 const r=code.raw,texts=[];
 if(r.subarray(6,-5).every(x=>!x))return {text:'',voice:null};// a line that only clears the box
 let p=6;
 while(p+5<r.length){
  const n=r.readInt16LE(p),bytes=n<0?-n+1:n*2+2;
  p+=2;
  if(p+bytes>r.length-5)return null;
  texts.push(n<0?r.toString('utf8',p,p+bytes-1):r.toString('utf16le',p,p+bytes-2));
  p+=bytes;
 }
 if(p!==r.length-5||!texts.length||BAD.test(texts[0]))return null;
 const voice=r.readUInt16LE(4);
 // @name@ goes to the name plate, $[base$/reading$] is ruby, any other $ code is timing or size.
 const text=texts[0].replace(/\$\[(.*?)\$\/.*?\$\]/gs,'$1').replace(/\$(?:[A-Za-z]\d*|.)/gs,'').replace(/^\s*@[^@]*@/,'');
 return {text:text.trim(),voice:voice?'luca/'+voice:null};
}
/* Every message a script shows with the clip it plays. Only a script whose every 0x24 line reads this way counts. */
engine.voiceScenes=(dir,root,keyOf)=>{
 const scenes=[];
 for(const scene of engine.scenes(dir)){
  const messages=(codes(scene.read())||[]).filter(c=>c.op===0x24).map(voicedMessage);
  if(!messages.length||messages.some(m=>!m))continue;
  scenes.push({records:messages.filter(m=>m.text).map(m=>({kind:'dialogue',text:m.text,voice:m.voice}))});
 }
 if(!scenes.length)return;
 return require('./voice-ref.cjs').exactScenes(scenes,keyOf,voice=>voice);
};
module.exports={audio,voicedMessage,...require('./scenario-events.cjs').semanticReader(engine,scriptScene),engine,parse,list,codes};
