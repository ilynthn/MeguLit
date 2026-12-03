// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {PassThrough} = require('node:stream');
const readline = require('node:readline');
const path = require('node:path');
const {source} = require('../../services/macos/start-with-source.cjs');

async function main() {
  const [windowHelper, root] = process.argv.slice(2);
  const game = spawn(windowHelper, [], {stdio:['ignore','pipe','inherit']});
  let shell, feed;
  const deadline = setTimeout(() => {
    console.error('WKWebView test deadline');
    game.kill();
    shell?.kill();
  }, 150000);
  try {
    const output = readline.createInterface({input:game.stdout});
    const [identity] = await once(output, 'line');
    const match = /^(\d+):(\d+)$/.exec(identity);
    assert.ok(match && Number(match[1]) === game.pid, 'expected our own fixture window');
    const input = new PassThrough();
    feed = await source(input, {owner:game.pid, windowID:Number(match[2])});
    shell = spawn(path.join(root,'megulit'), ['--headless-check','--reader-source-test'], {
      cwd:root, stdio:['ignore','pipe','inherit'],
      env:{...process.env, MEGULIT_ROOT:root, MEGULIT_TEST_WINDOW:identity, MEGULIT_READER_SOURCE:JSON.stringify(feed.grant)}});
    const exited = once(shell,'close');
    const expected = ['今日は図書館へ行きます。','明日は海に出かけます。'];
    let steps = 0;
    for await (const line of readline.createInterface({input:shell.stdout})) {
      if (!line.startsWith('WK_RESULT ')) continue;
      assert.equal(line, 'WK_RESULT ' + steps);
      console.log(['WKWebView reader ready','WKWebView painted first Japanese page',
        'WKWebView painted second Japanese page','WKWebView removed sentence after EOF'][steps]);
      if (steps < 2) input.write(JSON.stringify({type:'hookSource',hookActive:true,text:expected[steps]}) + '\n');
      if (steps === 2) input.end();
      steps++;
    }
    assert.equal((await exited)[0], 0);
    assert.equal(steps, 4);
  } finally { clearTimeout(deadline); feed?.close(); shell?.kill(); game.kill(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
