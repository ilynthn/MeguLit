// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),src=fs.readFileSync(path.join(root,'native/unitytext/MeguLitUnityText.cs'),'utf8');
test('plugin listens to role permissions and the hide switch',()=>{
 assert.ok(src.includes('bool want = hideAsked && connected;'));
 for(const k of ['"AdvUguiSelection"','"ChoiceHandlerButton"','"AuthorNamePanel"','"MessageWindow"','n == "Button" || n == "Toggle"'])assert.ok(src.includes(k),k);
});

test('node side: DRAW line out (kept for a reconnect); the plugin is never asked to draw MeguLit text (embed=0, no EMB)',()=>{
 const U=require('../core/text-paths-unity.cjs'),out=[];const u=new U.UnityTextPath({});u.sock={write:s=>out.push(s)};
 u.drawConfig({roles:true,embed:true});u.drawConfig({roles:true,embed:true});u.line('ToMe_UNITY ask 今日は晴れ');
 assert.deepEqual(out,['DRAW roles=1 embed=0 zh=1\n'],'an old embed switch is ignored, an ask from an old plugin is not answered');
 assert.equal(u.drawEmbed,undefined);
 out.length=0;u.push();assert.ok(out[0].includes('DRAW roles=1 embed=0')&&!out[0].includes('EMB '),'a reconnect gets the switches again');
});
