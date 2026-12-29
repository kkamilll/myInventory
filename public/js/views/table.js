import {
  CATEGORY_META,
  categoryClass,
  escapeHtml,
  formatMoney,
  pluralPl,
  safeIcon
} from '../utils.js';
import { store, getOrderedProducts, matchesFilter } from '../state.js';
import { openProductModal, openStockMoveModal } from '../modals.js';

function sortOrderedItems(items) {
  const { field, dir } = store.tableSort;
  if (field === 'location' && dir === 'asc') return items;

  const mult = dir === 'desc' ? -1 : 1;
  return [...items].sort((a, b) => {
    if (field === 'location') {
      return a.loc.shelfLabel.localeCompare(b.loc.shelfLabel, 'pl') * mult;
    }
    if (field === 'name') {
      return a.prod.name.localeCompare(b.prod.name, 'pl') * mult;
    }
    if (field === 'qty') {
      return (a.prod.qty - b.prod.qty) * mult;
    }
    if (field === 'price') {
      return ((Number(a.prod.price) || 0) - (Number(b.prod.price) || 0)) * mult;
    }
    if (field === 'value') {
      const va = (Number(a.prod.price) || 0) * a.prod.qty;
      const vb = (Number(b.prod.price) || 0) * b.prod.qty;
      return (va - vb) * mult;
    }
    return 0;
  });
}

export function renderTable({ adjustStockQuick }) {
  const tbody = document.getElementById('stockTableBody');
  const tfoot = document.getElementById('stockTableFoot');

  // Strzałki sortowania w nagłówkach
  document.querySelectorAll('#stockTable th[data-sort]').forEach(th => {
    const f = th.dataset.sort;
    th.classList.toggle('sort-active', store.tableSort.field === f);
    const arrow = th.querySelector('.sort-arrow');
    if (arrow) {
      arrow.textContent = store.tableSort.field === f
        ? (store.tableSort.dir === 'asc' ? '↑' : '↓')
        : '↕';
    }
  });

  const filtered = getOrderedProducts().filter(({ prod }) => matchesFilter(prod));
  const ordered = sortOrderedItems(filtered);

  if (ordered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-table-cell">Brak towarów spełniających wybrane filtry.</td></tr>`;
    tfoot.innerHTML = '';
    return;
  }

  let sumQty = 0;
  let sumValue = 0;

  tbody.innerHTML = ordered.map(({ prod, loc }) => {
    const price = prod.price != null && prod.price !== '' ? Number(prod.price) : null;
    const rowVal = price != null ? price * prod.qty : null;
    sumQty += prod.qty;
    if (rowVal != null) sumValue += rowVal;

    const min = prod.minQty != null ? Number(prod.minQty) : 2;
    const badgeCls = prod.qty <= 0 ? 'zero' : (prod.qty <= min ? 'low' : '');

    return `
      <tr>
        <td>
          <strong>${escapeHtml(loc.compLabel)}</strong>
          <div class="muted table-note">${escapeHtml(loc.shelfLabel)}</div>
        </td>
        <td><span class="cat-tag ${categoryClass(prod.category)}">${(CATEGORY_META[prod.category] && CATEGORY_META[prod.category].label) || 'Inne'}</span></td>
        <td>
          <strong>${safeIcon(prod.icon)} ${escapeHtml(prod.name)}</strong>
          ${prod.sku ? `<div class="table-code">${escapeHtml(prod.sku)}</div>` : ''}
          ${prod.notes ? `<div class="muted table-note">${escapeHtml(prod.notes)}</div>` : ''}
        </td>
        <td class="num-col"><span class="qty-pill ${badgeCls}">${prod.qty} szt.</span></td>
        <td class="no-print">
          <div class="quick-stepper">
            <button type="button" class="step-btn minus" data-tbl-minus="${escapeHtml(prod.id)}" title="Sprzedaż -1">−</button>
            <button type="button" class="step-btn plus" data-tbl-plus="${escapeHtml(prod.id)}" title="Dostawa +1">＋</button>
            <button type="button" class="step-btn more" data-tbl-move="${escapeHtml(prod.id)}" title="Więcej / notatka">±</button>
          </div>
        </td>
        <td class="num-col">${price != null ? formatMoney(price) : '-'}</td>
        <td class="num-col"><strong>${rowVal != null ? formatMoney(rowVal) : '-'}</strong></td>
        <td class="no-print">
          <button type="button" class="btn btn-sm btn-ghost" data-tbl-edit="${escapeHtml(prod.id)}">Edytuj</button>
        </td>
      </tr>
    `;
  }).join('');

  tfoot.innerHTML = `
    <tr class="table-summary-row">
      <td colspan="3">PODSUMOWANIE (${pluralPl(ordered.length, 'pozycja', 'pozycje', 'pozycji')})</td>
      <td class="num-col">${sumQty} szt.</td>
      <td class="no-print"></td>
      <td class="num-col">Razem wartość:</td>
      <td class="num-col">${formatMoney(sumValue)}</td>
      <td class="no-print"></td>
    </tr>
  `;

  tbody.querySelectorAll('[data-tbl-minus]').forEach(b => {
    b.onclick = () => adjustStockQuick(b.dataset.tblMinus, -1, 'sale');
  });
  tbody.querySelectorAll('[data-tbl-plus]').forEach(b => {
    b.onclick = () => adjustStockQuick(b.dataset.tblPlus, +1, 'delivery');
  });
  tbody.querySelectorAll('[data-tbl-move]').forEach(b => {
    b.onclick = () => openStockMoveModal(b.dataset.tblMove);
  });
  tbody.querySelectorAll('[data-tbl-edit]').forEach(b => {
    b.onclick = () => openProductModal(b.dataset.tblEdit);
  });
}

export function bindTableSorting(onSort) {
  document.querySelectorAll('#stockTable th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const field = th.dataset.sort;
      if (store.tableSort.field === field) {
        store.tableSort.dir = store.tableSort.dir === 'asc' ? 'desc' : 'asc';
      } else {
        store.tableSort.field = field;
        store.tableSort.dir = 'asc';
      }
      onSort();
    });
  });
}
