import { CATEGORY_META, formatDateTime, formatMonthHuman } from './utils.js';
import { store, getOrderedProducts } from './state.js';
import { downloadXlsx } from './xlsx-export.js';

export function exportCurrentStockToExcel() {
  const ordered = getOrderedProducts();
  const today = new Date().toISOString().slice(0, 10);

  const rows = [
    [{ v: `Stan magazynku na półkach - dzień ${today}`, s: 1 }],
    [{ v: `Wygenerowano: ${formatDateTime(new Date().toISOString())}`, s: 0 }],
    [],
    [
      { v: 'Lp.', s: 2 },
      { v: 'Półka', s: 2 },
      { v: 'Część półki', s: 2 },
      { v: 'Kategoria', s: 2 },
      { v: 'Nazwa towaru', s: 2 },
      { v: 'Kod / Model', s: 2 },
      { v: 'Stan (szt.)', s: 2 },
      { v: 'Cena brutto (zł)', s: 2 },
      { v: 'Wartość brutto (zł)', s: 2 },
      { v: 'Uwagi', s: 2 }
    ]
  ];

  let totalQty = 0;
  let totalVal = 0;

  ordered.forEach(({ prod, loc }, idx) => {
    const price = prod.price != null && prod.price !== '' ? Number(prod.price) : 0;
    const val = prod.qty * price;
    totalQty += prod.qty;
    totalVal += val;
    const qtyStyle = prod.qty <= (prod.minQty != null ? prod.minQty : 2) ? 9 : 4;

    rows.push([
      { v: idx + 1, s: 4 },
      { v: loc.shelfLabel, s: 3 },
      { v: loc.compLabel, s: 3 },
      { v: (CATEGORY_META[prod.category] && CATEGORY_META[prod.category].label) || 'Inne', s: 3 },
      { v: prod.name, s: 3 },
      { v: prod.sku || '', s: 3 },
      { v: prod.qty, s: qtyStyle },
      { v: price, s: 5 },
      { v: val, s: 5 },
      { v: prod.notes || '', s: 3 }
    ]);
  });

  rows.push([
    { v: '', s: 6 },
    { v: 'RAZEM NA PÓŁKACH', s: 6 },
    { v: '', s: 6 },
    { v: '', s: 6 },
    { v: `${ordered.length} pozycji`, s: 6 },
    { v: '', s: 6 },
    { v: totalQty, s: 7 },
    { v: '', s: 6 },
    { v: totalVal, s: 8 },
    { v: '', s: 6 }
  ]);

  const mapRows = [
    [{ v: 'Mapa rozmieszczenia towarów na półkach', s: 1 }],
    []
  ];
  for (const rack of store.state.racks) {
    mapRows.push([
      { v: `REGAŁ: ${rack.name}`, s: 2 },
      { v: 'Część półki', s: 2 },
      { v: 'Towary w tej części półki', s: 2 },
      { v: 'Łącznie szt.', s: 2 }
    ]);
    for (const shelf of rack.shelves) {
      for (const comp of shelf.compartments) {
        const items = store.state.products.filter(p => p.shelfId === shelf.id && p.compartmentId === comp.id);
        const desc = items.length > 0
          ? items.map(i => `${i.name} (${i.qty} szt.)`).join(', ')
          : '(puste miejsce)';
        const sumComp = items.reduce((a, b) => a + b.qty, 0);
        mapRows.push([
          { v: shelf.name, s: 3 },
          { v: comp.name, s: 3 },
          { v: desc, s: 3 },
          { v: sumComp, s: 4 }
        ]);
      }
    }
    mapRows.push([]);
  }

  downloadXlsx(`Magazynek_Stan_${today}.xlsx`, [
    {
      name: 'Stan na półkach',
      widths: [6, 28, 22, 20, 34, 20, 13, 16, 18, 28],
      rows
    },
    {
      name: 'Mapa półek',
      widths: [30, 22, 65, 14],
      rows: mapRows
    }
  ]);
}

export function exportClosedMonthToExcel(snap) {
  const rows = [
    [{ v: `INWENTARYZACJA MIESIĘCZNA - ${formatMonthHuman(snap.month).toUpperCase()}`, s: 1 }],
    [{ v: `Osoba spisująca: ${snap.person || '-'}   |   Data zatwierdzenia: ${formatDateTime(snap.closedAt)}`, s: 0 }],
    snap.note ? [{ v: `Uwagi: ${snap.note}`, s: 0 }] : [],
    [
      { v: 'Lp.', s: 2 },
      { v: 'Półka', s: 2 },
      { v: 'Część półki', s: 2 },
      { v: 'Kategoria', s: 2 },
      { v: 'Nazwa towaru', s: 2 },
      { v: 'Kod / Model', s: 2 },
      { v: 'Stan przed spisem', s: 2 },
      { v: 'Stan na półce (spis)', s: 2 },
      { v: 'Różnica', s: 2 },
      { v: 'Cena brutto (zł)', s: 2 },
      { v: 'Wartość (zł)', s: 2 },
      { v: 'Uwagi', s: 2 }
    ]
  ];

  snap.items.forEach((it, idx) => {
    rows.push([
      { v: idx + 1, s: 4 },
      { v: it.shelfName, s: 3 },
      { v: it.compartmentName, s: 3 },
      { v: it.category, s: 3 },
      { v: it.name, s: 3 },
      { v: it.sku || '', s: 3 },
      { v: it.systemQty, s: 4 },
      { v: it.countedQty, s: 4 },
      { v: it.diff, s: it.diff !== 0 ? 9 : 4 },
      { v: it.price || 0, s: 5 },
      { v: it.lineValue || 0, s: 5 },
      { v: it.comment || '', s: 3 }
    ]);
  });

  rows.push([
    { v: '', s: 6 },
    { v: 'PODSUMOWANIE MIESIĄCA', s: 6 },
    { v: '', s: 6 },
    { v: '', s: 6 },
    { v: `${snap.items.length} pozycji`, s: 6 },
    { v: '', s: 6 },
    { v: '', s: 6 },
    { v: snap.totalUnits, s: 7 },
    { v: '', s: 6 },
    { v: '', s: 6 },
    { v: snap.totalValue || 0, s: 8 },
    { v: '', s: 6 }
  ]);

  downloadXlsx(`Inwentaryzacja_Magazynek_${snap.month}.xlsx`, [
    {
      name: `Inwentaryzacja ${snap.month}`,
      widths: [6, 26, 20, 18, 34, 18, 16, 18, 12, 16, 16, 26],
      rows
    }
  ]);
}

export function exportHistoryToExcel() {
  const today = new Date().toISOString().slice(0, 10);
  const typeLabels = {
    sale: 'Sprzedaż / wydanie',
    delivery: 'Dostawa / przyjęcie',
    inventory: 'Korekta inwentaryzacji'
  };

  const rows = [
    [{ v: `Historia sprzedaży, dostaw i korekt - do dnia ${today}`, s: 1 }],
    [],
    [
      { v: 'Data i godzina', s: 2 },
      { v: 'Towar', s: 2 },
      { v: 'Lokalizacja na półce', s: 2 },
      { v: 'Rodzaj operacji', s: 2 },
      { v: 'Zmiana (szt.)', s: 2 },
      { v: 'Stan po zmianie', s: 2 },
      { v: 'Notatka', s: 2 }
    ]
  ];

  store.state.movements.forEach(m => {
    rows.push([
      { v: formatDateTime(m.at), s: 3 },
      { v: m.productName, s: 3 },
      { v: m.locationText || '', s: 3 },
      { v: typeLabels[m.type] || m.type, s: 3 },
      { v: m.delta, s: m.delta < 0 ? 9 : 4 },
      { v: m.qtyAfter, s: 4 },
      { v: m.note || '', s: 3 }
    ]);
  });

  downloadXlsx(`Magazynek_Historia_${today}.xlsx`, [
    {
      name: 'Historia ruchów',
      widths: [20, 34, 34, 22, 14, 15, 34],
      rows
    }
  ]);
}
