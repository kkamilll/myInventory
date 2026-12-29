/**
 * Łączenie zmian z dwóch urządzeń.
 * base - ostatni stan znany obu stronom, local - to urządzenie, remote - serwer.
 * Ponowne połączenie tych samych zmian nic nie zmienia, więc zapis można bezpiecznie powtarzać.
 */
const MAX_MOVEMENTS = 1000;
const PLACE_FIELDS = ['rackId', 'shelfId', 'compartmentId'];

function same(a, b) {
  if (a === b || (a == null && b == null)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(key => same(a[key], b[key]));
}

/** Wygrywa strona, która coś zmieniła. Gdy zmieniły obie, to urządzenie. */
function pick(base, local, remote) {
  return same(local, base) ? remote : local;
}

function mergeFields(base, local, remote) {
  const result = {};
  for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    result[key] = pick(base[key], local[key], remote[key]);
  }
  return result;
}

/** Usunięcie działa tylko wtedy, gdy druga strona nic w tej pozycji nie zmieniła. */
function mergeOne(base, local, remote, mergeItem) {
  if (local && remote) return mergeItem(base || {}, local, remote);
  const left = local || remote;
  return base && same(left, base) ? null : left;
}

function mergeList(base = [], local = [], remote = [], mergeItem = mergeFields) {
  const [b, l, r] = [base, local, remote].map(list => new Map(list.map(item => [item.id, item])));
  const localReordered = !same([...l.keys()].filter(id => b.has(id)), [...b.keys()].filter(id => l.has(id)));
  const [first, second] = localReordered ? [l, r] : [r, l];
  return [...new Set([...first.keys(), ...second.keys()])]
    .map(id => mergeOne(b.get(id), l.get(id), r.get(id), mergeItem))
    .filter(Boolean);
}

const mergeShelf = (base, local, remote) => ({
  ...mergeFields(base, local, remote),
  compartments: mergeList(base.compartments, local.compartments, remote.compartments)
});

const mergeRack = (base, local, remote) => ({
  ...mergeFields(base, local, remote),
  shelves: mergeList(base.shelves, local.shelves, remote.shelves, mergeShelf)
});

function mergeCounts(base = {}, local = {}, remote = {}) {
  const empty = { checked: false, comment: '' };
  const result = {};
  for (const id of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const entry = mergeOne(base[id], local[id], remote[id], (b, l, r) => mergeFields({ ...empty, ...b }, l, r));
    if (entry) result[id] = entry;
  }
  return result;
}

function sumDeltas(movements) {
  const sums = new Map();
  for (const m of movements) sums.set(m.productId, (sums.get(m.productId) || 0) + m.delta);
  return id => sums.get(id) || 0;
}

export function mergeStates(base, local, remote) {
  const baseMoves = base.movements || [];
  const remoteMoves = remote.movements || [];
  const ids = list => new Set(list.map(m => m.id));
  const inBase = ids(baseMoves);
  const inRemote = ids(remoteMoves);
  const inLocal = ids(local.movements);

  // Najstarsze ruchy znikają same po przekroczeniu limitu i nie są cofnięciem
  const oldestAt = local.movements.length >= MAX_MOVEMENTS ? local.movements.at(-1).at : '';
  const undone = baseMoves.filter(m => !inLocal.has(m.id) && m.at > oldestAt);
  const added = local.movements.filter(m => !inBase.has(m.id));
  const remoteAdded = remoteMoves.filter(m => !inBase.has(m.id) && !inLocal.has(m.id));

  // Ta sama różnica ze spisu zatwierdzonego na obu urządzeniach nie może odjąć się dwa razy
  const countedRemotely = new Set(remoteAdded.filter(m => m.type === 'inventory').map(m => m.productId));
  const repeated = new Set(added
    .filter(m => m.type === 'inventory' && !inRemote.has(m.id) && countedRemotely.has(m.productId))
    .map(m => m.id));

  const addedSum = sumDeltas(added);
  const undoneSum = sumDeltas(undone);
  const toAdd = sumDeltas(added.filter(m => !inRemote.has(m.id) && !repeated.has(m.id)));
  const toUndo = sumDeltas(undone.filter(m => inRemote.has(m.id)));
  const fromRemote = sumDeltas(remoteAdded);

  const products = mergeList(base.products, local.products, remote.products, (b, l, r) => {
    const merged = mergeFields(b, l, r);
    const place = PLACE_FIELDS.every(key => same(l[key], b[key])) ? r : l;
    for (const key of PLACE_FIELDS) merged[key] = place[key];
    // Stan liczony z ruchów. Zmiana bez ruchu (wczytana kopia) ustawia go wprost.
    const byMoves = l.qty - (b.qty || 0) === addedSum(l.id) - undoneSum(l.id);
    merged.qty = Math.max(0, byMoves
      ? r.qty + toAdd(l.id) - toUndo(l.id)
      : l.qty + fromRemote(l.id));
    return merged;
  });

  const undoneIds = ids(undone);
  const baseQty = new Map((base.products || []).map(p => [p.id, p.qty]));
  const remoteQty = new Map(remote.products.map(p => [p.id, p.qty]));
  const remoteAfter = new Map(remoteMoves.map(m => [m.id, m.qtyAfter]));
  const localMoves = local.movements.filter(m => !repeated.has(m.id)).map(m => {
    // Stan po ruchu uwzględnia to, co w międzyczasie zmieniło drugie urządzenie
    if (inRemote.has(m.id) && !inBase.has(m.id)) return { ...m, qtyAfter: remoteAfter.get(m.id) };
    if (inBase.has(m.id) || !remoteQty.has(m.productId) || !baseQty.has(m.productId)) return m;
    return { ...m, qtyAfter: Math.max(0, m.qtyAfter + remoteQty.get(m.productId) - baseQty.get(m.productId)) };
  });
  const movements = mergeList(baseMoves, localMoves, remoteMoves.filter(m => !undoneIds.has(m.id)))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, MAX_MOVEMENTS);

  const drafts = [base, local, remote].map(s => s.inventoryDraft || {});
  return {
    ...mergeFields(base, local, remote),
    racks: mergeList(base.racks, local.racks, remote.racks, mergeRack),
    products,
    movements,
    closedMonths: mergeList(base.closedMonths, local.closedMonths, remote.closedMonths)
      .sort((a, b) => (a.closedAt < b.closedAt ? 1 : a.closedAt > b.closedAt ? -1 : 0)),
    inventoryDraft: { ...mergeFields(...drafts), counts: mergeCounts(...drafts.map(d => d.counts)) }
  };
}
