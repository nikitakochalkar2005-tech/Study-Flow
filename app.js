// 1. Storage keys aur default sample data
const SUBJECTS_KEY = 'studyflow_subjects_v1';
const TASKS_KEY = 'studyflow_tasks_v1';

const defaultSubjects = [
  { id: 1, name: 'Data Structures' },
  { id: 2, name: 'Discrete Mathematics' },
  { id: 3, name: 'Computer Networks' },
  { id: 4, name: 'Cyber Law' }
];

const defaultTasks = [
  { id: 101, title: 'Unit 3 Trees Notes', subject: 'Data Structures', priority: 'High', done: true },
  { id: 102, title: 'Linked List Practice', subject: 'Data Structures', priority: 'Medium', done: false },
  { id: 103, title: 'Graph Theory Revision', subject: 'Discrete Mathematics', priority: 'Medium', done: true },
  { id: 104, title: 'OSI Model Layers', subject: 'Computer Networks', priority: 'High', done: true },
  { id: 105, title: 'TCP vs UDP Summary', subject: 'Computer Networks', priority: 'Low', done: false },
  { id: 106, title: 'IT Act Case Study', subject: 'Cyber Law', priority: 'Medium', done: false }
];

function loadData(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback.map((item) => ({ ...item }));
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback.map((item) => ({ ...item }));
  } catch (err) {
    return fallback.map((item) => ({ ...item }));
  }
}

function saveData() {
  try {
    localStorage.setItem(SUBJECTS_KEY, JSON.stringify(subjects));
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
  } catch (err) {
    console.warn('localStorage save nahi hua:', err);
  }
}

let subjects = loadData(SUBJECTS_KEY, defaultSubjects);
let tasks = loadData(TASKS_KEY, defaultTasks);
let currentFilter = 'all';

// 2. HTML Elements
const statTotal = document.getElementById('stat-total');
const statDone = document.getElementById('stat-done');
const statPending = document.getElementById('stat-pending');

const subjectCount = document.getElementById('subject-count');
const overallPercent = document.getElementById('overall-percent');
const overallFill = document.getElementById('overall-progress-fill');
const addSubjectForm = document.getElementById('add-subject-form');
const subjectInput = document.getElementById('subject-name-input');
const subjectList = document.getElementById('subject-list');
const subjectEmpty = document.getElementById('subject-empty');

const taskCount = document.getElementById('task-count');
const taskForm = document.getElementById('task-form');
const taskInput = document.getElementById('task-title-input');
const subjectSelect = document.getElementById('task-subject-select');
const prioritySelect = document.getElementById('task-priority-select');
const taskSubmitBtn = document.getElementById('task-submit-btn');
const filterButtons = document.querySelectorAll('.org-filter-btn');
const taskList = document.getElementById('task-list');
const emptyState = document.getElementById('empty-state');

const toastContainer = document.getElementById('toast-container');
const confirmModal = document.getElementById('confirm-modal');
const confirmTitle = document.getElementById('confirm-modal-title');
const confirmMessage = document.getElementById('confirm-modal-message');
const confirmCancelBtn = document.getElementById('confirm-modal-cancel');
const confirmOkBtn = document.getElementById('confirm-modal-ok');

// 3. Feedback Helpers (Toast + Undo + Accessible Confirm Modal)
let activeToastTimer = null;
let activeConfirmCleanup = null;

function clearActiveToast() {
  if (activeToastTimer !== null) {
    clearTimeout(activeToastTimer);
    activeToastTimer = null;
  }
  toastContainer.innerHTML = '';
}

function showToast(message, options = {}) {
  const { type = 'info', duration = 3500, actionLabel = null, onAction = null } = options;
  clearActiveToast();

  const toast = document.createElement('div');
  toast.className = `mol-toast mol-toast--${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const msgEl = document.createElement('span');
  msgEl.className = 'mol-toast-message';
  msgEl.textContent = message;
  toast.appendChild(msgEl);

  if (actionLabel && typeof onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'mol-toast-undo';
    actionBtn.textContent = actionLabel;
    let handled = false;
    actionBtn.addEventListener('click', () => {
      if (handled) return;
      handled = true;
      clearActiveToast();
      onAction();
    });
    toast.appendChild(actionBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mol-toast-close';
  closeBtn.setAttribute('aria-label', 'Close notification');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', clearActiveToast);
  toast.appendChild(closeBtn);

  const timerBar = document.createElement('div');
  timerBar.className = 'mol-toast-timer';
  timerBar.style.animationDuration = `${duration}ms`;
  toast.appendChild(timerBar);

  toastContainer.appendChild(toast);
  activeToastTimer = setTimeout(clearActiveToast, duration);
}

function showConfirm({ title, message, confirmText = 'Delete' }) {
  if (activeConfirmCleanup) {
    activeConfirmCleanup(false);
  }

  return new Promise((resolve) => {
    const lastFocused = document.activeElement;
    confirmTitle.textContent = title;
    confirmMessage.textContent = message;
    confirmOkBtn.textContent = confirmText;
    confirmModal.hidden = false;
    confirmCancelBtn.focus();

    function close(result) {
      confirmModal.hidden = true;
      confirmCancelBtn.removeEventListener('click', onCancel);
      confirmOkBtn.removeEventListener('click', onOk);
      confirmModal.removeEventListener('click', onBackdropClick);
      document.removeEventListener('keydown', onKeyDown);
      activeConfirmCleanup = null;
      if (lastFocused && typeof lastFocused.focus === 'function' && document.body.contains(lastFocused)) {
        lastFocused.focus();
      }
      resolve(result);
    }

    function onCancel() {
      close(false);
    }

    function onOk() {
      close(true);
    }

    function onBackdropClick(e) {
      if (e.target === confirmModal) close(false);
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(false);
        return;
      }
      if (e.key === 'Tab') {
        const focusables = [confirmCancelBtn, confirmOkBtn];
        const currentIndex = focusables.indexOf(document.activeElement);
        if (e.shiftKey && currentIndex <= 0) {
          e.preventDefault();
          confirmOkBtn.focus();
        } else if (!e.shiftKey && currentIndex === focusables.length - 1) {
          e.preventDefault();
          confirmCancelBtn.focus();
        }
      }
    }

    activeConfirmCleanup = close;
    confirmCancelBtn.addEventListener('click', onCancel);
    confirmOkBtn.addEventListener('click', onOk);
    confirmModal.addEventListener('click', onBackdropClick);
    document.addEventListener('keydown', onKeyDown);
  });
}

// 4. Utility Helpers
function calcPercent(done, total) {
  if (total === 0) return 0;
  return Math.round((done / total) * 100);
}

function getBadgeClass(priority) {
  if (priority === 'High') return 'badge-high';
  if (priority === 'Medium') return 'badge-med';
  return 'badge-low';
}

// 5. Render Functions
function renderHeaderStats() {
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  const pending = total - done;

  statTotal.textContent = total;
  statDone.textContent = done;
  statPending.textContent = pending;
}

function renderSubjectOptions() {
  const prevSelected = subjectSelect.value;
  subjectSelect.innerHTML = '';

  if (subjects.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Add a subject first';
    subjectSelect.appendChild(opt);
    subjectSelect.disabled = true;
    taskSubmitBtn.disabled = true;
    return;
  }

  subjectSelect.disabled = false;
  taskSubmitBtn.disabled = false;

  subjects.forEach((subject) => {
    const opt = document.createElement('option');
    opt.value = subject.name;
    opt.textContent = subject.name;
    subjectSelect.appendChild(opt);
  });

  if (subjects.some((s) => s.name === prevSelected)) {
    subjectSelect.value = prevSelected;
  }
}

function renderSubjects() {
  subjectList.innerHTML = '';

  const word = subjects.length === 1 ? 'subject' : 'subjects';
  subjectCount.textContent = `${subjects.length} ${word}`;
  subjectEmpty.hidden = subjects.length > 0;

  const totalDone = tasks.filter((t) => t.done).length;
  const overallPct = calcPercent(totalDone, tasks.length);
  overallPercent.textContent = `${overallPct}%`;
  overallFill.style.width = `${overallPct}%`;

  subjects.forEach((subject) => {
    const subjectTasks = tasks.filter((t) => t.subject === subject.name);
    const doneCount = subjectTasks.filter((t) => t.done).length;
    const totalCount = subjectTasks.length;
    const pct = calcPercent(doneCount, totalCount);

    const card = document.createElement('div');
    card.className = 'mol-subject-card';

    const header = document.createElement('div');
    header.className = 'mol-subject-header';

    const nameEl = document.createElement('span');
    nameEl.className = 'mol-subject-name';
    nameEl.textContent = subject.name;

    const pctEl = document.createElement('span');
    pctEl.className = 'mol-subject-percent';
    pctEl.textContent = `${pct}%`;

    header.append(nameEl, pctEl);

    const track = document.createElement('div');
    track.className = 'atom-progress-track';

    const fill = document.createElement('div');
    fill.className = 'atom-progress-fill';
    fill.style.width = `${pct}%`;

    track.appendChild(fill);

    const meta = document.createElement('div');
    meta.className = 'mol-subject-meta';
    const taskWord = totalCount === 1 ? 'task' : 'tasks';
    meta.textContent = `${doneCount} of ${totalCount} ${taskWord} completed`;

    const actions = document.createElement('div');
    actions.className = 'org-subject-actions';

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'atom-btn atom-btn-danger org-btn-sm org-btn-delete';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', async () => {
      const currentTasks = tasks.filter((t) => t.subject === subject.name);
      const countNow = currentTasks.length;
      const wordNow = countNow === 1 ? 'task' : 'tasks';

      if (countNow > 0) {
        const ok = await showConfirm({
          title: `Delete "${subject.name}"?`,
          message: `This will remove "${subject.name}" and its ${countNow} linked ${wordNow}. You can undo this for 5 seconds.`,
          confirmText: 'Delete Subject'
        });
        if (!ok) return;
      }

      const subjectIndex = subjects.findIndex((s) => s.id === subject.id);
      if (subjectIndex === -1) return;

      const [removedSubject] = subjects.splice(subjectIndex, 1);
      const removedTasks = tasks
        .map((t, idx) => ({ task: t, idx }))
        .filter((entry) => entry.task.subject === removedSubject.name);
      tasks = tasks.filter((t) => t.subject !== removedSubject.name);
      renderAll();

      const msg = removedTasks.length > 0
        ? `Deleted "${removedSubject.name}" & ${removedTasks.length} ${removedTasks.length === 1 ? 'task' : 'tasks'}`
        : `Deleted "${removedSubject.name}"`;

      showToast(msg, {
        type: 'info',
        duration: 5000,
        actionLabel: 'Undo',
        onAction: () => {
          const subjectExists = subjects.some(
            (s) => s.name.toLowerCase() === removedSubject.name.toLowerCase()
          );
          if (!subjectExists) {
            subjects.splice(Math.min(subjectIndex, subjects.length), 0, removedSubject);
          }
          removedTasks.forEach(({ task: restoredTask, idx }) => {
            if (!tasks.some((t) => t.id === restoredTask.id)) {
              tasks.splice(Math.min(idx, tasks.length), 0, restoredTask);
            }
          });
          renderAll();
          showToast(`Restored "${removedSubject.name}"`, { type: 'success', duration: 2500 });
        }
      });
    });

    actions.appendChild(deleteBtn);
    card.append(header, track, meta, actions);
    subjectList.appendChild(card);
  });
}

function renderTasks() {
  taskList.innerHTML = '';

  const filteredTasks = tasks.filter((task) => {
    if (currentFilter === 'pending') return !task.done;
    if (currentFilter === 'done') return task.done;
    return true;
  });

  const word = filteredTasks.length === 1 ? 'task' : 'tasks';
  taskCount.textContent = `${filteredTasks.length} ${word}`;
  emptyState.hidden = filteredTasks.length > 0;

  filteredTasks.forEach((task) => {
    const card = document.createElement('div');
    card.className = task.done ? 'mol-task-item mol-task-completed' : 'mol-task-item';

    const left = document.createElement('div');
    left.className = 'mol-task-left';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'atom-checkbox';
    checkbox.checked = task.done;
    checkbox.id = `task-${task.id}`;
    checkbox.addEventListener('change', () => {
      task.done = checkbox.checked;
      renderAll();
    });

    const label = document.createElement('label');
    label.className = 'mol-task-title';
    label.htmlFor = checkbox.id;
    label.textContent = `${task.subject} — ${task.title}`;

    left.append(checkbox, label);

    const right = document.createElement('div');
    right.className = 'mol-task-right';

    const badge = document.createElement('span');
    badge.className = `atom-badge ${getBadgeClass(task.priority)}`;
    badge.textContent = task.priority;

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'atom-btn atom-btn-danger';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => {
      const taskIndex = tasks.findIndex((t) => t.id === task.id);
      if (taskIndex === -1) return;
      const [removedTask] = tasks.splice(taskIndex, 1);
      renderAll();

      showToast(`Deleted "${removedTask.title}"`, {
        type: 'info',
        duration: 5000,
        actionLabel: 'Undo',
        onAction: () => {
          if (!tasks.some((t) => t.id === removedTask.id)) {
            tasks.splice(Math.min(taskIndex, tasks.length), 0, removedTask);
            renderAll();
          }
          showToast(`Restored "${removedTask.title}"`, { type: 'success', duration: 2500 });
        }
      });
    });

    right.append(badge, deleteBtn);
    card.append(left, right);
    taskList.appendChild(card);
  });
}

function renderAll() {
  saveData();
  renderHeaderStats();
  renderSubjectOptions();
  renderSubjects();
  renderTasks();
}

// 6. Events
addSubjectForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = subjectInput.value.trim();
  if (!name) {
    showToast('Please enter a subject name.', { type: 'error', duration: 3000 });
    subjectInput.focus();
    return;
  }

  const exists = subjects.some((s) => s.name.toLowerCase() === name.toLowerCase());
  if (exists) {
    showToast(`"${name}" is already in your subjects.`, { type: 'error', duration: 3500 });
    subjectInput.select();
    return;
  }

  subjects.push({ id: Date.now(), name: name });
  subjectInput.value = '';
  renderAll();
  subjectSelect.value = name;
  showToast(`Added subject "${name}"`, { type: 'success', duration: 2500 });
});

taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = taskInput.value.trim();
  const subject = subjectSelect.value;
  if (!subject) {
    showToast('Add a subject first before adding tasks.', { type: 'error', duration: 3000 });
    subjectInput.focus();
    return;
  }
  if (!title) {
    showToast('Please enter a task name.', { type: 'error', duration: 3000 });
    taskInput.focus();
    return;
  }

  tasks.push({
    id: Date.now(),
    title: title,
    subject: subject,
    priority: prioritySelect.value,
    done: false
  });

  taskInput.value = '';
  renderAll();
  showToast(`Added task "${title}"`, { type: 'success', duration: 2500 });
});

filterButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    filterButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilter = btn.dataset.filter;
    renderTasks();
  });
});

renderAll();
// 7. Theme Toggle (Light / Dark + OS preference + localStorage)
const THEME_KEY = 'studyflow_theme_v1';
const themeToggleBtn = document.getElementById('theme-toggle');

function getActiveTheme() {
  const current = document.documentElement.dataset.theme;
  if (current === 'dark' || current === 'light') return current;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.dataset.theme = theme;
  if (themeToggleBtn) {
    themeToggleBtn.setAttribute('aria-pressed', String(isDark));
    themeToggleBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    themeToggleBtn.setAttribute('title', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  }
}

if (themeToggleBtn) {
  applyTheme(getActiveTheme());
  themeToggleBtn.addEventListener('click', () => {
    const nextTheme = getActiveTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    try {
      localStorage.setItem(THEME_KEY, nextTheme);
    } catch (err) {
      console.warn('Theme save nahi hua:', err);
    }
  });
}

// OS theme change tabhi follow hoga jab user ne manual choice save na ki ho
if (window.matchMedia) {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const onSystemThemeChange = (e) => {
    try {
      if (localStorage.getItem(THEME_KEY) === null) {
        applyTheme(e.matches ? 'dark' : 'light');
      }
    } catch (err) {
      applyTheme(e.matches ? 'dark' : 'light');
    }
  };
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', onSystemThemeChange);
  }
}
