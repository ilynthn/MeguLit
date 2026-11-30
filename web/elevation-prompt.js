// SPDX-License-Identifier: GPL-3.0-or-later
export const elevationWords={
 zh:{brief:'这个游戏以管理员权限运行，MeguLit 读不到文字',close:'关闭',title:'需要以管理员身份运行',body:'这个游戏是以管理员权限运行的，MeguLit 需要同样的权限才能读取它的文字。',cause:'常见原因是 Steam 设置了「以管理员身份运行」。',
  steam:'改 Steam 设置',steps:['右下角托盘的 Steam 图标右键，选「退出」','Steam 快捷方式右键 → 属性 → 兼容性，取消「以管理员身份运行此程序」','重新打开 Steam 和游戏'],
  always:'以后都以管理员身份打开，不再询问',go:'以管理员身份重新打开',later:'暂不',starting:'正在以管理员身份重新打开…',declined:'没有拿到管理员权限，MeguLit 照常运行'},
 en:{brief:'This game is running as administrator. MeguLit cannot read its text.',close:'Close',title:'Run as administrator',body:'This game is running with administrator rights. MeguLit needs the same rights to read its text.',cause:'This usually happens when Steam is set to run as administrator.',
  steam:'Change the Steam setting',steps:['Right-click the Steam icon in the tray and choose Exit','Right-click the Steam shortcut → Properties → Compatibility, untick “Run this program as an administrator”','Open Steam and the game again'],
  always:'Always open as administrator, don’t ask again',go:'Reopen as administrator',later:'Not now',starting:'Reopening as administrator…',declined:'Administrator rights were not granted. MeguLit keeps running as before'},
 ja:{brief:'ゲームが管理者権限で起動しているため、MeguLit はテキストを読み取れません',close:'閉じる',title:'管理者として実行してください',body:'このゲームは管理者権限で動いています。テキストを読み取るには MeguLit も同じ権限が必要です。',cause:'よくある原因は Steam が「管理者として実行」に設定されていることです。',
  steam:'Steam の設定を変える',steps:['タスクトレイの Steam アイコンを右クリックして「終了」','Steam のショートカットを右クリック → プロパティ → 互換性で「管理者としてこのプログラムを実行する」を外す','Steam とゲームを開き直す'],
  always:'今後は管理者として開き、確認しない',go:'管理者として開き直す',later:'あとで',starting:'管理者として開き直しています…',declined:'管理者権限を得られませんでした。MeguLit はこのまま動きます'}};

export function bindElevationAction(dialog,api,state,w){
 const note=dialog.querySelector('.elevation-note'),go=dialog.querySelector('[data-elevation-go]');
 go.onclick=async()=>{if(go.disabled)return;go.disabled=true;note.hidden=false;note.textContent=w.starting;
  /* 勾了「不再询问」：Windows 确认这一次，锁好安装目录并注册计划任务，之后经任务重开不再询问；没勾：每次由 Windows 确认 */
  if(dialog.querySelector('[data-elevation-always]').checked&&!state.silent){const set=await api('elevation_silent',{on:true}).catch(()=>({silent:false}));if(!set?.silent){note.textContent=w.declined;go.disabled=false;return;}}
  if(!dialog.isConnected)return;
  const result=await api('elevation_relaunch').catch(()=>({started:false}));
  if(!result?.started){note.textContent=w.declined;go.disabled=false;}};
}
