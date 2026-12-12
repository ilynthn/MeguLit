// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 (owner: 「白占一整行而且用起来非常难受 那么多游戏要这样找啊」) 按游戏设置: a capsule in the page head shows whose settings the page
   edits (全局默认 or one game, with its cover); it opens a glass popover to search every library game by its Japanese, Chinese or romaji
   name (pinyin where web/settings-search.js knows the characters), grouped 正在玩 / 有单独设置 / 最近玩过 / 全部游戏, ↑↓ Enter Esc, drawn as a
   virtual list. A game edited here gets 「正在编辑：XX 的单独设置」 above the form, a marker and 「恢复为全局」 on each setting of its own,
   「复制全局设置到这个游戏」 and a two-click 「清除这个游戏的全部单独设置」. Names never fall back to the key (services/settings.cjs profileName). */
import {searchTerms} from './settings-search.js';

const COPY={
 zh:{global:'全局默认',globalSub:'所有游戏共用',search:'搜索游戏（日文、中文、罗马音、拼音）',playing:'正在玩',own:'有单独设置的游戏',recent:'最近玩过',all:'全部游戏',
  results:'搜索结果',none:'没有找到这个游戏',count:n=>`${n} 项单独设置`,noOwn:'跟随全局',unnamed:'未命名的游戏',editing:name=>`正在编辑：${name} 的单独设置`,
  editingHint:'这里改的只对这个游戏生效；没改过的项跟随全局默认',copy:'复制全局设置到这个游戏',clear:'清除这个游戏的全部单独设置',confirm:'再点一次确认清除',
  revert:'恢复为全局',mark:'单独设置',scope:'设置范围',playingNow:'正在玩',failed:'没能切换，请重试'},
 en:{global:'Global defaults',globalSub:'Shared by every game',search:'Search games (Japanese, Chinese, romaji, pinyin)',playing:'Playing now',own:'Games with their own settings',
  recent:'Recently played',all:'All games',results:'Results',none:'No game matches',count:n=>`${n} own setting${n===1?'':'s'}`,noOwn:'Follows global',unnamed:'Unnamed game',
  editing:name=>`Editing: ${name}'s own settings`,editingHint:'Changes here apply to this game only; anything left alone follows the global defaults',
  copy:'Copy global settings to this game',clear:'Clear all of this game\'s own settings',confirm:'Click again to clear',revert:'Back to global',mark:'Own setting',
  scope:'Settings scope',playingNow:'Playing',failed:'Could not switch. Try again'},
 ja:{global:'全体の既定値',globalSub:'すべての作品で共通',search:'作品を検索（日本語・中国語・ローマ字・ピンイン）',playing:'プレイ中',own:'個別設定のある作品',recent:'最近プレイした作品',
  all:'すべての作品',results:'検索結果',none:'該当する作品がありません',count:n=>`個別設定 ${n} 件`,noOwn:'全体設定に従う',unnamed:'名前のない作品',
  editing:name=>`編集中：${name} の個別設定`,editingHint:'ここでの変更はこの作品だけに反映されます。変えていない項目は全体の既定値に従います',
  copy:'全体の設定をこの作品にコピー',clear:'この作品の個別設定をすべて消去',confirm:'もう一度押すと消去します',revert:'全体設定に戻す',mark:'個別設定',
  scope:'設定の範囲',playingNow:'プレイ中',failed:'切り替えられませんでした。もう一度お試しください'}};
export const scopeCopy=locale=>COPY[locale]||COPY.zh;

/* kana → romaji, so a romaji query finds a kana title (ほしのゆめみ → hoshinoyumemi) */
const KANA={あ:'a',い:'i',う:'u',え:'e',お:'o',か:'ka',き:'ki',く:'ku',け:'ke',こ:'ko',さ:'sa',し:'shi',す:'su',せ:'se',そ:'so',た:'ta',ち:'chi',つ:'tsu',て:'te',と:'to',
 な:'na',に:'ni',ぬ:'nu',ね:'ne',の:'no',は:'ha',ひ:'hi',ふ:'fu',へ:'he',ほ:'ho',ま:'ma',み:'mi',む:'mu',め:'me',も:'mo',や:'ya',ゆ:'yu',よ:'yo',ら:'ra',り:'ri',る:'ru',れ:'re',
 ろ:'ro',わ:'wa',を:'wo',ん:'n',が:'ga',ぎ:'gi',ぐ:'gu',げ:'ge',ご:'go',ざ:'za',じ:'ji',ず:'zu',ぜ:'ze',ぞ:'zo',だ:'da',ぢ:'ji',づ:'zu',で:'de',ど:'do',ば:'ba',び:'bi',ぶ:'bu',
 べ:'be',ぼ:'bo',ぱ:'pa',ぴ:'pi',ぷ:'pu',ぺ:'pe',ぽ:'po',ぁ:'a',ぃ:'i',ぅ:'u',ぇ:'e',ぉ:'o',ゔ:'vu'};
const SMALL={ゃ:'ya',ゅ:'yu',ょ:'yo'};
export function romaji(text){const s=String(text||'').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));let out='';
 for(let i=0;i<s.length;i++){const c=s[i],next=s[i+1];
  if(c==='っ'){const r=KANA[next]||'';out+=r?r[0]:'';continue;}
  if(c==='ー'){out+=out.slice(-1);continue;}
  if(SMALL[next]&&KANA[c]){const base=KANA[c];out+=(/^(shi|chi|ji)$/.test(base)?base.slice(0,-1):base.slice(0,-1))+(/^(shi|chi|ji)$/.test(base)?SMALL[next].slice(1):SMALL[next]);i++;continue;}
  out+=KANA[c]??c;}
 return out;}
const fold=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
/* every form a game can be typed as: its names, their romaji, pinyin (full and initials) and the install folder */
export function searchKeys(item){const names=[item.name,...(item.aliases||[]),item.folder].filter(Boolean);
 return [...new Set(names.flatMap(name=>[fold(name),fold(romaji(name)),...searchTerms(String(name)).map(fold)]).filter(Boolean))];}
export function matches(item,query){const words=String(query||'').trim().split(/\s+/).map(fold).filter(Boolean);if(!words.length)return true;
 const keys=item.keys||(item.keys=searchKeys(item));return words.every(word=>keys.some(key=>key.includes(word)));}

/* the picker's rows: global first, then every library game and every game known only by its own settings */
export function scopeItems({data,games=[],locale='zh'}){
 const c=scopeCopy(locale),profiles=new Map((data.profiles||[]).map(p=>[p.id,p])),keys=data.gameKeys||{},seen=new Set(),items=[];
 for(const game of games){if(game.hidden)continue;const key=keys[game.id]||'',profile=key?profiles.get(key):null;if(key)seen.add(key);
  const parts=String(game.executable||'').split(/[\\/]+/).filter(Boolean);
  items.push({key,gameId:game.id,name:game.title||profile?.name||parts.at(-2)||c.unnamed,cover:game.cover||'',aliases:game.aliases||[],folder:parts.at(-2)||'',
   own:!!profile,overrides:profile?.overrides?.length||0,playing:!!key&&key===data.playing,last:Number(game.lastPlayedAt||game.lastLaunchedAt||0)});}
 for(const profile of data.profiles||[])if(!seen.has(profile.id))items.push({key:profile.id,gameId:profile.gameId||'',name:profile.name||c.unnamed,cover:'',aliases:[],folder:'',
  own:true,overrides:profile.overrides?.length||0,playing:profile.id===data.playing,last:Number(profile.savedAt||0)});
 return items;}
/* the rows grouped as the popover shows them, or the matches of a query */
export function scopeRows(items,query,locale='zh'){const c=scopeCopy(locale),global={key:'',global:true,name:c.global};
 if(String(query||'').trim()){const hits=[global,...items].filter(item=>matches(item.global?{...item,aliases:[c.globalSub]}:item,query));return hits.length?[{head:c.results},...hits]:[];}
 const used=new Set(),take=list=>list.filter(item=>!used.has(item)&&used.add(item)),byName=(a,b)=>a.name.localeCompare(b.name,locale==='zh'?'zh':'ja');
 const groups=[[c.playing,take(items.filter(i=>i.playing))],[c.own,take(items.filter(i=>i.own&&i.overrides>0).sort(byName))],
  [c.recent,take(items.filter(i=>i.last>0).sort((a,b)=>b.last-a.last).slice(0,8))],[c.all,take([...items].sort(byName))]];
 return [global,...groups.flatMap(([head,list])=>list.length?[{head},...list]:[])];}

const ROW=52,HEAD=30;
function thumb(item,esc){if(item.global)return '<span class="ssc-cover ssc-glyph" aria-hidden="true">✦</span>';
 const src=String(item.cover||'').replace(/#r18$/,'');return src?`<span class="ssc-cover"><img src="${esc(src)}" alt="" loading="lazy" decoding="async"></span>`:`<span class="ssc-cover ssc-glyph" aria-hidden="true">${esc([...String(item.name||'?')][0]||'?')}</span>`;}
/* the capsule and its popover. onSelect(key) or onSelect({create:gameId}) for a library game without settings of its own yet */
export function mountScopePicker({host,data,profile='',games=[],locale='zh',esc,onSelect}){
 const c=scopeCopy(locale),items=scopeItems({data,games,locale}),current=profile?items.find(i=>i.key===profile):null;
 const pill=document.createElement('button');pill.type='button';pill.className='scope-pill';pill.setAttribute('aria-haspopup','dialog');pill.setAttribute('aria-expanded','false');
 pill.dataset.scope=profile?'game':'global';pill.title=c.scope;
 const name=current?current.name:c.global,sub=current?(current.playing?c.playingNow+' · ':'')+(current.overrides?c.count(current.overrides):c.noOwn):c.globalSub;
 pill.innerHTML=`${thumb(current||{global:true},esc)}<span class="ssc-text"><span class="ssc-name">${esc(name)}</span><span class="ssc-sub">${esc(sub)}</span></span>${current?.playing?'<span class="ssc-live" aria-hidden="true"></span>':''}<svg class="ssc-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
 host.append(pill);
 let pop=null,rows=[],active=0,query='';
 const close=(focus=true)=>{if(!pop)return;pop.remove();pop=null;pill.setAttribute('aria-expanded','false');document.removeEventListener('pointerdown',outside,true);window.removeEventListener('resize',place);if(focus)pill.focus();};
 const outside=event=>{if(pop&&!pop.contains(event.target)&&!pill.contains(event.target))close(false);};
 const place=()=>{if(!pop)return;const r=pill.getBoundingClientRect(),w=Math.min(420,innerWidth-24),h=Math.min(520,innerHeight-r.bottom-24);
  pop.style.width=w+'px';pop.style.left=Math.max(12,Math.min(r.right-w,innerWidth-w-12))+'px';pop.style.top=(r.bottom+8)+'px';pop.style.maxHeight=Math.max(220,h)+'px';};
 const selectable=i=>rows[i]&&!rows[i].head;
 const offsets=()=>{let y=0;return rows.map(r=>{const top=y;y+=r.head?HEAD:ROW;return top;});};
 let tops=[];
 const draw=()=>{const list=pop.querySelector('.ssc-list'),inner=list.firstElementChild,total=rows.reduce((n,r)=>n+(r.head?HEAD:ROW),0);inner.style.height=total+'px';
  const top=list.scrollTop,bottom=top+list.clientHeight;let start=0;while(start<rows.length-1&&tops[start+1]<=top-ROW*4)start++;let end=start;while(end<rows.length&&tops[end]<bottom+ROW*4)end++;
  inner.innerHTML=rows.slice(start,end).map((row,n)=>{const i=start+n,y=tops[i];if(row.head)return `<div class="ssc-head" style="top:${y}px">${esc(row.head)}</div>`;
   const sub=row.global?c.globalSub:(row.overrides?c.count(row.overrides):c.noOwn);const chosen=row.global?!profile:row.key&&row.key===profile;
   return `<div class="ssc-item" role="option" id="ssc-${i}" data-i="${i}" aria-selected="${chosen?'true':'false'}" ${i===active?'data-active':''} style="top:${y}px">${thumb(row,esc)}<span class="ssc-text"><span class="ssc-name">${esc(row.name)}</span><span class="ssc-sub">${row.playing?`<b class="ssc-tag">${esc(c.playingNow)}</b>`:''}${row.overrides&&!row.global?`<b class="ssc-tag ssc-own">${esc(c.mark)}</b>`:''}${esc(sub)}</span></span></div>`;}).join('')||'';
  pop.querySelector('.ssc-empty').hidden=rows.length>0;pop.querySelector('.ssc-search').setAttribute('aria-activedescendant',selectable(active)?'ssc-'+active:'');};
 const refresh=()=>{rows=scopeRows(items,query,locale);tops=offsets();active=rows.findIndex((r,i)=>selectable(i)&&(query?true:(r.global?!profile:r.key===profile)));if(active<0)active=rows.findIndex((r,i)=>selectable(i));
  const list=pop.querySelector('.ssc-list');list.scrollTop=0;draw();reveal();};
 const reveal=()=>{if(active<0)return;const list=pop.querySelector('.ssc-list'),y=tops[active];if(y<list.scrollTop)list.scrollTop=Math.max(0,y-HEAD);else if(y+ROW>list.scrollTop+list.clientHeight)list.scrollTop=y+ROW-list.clientHeight;draw();};
 const choose=i=>{const row=rows[i];if(!row||row.head)return;close();if(row.global){if(profile)onSelect('');return;}if(row.key&&row.key===profile)return;onSelect(row.key||{create:row.gameId});};
 const move=step=>{let i=active;do i+=step;while(i>=0&&i<rows.length&&!selectable(i));if(i>=0&&i<rows.length){active=i;reveal();}};
 const open=()=>{if(pop)return close();pop=document.createElement('div');pop.className='scope-pop';pop.setAttribute('role','dialog');pop.setAttribute('aria-label',c.scope);
  pop.innerHTML=`<label class="ssc-field"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m13.2 13.2 3.6 3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><input class="ssc-search" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="ssc-listbox" placeholder="${esc(c.search)}" aria-label="${esc(c.search)}"></label><div class="ssc-list" id="ssc-listbox" role="listbox"><div class="ssc-inner"></div></div><p class="ssc-empty" hidden>${esc(c.none)}</p>`;
  document.body.append(pop);pill.setAttribute('aria-expanded','true');place();
  const input=pop.querySelector('.ssc-search'),list=pop.querySelector('.ssc-list');
  input.addEventListener('input',()=>{query=input.value;refresh();});
  input.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();move(1);}else if(event.key==='ArrowUp'){event.preventDefault();move(-1);}
   else if(event.key==='Enter'){event.preventDefault();choose(active);}else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}});
  list.addEventListener('scroll',draw,{passive:true});
  list.addEventListener('click',event=>{const item=event.target.closest('.ssc-item');if(item)choose(Number(item.dataset.i));});
  list.addEventListener('pointermove',event=>{const item=event.target.closest('.ssc-item');if(item&&Number(item.dataset.i)!==active){active=Number(item.dataset.i);pop.querySelectorAll('.ssc-item[data-active]').forEach(n=>n.removeAttribute('data-active'));item.setAttribute('data-active','');}});
  document.addEventListener('pointerdown',outside,true);window.addEventListener('resize',place);
  refresh();input.focus();};
 pill.addEventListener('click',open);
 return {pill,open,close,items,stop:()=>{close(false);pill.remove();}};
}

/* the strip above a game's form and the marks on its own settings */
export function mountScopeBar({content,form,data,profile,locale='zh',esc,api,refresh,failed}){
 if(!profile)return;const c=scopeCopy(locale),entry=(data.profiles||[]).find(p=>p.id===profile);if(!entry)return;
 const name=entry.name||c.unnamed,own=new Set(entry.overrides||[]);
 const bar=document.createElement('section');bar.className='scope-bar';bar.dataset.scopeBar='';
 bar.innerHTML=`<div class="scope-bar-text"><strong>${esc(c.editing(name))}</strong><span>${esc(c.editingHint)}</span></div><div class="scope-bar-actions mg-links"><button type="button" class="mg-btn-text" data-scope-copy>${esc(c.copy)}</button><button type="button" class="mg-btn-text mg-btn-danger" data-scope-clear ${own.size?'':'disabled'}>${esc(c.clear)}</button></div>`;
 form.before(bar);
 const act=async(action,keys)=>{try{await api('settings_profile',{action,profile,keys});await refresh();}catch{failed?.();}};
 bar.querySelector('[data-scope-copy]').onclick=()=>act('copyGlobal');
 const clear=bar.querySelector('[data-scope-clear]');let armed=0;
 clear.onclick=()=>{if(armed){clearTimeout(armed);armed=0;act('clear');return;}clear.dataset.armed='';clear.textContent=c.confirm;armed=setTimeout(()=>{armed=0;delete clear.dataset.armed;clear.textContent=c.clear;},3000);};
 const rowOf=key=>{const field=form.elements.namedItem(key),control=field instanceof RadioNodeList?field[0]:field;return control?.closest?.('.settings-row')||null;};
 const setMark=(key,on)=>{const row=rowOf(key);if(!row)return;const old=row.querySelector('.scope-own');if(!on){old?.remove();delete row.dataset.own;return;}if(old)return;
  row.dataset.own='';const mark=document.createElement('span');mark.className='scope-own';
  mark.innerHTML=`<span class="scope-own-dot">${esc(c.mark)}</span><button type="button" class="scope-revert" data-revert="${esc(key)}">${esc(c.revert)}</button>`;
  (row.querySelector('.setting-description')||row).append(mark);
  mark.querySelector('button').addEventListener('click',event=>{event.preventDefault();event.stopPropagation();act('revert',[key]);});};
 for(const key of own)setMark(key,true);
 /* after a save: a setting is marked while its value differs from the global one */
 const global=data.scopeGlobal||{},shown=element=>element.type==='checkbox'?element.checked:element.type==='color'&&element.dataset.empty==='true'?'':element.value;
 const same=(a,b)=>{const x=String(a??'').toLowerCase(),y=String(b??'').toLowerCase();return x===y||(x!==''&&y!==''&&Number.isFinite(Number(x))&&Number(x)===Number(y));};
 return {bar,mark(keys){for(const key of keys){if(!Object.hasOwn(global,key))continue;const element=form.elements.namedItem(key);if(!element||element instanceof RadioNodeList)continue;setMark(key,!same(shown(element),global[key]));}
  clear.disabled=!form.querySelector('.settings-row[data-own]');}};
}
