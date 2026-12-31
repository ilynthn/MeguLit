# 学习词典：下载、构建与验收

学习语言由启动选项提供。日语继续使用原来的分词器、词库和用户设置。其他语言的主词典、阅读层、读音和制卡共用 [StudyLearning](../services/study-learning.cjs)。英语、韩语和中文各自提供词形与读音分析。其他语种仍可使用按语言导入的 Yomitan 条目，不能由游戏语言清单推断这些语种已有内置词典或本机语音。

## 用户怎么得到词典

英语、韩语、中文各是一个运行组件：`setup/runtime.json` 的 `study-en`、`study-ko`、`study-zh`，装在 `runtime/dictionaries/study/<en|ko|zh>/`，里面是 `study.sqlite`、`sources.json`、`NOTICES.txt`、`pack.json`。下载、镜像、续传、校验和换文件都走 `core/runtime-packs.cjs`，和别的组件一样。它们不出现在「运行组件」列表里，用户点了才下。

- **签名**：清单里每一条带维护者签名（Ed25519，公钥在 `services/adapt-component-keys.json`），签的是编号、版本、大小、SHA-256、安装位置和文件名，不签下载地址。签名不对就不下载；下完再核对 SHA-256。没签名的条目状态是 `unavailable`，界面不提供下载。
- **换文件**：先核对新文件，再关掉正在读的旧文件，换好为止。中途失败时旧的还在，照样能查。下完不用重启。
- 只在本机放一个 `runtime/dictionaries/study/study.sqlite`（几门语言合在一起）也能读，给测试和开发用。

### 状态接口

服务动作 `study_dict_status`、`study_dict_download`、`study_dict_cancel`、`study_dict_remove`，后三个带 `studyLanguage`（`en`、`en-US`、`zh-Hant` 都行）。阅读层用 `v4Request('studyDict', {op:'status'|'download'|'cancel'|'remove', studyLanguage})`。四个都马上返回同一种结果：

~~~json
{"dictionaries":[{"language":"en","state":"downloading","ready":false,"size":0,"unpacked":0,"version":"","update":false,
  "stage":"download","received":0,"total":0,"percent":0,"reason":""}]}
~~~

- `state`：`missing` 没装，`downloading` 下载中，`installed` 已装，`failed` 没成，`unavailable` 这个版本没有提供。
- `ready`：现在能不能查。更新已装的词典时，`downloading` 期间它仍是 `true`。
- `stage`：`queued` 排队，`download` 下载，`unpack` 解压；不在下载时是空的。`received`、`total` 是字节，`percent` 是整数。
- `reason`：`network`、`damaged`（文件坏了）、`signature`、`disk`、`write`（写不进去）。更新失败但旧的还能用时，`state` 是 `installed`，`reason` 有值。
- 下载时每半秒问一次状态就行。查词结果里有 `dictionaryMissing:true`，说明是这门语言的词典没装，不是词典里没有这个词。

现成的下载入口是 `web/reader/modules/study-dictionary.js` 的 `window.__megulitStudyDictionary.mount(host, {request, language, locale, onState, onReady})`，点词卡片和词典页都用它。用阅读层查词卡的页面（小说、漫画、影视）不用另外接。

## 从固定输入构建

词典在云端编：cloud-lab 仓库的「学习词典」工作流下载 11 个输入、核对清单、编译、跑下面两个测试，把三个 zip 和 `packs.json` 存成 artifact。英文维基词典的源文件超过 3 GB，不要下到自己的电脑。CC-CEDICT 和中文维基词典的提取文件隔几天就变，这两个文件只用工作流留存的那一份，不用脚本下载；要更新时由人手动下载。

要在别处编，需要带 SQLite 的 Node.js 和支持 xz 的 tar。所有命令从仓库根目录运行。示例中的 sources 和 pack 是仓库外的临时目录，pack 指新建的测试程序根目录。

1. 按 [来源清单](../tools/study-dictionary-sources.json) 的键名准备 11 个输入文件，包含许可原文。清单记录发布者、文件大小和 SHA-256。Wiktionary 的英文整份提取文件超过 3 GB，只在构建机上按行读取。上游滚动更新时旧清单会拒绝新文件。更新批次需重新核实许可、校验和、词条格式和释义质量，不能关掉校验。
2. 运行下列 PowerShell 命令。构建器先核对全部输入，再在相邻的随机临时目录里逐门语言写索引，完整性和内容检查通过后才改名。输出目录已存在时直接拒绝。
3. 每个包只含自己的词条、来源和许可。来源包、生成文件和用户词典不提交到仓库。日语词典和用户词典目录不参与替换。

~~~powershell
node tools/build-study-dictionaries.cjs ../sources ../pack/runtime/dictionaries/study
$env:MEGULIT_STUDY_TEST_PACK = (Resolve-Path ../pack).Path
node --test validation/study-dictionary-build.test.cjs validation/study-learning.test.cjs
~~~

测试根目录需与实际用户数据完全隔离。

## 发布一版

1. 在云端跑「学习词典」工作流，取回 artifact `study-dictionaries`。
2. `node tools/study-dictionary-pack.cjs entries <artifact 目录>` 核对 zip 并写进 `setup/runtime.json`。
3. 维护者在签名电脑上把 `MEGULIT_COMPONENT_KEY` 指向 m1 私钥文件，运行 `node tools/study-dictionary-pack.cjs sign`。签名只改 `setup/runtime.json`，zip 不变。`check` 可以随时核对。
4. 把三个 zip 传到 GitHub release `study-dictionaries-v<版本>` 和镜像的 `files/study-dictionaries-v<版本>/`，镜像 Worker 要先部署新的文件名规则。这一步和合并签好名的清单一起做。

词典格式改了就把 `core/study-dictionary.cjs` 的 `version` 加 1，旧包会被当成没装。只换数据时加 `pack.json` 的版本号，用户在设置里会看到「更新」。

## 数据和限制

- 英语用 Open English Wordnet 的词形和义项。中文释义来自有相同跨语义项编号的 Chinese Open Wordnet 词、中文维基词典的英语词条和英文维基词典中带普通话译词的义项。没有可靠中文对应词时保留英文释义。CMUdict 的美式读音转换为音标，句中词形与原形分别查询。
- 英语常用词另有一张 MeguLit 自己写的释义表，中文和日文界面先显示它，英文界面不显示。`tools/study-common-en.jsonl` 每行一个词：`{"w":"live","s":[{"p":"v","zh":"住；活着","ja":"住む","ipa":"lɪv"}]}`，`p` 是词性（n v a r prep pron conj det num intj aux particle phrase），`ipa` 只在同一个词有两种读音时写。`tools/study-common-en-forms.jsonl` 写不规则变化：`{"f":"went","w":"go"}`。专有名词按平时的大小写写（Monday、China），查的时候不分大小写。粗口照实标「粗俗」「卑語」，有普通义的词先写普通义。词性按句子判断，判断不出就按表里的先后。原来的义项排在后面，中文意思重复的不再出现。表里写错时构建会停下来并报出行号。
- 英语和韩语包里的中文释义在编译时统一转成简体（OpenCC）。中文界面先列有中文的义项，一个词完全没有中文时才先出英文。中文词典的繁简两种写法照原样保留。
- 韩语保留韩国国立国语院《韩国语基础词典》的词类、等级、活用、读音及所选语言的释义。辞典收录的活用优先，其他形式按词尾和缩约规则提出候选并回查词头。未单列的读音按连音、音节末辅音及同化规则推导。语境歧义和专名仍可能需要手动选择。
- 中文按完整词条取 CC-CEDICT 的拼音、简体、繁体及释义。保留原句中的字形，声调数字转为调号。多音字单独查时先出常用读音（行 xíng、得 de、着 zhe），在词里按整词的读音。
- 词典来源、署名、版本及衍生数据许可见 [THIRD-PARTY.md](../THIRD-PARTY.md)。各来源独立保留归属，词库不包含语音文件。朗读只调用用户已安装的本机语言语音。缺少对应语音时返回提示，不会改用另一种语言发音。
- Yomitan 导入按用户指定语言或词典声明的来源语言归类。旧的未标注词典保留日语归属。用户词库不随离线包分发。
