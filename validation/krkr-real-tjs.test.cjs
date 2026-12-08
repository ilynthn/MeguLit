// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* native/krkrtext/script.inc on a real TJS2 engine. The other KiriKiri tests run the script through a TJS-to-JavaScript rewrite against
   JavaScript stand-ins; that cannot see a TJS syntax error or what the engine's own Layer really does (2026-12-08: getMainPixel returns a
   pixel's colour without its alpha, so an ink test on its top byte found no name on any plate; the stand-in had modelled it with alpha).
   Opt-in: set MEGULIT_KRKRZ to tvpwin32.exe of an official KiriKiri Z release (https://github.com/krkrz/krkrz/releases, 1.4.0r2 used here).
   The engine runs fixtures/krkr-real-tjs/startup.tjs from a temporary folder: it opens no window, loads no game and exits by itself. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const engine=process.env.MEGULIT_KRKRZ||'',root=path.join(__dirname,'..');
const utf16=t=>Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(t,'utf16le')]);
/* a Windows path as a KiriKiri storage name: file://./c/dir/ */
const storage=p=>{const f=path.resolve(p).replace(/\\/g,'/');return 'file://./'+f[0].toLowerCase()+f.slice(2)+(f.endsWith('/')?'':'/');};
function run(control){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-krkr-tjs-'));
 try{
  const inc=fs.readFileSync(path.join(root,'native/krkrtext/script.inc'),'utf8').replace(/\r\n/g,'\n'),a=inc.indexOf('LR"MGLT('),b=inc.lastIndexOf(')MGLT"');
  assert.ok(a>0&&b>a,'script.inc literal pieces');
  fs.writeFileSync(path.join(dir,'script.tjs'),utf16(inc.slice(a+8,b).split(/\)MGLT",? LR"MGLT\(/).join('')));
  fs.writeFileSync(path.join(dir,'startup.tjs'),utf16(fs.readFileSync(path.join(__dirname,'fixtures/krkr-real-tjs/startup.tjs'),'utf8').split('@DIR@').join(storage(dir))));
  fs.writeFileSync(path.join(dir,'ctl.txt'),utf16(control));
  const r=spawnSync(engine,[dir+path.sep],{timeout:60000,windowsHide:true,stdio:'ignore'});
  assert.equal(r.error,undefined,'engine ran');
  const out=fs.readFileSync(path.join(dir,'out.txt'));assert.deepEqual([out[0],out[1]],[0xff,0xfe]);
  return out.subarray(2).toString('utf16le').split(/\r?\n/).filter(Boolean);
 }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
}
const TP=require('../core/text-paths.cjs');
test('script.inc on a real KiriKiri Z engine: it parses, and draw.hideNames does to real layers what the stand-ins say',{skip:!engine||!fs.existsSync(engine)?'MEGULIT_KRKRZ not set':false},()=>{
 const lines=run('#cfg roles=0 embed=0 zh=1\r\n#hidename\r\n'),of=p=>lines.filter(l=>l.startsWith(p)).map(l=>l.slice(p.length)),rec=l=>TP.parseChars(l.replace(/^\S+ (?:rec|cleared|no speaker|next) /,''));
 assert.deepEqual(lines.filter(l=>l.startsWith('EXCEPTION')),[],'no TJS exception');
 /* A: KAG3 processCh with a name layer */
 assert.match(of('A eval ')[0],/^ok layers=2 /);assert.equal(of('A cfg ')[0],'roles=0 hideName=1 hideOn=1 nameHide=1');
 assert.match(of('A hidden: ')[0],/^name ink=0 body ink=0 /,'name and sentence drawn at opacity 0: not one pixel on their line layers');
 const a=lines.filter(l=>l.startsWith('A rec ')).map(rec);assert.deepEqual([a[0].role,a[0].hidden,a[0].text,a[0].color,a[0].rects.length],['name',true,'将臣','#ffe0f0',2]);
 assert.deepEqual([rec(lines.find(l=>l.startsWith('A cleared '))).text,rec(lines.find(l=>l.startsWith('A cleared '))).box],['',[0,0,0,0]]);
 assert.ok(Number(/name ink=(\d+)/.exec(of('A not asked: ')[0])[1])>0,'MeguLit not asking: the engine draws the name');assert.equal(a[1].hidden,false);
 /* B: a TextRender-style plate (parent is the base layer, left / top relative to its owner) */
 const taken=/plate ink=(\d+) .* drawn ink was (\d+)/.exec(of('B taken: ')[0]);assert.equal(Number(taken[1]),0,'nothing of the game\'s name left on the plate');assert.ok(Number(taken[2])>200);
 const b=lines.filter(l=>l.startsWith('B rec ')).map(rec);assert.deepEqual([b[0].role,b[0].id,b[0].hidden,b[0].text],['name','N:0',true,'【 将臣 】']);
 assert.ok(b[0].box[0]>=450&&b[0].box[0]<520&&b[0].box[1]>=830&&b[0].box[1]<860&&b[0].box[3]>20&&b[0].box[3]<=53,'the ink inside the plate at owner (0,817) + (450,13): '+b[0].box);
 assert.match(b[0].color,/^#e[c-f]d[c-f]f[c-f]$/,'the colour the name was drawn in (0xeedefe)');
 assert.deepEqual(rec(lines.find(l=>l.startsWith('B no speaker '))).box,[0,0,0,0]);assert.equal(rec(lines.find(l=>l.startsWith('B next '))).text,'【ムラサメ】');
 assert.match(of('B given back: ')[0],/^same pixels=1 ink=[1-9]/,'put back pixel for pixel');assert.deepEqual([b[1].hidden,b[1].box],[false,[450,830,792,53]]);
 assert.match(of('B taken again ')[0],/^ink=0 err=$/);
 /* what the plate costs: a take under 5 ms, the idle tick under 1 ms */
 const t=/whole take \(.*?\) ms=([\d.]+)/.exec(of('T ')[0]),idle=/empty plate ms=([\d.]+)/.exec(of('T ')[0]);
 assert.ok(Number(t[1])<5,'take '+t[1]+' ms');assert.ok(Number(idle[1])<1,'idle tick '+idle[1]+' ms');
});
