// SPDX-License-Identifier: GPL-3.0-or-later
/* 学习 → 复习: the cards that wait for Anki, in one line, and the ones Anki did not take, each with the reason, 重试 and 删除.
   What is kept and when it goes to Anki: services/card-queue.cjs. */
const T={
 zh:{waiting:n=>`有 ${n} 张等 Anki 打开后存进去`,sending:n=>`有 ${n} 张正在存进 Anki`,refused:n=>`有 ${n} 张 Anki 没收`,retry:'重试',retryAll:'全部重试',remove:'删除',sure:'确定删除',
  kept:'Anki 现在连不上，这张先替你存着，连上后自动放进去',
  why:{MODEL:'选的卡片模板在 Anki 里找不到了，去 设置 → Anki 换一个',FIELDS:'卡片模板少了需要的字段',DUPLICATE:'Anki 里已经有同一个词的卡了',REPEATED:'Anki 里这个词有好几张重复的卡，先删掉多的'},said:'Anki 说：'},
 en:{waiting:n=>`${n} ${n===1?'card goes':'cards go'} in once Anki is open`,sending:n=>`Putting ${n} ${n===1?'card':'cards'} into Anki`,refused:n=>`Anki did not take ${n} ${n===1?'card':'cards'}`,retry:'Try again',retryAll:'Try all again',remove:'Delete',sure:'Really delete',
  kept:'Anki cannot be reached right now. This card is kept and goes in once it can',
  why:{MODEL:'The chosen card template is no longer in Anki. Pick another in Settings → Anki',FIELDS:'The card template lacks a field it needs',DUPLICATE:'Anki already has a card for this word',REPEATED:'Anki has several cards for this word. Delete the extra ones first'},said:'Anki says: '},
 ja:{waiting:n=>`${n} 枚は Anki が開いたら入れます`,sending:n=>`${n} 枚を Anki に入れています`,refused:n=>`${n} 枚は Anki に入りませんでした`,retry:'もう一度',retryAll:'すべてもう一度',remove:'削除',sure:'本当に削除',
  kept:'いま Anki につながらないので、このカードは預かっておきます。つながったら自動で入れます',
  why:{MODEL:'選んだカードテンプレートが Anki にありません。設定 → Anki で選び直してください',FIELDS:'カードテンプレートに必要なフィールドがありません',DUPLICATE:'同じ単語のカードがもう Anki にあります',REPEATED:'この単語のカードが Anki に重複しています。余分なものを先に消してください'},said:'Anki の返事：'}
};
const words=locale=>T[locale]||T.zh;
export const keptText=locale=>words(locale).kept;
/* The page is drawn again when Anki's state changes, and the focus can move without the user doing it (another window, a notice).
   Neither folds the list up or takes back the first press on 删除; pressing anything else does. */
let open=false,armed='',listening=false;
function listen(){
 if(listening)return;listening=true;
 addEventListener('pointerdown',event=>release(event.target),true);
 addEventListener('keydown',event=>{if(event.key==='Tab'||event.key==='Escape')release(null);},true);
}
function release(target){
 if(!armed||target?.closest?.('.anki-queue [data-armed]'))return;
 armed='';document.querySelectorAll('.anki-queue [data-armed]').forEach(button=>{delete button.dataset.armed;button.textContent=button.dataset.remove;});
}
/* host: an element this module fills; draws nothing while no card is kept */
export function mountQueue(host,{api,esc,locale,toast}){
 listen();
 const w=words(locale);let queue=null,connected=false;
 const why=card=>w.why[card.code]||w.said+card.reason.replace(/^AnkiConnect：/,'');
 function paint(){
  const waiting=queue?.waiting||0,refused=queue?.refused||[];
  host.hidden=!waiting&&!refused.length;
  if(host.hidden){host.replaceChildren();return;}
  host.innerHTML=(waiting?`<p class="aq-line" data-queue-waiting>${esc((connected?w.sending:w.waiting)(waiting))}</p>`:'')+
   (refused.length?`<details class="aq-refused"${open?' open':''}><summary>${esc(w.refused(refused.length))}</summary><ul>${refused.map(card=>`<li data-card="${esc(card.id)}"><b lang="ja">${esc(card.word)}</b><span>${esc(why(card))}</span><button type="button" data-retry>${esc(w.retry)}</button><button type="button" data-remove="${esc(w.remove)}"${card.id===armed?' data-armed':''}>${esc(card.id===armed?w.sure:w.remove)}</button></li>`).join('')}</ul>${refused.length>1?`<button type="button" data-retry-all>${esc(w.retryAll)}</button>`:''}</details>`:'');
  host.querySelector('details')?.addEventListener('toggle',event=>{open=event.currentTarget.open;});
 }
 async function run(button,action,id){
  host.querySelectorAll('button').forEach(b=>{b.disabled=true;});
  try{queue=await api(action,id?{id}:{});}catch(error){toast?.(String(error?.message||error));}
  if(host.isConnected)paint();
 }
 host.onclick=event=>{
  const button=event.target.closest('button');if(!button)return;
  const id=button.closest('[data-card]')?.dataset.card;
  if(button.matches('[data-retry-all]'))run(button,'anki_queue_retry');
  else if(button.matches('[data-retry]'))run(button,'anki_queue_retry',id);
  else if(armed===id){armed='';run(button,'anki_queue_delete',id);}
  else{release(null);armed=id;button.dataset.armed='';button.textContent=w.sure;}
 };
 return {update(status){
  const next=status?.queue||null;
  if(JSON.stringify(next)===JSON.stringify(queue)&&connected===!!status?.connected)return;
  queue=next;connected=!!status?.connected;paint();
 }};
}
