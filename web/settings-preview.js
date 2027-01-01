// SPDX-License-Identifier: GPL-3.0-or-later
import {settingNumber} from './settings-autosave.js';
/* Live previews in Settings (v1.1.5, user: "I change it and cannot see what it becomes").
   - 游戏中 → 文字与注音: a mock galgame dialogue box drawn with the reader's own style helpers (MeguLitGameStyle), so
     sizes, fonts, outline, gradient, furigana and spacing look as they will in game, scaled to the preview width.
   - 游戏中 → 游戏内面板: the real Alt+T menu, dialogue log or lookup card (whichever tab is open) over a game scene. Not a drawing:
     the reader's own modules draw them in web/reader/panel-preview.html, given the values of this form (owner, 2026-12-08:
     「这都是假的啊 我要真实的」).
   Both follow every input at once; nothing is saved by the preview itself. */
/* Lines for the preview; the first is the default. More lines will come from the user. */
const LINES=[{"ja": [["「", ""], ["黒", "くろ"], ["より", ""], ["黒", "くろ"], ["く、", ""], ["闇", "やみ"], ["より", ""], ["暗", "くら"], ["き", ""], ["漆黒", "しっこく"], ["に、", ""], ["我",
 "わ"], ["が", ""], ["深紅", "しんく"], ["の", ""], ["混淆", "こんこう"], ["を", ""], ["望", "のぞ"], ["みたもう」", ""]], "zh": "「比黑色更黑，比黑暗更暗的漆黑，在此寄托吾真红的金光吧」"}, {"ja": [["「", ""], ["覚醒",
 "かくせい"], ["のとき", ""], ["来", "き"], ["たれり。", ""], ["無謬", "むびゅう"], ["の", ""], ["境界", "きょうかい"], ["に", ""], ["落", "お"], ["ちし", ""], ["理", "ことわり"], ["、", ""], ["無行",
 "むぎょう"], ["の", ""], ["歪", "ゆが"], ["みとなりて", ""], ["現出", "げんしゅつ"], ["せよ」", ""]], "zh": "「觉醒之时已至。坠落于无谬境界之理，化作无形的扭曲显现吧」"}, {"ja": [["「", ""], ["踊", "おど"], ["れ、", ""],
 ["踊", "おど"], ["れ、", ""], ["踊", "おど"], ["れ。", ""], ["我", "わ"], ["が", ""], ["力", "ちから"], ["の", ""], ["奔流", "ほんりゅう"], ["に", ""], ["望", "のぞ"], ["むは", ""], ["崩壊", "ほうかい"],
 ["なり。", ""], ["並", "なら"], ["ぶ", ""], ["者", "もの"], ["無", "な"], ["き", ""], ["崩壊", "ほうかい"], ["なり」", ""]], "zh": "「起舞吧，起舞吧，起舞吧。吾力之奔流所求乃是崩坏，是无与伦比的崩坏」"}, {"ja": [["「",
 ""], ["万象", "ばんしょう"], ["等", "ひと"], ["しく", ""], ["灰塵", "かいじん"], ["に", ""], ["帰", "き"], ["し、", ""], ["深淵", "しんえん"], ["より", ""], ["来", "き"], ["たれ！これが", ""], ["人類",
 "じんるい"], ["最大", "さいだい"], ["威力", "いりょく"], ["の", ""], ["攻撃", "こうげき"], ["手段", "しゅだん"], ["、これこそが", ""], ["究極", "きゅうきょく"], ["の", ""], ["攻撃", "こうげき"], ["魔法", "まほう"],
 ["、エクスプロージョン！！」", ""]], "zh": "「万象皆归于尘埃，自深渊降临吧！这便是人类最强威力的攻击手段，这才是究极的攻击魔法——Explosion！！」"}, {"ja": [["「", ""], ["光", "ひかり"], ["に", ""], ["覆", "おお"], ["われし", ""],
 ["漆黒", "しっこく"], ["よ。", ""], ["夜", "よる"], ["を", ""], ["纏", "まと"], ["いし", ""], ["爆炎", "ばくえん"], ["よ。", ""], ["紅魔", "こうま"], ["の", ""], ["名", "な"], ["のもとに", ""], ["原初",
 "げんしょ"], ["の", ""], ["崩壊", "ほうかい"], ["を", ""], ["顕現", "けんげん"], ["す」", ""]], "zh": "「被光芒笼罩的漆黑啊，身披夜色的爆炎啊，以红魔之名，令原初的崩坏显现」"}, {"ja": [["「", ""], ["終焉", "しゅうえん"], ["の",
 ""], ["王国", "おうこく"], ["の", ""], ["地", "ち"], ["に、", ""], ["力", "ちから"], ["の", ""], ["根源", "こんげん"], ["を", ""], ["隠匿", "いんとく"], ["せし", ""], ["者", "もの"], ["。", ""],
 ["我", "わ"], ["が", ""], ["前", "まえ"], ["に", ""], ["統", "す"], ["べよ！エクスプロージョン！」", ""]], "zh": "「于终焉王国之地，隐匿力量根源之人，在吾面前臣服吧！Explosion！」"}, {"ja": [["「", ""], ["紅", "あか"],
 ["き", ""], ["黒炎", "こくえん"], ["、", ""], ["万界", "ばんかい"], ["の", ""], ["王", "おう"], ["。", ""], ["天地", "てんち"], ["の", ""], ["法", "ほう"], ["を", ""], ["敷衍", "ふえん"], ["すれど、",
 ""], ["我", "われ"], ["は", ""], ["万象", "ばんしょう"], ["昇温", "しょうおん"], ["の", ""], ["理", "ことわり"], ["」", ""]], "zh": "「赤红的黑炎，万界之王。纵使天地之法铺展，吾乃万象升温之理」"}, {"ja": [["「", ""],
 ["崩壊", "ほうかい"], ["破壊", "はかい"], ["の", ""], ["別名", "べつめい"], ["なり。", ""], ["永劫", "えいごう"], ["の", ""], ["鉄槌", "てっつい"], ["は", ""], ["我", "わ"], ["がもとに", ""], ["下", "くだ"],
 ["れ！エクスプロージョン！」", ""]], "zh": "「此乃崩坏与破坏之别名。永劫的铁锤啊，降于吾处吧！Explosion！」"}, {"ja": [["「", ""], ["我", "わ"], ["が", ""], ["名", "な"], ["はめぐみん。", ""], ["紅魔族", "こうまぞく"], ["随一",
 "ずいいち"], ["の", ""], ["魔法", "まほう"], ["の", ""], ["使", "つか"], ["い", ""], ["手", "て"], ["にして、", ""], ["爆裂", "ばくれつ"], ["魔法", "まほう"], ["を", ""], ["操", "あやつ"], ["りし", ""],
 ["者", "もの"], ["。", ""], ["我", "わ"], ["が", ""], ["力", "ちから"], ["、", ""], ["見", "み"], ["るがいい！エクスプロージョン！」", ""]], "zh": "「吾名惠惠。红魔族首屈一指的魔法师，操纵爆裂魔法之人。见识吾之力量吧！Explosion！」"},
 {"ja": [["「", ""], ["我", "わ"], ["が", ""], ["深紅", "しんく"], ["の", ""], ["流出", "りゅうしゅつ"], ["を", ""], ["以", "もっ"], ["て、", ""], ["白", "しろ"], ["き", ""], ["世界", "せかい"],
 ["を", ""], ["覆", "くつがえ"], ["さん！エクスプロージョン！」", ""]], "zh": "「以吾深红之奔流，颠覆这纯白的世界！Explosion！」"}, {"ja": [["「", ""], ["他", "ほか"], ["はともかく、", ""], ["爆裂", "ばくれつ"], ["魔法",
 "まほう"], ["のことに", ""], ["関", "かん"], ["しては", ""], ["私", "わたし"], ["は", ""], ["誰", "だれ"], ["にも", ""], ["負", "ま"], ["けたくないのです！", ""], ["行", "い"], ["きます！", ""], ["我",
 "わ"], ["が", ""], ["究極", "きゅうきょく"], ["の", ""], ["破壊", "はかい"], ["魔法", "まほう"], ["、エクスプロージョン！」", ""]], "zh": "「别的暂且不论，唯独爆裂魔法我绝不想输给任何人！上了！吾之究极破坏魔法，Explosion！」"}, {"ja": [["「",
 ""], ["空蝉", "うつせみ"], ["に", ""], ["忍", "しの"], ["び", ""], ["寄", "よ"], ["る", ""], ["叛逆", "はんぎゃく"], ["の", ""], ["摩天楼", "まてんろう"], ["。", ""], ["我", "わ"], ["が", ""], ["前",
 "まえ"], ["に", ""], ["訪", "おとず"], ["れた", ""], ["静寂", "せいじゃく"], ["なる", ""], ["神雷", "しんらい"], ["」", ""]], "zh": "「悄然逼近空蝉的叛逆摩天楼，降临吾前的寂静神雷」"}, {"ja": [["「", ""], ["時",
 "とき"], ["は", ""], ["来", "き"], ["た！", ""], ["今", "いま"], ["、", ""], ["眠", "ねむ"], ["りから", ""], ["目覚", "めざ"], ["め、", ""], ["我", "わ"], ["が", ""], ["狂気", "きょうき"], ["を",
 ""], ["以", "もっ"], ["て", ""], ["現界", "げんかい"], ["せよ！", ""], ["穿", "うが"], ["て！エクスプロージョン！」", ""]], "zh": "「时机已到！此刻从沉眠中苏醒，以吾之狂气现界吧！贯穿吧！Explosion！」"}, {"ja": [["「", ""],
 ["爆走", "ばくそう"], ["…", ""], ["爆走", "ばくそう"], ["…", ""], ["爆走", "ばくそう"], ["……", ""], ["最高", "さいこう"], ["最強", "さいきょう"], ["にして", ""], ["最大", "さいだい"], ["の", ""], ["魔法",
 "まほう"], ["、", ""], ["爆裂", "ばくれつ"], ["魔法", "まほう"], ["の", ""], ["使", "つか"], ["い", ""], ["手", "て"], ["、", ""], ["我", "わ"], ["が", ""], ["名", "な"], ["はめぐみん」", ""]],
 "zh": "「爆走……爆走……爆走……最高最强亦最大的魔法——爆裂魔法的使用者，吾名惠惠」"}, {"ja": [["「", ""], ["我", "われ"], ["に", ""], ["許", "ゆる"], ["されし", ""], ["一撃", "いちげき"], ["は", ""], ["同胞", "どうほう"],
 ["の", ""], ["愛", "あい"], ["にも", ""], ["似", "に"], ["た", ""], ["盲目", "もうもく"], ["を", ""], ["奏", "かな"], ["で、", ""], ["塑性", "そせい"], ["を", ""], ["脆性", "ぜいせい"], ["へと",
 ""], ["葬", "ほうむ"], ["り", ""], ["去", "さ"], ["る。", ""], ["強", "つよ"], ["き", ""], ["鼓動", "こどう"], ["を", ""], ["享受", "きょうじゅ"], ["する！」", ""]], "zh": "「吾所被允许的一击，奏响宛如同胞之爱的盲目，将塑性葬为脆性。尽享强劲的心跳！」"}];
let lineIndex=0;const SAMPLE={name:'めぐみん',get ja(){return LINES[lineIndex].ja;},get zh(){return LINES[lineIndex].zh;}};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const hex=v=>/^#[0-9a-f]{6}$/i.test(String(v||''))?v:'';
/* 2026-11-14 the value is url("…"): its double quotes ended the style="…" attribute it is written into, so the stage stayed
   black and 背景/模糊/变暗/饱和度 showed nothing. Escape them; with the home background off, use the default art. */
export const homeImage=()=>{const v=getComputedStyle(document.querySelector('.app-backdrop')||document.documentElement).getPropertyValue('--home-image').trim();
 const img=v&&v!=='none'?v:`url("assets/default-background-${document.documentElement.dataset.theme==='light'?'light':'dark'}.webp")`;return img.replace(/"/g,'&quot;');};
const T={zh:{pin:'固定预览',pinHint:'滚动时让预览一直留在上方',title:'实时预览',hint:'改动会立刻显示在这里，确认满意再保存',how:{text:'指着或拖动哪一项，预览就标出它改的地方',panels:'先选上面的面板，指着哪条滑条，预览就标出它改的那一层'},next:'换一句 ✦',unread:'未读',read:'已读',menu:'阅读层菜单',log:'对话记录',card:'点读',editing:'正在调：',guide:{lines:'行距',letters:'字距',gap:'原文与译文的间距',padX:'左右边距',padY:'上下边距',width:'换行宽度'}},
 ja:{pin:'プレビューを固定',pinHint:'スクロールしてもプレビューを上に残します',title:'プレビュー',hint:'変更はすぐここに反映されます',how:{text:'項目を指すかドラッグすると、変わる部分をプレビューに示します',panels:'上でパネルを選び、スライダーを指すと、変わる層をプレビューに示します'},next:'別の台詞 ✦',unread:'未読',read:'既読',menu:'メニュー',log:'会話ログ',card:'辞書',editing:'調整中：',guide:{lines:'行間',letters:'字間',gap:'原文と訳文の間隔',padX:'左右の余白',padY:'上下の余白',width:'折り返し幅'}},
 en:{pin:'Pin preview',pinHint:'Keep the preview at the top while scrolling',title:'Live preview',hint:'Changes show here at once',how:{text:'Point at or drag a setting and the preview marks what it changes',panels:'Pick a panel above, then point at a slider and the preview marks the layer it changes'},next:'Another line ✦',unread:'Unread',read:'Read',menu:'Reader menu',log:'Dialogue log',card:'Lookup',editing:'Adjusting: ',guide:{lines:'Line spacing',letters:'Letter spacing',gap:'Gap to the translation',padX:'Side padding',padY:'Top and bottom padding',width:'Line width'}}};

function readValues(form,values){
 const v={...values};
 for(const el of form.elements){const k=el.name;if(!k||!(k in values))continue;
  if(el.type==='checkbox')v[k]=el.checked;else if(el.type==='range'||el.type==='number')v[k]=settingNumber(el);else if(el.type==='color')v[k]=el.dataset.empty==='true'&&!el.dataset.touched?values[k]:el.value;
   else v[k]=el.value;}
 if(v.lineHeight!=null&&v.lineHeight!==values.lineHeight)v.lineHeightMode='pitch';
 return v;
}

/* With a gradient the glyphs are transparent (the gradient shows through them), so a text-shadow outline would show as
   a dark mass; draw the outline with drop-shadow filters instead, like the reader's gradient path */
function gradientOutline(v){const c=hex(v.japaneseOutlineColor)||'#1a1010',w=Math.max(.5,Number(v.japaneseOutlineWidth)||0);if(!v.japaneseOutline)return v.shadow==='soft'?'drop-shadow(0 1px 2px #000c)':'none';
 return [[w,0],[-w,0],[0,w],[0,-w]].map(([x,y])=>`drop-shadow(${x}px ${y}px 0 ${c})`).join(' ');}
function textPreview(box,s,readerLayout){
 const G=window.MeguLitGameStyle,d=G?.defaults||{},v={...d,...s};
 const k=Math.max(.4,Math.min(1.2,(box.clientWidth||900)/1000));
 const q=f=>String(f).replace(/"/g,"'"),jaFont=q(G?.japaneseFonts?.[v.japaneseFont]||"'Yu Mincho','MS Mincho',serif"),zhFont=q(G?.chineseFonts?.[v.chineseFont]||"'Microsoft YaHei',sans-serif");
 const outline=(on,color,width)=>G?.outlineFor?G.outlineFor(!!on,hex(color)||'#1a1010',Number(width)*k,window.devicePixelRatio||1):'none';
 const join=(a,b)=>[a,b].filter(x=>x&&x!=='none').join(',')||'none';
 const paint=G.paintFor(G.clean(v),box.dataset.read==='1'),grad=paint.gradient!=='none';
 const shadow=G.shadowFor(paint.color,v.shadow);
 const jaPaint=`color:${paint.color};`+(grad?`--sp-gradient:${paint.gradient};--sp-gradient-outline:${gradientOutline(v)};`:
  `text-shadow:${join(outline(v.japaneseOutline,v.japaneseOutlineColor,v.japaneseOutlineWidth),shadow)};`);

 const lh=G?.lineHeightFor?G.lineHeightFor(v,!!v.furigana,readerLayout):1.95+(Number(v.lineHeight)||0);
 const chars=t=>[...t].map(c=>`<span class="sp-c">${esc(c)}</span>`).join('');
 // Keep one typewriter step per ruby, but clip the gradient to its base alone.
 const base=b=>grad?`<span>${esc(b)}</span>`:esc(b);
 const ja=SAMPLE.ja.map(([b,r])=>r&&v.furigana?`<ruby class="sp-c">${base(b)}<rt style="font-size:${v.rubyScale}em;position:relative;left:${(Number(v.rubyOffsetX)||0)*k}px;top:${(Number(v.rubyOffsetY)||0)*k}px;text-shadow:${outline(v.rubyOutline,v.rubyOutlineColor,v.rubyOutlineWidth)}">${esc(r)}</rt></ruby>`:chars(b)).join('');
 const show=v.display||'bilingual',above=show==='bilingual'&&v.translationPlace==='above',inline=show==='bilingual'&&!above&&v.translationInline;
 const tag=inline?'span':'div';
 const jaHtml=show==='chinese'?'':`<${tag} class="sp-ja${grad?' sp-gradient':''}" style="font-family:${jaFont};font-size:${v.japaneseSize*k}px;font-weight:${v.japaneseBold?700:500};letter-spacing:${(Number(v.japaneseSpacingPx)||0)*k}px;line-height:${lh};${jaPaint}">${ja}</${tag}>`;
 const zhHtml=show==='japanese'?'':`<${tag} class="sp-zh" style="font-family:${zhFont};font-size:${v.translationSize*k}px;font-weight:${v.chineseBold?700:500};letter-spacing:${(Number(v.chineseSpacingPx)||0)*k}px;line-height:${1.5+(Number(v.translationLineHeight)||0)};margin-${inline?'left':above?'bottom':'top'}:${(inline?Math.max(4,Number(v.gap)||0):Number(v.gap)||0)*k}px;max-width:${Number(v.translationWidth)>0?v.translationWidth+'%':'none'};color:${hex(v.textColor)||'#fffaf2'};opacity:.92;text-shadow:${join(outline(v.chineseOutline,v.chineseOutlineColor,v.chineseOutlineWidth),shadow)}">${[...SAMPLE.zh].map(c=>`<span class="sp-z">${esc(c)}</span>`).join('')}</${tag}>`;
 box.querySelector('.sp-stage').innerHTML=`<div class="sp-scene" style="background-image:${homeImage()}"><div class="sp-window" style="padding:${Math.max(0,(Number(v.paddingY)||0)*k)+14}px ${Math.max(0,(Number(v.paddingX)||0)*k)+22}px"><div class="sp-name">${SAMPLE.name}</div>${above?zhHtml+jaHtml:jaHtml+zhHtml}</div></div>`;
 oneLineFit(box,v,inline);
 typewriter(box,v);
}
/* 2026-12-12 (owner: 日文字号 36 「…黒に、我」) the preview lays the Japanese out as the reader does (gal.js japaneseOneLineFit): it wraps at
   exactly the size set, and only 「日文原文只占一行（放不下时整行缩小）」 keeps it on one line, shrunk to the room it has. No other shrinking. */
function oneLineFit(box,v,inline){const ja=box.querySelector('.sp-ja');if(!ja)return;delete ja.dataset.fit;
 if(v.japaneseOneLine!==true||inline)return;ja.style.whiteSpace='nowrap';const base=parseFloat(ja.style.fontSize);let fit=1;
 /* the ruby, letter spacing and font metrics do not shrink exactly in step with the font size, so measure again until the line fits */
 for(let pass=0;pass<4&&ja.clientWidth>0&&ja.scrollWidth>ja.clientWidth;pass++){fit*=ja.clientWidth/ja.scrollWidth*.99;ja.style.fontSize=(base*fit).toFixed(2)+'px';}
 if(fit<1)ja.dataset.fit=fit.toFixed(3);}

/* Typewriter: reveal the Japanese at the chosen speed (ms per character), hold, then start again */
function typewriter(box,v){
 clearTimeout(box.__tw);const cs=[...box.querySelectorAll('.sp-ja .sp-c')];if(!v.typewriter||!cs.length)return;
 const step=Math.max(5,Number(v.typewriterSpeed)||35);let i=0;cs.forEach(c=>c.style.visibility='hidden');
 const tick=()=>{if(!box.isConnected)return;if(i<cs.length){cs[i++].style.visibility='visible';box.__tw=setTimeout(tick,step);}else box.__tw=setTimeout(()=>{i=0;
  cs.forEach(c=>c.style.visibility='hidden');tick();},1600);};
 box.__tw=setTimeout(tick,step);
}
/* 游戏内面板: the preview is the reader's own panel (web/reader/panel-preview.html loads the same modules as the game's reader), shown
   on a 1120×630 game screen; the box shows the open panel and a margin of the screen around it, scaled to fit (2026-12-08 review:
   the whole screen at 42% of the window left its text at ~5 px). It cannot be clicked. The form's values, saved or not, are handed to it as the
   stored 'megulit-menu-background' object the reader reads in game. */
const FRAME={w:1120,h:630};
const rawHomeImage=()=>{const v=getComputedStyle(document.querySelector('.app-backdrop')||document.documentElement).getPropertyValue('--home-image').trim(),m=/^url\(\s*(['"]?)([\s\S]*?)\1\s*\)$/.exec(v);
 const src=m&&m[2]?m[2]:`assets/default-background-${document.documentElement.dataset.theme==='light'?'light':'dark'}.webp`;try{return new URL(src,document.baseURI).href;}catch{return src;}};
function panelDraft(s,stored){const out={...stored,panels:{...(stored?.panels||{})},surfaces:{...(stored?.surfaces||{})}};
 for(const p of ['menu','log','card']){out.panels[p]={...out.panels[p]};for(const g of window.MeguPanelLook?.GROUPS||[])for(const k of g.keys){const v=Number(s[`panels.${p}.${k}`]);if(Number.isFinite(v))out.panels[p][k]=v;}
  if(s[`surfaces.${p}`])out.surfaces[p]=s[`surfaces.${p}`];}
 return out;}
function realPanels(box,{api,locale}){
 const stage=box.querySelector('.sp-stage');stage.classList.add('sp-real');
 stage.innerHTML=`<div class="sp-scene sp-real-screen" style="width:${FRAME.w}px;height:${FRAME.h}px"><iframe src="reader/panel-preview.html" tabindex="-1" aria-hidden="true" inert title=""></iframe></div>`;
 const frame=stage.querySelector('iframe'),call=(action,params)=>typeof api==='function'?api(action,params).catch(()=>null):Promise.resolve(null);
 /* what the reader reads besides this form: the stored panel object (its own picture switch), the in-game picture, the theme */
 const context=Promise.all([call('ui_state'),call('asset_get',{slot:'panels'}),call('preferences')]).then(([ui,game,prefs])=>{let stored={};try{stored=JSON.parse(ui?.['megulit-menu-background']||'{}')||{};}catch{}
  return {stored,game:typeof game==='string'?game:'',appearance:{themeMode:prefs?.themeMode||document.documentElement.dataset.theme||'dark',...(prefs?.accent?{accent:prefs.accent}:{})}};});
 const ready=new Promise(resolve=>{const check=()=>{const p=frame.contentWindow?.__megulitPanelPreview;if(p){resolve(p.ready?p:null);return true;}return false;};
  const done=()=>{if(check()){removeEventListener('megulit-panel-preview',done);}};addEventListener('megulit-panel-preview',done);frame.addEventListener('load',()=>setTimeout(done,0));});
 let want=null,busy=false;
 const run=async()=>{if(busy)return;busy=true;try{while(want){const {s,kind,part}=want;want=null;const p=await ready;if(!p||!frame.isConnected)return;const c=await context;
  await p.apply({scene:{home:rawHomeImage(),game:c.game},panels:panelDraft(s,c.stored),language:locale,appearance:c.appearance});if(p.kind!==kind)await p.show(kind);p.mark(part);await fit();}}
  finally{busy=false;}};
 /* cropped to the open panel plus a margin, scaled to the box width and about two thirds of the window's height, never so small that
    the panel's body text reads under 11 px (the box grows instead); a crop wider than the game screen widens the screen, so the box has no empty sides */
 const frames=()=>new Promise(resolve=>{const w=frame.contentWindow;if(!w)return resolve();w.requestAnimationFrame(()=>w.requestAnimationFrame(resolve));});
 let fitting=0;
 const fit=async()=>{const p=await ready;if(!p||!frame.isConnected)return;const run=++fitting,screen=stage.querySelector('.sp-real-screen');
  for(let pass=0;pass<3;pass++){const b=p.bounds?.();if(!b||run!==fitting)return;
   const m=24,pw=b.w+2*m,ph=Math.min(FRAME.h,b.h+2*m),availW=stage.clientWidth||1,chrome=box.offsetHeight-stage.offsetHeight,availH=Math.max(240,Math.round(split(box)?innerHeight-(parseFloat(box.style.getPropertyValue('--sp-top'))||0)-40:box.dataset.pinned!==undefined?innerHeight*.33:innerHeight*.66)-chrome);
   const z=Math.min(availW/pw,1,Math.max(Math.min(availH/ph,1),11/b.font)),viewW=availW/z,width=Math.max(FRAME.w,Math.ceil(viewW));
   if(Math.round(parseFloat(screen.style.width))!==width){screen.style.width=width+'px';await frames();continue;}
   const left=Math.max(0,Math.min(width-viewW,b.x+b.w/2-viewW/2)),top=Math.max(0,Math.min(FRAME.h-ph,b.y-m));
   screen.style.left='0px';screen.style.transform=`translate(${(-left*z).toFixed(1)}px,${(-top*z).toFixed(1)}px) scale(${z.toFixed(4)})`;
   stage.style.height=Math.round(ph*z)+'px';box.dataset.zoom=z.toFixed(3);return;}};
 return {render:(s,kind,part)=>{want={s,kind,part};run();},fit,frame};
}

/* 2026-12-07 (owner: 「好多东西都是盲操」): the setting under the pointer (or being dragged) is marked on the preview. Text: the
   part it changes is outlined, and spacing gets guide lines (line boxes, letter boxes, the gap, the padding, the line width).
   Panels: the layer a slider changes is brought forward (data-part). The guides measure the drawn preview, so they follow it. */
const GUIDES=[[/^lineHeight$/,'lines','.sp-ja'],[/^translationLineHeight$/,'lines','.sp-zh'],[/^japaneseSpacingPx$/,'letters','.sp-ja .sp-c'],[/^chineseSpacingPx$/,'letters','.sp-zh .sp-z'],
 [/^gap$/,'gap'],[/^paddingX$/,'padX'],[/^paddingY$/,'padY'],[/^translationWidth$/,'width','.sp-zh'],[/^(ruby|furigana)/,'box','.sp-ja rt'],
 [/^(japanese|textGradient|textColor|readText|english|typewriter|display|autoScale|shadow)/,'box','.sp-ja'],[/^(chinese|translation)/,'box','.sp-zh']];
function textGuides(box,t){
 const scene=box.querySelector('.sp-scene');scene?.querySelector('.sp-guides')?.remove();const key=box.dataset.focus;if(!scene||!key)return;
 const rule=GUIDES.find(([re])=>re.test(key));if(!rule)return;const [,kind,selector]=rule;
 const base=scene.getBoundingClientRect(),z=base.width/(scene.offsetWidth||base.width||1)||1;
 const rel=r=>({x:(r.left-base.left)/z,y:(r.top-base.top)/z,w:r.width/z,h:r.height/z});
 const layer=document.createElement('div');layer.className='sp-guides';layer.dataset.kind=kind;layer.setAttribute('aria-hidden','true');
 const add=(cls,{x,y,w,h},label)=>{const d=document.createElement('i');d.className='sp-g '+cls;d.style.cssText=`left:${x}px;top:${y}px;width:${Math.max(0,w)}px;height:${Math.max(0,h)}px`;if(label)d.dataset.label=label;layer.append(d);return d;};
 const one=selector&&scene.querySelector(selector),win=scene.querySelector('.sp-window');
 if(kind==='box')scene.querySelectorAll(selector).forEach((el,i)=>add('sp-g-box',rel(el.getBoundingClientRect())));
 else if(kind==='lines'&&one){
  /* each line box: centred on the glyphs of that line, as tall as the computed line height */
  const range=document.createRange();range.selectNodeContents(one);const lh=parseFloat(getComputedStyle(one).lineHeight)||0,area=rel(one.getBoundingClientRect()),rows=[];
  for(const r of range.getClientRects()){if(!r.width)continue;const mid=(r.top+r.bottom)/2;const row=rows.find(x=>Math.abs(x.mid-mid)<4*z);if(!row)rows.push({mid});}
  rows.sort((a,b)=>a.mid-b.mid).forEach((row,i)=>add('sp-g-line',{x:area.x,y:(row.mid-base.top)/z-lh/2,w:area.w,h:lh},i===0?t.guide.lines:''));}
 else if(kind==='letters')[...scene.querySelectorAll(selector)].slice(0,12).forEach((el,i)=>add('sp-g-letter',rel(el.getBoundingClientRect()),i===0?t.guide.letters:''));
 else if(kind==='gap'){const ja=scene.querySelector('.sp-ja'),zh=scene.querySelector('.sp-zh');if(ja&&zh){const a=rel(ja.getBoundingClientRect()),b=rel(zh.getBoundingClientRect());
  const top=Math.min(a.y+a.h,b.y),bottom=Math.max(a.y+a.h,b.y);add('sp-g-gap',{x:Math.min(a.x,b.x),y:top,w:Math.max(a.w,b.w),h:Math.max(2,bottom-top)},t.guide.gap);}}
 else if((kind==='padX'||kind==='padY')&&win){const w=rel(win.getBoundingClientRect()),cs=getComputedStyle(win),pl=parseFloat(cs.paddingLeft),pr=parseFloat(cs.paddingRight),pt=parseFloat(cs.paddingTop),pb=parseFloat(cs.paddingBottom);
  if(kind==='padX'){add('sp-g-pad',{x:w.x,y:w.y,w:pl,h:w.h},t.guide.padX);add('sp-g-pad',{x:w.x+w.w-pr,y:w.y,w:pr,h:w.h});}
  else{add('sp-g-pad',{x:w.x,y:w.y,w:w.w,h:pt},t.guide.padY);add('sp-g-pad',{x:w.x,y:w.y+w.h-pb,w:w.w,h:pb});}}
 else if(kind==='width'&&one){const a=rel(one.getBoundingClientRect());add('sp-g-box',a);add('sp-g-edge',{x:a.x+a.w-1,y:a.y-6,w:2,h:a.h+12},t.guide.width);}
 if(layer.childElementCount)scene.append(layer);
}
/* 游戏内面板: which layer of the panel a slider changes */
const panelPart=key=>/^panels\./.test(key)?window.MeguPanelLook?.groupOf(key)||'':'';

/* 2026-12-12 (owner: 「这里设置太难用了 全被盖住了」) a wide page puts the settings on the left and the preview on the right, pinned in view at
   about 40% of the width, so nothing scrolls under it (settings-preview-layout.css). A narrow page shows it above the settings, scrolling away
   with them unless 「固定预览」 is on; then it pins as before, at most a third of the window high. */
const split=box=>getComputedStyle(box).gridColumnStart==='2';
let pinned=false;
export function mountSettingsPreview({content,section,values,locale,readerLayout,api}){
 if(!['text','panels'].includes(section)||!values)return;
 const form=content.querySelector('#advanced-settings-form');if(!form)return;
 const t=T[locale]||T.zh,box=document.createElement('section');box.className='sp-preview';box.setAttribute('aria-label',t.title);
 box.innerHTML=`<div class="sp-head"><span>${t.title}</span><small class="sp-cap">${t.how?.[section]||t.hint}</small>${section==='text'?`<span class="sp-read mg-subnav-track is-minor" role="group"><button type="button" data-read="0" aria-pressed="true">${t.unread}</button><button type="button" data-read="1" aria-pressed="false">${t.read}</button></span>`:''}${section==='text'&&LINES.length>1?`<button type="button" class="sp-next">${t.next}</button>`:''}<button type="button" class="sp-pin mg-btn-text" aria-pressed="${pinned}" title="${t.pinHint}">${t.pin}</button></div><div class="sp-stage"></div>`;
 box.querySelectorAll('.sp-read button').forEach(b=>b.addEventListener('click',()=>{box.dataset.read=b.dataset.read;box.querySelectorAll('.sp-read button').forEach(x=>x.setAttribute('aria-pressed',
  String(x===b)));draw();}));
 box.querySelector('.sp-next')?.addEventListener('click',()=>{lineIndex=(lineIndex+1+Math.floor(Math.random()*(LINES.length-1)))%LINES.length;draw();});
 (form.querySelector('.settings-page-tabs')||form.querySelector('.settings-section-title'))?.after(box);
 if(pinned)box.dataset.pinned='';box.querySelector('.sp-pin').addEventListener('click',event=>{pinned=!pinned;event.currentTarget.setAttribute('aria-pressed',String(pinned));if(pinned)box.dataset.pinned='';else delete box.dataset.pinned;pin();draw();});
 const activeKind=()=>form.querySelector('.settings-page-tabs [aria-selected="true"]')?.dataset.page||'menu';
 const real=section==='panels'?realPanels(box,{api,locale}):null;
 /* 2026-11-14 (user): the preview stays in view. It is sticky just under the sticky search bar while the options scroll
    beneath it, and kept compact: the scene is scaled down as a whole, like a thumbnail (never clipped or re-wrapped) so the whole box fits in ~30% of the window.
    One layout read per animation frame; the pin offset is measured only on mount and resize. */
 const scroller=box.closest('.settings-content');
 const pin=()=>{if(!scroller||!box.isConnected)return;const search=scroller.querySelector('.settings-search-bar')||scroller.querySelector('.settings-search');const st=search?getComputedStyle(search):null;
  const top=st&&st.position==='sticky'?(parseFloat(st.top)||0)+search.offsetHeight+8:8;box.style.setProperty('--sp-top',top+'px');
  /* a preview beside the settings or scrolling with them covers nothing: only the search bar is kept clear above a scrolled-to row */
  const covers=!split(box)&&box.dataset.pinned!==undefined;box.dataset.layout=split(box)?'side':covers?'pinned':'flow';
  scroller.style.scrollPaddingTop=(top+parseFloat(getComputedStyle(scroller).paddingTop||0)+(covers?box.offsetHeight+8:0))+'px';};
 const fit=()=>{const stage=box.querySelector('.sp-stage'),scene=stage?.querySelector('.sp-scene');if(!scene)return;scene.style.transform='';stage.style.height='';
  /* beside the settings: a 16:9 game screen (taller when the text needs it) as high as the window allows */
  const side=split(box);scene.style.minHeight=side?Math.round(scene.offsetWidth*9/16)+'px':'';
  const room=side?innerHeight-(parseFloat(box.style.getPropertyValue("--sp-top"))||0)-160:innerHeight*.32;
  const natural=scene.offsetHeight,chrome=box.offsetHeight-stage.offsetHeight,z=Math.max(.45,Math.min(1,(Math.round(room)-chrome)/natural));
  if(z<.995){scene.style.transformOrigin='50% 0';scene.style.transform='scale('+z.toFixed(3)+')';stage.style.height=Math.round(natural*z)+'px';}};
 let frame=0;const draw=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(!box.isConnected)return;const v=readValues(form,values);if(section==='text')textPreview(box,
  v,readerLayout);else{real.render(v,activeKind(),box.dataset.part||'');real.fit();}if(section==='text'){fit();textGuides(box,t);}});};
 /* the setting under the pointer, focused or being changed is the one marked; the chip names it */
 const chip=document.createElement('span');chip.className='sp-focus';chip.hidden=true;box.querySelector('.sp-head').append(chip);
 const keyOf=target=>{const row=target?.closest?.('.settings-row');return row&&form.contains(row)?row.querySelector('[name]')?.name||'':'';};
 const mark=key=>{if((box.dataset.focus||'')===key)return;if(key)box.dataset.focus=key;else delete box.dataset.focus;
  const part=section==='panels'?panelPart(key):'';if(part)box.dataset.part=part;else delete box.dataset.part;if(real)draw();
  const label=key&&form.elements.namedItem(key)?.closest('.settings-row')?.querySelector('.settings-label')?.textContent.trim();
  chip.textContent=label?t.editing+label:'';chip.hidden=!label||section==='panels'&&!part;if(section==='text')textGuides(box,t);};
 form.addEventListener('pointerover',event=>{if(!event.buttons)mark(keyOf(event.target));});
 form.addEventListener('pointerleave',event=>{if(!event.buttons&&!form.contains(document.activeElement?.closest?.('.settings-row')))mark('');});
 form.addEventListener('focusin',event=>mark(keyOf(event.target)));
 form.addEventListener('focusout',event=>{if(!keyOf(event.relatedTarget))mark('');});
 const onResize=()=>{if(!box.isConnected){removeEventListener('resize',onResize);return;}pin();draw();};addEventListener('resize',onResize,{passive:true});requestAnimationFrame(pin);
 form.addEventListener('input',e=>{if(e.target.type==='color')e.target.dataset.touched='1';mark(keyOf(e.target));draw();});form.addEventListener('change',draw);
 form.querySelector('.settings-page-tabs')?.addEventListener('click',()=>setTimeout(draw,0));
 if(typeof ResizeObserver==='function')new ResizeObserver(draw).observe(box);
 draw();
}
