// SPDX-License-Identifier: GPL-3.0-or-later
/* 正版商店（维护者 2026-12-25）：库的搜索框输入作品名时，官方商店的结果也一起列出来。services/official-stores.cjs 去问商店、
   按成人内容开关筛、只留可信的字段；这里只负责每家同时问、一到就交出去，和三种语言的文字。卡片用在线结果同一套
   （remote-aggregate.js siteResults），放在 library-online.js 的「正版商店」一段里；点一条用系统浏览器打开商店自己的作品页。 */
import { registerSearchProvider } from './search-all.js';

const WORDS = {
  zh:{ title:'正版商店', credit:'来自各商店公开的搜索，只发送搜索词和所在地区。点开会在浏览器里打开商店的页面。', free:'免费', hint:store => `在浏览器里打开 ${store} 的商店页`, link:(store, query) => `在 ${store} 里搜「${query}」`,
    opened:store => `已在浏览器里打开 ${store}`, openFailed:'没能打开浏览器，请再试一次',
    errors:{ NETWORK:'连不上', TIMEOUT:'等了太久没有回应', BLOCKED:'商店暂时不接受搜索，过一会儿再试', MOVED:'商店要求先在网页上确认，这里没有继续', RESPONSE:'商店的回应读不懂，可能改版了' } },
  en:{ title:'Official stores', credit:'From each store’s public search; only your search words and region are sent. Clicking a result opens the store’s page in your browser.', free:'Free', hint:store => `Open the ${store} store page in your browser`, link:(store, query) => `Search ${store} for “${query}”`,
    opened:store => `Opened ${store} in your browser`, openFailed:'Could not open the browser. Try again',
    errors:{ NETWORK:'no connection', TIMEOUT:'no answer in time', BLOCKED:'the store is not accepting searches right now, try again later', MOVED:'the store asks for a confirmation on its website first, so the search stopped here', RESPONSE:'the answer could not be read; the site may have changed' } },
  ja:{ title:'公式ストア', credit:'各ストアの公開検索の結果です。送るのは検索語と地域だけです。クリックするとブラウザでストアのページを開きます。', free:'無料', hint:store => `ブラウザで ${store} のストアページを開く`, link:(store, query) => `${store} で「${query}」を検索`,
    opened:store => `ブラウザで ${store} を開きました`, openFailed:'ブラウザを開けませんでした。もう一度お試しください',
    errors:{ NETWORK:'接続できません', TIMEOUT:'応答がありませんでした', BLOCKED:'ストアが検索を受け付けていません。しばらくしてからお試しください', MOVED:'先にサイト上での確認が必要なため、検索を中止しました', RESPONSE:'ストアの応答を読み取れません。サイトが変わった可能性があります' } }
};
export const storeWords = locale => WORDS[locale] || WORDS.zh;
export const STORE_PROVIDER = 'official-stores';

export function storePrice(price, locale) {
  if (!price) return '';
  if (price.amount === 0) return storeWords(locale).free;
  try { return new Intl.NumberFormat({ zh:'zh-CN', ja:'ja-JP' }[locale] || 'en-US', { style:'currency', currency:price.currency }).format(price.amount); } catch { return ''; }
}
/* one store's answer as a site card: at most one label per row, the price */
export function storeGroup(answer, query, locale) {
  const w = storeWords(locale), name = answer.name;
  if (answer.link) return { name, link:true, items:[{ name:w.link(name, query), url:answer.link, store:name, cover:'', hint:w.hint(name) }], error:null };
  return { name, items:(answer.items || []).map(item => {
    const price = storePrice(item.price, locale);
    return { name:item.title, title:item.title, url:item.url, store:name, cover:item.cover, hint:item.title + '\n' + w.hint(name), labels:price ? [{ kind:'price', text:price }] : [] };
  }), error:answer.error ? w.errors[answer.error] || w.errors.RESPONSE : null };
}
/* every store at the same time; each shows as soon as it answers, and one that fails is only a line of its own */
registerSearchProvider({ id:STORE_PROVIDER, kind:'games', name:{ zh:WORDS.zh.title, en:WORDS.en.title, ja:WORDS.ja.title }, search:async (query, { api, locale, signal, emit }) => {
  const stores = await api('store_list');
  if (signal.aborted) return;
  await Promise.all((Array.isArray(stores) ? stores : []).map(async store => {
    const answer = await api('store_search', { store:store.id, query, locale }).catch(() => ({ name:store.name, items:[], error:'NETWORK' }));
    if (answer?.error !== 'STALE') emit([storeGroup({ ...answer, name:store.name }, query, locale)]);
  }));
} });

export async function openStorePage(item, { api, locale, line }) {
  const w = storeWords(locale);
  try { await api('store_open', { url:item.url }); if (line) line.textContent = w.opened(item.store); }
  catch { if (line) line.textContent = w.openFailed; }
}
