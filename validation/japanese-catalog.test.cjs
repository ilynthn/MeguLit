// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const catalog=require('../services/japanese-catalog.cjs');

function publish(t,packages) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'jp-publish-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.writeFileSync(path.join(root,'source.json'),JSON.stringify({version:1,packages}));
  // Capture Wrangler's destination and stdin without starting a shell or contacting R2.
  const run=spawnSync(process.execPath,['-e',`
    require('node:child_process').execSync=(command,{input})=>{
      require('node:fs').writeFileSync('put.json',JSON.stringify({command,input}));
    };
    require(process.argv[1]);
  `,require.resolve('../tools/japanese-catalog.cjs'),'source.json','--publish'],{cwd:root,windowsHide:true,encoding:'utf8'});
  const file=path.join(root,'put.json');
  return {root,run,put:fs.existsSync(file)&&JSON.parse(fs.readFileSync(file))};
}

test('published R2 object reaches the desktop through the configured mirror route',async t=>{
  const pack={vndbId:'v123',exeSha256:'a'.repeat(64),sha256:'b'.repeat(64),format:'zip',
    kind:'langpack',engine:'nscripter',release:'test',size:4,urls:['https://example.org/test.zip']};
  const {root,run,put}=publish(t,[pack]);
  assert.equal(run.status,0,run.stderr);
  assert.ok(put,'no catalog uploaded to R2');
  const config=fs.readFileSync(path.join(__dirname,'../site/mirror/wrangler.toml'),'utf8');
  const bucket=config.match(/^bucket_name = "([^"]+)"/m)[1];
  const base=config.match(/^PUBLIC_BASE = "([^"]+)"/m)[1];
  const [,target]=put.command.match(/^npx wrangler r2 object put (\S+) --pipe --remote$/);
  assert.equal(catalog.endpoint,base+'/japanese-data.json');
  assert.equal(target,bucket+new URL(catalog.endpoint).pathname);
  const worker=(await import('../site/mirror/src/index.mjs')).default;
  const BUCKET={get:key=>bucket+'/'+key===target?{body:put.input}:null};
  const network={request:async url=>({bytes:await (await worker.fetch(new Request(url),{BUCKET})).text()})};
  assert.deepEqual(await catalog.load(root,network),{from:'mirror',version:1,packages:[pack]});
});

test('an empty catalog cannot replace published packages',t=>{
  const {run,put}=publish(t,[]);
  assert.equal(put,false);
  assert.match(run.stderr,/JP_CATALOG_EMPTY/);
  assert.notEqual(run.status,0);
});
