'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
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
      await new Promise(resolve => app.server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

test('serves static files, healthcheck, and blocks path traversal', async () => {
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

test('API persists state and enforces Origin check on POST', async () => {
  const { baseUrl, cleanup } = await startTestServer();
  try {
    const initial = await (await fetch(`${baseUrl}/api/data`)).json();
    assert.equal(initial.exists, false);

    // Rejects missing Origin header (CSRF protection)
    const badPost = await fetch(`${baseUrl}/api/data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ racks: [], products: [] })
    });
    assert.equal(badPost.status, 403);

    // Accepts valid same-origin POST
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

test('APP_PASSWORD enables HTTP Basic Auth while keeping /api/health open', async () => {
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
