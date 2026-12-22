/* SPDX-License-Identifier: GPL-3.0-or-later
   MeguLit kana module · shared data.
   Words carry a written form (kanji where usual) so the voice goes through MeguLit's dictionary reading
   and UniDic pitch accent instead of guessing prosody from bare hiragana. */
import {tr,lang,gloss,romaLabel,lessonTitle,CONF_TIP_I18N,SOUND_NOTE_I18N} from './i18n.js';
export {romaLabel,lessonTitle};

export const COLS_H='あいうえお',COLS_K='アイウエオ';
/* 清音：null 表示现代日语里没有的位置 */
export const SEION=[
 ['あ','a',['あ','い','う','え','お'],['a','i','u','e','o']],
 ['か','k',['か','き','く','け','こ'],['ka','ki','ku','ke','ko']],
 ['さ','s',['さ','し','す','せ','そ'],['sa','shi','su','se','so']],
 ['た','t',['た','ち','つ','て','と'],['ta','chi','tsu','te','to']],
 ['な','n',['な','に','ぬ','ね','の'],['na','ni','nu','ne','no']],
 ['は','h',['は','ひ','ふ','へ','ほ'],['ha','hi','fu','he','ho']],
 ['ま','m',['ま','み','む','め','も'],['ma','mi','mu','me','mo']],
 ['や','y',['や',null,'ゆ',null,'よ'],['ya',null,'yu',null,'yo']],
 ['ら','r',['ら','り','る','れ','ろ'],['ra','ri','ru','re','ro']],
 ['わ','w',['わ',null,null,null,'を'],['wa',null,null,null,'o']],
 ['ん','n',['ん',null,null,null,null],['n',null,null,null,null]]
];
export const DAKU=[
 ['が','g',['が','ぎ','ぐ','げ','ご'],['ga','gi','gu','ge','go']],
 ['ざ','z',['ざ','じ','ず','ぜ','ぞ'],['za','ji','zu','ze','zo']],
 ['だ','d',['だ','ぢ','づ','で','ど'],['da','ji','zu','de','do']],
 ['ば','b',['ば','び','ぶ','べ','ぼ'],['ba','bi','bu','be','bo']],
 ['ぱ','p',['ぱ','ぴ','ぷ','ぺ','ぽ'],['pa','pi','pu','pe','po']]
];
const YOON_BASE=[['き','k'],['し','sh'],['ち','ch'],['に','ny'],['ひ','hy'],['み','my'],['り','ry'],['ぎ','gy'],['じ','j'],['び','by'],['ぴ','py']];
export const YOON=YOON_BASE.map(([b,c])=>{const ys=['ゃ','ゅ','ょ'],vs=['a','u','o'];const r=['sh','ch','j'].includes(c)?vs.map(v=>c+v):vs.map(v=>c+(c.endsWith('y')?'':'y')+v);return [b,c,ys.map(y=>b+y),r];});

export const ORDER='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'.split('');
export const SEION_LIST=ORDER.slice();
export const DAKU_LIST='がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ'.split('');
export const YOON_LIST=YOON.flatMap(r=>r[2]);

export const toKata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
export const toHira=s=>s.replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
export const isKata=s=>/[ァ-ヺ]/.test(s);

export const ROMA={};for(const set of [SEION,DAKU])for(const row of set)row[2].forEach((k,i)=>{if(k)ROMA[k]=row[3][i];});
YOON.forEach(row=>row[2].forEach((k,i)=>{ROMA[k]=row[3][i];}));
/* 2026-11-28 owner (然后这边的那些拗音啥的呢？？): 特殊音 = 促音「っ」、长音「ー」，加片假名外来词专用的组合 */
export const SPECIAL_H=['っ','ー'];
export const GAIRAI=[['ファ','fa'],['フィ','fi'],['フェ','fe'],['フォ','fo'],['フュ','fyu'],['ティ','ti'],['ディ','di'],['トゥ','tu'],['ドゥ','du'],['デュ','dyu'],
 ['ウィ','wi'],['ウェ','we'],['ウォ','wo'],['イェ','ye'],['ヴァ','va'],['ヴィ','vi'],['ヴ','vu'],['ヴェ','ve'],['ヴォ','vo'],['シェ','she'],['チェ','che'],['ジェ','je'],
 ['ツァ','tsa'],['ツィ','tsi'],['ツェ','tse'],['ツォ','tso']];
export const GAIRAI_LIST=GAIRAI.map(x=>x[0]);
export const SPECIAL_K=['ッ','ー',...GAIRAI_LIST];
GAIRAI.forEach(([k,r])=>{ROMA[toHira(k)]=r;});
ROMA['っ']='(促音)';ROMA['ー']='(长音)';
const plainRoma=k=>ROMA[k]&&!ROMA[k].startsWith('(')?ROMA[k]:'';
/* 一个假名词的平文式罗马字：拗音、外来音整体换写；っ 双写下一个辅音；ー 重复前一个元音 */
export function toRomaji(word){
 const h=toHira(String(word||''));let out='';
 for(let i=0;i<h.length;){
  const two=h.slice(i,i+2);
  if(two.length===2&&plainRoma(two)){out+=plainRoma(two);i+=2;continue;}
  const c=h[i];
  if(c==='っ'){const r=plainRoma(h.slice(i+1,i+3))||plainRoma(h[i+1]||'');out+=r.startsWith('ch')?'t':r[0]||'';i++;continue;}
  if(c==='ー'){const v=out.match(/[aiueo](?=[^aiueo]*$)/);out+=v?v[0]:'';i++;continue;}
  out+=plainRoma(c)||c;i++;
 }
 return out;
}
export const romaOf=k=>ROMA[toHira(k)]||'';

export const ORIGIN_H={あ:'安',い:'以',う:'宇',え:'衣',お:'於',か:'加',き:'幾',く:'久',け:'計',こ:'己',さ:'左',し:'之',す:'寸',せ:'世',そ:'曽',た:'太',ち:'知',つ:'川',て:'天',と:'止',な:'奈',に:'仁',ぬ:'奴',ね:'祢',の:'乃',は:'波',ひ:'比',ふ:'不',へ:'部',ほ:'保',ま:'末',み:'美',む:'武',め:'女',も:'毛',や:'也',ゆ:'由',よ:'与',ら:'良',り:'利',る:'留',れ:'礼',ろ:'呂',わ:'和',を:'遠',ん:'无'};
export const ORIGIN_K={ア:'阿',イ:'伊',ウ:'宇',エ:'江',オ:'於',カ:'加',キ:'幾',ク:'久',ケ:'介',コ:'己',サ:'散',シ:'之',ス:'須',セ:'世',ソ:'曽',タ:'多',チ:'千',ツ:'川',テ:'天',ト:'止',ナ:'奈',ニ:'仁',ヌ:'奴',ネ:'祢',ノ:'乃',ハ:'八',ヒ:'比',フ:'不',ヘ:'部',ホ:'保',マ:'末',ミ:'三',ム:'牟',メ:'女',モ:'毛',ヤ:'也',ユ:'由',ヨ:'与',ラ:'良',リ:'利',ル:'流',レ:'礼',ロ:'呂',ワ:'和',ヲ:'乎',ン:'尓'};

/* [写法, 读音, 中文] */
export const WORD_H={っ:['切手','きって','邮票'],ー:['すごーい','すごーい','好厉害（拖长）'],あ:['雨','あめ','雨'],い:['犬','いぬ','狗'],う:['海','うみ','海'],え:['駅','えき','车站'],お:['音','おと','声音'],か:['傘','かさ','伞'],き:['北','きた','北'],く:['雲','くも','云'],け:['今朝','けさ','今天早上'],こ:['声','こえ','嗓音'],さ:['桜','さくら','樱花'],し:['白','しろ','白色'],す:['寿司','すし','寿司'],せ:['世界','せかい','世界'],そ:['空','そら','天空'],た:['卵','たまご','蛋'],ち:['地図','ちず','地图'],つ:['月','つき','月亮'],て:['手','て','手'],と:['鳥','とり','鸟'],な:['夏','なつ','夏天'],に:['肉','にく','肉'],ぬ:['布','ぬの','布'],ね:['猫','ねこ','猫'],の:['喉','のど','喉咙'],は:['花','はな','花'],ひ:['人','ひと','人'],ふ:['船','ふね','船'],へ:['部屋','へや','房间'],ほ:['星','ほし','星星'],ま:['窓','まど','窗户'],み:['耳','みみ','耳朵'],む:['虫','むし','虫子'],め:['目','め','眼睛'],も:['森','もり','森林'],や:['山','やま','山'],ゆ:['雪','ゆき','雪'],よ:['夜','よる','夜晚'],ら:['来年','らいねん','明年'],り:['林檎','りんご','苹果'],る:['留守','るす','不在家'],れ:['歴史','れきし','历史'],ろ:['廊下','ろうか','走廊'],わ:['私','わたし','我'],を:['本を読む','ほんをよむ','读书（を 是助词）'],ん:['本','ほん','书'],
 が:['学校','がっこう','学校'],ぎ:['銀','ぎん','银'],ぐ:['具合','ぐあい','状况'],げ:['元気','げんき','精神'],ご:['ご飯','ごはん','饭'],ざ:['雑誌','ざっし','杂志'],じ:['時間','じかん','时间'],ず:['ずっと','ずっと','一直'],ぜ:['全部','ぜんぶ','全部'],ぞ:['象','ぞう','大象'],だ:['大丈夫','だいじょうぶ','没关系'],ぢ:['鼻血','はなぢ','鼻血'],づ:['続く','つづく','继续'],で:['電話','でんわ','电话'],ど:['どこ','どこ','哪里'],ば:['場所','ばしょ','地方'],び:['病院','びょういん','医院'],ぶ:['文化','ぶんか','文化'],べ:['弁当','べんとう','便当'],ぼ:['僕','ぼく','我（男性）'],ぱ:['乾杯','かんぱい','干杯'],ぴ:['ぴかぴか','ぴかぴか','闪闪发亮'],ぷ:['天ぷら','てんぷら','天妇罗'],ぺ:['ぺらぺら','ぺらぺら','流利'],ぽ:['散歩','さんぽ','散步'],
 きゃ:['客','きゃく','客人'],きゅ:['九','きゅう','九'],きょ:['今日','きょう','今天'],しゃ:['写真','しゃしん','照片'],しゅ:['宿題','しゅくだい','作业'],しょ:['食事','しょくじ','用餐'],ちゃ:['お茶','おちゃ','茶'],ちゅ:['注意','ちゅうい','注意'],ちょ:['ちょっと','ちょっと','稍微'],にゃ:['にゃあ','にゃあ','喵'],にゅ:['入学','にゅうがく','入学'],にょ:['女房','にょうぼう','妻子（旧）'],ひゃ:['百','ひゃく','一百'],ひゅ:['ひゅう','ひゅう','呼（风声）'],ひょ:['表','ひょう','表'],みゃ:['脈','みゃく','脉搏'],みゅ:['ミュージカル','みゅーじかる','音乐剧'],みょ:['名字','みょうじ','姓氏'],りゃ:['略','りゃく','省略'],りゅ:['竜','りゅう','龙'],りょ:['旅行','りょこう','旅行'],ぎゃ:['逆','ぎゃく','相反'],ぎゅ:['牛乳','ぎゅうにゅう','牛奶'],ぎょ:['金魚','きんぎょ','金鱼'],じゃ:['じゃあね','じゃあね','回头见'],じゅ:['授業','じゅぎょう','上课'],じょ:['上手','じょうず','擅长'],びゃ:['三百','さんびゃく','三百'],びゅ:['びゅうびゅう','びゅうびゅう','呼呼（风）'],びょ:['病気','びょうき','生病'],ぴゃ:['八百','はっぴゃく','八百'],ぴゅ:['ぴゅう','ぴゅう','嗖'],ぴょ:['ぴょんぴょん','ぴょんぴょん','蹦蹦跳跳']};
export const WORD_K={ッ:['カップ','杯子'],ー:['ケーキ','蛋糕'],ファ:['ファン','粉丝'],フィ:['フィルム','胶卷'],フェ:['カフェ','咖啡馆'],フォ:['フォーク','叉子'],フュ:['フュージョン','融合'],
 ティ:['パーティー','派对'],ディ:['ディナー','晚餐'],トゥ:['タトゥー','纹身'],ドゥ:['ヒンドゥー','印度教'],デュ:['デュエット','二重唱'],ウィ:['ウィンク','眨眼'],ウェ:['ウェブ','网络'],
 ウォ:['ウォーター','水'],イェ:['イェーイ','耶（欢呼）'],ヴァ:['ヴァイオリン','小提琴'],ヴィ:['ヴィーナス','维纳斯'],ヴ:['ラヴ','爱（love）'],ヴェ:['ヴェール','面纱'],ヴォ:['ヴォーカル','主唱'],
 シェ:['シェフ','厨师'],チェ:['チェック','检查'],ジェ:['ジェット','喷气机'],ツァ:['モーツァルト','莫扎特'],ツィ:['—','较少见'],ツェ:['ツェッペリン','齐柏林飞艇'],ツォ:['カンツォーネ','意大利民歌'],ア:['アイス','冰淇淋'],イ:['インク','墨水'],ウ:['ウイルス','病毒'],エ:['エアコン','空调'],オ:['オレンジ','橙子'],カ:['カメラ','相机'],キ:['キス','亲吻'],ク:['クラス','班级'],ケ:['ケーキ','蛋糕'],コ:['コーヒー','咖啡'],サ:['サラダ','沙拉'],シ:['シャツ','衬衫'],ス:['スープ','汤'],セ:['セーター','毛衣'],ソ:['ソファ','沙发'],タ:['タクシー','出租车'],チ:['チーズ','奶酪'],ツ:['ツアー','旅行团'],テ:['テレビ','电视'],ト:['トマト','番茄'],ナ:['ナイフ','刀'],ニ:['ニュース','新闻'],ヌ:['ヌードル','面条'],ネ:['ネクタイ','领带'],ノ:['ノート','笔记本'],ハ:['ハンバーガー','汉堡'],ヒ:['ヒーロー','英雄'],フ:['フォーク','叉子'],ヘ:['ヘリコプター','直升机'],ホ:['ホテル','酒店'],マ:['マスク','口罩'],ミ:['ミルク','牛奶'],ム:['ムード','气氛'],メ:['メール','邮件'],モ:['モデル','模特'],ヤ:['ヤード','码'],ユ:['ユニフォーム','制服'],ヨ:['ヨーグルト','酸奶'],ラ:['ラジオ','收音机'],リ:['リボン','丝带'],ル:['ルール','规则'],レ:['レモン','柠檬'],ロ:['ロボット','机器人'],ワ:['ワイン','葡萄酒'],ヲ:['—','现代几乎只出现在助词「を」的片假名写法里'],ン:['パン','面包'],
 ガ:['ガラス','玻璃'],ギ:['ギター','吉他'],グ:['グラス','玻璃杯'],ゲ:['ゲーム','游戏'],ゴ:['ゴール','终点'],ザ:['ピザ','披萨'],ジ:['ジュース','果汁'],ズ:['チーズ','奶酪'],ゼ:['ゼロ','零'],ゾ:['ゾーン','区域'],ダ:['ダンス','舞蹈'],ヂ:['—','几乎不用'],ヅ:['—','几乎不用'],デ:['デート','约会'],ド:['ドア','门'],バ:['バス','公交车'],ビ:['ビル','大楼'],ブ:['ブログ','博客'],ベ:['ベッド','床'],ボ:['ボール','球'],パ:['パン','面包'],ピ:['ピアノ','钢琴'],プ:['プール','泳池'],ペ:['ペン','笔'],ポ:['ポスト','邮筒'],
 キャ:['キャンプ','露营'],キュ:['キュート','可爱'],キョ:['キョロキョロ','东张西望'],シャ:['シャツ','衬衫'],シュ:['シュート','射门'],ショ:['ショップ','商店'],チャ:['チャンス','机会'],チュ:['チューリップ','郁金香'],チョ:['チョコ','巧克力'],ニャ:['ニャー','喵'],ニュ:['ニュース','新闻'],ニョ:['—','较少见'],ヒャ:['—','较少见'],ヒュ:['ヒューズ','保险丝'],ヒョ:['ヒョウ','豹'],ミャ:['ミャンマー','缅甸'],ミュ:['ミュージック','音乐'],ミョ:['—','较少见'],リャ:['—','较少见'],リュ:['リュック','背包'],リョ:['—','较少见'],ギャ:['ギャグ','搞笑段子'],ギュ:['—','较少见'],ギョ:['ギョーザ','饺子'],ジャ:['ジャム','果酱'],ジュ:['ジュース','果汁'],ジョ:['ジョギング','慢跑'],ビャ:['—','较少见'],ビュ:['ビュー','景观'],ビョ:['—','较少见'],ピャ:['—','较少见'],ピュ:['ピューレ','果泥'],ピョ:['—','较少见']};

export const CONF_GROUPS=[['あ','お','め'],['い','り'],['う','ら','つ'],['さ','き','ち'],['ぬ','め'],['ね','れ','わ'],['る','ろ'],['は','ほ','ま'],['こ','に'],['し','つ'],['そ','ろ'],['シ','ツ'],['ソ','ン'],['ク','ケ','タ'],['ウ','ワ','フ'],['ア','マ'],['ヌ','ス'],['ユ','コ'],['チ','テ'],['ナ','メ'],['ノ','ソ'],['ロ','コ']];
export const CONF_TIP={'シ-ツ':'シ 的两点竖向排列、末笔从左下往右上挑；ツ 的三笔都向下，末笔从右上往左下撇','ソ-ン':'ソ 两笔都从上往下；ン 第二笔从左下往右上挑','ク-ケ-タ':'ク 只有两笔；タ 在 ク 里多一点；ケ 第三笔是长竖','ね-れ-わ':'三者左边都是「ノ+竖」，右边分别收成小圈、向上挑、圆弧','ぬ-め':'ぬ 末尾有小圈，め 没有','る-ろ':'る 末尾有小圈，ろ 没有','あ-お-め':'お 右上有一点，没有封闭的竖笔交叉；め 没有横线','さ-き-ち':'さ、き 都有横，き 多一横；ち 是 さ 的左右镜像','は-ほ-ま':'ほ 顶部封口；ま 没有左边的竖','い-り':'り 右笔更长；い 左笔更长','ウ-ワ-フ':'ウ 顶部有点；ワ 有左竖；フ 只有一笔','ア-マ':'ア 第二笔向下撇；マ 第二笔是短点','ヌ-ス':'ヌ 比 ス 多一个点','ユ-コ':'ユ 底横向右伸出；コ 是封闭的直角','チ-テ':'チ 顶部是撇；テ 顶部是短横','ナ-メ':'ナ 横＋撇；メ 两笔交叉成 X','こ-に':'に 左边多一竖','し-つ':'し 竖向弯；つ 横向弯','そ-ろ':'そ 顶部有折返','う-ら-つ':'う 顶部是点；ら 顶部是点且左侧有竖；つ 只有一笔','ノ-ソ':'ソ 比 ノ 多左上一点','ロ-コ':'ロ 四边封闭；コ 左边开口'};
export const CONFUSE=new Set(CONF_GROUPS.flat());
/* the tip and the pronunciation note in the interface language (Chinese is the source above) */
const tipOf=key=>{const l=lang();return (l==='zh'?CONF_TIP:CONF_TIP_I18N[l])[key]||'';};
export const soundNote=k=>{const l=lang();return (l==='zh'?SOUND_NOTE:SOUND_NOTE_I18N[l])[k]||'';};
export function confusables(k){for(const g of CONF_GROUPS)if(g.includes(k))return {g,tip:tipOf(g.join('-'))};return null;}
export const SOUND_NOTE={し:'读 shi，不是 si',ち:'读 chi，不是 ti',つ:'读 tsu，不是 tu',ふ:'读 fu，介于 f 和 h 之间，双唇轻吹',ら:'ら行 的辅音介于 l 和 r 之间，舌尖轻弹一下',を:'读 o，与 お 同音；现代只作助词',ん:'唯一一个单独的鼻音，不能放在词首',じ:'与 ぢ 同音（ji）',ず:'与 づ 同音（zu）',ぢ:'与 じ 同音，只在少数词里出现',づ:'与 ず 同音，只在少数词里出现',は:'作助词时读 wa',へ:'作助词时读 e'};

/* 课程：一行一课；わ行 与 ん 合成一课 */
const lessonRows=[...SEION.slice(0,9).map(r=>[r[0]+'行',r[2].filter(Boolean)]),['わ行 · ん',['わ','を','ん']]];
/* 拗音两行一课（りゃ行 单独一课） */
const yoonPairs=[[0,1],[2,3],[4,5],[6],[7,8],[9,10]];
/* 促音・长音的课用最小对立词来练：听出 きって 和 きて、ビール 和 ビル 的区别。[词, 对照, 中文] */
const PAIRS_H=[['きって','きて','邮票 / 来'],['さっき','さき','刚才 / 前端'],['もっと','もと','更加 / 原本'],['いった','いた','去了 / 在'],
 ['おばあさん','おばさん','奶奶 / 阿姨'],['おじいさん','おじさん','爷爷 / 叔叔'],['ゆうき','ゆき','勇气 / 雪'],['すごーい','すごい','好厉害（拖长）/ 厉害']];
const PAIRS_K=[['ビール','ビル','啤酒 / 大楼'],['カップ','カプ','杯子'],['ベッド','ベド','床'],['ネット','ネト','网络'],
 ['コーヒー','コヒ','咖啡'],['ケーキ','ケキ','蛋糕'],['スーパー','スパ','超市'],['サッカー','サカ','足球']];
/* 已有的 25 课 id 和顺序不变（进度按 id 记），新课只接在后面 */
export const LESSONS=[
 ...lessonRows.map(([t,ks],i)=>({id:'h'+i,script:'h',cat:'seion',title:t,kana:ks})),
 ...lessonRows.map(([t,ks],i)=>({id:'k'+i,script:'k',cat:'seion',title:i===9?'ワ行 · ン':toKata(ks[0])+'行',kana:ks.map(toKata)})),
 ...DAKU.map((r,i)=>({id:'d'+i,script:'h',cat:'daku',title:r[0]+'行',kana:r[2]})),
 ...DAKU.map((r,i)=>({id:'dk'+i,script:'k',cat:'daku',title:toKata(r[0])+'行',kana:r[2].map(toKata)})),
 ...yoonPairs.map((rows,i)=>({id:'y'+i,script:'h',cat:'yoon',title:rows.map(r=>YOON[r][2][0]+'行').join(' · '),kana:rows.flatMap(r=>YOON[r][2])})),
 ...yoonPairs.map((rows,i)=>({id:'yk'+i,script:'k',cat:'yoon',title:rows.map(r=>toKata(YOON[r][2][0])+'行').join(' · '),kana:rows.flatMap(r=>YOON[r][2].map(toKata))})),
 {id:'s0',script:'h',cat:'special',title:'促音 · 长音',kana:['っ','ー'],pairs:PAIRS_H},
 {id:'sk0',script:'k',cat:'special',title:'促音 · 长音',kana:['ッ','ー'],pairs:PAIRS_K},
 {id:'sk1',script:'k',cat:'special',title:'外来音 · ファ ティ',kana:['ファ','フィ','フェ','フォ','フュ','ティ','ディ']},
 {id:'sk2',script:'k',cat:'special',title:'外来音 · ウィ トゥ',kana:['ウィ','ウェ','ウォ','イェ','トゥ','ドゥ','デュ']},
 {id:'sk3',script:'k',cat:'special',title:'外来音 · ヴァ シェ',kana:['ヴァ','ヴィ','ヴ','ヴェ','ヴォ','シェ','チェ','ジェ']},
 {id:'sk4',script:'k',cat:'special',title:'外来音 · ツァ',kana:['ツァ','ツィ','ツェ','ツォ']}
];
export const CATS=['seion','daku','yoon','special'];
/* 一类假名在某种文字下的全部格子（'' = 空位），首页熟悉度板和课程进度都按它数 */
export function boardOf(cat,script){
 const k=script==='k';
 if(cat==='seion'){const g='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもや　ゆ　よらりるれろわ　　　をん';return [...(k?toKata(g):g)].map(c=>c==='　'?'':c);}
 if(cat==='daku')return DAKU_LIST.map(c=>k?toKata(c):c);
 if(cat==='yoon')return YOON_LIST.map(c=>k?toKata(c):c);
 if(!k)return [...SPECIAL_H];
 const col=(...a)=>[...a,'','','','',''].slice(0,5);
 return [...col('ッ','ー'),...col('ファ','フィ','フェ','フォ','フュ'),...col('ティ','ディ','トゥ','ドゥ','デュ'),...col('ウィ','ウェ','ウォ','イェ'),
  ...col('ヴァ','ヴィ','ヴ','ヴェ','ヴォ'),...col('シェ','チェ','ジェ'),...col('ツァ','ツィ','ツェ','ツォ')];
}

export function hintOf(k){
 const t=tr('hint');
 const h=k.length===1&&/[゠-ヿ]/.test(k);
 const parts=[];const o=h?ORIGIN_K[k]:ORIGIN_H[k];
 if(o)parts.push(h?t.originK(o):t.originH(o));
 const base=toHira(k);const daku='がぎぐげござじずぜぞだぢづでどばびぶべぼ'.indexOf(base),handa='ぱぴぷぺぽ'.indexOf(base);
 if(daku>=0)parts.push(t.daku);if(handa>=0)parts.push(t.handa);
 const small={ゃ:'や',ゅ:'ゆ',ょ:'よ'};
 if(base.length===2&&small[base[1]])parts.push(t.yoon(k[0],k[1],romaOf(k),romaOf(k[0]),ROMA[small[base[1]]]));
 if(GAIRAI_LIST.includes(k))parts.push(k==='ヴ'?t.vu:t.gairai(k[0],k[1],romaOf(k)));
 if(base==='っ')parts.push(t.sokuon(k));
 if(k==='ー')parts.push(t.choon);
 const c=confusables(k);if(c&&c.tip)parts.push(c.tip);
 if(SOUND_NOTE[base])parts.push(soundNote(base));
 return parts.join(tr('common').sentence);
}
/* 一个假名的例词：[写法, 读音, 释义]（片假名例词用外来语，写法即读音）；释义跟界面语言（日文界面不给） */
export function wordOf(k){
 if(/[゠-ヿ]/.test(k)){const w=WORD_K[k];if(w&&w[0]!=='—')return [w[0],w[0],gloss(w[1])];return null;}
 const w=WORD_H[k];return w&&w[0]!=='—'?[w[0],w[1],gloss(w[2])]:null;
}

/* 游戏里常见的词，用来在你的游戏文本里找例句（只收常见的假名写法） */
export const GAME_WORDS=['ありがとう','あなた','あの','あれ','いい','いいえ','いや','いつも','いっしょ','うん','うそ','うれしい','ええ','えっと','おはよう','おい','おやすみ','おかえり','かわいい','かな','きっと','きみ','けど','ここ','こっち','こんな','こんにちは','さあ','さっき','さようなら','すごい','すき','すこし','すみません','せんぱい','そう','そっか','そんな','それ','たぶん','ただいま','だめ','だって','ちょっと','ちゃんと','つまり','ですね','どう','どうして','ところ','とにかく','なに','なんで','なんか','ね','ねえ','のに','はい','はやく','ひとり','ふたり','べつに','ほら','ほんと','ほんとう','まあ','まだ','また','みんな','もう','もしかして','やっぱり','やめて','ゆっくり','よかった','よろしく','わたし','わかった','わからない','ありがと','すまない','ごめん','ごめんなさい','だいじょうぶ','がんばって','どこ','ぜんぜん','じゃあ','ばか','ぼく','でも','ずっと','ぜったい','ぱんつ'].filter(w=>w!=='ぱんつ');

/* ---------- 达成率 ----------
   每道题是一个音符：普通假名 = TAP（1 分），易混假名 = BREAK（5 分）。
   判定：答错 / 超时 = MISS；用了提示 = GOOD；答对再按用时分 CRITICAL PERFECT / PERFECT / GREAT。
   基础 100%：CRITICAL PERFECT、PERFECT 满分，GREAT ×0.8，GOOD ×0.5（BREAK 的 GOOD ×0.4）。
   额外 1%：所有 BREAK 的平均奖励 × 1%（CRITICAL 1、PERFECT 0.75、GREAT 0.4、GOOD 0.3）；没有 BREAK 时按全部题目算。
   满分 101.0000%。 */
export const JUDGES=['CRITICAL PERFECT','PERFECT','GREAT','GOOD','MISS'];
/* BREAK 只给最容易认错的几组，不让整行都变成 BREAK */
export const BREAK_SET=new Set(['シ','ツ','ソ','ン','ク','ケ','タ','ぬ','め','ね','れ','わ','る','ろ']);
export const isBreak=k=>BREAK_SET.has(k);
export function judge(l){
 if(!l.ok)return 'MISS';
 if(l.hint)return 'GOOD';
 const f=l.limit?l.t/l.limit:null;
 if(f!==null)return f<=0.35?'CRITICAL PERFECT':f<=0.6?'PERFECT':'GREAT';
 return l.t<=2?'CRITICAL PERFECT':l.t<=4?'PERFECT':'GREAT';
}
const BASE={'CRITICAL PERFECT':1,PERFECT:1,GREAT:0.8,GOOD:0.5,MISS:0},BASE_BREAK={'CRITICAL PERFECT':1,PERFECT:1,GREAT:0.8,GOOD:0.4,MISS:0},BONUS={'CRITICAL PERFECT':1,PERFECT:0.75,GREAT:0.4,GOOD:0.3,MISS:0};
export function achievement(log){
 const counts=Object.fromEntries(JUDGES.map(j=>[j,0]));let got=0,max=0,bonus=0,breaks=0;
 const rows=log.map(l=>{const j=judge(l),br=l.brk??isBreak(l.show),w=br?5:1;counts[j]++;max+=w;got+=w*(br?BASE_BREAK:BASE)[j];if(br){breaks++;bonus+=BONUS[j];}return {...l,judge:j,brk:br};});
 if(!breaks)bonus=rows.reduce((s,r)=>s+BONUS[r.judge],0);
 const basePct=max?got/max*100:0,bonusPct=log.length?bonus/(breaks||log.length):0,raw=basePct+bonusPct,pct=Math.min(101,Math.round(raw*10)/10);
 return {pct,basePct,bonusPct,counts,ap:pct>=101,rows,breaks};
}
/* 2026-11-13 user: 101 = AP (achievement().ap, shown as 惠惠's seal); no letter ranks; max 101, one decimal */
export const fmtPct=p=>Math.max(0,Math.min(101,Number(p)||0)).toFixed(1)+'%';
/* n distinct choices with the target: from pri first, then each fallback list in order; never short while the lists hold enough kana */
export function pickChoices(t,pri,...fb){const o=[];for(const list of [pri,...fb])for(const x of list){if(o.length>=3)break;if(x&&x!==t&&!o.includes(x))o.push(x);}const a=[t,...o];for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]];}return a;}

/* KanjiVG 笔画（109×109）：KanjiVG 没有「ー」和「ヴ」，ー 画一横，ヴ = ウ 加 ブ 的两点濁点 */
const strokeCache=new Map();
async function kvgPaths(ch,base){
 const hex=ch.codePointAt(0).toString(16).padStart(5,'0');
 const txt=await fetch(base+'kanjivg/'+hex+'.svg').then(r=>r.ok?r.text():'').catch(()=>'');if(!txt)return [];
 const doc=new DOMParser().parseFromString(txt,'image/svg+xml');
 return [...doc.querySelectorAll("path[id*='-s']")].sort((a,b)=>+a.id.split('-s')[1]-+b.id.split('-s')[1]).map(p=>p.getAttribute('d'));
}
export function strokesOf(ch,base){
 if(!strokeCache.has(ch))strokeCache.set(ch,ch==='ー'?Promise.resolve(['M16.5,54.5c11,-1.2 47,-2.2 76,-0.6']):
  ch==='ヴ'?Promise.all([kvgPaths('ウ',base),kvgPaths('ブ',base)]).then(([u,b])=>[...u,...b.slice(-2)]):kvgPaths(ch,base));
 return strokeCache.get(ch);
}
