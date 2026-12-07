新增和优化

- 设置整体重新设计：左侧按用途分成「看起来 / 游戏里 / 翻译与查词 / 学习 / 书架与游戏库 / 账号与数据」六组，每页顶上一句话说明管什么、在哪里生效；搜索结果显示所在位置，点进去会闪一下那一项；旧位置会自动跳到新位置
- 改了看不出效果的设置都加了即时预览：界面配色和字体的小预览窗、主页背景实时预览、每个特效点一下就演示、翻译「试译」、文字与注音拖滑条时标出它改的地方、阅读框位置可以直接在画面上拖、查词高亮颜色、Anki 卡片正反面、语音改语速音量自动试听等
- 翻译页改成引擎卡片（免费 / 自带密钥 / 本地模型），连接设置只显示需要填的，试译顺便测试连接
- 「内嵌与 Hook」和「沉浸模式」合成「读取与显示」；「位置与 OCR」改为「阅读框位置」；游戏内面板先选面板再选背景样式，只显示用得到的滑条
- Alt+T 外观：背景图不再有「油画感」，顶部三张卡改成面板实时缩略图并用来选择要调的面板
- 个人主页改成独立页面，共享与隐私开关能即时看到别人看到的样子
- 卡面墙只保留挂墙样式，随窗口宽度自适应
- 开屏公告「当前版本不再提示」和弹窗按钮统一成毛玻璃样式，按钮悬停发光不再被弹窗边缘截断
- 发现页成为小说家吧的结果补上封面

修复

- 主页「背景变暗」拉到 0 时背景终于能变亮
- 网页书源（用户自己添加的站点）以管理员身份运行时打不开、提示「无法连接书源」；连不上时会说明具体原因
- 素晴らしき日々 ～不連続存在～（素晴之日）片头独白重新有阅读层、点读和译文
- 开机自动提权的计划任务改按 Windows 账户编号注册，中文用户名也能成功，失败时不再反复锁住安装目录
- Alt+T 拖滑条时数值不再显示在上一行；热键页字号跟随界面尺寸

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复

---

New and improved

- Settings redesigned: the sidebar is grouped by purpose (Look / In game / Translation & lookup / Study / Shelf & library / Account & data), every page says what it changes and where, search shows where each result lives and flashes it, and old locations redirect
- Settings whose effect you can't see now preview live: a mini window for colours and fonts, a live home background preview, a demo for every effect, a test-translate button, guides on the text preview, draggable reading-box areas, highlight colours, Anki card front and back, and voice speed and volume playing a sample
- Translation is now engine cards (free / your own key / local model), with only the fields each needs and a test-translate that also checks the connection
- 内嵌与 Hook and 沉浸模式 merged into 读取与显示; 位置与 OCR is now 阅读框位置; the in-game panel page picks a panel, then a background style, and shows only the sliders it uses
- Alt+T appearance: the panel background no longer looks like an oil painting, and the three cards are live panel thumbnails that select which panel you adjust
- The profile is its own page, and each sharing switch previews what others will see
- The card wall keeps only the hanging layout and fits the window width
- The start notice's "don't show again" and dialog buttons use the glass style, and the hover glow is no longer clipped
- Shousetsuka ni Narou results in Discover get covers

Fixes

- The home background now actually brightens when 背景变暗 is set to 0
- Website book sources you add failed to open when MeguLit runs as administrator; connection failures now say why
- Subarashiki Hibi ~Furenzoku Sonzai~: the opening monologue has the reading layer, lookup and translation again
- The auto-elevation task registers by Windows account ID, works with Chinese account names, and no longer re-locks the install folder after a failure
- Alt+T slider values no longer show on the row above; the hotkey page follows the UI size

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it
