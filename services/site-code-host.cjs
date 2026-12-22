// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本机签名组件（site-code.cjs）能用的宿主接口。组件代码只经这里拿应用的能力，不 require 仓库里的模块：
   接口按版本号固定，组件在 manifest.api 里写它要的版本，应用没有这个版本就整包不用。
   改动规则：已发布版本里的名字和参数含义不改不删；要加能力或改含义就加一个新版本，旧版本照旧给。

   版本 1：
     text.searchKey(s) / text.simplify(s)           书名比对用的归一化（search-titles.cjs、forms.cjs）
     text.html.{attr,text,inner,meta}              取 HTML 里的属性、纯文字、内层、meta（webnovel/html.cjs）
     text.coreTitle(s) / text.rankWorks(work, list) 作品配对打分（webnovel/match.cjs）
     files.zip(files, date)                        打包成 zip（同一组文件同一时间戳得到同样的字节）
     files.imageExt(bytes)                         按内容认图片格式，返回 '.jpg' 一类
     books.source(id)                              作品来源清单里这个 id 的条目（source-config.cjs），没有为 null
     books.client(site, ctx)                       书架取数用的限速、带缓存的 GET：get(url, 'json'|'text'|'image'|'gzip')
     books.pages(site, ctx, action, { settle })    后台浏览器读页面：action(read)，read(route, fn, { reader, entry })
     books.filter(rows, query, page, anchor)       书目按书名过滤和分页
     webnovel.sources(root, web)                   网文抓取器和日文原文来源：{ fetcher, syosetu, proxy }
     webnovel.enabled(root, id)                    网文来源开关
     webnovel.ncodeOf(value)                       日文原文的作品号
     webnovel.createFetcher(options)               另开一个抓取器（自定义缓存目录和取页方式）
     remote.{error,refusal,entry,remotePath,relativeURL}  游戏库连接的错误码和路径工具（remote-connections.cjs、paths.cjs）
     remote.onSite(base, route)    按条目地址解析清单给的路径并核对仍在同一 origin，越出去抛 HOSTED_ADDRESS（paths.cjs）；
                                   拼请求地址一律经它，不自己拼字符串
     remote.under(url, address)    链接（URL 对象）是否在下载地址的同一 origin、同一目录下（paths.cjs）；核对链接一律经它，不比字符串
     remote.browserFields   只有 driver 为 browser 的入口才用的清单字段（site-index.cjs），读取器的 fields.unused 用它
   组件交回的读取器格式见 site-code.cjs。 */
const VERSIONS = [1];

function v1() {
  // everything is required on first use: a pack is activated while source-config.cjs is still loading
  const html = name => (...args) => require('./novel/webnovel/html.cjs')[name](...args);
  const match = name => (...args) => require('./novel/webnovel/match.cjs')[name](...args);
  const remote = name => (...args) => require('./remote-connections.cjs')[name](...args);
  const paths = name => (...args) => require('./remote-games/paths.cjs')[name](...args);
  return {
    api: 1,
    text: {
      searchKey: value => require('./novel/search-titles.cjs').searchKey(value),
      simplify: value => require('./novel/forms.cjs').simplify(value),
      html: { attr: html('attr'), text: html('text'), inner: html('inner'), meta: html('meta') },
      coreTitle: match('coreTitle'),
      rankWorks: match('rankWorks'),
    },
    files: {
      zip: (files, date) => require('./diagnostics.cjs').zip(files, date),
      imageExt: bytes => require('./novel/library.cjs').imageExt(bytes),
    },
    books: {
      source: id => require('./source-config.cjs').current.books.find(row => row.id === id) || null,
      client: (site, ctx) => require('./novel/source/preset-catalog.cjs').client(site, ctx),
      pages: (site, ctx, action, options) => require('./novel/source/preset-pages.cjs').withPages(site, ctx, action, options),
      filter: (rows, query, page, anchor) => require('./novel/source/book-archives.cjs').filter(rows, query, page, anchor),
    },
    webnovel: {
      sources: (root, web) => {
        const { fetcher, syosetu, proxy } = require('./novel/webnovel/index.cjs').sources(root, web);
        return { fetcher, syosetu, proxy };
      },
      enabled: (root, id) => require('./novel/webnovel/index.cjs').readSettings(root).enabled[id] === true,
      ncodeOf: value => require('./novel/webnovel/syosetu.cjs').ncodeOf(value),
      createFetcher: options => require('./novel/webnovel/fetch.cjs').createFetcher(options),
    },
    remote: { error: remote('error'), refusal: remote('refusal'), entry: paths('entry'), remotePath: paths('remotePath'), relativeURL: paths('relativeURL'), onSite: paths('onSite'), under: paths('under'),
      browserFields: [...require('./remote-games/site-index.cjs').BROWSER] },
  };
}

const deepFreeze = value => {
  if (value && typeof value === 'object') { for (const v of Object.values(value)) deepFreeze(v); Object.freeze(value); }
  return value;
};
/* the interface of one version, frozen: a pack cannot change what another pack (or the app) sees */
function create(version) {
  if (version === 1) return deepFreeze(v1());
  throw Error('SITE_CODE_API');
}

module.exports = { VERSIONS, create };
