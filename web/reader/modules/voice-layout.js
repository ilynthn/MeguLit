// SPDX-License-Identifier: GPL-3.0-or-later
(function installVoiceLayout(){
 'use strict';
 if(!document.documentElement){document.addEventListener('DOMContentLoaded',installVoiceLayout,{once:true});return;}
 if(window.__megulitVoiceLayout)return;window.__megulitVoiceLayout=true;
 const copy={
  zh:{autoSpeak:'点读或选中后自动朗读',autoSpeakNote:'开启后，点一个词或选中一段文字时会自动读出来；关闭时点词卡上的喇叭按钮才会朗读',intro:'选择喜欢的声音，试听后调整音量与语速',advanced:'高级设置',address:'语音服务地址',gpu:'显卡加速',gpuTip:'更快的语音合成，修改后重启软件生效',hint:'选择声音和说话风格；列表为空时，点击「刷新声音列表」',speaker:'声音与风格',id:'话者样式 ID',volume:'音量',speed:'语速',firstTry:'每个声音和每种感情第一次试听时，需要在本机计算一会儿，之后就快了'},
  en:{autoSpeak:'Read aloud after a click or selection',autoSpeakNote:'When on, a clicked word or a selected passage is read aloud right away; when off, use the speaker button on the word card',intro:'Choose a voice, preview it, then adjust volume and speed',advanced:'Advanced settings',address:'Speech service URL',gpu:'GPU acceleration',gpuTip:'Faster speech synthesis; restart the app to apply changes',hint:'Choose a voice and style. Use “Refresh voice list” if the list is empty',speaker:'Voice and style',id:'Speaker style ID',volume:'Volume',speed:'Speed',firstTry:'The first preview of each voice and each style takes a moment to compute on this PC; after that it is quick'},
  ja:{autoSpeak:'クリック・選択後に自動で読み上げ',autoSpeakNote:'オンにすると、単語をクリックしたり文を選択したときに自動で読み上げます。オフのときは単語カードのスピーカーボタンで読み上げます',intro:'声を選んで試聴し、音量と話速を調整します',advanced:'詳細設定',address:'音声サービスのアドレス',gpu:'GPU アクセラレーション',gpuTip:'音声合成を高速化します。変更はアプリの再起動後に反映されます',hint:'声と話し方を選択します。一覧が空の場合は「声の一覧を更新」を押してください',speaker:'声とスタイル',id:'話者スタイル ID',volume:'音量',speed:'話速',firstTry:'声と感情ごとに、最初の試聴はこの PC での計算に少し時間がかかります。2 回目からは速くなります'}
 };
 function decorate(voice){
  if(voice.dataset.voiceLayout)return;voice.dataset.voiceLayout='1';
  const node=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
  const localized=(n,key)=>{n.dataset.voiceCopy=key;n.dataset.noI18n='';return n;};
  const intro=localized(node('p','megulit-voice-intro'),'intro');voice.querySelector('h4').after(intro);
  const advanced=node('details','megulit-voice-advanced'),summary=localized(node('summary',''),'advanced');advanced.append(summary);
  const adjustments=node('div','megulit-voice-adjustments'),actions=node('div','megulit-voice-actions');let autoRow=null;
  for(const input of voice.querySelectorAll('input[data-v4-key]')){
   const row=input.closest('label'),key=input.dataset.v4Key;row.classList.add('megulit-voice-field');
   const caption=localized(node('span','megulit-voice-caption'),({aivisUrl:'address',aivisSpeaker:input.hidden?'speaker':'id',aivisVolume:'volume',aivisSpeed:'speed',aivisGpu:'gpu',aivisAutoSpeak:'autoSpeak'})[key]);
   for(const text of [...row.childNodes])if(text.nodeType===3)text.remove();row.prepend(caption);
   input.setAttribute('aria-labelledby',caption.id='megulit-voice-'+key+'-'+(++installVoiceLayout.serial));
   if(key==='aivisUrl'){input.spellcheck=false;input.autocomplete='off';advanced.append(row);}
   if(key==='aivisGpu'){row.classList.add('megulit-voice-switch');caption.dataset.voiceTip='gpuTip';advanced.append(row);}
   if(key==='aivisVolume'){const show=()=>{row.querySelector('output').textContent=Math.round(Number(input.value)*100)+'%';};input.addEventListener('input',show);show();}
   if(key==='aivisVolume'||key==='aivisSpeed')adjustments.append(row);
   /* The auto read-aloud switch (user, 2026-11-09: a bare switch said nothing) gets its title and a visible explanation. */
   if(key==='aivisAutoSpeak'){row.classList.add('megulit-voice-switch','megulit-voice-auto');row.append(localized(node('small','megulit-voice-note'),'autoSpeakNote'));autoRow=row;}
  }
  const hint=voice.querySelector('.megulit-speaker-hint');
  if(hint){hint.hidden=true;const caption=voice.querySelector('[data-voice-copy=speaker],[data-voice-copy=id]');if(caption){caption.dataset.voiceTip='hint';caption.tabIndex=0;}}
  const speaker=voice.querySelector('.megulit-speaker-select');
  // First synthesis of a voice/style is computed locally and slow: say so under the voice picker (user, 2026-11-02).
  const firstTry=localized(node('small','megulit-voice-first'),'firstTry');(voice.querySelector('.megulit-speaker-pick')||speaker?.closest('label'))?.after(firstTry);
  const speakerId=voice.querySelector('input[data-v4-key="aivisSpeaker"]');
  const speakerCaption=speakerId?.closest('label')?.querySelector('.megulit-voice-caption');
  if(speakerCaption)new MutationObserver(()=>{
   speakerCaption.dataset.voiceCopy=speakerId.hidden?'speaker':'id';
   render(voice);
  }).observe(speakerId,{attributes:true,attributeFilter:['hidden']});
  for(const button of [...voice.children].filter(n=>n.tagName==='BUTTON'))actions.append(button);
  actions.firstElementChild?.classList.add('megulit-voice-save');
  const status=[...voice.children].find(n=>n.tagName==='SMALL'&&n!==hint);if(status){status.classList.add('megulit-voice-status');status.setAttribute('role','status');}
  voice.append(adjustments,...(autoRow?[autoRow]:[]),advanced,actions);if(status)voice.append(status);
  // Volume and speed sit above the folded recommended-voice list, which goes last
  const pack=voice.querySelector('.megulit-voice-pack');if(pack)voice.append(pack);
  render(voice);
 }
 installVoiceLayout.serial=0;
 function render(root){const w=copy[window.__megulitI18n?.get?.()]||copy.zh;for(const n of root.querySelectorAll('[data-voice-copy]')){const text=w[n.dataset.voiceCopy];if(n.textContent!==text)n.textContent=text;if(n.dataset.voiceTip)n.title=w[n.dataset.voiceTip];}}
 const style=document.createElement('style');style.textContent=`
 .megulit-voice-first{display:block;margin:-12px 0 18px;font-size:11.5px;line-height:1.55;color:var(--theme-textSecondary,#999)}
 .megulit-voice-pack{margin-top:12px;padding:12px;border-radius:12px;border:1px solid var(--menu-border,var(--theme-border,#444))}
 .megulit-voice-pack-head{font-size:13px;font-weight:600;cursor:pointer}
 .megulit-voice-pack[open]>.megulit-voice-pack-head{margin-bottom:8px}
 .megulit-voice-rec{margin-left:8px;padding:1px 7px;border-radius:999px;font-style:normal;font-size:10.5px;font-weight:700;color:var(--megulit-picture-accent,var(--theme-primary,#e0495a));background:color-mix(in srgb,var(--theme-primary,#e0495a) 14%,transparent);vertical-align:1px}
 .megulit-voice-pack-body{display:flex;flex-direction:column;gap:6px}
 .megulit-voice-pack-body>small{opacity:var(--megulit-picture-text-opacity,.75);line-height:1.55}
 .megulit-voice-row{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:4px 10px;padding:6px 0;border-top:1px solid color-mix(in srgb,var(--theme-text,#eee) 8%,transparent)}
 .megulit-voice-row>span{font-size:12.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .megulit-voice-row>small{font-size:11.5px;opacity:.8;font-variant-numeric:tabular-nums}
 .megulit-voice-row>button{margin:0!important;padding:4px 12px!important;font-size:12px!important}
 .megulit-voice-row>progress{grid-column:1/-1;width:100%;height:6px;accent-color:var(--theme-primary,#e0495a)}
 .megulit-voice-row>progress[hidden]{display:none}
 .megulit-v4-voice{box-sizing:border-box;min-width:0;padding:0;border:0;border-radius:0;background:none;margin:0 0 24px}
 .megulit-v4-voice>h4{margin:4px 0;font-size:11.5px;font-weight:700;color:var(--theme-textSecondary,#7a7c82)}.megulit-voice-intro{margin:6px 0 22px;color:var(--theme-textSecondary,#999);font-size:12px;line-height:1.6}
 .megulit-v4-voice label.megulit-voice-field{display:block;margin:0 0 20px!important;min-width:0;font-size:13px;font-weight:400}.megulit-voice-caption{display:block;margin-bottom:8px;color:var(--theme-text,#eee)}
 .megulit-v4-voice input:not([type=checkbox]):not([type=range]){box-sizing:border-box;display:block;width:100%;min-width:0;padding:11px 12px;border:1px solid var(--theme-border,#37373e);border-radius:9px;background:var(--theme-background,#111114);color:var(--theme-text,#eee);font:inherit;outline:none;color-scheme:dark}
 .megulit-v4-voice input:focus-visible,.megulit-v4-voice button:focus-visible,.megulit-v4-voice summary:focus-visible{outline:2px solid var(--theme-primary,#e0495a);outline-offset:3px}
 .megulit-v4-voice [hidden]{display:none!important}.megulit-v4-voice .megulit-speaker-pick{margin-top:0;align-items:stretch}.megulit-v4-voice .megulit-speaker-pick>*:not(.megulit-speaker-try){flex:1;min-width:0}.megulit-v4-voice .megulit-speaker-try{font-weight:400}
 .megulit-voice-auto{flex-wrap:wrap;margin:18px 0 6px!important}.megulit-voice-auto .megulit-voice-note{display:block;flex-basis:100%;margin-top:6px;color:var(--theme-textSecondary,#999);font-size:12px;line-height:1.6}
 /* 2026-12-06 (owner: 音量这边滑条长度不对): every Alt+T slider row is caption | slider | value (altt-compact.js); two of those side
    by side left each slider about 30 px, so volume and speed take a full row each like the other slider rows. */
 .megulit-voice-adjustments{display:grid;grid-template-columns:minmax(0,1fr);gap:0;margin-bottom:14px}.megulit-voice-adjustments .megulit-voice-caption{display:inline-block;margin:0}.megulit-v4-voice .megulit-voice-adjustments>label.megulit-voice-field{margin:0 0 8px!important}.megulit-voice-adjustments output{float:right;color:var(--theme-textSecondary,#aaa);font-size:12px;font-variant-numeric:tabular-nums}.megulit-v4-voice input[type=range]{display:block;width:100%;margin:7px 0;background-image:none!important}
 .megulit-voice-advanced{border-top:1px solid var(--theme-border,#34343b);border-bottom:1px solid var(--theme-border,#34343b);padding:13px 0;margin:0 0 18px}.megulit-voice-advanced>summary{cursor:pointer;color:var(--theme-textSecondary,#aaa);font-size:13px}.megulit-voice-advanced[open]>summary{margin-bottom:18px}.megulit-voice-advanced label:last-child{margin-bottom:0!important}.megulit-v4-voice label.megulit-voice-switch{display:flex;align-items:center;justify-content:space-between;gap:16px}.megulit-voice-switch .megulit-voice-caption{margin:0}.megulit-voice-switch input{margin:0;accent-color:var(--theme-primary,#e0495a);width:17px;height:17px}
 .megulit-voice-actions{display:flex;flex-wrap:wrap;gap:10px}.megulit-v4-voice .megulit-voice-actions>button{margin:0!important;border-radius:9px;padding:10px 16px;font-size:13px}.megulit-v4-voice button.megulit-voice-save{background:var(--theme-primary,#e0495a);border-color:transparent;color:var(--megulit-picture-on-accent,#fff)}.megulit-voice-status{display:block;margin-top:12px;overflow-wrap:anywhere}.megulit-voice-status:empty{display:none}
 @media(max-width:540px){.megulit-v4-voice{padding:0}.megulit-voice-adjustments{grid-template-columns:1fr;gap:0}}
 `;(document.head||document.documentElement).append(style);
 const scan=root=>{if(root.nodeType!==1)return;if(root.matches('.megulit-v4-voice'))decorate(root);for(const n of root.querySelectorAll('.megulit-v4-voice'))decorate(n);};
 scan(document.documentElement);new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)scan(n);}).observe(document.documentElement,{childList:true,subtree:true});
 addEventListener('megulit-language-change',()=>{for(const voice of document.querySelectorAll('.megulit-v4-voice'))render(voice);});
})();
