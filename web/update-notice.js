// SPDX-License-Identifier: GPL-3.0-or-later
import {hasUnsavedSettings} from './settings-autosave.js';
/* A newer release takes the startup dialog before onboarding. The user can install it or explicitly keep this
   version for the current run. Manual checks are also available from About. */
const M={
 zh:{title:v=>`MeguLit v${v} 来了`,current:v=>`当前 v${v}`,size:mb=>`安装包 ${mb}`,bigger:'比当前版本大',smaller:'比当前版本小',same:'和当前版本差不多大',notes:'更新内容',downloading:'正在下载',verifying:'正在校验…',ready:'下载完成，已校验',restart:'重启并更新',later:'稍后',retry:'重试',failed:'下载失败',keep:'只替换程序文件，游戏库、学习记录和设置都会保留',closing:'MeguLit 即将关闭，更新完会自动重新打开',latest:'已经是最新版',checking:'正在检查…',page:'在 GitHub 查看',hotSize:mb=>`更新包 ${mb}，只含改动的文件`,hotGo:'立即更新',hotKeep:'不用重启：替换改动的文件，界面会刷新一下',hotApplying:'正在更新…',hotReader:'游戏正在运行，先退出游戏再更新',hotLater:'文件已更新，下次打开 MeguLit 时生效',hotDone:v=>`已更新到 v${v}`,hotDoneMore:'点开看更新内容',hotDoneClose:'关闭',hotDoneNone:'这次没有写更新说明'},
 ja:{title:v=>`MeguLit v${v} が出ました`,current:v=>`現在 v${v}`,size:mb=>`パッケージ ${mb}`,bigger:'今より大きい',smaller:'今より小さい',same:'今とほぼ同じサイズ',notes:'更新内容',downloading:'ダウンロード中',verifying:'検証中…',ready:'ダウンロード完了・検証済み',restart:'再起動して更新',later:'あとで',retry:'再試行',failed:'ダウンロードに失敗しました',keep:'プログラムだけを置き換えます。ライブラリ・学習記録・設定はそのままです',closing:'MeguLit を閉じて更新し、自動で開き直します',latest:'最新版です',checking:'確認中…',page:'GitHub で見る',hotSize:mb=>`更新パッケージ ${mb}（変更分のみ）`,hotGo:'今すぐ更新',hotKeep:'再起動は不要です。変更されたファイルだけを置き換え、画面が一度読み込み直されます',hotApplying:'更新中…',hotReader:'ゲームの実行中です。ゲームを終了してから更新してください',hotLater:'ファイルは更新済みです。次回の起動から反映されます',hotDone:v=>`v${v} に更新しました`,hotDoneMore:'クリックで更新内容を表示',hotDoneClose:'閉じる',hotDoneNone:'今回の更新内容の説明はありません'},
 en:{title:v=>`MeguLit v${v} is here`,current:v=>`Current v${v}`,size:mb=>`Package ${mb}`,bigger:'Larger than now',smaller:'Smaller than now',same:'About the same size as now',notes:'What’s new',downloading:'Downloading',verifying:'Verifying…',ready:'Downloaded and verified',restart:'Restart and update',later:'Later',retry:'Retry',failed:'Download failed',keep:'Only program files are replaced. Your library, study records and settings stay',closing:'MeguLit will close, update and reopen',latest:'You are up to date',checking:'Checking…',page:'View on GitHub',hotSize:mb=>`Update ${mb}, changed files only`,hotGo:'Update now',hotKeep:'No restart: only the changed files are replaced and the window reloads once',hotApplying:'Updating…',hotReader:'A game is running. Close it first, then update',hotLater:'Files updated. The new version starts next time you open MeguLit',hotDone:v=>`Updated to v${v}`,hotDoneMore:'Click to see what’s new',hotDoneClose:'Close',hotDoneNone:'No notes for this update'}};
const mb=n=>(n/1048576).toFixed(n>=10485760?1:2)+' MB';
const U={
 zh:{title:'让惠惠帮你更新一下吧',required:'这本魔导书需要更新啦～此版本已不再接收反馈和适配探针，请更新后再继续',quick:'稍等一下，更新通常很快就好～下载完成后会自动安装、重启 MeguLit，再回来陪你',go:'立即更新',manual:'手动下载',available:'新版魔导书准备好啦～更新后，惠惠会继续陪你读下去',failed:'更新暂时没成功，别着急～点「重试」，或手动下载最新版'},
 ja:{title:'めぐみんに更新を任せてね',required:'この魔導書は更新が必要です。このバージョンからのフィードバック・適応プローブは受け付けていません。更新してから続けてね',quick:'少しだけ待ってね。通常はすぐに終わります。ダウンロード後、自動でインストールして MeguLit を再起動します',go:'今すぐ更新',manual:'手動ダウンロード',available:'新しい魔導書ができました。更新したら、また一緒に読もうね',failed:'更新がうまくいきませんでした。「再試行」か手動ダウンロードで、もう一度試してね'},
 en:{title:'Let Megumin help you update',required:'This grimoire needs an update. This version no longer accepts feedback or adaptation probes. Please update to continue',quick:'Just a little moment—updates usually finish quickly. After downloading, MeguLit will install the update and restart automatically',go:'Update now',manual:'Manual download',available:'Your new grimoire is ready. Update and we can keep reading together',failed:'The update didn’t finish this time. Try again, or download the latest version manually'}
};
const LEGACY={
 zh:{
  open:'继续使用旧版本',back:'返回更新',next:'继续确认',accept:'我选择本次继续使用旧版本',
  risks:'旧版本有哪些限制？',blocked:'此版本无法提交反馈，也无法上传诊断和适配探针（HTTP 426）。',
  threshold:'低于最低支持版本后，将无法提交反馈或上传诊断和适配探针（HTTP 426）。',
  missing:'旧版缺少新游戏的适配和新版的错误修复。',fixes:'旧版的已知问题不会再修复。',packs:'新的适配包和 The Seed 可能与旧版不兼容。',
  advice:'建议优先使用最新版',recommend:'除非最新版出现严重问题，否则强烈不建议使用旧版。',feedback:'如果最新版出了问题，请先通过最新版的「反馈」告诉我们。',
  final:'这次启动继续用旧版？',once:'这个选择只对本次启动有效。下次打开 MeguLit 时，如果有新版，还会提示更新。'
 },
 ja:{
  open:'旧版を使い続ける',back:'更新に戻る',next:'次の確認へ',accept:'今回は旧版を使い続けます',
  risks:'旧版にはどんな制限がある？',blocked:'このバージョンではフィードバック、診断データ、ゲーム対応用のプローブを送信できません（HTTP 426）。',
  threshold:'サポート対象より古いバージョンでは、フィードバック、診断データ、ゲーム対応用のプローブを送信できません（HTTP 426）。',
  missing:'新しいゲームへの対応や新版の不具合修正は含まれません。',fixes:'旧版の既知の不具合は今後修正されません。',packs:'新しいゲーム対応パックや The Seed は旧版で動作しない場合があります。',
  advice:'最新版の利用を推奨します',recommend:'最新版に重大な不具合がない限り、旧版は使わないでください。',feedback:'最新版に問題があれば、まず最新版の「フィードバック」からお知らせください。',
  final:'今回は旧版を使い続けますか？',once:'この選択は今回の起動中のみ有効です。次回起動時も新版があれば、更新を案内します。'
 },
 en:{
  open:'Keep using this version',back:'Back to update',next:'Continue anyway',accept:'I choose to use this version for this session',
  risks:'What will I miss?',blocked:'This version cannot send feedback, diagnostics or adaptation probes (HTTP 426).',
  threshold:'Versions below the minimum supported version cannot send feedback, diagnostics or adaptation probes (HTTP 426).',
  missing:'Older versions miss out on new game support and bug fixes.',fixes:'Known issues in older versions will no longer be fixed.',packs:'New adaptation packs and The Seed may be incompatible.',
  advice:'We recommend the latest version',recommend:'We strongly discourage using an older version unless the latest release has a serious problem.',feedback:'If the latest version has a problem, please report it through Feedback in that version first.',
  final:'Use this version for this session?',once:'This choice lasts until you exit MeguLit. If an update is available the next time you open the app, we’ll ask again.'
 }
};
/* Signed size change in MB, precise enough that a few KB does not read as 0.00 */
const deltaMb=n=>{const v=n/1048576,a=Math.abs(v);return (v>=0?'+':'−')+(a<0.01?a.toFixed(3):a.toFixed(2))+' MB';};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

/* Release notes are written zh first, then '---' and English. Keep the reader's half and drop markdown noise. */
/* E297: notes from 1.2.4 on wrap each language in <details><summary>中文|English</summary> and every hotfix in a collapsed
   block of its own. The card keeps the reader's language of every block; a hotfix title stays as a heading. */
function blockText(body,locale){
 /* (user 2026-11-12: the card showed a cut "<su") hotfix sections come first, newest first, so a same-version update
    says what changed now; any stray tag line is dropped */
 const want=locale==='zh'?'zh':'en',groups=[[]];let mode='both';
 for(const raw of String(body||'').split(/\r?\n/)){const line=raw.trim();
  const sum=/<summary>(.*?)<\/summary>/i.exec(line);
  if(sum){const label=sum[1].replace(/<[^>]+>/g,'').trim();if(/^中文/.test(label))mode='zh';else if(/^English/i.test(label))mode='en';else{mode='both';groups.push(['### '+label.replace(/[（(].*$/,'').trim()]);}continue;}
  if(/^<\/details>$/i.test(line)){mode='both';continue;}
  if(/^</.test(line)||/^-{3,}$/.test(line))continue;
  if(mode==='both'||mode===want)groups[groups.length-1].push(raw);}
 return [...groups.slice(1).reverse(),groups[0]].flat().join('\n');
}

function notesFor(body,locale){
 const halves=String(body||'').split(/\r?\n-{3,}\r?\n/),text=/<summary>/i.test(String(body||''))?blockText(body,locale):locale==='zh'||halves.length<2?halves[0]:halves[1];
 return text.split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!/^\[.*\]\(.*\)$|^>|^!\[/.test(l)&&!/MeguLit-v[\d.]+-win-x64\.zip/.test(l))
  .map(l=>({head:/^#{1,6}\s/.test(l),text:l.replace(/^#{1,6}\s*|^[-*]\s+/g,'').replace(/\*\*(.*?)\*\*/g,'$1').replace(/`([^`]*)`/g,'$1').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')})).slice(0,80);
}

let card=null,poll=0,disposeCard=null,activeClosed=Promise.resolve();
let usingOldVersion=false;
export const updateIsBlocking=()=>!!card?.matches?.('dialog[open]');
export const updateIsRequired=()=>!!card?.classList.contains('upd-required');
export async function afterStartupUpdate(check,{notice,ready}){
 await check;
 while(updateIsBlocking())await activeClosed;
 const dialog=notice();
 if(dialog?.open)await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
 ready();
}
export function updateLocale(){const l=typeof document!=='undefined'?document.documentElement?.lang||'':'';return l.startsWith('ja')?'ja':l.startsWith('en')?'en':'zh';}

function confirmOldVersion(dialog,overview,go,words,blocked,accept){
 const steps=[
  [words.risks,[blocked?words.blocked:words.threshold,words.missing,words.fixes,words.packs]],
  [words.advice,[words.recommend,words.feedback]],
  [words.final,[words.once]]
 ];
 const panel=document.createElement('section'),originalLabel=dialog.getAttribute('aria-label');
 panel.className='upd-confirm';
 overview.hidden=true;
 dialog.append(panel);
 const back=()=>{
  dialog.removeEventListener('cancel',back);
  panel.remove();overview.hidden=false;
  dialog.setAttribute('aria-label',originalLabel);
  go.focus();
 };
 const showStep=index=>{
  const [question,lines]=steps[index],title=`${index+1}/${steps.length} · ${question}`,last=index===steps.length-1;
  dialog.setAttribute('aria-label',title);
  const details=index===0?`<ul>${lines.map(line=>`<li>${esc(line)}</li>`).join('')}</ul>`:lines.map(line=>`<p>${esc(line)}</p>`).join('');
  panel.innerHTML=`<h3>${esc(title)}</h3><div class="upd-confirm-details" id="upd-confirm-details">${details}</div>
   <div class="upd-acts"><button type="button" class="upd-go" data-upd-back aria-describedby="upd-confirm-details">${esc(words.back)}</button>
   <button type="button" class="upd-later" data-upd-next>${esc(last?words.accept:words.next)}</button></div>`;
  const cancel=panel.querySelector('[data-upd-back]');
  cancel.addEventListener('click',back);
  panel.querySelector('[data-upd-next]').addEventListener('click',()=>{if(last)accept();else showStep(index+1);});
  cancel.focus();
 };
 dialog.addEventListener('cancel',back);
 showStep(0);
}

export function render(info,{api,invoke,locale,consent=null,center=false,required=!!info.required}){
 const t=M[locale]||M.zh,u=U[locale]||U.zh,legacy=LEGACY[locale]||LEGACY.zh;center=center||required;
 const message=info.policy?.message,explanation=info.required?(typeof message==='string'&&locale==='zh'?message:message?.[locale])||u.required:u.available;
 disposeCard?.();card?.remove();clearInterval(poll);
 if(required)consent=null;
 card=document.createElement(center?'dialog':'aside');const own=card;
 card.className='upd-card'+(center?' upd-center':'')+(required?' upd-required':'');card.setAttribute('role','dialog');card.setAttribute('aria-label',required?u.title:t.title(info.latest));
 let finished;const closed=new Promise(resolve=>{finished=resolve;});
 activeClosed=closed;
 const delta=info.delta==null?'':(Math.abs(info.delta)<51200?t.same:info.delta>0?t.bigger:t.smaller)+(locale==='en'?' (':'（')+deltaMb(info.delta)+(locale==='en'?')':'）');
 const notes=notesFor(info.notes,locale);
 const same=info.hotfix?({zh:'（热修复）',ja:'（修正版）',en:' (hotfix)'})[locale]||'':'';
 const overview=required?document.createElement('div'):own;
 if(required){overview.className='upd-overview';own.append(overview);}
 overview.innerHTML=`${required?'':`<button type="button" class="upd-x" data-upd-close aria-label="${esc(t.later)}">×</button>`}
  <h3>${esc(required?u.title:t.title(info.latest))}${esc(same)}</h3>
  <p class="upd-version">${esc(t.current(info.current))} → v${esc(info.latest)}</p>
  ${center?`<p class="upd-message">${esc(explanation)}</p>`:''}
  <p class="upd-size" ${info.size||info.hot?'':'hidden'}>${info.hot?esc(t.hotSize(mb(info.hotSize||0))):`${esc(t.size(mb(info.size||0)))}${delta?` · <b class="${info.delta>0?'up':'down'}">${esc(delta)}</b>`:''}`}</p>
  ${notes.length?`<div class="upd-notes" tabindex="0"><span>${esc(t.notes)}</span>${notes.map(n=>n.head?`<h4>${esc(n.text)}</h4>`:`<p>${esc(n.text)}</p>`).join('')}</div>`:''}
  <div class="upd-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
  <div class="upd-state" data-upd-state role="status" aria-live="polite">${esc(required?u.quick:t.downloading)}</div>
  ${required?`<p class="upd-reassure">${esc(u.quick)}</p>`:''}
  <p class="upd-keep" data-upd-keep>${esc(info.hot?t.hotKeep:t.keep)}</p>
  <div class="upd-acts"><button type="button" class="upd-go" data-upd-go ${required?'':'disabled'}>${esc(required?u.go:info.hot?t.hotGo:t.restart)}</button>
   ${required?`<button type="button" class="upd-later" data-upd-legacy>${esc(legacy.open)}</button>`:`<button type="button" class="upd-later" data-upd-close>${esc(t.later)}</button>`}
   <button type="button" class="upd-later" data-upd-manual hidden>${esc(u.manual)}</button></div>`;
 document.body.append(card);requestAnimationFrame(()=>card?.classList.add('in'));
 const bar=card.querySelector('.upd-bar'),fill=bar.querySelector('i'),state=card.querySelector('[data-upd-state]'),go=card.querySelector('[data-upd-go]');
 /* while the consent question is open the main button is 同意并下一步; the download's own button state waits in want */
 let asking=!!consent?.ask,want={disabled:true,text:go.textContent,mode:''};
 const setGo=(disabled,text,mode)=>{want={disabled,text,mode};if(asking)return;go.disabled=disabled;go.textContent=text;go.dataset.mode=mode;};
 const block=card.querySelector('[data-upd-consent]');
 if(consent?.notice)api('contrib_notice_seen').catch(()=>{});
 const decided=on=>{asking=false;go.classList.remove('upd-agree');if(block)block.innerHTML=`<p class="upd-consent-done">${esc(on?t.cOn:t.cOff)}</p>`;go.disabled=want.disabled;go.textContent=want.text;go.dataset.mode=want.mode;};
 if(asking){go.disabled=false;go.textContent=t.cAgree;go.classList.add('upd-agree');}
 block?.querySelector('[data-upd-decline]')?.addEventListener('click',async()=>{try{await api('contrib_consent_set',{on:false,source:consent?.ask?'card':'beta-card'});}catch{}decided(false);});
 const dispose=()=>{clearInterval(poll);if(own.open)own.close();own.remove();if(card===own){card=null;disposeCard=null;}finished();};
 disposeCard=dispose;
 const close=()=>{if(required)return;dispose();};
 own.addEventListener('cancel',e=>{e.preventDefault();close();});
 if(required){
  // At startup a native close request can be non-cancelable before the first user interaction.
  own.setAttribute('closedby','none');
  own.addEventListener('keydown',event=>{
   if(event.key!=='Escape')return;
   event.preventDefault();
   own.querySelector('[data-upd-back]')?.click();
  });
 }
 const legacyButton=own.querySelector('[data-upd-legacy]');
 legacyButton?.addEventListener('click',()=>confirmOldVersion(own,overview,go,legacy,info.required,()=>{
  usingOldVersion=true;
  dispose();
 }));
 if(center){own.setAttribute('aria-modal','true');own.showModal();}
 card.querySelectorAll('[data-upd-close]').forEach(b=>b.addEventListener('click',close));
 const manual=card.querySelector('[data-upd-manual]');manual.addEventListener('click',()=>invoke('open_url',{url:/^https:\/\/github\.com\/ilynthn\/MeguLit\/releases(?:\/|$)/.test(info.page||'')?info.page:'https://github.com/ilynthn/MeguLit/releases/latest'}).catch(()=>{}));
 let installing=false;
 const installNow=async()=>{if(installing)return;installing=true;setGo(true,t.restart,'install');state.textContent=t.closing;
  try{await api('update_install');await invoke('app_exit_for_update');}catch(e){installing=false;show({phase:'error',error:String(e?.message||e)});}};
 const show=s=>{
  if(card!==own)return;
  const total=s.total||(info.hot?info.hotSize:info.size)||0,got=Math.min(s.received||0,total||Infinity),pct=total?Math.floor(got/total*100):0;
  fill.style.width=pct+'%';bar.setAttribute('aria-valuenow',String(pct));
  if(s.phase==='downloading'){state.textContent=total&&got>=total?t.verifying:`${t.downloading} ${mb(got)} / ${mb(total)} · ${pct}%`;}
  else if(s.phase==='ready'){clearInterval(poll);fill.style.width='100%';bar.classList.add('done');state.textContent=t.ready;setGo(false,s.hot?t.hotGo:t.restart,s.hot?'hot':'install');if(required)void installNow();}
  else if(s.phase==='error'){if(info.hot&&!s.hot){/* the hot package failed: the retry fetches the full one */info.hot=false;const keep=card?.querySelector('[data-upd-keep]');if(keep)keep.textContent=t.keep;}clearInterval(poll);bar.classList.add('fail');state.textContent=u.failed+(s.error?' · '+s.error:'');manual.hidden=false;if(legacyButton)legacyButton.disabled=false;setGo(false,t.retry,'retry');}
 };
 const begin=async()=>{bar.classList.remove('fail','done');manual.hidden=true;if(legacyButton)legacyButton.disabled=true;setGo(true,t.downloading,want.mode);try{show(await api('update_start',{current:info.current,forceLatest:required}));}catch(e){show({phase:'error',error:String(e?.message||e)});return;}
  if(card!==own||bar.classList.contains('done')||bar.classList.contains('fail'))return;
  clearInterval(poll);let inflight=false;poll=setInterval(async()=>{if(card!==own)return;if(inflight)return;inflight=true;let timer;
   try{show(await Promise.race([api('update_status'),new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('UPDATE_STATUS_TIMEOUT')),15000);})]));}
   catch(e){show({phase:'error',error:String(e?.message||e)});}finally{clearTimeout(timer);inflight=false;}},250);};
 go.addEventListener('click',async()=>{
  if(asking){go.disabled=true;try{await api('contrib_consent_set',{on:true,source:'card'});}catch{go.disabled=false;return;}decided(true);return;}
  if(go.dataset.mode==='close'){close();return;}
  if(go.dataset.mode==='retry'||go.dataset.mode==='start'){begin();return;}
  if(go.dataset.mode==='hot'){
   /* no restart (services/hot-update.cjs): files first, then the service restarts and the pages reload */
   go.disabled=true;state.textContent=t.hotApplying;
   try{await invoke('hot_reload',{dryRun:true});}catch(e){state.textContent=String(e?.message||e)==='READER_OPEN'?t.hotReader:t.failed+' · '+String(e?.message||e);go.disabled=false;return;}
   try{await api('update_install');}catch(e){show({phase:'error',error:String(e?.message||e)});return;}
   invoke('hot_reload',{dryRun:false}).catch(()=>{state.textContent=t.hotLater;});return;
  }
  go.disabled=true;state.textContent=t.closing;
  try{await api('update_install');setTimeout(()=>invoke('app_exit_for_update').catch(()=>{}),1200);}catch(e){state.textContent=t.failed+' · '+String(e?.message||e);go.disabled=false;}
 });
 if(info.consentOnly){bar.hidden=true;state.hidden=true;card.querySelector('[data-upd-keep]').hidden=true;card.querySelector('.upd-size').hidden=true;card.querySelector('.upd-version').hidden=true;card.querySelector('h3').textContent=t.cTitle;card.querySelector('.upd-notes h4')?.remove();setGo(false,t.cNext,'close');return closed;}
 if(required){setGo(false,u.go,'start');state.textContent='';}else begin();
 go.focus();return closed;
}

/* Silent hot update (user 2026-11-15: 自动静默，要用户点的只包含热更新无法的内容). A release that fits as a small
   package (services/update.cjs check → silent) is downloaded, verified and applied with no card; the page then reloads
   and only a one-line note "已更新到 vX" shows in the corner, which opens the notes when clicked. The card stays for
   updates that need the full package (exe, native helpers, HTML, or an install the small package does not fit).
   Nothing is applied while the user is busy (busyReason); a running game waits until it is closed, because the
   service restart would drop the hook and the embedded text. A failure is recorded by the service, which then offers
   the full package with the card at the next check. */
const DONE_KEY='megulit.hotUpdateDone',IDLE_MS=15000;
let lastActivity=0,silentJob=null;
if(typeof window!=='undefined'&&window.addEventListener)for(const type of ['keydown','pointerdown','wheel','input','compositionstart'])window.addEventListener(type,()=>{lastActivity=Date.now();},{capture:true,passive:true});
/* why now is not a good moment ('' when it is): typing or clicking in the last 15 s, a focused text field, an open
   dialog, a settings edit not saved yet, or a page that holds updates (window.__megulitHoldUpdates, a Set of flags) */
export function busyReason({doc=typeof document!=='undefined'?document:null,now=Date.now(),last=lastActivity,unsaved=hasUnsavedSettings,holds=typeof window!=='undefined'?window.__megulitHoldUpdates:null}={}){
 if(last&&now-last<IDLE_MS)return 'active';
 const el=doc?.activeElement;
 if(el&&(el.isContentEditable||/^(TEXTAREA|SELECT)$/.test(el.tagName||'')||el.tagName==='INPUT'&&!/^(button|submit|reset|checkbox|radio|range|color|file|image|hidden)$/i.test(el.type||'')))return 'typing';
 if(doc?.querySelector?.('dialog[open],[aria-modal="true"],.upd-card'))return 'dialog';
 if(unsaved?.())return 'unsaved';
 if(holds&&[...holds].some(Boolean))return 'held';
 return '';
}
/* a game is attached (the service restart would drop the hook) or the reader / Alt+T tools window is open */
async function gameReason({api,invoke}){
 try{const s=await api('reader_status');if(s?.game)return 'game';}catch{}
 try{await invoke('hot_reload',{dryRun:true});}catch(e){return String(e?.message||e)==='READER_OPEN'?'reader':'refused:'+String(e?.message||e);}
 return '';
}
const store=()=>{try{return window.localStorage;}catch{return null;}};
export function silentHotUpdate(info,{api,invoke,sleep=ms=>new Promise(r=>setTimeout(r,ms)),busy=()=>busyReason(),game=()=>gameReason({api,invoke}),keep=store,idleWait=5000,gameWait=30000,pollWait=1000}){
 if(silentJob)return silentJob;
 const waitIdle=async()=>{while(busy())await sleep(idleWait);};
 silentJob=(async()=>{
  try{
   let s=await api('update_start',{current:info.current});
   while(s?.phase==='downloading'||s?.phase==='available'){await sleep(pollWait);s=await api('update_status');}
   if(s?.phase!=='ready'||!s.hot)return {done:false,reason:s?.error||s?.phase||'not-ready'};
   for(;;){await waitIdle();const why=await game();if(!why)break;
    if(why.startsWith('refused:')){await api('update_hot_failed',{reason:'hot_reload '+why.slice(8)}).catch(()=>{});return {done:false,reason:why};}
    await sleep(gameWait);}
   await waitIdle();
   try{await api('update_install');}catch(e){/* the service put the old files back and recorded why */return {done:false,reason:String(e?.message||e)};}
   try{keep()?.setItem(DONE_KEY,JSON.stringify({version:info.latest,notes:String(info.notes||'').slice(0,60000),at:Date.now()}));}catch{}
   try{await invoke('hot_reload',{dryRun:false});}catch(e){/* the files are written; MeguLit serves them from the next start */await api('update_hot_failed',{reason:'hot_reload '+String(e?.message||e)}).catch(()=>{});}
   return {done:true};
  }catch(e){return {done:false,reason:String(e?.message||e)};}
  finally{silentJob=null;}
 })();
 return silentJob;
}
/* after the reload: "已更新到 vX" in the corner for a few seconds; a click opens the notes and keeps it open */
export function showHotDone({locale=updateLocale(),keep=store,doc=typeof document!=='undefined'?document:null,hideAfter=6000}={}){
 let done;try{const raw=keep()?.getItem(DONE_KEY);if(!raw)return null;keep()?.removeItem(DONE_KEY);done=JSON.parse(raw);}catch{return null;}
 if(!done?.version||!doc?.body)return done||null;
 const t=M[locale]||M.zh,notes=notesFor(done.notes,locale);
 const note=doc.createElement('aside');note.className='upd-done';note.setAttribute('role','status');note.setAttribute('aria-live','polite');
 note.innerHTML=`<button type="button" class="upd-done-line" aria-expanded="false" title="${esc(t.hotDoneMore)}"><i aria-hidden="true"></i><span>${esc(t.hotDone(done.version))}</span></button><button type="button" class="upd-done-x" aria-label="${esc(t.hotDoneClose)}">×</button><div class="upd-done-notes" hidden>${notes.length?notes.map(n=>n.head?`<h4>${esc(n.text)}</h4>`:`<p>${esc(n.text)}</p>`).join(''):`<p>${esc(t.hotDoneNone)}</p>`}</div>`;
 doc.body.append(note);requestAnimationFrame(()=>note.classList.add('in'));
 let timer=0;const close=()=>{clearTimeout(timer);note.classList.remove('in');setTimeout(()=>note.remove(),260);};
 timer=setTimeout(close,hideAfter);
 note.querySelector('.upd-done-x').addEventListener('click',close);
 note.querySelector('.upd-done-line').addEventListener('click',e=>{clearTimeout(timer);const box=note.querySelector('.upd-done-notes'),open=box.hidden;box.hidden=!open;note.classList.toggle('open',open);e.currentTarget.setAttribute('aria-expanded',String(open));});
 return done;
}

export async function showUpdateFailure(api,toast){
 const message=await api('update_take_failure');
 if(message)toast(message);
}

/* The service's required flag describes the upload minimum. At startup, every newer stable version needs
   a decision. A same-version package reissue keeps its normal update path. */
export async function checkForUpdates({api,invoke,version,toast,manual=false,show=render,requiredPolicy=null}){
 const locale=updateLocale(),t=M[locale]||M.zh;
 if(!manual&&usingOldVersion)return null;
 try{
  let info=await api('update_check',{current:version});
  if(!info?.latest)return null;
  if(!info.newer){if(manual)toast?.(t.latest);return info;}
  // A pending check (including the relay's 426 poll) may finish after the last confirmation.
  if(!manual&&usingOldVersion)return info;
  if(requiredPolicy)info={...info,required:true,policy:requiredPolicy};
  const required=!usingOldVersion&&(!!info.required||(!manual&&!info.hotfix));
  if(required)info={...info,hot:false,silent:false};
  const closed=updateIsRequired()?activeClosed:show(info,{api,invoke,locale,required,center:!manual||required});
  if(!manual)await closed;
  return info;
 }catch(error){if(manual)toast?.(t.failed+' · '+String(error?.message||error));return null;}
}
export {notesFor};
