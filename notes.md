修复

- 部分电脑上 MeguLit 打不开首页、提示「WebView2 · 0x800700AA」：网页组件的数据目录现在按实际使用的 Windows 账户授权，更新或重新提权后也不会再被锁住；解压版同样适用
- 游戏解包缓存（cache/garbro）不再无限增长：超过 2 GB 时自动清理最久没玩的游戏，正在玩的不受影响
- 阅读层「文字换行宽度」重新生效，译文不再越过阅读框压到游戏菜单上；「中文紧随日文」和「日文原文只占一行」可以同时开
- ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）的译文宽度保持不变

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复

---

Fixes

- MeguLit could fail to open its home page with "WebView2 · 0x800700AA" on some PCs: browser data folders are now granted to the Windows account that actually uses them and stay writable after updates or re-elevation, including for the zip version
- The game unpack cache (cache/garbro) no longer grows forever: above 2 GB the least recently played games are cleaned up, never the one you are playing
- The reading layer's wrap width works again and translations no longer spill past the reading box onto game menus; "Chinese follows Japanese" and "Japanese on one line" now work together
- Piofiore no Banshou -Ricordo- keeps its translation width

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it
