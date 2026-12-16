# 学习词典的离线构建与验收

学习语言由启动选项提供。日语继续使用原来的分词器、词库和用户设置。其他语言的主词典、阅读层、读音和制卡共用 [StudyLearning](../services/study-learning.cjs)。英语、韩语和中文各自提供词形与读音分析。其他语种仍可使用按语言导入的 Yomitan 条目，不能由游戏语言清单推断这些语种已有内置词典或本机语音。

## 从固定输入构建

在安装了带 SQLite 的 Node.js 和支持 xz 的 tar 的构建环境里操作。所有命令从仓库根目录运行。示例中的 sources 和 pack 是仓库外的临时目录，pack 指新建的测试程序根目录。

1. 按 [来源清单](../tools/study-dictionary-sources.json) 的键名准备 11 个输入文件，包含许可原文。清单记录发布者、文件大小和 SHA-256。Wiktionary 的英文整份提取文件超过 3 GB，只在构建机上按行读取。上游滚动更新时旧清单会拒绝新文件。更新批次需重新核实许可、校验和、词条格式和释义质量，不能关掉校验。
2. 运行下列 PowerShell 命令。构建器先核对全部输入，再在相邻的随机临时目录里写索引，完整性和内容检查通过后才改名。输出目录已存在时直接拒绝。
3. 保留生成的 study.sqlite、sources.json、NOTICES.txt 三个文件。只能随附整套来源及许可分发，不能把来源包、生成文件或用户词典提交到仓库。日语词典和用户词典目录不参与替换。

~~~powershell
node tools/build-study-dictionaries.cjs ../sources ../pack/runtime/dictionaries/study
$env:MEGULIT_STUDY_TEST_PACK = (Resolve-Path ../pack).Path
node --test validation/study-dictionary-build.test.cjs validation/study-learning.test.cjs
~~~

程序只读打开 runtime/dictionaries/study/study.sqlite。未安装或版本不匹配时仍可读取用户词典，不会下载资源或把词句交给新的网络服务。测试根目录需与实际用户数据完全隔离。

## 数据和限制

- 英语用 Open English Wordnet 的词形和义项。中文释义来自有相同跨语义项编号的 Chinese Open Wordnet 词、中文维基词典的英语词条和英文维基词典中带普通话译词的义项。没有可靠中文对应词时保留英文释义。CMUdict 的美式读音转换为音标，句中词形与原形分别查询。
- 韩语保留韩国国立国语院《韩国语基础词典》的词类、等级、活用、读音及所选语言的释义。辞典收录的活用优先，其他形式按词尾和缩约规则提出候选并回查词头。未单列的读音按连音、音节末辅音及同化规则推导。语境歧义和专名仍可能需要手动选择。
- 中文按完整词条取 CC-CEDICT 的拼音、简体、繁体及释义。保留原句中的字形，声调数字转为调号。多音字的候选由当前词条决定。
- 词典来源、署名、版本及衍生数据许可见 [THIRD-PARTY.md](../THIRD-PARTY.md)。各来源独立保留归属，词库不包含语音文件。朗读只调用用户已安装的本机语言语音。缺少对应语音时返回提示，不会改用另一种语言发音。
- Yomitan 导入按用户指定语言或词典声明的来源语言归类。旧的未标注词典保留日语归属。用户词库不随离线包分发。
