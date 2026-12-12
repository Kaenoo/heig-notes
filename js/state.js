export const STORAGE_KEY = 'heig_vd_grades_v3';

export const THEMES = [
  { id: 'espresso', label: 'Espresso', color: '#f2ae91' },
  { id: 'sable', label: 'Sable & Crème', color: '#c57b57' },
  { id: 'sauge', label: 'Sauge', color: '#9db8a0' },
  { id: 'clair', label: 'Clair Épuré', color: '#2563eb' },
  { id: 'minuit', label: 'Minuit', color: '#7aa2ff' },
];

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

export function createEmptyState() {
  return {
    version: 4,
    theme: 'espresso',
    activeYearId: 'y1',
    activeSemesterId: 's1',
    activeView: 'overview',
    years: [
      {
        id: 'y1',
        name: '1A',
        semesters: [
          { id: 's1', name: 'S1', modules: [] },
          { id: 's2', name: 'S2', modules: [] },
        ],
      },
      {
        id: 'y2',
        name: '2A',
        semesters: [
          { id: 's3', name: 'S3', modules: [] },
          { id: 's4', name: 'S4', modules: [] },
        ],
      },
      {
        id: 'y3',
        name: '3A',
        semesters: [
          { id: 's5', name: 'S5', modules: [] },
          { id: 's6', name: 'S6', modules: [] },
        ],
      },
    ],
  };
}

export function migrateState(obj) {
  const base = createEmptyState();
  const migrated = {
    ...base,
    ...obj,
    version: 4,
    theme: typeof obj?.theme === 'string' ? obj.theme : base.theme,
    activeYearId: obj?.activeYearId || base.activeYearId,
    activeSemesterId: obj?.activeSemesterId || base.activeSemesterId,
    activeView: ['overview', 'modules', 'simulator', 'rules'].includes(obj?.activeView) ? obj.activeView : base.activeView,
    years: Array.isArray(obj?.years) && obj.years.length > 0 ? obj.years : base.years,
  };

  for (const y of migrated.years) {
    if (!y.id) y.id = uid('y');
    if (!y.name) y.name = 'Année';
    if (y.label && !String(y.name).includes(y.label)) y.name = `${y.name} (${y.label})`;
    if (!Array.isArray(y.semesters)) y.semesters = [];

    // HEIG-VD: max 3 semesters/year (incl. HES d'été)
    y.semesters = y.semesters.slice(0, 3);

    for (const s of y.semesters) {
      if (!s.id) s.id = uid('s');
      if (!s.name) s.name = 'Semestre';
      if (s.label && !String(s.name).includes(s.label)) s.name = `${s.name} (${s.label})`;
      if (!Array.isArray(s.modules)) s.modules = [];

      for (const m of s.modules) {
        if (!m.id) m.id = uid('mod');
        if (m.compThreshold === undefined) m.compThreshold = 3.0;
        if (m.passThreshold === undefined) m.passThreshold = 4.0;
        if (m.completed === undefined) m.completed = false;
        if (!Array.isArray(m.units)) m.units = [];

        for (const u of m.units) {
          if (!u.id) u.id = uid('unit');
          if (!Array.isArray(u.courseGrades)) u.courseGrades = [];
          if (!Array.isArray(u.labGrades)) u.labGrades = [];
          if (!Array.isArray(u.examGrades)) u.examGrades = [];
          if (!u.courseMode) u.courseMode = 'different';
          if (!u.labMode) u.labMode = 'equal';
          if (!u.examMode) u.examMode = 'equal';
          if (u.courseLocked === undefined) u.courseLocked = false;
          if (u.labLocked === undefined) u.labLocked = false;
          if (u.examLocked === undefined) u.examLocked = false;
          if (u.examWeight === undefined || u.examWeight === null || u.examWeight === '') u.examWeight = 0;
          if (u.courseWeight === undefined || u.courseWeight === null || u.courseWeight === '') u.courseWeight = 0;
          if (u.labWeight === undefined || u.labWeight === null || u.labWeight === '') u.labWeight = 0;
          for (const g of [...u.courseGrades, ...u.labGrades, ...u.examGrades]) {
            if (!g.id) g.id = uid('g');
            if (g.coef === undefined) g.coef = '1';
            if (g.grade === undefined) g.grade = null;
            if (g.classAvg === undefined) g.classAvg = null;
            if (g.date === undefined) g.date = '';
          }
        }
      }
    }
  }

  // Repair active pointers
  if (!migrated.years.find((y) => y.id === migrated.activeYearId)) {
    migrated.activeYearId = migrated.years[0]?.id || null;
  }
  const activeY = migrated.years.find((y) => y.id === migrated.activeYearId) || migrated.years[0];
  if (activeY && !activeY.semesters.find((s) => s.id === migrated.activeSemesterId)) {
    migrated.activeSemesterId = activeY.semesters[0]?.id || null;
  }
  if (!migrated.activeSemesterId) {
    migrated.activeSemesterId = migrated.years[0]?.semesters[0]?.id || null;
  }
  if (!THEMES.some((t) => t.id === migrated.theme)) migrated.theme = base.theme;
  return migrated;
}

export function validateSchema(obj) {
  return obj && typeof obj === 'object' && Array.isArray(obj.years);
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function createAppState() {
  let state = createEmptyState();
  let simGrades = {};
  let expandedUnits = {};
  let simFilterModuleId = 'ALL';
  let simTargetGrade = 4.0;
  let currentView = 'modules';
  const listeners = new Set();

  function notify() {
    for (const fn of listeners) fn(getSnapshot());
  }

  function getSnapshot() {
    return {
      state,
      simGrades,
      expandedUnits,
      simFilterModuleId,
      simTargetGrade,
      currentView,
    };
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function setState(next, { silent = false } = {}) {
    state = next;
    currentView = state.activeView || 'modules';
    if (!silent) notify();
  }

  function patchState(mutator, { silent = false } = {}) {
    mutator(state);
    if (!silent) notify();
  }

  function replaceState(next, { silent = false } = {}) {
    state = next;
    currentView = next.activeView || 'modules';
    if (!silent) notify();
  }

  function resetTransient() {
    simGrades = {};
  }

  function getState() { return state; }
  function getSimGrades() { return simGrades; }
  function getExpandedUnits() { return expandedUnits; }
  function getSimFilterModuleId() { return simFilterModuleId; }
  function getSimTargetGrade() { return simTargetGrade; }
  function getCurrentView() { return currentView; }

  function setSimGrade(itemId, value, { silent = false } = {}) {
    simGrades = { ...simGrades, [itemId]: value };
    if (!silent) notify();
  }
  function clearSimGrade(itemId, { silent = false } = {}) {
    if (!(itemId in simGrades)) return;
    const next = { ...simGrades };
    delete next[itemId];
    simGrades = next;
    if (!silent) notify();
  }
  function clearAllSimGrades() {
    if (Object.keys(simGrades).length === 0) return;
    simGrades = {};
    notify();
  }
  function setSimGradesMap(next) {
    simGrades = { ...next };
    notify();
  }

  function setExpanded(unitId, value) {
    expandedUnits = { ...expandedUnits, [unitId]: value };
  }
  function toggleExpanded(unitId) {
    expandedUnits = { ...expandedUnits, [unitId]: !expandedUnits[unitId] };
    notify();
  }
  function setExpandedUnitsMap(next) {
    expandedUnits = { ...next };
  }

  function setSimFilterModuleId(next) {
    simFilterModuleId = next;
    notify();
  }
  function setSimTargetGrade(next) {
    simTargetGrade = next;
    notify();
  }
  function setCurrentView(next) {
    currentView = next;
    state.activeView = next;
    notify();
  }

  function resetToEmpty() {
    state = createEmptyState();
    simGrades = {};
    expandedUnits = {};
    simFilterModuleId = 'ALL';
    simTargetGrade = 4.0;
    currentView = 'modules';
    notify();
  }

  function importFresh(nextState) {
    state = nextState;
    simGrades = {};
    expandedUnits = {};
    simFilterModuleId = 'ALL';
    currentView = state.activeView || 'modules';
    notify();
  }

  return {
    subscribe,
    getSnapshot,
    getState,
    getSimGrades,
    getExpandedUnits,
    getSimFilterModuleId,
    getSimTargetGrade,
    getCurrentView,
    setState,
    patchState,
    replaceState,
    resetTransient,
    setSimGrade,
    clearSimGrade,
    clearAllSimGrades,
    setSimGradesMap,
    setExpanded,
    toggleExpanded,
    setExpandedUnitsMap,
    setSimFilterModuleId,
    setSimTargetGrade,
    setCurrentView,
    resetToEmpty,
    importFresh,
    cloneState: () => clone(state),
  };
}

export const app = createAppState();

export function getActiveYear(state = app.getState()) {
  return state.years.find((y) => y.id === state.activeYearId) || state.years[0] || null;
}

export function getActiveSemester(state = app.getState()) {
  const y = getActiveYear(state);
  return y?.semesters.find((s) => s.id === state.activeSemesterId) || y?.semesters[0] || null;
}

export function findModuleRef(modId, state = app.getState()) {
  for (const y of state.years) {
    for (const s of y.semesters) {
      const m = (s.modules || []).find((x) => x.id === modId);
      if (m) return { year: y, semester: s, module: m };
    }
  }
  return null;
}

export function getNextSemesterNumber(state = app.getState()) {
  let maxN = 0;
  for (const y of state.years) {
    for (const s of y.semesters) {
      const m = String(s.name || '').match(/(\d+)/);
      if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
    }
  }
  return maxN + 1;
}

export function ensureActiveSelection(state = app.getState()) {
  if (!state.years.find((y) => y.id === state.activeYearId)) {
    state.activeYearId = state.years[0]?.id || null;
  }
  const y = getActiveYear(state);
  if (y && !y.semesters.find((s) => s.id === state.activeSemesterId)) {
    state.activeSemesterId = y.semesters[0]?.id || null;
  }
  if (!state.activeSemesterId) state.activeSemesterId = state.years[0]?.semesters[0]?.id || null;
  if (!['overview', 'modules', 'simulator', 'rules'].includes(state.activeView)) state.activeView = 'modules';
}
