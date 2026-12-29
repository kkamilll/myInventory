import {
  CATEGORY_META,
  escapeHtml,
  formatDateTime,
  formatMoney,
  formatMonthHuman,
  safeIcon,
  showToast,
  uid
} from './utils.js';
import { store, saveState, getActiveRack, getProductLocation } from './state.js';
import { exportClosedMonthToExcel } from './excel-reports.js';

let selectedModalIcon = '🎧';
let selectedModalColor = 'slate';
let activeMoveType = 'sale';
let previewSnapshotId = null;
let dialogResolve = null;

// ==================== CUSTOM PROMPT & CONFIRM DIALOG ====================
export function openConfirmDialog({ title, message, confirmLabel = 'Potwierdź', danger = false }) {
  return new Promise(resolve => {
    dialogResolve = resolve;
    const modal = document.getElementById('dialogModal');
    document.getElementById('dialogModalTitle').textContent = title;
    document.getElementById('dialogModalMessage').textContent = message;
    const inputWrap = document.getElementById('dialogInputWrap');
    inputWrap.classList.add('hidden');
    const confirmBtn = document.getElementById('dialogConfirmBtn');
    confirmBtn.textContent = confirmLabel;
    confirmBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    modal.classList.remove('hidden');
    confirmBtn.focus();
  });
}

export function openPromptDialog({ title, message = '', defaultValue = '', placeholder = '', confirmLabel = 'Zapisz' }) {
  return new Promise(resolve => {
    dialogResolve = resolve;
    const modal = document.getElementById('dialogModal');
    document.getElementById('dialogModalTitle').textContent = title;
    document.getElementById('dialogModalMessage').textContent = message;
    document.getElementById('dialogModalMessage').classList.toggle('hidden', !message);
    const inputWrap = document.getElementById('dialogInputWrap');
    inputWrap.classList.remove('hidden');
    const input = document.getElementById('dialogInput');
    input.value = defaultValue;
    input.placeholder = placeholder;
    const confirmBtn = document.getElementById('dialogConfirmBtn');
    confirmBtn.textContent = confirmLabel;
    confirmBtn.className = 'btn btn-primary';
    modal.classList.remove('hidden');
    setTimeout(() => {
      input.focus();
      input.select();
    }, 20);
  });
}

function closeDialog(result) {
  const modal = document.getElementById('dialogModal');
  modal.classList.add('hidden');
  document.getElementById('dialogModalMessage').classList.remove('hidden');
  if (dialogResolve) {
    const fn = dialogResolve;
    dialogResolve = null;
    fn(result);
  }
}

// ==================== PRODUCT MODAL ====================
function populateShelfSelects(selectedShelfId, selectedCompId) {
  const shelfSelect = document.getElementById('prodShelfSelect');
  const compSelect = document.getElementById('prodCompartmentSelect');

  const options = [];
  for (const rack of store.state.racks) {
    for (const shelf of rack.shelves) {
      const prefix = store.state.racks.length > 1 ? `${rack.name} → ` : '';
      options.push(`<option value="${escapeHtml(shelf.id)}">${escapeHtml(prefix + shelf.name)}</option>`);
    }
  }
  shelfSelect.innerHTML = options.join('');

  if (selectedShelfId && store.state.racks.some(r => r.shelves.some(s => s.id === selectedShelfId))) {
    shelfSelect.value = selectedShelfId;
  }

  const updateComps = (preferCompId) => {
    const chosenShelfId = shelfSelect.value;
    let foundShelf = null;
    for (const r of store.state.racks) {
      const s = r.shelves.find(sh => sh.id === chosenShelfId);
      if (s) { foundShelf = s; break; }
    }
    if (!foundShelf) return;
    compSelect.innerHTML = foundShelf.compartments.map(c =>
      `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`
    ).join('');
    if (preferCompId && foundShelf.compartments.some(c => c.id === preferCompId)) {
      compSelect.value = preferCompId;
    }
  };

  shelfSelect.onchange = () => updateComps(null);
  updateComps(selectedCompId);
}

function setModalIconAndColor(icon, color) {
  selectedModalIcon = icon || '🎧';
  selectedModalColor = color || 'slate';

  document.querySelectorAll('#iconPicker .icon-choice').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.icon === selectedModalIcon);
  });
  document.querySelectorAll('#colorPicker .color-choice').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.color === selectedModalColor);
  });
}

export function openProductModal(prodId, presetRackId, presetShelfId, presetCompId) {
  const isEdit = Boolean(prodId);
  const prod = isEdit ? store.state.products.find(p => p.id === prodId) : null;

  document.getElementById('productModalTitle').textContent = isEdit ? 'Edytuj towar na półce' : 'Dodaj nowy towar na półkę';
  document.getElementById('prodId').value = prod ? prod.id : '';
  document.getElementById('prodName').value = prod ? prod.name : '';
  document.getElementById('prodSku').value = prod ? (prod.sku || '') : '';
  document.getElementById('prodCategory').value = prod ? (prod.category || 'inne') : 'sluchawki';
  document.getElementById('prodQty').value = prod ? prod.qty : 1;
  document.getElementById('prodMinQty').value = prod && prod.minQty != null ? prod.minQty : 2;
  document.getElementById('prodPrice').value = prod && prod.price != null ? prod.price : '';
  document.getElementById('prodNotes').value = prod ? (prod.notes || '') : '';

  setModalIconAndColor(prod ? prod.icon : '🎧', prod ? prod.color : 'slate');

  const activeRack = getActiveRack();
  const defShelfId = prod ? prod.shelfId : (presetShelfId || activeRack.shelves[0].id);
  const defCompId = prod ? prod.compartmentId : (presetCompId || activeRack.shelves[0].compartments[0].id);
  populateShelfSelects(defShelfId, defCompId);

  document.getElementById('btnDeleteProduct').classList.toggle('hidden', !isEdit);
  document.getElementById('productModal').classList.remove('hidden');
  setTimeout(() => document.getElementById('prodName').focus(), 30);
}

// ==================== STOCK MOVE MODAL ====================
function syncMoveModalUI(prod) {
  document.querySelectorAll('.move-type-btn').forEach(btn => {
    const t = btn.dataset.movetype;
    btn.classList.remove('active-sale', 'active-delivery');
    if (t === activeMoveType) {
      btn.classList.add(t === 'sale' ? 'active-sale' : 'active-delivery');
    }
  });
  const qtyVal = Math.max(1, parseInt(document.getElementById('moveQtyInput').value, 10) || 1);
  const next = activeMoveType === 'sale' ? Math.max(0, prod.qty - qtyVal) : prod.qty + qtyVal;
  document.getElementById('movePreviewBox').textContent = `${prod.qty} szt. → ${next} szt.`;
}

export function openStockMoveModal(prodId) {
  const prod = store.state.products.find(p => p.id === prodId);
  if (!prod) return;
  const loc = getProductLocation(prod);

  document.getElementById('moveProdId').value = prod.id;
  document.getElementById('stockMoveTitle').textContent = `${safeIcon(prod.icon)} ${prod.name}`;
  document.getElementById('moveProdLocation').textContent = `📍 ${loc.fullLabel} • Aktualnie: ${prod.qty} szt.`;
  document.getElementById('moveQtyInput').value = 1;
  document.getElementById('moveNoteInput').value = '';

  activeMoveType = prod.qty > 0 ? 'sale' : 'delivery';
  syncMoveModalUI(prod);
  document.getElementById('stockMoveModal').classList.remove('hidden');
  const qtyInput = document.getElementById('moveQtyInput');
  qtyInput.focus();
  qtyInput.select();
}

// ==================== SNAPSHOT PREVIEW MODAL ====================
export function openSnapshotPreviewModal(snapId) {
  const snap = store.state.closedMonths.find(s => s.id === snapId);
  if (!snap) return;
  previewSnapshotId = snap.id;

  document.getElementById('snapshotModalTitle').textContent =
    `📅 Inwentaryzacja miesięczna: ${formatMonthHuman(snap.month)}`;

  const rowsHtml = snap.items.map(it => {
    const diffTxt = it.diff === 0 ? '0' : (it.diff > 0 ? `+${it.diff}` : `${it.diff}`);
    return `
      <tr>
        <td>${escapeHtml(it.shelfName)}</td>
        <td>${escapeHtml(it.compartmentName)}</td>
        <td><strong>${escapeHtml(it.name)}</strong> ${it.sku ? `<span class="muted">(${escapeHtml(it.sku)})</span>` : ''}</td>
        <td class="num-col">${escapeHtml(it.systemQty)}</td>
        <td class="num-col"><strong>${escapeHtml(it.countedQty)} szt.</strong></td>
        <td class="num-col">${escapeHtml(diffTxt)}</td>
        <td class="num-col">${it.price ? formatMoney(it.price) : '-'}</td>
        <td class="num-col">${it.price ? formatMoney(it.lineValue) : '-'}</td>
        <td>${escapeHtml(it.comment || '')}</td>
      </tr>
    `;
  }).join('');

  document.getElementById('snapshotModalBody').innerHTML = `
    <div class="snapshot-meta-bar">
      <div><strong>Osoba spisująca:</strong> ${escapeHtml(snap.person || '-')}</div>
      <div><strong>Data zamknięcia:</strong> ${formatDateTime(snap.closedAt)}</div>
      <div><strong>Łącznie na półkach:</strong> ${escapeHtml(snap.totalUnits)} szt. (${formatMoney(snap.totalValue)})</div>
      ${snap.note ? `<div style="width:100%"><strong>Uwagi:</strong> ${escapeHtml(snap.note)}</div>` : ''}
    </div>
    <div class="table-responsive">
      <table class="data-table">
        <thead>
          <tr>
            <th>Półka</th>
            <th>Część półki</th>
            <th>Towar</th>
            <th class="num-col">W systemie</th>
            <th class="num-col">Na półce</th>
            <th class="num-col">Różnica</th>
            <th class="num-col">Cena</th>
            <th class="num-col">Wartość</th>
            <th>Uwagi</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;

  document.getElementById('snapshotModal').classList.remove('hidden');
}

export function bindModalEvents({ renderAll, adjustStockQuick, renderClosedMonthsArchive }) {
  // Dialog form (Prompt / Confirm)
  document.getElementById('dialogForm').addEventListener('submit', e => {
    e.preventDefault();
    const isPrompt = !document.getElementById('dialogInputWrap').classList.contains('hidden');
    if (isPrompt) {
      closeDialog(document.getElementById('dialogInput').value);
    } else {
      closeDialog(true);
    }
  });
  document.getElementById('dialogCancelBtn').addEventListener('click', () => closeDialog(null));
  document.getElementById('dialogCloseBtn').addEventListener('click', () => closeDialog(null));
  document.getElementById('dialogModal').addEventListener('click', e => {
    if (e.target.id === 'dialogModal') closeDialog(null);
  });

  // Category -> default icon
  document.getElementById('prodCategory').addEventListener('change', e => {
    const cat = e.target.value;
    if (CATEGORY_META[cat]) {
      setModalIconAndColor(CATEGORY_META[cat].defaultIcon, selectedModalColor);
    }
  });

  document.querySelectorAll('#iconPicker .icon-choice').forEach(btn => {
    btn.addEventListener('click', () => setModalIconAndColor(btn.dataset.icon, selectedModalColor));
  });
  document.querySelectorAll('#colorPicker .color-choice').forEach(btn => {
    btn.addEventListener('click', () => setModalIconAndColor(selectedModalIcon, btn.dataset.color));
  });

  // Product form submit
  document.getElementById('productForm').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('prodId').value;
    const name = document.getElementById('prodName').value.trim();
    if (!name) return;

    const shelfId = document.getElementById('prodShelfSelect').value;
    const compartmentId = document.getElementById('prodCompartmentSelect').value;
    let ownerRackId = store.state.racks[0].id;
    for (const r of store.state.racks) {
      if (r.shelves.some(s => s.id === shelfId)) { ownerRackId = r.id; break; }
    }

    const qty = Math.max(0, parseInt(document.getElementById('prodQty').value, 10) || 0);
    const minQty = Math.max(0, parseInt(document.getElementById('prodMinQty').value, 10) || 0);
    const rawPrice = document.getElementById('prodPrice').value;
    const price = rawPrice !== '' ? Number(rawPrice) : null;

    if (id) {
      const existing = store.state.products.find(p => p.id === id);
      if (existing) {
        const prevQty = existing.qty;
        existing.name = name;
        existing.sku = document.getElementById('prodSku').value.trim();
        existing.category = document.getElementById('prodCategory').value;
        existing.icon = selectedModalIcon;
        existing.color = selectedModalColor;
        existing.rackId = ownerRackId;
        existing.shelfId = shelfId;
        existing.compartmentId = compartmentId;
        existing.qty = qty;
        existing.minQty = minQty;
        existing.price = price;
        existing.notes = document.getElementById('prodNotes').value.trim();

        if (qty !== prevQty) {
          const loc = getProductLocation(existing);
          store.state.movements.unshift({
            id: uid('mov'),
            at: new Date().toISOString(),
            productId: existing.id,
            productName: existing.name,
            locationText: loc.fullLabel,
            type: qty > prevQty ? 'delivery' : 'sale',
            delta: qty - prevQty,
            qtyAfter: qty,
            note: 'Zmiana ręczna w edycji karty towaru'
          });
        }
      }
    } else {
      const created = {
        id: uid('prod'),
        name,
        sku: document.getElementById('prodSku').value.trim(),
        category: document.getElementById('prodCategory').value,
        icon: selectedModalIcon,
        color: selectedModalColor,
        rackId: ownerRackId,
        shelfId,
        compartmentId,
        qty,
        minQty,
        price,
        notes: document.getElementById('prodNotes').value.trim()
      };
      store.state.products.push(created);
      const loc = getProductLocation(created);
      if (qty > 0) {
        store.state.movements.unshift({
          id: uid('mov'),
          at: new Date().toISOString(),
          productId: created.id,
          productName: created.name,
          locationText: loc.fullLabel,
          type: 'delivery',
          delta: qty,
          qtyAfter: qty,
          note: 'Dodanie nowego towaru na półkę'
        });
      }
    }

    document.getElementById('productModal').classList.add('hidden');
    saveState();
    renderAll();
    showToast(`Zapisano na półce: ${name}`);
  });

  // Delete product
  document.getElementById('btnDeleteProduct').addEventListener('click', async () => {
    const id = document.getElementById('prodId').value;
    const prod = store.state.products.find(p => p.id === id);
    if (!prod) return;
    const ok = await openConfirmDialog({
      title: 'Usuń towar',
      message: `Czy na pewno usunąć „${prod.name}” z półki?`,
      confirmLabel: 'Usuń towar',
      danger: true
    });
    if (!ok) return;
    store.state.products = store.state.products.filter(p => p.id !== id);
    delete store.state.inventoryDraft.counts[id];
    document.getElementById('productModal').classList.add('hidden');
    saveState();
    renderAll();
    showToast(`Usunięto towar: ${prod.name}`);
  });

  // Stock move modal
  document.querySelectorAll('.move-type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeMoveType = btn.dataset.movetype;
      const prod = store.state.products.find(p => p.id === document.getElementById('moveProdId').value);
      if (prod) syncMoveModalUI(prod);
    });
  });
  document.getElementById('moveQtyInput').addEventListener('input', () => {
    const prod = store.state.products.find(p => p.id === document.getElementById('moveProdId').value);
    if (prod) syncMoveModalUI(prod);
  });
  document.getElementById('stockMoveForm').addEventListener('submit', e => {
    e.preventDefault();
    const pid = document.getElementById('moveProdId').value;
    const qty = Math.max(1, parseInt(document.getElementById('moveQtyInput').value, 10) || 1);
    const note = document.getElementById('moveNoteInput').value.trim();
    const signed = activeMoveType === 'sale' ? -qty : +qty;
    document.getElementById('stockMoveModal').classList.add('hidden');
    adjustStockQuick(pid, signed, activeMoveType, note);
  });

  // Snapshot archive modal
  document.getElementById('btnExportSnapshotExcel').addEventListener('click', () => {
    const snap = store.state.closedMonths.find(s => s.id === previewSnapshotId);
    if (snap) exportClosedMonthToExcel(snap);
  });
  document.getElementById('btnDeleteSnapshot').addEventListener('click', async () => {
    const snap = store.state.closedMonths.find(s => s.id === previewSnapshotId);
    if (!snap) return;
    const ok = await openConfirmDialog({
      title: 'Usuń raport',
      message: `Usunąć zapisany raport za ${formatMonthHuman(snap.month)} z archiwum?`,
      confirmLabel: 'Usuń z archiwum',
      danger: true
    });
    if (!ok) return;
    store.state.closedMonths = store.state.closedMonths.filter(s => s.id !== previewSnapshotId);
    document.getElementById('snapshotModal').classList.add('hidden');
    saveState();
    renderClosedMonthsArchive();
  });

  // Close modals
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal).classList.add('hidden');
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    if (backdrop.id === 'dialogModal') return;
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!document.getElementById('dialogModal').classList.contains('hidden')) {
      closeDialog(null);
      return;
    }
    document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach(m => m.classList.add('hidden'));
    document.getElementById('backupDropdownMenu').classList.add('hidden');
  });
}
