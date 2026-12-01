// 轻量级翻译 LRU 缓存、批量 JSON 鲁棒解析器与瞬态错误重试分类器
// 约束：纯逻辑零 DOM / chrome.* 依赖，可同时在扩展后台与 Node ESM 单测运行。

export function isRetryableHttpStatus(status) {
  return status === 429 || (status >= 500 && status <= 504);
}

/**
 * 解析大模型批量翻译返回内容（兼容 ```json 围栏、包装对象、解释性前后缀与逐行提取）
 */
export function parseBatchJsonOutput(rawContent) {
  if (!rawContent || typeof rawContent !== 'string') {
    throw new Error('批量翻译返回内容为空');
  }

  let cleanJson = rawContent
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // 第 1 级：标准 JSON 直接解析
  try {
    const parsed = JSON.parse(cleanJson);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') {
      const candidate = parsed.translations || parsed.results || parsed.items || parsed.data;
      if (Array.isArray(candidate)) return candidate;
    }
  } catch (e) {}

  // 第 2 级：剥离大模型在 JSON 前后附加的说明文字，截取最外层 [...]
  const firstBracket = cleanJson.indexOf('[');
  const lastBracket = cleanJson.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    const slice = cleanJson.slice(firstBracket, lastBracket + 1);
    try {
      const parsed = JSON.parse(slice);
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {}
  }

  // 第 3 级：宽松逐项正则恢复 {"id": ..., "text": "..."}
  const matched = [];
  const objRegex = /\{"id"\s*:\s*([^,]+),\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"\}/g;
  let match;
  while ((match = objRegex.exec(cleanJson)) !== null) {
    try {
      const idVal = JSON.parse(match[1].trim());
      const textVal = JSON.parse(`"${match[2]}"`);
      matched.push({ id: idVal, text: textVal });
    } catch (e) {}
  }

  if (matched.length > 0) {
    return matched;
  }

  throw new Error('批量翻译解析 JSON 失败：模型输出非有效数组格式');
}

/**
 * 创建轻量级内存 LRU 翻译缓存（避免重复划词与复译同一网页/PDF 段落消耗额度）
 */
export function createTranslationCache({
  maxEntries = 400,
  ttlMs = 30 * 60 * 1000,
  maxTextLen = 2500
} = {}) {
  const store = new Map();

  function buildKey({
    engine = 'google',
    model = '',
    sourceLang = 'auto',
    targetLang = 'zh-CN',
    persona = 'general',
    bilingual = true,
    context = '',
    text = ''
  }) {
    if (!text || typeof text !== 'string') return null;
    const normText = text.trim();
    if (!normText || normText.length > maxTextLen) return null;
    const normCtx = context ? String(context).trim().slice(0, 240) : '';
    return JSON.stringify([
      engine || '',
      model || '',
      sourceLang || 'auto',
      targetLang || 'zh-CN',
      persona || 'general',
      bilingual ? 1 : 0,
      normCtx,
      normText
    ]);
  }

  function get(key) {
    if (!key || !store.has(key)) return null;
    const entry = store.get(key);
    if (!entry || (Date.now() - entry.ts) > ttlMs) {
      store.delete(key);
      return null;
    }
    // 刷新 LRU 热度顺序
    store.delete(key);
    store.set(key, entry);
    return entry.val;
  }

  function set(key, value) {
    if (!key || !value || typeof value !== 'string') return;
    const trimmed = value.trim();
    if (!trimmed || /^(?:\[?\s*翻译失败\s*[:：]|Error:|请求失败)/i.test(trimmed)) return;

    if (store.has(key)) {
      store.delete(key);
    } else if (store.size >= maxEntries) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) {
        store.delete(oldestKey);
      }
    }
    store.set(key, { val: value, ts: Date.now() });
  }

  function clear() {
    store.clear();
  }

  function size() {
    return store.size;
  }

  return {
    buildKey,
    get,
    set,
    clear,
    size
  };
}
