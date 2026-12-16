// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { zip } = require('./helpers/engine-fixtures.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const logo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAQAAABeK7cBAAAADUlEQVR42mP4z8DwHwAFAAH/VscvDQAAAABJRU5ErkJggg==','base64');

async function imported(t, format, art) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'title-art-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const db = openStore(root);
  try {
    const file = path.join(root, 'story.'+format);
    const contents = format === 'cbz' ? {'001.png':logo, ...art} : {
      'META-INF/container.xml':'<container><rootfile full-path="book.opf"/></container>',
      'book.opf':'<package><metadata><dc:title>星の旅 第1巻</dc:title></metadata><manifest><item id="p" href="p.xhtml" media-type="application/xhtml+xml"/>'+
        Object.keys(art).map((name,i)=>'<item id="a'+i+'" href="'+name+'" media-type="image/png"/>').join('')+
        '</manifest><spine><itemref idref="p"/></spine></package>',
      'p.xhtml':'<html><body><p>星を眺めていた。</p></body></html>', ...art
    };
    fs.writeFileSync(file, zip(contents));
    const {imported:[{id}]} = await dispatch({action:'novel_import',paths:[file]},{root,db});
    return (await dispatch({action:'novel_detail',id},{root,db})).book;
  } finally { db.close(); }
}
for(const format of ['epub','cbz']){
  test(format+' renders the embedded title mark without treating a publisher mark as the title',async t=>{
    const book = await imported(t,format,{'art/title-logo.png':logo,'publisher-logo.png':logo});
    assert.equal(book.titleLogo,'data:image/png;base64,'+logo.toString('base64'));
  });
  test(format+' leaves the title as text when marks conflict or are malformed',async t=>{
    for(const files of [{'logo.png':logo},{'title-logo.png':'invalid'},{'series-logo.png':logo,'title-logo.png':logo}])
      assert.ok(!(await imported(t,format,files)).titleLogo);
  });
}
