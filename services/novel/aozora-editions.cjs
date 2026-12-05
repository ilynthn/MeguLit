// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { readEpub } = require('./parse-epub.cjs');

// Aozora's cards identify the print source by title, publisher and date. The two ISBNs
// and cover paths are from the publisher's corresponding /product/<ISBN>/ pages.
// Keep the printed book's identity distinct from the ISBN of the imported EPUB.
const editions = [
  { title:'吾輩は猫である', author:'夏目漱石', card:'/cards/000148/card789.html', text:'/cards/000148/files/789_14547.html',
    isbn:'9784480021618', credit:'夏目漱石『夏目漱石全集 1』筑摩書房（ちくま文庫）' },
  { title:'銀河鉄道の夜', author:'宮澤賢治', card:'/cards/000081/card48222.html', text:'/cards/000081/files/48222_59645.html',
    isbn:'9784480728319', credit:'宮澤賢治『【新】校本宮澤賢治全集 第十一巻 童話Ⅳ 本文篇』筑摩書房' }
].map(edition => ({ ...edition, image:`https://www.chikumashobo.co.jp/docs/images/book/large/${edition.isbn}.jpg` }));

const key = value => String(value || '').normalize('NFKC').replace(/\s+/gu,'').replaceAll('沢','澤');
const candidate = book => editions.find(edition => key(book.title) === key(edition.title) && key(book.author) === key(edition.author) &&
  (!book.isbn || book.isbn === edition.isbn));

async function sourceEdition(book) {
  const edition = candidate(book);
  if (!edition) return null;
  let metadata;
  try { metadata = await readEpub(book.local_path, { sourcesOnly:true }); }
  catch { return null; }
  if (metadata.language && !/^(?:ja|jpn)(?:-|$)/i.test(metadata.language)) return null;
  for (const source of metadata.sources) {
    let url;
    try { url = new URL(source); } catch { continue; }
    if (/^https?:$/.test(url.protocol) && ['www.aozora.gr.jp','aozora.gr.jp'].includes(url.hostname) &&
        !url.port && !url.username && !url.password && [edition.card,edition.text].includes(url.pathname)) return edition;
  }
  return null;
}

// The download path and all redirects must resolve to a verified publisher image.
const imageUrl = value => editions.find(edition => edition.image === String(value))?.image || '';
module.exports = { candidate, sourceEdition, imageUrl };
