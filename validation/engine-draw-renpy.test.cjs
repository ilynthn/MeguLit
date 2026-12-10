// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* engine-draw, Ren'Py (native/MeguLitRenpy.py): the script against the stand-in Ren'Py (native/renpytext/selftest/host.py
   --sink-draw), no game. The control file is one an older kernel wrote for draw.roles + draw.embed with a replacement for
   the line (ruby and Chinese). Owner 2026-12-10: the game never draws MeguLit's text, so that file must change nothing in
   the game: the original stays hidden (MeguLit draws it) and no Text gets MeguLit's ruby or translation. Before, the say
   Text was given `{rb}今日{/rb}{rt}きょう{/rt}は晴れ` + the Chinese and the line was reported hidden=0 emb=2. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const TP=require('../core/text-paths.cjs');
const root=path.join(__dirname,'..');
function python(){for(const [cmd,args] of [['python',['-I']],['py',['-3','-I']]]){const r=spawnSync(cmd,[...args,'-c','import sys;print(sys.version_info[0])'],{encoding:'utf8',windowsHide:true});if(r.status===0&&r.stdout.trim()==='3')return [cmd,args];}return null;}
const py=python();

test('Ren\'Py: an old draw.embed control file with a replacement: the line stays hidden for MeguLit to draw, the game draws no translation',{skip:!py&&'no Python 3'},()=>{
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-renpy-draw-')),ctl=path.join(dir,'ctl.txt');
 try{
  const r=spawnSync(py[0],[...py[1],path.join(root,'native/renpytext/selftest/host.py'),'--sink-draw',path.join(root,'native/MeguLitRenpy.py'),ctl],{encoding:'utf8',windowsHide:true});
  assert.equal(r.status,0,r.stderr);const out=JSON.parse(r.stdout);
  const recs=out.filter(l=>l.startsWith('ToMe_CHARS ')).map(l=>TP.parseChars(l.replace(/\x1f/g,'\n')));
  assert.ok(recs.every(Boolean),'every record parses');
  assert.deepEqual(recs.filter(x=>!x.role).map(x=>[x.text,x.hidden,x.emb,x.rects.length]),[['今日は晴れ',true,undefined,5]],'hidden=1, no emb: MeguLit draws the line');
  assert.deepEqual(recs.filter(x=>x.role).map(x=>[x.role,x.id,x.text,x.box]),[['name','N:0','Eileen',[160,490,120,30]],['choice','C:0','はい',[500,250,48,34]],['choice','C:1','いいえ',[500,330,72,34]],['choice','C:','',[0,0,0,0]]],
   'draw.roles as before: name box, the captions that lead somewhere (a None caption is a heading), an empty snapshot when the menu returns');
  assert.equal(out.find(l=>l.startsWith('HOST ')),'HOST set_calls=[] restarts=0','no Text is given other text');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
