import { escapeHtml, formatDateTime } from '../utils.js';
import { store } from '../state.js';

const TYPE_LABELS = {
  sale: '🛒 Sprzedaż / wydanie',
  delivery: '📦 Dostawa / przyjęcie',
  inventory: '📅 Korekta inwentaryzacji'
};

export function renderHistoryView() {
  const filter = document.getElementById('historyTypeFilter').value;
  const tbody = document.getElementById('historyTableBody');

  const list = store.state.movements.filter(m => filter === 'all' || m.type === filter);
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-table-cell">Brak zapisanych operacji dla wybranego filtra.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.slice(0, 250).map(m => {
    const sign = m.delta > 0 ? `+${m.delta}` : `${m.delta}`;
    const cls = m.delta < 0 ? 'minus' : 'plus';
    return `
      <tr>
        <td>${formatDateTime(m.at)}</td>
        <td><strong>${escapeHtml(m.productName)}</strong></td>
        <td><span class="loc-chip">${escapeHtml(m.locationText || '-')}</span></td>
        <td>${escapeHtml(TYPE_LABELS[m.type] || m.type)}</td>
        <td class="num-col"><span class="diff-badge ${cls}">${escapeHtml(sign)} szt.</span></td>
        <td class="num-col"><strong>${escapeHtml(m.qtyAfter)} szt.</strong></td>
        <td>${escapeHtml(m.note || '')}</td>
      </tr>
    `;
  }).join('');
}
