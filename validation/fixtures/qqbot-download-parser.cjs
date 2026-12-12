// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A JavaScript copy of the QQ bot's download-failure reader (qqbot-v2 tools-local/issue-evidence.py: scrub, failures and the
   file filter of process), kept as close to the Python as the two languages allow, so validation can check that MeguLit's log
   package says reasonCode / siteId / stage / rawError where the bot looks for them. When the bot's reader changes, change
   this copy with it. */
const CONTACT = /[\w.+%-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\+?\d[ ()-]*){5,}\d|(?<!\d)\d{5}(?!\d)/g;
const PATH = /(?:[A-Za-z]:[\\/]|\\\\|file:\/+|\/(?:home|Users|mnt|tmp|var|private|data)\/)[^\r\n,，;；"<>]+/gi;
const SECRET = /https?:\/\/\S+|(?:bearer|authorization|api[_-]?key|token|password|cookie|用户名|username|user_id|nickname|群名片|QQ号)\s*[:= ]\s*[^,;\r\n]+|(?:sk-|ghp_|github_pat_)[A-Za-z0-9_-]+|[A-Za-z0-9+/=_-]{32,}/gi;
function scrub(value, names = []) {
  value = String(value).normalize('NFKC');
  const found = [...value.matchAll(/(?:[a-z]:[\\/]users[\\/]|\/(?:users|home)\/)([^\\/\s]+)/gi)].map(m => m[1]);
  for (const name of [...names, ...found]) if (name) value = value.split(name).join('[已隐藏]');
  value = value.replace(/(?:[A-Z]:[\\/]|\\\\|\/(?:home|Users|mnt|data|var|tmp)\/)[^\r\n,，;；"<>]+/gi, '[路径]');
  value = value.replace(/(["']?(?:password|authorization|api[_-]?key|token|cookie|username|user_id|nickname|群名片|用户名|QQ号)["']?\s*[:=]\s*)("[^"]*"|[^,;\s}]+)/gi, '$1[已隐藏]');
  value = value.replace(/-----BEGIN [^-\r\n]+-----[\s\S]*?-----END [^-\r\n]+-----/g, '[已隐藏]');
  return value.replace(PATH, '[路径]').replace(SECRET, '[已隐藏]').replace(CONTACT, '[号码]').replaceAll('\x00', '');
}
const DOWNLOAD = /download|remote[-_ ]?games?|HOSTED_|下载/i;
const FIELDS = /(?<!\w)(reasonCode|errorCode|reason|code|siteId|site|host|phase|stage|rawError|error|原因码|站点|阶段|原始错误)["']?\s*[:=：]\s*(?:"([^"]*)"|([^,，;\s}]+))/gi;
const isPlain = v => (typeof v === 'string' || (typeof v === 'number' && Number.isInteger(v)));
function failures(name, content, names = []) {
  const found = [];
  function visit(value, context = false, depth = 0) {
    if (depth > 12) return;
    if (Array.isArray(value)) { for (const child of value.slice(-500)) visit(child, context, depth + 1); return; }
    if (!value || typeof value !== 'object') return;
    const fields = {};
    for (const [key, v] of Object.entries(value)) if (isPlain(v)) fields[key.toLowerCase().replaceAll('_', '')] = String(v);
    const get = (...keys) => { for (const k of keys) if (fields[k]) return fields[k]; return ''; };
    const nested = value.error;
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      for (const key of ['reasonCode', 'code', 'rawError', 'message']) if (typeof nested[key] === 'string') { const k = key === 'message' ? 'rawerror' : key.toLowerCase(); if (!(k in fields)) fields[k] = nested[key]; }
    }
    const code = get('reasoncode', 'failurecode', 'errorcode', 'reason', 'code', '原因码');
    const stage = get('failedstage', 'failedphase', 'stage', 'phase', '阶段');
    const raw = get('rawerror', 'originalerror', 'error', '原始错误');
    context = context || DOWNLOAD.test([get('type', 'event', 'kind'), code, get('module', 'source')].join(' '));
    if ((context || (stage && get('site', 'siteid') && get('reasoncode', 'rawerror'))) && (code || raw)) {
      if (!['done', 'success', 'cancelled', 'paused', 'running'].includes(get('status', 'state').toLowerCase())) {
        let site = get('siteid', 'site', 'host', '站点');
        if (site.includes('://')) { try { site = new URL(site).hostname || ''; } catch { site = ''; } }
        const clean = (v, limit) => scrub(v.slice(0, 2048), names).replaceAll('\r', ' ').replaceAll('\n', ' ').slice(0, limit);
        let at = get('time', 'at', 'timestamp', 'updatedat');
        if (/^(?:\d{10}|\d{13})$/.test(at)) at = new Date(Number(at.slice(0, 10)) * 1000).toISOString();
        else if (!/^\d{4}-\d\d-\d\d[T ][\d:.+Z-]+$/.test(at)) at = '';
        found.push({ code: clean(code, 80), site: clean(site, 100), stage: clean(stage, 60), error: clean(raw, 400), time: at.slice(0, 40) });
        found.splice(0, Math.max(0, found.length - 20));
      }
    }
    for (const [k, v] of Object.entries(value)) if (k !== 'error' && v && typeof v === 'object') visit(v, context || DOWNLOAD.test(k), depth + 1);
  }
  const context = DOWNLOAD.test(name);
  if (!context && !DOWNLOAD.test(content) && !content.includes('reasonCode')) return [];
  if (content.length < 4 * 1024 ** 2) { try { visit(JSON.parse(content), context); return found; } catch { /* the lines below */ } }
  for (const line of content.split(/\r?\n/)) {
    if (line.length > 262144 || (!context && !DOWNLOAD.test(line) && !line.includes('reasonCode'))) continue;
    const at = line.indexOf('{');
    try { if (at < 0) throw Error('no json'); visit(JSON.parse(line.slice(at)), context || DOWNLOAD.test(line.slice(0, at))); }
    catch { const fields = {}; for (const m of line.matchAll(FIELDS)) fields[m[1]] = m[2] ?? m[3]; visit(fields, context || DOWNLOAD.test(line)); }
  }
  return found;
}
/* the bot reads only text entries: .txt .log .jsonl .ndjson .json (and rotated .N) */
const readable = name => /^.+\.(?:txt|log|jsonl|ndjson|json)(?:\.\d+)?$/i.test(String(name).replace(/\\/g, '/').split('/').pop());
/* every entry of a zip (diagnostics.cjs zipEntries + inflate) through the reader, the way process() does with download:true */
function readPackage(entries, names = []) {
  const downloads = [];
  for (const { name, text } of entries) {
    if (!readable(name)) continue;
    downloads.push(...failures(String(name).replace(/\\/g, '/').split('/').pop(), text, names));
    downloads.splice(0, Math.max(0, downloads.length - 40));
  }
  return downloads;
}
module.exports = { failures, scrub, readPackage, readable };
