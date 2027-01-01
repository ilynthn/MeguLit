(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MeguLitGameStyle = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const textLayers = globalThis.__megulitReaderLayout?.textLayers ?? {
    translationBlurRadius:7,translationOpacity:1,japaneseOpacity:1,nameOpacity:1,rubyOpacity:1,
    choiceJpOpacity:1,choiceRubyOpacity:1,choiceCnOpacity:1,menuJpOpacity:1,menuRubyOpacity:1,menuCnOpacity:1
  };
  const defaults = Object.freeze({
    ...textLayers,legacyTranslationBlur:false,
    translationPrompt:'',choiceFont:'game',choiceSelectedColor:'',choiceUnselectedColor:'',
    /* 2026-11-28 option overlay (choice-overlay.js): its translation and furigana, adjustable like the line's. Empty colour / font = as
       before (the translation colour, the option's own font); scales are % of the size picked from the option's row; offsets px. */
    choiceCnColor:'',choiceCnScale:100,choiceCnFont:'',choiceCnX:0,choiceCnY:0,choiceRubyScale:100,choiceRubyFont:'',choiceRubyX:0,choiceRubyY:0,
    /* 2026-12-03 menu and interface text (art-text.js: menus, galleries, system screens, text on pictures), adjustable like the options'.
       Empty font / colour = as before (the line's fonts, the colour read from the game's own text); scale is % of the size taken from
       the game's row; menuCnPlace 'auto' = where MeguLit puts each kind of text, 'below' / 'side' = under or beside the original; offsets px. */
    menuJpFont:'',menuCnFont:'',menuCnColor:'',menuCnScale:100,menuCnPlace:'auto',menuCnX:0,menuCnY:0,
    typewriter:true,typewriterSpeed:35,rubyFade:0, layoutVersion: 22, style: 'classic', display: 'bilingual', translationInline: false, japaneseOneLine: false, translationAutoShrink: false, translationAutoPlace: false, translationPlace: 'below', furigana: true, japaneseSize: 34,
    translationSize: 30, rubyScale: .55, rubyOffsetX:0, rubyOffsetY:3, rubyRowOffsets:'',rubyRowOffsetsX:'', lineHeight: null, lineHeightMode:'offset', translationLineHeight:0, japaneseSpacing:0, japaneseSpacingPx:0,chineseSpacingPx:0, gap: -2, translationWidth: 75,
    paddingX: 20, paddingY: 10, textColor: '#fffaf2', colorSource: '', readTextColor: '', speechTextColor: '', narrationTextColor: '', textGradient:false, textGradientTop:'#fffaf2', textGradientBottom:'#a8c8ff', readTextGradient:false, readTextGradientTop:'#b0e2ff', readTextGradientBottom:'#639bd1', textGradientStart:0, readTextGradientStart:0, shadow: 'outline', autoScale: true,
    bindEnabled: false, interfaceMode:'normal', gameProcess: '', x: 4, y: 70, width: 92, widthSource: '', height: 27, anchorDX: 0, anchorDY: 0,
    autoGameStyle:true, livePosition:false, hookProfile:'read', hookAutoStart:true, hookHide:true, hookHideNames:false, choiceTextToGame:true, hookFast:true, mask: false, maskMode: 'hook',
    scanAuto: true, scanX: 2, scanY: 60, scanWidth: 96, scanHeight: 38, blurRadius: 13, maskPadding: 6, fastMask:true,
    maskVersion:26, maskStyle:'blend', japaneseBold:false, chineseBold:false, translationBlur:false,
    hideWaitMarker:false,relocateWaitMarker:false,waitCoverStyle:'frame',
    /* 2026-12-18 cover mode (Alt+T 内嵌, cover-frame.js): off unless the user turns it on. coverFrameLook '' = this game's default look
       (profile placement.coverFrameLook), else 'blend' | 'blur' | 'panel' | 'paper' (2026-12-22, shown as 悬浮框: 原位换字 / 夜幕 / 玻璃 / 和纸). Blur look: blur px and darkening %; panel look: colour
       ('' = taken from the game's box) and opacity %. coverFrameX/Y: how far the user moved the frame of those two looks, % of the game window (dragged, or the sliders in Alt+T); coverFrameW/H: the size the user gave that frame by its edges, % of the game window, 0 = the size of the scene's box; 原位换字 lies on the game's own rows and does not move. */
    /* 2026-12-22 悬浮框 looks: coverFrameFrost = how much the glass and paper looks blur the game under them (px, 20 as before),
       coverFrameCorner = their corner (px; 0 = the game box's shape or the rounded panel as before), coverFrameEdge = the light rim */
    /* 2026-12-23 coverFramePlace: 'x,y,w,h,cw,ch' (px), the frame's box when the user moved or sized it on a game whose box MeguLit had to
       search for: coverFrameX/Y/W/H count from it, so what the search answers later does not move the frame. '' = from the scene's box */
    coverFrame:false,coverFrameSource:'',coverFrameLook:'',coverFrameBlur:24,coverFrameDim:60,coverFrameTint:'',coverFrameAlpha:80,coverFrameFrost:20,coverFrameCorner:0,coverFrameEdge:true,coverFrameX:0,coverFrameY:0,coverFrameW:0,coverFrameH:0,coverFramePlace:'',
    japaneseFont:'notoSansJP', japaneseFontSource:'game', chineseFont:'notoSansSC', rubyFont:'notoSansJP', englishFont:'inherit',
    englishEnabled:false, englishSize:34, englishSpacingPx:0, englishBold:false,
    englishOutline:true, englishOutlineColor:'#ffffff', englishOutlineWidth:1,
    japaneseOutline:true, chineseOutline:true, japaneseOutlineColor:'#ffffff', chineseOutlineColor:'#ffffff', rubyOutline:true, rubyOutlineColor:'#ffffff', rubyOutlineWidth:.45,
    japaneseOutlineWidth:1, chineseOutlineWidth:1
  });
  const layerRanges=Object.fromEntries(Object.keys(textLayers).map(key=>[key,[0,key==='translationBlurRadius'?20:1]]));
  const ranges = {
    ...layerRanges,
    menuCnScale:[50,200],menuCnX:[-200,200],menuCnY:[-120,120],choiceCnScale:[50,200],choiceRubyScale:[50,200],choiceCnX:[-200,200],choiceCnY:[-120,120],choiceRubyX:[-60,60],choiceRubyY:[-60,60], typewriterSpeed:[5,120], coverFrameBlur:[8,48], coverFrameDim:[0,80], coverFrameFrost:[0,48], coverFrameCorner:[0,48], coverFrameAlpha:[40,100], coverFrameX:[-50,50], coverFrameY:[-50,50], coverFrameW:[0,100], coverFrameH:[0,100], rubyFade:[0,1000], japaneseSize:[14,60], translationSize:[12,60], englishSize:[12,60], englishSpacingPx:[-15,25],englishOutlineWidth:[0,4],rubyScale:[.2,.85], rubyOffsetX:[-40,40],rubyOffsetY:[-100,100],
    lineHeight:[-1.9,4], translationLineHeight:[-.8,3], japaneseSpacing:[-.05,.5],japaneseSpacingPx:[-15,25],chineseSpacingPx:[-15,25], gap:[-28,40], translationWidth:[0,100], paddingX:[-200,200], paddingY:[-40,60],
    x:[0,95], y:[0,95], width:[20,100], height:[10,90],
    scanX:[0,95], scanY:[0,95], scanWidth:[5,100], scanHeight:[5,100], blurRadius:[5,30], maskPadding:[0,10],japaneseOutlineWidth:[0,4],chineseOutlineWidth:[0,4],rubyOutlineWidth:[0,2] };
  function clean(value = {}) {
    if (!value || typeof value !== 'object') value = {};
    // Signed em adjustment from the old 1.95 baseline. Migrate old ratios exactly once.
    if(value.lineHeightMode!=='offset'&&value.lineHeightMode!=='pitch'&&Number(value.lineHeight)>=0&&Number.isFinite(Number(value.lineHeight))&&value.lineHeight!=null&&value.lineHeight!=='')value={...value,lineHeight:Number(value.lineHeight)-1.95};
    const result = { ...defaults };
    if (value.lineHeightMode === 'pitch') result.lineHeightMode = 'pitch';
    for (const [key, [min,max]] of Object.entries(ranges)) {
      const number = value[key] === '' || value[key] == null ? NaN : Number(value[key]);
      // A maximum legacy offset of 4 with ruby corresponds to 4.6 on the pitch scale.
      const upper = key === 'lineHeight' && result.lineHeightMode === 'pitch' ? max + .6 : max;
      if (Number.isFinite(number)) result[key] = Math.max(min, Math.min(upper, number));
    }
    for (const key of ['typewriter','furigana','autoScale','fastMask','scanAuto']) result[key] = value[key] !== false;
    for (const key of ['hideWaitMarker','relocateWaitMarker','translationInline','japaneseOneLine']) result[key] = value[key] === true;
    /* Alt+T 「译文放不下时自动缩小」 / 「自动挪开」. 2026-12-27 (maintainer): both off unless switched on. The translation stands under the
       Japanese at the user's size; one that does not fit shows one row, the wheel brings the rest */
    for (const key of ['translationAutoShrink','translationAutoPlace']) result[key] = value[key] === true;
    /* Alt+T 「译文位置」 (2027-01-01, maintainer): under the Japanese unless the user asked for over it; settings saved before have no such key */
    result.translationPlace = value.translationPlace === 'above' ? 'above' : 'below';
    for(const key of ['textGradient','readTextGradient'])result[key]=value[key]===true;
    // Where the top colour starts turning into the bottom colour, as % of the line height (0 = from the top).
    for(const key of ['textGradientStart','readTextGradientStart'])if(Number.isFinite(Number(value[key])))result[key]=Math.max(0,Math.min(95,Number(value[key])));
    for(const key of ['textGradientTop','textGradientBottom','readTextGradientTop','readTextGradientBottom'])if(/^#[0-9a-f]{6}$/i.test(value[key]))result[key]=value[key];
    if(typeof value.translationPrompt==='string')result.translationPrompt=value.translationPrompt.trim();
    if(['game','originalGothic','originalMincho','yuGothic','yuMincho','meiryo'].includes(value.choiceFont)||/^game:[0-9a-f]{10}$/.test(value.choiceFont))result.choiceFont=value.choiceFont;
    for(const key of ['choiceSelectedColor','choiceUnselectedColor','choiceCnColor','menuCnColor'])if(/^#[0-9a-f]{6}$/i.test(value[key]))result[key]=value[key];
    /* E264 per-row furigana Y offsets, px, comma separated, row 1 first */
    if(typeof value.rubyRowOffsets==='string')result.rubyRowOffsets=value.rubyRowOffsets.split(',').slice(0,16).map(n=>Math.max(-100,Math.min(100,Number(n)||0))).join(',').replace(/^(0,)*0$/,'');
if(typeof value.rubyRowOffsetsX==='string')result.rubyRowOffsetsX=value.rubyRowOffsetsX.split(',').slice(0,16).map(n=>Math.max(-100,Math.min(100,Number(n)||0))).join(',').replace(/^(0,)*0$/,'');
    result.bindEnabled = value.bindEnabled === true;
    result.autoGameStyle=value.autoGameStyle!==false;result.livePosition=value.livePosition===true;
    if(['read','euphoria474','embed','off'].includes(value.hookProfile))result.hookProfile=value.hookProfile;
    result.hookAutoStart=value.hookAutoStart!==false;result.hookFast=value.hookFast!==false;
    result.hookHide=value.hookHide!==false;result.hookHideNames=value.hookHideNames===true;result.choiceTextToGame=value.choiceTextToGame!==false;/* a click on an option's text picks it, in every game; off: it looks the word up (interaction.js) *//* 2026-12-08 名字牌也换成 MeguLit 的字 (core/name-plate.cjs): off unless set */
    result.interfaceMode=value.interfaceMode==='translation'?'translation':'normal';
    result.japaneseBold = value.japaneseBold === true;
    result.chineseBold = value.chineseBold === true;
    /* user 2026-11-13: the game's own font wins unless the user picked another one after the font-follow migration */
    result.japaneseFontSource = value.japaneseFontSource === 'user' ? 'user' : 'game';
    result.translationBlur = value.translationBlur === true;
    // Old releases blurred only dialogue and choices. Keep their LOG clear until the user adjusts blur.
    result.legacyTranslationBlur = result.translationBlur && (value.legacyTranslationBlur === true || !Object.hasOwn(value,'translationBlurRadius'));
    result.englishEnabled = value.englishEnabled === true;
    result.englishBold = value.englishBold === true;
    for(const key of ['japaneseOutline','chineseOutline','englishOutline'])result[key]=value[key]!==false;
    if(fontOptions.chineseFont.some(([id])=>id===value.choiceCnFont))result.choiceCnFont=value.choiceCnFont;
    if(fontOptions.rubyFont.some(([id])=>id===value.choiceRubyFont))result.choiceRubyFont=value.choiceRubyFont;
    if(fontOptions.japaneseFont.some(([id])=>id===value.menuJpFont))result.menuJpFont=value.menuJpFont;
    if(fontOptions.chineseFont.some(([id])=>id===value.menuCnFont))result.menuCnFont=value.menuCnFont;
    if(['below','side'].includes(value.menuCnPlace))result.menuCnPlace=value.menuCnPlace;
    for(const key of ['japaneseFont','chineseFont','rubyFont','englishFont']){
      if(fontOptions[key].some(([id])=>id===value[key])||key!=='englishFont'&&/^game:[0-9a-f]{10}$/.test(value[key])||(key==='japaneseFont'||key==='rubyFont')&&/^engine:[^"\<>;{}]{1,64}$/.test(value[key]))result[key]=value[key];
    }
    if(value.maskVersion!==26&&value.rubyFont==='gothic')result.rubyFont='round';
    if(value.japaneseSpacingPx==null&&Number.isFinite(Number(value.japaneseSpacing)))result.japaneseSpacingPx=Math.max(-15,Math.min(25,Number(value.japaneseSpacing)*result.japaneseSize));
    result.rubyOutline=value.rubyOutline!==false;for(const key of ['japaneseOutlineColor','chineseOutlineColor','rubyOutlineColor','englishOutlineColor'])if(/^#[0-9a-f]{6}$/i.test(value[key]))result[key]=value[key];
    if(['blend','blur'].includes(value.maskStyle))result.maskStyle=value.maskStyle;
    if(['frame','blend'].includes(value.waitCoverStyle))result.waitCoverStyle=value.waitCoverStyle;
    result.coverFrame=value.coverFrame===true;result.coverFrameSource=value.coverFrameSource==='user'?'user':'';
    if(['blend','blur','panel','paper'].includes(value.coverFrameLook))result.coverFrameLook=value.coverFrameLook;
    result.coverFrameEdge=value.coverFrameEdge!==false;
    if(/^#[0-9a-f]{6}$/i.test(value.coverFrameTint))result.coverFrameTint=value.coverFrameTint;
    if(/^-?[0-9]{1,5},-?[0-9]{1,5}(,[1-9][0-9]{0,4}){4}$/.test(value.coverFramePlace))result.coverFramePlace=value.coverFramePlace;
    if(value.maskVersion!==26)result.maskPadding=Math.max(6,result.maskPadding);
    if (['local','hook'].includes(value.maskMode)) result.maskMode = value.maskMode;
    // OCR cover only by the user's own choice (user, 2026-11-05). Older automatic writes carry no source and revert to Hook.
    result.maskModeSource = value.maskModeSource === 'user' ? 'user' : '';
    /* 2026-11-12 (user: "禁止使用ocr遮盖") the original is never covered by OCR, not even by an older saved choice */
    if (result.maskMode === 'local') { result.maskMode = 'hook'; result.maskModeSource = ''; }
    result.mask = false;
    // 'user' once the user set a text size by hand: automatic calibration then keeps it (issue 119).
    result.sizeSource = value.sizeSource === 'user' ? 'user' : '';
    // 'user' once the user dragged the text box wider by hand (文字换行宽度): a measured or default width is ''.
    result.widthSource = value.widthSource === 'user' ? 'user' : '';
    /* 2026-11-29 (群友, 1.4.26: 「会设置的颜色跟原文颜色变来变去」) who chose the text colours: 'user' = picked in Alt+T or Settings,
       kept over the game's colour for every line; '' = measured or default, and with 同步原文样式 each line takes the game's colour. */
    result.colorSource = value.colorSource === 'user' ? 'user' : '';
    if (value.layoutVersion !== 22) {
      result.japaneseSize = Math.max(34, result.japaneseSize);
      result.translationSize = Math.max(30, result.translationSize);
    }
    /* 2026-11-20 (user: 假名注音默认往下调一点、译文和日文间距默认也小点): a saved settings blob from before moves once, ruby 3 px lower and the gap 8 px smaller (old default 6 = new default -2); typed values are saved with the mark and never move */
    if (value.spacingDefaults !== 1 && value.layoutVersion !== undefined) { const n = v => Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : null; result.gap = Math.max(-28, Math.min(40, (n(value.gap) ?? 6) - 8)); result.rubyOffsetY = Math.max(-100, Math.min(100, Math.round(((n(value.rubyOffsetY) ?? 0) + 3) * 10) / 10)); }
    result.spacingDefaults = 1; /* written by this version: core/gal-native.cjs moves only older saved spacing, once */
    for (const key of ['textColor']) if (/^#[0-9a-f]{6}$/i.test(value[key])) result[key] = value[key];
    // Colour of lines the game marks as already read; empty = same as textColor.
    if (value.readTextColor === '' || /^#[0-9a-f]{6}$/i.test(value.readTextColor)) result.readTextColor = value.readTextColor;
    for (const key of ['speechTextColor','narrationTextColor']) if (value[key] === '' || /^#[0-9a-f]{6}$/i.test(value[key])) result[key] = value[key];
    if (['classic','clean','custom'].includes(value.style)) result.style = value.style;
    if (['bilingual','japanese','chinese','bilingual-en','english','none'].includes(value.display)) result.display = value.display;
    if (['outline','soft','none'].includes(value.shadow)) result.shadow = value.shadow;
    if (typeof value.gameProcess === 'string') result.gameProcess = value.gameProcess.slice(0,100);
    /* 2026-11-19 the remembered game is its full program path (many engines share a program name: BGI.exe, cs2.exe, SiglusEngine.exe) */
    if (typeof value.gameExecutable === 'string') result.gameExecutable = value.gameExecutable.slice(0,1000);
    /* 2026-11-19 the anchored line's offset from the game's own place (client %), kept apart from the box position x/y */
    for (const k of ['anchorDX','anchorDY']) if (Number.isFinite(Number(value[k])) && value[k] !== '' && value[k] !== null) result[k] = Math.max(-95, Math.min(95, Math.round(Number(value[k]) * 10) / 10));
    return result;
  }
  /* E550 per-line colour (ファタモルガーナの館: narration grey #9d9d9d, speech white). lineKind: 'speech' for a line in
     brackets (「」『』（）, also after a speaker name), 'narration' otherwise. lineColor: the engine's colour for this line when
     it reported one (not near black over light text: that is an outline), else the colour learned for the line's kind, else ''
     (the plain text colour applies). In automatic mode a current draw overrides saved read/gradient colours. */
  function lineKind(text) {
    const t = String(text || '').replace(/^[\s　]+/, '');
    if (!t) return '';
    return /^(?:[^\s　「『（(“"]{1,16}[\s　]*)?[「『（(“"]/.test(t) && /[」』）)”"][\s　。、！？!?…―ー]*$/.test(t) ? 'speech' : 'narration';
  }
  /* near black over a light text setting: an outline, a shadow or a field nobody set (ISLAND sometimes came out black), unless the engine
     says the colour of its own text component (draw.inkIsText) */
  const outlineInk = (settings, c, lum) => lum(c) < 48 && !(/^#[0-9a-f]{6}$/i.test(String(settings.textColor || '')) && lum(settings.textColor) < 96)
    && globalThis.MeguLitProfile?.get?.('draw.inkIsText', false) !== true;
  /* certain: the colour argument of the engine's own draw call (draw.ownFill), never an outline or an unset field */
  function lineColor(settings, text='', engineColor='', certain=false) {
    if (!settings || settings.autoGameStyle === false || settings.colorSource === 'user') return '';
    const own = settings.textGradient || settings.readTextGradient || !!settings.readTextColor && String(settings.readTextColor).toLowerCase() !== String(settings.textColor).toLowerCase();
    const hex = c => /^#[0-9a-f]{6}$/i.test(String(c || ''));
    const lum = c => { const v = [1,3,5].map(i => parseInt(String(c).slice(i, i + 2), 16)); return v[0] * .2126 + v[1] * .7152 + v[2] * .0722; };
    if (hex(engineColor) && !(!certain && outlineInk(settings, engineColor, lum))) return engineColor.toLowerCase();
    if (own) return '';
    const kind = lineKind(text), learned = kind && settings[kind + 'TextColor'];
    return hex(learned) ? learned.toLowerCase() : '';
  }
  /* The engine told the colour of its own text (draw.inkIsText), it is dark, and it told no outline: the game sets bare dark glyphs on a
     light box. The reader's own stroke and glow are dark too and would only make them fat */
  function bareInk(settings, color) {
    if (globalThis.MeguLitProfile?.get?.('draw.inkIsText', false) !== true || !color || lineColor(settings, '', color) !== String(color).toLowerCase()) return false;
    return darkInk(color);
  }
  /* draw.plainOutline: the outline of a line painted in `color` whose own outline nobody told, '' where the settings' outline stays: a game that was
     calibrated, an outline the player changed (the white one is the kernel's, the black one core/text-defaults.cjs'), a gradient */
  function plainEdge(settings, color) {
    if (!settings || globalThis.MeguLitProfile?.get?.('draw.plainOutline', false) !== true || settings.textGradient || settings.readTextGradient) return '';
    for (const k of ['japanese','chinese','ruby']) if (settings[k + 'Outline'] === false || !/^#(?:0{6}|f{6})$/i.test(settings[k + 'OutlineColor']) || Number(settings[k + 'OutlineWidth']) !== defaults[k + 'OutlineWidth']) return '';
    const m = /^(#[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(color || settings.textColor || ''));
    return m ? (darkInk(m[1]) ? '#ffffff' : '#101014') + (m[2] || '') : '';
  }
  /* What to paint one sentence with, from what the game drew it with (style: fill, alpha, edge... from the engine's draw call or
     the game's pixels). color: #rrggbb or #rrggbbaa (the game dims or fades read text), edge: the outline colour or ''.
     sampled: the fill is this sentence's own evidence, not a learned or saved colour. copies: the whole look of the game's glyphs as a
     text-shadow (the engine told every copy it draws under them; none: 'none'), so the reader adds no stroke. bare: no outline and no glow at all. null: nothing to override. */
  function linePaint(settings, text='', engineColor='', style=null) {
    const hex = c => /^#[0-9a-f]{6}$/i.test(String(c || '')), drawn = style && hex(style.fill) ? String(style.fill).toLowerCase() : '';
    /* a line whose outline is told apart from its letters (style.look): the fill is the letters', near black too */
    const certain = !!drawn && style.own === true, fill = lineColor(settings, text, drawn || engineColor, certain || !!drawn && typeof style.look === 'string' && !!style.look);
    if (!fill) return null;
    const aa = a => Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
    const own = !!drawn && fill === drawn, sampled = own || hex(engineColor) && fill === String(engineColor).toLowerCase();
    const alpha = own && style.animated !== true && Number.isFinite(style.alpha) && style.alpha > .02 && style.alpha < .98 ? style.alpha : 1; /* animated: a fade-in may be running, not the sentence's opacity */
    const edge = own && hex(style.edge) && style.edge.toLowerCase() !== fill ? style.edge.toLowerCase() + (style.edgeAlpha > .02 && style.edgeAlpha < .98 ? aa(style.edgeAlpha) : '') : '';
    /* the engine told its outline and shadows (core/text-paths.cjs look): they are drawn as they are, and nothing where it has none */
    if (own && typeof style.look === 'string' && style.look) {
      const parts = style.look.split(';').filter(p => p !== 'none').map(p => p.split(':')), line = parts.find(p => p[0] === 's' || p[0] === 'o'), stem = Number(parts.find(p => p[0] === 'w')?.[1]) || 0, run = parts.find(p => p[0] === 'g');
      /* a text-shadow is cast by the letter without its outline: what the picture shows beyond an outline begins at the outline's edge (2026-12-25,
         four games whose shadow stayed under it). A gradient's shadow is cast by both (text-position.js) */
      const past = line?.[0] === 'o' && !run ? Number(line[1]) || 0 : 0, off = v => +(Number(v) + Math.sign(v) * past).toFixed(4);
      const glow = parts.filter(p => p[0] === 'h').map(p => off(p[1]) + 'em ' + off(p[2]) + 'em ' + p[3] + 'em #' + p[4]).join(',') || 'none';
      return { color: fill + (alpha < 1 ? aa(alpha) : ''), edge: line ? '#' + line[2] : '', sampled, glow, ...(line ? {} : { bare: true }),
        /* read off the game's own picture (core/glyph-look.cjs): how wide its outline is, and how thick its strokes (gal.js lineWeight) */
        ...(line?.[0] === 'o' ? { stroke: Number(line[1]) || 0 } : {}), ...(stem ? { stem } : {}),
        ...(run ? { run: '#' + run[1] + ',#' + run[2] } : {}) };
    }
    /* the soft copy KiriKiri lays under each letter (core/hook-native.cjs drawnPaint), in the engine's own numbers instead of the reader's stroke */
    const cast = certain && own && Array.isArray(style.cast) && style.cast.every(Number.isFinite) ? style.cast : null, under = cast && [style.edge, style.shadow].find(hex);
    if (under) {
      const ink = under.toLowerCase() + aa(style.edge ? style.edgeAlpha ?? 1 : style.shadowAlpha ?? 1), one = cast[0] + 'em ' + cast[1] + 'em ' + cast[2] + 'em ' + ink;
      return { color: fill + (alpha < 1 ? aa(alpha) : ''), edge: '', sampled, glow: Array(Math.max(1, Math.min(8, cast[3]))).fill(one).join(','), bare: true };
    }
    /* the glow follows the colour the line is really painted in, not the saved text colour */
    const copies = certain && own ? copiesOf(style.copies) : {}, painted = fill + (alpha < 1 ? aa(alpha) : '');
    /* a dark fill named by a draw call without an outline has none in the game */
    const plain = edge || copies.copies || hex(style?.shadow) || certain && own && darkInk(fill) ? '' : plainEdge(settings, painted);
    return { color: painted, edge, sampled, ...(certain && own || plain && darkInk(fill) ? { shadow: shadowFor(fill, settings.shadow) } : {}), ...copies, ...(plain ? { plain } : {}), /* a draw call that names a dark fill and no outline (draw.ownFill) is such text too: the reader's dark stroke round it left bitmap
         glyphs (ＭＳ ゴシック up to 22 px) hollow */
      ...(!copies.copies && !plain && sampled && !edge && (bareInk(settings, fill) || certain && own && darkInk(fill)) ? { bare: true } : {}) };
  }
  function copiesOf(c) {
    if (!c || !/^#[0-9a-f]{6}$/i.test(c.color) || !Array.isArray(c.at) || c.at.length > 8 || !c.at.every(p => Array.isArray(p) && p.length === 2 && p.every(n => Math.abs(n) <= 1))) return {};
    return { copies: c.at.map(([x, y]) => x + 'em ' + y + 'em 0 ' + c.color).join(',') || 'none' };
  }
  function paintFor(settings, read=false, engineColor='') {
    // An actual engine colour takes priority over a learned/manual gradient for that sentence.
    /* Saved read colours can come from calibration; they must not suppress this sentence's draw evidence. */
    /* An engine colour near black over a light text setting is a shadow/outline or an unset field, not the text (user: ISLAND sometimes came out black) */const lum=c=>{const v=[1,3,5].map(i=>parseInt(String(c).slice(i,i+2),16));return v[0]*.2126+v[1]*.7152+v[2]*.0722;};if(/^#[0-9a-f]{6}$/i.test(engineColor)&&outlineInk(settings,engineColor,lum))engineColor='';
    if(settings.autoGameStyle!==false&&settings.colorSource!=='user'&&/^#[0-9a-f]{6}$/i.test(engineColor))return {color:engineColor,gradient:'none',fill:'currentColor'};
    const prefix=read?'readText':'text',on=settings[prefix+'Gradient'];
    return {color:read?(settings.readTextColor||settings.textColor):settings.textColor,
      gradient:on?'linear-gradient(to bottom, '+settings[prefix+'GradientTop']+' '+(Number(settings[prefix+'GradientStart'])||0)+'%, '+settings[prefix+'GradientBottom']+' 100%)':'none',fill:on?'transparent':'currentColor'};
  }
  function paintVariables(paint, shadow) {
    const gradient=paint.gradient!=='none';
    return {'--megulit-gal-color':paint.color,'--megulit-gal-gradient':paint.gradient,'--megulit-gal-fill':paint.fill,
      '--megulit-gal-text-shadow':gradient?'none':shadow?shadowFor(paint.color,shadow):'var(--megulit-gal-shadow)',
      '--megulit-gal-jp-stroke':gradient?'0px':'var(--megulit-jp-stroke)',
      '--megulit-gal-cn-stroke':gradient?'0px':'var(--megulit-cn-stroke)',
      '--megulit-gal-jp-filter':gradient?'var(--megulit-gradient-jp-outline)':'none',
      '--megulit-gal-cn-filter':gradient?'var(--megulit-gradient-cn-outline)':'none'};
  }
  function defaultLineOffsetFor(ruby, layout) {
    return (ruby ? layout?.defaultRubyLineOffset : layout?.defaultLineOffset) ?? (ruby ? .6 : 0);
  }
  // Both controls and the renderer use the same signed adjustment from 1.95 em.
  function lineOffsetFor(settings, ruby=false, layout) {
    const room = ruby && settings.lineHeightMode !== 'pitch' ? .6 : 0;
    return Number.isFinite(settings.lineHeight) ? settings.lineHeight + room : defaultLineOffsetFor(ruby, layout);
  }
  function lineHeightFor(settings, ruby=false, layout) {
    return Math.max(.05, 1.95 + lineOffsetFor(settings, ruby, layout));
  }
  function insets(settings, scale=1) {
    const x=settings.paddingX*scale,y=settings.paddingY*scale;
    return {padX:Math.max(0,x),padY:Math.max(0,y),outX:Math.min(0,x),outY:Math.min(0,y)};
  }
  function scaleForViewport(viewportWidth, settings, bound) {
    if (!bound || !settings.autoScale) return 1;
    const width = Number(viewportWidth);
    if (!Number.isFinite(width) || width <= 0) return 1;
    const scale=width / (settings.width / 100) / 1280;
    return settings.autoGameStyle!==false?Math.max(.05,Math.min(16,scale)):Math.max(.6,Math.min(2,scale));
  }
  /* E477 (player, small ~470x350 window: MeguLit's embedded line came out ~30 px over the game's ~13 px and every re-fit
     kept it). The scale froze while the Alt+T menu was open and started at 1 (a desktop-sized font): binding and calibrating
     both happen with the menu open, so a re-fit re-used the stale scale. The game client size never depends on the menu,
     so the scale follows it whenever it is known; only the reader-width fallback is held while the menu is open. An
     automatic size is also capped by the client height, so the whole block stays inside a small game window. */
  function gameScaleFor(o) {
    const s=o.settings||defaults,layout=o.layout,dpr=Math.max(.5,Number(o.dpr)||1),previous=Number.isFinite(o.previous)&&o.previous>0?o.previous:1;
    const cw=Number(layout?.clientWidth),ch=Number(layout?.clientHeight);let scale;
    if(layout&&cw>0)scale=scaleForViewport(cw*s.width/100/dpr,s,o.bound);
    /* issue 468 (寒蝉, "一不小心就会显示得特别大"): without the game client's size the scale came from the reader layer's width,
       which is the whole desktop (overlay) or the Alt+T-grown layer, so a windowed game's text jumped to monitor/1280 size
       until the next layout. The scale only ever comes from the game client; without one it keeps the last one. */
    else return o.bound?previous:1;
    if(o.bound&&ch>0&&s.sizeSource!=='user'){const largest=Math.max(Number(s.japaneseSize)||0,s.display==='japanese'?0:Number(s.translationSize)||0);if(largest>0)scale=Math.min(scale,ch/dpr*.06/largest);}
    return Math.max(.05,scale);
  }
  const fonts = {
    /* 2026-11-13 (9-nine zh-TW line drew 問 as 履, 千恋 lines had single smaller glyphs): a system font named "SubahibiFont" is a
       borrowed-code patch font (PostScript SimHei) that covers only some characters with other glyphs; Chinese never falls back
       to it, and Microsoft YaHei (full GBK, simplified and traditional) comes before SimHei (GB2312 only), so a line keeps one font. */
    classic: { ja:'"MS Mincho","ＭＳ 明朝","Yu Mincho","Noto Serif JP",serif', zh:'"MeguLitSubahibiCN","Microsoft YaHei","SimHei",sans-serif' },
    clean: { ja:'"MS Gothic","ＭＳ ゴシック","Yu Gothic","Meiryo",sans-serif', zh:'"MeguLitSubahibiCN","Microsoft YaHei","SimHei",sans-serif' }
  };
  const shadows = {
    outline:'-1px 0 0 #171721b3,1px 0 0 #171721b3,0 -1px 0 #171721b3,0 1px 0 #171721b3,0 2px 3px #0009',
    soft:'0 1px 3px #000c', none:'none'
  };
  const japaneseFonts={originalGothic:'"MS Gothic","ＭＳ ゴシック",sans-serif',originalMincho:'"MS Mincho","ＭＳ 明朝",serif',yuMincho:'"Yu Mincho",serif',yuGothic:'"Yu Gothic",sans-serif',meiryo:'Meiryo,sans-serif'};
  const chineseFonts={patch:fonts.classic.zh,simhei:'SimHei,sans-serif',yahei:'"Microsoft YaHei",sans-serif',simsun:'SimSun,serif',kaiti:'KaiTi,serif'};
  const fontOptions={
    /* Noto Sans JP ships in web/fonts and is the default for the Japanese line when the game names no font of its own: MS Gothic,
       the old default, is drawn from its bitmap strikes at 22 px and under. Listed first and marked bundled. */
    japaneseFont:[
      ['notoSansJP','Noto Sans JP','sans','bundled'],['originalGothic','MS Gothic','sans'],['originalMincho','MS Mincho','serif'],
      ['yuGothic','Yu Gothic','sans'],['yuMincho','Yu Mincho','serif'],['meiryo','Meiryo','sans'],
      ['yuGothicUI','Yu Gothic UI','sans'],['meiryoUI','Meiryo UI','sans'],['msPGothic','MS PGothic','sans'],
      ['msUIGothic','MS UI Gothic','sans'],['msPMincho','MS PMincho','serif'],['bizUDGothic','BIZ UDゴシック','sans'],
      ['bizUDPGothic','BIZ UDPゴシック','sans'],['bizUDMincho','BIZ UD明朝','serif'],['bizUDPMincho','BIZ UDP明朝','serif'],
      ['notoSerifJP','Noto Serif JP','serif','bundled'],
    ],
    /* Noto Sans SC ships in web/fonts as well: the default font of the translation, listed first and marked bundled */
    chineseFont:[
      ['notoSansSC','Noto Sans SC','sans','bundled'],['patch','font.ttf','patch'],['simhei','SimHei','sans'],['yahei','Microsoft YaHei','sans'],
      ['simsun','SimSun','serif'],['kaiti','KaiTi','serif'],['yaheiUI','Microsoft YaHei UI','sans'],
      ['dengxian','DengXian','sans'],['nsimsun','NSimSun','serif'],['fangsong','FangSong','serif'],
      ['jhenghei','Microsoft JhengHei','sans'],['jhengheiUI','Microsoft JhengHei UI','sans'],
      ['mingliu','MingLiU','serif'],['pmingliu','PMingLiU','serif'],
      ['notoSerifSC','Noto Serif SC','serif',true],['notoSansTC','Noto Sans TC','sans',true],['notoSerifTC','Noto Serif TC','serif',true],
    ],
    englishFont:[
      ['inherit','','inherit'],['segoeUI','Segoe UI','sans'],['segoeVariable','Segoe UI Variable','sans'],
      ['arial','Arial','sans'],['calibri','Calibri','sans'],['cambria','Cambria','serif'],['georgia','Georgia','serif'],
      ['times','Times New Roman','serif'],['verdana','Verdana','sans'],['tahoma','Tahoma','sans'],
      ['trebuchet','Trebuchet MS','sans'],['bahnschrift','Bahnschrift','sans'],['candara','Candara','sans'],
      ['corbel','Corbel','sans'],['constantia','Constantia','serif'],['palatino','Palatino Linotype','serif'],
      ['bookAntiqua','Book Antiqua','serif',true],['centuryGothic','Century Gothic','sans',true],
      ['garamond','Garamond','serif',true],['aptos','Aptos','sans',true],['consolas','Consolas','mono'],
      ['cascadia','Cascadia Mono','mono'],['courier','Courier New','mono'],['lucidaConsole','Lucida Console','mono'],
    ],
  };
  /* Noto Sans JP ships in web/fonts (SIL OFL 1.1) and is the default furigana font: listed first, marked bundled, never 'install it first' */
  fontOptions.rubyFont=[
    ...fontOptions.japaneseFont.filter(([id])=>id==='notoSansJP'),
    ['round','Meiryo','round'],['gothic','MS Gothic','sans'],['mincho','MS Mincho','serif'],['inherit','','inherit'],
    ...fontOptions.japaneseFont.filter(([id])=>!['originalGothic','originalMincho','meiryo','notoSansJP'].includes(id)),
    ['meiryo','Meiryo','sans'],
  ];
  const englishFonts={inherit:'inherit'};
  const generics={sans:'sans-serif',serif:'serif',mono:'monospace'};
  for(const [key,map,fallback] of [['japaneseFont',japaneseFonts,'"Yu Gothic",'],['chineseFont',chineseFonts,'"Microsoft YaHei",'],['englishFont',englishFonts,'']]){
    for(const [id,family,kind] of fontOptions[key])if(!Object.hasOwn(map,id))map[id]='"'+family+'",'+fallback+generics[kind];
  }
  function outlineFor(enabled,color,width,dpr){
    if(!enabled||!(width>0))return 'none';
    // Crisp outline snapped to whole device pixels. Sub-pixel offsets plus a blur layer were what produced the
    // fuzzy "hairy" edge at small widths. Widths under one device pixel keep a 1px ring and fade it instead.
    const scale=Math.max(.5,Number(dpr)||1),safe=/^#[0-9a-f]{6}$/i.test(color)?color:'#ffffff';
    const device=Math.min(8,width)*scale,radius=Math.max(1,Math.round(device));
    const alpha=device<1?Math.max(.25,device):1,paint=alpha<1?safe+Math.round(alpha*255).toString(16).padStart(2,'0'):safe;
    const parts=[],limit=(radius+.5)*(radius+.5);
    for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
      if((x===0&&y===0)||x*x+y*y>limit)continue;
      parts.push(+(x/scale).toFixed(3)+'px '+(+(y/scale).toFixed(3))+'px 0 '+paint);
    }
    return parts.join(',');
  }
  function darkInk(color) {
    const v = [1,3,5].map(i => parseInt(color.slice(i, i + 2), 16));
    return v[0] * .2126 + v[1] * .7152 + v[2] * .0722 < 120;
  }
  function shadowFor(color, kind) {
    if (kind === 'none') return 'none';
    const valid = /^#[0-9a-f]{6}$/i.test(color) ? color : defaults.textColor;
    if (!darkInk(valid)) return shadows[kind] || shadows.outline;
    return kind === 'soft' ? '0 1px 3px #fff9' : '-1px 0 0 #fff9,1px 0 0 #fff9,0 -1px 0 #fff9,0 1px 0 #fff9';
  }
  return { defaults, layerRanges, clean, lineKind, lineColor, linePaint, plainEdge, bareInk, paintFor, paintVariables, lineOffsetFor, lineHeightFor, defaultLineOffsetFor, insets, scaleForViewport, gameScaleFor, fonts, shadows, shadowFor, japaneseFonts,chineseFonts,englishFonts,fontOptions,outlineFor };
});
