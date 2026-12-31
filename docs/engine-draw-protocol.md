# 画字上报协议（engine-draw，2026-11-21）

每个引擎差分从引擎内部读到「这次画了什么、画在哪、是什么角色」，都用同一种记录报给内核；内核只认这一种格式，不知道引擎怎么读的。读法在引擎差分里（`native/krkrtext/script.inc`、`core/text-paths-web.cjs` 的 RPG Maker 段……），协议在 `core/text-paths.cjs`

## 记录：ToMe_CHARS（向后兼容的扩展）

```
ToMe_CHARS engine=<e> line=N hidden=0|1 sw=W sh=H vx= vy= vw= vh= n=K rects=x,y,w,h;... [color=rrggbb] [read=0|1] [role=R] [id=I] [box=x,y,w,h] [sel=0|1] [emb=0|1|2] [ruby=...] [bitmap=N [painted=01..]] [em=px] [dir=v] [of=N] [gone=1] text=...
```

旧字段不变（见 `core/text-paths.cjs` 头注释）。新字段都可选，顺序固定，缺省 = 旧行为：

| 字段 | 值 | 含义 |
|---|---|---|
| `role` | `line` `name` `choice` `button` `menu` `system` `log` | 缺省为正文。Utage Mono、Naninovel IL2CPP 和 TyranoScript V4 以 `log` 上报回想中已隐藏的文字及其逐字框，空快照撤去上一组 |
| `id` | `[A-Za-z0-9:._-]{1,32}` | UI 项在屏上的稳定标识（同一个按钮反复上报用同一个 id），台词不需要 |
| `box` | `x,y,w,h` | 这一项的整块区域（按钮的点击区、选项的整行），游戏屏幕像素。UI 项可以只有 box、没有逐字 rects（`n=0 rects=`） |
| `sel` | `0` `1` | 光标当前在这一项上 |
| `emb` | `0` `1` `2` | 游戏自己画了 MeguLit 的替换：0 没有；1 画了日文 + 注音（中文还要阅读层画）；2 日文 + 注音 + 中文都画了 |
| `em` | 像素 | 这一行实际的字号（游戏屏幕像素）。只有窄标点的行（「……」「・・・。」）没有哪个字框有字号那么宽，阅读层有这个值时按它定字号，没有时按字框估。网页路线取第一个有绘制的文字节点的 font-size |
| `dir` | `v` | 这一行是竖排：`rects` 仍是每个字在屏幕上的格子，字从上往下、列从右往左。阅读层按竖排画字，注音放在字的右侧，译文竖排放在这一行左边（`web/reader/modules/text-place.js`）。缺省为横排，见下面「竖排」 |

`engine` 新增 `rpgm`（RPG Maker MV/MZ 的 JS 层）、`n2system`（Nitroplus N2System 的文字块，见 [engine-n2system.md](engine-n2system.md)）

**撤下**：UI 项的空记录带 `gone=1` 时，引擎确定这一组的字已经随当前这一帧离开屏幕，译文当场撤掉，不等下一份快照、不淡出。不带时照旧：先等 60 ms 看有没有新的一份，再淡出。

**竖排**：`dir=v` 在内核里变成 `vertical:true`，跟着 `hookCharRects`、阅读层的 `textPlace` 消息、`textPlacePage` 的每一行（`lines[].vertical`）和 UI 项走；没有这个字段就是横排。

- `rects` 的顺序是阅读顺序：同一列里 y 递增，换列时 x 变小（列从右往左）。没有单独的列距字段，列距 = 相邻两列 `rects[i][0]` 的差（村正 20 像素的字、29 像素的列距，多出来的 9 像素在列的右侧，放注音）。
- 译文列从这一行最后一列的左边开始往左排，上下边界是整页文字的上下边界；左边不足 2.5 个字宽、右边更宽时改放第一列右边；只显示译文时占原文的位置。
- 放不下时露出能放下的列，左沿渐隐，元素带 `data-vscroll`，滚轮往下转 = 往左看（`scrollLeft` 减小）。样式类：正文 `.sentence-text.megulit-vertical`，译文 `.megulit-cn-row.megulit-vertical-row`。只有用户开了自适应才缩字号。

**UI 快照**：同一组 UI 项（组 = `role` + `id` 里 `:` 前的部分，没有 `:` 就只按 `role`）一次一起报，共用一个 `line` 号；更大的 `line` 号替换这一组旧的项；空快照（`text=` 为空、`box=0,0,0,0`、`id=<组>:`）清空这一组。KiriKiri：`L<层>:<link>` 是选项、`B<n>` 是按钮

## 没校准过的游戏：引擎藏正文并报位置（`draw.engineBody`，2026-12-23）

Siglus、BGI、旧版 Majiro、MAGES、Malie、NeXAS 的引擎文件在 `uncalibrated` 块里打开 `draw.sourceHide`（正文位）和 `draw.engineBody`。控制文件第一行多出 `srcHide=<位> body=1`，只在 MeguLit 正在隐藏原文时写。引擎一侧把正文画成看不见的，同时说每个字在游戏画面的哪里；`core/engine-body.cjs` 把一句（到点击等待为止）拼成一条 `ToMe_CHARS hidden=1`，引擎清页时同一行再报一次空的。一页有几段时几句同时留在页上。

BGI、Majiro、Malie 和 NeXAS 用同一种记录（一条不超过 500 字节，长句分几条）：

```
ToMe_DRAWRUN engine=<bgi|majiro|malie|nexas> ruby=<句号> at=<第几个字> n=<字数> text=<读音>
ToMe_DRAWRUN engine=<bgi|majiro|malie|nexas> body=<句号> at=<这条之前已报的字数> canvas=<宽>,<高> size=<字高> color=<aarrggbb> pen=<x,y,宽;…> text=<一字一个 pen>
ToMe_DRAWRUN engine=<bgi|majiro|malie|nexas> cleared=<句号>
```

引擎一侧认出这一版的排版函数后说一声 `ToMe_DRAWRUN engine=<引擎> ready`，每次连上桥说一次（`native/megulithook/EngineBodyControl.h` 的 `Ready`；任何引擎都用这一行，HookBridge 原样转发）。内核收到后（`HookNative.engineLayoutReady`）在这一局的配置上再叠引擎文件的 `uncalibratedReady` 块：不先看游戏自己的画面（`hide.preflight:false`）、不试藏一句（`hide.glyphTrial:false`）、认定字已经由引擎藏好（`hide.drawsHidden:true`）。没说 `ready` 的版本没有这一层，和别的游戏一样先看、先校准再藏。Siglus 还要读到画面尺寸，MAGES 还要字码表和文本流核对过，才算数。

Wolf RPG Editor、LiveMaker、DDSystem、Light.vn、HorkEye、MED、QLIE、Luca System、HuneX、Silky's、只用 DxLib 的游戏、认不出引擎的逐字 GDI 游戏（`engine=wolf|livemaker|ddsystem|lightvn|horkeye|med|qlie|luca|hunex|silky|dxlib|gdi`）用同样的记录，引擎一侧直接读文字窗口本身，所以文字也从那里出来，Malie 和 NeXAS 也一样：一条名叫 `MeguLitBody` 的文本流（`native/megulithook/BodyStream.h`）。说了 `ready` 以后，内核让桥不再自动选别的流（`core/engine-body.cjs` 的 `ownStream`）。`uncalibrated` 块开着 `draw.sourceHideProbe`，第一句起就藏，不用先等文本流选好。还在打字的字用 `typing=<句号>` 报（格式同 `body`）：只画，不查词、不翻译，整句停下来以后再报 `body`。

`at` 接不上前一条时，这一句停在断开之前，读音不会错位。Siglus 用原有的 run / origin / clear 记录（多了 `msg=<第几次排版>`），MAGES 用原有的对话页记录（多了 `hid=1`）。

只藏报得出来的：构建认不出来、画面尺寸读不到时，引擎一侧什么都不藏；MeguLit 断开（正常退出或崩溃）后也不藏，控制文件还在也一样。BGI、Majiro、Malie 和 NeXAS 的一句里有阅读层画不出的字（外字、坏码）、或长得报不完时，整句留给游戏画；Siglus 和 MAGES 只把那个字留给游戏画，阅读层在原处空一格（MAGES 哪些字码没有对应文字写在控制文件的 `unread=<范围>`）。MAGES 的页上有没报过的字时整页留给游戏。选项、名字、回想、菜单不走这条路。有种子的游戏不进这一层。

## 角色怎么用（阅读层）

| role | 替换 | 阅读层做什么 |
|---|---|---|
| `line` | 可以 | `emb=2`：什么都不画（游戏画了）；`emb=1`：只画中文；`emb=0`：照旧（隐藏 + 画 / 只读模式画译文） |
| `name` | 不替换 | 名字旁边补注音（游戏 ruby 优先），说话人给配对和配音用 |
| `choice` `button` `menu` | **永远不替换、不隐藏** | 在 box 旁边补注音和中文，点击区域原样留给游戏（阅读层不接鼠标） |
| `system` | 不替换 | 同上，只补注音和中文；对话框外的说明、帮助窗 |

内核 `core/hook-native.cjs`：`role` 不是 `line` 的记录不进 HiddenGate、不当台词，发 `hookDrawUi` 事件；`services/reader.cjs` 经 `core/engine-draw.cjs` UiTracker 转成 art-text 项（`web/reader/modules/art-text.js`：每行一个隐形可查词的副本 + 旁边的译文，不接鼠标）。`line` 记录照旧发 `hookCharRects`；`emb` 经 overlay-placement 的 `textPlace {visible, embedded}` 到阅读层，`emb=2` 时阅读层连中文行也不画（`megulit-game-embedded`）。游戏永远不画 MeguLit 的字（店主 2026-12-10）：内核不再向阅读层要替换、也不再给引擎替换表，`emb` 只是协议里留着的字段

## 替换数据（MeguLit → 引擎，2026-12-10 起停用）

内嵌 = 游戏里不出现原文 + 阅读层原位画；写回只写空。下面是停用前的格式，各引擎里读它的分支（KiriKiri `script.inc`、`core/text-paths-web.cjs` / `text-paths-rpgm.cjs` 的页面脚本、Unity 插件）已经收不到 `embed=1`，留待各自清理。控制文件头仍写 `embed=0 zh=1`，原生读法都要这两个字段。

一条替换 = 原句（去空白的日文）→ 要画的东西：

```
{ k: "原句去空白", ruby: [[start, len, "よみ"], ...], zh: "中文译文" }
```

- `start` / `len` 按 `k` 的字符（码位）下标；读音来源：游戏 ruby → 上下文 / 词典（不用分词器生读）
- 只有 `role=line` 用；没有这句的数据时引擎照旧画原文，报 `emb=0`，阅读层兜底
- 数据可以晚到：引擎在这句的点击等待期间收到就当场补画（KiriKiri），或下一次画这句时用上
- 投递方式按引擎：
  - web / rpgm：CDP `window.__megulitText.embed([...])`、`window.__megulitText.config({roles,embed})`
  - KiriKiri：控制文件 `%TEMP%\MeguLit\draw\<pid>.txt`（UTF-8），DLL 发现修改时间变了才重读：
    ```
    #cfg roles=1 embed=1 zh=1
    原句去空白<TAB>start:len:よみ|start:len:よみ<TAB>中文（换行写成 U+001F）
    ```
    没有这个文件 = 旧行为

## Profile 键（`core/profiles/defaults.cjs`，默认 = 旧行为）

- `draw.roles`（false）：引擎差分按角色上报；关着时名字 / 选项照旧（不报或混进台词）
- `draw.embed`、`draw.embedTranslation`：2026-12-10 停用。旧差分里带着的读到就丢（`core/profiles/domains.cjs` `RETIRED`，不连累同层别的键）
- `draw.embedAll`（false）：隐藏原文时名字、选项、回想也不让游戏画（不可见、不改文字），按逐字框报 `hidden=1`，阅读层原位画；回想页开关走 `ToMe_ENGINE_LOG`。游戏永远不画 MeguLit 的字（店主 2026-12-10）。不需要 `draw.embed`。现在只有 Ren'Py 读它
- `draw.viaRoles`（[]，版本层）：消息 / 名字 / 选项共用一个排版函数的原生引擎（BGI）按调用链给角色，一条 `"<rva>,<rva>=<role>"`（DRAWRUN 的 via 前缀）；内核写成控制文件的 `#role <via>=<role>` 行，其他引擎的读法跳过 `#` 开头的行

## 各引擎现状（本分支）

| 引擎 | 读法（引擎差分） | 角色 | 内嵌 | 默认 |
|---|---|---|---|---|
| KiriKiri（KAG processCh 路线） | `native/krkrtext/script.inc` | name（<20% 屏高的层）、choice（`inLink`，id `L<层>:<link>`）、button（`ButtonLayer.caption`，id `B<n>`） | 点击等待时 MessageLayer 自己的 drawText 画注音 + 中文，`emb=1/2` | 关（引擎差分 kirikiri 未开，给某部游戏开就在它的游戏差分里设 `draw`） |
| KiriKiri Z（TextRender 插件，柚子社） | `script.inc` trDone / nameScan / trLinkScan（成员名取自 千恋＊万花 的 MessageLayer / TextRender 字节码字符串表） | name（`nameLayer` 框 + `processNameText` / `processName` 收到的名字，id `N:<层>`）、choice（KAG `links[i].x/y/w/h` 热区里的字，id `K<层>:<link>`） | 新句出现时在消息层本身（文字层下面）画注音 + 中文，先整层备份，下一句换行时还原；同页新增句只要新的那句 | 关 |
| TyranoScript | `core/text-paths-web.cjs` 的页面脚本 | 名字、链接选项、按钮及 V4 回想页内可见行 | 隐藏后的选项和回想行携带逐字 DOM 坐标，阅读层在原位置显示；关掉隐藏恢复文字 | 默认关闭，可在该游戏详情的「原位显示」中开启 |
| Ren'Py | `native/MeguLitRenpy.py`（同一个控制文件） | name（display_say 的 who 对应的 Text）、choice（display_menu 的选项文字对应的 Text，标题行不算），id `N:0` / `C:<n>`，菜单返回时空快照 | 句子的替换到了就 `Text.set_text`：注音写成 `{rb}{/rb}{rt}{/rt}`（显示要看游戏的 ruby_style），中文作为第二段 `{size=-N}`，再 `restart_interaction` 让 Ren'Py 自己排版重画；`{` `[` 转义；记录只报日文、emb=1/2；内嵌时不隐藏；`draw.embedAll`：正文、名字、选项、回想的 Text 在 `Text.render` 时画成不可见，正文照常报 `hidden=1`，名字 `N:0`、选项 `C:<n>`、回想行 `role=system id=H:<n>` 都带逐字框和 `hidden=1`，阅读层原位画（[engine-renpy-embed.md](engine-renpy-embed.md)） | 关 |
| RPG Maker MV/MZ | `core/text-paths-rpgm.cjs`（随 web 路线注入页面；只认MV/MZ标准API） | name（标准MZ Window_NameBox，MV插件未覆盖）、choice（Window_ChoiceList）、menu/button（commandName或_data[i].name文字项）、system（Window_Help），id `W<窗口>:<项>` | 消息最多等1.2 s；生成注音使用85%主字/45%读音，中文追加80%/70%行，放不下不画；实际画出注音才emb=1、中文才emb=2，无内容应用不报emb；不读取游戏已有ruby；分页/终止/撤权发原行号空记录，UI整组清除 | 关；除画进游戏画面/web路线外，还需显式draw.roles或draw.embed；默认不安装包装器，关闭放行待翻译消息、移除尚未绘制的追加内容，已绘制像素随游戏下一次清页消失；仅VM回放、缺真实正文 |

## 和离线差分（diff-maker）的约定

- 记录日志：内核把每条解析通过的 ToMe_CHARS 原样写进 `logs/engine-draw.log`（`<ISO 时间> <记录>`，同一条 64 条内只记一次，4 MB 轮换），探针从这里取
- `of=N`：这份 UI 快照共有几项（网页类引擎，只有一项时不写）。藏起来的项等齐了才一次交给阅读层，和已画的一样就什么都不动
- `text` 为空只出现在空快照（`box=0,0,0,0`，`id=<组>:`）；其他 UI 记录 text 必有，KiriKiri / RPG Maker 的 UI 记录都带 id

差分制作读探针上传的 `ToMe_CHARS` 记录：按 `role` 分台词和 UI；UI 项按 `(role, id, text)` 去重；`box` 用来在截图上框出按钮。差分里给台词的替换数据就是上面的 `{k, ruby, zh}` 列表
