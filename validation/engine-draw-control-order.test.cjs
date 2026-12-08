// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The order of the '#' lines in the engine-draw control file (core/engine-draw.cjs krkrControlText). The BGI and MAGES readers
   (native/megulithook/BgiDraw.h, MagesDraw.h ParseControl) stop at the first '#' line they do not know, so a line only KiriKiri
   reads must come after every line they need (#role). '#hidename' (draw.hideNames) once came before '#choiceframe' / '#role':
   a game with both hideNames and viaRoles lost its roles on BGI and MAGES. The lines those readers skip are taken from their
   C++ source here, so a reader that learns a new line is followed without editing this test. KiriKiri reads every '#' line:
   checked through the real control reader of native/krkrtext/script.inc (the TJS harness of engine-draw-krkr.test.cjs). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const ED=require('../core/engine-draw.cjs');
const root=path.join(__dirname,'..');

/* the '#' lines a reader passes over on its way to the end of its '#' block: exact lines (line=="x" / line!="x") and prefixes
   (line.compare(0,n,"x")), read off the one line of ParseControl that decides between going on and stopping */
function skipped(file,marker){
 const src=fs.readFileSync(path.join(root,'native','megulithook',file),'utf8'),body=src.slice(src.indexOf('static bool ParseControl'));
 const line=body.split(/\r?\n/).find(l=>l.includes(marker));assert.ok(line,file+': the line of ParseControl that skips or stops');
 const exact=[...line.matchAll(/line[!=]="([^"]+)"/g)].map(m=>m[1]),prefix=[...line.matchAll(/line\.compare\(0,\d+,"([^"]+)"\)/g)].map(m=>m[1]);
 assert.ok(exact.length+prefix.length>0,file+': no skipped line found');
 return t=>exact.includes(t)||prefix.some(p=>t.startsWith(p));
}
/* what the reader gets out of the control file: the #role lines it reached before it stopped */
function rolesRead(text,skips){
 const lines=text.split('\r\n').slice(1),roles=[];
 for(const t of lines){if(t.startsWith('#role ')){roles.push(t.slice(6));continue;}if(t.startsWith('#table mages'))continue;if(skips(t))continue;break;}
 return roles;
}
const readers={BGI:skipped('BgiDraw.h','line!="#clearline"'),MAGES:skipped('MagesDraw.h','line=="#clearline"')};
const all={roles:true,zh:true,table:'#table mages 1:2',clear:true,hideNames:true,names:true,choiceFrames:['^sel'],viaRoles:['3d412,31e49=name','40000=choice']};

test('BGI and MAGES still reach every #role when draw.hideNames is on too',()=>{
 const text=ED.krkrControlText(all,new Map([['今日は',{zh:'今天'}]]));
 assert.match(text,/\r\n#hidename\r\n/);
 for(const [name,skips] of Object.entries(readers))assert.deepEqual(rolesRead(text,skips),all.viaRoles,name+' read the roles before it stopped');
 /* without hideNames the file is the one main wrote */
 const off=ED.krkrControlText({...all,hideNames:false},new Map());
 assert.doesNotMatch(off,/hidename/);
 for(const [name,skips] of Object.entries(readers))assert.deepEqual(rolesRead(off,skips),all.viaRoles,name);
});

test('the KiriKiri reader still sees #hidename after the #role and #choiceframe lines',()=>{
 const file=path.join(__dirname,'engine-draw-krkr.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
 rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));rig._compile(source.slice(0,source.indexOf("test('"))+'\nmodule.exports={harness};',file);
 const text=ED.krkrControlText({...all,table:''},new Map([['今日は',{zh:'今天'}]]));
 const h=rig.exports.harness({ctl:text});h.st.ctl();
 assert.equal(h.st.cfg.hideName,1);assert.equal(h.st.cfg.clear,1);
});
