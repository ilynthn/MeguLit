// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 学习 · 五十音 in English or Japanese: the voice switch beside the board still read 「发音 / 女声 / 男声 /
   AI 合成」. The switch speaks the interface language like the rest of the kana page; the stored choice
   ('female' / 'male' / 'ai') is unchanged. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');

async function picker(lang,note){
 globalThis.document={documentElement:{lang},head:{append(){}},createElement:()=>({className:'',innerHTML:'',querySelectorAll:()=>[]})};
 try{
  const {voicePicker}=await import(pathToFileURL(path.join(__dirname,'..','web','kana','kana.js')).href);
  return voicePicker({store:{get:()=>({}),put(){}},speech:{say(){}}},{note}).innerHTML;
 }finally{delete globalThis.document;}
}
const text=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
const attrs=html=>[...html.matchAll(/aria-label="([^"]*)"/g)].map(m=>m[1]).join(' ');

test('the kana voice switch speaks the interface language',async()=>{
 const han=/[一-鿿]/;
 for(const note of [true,false]){
  const en=await picker('en',note);
  assert.doesNotMatch(text(en)+' '+attrs(en),/[぀-ヿ一-鿿]/,'English: no Chinese or Japanese words in the voice switch: '+text(en));
  assert.match(text(en),/Female/);
  const ja=await picker('ja',note);
  for(const zh of ['发音','女声','男声','合成','播放','统一'])assert.ok(!(text(ja)+attrs(ja)).includes(zh),'Japanese: no Chinese 「'+zh+'」: '+text(ja));
  assert.match(text(ja),/発音/);
  const zh=await picker('zh-CN',note);
  assert.match(text(zh),/发音 女声 男声 AI 合成/);
  assert.ok(han.test(attrs(zh)));
 }
 const html=await picker('en',false);
 assert.deepEqual([...html.matchAll(/data-voice="([^"]+)"/g)].map(m=>m[1]),['female','male','ai'],'stored voice ids unchanged');
});
