# 自造词汇卡组

学习页推荐卡组里「MeguLit」做的几副，用公开许可的词表和词典拼成，不含任何考试的真题或教材内容，和考试主办方没有关系。整副以 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 发布。

| 卡组 | 词从哪来 | 版本 |
|---|---|---|
| 托业常用词 / TOEIC頻出単語 | TSL 1.2 全部，加 NGSL 1.2 第 1001 位以后的基础词 | 中文释义、日文释义 |
| 英语学术词汇 / 英語の学術語彙 | NAWL 1.2 全部 | 中文释义、日文释义 |

## 卡片上的每一项从哪来

| 内容 | 来源 | 许可 |
|---|---|---|
| 单词、次序、词形、英文解释；NAWL 的词性和日文 | [NGSL / TSL / NAWL 1.2](https://www.newgeneralservicelist.com/)（Browne、Culligan、Phillips） | CC BY-SA 4.0 |
| 音标 | CMUdict，美式 | BSD 式许可 |
| 中文释义 | 英文维基词典和中文维基词典、Chinese Open Wordnet、CC-CEDICT | CC BY-SA 4.0、WordNet 式许可、CC BY-SA 4.0 |
| 日文释义 | EJDict-hand；它没有的词用 JMdict | CC0、CC BY-SA 4.0 |
| 例句和译文 | Tatoeba，每张卡写明两句的编号和作者 | CC BY 2.0 FR |
| 单词发音（约六成的词有） | Piper 语音 en_US-ljspeech-high 合成，按卡片上的音标读 | 语音模型 MIT，训练录音为公有领域 |

释义都是词典原文，程序只挑词性和义项、排先后（[word-deck-meanings.cjs](../tools/word-deck-meanings.cjs)）。词典里查不到的词不收进那一版；译文里用不上卡片释义的句子不当例句，没有合适的就不放。挑错了改规则，不逐条改。

## 重新生成

1. 照 [word-deck-sources.json](../tools/word-deck-sources.json) 下载来源，文件名用表里的键；`user_languages.csv` 从它的压缩包里解出来。Tatoeba 和 CC-CEDICT 的导出会更新，换了新的要一并改大小和 SHA-256。
2. `node tools/build-word-decks.cjs <来源> <输出>`：写出 `words.json` 和没有发音的卡组。需要 `bzip2`。
3. `python tools/word-deck-audio.py <输出>/words.json <en_US-ljspeech-high.onnx> <识别模型文件夹> <发音文件夹>`：边合成边核对，写出过关的发音和一份记录 `checked.jsonl`，中断了再跑会接着做。需要 `onnxruntime`、`numpy`、`ffmpeg` 和 [wav2vec2-lv-60-espeak-cv-ft](https://huggingface.co/onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX)（Apache 2.0，只用来核对，不分发）。合成每次略有不同，重新生成的卡组和发布的那份文件不会逐字节一样。
4. `node tools/build-word-decks.cjs <来源> <输出> <发音文件夹>`：写出带发音的卡组，并打印每副的大小和 SHA-256。

卡组文件不进仓库。先把词数、大小和 SHA-256 填进 [recommended-decks.json](../services/recommended-decks.json)，地址写「待上传」，这时列表里看不到它；传上去以后换成真实地址才会出现。

## 发音怎么核对

合成出来的发音有的会念错，所以每一条都让音素识别模型听一遍，它不知道是哪个词。过关要同时满足两条：

- 在这几副卡组的全部读音里，听到的和这个词最接近。
- 没有哪个音明显是别的音，最多一个音听成相近的（比如 /ə/ 和 /ɪ/）。

没过的换语速、起伏或者放进句子里重念，最多八次，还不过就不带发音，卡片上只有音标。

这条线是拿两组对照定的：

| 对照 | 条数 | 过关 |
|---|---|---|
| 真人美音录音（维基词典收录，只在本机核对） | 273 | 75% |
| 故意换掉一个音再合成 | 200 | 8% |

真人录音也有四分之一过不了，说明标准偏严，没有发音的词里有一部分其实念对了。反过来，核对也不能保证每一条都对。重音的位置它听不出来，没有核对。

1.0.0 版的 3753 个读音里有 2172 个过关（58%）：

| 卡组 | 词数 | 有例句 | 有发音 |
|---|---|---|---|
| 托业常用词 | 2989 | 1982 | 1753（59%） |
| TOEIC頻出単語 | 3040 | 2049 | 1781（59%） |
| 英语学术词汇 | 913 | 319 | 501（55%） |
| 英語の学術語彙 | 956 | 395 | 524（55%） |

## 没有采用的词表

| 词表 | 原因 |
|---|---|
| AWL（Coxhead） | 没有写明可以再分发的许可 |
| Kelly | 瑞典语一份是 CC BY-SA，英语一份据说限非商用，其余几种没查到许可 |
| TOCFL 词表 | 页面写「All rights reserved」，没有开放许可 |
| FrequencyWords | CC BY-SA 4.0，可以用；只有词频，没有考试范围，这次没用到 |
