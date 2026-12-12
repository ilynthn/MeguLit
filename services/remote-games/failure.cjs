// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const causes=[
  ['cancelled',/ABORT|CANCEL/i,'任务已取消','Cancelled','キャンセルしました'],
  ['disk_full',/ENOSPC|HOSTED_SPACE|DISK_FULL/i,'磁盘空间不足','Not enough disk space','ディスクの空き容量が不足しています'],
  ['site_blocked',/HOSTED_(AUTH|ORIGIN|REDIRECT|SITEINDEX)|\b(401|403|429)\b|captcha/i,'站点要求验证或拒绝访问，请用浏览器打开','Access restricted. Open the site in a browser','サイトがアクセスを制限しています。ブラウザーで開いてください'],
  ['password',/PASSWORD|ENCRYPTED/i,'压缩包需要正确的密码','Enter the correct archive password','正しいパスワードを入力してください'],
  ['volumes_missing',/VOLUMES|missing volume|unexpected end of archive/i,'分卷不完整，请补齐后重试','Missing archive volumes','分割ファイルが不足しています'],
  ['no_exe',/NO_EXE/i,'未识别到游戏程序，请手动选择','Choose the game executable manually','ゲームの実行ファイルを選択してください'],
  ['network',/HOSTED_(NETWORK|CERT|RESPONSE)|TIMEOUT|TIMEDOUT|ECONN|ENOTFOUND|EAI_AGAIN|fetch failed|socket hang up/i,'网络连接失败或超时','Network error or timeout','通信エラーまたはタイムアウト'],
  ['corrupt',/CRC|FORMAT|HASH_MISMATCH|SIZE_MISMATCH|EXTRACT_FAILED|CORRUPT|Z_DATA_ERROR|IMPORT_NPA_ZIP|HOSTED_(SIZE|EMPTY)/i,'文件损坏或格式不受支持','Corrupt or unsupported archive','ファイル破損または未対応形式です'],
  ['seven_zip',/SEVENZIP/,'需要安装 7-Zip','Install 7-Zip','7-Zip が必要です'],
  ['missing',/MISSING|ENOENT/,'文件已移动或不存在','File missing or moved','ファイルが見つかりません'],
  ['unsafe_path',/HOSTED_(PATH|DESTINATION)|EACCES|EPERM|UNSAFE/,'路径不安全或没有写入权限','Unsafe path or access denied','安全でないパスまたはアクセス拒否'],
  ['changed',/CHANGED|CONFLICT/,'文件已变化，请重新确认','File changed. Review it again','ファイルが変更されました。再確認してください'],
  ['not_japanese',/JP_NO_JAPANESE/,'未检测到日文剧本，未部署','No Japanese script found. Nothing installed','日本語のシナリオが見つかりません'],
  ['engine_mismatch',/JP_ENGINE_MISMATCH/,'引擎不匹配，未部署','Engine mismatch. Nothing installed','エンジンが一致しません'],
  ['release_mismatch',/JP_RELEASE_MISMATCH/,'发行版不匹配，未部署','Release mismatch. Nothing installed','バージョンが一致しません'],
  ['busy',/GAME_RUNNING|JP_BUSY/,'请先关闭游戏或等待当前任务完成','Close the game or wait for the current task','ゲームを終了するか処理の完了をお待ちください'],
  ['incompatible',/JP_|IMPORT_|GAME_RUNNING|ALREADY_IMPORTED/,'游戏正在运行或数据与当前版本不匹配','Game running or incompatible data','ゲーム実行中またはデータが一致しません'],
  ['consent',/CONSENT/,'请先确认第三方站点声明','Confirm the third-party disclaimer first','第三者サイトの注意事項を確認してください'],
  ['limit',/HOSTED_LIMIT|IMPORT_NPA_LIMIT/,'文件数量或请求次数超限','Too many files or requests','ファイル数またはリクエスト数が上限を超えました'],
  ['unknown',/./s,'操作失败，请提取日志查看详情','Operation failed. Export logs for details','操作に失敗しました。ログを確認してください']
];
function failure(root,e) {
  const cause=e?.last||e?.cause||e;
  const raw=[cause?.code,cause?.message,e?.code,e?.message].join(' ');
  const [reasonCode,,zh,en,ja]=causes.find(([,re])=>re.test(raw));
  if (reasonCode==='unknown') {
    // Log the underlying diagnostic, never the command line, URL, local path, headers or credentials.
    const clean=raw.replace(/Command failed:[^\r\n]*/gi,'[command]').replace(/https?:\/\/\S+|[a-z]:[\\/].*|\\\\\S+|\/\S+|[\w.+-]+@[\w.-]+/gi,'[redacted]')
      .replace(/(?:authorization|password|cookie|token|secret|signature|key)\s*[:=].*/gi,'[redacted]').replace(/[\r\n]/g,' ').slice(0,600);
    try {
      fs.mkdirSync(path.join(root,'logs'),{recursive:true});
      fs.appendFileSync(path.join(root,'logs','game-acquire.log'),new Date().toISOString()+' '+clean+'\n');
    } catch {}
  }
  const diagnostic=[cause?.message,cause?.code].find(x=>/^(?:HOSTED|JP|IMPORT)_[A-Z_]+$/.test(x));
  return {reasonCode,diagnostic,detail:zh,details:{zh,en,ja}};
}
module.exports={failure};
