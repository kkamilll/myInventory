'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createApp } = require('../src/server');

async function startTestServer(extraOptions = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magazynek-srv-'));
  const app = createApp({
    dataDir: tmpDir,
    port: 0,
    host: '127.0.0.1',
    ...extraOptions
  });

  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    cleanup: async () => {
      const closed = new Promise(resolve => app.server.close(resolve));
      app.server.closeAllConnections();
      await closed;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

test('serwer podaje pliki interfejsu i stan, a nie wypuszcza poza public/', async () => {
  const { baseUrl, cleanup } = await startTestServer();
  try {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /Magazynek/);

    const jsRes = await fetch(`${baseUrl}/js/app.js`);
    assert.equal(jsRes.status, 200);

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);

    const secretRes = await fetch(`${baseUrl}/../package.json`);
    assert.equal(secretRes.status, 404);
  } finally {
    await cleanup();
  }
});

test('API zapisuje stan i wymaga nagłówka Origin', async () => {
  const { baseUrl, cleanup } = await startTestServer();
  try {
    const initial = await (await fetch(`${baseUrl}/api/data`)).json();
    assert.equal(initial.exists, false);

    // Bez nagłówka Origin (ochrona CSRF)
    const badPost = await fetch(`${baseUrl}/api/data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ racks: [], products: [] })
    });
    assert.equal(badPost.status, 403);

    // Zapis z tej samej strony
    const payload = {
      version: 1,
      racks: [{ id: 'r1', name: 'Test', shelves: [] }],
      products: [{ id: 'p1', name: 'Kabel HDMI', qty: 5 }]
    };
    const goodPost = await fetch(`${baseUrl}/api/data`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': baseUrl
      },
      body: JSON.stringify(payload)
    });
    assert.equal(goodPost.status, 200);

    const after = await (await fetch(`${baseUrl}/api/data`)).json();
    assert.equal(after.exists, true);
    assert.equal(after.data.products[0].name, 'Kabel HDMI');
  } finally {
    await cleanup();
  }
});

test('zapis oparty na starych danych jest odrzucany', async () => {
  const { baseUrl, cleanup } = await startTestServer();
  try {
    const save = (qty, revision) => fetch(`${baseUrl}/api/data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl, ...(revision != null && { 'X-Revision': String(revision) }) },
      body: JSON.stringify({ racks: [], products: [{ id: 'p1', name: 'Kabel', qty }] })
    });
    assert.equal((await (await save(5, 0)).json()).revision, 1);
    assert.equal((await (await save(4, 1)).json()).revision, 2);

    // Drugie urządzenie nadal zna zapis 1, a stara wersja strony nie podaje go wcale
    for (const revision of [1, null]) {
      const res = await save(9, revision);
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.revision, 2);
      assert.equal(body.data.products[0].qty, 4);
    }
    assert.deepEqual(await (await fetch(`${baseUrl}/api/revision`)).json(), { exists: true, revision: 2 });
  } finally {
    await cleanup();
  }
});

test('APP_PASSWORD włącza logowanie, a /api/health zostaje otwarte', async () => {
  const { baseUrl, cleanup } = await startTestServer({ password: 'sekretne-haslo' });
  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);

    const unauth = await fetch(`${baseUrl}/api/data`);
    assert.equal(unauth.status, 401);

    const authHeader = 'Basic ' + Buffer.from('user:sekretne-haslo').toString('base64');
    const authRes = await fetch(`${baseUrl}/api/data`, {
      headers: { Authorization: authHeader }
    });
    assert.equal(authRes.status, 200);
  } finally {
    await cleanup();
  }
});

const basic = password => ({ Authorization: 'Basic ' + Buffer.from(`user:${password}`).toString('base64') });

// fetch nie pozwala ustawić nagłówka Host ani fałszywego Content-Length
function rawRequest(baseUrl, options) {
  return new Promise((resolve, reject) => {
    const req = http.request(baseUrl + options.path, { method: options.method, headers: options.headers }, res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.end(options.body);
  });
}

test('obca strona nie może nic zapisać ani odczytać przez podstawioną domenę', async () => {
  const { baseUrl, cleanup } = await startTestServer();
  try {
    const save = headers => fetch(`${baseUrl}/api/data`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ racks: [], products: [] })
    });
    assert.equal((await save({ 'Content-Type': 'application/json', Origin: 'https://zla-strona.example' })).status, 403);
    assert.equal((await save({ 'Content-Type': 'application/json', Origin: 'null' })).status, 403);
    assert.equal((await save({ 'Content-Type': 'text/plain', Origin: baseUrl })).status, 403);

    for (const Host of ['zla-strona.example', 'localhost:80.zla-strona.example']) {
      assert.equal(await rawRequest(baseUrl, { path: '/api/data', headers: { Host } }), 403);
    }
    assert.equal((await (await fetch(`${baseUrl}/api/data`)).json()).exists, false);
  } finally {
    await cleanup();
  }
});

test('po serii błędnych haseł adres jest blokowany', async () => {
  const { baseUrl, cleanup } = await startTestServer({ password: 'dobre', loginLimit: { maxFailures: 3 } });
  try {
    // Wejście bez hasła nie zużywa prób
    for (let i = 0; i < 5; i++) assert.equal((await fetch(baseUrl)).status, 401);
    for (let i = 0; i < 3; i++) assert.equal((await fetch(baseUrl, { headers: basic('zle') })).status, 401);

    const blocked = await fetch(baseUrl, { headers: basic('dobre') });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.equal((await fetch(`${baseUrl}/api/health`)).status, 200);
  } finally {
    await cleanup();
  }
});

test('za proxy limit liczy ostatni adres z X-Forwarded-For', async () => {
  const { baseUrl, cleanup } = await startTestServer({ password: 'dobre', trustProxy: true, loginLimit: { maxFailures: 1 } });
  try {
    const visit = (password, forwarded) =>
      fetch(baseUrl, { headers: { ...basic(password), 'X-Forwarded-For': forwarded } }).then(res => res.status);
    assert.equal(await visit('zle', '1.1.1.1, 9.9.9.9'), 401);
    assert.equal(await visit('dobre', '2.2.2.2, 9.9.9.9'), 429);
    assert.equal(await visit('dobre', '8.8.8.8'), 200);
  } finally {
    await cleanup();
  }
});

test('bez zaufanego proxy X-Forwarded-For nie omija limitu', async () => {
  const { baseUrl, cleanup } = await startTestServer({ password: 'dobre', loginLimit: { maxFailures: 1 } });
  try {
    await fetch(baseUrl, { headers: { ...basic('zle'), 'X-Forwarded-For': '1.1.1.1' } });
    const res = await fetch(baseUrl, { headers: { ...basic('dobre'), 'X-Forwarded-For': '2.2.2.2' } });
    assert.equal(res.status, 429);
  } finally {
    await cleanup();
  }
});

test('serwer dostępny z sieci nie powstanie bez hasła', () => {
  const dataDir = path.join(os.tmpdir(), 'magazynek-nie-powstanie');
  assert.throws(() => createApp({ dataDir, host: '0.0.0.0', password: '' }), /APP_PASSWORD/);
  assert.equal(fs.existsSync(dataDir), false);
});

test('odpowiedzi mają nagłówki ochronne, a błędne dane są odrzucane', async () => {
  const { baseUrl, cleanup } = await startTestServer();
  try {
    const { headers } = await fetch(baseUrl);
    assert.match(headers.get('content-security-policy'), /script-src 'self'.*frame-ancestors 'none'/);
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');

    const json = { 'Content-Type': 'application/json', Origin: baseUrl };
    assert.equal((await fetch(`${baseUrl}/api/data`, { method: 'POST', headers: json, body: '{' })).status, 400);
    assert.equal(await rawRequest(baseUrl, {
      path: '/api/data', method: 'POST', headers: { ...json, 'Content-Length': 26 * 1024 * 1024 }
    }), 413);
  } finally {
    await cleanup();
  }
});
