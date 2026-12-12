let backdrop = null;
let content = null;
let pendingConfirmAction = null;

function ensure() {
  if (!backdrop) backdrop = document.getElementById('modal-backdrop');
  if (!content) content = document.getElementById('modal-content');
  return { backdrop, content };
}

export function openModal(html) {
  const { backdrop, content } = ensure();
  if (!backdrop || !content) return;
  content.innerHTML = html;
  backdrop.classList.remove('hidden');
  backdrop.classList.add('flex');
  backdrop.setAttribute('aria-hidden', 'false');

  // focus first focusable element for keyboard users
  requestAnimationFrame(() => {
    const focusable = content.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (focusable) focusable.focus({ preventScroll: true });
  });
}

export function closeModal() {
  const { backdrop, content } = ensure();
  if (!backdrop || !content) return;
  backdrop.classList.add('hidden');
  backdrop.classList.remove('flex');
  backdrop.setAttribute('aria-hidden', 'true');
  content.innerHTML = '';
  pendingConfirmAction = null;
}

export function isModalOpen() {
  const { backdrop } = ensure();
  return !!backdrop && !backdrop.classList.contains('hidden');
}

export function openConfirmModal({ title, message, confirmLabel = 'Supprimer', cancelLabel = 'Annuler', tone = 'danger', onConfirm }) {
  pendingConfirmAction = typeof onConfirm === 'function' ? onConfirm : null;
  const toneColor = tone === 'danger' ? 'var(--bad)' : 'var(--accent)';
  const toneSoft = tone === 'danger' ? 'var(--bad-soft)' : 'var(--accent-soft)';
  openModal(`
    <div class="flex items-start gap-3">
      <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background-color: ${toneSoft}; color: ${toneColor};">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
      </div>
      <div class="min-w-0">
        <h3 class="text-base font-bold">${escapeHtml(title)}</h3>
        <p class="text-xs sm:text-sm mt-1 leading-relaxed" style="color: var(--text-muted);">${escapeHtml(message)}</p>
      </div>
    </div>
    <div class="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-2">
      <button type="button" data-action="close-modal" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold"> ${escapeHtml(cancelLabel)} </button>
      <button type="button" data-action="confirm-modal" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white" style="background-color: ${toneColor};">${escapeHtml(confirmLabel)}</button>
    </div>
  `);
}

export function runPendingConfirm() {
  const fn = pendingConfirmAction;
  pendingConfirmAction = null;
  closeModal();
  if (typeof fn === 'function') fn();
}

export function bindModalGlobalHandlers() {
  const { backdrop } = ensure();
  if (!backdrop) return;

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isModalOpen()) {
      e.preventDefault();
      closeModal();
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t && t.matches && t.matches('[data-toggle-exam-weight]')) {
      const wrap = document.getElementById('exam-weight-wrap');
      if (wrap) wrap.classList.toggle('hidden', !t.checked);
    }
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
