/* SPDX-License-Identifier: GPL-3.0-or-later
   MeguLit kana module · interface text in the three interface languages.
   2026-12-22 (学习 → 五十音 in English or Japanese still read Chinese on every sub-page): the lesson, chart, games,
   play, results, log and kanji pages take their words from here, picked by <html lang> like the kana index (KT in
   views/index.js). Teaching content (kana, example words, readings) is not translated; a word's meaning is given in
   English on the English interface and left out on the Japanese one, as the index card does. Stored values (run.why,
   run.ended, game and difficulty ids) stay as they are and are only named here. */
export const lang=()=>{const l=String(globalThis.document?.documentElement?.lang||'zh');return l.startsWith('ja')?'ja':l.startsWith('en')?'en':'zh';};

const zh={
 common:{
  back:'← 学习',backPractice:'← 练习',strokeCredit:'笔顺数据：KanjiVG（© Ulrich Apel，CC BY-SA 3.0）',strokes:n=>`${n} 画`,replay:'重播笔顺',playSound:'播放发音',
  lv:['未学','见过','熟悉','掌握'],hira:'平假名',kata:'片假名',cats:['清音','浊音 · 半浊音','拗音','特殊音'],
  games:{pos:'行段识别',seq:'前后假名',conv:'平片转换'},diffs:{intro:'入门',std:'标准',adv:'进阶',chal:'挑战'},
  row:r=>r+'行',dan:d=>d+'段',sokuon:'(促音)',choon:'(长音)',locale:'zh-CN',listSep:'、',sentence:'。',
  start:'开始 →',more:n=>`…另 ${n} 个`,wrongN:n=>`错 ${n} 次`,correct:'正确',achieve:'达成率',max:'满分 101.0000%',hints:'提示',
  ended:{'错满 3 次':'错满 3 次','时间到':'时间到','答完':'答完'},
  why:{
   '段错':['段判断错','认得辅音但元音判断不稳。<em>建议</em>：在五十音图里按竖列（あいうえお 段）读一遍'],
   '行错':['行判断错','元音对了、辅音混了，多半是字形相近（如 ぬ/め）。<em>建议</em>：看详情面板里的易混对比'],
   '行段都错':['整个认错','这个假名还不认识。<em>建议</em>：回到对应的一课重新学'],
   '超时':['超时','能认出但太慢。<em>建议</em>：先用入门难度（不限时）练熟，再回来'],
   '前一个错':['前一个错','往回数比往后数难，<em>建议</em>：按行倒着念几遍'],
   '后一个错':['后一个错','顺序没背熟，<em>建议</em>：按行顺着念，特别注意 や行、わ行 的空位'],
   '平片写反':['平片写反','字是对的，只是没切到片假名。这不是不会，<em>建议</em>：输入法里用 F7 / F6 切换'],
   '写错':['写错','写成了别的字。<em>建议</em>：看看错成了哪个，多半是易混组'],
   '选错':['选错','<em>建议</em>：放慢一点，先在心里读出来再选']
  },
  volume:'发音',volumeAria:'发音音量',volumeTitle:'五十音发音音量，不影响游戏朗读',aiVoiceDown:'AI 发音不可用：',loadFailed:'加载失败：'
 },
 hint:{
  originH:o=>`由「${o}」的草书演变来`,originK:o=>`取自「${o}」的一部分`,daku:'在清音右上加「゛」，读音变浊',handa:'在 は行 右上加「゜」，读 p 音',
  yoon:(k0,k1,r,r0,ry)=>`い段的「${k0}」加小写的「${k1}」，合成一个音节 ${r}，读一拍，不是 ${r0} + ${ry} 两拍`,
  vu:'外来音：「ウ」加「゛」，表示 v 音，日常多读成 bu',gairai:(k0,k1,r)=>`外来音：「${k0}」加小写的「${k1}」，拼出日语原本没有的 ${r} 音，只在片假名外来词里出现`,
  sokuon:k=>`促音：小写的「${k}」本身不出声，停顿一拍，再把下一个假名的辅音读得紧促（きって = kit-te，三拍）`,
  choon:'长音：把前一个假名的元音拉长一拍（ケーキ = ke-e-ki）；平假名的正式写法用元音假名表示长音（おかあさん、くうき），「ー」多见于口语和游戏台词（すごーい）',
  pair:(w,wr,p,pr)=>`「${w}」${wr}，和「${p}」${pr} 只差这一拍`
 },
 lessonTitle:t=>t,
 lesson:{
  title:(n,t)=>`第 ${n} 课 · ${t}`,cat:{seion:'',daku:'浊音',yoon:'拗音',special:'特殊音'},nWords:n=>`${n} 个词`,nKana:n=>`${n} 个`,
  steps:['认识','辨认','回忆','混合'],stepNo:['一','二','三','四'],origin:'字源',examples:'例词',inGames:'在你的游戏里',toQuiz:'开始辨认',next:'下一个',
  foundNone:k=>`你读过的游戏文本里还没遇到含「${k}」的常用词`,foundLoading:'正在查找你读过的游戏文本…',foundCount:(w,n)=>`「${w}」共出现 ${n} 次`,
  ask:{k2r:'这个假名读作？',r2k:'哪个假名读作这个音？',snd2k:'听发音，选出假名'},again:'再听一次',space:'空格',
  meta:{mix:'本课 + 已学假名混合，答错的稍后会再出现',k2r:'看假名选读音',r2k:'看罗马音或听音选假名'},
  wrongIs:(k,r)=>`是「${k}」(${r})`,lookAlike:(k,o,tip)=>`「${k}」和读作 ${o} 的假名形近：${tip}`,requeue:'这一题会在稍后再出现',
  doneTitle:t=>`${t} · 学完了`,
  doneBody:(n,words)=>`${n} 个${words?'词':'假名'}都已「见过」，答题全对的升为「熟悉」。明天复习一次全对就会成为「掌握」`,
  mcWrong:n=>`错 ${n} 次`,nextReview:'下次复习：<b>明天</b>（复习间隔 1 天，之后 3 天 → 7 天 → 21 天）',
  readable:'你的游戏里，现在能读出来的词',readableMeta:(t,n)=>`${t} · 出现 ${n} 次 · 红色是本课学过的假名`,
  readableNoneK:'游戏文本里的片假名词多是外来语，学完更多行就能读出来了',readableNoneH:'再学几行，就能读出游戏里的常用词了',
  relearn:'重学本课',nextLesson:t=>`下一课 · ${t} →`,toPractice:'去练习 →'
 },
 gojuon:{
  title:'五十音图',scriptAria:'文字',catAria:'分类',romaji:'罗马音',
  keys:'<kbd>←↑↓→</kbd> 移动 · <kbd>空格</kbd> 发音 · <kbd>1-4</kbd> 熟悉度 · <kbd>Tab</kbd> 平/片',
  special:{'促音 · 长音':'促音 · 长音','ファ 组':'ファ 组','ティ 组':'ティ 组','ウィ 组':'ウィ 组','ヴ 组':'ヴ 组','シェ 组':'シェ 组','ツァ 组':'ツァ 组'},
  colHead:c=>c+'段',rowHead:r=>r+'行',rare:'少用',
  notes:{
   seion:['や行 只有 3 个、わ行 只有 2 个：其余位置在现代日语里没有假名','「ん」单独成行，不属于任何段','点击格子查看详情，彩色小点是你的熟悉度'],
   daku:['浊音 = 清音右上加「゛」，半浊音 = は行 加「゜」','ぢ / づ 与 じ / ず 同音，只在少数词里出现（灰色标「少用」）'],
   yoon:['拗音 = い段假名 + 小写 ゃ / ゅ / ょ，合成一个音节','小写字要写得明显更小，否则会读成两个音：きや ≠ きゃ'],
   special:'促音「っ」：停顿一拍，把下一个辅音读紧（きって kitte）；长音「ー」：把前一个元音拉长一拍（ケーキ keeki）',
   gairaiK:'外来音：片假名加小写 ァ ィ ゥ ェ ォ ュ，拼出日语原本没有的音，只用在外来词里',
   gairaiH:'外来音（ファ、ティ、ヴァ……）只用片假名写，切到「片假名」查看'
  },
  subtitle:{seion:'清音 · 46',daku:'浊音 20 · 半浊音 5',yoon:'拗音 · 33',specialK:'促音 · 长音 · 外来音 26',specialH:'促音 · 长音'},
  progress:(b,n)=>`${b} / ${n} 清音已熟悉`,
  pos:{gairai:(a,b)=>`${a} + 小${b} · 外来音`,choon:'特殊音 · 长音',vu:'外来音 · ウ + ゛',sokuon:'特殊音 · 促音',yoon:(a,b)=>`${a} + 小${b}`,n:'特殊音节 · 拨音',seion:(r,d)=>`${r}行 · ${d}段`},
  compose:(a,b,r,loan,two)=>`由 ${a} 和小写的 ${b} 组成，读成一个音节「${r}」${loan?'，只在外来词里出现':`，不是「${two}」两拍`}`,
  dakuFrom:(b,m)=>`由「${b}」加「${m}」`,pairH:'平 ',pairK:'片 ',
  partsLabel:'组成 · 笔顺',strokeLabel:'笔顺',soundLabel:'发音要点',confuse:'容易混淆',confuseSub:'点击切换',mine:'我的熟悉度',mineSub:'按 1–4 也可以',
  lvNote:'练习答对会自动升级，这里可以手动修正'
 },
 games:{
  title:'练习',lede:'选一个玩法和难度。题目只从你学过的假名里出，难度越高题库越大、时间越紧',gamesHead:'玩法',gamesCount:'3 种',
  tags:{intro:'只考学过的，不限时',std:'全部清音，适中限时',adv:'加入浊音与易混',chal:'总时长限时，连续作答'},
  desc:{pos:'看到假名，判断它属于哪一行、哪一段',seq:'按五十音顺序，说出它的前一个和后一个',conv:'看到平假名写出片假名，看到片假名写出平假名'},
  cfg:{
   pos:{
    intro:{time:'不限时',timeSub:'想多久都可以',hints:'每题可看提示',hintSub:'显示罗马音首字母',pick:'点选两次：先选行，再选段'},
    std:{time:'每题 10 秒',timeSub:'超时算错',hints:'3 次',hintSub:'整局共用',pick:'点选或键盘：行用字母键，段用 a/i/u/e/o'},
    adv:{time:'每题 8 秒',timeSub:'超时算错',hints:'1 次',hintSub:'整局共用',pick:'浊音行算作独立的行，如 が行；平片混出'},
    chal:{time:'总计 90 秒',timeSub:'答得越快题越多',hints:'无',hintSub:'',pick:'全部清音 + 浊音 + 半浊音，平片混出'}},
   seq:{
    intro:{time:'不限时',timeSub:'',hints:'每题可看提示',hintSub:'显示所在的那一行',pick:'只问「后一个」，四选一'},
    std:{time:'每题 12 秒',timeSub:'超时算错',hints:'3 次',hintSub:'整局共用',pick:'前后都要答，四选一'},
    adv:{time:'每题 10 秒',timeSub:'超时算错',hints:'1 次',hintSub:'整局共用',pick:'前后都要输入，用键盘或假名键盘；平片混出'},
    chal:{time:'总计 90 秒',timeSub:'',hints:'无',hintSub:'',pick:'前后都要输入，偶尔改问「前两个」'}},
   conv:{
    intro:{time:'不限时',timeSub:'',hints:'每题可看提示',hintSub:'显示罗马音',pick:'四选一，选项里不放易混字'},
    std:{time:'每题 10 秒',timeSub:'超时算错',hints:'3 次',hintSub:'整局共用',pick:'输入作答：日语输入法或屏幕假名键盘'},
    adv:{time:'每题 8 秒',timeSub:'超时算错',hints:'1 次',hintSub:'整局共用',pick:'输入作答，易混字（シ/ツ、ソ/ン）出现概率 ×3'},
    chal:{time:'总计 90 秒',timeSub:'',hints:'无',hintSub:'',pick:'输入作答，答案会做 Unicode 规范化（NFKC、全半角统一）'}}
  },
  countOpen:'不定',countOpenSub:'错 3 次或时间到结束',countFixed:'固定题数',countN:n=>`${n} 题`,noYoon:'拗音不属于单一的段，这个玩法不出拗音',
  score:{
   intro:['满分 101.0000%：基础 100% + BREAK 奖励 1%','2 秒内答对是 CRITICAL PERFECT，4 秒内 PERFECT，再慢 GREAT','用提示算 GOOD，答错或超时 MISS；易混假名是 BREAK，占 5 倍，并决定最后的 1%'],
   std:['满分 101.0000%：基础 100% + BREAK 奖励 1%','在限时的 35% 内答对 CRITICAL PERFECT，60% 内 PERFECT，再慢 GREAT','用提示算 GOOD（BREAK 的 GOOD 更低），答错或超时 MISS'],
   adv:['满分 101.0000%：基础 100% + BREAK 奖励 1%','限时更短：35% 内 CRITICAL PERFECT，60% 内 PERFECT','易混假名出现得更多，BREAK 越多，最后 1% 越难拿满'],
   chal:['满分 101.0000%：基础 100% + BREAK 奖励 1%','2 秒内 CRITICAL PERFECT，4 秒内 PERFECT，再慢 GREAT','总计 90 秒，错满 3 次结束']
  },
  poolLearned:(n,none)=>`你已学的 ${n} 个平假名${none?'（还没学过，先用 あ行）':''}`,poolSeion:'清音 46',poolDaku:'浊音·半浊音 25',poolYoon:'拗音 33',poolMixed:'，平片混出',
  played:(n,s)=>`已玩 ${n} 个难度 · 最佳 <b>${s}</b>`,notPlayed:'还没玩过',
  difficulty:'难度',switchKeys:'切换',ruleCount:'题量',ruleTime:'时间',ruleHow:'作答方式',pool:'题库',poolCount:(n,kata)=>`${n}${kata?' × 2（平/片）':''} 个`,
  hot:b=>`${b('红框')}是易混字，出现概率更高`,
  orderNote:seq=>`<b>顺序规则：</b>按 ${seq} 排，空位直接跳过（や 的后一个是 ゆ）。「あ」只问后一个，「ん」只问前一个；跨行照常连（お → か）。浊音没有公认的前后顺序，所以这个玩法只出清音`,
  options:'选项',fixedMix:'这个难度固定平片混出',mixed:'混合',speakAfter:'答完播放发音',onlyWeak:'只练薄弱假名',weakN:n=>`（${n} 个）`,noWeak:'（近 7 天无错题）',
  best:acc=>`个人最佳 · 正确率 ${acc}`,noBest:'这个难度还没有成绩',startBtn:'开始',
  review:'复习入口',reviewEmpty:'还没有错题。玩几局之后，常错的假名会出现在这里',weakDrill:n=>`薄弱假名专项 · ${n} 个`,retryLast:n=>`上次错题再挑战 · ${n} 个`
 },
 play:{
  exit:'← 退出',escExit:'退出',mixed:' · 平片混出',kataOnly:' · 片假名',streak:'连对',lives:'机会',
  qOpen:n=>`第 ${n} 题 · 错 3 次结束`,noTimer:'不限时',secs:s=>`${s} 秒`,timeout:'超时',wrong:'不对',listen:'听发音',hint:'提示',
  posAsk:'它在哪一行、哪一段？',ph0:'① 行',ph1:'② 段',posExplain:(s,row,dan,r)=>`「${s}」在 ${row} · ${dan}（${r}）`,posHint:r=>`读音是 <b>${r}</b>，看辅音找行、看元音找段`,
  seqOrder:'顺序是 ',seqHint:(row,str,wrap)=>`它在 ${row}：${str}${wrap?'（前一个在上一行末尾）':''}`,seqStart:'（开头）',seqEnd:'（结尾）',
  askNext:'它的后一个假名是？',askPrev:'它的前一个假名是？',askBoth:'它的前一个和后一个假名是？',fillFirst:prev=>`先填${prev?'前':'后'}一个`,fillThen:prev=>`再填${prev?'前':'后'}一个`,
  convHint:r=>`读音 <b>${r}</b>`,askKata:b=>`写出对应的${b('片假名')}`,askHira:b=>`写出对应的${b('平假名')}`,typeKata:'输入片假名',typeHira:'输入平假名',
  warnHira:'这是平假名哦：输入法里按 <b>F7</b> 转成片假名，或用下方假名键盘',warnKata:'这是片假名哦：输入法里按 <b>F6</b> 转成平假名',
  ok:'确定',ime:'日语输入法直接打 · 片假名按 <b>F7</b>、平假名按 <b>F6</b> · 也可以用',kanaKb:'假名键盘',del:'⌫ 删除',
  vkNote:'从右往左按五十音排列 · ゛゜ 会和前一个字合成（か + ゛ = が）',vkName:kata=>`${kata?'片假名':'平假名'}键盘`
 },
 results:{
  empty:'还没有练习成绩，先去玩一局吧',toPractice:'去练习 →',retryTag:' · 错题再挑战',apAria:'All Perfect 全完璧',
  noRecordRetry:'错题练习不计入个人最佳',newRecord:(p,d)=>`新纪录 · 比之前的 ${p} 高 ${d}%`,firstScore:'这个难度的第一份成绩',bestGap:(b,d)=>`个人最佳 ${b} · 还差 ${d}%`,
  statOk:'答对',statTime:'总用时',statAvg:'平均每题',statBest:'最长连对',
  ledger:'达成率怎么来的',base:'基础',baseNote:'按判定计分，BREAK（易混假名）占 5 倍',bonus:'BREAK 奖励',bonusN:n=>`${n} 个 BREAK 的平均判定 × 1%`,bonusNone:'本局没有 BREAK，按全部题目计算',
  track:'答题轨迹',trackNote:'柱子越高用时越长 · 颜色是判定',trackCap:'把鼠标移到柱子上看每题详情',
  types:'错误类型',nErr:n=>`${n} 处错误`,noneWrong:'这一局没有答错',wrongKana:'答错的假名',nKana:n=>`${n} 个`,allRight:'全对',
  tagConfuse:'易混字',tagHist:n=>`近 7 天还错过 ${n} 次`,inChart:'在五十音图里看 →',
  next:'接下来',retry:'错题再挑战',retrySub:n=>`同一玩法，只出这 ${n} 个，每个至少 2 次`,weak:'薄弱假名专项',weakSub:'本局错题 + 近 7 天常错，平片转换 · 入门',
  logSeal:'手帐',log:'学习记录',logSub:'熟悉度、复习安排、历史成绩',view:'查看 →',
  change:'熟悉度变化',tomorrow:'明天复习',inDays:n=>`${n} 天后复习`,again:'再来一局',backPractice:'返回练习',
  capQ:n=>`第 ${n} 题`,usedHint:' · 用了提示',
  explain:{ね:'和 れ、わ 左半边相同，看右边收尾：ね 带小圈',れ:'和 ね、わ 左半边相同：れ 右边向上挑',わ:'和 ね、れ 左半边相同：わ 右边是圆弧',ぬ:'和 め 很像：ぬ 末尾有小圈',め:'和 ぬ 很像：め 没有小圈',そ:'读 so，在 さ行 · お段',ち:'读 chi，在 た行 · い段；是 さ 的左右镜像',シ:'点竖排、末笔从下往上挑；ツ 的点横排、末笔往下撇',ツ:'点横排、末笔往下撇；シ 的点竖排',ソ:'两笔都从上往下；ン 的第二笔从下往上',ン:'第二笔从左下往右上挑；ソ 两笔都往下'}
 },
 records:{
  title:'学习手帐',
  summary:(k,m,d)=>`你已经熟悉 <b>${k}</b> 个清音平假名，其中 <b>${m}</b> 个已掌握；今天有 <b>${d}</b> 个假名到了复习时间`,
  dueEyebrow:'今日复习',dueN:n=>`${n} 个假名到期`,dueNone:'今天没有到期的复习',dueNote:'复习间隔 1 → 3 → 7 → 21 天，答对进下一档，答错回到 1 天',startReview:'开始复习 →',
  familiarity:'熟悉度',darker:'颜色越深越熟',bars:['清音 · 平假名','清音 · 片假名','浊音 · 半浊音','拗音'],
  best:'个人最佳',bestNote:'分数 · 正确率 · 玩过几次',game:'玩法',runsN:n=>`${n} 次`,
  log:'练习记录',recent:n=>`最近 ${n} 局`,tagWrong:'错题',date:d=>`${d.getMonth()+1}月${d.getDate()}日`,
  week:'本周',streakDays:'连续学习天数',runs:'练习局数',answers:'答题数',accuracy:'正确率',
  weak:'近期薄弱',noWeak:'近 7 天没有错题',drill:n=>`专项训练这 ${n} 个 →`,boxes:'复习盒',days:n=>`${n} 天`,boxNote:'右边的盒子越多，记得越牢',
  next:'下一步',nextDue:n=>`先清掉今天到期的 ${n} 个复习，大约 2 分钟`,goReview:'开始复习',nextLesson:t=>`学下一课：${t}`,goLearn:'去学习',
  nextAdv:'清音都熟悉了，试试进阶难度，加入浊音和拗音',goPractice:'去练习'
 },
 kanji:{
  title:'汉字读音',browser:'在浏览器打开 ↗',window:'独立窗口',
  note:'<b>外部网站 · 与 MeguLit 无关</b>　下面是 PLiCy 上的《漢字でGO!》（作者 Micelle）官方页面，原样显示。MeguLit 只是推荐这款汉字读音游戏，不运营、不控制这个网站；页面里的内容、广告和链接由 PLiCy 及其广告商负责',
  opening:'正在打开 plicy.net …',noEmbed:'当前环境不能内嵌网页，请用「在浏览器打开」',embedFailed:'网页区域打开失败：',noBrowser:'无法打开浏览器',noWindow:'无法打开窗口'
 }
};

const en={
 common:{
  back:'← Learn',backPractice:'← Practice',strokeCredit:'Stroke data: KanjiVG (© Ulrich Apel, CC BY-SA 3.0)',strokes:n=>`${n} strokes`,replay:'Replay strokes',playSound:'Play sound',
  lv:['New','Seen','Familiar','Known'],hira:'Hiragana',kata:'Katakana',cats:['Basic','Voiced','Contracted','Special'],
  games:{pos:'Row and column',seq:'Before and after',conv:'Hiragana ⇄ katakana'},diffs:{intro:'Intro',std:'Standard',adv:'Advanced',chal:'Challenge'},
  row:r=>r+' row',dan:d=>d+' column',sokuon:'(pause)',choon:'(long)',locale:'en-US',listSep:', ',sentence:'. ',
  start:'Start →',more:n=>`…${n} more`,wrongN:n=>`${n} wrong`,correct:'Correct',achieve:'Achievement',max:'Max 101.0000%',hints:'Hints',
  ended:{'错满 3 次':'3 misses','时间到':'Time’s up','答完':'Finished'},
  why:{
   '段错':['Wrong column','You know the consonant but not the vowel yet. <em>Try</em>: read the chart down each column (the あいうえお columns)'],
   '行错':['Wrong row','Right vowel, wrong consonant, usually a look-alike (like ぬ/め). <em>Try</em>: the look-alike comparison in the chart’s detail panel'],
   '行段都错':['Did not know it','This kana is still new to you. <em>Try</em>: go back to its lesson'],
   '超时':['Out of time','You know it but too slowly. <em>Try</em>: get it smooth on Intro (no timer) first'],
   '前一个错':['Wrong one before','Counting back is harder than counting on. <em>Try</em>: say each row backwards a few times'],
   '后一个错':['Wrong one after','The order is not set yet. <em>Try</em>: say each row in order, minding the gaps in the や and わ rows'],
   '平片写反':['Wrong script','Right kana, wrong script: you did not switch to katakana. <em>Try</em>: F7 / F6 in your IME'],
   '写错':['Wrong kana','You wrote a different kana. <em>Try</em>: check which one; it is usually a look-alike'],
   '选错':['Wrong pick','<em>Try</em>: slow down and say it in your head before you pick']
  },
  volume:'Voice',volumeAria:'Voice volume',volumeTitle:'Kana voice volume; game narration is not affected',aiVoiceDown:'AI voice unavailable: ',loadFailed:'Could not load: '
 },
 hint:{
  originH:o=>`Grew out of the cursive form of 「${o}」`,originK:o=>`Taken from part of 「${o}」`,daku:'Add 「゛」 at the top right of the plain kana to voice it',handa:'Add 「゜」 to the は row for a p sound',
  yoon:(k0,k1,r,r0,ry)=>`「${k0}」 from the い column plus a small 「${k1}」 make one syllable, ${r}: one beat, not ${r0} + ${ry}`,
  vu:'Loanword sound: 「ウ」 plus 「゛」 writes v; in everyday speech it is often said bu',gairai:(k0,k1,r)=>`Loanword sound: 「${k0}」 plus a small 「${k1}」 spell ${r}, a sound Japanese did not have; only in katakana loanwords`,
  sokuon:k=>`Small tsu: 「${k}」 is silent; hold for one beat, then hit the next consonant hard (きって = kit-te, three beats)`,
  choon:'Long vowel: stretch the vowel before it by one beat (ケーキ = ke-e-ki); hiragana normally writes it with a vowel kana (おかあさん, くうき), and 「ー」 shows up mostly in casual speech and game lines (すごーい)',
  pair:(w,wr,p,pr)=>`「${w}」 ${wr} and 「${p}」 ${pr} differ by just this one beat`
 },
 lessonTitle:t=>t==='促音 · 长音'?'Small tsu · long vowels':t.replace('外来音','Loanwords').replace(/([^\s·]+)行/g,'$1 row'),
 lesson:{
  title:(n,t)=>`Lesson ${n} · ${t}`,cat:{seion:'',daku:'Voiced',yoon:'Contracted',special:'Special'},nWords:n=>`${n} words`,nKana:n=>`${n} kana`,
  steps:['Meet','Tell apart','Recall','Mix'],stepNo:['1','2','3','4'],origin:'Origin',examples:'Example words',inGames:'In your games',toQuiz:'Tell them apart',next:'Next',
  foundNone:k=>`No common word with 「${k}」 in the game text you have read yet`,foundLoading:'Searching the game text you have read…',foundCount:(w,n)=>`「${w}」 appears ${n} times`,
  ask:{k2r:'How is this kana read?',r2k:'Which kana makes this sound?',snd2k:'Listen and pick the kana'},again:'hear it again',space:'Space',
  meta:{mix:'This lesson mixed with kana you know; misses come back later',k2r:'See the kana, pick the reading',r2k:'See the romaji or hear it, pick the kana'},
  wrongIs:(k,r)=>`It is 「${k}」 (${r})`,lookAlike:(k,o,tip)=>`「${k}」 looks like the kana read ${o}: ${tip}`,requeue:'This one comes back later',
  doneTitle:t=>`${t} · done`,
  doneBody:(n,words)=>`All ${n} ${words?'words':'kana'} are now Seen, and the ones you never missed are Familiar. Get them all right in tomorrow’s review and they become Known`,
  mcWrong:n=>`${n} wrong`,nextReview:'Next review: <b>tomorrow</b> (then after 3 → 7 → 21 days)',
  readable:'Words in your games you can read now',readableMeta:(t,n)=>`${t} · ${n} times · red marks kana from this lesson`,
  readableNoneK:'Katakana words in games are mostly loanwords; a few more rows and you can read them',readableNoneH:'A few more rows and you can read common words in your games',
  relearn:'Redo this lesson',nextLesson:t=>`Next lesson · ${t} →`,toPractice:'Practice →'
 },
 gojuon:{
  title:'Kana chart',scriptAria:'Script',catAria:'Category',romaji:'Romaji',
  keys:'<kbd>←↑↓→</kbd> move · <kbd>Space</kbd> hear · <kbd>1-4</kbd> familiarity · <kbd>Tab</kbd> hira/kata',
  special:{'促音 · 长音':'Pause · long','ファ 组':'ファ set','ティ 组':'ティ set','ウィ 组':'ウィ set','ヴ 组':'ヴ set','シェ 组':'シェ set','ツァ 组':'ツァ set'},
  colHead:c=>c,rowHead:r=>r,rare:'rare',
  notes:{
   seion:['The や row has only 3 kana and the わ row 2; the other spots have no kana in modern Japanese','「ん」 stands alone, in no column','Click a cell for details; the colored dot is your familiarity'],
   daku:['Voiced = plain kana plus 「゛」 at the top right; p sounds = the は row plus 「゜」','ぢ / づ sound like じ / ず and appear in only a few words (marked “rare” in gray)'],
   yoon:['Contracted = an い-column kana plus a small ゃ / ゅ / ょ, read as one syllable','Write the small kana clearly smaller, or it reads as two sounds: きや ≠ きゃ'],
   special:'Small tsu 「っ」: hold for one beat and hit the next consonant hard (きって kitte); long mark 「ー」: stretch the vowel before it by one beat (ケーキ keeki)',
   gairaiK:'Loanword sounds: katakana plus a small ァ ィ ゥ ェ ォ ュ spell sounds Japanese did not have; only in loanwords',
   gairaiH:'Loanword sounds (ファ, ティ, ヴァ…) are written only in katakana; switch to Katakana to see them'
  },
  subtitle:{seion:'Basic · 46',daku:'Voiced 20 · p sounds 5',yoon:'Contracted · 33',specialK:'Pause · long · loanword sounds 26',specialH:'Pause · long'},
  progress:(b,n)=>`${b} / ${n} basic kana familiar`,
  pos:{gairai:(a,b)=>`${a} + small ${b} · loanword sound`,choon:'Special · long vowel',vu:'Loanword sound · ウ + ゛',sokuon:'Special · small tsu',yoon:(a,b)=>`${a} + small ${b}`,n:'Special · syllabic n',seion:(r,d)=>`${r} · ${d}`},
  compose:(a,b,r,loan,two)=>`${a} plus a small ${b}, read as one syllable, 「${r}」${loan?'; only in loanwords':`, not 「${two}」 in two beats`}`,
  dakuFrom:(b,m)=>`「${b}」 plus 「${m}」`,pairH:'Hira ',pairK:'Kata ',
  partsLabel:'Parts · strokes',strokeLabel:'Strokes',soundLabel:'Pronunciation',confuse:'Easy to confuse',confuseSub:'click to switch',mine:'My familiarity',mineSub:'or press 1–4',
  lvNote:'Right answers in practice raise it on their own; correct it by hand here'
 },
 games:{
  title:'Practice',lede:'Pick a game and a difficulty. Questions use only kana you have learned; higher difficulties draw from more kana with less time',gamesHead:'Games',gamesCount:'3 games',
  tags:{intro:'Only what you have learned, no timer',std:'All basic kana, moderate timer',adv:'Adds voiced kana and look-alikes',chal:'One timer for the run, nonstop'},
  desc:{pos:'See a kana and say which row and column it is in',seq:'Name the kana before and after it in gojūon order',conv:'Write the katakana for a hiragana, and the other way round'},
  cfg:{
   pos:{
    intro:{time:'No timer',timeSub:'Take your time',hints:'Every question',hintSub:'Shows the first romaji letter',pick:'Two clicks: the row first, then the column'},
    std:{time:'10 s each',timeSub:'Out of time counts as wrong',hints:'3',hintSub:'Shared across the run',pick:'Click or type: a letter key for the row, a/i/u/e/o for the column'},
    adv:{time:'8 s each',timeSub:'Out of time counts as wrong',hints:'1',hintSub:'Shared across the run',pick:'Voiced rows count as rows of their own, like が; hiragana and katakana mixed'},
    chal:{time:'90 s total',timeSub:'Answer faster, get more questions',hints:'None',hintSub:'',pick:'All basic, voiced and p-sound kana; hiragana and katakana mixed'}},
   seq:{
    intro:{time:'No timer',timeSub:'',hints:'Every question',hintSub:'Shows the row it is in',pick:'Asks only for the next one, 4 choices'},
    std:{time:'12 s each',timeSub:'Out of time counts as wrong',hints:'3',hintSub:'Shared across the run',pick:'Both before and after, 4 choices'},
    adv:{time:'10 s each',timeSub:'Out of time counts as wrong',hints:'1',hintSub:'Shared across the run',pick:'Type both, on your keyboard or the kana keyboard; hiragana and katakana mixed'},
    chal:{time:'90 s total',timeSub:'',hints:'None',hintSub:'',pick:'Type both; now and then it asks for the two before'}},
   conv:{
    intro:{time:'No timer',timeSub:'',hints:'Every question',hintSub:'Shows the romaji',pick:'4 choices, no look-alikes among them'},
    std:{time:'10 s each',timeSub:'Out of time counts as wrong',hints:'3',hintSub:'Shared across the run',pick:'Type the answer with a Japanese IME or the on-screen kana keyboard'},
    adv:{time:'8 s each',timeSub:'Out of time counts as wrong',hints:'1',hintSub:'Shared across the run',pick:'Type the answer; look-alikes (シ/ツ, ソ/ン) come up 3× as often'},
    chal:{time:'90 s total',timeSub:'',hints:'None',hintSub:'',pick:'Type the answer; it is Unicode-normalized (NFKC, full and half width alike)'}}
  },
  countOpen:'Open',countOpenSub:'Ends at 3 misses or when time runs out',countFixed:'Fixed count',countN:n=>`${n} questions`,noYoon:'Contracted kana belong to no single column, so this game leaves them out',
  score:{
   intro:['Max 101.0000%: 100% base + 1% BREAK bonus','Right within 2 s is CRITICAL PERFECT, within 4 s PERFECT, slower GREAT','A hint makes it GOOD, a miss or timeout MISS; look-alike kana are BREAK notes, weigh 5× and decide the last 1%'],
   std:['Max 101.0000%: 100% base + 1% BREAK bonus','Right within 35% of the limit is CRITICAL PERFECT, within 60% PERFECT, slower GREAT','A hint makes it GOOD (lower for BREAK), a miss or timeout MISS'],
   adv:['Max 101.0000%: 100% base + 1% BREAK bonus','Tighter limit: within 35% CRITICAL PERFECT, within 60% PERFECT','More look-alike kana: the more BREAK notes, the harder the last 1%'],
   chal:['Max 101.0000%: 100% base + 1% BREAK bonus','Within 2 s CRITICAL PERFECT, within 4 s PERFECT, slower GREAT','90 s in total; 3 misses end the run']
  },
  poolLearned:(n,none)=>`The ${n} hiragana you have learned${none?' (none yet, so the あ row)':''}`,poolSeion:'46 basic',poolDaku:'25 voiced',poolYoon:'33 contracted',poolMixed:', hiragana and katakana mixed',
  played:(n,s)=>`Played on ${n} ${n===1?'difficulty':'difficulties'} · best <b>${s}</b>`,notPlayed:'Not played yet',
  difficulty:'Difficulty',switchKeys:'switch',ruleCount:'Questions',ruleTime:'Time',ruleHow:'How to answer',pool:'Kana pool',poolCount:(n,kata)=>`${n}${kata?' × 2 (hira/kata)':''} kana`,
  hot:b=>`${b('Red boxes')} are look-alikes and come up more often`,
  orderNote:seq=>`<b>Order:</b> ${seq}, skipping the gaps (after や comes ゆ). あ only asks for the next one and ん only for the one before; rows run on (お → か). Voiced kana have no agreed order, so this game uses basic kana only`,
  options:'Options',fixedMix:'Hiragana and katakana are always mixed at this difficulty',mixed:'Mixed',speakAfter:'Play the sound after each answer',onlyWeak:'Weak kana only',weakN:n=>` (${n})`,noWeak:' (no misses in the last 7 days)',
  best:acc=>`Personal best · ${acc} correct`,noBest:'No score at this difficulty yet',startBtn:'Start',
  review:'Review',reviewEmpty:'No misses yet. After a few runs, the kana you often miss show up here',weakDrill:n=>`Weak kana drill · ${n}`,retryLast:n=>`Retry last misses · ${n}`
 },
 play:{
  exit:'← Exit',escExit:'exit',mixed:' · mixed',kataOnly:' · katakana',streak:'Streak',lives:'Lives',
  qOpen:n=>`Question ${n} · 3 misses end it`,noTimer:'No timer',secs:s=>`${s} s`,timeout:'Time’s up',wrong:'Not quite',listen:'Listen',hint:'Hint',
  posAsk:'Which row and column?',ph0:'① Row',ph1:'② Column',posExplain:(s,row,dan,r)=>`「${s}」 is in the ${row}, ${dan} (${r})`,posHint:r=>`It reads <b>${r}</b>: the consonant gives the row, the vowel the column`,
  seqOrder:'Order: ',seqHint:(row,str,wrap)=>`It is in the ${row}: ${str}${wrap?' (the one before ends the row above)':''}`,seqStart:'(start)',seqEnd:'(end)',
  askNext:'Which kana comes after it?',askPrev:'Which kana comes before it?',askBoth:'Which kana come before and after it?',fillFirst:prev=>`The one ${prev?'before':'after'} first`,fillThen:prev=>`Now the one ${prev?'before':'after'}`,
  convHint:r=>`Reads <b>${r}</b>`,askKata:b=>`Write it in ${b('katakana')}`,askHira:b=>`Write it in ${b('hiragana')}`,typeKata:'Type katakana',typeHira:'Type hiragana',
  warnHira:'That is hiragana: press <b>F7</b> in your IME to turn it into katakana, or use the kana keyboard below',warnKata:'That is katakana: press <b>F6</b> in your IME to turn it into hiragana',
  ok:'OK',ime:'Type with a Japanese IME · <b>F7</b> for katakana, <b>F6</b> for hiragana · or use the',kanaKb:'kana keyboard',del:'⌫ Delete',
  vkNote:'In gojūon order, right to left · ゛゜ join the kana before them (か + ゛ = が)',vkName:kata=>`${kata?'Katakana':'Hiragana'} keyboard`
 },
 results:{
  empty:'No practice scores yet. Play a round first',toPractice:'Practice →',retryTag:' · retrying misses',apAria:'All Perfect',
  noRecordRetry:'Retry runs do not count toward your best',newRecord:(p,d)=>`New record · ${d}% above your previous ${p}`,firstScore:'Your first score at this difficulty',bestGap:(b,d)=>`Best ${b} · ${d}% to go`,
  statOk:'Correct',statTime:'Total time',statAvg:'Per question',statBest:'Best streak',
  ledger:'Breakdown',base:'Base',baseNote:'Scored by judgment; BREAK (look-alike kana) weighs 5×',bonus:'BREAK bonus',bonusN:n=>`Average judgment of ${n} BREAK ${n===1?'note':'notes'} × 1%`,bonusNone:'No BREAK notes this run, so every question counts',
  track:'Answer timeline',trackNote:'Taller bars took longer · color is the judgment',trackCap:'Hover a bar to see that question',
  types:'Mistake types',nErr:n=>`${n} ${n===1?'mistake':'mistakes'}`,noneWrong:'No mistakes this run',wrongKana:'Missed kana',nKana:n=>`${n}`,allRight:'All correct',
  tagConfuse:'Look-alike',tagHist:n=>`Also missed ${n}× in the last 7 days`,inChart:'See it in the chart →',
  next:'Up next',retry:'Retry misses',retrySub:n=>`Same game, only these ${n}, each at least twice`,weak:'Weak kana drill',weakSub:'This run’s misses and frequent misses from the last 7 days · Hiragana ⇄ katakana · Intro',
  logSeal:'Log',log:'Study log',logSub:'Familiarity, review schedule, past scores',view:'Open →',
  change:'Familiarity changes',tomorrow:'Review tomorrow',inDays:n=>`Review in ${n} days`,again:'Play again',backPractice:'Back to practice',
  capQ:n=>`Q${n}`,usedHint:' · used a hint',
  explain:{ね:'Same left half as れ and わ; look at the right: ね ends in a small loop',れ:'Same left half as ね and わ: れ flicks up on the right',わ:'Same left half as ね and れ: わ ends in an arc',ぬ:'Close to め: ぬ ends in a small loop',め:'Close to ぬ: め has no loop',そ:'Reads so: さ row, お column',ち:'Reads chi: た row, い column; a mirror image of さ',シ:'Dots stacked, last stroke flicks up; ツ has its dots side by side and sweeps down',ツ:'Dots side by side, last stroke sweeps down; シ has its dots stacked',ソ:'Both strokes go down; ン’s second stroke goes up',ン:'The second stroke flicks from lower left to upper right; both of ソ’s go down'}
 },
 records:{
  title:'Study log',
  summary:(k,m,d)=>`You know <b>${k}</b> basic hiragana, <b>${m}</b> of them fully; <b>${d}</b> kana are due for review today`,
  dueEyebrow:'Today’s review',dueN:n=>`${n} kana due`,dueNone:'Nothing is due today',dueNote:'Reviews come after 1 → 3 → 7 → 21 days; a right answer moves a kana up, a miss sends it back to 1 day',startReview:'Start review →',
  familiarity:'Familiarity',darker:'Darker means better known',bars:['Basic · hiragana','Basic · katakana','Voiced','Contracted'],
  best:'Personal bests',bestNote:'Score · accuracy · runs',game:'Game',runsN:n=>`${n} ${n===1?'run':'runs'}`,
  log:'Practice history',recent:n=>`Last ${n} ${n===1?'run':'runs'}`,tagWrong:'Misses',date:d=>d.toLocaleDateString('en-US',{month:'short',day:'numeric'}),
  week:'This week',streakDays:'Day streak',runs:'Runs',answers:'Answers',accuracy:'Accuracy',
  weak:'Recent weak spots',noWeak:'No misses in the last 7 days',drill:n=>`Drill these ${n} →`,boxes:'Review boxes',days:n=>`${n} d`,boxNote:'The more kana in the boxes on the right, the better they stick',
  next:'Next step',nextDue:n=>`Clear today’s ${n} due reviews first, about 2 minutes`,goReview:'Start review',nextLesson:t=>`Next lesson: ${t}`,goLearn:'Study',
  nextAdv:'You know all the basic kana. Try Advanced, which adds voiced and contracted kana',goPractice:'Practice'
 },
 kanji:{
  title:'Kanji readings',browser:'Open in browser ↗',window:'Separate window',
  note:'<b>External site · not part of MeguLit</b>　Below is the official 漢字でGO! page (by Micelle) on PLiCy, shown as is. MeguLit only recommends this kanji reading game; it does not run or control the site. The page’s content, ads and links are the responsibility of PLiCy and its advertisers',
  opening:'Opening plicy.net…',noEmbed:'Pages cannot be embedded here; use “Open in browser”',embedFailed:'Could not open the page area: ',noBrowser:'Could not open the browser',noWindow:'Could not open the window'
 }
};

const ja={
 common:{
  back:'← 学習',backPractice:'← 練習',strokeCredit:'書き順データ：KanjiVG（© Ulrich Apel、CC BY-SA 3.0）',strokes:n=>`${n} 画`,replay:'書き順をもう一度',playSound:'発音を再生',
  lv:['未学習','見た','なじみ','習得'],hira:'ひらがな',kata:'カタカナ',cats:['清音','濁音 · 半濁音','拗音','特殊音'],
  games:{pos:'行と段',seq:'前後の仮名',conv:'ひらがな⇄カタカナ'},diffs:{intro:'入門',std:'標準',adv:'上級',chal:'挑戦'},
  row:r=>r+'行',dan:d=>d+'段',sokuon:'(促音)',choon:'(長音)',locale:'ja-JP',listSep:'、',sentence:'。',
  start:'はじめる →',more:n=>`…ほか ${n} 文字`,wrongN:n=>`${n} 回ミス`,correct:'正解',achieve:'達成率',max:'満点 101.0000%',hints:'ヒント',
  ended:{'错满 3 次':'3 回ミス','时间到':'時間切れ','答完':'完走'},
  why:{
   '段错':['段のミス','子音はわかるが母音があやふや。<em>おすすめ</em>：五十音図を縦に（あいうえお の段ごとに）読む'],
   '行错':['行のミス','母音は合っていて子音を取り違え。たいてい形の似た字（ぬ/め など）。<em>おすすめ</em>：詳細パネルのまぎらわしい字の比較を見る'],
   '行段都错':['読めなかった','この仮名はまだ覚えていません。<em>おすすめ</em>：その課に戻って学び直す'],
   '超时':['時間切れ','読めるけれど遅い。<em>おすすめ</em>：入門（時間制限なし）で慣れてから戻る'],
   '前一个错':['前の仮名のミス','さかのぼるのは先へ進むより難しい。<em>おすすめ</em>：行ごとに逆から何度か唱える'],
   '后一个错':['次の仮名のミス','順番がまだあいまい。<em>おすすめ</em>：行ごとに順に唱え、や行・わ行の空きに注意'],
   '平片写反':['ひら・カタ逆','字は合っていて、カタカナへの切り替えだけ。<em>おすすめ</em>：入力中に F7 / F6 で切り替え'],
   '写错':['書き間違い','別の字を書いています。<em>おすすめ</em>：どの字と取り違えたかを確認。たいていまぎらわしい字です'],
   '选错':['選び間違い','<em>おすすめ</em>：少しゆっくり、頭の中で読んでから選ぶ']
  },
  volume:'発音',volumeAria:'発音の音量',volumeTitle:'五十音の発音の音量。ゲームの読み上げには影響しません',aiVoiceDown:'AI 音声を使えません：',loadFailed:'読み込めませんでした：'
 },
 hint:{
  originH:o=>`「${o}」の草書体から`,originK:o=>`「${o}」の一部から`,daku:'清音の右上に「゛」をつけて濁音に',handa:'は行の右上に「゜」をつけると p の音',
  yoon:(k0,k1,r,r0,ry)=>`い段の「${k0}」に小さい「${k1}」をつけた 1 音節 ${r}。${r0} + ${ry} の 2 拍ではなく 1 拍`,
  vu:'外来音：「ウ」に「゛」で v の音。ふだんは bu と発音されることが多い',gairai:(k0,k1,r)=>`外来音：「${k0}」に小さい「${k1}」で、もとの日本語にない ${r} の音。カタカナの外来語だけで使う`,
  sokuon:k=>`促音：小さい「${k}」は音を出さずに 1 拍止め、次の子音を詰めて発音（きって = kit-te、3 拍）`,
  choon:'長音：前の仮名の母音を 1 拍のばす（ケーキ = ke-e-ki）。ひらがなでは母音の仮名で書くのが正式（おかあさん、くうき）で、「ー」は話し言葉やゲームのせりふに多い（すごーい）',
  pair:(w,wr,p,pr)=>`「${w}」${wr} と「${p}」${pr} の違いはこの 1 拍だけ`
 },
 lessonTitle:t=>t.replace('长音','長音'),
 lesson:{
  title:(n,t)=>`第 ${n} 課 · ${t}`,cat:{seion:'',daku:'濁音',yoon:'拗音',special:'特殊音'},nWords:n=>`${n} 語`,nKana:n=>`${n} 文字`,
  steps:['覚える','見分ける','思い出す','まとめ'],stepNo:['一','二','三','四'],origin:'字源',examples:'例語',inGames:'あなたのゲームでは',toQuiz:'見分けへ進む',next:'次へ',
  foundNone:k=>`読んだゲームのテキストに「${k}」を含むよく使う語はまだありません`,foundLoading:'読んだゲームのテキストを検索中…',foundCount:(w,n)=>`「${w}」は ${n} 回登場`,
  ask:{k2r:'この仮名の読みは？',r2k:'この音の仮名はどれ？',snd2k:'音を聞いて仮名を選ぶ'},again:'もう一度聞く',space:'スペース',
  meta:{mix:'この課と覚えた仮名をまぜて出題。間違えた問題はあとでもう一度',k2r:'仮名を見て読みを選ぶ',r2k:'ローマ字か音から仮名を選ぶ'},
  wrongIs:(k,r)=>`正解は「${k}」(${r})`,lookAlike:(k,o,tip)=>`「${k}」は ${o} と読む仮名と形が似ています：${tip}`,requeue:'この問題はあとでもう一度出ます',
  doneTitle:t=>`${t} · 完了`,
  doneBody:(n,words)=>`${n} ${words?'語':'文字'}すべてが「見た」になり、全問正解したものは「なじみ」に上がりました。明日の復習で全問正解すれば「習得」です`,
  mcWrong:n=>`${n} 回ミス`,nextReview:'次の復習：<b>明日</b>（その後 3 日 → 7 日 → 21 日）',
  readable:'あなたのゲームで、もう読める語',readableMeta:(t,n)=>`${t} · ${n} 回登場 · 赤はこの課で覚えた仮名`,
  readableNoneK:'ゲームのカタカナ語は外来語が多め。もう何行か覚えると読めるようになります',readableNoneH:'あと何行か覚えれば、ゲームによく出る語が読めます',
  relearn:'この課をもう一度',nextLesson:t=>`次の課 · ${t} →`,toPractice:'練習へ →'
 },
 gojuon:{
  title:'五十音図',scriptAria:'文字',catAria:'分類',romaji:'ローマ字',
  keys:'<kbd>←↑↓→</kbd> 移動 · <kbd>Space</kbd> 発音 · <kbd>1-4</kbd> 習熟度 · <kbd>Tab</kbd> ひら/カタ',
  special:{'促音 · 长音':'促音 · 長音','ファ 组':'ファ 系','ティ 组':'ティ 系','ウィ 组':'ウィ 系','ヴ 组':'ヴ 系','シェ 组':'シェ 系','ツァ 组':'ツァ 系'},
  colHead:c=>c+'段',rowHead:r=>r+'行',rare:'まれ',
  notes:{
   seion:['や行は 3 文字、わ行は 2 文字だけ。ほかの位置は現代の日本語にはありません','「ん」は単独で、どの段にも入りません','マスを押すと詳細。色の点は自分の習熟度です'],
   daku:['濁音 = 清音の右上に「゛」、半濁音 = は行に「゜」','ぢ / づ は じ / ず と同じ音で、使う語はわずか（灰色の「まれ」）'],
   yoon:['拗音 = い段の仮名 + 小さい ゃ / ゅ / ょ で 1 音節','小さい字ははっきり小さく。でないと 2 音に読まれます：きや ≠ きゃ'],
   special:'促音「っ」：1 拍止めて次の子音を詰める（きって kitte）。長音「ー」：前の母音を 1 拍のばす（ケーキ keeki）',
   gairaiK:'外来音：カタカナに小さい ァ ィ ゥ ェ ォ ュ をつけ、もとの日本語にない音を表します。外来語だけで使います',
   gairaiH:'外来音（ファ・ティ・ヴァ…）はカタカナだけで書きます。「カタカナ」に切り替えてください'
  },
  subtitle:{seion:'清音 · 46',daku:'濁音 20 · 半濁音 5',yoon:'拗音 · 33',specialK:'促音 · 長音 · 外来音 26',specialH:'促音 · 長音'},
  progress:(b,n)=>`清音 ${b} / ${n} がなじみ済み`,
  pos:{gairai:(a,b)=>`${a} + 小さい${b} · 外来音`,choon:'特殊音 · 長音',vu:'外来音 · ウ + ゛',sokuon:'特殊音 · 促音',yoon:(a,b)=>`${a} + 小さい${b}`,n:'特殊音節 · 撥音',seion:(r,d)=>`${r} · ${d}`},
  compose:(a,b,r,loan,two)=>`${a} と小さい ${b} で 1 音節「${r}」${loan?'。外来語だけで使います':`。「${two}」の 2 拍ではありません`}`,
  dakuFrom:(b,m)=>`「${b}」に「${m}」`,pairH:'ひら ',pairK:'カタ ',
  partsLabel:'構成 · 書き順',strokeLabel:'書き順',soundLabel:'発音のポイント',confuse:'まぎらわしい字',confuseSub:'クリックで切り替え',mine:'自分の習熟度',mineSub:'1–4 キーでも',
  lvNote:'練習で正解すると自動で上がります。ここで手動で直せます'
 },
 games:{
  title:'練習',lede:'遊び方と難易度を選びます。出題は覚えた仮名だけ。難易度が上がるほど範囲が広がり、時間が短くなります',gamesHead:'遊び方',gamesCount:'3 種類',
  tags:{intro:'覚えた字・時間無制限',std:'清音すべて・適度な制限',adv:'濁音とまぎらわしい字も',chal:'総時間制限・連続解答'},
  desc:{pos:'仮名を見て、何行・何段かを答える',seq:'五十音順で、前と次の仮名を答える',conv:'ひらがなを見てカタカナを、カタカナを見てひらがなを書く'},
  cfg:{
   pos:{
    intro:{time:'時間制限なし',timeSub:'じっくり考えてOK',hints:'毎問あり',hintSub:'ローマ字の頭文字を表示',pick:'2 回選ぶ：先に行、次に段'},
    std:{time:'1 問 10 秒',timeSub:'時間切れはミス',hints:'3 回',hintSub:'1 プレイで共通',pick:'クリックかキーで：行はアルファベット、段は a/i/u/e/o'},
    adv:{time:'1 問 8 秒',timeSub:'時間切れはミス',hints:'1 回',hintSub:'1 プレイで共通',pick:'濁音の行は独立した行（が行など）。ひらがな・カタカナをまぜて出題'},
    chal:{time:'合計 90 秒',timeSub:'速く答えるほど問題が増える',hints:'なし',hintSub:'',pick:'清音・濁音・半濁音すべて、ひらがな・カタカナをまぜて出題'}},
   seq:{
    intro:{time:'時間制限なし',timeSub:'',hints:'毎問あり',hintSub:'その仮名の行を表示',pick:'「次」だけを 4 択で'},
    std:{time:'1 問 12 秒',timeSub:'時間切れはミス',hints:'3 回',hintSub:'1 プレイで共通',pick:'前と次の両方を 4 択で'},
    adv:{time:'1 問 10 秒',timeSub:'時間切れはミス',hints:'1 回',hintSub:'1 プレイで共通',pick:'前と次を入力（キーボードか仮名キーボード）。ひらがな・カタカナをまぜて出題'},
    chal:{time:'合計 90 秒',timeSub:'',hints:'なし',hintSub:'',pick:'前と次を入力。ときどき「2 つ前」も聞かれます'}},
   conv:{
    intro:{time:'時間制限なし',timeSub:'',hints:'毎問あり',hintSub:'ローマ字を表示',pick:'4 択。まぎらわしい字は選択肢に入れません'},
    std:{time:'1 問 10 秒',timeSub:'時間切れはミス',hints:'3 回',hintSub:'1 プレイで共通',pick:'入力で解答：日本語入力か画面の仮名キーボード'},
    adv:{time:'1 問 8 秒',timeSub:'時間切れはミス',hints:'1 回',hintSub:'1 プレイで共通',pick:'入力で解答。まぎらわしい字（シ/ツ、ソ/ン）は 3 倍出やすい'},
    chal:{time:'合計 90 秒',timeSub:'',hints:'なし',hintSub:'',pick:'入力で解答。答えは Unicode 正規化（NFKC、全角・半角を同一視）'}}
  },
  countOpen:'不定',countOpenSub:'3 回ミスか時間切れで終了',countFixed:'問題数は固定',countN:n=>`${n} 問`,noYoon:'拗音はひとつの段に属さないため、この遊び方では出ません',
  score:{
   intro:['満点 101.0000%：基本 100% + BREAK ボーナス 1%','2 秒以内の正解は CRITICAL PERFECT、4 秒以内は PERFECT、それより遅いと GREAT','ヒントを使うと GOOD、ミスや時間切れは MISS。まぎらわしい仮名は BREAK で重みは 5 倍、最後の 1% を左右します'],
   std:['満点 101.0000%：基本 100% + BREAK ボーナス 1%','制限時間の 35% 以内で正解なら CRITICAL PERFECT、60% 以内で PERFECT、それより遅いと GREAT','ヒントを使うと GOOD（BREAK はさらに低い）、ミスや時間切れは MISS'],
   adv:['満点 101.0000%：基本 100% + BREAK ボーナス 1%','制限時間がさらに短い：35% 以内で CRITICAL PERFECT、60% 以内で PERFECT','まぎらわしい仮名が増えます。BREAK が多いほど最後の 1% は取りにくい'],
   chal:['満点 101.0000%：基本 100% + BREAK ボーナス 1%','2 秒以内 CRITICAL PERFECT、4 秒以内 PERFECT、それより遅いと GREAT','合計 90 秒、3 回ミスで終了']
  },
  poolLearned:(n,none)=>`覚えたひらがな ${n} 文字${none?'（まだないので あ行）':''}`,poolSeion:'清音 46',poolDaku:'濁音・半濁音 25',poolYoon:'拗音 33',poolMixed:'、ひらがな・カタカナ混合',
  played:(n,s)=>`${n} つの難易度でプレイ · ベスト <b>${s}</b>`,notPlayed:'まだプレイしていません',
  difficulty:'難易度',switchKeys:'切り替え',ruleCount:'問題数',ruleTime:'時間',ruleHow:'解答方法',pool:'出題範囲',poolCount:(n,kata)=>`${n}${kata?' × 2（ひら/カタ）':''} 文字`,
  hot:b=>`${b('赤枠')}はまぎらわしい字で、出やすくなります`,
  orderNote:seq=>`<b>順番：</b>${seq} の順。空きはとばします（や の次は ゆ）。「あ」は次だけ、「ん」は前だけを聞きます。行をまたいでもつながります（お → か）。濁音には決まった順番がないため、この遊び方は清音だけです`,
  options:'オプション',fixedMix:'この難易度はひらがな・カタカナをまぜて出題',mixed:'まぜる',speakAfter:'解答後に発音を再生',onlyWeak:'苦手な仮名だけ',weakN:n=>`（${n} 文字）`,noWeak:'（直近 7 日はミスなし）',
  best:acc=>`自己ベスト · 正答率 ${acc}`,noBest:'この難易度の記録はまだありません',startBtn:'はじめる',
  review:'復習',reviewEmpty:'まだミスはありません。何回か遊ぶと、よく間違える仮名がここに出ます',weakDrill:n=>`苦手な仮名の集中練習 · ${n} 文字`,retryLast:n=>`前回のミスに再挑戦 · ${n} 文字`
 },
 play:{
  exit:'← やめる',escExit:'やめる',mixed:' · ひらカタ混合',kataOnly:' · カタカナ',streak:'連続正解',lives:'ライフ',
  qOpen:n=>`第 ${n} 問 · 3 回ミスで終了`,noTimer:'時間制限なし',secs:s=>`${s} 秒`,timeout:'時間切れ',wrong:'不正解',listen:'発音を聞く',hint:'ヒント',
  posAsk:'何行・何段？',ph0:'① 行',ph1:'② 段',posExplain:(s,row,dan,r)=>`「${s}」は ${row} · ${dan}（${r}）`,posHint:r=>`読みは <b>${r}</b>。子音で行、母音で段がわかります`,
  seqOrder:'順番は ',seqHint:(row,str,wrap)=>`${row}：${str}${wrap?'（前の仮名はひとつ上の行の最後）':''}`,seqStart:'（最初）',seqEnd:'（最後）',
  askNext:'次の仮名は？',askPrev:'前の仮名は？',askBoth:'前と次の仮名は？',fillFirst:prev=>`まず${prev?'前':'次'}の仮名`,fillThen:prev=>`次は${prev?'前':'次'}の仮名`,
  convHint:r=>`読み <b>${r}</b>`,askKata:b=>`${b('カタカナ')}で書くと？`,askHira:b=>`${b('ひらがな')}で書くと？`,typeKata:'カタカナを入力',typeHira:'ひらがなを入力',
  warnHira:'それはひらがなです。入力中に <b>F7</b> でカタカナに変換するか、下の仮名キーボードを使ってください',warnKata:'それはカタカナです。入力中に <b>F6</b> でひらがなに変換してください',
  ok:'決定',ime:'日本語入力でそのまま · カタカナは <b>F7</b>、ひらがなは <b>F6</b> · または',kanaKb:'仮名キーボード',del:'⌫ 削除',
  vkNote:'五十音順に右から左へ · ゛゜ は前の字と合成されます（か + ゛ = が）',vkName:kata=>`${kata?'カタカナ':'ひらがな'}キーボード`
 },
 results:{
  empty:'まだ練習の記録がありません。まず 1 回遊んでみましょう',toPractice:'練習へ →',retryTag:' · ミスに再挑戦',apAria:'All Perfect 全完璧',
  noRecordRetry:'ミスの再挑戦は自己ベストに含めません',newRecord:(p,d)=>`新記録 · 前回の ${p} より ${d}% アップ`,firstScore:'この難易度ではじめての記録',bestGap:(b,d)=>`自己ベスト ${b} · あと ${d}%`,
  statOk:'正解',statTime:'合計時間',statAvg:'1 問平均',statBest:'最長連続正解',
  ledger:'達成率の内訳',base:'基本',baseNote:'判定ごとに計算。BREAK（まぎらわしい仮名）は 5 倍',bonus:'BREAK ボーナス',bonusN:n=>`BREAK ${n} 個の平均判定 × 1%`,bonusNone:'今回は BREAK がないため全問で計算',
  track:'解答の軌跡',trackNote:'棒が高いほど時間がかかった問題 · 色は判定',trackCap:'棒にマウスを重ねると各問の詳細',
  types:'ミスの種類',nErr:n=>`${n} 個のミス`,noneWrong:'今回はミスなし',wrongKana:'間違えた仮名',nKana:n=>`${n} 文字`,allRight:'全問正解',
  tagConfuse:'まぎらわしい字',tagHist:n=>`直近 7 日にも ${n} 回ミス`,inChart:'五十音図で見る →',
  next:'次は',retry:'ミスに再挑戦',retrySub:n=>`同じ遊び方で、この ${n} 文字だけを各 2 回以上`,weak:'苦手な仮名の集中練習',weakSub:'今回のミス + 直近 7 日でよく間違えた字 · ひらがな⇄カタカナ · 入門',
  logSeal:'手帳',log:'学習記録',logSub:'習熟度、復習予定、これまでの成績',view:'見る →',
  change:'習熟度の変化',tomorrow:'明日復習',inDays:n=>`${n} 日後に復習`,again:'もう一回',backPractice:'練習に戻る',
  capQ:n=>`第 ${n} 問`,usedHint:' · ヒント使用',
  explain:{ね:'れ・わ と左半分が同じ。右の終わりを見る：ね は小さな輪',れ:'ね・わ と左半分が同じ：れ は右を上にはねる',わ:'ね・れ と左半分が同じ：わ は右が丸い弧',ぬ:'め とそっくり：ぬ は最後に小さな輪',め:'ぬ とそっくり：め は輪なし',そ:'読みは so。さ行 · お段',ち:'読みは chi。た行 · い段。さ を左右反転した形',シ:'点は縦に並び、最後は下から上へはねる。ツ は点が横に並び、最後は下へはらう',ツ:'点は横に並び、最後は下へはらう。シ は点が縦に並ぶ',ソ:'2 画とも上から下へ。ン の 2 画目は下から上へ',ン:'2 画目は左下から右上へはねる。ソ は 2 画とも下へ'}
 },
 records:{
  title:'学習手帳',
  summary:(k,m,d)=>`清音のひらがな <b>${k}</b> 文字がなじみ済み、うち <b>${m}</b> 文字を習得。今日は <b>${d}</b> 文字が復習の時期です`,
  dueEyebrow:'今日の復習',dueN:n=>`${n} 文字が復習の時期`,dueNone:'今日の復習はありません',dueNote:'復習の間隔は 1 → 3 → 7 → 21 日。正解で次の段階へ、ミスで 1 日に戻ります',startReview:'復習をはじめる →',
  familiarity:'習熟度',darker:'色が濃いほどなじみ',bars:['清音 · ひらがな','清音 · カタカナ','濁音 · 半濁音','拗音'],
  best:'自己ベスト',bestNote:'スコア · 正答率 · プレイ回数',game:'遊び方',runsN:n=>`${n} 回`,
  log:'練習の記録',recent:n=>`直近 ${n} 回`,tagWrong:'ミス',date:d=>`${d.getMonth()+1}月${d.getDate()}日`,
  week:'今週',streakDays:'連続学習日数',runs:'練習回数',answers:'解答数',accuracy:'正答率',
  weak:'最近の苦手',noWeak:'直近 7 日はミスなし',drill:n=>`この ${n} 文字を集中練習 →`,boxes:'復習ボックス',days:n=>`${n} 日`,boxNote:'右の箱に入っている字が多いほど、しっかり覚えています',
  next:'次のステップ',nextDue:n=>`まず今日の復習 ${n} 文字を片付けましょう（約 2 分）`,goReview:'復習をはじめる',nextLesson:t=>`次の課：${t}`,goLearn:'学習へ',
  nextAdv:'清音はすべてなじみ済み。濁音と拗音が入る上級に挑戦してみましょう',goPractice:'練習へ'
 },
 kanji:{
  title:'漢字の読み',browser:'ブラウザで開く ↗',window:'別ウィンドウ',
  note:'<b>外部サイト · MeguLit とは無関係</b>　下は PLiCy 上の「漢字でGO!」（作者 Micelle）公式ページをそのまま表示しています。MeguLit はこの漢字読みゲームを紹介しているだけで、サイトの運営や管理はしていません。ページの内容・広告・リンクは PLiCy とその広告主の責任です',
  opening:'plicy.net を開いています…',noEmbed:'この環境ではページを埋め込めません。「ブラウザで開く」を使ってください',embedFailed:'ページ領域を開けませんでした：',noBrowser:'ブラウザを開けませんでした',noWindow:'ウィンドウを開けませんでした'
 }
};

export const STRINGS={zh,en,ja};
/* the strings of one page in the interface language */
export const tr=page=>(STRINGS[lang()]||zh)[page];

/* confusable-group tips and pronunciation notes: Chinese lives in data.js (CONF_TIP / SOUND_NOTE), the same keys here */
export const CONF_TIP_I18N={
 en:{'シ-ツ':'シ has its two dots stacked and the last stroke flicks up from lower left; all three strokes of ツ point down and the last sweeps from upper right to lower left','ソ-ン':'Both strokes of ソ go down; the second stroke of ン flicks up from lower left','ク-ケ-タ':'ク has only two strokes; タ is ク with one more dot; ケ’s third stroke is a long vertical','ね-れ-わ':'All three start with 「ノ + vertical」; on the right they end in a small loop, a flick up and an arc','ぬ-め':'ぬ ends in a small loop, め does not','る-ろ':'る ends in a small loop, ろ does not','あ-お-め':'お has a dot at the top right and no closed crossing stroke; め has no horizontal line','さ-き-ち':'さ and き both have crossbars, き one more; ち is a mirror image of さ','は-ほ-ま':'ほ is closed at the top; ま has no vertical on the left','い-り':'In り the right stroke is longer; in い the left','ウ-ワ-フ':'ウ has a dot on top; ワ has a left vertical; フ is a single stroke','ア-マ':'ア’s second stroke sweeps down; マ’s is a short dot','ヌ-ス':'ヌ is ス with one more dot','ユ-コ':'ユ’s bottom line sticks out to the right; コ is a closed corner','チ-テ':'チ starts with a slant; テ with a short horizontal','ナ-メ':'ナ is a horizontal plus a sweep; メ’s two strokes cross like an X','こ-に':'に has an extra vertical on the left','し-つ':'し curves vertically; つ curves horizontally','そ-ろ':'そ has a zigzag at the top','う-ら-つ':'う has a dot on top; ら has a dot and a left vertical; つ is a single stroke','ノ-ソ':'ソ is ノ with an extra dot at the top left','ロ-コ':'ロ is closed on all four sides; コ is open on the left'},
 ja:{'シ-ツ':'シ は 2 つの点が縦に並び、最後は左下から右上へはねる。ツ は 3 画とも下向きで、最後は右上から左下へはらう','ソ-ン':'ソ は 2 画とも上から下へ。ン の 2 画目は左下から右上へはねる','ク-ケ-タ':'ク は 2 画だけ。タ は ク に点がひとつ多い。ケ の 3 画目は長い縦線','ね-れ-わ':'3 つとも左は「ノ + 縦線」。右はそれぞれ小さな輪、上へのはね、丸い弧','ぬ-め':'ぬ は最後に小さな輪、め はなし','る-ろ':'る は最後に小さな輪、ろ はなし','あ-お-め':'お は右上に点があり、閉じた交差はない。め には横線がない','さ-き-ち':'さ・き はどちらも横線があり、き は 1 本多い。ち は さ の左右反転','は-ほ-ま':'ほ は上が閉じている。ま には左の縦線がない','い-り':'り は右の画が長く、い は左の画が長い','ウ-ワ-フ':'ウ は上に点。ワ は左に縦線。フ は 1 画だけ','ア-マ':'ア の 2 画目は下へはらう。マ の 2 画目は短い点','ヌ-ス':'ヌ は ス より点がひとつ多い','ユ-コ':'ユ は下の横線が右へ突き出る。コ は閉じた角','チ-テ':'チ は上がはらい。テ は上が短い横線','ナ-メ':'ナ は横線 + はらい。メ は 2 画が X 字に交差','こ-に':'に は左に縦線が 1 本多い','し-つ':'し は縦に曲がり、つ は横に曲がる','そ-ろ':'そ は上で折り返す','う-ら-つ':'う は上が点。ら は上が点で左に縦線。つ は 1 画だけ','ノ-ソ':'ソ は ノ より左上に点がひとつ多い','ロ-コ':'ロ は四方が閉じ、コ は左が開いている'}
};
export const SOUND_NOTE_I18N={
 en:{し:'Said shi, not si',ち:'Said chi, not ti',つ:'Said tsu, not tu',ふ:'Said fu, between f and h, a light puff through both lips',ら:'The ら-row consonant sits between l and r: one light tap of the tongue',を:'Said o, like お; today only a particle',ん:'The only kana that is a nasal on its own; never starts a word',じ:'Sounds like ぢ (ji)',ず:'Sounds like づ (zu)',ぢ:'Sounds like じ; found in only a few words',づ:'Sounds like ず; found in only a few words',は:'Said wa as a particle',へ:'Said e as a particle'},
 ja:{し:'shi と読む（si ではない）',ち:'chi と読む（ti ではない）',つ:'tsu と読む（tu ではない）',ふ:'fu と読む。f と h の間で、両唇から軽く息を出す',ら:'ら行の子音は l と r の間。舌先で軽く 1 回はじく',を:'o と読み、お と同じ音。現代では助詞だけ',ん:'単独で鼻音になる唯一の仮名。語頭には来ない',じ:'ぢ と同じ音（ji）',ず:'づ と同じ音（zu）',ぢ:'じ と同じ音。使う語はわずか',づ:'ず と同じ音。使う語はわずか',は:'助詞では wa と読む',へ:'助詞では e と読む'}
};
/* a word's meaning, keyed by its Chinese gloss in data.js / views/gojuon.js; Japanese shows only the notes */
export const GLOSS={
 en:{
  '邮票':'stamp','好厉害（拖长）':'amazing (drawn out)','雨':'rain','狗':'dog','海':'sea','车站':'station','声音':'sound','伞':'umbrella','北':'north','云':'cloud','今天早上':'this morning','嗓音':'voice','樱花':'cherry blossom','白色':'white','寿司':'sushi','世界':'world','天空':'sky','蛋':'egg','地图':'map','月亮':'moon','手':'hand','鸟':'bird','夏天':'summer','肉':'meat','布':'cloth','猫':'cat','喉咙':'throat','花':'flower','人':'person','船':'ship','房间':'room','星星':'star','窗户':'window','耳朵':'ear','虫子':'bug','眼睛':'eye','森林':'forest','山':'mountain','雪':'snow','夜晚':'night','明年':'next year','苹果':'apple','不在家':'not at home','历史':'history','走廊':'hallway','我':'I, me','读书（を 是助词）':'read a book (を is the particle)','书':'book',
  '学校':'school','银':'silver','状况':'condition','精神':'energy, well','饭':'rice, a meal','杂志':'magazine','时间':'time','一直':'all along','全部':'all','大象':'elephant','没关系':'it’s fine','鼻血':'nosebleed','继续':'to continue','电话':'telephone','哪里':'where','地方':'place','医院':'hospital','文化':'culture','便当':'boxed lunch','我（男性）':'I (male)','干杯':'cheers','闪闪发亮':'sparkling','天妇罗':'tempura','流利':'fluent','散步':'a walk',
  '客人':'guest','九':'nine','今天':'today','照片':'photo','作业':'homework','用餐':'a meal','茶':'tea','注意':'caution','稍微':'a little','喵':'meow','入学':'school entry','妻子（旧）':'wife (old-fashioned)','一百':'one hundred','呼（风声）':'whoosh (wind)','表':'table, chart','脉搏':'pulse','音乐剧':'musical','姓氏':'family name','省略':'abbreviation','龙':'dragon','旅行':'trip','相反':'the reverse','牛奶':'milk','金鱼':'goldfish','回头见':'see you','上课':'class, lesson','擅长':'good at','三百':'three hundred','呼呼（风）':'howling (wind)','生病':'illness','八百':'eight hundred','嗖':'whizz','蹦蹦跳跳':'hopping',
  '杯子':'cup','蛋糕':'cake','粉丝':'fan','胶卷':'film','咖啡馆':'café','叉子':'fork','融合':'fusion','派对':'party','晚餐':'dinner','纹身':'tattoo','印度教':'Hindu','二重唱':'duet','眨眼':'wink','网络':'web','水':'water','耶（欢呼）':'yay','小提琴':'violin','维纳斯':'Venus','爱（love）':'love','面纱':'veil','主唱':'vocals','厨师':'chef','检查':'check','喷气机':'jet','莫扎特':'Mozart','较少见':'rare','齐柏林飞艇':'zeppelin','意大利民歌':'canzone',
  '冰淇淋':'ice cream','墨水':'ink','病毒':'virus','空调':'air conditioner','橙子':'orange','相机':'camera','亲吻':'kiss','班级':'class','咖啡':'coffee','沙拉':'salad','衬衫':'shirt','汤':'soup','毛衣':'sweater','沙发':'sofa','出租车':'taxi','奶酪':'cheese','旅行团':'tour','电视':'TV','番茄':'tomato','刀':'knife','新闻':'news','面条':'noodles','领带':'necktie','笔记本':'notebook','汉堡':'hamburger','英雄':'hero','直升机':'helicopter','酒店':'hotel','口罩':'face mask','气氛':'mood','邮件':'email','模特':'model','码':'yard','制服':'uniform','酸奶':'yogurt','收音机':'radio','丝带':'ribbon','规则':'rule','柠檬':'lemon','机器人':'robot','葡萄酒':'wine','现代几乎只出现在助词「を」的片假名写法里':'Today almost only seen when the particle を is written in katakana','面包':'bread',
  '玻璃':'glass','吉他':'guitar','玻璃杯':'a glass','游戏':'game','终点':'goal','披萨':'pizza','果汁':'juice','零':'zero','区域':'zone','舞蹈':'dance','几乎不用':'almost never used','约会':'date','门':'door','公交车':'bus','大楼':'building','博客':'blog','床':'bed','球':'ball','钢琴':'piano','泳池':'pool','笔':'pen','邮筒':'mailbox',
  '露营':'camping','可爱':'cute','东张西望':'looking around','射门':'shot (at goal)','商店':'shop','机会':'chance','郁金香':'tulip','巧克力':'chocolate','保险丝':'fuse','豹':'leopard','缅甸':'Myanmar','音乐':'music','背包':'backpack','搞笑段子':'gag','饺子':'dumplings','果酱':'jam','慢跑':'jogging','景观':'view','果泥':'purée',
  '邮票 / 来':'stamp / to come','刚才 / 前端':'just now / the tip','更加 / 原本':'more / originally','去了 / 在':'went / was there','奶奶 / 阿姨':'grandmother / aunt','爷爷 / 叔叔':'grandfather / uncle','勇气 / 雪':'courage / snow','好厉害（拖长）/ 厉害':'amazing (drawn out) / amazing','啤酒 / 大楼':'beer / building','超市':'supermarket','足球':'soccer','读书（助词）':'read a book (particle)'
 },
 ja:{'较少见':'あまり使われない','几乎不用':'ほとんど使われない','现代几乎只出现在助词「を」的片假名写法里':'現代では助詞「を」をカタカナで書くときくらい'}
};
export const gloss=zhText=>{const l=lang();if(l==='zh')return zhText;return (GLOSS[l]&&GLOSS[l][zhText])||'';};
/* (促音) / (长音) in place of romaji */
export const romaLabel=r=>{const c=tr('common');return r==='(促音)'?c.sokuon:r==='(长音)'?c.choon:r;};
/* a lesson title from data.js (あ行, 促音 · 长音, 外来音 · ファ ティ) in the interface language */
export const lessonTitle=t=>tr('lessonTitle')(String(t||''));
