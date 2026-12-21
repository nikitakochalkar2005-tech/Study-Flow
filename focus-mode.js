(function () {
  "use strict";

  if (window.__studyFlowFocusLoaded) return;
  window.__studyFlowFocusLoaded = true;

  var STORAGE_KEY = "studyflow_focus_sessions_v1";
  var THEME_KEY = "studyflow_focus_theme_v1";
  var RING_RADIUS = 98;
  var RING_CIRC = 2 * Math.PI * RING_RADIUS;

  var PRESETS = {
    pomo: { focus: 25, brk: 5 },
    deep: { focus: 50, brk: 10 },
    quick: { focus: 15, brk: 3 }
  };

  var isWindows = /Win/i.test(navigator.platform || navigator.userAgent || "");
  var DND_TIP = isWindows
    ? "Tip: Win + N \u2192 Do Not Disturb"
    : "Tip: Enable Do Not Disturb";

  var state = {
    open: false,
    phase: "focus",
    preset: "pomo",
    focusMinutes: 25,
    breakMinutes: 5,
    totalSeconds: 25 * 60,
    remainingSeconds: 25 * 60,
    running: false,
    endTimeMs: null,
    timerId: null,
    distractions: 0,
    wakeLock: null,
    wakeSupported: "wakeLock" in navigator,
    originalTitle: document.title,
    prevOverflow: ""
  };

  function getTodayKey() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function loadSessions() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveSession(minutes, distractions) {
    var list = loadSessions();
    list.push({
      date: getTodayKey(),
      minutes: minutes,
      distractions: distractions,
      finishedAt: new Date().toISOString()
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function getTodayStats() {
    var today = getTodayKey();
    var list = loadSessions();
    var mins = 0;
    var count = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].date === today) {
        mins += Number(list[i].minutes) || 0;
        count += 1;
      }
    }
    return { mins: mins, count: count };
  }

  function formatTime(sec) {
    var safe = Math.max(0, Math.floor(sec));
    var m = Math.floor(safe / 60);
    var s = safe % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function formatSessions(count) {
    return count + (count === 1 ? " session" : " sessions");
  }

  function formatTimes(count) {
    return count + (count === 1 ? " time" : " times");
  }

  function playChime() {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      var ctx = new AudioCtx();
      var tones = [523.25, 659.25];
      tones.forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        var t0 = ctx.currentTime + idx * 0.22;
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.exponentialRampToValueAtTime(0.18, t0 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.46);
      });
      setTimeout(function () {
        try { ctx.close(); } catch (_) {}
      }, 1200);
    } catch (_) {}
  }

  function requestWakeLock() {
    if (!state.wakeSupported || !state.running || !state.open) return;
    navigator.wakeLock.request("screen").then(function (lock) {
      state.wakeLock = lock;
      lock.addEventListener("release", function () {
        state.wakeLock = null;
        updateMeta();
      });
      updateMeta();
    }).catch(function () {
      updateMeta();
    });
  }

  function releaseWakeLock() {
    if (state.wakeLock) {
      var lock = state.wakeLock;
      state.wakeLock = null;
      try {
        lock.release().catch(function () {});
      } catch (_) {}
    }
  }

  function buildUI() {
    var fab = document.createElement("button");
    fab.type = "button";
    fab.id = "sfFocusFab";
    fab.className = "sf-focus-fab";
    fab.setAttribute("aria-label", "Open Focus Mode timer");
    fab.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l2 2"></path><path d="M9 2h6"></path></svg>' +
      "<span>Focus Mode</span>";

    var overlay = document.createElement("div");
    overlay.id = "sfFocusOverlay";
    overlay.className = "sf-focus-overlay";
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "StudyFlow Focus Mode");

    overlay.innerHTML =
      '<div class="sf-focus-topbar">' +
        '<div class="sf-focus-brand">' +
          '<span class="sf-focus-badge">StudyFlow Focus</span>' +
          '<span class="sf-focus-pill" id="sfFocusStats">Today: 0 min \u00b7 0 sessions</span>' +
          '<span class="sf-focus-pill" id="sfFocusDndTip"></span>' +
        "</div>" +
        '<div class="sf-focus-actions-top">' +
          '<button type="button" class="sf-focus-ghost" id="sfFocusThemeBtn">Light</button>' +
          '<button type="button" class="sf-focus-ghost" id="sfFocusExitBtn">Exit</button>' +
        "</div>" +
      "</div>" +
      '<div class="sf-focus-stage">' +
        '<div class="sf-focus-card">' +
          '<p class="sf-focus-phase" id="sfFocusPhase">Focus Session</p>' +
          '<div class="sf-focus-presets" role="group" aria-label="Focus duration presets">' +
            '<button type="button" class="sf-focus-preset is-active" data-preset="pomo">25 / 5</button>' +
            '<button type="button" class="sf-focus-preset" data-preset="deep">50 / 10</button>' +
            '<button type="button" class="sf-focus-preset" data-preset="quick">15 / 3</button>' +
            '<button type="button" class="sf-focus-preset" data-preset="custom">Custom</button>' +
          "</div>" +
          '<div class="sf-focus-custom" id="sfFocusCustomRow" hidden>' +
            '<label for="sfFocusCustomMin">Duration (min):</label>' +
            '<input type="number" id="sfFocusCustomMin" min="1" max="180" value="25" />' +
            '<button type="button" class="sf-focus-ghost" id="sfFocusApplyCustom" title="Apply custom duration (resets current timer)">Apply</button>' +
          "</div>" +
          '<div class="sf-focus-ring-wrap">' +
            '<svg class="sf-focus-ring-svg" viewBox="0 0 220 220" aria-hidden="true">' +
              '<circle class="sf-focus-ring-track" cx="110" cy="110" r="98"></circle>' +
              '<circle class="sf-focus-ring-progress" id="sfFocusRing" cx="110" cy="110" r="98"></circle>' +
            "</svg>" +
            '<div class="sf-focus-time">' +
              '<span id="sfFocusClock">25:00</span>' +
              '<span class="sf-focus-subtime" id="sfFocusSub">Ready to focus</span>' +
            "</div>" +
          "</div>" +
          '<div class="sf-focus-controls">' +
            '<button type="button" class="sf-focus-btn-primary" id="sfFocusStartBtn">Start</button>' +
            '<button type="button" class="sf-focus-ghost" id="sfFocusResetBtn">Reset</button>' +
            '<button type="button" class="sf-focus-ghost" id="sfFocusSwitchPhaseBtn" hidden>Back to Focus</button>' +
          "</div>" +
          '<div class="sf-focus-banner" id="sfFocusBanner" role="status" aria-live="polite" hidden></div>' +
          '<div class="sf-focus-confirm" id="sfFocusConfirm" hidden>' +
            '<span id="sfFocusConfirmMsg">Focus session is active. Exit and discard progress?</span>' +
            '<div class="sf-focus-confirm-actions">' +
              '<button type="button" class="sf-focus-ghost" id="sfFocusKeepBtn">Keep Focusing</button>' +
              '<button type="button" class="sf-focus-btn-primary" id="sfFocusLeaveBtn">Exit &amp; Discard</button>' +
            "</div>" +
          "</div>" +
          '<div class="sf-focus-meta" id="sfFocusMeta">Tab switches: 0</div>' +
        "</div>" +
      "</div>";

    document.body.appendChild(fab);
    document.body.appendChild(overlay);

    return {
      fab: fab,
      overlay: overlay,
      stats: overlay.querySelector("#sfFocusStats"),
      dndTip: overlay.querySelector("#sfFocusDndTip"),
      themeBtn: overlay.querySelector("#sfFocusThemeBtn"),
      exitBtn: overlay.querySelector("#sfFocusExitBtn"),
      phase: overlay.querySelector("#sfFocusPhase"),
      presetBtns: overlay.querySelectorAll(".sf-focus-preset"),
      customRow: overlay.querySelector("#sfFocusCustomRow"),
      customMin: overlay.querySelector("#sfFocusCustomMin"),
      applyCustomBtn: overlay.querySelector("#sfFocusApplyCustom"),
      ring: overlay.querySelector("#sfFocusRing"),
      clock: overlay.querySelector("#sfFocusClock"),
      sub: overlay.querySelector("#sfFocusSub"),
      startBtn: overlay.querySelector("#sfFocusStartBtn"),
      resetBtn: overlay.querySelector("#sfFocusResetBtn"),
      switchPhaseBtn: overlay.querySelector("#sfFocusSwitchPhaseBtn"),
      banner: overlay.querySelector("#sfFocusBanner"),
      confirm: overlay.querySelector("#sfFocusConfirm"),
      confirmMsg: overlay.querySelector("#sfFocusConfirmMsg"),
      keepBtn: overlay.querySelector("#sfFocusKeepBtn"),
      leaveBtn: overlay.querySelector("#sfFocusLeaveBtn"),
      meta: overlay.querySelector("#sfFocusMeta")
    };
  }

  var ui = buildUI();
  ui.dndTip.textContent = DND_TIP;
  ui.ring.setAttribute("stroke-dasharray", String(RING_CIRC));

  function applySavedTheme() {
    var saved = "dark";
    try {
      saved = localStorage.getItem(THEME_KEY) || "dark";
    } catch (_) {}
    var isLight = saved === "light";
    ui.overlay.classList.toggle("sf-focus-light", isLight);
    ui.themeBtn.textContent = isLight ? "Dark" : "Light";
  }

  function showBanner(text, isOk) {
    ui.banner.textContent = text;
    ui.banner.classList.toggle("is-ok", Boolean(isOk));
    ui.banner.hidden = !text;
  }

  function updateMeta() {
    var wakeLabel = state.wakeLock ? " \u00b7 Screen awake" : "";
    ui.meta.textContent = "Tab switches: " + state.distractions + wakeLabel;
  }

  function render() {
    var stats = getTodayStats();
    ui.stats.textContent = "Today: " + stats.mins + " min \u00b7 " + formatSessions(stats.count);

    var isBreak = state.phase === "break";
    ui.phase.textContent = isBreak ? "Short Break" : "Focus Session";
    ui.switchPhaseBtn.hidden = !isBreak;

    var formatted = formatTime(state.remainingSeconds);
    ui.clock.textContent = formatted;

    if (state.running) {
      ui.sub.textContent = isBreak ? "Take a breather" : "In progress";
      ui.startBtn.textContent = "Pause";
      document.title = formatted + (isBreak ? " - Break" : " - Focus") + " | StudyFlow";
    } else {
      var isPaused = state.remainingSeconds < state.totalSeconds;
      ui.sub.textContent = isPaused ? "Paused" : (isBreak ? "Break ready" : "Ready to focus");
      ui.startBtn.textContent = isPaused ? "Resume" : (isBreak ? "Start Break" : "Start");
      if (state.open) {
        document.title = state.originalTitle;
      }
    }

    var ratio = state.totalSeconds > 0 ? state.remainingSeconds / state.totalSeconds : 0;
    var offset = RING_CIRC * (1 - ratio);
    ui.ring.setAttribute("stroke-dashoffset", String(offset));

    for (var i = 0; i < ui.presetBtns.length; i++) {
      var btn = ui.presetBtns[i];
      var key = btn.getAttribute("data-preset");
      btn.classList.toggle("is-active", key === state.preset);
      btn.disabled = state.running;
    }
    ui.applyCustomBtn.disabled = state.running;
    ui.customMin.disabled = state.running;
    updateMeta();
  }

  function stopInterval() {
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function finishPhase() {
    stopInterval();
    state.running = false;
    state.endTimeMs = null;
    releaseWakeLock();
    playChime();

    if (state.phase === "focus") {
      var savedMins = Math.max(1, Math.round(state.totalSeconds / 60));
      saveSession(savedMins, state.distractions);
      showBanner("Focus complete \u2014 " + savedMins + " min logged. Take a short break or return to focus.", true);
      state.phase = "break";
      state.totalSeconds = state.breakMinutes * 60;
      state.remainingSeconds = state.totalSeconds;
      state.distractions = 0;
    } else {
      showBanner("Break complete. Ready for the next focus session.", true);
      state.phase = "focus";
      state.totalSeconds = state.focusMinutes * 60;
      state.remainingSeconds = state.totalSeconds;
      state.distractions = 0;
    }
    document.title = state.originalTitle;
    render();
  }

  function tick() {
    if (!state.running || state.endTimeMs === null) return;
    state.remainingSeconds = Math.max(0, Math.ceil((state.endTimeMs - Date.now()) / 1000));
    if (state.remainingSeconds <= 0) {
      finishPhase();
    } else {
      render();
    }
  }

  function startOrPause() {
    if (state.running) {
      tick();
      stopInterval();
      state.running = false;
      state.endTimeMs = null;
      releaseWakeLock();
      document.title = state.originalTitle;
      render();
      return;
    }

    if (state.remainingSeconds <= 0) {
      state.remainingSeconds = state.totalSeconds;
    }
    showBanner("", false);
    ui.confirm.hidden = true;
    state.running = true;
    state.endTimeMs = Date.now() + state.remainingSeconds * 1000;
    state.timerId = setInterval(tick, 250);
    requestWakeLock();
    render();
  }

  function resetTimer() {
    stopInterval();
    state.running = false;
    state.endTimeMs = null;
    state.remainingSeconds = state.phase === "break" ? state.breakMinutes * 60 : state.focusMinutes * 60;
    state.totalSeconds = state.remainingSeconds;
    state.distractions = 0;
    releaseWakeLock();
    showBanner("", false);
    ui.confirm.hidden = true;
    document.title = state.originalTitle;
    render();
  }

  function setPreset(key) {
    if (state.running) return;
    state.preset = key;
    if (key === "custom") {
      ui.customMin.value = String(state.focusMinutes);
      ui.customRow.hidden = false;
      showBanner("", false);
      render();
      try {
        ui.customMin.focus();
        ui.customMin.select();
      } catch (_) {}
      return;
    }
    ui.customRow.hidden = true;
    var cfg = PRESETS[key];
    if (!cfg) return;
    state.focusMinutes = cfg.focus;
    state.breakMinutes = cfg.brk;
    state.phase = "focus";
    state.totalSeconds = cfg.focus * 60;
    state.remainingSeconds = state.totalSeconds;
    state.distractions = 0;
    showBanner("", false);
    render();
  }

  function applyCustomMinutes() {
    if (state.running) return;
    var val = parseInt(ui.customMin.value, 10);
    if (!Number.isFinite(val) || val < 1 || val > 180) {
      showBanner("Enter a duration between 1 and 180 minutes.", false);
      return;
    }
    state.focusMinutes = val;
    state.breakMinutes = 5;
    state.phase = "focus";
    state.totalSeconds = val * 60;
    state.remainingSeconds = val * 60;
    state.distractions = 0;
    showBanner("", false);
    render();
  }

  function openOverlay() {
    state.originalTitle = document.title;
    state.prevOverflow = document.body.style.overflow;
    state.open = true;
    ui.overlay.hidden = false;
    ui.confirm.hidden = true;
    document.body.style.overflow = "hidden";
    applySavedTheme();
    render();
    try {
      if (ui.overlay.requestFullscreen && !document.fullscreenElement) {
        ui.overlay.requestFullscreen().catch(function () {});
      }
    } catch (_) {}
  }

  function closeOverlayForce() {
    stopInterval();
    state.running = false;
    state.endTimeMs = null;
    state.open = false;
    ui.overlay.hidden = true;
    ui.confirm.hidden = true;
    releaseWakeLock();
    document.body.style.overflow = state.prevOverflow;
    document.title = state.originalTitle;
    try {
      if (document.fullscreenElement === ui.overlay && document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      }
    } catch (_) {}
  }

  function hasActiveProgress() {
    return state.running || (state.remainingSeconds > 0 && state.remainingSeconds < state.totalSeconds);
  }

  function requestExit() {
    if (hasActiveProgress()) {
      ui.confirmMsg.textContent = state.running
        ? "Focus session is running. Exit and discard progress?"
        : "Session is paused with remaining time. Exit and discard progress?";
      ui.confirm.hidden = false;
      return;
    }
    closeOverlayForce();
  }

  ui.fab.addEventListener("click", openOverlay);
  ui.startBtn.addEventListener("click", startOrPause);
  ui.resetBtn.addEventListener("click", resetTimer);
  ui.exitBtn.addEventListener("click", requestExit);
  ui.keepBtn.addEventListener("click", function () {
    ui.confirm.hidden = true;
  });
  ui.leaveBtn.addEventListener("click", closeOverlayForce);

  ui.switchPhaseBtn.addEventListener("click", function () {
    stopInterval();
    state.running = false;
    state.endTimeMs = null;
    state.phase = "focus";
    state.totalSeconds = state.focusMinutes * 60;
    state.remainingSeconds = state.totalSeconds;
    state.distractions = 0;
    releaseWakeLock();
    showBanner("", false);
    render();
  });

  ui.themeBtn.addEventListener("click", function () {
    var nowLight = !ui.overlay.classList.contains("sf-focus-light");
    ui.overlay.classList.toggle("sf-focus-light", nowLight);
    ui.themeBtn.textContent = nowLight ? "Dark" : "Light";
    try {
      localStorage.setItem(THEME_KEY, nowLight ? "light" : "dark");
    } catch (_) {}
  });

  for (var i = 0; i < ui.presetBtns.length; i++) {
    (function (btn) {
      btn.addEventListener("click", function () {
        setPreset(btn.getAttribute("data-preset"));
      });
    })(ui.presetBtns[i]);
  }

  ui.applyCustomBtn.addEventListener("click", applyCustomMinutes);
  ui.customMin.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      applyCustomMinutes();
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (!state.open) return;
    if (document.hidden) {
      if (state.running && state.phase === "focus") {
        state.distractions += 1;
      }
    } else {
      if (state.running) {
        tick();
        if (state.running && state.phase === "focus" && state.distractions > 0) {
          showBanner(
            "You switched away " + formatTimes(state.distractions) + " during this focus block. Refocus on your session.",
            false
          );
        }
        requestWakeLock();
      }
    }
  });

  render();
})();
