// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { openStore } = require('../services/store.cjs');
const { zip } = require('./helpers/engine-fixtures.cjs');
const library = require('../services/novel/library.cjs');
const online = require('../services/novel/online.cjs');

test('已导入的青空小说按 EPUB 底本身份恢复有署名的书影，同名异版或自选封面不动', async t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'novel-source-covers-')), db=openStore(root);
  t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
  const cat='https://www.aozora.gr.jp/cards/000148/files/789_14547.html';
  const train='https://www.aozora.gr.jp/cards/000081/files/48222_59645.html';
  const fixtures=[
    ['吾輩は猫である','夏目漱石',cat,'9784480021618'],
    ['銀河鉄道の夜','宮沢賢治',train,'9784480728319'],
    ['銀河鉄道の夜','宮沢賢治','https://www.aozora.gr.jp/cards/000081/files/456_15050.html',''],
    ['吾輩は猫である','夏目漱石',cat.replace('www.aozora.gr.jp','example.org'),''],
    ['吾輩は猫である','別の著者',cat,''],
    ['吾輩は猫である','夏目漱石',cat,'manual']
  ];
  const bytes=Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe0]),Buffer.alloc(5000,37)]);
  const requested=[];
  const fetcher=async href=>{
    const url=new URL(href);
    requested.push(url.href);
    return new Response(bytes,{headers:{'content-type':'image/jpeg'}});
  };
  const runtime={reviews:()=>({fetcher,cached:(_key,_ttl,load)=>load(),request:async()=>{throw Error('offline');}})};
  for(const [index,[title,author,source,isbn]] of fixtures.entries()) {
    const file=path.join(root,index+'.epub');
    fs.writeFileSync(file,zip({
      'META-INF/container.xml':'<container><rootfile full-path="book.opf"/></container>',
      'book.opf':`<package><metadata><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator><dc:source>${source}</dc:source></metadata><manifest><item id="c" href="story.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>`,
      'story.xhtml':'<html><body><p>ある日のことでした。'+index+'</p></body></html>'
    }));
    const {imported:[{id}]}=await library.importFiles(root,db,[file]);
    if(isbn==='manual') library.setOnlineInfo(db,root,id,{subjectId:123,title,author,platform:'小说'},bytes);
    // Pre-upgrade cached miss is still inside its normal seven-day retry period.
    library.lookupState(root,id,{editionCheck:1,cover:{status:'missing',at:Date.now()},sources:{}});
    const before=requested.length;
    await online.enrich(root,runtime,id);
    const result=library.detail(db,root,id).book, cover=result.onlineLookup.cover;
    if(isbn && isbn!=='manual') {
      assert(result.cover,'底本书影应出现在书籍详情中');
      assert.equal(cover.provider,'chikuma');
      assert.equal(cover.edition.isbn,isbn);
      assert.match(cover.edition.credit,/筑摩書房/);
      assert.match(requested[before],new RegExp(isbn+'\\.jpg$'));
    } else {
      assert.equal(Boolean(result.cover),isbn==='manual');
      assert.equal(requested.length,before);
    }
  }
});
