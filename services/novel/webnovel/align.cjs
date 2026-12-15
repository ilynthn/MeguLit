// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 日文原文 ↔ 中文汉化的逐句对齐。读者看到的每一对都必须是真正互译的两句；拿不准的不配。
   三层：
     1. units()      两边切成句子，算出对齐要用的线索（汉字、数字、专名、常用词对照、是不是对白、句末语气、长度）；
                     装了本地辞书时，日文每个词的中文释义也是线索（lexicon()：睨む → 瞪、びくっと → 吓一跳），不联网；
     2. alignUnits() 只看线索做对齐：动态规划（1-1 / 1-2 / 2-1 … / 跳过）跑两遍，第一遍之后从对得上的句子里学出
                     片假名专名 ↔ 中文译名（ギレーヌ ↔ 基列奴），第二遍带着译名再对；再算每一对「换一种配法差多少」。
                     用词线索够强、换不动的是锚点；锚点之间的短句（「はい」「是的。」）只有一种合得上的配法时才配；
                     顺序颠倒的句子（书籍版把旁白挪到对白中间）补上交叉的配对。其余一律按版本差异处理：
                     原文那句没有译文，中文那句不进正文；
     3. alignChapter() 把结果排成阅读页的行，并给出这一话的判定：这份汉化够不够格当这一话的译文（perfect）。
   线索和文字分开，是为了金标准夹具可以只存线索（validation/fixtures/novel-align），不存正文。
   参数都用金标准校准过（tools/novel-align-eval.cjs），改参数前后各跑一遍。 */
const { simplify } = require('../forms.cjs');
const { memo } = require('./match.cjs');

/* ---------- 切句 ---------- */
const OPEN = '「『“‘';
const CLOSE = '」』”’';
const TERMINAL = '。．！？!?';
const TRAIL = '」』”’）)〕】》〉…‥―—─~～';
const WORD = /[\p{L}\p{N}]/u;

/* 一段文字切成句子：[{ start, end }]。
   对白（以引号开头）里的句号也切开，两边的长对白才能逐句对上；句子中间的引用（他说「走！」然后…）和括号里的不切。 */
function sentenceSpans(text) {
  const spans = [];
  let start = 0;
  let paren = 0;
  let quoteAt = -1; // 句子中间打开的引号：里面不切
  let lead = true;
  const push = end => {
    if (end <= start) return;
    if (!WORD.test(text.slice(start, end)) && spans.length) spans.at(-1).end = end;
    else spans.push({ start, end });
    start = end;
    lead = true;
    quoteAt = -1;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\n') { push(i + 1); continue; }
    if (char === '（' || char === '(') paren++;
    else if (char === '）' || char === ')') paren = Math.max(0, paren - 1);
    else if (OPEN.includes(char) && !lead && quoteAt < 0) quoteAt = i;
    else if (CLOSE.includes(char) && quoteAt >= 0) { quoteAt = -1; continue; }
    if (lead && !/[\s　]/.test(char)) lead = OPEN.includes(char) || char === '（' || char === '(';
    if (!TERMINAL.includes(char) || paren || quoteAt >= 0) continue;
    let end = i + 1;
    while (end < text.length && (TERMINAL.includes(text[end]) || TRAIL.includes(text[end]))) end++;
    while (end < text.length && /[ \t　]/.test(text[end])) end++;
    push(end);
    i = end - 1;
  }
  push(text.length);
  if (spans.length > 1 && !WORD.test(text.slice(spans[0].start, spans[0].end))) {
    spans[1].start = spans[0].start;
    spans.shift();
  }
  return spans;
}

/* ---------- 线索 ---------- */
/* 两边都常见、说明不了对应关系的字 */
const COMMON = new Set('的一了是不人我这那在有个也就都说着和她他你为么来去到上下大小中里出会要还没过看'.split(''));
const KANJI_DIGIT = { 〇: 0, 零: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const KANJI_UNIT = { 十: 10, 百: 100, 千: 1000, 万: 10000, 萬: 10000 };
function kanjiNumber(run) {
  if (![...run].some(char => char in KANJI_UNIT)) {
    return run.length > 1 ? Number([...run].map(char => KANJI_DIGIT[char]).join('')) : KANJI_DIGIT[run];
  }
  let total = 0;
  let section = 0;
  let digit = 0;
  for (const char of run) {
    if (char in KANJI_DIGIT) digit = KANJI_DIGIT[char];
    else if (KANJI_UNIT[char] === 10000) { total += (section + digit || 1) * 10000; section = 0; digit = 0; }
    else { section += (digit || 1) * KANJI_UNIT[char]; digit = 0; }
  }
  return total + section + digit;
}
function numbers(text) {
  const out = new Set();
  for (const found of text.matchAll(/\d+(?:\.\d+)?|[〇零一二两兩三四五六七八九十百千万萬]+/g)) {
    const run = found[0];
    if (/\d/.test(run)) { out.add(String(Number(run))); continue; }
    /* 单个的「一」「二」「两」到处都是（一个、一番、没两下），不当数字 */
    if (/^[一二两兩万萬]$/.test(run)) continue;
    const value = kanjiNumber(run);
    if (Number.isFinite(value)) out.add(String(value));
  }
  return out;
}

/* 日文和中文用词不同、汉字对不上的常用词：[日文, 中文]。没装本地辞书时全靠它；和汉字重合一样按稀有程度计分。
   SOFT 是代词、连词、副词、应答这类哪句话里都可能有的词：能加分，但不能单凭它们认定两句讲的是同一件事 */
/* 中文那一栏里和日文同一个汉字的单字（開く：开、泣く：泣）去掉：那已经算在「汉字相同」里了，不重复算；去完没剩的整条不要 */
const pairs = list => list.flatMap(([ja, zh]) => {
  const same = new Set(simplify(ja).match(/\p{Script=Han}/gu) || []);
  const rest = zh.split('|').filter(word => !(word.length === 1 && same.has(word)));
  return rest.length ? [[new RegExp(ja, 'u'), new RegExp(rest.join('|'), 'u')]] : [];
});
const SOFT = pairs([
  ['はい(?![らりるれっ])|ええ(?=[、。！…」]|$)|うん(?=[、。！…」]|$)|うむ', '是的|好的|是[。！，、」]|嗯|对[。！，啊]|没错|好[。！，、」]'],
  ['いいえ|いえ(?=[、。！…」]|$)|いや(?=[、。！…」，]|$)', '不[，。、！…」]|不是|不对|没有|不用|哪里'],
  ['な[にん](?=[だかをがでのもとて？?…、。」]|$)|何(?![度回人年日時处處])', '什么|啥|怎么|为何|几|哪'],
  ['だれ|誰', '谁'], ['どこ|何処', '哪里|哪儿|何处|哪边|在哪|去哪|哪间'],
  ['なぜ|どうして|なんで', '为什么|为何|怎么会|为啥|怎会|干嘛'],
  ['どう(?=[だかしすなやで？?…、。」]|$)', '怎么|如何|怎样'],
  ['たぶん|多分|おそらく|恐らく', '大概|可能|也许|或许|恐怕|应该'],
  ['きっと|必ず|かならず|絶対', '一定|肯定|绝对|必定|必须'], ['もちろん|勿論', '当然'],
  ['ちょっと|少し|すこし', '有点|稍微|一下|一点|些'],
  ['まだ|未だ', '还'], ['もう(?!少)', '已经|再|快|够'], ['また(?![はたで])|再び', '又|再|还'],
  ['だから|なので|それで', '所以|因此|因为|于是'],
  ['しかし|でも|けど|けれど|だが|ところが', '不过|但是|可是|然而|但|只是|虽然'],
  ['そして|それから|その後|そのあと', '然后|接着|之后|而且|后来|随后|于是'],
  ['ここ|此処|こちら|こっち', '这里|这儿|这边|此处'], ['そこ|あそこ|そちら|あちら|むこう|向こう', '那里|那儿|那边'],
  ['私|わたし|あたし|俺|おれ|僕|ぼく|わし|自分', '我|自己'],
  ['あなた|貴方|君(?![主臨])|きみ|お前|おまえ|貴様|てめえ|あんた', '你|您'],
  ['彼女', '她'], ['彼(?!女)|あいつ|こいつ|そいつ', '他|那家伙|这家伙'],
  ['みんな|皆|全員', '大家|所有人|全员|各位|都'],
  ['今(?![日年月週回度後])|いま(?![しさ])', '现在|如今|目前|刚|此刻|这时'],
]);
const SOLID = pairs([
  ['ちが[うっいわ]|違[うっいわ]', '不是|不对|不一样|错|并非|不同|不[。！，、」]'],
  ['ありがと|感謝', '谢'], ['ごめん|すま[んなね]|すみま|申し訳|悪かった', '抱歉|对不起|不好意思|失礼|歉'],
  ['わか[らりるっん]|分か[らりるっん]|判[らりるっ]|解[らりるっ]', '知道|明白|懂|了解|理解|清楚|晓得'],
  ['でき[るたなま]|出来', '能|会|可以|办到|做到|完成|办得|办法'],
  ['お願い|おねがい|頼[むみん]|たの[むみん]', '拜托|请|求|麻烦|委托|靠'],
  ['待[ってちつ]|まって', '等'], ['本当|ほんと|マジ', '真'],
  ['大丈夫|だいじょうぶ', '没问题|没事|不要紧|不用担心|没关系|还好|放心'],
  ['だめ|ダメ|駄目|いけな[いか]', '不行|不可以|不能|没用|不要|糟'],
  ['やめ[てろるよ]|よせ', '住手|停|别|算了|不要'], ['すご[いくか]|凄', '厉害|惊人|了不起|非常|超'],
  ['今日|きょう', '今天|今日'], ['明日|あした', '明天|明日'], ['昨日', '昨天|昨日'], ['一緒|いっしょ|共に', '一起|一同|共同|陪'],
  ['嫌|いや[だな]|きら[いう]', '讨厌|不要|不愿|厌|嫌'], ['好き|すき(?!ま)', '喜欢|爱'],
  ['怖|こわ[いく]|恐ろし', '怕|恐怖|吓'], ['思[いうっわえ]|おも[いうっわ]', '想|觉得|认为|以为|感觉'],
  ['言[いうっわえ]', '说|讲|道|告诉|叫|话'], ['見[るたてえつ]|眺め', '看|见|瞧|望|眼'], ['聞[いくこけか]|訊', '听|问'],
  ['食[べうっ]|喰[うっ]|飯', '吃|饭|餐'], ['飲[むみんめ]', '喝|饮'], ['行[くきっこけ]', '去|走|前往'], ['帰[るりっ]', '回'],
  ['知[らりるっ]', '知道|认识|晓得|了解|听说'], ['教[えわ]', '教|告诉'], ['買[うっいわ]', '买'], ['持[っちつ]', '拿|带|持|有'],
  ['笑', '笑'], ['泣[いくきかけ]|涙', '哭|泣|泪'], ['怒[っりるら]', '生气|怒|发火|骂|气'], ['驚|びっくり', '惊|吓'],
  ['嬉し|うれし|喜', '高兴|开心|喜'], ['悲し', '悲|难过|伤心'], ['楽し', '开心|快乐|愉快|有趣'], ['難し', '难'], ['簡単', '简单|容易'],
  ['早[いくか]|速[いくか]', '快|早'], ['遅[いくか]', '慢|晚|迟'], ['強[いくさか]', '强|厉害'], ['弱[いくさか]', '弱'],
  ['新し', '新'], ['古[いく]', '旧|古|老'], ['子供|こども|子ども|ガキ', '孩子|小孩|小鬼|儿童'],
  ['父|パパ|親父', '父|爸|爹'], ['母|ママ', '母|妈|娘'], ['兄', '哥|兄'], ['姉', '姐'], ['友達|友人|ともだち', '朋友|友人'],
  ['先生', '老师|医生|先生'], ['馬鹿|バカ|ばか|アホ|阿呆', '笨|蠢|傻|瞧不起|白痴|混蛋'], ['金(?![色髪属])|カネ', '钱|金'],
  ['部屋', '房间|屋|室'], ['扉|ドア', '门'], ['手紙', '信'], ['仕事|働', '工作|做事|活'], ['名前', '名字|名'],
  ['顔', '脸|表情|面'], ['頭', '头|脑'], ['声', '声|音|嗓'], ['目(?![的標指])|瞳', '眼|目'], ['時間', '时间|时候|小时'],
  ['場所|ところ|所', '地方|场所|位置|处'], ['町|街', '城|镇|街'], ['館|屋敷', '宅|馆|府'], ['娘', '女儿|姑娘|女孩'], ['息子', '儿子'],
  ['お嬢', '小姐'], ['旦那', '老爷|少爷|主人'], ['執事', '管家'], ['挨拶', '招呼|问候|致意|行礼'], ['礼儀|作法', '礼仪|规矩|礼貌'],
  ['座[っりるら]', '坐'], ['立[っちつ]', '站|立'], ['歩[いくきけ]', '走|步'], ['走[っりる]', '跑|奔'], ['逃[げが]', '逃|跑'],
  ['殴[っるりら]|叩', '打|揍|殴|敲'], ['蹴', '踢'], ['叫[んびぶ]', '叫|喊|吼'], ['呟|つぶや', '嘀咕|低语|喃|自语'],
  ['頷|うなず', '点头'], ['開[けいくか]', '开'], ['閉[めじ]', '关|闭'], ['入[っりるれ]', '进|入'], ['出[てるしたさ]', '出'],
  ['始[まめ]', '开始|始'], ['終[わえ]', '结束|完|终'], ['続[けいくき]', '继续|接着|持续|续'], ['考[えん]', '想|思考|考虑'],
  ['感じ', '感觉|感到|觉得|感'], ['信じ', '信'], ['忘[れ]', '忘'], ['覚[えめ]', '记|醒|学'], ['探[しす]|捜', '找|寻|搜'],
  ['使[っいうわえ]', '用|使'], ['作[っりるら]', '做|作|造|制'], ['書[いくきかけ]', '写'], ['読[んみむめ]', '读|看|念'],
  ['寝|眠', '睡|眠'], ['起[きこ]', '起|醒|发生'], ['死', '死|亡'], ['殺', '杀'], ['生[きま]', '活|生'], ['助[けか]', '帮|救|助'],
  ['守[っるりら]', '保护|守|护'], ['勝[っちつて]', '赢|胜'], ['負[けか]', '输|败|负'], ['戦[っいうわ]', '战|打'],
  ['美し|綺麗|きれい', '美|漂亮'], ['可愛|かわい', '可爱'], ['若[いく]', '年轻|轻'], ['痛[いくみか]', '痛|疼'], ['熱[いく]|暑', '热|烫'],
  ['寒|冷[たえ]', '冷|寒|凉'], ['白[いく]', '白'], ['黒[いく]', '黑'], ['赤[いく]|紅', '红'], ['青[いく]', '蓝|青'],
]);

const KANA_OR_HAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/gu;
const size = text => Math.max(1, (text.match(KANA_OR_HAN) || []).length + (text.match(/[A-Za-z0-9]/g) || []).length * 0.5);

/* 记号的第一个字母是它的种类：
     u 汉字  b 相邻两个汉字  # 数字  a 拉丁字母词  h 内置词表（实词）  g 辞书释义（实词）  n 学到的专名   —— 实在的线索
     s 内置词表（SOFT）  f 辞书释义（代词、连词、副词…）                                               —— 只能加分
   g / f 没对上不算缺线索：译者未必用辞书上的那个词 */
const solidToken = token => 'ub#ahgn'.includes(token[0]);
const bonusToken = token => token[0] === 'g' || token[0] === 'f';

/* 同一句在一次阅读里要对齐好几回（只要原文的请求、带中文版的请求、预取下一话、候选章各比一次）：
   一句的线索按「语言 + 原文」记下来只算一次（match.cjs 的 memo，到上限整个清掉）。
   tokens 之后会被并进辞书和专名的记号（lexicon、prepare），每次给一份新的 */
const featuresOnce = memo(key => featuresOf(key.slice(3), key.slice(0, 2)));
const features = (text, lang) => {
  const saved = featuresOnce(lang + '\u0000' + text);
  return { ...saved, tokens: [...saved.tokens] };
};

/* 一句的线索：tokens 是不透明的记号（两边相等才算对上），夹具里除了第一个字母都换成哈希 */
function featuresOf(text, lang) {
  const plain = String(text).normalize('NFKC');
  const folded = simplify(plain);
  const tokens = new Set();
  for (const run of folded.match(/\p{Script=Han}+/gu) || []) {
    const chars = [...run];
    chars.forEach((char, index) => {
      if (!COMMON.has(char)) tokens.add('u' + char);
      if (index) tokens.add('b' + chars[index - 1] + char);
    });
  }
  for (const value of numbers(folded)) tokens.add('#' + value);
  for (const word of plain.toLowerCase().match(/[a-z][a-z0-9]+/g) || []) tokens.add('a' + word);
  const own = lang === 'ja' ? 0 : 1;
  const source = lang === 'ja' ? plain : folded;
  SOFT.forEach((pair, index) => { if (pair[own].test(source)) tokens.add('s' + index); });
  SOLID.forEach((pair, index) => { if (pair[own].test(source)) tokens.add('h' + index); });
  /* 专名：片假名词（日文）要从对得上的句子里学出中文译名，先单独记下 */
  const names = lang === 'ja' ? [...new Set(plain.match(/[\p{Script=Katakana}ー]{2,}/gu) || [])] : [];
  /* 标点看原文：NFKC 会把「…」折成三个点 */
  const body = String(text).trim();
  const first = body[0] || '';
  const tail = body.replace(/[」』”’）)〕】》〉\s　]+$/u, '');
  const mood = (/[？?！!]+$/u.exec(tail) || [''])[0];
  const asks = /[？?]/.test(mood);
  const shouts = /[！!]/.test(mood);
  return {
    len: size(plain), tokens: [...tokens], names,
    /* d 对白  p 括号里的心声  n 旁白 */
    kind: OPEN.includes(first) ? 'd' : first === '（' || first === '(' ? 'p' : 'n',
    /* 句末语气：q 问号  e 感叹号  x 两个都有（！？）  c 读点（话没说完）
       k 日文没打问号的疑问（〜か。〜だろう。どうした…。汉化常补上问号）  o 其他 */
    end: asks && shouts ? 'x' : asks ? 'q' : shouts ? 'e' : /[、，,]$/u.test(tail) ? 'c'
      : lang === 'ja' && (/(?:か|かな|かい|かね|かしら|だろう|だろ|でしょう|っけ)[。．…‥]*$/u.test(tail) || /何|なに|ナニ|なん[だでのか]|どう|どこ|どれ|どんな|だれ|誰|いつ|なぜ/u.test(tail)) ? 'k' : 'o',
    hush: /^[「『“‘（(]?[…‥―—─]/u.test(body),
    opens: OPEN.includes(first), closed: CLOSE.includes(body.at(-1) || ''),
  };
}

/* blocks → 句子单位。
   日文（网络连载）一行一个 <p>，一句话常被换行断开：以读点结尾的行和下一行算同一句（pieces 记下每一行，排版时各占一行）。
   中文一段里的每一句是一个单位；gap（哔哩轻小说没给全的地方）单独占一个单位。
   glossOf(日文的一句) → [[词的原形, [中文释义词…], 是不是实词]…]，装了本地辞书时由调用方给 */
function units(blocks, lang, { glossOf } = {}) {
  const out = [];
  let quote = false; // 上一句的引号还没关：这一句还是对白
  let joinable = null;
  let gapBefore = false;
  const glosses = piece => (lang === 'ja' && glossOf && glossOf(piece.text)) || [];
  blocks.forEach((block, index) => {
    if (block.t === 'gap') { out.push({ gap: true, para: index }); joinable = null; quote = false; return; }
    if (block.t !== 'p' || !WORD.test(block.text)) { if (block.t !== 'img') { joinable = null; quote = false; gapBefore = true; } return; }
    for (const span of sentenceSpans(block.text)) {
      const text = block.text.slice(span.start, span.end);
      const piece = { block: index, start: span.start, end: span.end, text };
      if (lang === 'ja' && joinable && joinable.pieces.at(-1).block === index - 1 && span.start === 0) {
        joinable.pieces.push(piece);
        joinable.glosses.push(...glosses(piece));
        joinable.text += text.replace(/^[\s　]+/, '');
        Object.assign(joinable, features(joinable.text, lang), { kind: joinable.kind });
        quote = joinable.kind === 'd' && !joinable.closed;
        if (joinable.end !== 'c') joinable = null;
        continue;
      }
      const unit = { pieces: [piece], text, para: index, fresh: gapBefore, glosses: glosses(piece), ...features(text, lang) };
      gapBefore = false;
      if (quote && unit.kind !== 'd') unit.kind = 'd';
      /* 对白在一段里说完：引号不会跨段落（汉化）或跨空行（原文） */
      quote = unit.kind === 'd' && !unit.closed;
      out.push(unit);
      joinable = lang === 'ja' && unit.end === 'c' ? unit : null;
    }
    if (lang !== 'ja') quote = false;
  });
  return out;
}

/* 辞书释义 → 可以拿去比对的中文词：去掉括号里的说明，按分号、顿号拆开，只留汉字词 */
function glossTerms(definitions) {
  const terms = new Set();
  for (const definition of definitions || []) {
    const plain = simplify(String(definition).normalize('NFKC')).replace(/[(〔【[][^)〕】\]]*[)〕】\]]/g, '');
    for (const part of plain.split(/[;,、/·\s]+/)) if (/^\p{Script=Han}{1,6}$/u.test(part)) terms.add(part);
  }
  return [...terms].slice(0, 16);
}

/* 辞书线索：日文句里的一个词（按原形）记一个记号；中文句里出现它的某个释义词，或者释义里某个少见的字，就记同一个记号
   （睨む「瞪视」→「一瞪」）。哪些字算少见按这一话的中文来数，「看」「人」这种到处都有的字不单独算数 */
function lexicon(ja, zh) {
  const entries = new Map();
  for (const unit of ja) for (const [key, terms, content] of unit.glosses || []) {
    if (!entries.has(key) && terms.length) entries.set(key, { terms, token: (content === false ? 'f' : 'g') + key });
  }
  if (!entries.size) return;
  const texts = zh.map(unit => unit.gap ? '' : simplify(unit.text.normalize('NFKC')));
  const holders = new Map(); // 字 → 含有它的中文句
  texts.forEach((value, j) => {
    for (const char of new Set(value)) {
      if (!holders.has(char)) holders.set(char, []);
      holders.get(char).push(j);
    }
  });
  const rare = Math.max(4, Math.ceil(zh.length * 0.05));
  const hits = zh.map(() => new Set());
  for (const { terms, token } of entries.values()) {
    for (const term of terms) {
      if (term.length === 1) { for (const j of holders.get(term) || []) hits[j].add(token); continue; }
      for (const j of holders.get(term[0]) || []) if (texts[j].includes(term)) hits[j].add(token);
      for (const char of term) {
        const found = holders.get(char);
        if (found && found.length <= rare && !COMMON.has(char)) for (const j of found) hits[j].add(token);
      }
    }
  }
  for (const unit of ja) for (const key of new Set((unit.glosses || []).map(entry => entry[0]))) if (entries.has(key)) unit.tokens.push(entries.get(key).token);
  zh.forEach((unit, j) => { for (const token of hits[j]) unit.tokens.push(token); });
}

/* ---------- 对齐 ---------- */
const P = {
  cap: 4.5,          // 一条线索最多算这么多（nat）
  gloss: 1.2,        // 辞书线索至少要这么稀有才算
  single: 0.5,       // 单个汉字对上只算一半：一个字碰巧相同很常见（所 / 所以），两个字的词对上才扎实
  /* 一句里能对上的线索至少该对上这么大比例，不够的部分扣分（金标准上真正的一对：日文句中位数 0.73、中文句 0.43）；
     并进一组的句子要求更高 */
  need: { ja: 0.25, zh: 0.2, jaGroup: 0.4, zhGroup: 0.3 },
  pair: 0.3,         // 配成一对的门槛
  skip: 0.15,        // 跳过一句
  length: 1.2,       // 长度比（对数）的平方项
  kind: { same: 0.4, narration: 0.2, mixed: -2.5, aside: -0.5 },
  end: { ask: 0.8, askMiss: -0.8, shout: 0.4, shoutMiss: -0.3, soft: 0.3 },
  hush: 0.3,
  /* 多句并成一组：同一句对白里的半句几乎不要钱；整句要带来别的句子没有的线索，否则重罚；
     两段各自说完的对白（两个人说的话）、对白和旁白一般不并；两边都并更贵 */
  merge: { unit: 0.35, apart: 0.3, fragment: 0.1, bare: 1, evidence: 3, speech: 3, mixed: 2, both: 3, wide: 5, tiny: 4 },
  anchor: { lexical: 3, solid: 2, score: 1.5, margin: 0.5 },
  sound: -1,         // 没有锚点那样的线索、只凭语气和长度认下的一对，分数不能低于这个
  detach: 0.8,       // 并进别人那一对的句子挪出来单独配：它和旁边空着的那句对上的线索，至少是它在原来那一对里的这么多
  evidence: { lexical: 1.5, score: 0.8, margin: 0.8 },
  fit: { length: 0.8, run: 8, content: 8 },
  cross: { lexical: 10, solid: 8, score: 1.5, window: 8, ja: 0.4, zh: 0.2, lead: 0.6 },
  island: { each: 1, total: 4 },
  learn: { count: 2, overlap: 0.5 },
  chain: { score: 6, lead: 0.7, drift: 0.2, slack: 8, rare: 4, enough: 3 },
  band: 60,
  /* 动态规划最多算这么多格（每句日文在估计位置前后找的句数由它反推）：平常一话四五百句用不到这个数，结果不受影响；
     几千句的一话算的时间和内存也就封顶了 */
  cells: 240000,
};
const GROUPS = [[1, 1], [1, 2], [2, 1], [1, 3], [3, 1], [2, 2], [2, 3], [3, 2]];
const NEG = -1e15;
const asks = end => end === 'q' || end === 'x';
const shouts = end => end === 'e' || end === 'x';

/* 记号编号、每个记号值多少线索、每句有哪些记号。learned：学到的专名（片假名词 → 中文二字组） */
function prepare(ja, zh, learned) {
  const ids = new Map();
  const idOf = token => { if (!ids.has(token)) ids.set(token, ids.size); return ids.get(token); };
  const nameOf = new Map();
  for (const [name, tokens] of learned) for (const token of tokens) {
    if (!nameOf.has(token)) nameOf.set(token, []);
    nameOf.get(token).push('n' + name);
  }
  const tokensOf = (unit, lang) => {
    if (unit.gap) return [];
    const list = unit.tokens.map(idOf);
    if (lang === 'ja') for (const name of unit.names || []) if (learned.has(name)) list.push(idOf('n' + name));
    if (lang === 'zh') for (const token of unit.tokens) for (const name of nameOf.get(token) || []) list.push(idOf(name));
    return [...new Set(list)];
  };
  const jaAll = ja.map(unit => tokensOf(unit, 'ja'));
  const zhAll = zh.map(unit => tokensOf(unit, 'zh'));
  const count = lists => {
    const seen = new Float64Array(ids.size);
    for (const list of lists) for (const id of list) seen[id]++;
    return seen;
  };
  const jaSeen = count(jaAll);
  const zhSeen = count(zhAll);
  const solid = new Uint8Array(ids.size);
  const bonus = new Uint8Array(ids.size);
  const single = new Uint8Array(ids.size);
  for (const [token, id] of ids) { solid[id] = solidToken(token) ? 1 : 0; bonus[id] = bonusToken(token) ? 1 : 0; single[id] = token[0] === 'u' ? 1 : 0; }
  /* 另一边根本没出现过的记号说明不了什么（俺、僕 这类日文独有的字），不计；其余按「随便一句碰上它的概率」折成线索量。
     很短的一话里每个记号都只出现一两次，分母垫一点，不让偶然撞上的字算成强线索；到处都能碰上的辞书词（する：做）不算 */
  const worth = new Float64Array(ids.size);
  for (let id = 0; id < ids.size; id++) {
    if (!jaSeen[id] || !zhSeen[id]) continue;
    const chance = Math.max((jaSeen[id] + 1) / (ja.length + 20), (zhSeen[id] + 1) / (zh.length + 20));
    const value = Math.min(P.cap, -Math.log(chance));
    worth[id] = bonus[id] && value < P.gloss ? 0 : single[id] ? value * P.single : value;
  }
  const keep = lists => lists.map(list => Int32Array.from(list.filter(id => worth[id] > 0)));
  const jaList = keep(jaAll);
  const zhList = keep(zhAll);
  const mass = lists => Float64Array.from(lists, list => list.reduce((sum, id) => sum + (bonus[id] ? 0 : worth[id]), 0));
  return { jaList, zhList, worth, solid, bonus, jaSeen, zhSeen, jaMass: mass(jaList), zhMass: mass(zhList), idOf: token => ids.get(token) };
}

/* 一组日文句 [i, i+a) 和一组中文句 [j, j+b) 配成一对的分数；细项放在 group.detail */
function scorer(context, ja, zh, ratio) {
  const { jaList, zhList, worth, solid, bonus, jaMass, zhMass } = context;
  const inJa = new Int32Array(worth.length);
  const inZh = new Int32Array(worth.length);
  const twiceJa = new Int32Array(worth.length);
  const twiceZh = new Int32Array(worth.length);
  const counted = new Int32Array(worth.length);
  let generation = 0;
  const detail = { lexical: 0, shared: 0, solid: 0, jaLen: 0, zhLen: 0 };
  /* 两句之间的界线有多硬：上一句对白说完、下一句另起一句对白（两个人的话）最硬，对白和旁白之间其次 */
  const seam = (before, after) => before.closed && after.opens ? P.merge.speech : before.kind !== after.kind ? P.merge.mixed : 0;
  function group(i, a, j, b) {
    generation++;
    let jaLen = 0;
    let zhLen = 0;
    for (let x = i; x < i + a; x++) {
      jaLen += ja[x].len;
      for (const id of jaList[x]) { if (inJa[id] === generation) twiceJa[id] = generation; else inJa[id] = generation; }
    }
    for (let y = j; y < j + b; y++) {
      zhLen += zh[y].len;
      for (const id of zhList[y]) { if (inZh[id] === generation) twiceZh[id] = generation; else inZh[id] = generation; }
    }
    let shared = 0;
    let firm = 0;
    let lack = 0;
    let merge = 0;
    /* 一句在这一组里的分量：plain 是它对上的线索（辞书线索不算，免得「缺线索」被碰巧对上的释义抵掉）；
       only / onlyFirm 是它带来的、同组别的句子没有的线索。整句并进来却拿不出自己的实在线索（bare）的，
       它碰巧对上的那点线索不算数，还要罚：书籍版多出来的一句、原文多出来的一句，不能靠一两个常见词混进别人的一对 */
    for (let x = i; x < i + a; x++) {
      let plain = 0;
      let only = 0;
      let onlyFirm = 0;
      for (const id of jaList[x]) if (inZh[id] === generation) {
        if (!bonus[id]) plain += worth[id];
        if (twiceJa[id] !== generation) { only += worth[id]; if (solid[id]) onlyFirm += worth[id]; }
        if (counted[id] !== generation) { counted[id] = generation; shared += worth[id]; if (solid[id]) firm += worth[id]; }
      }
      /* 同一句对白里零碎的半句（「な！」）跟着整句走 */
      const fragment = a > 1 && ja[x].len <= P.merge.tiny && ja[x].kind === 'd' && !(x > i && ja[x - 1].closed);
      lack += Math.max(0, (a > 1 && !fragment ? P.need.jaGroup : P.need.ja) * jaMass[x] - plain);
      if (a === 1) continue;
      if (x > i) merge += (fragment ? P.merge.fragment : P.merge.unit + (ja[x].fresh ? P.merge.apart : 0)) + seam(ja[x - 1], ja[x]);
      if (!fragment && onlyFirm < P.merge.evidence) { merge += P.merge.bare; shared -= only; firm -= onlyFirm; }
    }
    for (let y = j; y < j + b; y++) {
      let plain = 0;
      let only = 0;
      let onlyFirm = 0;
      for (const id of zhList[y]) if (inJa[id] === generation) {
        if (!bonus[id]) plain += worth[id];
        if (twiceZh[id] !== generation) { only += worth[id]; if (solid[id]) onlyFirm += worth[id]; }
      }
      const together = b > 1 && ((y > j && zh[y - 1].para === zh[y].para) || (y + 1 < j + b && zh[y + 1].para === zh[y].para));
      const fragment = together && (zh[y].len <= P.merge.tiny || zh[y].kind === 'd');
      lack += Math.max(0, (b > 1 && !fragment ? P.need.zhGroup : P.need.zh) * zhMass[y] - plain);
      if (b === 1) continue;
      if (y > j) merge += (zh[y - 1].para !== zh[y].para ? P.merge.unit + P.merge.apart : fragment ? P.merge.fragment : P.merge.unit) + seam(zh[y - 1], zh[y]);
      if (!fragment && onlyFirm < P.merge.evidence) { merge += P.merge.bare; shared -= only; firm -= onlyFirm; }
    }
    if (a > 1 && b > 1) merge += a + b > 4 ? P.merge.wide : P.merge.both;
    const lexical = shared - lack;
    const d = Math.log((zhLen + 2) / (ratio * jaLen + 2));
    let score = lexical - Math.min(5, P.length * d * d) - P.pair - merge;
    const first = ja[i];
    const other = zh[j];
    if (first.kind === other.kind) score += first.kind === 'n' ? P.kind.narration : P.kind.same;
    else score += first.kind === 'p' || other.kind === 'p' ? P.kind.aside : P.kind.mixed;
    const jaEnd = ja[i + a - 1].end;
    const zhEnd = zh[j + b - 1].end;
    if (jaEnd === 'k') { if (asks(zhEnd)) score += P.end.soft; }
    else if (asks(jaEnd) && asks(zhEnd)) score += P.end.ask;
    else if (shouts(jaEnd) && shouts(zhEnd)) score += P.end.shout;
    else if (asks(jaEnd) || asks(zhEnd)) score += P.end.askMiss;
    else if (shouts(jaEnd) || shouts(zhEnd)) score += P.end.shoutMiss;
    if (first.hush && other.hush) score += P.hush;
    detail.lexical = lexical;
    detail.shared = shared;
    detail.solid = firm;
    detail.jaLen = jaLen;
    detail.zhLen = zhLen;
    return score;
  }
  group.detail = detail;
  return group;
}

/* 先找一串顺序一致、靠稀有记号对上的句子，动态规划只在它们之间的走廊里找（整张表太慢，也容易被远处的巧合带偏） */
function corridor(context, ja, zh) {
  const { jaList, zhList, worth, jaSeen, zhSeen } = context;
  const J = ja.length;
  const Z = zh.length;
  const rare = id => jaSeen[id] <= P.chain.rare && zhSeen[id] <= P.chain.rare;
  const holders = new Map();
  for (let j = 0; j < Z; j++) for (const id of zhList[j]) {
    if (!rare(id)) continue;
    if (!holders.has(id)) holders.set(id, []);
    holders.get(id).push(j);
  }
  const cumulative = list => { let sum = 0; return list.map(unit => (sum += unit.len || 0)); };
  const jaSum = cumulative(ja);
  const zhSum = cumulative(zh);
  const byZh = new Map();
  for (let i = 0; i < J; i++) {
    const scores = new Map();
    for (const id of jaList[i]) for (const j of holders.get(id) || []) scores.set(j, (scores.get(j) || 0) + worth[id]);
    let top = null;
    let second = 0;
    for (const [j, score] of scores) {
      if (!top || score > top.score) { second = top ? top.score : 0; top = { i, j, score }; }
      else if (score > second) second = score;
    }
    if (!top || top.score < P.chain.score || second > top.score * P.chain.lead) continue;
    if (Math.abs(jaSum[i] / jaSum[J - 1] - zhSum[top.j] / zhSum[Z - 1]) > P.chain.drift) continue;
    if (!byZh.has(top.j) || byZh.get(top.j).score < top.score) byZh.set(top.j, top);
  }
  const hits = [...byZh.values()].sort((a, b) => a.i - b.i);
  /* 顺序一致的最重的一串 */
  hits.forEach((hit, at) => {
    hit.total = hit.score;
    hit.previous = null;
    for (let k = 0; k < at; k++) if (hits[k].j < hit.j && hits[k].total + hit.score > hit.total) { hit.total = hits[k].total + hit.score; hit.previous = hits[k]; }
  });
  const chain = [];
  for (let hit = hits.reduce((best, entry) => !best || entry.total > best.total ? entry : best, null); hit; hit = hit.previous) chain.push(hit);
  chain.reverse();
  const lo = new Int32Array(J + 1);
  const hi = new Int32Array(J + 1);
  const chained = chain.length >= P.chain.enough;
  if (chained) {
    let next = 0;
    for (let i = 0; i <= J; i++) {
      while (next < chain.length && chain[next].i < i) next++;
      lo[i] = Math.max(0, (next ? chain[next - 1].j : 0) - P.chain.slack);
      hi[i] = Math.min(Z, (next < chain.length ? chain[next].j + 1 : Z) + P.chain.slack);
    }
  }
  /* 每句日文估计落在中文的哪儿：相邻两个锚点之间（没有锚点串就是整话）按累计长度比例 */
  const center = new Int32Array(J + 1);
  const stops = [{ i: 0, j: 0 }, ...(chained ? chain.map(hit => ({ i: hit.i + 1, j: hit.j + 1 })) : []), { i: J, j: Z }];
  const jaAt = i => i ? jaSum[i - 1] : 0;
  const zhAt = j => j ? zhSum[j - 1] : 0;
  for (let k = 1, j = 0; k < stops.length; k++) {
    const from = stops[k - 1];
    const to = stops[k];
    const scale = (zhAt(to.j) - zhAt(from.j)) / Math.max(1, jaAt(to.i) - jaAt(from.i));
    for (let i = from.i; i <= to.i; i++) {
      const target = zhAt(from.j) + (jaAt(i) - jaAt(from.i)) * scale;
      while (j < to.j && zhSum[j] < target) j++;
      center[i] = j;
    }
  }
  /* 在估计位置前后各留多少句。没有锚点串的（很短的一话，或者两话根本不是同一话）留长的一边的两成；
     有锚点串的本来就只在相邻两个锚点之间找。再加一个总量上限：要算的格子不超过 P.cells——
     两边各三千句、一个锚点都没有的一话原来要算三百多万格，十七秒、三百多兆内存，服务这期间什么都做不了 */
  const reach = Math.max(P.chain.slack, Math.floor(P.cells / (2 * (J + 1))));
  const half = chained ? reach : Math.min(reach, Math.max(P.band, Math.abs(J - Z) + 30, Math.ceil(Math.max(J, Z) * 0.2)));
  for (let i = 0; i <= J; i++) {
    lo[i] = Math.max(chained ? lo[i] : 0, center[i] - half);
    hi[i] = Math.min(chained ? hi[i] : Z, center[i] + half);
    /* 上下两行的范围要接得上，不然走不过去 */
    if (i && lo[i] > hi[i - 1]) lo[i] = hi[i - 1];
  }
  lo[0] = 0;
  hi[J] = Z;
  return { lo, hi };
}

/* kinds：只试 GROUPS 的前几种（第一遍只是为了学专名和长度比，一对一、一对二就够） */
function dynamic(context, ja, zh, ratio, kinds = GROUPS.length) {
  const J = ja.length;
  const Z = zh.length;
  const group = scorer(context, ja, zh, ratio);
  const { lo, hi } = corridor(context, ja, zh);
  const offset = new Int32Array(J + 2);
  for (let i = 0; i <= J; i++) offset[i + 1] = offset[i] + hi[i] - lo[i] + 1;
  const cells = offset[J + 1];
  const cell = (i, j) => offset[i] + j - lo[i];
  const inBand = (i, j) => i <= J && j >= lo[i] && j <= hi[i];
  const F = new Float64Array(cells).fill(NEG);
  const B = new Float64Array(cells).fill(NEG);
  const back = new Int8Array(cells).fill(-1);
  const scores = new Float32Array(cells * GROUPS.length).fill(NaN);
  const isGap = j => j < Z && zh[j].gap === true;
  /* 从 (i,j) 出发能走的每一步：visit(di, dj, 分数, 种类)；种类 0..7 = GROUPS，8 = 跳过日文，9 = 跳过中文，10 = 日文落进截断处 */
  function moves(i, j, visit) {
    if (isGap(j)) {
      if (inBand(i, j + 1)) visit(0, 1, 0, 9);
      if (i < J && inBand(i + 1, j)) visit(1, 0, -P.skip * 0.9, 10);
      return;
    }
    if (i < J && inBand(i + 1, j)) visit(1, 0, -P.skip, 8);
    if (j < Z && inBand(i, j + 1)) visit(0, 1, -P.skip, 9);
    const base = cell(i, j) * GROUPS.length;
    for (let kind = 0; kind < kinds; kind++) {
      const a = GROUPS[kind][0];
      const b = GROUPS[kind][1];
      if (i + a > J || j + b > Z || !inBand(i + a, j + b)) continue;
      let clear = true;
      for (let y = j; y < j + b; y++) if (zh[y].gap) clear = false;
      if (!clear) continue;
      let score = scores[base + kind];
      if (score !== score) scores[base + kind] = score = group(i, a, j, b);
      visit(a, b, score, kind);
    }
  }
  F[cell(0, 0)] = 0;
  for (let i = 0; i <= J; i++) for (let j = lo[i]; j <= hi[i]; j++) {
    const here = F[cell(i, j)];
    if (here === NEG) continue;
    moves(i, j, (di, dj, score, kind) => {
      const at = cell(i + di, j + dj);
      if (here + score > F[at]) { F[at] = here + score; back[at] = kind; }
    });
  }
  B[cell(J, Z)] = 0;
  for (let i = J; i >= 0; i--) for (let j = hi[i]; j >= lo[i]; j--) {
    let best = i === J && j === Z ? 0 : NEG;
    moves(i, j, (di, dj, score) => {
      const after = B[cell(i + di, j + dj)];
      if (after !== NEG && after + score > best) best = after + score;
    });
    B[cell(i, j)] = best;
  }
  const beads = [];
  const range = (from, length) => Array.from({ length }, (_, k) => from + k);
  for (let i = J, j = Z; i > 0 || j > 0;) {
    const kind = back[cell(i, j)];
    if (kind < 0) break;
    const [a, b] = kind < 8 ? GROUPS[kind] : kind === 9 ? [0, 1] : [1, 0];
    i -= a; j -= b;
    if (kind < 8) beads.push({ ja: range(i, a), zh: range(j, b), score: group(i, a, j, b), ...group.detail });
    else if (kind === 9) { if (!zh[j].gap) beads.push({ ja: [], zh: [j] }); }
    else beads.push({ ja: [i], zh: [], ...(kind === 10 ? { truncated: true } : {}) });
  }
  beads.reverse();
  return { beads, F, B, lo, hi, cell, moves, group, cells, total: F[cell(J, Z)] };
}

/* 每一对「换一种配法差多少」：这句日文改配到别的中文句（和现在配的不相交）时全局最好的结果，比现在差的分数 */
function margins(pass, ja, zh) {
  const { F, B, lo, hi, cell, moves, total } = pass;
  const J = ja.length;
  const chosenZh = new Array(J).fill(null);
  const chosenJa = new Array(zh.length).fill(null);
  for (const bead of pass.beads) {
    if (!bead.ja.length || !bead.zh.length) continue;
    for (const i of bead.ja) chosenZh[i] = [bead.zh[0], bead.zh.at(-1)];
    for (const j of bead.zh) chosenJa[j] = [bead.ja[0], bead.ja.at(-1)];
  }
  const altJa = new Float64Array(J).fill(NEG);
  const altZh = new Float64Array(zh.length).fill(NEG);
  const apart = (chosen, from, to) => !chosen || to < chosen[0] || from > chosen[1];
  for (let i = 0; i <= J; i++) for (let j = lo[i]; j <= hi[i]; j++) {
    const before = F[cell(i, j)];
    if (before === NEG) continue;
    moves(i, j, (di, dj, score) => {
      if (!di || !dj) return;
      const after = B[cell(i + di, j + dj)];
      if (after === NEG) return;
      const through = before + score + after;
      for (let x = i; x < i + di; x++) if (through > altJa[x] && apart(chosenZh[x], j, j + dj - 1)) altJa[x] = through;
      for (let y = j; y < j + dj; y++) if (through > altZh[y] && apart(chosenJa[y], i, i + di - 1)) altZh[y] = through;
    });
  }
  for (const bead of pass.beads) {
    if (!bead.ja.length || !bead.zh.length) continue;
    bead.margin = total - Math.max(...bead.ja.map(i => altJa[i]), ...bead.zh.map(j => altZh[j]));
  }
}

function lengthRatio(ja, zh) {
  const total = list => list.reduce((sum, unit) => sum + (unit.len || 0), 0);
  return Math.max(0.4, Math.min(1.1, total(zh) / Math.max(1, total(ja))));
}

/* 从对得上的句子里学专名：片假名词出现的那几对，和哪个中文二字组出现的那几对最重合。
   日文里也有的二字组是汉字词（都市），不是译名，不算 */
function learnNames(context, ja, zh, beads) {
  const where = new Map();
  const partner = new Map();
  const note = (map, key, id) => { if (!map.has(key)) map.set(key, new Set()); map.get(key).add(id); };
  beads.forEach((bead, id) => {
    for (const i of bead.ja) for (const name of ja[i].names || []) note(where, name, id);
    for (const j of bead.zh) for (const token of zh[j].tokens) {
      if (token[0] !== 'b') continue;
      const known = context.idOf(token);
      if (known === undefined || !context.jaSeen[known]) note(partner, token, id);
    }
  });
  const learned = new Map();
  for (const [name, ids] of where) {
    if (ids.size < P.learn.count) continue;
    const scored = [];
    for (const [token, others] of partner) {
      let both = 0;
      for (const id of ids) if (others.has(id)) both++;
      const overlap = both / (ids.size + others.size - both);
      if (both >= P.learn.count && overlap >= P.learn.overlap) scored.push({ token, overlap });
    }
    if (!scored.length) continue;
    scored.sort((a, b) => b.overlap - a.overlap);
    learned.set(name, new Set(scored.filter(entry => entry.overlap >= scored[0].overlap * 0.8).slice(0, 4).map(entry => entry.token)));
  }
  return learned;
}

/* 没什么用词线索的两句（「はい」「是的。」）能不能是一对：都是对白 / 都是旁白，问句对问句，长度合得上 */
function fits(first, second, ratio) {
  if (first.kind !== second.kind) return false;
  if (first.end !== 'k' && asks(first.end) !== asks(second.end) && !(shouts(first.end) && shouts(second.end))) return false;
  return Math.abs(Math.log((second.len + 2) / (ratio * first.len + 2))) <= P.fit.length;
}
const joined = list => ({ kind: list[0].kind, end: list.at(-1).end, len: list.reduce((sum, unit) => sum + unit.len, 0) });

function alignUnits(ja, zh) {
  const result = { beads: [], ratio: 0.65, names: [] };
  const loose = (usedJa = new Set(), usedZh = new Set(), truncated = new Set()) => [
    ...ja.flatMap((_, i) => usedJa.has(i) ? [] : [{ ja: [i], zh: [], ...(truncated.has(i) ? { truncated: true } : {}) }]),
    ...zh.flatMap((unit, j) => unit.gap || usedZh.has(j) ? [] : [{ ja: [], zh: [j] }]),
  ];
  if (!ja.length || !zh.some(unit => !unit.gap)) { result.beads = loose(); return result; }
  let ratio = lengthRatio(ja, zh);
  let context = prepare(ja, zh, new Map());
  let pass = dynamic(context, ja, zh, ratio, 3);
  const strong = pass.beads.filter(bead => bead.ja.length && bead.zh.length && bead.lexical >= P.anchor.lexical && bead.solid >= P.anchor.solid);
  const lengths = strong.filter(bead => bead.jaLen >= 8).map(bead => bead.zhLen / bead.jaLen).sort((a, b) => a - b);
  const learned = learnNames(context, ja, zh, strong);
  if (lengths.length >= 8) ratio = Math.max(0.4, Math.min(1.1, lengths[lengths.length >> 1]));
  /* 第二遍：带着学到的译名和校准过的长度比，各种分组都试 */
  if (learned.size) context = prepare(ja, zh, learned);
  pass = dynamic(context, ja, zh, ratio);
  /* 这一遍算了多少格（评测和测试看它有没有封顶） */
  result.cells = pass.cells;
  margins(pass, ja, zh);
  result.ratio = ratio;
  result.names = [...learned].map(([name, tokens]) => [name, [...tokens]]);
  const truncated = new Set(pass.beads.filter(bead => bead.truncated).flatMap(bead => bead.ja));

  const measure = (i, a, j, b) => ({ ja: Array.from({ length: a }, (_, k) => i + k), zh: Array.from({ length: b }, (_, k) => j + k), score: pass.group(i, a, j, b), ...pass.group.detail });
  const firm = bead => bead.lexical >= P.anchor.lexical && bead.solid >= P.anchor.solid && bead.score >= P.anchor.score;
  /* 锚点：用词线索够强（至少有实在的线索），而且换不动 */
  for (const bead of pass.beads) bead.anchor = Boolean(bead.ja.length && bead.zh.length && firm(bead) && bead.margin >= P.anchor.margin);
  const order = pass.beads; // 路径上的顺序
  if (!order.some(bead => bead.anchor)) { result.beads = loose(new Set(), new Set(), truncated); return result; }

  /* 两句各有不少能对的线索，却一条实在的都没对上：书籍版在同一个位置换了一句话，不能只凭位置配上 */
  const agrees = bead => bead.solid > 0 || bead.ja.reduce((sum, i) => sum + context.jaMass[i], 0) < P.fit.content;
  /* 两句对两句的锚点能拆成前后两对就拆开，读的时候一句对一句：
     前一对、后一对各自都比「前配后、后配前」强，至少一对有锚点那样的线索，另一对起码语气、长度合得上 */
  const sound = part => firm(part) || (part.score >= P.sound && agrees(part) && fits(joined(part.ja.map(i => ja[i])), joined(part.zh.map(j => zh[j])), ratio));
  const split = bead => {
    if (bead.ja.length < 2 || bead.zh.length < 2) return [bead];
    let best = null;
    for (let p = 1; p < bead.ja.length; p++) for (let q = 1; q < bead.zh.length; q++) {
      const head = measure(bead.ja[0], p, bead.zh[0], q);
      const tail = measure(bead.ja[p], bead.ja.length - p, bead.zh[q], bead.zh.length - q);
      if (!(firm(head) || firm(tail)) || !sound(head) || !sound(tail)) continue;
      if (pass.group(bead.ja[0], p, bead.zh[q], bead.zh.length - q) >= head.score) continue;
      if (pass.group(bead.ja[p], bead.ja.length - p, bead.zh[0], q) >= tail.score) continue;
      if (!best || head.score + tail.score > best.total) best = { head, tail, total: head.score + tail.score };
    }
    return best ? [...split(best.head), ...split(best.tail)] : [bead];
  };
  const sure = order.filter(bead => bead.anchor).flatMap(bead => split(bead).map(part => ({ ...part, margin: bead.margin, tier: 'anchor' })));
  const usedJa = new Set(sure.flatMap(bead => bead.ja));
  const usedZh = new Set(sure.flatMap(bead => bead.zh));
  const take = bead => { sure.push(bead); for (const i of bead.ja) usedJa.add(i); for (const j of bead.zh) usedZh.add(j); };
  const freeJa = i => i >= 0 && i < ja.length && !usedJa.has(i);
  const freeZh = j => j >= 0 && j < zh.length && !usedZh.has(j) && !zh[j].gap;

  /* 并进别人那一对的句子，自己的译文其实就在旁边空着（两句都提到「痛」，动态规划把「痛い……。」并进了上一句）：
     挪出来单独配。挪出来的一对和剩下的一对都要说得通 */
  const pairs = (i, a, j, b) => { const bead = measure(i, a, j, b); return sound(bead) ? bead : null; };
  const sharedOf = (i, a, j, b) => { pass.group(i, a, j, b); return pass.group.detail.shared; };
  for (let at = 0; at < sure.length; at++) {
    const bead = sure[at];
    const tries = [];
    const [i0, i1, j0, j1] = [bead.ja[0], bead.ja.at(-1), bead.zh[0], bead.zh.at(-1)];
    /* [挪出来的一对, 剩下的一对, 这句和原来那一对的另一边对上多少] */
    if (bead.ja.length > 1) {
      tries.push(() => freeZh(j0 - 1) && [pairs(i0, 1, j0 - 1, 1), pairs(i0 + 1, bead.ja.length - 1, j0, bead.zh.length), sharedOf(i0, 1, j0, bead.zh.length)]);
      tries.push(() => freeZh(j1 + 1) && [pairs(i1, 1, j1 + 1, 1), pairs(i0, bead.ja.length - 1, j0, bead.zh.length), sharedOf(i1, 1, j0, bead.zh.length)]);
    }
    if (bead.zh.length > 1) {
      tries.push(() => freeJa(i0 - 1) && [pairs(i0 - 1, 1, j0, 1), pairs(i0, bead.ja.length, j0 + 1, bead.zh.length - 1), sharedOf(i0, bead.ja.length, j0, 1)]);
      tries.push(() => freeJa(i1 + 1) && [pairs(i1 + 1, 1, j1, 1), pairs(i0, bead.ja.length, j0, bead.zh.length - 1), sharedOf(i0, bead.ja.length, j1, 1)]);
    }
    for (const attempt of tries) {
      const found = attempt();
      if (!found || !found[0] || !found[1] || !(firm(found[0]) || firm(found[1]))) continue;
      if (found[0].shared < P.detach * found[2]) continue;
      for (const i of bead.ja) usedJa.delete(i);
      for (const j of bead.zh) usedZh.delete(j);
      sure[at] = { ...found[1], margin: bead.margin, tier: bead.tier };
      for (const i of sure[at].ja) usedJa.add(i);
      for (const j of sure[at].zh) usedZh.add(j);
      take({ ...found[0], tier: 'evidence' });
      at--;
      break;
    }
  }

  /* 锚点之间：先收有自己线索、换不动的。剩下的句子没什么线索可看，只看语气、长度、是不是对白合不合得上：
     在所有「按顺序、合得上、配上的句子最多」的配法里都出现的那几对才配（一句对一句，或者一句对同一段里的两句）；
     有两种配法都说得通的那几句不配 */
  const settle = (left, right) => {
    const n = left.length;
    const m = right.length;
    /* 两边句数差得多的空档里，多出来的句子多半是版本增删，碰巧合得上的不算 */
    if (!n || !m || n > P.fit.run || m > P.fit.run || Math.abs(n - m) > Math.max(1, Math.min(n, m) >> 1)) return;
    const steps = (a, b) => {
      const list = [];
      if (a < n) list.push([1, 0, 0]);
      if (b < m) list.push([0, 1, 0]);
      if (a >= n || b >= m) return list;
      const first = ja[left[a]];
      const other = zh[right[b]];
      if (fits(first, other, ratio)) list.push([1, 1, 2]);
      if (a + 1 < n && left[a + 1] === left[a] + 1 && !ja[left[a + 1]].fresh && first.kind === ja[left[a + 1]].kind
        && fits(joined([first, ja[left[a + 1]]]), other, ratio)) list.push([2, 1, 3]);
      if (b + 1 < m && right[b + 1] === right[b] + 1 && other.para === zh[right[b + 1]].para
        && fits(first, joined([other, zh[right[b + 1]]]), ratio)) list.push([1, 2, 3]);
      return list;
    };
    const grid = () => Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
    /* 从 (a,b) 到结尾最多能配上几句、有几种配法；从开头到 (a,b) 同理 */
    const after = grid();
    for (let a = n; a >= 0; a--) for (let b = m; b >= 0; b--) {
      let best = a === n && b === m ? { covered: 0, ways: 1 } : { covered: -1, ways: 0 };
      for (const [da, db, gain] of steps(a, b)) {
        const next = after[a + da][b + db];
        if (next.covered + gain > best.covered) best = { covered: next.covered + gain, ways: next.ways };
        else if (next.covered + gain === best.covered) best.ways += next.ways;
      }
      after[a][b] = best;
    }
    const before = grid();
    before[0][0] = { covered: 0, ways: 1 };
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const here = before[a][b];
      if (!here) continue;
      for (const [da, db, gain] of steps(a, b)) {
        const next = before[a + da][b + db];
        if (!next || here.covered + gain > next.covered) before[a + da][b + db] = { covered: here.covered + gain, ways: here.ways };
        else if (here.covered + gain === next.covered) next.ways += here.ways;
      }
    }
    const total = after[0][0];
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
      const here = before[a][b];
      if (!here) continue;
      for (const [da, db, gain] of steps(a, b)) {
        if (!gain) continue;
        const next = after[a + da][b + db];
        if (here.covered + gain + next.covered !== total.covered || here.ways * next.ways !== total.ways) continue;
        const bead = measure(left[a], da, right[b], db);
        if (agrees(bead)) take({ ...bead, tier: 'fit' });
      }
    }
  };
  let left = [];
  let right = [];
  for (const bead of order) {
    if (bead.anchor) { settle(left, right); left = []; right = []; continue; }
    const open = bead.ja.every(freeJa) && bead.zh.every(freeZh);
    if (open && bead.ja.length && bead.zh.length && bead.lexical >= P.evidence.lexical && bead.score >= P.evidence.score && bead.margin >= P.evidence.margin && agrees(bead)) {
      settle(left, right);
      left = []; right = [];
      take({ ...bead, tier: 'evidence' });
      continue;
    }
    left.push(...bead.ja.filter(freeJa));
    right.push(...bead.zh.filter(freeZh));
  }
  settle(left, right);

  /* 顺序颠倒的句子（书籍版把旁白挪到对白中间）：单调的对齐只能留下其中一句。
     还没配上的日文句和隔着锚点的中文句，用词对得上一大半、而且没有别的句子能争，就交叉配上；紧挨着它们的半句对白跟着一起配 */
  const slot = new Map(); // 没配上的句子落在第几个锚点之后
  const near = new Map();
  let passed = 0;
  let last = -1;
  for (const bead of order) {
    if (bead.anchor) { passed++; last = bead.ja.at(-1); continue; }
    for (const i of bead.ja) slot.set('j' + i, passed);
    for (const j of bead.zh) { slot.set('z' + j, passed); near.set(j, last); }
    if (bead.ja.length) last = bead.ja.at(-1);
  }
  const candidates = [];
  for (const [j, around] of near) {
    if (!freeZh(j)) continue;
    for (let i = Math.max(0, around - P.cross.window); i <= Math.min(ja.length - 1, around + P.cross.window); i++) {
      if (!freeJa(i) || slot.get('j' + i) === slot.get('z' + j)) continue;
      if (ja[i].kind !== zh[j].kind) continue;
      const bead = measure(i, 1, j, 1);
      if (bead.lexical >= P.cross.lexical && bead.solid >= P.cross.solid && bead.score >= P.cross.score
        && bead.shared >= P.cross.ja * context.jaMass[i] && bead.shared >= P.cross.zh * context.zhMass[j]) candidates.push(bead);
    }
  }
  candidates.sort((a, b) => b.lexical - a.lexical);
  const crossed = [];
  for (const bead of candidates) {
    if (!freeJa(bead.ja[0]) || !freeZh(bead.zh[0])) continue;
    if (candidates.some(other => other !== bead && (other.ja[0] === bead.ja[0]) !== (other.zh[0] === bead.zh[0]) && other.lexical > bead.lexical * P.cross.lead)) continue;
    take({ ...bead, tier: 'crossed' });
    crossed.push(bead);
  }
  for (const bead of crossed) for (const step of [-1, 1]) {
    for (let i = bead.ja[0] + step, j = bead.zh[0] + step, n = 0; n < 2 && freeJa(i) && freeZh(j); i += step, j += step, n++) {
      if (ja[i].kind !== ja[bead.ja[0]].kind || zh[j].para !== zh[bead.zh[0]].para || !fits(ja[i], zh[j], ratio)) break;
      const next = measure(i, 1, j, 1);
      if (!agrees(next)) break;
      take({ ...next, tier: 'crossed' });
    }
  }

  /* 一句对白要么整句出现，要么整句不出现。一段对白里前半句配上了、后半句两边都还空着：后半句配后半句；
     只有一边空着：并进旁边那半句所在的一对 */
  const beadOfZh = new Map();
  const beadOfJa = new Map();
  for (const bead of sure) { for (const j of bead.zh) beadOfZh.set(j, bead); for (const i of bead.ja) beadOfJa.set(i, bead); }
  const sameSpeech = (before, after) => before.kind === 'd' && after.kind === 'd' && !before.closed && !after.opens;
  const speechRun = (from, step) => {
    const list = [];
    for (let i = from + step; freeJa(i) && sameSpeech(ja[Math.min(i, i - step)], ja[Math.max(i, i - step)]); i += step) list.push(i);
    return list.sort((a, b) => a - b);
  };
  const quoteRun = (from, step) => {
    const list = [];
    for (let j = from + step; freeZh(j) && zh[j].kind === 'd' && zh[j].para === zh[from].para; j += step) list.push(j);
    return list.sort((a, b) => a - b);
  };
  for (const bead of [...sure]) for (const step of [1, -1]) {
    if (ja[step > 0 ? bead.ja.at(-1) : bead.ja[0]].kind !== 'd') continue;
    const restJa = speechRun(step > 0 ? bead.ja.at(-1) : bead.ja[0], step);
    const restZh = quoteRun(step > 0 ? bead.zh.at(-1) : bead.zh[0], step);
    if (!restJa.length || !restZh.length || restJa.length > 3 || restZh.length > 3) continue;
    const rest = { ...measure(restJa[0], restJa.length, restZh[0], restZh.length), tier: 'quote' };
    take(rest);
    for (const j of rest.zh) beadOfZh.set(j, rest);
    for (const i of rest.ja) beadOfJa.set(i, rest);
  }
  const attachZh = (j, neighbour) => {
    const bead = beadOfZh.get(neighbour);
    if (!bead || !freeZh(j) || zh[j].para !== zh[neighbour].para) return;
    bead.zh = [...bead.zh, j].sort((a, b) => a - b);
    usedZh.add(j);
    beadOfZh.set(j, bead);
  };
  const attachJa = (i, neighbour) => {
    const bead = beadOfJa.get(neighbour);
    if (!bead || !freeJa(i) || !sameSpeech(ja[Math.min(i, neighbour)], ja[Math.max(i, neighbour)])) return;
    bead.ja = [...bead.ja, i].sort((a, b) => a - b);
    usedJa.add(i);
    beadOfJa.set(i, bead);
  };
  for (let j = 1; j < zh.length; j++) if (zh[j].kind === 'd') attachZh(j, j - 1);
  for (let j = zh.length - 2; j >= 0; j--) if (zh[j].kind === 'd') attachZh(j, j + 1);
  for (let i = 1; i < ja.length; i++) attachJa(i, i - 1);
  for (let i = ja.length - 2; i >= 0; i--) attachJa(i, i + 1);

  /* 孤零零的一对不算：前后都隔着没配上的句子（两边加起来四句以上），说明这一带两个版本写的不是一回事，
     碰巧有几个词相同而已（书籍版整段重写的地方，「本」「読む」这种贯穿全话的词到处都能对上） */
  const ordered = [...sure].sort((a, b) => a.ja[0] - b.ja[0]);
  const spare = (used, from, to) => { let count = 0; for (let k = from + 1; k < to; k++) if (!used.has(k)) count++; return count; };
  const between = (a, b) => spare(usedJa, a.ja.at(-1), b.ja[0]) + spare(usedZh, Math.min(a.zh.at(-1), b.zh[0]), Math.max(a.zh.at(-1), b.zh[0]));
  const gaps = zh.reduce((set, unit, j) => unit.gap ? set.add(j) : set, new Set(usedZh));
  const islands = ordered.filter((bead, at) => {
    const before = at ? between(ordered[at - 1], bead) : spare(usedJa, -1, bead.ja[0]) + spare(gaps, -1, bead.zh[0]);
    const after = at + 1 < ordered.length ? between(bead, ordered[at + 1]) : spare(usedJa, bead.ja.at(-1), ja.length) + spare(gaps, bead.zh.at(-1), zh.length);
    return Math.min(before, after) >= P.island.each && before + after >= P.island.total;
  });
  for (const bead of islands) { for (const i of bead.ja) usedJa.delete(i); for (const j of bead.zh) usedZh.delete(j); }
  result.beads = [...sure.filter(bead => !islands.includes(bead)).map(bead => ({ ...bead, sure: true })), ...loose(usedJa, usedZh, truncated)];
  return result;
}

/* ---------- 排成阅读页的行 ---------- */
function slice(block, start, end) {
  if (start === 0 && end === block.text.length) return block;
  const part = { t: 'p', text: block.text.slice(start, end) };
  if (block.ruby) {
    let pos = 0;
    part.ruby = block.ruby.flatMap(run => {
      const from = pos;
      pos += run.text.length;
      const text = run.text.slice(Math.max(0, start - from), Math.max(0, end - from));
      return text ? [{ ...run, text }] : [];
    });
  }
  return part;
}

/* 这一话的汉化够不够格：对上的句子（按字数）在两边各占多少。金标准的两话（书籍版译文对网络版原文）是 0.97 / 0.83 和 0.99 / 0.99，
   配错的两话是 0.15 / 0.15。same：连这么多都对不上，说明根本不是同一话，零星对上的那几句是巧合，一句也不显示 */
const PERFECT = { ja: 0.8, zh: 0.6, same: 0.35 };

/* jaBlocks / zhBlocks：[{t:'p', text, ruby?} | {t:'br'} | {t:'img', src} | {t:'gap'}]
   options.glossOf：见 units()。没有就只靠汉字和内置词表
   options.unfiltered：这份汉化是没筛过的页面（见 linovelib.cjs parsePage 的 unfiltered），对齐照做，但不下「能不能用」的结论 */
function alignChapter(jaBlocks = [], zhBlocks = [], options = {}) {
  const ja = units(jaBlocks, 'ja', options);
  const zh = units(zhBlocks, 'zh');
  lexicon(ja, zh);
  let { beads } = alignUnits(ja, zh);
  const lengthOf = list => list.reduce((sum, i) => sum + ja[i].len, 0);
  if (lengthOf(beads.filter(bead => bead.sure).flatMap(bead => bead.ja)) < PERFECT.same * lengthOf(ja.map((_, i) => i))) {
    beads = beads.flatMap(bead => bead.sure ? [...bead.ja.map(i => ({ ja: [i], zh: [] })), ...bead.zh.map(j => ({ ja: [], zh: [j] }))] : [bead]);
  }
  const zhOf = new Map(); // 日文句 → 配上的中文句（序号）
  const state = new Map();
  for (const bead of beads) {
    if (bead.sure) {
      bead.ja.forEach((i, at) => {
        state.set(i, at === bead.ja.length - 1 ? 'ok' : 'joined');
        if (at === bead.ja.length - 1) zhOf.set(i, bead.zh);
      });
    } else for (const i of bead.ja) state.set(i, bead.truncated ? 'truncated' : 'missing');
  }
  const paired = new Set([...zhOf.values()].flat());
  const rows = [];
  const rowOfZh = new Map(); // 中文句 → 行
  const piecesOf = new Map(); // 日文 block → [{ 句, 这一行, 是不是这一句的最后一行 }]
  ja.forEach((unit, i) => unit.pieces.forEach((piece, at) => {
    if (!piecesOf.has(piece.block)) piecesOf.set(piece.block, []);
    piecesOf.get(piece.block).push({ i, piece, last: at === unit.pieces.length - 1 });
  }));
  jaBlocks.forEach((block, index) => {
    if (block.t !== 'p') { rows.push({ t: block.t, ...(block.src ? { src: block.src } : {}) }); return; }
    const pieces = piecesOf.get(index);
    if (!pieces) { rows.push({ t: 'p', ja: block, zh: [], state: 'separator' }); return; }
    for (const { i, piece, last } of pieces) {
      const kind = state.get(i) || 'missing';
      /* 一组里的译文放在最后一行下面：读完整句日文再看译文。joined = 译文在后面的行 */
      const row = { t: 'p', ja: slice(block, piece.start, piece.end), zh: [], state: kind === 'truncated' ? 'missing' : kind === 'ok' && !last ? 'joined' : kind };
      if (kind === 'truncated') row.reason = 'truncated';
      if (kind === 'ok' && last) {
        row.zh = zhOf.get(i).map(j => zh[j].text.trim());
        for (const j of zhOf.get(i)) rowOfZh.set(j, row);
      }
      rows.push(row);
    }
  });
  /* 没配上的中文句（版本差异）不进正文：记在它前面最近一句配上的中文所在的行上（extra），开头的记在第一行（extraBefore） */
  const firstText = rows.find(row => row.t === 'p' && row.state !== 'separator');
  let anchor = null;
  zh.forEach((unit, j) => {
    if (unit.gap) return;
    if (paired.has(j)) { anchor = rowOfZh.get(j); return; }
    const row = anchor || firstText;
    if (!row) return;
    (row[anchor ? 'extra' : 'extraBefore'] ||= []).push(unit.text.trim());
    rowOfZh.set(j, row);
  });
  placeZhImages(rows, zhBlocks, zh, rowOfZh);

  const all = ja.map((_, i) => i);
  const matched = all.filter(i => ['ok', 'joined'].includes(state.get(i)));
  const real = zh.map((unit, j) => unit.gap ? -1 : j).filter(j => j >= 0);
  const weight = (units, list) => list.reduce((sum, index) => sum + units[index].len, 0);
  const share = { ja: all.length ? weight(ja, matched) / weight(ja, all) : 0, zh: real.length ? weight(zh, real.filter(j => paired.has(j))) / weight(zh, real) : 0 };
  const truncated = zh.some(unit => unit.gap);
  const round = value => Math.round(value * 1000) / 1000;
  /* none 没有可比的：汉化没有，或者原文这一话没有文字（只有插图）/ truncated 汉化没取全 /
     unfiltered 汉化里可能混着页面上不显示的重复段落，还没筛过 / edition 和原文不是一个版本，对不上的太多。
     前三种说的是「这一次拿到的东西不能下结论」，不算这本汉化的一票 */
  const reason = !real.length || !all.length ? 'none' : truncated ? 'truncated' : options.unfiltered ? 'unfiltered'
    : share.ja >= PERFECT.ja && share.zh >= PERFECT.zh ? '' : 'edition';
  return {
    rows,
    /* 这份汉化能不能当这一话的译文：能（true）就只用它，不能就整话换别的译文来源，不混排 */
    perfect: !reason,
    reason,
    coverage: { ja: round(share.ja), zh: round(share.zh) },
    stats: {
      ja: ja.length, zh: real.length, ok: matched.length, missing: all.length - matched.length, extra: real.length - paired.size,
      joined: rows.filter(row => row.state === 'joined').length, truncated: rows.filter(row => row.reason === 'truncated').length,
    },
  };
}

/* 汉化里的插图按原位置插回：跟在它前面那段汉化所在的行后面（汉化开头的图放在最前）。
   按那段汉化的序号找行，不按文字找：「嗯。」这种短句在一话里常出现好几次。
   日文原文自己的挿絵已经在行里；同一张图两边都有时不重复 */
function placeZhImages(rows, zhBlocks, zh, rowOfZh) {
  const seen = new Set(rows.filter(row => row.t === 'img').map(row => row.src));
  const lastOfPara = new Map();
  zh.forEach((unit, j) => { if (!unit.gap) lastOfPara.set(unit.para, j); });
  let after = -1;
  let previous = -1; // 图前面最近一段汉化（block 序号）
  zhBlocks.forEach((block, index) => {
    if (block.t === 'p' && lastOfPara.has(index)) { previous = index; return; }
    if (block.t !== 'img' || !block.src || seen.has(block.src)) return;
    seen.add(block.src);
    const anchor = previous >= 0 ? rowOfZh.get(lastOfPara.get(previous)) : null;
    if (anchor) after = Math.max(after, rows.indexOf(anchor));
    rows.splice(after + 1, 0, { t: 'img', src: block.src, side: 'zh' });
    after += 1;
  });
}

/* 两话是不是同一话：开头一段里有几句是靠用词对上的（长度相近不算，不相干的两话长度也常相近） */
function chapterEvidence(jaBlocks, zhBlocks) {
  const head = blocks => blocks.filter(block => block.t === 'p').slice(0, 24);
  const ja = units(head(jaBlocks), 'ja');
  const zh = units(head(zhBlocks), 'zh');
  return alignUnits(ja, zh).beads.filter(bead => bead.sure && bead.tier === 'anchor').length;
}

module.exports = { alignChapter, alignUnits, chapterEvidence, units, lexicon, glossTerms, features, sentenceSpans, kanjiNumber, numbers, P, PERFECT };
