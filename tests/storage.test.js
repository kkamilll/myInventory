'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validateState, createStorage } = require('../src/storage');

test('validateState przyjmuje poprawne dane', () => {
  const valid = { racks: [], products: [], movements: [], closedMonths: [] };
  assert.deepEqual(validateState(valid), valid);
});

test('validateState odrzuca uszkodzone dane', () => {
  assert.throws(() => validateState(null), /Oczekiwano obiektu/);
  assert.throws(() => validateState([]), /Oczekiwano obiektu/);
  assert.throws(() => validateState({ racks: 'bad', products: [] }), /Niepoprawna struktura/);
  assert.throws(() => validateState({ racks: [], products: [], movements: 'nope' }), /Niepoprawna historia/);
});

test('baza zapisuje i odczytuje cały stan, tworzy kopię dzienną i raport', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magazynek-test-'));
  const storage = createStorage(tmpDir);
  try {
    assert.deepEqual(storage.loadState(), { exists: false, data: null, revision: 0 });

    const payload = {
      version: 1,
      updatedAt: '2026-12-24T12:00:00.000Z',
      defaultPerson: 'Jan',
      racks: [
        {
          id: 'r1',
          name: 'Regał 1',
          shelves: [
            {
              id: 's1',
              name: 'Półka 1',
              compartments: [{ id: 'c1', name: 'Lewa', width: 'wide' }]
            }
          ]
        }
      ],
      products: [
        {
          id: 'p1',
          name: 'Myszka',
          sku: 'M185',
          category: 'myszki',
          icon: '🖱️',
          color: 'slate',
          rackId: 'r1',
          shelfId: 's1',
          compartmentId: 'c1',
          qty: 3,
          minQty: 2,
          price: 59.5,
          notes: 'Test'
        }
      ],
      movements: [
        {
          id: 'm1',
          at: '2026-12-24T11:00:00.000Z',
          productId: 'p1',
          productName: 'Myszka',
          locationText: 'Półka 1 • Lewa',
          type: 'delivery',
          delta: 3,
          qtyAfter: 3,
          note: 'Dostawa'
        }
      ],
      inventoryDraft: { month: '2026-12', person: 'Jan', note: '', counts: {} },
      closedMonths: [
        {
          id: 'inv1',
          month: '2026-11',
          closedAt: '2026-11-30T15:00:00.000Z',
          person: 'Jan',
          note: 'OK',
          totalUnits: 3,
          totalValue: 178.5,
          items: [{ productId: 'p1', name: 'Myszka', countedQty: 3 }]
        }
      ]
    };

    const res = storage.saveState(payload);
    assert.equal(res.ok, true);
    assert.ok(fs.existsSync(storage.dbFile));

    const loaded = storage.loadState();
    assert.equal(loaded.exists, true);
    assert.deepEqual(loaded.data, payload);

    const backups = fs.readdirSync(storage.backupDir).filter(f => f.startsWith('magazynek-kopia-'));
    assert.equal(backups.length, 1);

    const snapRes = storage.saveSnapshot('2026-12', { month: '2026-12', totalUnits: 3 });
    assert.equal(snapRes.ok, true);
    assert.ok(snapRes.file.startsWith('zamkniecie-2026-12-'));
  } finally {
    storage.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('stary plik magazynek.json trafia do bazy przy pierwszym odczycie', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magazynek-migrate-'));
  const legacyPayload = {
    version: 1,
    updatedAt: '2026-12-20T10:00:00.000Z',
    defaultPerson: 'Jan',
    racks: [{ id: 'r1', name: 'Stary regał', shelves: [] }],
    products: [{ id: 'p1', name: 'Kabel USB-C', qty: 9, minQty: 2, price: 25 }],
    movements: [],
    inventoryDraft: {},
    closedMonths: []
  };
  fs.writeFileSync(path.join(tmpDir, 'magazynek.json'), JSON.stringify(legacyPayload), 'utf8');

  const storage = createStorage(tmpDir);
  try {
    const loaded = storage.loadState();
    assert.equal(loaded.exists, true);
    assert.equal(loaded.data.racks[0].name, 'Stary regał');
    assert.equal(loaded.data.products[0].name, 'Kabel USB-C');
    assert.equal(loaded.data.products[0].qty, 9);
    assert.ok(fs.existsSync(storage.dbFile));
  } finally {
    storage.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('nieudany zapis nie kasuje poprzednich danych', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magazynek-rollback-'));
  const storage = createStorage(tmpDir);
  try {
    storage.saveState({ racks: [], products: [{ id: 'p1', name: 'Kabel', qty: 5 }] });
    const duplicated = [{ id: 'p2', name: 'A' }, { id: 'p2', name: 'B' }];
    assert.throws(() => storage.saveState({ racks: [], products: duplicated }));
    assert.deepEqual(storage.loadState().data.products.map(p => [p.id, p.qty]), [['p1', 5]]);
  } finally {
    storage.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('nazwa raportu nie pozwala wyjść z katalogu kopii', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magazynek-raport-'));
  const storage = createStorage(tmpDir);
  try {
    const { file } = storage.saveSnapshot('../../zly', { month: '2026-12' });
    assert.deepEqual(fs.readdirSync(storage.backupDir), [file]);
  } finally {
    storage.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
