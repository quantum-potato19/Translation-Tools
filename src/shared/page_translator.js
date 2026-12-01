// 网页内双语对照翻译引擎 (Immersive Bilingual Page Translator)
// 约束：纯工具函数可直接在 Node ESM 中测试；DOM 交互仅在浏览器运行态触发。

const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'CANVAS', 'SVG', 'MATH',
  'CODE', 'PRE', 'KBD', 'SAMP', 'VAR', 'TEXTAREA', 'INPUT', 'SELECT',
  'OPTION', 'BUTTON', 'VIDEO', 'AUDIO', 'IMG', 'PICTURE', 'SOURCE',
  'OBJECT', 'EMBED', 'HEAD', 'META', 'LINK', 'TITLE', 'MAP', 'AREA',
  'TEMPLATE', 'DIALOG', 'HR', 'BR', 'WBR', 'PARAM', 'TRACK'
]);

const BLOCK_SEMANTIC_TAGS = new Set([
  'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE',
  'FIGCAPTION', 'DT', 'DD', 'TD', 'TH', 'SUMMARY', 'CAPTION'
]);

const CONTAINER_CANDIDATE_TAGS = new Set([
  'DIV', 'ARTICLE', 'SECTION', 'MAIN', 'HEADER', 'FOOTER', 'ASIDE', 'SPAN', 'LABEL', 'A'
]);

const INLINE_TAGS = new Set([
  'A', 'ABBR', 'ACRONYM', 'B', 'BDI', 'BDO', 'BIG', 'CITE', 'DATA',
  'DEL', 'DFN', 'EM', 'FONT', 'I', 'INS', 'MARK', 'Q', 'S', 'SMALL',
  'SPAN', 'STRONG', 'SUB', 'SUP', 'TIME', 'TT', 'U', 'BR', 'WBR'
]);

const FATAL_ERROR_RE = /硬限制|熔断|未配置|401|403|Unauthorized|Insufficient Quota|额度不足/i;

export function isFatalTranslationError(msg) {
  return FATAL_ERROR_RE.test(String(msg || ''));
}

/**
 * 判断一段提取出的网页文本是否应跳过翻译（纯数字、符号、URL、邮箱、或已为目标语言）
 */
export function shouldSkipPageText(rawText, targetLang = 'zh-CN') {
  if (!rawText || typeof rawText !== 'string') return true;
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (text.length < 2) return true;

  // 纯数字、标点、货币、百分比、日期、版本号
  if (/^[\d\s.,:%$€£¥+\-–—/\\()[\]{}|•·@#*&^~`'"""''!?<>≤≥=°±×÷]+$/.test(text)) {
    return true;
  }

  // 纯 URL / 域名 / 邮箱 / 社交账号
  if (/^(?:https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|@[\w.-]+)$/i.test(text)) {
    return true;
  }

  // 极短缩写或无字母/汉字字符
  const meaningfulChars = text.replace(/[\s\d.,:%$€£¥+\-–—/\\()[\]{}|•·@#*&^~`'"""''!?<>≤≥=°±×÷]/g, '');
  if (meaningfulChars.length < 2) return true;

  const lang = String(targetLang || 'zh-CN').toLowerCase();

  // 目标为中文：若汉字占比已 >= 45%，视为已是中文内容，跳过避免重复翻译浪费额度
  if (lang.startsWith('zh')) {
    const cjkMatches = meaningfulChars.match(/[\u4e00-\u9fff]/g);
    const cjkCount = cjkMatches ? cjkMatches.length : 0;
    const kanaMatches = meaningfulChars.match(/[\u3040-\u30ff]/g);
    const kanaCount = kanaMatches ? kanaMatches.length : 0;
    if (kanaCount === 0 && cjkCount / meaningfulChars.length >= 0.45) {
      return true;
    }
  } else if (lang === 'en') {
    const nonLatin = meaningfulChars.match(/[^\u0000-\u024f]/g);
    if (!nonLatin || nonLatin.length / meaningfulChars.length < 0.08) {
      return true;
    }
  } else if (lang === 'ja') {
    const jaMatches = meaningfulChars.match(/[\u3040-\u30ff]/g);
    if (jaMatches && jaMatches.length / meaningfulChars.length >= 0.25) {
      return true;
    }
  } else if (lang === 'ko') {
    const koMatches = meaningfulChars.match(/[\uac00-\ud7af]/g);
    if (koMatches && koMatches.length / meaningfulChars.length >= 0.4) {
      return true;
    }
  }

  return false;
}

/**
 * 将待翻译节点按条目上限与总字符上限切分为批次，兼顾速度与上下文限制
 */
export function chunkTranslationItems(items, maxItems = 8, maxChars = 1600) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const batches = [];
  let current = [];
  let currentChars = 0;

  for (const item of items) {
    const len = (item && item.text ? item.text.length : 0);
    if (current.length > 0 && (current.length >= maxItems || (currentChars + len) > maxChars)) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(item);
    currentChars += len;
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

const PAGE_STYLE_ID = 'tfy-page-bilingual-style';
const PAGE_STYLE_CSS = `
  .tfy-bilingual-trans {
    display: block !important;
    margin-top: 0.34em !important;
    margin-bottom: 0.14em !important;
    color: inherit !important;
    opacity: 0.88 !important;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif !important;
    font-size: 0.95em !important;
    font-weight: inherit !important;
    font-style: inherit !important;
    line-height: 1.58 !important;
    letter-spacing: normal !important;
    text-transform: none !important;
    text-decoration: none !important;
    word-break: break-word !important;
    white-space: normal !important;
    user-select: text !important;
    transition: opacity 0.2s ease !important;
  }

  .tfy-bilingual-trans.tfy-bilingual-loading {
    opacity: 0.45 !important;
    font-size: 0.85em !important;
    font-style: normal !important;
    font-weight: 400 !important;
  }

  .tfy-bilingual-trans.tfy-bilingual-error {
    opacity: 0.72 !important;
    font-size: 0.82em !important;
    font-style: normal !important;
    font-weight: 400 !important;
    color: #ef4444 !important;
    cursor: pointer !important;
  }

  .tfy-bilingual-host-unclamp {
    -webkit-line-clamp: unset !important;
    max-height: none !important;
    overflow: visible !important;
  }

  html.tfy-hide-trans .tfy-bilingual-trans {
    display: none !important;
  }
`;

function ensurePageStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(PAGE_STYLE_ID)) return;
  const styleEl = document.createElement('style');
  styleEl.id = PAGE_STYLE_ID;
  styleEl.textContent = PAGE_STYLE_CSS;
  (document.head || document.documentElement).appendChild(styleEl);
}

function removePageStyles() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(PAGE_STYLE_ID);
  if (el) el.remove();
}

function isElementIgnored(el) {
  if (!el || el.nodeType !== 1) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.id === 'ios-translate-shadow-host') return true;
  if (el.hasAttribute('data-tfy-trans')) return true;
  if (el.getAttribute('translate') === 'no' || el.classList.contains('notranslate')) return true;
  if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  return false;
}

function isElementVisible(el) {
  try {
    const style = window.getComputedStyle(el);
    if (!style) return false;
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    if (style.display !== 'contents') {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

function extractCleanElementText(el) {
  const clone = el.cloneNode(true);
  clone.querySelectorAll(
    '[data-tfy-trans], script, style, noscript, svg, math, .katex-mathml, mjx-assistive-mml, [aria-hidden="true"]'
  ).forEach(n => n.remove());
  return (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
}

function hasNestedBlockCandidate(el) {
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i];
    if (isElementIgnored(child)) continue;
    const tag = child.tagName;
    if (BLOCK_SEMANTIC_TAGS.has(tag)) return true;
    if (!INLINE_TAGS.has(tag)) {
      const childText = (child.textContent || '').trim();
      if (childText.length > 0) return true;
    }
    if (hasNestedBlockCandidate(child)) return true;
  }
  return false;
}

function hasDirectMeaningfulText(el) {
  for (let i = 0; i < el.childNodes.length; i++) {
    const node = el.childNodes[i];
    if (node.nodeType === 3 && node.nodeValue && node.nodeValue.trim().length > 0) {
      return true;
    }
  }
  return false;
}

function isShortNavMenuItem(el, text) {
  if (!el.closest('nav, [role="navigation"], [role="menubar"], [role="menu"]')) return false;
  return text.length <= 32 && !/[.?!。？！,，;；:]/.test(text);
}

function collectTranslatableElements(root, targetLang, existingSet) {
  const collected = [];
  if (!root || root.nodeType !== 1) return collected;

  function walk(node) {
    if (!node || node.nodeType !== 1) return;
    if (isElementIgnored(node)) return;
    if (existingSet.has(node) || node.dataset.tfyState) return;
    if (!isElementVisible(node)) return;

    const tag = node.tagName;

    if (BLOCK_SEMANTIC_TAGS.has(tag)) {
      if (!hasNestedBlockCandidate(node)) {
        const text = extractCleanElementText(node);
        if (!shouldSkipPageText(text, targetLang) && !isShortNavMenuItem(node, text)) {
          collected.push({ el: node, text });
          return;
        }
      }
      for (let i = 0; i < node.children.length; i++) {
        walk(node.children[i]);
      }
      return;
    }

    if (CONTAINER_CANDIDATE_TAGS.has(tag)) {
      if (!hasNestedBlockCandidate(node) && (hasDirectMeaningfulText(node) || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE')) {
        if (tag === 'A' && !node.parentElement) return;
        if (tag === 'SPAN' && node.parentElement && BLOCK_SEMANTIC_TAGS.has(node.parentElement.tagName)) return;
        const text = extractCleanElementText(node);
        const minLen = (tag === 'SPAN' || tag === 'A' || tag === 'LABEL') ? 16 : 2;
        if (text.length >= minLen && !shouldSkipPageText(text, targetLang) && !isShortNavMenuItem(node, text)) {
          collected.push({ el: node, text });
          return;
        }
      }
    }

    for (let i = 0; i < node.children.length; i++) {
      walk(node.children[i]);
    }
  }

  walk(root);
  return collected;
}

function attachTranslationElement(hostEl, transEl) {
  try {
    const cs = window.getComputedStyle(hostEl);
    if (cs) {
      const lineClamp = cs.webkitLineClamp || cs.getPropertyValue('-webkit-line-clamp');
      const hasLineClamp = lineClamp && lineClamp !== 'none';
      const hasOverflowMaxH = (cs.overflowY === 'hidden' || cs.overflow === 'hidden') && cs.maxHeight && cs.maxHeight !== 'none';
      if (hasLineClamp || hasOverflowMaxH) {
        hostEl.classList.add('tfy-bilingual-host-unclamp');
      }
    }
    const display = cs ? cs.display : '';
    const flexDir = cs ? cs.flexDirection : '';
    const isRowFlexOrGrid = (display.includes('flex') && flexDir.startsWith('row')) || display.includes('grid');

    if (isRowFlexOrGrid && hostEl.parentNode) {
      const parentCs = hostEl.parentElement ? window.getComputedStyle(hostEl.parentElement) : null;
      const parentRowFlex = parentCs && parentCs.display.includes('flex') && parentCs.flexDirection.startsWith('row');
      if (!parentRowFlex) {
        const wrapper = document.createElement('div');
        wrapper.className = transEl.className;
        wrapper.setAttribute('data-tfy-trans', '1');
        wrapper.setAttribute('translate', 'no');
        wrapper.textContent = transEl.textContent;
        if (cs) {
          wrapper.style.color = cs.color;
          wrapper.style.fontSize = cs.fontSize;
          wrapper.style.fontStyle = cs.fontStyle;
          wrapper.style.fontWeight = cs.fontWeight;
          wrapper.style.textAlign = cs.textAlign;
        }
        hostEl.parentNode.insertBefore(wrapper, hostEl.nextSibling);
        return wrapper;
      }
      transEl.style.flexBasis = '100%';
      transEl.style.width = '100%';
    }
  } catch (e) {}

  hostEl.appendChild(transEl);
  return transEl;
}

/**
 * 创建网页内双语对照翻译器实例
 */
export function createPageTranslator({ requestBatch, getConfig, onStateChange }) {
  let active = false;
  let visible = true;
  let sessionId = 0;
  let config = null;

  let totalCount = 0;
  let translatedCount = 0;
  let failedCount = 0;
  let inflightBatches = 0;
  let fatalError = '';

  const trackedElements = new Set();
  const elementMetaMap = new WeakMap();
  const pendingQueue = [];
  let queueDebounceTimer = null;
  let mutationDebounceTimer = null;
  let intersectionObserver = null;
  let mutationObserver = null;

  function emitState() {
    if (typeof onStateChange === 'function') {
      onStateChange({
        active,
        visible,
        totalCount,
        translatedCount,
        failedCount,
        translating: inflightBatches > 0 || pendingQueue.length > 0,
        fatalError,
        engine: config?.engine || 'google',
        targetLang: config?.targetLang || 'zh-CN'
      });
    }
  }

  function createPlaceholderFor(el, meta) {
    if (meta.transEl && meta.transEl.isConnected) return meta.transEl;
    const span = document.createElement('span');
    span.className = 'tfy-bilingual-trans tfy-bilingual-loading';
    span.setAttribute('data-tfy-trans', '1');
    span.setAttribute('translate', 'no');
    span.textContent = '···';
    const mounted = attachTranslationElement(el, span);
    meta.transEl = mounted;
    return mounted;
  }

  function bindRetryClick(el, meta) {
    if (!meta.transEl) return;
    meta.transEl.onclick = (e) => {
      e.stopPropagation();
      if (!active) return;
      fatalError = '';
      meta.status = 'queued';
      meta.transEl.className = 'tfy-bilingual-trans tfy-bilingual-loading';
      meta.transEl.textContent = '···';
      meta.transEl.onclick = null;
      pendingQueue.push(el);
      scheduleQueueFlush();
      emitState();
    };
  }

  function scheduleQueueFlush() {
    if (queueDebounceTimer) return;
    queueDebounceTimer = setTimeout(() => {
      queueDebounceTimer = null;
      drainQueue();
    }, 80);
  }

  function drainQueue() {
    if (!active || fatalError) return;
    const isAi = config && (['glm', 'gemini', 'deepseek'].includes(config.engine) || String(config.engine || '').startsWith('custom_'));
    const maxConcurrency = isAi ? 2 : 3;

    while (inflightBatches < maxConcurrency && pendingQueue.length > 0) {
      const rawBatch = [];
      while (pendingQueue.length > 0 && rawBatch.length < 24) {
        const el = pendingQueue.shift();
        if (!el || !el.isConnected) continue;
        const meta = elementMetaMap.get(el);
        if (!meta || meta.status !== 'queued') continue;
        rawBatch.push({ el, text: meta.text, meta });
      }
      if (rawBatch.length === 0) break;

      const chunks = chunkTranslationItems(rawBatch, isAi ? 6 : 10, isAi ? 1400 : 1800);
      for (let c = chunks.length - 1; c >= 1; c--) {
        for (let k = chunks[c].length - 1; k >= 0; k--) {
          pendingQueue.unshift(chunks[c][k].el);
        }
      }

      const batch = chunks[0];
      if (!batch || batch.length === 0) break;
      dispatchBatch(batch, sessionId);
    }
    emitState();
  }

  async function dispatchBatch(batch, currentSession) {
    inflightBatches++;
    const payload = batch.map((entry, idx) => {
      entry.meta.status = 'translating';
      createPlaceholderFor(entry.el, entry.meta);
      return { id: idx, text: entry.text };
    });
    emitState();

    try {
      const translations = await requestBatch({
        items: payload,
        engine: config.engine,
        model: config.model,
        targetLang: config.targetLang,
        persona: config.persona
      });

      if (!active || currentSession !== sessionId) return;

      const transMap = new Map();
      if (Array.isArray(translations)) {
        for (const item of translations) {
          if (item && typeof item.text === 'string' && item.text.trim()) {
            transMap.set(String(item.id), item.text.trim());
          }
        }
      }

      batch.forEach((entry, idx) => {
        const translated = transMap.get(String(idx));
        const node = entry.meta.transEl;
        if (translated && !/^\[翻译失败:/.test(translated)) {
          entry.meta.status = 'done';
          entry.el.dataset.tfyState = 'done';
          if (node) {
            node.className = 'tfy-bilingual-trans';
            node.textContent = translated;
          }
          translatedCount++;
        } else {
          entry.meta.status = 'error';
          failedCount++;
          if (node) {
            node.className = 'tfy-bilingual-trans tfy-bilingual-error';
            node.textContent = translated || '翻译失败（点击重试）';
            bindRetryClick(entry.el, entry.meta);
          }
        }
      });
    } catch (err) {
      if (!active || currentSession !== sessionId) return;
      const errMsg = err && err.message ? err.message : '翻译请求失败';
      const fatal = isFatalTranslationError(errMsg);
      if (fatal) {
        fatalError = errMsg;
        pendingQueue.length = 0;
      }
      batch.forEach((entry) => {
        entry.meta.status = 'error';
        failedCount++;
        if (entry.meta.transEl) {
          entry.meta.transEl.className = 'tfy-bilingual-trans tfy-bilingual-error';
          entry.meta.transEl.textContent = fatal ? `已暂停: ${errMsg}` : '翻译失败（点击重试）';
          bindRetryClick(entry.el, entry.meta);
        }
      });
    } finally {
      if (currentSession === sessionId) {
        inflightBatches = Math.max(0, inflightBatches - 1);
        emitState();
        if (active && !fatalError && pendingQueue.length > 0) {
          drainQueue();
        }
      }
    }
  }

  function observeNewElements(root) {
    if (!active || !config || !root) return;
    const found = collectTranslatableElements(root, config.targetLang, trackedElements);
    if (found.length === 0) return;

    const vh = window.innerHeight || 900;
    for (const { el, text } of found) {
      trackedElements.add(el);
      el.dataset.tfyState = 'observed';
      const meta = { text, transEl: null, status: 'observed' };
      elementMetaMap.set(el, meta);
      totalCount++;

      const rect = el.getBoundingClientRect();
      if (rect.bottom >= -200 && rect.top <= vh + 400) {
        meta.status = 'queued';
        pendingQueue.push(el);
      } else if (intersectionObserver) {
        intersectionObserver.observe(el);
      }
    }

    if (pendingQueue.length > 0) {
      scheduleQueueFlush();
    }
    emitState();
  }

  function setupObservers() {
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver((entries) => {
        if (!active || fatalError) return;
        let added = false;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target;
          intersectionObserver.unobserve(el);
          const meta = elementMetaMap.get(el);
          if (meta && meta.status === 'observed') {
            meta.status = 'queued';
            pendingQueue.push(el);
            added = true;
          }
        }
        if (added) {
          scheduleQueueFlush();
        }
      }, { rootMargin: '420px 0px' });
    }

    if (typeof MutationObserver !== 'undefined' && document.body) {
      mutationObserver = new MutationObserver((mutations) => {
        if (!active || fatalError) return;
        let hasRelevantAddition = false;
        for (const m of mutations) {
          if (m.addedNodes && m.addedNodes.length > 0) {
            for (let i = 0; i < m.addedNodes.length; i++) {
              const n = m.addedNodes[i];
              if (n.nodeType === 1 && !n.hasAttribute('data-tfy-trans') && n.id !== 'ios-translate-shadow-host') {
                hasRelevantAddition = true;
                break;
              }
            }
          }
          if (hasRelevantAddition) break;
        }
        if (!hasRelevantAddition) return;
        if (mutationDebounceTimer) clearTimeout(mutationDebounceTimer);
        mutationDebounceTimer = setTimeout(() => {
          mutationDebounceTimer = null;
          if (active && !fatalError && document.body) {
            observeNewElements(document.body);
          }
        }, 550);
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  function clearDomArtifacts() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-tfy-trans="1"]').forEach(n => n.remove());
    document.querySelectorAll('[data-tfy-state]').forEach(n => {
      delete n.dataset.tfyState;
    });
    document.querySelectorAll('.tfy-bilingual-host-unclamp').forEach(n => {
      n.classList.remove('tfy-bilingual-host-unclamp');
    });
    document.documentElement.classList.remove('tfy-hide-trans');
    removePageStyles();
  }

  function disconnectObservers() {
    if (queueDebounceTimer) { clearTimeout(queueDebounceTimer); queueDebounceTimer = null; }
    if (mutationDebounceTimer) { clearTimeout(mutationDebounceTimer); mutationDebounceTimer = null; }
    if (intersectionObserver) { intersectionObserver.disconnect(); intersectionObserver = null; }
    if (mutationObserver) { mutationObserver.disconnect(); mutationObserver = null; }
  }

  async function start(overrideConfig = null) {
    restore(false);

    config = overrideConfig ? { ...(await getConfig()), ...overrideConfig } : await getConfig();
    active = true;
    visible = true;
    sessionId++;
    totalCount = 0;
    translatedCount = 0;
    failedCount = 0;
    inflightBatches = 0;
    fatalError = '';
    pendingQueue.length = 0;
    trackedElements.clear();

    ensurePageStyles();
    document.documentElement.classList.remove('tfy-hide-trans');
    setupObservers();
    observeNewElements(document.body || document.documentElement);
    emitState();
  }

  function setVisible(nextVisible) {
    if (!active) return;
    visible = Boolean(nextVisible);
    document.documentElement.classList.toggle('tfy-hide-trans', !visible);
    emitState();
  }

  async function toggle() {
    if (!active) {
      await start();
    } else {
      setVisible(!visible);
    }
  }

  function restore(shouldEmit = true) {
    sessionId++;
    active = false;
    visible = true;
    fatalError = '';
    inflightBatches = 0;
    totalCount = 0;
    translatedCount = 0;
    failedCount = 0;
    pendingQueue.length = 0;
    trackedElements.clear();
    disconnectObservers();
    clearDomArtifacts();
    if (shouldEmit) emitState();
  }

  function destroy() {
    restore(false);
  }

  function getState() {
    return {
      active,
      visible,
      totalCount,
      translatedCount,
      failedCount,
      translating: inflightBatches > 0 || pendingQueue.length > 0,
      fatalError,
      engine: config?.engine || 'google',
      targetLang: config?.targetLang || 'zh-CN'
    };
  }

  return {
    start,
    toggle,
    setVisible,
    restore,
    destroy,
    getState
  };
}
