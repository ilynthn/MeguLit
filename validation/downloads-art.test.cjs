// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { steamHero } = require('../services/detail-banner.cjs');

test('download art prefers a local capsule for rows and a separate logo on the wide background', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'download-art-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const add = (dir, name) => {
    const dest = path.join(root,'appcache','librarycache','731',dir);
    fs.mkdirSync(dest,{ recursive:true });
    fs.writeFileSync(path.join(dest,name),name);
  };
  const read = format => steamHero('', { appid:'731', findSteam:async () => root, format });
  const name = img => Buffer.from(img.data,'base64').toString();
  add('aa','library_hero_blur.jpg');
  add('bb','logo.png');
  assert.equal(await read('lead'),null);
  add('cc','library_header_japanese.jpg');
  const capsule = await read('lead');
  assert.ok(capsule, 'a local header in a hash directory is usable without a library hero');
  assert.equal(name(capsule),'library_header_japanese.jpg');
  assert.equal((await read('lead')).logo,undefined);
  add('dd','library_hero.jpg');
  const lead = await read('lead'), row = await read('download');
  assert.equal(name(lead),'library_hero.jpg');
  assert.equal(name(lead.logo),'logo.png');
  assert.equal(name(row),'library_header_japanese.jpg');
  assert.equal(row.logo,undefined);
  assert.equal((await read()).logo,undefined);
});

test('uninstalled downloads resolve a unique built-in title locally and a known work via its official release', async t => {
  const { banner } = require('../services/detail-banner.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-art-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const folder = path.join(root,'appcache','librarycache','412830');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'header.jpg'),'local');
  const urls = [], opts = {findSteam:async()=>root,
    request:async (_,o) => ({results:JSON.parse(o.body).filters[2][2]==='v4' ? [{official:true,extlinks:[{url:'https://store.steampowered.com/app/324160/'}]}] : []}),
    fetch:async url=>{urls.push(url);return new Response(Uint8Array.of(255,216,255,1),{headers:{'content-type':'image/jpeg'}})} };
  const db={prepare:()=>({get:()=>({title:'Other', executable:'',original:JSON.stringify({vndbManual:'v4'})})})};
  const art=await banner(null,root,{title:'STEINS;GATE',format:'download'},opts);
  assert.equal(Buffer.from(art.data,'base64').toString(),'local');
  assert.equal(await banner(null,root,{title:'STEINS;GATE special edition',format:'download'},opts),null);
  assert.equal(urls.length,0);
  const remote=await banner(db,root,{id:'work',format:'download'},opts);
  assert.equal(remote.mime,'image/jpeg');
  assert.deepEqual(urls,['https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/324160/header.jpg']);
  assert.equal(await banner(db,root,{id:'work',format:'download'},{...opts,fetch:async()=>{throw Error('ambiguous')},request:async()=>({results:['123','456'].map(id=>({official:true,extlinks:[{url:'https://store.steampowered.com/app/'+id+'/'}]}))})}),null);
  assert.equal(await banner(db,root,{id:'work'},opts),null);
  assert.equal(urls.length,1);
});

test('installed titles without a store listing use bundled title art, ignoring unrelated files and linked folders', async t => {
  const { banner } = require('../services/detail-banner.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'local-banner-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const game = path.join(root,'game'), executable = path.join(game,'game.exe');
  fs.mkdirSync(game);
  fs.writeFileSync(executable,'');
  const db = {prepare:()=>({get:()=>({title:'A', executable, original:JSON.stringify({vndbManual:'v4'})})})};
  let queries = 0;
  const get = format => banner(db,root,{id:'a',format},{findSteam:async()=>'',request:async()=>{queries++;return {results:[]}}});
  const src = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  fs.writeFileSync(path.join(game,'cg01.png'),src);
  fs.writeFileSync(path.join(game,'banner.jpg'),'not an image');
  fs.writeFileSync(path.join(root,'header.png'),src);
  fs.symlinkSync(root,path.join(game,'images'),'junction');
  const title = path.join(game,'www','img','titles1');
  fs.mkdirSync(title,{recursive:true});
  fs.writeFileSync(path.join(title,'Title.png'),src);
  for (const format of ['lead','download']) {
    const art = await get(format);
    assert.equal(art?.source,'game');
    assert.equal(art.data,src.toString('base64'));
  }
  assert.equal(queries,0);
  fs.unlinkSync(path.join(title,'Title.png'));
  assert.equal(await get('lead'),null);
});

test('detail resolves a matching public hero and separate logo even without a Steam installation',async()=>{
  const {banner}=require('../services/detail-banner.cjs');
  const db={prepare:()=>({get:()=>({title:'Other',executable:'',original:JSON.stringify({vndbManual:'v4'})})})};
  const get=async badLogo=>{
    const urls=[];
    const art=await banner(db,'',{id:'id',format:'lead'},{
      findSteam:async()=>'',request:async()=>({results:[{official:true,extlinks:[{url:'https://store.steampowered.com/app/324160/'}]}]}),
      fetch:async url=>{
        urls.push(url);
        if(url.endsWith('logo.png'))return new Response(badLogo?'invalid':Buffer.from('89504e470d0a1a0a','hex'));
        return new Response(Buffer.from('ffd8ff','hex'));
      }
    });
    assert.equal(art.mime,'image/jpeg');
    assert.deepEqual(urls.sort(),['library_hero.jpg','logo.png'].map(n=>'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/324160/'+n));
    return art;
  };
  assert.equal((await get(false)).logo.mime,'image/png');
  assert.equal((await get(true)).logo,undefined);
});
