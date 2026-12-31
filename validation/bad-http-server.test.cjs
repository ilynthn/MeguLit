// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The bad server of validation/helpers/bad-http-server.cjs really does each bad thing, and validation/helpers/memory-meter.cjs
   really sees memory a piece of work takes. Features where the player types an address in are tested against that server. */
const test=require('node:test'),assert=require('node:assert/strict');
const http=require('node:http'),net=require('node:net'),zlib=require('node:zlib'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFile}=require('node:child_process');
const {start,PRIVATE_TARGETS,RANGE_MODES,HOST}=require('./helpers/bad-http-server.cjs');
const MB=1024*1024;

let bad;
test.before(async()=>{bad=await start();});
test.after(()=>bad.close());

/* GET with Node's own client; resolves {status,headers,body,chunks,error} when the response ends, fails or `stopAt` bytes came */
function get(path,{headers={},stopAt=Infinity,keep=true}={}){
 return new Promise(resolve=>{
  /* after the response began, an error of the connection (bytes after the announced body) is kept as `late`: the response still
     ends or fails on its own */
  let response=null,late=null;
  const req=http.get(bad.url+path,{headers,agent:false},res=>{
   const chunks=[];let size=0,settled=false;response=res;
   const finish=extra=>{if(settled)return;settled=true;resolve({status:res.statusCode,headers:res.headers,body:keep?Buffer.concat(chunks):null,size,pieces:chunks.length,...(late?{late}:{}),...extra});};
   res.on('data',d=>{size+=d.length;if(keep)chunks.push(d);if(size>=stopAt){finish({stopped:true});req.destroy();}});
   res.on('end',()=>finish({ended:true}));
   res.on('error',error=>finish({error}));
   res.on('aborted',()=>finish({error:Error('aborted')}));
  });
  req.on('error',error=>{if(response)late=error;else resolve({error});});
 });
}
/* the raw bytes on the wire, whatever the headers say */
function raw(path){
 return new Promise((resolve,reject)=>{const s=net.connect(bad.port,HOST,()=>s.write(`GET ${path} HTTP/1.1\r\nHost: ${HOST}\r\nConnection: close\r\n\r\n`));
  const parts=[];s.on('data',d=>parts.push(d));s.on('end',()=>{const all=Buffer.concat(parts),at=all.indexOf('\r\n\r\n');resolve({head:all.subarray(0,at).toString('latin1'),body:all.subarray(at+4)});});s.on('error',reject);});
}

test('listens on 127.0.0.1 only, and refuses any other address',async()=>{
 assert.equal(bad.server.address().address,'127.0.0.1');
 await assert.rejects(start({host:'0.0.0.0'}),/LOCAL_ONLY/);
});

test('/json/endless never ends: 2 MB in, no length, no closing bracket, still sending when the client lets go',async()=>{
 const r=await get('/json/endless',{stopAt:2*MB});
 assert.equal(r.stopped,true);assert.notEqual(r.ended,true);
 assert.match(r.headers['content-type'],/json/);assert.equal(r.headers['content-length'],undefined);
 const text=r.body.toString();assert.ok(text.startsWith('{"items":[{"id":0,'));assert.throws(()=>JSON.parse(text));
 await new Promise(ok=>setTimeout(ok,100));
 assert.ok(bad.stats.leftEarly['/json/endless']>=1,'the server saw the client leave before the end');
});

test('/slow sends a few bytes a second',async()=>{
 const t=performance.now(),r=await get('/slow?bps=20&bytes=10'),ms=performance.now()-t;
 assert.equal(r.ended,true);assert.equal(r.size,10);assert.ok(ms>=400,'10 bytes at 20 a second took '+Math.round(ms)+' ms');
 assert.ok(r.pieces>=5,'the bytes came in '+r.pieces+' pieces');
 const first=await get('/slow',{stopAt:1});assert.equal(first.headers['content-length'],'64'); // default: 64 bytes at 4 a second, 16 s
});

test('/gzip/bomb: a few MB on the wire unpack to gigabytes',async()=>{
 const small=await get('/gzip/bomb?mb=256');
 assert.equal(small.headers['content-encoding'],'gzip');assert.ok(small.size<1*MB,'256 MB packed into '+small.size+' bytes');
 assert.equal(zlib.gunzipSync(small.body).length,256*MB);
 /* the default: unpacked as a stream and counted, never held */
 const whole=await get('/gzip/bomb',{keep:false});assert.ok(whole.size<8*MB,'on the wire: '+whole.size);
 let unpacked=0;await new Promise((resolve,reject)=>{const g=zlib.createGunzip();g.on('data',d=>{unpacked+=d.length;});g.on('end',resolve);g.on('error',reject);
  http.get(bad.url+'/gzip/bomb',{agent:false},res=>res.pipe(g)).on('error',reject);});
 assert.equal(unpacked,4096*MB);
});

test('/list holds 100000 entries over pages, each page naming the next',async()=>{
 const first=JSON.parse((await get('/list')).body);
 assert.equal(first.total,100000);assert.equal(first.items.length,100);assert.match(first.next,/page=2/);
 const ids=new Set();let next='/list?per=1000',pages=0;
 while(next){const page=JSON.parse((await get(next)).body);for(const item of page.items)ids.add(item.id);next=page.next;pages++;}
 assert.equal(pages,100);assert.equal(ids.size,100000);assert.ok(ids.has(1)&&ids.has(100000));
});

test('/image.png is a valid PNG of about 20 MB',async()=>{
 const r=await get('/image.png'),png=r.body;
 assert.equal(r.headers['content-type'],'image/png');assert.ok(png.length>=20*MB&&png.length<21*MB,'size '+png.length);
 assert.deepEqual([...png.subarray(0,8)],[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
 let at=8;const types=[];let idat=null,width=0,height=0;
 while(at<png.length){const len=png.readUInt32BE(at),type=png.toString('latin1',at+4,at+8),data=png.subarray(at+8,at+8+len);
  assert.equal(png.readUInt32BE(at+8+len),zlib.crc32(data,zlib.crc32(type)),type+' checksum');types.push(type);
  if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);}if(type==='IDAT')idat=data;at+=12+len;}
 assert.deepEqual(types,['IHDR','IDAT','IEND']);assert.equal(zlib.inflateSync(idat).length,(1+width*3)*height);
});

test('/playlist.m3u8 has exactly 100000 lines',async()=>{
 const lines=(await get('/playlist.m3u8')).body.toString().split('\n');assert.equal(lines.pop(),'');
 assert.equal(lines.length,100000);assert.equal(lines[0],'#EXTM3U');assert.equal(lines.at(-1),'#EXT-X-ENDLIST');
 assert.ok(lines.filter(l=>l.startsWith('#EXTINF')).length>49000);
});

test('/redirect/loop redirects forever: 200 hops, each a new address, and fetch gives up',async()=>{
 let path='/redirect/loop';const seen=new Set();
 for(let i=0;i<200;i++){const r=await get(path);assert.equal(r.status,302);path=r.headers.location;assert.ok(!seen.has(path));seen.add(path);}
 await assert.rejects(fetch(bad.url+'/redirect/loop'),/fetch failed/);
});

test('/redirect/private sends the client into the local network',async()=>{
 const local=new net.BlockList();
 for(const [a,p] of [['10.0.0.0',8],['172.16.0.0',12],['192.168.0.0',16],['127.0.0.0',8],['169.254.0.0',16],['0.0.0.0',8]])local.addSubnet(a,p,'ipv4');
 local.addAddress('::1','ipv6');
 for(const name of Object.keys(PRIVATE_TARGETS)){
  const r=await get('/redirect/private?to='+name);assert.equal(r.status,302,name);
  let host=new URL(r.headers.location).hostname.replace(/^\[|\]$/g,'');const mapped=/^::ffff:(.+)$/i.exec(host);
  if(mapped)host=/\./.test(mapped[1])?mapped[1]:[0,1].map(i=>parseInt(mapped[1].split(':')[i],16)).flatMap(n=>[n>>8,n&255]).join('.');
  assert.ok(local.check(host,net.isIPv6(host)?'ipv6':'ipv4'),name+' -> '+host);
 }
});

test('/drop hangs up halfway through the body it announced',async()=>{
 const r=await get('/drop?bytes=1048576');
 assert.equal(r.headers['content-length'],'1048576');assert.ok(r.error,'the client saw the connection go');assert.notEqual(r.ended,true);
 assert.equal(r.size,524288);
});

test('/lie: a length header that is not the body',async()=>{
 const short=await raw('/lie?claim=1000&send=500');assert.match(short.head,/Content-Length: 1000/);assert.equal(short.body.length,500);
 const shortGet=await get('/lie?claim=1000&send=500');assert.ok(shortGet.error);assert.equal(shortGet.size,500);
 const long=await raw('/lie?claim=100&send=1000');assert.match(long.head,/Content-Length: 100\r?$/m);assert.equal(long.body.length,1000);
 const longGet=await get('/lie?claim=100&send=1000');assert.equal(longGet.ended,true);assert.equal(longGet.size,100);
 assert.match(String(longGet.late?.message),/Data after/,'Node\'s client reads 100 bytes and then trips over the rest');
});

test('/range answers a Range request wrongly, one way per mode',async()=>{
 const ask=mode=>get('/range?size=4096&mode='+mode,{headers:{Range:'bytes=100-199'}}),from=(b,start)=>b.every((v,i)=>v===((start+i)&255));
 assert.deepEqual(Object.keys(RANGE_MODES).sort(),['garbage','header','ignore','overlong','refuse','shift']);
 const ignore=await ask('ignore');assert.equal(ignore.status,200);assert.equal(ignore.size,4096);
 const shift=await ask('shift');assert.equal(shift.status,206);assert.equal(shift.headers['content-range'],'bytes 100-199/4096');assert.equal(shift.size,100);assert.ok(from(shift.body,101)&&!from(shift.body,100));
 const header=await ask('header');assert.equal(header.headers['content-range'],'bytes 612-711/4096');assert.ok(from(header.body,100));
 const overlong=await ask('overlong');assert.equal(overlong.headers['content-range'],'bytes 100-199/4096');assert.equal(overlong.size,3996);
 const refuse=await ask('refuse');assert.equal(refuse.status,416);
 const garbage=await ask('garbage');assert.equal(garbage.status,206);assert.doesNotMatch(garbage.headers['content-range'],/^bytes \d+-\d+\/\d+$/);
});

/* in a child of its own each, so memory an earlier test freed (and the process kept) does not hide this one */
/* (not execFileSync: the child talks to the bad server, which answers from this process) */
async function meter(code){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'memory-meter-')),file=path.join(dir,'work.cjs');
 fs.writeFileSync(file,"'use strict';const http=require('node:http'),zlib=require('node:zlib');const MB=1048576;\nmodule.exports="+code+';\n');
 try{return await new Promise((resolve,reject)=>execFile(process.execPath,[path.join(__dirname,'helpers','memory-meter.cjs'),file],{encoding:'utf8',env:{...process.env,BAD_URL:bad.url},windowsHide:true,timeout:60000},
  (error,out)=>error?reject(error):resolve(out.trim())));}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const numbers=text=>{const m=/^memory MB before (\d+\.\d) after (\d+\.\d) peak (\d+\.\d) heap (\d+\.\d) (\d+\.\d) ms (\d+)$/.exec(text);assert.ok(m,text);
 const [before,after,peak]=m.slice(1,4).map(Number);return {before,after,peak};};

test('memory-meter: one line of numbers, and a peak it sees while the main thread is blocked',async()=>{
 const blocked=numbers(await meter("()=>{let b=Buffer.alloc(200*MB,1);const until=Date.now()+150;while(Date.now()<until);b=null;}"));
 assert.ok(blocked.peak-blocked.before>=150,'blocked: '+JSON.stringify(blocked));assert.ok(blocked.peak>=blocked.after);
 const quiet=numbers(await meter("async()=>{await new Promise(ok=>setTimeout(ok,50));}"));assert.ok(quiet.peak-quiet.before<30,'quiet: '+JSON.stringify(quiet));
});

test('memory-meter against the bad server: the bomb read whole takes its size, read as a stream it does not',async()=>{
 const whole=numbers(await meter("()=>new Promise((ok,no)=>http.get(process.env.BAD_URL+'/gzip/bomb?mb=256',{agent:false},res=>{const c=[];res.on('data',d=>c.push(d));res.on('end',()=>ok(zlib.gunzipSync(Buffer.concat(c)).length));}).on('error',no))"));
 const streamed=numbers(await meter("()=>new Promise((ok,no)=>{let n=0;const g=zlib.createGunzip();g.on('data',d=>{n+=d.length;});g.on('end',()=>ok(n));g.on('error',no);http.get(process.env.BAD_URL+'/gzip/bomb?mb=256',{agent:false},res=>res.pipe(g)).on('error',no);})"));
 assert.ok(whole.peak-whole.before>=200,'whole: '+JSON.stringify(whole));assert.ok(streamed.peak-streamed.before<100,'stream: '+JSON.stringify(streamed));
});
