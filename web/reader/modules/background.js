// SPDX-License-Identifier: GPL-3.0-or-later
// Custom background for MeguLit's own pages (home, works, settings) in normal mode: a picture of the user's choice with
// blur, dimming and saturation, and optional frosted-glass panels over it. Translation mode stays transparent.
// The picture is copied to config\background.* by the launcher; the effect settings live in localStorage.
(function installBackground(){
 'use strict';
 const b=window.__megulitChinese;if(!b?.v4Request){setTimeout(installBackground,200);return;}if(b.backgroundInstalled)return;b.backgroundInstalled=true;
 const KEY='megulit-background';
 const defaults={blur:0,dim:35,saturate:100,glass:true,glassBlur:14,glassAlpha:55};
 let cfg={...defaults};try{cfg={...defaults,...JSON.parse(localStorage.getItem(KEY)||'{}')};}catch{}
 let image='',homeDefault='';
 // The Alt+T menu over the game: same picture, its own effect values.
 // Used by every panel over the game (Alt+T menu, backlog, lookup card). The picture follows the home picture unless
 // the user picks one for these panels on the home settings page (custom); the Alt+T menu no longer edits it.
 const GAME_KEY='megulit-menu-background',gameDefaults={blur:16,dim:40,saturate:100,alpha:62,custom:false,radius:18,border:8,glassBlur:18,glassDim:0,glassSaturate:100,
  surfaces:{menu:'image',log:'image',card:'image'}};
 let gameImage='';
 let gcfg={...gameDefaults};try{gcfg={...gameDefaults,...JSON.parse(localStorage.getItem(GAME_KEY)||'{}')};}catch{}
 // The Alt+T menu, backlog and lookup card each have their own six values (user, 2026-11-03: the menu's opacity changed
 // the other two). Old saves held one shared set: each panel starts from it.
 const PANELS=['menu','log','card'],PANEL_KEYS=['blur','dim','saturate','alpha','radius','border','glassBlur','glassDim','glassSaturate'];
 const LOOK_PANELS=[['menu','menuSurface'],['log','logSurface'],['card','cardSurface']],LOOK_MODES=[['image','modeImage'],['glass','modeGlass'],['both','modeBoth'],['plain','modePlain']];
 /* 2026-12-14: the picture surface is opaque (reader-panels.js), so a picture at full strength must itself stay at or below 64: the muted ink on the tinted chips and glass controls (which lighten what is under them) keeps 4.5:1 */
 const pictureLimit=64,pictureInkTint=10;
 {const old=gcfg.panels||{},next={};for(const p of PANELS){next[p]={};for(const k of PANEL_KEYS){const v=Number(old[p]?.[k]??gcfg[k]??gameDefaults[k]);next[p][k]=Number.isFinite(v)?v:gameDefaults[k];
  }}gcfg.panels=next;}
 const T={
  zh:{hintCn:'游戏出现选项时，选项下面那行译文。改动立即生效，并作为所有游戏的默认值；按「保存本作品设置」只存给这部作品',hintRuby:'游戏出现选项时，选项上的注音；对不准游戏字时在这里挪。改动立即生效，并作为所有游戏的默认值；按「保存本作品设置」只存给这部作品',choiceCn:'选项译文',choiceRuby:'选项注音',cColor:'颜色',cSize:'字号',cFont:'字体',cX:'左右位置',cY:'上下位置',cFollowColor:'跟随台词译文',cFollowFont:'跟随选项字体',choiceSample:'はい、一緒に行きます',choiceSampleCn:'好，一起去吧',menuText:'菜单与界面文字',hintMenu:'游戏菜单、图鉴、系统界面和画面上的文字：MeguLit 给它们加的注音和译文。改动立即生效，并作为所有游戏的默认值；按「保存本作品设置」只存给这部作品',mJpFont:'原文与注音字体',mCnFont:'译文字体',mColor:'译文颜色',mSize:'译文字号',mPlace:'译文位置',mAuto:'自动',mBelow:'下方',mSide:'旁边',mX:'译文左右位置',mY:'译文上下位置',mFollowLine:'跟随台词字体',mFollowGame:'跟随游戏文字',cReset:'恢复原版',menuSample:'環境設定',menuSampleCn:'系统设置',choiceSampleRuby:'いっしょ',more:'更多',surfaceRow:'背景',capImage:'背景图效果',capGlass:'毛玻璃效果',sample:'今日は、いい天気ですね。',glassGo:'毛玻璃：实时读取面板背后的画面（游戏、桌面或其他窗口）再模糊；效果在「更多」里调',glassDim:'毛玻璃变暗',glassSaturate:'毛玻璃饱和度',gameTitle:'游戏内面板',gameText:'Alt+T 菜单、对话记录和点读窗口的背景；默认使用主页背景图片',custom:'游戏内面板单独使用一张图片',sourceHome:'图片：跟随主页背景（可在 MeguLit 主页设置中单独更换）',
   sourceCustom:'图片：游戏内面板单独图片（在 MeguLit 主页设置中更换）',radius:'圆角',surfaces:'面板背景',menuSurface:'Alt+T 菜单',logSurface:'对话记录',cardSurface:'点读弹窗',modeImage:'背景图',modeGlass:'毛玻璃',
   modeBoth:'背景图 + 毛玻璃',modePlain:'纯色',glassBlur:'毛玻璃模糊',glassTip:'毛玻璃由 MeguLit 实时读取面板背后的画面（游戏、桌面或其他窗口）再模糊；毛玻璃的模糊、变暗和饱和度在各面板分区里单独调，背景模糊等只作用于背景图',border:'边框亮度',alpha:'面板不透明度',
   picture:'背景图片',title:'主页背景',text:'换成自己的图片，并可加模糊、变暗和毛玻璃面板；文本框翻译模式不受影响',pick:'选择图片',adjust:'调整显示区域',cropTitle:'调整显示区域',cropHint:'拖动方框选择显示区域，滚轮或滑块缩放；主页已实时预览',zoom:'缩放',
   ok:'确认',cancel:'取消',clear:'恢复默认',blur:'背景模糊',dim:'背景变暗',saturate:'饱和度',glass:'毛玻璃面板（侧栏、作品卡片、菜单）',glassBlur:'毛玻璃模糊',glassAlpha:'毛玻璃不透明度',none:'未设置背景图片',set:'已设置背景图片'},
  en:{hintCn:'When the game shows options: the translation under each option. Changes apply at once and become the default for every game; Save for this work keeps them for this work only',hintRuby:'When the game shows options: the furigana over each option; move it here when it misses the game text. Changes apply at once and become the default for every game; Save for this work keeps them for this work only',choiceCn:'Option translation',choiceRuby:'Option furigana',cColor:'Colour',cSize:'Size',cFont:'Font',cX:'Horizontal position',cY:'Vertical position',cFollowColor:'Same as line translation',cFollowFont:'Same as the option',choiceSample:'はい、一緒に行きます',choiceSampleCn:'Yes, let us go together',menuText:'Menu and interface text',hintMenu:'Game menus, galleries, system screens and text on pictures: the furigana and translation MeguLit adds to them. Changes apply at once and become the default for every game; Save for this work keeps them for this work only',mJpFont:'Original and furigana font',mCnFont:'Translation font',mColor:'Translation colour',mSize:'Translation size',mPlace:'Translation position',mAuto:'Auto',mBelow:'Below',mSide:'Beside',mX:'Translation horizontal position',mY:'Translation vertical position',mFollowLine:'Same as the line',mFollowGame:'Same as the game text',cReset:'Restore defaults',menuSample:'環境設定',menuSampleCn:'System settings',choiceSampleRuby:'いっしょ',more:'More',surfaceRow:'Background',capImage:'Picture effects',capGlass:'Glass effects',sample:'今日は、いい天気ですね。',glassGo:'Frosted glass: MeguLit reads whatever is behind the panel live (game, desktop or other windows) and blurs it; tune it under More',glassDim:'Darken glass',glassSaturate:'Glass saturation',gameTitle:'In-game panels',gameText:'Background of the Alt+T menu, backlog and lookup card; uses the home picture by default',
   custom:'Use a separate picture for in-game panels',sourceHome:'Picture: follows the home background (a separate one can be set on the home settings page)',sourceCustom:'Picture: separate in-game picture (change it on the home settings page)',
   radius:'Corner radius',surfaces:'Panel background',menuSurface:'Alt+T menu',logSurface:'Backlog',cardSurface:'Lookup card',modeImage:'Picture',modeGlass:'Frosted glass',
   modeBoth:'Picture + frosted glass',modePlain:'Plain colour',glassBlur:'Glass blur',glassTip:'Frosted glass: MeguLit reads whatever is behind the panel live (game, desktop or other windows) and blurs it. Glass blur, darkening and saturation are set per panel below; background blur and the like only affect the picture',
   border:'Border brightness',alpha:'Panel opacity',picture:'Background picture',title:'Home background',text:'Use your own picture, with blur, dimming and frosted-glass panels; translation mode is not affected',
   pick:'Choose picture',adjust:'Adjust visible area',cropTitle:'Adjust visible area',cropHint:'Drag the frame to choose the visible area; zoom with the wheel or slider. The home page previews it live',
   zoom:'Zoom',ok:'Confirm',cancel:'Cancel',clear:'Restore default',blur:'Background blur',dim:'Darken background',saturate:'Saturation',glass:'Frosted-glass panels (sidebar, work cards, menu)',
   glassBlur:'Glass blur',glassAlpha:'Glass opacity',none:'No background picture',set:'Background picture set'},
  ja:{hintCn:'選択肢が出たときの、選択肢の下の訳文。変更はすぐ反映され、すべてのゲームの既定値になります。「この作品の設定を保存」でこの作品だけに保存します',hintRuby:'選択肢が出たときの、選択肢のふりがな。ゲームの文字とずれるときはここで動かします。変更はすぐ反映され、すべてのゲームの既定値になります。「この作品の設定を保存」でこの作品だけに保存します',choiceCn:'選択肢の訳文',choiceRuby:'選択肢のふりがな',cColor:'色',cSize:'文字サイズ',cFont:'フォント',cX:'左右の位置',cY:'上下の位置',cFollowColor:'台詞の訳文と同じ',cFollowFont:'選択肢と同じ',choiceSample:'はい、一緒に行きます',choiceSampleCn:'好，一起去吧',menuText:'メニューと画面の文字',hintMenu:'ゲームのメニュー、図鑑、システム画面、画像上の文字に MeguLit が付けるふりがなと訳文。変更はすぐ反映され、すべてのゲームの既定値になります。「この作品の設定を保存」でこの作品だけに保存します',mJpFont:'原文とふりがなのフォント',mCnFont:'訳文のフォント',mColor:'訳文の色',mSize:'訳文の文字サイズ',mPlace:'訳文の位置',mAuto:'自動',mBelow:'下',mSide:'横',mX:'訳文の左右の位置',mY:'訳文の上下の位置',mFollowLine:'台詞のフォントと同じ',mFollowGame:'ゲームの文字と同じ',cReset:'元に戻す',menuSample:'環境設定',menuSampleCn:'系统设置',choiceSampleRuby:'いっしょ',more:'詳細',surfaceRow:'背景',capImage:'背景画像の効果',capGlass:'すりガラスの効果',sample:'今日は、いい天気ですね。',glassGo:'すりガラス：パネルの後ろ（ゲーム・デスクトップ・ほかのウィンドウ）をリアルタイムで読み取ってぼかします。効果は「詳細」で調整',glassDim:'すりガラスを暗く',glassSaturate:'すりガラスの彩度',gameTitle:'ゲーム内パネル',gameText:'Alt+T メニュー・ログ・辞書カードの背景。既定ではホーム背景の画像を使います',custom:'ゲーム内パネルに別の画像を使う',sourceHome:'画像：ホーム背景と同じ（ホームの設定で個別に変更できます）',
   sourceCustom:'画像：ゲーム内パネル専用（ホームの設定で変更）',radius:'角の丸み',surfaces:'パネルの背景',menuSurface:'Alt+T メニュー',logSurface:'ログ',cardSurface:'辞書カード',modeImage:'背景画像',modeGlass:'すりガラス',
   modeBoth:'背景画像＋すりガラス',modePlain:'単色',glassBlur:'すりガラスのぼかし',glassTip:'すりガラスは MeguLit がパネルの後ろ（ゲーム・デスクトップ・ほかのウィンドウ）をリアルタイムで読み取ってぼかします。すりガラスのぼかし・暗さ・彩度は下の各パネルで個別に調整でき、背景のぼかしなどは背景画像だけに効きます',
   border:'枠の明るさ',alpha:'パネルの不透明度',picture:'背景画像',title:'ホーム背景',text:'好きな画像に変更し、ぼかし・暗さ・すりガラスのパネルを加えられます。字幕の翻訳モードには影響しません',pick:'画像を選択',adjust:'表示範囲を調整',cropTitle:'表示範囲を調整',
   cropHint:'枠をドラッグして表示範囲を選び、ホイールかスライダーで拡大します。ホームにそのままプレビューされます',zoom:'拡大',ok:'確定',cancel:'キャンセル',clear:'既定に戻す',blur:'背景のぼかし',dim:'背景を暗く',saturate:'彩度',glass:'すりガラスのパネル（サイドバー・作品カード・メニュー）',
   glassBlur:'すりガラスのぼかし',glassAlpha:'すりガラスの不透明度',none:'背景画像は未設定',set:'背景画像を設定済み'}};
 const t=k=>((T[window.__megulitI18n?.get?.()]||T.zh)[k]||T.zh[k]);

 const layer=document.createElement('div');layer.id='megulit-bg';layer.setAttribute('aria-hidden','true');
 const style=document.createElement('style');style.textContent=`
  #megulit-bg{position:fixed;inset:-40px;z-index:-1;pointer-events:none;background-position:center;background-size:cover;background-repeat:no-repeat;display:none}
  html.megulit-has-bg #megulit-bg{display:block}
  .megulit-crop{position:fixed;z-index:2147483000;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;padding:14px;border-radius:16px;background:var(--theme-surface,#18181b);color:var(--theme-text,#eee);border:1px solid color-mix(in srgb,var(--theme-text,#eee) 12%,transparent);box-shadow:0 24px 60px rgba(0,0,0,.5);font-size:13px;animation:megulit-crop-in .16s ease-out}
  @keyframes megulit-crop-in{from{opacity:0;transform:translateY(-6px)}}
  .megulit-crop header{display:flex;align-items:center;justify-content:space-between;cursor:grab;user-select:none;font-weight:700;font-size:14px}
  .megulit-crop header button{all:unset;display:grid;place-items:center;width:28px;height:28px;border-radius:8px;cursor:pointer;font-size:18px;color:var(--theme-textSecondary,#aaa)}.megulit-crop header button:hover{background:color-mix(in srgb,var(--theme-text,#eee) 8%,transparent);color:var(--theme-text,#eee)}
  .megulit-crop-stage{position:relative;overflow:hidden;border-radius:10px;align-self:center;min-width:200px;min-height:120px;background:#000;touch-action:none}
  .megulit-crop-stage img{display:block;width:100%;height:100%;object-fit:fill;user-select:none;-webkit-user-drag:none;pointer-events:none}
  .megulit-crop-stage i{position:absolute;box-sizing:border-box;border:2px solid #fff;border-radius:4px;box-shadow:0 0 0 9999px rgba(0,0,0,.55),0 0 0 1px rgba(0,0,0,.4);cursor:grab}.megulit-crop-stage i.megulit-dragging{cursor:grabbing}
  .megulit-crop-zoom{display:flex;align-items:center;gap:12px}.megulit-crop-zoom input{flex:1;min-width:0;accent-color:var(--theme-primary,#e0495a)}.megulit-crop-zoom output{min-width:44px;text-align:right;font-variant-numeric:tabular-nums;color:var(--theme-textSecondary,#aaa)}
  .megulit-crop small{color:var(--theme-textSecondary,#999);line-height:1.5;max-width:520px}
  .megulit-crop footer{display:flex;justify-content:flex-end;gap:8px}.megulit-crop footer button{padding:8px 18px;border-radius:9px;border:1px solid var(--theme-border,#34343b);background:transparent;color:var(--theme-text,#eee);font:inherit;font-weight:600;cursor:pointer}
  .megulit-crop footer button[data-ok]{background:var(--theme-primary,#e0495a);border-color:transparent;color:#fff}
  body.megulit-ui-translation #megulit-bg{display:none!important}
  html.megulit-has-bg body:not(.megulit-ui-translation),html.megulit-has-bg body:not(.megulit-ui-translation) main.page{background:transparent!important}
  html.megulit-has-bg:not(.megulit-ui-translation){background:var(--theme-background,#0d0d0f)}
  html.megulit-glass body:not(.megulit-ui-translation) .side-nav,html.megulit-glass body:not(.megulit-ui-translation) .page .card,html.megulit-glass body:not(.megulit-ui-translation):not(.megulit-library-host) .megulit-cn-dialog{background:color-mix(in srgb,var(--theme-surface,#121218) calc(var(--megulit-glass-alpha,.55)*100%),transparent)!important;-webkit-backdrop-filter:blur(var(--megulit-glass-blur,14px)) saturate(1.2);backdrop-filter:blur(var(--megulit-glass-blur,14px)) saturate(1.2);border-radius:14px}
  html.megulit-glass body:not(.megulit-ui-translation) .page .card{padding:8px}
  .settings-content>.megulit-bg-panel{display:none}.settings-content.megulit-bg-selected>:not(.megulit-bg-panel){display:none!important}.settings-content.megulit-bg-selected>.megulit-bg-panel{display:block!important}
  /* Same rows as the app's own settings pages: label on the left, control on the right, thin divider between. */
  .megulit-bg-menu{display:flex;flex-direction:column;gap:1.1rem}
  .megulit-bg-menu .setting-label{display:flex;flex-direction:column;gap:2px;min-width:0}
  .megulit-bg-menu .megulit-bg-hint{font-size:12px;color:var(--theme-textSecondary,#91919f);line-height:1.6}
  .megulit-bg-menu .megulit-bg-actions{display:flex;gap:8px;align-items:center;flex:none}
  .megulit-bg-menu .megulit-bg-actions button{appearance:none;background:var(--theme-surface,#18181b);color:inherit;border:2px solid var(--theme-border,#2a2a2e);border-radius:8px;padding:5px 14px;font:500 14.4px/1.4 inherit;cursor:pointer;transition:border-color .15s,background .15s}
  .megulit-bg-menu .megulit-bg-actions button:hover{border-color:var(--theme-primary,#df435e)}
  .megulit-bg-menu .megulit-bg-actions button:focus-visible{outline:2px solid var(--theme-primary,#df435e);outline-offset:2px}
  .megulit-bg-menu .megulit-bg-range{display:flex;align-items:center;gap:12px;flex:0 1 320px;min-width:140px}
  .megulit-bg-menu input[type=range]{flex:1;min-width:0;margin:0;accent-color:var(--theme-primary,#df435e)}
  .megulit-bg-menu output{min-width:3.4em;text-align:right;font-size:12px;font-variant-numeric:tabular-nums;color:var(--theme-textSecondary,#a5a5b2)}
  @media(max-width:650px){.megulit-bg-menu .setting-row{flex-wrap:wrap}.megulit-bg-menu .megulit-bg-range{flex-basis:100%}}
  /* In-game menu: the picture is blurred once in its own layer (no backdrop-filter, which re-blurs every frame over
     the whole transparent overlay and made other video stutter); a tint on top sets the panel opacity. */
  /* 2026-12-06 (owner: 书架里选外观完全不起作用，点读框和 Alt+T 一直是实色): the bookshelf / comic / daily lookup host (library.html)
     floats the same panels over a page, like translation mode floats them over the game, but its body stays megulit-ui-normal;
     every panel-surface rule below covers both. */
  html body:is(.megulit-ui-translation,.megulit-library-host) .megulit-cn-dialog{background:transparent!important;isolation:isolate}
  .megulit-cn-dialog{--megulit-p-glass-blur:var(--megulit-menu-glass-blur,18px);--megulit-p-glass-bright:var(--megulit-menu-glass-bright,1);--megulit-p-glass-sat:var(--megulit-menu-glass-sat,1);--megulit-p-alpha:var(--megulit-menu-alpha,.62);--megulit-p-image:var(--megulit-menu-image,none);--megulit-p-radius:var(--megulit-menu-radius,18px);--megulit-p-border:var(--megulit-menu-border,.08)}
  .megulit-backlog{--megulit-p-glass-blur:var(--megulit-log-glass-blur,18px);--megulit-p-glass-bright:var(--megulit-log-glass-bright,1);--megulit-p-glass-sat:var(--megulit-log-glass-sat,1);--megulit-p-alpha:var(--megulit-log-alpha,.62);--megulit-p-image:var(--megulit-log-image,none);--megulit-p-radius:var(--megulit-log-radius,18px);--megulit-p-border:var(--megulit-log-border,.08)}
  .megulit-selection-card{--megulit-p-glass-blur:var(--megulit-card-glass-blur,18px);--megulit-p-glass-bright:var(--megulit-card-glass-bright,1);--megulit-p-glass-sat:var(--megulit-card-glass-sat,1);--megulit-p-alpha:var(--megulit-card-alpha,.62);--megulit-p-image:var(--megulit-card-image,none);--megulit-p-radius:var(--megulit-card-radius,18px);--megulit-p-border:var(--megulit-card-border,.08)}
  .megulit-menu-bg{--megulit-p-picture-limit:${pictureLimit};--megulit-p-picture-ink-tint:${pictureInkTint};position:absolute;inset:0;z-index:-1;border-radius:inherit;overflow:hidden;pointer-events:none;background:var(--theme-surface,#121218);opacity:var(--megulit-p-alpha,.62)}
  .megulit-menu-bg>i{position:absolute;inset:0;background-position:center;background-size:cover;background-image:var(--megulit-p-image,none);will-change:transform}
  ${[['menu','.megulit-cn-dialog'],['log','.megulit-backlog'],['card','.megulit-selection-card']].map(([p,selector])=>
   `${selector}{--megulit-p-readable-image:var(--megulit-${p}-readable-image);--megulit-p-picture-peak:var(--megulit-${p}-picture-peak);--megulit-p-picture-tint:var(--megulit-${p}-picture-tint)}`).join('\n')}
  body:not(.megulit-ui-translation):not(.megulit-library-host) .megulit-menu-bg{display:none}
  /* The backlog and the lookup card use the same layer as the Alt+T menu, each with its own values. */
  body.megulit-ui-translation .megulit-backlog,body:is(.megulit-ui-translation,.megulit-library-host) .megulit-selection-card{background:transparent!important;isolation:isolate}
  /* Keep the lookup background in the scroll viewport on the compositor. A scroll listener
     that moves it after scrolling leaves frames where the background travels with the content. */
  .megulit-selection-card>.megulit-menu-bg{position:sticky;inset:0 auto auto 0;height:var(--megulit-card-viewport-height,0px);margin-bottom:calc(-1 * var(--megulit-card-viewport-height,0px))}
  /* The backlog fades its children in with an animation that fills forwards, which pinned this layer at opacity 1: the
     log's own panel opacity (26%) showed fully opaque (user, 2026-11-03). The layer keeps its opacity setting instead. */
  .megulit-backlog>.megulit-menu-bg{animation:none!important}
  /* While the backlog is dragged its page blur (backdrop-filter over MeguLit's own text) is re-run over the whole
     transparent overlay every frame, which made the drag stutter (user, 2026-11-03); it returns on release. */
  body.megulit-ui-translation .megulit-backlog.megulit-log-dragging{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
  /* Glass panels show an opaque live picture (below), which covers MeguLit's own text under them: no page blur needed,
     which also removes the backlog's backdrop-filter cost (E148). */
  html:is([data-megulit-log-surface=glass],[data-megulit-log-surface=both]) body.megulit-ui-translation .megulit-backlog{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
  body:is(.megulit-ui-translation,.megulit-library-host) :is(.megulit-cn-dialog,.megulit-backlog,.megulit-selection-card){border-radius:var(--megulit-p-radius,18px)!important;border-color:rgba(255,255,255,var(--megulit-p-border,.08))!important}
  /* Per-surface background: picture (default), frosted glass (blurred game frame), both, or plain tint. */
  /* Frosted glass (E148): the bridge reads what is really behind the panels (game, desktop, other windows) and sends a
     small picture; this layer scales, blurs, darkens and positions it on the GPU, like the home page's glass. The tint
     (::after) sets how dark the panel looks. */
  .megulit-menu-bg>b{position:absolute;inset:-40px;display:none;background-repeat:no-repeat;filter:blur(var(--megulit-p-glass-blur,18px)) brightness(var(--megulit-p-glass-bright,1)) saturate(var(--megulit-p-glass-sat,1))}
  html:is([data-megulit-menu-surface=glass],[data-megulit-menu-surface=both]) .megulit-cn-dialog>.megulit-menu-bg>b,html:is([data-megulit-log-surface=glass],[data-megulit-log-surface=both]) .megulit-backlog>.megulit-menu-bg>b,html:is([data-megulit-card-surface=glass],[data-megulit-card-surface=both]) .megulit-selection-card>.megulit-menu-bg>b{display:block}
  html[data-megulit-menu-surface=glass] .megulit-cn-dialog>.megulit-menu-bg,html[data-megulit-menu-surface=both] .megulit-cn-dialog>.megulit-menu-bg,html[data-megulit-log-surface=glass] .megulit-backlog>.megulit-menu-bg,html[data-megulit-log-surface=both] .megulit-backlog>.megulit-menu-bg,html[data-megulit-card-surface=glass] .megulit-selection-card>.megulit-menu-bg,html[data-megulit-card-surface=both] .megulit-selection-card>.megulit-menu-bg{opacity:1;background:transparent}
  html[data-megulit-menu-surface=glass] .megulit-cn-dialog>.megulit-menu-bg::after,html[data-megulit-menu-surface=both] .megulit-cn-dialog>.megulit-menu-bg::after,html[data-megulit-log-surface=glass] .megulit-backlog>.megulit-menu-bg::after,html[data-megulit-log-surface=both] .megulit-backlog>.megulit-menu-bg::after,html[data-megulit-card-surface=glass] .megulit-selection-card>.megulit-menu-bg::after,html[data-megulit-card-surface=both] .megulit-selection-card>.megulit-menu-bg::after{content:"";position:absolute;inset:0;background:var(--theme-surface,#121218);opacity:calc(var(--megulit-p-alpha,.62) * .6)}
  html[data-megulit-menu-surface=glass] .megulit-cn-dialog>.megulit-menu-bg>i,html[data-megulit-menu-surface=plain] .megulit-cn-dialog>.megulit-menu-bg>i,html[data-megulit-log-surface=glass] .megulit-backlog>.megulit-menu-bg>i,html[data-megulit-log-surface=plain] .megulit-backlog>.megulit-menu-bg>i,html[data-megulit-card-surface=glass] .megulit-selection-card>.megulit-menu-bg>i,html[data-megulit-card-surface=plain] .megulit-selection-card>.megulit-menu-bg>i{display:none}
  html[data-megulit-menu-surface=both] .megulit-cn-dialog>.megulit-menu-bg>i,html[data-megulit-log-surface=both] .megulit-backlog>.megulit-menu-bg>i,html[data-megulit-card-surface=both] .megulit-selection-card>.megulit-menu-bg>i{opacity:.55}
  .megulit-bg-surfaces{display:flex;flex-direction:column;gap:10px;margin-top:16px}.megulit-bg-surfaces>h5{margin:0;font-size:11.5px;font-weight:700;color:var(--theme-textSecondary,#7a7c82)}
  .megulit-bg-surfaces .setting-row{display:flex;align-items:center;justify-content:space-between;gap:12px}.megulit-bg-surfaces select{min-width:190px}
  /* Home settings page: the same dark rounded select with a chevron as in the Alt+T menu, not the native white box (user, 2026-11-03). */
  body:not(.megulit-ui-translation) .megulit-bg-surfaces select{-webkit-appearance:none;appearance:none;min-height:36px;padding:7px 34px 7px 12px;border-radius:10px;border:1px solid color-mix(in srgb,var(--theme-text,#eee) 14%,transparent);background:color-mix(in srgb,var(--theme-surface,#18181b) 78%,transparent) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23999' stroke-width='2.5' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 12px center;color:var(--theme-text,#e8e9ec);font:inherit;font-size:13px;cursor:pointer;transition:border-color .15s,box-shadow .15s;outline:none}
  body:not(.megulit-ui-translation) .megulit-bg-surfaces select:hover{border-color:color-mix(in srgb,var(--theme-text,#eee) 26%,transparent)}
  body:not(.megulit-ui-translation) .megulit-bg-surfaces select:focus-visible{border-color:var(--theme-primary,#e0495a);box-shadow:0 0 0 3px color-mix(in srgb,var(--theme-primary,#e0495a) 22%,transparent)}
  body:not(.megulit-ui-translation) .megulit-bg-surfaces select option{background:var(--theme-surface,#18181b);color:var(--theme-text,#e8e9ec)}
  .megulit-bg-grid .setting-label,.megulit-bg-surfaces .setting-label{white-space:nowrap}
  .megulit-cn-dialog .megulit-bg-grid{align-items:start}.megulit-cn-dialog .megulit-bg-grid>.setting-row{display:flex!important;flex-direction:column;align-items:stretch;justify-content:flex-start!important;gap:6px;height:auto!important;min-height:0!important;padding:6px 0!important}.megulit-cn-dialog .megulit-bg-grid>.setting-row>*{flex:none!important;min-height:0!important}
  .megulit-game-bg{margin:0 0 22px}.megulit-bg-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px}.megulit-bg-grid>.setting-row{display:block}.megulit-bg-grid .megulit-bg-range{display:flex;align-items:center;gap:8px}.megulit-bg-grid .megulit-bg-range input{flex:1;min-width:0}.megulit-game-bg>h4{margin:4px 0;font-size:11.5px;font-weight:700;color:var(--theme-textSecondary,#7a7c82)}
  .megulit-bg-panels{display:flex;flex-direction:column;gap:6px;margin-top:12px}.megulit-bg-panels>details{border:1px solid rgba(127,127,127,.18);border-radius:10px;padding:0 12px}
  .megulit-bg-panels>details>summary{cursor:pointer;padding:8px 0;font-size:12.5px;font-weight:700;list-style:none;display:flex;align-items:center;gap:8px;outline:none}.megulit-bg-panels>details>summary::-webkit-details-marker{display:none}
  .megulit-bg-panels>details>summary::before{content:"";width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(-45deg);transition:transform .15s;opacity:.7}.megulit-bg-panels>details[open]>summary::before{transform:rotate(45deg)}
  .megulit-bg-panels>details>.megulit-bg-grid{padding-bottom:10px}
  /* Alt+T 外观 page (buildGameLook). Labels 14px in the text colour, hints 12.5px in the picture-aware muted colour, groups
     apart by space and a hairline, value fields beside every slider. */
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look{container-type:inline-size;display:flex;flex-direction:column;gap:0;margin:0;font-size:14px;line-height:1.5}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look [hidden]{display:none!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-head{display:flex;flex-direction:column;gap:4px;margin:2px 0 14px}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-head>h4{margin:0!important;font-size:16px!important;font-weight:650!important;color:var(--theme-text,#ece6e0)!important;letter-spacing:.01em}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-head>small,.megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-bg-hint{display:block;margin:0!important;font-size:12.5px!important;line-height:1.6!important;color:var(--megulit-picture-muted,#b9b4c4)!important;text-wrap:pretty}
  /* 2026-12-07 the three cards pick the panel the sliders below change; 2026-12-08 they show the real panels, small (lookReal) */
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-pick{margin:0 0 8px;font-size:12.5px;line-height:1.55;color:var(--megulit-picture-reading,#efd49c)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-preview{position:relative;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:2px 0 6px}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-tile{all:unset;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:6px;border-radius:12px;border:1px solid color-mix(in srgb,var(--theme-text,#eee) 12%,transparent);cursor:pointer;transition:border-color .15s,background-color .15s,box-shadow .15s}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-tile:hover{border-color:color-mix(in srgb,var(--theme-text,#eee) 32%,transparent)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-tile[aria-selected=true]{border-color:var(--mgc-red,#c8323f);background:color-mix(in srgb,var(--mgc-red,#c8323f) 14%,transparent);box-shadow:0 0 0 1px var(--mgc-red,#c8323f)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-tile:focus-visible{outline:2px solid var(--mgc-red,#c8323f);outline-offset:2px}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-thumb{display:block;width:100%;aspect-ratio:16/10;border-radius:8px;background:color-mix(in srgb,var(--theme-text,#eee) 6%,transparent)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-real{position:absolute;left:0;top:0;z-index:1;display:block;border:0;margin:0;padding:0;background:transparent;pointer-events:none;transform-origin:0 0;opacity:0;transition:opacity .25s ease-out}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-real[data-ready]{opacity:1}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-tile-name{font-size:12.5px;font-weight:600;color:var(--theme-text,#ece6e0);text-align:center}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-sub{display:flex;flex-direction:column;gap:2px;margin-top:12px}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-sub>h6{margin:0!important;font-size:13px!important;font-weight:650!important;color:var(--megulit-picture-reading,#efd49c)!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-sub>small{display:block;margin:0 0 4px;font-size:12px;line-height:1.55;color:var(--megulit-picture-muted,#b9b4c4)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) :is(.megulit-look-sub,.megulit-look-group)[hidden]{display:none!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-group{display:flex;flex-direction:column;gap:2px;padding:18px 0 14px;border-top:1px solid color-mix(in srgb,var(--theme-text,#eee) 9%,transparent)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-preview+.megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-group{margin-top:12px}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-title{display:flex;align-items:center;gap:8px;margin:0 0 6px!important;font-size:15px!important;font-weight:650!important;color:var(--theme-text,#ece6e0)!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-row{display:grid!important;grid-template-columns:minmax(6.5em,9.5em) minmax(0,1fr)!important;align-items:center!important;column-gap:16px!important;min-height:42px!important;height:auto!important;margin:0!important;padding:3px 0!important;border:0!important;background:none!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-label{font-size:14px;color:var(--theme-text,#ece6e0);white-space:normal;line-height:1.35}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-row>.megulit-bg-range{display:flex!important;align-items:center;gap:12px;min-width:0;flex:none!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-row input[type=range]{flex:1 1 auto;min-width:60px;margin:0!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-num{position:relative;display:inline-flex!important;align-items:center;flex:none;width:76px;height:32px;margin:0!important;padding:0!important;border:0!important;background:none!important;cursor:text}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-num>input[type=number]{width:100%!important;min-width:0!important;height:32px!important;min-height:0!important;margin:0!important;padding:0 26px 0 8px!important;border-radius:8px!important;
   border:1px solid color-mix(in srgb,var(--theme-text,#eee) 14%,transparent)!important;background:color-mix(in srgb,var(--theme-text,#eee) 6%,transparent)!important;color:var(--theme-text,#ece6e0)!important;
   font:inherit!important;font-size:13.5px!important;font-variant-numeric:tabular-nums;text-align:right!important;box-shadow:none!important;transition:border-color .15s,background-color .15s}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-num>input[type=number]:hover{border-color:color-mix(in srgb,var(--theme-text,#eee) 26%,transparent)!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-num>input[type=number]:focus{outline:none;border-color:var(--menu-accent,#e0495a)!important;background:color-mix(in srgb,var(--menu-accent,#e0495a) 10%,transparent)!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-num>span{position:absolute;right:8px;font-size:12px;color:var(--megulit-picture-muted,#b9b4c4);pointer-events:none}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-chips{--mg-seg-cols:2;margin:0!important}
  @container (min-width:560px){.megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-chips{--mg-seg-cols:4}}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-chips>button{font-size:13px!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-more{margin:6px 0 0!important;padding:0!important;border:0!important;background:none!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-more>summary{display:inline-flex!important;margin:0!important;align-items:center;gap:8px;min-height:32px!important;padding:4px 0!important;font-size:13px!important;font-weight:600;color:var(--megulit-picture-muted,#b9b4c4)!important;list-style:none;cursor:pointer;background:none!important;border:0!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-more>summary::-webkit-details-marker{display:none}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-more>summary::after{content:"";width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-2px) rotate(45deg);transition:transform .15s}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-more[open]>summary::after{transform:translateY(1px) rotate(-135deg)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-more>summary:hover{color:var(--theme-text,#ece6e0)!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-more[open]{padding-bottom:4px!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-cap{margin:10px 0 2px;font-size:12.5px;font-weight:600;color:var(--megulit-picture-muted,#b9b4c4)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) :is(.megulit-look-choice,.megulit-look-menutext)>small{margin:0 0 10px!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-choice{margin-top:14px}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-titlebar{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-menutext .megulit-look-chips{--mg-seg-cols:3}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-menutext-line{position:absolute;left:34%;top:30%;transform:translateX(-50%);font:22px/1 var(--mg-menu-jp-font,"Yu Gothic","Meiryo",sans-serif);white-space:nowrap;color:#fff;text-shadow:0 1px 2px #000a}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-menutext-cn{position:absolute;top:calc(100% + 4px);left:0;translate:var(--mg-menu-cn-x,0px) var(--mg-menu-cn-y,0px);font-size:calc(15.84px * var(--mg-menu-cn-scale,1));line-height:1.3;font-family:var(--mg-menu-cn-font,"Microsoft YaHei",sans-serif);color:var(--mg-menu-cn-color,#fff);text-shadow:0 0 3px #000,0 0 8px #0009}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-menutext-line[data-place=side] .megulit-look-menutext-cn{top:50%;left:calc(100% + 6px);transform:translateY(-50%)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-choice-sample{position:relative;height:96px;margin:0 0 6px;border-radius:2px;overflow:hidden;background:radial-gradient(circle at 80% 20%,#f6d39a55 0 8%,transparent 30%),linear-gradient(135deg,#46557f 0%,#7d6487 55%,#b98a7c 100%)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-choice-line{position:absolute;left:50%;top:38%;transform:translateX(-50%);font:22px/1 "Yu Gothic","Meiryo",sans-serif;white-space:nowrap}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-choice-game{color:#fff;text-shadow:0 1px 2px #000a}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-choice-over{position:absolute;left:0;top:0;color:transparent;translate:var(--mg-choice-ruby-x,0px) var(--mg-choice-ruby-y,0px)}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-choice-over rt{font-size:calc(.5em * var(--mg-choice-ruby-scale,1));font-family:var(--mg-choice-ruby-font,inherit);line-height:1;color:var(--megulit-gal-color,#fffaf2);text-shadow:0 0 2px #000,0 0 1px #000}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-choice-cn{position:absolute;top:calc(100% + .1em);left:50%;transform:translateX(-50%);translate:var(--mg-choice-cn-x,0px) var(--mg-choice-cn-y,0px);white-space:nowrap;font-size:calc(17.6px * var(--mg-choice-cn-scale,1));line-height:1.2;
   font-family:var(--mg-choice-cn-font,inherit);color:var(--mg-choice-cn-color,var(--megulit-translation-color,#ffe9a8));text-shadow:0 0 3px #000,0 0 2px #000,0 0 1px #000}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-colour{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-follow{font-size:12.5px!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-follow[aria-pressed=true]{color:var(--theme-text,#ece6e0)!important;border-color:color-mix(in srgb,var(--menu-accent,#e0495a) 55%,transparent)!important}
  .megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-row>select{width:100%;min-width:0}
  @container (max-width:320px){.megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look .megulit-look-row{grid-template-columns:minmax(0,1fr)!important;row-gap:4px!important;padding:6px 0!important}.megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look-preview{grid-template-columns:minmax(0,1fr)}}
  @media (prefers-reduced-motion:reduce){.megulit-cn-dialog:not(#q1):not(#q2):not(#q3) .megulit-look *{transition:none!important}}`;
 document.head.append(style);document.body.prepend(layer);

 // Visible area of the home picture (user, 2026-11-02): crop = {x,y,zoom}. x/y are background-position percentages and
 // zoom scales the cover size, so x/y in 0..100 always keep the screen covered. The layer is the viewport plus 40px on
 // each side (blur bleed); the crop window maps the same numbers back onto the picture.
 let natural=null,naturalFor='',preview=null;
 // x/y map the picture's free travel (beyond the window plus the blur margin m) to 0..100 on each axis; at zoom 1 the
 // picture just covers window+margin on its tight axis. (Before, the 40px bleed was always covered, so the frame stopped
 // short of the edges and looked movable where it was not.)
 const geometry=(size,crop)=>{const c={x:50,y:50,zoom:1,...crop},m=Math.min(40,Math.ceil((Number(cfg.blur)||0)*2)),vw=innerWidth,vh=innerHeight,W=vw+80,H=vh+80,
  s=Math.max((vw+2*m)/size[0],(vh+2*m)/size[1])*Math.max(1,c.zoom),dw=size[0]*s,dh=size[1]*s,ox=(40-m)-(dw-vw-2*m)*c.x/100,oy=(40-m)-(dh-vh-2*m)*c.y/100;
  return {c,s,dw,dh,W,H,ox,oy,frame:{left:(40-ox)/dw,top:(40-oy)/dh,width:innerWidth/dw,height:innerHeight/dh}};};
 function place(src,crop){const c={x:50,y:50,zoom:1,...crop};layer.style.backgroundPosition=c.x+'% '+c.y+'%';const exact=src&&natural&&naturalFor===src?geometry(natural,
  c):null;if(exact){layer.style.backgroundSize=Math.ceil(exact.dw)+'px '+Math.ceil(exact.dh)+'px';layer.style.backgroundPosition=exact.ox+'px '+exact.oy+'px';return;
  }
  if(!src||!natural||naturalFor!==src){layer.style.backgroundSize='cover';if(src&&naturalFor!==src){naturalFor=src;natural=null;const im=new Image();im.onload=()=>{
   if(naturalFor!==src)return;natural=[im.naturalWidth,im.naturalHeight];paint();};im.src=src;}return;}
  const g=geometry(natural,c);layer.style.backgroundSize=Math.ceil(g.dw)+'px '+Math.ceil(g.dh)+'px';}
 addEventListener('resize',()=>{if(natural)paint();});
 // Crop window: a window of its own (like the colour window). Picking a picture previews it on the page at once; nothing
 // is saved until Confirm, and Cancel (×, Esc) puts the previous picture and area back.
 let cropBox=null;
 function cropWindow(src,crop,onOk){
  cropBox?.__cancel?.();
  const box=document.createElement('div');box.className='megulit-crop';box.dataset.noI18n='';box.setAttribute('role','dialog');cropBox=box;
  box.innerHTML='<header><span></span><button type="button" data-x>×</button></header><div class="megulit-crop-stage"><img alt=""><i></i></div><label class="megulit-crop-zoom"><span></span><input type="range" min="1" max="4" step="any"><output></output></label><small></small><footer><button type="button" data-cancel></button><button type="button" data-ok></button></footer>';
  const $=q=>box.querySelector(q),stage=$('.megulit-crop-stage'),img=$('img'),frame=$('i'),zoom=$('input'),out=$('output');
  $('header span').textContent=t('cropTitle');$('.megulit-crop-zoom span').textContent=t('zoom');$('small').textContent=t('cropHint');$('[data-cancel]').textContent=t('cancel');
   $('[data-ok]').textContent=t('ok');$('[data-x]').setAttribute('aria-label',t('cancel'));
  let c={x:50,y:50,zoom:1,...crop},size=null;const clamp=v=>Math.max(0,Math.min(100,v));
  const draw=()=>{preview={src,crop:{...c}};paint();zoom.value=String(c.zoom);out.textContent=Number((c.zoom*100).toFixed(2))+'%';if(!size)return;const g=geometry(size,
   c).frame;
   frame.style.left=g.left*100+'%';frame.style.top=g.top*100+'%';frame.style.width=g.width*100+'%';frame.style.height=g.height*100+'%';};
  // Frame position (fraction of the picture) back to background-position percentages.
  const moveTo=(left,top)=>{const g=geometry(size,c),m=Math.min(40,Math.ceil((Number(cfg.blur)||0)*2)),fx=g.dw-innerWidth-2*m,fy=g.dh-innerHeight-2*m;const ox=40-left*g.dw,
   oy=40-top*g.dh;c.x=fx>0.5?clamp(((40-m)-ox)/fx*100):50;c.y=fy>0.5?clamp(((40-m)-oy)/fy*100):50;draw();};
  // Clicking anywhere on the picture centres the frame there and keeps dragging from that point.
  stage.addEventListener('pointerdown',e=>{if(!size||e.target===frame)return;const r=stage.getBoundingClientRect(),g=geometry(size,c).frame;moveTo((e.clientX-r.left)/r.width-g.width/2,
   (e.clientY-r.top)/r.height-g.height/2);frame.dispatchEvent(new PointerEvent('pointerdown',{clientX:e.clientX,clientY:e.clientY,pointerId:e.pointerId,bubbles:true}));
   });
  const finish=ok=>{if(cropBox!==box)return;cropBox=null;box.remove();removeEventListener('keydown',key,true);preview=null;if(ok)onOk({x:Math.round(c.x*10)/10,y:Math.round(c.y*10)/10,
   zoom:Math.round(c.zoom*10000)/10000});paint();};
  const key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(false);}};addEventListener('keydown',key,true);box.__cancel=()=>finish(false);
  $('[data-x]').onclick=$('[data-cancel]').onclick=()=>finish(false);$('[data-ok]').onclick=()=>finish(true);
  zoom.oninput=()=>{const g=size&&geometry(size,c).frame;c.zoom=Number(zoom.value);if(g){const n=geometry(size,c).frame;moveTo(g.left+(g.width-n.width)/2,g.top+(g.height-n.height)/2);
   }else draw();};
  stage.addEventListener('wheel',e=>{e.preventDefault();zoom.value=String(Math.max(1,Math.min(4,c.zoom*(e.deltaY<0?1.08:1/1.08))));zoom.oninput();},{passive:false});
  frame.addEventListener('pointerdown',e=>{if(!size)return;e.preventDefault();try{frame.setPointerCapture(e.pointerId);}catch{}const r=stage.getBoundingClientRect(),
   g=geometry(size,c).frame,sx=e.clientX,sy=e.clientY;frame.classList.add('megulit-dragging');
   const move=ev=>moveTo(g.left+(ev.clientX-sx)/r.width,g.top+(ev.clientY-sy)/r.height),up=()=>{frame.classList.remove('megulit-dragging');frame.removeEventListener('pointermove',
    move);frame.removeEventListener('pointerup',up);};frame.addEventListener('pointermove',move);frame.addEventListener('pointerup',up);});
  const head=$('header');head.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;e.preventDefault();try{head.setPointerCapture(e.pointerId);
   }catch{}const r=box.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;
   const move=ev=>{box.style.left=Math.max(8,Math.min(ev.clientX-dx,innerWidth-r.width-8))+'px';box.style.top=Math.max(8,Math.min(ev.clientY-dy,innerHeight-r.height-8))+'px';
    },up=()=>{head.removeEventListener('pointermove',move);head.removeEventListener('pointerup',up);};head.addEventListener('pointermove',move);head.addEventListener('pointerup',
    up);});
  /* 2026-12-06: over a game, centred on the game's monitor (gal.js gameScreen), not on the desktop-wide layer */
  img.onload=()=>{size=[img.naturalWidth,img.naturalHeight];const a=b.gameScreen?.()||{left:0,top:0,width:innerWidth,height:innerHeight},maxW=Math.min(520,a.width-80),maxH=Math.min(320,a.height-260),k=Math.min(maxW/size[0],maxH/size[1]);
   stage.style.width=Math.round(size[0]*k)+'px';stage.style.height=Math.round(size[1]*k)+'px';
   box.style.left=Math.max(a.left+8,a.left+(a.width-box.offsetWidth)/2)+'px';box.style.top=Math.max(a.top+8,a.top+(a.height-box.offsetHeight)/2)+'px';draw();};
  document.body.append(box);img.src=src;draw();
 }
 function paint(){
  const root=document.documentElement;
  root.classList.toggle('megulit-glass',!!(preview||image)&&cfg.glass);
  const shown=preview?preview.src:image,crop=preview?preview.crop:cfg.crop;root.classList.toggle('megulit-has-bg',!!shown);
  /* the picture is a data URL of several MB: given to the style only when it changes (paint() runs with every slider step) */
  if(layer.__shown!==shown){layer.__shown=shown;layer.style.backgroundImage=shown?'url("'+shown+'")':'';}place(shown,crop);
  // Dimming is a dark overlay drawn over the picture; blur and saturation are filters on the picture itself.
  layer.style.filter=image?'blur('+cfg.blur+'px) saturate('+cfg.saturate+'%) brightness('+(100-cfg.dim)+'%)':'';
  root.style.setProperty('--megulit-glass-blur',cfg.glassBlur+'px');root.style.setProperty('--megulit-glass-alpha',String(cfg.glassAlpha/100));
  for(const p of PANELS){const v=gcfg.panels[p];root.style.setProperty('--megulit-'+p+'-glass-blur',(Number(v.glassBlur)||0)+'px');root.style.setProperty('--megulit-'+p+'-glass-bright',
   String(1-(Number(v.glassDim)||0)/100));root.style.setProperty('--megulit-'+p+'-glass-sat',String((Number.isFinite(Number(v.glassSaturate))?Number(v.glassSaturate):100)/100));
   root.style.setProperty('--megulit-'+p+'-alpha',String(v.alpha/100));root.style.setProperty('--megulit-'+p+'-radius',v.radius+'px');root.style.setProperty('--megulit-'+p+'-border',
   String(v.border/100));}root.style.setProperty('--megulit-panel-glass',(Number(gcfg.glassBlur)||0)+'px');for(const k of ['menu','log','card'])root.dataset['megulit'+k[0].toUpperCase()+k.slice(1)+'Surface']=['image',
   'glass','both','plain'].includes(gcfg.surfaces?.[k])?gcfg.surfaces[k]:'image';renderMenuImage();
 }
 // The in-game menu's picture is rendered once, small and already blurred/dimmed (a blurred picture needs no detail),
 // and used as a plain image: opening the menu no longer decodes the full picture and runs a live blur, which made the
 // background appear only after the menu was already open.
 // Each panel has its own blur/dim/saturation; panels with equal values share one rendered picture.
 const panelImages=new Map(),panelKeys={};let menuTimer=0,pictureRequest=0,pictureSource='',sourceVersion=0;
 // The nonlinear sRGB branch bounds WCAG luminance even in the linear toe. Its weighted power mean
 // gives an equivalent grey that also bounds mixes with a neutral tint and a white game pixel.
 const gamma=Array.from({length:256},(_,i)=>((i+14.025)/269.025)**2.4);
 function pictureBrightness(data,i){
  const l=.2126*gamma[data[i]]+.7152*gamma[data[i+1]]+.0722*gamma[data[i+2]];
  return Math.max(0,Math.ceil(269.025*l**(1/2.4)-14.025-1e-6));
 }
 const BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
 function preparePicture(pixels){
  const {data}=pixels,histogram=new Uint32Array(256);
  let peak=0,channelPeak=0;
  for(let i=0;i<data.length;i+=4){const value=pictureBrightness(data,i);histogram[value]++;peak=Math.max(peak,value);channelPeak=Math.max(channelPeak,data[i],data[i+1],data[i+2]);}
  let median=0,seen=histogram[0];while(seen<data.length/8)seen+=histogram[++median];
  // Near-black photos keep the ink tint. Darker midtones use a neutral grey backing nearer their own shade.
  // Return to the ink tint for daylight photos to keep their usual translucency.
  const tint=pictureInkTint+Math.round(35*Math.max(0,Math.min(1,(median-16)/12,(96-median)/48)));
  // Bound luminance and vivid channels together. Allow 25% headroom for colour
  // (e.g. dark blue), using the same bound on both sides of the threshold.
  const exposurePeak=Math.max(peak,channelPeak/1.25);
  if(exposurePeak<=pictureLimit)return {peak,tint};
  /* the dither can round a channel up by one level: keep the bound the readability composite (reader-panels.js) relies on */
  // Apply a single exposure to the entire picture. Per-pixel compression flattened all
  // midtones and highlights into a narrow band and changed colours along object edges.
  const gain=pictureLimit/exposurePeak,width=pixels.width||1;
  for(let j=0,i=0;i<data.length;j++,i+=4){
   const x=j%width,y=(j/width)|0,threshold=(BAYER[(y&3)*4+(x&3)]+.5)/16;
   for(let channel=i;channel<i+3;channel++){const exact=data[channel]*gain,low=Math.floor(exact);data[channel]=exact-low>threshold?low+1:low;}
  }
  return {peak:pictureLimit+1,tint,compressed:true};
 }
 function revokePicture(picture){URL.revokeObjectURL(picture.url);if(picture.readable!==picture.url)URL.revokeObjectURL(picture.readable);}
 /* 2026-12-07 the picture is rendered as large as a panel can show it: enough to cover the whole screen in device pixels (no panel is
    larger), never above the picture's own size. It was 640 px wide and stretched two to three times over a panel, which blurred
    detail at blur 0 and blew JPEG blocks up into patches. The blur radius scales with it, so a value looks the same as before. */
 function pictureWidth(img){const dpr=window.devicePixelRatio||1,sw=(screen?.width||innerWidth)*dpr,sh=(screen?.height||innerHeight)*dpr;
  const cover=Math.max(sw/img.naturalWidth,sh/img.naturalHeight)*img.naturalWidth;return Math.max(1,Math.round(Math.min(img.naturalWidth,Math.max(640,cover),4096)));}
 async function renderPicture(img,v){
  const w=pictureWidth(img),h=Math.max(1,Math.round(img.naturalHeight*w/img.naturalWidth)),blur=v.blur*.8*w/640,pad=Math.ceil(blur*2);
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.filter='blur('+blur+'px) saturate('+v.saturate+'%) brightness('+(100-v.dim)+'%)';
  ctx.drawImage(img,-pad,-pad,w+pad*2,h+pad*2);
  const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
  if(!blob)return;
  const url=URL.createObjectURL(blob);let readable=url;
  try{
   const decoded=new Image();decoded.src=url;await decoded.decode();
   // Measure the same JPEG pixels the pane displays, including encoding and the user's effects.
   ctx.filter='none';ctx.drawImage(decoded,0,0);
   const pixels=ctx.getImageData(0,0,w,h),{peak,tint,compressed}=preparePicture(pixels);
   if(compressed){
    ctx.putImageData(pixels,0,0);
    const safe=await new Promise(r=>canvas.toBlob(r,'image/png'));
    if(!safe)throw Error('Panel picture could not be encoded');
    readable=URL.createObjectURL(safe);const prepared=new Image();prepared.src=readable;await prepared.decode();
   }
   return {url,readable,peak,tint,w,h};
  }catch(error){revokePicture({url,readable});throw error;}
 }
 /* 2026-12-14 (owner: 「调整 alt+t 菜单非常卡 很卡」): baking a panel picture costs 150-200 ms of this page's time (the canvas, two PNG
    encodes and a pass over every pixel), and it ran at every pause of a drag on 背景模糊 / 背景变暗 / 饱和度. While a slider is held
    (b.pictureLive) nothing is baked: the panel shows the picture it has, and a CSS filter on that layer adds what the slider changed
    since (a further blur adds in quadrature; a lighter blur than the baked one starts from the original picture). One bake follows
    on release and takes the filter's place. */
 const LIVE_LAYERS={menu:'.megulit-cn-dialog>.megulit-menu-bg>i',log:'.megulit-backlog>.megulit-menu-bg>i',card:'.megulit-selection-card>.megulit-menu-bg>i'};
 function showLive(p,v,base,picture,source){
  for(const el of document.querySelectorAll(LIVE_LAYERS[p])){
   const W=el.offsetWidth,H=el.offsetHeight;if(!W||!H||!picture?.w)continue;
   const s=Math.max(W/picture.w,H/picture.h),cover=picture.w*s,px=b=>Math.max(0,Number(b)||0)*.8*cover/640;
   const sharper=Number(v.blur)<Number(base.blur),blur=sharper?px(v.blur):Math.sqrt(Math.max(0,px(v.blur)**2-px(base.blur)**2)),pad=Math.ceil(blur*2);
   const bright=sharper?(100-v.dim)/100:(100-v.dim)/Math.max(1,100-base.dim),sat=sharper?v.saturate/100:v.saturate/Math.max(1,base.saturate);
   const st=el.style;st.setProperty('filter',`blur(${blur.toFixed(2)}px) brightness(${bright.toFixed(4)}) saturate(${sat.toFixed(4)})`,'important');
   st.setProperty('inset',-pad+'px','important');st.setProperty('background-size',`${cover.toFixed(1)}px ${(picture.h*s).toFixed(1)}px`,'important');
   if(sharper){if(el.__liveSource!==source){el.__liveSource=source;st.setProperty('background-image','url("'+source+'")','important');}}
   else if(el.__liveSource){el.__liveSource=null;st.removeProperty('background-image');}
  }
 }
 function clearLive(p){for(const el of document.querySelectorAll(LIVE_LAYERS[p])){el.__liveSource=null;for(const k of ['filter','inset','background-size','background-image'])el.style.removeProperty(k);}}
 function dropPanelImages(){
  const used=new Set(Object.values(panelKeys));
  for(const [key,picture] of panelImages)if(!used.has(key)){revokePicture(picture);panelImages.delete(key);}
 }
 function showPanelPicture(p,key,picture){
  const root=document.documentElement,prefix='--megulit-'+p+'-';
  panelKeys[p]=key;clearLive(p);
  if(picture){
   root.style.setProperty(prefix+'image','url("'+picture.url+'")');
   root.style.setProperty(prefix+'readable-image','url("'+picture.readable+'")');
   root.style.setProperty(prefix+'picture-peak',String(picture.peak));
   root.style.setProperty(prefix+'picture-tint',String(picture.tint));
  }else{
   for(const name of ['image','readable-image','picture-peak','picture-tint'])root.style.removeProperty(prefix+name);
  }
  root.toggleAttribute('data-megulit-'+p+'-picture',!!picture);
 }
 function renderMenuImage(){
  const source=gcfg.custom&&gameImage?gameImage:imageHome(),settings=gcfg.panels,request=++pictureRequest;
  clearTimeout(menuTimer);
  if(!source){pictureSource='';for(const p of PANELS)showPanelPicture(p,'');dropPanelImages();return;}
  if(source!==pictureSource){pictureSource=source;sourceVersion++;}
  const keys=PANELS.map(p=>{const {blur,dim,saturate}=settings[p];return [sourceVersion,blur,dim,saturate].join('|');});
  if(PANELS.every((p,i)=>panelKeys[p]===keys[i])){for(const p of PANELS)clearLive(p);dropPanelImages();return;}
  if(b.pictureLive){let all=true;for(const [i,p] of PANELS.entries()){if(panelKeys[p]===keys[i]){clearLive(p);continue;}const was=(panelKeys[p]||'').split('|'),picture=panelImages.get(panelKeys[p]);
    if(!picture||was[0]!==String(sourceVersion)){all=false;continue;}showLive(p,settings[p],{blur:was[1],dim:was[2],saturate:was[3]},picture,source);}
   if(all)return;}
  menuTimer=setTimeout(async()=>{
   try{
    const img=new Image();img.src=source;await img.decode();
    for(const [i,p] of PANELS.entries()){
     if(request!==pictureRequest)return;
     const key=keys[i];let picture=panelImages.get(key);
     if(!picture){
      picture=await renderPicture(img,settings[p]);
      if(!picture)continue;
      if(request!==pictureRequest){revokePicture(picture);return;}
      panelImages.set(key,picture);
     }
     showPanelPicture(p,key,picture);
    }
   }catch{}finally{if(request===pictureRequest)dropPanelImages();}
  },120);
 }
 const imageHome=()=>image||homeDefault;
 function save(){try{localStorage.setItem(KEY,JSON.stringify(cfg));}catch{}paint();}
 async function load(){try{const r=await b.v4Request('backgroundGet',{});/* the built-in home picture is only for the panels, never the reader's own backdrop */homeDefault=r.builtIn?r.image||'':'';
  image=r.builtIn?'':r.image||'';}catch{image='';homeDefault='';}try{gameImage=(await b.v4Request('backgroundGet',{slot:'game'})).image||'';}catch{gameImage='';
  }paint();refreshMenu();refreshGameMenu();}

 // Section in the menu's Misc tab, built when the menu is open (same approach as the game-folder section).
 let menu=null;
 function refreshMenu(){if(!menu)return;for(const node of menu.querySelectorAll('[data-bg-copy]')){const text=t(node.dataset.bgCopy);if(node.textContent!==text)node.textContent=text;
  }menu.querySelector('[data-bg-state]').textContent=image?t('set'):t('none');const adj=menu.querySelector('[data-bg-adjust]');if(adj)adj.hidden=!image;for(const input of menu.querySelectorAll('[data-bg-key]')){
  const k=input.dataset.bgKey;if(input.type==='checkbox')input.checked=!!cfg[k];else input.value=cfg[k];const out=input.parentElement.querySelector('output');if(out)out.textContent=cfg[k]+(k==='blur'||k==='glassBlur'?' px':'%');
  }}
 function buildMenu(misc){
  menu=document.createElement('section');menu.className='megulit-bg-menu';menu.dataset.noI18n='';
  const el=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;};
  const row=(copy,control,hint)=>{const r=el('div','setting-row svelte-1u31gb4'),l=el('div','setting-label svelte-1u31gb4'),s=el('span');s.dataset.bgCopy=copy;s.textContent=t(copy);
   l.append(s);if(hint)l.append(hint);r.append(l,control);return r;};
  const state=el('small','megulit-bg-hint');state.dataset.bgState='';
  const actions=el('div','megulit-bg-actions');
  const pick=el('button');pick.type='button';pick.dataset.bgCopy='pick';pick.textContent=t('pick');
  pick.onclick=async()=>{try{const file=await window.__TAURI_INTERNALS__.invoke('plugin:dialog|open',{options:{multiple:false,directory:false,filters:[{name:'Image',
   extensions:['png','jpg','jpeg','webp','gif','bmp']}]}});if(typeof file!=='string'||!file)return;const peek=await b.v4Request('backgroundPeek',{path:file});cropWindow(peek.image,
   {x:50,y:50,zoom:1},async crop=>{try{await b.v4Request('backgroundSet',{path:file});image=peek.image;cfg.crop=crop;save();refreshMenu();}catch(e){state.textContent=String(e.message||e);
   }});}catch(e){state.textContent=String(e.message||e);}};
  const adjust=el('button');adjust.type='button';adjust.dataset.bgCopy='adjust';adjust.dataset.bgAdjust='';adjust.textContent=t('adjust');adjust.onclick=()=>{if(image)cropWindow(image,
   cfg.crop,crop=>{cfg.crop=crop;save();});};
  const clear=el('button');clear.type='button';clear.dataset.bgCopy='clear';clear.textContent=t('clear');clear.onclick=async()=>{try{await b.v4Request('backgroundClear',
   {});}catch{}image='';cfg={...defaults};save();refreshMenu();};
  actions.append(adjust,pick,clear);
  const slider=(k,min,max)=>{const box=el('div','megulit-bg-range');const i=el('input');i.type='range';i.min=min;i.max=max;i.step='any';i.dataset.bgKey=k;i.oninput=()=>{
   cfg[k]=Number(Number(i.value).toFixed(2));save();refreshMenu();};box.append(i,el('output'));return row(k,box);};
  // The app's own switch: only the switch toggles, the label text does not.
  const sw=el('label','switch svelte-1u31gb4'),gi=el('input','svelte-1u31gb4');gi.type='checkbox';gi.dataset.bgKey='glass';gi.onchange=()=>{cfg.glass=gi.checked;
   save();};sw.append(gi,el('span','switch-track svelte-1u31gb4'));
  const desc=el('small','megulit-bg-hint');desc.dataset.bgCopy='text';desc.textContent=t('text');
  const pic=row('picture',actions,desc);pic.querySelector('.setting-label').append(state);
  menu.append(pic,slider('blur',0,40),slider('dim',0,85),slider('saturate',0,200),row('glass',sw),slider('glassBlur',0,40),slider('glassAlpha',10,95));
  misc.append(menu);buildGameMenu(menu);refreshMenu();
 }
 // The Alt+T menu's own section in its Misc tab: picture (shared) and the menu's effect values.
 // inGame: the Alt+T menu's copy (effects only; the separate picture is chosen on the home settings page).
 function buildGameMenu(misc,inGame=false){
  const box=document.createElement('section');box.className='megulit-bg-menu megulit-game-bg';box.dataset.noI18n='';
  const el=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;};
  const h=el('h4');h.dataset.bgCopy='gameTitle';const desc=el('small','megulit-bg-hint');desc.dataset.bgCopy='gameText';const state=el('small','megulit-bg-hint');state.dataset.bgState='';
  const actions=el('div','megulit-bg-actions'),pick=el('button'),clear=el('button');pick.type=clear.type='button';pick.dataset.bgCopy='pick';clear.dataset.bgCopy='clear';
  pick.onclick=async()=>{try{const file=await window.__TAURI_INTERNALS__.invoke('plugin:dialog|open',{options:{multiple:false,directory:false,filters:[{name:'Image',
   extensions:['png','jpg','jpeg','webp','gif','bmp']}]}});if(typeof file!=='string'||!file)return;await b.v4Request('backgroundSet',{path:file,slot:'game'});gcfg.custom=true;
   saveGame();await load();}catch(e){state.textContent=String(e.message||e);}};
  clear.onclick=async()=>{try{await b.v4Request('backgroundClear',{slot:'game'});}catch{}gameImage='';gcfg={...gcfg,custom:false};saveGame();};
  actions.append(pick,clear);
  const row=(copy,control)=>{const r=el('div','setting-row svelte-1u31gb4'),l=el('div','setting-label svelte-1u31gb4'),s=el('span');s.dataset.bgCopy=copy;l.append(s);
   r.append(l,control);return r;};
  const slider=(p,k,min,max)=>{const range=el('div','megulit-bg-range'),i=el('input');i.type='range';i.min=min;i.max=max;i.step='any';i.dataset.gamePanel=p;i.dataset.gameKey=k;
   i.oninput=()=>{gcfg.panels[p][k]=Number(Number(i.value).toFixed(2));saveGame();};range.append(i,el('output'));return row(k,range);};
  // The app's own switch: on = a separate picture for in-game panels, off = follow the home picture.
  const sw=el('label','switch svelte-1u31gb4'),ci=el('input','svelte-1u31gb4');ci.type='checkbox';ci.dataset.gameKey='custom';ci.onchange=()=>{gcfg.custom=ci.checked;
   saveGame();};sw.append(ci,el('span','switch-track svelte-1u31gb4'));
  const pic=row('picture',actions);pic.querySelector('.setting-label').append(state);h.after(desc);
  // The same six sliders for each panel, in a group that expands (user, 2026-11-03).
  const grid=el('div','megulit-bg-panels');for(const [p,copy] of [['menu','menuSurface'],['log','logSurface'],['card','cardSurface']]){const group=el('details'),sum=el('summary'),
   g=el('div','megulit-bg-grid');sum.dataset.bgCopy=copy;g.append(slider(p,'blur',0,40),slider(p,'dim',0,85),slider(p,'saturate',0,200),slider(p,'alpha',20,100),slider(p,
   'radius',0,28),slider(p,'border',0,40),slider(p,'glassBlur',0,40),slider(p,'glassDim',0,85),slider(p,'glassSaturate',0,200));group.append(sum,g);grid.append(group);
   }
  // Each in-game panel picks its own background: picture, frosted glass, both, or a plain tint (user, 2026-11-02).
  const surf=el('div','megulit-bg-surfaces'),surfHead=el('h5');surfHead.dataset.bgCopy='surfaces';const surfTip=el('small','megulit-bg-hint');surfTip.dataset.bgCopy='glassTip';
   surf.append(surfHead,surfTip);
  for(const [k,copy] of [['menu','menuSurface'],['log','logSurface'],['card','cardSurface']]){const select=el('select');select.dataset.gameSurface=k;for(const [v,
   c] of [['image','modeImage'],['glass','modeGlass'],['both','modeBoth'],['plain','modePlain']]){const o=new Option('',v);o.dataset.bgCopy=c;select.add(o);}select.onchange=()=>{
   gcfg.surfaces={...gameDefaults.surfaces,...gcfg.surfaces,[k]:select.value};saveGame();};surf.append(row(copy,select));}
  if(inGame){buildGameLook(misc);return;}
  else{box.append(h,desc,row('custom',sw),pic,grid,surf);misc.append(box);}refreshGameMenu();
 }
 /* 2026-11-28 (user: alt+t现在的外观设置还是非常不好用啊 很拥挤 而且 易读性很差): the Alt+T 外观 page is laid out by panel. Each
    panel is one group: background as chips, the three everyday sliders, and its picture and glass sliders under 更多. Every
    slider row is label | slider | value, and the value is a number field that can be typed into. The strip at the top shows
    the three panels with their current values and repaints as they change. Same controls, data attributes and storage
    as before (data-game-panel / data-game-key / data-game-surface, localStorage megulit-menu-background). */
 /* 2026-12-07 (owner: 「这三个模块根本就没发生任何变化 在这我也不知道到底在展示什么」「更多……非常乱不知道在干啥」): the three cards at the
    top pick the panel the rows below change. Below: that panel's background style, then only the groups of sliders that style uses, each with one line on what
    it changes; no 更多. Same controls, data attributes and storage as before (data-game-panel / data-game-key / data-game-surface,
    localStorage megulit-menu-background). */
 let lookPanel='menu';
 const LOOK_RANGES={blur:[0,40],dim:[0,85],saturate:[0,200],alpha:[20,100],radius:[0,28],border:[0,40],glassBlur:[0,40],glassDim:[0,85],glassSaturate:[0,200]};
 const lookLang=()=>window.__megulitI18n?.get?.()||'zh';
 function buildGameLook(misc){
  const P=window.MeguPanelLook;
  const el=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;};
  const copy=(tag,cls,key)=>{const n=el(tag,cls);n.dataset.bgCopy=key;return n;};
  const shared=(tag,cls,words)=>{const n=el(tag,cls);n.__lookWords=words;return n;};
  const box=el('section','megulit-bg-menu megulit-game-bg megulit-look');box.dataset.noI18n='';
  const source=el('small','megulit-bg-hint');source.dataset.gameSource='';
  const head=el('div','megulit-look-head');head.append(copy('h4','','gameTitle'),copy('small','megulit-bg-hint','gameText'),source);
  const preview=el('div','megulit-look-preview');preview.setAttribute('role','tablist');
  for(const [p,c] of LOOK_PANELS){const tile=el('button','megulit-look-tile');tile.type='button';tile.dataset.lookTile=p;tile.setAttribute('role','tab');
   const thumb=el('span','megulit-look-thumb');thumb.setAttribute('aria-hidden','true');tile.append(thumb,copy('span','megulit-look-tile-name',c));tile.onclick=()=>{lookPanel=p;refreshGameMenu();};preview.append(tile);}
  box.append(head,shared('p','megulit-look-pick',P?.WORDS.pick),preview);
  const unit=k=>k==='blur'||k==='radius'||k==='glassBlur'?'px':'%';
  const slider=(p,k)=>{const [min,max]=LOOK_RANGES[k],row=el('div','setting-row megulit-look-row'),range=el('div','megulit-bg-range'),i=el('input'),value=el('label','megulit-look-num'),n=el('input'),u=el('span');
   i.type='range';i.min=min;i.max=max;i.step='any';i.dataset.gamePanel=p;i.dataset.gameKey=k;
   n.type='number';n.min=min;n.max=max;n.step=1;n.inputMode='numeric';n.dataset.numPanel=p;n.dataset.numKey=k;u.textContent=unit(k);
   const set=v=>{v=Number(v);if(!Number.isFinite(v)){refreshGameMenu();return;}v=Math.min(max,Math.max(min,v));gcfg.panels[p][k]=Number(v.toFixed(2));saveGame();};
   i.oninput=()=>set(i.value);n.onchange=()=>set(n.value===''?NaN:n.value);
   /* Enter applies the typed value at once; change alone waits for the field to lose focus. */
   n.onkeydown=e=>{if(e.key==='Enter'){set(n.value===''?NaN:n.value);n.select();}};
   value.append(n,u);range.append(i,value);row.append(copy('span','megulit-look-label',k),range);return row;};
  for(const [p,c] of LOOK_PANELS){const group=el('section','megulit-look-group');group.dataset.lookGroup=p;group.setAttribute('role','tabpanel');
   const row=el('div','setting-row megulit-look-row megulit-look-surface'),chips=el('div','mg-subtabs megulit-look-chips'),select=el('select');chips.setAttribute('role','tablist');
   select.dataset.gameSurface=p;select.hidden=true;select.tabIndex=-1;select.setAttribute('aria-hidden','true');
   for(const [v,cc] of LOOK_MODES){const option=new Option(t(cc),v);option.dataset.bgCopy=cc;select.add(option);const chip=copy('button','',cc);chip.type='button';chip.dataset.surfacePick=v;chip.setAttribute('role','tab');
    chip.onclick=()=>{select.value=v;select.dispatchEvent(new Event('change'));};chips.append(chip);}
   select.onchange=()=>{gcfg.surfaces={...gameDefaults.surfaces,...gcfg.surfaces,[p]:select.value};saveGame();};
   chips.append(select);row.append(shared('span','megulit-look-label',P?.WORDS.style),chips);
   group.append(copy('h5','megulit-look-title',c),row);
   for(const g of P?.GROUPS||[]){const sub=el('div','megulit-look-sub');sub.dataset.lookSub=g.id;sub.append(shared('h6','',g.title),shared('small','',g.note),...g.keys.map(k=>slider(p,k)));group.append(sub);}
   box.append(group);}
  misc.prepend(box);refreshGameMenu();
 }
 /* the cards */
 function paintLook(box){const P=window.MeguPanelLook;if(!P)return;const lang=lookLang();
  for(const node of box.querySelectorAll('*')){if(!node.__lookWords)continue;const text=P.word(node.__lookWords,lang);if(node.textContent!==text)node.textContent=text;}
  for(const tile of box.querySelectorAll('[data-look-tile]')){const on=String(tile.dataset.lookTile===lookPanel);if(tile.getAttribute('aria-selected')!==on)tile.setAttribute('aria-selected',on);}
  for(const group of box.querySelectorAll('.megulit-look-group[data-look-group]')){const p=group.dataset.lookGroup;group.hidden=p!==lookPanel;
   const uses=P.USES[gcfg.surfaces?.[p]]||P.USES.image;for(const sub of group.querySelectorAll('[data-look-sub]'))sub.hidden=!uses.includes(sub.dataset.lookSub);}
  lookReal(box.querySelector('.megulit-look-preview'));
 }
 /* 2026-12-08 (owner: 「这都是假的 我要真实的」): the cards show the real panels, small. One page, web/reader/panel-preview.html (the
    same page as the Settings preview, loading this reader's own modules), draws all three at once, each fitted into its card; it lies
    over the three cards and cannot be clicked or focused, so the cards under it stay the buttons and nothing reaches the game. The
    panels are drawn on a 1120×700 game screen per card, then the page is scaled down to the cards as a whole. Every change of a slider
    here is handed to it at once (one at a time; the latest wins).
    2026-12-10 (review: every menu paid about 1.5 s of page work, one task about 240 ms, the first time it showed 外观): the page is
    made once for the whole overlay session. It starts the first time 外观 comes on screen, after the menu has finished opening and
    the page is idle, so it never shares the opening with the menu; the cards show their plain fill until it fades in. When the menu
    closes the page is parked, hidden (moveBefore keeps an iframe's document; a hidden iframe draws nothing), and the next 外观 moves
    it back. An Alt+T menu that never opens 外观 loads nothing more. */
 const LOOK_SCREEN=700,THEME_VARS=['--theme-primary','--theme-background','--theme-surface','--theme-border','--theme-text','--theme-textSecondary'];
 let lookPage=null;
 function lookReal(grid){
  if(!grid||document.body.classList.contains('megulit-panel-preview'))return;
  if(grid.__real){grid.__real();return;}
  const sized=new ResizeObserver(()=>{if(lookPage?.grid===grid)lookPage.update();});sized.observe(grid);
  /* on screen, the grid is in its menu (a menu opening on 外观 builds the page before it is put in the dialog). A page kept from an
     earlier menu moves in as soon as the grid is shown, without waiting for the observer's first report (on a busy machine that came
     seconds late and the cards stayed empty) */
  let entered=false;
  const enter=()=>{if(entered)return;entered=true;seen.disconnect();const dialog=grid.closest('dialog');
   /* parked as the menu closes (its open attribute goes in the same task as close(); the close event can come after the fold-away removed it) */
   const closed=new MutationObserver(()=>{if(dialog.open)return;closed.disconnect();sized.disconnect();if(lookPage?.grid===grid)lookPage.park();});
   if(dialog)closed.observe(dialog,{attributes:true,attributeFilter:['open']});(lookPage||=lookPageMake()).enter(grid,dialog);};
  const seen=new IntersectionObserver(entries=>{if(entries.at(-1)?.isIntersecting)enter();});seen.observe(grid);
  /* the grid is built before its menu is shown and its page shows during the unfold: look each frame until the menu has finished
     opening (menu-layout.js: surfacePending, then megulit-menu-enter; about 1.2 s at most), after that the observer covers tab changes */
  if(lookPage?.kept){const look=n=>{if(entered||!grid.isConnected&&n>0)return;const d=grid.closest('dialog');if(d?.open&&grid.checkVisibility()){enter();return;}
   if(n>10&&d?.open&&!d.dataset.surfacePending&&!d.classList.contains('megulit-menu-enter')||n>600)return;requestAnimationFrame(()=>look(n+1));};look(0);}
  grid.__real=()=>{if(lookPage?.grid===grid)lookPage.update();};
 }
 function lookPageMake(){
  let frame=null,want=false,busy=false,shelf=null;
  /* the page, once it has loaded the modules. Moving the 外观 page in the menu reloads it, so this is asked again each time */
  const page=()=>new Promise(resolve=>{const now=()=>{const p=frame?.contentWindow?.__megulitPanelPreview;return p?.ready?p:null;};
   const done=()=>{if(frame?.isConnected&&!now())return;removeEventListener('megulit-panel-preview',done);resolve(now());};addEventListener('megulit-panel-preview',done);done();});
  const mount=grid=>{frame=document.createElement('iframe');frame.className='megulit-look-real';frame.src='panel-preview.html';frame.tabIndex=-1;frame.title='';frame.setAttribute('aria-hidden','true');frame.setAttribute('inert','');
   frame.addEventListener('load',()=>{delete frame?.dataset.ready;self.update();});grid.append(frame);};
  /* the menu has finished opening (menu-layout.js: surfacePending, then megulit-menu-enter with its unfold), two frames on, then idle */
  /* bounded: the menu ends its own opening within about 1.2 s (interaction.js 700 ms, menu-layout.js 450 ms); past 1.5 s it starts
     anyway, and an idle period that does not come is waited for 1 s at most */
  const afterOpening=(dialog,go)=>{const t0=performance.now(),settled=()=>performance.now()-t0>1500||!dialog?.isConnected||!dialog.dataset.surfacePending&&!dialog.classList.contains('megulit-menu-enter')&&!dialog.getAnimations().length;
   const wait=n=>requestAnimationFrame(()=>!settled()?wait(0):n<2?wait(n+1):requestIdleCallback(go,{timeout:1000}));wait(0);};
  /* the three cards' boxes, in the grid's own pixels (the menu may be scaled as a whole), and the scale that makes a card LOOK_SCREEN tall */
  const layout=grid=>{const thumbs=[...grid.querySelectorAll('[data-look-tile] .megulit-look-thumb')];if(thumbs.length!==3||!thumbs[0].offsetHeight)return null;
   const z=thumbs[0].offsetHeight/LOOK_SCREEN,x0=Math.min(...thumbs.map(t=>t.offsetLeft)),y0=thumbs[0].offsetTop,x1=Math.max(...thumbs.map(t=>t.offsetLeft+t.offsetWidth));
   return {z,left:x0,top:y0,w:(x1-x0)/z,h:LOOK_SCREEN,cells:thumbs.map(t=>({kind:t.parentElement.dataset.lookTile,x:(t.offsetLeft-x0)/z,y:0,w:t.offsetWidth/z,h:LOOK_SCREEN,r:(parseFloat(getComputedStyle(t).borderTopLeftRadius)||0)/z}))};};
  const placed=()=>!!frame&&!!self.grid&&frame.parentElement===self.grid;
  const run=async()=>{if(busy)return;busy=true;try{while(want&&placed()){want=false;const own=frame,view=await page(),L=placed()&&layout(self.grid);if(!view||own!==frame||!L)continue;
   const size=[Math.round(L.w)+'px',Math.round(L.h)+'px',`translate(${L.left}px,${L.top}px) scale(${L.z.toFixed(5)})`];
   if(own.style.width!==size[0])own.style.width=size[0];if(own.style.height!==size[1])own.style.height=size[1];if(own.style.transform!==size[2])own.style.transform=size[2];
   /* the page's colour scheme is the frame's own: when they differ the browser paints the frame opaque */
   const css=getComputedStyle(document.documentElement);
   /* moving the 外观 page reloads the frame: what was asked of the page it had never answers, so stop waiting when it goes (its load asks again) */
   const win=own.contentWindow,gone=new Promise(r=>win.addEventListener('pagehide',r,{once:true})),hold=p=>Promise.race([p,gone]);
   await hold(view.apply({live:!!b.pictureLive,scene:{home:imageHome(),game:gameImage},panels:gcfg,language:lookLang(),appearance:{vars:Object.fromEntries(THEME_VARS.map(k=>[k,css.getPropertyValue(k).trim()])),colorScheme:getComputedStyle(own).colorScheme}}));
   await hold(view.cells(L.cells));if(own===frame&&own.contentWindow?.__megulitPanelPreview===view)own.dataset.ready='';}}finally{busy=false;}};
  /* moveBefore keeps the frame's document; without it (Chromium before 133) a move reloads it, so the page goes with the menu as before */
  const keep=typeof Element.prototype.moveBefore==='function';
  const self={grid:null,get kept(){return keep&&!!frame?.isConnected&&!self.grid;},
   update(){if(!placed())return;want=true;run();},
   enter(grid,dialog){self.grid=grid;
    if(frame?.isConnected){grid.moveBefore(frame,null);self.update();return;}
    frame=null;afterOpening(dialog,()=>{if(self.grid===grid&&grid.isConnected&&!frame)mount(grid);});},
   park(){self.grid=null;want=false;if(!frame?.isConnected)return;if(!keep){frame=null;return;}
    if(!shelf){shelf=document.createElement('div');shelf.className='megulit-look-shelf';shelf.hidden=true;document.body.append(shelf);}
    shelf.moveBefore(frame,null);}};
  return self;
 }
 /* Choice translation and furigana appear together in 文字 → 选项与菜单. These are reader text settings (game-style.js choice*
    keys): applied at once as the default for every game, and saved for one work with the menu's 「保存本作品设置」 like the line's.
    Each group has a sample drawn like the overlay: the game's option, an invisible copy carrying the furigana over it, the
    translation under it. Same rows as the 外观 page (label | slider | typed value). */
 const CHOICE_SLIDERS={menuCnScale:[50,200,'%'],menuCnX:[-200,200,'px'],menuCnY:[-120,120,'px'],choiceCnScale:[50,200,'%'],choiceCnX:[-200,200,'px'],choiceCnY:[-120,120,'px'],choiceRubyScale:[50,200,'%'],choiceRubyX:[-60,60,'px'],choiceRubyY:[-60,60,'px']};
 const choicePrefs=()=>b.galPreferences?.()||{},setChoice=values=>{b.applyGalPreferences?.(values);refreshChoice();};
 /* 2026-12-03 (user: 菜单啊选项啥的字体和颜色还有位置可以自定义吗): the text MeguLit adds to menus, galleries and system screens (art-text.js) gets its
    own group in 文字 → 选项与菜单 (game-style.js menu* keys), built from the same rows; every group has 恢复原版, which puts its keys back to the defaults. */
 const GROUP_KEYS={cn:['choiceCnColor','choiceCnScale','choiceCnFont','choiceCnX','choiceCnY'],ruby:['choiceRubyScale','choiceRubyFont','choiceRubyX','choiceRubyY'],menu:['menuJpFont','menuCnFont','menuCnColor','menuCnScale','menuCnPlace','menuCnX','menuCnY']};
 function buildChoiceGroup(kind){
  const el=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;},copy=(tag,cls,key)=>{const n=el(tag,cls);n.dataset.bgCopy=key;return n;};
  const menu=kind==='menu',group=el('section','megulit-look megulit-look-group '+(menu?'megulit-look-menutext':'megulit-look-choice'));group.dataset.lookGroup=menu?'menu-text':'choice-'+kind;group.dataset.noI18n='';
  const sample=el('div','megulit-look-choice-sample');sample.setAttribute('aria-hidden','true');
  const line=el('div',menu?'megulit-look-menutext-line':'megulit-look-choice-line'),game=copy('span','megulit-look-choice-game','choiceSample'),over=el('span','megulit-look-choice-over'),cn=copy('span','megulit-look-choice-cn','choiceSampleCn');
  if(menu)line.append(copy('span','megulit-look-menutext-jp','menuSample'),copy('span','megulit-look-menutext-cn','menuSampleCn'));else line.append(game,over,cn);sample.append(line);
  const title=key=>{const bar=el('div','megulit-look-titlebar'),reset=copy('button','megulit-cm-link megulit-look-reset','cReset');reset.type='button';reset.dataset.lookReset=kind;
   reset.onclick=()=>{const d=window.MeguLitGameStyle?.defaults||{};setChoice(Object.fromEntries(GROUP_KEYS[kind].map(k=>[k,d[k]])));};bar.append(copy('h5','megulit-look-title',key),reset);return bar;};
  /* a sub-tab or page that was hidden when the group was built: line the furigana up as soon as the sample has a size */
  if(window.ResizeObserver)new ResizeObserver(()=>refreshChoice()).observe(sample);
  const label=(row,key)=>{row.append(copy('span','megulit-look-label',key));return row;};
  const slider=(k,key)=>{const [min,max,unit]=CHOICE_SLIDERS[k],row=label(el('div','setting-row megulit-look-row'),key),range=el('div','megulit-bg-range'),i=el('input'),value=el('label','megulit-look-num'),n=el('input'),u=el('span');
   i.type='range';i.min=min;i.max=max;i.step=1;i.dataset.choiceKey=k;n.type='number';n.min=min;n.max=max;n.step=1;n.inputMode='numeric';n.dataset.choiceNum=k;u.textContent=unit;
   const set=v=>{v=Number(v);if(!Number.isFinite(v)){refreshChoice();return;}setChoice({[k]:Math.round(Math.min(max,Math.max(min,v)))});};
   i.oninput=()=>set(i.value);n.onchange=()=>set(n.value===''?NaN:n.value);n.onkeydown=e=>{if(e.key==='Enter'){set(n.value===''?NaN:n.value);n.select();}};
   value.append(n,u);range.append(i,value);row.append(range);return row;};
  const font=(k,options,follow,name='cFont')=>{const row=label(el('div','setting-row megulit-look-row'),name),select=el('select','megulit-look-select');select.dataset.choiceKey=k;
   select.add(new Option('',''));select.options[0].dataset.bgCopy=follow;for(const [id,family] of options)select.add(new Option(family,id));
   select.onchange=()=>setChoice({[k]:select.value});row.append(select);return row;};
  const fonts=window.MeguLitGameStyle?.fontOptions||{},more=el('details','megulit-look-more');more.append(copy('summary','','more'));
  const colourRow=(k,name,followCopy)=>{const colour=el('div','setting-row megulit-look-row');label(colour,name);const cbox=el('div','megulit-look-colour'),picker=el('input'),follow=copy('button','megulit-look-follow',followCopy);
   picker.type='color';picker.dataset.choiceKey=k;picker.oninput=()=>setChoice({[k]:picker.value});follow.type='button';follow.dataset.lookFollow=k;if(!menu)follow.dataset.choiceFollow='';follow.onclick=()=>setChoice({[k]:''});
   cbox.append(picker,follow);colour.append(cbox);return colour;};
  if(menu){
   /* where the translation goes: chips like the panels' background row, over a hidden select that holds the value */
   const place=label(el('div','setting-row megulit-look-row megulit-look-surface'),'mPlace'),chips=el('div','mg-subtabs megulit-look-chips'),select=el('select');chips.setAttribute('role','tablist');
   select.dataset.choiceKey='menuCnPlace';select.hidden=true;select.tabIndex=-1;select.setAttribute('aria-hidden','true');select.onchange=()=>setChoice({menuCnPlace:select.value});
   for(const [v,cc] of [['auto','mAuto'],['below','mBelow'],['side','mSide']]){select.add(new Option(v,v));const chip=copy('button','',cc);chip.type='button';chip.dataset.placePick=v;chip.setAttribute('role','tab');chip.onclick=()=>{select.value=v;select.dispatchEvent(new Event('change'));};chips.append(chip);}
   chips.append(select);place.append(chips);
   more.append(font('menuJpFont',fonts.japaneseFont||[],'mFollowLine','mJpFont'),font('menuCnFont',(fonts.chineseFont||[]).filter(([id])=>id!=='patch'),'mFollowLine','mCnFont'),slider('menuCnX','mX'),slider('menuCnY','mY'));
   group.append(title('menuText'),copy('small','megulit-bg-hint','hintMenu'),sample,colourRow('menuCnColor','mColor','mFollowGame'),slider('menuCnScale','mSize'),place,more);
  }else if(kind==='cn'){
   const colour=colourRow('choiceCnColor','cColor','cFollowColor');
   more.append(font('choiceCnFont',(fonts.chineseFont||[]).filter(([id])=>id!=='patch'),'cFollowFont'),slider('choiceCnX','cX'));
   group.append(title('choiceCn'),copy('small','megulit-bg-hint','hintCn'),sample,colour,slider('choiceCnScale','cSize'),slider('choiceCnY','cY'),more);
  }else{
   more.append(font('choiceRubyFont',(fonts.rubyFont||[]).filter(([id])=>id!=='inherit'),'cFollowFont'),slider('choiceRubyX','cX'));
   group.append(title('choiceRuby'),copy('small','megulit-bg-hint','hintRuby'),sample,slider('choiceRubyScale','cSize'),slider('choiceRubyY','cY'),more);
  }
  return group;
 }
 function mountChoiceGroups(dialog){
  /* 2026-12-15 Alt+T 重做: the look of a choice (its translation and its furigana) and of menu text is one page, 文字 → 选项与菜单;
     they were on 翻译, 文字 → 注音 and 文字 → 菜单. Built once, in this order: choice translation, choice furigana, menu text. */
  const menu=dialog.querySelector('[data-menu-category=text] details[data-text-menu-text]');
  if(menu){for(const [kind,group] of [['cn','choice-cn'],['ruby','choice-ruby'],['menu','menu-text']])if(!dialog.querySelector('[data-look-group='+group+']'))menu.append(buildChoiceGroup(kind));}
  if(dialog.querySelector('.megulit-look-choice,.megulit-look-menutext'))refreshChoice();
 }
 function refreshChoice(){const p=choicePrefs(),G=window.MeguLitGameStyle,num=(v,d)=>Number.isFinite(Number(v))?Number(v):d;
  for(const group of document.querySelectorAll('.megulit-look-choice,.megulit-look-menutext')){
   for(const node of group.querySelectorAll('[data-bg-copy]')){const text=t(node.dataset.bgCopy);if(node.textContent!==text)node.textContent=text;}
   for(const input of group.querySelectorAll('input[data-choice-key],select[data-choice-key]')){if(document.activeElement===input)continue;const k=input.dataset.choiceKey;
    const v=k==='choiceCnColor'?(p.choiceCnColor||p.translationColor||'#ffe9a8'):k==='menuCnColor'?(p.menuCnColor||'#ffffff'):k==='menuCnPlace'?(p.menuCnPlace||'auto'):k in CHOICE_SLIDERS?String(num(p[k],k.endsWith('Scale')?100:0)):(p[k]||'');if(input.value!==v)input.value=v;}
   for(const n of group.querySelectorAll('[data-choice-num]')){const k=n.dataset.choiceNum,v=String(num(p[k],k.endsWith('Scale')?100:0));if(document.activeElement!==n&&n.value!==v)n.value=v;const l=n.closest('.megulit-look-row')?.querySelector('.megulit-look-label')?.textContent||'';if(n.getAttribute('aria-label')!==l)n.setAttribute('aria-label',l);}
   const follow=group.querySelector('[data-look-follow]');if(follow){const on=String(!p[follow.dataset.lookFollow]);if(follow.getAttribute('aria-pressed')!==on)follow.setAttribute('aria-pressed',on);}
   const s=group.querySelector('.megulit-look-choice-sample').style,set=(k,v)=>{if(v)s.setProperty(k,v);else s.removeProperty(k);};
   if(group.dataset.lookGroup==='menu-text'){const place=p.menuCnPlace==='below'||p.menuCnPlace==='side'?p.menuCnPlace:'auto';
    for(const chip of group.querySelectorAll('[data-place-pick]')){const on=String(chip.dataset.placePick===place);if(chip.getAttribute('aria-selected')!==on)chip.setAttribute('aria-selected',on);}
    group.querySelector('.megulit-look-menutext-line').dataset.place=place;
    set('--mg-menu-jp-font',p.menuJpFont&&G?.japaneseFonts?.[p.menuJpFont]||'');set('--mg-menu-cn-font',p.menuCnFont&&G?.chineseFonts?.[p.menuCnFont]||'');set('--mg-menu-cn-color',p.menuCnColor||'');
    set('--mg-menu-cn-scale',String(num(p.menuCnScale,100)/100));set('--mg-menu-cn-x',num(p.menuCnX,0)+'px');set('--mg-menu-cn-y',num(p.menuCnY,0)+'px');continue;}
   set('--mg-choice-cn-color',p.choiceCnColor||'');set('--mg-choice-cn-font',p.choiceCnFont&&G?.chineseFonts?.[p.choiceCnFont]||'');set('--mg-choice-cn-scale',String(num(p.choiceCnScale,100)/100));
   set('--mg-choice-cn-x',num(p.choiceCnX,0)+'px');set('--mg-choice-cn-y',num(p.choiceCnY,0)+'px');set('--mg-choice-ruby-scale',String(num(p.choiceRubyScale,100)/100));
   set('--mg-choice-ruby-font',p.choiceRubyFont&&(G?.japaneseFonts?.[p.choiceRubyFont]||({round:'Meiryo,sans-serif',gothic:'"MS Gothic",sans-serif',mincho:'"MS Mincho",serif'})[p.choiceRubyFont])||'');
   set('--mg-choice-ruby-x',num(p.choiceRubyX,0)+'px');set('--mg-choice-ruby-y',num(p.choiceRubyY,0)+'px');
   const over=group.querySelector('.megulit-look-choice-over'),text=t('choiceSample'),ruby=t('choiceSampleRuby'),at=text.indexOf('一緒'),key=text+'|'+ruby;
   if(over.dataset.text!==key){over.dataset.text=key;over.replaceChildren(document.createTextNode(text.slice(0,at)));const r=document.createElement('ruby');r.append('一緒');const rt=document.createElement('rt');rt.textContent=ruby;r.append(rt);over.append(r,text.slice(at+2));}
   /* the copy's furigana pushes its text down: line its text up with the game's, then the offsets move only the furigana.
      Measured only on its own page: on another page it has no geometry, and measuring there made every slider step of 外观 lay out
      the menu once more (mountTab measures it again when its page is shown) */
   const page=group.closest('[data-menu-category]'),menuTab=group.closest('dialog')?.dataset.menuTab;if(page&&menuTab&&page.dataset.menuCategory!==menuTab)continue;
   const base=document.createRange(),gameRange=document.createRange(),gameNode=group.querySelector('.megulit-look-choice-game').firstChild,baseNode=over.querySelector('ruby').firstChild;
   if(gameNode&&baseNode&&gameNode.textContent.indexOf('一緒')>=0){gameRange.setStart(gameNode,gameNode.textContent.indexOf('一緒'));gameRange.setEnd(gameNode,gameNode.textContent.indexOf('一緒')+1);base.setStart(baseNode,0);base.setEnd(baseNode,1);
    const g=gameRange.getBoundingClientRect(),o=base.getBoundingClientRect();if(g.height&&o.height){over.style.left=((parseFloat(over.style.left)||0)+g.left-(o.left-num(p.choiceRubyX,0)))+'px';over.style.top=((parseFloat(over.style.top)||0)+g.top-(o.top-num(p.choiceRubyY,0)))+'px';}}
  }}
 function refreshGameMenu(){refreshChoice();for(const box of document.querySelectorAll('.megulit-game-bg')){for(const select of box.querySelectorAll('[data-game-surface]')){const v=gcfg.surfaces?.[select.dataset.gameSurface]||'image';
  if(select.value!==v)select.value=v;for(const chip of select.parentElement.querySelectorAll('[data-surface-pick]')){const on=String(chip.dataset.surfacePick===v);if(chip.getAttribute('aria-selected')!==on)chip.setAttribute('aria-selected',on);
   const pick=chip.dataset.surfacePick,tip=pick==='glass'||pick==='both'?t('glassGo'):t(chip.dataset.bgCopy);if(chip.title!==tip)chip.title=tip;}}for(const node of box.querySelectorAll('[data-bg-copy]')){const text=t(node.dataset.bgCopy);if(node.textContent!==text)node.textContent=text;
  }const st=box.querySelector('[data-bg-state]');if(st)st.textContent=gameImage?t('set'):t('none');const acts=box.querySelector('.megulit-bg-actions');if(acts)acts.hidden=!gcfg.custom;
  const src=box.querySelector('[data-game-source]');if(src)src.textContent=gcfg.custom&&gameImage?t('sourceCustom'):t('sourceHome');
  if(box.classList.contains('megulit-look'))paintLook(box);
  for(const input of box.querySelectorAll('[data-game-key]')){const k=input.dataset.gameKey;if(input.type==='checkbox'){input.checked=!!gcfg[k];continue;}const v=gcfg.panels[input.dataset.gamePanel]?.[k];
   if(document.activeElement!==input)input.value=v;const out=input.parentElement.querySelector('output');if(out)out.textContent=v+(k==='blur'||k==='radius'||k==='glassBlur'?' px':'%');
   const num=input.parentElement.querySelector('[data-num-key]');if(num){if(document.activeElement!==num)num.value=String(Math.round(v));const label=t(k);if(num.getAttribute('aria-label')!==label)num.setAttribute('aria-label',label);}
   }}}
 function saveGame(){try{localStorage.setItem(GAME_KEY,JSON.stringify(gcfg));}catch{}paint();refreshGameMenu();}
 b.backgroundPanel=()=>{const host=document.createElement('div');buildMenu(host);return host.firstElementChild;};
 // Runs as soon as the settings page or menu appears (the 600 ms timer alone made the 主页背景 tab pop in late).
 function mountTab(dialog){
   const active=dialog.dataset.menuTab;
   const misc=!active||active==='misc'?dialog.querySelector('[data-menu-category=misc]'):null;if(misc&&!misc.querySelector('.megulit-game-bg'))buildGameMenu(misc,true);
   /* the panel groups come first on the page, whichever of them and the capsule's own section was mounted first */
   const look=misc?.querySelector(':scope>.megulit-look');if(look&&misc.firstElementChild!==look)misc.prepend(look);
   /* the option groups on 文字; their samples line the furigana up once shown (a hidden tab has no geometry) and follow settings restored for a work */
   if(!active||active==='translate'||active==='text')mountChoiceGroups(dialog);}
 document.addEventListener('megulit-menu-tab',e=>mountTab(e.target));
 const tick=()=>{for(const old of document.querySelectorAll('.megulit-cn-dialog .megulit-bg-menu:not(.megulit-game-bg)'))old.remove();
  const dialog=document.querySelector('.megulit-cn-dialog[open]');
  if(dialog){menuLayer(dialog);mountTab(dialog);}
  const page=document.querySelector('.settings-page'),content=page?.querySelector('.settings-content'),nav=page?.querySelector('.settings-tabs');if(!content||!nav)return;
  let tab=nav.querySelector('[data-megulit-bg-tab]');if(!tab){tab=document.createElement('button');tab.type='button';tab.dataset.megulitBgTab='';tab.dataset.noI18n='';
   tab.className=nav.querySelector('button')?.className||'';tab.classList.remove('active');tab.onclick=()=>{content.classList.remove('megulit-about-selected','megulit-learning-selected');
   nav.classList.remove('megulit-about-selected');content.classList.add('megulit-bg-selected');tab.classList.add('active');if(!content.querySelector(':scope>.megulit-bg-panel')){
   const panel=document.createElement('section');panel.className='megulit-bg-panel';panel.append(b.backgroundPanel());content.append(panel);}};nav.append(tab);nav.addEventListener('click',
   e=>{if(e.target.closest('button')&&!e.target.closest('[data-megulit-bg-tab]')){content.classList.remove('megulit-bg-selected');tab.classList.remove('active');}});}
  if(tab.textContent!==t('title'))tab.textContent=t('title');
 };(window.__megulitReaderIntervals?.set||setInterval)(tick,600);let tickQueued=false;new MutationObserver(()=>{if(tickQueued)return;tickQueued=true;setTimeout(()=>{tickQueued=false;tick();},0);}).observe(document.body,
  {childList:true,subtree:true});

 function menuLayer(dialog){if(dialog?.classList?.contains('megulit-cn-dialog')&&!dialog.querySelector(':scope>.megulit-menu-bg')){const layer=document.createElement('div');
  layer.className='megulit-menu-bg';layer.setAttribute('aria-hidden','true');layer.append(document.createElement('b'),document.createElement('i'));dialog.prepend(layer);
  }}
 // Added when the menu is shown, before its first frame (a timer used to add it up to 0.6 s later).
 for(const name of ['show','showModal']){const original=HTMLDialogElement.prototype[name];HTMLDialogElement.prototype[name]=function(){menuLayer(this);const result=original.apply(this,
  arguments);/* 2026-11-19 (user: a focus ring sat on the menu's close button as soon as Alt+T opened it): opening is not keyboard navigation. The first focus goes to the panel itself, which draws no ring; Tab then walks the controls with MeguLit's own :focus-visible ring, a mouse click never shows one */if(this.classList.contains('megulit-cn-dialog')){const panel=this;let frames=0;/* the panel cannot take focus before its first frame: tried again for a moment, until it has it or the player has moved on */const grab=()=>{try{if(!panel.isConnected||!panel.open||document.activeElement===panel)return;const a=document.activeElement;if(a&&a!==document.body&&!panel.contains(a))return;if(!panel.hasAttribute('tabindex'))panel.tabIndex=-1;panel.focus({preventScroll:true});if(document.activeElement!==panel&&++frames<40)requestAnimationFrame(grab);}catch{}};grab();}requestAnimationFrame(()=>glassReport());return result;};}
 function warmLookupGlass(panel){if(!panel.matches('.megulit-selection-card')||!['glass','both'].includes(document.documentElement.dataset.megulitCardSurface))return;
  panel.dataset.glassPending='';panel.style.visibility='hidden';setTimeout(()=>revealLookupGlass(panel),350);}
 function revealLookupGlass(panel){if(!panel.hasAttribute('data-glass-pending'))return;panel.removeAttribute('data-glass-pending');panel.style.visibility='';cardEntrance(panel);
  window.__megulitHitRegionsRefresh?.(true);}
 function cardEntrance(panel){if(panel.__megulitMoved||matchMedia('(prefers-reduced-motion: reduce)').matches||!panel.animate)return;try{panel.__megulitEntrance=panel.animate([
  {filter:'opacity(0)'},{filter:'opacity(1)'}],{duration:180,easing:'cubic-bezier(.2,.8,.2,1)'});}catch{}}
 // Backlog panel and lookup card are appended to body: give each the same background layer as soon as it appears.
 const panels=()=>{for(const n of document.querySelectorAll('body>.megulit-backlog,body>.megulit-selection-card'))if(!n.querySelector(':scope>.megulit-menu-bg')){const l=document.createElement('div');
  l.className='megulit-menu-bg';l.setAttribute('aria-hidden','true');l.append(document.createElement('b'),document.createElement('i'));n.prepend(l);
  if(n.matches('.megulit-selection-card')){
   const fit=()=>{const height=n.clientHeight+'px';if(l.style.getPropertyValue('--megulit-card-viewport-height')!==height)l.style.setProperty('--megulit-card-viewport-height',height);};
   const size=new ResizeObserver(fit);size.observe(n);fit();
   warmLookupGlass(n);
  }else{
   const follow=()=>{l.style.transform=n.scrollTop?'translateY('+n.scrollTop+'px)':'';};
   n.addEventListener('scroll',follow,{passive:true});follow();
  }
 }};
 // Glass panels (user, 2026-11-03): the menu can be dragged anywhere on the desktop, so the bridge puts a live
 // Windows-blurred window under each glass panel; a captured game frame (E87/E95) showed the game even over the desktop.
 // Reported every animation frame while one is open (dragging and the open/close animations move it by transform).
 let glassKey='',glassFrame=0,glassGesture=null;
 /* during a drag or resize the panel list cannot change: kept instead of a selector query every frame and every picture */
 let glassLive=null;const panelLayers=()=>glassLive&&glassLive.every(l=>l.isConnected&&l.parentElement?.matches('.megulit-menu-resizing,.megulit-menu-dragging,[data-lookup-drag]'))?glassLive:(glassLive=null,glassQuery());
 const glassSurface=k=>['glass','both'].includes(document.documentElement.dataset['megulit'+k[0].toUpperCase()+k.slice(1)+'Surface']);
 /* On a book page the lookup card always blurs what is under it: the page text is as large and as sharp as the card's own,
    and showed through a card that is only 88% opaque. In a game the card stays as the user set it. */
 const glassQuery=()=>[...document.querySelectorAll('.megulit-cn-dialog[open]:not(.megulit-menu-docked)>.megulit-menu-bg,.megulit-cn-dialog[data-leaving]>.megulit-menu-bg,.megulit-backlog[data-open]>.megulit-menu-bg,.megulit-backlog[data-leaving]>.megulit-menu-bg,body>.megulit-selection-card>.megulit-menu-bg')].filter(l=>{
  const k=l.parentElement.matches('.megulit-cn-dialog')?'menu':l.parentElement.matches('.megulit-backlog')?'log':'card';return glassSurface(k)||k==='card'&&document.body.classList.contains('megulit-library-host');
  });
 /* Keep the resident capsule after the movable panels, outside their drag cache. */
 const glassPanels=()=>{
  const panels=panelLayers(),cap=document.querySelector('#mg-cap:not([hidden]):not([data-folded]):is([data-state=rest],[data-state=open],[data-warm]) .mg-cap-glass');
  return cap?[...panels,cap]:panels;
 };
 const glassReport=()=>{const scale=Number(devicePixelRatio)||1,list=document.body.matches('.megulit-ui-translation,.megulit-library-host')?glassPanels().map(l=>l.parentElement).filter(p=>(p.hasAttribute('data-glass-pending')||p.checkVisibility?.({
  visibilityProperty:true})!==false)&&getComputedStyle(p).display!=='none'):[];
  // Each panel has its own corner radius (separate settings since 2026-11-03), so every rectangle carries it.
  // ...and its own glass blur (scaled like CSS px), darkening and saturation (user, 2026-11-03).
  // A panel at opacity 0 (the first frame of its opening) is reported too, so the per-frame loop starts with the
  // animation instead of up to 120 ms later; the bridge keeps the glass hidden at alpha 0.
  // The open/close animations scale and fade the panel (the menu unfolds from its centre line): the glass shows the
  // visible box at the panel's current opacity, and reads the full, unscaled box from the start, so the area being read
  // does not change every frame of the animation (user, 2026-11-03: glass covered the unfold and flashed).
  const library=document.body.classList.contains('megulit-library-host');
  // The capsule moves out of a growing menu's way. Keep the game's entire capture
  // fixed for the gesture, but place the current picture at the new coordinates.
  // The bookshelf draws a live blur behind the iframe and must follow every frame.
  const active=list.find(p=>p.matches('.megulit-menu-resizing,.megulit-menu-dragging,[data-lookup-drag]'));
  if(!glassFrame&&list.some(p=>!p.classList.contains('mg-cap-s')))glassFrame=requestAnimationFrame(()=>{glassFrame=0;glassReport();});
  if(!library&&active&&active===glassGesture){placeGlass(list);return;}
  glassGesture=library?null:active;
  const rects=list.map(p=>{
   /* 2026-11-15 (user: alt+t现在调整位置和尺寸非常卡): while the menu is dragged or resized its glass read is fixed at the
      start of the gesture. Rebuilding it every frame sent one galGlass per frame through Tauri to the bridge, which moved
      its magnifier read each time (and read the whole screen while live): the drag fell to 20-40 ms frames. The drag
      keeps the read where it was and the picture rides along with the panel's transform; a resize reads, once, as far as
      the screen edge on the sides being dragged, so a growing panel never shows an empty band. One full update on release. */
   /* the bookshelf host (library.html) has no picture to ride along: its glass is a blur under the iframe at the reported box
      (lookup-host.js), so a dragged or resized panel reports its live box every frame (review on #1885) */
   const live=p===glassGesture;
   if(library&&p.classList.contains('mg-cap-s')){
    const v=window.__megulitCapsule.glassBounds(),x=Math.round(v.left*scale),y=Math.round(v.top*scale);
    return {x,y,width:Math.round(v.right*scale)-x,height:Math.round(v.bottom*scale)-y,
     radius:Math.round(v.radius*scale),blur:Math.round(16*scale),dim:0,saturate:125,alpha:Math.round(100*v.opacity)};
   }
   const r=p.getBoundingClientRect();
  if(p.classList.contains('mg-cap-s')){
   /* A single picture covers every clipped state. The real surface may be scaled to fit a small game. */
   const style=getComputedStyle(p),pad=40*(parseFloat(style.scale)||1);
   return {x:Math.floor(r.left*scale),y:Math.floor(r.top*scale),width:Math.ceil(r.width*scale),height:Math.ceil(r.height*scale),
    fx:Math.floor((r.left-pad)*scale),fy:Math.floor((r.top-pad)*scale),fw:Math.ceil((r.width+pad*2)*scale),fh:Math.ceil((r.height+pad*2)*scale),
    radius:Math.round(parseFloat(style.getPropertyValue('--cap-h'))*scale/2),blur:Math.round(16*scale),dim:0,saturate:125,alpha:100};
  }
  const v=gcfg.panels[p.matches('.megulit-cn-dialog')?'menu':p.matches('.megulit-backlog')?'log':'card'],fw=Math.max(r.width,
   p.offsetWidth||0)+96,fh=Math.max(r.height,p.offsetHeight||0)+96,cx=(r.left+r.right)/2,cy=(r.top+r.bottom)/2,op=Math.max(0,Math.min(1,parseFloat(getComputedStyle(p).opacity)));
   const edge=live?String(p.dataset.megulitResizeEdge||''):'';let fl=cx-fw/2,ft=cy-fh/2,fr=cx+fw/2,fb=cy+fh/2;
   if(edge.includes('w'))fl=0;if(edge.includes('e'))fr=innerWidth;if(edge.includes('n'))ft=0;if(edge.includes('s'))fb=innerHeight;
   const rect={x:Math.round(r.left*scale),y:Math.round(r.top*scale),width:Math.round(r.width*scale),height:Math.round(r.height*scale),fx:Math.round(fl*scale),
   fy:Math.round(ft*scale),fw:Math.round((fr-fl)*scale),fh:Math.round((fb-ft)*scale),alpha:Math.round((Number.isFinite(op)?op:1)*100),radius:Math.round((parseFloat(getComputedStyle(p).borderTopLeftRadius)||0)*(p.matches('.megulit-selection-card')&&parseFloat(getComputedStyle(p).scale)||1)*scale),
   blur:Math.round((Number(v.glassBlur)||0)*scale),dim:Number(v.glassDim)||0,saturate:Number.isFinite(Number(v.glassSaturate))?Number(v.glassSaturate):100};
   if(library&&p.matches('.megulit-selection-card')&&!glassSurface('card'))Object.assign(rect,{blur:Math.round(16*scale),dim:0,saturate:100});return rect;}).filter(r=>r.width>2&&r.height>2).slice(0,
   16);
  /* 2026-12-18 the cover-mode frame (cover-frame.js) reads the game under it through the same one read per frame */
  if(document.body.classList.contains('megulit-ui-translation'))for(const r of b.coverFrameGlass?.()||[])if(rects.length<16)rects.push(r);
  const radius=rects[0]?.radius||0,key=JSON.stringify(rects);
  if(!glassLive&&active)glassLive=list.filter(p=>!p.classList.contains('mg-cap-s')).map(p=>p.querySelector(':scope>.megulit-menu-bg')).filter(Boolean);
  if(key!==glassKey){glassKey=key;try{window.__megulitTranslateRequest(JSON.stringify({type:'galGlass',rects,radius}));}catch{}}
  placeGlass(list);
 };
 // The latest picture from the bridge: x/y/w/h in device px relative to the overlay's client area (= this page).
 let glassArea=null,glassUrl='';
 b.glassFrame=m=>{if(!m||m.clear||!m.image){glassArea=null;glassUrl='';}else{glassArea=m;glassUrl='url("data:image/jpeg;base64,'+m.image+'")';}b.coverFramePicture?.(glassArea,glassUrl);const list=glassPanels().map(l=>l.parentElement);
  placeGlass(list);if(glassArea){const scale=Number(devicePixelRatio)||1;for(const panel of list){const r=panel.getBoundingClientRect();if(panel.hasAttribute('data-glass-pending')&&r.left*scale>=glassArea.x&&r.top*scale>=glassArea.y&&r.right*scale<=glassArea.x+glassArea.w&&r.bottom*scale<=glassArea.y+glassArea.h)requestAnimationFrame(()=>requestAnimationFrame(()=>revealLookupGlass(panel)));
  }}};
 // Lines the picture up with the screen behind each glass panel. The layer sits 40 px outside the panel's unscaled box
 // (the open animation scales the panel around its centre, and the picture with it).
 function placeGlass(list){const scale=Number(devicePixelRatio)||1;for(const p of list){const layer=p.querySelector(':scope>.megulit-menu-bg>b');if(!layer)continue;
   if(layer.parentElement.classList.contains('mg-cap-glass')){
    const root=p.closest('#mg-cap'),r=p.getBoundingClientRect(),a=glassArea;
    if(!a||r.left*scale<a.x||r.top*scale<a.y||r.right*scale>a.x+a.w||r.bottom*scale>a.y+a.h){
     delete root.dataset.glass;if(layer.style.backgroundImage)layer.style.backgroundImage='';continue;
    }
    const zoom=parseFloat(getComputedStyle(p).scale)||1;
    const size=(a.w/scale/zoom)+'px '+(a.h/scale/zoom)+'px',pos=((a.x/scale-r.left)/zoom+40)+'px '+((a.y/scale-r.top)/zoom+40)+'px';
    if(layer.style.backgroundImage!==glassUrl)layer.style.backgroundImage=glassUrl;
    if(layer.style.backgroundSize!==size)layer.style.backgroundSize=size;
    if(layer.style.backgroundPosition!==pos)layer.style.backgroundPosition=pos;
    if(root.dataset.glass!=='on')root.dataset.glass='on';continue;
   }
   if(p.matches('.megulit-menu-dragging,[data-lookup-drag]')&&glassArea&&layer.style.backgroundImage)continue; /* dragged: the picture moves with the panel's transform */
   if(!glassArea){if(layer.style.backgroundImage)layer.style.backgroundImage='';continue;}
   const r=p.getBoundingClientRect(),w=p.offsetWidth||r.width,h=p.offsetHeight||r.height,left=(r.left+r.right)/2-w/2-40,top=(r.top+r.bottom)/2-h/2-40;
   const size=(glassArea.w/scale)+'px '+(glassArea.h/scale)+'px',pos=(glassArea.x/scale-left)+'px '+(glassArea.y/scale-top)+'px';
   if(layer.style.backgroundImage!==glassUrl)layer.style.backgroundImage=glassUrl;if(layer.style.backgroundSize!==size)layer.style.backgroundSize=size;if(layer.style.backgroundPosition!==pos)layer.style.backgroundPosition=pos;
    }}
 (window.__megulitReaderIntervals?.set||setInterval)(glassReport,120);window.__megulitGlassReport=glassReport; // style probing hides panels and needs their glass gone at once
 new MutationObserver(()=>{panels();requestAnimationFrame(()=>glassReport());}).observe(document.body,{childList:true});
 // Opening a panel starts the glass reports on its first frame (the 120 ms timer alone missed the start of the unfold).
 new MutationObserver(()=>requestAnimationFrame(()=>glassReport())).observe(document.body,{subtree:true,attributes:true,attributeFilter:["data-open","data-leaving",
  "open"]});panels();
 addEventListener('megulit-language-change',()=>{refreshMenu();refreshGameMenu();});
 load();

 /* the menu's own sliders: held, their picture effects show live (showLive); let go, the picture is baked once */
 document.addEventListener('pointerdown',e=>{if(e.button===0&&e.target?.matches?.('.megulit-cn-dialog input[type=range][data-game-key]'))b.pictureLive=true;},true);
 const letGo=()=>{if(!b.pictureLive)return;b.pictureLive=false;saveGame();};
 document.addEventListener('pointerup',letGo,true);document.addEventListener('pointercancel',letGo,true);addEventListener('blur',letGo);
 /* pictures:false (the cards' page handing over slider values only): the pictures are the ones already loaded, not asked for again */
 b.hostRefreshAppearance=async({pictures=true}={})=>{
  cfg={...defaults,...JSON.parse(localStorage.getItem(KEY)||'{}')};gcfg={...gameDefaults,...JSON.parse(localStorage.getItem(GAME_KEY)||'{}')};
  const old=gcfg.panels||{},next={};for(const p of PANELS){next[p]={};for(const k of PANEL_KEYS){const v=Number(old[p]?.[k]??gcfg[k]??gameDefaults[k]);next[p][k]=Number.isFinite(v)?v:gameDefaults[k];
   }}gcfg.panels=next;if(pictures)await load();else{paint();refreshMenu();refreshGameMenu();}glassReport();
 };
})();
