// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge}=require('./library-views-perf.cjs');
const {profileFor}=require('../core/profiles/index.cjs');

test('紧排图鉴仍完整显示单行标题，注音跟随字身，译段避开下一段', {skip:process.platform!=='win32'}, async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'catalog-layout-'));
 const browser=await startEdge(path.join(dir,'edge'));
 t.after(async()=>{await browser.stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 await browser.send('Emulation.setDeviceMetricsOverride',{width:940,height:460,deviceScaleFactor:1,mobile:false});
 const items=[
  {slot:'detail',rows:[{text:'生活規則',x:157,y:184,w:90,h:40}],translation:'生活规定'},
  {slot:'paragraph:0',rows:[{text:'【監房滞在】',x:620,y:82,w:111,h:20},{text:'ここで待つこと。',x:620,y:110,w:160,h:20}],
   translation:'【牢房滞留】\n须在此等候。'},
  {slot:'paragraph:1',rows:[{text:'【監視体制】',x:620,y:171,w:111,h:20},{text:'看守が巡回する。',x:620,y:200,w:160,h:20}],
   translation:'【监视体制】\n看守会巡逻。'}
 ];
 await browser.evaluate("document.body.className='megulit-ui-translation';document.body.style.cssText='margin:0;background:linear-gradient(90deg,#322e32 49.8%,#282529 50%,#322e32 50.2%);color:#f8efdf;--megulit-ruby-font:Meiryo,sans-serif;--megulit-gal-cn-font:Microsoft YaHei,sans-serif';window.__megulitChinese={rubyAnnotations(text){return text==='生活規則'?[{start:0,end:2,reading:'せいかつ'},{start:2,end:4,reading:'きそく'}]:text.startsWith('【監視')?[{start:1,end:3,reading:'かんし'}]:[]}};");
 const profile=profileFor({engine:'Unity (Naninovel)',exe:'manosaba.exe'});
 await browser.evaluate('window.__megulitChinese.gameProfile='+JSON.stringify(profile));
 await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules/art-text.js'),'utf8'));
 const paint=async(list,translated=true)=>{
  await browser.evaluate("window.__megulitChinese.artText({clear:true});document.querySelectorAll('.source-row').forEach(n=>n.remove())");
  for(const item of list){
   for(const r of item.rows)await browser.evaluate("(()=>{const r="+JSON.stringify(r)+",n=document.createElement('div');n.className='source-row';n.style.cssText='position:absolute;display:flex;align-items:center;justify-content:space-between;left:'+r.x+'px;top:'+r.y+'px;width:'+r.w+'px;height:'+r.h+'px;font: '+Math.min(r.h,r.w/[...r.text].length)+'px/1 serif';for(const c of r.text){const s=document.createElement('span');s.textContent=c;n.append(s)}document.body.append(n)})()");
   const m={id:'menu:'+item.slot,role:'menu',source:'engine',visible:true,paragraph:item.slot.startsWith('paragraph:'),
    sw:940,sh:460,rows:item.rows,text:item.rows.map(r=>r.text).join('\n'),translation:translated?item.translation:''};
   await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(m)+')');
  }
  await browser.evaluate('document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))).then(()=>Promise.all(document.getAnimations().map(a=>a.finished)))');
  return browser.evaluate("Array.from(document.querySelectorAll('.megulit-art-item'),item=>{const cn=item.querySelector('.megulit-art-cn'),style=cn&&getComputedStyle(cn);return {text:cn?.textContent,cn:cn?.getBoundingClientRect().toJSON(),line:cn&&parseFloat(style.lineHeight),size:cn&&parseFloat(style.fontSize),color:style?.color,family:style?.fontFamily,align:style?.textAlign,rows:[...item.querySelectorAll('.megulit-art-row')].map(n=>n.getBoundingClientRect().toJSON()),notes:[...item.querySelectorAll('.megulit-art-reading')].map(n=>({box:n.getBoundingClientRect().toJSON(),family:getComputedStyle(n).fontFamily}))}})");
 };
 const shot=async name=>{
  if(!process.env[name])return;
  const {data}=await browser.send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(process.env[name],Buffer.from(data,'base64'));
 };
 const glyph=item=>Math.max(...item.rows.map(r=>Math.min(r.h,r.w/[...r.text].length)));
 const bounds=item=>({left:Math.min(...item.rows.map(r=>r.x)),top:Math.min(...item.rows.map(r=>r.y)),bottom:Math.max(...item.rows.map(r=>r.y+r.h))});
 const placement=(item,shown)=>shown.cn.top>=bounds(item).bottom?'below':'beside';
 const alpha=color=>Number(/[\/,]\s*([\d.]+)\)$/.exec(color)?.[1]??1);
 // The same page with free lines under each paragraph: every translation sits under its own paragraph.
 const loose=[items[0],items[1],
  {slot:'paragraph:1',rows:[{text:'【監視体制】',x:540,y:210,w:111,h:20},{text:'看守が巡回する。',x:540,y:239,w:160,h:20}],translation:items[2].translation},
  {slot:'paragraph:2',rows:[{text:'【衣服の処理】',x:540,y:338,w:129,h:20},{text:'毎日廃棄すること。',x:540,y:367,w:180,h:20}],translation:'【衣物处理】\n每天丢弃。'}];
 const plain=await paint(loose,false);
 const roomy=await paint(loose);
 await shot('MEGULIT_CATALOG_LAYOUT_ROOMY_SHOT');
 await t.test('同页译段都在本段原文正下方并与原文左对齐，段距不随译文变化',()=>{
  const paragraphs=loose.slice(1),shown=roomy.slice(1);
  assert.deepEqual(shown.map((p,i)=>placement(paragraphs[i],p)),['below','below','below']);
  for(const [i,p] of shown.entries()){
   assert.ok(Math.abs(p.cn.left-bounds(paragraphs[i]).left)<1,'译文左边缘没有对齐原文');
   assert.equal(p.align,'left');
   assert.ok(Math.abs(p.cn.top-bounds(paragraphs[i]).bottom-(shown[0].cn.top-bounds(paragraphs[0]).bottom))<1,'各段译文与原文的间距不同');
  }
  assert.equal(new Set(shown.map(p=>p.size)).size,1,'同页译段字号不同');
  // The game paints the original; the overlay rows and their readings must stay on it with or without a translation.
  for(const [i,item] of roomy.entries()){
   for(const [j,row] of item.rows.entries())assert.ok(Math.abs(row.top-plain[i].rows[j].top)<=2,'原文行随译文移动');
   for(const [j,note] of item.notes.entries())assert.ok(Math.abs(note.box.top-plain[i].notes[j].box.top)<=2,'注音随译文移动');
  }
  const pitch=list=>list.slice(2).map((item,i)=>item.rows[0].top-list[i+1].rows[0].top);
  assert.deepEqual(pitch(roomy).map(Math.round),pitch(plain).map(Math.round));
  const overlap=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
  assert.equal(shown[1].notes.length,1);
  assert.ok(!overlap(shown[0].cn,shown[1].notes[0].box),'注音碰到上一段译文');
 });
 const result=await paint(items);
 await shot('MEGULIT_CATALOG_LAYOUT_SHOT');
 await t.test('一段放不下时整页译段统一改放原文一侧，并排成一列',()=>{
  const paragraphs=items.slice(1),shown=result.slice(1);
  assert.deepEqual(shown.map((p,i)=>placement(paragraphs[i],p)),['beside','beside']);
  assert.ok(Math.abs(shown[0].cn.left-shown[1].cn.left)<1,'两段译文左边缘不齐');
  for(const p of shown)assert.ok(p.cn.left>=470&&p.cn.right<=620,'译文应排在书脊与原文之间，页外侧可能是页签');
  for(const [i,p] of shown.entries())assert.ok(Math.abs(p.cn.top-bounds(paragraphs[i]).top)<1,'译文没有与本段首行对齐');
  assert.equal(new Set(shown.map(p=>p.size)).size,1);
 });
 await t.test('译文字号小于对应原文，颜色弱一级，字体取阅读层的中文字体',()=>{
  for(const [list,page] of [[loose,roomy],[items,result]])for(const [i,shown] of page.entries()){
   assert.ok(shown.size<glyph(list[i]),list[i].slot+' 译文 '+shown.size+'px 不小于原文 '+glyph(list[i])+'px');
   assert.ok(shown.size>=glyph(list[i])*.7);
   assert.ok(alpha(shown.color)<1,'译文颜色与原文同级：'+shown.color);
   assert.match(shown.family,/Microsoft YaHei/);
  }
  assert.ok(result[0].size/glyph(items[0])>result[1].size/glyph(items[1]),'标题译文的比例应高于正文译文');
 });
 const [title,first,next]=result;
 await t.test('四字标题在原文中心下方保持一行',()=>{
  assert.equal(title.text,'生活规定');assert.ok(title.cn.height<=title.line+1,'标题折行');
  assert.ok(Math.abs((title.cn.left+title.cn.right)/2-202)<2);
 });
 await t.test('读音居中并使用注音字体，长读音不会盖到相邻词',()=>{
  assert.equal(title.notes.length,2);
  const [a,b]=title.notes;assert.match(a.family,/Meiryo/);assert.ok(a.box.right<=b.box.left+1);
  assert.ok(Math.abs(a.box.left+a.box.width/2-179.5)<3);assert.ok(Math.abs(b.box.left+b.box.width/2-224.5)<3);
 });
 await t.test('译文与下一段日文及两条译文之间均有间隙',()=>{
  const overlap=(a,b)=>a.left<b.right+2&&b.left<a.right+2&&a.top<b.bottom+2&&b.top<a.bottom+2;
  assert.deepEqual([first.text,next.text],items.slice(1).map(i=>i.translation));
  assert.ok(!overlap(first.cn,{left:620,right:731,top:161,bottom:191}),'第一段译文遮住下一段注音或原文');
  assert.ok(!overlap(first.cn,next.cn));
  for(const {cn} of [title,first,next])assert.ok(cn.left>=0&&cn.right<=940&&cn.top>=0&&cn.bottom<=460);
 });
 await t.test('右页标题靠近书脊时，译文留在右页',async()=>{
  const m={id:'menu:title:near-center',role:'menu',source:'engine',visible:true,sw:940,sh:460,
   rows:[{text:'記録',x:475,y:300,w:45,h:40}],translation:'关于审判的全部记录'};
  await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(m)+')');
  const box=await browser.evaluate("document.querySelector('[data-art-id=\"menu:title:near-center\"] .megulit-art-cn').getBoundingClientRect().toJSON()");
  assert.ok(box.left>=470&&box.right<=940,'译文越过了本页边缘');
 });
 await t.test('默认配置保留标题原宽和左对齐，不启用图鉴双页策略',async()=>{
  const ordinary=profileFor({engine:'Unity (Naninovel)',exe:'OtherBook.exe'});
  await browser.evaluate('window.__megulitChinese.gameProfile='+JSON.stringify(ordinary));
  const m={id:'menu:title:single',role:'menu',source:'engine',visible:true,sw:940,sh:460,
   rows:[{text:'章の記録',x:430,y:300,w:80,h:40}],translation:'章节记录与庭审中收集到的全部证据及有关人物'};
  await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify(m)+')');
  const box=await browser.evaluate("(()=>{const n=document.querySelector('[data-art-id=\"menu:title:single\"] .megulit-art-cn');return [n.offsetLeft,n.offsetWidth,getComputedStyle(n).textAlign]})()");
  assert.deepEqual(box,[430,80,'left']);
 });
});

// The 規則 page as the hook reports it: rows, the scroll view and the controls' screen boxes. The numbers follow the
// maintainer's 1201b screenshot, scaled to a 1600 x 900 game.
test('密排的規則页把整页译文合成一块放进对页空白，滚动不换放置方式，换条目重新计算', {skip:process.platform!=='win32'}, async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'catalog-block-'));
 const browser=await startEdge(path.join(dir,'edge'));
 t.after(async()=>{await browser.stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 const sw=1600,sh=900,k=sw/1340,px=n=>Math.round(n*k),pitch=px(31);
 await browser.send('Emulation.setDeviceMetricsOverride',{width:sw,height:sh,deviceScaleFactor:1,mobile:false});
 await browser.evaluate("document.body.className='megulit-ui-translation';document.body.style.cssText='margin:0;background:linear-gradient(90deg,#8d8789 49.3%,#6f696b 49.5%,#8d8789 49.7%);--megulit-ruby-font:Meiryo,sans-serif;--megulit-gal-cn-font:Microsoft YaHei,sans-serif';window.__megulitChinese={rubyAnnotations(text){return text.startsWith('【監')?[{start:1,end:3,reading:'かんぼう'}]:[]}};");
 await browser.evaluate('window.__megulitChinese.gameProfile='+JSON.stringify(profileFor({engine:'Unity (Naninovel)',exe:'manosaba.exe'})));
 await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules/game-style.js'),'utf8'));
 await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules/art-text.js'),'utf8'));
 const view=[712,105,1125,541].map(px);
 // Five tabs, the scrollbar, five film-strip entries, the close button.
 const controls=[...[0,1,2,3,4].map(i=>[1200,140+72*i,1340,205+72*i]),[1126,105,1134,541],...[0,1,2,3,4].map(i=>[45+125*i,620,165+125*i,700]),[1270,15,1320,70]].map(b=>b.map(px));
 const buttons=controls.map(([left,top,right,bottom])=>({left,top,right,bottom}));
 await browser.evaluate("for(const b of "+JSON.stringify(buttons)+"){const n=document.createElement('div');n.style.cssText='position:absolute;background:#3b3537;left:'+b.left+'px;top:'+b.top+'px;width:'+(b.right-b.left)+'px;height:'+(b.bottom-b.top)+'px';document.body.append(n)}");
 const row=(text,y,x=px(717),h=px(21))=>({text,x,y,w:h*[...text].length,h,color:'#2a2426'});
 const rules=[
  {lines:['【監房滞在】','囚人は自由時間以外、定められた番号の','監房に滞在すること。自由時間外に監房','外で発見された場合、即座に懲罰房へ','移送される（２日間の懲罰房行き）。'],zh:'【留在监狱里】\n除空闲时间外，囚犯必须按照指定的囚犯编号留在牢房内。如果在空闲时间发现在牢房外，将立即转移到惩罚牢房（为期2天）。'},
  {lines:['【監視体制】','看守が常に巡回しており、違反行為を確','認された囚人は懲罰房へ送致される。'],zh:'【监控系统】\n警卫不断巡逻，被发现有违法行为的囚犯会被送往惩戒室。'},
  {lines:['【衣服の処理】','囚人の衣服は毎日、シャワールーム内に','あるダストシュートに廃棄すること。','替えの衣服は翌朝に支給される。'],zh:'【衣物处理】\n囚犯的衣服必须每天丢进淋浴间内的垃圾槽，替换的衣服会在第二天早上发放。'},
  {lines:['食事は一日に二回、食堂で配られる。','残さず食べること。'],zh:'每天在食堂发放两次餐食，必须全部吃完。'}];
 const entry=rules.map(r=>r.lines.join('\n')).join('\n');
 const side=[
  {id:'menu:title',rows:[row('規則',px(166),px(274),px(60))],translation:''},
  {id:'menu:description',rows:[row('I',px(258),px(317),px(52))],translation:''},
  {id:'menu:detail',rows:[row('生活規則',px(378),px(257),px(36))],translation:'生活规定'}];
 const sources=[],drawn=[];
 // tops[i] is the y of each paragraph's first line; rows outside the scroll view are not drawn.
 const send=async(list,tops,entryText,reported=true)=>{
  await browser.evaluate("document.querySelectorAll('.source-row').forEach(n=>n.remove())");
  sources.length=drawn.length=0;
  for(const item of side){
   sources.push(...item.rows);
   await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify({...item,role:'menu',source:'engine',visible:true,sw,sh,text:item.rows[0].text})+')');
  }
  for(const [i,rule] of list.entries()){
   const all=rule.lines.map((text,j)=>row(text,tops[i]+pitch*j)),rows=all.filter(r=>r.y>=view[1]&&r.y+r.h<=view[3]);
   drawn.push(rows);
   if(!rows.length){await browser.evaluate("window.__megulitChinese.artText({id:'menu:paragraph:"+i+"',role:'menu',source:'engine',visible:false})");continue;}
   sources.push(...rows);
   await browser.evaluate('window.__megulitChinese.artText('+JSON.stringify({id:'menu:paragraph:'+i,role:'menu',source:'engine',visible:true,paragraph:true,
    paragraphEnd:rows.at(-1)===all.at(-1),paragraphIndex:i,paragraphCount:list.length,entryText,translationSource:'official',sw,sh,
    ...(reported&&{view,controls}),rows,text:rule.lines.join('\n'),translation:rule.zh})+')');
  }
  await browser.evaluate("(()=>{for(const r of "+JSON.stringify(sources)+"){const n=document.createElement('div');n.className='source-row';n.style.cssText='position:absolute;white-space:pre;color:#2a2426;left:'+r.x+'px;top:'+r.y+'px;font:'+r.h+'px/1 serif';n.textContent=r.text;document.body.append(n)}})()");
  await browser.evaluate('document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))).then(()=>Promise.all(document.getAnimations().map(a=>a.finished)))');
  return browser.evaluate("(()=>{const box=n=>n.getBoundingClientRect().toJSON(),block=document.querySelector('.megulit-art-block');return {block:block&&{box:box(block),size:parseFloat(getComputedStyle(block).fontSize),heads:[...block.querySelectorAll('.megulit-art-block-head')].map(n=>n.textContent),weights:[...block.querySelectorAll('.megulit-art-block-head')].map(n=>getComputedStyle(n).fontWeight),gaps:[...block.querySelectorAll('.megulit-art-block-part')].slice(1).map(n=>getComputedStyle(n).marginTop)},paragraphs:[...document.querySelectorAll('[data-menu-paragraph]')].map(n=>({shown:getComputedStyle(n).display!=='none',size:parseFloat(getComputedStyle(n).fontSize),box:box(n)})),notes:[...document.querySelectorAll('.megulit-art-reading')].map(box),headings:[...document.querySelectorAll('[data-menu-heading]')].map(n=>({...box(n),size:parseFloat(getComputedStyle(n).fontSize)}))}})()");
 };
 const capture=async clip=>(await browser.send('Page.captureScreenshot',{format:'png',...(clip&&{clip:{x:clip.left,y:clip.top,width:clip.width,height:clip.height,scale:1}})})).data;
 const shot=async name=>{if(process.env[name])fs.writeFileSync(process.env[name],Buffer.from(await capture(),'base64'));};
 // WCAG contrast of the painted block: its commonest colour is the plate, the pixels furthest from it are the ink.
 const contrast=async box=>browser.evaluate("(async()=>{const image=await createImageBitmap(await (await fetch('data:image/png;base64,"+await capture(box)+"')).blob());const canvas=new OffscreenCanvas(image.width,image.height),ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);const data=ctx.getImageData(0,0,image.width,image.height).data,linear=v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4,counts=new Map(),lums=[];for(let i=0;i<data.length;i+=4){const l=.2126*linear(data[i])+.7152*linear(data[i+1])+.0722*linear(data[i+2]);lums.push(l);const key=data[i]<<16|data[i+1]<<8|data[i+2];counts.set(key,(counts.get(key)||0)+1)}const [plate]=[...counts].sort((a,b)=>b[1]-a[1])[0]?[[...counts].sort((a,b)=>b[1]-a[1])[0][0]]:[0],back=.2126*linear(plate>>16&255)+.7152*linear(plate>>8&255)+.0722*linear(plate&255);lums.sort((a,b)=>Math.abs(b-back)-Math.abs(a-back));const ink=lums[Math.floor(lums.length*.02)];return (Math.max(ink,back)+.05)/(Math.min(ink,back)+.05)})()");
 const overlap=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
 const rect=r=>({left:r.x,right:r.x+r.w,top:r.y,bottom:r.y+r.h});
 const tops=[110,328,453,577].map(px);
 const dense=await send(rules,tops,entry);
 await shot('MEGULIT_CATALOG_BLOCK_SHOT');
 const ratio=dense.block?await contrast(dense.block.box):0;
 await t.test('逐段放置都放不下时，整页译文合成一块放在对页，不压原文、注音和上报的按钮',()=>{
  assert.ok(dense.block,'没有整页译文块');
  assert.deepEqual(dense.paragraphs.map(p=>p.shown),[false,false,false],'仍有译段单独放置');
  assert.deepEqual(dense.block.heads,['【留在监狱里】','【监控系统】','【衣物处理】']);
  assert.equal(new Set(dense.block.gaps).size,1,'块内段间距不一致');
  for(const r of [...sources.map(rect),...dense.notes,...dense.headings,...buttons])assert.ok(!overlap(dense.block.box,r),'译文块压住了 '+JSON.stringify(r));
  assert.ok(dense.block.box.left>=0&&dense.block.box.right<=sw/2,'本页右栏没有空白，译文块应在左页');
  assert.ok(dense.block.box.bottom<=controls[6][1],'译文块越过了胶片条按钮的上沿');
  assert.ok(dense.block.box.height>=px(120),'译文块只有 '+dense.block.box.height+'px 高');
 });
 await t.test('译文块字号不小于 15px，标题加粗，实际画出的文字与底板对比度不低于 4.5',()=>{
  assert.ok(dense.block.size>=15,'块内字号 '+dense.block.size+'px');
  for(const heading of dense.headings)assert.ok(heading.size>=15,'标题译文 '+heading.size+'px');
  for(const weight of dense.block.weights)assert.ok(Number(weight)>=700,'段落标题字重 '+weight);
  assert.ok(ratio>=4.5,'对比度 '+ratio.toFixed(2));
 });
 const scrolled=await send(rules,tops.map(y=>y-3*pitch),entry);
 await shot('MEGULIT_CATALOG_BLOCK_SCROLLED_SHOT');
 await t.test('同一条目滚动后仍是整页译文块，位置不变，内容跟随当前可见的段',()=>{
  assert.ok(scrolled.block,'滚动后整页译文块消失');
  assert.deepEqual([scrolled.block.box.left,scrolled.block.box.top,scrolled.block.box.width],[dense.block.box.left,dense.block.box.top,dense.block.box.width]);
  assert.deepEqual(scrolled.paragraphs.map(p=>p.shown),[false,false,false,false]);
  assert.deepEqual(scrolled.block.heads,['【留在监狱里】','【监控系统】','【衣物处理】','食事は一日に…']);
  for(const r of [...sources.map(rect),...scrolled.notes,...buttons])assert.ok(!overlap(scrolled.block.box,r));
 });
 await t.test('打开的整页译文块响应菜单样式，恢复原版后回到原位置和字号',async()=>{
  const prefs=async values=>browser.evaluate('window.__megulitChinese.galPreferences=()=>('+JSON.stringify(values)+');window.__megulitChinese.refreshArtLook()');
  const readBlock=()=>browser.evaluate(`(()=>{
   const block=document.querySelector('.megulit-art-block'),ink=getComputedStyle(block),box=block.getBoundingClientRect();
   return {left:box.left,top:box.top,size:parseFloat(ink.fontSize),color:ink.color,cn:ink.fontFamily,
    jp:getComputedStyle(block.querySelector('.is-source')).fontFamily,
    ruby:getComputedStyle(document.querySelector('[data-catalog-facing-pages] .megulit-art-reading')).fontFamily};
  })()`);
  const before=await readBlock();
  try{
   await prefs({menuCnColor:'#ff3366',menuCnPlace:'side',menuCnX:8,menuCnY:-3});
   const moved=await readBlock();
   assert.equal(moved.color,'rgb(255, 51, 102)');
   assert.equal(moved.left-before.left,8);
   assert.equal(moved.top-before.top,-3);
   await prefs({menuCnScale:125,menuCnFont:'kaiti',menuJpFont:'yuGothic'});
   const styled=await readBlock();
   assert.ok(styled.size>before.size,'用户增大字号后，整页译文块仍是原字号');
   assert.match(styled.cn,/^KaiTi/);
   assert.match(styled.jp,/^"Yu Gothic"/);
   assert.match(styled.ruby,/^"Yu Gothic"/);
  }finally{await prefs({});}
  assert.deepEqual(await readBlock(),before);
 });
 const brief=[{lines:['【起床】','朝六時に起きること。'],zh:'【起床】\n早上六点起床。'},{lines:['【消灯】','夜十時に消灯する。'],zh:'【熄灯】\n晚上十点熄灯。'}];
 const other=brief.map(r=>r.lines.join('\n')).join('\n');
 const under=(shown,i)=>{const bottom=Math.max(...drawn[i].map(r=>r.y+r.h));return shown.shown&&Math.abs(shown.box.left-px(717))<1&&shown.box.top>=bottom&&shown.box.top<bottom+8;};
 await browser.evaluate("for(const i of [2,3])window.__megulitChinese.artText({id:'menu:paragraph:'+i,role:'menu',source:'engine',visible:false})");
 const loose=await send(brief,[110,300].map(px),other);
 await shot('MEGULIT_CATALOG_BLOCK_NEXT_SHOT');
 await t.test('换到段间有空行的条目后重新计算，译文回到各段正下方，字号不小于 15px',()=>{
  assert.equal(loose.block,null,'换条目后仍沿用整页译文块');
  for(const [i,p] of loose.paragraphs.entries()){assert.ok(under(p,i),'译文不在本段正下方');assert.ok(p.size>=15,'译段 '+p.size+'px');}
 });
 const cut=await send(brief,[px(110),view[3]-px(21)-2],other);
 await t.test('这一条目滚动到末段被裁时，各段译文仍在正下方',()=>{
  assert.equal(cut.block,null);
  assert.equal(drawn[1].length,1,'夹具：末段应只剩一行');
  for(const [i,p] of cut.paragraphs.entries())assert.ok(under(p,i),'滚动改变了放置方式');
 });
 // An older hook reports neither the view nor the controls: the page's outer side stays unused.
 await browser.evaluate("window.__megulitChinese.artText({clear:true})");
 const unreported=await send(rules,tops,entry,false);
 await t.test('没有上报视口和按钮时，译文不排到页外侧',()=>{
  for(const p of unreported.paragraphs)assert.ok(!p.shown||p.box.left<px(1107),'译文排到了原文栏外侧');
  assert.ok(!unreported.block||unreported.block.box.right<=px(1107));
 });
});
