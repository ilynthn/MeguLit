# LiveMaker 有界离线解析核心

解析核心只负责 VF、LSB103–117 和 TpWord100–105（2026-12-31 起，此前只有 LSB117 和 TpWord102/105），livemaker-reader.cjs 负责主读取链的发现、全组校验和来源指纹，不改变 hook、seed 或 pack。用户 #729 只有脱敏 save.dat 摘要，缺 exe/footer/LSB 原始证据，本候选不能宣称该作已经适配

## 来源与版本

格式依据 [pylivemaker ceeb12911c571fe6da77107bb0eaf7eb29594612](https://github.com/pmrowla/pylivemaker/tree/ceeb12911c571fe6da77107bb0eaf7eb29594612)，作者 Peter Rowlands 与 tinfoil，GPL-3.0-or-later。主源 archive.py 的 VF/offset/CRC、lsb/command.py 的 TextIns 命令、lsb/core.py 的表达式与 lsb/novel.py 的 TpWord 布局用于本次移植

validation/fixtures/livemaker 只包含上游公开 tests/data 的两个微型归档和两个教程 LSB，逐文件 URL 来源、SHA256 和长度在 manifest.json，许可全文保存在 COPYING。test.exe 是70 bytes 的 MZ+归档测试容器，不是真实游戏 PE，从不执行。没有复制或读取用户存档 save.dat

## 显式 API

```js
const LiveMaker = require('../services/original-engines/livemaker.cjs');
const a = LiveMaker.archive(fileOrBuffer);
try {
  for (const e of a.entries.filter(e => /\.lsb$/i.test(e.name))) {
    const result = LiveMaker.parse(e.read());
    // result contains static file-order text, not the game's current displayed text
  }
} finally {
  a.close();
}
```

archive 的文件形式只打开明确提供的单个文件，有限位置读，保留同一 fd；fstat 元数据变化则拒绝继续读取。调用方必须 finally close。Buffer 形式同样有界，调用方不得把可变 Buffer 当原子快照。文件元数据复核也不是对并发原地 ABA 改写的绝对证明，CRC 仅为格式校验，不是安全身份

默认最大单文件2GiB、索引1MiB、4096 entries、单名称1024 bytes、单条压缩8MiB、解压16MiB，整个 archive 实例累计读取64MiB、返回解压64MiB。重复 read 计入累计预算，失败解压占用其输出配额；传入 limits 只能收紧这些值。解压使用 maxOutputLength 并要求消费完整压缩条目，拒绝 zlib 尾部多余数据。它们是同步计算/字节上限，不声称任意 OS 文件 I/O 都有墙钟超时

支持 VF100/101/102 目录、单文件或 MZ 尾部 archiveOffset+lv 附加包、NONE/ZLIB 与原始压缩字节 CRC32。LiveMaker 3 Pro 打乱过的条目（压缩方式 2、3）按 pylivemaker scramble.py 用条目自带的种子还原，方式 3 再解 zlib；带 encrypt 标志的条目 CRC 算在解开后的内容上（archive.py），对不上就拒绝。跨卷高偏移明确返回 unsupported。未知版本、ZIP/其它 magic、坏 footer、重叠/逆序/越界 offset、路径穿越/绝对路径/保留设备名/大小写重复、非法 CP932、校验失败都抛出带 LIVEMAKER_ 前缀 code 的错误，不落盘解包

索引里读不了的条目，其 read 必须拒绝，调用方不能把这些条目省略后声称全游戏完整读取。文字不是 CP932 的剧本按 GBK 再读一遍，常用汉字够多就报 LIVEMAKER_CHINESE_ONLY（汉化版，日文原文已被换掉），探针归到 chinese-build；其它编码仍报 INVALID_CP932。dat 可以没有末尾 footer，上游 test.dat 的完整 payload 恰在62 bytes结束，最后6 bytes 为可省略的 lv footer；测试明确保留这一合法前缀

## 严格脚本范围

parse 接受 LSB103–117（LiveMaker 2 和 3），参数表大小从文件读，各版本多出的命令字段按 pylivemaker lsb/command.py 处理；版本外的报 UNSUPPORTED_LSB_VERSION 并带上版本号，探针的说明写出是哪个文件、缺什么。validation/fixtures/livemaker-versions 是 pylivemaker 自己的写入器按旧版本写出的样本（不是游戏）；逐条消费实际命令头和相应参数，最后必须刚好到文件末尾。支持 TextIns、条件与跳转、组件属性、转场和部分循环命令，按参数表置位数消费组件表达式；未知命令立即拒绝整段，不返回前面已经提取的半份 lines。表达式只验证已知序列化布局，不执行代码、函数、变量或外部脚本

TextIns 按声明长度解析 TpWord100–105，并验证其后的表达式（LSB106 及更早少一个 StopEvent）。各版均支持 char、div、return、indent/undent、event、变量、只进回想的变量（类型 10）和行内图片；变量 glyph 保留变量名并切断文本，不执行表达式；只进回想的变量不显示在当前句里，不切断。条目数按剧本剩下的字节限制，一个剧本累计最多 1048576 个 glyph。其它未知 glyph 拒绝。CP932 字符逐 glyph 解码，校验 decorator/link/condition 索引，保留 decorator/ruby/condition/link/event 元数据。LINE 保持块内换行，PAGE/PAUSE/CLEAR 和已知结构边界结束文本块；末尾有效文字也会 flush，避免上游 no-final-break 的丢尾现象

结果为静态文件顺序文本与 command/line/glyph provenance。它不计算路径条件、动态变量、当前 display、页面坐标、角色或翻译配对，不保证所有条件分支会在一次游戏中显示。只有 TextIns 自身的 mute 标记会排除该段输出，不模拟控制流或父层 mute。姓名事件仅保留为 nameLabel，不作原生角色识别承诺；图片菜单和动态菜单尚未支持

## 验证与接线门槛

运行 `node --test validation/livemaker.test.cjs`，只进行本模块和官方微型 fixture 的纯 Node 测试。含真实完整教程的11条命令→6段 CSV oracle、主脚本20条命令→0正文、所有脚本前缀截断、未知末命令不返回先前正文、未知 glyph/版本、路径/索引、校验、解压 bomb/累计预算、句尾与姓名受控单位、显式文件 fd 清理与变化检查；所有合成单位明确不是健康实机

registry 与 scenes 已接入根目录散装 LSB、VF 数据包及带 lv 尾标的 MZ 附加包。按文件名顺序、包内目录顺序提供静态文本，累计脚本上限 64 MiB、4096 项。遇到重名、分卷、不支持的命令或加密脚本即拒绝整组，探针保留 LIVEMAKER_ 原因码。未知补丁优先级，不接外部覆盖。教程夹具和合成包已验证，另有 VF102 整包离线验证，109 份 LSB 均通过解析。游戏运行及 #729 未验证。每个场景的 read() 提供完整解包字节，parse 在 commands 中记录原命令的 [at,end) 范围，供语义层按需读取
