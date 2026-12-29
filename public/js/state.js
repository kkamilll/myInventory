import {
  STORAGE_KEY,
  currentYearMonth,
  safeIcon,
  uid
} from './utils.js';
import { mergeStates } from './merge.js';

const RETRY_DELAY_MS = 5000;
/** Czas ostatniej zmiany, której serwer jeszcze nie potwierdził. */
const PENDING_KEY = 'magazynek_niezapisane';
/** Dane z serwera, na których oparto niewysłane zmiany. */
const BASE_KEY = 'magazynek_podstawa';

export function createInitialState() {
  const rackId = 'rack_main';
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    defaultPerson: '',
    racks: [
      {
        id: rackId,
        name: 'Regał główny',
        shelves: [
          {
            id: 'shelf_1',
            name: 'Półka 1 (Górna) - Słuchawki',
            compartments: [
              { id: 'comp_1a', name: 'Lewa strona', width: 'normal' },
              { id: 'comp_1b', name: 'Prawa strona', width: 'normal' }
            ]
          },
          {
            id: 'shelf_2',
            name: 'Półka 2 (Środkowa) - Myszki i klawiatury',
            compartments: [
              { id: 'comp_2a', name: 'Lewa • Myszki', width: 'normal' },
              { id: 'comp_2b', name: 'Środek • Klawiatury', width: 'normal' },
              { id: 'comp_2c', name: 'Prawa • Zestawy', width: 'normal' }
            ]
          },
          {
            id: 'shelf_3',
            name: 'Półka 3 (Dolna) - Tusze, tonery i kable',
            compartments: [
              { id: 'comp_3a', name: 'Lewa • Tusze HP', width: 'wide' },
              { id: 'comp_3b', name: 'Środek • Brother / Canon', width: 'normal' },
              { id: 'comp_3c', name: 'Prawa • Kable i pendrive', width: 'normal' }
            ]
          }
        ]
      }
    ],
    products: [
      {
        id: 'p_1',
        name: 'Słuchawki z mikrofonem Logitech H390',
        sku: 'USB-A • Czarne',
        category: 'sluchawki',
        icon: '🎧',
        color: 'slate',
        rackId,
        shelfId: 'shelf_1',
        compartmentId: 'comp_1a',
        qty: 4,
        minQty: 2,
        price: 149.00,
        notes: 'Popularne do pracy zdalnej'
      },
      {
        id: 'p_2',
        name: 'Słuchawki douszne JBL C100SI',
        sku: 'Jack 3.5mm • Czarne',
        category: 'sluchawki',
        icon: '🎧',
        color: 'orange',
        rackId,
        shelfId: 'shelf_1',
        compartmentId: 'comp_1a',
        qty: 6,
        minQty: 2,
        price: 49.00,
        notes: ''
      },
      {
        id: 'p_3',
        name: 'Słuchawki Bluetooth JBL Tune 510BT',
        sku: 'Bezprzewodowe • Granatowe',
        category: 'sluchawki',
        icon: '🎧',
        color: 'cyan',
        rackId,
        shelfId: 'shelf_1',
        compartmentId: 'comp_1b',
        qty: 2,
        minQty: 2,
        price: 189.00,
        notes: 'Ostatnie 2 pudełka z prawej'
      },
      {
        id: 'p_4',
        name: 'Mysz bezprzewodowa Logitech M185',
        sku: 'Szara • Nano USB',
        category: 'myszki',
        icon: '🖱️',
        color: 'slate',
        rackId,
        shelfId: 'shelf_2',
        compartmentId: 'comp_2a',
        qty: 7,
        minQty: 3,
        price: 59.00,
        notes: 'Najczęściej sprzedawana myszka'
      },
      {
        id: 'p_5',
        name: 'Mysz przewodowa Dell MS116',
        sku: 'USB • Czarna',
        category: 'myszki',
        icon: '🖱️',
        color: 'black',
        rackId,
        shelfId: 'shelf_2',
        compartmentId: 'comp_2a',
        qty: 5,
        minQty: 2,
        price: 39.00,
        notes: ''
      },
      {
        id: 'p_6',
        name: 'Klawiatura przewodowa Logitech K120',
        sku: 'USB • Czarna',
        category: 'myszki',
        icon: '⌨️',
        color: 'black',
        rackId,
        shelfId: 'shelf_2',
        compartmentId: 'comp_2b',
        qty: 3,
        minQty: 2,
        price: 65.00,
        notes: ''
      },
      {
        id: 'p_7',
        name: 'Zestaw klawiatura + mysz Logitech MK270',
        sku: 'Bezprzewodowy',
        category: 'myszki',
        icon: '⌨️',
        color: 'green',
        rackId,
        shelfId: 'shelf_2',
        compartmentId: 'comp_2c',
        qty: 1,
        minQty: 2,
        price: 139.00,
        notes: 'Warto domówić przy kolejnej dostawie'
      },
      {
        id: 'p_8',
        name: 'Tusz HP 652 Czarny',
        sku: 'F6V25AE • Oryginał',
        category: 'tusze',
        icon: '🖤',
        color: 'black',
        rackId,
        shelfId: 'shelf_3',
        compartmentId: 'comp_3a',
        qty: 6,
        minQty: 3,
        price: 79.00,
        notes: 'DeskJet Ink Advantage 2135 / 3635 / 3835'
      },
      {
        id: 'p_9',
        name: 'Tusz HP 652 Kolor (Trójkolorowy)',
        sku: 'F6V24AE • CMY',
        category: 'tusze',
        icon: '🌈',
        color: 'magenta',
        rackId,
        shelfId: 'shelf_3',
        compartmentId: 'comp_3a',
        qty: 1,
        minQty: 2,
        price: 85.00,
        notes: 'Kończy się!'
      },
      {
        id: 'p_10',
        name: 'Tusz HP 305XL Czarny',
        sku: '3YM62AE • Powiększony',
        category: 'tusze',
        icon: '🖨️',
        color: 'green',
        rackId,
        shelfId: 'shelf_3',
        compartmentId: 'comp_3a',
        qty: 4,
        minQty: 2,
        price: 119.00,
        notes: ''
      },
      {
        id: 'p_11',
        name: 'Tusz Brother LC-123BK Czarny',
        sku: 'Zamiennik Premium',
        category: 'tusze',
        icon: '🖨️',
        color: 'cyan',
        rackId,
        shelfId: 'shelf_3',
        compartmentId: 'comp_3b',
        qty: 0,
        minQty: 2,
        price: 35.00,
        notes: 'Sprzedana ostatnia sztuka - do zamówienia'
      },
      {
        id: 'p_12',
        name: 'Pendrive Kingston DataTraveler 64GB',
        sku: 'USB 3.2',
        category: 'kable',
        icon: '💾',
        color: 'purple',
        rackId,
        shelfId: 'shelf_3',
        compartmentId: 'comp_3c',
        qty: 8,
        minQty: 3,
        price: 39.00,
        notes: ''
      },
      {
        id: 'p_13',
        name: 'Kabel HDMI 2.0 - 2 metry',
        sku: '4K • W oplocie',
        category: 'kable',
        icon: '🔌',
        color: 'slate',
        rackId,
        shelfId: 'shelf_3',
        compartmentId: 'comp_3c',
        qty: 5,
        minQty: 2,
        price: 29.00,
        notes: ''
      }
    ],
    movements: [
      {
        id: 'm_init_1',
        at: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
        productId: 'p_8',
        productName: 'Tusz HP 652 Czarny',
        locationText: 'Półka 3 (Dolna) - Tusze, tonery i kable • Lewa • Tusze HP',
        type: 'sale',
        delta: -1,
        qtyAfter: 6,
        note: 'Sprzedaż dla klienta z biura'
      }
    ],
    inventoryDraft: {
      month: currentYearMonth(),
      person: '',
      note: '',
      counts: {}
    },
    closedMonths: []
  };
}

function listOfObjects(value) {
  return Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];
}

/** Każdy regał ma co najmniej jedną półkę, a półka jedną część. Reszta kodu na tym polega. */
function normalizeRacks(rawRacks) {
  return listOfObjects(rawRacks).map(rack => {
    const shelves = listOfObjects(rack.shelves).map(shelf => {
      const compartments = listOfObjects(shelf.compartments);
      return {
        ...shelf,
        compartments: compartments.length > 0
          ? compartments
          : [{ id: uid('comp'), name: 'Cała półka', width: 'normal' }]
      };
    });
    return {
      ...rack,
      shelves: shelves.length > 0
        ? shelves
        : [{ id: uid('shelf'), name: 'Półka 1', compartments: [{ id: uid('comp'), name: 'Cała półka', width: 'normal' }] }]
    };
  });
}

/** Towar bez istniejącej półki trafia na pierwszą, żeby nie zniknął z widoku regałów. */
function normalizePlace(product, racks) {
  for (const rack of racks) {
    const shelf = rack.shelves.find(s => s.id === product.shelfId);
    if (!shelf) continue;
    const comp = shelf.compartments.find(c => c.id === product.compartmentId) || shelf.compartments[0];
    return { rackId: rack.id, shelfId: shelf.id, compartmentId: comp.id };
  }
  const shelf = racks[0].shelves[0];
  return { rackId: racks[0].id, shelfId: shelf.id, compartmentId: shelf.compartments[0].id };
}

/** Rozpoczęty spis zachowuje swój miesiąc, a pusty dostaje bieżący. */
function draftMonth(draft) {
  const started = Boolean(draft && (draft.note
    || Object.values(draft.counts || {}).some(entry => entry && (entry.checked || entry.comment))));
  return (started && draft.month) || currentYearMonth();
}

export function migrateAndNormalize(data) {
  const base = createInitialState();
  const savedRacks = normalizeRacks(data.racks);
  const racks = savedRacks.length > 0 ? savedRacks : base.racks;
  const products = listOfObjects(data.products).map(product => ({
    ...product,
    ...normalizePlace(product, racks),
    name: String(product.name ?? ''),
    icon: safeIcon(product.icon),
    qty: Number.isFinite(Number(product.qty)) ? Math.max(0, Math.floor(Number(product.qty))) : 0,
    minQty: Number.isFinite(Number(product.minQty)) ? Math.max(0, Math.floor(Number(product.minQty))) : 2
  }));

  return {
    ...base,
    ...data,
    racks,
    products,
    movements: listOfObjects(data.movements),
    closedMonths: listOfObjects(data.closedMonths).map(snap => ({
      ...snap,
      month: String(snap.month ?? ''),
      items: listOfObjects(snap.items)
    })),
    inventoryDraft: {
      month: draftMonth(data.inventoryDraft),
      person: (data.inventoryDraft && data.inventoryDraft.person) ?? data.defaultPerson ?? '',
      note: (data.inventoryDraft && data.inventoryDraft.note) || '',
      counts: (data.inventoryDraft && data.inventoryDraft.counts) || {}
    }
  };
}

export const store = {
  state: createInitialState(),
  serverConnected: false,
  activeTab: 'shelves',
  activeRackId: null,
  activeCompId: null,
  layoutEditMode: false,
  countMode: false,
  searchQuery: '',
  categoryFilter: 'all',
  tableSort: { field: 'location', dir: 'asc' },
  saveTimer: null,
  /** Ustawiane przez app.js: odświeżenie widoku i informacja, że teraz nie wolno podmienić danych. */
  onRemoteChange: () => {},
  isBusy: () => false
};

export function updateSaveIndicator(mode, text) {
  const badge = document.getElementById('saveStatusBadge');
  const label = document.getElementById('saveStatusText');
  if (!badge || !label) return;
  badge.className = 'save-badge ' + mode;
  label.textContent = text;
}

/** Ostatni stan potwierdzony przez serwer. */
let base = { revision: 0, state: {} };
let saving = null;
let saveAgain = false;

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (_) {
    return null;
  }
}

function setBase(revision, state) {
  base = { revision, state };
  if (localStorage.getItem(PENDING_KEY)) storeBase();
}

function storeBase() {
  try {
    localStorage.setItem(BASE_KEY, JSON.stringify(base));
  } catch (_) {
    localStorage.removeItem(BASE_KEY);
  }
}

function markPending() {
  const first = !localStorage.getItem(PENDING_KEY);
  localStorage.setItem(PENDING_KEY, store.state.updatedAt);
  if (first) storeBase();
}

function clearPending() {
  localStorage.removeItem(PENDING_KEY);
  localStorage.removeItem(BASE_KEY);
}

/** Przyjmuje dane z serwera i dokłada do nich zmiany, których serwer jeszcze nie ma. */
function applyRemote(payload) {
  const remote = migrateAndNormalize(payload.data);
  const pending = Boolean(localStorage.getItem(PENDING_KEY));
  store.state = pending
    ? migrateAndNormalize(mergeStates(base.state, store.state, remote))
    : structuredClone(remote);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store.state));
  setBase(payload.revision, remote);
}

/** Wczytuje zmiany z tej przeglądarki, które nie dotarły na serwer. */
function restorePending(payload) {
  const pendingAt = localStorage.getItem(PENDING_KEY);
  const local = pendingAt && readJson(STORAGE_KEY);
  if (!local || !Array.isArray(local.racks) || !Array.isArray(local.products)) return false;

  const savedBase = readJson(BASE_KEY);
  if (savedBase && savedBase.state) {
    base = savedBase;
    store.state = migrateAndNormalize(local);
    applyRemote(payload);
    return true;
  }
  // Bez podstawy nie da się połączyć zmian, więc wygrywają nowsze dane
  if (!(Date.parse(pendingAt) > Date.parse(payload.data.updatedAt))) return false;
  store.state = migrateAndNormalize(local);
  setBase(payload.revision, migrateAndNormalize(payload.data));
  return true;
}

export async function loadState() {
  try {
    const resp = await fetch('api/data', { cache: 'no-store' });
    if (resp.ok) {
      const payload = await resp.json();
      store.serverConnected = true;
      if (payload.exists && payload.data && Array.isArray(payload.data.racks)) {
        if (restorePending(payload)) {
          await persistToServerNow();
          return;
        }
        clearPending();
        applyRemote(payload);
        updateSaveIndicator('', 'Zapisano na serwerze');
        return;
      }
      const fromLocal = localStorage.getItem(STORAGE_KEY);
      if (fromLocal) {
        try {
          store.state = migrateAndNormalize(JSON.parse(fromLocal));
        } catch (_) {}
      }
      await persistToServerNow();
      return;
    }
  } catch (_) {
    store.serverConnected = false;
  }

  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      store.state = migrateAndNormalize(JSON.parse(raw));
    } catch (_) {
      store.state = createInitialState();
    }
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store.state));
  updateSaveIndicator('local', 'Zapis w przeglądarce');
}

function postState(options = {}) {
  return fetch('api/data', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Revision': String(base.revision) },
    body: JSON.stringify(store.state),
    ...options
  });
}

function retryLater(delay) {
  clearTimeout(store.saveTimer);
  store.saveTimer = setTimeout(persistToServerNow, delay);
}

async function sendState() {
  const sentAt = store.state.updatedAt;
  const sentState = structuredClone(store.state);
  try {
    updateSaveIndicator('saving', 'Zapisywanie...');
    const resp = await postState();
    if (resp.ok) {
      const { revision } = await resp.json();
      // W trakcie wysyłania mogła dojść kolejna zmiana, ona nadal czeka
      if (localStorage.getItem(PENDING_KEY) === sentAt) clearPending();
      setBase(revision, sentState);
      updateSaveIndicator('', 'Zapisano');
    } else if (resp.status === 409) {
      const payload = await resp.json();
      // Otwarte okno ma wpisane stare wartości, więc połączenie czeka na jego zamknięcie
      if (store.isBusy()) {
        retryLater(1000);
        return;
      }
      applyRemote(payload);
      store.onRemoteChange();
      saveAgain = true;
    } else {
      updateSaveIndicator('local', 'Błąd zapisu na serwerze');
    }
  } catch (_) {
    // Bez ponowienia zmiana zostałaby tylko w przeglądarce
    updateSaveIndicator('local', 'Brak połączenia, ponawiam...');
    retryLater(RETRY_DELAY_MS);
  }
}

/** Zapisy idą po kolei, bo dwa naraz wyglądałyby jak zmiany z dwóch urządzeń. */
async function sendUntilSaved() {
  do {
    saveAgain = false;
    await sendState();
  } while (saveAgain);
}

export async function persistToServerNow() {
  store.state.updatedAt = new Date().toISOString();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store.state));
  if (!store.serverConnected) {
    updateSaveIndicator('local', 'Zapisano w przeglądarce');
    return;
  }
  markPending();
  if (saving) {
    saveAgain = true;
  } else {
    saving = sendUntilSaved().finally(() => { saving = null; });
  }
  await saving;
}

/** Pobiera zmiany z innych urządzeń, jeśli jakieś są. */
export async function refreshFromServer() {
  const blocked = () => !store.serverConnected || saving || store.isBusy();
  if (blocked()) return;
  try {
    const check = await fetch('api/revision', { cache: 'no-store' });
    if (!check.ok || (await check.json()).revision === base.revision || blocked()) return;
    const known = base.revision;
    const resp = await fetch('api/data', { cache: 'no-store' });
    if (!resp.ok) return;
    const payload = await resp.json();
    // W trakcie pobierania mógł zakończyć się zapis z tego urządzenia
    if (!payload.exists || blocked() || base.revision !== known) return;
    applyRemote(payload);
    store.onRemoteChange();
  } catch (_) {
    // Brak połączenia pokaże najbliższy zapis
  }
}

export function saveState() {
  store.state.updatedAt = new Date().toISOString();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store.state));
  if (store.serverConnected) {
    markPending();
    updateSaveIndicator('saving', 'Zapisywanie...');
    clearTimeout(store.saveTimer);
    store.saveTimer = setTimeout(() => {
      persistToServerNow();
    }, 250);
  } else {
    updateSaveIndicator('local', 'Zapisano w przeglądarce');
  }
}

/** Wysyła zaległą zmianę przy zamykaniu strony. Gdy się nie uda, zrobi to następne otwarcie. */
export function flushOnLeave() {
  if (!store.serverConnected || !localStorage.getItem(PENDING_KEY)) return;
  postState({ keepalive: true }).catch(() => {});
}

export function getActiveRack() {
  let rack = store.state.racks.find(r => r.id === store.activeRackId);
  if (!rack) {
    rack = store.state.racks[0];
    store.activeRackId = rack ? rack.id : null;
  }
  return rack;
}

/** Miejsce wybrane na planie. Gdy go nie ma w tym regale, pierwsze z towarem. */
export function getActivePlace() {
  const places = getActiveRack().shelves.flatMap(shelf => shelf.compartments.map(comp => ({ shelf, comp })));
  const place = places.find(({ comp }) => comp.id === store.activeCompId)
    || places.find(({ comp }) => store.state.products.some(p => p.compartmentId === comp.id))
    || places[0];
  store.activeCompId = place.comp.id;
  return place;
}

/** Wynik liczenia towaru w bieżącym spisie. Niepoliczony ma różnicę 0. */
export function getCount(prod) {
  const entry = store.state.inventoryDraft.counts[prod.id];
  const checked = Boolean(entry && entry.checked);
  const counted = checked ? Number(entry.countedQty) : prod.qty;
  return { checked, counted, diff: counted - prod.qty };
}

/** Zapisuje policzoną ilość, a null cofa liczenie. Uwaga do towaru zostaje. */
export function setCount(prodId, qty) {
  const { counts } = store.state.inventoryDraft;
  const prev = counts[prodId] || { comment: '' };
  counts[prodId] = { ...prev, countedQty: qty ?? 0, checked: qty !== null };
}

export function getCountSummary(products) {
  const results = products.map(getCount);
  return {
    total: results.length,
    checked: results.filter(r => r.checked).length,
    diffs: results.filter(r => r.diff !== 0).length
  };
}

export function getProductLocation(prod) {
  const { racks } = store.state;
  for (const rack of racks) {
    for (const shelf of rack.shelves) {
      if (shelf.id === prod.shelfId) {
        const comp = shelf.compartments.find(c => c.id === prod.compartmentId) || shelf.compartments[0];
        return {
          rack,
          shelf,
          compartment: comp,
          shelfLabel: racks.length > 1 ? `${rack.name} → ${shelf.name}` : shelf.name,
          compLabel: comp ? comp.name : '-',
          fullLabel: `${shelf.name} • ${comp ? comp.name : ''}`
        };
      }
    }
  }
  const fallbackRack = racks[0];
  const fallbackShelf = fallbackRack.shelves[0];
  const fallbackComp = fallbackShelf.compartments[0];
  return {
    rack: fallbackRack,
    shelf: fallbackShelf,
    compartment: fallbackComp,
    shelfLabel: fallbackShelf.name,
    compLabel: fallbackComp.name,
    fullLabel: `${fallbackShelf.name} • ${fallbackComp.name}`
  };
}

export function getOrderedProducts() {
  const list = [];
  const seen = new Set();
  for (const rack of store.state.racks) {
    for (const shelf of rack.shelves) {
      for (const comp of shelf.compartments) {
        for (const prod of store.state.products) {
          if (prod.shelfId === shelf.id && prod.compartmentId === comp.id) {
            list.push({ prod, loc: getProductLocation(prod) });
            seen.add(prod.id);
          }
        }
      }
    }
  }
  for (const prod of store.state.products) {
    if (!seen.has(prod.id)) {
      list.push({ prod, loc: getProductLocation(prod) });
    }
  }
  return list;
}

export function matchesFilter(prod) {
  if (store.categoryFilter === 'low') {
    const min = prod.minQty != null ? Number(prod.minQty) : 2;
    if (prod.qty > min) return false;
  } else if (store.categoryFilter !== 'all') {
    if (prod.category !== store.categoryFilter) return false;
  }

  if (store.searchQuery.trim() !== '') {
    const q = store.searchQuery.trim().toLowerCase();
    const loc = getProductLocation(prod);
    const hay = `${prod.name} ${prod.sku || ''} ${prod.notes || ''} ${loc.shelfLabel} ${loc.compLabel}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

export function hasActiveFilter() {
  return store.categoryFilter !== 'all' || store.searchQuery.trim() !== '';
}
