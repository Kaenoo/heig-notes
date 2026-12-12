import { app } from '../state.js';
import { calcModule, fmt, gradeColor, escapeHtml } from '../calculator.js';

function computeGlobalStats(state, simMap = null) {
  let ectsTotal = 0;
  let ectsValidated = 0;
  let modulesTotal = 0;
  let modulesPassed = 0;
  let modulesInProgress = 0;
  let unitsTotal = 0;

  for (const y of state.years || []) {
    for (const s of y.semesters || []) {
      for (const m of s.modules || []) {
        modulesTotal++;
        unitsTotal += (m.units || []).length;
        const e = Number(m.ects) || 0;
        ectsTotal += e;
        const res = calcModule(m, simMap);
        if (res.status === 'VALIDE') {
          modulesPassed++;
          ectsValidated += e;
        } else if (res.status === 'EN_COURS') {
          modulesInProgress++;
          // If already passing validation rule while in progress, count ECTS as on-track/validated display?
          // The KPI label says "ECTS validés" (finished & validated). Keep strict for "validés".
        }
      }
    }
  }

  return { ectsTotal, ectsValidated, modulesTotal, modulesPassed, modulesInProgress, unitsTotal };
}

function computeYearStats(year, simMap = null) {
  let modulesCount = 0;
  let ectsTotal = 0;
  let ectsAcquired = 0;
  let sumWeighted = 0;
  let sumEcts = 0;
  const semestersCount = (year.semesters || []).length;

  for (const s of year.semesters || []) {
    for (const m of s.modules || []) {
      modulesCount++;
      const e = Number(m.ects) || 0;
      ectsTotal += e;
      const res = calcModule(m, simMap);
      if (res.status === 'VALIDE') {
        ectsAcquired += e;
      }
      if (res.rounded05 !== null && e > 0) {
        sumWeighted += res.rounded05 * e;
        sumEcts += e;
      }
    }
  }

  // exact weighted average by ECTS (using exact module averages)
  let exactWeighted = null;
  let exactSumW = 0;
  let exactSumEcts = 0;
  for (const s of year.semesters || []) {
    for (const m of s.modules || []) {
      const e = Number(m.ects) || 0;
      const res = calcModule(m, simMap);
      if (res.exact !== null && e > 0) {
        exactSumW += res.exact * e;
        exactSumEcts += e;
      }
    }
  }
  if (exactSumEcts > 0) exactWeighted = exactSumW / exactSumEcts;

  const rounded05 = sumEcts > 0 ? (Math.round(((sumWeighted / sumEcts) + 1e-9) * 2) / 2) : null;
  // But better compute from exact weighted average then round to 0.5 for consistency
  const yearRounded05 = exactWeighted !== null ? (Math.round((exactWeighted + 1e-9) * 2) / 2) : null;

  return {
    semestersCount,
    modulesCount,
    yearRounded05,
    exactWeighted,
    ectsAcquired,
    ectsTotal,
  };
}

function progressBar(value, total, color = 'var(--accent)') {
  const pct = total > 0 ? Math.max(0, Math.min(100, (value / total) * 100)) : 0;
  return `
    <div class="w-full h-2 rounded-full overflow-hidden" style="background-color: var(--border);">
      <div class="h-full rounded-full transition-all" style="width: ${pct}%; background-color: ${color};"></div>
    </div>
  `;
}

function miniProgress(value, total) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (value / total) * 100)) : 0;
  return `
    <div class="w-20 sm:w-24 h-1.5 rounded-full overflow-hidden" style="background-color: var(--border);">
      <div class="h-full rounded-full" style="width: ${pct}%; background-color: var(--accent);"></div>
    </div>
  `;
}

export function renderOverview() {
  const state = app.getState();
  const simGrades = app.getSimGrades();
  const simMap = Object.keys(simGrades).length > 0 ? simGrades : null;
  const g = computeGlobalStats(state, simMap);

  const yearRows = (state.years || []).map((y) => {
    const ys = computeYearStats(y, simMap);
    const avgColor = gradeColor(ys.yearRounded05);
    return { year: y, ys, avgColor };
  });

  return `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 class="text-lg sm:text-xl font-bold tracking-tight">Vue d'ensemble</h1>
          <p class="text-xs sm:text-sm mt-1" style="color: var(--text-muted);">Suivi global de tes années, modules et crédits ECTS.</p>
        </div>
      </div>

      <!-- Global KPIs -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div class="t-card rounded-2xl p-4 sm:p-5">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="text-[11px] font-semibold uppercase tracking-wider" style="color: var(--text-muted);">ECTS validés</div>
              <div class="mt-2 flex items-baseline gap-1.5">
                <span class="text-2xl font-extrabold" style="color: var(--accent);">${g.ectsValidated}</span>
                <span class="text-sm font-semibold" style="color: var(--text-muted);">/ ${g.ectsTotal}</span>
              </div>
            </div>
            <div class="w-9 h-9 rounded-xl flex items-center justify-center text-sm" style="background-color: var(--accent-soft); color: var(--accent);">🎓</div>
          </div>
          <div class="mt-3">${progressBar(g.ectsValidated, g.ectsTotal, 'var(--accent)')}</div>
          <div class="mt-2 text-[11px]" style="color: var(--text-faint);">Modules terminés & validés sur le total défini</div>
        </div>

        <div class="t-card rounded-2xl p-4 sm:p-5">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="text-[11px] font-semibold uppercase tracking-wider" style="color: var(--text-muted);">Modules réussis</div>
              <div class="mt-2 flex items-baseline gap-1.5">
                <span class="text-2xl font-extrabold" style="color: var(--good);">${g.modulesPassed}</span>
                <span class="text-sm font-semibold" style="color: var(--text-muted);">/ ${g.modulesTotal}</span>
              </div>
            </div>
            <div class="w-9 h-9 rounded-xl flex items-center justify-center text-sm" style="background-color: var(--good-soft); color: var(--good);">✓</div>
          </div>
          <div class="mt-3">${progressBar(g.modulesPassed, g.modulesTotal, 'var(--good)')}</div>
          <div class="mt-2 text-[11px]" style="color: var(--text-faint);">${g.modulesInProgress} module${g.modulesInProgress > 1 ? 's' : ''} en cours</div>
        </div>

        <div class="t-card rounded-2xl p-4 sm:p-5">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="text-[11px] font-semibold uppercase tracking-wider" style="color: var(--text-muted);">Modules</div>
              <div class="mt-2 flex items-baseline gap-1.5">
                <span class="text-2xl font-extrabold">${g.modulesTotal}</span>
                <span class="text-sm font-semibold" style="color: var(--text-muted);">au total</span>
              </div>
            </div>
            <div class="w-9 h-9 rounded-xl flex items-center justify-center text-sm" style="background-color: var(--bg-nested); border: 1px solid var(--border);">📚</div>
          </div>
          <div class="mt-3 h-2"></div>
          <div class="mt-2 text-[11px]" style="color: var(--text-faint);">${g.unitsTotal} unité${g.unitsTotal > 1 ? 's' : ''}</div>
        </div>
      </div>

      <!-- Years recap -->
      <div class="t-card rounded-2xl overflow-hidden">
        <div class="p-4 sm:p-5 border-b flex items-center justify-between gap-3" style="border-color: var(--border);">
          <div>
            <h2 class="text-base font-bold">Récapitulatif des années</h2>
            <p class="text-xs mt-1" style="color: var(--text-muted);">Clique sur une année pour ouvrir ses modules.</p>
          </div>
        </div>

        <!-- Desktop table -->
        <div class="hidden sm:block overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="text-left text-[11px] uppercase tracking-wider" style="color: var(--text-faint); background-color: var(--bg-nested);">
                <th class="px-4 sm:px-5 py-3 font-semibold">Année</th>
                <th class="px-4 py-3 font-semibold">Semestres</th>
                <th class="px-4 py-3 font-semibold">Modules</th>
                <th class="px-4 py-3 font-semibold">Moyenne</th>
                <th class="px-4 py-3 font-semibold">ECTS</th>
                <th class="px-4 sm:px-5 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y" style="border-color: var(--border);">
              ${yearRows.length === 0 ? `
                <tr><td colspan="6" class="px-5 py-8 text-center text-xs" style="color: var(--text-muted);">Aucune année. Ajoute ta première année pour commencer.</td></tr>
              ` : yearRows.map(({ year, ys, avgColor }) => `
                <tr class="hover:bg-[var(--bg-hover)] transition cursor-pointer" data-action="open-year" data-year-id="${year.id}">
                  <td class="px-4 sm:px-5 py-3.5">
                    <div class="flex items-center gap-3">
                      <div class="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0" style="background-color: var(--accent-soft); color: var(--accent);">
                        ${escapeHtml(year.name.slice(0, 3))}
                      </div>
                      <div class="min-w-0">
                        <div class="font-semibold truncate">${escapeHtml(year.name)}</div>
                        <div class="text-[11px]" style="color: var(--text-faint);">Année d'études</div>
                      </div>
                    </div>
                  </td>
                  <td class="px-4 py-3.5" style="color: var(--text-muted);">${ys.semestersCount}</td>
                  <td class="px-4 py-3.5" style="color: var(--text-muted);">${ys.modulesCount}</td>
                  <td class="px-4 py-3.5">
                    <div class="font-bold" style="color: ${avgColor};">${ys.yearRounded05 !== null ? ys.yearRounded05.toFixed(1) : '—'}</div>
                    <div class="text-[11px]" style="color: var(--text-faint);">${ys.exactWeighted !== null ? ys.exactWeighted.toFixed(2) : '—'}</div>
                  </td>
                  <td class="px-4 py-3.5">
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-medium whitespace-nowrap" style="color: var(--text-muted);">${ys.ectsAcquired} / ${ys.ectsTotal}</span>
                      ${miniProgress(ys.ectsAcquired, ys.ectsTotal)}
                    </div>
                  </td>
                  <td class="px-4 sm:px-5 py-3.5">
                    <div class="flex items-center justify-end gap-1.5">
                      <button type="button" data-action="edit-year" data-year-id="${year.id}" class="t-btn-subtle icon-btn rounded-xl" title="Modifier l'année" aria-label="Modifier l'année ${escapeHtml(year.name)}" style="color: var(--text-muted);">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                      </button>
                      <button type="button" data-action="confirm-delete-year" data-year-id="${year.id}" class="t-btn-subtle icon-btn rounded-xl" title="Supprimer l'année" aria-label="Supprimer l'année ${escapeHtml(year.name)}" style="color: var(--bad);">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                      </button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <!-- Mobile cards -->
        <div class="sm:hidden divide-y" style="border-color: var(--border);">
          ${yearRows.length === 0 ? `
            <div class="px-4 py-8 text-center text-xs" style="color: var(--text-muted);">Aucune année. Ajoute ta première année pour commencer.</div>
          ` : yearRows.map(({ year, ys, avgColor }) => `
            <div class="p-4 space-y-3 cursor-pointer" data-action="open-year" data-year-id="${year.id}">
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold shrink-0" style="background-color: var(--accent-soft); color: var(--accent);">
                    ${escapeHtml(year.name.slice(0, 3))}
                  </div>
                  <div class="min-w-0">
                    <div class="font-semibold truncate">${escapeHtml(year.name)}</div>
                    <div class="text-[11px]" style="color: var(--text-faint);">${ys.semestersCount} semestre${ys.semestersCount > 1 ? 's' : ''} · ${ys.modulesCount} module${ys.modulesCount > 1 ? 's' : ''}</div>
                  </div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <button type="button" data-action="edit-year" data-year-id="${year.id}" class="t-btn-subtle icon-btn rounded-xl" title="Modifier" aria-label="Modifier l'année ${escapeHtml(year.name)}" style="color: var(--text-muted);">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                  </button>
                  <button type="button" data-action="confirm-delete-year" data-year-id="${year.id}" class="t-btn-subtle icon-btn rounded-xl" title="Supprimer" aria-label="Supprimer l'année ${escapeHtml(year.name)}" style="color: var(--bad);">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                  </button>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2 text-xs">
                <div class="t-nested rounded-xl p-2.5">
                  <div style="color: var(--text-faint);">Moyenne</div>
                  <div class="mt-0.5 font-bold" style="color: ${avgColor};">${ys.yearRounded05 !== null ? ys.yearRounded05.toFixed(1) : '—'} <span class="font-normal" style="color: var(--text-faint);">(${ys.exactWeighted !== null ? ys.exactWeighted.toFixed(2) : '—'})</span></div>
                </div>
                <div class="t-nested rounded-xl p-2.5">
                  <div style="color: var(--text-faint);">ECTS</div>
                  <div class="mt-0.5 font-semibold" style="color: var(--text-main);">${ys.ectsAcquired} / ${ys.ectsTotal}</div>
                  <div class="mt-1.5">${miniProgress(ys.ectsAcquired, ys.ectsTotal)}</div>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div>
        <button type="button" data-action="new-year" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold">+ Ajouter une année</button>
      </div>
    </div>
  `;
}
