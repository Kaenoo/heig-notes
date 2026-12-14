import { app, THEMES, getActiveYear, getActiveSemester, findModuleRef, getNextSemesterNumber, uid } from './state.js';
import { loadState, saveState, loadPrefs, savePrefs, exportJSON, bindImportInput, triggerJsonImport, applyThemeToDocument, resetAllData } from './storage.js';
import { showToast } from './ui/toast.js';
import { parseCoef, gradeColor, calcMinRequiredForGrade, escapeHtml, calcModule, fmt, minStateColor, formatMin } from './calculator.js';
import { openModal, closeModal, openConfirmModal, runPendingConfirm, bindModalGlobalHandlers } from './ui/modals.js';
import { renderHeader, bindHeaderEvents } from './ui/header.js';
import { renderModulesView } from './ui/modules.js';
import { renderSimulatorView } from './ui/simulator.js';
import { renderKPIStrip } from './ui/kpi.js';
import { renderRulesView } from './ui/rules.js';
import { renderOverview } from './ui/overview.js';

function init() {
  // Load state
  const loaded = loadState();
  app.setState(loaded, { silent: true });
  // Restore active view from persisted state
  if (loaded && typeof loaded.activeView === 'string') {
    app.setCurrentView(['overview', 'modules', 'simulator', 'rules'].includes(loaded.activeView) ? loaded.activeView : 'overview');
  }
  // Load prefs
  const prefs = loadPrefs();
  if (prefs) {
    if (prefs.expandedUnits && typeof prefs.expandedUnits === 'object') app.setExpandedUnitsMap(prefs.expandedUnits);
    if (typeof prefs.simFilterModuleId === 'string') app.setSimFilterModuleId(prefs.simFilterModuleId);
    if (Number.isFinite(Number(prefs.simTargetGrade))) app.setSimTargetGrade(Number(prefs.simTargetGrade));
  }
  // Auto-expand first unit if nothing expanded and semester has content
  maybeAutoExpandFirst();

  // Apply theme
  applyThemeToDocument(app.getState().theme);
  bindImportInput(() => { render(); });
  bindModalGlobalHandlers();
  bindHeaderEvents(render);
  bindGlobalEvents();
  bindModalEvents();
  bindDragAndDrop();
  app.subscribe(() => {
    // persist on every state change (including UI prefs changes that matter)
    saveState(app.getState());
    savePrefs();
  });
  render();
}

function maybeAutoExpandFirst() {
  const expanded = app.getExpandedUnits();
  if (Object.keys(expanded).some((k) => expanded[k])) return;
  const sem = getActiveSemester(app.getState());
  const firstUnit = sem?.modules?.[0]?.units?.[0];
  if (firstUnit) app.setExpanded(firstUnit.id, true);
}

export function render() {
  const state = app.getState();
  // Normalize invalid sim filter (e.g. module deleted in another view)
  const sem = getActiveSemester(state);
  const mods = sem ? (sem.modules || []) : [];
  const filter = app.getSimFilterModuleId();
  if (filter !== 'ALL' && !mods.some((m) => m.id === filter)) {
    // Render-time fallback only; persisted value will be corrected on next user interaction.
  }
  renderHeader();
  const main = document.getElementById('app-main');
  if (!main) return;
  const view = app.getCurrentView();
  if (view === 'simulator') {
    main.innerHTML = renderSimulatorView();
  } else if (view === 'rules') {
    main.innerHTML = renderRulesView();
  } else if (view === 'modules') {
    main.innerHTML = renderModulesView();
  } else {
    main.innerHTML = renderOverview();
  }
}

let suppressGradeClickUntil = 0;
let dragPayload = null;
let dragExpandTimer = null;
let dragExpandTargetUnitId = null;

function canDragGrade(payload) {
  if (!payload) return false;
  const ref = findModuleRef(payload.moduleId, app.getState());
  const mod = ref?.module;
  const unit = mod?.units?.find((u) => u.id === payload.unitId);
  if (!mod || !unit || mod.completed) return false;
  const k = sectionKeys(payload.section);
  if (!k || unit[k.locked]) return false;
  const item = (unit[k.grades] || []).find((g) => g.id === payload.itemId);
  return !!item;
}

function clearDropHighlights() {
  document.querySelectorAll('.drop-target-active').forEach((el) => el.classList.remove('drop-target-active'));
}

function clearDragExpandTimer() {
  if (dragExpandTimer) { clearTimeout(dragExpandTimer); dragExpandTimer = null; }
  dragExpandTargetUnitId = null;
}

function resetDragState() {
  dragPayload = null;
  clearDragExpandTimer();
  clearDropHighlights();
  document.querySelectorAll('.grade-tile.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
}

function getDropSectionInfo(sectionEl) {
  if (!sectionEl) return null;
  return {
    moduleId: sectionEl.dataset.moduleId,
    unitId: sectionEl.dataset.unitId,
    section: sectionEl.dataset.section,
    locked: sectionEl.dataset.sectionLocked === '1',
    completed: sectionEl.dataset.moduleCompleted === '1',
  };
}

function canDropOnSection(info, payload) {
  if (!info || !payload) return false;
  if (info.locked || info.completed) return false;
  if (info.moduleId === payload.moduleId && info.unitId === payload.unitId && info.section === payload.section) return false;
  // ensure destination exists
  const ref = findModuleRef(info.moduleId, app.getState());
  const unit = ref?.module?.units?.find((u) => u.id === info.unitId);
  if (!ref || !unit || ref.module.completed) return false;
  const k = sectionKeys(info.section);
  if (!k || unit[k.locked]) return false;
  return true;
}

function canDropOnUnitHeader(headerEl, payload) {
  if (!headerEl || !payload) return false;
  if (headerEl.dataset.moduleCompleted === '1') return false;
  const moduleId = headerEl.dataset.moduleId;
  const unitId = headerEl.dataset.unitIdTarget;
  const ref = findModuleRef(moduleId, app.getState());
  const unit = ref?.module?.units?.find((u) => u.id === unitId);
  if (!ref || !unit || ref.module.completed) return false;
  // disallow dropping back onto same unit (any section) only if it would be no-op? but header drop picks default section; allow if different section possible
  return true;
}

function defaultSectionForUnit(unit, preferredSection) {
  const pref = sectionKeys(preferredSection) ? preferredSection : null;
  const prefWeight = pref ? (Number(unit[sectionKeys(pref).weightKey]) || 0) : 0;
  if (pref && prefWeight > 0 && !unit[sectionKeys(pref).locked]) return pref;
  for (const sec of ['course', 'lab', 'exam']) {
    const k = sectionKeys(sec);
    if ((Number(unit[k.weightKey]) || 0) > 0 && !unit[k.locked]) return sec;
  }
  // fallback to first unlocked even if 0 weight
  for (const sec of ['course', 'lab', 'exam']) {
    const k = sectionKeys(sec);
    if (!unit[k.locked]) return sec;
  }
  return null;
}

function moveGrade(payload, targetModuleId, targetUnitId, targetSection) {
  const srcRef = findModuleRef(payload.moduleId, app.getState());
  const srcUnit = srcRef?.module?.units?.find((u) => u.id === payload.unitId);
  const srcK = sectionKeys(payload.section);
  const srcArr = srcUnit ? (srcUnit[srcK.grades] || []) : null;
  const srcIdx = srcArr ? srcArr.findIndex((g) => g.id === payload.itemId) : -1;
  if (!srcRef || !srcUnit || !srcArr || srcIdx < 0) return false;
  if (srcRef.module.completed || srcUnit[srcK.locked]) return false;

  const dstRef = findModuleRef(targetModuleId, app.getState());
  const dstUnit = dstRef?.module?.units?.find((u) => u.id === targetUnitId);
  const dstK = sectionKeys(targetSection);
  if (!dstRef || !dstUnit || !dstK) return false;
  if (dstRef.module.completed || dstUnit[dstK.locked]) return false;
  if (payload.moduleId === targetModuleId && payload.unitId === targetUnitId && payload.section === targetSection) return false;

  const gradeObj = srcArr[srcIdx];
  const moved = {
    id: gradeObj.id,
    title: gradeObj.title,
    grade: gradeObj.grade,
    coef: gradeObj.coef,
    date: gradeObj.date ?? '',
    classAvg: gradeObj.classAvg ?? null,
  };

  app.patchState(() => {
    const sRef = findModuleRef(payload.moduleId, app.getState());
    const sUnit = sRef?.module?.units?.find((u) => u.id === payload.unitId);
    const sK = sectionKeys(payload.section);
    const dRef = findModuleRef(targetModuleId, app.getState());
    const dUnit = dRef?.module?.units?.find((u) => u.id === targetUnitId);
    const dK = sectionKeys(targetSection);
    if (!sUnit || !dUnit) return;
    const sArr2 = sUnit[sK.grades] || [];
    const idx2 = sArr2.findIndex((g) => g.id === payload.itemId);
    if (idx2 < 0) return;
    sArr2.splice(idx2, 1);
    if (!Array.isArray(dUnit[dK.grades])) dUnit[dK.grades] = [];
    dUnit[dK.grades].push(moved);
  });

  saveState(app.getState());
  render();
  const secLabel = targetSection === 'course' ? 'Cours' : targetSection === 'lab' ? 'Laboratoires' : 'Examen';
  const dstName = `${dstRef.module.code || dstRef.module.name} · ${dstUnit.code || dstUnit.name} · ${secLabel}`;
  showToast(`« ${moved.title} » déplacée vers ${dstName}`);
  return true;
}

function scheduleUnitExpand(headerEl) {
  const unitId = headerEl?.dataset?.unitIdTarget;
  const moduleId = headerEl?.dataset?.moduleId;
  if (!unitId || !moduleId) return;
  if (dragExpandTargetUnitId === unitId) return;
  clearDragExpandTimer();
  dragExpandTargetUnitId = unitId;
  dragExpandTimer = setTimeout(() => {
    dragExpandTimer = null;
    // only expand if still dragging and collapsed
    if (!dragPayload) return;
    const expanded = app.getExpandedUnits();
    if (expanded[unitId]) { dragExpandTargetUnitId = null; return; }
    // Ensure the header still exists
    const stillThere = document.querySelector(`[data-drop-unit-header="1"][data-unit-id-target="${CSS.escape(unitId)}"][data-module-id="${CSS.escape(moduleId)}"]`);
    if (!stillThere) { dragExpandTargetUnitId = null; return; }
    app.setUnitExpanded(unitId, true);
    savePrefs();
    render();
  }, 400);
}

function bindDragAndDrop() {
  document.addEventListener('dragstart', (e) => {
    const tile = e.target.closest('[data-grade-tile="1"]');
    if (!tile) return;
    const payload = {
      itemId: tile.dataset.itemId,
      unitId: tile.dataset.unitId,
      moduleId: tile.dataset.moduleId,
      section: tile.dataset.section,
    };
    if (!canDragGrade(payload) || tile.getAttribute('draggable') !== 'true') {
      e.preventDefault();
      return;
    }
    dragPayload = payload;
    suppressGradeClickUntil = Date.now() + 800;
    tile.classList.add('is-dragging');
    try {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', JSON.stringify(payload));
    } catch (_) { /* ignore */ }
  });

  document.addEventListener('dragend', (e) => {
    const tile = e.target.closest('[data-grade-tile="1"]');
    if (tile) tile.classList.remove('is-dragging');
    suppressGradeClickUntil = Date.now() + 400; // prevent click after drag
    resetDragState();
  });

  document.addEventListener('dragover', (e) => {
    if (!dragPayload) return;
    const sectionEl = e.target.closest('[data-drop-section="1"]');
    const headerEl = e.target.closest('[data-drop-unit-header="1"]');
    const sectionInfo = getDropSectionInfo(sectionEl);
    if (sectionEl && canDropOnSection(sectionInfo, dragPayload)) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      clearDropHighlights();
      sectionEl.classList.add('drop-target-active');
      clearDragExpandTimer();
      return;
    }
    if (headerEl && canDropOnUnitHeader(headerEl, dragPayload)) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      clearDropHighlights();
      headerEl.classList.add('drop-target-active');
      // auto-expand if collapsed
      const unitId = headerEl.dataset.unitIdTarget;
      const isExpanded = !!app.getExpandedUnits()[unitId];
      if (!isExpanded) scheduleUnitExpand(headerEl);
      else clearDragExpandTimer();
      return;
    }
    // not a valid target
    clearDragExpandTimer();
  });

  document.addEventListener('dragleave', (e) => {
    if (!dragPayload) return;
    const sectionEl = e.target.closest('[data-drop-section="1"]');
    const headerEl = e.target.closest('[data-drop-unit-header="1"]');
    const el = sectionEl || headerEl;
    if (!el) return;
    // Only clear when actually leaving the element (not moving to a child)
    if (e.relatedTarget && el.contains(e.relatedTarget)) return;
    el.classList.remove('drop-target-active');
    if (headerEl && dragExpandTargetUnitId === headerEl.dataset.unitIdTarget) clearDragExpandTimer();
  });

  document.addEventListener('drop', (e) => {
    if (!dragPayload) return;
    const sectionEl = e.target.closest('[data-drop-section="1"]');
    const headerEl = e.target.closest('[data-drop-unit-header="1"]');
    let payload = dragPayload;
    // try dataTransfer fallback
    if (!payload) {
      try { payload = JSON.parse(e.dataTransfer.getData('text/plain') || 'null'); } catch (_) { payload = null; }
    }
    if (!payload) { resetDragState(); return; }

    if (sectionEl) {
      const info = getDropSectionInfo(sectionEl);
      if (canDropOnSection(info, payload)) {
        e.preventDefault();
        resetDragState();
        moveGrade(payload, info.moduleId, info.unitId, info.section);
        return;
      }
    }

    if (headerEl && canDropOnUnitHeader(headerEl, payload)) {
      e.preventDefault();
      const targetModuleId = headerEl.dataset.moduleId;
      const targetUnitId = headerEl.dataset.unitIdTarget;
      const ref = findModuleRef(targetModuleId, app.getState());
      const unit = ref?.module?.units?.find((u) => u.id === targetUnitId);
      resetDragState();
      if (!unit) return;
      const targetSection = defaultSectionForUnit(unit, payload.section);
      if (!targetSection) {
        showToast('Aucune section disponible pour déposer cette note', 'bad');
        return;
      }
      moveGrade(payload, targetModuleId, targetUnitId, targetSection);
      return;
    }

    resetDragState();
  });
}

function bindGlobalEvents() {
  // delegated click actions
  document.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    // Avoid triggering grade action after a drag-and-drop.
    if (action === 'open-grade-action' && Date.now() < suppressGradeClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // For row click (open-year), ignore clicks that originated on another action button (edit/delete etc.)
    if (action === 'open-year') {
      const innerAction = e.target.closest('[data-action]');
      if (innerAction && innerAction !== actionEl) return;
    }
    if (handleAction(action, actionEl, e) === true) {
      e.preventDefault();
    }
  });

  // delegated change
  document.addEventListener('change', (e) => {
    const actionEl = e.target.closest('[data-action-change]');
    if (!actionEl) return;
    handleChangeAction(actionEl.dataset.actionChange, actionEl, e);
  });

  // delegated input
  document.addEventListener('input', (e) => {
    const actionEl = e.target.closest('[data-action-input]');
    if (!actionEl) return;
    handleInputAction(actionEl.dataset.actionInput, actionEl, e);
  });

  // submit delegation for forms
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    handleFormSubmit(form.dataset.form, form, e);
  });

  // double click for rename on year/semester pills
  document.addEventListener('dblclick', (e) => {
    const pill = e.target.closest('[data-dblclick-action]');
    if (!pill) return;
    const action = pill.dataset.dblclickAction;
    if (action === 'edit-year') openEditYearModal(pill.dataset.yearId);
    if (action === 'edit-semester') openEditSemesterModal(pill.dataset.semesterId);
  });
}

function bindModalEvents() {
  // modal action buttons (confirm/close) are delegated too
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="close-modal"]');
    if (btn) { e.preventDefault(); closeModal(); return; }
    const confirmBtn = e.target.closest('[data-action="confirm-modal"]');
    if (confirmBtn) { e.preventDefault(); runPendingConfirm(); return; }
  });
}

function handleAction(action, el) {
  switch (action) {
    case 'select-year': {
      const yearId = el.dataset.yearId;
      app.patchState((s) => {
        s.activeYearId = yearId;
        const y = s.years.find((yy) => yy.id === yearId) || s.years[0];
        s.activeSemesterId = y?.semesters[0]?.id || null;
      });
      render();
      return true;
    }
    case 'open-year': {
      const yearId = el.dataset.yearId;
      // don't trigger when clicking action buttons inside row
      // (handled by event target check in caller) 
      app.patchState((s) => {
        s.activeYearId = yearId;
        const y = s.years.find((yy) => yy.id === yearId) || s.years[0];
        s.activeSemesterId = y?.semesters[0]?.id || null;
        s.activeView = 'modules';
      });
      app.setCurrentView('modules');
      render();
      return true;
    }
    case 'select-semester': {
      const semId = el.dataset.semesterId;
      app.patchState((s) => { s.activeSemesterId = semId; });
      render();
      return true;
    }
    case 'set-view': {
      const view = el.dataset.view;
      if (view) {
        app.setCurrentView(view);
        // view-specific filter
        if (view === 'simulator' && el.dataset.filterModuleId) {
          app.setSimFilterModuleId(el.dataset.filterModuleId);
        }
        saveState(app.getState());
        render();
      }
      return true;
    }
    case 'go-overview': {
      app.setCurrentView('overview');
      saveState(app.getState());
      render();
      return true;
    }
    case 'set-theme': {
      const themeId = el.dataset.themeId;
      setTheme(themeId);
      return true;
    }
    case 'new-year': openNewYearModal(); return true;
    case 'edit-year': {
      const yearId = el.dataset.yearId || getActiveYear(app.getState())?.id;
      if (yearId) openEditYearModal(yearId);
      return true;
    }
    case 'new-semester': openNewSemesterModal(el.dataset.yearId); return true;
    case 'edit-semester': openEditSemesterModal(el.dataset.semesterId); return true;

    case 'open-module-modal': openModuleModal(el.dataset.moduleId || null); return true;
    case 'open-move-module-modal': openMoveModuleModal(el.dataset.moduleId); return true;
    case 'open-unit-modal': openUnitModal(el.dataset.moduleId, el.dataset.unitId || null); return true;
    case 'open-grade-modal': openGradeModal(el.dataset.moduleId, el.dataset.unitId, el.dataset.section, el.dataset.itemId || null); return true;
    case 'open-grade-action': openGradeActionModal(el.dataset.moduleId, el.dataset.unitId, el.dataset.section, el.dataset.itemId); return true;
    case 'open-move-grade-modal': openMoveGradeModal(el.dataset.moduleId, el.dataset.unitId, el.dataset.section, el.dataset.itemId); return true;

    case 'toggle-module-completed': toggleModuleCompleted(el.dataset.moduleId); return true;
    case 'toggle-unit-expand': app.toggleExpanded(el.dataset.unitId); render(); return true;
    case 'toggle-section-lock': toggleSectionLock(el.dataset.moduleId, el.dataset.unitId, el.dataset.section); return true;
    case 'set-section-mode': setSectionMode(el.dataset.moduleId, el.dataset.unitId, el.dataset.section, el.dataset.mode); return true;

    case 'confirm-delete-year': confirmDeleteYear(el.dataset.yearId); return true;
    case 'confirm-delete-semester': confirmDeleteSemester(el.dataset.yearId, el.dataset.semesterId); return true;
    case 'confirm-delete-module': confirmDeleteModule(el.dataset.moduleId); return true;
    case 'confirm-delete-unit': confirmDeleteUnit(el.dataset.moduleId, el.dataset.unitId); return true;
    case 'confirm-delete-grade': confirmDeleteGrade(el.dataset.moduleId, el.dataset.unitId, el.dataset.section, el.dataset.itemId); return true;
    case 'confirm-reset-data': confirmResetData(); return true;

    case 'export-json': exportJSON(); return true;
    case 'trigger-import': triggerJsonImport(); return true;

    case 'set-sim-target': {
      const n = parseFloat(el.dataset.target);
      if (Number.isFinite(n)) { app.setSimTargetGrade(n); render(); }
      return true;
    }
    case 'clear-sim-grade': app.clearSimGrade(el.dataset.itemId); render(); return true;
    case 'reset-simulation': app.clearAllSimGrades(); showToast('Simulation réinitialisée'); render(); return true;
    case 'apply-minimum-vital': applyMinimumVital(); return true;

    case 'new-year-add-semester': addDraftSemester(); return true;
    case 'new-year-remove-semester': removeDraftSemester(Number(el.dataset.index)); return true;

    case 'noop-locked-section': showToast('Section verrouillée — déverrouillez le cadenas pour modifier'); return true;
    default:
      return false;
  }
}

function handleSimSliderInput(el) {
  const itemId = el.dataset.itemId;
  const val = parseFloat(el.value);
  if (!itemId || !Number.isFinite(val)) return;

  // Update state silently so the range input DOM node is NOT destroyed mid-drag.
  app.setSimGrade(itemId, val, { silent: true });
  savePrefs();

  const wrap = el.closest('[data-sim-slider-wrap]') || document.querySelector(`[data-sim-slider-wrap="${CSS.escape(itemId)}"]`);
  if (wrap) {
    wrap.style.borderColor = 'var(--sim)';
    const label = wrap.querySelector(`[data-sim-label="${CSS.escape(itemId)}"]`);
    const valueEl = wrap.querySelector(`[data-sim-value="${CSS.escape(itemId)}"]`);
    const clearBtn = wrap.querySelector(`[data-action="clear-sim-grade"][data-item-id="${CSS.escape(itemId)}"]`);
    if (label) { label.textContent = 'Note simulée'; label.style.color = 'var(--sim)'; }
    if (valueEl) { valueEl.textContent = val.toFixed(1); valueEl.style.color = 'var(--sim)'; }
    if (clearBtn) clearBtn.classList.remove('hidden');
  }

  // Recompute dependent UI in place (KPI + module header + min cards for affected module).
  refreshSimulatorDerivedUI(el.dataset.moduleId || null);
}

function refreshSimulatorDerivedUI(changedModuleId = null) {
  const kpi = document.getElementById('sim-kpi-strip');
  if (kpi) kpi.innerHTML = renderKPIStrip();

  const resetBtn = document.getElementById('sim-reset-btn');
  if (resetBtn) resetBtn.classList.toggle('hidden', Object.keys(app.getSimGrades()).length === 0);

  const state = app.getState();
  const sem = getActiveSemester(state);
  if (!sem) return;
  const simMap = app.getSimGrades();
  const simTargetGrade = app.getSimTargetGrade();
  const modules = changedModuleId ? (sem.modules || []).filter((m) => m.id === changedModuleId) : (sem.modules || []);

  for (const mod of modules) {
    const modRes = calcModule(mod, simMap);
    const avgEl = document.querySelector(`[data-sim-module-avg="${CSS.escape(mod.id)}"]`);
    if (avgEl) {
      avgEl.style.color = gradeColor(modRes.rounded05);
      avgEl.innerHTML = `${fmt(modRes.rounded05, 1)} <span class="text-xs font-normal" style="color: var(--text-faint);">(${fmt(modRes.exact, 2)})</span>`;
    }
    for (const unit of (mod.units || [])) {
      const uAvg = document.querySelector(`[data-sim-unit-avg="${CSS.escape(mod.id)}:${CSS.escape(unit.id)}"]`);
      if (uAvg) uAvg.textContent = fmt(modRes.unitResults[unit.id]?.exact, 2);

      for (const item of [...(unit.courseGrades || []), ...(unit.labGrades || []), ...(unit.examGrades || [])]) {
        const row = document.querySelector(`[data-sim-item-row="${CSS.escape(item.id)}"]`);
        if (!row) continue;
        // Only pending items have rows, but cheap to guard.
        if (!(item.grade === null || item.grade === '' || item.grade === undefined)) continue;
        const req = calcMinRequiredForGrade(mod, unit, item, simMap, simTargetGrade);
        const modValEl = row.querySelector('[data-sim-req="modVal"]');
        const compEl = row.querySelector('[data-sim-req="unitComp"]');
        if (modValEl) { modValEl.textContent = formatMin(req.modVal); modValEl.style.color = minStateColor(req.modVal); }
        if (compEl) { compEl.textContent = formatMin(req.unitComp); compEl.style.color = minStateColor(req.unitComp); }
      }
    }
  }
}

function handleChangeAction(action, el) {
  if (action === 'sim-filter') {
    app.setSimFilterModuleId(el.value);
    savePrefs();
    render();
  }
  if (action === 'select-year') {
    const yearId = el.value;
    app.patchState((s) => {
      s.activeYearId = yearId;
      const y = s.years.find((yy) => yy.id === yearId) || s.years[0];
      s.activeSemesterId = y?.semesters[0]?.id || null;
      if (s.activeView === 'overview') s.activeView = 'modules';
    });
    if (app.getCurrentView() === 'overview') app.setCurrentView('modules');
    render();
  }
}

function handleInputAction(action, el) {
  if (action === 'sim-grade') {
    handleSimSliderInput(el);
  }
  if (action === 'draft-semester-name') {
    const idx = Number(el.dataset.index);
    if (draftNewYearSemesters[idx]) draftNewYearSemesters[idx].name = el.value;
  }
}

function handleFormSubmit(formName, form) {
  const fd = new FormData(form);
  switch (formName) {
    case 'new-year': return saveNewYear(fd);
    case 'edit-year': return saveEditYear(fd, form.dataset.yearId);
    case 'new-semester': return saveNewSemester(fd, form.dataset.yearId);
    case 'edit-semester': return saveEditSemester(fd, form.dataset.yearId, form.dataset.semesterId);
    case 'module': return saveModule(fd, form.dataset.moduleId || null);
    case 'move-module': return moveModule(fd, form.dataset.moduleId);
    case 'unit': return saveUnit(fd, form.dataset.moduleId, form.dataset.unitId || null);
    case 'grade': return saveGrade(fd, form.dataset.moduleId, form.dataset.unitId, form.dataset.section, form.dataset.itemId || null);
    default: return;
  }
}

/* ---------------- Theme ---------------- */
function setTheme(themeId) {
  const safe = THEMES.some((t) => t.id === themeId) ? themeId : 'espresso';
  app.patchState((s) => { s.theme = safe; });
  applyThemeToDocument(safe);
  saveState(app.getState());
  render();
  const t = THEMES.find((x) => x.id === safe);
  if (t) showToast(`Thème : ${t.label}`);
}

/* ---------------- Year / Semester modals & actions ---------------- */
let draftNewYearSemesters = [];

function openNewYearModal() {
  const state = app.getState();
  const nextY = state.years.length + 1;
  const nextS = getNextSemesterNumber(state);
  draftNewYearSemesters = [{ name: `S${nextS}` }, { name: `S${nextS + 1}` }];
  renderNewYearModal(`${nextY}A`);
}

function renderNewYearModal(nameVal) {
  openModal(`
    <h3 class="text-base font-bold">Nouvelle année</h3>
    <form data-form="new-year" class="mt-4 space-y-3.5">
      <div>
        <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Nom de l'année</label>
        <input id="ny-name" name="name" required value="${escapeHtml(nameVal)}" placeholder="Ex: 4A" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
      </div>
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <label class="text-xs font-semibold" style="color: var(--text-muted);">Semestres (max 3)</label>
          ${draftNewYearSemesters.length < 3 ? `
            <button type="button" data-action="new-year-add-semester" class="text-xs font-semibold" style="color: var(--accent);">+ Ajouter un semestre</button>
          ` : `<span class="text-[11px]" style="color: var(--text-faint);">Maximum atteint</span>`}
        </div>
        <div class="space-y-2">
          ${draftNewYearSemesters.map((s, idx) => `
            <div class="flex items-center gap-2">
              <input value="${escapeHtml(s.name)}" data-action-input="draft-semester-name" data-index="${idx}" placeholder="Ex: S7" required class="t-input flex-1 px-3 py-2 rounded-xl text-sm" />
              ${draftNewYearSemesters.length > 1 ? `
                <button type="button" data-action="new-year-remove-semester" data-index="${idx}" class="icon-btn rounded-lg text-sm" style="color: var(--bad);" aria-label="Retirer ce semestre">✕</button>
              ` : ''}
            </div>
          `).join('')}
        </div>
      </div>
      <div class="pt-3 flex flex-col-reverse sm:flex-row justify-end gap-2">
        <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">Annuler</button>
        <button type="submit" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold">Créer l'année</button>
      </div>
    </form>
  `);
}

function addDraftSemester() {
  if (draftNewYearSemesters.length >= 3) return;
  const nameVal = document.getElementById('ny-name')?.value || '';
  // If adding a 3rd semester, suggest summer semester name.
  const suggested = draftNewYearSemesters.length === 2
    ? "HES d'été"
    : `S${getNextSemesterNumber(app.getState()) + draftNewYearSemesters.length}`;
  draftNewYearSemesters.push({ name: suggested });
  renderNewYearModal(nameVal);
}

function removeDraftSemester(idx) {
  const nameVal = document.getElementById('ny-name')?.value || '';
  draftNewYearSemesters.splice(idx, 1);
  if (draftNewYearSemesters.length === 0) {
    const nextNum = getNextSemesterNumber(app.getState());
    draftNewYearSemesters.push({ name: `S${nextNum}` });
  }
  renderNewYearModal(nameVal);
}

function saveNewYear(fd) {
  const name = String(fd.get('name') || '').trim();
  if (!name) return;
  const semesters = draftNewYearSemesters.slice(0, 3).map((s) => ({
    id: uid('s'),
    name: (s.name || '').trim() || 'Semestre',
    modules: [],
  }));
  const newY = { id: uid('y'), name, semesters };
  app.patchState((s) => {
    s.years.push(newY);
    s.activeYearId = newY.id;
    s.activeSemesterId = semesters[0]?.id || null;
  });
  saveState(app.getState());
  closeModal();
  showToast(`Année « ${newY.name} » créée`, 'good');
  render();
}

function openEditYearModal(yearId) {
  const y = app.getState().years.find((x) => x.id === yearId);
  if (!y) return;
  openModal(`
    <h3 class="text-base font-bold">Modifier l'année</h3>
    <form data-form="edit-year" data-year-id="${y.id}" class="mt-4 space-y-3.5">
      <div>
        <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Nom de l'année</label>
        <input name="name" required value="${escapeHtml(y.name)}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
      </div>
      <div class="pt-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 border-t" style="border-color: var(--border);">
        <button type="button" data-action="confirm-delete-year" data-year-id="${y.id}" class="px-3 py-2.5 rounded-xl text-xs font-semibold" style="background-color: var(--bad-soft); color: var(--bad);">🗑 Supprimer</button>
        <div class="flex gap-2 justify-end">
          <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">Annuler</button>
          <button type="submit" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold">Enregistrer</button>
        </div>
      </div>
    </form>
  `);
}

function saveEditYear(fd, yearId) {
  const y = app.getState().years.find((x) => x.id === yearId);
  if (!y) return;
  const name = String(fd.get('name') || '').trim();
  if (!name) return;
  app.patchState(() => { y.name = name; });
  saveState(app.getState());
  closeModal();
  showToast('Année mise à jour', 'good');
  render();
}

function confirmDeleteYear(yearId) {
  const state = app.getState();
  const y = state.years.find((x) => x.id === yearId);
  if (!y) return;
  const modCount = (y.semesters || []).reduce((acc, s) => acc + ((s.modules || []).length), 0);
  openConfirmModal({
    title: `Supprimer « ${y.name} » ?`,
    message: `Cette année contient ${(y.semesters || []).length} semestre(s) et ${modCount} module(s). Tout sera définitivement supprimé.`,
    onConfirm: () => {
      app.patchState((s) => {
        s.years = s.years.filter((x) => x.id !== yearId);
        if (s.activeYearId === yearId) {
          s.activeYearId = s.years[0]?.id || null;
          s.activeSemesterId = s.years[0]?.semesters[0]?.id || null;
        }
      });
      saveState(app.getState());
      showToast(`Année « ${y.name} » supprimée`);
      render();
    },
  });
}

function openNewSemesterModal(yearId) {
  const y = app.getState().years.find((x) => x.id === yearId);
  if (!y || (y.semesters || []).length >= 3) {
    if (y) showToast("Une année contient au maximum 3 semestres.", 'bad');
    return;
  }
  const nextN = getNextSemesterNumber(app.getState());
  const suggestedName = (y.semesters || []).length === 2 ? "HES d'été" : `S${nextN}`;
  const placeholder = (y.semesters || []).length === 2 ? "Ex: HES d'été" : "Ex: S7";
  openModal(`
    <h3 class="text-base font-bold">Nouveau semestre</h3>
    <form data-form="new-semester" data-year-id="${yearId}" class="mt-4 space-y-3">
      <div>
        <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Nom du semestre</label>
        <input name="name" required value="${escapeHtml(suggestedName)}" placeholder="${escapeHtml(placeholder)}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
      </div>
      <div class="pt-3 flex flex-col-reverse sm:flex-row justify-end gap-2">
        <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">Annuler</button>
        <button type="submit" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold">Ajouter</button>
      </div>
    </form>
  `);
}

function saveNewSemester(fd, yearId) {
  const state = app.getState();
  const y = state.years.find((x) => x.id === yearId);
  if (!y || (y.semesters || []).length >= 3) return;
  const name = String(fd.get('name') || '').trim();
  if (!name) return;
  const newS = { id: uid('s'), name, modules: [] };
  app.patchState(() => {
    y.semesters.push(newS);
    state.activeSemesterId = newS.id;
  });
  saveState(app.getState());
  closeModal();
  showToast(`Semestre « ${newS.name} » ajouté`, 'good');
  render();
}

function openEditSemesterModal(semId) {
  const y = getActiveYear(app.getState());
  if (!y) return;
  const s = (y.semesters || []).find((x) => x.id === semId);
  if (!s) return;
  openModal(`
    <h3 class="text-base font-bold">Modifier le semestre</h3>
    <form data-form="edit-semester" data-year-id="${y.id}" data-semester-id="${s.id}" class="mt-4 space-y-3.5">
      <div>
        <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Nom du semestre</label>
        <input name="name" required value="${escapeHtml(s.name)}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
      </div>
      <div class="pt-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 border-t" style="border-color: var(--border);">
        <button type="button" data-action="confirm-delete-semester" data-year-id="${y.id}" data-semester-id="${s.id}" class="px-3 py-2.5 rounded-xl text-xs font-semibold" style="background-color: var(--bad-soft); color: var(--bad);">🗑 Supprimer</button>
        <div class="flex gap-2 justify-end">
          <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">Annuler</button>
          <button type="submit" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold">Enregistrer</button>
        </div>
      </div>
    </form>
  `);
}

function saveEditSemester(fd, yearId, semId) {
  const y = app.getState().years.find((x) => x.id === yearId);
  const s = y?.semesters.find((x) => x.id === semId);
  if (!s) return;
  const name = String(fd.get('name') || '').trim();
  if (!name) return;
  app.patchState(() => { s.name = name; });
  saveState(app.getState());
  closeModal();
  showToast('Semestre mis à jour', 'good');
  render();
}

function confirmDeleteSemester(yearId, semId) {
  const y = app.getState().years.find((x) => x.id === yearId);
  const s = y?.semesters.find((x) => x.id === semId);
  if (!s) return;
  openConfirmModal({
    title: `Supprimer « ${s.name} » ?`,
    message: `Ce semestre contient ${(s.modules || []).length} module(s). Tout sera définitivement supprimé.`,
    onConfirm: () => {
      app.patchState((state) => {
        y.semesters = y.semesters.filter((x) => x.id !== semId);
        if (state.activeSemesterId === semId) {
          state.activeSemesterId = y.semesters[0]?.id || null;
        }
      });
      saveState(app.getState());
      showToast(`Semestre « ${s.name} » supprimé`);
      render();
    },
  });
}

/* ---------------- Module / Unit / Grade actions ---------------- */
function toggleModuleCompleted(modId) {
  const ref = findModuleRef(modId, app.getState());
  if (!ref) return;
  app.patchState(() => { ref.module.completed = !ref.module.completed; });
  saveState(app.getState());
  render();
}

function sectionKeys(section) {
  if (section === 'course') return { grades: 'courseGrades', locked: 'courseLocked', mode: 'courseMode' };
  if (section === 'lab') return { grades: 'labGrades', locked: 'labLocked', mode: 'labMode' };
  return { grades: 'examGrades', locked: 'examLocked', mode: 'examMode' };
}

function getSectionArray(unit, section) {
  const k = sectionKeys(section);
  return unit?.[k.grades] || [];
}

function toggleSectionLock(modId, unitId, section) {
  const ref = findModuleRef(modId, app.getState());
  const unit = ref?.module.units.find((u) => u.id === unitId);
  if (!unit) return;
  const k = sectionKeys(section);
  app.patchState(() => { unit[k.locked] = !unit[k.locked]; });
  saveState(app.getState());
  render();
}

function setSectionMode(modId, unitId, section, mode) {
  const ref = findModuleRef(modId, app.getState());
  const unit = ref?.module.units.find((u) => u.id === unitId);
  if (!unit) return;
  const safeMode = mode === 'equal' ? 'equal' : 'different';
  const k = sectionKeys(section);
  app.patchState(() => { unit[k.mode] = safeMode; });
  saveState(app.getState());
  render();
}

function openGradeActionModal(modId, unitId, section, itemId) {
  const ref = findModuleRef(modId, app.getState());
  const unit = ref?.module.units.find((u) => u.id === unitId);
  const arr = getSectionArray(unit, section);
  const item = arr?.find((x) => x.id === itemId);
  if (!item || !unit) return;

  const hasReal = item.grade !== null && item.grade !== '' && item.grade !== undefined;
  const secLabel = section === 'course' ? 'Cours' : section === 'lab' ? 'Laboratoire' : 'Examen';
  const modCompleted = !!ref?.module?.completed;
  const sectionLocked = !!unit[sectionKeys(section).locked];
  const canMove = !modCompleted && !sectionLocked;
  openModal(`
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <div class="text-xs font-semibold uppercase tracking-wider truncate" style="color: var(--accent);">${escapeHtml(unit.code || unit.name)} · ${secLabel}</div>
        <h3 class="text-lg font-bold mt-0.5 break-words">${escapeHtml(item.title)}</h3>
      </div>
      <div class="text-2xl font-extrabold shrink-0" style="color: ${hasReal ? gradeColor(Number(item.grade)) : 'var(--text-faint)'};">
        ${hasReal ? Number(item.grade).toFixed(1) : '—'}
      </div>
    </div>

    <div class="mt-4 t-nested rounded-xl p-3 grid grid-cols-3 gap-2 text-xs">
      <div>
        <div style="color: var(--text-faint);">Coef. / Poids</div>
        <div class="font-semibold mt-0.5 font-mono break-all">${escapeHtml(String(item.coef))}</div>
      </div>
      <div>
        <div style="color: var(--text-faint);">Date</div>
        <div class="font-semibold mt-0.5">${item.date ? escapeHtml(item.date) : '—'}</div>
      </div>
      <div>
        <div style="color: var(--text-faint);">Moy. classe</div>
        <div class="font-semibold mt-0.5">${item.classAvg !== null && item.classAvg !== '' && item.classAvg !== undefined ? Number(item.classAvg).toFixed(1) : '—'}</div>
      </div>
    </div>

    <div class="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
      <button type="button" data-action="open-grade-modal" data-module-id="${modId}" data-unit-id="${unitId}" data-section="${section}" data-item-id="${itemId}" class="t-btn-accent py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold">✎ Modifier</button>
      ${canMove ? `<button type="button" data-action="open-move-grade-modal" data-module-id="${modId}" data-unit-id="${unitId}" data-section="${section}" data-item-id="${itemId}" class="t-btn-subtle py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold">↗ Déplacer</button>` : `<button type="button" class="t-btn-subtle py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold opacity-50 cursor-not-allowed" disabled title="Section verrouillée ou module terminé">↗ Déplacer</button>`}
      <button type="button" data-action="confirm-delete-grade" data-module-id="${modId}" data-unit-id="${unitId}" data-section="${section}" data-item-id="${itemId}" class="py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold" style="background-color: var(--bad-soft); color: var(--bad);">🗑 Supprimer</button>
    </div>
  `);
}

function openMoveGradeModal(modId, unitId, section, itemId) {
  const state = app.getState();
  const ref = findModuleRef(modId, state);
  const unit = ref?.module?.units?.find((u) => u.id === unitId);
  const arr = getSectionArray(unit, section);
  const item = arr?.find((x) => x.id === itemId);
  if (!ref || !unit || !item) return;
  if (ref.module.completed || unit[sectionKeys(section).locked]) {
    showToast('Impossible de déplacer une note depuis une section verrouillée ou un module terminé', 'bad');
    return;
  }

  const sem = getActiveSemester(state);
  const mods = sem ? (sem.modules || []) : [];
  const options = [];
  for (const mod of mods) {
    if (mod.completed) continue;
    for (const u of (mod.units || [])) {
      for (const sec of ['course', 'lab', 'exam']) {
        const k = sectionKeys(sec);
        const locked = !!u[k.locked];
        const weight = Number(u[k.weightKey]) || 0;
        const hasGrades = (u[k.grades] || []).length > 0;
        if (locked) continue;
        // allow destination sections that are active (weight>0) or already used
        if (weight <= 0 && !hasGrades) continue;
        if (mod.id === modId && u.id === unitId && sec === section) continue;
        const secLabel = sec === 'course' ? 'Cours' : sec === 'lab' ? 'Laboratoires' : 'Examen';
        options.push({
          value: `${mod.id}::${u.id}::${sec}`,
          label: `${mod.code || mod.name} · ${u.code || u.name} · ${secLabel}`,
        });
      }
    }
  }

  openModal(`
    <h3 class="text-base font-bold">Déplacer « ${escapeHtml(item.title)} »</h3>
    <p class="text-xs mt-1" style="color: var(--text-muted);">Choisis l'unité et la section de destination.</p>
    <form id="move-grade-form" class="mt-4 space-y-3">
      <div>
        <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Destination</label>
        <select name="dest" class="t-input w-full px-3 py-2 rounded-xl text-sm" ${options.length === 0 ? 'disabled' : ''}>
          ${options.length === 0
            ? `<option value="">Aucune destination disponible</option>`
            : options.map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join('')}
        </select>
      </div>
      <div class="pt-3 flex flex-col-reverse sm:flex-row justify-end gap-2">
        <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">Annuler</button>
        <button type="submit" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold" ${options.length === 0 ? 'disabled' : ''}>Déplacer</button>
      </div>
    </form>
  `);

  const form = document.getElementById('move-grade-form');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const dest = String(fd.get('dest') || '');
    const [dstModId, dstUnitId, dstSection] = dest.split('::');
    if (!dstModId || !dstUnitId || !dstSection) return;
    closeModal();
    moveGrade({ moduleId: modId, unitId, section, itemId }, dstModId, dstUnitId, dstSection);
  });
}

function confirmDeleteGrade(modId, unitId, section, itemId) {
  const ref = findModuleRef(modId, app.getState());
  const unit = ref?.module.units.find((u) => u.id === unitId);
  const arr = getSectionArray(unit, section);
  const item = arr?.find((x) => x.id === itemId);
  if (!item || !unit) return;
  openConfirmModal({
    title: `Supprimer « ${item.title} » ?`,
    message: 'Cette évaluation sera définitivement retirée du calcul de la moyenne.',
    onConfirm: () => {
      app.patchState(() => {
        const k = sectionKeys(section);
        unit[k.grades] = (unit[k.grades] || []).filter((x) => x.id !== itemId);
      });
      app.clearSimGrade(itemId);
      saveState(app.getState());
      showToast(`« ${item.title} » supprimé`);
      render();
    },
  });
}

function confirmDeleteUnit(modId, unitId) {
  const ref = findModuleRef(modId, app.getState());
  const unit = ref?.module.units.find((u) => u.id === unitId);
  if (!ref || !unit) return;
  const count = (unit.courseGrades?.length || 0) + (unit.labGrades?.length || 0) + (unit.examGrades?.length || 0);
  openConfirmModal({
    title: `Supprimer l'unité « ${unit.code || unit.name} » ?`,
    message: `L'unité et ses ${count} évaluation(s) seront définitivement supprimées.`,
    onConfirm: () => {
      app.patchState(() => {
        ref.module.units = (ref.module.units || []).filter((u) => u.id !== unitId);
      });
      // clean sims for deleted unit grades
      for (const g of [...(unit.courseGrades || []), ...(unit.labGrades || []), ...(unit.examGrades || [])]) app.clearSimGrade(g.id);
      saveState(app.getState());
      showToast(`Unité « ${unit.code || unit.name} » supprimée`);
      render();
    },
  });
}

function confirmDeleteModule(modId) {
  const ref = findModuleRef(modId, app.getState());
  if (!ref) return;
  const mod = ref.module;
  openConfirmModal({
    title: `Supprimer le module « ${mod.code || mod.name} » ?`,
    message: `Le module « ${mod.name} » et ses ${(mod.units || []).length} unité(s) seront définitivement supprimés.`,
    onConfirm: () => {
      // clear sim grades for module
      for (const u of (mod.units || [])) for (const g of [...(u.courseGrades || []), ...(u.labGrades || []), ...(u.examGrades || [])]) app.clearSimGrade(g.id);
      app.patchState(() => {
        ref.semester.modules = (ref.semester.modules || []).filter((m) => m.id !== modId);
      });
      if (app.getSimFilterModuleId() === modId) app.setSimFilterModuleId('ALL');
      saveState(app.getState());
      savePrefs();
      showToast(`Module « ${mod.code || mod.name} » supprimé`);
      render();
    },
  });
}

function confirmResetData() {
  openConfirmModal({
    title: 'Réinitialiser à l\'état vierge ?',
    message: 'Toutes vos données locales seront effacées et remplacées par 3 années vides (S1 à S6). Pensez à exporter un JSON avant si besoin.',
    confirmLabel: 'Réinitialiser',
    onConfirm: () => {
      resetAllData();
      render();
    },
  });
}

function openModuleModal(modId = null) {
  const m = modId ? findModuleRef(modId, app.getState())?.module : null;
  openModal(`
    <h3 class="text-base font-bold">${m ? 'Paramètres du module' : 'Nouveau module'}</h3>
    <form data-form="module" data-module-id="${modId || ''}" class="mt-4 space-y-3">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Code</label>
          <input name="code" required value="${escapeHtml(m?.code || '')}" placeholder="BDA" class="t-input w-full px-3 py-2 rounded-xl text-sm uppercase" />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Nom du module</label>
          <input name="name" required value="${escapeHtml(m?.name || '')}" placeholder="Ex: Bases de données..." class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">ECTS</label>
          <input name="ects" type="number" step="0.5" min="0" required value="${m?.ects ?? 6}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Comp. UE</label>
          <input name="compThreshold" type="number" step="0.1" min="1" max="6" required value="${m?.compThreshold ?? 3.0}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Validation</label>
          <input name="passThreshold" type="number" step="0.1" min="1" max="6" required value="${m?.passThreshold ?? 4.0}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
      </div>
      <div class="pt-3 flex flex-col-reverse sm:flex-row justify-end gap-2">
        <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">Annuler</button>
        <button type="submit" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold">Enregistrer</button>
      </div>
    </form>
  `);
}

function saveModule(fd, modId) {
  const data = {
    code: String(fd.get('code') || '').trim().toUpperCase(),
    name: String(fd.get('name') || '').trim(),
    ects: parseFloat(fd.get('ects')) || 0,
    compThreshold: parseFloat(fd.get('compThreshold')) || 3.0,
    passThreshold: parseFloat(fd.get('passThreshold')) || 4.0,
  };
  if (!data.code || !data.name) return;
  if (modId) {
    const ref = findModuleRef(modId, app.getState());
    if (ref) app.patchState(() => Object.assign(ref.module, data));
  } else {
    const sem = getActiveSemester(app.getState());
    if (!sem) return;
    app.patchState(() => {
      sem.modules.push({ id: uid('mod'), ...data, completed: false, units: [] });
    });
  }
  saveState(app.getState());
  closeModal();
  showToast(modId ? 'Module mis à jour' : 'Module créé', 'good');
  render();
}

function openMoveModuleModal(modId) {
  const ref = findModuleRef(modId, app.getState());
  if (!ref) return;
  const state = app.getState();
  const options = [];
  for (const y of state.years) {
    for (const s of (y.semesters || [])) {
      options.push({ yearId: y.id, semId: s.id, label: `${y.name} — ${s.name}` });
    }
  }
  openModal(`
    <h3 class="text-base font-bold">Déplacer « ${escapeHtml(ref.module.code || ref.module.name)} »</h3>
    <form data-form="move-module" data-module-id="${modId}" class="mt-4 space-y-3">
      <div>
        <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Semestre de destination</label>
        <select name="dest" class="t-input w-full px-3 py-2 rounded-xl text-sm">
          ${options.map((o) => `<option value="${o.yearId}::${o.semId}" ${o.semId === ref.semester.id ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
        </select>
      </div>
      <div class="pt-3 flex flex-col-reverse sm:flex-row justify-end gap-2">
        <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">Annuler</button>
        <button type="submit" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold">Déplacer</button>
      </div>
    </form>
  `);
}

function moveModule(fd, modId) {
  const dest = String(fd.get('dest') || '');
  const [yId, sId] = dest.split('::');
  const ref = findModuleRef(modId, app.getState());
  const state = app.getState();
  const destY = state.years.find((y) => y.id === yId);
  const destS = destY?.semesters.find((s) => s.id === sId);
  if (!ref || !destS || ref.semester.id === destS.id) {
    closeModal();
    return;
  }
  app.patchState(() => {
    ref.semester.modules = ref.semester.modules.filter((m) => m.id !== modId);
    destS.modules.push(ref.module);
  });
  saveState(app.getState());
  closeModal();
  showToast(`Module déplacé vers ${destY.name} — ${destS.name}`, 'good');
  render();
}

function openUnitModal(modId, unitId = null) {
  const ref = findModuleRef(modId, app.getState());
  const unit = unitId ? ref?.module.units.find((u) => u.id === unitId) : null;
  const examWeight = unit?.examWeight ?? 0;
  openModal(`
    <h3 class="text-base font-bold">${unit ? "Modifier l'unité" : 'Ajouter une unité'}</h3>
    <form data-form="unit" data-module-id="${modId}" data-unit-id="${unitId || ''}" class="mt-4 space-y-3">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Code</label>
          <input name="code" required value="${escapeHtml(unit?.code || '')}" placeholder="BDR" class="t-input w-full px-3 py-2 rounded-xl text-sm uppercase" />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Nom complet</label>
          <input name="name" required value="${escapeHtml(unit?.name || '')}" placeholder="Bases de données" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Coef. module</label>
          <input name="weight" type="number" min="1" required value="${unit?.weight ?? 120}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Cours (%)</label>
          <input name="courseWeight" type="number" min="0" max="100" required value="${unit?.courseWeight ?? 80}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Labos (%)</label>
          <input name="labWeight" type="number" min="0" max="100" required value="${unit?.labWeight ?? 20}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
      </div>
      <div class="t-nested rounded-xl p-3 space-y-2.5">
        <label class="flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <div class="text-xs font-semibold" style="color: var(--text-main);">Inclure une section Examen</div>
            <div class="text-[11px]" style="color: var(--text-muted);">Ancien système HEIG-VD (ex. 50% continu / 50% examen)</div>
          </div>
          <input name="hasExam" type="checkbox" class="w-4 h-4" ${Number(examWeight) > 0 ? 'checked' : ''} data-toggle-exam-weight="1" />
        </label>
        <div id="exam-weight-wrap" class="${Number(examWeight) > 0 ? '' : 'hidden'}">
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Examen (%)</label>
          <input name="examWeight" type="number" min="0" max="100" step="1" value="${Number(examWeight) > 0 ? examWeight : 50}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
          <p class="text-[11px] mt-1" style="color: var(--text-faint);">Le total des pondérations (Cours + Labos + Examen) doit faire 100%.</p>
        </div>
      </div>
      <div class="pt-1 flex flex-col-reverse sm:flex-row justify-end gap-2">
        <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">Annuler</button>
        <button type="submit" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold">Enregistrer</button>
      </div>
    </form>
  `);
}

function saveUnit(fd, modId, unitId) {
  const ref = findModuleRef(modId, app.getState());
  if (!ref) return;
  const hasExam = fd.get('hasExam') === 'on' || fd.get('hasExam') === 'true';
  const examWeight = hasExam ? (parseFloat(fd.get('examWeight')) || 0) : 0;
  const data = {
    code: String(fd.get('code') || '').trim().toUpperCase(),
    name: String(fd.get('name') || '').trim(),
    weight: parseFloat(fd.get('weight')) || 100,
    courseWeight: parseFloat(fd.get('courseWeight')) || 0,
    labWeight: parseFloat(fd.get('labWeight')) || 0,
    examWeight,
  };
  if (!data.code || !data.name) return;
  const total = (Number(data.courseWeight) || 0) + (Number(data.labWeight) || 0) + (Number(data.examWeight) || 0);
  if (Math.abs(total - 100) > 0.001) {
    showToast(`La pondération totale doit faire 100% (actuellement ${total}%).`, 'bad');
    return;
  }
  if (hasExam && data.examWeight <= 0) {
    showToast("Le poids de l'examen doit être supérieur à 0%.", 'bad');
    return;
  }
  if (unitId) {
    const unit = ref.module.units.find((u) => u.id === unitId);
    if (unit) {
      // If exam disabled, keep existing grades array but hide/ignore by weight=0 (no data loss)
      app.patchState(() => {
        Object.assign(unit, data);
        if (!Array.isArray(unit.examGrades)) unit.examGrades = [];
        if (!unit.examMode) unit.examMode = 'equal';
        if (unit.examLocked === undefined) unit.examLocked = false;
      });
    }
  } else {
    const newId = uid('unit');
    app.patchState(() => {
      ref.module.units.push({
        id: newId,
        ...data,
        courseMode: 'different',
        labMode: 'equal',
        examMode: 'equal',
        courseLocked: false,
        labLocked: false,
        examLocked: false,
        courseGrades: [],
        labGrades: [],
        examGrades: [],
      });
    });
    app.setExpanded(newId, true);
  }
  saveState(app.getState());
  closeModal();
  showToast(unitId ? 'Unité mise à jour' : 'Unité ajoutée', 'good');
  render();
}

function openGradeModal(modId, unitId, section, itemId = null) {
  const ref = findModuleRef(modId, app.getState());
  const unit = ref?.module.units.find((u) => u.id === unitId);
  const arr = getSectionArray(unit, section);
  const item = itemId ? arr?.find((x) => x.id === itemId) : null;
  const secLabel = section === 'course' ? 'Test / Cours' : section === 'lab' ? 'Laboratoire' : 'Examen';
  openModal(`
    <h3 class="text-base font-bold">${item ? 'Modifier la note' : `Ajouter (${secLabel})`}</h3>
    <form data-form="grade" data-module-id="${modId}" data-unit-id="${unitId}" data-section="${section}" data-item-id="${itemId || ''}" class="mt-4 space-y-3">
      <div>
        <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Titre</label>
        <input name="title" required value="${escapeHtml(item?.title || '')}" placeholder="Ex: Labo 1, Eva 1, Examen" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Note (vide = à venir)</label>
          <input name="grade" type="number" step="0.1" min="1" max="6" value="${item?.grade ?? ''}" placeholder="1.0 – 6.0" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Coef (1/3, 40%, 1)</label>
          <input name="coef" required value="${escapeHtml(item?.coef ?? '1')}" class="t-input w-full px-3 py-2 rounded-xl text-sm font-mono" />
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Date (optionnel)</label>
          <input name="date" type="date" value="${escapeHtml(item?.date || '')}" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1" style="color: var(--text-muted);">Moy. classe (optionnel)</label>
          <input name="classAvg" type="number" step="0.1" min="1" max="6" value="${item?.classAvg ?? ''}" placeholder="Ex: 5.1" class="t-input w-full px-3 py-2 rounded-xl text-sm" />
        </div>
      </div>
      <div class="pt-3 flex flex-col-reverse sm:flex-row justify-end gap-2">
        <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">Annuler</button>
        <button type="submit" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold">Enregistrer</button>
      </div>
    </form>
  `);
}

function saveGrade(fd, modId, unitId, section, itemId) {
  const ref = findModuleRef(modId, app.getState());
  const unit = ref?.module.units.find((u) => u.id === unitId);
  if (!unit) return;
  const k = sectionKeys(section);
  const arr = unit[k.grades] || [];
  const coefRaw = String(fd.get('coef') || '').trim();
  if (parseCoef(coefRaw) <= 0) {
    showToast('Coefficient invalide (ex: 1, 1/3, 2/5, 40%)', 'bad');
    return;
  }
  const gRaw = String(fd.get('grade') ?? '').trim();
  const cRaw = String(fd.get('classAvg') ?? '').trim();
  const data = {
    title: String(fd.get('title') || '').trim(),
    coef: coefRaw,
    date: String(fd.get('date') || '').trim(),
    grade: gRaw !== '' ? parseFloat(gRaw) : null,
    classAvg: cRaw !== '' ? parseFloat(cRaw) : null,
  };
  if (!data.title) return;

  if (itemId) {
    const item = arr.find((x) => x.id === itemId);
    if (item) {
      app.patchState(() => Object.assign(item, data));
      if (data.grade !== null) app.clearSimGrade(item.id);
    }
  } else {
    app.patchState(() => { arr.push({ id: uid('g'), ...data }); unit[k.grades] = arr; });
  }
  saveState(app.getState());
  closeModal();
  showToast(itemId ? 'Note mise à jour' : 'Note ajoutée', 'good');
  render();
}

/* ---------------- Simulator actions ---------------- */
function applyMinimumVital() {
  const state = app.getState();
  const sem = getActiveSemester(state);
  if (!sem) return;
  const target = app.getSimTargetGrade();
  const simMap = {};
  let count = 0;
  const mods = app.getSimFilterModuleId() === 'ALL' ? (sem.modules || []) : (sem.modules || []).filter((m) => m.id === app.getSimFilterModuleId());
  for (const mod of mods) {
    for (const unit of (mod.units || [])) {
      for (const item of [...(unit.courseGrades || []), ...(unit.labGrades || []), ...(unit.examGrades || [])]) {
        if (item.grade === null || item.grade === '' || item.grade === undefined) {
          const req = calcMinRequiredForGrade(mod, unit, item, simMap, target);
          simMap[item.id] = req.modVal.state === 'needed' ? req.modVal.value : req.modVal.state === 'acquired' ? 1.0 : 6.0;
          count++;
        }
      }
    }
  }
  app.setSimGradesMap(simMap);
  showToast(`Minimum vital appliqué sur ${count} évaluation(s) (cible ${target.toFixed(1)})`, 'good');
  render();
}


// Start
init();
