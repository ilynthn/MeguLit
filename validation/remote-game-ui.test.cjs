// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startWeb,startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE,...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '','Microsoft/Edge/Application/msedge.exe'))].some(p=>p && fs.existsSync(p));

test('storage and settings open the shared form, require explicit HTTP consent, browse, search and control a transfer', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'remote-game-ui-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root,{ recursive:true,force:true,maxRetries:10,retryDelay:100 }); });
  web = await startWeb(); browser = await startEdge(path.join(root,'edge'));
  await browser.send('Page.navigate',{ url:'http://127.0.0.1:'+web.address().port+'/remote-games.js' });
  const records = await browser.evaluate(`(async () => {
    const { openRemoteGames,mountRemoteSettings } = await import('/remote-games.js');
    const out = [];
    const until = async fn => { for (let i=0;i<200;i++) { if (fn()) return; await new Promise(r=>setTimeout(r,10)); } throw Error('UI wait timed out'); };
    for (const locale of ['zh','en','ja']) {
      document.body.replaceChildren();
      const operations = [], approvals = [];
      let linked=false, job, destination='Games', signed=false;
      const api = async (action,req) => {
        operations.push(req.operation);
        switch (req.operation) {
          case 'groups': return { groups:['books','games'] };
          case 'list': return { libraries:linked ? [{ id:'drive', protocol:'webdav', name:'Fixture NAS' }] : [] };
          case 'test': case 'save':
            approvals.push(req.allowHttp);
            if (!req.allowHttp) throw Error('HOSTED_INSECURE');
            if (req.operation==='save') linked=true;
            return {};
          case 'http_origin': return { origin:'http://example.invalid' };
          case 'allow_http': signed=req.origin==='http://example.invalid';return {allowed:signed};
          case 'browse':
            if(req.query==='Signed' && !signed) throw Error('HOSTED_INSECURE');
            return { items:[{ path:'/Game.zip',name:req.query || 'Game.zip',dir:false,size:123,kind:'archive' }],cursor:null };
          case 'destination': destination=req.directory; return {};
          case 'state': return { jobs:job ? [job] : [],destination };
          case 'download': job={ id:'job',name:'Game',status:'downloading',received:3,total:5 }; return job;
          case 'pause': job.status='paused'; return {};
          case 'resume': job.status='done'; return {};
        }
      };
      const ctx={ api,locale,invoke:async () => ['Chosen'] };
      const d=await openRemoteGames(ctx);
      d.querySelector('[data-manage]').click();
      await until(()=>document.querySelector('dialog.remote-connections-dialog form'));
      const form=document.querySelector('.remote-connections-dialog form'), f=form.elements;
      f.protocol.value='webdav'; f.protocol.dispatchEvent(new Event('change'));
      f.address.value='http://example.invalid/'; f.auth.value='basic'; f.auth.dispatchEvent(new Event('change'));
      f.username.value='reader'; f.secret.value='fixture';
      form.querySelector('[data-test]').click(); await until(()=>!form.querySelector('[data-consent]').hidden);
      form.querySelector('[data-consent]').click(); await until(()=>!f.secret.disabled);
      f.address.value='http://another.invalid/'; f.address.dispatchEvent(new Event('input',{bubbles:true}));
      form.requestSubmit(); await until(()=>!form.querySelector('[data-consent]').hidden);
      form.querySelector('[data-consent]').click(); await until(()=>!!d.querySelector('.remote-entries li'));
      form.querySelector('[data-close]').click();
      const q=d.querySelector('input[type=search]'); q.value='Search result'; d.querySelector('form').requestSubmit();
      await until(()=>d.querySelector('.remote-entries strong')?.textContent==='Search result');
      d.querySelector('.remote-entries button').click(); await until(()=>!!d.querySelector('progress'));
      const first=d.querySelector('progress').value;
      d.querySelector('[data-jobs] button').click(); await until(()=>d.querySelectorAll('[data-jobs] button').length===2);
      d.querySelector('[data-jobs] button').click(); await until(()=>!d.querySelector('progress'));
      d.querySelector('[data-change]').click(); await until(()=>d.querySelector('[data-destination]').textContent==='Chosen');
      q.value='Signed'; d.querySelector('form').requestSubmit(); await until(()=>d.querySelector('[data-notice] button'));
      d.querySelector('[data-notice] button').click(); await until(()=>d.querySelector('.remote-entries strong')?.textContent==='Signed');
      d.querySelector('[data-close]').click(); await until(()=>!document.querySelector('.remote-games-dialog'));
      await mountRemoteSettings(document.body,ctx);
      document.querySelector('.panel button').click(); await until(()=>document.querySelector('.remote-connections-dialog'));
      const bookProtocols=[...document.querySelector('.remote-connections-dialog select').options].map(o=>o.value);
      document.querySelector('.remote-connections-dialog').close();
      await until(()=>!document.querySelector('.remote-connections-dialog'));
      out.push({ approvals,first,bookProtocols,operations });
    }
    return out;
  })()`);
  assert.equal(records.length,3);
  for (const r of records) {
    assert.deepEqual(r.approvals,[false,true,false,true]); assert.equal(r.first,3);
    assert.deepEqual(r.bookProtocols,['opds','komga','lanraragi']);
    for (const op of ['save','test','browse','download','pause','resume','destination','http_origin','allow_http']) assert(r.operations.includes(op));
  }
});
