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
