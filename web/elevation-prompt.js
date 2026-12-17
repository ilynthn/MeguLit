// SPDX-License-Identifier: GPL-3.0-or-later
export const elevationWords={
 zh:{brief:'这个游戏以管理员权限运行',subtitle:'MeguLit 也要以管理员身份运行才能读取文字',remember:'以后不再询问',retry:'新窗口尚未接手，可以重试',close:'关闭',title:'需要以管理员身份运行',body:'这个游戏是以管理员权限运行的，MeguLit 需要同样的权限才能读取它的文字。',cause:'常见原因是 Steam 设置了「以管理员身份运行」。',
  steam:'改 Steam 设置',steps:['右下角托盘的 Steam 图标右键，选「退出」','Steam 快捷方式右键 → 属性 → 兼容性，取消「以管理员身份运行此程序」','重新打开 Steam 和游戏'],
  always:'以后都以管理员身份打开，不再询问',go:'以管理员身份重新打开',later:'暂不',starting:'正在以管理员身份重新打开…',declined:'没有拿到管理员权限，MeguLit 照常运行'},
 en:{brief:'This game is running as administrator',subtitle:'MeguLit also needs administrator rights to read its text',remember:'Don’t ask again',retry:'The new window has not taken over. You can try again.',close:'Close',title:'Run as administrator',body:'This game is running with administrator rights. MeguLit needs the same rights to read its text.',cause:'This usually happens when Steam is set to run as administrator.',
  steam:'Change the Steam setting',steps:['Right-click the Steam icon in the tray and choose Exit','Right-click the Steam shortcut → Properties → Compatibility, untick “Run this program as an administrator”','Open Steam and the game again'],
  always:'Always open as administrator, don’t ask again',go:'Reopen as administrator',later:'Not now',starting:'Reopening as administrator…',declined:'Administrator rights were not granted. MeguLit keeps running as before'},
 ja:{brief:'このゲームは管理者権限で起動しています',subtitle:'テキストを読み取るには MeguLit も管理者として実行する必要があります',remember:'今後は確認しない',retry:'新しいウィンドウに切り替わっていません。もう一度お試しください',close:'閉じる',title:'管理者として実行してください',body:'このゲームは管理者権限で動いています。テキストを読み取るには MeguLit も同じ権限が必要です。',cause:'よくある原因は Steam が「管理者として実行」に設定されていることです。',
  steam:'Steam の設定を変える',steps:['タスクトレイの Steam アイコンを右クリックして「終了」','Steam のショートカットを右クリック → プロパティ → 互換性で「管理者としてこのプログラムを実行する」を外す','Steam とゲームを開き直す'],
  always:'今後は管理者として開き、確認しない',go:'管理者として開き直す',later:'あとで',starting:'管理者として開き直しています…',declined:'管理者権限を得られませんでした。MeguLit はこのまま動きます'}};

/* Win32 5 from a game that is not elevated (or whose elevation could not be read): MeguLit says what it knows and claims no administrator cause */
export const blockedWords={
 zh:{brief:'MeguLit 被拒绝访问游戏',subtitle:'可能是安全软件拦截了。在安全软件里允许 MeguLit 后会自动接上，不用重开游戏',close:'关闭'},
 en:{brief:'MeguLit was denied access to the game',subtitle:'Security software may be blocking it. Allow MeguLit there and it connects on its own; no need to restart the game.',close:'Close'},
 ja:{brief:'MeguLit がゲームへのアクセスを拒否されました',subtitle:'セキュリティソフトにブロックされている可能性があります。セキュリティソフトで MeguLit を許可すると自動で接続します。ゲームの再起動は不要です',close:'閉じる'}};

export function bindSteamSteps(container){
 const button=container.querySelector('[data-elevation-steam]'),list=container.querySelector('ol');
 button.onclick=()=>{list.hidden=!list.hidden;button.setAttribute('aria-expanded',String(!list.hidden));};
}

export function bindElevationAction(dialog,api,state,words){
 const note=dialog.querySelector('.elevation-note'),go=dialog.querySelector('[data-elevation-go]');
 const say=key=>{
  note.dataset.elevationMessage=key;
  note.textContent=(typeof words==='function'?words():words)[key];
 };
 // Give the service's Windows confirmation its full timeout even if the transport loses its reply.
 async function request(action,params,timeout){
  let timer;
  try{return await Promise.race([api(action,params),new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error('ELEVATION_TIMEOUT')),timeout);
  })]);}finally{clearTimeout(timer);}
 }
 go.onclick=async()=>{
  if(go.disabled)return;
  go.disabled=true;note.hidden=false;say('starting');
  try{
   if(dialog.querySelector('[data-elevation-always]').checked&&!state.silent){
    const set=await request('elevation_silent',{on:true},330000);
    if(!set?.silent)throw Error('ELEVATION_DECLINED');
    state.silent=true;
   }
   if(!dialog.isConnected)return;
   const result=await request('elevation_relaunch',{},210000);
   if(!result?.started)throw Error('RELAUNCH_DECLINED');
   // Windows accepted the launch. If this window is still here after takeover, allow a retry.
   if(!dialog.isConnected)return;
   setTimeout(()=>{if(dialog.isConnected){say('retry');go.disabled=false;}},8000);
  }catch{say('declined');go.disabled=false;}
 };
}

/* The reader already reconnects the remembered running game at startup. Report its actual
   connection and show the existing bind shortcut if Windows has not restored it yet. */
export async function followElevationResume(pending,status,toast,locale,delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 if(!pending?.gameId)return;
 const name=pending.title||pending.gameId;
 const labels={
  zh:['已以管理员身份重新连接「'+name+'」','要重新连接「'+name+'」，请点一下游戏窗口，再按 Alt+M'],
  en:['Reconnected to “'+name+'” as administrator','To reconnect to “'+name+'”, click its game window and press Alt+M'],
  ja:['管理者として「'+name+'」に再接続しました','「'+name+'」に再接続するには、ゲーム画面をクリックして Alt+M を押してください']
 }[locale]||[];
 let hinted=false;
 const start=Date.now();
 while(Date.now()-pending.at<120000){
  const state=await status();
  if(state?.libraryOnly)return;
  if(state?.attachedGameId===pending.gameId){toast(labels[0]);return;}
  if(!hinted&&Date.now()-start>=5000){toast(labels[1]);hinted=true;}
  await delay(1500);
 }
}
