# ONE AI Lite (v0.1)

> 一个 AI，连接工作、生活与学习 —— 轻量级、零依赖、开箱即用的个人 AI 助手开源起步版。

**ONE AI Lite** 是 ONE AI 项目的极简开源 MVP 版本：无需配置数据库，无需安装复杂依赖，只要有 Node.js 18+，3 分钟即可在本地运行并发布到 GitHub。

## 核心特性

- **零外部依赖**：后端基于原生 Node.js 18+，前端基于原生 HTML / CSS / JS，解压即跑，告别依赖冲突。
- **多模型自由切换**：原生兼容 OpenAI 协议，已内置 **DeepSeek、通义千问（Qwen）、Kimi、OpenAI** 预设。
- **安全架构**：API Key 仅保存在服务端 `.env` 文件中，绝不暴露给前端浏览器。
- **实时流式输出**：支持 SSE 逐字流式回复、随时停止生成、Markdown 渲染与一键复制。
- **场景快捷模式**：内置「智能对话」「深度写作」「资料总结」「学习辅导」4 种模式，覆盖工作与学习高频需求。
- **本地文件分析**：支持上传 `.txt`、`.md`、`.csv`、`.json`、代码文件并结合对话进行总结与分析。
- **轻量本地持久化**：历史会话自动保存在浏览器本地，支持新建、切换、删除及导出 Markdown；无 API Key 时自动进入内置体验模式。
- **桌面与移动端自适应**：支持浅色 / 深色主题，电脑与手机浏览器均可流畅使用。

## 目录结构

```text
one-ai-lite/
├── server.js          # 轻量服务端（静态资源 + 多模型流式代理 + 体验模式）
├── public/
│   ├── index.html     # 页面结构
│   ├── style.css      # 响应式样式与深浅色主题
│   └── app.js         # 前端交互、流式渲染、文件读取与本地会话管理
├── .env.example       # 环境变量配置模板
├── .gitignore         # 防止误上传 .env 与密钥
├── package.json       # 项目元信息与启动脚本
├── CONTRIBUTING.md    # 开源贡献指南
├── LICENSE            # MIT 开源协议
└── README.md          # 项目说明文档
```

## 快速开始（Windows / macOS / Linux）

### 1. 环境准备

确保已安装 **Node.js 18 及以上版本**（可在终端运行 `node -v` 查看）。

### 2. 配置 API Key（可选）

将 `.env.example` 复制一份并重命名为 `.env`，填入任意一个你已有的大模型 API Key（例如 DeepSeek 或通义千问）：

```env
DEFAULT_PROVIDER=deepseek
DEEPSEEK_API_KEY=sk-你的真实密钥
```

> 提示：如果暂时没有 API Key，可以直接跳过这一步，程序会自动启用「体验模式」供你预览完整界面和交互。

### 3. 启动项目

在项目根目录打开终端，运行：

```bash
npm start
```

看到 `ONE AI Lite 已启动: http://localhost:3000` 后，在浏览器打开 `http://localhost:3000` 即可使用。

## 如何开源到 GitHub

1. 登录 [GitHub](https://github.com/)，点击右上角 `+` → **New repository**，仓库名填写 `one-ai-lite`，保持为空仓库（不要勾选初始化 README）并创建。
3. **安全检查**：确认 `.env` 未被追踪（`.gitignore` 已默认屏蔽 `.env`，切勿将真实 API Key 写进代码或 `.env.example`）。
4. 在项目根目录打开终端，依次执行以下命令（将 `maningkun805-source` 替换为你的 GitHub 用户名）：

```bash
git init
git add .
git commit -m "feat: initial release of ONE AI Lite v0.1"
git branch -M main
git remote add origin https://github.com/maningkun805-source/one-ai-lite.git
git push -u origin main
```

## 后续迭代路线（Roadmap）

- [ ] **v0.2**：接入联网搜索（如 Tavily / Serper）实现深度研究与引用溯源
- [ ] **v0.3**：接入 Supabase / SQLite 实现账号登录与跨设备历史同步
- [ ] **v0.4**：支持 PDF / Word 文档解析与多步骤工作流执行

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
