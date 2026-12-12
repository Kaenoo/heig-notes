let container = null;

function ensureContainer() {
  if (!container) container = document.getElementById('toast-container');
  return container;
}

export function showToast(message, tone = 'info') {
  const root = ensureContainer();
  if (!root) return;
  const el = document.createElement('div');
  const borderCol = tone === 'good' ? 'var(--good)' : tone === 'bad' ? 'var(--bad)' : 'var(--accent)';
  el.className = 'toast pointer-events-auto t-card rounded-xl px-4 py-3 text-sm fade-in';
  el.style.borderLeft = `4px solid ${borderCol}`;
  el.style.boxShadow = 'var(--shadow)';
  el.textContent = message;
  root.appendChild(el);
  window.setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.18s ease';
    window.setTimeout(() => el.remove(), 180);
  }, 2600);
}
