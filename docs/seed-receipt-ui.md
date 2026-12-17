# Current flame receipt UI

> 原方案提交于 2026-11-22，保留当时的接入说明和资料出处。卡片已接入详情页，无需重新应用旧补丁。

## Receipt contract

只有经过校验并且与本地记录匹配的安装回执才能显示为已安装。旧记录缺少确认信息时，界面保留未确认状态。当前字段约束见 [回执校验](../web/seed-receipt.js) 和 [服务端状态](../services/first-player.cjs)。

## Lifecycle

[详情页](../web/game-detail.js) 挂载 [首位玩家卡片](../web/first-player.js)。切换页面时，由 [路由](../web/app.js) 调用详情页返回的清理函数，取消卡片订阅与轮询。

## Mature implementation review

以下是原方案留下的参考资料与许可说明，没有复制上游代码或新增依赖。

| Primary source | License / reuse decision |
| --- | --- |
| [Tauri updater guide](https://v2.tauri.app/plugin/updater/) and [JS reference](https://v2.tauri.app/reference/javascript/updater/) | Reuse the distinction between available/downloaded/installed and the optional server publication date. Download Finished is not proof of installation. The upstream plugin workspace includes [MIT](https://github.com/tauri-apps/plugins-workspace/blob/v2/LICENSE_MIT) and [Apache-2.0](https://github.com/tauri-apps/plugins-workspace/blob/v2/LICENSE_APACHE-2.0) licenses. No plugin import is needed for a Seed receipt view |
| [VS Code notification UX](https://code.visualstudio.com/api/ux-guidelines/notifications/) and [notification model source](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/common/notifications.ts) | Reuse in-context status, disposable lifecycle and no-change update suppression. Code-OSS source is [MIT](https://github.com/microsoft/vscode/blob/main/LICENSE.txt). Importing the workbench notification stack would add unrelated infrastructure |
| [Chrome page lifecycle](https://developer.chrome.com/docs/web-platform/page-lifecycle-api) and [MDN Page Visibility](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API) | Use the built-in APIs rather than a dependency. Visibility and focus are separate signals. These links are reference documentation, not bundled third-party code |

## Validation and limits

[回执用例](../validation/seed-receipt-ui.test.cjs) 覆盖数据校验和三种语言的显示，[浏览器用例](../validation/seed-receipt-browser.cjs) 检查卡片生命周期，[服务测试](../validation/first-player.test.cjs) 覆盖本机首位玩家状态。实际安装仍需单独验收。

## Root-owned integration

[历史补丁](https://github.com/ilynthn/MeguLit/blob/0624e0b6090ac6ccb884aa15ceb4131157151f55/docs/seed-receipt-ui.integration.patch) 记录最初的样式表与路由接入方案。当前入口已由 [主页面](../web/index.html) 加载 [卡片样式](../web/first-player.css)，清理逻辑见上方 [Lifecycle](#lifecycle)。
