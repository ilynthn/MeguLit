// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-11 游戏详情 → 引擎开关: the parts of the dialogue box this game's engine layer can hand to MeguLit (services/engine-options.cjs).
   Shown only when the engine has such switches; each change is saved for this game's program at once and holds from its next start. */
const missingWindow={zh:'未识别到默认消息窗口',en:'No default message window was detected.',ja:'標準メッセージ枠を検出できませんでした'};
const windowHint={
 zh:'仅适用于已识别的默认消息窗口。移动或切换窗口样式后，文字位置可能偏移',
 en:'Only detected default message windows are supported. Moving the window or switching styles can shift the text.',
 ja:'検出できた標準メッセージ枠だけに対応します。枠の移動やスタイル変更で文字がずれる場合があります'
};
const words={
 zh:{title:'游戏设置 · 原位显示',intro:'打开的部分由 MeguLit 在原位画，游戏自己不再显示原文。只对这部游戏生效，下次启动游戏时生效。',
  names:'名字牌还要在 设置 → 游戏中 → 读取与显示 打开「名字牌也换成 MeguLit 的字」',
  text:['对话正文','对话框里的台词由 MeguLit 画，游戏的字留空'],name:['名字牌','说话人名字由 MeguLit 画在名字框里'],
  choice:['选项','选项按钮里的字由 MeguLit 画，点击照常'],log:['回想','打开游戏的回想页时，MeguLit 的当前句让开'],
  nameChoice:['名字牌和选项','名字框和选项按钮里的字由 MeguLit 画，点击照常'],all:['名字牌、选项和回想','名字、选项和回想页都由 MeguLit 在原位画'],failed:'保存失败，请重试'},
 en:{title:'Game settings · Drawn in place',intro:'MeguLit draws the parts you turn on in their place, and the game stops showing its own text there. Applies to this game only, from its next start.',
  names:'Name plates also need Settings → In game → Capture and display → “Draw name plates with MeguLit too” turned on',
  text:['Dialogue text','MeguLit draws the line in the dialogue box; the game leaves it blank'],name:['Name plate','MeguLit draws the speaker’s name in the name box'],
  choice:['Choices','MeguLit draws the text on the choice buttons; clicking works as usual'],log:['Backlog','MeguLit’s current line steps aside while the game’s backlog is open'],
  nameChoice:['Name plate and choices','MeguLit draws the name box and the choice buttons; clicking works as usual'],all:['Name plate, choices and backlog','MeguLit draws names, choices and the backlog page in place'],failed:'Could not save. Please try again'},
 ja:{title:'ゲーム設定 · その場に表示',intro:'オンにした部分は MeguLit がその場に描画し、ゲーム側の文字は表示されなくなります。この作品だけに適用され、次回ゲーム起動時に反映されます。',
  names:'名前欄は 設定 → ゲーム中 → 取得と表示 の「名前欄も MeguLit の文字にする」もオンにしてください',
  text:['本文','メッセージ欄の台詞を MeguLit が描画し、ゲームの文字は空欄になります'],name:['名前欄','話者の名前を MeguLit が名前欄に描画します'],
  choice:['選択肢','選択肢ボタンの文字を MeguLit が描画します。クリックは通常どおり'],log:['バックログ','ゲームのバックログを開くと MeguLit の現在の行が退きます'],
  nameChoice:['名前欄と選択肢','名前欄と選択肢ボタンの文字を MeguLit が描画します。クリックは通常どおり'],all:['名前欄・選択肢・バックログ','名前・選択肢・バックログを MeguLit がその場に描画します'],failed:'保存できませんでした。もう一度お試しください'}
};

const roleHelp={
 zh:{page:'回想时逐行显示旧台词，退出后恢复当前页',select:'只接管标准文字选项，游戏自绘的按钮不变',links:'只接管独立文字层上的链接选项，点击区域不变',rows:'在游戏回想页的原位置显示能定位的文字，随页面滚动'},
 en:{page:'Show past lines in place and restore the current page on exit.',select:'Show standard text choices in place. Custom buttons stay as drawn by the game.',links:'Draw link choices only on a separate text layer. Click targets stay in place.',rows:'Show supported backlog entries at their original positions as the page scrolls.'},
 ja:{page:'履歴を元の位置に行ごとに表示し、閉じると現在のページに戻ります',select:'標準の選択肢だけを表示します。独自に描画されるボタンは変更しません',links:'独立した文字レイヤー上のリンク選択肢だけを描画します。クリック範囲は変わりません',rows:'位置を取得できる履歴を元の位置に表示し、スクロールに合わせて移動します'}
};

export async function mountEngineOptions({host,api,id,locale,esc,toast,isCurrent}){
 const w={...(words[locale]||words.zh)};let state;
 try{state=await api('game_engine_options',{id});}catch{return;}
 if((!state?.options?.length&&!state?.missingWindow)||!host.isConnected||!isCurrent())return;
 const detail=roleHelp[locale]||roleHelp.zh;
 if(state.engine==='nscripter')w.choice=[w.choice[0],detail.select];
 if(state.engine==='kirikiri')w.choice=[w.choice[0],detail.links];
 if(['kirikiri','renpy','tyrano','rpgmaker','unity','artemis','yuris','nscripter','cmvs','majiro'].includes(state.engine))w.log=[w.log[0],detail.rows];
 if(state.engine==='reallive')w.log=[w.log[0],detail.page];
 const panel=document.createElement('details');panel.className='panel detail-technical detail-engine-options';panel.open=true;panel.dataset.engineOptions=state.engine;
 const paint=()=>{
  const intro=state.missingWindow?(missingWindow[locale]||missingWindow.zh):w.intro+(['catsystem2','advhd'].includes(state.engine)?' '+(windowHint[locale]||windowHint.zh):'');
  panel.innerHTML=`<summary>${esc(w.title)}</summary><p class="settings-help">${esc(intro)}</p>${state.options.map(o=>`<label class="settings-row" data-engine-option-row="${esc(o.id)}"><div><div class="settings-label">${esc(w[o.id][0])}</div><div class="settings-help">${esc(w[o.id][1])}</div></div><input class="switch" type="checkbox" data-engine-option="${esc(o.id)}" ${o.on?'checked':''}></label>`).join('')}${state.options.some(o=>o.name)?`<p class="settings-help" data-engine-option-names>${esc(w.names)}</p>`:''}`;
  panel.querySelectorAll('[data-engine-option]').forEach(input=>input.onchange=async()=>{
   input.disabled=true;
   try{state=await api('game_engine_options_save',{id,values:{[input.dataset.engineOption]:input.checked}});if(panel.isConnected)paint();}
   catch{input.checked=!input.checked;input.disabled=false;toast(w.failed);}
  });};
 paint();const technical=host.querySelector('.detail-technical');if(technical)technical.after(panel);else host.append(panel);
}
