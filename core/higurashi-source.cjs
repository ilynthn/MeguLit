// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const {stripRichText}=require('./rich-text.cjs');
const SOURCE='MeguLitHigurashi';
const typed=m=>m?.sourceName===SOURCE&&Number.isSafeInteger(m.higurashiGeneration)&&
  Number.isInteger(m.higurashiMode)&&m.higurashiMode>=0&&m.higurashiMode<=4&&
  (m.higurashiLanguage===0||m.higurashiLanguage===1)&&typeof m.text==='string';

class HigurashiSource {
  take(message, script) {
    const generation=message.higurashiGeneration,mode=message.higurashiMode;
    const body=stripRichText(message.text.replace(/\\n|\r\n?/g,'\n'));
    const name=stripRichText(message.higurashiSpeaker||'').trim();
    if(this.generation!==generation||this.mode===0){
      this.text='';this.speaker='';this.samePage=false;this.generation=generation;
    }
    const waited=this.mode===2; // Line_WaitForInput
    this.mode=mode;
    if(name&&name!==this.speaker){this.speaker=name;if(this.text)this.text='';}
    if(!body.trim()){
      // The NVL script puts a shared line break between completed rows. An
      // empty bilingual name call or a wrap inside a sentence isn't a row.
      if(message.higurashiLanguage===0&&body.includes('\n')&&this.text){
        this.text='';this.samePage=true;
      }
      return null;
    }
    let previous=this.text||'';
    // A wait can leave the preceding sentence on screen. Translate the next narration
    // on its own when the script identifies consecutive rows and the first has ended.
    if (waited && script && /^[^「『]*[。！？!?]\s*$/u.test(previous)) {
      const before=script.find(previous), next=script.find(body);
      if (before?.row.kind==='narration' && next?.row.kind==='narration' &&
          next.position===before.position+1 && !next.row.continuesFrom) previous='';
    }
    const text=previous+body.replace(/\n+$/,'');
    if(text.length>4000){this.text=body.trim();return {text:this.text,speaker:this.speaker,previous:'',samePage:false};}
    this.text=text;
    return {text,speaker:this.speaker,previous,samePage:this.samePage};
  }
}

// Mono exposes this ordinary script stream when the dedicated four-argument hook is absent.
const legacyScript=code=>/:Assets\.Scripts\.Core\.TextWindow:TextController:SetText:[45]:JIT:UNITY$/.test(code);
module.exports={HigurashiSource,SOURCE,typed,legacyScript};
