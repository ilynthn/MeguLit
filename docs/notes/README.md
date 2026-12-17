# Engine integration reports

[文档索引](../README.md) · [当前引擎分类](../engine-families.md) · [适配规则](../diff-layers.md)

以下为历史记录，日期取该文档最后一次提交。具体版本的支持范围请查 [The Seed](../../The%20Seed/)

| 日期 | 记录 | 现行入口 |
|---|---|---|
| 2026-12-12 | [Artemis shared owner-test and teardown integration](Artemis-owner-integration.md) | [相关接口](../engine-artemis-embed.md) |
| 2026-12-12 | [Artemis source audit and bounded Lua session](Artemis-result.md) | [相关接口](../engine-artemis-embed.md) |
| 2026-12-12 | [artemis](ENGINE-ADAPTATION-NOTES-artemis.md) | [相关接口](../engine-artemis-embed.md) |
| 2026-12-12 | [bgi](ENGINE-ADAPTATION-NOTES-bgi.md) | [相关接口](../engine-bgi-embed.md) |
| 2026-12-12 | [c-draw](ENGINE-ADAPTATION-NOTES-c-draw.md) | [适配规则](../diff-layers.md) |
| 2026-12-12 | [CIRCUS-RUNTIME](ENGINE-ADAPTATION-NOTES-CIRCUS-RUNTIME.md) | [适配规则](../diff-layers.md) |
| 2026-12-12 | [display-leftovers](ENGINE-ADAPTATION-NOTES-display-leftovers.md) | [相关接口](../text-architecture.md) |
| 2026-12-12 | [e-settings](ENGINE-ADAPTATION-NOTES-e-settings.md) | [相关接口](../settings-design.md) |
| 2026-12-12 | [feat-1248-games](ENGINE-ADAPTATION-NOTES-feat-1248-games.md) | [适配规则](../diff-layers.md) |
| 2026-12-12 | [krkr-nodraw](ENGINE-ADAPTATION-NOTES-krkr-nodraw.md) | [相关接口](../engine-kirikiri-embed.md) |
| 2026-12-12 | [reader-input](ENGINE-ADAPTATION-NOTES-reader-input.md) | [相关接口](../text-architecture.md) |
| 2026-12-12 | [reader-leftovers](ENGINE-ADAPTATION-NOTES-reader-leftovers.md) | [相关接口](../text-architecture.md) |
| 2026-12-12 | [renpy](ENGINE-ADAPTATION-NOTES-renpy.md) | [相关接口](../engine-renpy-embed.md) |
| 2026-12-12 | [yuris](ENGINE-ADAPTATION-NOTES-yuris.md) | [相关接口](../engine-yuris-embed.md) |
| 2026-12-12 | [KAG source and ruby report](KAG-ruby-result-7ff69e9a.md) | [适配规则](../diff-layers.md) |
| 2026-12-12 | [re-dangan-runtime](re-dangan-runtime.md) | [相关接口](../engine-danganronpa-runtime.md) |
| 2026-12-12 | [re-iga-runtime](re-iga-runtime.md) | [适配规则](../diff-layers.md) |
| 2026-12-12 | [re-majiro-20261122](re-majiro-20261122.md) | [相关接口](../engine-majiro-embed.md) |
| 2026-12-12 | [re-majiro](re-majiro.md) | [相关接口](../engine-majiro-embed.md) |
| 2026-12-12 | [RenPy source and ruby report](RenPy-ruby-result-9b23220c.md) | [相关接口](../engine-renpy-embed.md) |
| 2026-12-12 | [RGSS opaque grant and actual-path Reader integration](RGSS-vx-grant-result.md) | [相关接口](../engine-rgss.md) |
| 2026-12-12 | [RGSS fixed VX observation and user checklist](RGSS-vx-result.md) | [相关接口](../engine-rgss.md) |
| 2026-12-12 | [XP/Ace body candidates and explicit runtime/sample gaps](RGSS-xp-ace-candidate-result.md) | [相关接口](../engine-rgss.md) |
| 2026-12-12 | [Exact XP/Ace private sample loading and the hidden-run blocker](RGSS-xp-ace-runtime-result.md) | [相关接口](../engine-rgss.md) |
| 2026-12-12 | [RPG Maker CDP and page-state report](RPGMaker-cdp-result-ff1063a0.md) | [相关接口](../engine-rpgmaker-embed.md) |
| 2026-12-12 | [TextRender lifetime and role report](TextRender-roles-result-ec6a304b.md) | [适配规则](../diff-layers.md) |
| 2026-12-12 | [third-party-majiro-20261122](third-party-majiro-20261122.md) | [许可登记](../../THIRD-PARTY.md) |

KAG 与 Ren’Py 的集成检查见 [原生注音接入](../kag-renpy-ruby-integration.md)，另见 [Artemis 输入会话](../artemis-lua-input.md) 和 [Unity IL2CPP 验收约定](../engine-unity-il2cpp-play.md)

Artemis 当时默认关闭，需要按构建授权并隔离测试。可选的源文本通道未提供字形坐标、隐藏或译文绘制能力，记录不代表实机验收或全引擎覆盖
