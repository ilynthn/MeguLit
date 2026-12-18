<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# 适配热更新

状态（12-19）：引擎 JS（#1629）、m1 签名（#1724）、镜像下发与撤回、设置页停用（#1751）、原生组件（剧本读取程序、钩子 DLL、Unity 插件）和「测试组」频道（#2599）已实现。下文前半是 12-01 的设计，实际接口以后面几节为准

店主 12-01：「下个版本开始 最好能热更新那些不能适配的游戏 这样以后服务客户适配游戏时候 有的时候就一两个游戏 却要重新跑一遍全部才能发 非常慢」

目标：给一两部游戏修好适配后，几分钟内推到所有用户，不用整包发版。软件本体照常按版本发，只有内核改动才要发版。

## 现在已经有的

| 机制 | 能热更新什么 | 不够的地方 |
| --- | --- | --- |
| The Seed 下发（`docs/diff-layers.md`「热更新」） | 每部游戏的差分配置，验签后当场生效，不重启 | 只能改配置键，改不了代码 |
| 适配包（`docs/ADAPTER-PACKS.md`，Ed25519 签名） | 声明式的剧本读取：容器、解密参数、文本语法 | 纯数据，表达不了新引擎的语义识别和原生钩子 |
| 热更新包 `-hot-from-`（`services/hot-update.cjs`） | `web/ services/ core/ setup/ The Seed/` 的文件 | 要跑完整的 Release.ps1；只给「正好是上一个版本」的安装；原生组件不在里面 |

这两天寒蝉、星空列车卡住的都是第三行的空档：改的是引擎 JS、Rust 剧本读取程序、钩子 DLL、Unity 插件，只能整包发版。

## 方案：适配组件包

把「适配用到的代码和原生组件」做成可以单独签名、单独下发的组件包，按引擎分。

### 包里可以放什么

| 种类 | 例子 | 加载方式 |
| --- | --- | --- |
| 引擎 JS | `services/original-engines/<引擎>*.cjs`、`core/profiles/engines/<引擎>.cjs` | 覆盖层：存在且验签通过就优先于安装目录里的同名文件 |
| 剧本读取程序 | `native/megulit-engine.exe` | 覆盖层，按版本号选 |
| 游戏内组件 | `MeguLitHook32/64.dll`、`MeguLitUnityText*.dll`、`MeguLitGpu32/64.dll`、桥程序 | 覆盖层，只在下一次启动游戏时换上，正在运行的游戏不动 |

内核（`core/` 里引擎无关的部分、`services/runtime.cjs`、桌面宿主、阅读层）不进组件包，照旧随版本发。界线按 `docs/architecture.md` 的分层走：引擎层和游戏层能热更，内核不能。

### 格式

```
megulit-adapt-<引擎>-<版本>.zip
  manifest.json   {schema:'megulit.adapt-component', engine, version, minApp, maxApp,
                   files:[{path, sha256, size}], requires:[能力名], notes}
  manifest.sig    Ed25519，签 manifest.json 的规范化字节
  files/…         清单里列出的文件
```

- 公钥用 `services/adapter-pack-keys.json` 那一套（同一组 key、同样的轮换规则），私钥只在店主电脑上，DPAPI 保存
- `minApp` / `maxApp` 限定能装的软件版本；`requires` 写需要的内核能力，内核不认识就整包跳过，所以新包不会弄坏老软件
- 文件路径只允许上表的白名单目录，任何 `..`、绝对路径、HTML 都拒

### 客户端

1. 启动时、开游戏前按引擎问 relay：`GET /api/adapt-component?engine=&app=&have=`，有新版就下载
2. 验签名、逐个对 sha256，任何一项不对整包丢弃并记日志
3. 解到 `data/adapt-components/<引擎>/<版本>/`，写 `state.json` 记当前版本和上一个能用的版本
4. 加载顺序：覆盖层（验签通过、版本在范围内）→ 安装目录。JS 用一个加载器 `requireAdapt(rel)` 统一取；原生组件用路径解析函数统一取，不能各处自己拼路径
5. 回滚：游戏用新组件后连续两次在同一阶段失败（钩子连不上、插件没起来、读取程序崩），自动退回上一个版本，并上报一次
6. 设置里能看到每个引擎当前用的组件版本，能手动退回内置版本

### 发布

`tools/adapt-publish.cjs <引擎>`：从当前分支取该引擎的文件 → 编出原生组件 → 打包 → 本机签名 → 上传 relay。前提：

- 对应 PR 已合进 main（不发没合并的代码）
- 实机门槛照旧（`megulit-game-test` 第 7 节）：用带这个组件包的 app 在自己副本上实开、截图
- 原生组件的包先发「测试组」频道，测试组没问题再转「全部」

## 维护者决定（12-01）

店主：「都可以 测试自愿加入就行 反正单个游戏如果出问题了会自动退回」

1. 同意把引擎 JS 和原生组件纳入热更新，安全靠签名
2. 另开一把专用签名 key（`adapt-component-keys.json` 里的 `c1`），和数据适配包的 k1 分开：会执行的代码和纯数据用不同的 key，一把泄露不会连带另一把。私钥只在店主电脑，DPAPI 保存
3. 测试组按设置开关自愿加入（设置 → 关于 →「抢先收适配更新」，中英日三语），默认不加入；原生组件包先发给加入的人，没问题再转全部
4. 加载器跟下一个正式版本一起发，之后的版本都能收组件包

## 实际实现与设计的出入

- 不走 relay 的 `/api/adapt-component`：签名目录 `adapt-components.json` 和包放在下载镜像（`site/mirror`），客户端在 The Seed 唤醒时同步（`services/adapt-component-feed.cjs`）
- 签名用维护者密钥 `m1`（`services/adapt-component-keys.json`），开发钥 `c1` 已撤销（#1724）。私钥只在签名电脑的 `~/.megulit-keys`
- 原生组件只收每局启动时才取用的文件：`native/megulit-engine.exe`、`runtime/megulithook/MeguLitHook32/64.dll`、`runtime/unity-text/MeguLitUnityText(.IL2CPP).dll`。`MeguLitGpu`、`HookBridge.exe`、`GalWindowBridge.exe` 由常驻进程加载，不按游戏换，不进组件包

## 分步做

1. 加载器和覆盖层（JS + 原生路径统一取），先不联网，本地放包能加载、能回滚，带回放测试
2. relay 接口和发布脚本，签名验签
3. 设置页显示和手动退回（中英日三语）
4. 用这次的寒蝉（07th Unity 5.2 bootstrap）和星空列车（宴 IL2CPP 隐藏）各做一次真实的组件包演练，再正式启用

### 第一步的本地接口

纯 JS 包使用独立的组件公钥表。开发用的 `c1` 只含公钥，正式发布加载器前由维护者替换；`Release.ps1` 发现 `c1` 仍是开发钥就拒绝发版（`tools/adapt-component-release-keys.cjs`）。测试临时生成密钥对。旁置的 `manifest.sig` 是适配包签名对象的 JSON 表示，含 `alg`、`keyId`、`value`，签名覆盖规范化后的完整 manifest。第一项能力名为 `engine-js`

游戏会话保存整包检查通过的 JS 字节。引擎读取器按安装目录的模块布局解析依赖，已签名的依赖使用同一会话的副本。语义读取 worker 接收该会话的快照，缓存指纹含 manifest 的摘要。状态写入 `data/adapt-components/state.json`，拒绝和回滚原因写入本地日志

本阶段签名 Profile 的使用方是阅读层和该局的自检。Unity、RGSS 的启动方式、影子目录和原生组件仍取安装版的启动配置。签名读取器生成的原文索引和派生状态按清单摘要保存在 `cache/adapt-original-text/`，后台游戏库查询使用安装版索引。只有 Profile 的包复用安装版的原文索引。签名读取器在 text-source worker 里读剧本，每次启动游戏最多读一次，读好之前用安装版索引；缓存里没有可用索引（读失败、游戏还没准备好）时下次启动重读。缓存只存读取器从游戏文件推出的字段（runtime、status、alignment 等），导入的原文和补丁、模式等用户字段一律以安装版状态为准

阅读层的 autoPatchLater、japaneseLine、findLocalPairs 和 `services/runtime.cjs` 的历史翻译仍调用安装版 original-text

回滚只统计包里的文件会参与的阶段：语义读取 worker 失败对应 JS 文件和 `native/megulit-engine.exe`，钩子停止重连对应 `runtime/megulithook/` 文件，Unity 插件首次回应前游戏异常退出对应 `runtime/unity-text/` 文件。包里没有对应文件时，这一阶段的失败来自游戏或运行环境，不会撤回包。会话里出现第一句真台词后，钩子再放弃不算连接失败，关游戏时记成功。没有计入的阶段结果和没有结果的一局一样，会打断连续计数，单纯等待窗口超时不计作插件启动失败

### 原生组件（12-19）

带原生文件的包必须在 `requires` 里声明 `native-components`。不认识这个能力的旧客户端在下载解包、读清单时都会整包跳过，继续用安装版，不会出现一半新、一半旧。发布脚本强制原生包和测试组包的 `minApp` 不低于 `nativeMinApp`（`services/adapt-component-format.cjs`，1.4.47），更早的版本收不到

`data/` 始终对桌面用户可写，安装目录在「以后不再询问」后只有管理员能改（`services/elevation.cjs`），而 MeguLit 默认以管理员身份运行，会把这些文件加载进游戏。所以原生包要过的检查都不看 `data/`：

- **签名目录**：下发同步时把验过签名的最新目录存到安装目录下的 `adapt-native/catalog.json`，只接受更新的修订号。启动游戏时，撤回、测试组标记都按这份判断；原生包必须在这份目录里、没被撤回、版本范围和作品对得上，否则整包跳过。`data/adapt-components/state.json` 被改或被清空，撤回的包也回不来。纯 JS 的本地签名包不在目录里也照旧能用，目录里撤回的照样拦
- **落盘**：验过签名和散列的字节在内存里直接写到 `adapt-native/<引擎>/<all 或 VNDB 号>/<版本>-<清单摘要前 16 位>/<原路径>`，继承安装目录的权限。沿途每一级目录都检查不是 junction 或链接。已有副本散列不对就用验过的字节重写；写不进去（权限、占用、被文件挡住）整包跳过，记入 `logs/adapt-components.log`。换版本时只删同一引擎、同一范围（通用或同一部作品）下的旧目录，正在运行的游戏用着的目录不删。撤回的版本在下次同步时连副本一起删
- **钩子**：包里有钩子 DLL 时，清单的 `host.sha256` 必须等于安装的 `runtime/megulithook/MeguLitHost64.dll`，对不上整包跳过（`HOST_ABI`）。安装的 `LunaTmpFontLoader.dll` 一起复制到钩子旁边，MeguLitHook 从自己所在目录加载它（Unity Mono 的 TMP 字体）

每种文件只有一个取用方，拿不到就用安装版：

| 文件 | 取用方 |
| --- | --- |
| `native/megulit-engine.exe` | `services/original-engines/rust-reader.cjs` 用本局快照编译时取包里的程序；后台游戏库查询仍用安装版。只带钩子或插件的包不重编读取器 |
| `runtime/megulithook/MeguLitHook32/64.dll` | `core/hook-native.cjs` 启动 HookBridge 时按进程名找到本局会话，设 `MEGULIT_ADAPT_HOOK`（目录）和 `MEGULIT_ADAPT_HOOK_SHA256`（钩子和字体加载器的散列）。HookBridge `AdaptHook` 再查一遍：文件规范化后在 `<安装目录>\adapt-native\` 下，沿途没有 junction 或链接，以禁止写入和删除的方式打开、核对散列，句柄保持到 HookBridge 退出；只替换统一运行库 `megulithook` 里同位数的 DLL，专用旧目录照旧。注入成功后发 `hookAdaptComponent` |
| `runtime/unity-text/MeguLitUnityText(.IL2CPP).dll` | `core/text-paths-unity.cjs` 建影子目录时复制包里的插件，BepInEx、Doorstop 仍取安装的 unity-text 包 |

两个同名进程同时由 MeguLit 启动时，钩子不用任何一方的包

回滚只算这一局真正用上了包里文件的失败：HookBridge 报了 `hookAdaptComponent` 之后的钩子连接失败，复制了包里插件之后的插件启动失败，以及读取 worker 崩溃（JS 和剧本读取程序）

Unity 插件复制进 `data/unity-shadow/` 下的影子目录再由游戏加载，这一份和安装版插件一样，复制后普通用户能改。这是 Unity 影子目录原有的弱点，不是组件包带来的，见 #2601

### 测试组

设置 → 在线里的「抢先收适配更新」（中英日三语），记在 `data/adapt-components/state.json` 的 `$channel`，默认不加入。目录条目带 `"channel":"test"` 的版本只下载、只加载给加入的人；退出后已下载的测试版本在下一局就停用。发布脚本给原生包默认标测试组，`node tools/adapt-publish.cjs promote <引擎> <版本>` 去掉标记发给全部

### 发布原生组件

`node tools/adapt-publish.cjs publish <spec.json>`，`files` 里写原生文件的安装路径，再加 `"nativeFrom":"<装好 main 构建的 MeguLit 副本目录>"`。JS 照旧从 GitHub main 取，原生文件和用来核对的 `MeguLitHost64.dll` 从 `nativeFrom` 按相同路径取，脚本自动加上 `native-components` 和 `host`。第一次运行只列出每个文件的大小、sha256 和来源，给出确认码；维护者核对这些文件就是 main 那次构建的产物后，带 `--confirm <确认码>` 再运行才签名上传。维护者在签名电脑上把 main 的构建装进一个副本，用这个副本实开验收，再拿它当 `nativeFrom`；本仓库的代理不上传、不部署
