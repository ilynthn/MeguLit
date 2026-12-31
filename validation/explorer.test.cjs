// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const explorer=require('../core/explorer.cjs'),{reveal,open,browse,steam,steamGame,steamPage}=explorer;
/* a stand-in for spawn. answer(exe): 'spawn' (default), 'error', an exit code, or what the script says before it goes quiet */
function start(answer=()=>'spawn'){
 const calls=[];
 const spawn=(exe,args,options)=>{
  const child=new (require('node:events').EventEmitter)(),result=answer(exe);calls.push({exe,args,options});
  child.unref=()=>{};child.kill=()=>{calls.at(-1).killed=true;};child.stdout=new (require('node:events').EventEmitter)();
  queueMicrotask(()=>result==='error'?child.emit('error',Object.assign(Error('spawn'),{code:'ENOENT'})):(child.emit('spawn'),Array.isArray(result)&&result.forEach(line=>child.stdout.emit('data',line+'\r\n')),typeof result==='number'&&child.emit('exit',result)));
  return child;
 };
 return {calls,spawn};
}
const rights=(t,admin)=>explorer.elevated&&t.mock.method(explorer,'elevated',async()=>admin);
/* explorer.exe opens Documents when a space, comma or '=' is outside the quotes (measured on Windows 11, 2026-11-28) */
const PATHS=['C:\\games\\f.txt','C:\\a b\\f 1.txt','C:\\a,b\\f,1.txt','C:\\a=b\\f=1.txt','C:\\视 觉\\a & (b).iso','E:\\'];
for(const file of PATHS){
 test('a normal process: Explorer gets the quotes around the path itself: '+file,async t=>{
  rights(t,false);
  for(const [run,arg,hide] of [[reveal,'/select,"'+file+'"',true],[open,'"'+file+'"',undefined]]){
   const s=start();await run(file,s.spawn);
   assert.equal(s.calls.length,1);
   assert.equal(s.calls[0].exe,'explorer.exe');
   assert.deepEqual(s.calls[0].args,[arg]);
   assert.deepEqual({...s.calls[0].options},{...(hide?{windowsHide:true}:{}),windowsVerbatimArguments:true,detached:true,stdio:'ignore'});
  }
 });
}
test('the browser gets the whole address in quotes',async t=>{
 rights(t,false);
 for(const [url,arg] of [['https://example.com/',null],['https://example.com/?search=Key&b=1',null],['https://example.com/a,b',null],[new URL('https://example.com/?a=b,c'),null],
  ['https://example.com/a" /root,"C: b?q="x y"','https://example.com/a%22%20/root,%22C:%20b?q=%22x%20y%22']]){
  const s=start();await browse(url,s.spawn);
  assert.equal(s.calls.length,1);
  assert.equal(s.calls[0].exe,'explorer.exe');
  assert.deepEqual(s.calls[0].args,['"'+(arg||url)+'"']);
  assert.deepEqual({...s.calls[0].options},{windowsHide:true,windowsVerbatimArguments:true,detached:true,stdio:'ignore'});
 }
 const s=start();await assert.rejects(browse('not an address',s.spawn),{code:'ERR_INVALID_URL'});assert.equal(s.calls.length,0);
});
/* the shelf's pages are read into the shelf's own view, not opened through explorer.exe: validation/shelf-pages-native.test.cjs */
/* 2026-12-31: an administrator's explorer.exe hands every request to another one that Windows has to start first, about 16 s on one reader's PC */
test('as administrator the desktop\'s own Explorer is asked, and no explorer.exe is started',async t=>{
 rights(t,true);
 const shell=path.win32.join(process.env.SystemRoot||'C:\\Windows','explorer.exe');
 const cases=[...PATHS.flatMap(file=>[[reveal,file,shell,'/select,"'+file+'"'],[open,file,file,'']]),
  [browse,'https://example.com/?a=b,c&d=$(calc);\'x','https://example.com/?a=b,c&d=$(calc);%27x','']];
 if(steam)cases.push([steam,steamGame('42'),'steam://rungameid/42',''],[steam,steamPage('42'),'steam://nav/games/details/42','']);
 const scripts=new Set();
 for(const [run,value,file,args] of cases){
  const s=start(()=>0);await run(value,s.spawn);
  assert.equal(s.calls.length,1,String(value));
  const [{exe,args:line,options}]=s.calls;
  assert.match(exe,/\\powershell\.exe$/i);assert.equal(options.windowsHide,true);
  assert.equal(options.env.MEGULIT_OPEN_FILE,file);assert.equal(options.env.MEGULIT_OPEN_ARGS,args);
  scripts.add(line.join(' '));
 }
 assert.equal(scripts.size,1,'the path or address is never part of the script');
});
test('without a desktop Explorer the request goes to explorer.exe, as before',async t=>{
 rights(t,true);
 for(const none of [3,'error']){
  const s=start(exe=>/powershell/i.test(exe)?none:'spawn');await open('C:\\a b',s.spawn);
  assert.deepEqual(s.calls.slice(1).map(c=>[c.exe,...c.args]),[['explorer.exe','"C:\\a b"']]);
 }
});
test('what could not be opened is an error, not silence',async t=>{
 const admin=rights(t,false);
 for(const run of [s=>open('C:\\a',s),s=>reveal('C:\\a',s),s=>browse('https://example.com/',s),s=>steam(steamGame('1'),s)])await assert.rejects(run(start(()=>'error').spawn),{message:'OPEN_FAILED'});
 admin.mock.mockImplementation(async()=>true);
 const s=start(()=>1);await assert.rejects(open('C:\\a',s.spawn),{message:'OPEN_FAILED'});assert.equal(s.calls.length,1);
 await assert.rejects(open('C:\\a',start(()=>'error').spawn),{message:'OPEN_FAILED'});
});
/* 2026-12-31, on a PC without Steam: Windows asked which app to use, the call did not return, and the start failed after 30 s */
test('without Steam the answer comes at once; a call that waits for the reader is no failure, an Explorer that hangs is',async t=>{
 rights(t,true);
 await assert.rejects(steam(steamGame('42'),start(()=>4).spawn),{message:'STEAM_MISSING'});
 t.mock.timers.enable({apis:['setTimeout']});const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const after=async(said,ms)=>{const s=start(()=>said);let result='waiting';open('C:\\a.unknown',s.spawn).then(()=>{result='opened';},e=>{result=e.message;});await settle();t.mock.timers.tick(ms);await settle();return [result,!!s.calls[0].killed];};
 assert.deepEqual(await after(['ready','asked'],2000),['opened',false]);
 assert.deepEqual(await after(['ready'],9000),['waiting',false]);assert.deepEqual(await after(['ready'],10000),['OPEN_FAILED',true]);
 assert.deepEqual(await after([],10000),['waiting',false],'a slow start of PowerShell on a cold PC');
});
test('a path or address that is something else starts nothing',async t=>{
 rights(t,true);const s=start(()=>0);
 for(const run of [reveal,open])for(const file of ['C:\\a" /root,"C:\\b','steam://rungameid/1','ms-settings:about','https://example.com/'])await assert.rejects(run(file,s.spawn),/INVALID_PATH/);
 for(const url of ['file:///C:/Windows/notepad.exe','steam://rungameid/1','ms-settings:about'])await assert.rejects(browse(url,s.spawn),/INVALID_SOURCE_URL/);
 for(const url of ['steam://uninstall/1','steam://rungameid/1 -x','steam://rungameid/','https://example.com/'])await assert.rejects(steam(url,s.spawn),/INVALID_SOURCE_URL/);
 assert.equal(s.calls.length,0);
});
test('every caller goes through core/explorer.cjs',()=>{
 const root=path.join(__dirname,'..'),found=[];
 for(const dir of ['services','core'])for(const name of fs.readdirSync(path.join(root,dir),{recursive:true})){
  const file=path.join(root,dir,String(name));if(!file.endsWith('.cjs')||file===path.join(root,'core','explorer.cjs'))continue;
  const text=fs.readFileSync(file,'utf8');
  if(text.includes('/select,')||/spawn\('explorer\.exe'/.test(text))found.push(String(name));
 }
 assert.deepEqual(found,[]);
 const bridge=fs.readFileSync(path.join(root,'services','bridge.cjs'),'utf8');
 for(const [action,call] of [["request.kind==='reveal'",'reveal(file,spawn)'],["case 'diagnostics_reveal'",'reveal(file,spawn)'],["case 'logs_export_reveal'",'reveal(file,spawn)'],["case 'grammar_bluebook_import'",'open(file,spawn)'],
  ["case 'open_source'",'browse(url,spawn)'],["case 'charts_open'",'browse(url,spawn)'],["case 'daily_open'",'browse(url,spawn)']]){
  const at=bridge.indexOf(action),next=bridge.indexOf(" case '",at+action.length);
  assert.ok(at>=0&&bridge.slice(at,next).includes("require('../core/explorer.cjs')."+call),action);
 }
});
/* the page's api(): several buttons drop their own error, so the page itself says that nothing was opened */
test('a click that opened nothing is said on the page, after whatever the button says itself',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'..','web','app.js'),'utf8').replace(/\r\n/g,'\n'),from=source.search(/const sayOpenFailed=|const api=\(action/),end="finally(()=>clearTimeout(timer));};";
 const text=source.slice(from,source.indexOf(end,from)+end.length),shown=[];
 const api=new Function('invoke','toast','errorMessage','quickActions','slowReads',text+';return api;')(async(_,{request})=>{throw Error(request.fails);},m=>shown.push(m),e=>'said '+e.message,new Set(),new Set());
 await api('open_source',{fails:'OPEN_FAILED'}).catch(()=>shown.push('…'));await api('open_source',{fails:'INVALID_SOURCE_URL'}).catch(()=>{});await api('jp_restore_steam',{fails:'STEAM_MISSING'}).catch(()=>{});await api('launch',{fails:'STEAM_MISSING'}).catch(()=>{});
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(shown[0],'…');assert.deepEqual(shown.slice(1),['said OPEN_FAILED','said STEAM_MISSING'],'a start says it in its own window');
 const line=source.slice(source.indexOf('OPEN_FAILED:({'));for(const language of ['zh','en','ja'])assert.match(line.slice(0,400),new RegExp(language+":'[^']{20,}'"));
});
