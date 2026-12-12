import { STORAGE_KEY, app, migrateState, validateSchema, createEmptyState, ensureActiveSelection, getActiveSemester } from './state.js';
import { showToast } from './ui/toast.js';

const PREFS_KEY = 'heig_vd_ui_prefs_v1';

function isQuotaError(err) {
  return (
    err &&
    (err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22 ||
      err.code === 1014)
  );
}

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (err) {
    console.warn('localStorage read error:', err);
    showToast('Stockage local indisponible (navigation privée ou accès bloqué).', 'bad');
    return null;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.error('localStorage save error:', err);
    if (isQuotaError(err)) {
      showToast('Espace de stockage saturé : impossible de sauvegarder. Exportez vos données.', 'bad');
    } else {
      showToast('Impossible de sauvegarder localement (mode privé ou stockage bloqué).', 'bad');
    }
    return false;
  }
}

export function loadState() {
  const raw = safeGet(STORAGE_KEY);
  if (!raw) {
    const empty = createEmptyState();
    ensureActiveSelection(empty);
    return empty;
  }
  try {
    const parsed = JSON.parse(raw);
    if (!validateSchema(parsed)) throw new Error('invalid');
    const migrated = migrateState(parsed);
    ensureActiveSelection(migrated);
    return migrated;
  } catch (err) {
    console.warn('Invalid stored state, fallback to empty:', err);
    showToast('Données locales corrompues : réinitialisation à un état vide.', 'bad');
    const empty = createEmptyState();
    ensureActiveSelection(empty);
    // Don't overwrite immediately; user might export from another tab? But corrupted means unusable.
    return empty;
  }
}

export function saveState(state = app.getState()) {
  return safeSet(STORAGE_KEY, JSON.stringify(state));
}

export function loadPrefs() {
  const raw = safeGet(PREFS_KEY);
  if (!raw) return null;
  try {
    const prefs = JSON.parse(raw);
    if (!prefs || typeof prefs !== 'object') return null;
    return prefs;
  } catch {
    return null;
  }
}

export function savePrefs() {
  const prefs = {
    version: 1,
    expandedUnits: app.getExpandedUnits(),
    simFilterModuleId: app.getSimFilterModuleId(),
    simTargetGrade: app.getSimTargetGrade(),
  };
  safeSet(PREFS_KEY, JSON.stringify(prefs));
}


export function exportJSON() {
  const state = app.cloneState();
  // Keep export clean and compatible (academic state only)
  const exportObj = {
    version: 4,
    theme: state.theme,
    activeYearId: state.activeYearId,
    activeSemesterId: state.activeSemesterId,
    years: state.years,
  };
  const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'mes-notes-heig-vd.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Sauvegarde JSON téléchargée', 'good');
}

function autoExpandFirstUnit(state) {
  const activeSem = getActiveSemester(state);
  const firstUnit = activeSem?.modules?.[0]?.units?.[0];
  if (firstUnit) {
    app.setExpanded(firstUnit.id, true);
  }
}

export async function importJSONFile(file) {
  if (!file) return false;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!validateSchema(parsed)) throw new Error('Schéma JSON invalide');
    const migrated = migrateState(parsed);
    ensureActiveSelection(migrated);
    app.importFresh(migrated);
    autoExpandFirstUnit(migrated);
    saveState(migrated);
    savePrefs();
    applyThemeToDocument(migrated.theme);
    showToast('Données importées avec succès', 'good');
    return true;
  } catch (err) {
    console.error('Import error:', err);
    showToast('Fichier JSON invalide', 'bad');
    return false;
  }
}

export function bindImportInput(onAfterImport) {
  const input = document.getElementById('global-json-import');
  if (!input) return;
  input.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    const ok = await importJSONFile(file);
    e.target.value = '';
    if (ok && typeof onAfterImport === 'function') onAfterImport();
  });
}

export function triggerJsonImport() {
  const input = document.getElementById('global-json-import');
  if (input) input.click();
}

export function applyThemeToDocument(themeId) {
  document.documentElement.setAttribute('data-theme', themeId || 'espresso');
}

export function resetAllData() {
  const empty = createEmptyState();
  app.resetToEmpty();
  saveState(empty);
  savePrefs();
  applyThemeToDocument(empty.theme);
  showToast('Application réinitialisée à vide');
}
