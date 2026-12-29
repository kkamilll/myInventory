import {
  formatDateTime,
  formatMoney,
  showToast,
  uid
} from './utils.js';
import {
  store,
  createInitialState,
  migrateAndNormalize,
  loadState,
  saveState,
  persistToServerNow,
  flushOnLeave,
  refreshFromServer,
  getActiveRack,
  getProductLocation
} from './state.js';
import {
  exportCurrentStockToExcel,
  exportHistoryToExcel
} from './excel-reports.js';
import {
  bindModalEvents,
  openProductModal,
  openConfirmDialog,
  openPromptDialog
} from './modals.js';
import {
  renderRackSelector,
  renderVisualRack,
  handleAddShelf,
  handleAddNewRack,
  isDragging
} from './views/shelves.js';
import { renderTable, bindTableSorting } from './views/table.js';
import {
  renderInventoryView,
  renderClosedMonthsArchive,
  finalizeAndCloseMonth
} from './views/inventory.js';
import { renderHistoryView } from './views/history.js';

/** Co ile sprawdzać, czy inne urządzenie coś zapisało. */
const REFRESH_INTERVAL_MS = 5000;

function renderKpis() {
  const products = store.state.products;
  const totalItems = products.length;
  const totalUnits = products.reduce((sum, p) => sum + (Number(p.qty) || 0), 0);
  const lowCount = products.filter(p => p.qty <= (p.minQty != null ? p.minQty : 2)).length;
  const totalValue = products.reduce((sum, p) => {
    const price = p.price != null && p.price !== '' ? Number(p.price) : 0;
    return sum + price * (Number(p.qty) || 0);
  }, 0);

  document.getElementById('kpiTotalUnits').textContent = `${totalUnits} szt.`;
  document.getElementById('kpiTotalItems').textContent = totalItems;
  document.getElementById('kpiTotalValue').textContent = formatMoney(totalValue);
  document.getElementById('kpiLowStock').textContent = lowCount;

  const lowBtn = document.getElementById('kpiLowStockBtn');
  lowBtn.classList.toggle('has-warn', lowCount > 0);
}

function renderShelvesSection() {
  document.getElementById('btnToggleCount').classList.toggle('active', store.countMode);
  document.getElementById('btnToggleLayoutEdit').classList.toggle('active', store.layoutEditMode);
  document.getElementById('layoutEditorBanner').classList.toggle('hidden', !store.layoutEditMode);
  renderRackSelector(renderShelvesSection);
  renderVisualRack({ renderAll, adjustStockQuick });
}

function renderAll() {
  renderKpis();
  renderShelvesSection();
  renderTable({ adjustStockQuick });
  renderInventoryView();
  renderHistoryView();
}

/** Odświeża widok po zmianie z innego urządzenia, nie zabierając kursora z pola spisu. */
function renderRemoteChange() {
  const input = document.activeElement;
  const key = input && ['count', 'invInput', 'invComment'].find(name => input.dataset[name]);
  const selection = key === 'invComment' ? [input.selectionStart, input.selectionEnd] : null;
  renderAll();
  if (!key) return;
  const same = [...document.querySelectorAll('input')].find(el => el.dataset[key] === input.dataset[key]);
  if (!same) return;
  same.value = input.value;
  same.focus({ preventScroll: true });
  if (selection) same.setSelectionRange(...selection);
}

const isBusy = () => isDragging() || Boolean(document.querySelector('.modal-backdrop:not(.hidden)'));

function adjustStockQuick(prodId, delta, type, customNote) {
  const prod = store.state.products.find(p => p.id === prodId);
  if (!prod) return;
  if (delta < 0 && prod.qty <= 0) {
    showToast(`Stan „${prod.name}” wynosi już 0 szt.!`);
    return;
  }

  const prevQty = prod.qty;
  const nextQty = Math.max(0, prevQty + delta);
  const actualDelta = nextQty - prevQty;
  if (actualDelta === 0) return;

  prod.qty = nextQty;
  const loc = getProductLocation(prod);

  const mov = {
    id: uid('mov'),
    at: new Date().toISOString(),
    productId: prod.id,
    productName: prod.name,
    locationText: loc.fullLabel,
    type: type || (actualDelta < 0 ? 'sale' : 'delivery'),
    delta: actualDelta,
    qtyAfter: nextQty,
    note: customNote || (actualDelta < 0 ? 'Sprzedaż z półki' : 'Dostawa na półkę')
  };
  store.state.movements.unshift(mov);
  if (store.state.movements.length > 1000) store.state.movements.length = 1000;

  saveState();
  renderAll();

  const actionWord = actualDelta < 0 ? `Sprzedano ${Math.abs(actualDelta)} szt.` : `Dodano +${actualDelta} szt.`;
  showToast(`${actionWord}: ${prod.name} (teraz: ${nextQty} szt.)`, [
    {
      label: 'Notatka',
      onClick: async () => {
        const n = await openPromptDialog({
          title: 'Notatka do operacji',
          message: 'Np. dla kogo lub numer faktury:',
          defaultValue: mov.note,
          confirmLabel: 'Zapisz notatkę'
        });
        if (n !== null) {
          const saved = store.state.movements.find(m => m.id === mov.id);
          if (!saved) return;
          saved.note = n.trim();
          saveState();
          renderHistoryView();
        }
      }
    },
    {
      label: 'Cofnij',
      onClick: () => {
        // Dane mogły zostać podmienione po zmianie z innego urządzenia
        const current = store.state.products.find(p => p.id === prodId);
        if (!current) return;
        current.qty = Math.max(0, current.qty - actualDelta);
        store.state.movements = store.state.movements.filter(m => m.id !== mov.id);
        saveState();
        renderAll();
        showToast(`Cofnięto zmianę dla: ${prod.name}`);
      }
    }
  ]);
}

function switchTab(tabName) {
  store.activeTab = tabName;
  // Spis można prowadzić w obu zakładkach, więc każda pokazuje świeże dane
  if (tabName === 'inventory') renderInventoryView();
  if (tabName === 'shelves') renderShelvesSection();
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-view').forEach(sec => {
    sec.classList.toggle('hidden', sec.id !== `view-${tabName}`);
    sec.classList.toggle('active', sec.id === `view-${tabName}`);
  });
  const showFilter = tabName === 'shelves' || tabName === 'table';
  document.getElementById('filterBar').classList.toggle('hidden', !showFilter);
  document.getElementById('summaryBar').classList.toggle('hidden', !showFilter);
}

function applyDensity(compact) {
  document.body.classList.toggle('compact-density', compact);
  const button = document.getElementById('btnDensityToggle');
  if (button) {
    button.textContent = compact ? 'Widok normalny' : 'Widok kompaktowy';
    button.title = compact ? 'Włącz normalny widok' : 'Włącz kompaktowy widok';
  }
}

function applyTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  const btn = document.getElementById('btnThemeToggle');
  if (btn) {
    btn.textContent = dark ? 'Jasny motyw' : 'Ciemny motyw';
    btn.title = dark ? 'Przełącz na jasny motyw' : 'Przełącz na ciemny motyw';
  }
}

function bindGlobalEvents() {
  window.addEventListener('pagehide', flushOnLeave);

  // Zakładki
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Wyszukiwarka
  const searchInput = document.getElementById('searchInput');
  const clearBtn = document.getElementById('btnClearSearch');
  searchInput.addEventListener('input', () => {
    store.searchQuery = searchInput.value;
    clearBtn.classList.toggle('hidden', store.searchQuery.length === 0);
    renderVisualRack({ renderAll, adjustStockQuick });
    renderTable({ adjustStockQuick });
  });
  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    store.searchQuery = '';
    clearBtn.classList.add('hidden');
    renderVisualRack({ renderAll, adjustStockQuick });
    renderTable({ adjustStockQuick });
  });

  // Skrót "/" przenosi do wyszukiwarki
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (store.activeTab !== 'shelves' && store.activeTab !== 'table') return;
    e.preventDefault();
    searchInput.focus();
  });

  // Filtry kategorii
  document.querySelectorAll('#categoryFilterPills .cat-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      store.categoryFilter = pill.dataset.cat;
      document.querySelectorAll('#categoryFilterPills .cat-pill').forEach(p => {
        p.classList.toggle('active', p === pill);
      });
      renderVisualRack({ renderAll, adjustStockQuick });
      renderTable({ adjustStockQuick });
    });
  });

  document.getElementById('kpiLowStockBtn').addEventListener('click', () => {
    if (store.activeTab !== 'shelves' && store.activeTab !== 'table') switchTab('shelves');
    store.categoryFilter = store.categoryFilter === 'low' ? 'all' : 'low';
    document.querySelectorAll('#categoryFilterPills .cat-pill').forEach(p => {
      p.classList.toggle('active', p.dataset.cat === store.categoryFilter);
    });
    renderVisualRack({ renderAll, adjustStockQuick });
    renderTable({ adjustStockQuick });
  });

  // Kreator półek
  const toggleLayout = (force) => {
    store.layoutEditMode = typeof force === 'boolean' ? force : !store.layoutEditMode;
    if (store.layoutEditMode) store.countMode = false;
    renderShelvesSection();
  };
  document.getElementById('btnToggleCount').addEventListener('click', () => {
    store.countMode = !store.countMode;
    if (store.countMode) store.layoutEditMode = false;
    renderShelvesSection();
  });
  document.getElementById('btnToggleLayoutEdit').addEventListener('click', () => toggleLayout());
  document.getElementById('btnDoneLayoutEdit').addEventListener('click', () => toggleLayout(false));
  document.getElementById('btnAddShelfTop').addEventListener('click', () => handleAddShelf('top', renderAll));
  document.getElementById('btnAddShelfBottom').addEventListener('click', () => handleAddShelf('bottom', renderAll));
  document.getElementById('btnAddNewRack').addEventListener('click', () => handleAddNewRack(renderAll));
  document.getElementById('btnRenameRack').addEventListener('click', async () => {
    const rack = getActiveRack();
    const next = await openPromptDialog({
      title: 'Zmień nazwę regału',
      defaultValue: rack.name,
      confirmLabel: 'Zapisz'
    });
    if (next && next.trim()) {
      rack.name = next.trim();
      saveState();
      renderAll();
    }
  });

  // Dodawanie towaru
  document.getElementById('btnAddProductTop').addEventListener('click', () => openProductModal(null));

  // Eksport do Excela
  document.getElementById('btnExportExcelTop').addEventListener('click', exportCurrentStockToExcel);
  document.getElementById('btnExportHistoryExcel').addEventListener('click', exportHistoryToExcel);

  // Inwentaryzacja
  document.getElementById('invMonthInput').addEventListener('change', e => {
    store.state.inventoryDraft.month = e.target.value;
    saveState();
  });
  document.getElementById('invPersonInput').addEventListener('change', e => {
    store.state.inventoryDraft.person = e.target.value;
    saveState();
  });
  document.getElementById('invNoteInput').addEventListener('change', e => {
    store.state.inventoryDraft.note = e.target.value;
    saveState();
  });
  document.getElementById('btnInvConfirmAllMatch').addEventListener('click', () => {
    store.state.products.forEach(p => {
      const prev = store.state.inventoryDraft.counts[p.id];
      if (!prev || !prev.checked) {
        store.state.inventoryDraft.counts[p.id] = {
          countedQty: p.qty,
          checked: true,
          comment: (prev && prev.comment) || ''
        };
      }
    });
    saveState();
    renderInventoryView();
    showToast('Zaznaczono wszystkie pozycje jako zgodne ze stanem na półce');
  });
  document.getElementById('btnInvResetDraft').addEventListener('click', async () => {
    const ok = await openConfirmDialog({
      title: 'Wyczyść odhaczenia',
      message: 'Wyczyścić wszystkie odhaczenia w bieżącym formularzu spisu?',
      confirmLabel: 'Wyczyść',
      danger: true
    });
    if (!ok) return;
    store.state.inventoryDraft.counts = {};
    saveState();
    renderInventoryView();
  });
  document.getElementById('btnSaveCloseMonth').addEventListener('click', () => finalizeAndCloseMonth(renderAll));

  // Filtr historii
  document.getElementById('historyTypeFilter').addEventListener('change', renderHistoryView);

  // Menu Dane
  const menuBtn = document.getElementById('btnBackupMenu');
  const menuEl = document.getElementById('backupDropdownMenu');
  menuBtn.addEventListener('click', e => {
    e.stopPropagation();
    menuEl.classList.toggle('hidden');
  });
  document.addEventListener('click', () => menuEl.classList.add('hidden'));

  document.getElementById('btnDownloadJson').addEventListener('click', () => {
    const today = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Magazynek_Kopia_${today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  });

  document.getElementById('inputImportJson').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.racks) || !Array.isArray(parsed.products)) {
          showToast('To nie wygląda na prawidłowy plik kopii Magazynku.');
          return;
        }
        const ok = await openConfirmDialog({
          title: 'Wczytać kopię zapasową?',
          message: 'Wczytanie kopii zastąpi obecny układ półek i stany towarów. Kontynuować?',
          confirmLabel: 'Wczytaj kopię',
          danger: true
        });
        if (!ok) return;
        store.state = migrateAndNormalize(parsed);
        store.activeRackId = store.state.racks[0].id;
        await persistToServerNow();
        renderAll();
        showToast('Wczytano dane z kopii zapasowej!');
      } catch (err) {
        showToast('Błąd odczytu pliku JSON: ' + err.message);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  });

  document.getElementById('btnPrintShelfMap').addEventListener('click', () => {
    switchTab('shelves');
    document.getElementById('printSubtitle').textContent =
      `Stan na dzień: ${formatDateTime(new Date().toISOString())} • Łącznie sztuk: ${store.state.products.reduce((a, b) => a + b.qty, 0)}`;
    setTimeout(() => window.print(), 100);
  });

  document.getElementById('btnResetDemo').addEventListener('click', async () => {
    const ok = await openConfirmDialog({
      title: 'Przywrócić dane przykładowe?',
      message: 'Obecny układ półek i stany towarów zostaną zastąpione przykładowymi danymi startowymi.',
      confirmLabel: 'Przywróć',
      danger: true
    });
    if (!ok) return;
    store.state = createInitialState();
    store.activeRackId = store.state.racks[0].id;
    await persistToServerNow();
    renderAll();
    showToast('Przywrócono przykładowe dane startowe');
  });

  // Motyw i gęstość widoku
  document.getElementById('btnThemeToggle').addEventListener('click', () => {
    const nextDark = !document.documentElement.classList.contains('dark');
    applyTheme(nextDark);
    localStorage.setItem('magazynek_theme', nextDark ? 'dark' : 'light');
  });

  document.getElementById('btnDensityToggle').addEventListener('click', () => {
    const nextCompact = !document.body.classList.contains('compact-density');
    applyDensity(nextCompact);
    localStorage.setItem('magazynek_density', nextCompact ? 'compact' : 'normal');
  });

  bindTableSorting(() => renderTable({ adjustStockQuick }));
  bindModalEvents({ renderAll, adjustStockQuick, renderClosedMonthsArchive });
}

async function init() {
  const savedTheme = localStorage.getItem('magazynek_theme');
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(savedTheme ? savedTheme === 'dark' : prefersDark);

  const savedDensity = localStorage.getItem('magazynek_density');
  const compact = savedDensity ? savedDensity === 'compact' : window.innerWidth >= 1060;
  applyDensity(compact);

  bindGlobalEvents();
  await loadState();
  store.activeRackId = store.state.racks[0] ? store.state.racks[0].id : null;
  renderAll();

  store.onRemoteChange = renderRemoteChange;
  store.isBusy = isBusy;
  const refreshVisible = () => { if (!document.hidden) refreshFromServer(); };
  setInterval(refreshVisible, REFRESH_INTERVAL_MS);
  document.addEventListener('visibilitychange', refreshVisible);
}

document.addEventListener('DOMContentLoaded', init);
