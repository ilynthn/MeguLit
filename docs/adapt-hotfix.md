<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# 适配热更新（草案，待维护者拍板）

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

## 要维护者拍板的事

1. 同不同意把引擎 JS 和原生组件纳入热更新（会执行的代码，安全上靠签名）
2. 签名沿用 `adapter-pack-keys.json` 的 k1，还是另开一把专用的 key
3. 测试组频道怎么分人（QQ 群里的测试员？按设置开关自愿加入？）
4. 第一个带加载器的版本号（之后的版本才能收组件包）

## 分步做

1. 加载器和覆盖层（JS + 原生路径统一取），先不联网，本地放包能加载、能回滚，带回放测试
2. relay 接口和发布脚本，签名验签
3. 设置页显示和手动退回（中英日三语）
4. 用这次的寒蝉（07th Unity 5.2 bootstrap）和星空列车（宴 IL2CPP 隐藏）各做一次真实的组件包演练，再正式启用

未验证：以上全是设计，没有写代码。
