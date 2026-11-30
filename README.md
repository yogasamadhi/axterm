# Axterm

Apache-2.0 开源桌面终端与远程运维工作台，包含 CLI、独立 Host、Web 载体和插件 SDK。
第三方代码与素材保留原许可，见 [LICENSE](LICENSE)、THIRD_PARTY_NOTICES.txt 与 licenses/。
架构与安全边界见 [架构约定](ARCHITECTURE.md)，贡献规则见 [CONTRIBUTING.md](CONTRIBUTING.md)。

Windows 运行期间显示系统托盘图标，单击可恢复最小化窗口。右键菜单可显示窗口、新建窗口或退出。关闭主窗口会进入退出流程。
Windows x64 安装包内置 PowerShell 7.6.9、PSReadLine 和 Oh My Posh 的 `ys` 主题。
默认本地终端可离线使用 Meslo 字体、语法高亮、Tab 补全和跨会话的行内历史预测。
PSReadLine 命令历史保存到 Axterm 资料目录的 `powershell-history.txt`。

## 开发与检查

需要 Node 24.18.0 和 pnpm 11.28.5；所有命令均从本目录运行。
父项目中已有固定 vendor 源码；独立 Git 检出需先初始化本目录 .gitmodules 中的上游。
源码快照保留实际构建需要的固定源文件。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm run check
pnpm run package
pnpm snapshot:check
```

本项目不需要私有平台源码、依赖或服务。Axterm 通用终端历史默认不持久化，
保存的凭据只使用应用本地 Host Credential Vault。
Windows x64 打包下载固定版本的终端引擎、提示符和字体，并校验 SHA-256。
离线打包可将 `AXTERM_WINDOWS_TERMINAL_ASSETS` 设为存放固定上游文件的绝对目录。
文件名和来源见 `scripts/bundle-windows-powershell.mjs`。
当前工程迁移已有本机验收；正式发行仍需权利签收、macOS 签名公证与公开下载验证。
Windows/Linux 原生验收待实际执行，不把源码构建结果视为已通过。
