// ==UserScript==
// @name         Likidy's Gym Advisor
// @namespace    local.torn.gym.ratio
// @version      0.9.1
// @description  Gym training advisor with stat ratios, gain estimates, membership alerts and war stacking protection.
// @match        https://www.torn.com/gym.php*
// @match        https://www.torn.com/loader.php?sid=gym*
// @connect      api.torn.com
// @grant        GM_xmlhttpRequest
// @run-at       document-idle
// ==/UserScript==
 
(() => {
  'use strict';
 
  // BEGIN GENERATED SHARED GYM RUNTIME
  function createGymRuntime() {
    const factories = {
      './shared-gym-context': (module, require) => {
        'use strict';

        const KEY_URL = 'https://www.torn.com/preferences.php#tab=api?step=addNewKey&user=perks&title=gym-advisor';
        const integer = value => Number.isSafeInteger(value) && value >= 0;
        const accountId = value => integer(value) && value > 0;

        function readSelfAccount(document) {
          const ids = selector => [...document.querySelectorAll(selector)].map(link => {
            try { const url = new URL(link.href, 'https://www.torn.com');
              if (url.protocol !== 'https:' || !['www.torn.com', 'torn.com'].includes(url.hostname) || url.pathname !== '/profiles.php') return null;
              const id = url.searchParams.get('XID');
              return /^[1-9]\d*$/.test(id || '') && accountId(Number(id)) ? Number(id) : null;
            } catch (_) { return null; }
          }).filter(Boolean);
          const header = new Set(ids('#header-root a[href*="profiles.php"]'));
          const sidebar = new Set(ids('#sidebarroot [class*="menuValue__"] a[href*="profiles.php"], #sidebarroot a[class*="menuValue__"][href*="profiles.php"]'));
          const matches = [...sidebar].filter(id => header.has(id));
          return matches.length === 1 ? matches[0] : null;
        }
        function nativeGymIds(button) {
          const ids = new Set();
          for (const icon of button.querySelectorAll('[class*="gym-"]')) for (const token of (icon.className?.toString() || '').split(/\s+/)) {
            const match = token.match(/^gym-(\d+)(?:___[\w-]+)?$/);
            if (match) ids.add(Number(match[1]));
          }
          return ids;
        }
        function resolveNativeGym(root, catalogue, text, fallback = null) {
          const name = text.match(/\bWelcome to\s+([^!\n]{2,60})!/i)?.[1]?.trim().toLowerCase();
          const named = catalogue.get(name) || fallback;
          const buttons = [...(root?.querySelectorAll?.('button[class*="gymButton___"]') ?? [])];
          const active = buttons.filter(button => [...button.classList].some(token => /^active___[\w-]+$/.test(token)));
          if (!active.length) return buttons.length ? null : named || null;
          if (active.length !== 1) return null;
          const modifiers = [...active[0].classList].filter(token => /^[a-zA-Z][\w-]*___[\w-]+$/.test(token) &&
            !/^(?:gymButton___|tt-|tga-)/i.test(token));
          const ids = nativeGymIds(active[0]);
          if (modifiers.length !== 1 || ids.size !== 1) return null;
          const id = [...ids][0], gym = [...catalogue.values()].find(item => item.id === id);
          return gym && (!named || named.id === id) ? gym : null;
        }

        module.exports = { readSelfAccount, nativeGymIds, resolveNativeGym, KEY_URL };
      },
      './diagnostics': (module, require) => {
        'use strict';

        // Contracts intentionally contain no free-form messages, URLs, headers or API bodies.
        const number = 'number', bool = 'boolean';
        const enumOf = (...values) => values;
        const numbers = { strength: number, speed: number, defense: number, dexterity: number };
        const gymNames = enumOf('Premier Fitness', 'Average Joes', "Woody's Workout", 'Beach Bods', 'Silver Gym',
          'Pour Femme', 'Davies Den', 'Global Gym', 'Knuckle Heads', 'Pioneer Fitness', 'Anabolic Anomalies',
          'Core', 'Racing Fitness', 'Complete Cardio', 'Legs, Bums and Tums', 'Deep Burn', 'Apollo Gym',
          'Gun Shop', 'Force Training', "Cha Cha's", 'Atlas', 'Last Round', 'The Edge', "George's", 'Balboas Gym',
          'Frontline Fitness', 'Gym 3000', 'Mr. Isoyamas', 'Total Rebound', 'Elites', 'The Sports Science Lab',
          'Fight Club', 'Jail Gym');
        const gym = { id: number, name: gymNames, energy: number, available: bool, dots: numbers };
        const action = { stat: enumOf('strength', 'speed', 'defense', 'dexterity'), gym, count: number, cost: number };
        const contracts = {
          environment: { version: 'version', platform: enumOf('web', 'pda'), mode: enumOf('normal') },
          settings: { mode: enumOf('normal'), enabled: bool, manualOverride: bool, warStacking: bool, sessionEnergy: number, targets: numbers },
          state: { stats: numbers, happiness: number, happinessEstimated: bool, energy: number, gym },
          normal_input: { stats: numbers, happiness: number, happinessEstimated: bool, energy: number, targets: numbers, perks: numbers, gyms: { strength: gym, speed: gym, defense: gym, dexterity: gym } },
          decision: { status: 'code', phase: 'code', action, estimatedGain: number, observedGain: number },
          training: { stage: enumOf('authorization', 'dispatch', 'outcome', 'settlement'), status: 'code', reason: 'code', source: enumOf('previously-observed', 'native'), action,
            estimatedGain: number, observedGain: number, reportedGain: 'decimal', energyBefore: number, energyAfter: number, valuesBefore: numbers, valuesAfter: numbers, happinessBefore: number, happinessAfter: number },
          lifecycle: { status: 'code', reason: 'code', previousCorrelationId: number },
          api: { selection: enumOf('key', 'perks'), durationMs: number,
            cache: enumOf('hit', 'miss', 'stale', 'none'), status: enumOf('success', 'failure'),
            error: enumOf('network', 'timeout', 'abort', 'http', 'api', 'invalid', 'unknown'), httpStatus: number, apiCode: number },
          onboarding: { status: enumOf('unverified', 'validating', 'compatible', 'insufficient', 'invalid', 'temporary', 'obsolete'), mode: enumOf('normal'), replacement: bool }
        };

        function copy(value, schema) {
          if (value == null) return undefined;
          if (schema === number) return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
          if (schema === bool) return typeof value === 'boolean' ? value : undefined;
          if (schema === 'decimal') return typeof value === 'string' && /^\d{1,20}(?:\.\d{1,20})?$/.test(value) ? value : undefined;
          if (schema === 'version') return typeof value === 'string' && /^\d{1,5}(?:\.\d{1,5}){0,2}(?:-[a-zA-Z0-9.]{1,30})?$/.test(value) ? value : undefined;
          // Codes are controlled vocabulary, never arbitrary caller-supplied error text.
          if (schema === 'code') return typeof value === 'string' && /^(candidate|unavailable|unknown|unknown-observation|limit|supported|unresolved|success|failure|blocked|allowed|pending|invalidated|acquired|recoverable|unrecoverable|estimated|obsolete|expired|confirmed|rejected|consumed|started|manual|active|suspended|resumed|disabled|enabled|reset|identity|membership|snapshot|training|permission|stale|cache-hit|cache-miss|accepted|missing-live-state|fresh|retained|outcome|native|untrusted|authorization|unavailable-control|mode-change|user|limit-exhausted|normal|war-stacking|advisor-restriction)$/.test(value) ? value : undefined;
          if (Array.isArray(schema)) {
            if (typeof schema[0] === 'string') return schema.includes(value) ? value : undefined;
            if (!Array.isArray(value) || value.length > 100) return undefined;
            return value.map(item => copy(item, schema[0])).filter(item => item !== undefined);
          }
          if (typeof value !== 'object' || Array.isArray(value)) return undefined;
          const result = {};
          for (const key of Object.keys(schema)) {
            const item = copy(value[key], schema[key]);
            if (item !== undefined) result[key] = item;
          }
          return result;
        }


        // Persistence revalidates both new and restored data against the same contracts.
        function sanitizeDiagnosticEvent(event) {
          if (!event || !Object.hasOwn(contracts, event.type) || !Number.isFinite(event.timestamp) || event.timestamp < 0) return null;
          const data = copy(event.data, contracts[event.type]);
          if (!data) return null;
          const output = { timestamp: event.timestamp, type: event.type, data };
          if (Number.isSafeInteger(event.correlationId) && event.correlationId >= 0) output.correlationId = event.correlationId;
          return output;
        }

        // Bytes are conservatively charged as UTF-16 JSON text, plus fixed event overhead.
        const MAX_EVENTS = 500, MAX_BYTES = 512 * 1024, EVENT_OVERHEAD = 128;
        function createDiagnostics({ now = Date.now, onRecorded } = {}) {
          let enabled = false, events = [], bytes = 0, sequence = 0, correlation = 0, evicted = 0, rejected = 0, onChange;
          function changed() { try { onChange?.(); } catch (_) { /* Diagnostics must not disrupt gameplay. */ } }
          function record(type, payload, correlationId) {
            if (!enabled) return false;
            if (!Object.hasOwn(contracts, type)) return false;
            const data = copy(payload, contracts[type]);
            if (data === undefined) return false;
            const event = { sequence: ++sequence, timestamp: now(), type, data };
            // Correlation IDs are numeric and caller-assigned, never account identifiers.
            if (Number.isSafeInteger(correlationId) && correlationId >= 0) event.correlationId = correlationId;
            const serialized = JSON.stringify(event);
            const size = serialized.length * 2 + EVENT_OVERHEAD;
            if (size > MAX_BYTES) { rejected++; changed(); return false; }
            while (events.length >= MAX_EVENTS || bytes + size > MAX_BYTES) {
              bytes -= events.shift().size;
              evicted++;
            }
            events.push({ event, size });
            bytes += size;
            if (typeof onRecorded === 'function') {
              try { onRecorded(JSON.parse(serialized)); } catch (_) { /* Diagnostics must not disrupt gameplay. */ }
            }
            changed();
            return true;
          }
          return {
            enable() { enabled = true; },
            disable() { enabled = false; },
            isEnabled() { return enabled; },
            status() { return { count: events.length, evicted, rejected }; },
            onChange(callback) { onChange = callback; },
            nextCorrelationId() { return enabled ? ++correlation : undefined; },
            record,
            clear() { events = []; bytes = 0; sequence = 0; evicted = 0; rejected = 0; changed(); },
            exportJSON() { return JSON.stringify({ schemaVersion: 1, retention: { maxEvents: MAX_EVENTS,
              maxBytes: MAX_BYTES, chargedBytes: bytes, evicted, rejected }, events: events.map(entry => entry.event) }); }
          };
        }
        module.exports = { createDiagnostics, sanitizeDiagnosticEvent, MAX_EVENTS, MAX_BYTES };
      },
      './diagnostic-store': (module, require) => {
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
      },
      './diagnostic-persistence': (module, require) => {
        'use strict';

        const { createDiagnostics, MAX_EVENTS, MAX_BYTES } = require('./diagnostics');
        const { sessionId, MAX_BATCH } = require('./diagnostic-store');

        // The pending limit includes the batch currently being written. Committed history
        // remains exclusively in the adapter; the recorder only holds this session.
        async function createDiagnosticPersistence({ adapter, account, crypto = globalThis.crypto,
          schedule = setTimeout, cancel = clearTimeout, delay = 250, now = Date.now, channel = null, abortSignal = null, onReconciled, onStatusChange } = {}) {
          if (!Number.isSafeInteger(account) || account <= 0) throw Error('Verified account required');
          if (!adapter || typeof adapter.load !== 'function' || typeof adapter.append !== 'function') throw Error('Storage adapter required');
          if (!Number.isFinite(delay) || delay < 0 || delay > 1000) throw Error('Invalid write delay');

          let metadata = null, id, state = 'initializing', timer = null, inFlight = null;
          let preferenceChain = Promise.resolve(), preferenceRequests = 0, preferenceSequence = 0, clearing = 0;
          let eventTicket = 0, exporting = false, resumeAfterClear = false;
          let disposed = false, disposal = null, staleQueued = false, signalSequence = 0, reconciling = 0;
          let generationVerified = false;
          let pending = [], pendingBytes = 0, writingCount = 0, writingBytes = 0, dropped = 0;
          function statusChanged() { if (!disposed) try { onStatusChange?.(); } catch (_) { /* Diagnostics must not disrupt gameplay. */ } }
          function stopTimer() {
            if (timer !== null) { cancel(timer); timer = null; }
          }
          function scheduleWrite() {
            if (disposed || state !== 'ready' || timer !== null || inFlight || preferenceRequests || !pending.length) return;
            try { timer = schedule(() => { timer = null; void flush(); }, delay); }
            catch (_) { state = 'failed'; }
          }
          function add(event) {
            if (state !== 'ready') return;
            const size = JSON.stringify(event).length * 2 + 128;
            pending.push({ event, size, ticket: ++eventTicket }); pendingBytes += size;
            while (pending.length && (pending.length + writingCount > MAX_EVENTS || pendingBytes + writingBytes > MAX_BYTES)) {
              pendingBytes -= pending.shift().size; dropped++;
            }
            scheduleWrite();
          }
          const recorder = createDiagnostics({ now, onRecorded: add });
          const enableRecorder = recorder.enable;
          recorder.enable = () => { if (!disposed) enableRecorder(); };

          function flushThrough(boundary = Infinity) {
            if (inFlight) return inFlight;
            if (state !== 'ready' || !pending.length || pending[0].ticket > boundary) return Promise.resolve(false);
            stopTimer();
            let count = 0;
            while (count < pending.length && count < MAX_BATCH && pending[count].ticket <= boundary) count++;
            const batch = pending.splice(0, count);
            writingCount = batch.length;
            writingBytes = batch.reduce((sum, item) => sum + item.size, 0);
            pendingBytes -= writingBytes;
            inFlight = Promise.resolve().then(() => adapter.append(account, {
              generation: metadata.generation, preferenceRevision: metadata.preferenceRevision,
              sessionId: id, events: batch.map(item => item.event)
            })).then(result => {
              if (result.status === 'stale') {
                pending = []; pendingBytes = 0; state = 'stale'; recorder.disable(); recorder.clear();
                queueReconciliation();
                return false;
              }
              if (result.status !== 'appended') throw Error('Invalid append result');
              metadata = { ...result.metadata };
              return true;
            }).catch(() => {
              // Do not retry an uncertain transaction automatically: it may have committed.
              state = 'failed';
              return false;
            }).finally(() => {
              writingCount = writingBytes = 0; inFlight = null;
              scheduleWrite();
              statusChanged();
            });
            return inFlight;
          }
          function flush() { return disposed ? Promise.resolve(false) : exporting ? (inFlight || Promise.resolve(false)) : flushThrough(); }
          function setEnabled(enabled) {
            if (typeof enabled !== 'boolean') return Promise.reject(Error('Invalid recording preference'));
            if (disposed) return Promise.resolve(false);
            const sequence = ++preferenceSequence;
            preferenceRequests++;
            if (!enabled) { recorder.disable(); stopTimer(); }
            const operation = preferenceChain.then(async () => {
              if (disposed || state !== 'ready') return false;
              if (!enabled) {
                if (inFlight && !(await inFlight)) return false;
                while (pending.length && state === 'ready') {
                  if (!(await flush())) return false;
                }
              }
              if (disposed || state !== 'ready') return false;
              try {
                const updated = await adapter.setEnabled(account, enabled);
                metadata = { ...updated };
                signal();
                if (enabled && sequence === preferenceSequence && !clearing && !reconciling && !disposed) recorder.enable();
                return true;
              } catch (_) {
                recorder.disable(); state = 'failed';
                return false;
              }
            }).finally(() => { preferenceRequests--; resumeRecording(); scheduleWrite(); });
            preferenceChain = operation;
            return operation;
          }
          function clear() {
            if (disposed) return Promise.resolve(false);
            // Capture is paused from invocation through completion. Calls to record during
            // this interval return false; no event can cross the generation boundary.
            clearing++; preferenceRequests++;
            recorder.disable(); stopTimer();
            const operation = preferenceChain.then(async () => {
              if (disposed) return false;
              pending = []; pendingBytes = 0;
              if (state !== 'ready' && state !== 'failed') return false;
              if (inFlight && !(await inFlight) && state !== 'failed') return false;
              if (disposed) return false;
              try {
                const observedSignal = signalSequence;
                metadata = { ...await adapter.clear(account) };
                generationVerified = observedSignal === signalSequence;
                if (id) state = 'ready';
                recorder.clear(); dropped = 0;
                signal();
                resumeAfterClear = true;
                return true;
              } catch (_) {
                state = 'failed';
                return false;
              }
            }).finally(() => {
              clearing--; preferenceRequests--;
              resumeRecording();
              scheduleWrite();
            });
            preferenceChain = operation;
            return operation;
          }
          function resumeRecording() {
            if (disposed || clearing || preferenceRequests || !resumeAfterClear) return;
            if ((state === 'ready' || (state === 'failed' && generationVerified)) && metadata?.enabled) recorder.enable();
            resumeAfterClear = false;
          }
          function exportJSON() {
            if (disposed) return Promise.resolve(null);
            preferenceRequests++; stopTimer();
            const operation = preferenceChain.then(async () => {
              if (disposed) return null;
              exporting = true;
              // The boundary is established when this serialized operation starts. Later
              // local events stay queued until the authoritative load has completed.
              const boundary = eventTicket;
              const observedSignal = signalSequence;
              const fallback = JSON.parse(recorder.exportJSON());
              if (id) for (const event of fallback.events) event.sessionId = id;
              function incomplete(reason) {
                if (reason === 'stale' || !generationVerified || observedSignal !== signalSequence) {
                  fallback.events = [];
                  fallback.retention.chargedBytes = 0;
                  fallback.retention.evicted = 0;
                  fallback.retention.rejected = 0;
                }
                return JSON.stringify({ ...fallback, persistence: { complete: false, reason } });
              }
              if (state !== 'ready') return incomplete(state);
              if (inFlight && !(await inFlight)) return incomplete(state);
              while (pending.length && pending[0].ticket <= boundary) {
                if (!(await flushThrough(boundary))) return incomplete(state);
              }
              try {
                const loaded = await adapter.load(account);
                if (observedSignal !== signalSequence) return incomplete('stale');
                if (loaded.metadata.generation !== metadata.generation ||
                    loaded.metadata.preferenceRevision !== metadata.preferenceRevision ||
                    loaded.metadata.enabled !== metadata.enabled) {
                  state = 'stale'; pending = []; pendingBytes = 0;
                  recorder.disable(); recorder.clear(); queueReconciliation();
                  return incomplete('stale');
                }
                if (loaded.corrupt) return incomplete('corrupt');
                metadata = { ...loaded.metadata };
                return JSON.stringify({ schemaVersion: 1, retention: { maxEvents: MAX_EVENTS, maxBytes: MAX_BYTES,
                  chargedBytes: metadata.chargedBytes, evicted: metadata.evicted, rejected: metadata.rejected },
                events: loaded.events, persistence: dropped ? { complete: false, reason: 'buffer-overflow', dropped } : { complete: true } });
              } catch (_) {
                state = 'failed';
                return incomplete('failed');
              }
            }).then(result => disposed ? null : result)
              .finally(() => { exporting = false; preferenceRequests--; resumeRecording(); scheduleWrite(); });
            preferenceChain = operation;
            return operation;
          }
          function signal() { try { if (!disposed) channel?.postMessage({ account }); } catch (_) { /* Optional transport. */ } }
          function queueReconciliation() {
            if (staleQueued || disposed) return;
            staleQueued = true;
            Promise.resolve().then(() => { staleQueued = false; if (!disposed) void reconcile(); });
          }
          function reconcile() {
            if (disposed) return Promise.resolve(false);
            preferenceRequests++; reconciling++; recorder.disable(); stopTimer();
            const operation = preferenceChain.then(async () => {
              if (disposed || (state !== 'ready' && state !== 'stale' && state !== 'failed')) return false;
              if (inFlight) await inFlight;
              if (disposed || (state !== 'ready' && state !== 'stale' && state !== 'failed')) return false;
              try {
                const observedSignal = signalSequence, failed = state === 'failed';
                const loaded = await adapter.load(account), next = loaded.metadata;
                if (disposed) return false;
                if (observedSignal !== signalSequence) return false;
                if (metadata && (next.generation < metadata.generation || next.preferenceRevision < metadata.preferenceRevision)) {
                  if (state === 'ready' && generationVerified) resumeAfterClear = true;
                  return false;
                }
                const generationChanged = metadata && next.generation > metadata.generation;
                const preferenceChanged = metadata && next.preferenceRevision > metadata.preferenceRevision;
                if (generationChanged || preferenceChanged || state === 'stale' || failed) {
                  pending = []; pendingBytes = 0;
                }
                if (generationChanged) { recorder.clear(); dropped = 0; }
                metadata = { ...next }; generationVerified = true;
                if (!failed) state = 'ready';
                resumeAfterClear = true;
                return true;
              } catch (_) { state = 'failed'; generationVerified = false; pending = []; pendingBytes = 0; return false; }
            }).finally(() => {
              preferenceRequests--; reconciling--; resumeRecording(); scheduleWrite();
              if (!disposed) try { onReconciled?.(); } catch (_) { /* Diagnostics must not disrupt gameplay. */ }
              statusChanged();
            });
            preferenceChain = operation;
            return operation;
          }
          const onMessage = event => { if (!disposed && event?.data?.account === account) {
            signalSequence++; generationVerified = false; statusChanged();
            if (state !== 'initializing') void reconcile();
          } };
          const onAbort = () => { void dispose(); };
          function dispose() {
            if (disposal) return disposal;
            disposed = true; stopTimer(); recorder.disable(); recorder.onChange(null); recorder.clear();
            try { channel?.removeEventListener('message', onMessage); } catch (_) { /* Optional transport. */ }
            abortSignal?.removeEventListener('abort', onAbort);
            disposal = preferenceChain.then(async () => {
              if (inFlight && !(await inFlight)) return false;
              while (state === 'ready' && pending.length) if (!(await flushThrough())) return false;
              return state === 'ready' || state === 'initializing';
            });
            return disposal;
          }
          if (abortSignal?.aborted) void dispose();
          else abortSignal?.addEventListener('abort', onAbort, { once: true });
          if (!disposed) {
            try {
              try { channel?.addEventListener('message', onMessage); } catch (_) { /* Optional transport. */ }
              id = sessionId(crypto);
              let loaded, observedSignal;
              do {
                observedSignal = signalSequence;
                loaded = await adapter.load(account);
              } while (!disposed && observedSignal !== signalSequence);
              if (!disposed) {
                metadata = { ...loaded.metadata }; generationVerified = true; state = 'ready';
                if (metadata.enabled) recorder.enable();
              }
            } catch (_) {
              if (!disposed) state = 'failed';
            }
          }
          return { recorder, flush, setEnabled, clear, exportJSON, reconcile, dispose, status: () => ({ state, generationVerified, metadata: metadata && { ...metadata },
            pending: pending.length, pendingBytes, writing: writingCount, writingBytes, dropped, ...(disposed ? { state: 'disposed', generationVerified: false, metadata: null, pending: 0, pendingBytes: 0, writing: 0, writingBytes: 0, dropped: 0 } : {}) }) };
        }
        module.exports = { createDiagnosticPersistence };
      },
      './training-settlement': (module, require) => {
        'use strict';

        const STATS = new Set(['strength', 'speed', 'defense', 'dexterity']);
        const positive = value => Number.isSafeInteger(value) && value > 0;
        const instant = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
        const digits = value => typeof value === 'string' && /^(?:0|[1-9]\d{0,19})$/.test(value);
        const gain = value => typeof value === 'string' && /^(?:0|[1-9]\d{0,19})(?:\.\d{1,20})?$/.test(value);
        const marker = value => typeof value === 'string' && value.length > 0 && value.length <= 64;

        // One caller-owned action at a time; all times use the same monotonic clock.
        // External evidence must already be attributed and validated by its producer.
        function createTrainingSettlement({ timeoutMs = 30000 } = {}) {
          if (!positive(timeoutMs)) throw Error('Invalid settlement timeout');
          let action = null, lastId = 0;
          const snapshot = () => action ? { ...action } : { status: 'idle' };
          function matches(e) {
            return action && e && e.actionId === action.actionId && e.account === action.account;
          }
          function active() {
            return action && action.status !== 'unresolved';
          }
          function unresolved(reason) { action.status = 'unresolved'; action.reason = reason; }
          function expired(at) {
            if (at < action.startedAt + timeoutMs) return false;
            unresolved('timeout'); return true;
          }
          function begin(input) {
            if (action && input && positive(input.actionId) &&
                input.actionId > lastId && input.account === action.account) {
              lastId = input.actionId;
              if (active() || action.reason === 'timeout') unresolved('overlapping-action');
              return false;
            }
            if (!input || !positive(input.actionId) || input.actionId <= lastId || !positive(input.account) ||
                !positive(input.gym) || !STATS.has(input.stat) || !positive(input.count) ||
                !positive(input.energyUsed) || !digits(input.beforeInteger) || !instant(input.startedAt) ||
                !instant(input.startedAt + timeoutMs) ||
                (input.baselineResultId != null && !marker(input.baselineResultId))) return false;
            if (action) return false;
            lastId = input.actionId;
            action = { status: 'awaiting-execution', actionId: input.actionId, account: input.account,
              gym: input.gym, stat: input.stat, count: input.count, energyUsed: input.energyUsed,
              beforeInteger: input.beforeInteger, startedAt: input.startedAt,
              baselineResultId: input.baselineResultId ?? null, reportedGain: null, reason: null };
            return true;
          }
          function execution(e) {
            if ((!active() && action?.reason !== 'timeout') || !matches(e) || e.fresh !== true ||
                !instant(e.at) || e.at < action.startedAt || !marker(e.resultId) ||
                e.resultId === action.baselineResultId || !gain(e.reportedGain)) return false;
            if (action.executionAt !== undefined && e.at < action.executionAt) return false;
            if (active()) expired(e.at);
            if (e.stat !== action.stat || e.gym !== action.gym || e.count !== action.count || e.energyUsed !== action.energyUsed) {
              unresolved('execution-conflict'); return false;
            }
            if (!active()) {
              if (action.reportedGain !== null && (e.resultId !== action.resultId || e.reportedGain !== action.reportedGain)) {
                unresolved('execution-conflict');
              }
              return false;
            }
            if (action.status !== 'awaiting-execution') {
              if (action.reportedGain === null) {
                action.reportedGain = e.reportedGain; action.resultId = e.resultId;
                return true;
              }
              if (e.resultId !== action.resultId || e.reportedGain !== action.reportedGain) unresolved('execution-conflict');
              return false;
            }
            action.reportedGain = e.reportedGain;
            action.resultId = e.resultId;
            action.executionAt = e.at;
            action.status = 'execution-observed';
            return true;
          }
          function checkTimeout(at) {
            if (!active() || !instant(at) || at < action.startedAt) return false;
            return expired(at);
          }
          function accountChanged(account) {
            if (!action || account === action.account) return false;
            if (!active() && action.reason !== 'timeout') return false;
            unresolved('account-changed'); return true;
          }
          return { begin, execution, checkTimeout, accountChanged, status: snapshot };
        }
        module.exports = { createTrainingSettlement };
      },
      './native-training-result': (module, require) => {
        'use strict';

        const STATS = new Set(['strength', 'speed', 'defense', 'dexterity']);
        const hasPrefix = (node, prefix) => node?.nodeType === 1 &&
          [...node.classList].some(token => token.startsWith(prefix));
        // Compare decimal values exactly, without changing the reported precision.
        const comparableGain = gain => {
          const [whole, fraction = ''] = gain.split('.');
          return whole + '.' + fraction.replace(/0+$/, '');
        };
        const sameResult = (left, right) => left?.status === 'present' && right?.status === 'present' &&
          left.stat === right.stat && comparableGain(left.reportedGain) === comparableGain(right.reportedGain);

        // Match the observed hierarchy, not just a generic alert or a generated suffix.
        function nativeResult(root) {
          if (!root?.querySelectorAll || root.isConnected === false) return { status: 'unavailable' };
          const found = [...root.querySelectorAll('p[role="alert"]')].filter(node => {
            const container = node.parentElement, wrapper = container?.parentElement;
            const message = wrapper?.parentElement, content = message?.parentElement;
            return hasPrefix(node, 'gained___') && container?.tagName === 'DIV' &&
              wrapper?.tagName === 'DIV' && hasPrefix(wrapper, 'messageWrapper___') &&
              message?.tagName === 'DIV' && hasPrefix(message, 'message___') &&
              hasPrefix(message, 'success___') && hasPrefix(message, 'default___') &&
              content?.tagName === 'DIV' && hasPrefix(content, 'gymContent___') && root.contains(content);
          });
          if (found.length > 1) return { status: 'ambiguous' };
          if (!found.length) return { status: 'absent' };
          const element = found[0];
          const text = (element.textContent || '').trim();
          const match = /^You gained ((?:0|[1-9]\d{0,19}|[1-9]\d{0,2}(?:,\d{3}){1,6})(?:\.\d{1,20})?) (strength|speed|defense|dexterity)$/i.exec(text);
          if (!match) return { status: 'invalid', element, text: text.slice(0, 120) };
          const gain = match[1].replace(/,/g, '');
          if (gain.split('.')[0].length > 20) return { status: 'invalid', element, text: text.slice(0, 120) };
          return { status: 'present', element, text, stat: match[2].toLowerCase(), reportedGain: gain };
        }

        // The caller drains its observer before capture, then passes only subsequent
        // mutation records. This component does not install an observer or infer action attribution.
        function captureNativeResult(root, expectedStat) {
          const baseline = nativeResult(root);
          const seen = new WeakSet();
          let delivered = null, contradiction = null, ambiguous = false;
          return {
            evaluate(records) {
              if (!STATS.has(expectedStat) || !Array.isArray(records)) return { status: 'invalid' };
              if (contradiction) return { ...contradiction };
              const current = nativeResult(root);
              if (ambiguous || baseline.status === 'ambiguous' || baseline.status === 'unavailable' || current.status === 'ambiguous' || current.status === 'unavailable') {
                ambiguous = true;
                return { status: 'ambiguous' };
              }
              let changed = false;
              for (const record of records) {
                if (!record || typeof record !== 'object' || seen.has(record)) continue;
                seen.add(record);
                if (!current.element) continue;
                if (record.type === 'characterData' && current.element.contains(record.target)) changed = true;
                if (record.type === 'childList' && (current.element.contains(record.target) ||
                    [...(record.addedNodes || [])].some(node => node === current.element || node.contains?.(current.element)))) changed = true;
              }
              if (!changed) return { status: 'stale' };
              if (current.status !== 'present') return { status: 'invalid' };
              if (delivered) {
                if (sameResult(delivered, current)) return { status: 'stale' };
                contradiction = { status: 'contradictory', stat: current.stat, reportedGain: current.reportedGain };
                return { ...contradiction };
              }
              if (current.stat !== expectedStat || sameResult(baseline, current)) {
                ambiguous = true;
                return { status: 'ambiguous' };
              }
              delivered = current;
              return { status: 'fresh', stat: current.stat, reportedGain: current.reportedGain };
            }
          };
        }

        module.exports = { nativeResult, captureNativeResult };
      }
    };
    const cache = Object.create(null);
    function load(name) {
      if (cache[name]) return cache[name].exports;
      if (!Object.hasOwn(factories, name)) throw Error('Unknown shared module');
      const module = { exports: {} };
      cache[name] = module;
      factories[name](module, load);
      return module.exports;
    }
    return { ...load('./shared-gym-context'), ...load('./diagnostics'), ...load('./diagnostic-store'), ...load('./diagnostic-persistence'), ...load('./training-settlement'), ...load('./native-training-result') };
  }
  // END GENERATED SHARED GYM RUNTIME

  const ALL_STATS = ['strength', 'defense', 'speed', 'dexterity'];
  const DEFAULT_TARGET = { strength: 30, defense: 0, speed: 30, dexterity: 40 };
  const TARGET_KEY = 'likidy-gym-targets-v1';
  const ADVISOR_UNLOCK_KEY = 'likidy-gym-allow-any-training-v1';
  const WAR_STACKING_KEY = 'likidy-gym-war-stacking-v1';
  const PANEL_ID = 'torn-ratio-advisor';
  const API_KEY_KEY = 'likidy-gym-advisor-api-key-v1';
  const PDA_KEY = '###PDA-APIKEY###';
  const PERK_REFRESH_MS = 15 * 60 * 1000;
  const ZERO_PERKS = Object.freeze({ strength: 1, defense: 1, speed: 1, dexterity: 1 });
  const COLORS = { strength: '#74a1e1', defense: '#65bf88', speed: '#edbd63', dexterity: '#65bf88' };
  const ABBR = { strength: 'STR', defense: 'DEF', speed: 'SPD', dexterity: 'DEX' };
 
  // Torn gym dots, ordered as STR, SPD, DEF, DEX. Zero means unavailable.
  const GYMS = [
    ['Premier Fitness', 5, 2, 2, 2, 2],
    ['Average Joes', 5, 2.4, 2.4, 2.8, 2.4],
    ["Woody's Workout", 5, 2.8, 3.2, 3, 2.8],
    ['Beach Bods', 5, 3.2, 3.2, 3.2, 0],
    ['Silver Gym', 5, 3.4, 3.6, 3.4, 3.2],
    ['Pour Femme', 5, 3.4, 3.6, 3.6, 3.8],
    ['Davies Den', 5, 3.7, 0, 3.7, 3.7],
    ['Global Gym', 5, 4, 4, 4, 4],
    ['Knuckle Heads', 10, 4.8, 4.4, 4, 4.2],
    ['Pioneer Fitness', 10, 4.4, 4.6, 4.8, 4.4],
    ['Anabolic Anomalies', 10, 5, 4.6, 5.2, 4.6],
    ['Core', 10, 5, 5.2, 5, 5],
    ['Racing Fitness', 10, 5, 5.4, 4.8, 5.2],
    ['Complete Cardio', 10, 5.5, 5.8, 5.5, 5.2],
    ['Legs, Bums and Tums', 10, 0, 5.6, 5.6, 5.8],
    ['Deep Burn', 10, 6, 6, 6, 6],
    ['Apollo Gym', 10, 6, 6.2, 6.4, 6.2],
    ['Gun Shop', 10, 6.6, 6.4, 6.2, 6.2],
    ['Force Training', 10, 6.4, 6.6, 6.4, 6.8],
    ["Cha Cha's", 10, 6.4, 6.4, 6.8, 7],
    ['Atlas', 10, 7, 6.4, 6.4, 6.6],
    ['Last Round', 10, 6.8, 6.6, 7, 6.6],
    ['The Edge', 10, 6.8, 7, 7, 6.8],
    ["George's", 10, 7.3, 7.3, 7.3, 7.3],
    ['Balboas Gym', 25, 0, 0, 7.5, 7.5],
    ['Frontline Fitness', 25, 7.5, 7.5, 0, 0],
    ['Gym 3000', 50, 8, 0, 0, 0],
    ['Mr. Isoyamas', 50, 0, 0, 8, 0],
    ['Total Rebound', 50, 0, 8, 0, 0],
    ['Elites', 50, 0, 0, 0, 8],
    ['The Sports Science Lab', 25, 9, 9, 9, 9],
    ['Fight Club', 10, 10, 10, 10, 10],
    ['Jail Gym', 5, 3.4, 3.4, 4.6, 0]
  ];
  const GYM_BY_NAME = new Map(GYMS.map(([name, energy, strength, speed, defense, dexterity], i) => [
    name.toLowerCase(), { id: i + 1, name, energy, dots: { strength, speed, defense, dexterity } }
  ]));
  const GYM_BY_ID = new Map(Array.from(GYM_BY_NAME.values()).map(gym => [gym.id, gym]));
  const gymIdentityRuntime = createGymRuntime();
  GYM_BY_NAME.set('the elites', GYM_BY_NAME.get('elites'));
  GYM_BY_NAME.set("woody's workout club", GYM_BY_NAME.get("woody's workout"));
  GYM_BY_NAME.set("balboa's gym", GYM_BY_NAME.get('balboas gym'));
  GYM_BY_NAME.set('crims gym', GYM_BY_NAME.get('jail gym'));
 
  function validTarget(target) {
    if (!target || typeof target !== 'object') return false;
    const values = ALL_STATS.map(k => target[k]);
    return values.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100) &&
      values.some(n => n > 0) && Math.abs(values.reduce((a, b) => a + b, 0) - 100) < 1e-7;
  }
 
  function loadTarget() {
    try {
      const saved = JSON.parse(localStorage.getItem(TARGET_KEY));
      if (validTarget(saved)) return Object.fromEntries(ALL_STATS.map(k => [k, saved[k]]));
    } catch (_) { /* First installation. */ }
    return { ...DEFAULT_TARGET };
  }
  let target = loadTarget();
  let allowAnyTraining = false;
  try { allowAnyTraining = localStorage.getItem(ADVISOR_UNLOCK_KEY) === 'true'; } catch (_) {}
  let warStacking = false;
  try { warStacking = localStorage.getItem(WAR_STACKING_KEY) === 'true'; } catch (_) {}
  const selected = () => ALL_STATS.filter(k => target[k] > 0);
 
  function parseNumber(text) {
    if (typeof text !== 'string') return null;
    const cleaned = text.trim().replace(/,/g, '');
    return /^\d+(?:\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
  }
 
  function proportions(stats, keys = selected()) {
    const total = keys.reduce((sum, key) => sum + stats[key], 0);
    return Object.fromEntries(keys.map(key => [key, total ? stats[key] / total : 0]));
  }
 
  // Vladar's Training Formula V2.0; post-50m scaling is a provisional
  // community interpretation pending confirmation against the revised spreadsheet.
  const GAIN_CONSTANTS = {
    strength: [1600, 1700], speed: [1600, 2000],
    defense: [2100, -600], dexterity: [1800, 1500]
  };
  function estimatedGain(stat, happy, dots, energy, key) {
    const [a, b] = GAIN_CONSTANTS[key];
    const scaled = stat > 50e6 ? 50e6 + (stat - 50e6) / (8.77635 * Math.log10(stat)) : stat;
    const roundedLog = Math.round(Math.log(1 + happy / 250) * 10000) / 10000;
    const multiplier = Math.round((1 + 0.07 * roundedLog) * 10000) / 10000;
    return Math.max(0, (scaled * multiplier + 8 * happy ** 1.05 +
      (1 - (happy / 99999) ** 2) * a + b) * dots * energy / 200000);
  }

  function expectedHappyLoss(energy) {
    return [4, 5, 6].reduce((sum, n) => sum + Math.round(energy * n / 10), 0) / 3;
  }

  // Perks in API v2 are nested under { perks: { faction: [...], ... } }.
  // A perk applies multiplicatively, and can be specific to a battle stat.
  function parseGymPerks(payload) {
    const entries = payload?.perks;
    if (!entries || typeof entries !== 'object' ||
        !Object.values(entries).some(Array.isArray)) {
      throw new Error('Unexpected user/perks response format');
    }
    const factors = { ...ZERO_PERKS };
    const recognized = [];
    const unknown = [];
    const statWords = {
      strength: /\bstrength\b/i,
      defense: /\bdefen[cs]e\b/i,
      speed: /\bspeed\b/i,
      dexterity: /\bdexterity\b/i
    };
    for (const [source, items] of Object.entries(entries)) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (typeof item !== 'string') continue;
        if (!/\bgym\s+(?:gains?|training\s+gains?)\b|\btraining\s+gains?\b/i.test(item)) continue;
        const matches = [...item.matchAll(/([+-]?\d+(?:\.\d+)?)\s*%/g)];
        if (matches.length !== 1) {
          unknown.push(`${source}: ${item}`);
          continue;
        }
        let percent = Number(matches[0][1]);
        if (/\b(?:decreas|reduc)(?:es|ed|ing)?\b/i.test(item) && percent > 0) {
          percent = -percent;
        }
        if (!Number.isFinite(percent) || percent <= -100 || percent > 500) {
          unknown.push(`${source}: ${item}`);
          continue;
        }
        const targets = ALL_STATS.filter(k => statWords[k].test(item));
        // If no specific stat is named, assume the perk applies to all gym gains.
        const affected = targets.length ? targets : ALL_STATS;
        for (const key of affected) factors[key] *= 1 + percent / 100;
        recognized.push({ source, text: item, percent, stats: affected });
      }
    }
    return { factors, recognized, unknown };
  }
 
  // Compound expected gains and the mean of the three rounded happiness losses.
  function previewGain(stat, happy, gym, key, count, factors = ZERO_PERKS) {
    if (!gym || !Number.isFinite(stat) || !Number.isFinite(happy) ||
        !Number.isInteger(count) || count < 0 || count > 1500 || gym.dots[key] <= 0) return null;
    let current = stat;
    let currentHappy = happy;
    const multiplier = factors[key] ?? 1;
    const happyLoss = expectedHappyLoss(gym.energy);
    for (let i = 0; i < count; i++) {
      current += estimatedGain(current, currentHappy, gym.dots[key], gym.energy, key) * multiplier;
      currentHappy = Math.max(0, currentHappy - happyLoss);
    }
    return Math.max(0, current - stat);
  }
 
  function formatGain(value) {
    return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
 
  function bestGyms(unlocked) {
    const best = {};
    for (const key of ALL_STATS) {
      const matches = [...unlocked].map(id => GYM_BY_ID.get(id))
        .filter(gym => gym && gym.dots[key] > 0)
        .sort((a, b) => b.dots[key] - a.dots[key] || a.energy - b.energy || b.id - a.id);
      best[key] = matches[0] || null;
    }
    return best;
  }
 
  // Legacy numeric ownership caches used an incorrect specialist catalogue and are ignored.
  const MEMBERSHIP_KEY = 'likidy-gym-membership-alerts-v2';
  const OWNED_STANDARD_KEY = 'likidy-gym-owned-standard-v1';
  const PRICE_PATTERN = /^\$(?:\d+|\d{1,3}(?:,\d{3})+)$/;
  function scanUnlocked(current) {
    const readings = new Map();
    const root = document.querySelector('#gymroot');
    if (root) for (const button of root.querySelectorAll('button[class*="gymButton___"]')) {
      const ids = new Set([...gymIdentityRuntime.nativeGymIds(button)].filter(id => GYM_BY_ID.has(id)));
      if (ids.size !== 1) {
        for (const id of ids) readings.set(id, { state: 'unknown', price: null });
        continue;
      }
      const id = [...ids][0];
      // Unknown generated native modifiers are ambiguous. Plain and known third-party
      // classes are not evidence of a native membership state.
      const modifiers = [...button.classList].filter(c => /^[a-zA-Z][\w-]*___[\w-]+$/.test(c) &&
        !/^(?:gymButton___|tt-|tga-)/i.test(c)).map(c => c.split('___')[0]);
      const states = { active: 'purchased', inProgress: 'unlocking', locked: 'locked', new: 'purchasable', seen: 'purchasable' };
      const state = modifiers.length === 0 ? (id <= 24 ? 'purchased' : 'unknown') :
        modifiers.length === 1 ? (states[modifiers[0]] || 'unknown') : 'unknown';
      const token = button.getAttribute('aria-label')?.match(/\bMembership cost\s*-\s*(.+?)(?:\.\s+Energy usage\b|\.\s*$|$)/i)?.[1]?.trim();
      const price = token && PRICE_PATTERN.test(token) ? token : null;
      const previous = readings.get(id);
      readings.set(id, previous && (previous.state !== state || previous.price !== price)
        ? { state: 'unknown', price: null } : { state, price });
    }
    let alerts = {};
    try {
      const saved = JSON.parse(localStorage.getItem(MEMBERSHIP_KEY));
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        for (const [id, price] of Object.entries(saved)) {
          if (/^(?:[1-9]|1\d|2[0-4])$/.test(id) && (price === null || typeof price === 'string' && PRICE_PATTERN.test(price))) alerts[id] = price;
        }
      }
    } catch (_) { /* No valid saved alerts. */ }
    const before = JSON.stringify(alerts);
    if (current) for (const id of Object.keys(alerts).map(Number)) {
      if (!readings.has(id) && (id === current.id || current.id <= 24 && id < current.id)) delete alerts[id];
    }
    for (const [id, reading] of readings) {
      if (id > 24) continue;
      if (reading.state === 'purchasable') alerts[id] = reading.price;
      else if (reading.state !== 'unknown') delete alerts[id];
    }
    if (JSON.stringify(alerts) !== before) {
      try { localStorage.setItem(MEMBERSHIP_KEY, JSON.stringify(alerts)); } catch (_) {}
    }
    let cached = [];
    try {
      const saved = JSON.parse(localStorage.getItem(OWNED_STANDARD_KEY));
      if (Array.isArray(saved)) cached = [...new Set(saved.filter(id => Number.isInteger(id) && id >= 1 && id <= 24))].sort((a, b) => a - b);
    } catch (_) { /* No prior standard ownership. */ }
    const owned = new Set(cached);
    if (current && current.id <= 24) for (let id = 1; id <= current.id; id++) owned.add(id);
    for (const [id, reading] of readings) {
      if (id > 24) continue;
      if (reading.state === 'purchased') owned.add(id);
      else if (reading.state !== 'unknown' || !cached.includes(id)) owned.delete(id);
    }
    // Alerts are explicit evidence that an absent membership was not purchased.
    for (const id of Object.keys(alerts).map(Number)) owned.delete(id);
    const nextOwned = [...owned].sort((a, b) => a - b);
    if (JSON.stringify(nextOwned) !== JSON.stringify(cached)) {
      try { localStorage.setItem(OWNED_STANDARD_KEY, JSON.stringify(nextOwned)); } catch (_) {}
    }
    const known = new Set(owned);
    if (current) known.add(current.id);
    for (const [id, reading] of readings) {
      if (reading.state === 'purchased') known.add(id);
      else known.delete(id);
    }
    const currentConflict = !!current && readings.has(current.id) && readings.get(current.id).state !== 'purchased';
    const verified = !!current && !currentConflict &&
      (current.id <= 24 || readings.get(current.id)?.state === 'purchased');
    return { verified, currentConflict, gyms: known, alerts };
  }

  function renderMembershipAlerts(panel, alerts) {
    const list = panel?.parentElement?.querySelector('ul[class*="properties_"]');
    if (!list) return;
    let notice = document.getElementById('tga-membership-alert');
    const entries = Object.entries(alerts);
    if (!entries.length) { notice?.remove(); return; }
    const signature = JSON.stringify(entries);
    if (!notice) {
      notice = document.createElement('section');
      notice.id = 'tga-membership-alert';
      notice.setAttribute('aria-label', 'New gym memberships');
    }
    if (notice.dataset.signature !== signature) {
      notice.replaceChildren();
      const title = document.createElement('strong');
      title.textContent = entries.length === 1 ? 'New gym unlocked!' : 'New gyms unlocked!';
      notice.appendChild(title);
      for (const [id, price] of entries) {
        const row = document.createElement('div');
        row.textContent = GYM_BY_ID.get(Number(id)).name + (price ? ` - Membership: ${price}` : '');
        notice.appendChild(row);
      }
      notice.dataset.signature = signature;
    }
    if (notice.nextElementSibling !== list) list.insertAdjacentElement('beforebegin', notice);
  }

  function renderWarStackingNotice(panel) {
    const list = panel?.parentElement?.querySelector('ul[class*="properties_"]');
    if (!list) return;
    let notice = document.getElementById('tga-war-stacking-alert');
    if (!warStacking) { notice?.remove(); return; }
    if (!notice) {
      notice = document.createElement('section');
      notice.id = 'tga-war-stacking-alert';
      const title = document.createElement('strong');
      title.textContent = 'War stacking mode active';
      notice.appendChild(title);
    }
    const next = document.getElementById('tga-membership-alert') || list;
    if (notice.nextElementSibling !== next) next.insertAdjacentElement('beforebegin', notice);
  }

  // Train recommendations can span gyms, so the ratio stays balanced without bad-gym trains.
  function planTrains(stats, happy, energy, gymByStat, factors = ZERO_PERKS, completed = new Set()) {
    const keys = selected();
    if (!keys.length || !Number.isFinite(energy) || !Number.isFinite(happy)) return null;
    if (keys.some(k => !gymByStat[k])) return null;
    const eligible = keys.map((k, i) => completed.has(k) ? -1 : i).filter(i => i >= 0);
    const minEnergy = eligible.length ? Math.min(...eligible.map(i => gymByStat[keys[i]].energy)) : Infinity;
    if (!Number.isInteger(energy) || energy < 0 || (eligible.length && energy / minEnergy > 1500)) return null;
    const averageHappy = eligible.length
      ? Math.max(0, happy - Math.floor(energy / minEnergy) * minEnergy * 0.25)
      : happy;
    const projections = keys.map(k => {
      const gym = gymByStat[k];
      const values = [stats[k]];
      for (let n = 1; n <= (completed.has(k) ? 0 : Math.floor(energy / gym.energy)); n++) {
        values.push(values[n - 1] + estimatedGain(values[n - 1], averageHappy, gym.dots[k], gym.energy, k) * (factors[k] ?? 1));
      }
      return values;
    });
    const costs = keys.map(k => gymByStat[k].energy);
    const evaluate = counts => {
      const values = counts.map((n, i) => projections[i][n]);
      const sum = values.reduce((a, b) => a + b, 0);
      return sum ? values.reduce((err, v, i) => err + (v / sum - target[keys[i]] / 100) ** 2, 0) : Infinity;
    };
    let best = null;
    const consider = counts => {
      const spent = counts.reduce((sum, count, i) => sum + count * costs[i], 0);
      if (spent > energy) return;
      const error = evaluate(counts);
      if (!best || spent > best.spent ||
          (spent === best.spent && error < best.error - 1e-12)) {
        best = { counts: counts.slice(), error, spent };
      }
    };
 
    // Completed stats stay in the ratio calculation, but receive zero more trains.
    const zeros = () => keys.map(() => 0);
    if (eligible.length === 0) {
      consider(zeros());
    } else if (eligible.length === 1) {
      const counts = zeros();
      const i = eligible[0];
      counts[i] = Math.floor(energy / costs[i]);
      consider(counts);
    } else if (eligible.length === 2) {
      const [i, j] = eligible;
      for (let a = 0; a <= Math.floor(energy / costs[i]); a++) {
        const counts = zeros();
        counts[i] = a;
        counts[j] = Math.floor((energy - a * costs[i]) / costs[j]);
        consider(counts);
      }
    } else if (eligible.length === 3) {
      const [i, j, k] = eligible;
      for (let a = 0; a <= Math.floor(energy / costs[i]); a++) {
        for (let b = 0; b <= Math.floor((energy - a * costs[i]) / costs[j]); b++) {
          const counts = zeros();
          counts[i] = a;
          counts[j] = b;
          counts[k] = Math.floor((energy - a * costs[i] - b * costs[j]) / costs[k]);
          consider(counts);
        }
      }
    } else {
      // Four-stat targets: greedy allocation.
      const counts = zeros();
      let spent = 0;
      while (spent + minEnergy <= energy) {
        let choice = -1, choiceError = Infinity;
        for (const i of eligible) {
          if (spent + costs[i] > energy) continue;
          counts[i]++;
          const error = evaluate(counts);
          counts[i]--;
          if (error < choiceError) { choiceError = error; choice = i; }
        }
        if (choice < 0) break;
        counts[choice]++;
        spent += costs[choice];
      }
      consider(counts);
    }
    return best ? { keys, counts: best.counts, used: best.spent, unused: energy - best.spent,
      gyms: gymByStat } : null;
  }
 
  function confirmedTraining(before, after, key) {
    return before && after &&
      Number.isFinite(before.energy) && Number.isFinite(after.energy) &&
      Number.isFinite(before.stats?.[key]) && Number.isFinite(after.stats?.[key]) &&
      after.energy < before.energy && after.stats[key] > before.stats[key] + 1e-6;
  }
 
  function selectGymKey(dedicated, pda) {
    return /^[a-z0-9]{16}$/i.test(dedicated) ? dedicated : (/^[a-z0-9]{16}$/i.test(pda) ? pda : '');
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { selectGymKey, validTarget, proportions, estimatedGain, bestGyms, planTrains, GYM_BY_NAME, scanUnlocked, parseGymPerks, previewGain, confirmedTraining, ALL_STATS, createGymRuntime };
  }
  if (typeof document === 'undefined') return;
 
  let apiKey = '';
  let keyReadFailed = false;
  function readStoredKey() {
    try { apiKey = localStorage.getItem(API_KEY_KEY) || ''; keyReadFailed = false; return true; }
    catch (_) { keyReadFailed = true; return false; }
  }
  readStoredKey();
  let settingsAction = 0, settingsStatus = keyReadFailed ? 'Could not read the saved API key. Try again.' : '';
  function setSettingsStatus(message) {
    settingsStatus = message;
    const status = document.getElementById(PANEL_ID)?.querySelector('.tga-action-status');
    if (status) status.textContent = message;
  }
  let perks = null;
  let perkUpdatedAt = 0;
  let perkBusy = false;
  let perkRequestId = 0;
  let perkError = '';
  let perkPermissionKey = '';
  let permissionEvidence = { key: '', normal: 'unverified' };
  let keyValidation = { status: 'unverified' };
  function cancelSettingsAcquisition() {
    perkRequestId++; perkBusy = false;
    keyValidation = { status: permissionEvidence.key === activeKey() ? permissionEvidence.normal : 'unverified' };
    updateKeyStatus();
  }
  function classifyPermissions(info) {
    const selections = (info?.info ?? info)?.selections?.user;
    if (!Array.isArray(selections)) return 'unverified';
    return selections.includes('perks') ? 'compatible' : 'insufficient';
  }
  function recordPermissions(key, info) {
    const normal = classifyPermissions(info);
    if (normal !== 'unverified') permissionEvidence = { key, normal };
    if (key === activeKey() && keyValidation.status !== 'validating') {
      keyValidation = { status: normal };
      if (diagnostics.isEnabled()) diagnostics.record('onboarding', { status: normal, mode: 'normal', replacement: false });
    }
    updateKeyStatus();
  }
  function updateKeyStatus() {
    const panel = document.getElementById(PANEL_ID);
    const status = panel?.querySelector('.tga-key-status'), link = panel?.querySelector('.tga-key-link');
    const missing = !activeKey();
    const state = missing ? 'unverified' : keyValidation.status;
    const messages = { unverified: 'API key not yet verified.', validating: 'Validating API key...', compatible: 'API key is compatible.',
      insufficient: 'API key lacks required permissions.', invalid: 'API key is invalid.', temporary: 'API validation failed temporarily. Try again.' };
    if (link) link.hidden = !missing && state !== 'insufficient';
    if (status) status.textContent = keyValidation.replacement && state !== 'compatible' ?
      ({ validating: 'Validating replacement key...', insufficient: 'Replacement key lacks required permissions.', invalid: 'Replacement key is invalid.', temporary: 'Replacement validation failed temporarily. Try again.', unverified: 'Replacement permissions could not be verified.' })[state] :
      missing ? 'Add an API key to use connected features.' : messages[state] || messages.unverified;
  }
  function installedVersion() {
    const info = typeof GM_info !== 'undefined' ? GM_info : typeof GM !== 'undefined' ? GM.info : null;
    return typeof info?.script?.version === 'string' ? info.script.version : '';
  }
 
  function activeKey() {
    return keyReadFailed ? '' : selectGymKey(apiKey, PDA_KEY);
  }
 
  const diagnosticRuntime = createGymRuntime();
  let diagnosticAccount = null, diagnosticEpoch = 0, diagnosticAbort, diagnosticBridge, diagnosticStore, diagnosticChannel, diagnosticInitializing = false;
  let diagnosticLastEnabled = false, diagnosticLastGeneration;
  let diagnosticRecorder = diagnosticRuntime.createDiagnostics(), diagnosticChange, diagnosticBusy = false, diagnosticError = '', diagnosticPersistenceUnavailable = false;
  function diagnosticChanged() { try { diagnosticChange?.(); } catch (_) {} }
  function captureDiagnosticContext() {
      diagnostics.record('environment', { version: installedVersion() || '0.9.1', platform: 'web', mode: 'normal' });
      diagnostics.record('settings', { mode: 'normal', manualOverride: allowAnyTraining, warStacking, targets: target });
      const page = readCurrentPage();
      diagnostics.record('state', { stats: page.stats, happiness: page.happy, happinessEstimated: page.happyEstimated, energy: page.energy, gym: page.gym });
  }
  function refreshDiagnosticAccount() {
    const account = diagnosticRuntime.readSelfAccount(document);
    if (account === diagnosticAccount) return;
    const epoch = ++diagnosticEpoch, oldBridge = diagnosticBridge, oldStore = diagnosticStore, oldChannel = diagnosticChannel;
    diagnosticAbort?.abort(); diagnosticBridge = diagnosticStore = diagnosticChannel = null;
    try { oldChannel?.close(); } catch (_) {}
    diagnosticRecorder.disable(); diagnosticRecorder.onChange(null); diagnosticRecorder.clear();
    if (oldBridge) void oldBridge.dispose().finally(() => oldStore?.close());
    else oldStore?.close();
    diagnosticAccount = account; diagnosticRecorder = diagnosticRuntime.createDiagnostics();
    diagnosticBusy = false; diagnosticError = ''; diagnosticPersistenceUnavailable = false; diagnosticLastEnabled = false; diagnosticLastGeneration = undefined;
    diagnosticInitializing = !!account;
    diagnosticRecorder.onChange(diagnosticChanged); diagnosticChanged();
    if (!account) return;
    if (typeof indexedDB === 'undefined' || !indexedDB?.open) { diagnosticInitializing = false; return; }
    const controller = diagnosticAbort = new AbortController();
    void (async () => {
      let store, bridge, channel;
      try {
        store = await diagnosticRuntime.openDiagnosticStore();
        if (controller.signal.aborted || epoch !== diagnosticEpoch) { store.close(); return; }
        try { if (typeof BroadcastChannel === 'function') channel = new BroadcastChannel(`likidy-gym-diagnostics-${account}`); } catch (_) {}
        diagnosticChannel = channel;
        bridge = await diagnosticRuntime.createDiagnosticPersistence({ adapter: store, account, channel, abortSignal: controller.signal,
          onStatusChange() {
            if (!bridge || controller.signal.aborted || epoch !== diagnosticEpoch || diagnosticBridge !== bridge) return;
            if (diagnosticRuntime.readSelfAccount(document) !== account) { refreshDiagnosticAccount(); return; }
            diagnosticChanged();
          },
          onReconciled() {
            if (controller.signal.aborted || epoch !== diagnosticEpoch || diagnosticBridge !== bridge) return;
            if (diagnosticRuntime.readSelfAccount(document) !== account) { refreshDiagnosticAccount(); return; }
            const enabled = bridge.recorder.isEnabled(), generation = bridge.status().metadata?.generation;
            const capture = enabled && (!diagnosticLastEnabled || generation !== diagnosticLastGeneration);
            diagnosticLastEnabled = enabled; diagnosticLastGeneration = generation;
            if (capture) captureDiagnosticContext();
          } });
        if (controller.signal.aborted || epoch !== diagnosticEpoch || diagnosticRuntime.readSelfAccount(document) !== account) {
          await bridge.dispose(); channel?.close(); store.close(); return;
        }
        diagnosticStore = store; diagnosticBridge = bridge; diagnosticRecorder = bridge.recorder; diagnosticInitializing = false;
        diagnosticLastEnabled = diagnosticRecorder.isEnabled(); diagnosticLastGeneration = bridge.status().metadata?.generation;
        diagnosticRecorder.onChange(diagnosticChanged); diagnosticChanged();
        if (diagnosticRecorder.isEnabled()) captureDiagnosticContext();
      } catch (_) {
        try { channel?.close(); } catch (_) {}
        store?.close();
        // The account-local recorder remains available for explicitly enabled in-memory diagnostics.
        if (epoch === diagnosticEpoch && !controller.signal.aborted) { diagnosticInitializing = false; diagnosticPersistenceUnavailable = true; diagnosticChanged(); }
      }
    })();
  }
  const diagnostics = {
    isEnabled() { refreshDiagnosticAccount(); return !!diagnosticAccount && diagnosticRecorder.isEnabled(); },
    record(...args) { refreshDiagnosticAccount(); return !!diagnosticAccount && diagnosticRecorder.record(...args); },
    nextCorrelationId() { refreshDiagnosticAccount(); return diagnosticAccount ? diagnosticRecorder.nextCorrelationId() : undefined; },
    enable() {
      refreshDiagnosticAccount();
      if (!diagnosticAccount || diagnosticInitializing) return;
      // Settings persistence is not connected yet. A locally enabled recorder
      // must not submit batches against a stored disabled preference.
      if (diagnosticBridge && diagnosticRecorder === diagnosticBridge.recorder &&
          diagnosticBridge.status().metadata?.enabled === false) {
        diagnosticRecorder.onChange(null);
        diagnosticRecorder = diagnosticRuntime.createDiagnostics();
        diagnosticRecorder.onChange(diagnosticChanged);
      }
      const wasEnabled = diagnosticRecorder.isEnabled();
      diagnosticRecorder.enable();
      if (!wasEnabled) captureDiagnosticContext();
    },
    disable() { refreshDiagnosticAccount(); diagnosticRecorder.disable(); },
    clear() { refreshDiagnosticAccount(); diagnosticRecorder.clear(); },
    status() { refreshDiagnosticAccount(); return diagnosticRecorder.status(); },
    exportJSON() { refreshDiagnosticAccount(); return diagnosticRecorder.exportJSON(); },
    onChange(callback) { diagnosticChange = callback; }
  };
  async function diagnosticControl(action, value) {
    refreshDiagnosticAccount();
    if (!diagnosticAccount || diagnosticInitializing || diagnosticBusy) return null;
    const epoch = diagnosticEpoch, bridge = diagnosticBridge, recorder = diagnosticRecorder;
    const persistent = bridge?.status().state === 'ready';
    diagnosticBusy = true; diagnosticError = ''; diagnosticChanged();
    try {
      let result;
      if (action === 'enable') {
        const wasEnabled = recorder.isEnabled();
        if (persistent) result = await bridge.setEnabled(value);
        else { value ? recorder.enable() : recorder.disable(); result = true; }
        refreshDiagnosticAccount();
        if (epoch !== diagnosticEpoch) return null;
        if (result && value && !wasEnabled && recorder.isEnabled()) captureDiagnosticContext();
        diagnosticLastEnabled = recorder.isEnabled(); diagnosticLastGeneration = bridge?.status().metadata?.generation;
      } else if (action === 'clear') {
        if (bridge) result = await bridge.clear();
        else if (diagnosticPersistenceUnavailable) result = false;
        else { recorder.clear(); result = true; }
        if (epoch === diagnosticEpoch) diagnosticLastGeneration = bridge?.status().metadata?.generation;
      } else {
        result = bridge ? await bridge.exportJSON() : recorder.exportJSON();
      }
      refreshDiagnosticAccount();
      if (epoch !== diagnosticEpoch) return null;
      if (result === false || result == null) diagnosticError = 'Diagnostics operation failed.';
      return result;
    } catch (_) {
      refreshDiagnosticAccount();
      if (epoch === diagnosticEpoch) diagnosticError = 'Diagnostics operation failed.';
      return null;
    } finally {
      if (epoch === diagnosticEpoch) { diagnosticBusy = false; diagnosticChanged(); }
    }
  }
  let normalCorrelation;
  async function requestGymApi(url, key, signal, correlation) {
    const tracing = diagnostics.isEnabled();
    const traceEpoch = diagnosticEpoch;
    const traceStillCurrent = () => { refreshDiagnosticAccount(); return traceEpoch === diagnosticEpoch; };
    const selection = tracing ? /\/v2\/key\/info(?:\?|$)/.test(url) ? 'key' : /\/v2\/user\/(perks)(?:\?|$)/.exec(url)?.[1] : undefined;
    const started = tracing ? performance.now() : 0;
    const controller = new AbortController();
    try {
      const payload = await new Promise((resolve, reject) => {
        let settled = false, timer;
        const finish = (error, value) => {
          if (settled) return;
          settled = true; clearTimeout(timer); signal?.removeEventListener('abort', cancel);
          if (error) reject(error); else resolve(value);
        };
        const cancel = () => { finish(Error('Request cancelled')); controller.abort(); };
        if (signal?.aborted) { cancel(); return; }
        signal?.addEventListener('abort', cancel, { once: true });
        timer = setTimeout(() => { finish(Error('Request timed out')); controller.abort(); }, 12000);
        requestGymApiTransport(url, key, controller.signal, !!signal).then(value => finish(null, value), finish);
      });
      if (tracing && traceStillCurrent()) diagnostics.record('api', { selection, status: 'success', durationMs: performance.now() - started, cache: 'none' }, correlation);
      return payload;
    } catch (error) {
      if (tracing && traceStillCurrent()) diagnostics.record('api', { selection, status: 'failure', durationMs: performance.now() - started,
        error: error?.message === 'Request timed out' ? 'timeout' : signal?.aborted ? 'abort' : Number.isSafeInteger(error?.apiCode) ? 'api' : /^HTTP \d+$/.test(error?.message || '') ? 'http' : 'unknown', apiCode: error?.apiCode }, correlation);
      throw error;
    }
  }
  async function requestGymApiTransport(url, key, signal, requireStatus) {
    let payload;
    if (signal?.aborted) throw Error('Request cancelled');
    if (typeof PDA_httpGet === 'function') {
      const reply = await PDA_httpGet(url, { Authorization: `ApiKey ${key}` });
      if (Number(reply?.status) !== 200) throw Error(`HTTP ${reply?.status ?? '?'}`);
      payload = JSON.parse(reply.responseText);
    } else if (typeof GM_xmlhttpRequest === 'function') {
      let cancel;
      payload = await new Promise((resolve, reject) => {
        const handle = GM_xmlhttpRequest({
          method: 'GET', url,
          headers: { Authorization: `ApiKey ${key}` },
          timeout: 12000,
          onload: reply => {
            if (reply.status !== 200) return reject(Error(`HTTP ${reply.status}`));
            try { resolve(JSON.parse(reply.responseText)); }
            catch (_) { reject(Error('Invalid API JSON')); }
          },
          onerror: () => reject(Error('Network request failed')),
          ontimeout: () => reject(Error('Request timed out')),
          onabort: () => reject(Error('Request cancelled'))
        });
        cancel = () => {
          handle?.abort?.();
          reject(Error('Request cancelled'));
        };
        signal?.addEventListener('abort', cancel, { once: true });
      }).finally(() => signal?.removeEventListener('abort', cancel));
    } else {
      const reply = await fetch(url, { signal, headers: { Authorization: `ApiKey ${key}` } });
      if (!reply.ok) throw Error(`HTTP ${reply.status}`);
      payload = await reply.json();
    }
    if (signal?.aborted) throw Error('Request cancelled');
    if (payload?.error) throw Object.assign(Error(`Torn API ${payload.error.code ?? 'error'}`), { apiCode: payload.error.code });
    return payload;
  }

  const acquisitionInFlight = new Map();
  function sharedAcquisition(url, key, signal, correlation) {
    const selection = /\/v2\/(?:key\/info|user\/perks)(?:\?|$)/.exec(url)?.[0].split('?')[0];
    if (!selection) return requestGymApi(url, key, signal, correlation);
    if (signal?.aborted) return Promise.reject(Error('Request cancelled'));
    const identity = key + ':' + selection;
    let request = acquisitionInFlight.get(identity);
    if (!request) {
      // A shared transport has its own deadline; consumer cancellation does not abort it.
      request = requestGymApi(url, key, signal ? new AbortController().signal : undefined, correlation);
      acquisitionInFlight.set(identity, request);
      request.then(() => { if (acquisitionInFlight.get(identity) === request) acquisitionInFlight.delete(identity); },
        () => { if (acquisitionInFlight.get(identity) === request) acquisitionInFlight.delete(identity); });
    }
    if (!signal) return request;
    return new Promise((resolve, reject) => {
      const cancel = () => { signal.removeEventListener('abort', cancel); reject(Error('Request cancelled')); };
      signal.addEventListener('abort', cancel, { once: true });
      request.then(value => { signal.removeEventListener('abort', cancel); resolve(value); },
        error => { signal.removeEventListener('abort', cancel); reject(error); });
      if (signal.aborted) cancel();
    });
  }
  async function loadPerks(force = false, candidateKey = null) {
    const replacing = candidateKey !== null;
    const key = replacing ? candidateKey : activeKey();
    if (!/^[a-z0-9]{16}$/i.test(key)) {
      perkError = 'Perks unavailable: API key not connected';
      refresh();
      return { status: 'invalid' };
    }
    if (!replacing && !force && (perkBusy || (perks && perkPermissionKey === key && Date.now() - perkUpdatedAt < PERK_REFRESH_MS))) return { status: 'skipped' };
    const requestId = ++perkRequestId, requestedMode = 'normal';
    perkBusy = true; keyValidation = { status: 'validating', replacement: replacing }; updateKeyStatus();
    if (diagnostics.isEnabled()) diagnostics.record('onboarding', { status: 'validating', mode: requestedMode, replacement: replacing });
    const current = () => requestId === perkRequestId && (replacing || activeKey() === key);
    const url = 'https://api.torn.com/v2/user/perks?comment=LikidyGym';
    try {
      let keyInfo;
      if (perkPermissionKey !== key) {
        const info = keyInfo = await sharedAcquisition('https://api.torn.com/v2/key/info', key);
        if (!current()) return { status: 'obsolete' };
        const status = classifyPermissions(info, requestedMode);
        if (status !== 'compatible') throw Object.assign(Error('Permission validation failed'), { validationStatus: status });
      }
      const payload = await sharedAcquisition(url, key);
      if (!current()) return { status: 'obsolete' };
      const categories = ['faction', 'job', 'property', 'education', 'enhancer', 'book', 'stock', 'merit'];
      if (!payload?.perks || categories.some(category => !Array.isArray(payload.perks[category]) ||
        payload.perks[category].some(item => typeof item !== 'string'))) throw Error('Incomplete perk response');
      const parsed = parseGymPerks(payload);
      if (!current()) return { status: 'obsolete' };
      if (replacing) {
        try { localStorage.setItem(API_KEY_KEY, key); }
        catch (_) {
          keyValidation = { status: permissionEvidence.key === activeKey() ? permissionEvidence.normal : 'unverified' };
          return { status: 'failed', reason: 'storage' };
        }
        apiKey = key;
      }
      perkPermissionKey = key;
      if (keyInfo) recordPermissions(key, keyInfo);
      keyValidation = { status: 'compatible' }; updateKeyStatus();
      if (diagnostics.isEnabled()) diagnostics.record('onboarding', { status: 'compatible', mode: requestedMode, replacement: replacing });
      perks = parsed;
      perkUpdatedAt = Date.now();
      perkError = perks.unknown.length
        ? `${perks.unknown.length} gym perk(s) could not be parsed; estimates are partial`
        : '';
      previousSignature = '';
      return { status: 'loaded', partial: !!parsed.unknown.length };
    } catch (error) {
      if (!current()) return { status: 'obsolete' };
      const status = error.validationStatus || (Number(error.apiCode) === 2 ? 'invalid' : Number(error.apiCode) === 16 ? 'insufficient' : 'temporary');
      keyValidation = { status, replacement: replacing }; updateKeyStatus();
      if (diagnostics.isEnabled()) diagnostics.record('onboarding', { status, mode: requestedMode, replacement: replacing });
      const reason = error?.message === 'Request timed out' ? 'timeout' : status;
      if (replacing) return { status: 'failed', reason };
      if (status === 'invalid' || status === 'insufficient') {
        perkPermissionKey = '';
        if (permissionEvidence.key === key) permissionEvidence = { key: '', normal: 'unverified' };
      }
      perkError = perks ? 'Perk refresh failed; showing previous estimates' : 'Perks unavailable: API validation failed';
      previousSignature = '';
      return { status: 'failed', reason };
    } finally {
      if (current()) { perkBusy = false; updateKeyStatus(); refresh(); }
    }
  }
 
  function readStat(key) {
    const tile = document.querySelector(`li[class*="${key}___"]`);
    const value = tile?.querySelector('[class*="propertyValue"], .stat-value');
    if (value) return parseNumber(value.textContent);
    for (const block of document.querySelectorAll('[class*="propertyTitle"]')) {
      if (block.querySelector('h3')?.textContent.trim().toLowerCase() !== key) continue;
      return parseNumber(block.parentElement?.querySelector('[class*="propertyValue"]')?.textContent);
    }
    return null;
  }
 
  function readHappiness() {
    // The dedicated value displays either current alone or current / maximum.
    const valueText = document.querySelector('#sidebarroot [class*="happy___"] [class*="barValue___"]')?.textContent;
    const valueMatch = valueText?.trim().match(/^((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?)(?:\s*\/\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?)?$/);
    if (valueMatch) return parseNumber(valueMatch[1]);

    // Resource bars can live outside #gymroot, including in the mobile sidebar.
    const bars = document.querySelectorAll(
      '#barHappy, #sidebarroot [class*="happy"], #sidebar [class*="happy"], ' +
      '[class*="bar"][class*="happy"], [class*="bar"][class*="happiness"], ' +
      '[data-resource="happy"], [data-resource="happiness"], ' +
      '[title^="Happy:" i], [title^="Happiness:" i], ' +
      '[aria-label^="Happy" i], [aria-label^="Happiness" i]');
    for (const bar of bars) {
      if (bar.closest(`#${PANEL_ID}`)) continue;
      for (const text of [bar.getAttribute('aria-label'), bar.getAttribute('title'),
        bar.getAttribute('aria-valuetext'), bar.childElementCount ? null : bar.textContent]) {
        const pair = text?.match(/([\d,]+(?:\.\d+)?)\s*\/\s*[\d,]+(?:\.\d+)?/);
        if (pair) return parseNumber(pair[1]); // Always the current value, never the maximum.
      }
      const current = bar.matches('[aria-valuenow]') ? bar : bar.querySelector('[aria-valuenow]');
      const value = parseNumber(current?.getAttribute('aria-valuenow'));
      // Some progress bars expose percentages instead of resource quantities.
      if (Number.isFinite(value) && parseNumber(current.getAttribute('aria-valuemax')) > 100) return value;
    }
    const labelled = document.body.innerText?.match(/\bHapp(?:y|iness)\s*:?\s*([\d,]+(?:\.\d+)?)\s*\/\s*[\d,]+(?:\.\d+)?/i);
    return parseNumber(labelled?.[1]);
  }

  function readCurrentPage() {
    const happy = readHappiness();
    const stats = Object.fromEntries(ALL_STATS.map(key => [key, readStat(key)]));
    // Exclude our own UI from the body text so messages cannot be mistaken for game data.
    const text = document.body.innerText || '';
    const energyText = text.match(/\byou have\s+([\d,]+)\s*\/\s*([\d,]+)\s+energy available\b/i);
    const fallbackEnergy = text.match(/\bEnergy\s*:\s*([\d,]+)\s*\/\s*([\d,]+)/i);
    const gymText = text.match(/\bWelcome to\s+([^!\n]{2,60})!/i);
    const gymName = gymText?.[1]?.trim().toLowerCase() || '';
    const gym = gymIdentityRuntime.resolveNativeGym(document.querySelector('#gymroot'), GYM_BY_NAME, text);
    return { stats, energy: parseNumber((energyText || fallbackEnergy)?.[1]),
      happy: happy ?? 5025, happyEstimated: happy === null, gym, gymName };
  }
 
  function createPanel() {
    let panel = document.getElementById(PANEL_ID);
    if (panel) return panel;
    const row = document.querySelector('li[class*="strength___"]');
    const list = row?.closest('ul');
    if (!list) return null;
    panel = document.createElement('section');
    panel.id = PANEL_ID;
    panel.setAttribute('aria-label', "Likidy's Gym Advisor");
    panel.innerHTML = `
      <div class="tga-head">
        <strong>Likidy's Gym Advisor</strong>
        <div class="tga-meta"></div>
        <details class="tga-settings"><summary>Settings</summary><div class="tga-form"></div></details>
      </div>
      <div class="tga-summary"><div class="tga-targets"></div><div class="tga-perks"></div></div>
      <div class="tga-grid"></div><div class="tga-alloc"></div>`;
    const next = list.nextElementSibling;
    const isResult = next && next.textContent.trim().length < 300 &&
      /what would you like to train|you gained/i.test(next.textContent);
    (isResult ? next : list).insertAdjacentElement('afterend', panel);
    buildSettings(panel);
    return panel;
  }
 
  function buildSettings(panel) {
    const form = panel.querySelector('.tga-form');
    form.innerHTML = `<div class="tga-fields">${ALL_STATS.map(k => `
      <label class="tga-field"><input type="checkbox" data-stat="${k}" ${target[k] > 0 ? 'checked' : ''}>
      <span>${k[0].toUpperCase() + k.slice(1)}</span>
      <input type="number" data-percent="${k}" min="0" max="100" step="1" value="${target[k]}"><span>%</span></label>`).join('')}</div>
      <label class="tga-override"><input type="checkbox" class="tga-allow-any" ${allowAnyTraining ? 'checked' : ''}>
        Unlock all stats / gyms</label>
      <small class="tga-override-note">Allows manual training in any owned gym.</small>
      <label class="tga-override"><input type="checkbox" class="tga-war-stacking" ${warStacking ? 'checked' : ''}>
        War stacking mode</label>
      <small class="tga-override-note">Prevents training to preserve energy for war.</small>
      <div class="tga-key-row"><label>Torn API key<br><input type="password" class="tga-api-key" autocomplete="off" placeholder="16-character key" value=""></label>
      <a class="tga-key-link" href="${createGymRuntime().KEY_URL}" target="_blank" rel="noopener noreferrer">Create a restricted Gym Advisor key</a>
      <button type="button" class="tga-perks-refresh">Load perks</button><button type="button" class="tga-key-clear">Clear key</button><small class="tga-key-status" role="status"></small><small class="tga-action-status" role="status"></small></div>
      <div class="tga-actions"><button type="button" class="tga-save">Save</button><span role="status" class="tga-error"></span></div>
      <section class="tga-diagnostics" aria-label="Diagnostics"><strong>Diagnostics</strong>
        <label class="tga-override"><input type="checkbox" class="tga-diag-enabled" ${diagnostics.isEnabled() ? 'checked' : ''}> Enable diagnostic recording</label>
        <small class="tga-override-note">Local recording only. Exports may contain private stats.</small>
        <div class="tga-diag-count" role="status"></div>
        <div class="tga-actions"><button type="button" class="tga-diag-clear">Clear history</button><button type="button" class="tga-diag-export">Export diagnostics</button></div>
        <div class="tga-diag-copy" hidden><small class="tga-override-note">If the download did not start, select and copy this JSON.</small><textarea class="tga-diag-json" aria-label="Diagnostic JSON" readonly></textarea></div>
      </section><small class="tga-version"></small>`;
    const version = installedVersion();
    form.querySelector('.tga-version').textContent = version ? `v${version}` : '';
    const diagCheck = form.querySelector('.tga-diag-enabled');
    const diagCount = form.querySelector('.tga-diag-count');
    const diagClear = form.querySelector('.tga-diag-clear');
    const diagExport = form.querySelector('.tga-diag-export');
    const diagCopy = form.querySelector('.tga-diag-copy');
    const diagJson = form.querySelector('.tga-diag-json');
    let settingsEpoch = diagnosticEpoch, displayedGeneration, displayedPersistent = false;
    const invalidateExport = () => { diagJson.value = ''; diagCopy.hidden = true; displayedPersistent = false; };
    const checkExportValidity = () => {
      if (!displayedPersistent) return;
      const current = diagnosticBridge?.status();
      if (!current || !current.generationVerified || current.state !== 'ready' || current.metadata?.generation !== displayedGeneration)
        invalidateExport();
    };
    const syncDiagnostics = () => {
      refreshDiagnosticAccount();
      if (settingsEpoch !== diagnosticEpoch) { settingsEpoch = diagnosticEpoch; invalidateExport(); }
      checkExportValidity();
      const status = diagnostics.status();
      const bridgeStatus = diagnosticBridge?.status();
      const persistent = bridgeStatus?.state === 'ready';
      const saved = persistent ? bridgeStatus.metadata?.count || 0 : status.count;
      const pending = persistent ? bridgeStatus.pending + bridgeStatus.writing : 0;
      const evicted = persistent ? bridgeStatus.metadata?.evicted || 0 : status.evicted;
      const rejected = persistent ? bridgeStatus.metadata?.rejected || 0 : status.rejected;
      diagCheck.checked = diagnostics.isEnabled();
      diagCheck.disabled = diagnosticBusy || diagnosticInitializing || !diagnosticAccount;
      diagCount.textContent = diagnosticInitializing ? 'Loading diagnostics…' : !diagnosticAccount ? 'Account not verified.' :
        `${saved} recorded event${saved === 1 ? '' : 's'}${pending ? `; ${pending} pending` : ''}${evicted ? `; ${evicted} older discarded` : ''}${rejected ? `; ${rejected} not recorded` : ''}.${persistent ? '' : bridgeStatus || diagnosticPersistenceUnavailable ? ' Session only; saved history unavailable.' : ' Session only.'}${diagnosticError ? ` ${diagnosticError}` : ''}`;
      const unavailable = diagnosticBusy || diagnosticInitializing || !diagnosticAccount;
      const empty = !saved && !pending && !evicted && !rejected;
      diagExport.disabled = unavailable || empty;
      diagClear.disabled = unavailable || (empty && !diagnosticPersistenceUnavailable && (!bridgeStatus || bridgeStatus.state === 'ready'));
    };
    const diagSettings = panel.querySelector('.tga-settings');
    diagnostics.onChange(() => {
      checkExportValidity();
      if (settingsEpoch !== diagnosticEpoch || (panel.isConnected !== false && diagSettings?.open)) syncDiagnostics();
    });
    if (diagSettings) diagSettings.ontoggle = syncDiagnostics;
    diagCheck.addEventListener('change', async () => {
      await diagnosticControl('enable', diagCheck.checked);
      syncDiagnostics();
    });
    diagClear.addEventListener('click', async () => {
      if (await diagnosticControl('clear')) invalidateExport();
      syncDiagnostics();
    });
    diagExport.addEventListener('click', async () => {
      const epoch = diagnosticEpoch;
      const json = await diagnosticControl('export');
      refreshDiagnosticAccount();
      if (!json || epoch !== diagnosticEpoch || panel.isConnected === false) { syncDiagnostics(); return; }
      try { if (JSON.parse(json).persistence?.complete === false) diagnosticError = 'Export may be incomplete.'; } catch (_) {}
      syncDiagnostics();
      displayedPersistent = !!diagnosticBridge;
      displayedGeneration = diagnosticBridge?.status().metadata?.generation;
      diagJson.value = json; diagCopy.hidden = false;
      let objectUrl;
      try {
        if (typeof Blob === 'function' && typeof URL.createObjectURL === 'function') {
          const link = document.createElement('a');
          if ('download' in link) {
            objectUrl = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            link.href = objectUrl;
            link.download = `gym-advisor-web-${(installedVersion() || '0.9.1').replace(/[^a-zA-Z0-9.-]/g, '')}-${stamp}.json`;
            link.click();
            if (typeof URL.revokeObjectURL === 'function') setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
          }
        }
      } catch (_) {
        if (objectUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(objectUrl);
        // The selectable JSON remains available.
      }
    });
    syncDiagnostics();
    updateKeyStatus();
    form.querySelector('.tga-action-status').textContent = settingsStatus;
    const keyInput = form.querySelector('.tga-api-key');
    if (keyReadFailed) {
      keyInput.placeholder = 'Saved key unavailable';
    } else if (apiKey) {
      keyInput.placeholder = 'Key saved; enter a new key to replace';
    } else if (/^[a-z0-9]{16}$/i.test(PDA_KEY)) {
      keyInput.placeholder = 'Using PDA API key; enter a dedicated key to override';
    }
    form.querySelector('.tga-allow-any').addEventListener('change', event => {
      allowAnyTraining = event.target.checked;
      if (diagnostics.isEnabled()) diagnostics.record('settings', { manualOverride: allowAnyTraining });
      if (!allowAnyTraining) { manualEdits.clear(); autoAttempts.clear(); nativeCounts = new WeakMap(); }
      try { localStorage.setItem(ADVISOR_UNLOCK_KEY, String(allowAnyTraining)); } catch (_) {}
      previousSignature = '';
      refresh();
    });
    form.querySelector('.tga-war-stacking').addEventListener('change', event => {
      warStacking = event.target.checked;
      if (diagnostics.isEnabled()) diagnostics.record('settings', { warStacking });
      try { localStorage.setItem(WAR_STACKING_KEY, String(warStacking)); } catch (_) {}
      previousSignature = '';
      refresh();
    });
    form.querySelector('.tga-perks-refresh').addEventListener('click', async () => {
      const action = ++settingsAction, typed = keyInput.value.trim();
      if (typed && !/^[a-z0-9]{16}$/i.test(typed)) {
        cancelSettingsAcquisition();
        setSettingsStatus('API key must be 16 letters or numbers. Previous key unchanged.'); return;
      }
      if (keyReadFailed && !readStoredKey()) { setSettingsStatus('Could not read the saved API key. Try again.'); return; }
      const replacing = !!typed && typed !== apiKey;
      setSettingsStatus('Loading perks...');
      const result = await loadPerks(true, replacing ? typed : null);
      if (action !== settingsAction || result.status === 'obsolete') return;
      const messages = { storage: 'Could not save the key. Existing key and perks unchanged.',
        insufficient: 'Key lacks required permissions. Existing key and perks unchanged.', invalid: 'API key is invalid. Existing key and perks unchanged.',
        unverified: 'Key permissions could not be verified. Existing key and perks unchanged.', timeout: 'Loading perks timed out. Try again.', temporary: 'Could not load perks. Try again.' };
      setSettingsStatus(result.status === 'loaded' ? (replacing ? 'Key saved. ' : '') + (result.partial ? 'Perks loaded; some estimates are partial.' : 'Perks loaded.') : result.status === 'invalid' ? 'Add an API key to load perks.' : messages[result.reason] || 'Could not load perks. Try again.');
      if (result.status === 'loaded' && typed) {
        const input = document.getElementById(PANEL_ID)?.querySelector('.tga-api-key');
        if (input && (!input.value.trim() || input.value.trim() === typed)) { input.value = ''; input.placeholder = 'Key saved; enter a new key to replace'; }
      }
    });
    form.querySelector('.tga-key-clear').addEventListener('click', async () => {
      const action = ++settingsAction;
      cancelSettingsAcquisition();
      if (keyReadFailed && !readStoredKey()) { setSettingsStatus('Could not read the saved API key. Try again.'); return; }
      try { localStorage.removeItem(API_KEY_KEY); }
      catch (_) { setSettingsStatus('Could not clear the saved key. Existing key and perks unchanged.'); return; }
      perkPermissionKey = '';
      permissionEvidence = { key: '', normal: 'unverified' }; keyValidation = { status: 'unverified' };
      apiKey = '';
      perks = null;
      perkUpdatedAt = 0;
      perkError = 'Perks unavailable: API key not connected';
      keyInput.value = '';
      const fallback = !!activeKey();
      keyInput.placeholder = fallback ? 'Using PDA API key; enter a dedicated key to override' : '16-character key';
      updateKeyStatus();
      previousSignature = '';
      refresh();
      setSettingsStatus(fallback ? 'Saved key cleared. Loading perks with PDA key...' : 'Saved key cleared. Add a key to load perks.');
      if (fallback) {
        const result = await loadPerks(true);
        if (action === settingsAction && result.status !== 'obsolete') setSettingsStatus(result.status === 'loaded' ? (result.partial ? 'Saved key cleared. PDA perks loaded; estimates are partial.' : 'Saved key cleared. PDA perks loaded.') : 'Saved key cleared. Could not load PDA perks; try again.');
      }
    });
    form.querySelector('.tga-save').addEventListener('click', async () => {
      const action = ++settingsAction;
      const candidate = {};
      for (const key of ALL_STATS) {
        const on = form.querySelector(`[data-stat="${key}"]`).checked;
        const input = form.querySelector(`[data-percent="${key}"]`);
        const value = Number(input.value);
        candidate[key] = on && input.value.trim() ? value : 0;
      }
      const error = form.querySelector('.tga-error');
      if (!validTarget(candidate) || ALL_STATS.some(k =>
        form.querySelector(`[data-stat="${k}"]`).checked && candidate[k] <= 0)) {
        if (keyValidation.replacement) cancelSettingsAcquisition();
        error.textContent = 'Selected percentages must total 100%.';
        setSettingsStatus('Settings were not saved.');
        return;
      }
      const typed = keyInput.value.trim();
      if (keyValidation.replacement) cancelSettingsAcquisition();
      if (typed && !/^[a-z0-9]{16}$/i.test(typed)) {
        error.textContent = 'API key must be 16 characters.';
        setSettingsStatus('Settings were not saved.');
        return;
      }
      if (keyReadFailed && !readStoredKey()) { setSettingsStatus('Could not read the saved API key. Try again.'); return; }
      let credentialCommitted = false;
      if (typed && typed !== apiKey) {
        cancelSettingsAcquisition();
        setSettingsStatus('Validating replacement key...');
        const result = await loadPerks(true, typed);
        if (action !== settingsAction) return;
        if (result.status !== 'loaded') {
          if (result.status !== 'obsolete') setSettingsStatus(({ storage: 'Could not save the key. Existing key and perks unchanged.', insufficient: 'Key lacks required permissions; previous key retained.', invalid: 'Invalid key; previous key retained.', unverified: 'Key permissions could not be verified; previous key retained.', timeout: 'Validation timed out; previous key retained.', temporary: 'Validation failed temporarily; previous key retained.' })[result.reason] || 'Unable to validate API key; previous key retained.');
          return;
        }
        credentialCommitted = true;
      }
      try { localStorage.setItem(TARGET_KEY, JSON.stringify(candidate)); }
      catch (_) {
        if (credentialCommitted) { keyInput.value = ''; keyInput.placeholder = 'Key saved; enter a new key to replace'; }
        setSettingsStatus(credentialCommitted ? 'Key saved. Could not save training ratios.' : 'Could not save settings.'); return;
      }
      target = candidate;
      if (diagnostics.isEnabled()) diagnostics.record('settings', { targets: target });
      // Changing the ratio starts a new recommendation batch.
      reportNormalUnresolved(normalIntent, 'snapshot');
      completedThisBatch.clear();
      pendingTraining.clear();
      if (normalIntent && !normalIntent.executed) normalUncertainStats.add(normalIntent.key);
      normalIntent = null;
      autoAttempts.clear();
      manualEdits.clear();
      batchEnergyLow = lastObservedEnergy;
      error.textContent = '';
      setSettingsStatus('Settings saved.');
      buildSettings(panel);
      previousSignature = '';
      refresh();
    });
    for (const key of ALL_STATS) {
      const check = form.querySelector(`[data-stat="${key}"]`);
      const amount = form.querySelector(`[data-percent="${key}"]`);
      check.addEventListener('change', () => {
        if (check.checked && Number(amount.value) === 0) amount.value = '1';
        if (!check.checked) amount.value = '0';
      });
    }
  }
 
  // Native Torn gym counts are separate from Advisor settings inputs.
  let nativeCounts = new WeakMap();
  const autoAttempts = new Map();
  const manualEdits = new Map();
  const completedThisBatch = new Set();
  const pendingTraining = new Map();
  const normalTrainingRuntime = createGymRuntime();
  let normalIntent = null, normalActionId = 0, gymObserver = null, normalAccount = normalTrainingRuntime.readSelfAccount(document);
  const normalUncertainStats = new Set();
  // Overlapping responses cannot be assigned individually. Retain aggregate
  // evidence until it supports heuristic recovery or a new batch begins.
  let normalOverlap = null;
  function observeNormalOverlap(page) {
    if (!normalOverlap || !Number.isFinite(page.energy) || normalOverlap.before.energy - page.energy !== normalOverlap.cost) return;
    if ([...normalOverlap.stats].every(key => page.stats[key] > normalOverlap.before.stats[key])) normalOverlap = null;
  }
  function reportNormalUnresolved(intent, reason) {
    if (intent && diagnostics.isEnabled()) diagnostics.record('training', {
      stage: intent.executed || intent.heuristicCompleted ? 'settlement' : 'outcome', status: 'unresolved', reason,
      action: { stat: intent.key }, reportedGain: intent.executed ? intent.result?.reportedGain : undefined }, intent.correlation);
  }
  function syncNormalAccount() {
    const account = normalTrainingRuntime.readSelfAccount(document);
    if (account !== normalAccount) {
      normalIntent?.settlement.accountChanged(account);
      normalIntent = null; normalOverlap = null; normalUncertainStats.clear(); completedThisBatch.clear(); pendingTraining.clear();
      autoAttempts.clear(); manualEdits.clear(); lastObservedEnergy = batchEnergyLow = null;
      normalAccount = account; previousSignature = '';
    }
    return account;
  }
  let lastObservedEnergy = null;
  let batchEnergyLow = null;
  let updatingNative = false;
  let lastNativeData = null;
  let lastNativePlan = null;
  let lastNativePicks = null;
 
  function pageContext(page) {
    return JSON.stringify({ gym: page.gym?.id, energy: page.energy,
      happy: page.happy, stats: page.stats });
  }
 
  function statTile(key) {
    return document.querySelector(`#gymroot ul[class*="properties_"] > li[class*="${key}___"]`) ||
      document.querySelector(`#gymroot li[class*="${key}___"]`);
  }
 
  function findNativeCount(tile) {
    if (!tile) return null;
    const inputs = [...tile.querySelectorAll('input')].filter(el =>
      !el.disabled && !el.readOnly &&
      ['number', 'text', 'tel'].includes(el.type) &&
      !el.closest(`#${PANEL_ID}`));
    // If Torn changes to multiple count fields, do not risk populating the wrong one.
    return inputs.length === 1 ? inputs[0] : null;
  }
 
  function nativeCountValue(input) {
    const text = input?.value?.trim();
    if (!text || !/^\d+$/.test(text)) return null;
    const count = Number(text);
    return Number.isSafeInteger(count) && count <= 1500 ? count : null;
  }
 
  function fillCount(input, value) {
    // React-controlled input: use the native setter so its input handler can observe it.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) return false;
    updatingNative = true;
    try {
      setter.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      // No click, submit, train request or change of gym.
      return input.value === String(value);
    } finally {
      updatingNative = false;
    }
  }
 
  function trackTrainingCompletion(page) {
    observeNormalOverlap(page);
    // Measure net regeneration since the lowest reading, not just the latest tick.
    if (Number.isFinite(page.energy)) {
      if (!Number.isFinite(batchEnergyLow) || page.energy < lastObservedEnergy) batchEnergyLow = page.energy;
    }
    if (Number.isFinite(page.energy) &&
        page.energy - batchEnergyLow >= Math.max(20, 2 * (page.gym?.energy ?? 10))) {
      reportNormalUnresolved(normalIntent, 'snapshot');
      if (normalOverlap) {
        if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'outcome', status: 'unresolved', reason: 'reset' });
        normalOverlap = null;
      }
      batchEnergyLow = page.energy;
      completedThisBatch.clear();
      pendingTraining.clear();
      if (normalIntent && !normalIntent.executed) normalUncertainStats.add(normalIntent.key);
      normalIntent = null;
      autoAttempts.clear();
      manualEdits.clear();
    }
    if (Number.isFinite(page.energy)) lastObservedEnergy = page.energy;
 
    for (const [key, intent] of pendingTraining) {
      if (Date.now() - intent.at > 30000 && (!normalIntent || normalIntent.key !== key)) {
        if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'outcome', status: 'unresolved', action: { stat: key }, energyBefore: intent.before.energy, energyAfter: page.energy }, intent.correlation);
        pendingTraining.delete(key);
      }
    }
    if (!normalIntent) return;
    const intent = normalIntent, account = normalTrainingRuntime.readSelfAccount(document);
    if (account !== intent.account || document.querySelector('#gymroot') !== intent.root || page.gym?.id !== intent.gym) {
      if (account === intent.account && !intent.executed) normalUncertainStats.add(intent.key);
      if (account === intent.account) reportNormalUnresolved(intent, 'snapshot');
      intent.settlement.accountChanged(account === intent.account ? null : account);
      pendingTraining.delete(intent.key); normalIntent = null; return;
    }
    if (intent.settlement.checkTimeout(performance.now())) {
      if (!intent.executed) normalUncertainStats.add(intent.key);
      reportNormalUnresolved(intent, 'expired');
      pendingTraining.delete(intent.key); normalIntent = null; return;
    }
    if (intent.executed || intent.heuristicCompleted) return;
    const spent = intent.before.energy - page.energy;
    const partialEnergy = spent > 0 && spent < intent.cost && !!intent.result;
    if ((intent.heuristicOnly && spent === intent.cost || partialEnergy) && confirmedTraining(intent.before, page, intent.key)) {
      if (partialEnergy) { normalUncertainStats.add(intent.key); intent.heuristicOnly = true; intent.result = null; }
      intent.heuristicCompleted = true;
      completedThisBatch.add(intent.key); pendingTraining.delete(intent.key);
      autoAttempts.delete(intent.key); manualEdits.delete(intent.key);
      if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'outcome', status: 'estimated', source: 'native', reason: partialEnergy ? 'unknown-observation' : undefined,
        action: { stat: intent.key }, energyBefore: intent.before.energy, energyAfter: page.energy }, intent.correlation);
      return;
    }
    if (spent !== intent.cost || !intent.result) return;
    const accepted = intent.settlement.execution({ actionId: intent.id, account, stat: intent.key, gym: intent.gym,
      count: intent.count, energyUsed: intent.cost, fresh: true, at: performance.now(),
      resultId: 'native-result', reportedGain: intent.result.reportedGain });
    if (!accepted) return;
    intent.executed = true;
    completedThisBatch.add(intent.key); pendingTraining.delete(intent.key);
    autoAttempts.delete(intent.key); manualEdits.delete(intent.key);
    if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'outcome', status: 'accepted',
      action: { stat: intent.key }, reportedGain: intent.result.reportedGain, energyBefore: intent.before.energy, energyAfter: page.energy }, intent.correlation);
  }
 
  function updateGainLabel(key, page) {
    const tile = statTile(key);
    if (!tile) return;
    if (warStacking) { tile.removeAttribute('data-tga-gain'); return; }
    const input = findNativeCount(tile);
    const count = nativeCountValue(input);
    const gain = count === null ? null : previewGain(
      page.stats[key], page.happy, page.gym, key, count, perks?.factors ?? ZERO_PERKS);
    if (gain === null) {
      tile.removeAttribute('data-tga-gain');
      return;
    }
    const cost = count * page.gym.energy;
    const shortfall = cost > page.energy ? ' · exceeds available E' : '';
    tile.setAttribute('data-tga-gain',
      `Est. +${formatGain(gain)} ${ABBR[key]}${shortfall}`);
  }
 
  function hasTrainingData(page) {
    return Number.isFinite(page.energy) && selected().every(key => Number.isFinite(page.stats[key]));
  }

  function updateNativeCounts(page, plan, picks) {
    if (warStacking || !hasTrainingData(page)) {
      lastNativeData = lastNativePlan = lastNativePicks = null;
      autoAttempts.clear();
      nativeCounts = new WeakMap();
      for (const key of ALL_STATS) statTile(key)?.removeAttribute('data-tga-gain');
      return;
    }
    if (allowAnyTraining) {
      lastNativeData = page; lastNativePlan = plan; lastNativePicks = picks;
      autoAttempts.clear();
      for (const key of ALL_STATS) {
        const tile = statTile(key);
        if (tile?.hasAttribute?.('data-tga-gain')) tile.removeAttribute('data-tga-gain');
      }
      return;
    }
    lastNativeData = page;
    lastNativePlan = plan;
    lastNativePicks = picks;
    const scene = pageContext(page);
    for (const key of ALL_STATS) {
      const tile = statTile(key);
      const input = findNativeCount(tile);
      if (!input) {
        if (tile) tile.removeAttribute('data-tga-gain');
        continue;
      }
      const index = plan?.keys.indexOf(key) ?? -1;
      const suggested = index >= 0 ? plan.counts[index] : 0;
      const currentGymIsBest = !!page.gym && picks?.[key]?.id === page.gym.id;
      const independentLock = tile.classList.contains('tt-gym-locked') ||
        tile.querySelector('.tt-stat-checkbox')?.checked === true ||
        [...tile.classList].some(name => /^locked___/.test(name));
      const mayFill = !independentLock && !completedThisBatch.has(key) && !pendingTraining.has(key) &&
        suggested > 0 && currentGymIsBest &&
        !restricted.has(key) && !input.disabled && !input.readOnly;
      // Zero is a valid recommendation. Torn can retain manually entered counts
      // across page loads, so reset stale inputs when the plan recommends zero.
      const shouldZero = ((!allowAnyTraining && target[key] === 0) ||
        (completedThisBatch.has(key) && !(allowAnyTraining && manualEdits.has(key))) ||
        (plan && suggested === 0)) &&
        !independentLock && !input.disabled && !input.readOnly;
      const context = JSON.stringify({
        scene, target, suggested, allowed: mayFill, zeroExcluded: shouldZero,
        completed: completedThisBatch.has(key),
        factors: perks?.factors ?? ZERO_PERKS
      });
      // An edit made during an incomplete reading belongs to the first recovered scene.
      if (manualEdits.has(key) && manualEdits.get(key) === null) manualEdits.set(key, scene);
      if (!allowAnyTraining && manualEdits.get(key) && manualEdits.get(key) !== scene) {
        manualEdits.delete(key);
      }
      let history = nativeCounts.get(input);
      if (!history) {
        history = { context: null, manual: document.activeElement === input };
        nativeCounts.set(input, history);
      }
      if (history.context !== context || ((mayFill || shouldZero) && nativeCountValue(input) !== (shouldZero ? 0 : suggested))) {
        const recent = autoAttempts.get(key);
        const recentlyTried = recent?.context === context &&
          Date.now() - recent.at < 10000;
        const alreadyTried = recentlyTried &&
          (recent.input === input || recent.count >= 3);
        const activelyEditing = document.activeElement === input;
        if (!activelyEditing && !alreadyTried && (shouldZero || mayFill)) {
          const nextCount = shouldZero ? 0 : suggested;
          if (nativeCountValue(input) !== nextCount) {
            autoAttempts.set(key, { context, at: Date.now(), input,
              count: recentlyTried ? recent.count + 1 : 1 });
            if (fillCount(input, nextCount)) history.manual = false;
          }
        }
        history.context = context;
      }
      updateGainLabel(key, page);
    }
  }
 
  document.addEventListener('input', event => {
    if (updatingNative || !(event.target instanceof HTMLInputElement)) return;
    const tile = event.target.closest('li[class*="strength___"], li[class*="defense___"], li[class*="speed___"], li[class*="dexterity___"]');
    if (!tile || findNativeCount(tile) !== event.target) return;
    const key = ALL_STATS.find(k => tile.className.includes(`${k}___`));
    if (!key) return;
    const history = nativeCounts.get(event.target);
    if (history) history.manual = true;
    if (allowAnyTraining) manualEdits.set(key, lastNativeData ? pageContext(lastNativeData) : null);
    else manualEdits.delete(key);
    if (!allowAnyTraining) {
      autoAttempts.delete(key);
      if (history) history.context = null;
      scheduleRefresh();
    }
    if (lastNativeData) {
      updateGainLabel(key, lastNativeData);
    }
  }, true);
 
  document.addEventListener('focusout', event => {
    if (!allowAnyTraining && event.target instanceof HTMLInputElement &&
        event.target.closest('li[class*="strength___"], li[class*="defense___"], li[class*="speed___"], li[class*="dexterity___"]')) scheduleRefresh();
  }, true);

  let previousSignature = '';
  let refreshHandle = null;
  let restricted = new Set();
  // Keep ownership separate from Torn and TornTools so their own disabled states survive.
  const buttonsDisabledByAdvisor = new WeakMap();
  let observedGymRoot;
  let advisorDisabledMutations = new WeakMap();

  function nativeTrainUnavailable(control) {
    return !control || !!control.disabled || control.getAttribute?.('aria-disabled') === 'true';
  }
  function setAdvisorDisabled(control, disabled) {
    if (control.disabled === disabled) return;
    if ((control.tagName === 'BUTTON' || control.tagName === 'INPUT') && observedGymRoot?.contains?.(control)) {
      const changes = advisorDisabledMutations.get(control) || [];
      changes.push(control.getAttribute('disabled'));
      advisorDisabledMutations.set(control, changes);
    }
    control.disabled = disabled;
  }
 
  let protectedGymId = null;
  function protectTrainControls(page, best, canVerify) {
    protectedGymId = page.gym?.id ?? null;
    restricted = new Set();
    for (const key of ALL_STATS) {
      const tile = document.querySelector(`#gymroot ul[class*="properties_"] > li[class*="${key}___"]`) ||
        document.querySelector(`#gymroot li[class*="${key}___"]`);
      if (!tile) continue;
      const excluded = target[key] === 0;
      const betterElsewhere = canVerify && page.gym && best[key] &&
        best[key].dots[key] > page.gym.dots[key] + 0.00001;
      const block = warStacking || (!allowAnyTraining && !!(!page.gym || excluded || betterElsewhere));
      tile.classList.toggle('tga-blocked', block);
      if (block) restricted.add(key);
 
      // TornTools uses a real disabled button, not just a grey overlay. Do the same.
      // Leave TornTools' checkbox and saved preferences entirely under TornTools' control.
      const button = tile.querySelector('button.torn-btn') ||
        [...tile.querySelectorAll('button')].find(el => /^train$/i.test(el.textContent.trim()));
      if (!button) continue;
      if (block) {
        if (!buttonsDisabledByAdvisor.has(button)) {
          buttonsDisabledByAdvisor.set(button, { wasDisabled: button.disabled });
        }
        if (!button.disabled) setAdvisorDisabled(button, true);
      } else if (buttonsDisabledByAdvisor.has(button)) {
        const { wasDisabled } = buttonsDisabledByAdvisor.get(button);
        const ttLocked = tile.classList.contains('tt-gym-locked') ||
          tile.querySelector('.tt-stat-checkbox')?.checked === true;
        const nativeLocked = [...tile.classList].some(name => /^locked___/.test(name));
        const canTrain = page.gym && page.gym.dots[key] > 0 &&
          Number.isFinite(page.energy) && page.energy >= page.gym.energy;
        // Restore only buttons that were enabled before *we* disabled them.
        if (wasDisabled) buttonsDisabledByAdvisor.delete(button);
        else if (!ttLocked && !nativeLocked && canTrain) {
          if (button.disabled) setAdvisorDisabled(button, false);
          buttonsDisabledByAdvisor.delete(button);
        }
      }
    }
  }
 
  // Defense in depth for controls rebuilt during a Torn redraw. Do not intercept
  // TornTools' own checkbox, which remains independently user-controlled.
  document.addEventListener('click', event => {
    const control = event.target.closest?.('button, [role="button"]');
    const tile = control?.closest('li[class*="strength___"],li[class*="speed___"],li[class*="defense___"],li[class*="dexterity___"]');
    if (!tile) return;
    const key = ALL_STATS.find(stat => tile.className.includes(`${stat}___`));
    if (!key) return;
    syncNormalAccount();
    const train = /^train$/i.test((control?.textContent || control?.value || '').trim());
    const liveGym = train && !warStacking && !allowAnyTraining ? readCurrentPage().gym : null;
    const identityBlocked = train && !warStacking && !allowAnyTraining &&
      (!liveGym || liveGym.id !== protectedGymId);
    if (warStacking || restricted.has(key) || identityBlocked) {
      if (identityBlocked) scheduleRefresh();
      if (diagnostics.isEnabled() && event.isTrusted && control?.tagName === 'BUTTON' && /^train$/i.test(control.textContent.trim()))
        diagnostics.record('training', { stage: 'authorization', status: 'rejected', reason: warStacking ? 'war-stacking' : 'advisor-restriction', action: { stat: key } }, normalCorrelation ?? diagnostics.nextCorrelationId());
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // Only clicking an enabled Train button creates a candidate completion.
    // Neither a click nor a success banner is enough without E and stat changes.
    if (control?.tagName === 'BUTTON' && !control.disabled &&
        /^train$/i.test(control.textContent.trim())) {
      const before = readCurrentPage();
      if (Number.isFinite(before.energy) && Number.isFinite(before.stats[key])) {
        const correlation = diagnostics.isEnabled() ? (normalCorrelation ?? diagnostics.nextCorrelationId()) : undefined;
      if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'dispatch', status: 'started', action: { stat: key, gym: before.gym, count: nativeCountValue(findNativeCount(tile)) }, energyBefore: before.energy, valuesBefore: before.stats, happinessBefore: before.happy }, correlation);
      if (event.isTrusted && !nativeTrainUnavailable(control) && !tile.classList.contains('tt-gym-locked') &&
          ![...tile.classList].some(name => /^locked___/.test(name))) {
        const queued = gymObserver?.takeRecords?.() || [];
        if (queued.length) handleGymMutations(queued);
        const account = syncNormalAccount(), root = document.querySelector('#gymroot');
        trackTrainingCompletion(before);
        const count = nativeCountValue(findNativeCount(tile)), gym = before.gym?.id, cost = count * before.gym?.energy;
        const overlap = normalIntent && !normalIntent.executed && !normalIntent.heuristicCompleted &&
          !(normalIntent.ambiguityObserved && normalIntent.before.energy - before.energy === normalIntent.cost);
        if (overlap) {
          normalUncertainStats.add(normalIntent.key); normalUncertainStats.add(key);
          normalOverlap = { before: normalIntent.before, gym: normalIntent.gym, cost: normalIntent.cost, stats: new Set([normalIntent.key]) };
        }
        if (normalOverlap && Number.isSafeInteger(cost) && cost > 0) {
          normalOverlap.stats.add(key);
          normalUncertainStats.add(key);
          normalOverlap.cost += cost;
        }
        if (normalIntent) {
          normalIntent.settlement.begin({ actionId: normalIntent.id + 1, account: normalIntent.account });
          if (diagnostics.isEnabled()) diagnostics.record('training', { stage: normalIntent.executed || normalIntent.heuristicCompleted ? 'settlement' : 'outcome', status: 'unresolved', action: { stat: normalIntent.key }, reportedGain: normalIntent.result?.reportedGain }, normalIntent.correlation);
          pendingTraining.delete(normalIntent.key); normalIntent = null;
        }
        const settlement = normalTrainingRuntime.createTrainingSettlement(), id = ++normalActionId;
        if (!normalOverlap && account && root && count > 0 && Number.isSafeInteger(cost) && cost > 0 && Number.isSafeInteger(before.stats[key]) &&
            settlement.begin({ actionId: id, account, gym, stat: key, count, energyUsed: cost,
              beforeInteger: String(before.stats[key]), startedAt: performance.now() })) {
          const heuristicOnly = normalUncertainStats.has(key);
          normalIntent = { id, account, root, key, gym, count, cost, settlement, before, correlation,
            capture: normalTrainingRuntime.captureNativeResult(root, key), result: null, executed: false, heuristicOnly };
          pendingTraining.set(key, { before, at: Date.now(), correlation });
        } else if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'outcome', status: 'unresolved', action: { stat: key } }, correlation);
      }
      }
      else if (event.isTrusted && diagnostics.isEnabled()) {
        const correlation = normalCorrelation ?? diagnostics.nextCorrelationId();
        diagnostics.record('training', { stage: 'dispatch', status: 'started', action: { stat: key } }, correlation);
        diagnostics.record('training', { stage: 'outcome', status: 'unresolved', action: { stat: key } }, correlation);
      }
    }
  }, true);
 
  function paint(panel, data, best, verified, currentConflict) {
    const { stats, energy, happy, gym } = data;
    const keys = selected();
    panel.querySelector('.tga-meta').innerHTML = `${gym ? `${gym.name} · ${gym.energy} E/train` : 'Gym not recognized'} · <b>${Number.isFinite(energy) ? energy : '?'} E available</b>`;
    if (data.happyEstimated) {
      panel.querySelector('.tga-meta').insertAdjacentText('beforeend', ' · Happy unavailable · estimating at 5,025');
    }
    panel.querySelector('.tga-targets').textContent = keys.map(k => `${target[k]}% ${ABBR[k]}`).join(' · ');
    panel.querySelector('.tga-perks').textContent =
      (perks ? 'Perks: ' + keys.map(k => `${ABBR[k]} ×${perks.factors[k].toFixed(3)}`).join(' ') :
        'Perks not loaded') + (perkError ? ' · ' + perkError : '');
    const present = hasTrainingData(data);
    const grid = panel.querySelector('.tga-grid');
    grid.style.setProperty('--tga-columns', String(keys.length));
    const alloc = panel.querySelector('.tga-alloc');
    if (!present) {
      grid.textContent = '';
      alloc.textContent = 'Waiting for visible battle stats and energy.';
      updateNativeCounts(data, null, null);
      return;
    }
    const shares = proportions(stats, keys);
    grid.innerHTML = keys.map(k => {
      const pct = shares[k] * 100;
      return `<div class="tga-stat"><div>${k[0].toUpperCase() + k.slice(1)}</div>
        <strong>${pct.toFixed(2)}%</strong><div class="tga-track"><div style="background:${COLORS[k]};width:${Math.min(100, pct / target[k] * 100)}%"></div></div></div>`;
    }).join('');
    if (warStacking) {
      alloc.textContent = '';
      updateNativeCounts(data, null, null);
      return;
    }
    if (!gym || currentConflict || !Number.isFinite(happy)) {
      alloc.textContent = 'Training recommendation unavailable.';
      updateNativeCounts(data, null, null);
      return;
    }
    const picks = Object.fromEntries(keys.map(k => [k, verified ? best[k] : gym.dots[k] > 0 ? gym : null]));
    const plan = planTrains(stats, happy, energy, picks, perks?.factors ?? ZERO_PERKS, completedThisBatch);
    if (plan && diagnostics.isEnabled()) {
      const correlation = normalCorrelation = diagnostics.nextCorrelationId();
      diagnostics.record('normal_input', { stats, happiness: happy, happinessEstimated: data.happyEstimated, energy, targets: target, perks: perks?.factors ?? ZERO_PERKS, gyms: picks }, correlation);
      for (let i = 0; i < plan.keys.length; i++) {
        const stat = plan.keys[i], count = plan.counts[i], selectedGym = picks[stat];
        diagnostics.record('decision', { status: 'candidate', phase: 'normal',
          action: { stat, gym: selectedGym, count, cost: selectedGym ? count * selectedGym.energy : undefined },
          estimatedGain: previewGain(stats[stat], happy, selectedGym, stat, count, perks?.factors ?? ZERO_PERKS) }, correlation);
      }
    }
    if (!plan) { alloc.textContent = 'Training allocation unavailable.'; updateNativeCounts(data, null, null); return; }
    if (!plan.used) {
      alloc.textContent = keys.every(k => completedThisBatch.has(k))
        ? 'Suggested trains completed. Waiting for new energy.'
        : 'Not enough energy to train.';
      updateNativeCounts(data, plan, picks);
      return;
    }
    alloc.innerHTML = plan.keys.map((k, i) => {
      const count = plan.counts[i];
      const where = verified && picks[k]?.id !== gym.id && count > 0 ? ` <small>(${picks[k].name})</small>` : '';
      const done = completedThisBatch.has(k) ? ' <small>(done)</small>' : '';
      return `<span>${ABBR[k]} <b>${count} trains</b>${where}${done}</span>`;
    }).join('') + (plan.unused ? `<small>${plan.unused} E unused</small>` : '');
    updateNativeCounts(data, plan, picks);
  }
 
  let unrecognizedGymReported = false;
  function refresh() {
    refreshDiagnosticAccount();
    syncNormalAccount();
    if (document.hidden) return;
    const panel = createPanel();
    if (!panel) return;
    const data = readCurrentPage();
    if (!data.gym && diagnostics.isEnabled()) {
      if (!unrecognizedGymReported) diagnostics.record('lifecycle', { status: 'unavailable', reason: 'identity' });
      unrecognizedGymReported = true;
    } else unrecognizedGymReported = false;
    trackTrainingCompletion(data);
    const scan = scanUnlocked(data.gym);
    renderMembershipAlerts(panel, scan.alerts);
    renderWarStackingNotice(panel);
    const best = scan.verified ? bestGyms(scan.gyms) : {};
    const signature = JSON.stringify({ data, target,
      perkFactors: perks?.factors ?? null, perkError,
      completed: [...completedThisBatch].sort(), allowAnyTraining, warStacking,
      unlocked: scan.verified ? [...scan.gyms].sort((a,b) => a-b) : null, currentConflict: scan.currentConflict });
    protectTrainControls(data, best, scan.verified);
    if (signature === previousSignature && panel.querySelector('.tga-targets').textContent) {
      updateNativeCounts(data, lastNativePlan, lastNativePicks);
      return;
    }
    previousSignature = signature;
    paint(panel, data, best, scan.verified, scan.currentConflict);
  }
 
  function scheduleRefresh() {
    if (refreshHandle) return;
    refreshHandle = setTimeout(() => { refreshHandle = null; refresh(); }, 120);
  }
 
  function isRelevantGymMutation(record) {
    const node = record.target.nodeType === 1 ? record.target : record.target.parentElement;
    if (node?.closest?.(`#${PANEL_ID}, #tga-membership-alert, #tga-war-stacking-alert`)) return false;
    if (record.type === 'attributes' && (record.attributeName === 'disabled' || record.attributeName === 'aria-disabled')) {
      if (record.attributeName === 'disabled') {
        const changes = advisorDisabledMutations.get(node);
        if (changes?.length && changes[0] === record.oldValue) {
          changes.shift();
          if (!changes.length) advisorDisabledMutations.delete(node);
          return false;
        }
      }
      return false;
    }
    if (record.type === 'attributes' && record.attributeName === 'class') {
      if (node?.matches?.('button[class*="gymButton___"]')) return true;
      if (!node?.matches?.('li[class*="strength___"],li[class*="defense___"],li[class*="speed___"],li[class*="dexterity___"]')) return false;
      const relevant = text => (text || '').split(/\s+/).filter(name => name === 'tt-gym-locked' || /^locked___/.test(name)).sort().join(' ');
      return relevant(record.oldValue) !== relevant(node.getAttribute('class'));
    }
    return true;
  }

  function handleGymMutations(records) {
    if (normalIntent) {
      const intent = normalIntent;
      if (normalTrainingRuntime.readSelfAccount(document) !== intent.account || document.querySelector('#gymroot') !== intent.root) {
        if (normalTrainingRuntime.readSelfAccount(document) === intent.account && !intent.executed) normalUncertainStats.add(intent.key);
        if (normalTrainingRuntime.readSelfAccount(document) === intent.account) reportNormalUnresolved(intent, 'snapshot');
        intent.settlement.accountChanged(null); pendingTraining.delete(intent.key); normalIntent = null;
      } else {
        const evidence = intent.capture?.evaluate(records) || { status: 'stale' };
        if (evidence.status === 'fresh' && !intent.heuristicOnly) intent.result = evidence;
        else if (evidence.status === 'ambiguous' || evidence.status === 'contradictory') {
          normalUncertainStats.add(intent.key);
          const current = normalTrainingRuntime.nativeResult(intent.root);
          if (current.status === 'present') normalUncertainStats.add(current.stat);
          if (evidence.status === 'ambiguous' && !intent.executed && current.status === 'present' && current.stat === intent.key) {
            if (!intent.ambiguityObserved) {
              intent.result = null; intent.heuristicOnly = true; intent.ambiguityObserved = true;
              scheduleRefresh();
            }
          } else {
            if (evidence.status === 'contradictory' && intent.executed) intent.settlement.execution({ actionId: intent.id,
              account: intent.account, stat: evidence.stat, gym: intent.gym, count: intent.count, energyUsed: intent.cost,
              fresh: true, at: performance.now(), resultId: 'native-result', reportedGain: evidence.reportedGain });
            if (intent.executed || intent.heuristicCompleted) completedThisBatch.delete(intent.key);
            if (diagnostics.isEnabled()) diagnostics.record('training', { stage: intent.executed || intent.heuristicCompleted ? 'settlement' : 'outcome', status: 'unresolved', action: { stat: intent.key }, reportedGain: intent.result?.reportedGain }, intent.correlation);
            pendingTraining.delete(intent.key); normalIntent = null;
          }
        }
      }
    }
    let relevant = false;
    for (const record of records) if (isRelevantGymMutation(record)) relevant = true;
    if (relevant) {
      scheduleRefresh();
    }
  }

  function flushDiagnosticLifecycle() {
    refreshDiagnosticAccount();
    const bridge = diagnosticBridge, epoch = diagnosticEpoch;
    if (!bridge) return;
    void (async () => {
      // At most the bounded 500-event buffer can be pending at the boundary.
      for (let i = 0; i < 5 && epoch === diagnosticEpoch; i++) {
        const status = bridge.status();
        if (!status.pending && !status.writing) break;
        if (!(await bridge.flush())) break;
      }
      if (epoch === diagnosticEpoch) diagnosticChanged();
    })();
  }
  function reconcileDiagnosticLifecycle() {
    refreshDiagnosticAccount();
    const bridge = diagnosticBridge, epoch = diagnosticEpoch;
    if (!bridge) return;
    void bridge.reconcile().then(() => { if (epoch === diagnosticEpoch) diagnosticChanged(); });
  }
  function installDiagnosticLifecycle() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flushDiagnosticLifecycle(); else reconcileDiagnosticLifecycle();
      scheduleRefresh();
    });
    window.addEventListener('pagehide', flushDiagnosticLifecycle);
    window.addEventListener('pageshow', () => {
      reconcileDiagnosticLifecycle();
    });
  }

  const style = document.createElement('style');
  style.textContent = `
    #tga-membership-alert,#tga-war-stacking-alert{box-sizing:border-box;background:#292217;color:#ffe4a3;border:1px solid #aa7927;
      border-radius:5px;padding:8px 12px;margin:7px 0;font:13px/1.4 Arial,sans-serif;overflow-wrap:anywhere}
    #tga-membership-alert strong,#tga-war-stacking-alert strong{display:block;color:#ffca66}
    #${PANEL_ID}{box-sizing:border-box;background:#202224;color:#ececec;border:1px solid #3a3d40;
      border-radius:5px;padding:9px 12px;margin:7px 0;font:13px/1.4 Arial,sans-serif}
    #${PANEL_ID} *{box-sizing:border-box}
    #${PANEL_ID} .tga-head{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center;gap:8px}
    #${PANEL_ID} .tga-head strong{font-size:13px;min-width:0}
    #${PANEL_ID} .tga-head .tga-meta{text-align:center;white-space:nowrap;margin:0}
    #${PANEL_ID} .tga-settings{position:relative;justify-self:end}
    #${PANEL_ID} .tga-settings summary{cursor:pointer;color:#b5bcc5;font-size:12px;list-style:none;user-select:none}
    #${PANEL_ID} .tga-settings summary::before{content:'⚙ ';font-size:12px}
    #${PANEL_ID} .tga-settings summary::-webkit-details-marker{display:none}
    #${PANEL_ID} .tga-form{position:absolute;right:0;top:25px;width:270px;max-width:80vw;z-index:10;
      background:#24272a;border:1px solid #656d76;border-radius:5px;padding:10px;box-shadow:0 7px 24px #0009;max-height:75vh;overflow-y:auto}
    #${PANEL_ID} .tga-fields{display:grid;gap:6px}
    #${PANEL_ID} .tga-field{display:grid;grid-template-columns:17px 1fr 57px 12px;align-items:center;gap:7px;cursor:pointer}
    #${PANEL_ID} .tga-field input[type=number]{width:100%;background:#181a1c;color:#f5f5f5;border:1px solid #59626b;border-radius:3px;padding:4px}
    #${PANEL_ID} .tga-override{display:flex;align-items:center;gap:7px;margin-top:10px;cursor:pointer;font-size:12px}
    #${PANEL_ID} .tga-override input{cursor:pointer}
    #${PANEL_ID} .tga-override-note{display:block;font-size:11px;color:#aeb8c2;margin:3px 0 6px}
    #${PANEL_ID} .tga-key-row{display:flex;flex-wrap:wrap;align-items:end;gap:5px;margin-top:10px}
    #${PANEL_ID} .tga-key-row label{flex:1 1 100%;font-size:11px;color:#b5bcc5}
    #${PANEL_ID} .tga-api-key{background:#181a1c;color:#fff;padding:5px;width:100%;margin-top:3px;border:1px solid #59626b}
    #${PANEL_ID} .tga-action-status{flex-basis:100%;font-size:11px;color:#b5bcc5}
    #${PANEL_ID} .tga-key-row a{color:#a9c8f2}
    #${PANEL_ID} .tga-key-status{flex-basis:100%;font-size:11px;color:#b5bcc5}
    #${PANEL_ID} .tga-key-row button{background:#373f49;color:#fff;border:1px solid #657180;border-radius:4px;padding:4px 8px;cursor:pointer}
    #${PANEL_ID} .tga-diagnostics{border-top:1px solid #3a3d40;margin-top:12px;padding-top:8px}
    #${PANEL_ID} .tga-diagnostics strong{font-size:12px}
    #${PANEL_ID} .tga-diag-count{font-size:11px;color:#b5bcc5}
    #${PANEL_ID} .tga-diagnostics .tga-actions{flex-wrap:wrap}
    #${PANEL_ID} .tga-diagnostics button{background:#373f49;color:#fff;border:1px solid #657180;border-radius:4px;padding:4px 8px;cursor:pointer}
    #${PANEL_ID} .tga-diagnostics button:disabled{opacity:.55;cursor:default}
    #${PANEL_ID} .tga-diag-json{box-sizing:border-box;width:100%;height:100px;background:#181a1c;color:#f5f5f5;border:1px solid #59626b;resize:vertical}
    #${PANEL_ID} .tga-version{display:block;color:#aeb8c2;font-size:10px;margin-top:8px}
    #${PANEL_ID} .tga-actions{display:flex;align-items:center;gap:8px;margin-top:10px}
    #${PANEL_ID} .tga-save{background:#373f49;color:white;border:1px solid #657180;border-radius:4px;padding:4px 13px;cursor:pointer}
    #${PANEL_ID} .tga-error{color:#ff8d8d;font-size:11px}
    #${PANEL_ID} .tga-meta,#${PANEL_ID} .tga-targets,#${PANEL_ID} .tga-perks{color:#b5bcc5;font-size:12px}
    #${PANEL_ID} .tga-summary{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:3px 16px;margin:5px 0 8px}
    #${PANEL_ID} .tga-targets{flex:0 1 auto}
    #${PANEL_ID} .tga-perks{flex:0 1 auto;margin-left:auto;text-align:right}
    #${PANEL_ID} .tga-grid{display:grid;grid-template-columns:repeat(var(--tga-columns,3),minmax(0,1fr));gap:10px;margin-bottom:7px}
    #${PANEL_ID} .tga-stat strong{font-size:17px}
    #${PANEL_ID} .tga-track{height:5px;background:#42464a;border-radius:5px;overflow:hidden;margin-top:5px}
    #${PANEL_ID} .tga-track>div{height:100%;border-radius:5px}
    #${PANEL_ID} .tga-alloc{display:flex;flex-wrap:wrap;gap:5px 16px;border-top:1px solid #3a3d40;padding-top:8px}
    #${PANEL_ID} [hidden]{display:none!important}
    #${PANEL_ID} button:focus-visible{outline:2px solid #b2dfba;outline-offset:2px}
    #${PANEL_ID} .tga-alloc small{font-size:11px;color:#a9b2bd}
    /* CSS-generated previews avoid replacing any React-managed gym children. */
    #gymroot li[data-tga-gain]{position:relative;padding-bottom:23px!important}
    #gymroot li[data-tga-gain]:not(.tt-gym-locked):not(.tga-blocked)::after{
      content:attr(data-tga-gain);position:absolute;left:9px;right:9px;bottom:4px;
      color:#b2dfba;font:11px/1.3 Arial,sans-serif;text-align:center;pointer-events:none;
      white-space:nowrap;overflow:hidden;text-overflow:ellipsis
    }
    /* Dim the entire stat tile while disabling its real Train button. */
    #gymroot li.tga-blocked{filter:grayscale(1)!important;opacity:.38!important;cursor:not-allowed}
    #gymroot li.tga-blocked button{cursor:not-allowed!important}
    #gymroot li.tga-blocked input.tt-stat-checkbox{cursor:pointer!important}
    @media(max-width:620px){
      #${PANEL_ID} .tga-head{grid-template-columns:minmax(0,1fr) auto auto}
      #${PANEL_ID} .tga-head .tga-meta{grid-column:1 / -1;grid-row:2;text-align:center;white-space:normal}
      #${PANEL_ID} .tga-grid{gap:5px}
      #${PANEL_ID} .tga-stat strong{font-size:14px}
    }
  `;
  document.head.appendChild(style);
  refresh();
  if (/^[a-z0-9]{16}$/i.test(activeKey())) loadPerks();
  else { perkError = keyReadFailed ? 'Saved API key could not be read' : 'Perks unavailable: API key not connected'; refresh(); }
  setInterval(() => {
    if (!document.hidden && /^[a-z0-9]{16}$/i.test(activeKey())) loadPerks();
  }, PERK_REFRESH_MS);
  const observer = gymObserver = new MutationObserver(records => {
    handleGymMutations(records);
    observeGymRoot();
  });
  function observeGymRoot() {
    const root = document.querySelector('#gymroot');
    if (root === observedGymRoot) return;
    observedGymRoot = root;
    advisorDisabledMutations = new WeakMap();
    observer.disconnect();
    const options = { childList: true, characterData: true, subtree: true, attributes: true,
      attributeFilter: ['aria-valuenow', 'aria-valuemax', 'aria-valuetext', 'aria-label', 'title'] };
    observer.observe(document.body, options);
    if (root) observer.observe(root, { ...options, attributeOldValue: true, attributeFilter: [...options.attributeFilter, 'class', 'disabled', 'aria-disabled'] });
  }
  observeGymRoot();
  document.addEventListener('change', event => {
    if (event.target?.matches?.('#gymroot .tt-stat-checkbox')) {
      scheduleRefresh();
    }
  }, true);
  installDiagnosticLifecycle();
})();
