// 1. Storage keys aur default sample data
const SUBJECTS_KEY = 'studyflow_subjects_v1';  // Subjects save karne ki key
const TASKS_KEY = 'studyflow_tasks_v1';        // Tasks save karne ki key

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

// Browser memory se saved data padhta hai (pehli baar default data dega)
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

// Current subjects aur tasks ko browser memory mein save karta hai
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
let currentFilter = 'all';                     // Active filter state ('all' | 'pending' | 'done')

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

// 3. Helper functions
function calcPercent(done, total) {
  if (total === 0) return 0;
  return Math.round((done / total) * 100);
}

function getBadgeClass(priority) {
  if (priority === 'High') return 'badge-high';
  if (priority === 'Medium') return 'badge-med';
  return 'badge-low';
}

// 4. Header stats update (saare tasks count karta hai)
function renderHeaderStats() {
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  const pending = total - done;

  statTotal.textContent = total;
  statDone.textContent = done;
  statPending.textContent = pending;
}

// 5. Add Task form ka subject dropdown subjects list se auto-sync karta hai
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

// 6. SubjectDashboard render (progress TaskBoard ke tasks se auto-calculate hota hai)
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
    deleteBtn.addEventListener('click', () => {
      if (totalCount > 0) {
        const ok = confirm(`"${subject.name}" aur iske ${totalCount} ${taskWord} delete karein?`);
        if (!ok) return;
      }
      subjects = subjects.filter((s) => s.id !== subject.id);
      tasks = tasks.filter((t) => t.subject !== subject.name);
      renderAll();
    });

    actions.appendChild(deleteBtn);
    card.append(header, track, meta, actions);
    subjectList.appendChild(card);
  });
}

// 7. TaskBoard render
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
      tasks = tasks.filter((t) => t.id !== task.id);
      renderAll();
    });

    right.append(badge, deleteBtn);
    card.append(left, right);
    taskList.appendChild(card);
  });
}

// 8. Ek master render function (har change par auto-save + UI update)
function renderAll() {
  saveData();
  renderHeaderStats();
  renderSubjectOptions();
  renderSubjects();
  renderTasks();
}

// 9. Events
addSubjectForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = subjectInput.value.trim();
  if (!name) return;

  const exists = subjects.some((s) => s.name.toLowerCase() === name.toLowerCase());
  if (exists) {
    alert('Yeh subject pehle se added hai!');
    return;
  }

  subjects.push({ id: Date.now(), name: name });
  subjectInput.value = '';
  renderAll();
  subjectSelect.value = name;
});

taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = taskInput.value.trim();
  const subject = subjectSelect.value;
  if (!title || !subject) return;

  tasks.push({
    id: Date.now(),
    title: title,
    subject: subject,
    priority: prioritySelect.value,
    done: false
  });

  taskInput.value = '';
  renderAll();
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
