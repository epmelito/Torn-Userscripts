const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.TZ = 'Europe/Prague';
const web = require('./web/war_stack_planner_web.js');
const HOUR = 3600000;
const at = value => Date.parse(value);
const settings = (changes = {}) => ({ targetEnergy: 1000, offsetHours: 0,
  sleepEnabled: true, requireFinalCooldown: true, sleepStart: '02:00',
  sleepEnd: '08:00', manualWar: '', ...changes });
const fixture = (changes = {}) => {
  const now = changes.now ?? at('2026-11-25T06:00:00+01:00');
  const warAt = changes.warAt ?? at('2026-11-26T21:00:00+01:00');
  const input = { now, warAt, settings: settings({ sleepEnabled: false,
    ...changes.settings }), snapshot: { at: now, energy: 0, max: 150,
    cooldown: 0, xanax: 0, overdoses: 0, ...changes.snapshot },
    optimizationPreferences: { sleepSuggestionsEnabled: false,
      ...changes.preferences }, observedHistory: changes.observedHistory };
  return { input, war: changes.war ?? { at: warAt, id: 42,
    source: 'Upcoming faction war' } };
};
const bedtimeFixture = (changes = {}) => fixture({
  now: at('2026-11-24T23:00:00+01:00'),
  warAt: at('2026-11-25T21:00:00+01:00'),
  settings: { targetEnergy: 250, sleepEnabled: true,
    sleepStart: '23:30', sleepEnd: '08:00' },
  snapshot: { cooldown: 40 * 60 },
  preferences: { sleepSuggestionsEnabled: true,
    readinessSuggestionsEnabled: false, maxEarlierWakeMinutes: 0,
    maxLaterBedtimeMinutes: 90 },
  ...changes
});
const combinedFixture = () => fixture({
  warAt: at('2026-11-25T22:00:00+01:00'),
  settings: { targetEnergy: 250, sleepEnabled: true },
  preferences: { sleepSuggestionsEnabled: true,
    maxLaterBedtimeMinutes: 0, maxEarlierWakeMinutes: 60,
    maxReadinessDelayMinutes: 60 }
});
const step = (context, state, action) => web.adjustmentLifecycle({
  ...context, ...(state ? { state } : {}), ...(action ? { action } : {}) });

test('earlier wake remains effective through the original wake boundary', () => {
  const context = fixture({ now: at('2026-11-25T06:00:00+01:00'),
    warAt: at('2026-11-25T23:00:00+01:00'),
    settings: { targetEnergy: 250, sleepEnabled: true },
    preferences: { sleepSuggestionsEnabled: true, maxEarlierWakeMinutes: 60,
      maxLaterBedtimeMinutes: 0, readinessSuggestionsEnabled: false } });
  const proposal = step(context);
  const accepted = step(context, proposal.state, { type: 'accept',
    suggestion: proposal.suggestions.primary });
  assert.deepEqual(accepted.reasons, []);
  const wake = at('2026-11-25T07:00:00+01:00');
  for (const time of [wake - 1000, wake, wake + 30 * 60000]) {
    const fresh = { ...context, input: { ...context.input, now: time,
      snapshot: { ...context.input.snapshot, at: time } } };
    const result = step(fresh, web.readAdjustmentState(() =>
      JSON.stringify(accepted.state)).state);
    assert.equal(result.accepted.length, 1);
    assert.equal(result.baseline.firstAvailable, time <= wake
      ? wake : at('2026-11-25T08:00:00+01:00'));
    assert.equal(result.events.some(e => e.kind === 'sleep_window_closed'), false);
  }
  const after = at('2026-11-25T08:00:00+01:00');
  for (const doses of [[], [{ at: wake, kind: 'use' }]]) {
    const result = step({ ...context, input: { ...context.input,
      now: after, snapshot: { ...context.input.snapshot, at: after },
      observedHistory: { status: 'partial', doses } } }, accepted.state);
    assert.equal(result.accepted.length, 0);
    assert.equal(result.events.find(e => e.kind === 'sleep_window_closed')?.status,
      doses.length ? 'relevant_dose_observed' : 'opportunity_passed_unconfirmed');
  }
});

test('an accepted combat delay can be flagged when the original deadline now fits', () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = at('2026-11-27T12:00:00+01:00');
  const context = fixture({ now, warAt,
    preferences: { maxReadinessDelayMinutes: 60 } });
  const identity = { kind: 'ranked', id: '42', at: warAt };
  const scope = { ...identity, key: JSON.stringify(identity),
    settingsKey: JSON.stringify([1000, 0, false, true, '02:00', '08:00']),
    preferencesKey: JSON.stringify([false, 30, 60, true, 60]),
    timezone: 'Europe/Prague' };
  const state = { v: 1, scope, accepted: [{ kind: 'readiness', key: null,
    field: 'deadline', originalAt: warAt, fromAt: warAt,
    toAt: warAt + HOUR, minutesFromOriginal: 60,
    additionalMinutes: 60, acceptedAt: now - HOUR }], dismissed: [] };
  const result = step(context, state);
  assert.equal(result.accepted.length, 1);
  assert.equal(result.baseline.deadline, warAt + HOUR);
  assert.equal(result.removable.some(c => c.kind === 'readiness'), true);
  assert.equal(result.state.accepted[0].toAt, warAt + HOUR);
});

test('material cooldown idle benefit keeps an accepted bedtime in force', () => {
  const context = fixture({ now: at('2026-11-25T00:00:00+01:00'),
    warAt: at('2026-11-26T04:00:00+01:00'),
    settings: { targetEnergy: 1000, sleepEnabled: true },
    snapshot: { energy: 250 },
    preferences: { sleepSuggestionsEnabled: true,
      maxLaterBedtimeMinutes: 60, maxEarlierWakeMinutes: 60,
      readinessSuggestionsEnabled: false } });
  const active = { ...context, input: { ...context.input, stackState: 'active' } };
  const proposed = step(active);
  const bedtime = [proposed.suggestions.primary,
    ...proposed.suggestions.others].find(o => o?.changes.some(c =>
      c.kind === 'bedtime' && c.toAt === at('2026-11-25T03:00:00+01:00')));
  assert.ok(bedtime);
  const accepted = step(active, proposed.state,
    { type: 'accept', suggestion: bedtime });
  assert.equal(accepted.removable.some(c => c.kind === 'bedtime'), false);
});

test('suggestions remain advisory until explicit acceptance', () => {
  const context = fixture();
  const frozen = structuredClone(context);
  const initial = step(context);
  assert.ok(initial.suggestions.primary);
  assert.deepEqual(initial.state, web.emptyAdjustmentState());
  assert.equal(initial.baseline.deadline, context.war.at);
  assert.deepEqual(context, frozen);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  assert.equal(accepted.accepted.length, 1);
  assert.equal(accepted.effectiveConstraints.deadline,
    at('2026-11-26T22:00:00+01:00'));
  assert.equal(accepted.baseline.deadline, accepted.effectiveConstraints.deadline);
  assert.equal(context.input.settings.offsetHours, 0);
  assert.equal(accepted.events[0].kind, 'accepted');
  const repeated = step(context, accepted.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  assert.deepEqual(repeated.state, accepted.state);
  assert.deepEqual(repeated.reasons, ['already_accepted']);
});

test('combined acceptance is atomic; undo recalculates the remaining benefit', () => {
  const context = combinedFixture();
  const initial = step(context);
  const suggestion = initial.suggestions.primary;
  assert.deepEqual(suggestion.changes.map(c => c.kind), ['readiness', 'wake']);
  const partial = { ...suggestion, changes: [suggestion.changes[0]] };
  const rejected = step(context, initial.state,
    { type: 'accept', suggestion: partial });
  assert.deepEqual(rejected.reasons, ['stale_suggestion']);
  assert.deepEqual(rejected.accepted, []);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion });
  assert.equal(accepted.accepted.length, 2);
  assert.equal(accepted.baseline.recommended.regular.length, 1);
  const undone = step(context, accepted.state,
    { type: 'undo', kind: 'wake', key: '2026-11-25' });
  assert.equal(undone.accepted.length, 1);
  assert.equal(undone.accepted[0].kind, 'readiness');
  assert.equal(undone.baseline.recommended.regular.length, 0);
  assert.equal(undone.events[0].kind, 'undone');
});

test('storage round-trip is separate from existing keys and survives reload', () => {
  const context = fixture();
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  const storage = new Map();
  const written = web.writeAdjustmentState((key, value) =>
    storage.set(key, value), accepted.state);
  assert.deepEqual(written, { ok: true, reason: null });
  assert.deepEqual([...storage.keys()], ['likidy-warstack-web-adjustments-v1']);
  const restored = web.readAdjustmentState((key, fallback) =>
    storage.get(key) ?? fallback);
  assert.equal(restored.reason, null);
  assert.deepEqual(restored.state, accepted.state);
  const reloaded = step(context, restored.state);
  assert.equal(reloaded.baseline.deadline,
    at('2026-11-26T22:00:00+01:00'));
  assert.equal(reloaded.accepted.length, 1);
});

test('malformed and unsupported storage fail closed; duplicates are bounded', () => {
  const missing = web.readAdjustmentState(() => null);
  assert.deepEqual(missing.state, web.emptyAdjustmentState());
  for (const raw of ['{bad', '{"v":2}',
    JSON.stringify({ v: 1, scope: null, accepted: [{}], dismissed: [] })]) {
    const result = web.readAdjustmentState(() => raw);
    assert.deepEqual(result.state, web.emptyAdjustmentState());
    assert.ok(result.reason);
  }
  const context = fixture();
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  const duplicate = { ...accepted.state,
    accepted: [accepted.accepted[0], accepted.accepted[0]],
    dismissed: [{ signature: 'x', at: context.input.now },
      { signature: 'x', at: context.input.now }] };
  const restored = web.readAdjustmentState(() => JSON.stringify(duplicate));
  assert.equal(restored.state.accepted.length, 1);
  assert.equal(restored.state.dismissed.length, 1);
  const conflicting = { ...duplicate, accepted: [accepted.accepted[0],
    { ...accepted.accepted[0], toAt: accepted.accepted[0].toAt + HOUR }] };
  assert.equal(web.readAdjustmentState(() =>
    JSON.stringify(conflicting)).reason, 'conflicting_records');
});

test('restored records outside original flexibility limits are never authorized', () => {
  const context = fixture();
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  const forged = { ...accepted.state, accepted: [{ ...accepted.accepted[0],
    toAt: context.input.warAt + 10 * HOUR }] };
  const restored = web.readAdjustmentState(() => JSON.stringify(forged));
  assert.equal(restored.reason, null); // Structurally valid; context validates it.
  const checked = step(context, restored.state);
  assert.equal(checked.accepted.length, 0);
  assert.equal(checked.effectiveConstraints.deadline, undefined);
  assert.equal(checked.events[0].reason, 'incompatible_adjustment');
});

test('combat commitments require review on war or configuration changes', () => {
  const context = fixture();
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  const changedWar = step({ input: { ...context.input,
    warAt: context.input.warAt + HOUR },
    war: { ...context.war, at: context.war.at + HOUR } }, accepted.state);
  assert.equal(changedWar.accepted.length, 0);
  assert.equal(changedWar.review.reason, 'war_changed');
  assert.deepEqual(changedWar.state, accepted.state);
  const anotherId = step({ ...context, war: {
    ...context.war, id: 99 } }, accepted.state);
  assert.equal(anotherId.review.reason, 'war_changed');
  const changedSettings = step({ ...context, input: { ...context.input,
    settings: { ...context.input.settings, offsetHours: 1 } } }, accepted.state);
  assert.equal(changedSettings.review.reason, 'normal_settings_changed');
  const changedPreference = step({ ...context, input: { ...context.input,
    optimizationPreferences: { ...context.input.optimizationPreferences,
      maxReadinessDelayMinutes: 60 } } }, accepted.state);
  assert.equal(changedPreference.review.reason,
    'optimization_preferences_changed');
  const unavailable = step({ ...context, war: null }, accepted.state);
  assert.equal(unavailable.review.reason, 'war_unavailable');
  assert.deepEqual(unavailable.state, accepted.state);
  const previousZone = process.env.TZ;
  try {
    process.env.TZ = 'UTC';
    const moved = step(context, accepted.state);
    assert.equal(moved.review.reason, 'timezone_changed');
  } finally { process.env.TZ = previousZone; }
});

test('review keeps compatible combat time only by explicit choice', () => {
  const context = fixture();
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  const currentWar = { ...context.war, source: 'Current faction war' };
  assert.equal(step({ ...context, war: currentWar }, accepted.state)
    .accepted.length, 1);
  const changed = { ...context, input: { ...context.input,
    optimizationPreferences: { ...context.input.optimizationPreferences,
      maxLaterBedtimeMinutes: 45 } } };
  const review = step(changed, accepted.state);
  assert.equal(review.review.reason, 'optimization_preferences_changed');
  assert.deepEqual(review.state, accepted.state);
  const kept = step(changed, accepted.state,
    { type: 'resolve_review', decision: 'keep' });
  assert.equal(kept.accepted.length, 1);
  assert.equal(kept.accepted[0].toAt, accepted.accepted[0].toAt);
  const discarded = step(changed, accepted.state,
    { type: 'resolve_review', decision: 'discard' });
  assert.equal(discarded.accepted.length, 0);
  const removed = step({ ...context, war: null, warStatus: 'confirmed_absent' },
    accepted.state);
  assert.equal(removed.review.reason, 'war_removed');
  assert.deepEqual(removed.state, accepted.state);
});

test('manual war replacement and source switch do not inherit acceptance', () => {
  const context = fixture({ settings: {
    sleepEnabled: false, manualWar: '2026-11-26T21:00' },
    war: { at: at('2026-11-26T21:00:00+01:00'), id: null,
      source: 'Manual override' } });
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  assert.equal(accepted.accepted.length, 1);
  const replaced = step({ input: { ...context.input,
    settings: { ...context.input.settings,
      manualWar: '2026-11-26T22:00' },
    warAt: at('2026-11-26T22:00:00+01:00') },
    war: { at: at('2026-11-26T22:00:00+01:00'), id: null,
      source: 'Manual override' } }, accepted.state);
  assert.equal(replaced.accepted.length, 0);
  assert.equal(replaced.review.reason, 'war_changed');
  const switched = step({ ...context, input: { ...context.input,
    settings: { ...context.input.settings, manualWar: '' } },
    war: { ...context.war, id: 42, source: 'Upcoming faction war' } },
  accepted.state);
  assert.equal(switched.review.reason, 'war_changed');
});

test('dismissal survives minor drift and material changes can reappear', () => {
  const context = bedtimeFixture();
  const initial = step(context);
  assert.equal(initial.suggestions.primary.changes[0].additionalMinutes, 11);
  const dismissed = step(context, initial.state,
    { type: 'dismiss', suggestion: initial.suggestions.primary });
  assert.equal(dismissed.suggestions.primary, null);
  assert.equal(dismissed.baseline.classification, 'feasible_8h');
  const drift = { ...context, input: { ...context.input,
    now: context.input.now + 20000,
    snapshot: { ...context.input.snapshot,
      at: context.input.now + 20000 } } };
  const repeated = step(drift, dismissed.state);
  assert.equal(repeated.suggestions.primary, null);
  const material = step({ ...context, input: { ...context.input,
    snapshot: { ...context.input.snapshot, cooldown: 70 * 60 } } },
  dismissed.state);
  assert.ok(material.suggestions.primary);
  assert.equal(material.suggestions.primary.changes[0].additionalMinutes, 41);
});

test('observations remain evidence, never inferred from accepted times', () => {
  const context = bedtimeFixture();
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  const laterNow = at('2026-11-24T23:45:00+01:00');
  const later = { ...context, input: { ...context.input, now: laterNow,
    snapshot: { ...context.input.snapshot, at: laterNow, cooldown: 8 * 3600 },
    observedHistory: { status: 'unknown', doses: [] } } };
  const unknown = step(later, accepted.state);
  assert.ok(unknown.observations.some(o =>
    o.status === 'opportunity_passed_unconfirmed'));
  const withDose = step({ ...later, input: { ...later.input,
    observedHistory: { status: 'partial', doses: [
      { at: at('2026-11-24T23:40:00+01:00'), kind: 'regular' }
    ] } } }, accepted.state);
  assert.ok(withDose.observations.some(o =>
    o.status === 'relevant_dose_observed'));
  assert.deepEqual(accepted.state.accepted, unknown.state.accepted);
});

test('shorter cooldown marks future sleep disruption removable without undo', () => {
  const context = bedtimeFixture();
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  const now = at('2026-11-24T23:05:00+01:00');
  const updated = step({ ...context, input: { ...context.input, now,
    snapshot: { ...context.input.snapshot, at: now, cooldown: 0 } } },
  accepted.state);
  assert.equal(updated.accepted.length, 1);
  assert.equal(updated.removable.length, 1);
  assert.equal(updated.removable[0].kind, 'bedtime');
});

test('expired sleep interval is removed; accepted combat time persists past war', () => {
  const context = bedtimeFixture();
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  const afterWake = at('2026-11-25T08:01:00+01:00');
  const expired = step({ ...context, input: { ...context.input,
    now: afterWake, snapshot: { ...context.input.snapshot,
      at: afterWake, cooldown: 0 } } }, accepted.state);
  assert.equal(expired.accepted.length, 0);
  assert.ok(expired.events.some(e => e.kind === 'expired'));
  assert.ok(expired.events.some(e => e.kind === 'sleep_window_closed' &&
    e.status === 'opportunity_passed_unconfirmed'));
  const readiness = fixture();
  const proposed = step(readiness);
  const authorized = step(readiness, proposed.state,
    { type: 'accept', suggestion: proposed.suggestions.primary });
  const during = at('2026-11-26T21:30:00+01:00');
  const continuing = step({ ...readiness, input: { ...readiness.input,
    now: during, snapshot: { ...readiness.input.snapshot,
      at: during, cooldown: 0 } },
    war: { ...readiness.war, source: 'Current faction war' } },
  authorized.state);
  assert.equal(continuing.effectiveConstraints.deadline,
    at('2026-11-26T22:00:00+01:00'));
  assert.equal(continuing.accepted.length, 1);
});

test('stale suggestion and changed observations cannot silently substitute values', () => {
  const context = bedtimeFixture();
  const initial = step(context);
  const old = initial.suggestions.primary;
  const changed = { ...context, input: { ...context.input,
    snapshot: { ...context.input.snapshot, cooldown: 70 * 60 } } };
  const rejected = step(changed, initial.state,
    { type: 'accept', suggestion: old });
  assert.deepEqual(rejected.reasons, ['stale_suggestion']);
  assert.equal(rejected.accepted.length, 0);
  assert.equal(rejected.suggestions.primary.changes[0].additionalMinutes, 41);
  const staleNow = context.input.now + 6 * 60000;
  const stale = step({ ...context, input: { ...context.input,
    now: staleNow } }, initial.state,
  { type: 'accept', suggestion: old });
  assert.deepEqual(stale.reasons, ['invalid_observation']);
});

test('undo preserves observed history and exposes impossible original deadline', () => {
  const context = fixture({ now: at('2026-11-25T12:00:00+01:00'),
    warAt: at('2026-11-26T19:00:00+01:00'),
    preferences: { maxReadinessDelayMinutes: 120 } });
  const initial = step(context);
  assert.equal(initial.baseline.classification, 'shorter_cooldown_only');
  assert.equal(initial.suggestions.primary.changes[0].kind, 'readiness');
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  assert.equal(accepted.baseline.classification, 'feasible_8h');
  const change = accepted.accepted[0];
  const undone = step(context, accepted.state,
    { type: 'undo', kind: change.kind, key: change.key });
  assert.equal(undone.accepted.length, 0);
  assert.equal(undone.baseline.deadline, context.input.warAt);
  assert.equal(undone.baseline.classification, 'shorter_cooldown_only');
});

test('overdose and missed opportunities recalculate from observed state', () => {
  const context = combinedFixture();
  const initial = step(context);
  const accepted = step(context, initial.state,
    { type: 'accept', suggestion: initial.suggestions.primary });
  const now = at('2026-11-25T10:00:00+01:00');
  const observed = { ...context, input: { ...context.input, now,
    snapshot: { ...context.input.snapshot, at: now, energy: 0,
      cooldown: 8 * 3600, overdoses: 1 },
    observedHistory: { status: 'unknown', doses: [] } } };
  const result = step(observed, accepted.state);
  assert.equal(result.baseline.classification, 'infeasible_6h');
  assert.ok(result.events.some(e => e.kind === 'sleep_window_closed' &&
    e.status === 'opportunity_passed_unconfirmed'));
  assert.equal(result.accepted.some(c => c.kind === 'wake'), false);
  assert.equal(result.accepted.some(c => c.kind === 'readiness'), true);
});

test('lifecycle recalculation is deterministic and does not mutate state', () => {
  const context = bedtimeFixture();
  const initial = step(context);
  const dismissed = step(context, initial.state,
    { type: 'dismiss', suggestion: initial.suggestions.primary });
  const frozenState = structuredClone(dismissed.state);
  const first = step(context, dismissed.state);
  const second = step(context, dismissed.state);
  assert.deepEqual(first, second);
  assert.deepEqual(dismissed.state, frozenState);
});
