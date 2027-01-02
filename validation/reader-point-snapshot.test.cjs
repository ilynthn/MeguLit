// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
let chromium,browser;
try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
before(async()=>{if(chromium)browser=await chromium.launch({channel:'msedge',headless:true});});
after(async()=>browser?.close());

// Use the real DOM, word-card actions, episode bindings and learning request/reply path.
// Only the game and the service endpoints are replayed. No media, account or Anki access.
function replay(name,run){
 test(name,{skip:!chromium&&'no playwright-core'},async t=>{
  const page=await browser.newPage({reducedMotion:'reduce'});
  t.after(()=>page.close());
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('http://reader.test/**',r=>r.fulfill({contentType:'text/html',body:
   '<!doctype html><body class="megulit-ui-translation megulit-gal-bound"><main class="sentence-window"></main></body>'}));
  await page.goto('http://reader.test/');
  await page.evaluate(()=>{
   window.__TAURI_INTERNALS__={invoke:async()=>{}};
   window.sent=[];window.frame=0;window.bound=true;
   const b=window.__megulitChinese={
    isGalBound:()=>window.bound,
    galStatus(m){if(typeof m.bound==='boolean')window.bound=m.bound;b.cardinalPair.source(m);}
   };
   window.__megulitTranslateRequest=raw=>{
    const m=JSON.parse(raw);sent.push(m);
    if(m.type!=='v4'||m.action==='anki'&&window.ankiSlow)return;
    const value=m.action==='ankiScreenshot'?(window.failShot?{}:{id:'frame-'+window.frame}):
     m.action==='word'?{surface:'月',pitch:[]}:m.action==='userDict'?[]:{};
    b.v4Deliver(m.id,value,'');
   };
   window.line=(text,number,slot='a',marked=true)=>{
    window.frame=number;
    let row=document.getElementById(slot);
    if(!row){row=document.createElement('div');row.id=slot;row.className='sentence-text';
     document.querySelector('main').append(row);}
    if(row.textContent!==text)row.replaceChildren(...Array.from(text,ch=>{
     const token=document.createElement('span');token.className='char-token';token.textContent=ch;return token;
    }));
    const pair={body:text,episode:'test:'+number,markEpisode:marked?'session:'+number:undefined};
    b.galStatus({hookSource:text,hookSequence:number,cardinalPair:pair});
    b.cardinalPair.bind(pair,row,null);b.onSourceText(text);
   };
   window.lookups=()=>sent.filter(m=>m.type==='learningRequest'&&m.command==='lookup_at_position');
   window.reply=(index=0)=>{
    const m=lookups()[index];if(!m)return;
    const {text,position:start}=m.args,surface=Array.from(text)[start];
    b.learningDeliver(m.id,{surface,start,end:start+1,entries:[{id:1,spellings:[surface],definitions:['test']}]});
   };
   window.word=()=>document.querySelector('.megulit-word-heading strong')?.textContent||null;
   window.historyLines=()=>b.backlogEntries().map(entry=>entry.src);
  });
  for(const name of ['cardinal-pair','learning','selection','v4','backlog'])
   await page.addScriptTag({path:path.resolve(__dirname,'../web/reader/modules',name+'.js')});
  await page.evaluate(()=>line('今月も',1));
  const move=async(slot='a',index=1)=>{
   const r=await page.locator('#'+slot+' .char-token').nth(index).boundingBox();
   await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
  };
  const click=async(...args)=>{await move(...args);await page.mouse.down();await page.mouse.up();};
  await run(page,{move,click});
  assert.deepEqual(errors,[]);
 });
}

replay('ordinary dialogue opens once, with the whole sentence and the selected episode',async(page,{click})=>{
 await click();await page.evaluate(()=>reply());
 assert.deepEqual(await page.evaluate(()=>[word(),lookups().map(m=>m.args),sent.find(m=>m.action==='word')?.args.sentenceMark?.episode]),
  ['月',[{text:'今月も',position:1}],'session:1']);
});

replay('a line vanishing between press and release cannot redirect the click to the next line',async(page,{move})=>{
 await move();await page.mouse.down();
 await page.evaluate(()=>line('明日も',2));await page.mouse.up();
 await page.evaluate(()=>reply());
 assert.deepEqual(await page.evaluate(()=>[word(),lookups().map(m=>m.args)]),['月',[{text:'今月も',position:1}]]);
});

replay('a study line advancing between press and release keeps the pressed line for the card',async(page,{move})=>{
 await page.evaluate(()=>{window.__megulitChinese.studyLine={text:'今月も',original:'今月も',hookSequence:1,languages:['ja']};});
 await move();await page.mouse.down();
 await page.evaluate(()=>{window.__megulitChinese.studyLine={text:'明日も',original:'明日も',hookSequence:2,languages:['ja']};line('明日も',2);});
 await page.mouse.up();await page.evaluate(()=>reply());
 assert.equal(await page.evaluate(()=>word()),'月');
 await page.locator('.megulit-anki-button').click();
 assert.deepEqual(await page.evaluate(()=>{
  const {text,hookSequence,studyLine}=sent.find(m=>m.action==='anki').args;
  return [text,hookSequence,studyLine?.text];
 }),['今月も',1,'今月も']);
});

replay('late dictionary reply survives a removed line, with the clicked word, source and media handle',async(page,{click})=>{
 await page.evaluate(()=>line('🌙月だ',2,'b'));
 await click('b');
 await page.evaluate(()=>{document.querySelector('#b').remove();line('明日も',3);reply();});
 assert.equal(await page.evaluate(()=>word()),'月');
 await page.locator('.megulit-anki-button').click();
 assert.deepEqual(await page.evaluate(()=>{
  const {text,start,end,sentenceMark,screenshotId}=sent.find(m=>m.action==='anki').args;
  return [text,start,end,sentenceMark?.episode,screenshotId,historyLines()];
 }),['🌙月だ',1,2,'session:2','frame-2',['今月も','🌙月だ','明日も']]);
});

replay('the first card takes one existing media handle before lookup, even if the same words return',async(page,{click})=>{
 await click();await page.evaluate(()=>{line('今月も',2);reply();});
 await page.locator('.megulit-anki-button').click();
 assert.deepEqual(await page.evaluate(()=>[
  sent.filter(m=>m.action==='ankiScreenshot'||m.command==='lookup_at_position').map(m=>m.action||m.command),
  sent.find(m=>m.action==='anki')?.args.screenshotId
 ]),[['ankiScreenshot','lookup_at_position'],'frame-1']);
});

replay('unmarked text never inherits a later identical episode',async(page,{click})=>{
 await page.evaluate(()=>line('今月も',2,'a',false));await click();
 await page.evaluate(()=>{line('今月も',3);reply();});
 assert.deepEqual(await page.evaluate(()=>[word(),!!document.querySelector('.megulit-mark-sentence')]),['月',false]);
});

replay('a displayed game word stays as the dialogue advances and disappears, then closes on unbind',async(page,{click})=>{
 await click();await page.evaluate(()=>reply());
 await page.evaluate(()=>{line('明日も',2);window.__megulitChinese.galStatus({dialogVisible:false});});
 assert.deepEqual(await page.evaluate(()=>[word(),historyLines()]),['月',['今月も','明日も']]);
 await page.evaluate(()=>window.__megulitChinese.galStatus({bound:false}));
 assert.equal(await page.evaluate(()=>word()),null);
});

replay('a disconnected game cannot reopen a card with a late reply',async(page,{click})=>{
 await click();
 await page.evaluate(()=>{window.__megulitChinese.galStatus({type:'gameClosed'});reply();});
 assert.equal(await page.evaluate(()=>word()),null);
});

replay('a later lookup wins and explicit dismissal cancels the pending result',async(page,{click})=>{
 await click();await click('a',0);
 await page.evaluate(()=>reply(1));await page.evaluate(()=>reply(0));
 assert.deepEqual(await page.evaluate(()=>[word(),lookups().length]),['今',2]);
 await click('a',2);await page.evaluate(()=>{window.__megulitChinese.closeLocalSelection();reply(2);});
 assert.equal(await page.evaluate(()=>word()),null);
});

replay('an unbound reader still clears the word on source change',async(page,{click})=>{
 await page.evaluate(()=>window.__megulitChinese.galStatus({bound:false}));
 await click();await page.evaluate(()=>reply());
 assert.equal(await page.evaluate(()=>word()),'月');
 await page.evaluate(()=>line('明日も',2));assert.equal(await page.evaluate(()=>word()),null);
});

replay('losing focus cancels a held press without swallowing the next gesture',async(page,{move,click})=>{
 await move();await page.mouse.down();
 await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
 await page.mouse.up();await click('a',0);
 assert.deepEqual(await page.evaluate(()=>lookups().map(m=>m.args.position)),[0]);
});

replay('drag then immediate click performs one action for each gesture',async(page,{move,click})=>{
 await move('a',0);await page.mouse.down();
 await page.locator('#a .char-token').last().evaluate(token=>{
  const r=token.getBoundingClientRect();
  token.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,buttons:1,clientX:r.x+r.width/2,clientY:r.y+r.height/2}));
 });
 await page.mouse.up();
 await click('a',1);
 assert.deepEqual(await page.evaluate(()=>sent.filter(m=>m.type==='learningRequest').map(m=>m.command)),
  ['lookup_exact','lookup_at_position']);
});

replay('a failed media request is never replaced with a later frame',async(page,{click})=>{
 await page.evaluate(()=>{window.failShot=true;});await click();await page.evaluate(()=>reply());
 await page.evaluate(()=>{window.failShot=false;line('今月も',2);});
 await page.locator('.megulit-anki-button').click();
 assert.deepEqual(await page.evaluate(()=>[sent.filter(m=>m.action==='ankiScreenshot').length,
  sent.find(m=>m.action==='anki')?.args.screenshotId||null]),[1,null]);
});

replay('a game rebind drops even an already displayed word from the old game',async(page,{click})=>{
 await page.evaluate(()=>window.__megulitChinese.galStatus({type:'bound',bound:true,gameProcessId:1,gameStarted:100}));
 await click();await page.evaluate(()=>reply());
 await page.evaluate(()=>window.__megulitChinese.galStatus({type:'bound',bound:true,gameProcessId:1,gameStarted:110}));
 assert.equal(await page.evaluate(()=>word()),null);
});

replay('the compositor also keeps the first media handle and source when the line changes',async page=>{
 await page.evaluate(()=>{window.__megulitChinese.compositorLookup({text:'今月も',index:1,x:50,y:120});line('明日も',2);reply();});
 assert.equal(await page.evaluate(()=>word()),'月');
 await page.locator('.megulit-anki-button').click();
 assert.equal(await page.evaluate(()=>sent.find(m=>m.action==='anki')?.args.screenshotId),'frame-1');
});

replay('an identically worded secondary line keeps its own mark without requesting the main frame',async(page,{click})=>{
 await page.evaluate(()=>line('今月も',2,'b'));await click('a');await page.evaluate(()=>reply());
 await page.locator('.megulit-anki-button').click();
 assert.deepEqual(await page.evaluate(()=>[word(),sent.find(m=>m.action==='anki')?.args.sentenceMark?.episode,
  sent.filter(m=>m.action==='ankiScreenshot').length]),['月','session:1',0]);
});

replay('media disabled still keeps the chosen game word without taking a picture',async(page,{click})=>{
 await page.evaluate(()=>window.__megulitChinese.restoreV4Config({ankiGameMedia:false}));
 await click();await page.evaluate(()=>{line('明日も',2);reply();});
 assert.deepEqual(await page.evaluate(()=>[word(),sent.filter(m=>m.action==='ankiScreenshot').length]),['月',0]);
});

replay('loss of the hook cancels a held gesture and the next press works normally',async(page,{move,click})=>{
 await move();await page.mouse.down();await page.evaluate(()=>window.__megulitChinese.galStatus({hookActive:false}));
 await page.mouse.up();await page.evaluate(()=>window.__megulitChinese.galStatus({hookActive:true}));
 await click('a',0);
 assert.deepEqual(await page.evaluate(()=>lookups().map(m=>m.args.position)),[0]);
});

replay('Escape cancels a pending game word even before the first card opens',async(page,{click})=>{
 await click();await page.keyboard.press('Escape');await page.evaluate(()=>reply());
 assert.equal(await page.evaluate(()=>word()),null);
});

replay('a prior reply cannot open over a newly pressed word before release',async(page,{move,click})=>{
 await click();await move('a',0);await page.mouse.down();
 await page.evaluate(()=>reply(0));
 assert.equal(await page.evaluate(()=>word()),null);
 await page.mouse.up();await page.evaluate(()=>reply(1));
 assert.equal(await page.evaluate(()=>word()),'今');
});

replay('recovery cancels the old reply, while a later click in the same window works',async(page,{click})=>{
 await click();await page.evaluate(()=>{window.__megulitChinese.galStatus({hookRecovering:true});reply();});
 assert.equal(await page.evaluate(()=>word()),null);
 await page.evaluate(()=>window.__megulitChinese.galStatus({hookRecovering:false}));
 await click();await page.evaluate(()=>reply(1));assert.equal(await page.evaluate(()=>word()),'月');
});

replay('a cancelled pointer cannot open a word on the compatibility release',async(page,{move})=>{
 await move();await page.mouse.down();
 await page.evaluate(()=>document.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1})));
 await page.mouse.up();
 assert.deepEqual(await page.evaluate(()=>lookups()),[]);
});

/* 2027-01-01 (うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）): Enter went on with the card open and the card stood over the next sentence */
const press=page=>page.evaluate(()=>window.__megulitChinese.galStatus({type:'gamePress'}));
replay('the player goes on with a card open: the next sentence closes it, the same one told again does not',async(page,{click})=>{
 await click();await page.evaluate(()=>reply());assert.equal(await page.evaluate(()=>word()),'月');
 await press(page);await page.evaluate(()=>line('今月も',1));await page.evaluate(()=>line('今月も晴れ',1));
 assert.equal(await page.evaluate(()=>word()),'月','the sentence being typed out is still the same one');
 await page.evaluate(()=>line('明日も',2));assert.equal(await page.evaluate(()=>word()),null);
 await click();await page.evaluate(()=>reply(1));assert.equal(await page.evaluate(()=>word()),'日','the next word opens as ever');
 await page.evaluate(()=>line('昨日も',3));assert.equal(await page.evaluate(()=>word()),'日','one press closes once: a sentence that comes by itself leaves the card');
});
/* 2027-01-01, the same and two more games live: the card still stood there. The test above gives the page the press itself; the bridge never told one while a card
   was open. So here the keys go in where the player's do: the bridge's own watch (native/ReaderPointerGate.cs, the keyboard and the windows played by
   helpers/fake-keyboard.cjs), what it writes through services/reader.cjs, the page. */
const {keyboard,skip:noKeyboard}=require('./helpers/fake-keyboard.cjs');
const pressed=async(page,...keys)=>{for(const e of keyboard({card:true},...keys))await page.evaluate(e=>window.__megulitChinese.galStatus(e),e);};
for(const [name,key] of [['Space',0x20],['Enter',0x0d]])replay(name+' pressed in the game with a card open: the next sentence closes the card',async(page,{click})=>{
 if(noKeyboard)return;
 await click();await page.evaluate(()=>reply());assert.equal(await page.evaluate(()=>word()),'月');
 await page.evaluate(()=>line('明日も',2));assert.equal(await page.evaluate(()=>word()),'月','auto mode: nobody pressed anything');
 await pressed(page,{key,ms:60});await page.evaluate(()=>line('昨日も',3));assert.equal(await page.evaluate(()=>word()),null);
});
replay('a key that is the card\'s own leaves it open: written in a field of it, or Ctrl for a copy',async(page,{click})=>{
 if(noKeyboard)return;
 await click();await page.evaluate(()=>reply());
 await pressed(page,{key:0x20,ms:60,front:'overlay'},{key:0x0d,ms:60,front:'overlay'},{key:0x11,ms:60});
 await page.evaluate(()=>line('明日も',2));assert.equal(await page.evaluate(()=>word()),'月');
 await pressed(page,{key:0x11,ms:400});await page.evaluate(()=>line('昨日も',3));assert.equal(await page.evaluate(()=>word()),null,'Ctrl held: the game skips');
});
replay('a card being made into an Anki card stays when the player goes on',async(page,{click})=>{
 await page.evaluate(()=>{window.ankiSlow=true;});
 await click();await page.evaluate(()=>reply());await page.locator('.megulit-anki-button').click();
 assert.equal(await page.locator('.megulit-anki-button').getAttribute('data-state'),'busy');
 await press(page);await page.evaluate(()=>line('明日も',2));
 assert.equal(await page.evaluate(()=>word()),'月');
});
