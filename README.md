# StudyFlow

A clean, local-first student study planner built with HTML, CSS, and Vanilla JavaScript using Atomic Design methodology.

## Features

- **Subject Progress Tracking:** Add and delete subjects with live progress bars, completion percentages, and auto-synced header stats (`Total`, `Done`, `Pending`).
- **Task Management:** Create tasks with a subject, priority (`High`, `Medium`, `Low`), and optional due date. Toggle completion, edit tasks inline, and track deadlines with smart due-date badges (`Overdue`, `Due Today`, `Due Soon`).
- **Live Search, Filter & Sort:** Search by task title, subject, or priority (press `/` to focus), filter by status (`All`, `Pending`, `Done`) or subject, and sort dynamically.
- **Focus / Pomodoro Timer:** Header timer popover with presets (`25m`, `5m`, `15m`), custom duration (`1-180` min) with smart hour/minute formatting (e.g., `1h 10m` when idle and `1h 09m 59s` while running for durations >= 60 min), optional pending task linking, live header pill and tab-title countdown, timestamp-accurate delta tracking, Web Audio chime, and daily session count persisted in `localStorage`.
- **Light & Dark Mode:** Theme toggle with OS preference detection, persistent preference storage, and anti-flash initialization.
- **UX & Accessibility:** Custom Toast notifications with 5-second Undo, accessible Custom Confirm Modal, and `Esc` keyboard support to dismiss menus, popovers, and modals.
- **Local-First Backup (Settings Menu):** Data auto-saves in browser `localStorage` (schema v2). Validated JSON Export and Import (2 MB limit, duplicate and missing-subject cleanup, confirm prompt, and 5-second Undo) are tucked inside the header Settings gear menu to keep the dashboard uncluttered.

## Architecture

StudyFlow separates styles by Atomic Design layers with zero external build dependencies:

- `index.html` - Application markup and accessible UI structure
- `app.js` - State management, schema v2 migration, rendering, search/filter/sort, backup validation, and Focus Timer logic
- `styles/base.css` - CSS custom properties, reset, light/dark theme tokens, and global overrides
- `styles/atoms/` - Reusable base elements (buttons, inputs, badges, checkboxes)
- `styles/molecules/` - Combined UI units (such as `TaskItem.css` and subject cards)
- `styles/organisms/` - Major sections (`Header.css`, `FocusTimer.css`, `SubjectDashboard.css`, `TaskBoard.css`)
- `styles/templates/` - Page layout grid and responsive structure

## Getting Started

1. Clone this repository or download the folder.
2. Open `index.html` in any modern browser (or launch it with a local dev server like VS Code Live Server).
3. All subjects, tasks, daily focus session counts, and theme preferences persist locally in your browser via `localStorage`.

## Roadmap

- Deploy live demo on GitHub Pages
- Add Study Assistant helper widget

## Author

Nikita Durgadas Kochalkar
