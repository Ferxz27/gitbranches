/**
 * Adaptive, host-themed CSS shared by both GitBranches MCP Apps
 * (Portfolio & Worktrees + Morning Rundown).
 *
 * Follows Modern Web Guidance (`dark-mode`, `tabs`, `card`):
 * - `color-scheme: light dark` on `:root` with host CSS variables (`--color-*`)
 *   and WCAG AA fallbacks in both light and dark themes.
 * - Selected tabs indicated with an explicit bottom border (`::after`) via
 *   `[aria-selected="true"]` (not color alone, compatible with Forced Colors).
 * - Container-query responsive `<article>` cards (`container-type: inline-size`).
 * - Adaptive SVG graph tokens (`--svg-*`) so both the Worktree Lane Diagram
 *   and Interactive Commit DAG are crisp and legible in light and dark hosts.
 */

export const MCP_APP_SHARED_STYLES = `
:root {
  color-scheme: light dark;
  --bg-page: var(--color-background-primary, #f8fafc);
  --bg-surface: var(--color-background-secondary, #ffffff);
  --bg-elevated: var(--color-background-tertiary, #f1f5f9);
  --text-primary: var(--color-text-primary, #0f172a);
  --text-secondary: var(--color-text-secondary, #475569);
  --text-tertiary: var(--color-text-tertiary, #64748b);
  --border-primary: var(--color-border-primary, #cbd5e1);
  --border-secondary: var(--color-border-secondary, #e2e8f0);
  --accent: var(--color-text-info, #0369a1);
  --accent-bg: var(--color-background-info, rgba(3, 105, 161, 0.12));
  --accent-border: var(--color-border-info, rgba(3, 105, 161, 0.35));
  --ok: var(--color-text-success, #047857);
  --ok-bg: var(--color-background-success, rgba(4, 120, 87, 0.12));
  --ok-border: var(--color-border-success, rgba(4, 120, 87, 0.35));
  --warn: var(--color-text-warning, #b45309);
  --warn-bg: var(--color-background-warning, rgba(180, 83, 9, 0.12));
  --warn-border: var(--color-border-warning, rgba(180, 83, 9, 0.35));
  --danger: var(--color-text-danger, #b91c1c);
  --danger-bg: var(--color-background-danger, rgba(185, 28, 28, 0.12));
  --danger-border: var(--color-border-danger, rgba(185, 28, 28, 0.35));
  --ring: var(--color-ring-primary, #0369a1);
  --font-sans: var(--font-sans, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  /* Adaptive SVG graph tokens (light defaults, WCAG AA >= 4.5:1) */
  --svg-bg: #f8fafc;
  --svg-node-ring: #ffffff;
  --svg-text-strong: #0f172a;
  --svg-text: #1e293b;
  --svg-muted: #475569;
  --svg-main: #047857;
  --svg-warn: #b45309;
  --svg-row-hover: rgba(15, 23, 42, 0.05);
  --svg-row-selected: rgba(2, 132, 199, 0.12);
  --svg-row-selected-stroke: rgba(2, 132, 199, 0.45);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg-page: var(--color-background-primary, #0b1120);
    --bg-surface: var(--color-background-secondary, #111827);
    --bg-elevated: var(--color-background-tertiary, #182234);
    --text-primary: var(--color-text-primary, #f1f5f9);
    --text-secondary: var(--color-text-secondary, #cbd5e1);
    --text-tertiary: var(--color-text-tertiary, #94a3b8);
    --border-primary: var(--color-border-primary, #2b384e);
    --border-secondary: var(--color-border-secondary, #1f2b3e);
    --accent: var(--color-text-info, #38bdf8);
    --ok: var(--color-text-success, #34d399);
    --warn: var(--color-text-warning, #fbbf24);
    --danger: var(--color-text-danger, #f87171);
    --ring: var(--color-ring-primary, #38bdf8);
    --svg-bg: #080d18;
    --svg-node-ring: #080d18;
    --svg-text-strong: #f8fafc;
    --svg-text: #e2e8f0;
    --svg-muted: #94a3b8;
    --svg-main: #34d399;
    --svg-warn: #fbbf24;
    --svg-row-hover: rgba(148, 163, 184, 0.1);
    --svg-row-selected: rgba(56, 189, 248, 0.15);
    --svg-row-selected-stroke: rgba(56, 189, 248, 0.5);
  }
}

:root[data-theme="dark"] {
  --bg-page: var(--color-background-primary, #0b1120);
  --bg-surface: var(--color-background-secondary, #111827);
  --bg-elevated: var(--color-background-tertiary, #182234);
  --text-primary: var(--color-text-primary, #f1f5f9);
  --text-secondary: var(--color-text-secondary, #cbd5e1);
  --text-tertiary: var(--color-text-tertiary, #94a3b8);
  --border-primary: var(--color-border-primary, #2b384e);
  --border-secondary: var(--color-border-secondary, #1f2b3e);
  --accent: var(--color-text-info, #38bdf8);
  --ok: var(--color-text-success, #34d399);
  --warn: var(--color-text-warning, #fbbf24);
  --danger: var(--color-text-danger, #f87171);
  --ring: var(--color-ring-primary, #38bdf8);
  --svg-bg: #080d18;
  --svg-node-ring: #080d18;
  --svg-text-strong: #f8fafc;
  --svg-text: #e2e8f0;
  --svg-muted: #94a3b8;
  --svg-main: #34d399;
  --svg-warn: #fbbf24;
  --svg-row-hover: rgba(148, 163, 184, 0.1);
  --svg-row-selected: rgba(56, 189, 248, 0.15);
  --svg-row-selected-stroke: rgba(56, 189, 248, 0.5);
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: var(--bg-page);
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}

.mono {
  font-family: var(--font-mono);
}

.app-shell {
  max-inline-size: 1240px;
  margin: 0 auto;
  padding: 12px 14px 20px;
  display: grid;
  gap: 12px;
}

/* Header */
.topbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding-block-end: 10px;
  border-block-end: 1px solid var(--border-secondary);
}

.brand-group {
  display: grid;
  gap: 2px;
  min-inline-size: 0;
}

.brand-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.brand-subtitle {
  margin: 0;
  font-size: 12px;
  color: var(--text-secondary);
}

.controls, .action-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

/* Accessible single-row scrolling tablist (Modern Web Guidance) */
.tablist {
  display: flex;
  overflow-x: auto;
  gap: 4px;
  border-block-end: 1px solid var(--border-secondary);
  scrollbar-width: none;
}

.tablist::-webkit-scrollbar {
  display: none;
}

.tablist [role="tab"] {
  position: relative;
  flex: none;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-weight: 600;
  padding: 8px 12px;
  cursor: pointer;
  white-space: nowrap;
}

.tablist [role="tab"]:hover {
  color: var(--text-primary);
}

.tablist [role="tab"][aria-selected="true"] {
  color: var(--accent);
}

.tablist [role="tab"][aria-selected="true"]::after {
  content: "";
  position: absolute;
  inset: auto 0 0;
  border-block-end: 2.5px solid var(--accent);
}

/* Buttons, Selects, Chips */
.btn {
  appearance: none;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 5px 10px;
  border-radius: 7px;
  border: 1px solid var(--border-primary);
  background: var(--bg-surface);
  color: var(--text-primary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.btn:hover:not(:disabled) {
  border-color: var(--accent);
}

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--accent-bg);
  border-color: var(--accent-border);
  color: var(--accent);
}

.select-control {
  font: inherit;
  font-size: 12px;
  padding: 5px 8px;
  border-radius: 7px;
  border: 1px solid var(--border-primary);
  background: var(--bg-surface);
  color: var(--text-primary);
  max-inline-size: 260px;
}

.chip {
  appearance: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid var(--border-primary);
  background: var(--bg-surface);
  color: var(--text-secondary);
  cursor: pointer;
}

.chip[aria-pressed="true"] {
  background: var(--accent-bg);
  border-color: var(--accent-border);
  color: var(--accent);
}

.segmented {
  display: inline-flex;
  border: 1px solid var(--border-primary);
  border-radius: 7px;
  overflow: hidden;
  background: var(--bg-elevated);
}

.segmented button {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 9px;
  cursor: pointer;
}

.segmented button[aria-pressed="true"] {
  background: var(--bg-surface);
  color: var(--accent);
  box-shadow: inset 0 -2px 0 var(--accent);
}

:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

/* Status banner */
.status-banner {
  padding: 8px 11px;
  border-radius: 8px;
  border: 1px solid var(--border-primary);
  background: var(--bg-elevated);
  color: var(--text-primary);
  font-size: 12px;
}

.status-banner[role="alert"] {
  border-color: var(--danger-border);
  background: var(--danger-bg);
  color: var(--danger);
}

/* KPI Metrics Strip */
.metrics-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
}

.metric-box {
  background: var(--bg-surface);
  border: 1px solid var(--border-secondary);
  border-radius: 9px;
  padding: 9px 11px;
  display: grid;
  gap: 2px;
}

.metric-value {
  font-size: 18px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.metric-label {
  font-size: 11px;
  color: var(--text-secondary);
}

/* Filter bar */
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.filter-group, .badge-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid var(--border-primary);
  background: var(--bg-elevated);
  color: var(--text-secondary);
}

.badge-ok { background: var(--ok-bg); border-color: var(--ok-border); color: var(--ok); }
.badge-warn, .badge-amber { background: var(--warn-bg); border-color: var(--warn-border); color: var(--warn); }
.badge-danger { background: var(--danger-bg); border-color: var(--danger-border); color: var(--danger); }
.badge-info { background: var(--accent-bg); border-color: var(--accent-border); color: var(--accent); }
.badge-neutral { background: var(--bg-elevated); border-color: var(--border-primary); color: var(--text-secondary); }

/* Cards (container-query responsive) */
.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr));
  gap: 12px;
}

.project-card, .section-card {
  container-type: inline-size;
  background: var(--bg-surface);
  border: 1px solid var(--border-primary);
  border-radius: 10px;
  padding: 12px;
  display: grid;
  gap: 10px;
  min-inline-size: 0;
}

.project-card-header, .card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  flex-wrap: wrap;
}

.project-name, .section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}

.project-meta, .item-meta {
  font-size: 11.5px;
  color: var(--text-secondary);
}

.progress-block {
  display: grid;
  gap: 4px;
}

.progress-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
}

.progress-stage {
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.progress-bar {
  inline-size: 100%;
  block-size: 7px;
  accent-color: var(--accent);
}

/* Shared SVG Worktree Topology & Interactive DAG */
.svg-tree-wrap {
  background: var(--svg-bg);
  border: 1px solid var(--border-secondary);
  border-radius: 8px;
  padding: 8px;
  overflow-x: auto;
  display: grid;
  gap: 6px;
}

.svg-tree-wrap svg {
  display: block;
  min-inline-size: 520px;
}

.extra-branches-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-block-start: 4px;
  border-block-start: 1px solid var(--border-secondary);
}

.branch-chip {
  font-size: 10.5px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid;
}

.dag-viewport {
  background: var(--svg-bg);
  border: 1px solid var(--border-secondary);
  border-radius: 8px;
  overflow: hidden;
  display: grid;
}

.dag-header-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 10px;
  font-size: 11px;
  color: var(--text-secondary);
  border-block-end: 1px solid var(--border-secondary);
  background: var(--bg-elevated);
}

.dag-scroll {
  overflow-x: auto;
  max-block-size: 320px;
  overflow-y: auto;
}

.dag-empty {
  padding: 16px;
  text-align: center;
  color: var(--text-secondary);
  font-size: 12px;
}

.dag-row-group {
  cursor: pointer;
  outline: none;
}

.dag-row-btn {
  fill: transparent;
  stroke: transparent;
}

.dag-row-group:hover .dag-row-btn,
.dag-row-group:focus-visible .dag-row-btn {
  fill: var(--svg-row-hover);
}

.dag-row-group.is-selected .dag-row-btn {
  fill: var(--svg-row-selected);
  stroke: var(--svg-row-selected-stroke);
}

.dag-inspector {
  padding: 8px 10px;
  border-block-start: 1px solid var(--border-secondary);
  background: var(--bg-elevated);
  display: grid;
  gap: 4px;
  font-size: 11.5px;
}

.dag-inspector-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.dag-inspector-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.dag-inspector-hash {
  font-weight: 700;
  color: var(--text-primary);
}

.dag-inspector-lane {
  font-size: 11px;
  color: var(--text-tertiary);
}

.dag-inspector-msg {
  font-weight: 600;
  color: var(--text-primary);
}

.dag-inspector-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-secondary);
  font-size: 11px;
}

/* Lane summary table (compact mode) */
.lane-table {
  display: grid;
  gap: 4px;
  padding: 7px 9px;
  border-radius: 7px;
  background: var(--bg-elevated);
  font-size: 11.5px;
}

.lane-row {
  display: grid;
  grid-template-columns: 92px 1fr auto;
  gap: 8px;
  align-items: center;
}

.lane-branch {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
}

.commit-line {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-block-start: 6px;
  border-block-start: 1px solid var(--border-secondary);
}

/* Worktree Inspector & Review Gate */
.worktree-card, .reviewer-card {
  border: 1px solid var(--border-secondary);
  background: var(--bg-elevated);
  border-radius: 8px;
  padding: 9px 10px;
  display: grid;
  gap: 6px;
}

.file-list, .item-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
}

.file-btn {
  inline-size: 100%;
  text-align: start;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 7px;
  border-radius: 6px;
  border: 1px solid var(--border-secondary);
  background: var(--bg-surface);
  color: var(--text-primary);
  font: inherit;
  font-size: 11.5px;
  font-family: var(--font-mono);
  cursor: pointer;
}

.file-btn:hover {
  border-color: var(--accent);
}

.diff-pre {
  margin: 0;
  padding: 10px;
  border-radius: 8px;
  border: 1px solid var(--border-secondary);
  background: var(--svg-bg);
  color: var(--svg-text);
  font-family: var(--font-mono);
  font-size: 11.5px;
  overflow-x: auto;
  max-block-size: 260px;
  white-space: pre;
}

/* Morning Rundown layout */
.rundown-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
  gap: 12px;
}

.card-full {
  grid-column: 1 / -1;
}

.next-action {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--accent-border);
  background: var(--accent-bg);
  display: grid;
  gap: 3px;
}

.next-action-label {
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--accent);
}

.item-row {
  padding: 7px 9px;
  border-radius: 7px;
  border: 1px solid var(--border-secondary);
  background: var(--bg-elevated);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.item-title {
  font-weight: 600;
  color: var(--text-primary);
}

.empty-state {
  margin: 0;
  color: var(--text-secondary);
  font-size: 12px;
}
`;
