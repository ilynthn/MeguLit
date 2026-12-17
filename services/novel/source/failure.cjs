// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// error 仍供旧入口显示具体文案，reason 和下载面板共用。不要把原始异常传给页面或写入下载队列。
function reasonOf(error, runtime) {
  const code = String(error?.error || error?.message || error || '');
  const diagnostic = [error?.code, error?.cause?.code, code].filter(Boolean).join(' ');
  const attempts = (error?.attempts || []).filter(item => item.state === 'failed');
  if (/ENOSPC|EDQUOT|SQLITE_FULL|disk is full|no space left|DISK_FULL|_SPACE\b/i.test(diagnostic)) return 'disk_full';
  /* 本机文件的问题先认出来：太大（含本地压缩包解太久）和路径读不了都不是网络问题 */
  if (/^NOVEL_FILE_TOO_LARGE$|^IMPORT_EXTRACT_TIMEOUT$/.test(code)) return 'too_large';
  if (/^IMPORT_ARCHIVE_PATH$/.test(code)) return 'file_path';
  if (code === 'NOVEL_DOWNLOAD_INTERRUPTED') return 'network';
  if (/^NOVEL_(TEXT_QUALITY|VOLUME_INCOMPLETE)$/.test(code)) return 'corrupt';
  if (/CHALLENGE|CAPTCHA|RATE_LIMIT|DOWNLOAD_LIMIT|AUTH|WEB_REQUIRED|LOGIN|FORBIDDEN|_HTTP_429|_HTTP_401|_HTTP_5\d\d/.test(code)) return 'site_blocked';
  if (/PROXY|_HTTP_(403|451)/.test(code) || attempts.some(a => a.reason === 'blocked')) return 'needs_proxy';
  if (attempts.some(a => ['server', 'http', 'redirect'].includes(a.reason))) return 'site_blocked';
  if (/DIRECTORY_UNAVAILABLE|WRITE_FAILED|EACCES|EPERM/.test(diagnostic)) return logUnknown(error, runtime, code);
  if (/UNREACHABLE|NETWORK|TIMEOUT|OFFLINE|UNAVAILABLE|EAI_AGAIN|ENET|EHOST|ECONN|ENOTFOUND|ETIMEDOUT|UND_ERR|fetch failed|aborted/i.test(diagnostic)) return 'network';
  if (/NOT_FOUND|NOT_FILE|EMPTY|MISSING|EXPIRED|NO_CONTENT|ENOENT|UNCONFIGURED|SOURCE_DISABLED|UNSUPPORTED|_LIBRARY|_SIZE|BAD_ID|DOWNLOAD_LINK/.test(diagnostic)) return 'no_content';
  if (/DAMAGED|INVALID_(PDF|COMIC)|PARSE_FAILED|FORMAT|EXTRACT_FAILED|DECODE|_ZIP|BAD_ARCHIVE|CRC/.test(code)) return 'corrupt';
  if (/RESPONSE|WEB(SITE)?_REFUSED|_BLOCKED|_DENIED|_INSECURE|_CERT|_REDIRECT|_VAULT/.test(code)) return 'site_blocked';
  return logUnknown(error, runtime, code);
}

function logUnknown(error, runtime, code) {
  // 未识别的异常仅记录原始错误标识、异常类型和系统调用，不记录自由文本中的文件名、请求参数或凭据。
  const tokens = [error?.name, error?.code, error?.syscall, code].filter(value => /^(?:[A-Z][A-Z0-9_]{1,79}|[A-Za-z]+Error|open|read|write|stat|mkdir)$/.test(value));
  const line = '[novel] unknown ' + (tokens.join(' ') || 'unclassified error');
  try {
    if (runtime?.log) runtime.log(line);
    else if (runtime?.root) {
      const fs = require('node:fs'), path = require('node:path');
      const file = path.join(runtime.root, 'logs', 'novel-errors.log');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (fs.statSync(file, { throwIfNoEntry: false })?.size > 256 * 1024) fs.renameSync(file, file + '.previous');
      fs.appendFileSync(file, new Date().toISOString() + ' ' + line + '\n');
    }
  } catch {}
  return 'unknown';
}

module.exports = { reasonOf };
