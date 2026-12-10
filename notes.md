## 修复
- Fate/stay night REMASTERED（命运之夜 重制版）等民间汉化版：「切换到日文」不再把需要 Steam 的原版程序换进汉化目录；已经被换掉的，下次从 MeguLit 启动会先自动还原原来的文件
- Ren'Py 游戏注入后存档报错（PicklingError）修好了
- 设置文件带 BOM 时不再读成空白；新装时文字设置每存一次注音下移、译文间距变小的问题修好了
- 主窗口全屏不再留下一条白边；标记下划线宽度调到 1 以下时粗细会跟着变
- 快进松开后停下的那一句不再露出原文
- GARbro 解包缓存不再越涨越大，2 GB 上限真正生效

## 读游戏和隐藏原文
- 更多引擎能把名字牌、选项、回想也交给 MeguLit 在原位置画：KiriKiri（含柚子社系）、YU-RIS、CMVS、Softpal、Majiro、NScripter、RealLive、SiglusEngine、Artemis、Unity、RPG Maker MV/MZ、TyranoScript（这些都默认关闭，在游戏设置里打开）
- 设置 → 读取与显示 新增「名字牌也换成 MeguLit 的字」总开关，打开后名字也能点
- yuzu 模拟器上的 NS 游戏可以各自进游戏库、从库里直接启动；ときめきメモリアル Girl's Side 4th Heart（心跳回忆 女生版4）可以隐藏原文
- 新版 NW.js 游戏（RPG Maker MZ 等）以前连不上页面，现在能读了；穢翼のユースティア（秽翼的尤斯蒂娅）零售版、Monochrome Empire 体験版、CatSystem2 2023 年的作品读得出台词了

## 翻译与游戏档案
- 「用翻译模型完善游戏档案」默认打开，上限按字数算并带实时预览；全年龄作品会从 Bangumi 自动填角色中文名；完善过的档案可以共享，别人用不再花 token
- 参考前文改按字数截断，费用预估用服务商返回的实际用量
- 各翻译引擎的密钥写清了叫什么、去哪申请

## 书架和阅读器
- 网文中日对照重做：逐句对上，不再混进页面里藏着的重复段落；可以导入自己手上的汉化（TXT / EPUB / DOCX / 网页另存）
- 小说没有汉化时可以用自己配置的翻译 API 翻；书本视图翻页改成跟手卷页
- 普通文档每屏一到四页可选，三种视图都能调整体大小；正文可以拖选查短语
- 漫画：日文原版和汉化版逐页匹配，按住或点按随时切换对照

## 界面与速度
- 设置里的预览都换成真实界面（游戏内面板、主页背景、Alt+T 外观）；背景细线改成一个全局设置；滑块进度条跟着数值走
- 2000 部游戏时首页从 3 秒降到 0.5 秒；词典首查和第一句更快；数据库读写更快

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复 (´･ω･`)

---

## Fixes
- Fate/stay night REMASTERED and other fan-translated releases: "Switch to Japanese" no longer copies a Steam-only original program into the translated folder; folders already affected are restored automatically the next time the game starts from MeguLit
- Ren'Py games no longer fail to save (PicklingError) after MeguLit attaches
- Settings files with a BOM are read correctly; text settings no longer drift each time they are saved on a fresh install
- Fullscreen no longer leaves a white strip; underline widths below 1 now change the thickness
- The line you stop on after releasing fast-forward no longer shows the original text
- The GARbro unpack cache now stays within its 2 GB limit

## Reading games and hiding the original
- More engines can hand name plates, choices and backlog to MeguLit to draw in place: KiriKiri (incl. Yuzusoft titles), YU-RIS, CMVS, Softpal, Majiro, NScripter, RealLive, SiglusEngine, Artemis, Unity, RPG Maker MV/MZ, TyranoScript (all off by default, turn on per game)
- New master switch under Settings → Reading & display to draw name plates with MeguLit too; names become clickable
- Switch games on yuzu each get their own library entry and launch straight from it; Tokimeki Memorial Girl's Side 4th Heart can hide its original text
- Newer NW.js games (RPG Maker MZ and others) now connect; the retail Aiyoku no Eustia, the Monochrome Empire trial and 2023 CatSystem2 titles now read their lines

## Translation and game profiles
- "Complete the game profile with the translation model" is on by default, with a character budget and live preview; all-ages titles fill in Chinese character names from Bangumi; completed profiles can be shared so others spend no tokens
- Previous-lines context is capped by characters, and cost estimates use the provider's reported usage
- Each translation engine's key is explained, with where to get it

## Bookshelf and reader
- Web-novel Japanese/Chinese pairing rebuilt: lines match one to one without hidden duplicate paragraphs; import your own translation (TXT / EPUB / DOCX / saved web pages)
- Novels without a translation can use your own translation API; book view turns pages with a paper curl that follows the pointer
- Documents show one to four pages per screen and all three views can be resized; drag-select text to look up phrases
- Manga: Japanese and translated editions matched page by page, hold or tap to compare

## Interface and speed
- Previews in Settings now show the real interface (in-game panels, home background, Alt+T look); background lines are one global setting; slider fills follow their values
- Home loads in 0.5 s instead of 3 s with 2000 games; first dictionary lookup and first line are faster; database reads and writes are faster

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it (´･ω･`)
