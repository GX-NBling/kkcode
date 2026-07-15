# KKCode

轻量级桌面代码编辑器，基于 Wails v2 + Vue 3 + CodeMirror 6 构建。内存占用约 15 MB，启动即时，专注于代码编辑本身。

## 特性

- **多标签编辑** — 同时打开多个文件，脏标记、未保存提醒、会话恢复
- **语法高亮** — 支持 Go、TypeScript、JavaScript、Python、Rust、Java、C/C++、HTML、CSS、JSON、YAML、Markdown 等 12 种语言
- **文件树** — 目录浏览、右键菜单（新建/重命名/删除/复制路径）、懒加载
- **文件内搜索替换** — 支持正则、大小写敏感、整词匹配
- **工作区搜索** — 跨文件全文搜索，结果分组展示，点击跳转
- **命令面板** — Ctrl+P 快速打开文件，Ctrl+Shift+P 执行命令
- **跳转行号** — Ctrl+G 支持 `行号` 或 `行号:列号` 格式
- **会话持久化** — 重启后自动恢复上次打开的目录和标签页
- **大文件支持** — 后端流式读取，50 MB 上限保护，超大文件友好提示
- **安全沙箱** — 所有文件操作限制在工作区根目录内，防符号链接穿越、防跨盘路径逃逸
- **键盘优先** — 完整的键盘导航，ARIA 角色标注，焦点管理
- **OKLCH 色彩系统** — 暗色/亮色主题，Periwinkle 强调色，符合 WCAG 对比度基线

## 下载

从 [Releases](../../releases) 页面下载预编译的 `kkcode.exe`，双击即可运行。

**系统要求**：Windows 10/11，需预装 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)（Windows 11 已内置）。

## 从源码构建

### 环境要求

- [Go 1.21+](https://go.dev/dl/)
- [Node.js 18+](https://nodejs.org/)
- [Wails CLI v2](https://wails.io/docs/gettingstarted/installation)：`go install github.com/wailsapp/wails/v2/cmd/wails@latest`
- Windows SDK（开发机需 Windows 10/11）

### 步骤

```bash
git clone https://github.com/GX-NBling/kkcode.git
cd kkcode
wails dev      # 开发模式，热重载
wails build    # 生产构建，输出到 build/bin/kkcode.exe
```

## 快捷键

| 快捷键 | 功能 |
|---|---|
| `Ctrl+O` | 打开目录 |
| `Ctrl+P` | 快速打开文件 |
| `Ctrl+Shift+P` | 命令面板 |
| `Ctrl+S` | 保存当前文件 |
| `Ctrl+Shift+S` | 保存全部 |
| `Ctrl+W` | 关闭当前标签 |
| `Ctrl+Shift+T` | 重开已关闭的标签 |
| `Ctrl+Tab` | 切换到下一个标签 |
| `Ctrl+Shift+Tab` | 切换到上一个标签 |
| `Ctrl+B` | 切换侧边栏 |
| `Ctrl+F` | 文件内搜索 |
| `Ctrl+H` | 替换 |
| `Ctrl+Shift+F` | 工作区搜索 |
| `Ctrl+G` | 跳转到行 |
| `Ctrl+,` | 打开设置 |
| `Esc` | 关闭面板/对话框 |

## 技术栈

| 层 | 技术 |
|---|---|
| 桌面框架 | Wails v2（Go + WebView2） |
| 前端框架 | Vue 3.5 + TypeScript 5.7 |
| 构建工具 | Vite 6 |
| 编辑器 | CodeMirror 6 |
| 状态管理 | Pinia 3 |
| 色彩系统 | OKLCH |
| 图标 | Lucide |

## 项目结构

```
kkcode/
├── main.go                 # Wails 应用入口，窗口配置
├── file_service.go         # 文件系统服务（Go 后端）
├── file_service_test.go    # 后端测试
├── wails.json              # Wails 项目配置
├── go.mod / go.sum         # Go 依赖
├── build/
│   ├── windows/            # Windows 构建资源（图标、清单）
│   └── appicon.png         # 应用图标
└── frontend/
    ├── src/
    │   ├── components/     # Vue 组件（TitleBar, TabBar, FileTree, EditorView 等）
    │   ├── services/       # 编辑器初始化、API 封装、语言检测、主题
    │   ├── stores/         # Pinia 状态（tabs, workspace, settings, palette, toast）
    │   ├── styles/         # 设计 tokens（OKLCH）+ 全局样式
    │   ├── types/          # TypeScript 类型定义
    │   └── utils/          # 工具函数（路径、模糊匹配）
    ├── wailsjs/            # Wails 自动生成的绑定（Go → TS）
    ├── package.json
    ├── tsconfig.json
    └── vite.config.ts
```

## 开发

```bash
wails dev    # 启动开发服务器，前端热重载
```

运行测试：

```bash
go test ./...              # Go 后端测试
cd frontend && npm run type-check  # 前端类型检查
```

## 许可证

[MIT](LICENSE)
