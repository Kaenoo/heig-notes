import { app, THEMES, getActiveYear, getActiveSemester } from '../state.js';
import { escapeHtml } from '../calculator.js';

export function bindHeaderEvents() {
  // Header interactions are handled via global event delegation in main.js.
}

export function renderHeader() {
  const state = app.getState();
  const yTabs = document.getElementById('year-tabs');
  const semTabs = document.getElementById('semester-tabs');
  const nav = document.getElementById('main-nav');
  const themePicker = document.getElementById('theme-picker');
  if (!yTabs || !semTabs || !nav || !themePicker) return;

  const activeY = getActiveYear(state);
  const activeS = getActiveSemester(state);

  yTabs.innerHTML = `
    ${state.years.map((y) => {
      const isActive = activeY && y.id === activeY.id;
      return `
        <div class="inline-flex items-center rounded-full border shrink-0 ${isActive ? '' : ''}"
             style="${isActive
               ? 'background-color: var(--accent); color: var(--accent-text); border-color: var(--accent);'
               : 'background-color: var(--bg-nested); color: var(--text-muted); border-color: var(--border);'}">
          <button
            type="button"
            data-action="select-year"
            data-year-id="${y.id}"
            data-dblclick-action="edit-year"
            class="pill-btn px-3 py-1.5 text-xs font-semibold rounded-l-full"
            title="Afficher ${escapeHtml(y.name)} (double-clic pour modifier)"
          >${escapeHtml(y.name)}</button>
          <button
            type="button"
            data-action="edit-year"
            data-year-id="${y.id}"
            class="px-2 py-1.5 text-[11px] rounded-r-full opacity-80 hover:opacity-100"
            title="Modifier l'année"
            aria-label="Modifier l'année ${escapeHtml(y.name)}"
          >✎</button>
        </div>
      `;
    }).join('')}
    <button
      type="button"
      data-action="new-year"
      class="pill-btn px-3 py-1.5 rounded-full text-xs font-semibold shrink-0"
      style="color: var(--text-muted); border: 1px dashed var(--border-strong);"
      title="Ajouter une année"
    >+ Année</button>
  `;

  const curTheme = state.theme || 'espresso';
  themePicker.innerHTML = `
    <span class="text-[10px] font-semibold uppercase tracking-wide hidden sm:inline mr-0.5" style="color: var(--text-faint);">Thème</span>
    <div class="flex items-center gap-1.5">
      ${THEMES.map((t) => `
        <button
          type="button"
          data-action="set-theme"
          data-theme-id="${t.id}"
          class="w-6 h-6 sm:w-5 sm:h-5 rounded-full transition-transform hover:scale-110"
          style="background-color: ${t.color}; ${curTheme === t.id ? 'box-shadow: 0 0 0 2px var(--bg-card), 0 0 0 4px var(--accent);' : 'box-shadow: inset 0 0 0 1px rgba(255,255,255,0.15);'}"
          title="${escapeHtml(t.label)}"
          aria-label="Thème ${escapeHtml(t.label)}"
          aria-pressed="${curTheme === t.id ? 'true' : 'false'}"
        ></button>
      `).join('')}
    </div>
  `;

  const semesters = activeY?.semesters || [];
  semTabs.innerHTML = `
    ${semesters.map((s) => {
      const isActive = activeS && s.id === activeS.id;
      return `
        <div class="inline-flex items-center rounded-xl border shrink-0"
             style="${isActive
               ? 'background-color: var(--bg-tile); color: var(--text-main); border-color: var(--border-strong); box-shadow: 0 1px 2px rgba(0,0,0,0.08);'
               : 'background-color: transparent; color: var(--text-muted); border-color: transparent;'}">
          <button
            type="button"
            data-action="select-semester"
            data-semester-id="${s.id}"
            data-dblclick-action="edit-semester"
            class="pill-btn px-3 py-2 text-xs sm:text-sm font-semibold rounded-l-xl"
            title="Afficher ${escapeHtml(s.name)} (double-clic pour modifier)"
          >${escapeHtml(s.name)}</button>
          <button
            type="button"
            data-action="edit-semester"
            data-semester-id="${s.id}"
            class="px-2 py-2 text-[11px] rounded-r-xl opacity-75 hover:opacity-100"
            title="Modifier le semestre"
            aria-label="Modifier le semestre ${escapeHtml(s.name)}"
          >✎</button>
        </div>
      `;
    }).join('')}
    ${activeY && semesters.length < 2 ? `
      <button
        type="button"
        data-action="new-semester"
        data-year-id="${activeY.id}"
        class="pill-btn px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold shrink-0"
        style="color: var(--text-muted); border: 1px dashed var(--border-strong);"
        title="Ajouter un semestre"
      >+ Semestre</button>
    ` : ''}
  `;

  const navItems = [
    { id: 'modules', label: 'Modules & Notes', short: 'Modules' },
    { id: 'simulator', label: 'Simulateur', short: 'Simulateur' },
    { id: 'rules', label: 'Règles & Données', short: 'Règles' },
  ];
  const currentView = app.getCurrentView();
  nav.innerHTML = navItems.map((item) => {
    const active = currentView === item.id;
    return `
      <button
        type="button"
        data-action="set-view"
        data-view="${item.id}"
        class="px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition"
        style="${active
          ? 'background-color: var(--bg-tile); color: var(--text-main); box-shadow: 0 1px 2px rgba(0,0,0,0.10);'
          : 'color: var(--text-muted);'}"
        aria-current="${active ? 'page' : 'false'}"
      >
        <span class="sm:hidden">${escapeHtml(item.short)}</span>
        <span class="hidden sm:inline">${escapeHtml(item.label)}</span>
      </button>
    `;
  }).join('');
}
