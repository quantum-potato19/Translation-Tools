import { DocStorage, formatBytes, formatTimestamp } from './doc_storage.js';
import {
  USER_GLOSSARY_KEY,
  DEFAULT_PERSONA,
  TOKEN_LIMIT_DEFAULTS,
  AI_MODELS,
  GLM_FREE_MODELS,
  isGlmFreeModel,
  normalizeChatEndpoint,
  escapeHtml
} from './shared/constants.js';
import { UI_LANG_KEY, DEFAULT_UI_LANG, normalizeUiLang, t, applyI18nToRoot } from './shared/i18n.js';

document.addEventListener('DOMContentLoaded', () => {
  // 1. 侧边栏 Tab 切换逻辑
  const menuItems = document.querySelectorAll('.menu-item');
  const tabPanes = document.querySelectorAll('.tab-pane');

  menuItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      
      menuItems.forEach(i => i.classList.remove('active'));
      tabPanes.forEach(pane => pane.classList.remove('active'));

      item.classList.add('active');
      const tabName = item.getAttribute('data-tab');
      const tabId = tabName + '-tab';
      const targetPane = document.getElementById(tabId);
      if (targetPane) {
        targetPane.classList.add('active');
      }
      if (tabName === 'engines') {
        loadTokenMonitorStats();
      }
      if (tabName === 'storage') {
        renderStorageStats();
      }
      if (tabName === 'glossary') {
        renderGlossaryList();
      }
    });
  });

  // 2. 绑定通用设置与官方服务 DOM 元素
  const uiLangSelect = document.getElementById('ui-lang');
  const translationPersona = document.getElementById('translation-persona');
  const enableSelectionTranslate = document.getElementById('enable-selection-translate');
  const autoShowPanel = document.getElementById('auto-show-panel');
  const enableBilingualNotation = document.getElementById('enable-bilingual-notation');
  const triggerMode = document.getElementById('trigger-mode');
  const defaultTargetLang = document.getElementById('default-target-lang');
  const defaultEngine = document.getElementById('default-engine');
  const saveToast = document.getElementById('save-toast');
  let currentUiLang = DEFAULT_UI_LANG;
  
  // 核心 AI 引擎 (默认展示智谱 GLM 永久免费)
  const glmApiKey = document.getElementById('glm-api-key');
  const glmModel = document.getElementById('glm-model');

  // DeepL 与 有道词典
  const deeplApiKey = document.getElementById('deepl-api-key');
  const deeplEndpoint = document.getElementById('deepl-endpoint');
  const youdaoAppKey = document.getElementById('youdao-app-key');
  const youdaoAppSecret = document.getElementById('youdao-app-secret');

  const pdfAction = document.getElementById('pdf-action');
  const pdfContextMenu = document.getElementById('pdf-context-menu');

  // 自定义模型管理 DOM 元素
  const customModelsList = document.getElementById('custom-models-list');
  const addCustomBtn = document.getElementById('add-custom-btn');
  const customModelModal = document.getElementById('custom-model-modal');
  const closeCustomModalBtn = document.getElementById('close-custom-modal-btn');
  const customModalOverlay = document.getElementById('custom-modal-overlay');
  
  const modalProvider = document.getElementById('modal-provider');
  const modalEndpoint = document.getElementById('modal-endpoint');
  const modalApiKey = document.getElementById('modal-api-key');
  const modalToggleKey = document.getElementById('modal-toggle-key');
  const modalFetchModelsBtn = document.getElementById('modal-fetch-models-btn');
  const modalFetchStatus = document.getElementById('modal-fetch-status');
  const modalSelectedCountBadge = document.getElementById('modal-selected-count-badge');
  const modalSelectedTags = document.getElementById('modal-selected-tags');
  const modalModelName = document.getElementById('modal-model-name');
  const modalManualAddModelBtn = document.getElementById('modal-manual-add-model-btn');
  const modalModelPicker = document.getElementById('modal-model-picker');
  const modalPickerSummary = document.getElementById('modal-picker-summary');
  const modalToggleSelectAllBtn = document.getElementById('modal-toggle-select-all-btn');
  const modalToggleSelectAllText = document.getElementById('modal-toggle-select-all-text');
  const modalClearSelectedBtn = document.getElementById('modal-clear-selected-btn');
  const modalPickerList = document.getElementById('modal-picker-list');
  const modalCustomAlias = document.getElementById('modal-custom-alias');
  const modalTestBtn = document.getElementById('modal-test-btn');
  const modalTestStatus = document.getElementById('modal-test-status');
  const modalSaveBtn = document.getElementById('modal-save-btn');

  // 自定义术语库管理 DOM 元素
  const glossaryAddTerm = document.getElementById('glossary-add-term');
  const glossaryAddZh = document.getElementById('glossary-add-zh');
  const glossaryAddAbbr = document.getElementById('glossary-add-abbr');
  const glossaryAddNote = document.getElementById('glossary-add-note');
  const glossaryAddPersona = document.getElementById('glossary-add-persona');
  const glossaryAddBtn = document.getElementById('glossary-add-btn');
  const glossarySearch = document.getElementById('glossary-search');
  const glossaryCount = document.getElementById('glossary-count');
  const glossaryImportBtn = document.getElementById('glossary-import-btn');
  const glossaryFileInput = document.getElementById('glossary-file-input');
  const glossaryExportJsonBtn = document.getElementById('glossary-export-json-btn');
  const glossaryExportCsvBtn = document.getElementById('glossary-export-csv-btn');
  const glossaryClearBtn = document.getElementById('glossary-clear-btn');
  const glossaryListEmpty = document.getElementById('glossary-list-empty');
  const glossaryTableWrapper = document.getElementById('glossary-table-wrapper');
  const glossaryTbody = document.getElementById('glossary-tbody');

  let customModels = [];
  let userGlossary = [];
  let modalFetchedModels = []; // 暂存从第三方服务商拉取的模型列表 [{ id, name, isFree, contextLength }]
  let selectedModelMap = new Map(); // 用户主动选择的模型集合 Map(id => { id, name, isFree, contextLength })
  let modalPickerFilter = 'all';
  let saveToastTimer = null;

  // 常用服务商模板预设
  const PROVIDER_TEMPLATES = {
    deepseek: {
      endpoint: 'https://api.deepseek.com/chat/completions',
      aliasPrefix: 'DeepSeek',
      defaultModel: 'deepseek-chat',
      placeholder: 'sk-... (DeepSeek 官方 API Key)'
    },
    gemini: {
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      aliasPrefix: 'Gemini',
      defaultModel: 'gemini-2.5-flash',
      placeholder: 'AIzaSy... (Google Gemini API Key)'
    },
    openrouter: {
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      aliasPrefix: 'OpenRouter',
      defaultModel: 'google/gemini-2.0-flash-001',
      placeholder: 'sk-or-v1-... (OpenRouter API Key)'
    },
    orcarouter: {
      endpoint: 'https://api.orcarouter.ai/v1/chat/completions',
      aliasPrefix: 'OrcaRouter',
      defaultModel: 'z-ai/glm-5.3-flash-free',
      placeholder: 'sk-orca-... (OrcaRouter API Key)'
    },
    openai: {
      endpoint: 'https://api.openai.com/v1/chat/completions',
      aliasPrefix: 'OpenAI',
      defaultModel: 'gpt-4o-mini',
      placeholder: 'sk-...'
    },
    siliconflow: {
      endpoint: 'https://api.siliconflow.cn/v1/chat/completions',
      aliasPrefix: 'SiliconFlow',
      defaultModel: 'deepseek-ai/DeepSeek-V3',
      placeholder: 'sk-...'
    },
    groq: {
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      aliasPrefix: 'Groq',
      defaultModel: 'llama-3.3-70b-versatile',
      placeholder: 'gsk_...'
    },
    opencode: {
      endpoint: 'https://api.opencode.ai/v1/chat/completions',
      aliasPrefix: 'OpenCode',
      defaultModel: 'claude-3-5-sonnet',
      placeholder: 'sk-...'
    },
    ollama: {
      endpoint: 'http://localhost:11434/v1/chat/completions',
      aliasPrefix: 'Ollama',
      defaultModel: 'llama3',
      placeholder: '无需填写 (或填任意字符)'
    },
    custom: {
      endpoint: '',
      aliasPrefix: 'Custom',
      defaultModel: '',
      placeholder: '输入 API Key'
    }
  };

  // 官方预置 AI 模型的默认备选字典
  const DEFAULT_MODELS = {
    glm: [...AI_MODELS.glm]
  };

  // 本地缓存的可用全部模型与已启用勾选模型
  const providerState = {
    glm: { all: [...GLM_FREE_MODELS], enabled: [...DEFAULT_MODELS.glm] }
  };

  // 3. 加载已有配置
  function applyOptionsLanguage(lang) {
    currentUiLang = normalizeUiLang(lang);
    applyI18nToRoot(document, currentUiLang);
    if (typeof renderDefaultEngineOptions === 'function') renderDefaultEngineOptions();
    if (typeof renderCustomModels === 'function') renderCustomModels();
    if (typeof loadTokenMonitorStats === 'function') loadTokenMonitorStats();
    if (typeof renderGlossaryList === 'function') renderGlossaryList();
    if (typeof loadBuiltinGlossary === 'function') loadBuiltinGlossary();
    if (typeof updateSelectedUI === 'function') updateSelectedUI();
    if (typeof checkFileSchemeAccess === 'function') checkFileSchemeAccess();
    ['glm'].forEach((p) => {
      const selectEl = document.getElementById(`${p}-model`);
      if (typeof renderProviderModelUI === 'function') renderProviderModelUI(p, selectEl ? selectEl.value : null);
    });
  }

  function loadSettings() {
    chrome.storage.local.get({
      [UI_LANG_KEY]: DEFAULT_UI_LANG,
      enableSelectionTranslate: true,
      autoShowPanel: false,
      enableBilingualNotation: true,
      triggerMode: 'direct',
      defaultTargetLang: 'zh-CN',
      defaultEngine: 'google',
      translationPersona: DEFAULT_PERSONA,
      glmApiKey: '',
      glmActiveModel: 'glm-4-flash',
      glmModels: DEFAULT_MODELS.glm,
      deeplApiKey: '',
      deeplEndpoint: '',
      youdaoAppKey: '',
      youdaoAppSecret: '',
      pdfAction: 'native',
      pdfContextMenu: true,
      customModels: []
    }, (settings) => {
      const uiLang = normalizeUiLang(settings[UI_LANG_KEY] || DEFAULT_UI_LANG);
      if (uiLangSelect) uiLangSelect.value = uiLang;
      applyI18nToRoot(document, uiLang);
      currentUiLang = uiLang;

      if (translationPersona) translationPersona.value = settings.translationPersona || DEFAULT_PERSONA;
      if (enableSelectionTranslate) enableSelectionTranslate.checked = settings.enableSelectionTranslate;
      if (autoShowPanel) autoShowPanel.checked = settings.autoShowPanel;
      if (enableBilingualNotation) enableBilingualNotation.checked = (settings.enableBilingualNotation !== false);
      if (triggerMode) triggerMode.value = settings.triggerMode || 'direct';
      if (defaultTargetLang) defaultTargetLang.value = settings.defaultTargetLang;
      
      if (glmApiKey) glmApiKey.value = settings.glmApiKey || '';
      if (deeplApiKey) deeplApiKey.value = settings.deeplApiKey || '';
      if (deeplEndpoint) deeplEndpoint.value = settings.deeplEndpoint || '';
      if (youdaoAppKey) youdaoAppKey.value = settings.youdaoAppKey || '';
      if (youdaoAppSecret) youdaoAppSecret.value = settings.youdaoAppSecret || '';

      if (pdfAction) pdfAction.value = settings.pdfAction || 'native';
      if (pdfContextMenu) pdfContextMenu.checked = settings.pdfContextMenu;
      customModels = settings.customModels || [];

      checkFileSchemeAccess();
      loadUserGlossary();

      // 初始化智谱 GLM 模型状态
      ['glm'].forEach(p => {
        const storedModels = settings[`${p}Models`];
        const activeM = settings[`${p}ActiveModel`];
        if (Array.isArray(storedModels) && storedModels.length > 0) {
          providerState[p].enabled = [...storedModels];
          storedModels.forEach(m => {
            if (!providerState[p].all.includes(m)) providerState[p].all.push(m);
          });
        }
        renderProviderModelUI(p, activeM);
      });

      // 渲染自定义模型列表并同步默认翻译引擎下拉菜单
      renderCustomModels();
      renderDefaultEngineOptions(settings.defaultEngine);
    });
  }

  // 渲染某服务商的模型选择 UI（下拉框 + 勾选列表）
  function renderProviderModelUI(provider, preferredActiveModel) {
    const selectEl = document.getElementById(`${provider}-model`);
    const listEl = document.getElementById(`${provider}-checkbox-list`);
    if (!selectEl || !listEl) return;

    const state = providerState[provider];
    const enabledSet = new Set(state.enabled);
    const currentActive = preferredActiveModel || selectEl.value || state.enabled[0] || state.all[0];

    // 1. 刷新下拉选项 (展示已勾选启用的模型)
    selectEl.innerHTML = '';
    const displayOptions = state.enabled.length > 0 ? state.enabled : state.all;
    displayOptions.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m;
      const isFree = (provider === 'glm') && isGlmFreeModel(m);
      const freeLabel = t('opt.dyn.freeTag', currentUiLang);
      opt.textContent = isFree ? `${m} (${freeLabel})` : m;
      selectEl.appendChild(opt);
    });

    if (displayOptions.includes(currentActive)) {
      selectEl.value = currentActive;
    } else if (displayOptions.length > 0) {
      selectEl.value = displayOptions[0];
      chrome.storage.local.set({ [`${provider}ActiveModel`]: displayOptions[0] });
    }

    // 2. 刷新复选框勾选列表
    listEl.innerHTML = '';
    state.all.forEach(m => {
      const row = document.createElement('label');
      row.className = 'model-item-row';
      const isChecked = enabledSet.has(m);
      const isDefault = (m === selectEl.value);
      const isFree = (provider === 'glm') && isGlmFreeModel(m);

      const safeModelId = escapeHtml(m);
      row.innerHTML = `
        <input type="checkbox" value="${safeModelId}" ${isChecked ? 'checked' : ''}>
        <span class="model-item-name" title="${safeModelId}">${safeModelId}</span>
        ${isFree ? `<span class="model-item-free-tag">${escapeHtml(t('opt.dyn.freeTag', currentUiLang))}</span>` : ''}
        ${isDefault ? `<span class="model-item-tag">${escapeHtml(t('opt.dyn.defaultTag', currentUiLang))}</span>` : ''}
      `;

      const checkbox = row.querySelector('input');
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) {
          if (!state.enabled.includes(m)) state.enabled.push(m);
        } else {
          state.enabled = state.enabled.filter(x => x !== m);
        }
        // 如果全部取消，至少保留一个
        if (state.enabled.length === 0) {
          state.enabled = [m];
          checkbox.checked = true;
        }
        // 保存并重绘下拉框
        const updateData = {};
        updateData[`${provider}Models`] = state.enabled;
        chrome.storage.local.set(updateData, () => {
          renderProviderModelUI(provider, selectEl.value);
          renderDefaultEngineOptions();
        });
      });

      listEl.appendChild(row);
    });

    // 3. 同步“全选 / 取消全选”按钮状态
    const toggleAllBtn = document.querySelector(`.toggle-select-all-models-btn[data-provider="${provider}"]`);
    if (toggleAllBtn) {
      const isAllSelected = state.all.length > 0 && state.all.every(m => enabledSet.has(m));
      const textEl = toggleAllBtn.querySelector('.select-all-text');
      if (textEl) textEl.textContent = isAllSelected ? '取消全选' : '全选';
      toggleAllBtn.classList.toggle('is-all-selected', isAllSelected);
      toggleAllBtn.title = isAllSelected ? '点击取消全选' : '点击全选所有模型';
    }
  }

  // 发起获取服务商模型列表
  function fetchModelsForProvider(provider) {
    const apiKeyInput = document.getElementById(`${provider}-api-key`);
    const statusText = document.getElementById(`${provider}-status`);
    const panel = document.getElementById(`${provider}-models-panel`);
    const btn = document.querySelector(`.fetch-models-btn[data-provider="${provider}"]`);
    
    const apiKey = apiKeyInput ? apiKeyInput.value.trim() : '';
    if (!apiKey) {
      if (statusText) {
        statusText.textContent = '请先输入 API Key';
        statusText.className = 'model-status-text error';
      }
      if (panel) panel.classList.remove('hidden');
      return;
    }

    if (btn) btn.disabled = true;
    if (statusText) {
      statusText.textContent = '正在获取模型列表...';
      statusText.className = 'model-status-text loading';
    }
    if (panel) panel.classList.remove('hidden');

    chrome.runtime.sendMessage({
      action: 'fetchModels',
      provider,
      apiKey,
      endpoint: ''
    }, (response) => {
      if (btn) btn.disabled = false;
      if (chrome.runtime.lastError || !response || !response.success) {
        const errMsg = response?.error || chrome.runtime.lastError?.message || '获取失败';
        if (statusText) {
          statusText.textContent = `获取失败: ${errMsg}`;
          statusText.className = 'model-status-text error';
        }
        return;
      }

      const fetchedModels = response.models || [];
      if (fetchedModels.length === 0) {
        if (statusText) {
          statusText.textContent = '未找到可用模型';
          statusText.className = 'model-status-text error';
        }
        return;
      }

      const state = providerState[provider];
      fetchedModels.forEach(m => {
        const id = typeof m === 'string' ? m : m.id;
        if (!state.all.includes(id)) state.all.push(id);
      });

      // 默认非全选：仅保留当前下拉框已选中的默认活跃模型，不自动勾选全部模型
      const selectEl = document.getElementById(`${provider}-model`);
      const currentActive = (selectEl && selectEl.value) || (state.enabled && state.enabled[0]) || state.all[0];
      if (!state.enabled || state.enabled.length === 0) {
        state.enabled = currentActive ? [currentActive] : [];
      }

      if (statusText) {
        statusText.textContent = `获取成功，共 ${fetchedModels.length} 个模型（已更新）`;
        statusText.className = 'model-status-text success';
        setTimeout(() => {
          if (statusText.textContent.includes('获取成功')) statusText.textContent = '';
        }, 5000);
      }

      const saveObj = {};
      saveObj[`${provider}Models`] = state.enabled;
      chrome.storage.local.set(saveObj, () => {
        const selectEl = document.getElementById(`${provider}-model`);
        renderProviderModelUI(provider, selectEl ? selectEl.value : null);
        renderDefaultEngineOptions();
      });
    });
  }

  // 绑定“获取模型列表”按钮
  document.querySelectorAll('.fetch-models-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const provider = btn.getAttribute('data-provider');
      if (provider) fetchModelsForProvider(provider);
    });
  });

  // 绑定“勾选可用模型”展开/收起
  document.querySelectorAll('.toggle-models-list-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const panel = document.getElementById(targetId);
      if (panel) {
        panel.classList.toggle('hidden');
      }
    });
  });

  // 绑定“全选 / 取消全选”按钮点击切换
  document.querySelectorAll('.toggle-select-all-models-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const provider = btn.getAttribute('data-provider');
      const state = providerState[provider];
      if (!state || !state.all || state.all.length === 0) return;
      const selectEl = document.getElementById(`${provider}-model`);
      const isAllSelected = state.all.every(m => state.enabled.includes(m));

      if (isAllSelected) {
        // 再次点击取消全选：仅保留当前活跃/默认模型，防止可用模型全部为空
        const defaultM = (selectEl && selectEl.value) || state.all[0];
        state.enabled = defaultM ? [defaultM] : [];
      } else {
        // 点击全选：启用服务商下全部模型
        state.enabled = [...state.all];
      }

      const saveObj = {};
      saveObj[`${provider}Models`] = state.enabled;
      chrome.storage.local.set(saveObj, () => {
        renderProviderModelUI(provider, selectEl ? selectEl.value : null);
        renderDefaultEngineOptions();
      });
    });
  });

  // 绑定模型搜索过滤
  document.querySelectorAll('.models-search-input').forEach(input => {
    input.addEventListener('input', () => {
      const listId = input.getAttribute('data-list');
      const listEl = document.getElementById(listId);
      if (!listEl) return;
      const kw = input.value.trim().toLowerCase();
      const rows = listEl.querySelectorAll('.model-item-row');
      rows.forEach(row => {
        const name = row.querySelector('.model-item-name')?.textContent?.toLowerCase() || '';
        row.style.display = name.includes(kw) ? 'flex' : 'none';
      });
    });
  });

  // 绑定手动添加模型 ID
  document.querySelectorAll('.add-model-id-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const provider = btn.getAttribute('data-provider');
      const input = document.getElementById(`${provider}-custom-model-input`);
      if (!provider || !input) return;
      const val = input.value.trim();
      if (!val) return;
      
      const state = providerState[provider];
      if (!state.all.includes(val)) state.all.unshift(val);
      if (!state.enabled.includes(val)) state.enabled.unshift(val);

      input.value = '';
      const saveObj = {};
      saveObj[`${provider}Models`] = state.enabled;
      saveObj[`${provider}ActiveModel`] = val;
      chrome.storage.local.set(saveObj, () => {
        renderProviderModelUI(provider, val);
        renderDefaultEngineOptions();
      });
    });
  });

  function showSaveToast() {
    if (!saveToast) return;
    saveToast.classList.remove('hidden');
    clearTimeout(saveToastTimer);
    saveToastTimer = setTimeout(() => {
      saveToast.classList.add('hidden');
    }, 1500);
  }

  // 4. 配置自动保存逻辑
  function saveSettings() {
    chrome.storage.local.set({
      [UI_LANG_KEY]: uiLangSelect ? normalizeUiLang(uiLangSelect.value) : currentUiLang,
      enableSelectionTranslate: enableSelectionTranslate.checked,
      autoShowPanel: autoShowPanel.checked,
      enableBilingualNotation: enableBilingualNotation ? enableBilingualNotation.checked : true,
      triggerMode: triggerMode ? triggerMode.value : 'direct',
      defaultTargetLang: defaultTargetLang.value,
      defaultEngine: defaultEngine.value,
      translationPersona: translationPersona ? translationPersona.value : DEFAULT_PERSONA,
      glmApiKey: glmApiKey ? glmApiKey.value.trim() : '',
      glmActiveModel: glmModel ? glmModel.value : 'glm-4-flash',
      deeplApiKey: deeplApiKey ? deeplApiKey.value.trim() : '',
      deeplEndpoint: deeplEndpoint ? deeplEndpoint.value.trim() : '',
      youdaoAppKey: youdaoAppKey ? youdaoAppKey.value.trim() : '',
      youdaoAppSecret: youdaoAppSecret ? youdaoAppSecret.value.trim() : '',
      pdfAction: pdfAction ? pdfAction.value : 'native',
      pdfActionUserExplicit: true,
      pdfContextMenu: pdfContextMenu ? pdfContextMenu.checked : true
    }, () => {
      showSaveToast();
    });
  }

  // 动态渲染默认翻译引擎选项
  function renderDefaultEngineOptions(preferredEngine) {
    const targetEngine = preferredEngine !== undefined ? preferredEngine : defaultEngine.value;
    defaultEngine.innerHTML = '';

    // 免 Key 免费翻译引擎组
    const available = [
      { value: 'google', label: t('opt.dyn.googleFree', currentUiLang) },
      { value: 'bing', label: t('opt.dyn.bingFree', currentUiLang) }
    ];

    // DeepL 翻译 (仅在配置了 Auth Key 或 自定义 Endpoint 时显示)
    if ((deeplApiKey && deeplApiKey.value.trim()) || (deeplEndpoint && deeplEndpoint.value.trim())) {
      available.push({ value: 'deepl', label: t('opt.dyn.deeplCustom', currentUiLang) });
    }

    // 智谱 GLM（免费 Flash 系列）
    if (glmApiKey && glmApiKey.value.trim()) {
      const model = glmModel ? glmModel.value : 'glm-4-flash';
      available.push({ value: 'glm', label: `智谱 GLM / Zhipu (${model})` });
    }

    // 官方词典 API
    if (youdaoAppKey && youdaoAppSecret && youdaoAppKey.value.trim() && youdaoAppSecret.value.trim()) {
      available.push({ value: 'youdao', label: t('opt.dyn.youdaoApi', currentUiLang) });
    }

    // 自定义模型 (仅在已配置 API Key 或 Endpoint 时显示)
    customModels.forEach(m => {
      if ((m.apiKey && m.apiKey.trim()) || (m.endpoint && m.endpoint.trim())) {
        available.push({ value: `custom_${m.id}`, label: `${m.name} (${m.modelName})` });
      }
    });

    available.forEach(item => {
      const opt = document.createElement('option');
      opt.value = item.value;
      opt.textContent = item.label;
      defaultEngine.appendChild(opt);
    });

    const availableValues = available.map(a => a.value);
    if (availableValues.includes(targetEngine)) {
      defaultEngine.value = targetEngine;
    } else {
      defaultEngine.value = 'google';
      chrome.storage.local.set({ defaultEngine: 'google' });
    }
  }

  // 渲染自定义模型列表
  function renderCustomModels() {
    customModelsList.innerHTML = '';

    if (customModels.length === 0) {
      customModelsList.innerHTML = `<span style="font-size: 13px; color: #8e8e93;">${escapeHtml(t('opt.dyn.customEmpty', currentUiLang))}</span>`;
      return;
    }

    customModels.forEach(m => {
      const item = document.createElement('div');
      item.style.display = 'flex';
      item.style.justifyContent = 'space-between';
      item.style.alignItems = 'center';
      item.style.background = 'rgba(0,0,0,0.02)';
      item.style.padding = '10px 14px';
      item.style.borderRadius = '10px';
      item.style.fontSize = '13.5px';
      item.style.border = '1px solid rgba(0,0,0,0.03)';
      
      const safeName = escapeHtml(m.name);
      const safeModelName = escapeHtml(m.modelName);
      const safeEndpoint = escapeHtml(m.endpoint);
      const safeId = escapeHtml(m.id);
      const testLabel = currentUiLang === 'en' ? 'Test' : '测试';
      const delLabel = currentUiLang === 'en' ? 'Delete' : '删除';
      item.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:2px;">
          <span style="font-weight:600; color:#1c1c1e;">${safeName} <span style="font-size:10.5px; font-weight:normal; background:rgba(0,122,255,0.1); color:#007AFF; padding:1px 6px; border-radius:4px; margin-left:4px;">${safeModelName}</span></span>
          <span style="font-size:11.5px; color:#8e8e93; font-family:monospace; max-width: 320px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${safeEndpoint}</span>
          <span class="custom-item-status" style="font-size:11px; margin-top:2px;"></span>
        </div>
        <div style="display:flex; gap:6px; align-items:center;">
          <button class="ios-button secondary-btn custom-item-test-btn" style="padding:5px 10px; font-size:12px;" data-id="${safeId}">${testLabel}</button>
          <button class="ios-button custom-item-delete-btn" style="background:rgba(255,59,48,0.1); color:#FF3B30; padding:5px 10px; font-size:12px;" data-id="${safeId}">${delLabel}</button>
        </div>
      `;

      const testBtn = item.querySelector('.custom-item-test-btn');
      const deleteBtn = item.querySelector('.custom-item-delete-btn');
      const statusSpan = item.querySelector('.custom-item-status');

      testBtn.addEventListener('click', () => {
        testBtn.disabled = true;
        statusSpan.textContent = currentUiLang === 'en' ? 'Testing...' : '测试中...';
        statusSpan.style.color = '#007AFF';

        chrome.runtime.sendMessage({
          action: 'testModelConnection',
          provider: m.provider || 'custom',
          apiKey: m.apiKey,
          endpoint: m.endpoint,
          modelName: m.modelName
        }, (res) => {
          testBtn.disabled = false;
          if (chrome.runtime.lastError || !res || !res.success) {
            const err = res?.error || chrome.runtime.lastError?.message || '测试失败';
            statusSpan.textContent = `✗ ${err}`;
            statusSpan.style.color = '#FF3B30';
          } else {
            statusSpan.textContent = `✓ ${res.message || '连接正常'}`;
            statusSpan.style.color = '#34C759';
          }
        });
      });

      deleteBtn.addEventListener('click', () => {
        deleteCustomModel(m.id);
      });

      customModelsList.appendChild(item);
    });
  }

  // 删除自定义模型
  function deleteCustomModel(id) {
    customModels = customModels.filter(m => m.id !== id);
    chrome.storage.local.set({ customModels }, () => {
      renderCustomModels();
      renderDefaultEngineOptions();
    });
  }

  // 界面语言实时切换监听
  if (uiLangSelect) {
    uiLangSelect.addEventListener('change', () => {
      applyOptionsLanguage(uiLangSelect.value);
      saveSettings();
    });
  }

  // 监听输入并实时保存及动态刷新默认引擎列表
  const inputsToWatch = [
    translationPersona, enableSelectionTranslate, autoShowPanel, enableBilingualNotation, triggerMode, defaultTargetLang, defaultEngine,
    glmApiKey, glmModel,
    deeplApiKey, deeplEndpoint, youdaoAppKey, youdaoAppSecret, pdfAction
  ].filter(Boolean);

  inputsToWatch.forEach(input => {
    const eventType = (input.type === 'checkbox' || input.tagName === 'SELECT') ? 'change' : 'input';
    input.addEventListener(eventType, () => {
      saveSettings();
      if (input !== defaultEngine) {
        renderDefaultEngineOptions();
      }
    });
  });

  // 右键菜单单独处理同步 (由 background storage.onChanged 统一维护所有 PDF 右键菜单项)
  if (pdfContextMenu) {
    pdfContextMenu.addEventListener('change', () => {
      saveSettings();
    });
  }

  // --- 本地文件权限与阅读器一键启动 ---
  const openExtensionManageBtn = document.getElementById('open-extension-manage-btn');
  const openStandaloneViewerBtn = document.getElementById('open-standalone-viewer-btn');
  const fileSchemeStatusDesc = document.getElementById('file-scheme-status-desc');

  function checkFileSchemeAccess() {
    if (chrome.extension && chrome.extension.isAllowedFileSchemeAccess && fileSchemeStatusDesc) {
      chrome.extension.isAllowedFileSchemeAccess((isAllowed) => {
        if (isAllowed) {
          fileSchemeStatusDesc.textContent = t('opt.dyn.fileSchemeAllowed', currentUiLang);
          fileSchemeStatusDesc.style.color = '#34c759';
        } else {
          fileSchemeStatusDesc.textContent = t('opt.dyn.fileSchemeDenied', currentUiLang);
          fileSchemeStatusDesc.style.color = '#ff9500';
        }
      });
    }
  }

  if (openExtensionManageBtn) {
    openExtensionManageBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
    });
  }

  if (openStandaloneViewerBtn) {
    openStandaloneViewerBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: chrome.runtime.getURL('pdf_viewer.html') });
    });
  }

  // --- 自定义模型弹窗逻辑 ---
  const modalEndpointHint = document.getElementById('modal-endpoint-hint');
  const modalSearchClearBtn = document.getElementById('modal-search-clear-btn');
  const pickerTabFree = document.getElementById('picker-tab-free');
  const pickerCountAll = document.getElementById('picker-count-all');
  const pickerCountFree = document.getElementById('picker-count-free');
  const pickerCountSelected = document.getElementById('picker-count-selected');
  const pickerFilterTabs = document.querySelectorAll('.picker-filter-tab');

  function showModalStatusBanner(type, text) {
    if (!modalTestStatus) return;
    modalTestStatus.textContent = text;
    modalTestStatus.className = `modal-status-banner ${type}`;
  }

  function hideModalStatusBanner() {
    if (!modalTestStatus) return;
    modalTestStatus.textContent = '';
    modalTestStatus.className = 'modal-status-banner hidden';
  }

  function updateEndpointHint() {
    if (!modalEndpointHint || !modalEndpoint) return;
    const raw = modalEndpoint.value.trim();
    if (!raw) {
      modalEndpointHint.textContent = '';
      modalEndpointHint.className = 'modal-field-hint hidden';
      return;
    }
    try {
      const normalized = normalizeChatEndpoint(raw);
      if (normalized && normalized !== raw) {
        modalEndpointHint.textContent = `实际对话接口将自动补全为: ${normalized}`;
        modalEndpointHint.className = 'modal-field-hint info';
      } else {
        modalEndpointHint.textContent = '';
        modalEndpointHint.className = 'modal-field-hint hidden';
      }
    } catch (err) {
      modalEndpointHint.textContent = err.message;
      modalEndpointHint.className = 'modal-field-hint error';
    }
  }

  function syncPickerFilterTabs() {
    pickerFilterTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.filter === modalPickerFilter);
    });
  }

  function openCustomModal() {
    customModelModal.classList.remove('hidden');
    // 默认选用 DeepSeek 官方推荐模板
    if (modalProvider) {
      modalProvider.value = 'deepseek';
      applyProviderTemplate('deepseek');
    }
  }

  function applyProviderTemplate(providerKey) {
    const tmpl = PROVIDER_TEMPLATES[providerKey] || PROVIDER_TEMPLATES.custom;
    modalEndpoint.value = tmpl.endpoint;
    if (tmpl.placeholder) {
      modalApiKey.placeholder = tmpl.placeholder;
    }
    if (tmpl.defaultModel) {
      modalModelName.placeholder = `搜索或输入模型，推荐: ${tmpl.defaultModel}`;
    } else {
      modalModelName.placeholder = '搜索可用模型，或输入自定义 ID...';
    }
    modalFetchStatus.textContent = '';
    modalFetchStatus.className = 'model-status-text';
    hideModalStatusBanner();
    modalPickerFilter = 'all';
    syncPickerFilterTabs();
    if (modalSearchClearBtn) modalSearchClearBtn.classList.add('hidden');
    if (modalModelPicker) modalModelPicker.classList.add('hidden');
    if (modalPickerList) modalPickerList.innerHTML = '';
    modalFetchedModels = [];
    selectedModelMap.clear();
    updateSelectedUI();
    updateEndpointHint();
  }

  if (modalProvider) {
    modalProvider.addEventListener('change', () => {
      applyProviderTemplate(modalProvider.value);
    });
  }

  if (modalEndpoint) {
    modalEndpoint.addEventListener('input', updateEndpointHint);
  }

  // 智能识别粘贴的 API Key 前缀并自动同步服务商预设
  if (modalApiKey) {
    modalApiKey.addEventListener('input', () => {
      const val = modalApiKey.value.trim();
      if (!val) return;
      if (val.startsWith('sk-or-v1-')) {
        if (modalProvider && modalProvider.value !== 'openrouter') {
          modalProvider.value = 'openrouter';
          applyProviderTemplate('openrouter');
        }
      } else if (val.startsWith('sk-orca-')) {
        if (modalProvider && modalProvider.value !== 'orcarouter') {
          modalProvider.value = 'orcarouter';
          applyProviderTemplate('orcarouter');
        }
      } else if (val.startsWith('gsk_')) {
        if (modalProvider && modalProvider.value !== 'groq') {
          modalProvider.value = 'groq';
          applyProviderTemplate('groq');
        }
      } else if (val.startsWith('AIzaSy')) {
        if (modalProvider && modalProvider.value !== 'gemini') {
          modalProvider.value = 'gemini';
          applyProviderTemplate('gemini');
        }
      }
    });
  }

  addCustomBtn.addEventListener('click', openCustomModal);

  function closeCustomModal() {
    customModelModal.classList.add('hidden');
    modalEndpoint.value = '';
    modalApiKey.value = '';
    modalModelName.value = '';
    modalCustomAlias.value = '';
    modalFetchStatus.textContent = '';
    modalFetchStatus.className = 'model-status-text';
    hideModalStatusBanner();
    if (modalEndpointHint) {
      modalEndpointHint.textContent = '';
      modalEndpointHint.className = 'modal-field-hint hidden';
    }
    if (modalSearchClearBtn) modalSearchClearBtn.classList.add('hidden');
    modalPickerFilter = 'all';
    syncPickerFilterTabs();
    if (modalModelPicker) modalModelPicker.classList.add('hidden');
    if (modalPickerList) modalPickerList.innerHTML = '';
    modalFetchedModels = [];
    selectedModelMap.clear();
    updateSelectedUI();
  }

  // 更新已选模型 Tags 与计数徽标
  function updateSelectedUI() {
    const count = selectedModelMap.size;
    if (modalSelectedCountBadge) {
      modalSelectedCountBadge.textContent = t('opt.dyn.selectedCount', currentUiLang, { count });
      modalSelectedCountBadge.style.color = count > 0 ? '#10b981' : '#007AFF';
    }
    if (pickerCountSelected) {
      pickerCountSelected.textContent = String(count);
    }

    if (modalSaveBtn) {
      if (count > 0) {
        modalSaveBtn.textContent = t('opt.dyn.saveSelected', currentUiLang, { count });
      } else {
        modalSaveBtn.textContent = t('opt.modal.saveBtn', currentUiLang);
      }
    }

    if (!modalSelectedTags) return;

    if (count === 0) {
      modalSelectedTags.innerHTML = '';
      modalSelectedTags.classList.add('hidden');
      return;
    }

    modalSelectedTags.classList.remove('hidden');
    modalSelectedTags.innerHTML = '';

    selectedModelMap.forEach((item, id) => {
      const chip = document.createElement('span');
      chip.className = 'selected-model-chip';
      chip.innerHTML = `
        <span>${escapeHtml(id)}</span>
        <button type="button" class="chip-remove-btn" title="移除此模型">✕</button>
      `;

      chip.querySelector('.chip-remove-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        selectedModelMap.delete(id);
        updateSelectedUI();
        renderModelPicker(modalModelName ? modalModelName.value.trim() : '');
      });

      modalSelectedTags.appendChild(chip);
    });
  }

  function formatContextLabel(ctxLen) {
    const n = Number(ctxLen) || 0;
    if (n < 1000) return '';
    if (n >= 1000000) return `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}M`;
    return `${Math.round(n / 1000)}K`;
  }

  function getFilteredModalModels(query) {
    const q = (query || '').toLowerCase().trim();
    let pool = modalFetchedModels;
    if (modalPickerFilter === 'free') {
      pool = modalFetchedModels.filter(m => m.isFree);
    } else if (modalPickerFilter === 'selected') {
      const fetchedIds = new Set(modalFetchedModels.map(m => m.id));
      const extras = [];
      selectedModelMap.forEach((v, id) => {
        if (!fetchedIds.has(id)) extras.push(v);
      });
      pool = [...extras, ...modalFetchedModels.filter(m => selectedModelMap.has(m.id))];
    }
    return q
      ? pool.filter(m => (m.id && m.id.toLowerCase().includes(q)) || (m.name && m.name.toLowerCase().includes(q)))
      : pool;
  }

  // 渲染模型列表面板及过滤结果 (支持分类筛选、海量模型极速过滤与滚动位置保持)
  function renderModelPicker(query) {
    if (!modalModelPicker || !modalPickerList) return;

    const q = (query || '').trim();
    if (modalSearchClearBtn) {
      modalSearchClearBtn.classList.toggle('hidden', q.length === 0);
    }

    if (!modalFetchedModels || modalFetchedModels.length === 0) {
      modalModelPicker.classList.add('hidden');
      return;
    }

    modalModelPicker.classList.remove('hidden');

    const freeCount = modalFetchedModels.filter(m => m.isFree).length;
    if (pickerCountAll) pickerCountAll.textContent = String(modalFetchedModels.length);
    if (pickerCountFree) pickerCountFree.textContent = String(freeCount);
    if (pickerCountSelected) pickerCountSelected.textContent = String(selectedModelMap.size);
    if (pickerTabFree) {
      pickerTabFree.classList.toggle('hidden', freeCount === 0);
      if (freeCount === 0 && modalPickerFilter === 'free') {
        modalPickerFilter = 'all';
        syncPickerFilterTabs();
      }
    }

    const filtered = getFilteredModalModels(q);

    if (modalPickerSummary) {
      if (q) {
        modalPickerSummary.textContent = `匹配 ${filtered.length} / ${modalFetchedModels.length} 个模型`;
      } else if (modalPickerFilter === 'free') {
        modalPickerSummary.textContent = `共 ${filtered.length} 个免费模型 (点击整行勾选)`;
      } else if (modalPickerFilter === 'selected') {
        modalPickerSummary.textContent = `当前已选 ${filtered.length} 个模型`;
      } else {
        modalPickerSummary.textContent = `共 ${modalFetchedModels.length} 个可用模型 (点击整行勾选)`;
      }
    }

    const prevScrollTop = modalPickerList.scrollTop;
    modalPickerList.innerHTML = '';

    if (filtered.length === 0) {
      const emptyTip = document.createElement('div');
      emptyTip.className = 'picker-empty-tip';
      emptyTip.textContent = q
        ? t('opt.dyn.pickerNoMatch', currentUiLang, { query: q })
        : (modalPickerFilter === 'selected' ? t('opt.dyn.pickerNoSelected', currentUiLang) : t('opt.dyn.pickerNoCategory', currentUiLang));
      modalPickerList.appendChild(emptyTip);
      if (modalToggleSelectAllBtn && modalToggleSelectAllText) {
        modalToggleSelectAllText.textContent = t('opt.engines.selectAll', currentUiLang);
        modalToggleSelectAllBtn.classList.remove('is-all-selected');
      }
      return;
    }

    // 动态同步弹窗模型选择器的“全选 / 取消全选”状态
    if (modalToggleSelectAllBtn && modalToggleSelectAllText) {
      const isAllSelected = filtered.length > 0 && filtered.every(m => selectedModelMap.has(m.id));
      modalToggleSelectAllText.textContent = isAllSelected
        ? t('opt.engines.unselectAll', currentUiLang)
        : t('opt.engines.selectAll', currentUiLang);
      modalToggleSelectAllBtn.classList.toggle('is-all-selected', isAllSelected);
      modalToggleSelectAllBtn.title = isAllSelected
        ? t('opt.dyn.pickerUnselectAllTitle', currentUiLang)
        : t('opt.dyn.pickerSelectAllTitle', currentUiLang);
    }

    // 默认未输入搜索词时展示前 80 项，有搜索词展示前 50 项
    const maxShow = q ? 50 : 80;
    const toRender = filtered.slice(0, maxShow);

    toRender.forEach(item => {
      const isSelected = selectedModelMap.has(item.id);
      const row = document.createElement('div');
      row.className = `picker-item${isSelected ? ' is-selected' : ''}`;

      const slashIdx = item.id.indexOf('/');
      const providerPrefix = slashIdx > 0 ? item.id.slice(0, slashIdx) : '';
      const shortModelId = slashIdx > 0 ? item.id.slice(slashIdx + 1) : item.id;
      const ctxBadge = formatContextLabel(item.contextLength);
      const safeItemName = escapeHtml(item.name || '');

      row.innerHTML = `
        <div class="picker-item-info">
          <div class="picker-item-title-row">
            ${providerPrefix ? `<span class="picker-provider-badge">${escapeHtml(providerPrefix)}</span>` : ''}
            <span class="picker-item-id">${escapeHtml(shortModelId)}</span>
            ${item.isFree ? `<span class="picker-free-badge">${escapeHtml(t('opt.dyn.freeTag', currentUiLang))}</span>` : ''}
            ${ctxBadge ? `<span class="picker-ctx-badge">${escapeHtml(ctxBadge)}</span>` : ''}
          </div>
          ${item.name && item.name !== item.id ? `<span class="picker-item-desc" title="${safeItemName}">${safeItemName}</span>` : ''}
        </div>
        <button type="button" class="picker-add-btn ${isSelected ? 'added' : ''}">
          ${isSelected ? escapeHtml(t('opt.dyn.added', currentUiLang)) : escapeHtml(t('opt.dyn.add', currentUiLang))}
        </button>
      `;

      const toggleRowSelection = (e) => {
        e.stopPropagation();
        if (selectedModelMap.has(item.id)) {
          selectedModelMap.delete(item.id);
        } else {
          selectedModelMap.set(item.id, {
            id: item.id,
            name: item.name || item.id,
            isFree: Boolean(item.isFree),
            contextLength: Number(item.contextLength) || 0
          });
        }
        updateSelectedUI();
        renderModelPicker(modalModelName ? modalModelName.value.trim() : '');
      };

      row.addEventListener('click', toggleRowSelection);
      const btn = row.querySelector('.picker-add-btn');
      if (btn) btn.addEventListener('click', toggleRowSelection);

      modalPickerList.appendChild(row);
    });

    if (filtered.length > maxShow) {
      const moreTip = document.createElement('div');
      moreTip.style.padding = '8px 12px';
      moreTip.style.fontSize = '11px';
      moreTip.style.color = '#64748b';
      moreTip.style.textAlign = 'center';
      moreTip.style.background = '#f8fafc';
      moreTip.textContent = t('opt.dyn.pickerMoreTip', currentUiLang, { maxShow, total: filtered.length });
      modalPickerList.appendChild(moreTip);
    }

    modalPickerList.scrollTop = prevScrollTop;
  }

  // 分类标签切换
  pickerFilterTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      modalPickerFilter = tab.dataset.filter || 'all';
      syncPickerFilterTabs();
      renderModelPicker(modalModelName ? modalModelName.value.trim() : '');
    });
  });

  // 搜索框输入过滤与一键清空
  if (modalModelName) {
    modalModelName.addEventListener('input', () => {
      renderModelPicker(modalModelName.value.trim());
    });
  }
  if (modalSearchClearBtn) {
    modalSearchClearBtn.addEventListener('click', () => {
      if (modalModelName) {
        modalModelName.value = '';
        modalModelName.focus();
      }
      renderModelPicker('');
    });
  }

  // 手动添加单个模型
  if (modalManualAddModelBtn) {
    modalManualAddModelBtn.addEventListener('click', () => {
      const manualId = modalModelName ? modalModelName.value.trim() : '';
      if (!manualId) {
        alert('请在输入框中输入模型 ID！');
        return;
      }
      const existing = modalFetchedModels.find(m => m.id === manualId);
      selectedModelMap.set(manualId, existing || { id: manualId, name: manualId, isFree: false, contextLength: 0 });
      modalModelName.value = '';
      updateSelectedUI();
      renderModelPicker('');
    });
  }

  // 一键清空已选
  if (modalClearSelectedBtn) {
    modalClearSelectedBtn.addEventListener('click', () => {
      selectedModelMap.clear();
      updateSelectedUI();
      renderModelPicker(modalModelName ? modalModelName.value.trim() : '');
    });
  }

  // 弹窗模型选择器：一键全选 / 取消全选切换（仅作用于当前搜索与分类过滤后的集合）
  if (modalToggleSelectAllBtn) {
    modalToggleSelectAllBtn.addEventListener('click', () => {
      if (!modalFetchedModels || modalFetchedModels.length === 0) return;
      const targetList = getFilteredModalModels(modalModelName ? modalModelName.value.trim() : '');
      if (targetList.length === 0) return;

      const isAllSelected = targetList.every(m => selectedModelMap.has(m.id));
      if (isAllSelected) {
        targetList.forEach(m => selectedModelMap.delete(m.id));
      } else {
        targetList.forEach(m => selectedModelMap.set(m.id, {
          id: m.id,
          name: m.name || m.id,
          isFree: Boolean(m.isFree),
          contextLength: Number(m.contextLength) || 0
        }));
      }

      updateSelectedUI();
      renderModelPicker(modalModelName ? modalModelName.value.trim() : '');
    });
  }

  // 一键测试连接 (消耗 <= 2 tokens 极轻量探测；优先使用已选模型，避免搜索关键词误当模型 ID)
  if (modalTestBtn) {
    modalTestBtn.addEventListener('click', () => {
      const provider = modalProvider ? modalProvider.value : 'custom';
      const apiKey = modalApiKey.value.trim();
      const rawEndpoint = modalEndpoint.value.trim();

      let modelName = selectedModelMap.size > 0
        ? Array.from(selectedModelMap.keys())[0]
        : (modalModelName ? modalModelName.value.trim() : '');

      if (!apiKey && provider !== 'ollama') {
        showModalStatusBanner('error', '请先输入 API Key 再进行测试');
        return;
      }

      if (!rawEndpoint && provider === 'custom') {
        showModalStatusBanner('error', '自定义服务商请先输入接口地址');
        return;
      }

      let normalizedEndpoint = rawEndpoint;
      if (rawEndpoint) {
        try {
          normalizedEndpoint = normalizeChatEndpoint(rawEndpoint);
        } catch (err) {
          showModalStatusBanner('error', `✗ ${err.message}`);
          return;
        }
      }

      modalTestBtn.disabled = true;
      showModalStatusBanner('loading', `正在测试模型 ${modelName || '(默认)'} 连通性与密钥...`);

      chrome.runtime.sendMessage({
        action: 'testModelConnection',
        provider,
        apiKey,
        endpoint: normalizedEndpoint,
        modelName
      }, (response) => {
        modalTestBtn.disabled = false;
        if (chrome.runtime.lastError || !response || !response.success) {
          const errMsg = response?.error || chrome.runtime.lastError?.message || '测试失败';
          showModalStatusBanner('error', `✗ ${errMsg}`);
        } else {
          showModalStatusBanner('success', `✓ ${response.message || '连接测试通过'}`);

          // 若未选模型且未填模型，自动将测试通过的模型加入已选
          if (selectedModelMap.size === 0 && !modalModelName.value.trim() && response.model) {
            selectedModelMap.set(response.model, { id: response.model, name: response.model, isFree: false, contextLength: 0 });
            updateSelectedUI();
          }
        }
      });
    });
  }

  closeCustomModalBtn.addEventListener('click', closeCustomModal);
  customModalOverlay.addEventListener('click', closeCustomModal);
  customModelModal.addEventListener('click', (e) => {
    if (e.target === customModelModal) {
      closeCustomModal();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !customModelModal.classList.contains('hidden')) {
      closeCustomModal();
    }
  });

  // 切换 API Key 密文显隐
  modalToggleKey.addEventListener('click', (e) => {
    e.preventDefault();
    if (modalApiKey.type === 'password') {
      modalApiKey.type = 'text';
      modalToggleKey.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;
    } else {
      modalApiKey.type = 'password';
      modalToggleKey.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
    }
  });

  // 弹窗中点击“获取受支持模型”
  modalFetchModelsBtn.addEventListener('click', () => {
    const provider = modalProvider.value;
    const apiKey = modalApiKey.value.trim();
    const endpoint = modalEndpoint.value.trim();

    if (!apiKey && provider !== 'ollama') {
      modalFetchStatus.textContent = '请先输入 API Key 再获取模型';
      modalFetchStatus.className = 'model-status-text error';
      return;
    }

    if (!endpoint && provider === 'custom') {
      modalFetchStatus.textContent = '自定义服务商请先输入接口地址';
      modalFetchStatus.className = 'model-status-text error';
      return;
    }

    modalFetchModelsBtn.disabled = true;
    modalFetchStatus.textContent = '正在获取模型列表...';
    modalFetchStatus.className = 'model-status-text loading';

    chrome.runtime.sendMessage({
      action: 'fetchModels',
      provider,
      apiKey,
      endpoint
    }, (response) => {
      modalFetchModelsBtn.disabled = false;
      if (chrome.runtime.lastError || !response || !response.success) {
        const errMsg = response?.error || chrome.runtime.lastError?.message || '获取失败';
        modalFetchStatus.textContent = `获取失败: ${errMsg}`;
        modalFetchStatus.className = 'model-status-text error';
        return;
      }

      const list = response.models || [];
      modalFetchedModels = list.map(m => typeof m === 'string'
        ? { id: m, name: m, isFree: false, contextLength: 0 }
        : {
          id: m.id,
          name: m.name || m.id,
          isFree: Boolean(m.isFree),
          contextLength: Number(m.contextLength) || 0
        });

      if (modalFetchedModels.length === 0) {
        modalFetchStatus.textContent = '未检索到可用模型，请手动输入模型名称';
        modalFetchStatus.className = 'model-status-text error';
        return;
      }

      // 关键原则：海量模型默认一个都不勾选，由用户搜索挑选
      selectedModelMap.clear();
      modalPickerFilter = 'all';
      syncPickerFilterTabs();
      updateSelectedUI();

      const freeCount = modalFetchedModels.filter(m => m.isFree).length;
      modalFetchStatus.textContent = freeCount > 0
        ? `成功获取 ${modalFetchedModels.length} 个模型（其中 ${freeCount} 个免费，默认未选）`
        : `成功获取 ${modalFetchedModels.length} 个模型 (默认未选)，可在下方搜索后点击添加`;
      modalFetchStatus.className = 'model-status-text success';

      renderModelPicker('');
      if (modalModelName) {
        modalModelName.value = '';
        modalModelName.focus();
      }
    });
  });

  // 保存自定义模型 (支持从已选模型批量入库，或保存单项)
  modalSaveBtn.addEventListener('click', () => {
    const rawEndpoint = modalEndpoint.value.trim();
    const apiKey = modalApiKey.value.trim();
    const customAlias = modalCustomAlias.value.trim();
    const providerKey = modalProvider ? modalProvider.value : 'custom';
    const prefix = PROVIDER_TEMPLATES[providerKey]?.aliasPrefix || '自定义';

    if (!rawEndpoint) {
      showModalStatusBanner('error', '请填写完整的接口地址 (Endpoint)！');
      return;
    }

    let endpoint;
    try {
      endpoint = normalizeChatEndpoint(rawEndpoint);
    } catch (err) {
      showModalStatusBanner('error', err.message);
      return;
    }

    // 情况 A：用户勾选了一个或多个模型
    if (selectedModelMap.size > 0) {
      let addedCount = 0;
      selectedModelMap.forEach((item, modelId) => {
        const exists = customModels.some(m => m.endpoint === endpoint && m.modelName === modelId);
        if (!exists) {
          const displayName = customAlias
            ? (selectedModelMap.size === 1 ? customAlias : `${customAlias} - ${modelId}`)
            : `${prefix} - ${item.name || modelId}`;
          const uid = `${Date.now()}_${addedCount}_${Math.random().toString(36).slice(2, 6)}`;
          customModels.push({
            id: uid,
            provider: providerKey,
            name: displayName,
            endpoint,
            apiKey,
            modelName: modelId
          });
          addedCount++;
        }
      });

      chrome.storage.local.set({ customModels }, () => {
        renderCustomModels();
        renderDefaultEngineOptions();
        closeCustomModal();
      });
      return;
    }

    // 情况 B：用户没有在列表中勾选，但是在输入框中手动填写了模型 ID
    const singleModelName = modalModelName ? modalModelName.value.trim() : '';
    if (singleModelName) {
      const displayName = customAlias || `${prefix} - ${singleModelName}`;
      const newModel = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        provider: providerKey,
        name: displayName,
        endpoint,
        apiKey,
        modelName: singleModelName
      };
      customModels.push(newModel);
      chrome.storage.local.set({ customModels }, () => {
        renderCustomModels();
        renderDefaultEngineOptions();
        closeCustomModal();
      });
      return;
    }

    // 情况 C：既没有选模型，也没有在输入框输入模型
    showModalStatusBanner('error', '请在模型列表中点击【+ 添加】至少选择一个模型，或直接在输入框中输入模型 ID！');
  });

  // 6. 本地文献存储空间管理逻辑 (IndexedDB)
  const storageDocCount = document.getElementById('storage-doc-count');
  const storagePageCount = document.getElementById('storage-page-count');
  const storagePageDetail = document.getElementById('storage-page-detail');
  const storageDiskUsage = document.getElementById('storage-disk-usage');
  const clean30DaysBtn = document.getElementById('clean-30-days-btn');
  const clearAllStorageBtn = document.getElementById('clear-all-storage-btn');
  const refreshStorageBtn = document.getElementById('refresh-storage-btn');
  const jumpToStorageBtn = document.getElementById('jump-to-storage-btn');
  const storageDocsEmpty = document.getElementById('storage-docs-empty');
  const storageDocsTableWrapper = document.getElementById('storage-docs-table-wrapper');
  const storageDocsTbody = document.getElementById('storage-docs-tbody');

  async function renderStorageStats() {
    if (!storageDocCount) return;
    try {
      storageDiskUsage.textContent = '计算中...';
      const stats = await DocStorage.getStorageStats();

      storageDocCount.textContent = stats.docCount;
      storagePageCount.textContent = stats.transPageCount + stats.drawPageCount;
      storagePageDetail.textContent = `${stats.transPageCount} 页译文 · ${stats.drawPageCount} 页批注`;
      storageDiskUsage.textContent = stats.formattedSize;

      if (!stats.docs || stats.docs.length === 0) {
        if (storageDocsEmpty) storageDocsEmpty.classList.remove('hidden');
        if (storageDocsTableWrapper) storageDocsTableWrapper.classList.add('hidden');
        if (storageDocsTbody) storageDocsTbody.innerHTML = '';
      } else {
        if (storageDocsEmpty) storageDocsEmpty.classList.add('hidden');
        if (storageDocsTableWrapper) storageDocsTableWrapper.classList.remove('hidden');
        if (storageDocsTbody) {
          storageDocsTbody.innerHTML = '';
          stats.docs.forEach((doc) => {
            const tr = document.createElement('tr');
            const safeTitle = escapeHtml(doc.title);
            const safeDocId = escapeHtml(doc.id);
            const safeDocIdShort = escapeHtml((doc.id || '').substring(0, 36));
            tr.innerHTML = `
              <td>
                <span class="storage-doc-title" title="${safeTitle}">${safeTitle}</span>
                <span class="storage-doc-id" title="${safeDocId}">${safeDocIdShort}...</span>
              </td>
              <td>${doc.numPages ? `${Number(doc.numPages) || 0} 页` : '-'}</td>
              <td>
                <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                  <span class="storage-badge trans">${Number(doc.transPagesCount) || 0} 页译文</span>
                  <span class="storage-badge draw">${Number(doc.drawPagesCount) || 0} 页批注</span>
                </div>
              </td>
              <td style="font-size: 12px; color: #64748b;">${escapeHtml(formatTimestamp(doc.updatedAt))}</td>
              <td style="text-align: center;">
                <button type="button" class="doc-del-btn" data-doc-id="${safeDocId}" title="删除该篇文献的所有本地缓存">删除</button>
              </td>
            `;
            storageDocsTbody.appendChild(tr);
          });

          // 绑定逐篇删除事件
          storageDocsTbody.querySelectorAll('.doc-del-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
              const targetDocId = e.currentTarget.getAttribute('data-doc-id');
              if (confirm('确定要清除这篇文献在本地的全部翻译与批注记录吗？')) {
                await DocStorage.deleteSingleDoc(targetDocId);
                renderStorageStats();
              }
            });
          });
        }
      }
    } catch (err) {
      console.warn('渲染存储空间统计失败:', err);
    }
  }

  if (refreshStorageBtn) {
    refreshStorageBtn.addEventListener('click', () => {
      renderStorageStats();
    });
  }

  if (clean30DaysBtn) {
    clean30DaysBtn.addEventListener('click', async () => {
      clean30DaysBtn.disabled = true;
      clean30DaysBtn.textContent = '清理中...';
      try {
        const res = await DocStorage.cleanCacheBefore(30);
        if (res.deletedDocs === 0) {
          alert('暂无 30 天前的旧文献缓存，无需清理。');
        } else {
          alert(`清理完成！成功清除 ${res.deletedDocs} 篇旧文献，共释放 ${res.deletedPages} 个历史页面缓存。`);
        }
      } catch (e) {
        alert('清理失败: ' + e.message);
      } finally {
        clean30DaysBtn.disabled = false;
        clean30DaysBtn.textContent = '清空 30 天前缓存';
        renderStorageStats();
      }
    });
  }

  if (clearAllStorageBtn) {
    clearAllStorageBtn.addEventListener('click', async () => {
      if (confirm('警告：确定要清空所有保存在 IndexedDB 中的文献翻译和批注记录吗？此操作不可逆。')) {
        clearAllStorageBtn.disabled = true;
        clearAllStorageBtn.textContent = '清空中...';
        try {
          await DocStorage.clearAllCache();
          alert('已成功清空全部本地文献缓存！');
        } catch (e) {
          alert('清空失败: ' + e.message);
        } finally {
          clearAllStorageBtn.disabled = false;
          clearAllStorageBtn.textContent = '清空所有缓存';
          renderStorageStats();
        }
      }
    });
  }

  if (jumpToStorageBtn) {
    jumpToStorageBtn.addEventListener('click', () => {
      const storageTabBtn = document.querySelector('[data-tab="storage"]');
      if (storageTabBtn) storageTabBtn.click();
    });
  }

  // 7. 用户自定义科研术语库管理 (User Glossary Management)
  function loadUserGlossary() {
    chrome.storage.local.get({ [USER_GLOSSARY_KEY]: [] }, (res) => {
      userGlossary = Array.isArray(res[USER_GLOSSARY_KEY]) ? res[USER_GLOSSARY_KEY] : [];
      renderGlossaryList();
    });
  }

  function renderGlossaryList() {
    if (!glossaryTbody) return;
    const query = (glossarySearch ? glossarySearch.value : '').trim().toLowerCase();
    const filtered = userGlossary.filter(item => {
      return (item.term || '').toLowerCase().includes(query) ||
             (item.zh || '').toLowerCase().includes(query) ||
             (item.note || '').toLowerCase().includes(query) ||
             (item.abbr || '').toLowerCase().includes(query);
    });

    if (glossaryCount) glossaryCount.textContent = userGlossary.length;

    if (filtered.length === 0) {
      if (glossaryListEmpty) glossaryListEmpty.classList.remove('hidden');
      if (glossaryTableWrapper) glossaryTableWrapper.classList.add('hidden');
      glossaryTbody.innerHTML = '';
      return;
    }

    if (glossaryListEmpty) glossaryListEmpty.classList.add('hidden');
    if (glossaryTableWrapper) glossaryTableWrapper.classList.remove('hidden');

    glossaryTbody.innerHTML = '';
    filtered.forEach((item, idx) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="font-weight:600; color:#1c1c1e;">${escapeHtml(item.term)}</td>
        <td style="color:#007aff; font-weight:500;">${escapeHtml(item.zh)}</td>
        <td style="color:#8e8e93; font-family:monospace;">${escapeHtml(item.abbr || '-')}</td>
        <td style="color:#636366; font-size:12px;">${escapeHtml(item.note || item.category || '-')}</td>
        <td style="text-align:center;">
          <button class="doc-del-btn glossary-del-btn" data-index="${idx}">删除</button>
        </td>
      `;
      const delBtn = tr.querySelector('.glossary-del-btn');
      delBtn.addEventListener('click', () => {
        const originalIndex = userGlossary.indexOf(item);
        if (originalIndex >= 0) {
          userGlossary.splice(originalIndex, 1);
          chrome.storage.local.set({ [USER_GLOSSARY_KEY]: userGlossary }, () => {
            renderGlossaryList();
            showSaveToast();
          });
        }
      });
      glossaryTbody.appendChild(tr);
    });
  }

  if (glossaryAddBtn) {
    glossaryAddBtn.addEventListener('click', () => {
      const term = glossaryAddTerm ? glossaryAddTerm.value.trim() : '';
      const zh = glossaryAddZh ? glossaryAddZh.value.trim() : '';
      const abbr = glossaryAddAbbr ? glossaryAddAbbr.value.trim() : '';
      const note = glossaryAddNote ? glossaryAddNote.value.trim() : '';
      const persona = glossaryAddPersona ? glossaryAddPersona.value : 'all';

      if (!term || !zh) {
        alert('请输入英文原词与规范中文译名！');
        return;
      }

      const existingIdx = userGlossary.findIndex(item => item.term.toLowerCase() === term.toLowerCase());
      const newEntry = { term, zh, abbr, note, category: '用户自定义', persona };
      if (existingIdx >= 0) {
        userGlossary[existingIdx] = newEntry;
      } else {
        userGlossary.unshift(newEntry);
      }

      chrome.storage.local.set({ [USER_GLOSSARY_KEY]: userGlossary }, () => {
        if (glossaryAddTerm) glossaryAddTerm.value = '';
        if (glossaryAddZh) glossaryAddZh.value = '';
        if (glossaryAddAbbr) glossaryAddAbbr.value = '';
        if (glossaryAddNote) glossaryAddNote.value = '';
        renderGlossaryList();
        showSaveToast();
      });
    });
  }

  if (glossarySearch) {
    glossarySearch.addEventListener('input', () => {
      renderGlossaryList();
    });
  }

  if (glossaryExportJsonBtn) {
    glossaryExportJsonBtn.addEventListener('click', () => {
      if (userGlossary.length === 0) return alert('当前自定义术语库为空');
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(userGlossary, null, 2));
      const a = document.createElement('a');
      a.setAttribute('href', dataStr);
      a.setAttribute('download', `user_glossary_${new Date().toISOString().slice(0, 10)}.json`);
      a.click();
    });
  }

  // RFC-4180 单行 CSV 解析器 (支持引号内逗号与双引号转义)
  function parseCsvLine(line) {
    const cols = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cols.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());
    return cols;
  }

  if (glossaryExportCsvBtn) {
    glossaryExportCsvBtn.addEventListener('click', () => {
      if (userGlossary.length === 0) return alert('当前自定义术语库为空');
      let csv = '\uFEFF"Term","Translation","Abbr","Note","Persona"\n';
      userGlossary.forEach(item => {
        csv += `"${(item.term || '').replace(/"/g, '""')}","${(item.zh || '').replace(/"/g, '""')}","${(item.abbr || '').replace(/"/g, '""')}","${(item.note || '').replace(/"/g, '""')}","${(item.persona || 'all').replace(/"/g, '""')}"\n`;
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `user_glossary_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  if (glossaryImportBtn && glossaryFileInput) {
    glossaryImportBtn.addEventListener('click', () => {
      glossaryFileInput.click();
    });

    glossaryFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const content = evt.target.result;
          let imported = [];
          if (file.name.endsWith('.json')) {
            const parsed = JSON.parse(content);
            if (Array.isArray(parsed)) {
              imported = parsed;
            } else if (parsed && typeof parsed === 'object' && parsed.terms) {
              imported = Object.entries(parsed.terms).map(([k, v]) => {
                if (typeof v === 'string') return { term: k, zh: v, abbr: '', note: '' };
                return { term: v.en || k, zh: v.zh || v.translation || '', abbr: v.abbr || '', note: v.note || '' };
              });
            }
          } else if (file.name.endsWith('.csv')) {
            const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
            const startIdx = (lines[0] && lines[0].toLowerCase().includes('term')) ? 1 : 0;
            for (let i = startIdx; i < lines.length; i++) {
              const cols = parseCsvLine(lines[i]);
              if (cols[0] && cols[1]) {
                imported.push({
                  term: cols[0],
                  zh: cols[1],
                  abbr: cols[2] || '',
                  note: cols[3] || '',
                  persona: cols[4] || 'all'
                });
              }
            }
          }

          if (imported.length === 0) {
            alert('未能从该文件中解析出有效术语条目');
            return;
          }

          let addedCount = 0;
          imported.forEach(entry => {
            if (entry.term && entry.zh) {
              const exIdx = userGlossary.findIndex(item => item.term.toLowerCase() === entry.term.trim().toLowerCase());
              const itemData = {
                term: entry.term.trim(),
                zh: entry.zh.trim(),
                abbr: (entry.abbr || '').trim(),
                note: (entry.note || '').trim(),
                category: entry.category || '用户导入',
                persona: entry.persona || 'all'
              };
              if (exIdx >= 0) {
                userGlossary[exIdx] = itemData;
              } else {
                userGlossary.push(itemData);
                addedCount++;
              }
            }
          });

          chrome.storage.local.set({ [USER_GLOSSARY_KEY]: userGlossary }, () => {
            renderGlossaryList();
            showSaveToast();
            alert(`成功导入 ${imported.length} 条术语 (新增 ${addedCount} 条，更新 ${imported.length - addedCount} 条)`);
          });
        } catch (err) {
          alert('解析导入文件失败: ' + err.message);
        } finally {
          glossaryFileInput.value = '';
        }
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  if (glossaryClearBtn) {
    glossaryClearBtn.addEventListener('click', () => {
      if (confirm('确定要清空全部自定义科研术语吗？此操作不可逆。')) {
        userGlossary = [];
        chrome.storage.local.set({ [USER_GLOSSARY_KEY]: [] }, () => {
          renderGlossaryList();
          showSaveToast();
        });
      }
    });
  }

  // --- Token 用量与防滥用监控模块 DOM 绑定 ---
  const tokenStatTodayTokens = document.getElementById('token-stat-today-tokens');
  const tokenStatTodayCalls = document.getElementById('token-stat-today-calls');
  const tokenStatTotalTokens = document.getElementById('token-stat-total-tokens');
  const tokenProgressText = document.getElementById('token-progress-text');
  const tokenProgressBar = document.getElementById('token-progress-bar');
  const tokenHardLimitBadge = document.getElementById('token-hard-limit-badge');
  const tokenEngineBreakdown = document.getElementById('token-engine-breakdown');
  const tokenWarnLimitInput = document.getElementById('token-warn-limit-input');
  const tokenHardLimitInput = document.getElementById('token-hard-limit-input');
  const tokenResetTodayBtn = document.getElementById('token-reset-today-btn');
  const tokenResetAllBtn = document.getElementById('token-reset-all-btn');

  function renderTokenStats(stats) {
    if (!stats) return;
    const todayTokens = Number(stats.todayTokens) || 0;
    const todayCalls = Number(stats.todayCalls) || 0;
    const totalTokens = Number(stats.totalTokens) || 0;
    const warnLimit = stats.dailyTokenWarnLimit !== undefined
      ? Number(stats.dailyTokenWarnLimit)
      : TOKEN_LIMIT_DEFAULTS.dailyTokenWarnLimit;
    const hardLimit = stats.dailyTokenHardLimit !== undefined
      ? Number(stats.dailyTokenHardLimit)
      : TOKEN_LIMIT_DEFAULTS.dailyTokenHardLimit;

    if (tokenStatTodayTokens) tokenStatTodayTokens.textContent = todayTokens.toLocaleString();
    if (tokenStatTodayCalls) tokenStatTodayCalls.textContent = t('opt.dyn.callsCount', currentUiLang, { count: todayCalls });
    if (tokenStatTotalTokens) tokenStatTotalTokens.textContent = totalTokens.toLocaleString();

    if (tokenHardLimitBadge) {
      tokenHardLimitBadge.textContent = hardLimit > 0
        ? t('opt.dyn.hardLimitOn', currentUiLang, { limit: hardLimit.toLocaleString() })
        : t('opt.dyn.hardLimitOff', currentUiLang);
    }

    if (tokenProgressText) {
      tokenProgressText.textContent = warnLimit > 0
        ? `${todayTokens.toLocaleString()} / ${warnLimit.toLocaleString()} Tokens`
        : t('opt.dyn.warnOffProgress', currentUiLang, { tokens: todayTokens.toLocaleString() });
    }
    if (tokenProgressBar) {
      const denom = warnLimit > 0 ? warnLimit : (hardLimit > 0 ? hardLimit : 0);
      const pct = denom > 0 ? Math.min(100, Math.round((todayTokens / denom) * 100)) : 0;
      tokenProgressBar.style.width = `${pct}%`;
      if ((hardLimit > 0 && todayTokens >= hardLimit) || (warnLimit > 0 && pct >= 100)) {
        tokenProgressBar.style.background = '#FF3B30';
      } else if (pct >= 80) {
        tokenProgressBar.style.background = '#FF9500';
      } else {
        tokenProgressBar.style.background = 'linear-gradient(90deg, #34C759, #30B0C7)';
      }
    }

    if (tokenEngineBreakdown) {
      const entries = Object.entries(stats.byEngine || {}).filter(([, v]) => Number(v) > 0);
      if (entries.length === 0) {
        tokenEngineBreakdown.classList.add('hidden');
        tokenEngineBreakdown.innerHTML = '';
      } else {
        const ENGINE_LABEL_MAP = {
          glm: '智谱 GLM',
          gemini: 'Gemini',
          deepseek: 'DeepSeek',
          ai_custom: t('opt.dyn.customAiLabel', currentUiLang)
        };
        tokenEngineBreakdown.innerHTML = entries.map(([eng, count]) => {
          const displayEng = ENGINE_LABEL_MAP[eng] || (eng.startsWith('custom_') ? t('opt.dyn.customModelLabel', currentUiLang) : eng);
          return `<span class="token-engine-pill">${escapeHtml(displayEng)}: <strong>${Number(count).toLocaleString()}</strong></span>`;
        }).join('');
        tokenEngineBreakdown.classList.remove('hidden');
      }
    }

    const tokenHistoryWrap = document.getElementById('token-history-wrap');
    const tokenHistoryChart = document.getElementById('token-history-chart');
    if (tokenHistoryWrap && tokenHistoryChart) {
      const historyMap = (stats && typeof stats.history === 'object' && stats.history) ? stats.history : {};
      const now = new Date();
      const formatYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const todayKey = stats?.todayDate || formatYmd(now);
      const [ty, tm, td] = todayKey.split('-').map(Number);
      const baseDate = (ty && tm && td) ? new Date(ty, tm - 1, td) : now;
      const days = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() - i);
        const key = formatYmd(d);
        const entry = key === todayKey
          ? { tokens: Number(stats?.todayTokens) || 0, calls: Number(stats?.todayCalls) || 0 }
          : (historyMap[key] || { tokens: 0, calls: 0 });
        days.push({
          key,
          label: `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
          tokens: Number(entry.tokens) || 0,
          calls: Number(entry.calls) || 0,
          isToday: key === todayKey
        });
      }
      const hasAnyData = days.some((d) => d.tokens > 0 || d.calls > 0);
      if (hasAnyData) {
        const maxTokens = Math.max(...days.map((d) => d.tokens), 1);
        const formatCompact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
        tokenHistoryChart.innerHTML = days.map((d) => {
          const pct = d.tokens > 0 ? Math.max(8, Math.round((d.tokens / maxTokens) * 100)) : 2;
          const title = `${d.key}: ${d.tokens.toLocaleString()} Tokens (${d.calls} 次请求)`;
          return `<div class="token-bar-col${d.isToday ? ' is-today' : ''}" title="${escapeHtml(title)}">` +
            `<span class="token-bar-val">${d.tokens > 0 ? escapeHtml(formatCompact(d.tokens)) : '0'}</span>` +
            `<div class="token-bar-track"><div class="token-bar-fill" style="height:${pct}%"></div></div>` +
            `<span class="token-bar-date">${escapeHtml(d.label)}</span>` +
          `</div>`;
        }).join('');
        tokenHistoryWrap.classList.remove('hidden');
      } else {
        tokenHistoryWrap.classList.add('hidden');
      }
    }

    if (tokenWarnLimitInput && document.activeElement !== tokenWarnLimitInput) {
      tokenWarnLimitInput.value = warnLimit;
    }
    if (tokenHardLimitInput && document.activeElement !== tokenHardLimitInput) {
      tokenHardLimitInput.value = hardLimit;
    }
  }

  function loadTokenMonitorStats() {
    chrome.runtime.sendMessage({ action: 'getTokenStats' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.success) return;
      renderTokenStats(res.stats);
    });
  }

  if (tokenWarnLimitInput || tokenHardLimitInput) {
    const onLimitChange = () => {
      const rawWarn = tokenWarnLimitInput ? parseInt(tokenWarnLimitInput.value, 10) : NaN;
      const rawHard = tokenHardLimitInput ? parseInt(tokenHardLimitInput.value, 10) : NaN;
      const warnVal = Number.isFinite(rawWarn) ? Math.max(0, rawWarn) : TOKEN_LIMIT_DEFAULTS.dailyTokenWarnLimit;
      const hardVal = Number.isFinite(rawHard) ? Math.max(0, rawHard) : TOKEN_LIMIT_DEFAULTS.dailyTokenHardLimit;
      chrome.runtime.sendMessage({
        action: 'updateTokenLimits',
        dailyTokenWarnLimit: warnVal,
        dailyTokenHardLimit: hardVal
      }, (res) => {
        if (res && res.success) {
          renderTokenStats(res.stats);
          showSaveToast();
        }
      });
    };
    if (tokenWarnLimitInput) tokenWarnLimitInput.addEventListener('change', onLimitChange);
    if (tokenHardLimitInput) tokenHardLimitInput.addEventListener('change', onLimitChange);
  }

  if (tokenResetTodayBtn) {
    tokenResetTodayBtn.addEventListener('click', () => {
      if (confirm('确定要将今日 Token 消耗统计清零吗？（每日预警将重新从 0 开始计算）')) {
        chrome.runtime.sendMessage({ action: 'resetTokenStats', scope: 'today' }, (res) => {
          if (res && res.success) {
            renderTokenStats(res.stats);
            showSaveToast();
          }
        });
      }
    });
  }

  if (tokenResetAllBtn) {
    tokenResetAllBtn.addEventListener('click', () => {
      if (confirm('确定要清空全部历史 Token 统计吗？此操作不可逆。')) {
        chrome.runtime.sendMessage({ action: 'resetTokenStats', scope: 'all' }, (res) => {
          if (res && res.success) {
            renderTokenStats(res.stats);
            showSaveToast();
          }
        });
      }
    });
  }

  // 内置科研词典只读浏览器
  const builtinGlossaryPersona = document.getElementById('builtin-glossary-persona');
  const builtinGlossarySearch = document.getElementById('builtin-glossary-search');
  const builtinGlossaryCount = document.getElementById('builtin-glossary-count');
  const builtinGlossaryTbody = document.getElementById('builtin-glossary-tbody');

  const getPersonaBadgeLabel = (persona) => {
    if (persona === 'biochem') return t('opt.dyn.personaBiochem', currentUiLang);
    if (persona === 'economics') return t('opt.dyn.personaEconomics', currentUiLang);
    return persona || t('opt.dyn.personaGeneral', currentUiLang);
  };

  function loadBuiltinGlossary() {
    if (!builtinGlossaryTbody) return;
    const query = builtinGlossarySearch ? builtinGlossarySearch.value.trim() : '';
    const persona = builtinGlossaryPersona ? builtinGlossaryPersona.value : 'all';
    chrome.runtime.sendMessage(
      { action: 'searchBuiltinTerms', query, persona, limit: 60 },
      (resp) => {
        if (chrome.runtime.lastError || !resp) {
          builtinGlossaryTbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#8e8e93;padding:18px;">${escapeHtml(t('opt.dyn.builtinUnavailable', currentUiLang))}</td></tr>`;
          return;
        }
        const items = Array.isArray(resp.items) ? resp.items : [];
        const total = typeof resp.totalMatched === 'number' ? resp.totalMatched : items.length;
        if (builtinGlossaryCount) {
          builtinGlossaryCount.textContent = Number(total).toLocaleString();
        }
        if (items.length === 0) {
          builtinGlossaryTbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#8e8e93;padding:18px;">${escapeHtml(t('opt.dyn.builtinEmpty', currentUiLang))}</td></tr>`;
          return;
        }
        builtinGlossaryTbody.innerHTML = items.map((item) => {
          const badge = getPersonaBadgeLabel(item.persona);
          const domainLabel = item.category
            ? `${badge} · ${item.category}`
            : badge;
          return `<tr>` +
            `<td>${escapeHtml(domainLabel)}</td>` +
            `<td><strong>${escapeHtml(item.en || '')}</strong></td>` +
            `<td>${escapeHtml(item.zh || '')}</td>` +
            `<td>${escapeHtml(item.abbr || '—')}</td>` +
          `</tr>`;
        }).join('');
      }
    );
  }

  let builtinGlossaryTimer = null;
  if (builtinGlossarySearch) {
    builtinGlossarySearch.addEventListener('input', () => {
      clearTimeout(builtinGlossaryTimer);
      builtinGlossaryTimer = setTimeout(loadBuiltinGlossary, 180);
    });
  }
  if (builtinGlossaryPersona) {
    builtinGlossaryPersona.addEventListener('change', loadBuiltinGlossary);
  }

  // 初始化加载与路由锚点直达
  loadSettings();
  loadTokenMonitorStats();
  loadBuiltinGlossary();

  const routeHash = (window.location.hash || '').replace(/^#/, '');
  const TAB_HASHES = new Set(['general', 'engines', 'glossary', 'pdf-settings', 'storage', 'about']);
  if (routeHash === 'token-monitor') {
    const enginesTabBtn = document.querySelector('[data-tab="engines"]');
    if (enginesTabBtn) enginesTabBtn.click();
    setTimeout(() => {
      const targetSec = document.getElementById('token-monitor-section');
      if (targetSec) targetSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  } else if (TAB_HASHES.has(routeHash)) {
    const tabBtn = document.querySelector(`[data-tab="${routeHash}"]`);
    if (tabBtn) tabBtn.click();
  }
});
