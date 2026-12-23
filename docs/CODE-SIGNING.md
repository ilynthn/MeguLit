# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## What is signed

GitHub Actions builds and signs `MeguLit.exe`, the first-party native helpers listed by [release-signing.ps1](../tools/release-signing.ps1), and the Windows installer. The hosted build checks out the pinned LunaHook source and applies this repository's tracked changes before building the two MeguLitHook DLLs. Vendored third-party files such as the Visual C++ redistributable and the WebView2 loader retain their publisher signatures.

## Team roles

- Committers and reviewers: [ilynthn](https://github.com/ilynthn)
- Approvers: [ilynthn](https://github.com/ilynthn)

Every signing request is approved by hand before a release goes out.

## 首发前配置

1. 在 SignPath 把 GitHub Trusted Build System 连到现有项目，并授权它读取本仓库的 Actions 产物。发布策略须保留维护者人工批准，并启用 Authenticode 时间戳
2. 设两份 ZIP artifact configuration，保留产物内的相对路径。第一份签 `MeguLit.exe` 和 `native/` 下 [release-signing.ps1](../tools/release-signing.ps1) 列出的 EXE/DLL，第二份只签根目录的 `MeguLit-v*-win-x64-setup.exe`
3. 在 GitHub Actions 设置中将 `SIGNPATH_API_TOKEN` 存为 Secret。设置 Variables `SIGNPATH_ORGANIZATION_ID`、`SIGNPATH_PROJECT_SLUG`、`SIGNPATH_SIGNING_POLICY_SLUG`、`SIGNPATH_INNER_ARTIFACT_SLUG` 和 `SIGNPATH_SETUP_ARTIFACT_SLUG`

## 维护者发布步骤

1. 在版本提交里更新 `web/about.js`、Cargo 和 Tauri 版本。可用 `tools/Release.ps1 -Version X.Y.Z -Prepare` 生成版本改动并在本地构建，之后通过 PR 把发布版本提交到 `main`
2. 在 Actions 手动运行 **Signed build**，选待发布分支，填写已提交的 `version`。保留 `sign` 关闭可以先验证构建和打包，产物会标为 `MeguLit-release-unsigned`
3. 启用 `sign` 后提交同一版本。维护者先批准主程序和自研助手的签名。workflow 验证签名后生成旧命名的更新 ZIP、符合条件的热更新差分，以及内嵌该 ZIP 的安装 EXE。再批准外层 EXE 的签名，完成后会得到 `MeguLit-release-signed` 和两个校验清单
4. 在 PowerShell 的环境中设 `GH_TOKEN`（仓库 Actions 读权限和 Contents 写权限），再运行 `./tools/Release.ps1 -Version X.Y.Z -Notes docs/release-notes.md -SignedRunId <运行编号>`。脚本绑定成功的签名 run，核对本地产物和签名，把文件上传到草稿，只有 GitHub 回报的 EXE、ZIP 和可选差分的大小与 SHA-256 都匹配才会公开。可用相同命令续跑已创建的草稿
5. 首发前部署 [下载 Worker](../site/mirror) 和官网。公开后等 Worker 同步，检查 `/latest.json` 的 `setup.sha256` 及 `/latest-setup` 和官网按钮下载到的文件，并核对原 `/latest` 仍下载更新 ZIP

Beta 从 `beta` 运行，发布命令加 `-Beta`，上传并校验后保留草稿。原地热修复选择 workflow 的 `hotfix` 并给发布命令传 `-Hotfix`。热修复沿用现有公开标签，先上传临时名称并核验新文件，再替换对应资产。如果基础 ZIP 在签名之后已更新，需要根据新的基础 ZIP 重新打包签名

SignPath 配置好之前，维护者可以决定不签名发布：版本提交经 PR 合进 `main` 后，在本地检出 `origin/main`，运行 `./tools/Release.ps1 -Version X.Y.Z -Notes docs/release-notes.md -Unsigned`；如果已有同一版本的 `-Prepare` 构建，可以加 `-SkipBuild`。脚本在本地构建、打包更新 ZIP、热更新差分和未签名的安装 EXE，然后按签名发布的同一套流程上传，SHA-256 和大小核对通过后才公开，只是不检查签名。加 `-DryRun` 时只做到只读核对，不改 GitHub。不加 `-Unsigned` 时仍走签名流程

### 发版上传与断点续传

上传工具使用 Node.js 22.21 或更高版本，读取环境代理或 Windows 为目标主机选定的系统代理。默认直接上传 GitHub。设置发版机环境变量 `MEGULIT_RELEASE_UPLOAD_TOKEN` 后，同一条发版命令改走下载镜像的 R2 分片中转。两条路径都需要本机的 GitHub 发版权限。启用中转需部署本仓库的 `site/mirror`，并为该 Worker 配置两个独立 Secret

- `RELEASE_UPLOAD_TOKEN` 存放随机生成的高强度口令，与发版机的 `MEGULIT_RELEASE_UPLOAD_TOKEN` 相同
- `RELEASE_GITHUB_TOKEN` 使用仅授权本仓库、具有 Contents 写权限的细粒度令牌。镜像原有的只读 `GITHUB_TOKEN` 继续供同步任务使用

安装程序和更新 ZIP 同时上传。日志每 5 秒显示文件名、当前阶段、交给 HTTP 的字节数和速度。30 秒无进展会中止该次传输，每个资源每次运行最多尝试两次，每次传输总时限 15 分钟。草稿页面可能显示 0 个资源，专用的 `/releases/{id}/assets` 列表仍可返回未完成的 `starter`。脚本按这个列表清理同名残件，保留大小和 SHA-256 匹配的资源。两次都失败时，日志会给出资源名及原因

中转把每个文件按 8 MiB 上传到私有的 `release-staging/`。本机在临时目录的 `megulit-release-r2` 下按文件名和 SHA-256 保存 R2 返回的 upload ID 和分片 ETag。中断后重跑原命令即可从最后一个确认分片继续。若文件已完整到达 R2，Worker 会直接用该副本上传到 GitHub。保留草稿还可以复用 GitHub 已校验的整件资源。公开发布仍要等 GitHub 校验全部资源，Beta 保留草稿。Worker 在 GitHub 确认摘要后删除中转对象，可为该私有前缀配置过期规则，回收放弃的发版对象

无签名包同时保留打包提交。重跑时会逐提交检查祖先，版本字段、发行说明、更新记录和 HANDOFF 的变更沿用 CI 的白名单。符合条件时继续使用原始文件，并让标签和草稿指向实际打包的提交；经过程序改动时重新打包，随后撤销过的代码改动也会触发重打包

GitHub Release 的资源接口用一次 POST 接收完整的二进制请求体，未提供上传偏移量或分片完成接口。R2 的 multipart API 会分别确认每个分片。[GitHub 资源上传接口](https://docs.github.com/en/rest/releases/assets#upload-a-release-asset) · [R2 上传方式](https://developers.cloudflare.com/r2/objects/upload-objects/)

## Privacy

MeguLit does not send any data to other networked systems unless the user turns it on. The features that do go online are online translation (to the translation service the user picks and sets a key for) and update checks (GitHub Releases of this repository).
