export const DASHBOARD_STYLES = `
    :root {
      color-scheme: dark;
      --bg: #070b14;
      --bg-elevated: #0f1626;
      --bg-card: #131c31;
      --bg-card-hover: #18243f;
      --border: #233252;
      --border-subtle: #1a2640;
      --text: #f1f5f9;
      --text-muted: #94a3b8;
      --text-dim: #8da2be;
      --codex: #38bdf8;
      --codex-bg: rgba(56, 189, 248, 0.12);
      --codex-border: rgba(56, 189, 248, 0.38);
      --agy: #c084fc;
      --agy-bg: rgba(192, 132, 252, 0.12);
      --agy-border: rgba(192, 132, 252, 0.38);
      --main: #34d399;
      --main-bg: rgba(52, 211, 153, 0.12);
      --main-border: rgba(52, 211, 153, 0.38);
      --amber: #fbbf24;
      --amber-bg: rgba(251, 191, 36, 0.12);
      --amber-border: rgba(251, 191, 36, 0.42);
      --danger: #f87171;
      --radius: 14px;
      --shadow: 0 14px 34px -10px rgba(0, 0, 0, 0.65);
      --scrollbar-thumb: #4b6188;
      --scrollbar-track: #0b1120;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html {
      scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
    }

    body {
      background: radial-gradient(circle at 15% 0%, #111d38 0%, var(--bg) 52%);
      color: var(--text);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      line-height: 1.5;
      min-block-size: 100dvh;
      padding-block-end: 4rem;
    }

    code, pre, .mono {
      font-family: 'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace;
    }

    :where(button, a, input, select, [tabindex="0"]):focus-visible {
      outline: 2px solid var(--codex);
      outline-offset: 2px;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    .container {
      max-inline-size: 1480px;
      margin-inline: auto;
      padding: 1.35rem 1.75rem;
    }

    @media (max-width: 720px) {
      .container {
        padding: 0.9rem 0.95rem;
      }
    }

    /* Barra Superior Compacta */
    .dashboard-navbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.65rem;
      padding: 0.55rem 0.95rem;
      background: linear-gradient(135deg, rgba(15, 23, 42, 0.95) 0%, rgba(10, 16, 30, 0.98) 100%);
      border: 1px solid var(--border);
      border-radius: 14px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.35);
      margin-block-end: 1.35rem;
    }

    .nav-left, .nav-right {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
      min-inline-size: 0;
    }

    .nav-brand {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.32rem 0.7rem;
      background: rgba(56, 189, 248, 0.12);
      border: 1px solid var(--codex-border);
      border-radius: 8px;
      font-weight: 800;
      font-size: 0.85rem;
      color: #fff;
      letter-spacing: -0.01em;
    }

    .nav-brand .brand-icon { color: var(--codex); font-size: 0.95rem; }
    .nav-brand .brand-ver { font-size: 0.72rem; color: var(--codex); font-weight: 700; }

    .nav-project-summary {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.34rem 0.72rem;
      background: rgba(0, 0, 0, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 9px;
    }

    .nav-section-title {
      font-size: 0.83rem;
      font-weight: 700;
      color: var(--text);
    }

    .tab-pill-badge {
      padding: 0.12rem 0.45rem;
      border-radius: 999px;
      font-size: 0.68rem;
      font-weight: 800;
      letter-spacing: 0.02em;
    }

    /* Root Switcher Controls */
    .root-controls {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      background: rgba(15, 22, 38, 0.9);
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 0.2rem 0.45rem;
    }

    .root-select {
      background: transparent;
      color: var(--text);
      border: none;
      font-size: 0.8rem;
      font-weight: 600;
      padding: 0.22rem 0.35rem;
      max-inline-size: 210px;
      cursor: pointer;
    }

    .root-select option {
      background: var(--bg-elevated);
      color: var(--text);
    }

    .sync-badge {
      font-size: 0.75rem;
      color: var(--text-muted);
      padding: 0.32rem 0.6rem;
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid var(--border-subtle);
      border-radius: 7px;
    }

    .sync-badge strong { color: #cbd5e1; }

    .status-live {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.36rem 0.75rem;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      background: var(--main-bg);
      color: var(--main);
      border: 1px solid var(--main-border);
    }

    .pulse-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--main);
      box-shadow: 0 0 8px var(--main);
      animation: pulse 2s infinite;
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.9); }
    }

    @media (prefers-reduced-motion: reduce) {
      .pulse-dot { animation: none; }
    }

    .btn-refresh {
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.44rem 0.82rem;
      border-radius: 8px;
      font-size: 0.8rem;
      font-weight: 600;
      background: #1e293b;
      color: var(--text);
      border: 1px solid var(--border);
      transition: background-color 0.15s ease, border-color 0.15s ease;
    }

    .btn-refresh:hover {
      background: #283750;
      border-color: var(--codex);
    }

    .btn-refresh:disabled {
      opacity: 0.6;
      cursor: wait;
    }

    .btn-subtle {
      background: rgba(30, 41, 59, 0.65);
      padding: 0.3rem 0.58rem;
      font-size: 0.76rem;
    }

    /* KPI Strip */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(215px, 1fr));
      gap: 1rem;
      margin-block-end: 1.5rem;
    }

    .kpi-card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 1.05rem 1.2rem;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-inline-size: 0;
    }

    .kpi-label {
      font-size: 0.76rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
      font-weight: 600;
    }

    .kpi-value {
      font-size: 1.8rem;
      font-weight: 800;
      margin-block-start: 0.2rem;
      color: #fff;
    }

    .kpi-foot {
      font-size: 0.78rem;
      color: var(--text-dim);
      margin-block-start: 0.25rem;
    }

    /* Roadmap Overview Matrix */
    .overview-panel {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 1.2rem 1.45rem;
      margin-block-end: 1.4rem;
      box-shadow: var(--shadow);
    }

    .panel-title-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-block-end: 0.95rem;
    }

    .panel-title {
      font-size: 1.02rem;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .legend-row {
      display: flex;
      align-items: center;
      gap: 0.9rem;
      font-size: 0.79rem;
      color: var(--text-muted);
      flex-wrap: wrap;
    }

    .legend-item { display: inline-flex; align-items: center; gap: 0.36rem; }
    .legend-swatch { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }

    .roadmap-bars {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 0.85rem;
    }

    .mini-proj-bar {
      width: 100%;
      text-align: left;
      color: inherit;
      font: inherit;
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 0.72rem 0.95rem;
      cursor: pointer;
      transition: border-color 0.15s ease, transform 0.15s ease;
    }

    .mini-proj-bar:hover {
      border-color: var(--codex);
      transform: translateY(-1px);
    }

    .mini-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      font-size: 0.84rem;
      font-weight: 700;
      margin-block-end: 0.45rem;
    }

    .mini-proj-title {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      flex-shrink: 0;
      white-space: nowrap;
    }

    .mini-status {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: right;
      color: var(--text-muted);
      font-size: 0.76rem;
      font-weight: 500;
    }

    .mini-proj-icon {
      width: 18px;
      height: 18px;
      border-radius: 5px;
      object-fit: cover;
      flex-shrink: 0;
    }

    .proj-icon {
      width: 34px;
      height: 34px;
      border-radius: 9px;
      object-fit: cover;
      flex-shrink: 0;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
      border: 1px solid rgba(255, 255, 255, 0.14);
    }

    .mini-track {
      height: 8px;
      background: #090d16;
      border-radius: 999px;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.06);
    }

    .mini-fill {
      height: 100%;
      border-radius: 999px;
      transition: width 0.5s ease;
    }

    /* Filter & Global View Toolbar */
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.85rem;
      margin-block-end: 1.4rem;
    }

    .filter-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }

    .toolbar-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.6rem;
      min-inline-size: 0;
    }

    .filter-btn {
      cursor: pointer;
      padding: 0.46rem 0.9rem;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 600;
      background: var(--bg-card);
      color: var(--text-muted);
      border: 1px solid var(--border);
      transition: all 0.15s ease;
    }

    .filter-btn.active, .filter-btn:hover {
      color: #fff;
      background: #1e2d4a;
      border-color: var(--codex);
    }

    .view-segmented {
      display: inline-flex;
      align-items: center;
      background: #0a101d;
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 0.18rem;
      gap: 0.2rem;
    }

    .view-seg-btn {
      cursor: pointer;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-muted);
      font-size: 0.74rem;
      font-weight: 700;
      padding: 0.28rem 0.62rem;
      border-radius: 6px;
      transition: all 0.15s ease;
    }

    .view-seg-btn:hover { color: #fff; }
    .view-seg-btn.active {
      background: rgba(56, 189, 248, 0.18);
      border-color: var(--codex-border);
      color: #fff;
    }

    .search-input {
      background: var(--bg-card);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 0.48rem 0.9rem;
      border-radius: 9px;
      font-size: 0.84rem;
      min-inline-size: 250px;
      flex: 1 1 260px;
    }

    .search-input::placeholder { color: var(--text-dim); }

    /* Project Cards */
    .projects-list {
      display: flex;
      flex-direction: column;
      gap: 1.65rem;
    }

    .project-card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      box-shadow: var(--shadow);
      overflow: hidden;
    }

    .project-header {
      padding: 1.25rem 1.5rem;
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.025) 0%, rgba(255, 255, 255, 0) 100%);
      border-block-end: 1px solid var(--border);
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.9rem;
    }

    .proj-title-group {
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
      min-inline-size: 0;
      flex: 1 1 320px;
    }

    .proj-title-line {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.6rem;
    }

    .proj-name { font-size: 1.3rem; font-weight: 800; color: #ffffff; }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 0.32rem;
      padding: 0.2rem 0.62rem;
      border-radius: 999px;
      font-size: 0.73rem;
      font-weight: 700;
      letter-spacing: 0.02em;
    }

    .badge-codex { background: var(--codex-bg); color: var(--codex); border: 1px solid var(--codex-border); }
    .badge-agy { background: var(--agy-bg); color: var(--agy); border: 1px solid var(--agy-border); }
    .badge-main { background: var(--main-bg); color: var(--main); border: 1px solid var(--main-border); }
    .badge-amber { background: var(--amber-bg); color: var(--amber); border: 1px solid var(--amber-border); }
    .badge-neutral { background: rgba(148, 163, 184, 0.12); color: var(--text-muted); border: 1px solid rgba(148, 163, 184, 0.28); }

    .proj-meta {
      font-size: 0.81rem;
      color: var(--text-muted);
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem 1rem;
      align-items: center;
    }

    /* Progress Section */
    .progress-section {
      padding: 1.15rem 1.5rem;
      background: var(--bg-elevated);
      border-block-end: 1px solid var(--border);
    }

    .objective-box {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 1rem;
      align-items: baseline;
      margin-block-end: 0.75rem;
    }

    @media (max-width: 680px) {
      .objective-box { grid-template-columns: 1fr; }
      .pct-big { text-align: left; }
    }

    .objective-text { font-size: 0.87rem; color: #e2e8f0; }

    .deploy-target-plain {
      font-size: 0.78rem;
      color: var(--text-muted);
      margin-block-start: 0.3rem;
    }

    .deploy-sites-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.45rem;
      margin-block-start: 0.45rem;
    }

    .deploy-sites-prefix {
      font-size: 0.76rem;
      font-weight: 700;
      color: var(--text-muted);
    }

    .deploy-site-link {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      min-block-size: 26px;
      padding: 0.18rem 0.56rem;
      border-radius: 7px;
      font-size: 0.76rem;
      font-weight: 600;
      color: #e2e8f0;
      background: #0a101d;
      border: 1px solid var(--border);
      text-decoration: none;
      transition: border-color 0.15s ease, background-color 0.15s ease;
      max-inline-size: 100%;
    }

    .deploy-site-link:hover {
      border-color: var(--codex);
      background: #101b30;
      color: #ffffff;
    }

    .deploy-site-label {
      overflow-wrap: anywhere;
    }

    .deploy-site-status {
      font-size: 0.69rem;
      font-weight: 700;
      padding: 0.08rem 0.38rem;
      border-radius: 5px;
      background: rgba(148, 163, 184, 0.14);
      color: var(--text-muted);
      white-space: nowrap;
    }

    .deploy-site-link.is-ok {
      border-color: var(--main-border);
    }

    .deploy-site-link.is-ok .deploy-site-status {
      background: var(--main-bg);
      color: var(--main);
    }

    .deploy-site-link.is-protected {
      border-color: var(--codex-border);
    }

    .deploy-site-link.is-protected .deploy-site-status {
      background: var(--codex-bg);
      color: var(--codex);
    }

    .deploy-site-link.is-error {
      border-color: rgba(248, 113, 113, 0.45);
    }

    .deploy-site-link.is-error .deploy-site-status {
      background: rgba(248, 113, 113, 0.14);
      color: var(--danger);
    }

    .deploy-probe-meta {
      font-size: 0.73rem;
      color: var(--text-dim);
    }

    .objective-label {
      font-size: 0.73rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--main);
      display: block;
      margin-block-end: 0.18rem;
    }

    .pct-big { font-size: 1.6rem; font-weight: 800; color: #fff; text-align: right; }
    .pct-stage { font-size: 0.77rem; color: var(--text-muted); display: block; }

    .progress-track {
      position: relative;
      height: 14px;
      background: #080d18;
      border-radius: 999px;
      border: 1px solid var(--border);
      overflow: hidden;
      margin-block-end: 0.6rem;
    }

    .progress-fill {
      height: 100%;
      border-radius: 999px;
      transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .milestones-scale {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.35rem 0.75rem;
      font-size: 0.73rem;
      color: var(--text-dim);
      padding-inline: 0.15rem;
    }

    .milestones-scale span.reached { color: #e2e8f0; font-weight: 600; }

    /* Next Step & Coord Banners */
    .next-step-banner {
      margin: 1.15rem 1.5rem 0.5rem 1.5rem;
      padding: 0.95rem 1.2rem;
      border-radius: 12px;
      background: linear-gradient(90deg, rgba(251, 191, 36, 0.13) 0%, rgba(251, 191, 36, 0.04) 100%);
      border: 1px solid var(--amber-border);
      display: grid;
      grid-template-columns: 1fr;
      gap: 0.4rem;
    }

    .next-step-title {
      font-size: 0.76rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--amber);
      display: flex;
      align-items: center;
      gap: 0.45rem;
    }

    .next-step-body { font-size: 0.9rem; color: #fef3c7; font-weight: 500; }

    .last-exec-line {
      font-size: 0.79rem;
      color: #cbd5e1;
      padding-block-start: 0.35rem;
      border-block-start: 1px dashed rgba(251, 191, 36, 0.25);
    }

    .ecc-coord-banner {
      margin: 0.5rem 1.5rem 0.2rem 1.5rem;
      padding: 0.75rem 1.1rem;
      border-radius: 10px;
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid rgba(148, 163, 184, 0.25);
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      font-size: 0.79rem;
    }

    .ecc-coord-banner.has-warning {
      border-color: rgba(248, 113, 113, 0.45);
      background: rgba(127, 29, 29, 0.16);
    }

    .ecc-coord-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.45rem 0.85rem;
      color: #e2e8f0;
    }

    .ecc-health-warn { color: #fca5a5; font-size: 0.78rem; }

    /* Body Grid */
    .project-body-grid {
      padding: 1.2rem 1.5rem 1.5rem 1.5rem;
      display: grid;
      grid-template-columns: 1.2fr 0.8fr;
      gap: 1.25rem;
    }

    @media (max-width: 1120px) {
      .project-body-grid { grid-template-columns: 1fr; }
    }

    .subpanel {
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 12px;
      padding: 1.05rem 1.15rem;
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
      min-inline-size: 0;
    }

    .subpanel-title {
      font-size: 0.84rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #cbd5e1;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      border-block-end: 1px solid var(--border-subtle);
      padding-block-end: 0.55rem;
    }

    /* SVG Schematic + Interactive DAG Wrappers */
    .svg-tree-wrap {
      background: #060a12;
      border: 1px solid var(--border-subtle);
      border-radius: 9px;
      padding: 0.65rem;
      overflow-x: auto;
    }

    .svg-tree-wrap svg {
      display: block;
    }

    .extra-branches-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-block-start: 0.55rem;
      padding-block-start: 0.5rem;
      border-block-start: 1px dashed rgba(148, 163, 184, 0.16);
    }

    .branch-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.16rem 0.5rem;
      border-radius: 6px;
      font-size: 0.71rem;
      font-weight: 600;
      background: rgba(148, 163, 184, 0.1);
      color: #cbd5e1;
      border: 1px solid rgba(148, 163, 184, 0.22);
    }

    .branch-chip.is-codex { color: var(--codex); border-color: var(--codex-border); background: var(--codex-bg); }
    .branch-chip.is-agy { color: var(--agy); border-color: var(--agy-border); background: var(--agy-bg); }
    .branch-chip.is-main { color: var(--main); border-color: var(--main-border); background: var(--main-bg); }
    .branch-chip.is-feature { color: var(--amber); border-color: var(--amber-border); background: var(--amber-bg); }

    /* Interactive DAG Graph */
    .dag-viewport {
      background: #060a12;
      border: 1px solid var(--border-subtle);
      border-radius: 9px;
      overflow: hidden;
    }

    .dag-header-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      padding: 0.55rem 0.75rem;
      background: rgba(15, 22, 38, 0.75);
      border-block-end: 1px solid var(--border-subtle);
      font-size: 0.75rem;
      color: var(--text-muted);
    }

    .dag-scroll {
      max-block-size: 360px;
      overflow: auto;
      overscroll-behavior: contain;
      scrollbar-gutter: stable;
      scrollbar-width: thin;
      scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
    }

    .dag-row-btn {
      cursor: pointer;
      fill: transparent;
      transition: fill 0.12s ease;
    }

    .dag-row-group:hover .dag-row-btn { fill: rgba(56, 189, 248, 0.08); }
    .dag-row-group.is-selected .dag-row-btn { fill: rgba(56, 189, 248, 0.15); }
    .dag-row-group:focus-visible .dag-row-btn { stroke: var(--codex); stroke-width: 1.5; fill: rgba(56, 189, 248, 0.14); }

    .dag-inspector {
      padding: 0.7rem 0.85rem;
      background: rgba(10, 16, 29, 0.96);
      border-block-start: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      font-size: 0.78rem;
    }

    .dag-empty {
      padding: 1.25rem;
      color: var(--text-muted);
      font-size: 0.82rem;
      text-align: center;
    }

    .dag-inspector-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .dag-inspector-badges {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      flex-wrap: wrap;
    }

    .dag-inspector-hash {
      color: #fff;
      font-weight: 800;
    }

    .dag-inspector-lane {
      color: var(--text-dim);
      font-size: 0.74rem;
    }

    .dag-inspector-msg {
      color: #f8fafc;
      font-weight: 600;
      font-size: 0.82rem;
    }

    .dag-inspector-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem 0.85rem;
      color: var(--text-muted);
      font-size: 0.74rem;
    }

    /* Agent Lanes */
    .lanes-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 0.75rem;
    }

    .lane-box {
      background: #0a101d;
      border-radius: 10px;
      padding: 0.82rem;
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 0.42rem;
      min-inline-size: 0;
    }

    .lane-box.lane-main { border-block-start: 3px solid var(--main); }
    .lane-box.lane-codex { border-block-start: 3px solid var(--codex); }
    .lane-box.lane-agy { border-block-start: 3px solid var(--agy); }

    .lane-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.76rem;
      font-weight: 700;
    }

    .lane-branch {
      font-size: 0.76rem;
      color: #e2e8f0;
      word-break: break-all;
      background: rgba(255, 255, 255, 0.04);
      padding: 0.2rem 0.45rem;
      border-radius: 5px;
    }

    .lane-meta {
      font-size: 0.73rem;
      color: var(--text-muted);
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }

    .lane-desc { font-size: 0.78rem; color: #cbd5e1; margin-block-start: 0.15rem; line-height: 1.42; }

    /* Commit Stream */
    .git-dag-container {
      background: #080d18;
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 0.8rem;
      overflow-x: auto;
    }

    .commit-timeline, .tasks-scroll {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      max-block-size: 320px;
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-gutter: stable;
      scrollbar-width: thin;
      scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
      padding-inline-end: 0.35rem;
    }

    .tasks-scroll { max-block-size: 460px; gap: 0; }

    .commit-row {
      display: grid;
      grid-template-columns: 78px 66px 92px minmax(0, 1fr);
      align-items: center;
      gap: 0.5rem;
      padding: 0.4rem 0.58rem;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.02);
      border-inline-start: 3px solid var(--border);
      font-size: 0.77rem;
    }

    @media (max-width: 680px) {
      .commit-row { grid-template-columns: auto auto 1fr; }
      .commit-date { display: none; }
    }

    .commit-row.agent-Codex { border-inline-start-color: var(--codex); }
    .commit-row.agent-Antigravity { border-inline-start-color: var(--agy); }
    .commit-row.agent-Compartido { border-inline-start-color: var(--main); }

    .commit-hash { color: #fff; font-weight: 700; font-size: 0.75rem; }
    .commit-date { color: var(--text-dim); font-size: 0.73rem; }
    .commit-msg { color: #e2e8f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .commit-refs {
      display: inline-block;
      margin-inline-end: 0.38rem;
      padding: 0.06rem 0.38rem;
      border-radius: 4px;
      font-size: 0.69rem;
      font-weight: 700;
      background: rgba(52, 211, 153, 0.16);
      color: var(--main);
    }

    /* Tasks Table */
    .task-item {
      display: grid;
      grid-template-columns: 88px 90px minmax(0, 1fr) auto;
      gap: 0.55rem;
      align-items: center;
      padding: 0.5rem 0.6rem;
      border-block-end: 1px solid rgba(255, 255, 255, 0.05);
      font-size: 0.79rem;
    }

    @media (max-width: 640px) {
      .task-item { grid-template-columns: 1fr auto; }
    }

    .task-item:last-child { border-block-end: none; }
    .task-id { font-weight: 700; color: #f8fafc; }
    .task-desc { color: #cbd5e1; }

    .status-pill {
      font-size: 0.69rem;
      font-weight: 700;
      padding: 0.15rem 0.5rem;
      border-radius: 999px;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .st-completada { background: var(--main-bg); color: var(--main); border: 1px solid var(--main-border); }
    .st-en_curso { background: var(--amber-bg); color: var(--amber); border: 1px solid var(--amber-border); }
    .st-pendiente { background: rgba(148, 163, 184, 0.12); color: var(--text-muted); border: 1px solid rgba(148, 163, 184, 0.25); }
    .st-cancelada { background: rgba(248, 113, 113, 0.1); color: var(--danger); text-decoration: line-through; }

    /* Native Modal Dialog para gestionar carpetas raíz */
    dialog.roots-dialog {
      margin: auto;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--bg-card);
      color: var(--text);
      inline-size: min(600px, calc(100% - 2rem));
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
    }

    dialog.roots-dialog:modal {
      overscroll-behavior: contain;
    }

    dialog.roots-dialog::backdrop {
      background: rgba(4, 7, 15, 0.78);
      backdrop-filter: blur(4px);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    dialog.roots-dialog[open] {
      display: flex;
      flex-direction: column;
    }

    .dialog-header {
      padding: 1rem 1.25rem;
      border-block-end: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
    }

    .dialog-title {
      font-size: 1.05rem;
      font-weight: 800;
      color: #fff;
    }

    .dialog-body {
      padding: 1.15rem 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
      max-block-size: 72dvh;
      overflow-y: auto;
    }

    .roots-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 0.55rem;
    }

    .root-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.6rem;
      padding: 0.65rem 0.8rem;
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
    }

    .root-row.is-active {
      border-color: var(--codex-border);
      background: rgba(56, 189, 248, 0.08);
    }

    .root-row-info {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
      min-inline-size: 0;
      flex: 1 1 240px;
    }

    .root-row-path {
      font-size: 0.74rem;
      color: var(--text-muted);
      word-break: break-all;
    }

    .root-form {
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
      padding-block-start: 0.85rem;
      border-block-start: 1px solid var(--border-subtle);
    }

    .root-form-grid {
      display: grid;
      grid-template-columns: 1fr 180px;
      gap: 0.6rem;
    }

    @media (max-width: 580px) {
      .root-form-grid { grid-template-columns: 1fr; }
    }

    .form-field {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      font-size: 0.77rem;
      color: var(--text-muted);
      font-weight: 600;
    }

    .form-input {
      background: #0a101d;
      border: 1px solid var(--border);
      border-radius: 8px;
      color: var(--text);
      padding: 0.5rem 0.72rem;
      font-size: 0.82rem;
    }

    .form-error {
      color: #fca5a5;
      font-size: 0.78rem;
      min-block-size: 1.15rem;
    }

    /* Scrollbar fallback para navegadores sin scrollbar-color */
    @supports not (scrollbar-color: auto) {
      .dag-scroll, .commit-timeline, .tasks-scroll {
        scrollbar-width: auto;
      }
      .dag-scroll::-webkit-scrollbar,
      .commit-timeline::-webkit-scrollbar,
      .tasks-scroll::-webkit-scrollbar {
        width: 8px;
        height: 8px;
      }
      .dag-scroll::-webkit-scrollbar-thumb,
      .commit-timeline::-webkit-scrollbar-thumb,
      .tasks-scroll::-webkit-scrollbar-thumb {
        background: var(--scrollbar-thumb);
        border-radius: 4px;
      }
      .dag-scroll::-webkit-scrollbar-track,
      .commit-timeline::-webkit-scrollbar-track,
      .tasks-scroll::-webkit-scrollbar-track {
        background: var(--scrollbar-track);
      }
    }

    .inspector-close-btn {
      cursor: pointer;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid var(--border);
      border-radius: 6px;
      color: var(--text-muted);
      min-inline-size: 28px;
      min-block-size: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.9rem;
    }

    .inspector-close-btn:hover {
      background: rgba(248, 113, 113, 0.2);
      border-color: var(--danger);
      color: #fff;
    }

    /* Optional Morning Rundown panel (shown only when latest.json exists) */
    .rundown-web-slot {
      margin-block-end: 1.4rem;
    }

    .rundown-panel {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }

    .rundown-summary-bar {
      cursor: pointer;
      list-style: none;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      padding: 0.85rem 1.15rem;
      font-weight: 700;
      font-size: 0.92rem;
      color: var(--text);
      background: var(--bg-elevated);
    }

    .rundown-summary-bar::-webkit-details-marker { display: none; }

    .rundown-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }

    .rundown-body {
      padding: 1rem 1.15rem;
      display: grid;
      gap: 0.85rem;
      border-block-start: 1px solid var(--border-subtle);
    }

    .rundown-next-box {
      display: grid;
      gap: 0.2rem;
      padding: 0.72rem 0.95rem;
      border-radius: 9px;
      border: 1px solid var(--codex-border);
      background: var(--codex-bg);
    }

    .rundown-next-label {
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--codex);
    }

    .rundown-summary-text {
      margin: 0;
      font-size: 0.84rem;
      color: var(--text-muted);
    }

    .rundown-diff-line {
      font-size: 0.78rem;
      color: var(--text-muted);
    }

    .rundown-mini-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 0.75rem;
    }

    .rundown-mini-card {
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 9px;
      padding: 0.7rem 0.85rem;
      display: grid;
      gap: 0.45rem;
      align-content: start;
    }

    .rundown-mini-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.78rem;
      font-weight: 700;
      color: var(--text);
    }

    .rundown-mini-list {
      margin: 0;
      padding-inline-start: 1rem;
      display: grid;
      gap: 0.3rem;
      font-size: 0.78rem;
      color: var(--text);
    }

    .rundown-meta {
      color: var(--text-muted);
      font-size: 0.75rem;
    }

    .rundown-link {
      color: var(--codex);
      text-decoration: none;
      font-size: 0.74rem;
      font-weight: 600;
    }

    .rundown-link:hover { text-decoration: underline; }
`;
