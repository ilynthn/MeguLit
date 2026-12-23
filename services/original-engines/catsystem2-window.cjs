// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// A normal message window consists of a plane positioned by MES_SHIFT and two
// cropped HG-3 frames. The offscreen VRAM slots in the FES are not screen positions.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const limit=8<<20;
function frames(data){
 if(data.toString('ascii',0,4)!=='HG-3'||data.readUInt32LE(4)!==12)return null;
 const out=new Map();
 for(let p=12;p+64<=data.length;p+=data.readUInt32LE(p)){
  const next=data.readUInt32LE(p),id=data.readUInt32LE(p+4);
  if(out.has(id)||data.toString('latin1',p+8,p+16)!=='stdinfo\0'||data.readUInt32LE(p+20)!==40)return null;
  out.set(id,{w:data.readUInt32LE(p+24),h:data.readUInt32LE(p+28),x:data.readInt32LE(p+36),y:data.readInt32LE(p+40)});
  if(!next)return out;
  if(next<64)return null;
 }
 return null;
}
module.exports=function messageWindow(dir){
 const {kif,gameKey}=require('./catsystem2.cjs')._internal;
 const xml=path.join(dir,'config','startup.xml');
 if(fs.statSync(xml).size>limit)return null;
 const screen=/<SCREEN>([^]*?)<\/SCREEN>/i.exec(fs.readFileSync(xml,'latin1'))?.[1]||'';
 const client=[Number(/<width>(\d+)<\/width>/i.exec(screen)?.[1]),Number(/<height>(\d+)<\/height>/i.exec(screen)?.[1])];
 const key=gameKey(dir);
 function read(files,name,fallback){
  const entries=files.flatMap(f=>kif(path.join(dir,f),key));
  let matches=entries.filter(e=>e.name.toLowerCase()===name.toLowerCase());
  if(!matches.length&&fallback)matches=entries.filter(e=>fallback.test(e.name));
  return matches.length===1&&matches[0].size<=limit?matches[0].read():null;
 }
 const config=read(['config.int'],'meswnd.xml',/^meswnd\d+\.xml$/i)?.toString('utf8').replace(/<!--[^]*?-->/g,'');
 const mes=/<default>\s*<mes>([^]*?)<\/mes>/i.exec(config)?.[1];
 const script=/<script>([^<]+)<\/script>/i.exec(mes)?.[1];
 const image=/<img00>([^<]+)<\/img00>/i.exec(mes)?.[1];
 if(!script||!image)return null;
 const fes=read(['fes.int'],script);
 if(!fes||fes.toString('latin1',0,4)!=='FES\0'||fes.readUInt32LE(4)!==fes.length-16)return null;
 const content=zlib.inflateSync(fes.subarray(16),{maxOutputLength:limit});
 if(content.length!==fes.readUInt32LE(8))return null;
 const code=content.toString('latin1').replace(/\r/g,'');
 const direct=/(?:^|\n)#MES_SHIFT\n(pl(?:_base)?) pos PX PY\s*(?:#|$)/.exec(code);
 if(!direct&&!/^#MES_SHIFT\nif \(\\0==0\)\n\\94 = PX\n\\95 = PY\n[^#]*?^pl pos \\94 \\95$/m.test(code))return null;
 const parent=direct?.[1]||'pl';
 const x=Number(/^PX (\d+)$/m.exec(code)?.[1]),y=Number(/^PY (\d+)$/m.exec(code)?.[1]);
 const images=fs.readdirSync(dir).filter(n=>/^image\d*\.int$/i.test(n));
 const data=read(images,/\.hg3$/i.test(image)?image:image+'.hg3');
 const areas=data&&frames(data);
 function area(role){
  const rows=[...code.matchAll(/^#OBJECT VRAM POS2 SIZE2 PRI DISP PARENT\n(str|name) \d+,\d+ \$str900:(\d+) \$str900:\2 \d+ 0 (pl(?:_base)?)$/gm)].filter(m=>m[1]===role&&m[3]===parent);
  const frame=rows.length===1&&areas?.get(Number(rows[0][2]));
  return frame&&{...frame,client,x:x+frame.x,y:y+frame.y};
 }
 /* the text of the window: its sizes (the player's setting; the middle one until it is changed), the gap between two rows and the
    room kept free at the right; "move" is where the first character starts. `text` is what the reader sets the hidden line by
    (web/reader/modules/text-place.js placeBand) */
 const own=n=>new RegExp('^str layout '+n+'((?: \\d+)+)$','m').exec(code)?.[1].trim().split(' ').map(Number);
 const sizes=own('size'),margin=own('margin'),[dx,dy]=own('move')||[0,0],dialogueArea=area('str');
 const size=sizes?.[sizes.length>>1];
 if(dialogueArea&&size>=8&&size<=dialogueArea.h&&margin?.length===4&&margin[2]<dialogueArea.w/2&&dx<dialogueArea.w/4&&dy<dialogueArea.h/2)
  dialogueArea.text={x:dialogueArea.x+dx,y:dialogueArea.y+dy,w:dialogueArea.w-dx-margin[2],size,step:size+margin[1]};
 return {dialogueArea,speakerArea:area('name')};
};
