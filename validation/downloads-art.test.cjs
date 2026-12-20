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
  /* an edition Steam does not list gets no store header (its work's VNDB cover may still be asked) */
  const steam = () => urls.filter(u => u.includes('steamstatic'));
  assert.equal(steam().length,0);
  const remote=await banner(db,root,{id:'work',format:'download'},opts);
  assert.equal(remote.mime,'image/jpeg');
  assert.deepEqual(steam(),['https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/324160/header.jpg']);
  assert.equal(await banner(db,root,{id:'work',format:'download'},{...opts,fetch:async()=>{throw Error('ambiguous')},request:async()=>({results:['123','456'].map(id=>({official:true,extlinks:[{url:'https://store.steampowered.com/app/'+id+'/'}]}))})}),null);
  assert.equal(await banner(db,root,{id:'work'},opts),null);
  assert.equal(steam().length,1);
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
  const get = format => banner(db,root,{id:'a',format},{findSteam:async()=>'',fetch:async()=>new Response('{"results":{"bindings":[]}}'),request:async()=>{queries++;return {results:[]}}});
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

test('an installed game may supply just a title mark, never use a studio logo or send a local title', async t => {
  const {banner} = require('../services/detail-banner.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'local-mark-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const executable = path.join(root,'game.exe');
  fs.writeFileSync(executable,'');
  const db = {prepare:()=>({get:()=>({title:'Secret', executable, original:'{}'})})};
  const src = require('./library-views-perf.cjs').png(300,100,[0,0,0],[240,240,240]);
  fs.writeFileSync(path.join(root,'logo.png'),src);
  const get = format => banner(db,root,{id:'id',format});
  assert.equal(await get('lead'),null);
  fs.writeFileSync(path.join(root,'title_logo.png'),src);
  assert.equal((await get('lead'))?.logo?.data,src.toString('base64'));
  assert.equal(await get('download'),null);
});

test('a title logo follows a verified public id across editions and stays available from the offline cache', async t => {
  const {banner} = require('../services/detail-banner.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'marks-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const db = {prepare:()=>({get:()=>({title:'private',executable:'',original:JSON.stringify({vndbManual:'v432'})})})};
  const src = require('./library-views-perf.cjs').png(300,100,[0,0,0],[240,240,240]);
  const calls = [];
  const options = {request:async()=>({results:[]}),fetch:async (url,{redirect})=>{
    calls.push(url);
    assert.equal(redirect,'error');
    if (url.startsWith('https://query.wikidata.org/')) return Response.json({results:{bindings:[
      {item:{value:'http://www.wikidata.org/entity/Q345'},logo:{value:'http://commons.wikimedia.org/wiki/Special:FilePath/Mark.svg'}}
    ]}});
    if (url.startsWith('https://commons.wikimedia.org/')) return Response.json({query:{pages:[
      {title:'File:Mark.svg',imageinfo:[{mime:'image/svg+xml',thumburl:'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/mark.png',width:300,height:100}]}
    ]}});
    return new Response(src);
  }};
  const get = id=>banner(db,root,{id,format:'lead'},options);
  const result = await Promise.all([get('private-a'),get('private-b')]);
  assert.equal(result[0]?.logo.mime,'image/png');
  assert.deepEqual(await get('private-c'),result[1]);
  assert.equal(calls.length,3);
  assert.match(new URL(calls[0]).searchParams.get('query'),/P3180 "v432"/);
  assert.ok(!calls.join('').includes('private'));
  const novel = 'novel-aaaaaaaaaaaaaaaa';
  const dir = path.join(root,'data','novel-cache',novel);
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'online-info.json'),JSON.stringify({subjectId:234,title:'private'}));
  assert.equal((await banner(db,root,{id:novel,format:'book-mark'},options)).logo.mime,'image/png');
  assert.match(new URL(calls[3]).searchParams.get('query'),/P5732 "234"/);
  assert.deepEqual(await require('../tools/library-logos.cjs').warm(root,new Set(['v432','b234']),options),
    {identified:2,found:2,unmatched:0});
  assert.equal(calls.length,6);
  options.fetch = async()=>{throw Error('offline')};
  options.now = Date.now()+31*86400000;
  assert.deepEqual(await get('private-d'),result[0]);
});

test('ambiguous identities, external hosts and unverified titles never replace the fallback text',async t=>{
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'mark-reject-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const {resolve} = require('../services/work-logo.cjs');
  const rows = [1,2].map(n=>({item:{value:'http://www.wikidata.org/entity/Q'+n},logo:{value:'http://commons.wikimedia.org/wiki/Special:FilePath/Mark.svg'}}));
  let calls = 0;
  const options = {fetch:async url=>{
    calls++;
    if (url.startsWith('https://query.wikidata.org/')) return Response.json({results:{bindings:rows}});
    return Response.json({query:{pages:[{title:'File:Mark.svg',imageinfo:[{mime:'image/png',url:'https://example.invalid/mark.png',width:500,height:200}]}]}});
  }};
  assert.equal(await resolve(root,'arbitrary title',options),null);
  assert.equal(await resolve(root,'v54',options),null);
  assert.equal(await resolve(root,'v54',options),null);
  assert.equal(calls,1);
  rows.pop();
  assert.equal(await resolve(root,'v123',options),null);
  assert.equal(calls,3);
});
