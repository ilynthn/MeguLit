// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const sc=require('../services/original-engines/scenes.cjs');
const u=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const wide=n=>Buffer.concat([u(n),u(0)]);
const sha=b=>crypto.createHash('sha1').update(b).digest();
const str=s=>Buffer.concat([u(-s.length-1),Buffer.from(s+'\0','utf16le')]);
function game(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pak-story-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
function pak(files){
 const data=[],index=[str('../../../'),u(files.length)];
 let offset=0;
 for(const [name,b] of files){
  const info=Buffer.concat([wide(b.length),wide(b.length),u(0),sha(b),Buffer.alloc(5)]);
  data.push(wide(0),info,b);index.push(str(name),wide(offset),info);offset+=53+b.length;
 }
 const idx=Buffer.concat(index);
 return Buffer.concat([...data,idx,Buffer.of(0),u(0x5a6f12e1),u(4),wide(offset),wide(idx.length),sha(idx)]);
}
test('UE Pak delegates only Japanese story locres and leaves original namespaces, keys and markup intact',t=>{
 const dir=game(t),base=path.join(dir,'App','Content','Paks');
 fs.mkdirSync(base,{recursive:true});
 const file=path.join(base,'game.pak'),story='<red>あしたも来てね。</>';
 const ns=(name,text)=>Buffer.concat([str(name),u(1),str('line01'),u(42),str(text)]);
 const raw=Buffer.concat([u(2),ns('Settings','画面の明るさを変更'),ns('Dialogue',story)]);
 const data=pak([['audio.mp3',raw],['Content/Localization/Game/en/Game.locres',raw],['Content/Localization/Game/ja/Game.locres',raw]]);
 fs.writeFileSync(file,data);
 assert.equal(sc.detect(dir),'ue-locres');
 const scenes=sc.ENGINES['ue-locres'].scenes(dir);
 assert.equal(scenes.length,1);assert.deepEqual(scenes[0].read(),raw);
 assert.deepEqual(sc.read('ue-locres',dir)[0].lines,[story]);
 for(const at of [-45,-1,55]){
  const bad=Buffer.from(data);bad[at<0?data.length+at:2*(53+raw.length)+at]^=1;
  fs.writeFileSync(file,bad);assert.equal(sc.readable('ue-locres',dir),false);
 }
});
function re(files){
 const h=Buffer.alloc(16+48*files.length);h.write('KPKA');h[4]=4;h.writeUInt32LE(files.length,8);
 let offset=h.length;
 files.forEach((b,i)=>{
  const p=16+48*i;h.writeUInt32LE(i,p);h.writeUInt32LE(offset,p+8);
  h.writeUInt32LE(b.length,p+16);h.writeUInt32LE(b.length,p+24);offset+=b.length;
 });
 return Buffer.concat([h,...files]);
}
test('RE excludes plain USR settings, media and invalid records, retains the complete control stream',t=>{
 const dir=game(t),file=path.join(dir,'re_chunk_000.pak');
 const usr=t=>Buffer.concat([Buffer.from('USR\0'),Buffer.alloc(12),Buffer.from(t,'utf16le')]);
 const body=usr('今日もあの子に\x06会えるかな。\x1b'),ui=usr('あかるさを変更する\0');
 fs.writeFileSync(file,re([ui,body,Buffer.concat([Buffer.from('RIFF'),body])]));
 assert.deepEqual(sc.read('re-pak',dir).flatMap(s=>s.lines),['今日もあの子に会えるかな。']);
 assert.deepEqual(sc.ENGINES['re-pak'].scenes(dir).find(s=>s.read().equals(body)).read(),body);
 fs.writeFileSync(file,re([ui]));assert.equal(sc.readable('re-pak',dir),false);
 fs.writeFileSync(file,re([body]).subarray(0,-3));assert.equal(sc.readable('re-pak',dir),false);
});
