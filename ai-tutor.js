(function () {
  "use strict";

  if (window.__studyFlowAiLoaded) return;
  window.__studyFlowAiLoaded = true;

  var DEFAULT_MODEL = "gemini-helium";
  var FAST_FALLBACK_MODEL = "gemini-3.5-flash-lite";
  var ENDPOINT_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
  var API_KEY_STORAGE = "studyflow_ai_api_key_v1";
  var MODEL_STORAGE = "studyflow_ai_model_v1";
  var MODELS_CACHE_STORAGE = "studyflow_ai_models_cache_v1";
  var CHAT_STORAGE = "studyflow_ai_history_v1";
  var MIC_LANG_STORAGE = "studyflow_ai_mic_lang_v1";
  var MAX_SAVED_MESSAGES = 36;
  var MAX_CONTEXT_MESSAGES = 10;
  var MAX_CONTEXT_IMAGES = 1;
  var TEXT_FIRST_TOKEN_TIMEOUT_MS = 15000;
  var IMAGE_FIRST_TOKEN_TIMEOUT_MS = 25000;

  var ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  var MAX_RAW_IMAGE_BYTES = 12 * 1024 * 1024;
  var MAX_GIF_BYTES = 4 * 1024 * 1024;
  var RESIZE_THRESHOLD_BYTES = 1.5 * 1024 * 1024;
  var MAX_IMAGE_DIM = 1600;
  var DEFAULT_IMAGE_PROMPT = "Analyze this image and explain it clearly for study.";

  var MODEL_PRIORITY = {
    "gemini-helium": 100,
    "gemini-4-hydrogen": 95,
    "gemini-3.5-flash-lite": 90,
    "gemini-4-neon": 85,
    "gemini-4-carbon": 80
  };

  var SYSTEM_PROMPT =
    "You are Study AI, a concise and clear study assistant inside the StudyFlow student planner. " +
    "Keep answers crisp and direct by default unless the user asks for deep detail. " +
    "Explain concepts simply, break complex topics into small steps, use short examples where helpful, " +
    "and format revision notes with clean bullet points. When the user uploads an image (such as handwritten notes, " +
    "textbook pages, diagrams, code screenshots, or exam questions), analyze it carefully, read visible text accurately, " +
    "and explain or solve it step by step.";

  var STARTER_PROMPTS = [
    {
      title: "Explain simply",
      desc: "Turn a tough concept into plain words with one clear example",
      prompt: "Explain this topic in simple words with one example: "
    },
    {
      title: "Atomic steps",
      desc: "Break a chapter, algorithm, or derivation into tiny steps",
      prompt: "Break this concept into small atomic steps: "
    },
    {
      title: "Viva practice",
      desc: "Get 3 likely oral exam questions with crisp answers",
      prompt: "Give 3 short viva questions with brief answers on: "
    },
    {
      title: "Revision sheet",
      desc: "Summarize pasted notes into fast bullet points for exams",
      prompt: "Summarize this into crisp exam revision bullet points: "
    }
  ];

  var tabAi = document.getElementById("tab-ai");
  var viewAi = document.getElementById("view-ai");
  if (!tabAi || !viewAi) return;

  var otherTabs = document.querySelectorAll(".org-page-tab[data-view]");
  var otherViews = [
    document.getElementById("view-dashboard"),
    document.getElementById("view-stats"),
    document.getElementById("view-plan")
  ];
  var tabDashboard = document.getElementById("tab-dashboard");
  var statsBackBtn = document.getElementById("stats-back-btn");
  var planBackBtn = document.getElementById("plan-back-btn");

  var SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var isFileProtocol = window.location && window.location.protocol === "file:";

  var apiKey = loadApiKey();
  var selectedModel = loadSelectedModel();
  var availableModels = loadModelsCache();
  var history = loadHistory();
  var micLang = loadMicLang();
  var pendingImage = null;
  var isSending = false;
  var isLoadingModels = false;
  var settingsOpen = !apiKey;
  var clearConfirmTimer = null;
  var activeAbortController = null;
  var recognition = null;
  var isRecording = false;
  var recognitionBase = "";

  function loadApiKey() {
    try {
      return (localStorage.getItem(API_KEY_STORAGE) || "").trim();
    } catch (_) {
      return "";
    }
  }

  function saveApiKeyValue(val) {
    apiKey = val.trim();
    try {
      if (apiKey) localStorage.setItem(API_KEY_STORAGE, apiKey);
      else localStorage.removeItem(API_KEY_STORAGE);
    } catch (_) {}
  }

  function loadSelectedModel() {
    try {
      var saved = (localStorage.getItem(MODEL_STORAGE) || DEFAULT_MODEL).trim();
      if (!saved || /^gemini-4-argon\b/i.test(saved)) return DEFAULT_MODEL;
      return saved;
    } catch (_) {
      return DEFAULT_MODEL;
    }
  }

  function saveSelectedModel(id) {
    selectedModel = (id || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
    try {
      localStorage.setItem(MODEL_STORAGE, selectedModel);
    } catch (_) {}
  }

  function loadMicLang() {
    try {
      return localStorage.getItem(MIC_LANG_STORAGE) === "hi-IN" ? "hi-IN" : "en-IN";
    } catch (_) {
      return "en-IN";
    }
  }

  function saveMicLang(lang) {
    micLang = lang === "hi-IN" ? "hi-IN" : "en-IN";
    try {
      localStorage.setItem(MIC_LANG_STORAGE, micLang);
    } catch (_) {}
  }

  function loadModelsCache() {
    try {
      var raw = localStorage.getItem(MODELS_CACHE_STORAGE);
      var parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (m) {
        return m && typeof m.id === "string" && m.id.trim().length > 0 && !/^gemini-4-argon\b/i.test(m.id);
      });
    } catch (_) {
      return [];
    }
  }

  function saveModelsCache(list) {
    availableModels = Array.isArray(list) ? list : [];
    try {
      if (availableModels.length > 0) {
        localStorage.setItem(MODELS_CACHE_STORAGE, JSON.stringify(availableModels));
      } else {
        localStorage.removeItem(MODELS_CACHE_STORAGE);
      }
    } catch (_) {}
  }

  function loadHistory() {
    try {
      var raw = localStorage.getItem(CHAT_STORAGE);
      var parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (item) {
        return (
          item &&
          (item.role === "user" || item.role === "model") &&
          typeof item.text === "string" &&
          item.text.trim().length > 0
        );
      });
    } catch (_) {
      return [];
    }
  }

  function persistHistory() {
    var trimmed = history.slice(-MAX_SAVED_MESSAGES);
    history = trimmed;
    var serializable = trimmed.map(function (item) {
      var rec = { role: item.role, text: item.text };
      if (item.imageName) rec.imageName = item.imageName;
      return rec;
    });
    try {
      localStorage.setItem(CHAT_STORAGE, JSON.stringify(serializable));
    } catch (_) {}
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function svgIcon(shapes, size, className) {
    var ns = "http://www.w3.org/2000/svg";
    var px = String(size || 18);
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", px);
    svg.setAttribute("height", px);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    if (className) svg.setAttribute("class", className);

    for (var i = 0; i < shapes.length; i++) {
      var spec = shapes[i];
      var child = document.createElementNS(ns, spec.tag);
      for (var k in spec.attrs) {
        if (Object.prototype.hasOwnProperty.call(spec.attrs, k)) {
          child.setAttribute(k, String(spec.attrs[k]));
        }
      }
      svg.appendChild(child);
    }
    return svg;
  }

  function iconSpark(size) {
    return svgIcon([
      { tag: "path", attrs: { d: "M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z" } }
    ], size || 18);
  }

  function iconSettings(size) {
    return svgIcon([
      { tag: "circle", attrs: { cx: 12, cy: 12, r: 3 } },
      { tag: "path", attrs: { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" } }
    ], size || 15);
  }

  function iconTrash(size) {
    return svgIcon([
      { tag: "polyline", attrs: { points: "3 6 5 6 21 6" } },
      { tag: "path", attrs: { d: "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" } },
      { tag: "path", attrs: { d: "M10 11v6" } },
      { tag: "path", attrs: { d: "M14 11v6" } },
      { tag: "path", attrs: { d: "M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" } }
    ], size || 15);
  }

  function iconBack(size) {
    return svgIcon([
      { tag: "line", attrs: { x1: 19, y1: 12, x2: 5, y2: 12 } },
      { tag: "polyline", attrs: { points: "12 19 5 12 12 5" } }
    ], size || 15);
  }

  function iconEye(visible) {
    if (visible) {
      return svgIcon([
        { tag: "path", attrs: { d: "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" } },
        { tag: "path", attrs: { d: "M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" } },
        { tag: "line", attrs: { x1: 1, y1: 1, x2: 23, y2: 23 } }
      ], 16);
    }
    return svgIcon([
      { tag: "path", attrs: { d: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" } },
      { tag: "circle", attrs: { cx: 12, cy: 12, r: 3 } }
    ], 16);
  }

  function iconImage() {
    return svgIcon([
      { tag: "rect", attrs: { x: 3, y: 3, width: 18, height: 18, rx: 3, ry: 3 } },
      { tag: "circle", attrs: { cx: 8.5, cy: 8.5, r: 1.5 } },
      { tag: "path", attrs: { d: "M21 15l-4.5-4.5a2 2 0 0 0-2.8 0L5 19" } }
    ], 17);
  }

  function iconMic(recording) {
    if (recording) {
      return svgIcon([
        { tag: "rect", attrs: { x: 7, y: 7, width: 10, height: 10, rx: 2, fill: "currentColor", stroke: "none" } }
      ], 17);
    }
    return svgIcon([
      { tag: "rect", attrs: { x: 9, y: 2, width: 6, height: 11, rx: 3 } },
      { tag: "path", attrs: { d: "M5 10a7 7 0 0 0 14 0" } },
      { tag: "line", attrs: { x1: 12, y1: 17, x2: 12, y2: 22 } },
      { tag: "line", attrs: { x1: 8, y1: 22, x2: 16, y2: 22 } }
    ], 17);
  }

  function iconSend(stopping) {
    if (stopping) {
      return svgIcon([
        { tag: "rect", attrs: { x: 7, y: 7, width: 10, height: 10, rx: 2, fill: "currentColor", stroke: "none" } }
      ], 14);
    }
    return svgIcon([
      { tag: "line", attrs: { x1: 22, y1: 2, x2: 11, y2: 13 } },
      { tag: "polygon", attrs: { points: "22 2 15 22 11 13 2 9 22 2" } }
    ], 14);
  }

  function iconCopy(done) {
    if (done) {
      return svgIcon([
        { tag: "polyline", attrs: { points: "20 6 9 17 4 12" } }
      ], 13);
    }
    return svgIcon([
      { tag: "rect", attrs: { x: 9, y: 9, width: 13, height: 13, rx: 2, ry: 2 } },
      { tag: "path", attrs: { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" } }
    ], 13);
  }

  function iconRefresh() {
    return svgIcon([
      { tag: "polyline", attrs: { points: "23 4 23 10 17 10" } },
      { tag: "path", attrs: { d: "M20.49 15a9 9 0 1 1-2.12-9.36L23 10" } }
    ], 13);
  }

  function iconChevron(size, cls) {
    return svgIcon([
      { tag: "polyline", attrs: { points: "6 9 12 15 18 9" } }
    ], size || 14, cls);
  }

  function replaceChildIcon(node, iconEl) {
    while (node.firstChild) node.removeChild(node.firstChild);
    node.appendChild(iconEl);
  }

  /* Rebuild #view-ai into a crisp workspace while preserving all IDs */
  function buildWorkspace() {
    while (viewAi.firstChild) viewAi.removeChild(viewAi.firstChild);

    /* Top Bar */
    var topbar = el("div", "ai-topbar");
    var topLeft = el("div", "ai-topbar-left");
    var brandMark = el("div", "ai-brand-mark");
    brandMark.appendChild(iconSpark(18));
    var titleEl = el("h2", "ai-title", "Study AI");

    var headerStatusBtn = el("button", "ai-status-pill");
    headerStatusBtn.type = "button";
    headerStatusBtn.id = "ai-header-status";
    headerStatusBtn.title = "Open Gemini settings";
    headerStatusBtn.appendChild(el("span", "ai-status-dot"));
    var headerStatusLabel = el("span", "ai-status-label", "Add API key");
    headerStatusBtn.appendChild(headerStatusLabel);

    topLeft.appendChild(brandMark);
    topLeft.appendChild(titleEl);
    topLeft.appendChild(headerStatusBtn);

    var topActions = el("div", "ai-topbar-actions");

    var settingsToggleBtn = el("button", "ai-ghost-btn");
    settingsToggleBtn.type = "button";
    settingsToggleBtn.id = "ai-settings-toggle";
    settingsToggleBtn.setAttribute("aria-expanded", settingsOpen ? "true" : "false");
    settingsToggleBtn.setAttribute("aria-controls", "ai-settings-drawer");
    settingsToggleBtn.appendChild(iconSettings(15));
    settingsToggleBtn.appendChild(el("span", "ai-btn-label-hide-sm", "Settings"));

    var clearChatBtn = el("button", "ai-ghost-btn");
    clearChatBtn.type = "button";
    clearChatBtn.id = "ai-clear-chat-btn";
    clearChatBtn.title = "Clear conversation";
    clearChatBtn.appendChild(iconTrash(15));
    var clearLabel = el("span", "ai-btn-label-hide-sm", "Clear");
    clearChatBtn.appendChild(clearLabel);

    var backBtn = el("button", "ai-ghost-btn");
    backBtn.type = "button";
    backBtn.id = "ai-back-btn";
    backBtn.appendChild(iconBack(15));
    backBtn.appendChild(el("span", "ai-btn-label-hide-sm", "Dashboard"));

    topActions.appendChild(settingsToggleBtn);
    topActions.appendChild(clearChatBtn);
    topActions.appendChild(backBtn);
    topbar.appendChild(topLeft);
    topbar.appendChild(topActions);

    /* Collapsible Settings Drawer */
    var drawer = el("div", "ai-settings-drawer");
    drawer.id = "ai-settings-drawer";
    drawer.hidden = !settingsOpen;

    var grid = el("div", "ai-settings-grid");

    /* API Key Field */
    var keyField = el("div", "ai-field");
    var keyHead = el("div", "ai-field-head");
    var keyLabel = el("label", "ai-field-label", "Gemini API Key");
    keyLabel.htmlFor = "ai-api-key-input";
    var keyStatus = el("span", "ai-mini-badge", "Not set");
    keyStatus.id = "ai-key-status";
    keyHead.appendChild(keyLabel);
    keyHead.appendChild(keyStatus);

    var keyRow = el("div", "ai-field-row");
    var keyInputWrap = el("div", "ai-input-wrap");
    var apiKeyInput = el("input", "ai-input has-icon-end");
    apiKeyInput.type = "password";
    apiKeyInput.id = "ai-api-key-input";
    apiKeyInput.placeholder = "Paste your Gemini API key...";
    apiKeyInput.autocomplete = "off";
    apiKeyInput.spellcheck = false;

    var keyToggleBtn = el("button", "ai-inline-eye");
    keyToggleBtn.type = "button";
    keyToggleBtn.id = "ai-key-toggle-btn";
    keyToggleBtn.title = "Show API key";
    keyToggleBtn.setAttribute("aria-label", "Show API key");
    keyToggleBtn.appendChild(iconEye(false));

    keyInputWrap.appendChild(apiKeyInput);
    keyInputWrap.appendChild(keyToggleBtn);

    var keySaveBtn = el("button", "ai-primary-sm", "Save");
    keySaveBtn.type = "button";
    keySaveBtn.id = "ai-key-save-btn";

    var keyClearBtn = el("button", "ai-outline-sm is-danger", "Remove");
    keyClearBtn.type = "button";
    keyClearBtn.id = "ai-key-clear-btn";
    keyClearBtn.hidden = true;

    keyRow.appendChild(keyInputWrap);
    keyRow.appendChild(keySaveBtn);
    keyRow.appendChild(keyClearBtn);
    keyField.appendChild(keyHead);
    keyField.appendChild(keyRow);

    /* Model Field */
    var modelField = el("div", "ai-field");
    var modelHead = el("div", "ai-field-head");
    var modelLabel = el("label", "ai-field-label", "Gemini Model");
    modelLabel.htmlFor = "ai-model-select";
    var modelStatus = el("span", "ai-mini-badge", "Default");
    modelStatus.id = "ai-model-status";
    modelHead.appendChild(modelLabel);
    modelHead.appendChild(modelStatus);

    var modelRow = el("div", "ai-field-row");
    var selectWrap = el("div", "ai-select-wrap");
    var modelSelect = el("select", "ai-select");
    modelSelect.id = "ai-model-select";
    modelSelect.setAttribute("aria-label", "Select Gemini model");
    selectWrap.appendChild(modelSelect);
    selectWrap.appendChild(iconChevron(15, "ai-select-chevron"));

    var modelRefreshBtn = el("button", "ai-outline-sm", "Load Latest");
    modelRefreshBtn.type = "button";
    modelRefreshBtn.id = "ai-model-refresh-btn";

    modelRow.appendChild(selectWrap);
    modelRow.appendChild(modelRefreshBtn);
    modelField.appendChild(modelHead);
    modelField.appendChild(modelRow);

    grid.appendChild(keyField);
    grid.appendChild(modelField);

    var settingsNote = el(
      "p",
      "ai-settings-note",
      "Stored only in this browser (localStorage). Never committed to GitHub. Get a key from Google AI Studio (aistudio.google.com)."
    );
    drawer.appendChild(grid);
    drawer.appendChild(settingsNote);

    /* Unified Chat Workspace */
    var workspace = el("div", "ai-workspace");

    var messagesEl = el("div", "ai-messages");
    messagesEl.id = "ai-messages";
    messagesEl.setAttribute("role", "log");
    messagesEl.setAttribute("aria-live", "polite");
    messagesEl.setAttribute("aria-label", "Study AI conversation");

    var streamInner = el("div", "ai-stream-inner");

    /* Empty State */
    var welcomeEl = el("div", "ai-empty");
    welcomeEl.id = "ai-welcome";
    var welcomeBadge = el("div", "ai-empty-badge");
    welcomeBadge.appendChild(iconSpark(22));
    var welcomeTitle = el("h3", "ai-empty-title", "What are we studying today?");
    var welcomeSub = el(
      "p",
      "ai-empty-sub",
      "Ask a doubt, upload notes or screenshots to analyze, or pick a quick study template below."
    );

    var starterGrid = el("div", "ai-starter-grid");
    for (var s = 0; s < STARTER_PROMPTS.length; s++) {
      var sp = STARTER_PROMPTS[s];
      var card = el("button", "ai-starter-card org-ai-chip");
      card.type = "button";
      card.setAttribute("data-prompt", sp.prompt);
      card.appendChild(el("span", "ai-starter-title", sp.title));
      card.appendChild(el("span", "ai-starter-desc", sp.desc));
      starterGrid.appendChild(card);
    }

    welcomeEl.appendChild(welcomeBadge);
    welcomeEl.appendChild(welcomeTitle);
    welcomeEl.appendChild(welcomeSub);
    welcomeEl.appendChild(starterGrid);
    streamInner.appendChild(welcomeEl);
    messagesEl.appendChild(streamInner);

    /* Docked Composer Area */
    var dock = el("div", "ai-composer-dock");
    var dockInner = el("div", "ai-dock-inner");

    /* Dismissible Banner */
    var banner = el("div", "ai-banner");
    banner.id = "ai-error-banner";
    banner.setAttribute("role", "alert");
    banner.hidden = true;
    var bannerText = el("span", "ai-banner-text");
    var bannerClose = el("button", "ai-banner-close", "\u00d7");
    bannerClose.type = "button";
    bannerClose.setAttribute("aria-label", "Dismiss message");
    banner.appendChild(bannerText);
    banner.appendChild(bannerClose);

    /* Compact Chips Strip (visible only during active chat) */
    var chipsBar = el("div", "ai-chips-bar");
    chipsBar.setAttribute("aria-label", "Quick study prompts");
    chipsBar.hidden = true;
    for (var c = 0; c < STARTER_PROMPTS.length; c++) {
      var cp = el("button", "ai-chip org-ai-chip", STARTER_PROMPTS[c].title);
      cp.type = "button";
      cp.setAttribute("data-prompt", STARTER_PROMPTS[c].prompt);
      chipsBar.appendChild(cp);
    }

    /* Composer Form */
    var chatForm = el("form", "ai-composer");
    chatForm.id = "ai-chat-form";

    var preview = el("div", "ai-preview");
    preview.id = "ai-image-preview";
    preview.hidden = true;
    var thumb = el("img", "ai-preview-thumb");
    thumb.id = "ai-preview-thumb";
    thumb.alt = "Selected image preview";
    var previewInfo = el("div", "ai-preview-info");
    var previewName = el("span", "ai-preview-name");
    previewName.id = "ai-preview-name";
    var previewSize = el("span", "ai-preview-size");
    previewSize.id = "ai-preview-size";
    previewInfo.appendChild(previewName);
    previewInfo.appendChild(previewSize);
    var previewRemove = el("button", "ai-preview-remove", "\u00d7");
    previewRemove.type = "button";
    previewRemove.id = "ai-image-remove-btn";
    previewRemove.setAttribute("aria-label", "Remove attached image");
    preview.appendChild(thumb);
    preview.appendChild(previewInfo);
    preview.appendChild(previewRemove);

    var promptInput = el("textarea", "ai-textarea");
    promptInput.id = "ai-prompt-input";
    promptInput.rows = 1;
    promptInput.placeholder = "Ask a doubt, paste notes, or drop an image...";
    promptInput.setAttribute("aria-label", "Ask Study AI");

    var fileInput = el("input");
    fileInput.type = "file";
    fileInput.id = "ai-image-input";
    fileInput.accept = ALLOWED_IMAGE_TYPES.join(",");
    fileInput.hidden = true;

    var foot = el("div", "ai-composer-foot");
    var tools = el("div", "ai-composer-tools");

    var imageBtn = el("button", "ai-tool-btn");
    imageBtn.type = "button";
    imageBtn.id = "ai-image-btn";
    imageBtn.title = "Upload image (PNG, JPG, WebP, GIF) or paste with Ctrl+V";
    imageBtn.setAttribute("aria-label", "Upload an image for analysis");
    imageBtn.appendChild(iconImage());

    var micBtn = el("button", "ai-tool-btn");
    micBtn.type = "button";
    micBtn.id = "ai-mic-btn";
    micBtn.title = SpeechRecognitionCtor
      ? "Voice typing (speak to type)"
      : "Voice typing not supported in this browser (try Chrome or Edge)";
    micBtn.setAttribute("aria-label", "Speak to type message");
    micBtn.setAttribute("aria-pressed", "false");
    micBtn.appendChild(iconMic(false));

    var langWrap = el("div", "ai-lang-wrap");
    var micLangSelect = el("select", "ai-mic-lang");
    micLangSelect.id = "ai-mic-lang";
    micLangSelect.setAttribute("aria-label", "Voice input language");
    var optEn = el("option", "", "EN (IN)");
    optEn.value = "en-IN";
    var optHi = el("option", "", "HI");
    optHi.value = "hi-IN";
    micLangSelect.appendChild(optEn);
    micLangSelect.appendChild(optHi);
    micLangSelect.value = micLang;
    langWrap.appendChild(micLangSelect);
    langWrap.appendChild(iconChevron(13, "ai-lang-chevron"));

    var hint = el("span", "ai-hint", "Enter to send \u00b7 Shift+Enter new line \u00b7 Ctrl+V image");

    tools.appendChild(imageBtn);
    tools.appendChild(micBtn);
    tools.appendChild(langWrap);
    tools.appendChild(hint);

    var sendBtn = el("button", "ai-send-btn is-idle");
    sendBtn.type = "submit";
    sendBtn.id = "ai-send-btn";
    sendBtn.appendChild(el("span", "", "Send"));
    sendBtn.appendChild(iconSend(false));

    foot.appendChild(tools);
    foot.appendChild(sendBtn);

    chatForm.appendChild(preview);
    chatForm.appendChild(promptInput);
    chatForm.appendChild(fileInput);
    chatForm.appendChild(foot);

    dockInner.appendChild(banner);
    dockInner.appendChild(chipsBar);
    dockInner.appendChild(chatForm);
    dock.appendChild(dockInner);

    workspace.appendChild(messagesEl);
    workspace.appendChild(dock);

    viewAi.appendChild(topbar);
    viewAi.appendChild(drawer);
    viewAi.appendChild(workspace);

    return {
      headerStatusBtn: headerStatusBtn,
      headerStatusLabel: headerStatusLabel,
      settingsToggleBtn: settingsToggleBtn,
      clearChatBtn: clearChatBtn,
      clearLabel: clearLabel,
      backBtn: backBtn,
      drawer: drawer,
      apiKeyInput: apiKeyInput,
      keyStatus: keyStatus,
      keyToggleBtn: keyToggleBtn,
      keySaveBtn: keySaveBtn,
      keyClearBtn: keyClearBtn,
      modelSelect: modelSelect,
      modelStatus: modelStatus,
      modelRefreshBtn: modelRefreshBtn,
      messagesEl: messagesEl,
      streamInner: streamInner,
      welcomeEl: welcomeEl,
      banner: banner,
      bannerText: bannerText,
      bannerClose: bannerClose,
      chipsBar: chipsBar,
      chatForm: chatForm,
      preview: preview,
      thumb: thumb,
      previewName: previewName,
      previewSize: previewSize,
      previewRemove: previewRemove,
      promptInput: promptInput,
      fileInput: fileInput,
      imageBtn: imageBtn,
      micBtn: micBtn,
      micLangSelect: micLangSelect,
      sendBtn: sendBtn
    };
  }

  var ui = buildWorkspace();

  /* UI Helpers */
  function showBanner(msg, tone) {
    if (!msg) {
      ui.bannerText.textContent = "";
      ui.banner.hidden = true;
      return;
    }
    ui.banner.classList.remove("is-warn", "is-info");
    if (tone === "warn") ui.banner.classList.add("is-warn");
    else if (tone === "info") ui.banner.classList.add("is-info");
    ui.bannerText.textContent = msg;
    ui.banner.hidden = false;
  }

  function setSettingsOpen(open) {
    settingsOpen = Boolean(open);
    ui.drawer.hidden = !settingsOpen;
    ui.settingsToggleBtn.classList.toggle("is-active", settingsOpen);
    ui.settingsToggleBtn.setAttribute("aria-expanded", settingsOpen ? "true" : "false");
  }

  function updateHeaderStatus() {
    ui.headerStatusBtn.classList.remove("is-ready", "is-loading");
    if (!apiKey) {
      ui.headerStatusLabel.textContent = "Add API key";
      return;
    }
    if (isLoadingModels) {
      ui.headerStatusBtn.classList.add("is-loading");
      ui.headerStatusLabel.textContent = "Loading models...";
      return;
    }
    ui.headerStatusBtn.classList.add("is-ready");
    ui.headerStatusLabel.textContent = selectedModel || DEFAULT_MODEL;
  }

  function updateKeyUI() {
    var hasKey = Boolean(apiKey);
    ui.keyStatus.textContent = hasKey ? "Saved" : "Not set";
    ui.keyStatus.classList.toggle("is-saved", hasKey);
    ui.keyClearBtn.hidden = !hasKey;
    updateHeaderStatus();
  }

  function setModelStatus(label, isOk) {
    ui.modelStatus.textContent = label;
    ui.modelStatus.classList.toggle("is-saved", Boolean(isOk));
  }

  function autoResizeTextarea() {
    ui.promptInput.style.height = "auto";
    var next = Math.min(Math.max(ui.promptInput.scrollHeight, 44), 180);
    ui.promptInput.style.height = next + "px";
    updateSendButtonState();
  }

  function updateSendButtonState() {
    if (isSending) {
      ui.sendBtn.classList.remove("is-idle");
      ui.sendBtn.classList.add("is-stop");
      ui.sendBtn.setAttribute("aria-label", "Stop generating");
      ui.sendBtn.title = "Stop generating";
      replaceChildIcon(ui.sendBtn, el("span", "", "Stop"));
      ui.sendBtn.appendChild(iconSend(true));
      return;
    }
    ui.sendBtn.classList.remove("is-stop");
    var hasContent = ui.promptInput.value.trim().length > 0 || Boolean(pendingImage);
    ui.sendBtn.classList.toggle("is-idle", !hasContent);
    ui.sendBtn.setAttribute("aria-label", "Send message");
    ui.sendBtn.title = "Send (Enter)";
    replaceChildIcon(ui.sendBtn, el("span", "", "Send"));
    ui.sendBtn.appendChild(iconSend(false));
  }

  function resetClearConfirm() {
    if (clearConfirmTimer) {
      clearTimeout(clearConfirmTimer);
      clearConfirmTimer = null;
    }
    ui.clearChatBtn.classList.remove("is-danger-confirm");
    ui.clearLabel.textContent = "Clear";
  }

  function updateClearButtonState() {
    ui.clearChatBtn.disabled = isSending || history.length === 0;
    if (history.length === 0) resetClearConfirm();
  }

  function isNearBottom() {
    return ui.messagesEl.scrollHeight - ui.messagesEl.scrollTop - ui.messagesEl.clientHeight < 120;
  }

  function scrollToBottom(force) {
    if (force || isNearBottom()) {
      ui.messagesEl.scrollTop = ui.messagesEl.scrollHeight;
    }
  }

  function copyText(text, btn, doneLabel) {
    function markDone() {
      btn.classList.add("is-done");
      if (btn.classList.contains("ai-code-copy")) {
        btn.textContent = doneLabel || "Copied";
      } else {
        replaceChildIcon(btn, iconCopy(true));
        btn.appendChild(el("span", "", doneLabel || "Copied"));
      }
      setTimeout(function () {
        btn.classList.remove("is-done");
        if (btn.classList.contains("ai-code-copy")) {
          btn.textContent = "Copy";
        } else {
          replaceChildIcon(btn, iconCopy(false));
          btn.appendChild(el("span", "", "Copy"));
        }
      }, 1600);
    }

    function fallbackCopy() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        markDone();
      } catch (_) {}
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(markDone).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  /* Navigation */
  function openAiView() {
    for (var i = 0; i < otherViews.length; i++) {
      if (otherViews[i]) otherViews[i].hidden = true;
    }
    for (var j = 0; j < otherTabs.length; j++) {
      otherTabs[j].classList.remove("active");
      otherTabs[j].removeAttribute("aria-current");
    }
    viewAi.hidden = false;
    tabAi.classList.add("active");
    tabAi.setAttribute("aria-current", "page");
    scrollToBottom(true);
    autoResizeTextarea();
    if (apiKey && availableModels.length === 0 && !isLoadingModels) {
      fetchAvailableModels(true, false, false);
    }
  }

  function closeAiView() {
    stopMicIfActive();
    resetClearConfirm();
    viewAi.hidden = true;
    tabAi.classList.remove("active");
    tabAi.removeAttribute("aria-current");
  }

  /* Model Discovery */
  function renderModelSelect() {
    while (ui.modelSelect.firstChild) ui.modelSelect.removeChild(ui.modelSelect.firstChild);

    if (availableModels.length === 0) {
      var fallbackOpt = el("option", "", selectedModel + " (default)");
      fallbackOpt.value = selectedModel;
      ui.modelSelect.appendChild(fallbackOpt);
      ui.modelSelect.value = selectedModel;
      setModelStatus("Default", false);
      updateHeaderStatus();
      return;
    }

    var found = false;
    for (var i = 0; i < availableModels.length; i++) {
      var m = availableModels[i];
      var opt = el("option", "", m.displayName && m.displayName !== m.id ? m.displayName + " (" + m.id + ")" : m.id);
      opt.value = m.id;
      if (m.id === selectedModel) found = true;
      ui.modelSelect.appendChild(opt);
    }

    if (!found) saveSelectedModel(availableModels[0].id);
    ui.modelSelect.value = selectedModel;
    setModelStatus("Live", true);
    updateHeaderStatus();
  }

  function parseModelInfo(rawModel) {
    var id = String(rawModel.name || "").replace(/^models\//, "");
    var verMatch = /^gemini-(\d+(?:\.\d+)?)/i.exec(id);
    var version = verMatch ? parseFloat(verMatch[1]) : 0;
    var priority = MODEL_PRIORITY[id.toLowerCase()] || 0;
    if (!priority) {
      if (version >= 4) priority = 70;
      else if (/flash-lite/i.test(id)) priority = 50 + version;
      else if (/flash/i.test(id)) priority = 60 + version;
      else if (/pro/i.test(id)) priority = 52 + version;
      else priority = version;
    }
    return {
      id: id,
      displayName: String(rawModel.displayName || id),
      version: version,
      priority: priority,
      isPreview: /preview/i.test(id),
      isExp: /-exp\b/i.test(id),
      isSnapshot: /-\d{3}$/.test(id)
    };
  }

  function isSuitableChatModel(rawModel) {
    if (!rawModel || typeof rawModel.name !== "string") return false;
    var methods = rawModel.supportedGenerationMethods;
    if (!Array.isArray(methods) || methods.indexOf("generateContent") === -1) return false;
    var id = rawModel.name.replace(/^models\//, "");
    if (!/^gemini-/i.test(id)) return false;
    if (/^gemini-4-argon\b/i.test(id)) return false;
    return !/(embedding|imagen|veo|tts|audio|live|aqa|bisheng|robotics|computer-use|image|customtools|deep-research|learnlm|dialog|transcri|decision)/i.test(id);
  }

  function compareModels(a, b) {
    if (a.isSnapshot !== b.isSnapshot) return a.isSnapshot ? 1 : -1;
    if (a.isExp !== b.isExp) return a.isExp ? 1 : -1;
    if (a.priority !== b.priority) return b.priority - a.priority;
    if (a.isPreview !== b.isPreview) return a.isPreview ? 1 : -1;
    if (a.version !== b.version) return b.version - a.version;
    return a.id.localeCompare(b.id);
  }

  function fetchAllModelPages(pageToken, pagesLeft, acc) {
    var url = ENDPOINT_BASE + "?pageSize=200" + (pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : "");
    return fetch(url, {
      method: "GET",
      headers: { "x-goog-api-key": apiKey }
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var apiMsg = data && data.error && data.error.message ? data.error.message : "";
          if (res.status === 400 || res.status === 401 || res.status === 403) {
            throw new Error("API key rejected (" + res.status + "). Check your Gemini API key" + (apiMsg ? ": " + apiMsg : "."));
          }
          if (res.status === 429) {
            throw new Error("Rate limit reached (429). Wait a moment and try again.");
          }
          throw new Error("Could not load models (" + res.status + ")" + (apiMsg ? ": " + apiMsg : "."));
        }
        var items = Array.isArray(data.models) ? data.models : [];
        var merged = acc.concat(items);
        if (data.nextPageToken && pagesLeft > 1) {
          return fetchAllModelPages(data.nextPageToken, pagesLeft - 1, merged);
        }
        return merged;
      });
    });
  }

  function fetchAvailableModels(autoSelectLatest, showErrors, collapseOnSuccess) {
    if (isLoadingModels) return Promise.resolve();
    if (!apiKey) {
      if (showErrors) {
        setSettingsOpen(true);
        showBanner("Paste and save your Gemini API key first, then click Load Latest.", "warn");
        ui.apiKeyInput.focus();
      }
      return Promise.resolve();
    }

    isLoadingModels = true;
    ui.modelRefreshBtn.disabled = true;
    ui.modelRefreshBtn.textContent = "Loading...";
    setModelStatus("Loading...", false);
    updateHeaderStatus();

    return fetchAllModelPages("", 5, [])
      .then(function (rawList) {
        var seen = {};
        var cleaned = [];
        for (var i = 0; i < rawList.length; i++) {
          if (!isSuitableChatModel(rawList[i])) continue;
          var info = parseModelInfo(rawList[i]);
          if (seen[info.id]) continue;
          seen[info.id] = true;
          cleaned.push(info);
        }
        cleaned.sort(compareModels);
        if (cleaned.length === 0) {
          throw new Error("No chat-capable Gemini models were returned for this API key.");
        }
        var compact = cleaned.map(function (m) {
          return { id: m.id, displayName: m.displayName };
        });
        saveModelsCache(compact);
        if (autoSelectLatest) saveSelectedModel(compact[0].id);
        renderModelSelect();
        if (showErrors) showBanner("", "");
        if (collapseOnSuccess) {
          setSettingsOpen(false);
          ui.promptInput.focus();
        }
      })
      .catch(function (err) {
        setModelStatus("Error", false);
        if (showErrors) {
          setSettingsOpen(true);
          showBanner(err && err.message ? err.message : "Could not load Gemini models. Check your internet connection.", "error");
        }
      })
      .then(function () {
        isLoadingModels = false;
        ui.modelRefreshBtn.disabled = false;
        ui.modelRefreshBtn.textContent = "Load Latest";
        updateHeaderStatus();
      });
  }

  /* Safe DOM Markdown Renderer (Zero innerHTML) */
  function appendInline(parent, text) {
    var re = /(`[^`]+`|\*\*[^*\n]+\*\*|\*[^\s*](?:[^*\n]*[^\s*])?\*)/g;
    var lastIndex = 0;
    var match;
    while ((match = re.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      var token = match[0];
      if (token.charAt(0) === "`" && token.charAt(token.length - 1) === "`") {
        parent.appendChild(el("code", "", token.slice(1, -1)));
      } else if (token.slice(0, 2) === "**" && token.slice(-2) === "**") {
        parent.appendChild(el("strong", "", token.slice(2, -2)));
      } else if (token.charAt(0) === "*" && token.charAt(token.length - 1) === "*") {
        parent.appendChild(el("em", "", token.slice(1, -1)));
      } else {
        parent.appendChild(document.createTextNode(token));
      }
      lastIndex = re.lastIndex;
    }
    if (lastIndex < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function renderMarkdownSafe(text, container) {
    var lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
    var inCode = false;
    var codeLang = "";
    var codeLines = [];
    var paraLines = [];
    var listEl = null;
    var listTag = null;

    function flushParagraph() {
      if (paraLines.length === 0) return;
      var p = document.createElement("p");
      for (var k = 0; k < paraLines.length; k++) {
        if (k > 0) p.appendChild(document.createElement("br"));
        appendInline(p, paraLines[k]);
      }
      container.appendChild(p);
      paraLines = [];
    }

    function flushList() {
      listEl = null;
      listTag = null;
    }

    function flushCode() {
      var codeText = codeLines.join("\n");
      var wrap = el("div", "ai-code-block");
      var head = el("div", "ai-code-head");
      head.appendChild(el("span", "ai-code-lang", codeLang || "code"));
      var copyBtn = el("button", "ai-code-copy", "Copy");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", function () {
        copyText(codeText, copyBtn, "Copied");
      });
      head.appendChild(copyBtn);

      var pre = document.createElement("pre");
      pre.appendChild(el("code", "", codeText));
      wrap.appendChild(head);
      wrap.appendChild(pre);
      container.appendChild(wrap);

      codeLines = [];
      codeLang = "";
      inCode = false;
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var trimmed = line.trim();

      var fenceMatch = /^```(\S*)/.exec(trimmed);
      if (fenceMatch) {
        if (inCode) {
          flushCode();
        } else {
          flushParagraph();
          flushList();
          inCode = true;
          codeLang = fenceMatch[1] || "";
        }
        continue;
      }

      if (inCode) {
        codeLines.push(line);
        continue;
      }

      if (trimmed === "") {
        flushParagraph();
        flushList();
        continue;
      }

      if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
        flushParagraph();
        flushList();
        container.appendChild(document.createElement("hr"));
        continue;
      }

      var headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        flushParagraph();
        flushList();
        var hTag = headingMatch[1].length <= 2 ? "h3" : "h4";
        var hEl = document.createElement(hTag);
        appendInline(hEl, headingMatch[2]);
        container.appendChild(hEl);
        continue;
      }

      var quoteMatch = /^>\s*(.+)$/.exec(trimmed);
      if (quoteMatch) {
        flushParagraph();
        flushList();
        var bq = document.createElement("blockquote");
        appendInline(bq, quoteMatch[1]);
        container.appendChild(bq);
        continue;
      }

      var bulletMatch = /^[-*]\s+(.+)$/.exec(trimmed);
      if (bulletMatch) {
        flushParagraph();
        if (listTag !== "ul") {
          listEl = document.createElement("ul");
          listTag = "ul";
          container.appendChild(listEl);
        }
        var uli = document.createElement("li");
        appendInline(uli, bulletMatch[1]);
        listEl.appendChild(uli);
        continue;
      }

      var numMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
      if (numMatch) {
        flushParagraph();
        if (listTag !== "ol") {
          listEl = document.createElement("ol");
          listTag = "ol";
          container.appendChild(listEl);
        }
        var oli = document.createElement("li");
        appendInline(oli, numMatch[1]);
        listEl.appendChild(oli);
        continue;
      }

      flushList();
      paraLines.push(line);
    }

    if (inCode) flushCode();
    flushParagraph();
  }

  /* Message Rendering */
  function createMessageNode(item, isLastAssistant) {
    var wrap = el("div", "ai-msg " + (item.role === "user" ? "is-user" : "is-assistant"));

    if (item.role === "user") {
      var bubble = el("div", "ai-user-bubble");
      if (item.image && item.image.dataUrl) {
        var imgEl = el("img", "ai-msg-img");
        imgEl.src = item.image.dataUrl;
        imgEl.alt = item.image.name || "Uploaded study image";
        bubble.appendChild(imgEl);
      } else if (item.imageName) {
        bubble.appendChild(el("div", "ai-msg-img-tag", "Image: " + item.imageName));
      }
      bubble.appendChild(el("div", "ai-user-text", item.text));
      wrap.appendChild(bubble);
      return wrap;
    }

    var avatar = el("div", "ai-avatar");
    avatar.appendChild(iconSpark(15));
    var col = el("div", "ai-assistant-col");
    var body = el("div", "ai-msg-body");
    renderMarkdownSafe(item.text, body);

    var actions = el("div", "ai-msg-actions");
    var copyBtn = el("button", "ai-action-chip");
    copyBtn.type = "button";
    copyBtn.appendChild(iconCopy(false));
    copyBtn.appendChild(el("span", "", "Copy"));
    copyBtn.addEventListener("click", function () {
      copyText(item.text, copyBtn, "Copied");
    });
    actions.appendChild(copyBtn);

    if (isLastAssistant) {
      var regenBtn = el("button", "ai-action-chip");
      regenBtn.type = "button";
      regenBtn.appendChild(iconRefresh());
      regenBtn.appendChild(el("span", "", "Regenerate"));
      regenBtn.addEventListener("click", handleRegenerate);
      actions.appendChild(regenBtn);
    }

    col.appendChild(body);
    col.appendChild(actions);
    wrap.appendChild(avatar);
    wrap.appendChild(col);
    return wrap;
  }

  function createStreamingNode(initialStatus) {
    var wrap = el("div", "ai-msg is-assistant");
    wrap.id = "ai-loading-msg";
    var avatar = el("div", "ai-avatar");
    avatar.appendChild(iconSpark(15));
    var col = el("div", "ai-assistant-col");

    var waitRow = el("div", "");
    waitRow.style.cssText = "display:flex;align-items:center;gap:10px;padding:4px 0;";

    var dots = el("div", "ai-loading-dots");
    dots.setAttribute("aria-label", "Generating response");
    dots.appendChild(el("span", "ai-dot"));
    dots.appendChild(el("span", "ai-dot"));
    dots.appendChild(el("span", "ai-dot"));

    var statusEl = el("span", "", initialStatus || "Thinking...");
    statusEl.style.cssText = "font-size:0.8rem;color:var(--ai-text-secondary);";

    waitRow.appendChild(dots);
    waitRow.appendChild(statusEl);

    var streamBody = el("div", "ai-msg-body");
    streamBody.hidden = true;

    col.appendChild(waitRow);
    col.appendChild(streamBody);
    wrap.appendChild(avatar);
    wrap.appendChild(col);

    var active = true;
    var renderTimer = null;
    var pendingText = "";

    function flushRender() {
      renderTimer = null;
      if (!active) return;
      waitRow.hidden = true;
      streamBody.hidden = false;
      while (streamBody.firstChild) streamBody.removeChild(streamBody.firstChild);
      renderMarkdownSafe(pendingText, streamBody);
      scrollToBottom(false);
    }

    return {
      wrap: wrap,
      setStatus: function (text) {
        if (!active) return;
        statusEl.textContent = text;
      },
      showStreamText: function (text) {
        if (!active) return;
        pendingText = text;
        if (waitRow.hidden === false) {
          flushRender();
          return;
        }
        if (renderTimer === null) {
          renderTimer = setTimeout(flushRender, 60);
        }
      },
      finish: function () {
        active = false;
        if (renderTimer !== null) {
          clearTimeout(renderTimer);
          renderTimer = null;
        }
      }
    };
  }

  function renderAllMessages() {
    while (ui.streamInner.firstChild) ui.streamInner.removeChild(ui.streamInner.firstChild);

    if (history.length === 0) {
      ui.welcomeEl.hidden = false;
      ui.chipsBar.hidden = true;
      ui.streamInner.appendChild(ui.welcomeEl);
      updateClearButtonState();
      return;
    }

    ui.welcomeEl.hidden = true;
    ui.chipsBar.hidden = false;
    var lastIdx = history.length - 1;
    for (var i = 0; i < history.length; i++) {
      var isLastModel = i === lastIdx && history[i].role === "model";
      ui.streamInner.appendChild(createMessageNode(history[i], isLastModel));
    }
    updateClearButtonState();
    scrollToBottom(true);
  }

  /* Image Pipeline */
  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function setPendingImage(imgObj) {
    pendingImage = imgObj || null;
    if (!pendingImage) {
      ui.preview.hidden = true;
      ui.thumb.removeAttribute("src");
      ui.previewName.textContent = "";
      ui.previewSize.textContent = "";
      ui.fileInput.value = "";
      updateSendButtonState();
      return;
    }
    ui.thumb.src = pendingImage.dataUrl;
    ui.previewName.textContent = pendingImage.name;
    ui.previewSize.textContent = formatBytes(pendingImage.sizeBytes) + " \u00b7 ready to analyze";
    ui.preview.hidden = false;
    updateSendButtonState();
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("Could not read the selected image file.")); };
      reader.readAsDataURL(file);
    });
  }

  function prepareImageFile(file) {
    if (!file) return Promise.reject(new Error("No image selected."));
    var mime = String(file.type || "").toLowerCase();
    if (ALLOWED_IMAGE_TYPES.indexOf(mime) === -1) {
      return Promise.reject(new Error("Unsupported file type. Upload PNG, JPG, WebP, or GIF."));
    }
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      return Promise.reject(new Error("Image is too large (max 12 MB). Please choose a smaller file."));
    }
    if (mime === "image/gif" && file.size > MAX_GIF_BYTES) {
      return Promise.reject(new Error("GIF images must be 4 MB or smaller."));
    }
    var safeName = file.name && file.name.trim() ? file.name.trim() : "pasted-image." + (mime.split("/")[1] || "png");

    return readFileAsDataUrl(file).then(function (rawDataUrl) {
      var commaIdx = rawDataUrl.indexOf(",");
      if (commaIdx === -1) throw new Error("Could not process image data.");
      if (mime === "image/gif") {
        return {
          mimeType: mime,
          data: rawDataUrl.slice(commaIdx + 1),
          dataUrl: rawDataUrl,
          name: safeName,
          sizeBytes: file.size
        };
      }
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () {
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          if (w <= MAX_IMAGE_DIM && h <= MAX_IMAGE_DIM && file.size <= RESIZE_THRESHOLD_BYTES) {
            resolve({
              mimeType: mime,
              data: rawDataUrl.slice(commaIdx + 1),
              dataUrl: rawDataUrl,
              name: safeName,
              sizeBytes: file.size
            });
            return;
          }
          var scale = Math.min(1, MAX_IMAGE_DIM / Math.max(w, h));
          var targetW = Math.max(1, Math.round(w * scale));
          var targetH = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          var ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve({
              mimeType: mime,
              data: rawDataUrl.slice(commaIdx + 1),
              dataUrl: rawDataUrl,
              name: safeName,
              sizeBytes: file.size
            });
            return;
          }
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          var outDataUrl = canvas.toDataURL("image/jpeg", 0.88);
          var outComma = outDataUrl.indexOf(",");
          var outBase64 = outComma !== -1 ? outDataUrl.slice(outComma + 1) : "";
          resolve({
            mimeType: "image/jpeg",
            data: outBase64,
            dataUrl: outDataUrl,
            name: safeName,
            sizeBytes: Math.round((outBase64.length * 3) / 4)
          });
        };
        img.onerror = function () {
          reject(new Error("Could not decode that image. Try another PNG or JPG."));
        };
        img.src = rawDataUrl;
      });
    });
  }

  function handleImageSelected(file) {
    if (!file || isSending) return;
    showBanner("", "");
    prepareImageFile(file)
      .then(function (prepared) {
        setPendingImage(prepared);
        ui.promptInput.focus();
      })
      .catch(function (err) {
        showBanner(err && err.message ? err.message : "Could not attach image.", "error");
        ui.fileInput.value = "";
      });
  }

  /* Voice Typing (Web Speech API) */
  function updateMicUI(recording) {
    isRecording = recording;
    ui.micBtn.classList.toggle("is-recording", recording);
    ui.micBtn.setAttribute("aria-pressed", recording ? "true" : "false");
    ui.micBtn.setAttribute("aria-label", recording ? "Stop voice typing" : "Speak to type message");
    ui.micBtn.title = recording ? "Stop listening" : "Voice typing (speak to type)";
    replaceChildIcon(ui.micBtn, iconMic(recording));
  }

  function stopMicIfActive() {
    if (recognition && isRecording) {
      try {
        recognition.stop();
      } catch (_) {
        updateMicUI(false);
      }
    }
  }

  function toggleMic() {
    if (isSending) return;
    if (!SpeechRecognitionCtor) {
      showBanner("Voice typing is not supported in this browser. Try Chrome or Edge.", "warn");
      return;
    }
    if (isRecording && recognition) {
      stopMicIfActive();
      return;
    }
    showBanner("", "");

    var rec = new SpeechRecognitionCtor();
    recognition = rec;
    rec.lang = micLang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onstart = function () {
      recognitionBase = ui.promptInput.value.trim();
      updateMicUI(true);
    };

    rec.onresult = function (event) {
      if (!event || !event.results) return;
      var finals = [];
      var interims = [];
      for (var i = 0; i < event.results.length; i++) {
        var r = event.results[i];
        var txt = r && r[0] && r[0].transcript ? r[0].transcript.trim() : "";
        if (!txt) continue;
        if (r.isFinal) finals.push(txt);
        else interims.push(txt);
      }
      var joined = [recognitionBase, finals.join(" "), interims.join(" ")]
        .filter(function (s) { return s && s.trim().length > 0; })
        .join(" ");
      ui.promptInput.value = joined;
      autoResizeTextarea();
      ui.promptInput.scrollTop = ui.promptInput.scrollHeight;
    };

    rec.onerror = function (event) {
      var code = event && event.error ? event.error : "";
      if (code === "aborted") return;
      if (code === "no-speech") {
        showBanner("No speech detected. Check your microphone and try again.", "warn");
      } else if (code === "not-allowed" || code === "service-not-allowed") {
        if (isFileProtocol) {
          showBanner("Voice typing is blocked on local file:/// URLs. Once pushed to GitHub Pages (HTTPS), mic permission will work normally.", "warn");
        } else {
          showBanner("Microphone access denied. Allow mic permission in browser site settings and try again.", "warn");
        }
      } else if (code === "audio-capture") {
        showBanner("No microphone found on this device.", "warn");
      } else if (code === "network") {
        showBanner("Voice recognition needs an internet connection.", "warn");
      } else {
        showBanner("Voice input stopped (" + (code || "unknown error") + ").", "warn");
      }
    };

    rec.onend = function () {
      if (recognition === rec) {
        updateMicUI(false);
        recognition = null;
      }
    };

    try {
      rec.start();
    } catch (_) {
      updateMicUI(false);
      recognition = null;
      showBanner("Could not start microphone. Please try again.", "warn");
    }
  }

  /* Gemini API Streaming + Silent Fast Failover */
  function buildContentsPayload() {
    var slice = history.slice(-MAX_CONTEXT_MESSAGES);
    while (slice.length > 0 && slice[0].role !== "user") slice.shift();

    var keepImageIndices = {};
    var keptCount = 0;
    var minImageIdx = Math.max(0, slice.length - 3);
    for (var idx = slice.length - 1; idx >= minImageIdx; idx--) {
      if (slice[idx].image && slice[idx].image.data && keptCount < MAX_CONTEXT_IMAGES) {
        keepImageIndices[idx] = true;
        keptCount += 1;
      }
    }

    return slice.map(function (item, i) {
      var parts = [];
      if (item.text) parts.push({ text: item.text });
      if (keepImageIndices[i] && item.image) {
        parts.push({
          inline_data: { mime_type: item.image.mimeType, data: item.image.data }
        });
      }
      if (parts.length === 0) parts.push({ text: DEFAULT_IMAGE_PROMPT });
      return { role: item.role, parts: parts };
    });
  }

  function hasImageInContents(contents) {
    for (var i = 0; i < contents.length; i++) {
      var parts = contents[i].parts || [];
      for (var j = 0; j < parts.length; j++) {
        if (parts[j] && parts[j].inline_data) return true;
      }
    }
    return false;
  }

  function extractReplyText(data) {
    if (!data || !Array.isArray(data.candidates) || data.candidates.length === 0) {
      if (data && data.promptFeedback && data.promptFeedback.blockReason) {
        throw new Error("Request blocked (" + data.promptFeedback.blockReason + "). Try rephrasing or another image.");
      }
      throw new Error("No response returned by Gemini. Please try again.");
    }
    var cand = data.candidates[0];
    var parts = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
    var chunks = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] && parts[i].thought !== true && typeof parts[i].text === "string") {
        chunks.push(parts[i].text);
      }
    }
    var reply = chunks.join("").trim();
    if (!reply) {
      var reason = cand && cand.finishReason ? " (" + cand.finishReason + ")" : "";
      throw new Error("Received an empty response" + reason + ". Please try rephrasing.");
    }
    return reply;
  }

  function createAttemptSignal(userSignal, timeoutMs) {
    var localController = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timedOut = false;
    var userAborted = false;
    var timer = null;

    function onUserAbort() {
      userAborted = true;
      if (localController) localController.abort();
    }

    if (userSignal) {
      if (userSignal.aborted) {
        onUserAbort();
      } else {
        userSignal.addEventListener("abort", onUserAbort, { once: true });
      }
    }

    if (localController && timeoutMs > 0) {
      timer = setTimeout(function () {
        if (!userAborted) {
          timedOut = true;
          localController.abort();
        }
      }, timeoutMs);
    }

    return {
      signal: localController ? localController.signal : undefined,
      didTimeout: function () { return timedOut; },
      didUserAbort: function () { return userAborted; },
      clearTimer: function () {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
      cleanup: function () {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        if (userSignal) {
          userSignal.removeEventListener("abort", onUserAbort);
        }
      }
    };
  }

  function parseSseLine(rawLine, state) {
    if (!rawLine || rawLine.indexOf("data:") !== 0) return;
    var payload = rawLine.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    var data;
    try {
      data = JSON.parse(payload);
    } catch (_) {
      return;
    }
    if (data && data.error) {
      var apiErr = new Error(data.error.message || "Streaming error from Gemini.");
      apiErr.status = Number(data.error.code) || 500;
      throw apiErr;
    }
    if (data && data.promptFeedback && data.promptFeedback.blockReason) {
      throw new Error("Request blocked (" + data.promptFeedback.blockReason + "). Try rephrasing or another image.");
    }
    var cand = data && Array.isArray(data.candidates) && data.candidates[0];
    if (!cand) return;
    if (cand.finishReason) state.finishReason = cand.finishReason;
    var parts = cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] && parts[i].thought !== true && typeof parts[i].text === "string") {
        state.text += parts[i].text;
        if (state.text.trim().length > 0) state.gotText = true;
      }
    }
  }

  function buildHttpError(status, apiMsg, modelId, isPrimary) {
    var err;
    if (status === 503) {
      err = new Error("Model \"" + modelId + "\" is temporarily busy (503). Try another model in Settings.");
      err.status = 503;
      return err;
    }
    if (status === 400 || status === 401 || status === 403) {
      err = new Error("Request rejected (" + status + "). Check your API key or model support" + (apiMsg ? ": " + apiMsg : "."));
      err.status = status;
      return err;
    }
    if (status === 404) {
      if (isPrimary) fetchAvailableModels(false, false, false);
      err = new Error("Model \"" + modelId + "\" not found (404). Open Settings and click Load Latest" + (apiMsg ? ": " + apiMsg : "."));
      err.status = 404;
      return err;
    }
    if (status === 429) {
      err = new Error("Rate limit or quota reached (429). Try another model from Settings or wait a moment.");
      err.status = 429;
      return err;
    }
    err = new Error("Request failed (" + status + ")" + (apiMsg ? ": " + apiMsg : "."));
    err.status = status;
    return err;
  }

  function streamModelOnce(modelId, body, userSignal, isPrimary, timeoutMs, onChunk) {
    var endpoint = ENDPOINT_BASE + "/" + encodeURIComponent(modelId) + ":streamGenerateContent?alt=sse";
    var attempt = createAttemptSignal(userSignal, timeoutMs);
    var fetchOpts = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(body)
    };
    if (attempt.signal) fetchOpts.signal = attempt.signal;

    var state = { text: "", gotText: false, finishReason: "" };

    return fetch(endpoint, fetchOpts).then(function (res) {
      if (!res.ok) {
        attempt.clearTimer();
        return res.json().catch(function () { return {}; }).then(function (data) {
          var apiMsg = data && data.error && data.error.message ? data.error.message : "";
          throw buildHttpError(res.status, apiMsg, modelId, isPrimary);
        });
      }

      if (!res.body || typeof res.body.getReader !== "function" || typeof TextDecoder === "undefined") {
        attempt.clearTimer();
        return res.json().then(function (data) {
          var full = extractReplyText(data);
          state.text = full;
          state.gotText = true;
          if (onChunk) onChunk(full);
          return full;
        });
      }

      var reader = res.body.getReader();
      var decoder = new TextDecoder("utf-8");
      var buffer = "";

      function pump() {
        return reader.read().then(function (result) {
          if (result.done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              var tailLines = buffer.split(/\r?\n/);
              for (var t = 0; t < tailLines.length; t++) {
                parseSseLine(tailLines[t], state);
              }
            }
            attempt.cleanup();
            var finalText = state.text.trim();
            if (!finalText) {
              var reason = state.finishReason ? " (" + state.finishReason + ")" : "";
              throw new Error("Received an empty response" + reason + ". Please try rephrasing.");
            }
            if (onChunk) onChunk(finalText);
            return finalText;
          }

          var prevLen = state.text.length;
          buffer += decoder.decode(result.value, { stream: true });
          var lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || "";
          for (var i = 0; i < lines.length; i++) {
            parseSseLine(lines[i], state);
          }

          if (state.gotText) {
            attempt.clearTimer();
            if (onChunk && state.text.length > prevLen) {
              onChunk(state.text);
            }
          }

          return pump();
        });
      }

      return pump();
    }).catch(function (err) {
      attempt.cleanup();
      if (attempt.didTimeout()) {
        var timeoutErr = new Error("Model \"" + modelId + "\" took too long to respond.");
        timeoutErr.status = 504;
        timeoutErr.isTimeout = true;
        throw timeoutErr;
      }
      if (attempt.didUserAbort()) {
        var abortErr = new Error("Aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      if (state.gotText && err) {
        err.gotPartialText = true;
      }
      throw err;
    });
  }

  function requestGemini(userSignal, callbacks) {
    var onStatus = callbacks && callbacks.onStatus ? callbacks.onStatus : function () {};
    var onChunk = callbacks && callbacks.onChunk ? callbacks.onChunk : function () {};

    var primaryModel = selectedModel || DEFAULT_MODEL;
    var contents = buildContentsPayload();
    var timeoutMs = hasImageInContents(contents) ? IMAGE_FIRST_TOKEN_TIMEOUT_MS : TEXT_FIRST_TOKEN_TIMEOUT_MS;
    var body = {
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: contents,
      generationConfig: { maxOutputTokens: 16384 }
    };

    var queue = [{ id: primaryModel, isPrimary: true }];
    var hasFastInList = false;
    for (var k = 0; k < availableModels.length; k++) {
      if (availableModels[k] && availableModels[k].id === FAST_FALLBACK_MODEL) {
        hasFastInList = true;
        break;
      }
    }
    if (hasFastInList && primaryModel !== FAST_FALLBACK_MODEL) {
      queue.push({ id: FAST_FALLBACK_MODEL, isPrimary: false });
    }
    for (var i = 0; i < availableModels.length && queue.length < 3; i++) {
      var cid = availableModels[i] && availableModels[i].id;
      if (cid && cid !== primaryModel && cid !== FAST_FALLBACK_MODEL) {
        queue.push({ id: cid, isPrimary: false });
      }
    }

    var lastRetryableErr = null;

    function tryStep(index) {
      if (index >= queue.length) {
        throw lastRetryableErr || new Error("All available models are slow or busy right now. Please try again shortly.");
      }
      var step = queue[index];
      onStatus("Thinking...");

      return streamModelOnce(step.id, body, userSignal, step.isPrimary, timeoutMs, onChunk)
        .then(function (reply) {
          if (!step.isPrimary) {
            saveSelectedModel(step.id);
            renderModelSelect();
          }
          return reply;
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") throw err;
          if (err && err.gotPartialText) throw err;
          if (step.isPrimary) {
            if (err && (err.status === 503 || err.isTimeout)) {
              lastRetryableErr = err;
              return tryStep(index + 1);
            }
            throw err;
          }
          if (err && (err.status === 503 || err.isTimeout || err.status === 403 || err.status === 404 || err.status === 429)) {
            return tryStep(index + 1);
          }
          throw err;
        });
    }

    return tryStep(0);
  }

  function setSendingState(sending) {
    isSending = sending;
    ui.promptInput.disabled = sending;
    ui.modelSelect.disabled = sending;
    ui.imageBtn.disabled = sending;
    ui.micBtn.disabled = sending;
    ui.micLangSelect.disabled = sending;
    ui.previewRemove.disabled = sending;
    updateClearButtonState();
    updateSendButtonState();
  }

  function handleSend(e) {
    e.preventDefault();

    if (isSending) {
      if (activeAbortController) activeAbortController.abort();
      return;
    }

    stopMicIfActive();
    resetClearConfirm();
    showBanner("", "");

    var keyFromInput = ui.apiKeyInput.value.trim();
    if (!apiKey && keyFromInput) {
      saveApiKeyValue(keyFromInput);
      updateKeyUI();
    }

    if (!apiKey) {
      setSettingsOpen(true);
      showBanner("Add and save your Gemini API key in Settings above to start chatting.", "warn");
      ui.apiKeyInput.focus();
      return;
    }

    var typedText = ui.promptInput.value.trim();
    var attachedImage = pendingImage;
    if (!typedText && !attachedImage) return;

    var effectiveText = typedText || DEFAULT_IMAGE_PROMPT;

    history.push({
      role: "user",
      text: effectiveText,
      image: attachedImage,
      imageName: attachedImage ? attachedImage.name : null
    });
    persistHistory();
    renderAllMessages();

    ui.promptInput.value = "";
    setPendingImage(null);
    autoResizeTextarea();

    var loader = createStreamingNode("Thinking...");
    ui.streamInner.appendChild(loader.wrap);
    scrollToBottom(true);

    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    activeAbortController = controller;
    setSendingState(true);

    requestGemini(controller ? controller.signal : undefined, {
      onStatus: loader.setStatus,
      onChunk: loader.showStreamText
    })
      .then(function (reply) {
        loader.finish();
        history.push({ role: "model", text: reply });
        persistHistory();
        renderAllMessages();
      })
      .catch(function (err) {
        loader.finish();
        history.pop();
        persistHistory();
        renderAllMessages();
        ui.promptInput.value = typedText;
        if (attachedImage) setPendingImage(attachedImage);
        autoResizeTextarea();
        if (err && err.name === "AbortError") {
          showBanner("Generation stopped. Your prompt has been restored.", "info");
        } else {
          showBanner(err && err.message ? err.message : "Network error. Check your connection and try again.", "error");
        }
      })
      .then(function () {
        activeAbortController = null;
        setSendingState(false);
        ui.promptInput.focus();
      });
  }

  function handleRegenerate() {
    if (isSending || history.length < 2) return;
    if (history[history.length - 1].role !== "model") return;
    if (!apiKey) {
      setSettingsOpen(true);
      showBanner("Add your Gemini API key to regenerate.", "warn");
      return;
    }

    showBanner("", "");
    var previousReply = history.pop();
    persistHistory();
    renderAllMessages();

    var loader = createStreamingNode("Thinking...");
    ui.streamInner.appendChild(loader.wrap);
    scrollToBottom(true);

    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    activeAbortController = controller;
    setSendingState(true);

    requestGemini(controller ? controller.signal : undefined, {
      onStatus: loader.setStatus,
      onChunk: loader.showStreamText
    })
      .then(function (reply) {
        loader.finish();
        history.push({ role: "model", text: reply });
        persistHistory();
        renderAllMessages();
      })
      .catch(function (err) {
        loader.finish();
        history.push(previousReply);
        persistHistory();
        renderAllMessages();
        if (err && err.name === "AbortError") {
          showBanner("Regeneration stopped.", "info");
        } else {
          showBanner(err && err.message ? err.message : "Could not regenerate response.", "error");
        }
      })
      .then(function () {
        activeAbortController = null;
        setSendingState(false);
      });
  }

  function insertPromptPrefix(prefix) {
    if (isSending) return;
    ui.promptInput.value = prefix;
    autoResizeTextarea();
    ui.promptInput.focus();
    var end = ui.promptInput.value.length;
    try { ui.promptInput.setSelectionRange(end, end); } catch (_) {}
  }

  /* Event Wiring */
  tabAi.addEventListener("click", function (e) {
    e.stopPropagation();
    openAiView();
  });

  for (var t = 0; t < otherTabs.length; t++) {
    otherTabs[t].addEventListener("click", closeAiView);
  }
  if (statsBackBtn) statsBackBtn.addEventListener("click", closeAiView);
  if (planBackBtn) planBackBtn.addEventListener("click", closeAiView);

  ui.backBtn.addEventListener("click", function () {
    closeAiView();
    if (tabDashboard) tabDashboard.click();
  });

  window.addEventListener("hashchange", function () {
    var h = (window.location.hash || "").toLowerCase();
    if (h === "#dashboard" || h === "#stats" || h === "#plan") closeAiView();
  });

  ui.settingsToggleBtn.addEventListener("click", function () {
    setSettingsOpen(!settingsOpen);
  });

  ui.headerStatusBtn.addEventListener("click", function () {
    setSettingsOpen(true);
    if (!apiKey) ui.apiKeyInput.focus();
  });

  ui.bannerClose.addEventListener("click", function () {
    showBanner("", "");
  });

  ui.keyToggleBtn.addEventListener("click", function () {
    var showing = ui.apiKeyInput.type === "text";
    ui.apiKeyInput.type = showing ? "password" : "text";
    ui.keyToggleBtn.title = showing ? "Show API key" : "Hide API key";
    ui.keyToggleBtn.setAttribute("aria-label", ui.keyToggleBtn.title);
    replaceChildIcon(ui.keyToggleBtn, iconEye(!showing));
  });

  ui.keySaveBtn.addEventListener("click", function () {
    var val = ui.apiKeyInput.value.trim();
    if (!val) {
      showBanner("Paste a Gemini API key before saving.", "warn");
      ui.apiKeyInput.focus();
      return;
    }
    saveApiKeyValue(val);
    ui.apiKeyInput.type = "password";
    ui.keyToggleBtn.title = "Show API key";
    replaceChildIcon(ui.keyToggleBtn, iconEye(false));
    updateKeyUI();
    showBanner("", "");
    fetchAvailableModels(true, true, true);
  });

  ui.keyClearBtn.addEventListener("click", function () {
    saveApiKeyValue("");
    saveModelsCache([]);
    saveSelectedModel(DEFAULT_MODEL);
    ui.apiKeyInput.value = "";
    ui.apiKeyInput.type = "password";
    replaceChildIcon(ui.keyToggleBtn, iconEye(false));
    updateKeyUI();
    renderModelSelect();
    setSettingsOpen(true);
    showBanner("", "");
  });

  ui.modelSelect.addEventListener("change", function () {
    saveSelectedModel(ui.modelSelect.value);
    updateHeaderStatus();
    showBanner("", "");
  });

  ui.modelRefreshBtn.addEventListener("click", function () {
    fetchAvailableModels(true, true, false);
  });

  ui.clearChatBtn.addEventListener("click", function () {
    if (isSending || history.length === 0) return;
    if (!ui.clearChatBtn.classList.contains("is-danger-confirm")) {
      ui.clearChatBtn.classList.add("is-danger-confirm");
      ui.clearLabel.textContent = "Confirm?";
      clearConfirmTimer = setTimeout(resetClearConfirm, 3500);
      return;
    }
    resetClearConfirm();
    stopMicIfActive();
    setPendingImage(null);
    history = [];
    persistHistory();
    showBanner("", "");
    renderAllMessages();
  });

  ui.imageBtn.addEventListener("click", function () {
    if (!isSending) ui.fileInput.click();
  });

  ui.fileInput.addEventListener("change", function () {
    var f = ui.fileInput.files && ui.fileInput.files[0];
    if (f) handleImageSelected(f);
  });

  ui.previewRemove.addEventListener("click", function () {
    if (!isSending) setPendingImage(null);
  });

  ui.micBtn.addEventListener("click", toggleMic);

  ui.micLangSelect.addEventListener("change", function () {
    saveMicLang(ui.micLangSelect.value);
    if (isRecording) stopMicIfActive();
  });

  var chipBtns = viewAi.querySelectorAll(".org-ai-chip");
  for (var i = 0; i < chipBtns.length; i++) {
    (function (btn) {
      btn.addEventListener("click", function () {
        insertPromptPrefix(btn.getAttribute("data-prompt") || "");
      });
    })(chipBtns[i]);
  }

  ui.promptInput.addEventListener("input", autoResizeTextarea);

  ui.promptInput.addEventListener("paste", function (e) {
    if (isSending || !e.clipboardData || !e.clipboardData.items) return;
    var items = e.clipboardData.items;
    for (var p = 0; p < items.length; p++) {
      if (items[p].type && items[p].type.indexOf("image/") === 0) {
        var pastedFile = items[p].getAsFile();
        if (pastedFile) {
          e.preventDefault();
          handleImageSelected(pastedFile);
          return;
        }
      }
    }
  });

  ui.promptInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (ui.chatForm.requestSubmit) ui.chatForm.requestSubmit();
      else handleSend(e);
    }
  });

  ui.chatForm.addEventListener("dragover", function (e) {
    if (isSending) return;
    if (e.dataTransfer && e.dataTransfer.types && e.dataTransfer.types.indexOf("Files") !== -1) {
      e.preventDefault();
      ui.chatForm.classList.add("is-dragover");
    }
  });

  ui.chatForm.addEventListener("dragleave", function (e) {
    if (e.target === ui.chatForm || !ui.chatForm.contains(e.relatedTarget)) {
      ui.chatForm.classList.remove("is-dragover");
    }
  });

  ui.chatForm.addEventListener("drop", function (e) {
    ui.chatForm.classList.remove("is-dragover");
    if (isSending || !e.dataTransfer || !e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    handleImageSelected(e.dataTransfer.files[0]);
  });

  ui.chatForm.addEventListener("submit", handleSend);

  document.addEventListener("keydown", function (e) {
    if (viewAi.hidden || e.key !== "Escape") return;
    if (settingsOpen && apiKey) setSettingsOpen(false);
    else if (!ui.banner.hidden) showBanner("", "");
  });

  /* Initial Hydration */
  if (apiKey) ui.apiKeyInput.value = apiKey;
  setSettingsOpen(!apiKey);
  updateKeyUI();
  renderModelSelect();
  renderAllMessages();
  autoResizeTextarea();
})();
