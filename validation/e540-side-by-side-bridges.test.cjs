'use strict';
/* E540: a side-by-side test copy (MEGULIT_SIDE_BY_SIDE=1) must not end the GalWindowBridge of another MeguLit folder when it
   cannot take Alt+T: doing so unbound the other copy's game (opening tests of three agents kept losing their hooks). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','native','GalWindowBridge.cs'),'utf8');
test('hotkey contention never terminates another installation, including outside side-by-side mode',()=>{
 assert.doesNotMatch(src,/EndForeignBridges|GetProcessesByName\("GalWindowBridge"\)/);
});
test('the bridge inherits the environment of the reader service',()=>{
 const gal=fs.readFileSync(path.join(__dirname,'..','core','gal-native.cjs'),'utf8');
 const spawn=gal.slice(gal.indexOf("'GalWindowBridge.exe'"),gal.indexOf("'GalWindowBridge.exe'")+3000);
 assert.doesNotMatch(spawn,/env:\{(?![^}]*process\.env)/);
});
