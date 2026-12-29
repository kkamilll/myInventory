'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const { createStorage } = require('./storage');
const { createLoginLimit } = require('./login-limit');

const MAX_BODY_BYTES = 25 * 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

// 'unsafe-inline' tylko dla stylów: interfejs używa atrybutów style
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const tooLarge = () => reject(Object.assign(new Error('Dane są zbyt duże'), { status: 413 }));
    if (Number(req.headers['content-length']) > MAX_BODY_BYTES) {
      tooLarge();
      return;
    }
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        req.pause();
        tooLarge();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(Object.assign(new Error('Niepoprawny JSON'), { status: 400 }));
      }
    });
    req.on('error', () => {
      reject(Object.assign(new Error('Nie udało się odczytać danych'), { status: 400 }));
    });
  });
}

function timingSafeEqualStr(a, b) {
  // Skrót wyrównuje długość, więc czas odpowiedzi nie zdradza długości hasła
  const hash = value => crypto.createHash('sha256').update(String(value), 'utf8').digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}

function checkBasicAuth(req, password) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Basic ')) return false;
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  const colonIdx = decoded.indexOf(':');
  if (colonIdx === -1) return false;
  return timingSafeEqualStr(decoded.slice(colonIdx + 1), password);
}

function getClientIp(req, trustProxy) {
  if (trustProxy) {
    // Ostatni adres dopisuje własne proxy, wcześniejsze może zmyślić klient
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress || '';
}

function createApp(options = {}) {
  const rootDir = options.rootDir || path.resolve(__dirname, '..');
  const publicDir = path.resolve(options.publicDir || path.join(rootDir, 'public'));
  const dataDir = options.dataDir || process.env.DATA_DIR || path.join(rootDir, 'dane');
  const port = Number(options.port ?? process.env.PORT ?? 3456);
  const isProduction = options.isProduction ?? (process.env.NODE_ENV === 'production');
  const host = options.host || process.env.HOST || (isProduction ? '0.0.0.0' : '127.0.0.1');
  const password = options.password !== undefined ? options.password : (process.env.APP_PASSWORD || '');
  const trustProxy = options.trustProxy ?? (process.env.TRUST_PROXY === '1');
  const isLocalOnly = host === '127.0.0.1' || host === 'localhost';

  if (!isLocalOnly && !password) {
    throw new Error(`Ustaw APP_PASSWORD. Bez hasła aplikacja nie wystartuje na adresie dostępnym z sieci (${host}).`);
  }

  const storage = createStorage(dataDir);
  const loginLimit = createLoginLimit(options.loginLimit);

  function isAllowedHost(req) {
    if (!isLocalOnly) return true;
    const reqHost = String(req.headers.host || '').toLowerCase();
    return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqHost);
  }

  /** Ochrona CSRF: zapis tylko ze strony otwartej pod tym samym adresem. */
  function isTrustedWrite(req) {
    const contentType = String(req.headers['content-type'] || '');
    if (!contentType.startsWith('application/json')) return false;

    const origin = req.headers.origin;
    if (!origin) return false;

    try {
      const originHost = new URL(origin).host.toLowerCase();
      const reqHost = String(req.headers.host || '').toLowerCase();
      return originHost === reqHost;
    } catch (_) {
      return false;
    }
  }

  async function handleApi(req, res, pathname) {
    if (pathname === '/api/data' && req.method === 'GET') {
      const result = storage.loadState();
      sendJson(res, 200, result);
      return;
    }

    if (pathname === '/api/revision' && req.method === 'GET') {
      sendJson(res, 200, storage.getRevision());
      return;
    }

    if ((pathname === '/api/data' || pathname === '/api/snapshot') && req.method === 'POST') {
      if (!isTrustedWrite(req)) {
        sendJson(res, 403, { ok: false, error: 'Żądanie odrzucone' });
        return;
      }

      const payload = await readJsonBody(req);

      if (pathname === '/api/data') {
        // Zapis oparty na starszych danych skasowałby zmiany z innego urządzenia
        const current = storage.getRevision();
        if (current.exists && req.headers['x-revision'] !== String(current.revision)) {
          sendJson(res, 409, { ok: false, error: 'Dane zmieniły się na innym urządzeniu', ...storage.loadState() });
          return;
        }
        try {
          const result = storage.saveState(payload);
          sendJson(res, 200, result);
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err.message });
        }
        return;
      }

      try {
        const result = storage.saveSnapshot(payload && payload.label, payload && payload.data);
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Nie znaleziono' });
  }

  function resolveStaticFile(pathname) {
    const cleanPath = pathname === '/' ? '/index.html' : pathname;
    const ext = path.extname(cleanPath).toLowerCase();
    if (!MIME_TYPES[ext]) return null;

    const fullPath = path.resolve(publicDir, '.' + cleanPath);
    if (!fullPath.startsWith(publicDir + path.sep) && fullPath !== publicDir) {
      return null;
    }
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      return null;
    }
    return { fullPath, contentType: MIME_TYPES[ext] };
  }

  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (!isAllowedHost(req)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let pathname;
    try {
      pathname = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname;
    } catch (_) {
      res.writeHead(400);
      res.end();
      return;
    }

    // Stan serwera jest dostępny bez hasła, bo sprawdza go hosting
    if (pathname === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, status: 'healthy' });
      return;
    }

    const clientIp = getClientIp(req, trustProxy);
    const waitSeconds = password ? loginLimit.secondsBlocked(clientIp) : 0;
    if (waitSeconds > 0) {
      res.writeHead(429, {
        'Retry-After': String(waitSeconds),
        'Content-Type': 'text/plain; charset=utf-8'
      });
      res.end('Zbyt wiele nieudanych prób logowania. Spróbuj później.');
      return;
    }

    if (password && !checkBasicAuth(req, password)) {
      // Pierwsze wejście bez nagłówka to nie jest próba zgadywania hasła
      if (req.headers.authorization) loginLimit.recordFailure(clientIp);
      res.writeHead(401, {
        'WWW-Authenticate': 'Basic realm="Magazynek", charset="UTF-8"',
        'Content-Type': 'text/plain; charset=utf-8'
      });
      res.end('Wymagane logowanie');
      return;
    }

    if (pathname.startsWith('/api/')) {
      handleApi(req, res, pathname).catch(err => {
        console.error('Błąd API:', err.message);
        if (res.headersSent) return;
        if (err.status === 413) {
          res.setHeader('Connection', 'close');
          res.on('finish', () => req.destroy());
        }
        sendJson(res, err.status || 500, { ok: false, error: err.status ? err.message : 'Błąd serwera' });
      });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const staticFile = resolveStaticFile(pathname);
    if (!staticFile) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Nie znaleziono pliku');
      return;
    }

    res.writeHead(200, {
      'Content-Type': staticFile.contentType,
      'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(staticFile.fullPath).pipe(res);
  });

  server.on('close', () => {
    storage.close();
  });

  return { server, storage, config: { port, host } };
}

function openBrowser(url) {
  if (process.argv.includes('--no-open') || process.env.NODE_ENV === 'production') return;
  const cmd = process.platform === 'win32' ? `start "" "${url}"`
    : process.platform === 'darwin' ? `open "${url}"`
    : `xdg-open "${url}"`;
  exec(cmd);
}

if (require.main === module) {
  const envFile = path.resolve(__dirname, '..', '.env');
  let app;
  try {
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    app = createApp();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const { server, storage, config } = app;

  server.on('error', err => {
    if (err.code === 'EADDRINUSE') {
      const url = `http://localhost:${config.port}`;
      console.log(`Magazynek już działa pod adresem ${url}`);
      openBrowser(url);
      process.exit(0);
    }
    console.error('Błąd serwera:', err);
    process.exit(1);
  });

  server.listen(config.port, config.host, () => {
    const displayHost = config.host === '0.0.0.0' ? 'localhost' : config.host;
    const url = `http://${displayHost}:${config.port}`;
    console.log('====================================================');
    console.log('  MAGAZYNEK - URUCHOMIONY');
    console.log(`  Adres: ${url} (nasłuch: ${config.host}:${config.port})`);
    console.log(`  Baza SQLite: ${storage.dbFile}`);
    if (process.env.APP_PASSWORD) {
      console.log('  Ochrona hasłem: WŁĄCZONA (HTTP Basic Auth)');
    }
    console.log('====================================================');
    openBrowser(url);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      storage.close();
      process.exit(0);
    });
  }
}

module.exports = { createApp };
