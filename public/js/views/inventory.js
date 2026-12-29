import {
  CATEGORY_META,
  currentYearMonth,
  escapeHtml,
  formatDateTime,
  formatMoney,
  formatMonthHuman,
  safeIcon,
  showToast,
  uid
} from '../utils.js';
import { store, saveState, getOrderedProducts } from '../state.js';
import { exportClosedMonthToExcel } from '../excel-reports.js';
import { openConfirmDialog, openSnapshotPreviewModal } from '../modals.js';

function getDiffBadgeHtml(checked, diff) {
  if (!checked) return '<span class="muted">Nie sprawdzono</span>';
  if (diff === 0) return '<span class="diff-badge ok">✓ Zgodny (0)</span>';
  if (diff < 0) return `<span class="diff-badge minus">Brak: ${diff} szt.</span>`;
  return `<span class="diff-badge plus">Nadwyżka: +${diff} szt.</span>`;
}

function updateInventoryProgressUI() {
  const draft = store.state.inventoryDraft;
  const total = store.state.products.length;
  let checkedCount = 0;
  let diffItemsCount = 0;

  for (const prod of store.state.products) {
    const entry = draft.counts[prod.id];
    if (entry && entry.checked) {
      checkedCount++;
      if (Number(entry.countedQty) !== prod.qty) diffItemsCount++;
    }
  }

  const pct = total > 0 ? Math.round((checkedCount / total) * 100) : 0;
  document.getElementById('invProgressLabel').textContent = `Sprawdzono z półki: ${checkedCount} z ${total} pozycji (${pct}%)`;
  document.getElementById('invProgressBar').style.width = `${pct}%`;

  const summaryEl = document.getElementById('invSummaryDiffs');
  if (diffItemsCount === 0) {
    summaryEl.innerHTML = `<span class="inv-summary-ok">✓ Brak różnic inwentaryzacyjnych (${checkedCount}/${total} odhaczonych)</span>`;
  } else {
    summaryEl.innerHTML = `<span class="inv-summary-warn">⚠️ Wykryto różnice na ${diffItemsCount} pozycjach - zatwierdzenie zaktualizuje stan na półce</span>`;
  }
}

export function renderClosedMonthsArchive() {
  const box = document.getElementById('closedMonthsList');
  if (!store.state.closedMonths || store.state.closedMonths.length === 0) {
    box.innerHTML = `<p class="muted">Jeszcze nie zamknięto żadnego miesiąca. Po zatwierdzeniu spisu pojawi się tutaj gotowy raport z możliwością pobrania Excela w każdej chwili.</p>`;
    return;
  }

  box.innerHTML = store.state.closedMonths.map(snap => `
    <div class="closed-month-item">
      <div class="closed-month-top">
        <span>📅 ${escapeHtml(formatMonthHuman(snap.month))}</span>
        <span class="tab-pill">${escapeHtml(snap.totalUnits)} szt.</span>
      </div>
      <div class="muted closed-month-meta">
        Spisał(a): <strong>${escapeHtml(snap.person || '-')}</strong> • ${formatDateTime(snap.closedAt)}<br/>
        Pozycji: ${escapeHtml(snap.items.length)} • Wartość: <strong>${formatMoney(snap.totalValue)}</strong>
      </div>
      <div class="closed-month-actions">
        <button type="button" class="btn btn-sm btn-outline" data-snap-view="${escapeHtml(snap.id)}">👁️ Podgląd</button>
        <button type="button" class="btn btn-sm btn-excel" data-snap-xlsx="${escapeHtml(snap.id)}">📊 Excel (.xlsx)</button>
      </div>
    </div>
  `).join('');

  box.querySelectorAll('[data-snap-view]').forEach(b => {
    b.onclick = () => openSnapshotPreviewModal(b.dataset.snapView);
  });
  box.querySelectorAll('[data-snap-xlsx]').forEach(b => {
    b.onclick = () => {
      const snap = store.state.closedMonths.find(s => s.id === b.dataset.snapXlsx);
      if (snap) exportClosedMonthToExcel(snap);
    };
  });
}

export function renderInventoryView() {
  const draft = store.state.inventoryDraft;
  const monthInput = document.getElementById('invMonthInput');
  const personInput = document.getElementById('invPersonInput');
  const noteInput = document.getElementById('invNoteInput');

  if (document.activeElement !== monthInput) monthInput.value = draft.month || currentYearMonth();
  if (document.activeElement !== personInput) personInput.value = draft.person || '';
  if (document.activeElement !== noteInput) noteInput.value = draft.note || '';

  const container = document.getElementById('invChecklistContainer');
  let html = '';

  for (const rack of store.state.racks) {
    for (const shelf of rack.shelves) {
      const shelfProds = store.state.products.filter(p => p.shelfId === shelf.id);
      if (shelfProds.length === 0) continue;

      const headerTitle = store.state.racks.length > 1 ? `${rack.name} - ${shelf.name}` : shelf.name;
      let innerHtml = '';

      for (const comp of shelf.compartments) {
        const compProds = shelfProds.filter(p => p.compartmentId === comp.id);
        if (compProds.length === 0) continue;

        innerHtml += `<div class="inv-comp-subheader">📍 Część półki: ${escapeHtml(comp.name)}</div>`;

        for (const prod of compProds) {
          const entry = draft.counts[prod.id] || { countedQty: prod.qty, checked: false, comment: '' };
          const counted = entry.checked ? Number(entry.countedQty) : prod.qty;
          const diff = counted - prod.qty;

          let rowCls = '';
          if (entry.checked) rowCls = diff === 0 ? 'checked-ok' : 'checked-diff';

          innerHtml += `
            <div class="inv-row ${rowCls}" data-inv-prod="${escapeHtml(prod.id)}">
              <div>
                <strong>${safeIcon(prod.icon)} ${escapeHtml(prod.name)}</strong>
                ${prod.sku ? `<div class="muted table-note">${escapeHtml(prod.sku)}</div>` : ''}
              </div>
              <div>
                <span class="muted inv-sys-label">W programie:</span>
                <strong>${prod.qty} szt.</strong>
              </div>
              <div class="inv-count-controls">
                <input type="number" min="0" step="1" class="inv-count-input"
                       data-inv-input="${escapeHtml(prod.id)}"
                       value="${escapeHtml(counted)}"
                       title="Wpisz faktyczną liczbę sztuk policzoną na półce" />
                <button type="button" class="btn btn-sm ${entry.checked ? 'btn-success' : 'btn-outline'}"
                        data-inv-check="${escapeHtml(prod.id)}"
                        title="Potwierdź policzony stan z półki">
                  ${entry.checked ? '✓' : 'Zatwierdź'}
                </button>
              </div>
              <div data-inv-diff="${escapeHtml(prod.id)}">${getDiffBadgeHtml(entry.checked, diff)}</div>
              <div>
                <input type="text" class="input-control inv-comment-input"
                       placeholder="Uwaga (opcjonalnie)..."
                       data-inv-comment="${escapeHtml(prod.id)}"
                       value="${escapeHtml(entry.comment || '')}" />
              </div>
            </div>
          `;
        }
      }

      html += `
        <div class="inv-shelf-group">
          <div class="inv-shelf-header">
            <span>🗄️ ${escapeHtml(headerTitle)}</span>
            <span>${shelfProds.length} poz.</span>
          </div>
          ${innerHtml}
        </div>
      `;
    }
  }

  container.innerHTML = html || '<p class="muted">Brak towarów na półkach.</p>';
  updateInventoryProgressUI();

  // BUGFIX: Update row in-place on number input instead of full re-render (prevents focus loss & setSelectionRange error on type="number")
  container.querySelectorAll('[data-inv-input]').forEach(inp => {
    inp.addEventListener('input', () => {
      const pid = inp.dataset.invInput;
      const prod = store.state.products.find(p => p.id === pid);
      if (!prod) return;
      const val = Math.max(0, parseInt(inp.value, 10) || 0);
      const prev = draft.counts[pid] || { comment: '' };
      draft.counts[pid] = { ...prev, countedQty: val, checked: true };

      const row = inp.closest('.inv-row');
      const diff = val - prod.qty;
      if (row) {
        row.classList.remove('checked-ok', 'checked-diff');
        row.classList.add(diff === 0 ? 'checked-ok' : 'checked-diff');
        const diffEl = row.querySelector(`[data-inv-diff="${CSS.escape(pid)}"]`);
        if (diffEl) diffEl.innerHTML = getDiffBadgeHtml(true, diff);
        const btn = row.querySelector(`[data-inv-check="${CSS.escape(pid)}"]`);
        if (btn) {
          btn.className = 'btn btn-sm btn-success';
          btn.textContent = '✓';
        }
      }

      updateInventoryProgressUI();
      saveState();
    });
  });

  container.querySelectorAll('[data-inv-check]').forEach(btn => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.invCheck;
      const prod = store.state.products.find(p => p.id === pid);
      const inp = container.querySelector(`[data-inv-input="${CSS.escape(pid)}"]`);
      const val = Math.max(0, parseInt(inp.value, 10) || 0);
      const prev = draft.counts[pid] || { comment: '' };
      const nextChecked = !prev.checked;
      draft.counts[pid] = {
        ...prev,
        countedQty: nextChecked ? val : (prod ? prod.qty : 0),
        checked: nextChecked
      };
      saveState();
      renderInventoryView();
    });
  });

  container.querySelectorAll('[data-inv-comment]').forEach(inp => {
    inp.addEventListener('change', () => {
      const pid = inp.dataset.invComment;
      const prod = store.state.products.find(p => p.id === pid);
      const prev = draft.counts[pid] || { countedQty: prod ? prod.qty : 0, checked: false };
      draft.counts[pid] = { ...prev, comment: inp.value };
      saveState();
    });
  });

  renderClosedMonthsArchive();
}

export async function finalizeAndCloseMonth(renderAll) {
  if (store.state.products.length === 0) {
    showToast('Brak produktów na półkach do zinwentaryzowania.');
    return;
  }

  const draft = store.state.inventoryDraft;
  const month = document.getElementById('invMonthInput').value || currentYearMonth();
  const person = document.getElementById('invPersonInput').value.trim();
  const note = document.getElementById('invNoteInput').value.trim();

  const unchecked = store.state.products.filter(p => !(draft.counts[p.id] && draft.counts[p.id].checked));
  if (unchecked.length > 0) {
    const ok = await openConfirmDialog({
      title: 'Zamknąć inwentaryzację?',
      message: `Nie odhaczono jeszcze ${unchecked.length} pozycji (zostaną przyjęte w ilości zgodnej z obecnym stanem w programie). Czy zatwierdzić i zamknąć inwentaryzację za ${formatMonthHuman(month)}?`,
      confirmLabel: 'Zatwierdź i zamknij'
    });
    if (!ok) return;
  }

  const ordered = getOrderedProducts();
  const snapItems = [];
  let totalUnits = 0;
  let totalValue = 0;

  for (const { prod, loc } of ordered) {
    const entry = draft.counts[prod.id];
    const systemQty = prod.qty;
    const countedQty = entry && entry.checked ? Number(entry.countedQty) : systemQty;
    const diff = countedQty - systemQty;
    const price = prod.price != null && prod.price !== '' ? Number(prod.price) : 0;
    const lineValue = countedQty * price;

    totalUnits += countedQty;
    totalValue += lineValue;

    snapItems.push({
      productId: prod.id,
      name: prod.name,
      sku: prod.sku || '',
      category: (CATEGORY_META[prod.category] && CATEGORY_META[prod.category].label) || 'Inne',
      shelfName: loc.shelfLabel,
      compartmentName: loc.compLabel,
      systemQty,
      countedQty,
      diff,
      price,
      lineValue,
      comment: (entry && entry.comment) || ''
    });

    if (diff !== 0) {
      prod.qty = countedQty;
      store.state.movements.unshift({
        id: uid('mov'),
        at: new Date().toISOString(),
        productId: prod.id,
        productName: prod.name,
        locationText: loc.fullLabel,
        type: 'inventory',
        delta: diff,
        qtyAfter: countedQty,
        note: `Korekta inwentaryzacyjna (${formatMonthHuman(month)})${entry && entry.comment ? ': ' + entry.comment : ''}`
      });
    }
  }

  const snapshot = {
    id: uid('inv'),
    month,
    closedAt: new Date().toISOString(),
    person,
    note,
    totalUnits,
    totalValue,
    items: snapItems
  };

  store.state.closedMonths.unshift(snapshot);
  store.state.defaultPerson = person;
  store.state.inventoryDraft = {
    month: currentYearMonth(),
    person,
    note: '',
    counts: {}
  };

  saveState();
  if (store.serverConnected) {
    try {
      await fetch('/api/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: month, data: snapshot })
      });
    } catch (_) {}
  }

  renderAll();
  exportClosedMonthToExcel(snapshot);
  showToast(`Zamknięto inwentaryzację za ${formatMonthHuman(month)} i pobrano plik Excel!`);
}
