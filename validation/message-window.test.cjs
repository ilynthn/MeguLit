// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const {profileFor}=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs');
function folder(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'message-window-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
function profile(engine,dir,on=true,extra={}){
 return profileFor({engine,folder:dir,user:{draw:{messageWindow:on},...extra}});
}
function u(n){const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b;}
function archive(dir,name,entry,data){
 const b=Buffer.alloc(80);b.write('KIF');b.writeUInt32LE(1,4);b.write(entry,8);
 fs.writeFileSync(path.join(dir,name+'.int'),Buffer.concat([b.subarray(0,72),u(80),u(data.length),data]));
}
function cs2(dir,shift='550'){
 fs.mkdirSync(path.join(dir,'config'),{recursive:true});
 fs.writeFileSync(path.join(dir,'config/startup.xml'),'<SCREEN><width>1600</width><height>900</height></SCREEN>');
 archive(dir,'config','meswnd.xml',Buffer.from('<document><default><mes><script>window.fes</script><img00>msg</img00></mes></default></document>'));
 const script=Buffer.from(['#MACRO','PX 10','PY '+shift,'#DEFINE','PLANE pl','STRING8 str','STRING8 name',
  '#OBJECT VRAM POS2 SIZE2 PRI DISP PARENT','str 0,5050 $str900:13 $str900:13 58000 0 pl',
  '#OBJECT VRAM POS2 SIZE2 PRI DISP PARENT','name 0,5000 $str900:14 $str900:14 58000 0 pl',
  '#MES_SHIFT','if (\\0==0)','\\94 = PX','\\95 = PY','endif','pl pos \\94 \\95'].join('\n'));
 const pack=zlib.deflateSync(script);
 archive(dir,'fes','window.fes',Buffer.concat([Buffer.from('FES\0'),u(pack.length),u(script.length),u(0),pack]));
 const frame=(next,id,x,y,w,h)=>Buffer.concat([u(next),u(id),Buffer.from('stdinfo\0'),u(0),u(40),u(w),u(h),u(32),u(x),u(y),u(1600),u(350),u(1),u(x),u(y)]);
 archive(dir,'image01','msg.hg3',Buffer.concat([Buffer.from('HG-3'),u(12),u(768),frame(64,14,400,60,300,48),frame(0,13,350,120,950,155)]));
}
test('CatSystem2 maps each HG-3 text surface through the FES window plane before blanking dialogue',t=>{
 const dir=folder(t);cs2(dir);
 assert.equal(profile('catsystem2',dir,false).placement.dialogueArea,null);
 const p=profile('catsystem2',dir);
 assert.deepEqual(p.placement.dialogueArea,{client:[1600,900],x:360,y:670,w:950,h:155});
 assert.deepEqual(p.placement.speakerArea,{client:[1600,900],x:410,y:610,w:300,h:48});
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:p}).glyphTrial,false);
 const calibrated={client:[1280,720],x:15,y:480,w:1100,h:190};
 const custom=profile('catsystem2',dir,true,{placement:{dialogueArea:calibrated}});
 assert.deepEqual(custom.placement.dialogueArea,calibrated);
 assert.equal(custom.hide.glyphTrial,null);
 const bad=folder(t);cs2(bad,'variable');
 assert.equal(profile('catsystem2',bad).hide.glyphTrial,null);
 assert.equal(profile('catsystem2',bad).placement.dialogueArea,null);
});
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
test('AdvHD places the message and name layers from Lua without executing the game',t=>{
 const dir=folder(t);legacy(dir);
 assert.equal(profile('advhd',dir,false).hide.glyphTrial,null);
 const p=profile('advhd',dir);
 assert.deepEqual(p.placement.dialogueArea,{client:[1280,720],x:140,y:590,w:860,h:130});
 assert.deepEqual(p.placement.speakerArea,{client:[1280,720],x:280,y:550,w:440,h:34});
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:p}).glyphTrial,false);
 assert.equal(profile('advhd',dir,true,{hide:{glyphTrial:null}}).hide.glyphTrial,null);
 legacy(dir,1235);
 assert.equal(profile('advhd',dir).hide.glyphTrial,null);
 fs.truncateSync(path.join(dir,'Script.arc'),16);
 assert.equal(profile('advhd',dir).placement.dialogueArea,null);
});

test('the reader scales both authored windows to the game viewport and releases the previous one', {skip:!require('../services/cardinal/cdp.cjs').findBrowser()},async t=>{
 const a=folder(t),b=folder(t);cs2(a);legacy(b);
 const events=[profile('catsystem2',a),profile('advhd',b),profile('advhd',b,false)].map((gameProfile,i)=>({
  gameProfile,hookActive:true,hookSequence:i+1,hookSource:'テストの台詞です'+i,hookSourceOrigin:'live'
 }));
 const boxes=await require('./helpers/script-layout-reader.cjs')(events);
 const rect=({x,y,w})=>[x,y,w];
 assert.deepEqual(rect(boxes[0]),[288,536,760]);
 assert.deepEqual(rect(boxes[1]),[140,590,860]);
 assert.notDeepEqual(rect(boxes[2]),rect(boxes[1]));
});
