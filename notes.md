## 修复
- 全屏游戏里 Alt+T 的「自定义翻译提示词」、API 密钥、模型名等输入框能打字和粘贴了（之前按键都进了游戏）
- 新手引导在高缩放（如 175%）屏幕上点不动、卡片盖住胶囊的问题修好了；换游戏进程后接着上次那一步继续
- 读游戏时偶尔点 MeguLit 界面没反应：同步阅读进度不再卡住点击
- 用大模型翻译时，同一角色在名字牌、别名、片假名写法下都按档案里的固定译名翻，不再「茜 / 茜音 / 阿卡奈」来回跳
- 同一作品的 Steam 版、汉化版、零售版不再混用彼此的游戏设置
- CHAOS;CHILD（混沌之子）两行句的小字号译文不再挡住 AUTO / SKIP 按钮

## 读游戏和隐藏原文
- 游戏详情页新增「游戏设置 · 原位显示」：按引擎直接打开名字牌、选项、回想交给 MeguLit 画，不用再改文件
- 隐藏原文统一为「游戏原位只写空、MeguLit 在原位画」，去掉了让游戏自己画译文的旧路径；YU-RIS 多行台词隐藏更稳
- SiglusEngine 的 Steam 版只装了中文时，「恢复日文」会直接告诉你去 Steam 属性 → 语言里选日语

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复 (´･ω･`)

---

## Fixes
- Over a full-screen game, the Alt+T custom translation prompt, API key, model and other fields can be typed and pasted into again (keys used to go to the game)
- The first-run tour no longer gets stuck on high-DPI screens (e.g. 175%) or covers the capsule, and it resumes where you left off when the game restarts its process
- Clicks on MeguLit no longer stall while reading progress is synced
- With language models, a character keeps the profile's fixed translated name on name plates, aliases and katakana spellings
- Steam, fan-translated and retail releases of the same title no longer share each other's game settings
- CHAOS;CHILD: the small-size translation of two-line sentences no longer covers the AUTO / SKIP buttons

## Reading games and hiding the original
- New "Game settings · Draw in place" on the game detail page: turn on name plates, choices and backlog per engine without editing files
- Hiding the original now always blanks the game's text and draws in place; the old paths that made the game draw translations are gone; multi-line YU-RIS hiding is more reliable
- SiglusEngine Steam builds with only Chinese installed: "Restore Japanese" now tells you to pick Japanese under Steam → Properties → Language

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it (´･ω･`)
