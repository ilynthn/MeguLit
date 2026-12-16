// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { banner } = require('../services/detail-banner.cjs');
const { GameReviews } = require('../services/game-reviews.cjs');
const release = id => ({ official:true, patch:false, extlinks:[{url:'https://store.steampowered.com/app/'+id+'/'}] });

test('versions share a public Steam match across the queue, installed work and review lookup', async () => {
  const calls = [], images = [];
  const fetch = async (url,options) => {
    if (url.includes('vndb.org')) {
      calls.push(JSON.parse(options.body));
      return Response.json({results:[release(324160),release(324160)]});
    }
    images.push(url);
    return new Response(Uint8Array.of(255,216,255,0));
  };
  const opts = {findSteam:async()=>'',fetch};
  const row = {title:'Work v1.6', executable:'', original:JSON.stringify({vndbManual:'v4'})};
  const db = {prepare:()=>({get:()=>row})};
  const [one,two] = await Promise.all([
    banner(null,'',{title:'CLANNAD v1.4',format:'download'},opts),
    banner(db,'',{id:'copy',format:'lead'},opts)
  ]);
  assert.ok(one?.data && two?.data);
  const reviews = new GameReviews('',fetch);
  reviews.identity = async()=>({id:'v4'});
  assert.deepEqual(await reviews.find_steam({appid:''}),{id:'324160'});
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].filters,['vn','=', ['id','=','v4']]);
  assert.deepEqual(images.map(url=>url.split('/').slice(-2).join('/')).sort(), ['324160/header.jpg','324160/library_hero.jpg','324160/logo.png']);
  assert.equal(row.title,'Work v1.6');
});

test('never choose the first of several products or a patch, trial or unofficial release', async () => {
  const r = new GameReviews('',async()=>Response.json({results:[release(101),release(202)]}));
  r.identity = async()=>({id:'v900001'});
  assert.equal(await r.find_steam({appid:''}),null);
  assert.deepEqual(await r.find_steam({appid:'202'}),{id:'202'});
  const more = new GameReviews('',async(url,opts)=>Response.json(JSON.parse(opts.body).page===2 ?
    {results:[release(303)]} : {more:true,results:[{...release(202),patch:true},{...release(101),official:false},
      {...release(404),vns:[{id:'v900002',rtype:'trial'}]}]}));
  more.identity = async()=>({id:'v900002'});
  assert.deepEqual(await more.find_steam({appid:''}),{id:'303'});
});

test('version suffixes keep the exact work and never fold a sequel or a named edition',async()=>{
  const fetch = async () => {throw Error('unexpected lookup')};
  const lookup = title => banner(null,'',{title,format:'download'},{fetch,findSteam:async()=>''});
  assert.equal(await lookup('STEINS;GATE ELITE'),null);
  assert.equal(await lookup('CLANNAD V3'),null);
  const urls=[];
  const get = title=>banner(null,'',{title,format:'download'},{findSteam:async()=>'',fetch:async url=>{
    urls.push(url);return new Response(Uint8Array.of(255,216,255));
  }});
  await get('STEINS;GATE 0 v1.1');
  await get('STEINS;GATE v1.0 [汉化]');
  assert.equal(urls.length,2);
  assert.ok(urls[0].includes('/825630/'));
  assert.ok(urls[1].includes('/412830/'));
});

test('queue artwork only uses registered public titles and a single exact catalogue match', async () => {
  const { rememberPublicWork, publicIdentity } = require('../services/work-store.cjs');
  const calls = [];
  const fetch = async (url, request) => {
    assert.equal(url, 'https://api.vndb.org/kana/vn');
    const title = JSON.parse(request.body).filters[2];
    calls.push(title);
    const results = [{ id:'v123', title:'Example', titles:[{title:'公開作品'}] }];
    if (title === '同名') results.push({ id:'v234', title }, { id:'v345', title });
    return { ok:true, json:async () => ({results}) };
  };
  for (const title of ['local/file', 'archive.rar', 'unknown']) {
    if (title !== 'unknown') rememberPublicWork(title);
    assert.equal(await publicIdentity(title, {fetch}), null);
  }
  rememberPublicWork('公開作品');
  const lookup = () => publicIdentity('公開作品', {fetch});
  assert.deepEqual(await Promise.all([lookup(),lookup()]), [{vndbId:'v123'},{vndbId:'v123'}]);
  for (const title of ['同名','部分一致']) {
    rememberPublicWork(title);
    assert.equal(await publicIdentity(title, {fetch}), null);
  }
  assert.deepEqual(calls, ['公開作品','同名','部分一致']);
});
