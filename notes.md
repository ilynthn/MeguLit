输入隔离

- 指针停在点读框、胶囊、Alt+T 菜单、对话记录等阅读层界面上时，滚轮、点击和按键不再推进游戏：ひぐらしのなく頃に奉（寒蝉鸣泣之时 奉）等 Unity 游戏和 KiriKiri 2 游戏都已覆盖，长词条在卡片里滚到底也不会翻到下一句

书架

- 没有封面的书改用程序绘制的布面精装封面；『吾輩は猫である』『銀河鉄道の夜』恢复了青空文库底本的出版社书影
- 筛选计数和实际书目一致，小说也补上了类型标签
- 漫画点读框不再盖住正在查的对白，从对白框外起拖也能选中整句，连续滚动时拖选不再带动页面
- 胶囊会自动避开页面上的按钮；设置面板第一次打开就有内容
- 选区翻译使用设置里选定的翻译引擎，失败时会写明改用了哪个引擎及原因
- 第一次查词朗读不再需要等语音引擎冷启动
- 漫画识字组件升级时复用已下载的文件，只补下新增部分并显示下载进度
- 修复点读卡把名词标成动词变形（例如「神様」被标为使役形）

日报

- 正文不再被注音撑出空格，没有配图的新闻使用文字默认图

其他

- 首次启动的开发提示随版本附带最新更新说明，离线也能看到

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复

---

Input isolation

- With the pointer over the look-up card, capsule, Alt+T menu, backlog or other reader panels, the wheel, clicks and keys no longer advance the game: Unity games such as ひぐらしのなく頃に奉 (Higurashi When They Cry Hou) and KiriKiri 2 games are covered, and scrolling to the end of a long entry no longer turns the page

Bookshelf

- Books without a cover get a drawn cloth-bound cover; 吾輩は猫である and 銀河鉄道の夜 get back the publisher covers of the Aozora Bunko source editions
- Filter counts match the books shown, and novels now have genre tags
- The manga look-up card no longer covers the bubble being looked up, dragging from outside a bubble selects the whole line, and dragging no longer pans the page in continuous mode
- The capsule moves out of the way of page buttons; the settings panel has content the first time it opens
- Selection translation uses the engine chosen in settings and says which engine it fell back to and why
- The first spoken look-up no longer waits for the speech engine to start
- Updating the manga text recognition component reuses downloaded files, fetches only what is new and shows the progress
- Fixed nouns being labelled as verb forms in the look-up card (for example 神様 as causative)

Daily news

- Furigana no longer spreads the article text apart, and stories without a picture use a text cover

Other

- The first-run development notice carries the latest release notes with the build, so it is up to date offline

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it
