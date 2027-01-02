// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 设置 → 学习 → Anki 制卡 in plain words (owner: the page spoke Anki's jargon to people who have never used Anki). A short note on
   what Anki is and the 「连上 Anki」 guide open the page; the 单词本 (deck) and 卡片模板 (note type) are picked from what Anki already has, or
   新建; with Anki not reachable the pickers say so and offer 「连接 Anki」. The tools and the connection check say what they do. */
import {WORDS,fill,messageOf,codeOf} from './recommended-decks.js';
const T=(zh,en,ja)=>({zh,en,ja});
export const ANKI_PLAIN={
 intro:T('Anki 是一个背单词软件。MeguLit 会把你在游戏里查的词自动做成卡片放进去，之后在「学习 → 背词」里背。',
  'Anki is a flashcard app for memorising words. MeguLit turns the words you look up in a game into cards there, and you review them in Learning → Flashcards.',
  'Anki は単語を覚えるための暗記カードアプリです。ゲームで調べた単語を MeguLit が自動でカードにして入れ、「学習 → 暗記」で覚えます。'),
 newDeck:T('＋ 新建单词本…','＋ New word book…','＋ 新しい単語帳…'),newModel:T('＋ 用新的模板名…','＋ Another template name…','＋ 別のテンプレート名…'),
 deckName:T('新单词本的名字，做第一张卡时自动建好','Name of the new word book; it is made with the first card','新しい単語帳の名前（最初のカードで自動作成）'),
 modelName:T('模板名字；MeguLit 只会自动建好 MeguLit 模板','Template name; MeguLit only creates its own MeguLit template','テンプレート名（自動で作れるのは MeguLit テンプレートだけ）'),
 offline:T('Anki 没打开或还没连上，暂时列不出你已有的单词本和模板。','Anki is not open or not connected yet, so your word books and templates cannot be listed.','Anki が開いていないか未接続のため、単語帳とテンプレートの一覧を出せません。'),
 connect:T('连接 Anki','Connect Anki','Anki に接続'),connecting:T('正在连接…','Connecting…','接続中…'),
 current:T('（当前）','(current)','（現在）'),
 tools:T('插件管理：打开 Anki 的插件窗口，安装或更新 AnkiConnect 时用。牌组学习设置：打开这个单词本在 Anki 里的复习设置，比如每天学几个新词。',
  'Add-ons opens Anki’s add-on window, for installing or updating AnkiConnect. Deck study options opens this word book’s review settings in Anki, such as new words per day.',
  'アドオン：Anki のアドオン画面を開きます（AnkiConnect の導入・更新に）。デッキの学習オプション：この単語帳の復習設定（1 日の新しい単語の数など）を Anki で開きます。'),
 ok:v=>T(`已连上 Anki${v?`（AnkiConnect ${v}）`:''}，可以做卡片了。`,`Connected to Anki${v?` (AnkiConnect ${v})`:''}. Cards can be made.`,`Anki に接続しました${v?`（AnkiConnect ${v}）`:''}。カードを作れます。`),
 bad:T('没连上 Anki：Anki 没有打开，或者 Anki 里还没装 AnkiConnect 插件。先打开 Anki，再点「连接 Anki」。',
  'Not connected: Anki is not open, or the AnkiConnect add-on is not installed in it. Open Anki, then click Connect Anki.',
  '接続できません：Anki が開いていないか、AnkiConnect アドオンが入っていません。Anki を開いてから「Anki に接続」を押してください。'),
 editedBack:T('你在 Anki 里改过这个卡片模板的背面。MeguLit 会原样保留，所以「在 Anki 里翻面后自动播放」对它不起作用。',
  'You changed the back of this card template in Anki. MeguLit keeps it as it is, so “Play audio after turning a card in Anki” has no effect on it.',
  'このカードテンプレートの裏面は Anki で変更されています。MeguLit はそのまま残すので、「Anki で裏面を表示したら自動再生」は効きません。'),
 checking:T('正在检查…','Checking…','確認中…')};
const pick=(v,l)=>v[l]||v.zh;
/* a text field shown as a picker of what Anki has; the text field stays the form's value, so autosave and undo see an ordinary edit */
function picker({form,name,items,locale,esc,create,placeholder,offline}){
 const input=form.elements.namedItem(name);if(!input||input.dataset.ankiPicker)return null;input.dataset.ankiPicker='1';
 const value=input.value,list=[...new Set([...(items||[]),...(value?[value]:[])])];
 const select=document.createElement('select');select.className='anki-pick';select.dataset.ankiPick=name;select.setAttribute('aria-label',input.closest('.settings-row,.sc-cell,label')?.querySelector('.settings-label')?.textContent||name);
 select.innerHTML=list.map(v=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(v)}${offline&&v===value?' '+esc(pick(ANKI_PLAIN.current,locale)):''}</option>`).join('')+(offline?'':`<option value="" data-new>${esc(pick(create,locale))}</option>`);
 select.disabled=!!offline;input.before(select);input.hidden=true;input.placeholder=pick(placeholder,locale);
 select.addEventListener('change',event=>{event.stopPropagation();if(select.selectedOptions[0]?.dataset.new!==undefined){input.hidden=false;input.value='';input.focus();return;}
  input.hidden=true;input.value=select.value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));});
 /* undo / redo changing the text field moves the picker with it */
 input.addEventListener('change',()=>{if(input.hidden&&[...select.options].some(o=>o.value===input.value&&o.dataset.new===undefined))select.value=input.value;});
 return select;}
/* 自动播放 lives in the back of the card. When the user wrote that back, the switch says so while it asks for something their card does not do */
function noteEditedBack({form,edited,locale}){
 form.querySelector('.anki-edited-back')?.remove();
 const input=form.elements.namedItem('ankiAutoplay');if(!edited||!input)return;
 const note=document.createElement('small');note.className='settings-help anki-edited-back';note.setAttribute('role','status');note.textContent=pick(ANKI_PLAIN.editedBack,locale);
 (input.closest('.sc-tiles')||input.closest('.settings-row,label')||input).after(note);
 const show=()=>{note.hidden=input.checked===edited.autoplay;};input.addEventListener('change',show);show();}
/* Anki 里有几个用户时才有的一个选择框，跟在工具后面；换了以后单词本和模板是另一个用户的，重新列 */
async function mountUsers({form,api,locale,esc,enhance,relist}){
 const tools=form.querySelector('.anki-tools'),w=WORDS[locale];let account=null;try{account=await api('anki_account');}catch{}
 if(!tools||!tools.isConnected||!(account?.profiles?.length>1)||tools.querySelector('.anki-user'))return;
 const box=document.createElement('label'),said=document.createElement('small');box.className='anki-user';said.className='settings-help anki-user-said';said.setAttribute('role','status');said.hidden=true;
 box.innerHTML=`<span>${esc(w.user)}</span><select data-anki-user>${account.profile?'':'<option value="" selected></option>'}${account.profiles.map(name=>`<option value="${esc(name)}"${name===account.profile?' selected':''}>${esc(name)}</option>`).join('')}</select>`;
 tools.append(box);tools.after(said);
 const select=box.querySelector('select');let now=account.profile||'';enhance(box);
 select.addEventListener('change',async event=>{event.stopPropagation();const name=select.value;if(!name||name===now)return;select.disabled=true;said.hidden=true;
  try{await api('anki_account_switch',{profile:name});now=name;said.textContent=fill(w.switched,{n:name});const next=await api('anki_choices').catch(()=>null);if(next?.connected&&form.isConnected)relist(next);}
  catch(error){select.value=now;said.textContent=messageOf(codeOf(error),w);}
  select.disabled=false;said.hidden=false;});}
export async function mountAnkiPlain({content,form,api,locale='zh',esc=s=>String(s),enhance=()=>{}}){
 if(!form||content.querySelector('.anki-plain-intro'))return;
 const l=['zh','en','ja'].includes(locale)?locale:'zh';
 const intro=document.createElement('section');intro.className='anki-plain-intro';intro.innerHTML=`<p>${esc(pick(ANKI_PLAIN.intro,l))}</p>`;
 form.before(intro);
 /* the 「连上 Anki」 guide is the way in, so it comes first */
 const guide=content.querySelector('.settings-guide');if(guide)intro.after(guide);
 const tools=form.querySelector('.anki-tools');if(tools&&!tools.nextElementSibling?.matches?.('.anki-tools-note')){const note=document.createElement('small');note.className='settings-help anki-tools-note';note.textContent=pick(ANKI_PLAIN.tools,l);tools.after(note);}
 let choices={connected:false};try{choices=await api('anki_choices');}catch{}
 if(!form.isConnected)return;
 const offline=!choices?.connected;
 const deck=picker({form,name:'ankiDeck',items:choices.decks,locale:l,esc,create:ANKI_PLAIN.newDeck,placeholder:ANKI_PLAIN.deckName,offline});
 const model=picker({form,name:'ankiModel',items:choices.models,locale:l,esc,create:ANKI_PLAIN.newModel,placeholder:ANKI_PLAIN.modelName,offline});
 for(const select of [deck,model])if(select)enhance(select.parentElement);
 noteEditedBack({form,edited:choices?.editedBack,locale:l});
 const relist=next=>{for(const name of ['ankiDeck','ankiModel']){const input=form.elements.namedItem(name);const old=form.querySelector(`[data-anki-pick="${name}"]`);(old?.closest('.select-control')||old)?.remove();if(input){delete input.dataset.ankiPicker;input.hidden=false;}}
  noteEditedBack({form,edited:next.editedBack,locale:l});
  for(const select of [picker({form,name:'ankiDeck',items:next.decks,locale:l,esc,create:ANKI_PLAIN.newDeck,placeholder:ANKI_PLAIN.deckName}),picker({form,name:'ankiModel',items:next.models,locale:l,esc,create:ANKI_PLAIN.newModel,placeholder:ANKI_PLAIN.modelName})])if(select)enhance(select.parentElement);};
 if(!offline)await mountUsers({form,api,locale:l,esc,enhance,relist});
 if(offline&&deck){const hint=document.createElement('div');hint.className='anki-offline-hint';hint.dataset.ankiOffline='';
  hint.innerHTML=`<span>${esc(pick(ANKI_PLAIN.offline,l))}</span><button type="button" class="mg-btn" data-anki-connect>${esc(pick(ANKI_PLAIN.connect,l))}</button>`;
  (deck.closest('.sc-cells')||deck.closest('.sc-row,.settings-row')||deck).before(hint);
  const button=hint.querySelector('button');button.onclick=async()=>{button.disabled=true;button.textContent=pick(ANKI_PLAIN.connecting,l);
   try{await api('anki_reconnect');}catch{}
   let next={connected:false};try{next=await api('anki_choices');}catch{}
   if(next?.connected){hint.remove();relist(next);await mountUsers({form,api,locale:l,esc,enhance,relist});}
   else{button.disabled=false;button.textContent=pick(ANKI_PLAIN.connect,l);}};}
}
/* the result of 检查 Anki 连接, said in plain words under the tools */
export async function checkAnkiPlain({api,form,locale='zh'}){const l=['zh','en','ja'].includes(locale)?locale:'zh';
 let line=form?.querySelector('.anki-check-result');if(!line&&form){line=document.createElement('p');line.className='anki-check-result';line.setAttribute('role','status');(form.querySelector('.anki-tools-note')||form.querySelector('.anki-tools')||form.lastElementChild)?.after(line);}
 if(line){line.dataset.state='checking';line.textContent=pick(ANKI_PLAIN.checking,l);}
 let status={connected:false};try{status=await api('anki_status');}catch{}
 const text=status?.connected?pick(ANKI_PLAIN.ok(status.version),l):pick(ANKI_PLAIN.bad,l);
 if(line){line.dataset.state=status?.connected?'ok':'bad';line.textContent=text;}return {connected:!!status?.connected,text};}
