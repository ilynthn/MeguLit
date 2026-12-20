// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {client,error,settings,siteSupported}=require('../remote-connections.cjs');
const {relativeURL}=require('./paths.cjs');
const {provider}=require('./providers.cjs');

async function detect(service,request) {
  /* a site read through the built-in browser gets no overall limit: its reads wait their turn in the one background session
     (a 聚合搜索 just before keeps it busy for a while) and may pop a check window, and each read is already bounded
     (site-browser.cjs). The old 20 s counted that wait, ran out before the site was even asked and read as 连不上服务器 (12-19 店主：kungal) */
  const test=async (protocol,address,overrides={},{browser=false}={})=>{
    const config=service.authorize(settings({...request,protocol,address,...overrides}));
    const source=await service.open(config,browser?undefined:AbortSignal.timeout(20000));
    for await (const row of source.list('/')) break;
    return config;
  };
  let address=String(request.address||'').trim();
  if (request.protocol==='website' || request.protocol==='searchgal') {
    if (/^[\w.-]+(?::\d+)?(?:\/|$)/.test(address)) address='https://'+address;
    const config=settings({...request,address});
    if (config.protocol==='searchgal' && !service.sites.accepted()) throw error('CONSENT');
    return config;
  }
  if (address.startsWith('\\\\')) return test('smb',address);
  if (!address.includes('://') && /^[\w.-]+(?:\:\d+)?(?:\/|$)/.test(address)) address='https://'+address;
  let url;
  try { url=new URL(address); } catch { throw error('ADDRESS'); }
  if (!/^https?:$/.test(url.protocol)||url.username||url.password) throw error('ADDRESS');
  // Never send a guessed login, a NAS password or even a probe to a third-party preset.
  const known=require('../source-config.cjs').current.indexes.find(s=>s.hosts.includes(url.hostname));
  if (known) {
    url.protocol='https:'; url.search=''; url.hash='';
    if (known.driver==='browser') url.pathname='/';
    if (!siteSupported(url.href)) throw error('ADDRESS');
    return test('site-index',url.href,{auth:'none',username:'',secret:''},{browser:known.driver==='browser'});
  }
  if (service.sites?.state?.().sites.some(s=>s.hosts.includes(url.hostname.replace(/^www\./,'')))) throw error('SITEINDEX');
  const cfg=settings({protocol:'http-index',address,allowHttp:request.allowHttp});
  let alist=false;
  if (service.open===provider) {
    try {
      const data=await client(cfg).json(relativeURL(address,'/api/public/settings'),undefined,{signal:AbortSignal.timeout(4000)});
      alist=data?.code===200 && !!data.data && typeof data.data==='object';
    } catch(e) {
      if (/HOSTED_(CERT|INSECURE)/.test(e.message)) throw e;
    }
  }
  if (alist || request.protocol==='alist') {
    try { return await test('alist',address); }
    catch(e) { if (alist||/HOSTED_(AUTH|INSECURE|CERT)/.test(e.message)) throw e; }
  }
  try { return await test('webdav',address); }
  catch(e) { if (/HOSTED_(INSECURE|CERT)/.test(e.message)) throw e; }
  try { return await test('http-index',address); }
  catch(e) {
    if (e.message==='HOSTED_FORMAT') throw error('WEBSITE');
    if (e.message==='HOSTED_RESPONSE') throw error('ADDRESS');
    throw e;
  }
}
module.exports={detect};
