import { app, getActiveYear, getActiveSemester } from '../state.js';
import { calcModule, fmt, gradeColor, escapeHtml } from '../calculator.js';

export function renderKPIStrip() {
  const state = app.getState();
  const sem = getActiveSemester(state);
  const year = getActiveYear(state);
  const mods = sem ? (sem.modules || []) : [];
  const simGrades = app.getSimGrades();
  const simMap = Object.keys(simGrades).length > 0 ? simGrades : null;

  let ectsSemTotal = 0;
  let ectsAcquis = 0;
  let ectsEnCours = 0;
  let sumW = 0;
  let sumEcts = 0;
  let pendingEvals = 0;
  let failCount = 0;

  for (const m of mods) {
    const res = calcModule(m, simMap);
    const e = Number(m.ects) || 0;
    ectsSemTotal += e;
    pendingEvals += res.totalPending;

    if (res.status === 'VALIDE') ectsAcquis += e;
    else if (res.status === 'EN_COURS') {
      // Count as "en cours" for display, but if it already passes validation rule, count as on-track.
      if (res.rounded05 !== null && res.rounded05 + 1e-9 >= res.passThresh && !res.failedComp) ectsEnCours += e;
    } else if (res.status === 'ECHEC' || res.status === 'ECHEC_COMP') failCount++;

    if (res.rounded05 !== null && e > 0) {
      sumW += res.rounded05 * e;
      sumEcts += e;
    }
  }

  let ectsYearValid = 0;
  if (year) {
    for (const s of year.semesters || []) {
      for (const m of (s.modules || [])) {
        const r = calcModule(m, simMap);
        const passes = r.rounded05 !== null && r.rounded05 + 1e-9 >= r.passThresh && !r.failedComp;
        if (r.status === 'VALIDE' || (r.status === 'EN_COURS' && passes)) ectsYearValid += Number(m.ects) || 0;
      }
    }
  }

  const semAvg = sumEcts > 0 ? sumW / sumEcts : null;
  const passLabel = mods.length === 0 ? 'Aucun module' : failCount === 0 ? 'En voie de réussite' : `${failCount} module(s) à risque`;
  const passColor = mods.length === 0 ? 'var(--text-muted)' : failCount === 0 ? 'var(--good)' : 'var(--bad)';

  return `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div class="t-card rounded-2xl p-4 min-w-0">
        <div class="text-[11px] font-semibold uppercase tracking-wider truncate" style="color: var(--text-muted);">Moyenne ${sem ? escapeHtml(sem.name) : ''}</div>
        <div class="mt-1.5 flex items-baseline gap-1.5">
          <span class="text-2xl font-extrabold" style="color: ${gradeColor(semAvg)};">${fmt(semAvg, 2)}</span>
          <span class="text-xs" style="color: var(--text-faint);">/ 6.00</span>
        </div>
      </div>

      <div class="t-card rounded-2xl p-4 min-w-0">
        <div class="text-[11px] font-semibold uppercase tracking-wider" style="color: var(--text-muted);">Crédits ECTS</div>
        <div class="mt-1.5 flex items-baseline gap-1.5 flex-wrap">
          <span class="text-2xl font-extrabold" style="color: var(--accent);">${ectsAcquis + ectsEnCours}</span>
          <span class="text-xs" style="color: var(--text-muted);">/ ${ectsSemTotal} (${ectsAcquis} acquis)</span>
        </div>
        <div class="text-[11px] mt-0.5" style="color: var(--text-faint);">Cumul année : ${ectsYearValid} ECTS</div>
      </div>

      <div class="t-card rounded-2xl p-4 min-w-0">
        <div class="text-[11px] font-semibold uppercase tracking-wider" style="color: var(--text-muted);">Statut de passage</div>
        <div class="mt-2 text-sm font-bold leading-snug" style="color: ${passColor};">${passLabel}</div>
        <div class="text-[11px] mt-0.5" style="color: var(--text-faint);">${Object.keys(simGrades).length > 0 ? 'Mode simulation actif' : 'Basé sur vos notes actuelles'}</div>
      </div>

      <div class="t-card rounded-2xl p-4 min-w-0">
        <div class="text-[11px] font-semibold uppercase tracking-wider" style="color: var(--text-muted);">Évaluations à venir</div>
        <div class="mt-1.5 flex items-baseline gap-1.5">
          <span class="text-2xl font-extrabold">${pendingEvals}</span>
          <span class="text-xs" style="color: var(--text-muted);">restante${pendingEvals > 1 ? 's' : ''}</span>
        </div>
      </div>
    </div>
  `;
}
