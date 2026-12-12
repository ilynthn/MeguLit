## 新功能
- 游戏库按 VNDB 关联把同系列作品归成合集，合集名取系列名；引擎识别改看程序、包头和剧本资源，网页外壳和补丁不再被误判
- 游戏获取：新增「外部网站 / NAS / 网盘」入口和统一下载面板；没有日文数据时可以一键自动获取，没适配的游戏会直接说明
- 书架：书源和漫画统一搜索、导入，接入公开日文书源和网文中转，可以直接读压缩包
- 使用教程中心和互动引导：页面右上角「?」随时打开讲解，第一次进入新页面有提示
- 等级统一成一条成长线：语法页和个人主页同一等级，所有学习行为都记经验
- 重做工具页，维护工具按用途分组，新增清理缓存
- 反馈窗口重做；匿名故障统计默认开启，只上报出错阶段，按阶段去重汇总，可在设置里关闭

## 界面
- 浅色主题逐页修正，按钮统一；设置页加取色、撤销、按游戏单独设置和预览布局，Anki 设置改成白话说明
- 本地模型设置改成先选运行环境再选模型
- 窄窗口下设置页的 API 地址、模型名称、API 密钥不再挤成一团，改为上下排列

## 读游戏
- 阅读层可以在原位显示 Unity、Artemis x86、TyranoScript V4 的选项或回想文字
- 部分游戏可以分别开关正文、名字、选项和回想的原位显示（新开关默认关）；部分 CMVS、YU-RIS、Majiro 游戏的回想可以逐行点读，定位不准时保留游戏原字
- 读取 CatSystem2 和 AdvHD 的消息框，接入 LiveMaker、AIR 和容器内剧本读取
- 修复读档后丢句、进程绑定错误，以及阅读层准备好之前的一段空白
- 修复卷页时注音穿透纸背；Alt+T 只在窗口模式借用输入焦点，全屏时会提示限制
- 换句时取消过期的本地翻译，重复乱码不再进入译文缓存
- 修复文字渐变预览里假名变暗和正文跨行渐变
- 部分 DDSystem、WOLF 3.739 游戏的剧本读得更全，补上漏掉的对白和选项，原文里少混控制码；支持按 Yarn 剧本顺序读台词和选项；修复 WebGAL 原文里负数被截断、颜色和清屏指令混进台词

## 修复
- 令牌每日轮换时并发请求不再把设备登出
- 经验首次结算放到后台分批写入，不再卡住界面

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复 (´･ω･`)

---

## New
- The game library groups titles from the same series into collections using VNDB relations, named after the series; engine detection now reads the executable, archive headers and script resources, so web wrappers and patches are no longer misdetected
- Getting games: a new "External sites / NAS / cloud drive" entry and a single download panel; when Japanese data is missing it can be fetched in one click, and games that are not adapted yet say so plainly
- Bookshelf: one search and import flow for book sources and manga, public Japanese book sources, a web-novel relay, and reading straight from archives
- Tutorial center and interactive tours: the "?" at the top right of each page explains it, and new pages show a hint the first time
- Levels are one progression: the grammar page and your profile share a level, and every learning action earns XP
- The tools page is rebuilt, with maintenance tools grouped by purpose and a new cache cleanup
- The feedback window is rebuilt; anonymous error statistics are on by default, report only the failing stage, are deduplicated per stage, and can be turned off in Settings

## Interface
- Light theme fixed page by page with unified buttons; Settings adds a color picker, undo, per-game settings and a layout preview, and the Anki settings are explained in plain words
- Local model setup now asks for the runtime first, then the model
- In a narrow window, the API address, model name and API key in Settings stack instead of squeezing together

## Reading games
- The reader can draw Unity, Artemis x86 and TyranoScript V4 choices or backlog text in place
- Some games can turn in-place drawing on separately for body text, names, choices and backlog (new switches are off by default); backlog lines in some CMVS, YU-RIS and Majiro games can be clicked line by line, keeping the game's own text when the position is uncertain
- Reads CatSystem2 and AdvHD message boxes, and adds LiveMaker, AIR and in-archive script reading
- Fixes lost lines after loading a save, wrong process binding, and the blank moment before the reader is ready
- Furigana no longer shows through the back of a turning page; Alt+T borrows input focus only in windowed mode and explains the full-screen limit
- Stale local translations are cancelled when the line changes, so repeated garbage no longer enters the translation cache
- Fixes dimmed kana and cross-line gradients in the text gradient preview
- Some DDSystem and WOLF 3.739 games read their scripts more completely, recovering missed lines and choices with fewer control codes in the original; Yarn scripts are read in order for lines and choices; fixes WebGAL lines losing negative numbers or picking up color and clear-screen commands

## Fixes
- Concurrent requests during the daily token rotation no longer sign the device out
- The first XP settlement runs in the background in small batches and no longer stalls the interface

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it (´･ω･`)
