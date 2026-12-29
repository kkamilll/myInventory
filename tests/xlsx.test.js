'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('createWorkbookBytes builds a valid OpenXML ZIP with Polish characters', async () => {
  const modUrl = pathToFileURL(path.resolve(__dirname, '../public/js/xlsx-export.js')).href;
  const { createWorkbookBytes } = await import(modUrl);

  const bytes = createWorkbookBytes([
    {
      name: 'Stan półek',
      widths: [10, 30],
      rows: [
        [{ v: 'Nazwa', s: 2 }, { v: 'Ilość', s: 2 }],
        [{ v: 'Słuchawki <Pro> & Co.', s: 3 }, { v: 4, s: 4 }]
      ]
    }
  ]);

  assert.ok(bytes instanceof Uint8Array);
  // ZIP local file header signature: PK\x03\x04
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  const text = new TextDecoder('utf-8').decode(bytes);
  assert.ok(text.includes('[Content_Types].xml'));
  assert.ok(text.includes('xl/workbook.xml'));
  assert.ok(text.includes('xl/worksheets/sheet1.xml'));
  assert.ok(text.includes('Słuchawki &lt;Pro&gt; &amp; Co.'));
});
