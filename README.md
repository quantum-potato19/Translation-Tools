# Translate FY

<p align="center">
  <img src="icons/logo.png" width="96" height="96" alt="Translate FY Logo" style="border-radius: 20px;">
</p>

<p align="center">
  <strong>A minimalist, privacy-first AI translation, in-page bilingual reading & academic PDF extension (v1.0.4).</strong>
</p>

<p align="center">
  <a href="README.zh-CN.md">简体中文</a> | <strong>English</strong>
</p>

---

## ✨ Features

- **🌐 In-Page Bilingual Translation (Paragraph-Level)**
  - Trigger via right-click context menu (**Translate Current Page**), extension popup shortcut, or **`Alt + Shift + T`**.
  - Renders translations directly beneath each original paragraph while keeping source text intact, including dynamic content via MutationObserver & viewport IntersectionObserver.
  - Floating glassmorphic control pill supports live switching between engines, concrete AI sub-models (e.g., GLM `glm-4-flash` / `glm-4.5-flash` / `glm-4.7-flash` / `glm-4.6v-flash`), target languages, and one-click visibility toggle/restore.
  - Automatically unclamps cropped host cards (`-webkit-line-clamp` / fixed-height `overflow: hidden`) cleanly while active and restores them on exit.

- **⚡ Instant Selection & SSE Streaming Translation**
  - Smooth floating bubble with Shadow DOM style isolation on any webpage and PDF.
  - Millisecond-level SSE typewriter streaming response with bilingual term notation toggle, automatic source language TTS pronunciation, and one-click bookmarking to the local Vocabulary Notebook.

- **🧠 Multi-Engine & OpenAI-Compatible AI Matrix**
  - **Zero-Key Channels**: Built-in Google Translate, Bing, and DeepL proxies for instant out-of-the-box lookup.
  - **Native AI Providers**: Zhipu GLM (official free Flash series: `glm-4-flash`, `glm-4-flash-250414`, `glm-4.5-flash`, `glm-4.7-flash`, `glm-4.6v-flash`, strictly distinguishing paid `flashx`), Google Gemini, DeepSeek (`deepseek-chat` / `deepseek-reasoner`), and Youdao.
  - **Gateways & Custom Endpoints**: Native presets for **OpenRouter**, **OrcaRouter**, **SiliconFlow**, **Groq**, **OpenCode**, local **Ollama**, and any custom OpenAI-compatible gateway — featuring automatic Base URL normalization (`/chat/completions` & `/models`), free-model & context-length filter tabs, and a 1-token connection probe.
  - **3 Domain Personas**: General, Biochemistry & Chemistry, and Economics & Finance.

- **📖 Academic PDF Dual-Column Reader**
  - Dual viewing modes: side-by-side translation and in-place adaptive overlay with background color sampling and column/paragraph layout reconstruction (`pdf_layout.js`).
  - **Cross-Column Stitching & Symbol Healing**: Reconnects hyphenated words and cross-column sentences while preserving scientific notations, Greek letters, nucleic acid directions (`5' → 3'`), chemical subscripts, and radioisotope labels (`32P-labeled`, `5'-*PO4`, `λ-exonuclease`, `ΔG°`).
  - **Native Outline & Auto-Pruned Caching**: Prefers native `pdf.getOutline()` bookmarks for paper structure summaries; persists reading/annotation state in IndexedDB and auto-prunes stale unannotated documents (>40 docs) without touching annotated PDFs.
  - Supports exporting to Bilingual Markdown and annotated PDF.

- **📚 Built-in Terminology, Cache & Token Guardrails**
  - **4,700+ Built-in Scientific Terms + Custom Glossary**: Supports biochemistry/chemistry and economics/finance term matching (strict case-sensitive matching for 2–5 char uppercase acronyms), read-only Settings dictionary browser, and custom JSON/CSV import/export.
  - **Smart Caching & Usage Monitor**: 30-minute in-memory LRU translation cache, automatic `429`/`5xx` backoff retries (respecting `x-should-retry: false`), daily Token warning/hard-limit guardrails, and a 7-day Token consumption trend chart.

- **🛡️ Privacy & Lightweight MV3 Architecture**
  - Event-driven Manifest V3 Service Worker with direct client-to-API requests. No telemetry, tracking, or intermediate servers; API keys stay strictly inside browser local storage.

---

## 🚀 Quick Start

### Method 1: Install Pre-built Package (Recommended)
1. Download `translate-fy-v1.0.4.zip` from the [`release/`](release/translate-fy-v1.0.4.zip) directory or [Releases](../../releases).
2. Unpack the `.zip` archive into a permanent local folder.
3. Open `chrome://extensions` (or `edge://extensions`) in your browser.
4. Enable **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the unzipped folder.

### Method 2: Build from Source
```bash
# Clone repository
git clone https://github.com/GeoffLeng/Translation-Tools.git
cd Translation-Tools

# Install dependencies
npm install

# Compile production extension into /dist (or `npm run package` to emit /release zip)
npm run build
```
Load the generated `/dist` folder as an unpacked extension in your browser.

---

## ⚙️ Configuration & Custom Models

Translate FY works out of the box with Google and Bing engines. To unlock AI translation:

1. Click the extension icon and open **Settings** (⚙️).
2. Add your API key for Zhipu GLM, Google Gemini, or DeepSeek, or click **+ 添加自定义模型** for gateways such as OpenRouter, OrcaRouter, SiliconFlow, Groq, or Ollama.
3. Enter a Base URL (e.g. `https://api.orcarouter.ai/v1` or `http://localhost:11434`) — chat & model endpoints auto-complete automatically — fetch models, filter by **Free**, and run **测试连接** before saving.

---

## 🛠️ Project Commands

| Command | Description |
| :--- | :--- |
| `npm run dev` | Launch Vite local development server |
| `npm run build` | Build production extension bundle into `/dist` |
| `npm run package` | Build & package `translate-fy-v1.0.4.zip` into `/release` |
| `npm run serve:pdf` | (Optional) Start local Node.js helper server on port 3300 |

---

## 📂 Project Structure

```text
Translation-Tools/
├── icons/                     # Extension icons and logos
├── release/                   # Pre-packaged offline extension zip (v1.0.4)
├── scripts/                   # Release packaging script (package_zip.js)
├── server/                    # Optional local Node server & term matching modules
├── src/
│   ├── background.js          # MV3 Service Worker (routing, retries, LRU cache, Token guard)
│   ├── content.js             # Selection bubble, in-page bar & Shadow DOM UI
│   ├── doc_storage.js         # IndexedDB persistence & stale document pruning
│   ├── options.js             # Settings, custom model picker, 7-day chart & glossary browser
│   ├── pdf_viewer.js          # PDF.js dual-column academic reader & outline extractor
│   ├── popup.js               # Toolbar popup & quick page translation trigger
│   ├── term_matcher.js        # Domain terminology matcher & read-only search API
│   ├── data/                  # Built-in biochemistry/chemistry & economics JSON lexicons
│   ├── shared/                # Constants, URL helpers, page translator, PDF layout, LRU cache
│   └── styles/                # Glassmorphic CSS stylesheets
├── options.html               # Settings page
├── pdf_viewer.html            # PDF reader interface
├── popup.html                 # Extension toolbar popup
└── manifest.json              # Chromium Extension Manifest V3 configuration (v1.0.4)
```

---

## 📄 License

Distributed under the [MIT License](LICENSE).
