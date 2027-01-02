(function installGal() {
  'use strict';
  if (!document.documentElement) { document.addEventListener('DOMContentLoaded', installGal, { once: true }); return; }
  const bridge = window.__megulitChinese;
  if (!bridge || bridge.galInstalled) return;
  bridge.galInstalled = true;
  const appearance = window.MeguLitGameStyle;
  /* the CSS families of the face a game names. The browser looks a name up as a family alone; one that says a weight in the middle
     (Arphic PRoman-Mincho Ultra JIS) is a family to Windows and none to the browser, and the line stood in the thin MS Mincho behind it
     (2026-12-26, 智代アフター（智代后日谈）). local() finds it by its full name */
  const engineFaces = new Map();
  const engineFace = name => {
    if (!engineFaces.has(name)) {
      const alias = 'megulit-engine-face-' + engineFaces.size; engineFaces.set(name, '"' + name + '","' + alias + '"');
      try { const face = new FontFace(alias, 'local("' + name.replace(/[\\"]/g, '') + '")'); document.fonts.add(face); face.load().catch(() => document.fonts.delete(face)); } catch {}
    }
    return engineFaces.get(name);
  };
  const defaults = appearance.defaults;
  let preferences = { ...defaults }, dialogFields, commitSynchronizedStyle=null, refreshTimer, renderSerial = 0, lastText = '', bound = false;
  bridge.isGalBound = () => bound;
  const inkInsets = new Map();
  let inkContext, inkFontCount;
  const tokenCache = new Map();
  let lineRuby = {}, lineReadings = [];
  /* the game's own ruby of the last lines, for a line of the page that is no longer the reader's own (prepareRuby past) */
  const pastRuby = new Map();
  const rubyText = text => text.replace(/\s+/g, '');
  function lineAnnotations(text, tokens, past = false) {
    const kept = past ? pastRuby.get(rubyText(text)) : null, ruby = past ? kept?.ruby || {} : lineRuby, readings = past ? kept?.readings || [] : lineReadings, source = past ? text : bridge.hookSourceText;
    const tag=bridge.studyToolLanguage?.();
    if(tag!=null)return bridge.quietReadings?.(tag)?[]:tokens.filter(t=>t.studyLanguage===tag&&t.reading&&t.reading!==t.surface)
      .map(({start,end,reading})=>({start,end,reading}));
    let learned = bridge.gameRuby;
    // Do not reapply a past line's gloss over a resolved character name. Current-line ruby still wins below.
    if (learned) for (const token of tokens) {
      if (token.readingSource !== 'name' || !Object.hasOwn(learned, token.surface)) continue;
      if (learned === bridge.gameRuby) learned = { ...learned };
      delete learned[token.surface];
    }
    const own = typeof source === 'string' && rubyText(text) === rubyText(source);
    const furigana = window.MeguLitFurigana;
    const annotations = furigana.withGameRuby(text, furigana.annotations(text, tokens), own && !readings.length ? { ...learned, ...ruby } : learned);
    return readings.length ? furigana.withLineReadings(text, annotations, source, readings) : annotations;
  }
  const readingRequests = new Map(); let readingSerial=0;
  bridge.deliverReadings=(id,tokens)=>{const entry=readingRequests.get(id);if(entry){clearTimeout(entry.timer);readingRequests.delete(id);entry.resolve(tokens);
   }};
  function spellingReadings(tokens){return new Promise(resolve=>{const id=++readingSerial;const timer=setTimeout(()=>{readingRequests.delete(id);resolve(tokens.map(t=>({
   ...t,reading:String(t.reading||'').includes('ー')?'':t.reading})));},6000);readingRequests.set(id,{resolve,timer});send({type:'galReadings',id,tokens});});}
  try { preferences = appearance.clean(JSON.parse(localStorage.getItem('megulit-gal-settings') || '{}')); } catch {}
  preferences = appearance.clean(preferences);
  let gameScale = 1;
  let layoutInfo, maskImage, maskGeometry, maskFrameId = 0;
  const send = message => { if(['galConfigure','galPreview'].includes(message.type)&&bridge.gameProfileKey?.())message={...message,gameStyleKey:bridge.gameProfileKey()};
   try { window.__megulitTranslateRequest(JSON.stringify(message)); } catch {} };
  // Story text that is not Japanese (a Chinese/English translation patch) cannot be read: furigana, lookups and
  // translation turn into garbage. Several Han-only lines in a row with no kana at all mean the story is translated;
  // a translated interface alone never trips this, because the dialogue still carries kana. (user, 2026-11-08)
  let nonJapaneseRun=0,nonJapaneseDismissed=false,studyHint='';
  function checkStoryLanguage(text){
    if (bridge.studyLine) {nonJapaneseRun=0;document.querySelector('.megulit-language-warning')?.remove();return;}
    const t=String(text||''),kana=(t.match(/[ぁ-ゖァ-ヺ]/g)||[]).length,han=(t.match(/[一-鿿]/g)||[]).length,latin=(t.match(/[A-Za-z]/g)||[]).length;
    if(kana>=2){nonJapaneseRun=0;document.querySelector('.megulit-language-warning')?.remove();return;}
    if(han>=6||latin>=20)nonJapaneseRun++;
    if(nonJapaneseRun<4||nonJapaneseDismissed||document.querySelector('.megulit-language-warning'))return;
    const lang=(document.documentElement.lang||'zh').slice(0,2),copy={
      zh:['游戏剧情不是日文','MeguLit 只能读取日文原文。检测到最近几句台词都不是日文，可能装了汉化或翻译补丁，注音、点读和翻译都会出错。只汉化菜单界面不受影响。可以试试「工具 → 换成日文（实验性）」，或改用日文原版启动','知道了'],
      ja:['シナリオが日本語ではありません','MeguLit は日本語原文のみ読み取れます。直近の台詞が日本語ではないため、翻訳パッチが入っている可能性があります。ふりがな・辞書・翻訳が正しく動きません。UI だけの翻訳なら問題ありません。「ツール → 日本語版へ（実験的）」か日本語版での起動をお試しください',
       '閉じる'],
      en:['The story text is not Japanese','MeguLit only reads original Japanese text. The last few lines were not Japanese, so a translation patch is probably installed; furigana, lookups and translation will break. A translated interface alone is fine. Try Tools → Switch to Japanese (experimental), or launch the Japanese edition.',
       'Got it']}[lang]||null;
    const [title,body,ok]=copy||['游戏剧情不是日文','MeguLit 只能读取日文原文，汉化或翻译后的剧情无法使用','知道了'];
    const box=document.createElement('div');box.className='megulit-language-warning';box.setAttribute('role','alert');
    box.innerHTML='<b></b><p></p><button type="button"></button>';box.querySelector('b').textContent='⚠ '+title;box.querySelector('p').textContent=body;
    const button=box.querySelector('button');button.textContent=ok;button.onclick=()=>{nonJapaneseDismissed=true;box.remove();};
    if(!document.querySelector('#megulit-language-warning-style')){const st=document.createElement('style');st.id='megulit-language-warning-style';st.textContent='.megulit-language-warning{position:fixed;z-index:2147481500;left:var(--megulit-screen-cx,50%);top:calc(var(--megulit-screen-top,0px) + 24px);transform:translateX(-50%);box-sizing:border-box;width:min(560px,calc(var(--megulit-screen-width,100vw) - 32px));padding:16px 18px 14px;border-radius:14px;background:#2a1215f2;border:1px solid #e0495a;color:#fff;font:14px/1.6 system-ui,sans-serif;box-shadow:0 18px 40px -12px #000c;pointer-events:auto}.megulit-language-warning b{display:block;font-size:16px;margin-bottom:6px;color:#ff8a95}.megulit-language-warning p{margin:0 0 10px;color:#f1dcdc}.megulit-language-warning button{float:right;padding:6px 16px;border:0;border-radius:8px;background:#e0495a;color:#fff;font:inherit;font-weight:600;cursor:pointer}';
     document.head.append(st);}
    document.body.append(box);
  }
  bridge.onSourceText = text => {if(text!==lastText&&!bridge.pageTranslationActive?.()){renderSerial++;if(!goesOn(document.querySelector('.sentence-text'),text))clearRuby();}checkStoryLanguage(text);alignText();send({ type:'galSource',
   text });};
  if (bridge.sourceText) bridge.onSourceText(bridge.sourceText);
  function placeLayers() {
    const dpr = Math.max(.5, Number(window.devicePixelRatio) || 1);
    if (layoutInfo) for (const [name,key] of Object.entries({x:'readerX',y:'readerY',width:'readerWidth'})) document.documentElement.style.setProperty('--megulit-reader-'+name,
     (layoutInfo[key]/dpr)+'px');
    if (layoutInfo) {
      const root = document.documentElement.style;
      const screen = bridge.gameScreen();
      /* 2026-12-06 (owner, two monitors, game on the left one at negative coordinates and 150 %: the 新游戏提示 sat in the middle of
         the other monitor): every card MeguLit shows over a game (cx = the horizontal centre) is placed on this work area. While the
         layer is still being resized to the desktop (surfaceMismatch) the last place stays: dropping it sent the cards to the middle
         of the whole desktop-wide layer until the next layout, which only comes when the game moves. */
      for (const [name,value] of Object.entries(screen ? {left:screen.left,top:screen.top,right:innerWidth-screen.left-screen.width,bottom:innerHeight-screen.top-screen.height,width:screen.width,height:screen.height,cx:screen.left+screen.width/2} : {}))
        root.setProperty('--megulit-screen-'+name, value+'px');
      if (!screen && !surfaceMismatch(layoutInfo)) for (const name of ['left','top','right','bottom','width','height','cx']) root.removeProperty('--megulit-screen-'+name);
      const game = bridge.gameArea();
      if (game) bridge.textPlaceClientArea?.(game);
      if (game && document.body.classList.contains('megulit-saya-page')) {
        root.setProperty('--saya-page-left', (game.left + game.width * .05) + 'px');
        root.setProperty('--saya-page-bottom', (game.top + game.height * .98) + 'px');
        root.setProperty('--saya-page-width', (game.width * .9) + 'px');
        root.setProperty('--saya-page-height', (game.height * .34) + 'px');
      }
      for (const [axis, dimension, offset] of [['X','Width','anchorDX'], ['Y','Height','anchorDY']]) {
        const length = layoutInfo['client' + dimension], origin = layoutInfo['client' + axis], reader = layoutInfo['reader' + axis];
        if (![length, origin, reader].every(Number.isFinite) || length <= 0) continue;
        const delta = length * (Number(preferences[offset]) || 0) / 100;
        const position = delta ? Math.max(origin, Math.min(origin + Math.max(0, length - 40*dpr), reader + delta)) : reader;
        root.setProperty('--megulit-fallback-' + axis.toLowerCase(), position / dpr + 'px');
      }
    }
    if (maskImage && maskGeometry) {
      maskImage.style.left = (maskGeometry.x/dpr)+'px'; maskImage.style.top = (maskGeometry.y/dpr)+'px';
      maskImage.style.width = (maskGeometry.width/dpr)+'px'; maskImage.style.height = (maskGeometry.height/dpr)+'px';
    }
  }
  bridge.galMaskFrame = frame => {
    if (!Number.isSafeInteger(frame?.id) || frame.id < maskFrameId) return;
    maskFrameId = frame.id;
    if (frame.clear) { maskImage?.remove(); maskImage = null; maskGeometry = null; return; }
    if (!bound || typeof frame.png !== 'string' || frame.png.length > 2500000 || !/^[A-Za-z0-9+/]+=*$/.test(frame.png)) return;
    if (![frame.x,frame.y,frame.width,frame.height].every(Number.isFinite) || frame.width <= 0 || frame.height <= 0 || frame.width > 7680 || frame.height > 4320) return;
    const image = document.createElement('img');
    image.className = 'megulit-native-mask'; image.alt = ''; image.setAttribute('aria-hidden','true');
    image.onload = () => {
      if (frame.id !== maskFrameId || !bound) return;
      maskImage?.remove(); maskImage = image; maskGeometry = frame;
      placeLayers(); document.body.appendChild(image);
      bridge.maskMessage = (frame.provisional?'极速预遮已加载：':'遮罩图像已加载：')+frame.count+' 个原文小区域';
      if (dialogFields) dialogFields.maskState.textContent = bridge.maskMessage;
      send({type:'galMaskLoaded',id:frame.id,count:frame.count,x:frame.x,y:frame.y,width:frame.width,height:frame.height,provisional:frame.provisional===true});
    };
    image.onerror = () => { if (frame.id !== maskFrameId) return; bridge.maskMessage = '阅读层无法加载遮罩图像，请把此状态发给助手'; if(dialogFields)dialogFields.maskState.textContent=bridge.maskMessage;
     send({type:'galMaskError',id:frame.id}); };
    image.src = 'data:image/png;base64,'+frame.png;
  };
  /* The game's client area in CSS px of this page (null until the bridge has placed a game): the lookup card caps its
     height at half the game window, not half the desktop-wide layer (2026-11-15). */
  bridge.gameArea = () => { const l = layoutInfo, dpr = Math.max(.5, Number(window.devicePixelRatio)||1); if (![l?.clientX,l?.clientY,l?.clientWidth,l?.clientHeight].every(Number.isFinite) || l.clientWidth < 50 || l.clientHeight < 50) return null; return {left:l.clientX/dpr, top:l.clientY/dpr, width:l.clientWidth/dpr, height:l.clientHeight/dpr}; };
  /* The game draws this line itself and nobody knows where on its picture (core/hook-native.cjs hookGameAside): the reader's line stands at the
     edge of the picture the game does not write at, 'top' or 'bottom', painted in full; '' puts it back. The user's floating box keeps its own place. */
  const placeAside = () => {
    const a = bridge.gameArea() || {left:0, top:0, width:window.innerWidth, height:window.innerHeight}, root = document.documentElement.style;
    for (const [name,value] of [['x',a.left + a.width*.04],['width',a.width*.92],['top',a.top + a.height*.04],['bottom',window.innerHeight - a.top - a.height*.96],['height',a.height*.46]]) root.setProperty('--megulit-aside-' + name, Math.round(value) + 'px');
  };
  bridge.gameAside = side => {
    const list = document.body.classList, was = list.contains('megulit-game-aside');
    if (side) placeAside();
    list.toggle('megulit-game-aside', !!side); list.toggle('megulit-game-aside-low', side === 'bottom');
    if (was !== !!side) bridge.textPlaceLayoutChanged?.();
  };
  /* #1649 (two monitors: the tour card and 跳过教程 sat where no monitor shows): while bound the layer spans the whole desktop,
     whose bounding box can hold areas no monitor shows. This is the work area (taskbar excluded) of the monitor the game is
     on, in CSS px of this page, cut to the page; null without a bridge that reports it or before the surface has its size.
     MeguLit's own panels (the tour, the first-run tip, the Alt+T menu's first place) stay inside it, also through --megulit-screen-*. */
  bridge.gameScreen = () => { const l = layoutInfo, dpr = Math.max(.5, Number(window.devicePixelRatio)||1);
    if (![l?.workX,l?.workY,l?.workWidth,l?.workHeight].every(Number.isFinite) || surfaceMismatch(l)) return null;
    const left = Math.max(0, l.workX/dpr), top = Math.max(0, l.workY/dpr), right = Math.min(innerWidth, (l.workX+l.workWidth)/dpr), bottom = Math.min(innerHeight, (l.workY+l.workHeight)/dpr);
    return right-left >= 200 && bottom-top >= 150 ? {left, top, width:right-left, height:bottom-top} : null; };
  /* one-line Japanese (QQ essence 1145): a line wider than the room it has (right edge of the game, else of the layer) shrinks as a
     whole; the natural width is measured at scale 1 so a shorter next line grows back */
  {
    let queued = false, watching = false;
    const fit = () => {
      queued = false;
      const on = document.body.classList.contains('megulit-jp-one-line');
      for (const text of document.querySelectorAll('.sentence-window .sentence-text')) {
        if (!on) { text.style.removeProperty('--megulit-jp-one-line-scale'); continue; }
        text.style.setProperty('--megulit-jp-one-line-scale', '1');
        const range = document.createRange(); range.selectNodeContents(text);
        const natural = range.getBoundingClientRect(), area = bridge.gameArea?.();
        /* RRFZ #1177: the nearer of the game's right edge and the reading box's, so a narrow box never lets the line run out of it */
        const box = text.closest('.sentence-window')?.getBoundingClientRect(), gameRight = area ? area.left + area.width : window.innerWidth;
        const right = box && box.width > 0 ? Math.min(gameRight, box.right) : gameRight, room = right - natural.left - 4;
        const scale = natural.width > 1 && room > 0 && natural.width > room ? Math.max(.4, room / natural.width) : 1;
        text.style.setProperty('--megulit-jp-one-line-scale', scale.toFixed(3));
      }
    };
    bridge.japaneseOneLineFit = () => {
      if (!queued) { queued = true; requestAnimationFrame(fit); }
      if (!watching && document.body.classList.contains('megulit-jp-one-line')) {
        watching = true;
        new MutationObserver(() => { if (document.body.classList.contains('megulit-jp-one-line')) bridge.japaneseOneLineFit(); }).observe(document.body, { childList: true, subtree: true, characterData: true });
        addEventListener('resize', () => bridge.japaneseOneLineFit());
      }
    };
  }
  bridge.galLayout = layout => {
    if (![layout?.readerX,layout?.readerY,layout?.readerWidth,layout?.readerHeight].every(Number.isFinite)) return;
    if(maskGeometry&&[layout.maskX,layout.maskY].every(Number.isFinite))maskGeometry={...maskGeometry,x:layout.maskX,y:layout.maskY};
    layoutInfo = layout;
    // The window resize and these coordinates arrive separately when Alt+T or the LOG grows/shrinks the overlay. Until
    // both match, the text would be drawn at the old place inside the new window for a frame (the flash): keep the
    // reading layer hidden until the viewport has the size these coordinates were computed for (600 ms at most).
    if (surfaceMismatch(layout)) { holdSurface(); return; }
    releaseSurface(); placeLayers(); if (document.body?.classList.contains('megulit-game-aside')) placeAside(); apply();bridge.islandPage?.refresh();
    /* RRFZ #1177: a resized game (no resize event on the layer) refits the one-line Japanese */
    if (preferences.japaneseOneLine === true) bridge.japaneseOneLineFit?.();
  };
  let surfaceTimer = 0;
  const surfaceMismatch = layout => { const dpr = Math.max(.5, Number(window.devicePixelRatio)||1); return Number.isFinite(layout?.surfaceWidth) && Number.isFinite(layout?.surfaceHeight) && (Math.abs(window.innerWidth*dpr - layout.surfaceWidth) > 80 || Math.abs(window.innerHeight*dpr - layout.surfaceHeight) > 80);
   };
  const holdSurface = () => { document.body?.classList.add('megulit-surface-pending'); clearTimeout(surfaceTimer); surfaceTimer = setTimeout(() => { releaseSurface();
   placeLayers(); apply(); }, 600); };
  const releaseSurface = () => { clearTimeout(surfaceTimer); surfaceTimer = 0;
    if (document.body?.classList.contains('megulit-surface-pending')) {
      document.body.classList.remove('megulit-surface-pending');
      bridge.gameFit?.schedule();
    }
  };
  /* the layer reached the size of its layout after the 600 ms hold ran out: the game's work area is known only now, so the cards move
     there (2026-12-06) */
  addEventListener('resize', () => { if (!layoutInfo) return; if (surfaceMismatch(layoutInfo)) holdSurface(); else if (document.body?.classList.contains('megulit-surface-pending')) {
   releaseSurface(); placeLayers(); apply(); } else placeLayers(); });
  const style = document.createElement('style');
  style.textContent = `
    .megulit-island-layout-hint { display:none; }
    body.megulit-island-active .megulit-island-layout-hint { display:block; }
    body.megulit-island-active label:has(>select[name=galPreset]),body.megulit-island-active [data-gal-drag],body.megulit-island-active [data-gal-anchor-reset],body.megulit-island-active [data-gal-position-sync],body.megulit-island-active .megulit-live-position,body.megulit-island-active .megulit-manual-region-hint { display:none!important; }
    .sentence-window .sentence-text.megulit-furigana {
      --megulit-ruby-line:var(--megulit-gal-ruby-line-height,2.55);
      line-height:calc(var(--megulit-ruby-line) * 1em)!important;
      padding-top:.55em;
    }
    body.megulit-game-style .sentence-window .sentence-text.megulit-furigana { margin-bottom:calc((2.55 - var(--megulit-ruby-line)) * .5em)!important; }
    body .sentence-window.megulit-cn-active .sentence-text,body.megulit-gal-bound .sentence-window .sentence-text { padding-left:max(0px,calc(var(--megulit-jp-indent,0px) + var(--megulit-jp-hang,0px)))!important; text-indent:calc(var(--megulit-jp-indent,0px) - max(0px,calc(var(--megulit-jp-indent,0px) + var(--megulit-jp-hang,0px))))!important; }
    .megulit-ruby-rows { grid-column:1/-1; display:grid; grid-template-columns:auto 1fr auto; align-items:center; gap:6px 10px; margin-top:2px; }
    .megulit-ruby-rows-title { font-size:12px; opacity:.8; }
    .megulit-ruby-rows-chips { display:flex; flex-wrap:wrap; gap:4px; }
    .megulit-ruby-rows .megulit-ruby-row-chip, .megulit-ruby-rows .megulit-ruby-row-chip::before, .megulit-ruby-rows .megulit-ruby-row-chip::after { all:unset; box-sizing:border-box; } /* E269 global button styles (icon cell, padding) shifted the label off its highlight */
    .megulit-ruby-rows .megulit-ruby-row-chip { display:inline-flex!important; align-items:center; justify-content:center; text-align:center; min-width:24px; height:22px; padding:0 6px; border-radius:6px; border:1px solid #ffffff26; background:transparent; color:inherit; font:600 11px/1 ui-monospace,monospace; cursor:pointer; transition:background-color .15s,border-color .15s,transform .1s; }
    .megulit-ruby-rows .megulit-ruby-row-chip:active { transform:scale(.96); }
    .megulit-ruby-rows .megulit-ruby-row-chip.is-set { border-color:#c8303c99; }
    .megulit-ruby-rows .megulit-ruby-row-chip.is-on { background:#c8303c; border-color:#c8303c; color:var(--megulit-picture-on-accent,#fff); }
    .megulit-ruby-rows .megulit-ruby-row-chip:focus-visible { outline:2px solid #c8303c; outline-offset:2px; }
    .megulit-ruby-rows-value { font:11px ui-monospace,monospace; color:var(--megulit-picture-accent,#c8303c); min-width:3ch; text-align:right; }
    .megulit-ruby-rows-slider { grid-column:1/-1; width:100%; }
    body.megulit-game-style .sentence-window .sentence-text:not(.megulit-furigana) { margin-top:calc((1.95 - var(--megulit-gal-line-height,1.95)) * .5em)!important; margin-bottom:calc((1.95 - var(--megulit-gal-line-height,1.95)) * .5em)!important; } /* furigana needs room between wrapped rows even with a tight line height */
    .sentence-text .megulit-ruby-base { position:relative;display:inline-block;white-space:nowrap;vertical-align:baseline;text-indent:0!important; } /* E259: the sentence's hanging indent (text-indent:-17px for 「) was inherited by every inline-block base and shifted its kanji left over the previous glyph: the real cause of kana/kanji overlap */ /* E257 gave an inline-block base the letter-spacing after its last glyph back as padding; 2026-12-18 (cover mode in place, euphoria:
       落 ち 着 いて, a gap after every word with a reading at the game's pitch) WebView2 keeps that spacing inside the inline-block, so the
       padding doubled it. The reading is still centred on the glyphs without it (--megulit-ruby-trailing-space in ::before) */
    /* Paint the glyphs, not the sentence: its ruby, previous lines and translations can be independent children. */
    .sentence-window .sentence-text .char-token, .megulit-page-char, .megulit-place-line, .megulit-place-backlog,
    .megulit-log-src .char-token, .megulit-log-src:not(:has(.char-token)) { opacity:var(--mg-japaneseOpacity,1); }
    .sentence-text .megulit-ruby-base::before, .megulit-log-rb::before { opacity:var(--mg-rubyOpacity,1); }
    .megulit-cn-output { opacity:var(--mg-translationOpacity,1); }
    .mg-speaker-plate, .megulit-place-name, .megulit-log-name { opacity:var(--mg-nameOpacity,1); }
    .megulit-place-choice, .megulit-choice-source { opacity:var(--mg-choiceJpOpacity,1); }
    .megulit-choice-jp rt { opacity:var(--mg-choiceRubyOpacity,1); }
    .megulit-choice-cn:not(.megulit-choice-summary *), .megulit-choice-target { opacity:var(--mg-choiceCnOpacity,1); }
    .megulit-art-ja .char-token, .megulit-art-block-head.is-source { opacity:var(--mg-menuJpOpacity,1); }
    .megulit-art-ja .megulit-ruby-base::before, .megulit-art-reading, .megulit-art-column-reading, .megulit-form-reading, .megulit-picture-reading { opacity:var(--mg-menuRubyOpacity,1); }
    .megulit-art-cn, .megulit-form-translation, .megulit-art-block-part>div:not(.is-source) { opacity:var(--mg-menuCnOpacity,1); }
    /* 2026-12-14 (WHITE ALBUM2, owner: 「假名注音是闪现出来的 不是跟着打字机效果一起加载出来的」): a reading fades in from the moment its first kanji is typed, over the
       Alt+T fade (rubyFade, ms) plus the time the rest of its kanji take to type (--megulit-ruby-chars x --megulit-ruby-step); with the typewriter off
       it fades in with its line (typewriter.js .megulit-reveal-fade). With zero fade, the first typed frame still has a transparent
       kanji (its own 70 ms transition). A positive delay keeps the reading hidden for that frame, then shows it without interpolation. */
    .sentence-text .megulit-ruby-base::before { transition:opacity calc(var(--megulit-ruby-fade,0ms) + (var(--megulit-ruby-chars,1) - 1) * var(--megulit-ruby-step,0ms)) ease-out var(--megulit-ruby-wait,0ms); }
    .sentence-text .megulit-ruby-base:has(> .megulit-typewriter-pending:first-child)::before { opacity:0;transition:none; }
    .sentence-text .megulit-ruby-base:has(> .megulit-reveal-fade:first-child)::before, .sentence-text .megulit-ruby-base.megulit-ruby-late::before { animation:megulit-reveal-fade var(--megulit-ruby-fade,0ms) ease-out var(--megulit-ruby-begun,0ms); }
    /* 2027-01-01 (魔法使いの夜（魔法使之夜）): a word whose first character the game has not typed yet: its reading comes in with that character */
    .sentence-text .megulit-ruby-base:has(> .megulit-unplaced:first-child)::before { opacity:0;transition:none;animation:none; }
    @media (prefers-reduced-motion:reduce) { .sentence-text .megulit-ruby-base::before { transition:none;animation:none; } }
    body.megulit-line-read .sentence-window:not(.megulit-island-page) { --megulit-gal-color:var(--megulit-gal-read-color); --megulit-gal-gradient:var(--megulit-gal-read-gradient); --megulit-gal-fill:var(--megulit-gal-read-fill); --megulit-gal-text-shadow:var(--megulit-gal-read-text-shadow); --megulit-gal-jp-stroke:var(--megulit-gal-read-jp-stroke); --megulit-gal-cn-stroke:var(--megulit-gal-read-cn-stroke); --megulit-gal-jp-filter:var(--megulit-gal-read-jp-filter); --megulit-gal-cn-filter:var(--megulit-gal-read-cn-filter); }
    body.megulit-line-color .sentence-window:not(.megulit-island-page) { --megulit-gal-color:var(--megulit-gal-line-color); --megulit-gal-gradient:none; --megulit-gal-fill:currentColor; } /* E550 per-line colour (text-position.js paintLine) */
    body.megulit-line-shadow .sentence-window:not(.megulit-island-page) { --megulit-gal-shadow:var(--megulit-gal-line-shadow); --megulit-gal-text-shadow:var(--megulit-gal-line-shadow); }
    /* A bound normal-mode reader also fills solid glyphs with currentColor. Use the same line colour as its ruby. */
    body.megulit-gal-bound:is(.megulit-line-read,.megulit-line-color) .sentence-window:not(.megulit-island-page) :is(.sentence-text .char-token,.megulit-cn-output) { color:var(--megulit-gal-color)!important; }
    body.megulit-line-edge .sentence-window:not(.megulit-island-page) { --megulit-jp-stroke-color:color-mix(in srgb,var(--megulit-gal-line-edge) var(--megulit-jp-stroke-alpha,100%),transparent); --megulit-ruby-stroke-color:color-mix(in srgb,var(--megulit-gal-line-edge) var(--megulit-ruby-stroke-alpha,100%),transparent); --megulit-cn-stroke-color:color-mix(in srgb,var(--megulit-gal-line-edge) var(--megulit-cn-stroke-alpha,100%),transparent); } /* the outline the game drew this sentence with; furigana and the translation under it follow the line (they take its colour too) */
    body.megulit-line-stroke .sentence-window:not(.megulit-island-page) { --megulit-gal-jp-stroke:var(--megulit-gal-line-stroke); --megulit-jp-stroke-alpha:100%; }
    /* draw.plainOutline (text-position.js, island-page.js): the width in shares of each text's own size; half of a stroke lies under the letter. Not
       thinner than .7 px a side: a small window's text keeps an outline one can see. A reading is mostly under 20 px: 1 px a side, or white on a light box stays grey */
    body.megulit-plain-outline .sentence-window:not(.megulit-island-page), .sentence-window.megulit-island-page.megulit-plain-outline { --megulit-gal-jp-stroke:max(.1em,1.4px);--megulit-gal-cn-stroke:max(.1em,1.4px);--megulit-gal-ruby-stroke:max(.1em,2px);--megulit-jp-stroke-color:var(--megulit-plain-edge);--megulit-cn-stroke-color:var(--megulit-plain-edge);--megulit-ruby-stroke-color:var(--megulit-plain-edge); }
    body.megulit-surface-pending .sentence-window, body.megulit-surface-pending .megulit-native-mask, body.megulit-surface-pending .megulit-inline-wait { visibility:hidden!important; }
    .megulit-subtitle-drag-guide { position:fixed;box-sizing:border-box;border:2px dashed var(--theme-primary,#e0495a);background:transparent;pointer-events:auto;touch-action:none;cursor:var(--mg-cursor-move,move);z-index:2147481000; }
    .megulit-subtitle-drag-guide[hidden] { display:none!important; }
    [data-gal-drag].megulit-dragging { background:var(--theme-primary,#e0495a)!important; color:#fff!important; border-color:transparent!important; }
    .sentence-text .megulit-ruby-base[data-megulit-reading]::before { content:attr(data-megulit-reading); position:absolute; left:calc(50% - var(--megulit-ruby-trailing-space,0px)/2 + var(--megulit-ruby-offset-x,0px) + var(--megulit-ruby-row-x,0px)); top:calc(var(--megulit-ruby-top,0px) - var(--megulit-ruby-lift,calc(.22em - var(--megulit-ruby-offset-y,0px)))); transform:translate(-50%,-100%) scaleY(var(--megulit-ruby-flat,1)); transform-origin:50% 100%; font-size:var(--megulit-ruby-actual-size,max(6px,var(--megulit-ruby-scale,.52em))); line-height:1; font-weight:var(--megulit-jp-weight,400); white-space:nowrap; pointer-events:none; letter-spacing:var(--megulit-ruby-letter-spacing,0em); margin-left:calc(var(--megulit-ruby-letter-spacing,0em)/2); text-shadow:var(--megulit-gal-shadow,0 1px 2px #000e); }
    body.megulit-gal-bound [data-gal-reader-container] > :not([data-gal-reader-container]):not(.sentence-window):not(.megulit-cn-dialog):not(.word-image-preview-portal):not(.megulit-native-mask):not(.megulit-backlog):not(.megulit-box-deco):not(.megulit-cover-frame):not(.megulit-cover-grips):not(.megulit-mode-veil):not(.mg-bubble) { display:none!important; }
    body.megulit-gal-bound [data-gal-reader-container] { transform:none!important; perspective:none!important; filter:none!important; opacity:1!important; isolation:auto!important; contain:none!important; will-change:auto!important; mix-blend-mode:normal!important; z-index:auto!important; }
    .megulit-native-mask { position:fixed!important; z-index:10!important; pointer-events:none!important; user-select:none!important; max-width:none!important; margin:0!important; padding:0!important; border:0!important; opacity:1!important; filter:none!important; }
    body:not(.megulit-gal-bound) .megulit-native-mask { display:none!important; }
    body.megulit-gal-bound .sentence-window { position:fixed!important; z-index:20!important; inset:auto!important; left:var(--megulit-reader-x,0px)!important; top:var(--megulit-reader-y,0px)!important; margin:var(--megulit-gal-out-y,0px) var(--megulit-gal-out-x,0px)!important; width:calc(var(--megulit-reader-width,100vw) - var(--megulit-gal-out-x,0px) * 2)!important; height:auto!important; max-height:none!important; flex-direction:column!important; justify-content:flex-start!important; max-width:none!important; min-height:0!important; padding:var(--megulit-gal-pad-y,10px) var(--megulit-gal-pad-x,20px)!important; box-sizing:border-box!important; border:0!important; border-radius:0!important; align-items:stretch!important; overflow:visible!important; scrollbar-width:none; -webkit-app-region:no-drag; }
    body.megulit-gal-bound.megulit-anchor-mode:not(.megulit-placed):not(.megulit-anchored) .sentence-window { left:var(--megulit-fallback-x,var(--megulit-reader-x,0px))!important; top:var(--megulit-fallback-y,var(--megulit-reader-y,0px))!important; }
    body.megulit-gal-bound .sentence-window::-webkit-scrollbar { display:none; }
    /* The original page is visible during OCR. Its translation fits the game client
       even when the reader surface covers the whole desktop. */
    body.megulit-gal-bound.megulit-saya-page .sentence-window.megulit-hook-reader[data-hook-reader] {
      left:var(--saya-page-left)!important; top:auto!important; bottom:calc(100% - var(--saya-page-bottom))!important;
      width:var(--saya-page-width)!important; max-height:var(--saya-page-height)!important;
      overflow:auto!important; margin:0!important; padding:0!important;
    }
    body.megulit-gal-bound.megulit-saya-page .megulit-hook-reader .sentence-text { display:none!important; }
    body.megulit-gal-bound.megulit-saya-page .megulit-hook-reader .megulit-cn-output { white-space:pre-wrap!important; overflow-wrap:anywhere; }
    html[data-gal-bound], body.megulit-gal-bound, body.megulit-gal-bound [data-gal-reader-container], body.megulit-gal-bound .sentence-window { background-color:transparent!important; background-image:none!important; box-shadow:none!important; backdrop-filter:none!important; -webkit-backdrop-filter:none!important; }
    body.megulit-gal-bound .lookup-limit-badge { display:none!important; }
    body.megulit-ui-translation.megulit-cover-hidden .sentence-window, body.megulit-ui-translation.megulit-cover-hidden .megulit-native-mask { visibility:hidden!important; pointer-events:none!important; }
    body.megulit-gal-bound, body.megulit-gal-bound [data-gal-reader-container] { overflow:hidden!important; }
    body.megulit-game-style .sentence-text, body.megulit-gal-bound .sentence-text { letter-spacing:var(--megulit-gal-jp-spacing,.035em)!important; line-height:var(--megulit-gal-line-height,1.95)!important; }
    body.megulit-gal-bound .sentence-text { flex:none!important; max-height:none!important; overflow:visible!important; font-size:var(--megulit-gal-jp-size,26px)!important; }
    body.megulit-game-style .sentence-text { font-family:var(--megulit-gal-jp-font)!important; font-size:var(--megulit-gal-jp-size,26px)!important; font-weight:400!important; color:var(--megulit-gal-color,#fffaf2)!important; text-align:left!important; line-height:var(--megulit-gal-line-height,1.95)!important; letter-spacing:var(--megulit-gal-jp-spacing,.035em)!important; text-shadow:var(--megulit-gal-shadow)!important; margin:0!important; width:100%!important; white-space:pre-wrap; overflow-wrap:anywhere; line-break:strict; }
    body.megulit-game-style .sentence-text .char-token { color:inherit!important; border-bottom:0!important; padding-bottom:0!important; }
    body.megulit-game-style .sentence-text .char-token:not(.hovered) { background-color:transparent!important; }
    body.megulit-game-style .sentence-text .char-token.hovered { background-color:#fff2!important; box-shadow:0 0 0 2px #fff2; border-radius:2px; }
    body.megulit-game-style .megulit-cn-row { margin:var(--megulit-gal-gap,6px) 0 0!important; padding:0!important; line-height:calc(1.65 + var(--megulit-translation-line-offset,0))!important; }
    body.megulit-game-style .megulit-cn-output { font-family:var(--megulit-gal-cn-font)!important; font-size:var(--megulit-gal-cn-size,24px)!important; font-weight:400!important; color:var(--megulit-gal-color,#fffaf2)!important; letter-spacing:var(--megulit-gal-cn-spacing,0px)!important; line-height:calc(1.65 + var(--megulit-translation-line-offset,0))!important; text-shadow:var(--megulit-gal-shadow)!important; }
    body.megulit-game-style .megulit-cn-output[data-state=error] { color:#e3bdb3!important; }
    body.megulit-game-style .megulit-cn-row:has(.megulit-cn-output:empty) { visibility:hidden; }
    body.megulit-gal-ja-only .megulit-cn-row { display:none!important; }
    body.megulit-gal-zh-only .sentence-text { display:none!important; }
    body.megulit-gal-none :is(.sentence-text,.megulit-cn-row) { visibility:hidden!important; }
    body.megulit-composited :is(.sentence-window,.sentence-text,.megulit-cn-row) { visibility:hidden!important; } /* the compositor owns the game's text: no overlay dialogue at all */
    body.megulit-gal-zh-only .megulit-cn-row { margin-top:0!important; }
    body.megulit-game-style .sentence-text .char-token,body.megulit-game-style .megulit-cn-output,body.megulit-gal-bound .sentence-text .char-token,body.megulit-gal-bound .megulit-cn-output {
      background-image:var(--megulit-gal-gradient,none)!important;background-clip:text!important;-webkit-background-clip:text!important;
      -webkit-text-fill-color:var(--megulit-gal-fill,currentColor)!important;
    }
    /* A dash is a drawn stroke, not a glyph (text-place.js markDash): it takes the paint its neighbours have. The stroke is 7 % of the size
       thick, so the gradient is laid out over one em around it and the stroke shows the gradient's middle, where the glyph's line would be. */
    body.megulit-game-style .sentence-text .char-token.megulit-dash::after,body.megulit-gal-bound .sentence-text .char-token.megulit-dash::after { background-image:var(--megulit-gal-gradient,none)!important;background-size:100% 1428.6%!important;background-position:50% 50%!important;background-repeat:no-repeat!important; }
    body.megulit-line-run .sentence-window:not(.megulit-island-page) .sentence-text:not(.megulit-old-line) { --megulit-gal-gradient:var(--megulit-gal-line-run);--megulit-gal-fill:transparent;--megulit-gal-text-shadow:none;--megulit-gal-jp-stroke:0px;--megulit-gal-jp-filter:var(--megulit-gal-line-filter); } /* text-position.js paintLine */
    /* E409 (user: 一开渐变注音直接变全黑): the gradient outline is an SVG dilate filter at the Japanese outline width; on the whole line it also swelled the small ruby (::before of the ruby base) into blobs of the outline colour. It now goes on the characters only; ruby keeps its own fill and stroke. */
    body.megulit-game-style .sentence-text .char-token,body.megulit-gal-bound .sentence-text .char-token { filter:var(--megulit-gal-jp-filter,none)!important; }
    body.megulit-game-style .megulit-cn-output,body.megulit-gal-bound .megulit-cn-output { filter:var(--megulit-gal-cn-filter,none)!important;background-size:100% calc((1.65 + var(--megulit-translation-line-offset,0)) * 1em)!important;background-repeat:repeat-y!important; }
    .sentence-text .megulit-ruby-base[data-megulit-reading]::before { -webkit-text-fill-color:var(--megulit-gal-color,#fffaf2)!important;background-image:none!important; }
    /* E578 (live beta38, ダストマニア: the game's line and MeguLit's copy a few px apart looked doubled and smeared): where the hook cannot hide the game's
       text (megulit-readonly-hook) the Japanese line stays laid out on the game's own text for lookups and ruby, but its glyphs are not painted.
       The same for a game that keeps its text although its layout is known (megulit-game-line-placed, core/hook-native.cjs layoutHold). */
    body.megulit-gal-bound.megulit-game-line-placed .sentence-window:not(.megulit-island-page) .sentence-text .char-token,body.megulit-gal-bound.megulit-readonly-hook .sentence-window:not(.megulit-island-page) .sentence-text .char-token { -webkit-text-fill-color:transparent!important;background-image:none!important;filter:none!important;-webkit-text-stroke:0!important;text-shadow:none!important; }
    body.megulit-gal-bound.megulit-game-line-placed .sentence-window:not(.megulit-island-page) .sentence-text .char-token.megulit-dash::after,body.megulit-gal-bound.megulit-readonly-hook .sentence-window:not(.megulit-island-page) .sentence-text .char-token.megulit-dash::after { background:none!important; }
    /* the line of a game whose text has no known place (bridge.gameAside): away from it, all of it painted, no plate */
    body.megulit-gal-bound.megulit-readonly-hook.megulit-game-aside .sentence-window:not(.megulit-island-page) .sentence-text .char-token { -webkit-text-fill-color:var(--megulit-gal-fill,currentColor)!important;background-image:var(--megulit-gal-gradient,none)!important;filter:var(--megulit-gal-jp-filter,none)!important;-webkit-text-stroke:var(--megulit-gal-jp-stroke,var(--megulit-jp-stroke,0px)) var(--megulit-jp-stroke-color,#fff)!important;text-shadow:var(--megulit-gal-text-shadow,none)!important; }
    body.megulit-gal-bound.megulit-readonly-hook.megulit-game-aside .sentence-window:not(.megulit-island-page) .sentence-text .char-token.megulit-dash::after { background:var(--megulit-gal-gradient,var(--megulit-dash-color,currentColor)) 50% 50%/100% 1428.6% no-repeat!important; }
    html body.megulit-gal-bound.megulit-game-aside:not(.megulit-cover-frame-on) .sentence-window:not(.megulit-island-page):not(.megulit-ocr-notice) { left:var(--megulit-aside-x)!important; top:var(--megulit-aside-top)!important; right:auto!important; bottom:auto!important; width:var(--megulit-aside-width)!important; max-height:var(--megulit-aside-height)!important; margin:0!important; translate:none!important; visibility:visible!important; background:none!important; border-color:transparent!important; box-shadow:none!important; }
    html body.megulit-gal-bound.megulit-game-aside:not(.megulit-cover-frame-on).megulit-game-aside-low .sentence-window:not(.megulit-island-page):not(.megulit-ocr-notice) { top:auto!important; bottom:var(--megulit-aside-bottom)!important; }
    html body.megulit-gal-bound.megulit-game-aside:not(.megulit-cover-frame-on) .sentence-window.megulit-hook-reader:not(.megulit-island-page) .sentence-text:not(.megulit-old-line),html body.megulit-gal-bound.megulit-game-aside:not(.megulit-cover-frame-on) .sentence-window.megulit-hook-reader:not(.megulit-island-page) .megulit-cn-row { visibility:visible!important; }
    .megulit-gal-fields { border:1px solid #505465; border-radius:8px; padding:10px 12px; margin:14px 0; }
    .megulit-gal-fields legend { padding:0 5px; }
    .megulit-gal-fields button { background:#343847; color:var(--megulit-picture-text,#eef1fa); border:1px solid #505465; border-radius:5px; padding:5px 8px; margin:6px 6px 0 0; cursor:pointer; }
    .megulit-gal-state { margin-top:6px; color:var(--megulit-picture-muted,#b5d8fc); }
    body.megulit-gal-bound .sentence-text, body.megulit-game-style .sentence-text { font-weight:var(--megulit-jp-weight,400)!important; }
    body.megulit-line-weight.megulit-gal-bound .sentence-window:not(.megulit-island-page) .sentence-text, body.megulit-line-weight.megulit-game-style .sentence-window:not(.megulit-island-page) .sentence-text { font-weight:var(--megulit-gal-line-weight)!important; }
    body.megulit-ui-translation .megulit-cn-output,body.megulit-ui-translation .megulit-cn-output *,body.megulit-game-style .megulit-cn-output,body.megulit-game-style .megulit-cn-output * { font-weight:var(--megulit-cn-weight,400)!important; font-synthesis:weight!important; font-synthesis-weight:auto!important; }
    .sentence-window.megulit-cn-active .sentence-text, .sentence-window.megulit-cn-active .megulit-cn-row { box-sizing:border-box!important; align-self:stretch!important; min-width:0!important; width:100%!important; margin-left:0!important; margin-right:0!important; padding-left:0!important; padding-right:0!important; border-left:0!important; border-right:0!important; text-indent:0!important; text-align:left!important; }
    .megulit-cn-output { margin:0!important; padding:0!important; text-indent:0!important; text-align:left!important; white-space:pre-line!important; }
    body.megulit-gal-bound .sentence-window .sentence-text[data-megulit-native-breaks] { white-space:pre!important; }
    body.megulit-jp-one-line.megulit-gal-bound .sentence-window .sentence-text, body.megulit-jp-one-line.megulit-gal-bound .sentence-window .sentence-text[data-megulit-native-breaks] { white-space:nowrap!important; max-width:none!important; font-size:calc(var(--megulit-gal-jp-size,26px) * var(--megulit-jp-one-line-scale,1))!important; }
    .sentence-text .char-token[data-megulit-leading-space] { display:none!important; }
    .sentence-window.megulit-cn-active .sentence-text { text-indent:var(--megulit-jp-indent,0px)!important; }
    .megulit-cn-output { text-indent:var(--megulit-cn-indent,0px)!important; }
    body.megulit-gal-bound .megulit-cn-dialog { top:calc(var(--megulit-screen-top,0px) + 12px); right:calc(var(--megulit-screen-right,0px) + 12px); left:auto; bottom:auto; margin:0; width:390px; max-height:calc(var(--megulit-screen-height,100vh) - 24px); }
    body.megulit-gal-bound .megulit-cn-dialog::backdrop { background:transparent; }
    .megulit-cn-dialog input[type=range] { padding:0; accent-color:#b6c8e8; cursor:var(--mg-cursor-resize-ew,ew-resize); }
    body.megulit-game-style .sentence-text,body.megulit-gal-bound .sentence-text,body.megulit-game-style .sentence-text .char-token,body.megulit-gal-bound .sentence-text .char-token { -webkit-text-stroke:var(--megulit-gal-jp-stroke,var(--megulit-jp-stroke,0px)) var(--megulit-jp-stroke-color,#fff)!important; paint-order:stroke fill!important; text-shadow:var(--megulit-gal-text-shadow,none)!important; -webkit-font-smoothing:antialiased; text-rendering:geometricPrecision; }
    body.megulit-game-style .megulit-cn-output,body.megulit-gal-bound .megulit-cn-output { -webkit-text-stroke:var(--megulit-gal-cn-stroke,var(--megulit-cn-stroke,0px)) var(--megulit-cn-stroke-color,#fff)!important; paint-order:stroke fill!important; text-shadow:var(--megulit-gal-text-shadow,none)!important; -webkit-font-smoothing:antialiased; text-rendering:geometricPrecision; }
    .sentence-text .megulit-ruby-base[data-megulit-reading]::before { -webkit-text-stroke:var(--megulit-gal-ruby-stroke,var(--megulit-ruby-stroke,0px)) var(--megulit-ruby-stroke-color,#fff)!important; paint-order:stroke fill!important; text-shadow:none!important; }
    body.megulit-line-copies .sentence-window:not(.megulit-island-page) .sentence-text,body.megulit-line-copies .sentence-window:not(.megulit-island-page) .sentence-text .char-token:not([data-inline-edge],.megulit-dash),body.megulit-line-copies .sentence-window:not(.megulit-island-page) .sentence-text .megulit-ruby-base[data-megulit-reading]::before { -webkit-text-stroke-width:0!important; text-shadow:var(--megulit-gal-line-copies)!important; } /* text-position.js paintLine */
    .megulit-slider-value { color:var(--megulit-picture-reading,#dfc9a7); font-variant-numeric:tabular-nums; float:right; }
    .megulit-cn-dialog [data-gal-line-spacing-value] { display:inline-flex; float:right; align-items:center; justify-content:flex-end; gap:5px; white-space:nowrap; }
    .megulit-cn-dialog [data-gal-line-spacing-default] { color:var(--theme-textSecondary,#aaa); font-size:10px; }
    .megulit-cn-dialog [data-gal-line-spacing-reset] { min-width:22px!important; min-height:22px!important; padding:0 4px!important; margin:0!important; font-size:13px; line-height:1; }
    .megulit-cn-dialog [data-gal-line-spacing-reset][hidden] { display:none!important; }
    body.megulit-game-style .sentence-text,body.megulit-gal-bound .sentence-text { font-family:var(--megulit-gal-jp-font)!important; transform:var(--megulit-gal-jp-outlines,none); }
    body.megulit-game-style .megulit-cn-output,body.megulit-gal-bound .megulit-cn-output { font-family:var(--megulit-gal-cn-font)!important; }
    .sentence-text .megulit-ruby-base[data-megulit-reading]::before { font-family:var(--megulit-ruby-font,"Meiryo",sans-serif)!important; font-synthesis:none; text-rendering:optimizeLegibility; -webkit-font-smoothing:antialiased; font-weight:400!important; }
  `;
  (document.head || document.documentElement).appendChild(style);
  function sourceText(sentence) { return Array.from(sentence?.querySelectorAll('.char-token') || [], node => node.textContent).join(''); }
  function clearRuby(scope=document) {
    /* the page's older lines (text-place.js, .megulit-old-line) keep their ruby: they are copies of finished lines */
    for(const base of scope.querySelectorAll('.megulit-ruby-base'))if(!base.closest('.megulit-old-line'))base.replaceWith(...base.childNodes);
  }
  function rubyTargets() {
    const page=[...document.querySelectorAll('.megulit-island-page .sentence-text')];
    if(page.length)return page;
    const one=document.querySelector('.sentence-text');return one?[one]:[];
  }
  const RUBY_FLAT=.7,RUBY_STOOD_FLAT=.45; // how flat a reading gets before it becomes smaller; in a game nobody calibrated it keeps its size longer
  function paint(tokens,sentence=document.querySelector('.sentence-text'),all=true) {
    if(!sentence){if(all)clearRuby();return;}
    sentence.classList.toggle('megulit-furigana',!!preferences.furigana);
    sentence.style.setProperty('--megulit-ruby-scale',preferences.rubyScale+'em');
    const chars=[...sentence.querySelectorAll('.char-token')],text=sourceText(sentence);
    preserveNativeBreaks(sentence,text);
    if(!preferences.furigana){clearRuby(all?document:sentence);return;}
    const annotations=lineAnnotations(text,tokens,sentence.__megulitPast===true)
      .filter(({start,end})=>chars[start]&&chars[end-1]&&!chars.slice(start,end).some(n=>n.textContent.includes('\n')));
    paintReadings(sentence,chars,text,annotations);
  }
  function paintReadings(sentence,chars,text,annotations) {
    const key=JSON.stringify(annotations),bases=()=>[...sentence.querySelectorAll('.megulit-ruby-base')];
    if(sentence.__megulitRubyBases!==key||bases().length!==annotations.length){
      /* a reading that is there already and stays the same is not made again: it would fade in once more */
      const stays=new Set();
      for(const annotation of annotations){
        const base=chars[annotation.start].parentElement;
        if(base.classList.contains('megulit-ruby-base')&&base.__megulitReading===annotation.reading&&base.children.length===annotation.end-annotation.start&&
          chars.slice(annotation.start,annotation.end).every((n,i)=>base.children[i]===n))stays.add(base);
      }
      for(const base of bases())if(!stays.has(base)&&!base.closest('.megulit-old-line'))base.replaceWith(...base.childNodes);
      sentence.__megulitRubyBases=key;
      for(const annotation of annotations){
        const nodes=chars.slice(annotation.start,annotation.end),first=nodes[0];
        if(stays.has(first.parentElement))continue;
        if(nodes.some((n,i)=>i>0&&nodes[i-1].nextSibling!==n))continue;
        const base=document.createElement('span');
        base.className='megulit-ruby-base';base.__megulitReading=annotation.reading;base.style.setProperty('--megulit-ruby-chars',String(nodes.length));
        /* readings that arrive after their kanji is already shown (tokenizing finished after the first glyphs were typed) fade in too */
        if(!first.classList.contains('megulit-typewriter-pending')&&!first.classList.contains('megulit-reveal-fade'))base.classList.add('megulit-ruby-late');
        goesOnFading(base,first,annotation.reading);
        first.before(base);base.append(...nodes);
      }
    }
    sentence.__megulitRubyLine=text;
    measureRuby(sentence, chars, bases());
  }
  /* 2027-01-01 (魔法使いの夜（魔法使之夜）): a row of the game's page is drawn by one node after another (the characters typed so far, the reader's sentence, its
     copy once it is an earlier line). A reading that stood on the row already goes on where its fade was, whichever node draws it now.
     list: [{start,end,reading,at}] counted without blanks, at: when it came (text-place.js rowRuby) */
  function goesOnFading(base,first,reading) {
    const stood=first.__megulitStood;if(stood?.reading!==reading)return;
    base.classList.add('megulit-ruby-late');base.style.setProperty('--megulit-ruby-begun',-Math.round(performance.now()-stood.at)+'ms');
  }
  const inkTokens=sentence=>[...sentence.querySelectorAll('.char-token')].filter(n=>n.textContent.trim()&&!n.closest('.megulit-page-lines'));
  bridge.standingReadings=(sentence,list)=>{
    const ink=inkTokens(sentence);for(const r of list)if(ink[r.start])ink[r.start].__megulitStood=r;
    for(const base of sentence.querySelectorAll('.megulit-ruby-base'))if(base.firstElementChild&&base.classList.contains('megulit-ruby-late'))goesOnFading(base,base.firstElementChild,base.__megulitReading);
    if(!preferences.furigana)return;
    const chars=[...sentence.querySelectorAll('.char-token')],free=list.filter(r=>ink[r.end-1]&&!ink.slice(r.start,r.end).some(n=>n.closest('.megulit-ruby-base')));if(!free.length)return;
    const has=[...sentence.querySelectorAll('.megulit-ruby-base')].filter(x=>x.__megulitReading).map(x=>({start:chars.indexOf(x.firstElementChild),end:chars.indexOf(x.firstElementChild)+x.children.length,reading:x.__megulitReading}));
    paintReadings(sentence,chars,sourceText(sentence),has.concat(free.map(r=>({start:chars.indexOf(ink[r.start]),end:chars.indexOf(ink[r.end-1])+1,reading:r.reading}))).sort((a,b)=>a.start-b.start));
  };
  bridge.measurePlacedRuby = sentence => measureRuby(sentence, [...sentence.querySelectorAll('.char-token')], sentence.querySelectorAll('.megulit-ruby-base'));
  function measureRuby(sentence, chars, bases) {
    /* a line placed in columns (text-place.js megulit-vertical): its readings stand right of the words, measured there */
    if (sentence.classList.contains('megulit-vertical')) { bridge.measureVerticalRuby?.(sentence); return; }
    const placed = sentence.closest('.megulit-place-window') && document.body.classList.contains('megulit-placed');
    const canvas=document.createElement('canvas').getContext('2d');
    const root=getComputedStyle(document.documentElement),family=root.getPropertyValue('--megulit-ruby-font').trim()||'Meiryo';
    const offset=parseFloat(root.getPropertyValue('--megulit-ruby-offset-x'))||0,items=[];
    const yOffset=parseFloat(root.getPropertyValue('--megulit-ruby-offset-y'))||0;
    const sentenceStyle=getComputedStyle(sentence);
    const stroke=name=>parseFloat(sentenceStyle.getPropertyValue(name))||0;
    const baseStroke=Math.max(stroke('--megulit-jp-stroke'),stroke('--megulit-gal-jp-stroke'));
    const rubyStroke=stroke('--megulit-ruby-stroke'),strokeGap=(baseStroke+rubyStroke)/2;
    const minGap=3+strokeGap+Math.max(0,Math.min(2,stroke('--megulit-gal-jp-spacing')/4));
    const travel=5;
    // Every row keeps its readings (E215.1, user: wrapped rows lost all furigana at a tight line spacing). Tighter
    // Japanese line spacing still tightens, down to the room one readable reading needs between rows.
    {const em=parseFloat(sentenceStyle.fontSize)||16,minRuby=Math.max(8,em*preferences.rubyScale*.5);
     sentence.style.setProperty('--megulit-ruby-floor',Math.ceil(em*1.08+minRuby+2*minGap+travel)+'px');}
    // The glyph's em box excludes the leading in its line box.
    const rows=[];
    const compact = !placed && preferences.rubyScale === defaults.rubyScale && bridge.galLineHeight(true) < 1.95;
    /* E276 (user: every row chip moved every row): a page draws each line as its own .sentence-text, so rows counted per
       element always started at row 1. Rows are counted over the whole page, so row 2 is the page's second line. */
    const page=sentence.closest('.megulit-island-page'),rowChars=page?[...page.querySelectorAll('.sentence-text .char-token')]:chars;
    for(const char of rowChars){
      if(!char.textContent.trim())continue;
      const r=char.getBoundingClientRect();if(!r.width||!r.height)continue;
      const style = getComputedStyle(char), size=parseFloat(style.fontSize)||16;
      const em=size*(r.height/(char.offsetHeight||r.height)),bottom=(r.top+r.bottom+em)/2;
      let inkTop = r.top, inkBottom = r.bottom;
      if (compact) {
        canvas.font = style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
        const m = canvas.measureText(char.textContent);
        const height = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
        if (height > 0) {
          const scale = r.height / height, baseline = r.top + m.fontBoundingBoxAscent * scale;
          inkTop = baseline - m.actualBoundingBoxAscent * scale;
          inkBottom = baseline + m.actualBoundingBoxDescent * scale;
        }
      }
      /* E270 (user, ATRI: two rows showed 16 row chips and the per-row Y did nothing): rows were keyed by each glyph's
         exact top, so glyphs mid typewriter rise, small kana and punctuation each opened a row of their own and the row
         numbers no longer matched the visual rows. Group glyphs whose centres sit within half a glyph of each other. */
      const center=(r.top+r.bottom)/2,row=rows.find(r0=>Math.abs(r0.center-center)<Math.max(4,Math.max(r0.height,r.height)*.5));
      if(row){row.top=Math.min(row.top,r.top);row.bottom=Math.max(row.bottom,bottom);
       row.inkTop=Math.min(row.inkTop,inkTop);row.inkBottom=Math.max(row.inkBottom,inkBottom);
      }else rows.push({top:r.top,bottom,center,height:r.height,em,inkTop,inkBottom});
    }
    rows.sort((a,b)=>a.center-b.center);
    const rowOf=g=>{const c=(g.top+g.bottom)/2;let best=0;for(let i=1;i<rows.length;i++)if(Math.abs(rows[i].center-c)<Math.abs(rows[best].center-c))best=i;return best;
     };
    /* 2026-12-18 (オルフレール: 嗤いながら / 去っていく at a row start lost their readings): the dialogue band's left edge is the
       first glyph's left edge, so a reading wider than the row's first kanji always crossed it, and readings never shrink here
       (minFont), so the line dropped readings until that one was gone. The band only wraps the Japanese; a reading may reach
       past it as far as the game picture. */
    /* cover mode: the frame lies under the text, so a reading may reach to the frame's edges instead */
    const frame=bridge.coverFrameBounds?.(),client=!frame&&sentence.closest('.megulit-dialogue-band')&&bridge.gameArea?.(),limitLeft=frame?frame.left:client?Math.max(0,client.left):0;
    const limitRight=frame?frame.right:client?Math.min(window.innerWidth,client.left+client.width):window.innerWidth;
    /* 2026-12-24 (CHAOS;HEAD: 11 px readings shrank to 6 px in the middle of a sentence, when its second row began to show): while the line
       is typed the later characters have no box yet, but their words already stand on the game's places. They are measured there, so the one
       reading size is that of the whole sentence from its first character on */
    const standing=placed&&chars.find(c=>!c.classList.contains('megulit-unplaced'));
    /* a word the game has given no place yet stands in the text flow, where its room says nothing: it is measured when it has one */
    /* the GPU layer tells every row of the page (hide.gpuPageAdds): the readings take the room between them */
    /* the line stands as far apart as the game's rows (text-place.js pin): a word takes the room there is between the two, the first row keeps the
       player's size (7 px for the whole sentence before) */
    const gameRows=!placed&&sentence.classList.contains('megulit-game-pitch');
    const fitted=placed&&(window.MeguLitProfile?.get?.('draw.placedRubyFit',false)===true||bridge.placedOwnRows?.()===true);
    /* how far a character's ink reaches above and below the middle of its line, as a part of the font size: the same characters every time */
    const inkOf=(weight,name,text)=>{canvas.font=weight+' 100px '+name;const m=canvas.measureText(text),base=(m.fontBoundingBoxAscent-m.fontBoundingBoxDescent)/2;return {up:(m.actualBoundingBoxAscent-base)/100,down:(m.actualBoundingBoxDescent+base)/100};};
    /* the first row of a page: the game draws the speaker's name above it, and most engines say nothing about that row. A name whose place is
       known ends where it ends; over a spoken line with none told, the name keeps half a character off the line (the games of the cloud
       runs of 2026-12-25, four engines: 0.5 to 0.7) */
    const nameEdge=(glyph,high,em)=>bridge.placedNameAbove?.(glyph.top,glyph.height)??(/^\s*[「『（(“"]/.test(sourceText(sentence))?high-em*.5:-Infinity);
    /* 2027-01-02 (S01, S17, S34 of the cloud's games, nobody calibrated them): a reading keeps the size it came with while its sentence stands. What is over
       the row is often known only later (read off the picture, 0.3 s after the line), and the reading went from 12.7 to 8.6 px under the player's eyes:
       it gets flatter instead. Half a character left for a name nobody told of is a guess: it made readings 3 % smaller, and no guess does.
       S09: the same sentence said again knew its name from the start, and was 8 px where it had been 9.9: flatter first, known early or late */
    const typedRows=placed&&window.MeguLitProfile?.get?.('page.rowsAsTyped',false)===true;
    let kanji=null,kana=null;
    for(const node of bases){
      if(fitted&&standing&&!node.__megulitOrigin)continue;
      const first=node.firstElementChild,waits=standing&&node.offsetWidth>0&&first.classList.contains('megulit-unplaced'),style=getComputedStyle(waits?standing:first),rect=node.getBoundingClientRect(),glyph=waits?rect:first.getBoundingClientRect();
      const baseFont=parseFloat(style.fontSize)||16;
      const trailing=parseFloat(style.letterSpacing)||0,scale=rect.width/(node.offsetWidth||1)||1;
      const spacing=Math.max(-.08,trailing/baseFont),reading=node.__megulitReading || node.dataset.megulitReading;
      if (!reading) continue;
      node.style.setProperty('--megulit-ruby-trailing-space',trailing+'px');
      node.style.setProperty('--megulit-ruby-letter-spacing',spacing+'em');
      const scaleY=rect.height/(node.offsetHeight||1)||1,boxTop=(glyph.top+glyph.bottom)/2-baseFont*scaleY*.58;
      // The reading sits above the kanji's full em box: Japanese kanji ink nearly fills it, so anchoring on the estimated
      // ink top left readings touching their kanji (user, E215.3).
      node.style.setProperty('--megulit-ruby-top',(boxTop-rect.top)/scaleY+'px');
      const rowIndex=rows.length?rowOf(glyph):0,previous=rows[rowIndex-1];
      // Keep the Y offset independent of line height and constrain it to the space between the outlined glyphs.
      const space=previous?(boxTop-previous.bottom)/scaleY:Infinity;
      let font=Math.max(6,baseFont*preferences.rubyScale),flat=1;const full=font,stoodSize=typedRows&&first.__megulitRubySize,stood=stoodSize&&stoodSize.reading===reading&&stoodSize.full===full&&Math.abs(stoodSize.top-glyph.top)<.5&&Math.abs(stoodSize.height-glyph.height)<.5?stoodSize.size:0;
      const maxLift=Math.max(minGap,space-minGap-font);
      /* 影视字幕（video-host.js）：注音贴着字，行距由字幕自己定；用户调过的高低照样加在上面 */
      const rest=bridge.subtitleRubyRest?bridge.subtitleRubyRest(baseFont):Math.min(Math.max(minGap+travel,baseFont*.22),maxLift);
      const rowOffset=(Number(String(preferences.rubyRowOffsets||'').split(',')[rowIndex])||0)*(parseFloat(root.getPropertyValue('--megulit-ruby-unit'))||1);
      let lift=rest-yOffset-rowOffset; /* E255 free ±100; E264 plus this row's own offset */
      if (compact && previous && !gameRows) {
        // At the compact default fit the default-size ruby between the two rows' painted text.
        const gap = Math.max(1, strokeGap) * scaleY;
        const low = previous.inkBottom + gap, high = rows[rowIndex].inkTop - gap;
        font = Math.max(6, Math.min(font, (high - low) / scaleY));
        const bottom = Math.min(high, Math.max(low + font * scaleY, boxTop - lift * scaleY));
        lift = (boxTop - bottom) / scaleY;
      }
      /* 2026-12-22 (TRUE REMEMBRANCE: 20 px text on 28 px rows, the readings of a row were printed over the row above): on the
         game's own places the rows cannot move, so a reading takes the room the game left between the two rows. The row above
         can belong to an earlier sentence of the page. draw.placedRubyFit: only for a game whose profile asks for it. */
      /* 2026-12-23: a page line stands on the game's rows too (island-page.js settle); there the readings always take that room */
      /* 2026-12-26 (ファタモルガーナの館（海市蜃楼之馆）, 22 px text on 29 px rows, calibrated long before the key): without it the row the page tells
         above this one is still there. A reading whose letters would stand in that row's gives way as well; any other stays where the player has it */
      let gives=fitted||gameRows||!placed&&!!sentence.closest('.megulit-island-rows');
      /* 2026-12-31 (千恋＊万花（千恋万花）): the reader lays the line out itself, and the game's name stands right over its first row */
      const name=!placed&&rowIndex===0?bridge.lineNameAbove?.(glyph.top,glyph.height,rect.left,rect.right)??null:null;
      if (gives || placed || name!==null) {
        /* 2026-12-25 (cloud runs: 12.7 px readings on a sentence of one row, 6 px on the next one of two rows; one row without room made every
           reading of its sentence small, and a second half that came on the next row shrank the first half's): a reading has the size the player
           chose on every sentence. Only the words of a row without that much room above them give way, and they stay as wide as they can: they
           are set flatter, and smaller only past that. The room is the clear space between the ink of the two rows, on the game's own places
           (the characters on the screen are asked only without them) */
        kanji??=inkOf(style.fontWeight,style.fontFamily,'国花見鬱');kana??=inkOf(400,family,'がじりょぱ');
        const em=baseFont*scaleY,middle=(glyph.top+glyph.bottom)/2,high=middle-kanji.up*em,edge=placed?Math.max(0,bridge.gameArea?.()?.top||0):-Infinity;
        let row=placed?bridge.placedRowAbove?.(glyph.top,glyph.height,2*kanji.down*em/glyph.height,rect.left,rect.right):name;
        /* 2026-12-25 (BGI, Unity): what the picture shows round the next sentence comes while this one stands. Its name is gone there, and the reading
           under the name grew for the last moment. A reading may give way while its sentence stands, it does not grow again */
        if(placed&&window.MeguLitProfile?.get?.('page.rowsAsTyped',false)===true){
          const stood=node.__megulitAbove;if(stood&&Math.abs(stood.top-glyph.top)<.5&&Math.abs(stood.height-glyph.height)<.5&&stood.row!==null&&!(row>stood.row))row=stood.row;
          node.__megulitAbove={top:glyph.top,height:glyph.height,row:row??null};
        }
        const above=row??(previous?previous.center+kanji.down*previous.em:placed?nameEdge(glyph,high,em):-Infinity),low=Math.max(above,edge);
        const tall=(kana.up+kana.down)*font*scaleY,room=high-low,inkTop=boxTop-(lift+(.5+kana.up)*font)*scaleY;
        /* never the whole room (22 px text on 35 px rows: readings that filled it read as part of the row above): what is left free is mostly
           under the row above. A narrow gap leaves a pixel over the word */
        const free=above>=edge?Math.max(em*.06,Math.min(room*.2,room-6)):1;
        if(!gives&&row!=null&&row>=edge&&room>0&&inkTop<row)gives=true;
        if (gives && Number.isFinite(low) && inkTop < low + free*.75) {
          const share=Math.max(0,Math.min(1,(room-free)/tall)),least=typedRows?RUBY_STOOD_FLAT:RUBY_FLAT,most=stood||font;
          const size=share*font<most*least?Math.min(most,Math.max(Math.min(font,8),font*share/least)):most;
          flat=Math.max(least===RUBY_FLAT?.5:RUBY_STOOD_FLAT,Math.min(1,share*font/size));font=size;
          const left=Math.max(Math.min(em*.06,free),(room-tall*share)*(above>=edge?.25:.5));
          lift=(boxTop-high+left)/scaleY-(.5-kana.down)*font*flat;
          /* nothing is shown over the game's picture: under its upper edge a reading comes down to it, 6 px high at least, even where the room is less */
          if(above<edge){
            /* 2027-01-02: a page keeps six digits of a size and of a scale. 6/font cut there painted 5.999997 px: a size of two decimals, and the scale rounded up */
            if(flat*font<6){if(font<=6)flat=1;else{font=Math.floor(font*100+1e-6)/100;flat=Math.min(1,Math.ceil(6/font*1e4)/1e4);}}
            lift=Math.min(lift,(boxTop-edge)/scaleY-(.5+kana.up*flat)*font);}
        }
      }
      /* E396 (群友: 按行微调 X) this row's own horizontal offset, added to the global X */
      const rowX=(Number(String(preferences.rubyRowOffsetsX||'').split(',')[rowIndex])||0)*(parseFloat(root.getPropertyValue('--megulit-ruby-unit'))||1);
      node.style.setProperty('--megulit-ruby-row-x',rowX+'px');
      node.style.setProperty('--megulit-ruby-lift',lift+'px');
      if(stood&&font>stood)font=stood;if(typedRows)first.__megulitRubySize={reading,full,size:font,top:glyph.top,height:glyph.height};
      canvas.font=font+'px '+family;
      items.push({node,gives,reading,left:rect.left+(offset+rowX)*scale,right:rect.right+(offset+rowX-trailing)*scale,
        top:glyph.top,height:glyph.height,scaleY,boxTop,lift,font,flat,width:(canvas.measureText(reading).width+([...reading].length-1)*spacing*font)*scale,
        limitLeft,limitRight,priority:node.childElementCount});
    }
    // One reading size for the whole sentence (user: 一样大最好): the smallest that fits any of its rows. With draw.placedRubyFit it is the
    // player's size already, and a word without room gives way alone.
    if(!fitted){const rest=items.filter(i=>!i.gives),common=Math.min(...rest.map(i=>i.font));for(const i of rest){i.width*=common/i.font;i.font=common;}}
    for(const i of items)if(i.flat<1)i.node.style.setProperty('--megulit-ruby-flat',String(i.flat));else i.node.style.removeProperty('--megulit-ruby-flat');
    /* 2026-12-25 (NScripter, 26 px text on y 16 of the picture: the upper half of its readings was cut off) nothing is shown over the game's
       picture: a reading that would pass its upper edge comes down to it, takes the room left over its own characters, and at 6 px stays
       inside the picture even where that room is less. Only the readings that pass the edge; every other one is where it was */
    if(placed&&!fitted){const area=bridge.gameArea?.(),edge=Math.max(0,area?.top||0);
     for(const i of items){
      if(i.boxTop-(i.lift+i.font)*i.scaleY>=edge)continue;
      const font=Math.max(6,Math.min(i.font,(i.top+i.height*.04-edge)/i.scaleY));
      i.width*=font/i.font;i.font=font;
      i.node.style.setProperty('--megulit-ruby-lift',(i.boxTop-edge)/i.scaleY-font+'px');
     }}
    {const n=Math.min(16,rows.length);if(n&&n!==window.__megulitRubyRows){window.__megulitRubyRows=n;dispatchEvent(new Event('megulit-ruby-rows'));}} /* E270: the rows of the current sentence, not the most ever seen */
    if (placed) {
      // The game fixes every word's centre. Keep the requested height and fit only readings that
      // meet on that row, horizontally, without displacing the clickable Japanese underneath.
      const nativeRows = [];
      for (const i of items) {
        i.center = (i.left + i.right) / 2;
        i.fit = 1;
        if (i.right <= i.left || !i.node.offsetHeight) continue;
        i.fit = Math.min(1, 2 * Math.max(0, Math.min(i.center, innerWidth - i.center)) / (i.width || 1));
        const y = i.node.offsetTop + i.node.offsetHeight / 2;
        let row = nativeRows.find(r => Math.abs(r.y - y) < i.node.offsetHeight / 2);
        if (!row) { row = { y, labels: [] }; nativeRows.push(row); }
        row.labels.push(i);
      }
      for (const { labels } of nativeRows) {
        labels.sort((a, b) => a.center - b.center);
        for (let j = 1; j < labels.length; j++) {
          const a = labels[j - 1], b = labels[j];
          const fit = Math.max(0, 2 * (b.center - a.center - 1) / (a.width + b.width || 1));
          a.fit = Math.min(a.fit, fit); b.fit = Math.min(b.fit, fit);
        }
      }
      for (const i of items) {
        i.node.dataset.megulitReading = i.reading;
        i.node.style.setProperty('--megulit-cell-ruby-scale', String(i.fit));
        i.node.style.setProperty('--megulit-ruby-actual-size', i.font + 'px');
      }
      return;
    }
    for(const item of window.MeguLitRubyLayout.layout(items,{minFont:1e9})){
      if(!item.visible){item.node.removeAttribute('data-megulit-reading');continue;}
      item.node.setAttribute('data-megulit-reading',item.reading);
      item.node.style.setProperty('--megulit-ruby-actual-size',item.font+'px');
    }
  }
  // Preserve the authored rows even when their rendered extent crosses the game client.
  function preserveNativeBreaks(sentence,text){
    sentence.toggleAttribute('data-megulit-native-breaks',text.includes('\n'));
  }
  function reportRubyFailure(error){
    const message=error.message||'当前行注音暂不可用';
    bridge.learningStatus?.({learningRubyError:message});
    if(dialogFields&&dialogFields.state.textContent!==message)dialogFields.state.textContent=message;
  }
  async function updateRuby() {
    const targets = rubyTargets(), page = !!targets[0]?.closest('.megulit-island-page');
    if (!page) return updateLineRuby();
    const id = ++renderSerial;
    for (const sentence of targets) {
      const text = sourceText(sentence);
      if (!preferences.furigana || !text) { paint([], sentence, false); continue; }
      const cacheKey = rubyKey(text);
      if (sentence.__megulitRubyText === text && sentence.__megulitRubyKey === cacheKey && tokenCache.has(cacheKey)) { paint(tokenCache.get(cacheKey), sentence, false);
       continue; }
      try {
        const tokens = await rubyTokens(text);
        if (id !== renderSerial || !preferences.furigana) return;
        if (!sentence.isConnected || sourceText(sentence) !== text) continue;
        sentence.__megulitRubyText = text; sentence.__megulitRubyKey = cacheKey; paint(tokens, sentence, false);
      } catch(error) { if (id !== renderSerial || !preferences.furigana || !sentence.isConnected || sourceText(sentence) !== text) return;
       clearRuby(sentence); reportRubyFailure(error);
       return; }
    }
    bridge.islandPage?.refresh?.(); // furigana changes each pair's height and reserved band
  }
  // Furigana must appear with its characters as the typewriter reveals them, not after the whole line (user,
  // 2026-11-02). Tokenizing starts when the line's text arrives (prefetch); the island page awaits prepareRuby before
  // its reveal, so the readings are already attached to the still-hidden characters. One request per text.
  const rubyInflight = new Map();
  /* rows told before the reader has their sentence, and what was asked for them (askTyped): a row told whole is that sentence. Asked again when it came, its readings
     waited for the second answer while the first one was there, and its characters were shown without them */
  const typedAsked = new Map();
  const rubyKey = text => (bridge.studyToolLanguage?.() ?? (bridge.options?.().readingEngine || 'sudachi')) + '\0' + text;
  function rubyTokens(text) {
    const key = rubyKey(text);if (tokenCache.has(key)) return Promise.resolve(tokenCache.get(key));
    if (!rubyInflight.has(key)) rubyInflight.set(key, (typedAsked.has(key) ? typedAsked.get(key).then(tokens => keepTokens(key, tokens), () => tokenize(text, key)) : tokenize(text, key)).finally(() => rubyInflight.delete(key)));
    return rubyInflight.get(key);
  }
  bridge.prefetchRuby = text => { if (preferences.furigana && typeof text === 'string' && text.trim()) rubyTokens(text).catch(() => {}); };
  bridge.prepareRuby = async (sentence, { past = false, ruby = null } = {}) => {
    if (past) sentence.__megulitPast = true;
    const text = sourceText(sentence);if (!preferences.furigana || !text) return false;
    /* ruby: what the game's script writes on a sentence that is still being typed */
    if (ruby?.length && !pastRuby.has(rubyText(text))) { pastRuby.set(rubyText(text), { ruby: Object.fromEntries(ruby), readings: [] }); if (pastRuby.size > 64) pastRuby.delete(pastRuby.keys().next().value); }
    const key = rubyKey(text), tokens = await rubyTokens(text);
    if (key!==rubyKey(text) || !preferences.furigana || !sentence.isConnected || sourceText(sentence) !== text) return false;
    sentence.__megulitRubyText = text; sentence.__megulitRubyKey = key; paint(tokens, sentence, false); bridge.islandPage?.refresh?.(); return true;
  };
  /* 2027-01-02 (うたわれるもの, マブラヴ（Muv-Luv）): a reading is there together with its characters, never after them. Splitting a sentence takes 10 to 45 ms; the
     characters wait for that, and never longer than READINGS_MS (with the two frames it takes to paint, less than 0.1 s): a sentence nobody can read is shown as it is */
  const READINGS_MS=50,asked=new Map();
  function readingsDue(key,ask) { let a=asked.get(key); if(!a){a={done:false};asked.set(key,a);if(asked.size>64)asked.delete(asked.keys().next().value);a.ready=Promise.resolve(ask()).catch(()=>{}).then(()=>{a.done=true;});} return a; }
  bridge.readingsReady = (sentence, since, nodes, want) => {
    if (!preferences.furigana || performance.now() - since >= READINGS_MS || !sentence?.classList?.contains('sentence-text')) return want;
    const at = nodes.findIndex((n, i) => i < want && HAN.test(n.textContent)); if (at < 0) return want;
    const text = sourceText(sentence), key = rubyKey(text); return tokenCache.has(key) || readingsDue(key, () => rubyTokens(text)).done ? want : at;
  };
  /* rows of the game's page (text-place.js rowsWait): how many of the characters told so far have their readings, or need none. whole: the sentence the
     script says it will be. ready() is called when more of them are known. Without the script a word is known once the characters after it say where it ends */
  const typedWords=[],endOfWords=chars=>{let end=0;for(let i=0;i<chars.length;i++)if(HAN.test(chars[i])&&!HAN.test(chars[i+1]||'')&&wordEnds(chars,i+1))end=i+1;return end;};
  /* 2027-01-02 (a LiveMaker game: 【name】 opens every sentence): the whole row waited for the reading of a name that had been read a sentence before. What stands
     in the brackets is a word of its own, whatever follows. */
  const namesRead=new Map(),nameTag=text=>/^【[^【】]{1,16}】/.exec(text)?.[0]||'';
  function rememberName(text,tokens){const tag=nameTag(text);if(!tag||!Array.isArray(tokens))return;let n=0,k=0;while(k<tokens.length&&n<tag.length)n+=String(tokens[k++]?.surface??'').length;
    if(n!==tag.length)return;const key=rubyKey(tag);namesRead.delete(key);namesRead.set(key,{name:true,text:tag,tokens:tokens.slice(0,k),end:[...tag].length});if(namesRead.size>64)namesRead.delete(namesRead.keys().next().value);}
  const nameRead=text=>{const tag=nameTag(text);return tag?namesRead.get(rubyKey(tag)):undefined;};
  const typedOf=text=>{const all=typedWords.findLast(w=>w.text.startsWith(text));if(all)return all;const part=typedWords.findLast(w=>text.startsWith(w.text)),name=nameRead(text);return name&&!(part?.end>name.end)?name:part;};
  /* a row drawn at once tells its characters one by one within a few ms, a row typed fast ends a word every frame or two: only the newest row is asked
     for, and never more than two questions at a time, or the queue of them would hold up the whole sentence's */
  let typedWant=null,typedTimer=0,typedBusy=0,typedLast='';
  function askTyped(now){ if(typedBusy>1||!typedWant||typedTimer&&!now)return; clearTimeout(typedTimer); const ask=()=>{ typedTimer=0; if(!typedWant)return; const {text,ready}=typedWant; typedWant=null; typedBusy++;
    readingsDue('typed\0'+rubyKey(text),async()=>{const key=rubyKey(text),mine=rubyInflight.get(key)||tokenCache.get(key)||tokenize(text,key,false);if(!Array.isArray(mine)){typedAsked.set(key,mine);if(typedAsked.size>16)typedAsked.delete(typedAsked.keys().next().value);}const tokens=await mine;rememberName(text,tokens);typedWords.push({text,tokens,end:endOfWords([...text])});if(typedWords.length>16)typedWords.shift();}).ready.then(()=>{typedBusy--;ready();askTyped();});
  }; if(now)ask();else typedTimer=setTimeout(ask,6); }
  bridge.rowReadings = (text, whole, ready) => {
    const chars=[...text],firstHan=from=>{const i=chars.findIndex((c,i)=>i>=from&&HAN.test(c));return i<0?chars.length:i;};
    if (!preferences.furigana || firstHan(0) === chars.length) return { known: chars.length, wait: 0 };
    if (whole) { const key=rubyKey(whole); if(tokenCache.has(key))return {known:chars.length,wait:0};
      const due=readingsDue(key,()=>rubyTokens(whole)); if(due.done)return {known:chars.length,wait:0}; due.ready.then(ready); return {known:firstHan(0),wait:READINGS_MS}; }
    const had=typedOf(text),end=had?Math.min(had.end,chars.length):0;
    const due=end<chars.length&&comingFor(text); if(due){ arrival(due).then(ready); return { known: firstHan(end), wait: READINGS_MS }; }
    if (endOfWords(chars) > end && !asked.get('typed\0'+rubyKey(text))?.done) { typedWant={text,ready}; askTyped(!text.startsWith(typedLast)||chars.length>[...typedLast].length+1/* told whole: nothing to wait for */); }
    typedLast=text;
    return { known: firstHan(end), wait: READINGS_MS, name: had?.name ? had.end : 0 };
  };
  /* 2027-01-01 (魔法使いの夜（魔法使之夜）): a row being typed in a game whose script nobody can say: a word gets its reading once the characters after it
     say where it ends (ランス03（兰斯03）: 降 alone is こう, 降って is ふ). One question at a time, and only when another word ended */
  const HAN=/[\p{Script=Han}々〆ヶ]/u,STOP=/[\p{P}\p{S}]/u;
  const wordEnds=(chars,at)=>at<chars.length&&!HAN.test(chars[at])&&(STOP.test(chars[at])||at+2<=chars.length);
  bridge.readSettled = async sentence => {
    if (!preferences.furigana || sentence.__megulitSettling) return false;
    const nodes=[...sentence.querySelectorAll('.char-token')],chars=nodes.map(n=>n.textContent),text=chars.join('');
    /* read with the characters after these, which were told and not shown yet */
    const told=typedOf(text);if(told?.text.startsWith(text)){
      const all=[...told.text],list=lineAnnotations(told.text,told.tokens,true).filter(a=>a.end<=chars.length&&(told.end===Infinity||wordEnds(all,a.end)));
      if(list.length<=sentence.querySelectorAll('.megulit-ruby-base').length)return false;
      sentence.__megulitPast=true;sentence.__megulitSettled=Math.max(sentence.__megulitSettled||0,list.at(-1).end);paintReadings(sentence,nodes,sourceText(sentence),list);return true;
    }
    /* the name alone: the words after it are still being asked for */
    if(told?.name&&!sentence.querySelector('.megulit-ruby-base')){const list=lineAnnotations(told.text,told.tokens,true);if(list.length){sentence.__megulitPast=true;sentence.__megulitSettled=Math.max(sentence.__megulitSettled||0,told.end);paintReadings(sentence,nodes,sourceText(sentence),list);return true;}}
    const due=comingFor(text);if(due){sentence.__megulitSettling=true;await arrival(due);sentence.__megulitSettling=false;return sentence.isConnected&&bridge.readSettled(sentence);}
    let end=-1;for(let i=0;i<chars.length;i++)if(HAN.test(chars[i])&&!nodes[i].closest('.megulit-ruby-base')&&!HAN.test(chars[i+1]||'')&&wordEnds(chars,i+1))end=i+1;
    if (end <= (sentence.__megulitSettled || 0)) return false;
    sentence.__megulitSettling = true; sentence.__megulitPast = true; sentence.__megulitSettled = end;
    try {
      const key=rubyKey(text),tokens=await (rubyInflight.get(key)||tokenCache.get(key)||tokenize(text,key,false));
      if (!preferences.furigana || key!==rubyKey(text) || !sentence.isConnected || !sourceText(sentence).startsWith(text)) return false;
      const now=[...sentence.querySelectorAll('.char-token')],list=lineAnnotations(text,tokens,true).filter(a=>wordEnds(chars,a.end));
      if (!list.length) return false;
      paintReadings(sentence,now,sourceText(sentence),list); return true;
    } catch { return false; } finally { sentence.__megulitSettling = false; }
  };
  /* 2026-12-25 (装甲悪鬼村正（装甲恶鬼村正）, the menu closed again): the page came back with its readings, then its sentence came back to the reader
     as a new one and stood two frames without them. A sentence whose readings are known has them in the frame it is placed in */
  bridge.knownReadings = sentence => {
    const text = sourceText(sentence);
    if (!preferences.furigana || !text || sentence.__megulitKnownReadings === text || !tokenCache.has(rubyKey(text)) || document.querySelector('.sentence-text') !== sentence) return false;
    sentence.__megulitKnownReadings = text; lastText = text; renderSerial++;
    preserveNativeBreaks(sentence, text); paint(tokenCache.get(rubyKey(text)), sentence); /* at once: the window's painted regions are measured right after the place */
    return true;
  };
  // The backlog annotates past lines with the same readings as the current one: the game's own ruby first, then the
  // tokenizer with its whole-word dictionary readings (E138). null while furigana is off.
  bridge.rubyAnnotations = async text => {
    if (!preferences.furigana || typeof text !== 'string' || !text.trim()) return null;
    const tokens = await rubyTokens(text);
    return lineAnnotations(text, tokens);
  };
  /* the words of a sentence, sent by the service while the sentence is on its way (services/reader.cjs readAhead) */
  const ahead = new Map();
  const fullReadings = () => bridge.studyToolLanguage?.()==null&&(bridge.options?.().readingEngine||'sudachi')==='sudachi';
  bridge.lineTokens = (text, tokens) => {
    if (!fullReadings()) return;
    if (tokens === undefined) { coming.add(text); if (coming.size > 8) coming.delete(coming.values().next().value); return; }
    coming.delete(text);
    if (Array.isArray(tokens)) {
      /* the row that is typed next begins it: every word of it is known from its first character. Rows and sentences come with the blank of their paragraph or without */
      let from = 0; while (from < tokens.length && !String(tokens[from]?.surface ?? '').trim()) from++;
      const line = text.trimStart(), off = text.length - line.length, moved = t => Number.isInteger(t.start) ? { ...t, start: t.start - off, end: t.end - off } : t;
      for (const [own, words] of off ? [[text, tokens], [line, tokens.slice(from).map(moved)]] : [[text, tokens]]) {
        ahead.set(own, words); if (ahead.size > 32) ahead.delete(ahead.keys().next().value);
        const read = window.MeguLitFurigana.contextual(own, words);
        if (Array.isArray(read)) { rememberName(own, read); typedWords.push({ text: own, tokens: read, end: Infinity }); if (typedWords.length > 16) typedWords.shift(); }
      }
    }
    for (const asked of aheadAsked.get(text) || []) asked(tokens); aheadAsked.delete(text);
  };
  const aheadAsked = new Map();
  /* whichever comes first: the words sent ahead, or the answer to the question */
  const arrival = text => new Promise(done => { const asked = aheadAsked.get(text) || []; asked.push(done); aheadAsked.set(text, asked); if (aheadAsked.size > 32) aheadAsked.delete(aheadAsked.keys().next().value); });
  /* lineTokens without words: the service has asked for them. Asking too would only make the one answer later */
  const coming = new Set(), comingFor = typed => [...coming].findLast(t => t.startsWith(typed) || t.trimStart().startsWith(typed));
  const askLine = text => {
    if (ahead.has(text)) return Promise.resolve(ahead.get(text));
    const due = [...coming].findLast(t => t === text || t.trimStart() === text);
    return due ? arrival(due).then(() => ahead.get(text) || bridge.localTokenize(text)) : Promise.race([bridge.localTokenize(text), arrival(text)]);
  };
  bridge.lineWords = text => fullReadings() ? askLine(text) : bridge.localTokenize(text);
  async function tokenize(text, cacheKey, keep = true) {
    const tag=bridge.studyToolLanguage?.();
    const full=fullReadings();
    const raw = full?await askLine(text):tag!=null?await bridge.localTokenize(text):await window.__TAURI_INTERNALS__.invoke('tokenize_text', { text });
    // tokenizeWhole restores authored line breaks as blank tokens after Sudachi runs.
    const layoutBreak=t=>t.source===undefined&&t.pos==='空白'&&t.reading===''&&typeof t.surface==='string'&&/^[\r\n]+$/u.test(t.surface);
    if(full&&(!Array.isArray(raw)||raw.some(t=>!t||(t.source!=='SudachiDict Full'&&!layoutBreak(t)))))
      throw Error('当前行注音未取得 Full 原生分词结果');
    if(cacheKey!==rubyKey(text))return [];
    const tokens = tag!=null ? raw.filter(t=>t.studyLanguage===tag) : window.MeguLitFurigana.contextual(text, full?raw:await spellingReadings(Array.isArray(raw)?raw:[]));
    const result = tag==null && Array.isArray(tokens) ? await nameWhole(text, tokens) : Array.isArray(tokens) ? tokens : [];
    if (!keep) return result;
    return keepTokens(cacheKey, result);
  }
  /* 2027-01-02: 【椎　名】, the spaces a game sets a name with. The row being typed is read without them (text-place.js rowsWait) and has the name's reading;
     the whole sentence comes with them, was split at them, and the reading went away again. The name is read as one word there too */
  async function nameWhole(text, tokens) {
    const name = nameTag(text), bare = name.replace(/\s/gu, '');
    if (name === bare || !window.MeguLitProfile?.get?.('page.rowsAsTyped', false)) return tokens;
    let n = 0, k = 0; while (k < tokens.length && n < name.length) n += String(tokens[k++]?.surface ?? '').length;
    if (n !== name.length) return tokens;
    const key = rubyKey(bare); if (!namesRead.has(key)) await tokenize(bare, key, false).then(read => rememberName(bare, read), () => {});
    const read = namesRead.get(key)?.tokens; if (!read || key !== rubyKey(bare)) return tokens;
    const chars = [...name], cells = chars.flatMap((c, i) => /\s/u.test(c) ? [] : [i]), own = []; let at = 0, end = 0;
    for (const t of read) {
      const from = at, to = at += [...t.surface].length, start = cells[from], past = cells[to - 1] + 1, within = i => cells[from + i] - start;
      if (start > end) own.push({ surface: chars.slice(end, start).join(''), reading: '', pos: '空白', start: end, end: start });
      own.push({ ...t, surface: chars.slice(start, past).join(''), start, end: past, ...(Array.isArray(t.ruby?.parts) && { ruby: { ...t.ruby, parts: t.ruby.parts.map(p => ({ ...p, start: within(p.start), end: within(p.end - 1) + 1 })) } }) });
      end = past;
    }
    return own.concat(tokens.slice(k));
  }
  function keepTokens(key, tokens) { rememberName(key.slice(key.indexOf('\0') + 1), tokens); tokenCache.set(key, tokens); if (tokenCache.size > 400) tokenCache.delete(tokenCache.keys().next().value); return tokens; }
  /* the line on screen with more text after it: its readings stay until those of the whole line are there (paint takes away the ones that changed).
     inject.js hands the text over without its spaces and breaks.
     A new line that happens to begin the same has characters of its own, without any */
  const goesOn = (sentence,text) => {const bare=t=>(t||'').replace(/\s/gu,''),had=bare(sentence?.__megulitRubyLine);return !!had && bare(text).startsWith(had);};
  async function updateLineRuby() {
    const sentence=document.querySelector('.sentence-text'),text=sourceText(sentence),id=++renderSerial;
    if(!preferences.furigana||!text){paint([],sentence);return;}
    preserveNativeBreaks(sentence,text);
    if(text!==lastText&&!goesOn(sentence,text))clearRuby(sentence);
    const current=()=>id===renderSerial&&preferences.furigana&&document.querySelector('.sentence-text')===sentence&&sourceText(sentence)===text;
    try {
      const tokens=await rubyTokens(text);
      if(current()){lastText=text;paint(tokens,sentence);}
    } catch(error) {
      if(!current())return;
      clearRuby(sentence);reportRubyFailure(error);
    }
  }
  function markReader() {
    const previous = new Set(document.querySelectorAll('[data-gal-reader-container]'));
    for (let node = bound && document.querySelector('.sentence-window')?.parentElement; node; node = node.parentElement) {
      if (!previous.delete(node)) node.setAttribute('data-gal-reader-container', '');
    }
    for (const node of previous) node.removeAttribute('data-gal-reader-container');
  }
  // Ink belongs to a font and its first code point. The bracket width below belongs to
  // the live DOM (wrapping, spacing, transforms), so read it in the current layout.
  function firstInk(node, text) {
    const style = getComputedStyle(node);
    const font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    const glyph = String.fromCodePoint(text.codePointAt(0));
    const key = document.documentElement.lang + '\n' + font + '\n' + glyph;
    if (inkInsets.has(key)) return inkInsets.get(key);
    inkContext.font = font;
    const left = inkContext.measureText(glyph).actualBoundingBoxLeft;
    if (!Number.isFinite(left)) return null;
    const inset = Math.max(-60, Math.min(5, left)) + 'px';
    if (inkInsets.size >= 256) inkInsets.clear();
    inkInsets.set(key, inset);
    return inset;
  }
  function alignText() {
    const perLine = document.body.classList.contains('megulit-readonly-hook');
    const root = document.documentElement.style;
    const rows = [];
    let firstRow;
    for (const sentence of document.querySelectorAll('.sentence-text')) {
      // E323: keep a flow page's paragraph indent and restart after an explicit newline.
      /* 2026-12-23: a page line wrapped at its drawn width starts at the left of its widest row, so its indent is part of the row */
      let leading = !sentence.closest('.megulit-island-flow,.megulit-island-wrap'), firstGlyph;
      for (const span of sentence.querySelectorAll('.char-token')) {
        const text = span.textContent || '';
        const hide = leading && /^[ \t\u00a0\u3000]+$/.test(text);
        span.toggleAttribute('data-megulit-leading-space', hide);
        if (!firstGlyph && !hide && text.trim()) firstGlyph = span;
        if (text.includes('\n')) leading = true;
        else if (!hide && text) leading = false;
      }
      if (!perLine) {
        sentence.style.removeProperty('--megulit-jp-indent');
        sentence.style.removeProperty('--megulit-jp-hang');
      }
      const row = {sentence, firstGlyph};
      rows.push(row);
      if (!firstRow && firstGlyph) firstRow = row;
    }
    const translations = [];
    for (const output of document.querySelectorAll('.megulit-cn-output')) {
      const text = output.textContent.trimStart();
      if (!text) continue;
      if (!perLine) output.style.removeProperty('--megulit-cn-indent');
      if (perLine || !translations.length) translations.push({output, text});
    }

    inkContext ??= document.createElement('canvas').getContext?.('2d');
    if (!inkContext) return;
    // Game fonts may already be loaded when game-fonts-ui adds them to the set.
    if (inkFontCount !== document.fonts?.size) {
      inkInsets.clear();
      inkFontCount = document.fonts?.size;
    }
    // E416: only the read-only hook needs independent edges. Finish all the geometry
    // reads before changing inherited indents on the root or any of the rows.
    const measured = perLine ? rows : firstRow ? [firstRow] : [];
    const brackets = perLine ? /^[「『（“‘〈《【〔［(]$/ : /^[「『（“‘〈《【(]$/;
    for (const row of measured) {
      const {sentence, firstGlyph} = row;
      const text = firstGlyph?.textContent;
      row.indent = text && firstInk(sentence, text);
      row.hang = text && brackets.test(text.trim()) ? firstGlyph.getBoundingClientRect().width + 'px' : '0px';
    }
    for (const tr of translations) tr.indent = firstInk(tr.output, tr.text);

    if (firstRow?.indent) root.setProperty('--megulit-jp-indent', firstRow.indent);
    if (rows.length) root.setProperty('--megulit-jp-hang', firstRow?.hang || '0px');
    if (perLine) for (const row of rows) {
      if (row.indent) row.sentence.style.setProperty('--megulit-jp-indent', row.indent);
      row.sentence.style.setProperty('--megulit-jp-hang', row.hang);
    }
    if (translations[0]?.indent) root.setProperty('--megulit-cn-indent', translations[0].indent);
    if (perLine) for (const {output, indent} of translations) {
      if (indent) output.style.setProperty('--megulit-cn-indent', indent);
    }
  }
  bridge.alignText=alignText;
  // Transparent text fill exposes a centred WebKit stroke underneath thin glyphs. Dilate the final painted alpha
  // instead and merge the coloured glyph ON TOP, keeping the gradient visible even with a light outline.
  function gradientOutline(name,on,width,color) {
    const ns='http://www.w3.org/2000/svg',id='megulit-gradient-'+name+'-outline';let svg=document.getElementById('megulit-gradient-filters');
    if(!svg){svg=document.createElementNS(ns,'svg');svg.id='megulit-gradient-filters';svg.setAttribute('width','0');svg.setAttribute('height','0');svg.style.cssText='position:absolute;pointer-events:none;';
     document.body.append(svg);}
    let filter=document.getElementById(id);if(!filter){filter=document.createElementNS(ns,'filter');filter.id=id;filter.setAttribute('x','-100%');filter.setAttribute('y',
     '-100%');filter.setAttribute('width','300%');filter.setAttribute('height','300%');filter.setAttribute('color-interpolation-filters','sRGB');
      for(const [tag,attrs]of [['feMorphology',{in:'SourceAlpha',operator:'dilate',radius:'0',result:'expanded'}],['feFlood',{'flood-color':'#ffffff',result:'ink'}],
       ['feComposite',{in:'ink',in2:'expanded',operator:'in',result:'outline'}]]){const n=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,
       v);filter.append(n);}
      const merge=document.createElementNS(ns,'feMerge');for(const input of ['outline','SourceGraphic']){const n=document.createElementNS(ns,'feMergeNode');n.setAttribute('in',
       input);merge.append(n);}filter.append(merge);svg.append(filter);}
    const radius=on?Math.max(0,width):0,m=filter.querySelector('feMorphology'),f=filter.querySelector('feFlood');if(m.getAttribute('radius')!==String(radius))m.setAttribute('radius',
     String(radius));if(f.getAttribute('flood-color')!==color)f.setAttribute('flood-color',color);
    document.documentElement.style.setProperty('--megulit-gradient-'+name+'-outline',radius>0?'url(#'+id+')':'none');
  }
  bridge.gradientOutline=gradientOutline;
  const readerLayout = () => window.MeguLitProfile?.data?.layout ?? window.__megulitReaderLayout;
  bridge.galLineHeight = ruby => appearance.lineHeightFor(preferences,ruby,readerLayout());
  function applyLineHeight() {
    const root = document.documentElement.style;
    root.setProperty('--megulit-gal-line-height',bridge.galLineHeight(false));
    root.setProperty('--megulit-gal-ruby-line-height',bridge.galLineHeight(true));
    dialogFields?.lineSpacing?.();
  }
  addEventListener('megulit-profile', applyLineHeight);
  addEventListener('megulit-language-change', () => dialogFields?.lineSpacing?.());
  function apply() {
    preferences = appearance.clean(preferences);
    bridge.refreshFormRuby?.(preferences.furigana);
    bridge.refreshArtRuby?.(!!preferences.furigana);
    bridge.refreshArtLook?.();
    gameScale = appearance.gameScaleFor({settings:preferences,layout:layoutInfo,bound,dpr:window.devicePixelRatio,innerWidth:window.innerWidth,dialogOpen:!!document.querySelector('.megulit-cn-dialog[open]'),
     previous:gameScale}); /* E477 */
    placeLayers();
    const root = document.documentElement.style;
    const scaled = value => (value * gameScale).toFixed(2) + 'px';
    root.setProperty('--megulit-gal-jp-size', scaled(preferences.japaneseSize));
    /* the anchored offset is on the root too: text-place re-pins on a root style change, so a new offset (slider, calibration,
       回到游戏原字位置) moves the line at once even when nothing else changed */
    root.setProperty('--megulit-anchor-offset', (Number(preferences.anchorDX) || 0) + ' ' + (Number(preferences.anchorDY) || 0));
    root.setProperty('--megulit-gal-cn-size', scaled(preferences.translationSize));
    const display = bridge.studyLine ? 'bilingual' : preferences.display;
    const inlineTranslation = !bridge.studyLine && display === 'bilingual' && preferences.translationInline && preferences.translationPlace !== 'above';
    if (document.body.classList.contains('megulit-inline-translation') !== inlineTranslation) {
      document.body.classList.toggle('megulit-inline-translation', inlineTranslation);
      bridge.textPlaceLayoutChanged?.();
    }
    /* one-line Japanese (QQ essence 1145): no wrapping, a line that does not fit shrinks as a whole (--megulit-jp-one-line-scale) */
    /* RRFZ #1177: refit on every apply while it is on (a larger Japanese size changes no text, so the observer never sees it) */
    const oneLine = preferences.japaneseOneLine === true && (!bridge.studyLine || preferences.translationAutoShrink !== false), oneLineChanged = document.body.classList.contains('megulit-jp-one-line') !== oneLine;
    if (oneLineChanged) document.body.classList.toggle('megulit-jp-one-line', oneLine);
    if (oneLineChanged || oneLine) bridge.japaneseOneLineFit?.();
    if (oneLineChanged) bridge.textPlaceLayoutChanged?.();
    /* Alt+T 「译文放不下时自动缩小」 (translationAutoShrink): the current line is fitted again at once */
    const autoShrink = preferences.translationAutoShrink !== false;
    if (document.body.classList.contains('megulit-no-translation-shrink') === autoShrink) {
      document.body.classList.toggle('megulit-no-translation-shrink', !autoShrink);
      bridge.textPlaceLayoutChanged?.(); bridge.gameFit?.schedule();
    }
    /* Alt+T 「译文位置」: the line on the screen moves at once */
    const above = preferences.translationPlace === 'above';
    if (document.body.classList.contains('megulit-translation-above') !== above) {
      document.body.classList.toggle('megulit-translation-above', above);
      bridge.textPlaceLayoutChanged?.(); bridge.islandPage?.refresh?.();
    }
    bridge.gameFit?.schedule(); /* 译文换行宽度 changes no text the fit observers see: the reader's own box takes it at once */
    const insets=appearance.insets(preferences);
    root.setProperty('--megulit-gal-pad-x', scaled(insets.padX));
    root.setProperty('--megulit-gal-pad-y', scaled(insets.padY));
    root.setProperty('--megulit-gal-out-x', scaled(insets.outX));
    root.setProperty('--megulit-gal-out-y', scaled(insets.outY));
    window.MeguLitTypewriter?.configure({enabled:preferences.typewriter,speed:preferences.typewriterSpeed,fade:preferences.rubyFade});
    {
      const fade = Math.max(0,Math.min(1000,Number(preferences.rubyFade)||0));
      const speed = Math.max(5,Math.min(120,Number(preferences.typewriterSpeed)||35));
      const typing = preferences.typewriter !== false;
      root.setProperty('--megulit-ruby-fade',fade+'ms');
      root.setProperty('--megulit-ruby-wait',typing && !fade ? '1ms' : '0ms');
      root.setProperty('--megulit-ruby-step',typing && fade ? (1000/speed).toFixed(1)+'ms' : '0ms');
    }
    root.setProperty('--megulit-gal-gap', scaled(preferences.gap));
    root.setProperty('--megulit-gal-gap-moved', scaled(preferences.gap - appearance.defaults.gap)); // text-place.js: rows without a margin
    root.setProperty('--megulit-translation-line-offset',preferences.translationLineHeight);applyLineHeight();
     root.setProperty('--megulit-ruby-offset-x',scaled(preferences.rubyOffsetX));
     root.setProperty('--megulit-ruby-offset-y',scaled(preferences.rubyOffsetY));root.setProperty('--megulit-ruby-unit',scaled(1));
    root.setProperty('--megulit-gal-jp-spacing',scaled(Math.max(-preferences.japaneseSize*.45,preferences.japaneseSpacingPx)));
    root.setProperty('--megulit-gal-cn-spacing',scaled(Math.max(-preferences.translationSize*.45,preferences.chineseSpacingPx)));
    root.setProperty('--megulit-jp-outline',appearance.outlineFor(preferences.japaneseOutline&&String(preferences.japaneseOutlineColor||'').toLowerCase()!==String(preferences.textColor||'').toLowerCase(),
     preferences.japaneseOutlineColor,preferences.japaneseOutlineWidth*gameScale,window.devicePixelRatio));
    root.setProperty('--megulit-cn-outline',appearance.outlineFor(preferences.chineseOutline,preferences.chineseOutlineColor,preferences.chineseOutlineWidth*gameScale,
     window.devicePixelRatio));
    root.setProperty('--megulit-ruby-outline',appearance.outlineFor(preferences.rubyOutline,preferences.rubyOutlineColor,preferences.rubyOutlineWidth*gameScale,window.devicePixelRatio));
     root.setProperty('--megulit-ruby-stroke-color',preferences.rubyOutlineColor);
    // The stroke is centred on the glyph edge and drawn under the fill, so half of it shows. An outline thinner than
    // one screen pixel covers each edge pixel by a different fraction and looks ragged; draw an even one-pixel ring
    // instead and make it as much fainter as it is thinner.
    const stroke=(name,on,width,color)=>{const dpr=Math.max(.5,Number(window.devicePixelRatio)||1),visible=on?width*gameScale:0,pixel=1/dpr;
     const safe=/^#[0-9a-f]{6}$/i.test(color)?color:'#ffffff',thin=visible>0&&visible<pixel;
     root.setProperty('--megulit-'+name+'-stroke',(thin?pixel*2:visible*2)+'px');
     root.setProperty('--megulit-'+name+'-stroke-color',thin?safe+Math.round(Math.max(.2,visible/pixel)*255).toString(16).padStart(2,'0'):safe);
     /* 2026-12-19 (owner, 素晴らしき日々: the readings' outline was faint while the line typed and turned much heavier once it had): the
        game's own edge colour (megulit-line-edge, measured from the drawn line) replaced this colour and its fading with it, so a
        thin outline lost its fade the moment the line was measured. The fading is kept apart and goes with any colour. */
     root.setProperty('--megulit-'+name+'-stroke-alpha',thin?Math.round(Math.max(.2,visible/pixel)*100)+'%':'100%');};
    /* 2026-11-19 (user, 素晴らしき日々: "汉字描边啥情况，为啥一下这么丑一下又正常了"): a dark text colour drawn with a dark outline is a blot, and a profile saved before the outline followed the measured colour still holds that pair (black on black). Whatever the source of the two colours, dark text gets a white outline; every other pair is drawn as set. */
    const luma=c=>{const m=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c||'');return m?(.2126*parseInt(m[1],16)+.7152*parseInt(m[2],16)+.0722*parseInt(m[3],16))/255:null;},fillDark=preferences.textGradient!==true&&luma(preferences.textColor)!==null&&luma(preferences.textColor)<.35,readable=color=>fillDark&&(luma(color)===null?false:luma(color)<.35)?'#ffffff':color;
    stroke('jp',preferences.japaneseOutline,preferences.japaneseOutlineWidth,readable(preferences.japaneseOutlineColor));
    stroke('cn',preferences.chineseOutline,preferences.chineseOutlineWidth,readable(preferences.chineseOutlineColor));
    stroke('ruby',preferences.rubyOutline,preferences.rubyOutlineWidth,readable(preferences.rubyOutlineColor));
    document.body.classList.toggle('megulit-english-style',preferences.englishEnabled);
    root.setProperty('--megulit-en-font',appearance.englishFonts[preferences.englishFont]);
    root.setProperty('--megulit-en-size',scaled(preferences.englishSize));
    root.setProperty('--megulit-en-spacing',scaled(preferences.englishSpacingPx));
    root.setProperty('--megulit-en-weight',preferences.englishBold?'700':'400');
    root.setProperty('--megulit-en-stroke',preferences.englishOutline?scaled(preferences.englishOutlineWidth):'0px');
    root.setProperty('--megulit-en-stroke-color',preferences.englishOutlineColor);
    root.setProperty('--megulit-jp-weight', preferences.japaneseBold?'700':'400');
    root.setProperty('--megulit-cn-weight', preferences.chineseBold?'700':'400');
    for (const key of Object.keys(appearance.layerRanges || {})) {
      if (key.endsWith('Opacity')) root.setProperty('--mg-'+key, String(preferences[key]));
    }
    root.setProperty('--mg-translation-blur', preferences.translationBlurRadius+'px');
    /* Immersive mode (#79): the translation stays blurred until the pointer is over it */
    /* E416 (user 2026-11-11: every display mode). Translations are blurred wherever MeguLit draws them (dialogue, full page, choices); the rule is !important and more specific than the outline filter that overrode it. Overlays let clicks through (pointer-events:none), so :hover never fires there: the pointer position decides, from mousemove on the document. When the game itself draws the translation, hook-native stops that while blur is on, since the game's pixels cannot be blurred. */if(!document.getElementById('megulit-translation-blur-style')){
     const st=document.createElement('style');st.id='megulit-translation-blur-style';
     // LOG rows receive real hover events; never measure a long history on mousemove.
     const T=['.megulit-cn-output','.megulit-choice-cn','.megulit-page-tr:not(.megulit-legacy-blur *)'],
     targets=[...T,'.megulit-backlog .megulit-log-tr:not([data-missing],.megulit-legacy-blur *)'],
     selectors=targets.flatMap(t=>['html.megulit-translation-blur body '+t,'html.megulit-translation-blur body.megulit-gal-bound '+t]),
     on=selectors.join(','),shown=selectors.flatMap(s=>[s+'.megulit-reveal',s+':hover']).join(',');
     /* 2026-12-06 (owner, WHITE ALBUM2 recording: 「译文那边有的时候还会突然闪一下一个长方形黑框」): blurred, the dark outline (and the choice translation's dark glow) spread
        into a grey-black slab under the Japanese, shown each time a line came or the pointer left it. While blurred only the light fill is drawn; the outline comes back with the reveal. */
     const veiled=selectors.map(s=>s+':not(.megulit-reveal):not(:hover)').flatMap(s=>[s,s+' *']).join(',');
     st.textContent=on+'{filter:blur(var(--mg-translation-blur))!important;transition:filter .18s ease!important}'+veiled+'{-webkit-text-stroke-color:transparent!important;text-shadow:none!important}'+shown+'{filter:var(--megulit-gal-cn-filter,none)!important}';
     document.head.append(st);
     let readingSent=0;/* #134 (user: reading a word card's context explanation, a long one, the embedded subtitles vanished): while a look-up card or the selection card is open the reader is reading, wherever the pointer is; without this the marker rule hid the layer 8 s after the game's wait marker went out of sight */(window.__megulitReaderIntervals?.set||setInterval)(()=>{
     if(document.hidden||!document.body.classList.contains('megulit-gal-bound')||Date.now()-readingSent<1200)return;for(const n of document.querySelectorAll('.megulit-selection-card,.tooltip-entries')){
     const r=n.getBoundingClientRect();if(r.width>0&&r.height>0&&getComputedStyle(n).visibility!=='hidden'){readingSent=Date.now();try{window.__megulitTranslateRequest(JSON.stringify({
     type:'readerReading'}));}catch{}break;}}},1000);/* 2026-12-12 a blurred translation held open for 0.6 s counts once per line as a reveal (services/xp.cjs, capped a day) */const xpSeen=new Set(),xpRevealSoon=n=>{const key=(n.textContent||'').trim();if(!key||xpSeen.has(key))return;setTimeout(()=>{if(!n.isConnected||!n.classList.contains('megulit-reveal')||(n.textContent||'').trim()!==key||xpSeen.has(key))return;xpSeen.add(key);if(xpSeen.size>200)xpSeen.delete(xpSeen.values().next().value);try{window.__megulitTranslateRequest(JSON.stringify({type:'xpReveal'}));}catch{}},600);};document.addEventListener('mousemove',e=>{/* Issue 127: the pointer on MeguLit's own text keeps the layer up (core/immersion.cjs reading) */{
     const now=Date.now();if(now-readingSent>800&&document.body.classList.contains('megulit-gal-bound')){for(const n of document.querySelectorAll('.sentence-text,'+T.join(','))){
     const r=n.getBoundingClientRect();if(r.width>0&&e.clientX>=r.left-6&&e.clientX<=r.right+6&&e.clientY>=r.top-6&&e.clientY<=r.bottom+6){readingSent=now;try{window.__megulitTranslateRequest(JSON.stringify({
     type:'readerReading'}));}catch{}break;}}}}if(!document.documentElement.classList.contains('megulit-translation-blur'))return;for(const n of document.querySelectorAll(T.join(','))){
     const r=n.getBoundingClientRect(),inside=r.width>0&&e.clientX>=r.left-6&&e.clientX<=r.right+6&&e.clientY>=r.top-6&&e.clientY<=r.bottom+6;const was=n.classList.contains('megulit-reveal');n.classList.toggle('megulit-reveal',
     inside);if(inside&&!was)xpRevealSoon(n);}},{passive:true});
     /* 2026-12-18 (player, 魔法少女ノ魔女裁判 recording: the translation stayed sharp after the pointer had gone, 「鼠标移到最上面才能恢复模糊」). The
        reader window only takes the pointer over MeguLit's own text and panels (its window region); leaving onto the game sends no mousemove,
        so the reveal of the last move stayed until the pointer came back over some MeguLit area (the top bar). Leaving the window ends it. */
     document.addEventListener('pointerout',e=>{if(e.relatedTarget)return;for(const n of document.querySelectorAll(T.join(',')))n.classList.remove('megulit-reveal');},true);}
    document.body.classList.toggle('megulit-legacy-blur',!bridge.studyLine && preferences.legacyTranslationBlur);
    document.documentElement.classList.toggle('megulit-translation-blur',preferences.translationBlur===true && preferences.translationBlurRadius>0 && window.__megulitReaderHost?.kind!=='video'/* 影视有自己的「先藏译文」 */);
    const translated=document.querySelector('.megulit-cn-output');if(translated){translated.style.setProperty('font-weight',preferences.chineseBold?'700':'400','important');
     translated.style.setProperty('font-synthesis','weight','important');}
    root.setProperty('--megulit-gal-color', preferences.textColor);root.setProperty('--megulit-gal-read-color', preferences.readTextColor||preferences.textColor);
    gradientOutline('jp',preferences.japaneseOutline,preferences.japaneseOutlineWidth*gameScale,preferences.japaneseOutlineColor);
    gradientOutline('cn',preferences.chineseOutline,preferences.chineseOutlineWidth*gameScale,preferences.chineseOutlineColor);
    const unreadPaint=appearance.paintFor(preferences),readPaint=appearance.paintFor(preferences,true);
    for(const [key,value]of Object.entries(appearance.paintVariables(unreadPaint,preferences.shadow)))root.setProperty(key,value);
    for(const [key,value]of Object.entries(appearance.paintVariables(readPaint,preferences.shadow)))root.setProperty(key.replace('--megulit-gal-','--megulit-gal-read-'),value);
    root.setProperty('--megulit-gal-gradient',unreadPaint.gradient);root.setProperty('--megulit-gal-fill',unreadPaint.fill);
    root.setProperty('--megulit-gal-read-gradient',readPaint.gradient);root.setProperty('--megulit-gal-read-fill',readPaint.fill);
    root.setProperty('--megulit-gal-shadow', appearance.shadowFor(preferences.textColor, preferences.shadow));
    root.setProperty('--megulit-gal-jp-font',appearance.japaneseFonts[preferences.japaneseFont]||(/^engine:/.test(preferences.japaneseFont||'')?(/ゴシック|gothic|sans|meiryo|メイリオ/i.test(preferences.japaneseFont)?engineFace(preferences.japaneseFont.slice(7))+',"MS Gothic","ＭＳ ゴシック",sans-serif':engineFace(preferences.japaneseFont.slice(7))+',"MS Mincho","ＭＳ 明朝",serif'):appearance.japaneseFonts[appearance.defaults.japaneseFont]));
    /* 2026-12-24 MS Gothic and MS Mincho carry a hand-made bitmap for every size up to 22 px, one pixel wide; the browser takes it, the games
       draw the outlines. A skew of a thousandth (half a pixel over a whole screen) is enough for the browser to draw the outlines too;
       from 23 px on it changes nothing */
    root.setProperty('--megulit-gal-jp-outlines',/"(?:MS|ＭＳ)[ 　]/.test(root.getPropertyValue('--megulit-gal-jp-font'))?'matrix(1,0,.001,1,0,0)':'none');bridge.letterFont?.();
    /* a character that fades in is painted on its own, without the skew: it came in as the thin bitmap and turned bold when the fade ended (the cloud
       pictures of CHAOS;HEAD (混沌之脑)). In these fonts a character is there at once, as the game shows it */
    root.setProperty('--megulit-reveal-fade',/^\s*"(?:MS|ＭＳ)[ 　]/.test(root.getPropertyValue('--megulit-gal-jp-font'))?'0s':'70ms');
    root.setProperty('--megulit-gal-cn-font',appearance.chineseFonts[preferences.chineseFont]);
    root.setProperty('--megulit-ruby-font',appearance.japaneseFonts[preferences.rubyFont]|| (preferences.rubyFont==='round'?'Meiryo,\"Yu Gothic UI\",sans-serif':preferences.rubyFont==='inherit'?appearance.japaneseFonts[preferences.japaneseFont]:appearance.japaneseFonts[preferences.rubyFont==='mincho'?'originalMincho':'originalGothic']));
    document.body.classList.toggle('megulit-user-wide', preferences.widthSource === 'user'); if (preferences.widthSource === 'user') bridge.softBreaks?.();
    document.body.classList.toggle('megulit-game-style', preferences.interfaceMode==='translation' && preferences.style !== 'custom');
    bridge.plainOutline?.();if(document.querySelector('.sentence-text [data-inline-color]'))bridge.lineColorRepaint?.();
    document.body.classList.toggle('megulit-gal-ja-only', preferences.interfaceMode==='translation' && display === 'japanese');
    /* E285 (user: English counterparts, and a way to show nothing while the game draws the translation itself) */
    document.body.classList.toggle('megulit-gal-zh-only', preferences.interfaceMode==='translation' && (display === 'chinese' || display === 'english'));
    document.body.classList.toggle('megulit-choice-look', preferences.choiceTextToGame === false); /* an option's words are looked up (interaction.js, choice-overlay.js, text-place.js) */
    document.body.classList.toggle('megulit-gal-none', preferences.interfaceMode==='translation' && display === 'none');
    bridge.quietTranslation = preferences.style !== 'custom';
    bridge.setTranslationVisible(display !== 'japanese' && display !== 'none');
    bridge.cardinalPair?.refresh();
    document.body.classList.toggle('megulit-gal-bound', bound);
    /* on the root too, for the one rule that is about it: a :has() on html or body styles every character again whenever one comes or goes */
    document.documentElement.toggleAttribute('data-gal-bound', bound);
    bridge.islandPage?.refresh();
    markReader();
    alignText();
    bridge.applyTransparency?.();
    bridge.subtitleLook?.();updateRuby();bridge.islandPage?.refresh();
  }
  // Interface for automatic/manual game-style measurement. The sampler reports supported measured values and
  // calls this to apply them. Every field is optional; units follow game-style.js: x / y in percent of the game
  // client, japaneseSize and japaneseSpacingPx in px of a 1280-wide game, lineHeight as a signed adjustment from the 1.95 em baseline,
  // colours as #rrggbb. The text colour in use becomes the "restore previous colour" entry, and the result is saved
  // like the menu's save button. Returns the settings that changed.
  bridge.applyGameStyle = (style = {}) => {
    const map = { textColor:'textColor',textGradient:'textGradient',textGradientTop:'textGradientTop',textGradientBottom:'textGradientBottom',readTextColor:'readTextColor',
     readTextGradient:'readTextGradient',readTextGradientTop:'readTextGradientTop',readTextGradientBottom:'readTextGradientBottom', outlineColor:'japaneseOutlineColor',
     x:'x', y:'y', japaneseSize:'japaneseSize', japaneseSpacingPx:'japaneseSpacingPx', lineHeight:'lineHeight', width:'width', height:'height', paddingX:'paddingX',
     paddingY:'paddingY', autoScale:'autoScale', japaneseFont:'japaneseFont', japaneseBold:'japaneseBold', japaneseOutline:'japaneseOutline', japaneseOutlineWidth:'japaneseOutlineWidth',
     translationSize:'translationSize', chineseSpacingPx:'chineseSpacingPx' };
    const next = { ...preferences };
    for (const [from,to] of Object.entries(map)) if (style[from] !== undefined && style[from] !== null) next[to] = style[from];
    if (style.outlineColor) next.japaneseOutline = true;
    if(Number.isFinite(style.lineHeight)){next.lineHeight=style.lineHeight-1.95;next.lineHeightMode='pitch';}
    const cleaned = appearance.clean(next), changed = {};
    for (const key of Object.values(map).concat('japaneseOutline','lineHeightMode')) if (cleaned[key] !== preferences[key]) changed[key] = cleaned[key];
    if (changed.textColor) try { localStorage.setItem('megulit-previous-text-color', preferences.textColor); } catch {}
    if(commitSynchronizedStyle)commitSynchronizedStyle(changed);syncOpenForm(changed);
    preferences = cleaned; localStorage.setItem('megulit-gal-settings', JSON.stringify({...preferences,translationPrompt:undefined,anchorDX:undefined,anchorDY:undefined})); send({ type:'galConfigure',
     settings:preferences }); apply();
    return changed;
  };
  // Settings saved for one game (style sync profile) applied as they are, then saved like the menu's save button.
  // Values applied from outside the menu (style sync, saved game style) also go into an open menu's fields and its
  // saved snapshot; otherwise the next preview would rebuild settings from the stale fields (the synced colour turned
  // back to black as soon as the outline was touched) and Cancel would undo the sync.
  let syncingForm=false,colourTouched=false;
  const syncOpenForm = values => { const dialog = document.querySelector('.megulit-cn-dialog[open]'); if (!dialog) return;
    if('colorSource' in values)colourTouched=false;syncingForm=true;try{for (const [key, value] of Object.entries(values)) {
     // The same two controls edit either the box position or the offset from the game glyph.
     // A calibration can update both pairs while the menu is open. Only display the pair the form will read.
     if (key === 'lineHeight') continue; // The line spacing slider follows the applied preferences.
     const name = key === 'translationSize' ? 'ChineseSize' : key[0].toUpperCase()+key.slice(1);
     const field = ['x','y','anchorDX','anchorDY'].includes(key) ? dialog.querySelector('[data-position-pref="'+key+'"]') : dialog.querySelector('[name="gal'+name+'"]');
     if (!field) continue; if (field.type === 'checkbox') field.checked = !!value; else field.value = key==='readTextColor'&&!value?preferences.textColor:key==='japaneseFont'&&preferences.japaneseFontSource!=='user'&&field.querySelector?.('option[value="@game"]')?'@game':value;
     field.dispatchEvent(new Event('input', { bubbles:true })); }}finally{syncingForm=false;} };
  // Interface mode and window binding are runtime state owned by the launcher: a saved profile, import or form snapshot
  // carrying stale values (interfaceMode normal, bindEnabled false) dropped game style, so colours and embedding stopped.
  const styleOnly = values => { const { interfaceMode, bindEnabled, gameProcess, ...rest } = values || {}; return rest; };
  bridge.applyGalPreferences = (values = {}, options = {}) => { values = styleOnly(values);
    preferences = appearance.clean({ ...preferences, ...values }); const applied = {
   }; for (const key of Object.keys(values)) if (preferences[key] !== undefined) applied[key] = preferences[key]; if (!options.preview&&commitSynchronizedStyle) commitSynchronizedStyle(applied);
   syncOpenForm(applied); if(!options.preview)localStorage.setItem('megulit-gal-settings', JSON.stringify({...preferences,translationPrompt:undefined,anchorDX:undefined,anchorDY:undefined})); if(options.preview)send({
   type:'galPreview',settings:preferences});else if(options.persist!==false)send({ type:'galConfigure', settings:preferences }); apply(); return { ...preferences };
   };
  // Measure the current pair in CSS pixels, then convert the correction to the game's gap units.
  bridge.calibratedTranslationGap = () => {
    if(document.body.classList.contains('megulit-original-shown')||document.body.classList.contains('megulit-style-probing'))return null;
    const source=[...document.querySelectorAll('.sentence-text')].reverse().find(n=>n.getBoundingClientRect().height>0);
    const pair=source?.closest('.megulit-island-pair,.sentence-window');
    const translation=pair?.querySelector('.megulit-cn-output');
    if(!source?.textContent.trim()||!translation?.textContent.trim()||!translation.getBoundingClientRect().height||!(gameScale>0))return null;
    const range=document.createRange();range.selectNodeContents(translation);
    const translated=range.getBoundingClientRect();
    range.selectNodeContents(source);const original=range.getBoundingClientRect();
    if(!translated.height||!original.height)return null;
    return Math.max(-28,Math.min(40,Math.round(preferences.gap+(original.bottom+2-translated.top)/gameScale)));
  };
  bridge.galPreferences = () => bridge.studyLine ? {...preferences,display:'bilingual',translationInline:false} : {...preferences};
  /* 2026-11-12 values the engine told us (its own font): applied and kept like a choice in the menu */
  bridge.enginePreferences=m=>{try{if(m&&m.values&&typeof m.values==='object')bridge.applyGalPreferences(m.values,{persist:true});}catch{}};
  /* the prompt for the bound game. 2026-11-29 one the host sends while the open Alt+T form holds typing in the prompt box that is not
     saved yet (the background draft from the game profile, core/game-prompt.cjs) does not replace that typing: the user's save decides.
     A pending offer for another game goes. */
  const composingPrompts=new WeakSet();
  bridge.workTranslationPrompt=(key,prompt)=>{const sameGame=key===bridge.workPromptKey;bridge.workPromptKey=key;
   if(bridge.promptOffer&&bridge.promptOffer.key!==key)bridge.promptOffer=null;bridge.renderPromptOffer?.();
   const box=document.querySelector('.megulit-cn-dialog[open] [name=galTranslationPrompt]');
   /* unsaved: the box differs from the last prompt the host sent (the form's live preview copies typing into preferences) */
   const sent=bridge.workPromptSent;bridge.workPromptSent=String(prompt||'');
   if(sameGame&&box&&(composingPrompts.has(box)||(sent!==undefined&&box.value.trim()!==sent.trim())))return;
   bridge.applyGalPreferences({translationPrompt:prompt},{persist:false});};
  /* an offer of lines from the game profile (services/reader.cjs applyGamePrompt), shown by the card in the Alt+T prompt section */
  bridge.workPromptSuggestion=m=>{const lines=Array.isArray(m?.lines)?m.lines.filter(x=>typeof x==='string'&&x.trim()).slice(0,200):[];
   bridge.promptOffer=lines.length&&m.key?{key:String(m.key),lines}:null;bridge.renderPromptOffer?.();};
  bridge.workPromptSaveFailed=()=>{const hint=document.querySelector('[name=galTranslationPrompt]')?.parentElement.querySelector('small');if(hint)hint.textContent=({
   zh:'提示词保存失败，请重试',ja:'追加指示を保存できませんでした',en:'Could not save the prompt. Try again'})[document.documentElement.lang.slice(0,2)];};
  /* Only report a live edit. Only windowed games lend native IME focus. The bridge
     relays keys when a fullscreen game or Windows keeps the game in front. */
  { const field=el=>!!el&&!el.disabled&&!el.readOnly&&(el.isContentEditable||el.tagName==='TEXTAREA'||
     el.tagName==='INPUT'&&['text','search','url','email','tel','password','number'].includes(el.type));
    /* the field with the caret is watched: hidden (its tab, the layer) or removed, it lets go of the caret. A panel that closes (Alt+T again,
       Esc, ×) ends the typing in it: a caret left behind must never keep the game's Enter, Space and arrows (review #2146). The bridge ends
       it on its own side as well (menu closed, layer hidden, the game pressed) and says so (typingEnded). */
    let typing=false,watched=null,notice=null;
    const shown=el=>el.isConnected&&el.checkVisibility({visibilityProperty:true});
    const watch=new ResizeObserver(()=>{if(watched&&!shown(watched))end();});
    const follow=el=>{if(el===watched)return;watch.disconnect();watched=el;
      if(el){watch.observe(el);if(notice)el.after(notice);}
      else{notice?.remove();notice=null;}};
    bridge.typingExclusive=()=>{
      if(!typing||!watched||!shown(watched)||!field(document.activeElement))return;
      notice??=document.createElement('span');
      notice.dataset.noI18n='';notice.dataset.exclusiveIme='';notice.setAttribute('role','status');
      notice.style.cssText='display:block;grid-column:1/-1;font-size:13px;line-height:1.5;white-space:normal;pointer-events:none';
      const copy={
        zh:'全屏下无法使用输入法，可粘贴，或切换到窗口模式',
        en:'IME input is unavailable in fullscreen. Paste text or switch to windowed mode.',
        ja:'フルスクリーンでは IME を使用できません。テキストを貼り付けるか、ウィンドウモードに切り替えてください'};
      notice.textContent=copy[document.documentElement.lang.slice(0,2)]||copy.en;
      watched.after(notice);
    };
    const tell=()=>{const el=document.activeElement,now=field(el)&&shown(el);follow(now?el:null);if(now!==typing){typing=now;send({type:'galTyping',active:now});}};
    const end=()=>{const el=document.activeElement;follow(null);if(field(el))el.blur();if(typing){typing=false;send({type:'galTyping',active:false});}};
    // A dialog opening can briefly focus its first control before focusing the panel itself.
    const changed=()=>setTimeout(tell);
    document.addEventListener('focusin',changed,true);document.addEventListener('focusout',changed,true);
    document.addEventListener('close',e=>{if(typing&&(e.target?.contains?.(document.activeElement)||e.target?.matches?.('.megulit-cn-dialog')))end();},true);
    bridge.typingEnded=()=>{typing=false;follow(null);if(field(document.activeElement))document.activeElement.blur();}; }
  // Live position tracking (text-position.js): moves the text box for the current line without saving each move.
  bridge.galLayoutInfo = () => layoutInfo ? { ...layoutInfo } : null;
  /* 2026-12-06 (QQ: 「我好像没有找到修改位置，然后可以搞个快捷键恢复跟随原位置」) the 回到原文位置 key (hotkeys 'follow', held while the bound
     game is in front) does what the calibration tab's buttons do: a line on the game's own places drops the offset it was dragged by
     and saves that with the game (回到游戏原字位置); the reader's own box measures the game's text place again (同步位置,
     game-style-sync-ui.js). A dragged place stays until then: it is saved with the game like any position the user set. */
  bridge.followGamePosition = () => {
    if (bridge.textPlaceAnchorActive?.() !== true) { bridge.gameStyleResync?.('position'); return; }
    if (bridge.gameStyleCommitReady?.() === false) return;
    preferences = appearance.clean({ ...preferences, anchorDX: 0, anchorDY: 0 });
    send({ type: 'galConfigure', settings: preferences }); bridge.saveGameProfileFromMenu?.(preferences); apply();
  };
  bridge.previewGalPosition = values => { preferences = appearance.clean({ ...preferences, ...styleOnly(values) }); send({ type:'galPreview', settings:preferences });
   apply(); };
  bridge.restoreGalSettings = (saved, options = {}) => {
   // Closing a preview restores the host's font, box and hook route. The current mode and binding came from galStatus.
   if (options.appearanceOnly) saved = styleOnly(saved);
   const restored={}; for (const key of Object.keys(defaults)) if (saved?.[key] !== undefined) preferences[key] = restored[key] = saved[key]; /* host state (hook route) changed while the Alt+T menu is open: the menu's snapshot follows, or closing it reverts the host */commitSynchronizedStyle?.(restored); localStorage.setItem('megulit-gal-settings',
   JSON.stringify({...preferences,translationPrompt:undefined})); apply(); };
  /* Alt+M (services/bind-hotkey.cjs): 「已绑定：<窗口标题>」 or why the window in front was not bound, as a short hint on the reader layer */
  bridge.bindHotkeyResult = message => { bridge.galPickState?.(false); document.querySelector('.megulit-bind-hint')?.remove(); const text=String(message?.message||''); if(!text)return;
   const tip=document.createElement('div'); tip.className='megulit-bind-hint'; tip.dataset.noI18n=''; tip.dataset.ok=String(message.ok===true); tip.setAttribute('role','status'); tip.textContent=text;
   tip.style.cssText='position:fixed;left:var(--megulit-screen-cx,50%);top:calc(var(--megulit-screen-top,0px) + var(--megulit-screen-height,100vh) * .09);transform:translateX(-50%);z-index:2147483000;max-width:min(560px,calc(var(--megulit-screen-width,100vw) * .86));padding:10px 18px;border-radius:12px;background:rgba(18,12,14,.92);color:#f3e6da;font:500 14px/1.6 "Microsoft YaHei",sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.45);pointer-events:none;transition:opacity .3s;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
   document.body.append(tip); setTimeout(()=>{tip.style.opacity='0';setTimeout(()=>tip.remove(),350);},message.ok===true?2600:4500); };

  /* The learning gave up on this game (core/layout-learn.cjs hint): the lines after it are the game's own and the reader's window is hidden with
     them (host-surface.css megulit-game-draws), a notice in it was on nobody's screen. So it stands on its own over the game's picture, away from
     the dialogue, stays while lines come, passes clicks on, and goes by itself. */
  const layoutNotice = text => { document.querySelector('.megulit-hook-notice[data-for=layout]')?.remove();
   const n=document.createElement('div'); n.className='megulit-hook-notice'; n.dataset.for='layout'; n.setAttribute('role','status'); n.textContent=text;
   n.style.cssText='position:fixed;left:var(--megulit-screen-cx,50%);top:calc(var(--megulit-screen-top,0px) + var(--megulit-screen-height,100vh) * .09);transform:translateX(-50%);z-index:2147483000;box-sizing:border-box;width:max-content;max-width:min(560px,calc(var(--megulit-screen-width,100vw) * .86));padding:10px 18px;border-radius:12px;background:rgba(18,12,14,.92);color:#f3e6da;font:500 14px/1.6 "Microsoft YaHei",sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.45);pointer-events:none;transition:opacity .3s';
   document.body.append(n); setTimeout(()=>{n.style.opacity='0';setTimeout(()=>n.remove(),350);},12000); };
  bridge.galStatus = message => {
    if ('hookSource' in message || message.type==='gameClosed' || message.hookActive===false) {
      const before = bridge.studyLine?.languages.join();
      bridge.studyLine = message.studyLine || null;
      if (before !== bridge.studyLine?.languages.join()) {
        studyHint = '';
        apply();
      }
      const line = bridge.studyLine;
      const state = line?.state === 'ready' ? line.assist?.state : line?.state;
      if ((state === 'unverified' || state === 'failed') && studyHint !== state) {
        studyHint = state;
        const lang = (document.documentElement.lang||'zh').slice(0,2);
        const hints = {
          zh:'这句尚未配对。可在启动选项查找剧本，或按翻译设置补全',
          en:'No match for this line yet. Find the script or set up translation in Launch options.',
          ja:'この台詞の対訳は未確認です。起動オプションでシナリオの検索や翻訳の設定ができます'
        };
        bridge.bindHotkeyResult({ok:true,message:hints[lang]||hints.zh});
      }
    }
    if (typeof message.hookSourcePreview === 'boolean') bridge.setHookSourcePreview?.(message.hookSourcePreview);
    if ('hookSource' in message || message.type==='gameClosed') {
      const page=!!message.hookSource && ['saya-page-ocr','saya-script-read'].includes(message.hookSourceEngine);
      document.body.classList.toggle('megulit-saya-page',page);
      if(page)placeLayers();
    }
    bridge.cardinalPair?.source(message);
    if(message?.type==='modeRequest'){if(window.__megulitMode?.requestToggle)window.__megulitMode.requestToggle();else send({type:'galToggleMode'});return;}
    if(message?.type==='regionApplied'){window.dispatchEvent(new CustomEvent('megulit-region-applied',{detail:message}));return;}
    if(typeof message.regionAck==='boolean')bridge.regionAck=message.regionAck;
    if(message?.type==='lineTokens'){if(typeof message.text==='string')bridge.lineTokens(message.text,message.tokens);return;}
    if(message?.type==='regionShown'){window.dispatchEvent(new CustomEvent('megulit-region-shown',{detail:message}));return;}
    if(typeof message.hookActive==='boolean'){bridge.hookActive=message.hookActive;if(!message.hookActive){bridge.hookSourceText='';lineRuby={};lineReadings=[];}}
    if(typeof message.hookSource==='string'){bridge.hookSourceText=message.hookSource;bridge.hookSpeaker=typeof message.hookSpeaker==='string'?message.hookSpeaker:'';
     lineReadings=message.hookSourceReadings||[];
     lineRuby=Object.fromEntries((Array.isArray(message.hookSourceRuby)?message.hookSourceRuby:[]).filter(pair=>Array.isArray(pair)&&pair.length>=2));
     if(lineReadings.length||Object.keys(lineRuby).length){pastRuby.set(rubyText(message.hookSource),{ruby:lineRuby,readings:lineReadings});if(pastRuby.size>64)pastRuby.delete(pastRuby.keys().next().value);}
     }
    /* a name the game drew just after its line (core noteAuxName): the current line's speaker, and its log row */
    else if(message.hookSpeakerLate&&typeof message.hookSpeaker==='string'&&message.hookSpeaker){bridge.hookSpeaker=message.hookSpeaker;bridge.onLateSpeaker?.(message.hookSpeaker);}
    if(message.hookRubyDict&&typeof message.hookRubyDict==='object')bridge.gameRuby=message.hookRubyDict;
    /* Borrowed-code (Chinese patch) text was dropped: say why in the sentence window; the next real line clears it. */
    if(message.hookNotice&&message.hookNoticeFor==='layout')layoutNotice(message.hookNotice);
    else if(message.hookNotice){let n=document.querySelector('.megulit-hook-notice');const host=document.querySelector('.sentence-window');if(host&&!n){n=document.createElement('div');
     n.className='megulit-hook-notice';n.setAttribute('role','status');n.style.cssText='font:13px/1.6 Meiryo,"Microsoft YaHei",sans-serif;color:#ffd9a8;background:rgba(40,20,10,.72);border:1px solid rgba(255,190,120,.35);border-radius:8px;padding:6px 10px;margin-top:8px;pointer-events:none;text-shadow:none;-webkit-text-stroke:0;';
     host.appendChild(n);}if(n)n.textContent=message.hookNotice;}
    if(typeof message.hookSource==='string'&&message.hookSource)document.querySelector('.megulit-hook-notice:not([data-for=layout])')?.remove();
    if(message.type==='gameClosed')document.querySelector('.megulit-hook-notice[data-for=layout]')?.remove();
    /* E285: the translation tab says when the imported script supplies the translations (the engine still covers the rest). */
    if(typeof message.scriptSource==='boolean'){document.body.classList.toggle('megulit-script-source',message.scriptSource);if(!document.getElementById('megulit-script-source-style')){
     const st=document.createElement('style');st.id='megulit-script-source-style';st.textContent='.megulit-script-toggle{display:none!important}body.megulit-script-source .megulit-script-toggle{display:flex!important}.megulit-script-hint{display:none;margin:0 0 8px;padding:8px 10px;border-radius:8px;background:rgba(92,184,120,.1);color:#bfe8c8;font-size:12px;line-height:1.5}body.megulit-script-source .megulit-script-hint{display:block}';
     document.head.append(st);}}
    if(message.hookMessage)bridge.hookMessage=message.hookMessage;if(message.waitMarkerMessage){bridge.waitMarkerMessage=message.waitMarkerMessage;if(dialogFields?.waitMarkerState)dialogFields.waitMarkerState.textContent=message.waitMarkerMessage;
     }
    if(message.hookThreads)bridge.hookThreads=message.hookThreads;
    if(dialogFields?.hookState&&message.hookMessage)dialogFields.hookState.textContent=(message.hookPermissionNotice||message.hookBlockedNotice)?.[document.documentElement.lang?.slice(0,2)]||message.hookMessage;
    if(dialogFields?.hookThreads&&message.hookThreads){const select=dialogFields.hookThreads,previous=select.value;select.replaceChildren(new Option('选择对话文本流',''));
     for(const item of message.hookThreads)select.add(new Option(item.name+/* glyph hide: 仅读取 -> trying while the DLL has not hidden a draw yet -> 隐藏原文 once it did */(item.hideOnly?' [隐藏原文]':item.embeddable?' [可清空]':item.hideTrying?' [仅读取 · 尝试隐藏原文]':' [仅读取]')+' · '+(item.sample||'推进一句以查看内容'),item.id));select.value=message.hookThreads.find(t=>t.selected)?.id||previous;
     }
    if(['normal','translation'].includes(message.interfaceMode)){
      preferences.interfaceMode=message.interfaceMode;
      localStorage.setItem('megulit-gal-settings',JSON.stringify(preferences));
      window.__megulitMode?.set(message.interfaceMode,message.type==='interfaceMode');
    }
    if(message.type==='gameClosed')window.__megulitMode?.gameClosed?.();
    /* Text architecture ②: while the capture compositor draws the current line in the game picture, the window's own line hides (never doubled) */
    if(typeof message.compositorDrawing==='boolean')document.body.classList.toggle('megulit-composited',message.compositorDrawing);
    if (typeof message.coverEnabled === 'boolean') document.body.classList.toggle('megulit-cover-hidden',!message.coverEnabled);
    /* Issue 127 (user): Alt+H hides MeguLit's layer, but the game drew the current line blank, so its original only comes back with the next line. Say so, and where to show only the original or only the translation instead. */
    if (typeof message.coverEnabled === 'boolean') { const was=document.body.dataset.megulitCover; document.body.dataset.megulitCover=String(message.coverEnabled);
     document.querySelector('.megulit-cover-hint')?.remove(); if (!message.coverEnabled && was!=='false') { const lang=(window.__megulitI18n?.get?.()||document.documentElement.lang||'zh').slice(0,
     2), words={zh:['已隐藏 MeguLit 字幕','这一句游戏已经画成空白，原文要从下一句起才由游戏显示。只想看原文或只看译文：按 Alt+T，在「显示内容」里切换。'],en:['MeguLit subtitles hidden','The game already drew this line blank: its original shows again from the next line. To see only the original or only the translation, press Alt+T and change “Show”.'],
     ja:['MeguLit の字幕を隠しました','この行はゲーム側で空白として描画済みのため、原文は次の行から表示されます。原文だけ・訳文だけにしたいときは Alt+T の「表示内容」で切り替えてください。']}[lang]||null; const w=words||['已隐藏 MeguLit 字幕','这一句游戏已经画成空白，原文要从下一句起才由游戏显示。只想看原文或只看译文：按 Alt+T，在「显示内容」里切换。'];
     const tip=document.createElement('div'); tip.className='megulit-cover-hint'; tip.dataset.noI18n=''; tip.setAttribute('role','status'); tip.style.cssText='position:fixed;left:var(--megulit-screen-cx,50%);bottom:calc(var(--megulit-screen-bottom,0px) + var(--megulit-screen-height,100vh) * .09);transform:translateX(-50%);z-index:2147483000;max-width:min(560px,calc(var(--megulit-screen-width,100vw) * .86));padding:12px 18px;border-radius:12px;background:rgba(18,12,14,.92);color:#f3e6da;font:400 13.5px/1.65 "Microsoft YaHei",sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.45);pointer-events:none;transition:opacity .3s';
     const b=document.createElement('b'); b.textContent=w[0]; b.style.cssText='display:block;margin-bottom:4px;font-weight:600'; const t=document.createElement('span');
     t.textContent=w[1]; tip.append(b,t); document.body.append(tip); setTimeout(()=>{tip.style.opacity='0';setTimeout(()=>tip.remove(),350);},7000); } }
    if (typeof message.bound === 'boolean') { bound = message.bound; if(!bound){maskImage?.remove();maskImage=null;maskGeometry=null;} apply(); }
    // Binding keeps the menu open; the window was just resized to the game, so report the click regions again.
    if(message.activateGame===true&&message.bound===true)window.__megulitHitRegionsRefresh?.(true);
    if (message.layout) bridge.galLayout(message.layout);
    if (dialogFields && message.message) dialogFields.state.textContent = message.message;
    if (message.maskMessage) { bridge.maskMessage = message.maskMessage; if (dialogFields) dialogFields.maskState.textContent = message.maskMessage; }
    if (dialogFields && message.windows) {
      const select = dialogFields.game;
      select.replaceChildren(new Option('选择正在运行的游戏窗口', ''));
      for (const item of message.windows) { const option = new Option(item.title + ' [' + item.processName + ']', item.hwnd); option.dataset.title = item.title || ''; option.dataset.processName = item.processName || ''; select.add(option); }
    }
    if (message.type === 'pickWindow' && typeof message.active === 'boolean') bridge.galPickState?.(message.active);
    /* 绑定游戏窗口: which window is bound right now (title), or 未绑定 */
    /* 2026-11-15 (1.4.10, 死に逝く君、館に芽吹く憎悪: 「绑定游戏窗口：未绑定」 next to a bound, embedding game): the window is tracked from every
       bridge message, menu open or not. The game binds before Alt+T is opened, so a title kept only while the label existed was never
       set. A 'bound' message says bound:false in the normal interface even with a window attached: gameAttached / gameHwnd decide. */
    if (message.type === 'bound' && typeof message.gameTitle === 'string' && (message.bound !== false || message.gameAttached === true || /^[1-9]\d*$/.test(String(message.gameHwnd || '')))) bridge.galBoundTitle = message.gameTitle || '?';
    else if (message.gameAttached === false || message.type === 'gameClosed' || message.type === 'bound' && message.bound === false && message.gameAttached !== true && !/^[1-9]\d*$/.test(String(message.gameHwnd || ''))) bridge.galBoundTitle = '';
    paintBoundWindow();
  };
  /* 2026-12-15 (owner: alt+t左上角设计简直是灾难): the bound window's title is shown once, as the Alt+T header's title
     ([data-menu-game]); the 校准 bar only says whether a window is bound, with the title on hover */
  const paintBoundWindow = () => {
    const lang = (window.__megulitI18n?.get?.()||'zh').slice(0,2), w = {zh:['已绑定','未绑定','未绑定游戏'],en:['Bound','Not bound','No game bound'],ja:['割り当て中','未割り当て','ゲーム未連携']}[lang] || ['已绑定','未绑定','未绑定游戏'];
    const title = bridge.galBoundTitle || '';
    for (const boundLabel of document.querySelectorAll('[data-gal-bound-window]')) { const text = title ? w[0] : w[1]; if (boundLabel.textContent !== text) boundLabel.textContent = text; boundLabel.title = title; boundLabel.dataset.bound = String(!!title); }
    const work = title && bridge.galWorkName || title;
    for (const game of document.querySelectorAll('[data-menu-game]')) { const text = work || w[2]; if (game.textContent !== text) game.textContent = text; game.title = title; game.dataset.bound = String(!!title); } };
  bridge.paintBoundWindow = paintBoundWindow;
  /* 2026-12-15 the bound program's library title (services/reader.cjs sendWorkTitle), the name its library card shows; the window
     title can carry the game's own date (CLANNAD HD 4月14日(月)). '' = not in the library: the header keeps the window title */
  bridge.galWorkTitle = title => { bridge.galWorkName = typeof title === 'string' ? title.trim() : ''; paintBoundWindow(); bridge.paintFirstRunTip?.(); };
  addEventListener('megulit-language-change', paintBoundWindow);
  const anchoredNow = () => typeof bridge.textPlaceAnchorActive === 'function' ? !!bridge.textPlaceAnchorActive() : document.body.classList.contains('megulit-anchored');
  bridge.galAnchorOffsetReset = () => { if (anchoredNow()) bridge.applyGalPreferences({ anchorDX: 0, anchorDY: 0 }, { preview: true }); }; /* 校准当前句 / 仅校准位置 put the line back on the game's own place */
  const open = bridge.openSettings;
  bridge.openSettings = () => {
    open();
    send({type:'galMenu',open:true});
    const dialog = document.querySelector('.megulit-cn-dialog:not([data-leaving])');
    if (!dialog || dialog.querySelector('.megulit-gal-fields')) return;
    const group = document.createElement('fieldset');
    group.className = 'megulit-gal-fields';
    group.innerHTML = `<legend>Gal 通用阅读</legend>
      <label><input type="checkbox" name="galFurigana">汉字上方自动注音（本地）</label>
      <label>原文字号<input type="number" name="galJapaneseSize" min="14" max="60"></label>
      <label>版式预设<select name="galPreset"><option value="custom">自定义位置</option><option value="bottom">底部对话框（ADV）</option><option value="full">全屏文本（NVL）</option><option value="top">画面上方字幕</option></select></label>
      <div class="megulit-window-bind" data-gal-window-bind><div class="megulit-window-bind-row" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><button type="button" data-gal-pick>绑定游戏窗口</button><small data-gal-bound-window data-no-i18n>未绑定</small></div>
       <small class="megulit-hotkey-hint" data-gal-bind-hint>先开游戏后开 MeguLit，或 MeguLit 重开后，用这里或 Alt+M 重新连接</small>
       <div class="megulit-window-bind-list"><label>游戏窗口<select name="galGame"><option value="">点击刷新选择窗口</option></select></label><button type="button" data-gal-refresh>刷新窗口</button><button type="button" data-gal-bind>绑定此窗口</button><button type="button" data-gal-unbind>解除绑定</button></div></div>
      <div class="megulit-cn-grid"><label>文本框左边距<input type="number" name="galX" min="0" max="95" step="0.1"></label><label>文本框上边距<input type="number" name="galY" min="0" max="95" step="0.1"></label><label>文字换行宽度<input type="number" name="galWidth" min="20" max="100" step="0.1"></label><input type="hidden" name="galHeight"><small class="megulit-manual-region-hint">显示区域随实际文字增长，高度自动调整</small><small class="megulit-island-layout-hint">按原文位置排布，文字可自然延伸到游戏窗口外</small></div>
      <div class="megulit-window-bind-row" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><button type="button" data-gal-drag>拖动文本框</button><button type="button" data-gal-anchor-reset>回到游戏原字位置</button></div>
      <div class="megulit-position-sync"><button type="button" data-gal-position-sync>同步位置</button><small data-position-state></small></div>
      <div class="megulit-game-style-sync"><label class="megulit-auto-style-switch"><input type="checkbox" name="galAutoGameStyle">自动同步游戏原文样式</label><button type="button" data-game-style-sync>从游戏同步</button><small data-game-style-state></small></div>
      <label>原文替换方式<select name="galMaskMode"><option value="hook">Hook 引擎与原文替换内嵌</option></select></label>
      <small class="megulit-hotkey-hint">开启后游戏文本框直接显示译文，位置和字体都由游戏自己处理；Alt+H 只开关 MeguLit 自己的显示，不影响游戏写回的译文</small>
      <small class="megulit-hotkey-hint" data-mask-hotkey><kbd>Alt+H</kbd> 随时一键关闭 / 恢复内嵌（连同全部 MeguLit 覆盖），用来对比游戏原文；开着「译文由游戏自己显示」时，游戏里的译文不受 Alt+H 影响，只由这个开关控制</small>
      <div data-gal-hook-options><label>对话文本流<select name="galHookThread"><option value="">先绑定游戏并推进一句</option></select></label><button type="button" data-gal-hook-select>使用这条对话流</button><div class="megulit-hook-state" role="status"></div><small>选择前请核对内容是完整对话。仅读取的流可以显示台词，不能清空游戏原文；可清空的流仅在覆盖模式启用替换。Alt+H 隐藏覆盖会关闭替换，台词读取继续。</small></div>
      <label><input name="galRelocateWaitMarker" type="checkbox">将原等待符移到 MeguLit 句末</label>
      <label><input name="galHideWaitMarker" type="checkbox">隐藏点击等待图标</label>
      <div class="megulit-mask-card megulit-mask-cover" data-cover-frame-card${window.MeguLitFloatingBox?.shown?'':' hidden style="display:none!important"'}><h4>悬浮框</h4>
        <label><input name="galCoverFrame" type="checkbox">用悬浮框盖住游戏对话框</label>
        <div class="megulit-cover-looks" role="tablist" data-no-i18n><button type="button" role="tab" data-cover-look="blend"><span class="megulit-cover-thumb" data-look="blend" aria-hidden="true"></span><span data-cover-look-name></span></button><button type="button" role="tab" data-cover-look="panel"><span class="megulit-cover-thumb" data-look="panel" aria-hidden="true"></span><span data-cover-look-name></span></button><button type="button" role="tab" data-cover-look="paper"><span class="megulit-cover-thumb" data-look="paper" aria-hidden="true"></span><span data-cover-look-name></span></button><button type="button" role="tab" data-cover-look="blur"><span class="megulit-cover-thumb" data-look="blur" aria-hidden="true"></span><span data-cover-look-name></span></button><button type="button" class="megulit-cm-link" data-cover-default hidden></button></div>
        <small data-cover-look-desc data-no-i18n></small>
        <select name="galCoverFrameLook" hidden tabindex="-1" aria-hidden="true"><option value=""></option><option value="blend"></option><option value="blur"></option><option value="panel"></option><option value="paper"></option></select>
        <div data-cover-params="blur" hidden><label>模糊<input name="galCoverFrameBlur" type="number" min="8" max="48" step="1"></label><label>压暗（%）<input name="galCoverFrameDim" type="number" min="0" max="80" step="1"></label></div>
        <div data-cover-params="panel" hidden><label>底色<input name="galCoverFrameTint" type="hidden"><input type="color" data-cover-tint-picker></label><button type="button" class="megulit-cm-link" data-cover-tint-game data-no-i18n></button></div><div data-cover-params="panel paper" hidden><label>不透明度（%）<input name="galCoverFrameAlpha" type="number" min="40" max="100" step="1"></label><label>模糊<input name="galCoverFrameFrost" type="number" min="0" max="48" step="1"></label><label>圆角<input name="galCoverFrameCorner" type="number" min="0" max="48" step="1"></label><label><input name="galCoverFrameEdge" type="checkbox">边缘光</label></div>
        <input name="galCoverFramePlace" type="hidden"><div data-cover-move hidden><label>左右<input name="galCoverFrameX" type="number" min="-50" max="50" step="0.5"></label><label>上下<input name="galCoverFrameY" type="number" min="-50" max="50" step="0.5"></label><label>宽度<input name="galCoverFrameW" type="number" min="0" max="100" step="0.1"></label><label>高度<input name="galCoverFrameH" type="number" min="0" max="100" step="0.1"></label><button type="button" class="megulit-cm-link" data-cover-auto>恢复自动尺寸</button><small>拖动十字移动，拖动边角调整大小</small></div>
        <small data-cover-frame-state role="status" data-no-i18n></small>
      </div>
      <details><summary>局部模糊与原文字扫描范围</summary>
        <label><input type="checkbox" name="galScanAuto">扫描范围自动跟随文字框（推荐；随窗口移动、缩放和全屏自动调整，整页游戏自动扫整个画面）</label>
        <label><input type="checkbox" name="galFastMask">极速预遮（先沿用原文位置，随后识别校正）</label>
        <label>遮字外观<select name="galMaskStyle"><option value="blend">融合对话框背景（推荐）</option><option value="blur">模糊遮字</option></select></label>
        <small>扫描的是游戏原文字位置，与上方新文字位置分开；百分比相对游戏画面<br>只遮挡 OCR 匹配到的原文词块；未识别的字可能漏遮，不会自动铺整块底板</small>
        <div class="megulit-cn-grid"><label>扫描左边距<input name="galScanX" type="number" min="0" max="95"></label><label>扫描上边距<input name="galScanY" type="number" min="0" max="95"></label><label>扫描宽度<input name="galScanWidth" type="number" min="5" max="100"></label><label>扫描高度<input name="galScanHeight" type="number" min="5" max="100"></label><label>模糊强度<input name="galBlurRadius" type="number" min="5" max="30"></label><label>遮字扩边 px<input name="galMaskPadding" type="number" min="0" max="10"></label></div>
      </details>
      <small>局部模糊只在本机处理游戏画面，不额外调用翻译 API；部分游戏可能无法读取<br>遮罩随游戏移动，不接收点击；这不会关闭游戏内部的文字绘制</small>
      <div class="megulit-mask-state" role="status"></div>
      <div class="megulit-gal-state" role="status"></div>`;
    const form = dialog.querySelector('form');
    group.querySelector('legend').textContent = '画面与排版';
    group.querySelector('legend').insertAdjacentHTML('afterend', `
      <label>字体搭配<select name="galStyle"><option value="classic">MS Mincho（日文明朝）／素晴汉化字体</option><option value="clean">MS Gothic（日文黑体）／素晴汉化字体</option><option value="custom">自定义 · 沿用下方译文设置</option></select></label>
      <div class="megulit-cn-grid"><label><input name="galJapaneseBold" type="checkbox">原文加粗</label><label><input name="galChineseBold" type="checkbox">译文加粗</label><label title="译文默认模糊，鼠标移上去才显示"><input name="galTranslationBlur" type="checkbox">译文模糊（悬停显示）</label></div>
      <label><input name="galTypewriter" type="checkbox">文字逐字显示</label>
      <label>速度（字/秒）<input name="galTypewriterSpeed" type="number" min="5" max="120" step="1"></label>
      <small>点游戏或按空格补全当前句；按住 Ctrl 快速显示</small>
      <label title="假名注音随底字渐入的时长；0 为直接出现，关闭逐字显示时整句一起渐入">注音渐入（ms）<input name="galRubyFade" type="number" min="0" max="1000" step="10"></label>
      <label>显示内容<select name="galDisplay"><option value="bilingual">原文＋注音／译文</option><option value="japanese">仅原文</option><option value="chinese">仅译文 · 接近汉化版</option><option value="bilingual-en">原文＋注音／英文译文</option><option value="english">仅英文译文</option><option value="none">不显示（只看游戏文本框）</option></select></label>
      <label>译文位置<select name="galTranslationPlace"><option value="below">原文下面</option><option value="above">原文上面</option></select></label>
      <label><input name="galTranslationInline" type="checkbox"> 译文紧随原文</label>
      <label title="原文不换行；一行放不下时整行缩小字号"><input name="galJapaneseOneLine" type="checkbox"> 原文只占一行</label>
      <div class="megulit-cn-grid megulit-type-sizes"><label>译文字号<input name="galChineseSize" type="number" min="12" max="60"></label></div>
      <div class="megulit-cn-grid"><label>未读渐变<input name="galTextGradient" type="checkbox"></label><label>已读渐变<input name="galReadTextGradient" type="checkbox"></label><label>未读渐变上色<input name="galTextGradientTop" type="color"></label><label>未读渐变下色<input name="galTextGradientBottom" type="color"></label><label>已读渐变上色<input name="galReadTextGradientTop" type="color"></label><label>已读渐变下色<input name="galReadTextGradientBottom" type="color"></label><label>未读渐变起点（%）<input name="galTextGradientStart" type="number" min="0" max="95" step="1"></label><label>已读渐变起点（%）<input name="galReadTextGradientStart" type="number" min="0" max="95" step="1"></label></div>
      <div class="megulit-cn-grid"><label>文字颜色<input name="galTextColor" type="color"></label><label>已读文字颜色<input name="galReadTextColor" type="color"></label><label>文字阴影<select name="galShadow"><option value="outline">细描边 · 适合复杂背景</option><option value="soft">柔和阴影</option><option value="none">无阴影</option></select></label></div>
      <label><input name="galAutoScale" type="checkbox">字号跟随游戏窗口缩放</label>
      <label><input name="galTranslationAutoShrink" type="checkbox">译文放不下时自动缩小</label>
      <label><input name="galTranslationAutoPlace" type="checkbox">译文放不下时自动挪开</label>
      <details class="megulit-gal-spacing"><summary>行距与留白</summary><div class="megulit-cn-grid">
        <label for="megulit-gal-line-height">原文行距调整<input id="megulit-gal-line-height" name="galLineHeight" type="range" min="-1.9" max="4.6" step="0.05"></label>
        <label>译文行距<input name="galTranslationLineHeight" type="number" min="-0.8" max="3" step="0.05"></label><label>原文与译文间距<input name="galGap" type="number" min="-28" max="40"></label><label>译文换行宽度（0 = 跟随原文）<input name="galTranslationWidth" type="number" min="0" max="100"></label><label>左右留白<input name="galPaddingX" type="number" min="-200" max="200"></label><label>上下留白<input name="galPaddingY" type="number" min="-40" max="60"></label>
      </div></details>
      <small>绑定游戏后，MeguLit 会自动到游戏根目录查找原版字体和汉化字体并导入；导入的字体会以「字体名（游戏名原版／汉化）」出现在下面的原文、译文字体选项里，上方的指示灯变绿表示已经在用游戏原版字体。找不到时可点「重新查找游戏字体」<br>只显示译文时，仍需在翻译页开启翻译</small>`);
    group.querySelector('.megulit-type-sizes').prepend(group.querySelector('[name=galJapaneseSize]').closest('label'));
    // Furigana position sliders sit directly under the furigana switch instead of inside a collapsed section.
    const rubyBlock=document.createElement('div');rubyBlock.className='megulit-ruby-position';
    rubyBlock.innerHTML='<div class="megulit-ruby-size"><label title="相对正文字号的比例">假名大小<input name="galRubyScale" type="number" min="0.2" max="0.85" step="0.01"></label></div><div class="megulit-cn-grid"><label title="向右为正，单位 px">假名水平偏移<input name="galRubyOffsetX" type="number" min="-40" max="40" step="0.5"></label><label title="向下为正，单位 px">假名垂直偏移<input name="galRubyOffsetY" type="number" min="-100" max="100" step="0.5"></label><div class="megulit-ruby-rows" data-ruby-rows><span class="megulit-ruby-rows-title">单行微调</span><div class="megulit-ruby-rows-chips" role="tablist"></div><span class="megulit-ruby-axis" data-a="y">垂直</span><output class="megulit-ruby-rows-value">0</output><input type="range" class="megulit-ruby-rows-slider" min="-60" max="60" step="0.5" value="0" aria-label="所选行的假名垂直位置"><input type="hidden" name="galRubyRowOffsets"><span class="megulit-ruby-axis" data-a="x">水平</span><output class="megulit-ruby-rows-value" data-axis-x>0</output><input type="range" class="megulit-ruby-rows-slider" data-axis-x min="-60" max="60" step="0.5" value="0" aria-label="所选行的假名水平位置"><input type="hidden" name="galRubyRowOffsetsX"></div></div><label><input name="galRubyOutline" type="checkbox">假名描边</label><div class="megulit-cn-grid"><label>假名描边颜色<input name="galRubyOutlineColor" type="color"></label><label>假名描边粗细<input name="galRubyOutlineWidth" type="number" min="0" max="2" step="0.05"></label></div>';
    const rubyMenu=document.createElement('details');rubyMenu.className='megulit-ruby-menu';rubyMenu.innerHTML='<summary>注音字体与描边</summary>';
    const furiganaLabel=group.querySelector('[name=galFurigana]').closest('label');furiganaLabel.before(rubyMenu);rubyMenu.append(furiganaLabel,rubyBlock);
    const layout = document.createElement('details');
    layout.className = 'megulit-gal-layout';
    layout.innerHTML = '<summary>游戏窗口与对话框位置</summary>';
    let layoutNode = group.querySelector('[name=galPreset]').closest('label');
    while (layoutNode && !layoutNode.classList?.contains('megulit-gal-state')) {
      const next = layoutNode.nextSibling; layout.appendChild(layoutNode); layoutNode = next;
    }
    if (!bound) layout.open = true;
    group.insertBefore(layout, group.querySelector('.megulit-gal-state'));
    form.insertBefore(group, form.querySelector('[name=enabled]').closest('label'));
    group.insertAdjacentHTML('beforeend', `
      <details><summary>原文字体与描边</summary>
      <label>原文字体<select name="galJapaneseFont"><option value="originalGothic">MS Gothic（原版字体·黑体）</option><option value="originalMincho">MS Mincho（原版字体·明朝）</option><option value="yuMincho">游明朝</option><option value="yuGothic">游黑体</option><option value="meiryo">Meiryo</option></select></label><label>原文字距（px）<input name="galJapaneseSpacingPx" type="number" min="-15" max="25" step="0.25"></label>
      <label>注音字体<select name="galRubyFont"><option value="round">Meiryo（圆滑清晰假名）</option><option value="gothic">MS Gothic（原版字体·清晰假名）</option><option value="mincho">MS Mincho（原版字体·明朝）</option><option value="inherit">跟随原文字体</option></select></label>
      <label><input name="galJapaneseOutline" type="checkbox">开启原文描边</label>
      <div class="megulit-cn-grid"><label>原文描边颜色<input name="galJapaneseOutlineColor" type="color"></label><label>原文描边粗细<input name="galJapaneseOutlineWidth" type="number" min="0" max="4" step="0.1"></label></div>
      <small>带「原版」字样的是当前游戏自带或引擎默认的字体；MS Gothic / MS Mincho 是 BGI、YU-RIS 等引擎的默认字体，游戏里用哪套以游戏设置为准</small></details>
      <details><summary>译文字体与描边</summary>
      <label>译文字体<select name="galChineseFont"><option value="patch">素晴日汉化 font.ttf（原版字体·汉化）</option><option value="simhei">系统黑体</option><option value="yahei">微软雅黑</option><option value="simsun">宋体</option><option value="kaiti">楷体</option></select></label><label>译文字距（px）<input name="galChineseSpacingPx" type="number" min="-15" max="25" step="0.25"></label><label>原文与译文间距<input data-gal-gap-copy type="number" min="-28" max="40"></label>
      <label><input name="galChineseOutline" type="checkbox">开启译文描边</label>
      <div class="megulit-cn-grid"><label>译文描边颜色<input name="galChineseOutlineColor" type="color"></label><label>译文描边粗细<input name="galChineseOutlineWidth" type="number" min="0" max="4" step="0.1"></label></div>
      <small>汉化字体按本机原始字形校正 Unicode 映射，缺字使用黑体补齐</small></details>`);
    // Same shape as the Japanese and translation sections: font first, then size, X | Y, colour | width; no hint line.
    rubyMenu.querySelector('summary').after(group.querySelector('[name=galRubyFont]').closest('label'));
    const english=document.createElement('details');english.dataset.megulitEnglish='';english.dataset.noI18n='';
    const enWords={
      zh:['英文设置','独立设置拉丁字母','字体','跟随正文','字号','字距（px）','加粗','描边','描边颜色','描边宽度'],
      en:['English typography','Style Latin letters separately','Font','Follow body text','Size','Letter spacing (px)','Bold','Outline','Outline colour','Outline width'],
      ja:['英字設定','英字を個別に設定','フォント','本文に合わせる','サイズ','字間（px）','太字','縁取り','縁取りの色','縁取りの幅']
    },en=enWords[document.documentElement.lang.slice(0,2)]||[];
    const fields=[
      ['Enabled','checkbox'],['Font','select'],['Size','number',12,60,.5],['SpacingPx','number',-15,25,.25],
      ['Bold','checkbox'],['Outline','checkbox'],['OutlineColor','color'],['OutlineWidth','number',0,4,.1]
    ];
    const enSummary=document.createElement('summary');enSummary.textContent=en[0]||'English';english.append(enSummary);
    const fieldLabels=[en[1],en[2],en[4],en[5],en[6],en[7],en[8],en[9]];
    for(const [index,[key,type,min,max,step]] of fields.entries()){
      const label=document.createElement('label'),input=document.createElement(type==='select'?'select':'input');
      input.name='galEnglish'+key;label.textContent=fieldLabels[index]||key;
      if(type==='select'){
        for(const [id,family] of appearance.fontOptions.englishFont)input.add(new Option(family||en[3]||'Inherit',id));
        input.addEventListener('change',()=>{if(input.value==='inherit')return;const enabled=form.elements.namedItem('galEnglishEnabled');if(!enabled.checked){enabled.checked=true;
         enabled.dispatchEvent(new Event('input',{bubbles:true}));}});
      }else{input.type=type;if(type==='number'){input.min=min;input.max=max;input.step=step;}}
      if(type==='checkbox')label.prepend(input);else label.append(input);
      english.append(label);
    }
    group.append(english);window.__megulitI18n?.follow?.(english,enWords);
    const f = name => form.elements.namedItem(name);
    f('galStyle').closest('label').hidden=true;
    const choiceWords={zh:['自定义翻译提示词','追加到默认提示词，当前作品独立保存，仅用于大模型。可填写术语、人名译法和语气','选项字体','跟随原版','已选颜色','未选颜色','恢复原版配色','点选项的字，直接选它'],en:['Custom translation instructions','Appended to the default prompt for this game and used by language models. Add terms, names, or tone preferences.',
     'Choice font','Follow game','Selected colour','Unselected colour','Restore game colours','Clicking a choice’s text picks it'],ja:['翻訳用の追加指示','既定の指示に追加され、作品ごとに保存されます。言語モデル用の用語や文体を指定できます','選択肢のフォント',
     '原版に合わせる','選択済みの色','未選択の色','原版の配色に戻す','選択肢の文字を押したら、それを選ぶ']},uiCopy=choiceWords[document.documentElement.lang.slice(0,2)]||[];
    const promptWords={zh:{title:'自定义翻译提示词（本作品）',hint:'这一栏是给大模型的额外说明，只对当前作品生效，会追加到默认提示词后面，换一部作品要分别写。适合写：人名和称呼怎么译、专有名词对照、角色说话的语气',more:'怎么写、怎么放进来',steps:['没想好怎么写：在任意大模型的对话里（ChatGPT、DeepSeek、豆包都行）说「请按下面的模板，为《游戏名》写一份翻译提示词」，再把游戏名、角色表和语气告诉它（下面的示例可以选中后 Ctrl+C 复制）。用 API 或本地大模型翻译时，这一栏是空的，MeguLit 会按游戏档案自动写一份：已自动生成，可在此修改；你自己写过的不会被覆盖，档案有新内容时会在下面提示追加','在别处写好以后：选中全文按 Ctrl+C 复制，回到游戏按 Alt+T 打开这一页，点一下下面的输入框，按 Ctrl+V 粘贴','没有字数上限，但越长，每句翻译用的 token 越多，也越费钱'],sample:'示例模板',fill:'用示例填入',unit:'字',tok:'约 {n} token',template:'游戏：《游戏名（中文名）》\n角色：\n- 主角 ○○：男，18 岁，说话随意\n- 女主 △△：温柔，用敬语\n称呼：○○ 叫 △△ 为「△△さん」，译作「△△同学」\n语气：口语化，保留俏皮感，不加注释\n术语：魔導書 → 魔导书；学園祭 → 学园祭'},
     en:{title:'Custom translation instructions (this game)',hint:'Extra notes for the language model. They apply to this game only and are appended to the default prompt. Good things to put here: how names and forms of address are translated, a glossary, each character\'s tone',more:'How to write it and get it in',steps:['Not sure what to write: ask any chat model (ChatGPT, DeepSeek, Claude...) to "write a translation prompt for <game title> using the template below", and tell it the title, the cast and the tone (you can select the sample below and press Ctrl+C). With an API or local model, MeguLit writes one from the game profile when this box is empty: generated automatically, edit it here; what you wrote is never replaced, and new profile lines are offered below for you to append','Once it is written elsewhere: select it all and press Ctrl+C, go back to the game and press Alt+T to open this page, click the box below, then press Ctrl+V to paste','There is no length limit, but a longer prompt uses more tokens on every line and costs more'],sample:'Sample template',fill:'Fill with sample',unit:'chars',tok:'about {n} tokens',template:'Game: <title>\nCharacters:\n- Protagonist X: male, 18, casual\n- Heroine Y: gentle, polite\nForms of address: X calls Y "Y-san", translate as "Y"\nTone: colloquial, keep the playfulness, no notes\nGlossary: 魔導書 = grimoire; 学園祭 = school festival'},
     ja:{title:'翻訳用の追加指示（この作品）',hint:'言語モデルへの補足です。この作品だけに有効で、既定の指示の後ろに追加されます。人名や呼び方の訳し方、用語対照、キャラの口調などを書けます',more:'書き方と入れ方',steps:['書き方が分からないとき：好きな対話型モデル（ChatGPT、DeepSeek など）に、下のテンプレートに沿って「作品名」用の翻訳指示を書いてもらい、作品名・登場人物・口調を伝えます（下のテンプレート例は選択して Ctrl+C でコピーできます）。API やローカルモデルで翻訳するとき、この欄が空ならゲームプロファイルから MeguLit が自動で書きます：自動生成済み、ここで編集できます。自分で書いた内容は上書きせず、プロファイルに新しい内容があれば下で追加を提案します','別の場所で書いたあと：全文を選んで Ctrl+C でコピーし、ゲームに戻って Alt+T でこのページを開き、下の入力欄をクリックして Ctrl+V で貼り付けます','文字数の上限はありませんが、長いほど1文ごとのトークンが増え、費用がかかります'],sample:'テンプレート例',fill:'例を入れる',unit:'文字',tok:'約 {n} トークン',template:'ゲーム：作品名\n登場人物：\n- 主人公 ○○：男性、18歳、くだけた口調\n- ヒロイン △△：優しい、敬語\n呼び方：○○ は △△ を「△△さん」と呼ぶ\n口調：口語的、遊び心を残す、注釈なし\n用語：魔導書 = 魔导书；学園祭 = 学园祭'}};
    let pc=promptWords[document.documentElement.lang.slice(0,2)]||promptWords.en;
    const prompt=document.createElement('label');prompt.dataset.noI18n='';prompt.dataset.megulitPrompt='';prompt.textContent=pc.title;
    const extra=document.createElement('textarea');extra.name='galTranslationPrompt';extra.rows=6;extra.spellcheck=false;extra.autocomplete='off';prompt.append(extra);
    const hint=document.createElement('small');hint.textContent=pc.hint;prompt.append(hint);
    const meter=document.createElement('small');meter.dataset.promptMeter='';prompt.append(meter);
    const tokensOf=s=>{let cjk=0,other=0;for(const ch of s){if(/[぀-ヿ㐀-鿿＀-￯]/.test(ch))cjk++;else other++;}return Math.ceil(cjk*0.9+other/3.5);};
    const paintMeter=()=>{const s=extra.value;meter.textContent=s?([...s].length+' '+pc.unit+' · '+pc.tok.replace('{n}',tokensOf(s).toLocaleString())):'';};
    extra.addEventListener('input',paintMeter);extra.addEventListener('keydown',e=>e.stopPropagation());extra.addEventListener('paste',e=>e.stopPropagation());
    const valueProp=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value");Object.defineProperty(extra,"value",{get(){return valueProp.get.call(this);},set(v){valueProp.set.call(this,v);paintMeter();},configurable:true});
    if(pc.steps.length){const help=document.createElement('details');help.dataset.promptHelp='';const sum=document.createElement('summary');sum.textContent=pc.more;help.append(sum);
     const ol=document.createElement('ol');for(const step of pc.steps){const li=document.createElement('li');li.textContent=step;ol.append(li);}help.append(ol);
     const sample=document.createElement('textarea');sample.readOnly=true;sample.rows=7;sample.spellcheck=false;sample.value=pc.template;sample.setAttribute('aria-label',pc.sample);help.append(sample);
     const row=document.createElement('div');row.dataset.promptActions='';
     const fill=document.createElement('button');fill.type='button';fill.textContent=pc.fill;
     fill.addEventListener('click',()=>{extra.value=pc.template;extra.dispatchEvent(new Event('input',{bubbles:true}));extra.focus();});
     row.append(fill);help.append(row);prompt.__help=help;help.dataset.noI18n='';}
    /* 2026-11-29 the game profile has lines the user's own prompt lacks (core/game-prompt.cjs): offered here, never written over it.
       The offer itself is kept by bridge.workPromptSuggestion (set up with the module, so one that arrives before Alt+T is first
       opened is not lost); this card shows it. 追加 puts the lines into the box, where the user saves them with the form. */
    const suggestWords={zh:{title:'游戏档案里有 {n} 条新内容，可以追加到提示词末尾',add:'追加',skip:'不用了'},en:{title:'The game profile has {n} new lines you can append to these instructions',add:'Append',skip:'No thanks'},
     ja:{title:'ゲームプロファイルに、追加指示の末尾へ足せる新しい内容が {n} 行あります',add:'追加する',skip:'追加しない'}};let suggestCopy=suggestWords[document.documentElement.lang.slice(0,2)]||suggestWords.en;
    const card=document.createElement('div');card.dataset.promptSuggestion='';card.dataset.noI18n='';card.setAttribute('role','status');card.hidden=true;
    const cardTitle=document.createElement('p'),cardList=document.createElement('pre'),cardRow=document.createElement('div');cardRow.dataset.promptActions='';
    const addButton=document.createElement('button'),skipButton=document.createElement('button');addButton.type=skipButton.type='button';addButton.textContent=suggestCopy.add;skipButton.textContent=suggestCopy.skip;
    cardRow.append(addButton,skipButton);card.append(cardTitle,cardList,cardRow);
    const answer=accept=>{const offer=bridge.promptOffer;if(!offer)return;bridge.promptOffer=null;card.hidden=true;
     if(accept){extra.value=(extra.value.trim()?extra.value.replace(/\s+$/,'')+'\n':'')+offer.lines.join('\n');extra.dispatchEvent(new Event('input',{bubbles:true}));}
     send({type:'workPromptSuggestionAnswer',key:offer.key,accept,lines:offer.lines});};
    addButton.addEventListener('click',()=>answer(true));skipButton.addEventListener('click',()=>answer(false));
    bridge.renderPromptOffer=()=>{const offer=bridge.promptOffer;if(!offer||offer.key!==bridge.workPromptKey){card.hidden=true;return;}
     cardTitle.textContent=suggestCopy.title.replace('{n}',offer.lines.length);cardList.textContent=offer.lines.join('\n');card.hidden=false;};
    bridge.renderPromptOffer();
    form.querySelector("[name=apiKey]").closest("label").after(prompt);prompt.after(card);if(prompt.__help)card.after(prompt.__help);
    /* the language picked while the menu is open: the labels by their table, the sample, the counter and the offer by hand */
    for(const [root,words] of [[prompt,promptWords],[prompt.__help,promptWords],[card,suggestWords]])if(root)window.__megulitI18n?.follow?.(root,words);
    const promptLanguage=()=>{const l=document.documentElement.lang.slice(0,2),sample=prompt.__help?.querySelector('textarea');pc=promptWords[l]||promptWords.en;suggestCopy=suggestWords[l]||suggestWords.en;
     if(sample)sample.value=pc.template;paintMeter();bridge.renderPromptOffer();for(const update of sliderOutputs)update();};
    addEventListener('megulit-language-change',promptLanguage);dialog.addEventListener('close',()=>removeEventListener('megulit-language-change',promptLanguage),{once:true});
    const choice=document.createElement('div');choice.dataset.megulitChoiceFields='';choice.dataset.noI18n='';
    /* the first thing of 选项与菜单: what a click on an option's text does (interaction.js) */
    {const row=document.createElement('label'),toggle=document.createElement('input');toggle.type='checkbox';toggle.name='galChoiceTextToGame';row.append(toggle,uiCopy[7]||'点选项的字，直接选它');choice.append(row);}
    const fontLabel=document.createElement('label'),font=document.createElement('select');font.name='galChoiceFont';fontLabel.textContent=uiCopy[2]||'Choice font';
    for(const [value,label] of [['game',uiCopy[3]||'Follow game'],['originalGothic','MS Gothic'],['originalMincho','MS Mincho'],['yuGothic','Yu Gothic'],['yuMincho',
     'Yu Mincho'],['meiryo','Meiryo']])font.add(new Option(label,value));fontLabel.append(font);choice.append(fontLabel);
    for(const [i,state] of ['Selected','Unselected'].entries()){
      const row=document.createElement('label'),value=document.createElement('input'),picker=document.createElement('input');
      row.textContent=uiCopy[i+4]||state;value.type='hidden';value.name='galChoice'+state+'Color';picker.type='color';picker.setAttribute('aria-label',row.textContent);
      picker.value=preferences['choice'+state+'Color']||'#f0f0f0';picker.addEventListener('input',()=>{value.value=picker.value;});
      value.addEventListener('input',()=>{picker.value=value.value||'#f0f0f0';});row.append(value,picker);choice.append(row);
    }
    const resetChoice=document.createElement('button');resetChoice.type='button';resetChoice.textContent=uiCopy[6]||'Restore game colours';
    resetChoice.onclick=()=>{for(const input of choice.querySelectorAll('input[type=hidden]')){input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));
     }};choice.append(resetChoice);group.append(choice);window.__megulitI18n?.follow?.(dialog,choiceWords);
    const additional = { translationPrompt:'galTranslationPrompt',choiceTextToGame:'galChoiceTextToGame',choiceFont:'galChoiceFont',choiceSelectedColor:'galChoiceSelectedColor',choiceUnselectedColor:'galChoiceUnselectedColor',
     textGradient:'galTextGradient',readTextGradient:'galReadTextGradient',textGradientTop:'galTextGradientTop',textGradientBottom:'galTextGradientBottom',readTextGradientTop:'galReadTextGradientTop',
     readTextGradientBottom:'galReadTextGradientBottom',textGradientStart:'galTextGradientStart',readTextGradientStart:'galReadTextGradientStart',typewriter:'galTypewriter',
     coverFrame:'galCoverFrame',coverFrameLook:'galCoverFrameLook',coverFrameBlur:'galCoverFrameBlur',coverFrameDim:'galCoverFrameDim',coverFrameTint:'galCoverFrameTint',coverFrameAlpha:'galCoverFrameAlpha',coverFrameFrost:'galCoverFrameFrost',coverFrameCorner:'galCoverFrameCorner',coverFrameEdge:'galCoverFrameEdge',coverFrameX:'galCoverFrameX',coverFrameY:'galCoverFrameY',coverFrameW:'galCoverFrameW',coverFrameH:'galCoverFrameH',coverFramePlace:'galCoverFramePlace',
     typewriterSpeed:'galTypewriterSpeed', rubyFade:'galRubyFade', japaneseFont:'galJapaneseFont', chineseFont:'galChineseFont', rubyFont:'galRubyFont', japaneseOutline:'galJapaneseOutline',
     chineseOutline:'galChineseOutline', japaneseOutlineColor:'galJapaneseOutlineColor', chineseOutlineColor:'galChineseOutlineColor', japaneseOutlineWidth:'galJapaneseOutlineWidth',
     rubyOutline:'galRubyOutline', rubyOutlineColor:'galRubyOutlineColor', rubyOutlineWidth:'galRubyOutlineWidth', chineseOutlineWidth:'galChineseOutlineWidth',
     style:'galStyle', display:'galDisplay', translationPlace:'galTranslationPlace', translationInline:'galTranslationInline', japaneseOneLine:'galJapaneseOneLine', translationAutoShrink:'galTranslationAutoShrink', translationAutoPlace:'galTranslationAutoPlace', translationSize:'galChineseSize', textColor:'galTextColor', shadow:'galShadow', autoScale:'galAutoScale',
     translationLineHeight:'galTranslationLineHeight', japaneseSpacingPx:'galJapaneseSpacingPx', chineseSpacingPx:'galChineseSpacingPx', rubyScale:'galRubyScale',
     rubyOffsetX:'galRubyOffsetX',rubyOffsetY:'galRubyOffsetY',rubyRowOffsets:'galRubyRowOffsets',rubyRowOffsetsX:'galRubyRowOffsetsX',
     gap:'galGap', translationWidth:'galTranslationWidth', paddingX:'galPaddingX', paddingY:'galPaddingY', autoGameStyle:'galAutoGameStyle',
     maskMode:'galMaskMode', scanX:'galScanX', scanY:'galScanY', scanWidth:'galScanWidth', scanHeight:'galScanHeight', blurRadius:'galBlurRadius', maskPadding:'galMaskPadding',
     fastMask:'galFastMask', maskStyle:'galMaskStyle', japaneseBold:'galJapaneseBold', chineseBold:'galChineseBold', translationBlur:'galTranslationBlur' };
    for (const [key,[label]] of Object.entries(window.MeguLitGameProfile?.textLayerLabels || {})) {
      const name = additional[key] = 'gal'+key[0].toUpperCase()+key.slice(1);
      const row=document.createElement('label'), input=document.createElement('input');
      input.type='number';input.name=name;[input.min,input.max]=appearance.layerRanges[key];input.step='.01';
      row.dataset.layerKey=key;row.append(label,input);group.append(row);
    }
    for(const [key] of fields)additional['english'+key[0].toLowerCase()+key.slice(1)]='galEnglish'+key;
    additional.scanAuto='galScanAuto';additional.relocateWaitMarker='galRelocateWaitMarker';additional.hideWaitMarker='galHideWaitMarker';
     const waitState=document.createElement('div');waitState.className='megulit-mask-state';waitState.setAttribute('data-gal-wait-state','');waitState.textContent='这两个开关一般不用开。只有像《素晴らしき日々》那样替换原文后，等待提示符一直在替换过的文字背景下面闪烁、影响阅读时，才推荐打开';
     f('galHideWaitMarker').closest('label').after(waitState);
    for (const [key,name] of Object.entries(additional)) {
      if (typeof defaults[key] === 'boolean') f(name).checked = preferences[key];
      else f(name).value = key==='japaneseFont'&&preferences.japaneseFontSource!=='user'&&f(name).querySelector?.('option[value="@game"]')?'@game':preferences[key];
    }
    const scanAuto = f('galScanAuto');
    const syncScanBounds = () => {
      for (const name of ['galScanX','galScanY','galScanWidth','galScanHeight']) f(name).disabled = scanAuto.checked;
    };
    syncScanBounds();
    scanAuto.addEventListener('input', syncScanBounds); // syncOpenForm sends input after applying a profile.
    scanAuto.addEventListener('change', syncScanBounds);
    f('galReadTextColor').value = preferences.readTextColor || preferences.textColor;
    {const box=group.querySelector('[data-ruby-rows]');if(box){const chips=box.querySelector('.megulit-ruby-rows-chips'),slider=box.querySelector('.megulit-ruby-rows-slider'),
     out=box.querySelector('.megulit-ruby-rows-value'),hidden=f('galRubyRowOffsets'),sliderX=box.querySelector('.megulit-ruby-rows-slider[data-axis-x]'),outX=box.querySelector('.megulit-ruby-rows-value[data-axis-x]'),
     hiddenX=f('galRubyRowOffsetsX');
      if(!Number.isInteger(box.__pick))box.__pick=0;
      const values=(field=hidden)=>String(field?.value||'').split(',').map(n=>Number(n)||0);
      /* E396 one row choice drives both the Y and the X slider; a chip is marked when either axis is set */
      const draw=()=>{const v=values(),vx=values(hiddenX),n=Math.max(2,Math.min(16,window.__megulitRubyRows||2,16),v.length,vx.length);chips.textContent='';for(let i=0;
       i<n;i++){const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.className='megulit-ruby-row-chip'+(i===box.__pick?' is-on':'')+(v[i]||vx[i]?' is-set':'');
       b.textContent=String(i+1);b.title='第 '+(i+1)+' 行'+(v[i]?' Y '+v[i]+'px':'')+(vx[i]?' X '+vx[i]+'px':'');b.onclick=()=>{box.__pick=i;draw();};chips.append(b);
       }slider.value=String(v[box.__pick]||0);out.textContent=String(v[box.__pick]||0);if(sliderX){sliderX.value=String(vx[box.__pick]||0);outX.textContent=String(vx[box.__pick]||0);
       }};
      if(!box.__bound){box.__bound=true;
      const bind=(range,field,output)=>{if(!range||!field)return;range.addEventListener('input',e=>{e.stopPropagation();const v=values(field);while(v.length<=box.__pick)v.push(0);
       v[box.__pick]=Number(range.value);while(v.length&&!v[v.length-1])v.pop();field.value=v.join(',');output.textContent=range.value;field.dispatchEvent(new Event('input',
       {bubbles:true}));draw();});range.addEventListener('dblclick',()=>{range.value='0';range.dispatchEvent(new Event('input'));});};
      bind(slider,hidden,out);bind(sliderX,hiddenX,outX);
      const drawRows = () => box.__draw?.();
      addEventListener('megulit-ruby-rows', drawRows);
      dialog.addEventListener('close', () => removeEventListener('megulit-ruby-rows', drawRows), {once:true});}
      /* E276 (user: rows 1, 2 and 3 all moved every row): this block runs on every menu open; each run used to add
         another set of listeners with its own row choice starting at row 1. Listeners are added once, the chosen row
         lives on the box, and draw() is refreshed per open. */
      box.__draw=draw;draw();}}
    let committed = { ...preferences };
    const editedSizes = {};
    for (const [name,key] of [['galJapaneseSize','japaneseSize'],['galChineseSize','translationSize']]) {
      const field = f(name);
      const track = () => {
        if (syncingForm || !Number.isFinite(field.valueAsNumber)) delete editedSizes[key];
        else editedSizes[key] = field.valueAsNumber;
      };
      field.addEventListener('input', track);
      field.addEventListener('change', track);
    }
    commitSynchronizedStyle=changed=>Object.assign(committed,changed);
    const colorHistoryKey='megulit-previous-text-color';
    let previousColor=localStorage.getItem(colorHistoryKey)||'';
    if(!/^#[0-9a-f]{6}$/i.test(previousColor))previousColor='';
    const colorUndo=document.createElement('button');colorUndo.type='button';colorUndo.setAttribute('data-gal-color-undo','');colorUndo.textContent='恢复上一个颜色';colorUndo.disabled=!previousColor;
    f('galTextColor').closest('label').append(colorUndo);
    colorUndo.onclick=()=>{if(!previousColor)return;f('galTextColor').value=previousColor;f('galTextColor').dispatchEvent(new Event('input',{bubbles:true}));};
    f('galFurigana').checked = preferences.furigana; f('galJapaneseSize').value = preferences.japaneseSize;
    for (const [key, name] of Object.entries({ x: 'galX', y: 'galY', width: 'galWidth', height: 'galHeight' })) f(name).value = preferences[key];
    /* 2026-11-19 (user: 「左右留白和边距现在都调整不了文本框位置了」): while the line is anchored on the game's own place the box
       position fields are its offset from there (anchorDX/anchorDY, client %, default 0, may be negative); the box position
       x/y of the reader's own box is kept apart and untouched */
    /* 2026-11-21 (owner's recording, 千恋＊万花: dragging 文本框上边距 threw the text to mid-screen and 校准当前句 did not bring it back): the body class
       comes and goes between lines and while the game draws a line itself, so a drag switched the fields between the offset and the reader's own
       place halfway and wrote one into the other. The mode is the game's (placement on, anchored), stable for the whole drag. */
    /* 2026-11-19 (user, 千恋＊万花: 「我校准了之后调了一下换行长度，直接再也恢复不了正确位置了」): the meaning of the two fields is
       fixed when they are filled. The menu had been opened on a line the game drew itself (box mode: the fields held x 24.63 /
       y 79.7); the next line was anchored and dragging the wrap width wrote those numbers as an offset. A change of mode while
       the menu is open fills the fields again for the new meaning; nothing is ever read in the other one. */
    let fieldsAreOffset = false;
    /* 2026-11-19 (user, 素晴らしき日々: 「默认的位置贼偏」): 回到游戏原字位置 clears this game's anchored offset at once and saves it to
       the game's style profile (not an undo of unsaved edits); it needs the engine's glyph places, so without them it is greyed with the reason as its tooltip (the position state line below already says 本作品尚无引擎坐标) */
    const anchorReset = group.querySelector('[data-gal-anchor-reset]'),
     anchorResetWords = {zh:['回到游戏原字位置','本作品尚无引擎坐标'],en:['Back to the game text position','No engine positions for this game yet'],ja:['ゲームの文字位置に戻す','この作品はまだエンジン座標がありません']};
    const paintAnchorReset = () => { const w = anchorResetWords[(window.__megulitI18n?.get?.()||'zh').slice(0,2)] || anchorResetWords.zh, on = document.body.classList.contains('megulit-anchored'); /* the button: this line sits on the game's places now (the fields use the stable mode, anchoredNow) */ anchorReset.dataset.noI18n = '';
     anchorReset.textContent = w[0]; anchorReset.disabled = !on; anchorReset.title = on ? '' : w[1]; anchorReset.setAttribute('aria-disabled', String(!on)); };
    const fillPosition = () => {
      fieldsAreOffset = anchoredNow();
      for (const axis of ['X','Y']) {
        const field = f('gal'+axis), key = fieldsAreOffset ? 'anchorD'+axis : axis.toLowerCase();
        field.dataset.positionPref = key;
        field.min = fieldsAreOffset ? '-95' : '0';
        field.value = Number(preferences[key]) || 0;
        field.dispatchEvent(new Event('input')); // refresh its output label without previewing the form
      }
    };
    fillPosition();
    const modeWatch = new MutationObserver(() => { if (anchoredNow() !== fieldsAreOffset && document.body.contains(dialog)) { const was = syncingForm; syncingForm = true; try { fillPosition(); } finally { syncingForm = was; } } paintAnchorReset(); });
    paintAnchorReset(); window.__megulitI18n?.follow?.(anchorReset, anchorResetWords);
    modeWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] }); dialog.addEventListener('close', () => modeWatch.disconnect(), { once: true });
    /* 2026-11-19 (user): with the text following the game's own glyph place there is no text box to pad: the two padding controls are greyed out with a one-line reason, and come back in box mode */
    const syncPadding = () => { const off = anchoredNow(), labels = ['galPaddingX', 'galPaddingY'].map(n => f(n)?.closest('label')).filter(Boolean); if (!labels.length) return;
      for (const l of labels) { l.classList.toggle('megulit-pad-off', off); l.style.opacity = off ? '.45' : ''; l.style.pointerEvents = off ? 'none' : ''; for (const i of l.querySelectorAll('input')) i.disabled = off; }
      let note = dialog.querySelector('.megulit-pad-note'); if (!note) { note = document.createElement('small'); note.className = 'megulit-pad-note'; note.textContent = '文字现在跟着游戏原文的位置走，没有文本框，左右和上下留白用不上'; note.style.cssText = 'display:block;opacity:.7;font-size:11.5px;margin:2px 0 6px'; labels[0].before(note); }
      note.hidden = !off; };
    queueMicrotask(syncPadding); const padWatch = new MutationObserver(syncPadding); padWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] }); dialog.addEventListener('close', () => padWatch.disconnect(), { once: true });
    const sliderOutputs = [];
    for(const input of group.querySelectorAll('input[type=number]')){
      const output=document.createElement('output');output.className='megulit-slider-value';output.htmlFor=input.name;
      input.type='range';
      input.step='any';
      
      input.insertAdjacentElement('beforebegin',output);
      /* E270 (user: values like 30.597 are too exact to read): the slider keeps full precision, the label is rounded */
      const span=Math.abs(Number(input.max)-Number(input.min))||100,shown=v=>String(span>=10&&input.name!=='galTranslationBlurRadius'?Math.round(v):Math.round(v*100)/100);
      const update=()=>{input.value=String(Number(Number(input.value).toFixed(2)));output.value=/^galCoverFrame(?:[WH]|Corner)$/.test(input.name)?(Number(input.value)&&input.name==='galCoverFrameCorner')?String(Math.round(Number(input.value))):(Number(input.value)?Number(Number(input.value).toFixed(1))+'%':({zh:'自动',ja:'自動',en:'Auto'}[document.documentElement.lang.slice(0,2)]||'自动')):shown(Number(input.value));output.textContent=output.value;};
      /* E270 (user: a slider stopped half way with a no-entry cursor): a drag that strayed over the label selected its text
         and turned into a native text drag; clear the selection and never start one from the settings. */
      input.addEventListener('pointerdown',()=>getSelection()?.removeAllRanges());
      input.addEventListener('input',update);sliderOutputs.push(update);update();
    }
    /* the same setting on the translation's own tab: whoever sizes the translation there looks for its distance there too */
    const gapField=f('galGap'),gapCopy=group.querySelector('[data-gal-gap-copy]');
    const sameGap=(from,to)=>()=>{if(Number(from.value)===Number(to.value))return;to.value=from.value;to.dispatchEvent(new Event('input',{bubbles:true}));};
    sliderOutputs.unshift(()=>{gapCopy.value=gapField.value;});gapCopy.value=gapField.value;gapCopy.dispatchEvent(new Event('input'));gapField.addEventListener('input',sameGap(gapField,gapCopy));gapCopy.addEventListener('input',sameGap(gapCopy,gapField));
    f('galPreset').onchange = () => {
      const presets = { bottom:{galX:4,galY:70,galWidth:92,galHeight:27}, full:{galX:5,galY:5,galWidth:90,galHeight:90}, top:{galX:4,galY:3,galWidth:92,galHeight:27} };
      const preset = presets[f('galPreset').value];
      if(preset)for(const [name,value] of Object.entries(preset))f(name).value=value;
      for(const update of sliderOutputs)update();
    };
    const lineSpacing = f('galLineHeight');
    const spacingValue = document.createElement('span');
    spacingValue.dataset.galLineSpacingValue = '';
    spacingValue.innerHTML = [
      '<output class="megulit-slider-value" for="megulit-gal-line-height"></output>',
      '<span data-gal-line-spacing-default data-no-i18n></span>',
      '<button type="button" data-gal-line-spacing-reset data-no-i18n>↺</button>'
    ].join('');
    lineSpacing.before(spacingValue);
    const [spacingOutput, spacingDefault, spacingReset] = spacingValue.children;
    const spacingWords = {zh:['默认','恢复默认'],en:['Default','Reset to default'],ja:['既定','既定に戻す']};
    let paintedSpacing;
    const paintLineSpacing = () => {
      const automatic = preferences.lineHeight === null;
      // Keep the stored offset at its original precision. The slider thumb snaps to its step.
      const offset = appearance.lineOffsetFor(preferences,preferences.furigana,readerLayout());
      const lang = (window.__megulitI18n?.get?.() || document.documentElement.lang).slice(0,2);
      const [label,title] = spacingWords[lang] || spacingWords.zh;
      const value = offset.toFixed(2);
      if (Number(lineSpacing.value) !== offset) lineSpacing.value = String(offset);
      paintedSpacing = lineSpacing.value;
      if (spacingOutput.value !== value) spacingOutput.value = value;
      if (spacingDefault.textContent !== label) spacingDefault.textContent = label;
      spacingDefault.hidden = !automatic;
      spacingReset.hidden = automatic;
      spacingReset.title = title;
      spacingReset.setAttribute('aria-label', title);
      lineSpacing.setAttribute('aria-valuetext', automatic ? value+' '+label : value);
    };
    lineSpacing.addEventListener('pointerdown',() => getSelection()?.removeAllRanges());
    lineSpacing.addEventListener('input',() => {
      if (preferences.lineHeight !== null && lineSpacing.value === paintedSpacing) return;
      preferences.lineHeight = lineSpacing.valueAsNumber;
      preferences.lineHeightMode = 'pitch';
    });
    spacingReset.onclick = () => { preferences.lineHeight = null; preferences.lineHeightMode = defaults.lineHeightMode; preview(); lineSpacing.focus({preventScroll:true}); };
    paintLineSpacing();
    dialogFields = { lineSpacing: paintLineSpacing, game: f('galGame'), state: group.querySelector('.megulit-gal-state'), maskState: group.querySelector('.megulit-mask-state:not([data-gal-wait-state])'),
     hookState:group.querySelector('.megulit-hook-state'),waitMarkerState:group.querySelector('[data-gal-wait-state]'),hookThreads:f('galHookThread') };
    bridge.galStatus({hookMessage:bridge.hookMessage||'选择 Hook 后会检查本地组件；尚未选择对话流时不会清空文字',hookThreads:bridge.hookThreads||[]});
    group.querySelector('[data-gal-hook-select]').onclick=()=>send({type:'hookSelect',id:f('galHookThread').value});
    dialogFields.maskState.textContent = bridge.maskMessage || '局部遮字会在绑定游戏并收到原文后启动';
    /* a text colour picked in this menu (an input on one of the colour controls, not a value the menu was filled with) is the user's:
       it paints every line from now on, over the game's (game-style.js colorSource). Picking counts, not comparing values: a calibrated
       read colour equal to the unread one reads back as '' and is no change, and the same colour picked again still marks it. */
    const colourFields = new Set(['galTextColor','galReadTextColor','galTextGradient','galTextGradientTop','galTextGradientBottom','galTextGradientStart','galReadTextGradient','galReadTextGradientTop','galReadTextGradientBottom','galReadTextGradientStart']);
    const touchColour = e => { if (!syncingForm && colourFields.has(e.target?.name)) colourTouched = true; };
    group.addEventListener('input', touchColour, true); group.addEventListener('change', touchColour, true);
    let followed = null, lastFontPick = null;
    const followedFont = pick => { if (pick !== '@game') { if (lastFontPick === null && preferences.japaneseFontSource !== 'user') followed = preferences.japaneseFont; lastFontPick = pick; return {}; }
     if (lastFontPick === '@game' || lastFontPick === null || followed === null) followed = preferences.japaneseFont; lastFontPick = pick; return { japaneseFont: followed, japaneseFontSource: 'game' }; };
    /* only 文字换行宽度 moved by hand, and to more than the saved width: a preset, a calibration or a filled form is not that */
    let widthMoved = false;
    f('galWidth').addEventListener('input', () => { if (!syncingForm) widthMoved = true; });
    f('galPreset').addEventListener('change', () => { widthMoved = false; });
    const current = () => { const form = currentForm(); return colourTouched ? appearance.clean({ ...form, colorSource:'user' }) : form; };
    const currentForm = () => appearance.clean({ ...preferences, readTextColor: f('galReadTextColor').value.toLowerCase() === f('galTextColor').value.toLowerCase() ? '' : f('galReadTextColor').value,
     furigana: f('galFurigana').checked, japaneseSize: Number(f('galJapaneseSize').value), sizeSource: Number(f('galJapaneseSize').value)!==preferences.japaneseSize||Number(f('galChineseSize')?.value??preferences.translationSize)!==preferences.translationSize?'user':preferences.sizeSource,
      ...(fieldsAreOffset ? { x: preferences.x, y: preferences.y, anchorDX: Number(f('galX').value) || 0, anchorDY: Number(f('galY').value) || 0 } : { x: Number(f('galX').value), y: Number(f('galY').value), anchorDX: Number(preferences.anchorDX) || 0, anchorDY: Number(preferences.anchorDY) || 0 }), width: Number(f('galWidth').value), widthSource: !widthMoved ? preferences.widthSource : Number(f('galWidth').value) > committed.width ? 'user' : committed.widthSource, height: Number(f('galHeight').value),
      ...Object.fromEntries(Object.entries(additional).map(([key,name]) => [key, typeof defaults[key] === 'boolean' ? f(name).checked : f(name).dataset.sceneSize===f(name).value ? 0 : f(name).value])),
      /* 2026-12-22 the cover switch turned here, on or off, is the user's answer to how this work's dialogue is shown
         (services/launch-display.cjs): the next learning launch does not ask again */
      coverFrameSource: f('galCoverFrame').checked!==preferences.coverFrame?'user':preferences.coverFrameSource,
      /* 2026-12-03 (owner, 魔法少女ノ魔女裁判: the line was in the game's font and turned into the default font the moment the size was changed):
         while the game's font is followed the list shows 游戏原字体（自动）, whose value '@game' is not a font. Read as one, it was replaced by
         the default font on every change of any field, and the service then took that for a font picked by hand. It stands for the font
         that is followed: the one in use while the list stays on it, and the one from before when it is picked again after a font that
         was only previewed (the page keeps source 'game' through such a preview, so the previewed font must not be taken for it). */
      ...followedFont(f('galJapaneseFont').value) });
    const save = event => { if(bridge.gameStyleCommitReady?.()===false){event?.preventDefault();event?.stopImmediatePropagation();return;}preferences = current();
     if(event?.type==='submit' && bridge.workPromptKey) send({ type:'saveWorkPrompt', key:bridge.workPromptKey, prompt:preferences.translationPrompt });
     if(event?.type==='submit'&&dialog.dataset.menuTab==='calibrate'&&bridge.saveGameProfileFromMenu){event.preventDefault();event.stopImmediatePropagation();bridge.saveGameProfileFromMenu(preferences);
     return;} if(preferences.textColor.toLowerCase()!==committed.textColor.toLowerCase()){previousColor=committed.textColor;localStorage.setItem(colorHistoryKey,
     previousColor);colorUndo.disabled=false;} committed = { ...preferences }; localStorage.setItem('megulit-gal-settings', JSON.stringify({...preferences,translationPrompt:undefined,anchorDX:undefined,anchorDY:undefined}));
     send({ type: 'galConfigure', settings: preferences }); bridge.saveGameProfileFromMenu?.(preferences); colourTouched=false; apply(); };
    const updateMaskForm = () => { group.querySelector('[data-gal-hook-options]').hidden=f('galMaskMode').value!=='hook';
     };
    updateMaskForm();
    let previewFrame=0;
    const preview = () => { if(syncingForm)return;preferences = current(); updateMaskForm(); apply(); if(bound&&!previewFrame)previewFrame=requestAnimationFrame(()=>{
     previewFrame=0;send({type:'galPreview',settings:preferences});}); };
    const radius=f('galTranslationBlurRadius'), blurToggle=f('galTranslationBlur');
    radius?.addEventListener('input',()=>{
      if(syncingForm)return;
      preferences.legacyTranslationBlur=false;
      blurToggle.checked=radius.valueAsNumber>0;
    });
    blurToggle.addEventListener('input',()=>{
      if(syncingForm)return;
      preferences.legacyTranslationBlur=false;
      if(blurToggle.checked && radius?.valueAsNumber===0){
        radius.value=defaults.translationBlurRadius;
        radius.dispatchEvent(new Event('input'));
      }
    });
    // The translation tab is outside the gal fieldset. Preview its moved controls once.
    form.addEventListener('input',event=>{
      const input=event.target;
      if(!group.contains(input)&&(input.name==='galTranslationBlur'||input.closest('label[data-layer-key]')))preview();
    });
    // WebView2 also marks the last input before compositionend as composing.
    // Keep preedit text out of the live game settings, then read the committed value.
    extra.addEventListener('compositionstart',()=>composingPrompts.add(extra));
    extra.addEventListener('input',event=>{if(!event.isComposing&&!composingPrompts.has(extra))preview();});
    extra.addEventListener('compositionend',()=>{composingPrompts.delete(extra);preview();});
    group.addEventListener('input', preview);
    group.addEventListener('change', preview);
    group.querySelector('[data-gal-refresh]').onclick = () => send({ type: 'galWindows' });
    group.querySelector('[data-gal-bind]').onclick = () => {
      if (!f('galGame').value) { dialogFields.state.textContent = '先刷新并选择游戏窗口'; return; }
      preferences = current(); preferences.bindEnabled = true;
      committed = { ...preferences };
      localStorage.setItem('megulit-gal-settings', JSON.stringify({...preferences,translationPrompt:undefined,anchorDX:undefined,anchorDY:undefined}));
      const picked = f('galGame').selectedOptions[0];
      send({ type: 'galBind', hwnd: f('galGame').value, settings: preferences, title: picked?.dataset.title || '', processName: picked?.dataset.processName || '' });
    };
    /* 绑定游戏窗口 (2026-11-15, user: 把之前的窗口绑定功能放到校准这边): click, then click the game window; the bridge takes the
       next window brought to the front and binds it the same way as Alt+M (services/bind-hotkey.cjs). Clicking again cancels. */
    const pickButton = group.querySelector('[data-gal-pick]'), pickWords = {zh:['绑定游戏窗口','请点一下游戏窗口…（再点这里取消）'],en:['Bind game window','Click the game window… (click here again to cancel)'],ja:['ゲームウィンドウを割り当て','ゲームのウィンドウをクリックしてください…（もう一度押すと取消）']};
    const pickLabel = on => { const w = pickWords[(window.__megulitI18n?.get?.()||'zh').slice(0,2)] || pickWords.zh; pickButton.dataset.noI18n = ''; pickButton.textContent = w[on?1:0]; pickButton.classList.toggle('megulit-picking', on); pickButton.setAttribute('aria-pressed', String(on)); };
    bridge.galPickState = on => pickLabel(on === true);
    pickButton.onclick = () => { const on = !pickButton.classList.contains('megulit-picking'); pickLabel(on); send({ type: 'galPickWindow', active: on }); };
    pickLabel(false); bridge.paintBoundWindow?.(); window.__megulitI18n?.follow?.(pickButton, pickWords);
    group.querySelector('[data-gal-unbind]').onclick = () => { preferences.bindEnabled = false; send({ type: 'galUnbind' }); save(); };
    // Drag the text box with the mouse: first click starts, dragging moves it live, second click keeps the position.
    const dragButton = group.querySelector('[data-gal-drag]'), dragWords = {zh:['拖动文本框','确定位置'],en:['Drag text box','Confirm position'],ja:['テキスト枠をドラッグ','位置を確定']};
    const dragLabel = on => { const w = dragWords[(window.__megulitI18n?.get?.()||'zh').slice(0,2)] || dragWords.zh; dragButton.dataset.noI18n = ''; dragButton.textContent = w[on?1:0];
     dragButton.classList.toggle('megulit-dragging', on); };
    window.__megulitI18n?.follow?.(dragButton, dragWords);
    const guide = document.createElement('div'); guide.className = 'megulit-subtitle-drag-guide'; guide.setAttribute('aria-hidden','true');
    let dragStart = null, dragFrame = 0, guideFrame = 0;
    const paintGuide = () => {
     if (!guide.isConnected) return;
     const game = bridge.gameArea() || {left:0,top:0,width:innerWidth,height:innerHeight};
     const win = document.querySelector('.sentence-window.megulit-hook-reader:not([hidden])') || document.querySelector('.sentence-window');
     const positioned = win?.classList.contains('megulit-place-window');
     const visible = positioned ? [...win.querySelectorAll('.char-token:not(.megulit-unplaced),.megulit-cn-row')].filter(n=>getComputedStyle(n).visibility==='visible').map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0) : [];
     const currentBox = visible.length ? {left:Math.min(...visible.map(r=>r.left))-4,top:Math.min(...visible.map(r=>r.top))-4,
      right:Math.max(...visible.map(r=>r.right))+4,bottom:Math.max(...visible.map(r=>r.bottom))+4} : !positioned ? win?.getBoundingClientRect() : null;
     const dpr = devicePixelRatio || 1;
     const l = layoutInfo;
     const fallback = l?.readerWidth > 0 && l.readerHeight > 0 ? {left:l.readerX/dpr,top:l.readerY/dpr,right:(l.readerX+l.readerWidth)/dpr,bottom:(l.readerY+l.readerHeight)/dpr} :
      {left:game.left+game.width*.05,top:game.top+game.height*.72,right:game.left+game.width*.95,bottom:game.top+game.height*.93};
     const visibleBox = box => {
      if (!box) return null;
      const left = Math.ceil(Math.max(0,game.left,box.left)), top = Math.ceil(Math.max(0,game.top,box.top));
      const right = Math.floor(Math.min(innerWidth,game.left+game.width,box.right)), bottom = Math.floor(Math.min(innerHeight,game.top+game.height,box.bottom));
      return right-left >= 4 && bottom-top >= 4 ? {left,top,right,bottom} : null;
     };
     const box = visibleBox(currentBox) || visibleBox(fallback) || visibleBox({left:game.left,top:game.top,right:game.left+game.width,bottom:game.top+game.height});
     guide.hidden = !box;
     if (box) {
      const {left,top,right,bottom} = box;
      const css = `left:${left}px;top:${top}px;width:${right-left}px;height:${bottom-top}px;`;
      if(guide.dataset.bounds!==css){guide.style.cssText=css;guide.dataset.bounds=css;}
     }
     guideFrame=requestAnimationFrame(paintGuide);
    };
    const dragDown = e => {
     if (e.button!==0 || e.target!==guide) return;
     const game = bridge.gameArea() || {width:innerWidth,height:innerHeight};
     const offset = fieldsAreOffset ? bridge.textPlaceAppliedOffset?.() : null;
     dragStart = {pointer:e.pointerId,x:e.screenX,y:e.screenY,game,offsetMode:fieldsAreOffset,gx:offset?.x??Number(f('galX').value),gy:offset?.y??Number(f('galY').value)};
     guide.dataset.dragging='true';
     window.__megulitHitRegionsRefresh?.(true);
     e.preventDefault();e.stopPropagation();try{guide.setPointerCapture(e.pointerId);}catch{}
    };
    const dragMove = e => {
     const d=dragStart;if(!d||e.pointerId!==d.pointer)return;
     e.preventDefault();e.stopPropagation();const lo=d.offsetMode?-95:0;
     const move=(key,value)=>{const field=f(key);field.value=Math.max(lo,Math.min(95,value));field.dispatchEvent(new Event('input'));};
     move('galX',d.gx+(e.screenX-d.x)*100/d.game.width);move('galY',d.gy+(e.screenY-d.y)*100/d.game.height);
     if(!dragFrame)dragFrame=requestAnimationFrame(()=>{dragFrame=0;preview();});
    };
    const dragEnd = e => {
     if(e.pointerId!==dragStart?.pointer)return;
     if(e.type==='pointerup')dragMove(e);
     dragStart=null;delete guide.dataset.dragging;
     window.__megulitHitRegionsRefresh?.(true);
     e.stopPropagation();
    };
    const dragMode = on => {
     document.body.classList.toggle('megulit-box-dragging',on);dragLabel(on);
     for (const [type,handler] of [['pointerdown',dragDown],['pointermove',dragMove],['pointerup',dragEnd],['pointercancel',dragEnd]]) {
      if(on)window.addEventListener(type,handler,true);else window.removeEventListener(type,handler,true);
     }
     if(on){document.body.append(guide);paintGuide();}
     else{cancelAnimationFrame(guideFrame);cancelAnimationFrame(dragFrame);guideFrame=dragFrame=0;dragStart=null;delete guide.dataset.dragging;guide.remove();}
     window.__megulitHitRegionsRefresh?.(true);
    };
    dragButton.onclick = () => { const on = !document.body.classList.contains('megulit-box-dragging'); dragMode(on); if (!on) save(); };
    dragLabel(false); dialog.addEventListener('close', () => dragMode(false), { once:true });
    anchorReset.onclick = () => { if (!anchoredNow()) return; if (bridge.gameStyleCommitReady?.() === false) return; preferences = { ...current(), anchorDX: 0, anchorDY: 0 };
     if (fieldsAreOffset) { const was = syncingForm; syncingForm = true; try { f('galX').value = 0; f('galY').value = 0; for (const update of sliderOutputs) update(); } finally { syncingForm = was; } }
     committed = { ...preferences }; send({ type: 'galConfigure', settings: preferences }); bridge.saveGameProfileFromMenu?.(preferences); apply(); };
    form.addEventListener('submit', save, true);
    const {renderPromptOffer, galPickState} = bridge;
    dialog.addEventListener('close', () => { if(previewFrame){cancelAnimationFrame(previewFrame);previewFrame=0;}colourTouched=false;
     if (bridge.renderPromptOffer === renderPromptOffer) delete bridge.renderPromptOffer;
     if (bridge.galPickState === galPickState) delete bridge.galPickState;
     // Keep a hand-edited size on close (#468). Calibration and Cancel also fill these controls.
     const size=editedSizes;
     if(Object.keys(size).some(key=>size[key]!==committed[key])){
      committed=appearance.clean({...committed,...size,sizeSource:'user'});
      localStorage.setItem('megulit-gal-settings', JSON.stringify({...committed,translationPrompt:undefined,anchorDX:undefined,anchorDY:undefined}));
      send({ type: 'galConfigure', settings: committed });bridge.saveGameProfileFromMenu?.(committed);
     }
     preferences = {...committed,interfaceMode:preferences.interfaceMode};
     dialogFields = null;commitSynchronizedStyle=null;/* 2026-11-16 Alt+T: closing only drops the menu's unsaved edits; re-sending the snapshot as a preview turned the embed off */if(bound)send({type:'galPreviewEnd'});setTimeout(()=>send({ type: 'galMenu', open: !!document.querySelector('.megulit-cn-dialog[open],.megulit-backlog[data-open],.megulit-cn-dialog[data-leaving],.megulit-backlog[data-leaving]') }),
     340);apply(); }, { once: true });
    send({ type: 'galWindows' }); send({ type: 'galMenu', open: true });
  };
  let lastMenuToggle = 0;
  bridge.toggleGalMenu = () => {
    if(Date.now()-lastMenuToggle<180)return;
    lastMenuToggle=Date.now();
    const dialog = document.querySelector('.megulit-cn-dialog:not([data-leaving])');
    if (dialog?.open) dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    else bridge.openSettings();
  };
  let askedFor = null, askedText = '';
  new MutationObserver(records => {
    if (records.every(record => (record.target.nodeType === 3 ? record.target.parentElement : record.target)?.closest?.('.megulit-cn-dialog,.megulit-cn-row'))) return;
    /* 2027-01-01 (Fate/stay night REMASTERED): a sentence asks for its readings in the turn its characters come. Words that are known by then (lineTokens)
       are on it before the first frame that shows it; it used to ask a frame or more later */
    const sentence = document.querySelector('.sentence-text:not(.megulit-island-page *)'), text = sourceText(sentence);
    if (sentence && (sentence !== askedFor || text !== askedText)) { askedFor = sentence; askedText = text; if (text.trim() && !rubyTargets()[0]?.closest('.megulit-island-page')) updateLineRuby(); }
    clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { markReader(); alignText(); updateRuby(); }, 100);
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  // The first glyph's ink inset changes when the bundled font replaces its fallback.
  // Apply the new metrics with the font, before a translation can trigger another alignment.
  const fontsReady=()=>{inkInsets.clear();alignText();updateRuby();};
  window.addEventListener('resize', apply);document.fonts?.ready.then(fontsReady);{let rubyFrame=0;const again=()=>{cancelAnimationFrame(rubyFrame);rubyFrame=requestAnimationFrame(()=>updateRuby());
   };const seen=new WeakSet(),boxes=new ResizeObserver(again);const watch=()=>{for(const n of document.querySelectorAll('.sentence-text,.sentence-window'))if(!seen.has(n)){
   seen.add(n);boxes.observe(n);}};new MutationObserver(watch).observe(document.documentElement,{childList:true,subtree:true});watch();addEventListener('megulit-reveal-progress',
   e=>{if(!e.detail?.typing)again();});}document.fonts?.addEventListener('loadingdone',fontsReady);
  send({ type: 'loadGalPreferences' });
  apply();
})();
