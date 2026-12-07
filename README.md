# 矢量小画板 1.4

一个离线的 SVG 小编辑器，面向科研配图和与 Agent 协作的工作流。打开图、选中对象、改颜色或排版，再将可编辑图保存为 SVG。默认不连接网络、无需账号，也不会把图稿发给 Agent。

![小画板界面](docs/screenshot.png)

## 下载和打开

从 [v1.4 Release](https://github.com/TheEarlyWinter/svg-sketchpad/releases/tag/v1.4) 下载：
- **Windows 整包（推荐）**：[SVG-Sketchpad-v14-Windows.zip](https://github.com/TheEarlyWinter/svg-sketchpad/releases/download/v1.4/SVG-Sketchpad-v14-Windows.zip)。解压后运行 `SVG-Sketchpad-v14.exe`（需要 WebView2）。整包包含离线网页、CLI、使用说明、源码，以及 `0305f50` 的回归脚本和验收记录；可在包内 `RELEASE-CONTENTS.md` 核对来源。
- **离线网页版**：下载 `index.html`，用 Edge 或 Chrome 打开。不需要运行开发服务器。
- **只要测试和源码**：可单独下载 `SVG-Sketchpad-v14-QA.zip`。GitHub 自动生成的 `Source code` 指向原 `v1.4` 标签，不是包含本次 QA 修复的整包。

## 快速上手

1. 点「图稿模板」或「打开 SVG」。模板可加步骤和对照组；导入 Matplotlib 留住原有公式位置。
2. 滚轮在光标处缩放，空格拖动画布。选中形状后可以拖控制柄，也可以用属性面板精修。
3. 科研素材、实验照片、标尺、分支连线以及文字转流程图可在「高阶工具」或相应工具栏找到。
4. 选中内容可单独导出。用物理栏宽和 DPI 控制位图；PDF 保持适用的文字和矢量形状，源照片仍是位图。

![从模板加一步并缩放的演示](docs/workflow.gif)

## Agent 与本机数据

「Agent 搭图」和本地命令行可交换有边界的结构化 JSON：先看差异，再执行；旧方案不能套到已改动的图上。CLI 不启动服务，详见 [1.3 CLI 说明](V1.3.md)。Windows 额外提供本机文件能力，启用与接收限制见 [1.4 使用说明](V1.4.md)。图库和草稿保存在本机，建议定期导出 SVG。

## 构建和许可

运行 PowerShell `./build.ps1`（Go 1.27.3、MyGo 0.11.1）。只生成离线网页用 `./build.ps1 -HtmlOnly`。测试脚本使用单独安装的 Playwright Core 和 Edge。软件源码采用 [MIT](LICENSE)；Windows 包依赖见 [第三方声明](THIRD_PARTY_NOTICES.md)。

## 回归验收

先构建，再运行脚本。需本机安装 Microsoft Edge，并让 Node 能找到已安装的 `playwright-core`（项目的 `node_modules`，或设置 `NODE_PATH`）。

```powershell
./build.ps1
node run-regression.cjs
go test -count=1 ./...
```

- `--browser` 只跑离线 HTML；可先用 `./build.ps1 -HtmlOnly`。测试从界面可见的入口打开工具，例如「高阶工具」；不会用程序点击绕过隐藏按钮。
- `--native` 只跑 Windows 桌面自动化（重启恢复、实际 ZIP 下载、矢量 PDF、本机 Agent 收件箱）。每组使用独立临时 WebView2 配置，不会打开你的草稿。无参数会运行 HTML 和这组桌面自动化。
- `--native-picker` 单独自动验收 Windows 系统选文件、保存/另存及文件夹入口。需交互式桌面及标准文件选择器；若第三方工具接管系统窗口，应手动复测，不能把未完成计为通过。用临时 SVG 走「本机文件 → 打开并关联 SVG → 改字 → Ctrl+S → 确认」，再检查同一路径内容。
- 每次运行会打印逐项结果并留下 `results.json`；所选检查中任何一项失败会返回非零退出码。
