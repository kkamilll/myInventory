'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const MAX_BACKUPS = 36;
const MAX_RACKS = 100;
const MAX_PRODUCTS = 100000;

function validateState(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Oczekiwano obiektu z danymi magazynku');
  }
  if (!Array.isArray(payload.racks) || !Array.isArray(payload.products)) {
    throw new Error('Niepoprawna struktura magazynku');
  }
  if (payload.movements != null && !Array.isArray(payload.movements)) {
    throw new Error('Niepoprawna historia ruchów');
  }
  if (payload.closedMonths != null && !Array.isArray(payload.closedMonths)) {
    throw new Error('Niepoprawne archiwum inwentaryzacji');
  }
  if (payload.racks.length > MAX_RACKS || payload.products.length > MAX_PRODUCTS) {
    throw new Error('Dane magazynku są zbyt duże');
  }
  return payload;
}

function writeFileAtomic(filePath, content) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

const SCHEMA_SQL = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS racks (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shelves (
    id TEXT PRIMARY KEY,
    rack_id TEXT NOT NULL,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    FOREIGN KEY (rack_id) REFERENCES racks(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS compartments (
    id TEXT PRIMARY KEY,
    shelf_id TEXT NOT NULL,
    name TEXT NOT NULL,
    width TEXT NOT NULL DEFAULT 'normal',
    sort_order INTEGER NOT NULL,
    FOREIGN KEY (shelf_id) REFERENCES shelves(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sku TEXT DEFAULT '',
    category TEXT DEFAULT 'inne',
    icon TEXT DEFAULT '📦',
    color TEXT DEFAULT 'slate',
    rack_id TEXT,
    shelf_id TEXT,
    compartment_id TEXT,
    qty INTEGER NOT NULL DEFAULT 0,
    min_qty INTEGER NOT NULL DEFAULT 2,
    price REAL,
    notes TEXT DEFAULT '',
    sort_order INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS movements (
    id TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    product_id TEXT,
    product_name TEXT NOT NULL,
    location_text TEXT DEFAULT '',
    type TEXT NOT NULL,
    delta INTEGER NOT NULL,
    qty_after INTEGER NOT NULL,
    note TEXT DEFAULT '',
    sort_order INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS closed_months (
    id TEXT PRIMARY KEY,
    month TEXT NOT NULL,
    closed_at TEXT NOT NULL,
    person TEXT DEFAULT '',
    note TEXT DEFAULT '',
    total_units INTEGER NOT NULL DEFAULT 0,
    total_value REAL NOT NULL DEFAULT 0,
    items_json TEXT NOT NULL,
    sort_order INTEGER NOT NULL
  );
`;

function createStorage(dataDir) {
  const resolvedDataDir = path.resolve(dataDir);
  const backupDir = path.join(resolvedDataDir, 'kopie');
  const dbFile = path.join(resolvedDataDir, 'magazynek.db');
  const legacyJsonFile = path.join(resolvedDataDir, 'magazynek.json');

  let db = null;

  function ensureDirs() {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  function getDb() {
    if (db) return db;
    ensureDirs();
    db = new DatabaseSync(dbFile);
    db.exec(SCHEMA_SQL);
    return db;
  }

  function hasInitializedData(conn) {
    const row = conn.prepare("SELECT value FROM meta WHERE key = 'initialized'").get();
    return Boolean(row && row.value === '1');
  }

  function createDailyBackup(rawJson) {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const backupFile = path.join(backupDir, `magazynek-kopia-${today}.json`);
      writeFileAtomic(backupFile, rawJson);

      const files = fs.readdirSync(backupDir)
        .filter(f => f.startsWith('magazynek-kopia-') && f.endsWith('.json'))
        .sort();
      while (files.length > MAX_BACKUPS) {
        fs.unlinkSync(path.join(backupDir, files.shift()));
      }
    } catch (err) {
      console.error('Błąd tworzenia kopii zapasowej:', err.message);
    }
  }

  /** Numer zapisu. Rośnie przy każdej zmianie, po nim widać, że ktoś zapisał w międzyczasie. */
  function readRevision(conn) {
    const row = conn.prepare("SELECT value FROM meta WHERE key = 'revision'").get();
    return Number(row && row.value) || 0;
  }

  function writeStateToDb(conn, state) {
    const insertMeta = conn.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');
    const insertRack = conn.prepare('INSERT INTO racks (id, name, sort_order) VALUES (?, ?, ?)');
    const insertShelf = conn.prepare('INSERT INTO shelves (id, rack_id, name, sort_order) VALUES (?, ?, ?, ?)');
    const insertComp = conn.prepare('INSERT INTO compartments (id, shelf_id, name, width, sort_order) VALUES (?, ?, ?, ?, ?)');
    const insertProd = conn.prepare(`
      INSERT INTO products (id, name, sku, category, icon, color, rack_id, shelf_id, compartment_id, qty, min_qty, price, notes, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertMov = conn.prepare(`
      INSERT INTO movements (id, at, product_id, product_name, location_text, type, delta, qty_after, note, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertClosed = conn.prepare(`
      INSERT INTO closed_months (id, month, closed_at, person, note, total_units, total_value, items_json, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    conn.exec('BEGIN IMMEDIATE');
    try {
      conn.exec('DELETE FROM compartments; DELETE FROM shelves; DELETE FROM racks; DELETE FROM products; DELETE FROM movements; DELETE FROM closed_months;');

      insertMeta.run('initialized', '1');
      insertMeta.run('revision', String(readRevision(conn) + 1));
      insertMeta.run('version', String(state.version ?? 1));
      insertMeta.run('updatedAt', String(state.updatedAt || new Date().toISOString()));
      insertMeta.run('defaultPerson', String(state.defaultPerson || ''));
      insertMeta.run('inventoryDraft', JSON.stringify(state.inventoryDraft || {}));

      state.racks.forEach((rack, rIdx) => {
        insertRack.run(String(rack.id), String(rack.name || ''), rIdx);
        const shelves = Array.isArray(rack.shelves) ? rack.shelves : [];
        shelves.forEach((shelf, sIdx) => {
          insertShelf.run(String(shelf.id), String(rack.id), String(shelf.name || ''), sIdx);
          const comps = Array.isArray(shelf.compartments) ? shelf.compartments : [];
          comps.forEach((comp, cIdx) => {
            insertComp.run(
              String(comp.id),
              String(shelf.id),
              String(comp.name || ''),
              String(comp.width || 'normal'),
              cIdx
            );
          });
        });
      });

      state.products.forEach((p, idx) => {
        const priceVal = p.price != null && p.price !== '' && Number.isFinite(Number(p.price))
          ? Number(p.price)
          : null;
        insertProd.run(
          String(p.id),
          String(p.name || ''),
          String(p.sku || ''),
          String(p.category || 'inne'),
          String(p.icon || '📦'),
          String(p.color || 'slate'),
          p.rackId ? String(p.rackId) : null,
          p.shelfId ? String(p.shelfId) : null,
          p.compartmentId ? String(p.compartmentId) : null,
          Number.isFinite(Number(p.qty)) ? Math.max(0, Math.floor(Number(p.qty))) : 0,
          Number.isFinite(Number(p.minQty)) ? Math.max(0, Math.floor(Number(p.minQty))) : 2,
          priceVal,
          String(p.notes || ''),
          idx
        );
      });

      const movements = Array.isArray(state.movements) ? state.movements : [];
      movements.forEach((m, idx) => {
        insertMov.run(
          String(m.id),
          String(m.at || new Date().toISOString()),
          m.productId ? String(m.productId) : null,
          String(m.productName || ''),
          String(m.locationText || ''),
          String(m.type || 'sale'),
          Number(m.delta) || 0,
          Number(m.qtyAfter) || 0,
          String(m.note || ''),
          idx
        );
      });

      const closedMonths = Array.isArray(state.closedMonths) ? state.closedMonths : [];
      closedMonths.forEach((snap, idx) => {
        insertClosed.run(
          String(snap.id),
          String(snap.month || ''),
          String(snap.closedAt || new Date().toISOString()),
          String(snap.person || ''),
          String(snap.note || ''),
          Number(snap.totalUnits) || 0,
          Number(snap.totalValue) || 0,
          JSON.stringify(Array.isArray(snap.items) ? snap.items : []),
          idx
        );
      });

      conn.exec('COMMIT');
    } catch (err) {
      conn.exec('ROLLBACK');
      throw err;
    }
  }

  function readStateFromDb(conn) {
    const metaRows = conn.prepare('SELECT key, value FROM meta').all();
    const meta = {};
    for (const row of metaRows) {
      meta[row.key] = row.value;
    }

    const rackRows = conn.prepare('SELECT id, name FROM racks ORDER BY sort_order ASC').all();
    const shelfRows = conn.prepare('SELECT id, rack_id, name FROM shelves ORDER BY sort_order ASC').all();
    const compRows = conn.prepare('SELECT id, shelf_id, name, width FROM compartments ORDER BY sort_order ASC').all();

    const compsByShelf = new Map();
    for (const c of compRows) {
      if (!compsByShelf.has(c.shelf_id)) compsByShelf.set(c.shelf_id, []);
      compsByShelf.get(c.shelf_id).push({ id: c.id, name: c.name, width: c.width });
    }

    const shelvesByRack = new Map();
    for (const s of shelfRows) {
      if (!shelvesByRack.has(s.rack_id)) shelvesByRack.set(s.rack_id, []);
      shelvesByRack.get(s.rack_id).push({
        id: s.id,
        name: s.name,
        compartments: compsByShelf.get(s.id) || []
      });
    }

    const racks = rackRows.map(r => ({
      id: r.id,
      name: r.name,
      shelves: shelvesByRack.get(r.id) || []
    }));

    const prodRows = conn.prepare('SELECT * FROM products ORDER BY sort_order ASC').all();
    const products = prodRows.map(p => ({
      id: p.id,
      name: p.name,
      sku: p.sku || '',
      category: p.category || 'inne',
      icon: p.icon || '📦',
      color: p.color || 'slate',
      rackId: p.rack_id,
      shelfId: p.shelf_id,
      compartmentId: p.compartment_id,
      qty: p.qty,
      minQty: p.min_qty,
      price: p.price,
      notes: p.notes || ''
    }));

    const movRows = conn.prepare('SELECT * FROM movements ORDER BY sort_order ASC').all();
    const movements = movRows.map(m => ({
      id: m.id,
      at: m.at,
      productId: m.product_id,
      productName: m.product_name,
      locationText: m.location_text || '',
      type: m.type,
      delta: m.delta,
      qtyAfter: m.qty_after,
      note: m.note || ''
    }));

    const closedRows = conn.prepare('SELECT * FROM closed_months ORDER BY sort_order ASC').all();
    const closedMonths = closedRows.map(c => {
      let items = [];
      try { items = JSON.parse(c.items_json); } catch (_) {}
      return {
        id: c.id,
        month: c.month,
        closedAt: c.closed_at,
        person: c.person || '',
        note: c.note || '',
        totalUnits: c.total_units,
        totalValue: c.total_value,
        items
      };
    });

    let inventoryDraft = {};
    try {
      inventoryDraft = meta.inventoryDraft ? JSON.parse(meta.inventoryDraft) : {};
    } catch (_) {}

    return {
      version: Number(meta.version) || 1,
      updatedAt: meta.updatedAt || new Date().toISOString(),
      defaultPerson: meta.defaultPerson || '',
      racks,
      products,
      movements,
      inventoryDraft,
      closedMonths
    };
  }

  function migrateLegacyJsonIfNeeded(conn) {
    if (hasInitializedData(conn)) return false;
    if (!fs.existsSync(legacyJsonFile)) return false;

    try {
      const raw = fs.readFileSync(legacyJsonFile, 'utf8');
      const parsed = validateState(JSON.parse(raw));
      writeStateToDb(conn, parsed);
      console.log(`Zmigrowano dane z ${legacyJsonFile} do bazy SQLite (${dbFile})`);
      return true;
    } catch (err) {
      console.error('Nie udało się zmigrować starego pliku JSON:', err.message);
      return false;
    }
  }

  function loadState() {
    const conn = getDb();
    migrateLegacyJsonIfNeeded(conn);
    if (!hasInitializedData(conn)) {
      return { exists: false, data: null, revision: 0 };
    }
    return { exists: true, data: readStateFromDb(conn), revision: readRevision(conn) };
  }

  function saveState(payload) {
    const validated = validateState(payload);
    const conn = getDb();
    writeStateToDb(conn, validated);
    createDailyBackup(JSON.stringify(validated, null, 2));
    return { ok: true, savedAt: new Date().toISOString(), revision: readRevision(conn) };
  }

  function getRevision() {
    const conn = getDb();
    migrateLegacyJsonIfNeeded(conn);
    return { exists: hasInitializedData(conn), revision: readRevision(conn) };
  }

  function saveSnapshot(label, snapshotData) {
    if (!snapshotData || typeof snapshotData !== 'object' || Array.isArray(snapshotData)) {
      throw new Error('Niepoprawny raport inwentaryzacji');
    }
    ensureDirs();
    const safeLabel = String(label || 'inwentaryzacja')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 50);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const target = path.join(backupDir, `zamkniecie-${safeLabel}-${stamp}.json`);
    writeFileAtomic(target, JSON.stringify(snapshotData, null, 2));
    return { ok: true, file: path.basename(target) };
  }

  function close() {
    if (db) {
      db.close();
      db = null;
    }
  }

  return {
    backupDir,
    dbFile,
    loadState,
    saveState,
    getRevision,
    saveSnapshot,
    close
  };
}

module.exports = {
  validateState,
  createStorage
};
