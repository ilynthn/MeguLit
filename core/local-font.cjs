'use strict';
const fs=require('node:fs');
const {repairLegacyFont}=require('./font-map.cjs');
const gameFontPath=process.env.MEGULIT_LOCAL_FONT||'';
function localFontScript(file=gameFontPath){
  let data;
  try{const info=fs.statSync(file);if(!info.isFile()||info.size<12||info.size>16000000)return '';data=repairLegacyFont(fs.readFileSync(file),fs.readFileSync('C:/Windows/Fonts/simhei.ttf')).buffer.toString('base64');}catch{return '';}
  return `(async()=>{if(window.__megulitGameFontLoaded)return;try{const face=new FontFace('MeguLitSubahibiCN','url(data:font/ttf;base64,${data})',{weight:'400',style:'normal'});await face.load();document.fonts.add(face);window.__megulitGameFontLoaded=true;if(window.__megulitChinese){window.__megulitChinese.fontMessage='中文字体：已加载本机素晴日汉化 font.ttf';window.__megulitChinese.alignText?.();}}catch{if(window.__megulitChinese)window.__megulitChinese.fontMessage='汉化字体加载失败，暂用系统黑体';}})();`;
}
module.exports={localFontScript,gameFontPath};
