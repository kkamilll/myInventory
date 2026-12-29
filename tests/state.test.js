'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const publicDir = path.resolve(__dirname, '../public');
const load = file => import(pathToFileURL(path.join(publicDir, 'js', file)).href);

test('poprawna kopia wczytuje się bez zmian', async () => {
  const { createInitialState, migrateAndNormalize } = await load('state.js');
  const state = createInitialState();
  assert.deepEqual(migrateAndNormalize(structuredClone(state)), state);
});

test('uszkodzona kopia jest naprawiana, a towar nie znika z półek', async () => {
  const { migrateAndNormalize, store, getOrderedProducts } = await load('state.js');
  const state = migrateAndNormalize({
    racks: [null, { id: 'r1', name: 'Pusty' }, { id: 'r2', name: 'Bez części', shelves: [{ id: 's2', name: 'Półka' }] }],
    products: [
      null,
      { id: 'p1', name: 'Zgubiony', shelfId: 'nie-ma', qty: '<img src=x>', icon: '<b>' },
      { id: 'p2', shelfId: 's2', compartmentId: 'nie-ma', qty: '4.9' }
    ],
    movements: 'zle',
    closedMonths: [{ id: 'm1' }]
  });

  for (const rack of state.racks) {
    assert.ok(rack.shelves.length > 0);
    for (const shelf of rack.shelves) assert.ok(shelf.compartments.length > 0);
  }
  const [lost, moved] = state.products;
  assert.equal(lost.shelfId, state.racks[0].shelves[0].id);
  assert.equal(lost.qty, 0);
  assert.equal(lost.icon, '📦');
  assert.equal(moved.rackId, 'r2');
  assert.equal(moved.compartmentId, state.racks[1].shelves[0].compartments[0].id);
  assert.equal(moved.qty, 4);
  assert.deepEqual(state.movements, []);
  assert.deepEqual(state.closedMonths[0].items, []);

  store.state = state;
  assert.equal(getOrderedProducts().length, 2);
});

test('plan wybiera miejsce z towarem i pamięta kliknięte', async () => {
  const { store, migrateAndNormalize, getActivePlace } = await load('state.js');
  const compartments = [{ id: 'c1', name: 'Puste' }, { id: 'c2', name: 'Z towarem' }];
  store.state = migrateAndNormalize({
    racks: [{ id: 'r1', name: 'Regał', shelves: [{ id: 's1', name: 'Półka', compartments }] }],
    products: [{ id: 'p1', name: 'Kabel', shelfId: 's1', compartmentId: 'c2', qty: 1 }]
  });
  store.activeCompId = 'usuniete';
  assert.equal(getActivePlace().comp.id, 'c2');
  store.activeCompId = 'c1';
  assert.equal(getActivePlace().comp.id, 'c1');
});

test('spis liczy różnice i pozwala cofnąć wpis', async () => {
  const { store, createInitialState, getCount, setCount, getCountSummary } = await load('state.js');
  store.state = createInitialState();
  const products = store.state.products.slice(0, 3);
  store.state.inventoryDraft.counts.p_1 = { countedQty: 0, checked: false, comment: 'karton uszkodzony' };

  setCount('p_1', 1);
  setCount('p_2', 6);
  assert.deepEqual(getCount(products[0]), { checked: true, counted: 1, diff: -3 });
  assert.deepEqual(getCountSummary(products), { total: 3, checked: 2, diffs: 1 });

  setCount('p_1', null);
  assert.deepEqual(getCount(products[0]), { checked: false, counted: 4, diff: 0 });
  assert.equal(store.state.inventoryDraft.counts.p_1.comment, 'karton uszkodzony');
  // Zero to też wynik liczenia, a nie brak wpisu
  setCount('p_1', 0);
  assert.equal(getCount(products[0]).diff, -4);
});

test('pusty spis dostaje bieżący miesiąc, a rozpoczęty zachowuje swój', async () => {
  const { createInitialState, migrateAndNormalize } = await load('state.js');
  const { currentYearMonth } = await load('utils.js');
  const monthFor = draft => {
    const state = createInitialState();
    state.inventoryDraft = { month: '2020-01', person: 'Ola', note: '', counts: {}, ...draft };
    return migrateAndNormalize(state).inventoryDraft.month;
  };
  assert.equal(monthFor({}), currentYearMonth());
  assert.equal(monthFor({ counts: { p_1: { countedQty: 0, checked: false, comment: '' } } }), currentYearMonth());
  assert.equal(monthFor({ counts: { p_1: { countedQty: 0, checked: true, comment: '' } } }), '2020-01');
  assert.equal(monthFor({ note: 'w toku' }), '2020-01');
});

test('zmiana niewysłana przed odświeżeniem łączy się z nowszymi danymi, także po powtórzonym zapisie', async t => {
  const { store, createInitialState, saveState, loadState } = await load('state.js');
  const memory = new Map();
  const saved = { localStorage: globalThis.localStorage, document: globalThis.document, fetch: globalThis.fetch };
  t.after(() => {
    clearTimeout(store.saveTimer);
    store.serverConnected = false;
    Object.assign(globalThis, saved);
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: {
      getItem: key => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, String(value)),
      removeItem: key => memory.delete(key)
    }
  });
  globalThis.document = { getElementById: () => null };
  let server = createInitialState();
  let revision = 1;
  globalThis.fetch = async (_url, options) => {
    if (options.method === 'POST') {
      if (options.headers['X-Revision'] !== String(revision)) {
        return { ok: false, status: 409, json: async () => ({ exists: true, data: structuredClone(server), revision }) };
      }
      server = JSON.parse(options.body);
      revision++;
      return { ok: true, json: async () => ({ ok: true, revision }) };
    }
    return { ok: true, json: async () => ({ exists: true, data: structuredClone(server), revision }) };
  };
  const sell = (state, id) => {
    state.products[0].qty -= 1;
    state.movements.unshift({ id, at: new Date().toISOString(), productId: 'p_1', type: 'sale', delta: -1, qtyAfter: state.products[0].qty });
  };
  const saveWithoutSending = () => {
    saveState();
    clearTimeout(store.saveTimer);
  };

  await loadState();
  sell(store.state, 'm1');
  saveWithoutSending();
  await loadState();
  assert.equal(server.products[0].qty, 3);

  // Inne urządzenie sprzedało w międzyczasie
  sell(store.state, 'm2');
  saveWithoutSending();
  sell(server, 'obcy');
  revision++;
  await loadState();
  assert.equal(server.products[0].qty, 1);

  // Zapis dotarł, ale odpowiedź zginęła: ruch nie może policzyć się drugi raz
  sell(store.state, 'm3');
  saveWithoutSending();
  server = structuredClone(store.state);
  revision++;
  await loadState();
  assert.equal(server.products[0].qty, 0);
  assert.equal(server.movements.filter(m => m.id === 'm3').length, 1);
  assert.equal(memory.has('magazynek_niezapisane'), false);
});

test('escapeHtml unieszkodliwia znaczniki i cudzysłowy', async () => {
  const { escapeHtml } = await load('utils.js');
  assert.equal(escapeHtml(`<img src="x" onerror='a&b'>`), '&lt;img src=&quot;x&quot; onerror=&#39;a&amp;b&#39;&gt;');
  assert.equal(escapeHtml(null), '');
});

test('polska odmiana liczebników', async () => {
  const { pluralPl } = await load('utils.js');
  const forms = [0, 1, 2, 5, 12, 22, 25].map(n => pluralPl(n, 'półka', 'półki', 'półek'));
  assert.deepEqual(forms, ['0 półek', '1 półka', '2 półki', '5 półek', '12 półek', '22 półki', '25 półek']);
});

test('interfejs używa ścieżek względnych, bo demo działa w podkatalogu', () => {
  const files = fs.readdirSync(publicDir, { recursive: true }).filter(f => /\.(html|js)$/.test(f));
  for (const file of files) {
    const text = fs.readFileSync(path.join(publicDir, file), 'utf8');
    assert.doesNotMatch(text, /(?:href|src)="\/|fetch\('\//, file);
  }
});
