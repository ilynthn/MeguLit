'use strict';
// 2026-11-13 launch plate (user pick F1 切角·实心): 启动游戏 is a folded-corner plate. Since 2026-12-06 every other primary is the
// glass pill in controls-b.css (glass-dialogs.test.cjs checks the computed styles).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=f=>fs.readFileSync(path.join(__dirname,'../web',f),'utf8');

test('launch-plate.css loads after controls-b.css and before settings-dict.css',()=>{
 const html=web('index.html');const b=html.indexOf('controls-b.css'),l=html.indexOf('launch-plate.css'),d=html.indexOf('settings-dict.css');
 assert.ok(b>0&&l>b&&d>l);
});

test('the plate draws only 启动游戏; wizard, goal, Anki and dialog primaries are the glass pill',()=>{
 const css=web('launch-plate.css'),glass=web('controls-b.css');
 assert.ok(css.includes('.main .detail-actions>button.primary'));
 assert.doesNotMatch(css,/:is\(button\.primary,\.g-btn\.primary/,'no other primary gets the plate');
 for(const s of ['button.primary','.dev-notice-actions button[data-ok]:not(.notice-go)','[data-lg-ok]'])assert.ok(glass.includes(s),s);
 assert.match(glass,/border-radius:999px!important;background:var\(--mgc-glass\)!important/);
 assert.match(css,/clip-path:polygon\(0 0,calc\(100% - var\(--fold\)\) 0,100% var\(--fold\)/);
 assert.match(css,/detail-actions>button\.primary:not\(\.icon-button\):not\(\.titlebar \*\):not\(\.mgl-x\)\{height:52px/);
 assert.match(css,/\[aria-busy=true\]::before\{inset:0 auto 0 0!important;height:100%!important;max-height:none!important;width:calc\(var\(--lp-progress,0\)\*100%\)/);
 assert.doesNotMatch(css,/mgl-sweep 1\.1s/);
 assert.match(css,/@property --fold\{syntax:"<length>";inherits:true/,'the fold size must reach ::after');
 assert.match(css,/:hover:not\(:disabled\)\{--fold:42px\}/,'hover folds the launch corner down');
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.doesNotMatch(web('controls-b.css'),/diamond seal \*\/\r?\n& body \.main \.detail-actions/);
});

test('startGame marks the button busy and restores its label',()=>{
 const app=web('app.js');
 assert.match(app,/launchInFlight=true;if\(button\)button\.disabled=true;markLaunching\(button,true\);const tracker=trackLaunch\(button,id\);/);
 assert.match(app,/finally\{launchInFlight=false;tracker\.stop\(\);if\(button\)button\.disabled=false;if\(failed&&button\)setTimeout\(\(\)=>markLaunching\(button,false\),2600\)/);
 assert.match(web('../services/bridge.cjs'),/case 'launch_progress'/);
 assert.match(app,/const LAUNCHING=\{zh:'启动中…',ja:'起動中…',en:'Starting…'\}/);
});
