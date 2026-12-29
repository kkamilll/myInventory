import {
  WIDTH_CYCLE,
  WIDTH_LABELS,
  categoryClass,
  escapeHtml,
  formatMoney,
  formatMonthHuman,
  pluralPl,
  safeIcon,
  showToast,
  uid
} from '../utils.js';
import {
  store,
  saveState,
  getActiveRack,
  getActivePlace,
  getCount,
  getCountSummary,
  setCount,
  getOrderedProducts,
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
let lastFilterKey = 'all|';
let showResults = false;

export function isDragging() {
  return draggedProductId !== null;
}

export function renderRackSelector(onChange) {
  const container = document.getElementById('rackTabsContainer');
  const activeRack = getActiveRack();
  if (!activeRack) {
    container.innerHTML = '';
    return;
  }

  if (store.state.racks.length <= 1 && !store.layoutEditMode) {
    container.innerHTML = `<h2 class="rack-title">${escapeHtml(activeRack.name)}</h2>`;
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

function isLow(prod) {
  return prod.qty > 0 && prod.qty <= (prod.minQty != null ? Number(prod.minQty) : 2);
}

function sumUnits(products) {
  return products.reduce((acc, p) => acc + p.qty, 0);
}

/** Kolor miejsca: kategoria, której leży tam najwięcej pozycji. */
function placeClass(items) {
  if (items.length === 0) return 'cat-empty';
  const counts = {};
  items.forEach(p => { counts[p.category] = (counts[p.category] || 0) + 1; });
  return categoryClass(Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0]);
}

function renderPlanCell(shelf, comp, cIdx, activeCompId, filtering) {
  const items = store.state.products.filter(p => p.shelfId === shelf.id && p.compartmentId === comp.id);
  const found = filtering ? items.filter(matchesFilter).length : 0;
  const zeroCount = items.filter(p => p.qty <= 0).length;
  const lowCount = items.filter(isLow).length;
  const ids = `data-shelf="${escapeHtml(shelf.id)}" data-comp="${escapeHtml(comp.id)}"`;

  const notes = store.countMode ? countNotes(items) : [
    zeroCount ? `<span class="zero">Brak: ${zeroCount}</span>` : '',
    lowCount ? `<span class="low">Mało: ${lowCount}</span>` : ''
  ].join('');

  const editBar = store.layoutEditMode ? `
    <div class="comp-edit-bar">
      <button type="button" class="comp-mini-btn" data-action="rename-comp" ${ids} title="Zmień nazwę tej części półki">Nazwa</button>
      <button type="button" class="comp-mini-btn" data-action="width-comp" ${ids} title="Zmień szerokość części półki">↔ ${WIDTH_LABELS[comp.width || 'normal']}</button>
      <button type="button" class="comp-mini-btn" data-action="comp-left" ${ids} ${cIdx === 0 ? 'disabled' : ''} title="Przesuń w lewo">←</button>
      <button type="button" class="comp-mini-btn" data-action="comp-right" ${ids} ${cIdx === shelf.compartments.length - 1 ? 'disabled' : ''} title="Przesuń w prawo">→</button>
      ${shelf.compartments.length > 1 ? `<button type="button" class="comp-mini-btn" data-action="delete-comp" ${ids}>Usuń</button>` : ''}
    </div>
  ` : '';

  const classes = ['plan-cell', placeClass(items)];
  if (comp.id === activeCompId) classes.push('active');
  if (filtering && found === 0) classes.push('dimmed');

  return `
    <div class="${classes.join(' ')}" data-width="${escapeHtml(comp.width || 'normal')}"
         data-drop-shelf="${escapeHtml(shelf.id)}" data-drop-comp="${escapeHtml(comp.id)}">
      <button type="button" class="plan-cell-main" data-action="select-comp" ${ids} aria-pressed="${comp.id === activeCompId}">
        <span class="plan-cell-name">${escapeHtml(comp.name)}</span>
        <span class="plan-cell-units">${items.length ? `<strong>${sumUnits(items)}</strong> szt.` : 'Puste'}</span>
        <span class="plan-cell-icons" aria-hidden="true">${items.slice(0, 6).map(p => safeIcon(p.icon)).join('')}</span>
        <span class="plan-cell-notes">${filtering && found && !store.countMode ? `<span class="found">Znaleziono: ${found}</span>` : notes}</span>
      </button>
      ${editBar}
    </div>
  `;
}

// ==================== SPIS NA REGALE ====================
function countNotes(items) {
  const { total, checked, diffs } = getCountSummary(items);
  if (total === 0) return '';
  return (checked === total ? '<span class="ok">✓ Policzone</span>' : `<span>Policzono: ${checked} z ${total}</span>`)
    + (diffs ? `<span class="zero">Różnice: ${diffs}</span>` : '');
}

function countStatus(prod) {
  const { checked, diff } = getCount(prod);
  if (!checked) return '';
  if (diff === 0) return '<span class="ok">✓ Zgadza się</span>';
  return diff < 0
    ? `<span class="zero">Brakuje ${-diff} szt.</span>`
    : `<span class="low">Za dużo o ${diff} szt.</span>`;
}

function countProgress() {
  const { total, checked, diffs } = getCountSummary(store.state.products);
  return `
    <div><strong>Spis: ${escapeHtml(formatMonthHuman(store.state.inventoryDraft.month))}</strong>
      Policzono ${checked} z ${total}${diffs ? ` • różnice: ${diffs}` : ''}</div>
    <progress max="${total || 1}" value="${checked}" aria-label="Postęp spisu"></progress>
  `;
}

function renderCountItem(prod, placeLabel) {
  const id = escapeHtml(prod.id);
  const { checked, counted } = getCount(prod);
  return `
    <article class="shelf-item count-item" data-prod-id="${id}" data-color="${escapeHtml(prod.color || 'slate')}">
      <span class="item-icon" aria-hidden="true">${safeIcon(prod.icon)}</span>
      <div class="item-title">
        <span class="item-name">${escapeHtml(prod.name)}</span>
        ${placeLabel ? `<span class="item-place">${escapeHtml(placeLabel)}</span>` : ''}
        <span class="item-details">W programie: <strong>${prod.qty} szt.</strong>${prod.sku ? ` • ${escapeHtml(prod.sku)}` : ''}</span>
        <span class="count-status" aria-live="polite">${countStatus(prod)}</span>
      </div>
      <div class="count-controls">
        <input type="number" min="0" step="1" inputmode="numeric" class="input-control count-input"
               data-count="${id}" value="${checked ? counted : ''}" placeholder="ile?"
               aria-label="Policzono: ${escapeHtml(prod.name)}" />
        <button type="button" class="btn btn-sm btn-outline" data-action="count-ok" data-id="${id}">Zgadza się</button>
      </div>
    </article>
  `;
}

/** Odświeża same wyniki. Pola zostają, żeby kursor nie uciekał w trakcie pisania. */
function updateCountResults(wrapper) {
  wrapper.querySelector('.count-progress').innerHTML = countProgress();
  wrapper.querySelectorAll('.count-item').forEach(row => {
    const prod = store.state.products.find(p => p.id === row.dataset.prodId);
    if (prod) row.querySelector('.count-status').innerHTML = countStatus(prod);
  });
  wrapper.querySelectorAll('.plan-cell').forEach(cell => {
    const items = store.state.products.filter(p =>
      p.shelfId === cell.dataset.dropShelf && p.compartmentId === cell.dataset.dropComp);
    cell.querySelector('.plan-cell-notes').innerHTML = countNotes(items);
  });
}

/** Następne miejsce z niepoliczonym towarem, licząc od wybranego, także w innym regale. */
function goToNextPlace(renderAll) {
  const places = store.state.racks.flatMap(rack => rack.shelves.flatMap(shelf =>
    shelf.compartments.map(comp => ({ rackId: rack.id, shelfId: shelf.id, compId: comp.id }))));
  const current = places.findIndex(p => p.compId === store.activeCompId);
  const next = [...places.slice(current + 1), ...places.slice(0, current + 1)].find(place =>
    store.state.products.some(p =>
      p.shelfId === place.shelfId && p.compartmentId === place.compId && !getCount(p).checked));
  if (!next) {
    showToast('Wszystko policzone. Kliknij „Podsumuj spis”.');
    return;
  }
  store.activeRackId = next.rackId;
  store.activeCompId = next.compId;
  showResults = false;
  renderAll();
}

function bindCountInputs(wrapper, renderAll) {
  const inputs = [...wrapper.querySelectorAll('.count-input')];
  inputs.forEach((input, idx) => {
    input.addEventListener('input', () => {
      const qty = parseInt(input.value, 10);
      setCount(input.dataset.count, Number.isNaN(qty) ? null : Math.max(0, qty));
      updateCountResults(wrapper);
      saveState();
    });
    // Enter prowadzi przez towary, a po ostatnim do następnego miejsca
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (inputs[idx + 1]) {
        inputs[idx + 1].focus();
        return;
      }
      goToNextPlace(renderAll);
      const first = document.querySelector('#rackVisualWrapper .count-input');
      if (first) first.focus();
    });
  });
}

function renderPlan(rack, activeCompId) {
  const filtering = hasActiveFilter();
  const shelvesHtml = rack.shelves.map((shelf, sIdx) => {
    const id = escapeHtml(shelf.id);
    const editControls = store.layoutEditMode ? `
      <div class="shelf-edit-controls">
        <button type="button" class="comp-mini-btn" data-action="add-comp" data-shelf="${id}" title="Dodaj przegródkę na tej półce">＋ Część półki</button>
        <button type="button" class="comp-mini-btn" data-action="rename-shelf" data-shelf="${id}" title="Zmień nazwę półki">Nazwa</button>
        <button type="button" class="comp-mini-btn" data-action="shelf-up" data-shelf="${id}" ${sIdx === 0 ? 'disabled' : ''} title="Przesuń półkę wyżej">↑</button>
        <button type="button" class="comp-mini-btn" data-action="shelf-down" data-shelf="${id}" ${sIdx === rack.shelves.length - 1 ? 'disabled' : ''} title="Przesuń półkę niżej">↓</button>
        <button type="button" class="comp-mini-btn" data-action="delete-shelf" data-shelf="${id}" ${rack.shelves.length <= 1 ? 'disabled' : ''}>Usuń</button>
      </div>
    ` : '';
    return `
      <div class="plan-shelf-head">
        <h3>${escapeHtml(shelf.name)}</h3>
        ${editControls}
      </div>
      <div class="plan-shelf">
        ${shelf.compartments.map((comp, cIdx) => renderPlanCell(shelf, comp, cIdx, activeCompId, filtering)).join('')}
      </div>
    `;
  }).join('');

  const deleteRackBtn = store.layoutEditMode && store.state.racks.length > 1
    ? '<button type="button" class="comp-mini-btn" data-action="delete-rack">Usuń ten regał</button>'
    : '';

  return `
    <div>
      <div class="plan">${shelvesHtml}</div>
      ${deleteRackBtn}
      ${store.layoutEditMode || store.countMode ? '' : '<p class="plan-hint">Kliknij miejsce, żeby zobaczyć towary. <span class="drag-hint">Towar z listy możesz przeciągnąć na inne miejsce.</span></p>'}
    </div>
  `;
}

function renderItem(prod, placeLabel) {
  if (store.countMode) return renderCountItem(prod, placeLabel);
  const id = escapeHtml(prod.id);
  const level = prod.qty <= 0 ? 'zero' : (isLow(prod) ? 'low' : '');
  const status = { zero: 'Brak', low: 'Mało' }[level];
  const details = [prod.sku, prod.price ? formatMoney(prod.price) : ''].filter(Boolean).join(' • ');

  return `
    <article class="shelf-item" draggable="true" data-prod-id="${id}" data-color="${escapeHtml(prod.color || 'slate')}">
      <span class="item-icon" aria-hidden="true">${safeIcon(prod.icon)}</span>
      <button type="button" class="item-title" data-action="edit-prod" data-id="${id}" title="Edytuj towar">
        <span class="item-name">${escapeHtml(prod.name)}</span>
        ${placeLabel ? `<span class="item-place">${escapeHtml(placeLabel)}</span>` : ''}
        ${status ? `<span class="item-status ${level}">${status}, minimum ${Number(prod.minQty ?? 2)} szt.</span>` : ''}
        ${details ? `<span class="item-details">${escapeHtml(details)}</span>` : ''}
        ${prod.notes ? `<span class="item-details">${escapeHtml(prod.notes)}</span>` : ''}
      </button>
      <div class="stepper">
        <button type="button" class="minus" data-action="quick-minus" data-id="${id}" title="Sprzedaż / Wydanie −1 szt." aria-label="Odejmij 1 szt.">−</button>
        <button type="button" class="item-qty ${level}" data-action="open-move" data-id="${id}" title="Większa dostawa lub sprzedaż z notatką"><strong>${prod.qty}</strong> szt.</button>
        <button type="button" class="plus" data-action="quick-plus" data-id="${id}" title="Dostawa / Zwrot +1 szt." aria-label="Dodaj 1 szt.">+</button>
      </div>
    </article>
  `;
}

function renderResults() {
  const found = getOrderedProducts().filter(({ prod }) => matchesFilter(prod));
  return `
    <div class="place">
      <div class="place-head">
        <div>
          <h2>Znalezione towary</h2>
          <p>${pluralPl(found.length, 'pozycja', 'pozycje', 'pozycji')} • ${sumUnits(found.map(f => f.prod))} szt.</p>
        </div>
      </div>
      <div class="place-items">
        ${found.map(({ prod, loc }) => renderItem(prod, `${loc.shelfLabel} • ${loc.compLabel}`)).join('')
          || '<p class="place-empty">Nic nie pasuje do wyszukiwania lub filtra.</p>'}
      </div>
    </div>
  `;
}

function renderPlace({ shelf, comp }) {
  const items = store.state.products.filter(p => p.shelfId === shelf.id && p.compartmentId === comp.id);
  return `
    <div class="place ${placeClass(items)}">
      <div class="place-head">
        <div>
          <h2>${escapeHtml(comp.name)}</h2>
          <p>${escapeHtml(shelf.name)} • ${sumUnits(items)} szt.</p>
        </div>
        <button type="button" class="btn btn-sm btn-outline" data-action="add-here" data-shelf="${escapeHtml(shelf.id)}" data-comp="${escapeHtml(comp.id)}">＋ Towar tutaj</button>
      </div>
      <div class="place-items">
        ${items.map(prod => renderItem(prod)).join('')
          || '<p class="place-empty">To miejsce jest puste. Dodaj towar albo przeciągnij go tu na planie.</p>'}
      </div>
      ${store.countMode ? '<div class="place-foot"><button type="button" class="btn btn-primary" data-action="next-place">Następne miejsce</button></div>' : ''}
    </div>
  `;
}

/** Wydruk: wszystkie regały z pustą kolumną na policzony stan. */
function renderPrintMap() {
  return store.state.racks.map(rack => `
    <h2>${escapeHtml(rack.name)}</h2>
    ${rack.shelves.map(shelf => {
      const rows = shelf.compartments.flatMap(comp => store.state.products
        .filter(p => p.shelfId === shelf.id && p.compartmentId === comp.id)
        .map(p => `
          <tr>
            <td>${escapeHtml(comp.name)}</td>
            <td><strong>${escapeHtml(p.name)}</strong> ${escapeHtml(p.sku || '')}</td>
            <td class="num-col">${p.qty} szt.</td>
            <td></td>
          </tr>`));
      return `
        <table class="print-shelf">
          <colgroup><col style="width:24%"><col><col style="width:12%"><col style="width:14%"></colgroup>
          <thead><tr><th colspan="4" class="print-shelf-name">${escapeHtml(shelf.name)}</th></tr>
            <tr><th>Miejsce</th><th>Towar</th><th class="num-col">Stan</th><th>Policzono</th></tr></thead>
          <tbody>${rows.join('') || '<tr><td colspan="4">Pusta półka</td></tr>'}</tbody>
        </table>`;
    }).join('')}
  `).join('');
}

export function renderVisualRack({ renderAll, adjustStockQuick }) {
  const wrapper = document.getElementById('rackVisualWrapper');
  const rack = getActiveRack();
  if (!rack) {
    wrapper.innerHTML = '';
    return;
  }

  // Nowe wyszukiwanie pokazuje wyniki, a kliknięcie miejsca na planie wraca do jego zawartości
  const filterKey = `${store.categoryFilter}|${store.searchQuery.trim()}`;
  if (filterKey !== lastFilterKey) {
    lastFilterKey = filterKey;
    showResults = hasActiveFilter();
  }

  // Po odświeżeniu klawiatura ma zostać na tym samym przycisku
  const focused = wrapper.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;

  const place = getActivePlace();
  const countBar = store.countMode ? `
    <div class="count-bar no-print">
      <div class="count-progress">${countProgress()}</div>
      <button type="button" class="btn btn-sm btn-outline" data-action="finish-count">Podsumuj spis</button>
    </div>
  ` : '';
  wrapper.innerHTML = `
    ${countBar}
    <div class="rack-view no-print ${store.layoutEditMode ? 'editing' : ''}">
      ${renderPlan(rack, showResults ? null : place.comp.id)}
      ${store.layoutEditMode ? '' : (showResults ? renderResults() : renderPlace(place))}
    </div>
    <div class="print-only">${renderPrintMap()}</div>
  `;
  attachRackInteractions(wrapper, rack, { renderAll, adjustStockQuick });
  if (store.countMode) bindCountInputs(wrapper, renderAll);

  if (focused && focused.action) {
    const same = [...wrapper.querySelectorAll(`[data-action="${focused.action}"]`)]
      .find(el => ['id', 'shelf', 'comp'].every(key => el.dataset[key] === focused[key]));
    if (same) same.focus({ preventScroll: true });
  }
}

function attachRackInteractions(wrapper, rack, { renderAll, adjustStockQuick }) {
  wrapper.querySelectorAll('[data-action]').forEach(el => {
    el.addEventListener('click', async e => {
      e.stopPropagation();
      const { action, id: prodId, shelf: shelfId, comp: compId } = el.dataset;

      if (action === 'select-comp') {
        store.activeCompId = compId;
        showResults = false;
        renderVisualRack({ renderAll, adjustStockQuick });
        // Na telefonie lista jest pod planem
        const placeEl = wrapper.querySelector('.place');
        if (placeEl && window.matchMedia('(max-width: 900px)').matches) placeEl.scrollIntoView({ block: 'start' });
      } else if (action === 'count-ok') {
        const prod = store.state.products.find(p => p.id === prodId);
        if (!prod) return;
        setCount(prod.id, prod.qty);
        wrapper.querySelector(`.count-input[data-count="${CSS.escape(prod.id)}"]`).value = prod.qty;
        updateCountResults(wrapper);
        saveState();
      } else if (action === 'next-place') goToNextPlace(renderAll);
      else if (action === 'finish-count') document.querySelector('[data-tab="inventory"]').click();
      else if (action === 'quick-minus') adjustStockQuick(prodId, -1, 'sale');
      else if (action === 'quick-plus') adjustStockQuick(prodId, +1, 'delivery');
      else if (action === 'open-move') openStockMoveModal(prodId);
      else if (action === 'edit-prod') openProductModal(prodId);
      else if (action === 'add-here') openProductModal(null, shelfId, compId);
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
      wrapper.querySelectorAll('.plan-cell.drag-over').forEach(c => c.classList.remove('drag-over'));
    });
  });

  wrapper.querySelectorAll('.plan-cell').forEach(compEl => {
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
      // Po odświeżeniu widoku karta znika i nie zgłosi końca przeciągania
      draggedProductId = null;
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
