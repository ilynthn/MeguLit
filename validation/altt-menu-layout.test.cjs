// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {withReader,openMenu,waitFor,hasEdge,menu}=require('./helpers/altt-reader.cjs');
const options={skip:!hasEdge&&'Edge not installed',timeout:120000};

/* The named settings in the original form, including controls hidden by the provider or by a collapsed pane.
   Other pages use their own data attributes. New settings can be added without changing this inventory. */
const fields={
 translate:'apiKey baseUrl contextEnabled contextLines deeplTier enabled galTranslationPrompt model provider region scriptTranslation transparent',
 text:'bold color font size themeColor galAutoScale galChineseBold galChineseFont galChineseOutline galChineseOutlineColor galChineseOutlineWidth galChineseSize galChineseSpacingPx '+
  'galChoiceFont galChoiceSelectedColor galChoiceUnselectedColor galDisplay galEnglishBold galEnglishEnabled galEnglishFont galEnglishOutline galEnglishOutlineColor galEnglishOutlineWidth galEnglishSize galEnglishSpacingPx '+
  'galFurigana galGap galJapaneseBold galJapaneseFont galJapaneseOneLine galJapaneseOutline galJapaneseOutlineColor galJapaneseOutlineWidth galJapaneseSize galJapaneseSpacingPx galLineHeight galPaddingX galPaddingY '+
  'galReadTextColor galReadTextGradient galReadTextGradientBottom galReadTextGradientStart galReadTextGradientTop galRubyFont galRubyOffsetX galRubyOffsetY galRubyOutline galRubyOutlineColor galRubyOutlineWidth galRubyRowOffsets galRubyRowOffsetsX galRubyScale '+
  'galShadow galStyle galTextColor galTextGradient galTextGradientBottom galTextGradientStart galTextGradientTop galTranslationAutoPlace galTranslationAutoShrink galTranslationBlur galTranslationInline galTranslationLineHeight galTranslationWidth galTypewriter galTypewriterSpeed',
 calibrate:'galAutoGameStyle galGame galHeight galPreset galWidth galX galY',
 mask:'galBlurRadius galFastMask galHideWaitMarker galHookThread galMaskMode galMaskPadding galMaskStyle galRelocateWaitMarker galScanAuto galScanHeight galScanWidth galScanX galScanY'
};
const probe=(cdp,fn,...args)=>cdp.evaluate(`(${fn})(document.querySelector('${menu}'),...${JSON.stringify(args)})`);

test('Settings and every Alt+T host load one shared switch component',()=>{
 const {readFileSync}=require('node:fs'),{join}=require('node:path');
 for(const entry of ['index.html','reader/index.html','reader/library.html','reader/panel-preview.html']){
  const html=readFileSync(join(__dirname,'../web',entry),'utf8');
  assert.equal((html.match(/href="(?:\.\.\/)?controls-b-switch\.css"/g)||[]).length,1,entry);
 }
});

test('Alt+T uses the shared diamond switch and pairs its text options until the panel narrows',options,async()=>{
 await withReader(async(cdp,load)=>{
  await load();await openMenu(cdp,'text');
  const shared=await probe(cdp,d=>{
   const inputs=[...d.querySelectorAll('input[type=checkbox]')];
   return {total:inputs.length,other:inputs.filter(n=>!n.matches('input.switch[role=switch]')).map(n=>n.name||n.outerHTML.slice(0,100))};
  });
  assert.ok(shared.total>=6);assert.deepEqual(shared.other,[],'every menu toggle uses the settings switch, including hidden pages');
  const rows=await probe(cdp,d=>{
   const names=['galTranslationInline','galJapaneseOneLine','galTranslationAutoShrink','galTranslationAutoPlace','galAutoScale','galTypewriter'];
   return names.map(name=>{
    const i=d.querySelector('[name='+name+']'),r=i.getBoundingClientRect(),l=i.closest('label');
    return {x:r.left,y:r.top,note:l.querySelector('small')?.innerText,visible:i.checkVisibility()};
   });
  });
  assert.deepEqual([new Set(rows.map(n=>n.x)).size,new Set(rows.map(n=>n.y)).size],[2,3]);
  for(const [i,row] of rows.entries()){
   assert.ok(row.visible&&row.note);
   assert.equal(row.y,rows[i-i%2].y);
   assert.equal(row.x,rows[i%2].x);
  }
  const {off,on,withoutSheet,red}=await probe(cdp,d=>{
   const i=d.querySelector('[name=galTranslationInline]'),l=i.closest('label');
   const sheet=document.querySelector('link[href$="/controls-b-switch.css"]').sheet;
   const state=()=>{
    const rail=getComputedStyle(i),knob=getComputedStyle(i,'::before');
    const transform=new DOMMatrixReadOnly(knob.transform);
    return {on:i.checked,fill:rail.backgroundColor,x:transform.e,angle:Math.round(Math.atan2(transform.b,transform.a)*180/Math.PI),
     after:getComputedStyle(i,'::after').content,transition:knob.transitionDuration};
   };
   const first=state();l.click();const second=state();l.click();
   const swatch=document.createElement('span');swatch.style.background='var(--mgc-red)';l.append(swatch);
   const red=getComputedStyle(swatch).backgroundColor;swatch.remove();
   let withoutSheet;
   try{sheet.disabled=true;withoutSheet=state();}finally{sheet.disabled=false;}
   return {off:first.on?second:first,on:first.on?first:second,withoutSheet,red};
  });
  assert.deepEqual([off.on,on.on],[false,true],'clicking the label changes the original input');
  assert.equal(on.fill,red);assert.notEqual(off.fill,on.fill);assert.ok(on.x>off.x);
  assert.deepEqual([off.angle,on.angle],[45,45],'both positions have a diamond knob');
  assert.deepEqual([off.after,on.after],['none','none'],'there is no separate tick');
  assert.notEqual(withoutSheet.angle,45,'the shared stylesheet owns the knob, with no duplicate menu skin');
  assert.ok(on.transition.split(',').every(v=>parseFloat(v)===0),'reduced motion also covers the knob');
  const narrow=await probe(cdp,d=>{
   d.style.setProperty('width','440px','important');
   const inputs=[...d.querySelectorAll('.megulit-ac-switches input[type=checkbox]')].filter(i=>i.checkVisibility());
   return inputs.map(i=>i.getBoundingClientRect().left);
  });
  assert.equal(narrow.length,7);assert.equal(new Set(narrow).size,1);
  await openMenu(cdp,'hotkeys');
  const clear=await probe(cdp,d=>[...d.querySelectorAll('.megu-hotkeys-row')].every(row=>{
   const desc=row.querySelector('.megu-hotkeys-name'),key=row.querySelector('.megu-hotkeys-key');
   return desc.getBoundingClientRect().bottom<=key.getBoundingClientRect().top;
  }));
  assert.ok(clear,'shortcut descriptions cannot overlap their buttons at 440px');
 });
});

test('Alt+T keeps every setting once, exposes all ten pages and follows script availability',options,async()=>{
 await withReader(async(cdp,load)=>{
  await load();await openMenu(cdp,'translate');
  const availability=await probe(cdp,d=>{
   const row=d.querySelector('[name=scriptTranslation]');
   return [false,true,false].map(scriptSource=>{window.__megulitChinese.galStatus({scriptSource});return row.checkVisibility();});
  });
  assert.deepEqual(availability,[false,true,false],'a game without a script has no script switch');
  const shape=await probe(cdp,d=>{
   const rail=d.querySelector('.megulit-menu-tabs'),buttons=[...rail.querySelectorAll('[data-menu-key]')].filter(b=>b.checkVisibility());/* 「影视」只在播放页里露出来 */
   return [buttons.length,rail.scrollHeight<=rail.clientHeight+1];
  });
  assert.deepEqual(shape,[10,true],'all ten entries fit at the default height');
  const headings={
   translate:'翻译服务',text:'显示内容',calibrate:'一键校准',mask:'隐藏原文',learn:'词典',
   voice:'播放',log:'字体与字号',misc:'面板背景',hotkeys:'游戏在前台时',about:'危险区'
  };
  for(const [key,title] of Object.entries(headings)){
   await openMenu(cdp,key);
   const page=await probe(cdp,d=>{
    const p=d.querySelector('[data-menu-category='+d.dataset.menuTab+']'),c=d.querySelector('.megulit-menu-content');
    return {text:p.innerText,overflow:c.scrollWidth-c.clientWidth};
   });
   assert.ok(page.text.includes(title),key+' shows '+title);
   assert.ok(page.overflow<2,key+' fits the scrollport');
  }
  await openMenu(cdp,'text');
  const owners=await probe(cdp,d=>{
   const previous=window.__megulitTranslateRequest,results=[];
   window.__megulitTranslateRequest=payload=>{const m=JSON.parse(payload);if(m.type==='galWheelDecision')results.push(m.panel);};
   try{
    const targets=['.megulit-menu-tabs [data-menu-key=voice]','[name=galJapaneseOneLine]','.mg-subtabs[data-ac-id=text]','[data-mg-keys]','footer button[type=submit]'];
    for(const [i,sel] of targets.entries()){
     const r=d.querySelector(sel).getBoundingClientRect();
     window.__megulitResolveWheel(i,r.left+r.width/2,r.top+r.height/2);
    }
   }finally{window.__megulitTranslateRequest=previous;}
   return results;
  });
  assert.deepEqual(owners,[true,true,true,true,true],'the menu owns the wheel across its rail, switches, tabs, shortcut strip and footer');
  const found=await probe(cdp,d=>[...d.querySelectorAll('input[name],select[name],textarea[name]')].map(n=>[n.name,n.closest('[data-menu-category]')?.dataset.menuCategory]));
  for(const [page,names] of Object.entries(fields))for(const name of names.split(' ')){
   assert.deepEqual(found.filter(([n])=>n===name),[[name,page]],name);
  }
  const sub=await probe(cdp,d=>{
   d.querySelector('[data-menu-key=text]').click();
   const bar=d.querySelector('[data-ac-id=text]');bar.querySelector('[data-ac-key=chinese]').click();
   const english=d.querySelector('[data-megulit-english]');english.open=true;
   const visible=name=>d.querySelector('[name='+name+']').checkVisibility();
   const state=[visible('galEnglishFont'),visible('galChineseFont'),visible('galJapaneseFont'),localStorage.getItem('megulit-altt-subtab-text')];
   bar.querySelector('[data-ac-key=japanese]').click();
   return [...state,visible('galJapaneseFont'),visible('galEnglishFont'),d.querySelector('[data-text-game-font] summary').checkVisibility()];
  });
  assert.deepEqual(sub,[true,true,false,'chinese',true,false,true]);
 });
});

test('Text fits its switch names, tabs and default shortcuts in Chinese, Japanese and English',options,async()=>{
 await withReader(async(cdp,load)=>{
  await load();await openMenu(cdp,'text');
  const problems=[];
  for(const lang of ['zh','ja','en']){
   const result=await probe(cdp,async(d,lang)=>{
    window.__megulitI18n.set(lang);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const keys=d.querySelector('[data-mg-keys]'),tabs=d.querySelector('[data-ac-id=text]');
    const switches=[...d.querySelectorAll('.megulit-ac-switches label:has(>input[type=checkbox])')];
    const fits=l=>{
     const name=[...l.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());
     const r=document.createRange();r.selectNodeContents(name);
     return r.getClientRects().length===1&&l.scrollWidth<=l.clientWidth+1;
    };
    const bad=switches.filter(l=>!fits(l)).map(l=>l.innerText);
    if(keys.scrollWidth>keys.clientWidth+1)bad.push('shortcuts overflow by '+(keys.scrollWidth-keys.clientWidth));
    if(getComputedStyle(keys).maskImage!=='none')bad.push('last shortcut faded');
    const checkTabs=()=>{
     const width=Math.round(d.getBoundingClientRect().width);
     if(tabs.scrollWidth>tabs.clientWidth+1)bad.push(width+'px: tabs overflow by '+(tabs.scrollWidth-tabs.clientWidth));
     for(const tab of tabs.children){
      const r=document.createRange();r.selectNodeContents(tab);
      const text=r.getBoundingClientRect(),button=tab.getBoundingClientRect();
      if(!text.width||text.left<button.left-1||text.right>button.right+1)bad.push(width+'px: clipped tab '+tab.innerText);
     }
    };
    checkTabs();
    if(new Set([...tabs.children].map(t=>t.offsetTop)).size!==1)bad.push('default tabs wrap');
    d.style.setProperty('width','522px','important');checkTabs();
    for(const l of switches)if(!fits(l))bad.push('two-column breakpoint: '+l.innerText);
    d.style.setProperty('width','440px','important');checkTabs();
    if(!fits(d.querySelector('[name=galTypewriterSpeed]').closest('label')))bad.push('narrow speed');
    if(lang==='zh'&&!fits(d.querySelector('[name=galJapaneseOutlineWidth]').closest('label')))bad.push('narrow outline width');
    d.style.removeProperty('width');
    return {counts:[switches.length,tabs.children.length,keys.querySelectorAll('kbd').length],bad};
   },lang);
   assert.deepEqual(result.counts,[7,6,5],lang);
   if(result.bad.length)problems.push([lang,...result.bad]);
  }
  assert.deepEqual(problems,[]);
 });
});

test('Text owns blur and reveal timing while Appearance alone owns the ten opacity sliders',options,async()=>{
 await withReader(async(cdp,load)=>{
  await load();await openMenu(cdp,'text');
  const layers=['translationBlurRadius','translationOpacity','japaneseOpacity','rubyOpacity','nameOpacity',
   'choiceJpOpacity','choiceRubyOpacity','choiceCnOpacity','menuJpOpacity','menuRubyOpacity','menuCnOpacity'];
  /* These rows can arrive after the menu. Only supply fixtures for settings the reader
     does not already provide. Keep the original nodes to catch cloning or reparenting. */
  await probe(cdp,(d,keys)=>{
   if(!d.querySelector('[name=galRubyFade]')){
    const row=document.createElement('label'),i=document.createElement('input');
    i.type='number';i.name='galRubyFade';i.min=0;i.max=1000;i.step=10;
    row.append('注音渐入（ms）',i);d.querySelector('.megulit-text-general').append(row);
   }
   window.initialLayers=[...d.querySelectorAll('label[data-layer-key]')];
   if(window.initialLayers.length)return;
   const host=d.querySelector('[data-menu-category=translate]');
   for(const key of keys){
    const row=document.createElement('label'),i=document.createElement('input');
    row.dataset.layerKey=key;i.type='range';i.min=0;i.max=1;i.step='0.01';i.value=1;
    row.append(key,i);host.append(row);window.initialLayers.push(row);
   }
  },layers);
  await waitFor(cdp,"!!document.querySelector('[data-ac-box=effects]')");
  /* main's layer rows (#2352) exist before the menu opens, so the effects box is up at once; the 注音渐入 fixture is placed by the
     next layout pass */
  await waitFor(cdp,"!!document.querySelector('[data-ac-box=follow] [name=galRubyFade]')");
  const initial=await probe(cdp,d=>{
   window.layerParents=window.initialLayers.map(n=>n.parentElement);
   return {opacityTab:!!d.querySelector('[data-ac-id=text] [data-ac-key=opacity]'),
    timing:[...d.querySelectorAll('[data-ac-box=follow]>label')].map(l=>l.dataset.layerKey||l.querySelector('input').name)};
  });
  assert.deepEqual(initial,{opacityTab:false,timing:['galTypewriterSpeed','galRubyFade','translationBlurRadius']});
  const read=()=>probe(cdp,d=>{
   const rows=[...d.querySelectorAll('label[data-layer-key]')];
   return {total:rows.length,same:window.initialLayers.every((n,i)=>d.contains(n)&&n.parentElement===window.layerParents[i]),
    shown:rows.filter(n=>n.checkVisibility()).map(n=>n.dataset.layerKey),
    value:d.querySelector('[data-layer-key=japaneseOpacity] input[type=range]').value};
  });
  assert.deepEqual((await read()).shown,[layers[0]]);
  await openMenu(cdp,'misc');
  await probe(cdp,d=>{
   d.querySelector('[data-ac-key=effects]').click();
   const i=d.querySelector('[data-layer-key=japaneseOpacity] input[type=range]');
   i.value='0.72';i.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const effects=await read();
  assert.equal(effects.total,layers.length);assert.ok(effects.same);assert.equal(effects.value,'0.72');
  assert.deepEqual(effects.shown,layers.slice(1,5));
  await probe(cdp,d=>d.querySelector('[data-ac-box=opacity-more]>summary').click());
  assert.deepEqual((await read()).shown,layers.slice(1));
  const views=await probe(cdp,d=>{
   const state=()=>['.mg-cap-set','.megulit-look-preview','[data-layer-key=translationOpacity]'].map(sel=>d.querySelector(sel).checkVisibility());
   const current=state();d.querySelector('[data-ac-key=capsule]').click();const capsule=state();
   d.querySelector('[data-ac-key=panels]').click();return [current,capsule,state()];
  });
  assert.deepEqual(views,[[false,false,true],[true,false,false],[false,true,false]]);
  await openMenu(cdp,'text');
  const back=await read();assert.ok(back.same);assert.equal(back.value,'0.72');assert.deepEqual(back.shown,[layers[0]]);
 });
});

/* 2026-12-15 (owner, CLANNAD（克兰娜德）: alt+t左上角设计简直是灾难): a big red dot beside bold MeguLit, a second red dot with red
   「预览中 · 还没保存」 under it, and the bound game shown again lower down as 「当前：…」. The header now carries the small logo over
   the tab column, the bound game as its one title on the content's text line, and a quiet state line whose dot is never the
   error red. The 校准 bar only says bound or not. The title stops before 教程 in every language. */
test('Alt+T header: logo, bound game once, state line without the error red',options,async()=>{
 await withReader(async(cdp,load)=>{
  await load();await openMenu(cdp,'calibrate');
  const title='CLANNAD HD 4月14日(月)';
  const read=()=>probe(cdp,(d,title)=>{
   const q=s=>d.querySelector(s),box=s=>q(s).getBoundingClientRect(),status=q('[data-calibration-current]'),game=q('.megulit-menu-header [data-menu-game]');
   const swatch=document.createElement('span');swatch.style.color='var(--mgc-red)';d.append(swatch);const red=[getComputedStyle(swatch).color];swatch.style.color='var(--mgc-red-ink)';red.push(getComputedStyle(swatch).color);swatch.remove();
   const lead=document.createRange();lead.selectNodeContents(q('[data-menu-category=calibrate]>*'));
   const brandEl=q('.megulit-menu-brand'),brand=brandEl?brandEl.getBoundingClientRect():{left:NaN,top:NaN,width:0,height:0},tab=box('[data-menu-key=calibrate] svg'),tour=box('#mg-menu-tour'),close=box('.megulit-menu-close');
   return {game:game?.textContent,gameLeft:game&&game.getBoundingClientRect().left+parseFloat(getComputedStyle(game).paddingLeft),gameRight:game?.getBoundingClientRect().right,
    leadLeft:lead.getClientRects()[0].left,tourLeft:tour.left,tourMid:tour.top+tour.height/2,closeMid:close.top+close.height/2,
    brand:[Math.round(brand.left+brand.width/2-(tab.left+tab.width/2)),Math.round(brand.top+brand.height/2),!!brandEl&&getComputedStyle(brandEl).backgroundImage.includes('megulit-logo.svg')],
    status:status.textContent,state:status.dataset.state,statusColor:getComputedStyle(status).color,dot:[getComputedStyle(status,'::before').backgroundColor,getComputedStyle(status,'::before').borderTopColor],red,
    bar:q('.megulit-ac-bindbar>small')?.textContent,headerText:q('.megulit-menu-header h3').textContent,repeats:title?d.innerText.split(title).length-1:0};
  },title);
  const unbound=await read();
  assert.equal(unbound.game,'未绑定游戏');assert.equal(unbound.state,'unbound');
  await probe(cdp,(d,t)=>{document.body.classList.add('megulit-gal-bound');window.__megulitChinese.galStatus({type:'bound',bound:true,gameHwnd:'42',gameTitle:t});
   window.__megulitChinese.gameStyleStatus({gameStyleState:'profile',gameStyleKey:'k',gameStyleGameName:t,gameStyleSavedAt:Date.UTC(2026,10,12,16,29),gameStyleHistory:[],gameStyleEffectivePrefs:{}});},title);
  const saved=await read();
  assert.equal(saved.game,title);assert.equal(saved.state,'saved');assert.match(saved.status,/^已保存 · /);
  assert.equal(saved.repeats,1,'the bound game appears once: '+JSON.stringify(saved));assert.equal(saved.bar,'已绑定');
  assert.match(saved.headerText,/^MeguLit/,'the logo keeps the name for screen readers');
  /* the window title carries the game's own date; the library title (services/reader.cjs sendWorkTitle) names the work */
  const work=await probe(cdp,d=>{const b=window.__megulitChinese,g=d.querySelector('.megulit-menu-header [data-menu-game]');b.galWorkTitle('CLANNAD');const named=[g.textContent,g.title];
   b.galStatus({type:'bound',bound:true,gameHwnd:'42',gameTitle:'CLANNAD HD 4月15日(火)'});const nextDay=g.textContent;b.galWorkTitle('');return {named,nextDay,fallback:g.textContent};});
  assert.deepEqual(work,{named:['CLANNAD',title],nextDay:'CLANNAD',fallback:'CLANNAD HD 4月15日(火)'},'library title first, window title only without one');
  await probe(cdp,(d,t)=>window.__megulitChinese.galStatus({type:'bound',bound:true,gameHwnd:'42',gameTitle:t}),title);
  assert.ok(Math.abs(saved.gameLeft-saved.leadLeft)<=1,'the title starts on the content text line: '+JSON.stringify(saved));
  assert.ok(Math.abs(saved.brand[0])<=1&&saved.brand[2],'the logo heads the tab column: '+JSON.stringify(saved.brand));
  assert.ok(Math.abs(saved.brand[1]-saved.tourMid)<=1&&Math.abs(saved.tourMid-saved.closeMid)<=1,'logo, 教程 and × share one centre line: '+JSON.stringify(saved));
  await probe(cdp,d=>{const i=d.querySelector('[name=galJapaneseSize]');i.value=String(Number(i.value||28)+2);i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));});
  await waitFor(cdp,`document.querySelector('${menu} [data-calibration-current]').dataset.state==='preview'`);
  const preview=await read();
  assert.equal(preview.state,'preview');assert.equal(preview.status,'预览中 · 未保存');
  for(const c of [preview.statusColor,...preview.dot])assert.ok(!preview.red.includes(c),'previewing is not drawn in the error red: '+JSON.stringify(preview));
  assert.notDeepEqual(preview.dot,saved.dot,'previewing and saved have different dots');
  for(const [lang,label] of [['en','Bound'],['ja','割り当て中']]){
   await probe(cdp,(d,l)=>window.__megulitI18n.set(l),lang);await new Promise(r=>setTimeout(r,300));
   const s=await read();assert.equal(s.bar,label);assert.ok(s.gameRight<=s.tourLeft-8,`${lang}: the title stops before the tour button: ${JSON.stringify(s)}`);
  }
 });
});
