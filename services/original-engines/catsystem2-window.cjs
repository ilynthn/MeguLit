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
/* the window's FES script and the pictures it names: $str900 is <img00> of meswnd.xml, $str901 <img01>, and so on */
function windowScript(dir){
 const {kif,gameKey}=require('./catsystem2.cjs')._internal,key=gameKey(dir);
 function read(files,name,fallback){
  const entries=files.flatMap(f=>kif(path.join(dir,f),key));
  let matches=entries.filter(e=>e.name.toLowerCase()===name.toLowerCase());
  if(!matches.length&&fallback)matches=entries.filter(e=>fallback.test(e.name));
  return matches.length===1&&matches[0].size<=limit?matches[0].read():null;
 }
 const config=read(['config.int'],'meswnd.xml',/^meswnd\d+\.xml$/i)?.toString('utf8').replace(/<!--[^]*?-->/g,'');
 const mes=/<default>\s*<mes>([^]*?)<\/mes>/i.exec(config)?.[1];
 const script=/<script>([^<]+)<\/script>/i.exec(mes)?.[1];
 if(!script)return null;
 const fes=read(['fes.int'],script);
 if(!fes||fes.toString('latin1',0,4)!=='FES\0'||fes.readUInt32LE(4)!==fes.length-16)return null;
 const content=zlib.inflateSync(fes.subarray(16),{maxOutputLength:limit});
 if(content.length!==fes.readUInt32LE(8))return null;
 return {code:content.toString('latin1').replace(/\r/g,''),read,images:[...mes.matchAll(/<img0(\d)>([^<]*)<\/img0\1>/gi)].reduce((o,m)=>({...o,['$str90'+m[1]]:m[2]}),{})};
}
/* "#OBJECT <columns>" and one row for each object, a value for each column: {NAME:'str',SIZE2:'$str901:10',PARENT:'pl',...} */
function objects(code){
 return [...code.matchAll(/^#OBJECT ([^\n]+)\n((?:[^#\n][^\n]*\n)*)/gm)].flatMap(([,head,rows])=>{const columns=['NAME',...head.trim().split(/\s+/)];
  return rows.trim().split('\n').map(r=>r.trim().split(/\s+/)).filter(v=>v.length===columns.length).map(v=>Object.fromEntries(columns.map((c,i)=>[c,v[i]])));});
}
/* the font files the window sets its line in, the first is the one of the game's own language */
function windowFonts(dir){
 return [...(windowScript(dir)?.code||'').matchAll(/^str layout fontind \d+ (\S+\.(?:ttf|otf|ttc))$/gmi)].map(m=>m[1]);
}
function messageWindow(dir){
 const xml=path.join(dir,'config','startup.xml');
 if(fs.statSync(xml).size>limit)return null;
 const screen=/<SCREEN>([^]*?)<\/SCREEN>/i.exec(fs.readFileSync(xml,'latin1'))?.[1]||'';
 const client=[Number(/<width>(\d+)<\/width>/i.exec(screen)?.[1]),Number(/<height>(\d+)<\/height>/i.exec(screen)?.[1])];
 const window=windowScript(dir);if(!window)return null;
 const {code,read,images}=window;
 const direct=/(?:^|\n)#MES_SHIFT\n(pl(?:_base)?) pos PX PY\s*(?:#|$)/.exec(code);
 if(!direct&&!/^#MES_SHIFT\n(?:\\\d+ = \\0\n)*if \(\\0==0\)\n\\94 = PX\n\\95 = PY\n[^#]*?^pl pos \\94 \\95$/m.test(code))return null;
 const parent=direct?.[1]||'pl';
 const x=Number(/^PX (\d+)$/m.exec(code)?.[1]),y=Number(/^PY (\d+)$/m.exec(code)?.[1]);
 const packs=fs.readdirSync(dir).filter(n=>/^image\w*\.int$/i.test(n)),rows=objects(code),sheets=new Map();
 function sheet(name){
  if(!sheets.has(name)){const image=images[name]??(name[0]==='$'?'':name),data=image&&read(packs,/\.hg3$/i.test(image)?image:image+'.hg3');sheets.set(name,data?frames(data):null);}
  return sheets.get(name);
 }
 function area(role){
  const own=rows.filter(r=>r.NAME===role&&r.PARENT===parent&&r.POS2),at=own.length===1&&own[0].POS2===own[0].SIZE2&&/^([^:]+):(\d+)$/.exec(own[0].POS2);
  const frame=at&&sheet(at[1])?.get(Number(at[2]));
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
 return {dialogueArea,...(rows.some(r=>r.NAME==='name')||/^\w+ name$/m.test(code)?{speakerArea:area('name')}:{noSpeaker:true})};
}
module.exports=Object.assign(messageWindow,{windowFonts});
