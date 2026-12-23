// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 (RPG Maker MV/MZ, a game nobody calibrated: Alt+H off and on again left the sentence on the page as the game's own
   text, with MeguLit's text over it). The page script withholds a message's glyphs only while it is drawn; a page shown once stayed
   shown until the next message. hide.webRehide (on for a game nobody calibrated): hiding again takes the glyphs off the page that
   is standing there. The real page script on a real canvas: a message window whose contents bitmap draws text, a face and an icon
   the way rpg_core.js does; what is asserted is the pixels of that bitmap, which is what the player sees. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const domTest=(name,fn)=>test(name,{skip:!chromium&&'playwright-core unavailable'},fn);
const {RPGM_SCRIPT}=require('../core/text-paths-rpgm.cjs'),W=require('../core/text-paths-web.cjs'),L=require('../core/text-paths-launch.cjs'),Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const {seededInput}=require('./helpers/kirikiri-seeded.cjs');
let browser;
test.before(async()=>{if(chromium)browser=await chromium.launch({channel:'msedge',headless:true});});
test.after(async()=>{await browser?.close();});

/* the parts of rpg_core.js / rpg_windows.js the page script works on: a Bitmap over a canvas, a message window typing on it */
const RUNTIME=String.raw`
var reports=[];window.__megulitReport=function(s){reports.push(JSON.parse(s));};
var Utils={RPGMAKER_NAME:'MV'};
var stage=document.createElement('canvas');stage.width=816;stage.height=624;document.body.appendChild(stage);
var Graphics={width:816,height:624,_canvas:stage};
function Bitmap(w,h){this._canvas=document.createElement('canvas');this._canvas.width=w;this._canvas.height=h;this._context=this._canvas.getContext('2d',{willReadFrequently:true});/* one rasteriser for every draw: a canvas read back often is moved off the GPU, and its text is then drawn with other edges */this.width=w;this.height=h;
 this.fontFace='sans-serif';this.fontSize=28;this.fontBold=false;this.fontItalic=false;this.textColor='#ffffff';this.outlineColor='rgba(0,0,0,0.5)';this.outlineWidth=4;this.paintOpacity=255;this.dirty=0;}
Bitmap.prototype._setDirty=function(){this.dirty++;};
Bitmap.prototype.measureTextWidth=function(t){var c=this._context;c.save();c.font=this.fontSize+'px '+this.fontFace;var w=c.measureText(t).width;c.restore();return w;};
Bitmap.prototype.drawText=function(text,x,y,maxWidth,lineHeight,align){var c=this._context,ty=y+lineHeight-(lineHeight-this.fontSize*0.7)/2;c.save();c.font=this.fontSize+'px '+this.fontFace;c.textBaseline='alphabetic';
 c.strokeStyle=this.outlineColor;c.lineWidth=this.outlineWidth;c.lineJoin='round';c.strokeText(text,x,ty,maxWidth);c.fillStyle=this.textColor;c.fillText(text,x,ty,maxWidth);c.restore();this._setDirty();};
Bitmap.prototype.clearRect=function(x,y,w,h){this._context.clearRect(x,y,w,h);this._setDirty();};
Bitmap.prototype.clear=function(){this.clearRect(0,0,this.width,this.height);};
Bitmap.prototype.fillRect=function(x,y,w,h,color){var c=this._context;c.save();c.fillStyle=color;c.fillRect(x,y,w,h);c.restore();this._setDirty();};
Bitmap.prototype.blt=function(source,sx,sy,sw,sh,dx,dy,dw,dh){dw=dw||sw;dh=dh||sh;this._context.globalCompositeOperation='source-over';this._context.drawImage(source._canvas,sx,sy,sw,sh,dx,dy,dw,dh);this._setDirty();};
function Window_Base(x,y,w,h){this.x=x;this.y=y;this.width=w;this.height=h;this.visible=true;this.openness=255;this.contents=new Bitmap(w-36,h-36);
 this._windowContentsSprite={worldTransform:{tx:x+18,ty:y+18}};this.worldTransform={tx:x,ty:y};}
Window_Base.prototype.isOpen=function(){return this.openness>=255;};
Window_Base.prototype.processEscapeCharacter=function(){};
function Window_Message(){Window_Base.call(this,0,444,816,180);}
Window_Message.prototype=Object.create(Window_Base.prototype);Window_Message.prototype.constructor=Window_Message;
var face=new Bitmap(144,144);face.fillRect(0,0,144,144,'#3366cc');var icon=new Bitmap(32,32);icon.fillRect(0,0,32,32,'#ffcc00');
var $gameMessage={_t:'',allText:function(){return this._t;},isChoice:function(){return false;}};
Window_Message.prototype.startMessage=function(){this._textState={index:0,text:$gameMessage.allText(),x:168,y:0,height:36};this.newPage(this._textState);};
Window_Message.prototype.newPage=function(ts){this.contents.clear();this.contents.blt(face,0,0,144,144,0,0);ts.x=168;ts.y=0;};
/* types up to n characters; '*' is an icon, as \I[n] draws one in the middle of the text */
Window_Message.prototype.updateMessage=function(n){var ts=this._textState;if(!ts)return false;n=n||1e9;
 while(ts.index<ts.text.length&&n-->0){var c=ts.text[ts.index++];if(c==='*'){this.contents.blt(icon,0,0,32,32,ts.x+2,ts.y+2);ts.x+=36;continue;}
  var w=this.contents.measureTextWidth(c);this.contents.drawText(c,ts.x,ts.y,w*2,ts.height);ts.x+=w;}
 if(ts.index>=ts.text.length){this._textState=null;this.startPause();}return true;};
Window_Message.prototype.startPause=function(){this.paused=true;};
Window_Message.prototype.terminateMessage=function(){};
var msg=new Window_Message(),SceneManager={_scene:{children:[msg]}};
/* what the player sees of the page: every pixel, and how much of it is not the face (the glyphs and the icon) */
function page(){var cv=msg.contents._canvas,d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data,ink=0,faceInk=0;
 for(var i=3;i<d.length;i+=4){var x=(i>>2)%cv.width;if(d[i]){if(x<144)faceInk++;else ink++;}}return {all:cv.toDataURL(),ink:ink,face:faceInk};}
function body(){return reports.filter(function(r){return r.rects&&r.rects.length&&!r.role;}).pop();}
`;
async function rig(cfg){
 const page=await browser.newPage({viewport:{width:816,height:624}});
 await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
 await page.addScriptTag({content:RUNTIME});await page.addScriptTag({content:RPGM_SCRIPT});
 await page.evaluate(c=>{__megulitRpgm.config(c);},{roles:true,...cfg});
 const run=(f,a)=>page.evaluate(f,a);
 return {run,close:()=>page.close(),
  say:(t,n)=>run(([t,n])=>{$gameMessage._t=t;msg.startMessage();msg.updateMessage(n);return page();},[t,n]),
  type:n=>run(n=>{msg.updateMessage(n);return page();},n),
  hide:on=>run(on=>{__megulitRpgm.hide(on);return {...page(),hidden:(body()||{}).hidden,text:(body()||{}).text,dirty:msg.contents.dirty};},on)};
}
const LINE='今日は晴れ';

domTest('the sentence on the page is hidden again when the original is hidden again; off (the kernel) it stays the game\'s',async()=>{
 const plain=await rig({}),shownPage=await plain.say(LINE);await plain.close();
 assert.ok(shownPage.ink>500&&shownPage.face===144*144,'the page as the game draws it: text beside the face');
 for(const rehide of [false,true]){
  const r=await rig({rehide});
  try{
   await r.hide(true);const hidden=await r.say(LINE);assert.equal(hidden.ink,0,'drawn hidden: no glyph');assert.equal(hidden.face,144*144);
   const shown=await r.hide(false);assert.equal(shown.all,shownPage.all,'Alt+H: the page is the game\'s, pixel for pixel');assert.equal(shown.hidden,false);
   const again=await r.hide(true);
   if(!rehide){assert.equal(again.all,shownPage.all,'the kernel: a page that is shown stays shown');assert.equal(again.hidden,false);continue;}
   assert.equal(again.ink,0,'no glyph of the sentence is left on the page');assert.equal(again.all,hidden.all,'the face stays, pixel for pixel');
   assert.equal(again.hidden,true,'the reader is told the line is hidden: it draws it');assert.equal(again.text,LINE);
   assert.ok(again.dirty>shown.dirty,'the bitmap is marked changed: its texture is sent again');
   assert.equal((await r.hide(false)).all,shownPage.all,'shown once more: as the game drew it');
   assert.equal((await r.hide(true)).ink,0,'and hidden once more');
   const next=await r.say('次の頁');assert.equal(next.ink,0,'the next message is hidden as always');
  }finally{await r.close();}
 }
});

domTest('a page that started while the original was shown is hidden too, with its face and the icon in its text left alone',async()=>{
 /* the outline: 4 as the engine ships, and 12, where the icon the game draws after a glyph covers part of that glyph's outline
    (2026-12-23, CI: with the runner's font the engine's own 4 already reached the icon, and showing the page again drew the
    outline over the icon instead of under it) */
 for(const outline of [4,12]){
 const r=await rig({rehide:true});
 try{
  await r.run(o=>{Bitmap.prototype.outlineWidth=o;msg.contents.outlineWidth=o;},outline);
  const shown=await r.say('薬*を拾った');assert.ok(shown.ink>500);
  const iconOnly=await r.run(()=>{const b=new Bitmap(msg.contents.width,msg.contents.height);b.blt(face,0,0,144,144,0,0);const x=168+b.measureTextWidth('薬')+2;b.blt(icon,0,0,32,32,x,2);
   const d=b._context.getImageData(0,0,b.width,b.height).data;let ink=0;for(let i=3;i<d.length;i+=4)if(d[i]&&(i>>2)%b.width>=144)ink++;return {all:b._canvas.toDataURL(),ink};});
  const hidden=await r.hide(true);assert.equal(hidden.all,iconOnly.all,'only the glyphs are gone: the face and the icon are where the game drew them');
  assert.equal(hidden.hidden,true);assert.equal(hidden.text,'薬を拾った');
  const back=await r.hide(false);assert.equal(back.all,shown.all,'shown again: the game\'s page, pixel for pixel (outline '+outline+')');
  assert.ok(back.dirty>hidden.dirty,'the bitmap is marked changed: its texture is sent again');
  assert.equal((await r.hide(true)).all,iconOnly.all,'and hidden once more');assert.equal((await r.hide(false)).all,shown.all,'and shown once more');
 }finally{await r.close();}
 }
});

domTest('typing that goes on while the original is shown is hidden with the rest, and typing after that is withheld',async()=>{
 const plain=await rig({}),whole=await plain.say(LINE);await plain.close();
 const r=await rig({rehide:true});
 try{
  await r.hide(true);assert.equal((await r.say(LINE,2)).ink,0);
  assert.ok((await r.hide(false)).ink>0);const four=await r.type(2);assert.ok(four.ink>0);
  const hidden=await r.hide(true);assert.equal(hidden.ink,0,'the four characters typed so far are off the page');
  assert.equal((await r.type(9)).ink,0,'the rest of the sentence is drawn hidden');
  assert.equal((await r.run(()=>body())).hidden,true);assert.equal((await r.run(()=>body())).text,LINE);
  assert.equal((await r.hide(false)).all,whole.all,'shown: the whole sentence as the game draws it');
 }finally{await r.close();}
});

domTest('what cannot be put back is left the game\'s: something else was drawn on the page while it was shown',async()=>{
 const r=await rig({rehide:true});
 try{
  await r.hide(true);await r.say(LINE);await r.hide(false);
  const drawn=await r.run(()=>{msg.contents.fillRect(400,100,60,20,'#ff0000');return page();});
  const again=await r.hide(true);assert.equal(again.all,drawn.all,'the page is not touched');assert.equal(again.hidden,false,'and the reader is told the game draws the line');
  assert.equal((await r.say('次の頁')).ink,0,'the next message is hidden');
 }finally{await r.close();}
});

test('the key is on for a game nobody calibrated, whatever its engine, off for a calibrated one and the kernel, and reaches the page script',t=>{
 for(const input of [{engine:'rpgmaker'},{engine:'tyrano'},{exe:'D:/g/Unknown.exe'}]){
  assert.equal(Profiles.profileFor(input).hide.webRehide,true,JSON.stringify(input));assert.equal(seededInput(input).hide.webRehide,false,'a seed knows it: '+JSON.stringify(input));}
 assert.equal(Profiles.profileFor({}).hide.webRehide,false);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-rpgm-rehide-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(root,file),'');
 const cfgOf=profile=>{
  const spawn=()=>{const c=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),exitCode:null});c.stdin.on('data',()=>{});c.stdin.on('finish',()=>{if(c.exitCode===null){c.exitCode=0;c.emit('exit',0);c.emit('close',0);}});return c;};
  const h=new HookNative({native:root,hook:root,logs:root},()=>{},spawn);clearInterval(h.timer);h.trace=()=>{};t.after(()=>h.stop());
  h.configure({hookAutoStart:true,bindEnabled:true,hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:123,gameStarted:'639000000000000001',gameHwnd:'789',processName:'game'});
  h.setProfile(profile,{engine:profile.engine});const web=new W.WebTextPath({port:1});L.attach({path:'web',session:web},h);h.drawSync();return web.drawCfg;};
 assert.equal(cfgOf(Profiles.profileFor({engine:'rpgmaker'})).rehide,true);
 assert.equal('rehide' in cfgOf(seededInput({engine:'rpgmaker'})),false,'a calibrated game: the page script is configured as before');
});
