// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 下载站资源链到的网盘（2026-12-15：能原生接管的网盘做成原生文件列表 + 下载，只有要登录或验证时才弹窗）。
   站点规则（site-rules.cjs）点出资源的链接后交给这里：
   - files：网盘分享里有哪些文件（名字、大小），游戏库像 shinnku 一样列出来；
   - url：某个文件的直接下载地址，后台会话直接下载（site-browser.cjs fetchFile），不开窗口；
     给不出（夸克要登录账号才能下载）就是 null，调用方在无地址栏的窗口里打开分享页，用户登录后点下载，下载仍由 MeguLit 接管。
   认得的网盘：
   - Cloudreve v3（TouchGal 自己的资源盘 pan.touchgal.net 等）：分享信息、目录、下载地址都是公开接口，访客可下；
   - 夸克网盘：分享的文件列表是公开接口；下载要登录，走窗口；
   - 直链：地址本身就是压缩包或安装程序。
   其他网盘（百度等）返回 null，调用方用窗口打开分享页。所有请求都在后台浏览器会话里、在网盘自己的页面上发出（带它的 cookie 和
   提取码），不另外伪造请求。 */

const FILE = /\.(?:7z|zip|rar|exe|msi|iso|tar|gz|tgz|bz2|xz|zst|lzh|cab)$/i;
const OTHERS = /(?:^|\.)(?:quark\.cn|baidu\.com|123pan\.com|123684\.com|123865\.com|123912\.com|aliyundrive\.com|alipan\.com|lanzou[a-z]?\.com|mega\.nz|1drv\.ms|sharepoint\.com|drive\.google\.com|pixeldrain\.com)$/i;

/* a page script on the share's own page: the share's files, or { error } */
const CLOUDREVE = `async r => {
  const json = async (path, init) => { try { return await (await fetch(path, { credentials: 'include', cache: 'no-store', ...init })).json(); } catch { return null; } };
  const info = await json('/api/v3/share/info/' + r.key + (r.code ? '?password=' + encodeURIComponent(r.code) : ''));
  if (!info || info.code !== 0 || !info.data) return { error: info ? 'LOCKED' : 'FORMAT' };
  if (!info.data.is_dir) return { files: [{ name: String(info.data.source?.name || ''), size: Number(info.data.source?.size) || null, ref: '' }] };
  const files = [];
  const walk = async (dir, depth) => {
    const list = await json('/api/v3/share/list/' + r.key + dir.split('/').map(encodeURIComponent).join('/'));
    for (const item of list?.data?.objects || []) {
      if (files.length >= 500) return;
      if (item.type === 'dir' && depth < 4) await walk(dir + item.name + '/', depth + 1);
      else if (item.type === 'file') files.push({ name: dir.slice(1) + item.name, size: Number(item.size) || null, ref: dir + item.name });
    }
  };
  await walk('/', 0);
  return { files };
}`;
const CLOUDREVE_URL = `async r => {
  try {
    const response = await fetch('/api/v3/share/download/' + r.key + (r.ref ? '?path=' + encodeURIComponent(r.ref) : ''), { method: 'PUT', credentials: 'include', cache: 'no-store' });
    const json = await response.json();
    return json.code === 0 && typeof json.data === 'string' ? { url: new URL(json.data, location.href).href } : { error: 'LINK' };
  } catch { return { error: 'LINK' }; }
}`;
const QUARK = `async r => {
  const api = 'https://drive-h.quark.cn/1/clouddrive/share/sharepage/';
  const call = async (path, init) => { try { return await (await fetch(api + path, { credentials: 'include', cache: 'no-store', ...init })).json(); } catch { return null; } };
  const token = await call('token?pr=ucpro&fr=pc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pwd_id: r.key, passcode: r.code || '' }) });
  const stoken = token?.data?.stoken;
  if (!stoken) return { error: token ? 'LOCKED' : 'FORMAT' };
  const files = [];
  const walk = async (fid, prefix, depth) => {
    for (let page = 1; page <= 10 && files.length < 500; page++) {
      const query = new URLSearchParams({ pr: 'ucpro', fr: 'pc', pwd_id: r.key, stoken, pdir_fid: fid, force: '0', _page: String(page), _size: '100', _sort: 'file_type:asc,file_name:asc' });
      const list = (await call('detail?' + query))?.data?.list || [];
      for (const item of list) {
        if (item.dir && depth < 3) await walk(item.fid, prefix + item.file_name + '/', depth + 1);
        else if (!item.dir) files.push({ name: prefix + item.file_name, size: Number(item.size) || null, ref: item.fid });
      }
      if (list.length < 100) return;
    }
  };
  await walk('0', '', 0);
  return { files };
}`;

const script = (fn, values) => `(${fn})(${JSON.stringify(values)})`;
const shareKey = url => /^\/s\/([A-Za-z0-9_-]{4,40})\/?$/.exec(url.pathname)?.[1] || '';
const base = name => { try { return decodeURIComponent(name); } catch { return name; } };

const drives = [
  { id: 'direct', match: url => FILE.test(url.pathname),
    files: async (browser, url) => [{ name: base(url.pathname.split('/').pop()), size: null, ref: '' }],
    url: async (browser, url) => url.href },
  { id: 'quark', match: url => url.hostname === 'pan.quark.cn' && Boolean(shareKey(url)),
    async files(browser, url, code, signal) {
      const result = await browser.read(url.origin + url.pathname, script(QUARK, { key: shareKey(url), code }), signal);
      if (!result?.files) throw Error('DRIVE_' + (result?.error || 'FORMAT'));
      return result.files;
    },
    url: async () => null },
  /* any other /s/<key> share that answers the Cloudreve v3 share API (TouchGal 资源盘 and other sites running Cloudreve) */
  { id: 'cloudreve', match: url => Boolean(shareKey(url)) && !OTHERS.test(url.hostname),
    async files(browser, url, code, signal) {
      const result = await browser.read(url.origin + url.pathname, script(CLOUDREVE, { key: shareKey(url), code }), signal);
      if (!result?.files) throw Error('DRIVE_' + (result?.error || 'FORMAT'));
      return result.files;
    },
    async url(browser, url, code, file, signal) {
      await this.files(browser, url, code, signal);
      const result = await browser.read(url.origin + url.pathname, script(CLOUDREVE_URL, { key: shareKey(url), ref: file.ref }), signal);
      return result?.url || null;
    } },
];

/* the drive a link goes to, or null (the caller opens the share page in the window) */
function driveOf(href) {
  let url;
  try { url = new URL(href); } catch { return null; }
  /* a site's own jump page (/redirect?url=…) goes on to the share */
  for (const name of ['url', 'target', 'link']) {
    const inner = url.searchParams.get(name);
    if (inner && /^https?:\/\//i.test(inner)) { try { url = new URL(inner); break; } catch { /* not a link */ } }
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const drive = drives.find(entry => entry.match(url));
  return drive ? { id: drive.id, href: url.href, files: (browser, code, signal) => drive.files(browser, url, code, signal),
    url: (browser, code, file, signal) => drive.url(browser, url, code, file, signal) } : null;
}

module.exports = { driveOf, FILE };
