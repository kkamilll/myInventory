'use strict';

const MAX_TRACKED = 10000;

/**
 * Licznik nieudanych logowań dla każdego adresu IP.
 * Po przekroczeniu limitu adres czeka do końca okna czasowego.
 */
function createLoginLimit({ maxFailures = 10, windowMs = 15 * 60 * 1000, now = Date.now } = {}) {
  const entries = new Map();

  function getActive(ip) {
    const entry = entries.get(ip);
    if (!entry) return null;
    if (entry.resetAt <= now()) {
      entries.delete(ip);
      return null;
    }
    return entry;
  }

  /** Ile sekund adres musi jeszcze czekać (0 = może próbować). */
  function secondsBlocked(ip) {
    const entry = getActive(ip);
    if (!entry || entry.failures < maxFailures) return 0;
    return Math.ceil((entry.resetAt - now()) / 1000);
  }

  function recordFailure(ip) {
    const entry = getActive(ip);
    if (entry) {
      entry.failures++;
      return;
    }
    // Najstarszy wpis ustępuje miejsca, żeby licznik nie zajął całej pamięci
    if (entries.size >= MAX_TRACKED) entries.delete(entries.keys().next().value);
    entries.set(ip, { failures: 1, resetAt: now() + windowMs });
  }

  return { secondsBlocked, recordFailure };
}

module.exports = { createLoginLimit };
