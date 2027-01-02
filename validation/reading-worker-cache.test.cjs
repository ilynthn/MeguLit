// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02, うたわれるもの（传颂之物）, ほたるゆき（萤雪）, マブラヴ（Muv-Luv）: the readings of a sentence met for the first time came 0.2 to 0.6 s after its characters. The
   word splitter waited for the pages of its dictionaries to come from the disk (480 ms, 47 of them computing). The worker reads them into the file
   cache when it starts. The real core/reading-worker.py runs here with small stand-ins for the two dictionaries */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const python=['python','python3'].find(name=>{try{return spawnSync(name,['-c','import sys;sys.exit(sys.version_info<(3,8))'],{windowsHide:true}).status===0;}catch{return false;}});
test('the dictionaries are read as soon as the worker runs, before the first sentence asks for them, and sentences are answered meanwhile',{skip:!python&&'python unavailable',timeout:60000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-worker-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const put=(name,data)=>{const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);};
 put('sudachidict_full/__init__.py','');put('sudachidict_full/resources/system.dic',Buffer.alloc(5<<20,1));
 put('unidic_lite/__init__.py',"import os\nDICDIR=os.path.join(os.path.dirname(__file__),'dicdir')\n");put('unidic_lite/dicdir/sys.dic',Buffer.alloc(3<<20,1));put('unidic_lite/dicdir/matrix.bin',Buffer.alloc(1<<20,1));
 put('fugashi.py','class Tagger:\n def __init__(self,*a): pass\n def __call__(self,text): return []\n');
 put('sudachipy/__init__.py','');put('sudachipy/tokenizer.py','class Tokenizer:\n class SplitMode: A=0;C=2\n');
 put('sudachipy/dictionary.py','class E:\n def tokenize(self,text,mode): return []\nclass Dictionary:\n def __init__(self,**k): pass\n def create(self): return E()\n');
 for(const name of ['sudachidict-full','sudachipy'])put(name.replace('-','_')+'-1.0.dist-info/METADATA','Metadata-Version: 2.1\nName: '+name+'\nVersion: 1.0\n');
 const child=spawn(python,[path.join(__dirname,'../core/reading-worker.py')],{windowsHide:true,env:{...process.env,MEGULIT_READING_RUNTIME:dir,PYTHONDONTWRITEBYTECODE:'1'},stdio:['pipe','pipe','pipe']});
 const closed=new Promise(done=>child.once('exit',done));t.after(async()=>{child.stdin.end();await closed;});
 const said=[];let errors='';child.stderr.on('data',d=>errors+=d);
 const told=new Promise(done=>require('node:readline').createInterface({input:child.stdout}).on('line',line=>{said.push(JSON.parse(line));if(said.some(m=>m.type==='cached')&&said.some(m=>m.id===1))done();}));
 child.stdin.write('{"id":1,"text":"闇を弾く声"}\n');
 await Promise.race([told,closed,new Promise(r=>setTimeout(r,20000).unref())]);
 assert.equal(said[0]?.type,'ready',errors);
 assert.deepEqual(said.find(m=>m.id===1),{id:1,tokens:[]});
 assert.equal(said.find(m=>m.type==='cached')?.bytes,9<<20,'all three files: '+JSON.stringify(said));
});
