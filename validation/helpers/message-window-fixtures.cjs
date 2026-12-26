// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
function u(n){const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b;}
function archive(dir,name,entry,data){
 const names=[].concat(entry);
 const header=Buffer.alloc(8);header.write('KIF');header.writeUInt32LE(names.length,4);
 const records=names.map((file,i)=>{
  const rec=Buffer.alloc(72);rec.write(file);rec.writeUInt32LE(8+names.length*72+i*data.length,64);rec.writeUInt32LE(data.length,68);return rec;
 });
 fs.writeFileSync(path.join(dir,name+'.int'),Buffer.concat([header,...records,...names.map(()=>data)]));
}
function cs2(dir,shift='550',direct=false,files,layout=[]){
 fs.mkdirSync(path.join(dir,'config'),{recursive:true});
 fs.writeFileSync(path.join(dir,'config/startup.xml'),'<SCREEN><width>1600</width><height>900</height></SCREEN>');
 archive(dir,'config',files||(direct?'meswnd01.xml':'meswnd.xml'),Buffer.from('<document><default><mes><script>window.fes</script><img00>msg</img00></mes></default></document>'));
 const lines=['#MACRO','PX 10','PY '+shift,'#DEFINE','PLANE pl','STRING8 str','STRING8 name',
  '#OBJECT VRAM POS2 SIZE2 PRI DISP PARENT','str 0,5050 $str900:13 $str900:13 58000 0 pl',
  '#OBJECT VRAM POS2 SIZE2 PRI DISP PARENT','name 0,5000 $str900:14 $str900:14 58000 0 pl',
  ...(layout.length?['#STRLAYOUT','str reset',...layout]:[]),
  '#MES_SHIFT','if (\\0==0)','\\94 = PX','\\95 = PY','endif','pl pos \\94 \\95'];
 if(direct)lines.splice(lines.indexOf('#MES_SHIFT')+1,5,'pl pos PX PY');
 const script=Buffer.from(lines.map(l=>direct?l.replace(/\bpl\b/g,'pl_base'):l).join('\n'));
 const pack=zlib.deflateSync(script);
 archive(dir,'fes','window.fes',Buffer.concat([Buffer.from('FES\0'),u(pack.length),u(script.length),u(0),pack]));
 const frame=(next,id,x,y,w,h)=>Buffer.concat([u(next),u(id),Buffer.from('stdinfo\0'),u(0),u(40),u(w),u(h),u(32),u(x),u(y),u(1600),u(350),u(1),u(x),u(y)]);
 archive(dir,'image01','msg.hg3',Buffer.concat([Buffer.from('HG-3'),u(12),u(768),frame(64,14,400,60,300,48),frame(0,13,350,120,950,155)]));
}
// Minimal Lua 5.1 prototype with literal window tables and the two system text layers.
function legacy(dir,x=140){
 const str=s=>Buffer.concat([u(s.length+1),Buffer.from(s+'\0')]);
 const pool=[],k=v=>{if(!pool.includes(v))pool.push(v);return pool.indexOf(v);};
 const code=[],op=(o,a,b,c)=>code.push(u(o|(a<<6)|(b<<23)|(c<<14)));
 function value(a,v){op(1,a,0,k(v));}
 for(const [name,n] of [['APP_INTERNAL_WIDTH',1280],['APP_INTERNAL_HEIGHT',720]]){value(0,n);op(7,0,0,k(name));}
 for(const [name,left,top] of [['MswPos',0,535],['TxtPos',x,590],['NamePos',280,550]]){
  op(5,0,0,k('g_MenuMsgWin'));op(10,1,0,3);
  for(const [field,n] of [['x',left],['y',top],['move',185]])op(9,1,256+k(field),256+k(n));
  op(9,0,256+k(name),1);
 }
 for(const [layer,field,w,h] of [['Txt01','TxtPos',860,140],['Name01','NamePos',440,34]]){
  op(11,6,4,256+k('insertTextLayer'));['system',layer,w,h,0,0,0,0,0,0].forEach((v,i)=>value(i+8,v));op(28,6,12,1);
  op(11,6,4,256+k('setParam'));value(8,'system');value(9,layer);op(5,10,0,k('LUA_PARAM_POS'));
  for(const [r,key] of [[11,'x'],[12,'y']]){op(6,r,0,256+k(field));op(6,r,r,256+k(key));}
  value(13,0);value(14,0);op(28,6,9,1);
 }
 const data=Buffer.concat([Buffer.from('1b4c75615100010404040800','hex'),Buffer.alloc(16),u(code.length),...code,u(pool.length),
 ...pool.map(v=>{if(typeof v==='string')return Buffer.concat([Buffer.from([4]),str(v)]);const b=Buffer.alloc(9);b[0]=3;b.writeDoubleLE(v,1);return b;}),Buffer.alloc(16)]);
 const entry=Buffer.concat([u(data.length),u(0),Buffer.from('LegacyGame.lua\0','utf16le')]);
 fs.writeFileSync(path.join(dir,'Script.arc'),Buffer.concat([u(1),u(entry.length),entry,data]));
}
// A window as a game in several languages has it: another order of columns, two text objects under one header, the frames in the
// second picture of the window and in a pack named after what is in it, a counter kept before the position is chosen.
function cs2Languages(dir,layout=[]){
 cs2(dir);fs.rmSync(path.join(dir,'image01.int'));
 archive(dir,'config','meswnd01.xml',Buffer.from('<document><default><mes><script>window.fes</script><img00>base.hg3</img00><img01>parts.hg3</img01></mes></default></document>'));
 const lines=['#MACRO','PX 0','PY 460','#DEFINE','PLANE pl','STRING8 str','STRING8 strsub',
  '#OBJECT SIZE2 VRAM POS2 DISP PRI','pl $str901:0 0,0 $str901:0 0 60000',
  '#OBJECT SIZE2 VRAM POS2 DISP PRI PARENT','str $str901:10 0,5768 $str901:10 0 60300 pl','strsub $str901:10 0,5968 $str901:10 0 60500 pl',
  '#STRLAYOUT',...layout,'str reset',
  '#MES_SHIFT','\\130 = \\0','if (\\0==0)','\\94 = PX','\\95 = PY','else','\\94 = PX','\\95 = \\2','endif','pl pos \\94 \\95'];
 const script=Buffer.from(lines.join('\r\n')),pack=zlib.deflateSync(script);
 archive(dir,'fes','window.fes',Buffer.concat([Buffer.from('FES\0'),u(pack.length),u(script.length),u(0),pack]));
 archive(dir,'image_sys','parts.hg3',Buffer.concat([Buffer.from('HG-3'),u(12),u(768),u(0),u(10),Buffer.from('stdinfo\0'),u(0),u(40),u(780),u(110),u(32),u(250),u(120),u(1600),u(350),u(1),u(0),u(0)]));
}
module.exports={cs2,cs2Languages,legacy};
