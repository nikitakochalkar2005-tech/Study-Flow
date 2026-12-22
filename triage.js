(() => {
  "use strict";

  const STORAGE_KEY = "studyflow_triage_v1";
  const DAY_MS = 86400000;
  const MAX_AUTO_FIX_STEPS = 20;
  const MAX_EXT_PER_TASK = 14;

  const state = {
    dailyHours: 4,
    extraHoursToday: 0,
    sortMode: "priority",
    extensions: {},
    tasks: [],
  };

  let undoSnapshot = null;
  let clearConfirmTimer = null;
  let toastTimer = null;

  const el = {
    dailyHoursInput: document.getElementById("dailyHoursInput"),
    loadSampleBtn: document.getElementById("loadSampleBtn"),
    resetAllBtn: document.getElementById("resetAllBtn"),
    overlapBanner: document.getElementById("overlapBanner"),
    kpiTotal: document.getElementById("kpiTotal"),
    kpiHours: document.getElementById("kpiHours"),
    kpiOverlaps: document.getElementById("kpiOverlaps"),
    kpiOverlapsSub: document.getElementById("kpiOverlapsSub"),
    kpiDueSoon: document.getElementById("kpiDueSoon"),
    form: document.getElementById("assignmentForm"),
    titleInput: document.getElementById("titleInput"),
    subjectInput: document.getElementById("subjectInput"),
    dueInput: document.getElementById("dueInput"),
    effortInput: document.getElementById("effortInput"),
    creditsInput: document.getElementById("creditsInput"),
    formError: document.getElementById("formError"),
    sortModeSelect: document.getElementById("sortModeSelect"),
    queueList: document.getElementById("queueList"),
    extraHoursSlider: document.getElementById("extraHoursSlider"),
    extraHoursValue: document.getElementById("extraHoursValue"),
    autoFixBtn: document.getElementById("autoFixBtn"),
    applyExtBtn: document.getElementById("applyExtBtn"),
    resetWhatIfBtn: document.getElementById("resetWhatIfBtn"),
    whatIfStatus: document.getElementById("whatIfStatus"),
    triageAdvice: document.getElementById("triageAdvice"),
    dailyPlanList: document.getElementById("dailyPlanList"),
    toastMsg: document.getElementById("toastMsg"),
  };

  /* ---------- Utilities ---------- */
  const round1 = (n) => Math.round(n * 10) / 10;
  const round2 = (n) => Math.round(n * 100) / 100;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  const fmtHours = (h) => {
    const v = round1(h);
    return Number.isInteger(v) ? `${v}h` : `${v.toFixed(1)}h`;
  };

  const shortName = (title) => {
    const words = String(title || "Task").trim().split(/\s+/);
    const label = words[0].length >= 4 ? words[0] : words.slice(0, 2).join(" ");
    return label.length > 14 ? `${label.slice(0, 13)}…` : label;
  };

  const escapeHtml = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  const startOfDayOffset = (base, offsetDays) => {
    const d = startOfDay(base);
    d.setDate(d.getDate() + offsetDays);
    return d;
  };

  const dayDiffFromToday = (dueDate, now) =>
    Math.round((startOfDay(dueDate) - startOfDay(now)) / DAY_MS);

  const toLocalInputValue = (date) => {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
      date.getDate()
    )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const formatDueShort = (date) =>
    date.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });

  const formatDayLabel = (dayIndex, now) => {
    const d = startOfDayOffset(now, dayIndex);
    const shortDate = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    if (dayIndex === 0) return `Today (${shortDate})`;
    if (dayIndex === 1) return `Tomorrow (${shortDate})`;
    return `Day ${dayIndex + 1} (${shortDate})`;
  };

  /* ---------- Toast & Undo ---------- */
  function captureUndo(label) {
    undoSnapshot = {
      label,
      dailyHours: state.dailyHours,
      extensions: { ...state.extensions },
      tasks: state.tasks.map((t) => ({ ...t })),
    };
  }

  function showToast(msg, opts = {}) {
    const { allowUndo = false, duration = allowUndo ? 5500 : 2200 } = opts;
    const undoBtn =
      allowUndo && undoSnapshot
        ? `<button type="button" class="toast__undo" data-action="undo">Undo</button>`
        : "";
    el.toastMsg.innerHTML = `<span>${escapeHtml(msg)}</span>${undoBtn}`;
    el.toastMsg.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toastMsg.classList.remove("is-show"), duration);
  }

  function restoreUndo() {
    if (!undoSnapshot) return;
    state.tasks = undoSnapshot.tasks;
    state.dailyHours = undoSnapshot.dailyHours;
    state.extensions = undoSnapshot.extensions;
    undoSnapshot = null;
    clearTimeout(toastTimer);
    saveState();
    render();
    showToast("Previous state restored");
  }

  /* ---------- Storage (Validated Load) ---------- */
  function sanitizeTask(raw) {
    if (!raw || typeof raw !== "object") return null;
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    const dueMs = new Date(raw.due).getTime();
    const effort = Number(raw.effort);
    const credits = Number(raw.credits);
    if (!title || Number.isNaN(dueMs) || !Number.isFinite(effort) || effort < 0.5) return null;
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 100),
      subject: (typeof raw.subject === "string" && raw.subject.trim() ? raw.subject.trim() : "General").slice(0, 40),
      due: raw.due,
      effort: round1(Math.min(100, Math.max(0.5, effort))),
      credits: Math.min(5, Math.max(1, Math.round(Number.isFinite(credits) ? credits : 3))),
      done: Boolean(raw.done),
    };
  }

  function saveState() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          dailyHours: state.dailyHours,
          sortMode: state.sortMode,
          tasks: state.tasks,
        })
      );
    } catch (_) {
      // Ignore quota errors in restricted browsing modes
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.dailyHours === "number" && Number.isFinite(data.dailyHours)) {
        state.dailyHours = Math.min(16, Math.max(1, round1(data.dailyHours)));
      }
      if (["priority", "deadline", "roi"].includes(data.sortMode)) {
        state.sortMode = data.sortMode;
      }
      if (Array.isArray(data.tasks)) {
        state.tasks = data.tasks.map(sanitizeTask).filter(Boolean);
      }
    } catch (_) {
      // Fall back to clean defaults
    }
  }

  /* ---------- Sample Data (calibrated for 4h/day demo) ---------- */
  function makeSampleTasks() {
    const now = new Date();
    const at = (dayOffset, hour, minute = 0) => {
      const d = startOfDayOffset(now, dayOffset);
      d.setHours(hour, minute, 0, 0);
      return toLocalInputValue(d);
    };
    const stamp = Date.now();
    return [
      { id: `s1-${stamp}`, title: "DBMS Normalization Lab", subject: "DBMS", due: at(0, 23, 0), effort: 3, credits: 4, done: false },
      { id: `s2-${stamp}`, title: "OS Scheduling Case Study", subject: "Operating Systems", due: at(0, 23, 59), effort: 3, credits: 5, done: false },
      { id: `s3-${stamp}`, title: "Discrete Maths Problem Set", subject: "Discrete Maths", due: at(1, 18, 0), effort: 2.5, credits: 4, done: false },
      { id: `s4-${stamp}`, title: "CN Packet Analysis Report", subject: "Computer Networks", due: at(3, 17, 0), effort: 3, credits: 3, done: false },
      { id: `s5-${stamp}`, title: "AI/ML Mini-Presentation", subject: "AI / ML", due: at(4, 17, 0), effort: 2.5, credits: 2, done: false },
    ];
  }

  /* ---------- Clock-Aware Core Triage Engine ---------- */
  function windowHoursOnDay(effectiveDue, dayIdx, now) {
    const dayStart = dayIdx === 0 ? now : startOfDayOffset(now, dayIdx);
    const dayEnd = startOfDayOffset(now, dayIdx + 1);
    const end = effectiveDue < dayEnd ? effectiveDue : dayEnd;
    return Math.max(0, (end - dayStart) / 3600000);
  }

  function runEngine(tasks, dailyHours, extraHoursToday, extensions, now) {
    const capAt = (dayIdx) => (dayIdx === 0 ? dailyHours + extraHoursToday : dailyHours);

    const availableUntil = (effectiveDue, dueDayIdx) => {
      let sum = 0;
      for (let i = 0; i <= dueDayIdx; i += 1) {
        sum += Math.min(capAt(i), windowHoursOnDay(effectiveDue, i, now));
      }
      return round1(sum);
    };

    const enriched = tasks.map((t) => {
      const extDays = extensions[t.id] || 0;
      const baseDue = new Date(t.due);
      const effectiveDue = new Date(baseDue.getTime() + extDays * DAY_MS);
      const rawHoursLeft = (effectiveDue - now) / 3600000;
      const isOverdue = !t.done && rawHoursLeft <= 0;
      const daysLeft = Math.max(0.5, rawHoursLeft / 24);
      const dueDayIdx = Math.max(0, dayDiffFromToday(effectiveDue, now));
      const roi = round2(t.credits / t.effort);
      const rawScore = isOverdue ? 99 : (t.credits * t.effort) / daysLeft;
      const score = t.done ? 0 : isOverdue ? 100 : Math.min(100, Math.round(20 * Math.sqrt(rawScore)));

      let tier = "low";
      if (isOverdue) tier = "overdue";
      else if (score >= 75) tier = "critical";
      else if (score >= 50) tier = "high";
      else if (score >= 30) tier = "medium";

      return {
        ...t,
        extDays,
        effectiveDue,
        rawHoursLeft,
        isOverdue,
        daysLeft,
        dueDayIdx,
        roi,
        rawScore,
        score,
        tier,
        isImpossible: false,
        shortage: 0,
        availableBeforeDue: 0,
        cumEffortAtDue: 0,
        mathText: "",
      };
    });

    const overduePending = enriched
      .filter((t) => !t.done && t.isOverdue)
      .sort((a, b) => a.effectiveDue - b.effectiveDue || b.roi - a.roi);

    const pendingByDeadline = enriched
      .filter((t) => !t.done && !t.isOverdue)
      .sort((a, b) => a.effectiveDue - b.effectiveDue || b.score - a.score);

    // O(N) cumulative feasibility check against clock-aware available hours
    let cumEffort = 0;
    const windowTasks = [];
    for (const task of pendingByDeadline) {
      cumEffort = round1(cumEffort + task.effort);
      windowTasks.push(task);
      const available = availableUntil(task.effectiveDue, task.dueDayIdx);
      task.availableBeforeDue = available;
      task.cumEffortAtDue = cumEffort;

      if (cumEffort > available + 0.05) {
        task.isImpossible = true;
        task.shortage = round1(cumEffort - available);
        const breakdown =
          windowTasks.length <= 3
            ? windowTasks.map((w) => `${shortName(w.title)} ${fmtHours(w.effort)}`).join(" + ")
            : `${windowTasks.length} tasks`;
        task.mathText = `Need ${fmtHours(cumEffort)} (${breakdown}) vs ${fmtHours(available)} left by due time → ${fmtHours(task.shortage)} short`;
      }
    }

    // Optimal Daily Execution Order (EDF with splitting + exact due-time check)
    const days = [];
    const queue = pendingByDeadline.map((t) => ({ task: t, rem: t.effort }));
    let dayIdx = 0;

    while (queue.some((item) => item.rem > 0.01) && dayIdx < 60) {
      const cap = capAt(dayIdx);
      let used = 0;
      const slots = [];

      for (const item of queue) {
        if (item.rem <= 0.01) continue;
        const left = cap - used;
        if (left <= 0.01) break;
        const alloc = round1(Math.min(item.rem, left));
        if (alloc <= 0) continue;

        const sameDayLate =
          dayIdx === item.task.dueDayIdx &&
          round1(used + alloc) > round1(windowHoursOnDay(item.task.effectiveDue, dayIdx, now)) + 0.05;
        const missedDeadline = dayIdx > item.task.dueDayIdx || sameDayLate;

        slots.push({
          title: item.task.title,
          subject: item.task.subject,
          credits: item.task.credits,
          hours: alloc,
          isSplit: item.task.effort > alloc + 0.01,
          missedDeadline,
        });
        used = round1(used + alloc);
        item.rem = round1(item.rem - alloc);
      }

      if (slots.length > 0) {
        days.push({ dayIdx, label: formatDayLabel(dayIdx, now), cap, used, slots });
      }
      dayIdx += 1;
    }

    const totalPending = overduePending.length + pendingByDeadline.length;
    const totalHours = round1(
      [...overduePending, ...pendingByDeadline].reduce((s, t) => s + t.effort, 0)
    );
    const overlapTasks = pendingByDeadline.filter((t) => t.isImpossible);
    const maxShortage = overlapTasks.reduce((m, t) => Math.max(m, t.shortage), 0);
    const dueSoon = pendingByDeadline.filter((t) => t.rawHoursLeft <= 24).length;

    return {
      enriched,
      overduePending,
      pendingByDeadline,
      overlapTasks,
      days,
      stats: {
        totalPending,
        totalHours,
        overdueCount: overduePending.length,
        overlapCount: overlapTasks.length,
        maxShortage,
        dueSoon,
      },
    };
  }

  /* ---------- ROI-Based Greedy Auto-Fix Solver ---------- */
  function computeAutoFixPlan(tasks, dailyHours, extraHoursToday, baseExtensions, now) {
    const simExt = { ...baseExtensions };
    const added = {};
    let steps = 0;

    while (steps < MAX_AUTO_FIX_STEPS) {
      const check = runEngine(tasks, dailyHours, extraHoursToday, simExt, now);
      const firstConflict = check.overlapTasks[0];
      if (!firstConflict) {
        return { solved: true, simExt, added, remainingConflicts: 0 };
      }
      const idx = check.pendingByDeadline.indexOf(firstConflict);
      const candidates = check.pendingByDeadline
        .slice(0, idx + 1)
        .filter((t) => (simExt[t.id] || 0) < MAX_EXT_PER_TASK);

      if (candidates.length === 0) {
        return { solved: false, simExt, added, remainingConflicts: check.overlapTasks.length };
      }

      // Protect high-value credits/hour tasks by extending the lowest ROI task first
      candidates.sort((a, b) => a.roi - b.roi || a.credits - b.credits || b.effort - a.effort);
      const pick = candidates[0];
      simExt[pick.id] = (simExt[pick.id] || 0) + 1;
      added[pick.id] = (added[pick.id] || 0) + 1;
      steps += 1;
    }

    const finalCheck = runEngine(tasks, dailyHours, extraHoursToday, simExt, now);
    return {
      solved: finalCheck.overlapTasks.length === 0,
      simExt,
      added,
      remainingConflicts: finalCheck.overlapTasks.length,
    };
  }

  function summarizeExtensions(addedMap, taskMap) {
    return Object.entries(addedMap)
      .map(([id, d]) => {
        const t = taskMap.get(id);
        return t ? `"${t.title}" (+${d}d)` : null;
      })
      .filter(Boolean)
      .join(", ");
  }

  /* ---------- Render ---------- */
  function render() {
    const now = new Date();
    el.dailyHoursInput.value = state.dailyHours;
    el.sortModeSelect.value = state.sortMode;
    el.extraHoursSlider.value = state.extraHoursToday;
    el.extraHoursValue.textContent = `+${fmtHours(state.extraHoursToday)}`;

    const res = runEngine(state.tasks, state.dailyHours, state.extraHoursToday, state.extensions, now);
    const { enriched, overduePending, overlapTasks, days, stats } = res;
    const taskMap = new Map(state.tasks.map((t) => [t.id, t]));
    const totalExt = Object.values(state.extensions).reduce((a, b) => a + b, 0);
    const simActive = state.extraHoursToday > 0 || totalExt > 0;

    // KPIs
    el.kpiTotal.textContent = stats.totalPending;
    el.kpiHours.textContent = fmtHours(stats.totalHours);
    el.kpiOverlaps.textContent = stats.overlapCount;
    el.kpiOverlaps.className = `kpi__value ${
      stats.overlapCount > 0 ? "kpi__value--danger" : stats.totalPending > 0 ? "kpi__value--safe" : ""
    }`;
    if (stats.overdueCount > 0) {
      el.kpiOverlapsSub.textContent = `+ ${plural(stats.overdueCount, "overdue task")}`;
      el.kpiOverlapsSub.className = "kpi__sub kpi__sub--danger";
    } else {
      el.kpiOverlapsSub.textContent = "capacity conflicts";
      el.kpiOverlapsSub.className = "kpi__sub";
    }
    el.kpiDueSoon.textContent = stats.dueSoon;

    // Compute recommendation when conflicts exist
    let adviceText = "";
    let autoFixPreview = null;
    if (stats.overlapCount > 0) {
      autoFixPreview = computeAutoFixPlan(
        state.tasks,
        state.dailyHours,
        state.extraHoursToday,
        state.extensions,
        now
      );
      const extSummary = summarizeExtensions(autoFixPreview.added, taskMap);
      if (autoFixPreview.solved && extSummary) {
        adviceText = `Best Triage Move: Extend ${extSummary} (lowest Credits/Effort ratio) to protect higher-value deadlines.`;
      } else if (extSummary) {
        adviceText = `Even extending ${extSummary} leaves ${plural(autoFixPreview.remainingConflicts, "conflict")} — increase Daily Capacity or split scope.`;
      } else {
        adviceText = `Increase Daily Capacity or slide Extra Hours Today to clear the bottleneck.`;
      }
    }

    // Banner
    if (stats.totalPending === 0) {
      el.overlapBanner.className = "banner banner--idle";
      el.overlapBanner.innerHTML =
        `<div class="banner__main"><span>No pending assignments yet. Click <strong>Load Sample Data</strong> to see clock-aware overlap detection, ROI triage &amp; daily execution plan.</span></div>`;
    } else if (stats.overlapCount > 0 || stats.overdueCount > 0) {
      const parts = [];
      if (stats.overdueCount > 0) parts.push(`${plural(stats.overdueCount, "Overdue Task")}`);
      if (stats.overlapCount > 0) parts.push(`${plural(stats.overlapCount, "Impossible Overlap")}`);
      const detail =
        stats.overlapCount > 0
          ? ` Peak shortage: <strong>${fmtHours(stats.maxShortage)}</strong> at ${fmtHours(state.dailyHours)}/day${state.extraHoursToday ? ` (+${fmtHours(state.extraHoursToday)} today)` : ""}.`
          : ` Extra hours today cannot recover past deadlines — extend or complete overdue items.`;

      el.overlapBanner.className = "banner banner--danger";
      el.overlapBanner.innerHTML =
        `<div class="banner__main">` +
          `<span><strong>⚠ ${parts.join(" + ")}!</strong>${detail}</span>` +
          `<div class="banner__actions">` +
            (stats.overlapCount > 0 ? `<button type="button" class="btn btn--accent btn--sm" data-action="auto-fix">Auto-Fix Simulation</button>` : "") +
            `<span class="badge badge--overlap">Action Needed</span>` +
          `</div>` +
        `</div>` +
        (adviceText ? `<div class="banner__advice">${escapeHtml(adviceText)}</div>` : "");
    } else {
      el.overlapBanner.className = "banner banner--safe";
      el.overlapBanner.innerHTML =
        `<div class="banner__main">` +
          `<span><strong>✓ Schedule Feasible!</strong> All ${plural(stats.totalPending, "pending assignment")} (${fmtHours(stats.totalHours)}) ${stats.totalPending === 1 ? "fits" : "fit"} before ${stats.totalPending === 1 ? "its deadline" : "their deadlines"}.</span>` +
          `<span class="badge badge--safe">${simActive ? "What-If Active" : "On Track"}</span>` +
        `</div>`;
    }

    // What-If controls & advice
    el.autoFixBtn.disabled = stats.overlapCount === 0;
    el.applyExtBtn.hidden = totalExt === 0;
    if (totalExt > 0) el.applyExtBtn.textContent = `Apply +${totalExt}d Ext`;

    if (stats.totalPending === 0) {
      el.whatIfStatus.className = "badge badge--low";
      el.whatIfStatus.textContent = "Idle";
      el.triageAdvice.textContent = "Add assignments or click Load Sample Data to run live What-If scenarios.";
    } else if (stats.overlapCount === 0 && stats.overdueCount === 0 && simActive) {
      el.whatIfStatus.className = "badge badge--safe";
      el.whatIfStatus.textContent = "Fixed by What-If!";
      el.triageAdvice.textContent =
        totalExt > 0
          ? `Simulated ${plural(totalExt, "extension day")} saved the schedule without editing real due dates. Click "Apply +${totalExt}d Ext" to save permanently.`
          : `Adding +${fmtHours(state.extraHoursToday)} today resolved all conflicts without needing any extensions.`;
    } else if (stats.overlapCount === 0 && stats.overdueCount === 0) {
      el.whatIfStatus.className = "badge badge--safe";
      el.whatIfStatus.textContent = "Feasible";
      el.triageAdvice.textContent = "Every upcoming assignment fits within your current daily capacity.";
    } else if (stats.overlapCount > 0) {
      el.whatIfStatus.className = "badge badge--critical";
      el.whatIfStatus.textContent = plural(stats.overlapCount, "Conflict");
      el.triageAdvice.textContent = adviceText;
    } else {
      el.whatIfStatus.className = "badge badge--overdue";
      el.whatIfStatus.textContent = `${stats.overdueCount} Overdue`;
      el.triageAdvice.textContent = "Past-due tasks sit in the Overdue bucket above. Use +1 Day Ext to push them forward or mark them Done.";
    }

    // Priority Queue
    const sorted = [...enriched].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (state.sortMode === "deadline") return a.effectiveDue - b.effectiveDue || b.score - a.score;
      if (state.sortMode === "roi") return b.roi - a.roi || a.effectiveDue - b.effectiveDue;
      return b.score - a.score || a.effectiveDue - b.effectiveDue;
    });

    if (sorted.length === 0) {
      el.queueList.innerHTML = `<div class="empty">Queue is empty. Add an assignment above or click <strong>Load Sample Data</strong>.</div>`;
    } else {
      el.queueList.innerHTML = sorted
        .map((t) => {
          const cardClasses = [
            "task",
            t.done ? "task--done" : `task--${t.tier}`,
            t.isImpossible ? "task--overlap" : "",
          ].join(" ");

          const dueStatus = t.done
            ? "Completed"
            : t.isOverdue
            ? `Overdue by ${fmtHours(Math.abs(t.rawHoursLeft))}`
            : t.rawHoursLeft <= 24
            ? `${Math.max(0.5, round1(t.rawHoursLeft))}h left`
            : `${round1(t.rawHoursLeft / 24)}d left`;

          const footHint = t.done
            ? "Excluded from load"
            : t.isOverdue
            ? "Past deadline — extend forward or mark done"
            : t.isImpossible
            ? "Exceeds real hours left before deadline"
            : `Fits (${fmtHours(t.availableBeforeDue)} available by due time)`;

          return `
            <article class="${cardClasses}">
              <div class="task__top">
                <div class="task__check-wrap">
                  <input class="task__check" type="checkbox" ${t.done ? "checked" : ""} data-action="toggle-done" data-id="${escapeHtml(t.id)}" aria-label="Mark ${escapeHtml(t.title)} complete" />
                  <div>
                    <div class="task__title">${escapeHtml(t.title)}</div>
                    <div class="task__meta">
                      ${escapeHtml(t.subject)} · Due ${escapeHtml(formatDueShort(t.effectiveDue))}
                      ${t.extDays > 0 ? `<strong>(+${t.extDays}d ext)</strong>` : ""} · ${dueStatus} · ${fmtHours(t.effort)}
                    </div>
                  </div>
                </div>
                <span class="badge badge--score" title="Raw urgency index: ${round1(t.rawScore)}">${t.done ? "Done" : t.isOverdue ? "Overdue" : `Score ${t.score}`}</span>
              </div>

              <div class="task__badges">
                ${t.isOverdue ? `<span class="badge badge--overdue">Overdue</span>` : ""}
                ${t.isImpossible ? `<span class="badge badge--overlap">Impossible Overlap · ${fmtHours(t.shortage)} short</span>` : ""}
                ${!t.done && !t.isOverdue ? `<span class="badge badge--${t.tier}">${t.tier}</span>` : ""}
                ${t.done ? `<span class="badge badge--safe">Completed</span>` : ""}
                <span class="badge badge--credit">${t.credits} Credits</span>
                <span class="badge badge--roi" title="Credits ÷ Effort — higher value density should be protected first">${t.roi.toFixed(2)} cr/h</span>
              </div>

              ${t.mathText ? `<div class="task__math">${escapeHtml(t.mathText)}</div>` : ""}

              <div class="task__foot">
                <span class="card__hint">${footHint}</span>
                <div class="task__actions">
                  ${!t.done ? `<button class="btn btn--ghost btn--sm" type="button" data-action="extend" data-id="${escapeHtml(t.id)}">+1 Day Ext</button>` : ""}
                  ${t.extDays > 0 ? `<button class="btn btn--ghost btn--sm" type="button" data-action="undo-extend" data-id="${escapeHtml(t.id)}">Undo Ext</button>` : ""}
                  <button class="btn btn--danger btn--sm" type="button" data-action="delete" data-id="${escapeHtml(t.id)}">Delete</button>
                </div>
              </div>
            </article>
          `;
        })
        .join("");
    }

    // Daily Execution Plan (Overdue Recovery Bucket + Day-by-Day Plan)
    const planParts = [];

    if (overduePending.length > 0) {
      const overdueHours = round1(overduePending.reduce((s, t) => s + t.effort, 0));
      planParts.push(`
        <div class="day day--overdue">
          <div class="day__head">
            <span class="day__name">Overdue — Recover ASAP</span>
            <span class="day__cap">${fmtHours(overdueHours)} past due</span>
          </div>
          ${overduePending
            .map(
              (t) => `
              <div class="slot slot--late">
                <div>
                  <div class="slot__title">${escapeHtml(t.title)}</div>
                  <div class="slot__sub">${escapeHtml(t.subject)} · ${t.credits} cr · Due ${escapeHtml(formatDueShort(t.effectiveDue))}</div>
                </div>
                <div class="slot__hours">${fmtHours(t.effort)}</div>
              </div>`
            )
            .join("")}
        </div>
      `);
    }

    for (const day of days) {
      const pct = Math.min(100, Math.round((day.used / day.cap) * 100));
      const hasLate = day.slots.some((s) => s.missedDeadline);
      const fillClass = hasLate
        ? "progress__fill--danger"
        : pct >= 90
        ? "progress__fill--warn"
        : "progress__fill--safe";

      planParts.push(`
        <div class="day">
          <div class="day__head">
            <span class="day__name">${escapeHtml(day.label)}</span>
            <span class="day__cap">${fmtHours(day.used)} / ${fmtHours(day.cap)}${day.dayIdx === 0 && state.extraHoursToday > 0 ? ` (+${fmtHours(state.extraHoursToday)} What-If)` : ""}</span>
          </div>
          <div class="progress">
            <div class="progress__fill ${fillClass}" style="width: ${pct}%;"></div>
          </div>
          ${day.slots
            .map(
              (s) => `
              <div class="slot ${s.missedDeadline ? "slot--late" : ""}">
                <div>
                  <div class="slot__title">${escapeHtml(s.title)}</div>
                  <div class="slot__sub">${escapeHtml(s.subject)} · ${s.credits} cr${s.isSplit ? " · Split block" : ""}${s.missedDeadline ? " · ⚠ Past deadline!" : ""}</div>
                </div>
                <div class="slot__hours">${fmtHours(s.hours)}</div>
              </div>`
            )
            .join("")}
        </div>
      `);
    }

    el.dailyPlanList.innerHTML =
      planParts.length > 0
        ? planParts.join("")
        : `<div class="empty">No scheduled sessions yet. Add pending assignments to generate your optimal day-by-day order.</div>`;
  }

  /* ---------- Actions & Events ---------- */
  function runAutoFix() {
    const now = new Date();
    const taskMap = new Map(state.tasks.map((t) => [t.id, t]));
    const plan = computeAutoFixPlan(state.tasks, state.dailyHours, state.extraHoursToday, state.extensions, now);
    state.extensions = plan.simExt;
    render();
    const summary = summarizeExtensions(plan.added, taskMap);
    if (plan.solved && summary) {
      showToast(`Auto-Fix simulated: ${summary}`);
    } else if (summary) {
      showToast(`Partial fix (${summary}); ${plural(plan.remainingConflicts, "conflict")} left`);
    } else {
      showToast("No extension needed or capacity capped");
    }
  }

  el.form.addEventListener("submit", (e) => {
    e.preventDefault();
    el.formError.textContent = "";

    const title = el.titleInput.value.trim();
    const subject = el.subjectInput.value.trim() || "General";
    const due = el.dueInput.value;
    const effort = Number(el.effortInput.value);
    const credits = Number(el.creditsInput.value);

    if (!title) {
      el.formError.textContent = "Please enter an assignment title.";
      el.titleInput.focus();
      return;
    }
    if (!due || Number.isNaN(new Date(due).getTime())) {
      el.formError.textContent = "Please pick a valid due date & time.";
      el.dueInput.focus();
      return;
    }
    if (!Number.isFinite(effort) || effort < 0.5 || effort > 100) {
      el.formError.textContent = "Estimated effort must be between 0.5 and 100 hours.";
      el.effortInput.focus();
      return;
    }

    state.tasks.push({
      id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 100),
      subject: subject.slice(0, 40),
      due,
      effort: round1(effort),
      credits: Math.min(5, Math.max(1, Math.round(credits))),
      done: false,
    });

    el.form.reset();
    el.effortInput.value = "2";
    el.creditsInput.value = "4";
    const tomorrow = new Date(Date.now() + DAY_MS);
    tomorrow.setHours(18, 0, 0, 0);
    el.dueInput.value = toLocalInputValue(tomorrow);

    saveState();
    render();
    showToast("Assignment added & triaged");
  });

  el.dailyHoursInput.addEventListener("change", () => {
    const val = Number(el.dailyHoursInput.value);
    state.dailyHours = Number.isFinite(val) ? Math.min(16, Math.max(1, round1(val))) : 4;
    saveState();
    render();
  });

  el.sortModeSelect.addEventListener("change", () => {
    state.sortMode = el.sortModeSelect.value;
    saveState();
    render();
  });

  el.extraHoursSlider.addEventListener("input", () => {
    state.extraHoursToday = Number(el.extraHoursSlider.value) || 0;
    render();
  });

  el.autoFixBtn.addEventListener("click", runAutoFix);

  el.applyExtBtn.addEventListener("click", () => {
    const hasExt = Object.values(state.extensions).some((d) => d > 0);
    if (!hasExt) return;
    captureUndo("Applied extensions");
    state.tasks = state.tasks.map((t) => {
      const ext = state.extensions[t.id] || 0;
      if (!ext) return t;
      const updatedDue = new Date(new Date(t.due).getTime() + ext * DAY_MS);
      return { ...t, due: toLocalInputValue(updatedDue) };
    });
    state.extensions = {};
    saveState();
    render();
    showToast("Simulated extensions saved to schedule", { allowUndo: true });
  });

  el.resetWhatIfBtn.addEventListener("click", () => {
    state.extraHoursToday = 0;
    state.extensions = {};
    render();
    showToast("Simulation reset");
  });

  el.loadSampleBtn.addEventListener("click", () => {
    if (state.tasks.length > 0) captureUndo("Load sample data");
    state.tasks = makeSampleTasks();
    state.dailyHours = 4;
    state.extraHoursToday = 0;
    state.extensions = {};
    saveState();
    render();
    showToast("Loaded 5 sample assignments", { allowUndo: Boolean(undoSnapshot) });
  });

  el.resetAllBtn.addEventListener("click", () => {
    if (el.resetAllBtn.dataset.armed !== "1") {
      el.resetAllBtn.dataset.armed = "1";
      el.resetAllBtn.textContent = "Confirm Clear?";
      clearTimeout(clearConfirmTimer);
      clearConfirmTimer = setTimeout(() => {
        el.resetAllBtn.dataset.armed = "0";
        el.resetAllBtn.textContent = "Clear All";
      }, 3000);
      return;
    }
    el.resetAllBtn.dataset.armed = "0";
    el.resetAllBtn.textContent = "Clear All";
    if (state.tasks.length > 0) captureUndo("Clear all");
    state.tasks = [];
    state.extraHoursToday = 0;
    state.extensions = {};
    saveState();
    render();
    showToast("All assignments cleared", { allowUndo: Boolean(undoSnapshot) });
  });

  el.overlapBanner.addEventListener("click", (e) => {
    if (e.target.closest('[data-action="auto-fix"]')) runAutoFix();
  });

  el.toastMsg.addEventListener("click", (e) => {
    if (e.target.closest('[data-action="undo"]')) restoreUndo();
  });

  el.queueList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const { action, id } = btn.dataset;
    const idx = state.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return;

    if (action === "toggle-done") {
      state.tasks[idx].done = !state.tasks[idx].done;
      if (state.tasks[idx].done) delete state.extensions[id];
      saveState();
      render();
    } else if (action === "extend") {
      state.extensions[id] = (state.extensions[id] || 0) + 1;
      render();
      showToast("+1 day extension simulated");
    } else if (action === "undo-extend") {
      delete state.extensions[id];
      render();
    } else if (action === "delete") {
      captureUndo("Delete assignment");
      state.tasks.splice(idx, 1);
      delete state.extensions[id];
      saveState();
      render();
      showToast("Assignment deleted", { allowUndo: true });
    }
  });

  /* ---------- Init ---------- */
  loadState();
  const defaultDue = new Date(Date.now() + DAY_MS);
  defaultDue.setHours(18, 0, 0, 0);
  el.dueInput.value = toLocalInputValue(defaultDue);
  render();
})();


(() => {
  "use strict";
  const THEME_KEY = "studyflow_theme_v1";
  const btn = document.getElementById("theme-toggle");

  function getActiveTheme() {
    const current = document.documentElement.dataset.theme;
    if (current === "light" || current === "dark") return current;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    if (btn) {
      const label = isDark ? "Switch to light mode" : "Switch to dark mode";
      btn.setAttribute("aria-pressed", String(isDark));
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    }
  }

  applyTheme(getActiveTheme());

  if (btn) {
    btn.addEventListener("click", () => {
      const next = getActiveTheme() === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (_) {}
    });
  }

  window.addEventListener("storage", (e) => {
    if (e.key === THEME_KEY && (e.newValue === "light" || e.newValue === "dark")) {
      applyTheme(e.newValue);
    }
  });
})();