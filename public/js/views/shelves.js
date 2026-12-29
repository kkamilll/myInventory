import {
  WIDTH_CYCLE,
  WIDTH_LABELS,
  escapeHtml,
  formatMoney,
  pluralPl,
  safeIcon,
  showToast,
  uid
} from '../utils.js';
import {
  store,
  saveState,
  getActiveRack,
  getProductLocation,
  matchesFilter,
  hasActiveFilter
} from '../state.js';
import {
  openProductModal,
  openStockMoveModal,
  openConfirmDialog,
  openPromptDialog
} from '../modals.js';

let draggedProductId = null;

export function renderRackSelector(onChange) {
  const container = document.getElementById('rackTabsContainer');
  const activeRack = getActiveRack();
  if (!activeRack) {
    container.innerHTML = '';
    return;
  }

  if (store.state.racks.length <= 1 && !store.layoutEditMode) {
    // Przy jednym regale wystarczy nazwa na samym regale
    container.innerHTML = '';
    return;
  }

  container.innerHTML = store.state.racks.map(r => {
    const count = store.state.products.filter(p => p.rackId === r.id || r.shelves.some(s => s.id === p.shelfId)).length;
    const isAct = r.id === activeRack.id;
    return `<button class="rack-pill ${isAct ? 'active' : ''}" data-rack-id="${escapeHtml(r.id)}">
      ${escapeHtml(r.name)} <span class="rack-pill-count">${count}</span>
    </button>`;
  }).join('');

  container.querySelectorAll('[data-rack-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      store.activeRackId = btn.dataset.rackId;
      onChange();
    });
  });
}

function renderShelfProductCard(prod, filtering) {
  const matched = matchesFilter(prod);
  const min = prod.minQty != null ? Number(prod.minQty) : 2;
  const isZero = prod.qty <= 0;
  const isLow = !isZero && prod.qty <= min;

  let stateClasses = '';
  if (isZero) stateClasses += ' out-of-stock';
  else if (isLow) stateClasses += ' low-stock';

  if (filtering && !matched) {
    stateClasses += ' dimmed';
  } else if (store.searchQuery.trim() !== '' && matched) {
    stateClasses += ' matched-pulse';
  }

  const qtyClass = isZero ? 'zero' : (isLow ? 'low' : '');
  const status = isZero ? 'Brak' : (isLow ? 'Mało' : '');
  const subline = [prod.sku, prod.price ? formatMoney(prod.price) : ''].filter(Boolean).join(' • ');
  const id = escapeHtml(prod.id);

  return `
    <article class="shelf-item${stateClasses}"
             draggable="true"
             data-prod-id="${id}"
             data-color="${escapeHtml(prod.color || 'slate')}"
             title="${escapeHtml(prod.name)}${prod.notes ? ' - ' + escapeHtml(prod.notes) : ''}">
      <div class="qty-pill ${qtyClass}" data-action="open-move" data-id="${id}" title="Kliknij, aby wpisać większą dostawę lub sprzedaż z notatką"><strong>${prod.qty}</strong> szt.</div>
      <div class="item-icon-box" data-action="edit-prod" data-id="${id}">${safeIcon(prod.icon)}</div>
      <div class="item-title-wrap" data-action="edit-prod" data-id="${id}">
        <div class="item-name">${escapeHtml(prod.name)}</div>
        <div class="item-sku">${status ? `<span class="item-status ${qtyClass}">${status}</span>` : ''}${escapeHtml(subline)}</div>
      </div>
      <div class="quick-stepper no-print">
        <button type="button" class="step-btn minus" data-action="quick-minus" data-id="${id}" title="Sprzedaż / Wydanie −1 szt.">−</button>
        <button type="button" class="step-btn plus" data-action="quick-plus" data-id="${id}" title="Dostawa / Zwrot +1 szt.">＋</button>
        <button type="button" class="step-btn more" data-action="open-move" data-id="${id}" title="Więcej sztuk / notatka">±</button>
      </div>
    </article>
  `;
}

export function renderVisualRack({ renderAll, adjustStockQuick }) {
  const wrapper = document.getElementById('rackVisualWrapper');
  const rack = getActiveRack();
  if (!rack) {
    wrapper.innerHTML = '';
    return;
  }

  const filtering = hasActiveFilter();
  const rackProducts = store.state.products.filter(p => rack.shelves.some(s => s.id === p.shelfId));
  const rackUnits = rackProducts.reduce((acc, p) => acc + p.qty, 0);

  const deleteRackBtnHtml = (store.layoutEditMode && store.state.racks.length > 1)
    ? `<button type="button" class="btn btn-sm btn-danger-ghost" data-action="delete-rack">Usuń ten regał</button>`
    : '';

  const shelvesHtml = rack.shelves.map((shelf, sIdx) => {
    const shelfProducts = rackProducts.filter(p => p.shelfId === shelf.id);
    const shelfUnits = shelfProducts.reduce((acc, p) => acc + p.qty, 0);
    const editControlsHtml = store.layoutEditMode ? `
      <div class="shelf-edit-controls no-print">
        <button type="button" class="comp-mini-btn" data-action="add-comp" data-shelf="${escapeHtml(shelf.id)}" title="Dodaj przegródkę na tej półce">＋ Część półki</button>
        <button type="button" class="comp-mini-btn" data-action="rename-shelf" data-shelf="${escapeHtml(shelf.id)}" title="Zmień nazwę półki">Nazwa</button>
        <button type="button" class="comp-mini-btn" data-action="shelf-up" data-shelf="${escapeHtml(shelf.id)}" ${sIdx === 0 ? 'disabled' : ''} title="Przesuń półkę wyżej">↑</button>
        <button type="button" class="comp-mini-btn" data-action="shelf-down" data-shelf="${escapeHtml(shelf.id)}" ${sIdx === rack.shelves.length - 1 ? 'disabled' : ''} title="Przesuń półkę niżej">↓</button>
        <button type="button" class="comp-mini-btn" data-action="delete-shelf" data-shelf="${escapeHtml(shelf.id)}" ${rack.shelves.length <= 1 ? 'disabled' : ''} title="Usuń półkę">Usuń</button>
      </div>
    ` : '';

    const compartmentsHtml = shelf.compartments.map((comp, cIdx) => {
      const itemsInComp = store.state.products.filter(p => p.shelfId === shelf.id && p.compartmentId === comp.id);
      const anySearchHit = store.searchQuery.trim() !== '' && itemsInComp.some(p => matchesFilter(p));

      const compEditBar = store.layoutEditMode ? `
        <div class="comp-edit-bar no-print">
          <button type="button" class="comp-mini-btn" data-action="rename-comp" data-shelf="${escapeHtml(shelf.id)}" data-comp="${escapeHtml(comp.id)}" title="Zmień nazwę tej części półki">Nazwa</button>
          <button type="button" class="comp-mini-btn" data-action="width-comp" data-shelf="${escapeHtml(shelf.id)}" data-comp="${escapeHtml(comp.id)}" title="Zmień szerokość części półki">↔ ${WIDTH_LABELS[comp.width || 'normal']}</button>
          <button type="button" class="comp-mini-btn" data-action="comp-left" data-shelf="${escapeHtml(shelf.id)}" data-comp="${escapeHtml(comp.id)}" ${cIdx === 0 ? 'disabled' : ''}>←</button>
          <button type="button" class="comp-mini-btn" data-action="comp-right" data-shelf="${escapeHtml(shelf.id)}" data-comp="${escapeHtml(comp.id)}" ${cIdx === shelf.compartments.length - 1 ? 'disabled' : ''}>→</button>
          ${shelf.compartments.length > 1
            ? `<button type="button" class="comp-mini-btn" data-action="delete-comp" data-shelf="${escapeHtml(shelf.id)}" data-comp="${escapeHtml(comp.id)}" title="Usuń przegródkę">✕</button>`
            : ''}
        </div>
      ` : '';

      const cardsHtml = itemsInComp.length === 0
        ? `<div class="empty-compartment-placeholder">Puste</div>`
        : itemsInComp.map(prod => renderShelfProductCard(prod, filtering)).join('');

      return `
        <div class="compartment ${anySearchHit ? 'search-hit' : ''}"
             data-width="${escapeHtml(comp.width || 'normal')}"
             data-drop-shelf="${escapeHtml(shelf.id)}"
             data-drop-comp="${escapeHtml(comp.id)}">
          <div class="compartment-top">
            <span class="compartment-title">${escapeHtml(comp.name)}</span>
            <button type="button" class="comp-add-btn no-print" data-action="add-here" data-shelf="${escapeHtml(shelf.id)}" data-comp="${escapeHtml(comp.id)}" title="Dodaj nowy towar dokładnie w tym miejscu półki">
              ＋ Towar
            </button>
          </div>
          ${compEditBar}
          <div class="compartment-items">
            ${cardsHtml}
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="shelf-level" data-shelf-id="${escapeHtml(shelf.id)}">
        <div class="shelf-header-strip">
          <span class="shelf-badge">${escapeHtml(shelf.name)}</span>
          <span class="shelf-sum">${pluralPl(shelfProducts.length, 'pozycja', 'pozycje', 'pozycji')} • <strong>${shelfUnits} szt.</strong></span>
          ${editControlsHtml}
        </div>
        <div class="shelf-compartments">
          ${compartmentsHtml}
        </div>
        <div class="shelf-plank" aria-hidden="true"></div>
      </div>
    `;
  }).join('');

  const metaSummary = `${pluralPl(rack.shelves.length, 'półka', 'półki', 'półek')} • ${pluralPl(rackProducts.length, 'pozycja', 'pozycje', 'pozycji')} • ${rackUnits} szt.`;

  wrapper.innerHTML = `
    <div class="bookcase">
      <div class="bookcase-crown">
        <span>${escapeHtml(rack.name)}</span>
        <div class="bookcase-crown-right">
          <span class="bookcase-crown-meta">${metaSummary}</span>
          ${deleteRackBtnHtml}
        </div>
      </div>
      ${shelvesHtml}
    </div>
    <div class="bookcase-feet" aria-hidden="true">
      <div class="rack-foot"></div>
      <div class="rack-foot"></div>
    </div>
  `;

  attachRackInteractions(wrapper, rack, { renderAll, adjustStockQuick });
}

function attachRackInteractions(wrapper, rack, { renderAll, adjustStockQuick }) {
  wrapper.querySelectorAll('[data-action]').forEach(el => {
    el.addEventListener('click', async e => {
      e.stopPropagation();
      const { action, id: prodId, shelf: shelfId, comp: compId } = el.dataset;

      if (action === 'quick-minus') adjustStockQuick(prodId, -1, 'sale');
      else if (action === 'quick-plus') adjustStockQuick(prodId, +1, 'delivery');
      else if (action === 'open-move') openStockMoveModal(prodId);
      else if (action === 'edit-prod') openProductModal(prodId);
      else if (action === 'add-here') openProductModal(null, rack.id, shelfId, compId);
      else if (action === 'add-comp') await handleAddCompartment(rack, shelfId, renderAll);
      else if (action === 'rename-shelf') await handleRenameShelf(rack, shelfId, renderAll);
      else if (action === 'shelf-up') handleMoveShelf(rack, shelfId, -1, renderAll);
      else if (action === 'shelf-down') handleMoveShelf(rack, shelfId, +1, renderAll);
      else if (action === 'delete-shelf') await handleDeleteShelf(rack, shelfId, renderAll);
      else if (action === 'rename-comp') await handleRenameCompartment(rack, shelfId, compId, renderAll);
      else if (action === 'width-comp') handleCycleCompartmentWidth(rack, shelfId, compId, renderAll);
      else if (action === 'comp-left') handleMoveCompartment(rack, shelfId, compId, -1, renderAll);
      else if (action === 'comp-right') handleMoveCompartment(rack, shelfId, compId, +1, renderAll);
      else if (action === 'delete-comp') await handleDeleteCompartment(rack, shelfId, compId, renderAll);
      else if (action === 'delete-rack') await handleDeleteRack(rack, renderAll);
    });
  });

  // Przeciąganie towarów między półkami
  wrapper.querySelectorAll('.shelf-item').forEach(card => {
    card.addEventListener('dragstart', e => {
      draggedProductId = card.dataset.prodId;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedProductId);
      setTimeout(() => { card.style.opacity = '0.45'; }, 0);
    });
    card.addEventListener('dragend', () => {
      card.style.opacity = '';
      draggedProductId = null;
      wrapper.querySelectorAll('.compartment.drag-over').forEach(c => c.classList.remove('drag-over'));
    });
  });

  wrapper.querySelectorAll('.compartment').forEach(compEl => {
    compEl.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.dropEffect = 'move';
      compEl.classList.add('drag-over');
    });
    compEl.addEventListener('dragleave', e => {
      if (!compEl.contains(e.relatedTarget)) {
        compEl.classList.remove('drag-over');
      }
    });
    compEl.addEventListener('drop', e => {
      e.preventDefault();
      compEl.classList.remove('drag-over');
      const pid = draggedProductId || e.dataTransfer.getData('text/plain');
      const targetShelfId = compEl.dataset.dropShelf;
      const targetCompId = compEl.dataset.dropComp;
      if (!pid || !targetShelfId || !targetCompId) return;

      const prod = store.state.products.find(p => p.id === pid);
      if (!prod) return;
      if (prod.shelfId === targetShelfId && prod.compartmentId === targetCompId) return;

      prod.rackId = rack.id;
      prod.shelfId = targetShelfId;
      prod.compartmentId = targetCompId;
      const newLoc = getProductLocation(prod);
      saveState();
      renderAll();
      showToast(`Przełożono „${prod.name}” na: ${newLoc.fullLabel}`);
    });
  });
}

// ==================== KREATOR PÓŁEK ====================
export async function handleAddShelf(position, renderAll) {
  const rack = getActiveRack();
  const num = rack.shelves.length + 1;
  const name = await openPromptDialog({
    title: 'Dodaj nową półkę',
    message: 'Podaj nazwę półki:',
    defaultValue: `Półka ${num}`,
    confirmLabel: 'Dodaj półkę'
  });
  if (!name || !name.trim()) return;

  const newShelf = {
    id: uid('shelf'),
    name: name.trim(),
    compartments: [
      { id: uid('comp'), name: 'Lewa strona', width: 'normal' },
      { id: uid('comp'), name: 'Prawa strona', width: 'normal' }
    ]
  };

  if (position === 'top') rack.shelves.unshift(newShelf);
  else rack.shelves.push(newShelf);

  saveState();
  renderAll();
  showToast(`Dodano półkę: ${newShelf.name}`);
}

async function handleRenameShelf(rack, shelfId, renderAll) {
  const shelf = rack.shelves.find(s => s.id === shelfId);
  if (!shelf) return;
  const next = await openPromptDialog({
    title: 'Zmień nazwę półki',
    defaultValue: shelf.name,
    confirmLabel: 'Zapisz'
  });
  if (!next || !next.trim()) return;
  shelf.name = next.trim();
  saveState();
  renderAll();
}

function handleMoveShelf(rack, shelfId, dir, renderAll) {
  const idx = rack.shelves.findIndex(s => s.id === shelfId);
  const target = idx + dir;
  if (idx < 0 || target < 0 || target >= rack.shelves.length) return;
  const [moved] = rack.shelves.splice(idx, 1);
  rack.shelves.splice(target, 0, moved);
  saveState();
  renderAll();
}

async function handleDeleteShelf(rack, shelfId, renderAll) {
  if (rack.shelves.length <= 1) return;
  const shelf = rack.shelves.find(s => s.id === shelfId);
  if (!shelf) return;
  const items = store.state.products.filter(p => p.shelfId === shelfId);
  const fallbackShelf = rack.shelves.find(s => s.id !== shelfId);

  const msg = items.length > 0
    ? `Na półce „${shelf.name}” znajduje się ${pluralPl(items.length, 'towar', 'towary', 'towarów')}. Usunięcie półki przeniesie je na „${fallbackShelf.name}”. Kontynuować?`
    : `Czy na pewno usunąć pustą półkę „${shelf.name}”?`;

  const ok = await openConfirmDialog({
    title: 'Usuń półkę',
    message: msg,
    confirmLabel: 'Usuń półkę',
    danger: true
  });
  if (!ok) return;

  items.forEach(p => {
    p.shelfId = fallbackShelf.id;
    p.compartmentId = fallbackShelf.compartments[0].id;
  });
  rack.shelves = rack.shelves.filter(s => s.id !== shelfId);
  saveState();
  renderAll();
}

async function handleAddCompartment(rack, shelfId, renderAll) {
  const shelf = rack.shelves.find(s => s.id === shelfId);
  if (!shelf) return;
  const suggested = shelf.compartments.length === 1 ? 'Prawa strona'
    : (shelf.compartments.length === 2 ? 'Środek' : `Część ${shelf.compartments.length + 1}`);
  const name = await openPromptDialog({
    title: 'Dodaj część półki',
    message: 'Nazwa nowej przegródki na tej półce:',
    defaultValue: suggested,
    confirmLabel: 'Dodaj'
  });
  if (!name || !name.trim()) return;
  shelf.compartments.push({ id: uid('comp'), name: name.trim(), width: 'normal' });
  saveState();
  renderAll();
}

async function handleRenameCompartment(rack, shelfId, compId, renderAll) {
  const shelf = rack.shelves.find(s => s.id === shelfId);
  const comp = shelf && shelf.compartments.find(c => c.id === compId);
  if (!comp) return;
  const next = await openPromptDialog({
    title: 'Zmień nazwę części półki',
    defaultValue: comp.name,
    placeholder: 'np. Lewa, Środek, Tusze HP',
    confirmLabel: 'Zapisz'
  });
  if (!next || !next.trim()) return;
  comp.name = next.trim();
  saveState();
  renderAll();
}

function handleCycleCompartmentWidth(rack, shelfId, compId, renderAll) {
  const shelf = rack.shelves.find(s => s.id === shelfId);
  const comp = shelf && shelf.compartments.find(c => c.id === compId);
  if (!comp) return;
  const idx = WIDTH_CYCLE.indexOf(comp.width || 'normal');
  comp.width = WIDTH_CYCLE[(idx + 1) % WIDTH_CYCLE.length];
  saveState();
  renderAll();
}

function handleMoveCompartment(rack, shelfId, compId, dir, renderAll) {
  const shelf = rack.shelves.find(s => s.id === shelfId);
  if (!shelf) return;
  const idx = shelf.compartments.findIndex(c => c.id === compId);
  const target = idx + dir;
  if (idx < 0 || target < 0 || target >= shelf.compartments.length) return;
  const [moved] = shelf.compartments.splice(idx, 1);
  shelf.compartments.splice(target, 0, moved);
  saveState();
  renderAll();
}

async function handleDeleteCompartment(rack, shelfId, compId, renderAll) {
  const shelf = rack.shelves.find(s => s.id === shelfId);
  if (!shelf || shelf.compartments.length <= 1) return;
  const comp = shelf.compartments.find(c => c.id === compId);
  const items = store.state.products.filter(p => p.shelfId === shelfId && p.compartmentId === compId);
  const fallbackComp = shelf.compartments.find(c => c.id !== compId);

  if (items.length > 0) {
    const ok = await openConfirmDialog({
      title: 'Usuń część półki',
      message: `W części „${comp.name}” jest ${pluralPl(items.length, 'towar', 'towary', 'towarów')}. Zostaną przesunięte obok do „${fallbackComp.name}”. Kontynuować?`,
      confirmLabel: 'Przenieś i usuń',
      danger: true
    });
    if (!ok) return;
    items.forEach(p => { p.compartmentId = fallbackComp.id; });
  }
  shelf.compartments = shelf.compartments.filter(c => c.id !== compId);
  saveState();
  renderAll();
}

export async function handleAddNewRack(renderAll) {
  const name = await openPromptDialog({
    title: 'Dodaj nowy regał lub szafkę',
    message: 'Podaj nazwę (np. Szafka pod drukarką):',
    defaultValue: `Regał ${store.state.racks.length + 1}`,
    confirmLabel: 'Dodaj regał'
  });
  if (!name || !name.trim()) return;
  const newRack = {
    id: uid('rack'),
    name: name.trim(),
    shelves: [
      {
        id: uid('shelf'),
        name: 'Półka 1 (Górna)',
        compartments: [
          { id: uid('comp'), name: 'Lewa strona', width: 'normal' },
          { id: uid('comp'), name: 'Prawa strona', width: 'normal' }
        ]
      },
      {
        id: uid('shelf'),
        name: 'Półka 2 (Dolna)',
        compartments: [
          { id: uid('comp'), name: 'Cała półka', width: 'normal' }
        ]
      }
    ]
  };
  store.state.racks.push(newRack);
  store.activeRackId = newRack.id;
  saveState();
  renderAll();
  showToast(`Dodano regał: ${newRack.name}`);
}

async function handleDeleteRack(rack, renderAll) {
  if (store.state.racks.length <= 1) return;
  const items = store.state.products.filter(p => rack.shelves.some(s => s.id === p.shelfId));
  const otherRack = store.state.racks.find(r => r.id !== rack.id);
  const msg = items.length > 0
    ? `Usunąć regał „${rack.name}”? Jego towary (${items.length}) zostaną przeniesione na „${otherRack.name}”.`
    : `Czy na pewno usunąć pusty regał „${rack.name}”?`;

  const ok = await openConfirmDialog({
    title: 'Usuń regał',
    message: msg,
    confirmLabel: 'Usuń regał',
    danger: true
  });
  if (!ok) return;

  items.forEach(p => {
    p.rackId = otherRack.id;
    p.shelfId = otherRack.shelves[0].id;
    p.compartmentId = otherRack.shelves[0].compartments[0].id;
  });
  store.state.racks = store.state.racks.filter(r => r.id !== rack.id);
  store.activeRackId = otherRack.id;
  saveState();
  renderAll();
  showToast(`Usunięto regał: ${rack.name}`);
}
