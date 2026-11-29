// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {reveal,open,browse}=require('../core/explorer.cjs');
function start(){
 const calls=[],events=[];
 const spawn=(exe,args,options)=>{calls.push({exe,args,options});return {on:(name,handler)=>{events.push(name);handler(Error('no explorer'));},unref:()=>events.push('unref')};};
 return {calls,events,spawn};
}
/* explorer.exe opens Documents when a space, comma or '=' is outside the quotes (measured on Windows 11, 2026-11-28) */
for(const file of ['C:\\games\\f.txt','C:\\a b\\f 1.txt','C:\\a,b\\f,1.txt','C:\\a=b\\f=1.txt','C:\\视 觉\\a & (b).iso','E:\\']){
 test('Explorer gets the quotes around the path itself: '+file,()=>{
  for(const [run,arg,hide] of [[reveal,'/select,"'+file+'"',true],[open,'"'+file+'"',undefined]]){
   const s=start();run(file,s.spawn);
   assert.equal(s.calls.length,1);
   assert.equal(s.calls[0].exe,'explorer.exe');
   assert.deepEqual(s.calls[0].args,[arg]);
   assert.deepEqual({...s.calls[0].options},{...(hide?{windowsHide:true}:{}),windowsVerbatimArguments:true,detached:true,stdio:'ignore'});
   assert.deepEqual(s.events,['error','unref'],'a missing explorer.exe is not an uncaught error');
  }
 });
}
test('the browser gets the whole address in quotes',()=>{
 for(const [url,arg] of [['https://example.com/',null],['https://example.com/?search=Key&b=1',null],['https://example.com/a,b',null],[new URL('https://example.com/?a=b,c'),null],
  ['https://example.com/a" /root,"C: b?q="x y"','https://example.com/a%22%20/root,%22C:%20b?q=%22x%20y%22']]){
  const s=start();browse(url,s.spawn);
  assert.equal(s.calls.length,1);
  assert.equal(s.calls[0].exe,'explorer.exe');
  assert.deepEqual(s.calls[0].args,['"'+(arg||url)+'"']);
  assert.deepEqual({...s.calls[0].options},{windowsHide:true,windowsVerbatimArguments:true,detached:true,stdio:'ignore'});
  assert.deepEqual(s.events,['error','unref']);
 }
 const s=start();assert.throws(()=>browse('not an address',s.spawn),{code:'ERR_INVALID_URL'});assert.equal(s.calls.length,0);
});
test('the novel pages open through the given address',t=>{
 const s=start();t.mock.method(require('node:child_process'),'spawn',s.spawn);
 for(const file of ['webnovel/index.cjs','source/book-site.cjs'])delete require.cache[require.resolve('../services/novel/'+file)];
 const webnovel=require('../services/novel/webnovel/index.cjs'),site=require('../services/novel/source/book-site.cjs');
 assert.deepEqual(webnovel.open({url:'https://www.bing.com/search?q=a,b'}),{opened:true});
 assert.deepEqual(s.calls.pop().args,['"https://www.bing.com/search?q=a,b"']);
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'megulit-explorer-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const origin='https://books.example.org';const config=path.join(root,'data','config','novel-discover.json');fs.mkdirSync(path.dirname(config),{recursive:true});fs.writeFileSync(config,JSON.stringify({origin}));
 assert.deepEqual(site.openSite({url:origin+'/s/key?a=b'},{root}),{opened:true});
 assert.deepEqual(s.calls.pop().args,['"'+origin+'/s/key?a=b"']);
 assert.throws(()=>site.openSite({url:origin+'/other'},{root}),/BOOK_SITE_INVALID_ORIGIN/);
 assert.equal(s.calls.length,0);
});
test('a path that would end the quotes starts nothing',()=>{
 for(const run of [reveal,open]){const s=start();assert.throws(()=>run('C:\\a" /root,"C:\\b',s.spawn),/INVALID_PATH/);assert.equal(s.calls.length,0);}
});
test('every caller goes through core/explorer.cjs',()=>{
 const root=path.join(__dirname,'..'),found=[];
 for(const dir of ['services','core'])for(const name of fs.readdirSync(path.join(root,dir),{recursive:true})){
  const file=path.join(root,dir,String(name));if(!file.endsWith('.cjs')||file===path.join(root,'core','explorer.cjs'))continue;
  const text=fs.readFileSync(file,'utf8');
  if(text.includes('/select,')||/explorer\.exe',\s*\[(?!'steam:\/\/)/.test(text))found.push(String(name));
 }
 assert.deepEqual(found,[]);
 const bridge=fs.readFileSync(path.join(root,'services','bridge.cjs'),'utf8');
 for(const [action,call] of [["request.kind==='reveal'",'reveal(file,spawn)'],["case 'diagnostics_reveal'",'reveal(file,spawn)'],["case 'logs_export_reveal'",'reveal(file,spawn)'],["case 'grammar_bluebook_import'",'open(file,spawn)'],
  ["case 'open_source'",'browse(url,spawn)'],["case 'charts_open'",'browse(url,spawn)'],["case 'daily_open'",'browse(url,spawn)']]){
  const at=bridge.indexOf(action),next=bridge.indexOf(" case '",at+action.length);
  assert.ok(at>=0&&bridge.slice(at,next).includes("require('../core/explorer.cjs')."+call),action);
 }
});
