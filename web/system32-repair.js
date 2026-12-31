// SPDX-License-Identifier: GPL-3.0-or-later
/* Settings → 通用: a row that exists only on a PC whose System32 folders an earlier MeguLit changed (services/system32-repair.cjs).
   Nothing is changed before the reader confirms here and then, unless MeguLit already has administrator rights, in Windows' own prompt. */
import {confirmDialog} from './tools-page.js';
export const system32Words={
 zh:{label:'修复 Windows 系统文件夹的权限',help:'之前版本打开「以管理员身份运行，不再询问」时出错，改到了 Windows 的 System32 文件夹。这里可以把权限改回来',button:'修复…',
  title:'修复系统文件夹的权限',lead:'只处理被 MeguLit 改过的文件夹，按这台电脑上 Windows 自己的记录恢复，不动文件内容。Windows 可能会再确认一次，之后需要几分钟。修完请重启电脑。',go:'开始修复',cancel:'取消',
  busy:'正在修复，需要几分钟…',done:'已修复，请重启电脑',failed:'没有修复，什么时候都可以再试'},
 en:{label:'Repair Windows system folder permissions',help:'An earlier version made a mistake when “Run as administrator without asking” was turned on, and changed Windows’ System32 folder. You can put the permissions back here',button:'Repair…',
  title:'Repair system folder permissions',lead:'Only folders MeguLit changed are touched, using Windows’ own records on this PC. File contents stay as they are. Windows may ask once more, then it takes a few minutes. Restart the PC afterwards.',go:'Repair',cancel:'Cancel',
  busy:'Repairing, this takes a few minutes…',done:'Repaired. Please restart the PC',failed:'Not repaired. You can try again at any time'},
 ja:{label:'Windows システムフォルダーの権限を修復',help:'以前のバージョンで「管理者として実行し、確認しない」をオンにしたとき、誤って Windows の System32 フォルダーを変更していました。ここで権限を元に戻せます',button:'修復…',
  title:'システムフォルダーの権限を修復',lead:'MeguLit が変更したフォルダーだけを、この PC にある Windows 自身の記録に従って戻します。ファイルの中身は変わりません。Windows の確認が出ることがあります。そのあと数分かかります。終わったら PC を再起動してください。',go:'修復する',cancel:'キャンセル',
  busy:'修復しています。数分かかります…',done:'修復しました。PC を再起動してください',failed:'修復できませんでした。いつでもやり直せます'},
};
export async function mountSystem32Repair(after,{api,locale,esc,toast,confirm=confirmDialog,wait=()=>new Promise(resolve=>setTimeout(resolve,3000))}){
 if(!after)return;
 const state=await api('system32_status').catch(()=>null);
 if(!state?.damaged||!after.isConnected)return;
 const w=system32Words[locale]||system32Words.zh,row=document.createElement('div');row.className='settings-row';row.dataset.system32Repair='';
 row.innerHTML=`<div><div class="settings-label">${esc(w.label)}</div><div class="settings-help">${esc(w.help)}</div></div><button type="button" class="button">${esc(w.button)}</button>`;
 const button=row.querySelector('button'),help=row.querySelector('.settings-help');
 const follow=async()=>{
  button.disabled=true;help.textContent=w.busy;
  let now={running:true};
  while(now.running){await wait();if(!row.isConnected)return;now=await api('system32_status').catch(()=>now);}
  button.disabled=false;help.textContent=w.help;
  if(now.damaged)toast(w.failed);else{row.remove();toast(w.done);}
 };
 button.onclick=async()=>{
  if(!await confirm({title:w.title,lead:w.lead,ok:w.go,cancel:w.cancel,esc}))return;
  if(await api('system32_repair',{confirmed:true}).catch(()=>null))await follow();else toast(w.failed);
 };
 after.after(row);if(state.running)void follow();
}
