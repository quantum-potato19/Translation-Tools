// Content Script for iOS Translate Lite (v2.1)
import {
  LANGUAGES,
  DEFAULT_PERSONA,
  AI_MODELS as CONST_AI_MODELS,
  detectTtsLang,
  escapeHtml
} from './shared/constants.js';
import { createPageTranslator } from './shared/page_translator.js';
import { UI_LANG_KEY, DEFAULT_UI_LANG, normalizeUiLang, t, applyI18nToRoot } from './shared/i18n.js';

(function () {
  // 清理上一实例（若存在热重载或重新注入情况）
  if (window.__iosTranslateCleanup) {
    try { window.__iosTranslateCleanup(); } catch (e) {}
  }

  // 清理遗留或因扩展更新失效的旧 Shadow Host
  const existingHost = document.getElementById('ios-translate-shadow-host');
  if (existingHost) {
    try { existingHost.remove(); } catch (e) {}
  }

  // 1. 创建 Shadow Host (采用 fixed 视口穿透，彻底杜绝 body 样式与滚动偏移影响)
  const host = document.createElement('div');
  host.id = 'ios-translate-shadow-host';
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '2147483647';
  (document.body || document.documentElement).appendChild(host);

  const shadowRoot = host.attachShadow({ mode: 'open' });

  // 2. 注入 iOS 26 极简玻璃拟态样式与无障碍、深色模式适配
  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Times New Roman", "Cambria Math", sans-serif;
    }

    .hidden {
      display: none !important;
    }

    button:focus-visible, select:focus-visible {
      outline: 2px solid #007aff !important;
      outline-offset: 1px !important;
    }

    /* 悬浮小图标 (品牌 Logo 视觉重构) */
    .ios-float-icon {
      position: fixed;
      pointer-events: auto;
      width: 32px;
      height: 32px;
      padding: 0;
      border: none;
      border-radius: 9px;
      background: transparent;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.16);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.15s ease, box-shadow 0.2s ease;
      transform: scale(0.9);
      opacity: 0;
      z-index: 10000;
      overflow: hidden;
      user-select: none;
    }
    
    .ios-float-icon.show {
      transform: scale(1);
      opacity: 1;
    }

    .ios-float-icon:hover {
      transform: scale(1.12);
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.26);
    }

    .ios-float-icon:active {
      transform: scale(0.94);
    }

    .ios-float-icon img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      border-radius: 9px;
      pointer-events: none;
    }

    /* 翻译面板 - iOS 26 毛玻璃卡片 */
    .ios-panel {
      position: fixed;
      pointer-events: auto;
      width: 392px;
      min-width: 340px;
      min-height: 160px;
      border-radius: 20px;
      border: 1px solid rgba(255, 255, 255, 0.55);
      background: rgba(255, 255, 255, 0.90);
      backdrop-filter: blur(20px) saturate(190%);
      -webkit-backdrop-filter: blur(20px) saturate(190%);
      box-shadow: 0 18px 44px rgba(15, 23, 42, 0.16), 0 2px 8px rgba(15, 23, 42, 0.05), inset 0 0 0 1px rgba(255, 255, 255, 0.3);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      font-size: 14px;
      color: #1c1c1e;
      z-index: 10001;
      opacity: 0;
      transform: scale(0.95) translateY(10px);
      transition: opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1), transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .ios-panel.show {
      opacity: 1;
      transform: scale(1) translateY(0);
    }

    /* 左右拉伸手柄 */
    .panel-resize-handle {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 10px;
      cursor: ew-resize;
      z-index: 10002;
    }

    .resize-handle-left {
      left: 0;
    }

    .resize-handle-right {
      right: 0;
    }

    .resize-handle-left:hover,
    .resize-handle-right:hover {
      background: rgba(0, 122, 255, 0.08);
    }

    /* 面板头部 */
    .panel-header {
      padding: 9px 10px 8px 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      border-bottom: 1px solid rgba(0, 0, 0, 0.05);
      cursor: move;
      user-select: none;
      box-sizing: border-box;
      min-width: 0;
    }

    .panel-logo {
      display: flex;
      align-items: center;
      gap: 5px;
      font-weight: 600;
      font-size: 13px;
      color: #1c1c1e;
      flex-shrink: 0;
      white-space: nowrap;
    }

    .panel-logo span {
      white-space: nowrap;
    }

    .panel-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      flex: 1;
      justify-content: flex-end;
    }

    .panel-select {
      background: rgba(15, 23, 42, 0.045);
      border: 1px solid rgba(15, 23, 42, 0.08);
      border-radius: 8px;
      padding: 3px 6px;
      font-size: 11.5px;
      color: #1e293b;
      outline: none;
      cursor: pointer;
      font-weight: 500;
      min-width: 0;
      max-width: 100%;
      text-overflow: ellipsis;
      white-space: nowrap;
      overflow: hidden;
      box-sizing: border-box;
      flex-shrink: 1;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .panel-select:hover {
      background: rgba(15, 23, 42, 0.08);
      border-color: rgba(15, 23, 42, 0.15);
    }

    #panel-target-lang {
      max-width: 78px;
      min-width: 48px;
      flex: 0 1 auto;
    }

    #panel-engine-select {
      max-width: 92px;
      min-width: 52px;
      flex: 0 1 auto;
    }

    #panel-model-select {
      max-width: 124px;
      min-width: 56px;
      flex: 1 1 auto;
    }

    .panel-close {
      border: none;
      background: transparent;
      color: #8e8e93;
      cursor: pointer;
      padding: 2px 5px;
      font-size: 13px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: background 0.15s ease, color 0.15s ease;
      flex-shrink: 0;
    }

    .panel-close:hover {
      background: rgba(0, 0, 0, 0.06);
      color: #1c1c1e;
    }

    .panel-icon-btn {
      border: none;
      background: transparent;
      color: #8e8e93;
      cursor: pointer;
      padding: 3px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s ease;
      flex-shrink: 0;
    }

    .panel-icon-btn:hover {
      background: rgba(0, 0, 0, 0.06);
      color: #007AFF;
    }

    .panel-icon-btn.active {
      background: rgba(0, 122, 255, 0.15);
      color: #007AFF;
    }

    .panel-icon-btn.starred {
      background: rgba(255, 149, 0, 0.15);
      color: #ff9500;
    }

    .panel-toolbar-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .panel-btn-group {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    /* 面板内容 */
    .panel-body {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      max-height: min(70vh, 560px);
      overflow-y: auto;
    }

    .panel-source-text {
      color: #8e8e93;
      font-size: 13px;
      line-height: 1.5;
      max-height: 90px;
      overflow-y: auto;
      word-break: break-word;
    }

    .panel-divider {
      height: 1px;
      background: rgba(0, 0, 0, 0.06);
      margin: 2px 0;
    }

    .panel-result-wrapper {
      position: relative;
      min-height: 48px;
    }

    .panel-result {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Times New Roman", "Cambria Math", sans-serif;
      font-size: 14.5px;
      line-height: 1.55;
      font-weight: 400;
      color: #1c1c1e;
      word-break: break-word;
      white-space: pre-wrap;
    }

    .panel-result.error {
      color: #ff3b30;
      font-size: 13px;
    }

    .panel-loader {
      display: inline-block;
      width: 18px;
      height: 18px;
      border: 2px solid rgba(0, 122, 255, 0.15);
      border-radius: 50%;
      border-top-color: #007AFF;
      animation: spin 0.8s linear infinite;
      position: absolute;
      top: 50%;
      left: 50%;
      margin-top: -9px;
      margin-left: -9px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    /* PDF 链接询问模态弹窗 */
    .ios-modal {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 200000;
    }

    .modal-overlay {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.15);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      animation: fadeIn 0.25s ease-out;
    }

    .modal-box {
      position: relative;
      width: 320px;
      border-radius: 20px;
      border: 1px solid rgba(255, 255, 255, 0.4);
      background: rgba(255, 255, 255, 0.85);
      backdrop-filter: blur(25px);
      -webkit-backdrop-filter: blur(25px);
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.15);
      padding: 24px;
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 12px;
      transform: scale(0.95);
      animation: modalPop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
      color: #1c1c1e;
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes modalPop {
      to { transform: scale(1); }
    }

    .modal-box h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }

    .modal-file-info {
      font-size: 12px;
      color: #007AFF;
      background: rgba(0, 122, 255, 0.08);
      padding: 6px 10px;
      border-radius: 8px;
      word-break: break-all;
      margin: 0;
    }

    .modal-desc {
      font-size: 13px;
      color: #636366;
      margin: 0;
      line-height: 1.4;
    }

    .modal-actions {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 6px;
    }

    .modal-btn {
      border: none;
      outline: none;
      padding: 12px;
      border-radius: 12px;
      font-size: 14.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.15s ease, transform 0.1s ease;
      background: rgba(0, 0, 0, 0.05);
      color: #1c1c1e;
    }

    .modal-btn:hover {
      background: rgba(0, 0, 0, 0.08);
    }

    .modal-btn:active {
      transform: scale(0.98);
    }

    .modal-btn.primary {
      background: linear-gradient(135deg, #0A84FF, #5E5CE6);
      color: white;
      font-weight: 600;
    }

    .modal-btn.primary:hover {
      opacity: 0.95;
    }

    /* 整页双语翻译悬浮控制胶囊 */
    .page-trans-bar {
      position: fixed;
      right: 18px;
      bottom: 18px;
      z-index: 10001;
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      max-width: calc(100vw - 24px);
      overflow: hidden;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.92);
      border: 1px solid rgba(15, 23, 42, 0.08);
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.06);
      backdrop-filter: blur(18px) saturate(180%);
      -webkit-backdrop-filter: blur(18px) saturate(180%);
      color: #1c1c1e;
      font-size: 12px;
      user-select: none;
    }

    .page-trans-status {
      font-weight: 500;
      color: #3a3a3c;
      white-space: nowrap;
      max-width: 150px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .page-trans-select {
      background: rgba(15, 23, 42, 0.05);
      border: 1px solid transparent;
      border-radius: 999px;
      padding: 3px 8px;
      font-size: 11.5px;
      color: #1c1c1e;
      font-weight: 500;
      outline: none;
      cursor: pointer;
      max-width: 88px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .page-trans-select:hover {
      background: rgba(15, 23, 42, 0.09);
      border-color: rgba(15, 23, 42, 0.12);
    }

    .page-trans-select.page-trans-model-select {
      max-width: 136px;
    }

    .page-trans-btn {
      border: none;
      border-radius: 999px;
      padding: 4px 9px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      background: rgba(0, 122, 255, 0.12);
      color: #007aff;
      white-space: nowrap;
      transition: background 0.15s ease;
    }

    .page-trans-btn:hover {
      background: rgba(0, 122, 255, 0.2);
    }

    .page-trans-close {
      border: none;
      background: transparent;
      color: #8e8e93;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      padding: 0;
    }

    .page-trans-close:hover {
      background: rgba(0, 0, 0, 0.06);
      color: #1c1c1e;
    }

    /* 深色模式适配 */
    @media (prefers-color-scheme: dark) {
      .ios-panel {
        background: rgba(30, 30, 32, 0.85);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #f2f2f7;
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
      }
      .panel-header {
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }
      .panel-logo {
        color: #f2f2f7;
      }
      .panel-select {
        background: rgba(255, 255, 255, 0.1);
        border-color: rgba(255, 255, 255, 0.14);
        color: #f2f2f7;
      }
      .panel-select:hover {
        background: rgba(255, 255, 255, 0.16);
        border-color: rgba(255, 255, 255, 0.24);
      }
      .panel-select option {
        background: #2c2c2e;
        color: #f2f2f7;
      }
      .panel-icon-btn:hover,
      .panel-close:hover {
        background: rgba(255, 255, 255, 0.12);
        color: #ffffff;
      }
      .panel-icon-btn.active {
        background: rgba(10, 132, 255, 0.25);
        color: #409cff;
      }
      .panel-source-text {
        color: #98989d;
      }
      .panel-result {
        color: #f2f2f7;
      }
      .panel-divider {
        background: rgba(255, 255, 255, 0.08);
      }
      .modal-box {
        background: rgba(35, 35, 38, 0.92);
        color: #f2f2f7;
        border: 1px solid rgba(255, 255, 255, 0.15);
      }
      .modal-desc {
        color: #98989d;
      }
      .modal-btn {
        background: rgba(255, 255, 255, 0.08);
        color: #f2f2f7;
      }
      .page-trans-bar {
        background: rgba(30, 30, 32, 0.9);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #f2f2f7;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
      }
      .page-trans-status {
        color: #e5e5ea;
      }
      .page-trans-select {
        background: rgba(255, 255, 255, 0.12);
        color: #f2f2f7;
      }
      .page-trans-select option {
        background: #2c2c2e;
        color: #f2f2f7;
      }
      .page-trans-btn {
        background: rgba(10, 132, 255, 0.24);
        color: #60a5fa;
      }
      .page-trans-close:hover {
        background: rgba(255, 255, 255, 0.12);
        color: #ffffff;
      }
    }
  `;
  shadowRoot.appendChild(style);

  // 3. 构建 DOM 骨架 (引入已处理的高清品牌 Logo)
  const brandLogoUrl = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
    ? chrome.runtime.getURL('icons/logo.png')
    : '/icons/logo.png';

  const container = document.createElement('div');
  container.className = 'ios-translate-root';
  container.innerHTML = `
    <button id="float-icon" class="ios-float-icon hidden" title="Translate FY 划词翻译">
      <img src="${brandLogoUrl}" alt="Translate FY" draggable="false" />
    </button>

    <div id="translate-panel" class="ios-panel hidden">
      <!-- 左右拉伸调整手柄 -->
      <div class="panel-resize-handle resize-handle-left" title="左右拖动调整宽度"></div>
      <div class="panel-resize-handle resize-handle-right" title="左右拖动调整宽度"></div>
      <div class="panel-header" id="panel-drag-handle">
        <div class="panel-logo">
          <img src="${brandLogoUrl}" width="16" height="16" alt="logo" style="border-radius:4px; display:block;" />
          <span data-i18n="content.panelBrand">翻译</span>
        </div>
        <div class="panel-actions">
          <select id="panel-target-lang" class="panel-select" title="目标语言" data-i18n-title="content.targetLangTitle"></select>
          <select id="panel-engine-select" class="panel-select">
            <option value="google">Google</option>
          </select>
          <select id="panel-model-select" class="panel-select hidden"></select>
          <button id="panel-pin-btn" class="panel-icon-btn" title="固定浮窗" data-i18n-title="content.pinTitle">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14v-2l-2-2V5a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v8l-2 2v2z"></path></svg>
          </button>
          <button id="panel-close-btn" class="panel-close" title="关闭" data-i18n-title="content.closeTitle">✕</button>
        </div>
      </div>
      <div class="panel-body">
        <div class="panel-toolbar-row">
          <span style="font-size:11.5px; color:#8e8e93; font-weight:500;" data-i18n="content.srcLabel">原文</span>
          <button id="panel-speak-src-btn" class="panel-icon-btn" title="朗读原文" data-i18n-title="content.speakSrcTitle">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
          </button>
        </div>
        <div class="panel-source-text" id="panel-source-text">...</div>
        <div class="panel-divider"></div>
        <div class="panel-toolbar-row">
          <span style="font-size:11.5px; color:#8e8e93; font-weight:500;" data-i18n="content.resLabel">译文</span>
          <div class="panel-btn-group">
            <button id="panel-bilingual-btn" class="panel-icon-btn active" title="专有名词双语备注：开启中（点击切换）" data-i18n="content.bilingualChip" style="font-size:10.5px; font-weight:600; width:auto; min-width:22px; padding:2px 6px; border-radius:6px;">双语</button>
            <button id="panel-speak-res-btn" class="panel-icon-btn" title="朗读译文" data-i18n-title="content.speakResTitle">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
            </button>
            <button id="panel-copy-res-btn" class="panel-icon-btn" title="复制译文" data-i18n-title="content.copyTitle">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            </button>
            <button id="panel-star-btn" class="panel-icon-btn" title="收藏到生词本" data-i18n-title="content.starTitle">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            </button>
          </div>
        </div>
        <div class="panel-result-wrapper">
          <div id="panel-result-text" class="panel-result">...</div>
          <div id="panel-loader" class="panel-loader hidden"></div>
        </div>
      </div>
    </div>

    <div id="page-trans-bar" class="page-trans-bar hidden">
      <img src="${brandLogoUrl}" width="16" height="16" alt="logo" style="border-radius:4px; display:block; flex-shrink:0;" />
      <span id="page-trans-status" class="page-trans-status" data-i18n="content.barReady">准备就绪</span>
      <select id="page-trans-engine" class="page-trans-select" title="切换整页翻译引擎" data-i18n-title="content.barEngineTitle">
        <option value="google">Google</option>
      </select>
      <select id="page-trans-model" class="page-trans-select page-trans-model-select hidden" title="切换具体模型" data-i18n-title="content.barModelTitle"></select>
      <select id="page-trans-lang" class="page-trans-select" title="切换整页目标语言" data-i18n-title="content.barLangTitle"></select>
      <button id="page-trans-toggle-btn" type="button" class="page-trans-btn" data-i18n="content.barHide">隐藏译文</button>
      <button id="page-trans-close-btn" type="button" class="page-trans-close" title="还原原文并退出" data-i18n-title="content.barCloseTitle">✕</button>
    </div>

    <div id="pdf-modal" class="ios-modal hidden">
      <div class="modal-overlay" id="pdf-modal-overlay"></div>
      <div class="modal-box">
        <h3 data-i18n="content.pdfTitle">打开 PDF 文件</h3>
        <p class="modal-file-info" id="pdf-link-display">file.pdf</p>
        <p class="modal-desc" data-i18n="content.pdfDesc">检测到 PDF 文档，您希望如何打开它？</p>
        <div class="modal-actions">
          <button id="pdf-opt-extension" class="modal-btn primary" data-i18n="content.pdfOptExt">用扩展翻译阅读</button>
          <button id="pdf-opt-native" class="modal-btn" data-i18n="content.pdfOptNative">浏览器原生打开</button>
          <button id="pdf-opt-download" class="modal-btn" data-i18n="content.pdfOptDownload">下载文件</button>
        </div>
      </div>
    </div>
  `;
  shadowRoot.appendChild(container);

  // 获取 DOM 引用
  const floatIcon = shadowRoot.getElementById('float-icon');
  const translatePanel = shadowRoot.getElementById('translate-panel');
  const panelTargetLang = shadowRoot.getElementById('panel-target-lang');
  const panelEngineSelect = shadowRoot.getElementById('panel-engine-select');
  const panelModelSelect = shadowRoot.getElementById('panel-model-select');
  const panelSourceText = shadowRoot.getElementById('panel-source-text');
  const panelResultText = shadowRoot.getElementById('panel-result-text');
  const panelLoader = shadowRoot.getElementById('panel-loader');
  const panelCloseBtn = shadowRoot.getElementById('panel-close-btn');
  const panelPinBtn = shadowRoot.getElementById('panel-pin-btn');
  const speakSrcBtn = shadowRoot.getElementById('panel-speak-src-btn');
  const speakResBtn = shadowRoot.getElementById('panel-speak-res-btn');
  const copyResBtn = shadowRoot.getElementById('panel-copy-res-btn');
  const panelStarBtn = shadowRoot.getElementById('panel-star-btn');
  const panelBilingualBtn = shadowRoot.getElementById('panel-bilingual-btn');
  const dragHandle = shadowRoot.getElementById('panel-drag-handle');
  const pageTransBar = shadowRoot.getElementById('page-trans-bar');
  const pageTransStatus = shadowRoot.getElementById('page-trans-status');
  const pageTransEngine = shadowRoot.getElementById('page-trans-engine');
  const pageTransModel = shadowRoot.getElementById('page-trans-model');
  const pageTransLang = shadowRoot.getElementById('page-trans-lang');
  const pageTransToggleBtn = shadowRoot.getElementById('page-trans-toggle-btn');
  const pageTransCloseBtn = shadowRoot.getElementById('page-trans-close-btn');

  const pdfModal = shadowRoot.getElementById('pdf-modal');
  const pdfLinkDisplay = shadowRoot.getElementById('pdf-link-display');
  const pdfOptExtension = shadowRoot.getElementById('pdf-opt-extension');
  const pdfOptNative = shadowRoot.getElementById('pdf-opt-native');
  const pdfOptDownload = shadowRoot.getElementById('pdf-opt-download');
  const pdfModalOverlay = shadowRoot.getElementById('pdf-modal-overlay');

  let currentSelectedText = '';
  let currentSelectionContext = '';
  let activePdfLink = '';
  let isDragging = false;
  let isPinned = false;
  let currentStreamPort = null;
  let lastRenderedPageModelKey = '';
  let activePageTransEngine = '';
  let activePageTransModel = '';
  let dragOffset = { x: 0, y: 0 };
  let cachedPdfAction = 'native';
  let currentUiLang = DEFAULT_UI_LANG;
  let refreshPageTransUi = null;

  function syncContentInteractiveTitles() {
    if (panelPinBtn) {
      panelPinBtn.title = t(isPinned ? 'content.unpinTitle' : 'content.pinTitle', currentUiLang);
    }
    if (panelBilingualBtn) {
      const isBilingual = panelBilingualBtn.classList.contains('active');
      panelBilingualBtn.title = t(isBilingual ? 'content.bilingualTitleOn' : 'content.bilingualTitleOff', currentUiLang);
    }
  }

  function applyContentUiLanguage(lang) {
    currentUiLang = normalizeUiLang(lang);
    applyI18nToRoot(shadowRoot, currentUiLang);
    syncContentInteractiveTitles();
    if (typeof refreshPageTransUi === 'function') {
      refreshPageTransUi();
    }
  }

  // 预热同步缓存 pdfAction 与界面语言
  chrome.storage.local.get({ pdfAction: 'native', [UI_LANG_KEY]: DEFAULT_UI_LANG }, (res) => {
    if (res && res.pdfAction) cachedPdfAction = res.pdfAction;
    applyContentUiLanguage(res ? res[UI_LANG_KEY] : DEFAULT_UI_LANG);
  });
  const handlePdfActionStorageChange = (changes, area) => {
    if (area === 'local' && changes.pdfAction) {
      cachedPdfAction = changes.pdfAction.newValue || 'native';
    }
  };
  chrome.storage.onChanged.addListener(handlePdfActionStorageChange);

  // 填充面板目标语言下拉
  if (panelTargetLang) {
    LANGUAGES.forEach(l => {
      const opt = document.createElement('option');
      opt.value = l.code;
      opt.textContent = l.label;
      panelTargetLang.appendChild(opt);
    });
    panelTargetLang.addEventListener('change', () => {
      if (currentSelectedText) {
        doTranslation(currentSelectedText, panelEngineSelect.value, panelTargetLang.value, panelModelSelect.value);
      }
    });
  }

  // 填充整页双语目标语言下拉
  if (pageTransLang) {
    LANGUAGES.forEach(l => {
      const opt = document.createElement('option');
      opt.value = l.code;
      opt.textContent = l.label;
      pageTransLang.appendChild(opt);
    });
  }

  // 浮窗左右拉伸逻辑
  const handleLeft = shadowRoot.querySelector('.resize-handle-left');
  const handleRight = shadowRoot.querySelector('.resize-handle-right');

  // 从 storage 读取并恢复用户偏好的浮窗宽度
  chrome.storage.local.get({ contentPanelWidth: 380 }, (res) => {
    if (res.contentPanelWidth && res.contentPanelWidth >= 330) {
      translatePanel.style.width = `${res.contentPanelWidth}px`;
    }
  });

  function initResize(e, direction) {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startWidth = translatePanel.offsetWidth;
    const startLeft = translatePanel.getBoundingClientRect().left;

    function onMouseMove(moveEvent) {
      let newWidth = startWidth;
      if (direction === 'right') {
        newWidth = startWidth + (moveEvent.clientX - startX);
      } else {
        newWidth = startWidth - (moveEvent.clientX - startX);
      }

      // 限制宽度范围：330px ~ 720px，确保顶部语言/引擎/模型选择器与固定/关闭按钮不拥挤换行
      newWidth = Math.max(330, Math.min(720, newWidth));
      translatePanel.style.width = `${newWidth}px`;

      if (direction === 'left') {
        const newLeft = startLeft + (startWidth - newWidth);
        if (newLeft >= 5) {
          translatePanel.style.left = `${newLeft}px`;
        }
      }
    }

    function onMouseUp() {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      chrome.storage.local.set({ contentPanelWidth: translatePanel.offsetWidth });
    }

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    document.body.style.cursor = 'ew-resize';
  }

  if (handleLeft) handleLeft.addEventListener('mousedown', (e) => initResize(e, 'left'));
  if (handleRight) handleRight.addEventListener('mousedown', (e) => initResize(e, 'right'));

  // 网页文本语义段落重构与断行清洗函数 (保留专业复合词连字符)
  function reconstructParagraphs(rawText) {
    if (!rawText || typeof rawText !== 'string') return '';
    let text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rawParagraphs = text.split(/\n\s*\n+/);
    const cleanParagraphs = rawParagraphs.map(paragraph => {
      const rawLines = paragraph.split('\n').map(l => l.trim()).filter(Boolean);
      if (rawLines.length === 0) return '';
      if (rawLines.length === 1) return rawLines[0];

      let merged = rawLines[0];
      for (let i = 1; i < rawLines.length; i++) {
        const prevLine = rawLines[i - 1];
        const currLine = rawLines[i];
        const isListItem = /^([-*•·]|(?:\d+|[a-zA-Z])[\.)])\s+/.test(currLine);
        if (isListItem) {
          merged += '\n' + currLine;
          continue;
        }

        // 连字符断行智能修复：若为合法学术复合词前缀（wild-, anti-, non-, state-），保留连字符；若为单纯拆字断行，合并为一个单词
        if (/([a-zA-Z]+)-$/.test(prevLine) && /^[a-zA-Z]/.test(currLine)) {
          const prefixMatch = prevLine.match(/([a-zA-Z]+)-$/);
          const prefix = prefixMatch ? prefixMatch[1].toLowerCase() : '';
          const knownCompounds = new Set(['self', 'non', 'co', 'anti', 'pre', 'post', 're', 'cross', 'multi', 'sub', 'inter', 'intra', 'wild', 'single', 'state', 'cell', 'binding', 'site', 'in']);
          if (knownCompounds.has(prefix)) {
            merged += currLine; // merged 已以 '-' 结尾，直接拼接保留连字符
          } else {
            merged = merged.slice(0, -1) + currLine; // 剥除断词连字符
          }
          continue;
        }

        const prevEndsCJK = /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]$/.test(merged);
        const currStartsCJK = /^[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/.test(currLine);
        if (prevEndsCJK && currStartsCJK) {
          merged += currLine;
        } else {
          merged += ' ' + currLine;
        }
      }
      return merged;
    });
    return cleanParagraphs.filter(Boolean).join('\n\n');
  }

  // AI 模型字典
  const AI_MODELS = { ...CONST_AI_MODELS };

  // 同步整页翻译浮条的二级模型下拉框（仅多模型引擎展示；渲染键未变时不重建 option，避免打断用户展开下拉选择）
  function syncPageTransModelSelect(engine, preferredModel = '', callback = null) {
    const models = Array.isArray(AI_MODELS[engine]) ? AI_MODELS[engine] : [];
    if (!pageTransModel || models.length === 0) {
      lastRenderedPageModelKey = '';
      if (pageTransModel) {
        pageTransModel.innerHTML = '';
        pageTransModel.classList.add('hidden');
      }
      if (callback) callback('');
      return;
    }

    const renderKey = `${engine}::${models.join('\u0001')}`;
    if (renderKey !== lastRenderedPageModelKey) {
      pageTransModel.innerHTML = '';
      models.forEach((m) => {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        pageTransModel.appendChild(opt);
      });
      lastRenderedPageModelKey = renderKey;
    }

    pageTransModel.classList.toggle('hidden', models.length <= 1);

    if (preferredModel && models.includes(preferredModel)) {
      if (pageTransModel.value !== preferredModel) {
        pageTransModel.value = preferredModel;
      }
      if (callback) callback(preferredModel);
      return;
    }

    const storageKey = `${engine}ActiveModel`;
    chrome.storage.local.get([storageKey], (res) => {
      const saved = res && res[storageKey];
      const chosen = (saved && models.includes(saved)) ? saved : models[0];
      if (pageTransModel.value !== chosen) {
        pageTransModel.value = chosen;
      }
      if (callback) callback(chosen);
    });
  }

  // 4. 动态加载可用引擎列表（通过后台安全查询，不向页面内容脚本暴露任何原始 API Key）
  function loadAvailableEngines(callback) {
    chrome.runtime.sendMessage({ action: 'getAvailableEngines' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.success) {
        if (callback) callback();
        return;
      }

      if (Array.isArray(res.glmModels) && res.glmModels.length > 0) AI_MODELS.glm = res.glmModels;
      if (Array.isArray(res.geminiModels) && res.geminiModels.length > 0) AI_MODELS.gemini = res.geminiModels;
      if (Array.isArray(res.deepseekModels) && res.deepseekModels.length > 0) AI_MODELS.deepseek = res.deepseekModels;

      const currentVal = panelEngineSelect.value;
      panelEngineSelect.innerHTML = '';

      const available = (res.engines || [
        { id: 'google', name: 'Google' },
        { id: 'bing', name: 'Bing' }
      ]).map(e => ({
        value: e.id,
        label: e.name.replace(/\s*\(免Key\)|\s*\(免费大模型\)|\s*\(大模型\)|\s*\(AI\)/g, '')
      }));

      available.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.value;
        opt.textContent = item.label;
        panelEngineSelect.appendChild(opt);
      });

      const availableValues = available.map(a => a.value);
      if (availableValues.includes(currentVal)) {
        panelEngineSelect.value = currentVal;
      } else {
        panelEngineSelect.value = 'google';
      }

      if (pageTransEngine) {
        const currentPageEng = pageTransEngine.value;
        pageTransEngine.innerHTML = '';
        available.forEach(item => {
          const optPage = document.createElement('option');
          optPage.value = item.value;
          optPage.textContent = item.label;
          pageTransEngine.appendChild(optPage);
        });
        const preferredPageEng = (activePageTransEngine && availableValues.includes(activePageTransEngine))
          ? activePageTransEngine
          : (availableValues.includes(currentPageEng) ? currentPageEng : 'google');
        pageTransEngine.value = preferredPageEng;
        syncPageTransModelSelect(preferredPageEng, activePageTransModel);
      }

      if (callback) callback();
    });
  }

  loadAvailableEngines();

  // 监听 storage 变更，仅当引擎或模型配置变更时刷新可用引擎列表（避免 tokenUsageStats 等高频写入导致抖动）
  const ENGINE_WATCH_KEYS = new Set([
    'glmApiKey', 'glmModels', 'geminiApiKey', 'geminiModels',
    'deepseekApiKey', 'deepseekModels', 'deeplApiKey', 'deeplEndpoint',
    'youdaoAppKey', 'youdaoAppSecret', 'customModels'
  ]);
  const handleEngineStorageChange = (changes, area) => {
    if (area && area !== 'local') return;
    if (changes[UI_LANG_KEY]) {
      applyContentUiLanguage(changes[UI_LANG_KEY].newValue);
    }
    if (Object.keys(changes).some(k => ENGINE_WATCH_KEYS.has(k))) {
      loadAvailableEngines();
    }
    if (changes.enableBilingualNotation && panelBilingualBtn) {
      const isBilingual = changes.enableBilingualNotation.newValue !== false;
      panelBilingualBtn.classList.toggle('active', isBilingual);
      syncContentInteractiveTitles();
    }
  };
  chrome.storage.onChanged.addListener(handleEngineStorageChange);

  // 读取偏好设置
  function getSettings(callback) {
    chrome.storage.local.get({
      enableSelectionTranslate: true,
      autoShowPanel: false,
      defaultTargetLang: 'zh-CN',
      defaultEngine: 'google',
      triggerMode: 'direct',
      translationPersona: DEFAULT_PERSONA,
      enableBilingualNotation: true
    }, (res) => {
      callback(res || {
        enableSelectionTranslate: true,
        autoShowPanel: false,
        defaultTargetLang: 'zh-CN',
        defaultEngine: 'google',
        triggerMode: 'direct',
        translationPersona: DEFAULT_PERSONA,
        enableBilingualNotation: true
      });
    });
  }

  // 高保真清洗提取网页选区文本与上下文 (剥离隐藏 MathML，规范上下标 Unicode)
  function extractCleanSelectedTextAndContext(selection) {
    if (!selection || selection.rangeCount === 0) return { text: '', context: '' };
    const range = selection.getRangeAt(0);

    const fragment = range.cloneContents();
    const div = document.createElement('div');
    div.appendChild(fragment);

    // 清理隐藏或辅助标签
    div.querySelectorAll('.katex-mathml, mjx-assistive-mml, script, style, noscript, svg, [aria-hidden="true"]').forEach(el => el.remove());

    const SUPERSCRIPTS = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', 'n': 'ⁿ' };
    const SUBSCRIPTS = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎' };

    div.querySelectorAll('sup').forEach(el => {
      const t = el.textContent.trim();
      if (/^[0-9+\-()n]+$/.test(t)) {
        el.textContent = t.split('').map(c => SUPERSCRIPTS[c] || c).join('');
      }
    });
    div.querySelectorAll('sub').forEach(el => {
      const t = el.textContent.trim();
      if (/^[0-9+\-()]+$/.test(t)) {
        el.textContent = t.split('').map(c => SUBSCRIPTS[c] || c).join('');
      }
    });

    const rawText = (div.innerText || div.textContent || selection.toString()).trim();
    const text = reconstructParagraphs(rawText);

    let context = '';
    try {
      let container = range.commonAncestorContainer;
      if (container.nodeType === Node.TEXT_NODE) container = container.parentNode;
      const blockEl = container.closest('p, article, section, blockquote, li, td, div') || container;
      if (blockEl && blockEl.textContent) {
        const blockText = blockEl.textContent.trim().replace(/\s+/g, ' ');
        if (blockText.length > text.length && blockText.length <= 600) {
          context = blockText;
        }
      }
    } catch (e) {}

    return { text, context };
  }

  // 鼠标划词监听
  const handleMouseUp = (e) => {
    // 忽略 Shadow DOM 自身内部的点击操作
    if (e.composedPath && e.composedPath().includes(host)) return;

    // 输入框与编辑器抑制
    const isEditable = e.target && (
      e.target.tagName === 'INPUT' ||
      e.target.tagName === 'TEXTAREA' ||
      e.target.isContentEditable ||
      (e.target.closest && e.target.closest('input, textarea, [contenteditable="true"], [role="textbox"], .monaco-editor'))
    );
    if (isEditable) return;

    setTimeout(() => {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;

      // 划选复制注入的网页双语译文时，不弹出划词悬浮图标
      const anchorEl = selection.anchorNode?.nodeType === 1 ? selection.anchorNode : selection.anchorNode?.parentElement;
      const focusEl = selection.focusNode?.nodeType === 1 ? selection.focusNode : selection.focusNode?.parentElement;
      if (anchorEl?.closest?.('[data-tfy-trans="1"]') && focusEl?.closest?.('[data-tfy-trans="1"]')) {
        return;
      }

      const { text, context } = extractCleanSelectedTextAndContext(selection);

      if (!text || text.length < 1 || text.length > 3000) {
        if (!translatePanel.classList.contains('show')) {
          hideIcon();
        }
        return;
      }

      currentSelectedText = text;
      currentSelectionContext = context;

      getSettings((settings) => {
        if (!settings.enableSelectionTranslate) return;

        // 快捷键触发控制
        if (settings.triggerMode === 'alt' && !e.altKey) return;
        if (settings.triggerMode === 'ctrl' && !(e.ctrlKey || e.metaKey)) return;

        if (!selection || selection.rangeCount === 0) return;
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;

        const posX = rect.right + 6;
        const posY = rect.bottom + 6;

        if (settings.autoShowPanel) {
          showPanel(posX, posY, text, settings.defaultEngine, settings.defaultTargetLang);
        } else {
          showIcon(posX, posY);
        }
      });
    }, 25);
  };
  document.addEventListener('mouseup', handleMouseUp);

  // 点击其它区域隐藏翻译组件
  const handleMouseDown = (e) => {
    const isClickedInsideHost = e.target === host || (e.composedPath && e.composedPath().includes(host)) || host.contains(e.target);
    if (isClickedInsideHost) return;

    if (!floatIcon.classList.contains('hidden')) {
      hideIcon();
    }
    if (!isPinned && translatePanel.classList.contains('show')) {
      hidePanel();
    }
  };
  document.addEventListener('mousedown', handleMouseDown);

  function showIcon(x, y) {
    const safeX = Math.max(10, Math.min(x, window.innerWidth - 44));
    const safeY = Math.max(10, Math.min(y, window.innerHeight - 44));

    floatIcon.style.left = `${safeX}px`;
    floatIcon.style.top = `${safeY}px`;
    floatIcon.classList.remove('hidden');
    floatIcon.getBoundingClientRect();
    floatIcon.classList.add('show');
  }

  function hideIcon() {
    floatIcon.classList.remove('show');
    setTimeout(() => {
      if (!floatIcon.classList.contains('show')) {
        floatIcon.classList.add('hidden');
      }
    }, 150);
  }

  function showPanel(x, y, text, engine, targetLang) {
    hideIcon();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    
    // 若面板已处于固定展示状态，保持当前位置不跳动
    if (!isPinned || !translatePanel.classList.contains('show')) {
      const panelWidth = translatePanel.offsetWidth || parseInt(translatePanel.style.width, 10) || 380;
      const panelHeight = translatePanel.offsetHeight || 220;
      const safeX = Math.max(10, Math.min(x, window.innerWidth - panelWidth - 16));
      const safeY = Math.max(10, Math.min(y, window.innerHeight - panelHeight - 16));

      translatePanel.style.left = `${safeX}px`;
      translatePanel.style.top = `${safeY}px`;
    }
    
    panelSourceText.textContent = text;
    
    loadAvailableEngines(() => {
      const availableValues = Array.from(panelEngineSelect.options).map(o => o.value);
      const chosenEngine = availableValues.includes(engine) ? engine : (availableValues[0] || 'google');
      panelEngineSelect.value = chosenEngine;

      if (panelTargetLang && targetLang) {
        panelTargetLang.value = targetLang;
      }
      
      // 更新模型二级选择器状态
      updateModelSelect(chosenEngine, () => {
        const activeModel = panelModelSelect.value;
        translatePanel.classList.remove('hidden');
        translatePanel.getBoundingClientRect();
        translatePanel.classList.add('show');
        getSettings((settings) => {
          if (panelBilingualBtn) {
            const isBilingual = settings.enableBilingualNotation !== false;
            panelBilingualBtn.classList.toggle('active', isBilingual);
            syncContentInteractiveTitles();
          }
          const chosenTarget = (panelTargetLang && panelTargetLang.value) || targetLang || settings.defaultTargetLang || 'zh-CN';
          doTranslation(text, chosenEngine, chosenTarget, activeModel);
        });
      });
    });
  }

  function hidePanel() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (currentStreamPort) {
      try { currentStreamPort.disconnect(); } catch (e) {}
      currentStreamPort = null;
    }
    translatePanel.classList.remove('show');
    setTimeout(() => {
      if (!translatePanel.classList.contains('show')) {
        translatePanel.classList.add('hidden');
      }
    }, 250);
  }

  // 更新模型二级下拉选择器
  function updateModelSelect(engine, callback) {
    panelModelSelect.innerHTML = '';
    
    if (AI_MODELS[engine]) {
      const models = AI_MODELS[engine];

      models.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        panelModelSelect.appendChild(opt);
      });
      
      const storageKey = `${engine}ActiveModel`;
      chrome.storage.local.get([storageKey], (res) => {
        if (res[storageKey] && models.includes(res[storageKey])) {
          panelModelSelect.value = res[storageKey];
        } else if (models.length > 0) {
          panelModelSelect.value = models[0];
        }
        panelModelSelect.classList.remove('hidden');
        if (callback) callback();
      });
    } else {
      panelModelSelect.classList.add('hidden');
      if (callback) callback();
    }
  }

  // 本地生词本与历史持久化存储 (不覆盖已有星标状态)
  function saveVocabularyRecord(word, translation, engine, isStarred = null) {
    if (!word || !translation) return;
    chrome.storage.local.get({ vocabularyHistory: [] }, (res) => {
      let list = Array.isArray(res.vocabularyHistory) ? res.vocabularyHistory : [];
      const cleanWord = word.trim();
      const existingIndex = list.findIndex(item => item.word.toLowerCase() === cleanWord.toLowerCase());
      if (existingIndex >= 0) {
        list[existingIndex].translation = translation.trim();
        list[existingIndex].engine = engine;
        list[existingIndex].timestamp = Date.now();
        if (typeof isStarred === 'boolean') {
          list[existingIndex].starred = isStarred;
        }
      } else {
        list.unshift({
          id: Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          word: cleanWord,
          translation: translation.trim(),
          engine: engine,
          timestamp: Date.now(),
          starred: isStarred === true,
          url: window.location.href
        });
        if (list.length > 2000) {
          const starred = list.filter(item => item.starred);
          const unstarred = list.filter(item => !item.starred);
          list = [...starred, ...unstarred.slice(0, 2000 - starred.length)];
        }
      }
      chrome.storage.local.set({ vocabularyHistory: list });
    });
  }

  let translateSeq = 0;

  // 发起翻译请求 (支持长连接 SSE 逐字打字机流式输出与单词权威定名即时命中)
  function doTranslation(text, engine, targetLang, modelName) {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    const seq = ++translateSeq;

    // 检查历史收藏状态
    chrome.storage.local.get({ vocabularyHistory: [] }, (res) => {
      if (seq !== translateSeq) return;
      const list = res.vocabularyHistory || [];
      const cleanWord = (text || '').trim().toLowerCase();
      const existing = list.find(item => (item.word || '').trim().toLowerCase() === cleanWord);
      const alreadyStarred = Boolean(existing && existing.starred);
      if (panelStarBtn) {
        panelStarBtn.classList.toggle('starred', alreadyStarred);
        panelStarBtn.style.color = alreadyStarred ? '#ff9500' : '';
      }
    });

    if (currentStreamPort) {
      try { currentStreamPort.disconnect(); } catch (e) {}
      currentStreamPort = null;
    }

    panelLoader.classList.remove('hidden');
    panelResultText.classList.add('hidden');
    panelResultText.classList.remove('error');
    panelResultText.textContent = '';

    let streamedText = '';
    let isFinished = false;

    getSettings((settings) => {
      if (seq !== translateSeq) return;
      const activePersona = settings.translationPersona || DEFAULT_PERSONA;
      const enableBilingual = settings.enableBilingualNotation !== false;

      try {
        const port = chrome.runtime.connect({ name: 'translate-stream' });
        currentStreamPort = port;
        port.postMessage({
          text: text,
          context: currentSelectionContext,
          engine: engine,
          targetLang: targetLang,
          model: modelName,
          persona: activePersona,
          enableBilingualNotation: enableBilingual,
          isSelection: true
        });

        port.onMessage.addListener((msg) => {
          if (seq !== translateSeq) return;
          if (msg.type === 'start') {
            panelLoader.classList.add('hidden');
            panelResultText.classList.remove('hidden');
            panelResultText.textContent = '';
          } else if (msg.type === 'chunk') {
            panelLoader.classList.add('hidden');
            panelResultText.classList.remove('hidden');
            streamedText += msg.delta;
            panelResultText.textContent = streamedText;
          } else if (msg.type === 'done') {
            isFinished = true;
            panelLoader.classList.add('hidden');
            panelResultText.classList.remove('hidden');
            const finalText = msg.fullText || streamedText;
            panelResultText.textContent = finalText;
            saveVocabularyRecord(text, finalText, engine, null);
            if (currentStreamPort === port) {
              try { port.disconnect(); } catch (e) {}
              currentStreamPort = null;
            }
          } else if (msg.type === 'error') {
            isFinished = true;
            panelLoader.classList.add('hidden');
            panelResultText.classList.remove('hidden');
            panelResultText.textContent = `出错: ${msg.error}`;
            panelResultText.classList.add('error');
            if (currentStreamPort === port) {
              try { port.disconnect(); } catch (e) {}
              currentStreamPort = null;
            }
          }
        });

        port.onDisconnect.addListener(() => {
          if (currentStreamPort === port) {
            currentStreamPort = null;
          }
          if (seq === translateSeq && !isFinished) {
            panelLoader.classList.add('hidden');
            panelResultText.classList.remove('hidden');
            if (!streamedText) {
              panelResultText.textContent = '出错: 连接已断开，请重试';
              panelResultText.classList.add('error');
            }
          }
        });
      } catch (err) {
        // 兼容环境异常降级回退
        chrome.runtime.sendMessage({
          action: 'translate',
          text: text,
          context: currentSelectionContext,
          engine: engine,
          targetLang: targetLang,
          model: modelName,
          persona: activePersona,
          enableBilingualNotation: enableBilingual,
          isSelection: true
        }, (response) => {
          if (seq !== translateSeq) return;
          panelLoader.classList.add('hidden');
          panelResultText.classList.remove('hidden');

          if (!response) {
            panelResultText.textContent = '翻译超时或服务未响应';
            panelResultText.classList.add('error');
            return;
          }

          if (response.success) {
            panelResultText.textContent = response.translation;
            panelResultText.classList.remove('error');
            saveVocabularyRecord(text, response.translation, engine, null);
          } else {
            panelResultText.textContent = `出错: ${response.error}`;
            panelResultText.classList.add('error');
          }
        });
      }
    });
  }

  // 点击悬浮图标触发翻译
  floatIcon.addEventListener('click', (e) => {
    e.stopPropagation();
    const rect = floatIcon.getBoundingClientRect();
    const x = rect.left;
    const y = rect.bottom + 6;
    getSettings((settings) => {
      showPanel(x, y, currentSelectedText, settings.defaultEngine, settings.defaultTargetLang);
    });
  });

  // 面板关闭按钮
  panelCloseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hidePanel();
  });

  // 浮窗常驻固定
  panelPinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    isPinned = !isPinned;
    panelPinBtn.classList.toggle('active', isPinned);
    syncContentInteractiveTitles();
  });

  // 专有名词双语对照开关
  if (panelBilingualBtn) {
    panelBilingualBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      getSettings((settings) => {
        const nextVal = !(settings.enableBilingualNotation !== false);
        chrome.storage.local.set({ enableBilingualNotation: nextVal }, () => {
          panelBilingualBtn.classList.toggle('active', nextVal);
          syncContentInteractiveTitles();
          if (currentSelectedText && !translatePanel.classList.contains('hidden')) {
            const activeModel = panelModelSelect ? panelModelSelect.value : '';
            const chosenTarget = (panelTargetLang && panelTargetLang.value) || settings.defaultTargetLang || 'zh-CN';
            doTranslation(currentSelectedText, panelEngineSelect.value, chosenTarget, activeModel);
          }
        });
      });
    });
  }

  // TTS 语音朗读
  function speakText(text, langHint = '') {
    if (!text || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = detectTtsLang(text, langHint);
    window.speechSynthesis.speak(utterance);
  }

  speakSrcBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    speakText(panelSourceText.textContent);
  });

  speakResBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const chosenTarget = (panelTargetLang && panelTargetLang.value) || 'zh-CN';
    speakText(panelResultText.textContent, chosenTarget);
  });

  // 复制译文 (附带非 HTTPS 环境兜底)
  copyResBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const text = panelResultText.textContent;
    if (!text || panelResultText.classList.contains('error')) return;
    const onCopied = () => {
      copyResBtn.style.color = '#34c759';
      setTimeout(() => {
        copyResBtn.style.color = '';
      }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onCopied).catch(() => {});
    } else {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        onCopied();
      } catch (err) {}
    }
  });

  // 收藏到生词本
  if (panelStarBtn) {
    panelStarBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const word = currentSelectedText;
      const trans = panelResultText.textContent;
      if (!word || !trans || panelResultText.classList.contains('error')) return;

      const isStarred = panelStarBtn.classList.toggle('starred');
      panelStarBtn.style.color = isStarred ? '#ff9500' : '';
      saveVocabularyRecord(word, trans, panelEngineSelect.value, isStarred);
    });
  }

  // 面板内切换引擎
  panelEngineSelect.addEventListener('change', () => {
    const engine = panelEngineSelect.value;
    updateModelSelect(engine, () => {
      getSettings((settings) => {
        const chosenTarget = (panelTargetLang && panelTargetLang.value) || settings.defaultTargetLang;
        doTranslation(currentSelectedText, engine, chosenTarget, panelModelSelect.value);
      });
    });
  });

  // 面板内切换模型
  panelModelSelect.addEventListener('change', () => {
    const engine = panelEngineSelect.value;
    const model = panelModelSelect.value;
    
    // 保存当前选中的模型为该引擎的活跃模型
    const storageKey = `${engine}ActiveModel`;
    chrome.storage.local.set({ [storageKey]: model });

    getSettings((settings) => {
      const chosenTarget = (panelTargetLang && panelTargetLang.value) || settings.defaultTargetLang;
      doTranslation(currentSelectedText, engine, chosenTarget, model);
    });
  });

  // 整页双语对照翻译控制器与悬浮胶囊状态同步
  const pageTranslator = createPageTranslator({
    getConfig: () => new Promise((resolve) => {
      chrome.storage.local.get({
        defaultEngine: 'google',
        defaultTargetLang: 'zh-CN',
        translationPersona: DEFAULT_PERSONA,
        glmActiveModel: 'glm-4-flash',
        geminiActiveModel: 'gemini-2.0-flash',
        deepseekActiveModel: 'deepseek-chat'
      }, (res) => {
        const eng = res.defaultEngine || 'google';
        const models = Array.isArray(AI_MODELS[eng]) ? AI_MODELS[eng] : [];
        const savedModel = eng === 'glm'
          ? res.glmActiveModel
          : (eng === 'gemini' ? res.geminiActiveModel : (eng === 'deepseek' ? res.deepseekActiveModel : ''));
        const activeModel = models.length > 0
          ? (models.includes(savedModel) ? savedModel : models[0])
          : (savedModel || '');
        resolve({
          engine: eng,
          model: activeModel || '',
          targetLang: res.defaultTargetLang || 'zh-CN',
          persona: res.translationPersona || DEFAULT_PERSONA
        });
      });
    }),
    requestBatch: ({ items, engine, model, targetLang, persona }) => new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({
        action: 'translateBatch',
        items,
        engine,
        model,
        targetLang,
        persona
      }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (!response || !response.success) {
          reject(new Error((response && response.error) || '页面批量翻译请求失败'));
        } else {
          resolve(response.translations || []);
        }
      });
    }),
    onStateChange: (state) => {
      if (!pageTransBar) return;
      pageTransBar.classList.toggle('hidden', !state.active);
      if (!state.active) {
        activePageTransEngine = '';
        activePageTransModel = '';
        return;
      }

      activePageTransEngine = state.engine || 'google';
      activePageTransModel = state.model || '';

      if (pageTransEngine && state.engine && pageTransEngine.value !== state.engine && Array.from(pageTransEngine.options).some(o => o.value === state.engine)) {
        pageTransEngine.value = state.engine;
      }

      syncPageTransModelSelect(activePageTransEngine, activePageTransModel);

      if (pageTransLang && state.targetLang && pageTransLang.value !== state.targetLang) {
        pageTransLang.value = state.targetLang;
      }

      renderPageTransBarStatus(state);
    }
  });

  function renderPageTransBarStatus(state) {
    if (!state) return;
    if (pageTransToggleBtn) {
      pageTransToggleBtn.textContent = t(state.visible ? 'content.barHide' : 'content.barShow', currentUiLang);
    }
    if (!pageTransStatus) return;
    if (state.fatalError) {
      pageTransStatus.style.color = '#ef4444';
      pageTransStatus.textContent = t('content.barPaused', currentUiLang, { error: state.fatalError });
      pageTransStatus.title = state.fatalError;
    } else if (!state.visible) {
      pageTransStatus.style.color = '';
      pageTransStatus.textContent = t('content.barHidden', currentUiLang);
      pageTransStatus.title = '';
    } else if (state.translating) {
      pageTransStatus.style.color = '';
      pageTransStatus.textContent = t('content.barTranslating', currentUiLang, {
        done: state.translatedCount,
        total: state.totalCount
      });
      pageTransStatus.title = '';
    } else {
      pageTransStatus.style.color = '';
      pageTransStatus.textContent = state.failedCount > 0
        ? t('content.barEnabledFail', currentUiLang, { done: state.translatedCount, failed: state.failedCount })
        : t('content.barEnabled', currentUiLang, { done: state.translatedCount });
      pageTransStatus.title = '';
    }
  }

  refreshPageTransUi = () => {
    const st = pageTranslator.getState();
    if (st && st.active) renderPageTransBarStatus(st);
  };

  if (pageTransToggleBtn) {
    pageTransToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = pageTranslator.getState();
      pageTranslator.setVisible(!st.visible);
    });
  }

  if (pageTransLang) {
    pageTransLang.addEventListener('change', (e) => {
      e.stopPropagation();
      const chosenEng = (pageTransEngine && pageTransEngine.value) || activePageTransEngine || 'google';
      const chosenModel = (pageTransModel && !pageTransModel.classList.contains('hidden') && pageTransModel.value)
        ? pageTransModel.value
        : (activePageTransModel || '');
      pageTranslator.start({
        engine: chosenEng,
        model: chosenModel,
        targetLang: pageTransLang.value
      });
    });
  }

  if (pageTransEngine) {
    pageTransEngine.addEventListener('change', (e) => {
      e.stopPropagation();
      const chosenEng = pageTransEngine.value || 'google';
      syncPageTransModelSelect(chosenEng, '', (resolvedModel) => {
        const nextOverride = { engine: chosenEng, model: resolvedModel || '' };
        if (pageTransLang && pageTransLang.value) nextOverride.targetLang = pageTransLang.value;
        pageTranslator.start(nextOverride);
      });
    });
  }

  if (pageTransModel) {
    pageTransModel.addEventListener('change', (e) => {
      e.stopPropagation();
      const chosenEng = (pageTransEngine && pageTransEngine.value) || activePageTransEngine || 'google';
      const chosenModel = pageTransModel.value || '';
      if (chosenEng && chosenModel) {
        chrome.storage.local.set({ [`${chosenEng}ActiveModel`]: chosenModel });
      }
      const nextOverride = { engine: chosenEng, model: chosenModel };
      if (pageTransLang && pageTransLang.value) nextOverride.targetLang = pageTransLang.value;
      pageTranslator.start(nextOverride);
    });
  }

  if (pageTransCloseBtn) {
    pageTransCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      pageTranslator.restore();
    });
  }

  // 右键菜单唤起监听
  const messageListener = (message, sender, sendResponse) => {
    if (message.action === 'showSelectionTranslatePopup') {
      currentSelectedText = message.text;
      const x = Math.max(20, Math.round((window.innerWidth - 360) / 2));
      const y = Math.max(40, Math.round(window.innerHeight / 4));
      getSettings((settings) => {
        showPanel(x, y, message.text, settings.defaultEngine, settings.defaultTargetLang);
      });
      sendResponse({ status: 'ok' });
    } else if (message.action === 'togglePageBilingualTranslate') {
      pageTranslator.toggle();
      sendResponse({ status: 'ok' });
    }
  };
  chrome.runtime.onMessage.addListener(messageListener);

  // 面板拖拽逻辑
  dragHandle.addEventListener('mousedown', (e) => {
    if (e.target.closest('.panel-actions')) return;
    
    isDragging = true;
    const rect = translatePanel.getBoundingClientRect();
    dragOffset.x = e.clientX - rect.left;
    dragOffset.y = e.clientY - rect.top;
    
    document.body.style.cursor = 'move';
    e.preventDefault();
  });

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    const panelWidth = translatePanel.offsetWidth || 360;
    const panelHeight = translatePanel.offsetHeight || 220;
    const posX = Math.max(5, Math.min(window.innerWidth - panelWidth - 5, e.clientX - dragOffset.x));
    const posY = Math.max(5, Math.min(window.innerHeight - panelHeight - 5, e.clientY - dragOffset.y));
    
    translatePanel.style.left = `${posX}px`;
    translatePanel.style.top = `${posY}px`;
  };
  document.addEventListener('mousemove', handleMouseMove);

  const handleDragMouseUp = () => {
    if (isDragging) {
      isDragging = false;
      document.body.style.cursor = '';
    }
  };
  document.addEventListener('mouseup', handleDragMouseUp);

  // PDF 链接拦截功能 (同步精确拦截，彻底根除异步 defaultPrevented 失效)
  const handlePdfLinkClick = (e) => {
    const link = e.target.closest('a');
    if (!link) return;

    const href = link.href;
    if (href) {
      const cleanHref = href.split('?')[0].split('#')[0].toLowerCase();
      if (cleanHref.endsWith('.pdf') || href.toLowerCase().includes('/pdf/')) {
        if (cachedPdfAction === 'ask') {
          e.preventDefault();
          activePdfLink = href;
          pdfLinkDisplay.textContent = decodeURIComponent(cleanHref.substring(cleanHref.lastIndexOf('/') + 1) || 'document.pdf');
          pdfModal.classList.remove('hidden');
        } else if (cachedPdfAction === 'extension') {
          e.preventDefault();
          const viewerUrl = chrome.runtime.getURL('pdf_viewer.html') + '?file=' + encodeURIComponent(href);
          window.open(viewerUrl, '_blank');
        }
      }
    }
  };
  document.addEventListener('click', handlePdfLinkClick);

  // PDF Modal 交互处理
  pdfOptExtension.addEventListener('click', () => {
    const viewerUrl = chrome.runtime.getURL('pdf_viewer.html') + '?file=' + encodeURIComponent(activePdfLink);
    window.open(viewerUrl, '_blank');
    pdfModal.classList.add('hidden');
  });

  pdfOptNative.addEventListener('click', () => {
    window.open(activePdfLink, '_blank');
    pdfModal.classList.add('hidden');
  });

  pdfOptDownload.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = activePdfLink;
    const cleanUrl = (activePdfLink || '').split('?')[0].split('#')[0];
    const rawName = cleanUrl.substring(cleanUrl.lastIndexOf('/') + 1);
    let safeName = 'document.pdf';
    if (rawName) {
      try {
        safeName = decodeURIComponent(rawName);
      } catch (err) {
        safeName = rawName;
      }
    }
    a.download = safeName;
    a.click();
    pdfModal.classList.add('hidden');
  });

  pdfModalOverlay.addEventListener('click', () => {
    pdfModal.classList.add('hidden');
  });

  // 快捷键控制（Alt+Shift+T 切换双语整页翻译 / Escape 关闭浮层）
  const handleKeyDown = (e) => {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyT') {
      const target = e.target;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
      e.preventDefault();
      pageTranslator.toggle();
      return;
    }
    if (e.key === 'Escape') {
      if (!pdfModal.classList.contains('hidden')) {
        pdfModal.classList.add('hidden');
      }
      if (translatePanel.classList.contains('show') && !isPinned) {
        hidePanel();
      }
      if (!floatIcon.classList.contains('hidden')) {
        hideIcon();
      }
    }
  };
  document.addEventListener('keydown', handleKeyDown);

  // 实例清理钩子 (支持插件热重载与无刷新重注，彻底移除全部事件与 Storage 监听器)
  window.__iosTranslateCleanup = () => {
    try { pageTranslator.destroy(); } catch (e) {}
    try { host.remove(); } catch (e) {}
    document.removeEventListener('mouseup', handleMouseUp);
    document.removeEventListener('mousedown', handleMouseDown);
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleDragMouseUp);
    document.removeEventListener('click', handlePdfLinkClick);
    document.removeEventListener('keydown', handleKeyDown);
    try {
      chrome.runtime.onMessage.removeListener(messageListener);
      chrome.storage.onChanged.removeListener(handlePdfActionStorageChange);
      chrome.storage.onChanged.removeListener(handleEngineStorageChange);
    } catch (e) {}
  };
})();
