'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = file => import(pathToFileURL(path.resolve(__dirname, '../public/js', file)).href);

let clock = 0;
const move = (state, productId, delta, type = delta < 0 ? 'sale' : 'delivery') => {
  const product = state.products.find(p => p.id === productId);
  product.qty += delta;
  const at = new Date(Date.UTC(2030, 0, 1) + ++clock * 1000).toISOString();
  const movement = { id: `m${clock}`, at, productId, type, delta, qtyAfter: product.qty, note: '' };
  state.movements.unshift(movement);
  return movement;
};

async function setup() {
  const { mergeStates } = await load('merge.js');
  const { createInitialState } = await load('state.js');
  const base = createInitialState();
  const [local, remote] = [structuredClone(base), structuredClone(base)];
  const find = (state, id) => state.products.find(p => p.id === id);
  return { mergeStates, base, local, remote, find };
}

test('sprzedaż i dostawa z dwóch urządzeń sumują się, a powtórka nic nie zmienia', async () => {
  const { mergeStates, base, local, remote, find } = await setup();
  move(local, 'p_1', -1);
  move(remote, 'p_1', -2);
  move(remote, 'p_2', +5);
  const merged = mergeStates(base, local, remote);
  assert.equal(find(merged, 'p_1').qty, 1);
  assert.equal(find(merged, 'p_2').qty, 11);
  assert.equal(merged.movements.length, base.movements.length + 3);
  assert.deepEqual(mergeStates(base, local, merged), merged);
});

test('cofnięcie ruchu działa mimo sprzedaży na drugim urządzeniu', async () => {
  const { mergeStates, base, find } = await setup();
  const undone = move(base, 'p_1', -1);
  const [local, remote] = [structuredClone(base), structuredClone(base)];
  find(local, 'p_1').qty += 1;
  local.movements = local.movements.filter(m => m.id !== undone.id);
  move(remote, 'p_1', -2);
  const merged = mergeStates(base, local, remote);
  assert.equal(find(merged, 'p_1').qty, 2);
  assert.equal(merged.movements.some(m => m.id === undone.id), false);
});

test('ucięcie najstarszych ruchów to nie cofnięcie', async () => {
  const { mergeStates, base, find } = await setup();
  base.movements = [];
  find(base, 'p_1').qty = 2000;
  for (let i = 0; i < 1000; i++) move(base, 'p_1', -1);
  const [local, remote] = [structuredClone(base), structuredClone(base)];
  move(local, 'p_1', -1);
  local.movements.length = 1000;
  move(remote, 'p_1', -1);
  remote.movements.length = 1000;
  const merged = mergeStates(base, local, remote);
  assert.equal(find(merged, 'p_1').qty, 998);
  assert.equal(merged.movements.length, 1000);
});

test('różne pola, przeniesienie i nowe towary zostają z obu stron', async () => {
  const { mergeStates, base, local, remote, find } = await setup();
  find(local, 'p_1').price = 199;
  Object.assign(find(remote, 'p_1'), { name: 'Nowa nazwa', shelfId: 'shelf_3', compartmentId: 'comp_3c' });
  local.products.push({ ...local.products[0], id: 'nowy_a' });
  remote.products.push({ ...remote.products[0], id: 'nowy_b' });
  local.racks[0].shelves[0].name = 'Górna';
  remote.racks[0].shelves[1].compartments.push({ id: 'nowa', name: 'Nowa', width: 'normal' });
  const merged = mergeStates(base, local, remote);
  const p = find(merged, 'p_1');
  assert.deepEqual([p.price, p.name, p.shelfId, p.compartmentId], [199, 'Nowa nazwa', 'shelf_3', 'comp_3c']);
  assert.ok(find(merged, 'nowy_a') && find(merged, 'nowy_b'));
  assert.equal(merged.racks[0].shelves[0].name, 'Górna');
  assert.equal(merged.racks[0].shelves[1].compartments.length, 4);
});

test('usunięcie działa, chyba że drugie urządzenie zmieniło ten towar', async () => {
  const { mergeStates, base, local, remote, find } = await setup();
  local.products = local.products.filter(p => p.id !== 'p_1' && p.id !== 'p_2');
  move(remote, 'p_2', -1);
  const merged = mergeStates(base, local, remote);
  assert.equal(find(merged, 'p_1'), undefined);
  assert.equal(find(merged, 'p_2').qty, 5);
});

test('spis liczony na dwóch urządzeniach łączy się, a zatwierdzony dwa razy nie odejmuje podwójnie', async () => {
  const { mergeStates, base, local, remote, find } = await setup();
  local.inventoryDraft.counts.p_1 = { countedQty: 2, checked: true, comment: '' };
  remote.inventoryDraft.counts.p_1 = { countedQty: 0, checked: false, comment: 'karton' };
  remote.inventoryDraft.counts.p_2 = { countedQty: 6, checked: true, comment: '' };
  const { counts } = mergeStates(base, local, remote).inventoryDraft;
  assert.equal(counts.p_1.comment, 'karton');
  assert.equal(counts.p_1.checked, true);
  assert.equal(counts.p_1.countedQty, 2);
  assert.equal(counts.p_2.countedQty, 6);

  move(local, 'p_1', -2, 'inventory');
  move(remote, 'p_1', -2, 'inventory');
  move(local, 'p_1', -1);
  assert.equal(find(mergeStates(base, local, remote), 'p_1').qty, 1);
});

test('wczytana kopia ustawia stan wprost i nie cofa sprzedaży z drugiego urządzenia', async () => {
  const { mergeStates, base, local, remote, find } = await setup();
  find(local, 'p_1').qty = 20;
  move(remote, 'p_1', -1);
  const merged = mergeStates(base, local, remote);
  assert.equal(find(merged, 'p_1').qty, 19);
  assert.equal(find(mergeStates(base, local, merged), 'p_1').qty, 19);
});
