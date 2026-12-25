// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 注音的大小：同一部游戏里每一句都一样，句子接长、换成两行也不变。以前整句跟着最挤的那一行缩：两行挨得近的游戏，
   一行的句子注音 12.7 像素，两行的句子整句只剩 6 像素（云端 S02、S12、S17、S18、S31、S32、S38；サクラノ詩 的后半句一到，前半句的注音就变小）。
   放不下的只有那一行的词，它们压扁一点。这里照这几部的字宽、行距、位置排版，看真实阅读器（无头 Edge）画出来的像素：
   注音不压到上一行，不出画面，日文一个像素不动。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
/* [编号, 画布, 字格, 行距, 第一个字的位置] */
const GAMES=[['S02',[1920,1080],[36,36],52,[445,878]],['S12',[800,600],[23,25],33,[231,451]],['S17',[800,600],[23,25],28,[196,488]],
 ['S18',[800,600],[25,26],31,[35,473]],['S31',[1024,640],[26,30],37,[200,510]],['S32',[1280,720],[27,27],39,[262,589]],
 ['S38',[1280,720],[28,27],31,[177,601]],['后半句',[1280,720],[28,30],42,[90,586]],['贴着画面上沿',[1280,720],[26,26],40,[100,14]]];
const ONE='桜の花を見ている友人。',TWO=['国語の先生は友人を見て、','国の花と桜を見て少し泣いた。'],SAME=['友人は桜の花を見て、','国の先生も少し泣いた。'];
const WORDS={友人:'ゆうじん',先生:'せんせい',国語:'こくご',国:'くに',桜:'さくら',花:'はな',見:'み',少:'すこ',泣:'な'};
async function readerPage(browser,[width,height]){
 const root=path.join(__dirname,'..'),page=await browser.newPage({viewport:{width,height}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 return page;
}
/* 亮的像素：[左, 上, 右, 下] 里每一列最高和最低的一个 */
const ink=(page,png,box)=>page.evaluate(async({png,box})=>{
 const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);
 const [l,t,r,b]=box.map(Math.round),w=r-l,h=b-t;if(w<=0||h<=0)return null;const d=x.getImageData(l,t,w,h).data;let top=null,bottom=null;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(d[(j*w+i)*4]>150){top??=t+j;bottom=t+j;break;}
 return top===null?null:[top,bottom];
},{png,box});
/* 日文和注音都有笔画的像素有几个（边上那一圈抗锯齿不算），box 里 */
const both=(page,a,b,box)=>page.evaluate(async({pngs,box})=>{
 const [l,t,r,q]=box.map(Math.round),d=[];for(const png of pngs){const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);d.push(x.getImageData(l,t,r-l,q-t).data);}
 let n=0;for(let i=0;i<d[0].length;i+=4)if(d[0][i]>190&&d[1][i]>190)n++;return n;
},{pngs:[a,b],box});
test('注音在同一部游戏里一样大，挤的那一行自己压扁，不压上一行',{timeout:240000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});t.after(()=>browser.close());
 const profile=Profiles.profileFor({engine:'bgi',exe:'D:/g/Unknown.exe'}),wrong=[];
 for(const [name,[sw,sh],[w,h],pitch,[x,y]] of GAMES)for(const autoScale of name==='S17'||name==='S38'||name==='后半句'?[true,false]:[true]){
  const page=await readerPage(browser,[sw,sh]),who=name+(autoScale?'':'（自适应关）');
  let out=[];const placement=new OverlayPlacement({send:m=>{if(/^textPlace/.test(m.type))out.push(m);}});
  placement.profile=profile;placement.configure({},{bound:true,clientWidth:sw,clientHeight:sh});placement.on=placement.hiding=true;let line=0;
  const row=(text,k)=>({text,rects:[...text].map((_,i)=>[x+i*w,y+k*pitch,w,h])});
  const said=rows=>{out=[];placement.hook({type:'hookCharRects',engine:'bgi',line:++line,hidden:true,sw,sh,viewport:[0,0,0,0],rects:rows.flatMap(r=>r.rects),text:rows.map(r=>r.text).join(''),color:'#ffffff'});return out;};
  const clear=()=>{out=[];placement.hook({type:'hookCharRects',engine:'bgi',line,hidden:false,sw,sh,viewport:[0,0,0,0],rects:[],text:''});return out;};
  await page.evaluate(async({profile,sw,sh,WORDS,autoScale})=>{const b=window.__megulitChinese,send=window.readerEvent;
   const cut=new RegExp(Object.keys(WORDS).join('|')+'|.','gsu');
   b.localTokenize=async text=>text.match(cut).map(c=>({surface:c,reading:WORDS[c]||'',pos:'名詞',source:'SudachiDict Full'}));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:sw,clientHeight:sh,readerX:20,readerY:sh*.7,readerWidth:sw-40,readerHeight:sh*.25});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,typewriter:false,autoScale},{persist:false});b.textPlaceMode({on:true,game:'1'});
   const st=document.createElement('style');st.textContent='html,body{background:#101018!important}.only-text .megulit-ruby-base::before{opacity:0!important}.only-ruby .char-token{opacity:0!important}.sentence-text *,.sentence-text *::before{text-shadow:none!important;-webkit-text-stroke:0!important;color:#fff!important;-webkit-text-fill-color:#fff!important;animation:none!important;transition:none!important}';document.head.append(st);
  },{profile,sw,sh,WORDS,autoScale});
  let seq=0;const show=async(text,sent,more)=>{await page.evaluate(({text,sent,seq,more})=>{const send=window.readerEvent;send({hookActive:true,hookSource:text,hookSequence:seq,hookSourceOrigin:'web',hookSourceEngine:'bgi',hookSourceLine:seq,...(more&&{hookSourceContinues:more})});for(const m of sent)send(m);},{text,sent,seq:++seq,more});await page.waitForTimeout(900);};
  const read=()=>page.evaluate(()=>[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .megulit-ruby-base[data-megulit-reading]')].map(n=>{const s=getComputedStyle(n,'::before'),r=n.getBoundingClientRect(),m=new DOMMatrix(s.transform);return {word:n.textContent,font:Math.round(parseFloat(s.fontSize)*10)/10,flat:Math.round(m.d*100)/100,wide:parseFloat(s.width)*m.a,box:[r.left,r.top,r.right,r.bottom]};}));
  const shot=async only=>{await page.evaluate(only=>{document.body.classList.remove('only-text','only-ruby');document.body.classList.add(only);},only);await page.waitForTimeout(120);const png=(await page.screenshot()).toString('base64');await page.evaluate(()=>document.body.classList.remove('only-text','only-ruby'));return png;};
  const check=(ok,what)=>{if(!ok)wrong.push(who+'：'+what);};
  await show(ONE,said([row(ONE,0)]));const one=await read();
  check(one.length===4,'一行的句子有四个注音 '+JSON.stringify(one));if(!one.length)continue;
  const size=one[0].font;check(one.every(r=>r.font===size),'一句一个大小');
  /* 后半句接在下一行 */
  let sent=clear();sent=[...sent,...said([row(SAME[0],0)])];await show(SAME[0],sent);const before=await read();
  sent=said([row(SAME[1],1)]);await show(SAME.join('\n'),sent,SAME[0].length);const after=await read();
  check(before.length&&JSON.stringify(after.slice(0,before.length))===JSON.stringify(before),'后半句到了，前半句的注音变了 '+JSON.stringify([before,after.slice(0,before.length)].map(v=>v.map(r=>[r.word,r.font,r.flat]))));
  /* 一句两行 */
  sent=clear();sent=[...sent,...said(TWO.map(row))];await show(TWO.join(''),sent);const two=await read();
  check(two.length===10,'两行的句子十个注音 '+two.length);
  const first=two.filter(r=>r.box[1]<y+pitch/2),second=two.filter(r=>r.box[1]>y+pitch/2);
  check(first.every(r=>r.font===size),'第一行 '+first[0]?.font+'，一行的句子 '+size);
  check(new Set(second.map(r=>r.font+'/'+r.flat)).size===1,'第二行里不一样大 '+JSON.stringify(second.map(r=>[r.font,r.flat])));
  check(second.every(r=>r.font>=8),'第二行的字小于 8 像素 '+second[0]?.font);
  check(pitch-w<10||second.every(r=>r.font===size&&r.flat>=.75),'行距够，第二行却缩了 '+JSON.stringify([second[0]?.font,second[0]?.flat,size]));
  /* 日文在游戏给的位置上 */
  const cells=await page.evaluate(()=>[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(n=>{const r=n.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),parseFloat(getComputedStyle(n).fontSize)];}));
  assert.deepEqual(cells,TWO.flatMap((s,k)=>[...s].map((_,i)=>[x+i*w,y+k*pitch,w])),who+'：日文的位置和字号');
  const text=await shot('only-text'),ruby=await shot('only-ruby');const report=[];
  for(const r of two){const low=r.box[1]>y+pitch/2,mid=(r.box[0]+r.box[2])/2,cols=[Math.max(0,mid-r.wide/2),Math.min(sw,mid+r.wide/2)];
   const mine=await ink(page,ruby,[cols[0],Math.max(0,r.box[1]-(low?pitch-h/2:40)),cols[1],r.box[1]+h/2]);
   const own=await ink(page,text,[r.box[0],r.box[1]-2,r.box[2],r.box[3]]);
   check(mine&&own&&mine[1]<=own[0]+1,r.word+' 的注音压到自己的字 '+JSON.stringify([mine,own]));
   const hit=await both(page,text,ruby,[cols[0],Math.max(0,r.box[1]-40),cols[1],r.box[3]]);check(hit===0,r.word+' 的注音和日文叠了 '+hit+' 个像素');
   if(low){const over=await ink(page,text,[cols[0],y,cols[1],y+(pitch+h)/2]);report.push([r.word,r.font,r.flat,mine,over]);check(mine&&over&&mine[0]>=over[1],r.word+' 的注音压到上一行 '+JSON.stringify([mine,over]));}
   else check(mine&&mine[0]>0,r.word+' 的注音出了画面 '+JSON.stringify(mine));
  }
  t.diagnostic(who+' 一行 '+size+' 两行 '+JSON.stringify([first[0]?.font,first[0]?.flat])+' 第二行 '+JSON.stringify(report));
  if(process.env.RUBY_SHOTS){await page.screenshot({path:path.join(process.env.RUBY_SHOTS,who+'.png'),clip:{x:0,y:Math.max(0,y-40),width:Math.min(sw,x+16*w),height:pitch+h+60}});}
  await page.close();
 }
 assert.deepEqual(wrong,[]);
});
