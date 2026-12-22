// SPDX-License-Identifier: GPL-3.0-or-later
export function renderBackup({target,api,invoke,locale,esc,toast,onSaved}){
 const t={zh:{title:'数据与备份',hint:'备份包含库、单词、阅读记录、自定义设置和图片；已保存的 API 密钥保持加密状态',export:'导出完整备份',import:'导入备份',confirm:'确认恢复备份',cancel:'取消',replace:'导入会替换当前数据和设置，现有数据会先保存到恢复检查点，阅读窗口需要重新打开',done:'备份已导出',restored:'数据已恢复',refreshFailed:'数据已恢复，请重新打开窗口刷新设置',failed:'操作失败，请检查备份文件或稍后重试',games:'游戏',words:'单词',sessions:'阅读记录'},en:{title:'Data and backup',hint:'Includes games, words, reading history, custom settings and pictures. Saved API keys remain encrypted',export:'Export full backup',import:'Import backup',confirm:'Restore this backup',cancel:'Cancel',replace:'This replaces current data and settings. Existing data is saved to a rollback checkpoint first. Reopen the reading window afterward',done:'Backup exported',restored:'Data restored',refreshFailed:'Data restored. Reopen the window to refresh settings',failed:'Operation failed. Check the backup file or try again later',games:'games',words:'words',sessions:'sessions'},ja:{title:'データ・バックアップ',hint:'ゲーム、単語、読書履歴、カスタム設定と画像を保存します。API キーは暗号化されたままです',export:'完全バックアップを書き出す',import:'バックアップを読み込む',confirm:'このバックアップを復元',cancel:'キャンセル',replace:'現在のデータと設定を置き換えます。既存データは先に復元用チェックポイントへ保存されます。読書ウィンドウを開き直してください',done:'バックアップを書き出しました',restored:'データを復元しました',refreshFailed:'データを復元しました。ウィンドウを開き直して設定を更新してください',failed:'操作に失敗しました。バックアップを確認するか、時間をおいてお試しください',games:'ゲーム',words:'単語',sessions:'読書記録'}}[locale];
 target.innerHTML=`<section class="panel"><h2>${t.title}</h2><p class="settings-help">${t.hint}</p><div class="review-controls"><button class="primary" data-export>${t.export}</button><button class="secondary" data-import>${t.import}</button></div><p class="settings-help" data-result></p></section>`;
 const busy=value=>target.querySelectorAll('button').forEach(button=>button.disabled=value);
 target.querySelector('[data-export]').onclick=async()=>{busy(true);try{const path=await invoke('pick_backup',{save:true});if(path){const result=await api('backup_export',{path});target.querySelector('[data-result]').textContent=result.path;toast(t.done);}}catch{toast(t.failed);}finally{busy(false);}};
 target.querySelector('[data-import]').onclick=async()=>{busy(true);try{const path=await invoke('pick_backup',{save:false});if(!path)return;const preview=await api('backup_preview',{path}),dialog=document.createElement('dialog');dialog.innerHTML=`<h2>${t.confirm}</h2><p>${t.replace}</p><p>${esc(preview.counts.games)} ${t.games} · ${esc(preview.counts.words)} ${t.words} · ${esc(preview.counts.sessions)} ${t.sessions}</p><div class="dialog-actions"><button class="secondary" data-cancel>${t.cancel}</button><button class="primary" data-restore>${t.confirm}</button></div>`;
  document.body.append(dialog);
  const cancel=dialog.querySelector('[data-cancel]'),restore=dialog.querySelector('[data-restore]');
  dialog.onclose=()=>dialog.remove();
  cancel.onclick=async()=>{
   restore.disabled=cancel.disabled=true;
   try{await api('backup_discard',{id:preview.id});dialog.close();}
   catch{cancel.disabled=false;toast(t.failed);}
  };
  dialog.oncancel=event=>{event.preventDefault();cancel.click();};
  restore.onclick=async()=>{
   restore.disabled=cancel.disabled=true;
   let result;
   try{result=await api('backup_apply',{id:preview.id});}
   catch{restore.disabled=cancel.disabled=false;toast(t.failed);return;}
   dialog.close();
   target.querySelector('[data-result]').textContent=result.rollback;
   try{await onSaved();toast(t.restored);}catch{toast(t.refreshFailed);}
  };
  dialog.showModal();
 }catch{toast(t.failed);}finally{busy(false);}};
}
