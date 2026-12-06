新增和优化

- 开屏公告左下角「当前版本不再提示」改成和弹窗一致的圆角毛玻璃样式；更新日志列表的滚动条换回全局统一的红灰样式，不再叠出一条金色滚动条

修复

- 开机自动提权的计划任务改按 Windows 账户编号注册：中文用户名、用别的管理员账户提权时也能注册成功，注册失败时不再每次启动都重新锁住安装目录
- Alt+T 拖动滑条时数值不再显示在上一行

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复

---

New and improved

- The start notice's "Don't show again for this version" now uses the rounded glass style of the dialog, and the update list uses the app's red-and-grey scrollbar instead of an extra gold one

Fixes

- The auto-elevation scheduled task is registered by Windows account ID: it works with Chinese account names or when elevating with another administrator, and a failed registration no longer re-locks the install folder on every start
- Dragging a slider in Alt+T no longer shows its value next to the row above

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it
