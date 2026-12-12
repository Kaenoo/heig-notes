export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function parseCoef(raw) {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : 0;
  const s = String(raw).trim().replace(',', '.');
  if (!s) return 0;
  if (s.endsWith('%')) {
    const n = parseFloat(s.slice(0, -1));
    return Number.isFinite(n) && n > 0 ? n / 100 : 0;
  }
  if (s.includes('/')) {
    const parts = s.split('/');
    if (parts.length === 2) {
      const a = parseFloat(parts[0].trim());
      const b = parseFloat(parts[1].trim());
      if (Number.isFinite(a) && Number.isFinite(b) && b !== 0 && a > 0) return a / b;
    }
    return 0;
  }
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function round10(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return Math.round((v + 1e-9) * 10) / 10;
}

export function fmt(v, d = 1) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(d);
}

export function gradeColor(g, thresh = 4.0, compThresh = 3.0) {
  if (g === null || g === undefined || !Number.isFinite(g)) return 'var(--text-muted)';
  if (g + 1e-9 >= thresh) return 'var(--good)';
  if (g + 1e-9 >= compThresh) return 'var(--warn)';
  return 'var(--bad)';
}

export function getGradeValue(item, simMap) {
  if (item.grade !== null && item.grade !== '' && item.grade !== undefined) {
    const n = Number(item.grade);
    return Number.isFinite(n) ? n : null;
  }
  if (simMap && simMap[item.id] !== undefined) {
    const n = Number(simMap[item.id]);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function calcSection(grades, mode, simMap = null) {
  const equalMode = mode === 'equal';
  let sumW = 0;
  let sumCoefTotal = 0;
  let sumCoefGraded = 0;
  let pendingCount = 0;

  for (const item of grades || []) {
    const c = equalMode ? 1 : parseCoef(item.coef);
    if (c <= 0) continue;
    const g = getGradeValue(item, simMap);
    sumCoefTotal += c;
    if (g === null) {
      pendingCount++;
      continue;
    }
    sumW += g * c;
    sumCoefGraded += c;
  }

  const rawAvg = sumCoefGraded > 0 ? sumW / sumCoefGraded : null;
  const avg = rawAvg !== null ? round10(rawAvg) : null;

  let enteredPct = 0;
  if (sumCoefTotal > 0) {
    if (equalMode) {
      const n = (grades || []).length;
      const gradedCount = n - pendingCount;
      enteredPct = n > 0 ? Math.round((gradedCount / n) * 100) : 0;
    } else if (sumCoefTotal <= 1.001) {
      enteredPct = Math.round(sumCoefGraded * 100);
    } else {
      enteredPct = Math.round((sumCoefGraded / sumCoefTotal) * 100);
    }
  }

  return {
    avg,
    rawAvg,
    sumCoefTotal,
    sumCoefGraded,
    pendingCount,
    enteredPct,
    remainingPct: Math.max(0, 100 - enteredPct),
  };
}

export function calcUnit(unit, simMap = null) {
  const course = calcSection(unit.courseGrades || [], unit.courseMode || 'different', simMap);
  const lab = calcSection(unit.labGrades || [], unit.labMode || 'equal', simMap);
  const exam = calcSection(unit.examGrades || [], unit.examMode || 'equal', simMap);

  const cw = Number(unit.courseWeight) || 0;
  const lw = Number(unit.labWeight) || 0;
  const ew = Number(unit.examWeight) || 0;
  const sumWeight = cw + lw + ew;

  let exact = null;
  let sumW = 0;
  let sumUsed = 0;
  // Each section average is already rounded to 0.1 before being weighted into unit.
  if (course.avg !== null && cw > 0) { sumW += course.avg * cw; sumUsed += cw; }
  if (lab.avg !== null && lw > 0) { sumW += lab.avg * lw; sumUsed += lw; }
  if (exam.avg !== null && ew > 0) { sumW += exam.avg * ew; sumUsed += ew; }
  if (sumUsed > 0) exact = sumW / sumUsed;

  const rounded = exact !== null ? round10(exact) : null;
  const pendingCount = course.pendingCount + lab.pendingCount + exam.pendingCount;

  return { exact, rounded, pendingCount, course, lab, exam, sumWeight };
}

export function round05(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return Math.round((v + 1e-9) * 2) / 2;
}

export function calcModule(mod, simMap = null) {
  let sumW = 0;
  let sumWeight = 0;
  let totalPending = 0;
  const unitResults = {};
  const compThresh = Number(mod.compThreshold ?? 3.0);
  const passThresh = Number(mod.passThreshold ?? 4.0);
  const isCompleted = mod?.completed === true;

  let gradedWeight = 0;
  for (const unit of mod.units || []) {
    const res = calcUnit(unit, simMap);
    unitResults[unit.id] = res;
    totalPending += res.pendingCount;
    const w = Number(unit.weight) || 0;
    sumWeight += w;
    // Module average is computed from unit grades rounded to the tenth (GAPS).
    if (res.rounded !== null) {
      sumW += res.rounded * w;
      gradedWeight += w;
    }
  }

  // exact = weighted average based on rounded unit grades (before 0.5 module rounding).
  const exact = gradedWeight > 0 ? sumW / gradedWeight : null;
  const rounded05 = exact !== null ? round05(exact) : null;
  const rounded10 = exact !== null ? round10(exact) : null; // legacy alias (kept for safety)

  let failedComp = false;
  if (exact !== null && (mod.units || []).length > 0) {
    for (const unit of mod.units || []) {
      const u = unitResults[unit.id];
      // Compensation threshold is compared against the unit grade rounded to the tenth.
      if (u.rounded !== null && u.rounded + 1e-9 < compThresh) {
        failedComp = true;
        break;
      }
    }
  }

  const passesValidation = rounded05 !== null && rounded05 + 1e-9 >= passThresh && !failedComp;

  let status = 'EN_ATTENTE';
  let statusLabel = 'Aucune note';
  let statusTone = 'neutral';

  if (exact === null) {
    status = 'EN_ATTENTE';
    statusLabel = 'Aucune note';
    statusTone = 'neutral';
  } else if (!isCompleted) {
    // A non-completed module can NEVER be "Validé".
    if (passesValidation) {
      status = 'EN_COURS';
      statusLabel = 'En cours';
      statusTone = 'warn';
    } else {
      status = 'A_RISQUE';
      statusLabel = failedComp ? 'En cours · À risque' : 'En cours · Sous seuil';
      statusTone = failedComp ? 'bad' : 'warn';
    }
  } else {
    // Completed module: definitive result.
    if (failedComp) {
      status = 'ECHEC_COMP';
      statusLabel = 'Comp. impossible (< 3.0)';
      statusTone = 'bad';
    } else if (passesValidation) {
      status = 'VALIDE';
      statusLabel = 'Validé';
      statusTone = 'good';
    } else {
      status = 'ECHEC';
      statusLabel = 'Échec';
      statusTone = 'bad';
    }
  }

  return {
    exact,
    rounded05,
    rounded10,
    status,
    statusLabel,
    statusTone,
    failedComp,
    totalPending,
    unitResults,
    compThresh,
    passThresh,
    isCompleted,
    passesValidation,
  };
}

export function calcMinRequiredForGrade(mod, unit, item, simMap = null, targetModGrade = 4.0) {
  const compThresh = Number(mod.compThreshold ?? 3.0);

  function test(g) {
    const tmp = Object.assign({}, simMap || {});
    tmp[item.id] = g;
    return {
      unitRes: calcUnit(unit, tmp),
      modRes: calcModule(mod, tmp),
    };
  }

  function findMin(pred) {
    const t6 = test(6.0);
    if (!pred(t6)) return { state: 'impossible' };
    const t1 = test(1.0);
    if (pred(t1)) return { state: 'acquired', value: 1.0 };
    for (let i = 11; i <= 60; i++) {
      const val = i / 10;
      if (pred(test(val))) return { state: 'needed', value: val };
    }
    return { state: 'impossible' };
  }

  // Compensation is checked against the unit grade rounded to the tenth.
  const unitComp = findMin(({ unitRes }) => unitRes.rounded !== null && unitRes.rounded + 1e-9 >= compThresh);
  // Module validation: final module rounded to 0.5 reaches target AND unit is not below compensation.
  const modVal = findMin(({ unitRes, modRes }) =>
    modRes.rounded05 !== null
    && modRes.rounded05 + 1e-9 >= targetModGrade
    && unitRes.rounded !== null
    && unitRes.rounded + 1e-9 >= compThresh
  );

  return { modVal, unitComp };
}

export function formatMin(res) {
  if (!res) return '—';
  if (res.state === 'acquired') return 'Déjà acquis';
  if (res.state === 'impossible') return 'Impossible';
  return `≥ ${res.value.toFixed(1)}`;
}

export function minStateColor(res) {
  if (!res) return 'var(--text-muted)';
  if (res.state === 'acquired') return 'var(--good)';
  if (res.state === 'impossible') return 'var(--bad)';
  return 'var(--accent)';
}
