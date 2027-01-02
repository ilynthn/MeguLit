// SPDX-License-Identifier: GPL-3.0-or-later
(function installV4(){
 'use strict';if(!document.documentElement||!window.__megulitChinese){document.addEventListener('DOMContentLoaded',installV4,{once:true});return;}const b=window.__megulitChinese;
  if(b.v4)return;b.v4=true;let serial=0,config={},configVersion=0,currentAudio,speechTurn=0;const pending=new Map(),panelSyncs=new Set();
 function applyConfig(next){config={...config,...next};
  if(currentAudio&&typeof config.aivisVolume==='number'&&Number.isFinite(config.aivisVolume))currentAudio.volume=Math.max(0,Math.min(1,config.aivisVolume));
  for(const sync of [...panelSyncs])sync();}
 b.restoreV4Config=next=>{if(!next||typeof next!=='object'||Array.isArray(next))return;configVersion++;applyConfig(next);};
 const send=m=>window.__megulitTranslateRequest(JSON.stringify(m));
 const request=(action,args={},timeout=240000)=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('服务等待超时，请检查组件状态'));
  },timeout);pending.set(id,{resolve,reject,timer});send({type:'v4',id,action,args});});
 b.v4Request=request; // shared with library.js
 b.v4Deliver=(id,result,error)=>{const p=pending.get(id);if(!p)return;clearTimeout(p.timer);pending.delete(id);error?p.reject(Error(error)):p.resolve(result);};
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const button=(label,fn)=>{const n=el('button',label);n.type='button';n.onclick=fn;return n;};
 const pitchName=(p,n)=>p===0?'平板':p===1?'頭高':p===n?'尾高':'中高';
 // Small high/low contour of the word's morae, like a dictionary accent mark.
 function pitchCurve(morae,p){const n=Math.max(1,morae.length),high=i=>p===0?i>0:p===1?i===0:i>0&&i<p,step=12,w=n*step+4,ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,
  'svg');svg.setAttribute('viewBox','0 0 '+w+' 16');svg.setAttribute('width',String(w));svg.setAttribute('height','16');svg.setAttribute('aria-hidden','true');const pts=[];
  for(let i=0;i<n;i++)pts.push([2+i*step+step/2,high(i)?4:12]);const line=document.createElementNS(ns,'polyline');line.setAttribute('points',pts.map(q=>q.join(',')).join(' '));
  svg.append(line);for(const [x,y]of pts){const c=document.createElementNS(ns,'circle');c.setAttribute('cx',x);c.setAttribute('cy',y);c.setAttribute('r','2.2');
  svg.append(c);}return svg;}
 /* E270 (user: one word could be sent to Anki again and again): words already sent from a sentence, this session */
 const say=(zh,en,ja)=>({en,ja})[document.documentElement.lang?.slice(0,2)]||zh;
 const KEPT=()=>say('Anki 现在连不上，这张先替你存着，连上后自动放进去','Anki cannot be reached right now. This card is kept and goes in once it can','いま Anki につながらないので、このカードは預かっておきます。つながったら自動で入れます');
 const EXPIRED=()=>say('这段语音已经放开了，重新点一下这个词再裁','This voice is no longer held. Look the word up again to trim it','この音声はもう保持していません。もう一度単語を選んでください');
 let autoSpoken={key:'',at:0};const minedKeys=new Set(),keptKeys=new Set();
 // Available before the very first lookup. A delayed card must not capture the
 // next line when its dictionary reply arrives or when the player presses Anki.
 b.precaptureReader=()=>{if(config.ankiGameMedia===false||window.__megulitReaderHost)return null;const at=Date.now();return captureReader().then(id=>id?{id,at}:null).catch(()=>null);};
 async function captureReader(){
  // The existing game-window capture never hides the card or copies the desktop.
  if(config.ankiGameMedia===false||window.__megulitReaderHost)return;
  try{return (await request('ankiScreenshot',{},5000)).id;}catch{return;}
 }
 b.decorateWordActions=(card,args,result,opts={})=>{if(!card||!args)return;card.querySelector('.megulit-v4-actions')?.remove();const box=el('div'),status=el('small'),
  pitch=el('div'),audio=button('🔊',()=>act('speak')),anki=button('＋ Anki',()=>{if(!ankiBusy&&!minedKeys.has(minedKey()))act('anki');});box.className='megulit-v4-actions';
  let ankiBusy=false,speaking=false;const minedKey=()=>[args.studyLanguage||'',args.text,args.start,args.end,result?.entries?.[0]?.id||args.entryId||''].join('|'),markMined=()=>{anki.dataset.state='done';anki.dataset.mgIcon='1';anki.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>'+(keptKeys.has(minedKey())?say('先存着','Kept','預かり中'):'已加入')+'</span>';anki.title=keptKeys.has(minedKey())?KEPT():'这个词已从这句加入 Anki';
  };if(minedKeys.has(minedKey())){anki.disabled=true;markMined();}audio.setAttribute('aria-label','朗读当前词');audio.title='使用 AivisSpeech 朗读当前词';pitch.hidden=true;
  pitch.className='megulit-pitch-choices';pitch.setAttribute('role','radiogroup');pitch.setAttribute('aria-label','选择音调');let pitchValue;anki.className='megulit-anki-button';
  audio.className='megulit-speak-button';box.append(audio,pitch,anki);const keep=b.savedSentences;let keepButton=null;if(keep){/* 收藏句子 on every lookup card (user 2026-11-13: a click-lookup card had no button): the whole line the word sits in */keepButton=button('',
  async()=>{const s=keep.t();keepButton.disabled=true;try{if(keep.isSaved(args.text)===true){await keep.remove(args.text);status.textContent=s.removed;}else{await keep.save(args.text,undefined,args.studyLine);
  }}catch(e){status.textContent=s.failed+e.message;}finally{if(alive())keepButton.disabled=false;paintKeep();}});keepButton.className='megulit-save-sentence-button';
  box.append(keepButton);keep.state(args.text).catch(()=>{}).finally(paintKeep);const off=keep.onChange(()=>{if(!alive()){off();return;}if(keep.isSaved(args.text)===undefined)keep.state(args.text).catch(()=>{
  });paintKeep();});}function paintKeep(){if(!keepButton)return;const s=keep.t(),on=keep.isSaved(args.text)===true;keepButton.textContent=on?s.saved:s.save;keepButton.title=on?s.savedTitle:s.saveTitle;
  keepButton.setAttribute('aria-pressed',String(on));keepButton.classList.toggle('megulit-sentence-saved',on);}paintKeep();
  let mark=null;
  if(args.sentenceMark){const labels=({
   ja:['この文に問題がある','端末に記録しました。診断を送ると添付されます','記録できませんでした。文をもう一度選んでください'],
   en:['Flag this sentence','Marked locally for your next diagnostic report','Could not mark this sentence. Select it again']
  })[document.documentElement.lang?.slice(0,2)]||['这句有问题','已在本机标记，提交诊断时会附上','标记失败，请重新点读这一句'];
  mark=button(labels[0],async()=>{mark.disabled=true;try{
    await request('markSentence',args.sentenceMark);status.textContent=labels[1];
   }catch{status.textContent=labels[2];mark.disabled=false;}});mark.className='megulit-mark-sentence';}
  box.append(status);card.querySelector('footer').before(box);
  // Put the speaker inline before the headword (or the selected phrase) so it can never overlap the text.
  // Compact card top: the action buttons, Anki and close share one slim bar; source, feedback and status go to a quiet
  // line at the bottom. The pitch chips (only when a choice is needed) stay where they were.
  {const header=card.querySelector('header'),footer=card.querySelector('footer');if(header&&footer){let bar=header.querySelector('.megulit-card-bar');if(!bar){bar=el('div');
   bar.className='megulit-card-bar';const label=header.firstElementChild&&header.firstElementChild.tagName!=='BUTTON'?header.firstElementChild:null;header.prepend(bar);
   for(const n of [...footer.children])bar.append(n);footer.classList.add('megulit-footer-empty');const meta=el('div');meta.className='megulit-card-meta';if(label){
   if(label.textContent.trim())meta.append(el('span',label.textContent));label.remove();}const origin=card.querySelector('.megulit-translation-origin');if(origin)meta.append(origin);card.append(meta);}
   bar.querySelector('.megulit-anki-button')?.remove();bar.querySelector('.megulit-save-sentence-button')?.remove();/* 收藏句子 sits beside + Anki (user 2026-11-13: same level) */if(keepButton)bar.append(keepButton);bar.append(anki);const meta=card.querySelector('.megulit-card-meta');meta?.querySelector('.megulit-mark-sentence')?.remove();
    if(mark&&meta){const origin=meta.querySelector('.megulit-translation-origin');origin?origin.after(mark):meta.prepend(mark);}else if(mark)box.append(mark);meta?.querySelector('.megulit-v4-status')?.remove();
    status.classList.add('megulit-v4-status');const existingHint=meta?.querySelector('.megulit-autospeak-hint');existingHint?existingHint.before(status):meta?.append(status);}else if(mark)box.append(mark);}
  /* the line's own voice can be cut by hand first (voice-cut.js); only a game line has one */
  const cut=config.ankiGameMedia===false||window.__megulitReaderHost||anki.disabled?null:b.voiceCut?.(card,{args,anki,request,shot:()=>card.__megulitShot,volume:()=>config.aivisVolume});
  const phraseTitle=card.querySelector('.megulit-selected-phrase'),headWord=card.querySelector('.megulit-word-heading strong');
  if(phraseTitle){phraseTitle.classList.add('megulit-speak-row');phraseTitle.prepend(audio);}
  else if(headWord){const row=el('span');row.className='megulit-speak-row';headWord.replaceWith(row);row.append(audio,headWord);}const entryId=result?.entries?.[0]?.id,
   scope={...args,entryId};let word;
  const alive=()=>box.isConnected&&card.querySelector('.megulit-v4-actions')===box;
  /* Auto read-aloud (user, 2026-11-09: people expected a looked-up or selected word to be spoken). Off by default
     since the voice engine is optional; the speaker's tooltip, and for the first few cards a quiet line in the card
     meta, say where to turn it on. The same word is not spoken twice when the card redraws. */
  audio.title='朗读当前词（Alt+T → 语音 可开启「点读或选中后自动朗读」）';
  if(config.aivisAutoSpeak){const key=[args.studyLanguage||'',args.text,args.start,args.end].join('|'),now=Date.now();if(key!==autoSpoken.key||now-autoSpoken.at>1500){autoSpoken={key,
   at:now};setTimeout(()=>{if(alive()&&!audio.disabled)act('speak',b.quietAutoSpeech===true);},0);}}
  else if(!card.querySelector('.megulit-autospeak-hint')){let seen=0;try{seen=Number(localStorage.getItem('megulit-autospeak-hint'))||0;}catch{}if(seen<3){try{localStorage.setItem('megulit-autospeak-hint',String(seen+1));
   }catch{}const hint=el('small',({en:'Alt+T → Voice can read words aloud by itself',ja:'Alt+T → 音声 で自動読み上げにできます'})[String(window.__megulitI18n?.get?.()||'zh').slice(0,2)]||'Alt+T → 语音 可开启自动朗读');hint.className='megulit-autospeak-hint';card.querySelector('.megulit-card-meta')?.append(hint);}}
  async function act(action,quiet=false){
   if(speaking||ankiBusy)return;
   const turn=action==='speak'?++speechTurn:0;
   const current=()=>alive()&&(!turn||turn===speechTurn);
   speaking=!!turn;
   if(action==='anki'){ankiBusy=true;anki.dataset.state='busy';}audio.disabled=anki.disabled=true;status.textContent=quiet?'':action==='speak'?'合成读音中…':'同步 Anki 中…';
   const started=performance.now(),ticker=action==='speak'&&!quiet?setInterval(()=>{if(!current())return;const s=Math.floor((performance.now()-started)/1000);status.textContent='合成读音中… '+s+' 秒'+(s>=5?'（语音引擎首次启动或加载模型会慢一些）':'');
   },1000):0;try{
   // Expiry and game ownership of the original handle belong to the service.
   const shot=action==='anki'?await card.__megulitShot:null;
   const voiceCut=action==='anki'?await cut?.value():undefined;
   if(!alive())return;
   const value=await request(action,{...scope,pitchChoice:pitch.hidden?undefined:pitchValue,...(action==='anki'?{aiNote:card.__megulitAi||undefined,voiceCut,
   translation:currentTranslation(scope.text),screenshotId:config.ankiGameMedia===false?undefined:shot?.id}:{})});if(!current())return;if(action==='speak'){currentAudio?.pause();const bytes=Uint8Array.from(atob(value.data),
   c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'})),player=currentAudio=new Audio(url);player.volume=Number.isFinite(config.aivisVolume)?config.aivisVolume:.9;
   clearInterval(ticker);
   const playback=el('span');
   status.replaceChildren(playback);
   const finish=()=>{
    player.onended=player.onerror=player.onpause=null;
    if(currentAudio===player)currentAudio=null;
    playback.remove();
    URL.revokeObjectURL(url);
   };
   player.onended=player.onerror=player.onpause=finish;
   try{await player.play();playback.textContent='播放中…';}
   catch(error){
    const stopped=!player.onerror;
    if(!stopped)finish();
    if(error.name==='AbortError'&&stopped)return;
    const lang=document.documentElement.lang;
    if(current())status.textContent=lang.startsWith('ja')?'音声を再生できませんでした':lang.startsWith('en')?'Could not play audio':'读音播放失败';
   }
   }else{minedKeys.add(minedKey());if(value.queued)keptKeys.add(minedKey());cut?.done();status.textContent=value.queued?KEPT():value.updated?'已更新 Anki 词条':'已加入 Anki';/* the service keeps every Anki card's line in 学习 → 句子 (auto) */if(value.sentenceSaved&&keep){
   keep.markSaved(args.text);status.textContent+=' · '+keep.t().also;paintKeep();}if(value.mediaWarning==='SCREENSHOT_UNAVAILABLE')status.textContent+=' · '+(document.documentElement.lang.startsWith('ja')?'ゲーム画像を取得できませんでした':document.documentElement.lang.startsWith('en')?'Game screenshot unavailable':'未获取到游戏截图');
   if(value.sentenceAudioSource){const labels={game:['例句：游戏原声','Example: game voice','例文：ゲーム音声'],video:['例句：影视原声','Example: original audio','例文：動画の音声'],synthesized:['例句：合成语音','Example: synthesized voice','例文：合成音声']};
   const lang=document.documentElement.lang;status.textContent+=' · '+labels[value.sentenceAudioSource][lang.startsWith('ja')?2:lang.startsWith('en')?1:0];}try{
   window.__megulitAnkiMined?.({entry:result?.entries?.find(e=>e.id===entryId)||result?.entries?.[0],args,noteId:value.id,word,wordMined:value.wordMined});}catch{}}}catch(e){if(current())status.textContent=quiet?'':e.message==='VOICE_CUT_EXPIRED'?EXPIRED():e.message;
   }finally{clearInterval(ticker);if(speaking&&!current()&&alive())status.textContent='';speaking=false;if(action==='anki'){ankiBusy=false;if(anki.dataset.state==='busy')delete anki.dataset.state;}if(alive()){audio.disabled=!!word&&!word.reading&&!word.surface;anki.disabled=minedKeys.has(minedKey());if(anki.disabled)markMined();
   }}}
  request('word',scope).then(value=>{if(!alive())return;word=value;if(!speaking&&!ankiBusy)status.textContent=(value.pronunciationForm==='lemma'?'原形朗读：':'')+(value.reading||value.surface)+(value.pitch?.length?' · 音调 '+value.pitch.join(' / '):'')+' · '+value.pitchSource;
   if(value.pitch?.length>1){pitch.hidden=false;const morae=(value.reading.match(/[ぁ-ゖァ-ヺー][ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]?/g)||[]);const pick=p=>{pitchValue=p;for(const c of pitch.children)c.setAttribute('aria-checked',
   String(Number(c.dataset.pitch)===p));};for(const p of value.pitch){const chip=el('button');chip.type='button';chip.dataset.pitch=String(p);chip.setAttribute('role',
   'radio');chip.title=p+' 型';chip.append(pitchCurve(morae,p),el('span',p+' · '+pitchName(p,morae.length)));chip.onclick=()=>{pick(p);/* #1114: a chip is heard at once, not only on the next 🔊 */if(!audio.disabled)act('speak');};pitch.append(chip);}pick(value.pitch[0]);
   }audio.disabled=speaking||ankiBusy||(!value.reading&&!value.surface);audio.title=!value.reading&&!value.surface?'没有可朗读的读音':'朗读 '+(value.reading||value.surface);
   // Prepare the audio while the reader looks at the card; it only plays on click.
   if(!audio.disabled&&(value.pitch?.length||0)<=1)request('prefetch',scope).catch(()=>{});}).catch(e=>{if(alive()&&!speaking&&!ankiBusy)status.textContent=e.message;}).finally(()=>{if(alive())requestAnimationFrame(()=>setTimeout(()=>{if(alive())cut?.look();}));});
 };
 const oldStatus=b.galStatus;b.galStatus=m=>{oldStatus?.(m);if(m.hookSource!==undefined&&typeof m.hookSource==='string'){b.hookSourceText=m.hookSource;/* 2026-11-20 core/page-text.cjs: characters of the shown sentence the game drew before this line */b.hookSourceContinues=Number(m.hookSourceContinues)||0;}if(m.type==='dialogCalibration')for(const node of document.querySelectorAll('[data-v4-calibration]'))node.textContent=m.message;
  if(typeof m.hookSequence==='number')b.hookSequence=m.hookSequence;for(const k of ['processAttached','streamSelected','receivedText','replacementState','hookRecovering'])if(m[k]!==undefined)b[k]=m[k];
  if(typeof m.dialogVisible==='boolean')document.body.classList.toggle('megulit-dialog-text-hidden',!m.dialogVisible);updateDiagnostic();
  };
 function diagnostic(){return ['进程：'+(b.processAttached?'已附加':'未附加'),'文本流：'+(b.streamSelected?'已选中':'未选中'),'文本：'+(b.receivedText?'已接收':b.hookRecovering?({en:'Reconnecting, waiting for fresh dialogue',ja:'再接続中、新しい台詞を待っています'}[window.__megulitI18n?.get?.()]||'恢复中，等待新对白'):'等待实际文本'),
  '替换：'+(b.replacementState==='user-verified'?'用户已确认原文隐藏':b.replacementState==='callback-acknowledged'?'已应答，画面待验证':b.replacementState==='clear-requested'?'已请求清空，画面待验证':'尚未验证'),window.MeguLitProfile?.performanceDiagnostic?.()].filter(Boolean).join(' · ');
  }
 function updateDiagnostic(){for(const n of document.querySelectorAll('[data-v4-hook]'))if(n.textContent!==diagnostic())n.textContent=diagnostic();}
 /* Alt+T → 学习 → Anki 制卡 (owner 2026-12-14: 「太丑太难受 易读易用性太差 很多设置根本就不懂」). Whether Anki is connected comes
    first, with one button that gets it there: 连接 Anki opens Anki in the background through AnkiProcess (services/reader.cjs
    ankiLaunch, which finds anki.exe by itself), so there is no separate 启动 / 自动查找 / 检查. Then the word book and what a card
    carries, each said in plain words; AnkiConnect's address, the note type and anki.exe sit folded under 高级设置. A field saves
    when it changes. The words follow Settings → Anki 制卡 (单词本, 卡片模板, 连接 Anki). */
 const ANKI_WORDS={
  zh:{title:'Anki 制卡',intro:'查到的词一键做成卡片，存进 Anki 里背。',checking:'正在检查 Anki…',busy:'正在打开 Anki…',busySub:'在后台打开，不弹窗口；第一次可能要等半分钟',
   ok:'已连上 Anki',okSub:v=>'可以做卡片了'+(v!=null?' · AnkiConnect '+v:''),off:'还没连上 Anki',
   why:{closed:'Anki 没打开。点「连接 Anki」会在后台把它打开。',addon:'Anki 里还没装 AnkiConnect 插件：在 Anki 里点 工具 → 插件 → 获取插件，填代码 2055492159，装完重启 Anki。',
    silent:'Anki 打开了，但 AnkiConnect 没有回应。确认插件已装好、装完重启过 Anki，再点「连接 Anki」。',timeout:'Anki 没有回应，可能卡在弹窗或正在同步。处理完再点「连接 Anki」。',
    missing:'没找到 Anki。还没装的话先到 apps.ankiweb.net 下载安装；装在别的地方就在下面「高级设置」里选 anki.exe。'},
   connect:'连接 Anki',recheck:'重新检查',copy:'复制插件代码',copied:'已复制',deck:'卡片存进哪个单词本',deckHint:'就是 Anki 里的「牌组」。日语的卡都在它下面，没有的话做第一张卡时自动建好；其他语言各有各的。',
   carry:'卡片上带什么',audio:'朗读语音',audioHint:'能听到单词的读音；没有游戏原声的句子也读给你听。',media:'游戏原声和截图',mediaHint:'有配音的句子用角色原声，卡片背面附上当时的游戏画面。',
   isolate:'去掉原声里的背景音乐',isolateHint:'只留角色的声音。第一次用时会在后台下载约 170 MB。',more:'高级设置',url:'AnkiConnect 地址',urlHint:'MeguLit 通过这个地址和 Anki 通信。没改过 AnkiConnect 的设置就不用动。',
   model:'卡片模板（笔记类型）',modelHint:'决定卡片正反面显示什么。用默认的 MeguLit 就行，它会自己建好并保持更新。',path:'Anki 程序位置',pathHint:'一般会自动找到。连接时提示找不到 Anki，才需要在这里选 anki.exe。',
   pathPlaceholder:'留空：自动查找',browse:'选择…',saved:'已保存'},
  en:{title:'Anki cards',intro:'Turn the words you look up into cards with one click, and learn them in Anki.',checking:'Checking Anki…',busy:'Opening Anki…',busySub:'It opens in the background with no window; the first start can take half a minute',
   ok:'Connected to Anki',okSub:v=>'Cards can be made'+(v!=null?' · AnkiConnect '+v:''),off:'Not connected to Anki',
   why:{closed:'Anki is not open. Connect Anki opens it in the background.',addon:'The AnkiConnect add-on is not installed: in Anki choose Tools → Add-ons → Get Add-ons, enter code 2055492159, then restart Anki.',
    silent:'Anki is open but AnkiConnect does not answer. Check that the add-on is installed and Anki was restarted after it, then click Connect Anki.',timeout:'Anki does not answer; it may be stuck on a dialog or syncing. Click Connect Anki once that is done.',
    missing:'Anki was not found. Install it from apps.ankiweb.net; if it is installed somewhere else, choose anki.exe under Advanced below.'},
   connect:'Connect Anki',recheck:'Check again',copy:'Copy add-on code',copied:'Copied',deck:'Word book for new cards',deckHint:'Anki calls it a “deck”. Japanese cards go under it; it is created with the first card if it does not exist yet. Other languages have decks of their own.',
   carry:'What a card includes',audio:'Spoken audio',audioHint:'Hear the word read aloud; lines without the game’s voice are read too.',media:'Game voice and screenshot',mediaHint:'Voiced lines use the character’s own voice, and the back of the card shows the game screen at that moment.',
   isolate:'Remove the music from the game voice',isolateHint:'Keeps only the voice. About 170 MB downloads in the background the first time.',more:'Advanced',url:'AnkiConnect address',urlHint:'MeguLit talks to Anki through this address. Leave it unless you changed AnkiConnect’s settings.',
   model:'Card template (note type)',modelHint:'Decides what the front and back of a card show. The default MeguLit template is fine; MeguLit creates it and keeps it up to date.',path:'Anki program',pathHint:'Usually found by itself. Choose anki.exe here only if connecting says Anki was not found.',
   pathPlaceholder:'Blank: find it automatically',browse:'Choose…',saved:'Saved'},
  ja:{title:'Anki カード作成',intro:'調べた単語をワンクリックでカードにして、Anki で覚えます。',checking:'Anki を確認中…',busy:'Anki を開いています…',busySub:'ウィンドウを出さずに裏で開きます。初回は 30 秒ほどかかることがあります',
   ok:'Anki に接続しました',okSub:v=>'カードを作れます'+(v!=null?' · AnkiConnect '+v:''),off:'Anki に接続していません',
   why:{closed:'Anki が開いていません。「Anki に接続」で裏で起動します。',addon:'AnkiConnect アドオンが入っていません。Anki で ツール → アドオン → アドオンを取得 を開き、コード 2055492159 を入力して Anki を再起動してください。',
    silent:'Anki は開きましたが AnkiConnect が応答しません。アドオンを入れて Anki を再起動したか確認してから「Anki に接続」を押してください。',timeout:'Anki が応答しません。ダイアログや同期で止まっているかもしれません。終わってから「Anki に接続」を押してください。',
    missing:'Anki が見つかりません。apps.ankiweb.net からインストールしてください。別の場所に入れた場合は下の「詳細設定」で anki.exe を選んでください。'},
   connect:'Anki に接続',recheck:'再確認',copy:'アドオンのコードをコピー',copied:'コピーしました',deck:'カードを入れる単語帳',deckHint:'Anki の「デッキ」のことです。日本語のカードはこの下に入ります。なければ最初のカードで自動で作られます。ほかの言語は別のデッキです。',
   carry:'カードに入れるもの',audio:'読み上げ音声',audioHint:'単語の読みを聞けます。ゲーム音声のない文も読み上げます。',media:'ゲーム音声とスクリーンショット',mediaHint:'ボイス付きの文はキャラクター本人の声を使い、カードの裏にそのときのゲーム画面を付けます。',
   isolate:'ゲーム音声から BGM を除く',isolateHint:'声だけを残します。初回は約 170 MB を裏でダウンロードします。',more:'詳細設定',url:'AnkiConnect アドレス',urlHint:'MeguLit はこのアドレスで Anki とやり取りします。AnkiConnect の設定を変えていなければそのままで。',
   model:'カードのテンプレート（ノートタイプ）',modelHint:'カードの表と裏に何を出すかを決めます。既定の MeguLit で十分です。MeguLit が作成し、最新に保ちます。',path:'Anki のプログラム',pathHint:'通常は自動で見つかります。接続時に Anki が見つからないと出たときだけ、ここで anki.exe を選んでください。',
   pathPlaceholder:'空欄：自動で探す',browse:'選択…',saved:'保存しました'}};
 /* what an Anki request failed on, as one of ANKI_WORDS.why (core/anki.cjs and core/anki-process.cjs say it in Chinese or as a code) */
 const ankiWhy=e=>{const m=String(e?.message||e||'');return m==='ANKI_EXECUTABLE_MISSING'?'missing':m==='ANKI_OFFLINE'?'silent':/^没装 AnkiConnect/.test(m)?'addon':/^连不上/.test(m)?'closed':/超时/.test(m)?'timeout':'';};
 let ankiLists=0;
 /* the buttons are the rounded frosted-glass capsules of the other MeguLit dialogs (web/remote-games.css .rg-cta) */
 /* every rule sits under ten ids: the menu's shared control layers (controls-b.js, eight ids; reader-panels.js, nine) restyle each button, heading and label in it */
 const A='html'+Array.from({length:10},(_,i)=>':not(#mga'+(i+1)+')').join('')+' body';
 const ankiStyle=el('style');ankiStyle.textContent=`
 ${A} .megulit-v4-settings .megulit-anki-note{display:block;margin:0 0 14px;font-size:12.5px;line-height:1.6;color:var(--megulit-picture-muted,var(--mg-sub,#9aa))}
 ${A} .mg-anki-link{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:4px 12px;margin:0 0 24px;padding:0;border:0;border-radius:0;background:none;box-shadow:none}
 ${A} .mg-anki-dot{width:9px;height:9px;border-radius:50%;background:var(--megulit-picture-muted,var(--mg-sub,#999));box-shadow:0 0 0 4px color-mix(in srgb,var(--megulit-picture-muted,var(--mg-sub,#999)) 16%,transparent);align-self:start;margin-top:6px}
 ${A} .mg-anki-link[data-state=ok] .mg-anki-dot{background:#45c47f;box-shadow:0 0 0 4px color-mix(in srgb,#45c47f 20%,transparent)}
 ${A} .mg-anki-link[data-state=off] .mg-anki-dot{background:#e3804f;box-shadow:0 0 0 4px color-mix(in srgb,#e3804f 20%,transparent)}
 ${A} .mg-anki-link:is([data-state=busy],[data-state=checking]) .mg-anki-dot{animation:mg-anki-pulse 1.2s ease-in-out infinite}
 @keyframes mg-anki-pulse{50%{opacity:.3}}
 @media (prefers-reduced-motion:reduce){${A} .mg-anki-link .mg-anki-dot{animation:none!important}}
 ${A} .mg-anki-link-text{display:flex;flex-direction:column;gap:3px;min-width:0}
 ${A} .mg-anki-link-text strong{font-size:14px;font-weight:700;color:var(--megulit-picture-text,var(--mg-text,#eee))}
 ${A} .mg-anki-link-text small{font-size:12px!important;line-height:1.6!important;color:var(--megulit-picture-muted,var(--mg-sub,#999))!important;overflow-wrap:anywhere}
 ${A} .megulit-v4-settings .mg-anki-btn[hidden],${A} .mg-anki-link-text small[hidden]{display:none!important}
 ${A} .mg-anki-link-actions{display:flex;gap:8px;align-items:center;justify-content:flex-end;flex-wrap:wrap}
 ${A} .mg-anki-link[data-state=off] .mg-anki-link-actions{grid-column:2/4;justify-content:flex-start;margin-top:6px}
 ${A} .megulit-v4-settings .mg-anki-btn{display:inline-flex!important;align-items:center;justify-content:center;gap:6px;min-height:36px;margin:0!important;padding:0 20px!important;border-radius:999px!important;
  border:1px solid color-mix(in srgb,var(--megulit-picture-text,var(--mg-text,#eee)) 18%,transparent)!important;background:linear-gradient(180deg,color-mix(in srgb,var(--megulit-picture-text,var(--mg-text,#eee)) 12%,transparent),color-mix(in srgb,var(--megulit-picture-text,var(--mg-text,#eee)) 4%,transparent))!important;
  -webkit-backdrop-filter:blur(18px) saturate(1.5);backdrop-filter:blur(18px) saturate(1.5);color:var(--megulit-picture-text,var(--mg-text,#eee))!important;font-size:13px!important;font-weight:600!important;line-height:1!important;letter-spacing:.03em;white-space:nowrap;cursor:pointer;
  box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 16%,transparent),0 8px 22px rgb(0 0 0/.18)!important;transition:border-color .15s,background-color .15s,box-shadow .15s,transform .15s}
 ${A} .megulit-v4-settings .mg-anki-btn.mg-anki-primary{border-color:color-mix(in srgb,var(--mg-accent,#c8384c) 50%,transparent)!important;
  background:linear-gradient(180deg,color-mix(in srgb,var(--mg-accent,#c8384c) 30%,transparent),color-mix(in srgb,var(--mg-accent,#c8384c) 12%,transparent))!important;
  box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 18%,transparent),0 8px 24px color-mix(in srgb,var(--mg-accent,#c8384c) 26%,transparent)!important}
 ${A} .megulit-v4-settings .mg-anki-btn:hover:not(:disabled){color:var(--megulit-picture-text,var(--mg-text,#eee))!important;border-color:color-mix(in srgb,var(--mg-accent,#c8384c) 60%,transparent)!important;
  background:linear-gradient(180deg,color-mix(in srgb,var(--mg-accent,#c8384c) 26%,transparent),color-mix(in srgb,var(--mg-accent,#c8384c) 10%,transparent))!important;
  box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 20%,transparent),0 10px 28px color-mix(in srgb,var(--mg-accent,#c8384c) 24%,transparent)!important}
 ${A} .megulit-v4-settings .mg-anki-btn:active:not(:disabled){transform:scale(.97)}
 ${A} .megulit-v4-settings .mg-anki-btn:focus-visible{outline:2px solid var(--mg-accent,#c8384c);outline-offset:3px}
 ${A} .megulit-v4-settings .mg-anki-btn:disabled{opacity:.6;cursor:progress}
 ${A} .megulit-v4-settings .mg-anki-btn.mg-anki-quiet{min-height:32px;padding:0 15px!important;font-size:12px!important;box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 10%,transparent)!important}
 ${A} .megulit-v4-settings .mg-anki-row{display:block;margin:0 0 18px}
 ${A} .megulit-v4-settings .mg-anki-label{display:block;margin:0 0 7px;font-size:13px;font-weight:600;color:var(--megulit-picture-text,var(--mg-text,#eee))}
 ${A} .megulit-v4-settings .mg-anki-hint{display:block;margin:6px 0 0!important;font-size:12px!important;line-height:1.6!important;color:var(--megulit-picture-muted,var(--mg-sub,#999))!important}
 ${A} .megulit-v4-settings .mg-anki-group{margin:0 0 6px}
 ${A} .megulit-v4-settings .mg-anki-group h5{margin:10px 0 0!important;font:700 13px/1.4 "Microsoft YaHei UI",sans-serif!important;letter-spacing:.02em!important;color:var(--megulit-picture-text,var(--mg-text,#eee))!important}
 ${A} .megulit-v4-settings label.mg-anki-switch{display:flex!important;align-items:center;gap:16px!important;margin:0;padding:12px 0;border-bottom:1px solid color-mix(in srgb,var(--mg-line,#444) 70%,transparent)}
 ${A} .megulit-v4-settings label.mg-anki-switch:last-child{border-bottom:0}
 ${A} .mg-anki-switch .mg-anki-words{flex:1;min-width:0}
 ${A} .megulit-v4-settings .mg-anki-switch .mg-anki-label{margin:0}
 ${A} .megulit-v4-settings .mg-anki-switch .mg-anki-hint{margin-top:3px!important}
 ${A} .megulit-v4-settings .mg-anki-switch>input{flex:none;margin:0 0 0 auto!important}
 ${A} .mg-anki-inline{display:flex;gap:8px;align-items:center}
 ${A} .megulit-v4-settings .mg-anki-inline input{flex:1;min-width:0}
 ${A} .megulit-v4-settings details.mg-anki-more{margin:4px 0 10px!important}
 ${A} .megulit-v4-settings .mg-anki-more>.mg-anki-row:first-of-type{margin-top:16px}
 ${A} .megulit-v4-settings .mg-anki-more>.mg-anki-row:last-child{margin-bottom:4px}
 ${A} .megulit-v4-settings .mg-anki-status{min-height:18px;font-size:12px!important;color:var(--megulit-picture-muted,var(--mg-sub,#999))!important}
 ${A} .megulit-v4-settings .mg-anki-status[data-t=saved]{color:#45c47f!important}`;document.head.append(ankiStyle);
 function ankiSection(section,fields,status,dialog){
  const lang=()=>{const l=(window.__megulitI18n?.get?.()||'zh').slice(0,2);return ANKI_WORDS[l]?l:'zh';},words=()=>ANKI_WORDS[lang()];
  section.dataset.noI18n='';
  const say=(tag,key,cls)=>{const n=el(tag);n.dataset.t=key;if(cls)n.className=cls;return n;};
  /* connection: a dot, what it means, and the one thing to do about it */
  const link=el('div');link.className='mg-anki-link';link.setAttribute('role','status');link.setAttribute('aria-live','polite');
  const dot=el('i');dot.className='mg-anki-dot';dot.setAttribute('aria-hidden','true');const said=el('div');said.className='mg-anki-link-text';const state=el('strong'),why=el('small');said.append(state,why);
  const act=button('',()=>connect()),copy=button('',async()=>{try{await navigator.clipboard.writeText('2055492159');copy.dataset.done='1';paint();setTimeout(()=>{delete copy.dataset.done;paint();},1600);}catch{}});
  act.className='mg-anki-btn';copy.className='mg-anki-btn mg-anki-quiet';const acts=el('div');acts.className='mg-anki-link-actions';acts.append(copy,act);link.append(dot,said,acts);
  let info=null,reason='',raw='',run=0;
  const set=(s,r='',m='')=>{link.dataset.state=s;reason=r;raw=m;paint();};
  const connected=value=>{if(!value||value.version==null){set('off','closed');return;}info=value;lists.decks.replaceChildren(...(value.decks||[]).map(v=>Object.assign(el('option'),{value:v})));
   lists.models.replaceChildren(...(value.models||[]).map(v=>Object.assign(el('option'),{value:v})));set('ok');};
  const check=async()=>{const mine=++run;set('checking');try{const value=await request('ankiStatus',{},20000);if(mine===run)connected(value);}catch(e){if(mine===run)set('off',ankiWhy(e),e?.message||String(e));}};
  const connect=async()=>{if(link.dataset.state==='ok'){check();return;}const mine=++run;set('busy');
   try{const value=await request('ankiLaunch',{},150000);if(mine===run)connected(value);}
   catch(e){if(mine!==run)return;let r=ankiWhy(e),m=e?.message||String(e);
    /* Anki was started but AnkiConnect never answered: ask AnkiConnect once more, it says whether the add-on is there */
    if(r==='silent')try{const value=await request('ankiStatus',{},20000);if(mine===run)connected(value);return;}catch(again){if(ankiWhy(again)==='addon'){r='addon';m=again.message;}}
    if(mine!==run)return;if(r==='missing')more.open=true;set('off',r,m);}};
  /* one setting: label, field, and a line on when to change it; it saves when it changes */
  let savedAt=0;
  const save=async(key,input)=>{const value=input.type==='checkbox'?input.checked:input.value.trim();if(input.type!=='checkbox')input.value=value;const ver=++configVersion;config={...config,[key]:value};
   try{const saved=await request('configure',{...config,[key]:value});if(configVersion===ver)config={...config,...saved};status.dataset.t='saved';status.textContent=words().saved;const at=savedAt=Date.now();
    setTimeout(()=>{if(savedAt===at){delete status.dataset.t;status.textContent='';}},2400);if(key==='ankiUrl'||(key==='ankiPath'&&link.dataset.state!=='ok'))check();}
   catch(e){delete status.dataset.t;status.textContent=e?.message||String(e);}depend();};
  const field=(key,type,label,hint)=>{const row=el('label');row.className='mg-anki-row'+(type==='checkbox'?' mg-anki-switch':'');const input=el('input');input.type=type;input.dataset.v4Key=key;
   if(type==='checkbox')input.checked=config[key]===true;else input.value=config[key]??'';fields[key]=input;const name=say('span',label,'mg-anki-label'),note=say('small',hint,'mg-anki-hint');
   if(type==='checkbox'){const text=el('span');text.className='mg-anki-words';text.append(name,note);row.append(text,input);}else row.append(name,input,note);
   input.addEventListener('change',()=>save(key,input));if(type!=='checkbox')input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();input.blur();}});return row;};
  const lists={decks:el('datalist'),models:el('datalist')};const id=++ankiLists;lists.decks.id='mg-anki-decks-'+id;lists.models.id='mg-anki-models-'+id;
  const deck=field('ankiDeck','text','deck','deckHint');fields.ankiDeck.setAttribute('list',lists.decks.id);fields.ankiDeck.autocomplete='off';
  const carry=el('div');carry.className='mg-anki-group';const iso=field('ankiVoiceIsolate','checkbox','isolate','isolateHint');
  carry.append(say('h5','carry'),field('ankiAudio','checkbox','audio','audioHint'),field('ankiGameMedia','checkbox','media','mediaHint'),iso);
  /* the voice is cut out of the game's own recording only: with no game voice the switch has nothing to do */
  const depend=()=>{const off=fields.ankiGameMedia?.checked===false;iso.classList.toggle('mg-anki-idle',off);fields.ankiVoiceIsolate.disabled=off;};
  const more=el('details');more.className='mg-anki-more';const url=field('ankiUrl','url','url','urlHint'),model=field('ankiModel','text','model','modelHint'),path=field('ankiPath','text','path','pathHint');
  fields.ankiModel.setAttribute('list',lists.models.id);fields.ankiModel.autocomplete='off';fields.ankiUrl.placeholder='http://127.0.0.1:8765';
  const pick=button('',async()=>{try{const value=await window.__megulitPickExecutable();if(value){fields.ankiPath.value=value;fields.ankiPath.dispatchEvent(new Event('change'));}}catch(e){status.textContent=e?.message||String(e);}});
  pick.dataset.t='browse';pick.className='mg-anki-btn mg-anki-quiet';const line=el('span');line.className='mg-anki-inline';fields.ankiPath.replaceWith(line);line.append(fields.ankiPath,pick);
  more.append(say('summary','more'),url,model,path);status.className='mg-anki-status';status.setAttribute('role','status');
  section.append(say('h4','title'),say('p','intro','megulit-anki-note'),link,deck,carry,more,status,lists.decks,lists.models);
  function paint(){const w=words(),s=link.dataset.state;for(const n of section.querySelectorAll('[data-t]')){const t=w[n.dataset.t];if(typeof t==='string'&&n.textContent!==t)n.textContent=t;}
   fields.ankiPath.placeholder=w.pathPlaceholder;state.textContent=s==='ok'?w.ok:s==='busy'?w.busy:s==='checking'?w.checking:w.off;
   why.textContent=s==='ok'?w.okSub(info?.version):s==='busy'?w.busySub:s==='checking'?'':w.why[reason]||raw||w.why.closed;why.hidden=!why.textContent;
   act.textContent=s==='ok'?w.recheck:w.connect;act.hidden=s==='checking';act.disabled=s==='busy';act.classList.toggle('mg-anki-quiet',s==='ok');act.classList.toggle('mg-anki-primary',s!=='ok');
   copy.hidden=!(s==='off'&&reason==='addon');copy.textContent=copy.dataset.done?w.copied:w.copy;}
  const relabel=()=>{if(!section.isConnected&&section.dataset.mounted){removeEventListener('megulit-language-change',relabel);return;}paint();};addEventListener('megulit-language-change',relabel);
  dialog?.addEventListener('close',()=>removeEventListener('megulit-language-change',relabel),{once:true});
  depend();set('checking');requestAnimationFrame(()=>{section.dataset.mounted='1';});check();
  return {synced(){depend();}};
 }
 function panel(host){if(host.querySelector('.megulit-v4-settings'))return;const section=el('section');section.className='megulit-v4-settings';const status=el('div'),
  fields={};let syncing=false;const imm=el('section');imm.className='megulit-v4-immersion';imm.append(el('h4','沉浸模式'));const voice=el('section'),voiceStatus=el('small');
  // 'fetch failed' is the raw error when the local speech engine is not up yet (starting, or restarting after a voice
  // was deleted): say that in words instead, and clear it once speakers load again (user, 2026-11-02).
  const voiceError=e=>{const raw=String(e?.message||e||'');if(!/fetch failed|ECONNREFUSED|ECONNRESET|socket hang up|network/i.test(raw))return raw;voiceStatus.dataset.err='1';
   const l=(window.__megulitI18n?.get?.()||'zh').slice(0,2);return l==='en'?'The speech engine is not ready yet (it may be starting or restarting). Wait a few seconds, then click "Refresh voice list"':l==='ja'?'音声エンジンがまだ準備できていません（起動中または再起動中の可能性があります）。数秒待ってから「声の一覧を更新」を押してください':'语音引擎还没准备好（可能正在启动或重启），稍等几秒后点「刷新声音列表」重试';
   };voice.className='megulit-v4-voice';voice.append(el('h4','朗读语音'));
  const inputs=[['aivisUrl','AivisSpeech 地址','url'],['aivisSpeaker','话者样式 ID','number'],['aivisVolume','朗读音量','range'],['aivisSpeed','语速','range'],['aivisGpu','使用显卡加速朗读（更快；重启软件后生效）',
   'checkbox'],['aivisAutoSpeak','点读或选中单词后自动朗读','checkbox'],['immersion','无对话时自动隐藏，下一句出现时再显示','checkbox']];
  /* Anki 制卡 has its own layout (ankiSection): connection first, then the word book and what a card carries, the rest folded */
  const dialog=host.closest('.megulit-cn-dialog');
  const ankiPanel=ankiSection(section,fields,status,dialog);
   for(const [key,label,type] of inputs){const row=el('label',label),input=el('input');input.type=type;input.dataset.v4Key=key;if(type==='checkbox')input.checked=config[key]===true;
   else input.value=config[key]??'';if(key==='aivisSpeed'){input.step='.05';input.min='.5';input.max='2';input.value=config.aivisSpeed??1;}if(key==='aivisVolume'){
   input.step='.05';input.min='0';input.max='1';input.value=config.aivisVolume??.9;}
   if(type==='range'){const out=el('output');out.className='megulit-slider-value';const show=()=>{out.textContent=key==='aivisVolume'?String(Math.round(input.value*100)):Number(input.value).toFixed(2)+'×';
    };input.addEventListener('input',show);show();row.append(out);}
   // Volume applies at once (also to audio already playing) and is saved without pressing the save button.
   if(key==='aivisAutoSpeak'){input.addEventListener('change',()=>{const ver=++configVersion;config.aivisAutoSpeak=input.checked;request('configure',{...config,aivisAutoSpeak:input.checked}).then(v=>{
    if(configVersion===ver)config={...config,...v};}).catch(e=>{status.textContent=e.message;});});}
   if(key==='aivisVolume'){input.addEventListener('input',()=>{if(syncing)return;configVersion++;config.aivisVolume=Number(input.value);if(currentAudio)currentAudio.volume=config.aivisVolume;});
    input.addEventListener('change',()=>{const ver=++configVersion;request('configure',{...config,aivisVolume:Number(input.value)}).then(v=>{if(configVersion===ver)config={...config,...v};}).catch(e=>{status.textContent=e.message;
    });});}
   fields[key]=input;row.append(input);(key==='immersion'?imm:voice).append(row);
    }
  // Speaker: pick "voice（style）" from AivisSpeech instead of typing a bare style ID; the ID is still what gets saved.
  let loadSpeakers=async()=>{},syncSpeaker=()=>{};
  // Style names are Japanese descriptions of how the voice speaks; translate the common ones (speaker names stay as they are).
  // Style names are Japanese descriptions of how the voice speaks; translate them (speaker names stay as they are).
  // Keys are matched after katakana→hiragana folding, so ノーマル / のーまる and ふつう / ふつー all hit the same entry.
  const STYLE_RAW=[
   ['ノーマル','普通','Normal'],['ふつう','普通','Normal'],['ふつー','普通','Normal'],['普通','普通','Normal'],['通常','普通','Normal'],['標準','标准','Standard'],['ニュートラル','中性','Neutral'],
    ['デフォルト','默认','Default'],
   ['あまあま','甜美','Sweet'],['甘々','甜美','Sweet'],['甘い','甜美','Sweet'],['ちょいあま','微甜','Slightly sweet'],['甘え','撒娇','Clingy'],['甘えんぼ','撒娇','Clingy'],['デレ','娇羞','Lovey'],
    ['デレデレ','黏人','Lovey-dovey'],['ぶりっこ','装可爱','Cutesy'],['かわいい','可爱','Cute'],['可愛い','可爱','Cute'],
   ['ツンツン','傲娇','Tsun'],['ツンデレ','傲娇','Tsundere'],['ツンギレ','傲娇暴怒','Tsun (angry)'],['ヤンデレ','病娇','Yandere'],['やむやむ','病娇','Yandere'],['病み','病娇','Unstable'],
   ['セクシー','性感','Sexy'],['色っぽい','妩媚','Alluring'],['大人っぽい','成熟','Mature'],
   ['ささやき','耳语','Whisper'],['囁き','耳语','Whisper'],['ひそひそ','悄悄话','Hushed'],['内緒話','悄悄话','Secret talk'],['ぼそぼそ','嘟囔','Mumbling'],['小声','小声','Quiet'],
   ['喜び','喜悦','Joy'],['よろこび','喜悦','Joy'],['嬉しい','开心','Happy'],['うれしい','开心','Happy'],['楽しい','愉快','Fun'],['たのしい','愉快','Fun'],['楽々','轻松','Easygoing'],['上機嫌','心情好',
    'Cheerful'],['ご機嫌','心情好','Cheerful'],['うきうき','雀跃','Bubbly'],['わくわく','期待','Excited'],['にこにこ','笑眯眯','Smiling'],['笑い','笑','Laughing'],
   ['怒り','生气','Angry'],['いかり','生气','Angry'],['おこ','生气','Mad'],['激おこ','暴怒','Furious'],['不機嫌','不高兴','Grumpy'],['むかむか','恼火','Irritated'],['いらいら','烦躁','Annoyed'],['ぷんぷん',
    '气鼓鼓','Huffy'],
   ['悲しみ','悲伤','Sad'],['かなしみ','悲伤','Sad'],['悲しい','悲伤','Sad'],['泣き','哭泣','Crying'],['なみだめ','泪眼','Teary'],['涙目','泪眼','Teary'],['びえーん','哭腔','Sobbing'],['めそめそ','啜泣',
    'Weepy'],['しょんぼり','沮丧','Dejected'],['落ち込み','低落','Down'],['沈み','消沉','Gloomy'],
   ['せつなめ','略带伤感','Wistful'],['せつない','伤感','Wistful'],['切ない','伤感','Wistful'],['寂しい','寂寞','Lonely'],['さみしい','寂寞','Lonely'],['不安','不安','Anxious'],['怯え','胆怯','Frightened'],
    ['おびえ','胆怯','Frightened'],['こわがり','胆小','Timid'],['恐怖','害怕','Scared'],['怖い','害怕','Scared'],
   ['驚き','惊讶','Surprised'],['おどろき','惊讶','Surprised'],['びっくり','吃惊','Startled'],['呆れ','无语','Exasperated'],['あきれ','无语','Exasperated'],['嫌悪','厌恶','Disgust'],['軽蔑','轻蔑',
    'Contempt'],['嘲笑','嘲笑','Mocking'],['煽り','挑衅','Taunting'],['あおり','挑衅','Taunting'],
   ['からかい','调侃','Teasing'],['いたずら','恶作剧','Mischievous'],['どや','得意','Smug'],['どや顔','得意','Smug'],['自信','自信','Confident'],['余裕','从容','Composed'],['照れ','害羞','Bashful'],
    ['てれ','害羞','Bashful'],['恥ずかしい','害羞','Shy'],['はずかしい','害羞','Shy'],['恥ずかしがり','害羞','Shy'],
   ['落ち着き','沉稳','Calm'],['おちつき','沉稳','Calm'],['しっとり','温婉','Soft'],['おっとり','温吞','Mellow'],['のんびり','悠闲','Relaxed'],['ゆったり','舒缓','Leisurely'],['くーる','冷静','Cool'],['冷静',
    '冷静','Composed'],['優しい','温柔','Gentle'],['やさしい','温柔','Gentle'],['穏やか','平和','Mild'],['おだやか','平和','Mild'],
   ['真剣','认真','Serious'],['しんけん','认真','Serious'],['真面目','认真','Earnest'],['まじめ','认真','Earnest'],['きりっ','干练','Crisp'],['はきはき','爽朗','Clear'],['元気','元气','Energetic'],
    ['げんき','元气','Energetic'],['明るい','开朗','Bright'],['あかるい','开朗','Bright'],
   ['テンション高め','兴奋','High energy'],['ハイテンション','兴奋','High energy'],['テンション低め','无精打采','Low energy'],['ローテンション','无精打采','Low energy'],['だうなー','慵懒','Downer'],['あっぱー',
    '高昂','Upper'],['気だるげ','慵懒','Languid'],['けだるげ','慵懒','Languid'],['無気力','无精打采','Listless'],
   ['熱血','热血','Fiery'],['叫び','呐喊','Shouting'],['さけび','呐喊','Shouting'],['絶叫','尖叫','Screaming'],
   ['眠たい','困倦','Sleepy'],['ねむたい','困倦','Sleepy'],['眠い','困倦','Sleepy'],['ねむい','困倦','Sleepy'],['ねむねむ','迷糊','Drowsy'],['寝起き','刚睡醒','Just woke up'],['へろへろ','疲惫','Exhausted'],
    ['疲れ','疲惫','Tired'],['つかれ','疲惫','Tired'],
   ['低音','低沉','Low'],['低め','偏低','Lower'],['高音','高亢','High'],['高め','偏高','Higher'],['ゆっくり','慢速','Slow'],['早口','快语速','Fast'],['なれーしょん','旁白','Narration'],['朗読','朗读',
    'Reading'],['読み聞かせ','讲故事','Storytelling'],['あなうんす','播报','Announcer'],['実況風','解说风','Commentary'],['にゅーす','新闻播报','News'],
   ['人間ver.','人类版','Human ver.'],['ぬいぐるみver.','布偶版','Plush ver.'],['鬼ver.','鬼版','Demon ver.'],['人間','人类','Human'],['ぬいぐるみ','布偶','Plush'],
   ['Angry','生气','Angry'],['Fear','害怕','Fear'],['Happy','开心','Happy'],['Sad','悲伤','Sad'],['Disgust','厌恶','Disgust'],['Surprised','惊讶','Surprised'],['close','近距离',
    'Close'],['far','远距离','Far'],['close-shout','近距离喊叫','Close shout'],['far-shout','远距离喊叫','Far shout'],['子供','童声','Child'],['こども','童声','Child'],['大人','成熟','Adult'],
    ['おとな','成熟','Adult'],['少年','少年','Boy'],['少女','少女','Girl'],['お姉さん','大姐姐','Big sister'],['おねえさん','大姐姐','Big sister'],['お嬢様','大小姐','Ojousama'],['ぎゃる','辣妹','Gal'],
    ['関西弁','关西腔','Kansai dialect']];
  const fold=t=>String(t).normalize('NFKC').trim().toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)).replace(/\s+/g,'');
  const STYLE=new Map(STYLE_RAW.map(([k,zh,en])=>[fold(k),[zh,en]]));
  // Exact match first; then a "base（inner）ver." compound piece by piece; then without a trailing number / "め".
  function styleText(name,i){const key=fold(name);if(!key)return '';const hit=STYLE.get(key);if(hit)return hit[i];
   const m=/^(.*?)[(（](.+?)[)）](.*)$/.exec(String(name).normalize('NFKC'));if(m){const parts=[m[1],m[2],m[3]].map(p=>p.trim()?styleText(p,i)||(!i&&/^ver\.?$/i.test(p.trim())?'版':p.trim()):'');
    if(parts.some((p,n)=>p&&p!==[m[1],m[2],m[3]][n].trim()))return parts[0]+(parts[1]?'（'+parts[1]+'）':'')+(parts[2]?(i?' ':'')+parts[2]:'');}
   const bare=key.replace(/[0-9]+$/,'').replace(/ver\.?$/,'');if(bare&&bare!==key){const t=STYLE.get(bare);if(t)return t[i]+(key.endsWith('ver.')||key.endsWith('ver')?(i?' ver.':'版'):'');
    }
   if(key.length>2&&key.endsWith('め')){const t=STYLE.get(key.slice(0,-1));if(t)return (i?'Slightly ':'略')+t[i];}
   return '';}
  const styleLabel=n=>{const lang=window.__megulitI18n?.get?.()||'zh';if(lang==='ja')return n;const t=styleText(n,lang==='en'?1:0);return t&&fold(t)!==fold(n)?n+' · '+t:n;
   };
  {const spk=fields.aivisSpeaker,row=spk.closest('label'),sel=el('select'),hint=el('small');const speaker=el('select'),speakerRow=el('label','语音角色'),emotionRow=el('label',
   '情感／风格');speaker.className='megulit-speaker-select';speakerRow.append(speaker);emotionRow.append(sel);let speakerList=[],rawSpeakers=[];const remembered=new Map();sel.className='megulit-speaker-select';
   sel.hidden=true;hint.className='megulit-speaker-hint';
   hint.textContent='AivisSpeech 里每个「话者」是一种声音，每个声音有几种说话风格（普通、温柔、开心等），每种风格对应一个 ID；在这里直接选声音和风格即可。';
   let previewPlayer=null;const PREVIEW='▶ 试听',STOP='■ 停止';const tryBtn=button(PREVIEW,async()=>{
     // Second click while playing stops it. Every way playback can end (finished, paused by another sound, error,
     // source torn down) resets the button; a timer based on the clip length is the last fallback.
     if(previewPlayer){previewPlayer.pause();return;}
     const id=Number(sel.hidden?spk.value:sel.value);if(!Number.isSafeInteger(id))return;tryBtn.disabled=true;tryBtn.textContent='合成中…';
     try{const v=await request('preview',{speaker:id,speed:Number(fields.aivisSpeed?.value)||1,text:'黒より黒く闇より暗き漆黒に我が深紅の混淆を望みたもう。'});currentAudio?.pause();const bytes=Uint8Array.from(atob(v.data),
      c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'})),player=currentAudio=previewPlayer=new Audio(url);{const vol=Number(fields.aivisVolume?.value);
      player.volume=Number.isFinite(vol)?Math.max(0,Math.min(1,vol)):.8;}
      let done=false,timer=0;const finish=()=>{if(done)return;done=true;clearTimeout(timer);if(previewPlayer===player)previewPlayer=null;URL.revokeObjectURL(url);
       tryBtn.textContent=PREVIEW;tryBtn.disabled=false;};
      for(const name of ['ended','pause','error','emptied','abort'])player.addEventListener(name,finish,{once:true});
      player.addEventListener('loadedmetadata',()=>{if(Number.isFinite(player.duration)&&!done){clearTimeout(timer);timer=setTimeout(finish,player.duration*1000/(player.playbackRate||1)+1500);
       }},{once:true});
      timer=setTimeout(finish,30000);
      await player.play();if(!done){tryBtn.textContent=STOP;tryBtn.disabled=false;}}
     catch(e){voiceStatus.textContent=voiceError(e);previewPlayer=null;tryBtn.textContent=PREVIEW;tryBtn.disabled=false;}});tryBtn.className='megulit-speaker-try';
   const pick=el('div');pick.className='megulit-speaker-pick';row.append(pick);pick.append(speakerRow,emotionRow,tryBtn);row.after(hint);sel.onchange=()=>{spk.value=sel.value;
    remembered.set(speaker.value,sel.value);};
   const fillStyles=(index,current)=>{sel.replaceChildren();for(const st of speakerList[index]?.styles||[]){const option=new Option(styleLabel(st.name),String(st.id));
    option.dataset.styleName=st.name;option.dataset.noI18n='';sel.add(option);}if([...sel.options].some(o=>o.value===String(current)))sel.value=String(current);
    if(sel.options.length)spk.value=sel.value;};
   speaker.onchange=()=>fillStyles(Number(speaker.value),remembered.get(speaker.value));
   // The menu is rebuilt on every open: fill the list from the last result right away (and show the picker, not the raw
   // ID field, while loading), so the ID box no longer flashes before the names arrive.
   const fill=list=>{rawSpeakers=Array.isArray(list)?list:[];speakerList=rawSpeakers.filter(s=>s?.styles?.length);speaker.replaceChildren();const cur=String(spk.value||'').trim();let index=speakerList.findIndex(s=>s.styles.some(st=>String(st.id)===cur));
    if(index<0&&cur&&cur!=='0'){speakerList.push({name:'ID '+cur,styles:[{id:Number(cur),name:'ID '+cur}]});index=speakerList.length-1;}
    speakerList.forEach((s,i)=>{const o=new Option(s.name,String(i));o.dataset.noI18n='';speaker.add(o);});speaker.value=String(Math.max(0,index));fillStyles(Number(speaker.value),
     cur);
    sel.hidden=speaker.hidden=!speakerList.length;spk.hidden=!!speakerList.length;if(speakerList.length&&row.firstChild?.nodeType===3)row.firstChild.textContent='朗读声音';
     };
   syncSpeaker=()=>{if(rawSpeakers.length||speakerList.length)fill(rawSpeakers);};
   sel.__megulitRefreshLanguage=()=>{for(const option of sel.options)if(option.dataset.styleName)option.textContent=styleLabel(option.dataset.styleName);};
   // Home and Alt+T panels share one published speaker list: a download or reload in one refreshes every open panel
   // (Alt+T used to keep the two speakers it was built with). Each open also re-reads the launcher's cached list.
   fill(window.__megulitSpeakerCache||[]);const onSpeakers=e=>{if(!row.isConnected){removeEventListener('megulit-speakers',onSpeakers);return;}fill(e.detail);};addEventListener('megulit-speakers',
    onSpeakers);
   dialog?.addEventListener('close',()=>removeEventListener('megulit-speakers',onSpeakers),{once:true});
   request('speakersCached').then(list=>{if(Array.isArray(list)&&list.length)publishSpeakers(list);}).catch(()=>{});
   loadSpeakers=async manual=>{try{const list=await request('speakers');publishSpeakers(list);fill(list);if(voiceStatus.dataset.err){voiceStatus.textContent='';
    delete voiceStatus.dataset.err;}if(manual)voiceStatus.textContent='已读取 '+sel.options.length+' 个声音风格；选好后点「保存语音设置」';}
    catch(e){sel.hidden=true;spk.hidden=false;if(row.firstChild?.nodeType===3)row.firstChild.textContent='话者样式 ID';hint.textContent='没读到 AivisSpeech 的话者列表（可能还没启动），暂时可直接填 ID；启动 AivisSpeech 后点「刷新声音列表」即可按名字选择。';
     if(manual)voiceStatus.textContent=voiceError(e);}};
   // Opening settings must not start a GPU speech model; the Load speakers button starts it explicitly.
   }
  const detection=el('select');for(const [value,label]of [['marker','游戏等待标记 ▼（推荐，无需校准）'],['hook','Hook 明确空文本信号'],['visual','画面对话框边缘检测（需校准）']])detection.add(new Option(label,
   value));detection.value=config.dialogDetection||'marker';fields.dialogDetection=detection;imm.append(el('label','沉浸模式判断方式'),detection);const immHint=el('small');
   immHint.className='megulit-imm-hint';imm.append(immHint);const edge=el('details');edge.className='megulit-imm-edge';edge.append(el('summary','画面边缘检测区域（按游戏窗口百分比，窗口缩放后自动适配）'));
   imm.append(edge);const roi={};for(const [k,label,value]of [['x','左边距 %',2],['y','上边距 %',58],['width','宽度 %',96],['height','高度 %',2]]){const input=el('input');
   input.type='number';input.value=String(value);input.min='0';input.max='100';roi[k]=input;const labelNode=el('label',label);labelNode.append(input);edge.append(labelNode);
   }
  // Only the edge-detection mode reads these numbers; the default wait-marker mode needs no setup (user, 2026-11-02).
  const immMode=()=>{const v=detection.value;edge.hidden=v!=='visual';immHint.textContent=v==='marker'?'跟随游戏自己的「点击继续」标记判断有没有对话，不用设置，窗口大小变化也会自动适配':v==='hook'?'游戏发出空文本时隐藏，适合文字钩子稳定的游戏':'检测对话框边缘是否还在。先进入有对话框的画面，再点「记住当前对话框边缘」';
   };detection.addEventListener('change',immMode);immMode();const calibration=el('small');calibration.dataset.v4Calibration='';edge.append(button('记住当前对话框边缘',async()=>{
   try{await request('calibrate',Object.fromEntries(Object.entries(roi).map(([k,n])=>[k,Number(n.value)])));}catch(e){calibration.textContent=e.message;}}),calibration);
  const saveAll=async out=>{const ver=++configVersion,value={...config};for(const [k,input]of Object.entries(fields))value[k]=input.type==='checkbox'?input.checked:['number','range'].includes(input.type)?Number(input.value):input.value;
   try{const saved=await request('configure',value);if(configVersion===ver)config={...config,...saved};out.textContent='已保存，重启仍保留';}catch(e){out.textContent=e.message;}};const immStatus=el('small');imm.append(button('保存沉浸模式设置',
   ()=>saveAll(immStatus)),immStatus);
  // Recommended voices (AivisHub, ACML 1.0): downloaded in the background on request, about 250 MB each.
  const packWords={zh:{all:'推荐声音已全部安装',busy:(s)=>'正在下载 '+s.current+'（'+(s.done+1)+'/'+s.total+'，'+Math.round(s.bytes/1048576)+'/'+Math.round(s.size/1048576)+' MB）',
   done:'推荐声音已安装，正在重启语音引擎并刷新角色列表',ask:'将下载 {n} 个声音，共约 {mb} MB；10 秒内再点一次开始',title:'推荐声音（按需逐个下载，约 250 MB／个）',note:'删除会移除该声音的整个模型（含其全部风格），不影响其他声音',male:'男',female:'女',
   download:'下载',cancel:'取消',remove:'删除',confirm:'再点一次删除',installed:'已安装',removing:'删除中…',removed:'已删除',recommended:'推荐'},en:{all:'All recommended voices are installed',
   busy:(s)=>'Downloading '+s.current+' ('+(s.done+1)+'/'+s.total+', '+Math.round(s.bytes/1048576)+'/'+Math.round(s.size/1048576)+' MB)',done:'Voices installed; restarting the speech engine and refreshing the list',
   ask:'Downloads {n} voices, about {mb} MB in total; click again within 10 s to start',title:'Recommended voices (download one by one, about 250 MB each)',note:'Deleting removes that voice’s whole model (all its styles); other voices are not affected',
   male:'male',female:'female',download:'Download',cancel:'Cancel',remove:'Delete',confirm:'Click again to delete',installed:'Installed',removing:'Deleting…',removed:'Deleted',
   recommended:'Recommended'},ja:{all:'おすすめ音声はすべてインストール済みです',busy:(s)=>s.current+' をダウンロード中（'+(s.done+1)+'/'+s.total+'、'+Math.round(s.bytes/1048576)+'/'+Math.round(s.size/1048576)+' MB）',
   done:'インストールしました。音声エンジンを再起動して一覧を更新しています',ask:'{n} 個の音声（合計約 {mb} MB）をダウンロードします。10 秒以内にもう一度押すと開始します',title:'おすすめ音声（1 つずつダウンロード、各約 250 MB）',note:'削除するとその音声のモデル全体（すべてのスタイル）が消えます。ほかの音声には影響しません',
   male:'男性',female:'女性',download:'ダウンロード',cancel:'キャンセル',remove:'削除',confirm:'もう一度押すと削除',installed:'インストール済み',removing:'削除中…',removed:'削除しました',recommended:'おすすめ'}};
  const pw=()=>packWords[(window.__megulitI18n?.get?.()||'zh').slice(0,2)]||packWords.zh;
  // One row per recommended voice: its own progress bar, download / cancel / delete. Nothing is downloaded unasked.
  const pack=el('details');pack.className='megulit-voice-pack';pack.dataset.noI18n='';const packHead=el('summary');packHead.className='megulit-voice-pack-head';const packBody=el('div');
   packBody.className='megulit-voice-pack-body';pack.append(packHead,packBody);let packTimer=0,wasRunning=false;
  const armed=new Map(),busy=new Map();let lastPack=null;
  const renderPack=st=>{lastPack=st;const w=pw();packBody.replaceChildren();packHead.textContent=w.title;const note=el('small');note.textContent=w.note;packBody.append(note);
   for(const v of st.voices||[]){const line=el('div');line.className='megulit-voice-row';const name=el('span');name.textContent=v.name+' · '+(v.gender==='male'?w.male:w.female);
    if(v.recommended){const tag=el('em');tag.className='megulit-voice-rec';tag.textContent=w.recommended;name.append(tag);}const info=el('small');const state=busy.get(v.uuid);
    info.textContent=state==='removing'?''/* the button already says 删除中… (user: shown twice) */:state==='removed'?w.removed:v.running?Math.round(v.bytes/1048576)+' / '+Math.round((v.size||0)/1048576)+' MB':v.installed?w.installed:v.error||'';
    const action=v.running?'cancel':v.installed?'remove':'install',act=el('button');act.type='button';act.textContent=state==='removing'?w.removing:v.running?w.cancel:v.installed?(Date.now()-(armed.get(v.uuid)||0)<6000?w.confirm:w.remove):w.download;
     act.disabled=state==='removing';act.dataset.voiceAction=action;act.onclick=()=>voiceAct(action,v,act);
    const bar=el('progress');bar.max=v.size||1;bar.value=v.bytes||0;bar.hidden=!v.running;line.append(name,info,act,bar);packBody.append(line);}
   clearTimeout(packTimer);if((st.voices||[]).some(v=>v.running))packTimer=setTimeout(refreshPack,1000);};
  const refreshPack=async()=>{if(!pack.isConnected&&wasRunning===false&&packTimer)return;try{const st=await request('voicePackStatus');const running=(st.voices||[]).some(v=>v.running);
   renderPack(st);if(wasRunning&&!running)setTimeout(()=>loadSpeakers(false),4000);wasRunning=running;}catch(e){voiceStatus.textContent=voiceError(e);}};
  const voiceAct=async(action,v,act)=>{
   // Deleting stops the speech engine, removes the model and restarts the engine (several seconds): the row shows
   // 'Deleting…' then 'Deleted', and the click-again state is kept per voice so a re-render cannot drop it.
   if(action==='remove'&&!(Date.now()-(armed.get(v.uuid)||0)<6000)){armed.set(v.uuid,Date.now());if(lastPack)renderPack(lastPack);setTimeout(()=>{if(lastPack&&!busy.has(v.uuid))renderPack(lastPack);
    },6100);return;}
   armed.delete(v.uuid);if(action==='remove'){busy.set(v.uuid,'removing');if(lastPack)renderPack(lastPack);}
   act.disabled=true;try{const st=await request(action==='install'?'voicePackInstall':action==='cancel'?'voicePackCancel':'voicePackRemove',{uuid:v.uuid});if(action==='remove'){
    busy.set(v.uuid,'removed');setTimeout(()=>{busy.delete(v.uuid);if(lastPack)renderPack(lastPack);},2500);}renderPack(st);if(action==='install')wasRunning=true;
    if(action==='remove')setTimeout(()=>loadSpeakers(false),4000);else setTimeout(refreshPack,400);}catch(e){busy.delete(v.uuid);if(lastPack)renderPack(lastPack);
    voiceStatus.textContent=voiceError(e);act.disabled=false;}};
  refreshPack();
  const packLanguage=()=>{if(lastPack)renderPack(lastPack);};addEventListener('megulit-language-change',packLanguage);dialog?.addEventListener('close',()=>removeEventListener('megulit-language-change',packLanguage),{once:true});
  voice.append(button('保存语音设置',()=>saveAll(voiceStatus)),Object.assign(button('刷新声音列表',()=>loadSpeakers(true)),{title:'需要时启动语音引擎，重新读取已安装的声音。下载或删除声音后会自动刷新，平时一般不用点'}),
   voiceStatus,pack);
  const hookBox=el('section');hookBox.className='megulit-v4-hook';
   const hookStatus=el('small');hookBox.append(el('h4','Hook 诊断'));const hook=el('small');hook.dataset.v4Hook='';hookBox.append(hook,button('重新枚举／恢复文本',()=>send({
   type:'hookRescan'})));hookBox.append(button('我已确认游戏原文隐藏',()=>{if(!b.receivedText){hookStatus.textContent='请先推进一句并确认原文确已隐藏，再记录结果';return;}send({type:'hookReplacementConfirm'});
   }),hookStatus);host.append(voice,section,imm,hookBox);
  const sync=()=>{if(!host.isConnected){panelSyncs.delete(sync);return;}syncing=true;try{for(const [k,input] of Object.entries(fields)){
   if(input.type==='checkbox')input.checked=config[k]===true;
   else if(k==='aivisSpeed')input.value=config.aivisSpeed??1;
   else if(k==='aivisVolume')input.value=config.aivisVolume??.9;
   else if(k==='dialogDetection')input.value=config.dialogDetection||'marker';
   else input.value=config[k]??'';
   if(input.type==='range')input.dispatchEvent(new Event('input'));}
   immMode();syncSpeaker();ankiPanel.synced();}finally{syncing=false;}};
  panelSyncs.add(sync);
  dialog?.addEventListener('close',()=>panelSyncs.delete(sync),{once:true});
  updateDiagnostic();
 }
 // Translation shown for this line right now (only when it really belongs to the sentence on the card).
 function publishSpeakers(list){if(!Array.isArray(list))return;if(JSON.stringify(list)===JSON.stringify(window.__megulitSpeakerCache))return;window.__megulitSpeakerCache=list;
  dispatchEvent(new CustomEvent('megulit-speakers',{detail:list}));}
 function currentTranslation(text){try{const norm=v=>String(v||'').replace(/\s+/g,'');const line=document.querySelector('.sentence-text'),out=document.querySelector('.megulit-cn-output');
  if(!line||!out)return '';const src=line.cloneNode(true);for(const r of src.querySelectorAll('rt'))r.remove();return norm(src.textContent)===norm(text)?out.textContent.trim():'';
  }catch{return '';}}
 addEventListener('megulit-language-change',()=>{for(const select of document.querySelectorAll('.megulit-speaker-select'))select.__megulitRefreshLanguage?.();});
 function mount(){window.__megulitV4Request=request;for(const host of document.querySelectorAll('.megulit-learning-panel'))panel(host);const title=document.querySelector('.megulit-menu-header h3');
  /* 2026-12-15 the name lives in the header's logo span (menu-layout.js); a bare text node beside it would take a cell of the header grid */
  const brand=title?.querySelector('.megulit-menu-brand');if(brand){if(brand.textContent!=='MeguLit')brand.textContent='MeguLit';}
  else if(title){const name=[...title.childNodes].find(n=>n.nodeType===3);if(!name)title.prepend('MeguLit');else if(name.textContent!=='MeguLit')name.textContent='MeguLit';
  }if(document.title!=='MeguLit')document.title='MeguLit';}
 const style=el('style');style.textContent='.megulit-autospeak-hint{margin-left:auto;opacity:.55;font-size:11px;white-space:nowrap}.megulit-v4-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 18px}.megulit-speak-row{display:inline-flex!important;align-items:center;gap:10px}.megulit-speak-button{flex:none;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;font-size:17px;line-height:1;border:1px solid var(--theme-border,#3a3a40);border-radius:9px;background:transparent;cursor:pointer}.megulit-speak-button:hover:not(:disabled){border-color:var(--theme-primary,#e0495a)}.megulit-speak-button:disabled{opacity:.4;cursor:default}.megulit-anki-button{margin-left:auto}.megulit-selection-card>header{display:flex!important;align-items:center;padding:8px 10px 8px 14px!important;gap:8px}.megulit-card-bar{display:flex;gap:6px;align-items:center;flex:1;min-width:0}.megulit-card-bar button{font-size:12px!important;padding:4px 10px!important;border-radius:8px!important;white-space:nowrap}.megulit-card-bar .megulit-anki-button{margin-left:auto}.megulit-card-bar .megulit-save-sentence-button{margin-left:auto}.megulit-card-bar .megulit-save-sentence-button~.megulit-anki-button{margin-left:0}.megulit-footer-empty{display:none!important}.megulit-selection-card .megulit-ai-result{margin-top:12px!important}.megulit-v4-actions:not(:has(.megulit-pitch-choices:not([hidden]),.megulit-save-sentence-button)){display:none!important}.megulit-card-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:8px 18px 10px;border-top:1px solid color-mix(in srgb,var(--theme-border,#444) 60%,transparent);font-size:10.5px;color:var(--theme-textSecondary,#999)}.megulit-card-meta small{flex-basis:auto!important;font-size:10.5px}.megulit-selection-card .megulit-card-meta .megulit-mark-sentence{padding:1px 7px;margin:0;border:1px solid var(--line,color-mix(in srgb,var(--theme-border,#444) 80%,transparent));border-radius:var(--mgc-r,2px);background:transparent;color:var(--theme-textSecondary,#aaa);font-size:11px;line-height:1.4;cursor:pointer;white-space:nowrap}.megulit-selection-card .megulit-card-meta .megulit-mark-sentence:hover:not(:disabled){border-color:var(--theme-primary,#e0495a);color:var(--theme-text,#eee)}.megulit-selection-card .megulit-card-meta .megulit-mark-sentence:disabled{opacity:.55;border-style:dashed;cursor:default}.megulit-v4-actions small{flex-basis:100%;color:var(--theme-textSecondary,#aaa)}.megulit-pitch-choices{display:flex;gap:6px;flex-wrap:wrap}.megulit-pitch-choices[hidden]{display:none!important}.megulit-pitch-choices button{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 8px;border:1px solid var(--theme-border,#3a3a40);border-radius:999px;background:transparent;color:var(--theme-textSecondary,#aaa);font-size:12px;line-height:1.4;font-family:inherit;cursor:pointer;transition:border-color .12s,color .12s}.megulit-pitch-choices button:hover{color:var(--theme-text,#eee)}.megulit-pitch-choices button[aria-checked=true]{border-color:var(--theme-primary,#e0495a);color:var(--theme-text,#eee);background:color-mix(in srgb,var(--theme-primary,#e0495a) 14%,transparent)}.megulit-pitch-choices svg{overflow:visible}.megulit-pitch-choices polyline{fill:none;stroke:currentColor;stroke-width:1.4;opacity:.7}.megulit-pitch-choices circle{fill:currentColor}.megulit-pitch-choices button[aria-checked=true] svg{color:var(--theme-primary,#e0495a)}.megulit-v4-settings input[type=range]{padding:0!important;border:0!important;background:none!important}.megulit-v4-settings .megulit-slider-value{float:right}.megulit-v4-settings{border-top:1px solid var(--theme-border,#444);margin-top:20px;padding-top:8px}.megulit-v4-settings input:not([type=checkbox]){display:block;width:100%;box-sizing:border-box;padding:8px;color:inherit;background:var(--theme-background,#151518);border:1px solid var(--theme-border,#444);border-radius:6px}.megulit-dialog-text-hidden .sentence-window,.megulit-dialog-text-hidden .megulit-selection-card,.megulit-dialog-text-hidden .lookup-tooltip{visibility:hidden!important;opacity:0!important;transition:opacity .12s ease-out,visibility 0s linear .12s!important}.megulit-selection-open .lookup-tooltip{display:none!important}';
  document.head.append(style);
 const initialVersion=configVersion;request('load').then(value=>{if(configVersion===initialVersion)applyConfig(value);mount();}).catch(()=>{});new MutationObserver(mount).observe(document.documentElement,{subtree:true,childList:true});
  mount();
})();
