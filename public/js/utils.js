export const STORAGE_KEY = 'magazynek_state_v1';

export const CATEGORY_META = {
  sluchawki: { label: 'Słuchawki', defaultIcon: '🎧' },
  myszki:    { label: 'Myszki i klawiatury', defaultIcon: '🖱️' },
  tusze:     { label: 'Tusze i tonery', defaultIcon: '🖨️' },
  kable:     { label: 'Kable i pamięci', defaultIcon: '🔌' },
  inne:      { label: 'Inne akcesoria', defaultIcon: '📦' }
};

/** Klasa z kolorem kategorii, ten sam kolor na planie, liście i filtrach. */
export function categoryClass(category) {
  return `cat-${Object.hasOwn(CATEGORY_META, category) ? category : 'inne'}`;
}

export const WIDTH_CYCLE = ['normal', 'wide', 'narrow'];

export const WIDTH_LABELS = {
  narrow: 'Wąska',
  normal: 'Normalna',
  wide: 'Szeroka'
};

export const ALLOWED_ICONS = new Set(['🎧', '🖱️', '⌨️', '🖨️', '🖤', '🌈', '🔌', '💾', '🔋', '📦']);

export function safeIcon(value) {
  return ALLOWED_ICONS.has(value) ? value : '📦';
}

export function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function currentYearMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleString('pl-PL', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatMoney(val) {
  if (val == null || val === '' || Number.isNaN(Number(val))) return '-';
  return Number(val).toLocaleString('pl-PL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + '\u00a0zł';
}

export function formatMonthHuman(ym) {
  if (!ym || !ym.includes('-')) return ym || '';
  const [y, m] = ym.split('-').map(Number);
  const months = [
    'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
    'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
  ];
  return `${months[(m - 1) % 12] || ym} ${y}`;
}

/**
 * Polska odmiana liczebników: pluralPl(1, 'półka', 'półki', 'półek')
 */
export function pluralPl(count, one, few, many) {
  const n = Math.abs(Number(count) || 0);
  if (n === 1) return `${n} ${one}`;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
    return `${n} ${few}`;
  }
  return `${n} ${many}`;
}

export function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, actions) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const el = document.createElement('div');
  el.className = 'toast';

  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);

  if (Array.isArray(actions)) {
    actions.forEach(act => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = act.label;
      btn.onclick = () => {
        act.onClick();
        el.remove();
      };
      el.appendChild(btn);
    });
  }

  container.appendChild(el);
  while (container.children.length > 3) container.firstElementChild.remove();
  setTimeout(() => {
    if (el.parentNode) el.remove();
  }, 5500);
}
