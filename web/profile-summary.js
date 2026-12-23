// SPDX-License-Identifier: GPL-3.0-or-later
const layerNames = {
 'seed-skeleton':'内置 Seed 基础适配',
 'seed-game':'内置 Seed 游戏适配',
 seed:'内置 Seed 版本适配',
 'official-game':'官方游戏适配',
 official:'官方版本适配',
};

const settingNames = {
 'input.keepPhysicalWheelOutsideLookup':'点读框外的游戏区域接收原始滚轮输入',
 'input.choicesToGame':'原位显示的选项把点击交给游戏自己的选项',
 'diagnostics.gpuDrawProbe':'GPU 绘制探针',
 'source.ocrDialogue':'将 OCR 识别的文字用作台词',
 'source.textPath':'网页游戏的台词取自页面本身',
 'source.ocrScenePages':'对话框不在时用 OCR 读画面里的图片文字',
 'source.scriptSemantics':'剧本语义判断',
 'source.scriptReading':'按剧本显示姓名、选项和注音并关联原声',
 'source.arrowSoundCaptions':'双箭头开头的音效字幕不当台词',
 'source.uiTextRoute':'只读界面文本来源',
 'source.inlineColors':'同步正文中的局部字色',
 'source.speakerColors':'角色颜色',
 'source.formLabels':'读取表单中的可见标签',
 'source.scriptNameLines':'按剧本分出姓名框文字',
 'source.scriptWholeBox':'按剧本整框读取多行台词',
 'source.utageMarkup':'按宴的规则读文字标签（破折号、显示控制）',
 'source.artemisIetPages':'按 Artemis IET 剧本读取整页台词和选项',
 'source.emulatorGuestWrite':'模拟器游戏：把原文在游戏内存里换成空白（实验）',
 'source.yuzuUnitySetters':'Switch 上的 Unity 游戏：未适配的作品从 Unity 文本组件读台词',
 'source.logStreamLines':'出现这些行的文本流是调试日志，不当台词',
 'source.bgiQuoteSpans':'BGI 保留同句结尾的连续台词片段',
 'source.artemisQuoteSpans':'Artemis 跨片段引号台词合并',
 'source.artemisDialogLayer':'Artemis 对话框所在图层编号（对话框不在时收起台词）',
 'source.autoSelectSkip':'不自动选为台词的文本流',
 'source.keepStream':'选中后不再换走的台词文本流',
 'source.stripCodes':'先从台词里去掉的引擎控制码',
 'source.embedGlyphPieces':'逐字排版、隐藏时整段清空的文本流',
 'source.firstGlyphSiblings':'同一钩子只发首次绘制字形的上下文改用整句兄弟流',
 'source.firstSentence':'可写回的流第一句没有假名也选中（以句末标点结尾）',
 'source.scriptStreamPick':'按剧本原文改选台词文本流',
 'source.scriptSpeakerCommentPrefix':'剧本注释里的角色名标记',
 'page.skipMergedTail':'快进合并文本只留最后几句（字数）',
 'source.siglusDbsNameColumn':'Siglus DBS 人名列编号',
 'source.versionMatch':'版本层怎么认',
 'placement.firstLineAnchor':'首行定位基准',
 'placement.scriptLayout':'使用剧本指定的逐句排版',
 'placement.dialogueArea':'游戏对话区参考位置',
 'placement.fitDialogueArea':'按游戏画面缩放字号并将译文限制在对话区底边以上',
 'placement.speakerArea':'游戏姓名框参考位置',
 'placement.coverFrameLook':'悬浮框的默认样式',
 'placement.coverFrameArea':'悬浮框参考位置',
 'placement.coverFrameRadius':'悬浮框圆角（参考像素）',
 'placement.lineOffsetY':'原文行垂直偏移（像素）',
 'placement.drawWhileBlanking':'隐藏过程中由阅读器绘制原文',
 'placement.translationGrowsDown':'译文只向下展开','placement.bottomReserveLines':'底部按钮区预留行数','placement.translationButtonRows':'译文让开的底部按钮行数',
 'placement.orphanDraw':'重绘未配对的隐藏行',
 'placement.translationAbove':'译文放不下时可移到日文上方',
 'placement.translationPastBox':'译文换行宽度可越过阅读框，延伸到游戏窗口右边',
 'placement.calibrateThenHide':'前几句原文照常显示并用来校准版面，校准通过后再隐藏原文、在原位画字',
 'layout.defaultLineOffset':'无注音时的默认日文行距偏移（em）',
 'layout.defaultRubyLineOffset':'有注音时的默认日文行距偏移（em）',
 'page.probeDialogRecovery':'输入后检查游戏对话框是否重新出现',
 'page.sceneAspectReturn':'按原画面比例确认是否已返回正文',
 'page.sideBacklog':'从辅助文本流识别回想页并收起正文',
 'page.clearSkippedLine':'辅助文本流与剧本确认快进后收起旧正文',
 'page.effectFrames':'将重复绘制识别为文字特效帧',
 'page.textPages':'整页式文本框（开：前几句留在同一页；关：对话框一次一句；不设：看文本流是否整页重发）',
 'page.presentation':'正文排版',
 'page.flowPage':'流式页面排版',
 'page.holdMs':'台词等待页面定位时限（毫秒）',
 'page.pairByDrawn':'按画面文字配对台词',
 'page.reportClear':'接收引擎清页通知',
 'page.revealWholeLine':'收到完整台词时整句显示',
 'page.engineRows':'按引擎行坐标逐行排版',
 'page.keepHeld':'保留超时未配对的台词',
 'page.filterHookRedraws':'过滤已显示的台词重绘',
 'page.recoverScriptAdvance':'读档后恢复剧本确认的下一句',
 'page.hookAnnotationPatterns':'抓字附加标记清理规则',
 'page.ocrNotice':'已核对的开场注意事项',
 'page.ocrNotice.anchors':'开场注意事项的识别锚点',
 'page.ocrNotice.text':'开场注意事项的校订正文',
 'choice.contentInterleave':'仅按正文字符识别交错特效帧',
 'choice.dropEffectFrames':'从选项候选中排除特效帧和残句',
 'choice.ocrLoose':'选项定位也认 OCR 只读出一半的选项',
 'choice.filters':'选项过滤规则',
 'choice.pageFrames':'选项页面边框图匹配规则',
 'choice.selectRecords':'识别引擎选项记录',
 'choice.scriptOptionsAfterLine':'按剧本认出接在本句后的选项',
 'hide.textEffectsRead':'文字特效默认使用阅读模式',
 'hide.legacyUnityDialogue':'隐藏旧版 Unity 对话框正文',
 'hide.textTarget':'隐藏原文所用的文本通道',
 'hide.preflight':'隐藏前先显示并检查原文',
 'hide.drawsHidden':'游戏自行隐藏当前行',
 'hide.engineTrial.enabled':'试用引擎原文隐藏',
 'hide.engineTrial.unconfirmedLines':'结束隐藏试验的连续未确认行数',
 'hide.engineTrial.clickMs':'同一次点击的文本时间窗（毫秒）',
 'hide.engineTrial.skipAside':'隐藏试验跳过场景标签和姓名牌',
 'hide.glyphTrial':'先放一句原文试验 Windows 字形隐藏',
 'source.historyAfterLive':'同一次点击已收到台词时仍补发文本流的历史行',
 'hide.glyphAfterLine':'整句画完后成批画的字（选项、名牌）不再顺带隐藏',
 'hide.glyphFontBlank':'这个字号的游戏字全部画成空白（引擎缓存字形时用）',
 'hide.rawBlank':'写回留空时保留钩子过滤掉的引擎控制码（等待、语音、注音排版）',
 'hide.nameChannel':'说话人名字的来源（隐藏层据此保留游戏名牌）',
 'hide.nameBrackets':'台词行首包住名字的括号',
 'hide.skipHidden':'快进时仍隐藏原文的文本流（停下那句不露原文）',
 'hide.gpuBodyRecheck':'出字完成后复核 GPU 台词坐标',
 'selfCheck.window':'自检取样行数',
 'selfCheck.minLines':'自检最少行数',
 'selfCheck.hideVisible':'自检原文漏出比例阈值',
 'selfCheck.dropRate':'自检漏行比例阈值',
 'selfCheck.repeatRate':'自检重复行比例阈值',
 'selfCheck.choiceMismatch':'自检选项不匹配次数阈值',
 'selfCheck.positionPx':'自检位置偏差阈值（像素）',
 'selfCheck.pairRate':'自检配对比例阈值',
 'calibrate.positionSource':'校准定位来源',
 'calibrate.textBox':'校准文本框（像素）',
 'calibrate.hideMethod':'校准隐藏方式',
 'capture.automaticRead':'新作品自动读取游戏画面校准',
 'hide.pauseShowsLine':'校准时暂停隐藏即显示当前句',
 'capture.manualWindowPicture':'手动校准读取游戏画面的方式',
 'capture.automaticWindowPicture':'自动校准读取游戏画面的方式',
 'draw.roles':'上报引擎绘制文字的角色',
 'draw.artRows':'图片文字、读音与翻译',
 'draw.artPages':'有预置文字与位置的图片',
 'source.movieTracks':'视频里的文字按时间轴显示',
 'draw.catalogFacingPages':'图鉴按左右两页排版',
 'draw.advhdInput':'采集 AdvHD 原始文字',
 'draw.cmvsInput':'采集 CMVS 原始文字',
 'draw.softpalMessage':'Softpal 名字行由阅读层显示',
 'draw.cmvsMessage':'CMVS 名字与选项由阅读层显示（旧配置）',
 'draw.cmvsName':'CMVS 名字行由阅读层显示',
 'draw.cmvsChoice':'CMVS 选项由阅读层显示',
 'draw.cmvsBacklog':'CMVS 回想页由阅读层逐行原位显示',
 'draw.cmvsChoiceText':'CMVS 选项所在的文本对象',
 'draw.majiroMessage':'Majiro 台词在画字前留白',
 'draw.majiroName':'Majiro 名字牌由阅读层原位显示',
 'draw.majiroChoice':'Majiro 选项文字由阅读层原位显示',
 'draw.majiroBacklog':'Majiro 回想页由阅读层逐行原位显示',
 'draw.fvpInput':'采集 FVP 原始文字',
 'draw.minoriInput':'采集 minori 原始文字',
 'draw.spikechunsoftInput':'采集 Spike Chunsoft 原始文字',
 'draw.kemcoSprites':'采集 KEMCO 文字精灵',
 'draw.unityUiHide':'Unity 正文改为渲染层隐藏',
 'draw.unityBacklog':'Unity 阅读层原位显示回想',
 'draw.unityComponents':'Unity 阅读层接管的文字组件（NGUI、FairyGUI、IMGUI、Utage）',
 'draw.unityChoiceHide':'Unity 隐藏游戏自带的选项文字',
 'draw.unityNameHide':'Unity 隐藏游戏自带的名字框',
 'draw.hideNames':'名字牌随正文隐藏并由阅读层绘制',
 'draw.krkrLinkHide':'KAG 独立文字层的链接选项原位显示',
 'draw.krkrBacklog':'KAG 独立回想文字层逐行原位显示',
 'draw.backlogSignal':'引擎上报回想页开关',
 'draw.engineWeight':'阅读层跟随引擎的字体粗细',
 'source.drawnPieces':'按引擎画出的内容分句',
 'hide.giveBack':'关闭隐藏时把当前页还给游戏',
 'hide.engineAlone':'引擎隐藏原文时不再叠加字形隐藏',
 'hide.awayWithoutLine':'阅读层还没有句子时也保持隐藏原文',
 'hide.webMarkStays':'网页类游戏两句之间保持隐藏标记，新句一出现就是藏着的',
 'hide.webRehide':'重新隐藏原文时把页面上的当前句也藏回去',
 'hide.engineResync':'每次采样都校正引擎隐藏开关',
 'source.labelRecheck':'历史和刚选中的文本流也过滤菜单和文件名',
 'source.joinWraps':'送去翻译前合并对话框自动换行',
 'source.drawnOnly':'只读文本流的句子要等游戏画出来才显示和翻译',
 'placement.webPageBottom':'网页游戏的画面贴着窗口底部时，按画面所在的位置对齐',
 'placement.insideClient':'过长的句子留在游戏窗口内原位滚动',
 'page.lineWithoutWait':'提问后直接出选项时也按位置显示提问句',
 'page.lineAhead':'游戏打字时从第一个字起就原位显示，并用原文颜色',
 'page.rowContinues':'同一行内接着写的句子留在当前页',
 'page.engineRowsFit':'整页译文避开其他句子并可用到对话框底部',
 'page.pageVerdict':'页面未就绪时按引擎上报判断原文是否由游戏画出',
 'draw.placedRubyFit':'原位注音放不下时缩小到两行之间',
 'draw.krkrAnyPackage':'没有 xp3 的吉里吉里游戏也接入引擎层',
 'draw.krkrStdcall':'旧版吉里吉里 2（TJS2 2.25 之前）接入引擎层',
 'draw.tyranoBacklog':'TyranoScript V4 / V5 阅读层原位显示回想',
 'draw.rpgmBacklog':'RPG Maker 阅读层原位显示回想',
 'draw.rpgmMessageOnly':'RPG Maker 只读正文、名字和选项，其他窗口保持游戏原样',
 'draw.rpgmUiSize':'RPG Maker 的名字和选项按游戏的字号画',
 'draw.webNameHide':'网页引擎原位显示名字牌',
 'draw.webChoiceHide':'网页引擎原位显示选项',
 'draw.webUiHide':'网页引擎名字和选项一起隐藏',
 'draw.yurisMessage':'YU-RIS 在一句结束的指令处写回正文',
 'draw.yurisName':'YU-RIS 名字按名字牌位置显示',
 'draw.yurisChoice':'YU-RIS 选项按按钮文字位置显示',
 'draw.yuzuTextTitles':'Switch 原位显示正文的游戏 ID',
 'draw.yuzuNameTitles':'Switch 原位显示名字的游戏 ID',
 'draw.yuzuChoiceTitles':'Switch 原位显示选项的游戏 ID',
 'draw.yuzuGuestMethods':'Switch Unity 游戏自己的台词方法（按名字查找）',
 'draw.yurisBacklog':'YU-RIS 回想按图层位置逐行显示',
 'draw.realliveBacklog':'RealLive 回想按原位置逐行显示',
 'draw.nscripterText':'NScripter 正文和标准选项一起接管（旧设置）',
 'draw.nscripterBody':'NScripter 正文在引擎显示处读取、隐藏时不画',
 'draw.nscripterChoice':'NScripter 标准选项由阅读层原位显示',
 'draw.nscripterBacklog':'NScripter 回想页由阅读层逐行原位显示',
 "draw.renpyNameHide":"Ren'Py 阅读层原位显示名字牌",
 "draw.renpyChoiceHide":"Ren'Py 阅读层原位显示选项",
 "draw.renpyBacklog":"Ren'Py 阅读层原位显示回想",
 'draw.embedAll':'名字、选项、回想也不显示游戏原文（阅读层原位画）',
 'draw.sourceHide':'引擎画字处按角色隐藏原文',
 'draw.engineBody':'引擎上报隐藏正文的位置，阅读层原位显示',
 'draw.sourceHideProbe':'只读文本流由引擎画字处隐藏并回报',
 'draw.engineTable':'引擎绘制参数',
 'draw.viaRoles':'按调用链识别文字角色',
 'placement.messageWindow':'按游戏消息窗口原位显示正文',
 'draw.artemisBacklog':'Artemis 阅读层原位显示回想',
 'draw.layerRoles':'按文字层隐藏名字和选项',
 lang:'原文语言设置',
 'library.partLabels':'游戏分部名称',
 'safeMode.redrawRate':'特效期间每秒重绘次数',
 'safeMode.effectJudge':'启用安全模式的文字特效判定',
 'cardinal.rev':'Cardinal 评分规则版本',
 'cardinal.lines':'Cardinal 回放行数',
 'cardinal.maxGapMs':'Cardinal 最大回放间隔（毫秒）',
 'cardinal.sampleMs':'Cardinal 采样间隔（毫秒）',
 'cardinal.minIntervalMin':'Cardinal 最短运行间隔（分钟）',
 'cardinal.maxLagMs':'Cardinal 最大采样延迟（毫秒）',
 'cardinal.weights.row':'Cardinal 显示权重',
 'cardinal.weights.stable':'Cardinal 位置稳定权重',
 'cardinal.weights.clean':'Cardinal 文字整洁权重',
 'cardinal.weights.clear':'Cardinal 清页权重',
 'cardinal.weights.choice':'Cardinal 选项权重',
 'cardinal.weights.pair':'Cardinal 配对权重',
 'cardinal.weights.leak':'Cardinal 原文漏出权重',
 'cardinal.thresholds.settleMs':'Cardinal 行稳定等待（毫秒）',
 'cardinal.thresholds.shownRate':'Cardinal 行显示比例阈值',
 'cardinal.thresholds.stablePx':'Cardinal 原文行位移容许值（像素）',
 'cardinal.thresholds.cnOverlapPx':'Cardinal 译文与原文重叠容许值（像素）',
 'cardinal.thresholds.lineMs':'Cardinal 行最短显示时间（毫秒）',
 'cardinal.thresholds.burstMs':'Cardinal 连续跳行判定间隔（毫秒）',
 'cardinal.thresholds.calibGapMs':'Cardinal 校准时原文最长消失时间（毫秒）',
 'cardinal.thresholds.calibWatchMs':'Cardinal 校准观察时长（毫秒）',
 'cardinal.thresholds.choiceMs':'Cardinal 选项显示时限（毫秒）',
 'cardinal.thresholds.staleChars':'Cardinal 残留原文最少字数',
 'cardinal.thresholds.preflightMs':'Cardinal 隐藏前检查容许时长（毫秒）',
};

/* the same names for the English and Japanese receipts (first-player.js): key -> [English, Japanese]. A key added to settingNames is added
   here too; validation/profile-setting-names.test.cjs holds the list of old keys that still have none */
export const foreignNames = {
 'draw.engineBody':['The engine reports where the hidden dialogue goes and the reader draws it in place','エンジンが隠した本文の位置を知らせ、同じ位置に描く'],
 'source.firstSentence':['Take a stream that can be written back from its first sentence, even without kana','書き戻せるテキストストリームは、かなのない最初の文でも選ぶ'],
 'source.drawnOnly':['Show lines of a read-only text stream only once the game draws them','読み取り専用ストリームの文は、ゲームが描画してから表示・翻訳する'],
 'hide.webMarkStays':['Web-engine games: keep the text hidden between lines, so a new line never flashes','Web 系エンジンのゲームは文と文の間も非表示を保ち、新しい文を最初から隠す'],
 'hide.webRehide':['Hide the line already on the page when the original is hidden again','原文を再び隠すとき、表示中の文も隠す'],
 'placement.insideClient':['Keep long lines inside the game window and scroll them in place','長い文はゲーム画面内に収め、その場でスクロールする'],
 'placement.calibrateThenHide':['Leave the first lines visible to measure the text layout, then hide the original and draw in its place','最初の数文は原文のまま表示して文字位置を測り、合ってから原文を隠して同じ位置に描く'],
 'placement.webPageBottom':['Web-engine games: line text up with the page when it sits at the bottom of the window','Web 系エンジンのゲームで、画面がウィンドウ下端に寄っているときはその位置に合わせる'],
 'page.lineAhead':['Draw a line in place from its first typed character, in the game\'s color','文字送り中も最初の文字から元の位置に、ゲームの文字色で表示する'],
 'page.lineWithoutWait':['Place a question that goes straight into its options','クリック待ちなしで選択肢が続く質問文も元の位置に表示する'],
 'draw.rpgmUiSize':['RPG Maker: draw names and options at the game\'s own text size','RPG ツクールの名前と選択肢をゲームの文字サイズで描く'],
};
/* null: this key has no name here */
export function foreignProfileSetting(key, value, locale) {
 if (!Object.hasOwn(foreignNames, key)) return null;
 const ja = locale === 'ja', name = foreignNames[key][ja ? 1 : 0];
 if (typeof value === 'boolean') return name+' = '+(ja ? (value ? 'オン' : 'オフ') : (value ? 'On' : 'Off'));
 return typeof value === 'number' || typeof value === 'string' ? name+' = '+value : name;
}

const enums = {
 'source.scriptSpeakerCommentPrefix':{'':'不从注释识别角色名',';＜':'分号及全角小于号'},
 'hide.textTarget':{unityTmp:'Unity TextMeshPro 正文通道'},
 'source.uiTextRoute':{naninovel:'Naninovel 引擎'},
 'placement.firstLineAnchor':{glyph:'字形位置',box:'文本框',page:'页面'},
 'placement.coverFrameLook':{blend:'原位换字',blur:'夜幕',panel:'玻璃',paper:'和纸'},
 'hide.nameChannel':{stream:'单独的文本流',script:'剧本指令',font:'名牌用自己的字体单独绘制',inline:'写在台词行首'},
 'hide.nameBrackets':{'【】':'【名字】','［］':'［名字］'},
 'page.presentation':{adv:'对话框式（ADV）',nvl:'整页式（NVL）',mixed:'混合排版'},
 'calibrate.positionSource':{engine:'引擎坐标',glyph:'字形位置',ocr:'屏幕文字识别（OCR）'},
 'source.versionMatch':{exe:'只认程序哈希',prints:'程序哈希认不出时按封包 / 剧本指纹认（候选）'},
 'capture.manualWindowPicture':{dc:'读取窗口画面',wgc:'系统窗口捕获'},
 'capture.automaticWindowPicture':{dc:'读取窗口画面',wgc:'系统窗口捕获'},
 'calibrate.hideMethod':{hide:'隐藏原文并重绘',engine:'引擎隐藏',glyph:'字形隐藏',gpu:'GPU 隐藏',read:'保留原文的阅读模式'},
 annotation:{ruby:'假名注音',ipa:'国际音标',pinyin:'拼音',none:'无注音'},
 pairing:{script:'原始脚本配对',patch:'补丁文本配对',machine:'机器翻译',none:'无配对'},
};
const languageFields = {annotation:'注音方式',pairing:'译文配对方式',dictionary:'词典',fontFallback:'备用字体'};
const languageNames = new Intl.DisplayNames(['zh-Hans'], {type:'language'});
const textBoxFields = {
 x:'校准文本框横坐标（像素）',y:'校准文本框纵坐标（像素）',
 w:'校准文本框宽度（像素）',h:'校准文本框高度（像素）',
 client:'游戏窗口客户区尺寸（像素）',
};

function chineseLanguageName(tag) {
 try { return languageNames.of(tag); }
 catch { return tag; }
}

export function chineseProfileSetting(key, value) {
 const lang = /^lang\.([a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3})\.(annotation|pairing|dictionary|fontFallback)$/.exec(key);
 let name = Object.hasOwn(settingNames, key) ? settingNames[key] : key;
 if (lang) name = chineseLanguageName(lang[1]) + languageFields[lang[2]];
 else if (key.startsWith('calibrate.textBox.')) {
  const field = key.slice('calibrate.textBox.'.length);
  if (Object.hasOwn(textBoxFields, field)) name = textBoxFields[field];
 } else if (key.startsWith('library.partLabels.')) {
  const folder = key.slice('library.partLabels.'.length);
  name = folder === '.' ? '游戏根目录分部名称' : '游戏分部名称（'+folder+'）';
 } else if (key.startsWith('draw.engineTable.')) {
  const field = key.slice('draw.engineTable.'.length);
  name = field === 'engine' ? '绘制参数所属引擎' : '引擎绘制参数（'+field+'）';
 }

 if (value === undefined) return name;
 if (value === null) return name+'：默认';
 if (typeof value === 'boolean') return name+'：'+(value?'开启':'关闭');
 if (key === 'calibrate.textBox.client' && Array.isArray(value)) return name+'：'+value.join(' × ');
 if (Array.isArray(value)) {
  const items = value.map(item=>'「'+item+'」').join('、');
  return name+'：'+value.length+' 项'+(items?'（'+items+'）':'');
 }
 const enumKey = lang ? lang[2] : key;
 const choices = Object.hasOwn(enums, enumKey) ? enums[enumKey] : null;
 return name+'：'+(choices && Object.hasOwn(choices, value) ? choices[value] : value);
}

export function chineseProfileLayer(layer, revision) {
 const name = Object.hasOwn(layerNames, layer) ? layerNames[layer] : layer;
 return name+' · 修订版 '+String(revision ?? '？');
}
