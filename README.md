# Axterm

Apache-2.0 开源桌面终端与远程运维工作台，包含 CLI、独立 Host、Web 载体和插件 SDK。
第三方代码与素材保留原许可，见 [LICENSE](LICENSE)、THIRD_PARTY_NOTICES.txt 与 licenses/。
架构与安全边界见 [架构约定](ARCHITECTURE.md)，贡献规则见 [CONTRIBUTING.md](CONTRIBUTING.md)。

Windows 运行期间显示系统托盘图标，单击可恢复最小化窗口。右键菜单可显示窗口、新建窗口或退出。关闭主窗口会进入退出流程。
Windows x64 安装包内置 PowerShell 7.6.9、PSReadLine 和 Oh My Posh 的 `ys` 主题。
默认本地终端可离线使用 Meslo 字体、语法高亮、Tab 补全和跨会话的行内历史预测。
PSReadLine 命令历史保存到 Axterm 资料目录的 `powershell-history.txt`。

macOS 安装包内置 GNU Bash 5.3.20。应用使用包内 Bash 采集登录环境并运行所有本地终端，安装后即可离线使用。
每次打开本地交互终端，Bash 都会依次加载 `~/.bash_profile` 和 `~/.bashrc`。
交互终端自带 Oh My Bash 的 `axin` 主题、ble.sh 和 Bash/Git 补全。Enter 直接执行。
命令历史保存到 Axterm 资料目录的 `bash-interactive/bash-history.txt`，重启后仍可用于行内提示。
在打包版的内置交互终端输入 `pi`，Pi 1.7 的命令执行随终端使用包内 Bash 或 PowerShell。
Pi 继续读取原有设置和会话。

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
macOS 打包用 Xcode 命令行工具从固定 GNU 源码构建 Bash，并在安装包内提供对应源码。
离线打包可将 `AXTERM_BASH_SOURCE_DIR` 设为存放 `scripts/gnu-bash-SHA256SUMS` 所列上游文件的绝对目录。
Oh My Bash、ble.sh 和补全的离线构建输入可通过 `AXTERM_BASH_INTERACTIVE_ASSETS` 指向绝对目录。
文件名和 SHA-256 见 `scripts/bundle-macos-bash-interactive.mjs`。
当前工程迁移已有本机验收；正式发行仍需权利签收、macOS 签名公证与公开下载验证。
Windows/Linux 原生验收待实际执行，不把源码构建结果视为已通过。
