import { app, getActiveSemester } from '../state.js';
import { calcModule, calcMinRequiredForGrade, fmt, gradeColor, escapeHtml, formatMin, minStateColor } from '../calculator.js';
import { renderKPIStrip } from './kpi.js';

export function renderSimulatorView() {
  const state = app.getState();
  const sem = getActiveSemester(state);
  const allMods = sem ? (sem.modules || []) : [];
  const simFilterModuleId = app.getSimFilterModuleId();
  const validFilter = simFilterModuleId === 'ALL' || allMods.some((m) => m.id === simFilterModuleId);
  const activeFilter = validFilter ? simFilterModuleId : 'ALL';
  // If persisted filter points to a deleted module, fall back silently (no notify during render).
  if (!validFilter) {
    // fallback to ALL for display only
  }

  const mods = activeFilter === 'ALL' ? allMods : allMods.filter((m) => m.id === activeFilter);
  const simGrades = app.getSimGrades();
  const simMap = Object.keys(simGrades).length > 0 ? simGrades : null;
  const simTargetGrade = app.getSimTargetGrade();

  const groups = [];
  let totalPending = 0;
  for (const mod of mods) {
    const items = [];
    for (const unit of (mod.units || [])) {
      for (const item of (unit.courseGrades || [])) {
        if (item.grade === null || item.grade === '' || item.grade === undefined) {
          items.push({ unit, sectionLabel: `Cours (${unit.courseWeight}%)`, item });
          totalPending++;
        }
      }
      for (const item of (unit.labGrades || [])) {
        if (item.grade === null || item.grade === '' || item.grade === undefined) {
          items.push({ unit, sectionLabel: `Labo (${unit.labWeight}%)`, item });
          totalPending++;
        }
      }
    }
    if (items.length > 0) {
      groups.push({ mod, items, modRes: calcModule(mod, simMap) });
    }
  }

  return `
    <div class="space-y-6 fade-in">
      ${renderKPIStrip()}

      <div class="t-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div class="flex flex-col sm:flex-row sm:items-end gap-3 flex-1 min-w-0">
            <div class="min-w-0 flex-1">
              <label class="block text-[11px] font-semibold uppercase mb-1" style="color: var(--text-muted);">Module</label>
              <select data-action-change="sim-filter" class="t-input rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold w-full">
                <option value="ALL" ${activeFilter === 'ALL' ? 'selected' : ''}>Tous les modules du semestre</option>
                ${allMods.map((m) => `<option value="${m.id}" ${activeFilter === m.id ? 'selected' : ''}>${escapeHtml(m.code || m.name)} — ${escapeHtml(m.name)}</option>`).join('')}
              </select>
            </div>

            <div class="shrink-0">
              <label class="block text-[11px] font-semibold uppercase mb-1" style="color: var(--text-muted);">Note cible module</label>
              <div class="flex items-center gap-1.5 flex-wrap">
                ${[4.0, 4.5, 5.0, 5.5].map((t) => `
                  <button
                    type="button"
                    data-action="set-sim-target"
                    data-target="${t}"
                    class="px-3 py-2.5 rounded-xl text-xs font-semibold transition min-w-[52px]"
                    style="${Math.abs(simTargetGrade - t) < 0.01 ? 'background-color: var(--accent); color: var(--accent-text);' : 'background-color: var(--bg-nested); color: var(--text-muted); border: 1px solid var(--border);'}"
                  >${t.toFixed(1)}</button>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button type="button" data-action="apply-minimum-vital" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold min-h-[42px]">
              ⚡ Appliquer le minimum vital
            </button>
            ${Object.keys(simGrades).length > 0 ? `
              <button type="button" data-action="reset-simulation" class="t-btn-subtle px-3.5 py-2.5 rounded-xl text-xs font-semibold min-h-[42px]">
                Réinitialiser
              </button>
            ` : ''}
          </div>
        </div>
      </div>

      ${totalPending === 0 ? `
        <div class="t-card rounded-2xl p-8 sm:p-10 text-center">
          <div class="text-2xl mb-2">✨</div>
          <div class="font-bold text-sm">Aucune évaluation à venir dans cette sélection</div>
          <p class="text-xs mt-1 max-w-md mx-auto" style="color: var(--text-muted);">Ajoutez une évaluation sans note dans « Modules & Notes » pour calculer vos notes minimales.</p>
        </div>
      ` : groups.map(({ mod, items, modRes }) => renderSimModuleGroup(mod, items, modRes, simMap, simTargetGrade, simGrades)).join('')}
    </div>
  `;
}

function renderSimModuleGroup(mod, items, modRes, simMap, simTargetGrade, simGrades) {
  return `
    <div class="t-card rounded-2xl overflow-hidden">
      <div class="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b" style="background-color: var(--bg-nested); border-color: var(--border);">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-bold text-sm px-2 py-0.5 rounded-lg" style="background-color: var(--accent-soft); color: var(--accent);">${escapeHtml(mod.code || 'MOD')}</span>
            <h2 class="font-bold text-base break-words">${escapeHtml(mod.name)}</h2>
          </div>
          <div class="text-xs mt-1 leading-relaxed" style="color: var(--text-muted);">
            ${(mod.units || []).map((u) => `${escapeHtml(u.code || u.name)} : <strong style="color: var(--text-main);">${fmt(modRes.unitResults[u.id]?.exact, 2)}</strong>`).join(' · ')}
          </div>
        </div>
        <div class="md:text-right shrink-0">
          <div class="text-[11px]" style="color: var(--text-muted);">Moyenne module</div>
          <div class="text-xl font-extrabold" style="color: ${gradeColor(modRes.rounded10)};">
            ${fmt(modRes.rounded10, 1)} <span class="text-xs font-normal" style="color: var(--text-faint);">(${fmt(modRes.exact, 2)})</span>
          </div>
        </div>
      </div>

      <div class="divide-y" style="border-color: var(--border);">
        ${items.map(({ unit, sectionLabel, item }) => renderSimItem(mod, unit, sectionLabel, item, simMap, simTargetGrade, simGrades)).join('')}
      </div>
    </div>
  `;
}

function renderSimItem(mod, unit, sectionLabel, item, simMap, simTargetGrade, simGrades) {
  const req = calcMinRequiredForGrade(mod, unit, item, simMap, simTargetGrade);
  const isSim = simGrades[item.id] !== undefined;
  const sVal = isSim ? Number(simGrades[item.id]) : 4.0;

  return `
    <div class="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-stretch justify-between gap-4">
      <div class="flex-1 min-w-0">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style="color: var(--text-muted);">
          <span class="font-bold" style="color: var(--accent);">${escapeHtml(unit.code || unit.name)}</span>
          <span>·</span>
          <span>${escapeHtml(sectionLabel)}</span>
          <span>· Coef ${escapeHtml(String(item.coef))}</span>
        </div>
        <div class="font-bold text-sm sm:text-base mt-1 break-words">${escapeHtml(item.title)}</div>

        <div class="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div class="t-nested rounded-xl p-2.5 min-w-0">
            <div class="text-[11px]" style="color: var(--text-muted);">Module ≥ ${simTargetGrade.toFixed(1)}</div>
            <div class="text-sm font-bold mt-0.5 break-words" style="color: ${minStateColor(req.modVal)};">${formatMin(req.modVal)}</div>
          </div>
          <div class="t-nested rounded-xl p-2.5 min-w-0">
            <div class="text-[11px]" style="color: var(--text-muted);">Valider l'unité ≥ 4.0</div>
            <div class="text-sm font-bold mt-0.5 break-words" style="color: ${minStateColor(req.unit4)};">${formatMin(req.unit4)}</div>
          </div>
          <div class="t-nested rounded-xl p-2.5 min-w-0">
            <div class="text-[11px]" style="color: var(--text-muted);">Compensation ≥ ${Number(mod.compThreshold).toFixed(1)}</div>
            <div class="text-sm font-bold mt-0.5 break-words" style="color: ${minStateColor(req.unitComp)};">${formatMin(req.unitComp)}</div>
          </div>
        </div>
      </div>

      <div class="xl:w-72 shrink-0 rounded-xl p-3.5" style="background-color: var(--bg-nested); border: 1px solid ${isSim ? 'var(--sim)' : 'var(--border)'};">
        <div class="flex items-center justify-between mb-2 gap-2">
          <span class="text-xs font-semibold" style="color: ${isSim ? 'var(--sim)' : 'var(--text-muted)'};">${isSim ? 'Note simulée' : 'Simuler une note'}</span>
          <div class="flex items-center gap-1.5">
            <span class="text-base font-extrabold" style="color: ${isSim ? 'var(--sim)' : 'var(--text-faint)'};">${isSim ? sVal.toFixed(1) : '—'}</span>
            ${isSim ? `<button type="button" data-action="clear-sim-grade" data-item-id="${item.id}" class="icon-btn rounded-lg text-xs" style="color: var(--text-faint);" aria-label="Effacer la simulation">✕</button>` : ''}
          </div>
        </div>
        <input type="range" min="1.0" max="6.0" step="0.1" value="${sVal}" data-action-input="sim-grade" data-item-id="${item.id}" class="sim-slider w-full" aria-label="Simulation note ${escapeHtml(item.title)}" />
        <div class="flex justify-between text-[10px] mt-2 font-mono" style="color: var(--text-faint);">
          <span>1.0</span><span>3.0</span><span>4.0</span><span>6.0</span>
        </div>
      </div>
    </div>
  `;
}
