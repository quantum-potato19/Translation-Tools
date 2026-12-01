# Translate FY

<p align="center">
  <img src="icons/logo.png" width="96" height="96" alt="Translate FY Logo" style="border-radius: 20px;">
</p>

<p align="center">
  <strong>极简、隐私优先的网页划词与双语对照翻译、AI 深度查词及 PDF 双栏学术阅读扩展（v1.0.4）</strong>
</p>

<p align="center">
  <strong>简体中文</strong> | <a href="README.md">English</a>
</p>

---

## ✨ 核心特性

- **🌐 网页内整页双语对照翻译**
  - 支持在网页**右键菜单「翻译当前页面」**、扩展弹窗快捷按钮，或快捷键 **`Alt + Shift + T`** 一键开启/关闭。
  - 在每一段原文正下方原位展示中文译文，保留原文排版，并自动监听动态加载与滚动视口按需翻译。
  - 底部悬浮控制胶囊支持实时切换**翻译引擎**、多模型引擎的具体**子模型**（如智谱 `glm-4-flash` / `glm-4.5-flash` / `glm-4.7-flash` / `glm-4.6v-flash`）及目标语言，并自动临时放开被 `-webkit-line-clamp` / 固定高度裁切的卡片容器。

- **⚡ 划词浮窗与流式翻译体验**
  - **Shadow DOM 样式隔离**：网页与 PDF 划词即出，彻底隔离宿主页面样式污染。
  - **SSE 流式打字机响应**：低延迟渐进展示译文，支持专有名词双语注释开关、多语种 TTS 朗读，以及一键收藏至本地生词本（支持 Markdown / CSV 导出）。

- **🧠 免 Key 直通与全模型 AI 矩阵**
  - **免 Key 开箱即用**：内置 Google、Bing、DeepL 免配置通道。
  - **官方模型原生接入**：智谱 GLM（精确标注官方免费 Flash 系列：`glm-4-flash`、`glm-4-flash-250414`、`glm-4.5-flash`、`glm-4.7-flash`、`glm-4.6v-flash`，严格区分付费 `flashx` 版本）、Google Gemini、DeepSeek（Chat / Reasoner）与有道翻译。
  - **聚合路由与兼容网关**：支持 **OpenRouter**、**OrcaRouter**、**SiliconFlow**、**Groq**、**OpenCode**、本地 **Ollama** 及任意 OpenAI 兼容接口；支持 Base URL 自动补全（`/chat/completions` 与 `/models`）、**全部 / 仅看免费 / 已选**筛选面板及 1-token 连接探活测试。
  - **领域翻译角色**：内置通用日常、生化医药/化学、经济金融三大专业人设。

- **📖 学术级 PDF 双栏沉浸阅读器**
  - 支持双栏并排对照与原版位背景采样覆盖两种模式（`pdf_layout.js` 智能分栏、段落合并与自适应字号）。
  - **学术符号自愈与断词缝合**：自动修复跨栏断词连字符、页眉页脚噪音，无损还原 `λ-外切核酸酶`、`5' → 3'`、`5'-*PO4`、`32P-labeled`、`ΔG°` 等化学与生化学术符号。
  - **原生目录骨架与存储自清理**：优先读取 PDF 原生 `getOutline()` 书签生成结构摘要；使用 IndexedDB 本地持久化缓存并自动淘汰超过 40 篇的旧文献缓存（严格保护含手写批注的 PDF），支持导出双语 Markdown 与批注 PDF。

- **📚 4,700+ 专业词库、缓存复用与 Token 监控**
  - **内置权威词库 + 自定义术语**：覆盖生化/化学与经济/金融词条，支持 2–5 位全大写科研缩写严格区分大小写，设置页提供内置词典只读搜索浏览器及自定义词库 JSON/CSV 导入导出。
  - **LRU 缓存与用量看板**：内置 30 分钟翻译结果 LRU 缓存（自动拒收报错文本）、`429`/`5xx` 退避重试（识别 `x-should-retry: false`）、每日 Token 预警/硬熔断阈值及近 7 日消耗趋势柱状图。

- **🛡️ 纯粹轻量与本地隐私安全**
  - Manifest V3 事件驱动架构，所有请求由浏览器本地直连目标 API，无第三方中转与行为埋点；API Key 仅保存在本地沙盒存储中。

---

## 🚀 快速上手

### 方式一：直接安装离线包（推荐）
1. 从项目 [`release/`](release/translate-fy-v1.0.4.zip) 目录或 [Releases](../../releases) 下载 `translate-fy-v1.0.4.zip`；
2. 解压至本地任意固定文件夹；
3. 打开 Chrome / Edge 浏览器访问 `chrome://extensions`；
4. 右上角开启 **开发者模式**，点击 **加载已解压的扩展程序**，选中解压目录即可。

### 方式二：从源码构建
```bash
# 克隆仓库
git clone https://github.com/GeoffLeng/Translation-Tools.git
cd Translation-Tools

# 安装依赖
npm install

# 编译扩展产物至 /dist（如需打离线压缩包可执行 npm run package）
npm run build
```
在浏览器扩展管理页加载生成的 `/dist` 目录即可。

---

## ⚙️ 模型配置指南

安装后即可直接使用免费的 Google / Bing 通道；若需启用 AI 大模型：

1. 点击扩展图标打开弹窗，进入右上角 **设置**（⚙️）；
2. 填入智谱 GLM、Google Gemini 或 DeepSeek 的官方 API Key，或点击 **+ 添加自定义模型** 接入 OpenRouter、OrcaRouter、SiliconFlow、Groq、Ollama 等接口；
3. 输入完整对话地址或 Base URL（例如 `https://api.orcarouter.ai/v1` 或 `http://localhost:11434`），系统会自动补全接口路径，点击「获取受支持模型」后可通过「仅看免费」标签筛选并使用「测试连接」验证。

---

## 🛠️ 项目常用命令

| 命令 | 说明 |
| :--- | :--- |
| `npm run dev` | 启动 Vite 本地开发服务器 |
| `npm run build` | 编译生产扩展产物至 `/dist` 目录 |
| `npm run package` | 编译并打包最新 `translate-fy-v1.0.4.zip` 至 `/release` 目录 |
| `npm run serve:pdf` | （可选）启动本地 Node.js 辅助服务（端口 3300） |

---

## 📂 项目结构

```text
Translation-Tools/
├── icons/                     # 扩展图标与 Logo 资源
├── release/                   # 离线安装包发布目录（v1.0.4）
├── scripts/                   # 构建打包脚本（package_zip.js）
├── server/                    # 可选本地辅助服务与术语匹配模块
├── src/
│   ├── background.js          # MV3 后台 Service Worker（调度、重试、LRU 缓存、Token 监控）
│   ├── content.js             # 网页划词浮窗、整页双语控制条与 Shadow DOM 注入
│   ├── doc_storage.js         # IndexedDB 文献缓存持久化与惰性清理
│   ├── options.js             # 设置页、自定义模型选择器、7 日图表与词典查询
│   ├── pdf_viewer.js          # PDF.js 双栏学术阅读器与原生目录提取
│   ├── popup.js               # 工具栏弹窗与整页翻译快捷入口
│   ├── term_matcher.js        # 专业术语匹配器与内置词典检索 API
│   ├── data/                  # 内置生化/化学与经济/金融 JSON 专业词库
│   ├── shared/                # 共享常量、URL 规范化、整页引擎、PDF 排版与 LRU 缓存
│   └── styles/                # 毛玻璃风格样式表
├── options.html               # 设置页视图
├── pdf_viewer.html            # PDF 阅读器界面
├── popup.html                 # 工具栏弹窗
└── manifest.json              # Chromium Extension Manifest V3 清单（v1.0.4）
```

---

## 📄 开源许可证

本项目基于 [MIT License](LICENSE) 开源。
