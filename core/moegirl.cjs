// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 (owner: 萌娘百科没有这个作品就别猜) the one place that decides whether Moegirlpedia (zh.moegirl.org.cn) has a page
   for a work or a developer. Asked through the MediaWiki API (extracts + categories, redirects followed). A page counts only when
   one of the names leads to it (directly, normalised or by a redirect) and, when a kind is asked, one of its categories says it is
   that kind. A name can also be a song, a character or a word: ピオフィオーレの晩鐘 -ricordo- carried the name 「ricordo」, and
   Moegirlpedia's 「Ricordo」 is a song (Category:日本音乐作品), which was shown as the game's synopsis. No such page: null. */
const KINDS={
 /* Category:Windows游戏, Category:日本游戏作品, Category:乙女游戏, Category:恋爱冒险游戏, Category:视觉小说 */
 game:/游戏(?:作品)?$|^视觉小说$|^galgame$/i,
 /* Category:Galgame公司, Category:乙女游戏公司, Category:日本游戏制作组织 */
 company:/公司$|游戏制作组织$|游戏品牌$/,
};
const API='https://zh.moegirl.org.cn/api.php?action=query&format=json&prop=extracts%7Ccategories&exintro=1&explaintext=1&redirects=1&cllimit=max&clshow=!hidden&titles=';
const pageUrl=title=>'https://zh.moegirl.org.cn/'+encodeURIComponent(String(title).replace(/ /g,'_'));
const isKind=(page,kind)=>!kind||(Array.isArray(page.categories)?page.categories:[]).some(c=>KINDS[kind].test(String(c?.title||'').replace(/^[^:]*:/,'')));
/* -> {title,extract,url} or null (no page of that kind under these names, or Moegirlpedia could not be asked) */
async function page(titles,{kind='',fetcher=globalThis.fetch,timeout=8000,min=40,max=6}={}){
 if(kind&&!KINDS[kind])throw Error('UNKNOWN_MOEGIRL_KIND');
 const names=[...new Set((titles||[]).map(t=>String(t||'').replace(/^(\s*\[[^\]]*\])+\s*/,'').trim()).filter(t=>t&&t.length<=120))].slice(0,max);if(!names.length||!fetcher)return null;
 try{
  const r=await fetcher(API+names.map(encodeURIComponent).join('%7C'),{headers:{'user-agent':'MeguLit',accept:'application/json'},signal:AbortSignal.timeout(timeout)});
  if(!r.ok)return null;const q=(await r.json())?.query||{};
  const step=list=>new Map((Array.isArray(list)?list:[]).map(x=>[String(x?.from),String(x?.to)]));
  const normalized=step(q.normalized),redirects=step(q.redirects);
  const target=name=>{let t=normalized.get(name)||name;for(let i=0;i<4&&redirects.has(t);i++)t=redirects.get(t);return t.toLowerCase();};
  const rank=p=>names.findIndex(n=>target(n)===String(p.title).toLowerCase());
  const pages=Object.values(q.pages||{}).filter(p=>p&&p.ns===0&&typeof p.extract==='string'&&p.extract.trim().length>=min&&!/消歧义|可以指|可能指|可能是指/.test(p.extract.slice(0,200))&&rank(p)>=0&&isKind(p,kind));
  pages.sort((x,y)=>rank(x)-rank(y));const hit=pages[0];
  return hit?{title:String(hit.title),extract:hit.extract,url:pageUrl(hit.title)}:null;
 }catch{return null;}
}
module.exports={page,pageUrl,KINDS};
