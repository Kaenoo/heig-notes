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
      for (const item of (unit.examGrades || [])) {
        if (item.grade === null || item.grade === '' || item.grade === undefined) {
          items.push({ unit, sectionLabel: `Examen (${Number(unit.examWeight) || 0}%)`, item });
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
      <div id="sim-kpi-strip">${renderKPIStrip()}</div>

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
            <button type="button" data-action="reset-simulation" id="sim-reset-btn" class="t-btn-subtle px-3.5 py-2.5 rounded-xl text-xs font-semibold min-h-[42px] ${Object.keys(simGrades).length > 0 ? '' : 'hidden'}">
              Réinitialiser
            </button>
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
    <div class="t-card rounded-2xl overflow-hidden" data-sim-module="${mod.id}">
      <div class="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b" style="background-color: var(--bg-nested); border-color: var(--border);">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-bold text-sm px-2 py-0.5 rounded-lg" style="background-color: var(--accent-soft); color: var(--accent);">${escapeHtml(mod.code || 'MOD')}</span>
            <h2 class="font-bold text-base break-words">${escapeHtml(mod.name)}</h2>
          </div>
          <div class="text-xs mt-1 leading-relaxed" style="color: var(--text-muted);" data-sim-module-units="${mod.id}">
            ${(mod.units || []).map((u) => `${escapeHtml(u.code || u.name)} : <strong style="color: var(--text-main);" data-sim-unit-avg="${mod.id}:${u.id}">${fmt(modRes.unitResults[u.id]?.exact, 2)}</strong>`).join(' · ')}
          </div>
        </div>
        <div class="md:text-right shrink-0">
          <div class="text-[11px]" style="color: var(--text-muted);">Moyenne module</div>
          <div class="text-xl font-extrabold" data-sim-module-avg="${mod.id}" style="color: ${gradeColor(modRes.rounded05)};">
            ${fmt(modRes.rounded05, 1)} <span class="text-xs font-normal" style="color: var(--text-faint);">(${fmt(modRes.exact, 2)})</span>
          </div>
          ${(mod.units || []).length === 1 ? `<div class="text-[11px] mt-1" style="color: var(--text-faint);">Unité ≥ 3.8 → Module 4.0</div>` : ''}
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

  const wrapStyle = isSim ? 'border-color: var(--sim);' : 'border-color: var(--border);';
  return `
    <div class="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-stretch justify-between gap-4" data-sim-item-row="${item.id}" data-module-id="${mod.id}" data-unit-id="${unit.id}">
      <div class="flex-1 min-w-0">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style="color: var(--text-muted);">
          <span class="font-bold" style="color: var(--accent);">${escapeHtml(unit.code || unit.name)}</span>
          <span>·</span>
          <span>${escapeHtml(sectionLabel)}</span>
          <span>· Coef ${escapeHtml(String(item.coef))}</span>
        </div>
        <div class="font-bold text-sm sm:text-base mt-1 break-words">${escapeHtml(item.title)}</div>

        <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div class="t-nested rounded-xl p-2.5 min-w-0">
            <div class="text-[11px]" style="color: var(--text-muted);">Valider le module ≥ ${simTargetGrade.toFixed(1)}</div>
            <div class="text-sm font-bold mt-0.5 break-words" data-sim-req="modVal" style="color: ${minStateColor(req.modVal)};">${formatMin(req.modVal)}</div>
            <div class="text-[10px] mt-1" style="color: var(--text-faint);">Module arrondi 0.5 + unité ≥ ${Number(mod.compThreshold).toFixed(1)}</div>
          </div>
          <div class="t-nested rounded-xl p-2.5 min-w-0">
            <div class="text-[11px]" style="color: var(--text-muted);">Seuil de compensation ≥ ${Number(mod.compThreshold).toFixed(1)}</div>
            <div class="text-sm font-bold mt-0.5 break-words" data-sim-req="unitComp" style="color: ${minStateColor(req.unitComp)};">${formatMin(req.unitComp)}</div>
            <div class="text-[10px] mt-1" style="color: var(--text-faint);">Unité arrondie au dixième (non éliminatoire)</div>
          </div>
        </div>
      </div>

      <div class="xl:w-72 shrink-0 rounded-xl p-3.5 sim-slider-wrap" data-sim-slider-wrap="${item.id}" style="background-color: var(--bg-nested); border: 1px solid ${isSim ? 'var(--sim)' : 'var(--border)'};">
        <div class="flex items-center justify-between mb-2 gap-2">
          <span class="text-xs font-semibold" data-sim-label="${item.id}" style="color: ${isSim ? 'var(--sim)' : 'var(--text-muted)'};">${isSim ? 'Note simulée' : 'Simuler une note'}</span>
          <div class="flex items-center gap-1.5">
            <span class="text-base font-extrabold" data-sim-value="${item.id}" style="color: ${isSim ? 'var(--sim)' : 'var(--text-faint)'};">${isSim ? sVal.toFixed(1) : '—'}</span>
            <button type="button" data-action="clear-sim-grade" data-item-id="${item.id}" class="icon-btn rounded-lg text-xs ${isSim ? '' : 'hidden'}" style="color: var(--text-faint);" aria-label="Effacer la simulation">✕</button>
          </div>
        </div>
        <input type="range" min="1.0" max="6.0" step="0.1" value="${sVal.toFixed(1)}" data-action-input="sim-grade" data-item-id="${item.id}" data-module-id="${mod.id}" data-unit-id="${unit.id}" class="sim-slider w-full" aria-label="Simulation note ${escapeHtml(item.title)}" />
        <div class="sim-ticks" aria-hidden="true">
          ${[1,2,3,4,5,6].map((n) => {
            const left = ((n - 1) / 5) * 100;
            const key = (n === 3 || n === 4) ? ' is-key' : '';
            return `<div class="sim-tick${key}" style="left:${left}%;"><span class="sim-tick-mark"></span><span class="sim-tick-label">${n}.0</span></div>`;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}
