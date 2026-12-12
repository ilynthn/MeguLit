// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 (#2177 review) the scrub rules that need nothing from this PC, in one place for the app and the relay:
   services/diagnostics.cjs scrub() (log packages, Yui records, the feedback window's note) runs them around its own rules for
   this PC's user name and profile folder, and the relay (relay/src/feedback.js) runs scrubText() on what the megulit.com and
   in-app feedback forms send, before anything becomes a GitHub issue. */

/* an account in a URL (smb://bob:pw@host, https://alice:pw@host): before the e-mail rule, which would leave the user name */
const USERINFO=/\b([a-z][a-z0-9+.-]*:\/\/)[^\s\/@"'<>]+@/gi;
const userinfo=text=>String(text??'').replace(USERINFO,'$1<user>@');
/* e-mail addresses, never a file name such as HQ@game.exe */
const emails=text=>String(text??'').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?!(?:exe|dll|dat|bin|ypf|xp3|int|arc|pak|pck|ain|asm|sys)\b)[A-Za-z]{2,}\b/g,'<email>');
/* any C:\Users\<name> (any slash style, JSON-escaped too) → C:\Users\<user>; Public / Default / All Users stay */
const usersPath=text=>String(text??'').replace(/([A-Za-z]:(?:\\{1,2}|\/)(?:Users|Documents and Settings)(?:\\{1,2}|\/))(?!Public\b|Default\b|All Users\b)[^\\/"'\r\n<>|:*?]+/gi,'$1<user>');
/* QQ numbers only next to the words that name one (QQ / QQ号 / 企鹅 / uin), never a bare number, so pids, codes and timings stay;
   tokens by their well-known prefixes, after an auth header, or as the value of a token / secret / password / cookie field or URL
   parameter; network shares; netdisk passcodes */
/* Every rule stays inside one line ([ \t], never \s, around a separator): the feedback window scrubs the reason, the game and
   Yui's line one by one for its preview, and the relay scrubs the joined note again; a rule reaching over a line break would eat
   the next part there and the issue would differ from the preview. Running the rules twice changes nothing.
   A value that is a placeholder word (token: expired, cookie: none) or not plain ASCII (password: 不对) is no secret and stays. */
const PLAIN='(?!(?:expired|none|null|undefined|missing|invalid|true|false)(?![^\\s"\'&,;}<>#]))(?![^\\s"\'&,;}<>#]*[^\\x00-\\x7f])';
const QUERY=new RegExp('([?&](?:pwd|passwd|pass|key|session|sessionid|session_id|sid|uid|access_key|accesskey|passcode|sign)=)'+PLAIN+'[^&#\\s"\'<>]+','gi');
const FIELD=new RegExp('((?:^|[^A-Za-z0-9])(?:access_token|refresh_token|id_token|token|api[_-]?key|apikey|secret|client_secret|password|passwd|cookie|sig|signature)["\']?[ \\t]*[:=][ \\t]*["\']?)'+PLAIN+'[^\\s"\'&,;}<>]+','gi');
function scrubSecrets(text){
 return userinfo(text)
  /* a network share (\\NAS-HOME\share\…, \\192.168.1.5\games, 路径：\\NAS\…, 游戏在\\NAS\…), also JSON-escaped: anywhere but right
     after \ : % > or an ASCII letter or digit, so never the \\ inside C:\\Users\\…, %USERPROFILE%\\… or <user>\\… */
  .replace(/(?<![\\:%>A-Za-z0-9])(?:\\\\){1,2}[A-Za-z0-9._$-]+(?:\\{1,2}[^\s"'<>|\\]+)*/g,'<unc>')
  /* query parameters that carry a password, a key, a session or a signature (网盘提取码 ?pwd=…, AList ?sign=…) */
  .replace(QUERY,'$1<secret>')
  /* 提取码 abcd / 访问码：abcd / 解压密码=abcd: a label, then the code */
  .replace(/((?:提取码|访问码|提取密码|解压密码|密码|pwd|passcode)[ \t]*(?:[:：=]|[ \t])[ \t]*)[A-Za-z0-9]{2,32}(?![A-Za-z0-9])/gi,'$1<secret>')
  .replace(/((?:QQ|ＱＱ|企鹅|扣扣)[ \t]*(?:号码?|账号|number|no\.?|id)?[ \t]*[:：=#]?[ \t]*)[1-9]\d{4,11}(?!\d)/gi,'$1<qq>')
  .replace(/(\buin[ \t]*[=:][ \t]*)[1-9]\d{4,11}(?!\d)/gi,'$1<qq>')
  .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,})/g,'<token>')
  .replace(/(\b(?:authorization|proxy-authorization)\b["']?[ \t]*[:=][ \t]*["']?(?:bearer|basic|token)?[ \t]*)[A-Za-z0-9._~+/=-]{8,}/gi,'$1<token>')
  .replace(/(\bbearer[ \t]+)[A-Za-z0-9._~+/=-]{12,}/gi,'$1<token>')
  .replace(FIELD,'$1<secret>');
}
/* text from someone else's PC (a feedback form): every rule above, without this PC's user name or profile folder */
const scrubText=text=>scrubSecrets(usersPath(emails(userinfo(text))));
module.exports={userinfo,emails,usersPath,scrubSecrets,scrubText};
