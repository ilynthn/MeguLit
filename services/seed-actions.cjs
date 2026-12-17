// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* seed_ actions of the bridge: The Seed counts, catalog, makers.
   dispatch passes its own require, so a test that swaps a module inside bridge.cjs reaches these actions too. */
async function handle(db,root,request,runtime,{require}) {
    switch(request.action) {
      case 'seed_stats':return require('./seed-stats.cjs').stats(root); /* The Seed live counts for the About page, null when the relay does not answer */
      case 'seed_catalog':return await require('./seed-catalog.cjs').catalog(root); /* The Seed catalog page: the seeded games with VNDB names and developers */
      case 'seed_catalog_engines':return await require('./seed-catalog.cjs').engineCounts(root);
      case 'seed_catalog_engine':return await require('./seed-catalog.cjs').enginePage(root,request.engine,request.page);
      case 'seed_logo':return await require('./seed-logo.cjs').logo(root,String(request.pid||''));
      case 'seed_producer':return await require('./seed-producer.cjs').producer(root,String(request.pid||''),{order:require('./info-source.cjs').forRoot(root,String(request.locale||''))});
      case 'seed_producer_open':return require('./seed-producer.cjs').open(root,String(request.pid||''),String(request.kind||''));
      case 'seed_discover':return await require('./seed-discover.cjs').discover(root,{db}); /* 首页推荐：The Seed 作品的评分、类型 */
      case 'seed_synopsis':return await require('./seed-discover.cjs').synopsis(root,String(request.vndb||''),{title:String(request.title||''),alttitle:String(request.alttitle||''),locale:String(request.locale||'zh'),synopses:runtime?.metadata?.().synopses});
      case 'seed_cover':return await require('./seed-catalog.cjs').cover(root,String(request.vndb||''),{nsfw:request.nsfw===true,resolveMissing:request.resolveMissing===true});
      default:throw Error('UNKNOWN_ACTION');
    }
}
module.exports={handle};
