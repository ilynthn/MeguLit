'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* README screenshots: 书架 (shelf, unified search, 发现, web-novel reader with 日中对照, book detail).
   Every book, author, chapter and review below is invented demo text. The demo books are real TXT files and a picture folder imported by the real
   service into the temporary data root; network-backed answers (online sources, search, reviews) are fixtures, nothing is fetched.
   Run: node tools/readme-shots/shots-bookshelf.cjs [shelf|search|discover|reader|detail ...] */
const fs=require('node:fs'),path=require('node:path');
const {openDemo,sleep}=require('./lib.cjs');
const want=process.argv.slice(2).filter(a=>!a.startsWith('-')&&!/^\d+x\d+$/.test(a));
const on=n=>!want.length||want.includes(n);

const PARAS=[
 ['放課後の図書館は、昼間とはまるで別の場所のようだった。','放学后的图书馆，仿佛与白天截然不同的另一个地方。'],
 ['窓の外では夕立が上がり、濡れたグラウンドが橙色の光を映している。','窗外的骤雨已经停歇，湿漉漉的操场映着橙色的光。'],
 ['「また来たんだ。今日は貸出カードを持ってきた？」','“你又来了啊。今天带借阅卡了吗？”'],
 ['カウンターの向こうで、司書の先輩が本から顔を上げずに言った。','柜台的另一侧，图书管理员学姐头也不抬地对着书说道。'],
 ['私は鞄の底を探り、しわくちゃになった星形のカードを取り出す。','我在书包底翻找了一阵，掏出一张皱巴巴的星形卡片。'],
 ['「これで、いいですか」','“这个可以吗？”'],
 ['先輩は初めて少しだけ笑って、判子を静かに押した。','学姐第一次微微笑了笑，轻轻地盖下了印章。'],
 ['その瞬間、書架の奥でページをめくる音が、ひとつ、またひとつと重なっていった。','就在那一瞬间，书架深处翻动书页的声音，一声接着一声地重叠起来。'],
 ['誰もいないはずの閲覧室に、小さな灯りがともる。','本该空无一人的阅览室里，亮起了一盏小小的灯。'],
 ['夜の図書館は、ようやく本当の姿を見せはじめたのだ。','夜晚的图书馆，终于开始显露出它真正的模样。']];

/* epub: painted cover; txt: the shelf draws its own cloth cover */
const BOOKS=[
 {title:'星屑の図書館',author:'架空 一葉',kind:'epub',hue:[232,55],chapters:['序章 閉館後の司書','第一章 迷子の栞','第二章 夜だけの閲覧室']},
 {title:'雨の日の探偵部',author:'架空 灯子',kind:'epub',hue:[190,60],chapters:['第一話 傘の忘れ物','第二話 消えたカセット']},
 {title:'春告げの鍛冶屋',author:'架空 遥',kind:'txt',chapters:['第一章 炉に灯る火','第二章 旅人の剣']},
 {title:'午前零時の放送室',author:'架空 澪',kind:'epub',hue:[300,45],chapters:['第一回 誰もいないスタジオ','第二回 リクエスト']},
 {title:'潮風ベーカリー',author:'架空 小町',kind:'txt',chapters:['一 朝四時のオーブン','二 海辺の常連さん']}];
const COMICS=[{title:'放課後ドロップス 第1巻',hue:350,lines:['今日も\n部室に\n寄ってく？','うん、\nちょっと\nだけね']},
 {title:'ほしぞら観測部 第2巻',hue:215,lines:['あれが\nデネブ\nだよ','夏の\n大三角\nだね']}];
const txt=b=>`書名：${b.title}\n作者：${b.author}\n\n`+b.chapters.map(c=>`${c}\n\n`+PARAS.map(p=>p[0]).join('\n\n')).join('\n\n');

/* a stored (uncompressed) zip is enough for epub and cbz */
function zip(entries){const parts=[],central=[];let off=0;
 for(const [name,data] of entries){const n=Buffer.from(name),b=Buffer.isBuffer(data)?data:Buffer.from(data),crc=require('node:zlib').crc32(b);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt32LE(crc,14);h.writeUInt32LE(b.length,18);h.writeUInt32LE(b.length,22);h.writeUInt16LE(n.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt32LE(crc,16);c.writeUInt32LE(b.length,20);c.writeUInt32LE(b.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(off,42);
  parts.push(h,n,b);central.push(c,n);off+=30+n.length+b.length;}
 const cd=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(off,16);
 return Buffer.concat([...parts,cd,e]);}
const x=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
function epub(b,cover){const ch=b.chapters.map((c,i)=>[`OEBPS/c${i}.xhtml`,`<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xml:lang="ja"><head><title>${x(c)}</title></head><body><h1>${x(c)}</h1>${PARAS.map(p=>'<p>'+x(p[0])+'</p>').join('')}</body></html>`]);
 const opf=`<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">demo-${x(b.title)}</dc:identifier><dc:title>${x(b.title)}</dc:title><dc:creator>${x(b.author)}</dc:creator><dc:language>ja</dc:language><meta name="cover" content="cover"/></metadata><manifest><item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/>${ch.map((c,i)=>`<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${ch.map((c,i)=>`<itemref idref="c${i}"/>`).join('')}</spine></package>`;
 return zip([['mimetype','application/epub+zip'],['META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],['OEBPS/content.opf',opf],['OEBPS/cover.png',cover],...ch]);}

/* a manga page: panels, simple figures and vertical speech bubbles, painted in the page */
const PAGE_JS=(hue,lines,cover,title)=>`(async()=>{const W=760,H=1080,c=new OffscreenCanvas(W,H),g=c.getContext('2d');const hs=(a,s,l,al=1)=>'hsla('+a+','+s+'%,'+l+'%,'+al+')';
 g.fillStyle='#fbf8f2';g.fillRect(0,0,W,H);g.lineWidth=5;g.strokeStyle='#1a1a1a';
 if(${cover}){let k=g.createLinearGradient(0,0,0,H);k.addColorStop(0,hs(${hue},70,78));k.addColorStop(1,hs(${hue}+40,60,40));g.fillStyle=k;g.fillRect(0,0,W,H);
  g.fillStyle=hs(${hue},40,96,.9);g.beginPath();g.arc(W/2,H*.48,210,0,7);g.fill();g.fillStyle=hs(${hue},50,30);g.beginPath();g.arc(W/2,H*.44,90,0,7);g.fill();g.fillRect(W/2-120,H*.52,240,260);
  g.fillStyle='#fff';g.font='900 74px "Yu Gothic","Meiryo",sans-serif';g.textAlign='center';g.shadowColor='rgba(0,0,0,.45)';g.shadowBlur=12;const t=${JSON.stringify(title)}.split(' ');g.fillText(t[0],W/2,170);g.font='700 40px "Yu Gothic",sans-serif';g.fillText(t[1]||'',W/2,232);}
 else{const P=[[30,30,700,420],[30,470,330,580],[390,470,340,580]];for(const [x,y,w,h] of P){g.fillStyle=hs(${hue},25,92);g.fillRect(x,y,w,h);g.strokeRect(x,y,w,h);}
  g.fillStyle=hs(${hue},30,45);for(const [x,y] of [[200,180],[520,220],[190,760],[560,800]]){g.beginPath();g.arc(x,y,60,0,7);g.fill();g.fillRect(x-60,y+60,120,140);}
  const bub=(x,y,t)=>{g.fillStyle='#fff';g.beginPath();g.ellipse(x,y,72,120,0,0,7);g.fill();g.stroke();g.fillStyle='#111';g.font='600 34px "Yu Gothic","Meiryo",sans-serif';g.textAlign='center';
   t.split('\\n').forEach((col,i,a)=>{[...col].forEach((ch,j)=>g.fillText(ch,x+(a.length-1)*20-i*40,y-60+j*38+30));});};
  const L=${JSON.stringify(lines)};bub(380,140,L[0]);bub(640,620,L[1]);}
 const b=await c.convertToBlob({type:'image/jpeg',quality:.82});const a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);})()`;

async function seed(d){
 const dir=path.join(d.temp,'books');fs.mkdirSync(dir,{recursive:true});const files=[];
 for(const [i,b] of BOOKS.entries()){const f=path.join(dir,'book'+i+'.'+b.kind);
  if(b.kind==='txt')fs.writeFileSync(f,txt(b));
  else{const url=await d.coverURL({title:b.title,hue:b.hue});fs.writeFileSync(f,epub(b,Buffer.from(url.split(',')[1],'base64')));}
  files.push(f);}
 for(const m of COMICS){const pages=[];for(let p=0;p<4;p++)pages.push(['p'+String(p+1).padStart(3,'0')+'.jpg',Buffer.from(await d.evaluate(PAGE_JS(m.hue,m.lines,p===0,m.title)),'base64')]);
  const f=path.join(dir,m.title+'.cbz');fs.writeFileSync(f,zip(pages));files.push(f);}
 const r=await d.service.call({action:'novel_import',paths:files});
 console.log('imported',r.imported.length,'failed',JSON.stringify(r.failed));
 return r.imported;
}

/* ---------- unified search: local is the real service over the imported books, online sources are fixtures ---------- */
const {workKey,volumeKey}=require('../../services/novel/search-all.cjs');
const shape=(title,display=title)=>({workKey:workKey(title),volumeKey:volumeKey(display),workTitle:title.replace(/\s*\d+$/,'')});
const QUERY='図書館';
const ONLINE={
 syosetu:[{id:'n0000demo',title:'星屑の図書館',author:'架空 一葉',format:'web',kind:'novel',language:'ja',finished:false,episodes:48,detail:'放課後の図書館にだけ現れる、不思議な閲覧室の物語。',url:'',hue:[232,55]},
  {id:'n0001demo',title:'図書館の魔女見習い',author:'架空 しおり',format:'web',kind:'novel',language:'ja',finished:true,episodes:112,detail:'魔法書だらけの図書館で働くことになった少女の日々。',url:'',hue:[150,40]}],
 bangumi:[1,2,3].map(n=>({id:'bgm-demo-'+n,title:'星屑の図書館 '+n,author:'架空 一葉',format:'catalog',kind:'novel',language:'ja',finished:null,year:String(2023+n),detail:'',volumes:'3',hue:[232+n*12,55]})),
 aozora:[{id:'aozora-demo',title:'図書館の夜',author:'架空 文吾',format:'txt',kind:'novel',language:'ja',detail:'短編',hue:[30,35]}],
 'jump-plus':[{id:'jp-demo',title:'星屑の図書館',author:'架空 一葉 / 作画 架空 ルリ',format:'web',access:'external',kind:'comic',language:'ja',detail:'第1話 無料公開中',hue:[262,50]}]};
const NAMES={aozora:'青空文庫','jump-plus':'少年ジャンプ＋'};
function onlineItems(source){return (ONLINE[source]||[]).map(raw=>{const {hue,...it}=raw;const readable=!['wish','catalog'].includes(it.format);
 return {...it,source,group:'online',...(NAMES[source]?{name:NAMES[source]}:{}),cover:'demo:'+it.id,coverFrom:{source},...shape(it.title),volume:Number(/(\d+)$/.exec(it.title)?.[1])||null,volumes:it.volumes||'',
  readable,relevance:(it.title.includes('星屑')?400:200)+(readable?20:0),access:!readable?'catalog':it.access||'direct',...(!readable?{reason:'no_content'}:{}),
  ...(it.format==='catalog'?{task:{kind:'catalog',bookKind:'novel',provider:source,id:it.id,title:it.title,author:it.author}}:{task:{kind:source,id:it.id}})};});}

/* 发现 → 排行: a syosetu chart, Aozora Bunko (public-domain works of the chosen author) and Shōnen Jump+ free chapters; chart and Jump+ titles are invented */
const RANK=[['夜明けのパン屋と七人の魔女','架空 小麦',212,false,[30,60]],['転生したら図書委員だった件','架空 栞',87,false,[232,55]],['雪国の郵便配達人','架空 白','',true,[200,40]],['星を数える竜と少女','架空 星乃',154,true,[270,50]],
 ['放課後の錬金術師','架空 柚子',63,false,[120,40]],['海辺の街の時計職人','架空 潮',41,false,[190,55]]].map(([title,author,episodes,finished,hue],i)=>({id:'n900'+i+'dm',title,author,episodes,short:episodes==='',finished,hue}));
const AOZORA=[['坊っちゃん',''],['こころ','上 先生と私'],['三四郎',''],['夢十夜',''],['草枕','']];
const JUMP=[['架空探偵ミナト','架空 碧'],['ほしぞら観測部','架空 ルリ'],['放課後ドロップス','架空 夏芽']];
function rankingItems(req){const day=864e5;
 if(req.source==='syosetu')return RANK.map(({hue,...it})=>({...it,source:'syosetu',group:'online',format:'web',kind:'novel',language:'ja',url:'',coverFrom:{source:'syosetu',title:it.title,author:it.author},task:{kind:'syosetu',id:it.id},readable:true,access:'direct'}));
 if(req.source==='aozora')return AOZORA.map(([title,detail],i)=>({id:'az-'+i,title,author:String(req.query||''),detail,format:'txt',source:'aozora',name:'青空文庫',kind:'novel',group:'online',language:'ja',task:{kind:'aozora',id:'az-'+i},readable:true,access:'direct'}));
 return JUMP.map(([title,author],i)=>({id:'jp-'+i,title,author,url:'',start:Date.now()-day*(i+1),end:Date.now()+day*(6-i),format:'web',access:'external',source:'jump-plus',name:'少年ジャンプ＋',kind:'comic',group:'online',language:'ja',readable:true}));}

/* web-novel reader: the work and its chapters are fixtures; the 日中 pairing of every line is the real aligner (services/novel/webnovel/align.cjs) */
const aligner=require('../../services/novel/webnovel/align.cjs');
const WEB=RANK[1];
const WEB_CH=['第一話 閉館後の司書','第二話 星形の貸出カード','第三話 夜だけの閲覧室','第四話 迷子の栞','第五話 先輩の秘密'];
const ZH_CH=['第一话 闭馆后的图书管理员','第二话 星形的借阅卡','第三话 只在夜晚开放的阅览室','第四话 迷路的书签','第五话 学姐的秘密'];
const webWork=()=>({ja:{source:'syosetu',id:WEB.id,title:WEB.title,author:WEB.author,chapters:WEB_CH.map((title,i)=>({id:String(i+1),title,volume:''})),url:''},
 zh:{id:'90001',title:'转生成了图书委员这件事',author:WEB.author,url:'',chapters:ZH_CH.map((title,i)=>({id:String(80000+i),title}))},
 candidates:[],chapters:WEB_CH.map((t,i)=>({zh:i,score:1,sure:true})),manual:false,perfect:true,judged:{},coverage:{}});
async function webChapter(req){const i=Math.max(0,Number(req.chapter)-1);const ja={title:WEB_CH[i],blocks:PARAS.map(p=>({t:'p',text:p[0]})),preface:[],afterword:[],url:'',route:'direct',complete:true};
 const zh=req.only?null:{title:ZH_CH[i],blocks:PARAS.map(p=>({t:'p',text:p[1]})),url:'',route:'direct',complete:true,id:String(80000+i)};
 const align=await aligner.alignChapter(ja.blocks,zh?.blocks||[],{glosses:new Map()});
 return {ja,zh,...(zh?{zhIndex:i}:{}),...(req.only?{only:'ja'}:{}),...(req.tokens===false?{plain:true}:{}),align};}

/* book detail: the book is the imported EPUB; catalogue data, scores and short reviews are fixtures (invented readers and text) */
const ONLINE_INFO={subjectId:1,title:'星屑の図書館',alternate:'星屑图书馆',summary:'只在放学后出现的图书馆阅览室里，借阅卡会把读者带进书中的夜晚。图书委员小栞和总是不抬头的学姐，一本一本地找回被遗忘的故事。（演示用的虚构作品）',
 publisher:'架空文庫',date:'2024-04-10',score:7.9,scale:10,votes:312,matchScore:1,fetchedAt:Date.now()};
const WORLD={syosetu:{recordId:'s1',bookmarks:4820,reviewCount:37,score:null},bookmeter:{recordId:'b1',registrations:1520,reviewCount:86,score:null},
 myanimelist:{recordId:'m1',score:7.81,scale:10,votes:540},anilist:{recordId:'a1',score:78,scale:100,votes:910}};
const REVIEWS=[{id:'r1',author:'夜更かしの栞',text:'閲覧室の描写が静かで好き。先輩との距離が一話ごとに少しずつ縮まっていくのがいい。',rating:{value:9,scale:10},language:'ja'},
 {id:'r2',author:'读书的猫',text:'文字很干净，适合刚开始读原版的人。每章不长，晚上看一两章正好。',rating:{value:8,scale:10},language:'zh'},
 {id:'r3',author:'Hoshikuzu reader',text:'A quiet, warm school story. The library at night is lovely; the mystery is light.',rating:{value:7,scale:10},language:'en'}];

async function main(){
 let demo=null;
 const fixtures={
  novel_search_sources:async()=>({sources:[{id:'local',group:'local'},{id:'syosetu',group:'online'},{id:'bangumi',group:'online'},{id:'aozora',name:'青空文庫',kind:'novel',group:'online'},{id:'jump-plus',name:'少年ジャンプ＋',kind:'comic',group:'online'}]}),
  novel_search_all:async(req,real)=>{if(req.source==='local')return real();if(req.ranking||(req.source==='aozora'&&!String(req.query).includes('図書館')))return {source:req.source,items:rankingItems(req)};if(!ONLINE[req.source])return {source:req.source,items:[],empty:true,reason:'no_content'};return {source:req.source,items:onlineItems(req.source)};},
  novel_detail:async(req,real)=>{const out=await real();const b=out&&out.book;if(!b)return out;
   if(b.localPath)b.localPath='D:\\Books\\'+b.title+'.'+(b.format==='comic'?'cbz':b.format||'epub');
   if(b.title==='星屑の図書館'){b.online={...ONLINE_INFO};b.onlineSources={douban:{title:'星屑图书馆',score:8.3,scale:10,votes:128,url:'',fetchedAt:Date.now()}};b.onlineLookup={pending:false,sources:{}};}
   return out;},
  novel_community_score:async req=>WORLD[req.provider]||null,
  novel_online_reviews:async()=>({available:true,items:REVIEWS,page:1,pages:1,total:REVIEWS.length}),
  game_reviews_summary:async()=>({platforms:[]}),
  novel_web_config:async(req,real)=>{const out=await real().catch(()=>({}));return {...out,enabled:{...(out.enabled||{}),syosetu:true,linovelib:true}};},
  novel_web_work:async()=>webWork(),
  novel_web_chapter:async req=>webChapter(req),
  novel_web_cancel:async()=>({cancelled:false}),
  novel_source_cover:async req=>{const id=String(req.url||'').replace(/^demo:/,'');const it=[...Object.values(ONLINE).flat(),...RANK].find(b=>b.id===id||(!req.url&&b.title===req.title));return it&&demo?{data:await demo.coverURL({title:it.title.replace(/ \d+$/,''),hue:it.hue})}:{data:'',fallback:'plainCover'};},
 };
 const d=await openDemo({games:[],fixtures});demo=d;
 try{
  const imported=await seed(d);
  if(on('shelf')){await d.evaluate(`localStorage.setItem('megulit-novel-view','cover')`);await d.go('home','',800);await d.go('novel','',6000);console.log(await d.shot('bookshelf'));}
  if(on('search')){await d.evaluate(`localStorage.setItem('megulit-novel-view','cover')`);await d.go('home','',800);await d.go('novel','',5000);
   await d.evaluate(`(()=>{const i=document.querySelector('[data-nv-search]');i.focus();i.value=${JSON.stringify(QUERY)};i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
   await sleep(5000);await d.evaluate(`document.querySelectorAll('[data-nv-us-fold]').forEach(f=>{f.open=true;f.dispatchEvent(new Event('toggle'));});1`);await sleep(2500);console.log(await d.shot('book-search'));}
  if(on('reader')){await d.evaluate(`localStorage.setItem('megulit-novel-hub','ranking')`);await d.go('home','',800);await d.go('novel','',4000);
   await d.evaluate(`document.querySelector('[data-nv-discover]').click()`);await sleep(3500);
   await d.evaluate(`document.querySelector('[data-nv-rank-open="1"]').click()`);await sleep(3500);
   await d.evaluate(`document.querySelector('[data-nw-read="0"]').click()`);
   /* the Chinese lines arrive after the Japanese page is laid out */
   for(let i=0;i<40;i++){await sleep(500);if(await d.evaluate(`document.querySelectorAll('.nw-zh').length>0`))break;}
   await sleep(1500);await d.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='知道了'&&x.offsetParent);b&&b.click();return 1;})()`);await sleep(800);await d.clean();console.log(await d.shot('novel-reader'));}
  if(on('detail')){const book=imported.find(b=>b.title==='星屑の図書館')||imported[0];await d.go('home','',800);await d.go('novel','book:'+book.id,7000);
   /* open the Bangumi short reviews, scroll so the card cover, the synopsis and the scores share the frame, light the foil with the pointer */
   await d.evaluate(`(()=>{const p=document.querySelector('[data-review-platform]');p&&p.click();let n=document.querySelector('.nv-detail');while(n&&!(n.scrollHeight>n.clientHeight+10&&/auto|scroll/.test(getComputedStyle(n).overflowY)))n=n.parentElement;(n||document.scrollingElement).scrollTop=78;return 1;})()`);await sleep(1500);
   const c=await d.evaluate(`(()=>{const r=document.querySelector('.nv-detail-cover').getBoundingClientRect();return {x:r.left+r.width*.72,y:r.top+r.height*.3};})()`);await d.hover(c.x,c.y);await sleep(900);
   console.log(await d.shot('book-detail'));}
  if(on('discover')){await d.evaluate(`localStorage.setItem('megulit-novel-hub','ranking')`);await d.go('home','',800);await d.go('novel','',4000);
   await d.evaluate(`document.querySelector('[data-nv-discover]').click()`);await sleep(4000);
   await d.evaluate(`(()=>{const c=document.querySelector('[data-nv-aozora-author]');c&&c.click();return 1;})()`);await sleep(3000);console.log(await d.shot('discover'));}
 }finally{await d.close();}
}
main().catch(e=>{console.error(e);process.exit(1);});
