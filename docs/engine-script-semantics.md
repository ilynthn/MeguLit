# 剧本指令语义覆盖矩阵

本表按 `services/original-engines/scenes.cjs` 的 ENGINES 和 registry.cjs 的 READERS 取并集，另列 Ivory 独立解析模块。同一引擎的不同读取路径分行记录。共享读取器的剧本方言、Fungus 插件及仅有检测入口的引擎另列，行名中的短标识用于查表，未接入时不表示存在同名模块。这里只核对语义行，资源解包、全文索引、翻译配对、注入和实际绘制另计。

**读表方式**　✓ 为所列指令和样本已支持，△ 为部分支持，— 为该路径未支持，? 为样本不足。末列给出同一行各已支持项的共同证据，可按指令和测试名定位。每个 ✓ 只针对该样本的语法，不外推到其他代际。已支持不代表默认开启。

- 文、类、名、内、隐对应正文、类型、显示名、内部标识、问号遮名。类只覆盖部分类型，未凭括号、引号、音频文件名或章节标签新增心声、回想、标题、字幕、歌词判断。隐只认整名问号或明示标志
- 声、属、色、效、注对应语音文件或 ID、明确配音角色、颜色、强调效果和 ruby。调色板索引不代表已知 RGB。效按已证实的效果标记，Bitsy 的 shk 表示文字震动，RPG Maker 气泡 SH 只记窗口震动
- 窗、框、齐、流、号对应窗口类型或窗口 ID、矩形坐标与尺寸、对齐、换行/停顿/翻页/清屏、字号。流按有证据的指令子集记录。选、跳、读、史分别为选项、目标、是否已读和是否进入 backlog。已读依赖玩家状态，静态读取不访问存档。宴只接收当前实时行的引擎布尔值，回放未给出时为 unknown
- 样本名以 `-runtime` 结尾的在 `engine/tests/<名称>.cjs`，对应 Rust 解析器在 `engine/src`。其他测试在 `validation/<名称>.test.cjs`，“字段”为 script-fields，“事件”为 engine-semantic-events。实物均只读，合成夹具只证明断言覆盖的指令组合

## 行字段与消费边界

沿用 `model.records`、`choices` 和 Rust Line。记录保持稀疏，匹配后由 `core/script-line-sync.cjs` 的 scriptFields 只投影一条到 hookScriptFields。缺省值为 `unknown`，未匹配则整体为 null。相邻同文或同一条件两臂都能生成本句时，无法从文字区分的字段同样返回 `unknown`，原始事件与旧显示保持不变。阅读层与原位模块可经 `hookLineFields(line)` 只读查询当前句及同页旧句的角色、注音、样式、逻辑窗口和定位信息。显示字符串变化导致 UTF-16 范围不再适用时返回 null。相同文本的新序号、清空、翻页或切换作品时不借用上次字段。现有 hookSpeaker、hookSourceLayout、hookSourceReadings 继续照旧使用，不以未知窗口替代实测坐标，不改绘制，不用内部 ID 补隐藏名。

- `text/kind/speaker/speakerId/speakerRef/hiddenName` 分别记录正文、类别、显示名、内部标识、动态姓名引用和遮名。含称呼后缀时，`speakerTemplate` 按原名牌的文字和插槽保存，只有同一行提供全部值时才补入显示名。实包有字面值为 unknown 的内部标识，判定该值是否出自剧本须查看原始记录有无 speakerId 键。保留 dialogue、narration、choice、speaker-name、ui、system、comment，另可表示 monologue、title、recollection、subtitle、lyrics、template、unknown。System-NNN 的 PRINT 在无姓名表证据时只确认正文，用 role=body 保留未知发言类型
- `voice/voiceOwner` 分别记片段与有证据的归属。`voiceTracks` 逐轨保留文件、角色和引擎明确指定的声道等信息，多轨不强选一条。`channel` 保留数字声道或脚本指定的通道名，与角色标识分开。带 `at` 的行内轨道与 controls 随实际变量宽度一起校正。`color/colors/effects/ruby/readings` 记录整行色、分段色、效果、基字与读音对、精确注音范围。名牌字色另记 `speakerColor`，派生的 speaker-name 只接受这项颜色。区间为最终正文的 UTF-16 半开区间。合并姓名的两个引用用 `joined` 标记，只有总范围可知。`refs` 保留变量插槽，观察到具体姓名后才有非零宽度。`scriptFields` 把引用自身的字色与效果投影到替换后的范围。相邻姓名无法拆分时只投影共有样式，已有的同样范围不重复添加。`defaultValue/speakerDefault` 只表示指令写入的默认值，匹配值在 `refs[].value`，不覆盖当前名字
- `window/layout/align/size` 保留窗口和画布数据。ERIS 的 `styleDefaults` 只给出声明的标准字形、颜色与已读样式，实际字色不能从初始设置推断。局部梯度 gradient 和非方形字格 sizeX、sizeY 见 effects。`pageControl` 的 autoWait、autoBreak、autoPage 仅表示已声明的行末策略，`recollectionId` 是回想解锁键。菜单的 timeLimitMs、timeout 和 randomized 不代表实际选择顺序。layout 仍要求完整可信的矩形，只有逻辑位置时用 window。窗口使用 id、type、x、y、w、h，按原指令提供。SCN 的 window.side 表示气泡所在侧，与文字对齐分开。KAG 的 window.page=back 与正文翻页相互独立，vertical 记录竖排，GB Studio 的 unit=tile 为图块，pymo 的 unit=% 为相对画面百分比。局部字号、对齐使用 effects。controls 的 at 为 UTF-16 偏移，page 表示页首，pageControl 保留框架控制。选项沿用 choiceGroup、target、targetKind。WebGAL 的字号档位和 Monogatari 的像素字号均保留原义，voiceTracks 的 volumePercent 是剧本设置，未叠加用户音量。WOLF 和 Majiro 菜单组的 `cancelTarget/cancelTargetKind` 是取消分支，不占按钮位。WOLF 的 `initialIndex` 为完整静态菜单的初始序号，从 0 开始。`window.anchor` 区分首字左上与菜单上边中心。条件可见性由 conditional 标记，condition 保存有证据的条件，enabledWhen 单独记录启用条件。selection 仅是选择值。`speakerTemplate`、`targetTemplate` 与等待控制的 `valueTemplate` 保存动态值的 text 和 refs，未求值的模板不能充当已知目标。`setExpression` 原样保留选择后的赋值表达式，`returnTarget` 为显式返回位置，不执行表达式。带引用的选项只有在本页实际出现后才匹配。`role=resource` 表示只能确认语言表内容，不能作为在游戏中出现过的对白。只有条件、没有正文的 RPG Maker 菜单分支记作 role=branch，保留目标且不产生空白选项。SCB 的 `condition.tests` 按指令记录左右操作数的类型码、16 位原值及比较符，不推算连续条件间的逻辑关系。`mode` 保留 21 的 @ 或 !@ 前缀，未断言返回行为。DDWu 和 SystemAoi 的 `condition` 同时记录判定地址、表达式、分支臂、假分支目标和汇合地址，fallthrough 为真，jump 为假。`messageSerial` 为剧本给出的消息序号，`lineId` 仍保留原索引。read 和 backlog 各自独立
- 对白和旁白可按 kind 区分，系统指令和标题不作为正文。显示开关和绘制改动待审阅。未验证窗口与全屏实机、运行时分支可见性、运行时改名结果和播放结果

## 逐读取器证据

|引擎及读取器|文|类|名|内|隐|声|属|色|效|注|窗|框|齐|流|号|选|跳|读|史|指令与样本|
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
|KiriKiri / KAG `kirikiri`|✓|△|✓|△|△|✓|✓|✓|✓|✓|△|✓|✓|✓|✓|✓|✓|—|✓|KAG 的 current/position、style、deffont/font、voice、nm、ctrlSpeakingPerson/hisout、ruby、r/l/p/cm/ct/er、history output、button/target 与下列 SCN，kirikiri-runtime、ks.rs，ファタモルガーナの館（海市蜃楼之馆）同名宏，归属限 SCN 轨道|
|`artemis`|✓|△|✓|△|△|✓|△|✓|✓|✓|✓|✓|—|✓|△|✓|✓|—|△|AST 的 text/ja 分框、name 身份与显示槽、vo.file/ch 多轨、font、ruby、heroname、rt2、savetitle、select.file 与提示 mw 见 artemis-runtime 合成包。IET 的 maintxt_print、speaker_change_pf、voice_play、menutxt_set、novel_st、窗口宏、#Name 和条件分支见 artemis-iet-fields 与ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-）100 个场景。#Ruby、#Scale、#Color 仅以库规则及夹具验证，ASB 的 name、print、ruby、RegisterTextToHistory 及 SCP 的 print 变量、角色、sel_text 和嵌套分支见 artemis-txt-asb 与官方示例。分框和非 AST 仅离线|
|BGI / Ethornell `bgi`|✓|△|✓|—|△|✓|—|✓|✓|✓|—|—|—|△|✓|✓|✓|—|—|Buriko 0x140、0x160 与 0x30/19 分派，R/ruby、B/I/L、C、cr/t。离线核验 sysprg 的 0x14c 字号与字重、0x14e 无名消息色及 0x1a8 声道，用 logwnd 区分 0x143 写历史，实际写入未知。bgi-runtime、markup.rs 与零售实包 17 组 34 落点|
|`catsystem2`|✓|△|✓|—|△|✓|—|✓|✓|✓|✓|—|✓|△|✓|✓|✓|—|—|CST NAME/BODY、pcm 多声道、view、pl/pc/pr、颜色 c、字号 f、[字/读音]、[字/・・]、0201/0301、wait key 和菜单目标，catsystem2-runtime 与三部实包。完整转义和声道仅离线|
|Siglus 编译 `siglus-pck`|✓|△|✓|△|△|✓|✓|✓|—|✓|✓|✓|—|△|✓|✓|△|—|△|SS 的 CD_NAME、SET_NAMAE、CD_TEXT、PRINT、KOE、调色板 17、SET_MWND、MWND、SIZE、PP/WAIT_MSG、R/PAGE/CLEAR、74 标题、145 历史、85/99 和 54/55 等待、SELBTN 经同槽比较及跳转。siglus-runtime、siglus.rs 及 銀色、遥か（银色遥远）442 场，窗口限合成，已读未知|
|`majiro`|✓|△|✓|—|△|✓|—|△|✓|✓|—|—|—|△|✓|✓|△|—|△|MJO 0840/0841/0842、CTRL v/f/l/o/r/t/p/w、rgb、ruby、histbuff、80F/810、1B0→802、830/831，majiro-runtime、majiro-choices，MajiroArcV3 实包 250 份及补丁 227 份，78 项中 62 个目标，另 2 个取消目标，丢弃返回值的 16 项不补目标|
|AdvHD / WillPlus `advhd`|✓|△|✓|—|△|✓|—|—|△|✓|✓|✓|—|△|△|✓|✓|—|—|WS2 版本 1–3 的 15/14、28 char、0F+02/06/07、%K/P/N、正文和选项注音，LegacyGame.lua 的 Txt01/Name01 夹具，advhd-runtime、advhd/fields.rs。实包缺窗口文件|
|Ren'Py `renpy`|✓|△|△|△|△|✓|△|✓|✓|✓|✓|✓|△|△|△|✓|△|—|✓|Say、Character(kind/voice_tag/who/what)、voice、extend、rb/rt、color/b/i/size、w/p/done、menu/set/jump、screen，renpy-runtime，三组源文件和编译版核对。声属为声明的语音组，目标只认首动作，布局限静态窗口|
|TyranoScript `tyrano`|✓|△|△|✓|△|✓|✓|✓|✓|✓|✓|✓|✓|△|✓|✓|✓|—|✓|v514 的 chara_new jname/color、voconfig、font/mark、ruby、current/position/fuki、ptext、p/l/er、link/glink、nolog/pushlog，tyrano-runtime 与 tyrano.rs、字段，实包 11 KS，归属限自动语音，对齐限绘字|
|Unity (Naninovel) `naninovel`|✓|△|△|✓|△|△|△|✓|✓|✓|△|△|△|△|△|✓|✓|—|△|PrintText/Printer、PlayVoice、Add/ClearChoice、ClearBacklog、WaitMode、配音注释、TMP。离线保留 64 位 rid、raw.parts、嵌套回调与同打印机 Append，跨 Wait 延续样式。unity-framework-fields、naninovel-template-parity、443 场实包。|
|Unity (Utage) `utage`|✓|△|✓|✓|△|✓|△|✓|✓|✓|△|△|△|△|△|✓|✓|△|△|Arg1、Voice/WaitSound、PageCtrl、WindowType、Init/Show/HideMessageWindow、Selection、CharaSetting、TMP、hookSourceRead，unity-framework-fields、unity-branch-controls、utage-semantic-replay|
|RPG Maker MV/MZ `rpgmaker`|✓|△|✓|△|△|✓|—|△|△|✓|△|△|✓|△|△|✓|✓|—|△|101/401、105/405、102/402、C/FS/!、N[n] 仅将演员表用作初值，名牌、正文和选项保留引用，转义只解析一次、MPP_ChoiceEX、MessagePosition、Lunatlazur_BackLog、MZ PLAY_VOICE、MV SV_PLAY_VOICE、气泡、KRD_Ruby、TKM_ChoiceList、kz_PictureChoices、YEP 名牌、字形和停顿，engine-rpg-plugins、rpg-plugin-fields 和两部实物，配音与气泡仅夹具|
|RPG Maker VX/XP `rgss`|✓|△|✓|△|△|—|—|△|△|—|△|—|—|△|△|✓|✓|—|—|XP 首行 101 展开、401、102/402，VX Ace 的 Scripts.rvdata2 中 Main 之前注册 YEA-MessageSystem，NC/N5、N[n] 姓名引用、AF、FZ/FB/FI/FR、W。事件及 rgss-message 压缩和散装夹具|
|Visual Novel Maker `vnmaker`|✓|△|✓|✓|△|✓|✓|✓|✓|✓|✓|✓|—|△|✓|✓|△|—|✓|vnmaker-rows，GS.dataCache/ShowMessage、MessageSettings、RT、SetTargetMessage、ShowChoices，42 场景加 2 公共事件，268 条正文。MZ 的 101/401、102/402 另见事件|
|`wolf`|✓|△|✓|—|△|—|—|△|△|✓|△|△|△|△|△|✓|✓|—|—|3.739 的 101/102、401/421/499、121 直接赋值 Sys0–4、7–10、21、23，头像、r、c/f、mx/ax、C/L/R、sp、i/img、se、cself 和数据库变量。wolf-message、wolf-semantic-details 和 5 份示例。rpg-engines 验证旧版头像和空选项槽，旧版目标未证|
|FVP (FAVORITE) `fvp`|✓|△|✓|—|△|✓|—|✓|—|✓|△|✓|—|△|✓|✓|✓|—|△|HCB 姓名板的 3/5 参数、TextPrint/Size/Pos/Buff/Color/Function、HistorySet，fvp-runtime、8,001 句实包，扩展字段限离线读取|
|CMVS (Purple Software) `cmvs`|✓|△|✓|—|△|✓|—|✓|—|✓|△|✓|—|✓|△|✓|✓|—|✓|PS2A 的 2152 文本窗、2153 等待、2136 历史、2212/2217 按钮与调用点 403 分派，cmvs-runtime 和 ハピメア（幸福噩梦）体验版。固定 215d/2143/2146/214f 矩形、字号、色与光标只验证夹具，PSS0 限原有名文声|
|Entis / Cotopha `entis`|✓|△|✓|—|△|✓|—|—|✓|✓|—|—|—|✓|✓|✓|△|—|—|Cotopha 的 Load、Free、Jump/CJump、Call/ExCall、Talk/Mess、SceneTitle、WaitKey、ClearScreen、HitretNewPage、AddSelect 与 Select/StartSelect、反斜线 r 注音和 s/h/b/i/f 字体头，e581-engine-readers-c、engine-s1-textops、engine-s1-entis-fields 与 entis-select-branches 合成 CSX。仅把同组 ChkSelect 序号经 CJump 证实的真分支映射到 image 字节，跳过退出与返回码|
|YU-RIS `yuris`|✓|△|△|✓|△|✓|—|✓|△|✓|✓|✓|—|✓|✓|✓|✓|—|—|YSTB 的 YSCM、WORD、RETURNCODE、es.CHAR.NAME、SEARCH、es.SND、es.SEL.SET，yuris-runtime 及 OZMAFIA!!（OZMAFIA!!）3,461 处姓名、1,218 个选项目标。明文版 yuris-text-scenario 和两套 0.5xx 实包，CHAR.NAME.MARK、TXSG、VO、BT.XY/SET.DX、T(36)、TDDEF、R/r、原生注音、SEL.GO、RP.END。行内 TC/TS、C/P、TXSL、多轨和选择开关仅夹具。音量组不作角色，窗口尺寸为定义值|
|`malie`|✓|△|✓|—|△|✓|—|✓|—|✓|△|—|—|✓|✓|✓|✓|—|—|EXEC 的 MALIE_NAME、07 06/08、msgframe、message color、_ms_out/pause/page/clear、FrameLayer_SendMessage 与 System_GetResult 分派。malie-runtime 及同摘要的 EXEC 实物。多轨和受损分派只验证夹具|
|`qlie`|✓|△|✓|△|△|✓|✓|△|△|✓|△|✓|—|△|△|✓|△|—|—|qlie-runtime、3 份 .s 摘录。^voicedir、％voice、rb/n、^select、gvar msg 和 scp/ts/o/p 窗口区域、pc/s/c 颜色与字号、^savetext、clk/wait。AVG 的内部名＠显示名、改名槽、^selectlabel 后的 AVG_SelectCurLabel 跳转及旧版 ResultBtnInt[0] 完整分派，仅合成|
|`nexas`|✓|△|✓|✓|△|✓|✓|—|—|✓|—|—|—|△|—|✓|—|—|△|nexas-runtime 摘录和夹具。4006F/40069、10071/1006A、30066/40067、30062 候选、20023 等系统文、拼接正文、@v/r/n/h/k/t 和 m/i/s 定宽未知控制、1A9/1AA 名牌、1AB 历史、5D/5E、56。跳转段截断|
|`mages`|✓|△|✓|△|△|✓|✓|△|✓|✓|△|△|✓|△|△|✓|△|—|—|SC3 Mes、MesMain、MesCls、SetMesModeFormat、Sel/Select 后核对 ScrWork 与 JumpTable，SysSel 单列。01/02、04、09–0C、0E/0F、11/12、19/1A，steam-engines、mages-instructions。仅调色板、相对字号及模式定义，读档状态未知|
|Will ARCG `arcg`|✓|△|✓|—|△|✓|—|—|—|—|—|—|—|△|—|✓|✓|—|—|SCB 的 07/09/0A 页序号与分行、25 名牌与头像、26 场景标签、23 与 VPK，24 与 21 的 @ 标签。同包实物 34154 页、281 选项。arcg-scb 与 engine-arcg-controls 核对 2E 01 的连续比较和 04 闭合，条件值未求解，连写姓名只留合并范围|
|`ddsystem`|✓|△|✓|—|△|✓|—|—|—|△|—|—|—|△|—|✓|✓|—|—|DDWu 05.15 的 ENTER 36、32 分派、READSTR、STRSET 与 27/29 两臂。engine-s2-dd-branches、engine-s2-dd-controls、ddsystem-semantic-details。64 份索引，16902 个正文序号，807 句含 833 个槽，10631 次语音查档，22 处竖线加尖括号注音限离线。姓名栏字号不作正文字号|
|System-NNN `systemnnn`|✓|△|✓|—|△|✓|△|✓|✓|✓|✓|✓|△|✓|—|✓|✓|—|△|SPT 的 PRINT、LPRINT、APPEND、SELECT、CASE、VOICE、窗口 54、标题 51、字号 5F、charaname 与 namecol、init2、codeByte、#赤/#強/全角方括号注音，字段、engine-s1-opcodes、engine-s1-nnn-fields 合成包。无姓名表时类型未知，语音归属仅取不冲突的角色表，messageSerial 不代表已读|
|`exhibit`|✓|△|✓|✓|△|—|—|△|△|✓|✓|✓|—|△|✓|✓|✓|—|—|RLD 1C 名文与 CID、30 定义、15 选项槽、1E 清屏、0C 标题、71 界面、48/49 矩形。Retouch 官方示例 2010.2.5 rev.1 与 exhibit-semantic-details 对照 C/W/S/I/E/L、注音、05/2F、14/16 的标签分派和 11 同目录场景。旧语法另见 engine-s1-exhibit-fields，配音未证|
|`kaguya`|✓|△|✓|✓|△|✓|—|—|—|—|—|—|—|△|—|△|—|—|—|message.dat v4 组索引、UTF-16 多轨、F041/F040 姓名模板及单一 params.dat v05.0–05.7 默认值，早期块内菜单。engine-s1-kaguya-fields、engine-s1-audit。v4 选项表无调用点|
|`whale`|✓|△|✓|—|△|—|—|—|—|—|—|—|—|△|—|✓|✓|—|—|脚本的姓名框、[n]、SELECT 的星号标签，字段、e660-f4b-engines|
|Unity 07th `higurashi`|✓|△|✓|—|△|✓|✓|✓|✓|✓|△|△|✓|△|—|✓|△|—|—|OutputLine 连写、ClearMessage、ModPlayVoiceLS、SetColor/Speed/DrawingPointOfMessage、align、Select/SelectResult/CallSection，MGSC 130–171 按版本验签，24/25/26/28 分支。higurashi-mgsc-parity、higurashi-event-semantics 与 13 组实物，NVL 格坐标仅随条件指令|
|Unity (Yarn Spinner) `yarnspinner`|✓|△|✓|✓|△|✓|—|✓|✓|✓|—|—|—|△|—|✓|△|—|—|.yarn 的 character、pause、when、候选组与缩进选项，v2/v3 Program、LineMetadata shadow、同文件 AudioClip、label 与 index 目标。yarn-group-parity、yarn-program、Yarn 官方 6 例，未证跨文件配音|
|`webgal`|✓|△|✓|—|△|✓|—|✓|✓|✓|△|—|—|△|✓|✓|✓|—|✓|官方八场景、webgal-semantic-details 和事件。say、speaker、vocal、when、choose、jumpLabel、changeScene、intro、wait、setTextbox、filmMode、notend、concat、fontSize、style、ruby。普通索引和实时绑定也剥离 fontColor、clear 等参数，保留负数。音量、嘴型与声轨各自保留，立绘位置不当文本位置|
|`monogatari`|✓|△|✓|✓|△|✓|—|✓|✓|✓|✓|—|✓|△|△|✓|△|—|✓|官方 v1.4.1、v2 两份入门工程和 monogatari-semantic-details。只读静态 script、characters、translation、assets、play voice、Choice、Conditional、Input、jump、wait、clear、HTML 与 TypeWriter。backlog 限已挂载 dialog-log 的 v2 直述句，未推断控件回调|
|`nscripter`|✓|△|✓|—|△|✓|—|✓|—|✓|—|✓|△|△|△|✓|✓|—|—|文字模式、select、语音和窗口命令，nscripter-runtime|
|`reallive`|✓|△|✓|—|△|✓|—|—|—|✓|—|—|—|—|—|△|—|—|—|Seen 场景消息、语音、注音与菜单，reallive-runtime、reallive-ruby.bin|
|`softpal`|✓|△|✓|—|△|✓|—|✓|—|✓|—|—|—|—|—|△|—|—|—|Sv20 立即数及服务调用、语音、ruby 和彩字，softpal-runtime 与 softpal.rs 单测|
|`shiinario`|✓|△|✓|—|△|✓|—|—|—|✓|—|—|—|—|—|✓|✓|—|—|场景消息、语音和分支指令，shiinario-runtime|
|`narrat`|✓|△|—|✓|—|—|—|—|—|—|—|—|—|—|—|✓|△|—|—|[talk、think、narrate、choice 和直接 jump](https://docs.narrat.dev/commands/all-commands.html)，事件，角色仅有 ID|
|`renjs`|✓|△|✓|✓|△|—|—|✓|✓|—|△|△|✓|△|✓|✓|△|—|✓|Setup.displayName、says/text、HUD 的 messageBox/nameBox、IN、bold/color、pause、keepStoryLog、choice/interrupt 与首个 scene 目标，engine-renjs-controls 和官方示例。角色音效不作语音|
|Twine / SugarCube `twine`|✓|△|—|—|—|—|—|—|—|—|—|—|—|—|—|△|△|—|—|[SugarCube 的 StoryDisplayTitle、StoryMenu 和静态链接](https://www.motoslave.net/sugarcube/2/docs/)，事件，普通段落不推断说话人|
|Silky's `silky`|✓|?|?|?|?|?|?|?|?|?|?|?|?|△|?|?|?|—|?|Silky MES 的 19 大端序号与小端消息偏移表互证，0A/0B 显示、1C 换行，33 仅压栈。e576-silky、engine-s1-silky-fields，角色未证|
|codeX RScript `liar`|✓|△|✓|?|△|✓|?|✓|✓|✓|△|✓|✓|△|✓|✓|△|—|?|GSC 51/52/53 等待、0E 及 D2–D5 菜单、R0 直接比较后有效跳转，42/43、2A/5A/5B/6A 窗、5F–62/6B/6C、^b/^i/^c/^s 和注音。engine-s1-codex-fields、engine-s1-textops，动态值未知|
|Unity (Aokana) `aokana`|✓|△|✓|—|△|✓|—|✓|✓|—|—|—|—|△|△|✓|—|—|—|PRead 的 BS5 语言槽、voice0/1、select 与 OUTLINE、TMP，engine-unity-events 合成包，选择值不代表跳转|
|`nekosdk`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|?|?|—|△|ADVSCRIPT2 テキスト表示 后紧接同姓名同正文的 ログ追加 才确认进入历史，engine-s1-longtail、engine-s1-audit|
|`yuka`|✓|△|✓|—|△|—|—|—|—|—|—|—|—|—|—|—|—|—|—|YKS001 的 NameOut/StrOutNWC 紧邻 StrOut/StrOutNW，engine-s1-longtail，排除 BGM|
|LC-ScriptEngine `lcse`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|✓|?|—|?|SNX 11 推串、0D 2C 姓名与换行、4F 选择，engine-s1-longtail 含纯菜单|
|`lucifen`|✓|△|✓|?|△|✓|?|?|?|?|?|?|?|?|?|✓|?|—|?|SOB0/2 重定位 462 姓名和语音、491 菜单，指针可复用，参数不跨调用，engine-s1-longtail、engine-s1-audit|
|Ikura GDL `ikura`|✓|△|?|✓|?|✓|?|?|?|?|✓|?|?|△|?|?|?|—|?|ISF PM 的 04 姓名编号、13 文件、03 清屏、首字节窗口，engine-s1-longtail|
|Stuff Script (Propeller) `stuff`|✓|△|?|?|?|?|?|?|?|?|?|?|?|?|?|△|?|—|?|MSC 0500 正文、0212 连续选项，engine-s1-longtail，未确认发言类型|
|Nitroplus (NPK) `nitroplus-n4`|✓|△|✓|—|△|✓|✓|—|—|✓|△|—|—|△|—|—|—|—|—|NPS 的 VOICE NAME/SRC、替换与等待、R TEXT、box、k/clear/page，engine-s1-nitro、engine-s1-audit|
|Nitroplus (NPA) `nitro-pak`|✓|△|✓|?|△|✓|✓|?|?|✓|△|?|?|△|?|?|?|—|?|PAK 中 VOICE NAME/SRC、R TEXT、box、k/clear/page，engine-s1-nitro 和共享 NPS 的 engine-s1-audit|
|N2System / Nitroplus (NPA) `nitro-npa`|✓|△|✓|?|△|✓|✓|✓|✓|✓|✓|✓|?|✓|✓|△|△|—|?|NSS 的 PRE、NSB D8 第三参数、VOICE、RUBY、FONT、SPAN、BR、K、CreateWindow、CreateChoice 与 case，engine-s1-nitro、engine-s2-nitro-npa。控件路径无文案时只记分支|
|SLG System `slg`|✓|△|✓|?|△|△|?|?|?|?|?|?|?|△|?|✓|?|—|?|旧 SD 的 15/16、45 和 1A，后续 0F、10/11、1F、13/14、tko。3.0 至 4.1 按整份布局核对操作数，messageSerial 独立计数，engine-s2-slg-v0、engine-s2-semantic、engine-s2-operands、engine-s2-slg-controls 合成。19 未证为配音，选择值未证为目标|
|Tanuki Engine `tanuki`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|?|?|—|?|TArc 内 BCS/GMS 表行、类型 3、唯一 %text% 和 %name% 列，■ 排除，仅正文转换反斜杠 n，engine-s2-tanuki-name、engine-s2-literal-controls|
|`glib2`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|?|?|—|?|GLib2 共用 BCS 的 %text%/%name% 两列与换行，姓名列歧义只返正文，engine-s2-semantic、engine-s2-literal-controls|
|Unity 文本资源 `unity-text`|✓|△|✓|—|△|—|—|—|—|✓|—|—|—|△|—|—|—|—|—|※ 语言槽的【姓名】只作用一行、rb 与 n，匿名句类型保留未知，unity-scenario-rows|
|Unity 资产 `unity-assets`|✓|△|✓|✓|△|✓|△|✓|✓|✓|△|—|—|△|△|✓|△|—|—|MesSta/MesName、L/Tips、X/Jump 与 Select、%rbs/%dot/%co、Fungus JSON Say/Menu 和 TypeTree 的指令表（详见 Fungus 行），unity-scenario-rows、unity-native-commands、unity-fungus-events，外部引用未知|
|SystemAoi `aoi`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|✓|?|—|?|AOIMY01 的 NAME 03、TEXT 02、CR 05、SELECT 07、POPUP 3C 与 SET 0A 默认值。IF/ELSEIF、GOTO/SIL_GOTO 仅绑定无额外入口的完整分支，选项目标未知。合成 MYA/MYU 见 engine-s2-bytecode、engine-s2-aoi-branches、engine-s2-aoi-controls|
|Cyberworks (C,system) `cyberworks`|✓|△|✓|?|△|△|?|?|?|✓|△|△|?|△|?|✓|?|—|?|Arc01/04 的 a0 S 名文、FFFF 注音，a 的 M#N 43/46/109 配音、50 等待、61 清屏、78 行数、17/21 和 40/91 弹出选择坐标。8、9、10 只关联同编号完整分支，CASE 值非地址。engine-s2-bytecode、engine-s2-cyberworks、engine-s2-cyberworks-controls 合成|
|KID Engine `kid`|✓|—|—|—|—|△|—|—|—|—|—|—|—|△|—|✓|—|—|—|SC3 的 FF 消息引用、0D 语音、01 换行、02 等待、0B 条件选项，未从问题编号推断跳转，engine-s2-kid|
|AliceSoft System 3.x `alicesoft`|✓|△|?|?|?|?|?|?|?|?|?|?|?|△|?|✓|✓|—|?|SCO 逐指令读取 R 换行、A 等待、$ 标签与 ] 菜单、3.9 MSGI，目标需落在已验证的指令起点，engine-s1-alicesoft|
|AliceSoft System 4 `system4`|✓|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|—|?|AIN v6/v11 的 CODE MSG 59 引用 MSG0/1，FUNC 分组，遇不明宽度停读，按程序同名 AIN 隔离，engine-s1-alicesoft|
|`eagls`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|?|?|?|?|—|?|DAT 的 #姓名、&n 加引号、独立带引号正文，忽略设置参数，&n 的含义未验证，engine-s1-messages|
|Circus (adv32) `circus`|✓|△|✓|?|△|?|?|?|?|✓|?|?|?|△|?|?|?|—|?|MES dc3dd 的 64 姓名、63 加密、58 明文、｛基字／读音｝和换行，engine-s1-messages|
|ARCGameEngine (Eushully) `eushully`|✓|△|✓|—|△|—|—|—|—|✓|—|—|—|△|—|—|—|—|—|AGE 6E 的模式 2 姓名、0 正文，6F 换行、196 注音，未引用串不进入正文，engine-s1-messages|
|2XT - Pencil Adventure Engine `pjadv`|✓|△|✓|—|△|—|—|—|—|—|—|—|—|—|—|✓|—|—|—|800003 同条姓名与正文、010108 选项、030003 提示归入 UI，engine-s1-messages|
|`stcm2`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|✓|?|—|?|STCM2L 的 D4 姓名、连续 D2 正文、E7 选项、1C1 翻页、79D0 第三参数地点，engine-s1-messages|
|Luca System `luca`|✓|△|?|?|?|✓|?|?|?|?|?|?|?|△|?|✓|?|—|?|SP 22/25、LB_EN 1F/21 的声轨编号、$d 选项、双语和 SP 的 WAIT、CLEAR，未证实姓名和跳转，engine-s1-messages|
|`yaneurao`|✓|△|?|?|?|?|?|?|?|?|?|?|?|△|?|✓|?|—|?|Itufuru 的 SCR 表内 02 按尾 LF 分界，嵌入 LF 保留，1E 原样选项，过滤 01/13/27。engine-s2-yaneurao、engine-s2-literal-controls，姓名与语音未知|
|`dxlib`|✓|△|✓|?|△|✓|?|?|?|?|?|?|?|△|?|?|?|—|?|仅 DXA 内 type-0 的 ＠姓名,语音 和分段 TXT，按物理行保留字面标记，engine-s2-dxlib、engine-s2-literal-controls。其他语法缺样|
|`ohrrpgce`|✓|△|—|—|—|—|—|△|—|—|—|△|—|△|—|✓|—|—|—|SAY 按 BINSIZE.BIN 取记录宽度，8 行原文、变量、386/388 纵坐标与高度、390 色号、348 启用双选。engine-s2-ohrrpgce，条件跳框和脚本触发器单列，非选项目标|
|RPG Paper Maker `rpgpaper`|✓|△|✓|—|△|—|—|✓|✓|—|—|✓|✓|△|✓|✓|✓|—|—|2.0.11 的 1 ShowText、38 SetDialogBoxOptions、31/32/33 选择链，langs 和 system 表、对齐与字色字号，engine-s2-rpgpaper。分支目标为同层命令下标|
|ink (inkle) `ink`|✓|△|—|—|—|—|—|—|—|—|—|—|—|△|—|✓|△|—|—|.ink 的 knot、嵌套选择、方括号和显式 divert，编译 ^、ev/str、glue、flg 和临时返回。web-event-syntax、web-event-projects、inkjs 选择样例，函数与动态条件不执行|
|`bitsy`|✓|△|—|✓|—|—|—|△|✓|—|—|—|—|△|—|—|—|—|—|SPR 的 DLG 引用、分支列表、clr、wvy、shk、rbw、br/pg、变量，web-event-syntax、web-event-projects。精灵 ID 不是显示名|
|GB Studio `gbstudio`|✓|△|—|—|—|—|—|—|—|—|△|△|—|△|—|✓|△|—|—|EVENT_TEXT 多页、窗口、头像、控制、EVENT_CHOICE/MENU、紧邻同变量 IF/SWITCH 和 SWITCH_SCENE，web-event-syntax、web-event-projects 及 save_point.gbsres 模板，未读 ROM|
|`gdevelop`|✓|△|—|—|—|—|—|✓|✓|—|—|—|—|△|△|✓|✓|—|—|LoadDialogueFromJsonFile 的声明资源、Yarn 节点、条件、[[文案和目标]]、wait 与富文本，web-event-projects 及 dialogue-tree-with-yarn 的 npcs.json|
|`construct`|✓|△|—|—|—|—|—|—|—|—|—|—|—|△|—|✓|△|—|—|C3 清单与脚本显式绑定的 inkjs.Story，fetchJson 或 getProjectFileUrl，web-event-projects、construct-inkjs 的清单和编译夹具。未支持普通文字对象和 C2|
|`java`|✓|△|—|—|—|—|—|—|—|—|—|—|—|△|—|✓|△|—|—|Java / libGDX 仅 JAR 或松散资源内编译 Ink 的 ^、glue、flg 和命名目标，engine-s2-java、web-event-syntax。无通用 JVM 文本事件|
|Hot Soup Processor `hsp`|✓|△|?|?|?|?|?|✓|✓|?|✓|△|?|△|✓|?|?|—|?|HSP3 AX/DPMX 的 mes、title、dialog、screen、pos、color、font、cls 和 button，后者为带 OT 目标的 UI，正文类别未知，engine-s2-hsp|
|Adventure Game Studio `ags`|✓|△|—|✓|—|✓|✓|—|—|—|✓|△|—|△|—|—|—|—|—|SCOM v83/90 FIXUP_STRING、IMPORT、CALLEXT，Character 的 Say、Think、SayAt、DisplaySpeech 和 DisplayAtY，& 语音、[ 换行，engine-s2-ags|
|Willadv `willadv`|✓|△|✓|—|△|✓|—|—|△|✓|—|—|—|△|△|✓|✓|—|—|WSC 41/42、语音 23 的声道、82 休眠、02 选项与标签、B6 续行、08 字号、E0 系统，engine-s1-wsc、engine-s1-will-fields。旧版实物待补|
|Musica (PAZ) `musica`|✓|△|✓|?|△|△|?|✓|?|?|?|?|?|?|△|✓|✓|—|?|scr.dat 的 .message、@ 显示名、动态姓名保留引用，色码、换行与 .select，engine-s2-paz。同 PAZ 入口，仅合成夹具|
|NEKOPACK `nekopack`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|泛 NEKOPACK 识别，1–3 代不套用 NekoSDK 的 NEKOPACK4 与 ADVSCRIPT2|
|libGDX `libgdx`|✓|△|—|—|—|—|—|—|—|—|—|—|—|△|—|✓|△|—|—|JAR 与松散资源内编译 Ink 的 ^、glue、flg、命名目标，engine-s2-java，其他框架语法未知|
|Unity (Fungus) `fungus`|✓|△|✓|✓|△|✓|△|✓|✓|✓|△|—|—|△|△|✓|△|—|—|JSON Say/Menu 与 TypeTree Block.commandList、Say、Conversation、voiceOverClip、waitForVO、Menu.targetBlock、MenuShuffle 和 Call。unity-fungus-events、unity-fungus-conversation 与 5 个官方场景字段重建。仅证实本地唯一目标|
|Unity (Adventure Creator) `adventurecreator`|✓|△|✓|✓|△|△|△|△|✓|✓|△|?|?|△|?|✓|△|—|?|TypeTree 的 ActionList、ActionSpeech、SpeechManager 直接引用、Conversation、AC-Ink-Integration 的 mainStory 和 lineID，unity-adventure-creator 及两份公开 Ink 示例。只追同文件引用，动态分支未知|
|Unity (Game Creator) `gamecreator`|✓|△|?|?|?|?|?|✓|✓|?|?|?|?|?|?|△|✓|—|?|GC2 的 Content 根与子节点、NodeTypeText、NodeTypeChoice、GetStringTextArea、64 位 rid，unity-game-creator 与 Fusion、PurrNet 开发示例。仅存 Actor 引用，无可证显示名与音频|
|O2 Engine / Novelsphere `novelsphere`|✓|△|✓|?|△|?|?|✓|✓|✓|△|✓|?|△|✓|✓|✓|—|?|Config 初始矩形、字号、颜色、粗体、o2_iscript、waitclick、name/ruby/link，web-kag-rows，限 NS KAG 源文件|
|NVLMaker `nvlmaker`|✓|△|✓|?|△|✓|?|?|?|?|?|?|?|△|?|?|?|—|?|prelogue.ks 的 vo storage 与 endvo、姓名、p/cm，web-kag-rows，复用 KAG 解析|
|CloudNovel `cloudnovel`|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|—|?|共用 html5 资源入口，缺本框架事件与显示对照|
|HTMLVN `htmlvn`|✓|△|✓|?|△|?|?|?|✓|?|?|?|?|?|?|✓|△|—|?|TextAsset、TextEvent、letterDelay、YesNoChoice、同变量 IfTrue/IfFalse 的 JumpEvent，web-plugin-rows，未认定音轨归属|
|纯文本通用 `plaintext`|△|△|△|△|△|△|—|△|△|△|△|△|△|△|△|△|△|—|△|共用入口按既有语言配置选择解析器，七种语法逐项见下，plaintext-event-rows|
|Suika 2 `suika2`|✓|△|✓|—|△|✓|—|✓|✓|✓|△|△|—|△|△|✓|✓|—|—|说话行 *name*voice*、chapter、choose/michoose/select、反斜线 ^/#/@/p/w、翻页，plaintext-event-rows 三种封装，配音角色未知|
|NVList `nvlist`|✓|△|✓|✓|△|✓|—|✓|✓|—|✓|—|✓|△|✓|✓|△|—|—|registerSpeaker、voice 声道、setTextMode、size/color/b、choice 赋值和相邻 jump，plaintext-event-rows，不执行动态 Lua|
|VNDS `vnds`|✓|△|—|—|—|—|—|✓|—|—|—|—|—|△|—|✓|△|—|—|text @/~/!、cleartext、ANSI 色号、choice 后的 if selected，plaintext-event-rows，sound 未作配音|
|pymo `pymo`|✓|△|✓|—|△|✓|—|✓|—|—|✓|✓|—|△|✓|✓|△|—|✓|#vo、#say、#waitkey、#text、#title、#sel 和 #select_text 对应 FSEL，plaintext-event-rows。百分比矩形与字号限画面文字，明确记录 #say 入历史|
|PyWright `pywright`|✓|△|✓|✓|△|—|—|✓|—|—|✓|✓|✓|△|—|✓|✓|—|—|char/nametag、nt、textbox、{c900}、center、list/li result/showlist、textblock，plaintext-event-rows。矩形限 UI，打字音效不作配音|
|INSTEAD `instead`|✓|△|—|—|—|—|—|—|—|—|—|—|—|△|—|✓|△|—|—|stead3 dlg.phr、obj、别名和明确的 push/walk，plaintext-event-rows 与官方对话示例，动作和动态 Lua 未执行|
|AIRNovel `airnovel`|✓|△|—|—|—|—|—|✓|✓|✓|△|—|△|✓|△|✓|✓|—|✓|ch text/record、current layer、span layout、r/l/p、基字《读音》、link fn/label 与 rec_ch，plaintext-event-rows，未解释自定义语音宏|
|Light.vn `lightvn`|✓|△|✓|—|△|✓|—|✓|✓|✓|△|✓|✓|✓|✓|✓|△|—|✓|VNDAT 的 textbox/useTextbox、标准姓名宏、ruby、字体样式、换行/等待/清除、backlogAddLines、voice/autoVoice、CSV 列与 unique_id、btnText 和等待按钮组。engine-lightvn-controls 与 Lua mogura 示例。自定义宏、语音归属和加密包未验证|
|Kaleido ADV Workshop `kaleido`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|registry 的识别入口尚无对应语义读取器，检测结果不证明读码能力|
|AZ System `azsys`|✓|△|✓|—|△|—|—|—|—|—|—|—|—|△|—|✓|—|—|—|ASB 的 07 操作数和已核对的 1F/1D、11、1C、1B/16、1E/1B 消息与菜单，engine-s2-azsys，跳转待证|
|A98SYS (Active Soft) `a98sys`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|已能读出部分包内资源，尚未验证显示指令|
|FW-EDITOR (Frontwing) `fweditor`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|已能读出部分包内资源，尚未验证显示指令|
|F&C (ADVWin32 / ADVWIN / AGSI) `fc01`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|已能读出部分包内资源，尚未验证显示指令|
|GSD `gsd`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|已能读出部分包内资源，尚未验证显示指令|
|GSX (Mirai) `gsx`|△|—|△|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|GSCE 的 3/0x20 传字符串、4/0x25 调用，按参数位置里日文的比例认正文，同一次调用里反复出现的短串认作说话人；函数编号随版本变，没有逐条指令核对。engine-gsx 自造夹具与官方体验版 1407 句|
|Godot `godot-dialogic`|✓|△|✓|✓|△|✓|—|✓|✓|—|△|—|△|△|✓|✓|✓|—|✓|.dtl、.dch、voice、history、BBCode、jump 与缩进选项，godot-dialogic-rows、Dialogic2FantasyTemplate，PCK 限合成|
|Unreal Engine `ue-locres`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|locres 为本地化表，未见剧情调用关系|
|Adobe AIR / Flash `air-was`|✓|△|✓|—|△|✓|—|—|—|—|△|—|—|△|—|✓|✓|—|—|@@message、wait、if、selectlabel.call、ctrl_ 与 SYS 标签，air-was-rows，实包 224 个选项目标全匹配，不从音频猜角色|
|SakanaGL `sakanagl`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|registry 的识别入口尚无对应语义读取器，检测结果不证明读码能力|
|Valkyria `valkyria`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|已能读出部分包内资源，尚未验证显示指令|
|RPG Developer Bakin `bakin`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|registry 的识别入口尚无对应语义读取器，检测结果不证明读码能力|
|Visionaire Studio `visionaire`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|registry 的识别入口尚无对应语义读取器，检测结果不证明读码能力|
|Smile Game Builder `smilegamebuilder`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|registry 的识别入口尚无对应语义读取器，检测结果不证明读码能力|
|GameCreator `gamecreatorweb`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|AGES Mk2 `agesmk2`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|PIX STUDIO `pixstudio`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|Yeti/Regista Engine `yeti`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|Media.Vision Game Library `mvgl`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|DebonosuFactory `debonosu`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|Yox ADV+++ `yox`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|Ciel `ciel`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|Rejet Engine `rejet`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|iFAction Game Maker `ifaction`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|OROCHI `orochi`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|DAI_SYSTEM `dai-system`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|仅有引擎识别，暂无剧本读取器|
|`livemaker`|✓|△|✓|—|△|—|—|—|—|✓|△|△|✓|✓|—|—|—|—|✓|VF/LSB117 的 TextIns（窗口、Hist、Wait 与 StopEvent），TpWord102/105 的 NAMELABEL、文字及变量、Div、ruby、Return 和 PAUSE，engine-livemaker-fields、上游 00000001.lsb。Jump 与 Call 只作分支，不假定是菜单|
|`gamemaker`|—|△|—|—|—|—|—|✓|—|—|—|△|✓|—|—|—|—|—|—|PUSH.s/CALL 的系统提示、draw_text 颜色和光标，engine-s2-gamemaker，仅绘字不入台词|
|Clickteam Fusion `clickteam`|—|△|—|—|—|—|—|✓|✓|—|—|△|✓|△|✓|✓|—|—|—|PAMU/PAME 的 333D、3/81/84/88、4/80 问答、4/-83 条件，engine-s2-clickteam，多播无唯一跳转|
|Macromedia Director `director`|—|△|—|—|—|—|—|△|△|—|△|—|△|△|△|—|—|—|—|Lctx/Lnam/Lscr，59、5D、62 写文字框，57 弹窗，engine-s2-director，均不进台词|
|SRPG Studio `srpg`|✓|△|✓|✓|△|✓|—|△|△|—|—|—|—|△|✓|✓|—|—|—|SDTS 的 0/2/3、100–103、vo、C、fw、fs、wa、at，engine-s2-srpg，开关不是目标，配音角色未知|
|MonoGame / XNA `xna`|✓|△|—|✓|—|—|—|—|—|—|△|—|—|△|—|✓|△|—|—|XNB 中限定类型的事件字典、speak、textAboveHead、question、fork、$q/$r，engine-s2-xna|
|`escude`|✓|△|✓|✓|△|—|—|△|—|✓|—|—|—|△|—|✓|△|—|—|ESCR1 栈、角色表、28 NAME、29 TEXT、2A、2B、ruby，engine-s2-escude，旧菜单编号不作跳转|
|GSS `gss`|✓|△|—|—|—|—|—|—|—|—|—|—|—|△|—|—|—|—|—|SCR 3.00 单个 03 字面量，5A 正文、FC 绘字、FD 槽，engine-s2-gss，仅显式语义入口，与 GSD 分列|
|LÖVE `love`|✓|△|—|—|—|—|—|✓|—|—|△|△|—|✓|✓|△|✓|—|—|Talkies 的 require、say、messageColor、font、分段暂停及命名回调，talkies-rows 与 example/main.lua、other.lua。title 单列，不把 talkSound 当原声|
|`defold`|✓|△|✓|—|△|—|—|✓|✓|—|△|△|—|—|△|✓|✓|—|—|Defork 绑定 custom_resources、load、getText、getTags 和 Twison pid，defork-rows 及公开 main/example.gui_script，RichText 仅支持带证据的标签，未读压缩 arcd|
|`decker`|✓|△|—|—|—|—|—|—|✓|—|✓|✓|✓|—|✓|✓|✓|—|—|Dialogizer v2 的 dd.say、dd.ask 和 go，decker-rows 与 dialog.deck，tour.deck、transitions.deck 导航反例。字体限名称，未执行 Lil|
|Tmr-Hiro ADV `tmrhiro`|✓|△|✓|?|△|△|?|?|?|?|?|?|?|?|△|✓|✓|—|?|PAC/SRP 的 00150050、00140010 与 TextScript 长度记录。SCT 的 0/60 心声、5/15 与 5/51 标题、等待和 1/41 菜单，旧 LF 流 14–17、21、23、26–28、6E/6F，engine-s2-tmrhiro。无名语音不推断角色|
|minori (PAZ) `paz`|✓|△|✓|?|△|△|?|✓|?|?|?|?|?|?|△|✓|✓|—|?|scr.paz 内 .sc 的 .message 名文声和色码、.select 的文字与标签，engine-s2-paz，不外推其他文本语法|
|`bluegale`|✓|△|✓|?|△|△|?|?|?|?|?|?|?|?|?|✓|?|—|?|BDT 的 $/% 标签与 indexwww.dat 字节校验，双引号正文、V 和 ! 名声、QP 两至三项选择，engine-s2-bluegale。未证跳转目标|
|SystemC `interheart`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|✓|?|—|?|FPK 或散装 SPT 的 1/7 消费 ACT_A_JA.PTR/TXD，ACT_A 的姓名、换行、***SS_ 提示及选项，engine-s2-interheart。无配音与目的地证据|
|`seraph`|✓|?|?|?|?|△|?|?|?|?|?|?|?|△|?|✓|?|—|?|SCN 43 内的 00 文本、14 换行、15 等待、17 翻页、18 语音，52 条件菜单，engine-s2-seraph。05 为字格宽度，菜单结束位置不作为选项目标|
|`ism`|✓|△|✓|?|△|△|?|?|?|?|?|?|?|△|?|?|?|—|?|ISM SCRIPT 的 33/45 入栈、2C MSG 姓名正文与音频、两种换行，20/21/24 相对跳转和 0F SWITCH，engine-s2-ism、engine-s2-ism-controls 合成。只标注能确认汇合点的分支，开关表不充当菜单|
|Corona / Solar2D `solar2d`|✓|△|✓|—|△|—|—|✓|—|—|△|△|—|△|✓|—|—|—|—|Corona Visual Novel Engine 的 drawdbox 和同实例 updatetext、script.get、setFillColor、fontSize，corona-vn-rows 和公开 scenes/newgameScene.lua。仅框尺寸，未读 resource.car|
|Cocos2d `cocos`|✓|△|✓|✓|△|△|✓|✓|△|—|△|△|—|△|✓|✓|△|—|—|DreamAVG 的 Character、_、RichTextEx、Choice 和 storyJumpTo，dream-avg-rows 与公开 README 示例。语音归属限已证实的角色调用与存在的散装音频，尺寸为内容框|
|`bruns`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|?|?|—|?|EENC/EENZ 顶层 a3:send-string、[$B名$K]、$N、wait-w、clear，engine-s2-bruns。动态实参、引述和注释不进入正文|
|`hunex`|✓|△|?|?|?|✓|?|?|?|✓|?|?|?|△|?|✓|✓|—|?|CHS 1.00 的 7B/140、141、CTD、1A0、160/161/162 重排选项，GOTS 校验选择变量后取字节目标，engine-s2-hunex。未给名的消息记 unknown + body|
|rUGP (AGES 7.0) `rugp`|✓|△|✓|?|△|?|?|?|?|✓|?|?|?|?|?|?|?|—|?|CRsa v18、CVm 21 的 CVmMsg3 原文槽、显式姓名和唯一注音，engine-s2-rugp。跳转、返回后停到标签|
|SIA-Soft `sia`|✓|△|✓|?|△|✓|?|?|?|?|?|?|?|△|?|✓|✓|—|?|TEXT/TEXT_NO_INP/ADD_TEXT、姓名首行、wav、CASE 和 PAC*标签、GOTO，engine-s2-sia。缺名时不推断旁白|
|Kogado (HyPack) `kogado`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|?|?|—|?|SR01 01 入栈、03–06 跳转/调用、40 消息、41/42/43/44/49、47 姓名、%r/v/s，engine-s2-kogado。SK20/SKTR/SR10 未验证|
|Ivory `ivory-ntk`|✓|△|✓|?|△|✓|?|?|?|?|?|?|?|?|?|✓|✓|—|?|PK/IVORY 的 fAGS 01 旁白、02 名文和 cFNM 语音、09 选项、0A/0D 分支，仅接受 cCOD 指令边界与 cFNM 标签，engine-s2-ivory-ntk。仅读已有编译缓存|
|Ivory `garbro`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|容器服务，无通用语义。仅 PK/IVORY 标志的 script.pk 分派至 ivory-ntk，TXT/HPB 对不走此路径|
|AVG32 / TPC32 `avg32`|✓|△|✓|?|△|✓|?|✓|✓|?|△|△|?|△|✓|✓|△|—|?|TPC32 的 FE/FF、10、0E.20–22、01–05、18、72/73/76、60.04、58.01/02 和 15、1B、1D/1E，engine-s2-avg32。实包 198 场，125 项中 70 个目标|
|`marble`|△|△|✓|?|△|?|?|?|?|?|?|?|?|△|?|?|?|—|?|MBL 中 .s 的 >名 与紧邻一条发言，engine-s2-marble。无标记、跨指令和散装记录未证|
|Unity PWAAT `pwaat`|✓|—|—|✓|—|—|—|△|△|—|△|—|—|△|—|—|△|—|—|MDT 0E 仅编号、03 调色板、0B/0C 帧数、1C 窗口状态、27 震动、02/07/0A/2D 点击、2E 清屏、20/2A/2C 消息与 35/36 跳转，unity-specialized-rows 合成包。分支没有菜单文字|
|Unity Capcom MSG `capcom-msg`|△|—|—|—|—|—|—|—|—|—|—|—|—|△|—|—|—|—|—|GK1 消息中 0xffffff 后的 03/04 分页和 29 图标，GK2 只读共用的 32 位形式，unity-specialized-rows 合成包。拒读 16 位 E 指令|
|Unity VGPrompter `vgprompter`|△|—|—|—|—|—|—|✓|✓|✓|—|—|—|△|△|—|—|—|—|Lines_ja 的标签、行号、方括号引用、TMP，unity-specialized-rows 合成包。显式离线只读资源，顺序、姓名和分支未证|
|`ast`|✓|△|✓|?|△|?|?|?|?|?|?|?|?|?|?|✓|?|—|?|ARC1/2 无扩展归档内 .adv 的 WINDOW NAME 与 SELECT TEXT，engine-s2-ast 的 CP932 和 UTF-8 合成脚本。未知命令切断姓名作用域，.scn、目标与位置未证|
|Nitroplus (NPK) `nitro-npk`|✓|△|✓|?|△|✓|✓|?|✓|✓|?|?|✓|?|?|✓|△|—|?|SCRP 的 PREPCALLK、PREPCALL、GETK、GET、CALL、JMP/JZ 与 Print、SetChoice2、WaitChoice2，VOICE 多轨、RUBY、斜体和居中，engine-s2-npk 合成 NPK2/3。分支地址与选项顺序分开保存，不执行动态代码|
|Unity (Pixel Crushers) `pixel-crushers`|✓|△|✓|✓|△|✓|—|✓|✓|△|△|—|—|△|✓|✓|△|—|—|DialogueDatabase 的 DialogueEntry、Actor、Display Name、Sequence Voice、panel、em 及 outgoingLinks，Ale 1.8.2 的 AudioVoice1–3、打字速度、TMP size 等。unity-pixel-crushers 与 StoryDatabase 投影，ruby 仅共享标签夹具，动画对象不作配音角色|
|AI5WIN `ai5win`|✓|△|?|?|?|?|?|△|✓|?|?|△|?|△|✓|✓|△|—|?|silky 的 AI5 解析，01/02 正文、13 换行、SYS 12/23 分方言调色板、A5–8 边界、A13/14 字高粗体、11 等待、10 清屏、DEF_MENU/MENU_EXEC 后核对返回分支。engine-s1-vm、engine-s1-silky-fields|
|AI6WIN `ai6win`|✓|△|✓|?|△|✓|?|?|?|?|?|△|?|△|✓|✓|△|—|△|silky 的旧 AI6 指令，19 验表后识别名牌，0A/0B、1B、G0 原点、17 配音、10 字高、11 插值、23 历史、31 菜单后核对返回分支。engine-s1-silky-fields，配音人未知|
|CRIware (CPK / AFS) `mages-cpk`|✓|△|✓|△|△|✓|✓|△|✓|✓|△|△|✓|△|△|✓|△|—|—|CPK 内复用 SC3 指令及边界，01 0C 每次独立取语音编号，按日文脚本选取，mages-instructions 合成 CPK。未证音频实体路径、外置 MSB 和实物分支|
|HTML5 通用 `html5`|✓|△|✓|✓|△|—|—|✓|—|✓|△|△|—|—|✓|△|△|—|—|仅 Tuesday JS 的 load_story、text、text_add、name、text_panel、基字=读音、choice、show_if、go_to 与自动分支，engine-html5-tuesday 和官方导出结构。其他网页无此推断|
|CRIware (CPK / AFS) `cpk`|✓|△|✓|✓|△|✓|—|✓|—|✓|△|—|—|△|—|△|△|—|—|CPK 内 .dtl/.dch、.was、.ks、.rpy 和 .lsb，仅显式读。传递 KAG 宏和 Ren’Py 翻译层，engine-inner-scripts 与 kirikiri-runtime 的 @UTF 合成包。其他原生格式未验证|
|Enigma Virtual Box `evbox`|✓|△|✓|✓|△|✓|—|✓|—|—|△|—|—|△|—|△|△|—|—|EVB 仅按内嵌剧本格式读取，engine-inner-scripts 的 .dtl/.dch、颜色、voice、双跳转、.was 消息与 .lsb 窗口夹具。KAG、Ren’Py 入口仅在 CPK 验证|
|Siglus 文本 `siglus`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|dat 目录的 DBS 是语言表，Scene.pck 的 mes/sel/par 只给出经编号与日文双重核对的姓名，未从表项推断指令顺序。编译脚本见 siglus-pck|
|KiriKiri `kirikiri-cx`|✓|△|✓|✓|△|✓|✓|✓|✓|✓|✓|—|—|△|—|✓|✓|—|—|SCN 的 lines→texts、title、name/voice/noplay、#色与 %f/%r、[读音]、meswinchange、er、phonechat、selects 的 selidx/exp/eval/storage/target，kirikiri-runtime、scn.rs 与千恋＊万花（千恋万花）、ライムライト・レモネードジャム（聚光灯下的青柠恋曲）|
|KiriKiri `kirikiri-dump`|✓|△|✓|✓|△|✓|✓|✓|✓|✓|✓|—|—|△|—|✓|✓|—|—|已捕获 PSB 复用同一 SCN 指令，kirikiri-runtime 全字段夹具、20 份可读实物的 _meswinchange 与 6 项跳转，不触发采集|
|KiriKiri `kirikiri-ks`|✓|△|✓|✓|△|—|—|✓|—|✓|—|—|—|△|—|—|—|—|—|XP3 加密原版的 KAG voice 宏、ctrlSpeakingPerson/nm、font、ruby、p，kirikiri-runtime 分段加密夹具，不以翻译代替日文|
|KiriKiri `kirikiri-lang`|✓|△|✓|✓|△|—|—|✓|—|✓|△|—|—|△|—|✓|✓|—|—|XP3 语言包按成员配对，voice 宏、ctrlSpeakingPerson/nm、font、ruby、p、button，kirikiri-runtime 简繁夹具、ファタモルガーナの館（海市蜃楼之馆）21 份 KS、87 项跳转|
|Innocent Grey (IGA) `iga`|✓|△|✓|—|△|△|—|—|—|✓|△|—|—|✓|—|✓|✓|—|✓|IGA0 的 00、＃、＄、嵌套尖括号注音、27/2A、3F、54/0E/4C、B6、1C→1D→1B 与绝对地址，iga-fields 及 start.s 反汇编的两组目标，PACKDAT 限共用子集|
|Leaf / AQUAPLUS `aquaplus`|✓|△|✓|✓|△|✓|✓|✓|✓|✓|✓|—|—|△|△|✓|✓|—|✓|LSCR v20 的 VI 与双 fnc、130/131/133、142/144、138/139、220、B/A/F/R/W、208/209→0.7/0.16，aquaplus-fields，静态参数与直选分派。窗口背景与姓名独立，配音角色限数字槽|
|AQUAPLUS PCK `aquaplus-pck`|✓|△|—|△|—|—|—|△|—|✓|—|—|—|△|—|✓|—|—|—|MES.BIN 连续 0F、角色槽、序号、R/c、n/k/m、FFFF FF 菜单，aquaplus-fields。c 限调色板，未知操作即停，发言类别未定|
|AQUAPLUS SDAT `aquaplus-sdat`|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|只按 Data/JPN/ScriptEvent.sdat 的文件头识别，脚本没有解读，台词取自画面。双叹号和问号是字体里的合字，存成西里尔字母，见 core/profiles/engines/aquaplussdat.cjs|
|Leaf PAK `leaf-pak`|✓|△|—|△|—|—|—|—|—|—|—|—|—|△|—|—|—|—|—|WAMES 的 #name 槽、%N0000、k/kr、ko，aquaplus-fields，显示名与配音归属未证|
|RE Engine (Capcom) `re-pak`|✓|△|—|—|—|—|—|△|△|—|△|—|✓|△|—|—|—|—|—|USER.2 的 RSZ 类型与主题顺序、AA4 E01E/E00F 消息、E003 色号、E007 全屏、AA5/6 MSG、CENTER、PAGE、ICN。re-pak-fields，其余具名片段只作资源，角色和语种未证|
|Spike Chunsoft (WAD) `spike-wad`|✓|△|—|✓|△|✓|✓|△|△|—|—|—|—|△|—|✓|✓|—|—|spike-script-fields，AGAR 中 DR1/2 LIN 02、21、08、CLT、3A/4B、25/2B、35/36 与 34，合成。角色表只确认编号、旁白与隐名，不填显示名，未识别指令时仅保留资源|
|Spike Chunsoft (DRV3) `drv3`|✓|△|—|✓|—|✓|—|△|△|—|—|—|—|△|—|✓|△|—|△|spike-script-fields，CPK/SPC 内 WRD 的 CHN、VOI、LOG、LOC、BTN、CHK 及同名 STX，合成。JMP/JMN 独立于选择值。缺脚本只记资源，未证显示名、配音所属及选项去向|
|`adapter-pack`|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|—|未接语义行|
|FPD (fz engine) `fpd`|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|—|?|缺指令与显示对照|
|`rits`|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|?|—|?|缺指令与显示对照|
