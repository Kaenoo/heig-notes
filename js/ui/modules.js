import { app, getActiveSemester } from '../state.js';
import { calcModule, calcUnit, escapeHtml, fmt, gradeColor, parseCoef } from '../calculator.js';
import { renderKPIStrip } from './kpi.js';

export function renderModulesView() {
  const state = app.getState();
  const sem = getActiveSemester(state);
  const mods = sem ? (sem.modules || []) : [];
  const simGrades = app.getSimGrades();
  const simMap = Object.keys(simGrades).length > 0 ? simGrades : null;
  const expandedUnits = app.getExpandedUnits();

  return `
    <div class="space-y-6 fade-in">
      ${renderKPIStrip()}

      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 class="text-lg sm:text-xl font-bold tracking-tight min-w-0">
          ${sem ? `Modules · ${escapeHtml(sem.name)}` : 'Aucun semestre sélectionné'}
        </h1>
        ${sem ? `
          <button type="button" data-action="open-module-modal" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold shadow-xs w-full sm:w-auto">
            + Ajouter un module
          </button>
        ` : ''}
      </div>

      ${!sem ? `
        <div class="t-card rounded-2xl p-8 sm:p-10 text-center space-y-3">
          <p class="text-sm" style="color: var(--text-muted);">Créez d'abord une année ou un semestre pour commencer.</p>
          <button type="button" data-action="new-year" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold">+ Nouvelle année</button>
        </div>
      ` : mods.length === 0 ? `
        <div class="t-card rounded-2xl p-8 sm:p-12 text-center space-y-4">
          <div class="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center text-xl" style="background-color: var(--accent-soft); color: var(--accent);">
            📘
          </div>
          <div class="space-y-1">
            <h2 class="text-base font-bold">Ce semestre est encore vide</h2>
            <p class="text-xs sm:text-sm max-w-md mx-auto" style="color: var(--text-muted);">
              Ajoutez votre premier module manuellement ou importez directement votre fichier de sauvegarde JSON (ex: <code class="font-mono">mes-notes-heig-vd.json</code>).
            </p>
          </div>
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2 max-w-md mx-auto">
            <button type="button" data-action="open-module-modal" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold">+ Ajouter un module</button>
            <button type="button" data-action="trigger-import" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold">↑ Importer mes données (.json)</button>
          </div>
        </div>
      ` : mods.map((mod) => renderModuleCard(mod, simMap, expandedUnits)).join('')}
    </div>
  `;
}

function renderModuleCard(mod, simMap, expandedUnits) {
  const modRes = calcModule(mod, simMap);
  const pillBg = modRes.statusTone === 'good' ? 'var(--good-soft)' : modRes.statusTone === 'warn' ? 'var(--warn-soft)' : modRes.statusTone === 'bad' ? 'var(--bad-soft)' : 'var(--bg-nested)';
  const pillCol = modRes.statusTone === 'good' ? 'var(--good)' : modRes.statusTone === 'warn' ? 'var(--warn)' : modRes.statusTone === 'bad' ? 'var(--bad)' : 'var(--text-muted)';

  return `
    <section class="t-card rounded-2xl overflow-hidden">
      <!-- Module Header -->
      <div class="p-4 sm:p-5 flex flex-col gap-4 border-b" style="border-color: var(--border);">
        <div class="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div class="flex items-start sm:items-center gap-3.5 min-w-0">
            <div class="w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-sm shrink-0" style="background-color: var(--bg-nested); border: 1px solid var(--border-strong); color: var(--accent);">
              ${escapeHtml((mod.code || mod.name.slice(0, 3)).toUpperCase())}
            </div>
            <div class="min-w-0 flex-1">
              <h2 class="font-bold text-base sm:text-lg leading-snug break-words">${escapeHtml(mod.name)}</h2>
              <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style="color: var(--text-muted);">
                <span>${mod.ects} ECTS</span>
                <span class="hidden sm:inline">·</span>
                <span>
                  Moyenne :
                  <strong class="text-sm" style="color: ${gradeColor(modRes.rounded05)};">${fmt(modRes.rounded05, 1)}</strong>
                  ${modRes.exact !== null ? `<span style="color: var(--text-faint);">(${fmt(modRes.exact, 2)})</span>` : ''}
                </span>
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold" style="background-color: ${pillBg}; color: ${pillCol};">
                  ${escapeHtml(modRes.statusLabel)}
                </span>
              </div>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between xl:justify-end gap-3 module-header-actions">
            <div class="flex flex-wrap items-center gap-2 module-action-row">
              <button type="button" data-action="set-view" data-view="simulator" data-filter-module-id="${mod.id}" class="t-btn-subtle inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold min-h-[40px]">
                <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 14h.01M12 11h.01M9 11h.01M15 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
                <span>Simulateur</span>
              </button>
              <button type="button" data-action="open-unit-modal" data-module-id="${mod.id}" class="t-btn-accent px-3.5 py-2 rounded-xl text-xs font-semibold min-h-[40px]">
                + Ajouter une unité
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-2 module-action-row">
              <button type="button" data-action="open-module-modal" data-module-id="${mod.id}" title="Paramètres du module" aria-label="Paramètres du module" class="t-btn-subtle icon-btn rounded-xl text-xs" style="color: var(--text-muted);">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              </button>
              <button type="button" data-action="open-move-module-modal" data-module-id="${mod.id}" title="Déplacer vers un autre semestre" aria-label="Déplacer le module" class="t-btn-subtle icon-btn rounded-xl text-xs" style="color: var(--text-muted);">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
              </button>
              <button type="button" data-action="confirm-delete-module" data-module-id="${mod.id}" title="Supprimer le module" aria-label="Supprimer le module" class="t-btn-subtle icon-btn rounded-xl text-xs" style="color: var(--bad);">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
              </button>

              <div class="hidden sm:block h-5 w-px mx-0.5" style="background-color: var(--border);"></div>

              <div class="flex items-center gap-2 pl-0 sm:pl-1 min-h-[40px]">
                <span class="text-xs font-medium" style="color: var(--text-muted);">Module terminé</span>
                <button type="button" data-action="toggle-module-completed" data-module-id="${mod.id}" class="toggle-track ${mod.completed ? 'on' : ''}" role="switch" aria-checked="${mod.completed ? 'true' : 'false'}" aria-label="Marquer le module comme terminé">
                  <span class="toggle-thumb"></span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Units Accordion Table Header -->
      <div class="px-4 sm:px-5 py-2.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider border-b gap-3" style="color: var(--text-faint); border-color: var(--border);">
        <span class="pl-6">Unité</span>
        <div class="flex items-center gap-6 sm:gap-12 pr-1 shrink-0">
          <span>Coef.</span>
          <span class="w-14 sm:w-16 text-right">Moyenne</span>
        </div>
      </div>

      <!-- Units List -->
      <div class="divide-y" style="border-color: var(--border);">
        ${(mod.units || []).length === 0 ? `
          <div class="p-6 text-center text-xs" style="color: var(--text-muted);">Aucune unité dans ce module. Cliquez sur « + Ajouter une unité ».</div>
        ` : (mod.units || []).map((unit) => renderUnitRow(mod, unit, modRes, !!expandedUnits[unit.id])).join('')}
      </div>
    </section>
  `;
}

function renderUnitRow(mod, unit, modRes, isExpanded) {
  const uRes = modRes.unitResults[unit.id] || calcUnit(unit);
  const compThresh = Number(mod.compThreshold ?? 3.0);
  // Compensation is evaluated on the unit grade rounded to the tenth.
  const isCompFail = uRes.rounded !== null && uRes.rounded + 1e-9 < compThresh;

  return `
    <div style="border-color: var(--border);">
      <button type="button" data-action="toggle-unit-expand" data-unit-id="${unit.id}" data-drop-unit-header="1" data-module-id="${mod.id}" data-unit-id-target="${unit.id}" data-module-completed="${mod.completed ? '1' : '0'}" class="unit-header-row w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer transition text-left" style="background-color: ${isExpanded ? 'var(--bg-nested)' : 'transparent'};">
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <svg class="w-4 h-4 shrink-0 transition-transform ${isExpanded ? 'rotate-90' : ''}" style="color: var(--text-muted);" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2 min-w-0">
              <span class="font-bold text-sm sm:text-base truncate">${escapeHtml(unit.code || unit.name)}</span>
              ${isCompFail ? `<span class="text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0" style="background-color: var(--bad-soft); color: var(--bad);">⚠ &lt; ${compThresh.toFixed(1)}</span>` : ''}
            </div>
            ${unit.code && unit.name && unit.name !== unit.code ? `<div class="text-xs truncate mt-0.5" style="color: var(--text-muted);">${escapeHtml(unit.name)}</div>` : ''}
          </div>
        </div>
        <div class="flex items-center gap-6 sm:gap-12 pr-1 shrink-0">
          <span class="text-xs sm:text-sm font-medium" style="color: var(--text-muted);">${unit.weight}</span>
          <span class="w-14 sm:w-16 text-right text-sm sm:text-base font-bold" style="color: ${gradeColor(uRes.rounded, 4.0, compThresh)};">${fmt(uRes.rounded, 1)}</span>
        </div>
      </button>

      ${isExpanded ? `
        <div class="px-4 sm:px-5 pb-5 pt-2 space-y-3.5" style="background-color: var(--bg-nested);">
          ${renderSectionCard(mod, unit, 'lab', uRes.lab)}
          ${renderSectionCard(mod, unit, 'course', uRes.course)}
          ${renderSectionCard(mod, unit, 'exam', uRes.exam)}

          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <div class="flex items-center gap-2 flex-wrap">
              <button type="button" data-action="open-unit-modal" data-module-id="${mod.id}" data-unit-id="${unit.id}" title="Modifier l'unité" aria-label="Modifier l'unité" class="t-btn-subtle icon-btn rounded-xl" style="color: var(--text-muted);">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              </button>
              <button type="button" data-action="confirm-delete-unit" data-module-id="${mod.id}" data-unit-id="${unit.id}" title="Supprimer l'unité" aria-label="Supprimer l'unité" class="t-btn-subtle icon-btn rounded-xl" style="color: var(--bad);">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
              </button>
              <span class="text-xs" style="color: var(--text-faint);">${formatUnitWeights(unit)}</span>
            </div>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function formatUnitWeights(unit) {
  const parts = [];
  if ((Number(unit.labWeight) || 0) > 0 || (unit.labGrades || []).length > 0) parts.push(`Labos ${Number(unit.labWeight) || 0}%`);
  if ((Number(unit.courseWeight) || 0) > 0 || (unit.courseGrades || []).length > 0) parts.push(`Cours ${Number(unit.courseWeight) || 0}%`);
  if ((Number(unit.examWeight) || 0) > 0 || (unit.examGrades || []).length > 0) parts.push(`Examen ${Number(unit.examWeight) || 0}%`);
  return parts.length ? parts.join(' · ') : 'Aucune pondération';
}

function sectionMeta(section) {
  if (section === 'course') return { label: 'Tests / Cours', shortAdd: 'Test', weightKey: 'courseWeight', modeKey: 'courseMode', lockedKey: 'courseLocked', gradesKey: 'courseGrades' };
  if (section === 'lab') return { label: 'Laboratoires', shortAdd: 'Labo', weightKey: 'labWeight', modeKey: 'labMode', lockedKey: 'labLocked', gradesKey: 'labGrades' };
  return { label: 'Examen', shortAdd: 'Examen', weightKey: 'examWeight', modeKey: 'examMode', lockedKey: 'examLocked', gradesKey: 'examGrades' };
}

function renderSectionCard(mod, unit, section, sectionRes) {
  const simGrades = app.getSimGrades();
  const meta = sectionMeta(section);
  const weight = Number(unit[meta.weightKey]) || 0;
  const mode = unit[meta.modeKey] || 'equal';
  const locked = !!unit[meta.lockedKey];
  const grades = unit[meta.gradesKey] || [];
  if (weight <= 0 && grades.length === 0) return '';

  const label = meta.label;
  const shortAdd = meta.shortAdd;
  const equalMode = mode === 'equal';
  const nEvals = grades.length;
  const eachPct = nEvals > 0 ? Math.round((weight / nEvals) * 10) / 10 : 0;

  return `
    <div class="section-card rounded-2xl p-4 space-y-3.5 transition ${locked ? 'locked' : ''}" data-drop-section="1" data-module-id="${mod.id}" data-unit-id="${unit.id}" data-section="${section}" data-section-locked="${locked ? '1' : '0'}" data-module-completed="${mod.completed ? '1' : '0'}" style="background-color: var(--bg-card); border: 1px solid var(--border);">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2 sm:gap-2.5 min-w-0">
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color: var(--accent);"></span>
          <span class="text-xs font-bold uppercase tracking-wider" style="color: var(--text-muted);">${label}</span>
          <span class="text-[11px] font-bold px-2 py-0.5 rounded-lg" style="background-color: var(--bg-nested); border: 1px solid var(--border);">${weight}%</span>

          ${equalMode ? `
            <span class="text-xs" style="color: var(--text-faint);">${nEvals > 0 ? `${eachPct}% chacun` : 'Aucune note'}</span>
          ` : `
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-16 h-1.5 rounded-full overflow-hidden shrink-0" style="background-color: var(--border);">
                <div class="h-full rounded-full" style="width: ${sectionRes.enteredPct}%; background-color: var(--accent);"></div>
              </div>
              <span class="text-xs whitespace-nowrap" style="color: var(--text-muted);">${sectionRes.enteredPct} / 100%</span>
              ${sectionRes.remainingPct > 0 ? `<span class="text-xs font-medium whitespace-nowrap" style="color: var(--accent);">reste ${sectionRes.remainingPct}%</span>` : ''}
            </div>
          `}
        </div>

        <div class="flex items-center justify-between sm:justify-end gap-3">
          <div class="flex items-center gap-2" title="${locked ? 'Section verrouillée (cliquer pour déverrouiller)' : 'Verrouiller cette section'}">
            <svg class="w-3.5 h-3.5" style="color: ${locked ? 'var(--accent)' : 'var(--text-faint)'};" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              ${locked
                ? '<path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>'
                : '<path stroke-linecap="round" stroke-linejoin="round" d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z"/>'}
            </svg>
            <button type="button" data-action="toggle-section-lock" data-module-id="${mod.id}" data-unit-id="${unit.id}" data-section="${section}" class="toggle-track ${locked ? 'on' : ''}" role="switch" aria-checked="${locked ? 'true' : 'false'}" aria-label="${locked ? 'Déverrouiller la section' : 'Verrouiller la section'}">
              <span class="toggle-thumb"></span>
            </button>
          </div>
          <span class="text-base font-bold w-10 text-right" style="color: ${gradeColor(sectionRes.avg)};">${fmt(sectionRes.avg, 1)}</span>
        </div>
      </div>

      <div class="inline-flex items-center p-1 rounded-full text-xs ${locked ? 'pointer-events-none opacity-60' : ''}" style="background-color: var(--bg-nested); border: 1px solid var(--border);">
        <button type="button" data-action="set-section-mode" data-module-id="${mod.id}" data-unit-id="${unit.id}" data-section="${section}" data-mode="equal"
          class="px-3 py-1.5 rounded-full font-medium transition"
          style="${equalMode ? 'background-color: var(--bg-tile); color: var(--text-main); border: 1px solid var(--border-strong);' : 'color: var(--text-muted);'}">
          Parts égales
        </button>
        <button type="button" data-action="set-section-mode" data-module-id="${mod.id}" data-unit-id="${unit.id}" data-section="${section}" data-mode="different"
          class="px-3 py-1.5 rounded-full font-medium transition"
          style="${!equalMode ? 'background-color: var(--bg-tile); color: var(--text-main); border: 1px solid var(--border-strong);' : 'color: var(--text-muted);'}">
          Parts différentes
        </button>
      </div>

      <div class="grade-tiles-grid">
        ${grades.map((item) => {
          const hasReal = item.grade !== null && item.grade !== '' && item.grade !== undefined;
          const hasSim = !hasReal && simGrades[item.id] !== undefined;
          const displayGrade = hasReal ? Number(item.grade) : hasSim ? Number(simGrades[item.id]) : null;
          const cVal = equalMode ? 1 : parseCoef(item.coef);
          const pctLabel = equalMode
            ? (nEvals > 0 ? `${Math.round((100 / nEvals) * 10) / 10}%` : '—')
            : (sectionRes.sumCoefTotal <= 1.001 ? `${Math.round(cVal * 1000) / 10}%` : (sectionRes.sumCoefTotal > 0 ? `${Math.round((cVal / sectionRes.sumCoefTotal) * 1000) / 10}%` : '—'));

          const draggable = !locked && !mod.completed;
          return `
            <button
              type="button"
              data-action="${locked ? 'noop-locked-section' : 'open-grade-action'}"
              data-module-id="${mod.id}"
              data-unit-id="${unit.id}"
              data-section="${section}"
              data-item-id="${item.id}"
              data-grade-tile="1"
              draggable="${draggable ? 'true' : 'false'}"
              class="t-tile grade-tile rounded-xl p-3 text-left flex flex-col justify-between gap-1.5 w-full ${draggable ? 'cursor-grab' : 'cursor-pointer'}"
              style="${hasSim ? 'border-color: var(--sim);' : !hasReal ? 'border-style: dashed;' : ''}"
              title="${escapeHtml(item.title)}"
            >
              <div class="text-[11px] font-medium truncate w-full" style="color: var(--text-muted);">${escapeHtml(item.title)}</div>
              <div class="text-xl font-extrabold leading-none" style="color: ${hasSim ? 'var(--sim)' : gradeColor(displayGrade)};">
                ${displayGrade !== null && Number.isFinite(displayGrade) ? displayGrade.toFixed(1) : '—'}
              </div>
              <div class="text-[11px] flex items-center justify-between gap-2" style="color: var(--text-faint);">
                <span>${pctLabel}</span>
                ${hasSim ? `<span class="text-[10px] font-semibold" style="color: var(--sim);">sim</span>` : ''}
              </div>
            </button>
          `;
        }).join('')}

        ${!locked ? `
          <button
            type="button"
            data-action="open-grade-modal"
            data-module-id="${mod.id}"
            data-unit-id="${unit.id}"
            data-section="${section}"
            class="add-grade-btn rounded-xl p-3 min-h-[92px] flex items-center justify-center text-xs font-semibold transition cursor-pointer w-full"
            style="border: 1.5px dashed var(--border-strong); color: var(--text-muted); background: transparent;"
          >
            + ${shortAdd}
          </button>
        ` : ''}
      </div>
    </div>
  `;
}
