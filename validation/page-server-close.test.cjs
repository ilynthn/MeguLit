// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-01 (CI shard 3, PR #1634 / #1635): reader-opening-notice.test.cjs sat in its after hook until the job's
   30-minute limit. Edge had opened a connection to the test page server without sending a request on it yet, and the
   hook closed the server while Edge was still running. Node's server.close() does not end such a connection and stops
   timing it out, so the close never finished. A raw socket that sends nothing stands in for that Edge connection. */
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),net=require('node:net');
const {startWeb,listenWeb}=require('./library-views-perf.cjs');

async function closesWithOpenConnection(server){
 const socket=net.connect(server.address().port,'127.0.0.1');
 await require('node:events').once(socket,'connect');
 const ended=require('node:events').once(socket,'close');
 let timer;
 try{
  const result=await Promise.race([
   new Promise(resolve=>server.close(()=>resolve('closed'))),
   new Promise(resolve=>{timer=setTimeout(()=>resolve('still open after 3 s'),3000);}),
  ]);
  assert.equal(result,'closed');
  await ended;
 }finally{
  clearTimeout(timer);
  socket.destroy();
  server.closeAllConnections();
 }
}

test('the test page server closes while a browser connection has not sent a request yet',async()=>{
 await closesWithOpenConnection(await startWeb({call(){}}));
});

test('a test server started by listenWeb closes while a browser connection has not sent a request yet',async()=>{
 await closesWithOpenConnection(await listenWeb(http.createServer((req,res)=>res.end())));
});
