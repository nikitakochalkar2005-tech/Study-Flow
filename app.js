// 1. Storage keys, schema version & default sample data
const SUBJECTS_KEY = 'studyflow_subjects_v1';
const TASKS_KEY = 'studyflow_tasks_v1';
const SCHEMA_VERSION_KEY = 'studyflow_schema_version';
const CURRENT_SCHEMA_VERSION = 2;
const THEME_KEY = 'studyflow_theme_v1';
const SORT_KEY = 'studyflow_sort_v1';
const VALID_SORTS = ['newest', 'priority', 'due', 'title'];
const PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 };

const defaultSubjects = [
  { id: 1, name: 'Data Structures' },
  { id: 2, name: 'Discrete Mathematics' },
  { id: 3, name: 'Computer Networks' },
  { id: 4, name: 'Cyber Law' }
];

const defaultTasks = [
  { id: 101, title: 'Unit 3 Trees Notes', subject: 'Data Structures', priority: 'High', done: true, dueDate: '' },
  { id: 102, title: 'Linked List Practice', subject: 'Data Structures', priority: 'Medium', done: false, dueDate: '' },
  { id: 103, title: 'Graph Theory Revision', subject: 'Discrete Mathematics', priority: 'Medium', done: true, dueDate: '' },
  { id: 104, title: 'OSI Model Layers', subject: 'Computer Networks', priority: 'High', done: true, dueDate: '' },
  { id: 105, title: 'TCP vs UDP Summary', subject: 'Computer Networks', priority: 'Low', done: false, dueDate: '' },
  { id: 106, title: 'IT Act Case Study', subject: 'Cyber Law', priority: 'Medium', done: false, dueDate: '' }
];

function isValidIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function normalizeTask(raw) {
  const nowIso = new Date().toISOString();
  const validPriorities = ['High', 'Medium', 'Low'];
  return {
    id: raw && raw.id != null ? raw.id : Date.now() + Math.floor(Math.random() * 1000),
    title: raw && typeof raw.title === 'string' ? raw.title.trim() : '',
    subject: raw && typeof raw.subject === 'string' ? raw.subject : '',
    priority: raw && validPriorities.includes(raw.priority) ? raw.priority : 'Medium',
    done: Boolean(raw && raw.done),
    dueDate: raw && isValidIsoDate(raw.dueDate) ? raw.dueDate : '',
    createdAt: raw && typeof raw.createdAt === 'string' ? raw.createdAt : nowIso,
    updatedAt: raw && typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso
  };
}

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

function loadSortPreference() {
  try {
    const saved = localStorage.getItem(SORT_KEY);
    return VALID_SORTS.includes(saved) ? saved : 'newest';
  } catch (err) {
    return 'newest';
  }
}

function migrateTasks(rawTasks) {
  return rawTasks.map(normalizeTask).filter((t) => t.title.length > 0);
}

function saveData() {
  try {
    localStorage.setItem(SUBJECTS_KEY, JSON.stringify(subjects));
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
    localStorage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION));
  } catch (err) {
    console.warn('localStorage save nahi hua:', err);
  }
}

let subjects = loadData(SUBJECTS_KEY, defaultSubjects);
let tasks = migrateTasks(loadData(TASKS_KEY, defaultTasks));
let currentFilter = 'all';
let currentSubjectFilter = '';
let searchQuery = '';
let sortBy = loadSortPreference();
let editingTaskId = null;
let shouldFocusEdit = false;
let restoreEditFocusId = null;

// 2. HTML Elements
const statTotal = document.getElementById('stat-total');
const statDone = document.getElementById('stat-done');
const statPending = document.getElementById('stat-pending');
const themeToggleBtn = document.getElementById('theme-toggle');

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
const dueInput = document.getElementById('task-due-input');
const taskSubmitBtn = document.getElementById('task-submit-btn');

const searchInput = document.getElementById('task-search-input');
const searchKbdHint = document.getElementById('task-search-kbd');
const searchClearBtn = document.getElementById('task-search-clear');
const filterButtons = document.querySelectorAll('.org-filter-btn');
const subjectFilterSelect = document.getElementById('filter-subject-select');
const sortSelect = document.getElementById('sort-select');

const taskList = document.getElementById('task-list');
const emptyState = document.getElementById('empty-state');
const emptyStateText = document.getElementById('empty-state-text');
const clearFiltersBtn = document.getElementById('clear-filters-btn');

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
  closeBtn.textContent = '\u00d7';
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

// 4. Utility & Local Date Helpers
function calcPercent(done, total) {
  if (total === 0) return 0;
  return Math.round((done / total) * 100);
}

function getBadgeClass(priority) {
  if (priority === 'High') return 'badge-high';
  if (priority === 'Medium') return 'badge-med';
  return 'badge-low';
}

function toLocalIsoDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getOffsetDateIso(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return toLocalIsoDate(d);
}

function formatShortDate(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function getDueMeta(dueDate, done) {
  if (!isValidIsoDate(dueDate)) return null;
  const short = formatShortDate(dueDate);
  if (done) {
    return { text: `Due ${short}`, className: 'mol-due-done' };
  }
  const today = getOffsetDateIso(0);
  const tomorrow = getOffsetDateIso(1);
  if (dueDate < today) {
    return { text: `Overdue - ${short}`, className: 'mol-due-overdue' };
  }
  if (dueDate === today) {
    return { text: 'Due Today', className: 'mol-due-today' };
  }
  if (dueDate === tomorrow) {
    return { text: `Tomorrow - ${short}`, className: 'mol-due-soon' };
  }
  return { text: `Due ${short}`, className: 'mol-due-upcoming' };
}

function compareByNewest(a, b) {
  const timeA = Date.parse(a.createdAt);
  const timeB = Date.parse(b.createdAt);
  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
    return timeB - timeA;
  }
  return Number(b.id) - Number(a.id);
}

function getFilteredAndSortedTasks() {
  const query = searchQuery.trim().toLowerCase();

  const filtered = tasks.filter((task) => {
    if (currentFilter === 'pending' && task.done) return false;
    if (currentFilter === 'done' && !task.done) return false;
    if (currentSubjectFilter && task.subject !== currentSubjectFilter) return false;
    if (query) {
      const haystack = `${task.title} ${task.subject} ${task.priority}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'priority') {
      const rankDiff = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
      if (rankDiff !== 0) return rankDiff;
      const aHasDue = isValidIsoDate(a.dueDate);
      const bHasDue = isValidIsoDate(b.dueDate);
      if (aHasDue && bHasDue && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (aHasDue !== bHasDue) return aHasDue ? -1 : 1;
      return compareByNewest(a, b);
    }
    if (sortBy === 'due') {
      const aHasDue = isValidIsoDate(a.dueDate);
      const bHasDue = isValidIsoDate(b.dueDate);
      if (aHasDue && bHasDue && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (aHasDue !== bHasDue) return aHasDue ? -1 : 1;
      const rankDiff = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
      return rankDiff !== 0 ? rankDiff : compareByNewest(a, b);
    }
    if (sortBy === 'title') {
      return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    }
    return compareByNewest(a, b);
  });
}

function syncSearchClearVisibility() {
  const hasText = searchInput.value.length > 0;
  searchClearBtn.hidden = !hasText;
  searchKbdHint.hidden = hasText;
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

function renderSubjectFilterOptions() {
  if (currentSubjectFilter && !subjects.some((s) => s.name === currentSubjectFilter)) {
    currentSubjectFilter = '';
  }

  subjectFilterSelect.innerHTML = '';
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = 'All Subjects';
  subjectFilterSelect.appendChild(allOpt);

  subjects.forEach((subject) => {
    const opt = document.createElement('option');
    opt.value = subject.name;
    opt.textContent = subject.name;
    subjectFilterSelect.appendChild(opt);
  });

  subjectFilterSelect.value = currentSubjectFilter;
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
      if (removedTasks.some((entry) => entry.task.id === editingTaskId)) {
        editingTaskId = null;
      }
      if (currentSubjectFilter === removedSubject.name) {
        currentSubjectFilter = '';
      }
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

function createInlineEditCard(task) {
  const card = document.createElement('div');
  card.className = 'mol-task-item mol-task-item--editing';

  const form = document.createElement('form');
  form.className = 'mol-task-edit-form';

  const titleEdit = document.createElement('input');
  titleEdit.type = 'text';
  titleEdit.className = 'atom-input';
  titleEdit.value = task.title;
  titleEdit.placeholder = 'Task name...';
  titleEdit.setAttribute('aria-label', 'Edit task title');

  const grid = document.createElement('div');
  grid.className = 'mol-task-edit-grid';

  const subjectEdit = document.createElement('select');
  subjectEdit.className = 'atom-input mol-form-select';
  subjectEdit.setAttribute('aria-label', 'Edit task subject');
  subjects.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.name;
    opt.textContent = s.name;
    subjectEdit.appendChild(opt);
  });
  if (!subjects.some((s) => s.name === task.subject) && task.subject) {
    const fallbackOpt = document.createElement('option');
    fallbackOpt.value = task.subject;
    fallbackOpt.textContent = task.subject;
    subjectEdit.appendChild(fallbackOpt);
  }
  subjectEdit.value = task.subject;

  const priorityEdit = document.createElement('select');
  priorityEdit.className = 'atom-input mol-form-select';
  priorityEdit.setAttribute('aria-label', 'Edit task priority');
  ['High', 'Medium', 'Low'].forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p;
    opt.textContent = p;
    priorityEdit.appendChild(opt);
  });
  priorityEdit.value = task.priority;

  const dueEdit = document.createElement('input');
  dueEdit.type = 'date';
  dueEdit.className = 'atom-input';
  dueEdit.value = task.dueDate || '';
  dueEdit.setAttribute('aria-label', 'Edit task due date');

  grid.append(subjectEdit, priorityEdit, dueEdit);

  const actions = document.createElement('div');
  actions.className = 'mol-task-edit-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'atom-btn atom-btn-outline mol-edit-cancel-btn';
  cancelBtn.textContent = 'Cancel';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.className = 'atom-btn mol-edit-save-btn';
  saveBtn.textContent = 'Save';

  function cancelEdit() {
    editingTaskId = null;
    shouldFocusEdit = false;
    restoreEditFocusId = task.id;
    renderTasks();
  }

  cancelBtn.addEventListener('click', cancelEdit);

  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancelEdit();
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const updatedTitle = titleEdit.value.trim();
    if (!updatedTitle) {
      showToast('Task name cannot be empty.', { type: 'error', duration: 2800 });
      titleEdit.focus();
      return;
    }

    task.title = updatedTitle;
    task.subject = subjectEdit.value;
    task.priority = priorityEdit.value;
    task.dueDate = isValidIsoDate(dueEdit.value) ? dueEdit.value : '';
    task.updatedAt = new Date().toISOString();

    editingTaskId = null;
    shouldFocusEdit = false;
    restoreEditFocusId = task.id;
    renderAll();
    showToast(`Updated "${task.title}"`, { type: 'success', duration: 2500 });
  });

  actions.append(cancelBtn, saveBtn);
  form.append(titleEdit, grid, actions);
  card.appendChild(form);

  return { card, titleEdit };
}

function renderTasks() {
  taskList.innerHTML = '';

  const filteredTasks = getFilteredAndSortedTasks();
  const totalCount = tasks.length;
  const word = totalCount === 1 ? 'task' : 'tasks';
  const hasActiveFilter =
    currentFilter !== 'all' || currentSubjectFilter !== '' || searchQuery.trim() !== '';

  taskCount.textContent =
    filteredTasks.length === totalCount
      ? `${totalCount} ${word}`
      : `${filteredTasks.length} of ${totalCount} ${word}`;

  if (filteredTasks.length === 0) {
    emptyState.hidden = false;
    if (totalCount === 0) {
      emptyStateText.textContent = 'Abhi koi task nahi hai. Upar se apna pehla task add karein!';
      clearFiltersBtn.hidden = true;
    } else if (hasActiveFilter) {
      emptyStateText.textContent = 'Is search ya filter mein koi task match nahi hua.';
      clearFiltersBtn.hidden = false;
    } else {
      emptyStateText.textContent = 'Is filter mein abhi koi task nahi hai.';
      clearFiltersBtn.hidden = true;
    }
  } else {
    emptyState.hidden = true;
  }

  let editInputToFocus = null;

  filteredTasks.forEach((task) => {
    if (editingTaskId === task.id) {
      const { card, titleEdit } = createInlineEditCard(task);
      taskList.appendChild(card);
      if (shouldFocusEdit) {
        editInputToFocus = titleEdit;
      }
      return;
    }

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
      task.updatedAt = new Date().toISOString();
      renderAll();
    });

    const content = document.createElement('div');
    content.className = 'mol-task-content';

    const label = document.createElement('label');
    label.className = 'mol-task-title';
    label.htmlFor = checkbox.id;
    label.textContent = `${task.subject} \u2014 ${task.title}`;
    content.appendChild(label);

    const dueMeta = getDueMeta(task.dueDate, task.done);
    if (dueMeta) {
      const metaRow = document.createElement('div');
      metaRow.className = 'mol-task-meta';
      const dueBadge = document.createElement('span');
      dueBadge.className = `mol-due-badge ${dueMeta.className}`;
      dueBadge.textContent = dueMeta.text;
      metaRow.appendChild(dueBadge);
      content.appendChild(metaRow);
    }

    left.append(checkbox, content);

    const right = document.createElement('div');
    right.className = 'mol-task-right';

    const badge = document.createElement('span');
    badge.className = `atom-badge ${getBadgeClass(task.priority)}`;
    badge.textContent = task.priority;

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'mol-task-edit-btn';
    editBtn.dataset.editId = String(task.id);
    editBtn.setAttribute('aria-label', `Edit ${task.title}`);
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => {
      editingTaskId = task.id;
      shouldFocusEdit = true;
      renderTasks();
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'atom-btn atom-btn-danger';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => {
      const taskIndex = tasks.findIndex((t) => t.id === task.id);
      if (taskIndex === -1) return;
      if (editingTaskId === task.id) editingTaskId = null;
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

    right.append(badge, editBtn, deleteBtn);
    card.append(left, right);
    taskList.appendChild(card);
  });

  if (editInputToFocus) {
    shouldFocusEdit = false;
    editInputToFocus.focus();
    editInputToFocus.select();
  } else if (restoreEditFocusId !== null) {
    const targetBtn = taskList.querySelector(`[data-edit-id="${restoreEditFocusId}"]`);
    restoreEditFocusId = null;
    if (targetBtn) targetBtn.focus();
  }
}

function renderAll() {
  saveData();
  renderHeaderStats();
  renderSubjectOptions();
  renderSubjectFilterOptions();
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
  const dueDate = isValidIsoDate(dueInput.value) ? dueInput.value : '';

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

  const nowIso = new Date().toISOString();
  tasks.push({
    id: Date.now(),
    title: title,
    subject: subject,
    priority: prioritySelect.value,
    done: false,
    dueDate: dueDate,
    createdAt: nowIso,
    updatedAt: nowIso
  });

  taskInput.value = '';
  dueInput.value = '';
  renderAll();
  showToast(`Added task "${title}"`, { type: 'success', duration: 2500 });
});

filterButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    filterButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilter = btn.dataset.filter;
    editingTaskId = null;
    renderTasks();
  });
});

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  editingTaskId = null;
  syncSearchClearVisibility();
  renderTasks();
});

searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    if (searchInput.value) {
      searchQuery = '';
      searchInput.value = '';
      syncSearchClearVisibility();
      renderTasks();
    } else {
      searchInput.blur();
    }
  }
});

searchClearBtn.addEventListener('click', () => {
  searchQuery = '';
  searchInput.value = '';
  syncSearchClearVisibility();
  renderTasks();
  searchInput.focus();
});

subjectFilterSelect.addEventListener('change', () => {
  currentSubjectFilter = subjectFilterSelect.value;
  editingTaskId = null;
  renderTasks();
});

sortSelect.value = sortBy;
sortSelect.addEventListener('change', () => {
  const nextSort = sortSelect.value;
  sortBy = VALID_SORTS.includes(nextSort) ? nextSort : 'newest';
  try {
    localStorage.setItem(SORT_KEY, sortBy);
  } catch (err) {
    console.warn('Sort preference save nahi hua:', err);
  }
  renderTasks();
});

clearFiltersBtn.addEventListener('click', () => {
  currentFilter = 'all';
  currentSubjectFilter = '';
  searchQuery = '';
  searchInput.value = '';
  subjectFilterSelect.value = '';
  filterButtons.forEach((b) => b.classList.toggle('active', b.dataset.filter === 'all'));
  syncSearchClearVisibility();
  renderTasks();
  searchInput.focus();
});

// Keyboard shortcut: press '/' outside inputs to jump straight to Search
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (confirmModal && !confirmModal.hidden) return;
  const active = document.activeElement;
  const tag = active ? active.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (active && active.isContentEditable)) {
    return;
  }
  e.preventDefault();
  searchInput.focus();
  searchInput.select();
});

// 7. Theme Toggle (Light / Dark + OS preference + localStorage)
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

syncSearchClearVisibility();
renderAll();

// 8. Export / Import JSON Backup (validation + confirm + 5s undo)
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const exportBtn = document.getElementById('export-btn');
const importBtn = document.getElementById('import-btn');
const importFileInput = document.getElementById('import-file-input');

function handleExportBackup() {
  const payload = {
    app: 'StudyFlow',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    theme: getActiveTheme(),
    subjects: subjects,
    tasks: tasks
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const filename = `studyflow-backup-${getOffsetDateIso(0)}.json`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 100);

  const sWord = subjects.length === 1 ? 'subject' : 'subjects';
  const tWord = tasks.length === 1 ? 'task' : 'tasks';
  showToast(`Exported ${subjects.length} ${sWord} & ${tasks.length} ${tWord}`, {
    type: 'success',
    duration: 3000
  });
}

function validateBackupPayload(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'Invalid backup file format.' };
  }
  if (data.app !== undefined && data.app !== 'StudyFlow') {
    return { ok: false, error: 'This JSON file is not a StudyFlow backup.' };
  }
  if (!Array.isArray(data.subjects) || !Array.isArray(data.tasks)) {
    return { ok: false, error: 'Backup must contain subjects and tasks arrays.' };
  }

  const seenSubjectNames = new Set();
  const seenSubjectIds = new Set();
  const nextSubjects = [];
  let nextIdSeed = Date.now();

  data.subjects.forEach((raw) => {
    if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string') return;
    const cleanName = raw.name.trim();
    if (!cleanName) return;
    const lower = cleanName.toLowerCase();
    if (seenSubjectNames.has(lower)) return;
    seenSubjectNames.add(lower);

    let id = raw.id;
    if (id == null || (typeof id !== 'number' && typeof id !== 'string') || seenSubjectIds.has(String(id))) {
      id = nextIdSeed++;
    }
    seenSubjectIds.add(String(id));
    nextSubjects.push({ id, name: cleanName });
  });

  if (data.subjects.length > 0 && nextSubjects.length === 0) {
    return { ok: false, error: 'Backup contains no valid subjects.' };
  }

  const seenTaskIds = new Set();
  const nextTasks = [];
  const canonicalSubjectMap = new Map(
    nextSubjects.map((s) => [s.name.toLowerCase(), s.name])
  );

  data.tasks.forEach((raw) => {
    if (!raw || typeof raw !== 'object' || typeof raw.title !== 'string') return;
    const normalized = normalizeTask(raw);
    if (!normalized.title) return;

    const rawSubj = normalized.subject.trim();
    if (!rawSubj) return;
    const subjLower = rawSubj.toLowerCase();
    if (!canonicalSubjectMap.has(subjLower)) {
      const autoId = nextIdSeed++;
      seenSubjectIds.add(String(autoId));
      seenSubjectNames.add(subjLower);
      canonicalSubjectMap.set(subjLower, rawSubj);
      nextSubjects.push({ id: autoId, name: rawSubj });
    }
    normalized.subject = canonicalSubjectMap.get(subjLower);

    if (seenTaskIds.has(String(normalized.id))) {
      normalized.id = nextIdSeed++;
    }
    seenTaskIds.add(String(normalized.id));
    nextTasks.push(normalized);
  });

  if (data.tasks.length > 0 && nextTasks.length === 0) {
    return { ok: false, error: 'Backup contains no valid tasks.' };
  }

  return { ok: true, subjects: nextSubjects, tasks: nextTasks };
}

async function handleImportFile(file) {
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) {
    showToast('File too large (max 2 MB JSON backup).', { type: 'error', duration: 3500 });
    return;
  }

  let parsed;
  try {
    const text = await file.text();
    parsed = JSON.parse(text);
  } catch (err) {
    showToast('Could not read JSON. File may be corrupted.', { type: 'error', duration: 3500 });
    return;
  }

  const result = validateBackupPayload(parsed);
  if (!result.ok) {
    showToast(result.error, { type: 'error', duration: 4000 });
    return;
  }

  const sWord = result.subjects.length === 1 ? 'subject' : 'subjects';
  const tWord = result.tasks.length === 1 ? 'task' : 'tasks';
  const ok = await showConfirm({
    title: 'Restore Backup?',
    message: `Replace current ${subjects.length} subjects & ${tasks.length} tasks with ${result.subjects.length} ${sWord} & ${result.tasks.length} ${tWord} from "${file.name}"? You can undo for 5 seconds.`,
    confirmText: 'Replace & Restore'
  });
  if (!ok) return;

  const prevSubjects = subjects.map((s) => ({ ...s }));
  const prevTasks = tasks.map((t) => ({ ...t }));

  subjects = result.subjects;
  tasks = result.tasks;
  editingTaskId = null;
  currentSubjectFilter = '';
  renderAll();

  showToast(`Restored ${subjects.length} ${sWord} & ${tasks.length} ${tWord}`, {
    type: 'info',
    duration: 5000,
    actionLabel: 'Undo',
    onAction: () => {
      subjects = prevSubjects;
      tasks = prevTasks;
      editingTaskId = null;
      currentSubjectFilter = '';
      renderAll();
      showToast('Reverted to previous data.', { type: 'success', duration: 2500 });
    }
  });
}

if (exportBtn) {
  exportBtn.addEventListener('click', handleExportBackup);
}

if (importBtn && importFileInput) {
  importBtn.addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', async () => {
    const file = importFileInput.files && importFileInput.files[0];
    try {
      await handleImportFile(file);
    } finally {
      importFileInput.value = '';
    }
  });
}

// 9. Settings Dropdown Menu (hosts Export / Import JSON outside main UI)
const settingsBtn = document.getElementById('settings-btn');
const settingsMenu = document.getElementById('settings-menu');
const settingsWrap = settingsBtn ? settingsBtn.closest('.org-settings-wrap') : null;

function closeSettingsMenu(returnFocus = false) {
  if (!settingsBtn || !settingsMenu || settingsMenu.hidden) return;
  settingsMenu.hidden = true;
  settingsBtn.setAttribute('aria-expanded', 'false');
  if (returnFocus) settingsBtn.focus();
}

function openSettingsMenu(focusFirstItem = false) {
  if (!settingsBtn || !settingsMenu) return;
  settingsMenu.hidden = false;
  settingsBtn.setAttribute('aria-expanded', 'true');
  if (focusFirstItem) {
    const firstItem = settingsMenu.querySelector('.org-settings-item');
    if (firstItem) firstItem.focus();
  }
}

if (settingsBtn && settingsMenu) {
  settingsBtn.addEventListener('click', (e) => {
    if (settingsMenu.hidden) {
      openSettingsMenu(e.detail === 0);
    } else {
      closeSettingsMenu(false);
    }
  });

  document.addEventListener('click', (e) => {
    if (!settingsMenu.hidden && settingsWrap && !settingsWrap.contains(e.target)) {
      closeSettingsMenu(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !settingsMenu.hidden && (!confirmModal || confirmModal.hidden)) {
      e.preventDefault();
      closeSettingsMenu(true);
    }
  });

  if (exportBtn) {
    exportBtn.addEventListener('click', () => closeSettingsMenu(false));
  }
  if (importBtn) {
    importBtn.addEventListener('click', () => closeSettingsMenu(false));
  }
}

// 10. Focus / Pomodoro Timer (Date.now delta, Web Audio chime, daily sessions)
const TIMER_STORAGE_KEY = 'studyflow_timer_sessions_v1';
const BASE_DOC_TITLE = document.title;
const TIMER_PRESETS = {
  focus: { label: 'Focus', minutes: 25 },
  short: { label: 'Short Break', minutes: 5 },
  long: { label: 'Long Break', minutes: 15 }
};

const timerBtn = document.getElementById('timer-btn');
const timerBtnLabel = document.getElementById('timer-btn-label');
const timerPanel = document.getElementById('timer-panel');
const timerWrap = timerBtn ? timerBtn.closest('.org-timer-wrap') : null;
const timerStatusEl = document.getElementById('timer-status');
const timerDisplayEl = document.getElementById('timer-display');
const timerFillEl = document.getElementById('timer-fill');
const timerTaskSelect = document.getElementById('timer-task-select');
const timerCustomInput = document.getElementById('timer-custom-minutes');
const timerCustomSetBtn = document.getElementById('timer-custom-set');
const timerStartBtn = document.getElementById('timer-start-btn');
const timerResetBtn = document.getElementById('timer-reset-btn');
const timerSessionsEl = document.getElementById('timer-sessions-count');
const timerModeBtns = Array.from(document.querySelectorAll('.org-timer-mode-btn'));

let timerMode = 'focus';
let timerModeLabel = 'Focus';
let timerTotalMs = 25 * 60 * 1000;
let timerRemainingMs = timerTotalMs;
let timerState = 'idle'; // idle | running | paused | done
let timerEndAt = 0;
let timerIntervalId = null;
let timerAudioCtx = null;

function getTimerTodayKey() {
  return typeof getOffsetDateIso === 'function'
    ? getOffsetDateIso(0)
    : new Date().toISOString().slice(0, 10);
}

function loadTodaySessions() {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return 0;
    const data = JSON.parse(raw);
    if (data && data.date === getTimerTodayKey() && Number.isFinite(data.count) && data.count >= 0) {
      return Math.floor(data.count);
    }
  } catch (err) {
    // Ignore storage read errors
  }
  return 0;
}

function saveTodaySessions(count) {
  try {
    localStorage.setItem(
      TIMER_STORAGE_KEY,
      JSON.stringify({ date: getTimerTodayKey(), count: count })
    );
  } catch (err) {
    // Ignore storage write errors
  }
}

function renderTimerSessions() {
  if (!timerSessionsEl) return;
  const count = loadTodaySessions();
  timerSessionsEl.textContent = `${count} ${count === 1 ? 'session' : 'sessions'}`;
}

function formatTimerDuration(totalMins) {
  const mins = Math.max(0, Math.round(totalMins));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${String(remMins).padStart(2, '0')}m` : `${hrs}h`;
}

function formatTimerMs(ms, includeSeconds = true) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    if (!includeSeconds) {
      return mins > 0 ? `${hrs}h ${String(mins).padStart(2, '0')}m` : `${hrs}h`;
    }
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function syncTimerTaskOptions() {
  if (!timerTaskSelect || typeof tasks === 'undefined' || !Array.isArray(tasks)) return;
  const prevValue = timerTaskSelect.value;
  timerTaskSelect.innerHTML = '';

  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = 'General study session';
  timerTaskSelect.appendChild(defaultOpt);

  tasks
    .filter((t) => t && !t.completed && !t.done && typeof t.title === 'string')
    .forEach((t) => {
      const opt = document.createElement('option');
      opt.value = String(t.id);
      const subj = typeof t.subject === 'string' && t.subject.trim() ? `${t.subject.trim()} - ` : '';
      opt.textContent = `${subj}${t.title.trim()}`;
      timerTaskSelect.appendChild(opt);
    });

  const stillExists = Array.from(timerTaskSelect.options).some((opt) => opt.value === prevValue);
  timerTaskSelect.value = stillExists ? prevValue : '';
}

function unlockTimerAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!timerAudioCtx) timerAudioCtx = new AudioCtx();
    if (timerAudioCtx.state === 'suspended') timerAudioCtx.resume().catch(() => {});
  } catch (err) {
    // Ignore audio init errors
  }
}

function playTimerChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!timerAudioCtx) timerAudioCtx = new AudioCtx();
    if (timerAudioCtx.state === 'suspended') timerAudioCtx.resume().catch(() => {});

    const now = timerAudioCtx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = timerAudioCtx.createOscillator();
      const gain = timerAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(timerAudioCtx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.5);
    });
  } catch (err) {
    // Ignore audio playback errors
  }
}

function updateTimerUI() {
  const isLong = Math.ceil(timerRemainingMs / 1000) >= 3600;
  const formatted = formatTimerMs(timerRemainingMs, timerState !== 'idle');
  if (timerDisplayEl) {
    timerDisplayEl.textContent = formatted;
    timerDisplayEl.classList.toggle('is-long', isLong && timerState !== 'idle');
  }

  const progress = timerTotalMs > 0
    ? Math.min(100, Math.max(0, ((timerTotalMs - timerRemainingMs) / timerTotalMs) * 100))
    : 0;
  if (timerFillEl) timerFillEl.style.width = `${progress.toFixed(2)}%`;

  if (timerStatusEl) {
    const statusMap = {
      idle: 'Ready',
      running: `${timerModeLabel} running`,
      paused: 'Paused',
      done: 'Completed!'
    };
    timerStatusEl.textContent = statusMap[timerState] || 'Ready';
  }

  if (timerStartBtn) {
    if (timerState === 'running') {
      timerStartBtn.textContent = 'Pause';
    } else if (timerState === 'paused') {
      timerStartBtn.textContent = 'Resume';
    } else {
      timerStartBtn.textContent = 'Start';
    }
  }

  if (timerBtn && timerBtnLabel) {
    const active = timerState === 'running' || timerState === 'paused';
    timerBtn.classList.toggle('is-running', timerState === 'running');
    timerBtn.classList.toggle('is-paused', timerState === 'paused');
    timerBtnLabel.hidden = !active;
    if (active) timerBtnLabel.textContent = formatted;
  }

  if (timerState === 'running') {
    document.title = `${formatted} - ${timerModeLabel} | StudyFlow`;
  } else if (timerState === 'paused') {
    document.title = `Paused ${formatted} | StudyFlow`;
  } else {
    document.title = BASE_DOC_TITLE;
  }
}

function clearTimerLoop() {
  if (timerIntervalId !== null) {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
  }
}

function handleTimerComplete() {
  clearTimerLoop();
  timerRemainingMs = 0;
  timerState = 'done';
  updateTimerUI();
  playTimerChime();

  const selectedOpt = timerTaskSelect && timerTaskSelect.value
    ? timerTaskSelect.options[timerTaskSelect.selectedIndex]
    : null;
  const taskSuffix = selectedOpt && selectedOpt.value ? ` (${selectedOpt.textContent})` : '';

  if (timerMode === 'focus' || timerMode === 'custom') {
    const nextCount = loadTodaySessions() + 1;
    saveTodaySessions(nextCount);
    renderTimerSessions();
    if (typeof recordCompletedFocusSession === 'function') {
      const sessionMins = Math.max(1, Math.round(timerTotalMs / 60000));
      const sessionLabel = selectedOpt && selectedOpt.value ? selectedOpt.textContent : 'General study session';
      recordCompletedFocusSession(sessionMins, sessionLabel, timerMode);
    }
    if (typeof showToast === 'function') {
      showToast(`Focus session complete${taskSuffix}! Take a short break.`, {
        type: 'success',
        duration: 5000
      });
    }
  } else {
    if (typeof showToast === 'function') {
      showToast(`${timerModeLabel} finished! Ready to study?`, {
        type: 'info',
        duration: 4500
      });
    }
  }
}

function startTimer() {
  unlockTimerAudio();
  if (timerState === 'done' || timerRemainingMs <= 0) {
    timerRemainingMs = timerTotalMs;
  }
  timerState = 'running';
  timerEndAt = Date.now() + timerRemainingMs;
  clearTimerLoop();
  timerIntervalId = setInterval(() => {
    timerRemainingMs = Math.max(0, timerEndAt - Date.now());
    if (timerRemainingMs <= 0) {
      handleTimerComplete();
      return;
    }
    updateTimerUI();
  }, 250);
  updateTimerUI();
}

function pauseTimer() {
  if (timerState !== 'running') return;
  timerRemainingMs = Math.max(0, timerEndAt - Date.now());
  clearTimerLoop();
  timerState = 'paused';
  updateTimerUI();
}

function resetTimer() {
  clearTimerLoop();
  timerRemainingMs = timerTotalMs;
  timerState = 'idle';
  updateTimerUI();
}

function setTimerMode(mode, minutes, label) {
  clearTimerLoop();
  timerMode = mode;
  timerModeLabel = label;
  timerTotalMs = minutes * 60 * 1000;
  timerRemainingMs = timerTotalMs;
  timerState = 'idle';
  timerModeBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  updateTimerUI();
}

function closeTimerPanel(returnFocus = false) {
  if (!timerBtn || !timerPanel || timerPanel.hidden) return;
  timerPanel.hidden = true;
  timerBtn.setAttribute('aria-expanded', 'false');
  if (returnFocus) timerBtn.focus();
}

function openTimerPanel(focusFirst = false) {
  if (!timerBtn || !timerPanel) return;
  if (typeof closeSettingsMenu === 'function') closeSettingsMenu(false);
  syncTimerTaskOptions();
  renderTimerSessions();
  timerPanel.hidden = false;
  timerBtn.setAttribute('aria-expanded', 'true');
  if (focusFirst && timerStartBtn) timerStartBtn.focus();
}

if (timerBtn && timerPanel) {
  timerBtn.addEventListener('click', (e) => {
    if (timerPanel.hidden) {
      openTimerPanel(e.detail === 0);
    } else {
      closeTimerPanel(false);
    }
  });

  if (typeof settingsBtn !== 'undefined' && settingsBtn) {
    settingsBtn.addEventListener('click', () => closeTimerPanel(false));
  }

  document.addEventListener('click', (e) => {
    if (!timerPanel.hidden && timerWrap && !timerWrap.contains(e.target)) {
      closeTimerPanel(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    const modalOpen = typeof confirmModal !== 'undefined' && confirmModal && !confirmModal.hidden;
    if (e.key === 'Escape' && !timerPanel.hidden && !modalOpen) {
      e.preventDefault();
      closeTimerPanel(true);
    }
  });

  timerModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode || 'focus';
      const preset = TIMER_PRESETS[mode] || TIMER_PRESETS.focus;
      const mins = Number(btn.dataset.minutes) || preset.minutes;
      setTimerMode(mode, mins, preset.label);
    });
  });

  if (timerCustomSetBtn && timerCustomInput) {
    const applyCustomMinutes = () => {
      const value = Math.round(Number(timerCustomInput.value));
      if (!Number.isFinite(value) || value < 1 || value > 180) {
        if (typeof showToast === 'function') {
          showToast('Enter custom minutes between 1 and 180.', { type: 'error', duration: 2500 });
        }
        timerCustomInput.focus();
        return;
      }
      timerCustomInput.value = String(value);
      setTimerMode('custom', value, 'Custom Focus');
      if (typeof showToast === 'function') {
        showToast(`Timer set to ${formatTimerDuration(value)}.`, { type: 'info', duration: 2000 });
      }
    };
    timerCustomSetBtn.addEventListener('click', applyCustomMinutes);
    timerCustomInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyCustomMinutes();
      }
    });
  }

  if (timerStartBtn) {
    timerStartBtn.addEventListener('click', () => {
      if (timerState === 'running') {
        pauseTimer();
      } else {
        startTimer();
      }
    });
  }

  if (timerResetBtn) {
    timerResetBtn.addEventListener('click', resetTimer);
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && timerState === 'running') {
      timerRemainingMs = Math.max(0, timerEndAt - Date.now());
      if (timerRemainingMs <= 0) {
        handleTimerComplete();
      } else {
        updateTimerUI();
      }
    }
  });

  syncTimerTaskOptions();
  renderTimerSessions();
  updateTimerUI();
}

// 11. Dedicated Stats Page Routing & 7-Day Focus Analytics
const STATS_STORAGE_KEY = 'studyflow_stats_v1';
const DEFAULT_DAILY_GOAL = 4;
const MAX_RECENT_SESSIONS = 30;

const tabDashboardBtn = document.getElementById('tab-dashboard');
const tabStatsBtn = document.getElementById('tab-stats');
const viewDashboardEl = document.getElementById('view-dashboard');
const viewStatsEl = document.getElementById('view-stats');
const statsBackBtn = document.getElementById('stats-back-btn');

const statsTodayValEl = document.getElementById('stats-today-value');
const statsTodayMetaEl = document.getElementById('stats-today-meta');
const statsGoalValEl = document.getElementById('stats-goal-value');
const statsGoalFillEl = document.getElementById('stats-goal-fill');
const statsGoalMetaEl = document.getElementById('stats-goal-meta');
const goalDecBtn = document.getElementById('goal-dec-btn');
const goalIncBtn = document.getElementById('goal-inc-btn');
const statsStreakValEl = document.getElementById('stats-streak-value');
const statsStreakMetaEl = document.getElementById('stats-streak-meta');
const statsWeekValEl = document.getElementById('stats-week-value');
const statsWeekMetaEl = document.getElementById('stats-week-meta');
const statsBarChartEl = document.getElementById('stats-bar-chart');
const statsChartHintEl = document.getElementById('stats-chart-hint');
const statsSubjectBreakdownEl = document.getElementById('stats-subject-breakdown');
const statsSubjectHintEl = document.getElementById('stats-subject-hint');
const statsSessionListEl = document.getElementById('stats-session-list');
const statsSessionsHintEl = document.getElementById('stats-sessions-hint');

function getStatsDateKey(offsetDays = 0) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getStatsDayLabel(offsetDays) {
  if (offsetDays === 0) return 'Today';
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString('en-US', { weekday: 'short' });
}

function formatChartMinutes(mins) {
  const total = Math.max(0, Math.round(mins));
  if (total === 0) return '0m';
  if (total < 60) return `${total}m`;
  const hrs = Math.floor(total / 60);
  const rem = total % 60;
  return rem > 0 ? `${hrs}h${rem}m` : `${hrs}h`;
}

function formatStatsMinutes(mins) {
  const total = Math.max(0, Math.round(mins));
  if (typeof formatTimerDuration === 'function') {
    return formatTimerDuration(total);
  }
  if (total < 60) return `${total} min`;
  const hrs = Math.floor(total / 60);
  const rem = total % 60;
  return rem > 0 ? `${hrs}h ${String(rem).padStart(2, '0')}m` : `${hrs}h`;
}

function loadStatsStore() {
  const fallback = { dailyGoal: DEFAULT_DAILY_GOAL, days: {}, recent: [] };
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const dailyGoal = Number.isFinite(parsed.dailyGoal)
      ? Math.min(16, Math.max(1, Math.round(parsed.dailyGoal)))
      : DEFAULT_DAILY_GOAL;
    const days = parsed.days && typeof parsed.days === 'object' ? parsed.days : {};
    const recent = Array.isArray(parsed.recent) ? parsed.recent : [];
    return { dailyGoal, days, recent };
  } catch (err) {
    return fallback;
  }
}

function saveStatsStore(store) {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(store));
  } catch (err) {
    // Ignore storage write errors
  }
}

function getDayStats(store, dateKey) {
  const entry = store.days && store.days[dateKey];
  const sessions = entry && Number.isFinite(entry.sessions) && entry.sessions > 0
    ? Math.floor(entry.sessions)
    : 0;
  const minutes = entry && Number.isFinite(entry.minutes) && entry.minutes > 0
    ? Math.round(entry.minutes)
    : 0;
  return { sessions, minutes };
}

function syncLegacyTodayCount(store) {
  const todayKey = getStatsDateKey(0);
  const existing = getDayStats(store, todayKey);
  if (typeof loadTodaySessions !== 'function') return existing;
  const legacyCount = loadTodaySessions();
  if (legacyCount > existing.sessions) {
    return { sessions: legacyCount, minutes: existing.minutes };
  }
  return existing;
}

function recordCompletedFocusSession(minutes, label, mode) {
  const store = loadStatsStore();
  const todayKey = getStatsDateKey(0);
  const current = getDayStats(store, todayKey);
  const safeMins = Math.max(1, Math.round(Number(minutes) || 25));

  store.days[todayKey] = {
    sessions: current.sessions + 1,
    minutes: current.minutes + safeMins
  };

  store.recent.unshift({
    id: Date.now(),
    date: todayKey,
    timestamp: Date.now(),
    minutes: safeMins,
    label: typeof label === 'string' && label.trim() ? label.trim() : 'General study session',
    mode: mode === 'custom' ? 'Custom Focus' : 'Focus'
  });

  if (store.recent.length > MAX_RECENT_SESSIONS) {
    store.recent = store.recent.slice(0, MAX_RECENT_SESSIONS);
  }

  saveStatsStore(store);
  renderStatsPage();
}

function calculateStreak(store) {
  const today = syncLegacyTodayCount(store);
  let streak = 0;
  const startOffset = today.sessions > 0 ? 0 : -1;

  for (let i = startOffset; i >= -365; i--) {
    const key = getStatsDateKey(i);
    const day = i === 0 ? today : getDayStats(store, key);
    if (day.sessions > 0) {
      streak++;
    } else {
      break;
    }
  }
  return { streak, studiedToday: today.sessions > 0 };
}

function renderStatsBarChart(store, daysData) {
  if (!statsBarChartEl) return;
  statsBarChartEl.innerHTML = '';

  const maxMinutes = Math.max(60, ...daysData.map((d) => d.minutes));
  const goalSessions = store.dailyGoal;

  daysData.forEach((day) => {
    const col = document.createElement('div');
    col.className = 'org-bar-col';
    if (day.isToday) col.classList.add('is-today');
    if (day.sessions >= goalSessions && goalSessions > 0) col.classList.add('is-goal-met');
    col.title = `${day.label} (${day.key}): ${formatStatsMinutes(day.minutes)}, ${day.sessions} ${day.sessions === 1 ? 'session' : 'sessions'}`;

    const val = document.createElement('span');
    val.className = 'org-bar-value';
    val.textContent = formatChartMinutes(day.minutes);

    const track = document.createElement('div');
    track.className = 'org-bar-track';

    const fill = document.createElement('div');
    fill.className = 'org-bar-fill';
    const pct = day.minutes > 0 ? Math.max(6, Math.round((day.minutes / maxMinutes) * 100)) : 0;
    fill.style.height = `${pct}%`;

    track.appendChild(fill);

    const label = document.createElement('span');
    label.className = 'org-bar-label';
    label.textContent = day.label;

    col.appendChild(val);
    col.appendChild(track);
    col.appendChild(label);
    statsBarChartEl.appendChild(col);
  });

  if (statsChartHintEl) {
    statsChartHintEl.textContent = `Goal: ${goalSessions} ${goalSessions === 1 ? 'session' : 'sessions'}/day`;
  }
}

function renderSubjectBreakdown() {
  if (!statsSubjectBreakdownEl) return;
  statsSubjectBreakdownEl.innerHTML = '';

  const subjList = typeof subjects !== 'undefined' && Array.isArray(subjects) ? subjects : [];
  const taskList = typeof tasks !== 'undefined' && Array.isArray(tasks) ? tasks : [];

  if (statsSubjectHintEl) {
    statsSubjectHintEl.textContent = `${subjList.length} ${subjList.length === 1 ? 'subject' : 'subjects'}`;
  }

  if (subjList.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'org-stats-empty';
    empty.textContent = 'Add subjects on the Dashboard to see progress breakdown here.';
    statsSubjectBreakdownEl.appendChild(empty);
    return;
  }

  subjList.forEach((subj) => {
    const subjName = String(subj.name || '').trim();
    const normName = subjName.toLowerCase();
    const matched = taskList.filter(
      (t) => t && String(t.subject || '').trim().toLowerCase() === normName
    );
    const doneCount = matched.filter((t) => Boolean(t.done || t.completed)).length;
    const totalCount = matched.length;
    const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

    const row = document.createElement('div');
    row.className = 'org-subj-row';

    const top = document.createElement('div');
    top.className = 'org-subj-row-top';

    const nameEl = document.createElement('span');
    nameEl.className = 'org-subj-row-name';
    nameEl.textContent = subjName;

    const pctEl = document.createElement('span');
    pctEl.className = 'org-subj-row-pct';
    pctEl.textContent = `${pct}%`;

    top.appendChild(nameEl);
    top.appendChild(pctEl);

    const track = document.createElement('div');
    track.className = 'org-kpi-track';
    const fill = document.createElement('div');
    fill.className = 'org-kpi-fill';
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    const meta = document.createElement('div');
    meta.className = 'org-subj-row-meta';
    meta.textContent = totalCount === 0
      ? 'No tasks added yet'
      : `${doneCount} of ${totalCount} ${totalCount === 1 ? 'task' : 'tasks'} completed`;

    row.appendChild(top);
    row.appendChild(track);
    row.appendChild(meta);
    statsSubjectBreakdownEl.appendChild(row);
  });
}

function renderRecentSessions(store) {
  if (!statsSessionListEl) return;
  statsSessionListEl.innerHTML = '';

  const recent = Array.isArray(store.recent) ? store.recent.slice(0, 8) : [];
  if (statsSessionsHintEl) {
    statsSessionsHintEl.textContent = recent.length > 0 ? `Latest ${recent.length}` : 'No history yet';
  }

  if (recent.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'org-stats-empty';
    empty.textContent = 'No focus sessions recorded yet. Start the Focus Timer from the header to track your study history.';
    statsSessionListEl.appendChild(empty);
    return;
  }

  const todayKey = getStatsDateKey(0);
  const yesterdayKey = getStatsDateKey(-1);

  recent.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'org-session-item';

    const main = document.createElement('div');
    main.className = 'org-session-main';

    const title = document.createElement('span');
    title.className = 'org-session-title';
    title.textContent = item.label || 'General study session';

    const time = document.createElement('span');
    time.className = 'org-session-time';
    const dt = new Date(item.timestamp || Date.now());
    const dayPrefix = item.date === todayKey
      ? 'Today'
      : item.date === yesterdayKey
        ? 'Yesterday'
        : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const clockText = dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    time.textContent = `${item.mode || 'Focus'} - ${dayPrefix}, ${clockText}`;

    main.appendChild(title);
    main.appendChild(time);

    const badge = document.createElement('span');
    badge.className = 'org-session-badge';
    badge.textContent = formatStatsMinutes(item.minutes || 0);

    row.appendChild(main);
    row.appendChild(badge);
    statsSessionListEl.appendChild(row);
  });
}

function renderStatsPage() {
  if (!viewStatsEl) return;
  const store = loadStatsStore();
  const today = syncLegacyTodayCount(store);

  if (statsTodayValEl) {
    statsTodayValEl.textContent = formatStatsMinutes(today.minutes);
  }
  if (statsTodayMetaEl) {
    statsTodayMetaEl.textContent = `${today.sessions} ${today.sessions === 1 ? 'session' : 'sessions'} completed`;
  }

  const goal = store.dailyGoal;
  const goalPct = Math.min(100, Math.round((today.sessions / goal) * 100));
  if (statsGoalValEl) {
    statsGoalValEl.textContent = `${today.sessions} / ${goal}`;
  }
  if (statsGoalFillEl) {
    statsGoalFillEl.style.width = `${goalPct}%`;
  }
  if (statsGoalMetaEl) {
    const rem = Math.max(0, goal - today.sessions);
    statsGoalMetaEl.textContent = rem === 0
      ? 'Daily goal reached!'
      : `${rem} ${rem === 1 ? 'session' : 'sessions'} remaining`;
  }

  const streakInfo = calculateStreak(store);
  if (statsStreakValEl) {
    statsStreakValEl.textContent = `${streakInfo.streak} ${streakInfo.streak === 1 ? 'day' : 'days'}`;
  }
  if (statsStreakMetaEl) {
    if (streakInfo.studiedToday) {
      statsStreakMetaEl.textContent = 'Active today - keep it up!';
    } else if (streakInfo.streak > 0) {
      statsStreakMetaEl.textContent = 'Study today to keep it going';
    } else {
      statsStreakMetaEl.textContent = 'Complete a focus session today';
    }
  }

  const last7Days = [];
  let weekMinutes = 0;
  let weekSessions = 0;
  for (let i = -6; i <= 0; i++) {
    const key = getStatsDateKey(i);
    const entry = i === 0 ? today : getDayStats(store, key);
    weekMinutes += entry.minutes;
    weekSessions += entry.sessions;
    last7Days.push({
      key,
      label: getStatsDayLabel(i),
      minutes: entry.minutes,
      sessions: entry.sessions,
      isToday: i === 0
    });
  }

  if (statsWeekValEl) {
    statsWeekValEl.textContent = formatStatsMinutes(weekMinutes);
  }
  if (statsWeekMetaEl) {
    statsWeekMetaEl.textContent = `${weekSessions} ${weekSessions === 1 ? 'session' : 'sessions'} total`;
  }

  renderStatsBarChart(store, last7Days);
  renderSubjectBreakdown();
  renderRecentSessions(store);
}

function adjustDailyGoal(delta) {
  const store = loadStatsStore();
  const next = Math.min(16, Math.max(1, store.dailyGoal + delta));
  if (next === store.dailyGoal) return;
  store.dailyGoal = next;
  saveStatsStore(store);
  renderStatsPage();
  if (typeof showToast === 'function') {
    showToast(`Daily goal set to ${next} ${next === 1 ? 'session' : 'sessions'}.`, {
      type: 'info',
      duration: 2000
    });
  }
}

function switchView(viewName, updateHash = true) {
  const target = viewName === 'stats' ? 'stats' : (viewName === 'plan' ? 'plan' : 'dashboard');
  const dashEl = document.getElementById('view-dashboard');
  const statsEl = document.getElementById('view-stats');
  const planEl = document.getElementById('view-plan');
  const dashTab = document.getElementById('tab-dashboard');
  const statsTab = document.getElementById('tab-stats');
  const planTab = document.getElementById('tab-plan');
  if (!dashEl || !statsEl) return;

  dashEl.hidden = target !== 'dashboard';
  statsEl.hidden = target !== 'stats';
  if (planEl) planEl.hidden = target !== 'plan';

  const tabPairs = [
    [dashTab, target === 'dashboard'],
    [statsTab, target === 'stats'],
    [planTab, target === 'plan']
  ];
  tabPairs.forEach(([btn, active]) => {
    if (!btn) return;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  if (typeof closeSettingsMenu === 'function') closeSettingsMenu(false);
  if (typeof closeTimerPanel === 'function') closeTimerPanel(false);

  if (target === 'stats' && typeof renderStatsPage === 'function') {
    renderStatsPage();
  }
  if (target === 'plan' && window.__studyflowPlanReady && typeof renderPlanPage === 'function') {
    renderPlanPage();
  }

  if (updateHash) {
    const desiredHash = target === 'stats' ? '#stats' : (target === 'plan' ? '#plan' : '#dashboard');
    if (window.location.hash !== desiredHash) {
      window.location.hash = desiredHash;
    }
  }
  window.scrollTo({ top: 0, behavior: 'auto' });
}

if (tabDashboardBtn) {
  tabDashboardBtn.addEventListener('click', () => switchView('dashboard'));
}
if (tabStatsBtn) {
  tabStatsBtn.addEventListener('click', () => switchView('stats'));
}
if (statsBackBtn) {
  statsBackBtn.addEventListener('click', () => switchView('dashboard'));
}
if (goalDecBtn) {
  goalDecBtn.addEventListener('click', () => adjustDailyGoal(-1));
}
if (goalIncBtn) {
  goalIncBtn.addEventListener('click', () => adjustDailyGoal(1));
}

window.addEventListener('hashchange', () => {
  switchView((window.location.hash === '#stats' ? 'stats' : (window.location.hash === '#plan' ? 'plan' : 'dashboard')), false);
});

switchView((window.location.hash === '#stats' ? 'stats' : (window.location.hash === '#plan' ? 'plan' : 'dashboard')), false);

// 12. Dashboard-Synced 7-Day Study Plan Page (#plan)
const PLAN_META_KEY = 'studyflow_plan_meta_v1';

const tabPlanBtn = document.getElementById('tab-plan');
const planBackBtn = document.getElementById('plan-back-btn');
const planResetBtn = document.getElementById('plan-reset-btn');
const planSubtitleEl = document.getElementById('plan-subtitle');
const planPrevWeekBtn = document.getElementById('plan-prev-week-btn');
const planNextWeekBtn = document.getElementById('plan-next-week-btn');
const planWeekStartInput = document.getElementById('plan-week-start-input');
const planWeekRangeEl = document.getElementById('plan-week-range');
const planKpiTasksEl = document.getElementById('plan-kpi-tasks');
const planKpiTasksFillEl = document.getElementById('plan-kpi-tasks-fill');
const planKpiTasksMetaEl = document.getElementById('plan-kpi-tasks-meta');
const planKpiPendingEl = document.getElementById('plan-kpi-pending');
const planKpiPendingMetaEl = document.getElementById('plan-kpi-pending-meta');
const planKpiDaysEl = document.getElementById('plan-kpi-days');
const planKpiDaysMetaEl = document.getElementById('plan-kpi-days-meta');
const planDaysGridEl = document.getElementById('plan-days-grid');

let planResetTimerId = null;

function isValidPlanIso(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const p = str.split('-').map(Number);
  const dt = new Date(p[0], p[1] - 1, p[2], 12, 0, 0);
  return dt.getFullYear() === p[0] && dt.getMonth() === p[1] - 1 && dt.getDate() === p[2];
}

function parsePlanIso(str) {
  const safe = isValidPlanIso(str) ? str : getPlanTodayKey();
  const p = safe.split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2], 12, 0, 0);
}

function formatPlanIso(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getPlanTodayKey() {
  return typeof getStatsDateKey === 'function' ? getStatsDateKey(0) : formatPlanIso(new Date());
}

function getCurrentPlanWeekStart() {
  const today = parsePlanIso(getPlanTodayKey());
  today.setDate(today.getDate() - today.getDay());
  return formatPlanIso(today);
}

function shiftPlanIso(str, deltaDays) {
  const dt = parsePlanIso(str);
  dt.setDate(dt.getDate() + deltaDays);
  return formatPlanIso(dt);
}

function formatWeekRangeLabel(weekStartIso) {
  const s = parsePlanIso(weekStartIso);
  const e = parsePlanIso(shiftPlanIso(weekStartIso, 6));
  const st = s.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const et = e.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  return s.getFullYear() !== e.getFullYear() ? `${st}, ${s.getFullYear()} - ${et}` : `${st} - ${et}`;
}

function buildPlanWeekDates(weekStartIso) {
  const base = isValidPlanIso(weekStartIso) ? weekStartIso : getCurrentPlanWeekStart();
  return Array.from({ length: 7 }, (_, i) => {
    const isoDate = shiftPlanIso(base, i);
    const dateLabel = parsePlanIso(isoDate).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return { id: `day${i + 1}`, dayLabel: `Day ${i + 1}`, isoDate, dateLabel };
  });
}

function loadPlanMeta() {
  const fallback = { weekStart: getCurrentPlanWeekStart() };
  try {
    const parsed = JSON.parse(localStorage.getItem(PLAN_META_KEY) || 'null');
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      weekStart: isValidPlanIso(parsed.weekStart) ? parsed.weekStart : fallback.weekStart
    };
  } catch (err) {
    return fallback;
  }
}

function savePlanMeta(meta) {
  try {
    localStorage.setItem(PLAN_META_KEY, JSON.stringify({ weekStart: meta.weekStart }));
  } catch (err) {}
}

function syncDashboardViewsAfterPlanChange() {
  if (typeof saveData === 'function') saveData();
  if (typeof renderAll === 'function') renderAll();
  if (typeof syncTimerTaskOptions === 'function') syncTimerTaskOptions();
}

function getTasksForIsoDate(isoDate) {
  if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return [];
  return tasks.filter((t) => t && t.dueDate === isoDate);
}

function countUndatedPendingTasks() {
  if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return 0;
  return tasks.filter((t) => t && !t.done && !t.dueDate).length;
}

function updatePlanKpis(daySummaries) {
  let totalTasks = 0;
  let doneTasks = 0;
  let completeDays = 0;

  daySummaries.forEach((d) => {
    totalTasks += d.totalCount;
    doneTasks += d.doneCount;
    if (d.totalCount > 0 && d.doneCount === d.totalCount) completeDays++;
  });

  const pendingTasks = Math.max(0, totalTasks - doneTasks);
  const pct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const undatedPending = countUndatedPendingTasks();

  if (planKpiTasksEl) planKpiTasksEl.textContent = `${doneTasks} / ${totalTasks}`;
  if (planKpiTasksFillEl) planKpiTasksFillEl.style.width = `${pct}%`;
  if (planKpiTasksMetaEl) {
    planKpiTasksMetaEl.textContent = totalTasks > 0
      ? `${pct}% complete across 7 days`
      : 'Add tasks with a due date';
  }

  if (planKpiPendingEl) planKpiPendingEl.textContent = String(pendingTasks);
  if (planKpiPendingMetaEl) {
    planKpiPendingMetaEl.textContent = undatedPending > 0
      ? `${undatedPending} pending ${undatedPending === 1 ? 'task has' : 'tasks have'} no due date`
      : 'Synced from dashboard across 7 days';
  }

  if (planKpiDaysEl) planKpiDaysEl.textContent = `${completeDays} / 7`;
  if (planKpiDaysMetaEl) {
    planKpiDaysMetaEl.textContent = completeDays === 7
      ? 'Full week completed!'
      : 'All tasks ticked for day';
  }
}

function renderPlanPage(focusAddIso = '') {
  if (!planDaysGridEl) return;

  const meta = loadPlanMeta();
  const weekDates = buildPlanWeekDates(meta.weekStart);
  const todayKey = getPlanTodayKey();
  const rangeLabel = formatWeekRangeLabel(meta.weekStart);

  if (planSubtitleEl) {
    planSubtitleEl.textContent = `${rangeLabel}. Tasks automatically linked from your Dashboard by date.`;
  }
  if (planWeekStartInput) planWeekStartInput.value = meta.weekStart;
  if (planWeekRangeEl) planWeekRangeEl.textContent = rangeLabel;

  const daySummaries = weekDates.map((d) => {
    const dayTasks = getTasksForIsoDate(d.isoDate);
    const doneCount = dayTasks.filter((t) => Boolean(t.done)).length;
    return {
      ...d,
      tasks: dayTasks,
      totalCount: dayTasks.length,
      doneCount
    };
  });

  updatePlanKpis(daySummaries);
  planDaysGridEl.innerHTML = '';

  daySummaries.forEach((day, idx) => {
    const cardPct = day.totalCount > 0 ? Math.round((day.doneCount / day.totalCount) * 100) : 0;
    const isToday = day.isoDate === todayKey;
    const isComplete = day.totalCount > 0 && day.doneCount === day.totalCount;

    const card = document.createElement('article');
    card.className = 'org-plan-card';
    if (isToday) card.classList.add('is-today');
    if (isComplete) card.classList.add('is-complete');
    if (idx === daySummaries.length - 1) card.classList.add('is-full');

    const head = document.createElement('div');
    head.className = 'org-plan-card-head';

    const metaWrap = document.createElement('div');
    metaWrap.className = 'org-plan-day-meta';

    const dayBadge = document.createElement('span');
    dayBadge.className = 'org-plan-day-badge';
    dayBadge.textContent = day.dayLabel;

    const dateEl = document.createElement('span');
    dateEl.className = 'org-plan-date';
    dateEl.textContent = day.dateLabel;
    metaWrap.append(dayBadge, dateEl);

    if (isToday) {
      const tb = document.createElement('span');
      tb.className = 'org-plan-today-badge';
      tb.textContent = 'Today';
      metaWrap.appendChild(tb);
    }
    if (isComplete) {
      const db = document.createElement('span');
      db.className = 'org-plan-done-badge';
      db.textContent = 'Done';
      metaWrap.appendChild(db);
    }

    const headCount = document.createElement('span');
    headCount.className = 'org-plan-card-count';
    headCount.textContent = `${day.doneCount}/${day.totalCount}`;
    headCount.title = `${day.doneCount} of ${day.totalCount} tasks done`;
    headCount.setAttribute('aria-label', `${day.doneCount} of ${day.totalCount} tasks done`);

    head.append(metaWrap, headCount);

    const tasksWrap = document.createElement('div');
    tasksWrap.className = 'org-plan-tasks';

    if (day.tasks.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'org-plan-empty-tasks';
      empty.textContent = 'No tasks due on this date.';
      tasksWrap.appendChild(empty);
    } else {
      day.tasks.forEach((task) => {
        const safeId = String(task.id).replace(/[^a-zA-Z0-9_-]/g, '_');
        const checkId = `plan-task-${day.isoDate}-${safeId}`;
        const subj = typeof task.subject === 'string' ? task.subject.trim() : '';
        const hasSubjTag = subj && task.title.toLowerCase().includes(`(${subj.toLowerCase()})`);
        const showSubj = subj && !hasSubjTag;

        const item = document.createElement('div');
        item.className = 'org-plan-task-item' + (task.done ? ' is-done' : '');

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.id = checkId;
        cb.className = 'org-plan-task-check';
        cb.checked = Boolean(task.done);
        cb.addEventListener('change', () => {
          const target = tasks.find((t) => String(t.id) === String(task.id));
          if (!target) return;
          target.done = cb.checked;
          target.updatedAt = new Date().toISOString();
          syncDashboardViewsAfterPlanChange();
          renderPlanPage();
        });

        const lbl = document.createElement('label');
        lbl.htmlFor = checkId;
        lbl.className = 'org-plan-task-text';
        lbl.appendChild(document.createTextNode(task.title));
        if (showSubj) {
          const subjSpan = document.createElement('span');
          subjSpan.className = 'org-plan-task-subject';
          subjSpan.textContent = ` (${subj})`;
          lbl.appendChild(subjSpan);
        }

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'org-plan-task-del';
        del.setAttribute('aria-label', `Remove task: ${showSubj ? `${task.title} (${subj})` : task.title}`);
        del.textContent = '\u00D7';
        del.addEventListener('click', () => {
          const removeIdx = tasks.findIndex((t) => String(t.id) === String(task.id));
          if (removeIdx < 0) return;
          tasks.splice(removeIdx, 1);
          syncDashboardViewsAfterPlanChange();
          renderPlanPage();
          if (typeof showToast === 'function') {
            showToast('Task removed from Dashboard & Plan.', { type: 'info', duration: 2200 });
          }
        });

        item.append(cb, lbl, del);
        tasksWrap.appendChild(item);
      });
    }

    const addRow = document.createElement('div');
    addRow.className = 'org-plan-add-row';

    const addInput = document.createElement('input');
    addInput.type = 'text';
    addInput.className = 'atom-input org-plan-add-input';
    addInput.setAttribute('data-add-input', day.isoDate);
    addInput.setAttribute('aria-label', `Add task for ${day.dateLabel}`);
    addInput.placeholder = 'Add task or topic...';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'atom-btn atom-btn-outline org-plan-add-btn';
    addBtn.textContent = '+ Add';

    const commitNewTask = () => {
      const title = addInput.value.trim();
      if (!title) { addInput.focus(); return; }
      const rawTask = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        title,
        subject: '',
        priority: 'Medium',
        done: false,
        dueDate: day.isoDate
      };
      const newTask = typeof normalizeTask === 'function'
        ? normalizeTask(rawTask)
        : { ...rawTask, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      tasks.unshift(newTask);
      syncDashboardViewsAfterPlanChange();
      renderPlanPage(day.isoDate);
    };

    addBtn.addEventListener('click', commitNewTask);
    addInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commitNewTask(); }
    });
    addRow.append(addInput, addBtn);

    const foot = document.createElement('div');
    foot.className = 'org-plan-card-foot';

    const footProgress = document.createElement('span');
    footProgress.className = 'org-plan-foot-progress';
    footProgress.textContent = `${day.doneCount} / ${day.totalCount} completed`;

    const track = document.createElement('div');
    track.className = 'org-plan-card-track';
    track.setAttribute('aria-hidden', 'true');

    const fill = document.createElement('div');
    fill.className = 'org-plan-card-fill';
    fill.style.width = `${cardPct}%`;
    track.appendChild(fill);

    foot.append(footProgress, track);

    card.append(head, tasksWrap, addRow, foot);
    planDaysGridEl.appendChild(card);
  });

  if (focusAddIso) {
    const nextInput = planDaysGridEl.querySelector(`[data-add-input="${focusAddIso}"]`);
    if (nextInput) nextInput.focus();
  }
}

function clearPlanResetConfirm() {
  if (planResetTimerId !== null) {
    clearTimeout(planResetTimerId);
    planResetTimerId = null;
  }
  if (planResetBtn) {
    planResetBtn.classList.remove('is-confirming');
    planResetBtn.textContent = 'Reset Defaults';
  }
}

if (planPrevWeekBtn) {
  planPrevWeekBtn.addEventListener('click', () => {
    const meta = loadPlanMeta();
    meta.weekStart = shiftPlanIso(meta.weekStart, -7);
    savePlanMeta(meta);
    renderPlanPage();
  });
}

if (planNextWeekBtn) {
  planNextWeekBtn.addEventListener('click', () => {
    const meta = loadPlanMeta();
    meta.weekStart = shiftPlanIso(meta.weekStart, 7);
    savePlanMeta(meta);
    renderPlanPage();
  });
}

if (planWeekStartInput) {
  planWeekStartInput.addEventListener('change', () => {
    if (!isValidPlanIso(planWeekStartInput.value)) return;
    const meta = loadPlanMeta();
    meta.weekStart = planWeekStartInput.value;
    savePlanMeta(meta);
    renderPlanPage();
  });
}

if (tabPlanBtn) {
  tabPlanBtn.addEventListener('click', () => {
    switchView('plan');
    renderPlanPage();
  });
}

if (planBackBtn) {
  planBackBtn.addEventListener('click', () => switchView('dashboard'));
}

if (planResetBtn) {
  planResetBtn.addEventListener('click', () => {
    if (!planResetBtn.classList.contains('is-confirming')) {
      planResetBtn.classList.add('is-confirming');
      planResetBtn.textContent = 'Confirm Reset?';
      planResetTimerId = setTimeout(clearPlanResetConfirm, 4000);
      return;
    }
    clearPlanResetConfirm();
    savePlanMeta({ weekStart: getCurrentPlanWeekStart() });
    renderPlanPage();
    if (typeof showToast === 'function') {
      showToast('Plan reset to current week (Dashboard tasks kept safe).', { type: 'info', duration: 2600 });
    }
  });
}

window.addEventListener('hashchange', () => {
  if (window.location.hash === '#plan') renderPlanPage();
});

window.addEventListener('storage', (e) => {
  if (e.key === TASKS_KEY || e.key === PLAN_META_KEY) {
    if (window.location.hash === '#plan') renderPlanPage();
  }
});

window.__studyflowPlanReady = true;
if (window.location.hash === '#plan') renderPlanPage();
