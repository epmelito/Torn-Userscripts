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
