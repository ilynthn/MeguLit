# MeguLit 文档

[现行](#现行) · [参考](#参考) · [归档](#归档)　｜　[项目首页](../README.md) · [贡献规则](../AGENTS.md) · [认领](../HANDOFF.md)

## 现行

- **开始使用**　[简体中文](guide-zh.md) · [English](guide-en.md) · [日本語](guide-ja.md) · [最新更新](release-notes.md) · [支持项目](support.md)
- **平台与兼容**　[macOS 安装与 Wine](macos-wine.md) · [Wine 原文隐藏验证](macos-wine-hide.md) · [各版本适配数据](../The%20Seed/)
- **开发入口**　[从源码构建](guide-zh.md#从源码构建) · [产品定位](PRODUCT.md) · [学习词典构建](study-dictionaries.md) · [自造词汇卡组](word-decks.md) · [第三方许可](../THIRD-PARTY.md)
- **阅读层与适配**　[文字架构](text-architecture.md) · [隐藏层](hide-layers.md) · [绘制协议](engine-draw-protocol.md) · [差分层](diff-layers.md) · [适配包](ADAPTER-PACKS.md)
- **界面与验收**　[设置规范](settings-design.md) · [动效](animations.md) · [回放评分](cardinal.md)

### 通用开发规则（改 AGENTS.md 时拆出的细则）

- [dev-rules.md](dev-rules.md) **[权威]** 隐私与安全、构建、测试、CI、第三方代码、不得提交的文件。写测试、开 PR 前读。
- [architecture.md](architecture.md) **[权威]** 项目组成、目录职责、归属方、修复放哪一层。不知道代码该放哪时读。

构建和测试按 [开发规则](dev-rules.md) 执行，发布由维护者负责

## 参考

按改动区域选读一到两篇。标有 **[权威]** 的文档定义当前接口，候选实现与实测记录只说明对应版本的情况

- [剧本指令语义覆盖矩阵](engine-script-semantics.md) · [说话人路由](speaker-routing.md) · [KiriKiri](engine-kirikiri-embed.md) · [Unity](engine-unity-embed.md)
- [缺陷与回归测试台账](bug-ledger.md) · [隐含前提审计](assumptions-audit.md) · [适配热更新草案](adapt-hotfix.md)（待维护者决定）

### 阅读层与隐藏层

- [text-architecture.md](text-architecture.md) **[权威]** MeguLit 自己画游戏全部文字的总设计。改阅读层排版、隐藏原文前先读。
- [text-architecture-compositor.md](text-architecture-compositor.md) 捕获合成器（②）。改叠层合成时读。
- [text-architecture-marks.md](text-architecture-marks.md) 游戏自己画「・」时的标记处理。遇到圆点、标记问题时读。
- [hide-layers.md](hide-layers.md) **[权威]** 隐藏原文的各层方案与取舍。原文没藏住或藏过头时读。
- [self-check-observation-gate.md](self-check-observation-gate.md) 隐藏校准必须有观察数据。改自检或校准时读。
- [reading-rules.md](reading-rules.md) 拿日志检查阅读层的通用规则（第一句、原文、拼句、缺字、位置）和阈值依据。查毛病、看一批日志时先跑它。
- [cursor-affordance.md](cursor-affordance.md) 页面光标样式。改光标时读。
- [cold-audio-state.md](cold-audio-state.md) 冷启动时音频状态恢复。游戏音量被改动时读。
- [perf-cpu-plan.md](perf-cpu-plan.md) CPU 发热原因与降耗方案。调性能时读。
- [perf-baseline.md](perf-baseline.md) 热路径基准（tools/bench）、基线数据与瓶颈清单。提速或改热路径时读。

### hook 与引擎

- [engine-families.md](engine-families.md) **[权威]** 哪些引擎可以合并解决。新引擎先看它归哪个家族。
- [engine-draw-protocol.md](engine-draw-protocol.md) **[权威]** 画字上报协议。写或改任何引擎绘制钩子前必读。
- [megulit-adapter-craft.md](megulit-adapter-craft.md) 适配器 craft 静态分析阶段。
- [kag-renpy-ruby-integration.md](kag-renpy-ruby-integration.md) KAG、RenPy 原生注音接入。
- [japanese-folder-scan.md](japanese-folder-scan.md)、[original-scan-ui.md](original-scan-ui.md) 日文原版目录扫描与界面。
- [japanese-npa-import.md](japanese-npa-import.md) 导入单个 Nitroplus 档案。
- [probe-structure-guard.md](probe-structure-guard.md) 探针样本结构守卫。
- [script-layout.md](script-layout.md) 剧本消息窗口的逐句排版接口（`Line.layout`）和各读取器审计；范例 [script-layout-artemis.md](script-layout-artemis.md)。给读取器加窗口坐标前读。
- 引擎专项（每篇只对应一个引擎，改该引擎时读）：
  - Softpal：[engine-softpal-embed.md](engine-softpal-embed.md) **[权威]** 内嵌读码表：按脚本函数表认名字和正文两次调用，名字留白后由阅读层画在原位
  - CMVS：[engine-cmvs-embed.md](engine-cmvs-embed.md) **[权威]** 内嵌读码表：按脚本指令号认正文、名字行、选项，名字行和选项怎么隐藏
  - Majiro：[engine-majiro-embed.md](engine-majiro-embed.md) **[权威]** 内嵌读码表：旧 Majiro 在 proc 操作码的逐字绘制处留白（字形缓存之前）
  - Wolf RPG Editor：[engine-wolf-embed.md](engine-wolf-embed.md) 没校准过的游戏怎么认出文字窗口、藏正文、报位置
  - DDSystem：[engine-ddsystem-embed.md](engine-ddsystem-embed.md) 字只画一次的引擎，正文在进对话框那一步扣下，关隐藏时补回
  - LiveMaker：[engine-livemaker-embed.md](engine-livemaker-embed.md) 按类名找消息组件和字，正文、选项、名牌怎么分
  - DxLib（没有引擎、直接画字的游戏）：[engine-dxlib-embed.md](engine-dxlib-embed.md) 靠「一个字一个字打出来」认正文
  - Light.vn：[engine-lightvn-embed.md](engine-lightvn-embed.md) 每帧重画的 64 位引擎，靠打字过程认正文框，画单字时跳过
  - HorkEye：[engine-horkeye-embed.md](engine-horkeye-embed.md) 正文是每帧重画的字符串对象，不画它就藏住了
  - rUGP（âge）：[engine-rugp-embed.md](engine-rugp-embed.md) 字形早在引擎自己的缓存里，消息框画字时换成空的裁剪框就藏住了
  - MED：[engine-med-embed.md](engine-med-embed.md) 正文是每帧重画的字表，用全透明画就藏住了
  - QLIE：[engine-qlie-embed.md](engine-qlie-embed.md) 正文写在一张图上，不把图贴到画面就藏住了；按程序自带的类名找函数
  - Luca System：[engine-luca-embed.md](engine-luca-embed.md) 64 位，每帧重画的行，消息窗里最后画的那段是正文，跳过不画
  - HuneX GGE：[engine-hunex-embed.md](engine-hunex-embed.md) 64 位，正文在一张单独的页面精灵上，合成时跳过
  - 不分引擎，字只画一次、存成字图反复贴的老游戏：[engine-kept-glyphs-embed.md](engine-kept-glyphs-embed.md) 从画字函数往上找到贴字的那一步，贴完把当前句的点从画布上取下来，字图不碰
  - Silky's（Unicode 剧本）：[engine-silky-embed.md](engine-silky-embed.md) 图片字库、只画一次，正文逐字跳过，关隐藏时补画
  - 认不出引擎、逐字向 GDI 要字形：[engine-gdi-glyph.md](engine-gdi-glyph.md) 从调用者手里找笔的位置，拿字形对画面定偏移
  - NScripter：[engine-nscripter-embed.md](engine-nscripter-embed.md) 逐构建读码表（正文显示例程、选项、回想在哪）
  - CatSystem2：[engine-catsystem2-embed.md](engine-catsystem2-embed.md) **[权威]** 内嵌读码表：逐版本的剧本文字拷贝点、逐字合成点，正文、名字、选项现在各在哪一层
  - AdvHD / WillPlus：[engine-advhd-embed.md](engine-advhd-embed.md) **[权威]** 内嵌读码表：各代的文本入口，AdvHD 1.3 字形缓存之上的整串输入点（静态）；旧版输入诊断见 [re-advhd-input.md](re-advhd-input.md)
  - Siglus：[engine-siglus-embed.md](engine-siglus-embed.md) 内嵌读码表（按 exe 版本：文本入口、角色、写回点、源头隐藏、清页），改 Siglus 钩子或开 Siglus Seed 前读；[engine-siglus-verification.md](engine-siglus-verification.md)（来源见 [third-party-siglus-verification.md](third-party-siglus-verification.md)）
  - RealLive：[engine-reallive-embed.md](engine-reallive-embed.md) 内嵌读码表（按 exe 版本：画字例程、调用方种类、源头隐藏和回报），改 RealLive 钩子前读
  - Nitroplus（system.dll 一代，沙耶の唄 等）：[engine-nitroplus-draw.md](engine-nitroplus-draw.md) 画字例程、调用方角色、源头隐藏正文，改 NitroDraw 钩子前读
  - Nitroplus N2System（装甲悪鬼村正（装甲恶鬼村正）、CHAOS;HEAD（混沌之脑），含竖排）：[engine-n2system.md](engine-n2system.md) 文字块的排版记录、精灵四角换算、合成时隐藏，改 N2Text 钩子前读
  - Artemis：[engine-artemis-embed.md](engine-artemis-embed.md) **[权威]** 内嵌读码表：逐版本的正文、名字、选项读取点和写回点，名字层和选项层怎么隐藏
  - BGI：[engine-bgi-embed.md](engine-bgi-embed.md) **[权威]** 各版本的读码表（正文、名字、选项、回想的读取点和写回点）；[re-bgi-validation-20261122.md](re-bgi-validation-20261122.md)（[来源](third-party-bgi-validation-20261122.md)）
  - Malie：[engine-malie-embed.md](engine-malie-embed.md) 消息窗的画字和显示范围、藏正文并报位置，改 `MalieBody.h` 前读
  - NeXAS：[engine-nexas-embed.md](engine-nexas-embed.md) 文字对象的字段、消息窗当前句、藏正文并报位置，改 `NexasBody.h` 前读
  - YU-RIS：[engine-yuris-embed.md](engine-yuris-embed.md) **[权威]** 各版本的读码表（正文、名字、选项、回想的读取点和写回点）和消息写回
  - Ren'Py：[engine-renpy-embed.md](engine-renpy-embed.md)（内嵌读码表）、[re-renpy-live.md](re-renpy-live.md)、[re-renpy-bounded-pickle.md](re-renpy-bounded-pickle.md)、[re-renpy-compiled-groups.md](re-renpy-compiled-groups.md)、[re-renpy-compiled-root.md](re-renpy-compiled-root.md)、[re-renpy-explicit-track.md](re-renpy-explicit-track.md)、[re-renpy-node-state.md](re-renpy-node-state.md)、[re-renpy-rpc2.md](re-renpy-rpc2.md)
  - RPG Maker：[engine-rpgmaker-embed.md](engine-rpgmaker-embed.md)（MV/MZ 内嵌读码表）、[engine-rgss.md](engine-rgss.md)、[rpgmv-container-private-chain-20261122.md](rpgmv-container-private-chain-20261122.md)、[rpgmv-creatures-singleexe.md](rpgmv-creatures-singleexe.md)（[来源](third-party-rpgmv-container-20261122.md)）
  - AliceSoft：[engine-alicesoft-draw.md](engine-alicesoft-draw.md)（System4 和 System 3.x 的对白位置与隐藏：三种画字方式、控制行、记录），改 `AliceDraw.h` 或给 ランス 系列排错先读
  - Tyrano：[engine-tyrano-embed.md](engine-tyrano-embed.md)（内嵌读码表）、[engine-tyrano/result.md](engine-tyrano/result.md)、[engine-tyrano/sweetdolls-hidden-20261122.md](engine-tyrano/sweetdolls-hidden-20261122.md)
  - Unity：[engine-unity-il2cpp-play.md](engine-unity-il2cpp-play.md)、[re-unity-kemco.md](re-unity-kemco.md)
  - 模拟器（yuzu 系、PPSSPP、Vita3K、PCSX2）：[engine-emulator-embed.md](engine-emulator-embed.md)，逐作品读码表 [engine-emulator-readcodes.md](engine-emulator-readcodes.md)（工具生成，100KB，按标题 ID 查）
  - Artemis：[artemis-lua-input.md](artemis-lua-input.md)
  - MAGES：[re-mages-verification.md](re-mages-verification.md)（[来源](third-party-mages-verification.md)）
  - Softpal：[re-softpal-host-input.md](re-softpal-host-input.md)（[来源](third-party-softpal.md)）
  - Circus：[re-circus-stock-runtime.md](re-circus-stock-runtime.md)（[来源](third-party-circus-stock-runtime.md)）
  - ExHIBIT：[re-exhibit-stockhook.md](re-exhibit-stockhook.md)（[来源](third-party/exhibit-stockhook.md)）
  - AdvHD [re-advhd-input.md](re-advhd-input.md) · CMVS [re-cmvs-input.md](re-cmvs-input.md) · FVP [engine-fvp-body.md](engine-fvp-body.md)、[re-fvp-input.md](re-fvp-input.md) · minori [re-minori-input.md](re-minori-input.md) · Musica [re-musica-basic.md](re-musica-basic.md) · LiveMaker [re-livemaker-reader.md](re-livemaker-reader.md) · NeXAS [nexas-normal-runtime.md](nexas-normal-runtime.md) · 弹丸论破 [engine-danganronpa-runtime.md](engine-danganronpa-runtime.md) · YU-RIS [story-yuris-source-layouts.md](story-yuris-source-layouts.md)
- [re-torch-dispatch-peer.md](re-torch-dispatch-peer.md) 传火接收端接线的同行评审。
- [native-owner-integration.md](native-owner-integration.md) 私有原生源码集成记录。

### 主界面 UI

- [settings-design.md](settings-design.md) **[权威]** 设置页信息架构（分组、页名、旧位置对照）、组件规范和「不许盲操」。改任何设置页前读。
- [library-config-preservation.md](library-config-preservation.md) 游戏库扫描不得覆盖已有配置。改库扫描时读。
- [story-progress-v2.md](story-progress-v2.md)、[story-content-rating.md](story-content-rating.md) 回想后端 v2 与 CG 内容分级。
- [story-pimg.md](story-pimg.md)、[story-pimg-recipes.md](story-pimg-recipes.md) PIMG 图层渲染与存档门控配方。
- [torch-monument.md](torch-monument.md)、[torch-navigation.md](torch-navigation.md) 传火碑 3D 页面与导航。
- [火种回执](../web/seed-receipt.js) · [首位玩家卡片](../web/first-player.js) · [回执校验用例](../validation/seed-receipt-ui.test.cjs)
- [animations.md](animations.md) 桌面界面各场景的动效时长和缓动，官网动效也照它。改过渡动画时读。

### 服务器与官网

- [video-source.md](video-source.md) **[权威]** 视频服务的 HTTP 协议。写自己的视频服务、改 `services/video/video-service.cjs` 时读。
- [ADAPTER-PACKS.md](ADAPTER-PACKS.md) **[权威]** 探针、脱敏结构、适配包的上传规则。动任何上传或 relay 适配相关代码前读。
- [seed-admin-api.md](seed-admin-api.md)、[seed-admin-dashboard.md](seed-admin-dashboard.md) Seed 管理 API 与 relay 仪表盘。
- [enhanced-seed-queue.md](enhanced-seed-queue.md) Seed 审核队列与可信主机。
- [seed-malware-review.md](seed-malware-review.md) 新 Seed 发布的独立恶意检查。
- [seed-usage.md](seed-usage.md) 采用回执上报。
- [ordinary-seed.md](ordinary-seed.md) 校准结果自动共享。
- [novel-relay-proxy.md](novel-relay-proxy.md) 文库网文 relay 代理（方案，待决定）。
- [CODE-SIGNING.md](CODE-SIGNING.md) 代码签名策略（SignPath）。

### 适配与 The Seed

- [diff-layers.md](diff-layers.md) **[权威]** 分层差分与「当前权威接口」。修任何游戏问题前先判断放哪层。
- [auto-profile.md](auto-profile.md) 游戏差分全自动生成的最终模型。
- [cardinal.md](cardinal.md) **[权威]** 阅读层回放打分。
- [cardinal-trusted-runner.md](cardinal-trusted-runner.md)、[cardinal-live-acceptance.md](cardinal-live-acceptance.md)、[cardinal-session-identity.md](cardinal-session-identity.md)、[cardinal-auto-torch.md](cardinal-auto-torch.md) Cardinal 的运行器、实机验收、会话归属、自动接火。
- [cold-test.md](cold-test.md) 闲时冷测试（传火）的总设计。
- [seed-key-bootstrap.md](seed-key-bootstrap.md)、[seed-release-runner.md](seed-release-runner.md)、[torch-revocation-signing.md](torch-revocation-signing.md) 签名密钥、离线发布步骤、吊销签名。
- [runtime-dump-pack.md](runtime-dump-pack.md) 运行时转储冷包约定。
- [owner-tests.md](owner-tests.md)、[owner-private-steam.md](owner-private-steam.md)、[owner-publisher-launch.md](owner-publisher-launch.md) 店主私有测试入口。

### 安装器

- [disc-install.md](disc-install.md)、[runtime-disc-pack/README.md](runtime-disc-pack/README.md) 光盘镜像安装后端与可选包。
- [yui.md](yui.md) Yui 启动诊断。

第三方来源补充随相关引擎列出，许可证登记见 [THIRD-PARTY.md](../THIRD-PARTY.md)。Cardinal 的具体交付记录以 [总设计](cardinal.md) 为准

## 归档

日期取文档最后一次提交。使用当前接口或查询支持范围时，请从右栏进入

| 日期 | 历史记录 | 现行入口 |
|---|---|---|
| 2026-12-18 | [旧版界面截图](https://github.com/ilynthn/MeguLit/tree/2bab884508d1dec41942d4f05a909f1a5cfbbcc3/docs/screenshots) · [历次改动对照](https://github.com/ilynthn/MeguLit/tree/2bab884508d1dec41942d4f05a909f1a5cfbbcc3/docs/images) | [首页展示](../README.md) |
| 2026-11-22 | [火种回执界面接入方案](seed-receipt-ui.md) | [详情页](../web/game-detail.js) · [卡片](../web/first-player.js) |
| 2026-12-17 | [三语更新记录至 1.4.45](release-history.md) | [全部发布](https://github.com/ilynthn/MeguLit/releases) |
| 2026-12-10 | [引擎覆盖普查](engine-coverage.md) | [按作品和发行版查询](../The%20Seed/) |
| 2026-12-13 | [原生绘制缺口](engine-draw-native.md) | [绘制协议](engine-draw-protocol.md) |
| 2026-12-12 | [画字函数矩阵](engine-draw-matrix.md) | [绘制协议](engine-draw-protocol.md) |
| 2026-11-14 | [开源调研](oss-survey.md) | [现用第三方组件](../THIRD-PARTY.md) |
| 2026-11-22 | [1.4.23 强制更新交付](force-update-1.4.23.md) | [当前更新说明](release-notes.md) |
| 2026-11-22 | [旧版回想设计](story-progress.md) | [回想 v2](story-progress-v2.md) |
| 2026-11-22 | [安装器隔离验收准备](installer-owner-test.md) | [当前安装器](../setup/) |
| 2026-11-22 | [运行组件收尾](installer-runtime-finalize.md) | [当前安装器](../setup/) |
| 2026-11-22 | [RPG Maker 隐藏实测](rpgm-hide-proof.md) | [当前接口](engine-rpgmaker-embed.md) |
| 2026-12-01 | [剧本读取原型](megulit-engine.md) | [读取器源码](../engine/) |

### 会话笔记

[按日期查看引擎接入和验证记录](notes/README.md) · [现行分层](diff-layers.md) · [读取器](../services/original-engines/)
