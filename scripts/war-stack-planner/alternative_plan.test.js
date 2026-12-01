const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.TZ = 'Europe/Prague';
const web = require('./web/war_stack_planner_web.js');
const pda = require('./pda/war_stack_planner_pda.js');
const HOUR = 3600000;
const at = value => Date.parse(value);
const config = (changes = {}) => ({ targetEnergy: 1000, offsetHours: 0,
  sleepEnabled: true, requireFinalCooldown: true, sleepStart: '02:00',
  sleepEnd: '08:00', manualWar: '', ...changes });
const input = (now, warAt, changes = {}) => ({ now, warAt,
  settings: config(changes.settings),
  snapshot: { at: now, energy: 0, max: 150, cooldown: 0,
    xanax: 0, overdoses: 0, ...changes.snapshot },
  effectiveConstraints: changes.effectiveConstraints,
  optimizationPreferences: changes.optimizationPreferences,
  stackState: changes.stackState,
  observedHistory: changes.observedHistory });

function verifyResult(edition, source, result) {
  assert.deepEqual(result.baseline, (edition.reliabilityPlan ?? edition.adaptivePlan)(source));
  for (const option of [result.primary, ...result.others].filter(Boolean)) {
    assert.ok(option.material && option.reasons.length > 0);
    assert.deepEqual(option.plan, (edition.reliabilityPlan ?? edition.adaptivePlan)({ ...source,
      effectiveConstraints: option.effectiveConstraints }));
    const schedule = option.plan.recommended;
    assert.ok(schedule && schedule.feasible);
    const all = [...schedule.regular, ...schedule.stack];
    assert.ok(all.every((t, i) => t >= source.now &&
      (i === 0 ? t >= option.plan.currentCooldownClear
        : t - all[i - 1] >= 8 * HOUR)));
    assert.ok(all.every(t => !option.plan.sleepIntervals.some(s =>
      s.start <= t && t < s.end)));
    assert.ok(schedule.regular.every(t => t < schedule.stack[0]));
    assert.ok(schedule.projectedEnergy >= source.settings.targetEnergy);
    assert.ok(source.settings.requireFinalCooldown
      ? schedule.cooldownClear <= option.plan.deadline
      : schedule.energyReady < option.plan.deadline);
  }
}

test('40-hour exact-second boundary preserves one regular dose in both editions', () => {
  const now = at('2026-11-25T12:00:30+01:00');
  const source = input(now, now + 40 * HOUR,
    { settings: { sleepEnabled: false } });
  const expected = [
    '2026-11-25T20:00:30+01:00', '2026-11-26T04:00:30+01:00',
    '2026-11-26T12:00:30+01:00', '2026-11-26T20:00:30+01:00'
  ].map(at);
  for (const edition of [web, pda]) {
    const result = (edition.reliabilityPlan ?? edition.adaptivePlan)(source);
    assert.equal(result.classification, 'feasible_8h');
    assert.deepEqual(result.recommended.regular, [now]);
    assert.deepEqual(result.recommended.stack, expected);
    assert.equal(result.recommended.cooldownClear, now + 40 * HOUR);
  }
});

test('A: smallest useful readiness delay is 60 minutes', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const source = input(now, at('2026-11-26T21:00:00+01:00'), {
    settings: { sleepEnabled: false },
    optimizationPreferences: { sleepSuggestionsEnabled: false } });
  for (const edition of [web, pda]) {
    const result = edition.evaluateAlternatives(source);
    assert.equal(result.baseline.recommended.regular.length, 0);
    assert.deepEqual(result.primary.changes.map(c => [c.kind, c.additionalMinutes]),
      [['readiness', 60]]);
    assert.equal(result.primary.effectiveConstraints.deadline,
      at('2026-11-26T22:00:00+01:00'));
    assert.equal(result.primary.plan.recommended.regular.length, 1);
    verifyResult(edition, source, result);
  }
});

test('B: 11-minute bedtime change leaves wake-up unchanged', () => {
  const now = at('2026-11-24T23:00:00+01:00');
  const source = input(now, at('2026-11-25T21:00:00+01:00'), {
    settings: { targetEnergy: 250, sleepStart: '23:30', sleepEnd: '08:00' },
    snapshot: { cooldown: 40 * 60 },
    optimizationPreferences: { readinessSuggestionsEnabled: false,
      maxEarlierWakeMinutes: 0 } });
  for (const edition of [web, pda]) {
    const result = edition.evaluateAlternatives(source);
    assert.equal(result.baseline.recommended.regular.length, 0);
    assert.deepEqual(result.primary.changes.map(c => [c.kind, c.additionalMinutes]),
      [['bedtime', 11]]);
    assert.equal(result.primary.effectiveConstraints.sleepDays['2026-11-24'].bedtimeAt,
      at('2026-11-24T23:41:00+01:00'));
    assert.equal(result.primary.effectiveConstraints.sleepDays['2026-11-24'].wakeAt,
      undefined);
    assert.equal(result.primary.plan.recommended.regular[0],
      at('2026-11-24T23:40:00+01:00'));
    verifyResult(edition, source, result);
  }
});

test('C: 60-minute earlier wake leaves bedtime unchanged', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const source = input(now, at('2026-11-25T23:00:00+01:00'), {
    settings: { targetEnergy: 250 },
    optimizationPreferences: { readinessSuggestionsEnabled: false,
      maxLaterBedtimeMinutes: 0 } });
  for (const edition of [web, pda]) {
    const result = edition.evaluateAlternatives(source);
    assert.deepEqual(result.primary.changes.map(c => [c.kind, c.additionalMinutes]),
      [['wake', 60]]);
    assert.equal(result.primary.effectiveConstraints.sleepDays['2026-11-25'].wakeAt,
      at('2026-11-25T07:00:00+01:00'));
    assert.equal(result.primary.effectiveConstraints.sleepDays['2026-11-25'].bedtimeAt,
      undefined);
    assert.deepEqual(result.primary.plan.recommended.regular,
      [at('2026-11-25T07:00:00+01:00')]);
    assert.deepEqual(result.primary.plan.recommended.stack,
      [at('2026-11-25T15:00:00+01:00')]);
    verifyResult(edition, source, result);
  }
});

test('D: wake and readiness together unlock a regular dose', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const war = at('2026-11-25T22:00:00+01:00');
  const source = input(now, war, { settings: { targetEnergy: 250 },
    optimizationPreferences: { maxLaterBedtimeMinutes: 0,
      maxEarlierWakeMinutes: 60, maxReadinessDelayMinutes: 60 } });
  for (const edition of [web, pda]) {
    const result = edition.evaluateAlternatives(source);
    assert.deepEqual(result.primary.changes.map(c => [c.kind, c.additionalMinutes]),
      [['readiness', 60], ['wake', 60]]);
    assert.equal(result.primary.plan.recommended.regular.length, 1);
    assert.equal(result.primary.effectiveConstraints.deadline, war + HOUR);
    verifyResult(edition, source, result);
  }
  assert.equal(web.evaluateAlternatives({ ...source,
    optimizationPreferences: { ...source.optimizationPreferences,
      readinessSuggestionsEnabled: false } }).primary, null);
  assert.equal(web.evaluateAlternatives({ ...source,
    optimizationPreferences: { ...source.optimizationPreferences,
      sleepSuggestionsEnabled: false } }).primary, null);
});

test('disabled suggestions and zero limits return the unchanged baseline', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const war = at('2026-11-26T21:00:00+01:00');
  for (const preferences of [
    { sleepSuggestionsEnabled: false, readinessSuggestionsEnabled: false },
    { maxLaterBedtimeMinutes: 0, maxEarlierWakeMinutes: 0,
      maxReadinessDelayMinutes: 0 }
  ]) {
    const source = input(now, war,
      { optimizationPreferences: preferences });
    const result = web.evaluateAlternatives(source);
    assert.equal(result.primary, null);
    assert.deepEqual(result.others, []);
    verifyResult(web, source, result);
  }
});

test('enabled flexibility does not suggest a deadline for a mere later stack', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const source = input(now, at('2026-11-26T21:00:00+01:00'), {
    settings: { sleepEnabled: false },
    optimizationPreferences: { maxReadinessDelayMinutes: 30 } });
  const result = web.evaluateAlternatives(source);
  assert.equal(result.primary, null);
  assert.deepEqual(result.others, []);
  assert.equal(result.diagnostics.coverage, 'bounded');
  verifyResult(web, source, result);
});

test('disabled sleep restrictions produce no sleep changes', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const source = input(now, at('2026-11-26T21:00:00+01:00'), {
    settings: { sleepEnabled: false } });
  const result = web.evaluateAlternatives(source);
  assert.ok([result.primary, ...result.others].filter(Boolean)
    .every(option => option.changes.every(c => c.kind === 'readiness')));
  verifyResult(web, source, result);
});

test('accepted partial changes cannot accumulate beyond original limits', () => {
  const now = at('2026-11-24T23:00:00+01:00');
  const war = at('2026-11-25T21:00:00+01:00');
  const source = input(now, war, { settings: {
    targetEnergy: 250, sleepStart: '23:30', sleepEnd: '08:00' },
    snapshot: { cooldown: 40 * 60 },
    effectiveConstraints: { sleepDays: { '2026-11-24': {
      bedtimeAt: at('2026-11-24T23:35:00+01:00') } } },
    optimizationPreferences: { readinessSuggestionsEnabled: false,
      maxEarlierWakeMinutes: 0, maxLaterBedtimeMinutes: 15 } });
  const frozen = structuredClone(source);
  const result = web.evaluateAlternatives(source);
  assert.equal(result.primary.changes[0].additionalMinutes, 6);
  assert.equal(result.primary.changes[0].minutesFromOriginal, 11);
  assert.ok(result.primary.changes[0].toAt <= at('2026-11-24T23:45:00+01:00'));
  assert.deepEqual(source, frozen);
  verifyResult(web, source, result);
});

test('actual shorter cooldown removes an unnecessary bedtime suggestion', () => {
  const now = at('2026-11-24T23:00:00+01:00');
  const war = at('2026-11-25T21:00:00+01:00');
  const base = { settings: { targetEnergy: 250,
    sleepStart: '23:30', sleepEnd: '08:00' },
    optimizationPreferences: { readinessSuggestionsEnabled: false,
      maxEarlierWakeMinutes: 0 } };
  const cooling = web.evaluateAlternatives(input(now, war,
    { ...base, snapshot: { cooldown: 40 * 60 } }));
  const clear = web.evaluateAlternatives(input(now, war, base));
  assert.equal(cooling.primary.changes[0].kind, 'bedtime');
  assert.equal(clear.baseline.recommended.regular.length, 1);
  assert.equal(clear.primary, null);
});

test('missed dose recalculates from the later observed snapshot', () => {
  const war = at('2026-11-26T21:00:00+01:00');
  const now = at('2026-11-25T14:00:00+01:00');
  const source = input(now, war, { settings: { sleepEnabled: false },
    snapshot: { cooldown: 8 * 3600 },
    optimizationPreferences: { sleepSuggestionsEnabled: false } });
  const result = web.evaluateAlternatives(source);
  assert.ok([result.baseline, ...[result.primary, ...result.others]
    .filter(Boolean).map(option => option.plan)].every(plan =>
    !plan.recommended || [...plan.recommended.regular,
      ...plan.recommended.stack].every(t => t >= now + 8 * HOUR)));
  verifyResult(web, source, result);
});

test('Web retains a refined bedtime alongside a larger window-wide training gain', () => {
  const now = at('2026-11-24T23:00:00+01:00');
  const warAt = at('2026-11-27T13:00:00+01:00');
  const source = input(now, warAt, { settings: { targetEnergy: 500,
    sleepStart: '23:30', sleepEnd: '08:00' },
    snapshot: { cooldown: 40 * 60 } });
  const result = web.evaluateAlternatives(source);
  assert.equal(result.primary.differences.regularGain, 3);
  assert.ok(result.others.some(o => o.changes.some(c => c.kind === 'bedtime' &&
    c.key === '2026-11-24' && c.additionalMinutes === 11)));
  assert.ok([result.primary, ...result.others].every(option =>
    !option.changes.some(c => c.kind === 'readiness') ||
      option.plan.recommended.regular.length >
        Math.max(...result.others.filter(o => !o.changes.some(c => c.kind === 'readiness'))
          .map(o => o.plan.recommended.regular.length))));
  const sleepDays = { '2026-11-24': {
    bedtimeAt: at('2026-11-24T23:41:00+01:00') },
    '2026-11-25': { wakeAt: at('2026-11-26T07:00:00+01:00') } };
  const smaller = web.reliabilityPlan({ ...source,
    effectiveConstraints: { sleepDays } });
  const larger = web.reliabilityPlan({ ...source,
    effectiveConstraints: { sleepDays: { ...sleepDays,
      '2026-11-24': { bedtimeAt: at('2026-11-24T23:45:00+01:00') } } } });
  assert.deepEqual(smaller.recommended.regular, larger.recommended.regular);
  assert.deepEqual(smaller.recommended.stack, larger.recommended.stack);
  verifyResult(web, source, result);
});

test('Web completed stacks distinguish current readiness from past deadline', () => {
  const warAt = at('2026-11-26T21:00:00+01:00');
  const now = at('2026-11-26T21:10:00+01:00');
  for (const targetEnergy of [250, 1000]) {
    const source = input(now, warAt, { settings: {
      targetEnergy, sleepEnabled: false }, stackState: 'active',
      snapshot: { energy: 1000 } });
    const result = web.evaluateAlternatives(source);
    assert.equal(result.primary, null);
    assert.equal(result.currentReadiness.status, 'ready_now');
    assert.equal(result.currentReadiness.historicalDeadlinePassed, true);
    assert.equal(result.baseline.deadline, warAt);
    const cooling = web.evaluateAlternatives({ ...source,
      snapshot: { ...source.snapshot, cooldown: 3600 } });
    assert.equal(cooling.primary, null);
    assert.equal(cooling.currentReadiness.status, 'cooldown_pending');
  }
});

test('Web keeps a sleep-preserving option among several sleep trade-offs', () => {
  const now = at('2026-11-23T22:00:00+01:00');
  const source = input(now, now + 48 * HOUR, { settings: {
    targetEnergy: 250, sleepStart: '23:00', sleepEnd: '08:00' } });
  const result = web.evaluateAlternatives(source);
  const options = [result.primary, ...result.others].filter(Boolean);
  assert.ok(options.some(option => option.changes.every(c =>
    c.kind === 'readiness')));
  assert.ok(options.some(option => option.changes.some(c =>
    c.kind === 'bedtime' || c.kind === 'wake')));
  assert.ok(options.length <= 4);
  verifyResult(web, source, result);
});

test('sleep and readiness trade-offs remain distinct', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const source = input(now, at('2026-11-25T23:00:00+01:00'), {
    settings: { targetEnergy: 250 }, optimizationPreferences: {
      maxLaterBedtimeMinutes: 0, maxEarlierWakeMinutes: 60,
      maxReadinessDelayMinutes: 60 } });
  const result = web.evaluateAlternatives(source);
  const kinds = [result.primary, ...result.others].filter(Boolean)
    .map(option => option.changes.map(c => c.kind).join(','));
  assert.ok(kinds.includes('wake'));
  assert.ok(kinds.includes('readiness'));
  assert.ok(!kinds.includes('readiness,wake'));
  verifyResult(web, source, result);
});

test('bedtime and wake suggestions can cross midnight independently', () => {
  const bedNow = at('2026-11-24T23:00:00+01:00');
  const bed = web.evaluateAlternatives(input(bedNow,
    at('2026-11-25T21:00:00+01:00'), {
      settings: { targetEnergy: 250, sleepStart: '23:30', sleepEnd: '08:00' },
      snapshot: { cooldown: 70 * 60 },
      optimizationPreferences: { maxLaterBedtimeMinutes: 90,
        maxEarlierWakeMinutes: 0, readinessSuggestionsEnabled: false } }));
  assert.equal(bed.primary.changes[0].additionalMinutes, 41);
  assert.equal(bed.primary.changes[0].toAt,
    at('2026-11-25T00:11:00+01:00'));
  assert.equal(bed.primary.effectiveConstraints.sleepDays['2026-11-24'].wakeAt,
    undefined);
  const wakeNow = at('2026-11-24T23:45:00+01:00');
  const wake = web.evaluateAlternatives(input(wakeNow,
    at('2026-11-25T17:00:00+01:00'), {
      settings: { targetEnergy: 250, sleepStart: '23:30', sleepEnd: '08:00' },
      snapshot: { cooldown: 3600 },
      optimizationPreferences: { maxLaterBedtimeMinutes: 0,
        maxEarlierWakeMinutes: 480, readinessSuggestionsEnabled: false } }));
  assert.equal(wake.primary.changes[0].kind, 'wake');
  assert.equal(wake.primary.changes[0].toAt,
    at('2026-11-25T01:00:00+01:00'));
  assert.equal(wake.primary.effectiveConstraints.sleepDays['2026-11-24'].bedtimeAt,
    undefined);
  verifyResult(web, input(bedNow, at('2026-11-25T21:00:00+01:00'), {
    settings: { targetEnergy: 250, sleepStart: '23:30', sleepEnd: '08:00' },
    snapshot: { cooldown: 70 * 60 },
    optimizationPreferences: { maxLaterBedtimeMinutes: 90,
      maxEarlierWakeMinutes: 0, readinessSuggestionsEnabled: false } }), bed);
});

test('a two-night combination can be retained without single-night benefit', () => {
  const now = at('2026-11-23T00:00:00+01:00');
  const source = input(now, now + 36 * HOUR, {
    settings: { targetEnergy: 250, sleepStart: '23:00', sleepEnd: '08:00' },
    optimizationPreferences: { readinessSuggestionsEnabled: false,
      maxLaterBedtimeMinutes: 60, maxEarlierWakeMinutes: 60 } });
  const result = web.evaluateAlternatives(source);
  const options = [result.primary, ...result.others].filter(Boolean);
  const combined = options.find(option => new Set(option.changes
    .map(c => c.key)).size >= 2);
  assert.ok(combined);
  for (const change of combined.changes) {
    const single = web.reliabilityPlan({ ...source, effectiveConstraints: {
      sleepDays: { [change.key]: { [change.field]: change.toAt } }
    } });
    assert.equal(single.recommended?.regular.length ?? 0,
      result.baseline.recommended?.regular.length ?? 0);
  }
  verifyResult(web, source, result);
});

test('eight-hour feasibility can be restored from shorter-only or impossible', () => {
  const settings = { targetEnergy: 250 };
  const preferences = { maxLaterBedtimeMinutes: 0,
    readinessSuggestionsEnabled: false };
  for (const [nowText, warText, maxEarlierWakeMinutes, classification] of [
    ['2026-11-25T06:00:00+01:00', '2026-11-25T15:00:00+01:00',
      60, 'shorter_cooldown_only'],
    ['2026-11-25T04:00:00+01:00', '2026-11-25T13:00:00+01:00',
      180, 'infeasible_6h']
  ]) {
    const source = input(at(nowText), at(warText), { settings,
      optimizationPreferences: { ...preferences, maxEarlierWakeMinutes } });
    for (const edition of [web, pda]) {
      const result = edition.evaluateAlternatives(source);
      assert.equal(result.baseline.classification, classification);
      assert.ok(result.primary);
      assert.ok(result.primary.reasons.includes('eight_hour_feasibility_restored'));
      assert.equal(result.primary.plan.classification, 'feasible_8h');
      verifyResult(edition, source, result);
    }
  }
});

test('accepted readiness and signed offsets retain original flexibility limits', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const war = at('2026-11-26T21:00:00+01:00');
  for (const offsetHours of [-1, 1]) {
    const original = war + offsetHours * HOUR;
    const source = input(now, war, {
      settings: { sleepEnabled: false, offsetHours },
      effectiveConstraints: { deadline: original + 30 * 60000 },
      optimizationPreferences: { sleepSuggestionsEnabled: false,
        maxReadinessDelayMinutes: 120 } });
    const result = web.evaluateAlternatives(source);
    assert.equal(result.baseline.deadline, original + 30 * 60000);
    for (const option of [result.primary, ...result.others].filter(Boolean)) {
      assert.ok(option.effectiveConstraints.deadline <= original + 120 * 60000);
      assert.ok(option.effectiveConstraints.deadline > result.baseline.deadline);
    }
    verifyResult(web, source, result);
  }
});

test('DST cases, completed stack, and incomplete history stay safe', () => {
  for (const [nowText, warText] of [
    ['2026-03-28T12:00:00+01:00', '2026-03-31T21:00:00+02:00'],
    ['2026-10-24T12:00:00+02:00', '2026-10-27T21:00:00+01:00']
  ]) {
    const source = input(at(nowText), at(warText), { settings: {
      sleepStart: '02:30', sleepEnd: '03:30' } });
    const result = web.evaluateAlternatives(source);
    verifyResult(web, source, result);
  }
  const now = at('2026-11-25T12:00:00+01:00');
  const complete = web.evaluateAlternatives(input(now, now + 2 * 24 * HOUR, {
    stackState: 'active', snapshot: { energy: 1000 },
    observedHistory: { status: 'partial', doses: [] } }));
  assert.equal(complete.baseline.observedHistoryStatus, 'partial');
  assert.equal(complete.primary, null);
  const overdose = web.evaluateAlternatives(input(now, now + 2 * 24 * HOUR, {
    stackState: 'active', snapshot: { energy: 0, cooldown: 8 * 3600,
      overdoses: 1 } }));
  assert.ok([overdose.primary, ...overdose.others].filter(Boolean)
    .every(option => option.plan.recommended.regular.length === 0));
});

test('long horizon considers all nights and keeps bounded evaluations', () => {
  const now = at('2026-11-24T12:00:00+01:00');
  const result = web.evaluateAlternatives(input(now, now + 21 * 24 * HOUR));
  assert.equal(result.diagnostics.coverage, 'limited');
  assert.equal(result.diagnostics.nightSelectionTruncated, false);
  assert.ok(result.diagnostics.relevantNights >= 21);
  assert.ok(result.diagnostics.evaluated <= result.diagnostics.maxEvaluations);
  assert.ok(result.others.length <= 3);
});

test('candidate search stays bounded with wide adjustment limits', () => {
  const now = at('2026-11-24T12:00:00+01:00');
  const result = web.evaluateAlternatives(input(now, now + 4 * 24 * HOUR, {
    optimizationPreferences: { maxLaterBedtimeMinutes: 600,
      maxEarlierWakeMinutes: 600, maxReadinessDelayMinutes: 600 } }));
  assert.ok(result.diagnostics.evaluated <= result.diagnostics.maxEvaluations);
  assert.equal(result.diagnostics.coverage,
    result.diagnostics.truncated ? 'limited' : 'bounded');
});

test('active stack, elapsed bedtime, and unsupported horizon remain bounded', () => {
  const now = at('2026-11-25T23:45:00+01:00');
  const war = at('2026-11-28T21:00:00+01:00');
  const active = web.evaluateAlternatives(input(now, war, {
    stackState: 'active', snapshot: { energy: 500, cooldown: 3600 } }));
  assert.ok([active.primary, ...active.others].filter(Boolean)
    .every(option => option.plan.recommended.regular.length === 0));
  const elapsed = web.evaluateAlternatives(input(now, war, {
    settings: { sleepStart: '23:30', sleepEnd: '08:00' },
    optimizationPreferences: { readinessSuggestionsEnabled: false,
      maxEarlierWakeMinutes: 0 } }));
  assert.ok([elapsed.primary, ...elapsed.others].filter(Boolean)
    .every(option => option.changes.every(c => c.key !== '2026-11-25')));
  const far = web.evaluateAlternatives(input(now, now + 22 * 24 * HOUR));
  assert.equal(far.diagnostics.coverage, 'outside_horizon');
  assert.equal(far.primary, null);
  assert.equal(far.diagnostics.evaluated, 0);
});

test('Web and frozen PDA alternatives remain deterministic independently', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const source = input(now, at('2026-11-25T22:00:00+01:00'), {
    settings: { targetEnergy: 250 }, optimizationPreferences: {
      maxLaterBedtimeMinutes: 0, maxEarlierWakeMinutes: 60,
      maxReadinessDelayMinutes: 60 } });
  const first = web.evaluateAlternatives(source);
  assert.deepEqual(first, web.evaluateAlternatives(source));
  // Stage 3 changes Web ranking and lifecycle only; PDA retains Stage 2.
  const frozenPda = pda.evaluateAlternatives(source);
  assert.deepEqual(frozenPda, pda.evaluateAlternatives(source));
  verifyResult(web, source, first);
  verifyResult(pda, source, frozenPda);
});
