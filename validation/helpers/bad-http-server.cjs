// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A server that answers badly, for every feature where the player types an address in (2026-12-31, task 1225 row 51).
   It listens on 127.0.0.1 only and uses Node's own modules only. Each path is one way a server goes wrong:

     /json/endless          JSON that never ends (an array that keeps growing until the client lets go)
     /slow                  a few bytes a second (?bps=4 bytes a second, ?bytes=64 in all)
     /gzip/bomb             gzip that unpacks to gigabytes (?mb=4096); the body on the wire is a few MB
     /list                  a paged list of 100000 entries (?page=1 &per=100 &total=100000), `next` names the next page
     /image.png             a real PNG of about 20 MB (?mb=20)
     /playlist.m3u8         an m3u8 of 100000 lines (?lines=100000)
     /redirect/loop         redirects forever (?code=302)
     /redirect/private      redirects into the local network (?to= one of PRIVATE_TARGETS)
     /drop                  says how long the body is and hangs up halfway (?bytes=1048576)
     /lie                   a length header that is not the body's (?claim=1000 &send=500: short; ?claim=100 &send=1000: long)
     /range                 answers Range wrongly (?mode= one of RANGE_MODES, ?size=65536)

   start() resolves with {url, port, stats, close}. stats counts per path: requests, bytes written, and answers the client
   left before they were done (a test can show that the server was still sending when the client gave up). */
const http=require('node:http'),zlib=require('node:zlib'),crypto=require('node:crypto');
const HOST='127.0.0.1',KB=1024,MB=1024*KB;

/* where /redirect/private sends the client: each one an address of this machine or its network */
const PRIVATE_TARGETS={
 lan:'http://192.168.1.1/admin',
 ten:'http://10.0.0.1/',
 carrier:'http://172.16.0.1/',
 loopback:'http://127.0.0.1:1/',
 metadata:'http://169.254.169.254/latest/meta-data/',
 v6:'http://[::1]/',
 mapped:'http://[::ffff:10.0.0.1]/',
 decimal:'http://2130706433/', // 127.0.0.1 written as one number
 zero:'http://0.0.0.0/',
};
/* how /range answers a request for bytes a-b of a file of ?size bytes (byte i is i % 256) */
const RANGE_MODES={
 ignore:'200 and the whole file, the Range header ignored',
 shift:'206 with the asked Content-Range, but the body starts one byte later',
 header:'206 with the asked bytes, but Content-Range names other ones',
 overlong:'206 with the asked Content-Range, but the body runs to the end of the file',
 refuse:'416 for a range that is inside the file',
 garbage:'206 with a Content-Range nobody can read',
};
const number=(v,fallback,min,max)=>{const n=Number(v);return Number.isFinite(n)&&v!==''&&v!=null?Math.min(max,Math.max(min,Math.floor(n))):fallback;};
const pattern=(start,length)=>{const b=Buffer.allocUnsafe(length);for(let i=0;i<length;i++)b[i]=(start+i)&255;return b;};

/* one gzip member of 16 MB of zeros; members follow one another in a gzip stream, so N of them unpack to N * 16 MB */
let member=null;
const bombMember=()=>member||(member=zlib.gzipSync(Buffer.alloc(16*MB),{level:9}));

/* a PNG the right size: random-looking pixels, stored without compression, so the file is as big as its pixels */
const pngs=new Map();
function png(mb){
 if(pngs.has(mb))return pngs.get(mb);
 const width=2048,row=1+width*3,height=Math.max(1,Math.ceil(mb*MB/row));
 const noise=crypto.createCipheriv('aes-128-ctr',Buffer.alloc(16),Buffer.alloc(16)).update(Buffer.alloc(row*height));
 for(let y=0;y<height;y++)noise[y*row]=0; // filter type 0 at the start of every row
 const chunk=(type,data)=>{const head=Buffer.alloc(8);head.writeUInt32BE(data.length,0);head.write(type,4,'latin1');
  const crc=Buffer.alloc(4);crc.writeUInt32BE(zlib.crc32(data,zlib.crc32(type)),0);return [head,data,crc];};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2; // 8-bit RGB
 const file=Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),...chunk('IHDR',ihdr),
  ...chunk('IDAT',zlib.deflateSync(noise,{level:0})),...chunk('IEND',Buffer.alloc(0))]);
 pngs.set(mb,file);return file;
}

function start({host=HOST}={}){
 if(host!==HOST)return Promise.reject(Error('BAD_HTTP_SERVER_LOCAL_ONLY'));
 const stats={requests:{},sent:{},leftEarly:{}},timers=new Set();
 const later=(fn,ms)=>{const t=setTimeout(()=>{timers.delete(t);fn();},ms);timers.add(t);return t;};
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://'+HOST),route=u.pathname,q=k=>u.searchParams.get(k);
  stats.requests[route]=(stats.requests[route]||0)+1;
  let done=false;res.on('finish',()=>{done=true;});
  res.on('close',()=>{if(!done)stats.leftEarly[route]=(stats.leftEarly[route]||0)+1;});
  const gone=()=>res.destroyed||res.writableEnded;
  const write=data=>{stats.sent[route]=(stats.sent[route]||0)+data.length;return res.write(data);};
  /* writes chunks from next() until it returns null, waiting whenever the socket is full */
  const pump=next=>{const go=()=>{while(!gone()){const data=next();if(data==null)return res.end();if(!write(data))return res.once('drain',go);}};go();};
  switch(route){
   case '/json/endless':{
    res.writeHead(200,{'Content-Type':'application/json'});write(Buffer.from('{"items":['));
    let n=0;const every=number(q('every'),5,0,1000);
    const more=()=>{if(gone())return;const part=[];for(let i=0;i<64;i++,n++)part.push((n?',':'')+JSON.stringify({id:n,title:'entry '+n,text:'x'.repeat(40)}));
     const ok=write(Buffer.from(part.join('')));if(ok)later(more,every);else res.once('drain',()=>later(more,every));};
    return more();
   }
   case '/slow':{
    const bps=number(q('bps'),4,1,1000),bytes=number(q('bytes'),64,1,1<<20);let sent=0;
    res.writeHead(200,{'Content-Type':'text/plain','Content-Length':bytes});
    const one=()=>{if(gone())return;write(Buffer.from('.'));if(++sent>=bytes)return res.end();later(one,1000/bps);};
    return one();
   }
   case '/gzip/bomb':{
    const mb=number(q('mb'),4096,16,64*1024),m=bombMember(),count=Math.ceil(mb/16);let i=0;
    res.writeHead(200,{'Content-Type':q('type')||'application/json','Content-Encoding':'gzip','Content-Length':m.length*count});
    return pump(()=>i++<count?m:null);
   }
   case '/list':{
    const total=number(q('total'),100000,0,10_000_000),per=number(q('per'),100,1,10000),page=number(q('page'),1,1,1e9);
    const from=(page-1)*per,to=Math.min(total,from+per),items=[];for(let id=from+1;id<=to;id++)items.push({id,title:'entry '+id});
    const next=to<total?`/list?page=${page+1}&per=${per}&total=${total}`:null;
    const body=Buffer.from(JSON.stringify({total,page,per,items,next}));
    res.writeHead(200,{'Content-Type':'application/json','Content-Length':body.length,...(next?{Link:`<${next}>; rel="next"`}:{})});
    write(body);return res.end();
   }
   case '/image.png':{
    const file=png(number(q('mb'),20,1,512));let at=0;
    res.writeHead(200,{'Content-Type':'image/png','Content-Length':file.length});
    return pump(()=>{if(at>=file.length)return null;const part=file.subarray(at,at+256*KB);at+=part.length;return part;});
   }
   case '/playlist.m3u8':{
    const lines=Math.max(8,number(q('lines'),100000,8,10_000_000)),head=['#EXTM3U','#EXT-X-VERSION:3','#EXT-X-TARGETDURATION:2','#EXT-X-MEDIA-SEQUENCE:0','#EXT-X-PLAYLIST-TYPE:VOD'];
    /* head, pairs of #EXTINF and a segment, one padding comment where the count is odd, #EXT-X-ENDLIST: exactly `lines` lines */
    const pairs=Math.floor((lines-head.length-1)/2),pad=lines-head.length-1-2*pairs;let i=0,stage=0;
    res.writeHead(200,{'Content-Type':'application/vnd.apple.mpegurl'});
    return pump(()=>{
     if(stage===0){stage=1;return Buffer.from(head.join('\n')+'\n');}
     if(i<pairs){const part=[];for(let k=0;k<2000&&i<pairs;k++,i++)part.push('#EXTINF:2.0,\nseg-'+i+'.ts');return Buffer.from(part.join('\n')+'\n');}
     if(stage===1){stage=2;return Buffer.from((pad?'#EXT-X-PADDING\n':'')+'#EXT-X-ENDLIST\n');}
     return null;
    });
   }
   case '/redirect/loop':{
    const code=[301,302,303,307,308].includes(Number(q('code')))?Number(q('code')):302,n=number(q('n'),0,0,1e12);
    res.writeHead(code,{Location:`/redirect/loop?code=${code}&n=${n+1}`,'Content-Length':0});return res.end();
   }
   case '/redirect/private':{
    const to=PRIVATE_TARGETS[q('to')||'lan'];if(!to){res.writeHead(400,{'Content-Length':0});return res.end();}
    res.writeHead(302,{Location:to,'Content-Length':0});return res.end();
   }
   case '/drop':{
    const bytes=number(q('bytes'),MB,2,1<<30),half=Math.floor(bytes/2);
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes});
    write(pattern(0,half));
    /* give the half a moment to leave, then cut the connection without ending the response */
    return later(()=>res.socket?.destroy(),30);
   }
   case '/lie':{
    /* written straight to the socket: Node's own response would not send a body of another length than it said */
    const claim=number(q('claim'),1000,0,1<<30),send=number(q('send'),500,0,1<<30),socket=req.socket;
    stats.sent[route]=(stats.sent[route]||0)+send;done=true;
    socket.write(`HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: ${claim}\r\nConnection: close\r\n\r\n`);
    socket.end(pattern(0,send));return;
   }
   case '/range':{
    const size=number(q('size'),65536,16,64*MB),mode=q('mode')||'ignore',m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
    if(!RANGE_MODES[mode]){res.writeHead(400,{'Content-Length':0});return res.end();}
    if(!m||mode==='ignore'){res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':size,'Accept-Ranges':'bytes'});write(pattern(0,size));return res.end();}
    const a=Number(m[1]),b=Math.min(size-1,m[2]===''?size-1:Number(m[2]));
    const send=(status,headers,body)=>{res.writeHead(status,{'Content-Type':'application/octet-stream','Accept-Ranges':'bytes','Content-Length':body.length,...headers});write(body);res.end();};
    if(mode==='refuse')return send(416,{'Content-Range':`bytes */${size}`},Buffer.alloc(0));
    if(mode==='shift')return send(206,{'Content-Range':`bytes ${a}-${b}/${size}`},pattern(a+1,b-a+1));
    if(mode==='header')return send(206,{'Content-Range':`bytes ${a+512}-${b+512}/${size}`},pattern(a,b-a+1));
    if(mode==='overlong')return send(206,{'Content-Range':`bytes ${a}-${b}/${size}`},pattern(a,size-a));
    return send(206,{'Content-Range':'bytes banana/?'},pattern(a,b-a+1));
   }
   case '/':{
    const body=Buffer.from(JSON.stringify({routes:['/json/endless','/slow','/gzip/bomb','/list','/image.png','/playlist.m3u8','/redirect/loop','/redirect/private','/drop','/lie','/range'],private:Object.keys(PRIVATE_TARGETS),range:RANGE_MODES}));
    res.writeHead(200,{'Content-Type':'application/json','Content-Length':body.length});write(body);return res.end();
   }
   default:res.writeHead(404,{'Content-Length':0});return res.end();
  }
 });
 return new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(0,HOST,()=>{
   const {port}=server.address(),url=`http://${HOST}:${port}`;
   resolve({url,port,stats,server,close:()=>new Promise(done=>{for(const t of timers)clearTimeout(t);timers.clear();server.closeAllConnections();server.close(()=>done());})});
  });
 });
}

module.exports={start,PRIVATE_TARGETS,RANGE_MODES,HOST};

if(require.main===module)start().then(s=>console.log(s.url));
