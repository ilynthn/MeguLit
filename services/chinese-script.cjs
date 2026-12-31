// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Bangumi 的中文简介和中文名常是台版繁体，或者简繁混着写（2026-12-18：首页《安達としまむら》简介里出现「培育著名为」「過著」）。
   简体界面看到的这些中文都在这里转成简体，只此一处：Bangumi 条目进服务（novel/online.cjs 的 subjectFrom）时就转好，
   首页、小说详情、来源目录拿到的已经是简体，页面不再各转各的。
   转换用小说双语对照那套 opencc（web/vendor/opencc-js，台湾繁体 → 大陆简体，按词转）。
   本来就是简体的不动：除了「著」以外一个字都不用换，就原样返回（简体里也写「著名」「所著」，tw→cn 会把单独的「著」都当成「着」）。
   「著」是 tw→cn 唯一一个读音分两路的字，词典分不出时按后面的词改回来：「所著」「著有」是写书的「著」，「著名為」「著名叫」是「培育着 / 名为」。
   日文（有假名）的不转。 */
const path=require('node:path'),{pathToFileURL}=require('node:url');
const ZHU=[['所着','所著'],['着有','著有'],['著名为','着名为'],['著名叫','着名叫'],['编着','编著']];
const KANA=/[\p{Script=Hiragana}\p{Script=Katakana}]/u,HAN=/\p{Script=Han}/u;
let ready;
const converter=()=>ready??=import(pathToFileURL(path.join(__dirname,'..','web','vendor','opencc-js','opencc.js')).href)
 .then(O=>{const tw=O.Converter({from:'tw',to:'cn'}),fix=O.CustomConverter(ZHU);return s=>fix(tw(s));});
const changed=(a,b)=>{const x=[...a],y=[...b];return x.length!==y.length||x.some((c,i)=>c!==y[i]&&HAN.test(c)&&c!=='著'&&c!=='着');};
async function hans(text){
 const s=typeof text==='string'?text:'';if(!s||KANA.test(s)||!HAN.test(s))return s;
 const out=(await converter())(s);return changed(s,out)?out:s;
}
module.exports={hans};
