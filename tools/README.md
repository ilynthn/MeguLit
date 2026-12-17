# 开发工具

[构建](#构建) · [测试](#测试) · [发布](#发布) · [维护](#维护)　|　[开发规则](../docs/dev-rules.md) · [目录归属](../docs/architecture.md)

以下命令在仓库根目录运行。先用 `node tools/claim-check.cjs <关键词> <文件路径>` 查重，提交 PR 前运行 `node tools/pre-pr-check.cjs`

## 构建

| 要做的事 | 入口 |
|---|---|
| 检查 Windows 工具链 | `.\tools\check-env.ps1` 报告缺少的工具，环境配置见 [build-env.ps1](build-env.ps1) |
| 完整构建与检查 | [Build.ps1](../Build.ps1) 的 `-Check`，包括原生组件和测试 |
| 检查原生程序与源码是否同步 | `node tools/native-stale.cjs` 按 [构建清单](../native/native-builds.json) 核对 |
| 查 macOS 开发流程 | [macos/](macos/) 里的开发包、词典准备和 Wine 验证脚本，参见 [macOS 说明](../docs/macos-wine.md) |

- **原生桥接与图标**　[build-cardinal-collector.ps1](build-cardinal-collector.ps1)、[build-reader-bridge.ps1](build-reader-bridge.ps1)、[build-tray-icon.ps1](build-tray-icon.ps1)、[order-icon-frames.cjs](order-icon-frames.cjs)
- **阅读层源码与旧版迁移**　[prepare-reader.cjs](prepare-reader.cjs)、[drop-tomoyo.cjs](drop-tomoyo.cjs)、[migrate.cjs](migrate.cjs)、[restore-native-host.cjs](restore-native-host.cjs) <!-- @legacy-tomoyo -->
- **词典、汉字与能力考词表**　[build-japanese-kanji.cjs](build-japanese-kanji.cjs)、[build-jlpt-list.cjs](build-jlpt-list.cjs)、[build-jmdict.cjs](build-jmdict.cjs)、[build-study-dictionaries.cjs](build-study-dictionaries.cjs)、[study-dictionary-sources.json](study-dictionary-sources.json)、[study-dictionary-import.cjs](study-dictionary-import.cjs)、[import-dictionary.cjs](import-dictionary.cjs)、[jmdict-index-check.cjs](jmdict-index-check.cjs)、[japanese-catalog.cjs](japanese-catalog.cjs)
- **安装器场景与预渲染**　[setup-scene/](setup-scene)、[setup-prerender.cjs](setup-prerender.cjs)、[prerender-still.cjs](prerender-still.cjs)

## 测试

日常用 `.\Build.ps1 -TestsChanged` 运行相对 `origin/main` 的相关测试。只查选中原因用 `node tools/changed-tests.cjs --explain`，查看分片预计耗时用 `node tools/test-shards.cjs --report 8`

测试要隔离数据和桌面，参见 [开发规则](../docs/dev-rules.md)。浏览器测试通过 [Playwright 入口](../validation/helpers/playwright.cjs) 加载锁定版本。需要前台或真实输入的验收交给维护者

- **测试文件发现**　[test-discovery.cjs](test-discovery.cjs) 为选测、复跑、CI 分片和估时刷新提供统一的测试文件清单，排除夹具和生成目录
- **提交前检查与测试选择**　[pre-pr-check.cjs](pre-pr-check.cjs)、[changed-tests.cjs](changed-tests.cjs)、[test-resume.cjs](test-resume.cjs)
- **CI 分片、计时与刷新**　[test-shards.cjs](test-shards.cjs)、[test-file-times.mjs](test-file-times.mjs)、[test-timings.json](test-timings.json)、[refresh-test-timings.cjs](refresh-test-timings.cjs)、[sample-test-processes.ps1](sample-test-processes.ps1)
- **隐藏桌面、断开线上服务与真实 Anki**　[run-isolated.cjs](run-isolated.cjs)、[RunOnTestDesktop.cs](RunOnTestDesktop.cs)、[no-live-relay.cjs](no-live-relay.cjs)、[no-real-anki.cjs](no-real-anki.cjs)、[playwright/](playwright)
- **性能、阅读回放与对齐**　[bench/](bench)、[reader-replay/](reader-replay)、[novel-align-eval.cjs](novel-align-eval.cjs)、[patch-pair-selftest.cjs](patch-pair-selftest.cjs)、[wine-smoke/](wine-smoke)
- **Cardinal 评分与验收**　[cardinal.cjs](cardinal.cjs)、[cardinal-live-acceptance.cjs](cardinal-live-acceptance.cjs)、[cardinal-live-host.cjs](cardinal-live-host.cjs)、[cardinal-native-tap.cjs](cardinal-native-tap.cjs)、[cardinal-scheduler-acceptance.cjs](cardinal-scheduler-acceptance.cjs)、[cardinal-trusted-runner.cjs](cardinal-trusted-runner.cjs)
- **维护者验收环境与副本互斥**　[game-copies.cjs](game-copies.cjs)、[owner-native-env.cjs](owner-native-env.cjs)、[owner-tests-launch.cjs](owner-tests-launch.cjs)、[focus-game.ps1](focus-game.ps1)
- **安装器测试、夹具与录制**　[installer-owner-test/](installer-owner-test)、[setup-cold-start.cjs](setup-cold-start.cjs)、[setup-cold-video.cjs](setup-cold-video.cjs)、[setup-player-fixture.cjs](setup-player-fixture.cjs)、[setup-player-test.cjs](setup-player-test.cjs)、[setup-trial/](setup-trial)、[setup-ui-capture.cjs](setup-ui-capture.cjs)、[setup-web-test.cjs](setup-web-test.cjs)

## 发布

仅维护者执行 [Release.ps1](../Release.ps1)。以下是定位打包、签名和上传逻辑的入口，日常开发不需要执行。签名要求见 [代码签名策略](../docs/CODE-SIGNING.md)

- **安装包、运行组件与插件**　[package-setup-exe.ps1](package-setup-exe.ps1)、[package-vc-runtime.ps1](package-vc-runtime.ps1)、[runtime-base-pack.cjs](runtime-base-pack.cjs)、[unity-text-pack.cjs](unity-text-pack.cjs)、[release-assets.ps1](release-assets.ps1)
- **主线检查、扫描与签名**　[release-ci-parent.cjs](release-ci-parent.cjs)、[scan-release-package.ps1](scan-release-package.ps1)、[defender-alert.cjs](defender-alert.cjs)、[release-signing.ps1](release-signing.ps1)、[publish-signed-release.ps1](publish-signed-release.ps1)
- **发布传输与镜像**　[release-http.mjs](release-http.mjs)、[release-r2.mjs](release-r2.mjs)、[release-upload.mjs](release-upload.mjs)、[mirror-upload.py](mirror-upload.py)
- **适配包与传火发布**　[adapter-pack.cjs](adapter-pack.cjs)、[adapt-publish.cjs](adapt-publish.cjs)、[adapt-component-release-keys.cjs](adapt-component-release-keys.cjs)、[seed-release-runner.cjs](seed-release-runner.cjs)、[torch-bake.cjs](torch-bake.cjs)、[torch-release.cjs](torch-release.cjs)

## 维护

先查 [认领记录](../HANDOFF.md) 和 [适配分层](../docs/diff-layers.md)。引擎适配使用 `node tools/megulit-adapter.cjs <游戏副本目录>`，先按作品号和发行版查重。备份、迁移、密钥和发布工具可能更改数据，使用前核对脚本说明与目标

- **认领、问题记录与更新审计**　[claim-check.cjs](claim-check.cjs)、[bug-ledger.cjs](bug-ledger.cjs)、[github-issue-event.mjs](github-issue-event.mjs)、[audit-force-update-history.cjs](audit-force-update-history.cjs)
- **适配器、差分和工作台**　[megulit-adapter.cjs](megulit-adapter.cjs)、[megulit-adapter/](megulit-adapter)、[megulit-adapter-notes/](megulit-adapter-notes)、[diff-maker/](diff-maker)、[contrib-workbench.cjs](contrib-workbench.cjs)、[probe-workbench.cjs](probe-workbench.cjs)、[adapt-auto-watch.cjs](adapt-auto-watch.cjs)
- **适配器界面与阅读层**　[adapt-color-picker.cjs](adapt-color-picker.cjs)、[adapt-lookup-panel.cjs](adapt-lookup-panel.cjs)、[adapt-reader-fonts.cjs](adapt-reader-fonts.cjs)、[adapt-reader-lookups.cjs](adapt-reader-lookups.cjs)、[adapt-reader-ruby.cjs](adapt-reader-ruby.cjs)、[adapt-reader-screenshot.cjs](adapt-reader-screenshot.cjs)、[adapt-reader-sliders.cjs](adapt-reader-sliders.cjs)、[adapt-reader-ui.cjs](adapt-reader-ui.cjs)
- **引擎识别与格式参考**　[engine-sigs/](engine-sigs)、[emu-readcode-table.cjs](emu-readcode-table.cjs)、[garbro-schemes.ps1](garbro-schemes.ps1)、[lunahook-fingerprints.cjs](lunahook-fingerprints.cjs)、[warc-acos-fix.cjs](warc-acos-fix.cjs)、[warc-vectors.ps1](warc-vectors.ps1)
- **适配数据、目录和统计**　[enhanced-seed-host.cjs](enhanced-seed-host.cjs)、[enhanced-seed-queue-host.cjs](enhanced-seed-queue-host.cjs)、[gen-engine-wiki.cjs](gen-engine-wiki.cjs)、[gen-seed-admin-catalog.cjs](gen-seed-admin-catalog.cjs)、[gen-seed-stats.cjs](gen-seed-stats.cjs)、[gen-torch-works.cjs](gen-torch-works.cjs)、[seed-peer-receive.cjs](seed-peer-receive.cjs)
- **授权与签名**　[admin-token.cjs](admin-token.cjs)、[seed-key-bootstrap.cjs](seed-key-bootstrap.cjs)、[sign-game-memory.cjs](sign-game-memory.cjs)、[sign-profile.cjs](sign-profile.cjs)
- **备份、游戏库与来源**　[backup-sqlite.py](backup-sqlite.py)、[merge-duplicate-games.cjs](merge-duplicate-games.cjs)、[survey-library.cjs](survey-library.cjs)、[shinnku-fetch.cjs](shinnku-fetch.cjs)
- **回想、剧本与小说流程**　[story-content.cjs](story-content.cjs)、[story-inspect.cjs](story-inspect.cjs)、[story-seed.cjs](story-seed.cjs)、[novel-flow-editor.cjs](novel-flow-editor.cjs)、[novel-flow-editor.html](novel-flow-editor.html)
- **标志、截图与项目素材**　[library-logos.cjs](library-logos.cjs)、[logo-proposals.cjs](logo-proposals.cjs)、[onboarding-shots.cjs](onboarding-shots.cjs)、[readme-shots/](readme-shots)、[build-qq-qr.py](build-qq-qr.py)、[sponsor-card/](sponsor-card)
