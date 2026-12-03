// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The kinds of menu and interface text art-text.js draws, one message each, and how the test reads what a player sees of them.
   altt-menu-text-style.test.cjs draws them; validation/fixtures/menu-text-default-look.json is this reading taken from the
   art-text.js before the Alt+T 菜单 settings existed. Rows have room to spare, so no fit loop runs and nothing depends on glyph widths. */
const SCENES=[
 /* an engine menu: one translation under the block */
 {id:'menu:sys',source:'engine',role:'menu',visible:true,sw:1366,sh:768,translation:'系统设置',rows:[{text:'環境設定',x:60,y:60,w:160,h:40}]},
 /* a list of short rows: one translation beside each row, in the game's colour */
 {id:'list',source:'ocr',visible:true,sw:1366,sh:768,rowTranslations:['读取存档','保存进度'],rows:[{text:'ロード',x:60,y:180,w:96,h:32,color:'#ffe9a8'},{text:'セーブ',x:60,y:226,w:96,h:32,color:'#ffe9a8'}]},
 /* text on a picture: a paragraph, its translation under it */
 {id:'para',source:'ocr',visible:true,sw:1366,sh:768,translation:'魔女图鉴：记录已经见过的魔女',rows:[{text:'魔女図鑑：出会った魔女の記録',x:60,y:380,w:420,h:30,color:'#ffffff'}]},
 /* a gallery page with an official translation and its layout: heading beside, body under */
 {id:'page',source:'engine',role:'menu',visible:true,sw:1366,sh:768,translation:'标题\n正文第一行\n正文第二行',presetZh:'标题\n正文第一行\n正文第二行',translationLayout:{fontSize:20,headingRows:1,buttonTop:760},
  rows:[{text:'題名',x:700,y:60,w:80,h:36,zh:'标题'},{text:'本文一行目',x:700,y:120,w:300,h:24,zh:'正文第一行'},{text:'本文二行目',x:700,y:150,w:300,h:24,zh:'正文第二行'}]},
 /* a form control's label */
 {id:'label',controlLabel:true,visible:true,sw:1366,sh:768,translation:'音量',rows:[{text:'音量',x:700,y:400,w:80,h:28}]},
 /* an original the game stopped drawing: MeguLit draws the Japanese itself */
 {id:'hidden',source:'engine',role:'menu',visible:true,sw:1366,sh:768,originalHidden:true,translation:'回想',rows:[{text:'回想',x:700,y:520,w:80,h:36}]},
];
/* every translation and redrawn original that is up: what it says, where its box starts, and the size, colour, font and shift it is painted with */
const SNAP=`(()=>[...document.querySelectorAll('.megulit-art .megulit-art-cn,.megulit-art .megulit-form-translation,.megulit-art .megulit-art-ja')].map(n=>{const s=getComputedStyle(n);
 return {of:n.closest('.megulit-art-item').dataset.artId,kind:n.className.replace('sentence-text ','').replace(' is-late',''),text:n.textContent,left:n.offsetLeft,top:n.offsetTop,
  size:Math.round(parseFloat(s.fontSize)*100)/100,color:s.color,font:s.fontFamily,align:s.textAlign,shadow:s.textShadow,translate:s.translate};}))()`;
/* a bare page with the reader's bridge reduced to what art-text.js asks of it; window.__prefs holds the settings in force */
async function open(browser,sources){
 await browser.evaluate(`document.documentElement.innerHTML='<head></head><body class="megulit-ui-translation" style="margin:0"></body>';window.__prefs={furigana:false};
  window.__megulitChinese={galPreferences:()=>window.__prefs,rubyAnnotations:()=>[],galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1366,clientHeight:768})};1`);
 for(const source of sources)await browser.evaluate(source);
}
const draw=browser=>browser.evaluate(`(async()=>{for(const m of ${JSON.stringify(SCENES)})window.__megulitChinese.artText(m);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));})()`);
module.exports={SCENES,SNAP,open,draw};
