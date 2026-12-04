// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {extract}=require('../services/news-article.cjs');
const link='https://natalie.mu/comic/news/1';
const html=`<article class="NA_article"><div class="NA_article_header"><p>116 いいね</p>
 <ul class="NA_share_list"><li>Facebook</li><li>はてなブックマーク</li></ul></div>
 <div class="NA_article_body"><p>新章が始まる。</p><div class="NA_article_fig NA_article_fig-middle">
 <div class="NA_article_fig_img"></div><div><p>大きなサイズで見る</p></div></div>
 <div class="NA_thumblist"><ul><li>+5</li></ul></div><h2>作者のことば</h2>
 <p>Facebookで発表しました。</p><div id="GAE_bodyEnd"></div>
 <div class="NA_article_gallery">画像一覧</div></div><p>記事へのコメント</p></article>`;
test('Comic Natalie keeps editorial paragraphs and subheads, including social names in prose',()=>{
 assert.deepEqual(extract(html,link).paragraphs,['新章が始まる。','作者のことば','Facebookで発表しました。']);
 assert.deepEqual(extract('<article><p>普通の記事です。</p></article>','https://example.org/').paragraphs,['普通の記事です。']);
});

test('opening a previously cached Natalie article refetches its clean paragraphs once',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-natalie-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'data','cache','daily-article');
 fs.mkdirSync(dir,{recursive:true});
 const key=require('node:crypto').createHash('sha256').update(link).digest('hex').slice(0,32);
 fs.writeFileSync(path.join(dir,key+'.json'), JSON.stringify({title:'新章', paragraphs:['Facebook','はてなブックマーク']}));
 const daily=require('../services/daily.cjs');let fetched=0;
 const options={env:{MEGULIT_RELAY_BASE:'https://relay.test'},fetch:async url=>{
  if(url===link){fetched++;return {ok:true,url:link,text:async()=>html};}
  const items=[{link,title:'新章',sourceId:'natalie',source:'コミックナタリー'}];
  return {ok:true,json:async()=>({items,words:[]})};
 },doh:async()=>({ok:false})};
 await daily.view(root,null,options);
 for(let i=0;i<2;i++){
  const article=await daily.article(root,link,options);
  assert.deepEqual(article.paragraphs.map(p=>p.text),['新章が始まる。','作者のことば','Facebookで発表しました。']);
 }
 assert.equal(fetched,1);
});
