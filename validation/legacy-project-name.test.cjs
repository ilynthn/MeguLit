// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const root=path.join(__dirname,'..');
const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:32*1024*1024}).split('\0').filter(Boolean);
const name='tomo'+'yo',title=name[0].toUpperCase()+name.slice(1);
const credit='['+title+'](https://github.com/46daishi/'+name+')（最早的灵感）';
const slug=name+'-after-it-s-a-wonderful-life',seed='The Seed/reallive/'+slug+'/';
const gameFiles=new Set([seed+'game.json','native/megulithook/selftest/reallivedraw-snippets.h',
 'validation/fixtures/engine-sigs/reallive-draw.json','validation/reallive-menu.test.cjs',
 'validation/reallive-return.test.cjs','validation/reallive-source-hide.test.cjs']);
// 智代アフター is a game. Its match title, RealLive fixture ID and generated symbols are independent of the project.
const gameId=new RegExp('(?:\\b'+slug+'\\b|\\b'+name+'-after\\b|\\bReallive(?:Sites)?_'+name+'_after\\b)','g');
function violations(file,text){
 const bad=[];let heading='',credited=false;
 for(const [i,line] of text.split(/\r?\n/).entries()){
  if(/^#+ /.test(line))heading=line;
  if(!line.toLowerCase().includes(name))continue;
  let rest=line;
  if(!credited&&((file==='README.md'&&line.startsWith('致谢：'))||(file==='docs/guide-zh.md'&&heading==='## 致谢'&&line.startsWith('[LunaHook]')))){
   rest=line.replace(credit,'');credited=rest!==line;
  }
  if(!credited&&file==='THIRD-PARTY.md'&&line.startsWith('- '+title+': historical inspiration and legacy input-data compatibility.')){
   credited=true;
   rest=line.replace(title,'');
  }
  if(!credited&&file==='web/credits.json'&&line.includes('"name": "'+name+'"')&&line.includes('"url": "https://github.com/46daishi/'+name+'"')){
   credited=true;
   rest=line.replace('"name": "'+name+'"','').replace('"match": ["'+title+'"]','').replace('https://github.com/46daishi/'+name,'');
  }
  if(gameFiles.has(file))rest=rest.replace(gameId,'');
  // The sole on-disk namespace still needed for pre-1.4.27 settings and Anki lookups.
  if(file==='web/legacy-data.js'&&line==="export const legacyNamespace='"+name+"';")continue;
  if(rest.toLowerCase().includes(name))bad.push(file+':'+(i+1));
 }
 return bad;
}
test('only the exact inspiration credit in the two guides is accepted',()=>{
 const line='致谢：'+credit,guide='## 致谢\n\n[LunaHook](https://example.org) · '+credit;
 assert.deepEqual(violations('README.md',line),[]);
 assert.deepEqual(violations('docs/guide-zh.md',guide),[]);
 for(const [file,text] of [['README.md',line+' '+title],['README.md',line+'\n'+line],['README.md',line.replace('46daishi','elsewhere')],
  ['docs/guide-zh.md',guide.replace('致谢','安装')],['another.md',line],['web/app.js','// @legacy-'+name],['web/legacy-data.js',name.toUpperCase()]]){
  assert.equal(violations(file,text).length,1,text);
 }
});
test('retired project name cannot return in file names, code, fixtures or documentation',()=>{
 assert.equal(require('../web/legacy-data.js').legacyNamespace,name,'existing user data namespace');
 const paths=['--','.',':!preserved/'];
 const files=git(['ls-files','-z','--cached','--others','--exclude-standard',...paths]);
 const bad=files.filter(f=>f.replace(seed,'').toLowerCase().includes(name)&&fs.existsSync(path.join(root,f)));
 for(const file of git(['grep','--untracked','-ailz','-F',name,...paths])){
  bad.push(...violations(file,fs.readFileSync(path.join(root,file),'utf8')));
 }
 assert.deepEqual(bad,[]);
});
