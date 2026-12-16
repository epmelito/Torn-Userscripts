'use strict';

const { sanitizeDiagnosticEvent, MAX_EVENTS, MAX_BYTES } = require('./diagnostics');
const DB_VERSION = 1, SCHEMA_VERSION = 1, EVENT_OVERHEAD = 128, MAX_BATCH = 100;
const initial = () => ({ schemaVersion: SCHEMA_VERSION, enabled: false, generation: 0,
  preferenceRevision: 0, nextSequence: 1, count: 0, chargedBytes: 0, evicted: 0, rejected: 0 });
const natural = value => Number.isSafeInteger(value) && value >= 0;
function validMeta(meta) {
  return meta && meta.schemaVersion === SCHEMA_VERSION && typeof meta.enabled === 'boolean' &&
    ['generation', 'preferenceRevision', 'count', 'chargedBytes', 'evicted', 'rejected'].every(k => natural(meta[k])) &&
    Number.isSafeInteger(meta.nextSequence) && meta.nextSequence > 0;
}
function sessionId(cryptoObject = globalThis.crypto) {
  if (!cryptoObject?.getRandomValues) throw Error('Secure session ID unavailable');
  const bytes = cryptoObject.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
function sanitizeStored(row, account) {
  if (!row || row.account !== account || !Number.isSafeInteger(row.sequence) || row.sequence < 1 ||
      typeof row.sessionId !== 'string' || !/^[0-9a-f]{32}$/.test(row.sessionId)) return null;
  const event = sanitizeDiagnosticEvent(row.event);
  if (!event) return null;
  return { account, sequence: row.sequence, sessionId: row.sessionId, event };
}
function charge(row) { return JSON.stringify(row).length * 2 + EVENT_OVERHEAD; }

function openDiagnosticStore({ indexedDB = globalThis.indexedDB, name = 'likidy-gym-diagnostics-v1' } = {}) {
  if (!indexedDB?.open) return Promise.reject(Error('IndexedDB unavailable'));
  return new Promise((resolve, reject) => {
    let request, blocked = false;
    try { request = indexedDB.open(name, DB_VERSION); } catch (error) { reject(error); return; }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('metadata')) db.createObjectStore('metadata');
      if (!db.objectStoreNames.contains('events')) {
        const events = db.createObjectStore('events', { keyPath: ['account', 'sequence'] });
        events.createIndex('account', 'account', { unique: false });
      }
    };
    request.onerror = () => reject(request.error || Error('IndexedDB open failed'));
    request.onblocked = () => { blocked = true; reject(Error('IndexedDB open blocked')); };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(createAdapter(db));
    };
  });
}
function createAdapter(db) {
  function transact(account, mode, operation) {
    if (!Number.isSafeInteger(account) || account <= 0) return Promise.reject(Error('Verified account required'));
    return new Promise((resolve, reject) => {
      let tx, result, failure;
      try {
        tx = db.transaction(['metadata', 'events'], mode);
        const metadata = tx.objectStore('metadata'), events = tx.objectStore('events');
        const metaRequest = metadata.get(account);
        metaRequest.onsuccess = () => {
          try {
            const meta = metaRequest.result === undefined ? initial() : metaRequest.result;
            if (!validMeta(meta)) throw Error('Invalid diagnostic metadata');
            operation({ tx, metadata, events, meta, setResult: value => { result = value; } });
          } catch (error) { failure = error; tx.abort(); }
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure || tx.error || Error('Diagnostic transaction aborted'));
        tx.onerror = () => {};
      } catch (error) { reject(error); }
    });
  }
  function all(events, account, callback) {
    const request = events.index('account').getAll(account);
    request.onsuccess = () => { try { callback(request.result); } catch (_) { events.transaction.abort(); } };
  }
  return {
    close() { db.close(); },
    load(account) {
      return transact(account, 'readonly', ({ meta, events, setResult }) => {
        all(events, account, rows => {
          const clean = rows.map(row => sanitizeStored(row, account)).filter(row => row && row.sequence < meta.nextSequence)
            .sort((a, b) => a.sequence - b.sequence);
          let bytes = clean.reduce((n, row) => n + charge(row), 0);
          while (clean.length > MAX_EVENTS || bytes > MAX_BYTES) bytes -= charge(clean.shift());
          setResult({ metadata: { ...meta }, corrupt: clean.length !== rows.length || meta.count !== clean.length || meta.chargedBytes !== bytes,
            events: clean.map(row => ({ ...row.event, sequence: row.sequence, sessionId: row.sessionId })) });
        });
      });
    },
    setEnabled(account, enabled) {
      if (typeof enabled !== 'boolean') return Promise.reject(Error('Invalid recording preference'));
      return transact(account, 'readwrite', ({ meta, metadata, setResult }) => {
        if (meta.enabled !== enabled) {
          if (!Number.isSafeInteger(meta.preferenceRevision + 1)) throw Error('Preference revision exhausted');
          meta.enabled = enabled; meta.preferenceRevision++;
        }
        metadata.put(meta, account); setResult({ ...meta });
      });
    },
    clear(account) {
      return transact(account, 'readwrite', ({ meta, metadata, events, setResult }) => {
        all(events, account, rows => {
          for (const row of rows) events.delete([account, row.sequence]);
          if (!Number.isSafeInteger(meta.generation + 1)) throw Error('History generation exhausted');
          meta.generation++; meta.count = meta.chargedBytes = meta.evicted = meta.rejected = 0;
          metadata.put(meta, account); setResult({ ...meta });
        });
      });
    },
    append(account, { generation, preferenceRevision, sessionId: id, events: batch } = {}) {
      if (!natural(generation) || !natural(preferenceRevision) || !/^[0-9a-f]{32}$/.test(id || '') ||
          !Array.isArray(batch) || batch.length > MAX_BATCH) return Promise.reject(Error('Invalid diagnostic batch'));
      const input = batch.map(sanitizeDiagnosticEvent);
      if (input.some(event => !event)) return Promise.reject(Error('Invalid diagnostic event'));
      return transact(account, 'readwrite', ({ meta, metadata, events, setResult }) => {
        if (!meta.enabled || meta.generation !== generation || meta.preferenceRevision !== preferenceRevision) {
          setResult({ status: 'stale', metadata: { ...meta } }); return;
        }
        all(events, account, rows => {
          const retained = [];
          for (const row of rows) {
            const clean = sanitizeStored(row, account);
            if (!clean || clean.sequence >= meta.nextSequence) { if (row && Number.isSafeInteger(row.sequence)) events.delete([account, row.sequence]); continue; }
            const size = charge(clean);
            retained.push({ row: clean, size });
          }
          retained.sort((a, b) => a.row.sequence - b.row.sequence);
          meta.count = retained.length; meta.chargedBytes = retained.reduce((n, item) => n + item.size, 0);
          for (const event of input) {
            if (!Number.isSafeInteger(meta.nextSequence + 1)) { txAbort(); return; }
            const row = { account, sequence: meta.nextSequence++, sessionId: id, event };
            const size = charge(row);
            if (size > MAX_BYTES) { if (!Number.isSafeInteger(meta.rejected + 1)) throw Error('Rejected count exhausted'); meta.rejected++; continue; }
            retained.push({ row, size }); meta.count++; meta.chargedBytes += size; events.put(row);
          }
          while (meta.count > MAX_EVENTS || meta.chargedBytes > MAX_BYTES) {
            const item = retained.shift(); events.delete([account, item.row.sequence]);
            if (!Number.isSafeInteger(meta.evicted + 1)) throw Error('Eviction count exhausted');
            meta.count--; meta.chargedBytes -= item.size; meta.evicted++;
          }
          metadata.put(meta, account); setResult({ status: 'appended', metadata: { ...meta } });
          function txAbort() { throw Error('Diagnostic sequence exhausted'); }
        });
      });
    }
  };
}
module.exports = { openDiagnosticStore, sessionId, DB_VERSION, SCHEMA_VERSION, MAX_BATCH };
