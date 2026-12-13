## 新增与改进
- 阅读层字号跟着游戏画面的大小走，译文不再盖住游戏下方的操作栏
- 首页右下角的游戏封面按窗口宽度放满一行，最多 12 张，窄窗口少放几张，不再挤压
- 原声匹配：AdvHD 新版语音包能读了；保存的句子能对上 AdvHD、YU-RIS 的原声；RealLive 按剧本编号播放原声，同一句话在不同场景里不再串音；同一句台词出现多次时，按说话人区分录音
- ひぐらしのなく頃に奉（寒蝉鸣泣之时 奉）Steam 第 2 至 8 章、ひぐらしのなく頃に奉+（寒蝉鸣泣之时 奉+）、うみねこのなく頃に（海猫鸣泣之时）EP1：阅读层的姓名、注音和选项直接取自剧本，带引号的旁白不再被当成说话人
- 能直接读取剧本的引擎多了 Light.vn、Godot Dialogic 和 SakanaGL

## 修复
- 作品页按钮行排乱：「换成日文」被拉满一行、「日文区域启动」开关被挤到第二行
- 外观设置的卡片预览会抢走焦点；新手引导的「跳过教程」按钮会跳动
- 游戏库很大时，计算系列合集会让界面卡一下
- 改过启动程序的游戏，重新扫描后又被换回原来那个
- 关掉字形试探后，回想页的文字仍会被误藏
- 读档后再次出现的下一句、连续重复提问后的选项，阅读层显示错乱

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复 (´･ω･`)

---
## New and improved
- The reader's font size now follows the size of the game picture, so translations no longer cover the game's control bar
- The home page's bottom-right cover row fills the window width with up to 12 covers, and shows fewer on narrow windows instead of squeezing them
- Voice matching: the newer AdvHD voice packs can be read; saved lines are matched to the original voice in AdvHD and YU-RIS; RealLive plays voice by script number, so the same line in different scenes no longer gets the wrong recording; when a line appears more than once, recordings are told apart by speaker
- Higurashi no Naku Koro ni Hou (Steam chapters 2 to 8), Higurashi no Naku Koro ni Hou+ and Umineko no Naku Koro ni EP1: names, furigana and choices in the reader now come straight from the script, and quoted narration is no longer taken for a speaker
- Scripts can now be read directly from Light.vn, Godot Dialogic and SakanaGL games

## Fixes
- The game page's button row was out of place: Switch to Japanese stretched across the row and the Japanese locale switch was pushed to a second line
- The card preview in Appearance settings took focus; the Skip tutorial button in the onboarding jumped
- Grouping series in a large game library briefly froze the interface
- A game whose launch program you had changed was switched back after a rescan
- With glyph probing off, text on backlog pages was still hidden by mistake
- The line shown again after loading a save, and choices after a repeated question, showed up wrong in the reader

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it (´･ω･`)
