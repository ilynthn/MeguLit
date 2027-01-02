// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页新加的缓存（作品资料、单行本封面、图片）都是从网上再取得到的：工具页「清理缓存 › 联网内容」要能清掉它们，不然只会越存越多。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
test('清理联网内容：首页的作品资料、单行本封面和图片一起清掉，文件夹留着',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-home-cache-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const rel=['data/cache/home-feed.json','data/cache/home-games.json','data/cache/home-subjects.json','data/cache/home-volumes.json','data/cache/home-feed-img/0123456789abcdef'];
 for(const r of rel){const f=path.join(root,...r.split('/'));fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,'x'.repeat(100));}
 const cache=require('../services/tools-cache.cjs');
 const before=cache.scan(root).kinds.find(k=>k.id==='online').bytes;
 assert.equal(before,500,'清理前量得到这些文件');
 cache.clear(root,{ids:['online'],confirmed:true});
 for(const r of rel)assert.equal(fs.existsSync(path.join(root,...r.split('/'))),false,'还在：'+r);
 assert.ok(fs.existsSync(path.join(root,'data','cache','home-feed-img')),'图片文件夹本身留着');
});
