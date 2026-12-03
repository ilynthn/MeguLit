书架（原「文库」）

- 「文库」改名「书架」，漫画和小说都在这里
- 新增分类筛选：先分小说 / 漫画，再按轻小说、文学、少年、青年等细分，以及类型、题材、连载状态多选，每项显示本数；分类资料来自 AniList、Bangumi 和国立国会图书馆，存在本地，离线也能筛
- 详情页重新排版，按钮和游戏详情页统一；漫画显示作画、卷数、连载杂志，小说显示书系、插画；本机路径缩成一行小字，点一下即可复制
- 封面不再配到漫画改编版或空白扫描页；PDF 漫画显示正确的作者和书名；3D 书架居中，不再被工具栏挡住

点读

- 书架、漫画、日报的点读框换成和 Alt+T 完全相同的那一张：读音、释义、发音、查词面板、生词本、Anki、上下文解释、拖选翻译都一样；原来的黑金卡片去掉
- 书架和漫画右下角新增同款胶囊，点开就是 Alt+T 的设置面板，可以调整点读框内容和翻译
- 漫画点哪个字查哪个词，可以跨列拖选一段做选区翻译
- 漫画识字改用漫画专用的开源模型（comic-text-detector + manga-ocr），竖排多列、横排对白都按正确顺序成句；识别模型按需下载，体积从 606 MB 降到 278 MB，不再需要 PyTorch
- 漫画阅读页底部的缩略图条不再一直盖住页面，指针离开会自动收起

游戏

- ひぐらしのなく頃に奉（寒蝉鸣泣之时 奉）：原版 NVL 按住 Ctrl 快进后，阅读层不再显示整页脚本数据和后文；整页文字不再被误认为选项
- 自定义翻译提示词保存后可以再次修改
- 启动时扫描大游戏库不再让程序卡住二十多秒；「游戏内功能未就绪」提示不再盖住首页和书架，只在游戏相关页面出现，可以收起
- 首页 QQ 群卡片移开时有收起动画，尺寸跟随窗口缩放

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复

---

Bookshelf (formerly "Library")

- "Library" is now "Bookshelf", home to both manga and novels
- New category filters: novels / manga first, then light novel, literature, shonen, seinen and more, plus genre, theme and publication status, multi-select with counts; categories come from AniList, Bangumi and the National Diet Library and are stored locally, so filtering works offline
- Redesigned detail page with buttons matching the game detail page; manga show artist, volumes and magazine, novels show imprint and illustrator; the local path is a small line you can click to copy
- Covers no longer come from manga adaptations or blank scans; PDF manga show the right author and title; the 3D shelf is centred and no longer hidden behind the toolbar

Look-up

- The look-up card in the bookshelf, manga reader and daily news is now the same card as Alt+T: readings, meanings, audio, dictionary panel, word list, Anki, context explanation and selection translation all work the same; the old black-and-gold card is gone
- The bookshelf and manga reader get the same capsule in the bottom-right corner, opening the Alt+T settings panel for the look-up card and translation
- In manga, tap a character to look up its word, or drag across columns to translate a selection
- Manga text recognition now uses open-source manga models (comic-text-detector + manga-ocr), reading vertical multi-column and horizontal speech bubbles in the right order; the model is downloaded on demand, down from 606 MB to 278 MB, without PyTorch
- The thumbnail strip at the bottom of the manga reader no longer covers the page and hides when the pointer leaves

Games

- ひぐらしのなく頃に奉 (Higurashi When They Cry Hou): after holding Ctrl to skip in the original NVL mode, the reader no longer shows raw script data and later lines, and a full page is no longer mistaken for choices
- A saved custom translation prompt can be edited again
- Scanning a large game library at start-up no longer freezes the app for twenty seconds; the "in-game features not ready" notice no longer covers the home page and bookshelf, only appears on game pages and can be dismissed
- The QQ group card on the home page collapses smoothly and scales with the window

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it
