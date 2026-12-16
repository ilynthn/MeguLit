// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const {execFile}=require('node:child_process');
const {language,base}=require('../core/study-languages.cjs');
function voices(tag) {
  const code=language(tag);
  const defaults={en:['en-US','en-GB'],ko:['ko-KR'],zh:['zh-CN','zh-TW','zh-HK']};
  const list=defaults[base(code)];
  if (!list) return [];
  const locale=new Intl.Locale(code);
  const preferred=locale.region?[locale.language+'-'+locale.region]:[];
  if (locale.script==='Hant') preferred.push('zh-TW','zh-HK');
  return [...new Set(preferred.concat(list))];
}
function message(locale) {
  return ({
    zh:'没有找到该语言的本地语音。请在 Windows 的语音设置中安装对应语言的语音包',
    en:'No local voice for this language. Install its voice pack in Windows speech settings.',
    ja:'対応するローカル音声がありません。Windows の音声設定で言語の音声パックを追加してください'
  })[locale]||'STUDY_VOICE_MISSING';
}
function windows(request,locale) {
  return new Promise((resolve,reject)=>{
    const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    const child=execFile(shell,['-NoLogo','-NoProfile','-NonInteractive','-WindowStyle','Hidden','-File',
      path.join(__dirname,'study-speech.ps1')],{windowsHide:true,encoding:'buffer',timeout:18000,maxBuffer:8<<20},
      (err,data)=>{
        if (err?.code===3) return reject(Error(message(locale)));
        if (err||data?.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WAVE'||data.length<=44)
          return reject(Error('STUDY_VOICE_FAILED'));
        resolve({format:'wav',mime:'audio/wav',data:data.toString('base64')});
      });
    child.stdin.on('error',()=>{}); // The process error is delivered by the callback.
    child.stdin.end(JSON.stringify(request));
  });
}
class StudySpeech {
  constructor(render=process.platform==='win32'?windows:null) { this.render=render; }
  synthesize(text,tag,config={},locale='zh') {
    const languages=voices(tag);
    if (!this.render||!languages.length) return Promise.reject(Error(message(locale)));
    if (typeof text!=='string'||!text.trim()||[...text].length>400) return Promise.reject(Error('INVALID_SPEECH_TEXT'));
    const request={text,languages,speed:Math.max(0.5,Math.min(2,Number(config.aivisSpeed)||1))};
    const key=JSON.stringify(request);
    if (this.last?.key===key) return this.last.audio;
    const audio=this.render(request,locale).catch(err=>{
      if (this.last?.audio===audio) this.last=null;
      throw err;
    });
    this.last={key,audio};
    return audio;
  }
}
module.exports={StudySpeech,voices};
