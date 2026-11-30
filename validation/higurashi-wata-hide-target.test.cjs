// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {compileRoslyn} = require('./helpers/roslyn-compile.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

test('the script supplies one reader line while the TMP text box hides its redraws', t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-tmp-dialogue-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const fixture = path.join(root, 'Replay.exe');
  const sources = ['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
  compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:DialogueReplay','/out:' + fixture,
    ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name => '/reference:' + name + '.dll'),
    path.join(__dirname,'helpers','higurashi-tmp-replay.cs'), ...sources.map(name => path.join(__dirname,'../native',name + '.cs'))]);
  const published = [];
  const host = new HookNative({}, event => { if (event.hookSource) published.push(event.hookSource); });
  host.trace = () => {};
  host.profile = profileFor({engine:'unity', exe:'HigurashiEp02.exe'});
  const result = spawnSync(fixture, [JSON.stringify(host.bridgeProfile())], {
    cwd:root, env:{...process.env, MEGULIT_ROOT:root, MEGULIT_WORK:root}, encoding:'utf8', windowsHide:true, timeout:15000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const frames = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  let timestamp=10000;
  host.now=()=>timestamp;
  for (const frame of frames.filter(frame => frame.type === 'hookSource')) {
    timestamp+=2000;
    host.sourcePage(frame,frame.sourceName);
  }
  assert.deepEqual(published, ['……あれ。','　目覚まし代りは小鳥のさえずりだった。']);
  const boxes=frames.filter(m=>m.type==='hookTextPos');
  assert.deepEqual(boxes.map(m=>[m.x0,m.y0,m.x1,m.y1,m.sw,m.sh]),[[232,39,1048,520,1280,720],[110,494,1170,648,1280,720]]);
  const replies=frames.filter(m=>m.type==='tmpReply');
  assert.deepEqual(replies.map(m=>m.reply), ['\u2063','\u2063','\u2063'], 'every typewriter frame requests an empty TMP string');
  assert.equal(frames.find(m=>m.type==='readMode').text,replies.at(-1).raw);
  const {GalNative}=require('../core/gal-native.cjs');
  const {Reader}=require('../services/reader.cjs');
  const gal=Object.create(GalNative.prototype), reader=Object.create(Reader.prototype);
  gal.state={gameProcessId:42}; gal.hooks=host; gal.profile=host.profile; gal.preferences={ocrReadLines:true};
  reader.gal=gal; reader.targetLanguage=()=>'zh';
  let visible='';
  reader.runtime={emit:(_,m)=>{visible=m.visible?m.rows[0].text:'';}};
  gal.onEvent=m=>reader.artText(m);
  const pages=[];
  for(const m of frames.filter(m=>m.type==='hookArtScene')){
    gal.hookEvent(m);
    gal.namedArt({type:'artText',source:'image',id:'seed-picture',visible:true,image:'text/si_watanagasi_j.png'});
    pages.push(visible);
  }
  assert.deepEqual(pages,['あなたの乾きを癒せない。','この物語はフィクションです。','昭和58年　初夏','綿流し編','','あなたの乾きを癒せない。','','綿流し編','']);
  const pixels = frames.find(frame => frame.type === 'gameText');
  assert.deepEqual(pixels.visible, ['', ''], 'the text handed back to TMP has no visible dialogue in either draw');
  assert.equal(pixels.adv,'','ADV text with the next-page marker is hidden');
  assert.doesNotMatch(pixels.advMarkup,/<alpha=/i,'a per-character alpha cannot override the transparent outer span');
  assert.equal(pixels.menu, '設定', 'the game still draws its menu');
});
