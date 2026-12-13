// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const causes=[
  ['cancelled',null,'任务已取消','Cancelled','キャンセルしました'],
  ['disk_full',/ENOSPC|EDQUOT|SQLITE_FULL|disk is full|no space left|not enough space on the disk|_SPACE\b|DISK_FULL/i,'磁盘空间不足','Not enough disk space','ディスクの空き容量が不足しています'],
  ['site_blocked',/HOSTED_(ORIGIN|REDIRECT|SITEINDEX|REFUSED)|(?:^|[\s_])(?:HTML|401|403|429)\b|CHALLENGE|CAPTCHA|RATE_LIMIT|DOWNLOAD_LIMIT|AUTH|WEB_REQUIRED|LOGIN|FORBIDDEN|WEB(?:SITE)?_REFUSED|_BLOCKED|_DENIED|_INSECURE|_VAULT/i,'站点要求验证或拒绝访问，请用浏览器打开','Access restricted. Open the site in a browser','サイトがアクセスを制限しています。ブラウザーで開いてください'],
  ['needs_proxy',/PROXY|(?:^|[\s_])451\b/,'请检查代理设置','Check proxy settings','プロキシ設定を確認してください'],
  ['password',/PASSWORD|ENCRYPTED/i,'压缩包需要正确的密码','Enter the correct archive password','正しいパスワードを入力してください'],
  ['volumes_missing',/VOLUMES|missing volume|unexpected end of archive/i,'分卷不完整，请补齐后重试','Missing archive volumes','分割ファイルが不足しています'],
  ['no_exe',/NO_EXE/i,'未识别到游戏程序，请手动选择','Choose the game executable manually','ゲームの実行ファイルを選択してください'],
  ['network',/HOSTED_(CERT|RESPONSE)|(?:^|[\s_])(?:404|416|5\d\d|STALLED|SHORT|NO_ANSWER|NO_RANGE|ABORTED)\b|NETWORK|TIMEOUT|TIMEDOUT|UNREACHABLE|OFFLINE|UNAVAILABLE|ENET|EHOST|ECONN|ENOTFOUND|EAI_AGAIN|UND_ERR|fetch failed|socket hang up/i,'网络连接失败或超时','Network error or timeout','通信エラーまたはタイムアウト'],
  ['corrupt',/CRC|(?:^|[\s_])FORMAT\b|DAMAGED|INVALID_(PDF|COMIC)|PARSE_FAILED|DECODE|_ZIP\b|BAD_ARCHIVE|HASH_MISMATCH|SIZE_MISMATCH|EXTRACT_FAILED|CORRUPT|Z_DATA_ERROR|IMPORT_NPA_ZIP|HOSTED_(SIZE|EMPTY)/i,'文件损坏或格式不受支持','Corrupt or unsupported archive','ファイル破損または未対応形式です'],
  ['seven_zip',/SEVENZIP/,'需要安装 7-Zip','Install 7-Zip','7-Zip が必要です'],
  ['no_content',/(?:^|[\s_])410\b|NOT_FOUND|NOT_FILE|NO_CONTENT|UNCONFIGURED|SOURCE_DISABLED|UNSUPPORTED|FILE_TOO_LARGE|BAD_ID|DOWNLOAD_LINK|EXPIRED/,'来源没有可用内容','No content available','利用できるコンテンツがありません'],
  ['missing',/MISSING|ENOENT/,'文件已移动或不存在','File missing or moved','ファイルが見つかりません'],
  ['unsafe_path',/HOSTED_(PATH|DESTINATION)|EACCES|EPERM|UNSAFE|DIRECTORY_UNAVAILABLE|WRITE_FAILED/,'路径不安全或没有写入权限','Unsafe path or access denied','安全でないパスまたはアクセス拒否'],
  ['changed',/CHANGED|CONFLICT/,'文件已变化，请重新确认','File changed. Review it again','ファイルが変更されました。再確認してください'],
  ['not_japanese',/JP_NO_JAPANESE/,'未检测到日文剧本，未部署','No Japanese script found. Nothing installed','日本語のシナリオが見つかりません'],
  ['engine_mismatch',/JP_ENGINE_MISMATCH/,'引擎不匹配，未部署','Engine mismatch. Nothing installed','エンジンが一致しません'],
  ['release_mismatch',/JP_RELEASE_MISMATCH/,'发行版不匹配，未部署','Release mismatch. Nothing installed','バージョンが一致しません'],
  ['busy',/GAME_RUNNING|JP_BUSY|EBUSY/,'文件正在使用中，请关闭相关程序或等待任务完成','Close the program using the file or wait for the task','ファイルを使用中のアプリを閉じるか、処理の完了をお待ちください'],
  ['incompatible',/JP_|IMPORT_|GAME_RUNNING|ALREADY_IMPORTED/,'游戏正在运行或数据与当前版本不匹配','Game running or incompatible data','ゲーム実行中またはデータが一致しません'],
  ['consent',/CONSENT/,'请先确认第三方站点声明','Confirm the third-party disclaimer first','第三者サイトの注意事項を確認してください'],
  ['limit',/HOSTED_(LIMIT|BUSY)|IMPORT_NPA_LIMIT/,'文件数量或请求次数超限','Too many files or requests','ファイル数またはリクエスト数が上限を超えました'],
  ['unknown',null,'操作失败，请提取日志查看详情','Operation failed. Export logs for details','操作に失敗しました。ログを確認してください']
];
const reasonCodes=Object.freeze(causes.map(([code])=>code));
function chain(e) {
  const errors=[];
  for (let current=e; current && !errors.includes(current) && errors.length<8; current=current.last||current.cause) errors.push(current);
  return errors;
}
function diagnosticText(errors) {
  return errors.flatMap(e=>[e.code,e.status,e.error,e.message,typeof e==='string'?e:'']).filter(Boolean).join(' ');
}
const classify=text=>text && causes.find(([,re])=>re?.test(text))?.[0];
// Shared with book sources. Classify before localizing or logging, without side effects.
function reasonOf(e) {
  const errors=chain(e);
  if (errors.some(x=>x.name==='TimeoutError')) return 'network';
  if (errors.some(x=>x.name==='AbortError'||[x.code,x.message,x.error,x].includes('HOSTED_CANCELLED'))) return 'cancelled';
  // Prefer the underlying OS or transfer code to the wrapper and any file names in its message.
  for (let i=errors.length-1;i>=0;i--) {
    const err=errors[i];
    const leading=/^(?:E[A-Z0-9]+|HOSTED_[A-Z_]+|HTTP_\d{3})\b/.exec(err.message||err.error||err)?.[0];
    const code=classify(err.code)||classify(err.status)||classify(leading);
    if (code) return code;
  }
  const raw=diagnosticText(errors).replace(/"[^"\r\n]*"|'[^'\r\n]*'/g,part=>/[\\/]/.test(part)?'':part);
  const match=classify(raw);
  if (match) return match;
  const failed=Array.isArray(e?.attempts)?e.attempts.filter(a=>a.state==='failed'):[];
  if (failed.some(a=>a.reason==='blocked')) return 'needs_proxy';
  if (failed.some(a=>['server','http','redirect'].includes(a.reason))) return 'network';
  return 'unknown';
}
// A raw error as it may be logged or reported: never the command line, URL, local path, network share, user@host,
// headers or credentials (also Yui's download failures, services/yui.cjs).
function redact(raw) {
  return String(raw??'').replace(/Command failed:[^\r\n]*/gi,'[command]').replace(/[a-z][a-z0-9+.-]*:\/\/\S+|[a-z]:[\\/].*|\\\\\S+|\/\S+|[\w.+-]+@[\w.-]+/gi,'[redacted]')
    .replace(/(?:authorization|password|cookie|token|secret|signature|key)\s*[:=].*/gi,'[redacted]').replace(/[\r\n]/g,' ').slice(0,600);
}
function failure(root,e,privatePaths=[]) {
  const reasonCode=reasonOf(e);
  const [,,zh,en,ja]=causes.find(([code])=>code===reasonCode);
  const errors=chain(e),cause=errors.at(-1),raw=diagnosticText(errors);
  if (reasonCode==='unknown') {
    // Log the underlying diagnostic, never the command line, URL, local path, headers or credentials.
    const safe=privatePaths.filter(Boolean).reduce((text,dir)=>text.replaceAll(dir,'[redacted]'),raw);
    const clean=redact(safe);
    try {
      fs.mkdirSync(path.join(root,'logs'),{recursive:true});
      const file=path.join(root,'logs','game-acquire.log'),line=new Date().toISOString()+' '+clean+'\n';
      if ((fs.statSync(file,{throwIfNoEntry:false})?.size||0)+Buffer.byteLength(line)>256*1024) fs.renameSync(file,file+'.previous');
      fs.appendFileSync(file,line);
    } catch {}
  }
  const diagnostic=[cause?.message,cause?.code].find(x=>/^(?:HOSTED|JP|IMPORT)_[A-Z_]+$/.test(x));
  return {reasonCode,diagnostic,detail:zh,details:{zh,en,ja}};
}
module.exports={reasonCodes,reasonOf,failure,redact};
