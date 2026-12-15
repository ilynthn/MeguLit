# 本地小说逐句对照夹具

日文取自青空文庫，中文取自维基文库收录的鲁迅、周作人编译的《现代日本小说集》（1923），另用书序模拟中文版插章。保留原段落和原字形，去掉排版标签与日文振假名，测试离线读取

| 文件 | 青空文庫 | 维基文库 |
| --- | --- | --- |
| rashomon | [羅生門](https://www.aozora.gr.jp/cards/000879/card127.html) | [罗生门](https://zh.wikisource.org/wiki/羅生門) |
| hana | [鼻](https://www.aozora.gr.jp/cards/000879/card42.html) | [鼻子](https://zh.wikisource.org/wiki/鼻子) |
| miura | [三浦右衛門の最後](https://www.aozora.gr.jp/cards/000083/card490.html) | [三浦右卫门的最后](https://zh.wikisource.org/wiki/三浦右衛門的最後) |
| chiisaki | [小さき者へ](https://www.aozora.gr.jp/cards/000025/card206.html) | [与幼小者](https://zh.wikisource.org/wiki/與幼小者) |
| osue | [お末の死](https://www.aozora.gr.jp/cards/000025/card49934.html) | [阿末的死](https://zh.wikisource.org/wiki/阿末的死) |
| preface | — | [现代日本小说集](https://zh.wikisource.org/wiki/現代日本小說集) |

每篇的 `ja` 和 `zh` 是两版段落数组。`expected` 的键是日文「段号:句首」，值是中文的 [段号, 起点, 终点)，都从零起算，偏移采用 JavaScript 字符串的 UTF-16 单位。多句合译可共享一个范围，缺少对应时记为 null，包括日期、节号和个别删句

按段落顺序建立对应，同段同句数时以顺序为起点，拆句、合句和对白位置变化处另标范围。核对时先找合译显示位置，再逐字比较整段译文。无显示记为留空，有显示且与标注完全一致记为正确，其余记为错配。留空和正确分开计数，分母固定为 1328 句

这组标注用于检出回归，没有经过独立复核。调序、跨段和意译的边界有判断空间，数字只代表这些文本按上述范围的匹配情况
