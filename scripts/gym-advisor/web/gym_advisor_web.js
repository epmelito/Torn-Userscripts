// ==UserScript==
// @name         Likidy's Gym Advisor
// @namespace    local.torn.gym.ratio
// @version      0.9.0
// @description  Gym training advisor with stat ratios, Nice merit beta, gain estimates, membership alerts and war stacking protection.
// @match        https://www.torn.com/gym.php*
// @match        https://www.torn.com/loader.php?sid=gym*
// @connect      api.torn.com
// @grant        GM_xmlhttpRequest
// @run-at       document-idle
// ==/UserScript==
 
(() => {
  'use strict';
 
  // BEGIN GENERATED NICE ENGINE
  function createNiceRuntime() {
    const factories = {
      './diagnostics': (module, require) => {
        'use strict';

        // Contracts intentionally contain no free-form messages, URLs, headers or API bodies.
        const number = 'number', bool = 'boolean';
        const enumOf = (...values) => values;
        const stat = { kind: enumOf('native', 'precise'), value: 'decimal', protected: bool };
        const stats = { strength: stat, speed: stat, defense: stat, dexterity: stat };
        const numbers = { strength: number, speed: number, defense: number, dexterity: number };
        const gymNames = enumOf('Premier Fitness', 'Average Joes', "Woody's Workout", 'Beach Bods', 'Silver Gym',
          'Pour Femme', 'Davies Den', 'Global Gym', 'Knuckle Heads', 'Pioneer Fitness', 'Anabolic Anomalies',
          'Core', 'Racing Fitness', 'Complete Cardio', 'Legs, Bums and Tums', 'Deep Burn', 'Apollo Gym',
          'Gun Shop', 'Force Training', "Cha Cha's", 'Atlas', 'Last Round', 'The Edge', "George's", 'Balboas Gym',
          'Frontline Fitness', 'Gym 3000', 'Mr. Isoyamas', 'Total Rebound', 'Elites', 'The Sports Science Lab',
          'Fight Club', 'Jail Gym');
        const gym = { id: number, name: gymNames, energy: number, available: bool, dots: numbers };
        const limits = { maxWork: number, maxBytes: number, maxSessions: number, maxAssignments: number,
          targetWork: number, estimatorWork: number, assignments: number, transitionWork: number,
          localWork: number, localBytes: number, handoffs: number, perStat: number };
        const plannerInput = { source: enumOf('calculated', 'previously-calculated'), stats, gyms: [gym], perks: numbers, happiness: number, naturalHappinessMax: number,
          sessionEnergy: number, available: number, activeGym: number, recalculate: bool,
          limits: { budget: limits, selection: limits, local: limits } };
        const target = { lower: number, upper: number, count69: number, count420: number, energy: number, unchanged: bool };
        const scenario = { scenario: enumOf('nominal', 'negative-bias', 'positive-bias', 'increased-variation'), p: number, score: number, spent: number, outsideProbability: number };
        const statName = enumOf('strength', 'speed', 'defense', 'dexterity');
        const profile = { stat: statName, count69: number, count420: number };
        const limitEvidence = { solverStatus: enumOf('limit', 'search-limit', 'unresolved', 'unavailable'), status: enumOf('limit', 'search-limit', 'partial', 'complete', 'evaluated', 'estimated', 'selective'), reason: enumOf('work', 'memory', 'solver', 'planning-budget', 'transition-work', 'local-budget', 'allocations', 'profiles', 'intervals', 'blocks', 'group-limit', 'eligibility-limit', 'envelope-limit', 'target-blocks', 'target-work', 'target-intervals', 'target-limit', 'allocation-limit'), screenWork: number, screenBytes: number, unvisitedAllocations: number, prunedCandidates: number, rejectedFirstTrain: number, work: number, estimatedBytes: number, numericalWork: number, numericalBytes: number, attemptedWork: number, attemptedBytes: number, limitedPasses: number, evaluated: number, allocationCount: number, targetWorkUsed: number, estimatorWorkUsed: number, assignmentsVisited: number, exhausted: bool };
        const action = { stat: enumOf('strength', 'speed', 'defense', 'dexterity'), gym, count: number, cost: number };
        const contracts = {
          environment: { version: 'version', platform: enumOf('web', 'pda'), mode: enumOf('normal', 'nice') },
          settings: { mode: enumOf('normal', 'nice'), enabled: bool, manualOverride: bool, warStacking: bool, sessionEnergy: number, targets: numbers },
          planner_input: plannerInput,
          state: { stats: numbers, happiness: number, happinessEstimated: bool, energy: number, gym },
          normal_input: { stats: numbers, happiness: number, happinessEstimated: bool, energy: number, targets: numbers, perks: numbers, gyms: { strength: gym, speed: gym, defense: gym, dexterity: gym } },
          decision: { status: 'code', phase: 'code', action, targets: { strength: target, speed: target, defense: target, dexterity: target },
            estimatedRemainingEnergy: number, estimatedGain: number, observedGain: number, durationMs: number, cache: enumOf('fresh', 'retained', 'global', 'local'), immediateEnergy: number, conditionalModeledSpend: number, localConditionalModeledSpend: number,
            evidenceKind: enumOf('covered', 'covered-continuation', 'numerical', 'precision-handoff', 'progression'),
            gainBasis: enumOf('nominal-lower-input'), scenarios: [scenario], source: enumOf('calculated', 'previously-calculated'),
            assignment: { profiles: [profile], order: [{ stat: statName }], stat: statName, target: { lower: number, upper: number }, complete: bool, tier: number, routeStatus: enumOf('supported', 'conditional', 'partial'), fixedEnergy: number, reservedEnergy: number },
            localLimit: limitEvidence, globalLimit: limitEvidence, selectionLimit: limitEvidence, detailLimit: limitEvidence, selectiveCoverage: bool,
            budgetUsed: limits, budgetLimit: limits, exhausted: bool, conditional: bool },
          training: { stage: enumOf('authorization', 'dispatch', 'outcome', 'settlement'), status: 'code', reason: 'code', source: enumOf('previously-observed', 'native'), action, statsBefore: stats, statsAfter: stats,
            estimatedGain: number, observedGain: number, reportedGain: 'decimal', energyBefore: number, energyAfter: number, valuesBefore: numbers, valuesAfter: numbers, happinessBefore: number, happinessAfter: number },
          precision: { stage: enumOf('acquisition', 'invalidation'), status: 'code', reason: 'code', stats },
          lifecycle: { status: 'code', reason: 'code', previousCorrelationId: number },
          recovery: { status: enumOf('covered-in-model', 'observed-precision-required-after-batch', 'conditional-continuation', 'unresolved-on-miss', 'candidate', 'insufficient-energy', 'limit', 'search-limit', 'unresolved', 'evaluated', 'already-qualified', 'protected', 'outside-model', 'precision-needed', 'unknown-perk', 'no-eligible-action', 'horizon-exhausted', 'no-target-intervals'), localStatus: enumOf('limit', 'evaluated', 'unresolved', 'already-qualified', 'protected', 'outside-model', 'precision-needed', 'unknown-perk', 'no-eligible-action', 'horizon-exhausted', 'no-target-intervals'), limit: limitEvidence, optimisticAllocationLowerBound: number, outOfGrid: number, action, targets: { strength: target, speed: target, defense: target, dexterity: target }, conditional: bool },
          api: { selection: enumOf('key', 'basic', 'gym', 'perks', 'log'), durationMs: number,
            cache: enumOf('hit', 'miss', 'stale', 'none'), status: enumOf('success', 'failure'),
            error: enumOf('network', 'timeout', 'abort', 'http', 'api', 'invalid', 'unknown'), httpStatus: number, apiCode: number },
          onboarding: { status: enumOf('unverified', 'validating', 'compatible', 'insufficient', 'invalid', 'temporary', 'obsolete'), mode: enumOf('normal', 'nice'), replacement: bool },
          calculation: { durationMs: number, budgetUsed: limits, budgetLimit: limits, exhausted: bool, status: 'code' }
        };

        function copy(value, schema) {
          if (value == null) return undefined;
          if (schema === number) return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
          if (schema === bool) return typeof value === 'boolean' ? value : undefined;
          if (schema === 'decimal') return typeof value === 'string' && /^\d{1,20}(?:\.\d{1,20})?$/.test(value) ? value : undefined;
          if (schema === 'version') return typeof value === 'string' && /^\d{1,5}(?:\.\d{1,5}){0,2}(?:-[a-zA-Z0-9.]{1,30})?$/.test(value) ? value : undefined;
          // Codes are controlled vocabulary, never arbitrary caller-supplied error text.
          if (schema === 'code') return typeof value === 'string' && /^(candidate|qualified|unavailable|unknown|unknown-observation|insufficient-energy|precision-required|search-limit|limit|supported|unresolved|success|failure|progression|global|local|blocked|allowed|pending|invalidated|acquired|recoverable|unrecoverable|precision|estimated|obsolete|expired|confirmed|rejected|consumed|started|manual|active|suspended|resumed|disabled|enabled|reset|identity|membership|snapshot|training|permission|stale|cache-hit|cache-miss|accepted|missing-live-state|training-outcome-unresolved|awaiting-training-outcome|evidence-expired|acquisition-failed|permissions-unverified|account-unverified|perks-unverified|gyms-unverified|missing-api-key|fresh|retained|outcome|native|untrusted|authorization|unavailable-control|mode-change|user|limit-exhausted|normal|war-stacking|advisor-restriction)$/.test(value) ? value : undefined;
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


        // Only summarize public planner result fields; no working tables or free-form text.
        function recordPlannerDecision(diagnostics, result, input, correlation, source, cache, durationMs, estimatedGain) {
          const rec = result?.recommendation, plan = result?.plan, local = result?.detail?.local;
          const localLimit = local && { ...local.limit, status: local.status, work: local.work,
            estimatedBytes: local.estimatedBytes, numericalWork: local.numericalWork, numericalBytes: local.numericalBytes,
            solverStatus: local.limit?.status, exhausted: local.status === 'limit' };
          const globalLimit = result?.search && { ...result.search, status: result.search.status,
            exhausted: result.search.exhausted === true || result.search.status === 'limit' };
          const selection = result?.selection ?? (result?.coverage ? result : undefined);
          const detailLimit = result?.detail?.status === 'limit' ? result.detail :
            result?.status === 'limit' ? { status: result.status, reason: result.reason } : undefined;
          const selectionLimit = selection && { ...selection.coverage, status: selection.status, reason: selection.reason,
            exhausted: selection.status === 'limit' ? true : selection.coverage?.exhausted };
          const profiles = Array.isArray(plan?.profiles) && plan.profiles.length === 4 ? plan.profiles.map((value, i) => {
            const m = typeof value === 'string' && /^(\d{1,3}),(\d{1,3})$/.exec(value);
            return m ? { stat: ['strength', 'speed', 'defense', 'dexterity'][i], count69: Number(m[1]), count420: Number(m[2]) } : null;
          }) : undefined;
          const path = rec?.supportingEvidence?.path;
          const assignment = result?.phase === 'global' && plan ? { profiles, order: plan.order?.map(stat => ({ stat })),
            stat: plan.stat, target: Array.isArray(plan.target) ? { lower: plan.target[0], upper: plan.target[1] } : undefined,
            complete: plan.complete, tier: plan.tier, routeStatus: path?.status, fixedEnergy: path?.fixedEnergy,
            reservedEnergy: path?.reservedEnergy } : undefined;
          const exhausted = result?.status === 'limit' || result?.status === 'search-limit' ||
            localLimit?.exhausted === true || globalLimit?.exhausted === true || selectionLimit?.exhausted === true;
          diagnostics.record('decision', { status: result?.status, phase: result?.phase, cache, source,
            action: rec?.action && { ...rec.action, stat: rec.stat },
            targets: result?.phase === 'global' ? undefined : plan?.targets, assignment,
            estimatedRemainingEnergy: result?.estimatedRemainingEnergy, estimatedGain, gainBasis: estimatedGain !== undefined ? 'nominal-lower-input' : undefined, immediateEnergy: rec?.immediateEnergy,
            conditionalModeledSpend: rec?.conditionalModeledSpend, localConditionalModeledSpend: rec?.localConditionalModeledSpend,
            scenarios: rec?.supportingEvidence?.candidate?.conditionalEvidence ?? rec?.supportingEvidence?.conditionalEvidence,
            evidenceKind: rec?.supportingEvidence?.kind ?? rec?.supportingEvidence?.candidate?.kind,
            budgetUsed: result?.budget?.used, budgetLimit: input?.limits?.budget, durationMs, exhausted,
            localLimit, globalLimit, selectionLimit, detailLimit, selectiveCoverage: selection?.coverage?.targetGeneration === 'selective',
            conditional: !!rec?.supportingEvidence }, correlation);
          if (local || rec?.recovery) diagnostics.record('recovery', { status: rec?.recovery?.status ?? local?.status ?? result.status,
            localStatus: local?.status, limit: localLimit, optimisticAllocationLowerBound: rec?.recovery?.optimisticAllocationLowerBound,
            outOfGrid: rec?.recovery?.outOfGrid, action: rec?.action && { ...rec.action, stat: rec.stat },
            targets: result?.phase === 'global' ? undefined : plan?.targets, conditional: true }, correlation);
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
        module.exports = { createDiagnostics, recordPlannerDecision, sanitizeDiagnosticEvent, MAX_EVENTS, MAX_BYTES };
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
            return action && action.status !== 'settled' && action.status !== 'unresolved';
          }
          function unresolved(reason) { action.status = 'unresolved'; action.reason = reason; }
          function expired(at) {
            if (at < (action.recheckAt ?? action.startedAt) + timeoutMs) return false;
            unresolved(action.recheckAt === undefined ? 'timeout' : 'recheck-timeout'); return true;
          }
          function begin(input) {
            if (action && action.status !== 'settled' && input && positive(input.actionId) &&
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
            if (action && action.status !== 'settled') return false;
            lastId = input.actionId;
            action = { status: 'awaiting-execution', actionId: input.actionId, account: input.account,
              gym: input.gym, stat: input.stat, count: input.count, energyUsed: input.energyUsed,
              beforeInteger: input.beforeInteger, startedAt: input.startedAt,
              baselineResultId: input.baselineResultId ?? null, reportedGain: null, finalInteger: null,
              observedInteger: null, observedDelta: null, finalSource: null, reason: null };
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
            if (!active() || action.status === 'rechecking') {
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
          function finalEvidence(e) {
            if ((!active() && action?.reason !== 'timeout') || !matches(e) || e.fresh !== true ||
                !instant(e.at) || e.at < (action.executionAt ?? action.startedAt) ||
                (action.recheckAt !== undefined && e.at < action.recheckAt) ||
                (action.finalAt !== undefined && e.at < action.finalAt) || !marker(e.evidenceId) ||
                !['validated-log', 'verified-native'].includes(e.source) || !digits(e.finalInteger)) return false;
            if (active()) expired(e.at);
            if (e.stat !== action.stat || e.gym !== action.gym || e.count !== action.count ||
                e.energyUsed !== action.energyUsed || e.beforeInteger !== action.beforeInteger ||
                BigInt(e.finalInteger) < BigInt(action.beforeInteger) ||
                (action.establishedFinalInteger !== undefined && e.finalInteger !== action.establishedFinalInteger)) {
              unresolved('final-conflict'); return false;
            }
            if (!active()) return false;
            if (action.finalInteger !== null) return true;
            if (action.executionAt === undefined) action.executionAt = e.at;
            action.establishedFinalInteger = e.finalInteger;
            action.finalInteger = e.finalInteger; action.finalSource = e.source; action.finalAt = e.at;
            action.finalEvidenceId = e.evidenceId;
            action.status = 'settlement-pending';
            return true;
          }
          function observe(e) {
            if (!active() || action.status === 'awaiting-execution' || action.status === 'rechecking' || !matches(e) || e.stat !== action.stat ||
                !instant(e.at) || e.at < action.executionAt || !digits(e.integer) ||
                (action.lastObservationAt !== undefined && e.at < action.lastObservationAt)) return false;
            if (expired(e.at)) return false;
            action.lastObservationAt = e.at;
            action.observedInteger = e.integer;
            action.status = 'settlement-pending';
            if (action.finalInteger !== null && e.at > action.finalAt && e.integer === action.finalInteger) {
              action.observedDelta = (BigInt(e.integer) - BigInt(action.beforeInteger)).toString();
              action.status = 'settled';
            }
            return true;
          }
          function checkTimeout(at) {
            if (!active() || !instant(at) || at < action.startedAt) return false;
            return expired(at);
          }
          function accountChanged(account) {
            if (!action || account === action.account) return false;
            if (action.status === 'settled') { action = null; return true; }
            if (!active() && action.reason !== 'timeout') return false;
            unresolved('account-changed'); return true;
          }
          // One explicit bounded recheck requires fresh authoritative evidence and a later observation.
          function recheck(e) {
            if (!action || action.status !== 'unresolved' || action.reason !== 'timeout' ||
                !matches(e) || !instant(e.at) || e.at < action.startedAt + timeoutMs ||
                !instant(e.at + timeoutMs)) return false;
            action.recheckAt = e.at; action.status = 'rechecking'; action.reason = null;
            action.finalInteger = null; action.finalSource = null; delete action.finalAt;
            delete action.finalEvidenceId; action.observedInteger = null; action.observedDelta = null;
            action.lastObservationAt = e.at;
            return true;
          }
          // An acknowledgement releases the record without certifying a final stat.
          function recover(e) {
            if (!action || action.status !== 'unresolved' || !matches(e) || e.acknowledged !== true) return null;
            const result = snapshot(); action = null; return result;
          }
          return { begin, execution, finalEvidence, observe, checkTimeout, accountChanged, recheck, recover, status: snapshot };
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
      },
      './nice-targets': (module, require) => {
        ﻿'use strict';

        // Isolated digit-profile component; no training reachability or merit-award verification.
        const STAT_NAMES = ['strength', 'speed', 'defense', 'dexterity'];
        const MAX_TRAINING_STAT = 50000000;

        function digitProfile(digits) {
          if (typeof digits !== 'string' || !/^(0|[1-9]\d*)$/.test(digits)) throw Error('Invalid integer digits');
          let count69 = 0, count420 = 0;
          for (let i = 0; i < digits.length; i++) {
            if (digits.startsWith('69', i)) count69++;
            if (digits.startsWith('420', i)) count420++;
          }
          return { count69, count420 };
        }

        // kind: native = floored safe integer; precise = verified complete decimal string.
        function currentStat(input) {
          if (!input || typeof input !== 'object' || typeof input.protected !== 'boolean') return null;
          let integer, value;
          if (input.kind === 'native' && typeof input.value === 'number' &&
              Number.isSafeInteger(input.value) && input.value >= 0) {
            integer = String(input.value);
            value = { kind: 'coarse', lower: integer, upperExclusive: (BigInt(integer) + 1n).toString() };
          } else if (input.kind === 'native' && typeof input.value === 'string' && /^(0|[1-9]\d*)$/.test(input.value)) {
            integer = input.value;
            value = { kind: 'coarse', lower: integer, upperExclusive: (BigInt(integer) + 1n).toString() };
          } else if (input.kind === 'precise' && typeof input.value === 'string' &&
              /^(0|[1-9]\d*)(\.\d+)?$/.test(input.value)) {
            integer = input.value.split('.')[0];
            value = { kind: 'precise', value: input.value };
          } else return null;
          const profile = digitProfile(integer);
          return { integer, profile, protected: input.protected, unchanged: { value, profile } };
        }

        function inspectAccount(stats) {
          const result = {}, total = { count69: 0, count420: 0 };
          let unknown = false;
          for (const name of STAT_NAMES) {
            const stat = currentStat(stats && stats[name]);
            result[name] = stat;
            if (!stat) { unknown = true; continue; }
            total.count69 += stat.profile.count69;
            total.count420 += stat.profile.count420;
          }
          const detected = total.count69 > 0 && total.count420 > 0 && total.count69 + total.count420 >= 5;
          return { stats: result, knownCounts: total, qualification: detected ? 'detected' : unknown ? 'unknown' : 'not-detected',
            meritAward: 'unverified' };
        }

        // All limits are mandatory. Work counts blocks, sort comparisons, event processing
        // and interval attempts. The preflight estimate is not a CPU-time prediction.
        function generateIntervals({ lower, upper, maxBlocks, maxWork, maxIntervals }) {
          if (![lower, upper].every(Number.isFinite) || lower < 0 || upper < lower ||
              ![maxBlocks, maxWork, maxIntervals].every(n => Number.isSafeInteger(n) && n >= 0))
            throw Error('Invalid range or limits');
          const lo = Math.min(lower, MAX_TRAINING_STAT), hi = Math.min(upper, MAX_TRAINING_STAT);
          const domainClipped = upper > MAX_TRAINING_STAT || lower > MAX_TRAINING_STAT;
          const base = { requested: [lower, upper], range: [lo, hi], domainClipped };
          if (lo === hi) return { ...base, status: 'complete', intervals: [], blocks: 0, workEstimate: 0 };
          const descriptors = [];
          let blocks = 0;
          for (const [pattern, length, type] of [[69, 2, 0], [420, 3, 1]]) {
            for (let width = 1; pattern * width < hi; width *= 10) {
              const period = 10 ** length * width, offset = pattern * width;
              const first = Math.max(0, Math.floor((lo - offset - width) / period) + 1);
              const last = Math.ceil((hi - offset) / period) - 1;
              const count = Math.max(0, last - first + 1);
              if (count) { descriptors.push({ width, period, offset, first, last, type }); blocks += count; }
            }
          }
          const boundaries = blocks * 2;
          const workEstimate = blocks + boundaries * (Math.ceil(Math.log2(Math.max(2, boundaries))) + 2) + 2;
          if (blocks > maxBlocks || workEstimate > maxWork)
            return { ...base, status: 'limit', reason: blocks > maxBlocks ? 'blocks' : 'work', intervals: [], blocks, workEstimate };
          const events = [];
          for (const d of descriptors) for (let i = d.first; i <= d.last; i++) {
            const start = d.offset + i * d.period, end = start + d.width;
            events.push({ x: Math.max(lo, start), type: d.type, delta: 1 });
            events.push({ x: Math.min(hi, end), type: d.type, delta: -1 });
          }
          let work = blocks;
          const exhausted = {};
          const charge = () => { if (++work > maxWork) throw exhausted; };
          try {
            events.sort((a, b) => { charge(); return a.x - b.x; });
          } catch (error) {
            if (error !== exhausted) throw error;
            return { ...base, status: 'limit', reason: 'work', intervals: [], blocks, workEstimate, work: maxWork };
          }
          const intervals = [], counts = [0, 0];
          let at = lo, i = 0;
          function append(end) {
            charge();
            if (end <= at) return true;
            const previous = intervals[intervals.length - 1];
            if (previous && previous.count69 === counts[0] && previous.count420 === counts[1]) previous.upper = end;
            else {
              if (intervals.length >= maxIntervals) return false;
              intervals.push({ lower: at, upper: end, count69: counts[0], count420: counts[1] });
            }
            at = end;
            return true;
          }
          try {
            while (i < events.length) {
              const x = events[i].x;
              if (!append(x)) return { ...base, status: 'limit', reason: 'intervals', intervals: [], blocks, workEstimate, work };
              while (i < events.length && events[i].x === x) {
                charge();
                counts[events[i].type] += events[i].delta;
                i++;
              }
            }
            if (!append(hi)) return { ...base, status: 'limit', reason: 'intervals', intervals: [], blocks, workEstimate, work };
          } catch (error) {
            if (error !== exhausted) throw error;
            return { ...base, status: 'limit', reason: 'work', intervals: [], blocks, workEstimate, work: maxWork };
          }
          return { ...base, status: 'complete', intervals, blocks, workEstimate, work };
        }

        // Candidates begin at the current integer, retaining its whole digit-profile cell.
        // This is an over-approximation, not a claim that every point is forward reachable.
        function generateStatIntervals(stat, options) {
          if (!stat || !stat.profile || typeof stat.integer !== 'string' || typeof stat.protected !== 'boolean')
            throw Error('Invalid current stat');
          if (!options || !Number.isFinite(options.lower) || !Number.isFinite(options.upper) ||
              options.lower < 0 || options.upper < options.lower) throw Error('Invalid range');
          if (stat.protected) return { status: 'protected', intervals: [] };
          if (BigInt(stat.integer) >= BigInt(MAX_TRAINING_STAT)) return { status: 'outside-domain', intervals: [] };
          return generateIntervals({ ...options, lower: Math.min(options.upper, Math.max(options.lower, Number(stat.integer))) });
        }

        module.exports = { digitProfile, currentStat, inspectAccount, generateIntervals, generateStatIntervals, MAX_TRAINING_STAT };
      },
      './nice-solver': (module, require) => {
        'use strict';

        // Experimental offline numerical core. No production recommendation or gameplay integration.
        const finite = Number.isFinite;
        const contains = (targets, x) => targets.some(([lo, hi]) => x >= lo && x < hi);

        function uniformGain(x, mean, width) {
          if (![x, mean, width].every(finite) || width < 0 || mean < 0) throw Error('Invalid gain');
          if (width === 0) return [{ lo: x + mean, hi: x + mean, p: 1 }];
          const lo = mean - width, hi = mean + width;
          const tail = Math.max(0, -lo) / (2 * width);
          const result = [];
          if (tail) result.push({ lo: x, hi: x, p: tail });
          result.push({ lo: x + Math.max(0, lo), hi: x + hi, p: 1 - tail });
          return result;
        }

        // One value per cell, piecewise constant. Exact integration of that approximation.
        function prefix(values) {
          const sums = new Float64Array(values.length + 1);
          for (let i = 0; i < values.length; i++) sums[i + 1] = sums[i] + values[i];
          return sums;
        }
        function expectation(values, sums, lo, hi, outside) {
          const n = values.length;
          if (lo === hi) {
            const i = Math.floor(lo);
            return i >= 0 && i < n ? values[i] : outside;
          }
          function integral(t) {
            if (t <= 0) return t * outside;
            if (t >= n) return sums[n] + (t - n) * outside;
            const i = Math.floor(t);
            return sums[i] + (t - i) * values[i];
          }
          // Avoid cancellation for intervals entirely inside one cell.
          const i = Math.floor(lo);
          if (i === Math.floor(hi)) return i >= 0 && i < n ? values[i] : outside;
          return (integral(hi) - integral(lo)) / (hi - lo);
        }

        function solve({ start, base, end, step, budget, unit, targets, actions, transition,
          terminalCost, outsideCost, objective = 'cost', maxCells, maxWork, maxBytes, inspectActions = false }) {
          const cells = Math.round((end - base) / step), rows = Math.round(budget / unit) + 1;
          const aligned = x => Math.abs((x - base) / step - Math.round((x - base) / step)) < 1e-7;
          if (![maxCells, maxWork, maxBytes].every(n => Number.isSafeInteger(n) && n > 0) ||
              typeof transition !== 'function' || typeof terminalCost !== 'function' ||
              ![start, base, end, step, budget, unit, outsideCost].every(finite) || step <= 0 || unit <= 0 ||
              budget < 0 || start < base || start >= end || end <= base || !Number.isSafeInteger(cells) || cells < 1 || !Number.isSafeInteger(rows) || !aligned(end) ||
              Math.abs((rows - 1) * unit - budget) > 1e-9 || outsideCost < 0 ||
              !Array.isArray(targets) || !targets.length || targets.some(t => !Array.isArray(t) || t.length !== 2 || !t.every(finite) ||
                t[0] < base || t[1] > end || t[0] >= t[1] || !t.every(aligned)) ||
              !Array.isArray(actions) || !actions.length || actions.some(a => !a || !finite(a.cost) || a.cost <= 0 ||
                !Number.isInteger(a.cost / unit)) || !['cost', 'reference'].includes(objective)) throw Error('Invalid grid or actions');
          if (contains(targets, start)) return { status: 'qualified', p: 1, score: 0, spent: 0, action: null };
          const workBound = cells * rows * actions.length + actions.length * (inspectActions ? 2 : 1);
          // Four Float64 metric arrays and four prefix arrays per row. Excludes JS object overhead.
          const arrayByteBound = rows * (2 * cells + 1) * 4 * Float64Array.BYTES_PER_ELEMENT;
          if (cells * rows > maxCells || workBound > maxWork || arrayByteBound > maxBytes)
            return { status: 'limit', action: null, workBound, arrayByteBound };
          const table = [], last = Math.max(...targets.map(t => t[1]));
          let evaluated = 0;
          // Metric columns: ranking surrogate, modeled completion, actual modeled training spend, out-of-grid probability.
          const terminal = (x, rem) => {
            if (contains(targets, x)) return [0, 1, 0, 0];
            const cost = terminalCost(x, rem);
            if (!finite(cost) || cost < 0) throw Error('Invalid terminal assumption');
            return [cost, 0, 0, 0];
          };
          function evaluate(x, b, a) {
            evaluated++;
            const child = table[b - a.cost / unit];
            const dist = transition(x, (rows - 1 - b) * unit, a);
            if (!dist.length || dist.some(d => ![d.lo, d.hi, d.p].every(finite) || d.lo < x || d.hi < d.lo || d.p < 0) ||
                Math.abs(dist.reduce((s, d) => s + d.p, 0) - 1) > 1e-9) throw Error('Invalid transition');
            const v = [a.cost, 0, a.cost, 0];
            for (const d of dist) {
              let lo = (d.lo - base) / step, hi = (d.hi - base) / step;
              if (d.lo === d.hi) {
                // Snap only exact supplied boundaries, not nearby stat values.
                if (d.lo === end || targets.some(t => t.includes(d.lo))) lo = hi = Math.round(lo);
              }
              // Exact target check for deterministic atoms, including half-open boundaries.
              if (d.lo === d.hi && contains(targets, d.lo)) { v[1] += d.p; continue; }
              for (let k = 0; k < 4; k++) v[k] += d.p * expectation(child.v[k], child.s[k], lo, hi,
                k === 0 ? (objective === 'reference' ? b * unit - a.cost : outsideCost) : k === 3 ? 1 : 0);
            }
            v[1] = Math.max(0, Math.min(1, v[1]));
            v[3] = Math.max(0, Math.min(1, v[3]));
            return v;
          }
          function best(x, b) {
            if (contains(targets, x) || b === 0 || x >= last) return { v: terminal(x, b * unit), action: null };
            let chosen = null;
            for (const a of actions) {
              if (a.cost > b * unit) continue;
              const v = evaluate(x, b, a);
              // Reference mode reproduces the research's conditional probability-first objective.
              // Cost mode uses a supplied terminal-cost assumption; not eventual completion cost.
              const better = !chosen || (objective === 'reference'
                ? v[1] > chosen.v[1] + 1e-7 || (Math.abs(v[1] - chosen.v[1]) <= 1e-7 && v[0] < chosen.v[0] - 1e-5)
                : v[0] < chosen.v[0] - 1e-9 || (Math.abs(v[0] - chosen.v[0]) <= 1e-9 && v[1] > chosen.v[1] + 1e-9));
              if (better) chosen = { v, action: a };
            }
            return chosen || { v: terminal(x, b * unit), action: null };
          }
          for (let b = 0; b < rows; b++) {
            const v = Array.from({ length: 4 }, () => new Float64Array(cells));
            for (let i = 0; i < cells; i++) {
              const result = best(base + (i + 0.5) * step, b).v;
              for (let k = 0; k < 4; k++) v[k][i] = result[k];
            }
            table.push({ v, s: v.map(prefix) });
          }
          const root = best(start, rows - 1); // actual starting stat, not the cell centre
          // Optional root-only diagnostics use the same already-built continuation table.
          const rootActions = inspectActions ? actions.filter(a => a.cost <= budget && start < last).map(action => {
            const [score, p, spent, outsideProbability] = evaluate(start, rows - 1, action);
            return { action, score, p, spent, outsideProbability };
          }) : undefined;
          const tableBytes = table.reduce((n, r) => n + [...r.v, ...r.s].reduce((s, a) => s + a.byteLength, 0), 0);
          return { status: root.action && root.v[1] > 0 ? 'evaluated' : 'no-modeled-hit',
            action: root.v[1] > 0 ? root.action : null,
            // Zero-hit cost candidates are diagnostic only; not verified alternative targets.
            ...(objective === 'cost' && root.action && root.v[1] === 0 ? { unverifiedCostAction: root.action } : {}),
            ...(inspectActions ? { rootActions } : {}), score: root.v[0], p: root.v[1], spent: root.v[2],
            outsideProbability: root.v[3], cells, rows, evaluated, workBound, arrayByteBound, tableBytes };
        }


        const CONSTANTS = { strength: [1600, 1700, 700], speed: [1600, 2000, 1350],
          defense: [2100, -600, 1500], dexterity: [1800, 1500, 1000] };
        const MAX_STAT = 50e6;

        function gain(stat, happy, gym, key, perk) {
          if (!Object.hasOwn(CONSTANTS, key) || !finite(stat) || stat < 0 || stat > MAX_STAT ||
              !finite(happy) || happy < 0 || happy > 99999 || !gym ||
              !finite(gym.energy) || gym.energy <= 0 || !finite(gym.dots?.[key]) ||
              gym.dots[key] <= 0 || !finite(perk) || perk <= 0) return null;
          const [a, b, c] = CONSTANTS[key];
          const log = Math.round(Math.log(1 + happy / 250) * 10000) / 10000;
          const multiplier = Math.round((1 + 0.07 * log) * 10000) / 10000;
          const factor = gym.dots[key] * gym.energy * perk / 200000;
          const mean = Math.max(0, (stat * multiplier + 8 * happy ** 1.05 +
            (1 - (happy / 99999) ** 2) * a + b) * factor), width = c * factor;
          return finite(mean) && finite(width) ? { mean, width } : null;
        }

        function happyLoss(energy) {
          return [4, 5, 6].reduce((sum, n) => sum + Math.round(energy * n / 10), 0) / 3;
        }

        // Conditional on mean happiness depletion, not a full uncertainty envelope.
        function project(range, happy, gym, key, perk, count, bias = 0, spread = 1) {
          if (!Array.isArray(range) || range.length !== 2 || !range.every(finite) ||
              range[0] < 0 || range[0] > range[1] || !Number.isInteger(count) || count < 1 ||
              !finite(bias) || bias <= -1 || !finite(spread) || spread < 0) return null;
          let [lo, hi] = range;
          for (let i = 0; i < count; i++) {
            const low = gain(lo, happy, gym, key, perk), high = gain(hi, happy, gym, key, perk);
            if (!low || !high) return null;
            lo += Math.max(0, low.mean * (1 + bias) - low.width * spread);
            hi += high.mean * (1 + bias) + high.width * spread;
            happy = Math.max(0, happy - happyLoss(gym.energy));
          }
          return { range: [lo, hi], happy };
        }

        function actions(gyms, key, restricted, budget, maxBatch = 3) {
          if (restricted !== false || !Array.isArray(gyms) || !Object.hasOwn(CONSTANTS, key) ||
              !finite(budget) || budget < 0 || !Number.isSafeInteger(maxBatch) || maxBatch < 1) return [];
          return gyms.flatMap(gym => {
            if (!gym || gym.available !== true || !finite(gym.energy) || gym.energy <= 0 ||
                !finite(gym.dots?.[key]) || gym.dots[key] <= 0) return [];
            return Array.from({ length: Math.min(maxBatch, Math.floor(budget / gym.energy)) },
              (_, i) => ({ gym, count: i + 1, cost: gym.energy * (i + 1) }));
          });
        }

        // Experimental exact-start adapter. Explicit grid, costs and limits are required.
        // A positive modeled hit is not a production-ready recommendation.
        function plan({ state, targets, gyms, stat, perk, restricted, budget, available,
          base, end, step, unit, terminalCost, outsideCost, objective = 'cost',
          bias = 0, spread = 1, maxCells, maxWork, maxBytes, inspectActions = false }) {
          if (!state || !finite(state.stat) || state.stat < 0 || state.stat > MAX_STAT ||
              !finite(state.happy) || state.happy < 0 || state.happy > 99999 ||
              !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 ||
              typeof restricted !== 'boolean' || !Array.isArray(gyms) ||
              !finite(base) || base < 0 || !finite(end) || end > MAX_STAT ||
              !finite(budget) || budget < 0 || !finite(available) || available < 0 ||
              !finite(bias) || bias <= -1 || !finite(spread) || spread < 0)
            return { status: 'invalid-input', action: null };
          if (!Array.isArray(targets) || !targets.length || targets.some(t => !Array.isArray(t) ||
              t.length !== 2 || !t.every(finite) || t[0] >= t[1]))
            return { status: 'invalid-input', action: null };
          if (contains(targets, state.stat))
            return { status: 'qualified', p: 1, score: 0, spent: 0, action: null, affordable: false };
          const pool = actions(gyms, stat, restricted, budget, 1);
          if (!pool.length) return { status: 'no-eligible-action', action: null };
          const result = solve({ start: state.stat, targets, actions: pool,
            base, end, step, unit, budget, terminalCost, outsideCost, objective, maxCells, maxWork, maxBytes, inspectActions,
            transition(x, spent, a) {
              // Matched reference approximation, not exact for mixed gym histories.
              const g = gain(x, Math.max(0, state.happy - 0.5 * spent), a.gym, stat, perk);
              if (!g) throw Error('Unsupported gain model state');
              return uniformGain(x, g.mean * (1 + bias), g.width * spread);
            }
          });
          return { ...result, affordable: !!result.action && result.action.cost <= available,
            assumptions: { happinessPerEnergy: 0.5, objective, gainDistribution: 'uniform', bias, spread } };
        }
        // Conditional bounds only: supplied happiness bounds must cover every modeled
        // recovery train, and all eligible gyms must be included. No reachability proof.
        function prepareRecoveryScreen({ happiness, gyms, stat, perk, currentTarget, laterTargets, maxIntervals, maxGyms, bias = 0, spread = 1 }) {
          const interval = t => Array.isArray(t) && t.length === 2 && t.every(finite) && t[0] >= 0 && t[0] < t[1];
          if (!Array.isArray(happiness) || happiness.length !== 2 || !happiness.every(finite) ||
              happiness[0] < 0 || happiness[1] > 99999 || happiness[0] > happiness[1] ||
              !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 || !interval(currentTarget) ||
              !finite(bias) || bias <= -1 || !finite(spread) || spread < 0 ||
              !Array.isArray(laterTargets) || !laterTargets.every(interval) || !Array.isArray(gyms) ||
              !Number.isSafeInteger(maxIntervals) || maxIntervals < 1 || laterTargets.length + 1 > maxIntervals ||
              !Number.isSafeInteger(maxGyms) || maxGyms < 1 || gyms.length > maxGyms) throw Error('Invalid recovery inputs');
          const eligible = actions(gyms, stat, false, Number.MAX_SAFE_INTEGER, 1);
          if (!eligible.length) throw Error('No eligible recovery gyms');
          const [a, b, c] = CONSTANTS[stat];
          const [hmin, hmax] = happiness;
          const multiplier = h => Math.round((1 + .07 * (Math.round(Math.log(1 + h / 250) * 10000) / 10000)) * 10000) / 10000;
          const minMultiplier = multiplier(hmin), maxMultiplier = multiplier(hmax);
          // Bound each term independently, including the decreasing A term. Clamp the
          // mean before adding the random half-width, as the maintained gain model does.
          const minOffset = 8 * hmin ** 1.05 + a * (1 - (hmax / 99999) ** 2) + b;
          const maxOffset = 8 * hmax ** 1.05 + a * (1 - (hmin / 99999) ** 2) + b;
          const minFactor = Math.min(...eligible.map(({ gym }) => gym.dots[stat] * gym.energy * perk / 200000));
          const maxFactorPerEnergy = Math.max(...eligible.map(({ gym }) => gym.dots[stat] * perk / 200000));
          const minEnergy = Math.min(...eligible.map(({ cost }) => cost));
          if (![minOffset, maxOffset, minFactor, maxFactorPerEnergy, minEnergy].every(finite) ||
              minFactor <= 0 || maxFactorPerEnergy <= 0) throw Error('Invalid gain bound');
          const targets = [currentTarget, ...laterTargets].map(([lo, hi]) => {
            // Before first reaching lo, every train starts below lo. Using lo as the
            // stat ceiling is tighter than MAX_STAT, even for the final crossing train.
            const rate = lo <= MAX_STAT ? (Math.max(0, lo * maxMultiplier + maxOffset) * (1 + bias) + c * spread) * maxFactorPerEnergy : null;
            if (rate !== null && (!finite(rate) || rate <= 0)) throw Error('Invalid gain bound');
            return { lo, hi, rate };
          });
          return x => {
            if (!finite(x) || x < 0 || x > MAX_STAT) return { status: 'outside-model', intervals: [], minimumEnergyLowerBound: null };
            const minGain = Math.max(0, Math.max(0, x * minMultiplier + minOffset) * (1 + bias) - c * spread) * minFactor;
            if (!finite(minGain)) throw Error('Invalid minimum gain bound');
            let minimumEnergyLowerBound = null;
            const intervals = targets.map(({ lo, hi, rate }) => {
              let status, energyLowerBound = null;
              if (x >= lo && x < hi) { status = 'qualified'; energyLowerBound = 0; }
              else if (x >= hi) status = 'passed';
              else if (rate === null) status = 'outside-model';
              else {
                // Numerical slack weakens the bounds rather than making an exclusion
                // stronger. This is not a formal floating-point interval proof.
                const slack = 1e-12 * Math.max(1, Math.abs(x), Math.abs(lo), Math.abs(hi), minGain);
                if (x + minGain - slack >= hi) status = 'skipped-next-train';
                else {
                  status = 'unresolved';
                  energyLowerBound = Math.max(minEnergy, Math.max(0, lo - x - slack) / (rate * (1 + 1e-12)));
                }
              }
              if (energyLowerBound !== null) minimumEnergyLowerBound = minimumEnergyLowerBound === null
                ? energyLowerBound : Math.min(minimumEnergyLowerBound, energyLowerBound);
              return { target: [lo, hi], status, energyLowerBound, maxGainPerEnergy: rate };
            });
            return { status: 'screened', minNextGain: minGain, intervals, minimumEnergyLowerBound };
          };
        }

        // Experimental ranking assumption, not an estimate of eventual expenditure.
        // Only the supplied supported recovery targets contribute calculated bounds.
        // A positive explicit charge is required if no such bound can be established.
        // The planner's outsideCost remains a separate explicit assumption.
        function prepareRecoveryCost(screen, { multiplier, unresolvedCost }) {
          if (typeof screen !== 'function' || !finite(multiplier) || multiplier < 1 ||
              !finite(unresolvedCost) || unresolvedCost <= 0) throw Error('Invalid recovery cost assumptions');
          return x => {
            const { minimumEnergyLowerBound } = screen(x);
            if (minimumEnergyLowerBound === null) return unresolvedCost;
            const cost = minimumEnergyLowerBound * multiplier;
            if (!finite(cost) || cost < 0) throw Error('Invalid recovery score');
            return cost;
          };
        }

        // Historical experimental stress cases, not a probability mixture or game bounds.
        const STRESS_CASES = Object.freeze([
          Object.freeze({ name: 'nominal', bias: 0, spread: 1 }),
          Object.freeze({ name: 'negative-bias', bias: -.003, spread: 1 }),
          Object.freeze({ name: 'positive-bias', bias: .003, spread: 1 }),
          Object.freeze({ name: 'increased-variation', bias: 0, spread: 2 })
        ]);

        // Closed enclosing range for one train, at observed starting happiness.
        // Stat monotonicity follows from positive multiplier and nonnegative clamp.
        // Using the upper endpoint of [n,n+1) is deliberately conservative.
        function oneTrainEnvelope(range, happy, action, stat, perk, { bias, spread }) {
          const low = gain(range[0], happy, action.gym, stat, perk);
          const high = gain(range[1], happy, action.gym, stat, perk);
          if (!low || !high) return null;
          const lo = range[0] + Math.max(0, low.mean * (1 + bias) - low.width * spread);
          const hi = range[1] + high.mean * (1 + bias) + high.width * spread;
          // Weaken the bound for floating-point rounding; not formal interval arithmetic.
          if (!finite(lo) || !finite(hi)) return null;
          const slack = 1e-12 * Math.max(1, Math.abs(lo), Math.abs(hi));
          return [Math.max(range[0], lo - slack), hi + slack];
        }

        // Coverage of the whole interval, not just endpoint membership.
        function covers(targets, lo, hi, upperIncluded) {
          let frontier = lo;
          for (const [a, b] of targets) {
            if (b <= frontier) continue;
            if (a > frontier) return false;
            frontier = b;
            if (upperIncluded ? frontier > hi : frontier >= hi) return true;
          }
          return false;
        }

        // Experimental validation layer. No production readiness result. Limits and
        // tolerances are supplied by the offline evaluation, not user settings.
        function validatePlan(opts) {
          const { state, targets, gyms, stat, perk, restricted, budget, available, base, end, step, unit,
            maxCells, maxWork, maxBytes, maxTotalWork, maxIntervals, maxGyms, recoveryTargets,
            recoveryAssumptions, tolerances } = opts;
          const invalid = () => ({ status: 'invalid-input', action: null });
          const interval = t => Array.isArray(t) && t.length === 2 && t.every(finite) && t[0] >= 0 && t[0] < t[1];
          const coarse = state && Object.hasOwn(state, 'statFloor');
          if (!state || (coarse && Object.hasOwn(state, 'stat')) ||
              (coarse ? !Number.isSafeInteger(state.statFloor) || state.statFloor < 0 || state.statFloor + 1 > MAX_STAT
                : !finite(state.stat) || state.stat < 0 || state.stat > MAX_STAT) ||
              !finite(state.happy) || state.happy < 0 || state.happy > 99999 ||
              !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 || typeof restricted !== 'boolean' ||
              !finite(budget) || budget < 0 || !finite(available) || available < 0 ||
              !Array.isArray(gyms) || !Number.isSafeInteger(maxGyms) || maxGyms < 1 || gyms.length > maxGyms ||
              !Array.isArray(targets) || !targets.length || !targets.every(interval) ||
              !Array.isArray(recoveryTargets) || !recoveryTargets.every(interval) ||
              !Number.isSafeInteger(maxIntervals) || maxIntervals < 1 || targets.length + recoveryTargets.length > maxIntervals ||
              !Array.isArray(recoveryAssumptions) || !recoveryAssumptions.length ||
              recoveryAssumptions.some(a => !a || !finite(a.multiplier) || a.multiplier < 1 ||
                !finite(a.unresolvedCost) || a.unresolvedCost <= 0 || !finite(a.outsideCost) || a.outsideCost <= 0) ||
              !tolerances || !['completion', 'score', 'spent'].every(k => finite(tolerances[k]) && tolerances[k] >= 0) ||
              tolerances.completion > 1 || ![maxCells, maxWork, maxBytes, maxTotalWork].every(n => Number.isSafeInteger(n) && n > 0)) return invalid();
          const sorted = targets.map(t => [...t]).sort((a,b) => a[0]-b[0]);
          const range = coarse ? [state.statFloor, state.statFloor + 1] : [state.stat, state.stat];
          if (covers(sorted, ...range, !coarse)) return { status: 'qualified', action: null, range };
          if (coarse && sorted.some(([lo,hi]) => range[0] < hi && range[1] > lo))
            return { status: 'precision-needed', reason: 'possible-existing-qualification', action: null, range };
          const eligible = actions(gyms, stat, restricted, budget, 1);
          if (!eligible.length) return { status: 'no-eligible-action', action: null, range };
          // Coarse inputs: a sufficient, deliberately narrow fast path. No distribution
          // over hidden fractions and no claim about an optimal multistep policy.
          if (coarse) {
            const candidates = eligible.map(action => {
              const ranges = STRESS_CASES.map(s => oneTrainEnvelope(range, state.happy, action, stat, perk, s));
              const supported = ranges.every(r => r && r[1] <= MAX_STAT && covers(sorted, ...r, true));
              return { action, ranges, supported };
            });
            const minCost = Math.min(...eligible.map(a => a.cost));
            const chosen = candidates.find(c => c.supported && c.action.cost === minCost);
            // Even the cheapest one-train action only establishes a sufficient modeled
            // path; it says nothing about unmodeled gains, actual merit or future state.
            return { status: chosen ? 'interval-supported' : 'precision-needed',
              action: chosen?.action ?? null, affordable: !!chosen && chosen.action.cost <= available,
              range, candidates, scenarios: STRESS_CASES };
          }
          if (![base, end, step, unit].every(finite) || base < 0 || end > MAX_STAT || end <= base ||
              state.stat < base || state.stat >= end || step <= 0 || unit <= 0) return invalid();
          const aligned = (x, dx) => Math.abs((x-base)/dx-Math.round((x-base)/dx)) < 1e-7;
          if (!aligned(end,step) || targets.some(t => t[0] < base || t[1] > end || !t.every(x=>aligned(x,step))) ||
              Math.abs(budget/unit-Math.round(budget/unit)) > 1e-9 || eligible.some(a=>!Number.isInteger(a.cost/unit))) return invalid();
          const rows = Math.round(budget / unit) + 1, cells = Math.round((end-base)/step);
          if (!Number.isSafeInteger(rows) || !Number.isSafeInteger(cells) || cells < 1) return invalid();
          const work = n => n * rows * eligible.length + eligible.length;
          const bytes = n => rows * (2*n+1) * 4 * Float64Array.BYTES_PER_ELEMENT;
          const totalWorkBound = (work(cells)+work(2*cells)) * STRESS_CASES.length * recoveryAssumptions.length;
          // Sequential tables; array sizes are per solve, not whole JS heap usage.
          if (!Number.isSafeInteger(totalWorkBound) || totalWorkBound > maxTotalWork ||
              2*cells*rows > maxCells || work(2*cells) > maxWork || bytes(2*cells) > maxBytes)
            return { status: 'limit', action: null, totalWorkBound, arrayByteBound: bytes(2*cells) };
          const evaluations = [];
          for (const scenario of STRESS_CASES) {
            // Bias/spread remain fixed through every transition and recovery bound.
            const screen = prepareRecoveryScreen({ happiness:[0,state.happy], gyms, stat, perk,
              currentTarget: targets[0], laterTargets:[...targets.slice(1), ...recoveryTargets], maxIntervals, maxGyms, ...scenario });
            for (let i=0;i<recoveryAssumptions.length;i++) {
              const assumption = recoveryAssumptions[i];
              const terminalCost = prepareRecoveryCost(screen, assumption);
              for (const dx of [step, step/2]) {
                const r = plan({state, targets, gyms, stat, perk, restricted, budget, available, base,end,step:dx,unit,
                  maxCells,maxWork,maxBytes, terminalCost,outsideCost:assumption.outsideCost, ...scenario});
                evaluations.push({ scenario:scenario.name, assumption:i, step:dx, ...r,
                  nextRange:r.action ? oneTrainEnvelope(range,state.happy,r.action,stat,perk,scenario) : null });
              }
            }
          }
          const first = evaluations[0];
          const sameAction = (a,b) => a.action?.gym === b.action?.gym && a.action?.cost === b.action?.cost;
          const differs = (a,b) => Math.abs(a.p-b.p)>tolerances.completion ||
            Math.abs(a.score-b.score)>tolerances.score || Math.abs(a.spent-b.spent)>tolerances.spent;
          const issues = [];
          if (evaluations.some(r=>r.status==='limit')) issues.push('limit');
          if (evaluations.some(r=>r.status!=='evaluated')) issues.push('incomplete-evidence');
          if (evaluations.some(r=>r.outsideProbability>1e-10 || !r.nextRange || r.nextRange[1]>MAX_STAT)) issues.push('unresolved-outcomes');
          if (evaluations.some((r,i)=>i%2===1 && (!sameAction(r,evaluations[i-1]) || differs(r,evaluations[i-1])))) issues.push('grid-sensitive');
          const refined = evaluations.filter((_,i)=>i%2===1);
          if (refined.some(r=>!sameAction(r,refined[0]))) issues.push('action-sensitive');
          const varies = (metric, tolerance) => {
            const values = refined.map(r=>r[metric]);
            return Math.max(...values)-Math.min(...values)>tolerance;
          };
          if (varies('p',tolerances.completion) || varies('score',tolerances.score) || varies('spent',tolerances.spent)) issues.push('estimate-sensitive');
          const status = issues[0] || 'stable-under-tested-assumptions';
          const action = status==='stable-under-tested-assumptions' ? first.action : null;
          return { status, issues, action, affordable:!!action && action.cost<=available, range, evaluations, totalWorkBound,
            arrayByteBound:bytes(2*cells), recoveryAssumptions, tolerances };
        }

        // Local candidates only: targets must be explicitly equivalent for the current
        // global assignment. Separate recoveryTargets are never implicit successes.
        // Direct coverage is sufficient modeled evidence, not guaranteed game behavior.
        function recommendLocal(opts) {
          const { state, targets, recoveryTargets = [], gyms, stat, perk, restricted, budget, available,
            base, end, step, unit, maxCells, maxWork, maxBytes, maxTotalWork, maxIntervals, maxGyms } = opts;
          const invalid = () => ({ status: 'invalid-input', action: null });
          const interval = t => Array.isArray(t) && t.length === 2 && t.every(finite) && t[0] >= 0 && t[0] < t[1];
          const coarse = state && Object.hasOwn(state, 'statFloor');
          if (!state || (coarse && Object.hasOwn(state, 'stat')) ||
              (coarse ? !Number.isSafeInteger(state.statFloor) || state.statFloor < 0 || state.statFloor + 1 > MAX_STAT
                : !finite(state.stat) || state.stat < 0 || state.stat > MAX_STAT) ||
              !finite(state.happy) || state.happy < 0 || state.happy > 99999 ||
              !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 || typeof restricted !== 'boolean' ||
              !finite(budget) || budget < 0 || !finite(available) || available < 0 ||
              !Array.isArray(gyms) || !Number.isSafeInteger(maxGyms) || maxGyms < 1 || gyms.length > maxGyms ||
              !Array.isArray(targets) || !targets.length || !targets.every(interval) ||
              !Array.isArray(recoveryTargets) || !recoveryTargets.every(interval) ||
              !Number.isSafeInteger(maxIntervals) || maxIntervals < 1 || targets.length + recoveryTargets.length > maxIntervals) return invalid();
          const sorted = targets.map(t => [...t]).sort((a,b) => a[0]-b[0]);
          const range = coarse ? [state.statFloor, state.statFloor + 1] : [state.stat, state.stat];
          if (covers(sorted, ...range, !coarse)) return { status: 'qualified', action: null, range };
          if (coarse && sorted.some(([lo,hi]) => range[0] < hi && range[1] > lo))
            return { status: 'precision-needed', reason: 'possible-existing-qualification', action: null, range };
          const pool = actions(gyms, stat, restricted, budget, 1);
          const candidates = pool.map(action => ({ action,
            ranges: STRESS_CASES.map(s => oneTrainEnvelope(range,state.happy,action,stat,perk,s)) }));
          const supported = (c, ts) => c.ranges.every(r => r && r[1] <= MAX_STAT && covers(ts, ...r, true));
          const cheapest = cs => cs.reduce((best,c) => !best || c.action.cost < best.action.cost ? c : best, null);
          const direct = cheapest(candidates.filter(c => supported(c, sorted)));
          // Handoff evidence is kept separate even if an original target remains viable.
          const handoffs = recoveryTargets.flatMap(target => {
            const already = covers([target], ...range, !coarse);
            if (already) return [{ target, status: 'qualified', action: null, cost: 0 }];
            const c = cheapest(candidates.filter(c => supported(c, [target])));
            return c ? [{ target, status: 'direct-supported', ...c, cost: c.action.cost }] : [];
          });
          const common = { range, candidates, handoffs, directAlternative: direct, scenarios: STRESS_CASES };
          const result = (status, action = null, extra = {}) => ({ ...common, status, action,
            affordable: !!action && action.cost <= available, ...extra });
          // An already qualifying separate profile needs global approval, not more training.
          if (handoffs.some(h => h.status === 'qualified')) return result('alternative-target');
          if (!pool.length) return result('no-eligible-action');
          const minCost = Math.min(...pool.map(a => a.cost));
          const directResult = (extra = {}) => result('direct-supported', direct.action, {
            ranges: direct.ranges, p: 1, spent: direct.action.cost, evaluated: 0,
            ...extra, method: 'direct-envelope' });
          // Coarse states retain the cheapest-action sufficient rule. Exact states can
          // prefer a covered direct action over a risky cheaper single train. If a
          // cheaper multistep path is possible, compare it before choosing the shortcut.
          if (direct && (coarse ? direct.action.cost === minCost : direct.action.cost <= 2*minCost))
            return directResult();
          if (coarse) return result('precision-needed');
          if (sorted.every(t => state.stat >= t[1]))
            return result(handoffs.length ? 'alternative-target' : 'target-passed');
          // Hard cases: conditional reference policies over the same target union.
          // No optimistic recovery charge in this selection. A bounded continuation is
          // evaluated for each fixed first action; later decisions remain scenario-aware
          // upper evidence, not a demonstrated shared robust policy.
          if (![base,end,step,unit].every(finite) || base < 0 || end > MAX_STAT || end <= base ||
              state.stat < base || state.stat >= end || step <= 0 || unit <= 0 ||
              ![maxCells,maxWork,maxBytes,maxTotalWork].every(n => Number.isSafeInteger(n) && n > 0)) return invalid();
          const aligned = x => [step,step/2].every(dx => Math.abs((x-base)/dx-Math.round((x-base)/dx)) < 1e-7);
          if (!aligned(end) || sorted.some(t => t[0] < base || t[1] > end || !t.every(aligned)) ||
              Math.abs(budget-Math.round(budget/unit)*unit) > 1e-9 || pool.some(a=>!Number.isInteger(a.cost/unit))) return invalid();
          const cells = Math.round((end-base)/step), rows = Math.round(budget/unit)+1;
          const work = n => (n*rows+2)*pool.length;
          const bytes = n => rows*(2*n+1)*4*Float64Array.BYTES_PER_ELEMENT;
          const totalWorkBound = work(cells)+STRESS_CASES.length*work(2*cells);
          if (!Number.isSafeInteger(cells) || cells < 1 || !Number.isSafeInteger(rows) ||
              !Number.isSafeInteger(totalWorkBound) || totalWorkBound > maxTotalWork ||
              2*cells*rows > maxCells || work(2*cells)>maxWork || bytes(2*cells)>maxBytes)
            return direct ? directResult({ comparisonStatus:'limit', totalWorkBound, arrayByteBound:bytes(2*cells) }) :
              result('limit', null, { totalWorkBound, arrayByteBound:bytes(2*cells) });
          const run = (scenario, dx) => plan({ ...opts, targets:sorted, step:dx, ...scenario,
            objective:'reference', terminalCost:(x,rem)=>rem, outsideCost:0, inspectActions:true });
          const initial = run(STRESS_CASES[0],step);
          const refined = STRESS_CASES.map(s => ({ scenario:s.name, ...run(s,step/2) }));
          const evidence = { initial, refined, totalWorkBound, arrayByteBound:bytes(2*cells),
            evaluated:[initial,...refined].reduce((n,r)=>n+(r.evaluated??0),0), method:'bounded-reference' };
          if ([initial,...refined].some(r=>!r.rootActions || r.status==='limit'))
            return result('incomplete-evidence',null,evidence);
          const same = (a,b) => a.gym===b.gym && a.cost===b.cost;
          const find = (r,a) => r.rootActions.find(v=>same(v.action,a));
          // A candidate with no modeled continuation in any of the tested scenarios is
          // not supported by this comparison. Positive values are conditional, not a
          // probability floor or proof that one shared policy achieves them all.
          const supportedActions = candidates.filter(c=>c.ranges.every(r=>r && r[1]<=MAX_STAT) &&
            refined.every(r=>find(r,c.action)?.p>0));
          const choose = r => supportedActions.reduce((best,c) => {
            const v=find(r,c.action);
            if (!v || !(v.p>0)) return best;
            return !best || v.p>best.p+1e-7 || (Math.abs(v.p-best.p)<=1e-7 && v.score<best.score-1e-5) ? v : best;
          },null);
          const nominal=choose(refined[0]), coarseChoice=choose(initial);
          if (!nominal) return direct ? directResult({ ...evidence, comparisonStatus:'no-supported-continuation' }) :
            result(handoffs.length?'alternative-target':'no-supported-continuation',null,evidence);
          if (!coarseChoice || !same(coarseChoice.action,nominal.action)) return direct ?
            directResult({ ...evidence, comparisonStatus:'grid-sensitive' }) : result('grid-sensitive',null,evidence);
          const chosen=candidates.find(c=>same(c.action,nominal.action));
          const scenarioEvidence=refined.map(r=>({ scenario:r.scenario,...find(r,nominal.action) }));
          // A more expensive covered direct action is an independent fallback. Do not
          // trade it for a cheaper uncertain path solely because of a capped score.
          // Near-one tolerance here is numerical roundoff only, not a game safety margin.
          if (direct && !(coarseChoice.p >= 1-1e-10 && coarseChoice.score < direct.action.cost &&
              scenarioEvidence.every(v=>v.p>=1-1e-10 && v.score<direct.action.cost)))
            return directResult({ ...evidence, comparisonStatus:'cheaper-continuation-not-established' });
          return result('modeled-candidate', nominal.action, { ...evidence, ranges:chosen.ranges,
            p:nominal.p, score:nominal.score, spent:nominal.spent, outsideProbability:nominal.outsideProbability,
            scenarioEvidence, conditionalContinuation:true });
        }

        module.exports = { gain, happyLoss, project, contains, actions, uniformGain, prefix, expectation, solve, plan,
          prepareRecoveryScreen, prepareRecoveryCost, validatePlan, recommendLocal, oneTrainEnvelope, STRESS_CASES };
      },
      './nice-screen': (module, require) => {
        ﻿'use strict';

        // Offline optimistic profile screening. No recommendation or reachability claim.
        const targets = require('./nice-targets');
        const solver = require('./nice-solver');
        const NAMES = ['strength', 'speed', 'defense', 'dexterity'];
        const MAX = targets.MAX_TRAINING_STAT;
        const buffer = new ArrayBuffer(8), view = new DataView(buffer);
        function up(x) {
          if (x === Infinity) return x;
          if (x === 0) return Number.MIN_VALUE;
          view.setFloat64(0, x); view.setBigUint64(0, view.getBigUint64(0) + 1n);
          return view.getFloat64(0);
        }

        // Match the solver's per-stat eligibility before checking this screen's
        // integer-energy indexing requirement. Fractional eligible costs are errors.
        function eligibleGyms(gyms, stat) {
          const actions = solver.actions(gyms, stat, false, Number.MAX_VALUE, 1);
          if (actions.some(a => !Number.isSafeInteger(a.cost)))
            throw Error('Eligible gym energy must be a positive safe integer');
          return actions.map(a => a.gym);
        }

        // The combined happiness-dependent offset is nondecreasing for 0..99999:
        // its derivative is at least (8.4 - .023619) * H**.05. The rounded
        // multiplier is also nondecreasing; positive factors and clamping preserve this.
        // happyUpper must cover the entire modeled sequence, including any restoration.
        function envelope({ start, coarse, happyUpper, gyms, stat, perk, horizon, bias, spread, maxWork, maxBytes }) {
          if (!Number.isFinite(start) || start < 0 || start > MAX || typeof coarse !== 'boolean' ||
              !Number.isFinite(happyUpper) || happyUpper < 0 || happyUpper > 99999 ||
              !Number.isSafeInteger(horizon) || horizon < 0 || !Number.isFinite(perk) || perk <= 0 ||
              !Number.isFinite(bias) || bias <= -1 || !Number.isFinite(spread) || spread < 0 ||
              !Array.isArray(gyms) || !NAMES.includes(stat) ||
              !Number.isSafeInteger(maxWork) || maxWork < 0 || !Number.isSafeInteger(maxBytes) || maxBytes < 0)
            throw Error('Invalid envelope inputs');
          if (!Number.isSafeInteger((horizon + 1) * (gyms.length + 1)) ||
              (horizon + 1) * (gyms.length + 1) > maxWork || (horizon + 1) * 8 > maxBytes)
            throw Error('Envelope limit');
          const actions = eligibleGyms(gyms, stat);
          const initial = Math.min(MAX, coarse ? up(start + 1) : up(start));
          const values = new Float64Array(horizon + 1); values[0] = initial;
          for (let e = 1; e <= horizon; e++) {
            let best = values[e - 1];
            if (best < MAX) for (const gym of actions) {
              if (gym.energy > e) continue;
              const x = values[e - gym.energy];
              if (x >= MAX) { best = MAX; break; }
              const g = solver.gain(x, happyUpper, gym, stat, perk);
              if (!g) throw Error('Unsupported gain inputs');
              // Inflate each arithmetic stage to avoid underestimating due to rounding.
              const addition = up(up(g.mean * up(1 + bias)) + up(g.width * spread));
              best = Math.max(best, Math.min(MAX, up(x + addition)));
            }
            values[e] = best;
          }
          return values;
        }

        function screen({ stats, gyms, happyUpper, perks, horizon, bias, spread, limits }) {
          const keys = ['maxWork', 'maxBytes', 'maxBlocks', 'maxIntervals', 'maxProfiles', 'maxAllocations'];
          if (!limits || keys.some(k => !Number.isSafeInteger(limits[k]) || limits[k] < 0) ||
              !Number.isSafeInteger(horizon) || horizon < 0 || !stats || !perks || !Array.isArray(gyms) ||
              !Number.isFinite(happyUpper) || happyUpper < 0 || happyUpper > 99999 ||
              !Number.isFinite(bias) || bias <= -1 || !Number.isFinite(spread) || spread < 0) throw Error('Invalid screening inputs');
          const account = targets.inspectAccount(stats);
          if (NAMES.some(n => !account.stats[n])) return { status: 'unknown', account, allocations: [] };
          // Estimates include conservative per-entry allowances, not engine heap guarantees.
          let work = 0, bytes = 0, intervalCount = 0, profileCount = 0;
          const groups = {}, envelopes = {};
          function charge(w, b = 0) { work += w; bytes += b; return work <= limits.maxWork && bytes <= limits.maxBytes; }
          const incomplete = reason => ({ status: 'limit', reason, account, groups, allocations: [], work, estimatedBytes: bytes, intervalCount, profileCount });
          for (const name of NAMES) {
            const stat = account.stats[name], byProfile = new Map();
            function add(profile, candidate) {
              const key = `${profile.count69},${profile.count420}`;
              let group = byProfile.get(key);
              if (!group) {
                if (++profileCount > limits.maxProfiles || !charge(1, 128)) return false;
                group = { profile, minEnergy: candidate.minEnergy, candidates: [] }; byProfile.set(key, group);
              }
              if (++intervalCount > limits.maxIntervals || !charge(1, 128)) return false;
              group.candidates.push(candidate); group.minEnergy = Math.min(group.minEnergy, candidate.minEnergy);
              return true;
            }
            groups[name] = [];
            if (!add(stat.profile, { kind: 'unchanged', value: stat.unchanged.value, minEnergy: 0 })) return incomplete('group-limit');
            const integer = BigInt(stat.integer);
            if (!stat.protected && integer < BigInt(MAX)) {
              if (!Number.isFinite(perks[name]) || perks[name] <= 0) return { status: 'unknown', reason: 'perk', account, groups, allocations: [] };
              const cost = (horizon + 1) * (gyms.length + 1);
              const eligibilityWork = gyms.length + 1;
              if (!charge(eligibilityWork)) return incomplete('eligibility-limit');
              if (!eligibleGyms(gyms, name).length) {
                groups[name] = [...byProfile.values()];
                continue;
              }
              if (!Number.isSafeInteger(cost) || !charge(cost - eligibilityWork, (horizon + 1) * 8)) return incomplete('envelope-limit');
              const coarse = stat.unchanged.value.kind === 'coarse';
              const start = coarse ? Number(stat.integer) : Number(stat.unchanged.value.value);
              if (!Number.isFinite(start)) return { status: 'unknown', reason: 'precision', account, groups, allocations: [] };
              const env = envelope({ start, coarse, happyUpper, gyms, stat: name, perk: perks[name], horizon, bias, spread,
                maxWork: cost, maxBytes: (horizon + 1) * 8 });
              envelopes[name] = env;
              const end = Math.min(MAX, Math.floor(env[horizon]) + 1);
              // Reserve space before the generator allocates its boundary and output arrays.
              const availableBytes = Math.max(0, limits.maxBytes - bytes);
              const blockCap = Math.min(limits.maxBlocks, Math.floor(availableBytes / 512));
              const intervalCap = Math.min(limits.maxIntervals - intervalCount, Math.floor(availableBytes / 512));
              const result = targets.generateStatIntervals(stat, { lower: Number(stat.integer), upper: end,
                maxBlocks: blockCap, maxWork: Math.max(0, limits.maxWork - work), maxIntervals: Math.max(0, intervalCap) });
              if (result.status !== 'complete') return incomplete('target-' + (result.reason || result.status));
              if (!charge(result.workEstimate || 0, result.blocks * 2 * 64)) return incomplete('target-limit');
              for (const t of result.intervals) {
                let lo = 0, hi = horizon;
                while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (env[mid] >= t.lower) hi = mid; else lo = mid + 1; }
                if (!charge(Math.ceil(Math.log2(horizon + 2)))) return incomplete('work');
                if (!add(t, { kind: 'interval', lower: t.lower, upper: t.upper, minEnergy: lo })) return incomplete('group-limit');
              }
            }
            groups[name] = [...byProfile.values()];
          }
          const allocations = [], chosen = [];
          function visit(index, n69, n420, energy) {
            if (!charge(1)) return false;
            if (energy > horizon) return true;
            if (index === NAMES.length) {
              if (n69 && n420 && n69 + n420 >= 5) {
                if (allocations.length >= limits.maxAllocations || !charge(1, 96)) return false;
                allocations.push({ profiles: [...chosen], minEnergy: energy });
              }
              return true;
            }
            for (let i = 0; i < groups[NAMES[index]].length; i++) {
              const g = groups[NAMES[index]][i]; chosen.push(i);
              const ok = visit(index + 1, n69 + g.profile.count69, n420 + g.profile.count420, energy + g.minEnergy);
              chosen.pop(); if (!ok) return false;
            }
            return true;
          }
          if (!visit(0, 0, 0, 0)) return incomplete('allocation-limit');
          return { status: 'complete', account, groups, allocations, envelopes, work, estimatedBytes: bytes, intervalCount, profileCount };
        }
        module.exports = { envelope, screen };
      },
      './nice-training': (module, require) => {
        'use strict';

        const solver = require('./nice-solver');
        const { MAX_TRAINING_STAT: MAX } = require('./nice-targets');

        const validRange = range => Array.isArray(range) && range.length === 2 &&
          range.every(Number.isFinite) && range[0] >= 0 && range[0] <= range[1];
        const validHappiness = happy => happy && validRange(happy.bounds) && happy.bounds[1] <= 99999 &&
          Number.isFinite(happy.expected) && happy.expected >= happy.bounds[0] && happy.expected <= happy.bounds[1];
        const natural = value => Number.isSafeInteger(value) && value >= 0;
        const STRESS = solver.STRESS_CASES;

        function eligibleActions(gyms, stat) {
          const pool = solver.actions(gyms, stat, false, Number.MAX_VALUE, 1);
          if (pool.some(action => !natural(action.cost))) throw Error('Invalid gym energy');
          return pool;
        }

        function advance(range, bounds, gym, stat, perk, { bias, spread }) {
          if (bounds[0] === bounds[1])
            return solver.oneTrainEnvelope(range, bounds[0], { gym }, stat, perk, { bias, spread });
          // Stat and the combined rounded happiness contribution are nondecreasing
          // throughout the supported domain (see the accepted screening envelope).
          const a = solver.gain(range[0], bounds[0], gym, stat, perk);
          const b = solver.gain(range[1], bounds[1], gym, stat, perk);
          if (!a || !b) return null;
          const lo = range[0] + Math.max(0, a.mean * (1 + bias) - a.width * spread);
          const hi = range[1] + b.mean * (1 + bias) + b.width * spread;
          if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
          const slack = 1e-12 * Math.max(1, hi);
          return [Math.max(range[0], lo - slack), hi + slack];
        }

        function depletion(happy, cost) {
          // Expected follows the clamped mean-loss trajectory. Near zero, clipping
          // this trajectory is an approximation to the mean of clipped outcomes.
          const [lo, hi] = happy.bounds;
          return { expected: Math.max(0, happy.expected - solver.happyLoss(cost)),
            bounds: [Math.max(0, lo - Math.round(cost * 6 / 10)), Math.max(0, hi - Math.round(cost * 4 / 10))] };
        }

        function batchStep(previous, gym, stat, perk) {
          const scenarios = previous.scenarios.map((scenario, i) => {
            const range = scenario.status === 'supported'
              ? advance(scenario.range, previous.happiness.bounds, gym, stat, perk, STRESS[i]) : null;
            return { name: scenario.name, range, status: range && range[1] <= MAX ? 'supported' : 'outside-model' };
          });
          return { count: previous.count + 1, energy: previous.energy + gym.energy,
            happiness: depletion(previous.happiness, gym.energy), scenarios };
        }

        function initialBatch(range, happiness) {
          return { count: 0, energy: 0, happiness,
            scenarios: STRESS.map(({ name }) => ({ name, range, status: 'supported' })) };
        }

        function projectBulk({ range, happiness, gym, stat, perk, restricted, energyBudget, maxWork }) {
          if (!validRange(range) || range[1] > MAX || !validHappiness(happiness) ||
              typeof restricted !== 'boolean' || !natural(energyBudget) || !natural(maxWork) ||
              !Number.isFinite(perk) || perk <= 0) throw Error('Invalid bulk inputs');
          if (restricted) return { status: 'protected', batches: [], work: 0 };
          if (!eligibleActions([gym], stat).length)
            return { status: 'no-eligible-action', batches: [], work: 0 };
          if (gym.energy > energyBudget) return { status: 'horizon-exhausted', batches: [], work: 0 };
          const batches = [];
          let previous = initialBatch(range, happiness), work = 0;
          while (previous.energy <= energyBudget - gym.energy) {
            const nextWork = 2 * previous.scenarios.filter(s => s.status === 'supported').length;
            if (nextWork > maxWork - work) return { status: 'limit', batches, work };
            work += nextWork;
            previous = batchStep(previous, gym, stat, perk);
            batches.push(previous);
            if (previous.scenarios.every(s => s.status !== 'supported')) return { status: 'outside-model', batches, work };
          }
          return { status: 'complete', batches, work };
        }

        // Intervals from the screen are ordered and disjoint. Coalesce touching
        // intervals of the same profile to answer union queries without scanning.
        function targetUnion(group) {
          const union = [];
          for (const candidate of group.candidates) {
            if (candidate.kind !== 'interval') continue;
            const { lower, upper } = candidate;
            const last = union.at(-1);
            if (last && last[1] >= lower) last[1] = Math.max(last[1], upper);
            else union.push([lower, upper]);
          }
          return union;
        }

        function firstIndexEndingAfter(union, x) {
          let lo = 0, hi = union.length;
          while (lo < hi) {
            const mid = Math.floor((lo + hi) / 2);
            if (union[mid][1] <= x) lo = mid + 1;
            else hi = mid;
          }
          return lo;
        }

        const firstEndingAfter = (union, x) => union[firstIndexEndingAfter(union, x)];

        function covers(union, range) {
          const target = firstEndingAfter(union, range[0]);
          return !!target && target[0] <= range[0] && range[1] < target[1];
        }

        function oneTrainEvidence(start, happiness, gym, stat, perk, union, charge, queryWork) {
          // The actual precise root needs no grid for a single train. Atoms from the
          // nonnegative gain clamp still use exact half-open target membership.
          const gain = solver.gain(start, happiness, gym, stat, perk);
          const evidence = [];
          for (const { name, bias, spread } of STRESS) {
            let probability = 0;
            for (const { lo, hi, p } of solver.uniformGain(start, gain.mean * (1 + bias), gain.width * spread)) {
              if (!charge(queryWork)) return null;
              if (lo === hi) {
                if (covers(union, [lo, hi])) probability += p;
                continue;
              }
              for (let i = firstIndexEndingAfter(union, lo); i < union.length && union[i][0] < hi; i++) {
                if (!charge(1)) return null;
                const [a, b] = union[i];
                probability += p * (Math.min(b, hi) - Math.max(a, lo)) / (hi - lo);
              }
            }
            evidence.push({ scenario: name, p: Math.min(1, probability) });
          }
          return evidence;
        }

        function gcd(a, b) {
          while (b) [a, b] = [b, a % b];
          return a;
        }

        function optimisticRate(ceiling, happiness, rateGym, stat, perk, { bias, spread }) {
          const gain = solver.gain(ceiling, happiness, rateGym, stat, perk);
          return (gain.mean * (1 + bias) + gain.width * spread) * (1 + 1e-12);
        }

        function usefulHorizon(start, end, happiness, pool, stat, perk, horizon, unit) {
          const lossPerEnergy = Math.max(...pool.map(a => Math.round(a.cost * 6 / 10) / a.cost));
          const lowestHappiness = Math.max(0, happiness - horizon * lossPerEnergy);
          const lowerRate = Math.min(...pool.map(({ gym, cost }) => {
            const gain = solver.gain(start, lowestHappiness, gym, stat, perk);
            return Math.max(0, gain.mean * .997 - gain.width * 2) / cost;
          }));
          // Every additional train gains at least this much per energy in the
          // enclosing stress and happiness range. Spending beyond this bound
          // passes the entire union, even with the weakest currently usable gym.
          const slack = 1e-12 * Math.max(1, end);
          const energyBeforeOvershoot = (end - start + slack) / (lowerRate * (1 - 1e-12));
          return Math.max(0, Math.min(horizon, Math.floor(energyBeforeOvershoot / unit) * unit));
        }

        // Consecutive horizons roughly double. Each horizon evaluates one equivalent
        // target union, clipped only above an optimistic upper envelope.
        function numericalRegion(start, happiness, pool, rateGym, stat, perk, union, horizon) {
          // Before reaching a target's upper bound no train can start beyond it.
          // This overestimates total gain by assuming best dots/E, maximum happiness,
          // both upward stresses together and every train starting at the region ceiling.
          const ceiling = union.at(-1)[1];
          const upper = start + horizon * optimisticRate(ceiling, happiness, rateGym, stat, perk, { bias: .003, spread: 2 });
          const top = Math.min(ceiling, Math.floor(upper + 1e-12 * Math.max(1, upper)) + 1);
          const targets = [];
          let narrowest = Infinity;
          for (const [lo, hi] of union) {
            if (lo >= top) break;
            if (hi <= start) continue;
            const end = Math.min(hi, top);
            targets.push([lo, end]);
            narrowest = Math.min(narrowest, end - lo);
          }
          if (!targets.length) return null;
          const base = Math.floor(start), end = targets.at(-1)[1];
          const eligible = pool.filter(a => a.cost <= horizon);
          const widths = eligible.map(({ gym }) => solver.gain(start, happiness, gym, stat, perk).width);
          const ordered = [...widths].sort((a, b) => a - b);
          // Use representative gain variation so an extreme narrow action cannot
          // make the entire comparison unaffordable. Every affordable action remains
          // in both grids. Record which distributions are narrower than a fine cell.
          const aligned = value => 2 ** Math.floor(Math.log2(value));
          const coarsestStep = aligned(Math.min(1, narrowest / 4));
          const preferredStep = aligned(Math.min(coarsestStep, ordered[Math.floor(ordered.length / 2)] / 2));
          return { base, end, targets, gyms: eligible.map(a => a.gym), widths, preferredStep, coarsestStep };
        }

        function gridEstimate(region, step, horizon, unit) {
          const { base, end, targets, gyms } = region;
          const rows = horizon / unit + 1, cells = (end - base) / step;
          const work = (STRESS.length * (2 * cells * rows + 2) + cells * rows + 2) * gyms.length;
          const arrayBytes = ((2 * cells + 1) + STRESS.length * (4 * cells + 1)) * rows * 32;
          // The recurrence scans the target union for containment; count those visits
          // in addition to the solver's transition-work measure.
          const aggregateWork = (work * 4 + cells * rows * (1 + 2 * STRESS.length)) * (targets.length + 1);
          const estimatedBytes = arrayBytes + 1024 + gyms.length * 1536;
          return { base, end, step, targets, gyms, work, arrayBytes, aggregateWork, estimatedBytes, maxCells: 2 * cells * rows };
        }

        // Inputs are one stat and its profile groups from a completed screen, evaluated
        // at the caller's current happiness. Budgets cover this invocation as a whole.
        // The caller supplies verified precise readings and fresh happiness; modeled
        // batch outputs are enclosures and cannot be passed as precise observations.
        function evaluateProfile({ group, current, recoveryGroups = [], happiness, gyms, stat, perk,
          energyBudget, available, limits }) {
          if (!group || !current || !Array.isArray(group.candidates) || !Array.isArray(recoveryGroups) ||
              !Array.isArray(gyms) || !validHappiness(happiness) || !natural(energyBudget) || !natural(available) ||
              !limits || !natural(limits.maxWork) || !natural(limits.maxBytes)) throw Error('Invalid profile inputs');
          const candidates = [], handoffs = [], numerical = [];
          let numericalPreflight = null;
          const coverage = { batches: 0, outcomes: {}, targetIntervals: 0, numericalStatus: 'not-run' };
          let work = 0, bytes = 0, numericalBytes = 0, numericalWork = 0, limit = null;
          function charge(w, b = 0) {
            if (!natural(w) || !natural(b) || w > limits.maxWork - work || b > limits.maxBytes - bytes) {
              limit ??= { reason: !natural(w) || w > limits.maxWork - work ? 'work' : 'memory',
                attemptedWork: w, attemptedBytes: b };
              return false;
            }
            work += w;
            bytes += b;
            return true;
          }
          const done = status => ({ status: limit ? 'limit' : status, limit, candidates, handoffs, numerical,
            numericalPreflight, coverage,
            screenOptimisticEnergyLowerBound: group.minEnergy, work, estimatedBytes: bytes, numericalBytes, numericalWork });
          const sameProfile = other => other.profile.count69 === current.profile.count69 &&
            other.profile.count420 === current.profile.count420;
          if (sameProfile(group)) {
            candidates.push({ kind: 'unchanged', value: current.unchanged.value, immediateEnergy: 0,
              conditionalModeledSpend: null, remainingExpenditure: 0, recoveryExpenditure: null });
            return done('already-qualified');
          }
          if (current.protected) return done('protected');
          const observation = current.unchanged.value;
          const coarse = observation.kind === 'coarse';
          const start = Number(coarse ? observation.lower : observation.value);
          const range = [start, coarse ? start + 1 : start];
          if (!validRange(range) || range[1] > MAX)
            return done('outside-model');
          if (BigInt(Math.floor(start)) !== BigInt(current.integer)) return done('precision-needed');
          if (!Number.isFinite(perk) || perk <= 0) return done('unknown-perk');
          if (!charge(gyms.length + recoveryGroups.length, gyms.length * 384 + recoveryGroups.length * 96)) return done('unresolved');
          const eligible = eligibleActions(gyms, stat);
          if (!eligible.length) return done('no-eligible-action');
          const pool = eligible.filter(a => a.cost <= energyBudget);
          if (!pool.length) return done('horizon-exhausted');
          if (pool.some(a => {
            const gain = solver.gain(MAX, happiness.bounds[1], a.gym, stat, perk);
            return !gain || !Number.isFinite(MAX + gain.mean * 1.003 + gain.width * 2);
          })) return done('outside-model');

          const intervalCount = recoveryGroups.reduce((n, other) => n + other.candidates.length, group.candidates.length);
          if (!charge(intervalCount, intervalCount * 80)) return done('unresolved');
          const union = targetUnion(group);
          coverage.targetIntervals = union.length;
          if (!union.length) return done('no-target-intervals');
          const recovery = recoveryGroups.map(other => ({ profile: other.profile, union: targetUnion(other), already: sameProfile(other) }));
          for (const other of recovery) {
            if (other.already && charge(1, 128))
              handoffs.push({ profile: other.profile, kind: 'unchanged', value: observation, immediateEnergy: 0,
                conditionalModeledSpend: null, requiresRevalidation: true });
          }
          const queryWork = Math.ceil(Math.log2(union.length + 1)) + 1;
          const recoveryWork = recovery.reduce((sum, other) => sum + Math.ceil(Math.log2(other.union.length + 1)) + 1, 0);
          const minCost = Math.min(...pool.map(a => a.cost));
          const exact = !coarse && happiness.bounds[0] === happiness.bounds[1];
          const rateGym = { energy: 1, dots: { [stat]: Math.max(...pool.map(a => a.gym.dots[stat])) } };
          let cheapestCovered = Infinity;
          const streams = pool.map(({ gym }) => ({ gym, next: initialBatch(range, happiness) }));

          // Round-robin across gyms so a large affordable batch range in one gym
          // cannot consume all projection work before other gyms get a first look.
          let active = streams.length;
          while (active && !limit) {
            if (!charge(streams.length)) break;
            for (const stream of streams) {
              if (limit) break;
              if (stream.done) continue;
              const { gym } = stream;
              if (stream.next.energy > energyBudget - gym.energy ||
                  stream.next.scenarios.every(s => s.status !== 'supported' || s.range[0] >= union.at(-1)[1] && !recovery.length)) {
                stream.done = true;
                active--;
                continue;
              }
              if (!charge(STRESS.length * (4 + 2 * queryWork + recoveryWork))) break;
              const batch = stream.next = batchStep(stream.next, gym, stat, perk);
              const action = { gym, count: batch.count, cost: batch.energy };
              const scenarioOutcomes = batch.scenarios.map(s => {
                if (s.status !== 'supported') return s.status;
                const target = firstEndingAfter(union, s.range[0]);
                if (!target) return 'passed';
                if (target[0] > s.range[1]) return 'undershoot';
                return target[0] <= s.range[0] && s.range[1] < target[1] ? 'covered' : 'partial';
              });
              const direct = scenarioOutcomes.every(s => s === 'covered');
              const followups = [];
              const precisionOpportunities = [];
              const continuation = [];
              const remaining = energyBudget - action.cost;
              if (!direct && scenarioOutcomes.some(s => s === 'undershoot' || s === 'partial' || s === 'covered')) {
                // Test a common fixed next train under the same persistent stress.
                // If even the minimum possible next landing has passed every later
                // target, monotone training within the horizon cannot recover it.
                const earliest = STRESS.map(() => Infinity);
                for (const next of pool) {
                  if (next.cost > remaining) continue;
                  if (!charge(STRESS.length * (4 + queryWork))) break;
                  const ranges = batch.scenarios.map((s, j) => {
                    if (s.status !== 'supported') return null;
                    const result = advance(s.range, batch.happiness.bounds, next.gym, stat, perk, STRESS[j]);
                    // Unknown numerical/model bounds cannot support an exclusion.
                    earliest[j] = Math.min(earliest[j], result?.[0] ?? s.range[0]);
                    return result;
                  });
                  const matches = ranges.map(r => r && r[1] <= MAX ? firstEndingAfter(union, r[0]) : null);
                  if (matches.every((target, j) => target && target[0] <= ranges[j][0] && ranges[j][1] < target[1])) {
                    if (!charge(1, 352)) break;
                    followups.push({ action: next, ranges, happiness: depletion(batch.happiness, next.cost),
                      immediateEnergy: next.cost, coveredSequenceEnergy: action.cost + next.cost });
                  } else if (matches.every((target, j) => target && target[0] <= ranges[j][1])) {
                    if (!charge(1, 352)) break;
                    // The common next gym can intersect equivalent targets under each
                    // scenario. A new precise observation is needed at the handoff.
                    precisionOpportunities.push({ gym: next.gym, immediateEnergy: next.cost,
                      targetIntersections: matches, requiresObservation: true,
                      keptBelowTargets: matches.every(([lo], j) => batch.scenarios[j].range[1] < lo) });
                  }
                }
                if (!limit) {
                  for (let j = 0; j < scenarioOutcomes.length; j++) {
                    if (scenarioOutcomes[j] !== 'undershoot') continue;
                    const [, upper] = batch.scenarios[j].range;
                    const target = firstEndingAfter(union, earliest[j]);
                    if (remaining < minCost) scenarioOutcomes[j] = 'horizon-exhausted';
                    else if (!target) scenarioOutcomes[j] = 'skipped-next-train';
                    else {
                      const rate = optimisticRate(union.at(-1)[1], batch.happiness.bounds[1], rateGym, stat, perk, STRESS[j]);
                      const gap = Math.max(0, target[0] - upper - 1e-12 * Math.max(1, target[0]));
                      const lowerBound = Math.max(minCost, gap / rate);
                      scenarioOutcomes[j] = lowerBound > remaining ? 'horizon-exhausted' : 'unresolved-undershoot';
                      continuation.push({ scenario: STRESS[j].name, earliestUnexcludedTarget: target,
                        optimisticRemainingEnergyLowerBound: lowerBound });
                    }
                  }
                }
              }
              for (const outcome of scenarioOutcomes) coverage.outcomes[outcome] = (coverage.outcomes[outcome] ?? 0) + 1;
              coverage.batches++;
              const partial = scenarioOutcomes.some(s => s === 'partial' || s === 'covered');
              const conditionalEvidence = exact && batch.count === 1 && partial && !direct &&
                batch.scenarios.every(s => s.status === 'supported')
                ? oneTrainEvidence(start, happiness.expected, gym, stat, perk, union, charge, queryWork) : null;
              const kind = direct ? 'covered' : followups.length ? 'covered-continuation' :
                partial ? 'partial' : precisionOpportunities.length ? 'precision-handoff' :
                  scenarioOutcomes.every(s => s === 'unresolved-undershoot') ? 'unresolved-progression' : null;
              const evidence = { action, affordable: action.cost <= available, scenarios: batch.scenarios,
                happiness: batch.happiness, scenarioOutcomes, immediateEnergy: action.cost,
                conditionalModeledSpend: null, recoveryExpenditure: null };
              if (kind && charge(1, 1024)) {
                candidates.push({ ...evidence, kind, followups, precisionOpportunities, continuation, conditionalEvidence,
                  remainingExpenditure: direct ? 0 : null });
                if (direct) cheapestCovered = Math.min(cheapestCovered, action.cost);
                for (const next of followups) cheapestCovered = Math.min(cheapestCovered, next.coveredSequenceEnergy);
              }
              for (const other of recovery) {
                if (batch.scenarios.every(s => s.status === 'supported' && covers(other.union, s.range))) {
                  if (!charge(1, 640)) break;
                  handoffs.push({ ...evidence, kind: 'covered', profile: other.profile, requiresRevalidation: true });
                }
              }
            }
          }

          if (limit) return done('unresolved');
          const unit = pool.reduce((divisor, a) => gcd(divisor, a.cost), 0);
          // Compare strictly cheaper multistep paths against covered alternatives.
          // A covered action costing at most two cheapest trains needs no DP tie-break.
          const comparisonHorizon = Math.floor(Math.min(energyBudget, cheapestCovered - 1) / unit) * unit;
          const maxHorizon = exact ? usefulHorizon(start, union.at(-1)[1], happiness.expected, pool, stat, perk,
            comparisonHorizon, unit) : comparisonHorizon;
          coverage.numericalHorizonLimit = maxHorizon;
          if (!exact || cheapestCovered <= 2 * minCost || maxHorizon < 2 * minCost) {
            coverage.numericalStatus = !exact ? 'precise-observation-needed' : 'shortcut';
            return done(candidates.length ? 'evaluated' : 'unresolved');
          }

          const firstTarget = firstEndingAfter(union, start);
          if (!firstTarget) return done('unresolved');
          const arrivalRate = optimisticRate(firstTarget[0], happiness.expected, rateGym, stat, perk, { bias: .003, spread: 2 });
          const gap = Math.max(0, firstTarget[0] - start - 1e-12 * Math.max(1, firstTarget[0]));
          const arrivalEnergy = Math.ceil(gap / arrivalRate / unit) * unit;
          let horizon = Math.max(2 * minCost, arrivalEnergy);
          let comparingLonger = false;

          function evaluateGrid(region, estimate) {
            const { aggregateWork, estimatedBytes, arrayBytes, work: solverWork, ...grid } = estimate;
            coverage.lastAttemptedNumericalHorizon = horizon;
            const narrowGyms = grid.gyms.filter((gym, i) => region.widths[i] * 2 < grid.step / 2);
            numericalPreflight = { horizon, base: grid.base, end: grid.end, step: grid.step,
              preferredStep: region.preferredStep, gymCount: grid.gyms.length, targetCount: grid.targets.length,
              narrowGyms, attemptedWork: aggregateWork, estimatedBytes };
            if (!charge(aggregateWork, estimatedBytes)) return null;
            numericalBytes += arrayBytes;
            numericalWork += solverWork;
            const result = solver.recommendLocal({ ...grid, state: { stat: start, happy: happiness.expected },
              stat, perk, restricted: false, budget: horizon, available, unit, maxWork: solverWork,
              maxTotalWork: solverWork, maxBytes: arrayBytes, maxIntervals: grid.targets.length, maxGyms: grid.gyms.length });
            numerical.push({ ...numericalPreflight, targets: grid.targets, actualWork: result.evaluated ?? 0, ...result });
            coverage.numericalStatus = result.comparisonStatus ?? result.status;
            return result;
          }

          if (horizon > maxHorizon) coverage.numericalStatus = 'beyond-horizon';
          while (horizon <= maxHorizon) {
            if (!charge(union.length + pool.length)) break;
            const region = numericalRegion(start, happiness.expected, pool, rateGym, stat, perk, union, horizon);
            if (region) {
              let step = region.preferredStep || region.coarsestStep;
              let estimate = gridEstimate(region, step, horizon, unit);
              // Each dyadic relaxation still leaves at least four base cells per
              // target. The solver compares the base and half-step grids.
              while (step < region.coarsestStep &&
                  (estimate.aggregateWork > limits.maxWork - work || estimate.estimatedBytes > limits.maxBytes - bytes)) {
                step *= 2;
                estimate = gridEstimate(region, step, horizon, unit);
              }
              let result = evaluateGrid(region, estimate);
              if (!result) {
                if (!comparingLonger && candidates.some(c => c.precisionOpportunities?.length || c.kind === 'covered-continuation'))
                  coverage.numericalStatus = 'reobserve-after-progression';
                break;
              }
              if ((result.comparisonStatus ?? result.status) === 'grid-sensitive') {
                // The previous fine resolution becomes the base so the retry can
                // compare it against one new dyadic refinement at the same horizon.
                result = evaluateGrid(region, gridEstimate(region, step / 2, horizon, unit));
                if (!result) break;
              }
              if (result.status === 'modeled-candidate') {
                // The recurrence spends energy on modeled misses as well as hits.
                // Recovery and eventual completion costs are outside this comparison.
                candidates.push({ kind: 'numerical', action: result.action, affordable: result.affordable,
                  horizon, step: numericalPreflight.step,
                  immediateEnergy: result.action.cost, conditionalModeledSpend: result.spent, cappedRankingScore: result.score,
                  outsideProbability: result.outsideProbability, assumptions: result.refined[0].assumptions,
                  remainingExpenditure: null, recoveryExpenditure: null, conditionalEvidence: result.scenarioEvidence,
                  happiness: depletion(happiness, result.action.cost), scenarios: result.ranges.map((r, i) =>
                    ({ name: STRESS[i].name, range: r, status: 'supported' })) });
                // Compare one nearby budget that permits another cheapest train,
                // within the existing covered-cost and useful-gain bounds. Full
                // completion here uses the solver's numerical roundoff tolerance.
                if (comparingLonger || horizon === maxHorizon || result.scenarioEvidence.every(s => s.p >= 1 - 1e-10)) break;
                comparingLonger = true;
                horizon = Math.min(maxHorizon, horizon + minCost);
                continue;
              }
              if (result.status === 'limit' || result.status === 'incomplete-evidence') {
                limit = { reason: 'solver', status: result.status };
                break;
              }
            }
            if (comparingLonger || horizon === maxHorizon) break;
            horizon = Math.min(maxHorizon, horizon * 2);
          }
          return done(candidates.length ? 'evaluated' : 'unresolved');
        }

        module.exports = { projectBulk, evaluateProfile };
      },
      './nice-allocation': (module, require) => {
        'use strict';

        const { actions, STRESS_CASES } = require('./nice-solver');
        const { evaluateProfile } = require('./nice-training');

        const STATS = ['strength', 'speed', 'defense', 'dexterity'];
        const ALL_STRESSES = (1 << STRESS_CASES.length) - 1;
        const natural = value => Number.isSafeInteger(value) && value >= 0;

        function ordersOf(stats) {
          if (!stats.length) return [[]];
          const starts = stats.map((stat, index) => ordersOf(stats.filter((_, i) => i !== index))
            .map(tail => [stat, ...tail]));
          return starts[0].flatMap((_, i) => starts.map(orders => orders[i]));
        }

        function hitMask(evidence) {
          return STRESS_CASES.reduce((mask, { name }, i) =>
            evidence.some(entry => entry.scenario === name && entry.p > 0) ? mask | (1 << i) : mask, 0);
        }

        function stressNames(mask) {
          return STRESS_CASES.filter((_, i) => mask & (1 << i)).map(({ name }) => name);
        }

        function numericalHappiness(candidate, lossRate) {
          // The root train is known. Subsequent actions and their losses vary with
          // outcomes. Reserve the entire solver horizon and enclose even immediate
          // completion. The expected trajectory uses the solver's mean-spend proxy.
          const unspent = candidate.horizon - candidate.immediateEnergy;
          const [lo, hi] = candidate.happiness.bounds;
          const lower = Math.max(0, lo - Math.ceil(unspent * lossRate));
          const laterSpend = candidate.conditionalModeledSpend - candidate.immediateEnergy;
          const expected = candidate.happiness.expected - laterSpend * candidate.assumptions.happinessPerEnergy;
          return { expected: Math.min(hi, Math.max(lower, expected)), bounds: [lower, hi] };
        }

        function stageOptions(result, lossRate, charge) {
          const covered = [], partial = [], numerical = [];
          let needsObservation = false;
          function add(bucket, index, mode, energy, happiness, mask, followup) {
            if (!charge(1, 160)) return false;
            const stressCount = STRESS_CASES.reduce((count, _, i) => count + Number(!!(mask & (1 << i))), 0);
            bucket.push({ candidate: index, mode, reservedEnergy: energy, happiness, mask, followup, stressCount });
            return true;
          }
          for (const [index, candidate] of result.candidates.entries()) {
            if (!charge(1)) break;
            if (candidate.precisionOpportunities?.length) needsObservation = true;
            const outcomes = candidate.scenarioOutcomes;
            const intersecting = outcomes?.reduce((mask, value, i) =>
              value === 'covered' || value === 'partial' ? mask | (1 << i) : mask, 0) ?? 0;
            const supported = candidate.conditionalEvidence ? hitMask(candidate.conditionalEvidence) : ALL_STRESSES;
            if (candidate.kind === 'numerical' && supported === ALL_STRESSES) {
              add(numerical, index, 'numerical', candidate.horizon, numericalHappiness(candidate, lossRate), ALL_STRESSES);
            } else if (outcomes?.every(outcome => outcome === 'covered')) {
              add(covered, index, 'covered', candidate.immediateEnergy, candidate.happiness, ALL_STRESSES);
            } else if (intersecting & supported) {
              // Range intersection is conditional evidence when decimals or future
              // happiness are uncertain. It carries no inferred hit probability.
              add(partial, index, 'partial', candidate.immediateEnergy, candidate.happiness, intersecting & supported);
            }
            for (const [followup, next] of (candidate.followups ?? []).entries()) {
              if (!add(covered, index, 'covered', next.coveredSequenceEnergy, next.happiness, ALL_STRESSES, followup)) break;
            }
          }
          const buckets = [covered, partial, numerical];
          for (const bucket of buckets) {
            if (!charge(bucket.length * Math.ceil(Math.log2(bucket.length + 1)))) break;
            bucket.sort((a, b) => b.stressCount - a.stressCount || a.reservedEnergy - b.reservedEnergy);
          }
          return { buckets, needsObservation };
        }

        // The screen must cover this snapshot's inputs and evaluation horizon.
        // Each stat has one stage, so untrained stats retain their observed values.
        // Happiness after training is a forecast. Stress identities are carried in
        // the referenced local evidence without multiplying stage probabilities.
        function evaluateAllocations({ screened, gyms, perks, happiness, energyBudget, available,
          allocationIndices, limits }) {
          const caps = ['maxWork', 'maxBytes', 'maxProfileWork', 'maxProfileBytes', 'maxPathsPerOrder'];
          if (!screened || screened.status !== 'complete' || !Array.isArray(gyms) || !perks ||
              !Number.isFinite(happiness) || happiness < 0 || happiness > 99999 ||
              !natural(energyBudget) || !natural(available) || !limits || caps.some(key => !natural(limits[key])) ||
              !limits.maxPathsPerOrder || (allocationIndices !== undefined && !Array.isArray(allocationIndices)))
            throw Error('Invalid allocation inputs');

          const allocations = [], localEvaluations = [];
          const count = allocationIndices?.length ?? screened.allocations.length;
          const coverage = { allocationCount: count, orderCount: 0, ordersAttempted: 0,
            localCalls: 0, cacheHits: 0, numericalCalls: 0, numericalTransitions: 0, localLimits: 0,
            skippedContinuations: 0, reservationExcludedContinuations: 0 };
          const cache = new Map(), schedules = new Map();
          let work = 0, estimatedBytes = 0, limit = null, orderRounds = 0;
          function charge(w, bytes = 0) {
            if (limit) return false;
            if (w > limits.maxWork - work || bytes > limits.maxBytes - estimatedBytes) {
              limit = w > limits.maxWork - work ? 'work' : 'memory';
              return false;
            }
            work += w;
            estimatedBytes += bytes;
            return true;
          }
          const done = () => ({ status: limit ? 'limit' :
            coverage.skippedContinuations || coverage.reservationExcludedContinuations || coverage.localLimits ? 'partial' : 'evaluated',
            limit, allocations, localEvaluations, stressCases: STRESS_CASES, coverage, work, estimatedBytes,
            requestedAllocationIndices: allocationIndices ?? null,
            unevaluatedAllocationCount: count - allocations.length });

          if (!charge(count * STATS.length + gyms.length * STATS.length, count * 512 + gyms.length * 96)) return done();
          const selected = new Set();
          for (let i = 0; i < count; i++) {
            const index = allocationIndices ? allocationIndices[i] : i;
            const allocation = screened.allocations[index];
            if (!natural(index) || !allocation || selected.has(index)) throw Error('Invalid allocation index');
            selected.add(index);
            const changed = [], unchanged = [], minimumByStat = {};
            for (const [position, stat] of STATS.entries()) {
              const current = screened.account.stats[stat];
              const group = screened.groups[stat][allocation.profiles[position]];
              if (group.profile.count69 === current.profile.count69 && group.profile.count420 === current.profile.count420) {
                unchanged.push({ stat, profile: current.profile, value: current.unchanged.value, immediateEnergy: 0 });
              } else {
                changed.push(stat);
                minimumByStat[stat] = group.minEnergy;
              }
            }
            const key = changed.join(',');
            if (!schedules.has(key)) {
              const orders = ordersOf(changed);
              if (!charge(orders.length * STATS.length, orders.length * 128)) break;
              schedules.set(key, orders);
            }
            const plannedOrders = schedules.get(key);
            orderRounds = Math.max(orderRounds, plannedOrders.length);
            coverage.orderCount += plannedOrders.length;
            allocations.push({ index, profiles: allocation.profiles, optimisticEnergyLowerBound: allocation.minEnergy,
              unchanged, minimumByStat, plannedOrders, orders: [] });
          }
          if (limit) return done();

          const maxLossRates = {};
          for (const stat of STATS) {
            const pool = actions(gyms, stat, false, energyBudget, 1);
            maxLossRates[stat] = pool.reduce((rate, { cost }) => Math.max(rate, Math.round(cost * 6 / 10) / cost), 0);
          }

          function local(entry, stat, path) {
            if (!charge(1)) return null;
            const groupIndex = entry.profiles[STATS.indexOf(stat)];
            const remaining = energyBudget - path.reservedEnergy;
            const rootAvailable = path.stages.length ? 0 : available;
            const { expected, bounds } = path.happiness;
            // All other model inputs are fixed during this evaluation. Completed
            // evidence on preferred grids can be looked up without repeating its
            // work. Limited and coarsened calls still depend on their original caps.
            const snapshot = [stat, groupIndex, expected, ...bounds, remaining, rootAvailable].join('|');
            const complete = localEvaluations[cache.get(snapshot)];
            if (complete) {
              coverage.cacheHits++;
              return complete;
            }
            const maxWork = Math.min(limits.maxProfileWork, limits.maxWork - work - 1);
            const maxBytes = Math.min(limits.maxProfileBytes, limits.maxBytes - estimatedBytes - 384);
            const key = [snapshot, maxWork, maxBytes].join('|');
            const cached = localEvaluations[cache.get(key)];
            if (cached) {
              coverage.cacheHits++;
              return cached;
            }
            if (!charge(1, 384)) return null;
            const current = screened.account.stats[stat];
            const group = screened.groups[stat][groupIndex];
            const result = evaluateProfile({ group, current, happiness: path.happiness, gyms, stat, perk: perks[stat],
              energyBudget: remaining, available: rootAvailable,
              limits: { maxWork, maxBytes } });
            charge(result.work, result.estimatedBytes);
            coverage.localCalls++;
            coverage.numericalCalls += result.numerical.length;
            coverage.numericalTransitions += result.numerical.reduce((sum, call) => sum + call.actualWork, 0);
            if (result.status === 'limit') coverage.localLimits++;
            const record = { id: localEvaluations.length, stat, groupIndex, energyBudget: remaining,
              available: rootAvailable, inputHappiness: path.happiness, result };
            localEvaluations.push(record);
            cache.set(key, record.id);
            if (result.status !== 'limit' && result.numerical.every(call =>
              call.step <= call.preferredStep && call.comparisonStatus !== 'limit'))
              cache.set(snapshot, record.id);
            Object.assign(record, stageOptions(result, maxLossRates[stat], charge));
            return record;
          }

          function orderEvidence(entry, order) {
            let frontier = [{ happiness: { expected: happiness, bounds: [happiness, happiness] },
              reservedEnergy: 0, fixedEnergy: 0, conditional: false, mask: ALL_STRESSES, stages: [] }];
            const paths = [];
            let skippedContinuations = 0, reservationExcludedContinuations = 0;
            let optimisticLaterEnergy = order.reduce((sum, stat) => sum + entry.minimumByStat[stat], 0);
            for (const stat of order) {
              optimisticLaterEnergy -= entry.minimumByStat[stat];
              const sources = [];
              for (const path of frontier) {
                const record = local(entry, stat, path);
                if (!record || limit) {
                  paths.push({ ...path, status: 'unvisited-stage', nextStat: stat, localEvaluation: record?.id });
                  continue;
                }
                const totalOptions = record.buckets.reduce((sum, bucket) => sum + bucket.length, 0);
                const restrict = totalOptions > 0 && (path.mask !== ALL_STRESSES || optimisticLaterEnergy > 0);
                if (restrict && !charge(totalOptions, totalOptions * 8)) {
                  paths.push({ ...path, status: 'unvisited-stage', nextStat: stat, localEvaluation: record.id });
                  continue;
                }
                let excluded = 0;
                const stageBudget = energyBudget - path.reservedEnergy - optimisticLaterEnergy;
                const buckets = restrict ? record.buckets.map(bucket => bucket.filter(option => {
                  if (!(option.mask & path.mask)) return false;
                  if (option.reservedEnergy <= stageBudget) return true;
                  // A numerical option reserves its full horizon. This exclusion
                  // describes the forecast's reservation, not eventual expenditure.
                  excluded++;
                  return false;
                })) : record.buckets;
                reservationExcludedContinuations += excluded;
                if (buckets.some(bucket => bucket.length)) {
                  sources.push({ path, record, buckets, size: buckets.reduce((sum, bucket) => sum + bucket.length, 0) });
                } else {
                  paths.push({ ...path, status: excluded ? 'reservation-blocked' : totalOptions ? 'scenario-conflict' :
                    record.needsObservation ? 'precision-handoff' : 'unresolved',
                    nextStat: stat, localEvaluation: record.id, ...(excluded ? { optimisticLaterEnergy } : {}) });
                }
              }

              // Interleave distinct evidence types and incoming paths before spending
              // more capacity on one. Within a type try broader stress coverage and
              // lower reserved energy first.
              const next = [];
              const total = sources.reduce((sum, source) => sum + source.size, 0);
              if (total) {
                for (let rank = 0; next.length < Math.min(total, limits.maxPathsPerOrder) && !limit; rank++) {
                  for (const { path, record, buckets } of sources) {
                    for (const bucket of buckets) {
                      if (next.length === limits.maxPathsPerOrder || !charge(1)) break;
                      const option = bucket[rank];
                      if (!option || !charge(1, 416)) continue;
                      const { candidate, mode, reservedEnergy, happiness: after, followup, mask } = option;
                      const evidence = record.result.candidates[candidate];
                      const stage = { stat, profileIndex: record.groupIndex, localEvaluation: record.id, candidate, followup,
                        status: mode === 'covered' ? 'supported' : 'conditional', method: mode,
                        happinessSource: path.stages.length ? 'projected' : 'observed',
                        happinessAfterBasis: mode === 'numerical' ? 'solver-mean-spend' : 'fixed-actions',
                        happinessBefore: path.happiness, happinessAfter: after, immediateEnergy: evidence.immediateEnergy,
                        affordableNow: path.stages.length ? null : evidence.affordable,
                        scenarios: stressNames(mask),
                        reservedEnergy, conditionalModeledSpend: evidence.conditionalModeledSpend,
                        recoveryExpenditure: null };
                      next.push({ happiness: after, reservedEnergy: path.reservedEnergy + reservedEnergy,
                        fixedEnergy: mode === 'numerical' || path.fixedEnergy === null ? null : path.fixedEnergy + reservedEnergy,
                        conditional: path.conditional || mode !== 'covered', mask: path.mask & mask, stages: [...path.stages, stage] });
                    }
                  }
                }
                if (limit) {
                  for (const { path, record } of sources)
                    paths.push({ ...path, status: 'unvisited-stage', nextStat: stat, localEvaluation: record.id });
                }
                skippedContinuations += total - next.length;
              }
              frontier = next;
              if (!frontier.length || limit) break;
            }
            for (const path of frontier) {
              const nextStat = order[path.stages.length];
              paths.push({ ...path, status: nextStat ? 'unvisited-stage' : path.conditional ? 'conditional' : 'supported', nextStat });
            }
            coverage.skippedContinuations += skippedContinuations;
            coverage.reservationExcludedContinuations += reservationExcludedContinuations;
            return { order, paths: paths.map(({ mask, ...path }) => ({ ...path, scenarios: stressNames(mask) })),
              skippedContinuations, reservationExcludedContinuations, status: limit ? 'limit' : 'evaluated' };
          }

          // First compare one order per allocation, then revisit the remaining orders.
          // This limits how much a single assignment can consume before others begin.
          for (let round = 0; round < orderRounds && !limit; round++) {
            for (const entry of allocations) {
              if (round >= entry.plannedOrders.length) continue;
              if (!charge(1, 416)) break;
              const order = entry.plannedOrders[round];
              entry.orders.push(orderEvidence(entry, order));
              coverage.ordersAttempted++;
              if (limit) break;
            }
          }
          return done();
        }

        module.exports = { evaluateAllocations };
      },
      './nice-recommendation': (module, require) => {
        'use strict';

        const { inspectAccount } = require('./nice-targets');
        const { screen } = require('./nice-screen');
        const { evaluateAllocations } = require('./nice-allocation');
        const { STRESS_CASES, prepareRecoveryScreen } = require('./nice-solver');

        const STATS = ['strength', 'speed', 'defense', 'dexterity'];
        const natural = value => Number.isSafeInteger(value) && value >= 0;
        const profileKey = profile => [profile.count69, profile.count420].join(',');
        const sameInterval = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

        function profilesFor(screened, allocation) {
          return STATS.map((stat, i) => profileKey(screened.groups[stat][allocation.profiles[i]].profile));
        }

        function prerequisites(account, gyms, perks) {
          return JSON.stringify([STATS.map(stat => [account.stats[stat].protected, perks[stat]]),
            gyms.filter(gym => gym?.available === true).map(gym =>
              [gym.id ?? gym.name ?? null, gym.energy, STATS.map(stat => gym.dots?.[stat])])]);
        }

        // One candidate per unseen stat/profile contribution before revisiting the
        // remainder. Screen energy guides enumeration only.
        function allocationOrder(screened, retained) {
          const ordered = screened.allocations.map((allocation, index) => ({ index, lower: allocation.minEnergy,
            profiles: profilesFor(screened, allocation) })).sort((a, b) => a.lower - b.lower);
          const seen = new Set(), diverse = [], rest = [];
          for (const entry of ordered) {
            const keys = entry.profiles.map((profile, i) => i + ':' + profile);
            const matches = retained && entry.profiles.every((profile, i) => profile === retained.profiles[i]);
            if (matches) diverse.unshift(entry.index);
            else if (keys.some(key => !seen.has(key))) diverse.push(entry.index);
            else rest.push(entry.index);
            keys.forEach(key => seen.add(key));
          }
          return diverse.concat(rest);
        }

        function fullNumerical(candidate) {
          return candidate.conditionalEvidence?.length === STRESS_CASES.length &&
            candidate.conditionalEvidence.every(stress => stress.p >= 1 - 1e-10);
        }

        function candidatesFor(evidence, screened, reserve) {
          const choices = [], handoffs = [];
          for (const assignment of evidence.allocations) {
            const firstOnly = new Set();
            const profiles = profilesFor(screened, assignment);
            for (const order of assignment.orders) {
              for (const path of order.paths) {
                if (!reserve(1, 0)) return { choices, handoffs };
                const first = path.stages[0];
                const local = evidence.localEvaluations[first?.localEvaluation ?? path.localEvaluation];
                if (!local) continue;
                const common = { profiles, order: order.order, stat: local.stat, allocationIndex: assignment.index,
                  optimisticEnergyLowerBound: assignment.optimisticEnergyLowerBound, searchStatus: local.result.status };
                if (first) {
                  const candidate = local.result.candidates[first.candidate];
                  const complete = path.status === 'supported' || path.status === 'conditional';
                  const numericalStages = path.stages.filter(stage => stage.method === 'numerical');
                  const full = complete && path.stages.every(stage => stage.method === 'covered' ||
                    (stage.method === 'numerical' && fullNumerical(
                      evidence.localEvaluations[stage.localEvaluation].result.candidates[stage.candidate])));
                  // Solver spend is useful for comparisons only for whole forecasts
                  // with modeled full completion, and remains conditional.
                  const spend = complete && numericalStages.every(stage => fullNumerical(
                    evidence.localEvaluations[stage.localEvaluation].result.candidates[stage.candidate]))
                    ? path.stages.reduce((sum, stage) =>
                      sum + (stage.conditionalModeledSpend ?? stage.reservedEnergy), 0) : null;
                  if ((complete || first.method !== 'partial') && reserve(1, 384)) choices.push({ ...common, candidate, path, first, complete, full, spend,
                    tier: full ? 0 : complete && candidate.kind === 'numerical' ? 1 :
                      complete && first.method === 'covered' ? 1 : complete ? 3 : 4 });
                } else {
                  if (reserve(1, 192)) handoffs.push({ ...common, status: path.status, coverage: local.result.coverage,
                    limit: local.result.limit });
                }
                // Later stages need a new observation before they can supply a root
                // action. Only root bulk prefixes can be considered here.
                if (first && first.stat !== order.order[0]) continue;
                if (firstOnly.has(local)) continue;
                firstOnly.add(local);
                for (const candidate of local.result.candidates) {
                  if (!reserve(1, 0)) return { choices, handoffs };
                  for (const opportunity of candidate.precisionOpportunities ?? []) {
                    if (!reserve(1, 0)) return { choices, handoffs };
                    if (!opportunity.keptBelowTargets || !opportunity.targetIntersections.every(
                      target => sameInterval(target, opportunity.targetIntersections[0]))) continue;
                    if (!reserve(1, 320)) return { choices, handoffs };
                    choices.push({ ...common, candidate, opportunity, complete: false, full: false, spend: null, tier: 2 });
                  }
                }
              }
            }
          }
          return { choices, handoffs };
        }

        function compare(a, b) {
          if (a.tier !== b.tier) return a.tier - b.tier;
          const energy = choice => choice.spend ?? choice.path?.reservedEnergy ??
            choice.candidate.immediateEnergy + choice.opportunity.immediateEnergy;
          if (a.full && b.full) {
            // Both paths account for completion under the model. A probability of
            // hitting on their first action does not measure recovery exposure for
            // a covered sequence. Prefer fixed expenditure when the costs tie.
            return energy(a) - energy(b) ||
              Number(b.path.status === 'supported') - Number(a.path.status === 'supported') ||
              a.candidate.immediateEnergy - b.candidate.immediateEnergy;
          }
          const coverage = choice => choice.path?.scenarios?.length ?? STRESS_CASES.length;
          if (coverage(a) !== coverage(b)) return coverage(b) - coverage(a);
          const excluded = choice => choice.candidate.scenarioOutcomes?.filter(
            status => status === 'passed' || status === 'skipped-next-train').length ?? 0;
          if (excluded(a) !== excluded(b)) return excluded(a) - excluded(b);
          // A demonstrated adaptive finish is stronger than intersection alone.
          // Use scenario-wise dominance when both root alternatives quantify hits.
          const am = a.candidate.conditionalEvidence, bm = b.candidate.conditionalEvidence;
          if (a.stat === b.stat && am?.length === STRESS_CASES.length && bm?.length === STRESS_CASES.length) {
            const dominates = (x, y) => x.every(m => m.p >= y.find(n => n.scenario === m.scenario).p) &&
              x.some(m => m.p > y.find(n => n.scenario === m.scenario).p);
            if (dominates(am, bm)) return -1;
            if (dominates(bm, am)) return 1;
          }
          return energy(a) - energy(b) || a.candidate.immediateEnergy - b.candidate.immediateEnergy;
        }

        function pick(choices) {
          return choices.reduce((best, candidate) => !best || compare(candidate, best) < 0 ? candidate : best, null);
        }

        function recoveryEvidence(choice, screened, gyms, perks, happiness) {
          const { candidate, stat, opportunity } = choice;
          if (choice.first?.method === 'covered') return { status: 'covered-in-model', recoveryCost: null };
          const position = STATS.indexOf(stat);
          const group = screened.groups[stat][screened.allocations[choice.allocationIndex].profiles[position]];
          const target = opportunity?.targetIntersections[0] ?? null;
          const bounds = target ? STRESS_CASES.map((stress, i) => {
            const project = prepareRecoveryScreen({ happiness: [0, happiness], gyms, stat, perk: perks[stat],
              currentTarget: target, laterTargets: [], maxIntervals: 1, maxGyms: gyms.length, ...stress });
            const [lo, hi] = candidate.scenarios[i].range;
            return { scenario: stress.name, lowLanding: project(lo), highLanding: project(hi) };
          }) : [];
          return { status: opportunity ? 'observed-precision-required-after-batch' :
            candidate.kind === 'numerical' ? 'conditional-continuation' : 'unresolved-on-miss',
            recoveryCost: null, continuation: candidate.continuation ?? [],
            optimisticAllocationLowerBound: choice.optimisticEnergyLowerBound,
            // The witness supports reaching a planning window. Individual landings
            // still require a fresh observation and a reachable finish.
            target, bounds,
            modeledExposure: candidate.conditionalEvidence ?? null,
            outOfGrid: candidate.outsideProbability ?? null,
            sameProfileAlternatives: group.candidates.length };
        }

        // One evaluation against fresh observed inputs. An optional completed screen
        // can constrain the equivalent target union for standalone policy comparisons.
        function recommendNice({ stats, gyms, perks, happiness, energyBudget, available, limits,
          previousPlan, recalculate = false, activeGym, screened }) {
          const account = inspectAccount(stats);
          if (account.qualification === 'detected') return { status: 'qualified', account };
          if (account.qualification === 'unknown') return { status: 'unknown-observation', account };
          if (!Array.isArray(gyms) || !perks || !natural(available) || !natural(energyBudget) ||
              !Number.isFinite(happiness) || happiness < 0 || happiness > 99999 ||
              !limits?.screen || !limits?.allocation || !natural(limits.batchSize) || !limits.batchSize)
            throw Error('Invalid recommendation inputs');
          const signature = prerequisites(account, gyms, perks);
          const passed = previousPlan?.target && account.stats[previousPlan.stat] &&
            Number(account.stats[previousPlan.stat].integer) >= previousPlan.target[1] &&
            profileKey(account.stats[previousPlan.stat].profile) !== previousPlan.profiles[STATS.indexOf(previousPlan.stat)];
          const retained = !recalculate && !passed && previousPlan?.signature === signature ? previousPlan : null;
          const search = screened ?? screen({ stats, gyms, perks, happyUpper: happiness, horizon: energyBudget,
            bias: .003, spread: 2, limits: limits.screen });
          if (screened && STATS.some(stat => JSON.stringify(screened.account.stats[stat]) !== JSON.stringify(account.stats[stat])))
            throw Error('Screen does not match the observed stats');
          if (search.status !== 'complete') return { status: search.status === 'limit' ? 'search-limit' : 'unknown-prerequisite',
            account, search: { status: search.status, reason: search.reason } };
          const count = search.allocations.length;
          let work = 0, bytes = 0, evaluated = 0, exhausted = false, limitedPasses = 0, offset = 0, prunedByCoveredEnergy = 0;
          function reserve(nextWork, nextBytes) {
            if (nextWork > limits.allocation.maxWork - work || nextBytes > limits.allocation.maxBytes - bytes) {
              exhausted = true;
              return false;
            }
            work += nextWork;
            bytes += nextBytes;
            return true;
          }
          if (!reserve(count * (STATS.length + Math.ceil(Math.log2(count + 1))), count * 256))
            return { status: 'search-limit', account, plan: retained, search: { allocationCount: count, evaluated, exhausted } };
          const indices = allocationOrder(search, retained);
          const passes = [], choices = [], handoffs = [];
          while (offset < indices.length) {
            if (work >= limits.allocation.maxWork || bytes >= limits.allocation.maxBytes) {
              exhausted = true;
              break;
            }
            const selected = indices.slice(offset, offset + (retained && offset === 0 &&
              profilesFor(search, search.allocations[indices[0]]).every((p, i) => p === retained.profiles[i]) ? 1 : limits.batchSize));
            const pass = evaluateAllocations({ screened: search, gyms, perks, happiness, energyBudget, available,
              allocationIndices: selected, limits: { ...limits.allocation,
                maxBytes: Math.floor((limits.allocation.maxBytes - bytes) * 7 / 8),
                maxWork: Math.floor((limits.allocation.maxWork - work) * 7 / 8) } });
            passes.push(pass);
            work += pass.work;
            bytes += pass.estimatedBytes;
            evaluated += pass.allocations.filter(a => a.orders.some(order => order.status === 'evaluated')).length;
            if (pass.status === 'limit') limitedPasses++;
            const found = candidatesFor(pass, search, reserve);
            choices.push(...found.choices);
            handoffs.push(...found.handoffs);
            offset += selected.length;
            const best = pick(choices);
            if (exhausted || (offset === 1 && retained && best?.complete &&
                best.profiles.every((p, i) => p === retained.profiles[i]) && (!retained.complete || best.tier <= retained.tier))) break;
            // Only a fixed, covered path supplies a ceiling for this comparison.
            // A numerical path's conditional spend or horizon cannot rule out cheaper
            // alternatives. Consider every remaining bound, including ties.
            if (best?.path?.status === 'supported') {
              let canCompete = false;
              for (let i = offset; i < indices.length; i++) {
                if (!reserve(1, 0)) break;
                if (search.allocations[indices[i]].minEnergy <= best.path.fixedEnergy) {
                  canCompete = true;
                  break;
                }
              }
              if (!canCompete) {
                if (!exhausted) prunedByCoveredEnergy = indices.length - offset;
                break;
              }
            }
          }
          const incumbent = retained && pick(choices.filter(c => c.profiles.every((p, i) => p === retained.profiles[i]) &&
            (!retained.complete || c.complete && c.tier <= retained.tier)));
          const selected = incumbent || pick(choices);
          const searchEvidence = { screenWork: search.work, screenBytes: search.estimatedBytes, work, estimatedBytes: bytes,
            energyBudget, allocationCount: indices.length, evaluated, unvisitedAllocations: indices.length - offset,
            prunedByCoveredEnergy,
            exhausted: exhausted || limitedPasses > 0, limitedPasses,
            boundedComposition: passes.some(pass => pass.status === 'partial' || pass.status === 'limit'), passes };
          if (!selected) {
            const precision = handoffs.find(item => account.stats[item.stat].unchanged.value.kind === 'coarse' &&
              item.coverage.numericalStatus === 'precise-observation-needed');
            return { status: precision ? 'precision-required' : searchEvidence.exhausted ? 'search-limit' : 'unresolved',
              account, precision: precision ?? null, handoffs, search: searchEvidence,
              reason: !indices.length ? 'no-allocation-within-screen-horizon' : 'no-supported-next-action',
              plan: searchEvidence.exhausted || precision && retained &&
                precision.profiles.every((p, i) => p === retained.profiles[i]) ? retained : null };
          }
          const { candidate, stat } = selected;
          const precisionNeeded = selected.first?.method === 'partial' &&
            account.stats[stat].unchanged.value.kind === 'coarse';
          const affordable = candidate.immediateEnergy <= available;
          const recovery = recoveryEvidence(selected, search, gyms, perks, happiness);
          const plan = { profiles: selected.profiles, signature, tier: selected.tier, complete: selected.complete,
            order: selected.order, stat, target: recovery.target ?? (incumbent && retained.stat === stat ? retained.target : null) };
          if (precisionNeeded) return { status: 'precision-required', account, plan,
            precision: { stat, supportingEvidence: selected }, search: searchEvidence };
          return { status: affordable ? 'candidate' : 'insufficient-energy', account,
            plan,
            allocationStatus: incumbent ? 'retained' : previousPlan ? 'reassessed' : 'selected',
            recommendation: { stat, action: candidate.action, affordable,
              gymMatches: activeGym === undefined ? null : activeGym === candidate.action.gym ||
                (candidate.action.gym.id !== undefined && activeGym === candidate.action.gym.id),
              executionStatus: 'requires-live-validation', supportingEvidence: selected, recovery,
              immediateEnergy: candidate.immediateEnergy, conditionalModeledSpend: selected.spend,
              localConditionalModeledSpend: candidate.conditionalModeledSpend,
              precisionAfterBatch: !!selected.opportunity },
            search: searchEvidence };
        }

        module.exports = { recommendNice };
      },
      './nice-long-term': (module, require) => {
        ﻿'use strict';

        // Standalone research prototype. Estimates are conditional, not actionable guarantees.
        const { inspectAccount, digitProfile, MAX_TRAINING_STAT } = require('./nice-targets');
        const solver = require('./nice-solver');
        const NAMES = ['strength', 'speed', 'defense', 'dexterity'];

        // Counters are intentionally separate: their units are different and cannot
        // be added as if they were measured CPU time. Share one ledger for a planning
        // generation, including each precision handoff. Local bytes are cumulative
        // engine estimates; actual heap and target-layer memory are not measured.
        function createPlanningBudget(limits) {
          const keys = ['targetWork','estimatorWork','assignments','transitionWork','localWork','localBytes','handoffs'];
          if (!limits || keys.some(k => !Number.isSafeInteger(limits[k]) || limits[k] < 0)) throw Error('Invalid planning budget');
          const remaining = { ...limits }, used = Object.fromEntries(keys.map(k => [k, 0]));
          return {
            available: key => remaining[key],
            charge(key, amount) {
              if (!keys.includes(key) || !Number.isSafeInteger(amount) || amount < 0 || amount > remaining[key]) return false;
              remaining[key] -= amount; used[key] += amount; return true;
            },
            snapshot: () => ({ remaining: { ...remaining }, used: { ...used } })
          };
        }

        // Digit DP finds the first integer meeting a requested minimum profile without
        // enumerating the intervening integers. Counts are saturated at the requested minima.
        function nextPattern(lower, min69, min420, budget) {
          if (!Number.isSafeInteger(lower) || lower < 0 || !Number.isInteger(min69) || !Number.isInteger(min420) ||
              min69 < 0 || min420 < 0 || !budget || !Number.isSafeInteger(budget.remaining) || budget.remaining < 0) throw Error('Invalid target request');
          const ceiling = String(MAX_TRAINING_STAT - 1);
          for (let length = String(lower).length; length <= ceiling.length; length++) {
            const low = length === String(lower).length ? String(lower) : '1' + '0'.repeat(length - 1);
            const high = length === ceiling.length ? ceiling : '9'.repeat(length);
            const memo = new Set();
            function search(pos, prev, a, b, lowTight, highTight) {
              if (--budget.remaining < 0) return null;
              if (pos === length) return a >= min69 && b >= min420 ? '' : null;
              if (a + Math.ceil((length - pos) / 2) < min69 || b + Math.ceil((length - pos + 1) / 3) < min420) return null;
              const key = [pos, prev, a, b, lowTight, highTight].join(':');
              if (memo.has(key)) return null;
              const lo = Math.max(pos === 0 && length > 1 ? 1 : 0, lowTight ? Number(low[pos]) : 0);
              const hi = highTight ? Number(high[pos]) : 9;
              for (let digit = lo; digit <= hi; digit++) {
                const token = prev + digit;
                const aa = Math.min(min69, a + (token.endsWith('69') ? 1 : 0));
                const bb = Math.min(min420, b + (token.endsWith('420') ? 1 : 0));
                const suffix = search(pos + 1, token.slice(-2), aa, bb, lowTight && digit === lo && digit === Number(low[pos]), highTight && digit === Number(high[pos]));
                if (suffix !== null) return String(digit) + suffix;
                if (budget.remaining < 0) return null;
              }
              memo.add(key); return null;
            }
            const value = search(0, '', 0, 0, true, true);
            if (value !== null) return Number(value);
            if (budget.remaining < 0) return null;
          }
          return null;
        }

        function generateTargets(lower, budget) {
          const found = new Map();
          for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5 - a; b++) {
            if (!a && !b) continue;
            let cursor = lower;
            for (let i = 0; i < 2; i++) {
              const n = nextPattern(cursor, a, b, budget);
              if (n === null) break;
              const p = digitProfile(String(n));
              // A ten-integer block is cheap to verify exactly and preserves width
              // where a fixed prefix has the same full digit profile for every suffix.
              let upper = n + 1;
              const end = Math.min(MAX_TRAINING_STAT, Math.floor(n / 10) * 10 + 10);
              while (upper < end && budget.remaining > 0) {
                budget.remaining--;
                const q = digitProfile(String(upper));
                if (q.count69 !== p.count69 || q.count420 !== p.count420) break;
                upper++;
              }
              found.set(n, { lower: n, upper, ...p });
              // Appending a free decimal digit yields a wider, later interval when
              // all ten values have the same complete digit profile.
              const wide = n * 10;
              if (wide >= lower && wide + 10 <= MAX_TRAINING_STAT && budget.remaining >= 10) {
                let same = true;
                for (let j = 0; j < 10; j++) {
                  budget.remaining--;
                  const q = digitProfile(String(wide + j));
                  if (q.count69 !== p.count69 || q.count420 !== p.count420) same = false;
                }
                if (same) found.set(wide, { lower: wide, upper: wide + 10, ...p });
              }
              cursor = upper;
            }
            if (budget.remaining < 0) return { status: 'limit', targets: [...found.values()] };
          }
          return { status: 'selective', targets: [...found.values()].sort((a,b) => a.lower - b.lower) };
        }

        // Repeated sessions restart at the supplied restored happiness; within each
        // session the mean happiness loss is approximated at its midpoint. This is a
        // conditional ranking estimate, not a path or a bound on actual expenditure.
        function estimateEnergy({ start, target, gym, stat, perk, happiness, restoredHappiness, sessionEnergy, maxSessions, maxWork = Number.MAX_SAFE_INTEGER }) {
          if (![start,target,happiness,restoredHappiness,sessionEnergy,maxSessions].every(Number.isFinite) ||
              start < 0 || target < start || target > MAX_TRAINING_STAT || happiness < 0 || happiness > 99999 || restoredHappiness < 0 || restoredHappiness > 99999 ||
              !Number.isSafeInteger(sessionEnergy) || sessionEnergy <= 0 || !Number.isSafeInteger(maxSessions) || maxSessions <= 0 ||
              !Number.isSafeInteger(gym?.energy) || gym.energy <= 0 || !Number.isSafeInteger(maxWork) || maxWork < 0) throw Error('Invalid estimation inputs');
          const trains = Math.floor(sessionEnergy / gym.energy);
          if (!trains) return { status: 'unavailable', energy: null, sessions: 0, work: 0 };
          if (start >= target) return { status: 'estimated', energy: 0, sessions: 0, landing: start, work: 0 };
          let work = 0;
          const exhausted = {};
          const charge = () => { if (work >= maxWork) throw exhausted; work++; };
          function coefficients(initialHappy) {
            const happy = Math.max(0, initialHappy - trains * solver.happyLoss(gym.energy) / 2);
            charge(); const g0 = solver.gain(0, happy, gym, stat, perk);
            charge(); const g1 = solver.gain(1, happy, gym, stat, perk);
            return g0 && g1 ? { q: 1 + g1.mean - g0.mean, b: g0.mean } : null;
          }
          function advance(x, coeff, n) {
            charge();
            const delta = coeff.q - 1;
            return delta === 0 ? x + n * coeff.b : x * Math.exp(n * Math.log1p(delta)) + coeff.b * Math.expm1(n * Math.log1p(delta)) / delta;
          }
          function partial(x, coeff) {
            let lo = 1, hi = trains;
            while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (advance(x, coeff, mid) >= target) hi = mid; else lo = mid + 1; }
            return { count: lo, landing: advance(x, coeff, lo) };
          }
          try {
          const first = coefficients(happiness), restored = coefficients(restoredHappiness);
          if (!first || !restored) return { status: 'unavailable', energy: null, sessions: 0, work };
          const afterFirst = advance(start, first, trains);
          if (afterFirst >= target) { const end = partial(start, first); return { status: 'estimated', energy: end.count * gym.energy, sessions: 1, landing: end.landing, beforeLanding: advance(start, first, end.count - 1), work }; }
          if (maxSessions === 1) return { status: 'limit', energy: null, sessions: 1, work };
          // Every restored session uses the same affine train recurrence, so complete
          // sessions compose into one affine recurrence. Search session count in log time.
          const sessionQ = Math.exp(trains * Math.log1p(restored.q - 1));
          const sessionB = advance(0, restored, trains);
          const sessionCoeff = { q: sessionQ, b: sessionB };
          if (advance(afterFirst, sessionCoeff, maxSessions - 1) < target)
            return { status: 'limit', energy: null, sessions: maxSessions, work };
          let lo = 1, hi = maxSessions - 1;
          while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (advance(afterFirst, sessionCoeff, mid) >= target) hi = mid; else lo = mid + 1; }
          const before = advance(afterFirst, sessionCoeff, lo - 1), end = partial(before, restored);
          return { status: 'estimated', energy: (trains * lo + end.count) * gym.energy, sessions: lo + 1, landing: end.landing, beforeLanding: advance(before, restored, end.count - 1), work };
          } catch (error) {
            if (error !== exhausted) throw error;
            return { status: 'limit', reason: 'work', energy: null, sessions: null, work };
          }
        }

        module.exports = { nextPattern, generateTargets, estimateEnergy };

        // Recovery-screen availability is a conditional ranking category, not a
        // modeled completion guarantee or a fixed recovery-cost penalty.
        function compareAssignments(a, b) {
          return a.unresolvedRecovery - b.unresolvedRecovery || a.estimatedEnergy - b.estimatedEnergy || a.uncertainTargets - b.uncertainTargets;
        }

        // A selective exploratory assignment; it never claims global optimality.
        function selectLongTerm({ stats, gyms, perks, happiness, restoredHappiness, sessionEnergy, limits, previousPlan, budgetLedger }) {
          const account = inspectAccount(stats);
          if (account.qualification === 'unknown') return { status: 'unknown', account };
          if (account.qualification === 'detected') return { status: 'qualified', account };
          if (!limits || !Number.isSafeInteger(limits.targetWork) || !Number.isSafeInteger(limits.maxSessions) ||
              !Number.isSafeInteger(limits.maxAssignments) || !Number.isSafeInteger(limits.perStat) ||
              Math.min(limits.targetWork, limits.maxSessions, limits.maxAssignments, limits.perStat) < 1) throw Error('Invalid limits');
          if (budgetLedger) {
            limits = { ...limits, targetWork: Math.min(limits.targetWork, budgetLedger.available('targetWork')),
              maxSessions: Math.min(limits.maxSessions, budgetLedger.available('estimatorWork')),
              maxAssignments: Math.min(limits.maxAssignments, budgetLedger.available('assignments')) };
            if (!limits.targetWork || !limits.maxSessions || !limits.maxAssignments)
              return { status: 'limit', reason: 'planning-budget', account, budget: budgetLedger.snapshot() };
          }
          const budget = { remaining: limits.targetWork }, groups = {}, gymByStat = {}, sessionWork = { remaining: limits.maxSessions };
          let exhausted = false, prunedCandidates = 0, rejectedFirstTrain = 0;
          for (const stat of NAMES) {
            const state = account.stats[stat], integer = Number(state.integer);
            groups[stat] = [{ unchanged: true, lower: integer, upper: integer + 1, ...state.profile, energy: 0 }];
            const gym = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.energy <= sessionEnergy && Number.isFinite(g.dots?.[stat]) && g.dots[stat] > 0)
              .sort((a,b) => b.dots[stat] - a.dots[stat])[0];
            gymByStat[stat] = gym;
            if (state.protected || integer >= MAX_TRAINING_STAT || !gym || !(perks?.[stat] > 0)) continue;
            const generated = generateTargets(integer + 1, budget);
            if (generated.status === 'limit') exhausted = true;
            const options = [];
            const candidates = [...generated.targets];
            const old = previousPlan?.targets?.[stat];
            if (old && !old.unchanged && Number.isSafeInteger(old.lower) && Number.isSafeInteger(old.upper) &&
                old.lower >= integer && old.upper > old.lower && old.upper <= MAX_TRAINING_STAT &&
                !candidates.some(t => t.lower === old.lower && t.upper === old.upper)) {
              const profile = digitProfile(String(old.lower));
              if (old.upper - old.lower <= 10 && Array.from({length: old.upper - old.lower}, (_, i) => digitProfile(String(old.lower + i)))
                  .every(p => p.count69 === profile.count69 && p.count420 === profile.count420))
                candidates.push({ lower: old.lower, upper: old.upper, ...profile });
            }
            const eligible = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.energy <= sessionEnergy && g.dots?.[stat] > 0);
            for (const target of candidates) {
              const screenCost = eligible.length * solver.STRESS_CASES.length;
              if (budget.remaining < screenCost) { exhausted = true; break; }
              budget.remaining -= screenCost;
              const first = eligible.flatMap(g => solver.STRESS_CASES.map(stress => solver.oneTrainEnvelope([integer, integer + 1], happiness, { gym:g }, stat, perks[stat], stress)));
              if (first.length && first.every(range => range && range[0] >= target.upper)) { rejectedFirstTrain++; continue; }
              if (sessionWork.remaining <= 0) { exhausted = true; break; }
              const estimate = estimateEnergy({ start: integer, target: target.lower, gym, stat, perk: perks[stat], happiness,
                restoredHappiness, sessionEnergy, maxSessions: Math.floor(Number.MAX_SAFE_INTEGER / sessionEnergy), maxWork: sessionWork.remaining });
              sessionWork.remaining -= estimate.work;
              if (sessionWork.remaining < 0) { sessionWork.remaining = 0; exhausted = true; break; }
              if (estimate.status === 'estimated') {
                const inside = estimate.landing >= target.lower && estimate.landing < target.upper;
                let recoveryStatus = inside ? 'nominal-inside' : 'unresolved', recoveryLowerBound = null;
                if (!inside && estimate.landing <= MAX_TRAINING_STAT) {
                  const later = candidates.filter(t => t.lower >= target.upper && t.count69 === target.count69 && t.count420 === target.count420)
                    .slice(0, 7).map(t => [t.lower, t.upper]);
                  const recoveryCost = eligible.length + later.length + 1;
                  if (budget.remaining < recoveryCost) { exhausted = true; break; }
                  budget.remaining -= recoveryCost;
                  const screen = solver.prepareRecoveryScreen({ happiness: [0, Math.max(happiness, restoredHappiness)], gyms: eligible,
                    stat, perk: perks[stat], currentTarget: [target.lower, target.upper], laterTargets: later,
                    maxIntervals: 8, maxGyms: eligible.length, bias: -.003, spread: 2 });
                  const evidence = screen(estimate.landing);
                  recoveryLowerBound = evidence.minimumEnergyLowerBound;
                  if (recoveryLowerBound !== null) recoveryStatus = 'later-target-bound';
                }
                options.push({ ...target, energy: estimate.energy, gymId: gym.id, landing: estimate.landing,
                  landingStatus: inside ? 'nominal-inside' : 'uncertain-crossing', recoveryStatus, recoveryLowerBound });
              }
              else if (estimate.status === 'limit') exhausted = true;
            }
            // Recovery categories are conditional screening evidence, not success probabilities.
            options.sort((a,b) => (a.recoveryStatus === 'unresolved' ? 1 : 0) - (b.recoveryStatus === 'unresolved' ? 1 : 0) || a.energy - b.energy || b.upper - b.lower - (a.upper - a.lower));
            const diverse = [], seen = new Set();
            for (const option of options) { const key = option.count69 + ',' + option.count420; if (!seen.has(key)) { seen.add(key); diverse.push(option); } }
            for (const option of options) if (!diverse.includes(option)) diverse.push(option);
            const selected = diverse.slice(0, limits.perStat);
            const prior = old && options.find(o => o.lower === old.lower && o.upper === old.upper);
            if (prior && !selected.includes(prior)) selected.push(prior);
            prunedCandidates += Math.max(0, options.length - selected.length);
            groups[stat].push(...selected);
          }
          let visits = 0, best, retained;
          // Retain two best assignments that leave every existing match untouched.
          // This uses the same bounded traversal as ordinary selection.
          const safeAlternatives = [];
          const sameAssignment = (a, b) => NAMES.every(name => a.targets[name].lower === b.targets[name].lower &&
            a.targets[name].upper === b.targets[name].upper);
          function considerAlternative(candidate) {
            if (!NAMES.every(name => {
              const profile = account.stats[name].profile;
              return !(profile.count69 || profile.count420) || candidate.targets[name].unchanged;
            })) return;
            if (safeAlternatives.some(other => sameAssignment(other, candidate))) return;
            safeAlternatives.push(candidate);
            safeAlternatives.sort(compareAssignments);
            if (safeAlternatives.length > 2) safeAlternatives.pop();
          }
          // Revalidate the prior assignment directly; it must not depend on its
          // position in the newly truncated candidate list or traversal budget.
          if (previousPlan?.targets) {
            const priorTargets = {};
            for (const name of NAMES) {
              const previous = previousPlan.targets[name], current = account.stats[name];
              const integer = Number(current.integer);
              // A witnessed landing anywhere in the intended interval completes that
              // target; the unchanged current value represents it in the new plan.
              const completed = previous && !previous.unchanged && Number.isSafeInteger(integer) &&
                Number.isSafeInteger(previous.lower) && Number.isSafeInteger(previous.upper) && previous.upper > previous.lower &&
                integer >= previous.lower && integer < previous.upper &&
                previous.count69 === current.profile.count69 && previous.count420 === current.profile.count420;
              const match = completed ? groups[name][0] : groups[name].find(candidate => previous &&
                candidate.lower === previous.lower && candidate.upper === previous.upper);
              if (!match) break;
              priorTargets[name] = match;
            }
            if (NAMES.every(name => priorTargets[name])) {
              const all = Object.values(priorTargets), a = all.reduce((n,t) => n + t.count69, 0), b = all.reduce((n,t) => n + t.count420, 0);
              if (a && b && a + b >= 5) retained = { targets: priorTargets, estimatedEnergy: all.reduce((n,t) => n + t.energy, 0),
                uncertainTargets: all.filter(t => t.landingStatus === 'uncertain-crossing').length,
                unresolvedRecovery: all.filter(t => t.recoveryStatus === 'unresolved').length };
            }
          }
          function visit(index, chosen, count69, count420, energy) {
            if (visits >= limits.maxAssignments) { exhausted = true; return; }
            if (index === NAMES.length) {
              visits++;
              if (count69 && count420 && count69 + count420 >= 5) {
                const candidate = { targets: { ...chosen }, estimatedEnergy: energy };
                candidate.uncertainTargets = Object.values(candidate.targets).filter(t => t.landingStatus === 'uncertain-crossing').length;
                candidate.unresolvedRecovery = Object.values(candidate.targets).filter(t => t.recoveryStatus === 'unresolved').length;
                if (!best || compareAssignments(candidate, best) < 0) best = candidate;
                considerAlternative(candidate);
                if (previousPlan && NAMES.every(n => previousPlan.targets?.[n]?.lower === chosen[n].lower)) retained = candidate;
              }
              return;
            }
            const name = NAMES[index];
            for (let i = 0; i < groups[name].length; i++) {
              const candidate = groups[name][i];
              chosen[name] = candidate;
              visit(index + 1, chosen, count69 + candidate.count69, count420 + candidate.count420, energy + candidate.energy);
              if (visits >= limits.maxAssignments) { if (i + 1 < groups[name].length) exhausted = true; break; }
            }
          }
          visit(0, {}, 0, 0, 0);
          const selectedPlan = retained || best || null;
          const assemble = chosenPlan => chosenPlan && { ...chosenPlan, targets: Object.fromEntries(NAMES.map(name => {
            const selected = chosenPlan.targets[name];
            const alternatives = groups[name].filter(candidate => !candidate.unchanged && candidate !== selected);
            const same = alternatives.filter(candidate => candidate.count69 === selected.count69 && candidate.count420 === selected.count420);
            const recovery = new Map();
            for (const candidate of alternatives) {
              if (candidate.count69 === selected.count69 && candidate.count420 === selected.count420) continue;
              const others = NAMES.filter(n => n !== name).map(n => chosenPlan.targets[n]);
              const a = candidate.count69 + others.reduce((sum, t) => sum + t.count69, 0);
              const b = candidate.count420 + others.reduce((sum, t) => sum + t.count420, 0);
              if (!a || !b || a + b < 5) continue;
              const key = candidate.count69 + ',' + candidate.count420;
              if (!recovery.has(key)) recovery.set(key, { profile: { count69: candidate.count69, count420: candidate.count420 }, candidates: [] });
              recovery.get(key).candidates.push({ kind: 'interval', lower: candidate.lower, upper: candidate.upper });
            }
            return [name, { ...selected, equivalentTargets: same.map(t => ({ lower: t.lower, upper: t.upper })),
              recoveryGroups: [...recovery.values()] }];
          })) };
          const plan = assemble(selectedPlan);
          const alternativePlan = assemble(safeAlternatives.find(candidate => !selectedPlan || !sameAssignment(candidate, selectedPlan)));
          if (budgetLedger) {
            budgetLedger.charge('targetWork', limits.targetWork - Math.max(0, budget.remaining));
            budgetLedger.charge('estimatorWork', limits.maxSessions - sessionWork.remaining);
            budgetLedger.charge('assignments', visits);
          }
          return { status: plan ? 'estimated' : exhausted ? 'limit' : 'unresolved', plan, alternativePlan, account,
            ...(budgetLedger ? { budget: budgetLedger.snapshot() } : {}),
            coverage: { targetGeneration: 'selective', complete: false, prunedCandidates, rejectedFirstTrain, assignmentsVisited: visits, exhausted,
              targetWorkUsed: limits.targetWork - Math.max(0, budget.remaining), estimatorWorkUsed: limits.maxSessions - sessionWork.remaining },
            assumptions: { sessionEnergy, restoredHappiness, withinSession: 'midpoint', interStat: 'independent' } };
        }

        // Only batches whose upper envelope remains below the selected interval are
        // returned. Crossing a target hands control to the accepted local engine.
        function progression({ stat, current, target, equivalentTargets = target?.equivalentTargets ?? [], recoveryGroups = [], gyms, perk, happiness, happinessUpper, naturalHappinessMax, transitionWindow = null, available, maxTrains, localLimits, localEnergyBudget, budgetLedger, gymEnergyLimit = available, revalidatePrimary = false }) {
          if (naturalHappinessMax !== undefined && (!Number.isFinite(naturalHappinessMax) || naturalHappinessMax < 0 || naturalHappinessMax > 99999))
            return { status: 'unavailable' };
          // This immediate decision assumes no unobserved future happiness boost.
          // Recompute from fresh state whenever happiness or its natural maximum changes.
          if (happinessUpper === undefined) happinessUpper = naturalHappinessMax === undefined ? 99999 : Math.max(happiness, naturalHappinessMax);
          if (!NAMES.includes(stat) || !current || current.protected || !Number.isSafeInteger(target?.lower) ||
              !Number.isFinite(happiness) || !Number.isFinite(happinessUpper) || happinessUpper < happiness || happinessUpper > 99999 || (transitionWindow !== null && (!Number.isSafeInteger(transitionWindow) || transitionWindow < 0)) || !Number.isSafeInteger(available) || available < 0 || !Number.isSafeInteger(gymEnergyLimit) || gymEnergyLimit < 0 || !Number.isSafeInteger(maxTrains) || maxTrains < 1)
            return { status: 'unavailable' };
          let transitionExhausted = false;
          const chargeTransition = n => { const ok = !budgetLedger || budgetLedger.charge('transitionWork', n); if (!ok) transitionExhausted = true; return ok; };
          if (!chargeTransition(1)) return { status: 'limit', reason: 'transition-work' };
          const state = require('./nice-targets').currentStat(current);
          if (!state) return { status: 'unavailable' };
          const profile = digitProfile(String(target.lower));
          const validInterval = t => {
            if (!Number.isSafeInteger(t?.lower) || !Number.isSafeInteger(t?.upper) || t.lower < 0 || t.upper <= t.lower ||
                t.upper > MAX_TRAINING_STAT || t.upper - t.lower > 1000) return false;
            for (let x = t.lower; x < t.upper; x++) {
              if (!chargeTransition(1)) return false;
              const p = digitProfile(String(x));
              if (p.count69 !== profile.count69 || p.count420 !== profile.count420) return false;
            }
            return true;
          };
          if (!validInterval(target) || !Array.isArray(equivalentTargets) || equivalentTargets.length > 32 ||
              !equivalentTargets.every(validInterval) || !Array.isArray(recoveryGroups))
            return transitionExhausted ? { status:'limit', reason:'transition-work' } : { status: 'unavailable' };
          const union = [target, ...equivalentTargets].sort((a,b) => a.lower - b.lower);
          const handoff = () => {
            if (!localLimits || !Number.isSafeInteger(localEnergyBudget)) return { status: 'precision-handoff', target: [target.lower, target.upper] };
            const group = { profile, minEnergy: 0,
              candidates: union.map(t => ({ kind: 'interval', lower: t.lower, upper: t.upper })) };
            if (budgetLedger && (!budgetLedger.available('handoffs') || !budgetLedger.available('localWork') || !budgetLedger.available('localBytes')))
              return { status: 'limit', reason: 'local-budget', target: [target.lower, target.upper], budget: budgetLedger.snapshot() };
            const effectiveLimits = budgetLedger ? { ...localLimits,
              maxWork: Math.min(localLimits.maxWork, budgetLedger.available('localWork')),
              maxBytes: Math.min(localLimits.maxBytes, budgetLedger.available('localBytes')) } : localLimits;
            if (budgetLedger) budgetLedger.charge('handoffs', 1);
            const local = require('./nice-training').evaluateProfile({ group, current: state, happiness: { expected: happiness, bounds: [happiness, happiness] },
              gyms, stat, perk, recoveryGroups, energyBudget: localEnergyBudget, available, limits: effectiveLimits });
            if (budgetLedger && (!budgetLedger.charge('localWork', local.work) || !budgetLedger.charge('localBytes', local.estimatedBytes)))
              throw Error('Local accounting exceeded budget');
            return { status: 'precision-handoff', target: [target.lower, target.upper], local,
              deferredRecoveryGroups: recoveryGroups.length ? [] : (target.recoveryGroups ?? []),
              ...(budgetLedger ? { budget: budgetLedger.snapshot() } : {}) };
          };
          if (Number(state.integer) >= target.lower) return handoff();
          const gym = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.energy <= gymEnergyLimit && g.dots?.[stat] > 0)
            .sort((a,b) => b.dots[stat] - a.dots[stat] || a.energy - b.energy)[0];
          if (!gym) return { status: 'waiting' };
          const precise = current.kind === 'precise' ? Number(current.value) : null;
          if (precise !== null && !Number.isFinite(precise)) return { status: 'unavailable' };
          let ranges = solver.STRESS_CASES.map(() => precise === null ? [Number(state.integer), Number(state.integer) + 1] : [precise, precise]);
          let count = 0, max = Math.min(maxTrains, Math.max(1, Math.floor(available / gym.energy)));
          // The maintained optimistic bound assumes the supplied happiness upper bound and
          // the positive-bias/doubled-spread scenario. It is conditional on the gain
          // model and not a formal floating-point proof. Query the highest possible
          // current stat so hidden decimals cannot delay a required handoff.
          const eligibleGyms = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.dots?.[stat] > 0);
          if (revalidatePrimary && precise !== null && !recoveryGroups.length) {
            // Revalidate this target using the fresh observation, without rerunning
            // target generation. An unknown envelope cannot exclude a target.
            if (!chargeTransition(eligibleGyms.length * solver.STRESS_CASES.length))
              return { status: 'limit', reason: 'transition-work' };
            const lastUpper = Math.max(...union.map(target => target.upper));
            const slack = 1e-12 * Math.max(1, Math.abs(precise), lastUpper);
            const start = [Math.max(0, precise - slack), precise + slack];
            const first = eligibleGyms.flatMap(g => solver.STRESS_CASES.map(stress =>
              solver.oneTrainEnvelope(start, happiness, { gym: g }, stat, perk, stress)));
            if (first.length && first.every(range => range && range[0] - slack >= lastUpper))
              return { status: 'unresolved', reason: 'first-train-overshoot' };
          }
          if (transitionWindow !== null && !chargeTransition(eligibleGyms.length + union.length)) return { status:'limit', reason:'transition-work' };
          const lowerBound = transitionWindow === null ? null : solver.prepareRecoveryScreen({ happiness:[0,happinessUpper], gyms:eligibleGyms, stat, perk,
            currentTarget:[union[0].lower,union[0].upper], laterTargets:union.slice(1).map(t=>[t.lower,t.upper]),
            maxIntervals:union.length, maxGyms:eligibleGyms.length, bias:.003, spread:2 })(ranges[0][1]).minimumEnergyLowerBound;
          // A null bound is ambiguous, not evidence that the target is distant.
          if (transitionWindow !== null && (lowerBound === null || lowerBound <= transitionWindow + max * gym.energy)) {
            const result = handoff();
            return { ...result, transition: { lowerBound, window:transitionWindow, batchBuffer:max * gym.energy, basis:'optimistic-model', happinessUpper } };
          }
          while (count < max) {
            if (!chargeTransition(solver.STRESS_CASES.length * (eligibleGyms.length + union.length + 1)))
              return { status:'limit', reason:'transition-work' };
            const next = ranges.map((range, i) => solver.oneTrainEnvelope(range, happiness, { gym }, stat, perk, solver.STRESS_CASES[i]));
            if (next.some(range => !range || range[1] >= union[0].lower)) break;
            // Do not advance to a state from which even the most favorable next
            // modeled train cannot land in any equivalent target. Use the lowest
            // possible post-batch happiness and all eligible gyms to weaken exclusion.
            const eligible = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.dots?.[stat] > 0);
            const minHappy = Math.max(0, happiness - (count + 1) * Math.round(gym.energy * 6 / 10));
            const check = solver.prepareRecoveryScreen({ happiness:[minHappy,happiness], gyms:eligible, stat, perk,
              currentTarget:[union[0].lower,union[0].upper], laterTargets:union.slice(1).map(t=>[t.lower,t.upper]),
              maxIntervals:union.length, maxGyms:eligible.length, bias:-.003, spread:2 });
            if (next.some(range => check(range[1]).intervals.every(item => item.status === 'passed' || item.status === 'skipped-next-train'))) break;
            ranges = next; count++;
          }
          return count ? { status: 'progression', action: { gym, count, cost: count * gym.energy }, modeledUpper: Math.max(...ranges.map(r => r[1])) }
            : handoff();
        }

        module.exports.createPlanningBudget = createPlanningBudget;
        module.exports.compareAssignments = compareAssignments;
        module.exports.selectLongTerm = selectLongTerm;
        module.exports.progression = progression;
      },
      './nice-orchestration': (module, require) => {
        'use strict';

        const { inspectAccount } = require('./nice-targets');
        const { createPlanningBudget, selectLongTerm, progression } = require('./nice-long-term');
        const { recommendNice } = require('./nice-recommendation');

        const STATS = ['strength', 'speed', 'defense', 'dexterity'];
        const DEFAULTS = {
          budget: { targetWork: 400000, estimatorWork: 1000000, assignments: 5000,
            transitionWork: 1000000, localWork: 1000000, localBytes: 8000000, handoffs: 4 },
          selection: { targetWork: 400000, maxSessions: 1000000, maxAssignments: 5000, perStat: 6 },
          local: { maxWork: 1000000, maxBytes: 8000000 }
        };

        // Session-owned state: only energy and precise fractional readings may change
        // without refreshing the assignment. No plan survives an identity reset.
        function createPlanner({ onDiagnostic } = {}) {
          let retained, signature, selection, globalPlan, globalCache, localCache;
          function plan({ stats, gyms, perks, happiness, naturalHappinessMax, sessionEnergy, available,
            activeGym, limits = DEFAULTS, budgetLedger, recalculate = false }) {
            const account = inspectAccount(stats);
            if (account.qualification === 'detected') return { status: 'qualified', account };
            if (account.qualification === 'unknown') return { status: 'unknown-observation', account };
            if (!Number.isSafeInteger(sessionEnergy) || sessionEnergy <= 0 || !Number.isSafeInteger(available) || available < 0 ||
                !Number.isFinite(happiness) || happiness < 0 || happiness > 99999 || !Array.isArray(gyms) || !perks ||
                (naturalHappinessMax != null && (!Number.isFinite(naturalHappinessMax) || naturalHappinessMax < 0 || naturalHappinessMax > 99999)))
              return { status: 'unavailable', account };
            // Native discovery inserts the active gym first. Canonical catalogue order
            // is a stable tie-break, not a preference for the currently active gym.
            const gymOrder = gym => JSON.stringify([gym?.id ?? null, gym?.name ?? '', gym?.energy ?? null,
              gym?.available ?? null, STATS.map(stat => gym?.dots?.[stat] ?? null)]);
            gyms = [...gyms].sort((a, b) => {
              const aId = Number.isSafeInteger(a?.id) ? a.id : Infinity;
              const bId = Number.isSafeInteger(b?.id) ? b.id : Infinity;
              if (aId !== bId) return aId < bId ? -1 : 1;
              const aKey = gymOrder(a), bKey = gymOrder(b);
              return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
            });
            const ledger = budgetLedger || createPlanningBudget(limits.budget);
            const key = JSON.stringify([STATS.map(s => [account.stats[s].integer, account.stats[s].protected, perks[s]]),
              gyms, happiness, naturalHappinessMax ?? null, sessionEnergy, limits.selection]);
            if (recalculate || !retained || signature !== key) {
              onDiagnostic?.('fresh');
              selection = selectLongTerm({ stats, gyms, perks, happiness,
                restoredHappiness: naturalHappinessMax ?? happiness, sessionEnergy, limits: limits.selection,
                previousPlan: recalculate ? null : retained, budgetLedger: ledger });
              retained = selection.plan || null;
              signature = retained ? key : null;
            }
            else onDiagnostic?.('retained');
            if (!retained) return { ...selection, budget: ledger.snapshot() };
            let base = { account, plan: retained, selection, estimatedRemainingEnergy: retained.estimatedEnergy };
            // Compare complete near-term allocations using the accepted global policy.
            // Its independent screen and allocation limits share the remaining ledger;
            // charge their reported consumption, or the full reservation on early exit.
            if (retained.estimatedEnergy <= Math.max(sessionEnergy, available)) {
              const work = Math.min(500000, Math.floor(ledger.available('localWork') / 2));
              const bytes = Math.min(4000000, Math.floor(ledger.available('localBytes') / 2));
              const caps = { maxWork: work, maxBytes: bytes, maxBlocks: 100000, maxIntervals: 100000,
                maxProfiles: 10000, maxAllocations: 100000 };
              // The estimate guides the search horizon; it is not evidence that the
              // route can actually be completed for that amount. Affordability is
              // evaluated separately against the current energy.
              const horizon = Math.min(Math.max(sessionEnergy, retained.estimatedEnergy), retained.estimatedEnergy * 2);
              const cacheKey = JSON.stringify([stats, gyms, perks, happiness, horizon, limits]);
              if (!recalculate && globalCache?.key === cacheKey) {
                onDiagnostic?.('global');
                const saved = globalCache.result;
                const affordable = saved.recommendation.action.cost <= available;
                return { ...base, ...saved, status: affordable ? 'candidate' : 'insufficient-energy',
                  recommendation: { ...saved.recommendation, affordable,
                    gymMatches: activeGym === undefined ? null : saved.recommendation.action.gym.id === activeGym }, longTermPlan: retained,
                  phase: 'global', budget: ledger.snapshot() };
              }
              if (!work || !bytes || !ledger.charge('handoffs', 1))
                return { ...base, status: 'limit', budget: ledger.snapshot() };
              const global = recommendNice({ stats, gyms, perks, happiness,
                energyBudget: horizon, available, activeGym,
                previousPlan: globalPlan, recalculate,
                limits: { batchSize: 2, screen: caps, allocation: { ...caps, maxProfileWork: Math.floor(work / 2),
                  maxProfileBytes: Math.floor(bytes / 2), maxPathsPerOrder: 3 } } });
              const search = global.search;
              const actualWork = Number.isSafeInteger(search?.screenWork) && Number.isSafeInteger(search?.work)
                ? search.screenWork + search.work : 2 * work;
              const actualBytes = Number.isSafeInteger(search?.screenBytes) && Number.isSafeInteger(search?.estimatedBytes)
                ? search.screenBytes + search.estimatedBytes : 2 * bytes;
              if (!ledger.charge('localWork', actualWork) || !ledger.charge('localBytes', actualBytes))
                throw Error('Global accounting exceeded budget');
              globalPlan = global.plan || null;
              globalCache = ['candidate', 'insufficient-energy'].includes(global.status) && !global.search?.exhausted
                ? { key: cacheKey, result: global } : undefined;
              if (['candidate', 'insufficient-energy', 'precision-required', 'search-limit'].includes(global.status))
                return { ...base, ...global, longTermPlan: retained, phase: 'global', budget: ledger.snapshot() };
            }
            function evaluateStage(stat) {
              const target = retained.targets[stat];
              const batchEnergy = Math.max(sessionEnergy, available);
              const cheapest = Math.min(...gyms.filter(g => g.available && g.dots?.[stat] > 0).map(g => g.energy));
              if (!Number.isFinite(cheapest)) return { ...base, status: 'unavailable', budget: ledger.snapshot() };
              const localKey = JSON.stringify([stats, gyms, perks, happiness, naturalHappinessMax, sessionEnergy,
                batchEnergy, limits, target, stat]);
              if (!recalculate && localCache?.key === localKey) {
                onDiagnostic?.('local');
                const saved = localCache.result;
                const affordable = saved.recommendation.action.cost <= available;
                return { ...saved, ...base, status: affordable ? 'candidate' : 'insufficient-energy',
                  recommendation: { ...saved.recommendation, affordable, gymMatches: saved.recommendation.action.gym.id === activeGym }, budget: ledger.snapshot() };
              }
              // This path ranks primary candidates only; retain recovery groups for
              // later reassignment instead of scanning handoffs it cannot use.
              const result = progression({ stat, current: stats[stat], target, gyms,
                perk: perks[stat], happiness, ...(naturalHappinessMax == null ? {} : { naturalHappinessMax }),
                revalidatePrimary: true,
                transitionWindow: 700, available: Math.max(available, cheapest), gymEnergyLimit: batchEnergy, maxTrains: Math.max(1, Math.floor(batchEnergy / cheapest)),
                localEnergyBudget: 700 + batchEnergy, localLimits: limits.local, budgetLedger: ledger });
              const finish = extra => {
                const output = { ...base, ...extra, budget: ledger.snapshot() };
                // Reuse only when the handoff is required even with no batch buffer.
                // Preserve the complete original evidence, including any search limit.
                if (extra.phase === 'precision' && extra.recommendation &&
                    result.status === 'precision-handoff' &&
                    (!result.transition || result.transition.lowerBound === null || result.transition.lowerBound <= 700))
                  localCache = { key: localKey, result: output };
                else localCache = undefined;
                return output;
              };
              if (result.status === 'progression') return finish({ status: result.action.cost <= available ? 'candidate' : 'insufficient-energy',
                phase: 'progression', recommendation: recommendation(stat, result.action, available, activeGym, result) });
              if (result.status !== 'precision-handoff') return finish({ status: result.status, detail: result });
              const local = result.local;
              if (!local) return finish({ status: 'unresolved', phase: 'precision', detail: result });
              const ranked = local.candidates.filter(c => ['covered', 'covered-continuation', 'numerical'].includes(c.kind) && c.action)
                .sort((a, b) => {
                  const tier = c => c.kind === 'covered' ? 0 : c.kind === 'covered-continuation' ? 1 : 2;
                  const fixed = c => c.kind === 'covered-continuation' ?
                    Math.min(...c.followups.map(f => f.coveredSequenceEnergy)) : c.action.cost;
                  return (tier(a) === 2) - (tier(b) === 2) || fixed(a) - fixed(b) || tier(a) - tier(b);
                });
              const candidate = ranked[0];
              if (candidate) return finish({ status: candidate.action.cost <= available ? 'candidate' : 'insufficient-energy',
                phase: 'precision', recommendation: recommendation(stat, candidate.action, available, activeGym, candidate), detail: result });
              // The accepted local policy also admits a prefix that remains below every
              // target and leads to one common precision opportunity. Reobserve after it.
              const prefix = local.candidates.find(c => c.kind === 'precision-handoff' && c.action &&
                c.precisionOpportunities?.some(o => o.keptBelowTargets && o.targetIntersections.length &&
                  o.targetIntersections.every(t => t[0] === o.targetIntersections[0][0] && t[1] === o.targetIntersections[0][1])));
              if (prefix) return finish({ status: prefix.action.cost <= available ? 'candidate' : 'insufficient-energy',
                phase: 'precision', recommendation: { ...recommendation(stat, prefix.action, available, activeGym, prefix),
                  precisionAfterBatch: true }, detail: result });
              if (stats[stat].kind !== 'precise' && local.coverage.numericalStatus === 'precise-observation-needed')
                return finish({ status: 'precision-required', phase: 'precision', precision: { stat }, detail: result });
              return finish({ status: local.status === 'limit' ? 'search-limit' : 'unresolved', phase: 'precision', detail: result });
            }
            function evaluateAssignment() {
              const remaining = STATS.filter(name => {
                const target = retained.targets[name], current = account.stats[name].profile;
                return !target.unchanged && (target.count69 !== current.count69 || target.count420 !== current.count420);
              });
              // Estimates order work; no result proves a deferred target permanently unreachable.
              remaining.sort((a, b) => retained.targets[a].energy - retained.targets[b].energy);
              let unresolved, precision, limit;
              for (const stat of remaining) {
                const result = evaluateStage(stat);
                if (result.recommendation) return result;
                if (result.status === 'precision-required') precision ||= result;
                else if (result.status === 'limit' || result.status === 'search-limit') limit ||= result;
                else unresolved ||= result;
              }
              return precision || limit || unresolved || { ...base, status: 'unresolved', budget: ledger.snapshot() };
            }
            const first = evaluateAssignment();
            if (first.recommendation || first.status === 'precision-required' ||
                first.status === 'limit' || first.status === 'search-limit' || !selection.alternativePlan) return first;
            // Reuse the bounded selection traversal. The alternative leaves all
            // currently matched stats unchanged; only adopt it after a supported action.
            const prior = retained;
            retained = selection.alternativePlan;
            base = { account, plan: retained, selection, estimatedRemainingEnergy: retained.estimatedEnergy };
            const alternative = evaluateAssignment();
            if (alternative.recommendation) {
              selection = { ...selection, plan: retained, alternativePlan: undefined };
              return { ...alternative, selection };
            }
            retained = prior;
            localCache = undefined;
            if (alternative.status === 'precision-required' || alternative.status === 'limit' || alternative.status === 'search-limit')
              return { ...alternative, plan: prior, selection, estimatedRemainingEnergy: prior.estimatedEnergy };
            return { ...first, budget: ledger.snapshot() };
          }
          return { plan, invalidateResults: () => { globalCache = localCache = undefined; },
            reset: () => { retained = signature = selection = globalPlan = globalCache = localCache = undefined; } };
        }

        function recommendation(stat, action, available, activeGym, evidence) {
          return { stat, action, affordable: action.cost <= available, gymMatches: action.gym.id === activeGym,
            immediateEnergy: action.cost, executionStatus: 'requires-live-validation', supportingEvidence: evidence };
        }

        module.exports = { createPlanner, DEFAULTS };
      },
      './nice-protection': (module, require) => {
        'use strict';

        // The caller must pass the same fresh session snapshot that authorized the
        // recommendation. This helper never overrides native or TornTools locks.
        function permitsTraining({ result, expectedSnapshot, currentSnapshot, stat, gym, count, energy, locked, warStacking }) {
          const action = result?.recommendation?.action;
          return !warStacking && locked === false && expectedSnapshot != null && expectedSnapshot === currentSnapshot &&
            result?.status === 'candidate' && result.recommendation.affordable === true &&
            result.recommendation.stat === stat && action?.gym?.id === gym &&
            Number.isSafeInteger(count) && count > 0 && action.count === count &&
            Number.isSafeInteger(energy) && energy >= action.cost && Number.isSafeInteger(action.cost) && action.cost > 0;
        }

        module.exports = { permitsTraining };
      },
      './nice-session': (module, require) => {
        'use strict';

        const { createPlanner, DEFAULTS } = require('./nice-orchestration');
        const { createPlanningBudget } = require('./nice-long-term');
        const { permitsTraining } = require('./nice-protection');
        const { inspectAccount } = require('./nice-targets');
        const { project } = require('./nice-solver');
        const { recordPlannerDecision } = require('./diagnostics');
        const { createTrainingSettlement } = require('./training-settlement');

        const LOG_TYPES = { strength: 5300, defense: 5301, speed: 5302, dexterity: 5303 };
        const STATS = Object.keys(LOG_TYPES);
        const KEY_URL = 'https://www.torn.com/preferences.php#tab=api?step=addNewKey&user=basic,gym,perks,log&logIds=125&title=gym-advisor';
        function validatePermissions(payload, mode = 'nice') {
          const info = payload?.info ?? payload;
          const selections = info?.selections?.user;
          const required = mode === 'normal' ? ['perks'] : ['basic', 'gym', 'perks', 'log'];
          if (!Array.isArray(selections) || !required.every(name => selections.includes(name))) return false;
          if (mode === 'normal') return true;
          const log = info?.access?.log;
          if (log?.custom_permissions === false) return true;
          if (log?.custom_permissions !== true || !Array.isArray(log.available)) return false;
          const ids = new Set(log.available.flatMap(entry => Array.isArray(entry?.log_ids) ? entry.log_ids : []));
          return Object.values(LOG_TYPES).every(id => ids.has(id));
        }
        const integer = value => Number.isSafeInteger(value) && value >= 0;
        const accountId = value => integer(value) && value > 0;

        function nativeDigits(text) {
          const clean = text?.trim();
          if (typeof clean !== 'string' || !/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?$/.test(clean)) return null;
          return clean.replaceAll(',', '').split('.')[0];
        }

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
        function readNativeGym({ document, location, catalogue, disabledByAdvisor, account, warStacking }) {
          if (document.visibilityState !== 'visible' || !document.hasFocus() ||
              !(location.pathname === '/gym.php' ||
              ['/loader.php', '/loader2.php'].includes(location.pathname) && new URLSearchParams(location.search).get('sid') === 'gym'))
            return null;
          const root = document.querySelector('#gymroot');
          if (!root || !accountId(account) || warStacking) return null;
          const text = root.innerText || '';
          const entry = resolveNativeGym(root, catalogue, text);
          if (!entry || !integer(entry.energy) || !entry.energy) return null;
          const energyMatch = text.match(/\byou have\s+([\d,]+)\s*\/\s*([\d,]+)\s+energy(?:\s+available)?\b/i);
          const energyText = energyMatch?.[1];
          const happyParts = document.querySelector('#sidebarroot [class*="happy___"] [class*="barValue___"]')
            ?.textContent.split('/').map(part => part.trim());
          const happyText = happyParts?.[0];
          const resource = token => {
            const raw = nativeDigits(token);
            return raw !== null && !token.includes('.') && integer(Number(raw)) ? Number(raw) : null;
          };
          const happiness = resource(happyText), energy = resource(energyText);
          if (happiness === null || happiness > 99999 || energy === null) return null;
          const stats = {}, success = {}, restrictions = {};
          for (const stat of STATS) {
            const tile = root.querySelector(`li[class*="${stat}___"]`);
            const value = nativeDigits(tile?.querySelector('[class*="propertyValue"], .stat-value')?.textContent);
            if (value === null) return null;
            const train = [...tile.querySelectorAll('button, input[type=button], [role=button], a')]
              .find(control => /^train$/i.test((control.textContent || control.value || '').trim()));
            if (!train) return null;
            const protectedStat = tile.classList.contains('tt-gym-locked') &&
              tile.querySelector('.tt-stat-checkbox')?.checked === true;
            restrictions[stat] = { tornTools: tile.classList.contains('tt-gym-locked'),
              checked: tile.querySelector('.tt-stat-checkbox')?.checked === true,
              native: [...tile.classList].some(name => /^locked___/.test(name)) };
            success[stat] = [...tile.classList].some(name => /^success__/.test(name));
            stats[stat] = { kind: 'native', value, protected: protectedStat };
          }
          const gyms = new Map([[entry.id, { ...entry, available: true }]]);
          const observed = new Map();
          for (const button of root.querySelectorAll?.('button[class*="gymButton___"]') ?? []) {
            const ids = nativeGymIds(button);
            if (ids.size !== 1) continue;
            const id = [...ids][0];
            const modifiers = [...button.classList].filter(c => /^[a-zA-Z][\w-]*___[\w-]+$/.test(c) &&
              !/^(?:gymButton___|tt-|tga-)/i.test(c)).map(c => c.split('___')[0]);
            const purchased = modifiers.length === 1 && modifiers[0] === 'active' || modifiers.length === 0 && id <= 24;
            observed.set(id, observed.has(id) ? observed.get(id) && purchased : purchased);
          }
          for (const [id, purchased] of observed) {
            const gym = [...catalogue.values()].find(item => item.id === id);
            if (purchased && gym) gyms.set(id, { ...gym, available: true });
            else { gyms.delete(id); if (id === entry.id) return null; }
          }
          const energyMax = resource(energyMatch?.[2]), naturalHappinessMax = happyParts?.length === 2 ? resource(happyParts[1]) : null;
          return { account, view: root, route: location.href, stats, success, restrictions, happiness, energy, energyMax,
            naturalHappinessMax: naturalHappinessMax !== null && naturalHappinessMax <= 99999 ? naturalHappinessMax : null,
            gyms: [...gyms.values()].sort((a, b) => a.id - b.id), activeGym: entry.id };
        }

        function validateGymLog(payload, stat, snapshot, barrier, nowSeconds, requireAgreement = true) {
          const type = LOG_TYPES[stat];
          if (!type || !accountId(snapshot.account) || !Array.isArray(payload?.log) || payload.log.length !== 1) return null;
          const [log] = payload.log;
          if (typeof log?.id !== 'string' || !log.id || log.details?.id !== type ||
              !integer(log.timestamp) || !log.timestamp || log.timestamp > nowSeconds ||
              (barrier && (log.timestamp <= barrier.at || log.id === barrier.previousId))) return null;
          const d = log.data, start = d?.[stat + '_before'], end = d?.[stat + '_after'];
          if (!integer(d?.gym) || !d.gym || !integer(d.trains) || !d.trains || !integer(d.energy_used) || !d.energy_used ||
              typeof start !== 'string' || !/^(?:0|[1-9]\d*)\.\d+$/.test(start) ||
              !Number.isFinite(end) || end > Number.MAX_SAFE_INTEGER || end <= Number(start) ||
              !/^(?:0|[1-9]\d*)\.\d+$/.test(String(end)) ||
              (requireAgreement && String(Math.floor(end)) !== snapshot.stats[stat]?.value)) return null;
          const outcome = barrier?.outcome;
          if (outcome && log.timestamp <= outcome.to && (outcome.account !== snapshot.account || d.gym !== outcome.gym ||
              d.trains !== outcome.count || d.energy_used !== outcome.energyUsed || start.split('.')[0] !== outcome.before)) return null;
          // Agreement is conditional on no subsequent undetected fractional stat change.
          return { id: log.id, at: log.timestamp, stat, value: String(end) };
        }

        function createNiceSession({ read, readKey, readRoute, request, parsePerks, plan, diagnostics, readAcquisition, now = Date.now, monotonicNow = () => performance.now(), isActive = () => true }) {
          let cacheKind, correlation, lastTrainingCorrelation, lastResult, lastInput;
          const recording = () => diagnostics?.isEnabled();
          const emit = (type, data, id = correlation) => diagnostics.record(type, data, id);
          const planner = createPlanner({ onDiagnostic: kind => { if (recording()) cacheKind = kind; } });
          const runPlanner = plan || planner.plan;
          let enabled = false, suspended = false, viewUnavailable = false, current, currentKey, previousPlan, precision, perks, verifiedAccount, permissions, gymData, intent, pending;
          let lastGymRequestStamp = 0, lastLogRequestStamp = 0, account, actionId = 0;
          const trainingBarriers = new Map(), suspendedIntents = new Map();
          function cancelSettlementAcquisition() {
            intent?.acquisition?.controller.abort();
            if (intent) { intent.recoveryEvidence = undefined; intent.autoEligible = false; }
          }
          function reset() {
            cancelSettlementAcquisition();
            if (recording() && (current || pending || previousPlan || perks || verifiedAccount || permissions || gymData || lastResult)) emit('lifecycle', { status: 'reset' });
            pending?.abort();
            pending = undefined;
            current = currentKey = previousPlan = precision = perks = verifiedAccount = permissions = gymData = lastResult = lastInput = undefined;
            viewUnavailable = false;
            planner.reset();
          }
          function suspend() {
            if (!suspended && recording()) emit('lifecycle', { status: 'suspended' });
            suspended = true;
            cancelSettlementAcquisition();
            pending?.abort();
            pending = undefined;
          }
          function resume() { if (suspended && recording()) emit('lifecycle', { status: 'resumed' }); suspended = false; }
          function observe() {
            if (!enabled) return null;
            if (suspended || !isActive()) { suspend(); return null; }
            const snapshot = read();
            const key = readKey();
            if (!snapshot) {
              if (current && (currentKey !== key || (readRoute && current.route !== readRoute()))) {
                if (intent) intent.autoEligible = false;
                if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'identity' });
                reset();
              }
              if (!viewUnavailable) {
                viewUnavailable = true;
                if (intent) intent.autoEligible = false;
                cancelSettlementAcquisition();
                pending?.abort();
                pending = undefined;
                precision = undefined;
                gymData = undefined;
              }
              return null;
            }
            if (account !== undefined && account !== snapshot.account) {
              if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'identity' });
              if (intent) { cancelSettlementAcquisition(); intent.autoEligible = false; intent.settlement.accountChanged(snapshot.account); suspendedIntents.set(account, intent); }
              intent = suspendedIntents.get(snapshot.account);
              suspendedIntents.delete(snapshot.account);
              reset();
              if (intent && recording() && intent.correlation === undefined) {
                correlation = diagnostics.nextCorrelationId();
                recordExistingIntent();
              }
            }
            account = snapshot.account;
            const identityChanged = current && (current.account !== snapshot.account ||
              current.route !== snapshot.route || currentKey !== key);
            if (identityChanged && intent) intent.autoEligible = false;
            if (identityChanged) { if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'identity' }); reset(); }
            const viewChanged = !!current && (viewUnavailable || current.view !== snapshot.view);
            if (viewChanged) {
              if (intent) intent.autoEligible = false;
              cancelSettlementAcquisition();
              pending?.abort();
              pending = undefined;
              precision = undefined;
              gymData = undefined;
            }
            viewUnavailable = false;
            const membership = JSON.stringify(snapshot.gyms.map(gym => gym.id).sort((a, b) => a - b));
            if (current && membership !== current.membership) { if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'membership' }); gymData = undefined; }
            const signature = JSON.stringify([snapshot.stats, snapshot.success, snapshot.restrictions, snapshot.happiness, snapshot.naturalHappinessMax,
              snapshot.energy, snapshot.energyMax, snapshot.gyms, snapshot.activeGym]);
            if (viewChanged || signature !== current?.signature) {
              if (current && recording()) emit('lifecycle', { status: 'invalidated', reason: 'snapshot' });
              pending?.abort();
              pending = undefined;
              if (!current || JSON.stringify([snapshot.stats, snapshot.success, snapshot.happiness, snapshot.naturalHappinessMax,
                snapshot.energyMax, snapshot.gyms, snapshot.activeGym]) !== JSON.stringify([current.stats, current.success,
                current.happiness, current.naturalHappinessMax, current.energyMax, current.gyms, current.activeGym])) {
                if (precision && recording()) emit('precision', { stage: 'invalidation', status: 'invalidated', reason: 'snapshot' });
                precision = undefined;
              }
              current = { ...snapshot, signature, membership };
              currentKey = key;
            }
            if (intent?.recoveryEvidence) {
              const evidence = intent.recoveryEvidence;
              if (evidence.account !== snapshot.account || evidence.key !== key || evidence.view !== snapshot.view ||
                  evidence.route !== snapshot.route || evidence.gym !== snapshot.activeGym ||
                  STATS.some(stat => stat !== intent.stat && evidence.otherStats[stat] !== snapshot.stats[stat]?.value)) {
                intent.recoveryEvidence = undefined;
              } else if (monotonicNow() > evidence.at && snapshot.stats[intent.stat]?.value === evidence.integer) {
                evidence.agreed = true;
              } else if (evidence.agreed && snapshot.stats[intent.stat]?.value !== evidence.integer) {
                intent.recoveryEvidence = undefined;
              }
            }
            return current;
          }
          function evidenceExpiresAt() {
            if (!enabled || suspended || viewUnavailable || !isActive() || !current || !permissions || !verifiedAccount || !perks || !gymData ||
                gymData.activeGym !== current.activeGym) return 0;
            return Math.min(perks.at, gymData.at) + 15 * 60 * 1000;
          }
          function evidenceFresh() { return !intent && evidenceExpiresAt() > now(); }
          function trainingStarted(stat, action) {
            const snapshot = observe();
            if (!snapshot?.stats[stat] || intent) return false;
            const settlement = createTrainingSettlement(), id = ++actionId;
            if (!settlement.begin({ actionId: id, account: snapshot.account, stat, gym: snapshot.activeGym,
              count: action?.count, energyUsed: action?.cost, beforeInteger: snapshot.stats[stat].value,
              startedAt: monotonicNow() }) || action?.gym?.id !== snapshot.activeGym) return false;
            planner.invalidateResults();
            pending?.abort();
            const at = Math.floor(now() / 1000);
            const barrierKey = snapshot.account + ':' + stat;
            const prior = trainingBarriers.get(barrierKey);
            trainingBarriers.set(barrierKey, { at, previousId: precision?.[stat]?.id ?? null, outcome: prior?.outcome });
            pending = precision = undefined;
            if (recording()) emit('training', { stage: 'dispatch', status: 'started', action: { ...action, stat }, statsBefore: snapshot.stats, energyBefore: snapshot.energy, happinessBefore: snapshot.happiness });
            intent = { snapshot, stat, at, correlation, action, settlement, autoEligible: true, autoAttempts: 0, key: currentKey };
            return true;
          }
          function noteExternalTraining(stat, observedAccount) {
            if (!accountId(observedAccount) || !LOG_TYPES[stat]) return;
            const manual = account === observedAccount ? intent : suspendedIntents.get(observedAccount);
            if (!manual || manual.stat !== stat) return;
            manual.acquisition?.controller.abort();
            manual.recoveryEvidence = undefined;
            manual.autoEligible = false;
            const barrierKey = observedAccount + ':' + stat, previous = trainingBarriers.get(barrierKey);
            trainingBarriers.set(barrierKey, { ...previous, at: Math.max(previous?.at ?? 0, Math.floor(now() / 1000)) });
          }
          // Native success markers and displayed stat changes are not final evidence.
          // Action-specific native agreement remains unavailable.
          function recordTraining() {
            if (!intent) return false;
            intent.settlement.checkTimeout(monotonicNow());
            return false;
          }
          // Acknowledgement cannot certify settlement or authorize another action.
          function acknowledgeTraining(automatic = false) {
            const snapshot = observe(), manual = intent, evidence = manual?.recoveryEvidence;
            const status = manual?.settlement.status();
            if (!snapshot || !manual || !evidence?.agreed || manual.acquisition ||
                (automatic ? !manual.autoEligible || status.status === 'unresolved' &&
                  (!manual.automaticFinal || status.reason !== 'timeout') : status.status !== 'unresolved') || snapshot.account !== evidence.account ||
                currentKey !== evidence.key || snapshot.stats[manual.stat]?.value !== evidence.integer) return false;
            if (status.status === 'unresolved') {
              if (!manual.settlement.recover({ account: status.account, actionId: status.actionId, acknowledged: true })) return false;
              if (recording() && !manual.reportedUnresolved) emit('training', { stage: 'outcome', status: 'unresolved' }, manual.correlation);
            }
            if (recording()) {
              emit('precision', { stage: 'acquisition', status: 'accepted', stats: { [manual.stat]: { kind: 'precise', value: evidence.reading.value } } }, manual.correlation);
              emit('lifecycle', { status: 'resumed', reason: 'training' }, manual.correlation);
            }
            lastTrainingCorrelation = manual.correlation;
            intent = undefined;
            precision = { [manual.stat]: evidence.reading };
            // Revalidate the retained assignment against the fresh snapshot on the next plan.
            lastResult = lastInput = undefined;
            planner.invalidateResults();
            return true;
          }
          // A deliberate check may request a new log while the original window is active.
          function requestSettlementCheck(automatic = false) {
            if (!intent) return false;
            if (automatic) {
              if (!intent.autoEligible || !intent.autoAttempts) return false;
              intent.automaticFinal = true;
              if (intent.acquisition || intent.recoveryEvidence) return true;
            } else {
              if (intent.acquisition) return false;
              intent.automaticFinal = false;
            }
            intent.recoveryRequested = true;
            return true;
          }
          // Shared cancellation wrapper for both planning and settlement requests.
          async function getWithAbort(path, key, controller, diagnosticId) {
            const { signal } = controller;
            if (signal.aborted) throw Error('Obsolete request');
            let cancel;
            const cancelled = new Promise((_, reject) => {
              cancel = () => reject(Error('Obsolete request'));
              signal.addEventListener('abort', cancel, { once: true });
            });
            try { return await Promise.race([request(path, key, signal, diagnosticId), cancelled]); }
            finally { signal.removeEventListener('abort', cancel); }
          }
          const decimalIdentity = value => {
            const [whole, fraction = ''] = String(value).split('.');
            return whole + '.' + fraction.replace(/0+$/, '');
          };
          async function acquireRecovery(manual, snapshot) {
            if (!manual.recoveryRequested || manual.acquisition) return;
            manual.recoveryRequested = false;
            manual.recoveryEvidence = undefined;
            const controller = new AbortController(), acquisition = { controller }, key = currentKey;
            manual.acquisition = acquisition;
            const live = () => enabled && !controller.signal.aborted && intent === manual && manual.acquisition === acquisition &&
              currentKey === key && current?.account === snapshot.account && current?.view === snapshot.view &&
              current?.route === snapshot.route && current?.activeGym === snapshot.activeGym;
            try {
              if (!/^[a-z0-9]{16}$/i.test(key)) return;
              if (!permissions) {
                const info = await getWithAbort('/v2/key/info', key, controller, manual.correlation);
                if (!live() || !validatePermissions(info)) return;
                permissions = true;
              }
              if (!verifiedAccount) {
                const profile = await getWithAbort('/v2/user/basic', key, controller, manual.correlation);
                if (!live() || profile?.profile?.id !== snapshot.account) return;
                verifiedAccount = true;
              }
              lastLogRequestStamp = Math.max(now(), lastLogRequestStamp + 1);
              const payload = await getWithAbort(`/v2/user/log?log=${LOG_TYPES[manual.stat]}&limit=1&timestamp=${lastLogRequestStamp}`,
                key, controller, manual.correlation);
              const latest = observe();
              if (!live() || !latest || latest.account !== manual.snapshot.account ||
                  STATS.some(stat => stat !== manual.stat && latest.stats[stat]?.value !== snapshot.stats[stat]?.value)) return;
              const barrier = trainingBarriers.get(snapshot.account + ':' + manual.stat);
              const reading = validateGymLog(payload, manual.stat, latest, barrier, Math.floor(now() / 1000), false);
              const prior = manual.lastRecoveryReading;
              const conflict = reading && prior && (prior.id === reading.id && decimalIdentity(prior.value) !== decimalIdentity(reading.value) ||
                prior.id !== reading.id && prior.at === reading.at);
              if (conflict) manual.recoveryConflictAt = Math.max(manual.recoveryConflictAt ?? 0, reading.at);
              if (!reading || conflict || reading.at <= (manual.recoveryConflictAt ?? 0) || (prior && reading.at < prior.at)) {
                if (recording()) emit('precision', { stage: 'acquisition', status: 'rejected' }, manual.correlation); return;
              }
              manual.lastRecoveryReading = reading;
              manual.recoveryEvidence = { reading, integer: reading.value.split('.')[0], at: monotonicNow(), agreed: false,
                account: latest.account, key, view: latest.view, route: latest.route, gym: latest.activeGym,
                otherStats: Object.fromEntries(STATS.filter(stat => stat !== manual.stat).map(stat => [stat, latest.stats[stat]?.value])) };
              // Make the existing refresh lifecycle observe this new evidence.
              current = { ...current };
            } catch (_) {
              if (recording() && !controller.signal.aborted) emit('precision', { stage: 'acquisition', status: 'failure' }, manual.correlation);
            } finally { if (manual.acquisition === acquisition) manual.acquisition = undefined; }
          }
          async function calculate({ horizon, limits, preciseStat, recalculate = false }) {
            if (recording() && !intent) {
              correlation = diagnostics.nextCorrelationId();
              if (lastTrainingCorrelation !== undefined) { emit('lifecycle', { status: 'active', reason: 'training', previousCorrelationId: lastTrainingCorrelation }); lastTrainingCorrelation = undefined; }
            }
            const snapshot = observe();
            if (!snapshot) return { status: enabled ? 'missing-live-state' : 'disabled' };
            if (intent) {
              const manual = intent;
              recordTraining();
              if (manual.autoEligible && !manual.recoveryEvidence && !manual.acquisition && manual.autoAttempts < 2 &&
                  manual.settlement.status().status !== 'unresolved' && manual.lastAutoSignature !== snapshot.signature &&
                  (snapshot.energy !== manual.snapshot.energy || snapshot.stats[manual.stat]?.value !== manual.snapshot.stats[manual.stat]?.value ||
                   snapshot.success?.[manual.stat] !== manual.snapshot.success?.[manual.stat])) {
                manual.autoAttempts++;
                manual.lastAutoSignature = snapshot.signature;
                manual.recoveryRequested = true;
              }
              const acquisition = manual.acquisition?.promise ?? acquireRecovery(manual, snapshot);
              if (manual.acquisition && !manual.acquisition.promise) manual.acquisition.promise = acquisition;
              await acquisition;
              if (intent !== manual || !enabled) return { status: 'obsolete' };
              if (manual.autoEligible && manual.recoveryEvidence?.agreed && acknowledgeTraining(true))
                return calculate({ horizon, limits, preciseStat, recalculate });
              const status = intent.settlement.status().status;
              if (recording() && status === 'unresolved' && !intent.reportedUnresolved) {
                emit('training', { stage: 'outcome', status: 'unresolved' }, intent.correlation);
                intent.reportedUnresolved = true;
              }
              return { status: status === 'unresolved' ? 'training-outcome-unresolved' : 'awaiting-training-outcome' };
            }
            const qualification = inspectAccount(snapshot.stats);
            if (qualification.qualification === 'detected') return { status: 'qualified', account: qualification };
            const key = currentKey;
            if (!/^[a-z0-9]{16}$/i.test(key)) return { status: 'missing-api-key' };
            pending?.abort();
            const controller = new AbortController();
            controller.diagnosticCorrelation = correlation;
            pending = controller;
            const calculationId = () => controller.diagnosticCorrelation ?? (controller.diagnosticCorrelation = diagnostics?.nextCorrelationId());
            const live = () => observe() === snapshot && pending === controller && !controller.signal.aborted;
            const get = path => getWithAbort(path, key, controller, calculationId());
            try {
              const existing = readAcquisition?.(key);
              if (existing?.permissions === true) permissions = true;
              if (existing?.perks && now() - existing.perks.at < 15 * 60 * 1000 && !existing.perks.unknown?.length)
                perks = { at: existing.perks.at, factors: existing.perks.factors };
              if (!permissions) {
                const info = await get('/v2/key/info');
                if (!live()) return { status: 'obsolete' };
                if (!validatePermissions(info)) return { status: 'permissions-unverified' };
                permissions = true;
              }
              if (!verifiedAccount) {
                const profile = await get('/v2/user/basic');
                if (!live()) return { status: 'obsolete' };
                if (profile?.profile?.id !== snapshot.account) return { status: 'account-unverified' };
                verifiedAccount = true;
              }
              const latestPerks = readAcquisition?.(key)?.perks;
              if ((!perks || now() - perks.at >= 15 * 60 * 1000) && latestPerks &&
                  now() - latestPerks.at < 15 * 60 * 1000 && !latestPerks.unknown?.length)
                perks = { at: latestPerks.at, factors: latestPerks.factors };
              if (recording()) emit('api', { selection: 'perks', cache: !perks ? 'miss' : now() - perks.at >= 15 * 60 * 1000 ? 'stale' : 'hit' }, calculationId());
              if (!perks || now() - perks.at >= 15 * 60 * 1000) {
                const payload = await get(`/v2/user/perks?timestamp=${now()}`);
                const categories = ['faction', 'job', 'property', 'education', 'enhancer', 'book', 'stock', 'merit'];
                if (!payload?.perks || categories.some(category => !Array.isArray(payload.perks[category]) ||
                  payload.perks[category].some(item => typeof item !== 'string'))) return { status: 'perks-unverified' };
                const parsed = parsePerks(payload);
                if (!live()) return { status: 'obsolete' };
                if (parsed.unknown.length) return { status: 'perks-unverified' };
                perks = { at: now(), factors: parsed.factors };
              }
              if (recording()) emit('api', { selection: 'gym', cache: !gymData ? 'miss' : gymData.activeGym !== snapshot.activeGym || now() - gymData.at >= 15 * 60 * 1000 ? 'stale' : 'hit' }, calculationId());
              if (!gymData || gymData.activeGym !== snapshot.activeGym || now() - gymData.at >= 15 * 60 * 1000) {
                lastGymRequestStamp = Math.max(now(), lastGymRequestStamp + 1);
                const payload = await get(`/v2/user/gym?timestamp=${lastGymRequestStamp}`);
                if (!live()) return { status: 'obsolete' };
                const gym = payload?.gym;
                if (gym?.id !== snapshot.activeGym || !Array.isArray(gym.unlocked_gyms)) return { status: 'gyms-unverified' };
                gymData = { activeGym: gym.id, unlocked: gym.unlocked_gyms, at: now() };
              }
              const availability = new Map();
              for (const gym of gymData.unlocked) {
                if (!Number.isSafeInteger(gym?.id) || gym.id <= 0) continue;
                const usable = gym.available === true;
                availability.set(gym.id, availability.has(gym.id) ? availability.get(gym.id) && usable : usable);
              }
              const gyms = snapshot.gyms.filter(g => availability.get(g.id) === true);
              if (!gyms.some(g => g.id === snapshot.activeGym)) { gymData = undefined; return { status: 'gyms-unverified' }; }
              const stats = { ...snapshot.stats };
              for (const reading of Object.values(precision ?? {}))
                stats[reading.stat] = { ...stats[reading.stat], kind: 'precise', value: reading.value };
              const planningLimits = limits || DEFAULTS;
              const ledger = plan ? undefined : createPlanningBudget(planningLimits.budget);
              let firstPass = true;
              const runPlan = () => {
                const input = { stats, gyms, activeGym: snapshot.activeGym, perks: perks.factors,
                  happiness: snapshot.happiness, naturalHappinessMax: snapshot.naturalHappinessMax,
                  sessionEnergy: snapshot.energyMax, available: snapshot.energy, energyBudget: horizon,
                  limits: planningLimits, budgetLedger: ledger, previousPlan, recalculate: firstPass && recalculate };
                const tracing = recording();
                let started;
                if (tracing) { cacheKind = undefined; emit('planner_input', { ...input, source: 'calculated' }, calculationId()); started = performance.now(); }
                const result = runPlanner(input);
                if (tracing) {
                  const recommendation = result.recommendation;
                  const action = recommendation?.action, stat = recommendation?.stat;
                  const start = Number(stats[stat]?.value);
                  const projection = action && Number.isFinite(start) && Number.isInteger(action.count) && action.count <= 1500
                    ? project([start, start], snapshot.happiness, action.gym, stat, perks.factors[stat], action.count, 0, 0) : null;
                  recordPlannerDecision(diagnostics, result, input, calculationId(), 'calculated', cacheKind,
                    performance.now() - started, projection ? projection.range[0] - start : undefined);
                }
                lastInput = input; lastResult = result;
                firstPass = false;
                return result;
              };
              let result = runPlan();
              let wanted = preciseStat && !precision?.[preciseStat] ? preciseStat :
                (result.status === 'precision-required' ? result.precision?.stat : null);
              while (wanted && LOG_TYPES[wanted] && !precision?.[wanted]) {
                try {
                  lastLogRequestStamp = Math.max(now(), lastLogRequestStamp + 1);
                  const log = await get(`/v2/user/log?log=${LOG_TYPES[wanted]}&limit=1&timestamp=${lastLogRequestStamp}`);
                  if (!live()) return { status: 'obsolete' };
                  const barrier = trainingBarriers.get(snapshot.account + ':' + wanted);
                  const reading = validateGymLog(log, wanted, snapshot, barrier, Math.floor(now() / 1000));
                  if (!reading) { if (recording()) emit('precision', { stage: 'acquisition', status: 'rejected' }, calculationId()); break; }
                  precision = { ...precision, [wanted]: reading };
                  if (recording()) emit('precision', { stage: 'acquisition', status: 'accepted', stats: { [wanted]: { kind: 'precise', value: reading.value } } }, calculationId());
                  stats[wanted] = { ...stats[wanted], kind: 'precise', value: reading.value };
                  result = runPlan();
                  wanted = result.status === 'precision-required' ? result.precision?.stat : null;
                } catch (_) {
                  if (!live()) return { status: 'obsolete' };
                  if (recording()) emit('precision', { stage: 'acquisition', status: 'failure' }, calculationId());
                  // A failed scoped lookup leaves the native interval in use.
                  break;
                }
              }
              if (!live()) return { status: 'obsolete' };
              if (!evidenceFresh()) return { status: 'evidence-expired' };
              previousPlan = result.plan;
              return result;
            } catch (error) {
              if (recording()) emit('lifecycle', { status: live() ? 'acquisition-failed' : 'obsolete' }, calculationId());
              return live() ? { status: 'acquisition-failed', apiCode: error.apiCode ?? null } : { status: 'obsolete' };
            } finally {
              if (pending === controller) pending = undefined;
            }
          }
          function beginDiagnostics(result) {
            if (!recording() || !enabled) return;
            correlation = diagnostics.nextCorrelationId();
            if (pending) pending.diagnosticCorrelation = correlation;
            if (result && result === lastResult && lastInput) {
              emit('planner_input', { ...lastInput, source: 'previously-calculated' });
              recordPlannerDecision(diagnostics, result, lastInput, correlation, 'previously-calculated');
            }
            if (intent) recordExistingIntent();
          }
          function recordExistingIntent() {
            intent.correlation = correlation;
            emit('training', { stage: 'dispatch', status: 'pending', source: 'previously-observed', statsBefore: intent.snapshot.stats,
              action: { ...intent.action, stat: intent.stat }, energyBefore: intent.snapshot.energy, happinessBefore: intent.snapshot.happiness });
          }
          return { enable: () => { enabled = true; suspended = false; }, disable: () => { if (intent) intent.autoEligible = false; enabled = false; reset(); },
            suspend, resume, invalidate: () => { if (intent) intent.autoEligible = false; reset(); }, observe, beginDiagnostics, trainingStarted, noteExternalTraining, recordTraining, acknowledgeTraining, requestSettlementCheck, calculate, evidenceFresh, evidenceExpiresAt, get correlationId() { return correlation; }, get hasTrainingIntent() { return !!intent; }, get settlementStatus() { return intent?.settlement.status() ?? { status: 'idle' }; }, get recoveryReady() { return !!intent?.recoveryEvidence?.agreed && !intent.acquisition; }, get enabled() { return enabled; } };
        }

        module.exports = { createNiceSession, readNativeGym, resolveNativeGym, nativeGymIds, nativeDigits, validateGymLog, validatePermissions, readSelfAccount, KEY_URL, permitsTraining };
      }
    };
    const cache = Object.create(null);
    function load(name) {
      if (cache[name]) return cache[name].exports;
      if (!Object.hasOwn(factories, name)) throw Error('Unknown Nice module');
      const module = { exports: {} };
      cache[name] = module;
      factories[name](module, load);
      return module.exports;
    }
    return { ...load('./nice-session'), ...load('./diagnostics'), ...load('./diagnostic-store'), ...load('./diagnostic-persistence'), ...load('./training-settlement'), ...load('./native-training-result') };
  }
  // END GENERATED NICE ENGINE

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
  const gymIdentityRuntime = createNiceRuntime();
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
    module.exports = { selectGymKey, validTarget, proportions, estimatedGain, bestGyms, planTrains, GYM_BY_NAME, scanUnlocked, parseGymPerks, previewGain, confirmedTraining, ALL_STATS, createNiceRuntime };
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
  let nicePermission = { key: '', status: 'unverified' };
  let permissionEvidence = { key: '', normal: 'unverified', nice: 'unverified' };
  let keyValidation = { status: 'unverified' };
  function cancelSettingsAcquisition() {
    perkRequestId++; perkBusy = false;
    keyValidation = { status: permissionEvidence.key === activeKey() ? (niceEnabled ? permissionEvidence.nice : permissionEvidence.normal) : 'unverified' };
    updateNiceKeyHint();
  }
  function classifyPermissions(info, mode) {
    const details = info?.info ?? info;
    const selections = details?.selections?.user;
    if (!Array.isArray(selections)) return 'unverified';
    const required = mode === 'nice' ? ['basic', 'gym', 'perks', 'log'] : ['perks'];
    if (!required.every(name => selections.includes(name))) return 'insufficient';
    if (mode === 'nice') {
      const log = details?.access?.log;
      if (log?.custom_permissions !== false && !(log?.custom_permissions === true && Array.isArray(log.available))) return 'unverified';
    }
    return createNiceRuntime().validatePermissions(info, mode) ? 'compatible' : 'insufficient';
  }
  function recordNicePermissions(key, info) {
    const normal = classifyPermissions(info, 'normal'), nice = classifyPermissions(info, 'nice');
    if (normal !== 'unverified') permissionEvidence = { key, normal, nice };
    if (nice !== 'unverified') nicePermission = { key, status: nice === 'compatible' ? 'compatible' : 'incompatible' };
    if (key === activeKey() && keyValidation.status !== 'validating') {
      keyValidation = { status: niceEnabled ? nice : normal };
      if (diagnostics.isEnabled()) diagnostics.record('onboarding', { status: keyValidation.status, mode: niceEnabled ? 'nice' : 'normal', replacement: false });
    }
    updateNiceKeyHint();
  }
  function updateNiceKeyHint() {
    const panel = document.getElementById(PANEL_ID), hint = panel?.querySelector('.tga-nice-key-hint');
    const status = panel?.querySelector('.tga-key-status'), link = panel?.querySelector('.tga-key-link');
    const missing = !activeKey();
    const state = missing ? 'unverified' : keyValidation.status;
    const messages = { unverified: 'API key not yet verified.', validating: 'Validating API key?', compatible: 'API key is compatible.',
      insufficient: 'API key lacks required permissions.', invalid: 'API key is invalid.', temporary: 'API validation failed temporarily. Try again.' };
    if (hint) hint.hidden = !missing && state !== 'insufficient';
    if (link) link.hidden = !missing && state !== 'insufficient';
    if (status) status.textContent = keyValidation.replacement && state !== 'compatible' ?
      ({ validating: 'Validating replacement key?', insufficient: 'Replacement key lacks required permissions.', invalid: 'Replacement key is invalid.', temporary: 'Replacement validation failed temporarily. Try again.', unverified: 'Replacement permissions could not be verified.' })[state] :
      missing ? 'Add an API key to use connected features.' : messages[state] || messages.unverified;
  }
  function installedVersion() {
    const info = typeof GM_info !== 'undefined' ? GM_info : typeof GM !== 'undefined' ? GM.info : null;
    return typeof info?.script?.version === 'string' ? info.script.version : '';
  }
 
  function activeKey() {
    return keyReadFailed ? '' : selectGymKey(apiKey, PDA_KEY);
  }
 
  // The Nice session retains this delegate while account-bound recorders change.
  const diagnosticRuntime = createNiceRuntime();
  let diagnosticAccount = null, diagnosticEpoch = 0, diagnosticAbort, diagnosticBridge, diagnosticStore, diagnosticChannel, diagnosticInitializing = false;
  let diagnosticLastEnabled = false, diagnosticLastGeneration;
  let diagnosticRecorder = diagnosticRuntime.createDiagnostics(), diagnosticChange, diagnosticBusy = false, diagnosticError = '', diagnosticPersistenceUnavailable = false;
  function diagnosticChanged() { try { diagnosticChange?.(); } catch (_) {} }
  function captureDiagnosticContext() {
      diagnostics.record('environment', { version: installedVersion() || '0.9.0', platform: 'web', mode: niceEnabled ? 'nice' : 'normal' });
      diagnostics.record('settings', { mode: niceEnabled ? 'nice' : 'normal', manualOverride: allowAnyTraining, warStacking, targets: target });
      const page = readCurrentPage();
      diagnostics.record('state', { stats: page.stats, happiness: page.happy, happinessEstimated: page.happyEstimated, energy: page.energy, gym: page.gym });
      niceSession?.beginDiagnostics?.(niceAuthorization?.result ?? niceResult);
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
    const selection = tracing ? /\/v2\/key\/info(?:\?|$)/.test(url) ? 'key' : /\/v2\/user\/(basic|gym|perks|log)(?:\?|$)/.exec(url)?.[1] : undefined;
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
    const requestId = ++perkRequestId, requestedMode = niceEnabled ? 'nice' : 'normal';
    perkBusy = true; keyValidation = { status: 'validating', replacement: replacing }; updateNiceKeyHint();
    if (diagnostics.isEnabled()) diagnostics.record('onboarding', { status: 'validating', mode: requestedMode, replacement: replacing });
    const current = () => requestId === perkRequestId && requestedMode === (niceEnabled ? 'nice' : 'normal') && (replacing || activeKey() === key);
    const url = 'https://api.torn.com/v2/user/perks?comment=LikidyGym';
    try {
      let keyInfo;
      if (perkPermissionKey !== key || (requestedMode === 'nice' &&
          (permissionEvidence.key !== key || permissionEvidence.nice !== 'compatible'))) {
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
      if (requestedMode === 'nice' && parsed.unknown.length) throw Error('Incomplete perk parsing');
      if (replacing) {
        try { localStorage.setItem(API_KEY_KEY, key); }
        catch (_) {
          keyValidation = { status: permissionEvidence.key === activeKey() ? (niceEnabled ? permissionEvidence.nice : permissionEvidence.normal) : 'unverified' };
          return { status: 'failed', reason: 'storage' };
        }
        apiKey = key;
      }
      perkPermissionKey = key;
      if (keyInfo) recordNicePermissions(key, keyInfo);
      keyValidation = { status: 'compatible' }; updateNiceKeyHint();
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
      keyValidation = { status, replacement: replacing }; updateNiceKeyHint();
      if (diagnostics.isEnabled()) diagnostics.record('onboarding', { status, mode: requestedMode, replacement: replacing });
      const reason = error?.message === 'Request timed out' ? 'timeout' : status;
      if (replacing) return { status: 'failed', reason };
      if (status === 'invalid' || status === 'insufficient') {
        perkPermissionKey = '';
        if (permissionEvidence.key === key) permissionEvidence = { key: '', normal: 'unverified', nice: 'unverified' };
        if (nicePermission.key === key) nicePermission = { key: '', status: 'unverified' };
        niceCalculationEpoch++; nicePending = false; niceAuthorization = niceResult = niceRequestedSnapshot = undefined;
        niceSession?.invalidate?.();
      }
      perkError = perks ? 'Perk refresh failed; showing previous estimates' : 'Perks unavailable: API validation failed';
      previousSignature = '';
      return { status: 'failed', reason };
    } finally {
      if (current()) { perkBusy = false; updateNiceKeyHint(); refresh(); }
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
      <div class="tga-grid"></div><div class="tga-alloc"></div><div class="tga-nice" hidden></div>`;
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
      <label class="tga-override"><input type="checkbox" class="tga-nice-enabled" ${niceEnabled ? 'checked' : ''}> Nice merit mode</label>
      <small class="tga-override-note">Plans training to achieve the Nice merit.</small>
      <small class="tga-override-note tga-nice-key-hint" hidden>Create a key with the required permissions using the link below.</small>
      <label class="tga-override"><input type="checkbox" class="tga-war-stacking" ${warStacking ? 'checked' : ''}>
        War stacking mode</label>
      <small class="tga-override-note">Prevents training to preserve energy for war.</small>
      <div class="tga-key-row"><label>Torn API key<br><input type="password" class="tga-api-key" autocomplete="off" placeholder="16-character key" value=""></label>
      <a class="tga-key-link" href="${createNiceRuntime().KEY_URL}" target="_blank" rel="noopener noreferrer">Create a restricted Gym Advisor key</a>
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
            link.download = `gym-advisor-web-${(installedVersion() || '0.9.0').replace(/[^a-zA-Z0-9.-]/g, '')}-${stamp}.json`;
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
    updateNiceKeyHint();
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
      if (allowAnyTraining && niceEnabled) setNiceEnabled(false);
      if (!allowAnyTraining) { manualEdits.clear(); autoAttempts.clear(); nativeCounts = new WeakMap(); }
      try { localStorage.setItem(ADVISOR_UNLOCK_KEY, String(allowAnyTraining)); } catch (_) {}
      previousSignature = '';
      refresh();
    });
    form.querySelector('.tga-nice-enabled').addEventListener('change', event => setNiceEnabled(event.target.checked));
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
      nicePermission = { key: '', status: 'unverified' };
      permissionEvidence = { key: '', normal: 'unverified', nice: 'unverified' }; keyValidation = { status: 'unverified' };
      apiKey = '';
      perks = null;
      perkUpdatedAt = 0;
      perkError = 'Perks unavailable: API key not connected';
      keyInput.value = '';
      const fallback = !!activeKey();
      keyInput.placeholder = fallback ? 'Using PDA API key; enter a dedicated key to override' : '16-character key';
      updateNiceKeyHint();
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
  const advisorOwnedCounts = new WeakMap();
  const niceClearedCounts = new Map();
  const autoAttempts = new Map();
  const manualEdits = new Map();
  const completedThisBatch = new Set();
  const pendingTraining = new Map();
  const normalTrainingRuntime = createNiceRuntime();
  let normalIntent = null, normalActionId = 0, gymObserver = null, normalAccount = normalTrainingRuntime.readSelfAccount(document);
  const normalUncertainStats = new Set();
  // Overlapping responses cannot be assigned individually. Retain aggregate
  // evidence until it supports heuristic recovery or a new batch begins.
  let normalOverlap = null;
  function observeNormalOverlap(page) {
    if (!normalOverlap || niceSession?.enabled || !Number.isFinite(page.energy) || normalOverlap.before.energy - page.energy !== normalOverlap.cost) return;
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
      savedNormalBatch = undefined; normalAccount = account; previousSignature = '';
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
 
    if (niceSession?.enabled && niceSession.recordTraining()) { clearTimeout(niceOutcomeTimer); niceOutcomeTimer = undefined; }
    for (const [key, intent] of pendingTraining) {
      if (Date.now() - intent.at > 30000 && (intent.nice || !normalIntent || normalIntent.key !== key)) {
        if (diagnostics.isEnabled() && !intent.nice) diagnostics.record('training', { stage: 'outcome', status: 'unresolved', action: { stat: key }, energyBefore: intent.before.energy, energyAfter: page.energy }, intent.correlation);
        pendingTraining.delete(key);
      } else if ((intent.nice || niceSession?.enabled) && confirmedTraining(intent.before, page, key)) {
        completedThisBatch.add(key);
        pendingTraining.delete(key);
        autoAttempts.delete(key);
        manualEdits.delete(key);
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
    if (niceEnabled) for (const input of niceClearedCounts.keys())
      if (input.isConnected === false) niceClearedCounts.delete(input);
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
      const mayFill = !independentLock && (niceEnabled || !completedThisBatch.has(key)) && !pendingTraining.has(key) &&
        suggested > 0 && currentGymIsBest &&
        (niceEnabled || !restricted.has(key)) && !input.disabled && !input.readOnly;
      // Zero is a valid recommendation. Torn can retain manually entered counts
      // across page loads, so reset stale inputs when the plan recommends zero.
      const shouldZero = !niceEnabled && ((!allowAnyTraining && target[key] === 0) ||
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
      // Clear only a count that Advisor itself wrote and the player has not edited.
      if (niceEnabled && plan && index < 0 && !history.manual && !manualEdits.has(key) &&
          document.activeElement !== input && !input.disabled && !input.readOnly &&
          advisorOwnedCounts.get(input) > 0 && nativeCountValue(input) === advisorOwnedCounts.get(input)) {
        if (!independentLock) {
          const previous = advisorOwnedCounts.get(input);
          if (fillCount(input, 0)) {
            if (!niceClearedCounts.has(input)) niceClearedCounts.set(input, { key, previous });
            advisorOwnedCounts.set(input, 0);
          }
        }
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
            if (fillCount(input, nextCount)) { history.manual = false; advisorOwnedCounts.set(input, nextCount); }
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
    advisorOwnedCounts.delete(event.target);
    if (history) history.manual = true;
    if (allowAnyTraining || niceEnabled) manualEdits.set(key, lastNativeData ? pageContext(lastNativeData) : null);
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
  let niceAuthorization;
  let niceExpiryTimer;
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
    const niceActive = !!niceSession?.enabled;
    const current = niceActive ? niceSession.observe() : null;
    const evidenceFresh = niceActive && niceSession.evidenceFresh();
    for (const key of ALL_STATS) {
      const tile = document.querySelector(`#gymroot ul[class*="properties_"] > li[class*="${key}___"]`) ||
        document.querySelector(`#gymroot li[class*="${key}___"]`);
      if (!tile) continue;
      const excluded = target[key] === 0;
      const betterElsewhere = canVerify && page.gym && best[key] &&
        best[key].dots[key] > page.gym.dots[key] + 0.00001;
      const advice = niceAuthorization?.result?.recommendation;
      const niceBlock = niceActive && (!current || !evidenceFresh || current !== niceAuthorization?.snapshot ||
        niceAuthorization.result.status !== 'candidate' || advice?.affordable !== true ||
        advice.stat !== key || advice.action?.gym?.id !== current.activeGym || advice.action.cost > current.energy);
      const block = warStacking || (niceSession?.enabled ? niceBlock : (!allowAnyTraining && !!(!page.gym || excluded || betterElsewhere)));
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
    const liveGym = train && !warStacking && !allowAnyTraining && !niceSession?.enabled ? readCurrentPage().gym : null;
    const identityBlocked = train && !warStacking && !allowAnyTraining && !niceSession?.enabled &&
      (!liveGym || liveGym.id !== protectedGymId);
    if (warStacking || restricted.has(key) || identityBlocked) {
      if (identityBlocked) scheduleRefresh();
      if (diagnostics.isEnabled() && event.isTrusted && control?.tagName === 'BUTTON' && /^train$/i.test(control.textContent.trim()))
        diagnostics.record('training', { stage: 'authorization', status: 'rejected', reason: warStacking ? 'war-stacking' : 'advisor-restriction', action: { stat: key } }, niceSession?.correlationId ?? normalCorrelation ?? diagnostics.nextCorrelationId());
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    let niceAction;
    if (niceSession?.enabled && control?.tagName === 'BUTTON' && /^train$/i.test(control.textContent.trim())) {
      const current = niceSession.observe();
      const locked = tile.classList.contains('tt-gym-locked') || tile.querySelector('.tt-stat-checkbox')?.checked === true ||
        [...tile.classList].some(name => /^locked___/.test(name)) || nativeTrainUnavailable(control);
      if (!niceSession.evidenceFresh()) {
        if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'authorization', status: 'rejected', reason: 'expired', action: { stat: key } }, niceSession.correlationId);
        niceAuthorization = niceResult = niceRequestedSnapshot = undefined;
        event.preventDefault(); event.stopImmediatePropagation(); scheduleRefresh(); return;
      }
      if (!createNiceRuntime().permitsTraining({ result: niceAuthorization?.result,
        expectedSnapshot: niceAuthorization?.snapshot, currentSnapshot: current, stat: key,
        gym: current?.activeGym, count: nativeCountValue(findNativeCount(tile)), energy: current?.energy,
        locked, warStacking })) {
        if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'authorization', status: 'rejected', reason: locked ? 'unavailable-control' : 'authorization', action: { stat: key } }, niceSession.correlationId);
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      niceAction = niceAuthorization.result.recommendation.action;
      if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'authorization', status: 'consumed', action: { ...niceAction, stat: key } }, niceSession.correlationId);
      niceAuthorization = undefined;
      niceResult = undefined;
      niceRequestedSnapshot = undefined;
      scheduleRefresh();
    }
    // Only clicking an enabled Train button creates a candidate completion.
    // Neither a click nor a success banner is enough without E and stat changes.
    if (control?.tagName === 'BUTTON' && !control.disabled &&
        /^train$/i.test(control.textContent.trim())) {
      if (niceSession?.enabled) {
        if (!event.isTrusted || !niceSession.trainingStarted(key, niceAction)) {
          if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'authorization', status: 'rejected', reason: event.isTrusted ? 'unavailable' : 'untrusted', action: { stat: key } }, niceSession.correlationId);
          event.preventDefault(); event.stopImmediatePropagation(); return;
        }
        if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'authorization', status: 'accepted', action: { ...niceAction, stat: key } }, niceSession.correlationId);
        const session = niceSession;
        clearTimeout(niceOutcomeTimer);
        niceOutcomeTimer = setTimeout(() => {
          if (session === niceSession && session.enabled && session.hasTrainingIntent) { session.requestSettlementCheck(true); niceResult = niceRequestedSnapshot = undefined; scheduleRefresh(); }
        }, 30000);
      }
      const before = readCurrentPage();
      if (Number.isFinite(before.energy) && Number.isFinite(before.stats[key])) {
        const correlation = diagnostics.isEnabled() ? (niceSession?.enabled ? niceSession.correlationId : normalCorrelation ?? diagnostics.nextCorrelationId()) : undefined;
      if (diagnostics.isEnabled() && !niceSession?.enabled) diagnostics.record('training', { stage: 'dispatch', status: 'started', action: { stat: key, gym: before.gym, count: nativeCountValue(findNativeCount(tile)) }, energyBefore: before.energy, valuesBefore: before.stats, happinessBefore: before.happy }, correlation);
      if (niceSession?.enabled) pendingTraining.set(key, { before, at: Date.now(), correlation, nice: true });
      else if (event.isTrusted && !nativeTrainUnavailable(control) && !tile.classList.contains('tt-gym-locked') &&
          ![...tile.classList].some(name => /^locked___/.test(name))) {
        const queued = gymObserver?.takeRecords?.() || [];
        if (queued.length) handleGymMutations(queued);
        const account = syncNormalAccount(), root = document.querySelector('#gymroot');
        trackTrainingCompletion(before);
        const count = nativeCountValue(findNativeCount(tile)), gym = before.gym?.id, cost = count * before.gym?.energy;
        if (count > 0 && Number.isSafeInteger(cost) && cost > 0) niceSession?.noteExternalTraining?.(key, account);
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
          pendingTraining.set(key, { before, at: Date.now(), correlation, nice: false });
        } else if (diagnostics.isEnabled()) diagnostics.record('training', { stage: 'outcome', status: 'unresolved', action: { stat: key } }, correlation);
      }
      }
      else if (!niceSession?.enabled && event.isTrusted && diagnostics.isEnabled()) {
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
 
  // Internal WP04 handoff. Precision is conditional on the documented continuity assumption.
  let niceSession;
  let niceOutcomeTimer;
  let niceLifecycle;
  let niceController;
  let niceEnabled = false;
  let nicePending = false;
  let niceCalculationEpoch = 0;
  let niceResult;
  let niceRequestedSnapshot;
  let savedNormalBatch;
  let niceRenderedView, niceRenderedKey, nicePlanOpen = false;
  function setNiceEnabled(enabled) {
    if (diagnostics.isEnabled()) diagnostics.record('settings', { mode: enabled ? 'nice' : 'normal' });
    if (enabled === niceEnabled) return;
    settingsAction++;
    setSettingsStatus('');
    if (enabled && allowAnyTraining) {
      allowAnyTraining = false;
      try { localStorage.setItem(ADVISOR_UNLOCK_KEY, 'false'); } catch (_) {}
    }
    const settings = document.getElementById(PANEL_ID);
    const niceCheck = settings?.querySelector('.tga-nice-enabled');
    const overrideCheck = settings?.querySelector('.tga-allow-any');
    if (niceCheck) niceCheck.checked = enabled;
    if (overrideCheck) overrideCheck.checked = allowAnyTraining;
    if (enabled) {
      const account = syncNormalAccount();
      const queued = gymObserver?.takeRecords?.() || [];
      if (queued.length) handleGymMutations(queued);
      if (normalIntent) trackTrainingCompletion(readCurrentPage());
      reportNormalUnresolved(normalIntent, 'mode-change');
      if (normalIntent && !normalIntent.executed) normalUncertainStats.add(normalIntent.key);
      savedNormalBatch = { account, completed: [...completedThisBatch],
        pending: [...pendingTraining].filter(([, intent]) => intent.nice), uncertain: [...normalUncertainStats],
        attempts: [...autoAttempts], edits: [...manualEdits], lastObservedEnergy, batchEnergyLow };
    }
    if (!enabled) {
      for (const [input, saved] of allowAnyTraining ? [] : niceClearedCounts) {
        const tile = statTile(saved.key), history = nativeCounts.get(input);
        const locked = !tile || tile.classList.contains('tt-gym-locked') ||
          tile.querySelector('.tt-stat-checkbox')?.checked === true || [...tile.classList].some(name => /^locked___/.test(name));
        if (!locked && findNativeCount(tile) === input && !history?.manual && !manualEdits.has(saved.key) &&
            document.activeElement !== input && !input.disabled && !input.readOnly && nativeCountValue(input) === 0)
          if (fillCount(input, saved.previous)) advisorOwnedCounts.set(input, saved.previous);
      }
      niceClearedCounts.clear();
    }
    niceEnabled = enabled;
    perkRequestId++; perkBusy = false;
    keyValidation = { status: permissionEvidence.key === activeKey() ? (enabled ? permissionEvidence.nice : permissionEvidence.normal) : 'unverified' };
    updateNiceKeyHint();
    try { localStorage.setItem('likidy-gym-nice-mode-v1', String(enabled)); } catch (_) {}
    niceController?.disable();
    clearTimeout(niceExpiryTimer); niceExpiryTimer = undefined;
    niceController = enabled ? enableNiceAcquisition() : undefined;
    niceResult = niceRequestedSnapshot = undefined;
    nicePending = false;
    completedThisBatch.clear(); pendingTraining.clear(); normalIntent = null; normalUncertainStats.clear(); autoAttempts.clear(); manualEdits.clear();
    if (!enabled && savedNormalBatch && savedNormalBatch.account === syncNormalAccount()) {
      for (const key of savedNormalBatch.completed) completedThisBatch.add(key);
      for (const [key, value] of savedNormalBatch.pending) pendingTraining.set(key, value);
      for (const key of savedNormalBatch.uncertain) normalUncertainStats.add(key);
      for (const [key, value] of savedNormalBatch.attempts) autoAttempts.set(key, value);
      for (const [key, value] of savedNormalBatch.edits) manualEdits.set(key, value);
      lastObservedEnergy = savedNormalBatch.lastObservedEnergy;
      batchEnergyLow = savedNormalBatch.batchEnergyLow;
      savedNormalBatch = undefined;
    }
    previousSignature = '';
    refresh();
    if (!enabled && /^[a-z0-9]{16}$/i.test(activeKey()) &&
        (!perks || perkPermissionKey !== activeKey() || Date.now() - perkUpdatedAt >= PERK_REFRESH_MS)) loadPerks();
  }
  function updateNice(panel, data) {
    const view = panel.querySelector('.tga-nice');
    if (!niceEnabled && view.hidden && !panel.querySelector('.tga-grid').hidden) return false;
    view.hidden = !niceEnabled;
    for (const selector of ['.tga-summary', '.tga-grid', '.tga-alloc'])
      panel.querySelector(selector).hidden = niceEnabled;
    if (!niceEnabled) return false;
    const snapshot = niceSession.observe();
    if (niceResult?.recommendation && !niceSession.evidenceFresh()) {
      niceAuthorization = niceResult = niceRequestedSnapshot = undefined;
    }
    if (snapshot !== niceRequestedSnapshot) {
      niceAuthorization = undefined;
      niceResult = undefined;
      niceRequestedSnapshot = snapshot;
      nicePending = false;
    }
    if (snapshot && !nicePending && !niceResult) {
      nicePending = true;
      const requested = snapshot, controller = niceController, epoch = niceCalculationEpoch;
      controller.calculate({}).then(result => {
        if (niceEnabled && epoch === niceCalculationEpoch && controller === niceController && niceRequestedSnapshot === requested) {
          nicePending = false;
          if (result.status !== 'obsolete') niceResult = result;
          else niceRequestedSnapshot = undefined;
          previousSignature = '';
          scheduleRefresh();
        }
      });
    }
    let counts = { count69: 0, count420: 0 };
    const statCounts = {};
    if (snapshot) for (const [key, stat] of Object.entries(snapshot.stats)) {
      const found = statCounts[key] = { count69: 0, count420: 0 };
      const digits = String(stat.value).split('.')[0];
      for (let i = 0; i < digits.length; i++) {
        if (digits.startsWith('69', i)) { counts.count69++; found.count69++; }
        if (digits.startsWith('420', i)) { counts.count420++; found.count420++; }
      }
    }
    const recommendation = niceResult?.recommendation;
    const action = recommendation?.action;
    const picks = action ? { [recommendation.stat]: action.gym } : null;
    const plan = action ? { keys: [recommendation.stat], counts: [action.count] } : null;
    updateNativeCounts(data, plan, picks);
    let message = warStacking ? 'Turn off war stacking mode' : !snapshot ? 'Waiting for gym data' : 'Finding targets';
    if (niceResult) {
      const messages = { qualified: 'Requirements detected; check your merit', 'missing-api-key': 'Add an API key in Settings',
        'permissions-unverified': 'Unable to verify API permissions. Check Settings.', 'precision-required': 'Exact stat unavailable. Retry.',
        'acquisition-failed': 'Could not refresh stat. Retry.', 'evidence-expired': 'Gym information expired. Retry.', 'training-outcome-unresolved': 'Training result unresolved.', limit: 'Plan search reached its limit. Try again.',
        'search-limit': 'Plan search reached its limit. Try again.', unresolved: 'No reliable plan found',
        unavailable: 'No reliable plan found', 'awaiting-training-outcome': 'Waiting for verified training result' };
      message = niceResult.status === 'training-outcome-unresolved' && niceSession.recoveryReady ?
        'Current stat verified. Resume planning.' : messages[niceResult.status] || 'No reliable plan found';
      if (action) {
        const tile = statTile(recommendation.stat);
        const input = findNativeCount(tile);
        const train = tile?.querySelector('button.torn-btn') || [...(tile?.querySelectorAll('button, input[type=button], [role=button], a') ?? [])]
          .find(control => /^train$/i.test((control.textContent || control.value || '').trim()));
        const locked = !tile || tile.classList.contains('tt-gym-locked') || tile.querySelector('.tt-stat-checkbox')?.checked === true ||
          [...tile.classList].some(name => /^locked___/.test(name));
        if (warStacking) message = 'Turn off war stacking mode';
        else if (snapshot.activeGym !== action.gym.id) message = 'Switch gym';
        else if (action.cost > snapshot.energy || recommendation.affordable !== true) message = action.cost > snapshot.energy
          ? `Need ${action.cost - snapshot.energy} more energy` : 'Not enough energy to train';
        else if (locked) message = 'Stat is locked';
        else if (nativeTrainUnavailable(train)) message = 'Training unavailable';
        else if (nativeCountValue(input) !== action.count) message = `Set train count to ${action.count}`;
        else if (niceAuthorization?.snapshot !== snapshot || niceAuthorization.result !== niceResult ||
            !niceSession.evidenceFresh() || niceResult.status !== 'candidate') message = 'Updating plan';
        else message = 'Ready to train';
      }
    }
    const selected = niceResult?.phase === 'global' ? niceResult.plan : (niceResult?.plan?.targets ? niceResult.plan : null);
    const rows = [];
    if (snapshot) {
      const profileOrder = ['strength', 'speed', 'defense', 'dexterity'];
      for (const key of ['strength', 'defense', 'speed', 'dexterity']) {
        const current = snapshot.stats[key];
        if (!current) continue;
        const found = statCounts[key], target = selected?.targets?.[key];
        const profile = selected?.profiles?.[profileOrder.indexOf(key)];
        let aim69 = Number.isInteger(target?.count69) ? target.count69 : null;
        let aim420 = Number.isInteger(target?.count420) ? target.count420 : null;
        if (typeof profile === 'string' && /^\d+,\d+$/.test(profile)) [aim69, aim420] = profile.split(',').map(Number);
        if (target?.unchanged) { aim69 ??= found.count69; aim420 ??= found.count420; }
        let interval = target && !target.unchanged ? [target.lower, target.upper] : null;
        if (selected?.stat === key && Array.isArray(selected.target)) interval = selected.target;
        let destination = target?.unchanged ? 'Keep' : 'Not selected', approximate = false;
        if (interval?.length === 2 && interval.every(Number.isFinite) && interval[1] > interval[0]) {
          const first = Math.floor(interval[0]), last = Math.ceil(interval[1]) - 1;
          if (Number.isSafeInteger(first) && Number.isSafeInteger(last) && first <= last) {
            approximate = !Number.isInteger(interval[0]) || !Number.isInteger(interval[1]);
            destination = first === last ? first.toLocaleString() : `${first.toLocaleString()}\u2013${last.toLocaleString()}`;
            if (approximate) destination += '*';
          }
        }
        rows.push({ key, current: String(current.value).split('.')[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','),
          locked: current.protected === true,
          destination, approximate, count69: found.count69, count420: found.count420, aim69, aim420,
          changed: !!interval });
      }
    }
    const path = recommendation?.supportingEvidence?.path;
    const routeCost = niceResult?.phase === 'global' && path?.status === 'supported' && Number.isFinite(path.fixedEnergy)
      ? path.fixedEnergy : null;
    const conditionalCost = niceResult?.phase === 'global' && recommendation?.supportingEvidence?.complete &&
      Number.isFinite(recommendation.conditionalModeledSpend) ? recommendation.conditionalModeledSpend : null;
    const estimate = Number.isFinite(niceResult?.estimatedRemainingEnergy) ? niceResult.estimatedRemainingEnergy : null;
    const costText = routeCost !== null ? `Modeled energy to merit: ${routeCost.toLocaleString()} E (includes this train)` :
      conditionalCost !== null ? `Conditional modeled energy to merit: ${conditionalCost.toLocaleString()} E (includes this train)` :
      estimate !== null && niceResult?.phase !== 'global' ? `Estimated energy to merit: ${estimate.toLocaleString()} E` :
      recommendation ? 'Energy to merit: unavailable' : '';
    const notes = ['For more reliable Nice planning, we recommend starting each training session reasonably close to your maximum happiness.'];
    if (rows.some(row => row.approximate)) notes.push('* Displayed integers; decimal values may affect the target.');
    if (recommendation?.precisionAfterBatch || path?.status === 'conditional' || recommendation?.supportingEvidence?.kind === 'numerical' ||
        recommendation?.recovery?.status === 'conditional-continuation')
      notes.push('The next train depends on your result.');
    if (recommendation?.recovery?.status === 'unresolved-on-miss' || niceResult?.plan?.unresolvedRecovery > 0)
      notes.push('Recovery after a missed target is uncertain.');
    if (niceResult?.search?.exhausted || niceResult?.selection?.coverage?.exhausted ||
        niceResult?.status === 'search-limit' || niceResult?.status === 'limit' || niceResult?.detail?.local?.status === 'limit')
      notes.push(action ? 'Search stopped before all options were checked; the recommendation remains conditional.' :
        'Search stopped before all options were checked.');
    const evidenceKind = recommendation?.supportingEvidence?.kind ?? recommendation?.supportingEvidence?.candidate?.kind;
    const step = niceResult?.phase === 'progression' || recommendation?.precisionAfterBatch || evidenceKind === 'covered-continuation'
      ? 'Next step' : evidenceKind === 'covered' ? 'Target attempt' : 'Next train';
    const warning = action && (niceResult?.detail?.local?.status === 'limit' || niceResult?.search?.exhausted || niceResult?.selection?.coverage?.exhausted)
      ? 'Plan search reached its limit; check the result after training.'
      : action && (recommendation?.recovery?.status === 'unresolved-on-miss' || niceResult?.plan?.unresolvedRecovery > 0)
        ? 'If you miss the target, you may need a new plan.' : '';
    const renderKey = JSON.stringify([snapshot && counts, niceResult?.status, niceResult?.phase, evidenceKind,
      recommendation?.precisionAfterBatch, recommendation?.stat, action?.gym?.name,
      action?.count, action?.cost, message, costText, rows, notes, step, warning]);
    if (view !== niceRenderedView || renderKey !== niceRenderedKey) {
      const previousDetails = niceRenderedView?.querySelector?.('details');
      if (previousDetails) nicePlanOpen = previousDetails.open;
      niceRenderedView = view; niceRenderedKey = renderKey;
      view.replaceChildren();
      const summary = document.createElement('div');
      summary.className = 'tga-nice-progress';
      const total = counts.count69 + counts.count420;
      if (snapshot) {
        const line = document.createElement('div'); line.className = 'tga-nice-progress-line';
        const heading = document.createElement('strong'); heading.textContent = `Nice merit progress: ${Math.min(total, 5)} / 5 ${total === 1 ? 'match' : 'matches'}`;
        const occurrences = document.createElement('span'); occurrences.className = 'tga-patterns';
        for (const [pattern, count] of [['69', counts.count69], ['420', counts.count420]]) {
          const indicator = document.createElement('span'); indicator.className = count ? 'tga-pattern is-present' : 'tga-pattern';
          indicator.setAttribute('aria-label', `${pattern} occurrences: ${count}, ${count ? 'present' : 'missing'}`);
          const label = document.createElement('span'); label.className = 'tga-pattern-label'; label.textContent = `${pattern} occurrences`;
          const value = document.createElement('span'); value.className = 'tga-pattern-value';
          const number = document.createElement('strong'); number.className = 'tga-pattern-count'; number.textContent = String(count);
          value.appendChild(number); indicator.appendChild(label); indicator.appendChild(value); occurrences.appendChild(indicator);
        }
        line.appendChild(heading); line.appendChild(occurrences); summary.appendChild(line);
        if (total >= 5 && (!counts.count69 || !counts.count420)) {
          const missing = document.createElement('span'); missing.textContent = 'Both patterns required'; summary.appendChild(missing);
        }
        const track = document.createElement('div'); track.className = 'tga-track';
        track.setAttribute('role', 'progressbar'); track.setAttribute('aria-label', 'Nice occurrence progress');
        track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '5');
        track.setAttribute('aria-valuenow', String(Math.min(total, 5)));
        const fill = document.createElement('div'); fill.className = 'tga-nice-progress-fill';
        fill.style.width = `${Math.min(total, 5) * 20}%`; track.appendChild(fill); summary.appendChild(track);
      } else summary.textContent = 'Nice merit progress';
      view.appendChild(summary);
      if (action) {
        const next = document.createElement('div');
        next.className = 'tga-nice-action';
        const gymLabel = snapshot.activeGym === action.gym.id ? 'current gym' : action.gym.name;
        next.textContent = `${step} - ${recommendation.stat[0].toUpperCase() + recommendation.stat.slice(1)}: ${action.count} ${action.count === 1 ? 'train' : 'trains'}, ${action.cost} E, ${gymLabel}`;
        view.appendChild(next);
      }
      const status = document.createElement('div'); status.setAttribute('role', 'status');
      const error = ['acquisition-failed', 'evidence-expired'].includes(niceResult?.status);
      const attention = action || ['training-outcome-unresolved', 'permissions-unverified', 'missing-api-key', 'precision-required',
        'limit', 'search-limit', 'unresolved', 'unavailable'].includes(niceResult?.status);
      status.className = `tga-nice-status ${message === 'Ready to train' || niceResult?.status === 'qualified' ? 'is-ready' : error ? 'is-error' : attention ? 'is-attention' : 'is-neutral'}`;
      status.textContent = message; view.appendChild(status);
      if (costText) { const cost = document.createElement('div'); cost.className = 'tga-nice-cost'; cost.textContent = costText; view.appendChild(cost); }
      if (warning) { const alert = document.createElement('div'); alert.className = 'tga-nice-note tga-nice-warning'; alert.textContent = warning; view.appendChild(alert); }
      if (rows.length || notes.length) {
        const details = document.createElement('details'); details.open = nicePlanOpen;
        details.addEventListener('toggle', () => { if (details.isConnected !== false) nicePlanOpen = details.open; });
        const title = document.createElement('summary'); title.textContent = 'View plan'; details.appendChild(title);
        if (rows.length) {
          const table = document.createElement('table'); table.className = 'tga-plan-table';
          const head = document.createElement('thead'), header = document.createElement('tr');
          for (const label of ['Stat', 'Current', 'Target', '69', '420', 'Total']) {
            const cell = document.createElement('th'); cell.setAttribute('scope', 'col'); cell.textContent = label; header.appendChild(cell);
          }
          head.appendChild(header); table.appendChild(head);
          const body = document.createElement('tbody');
          const countText = (current, aim) => aim === null ? `${current} \u2192 ?` : aim === current ? String(current) : `${current} \u2192 ${aim}`;
          for (const row of rows) {
            const tr = document.createElement('tr');
            const stat = document.createElement('th'); stat.setAttribute('scope', 'row'); stat.textContent = row.key[0].toUpperCase() + row.key.slice(1);
            if (row.locked) { const lock = document.createElement('span'); lock.className = 'tga-stat-lock'; lock.textContent = '\u{1F512}'; lock.setAttribute('role', 'img'); lock.setAttribute('aria-label', 'Stat locked'); lock.title = 'Stat locked'; stat.appendChild(lock); }
            tr.appendChild(stat);
            for (const [value, changed] of [[row.current, false], [row.destination, row.changed],
              [countText(row.count69, row.aim69), row.aim69 !== null && row.aim69 !== row.count69],
              [countText(row.count420, row.aim420), row.aim420 !== null && row.aim420 !== row.count420],
              [countText(row.count69 + row.count420, row.aim69 === null || row.aim420 === null ? null : row.aim69 + row.aim420),
                row.aim69 !== null && row.aim420 !== null && row.count69 + row.count420 !== row.aim69 + row.aim420]]) {
              const cell = document.createElement('td');
              if (value.includes('\u2013')) {
                const [first, last] = value.split('\u2013');
                const left = document.createElement('span'); left.className = 'tga-range-part'; left.textContent = first + '\u2013';
                const right = document.createElement('span'); right.className = 'tga-range-part'; right.textContent = last;
                cell.appendChild(left); cell.appendChild(document.createElement('wbr')); cell.appendChild(right);
              } else cell.textContent = value;
              if (changed) cell.className = 'tga-change'; tr.appendChild(cell);
            }
            body.appendChild(tr);
          }
          const totalRow = document.createElement('tr'); totalRow.className = 'tga-total';
          const label = document.createElement('th'); label.setAttribute('scope', 'row'); label.textContent = 'Total'; totalRow.appendChild(label);
          for (let i = 0; i < 2; i++) { const cell = document.createElement('td'); cell.textContent = ''; totalRow.appendChild(cell); }
          for (const [types, current] of [[['aim69'], counts.count69], [['aim420'], counts.count420], [['aim69', 'aim420'], counts.count69 + counts.count420]]) {
            const allKnown = rows.length === 4 && rows.every(row => types.every(type => row[type] !== null));
            const aim = allKnown ? rows.reduce((sum, row) => sum + types.reduce((subtotal, type) => subtotal + row[type], 0), 0) : null;
            const cell = document.createElement('td'); cell.textContent = countText(current, aim);
            if (aim !== null && aim !== current) cell.className = 'tga-change'; totalRow.appendChild(cell);
          }
          body.appendChild(totalRow); table.appendChild(body); details.appendChild(table);
        }
        for (const note of notes) {
          if ((warning.startsWith('Plan search') && note.startsWith('Search stopped')) ||
              (warning.startsWith('If you miss') && note.startsWith('Recovery after'))) continue;
          const item = document.createElement('div'); item.className = 'tga-nice-note'; item.textContent = note; details.appendChild(item);
        }
        view.appendChild(details);
      }
      if (niceResult?.status === 'training-outcome-unresolved' && niceSession.recoveryReady) {
        const resume = document.createElement('button'); resume.type = 'button'; resume.textContent = 'Resume planning';
        resume.addEventListener('click', () => {
          if (niceSession.acknowledgeTraining()) { clearTimeout(niceOutcomeTimer); niceOutcomeTimer = undefined; niceResult = niceRequestedSnapshot = undefined; refresh(); }
        });
        view.appendChild(resume);
      }
      if (niceResult && !action && niceResult.status !== 'qualified') {
        const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = ['awaiting-training-outcome', 'training-outcome-unresolved'].includes(niceResult.status) ? 'Check again' : 'Retry';
        retry.addEventListener('click', () => { if (['awaiting-training-outcome', 'training-outcome-unresolved'].includes(niceResult?.status)) niceSession.requestSettlementCheck?.(); niceResult = undefined; niceRequestedSnapshot = undefined; refresh(); });
        view.appendChild(retry);
      }
    }
    return true;
  }
  function enableNiceAcquisition() {
    niceAuthorization = undefined;
    niceSession?.disable();
    niceLifecycle?.abort();
    const runtime = createNiceRuntime();
    niceSession = niceSession || runtime.createNiceSession({
      read: () => runtime.readNativeGym({ document, location, catalogue: GYM_BY_NAME,
        disabledByAdvisor: buttonsDisabledByAdvisor, account: runtime.readSelfAccount(document), warStacking }),
      readKey: activeKey,
      readRoute: () => location.href,
      isActive: () => document.visibilityState === 'visible' && document.hasFocus(),
      request: async (path, key, signal, correlation) => {
        try {
          const payload = await sharedAcquisition('https://api.torn.com' + path, key, signal, correlation);
          if (path === '/v2/key/info' && key === activeKey() && !signal?.aborted) recordNicePermissions(key, payload);
          return payload;
        } catch (error) {
          if (path === '/v2/key/info' && key === activeKey() && !signal?.aborted && keyValidation.status !== 'validating') {
            const status = Number(error?.apiCode) === 2 ? 'invalid' : Number(error?.apiCode) === 16 ? 'insufficient' : 'temporary';
            keyValidation = { status }; updateNiceKeyHint();
            if (diagnostics.isEnabled()) diagnostics.record('onboarding', { status, mode: 'nice', replacement: false });
          }
          throw error;
        }
      },
      diagnostics,
      readAcquisition: key => ({ permissions: permissionEvidence.key === key && permissionEvidence.nice === 'compatible',
        perks: perkPermissionKey === key && perks ? { at: perkUpdatedAt, factors: perks.factors, unknown: perks.unknown } : null }),
      parsePerks: parseGymPerks
    });
    niceSession.enable();
    const session = niceSession;
    const lifecycle = new AbortController();
    niceLifecycle = lifecycle;
    const { signal } = lifecycle;
    const invalidate = () => { niceCalculationEpoch++; nicePending = false; niceAuthorization = undefined; session.invalidate(); };
    const suspend = () => {
      niceCalculationEpoch++; nicePending = false; niceAuthorization = undefined; session.suspend();
      const status = document.getElementById(PANEL_ID)?.querySelector('.tga-nice-status');
      if (status) { status.textContent = 'Return to this window to continue'; status.className = 'tga-nice-status is-neutral'; }
    };
    const resume = () => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
      niceRenderedKey = undefined;
      session.resume();
      const snapshot = session.observe();
      if (snapshot && snapshot === niceRequestedSnapshot && niceResult?.status === 'candidate' &&
          session.evidenceFresh() && !session.hasTrainingIntent) niceAuthorization = { snapshot, result: niceResult };
      scheduleRefresh();
    };
    const visibility = () => { if (document.visibilityState === 'visible' && document.hasFocus()) resume(); else suspend(); };
    const disable = () => { niceCalculationEpoch++; nicePending = false; niceAuthorization = undefined; clearTimeout(niceExpiryTimer); niceExpiryTimer = undefined; session.disable(); lifecycle.abort(); };
    window.addEventListener('pagehide', disable, { signal });
    window.addEventListener('popstate', invalidate, { signal });
    window.addEventListener('blur', suspend, { signal });
    window.addEventListener('focus', resume, { signal });
    document.addEventListener('visibilitychange', visibility, { signal });
    return { calculate: async options => {
      niceAuthorization = undefined;
      const snapshot = session.observe(), epoch = niceCalculationEpoch;
      const result = await session.calculate(options);
      if (epoch === niceCalculationEpoch && snapshot && session.enabled && session.observe() === snapshot && result.status !== 'obsolete') {
        if (!result.recommendation || session.evidenceFresh()) {
          niceAuthorization = { snapshot, result };
          clearTimeout(niceExpiryTimer);
          if (result.recommendation) {
            niceExpiryTimer = setTimeout(() => {
              if (niceSession === session && session.enabled) scheduleRefresh();
            }, Math.max(0, session.evidenceExpiresAt() - Date.now()));
          }
        } else return { status: 'evidence-expired' };
      }
      scheduleRefresh();
      return result;
    }, disable };
  }

  let unrecognizedGymReported = false;
  function refresh() {
    refreshDiagnosticAccount();
    syncNormalAccount();
    if (document.hidden || (niceEnabled && typeof document.hasFocus === 'function' && !document.hasFocus())) return;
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
    if (niceEnabled) {
      const meta = panel.querySelector('.tga-meta');
      const description = `${data.gym ? `${data.gym.name} - ${data.gym.energy} E/train` : 'Gym not recognized'} - ${Number.isFinite(data.energy) ? data.energy : '?'} E available`;
      if (meta.textContent !== description) meta.textContent = description;
      protectTrainControls(data, best, scan.verified);
      updateNice(panel, data);
      return;
    }
    updateNice(panel, data);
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
      return !!niceSession?.enabled && !!node?.matches?.('button, input[type=button], [role=button], a') &&
        !!node.closest?.('#gymroot li[class*="strength___"],#gymroot li[class*="defense___"],#gymroot li[class*="speed___"],#gymroot li[class*="dexterity___"]');
    }
    if (record.type === 'attributes' && record.attributeName === 'class') {
      if (node?.matches?.('button[class*="gymButton___"]')) return true;
      if (!node?.matches?.('li[class*="strength___"],li[class*="defense___"],li[class*="speed___"],li[class*="dexterity___"]')) return false;
      const relevant = text => (text || '').split(/\s+/).filter(name => name === 'tt-gym-locked' || /^locked___/.test(name) || (!!niceSession?.enabled && /^success__/.test(name))).sort().join(' ');
      return relevant(record.oldValue) !== relevant(node.getAttribute('class'));
    }
    return true;
  }

  function handleGymMutations(records) {
    if (normalIntent && !niceSession?.enabled) {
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
      if (niceSession?.enabled) niceSession.observe();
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
      if (niceEnabled && !niceSession?.enabled) { niceController = enableNiceAcquisition(); niceResult = niceRequestedSnapshot = undefined; nicePending = false; scheduleRefresh(); }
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
    #${PANEL_ID} .tga-nice-progress{font-size:12px;color:#b5bcc5;min-width:0}
    #${PANEL_ID} .tga-nice-progress-line{display:flex;flex-wrap:wrap;justify-content:space-between;gap:3px 12px}
    #${PANEL_ID} .tga-nice-progress-line>strong{font-size:13px;font-weight:600;color:#ececec}
    #${PANEL_ID} .tga-patterns{display:flex;flex-wrap:wrap;gap:8px 24px}
    #${PANEL_ID} .tga-pattern{display:grid;gap:3px;color:#ffe4a3;min-width:92px}
    #${PANEL_ID} .tga-pattern.is-present{color:#b2dfba}
    #${PANEL_ID} .tga-pattern-label{font-size:12px;line-height:1.25;color:#b5bcc5}
    #${PANEL_ID} .tga-pattern-value{display:flex;align-items:baseline;gap:6px}
    #${PANEL_ID} .tga-pattern-count{font-size:20px;line-height:1;font-weight:700;color:inherit}

    #${PANEL_ID} .tga-nice-progress-fill{background:#74a1e1}
    #${PANEL_ID} .tga-nice-action{border-left:3px solid #74a1e1;background:#292d31;color:#f5f5f5;border-radius:3px;
      font-size:13px;font-weight:600;padding:7px 9px;margin-top:3px;overflow-wrap:anywhere}
    #${PANEL_ID} .tga-nice-status{font-size:12px;font-weight:600}
    #${PANEL_ID} .tga-nice-status.is-ready{color:#b2dfba}
    #${PANEL_ID} .tga-nice-status.is-attention{color:#ffe4a3}
    #${PANEL_ID} .tga-nice-status.is-error{color:#ffb1b1}
    #${PANEL_ID} .tga-nice-status.is-neutral,#${PANEL_ID} .tga-nice-cost{color:#b5bcc5}
    #${PANEL_ID} .tga-plan-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px;color:#ececec;margin-top:5px}
    #${PANEL_ID} .tga-plan-table th,#${PANEL_ID} .tga-plan-table td{padding:5px 2px;border-bottom:1px solid #3a3d40;text-align:right;overflow-wrap:anywhere;vertical-align:top}
    #${PANEL_ID} .tga-plan-table th:first-child{text-align:left;width:18%;white-space:nowrap}
    #${PANEL_ID} .tga-plan-table th:nth-child(2){width:18%}
    #${PANEL_ID} .tga-plan-table th:nth-child(3){width:25%}
    #${PANEL_ID} .tga-plan-table th:nth-child(4),#${PANEL_ID} .tga-plan-table th:nth-child(5),#${PANEL_ID} .tga-plan-table th:nth-child(6){width:13%}
    #${PANEL_ID} .tga-plan-table thead{color:#ececec;font-size:11px;font-weight:600}
    #${PANEL_ID} .tga-plan-table tbody th{font-weight:400}
    #${PANEL_ID} .tga-plan-table td{font-variant-numeric:tabular-nums}
    #${PANEL_ID} .tga-range-part{white-space:nowrap}
    #${PANEL_ID} .tga-stat-lock{font-size:10px}
    #${PANEL_ID} .tga-plan-table .tga-change{color:#ffe4a3;font-weight:600}
    #${PANEL_ID} .tga-plan-table .tga-total{font-weight:bold}
    #${PANEL_ID} .tga-stat-lock{color:#ffe4a3;cursor:help}
    #${PANEL_ID} .tga-nice-note{font-size:11px;color:#b5bcc5;margin-top:5px}
    #${PANEL_ID} .tga-nice-warning{color:#ffe4a3}
    #${PANEL_ID} .tga-nice details{color:#b5bcc5;overflow-wrap:anywhere}
    #${PANEL_ID} .tga-nice summary{cursor:pointer}
    #${PANEL_ID} [hidden]{display:none!important}
    #${PANEL_ID} .tga-nice{display:grid;gap:4px;margin:8px 0}
    #${PANEL_ID} .tga-nice button{background:#373f49;color:#fff;border:1px solid #657180;border-radius:4px;padding:4px 8px;cursor:pointer}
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
      #${PANEL_ID} .tga-range-part{display:block}
      #${PANEL_ID} .tga-plan-table wbr{display:none}
      #${PANEL_ID} .tga-head{grid-template-columns:minmax(0,1fr) auto auto}
      #${PANEL_ID} .tga-head .tga-meta{grid-column:1 / -1;grid-row:2;text-align:center;white-space:normal}
      #${PANEL_ID} .tga-grid{gap:5px}
      #${PANEL_ID} .tga-stat strong{font-size:14px}
    }
  `;
  document.head.appendChild(style);
  try { niceEnabled = localStorage.getItem('likidy-gym-nice-mode-v1') === 'true'; } catch (_) {}
  if (niceEnabled && allowAnyTraining) {
    niceEnabled = false;
    try { localStorage.setItem('likidy-gym-nice-mode-v1', 'false'); } catch (_) {}
  }
  if (niceEnabled) niceController = enableNiceAcquisition();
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
      if (niceSession?.enabled) niceSession.observe();
      scheduleRefresh();
    }
  }, true);
  installDiagnosticLifecycle();
})();
