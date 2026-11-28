'use strict';
/* README screenshots: 文库 (日中对照 reader) and 日报. All content below is invented demo text. Run: node tools/readme-shots/shots-novel-daily.cjs */
const {openDemo,sleep}=require('./lib.cjs');

/* ---------- demo light novels ---------- */
const BOOKS=[
 {id:'novel-0000000000000001',title:'星屑の図書館',author:'架空 一葉',hue:[232,55],chapters:['序章 閉館後の司書','第一章 迷子の栞','第二章 夜だけの閲覧室','第三章 星の貸出票'],chars:84200},
 {id:'novel-0000000000000002',title:'雨の日の探偵部',author:'架空 灯子',hue:[190,60],chapters:['第一話 傘の忘れ物','第二話 消えた part'],chars:61300},
 {id:'novel-0000000000000003',title:'春告げの鍛冶屋',author:'架空 遥',hue:[20,62],chapters:['第一章 炉に灯る火','第二章 旅人の剣'],chars:120900},
 {id:'novel-0000000000000004',title:'午前零時の放送室',author:'架空 澪',hue:[300,48],chapters:['Track 1','Track 2','Track 3'],chars:47800}];
BOOKS[1].chapters[1]='第二話 消えたカセット';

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
const TR=new Map(PARAS);

/* ---------- demo 日报 ---------- */
const hoursAgo=h=>new Date(Date.now()-h*3600e3).toISOString();
const N=(cat,source,sourceId,h,title,summary,hasImg)=>({cat,source,sourceId,date:hoursAgo(h),title,summary,link:'https://news.example.invalid/'+encodeURIComponent(title).slice(0,40),image:hasImg?'IMG':'',sensitive:false,fulltext:false});
const NEWS=[
 N('gal','ゲーム通信社','gtsu',1,'『星降る丘の約束』、発売日を3月14日に決定　体験版も同日配信','Lumière Soft は新作ノベルゲーム『星降る丘の約束』の発売日を発表。主題歌の試聴映像も公開された。',true),
 N('gal','月灯ニュース','tsukiakari',2,'『白鷺と硝子の街』に追加シナリオ　無料アップデートで配信へ','あかね工房は、既存ユーザー向けの追加シナリオを無料で提供すると発表した。',true),
 N('gal','ゲーム通信社','gtsu',4,'青灯舎の新作『潮騒のレター』、予約受付を開始','特典のボイスドラマ CD を含む限定版の内容が明らかになった。',true),
 N('gal','ノベル速報','novelsok',5,'『紅茶と夜明け前』のサウンドトラックが配信開始','全 32 曲を収録。ボーカル曲のインスト版も同時に公開。',false),
 N('gal','月灯ニュース','tsukiakari',7,'『花冠のアルカナ』、キャスト座談会の映像を公開','主要キャスト 5 名による収録後のトークが、公式サイトで視聴できる。',false),
 N('gal','ノベル速報','novelsok',9,'『雨宿りの停留所』、Steam 版の配信日が決定','多言語対応のアップデートを含む。日本語版の購入者向けの特典もあり。',false),
 N('gal','ゲーム通信社','gtsu',12,'『月灯りの図書室』コラボカフェ、来月より都内で開催','作中に登場するメニューを再現。グッズの先行販売も実施する。',false),
 N('gal','月灯ニュース','tsukiakari',20,'『猫とオルゴール』、開発者インタビュー第2弾が公開','音楽制作の裏側と、ルート構成のこだわりについて語られた。',false),
 N('acg','アニメ便り','animetayori',3,'『夏空コンチェルト』テレビアニメ化　来年7月放送','制作スタジオとメインスタッフが解禁された。',true),
 N('acg','アニメ便り','animetayori',8,'劇場版『終電のあとで』、最新予告編を公開','公開日は来春。主題歌アーティストも発表。',false),
 N('ln','ライトノベル新報','lnshinpo',2,'『星屑の図書館』第3巻、来月 10 日に発売決定','夜の閲覧室を舞台にした青春ファンタジー、待望の続巻。特装版には書き下ろし短編が付属。',true),
 N('ln','ライトノベル新報','lnshinpo',6,'『雨の日の探偵部』コミカライズが始動　月刊誌で連載開始','原作イラストレーターが監修に参加。第1話は試し読みが公開中。',true),
 N('ln','文庫通信','bunkotsushin',10,'『春告げの鍛冶屋』シリーズ累計 50 万部を突破','記念フェアと、全巻購入者向けの特典しおりが発表された。',false),
 N('ln','文庫通信','bunkotsushin',14,'『午前零時の放送室』ドラマ CD の出演者が決定','原作 1 巻の内容を再構成した、全 3 話のオリジナル脚本。',false),
 N('ln','ライトノベル新報','lnshinpo',22,'今月の注目新刊ライトノベル、ジャンル別まとめ','学園・異世界・ミステリーの 3 ジャンルから、編集部が選んだ新刊を紹介する。',false)];
const W=(term,reading,kind,gloss,traffic,headline)=>({term,kind,reading,gloss,glossFrom:kind==='word'?'dict':'ai',traffic,headline,url:'https://news.example.invalid/w/'+encodeURIComponent(term),source:'ゲーム通信社'});
const WORDS=[
 W('発売日','はつばいび','word','发售日','20万+',''),
 W('星降る丘の約束','','work','（虚构）视觉小说新作','10万+','『星降る丘の約束』発売日が決定'),
 W('体験版','たいけんばん','word','试玩版；体验版','10万+',''),
 W('予約特典','よやくとくてん','word','预订特典','5万+',''),
 W('追加シナリオ','ついかしなりお','word','追加剧本','5万+',''),
 W('主題歌','しゅだいか','word','主题曲','5万+',''),
 W('限定版','げんていばん','word','限定版','2万+',''),
 W('夏空コンチェルト','','work','（虚构）作品名','2万+','テレビアニメ化が発表'),
 W('累計','るいけい','word','累计','2万+',''),
 W('書き下ろし','かきおろし','word','（为本书）新写的作品','1万+',''),
 W('コミカライズ','','word','漫画化','1万+',''),
 W('試し読み','ためしよみ','word','试读','1万+',''),
 W('座談会','ざだんかい','word','座谈会','1万+',''),
 W('配信開始','はいしんかいし','word','开始配信','1万+',''),
 W('続巻','ぞっかん','word','续卷','5000+',''),
 W('司書','ししょ','word','图书管理员','5000+',''),
 W('閲覧室','えつらんしつ','word','阅览室','5000+',''),
 W('劇場版','げきじょうばん','word','剧场版','5000+',''),
 W('青灯舎','','org','（虚构）游戏厂商','2000+',''),
 W('特装版','とくそうばん','word','特装版','2000+','')];

const ART_JS=hue=>`(async()=>{const [h,s,W,H]=${JSON.stringify([...hue,480,680])};const c=new OffscreenCanvas(W,H),x=c.getContext('2d');const hs=(a,b,l,al=1)=>'hsla('+((a%360+360)%360)+','+b+'%,'+l+'%,'+al+')';
 let k=x.createLinearGradient(0,0,0,H);k.addColorStop(0,hs(h,s,76));k.addColorStop(.6,hs(h+30,s,56));k.addColorStop(1,hs(h+60,s+8,26));x.fillStyle=k;x.fillRect(0,0,W,H);
 x.fillStyle=hs(h+10,s,94,.9);x.beginPath();x.arc(W*.66,H*.3,70,0,7);x.fill();
 let seed=h*13+7;const r=()=>(seed=(seed*9301+49297)%233280)/233280;for(let i=0;i<50;i++){x.fillStyle=hs(h,s,92,.3+r()*.4);x.beginPath();x.arc(r()*W,r()*H*.6,1+r()*3,0,7);x.fill();}
 for(let n=0;n<3;n++){x.fillStyle=hs(h+30+n*10,s-8,36-n*9,.92);x.beginPath();x.moveTo(0,H*(.66+n*.08));for(let i=0;i<=8;i++)x.lineTo(W*i/8,H*(.66+n*.08)-30*Math.sin(i*1.3+n+r()*1.2)-r()*26);x.lineTo(W,H);x.lineTo(0,H);x.fill();}
 const b=await c.convertToBlob({type:'image/jpeg',quality:.8});const a=new Uint8Array(await b.arrayBuffer());let t='';for(let i=0;i<a.length;i+=8192)t+=String.fromCharCode(...a.subarray(i,i+8192));return 'data:image/jpeg;base64,'+btoa(t);})()`;

(async()=>{
 const art={covers:[],img:''};
 const fixtures={
  novel_shelf:async()=>({books:BOOKS.map((b,i)=>({id:b.id,title:b.title,author:b.author,category:'',languages:'ja',format:'epub',chapterCount:b.chapters.length,chars:b.chars,source:'local',addedAt:Date.now()-i*864e5,lastOpenedAt:Date.now()-i*3600e3,cover:art.covers[i]||'',progress:i===0?{chapterIdx:0,percent:.18,updatedAt:Date.now()}:null})),totals:{books:BOOKS.length,chapters:11,chars:314200},flowSettings:{}}),
  novel_detail:async req=>{const i=BOOKS.findIndex(b=>b.id===req.id);const b=BOOKS[i<0?0:i];
   if(req.preview)return {seconds:5400,images:[]};
   return {book:{id:b.id,title:b.title,author:b.author,intro:'放課後の図書館にだけ現れる、不思議な閲覧室。（演示用の架空作品）',languages:'ja',format:'epub',chars:b.chars,chapterCount:b.chapters.length,localPath:'',cover:art.covers[i<0?0:i]||'',hasLocalCover:true,online:null,onlineSources:{},onlineLookup:null,addedAt:Date.now()},chapters:b.chapters.map((t,k)=>({idx:k,title:t,chars:Math.round(b.chars/b.chapters.length)})),progress:null};},
  novel_chapter:async req=>({idx:Number(req.index)||0,title:BOOKS[0].chapters[Number(req.index)||0],paragraphs:PARAS.map(p=>p[0]),images:[]}),
  novel_annotate:async()=>({available:false}),
  novel_bookmarks:async()=>[],novel_excerpts:async()=>[],novel_progress_save:async()=>({}),novel_event:async()=>({}),
  daily_translate:async req=>({texts:(req.texts||[]).map(t=>TR.get(t)||''),engine:'app'}),
  daily_view:async()=>({state:'ok',news:{items:NEWS.map(n=>({...n,image:n.image?art.img:''})),sources:[],updatedAt:hoursAgo(.2)},words:{day:new Date().toISOString().slice(0,10),source:'日本の検索トレンド（演示）',words:WORDS,updatedAt:hoursAgo(.2)}})
 };
 const d=await openDemo({fixtures,theme:'dark'});
 try{
  for(const b of BOOKS)art.covers.push(await d.evaluate(ART_JS(b.hue)));
  art.img=await d.evaluate(ART_JS([335,55]));
  const out=[];
  /* ---- 文库: shelf then the reader with 日中对照 ---- */
  await d.evaluate(`localStorage.setItem('megulit-novel-view','cover');localStorage.setItem('megulit-novel-reader',JSON.stringify({bilingual:true,paper:'cream',size:20,turn:'scroll'}))`);
  await d.go('novel','shelf',3000);
  if(process.argv.includes('--shelf'))out.push(await d.shot('novel-shelf'));
  await d.evaluate(`document.querySelector('[data-nv-book]').click()`);await sleep(1800);
  await d.evaluate(`document.querySelector('[data-nv-read]').click()`);await sleep(4000);
  out.push(await d.shot('novel'));
  /* ---- 日报 ---- */
  await d.evaluate(`try{localStorage.setItem('megulit-daily-cat','gal')}catch{}`);
  await d.go('daily','',3500);
  out.push(await d.shot('daily'));
  await d.evaluate(`document.querySelector('[data-dl-cat="ln"]').click()`);await sleep(2200);
  out.push(await d.shot('daily-ln'));
  console.log(JSON.stringify(out,null,1));
 }finally{await d.close();}
})().catch(e=>{console.error(e);process.exit(1);});
