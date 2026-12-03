const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.TZ = 'Europe/Prague';
const web = require('./web/war_stack_planner_web.js');
const at = value => Date.parse(value);
const HOUR = 3600000;
const MINUTE = 60000;

function input(now, warAt, changes = {}) {
  return { now, warAt, settings: {
    targetEnergy: 1000, offsetHours: 0, sleepEnabled: true,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00',
    manualWar: '', ...changes.settings
  }, snapshot: { at: now, energy: 0, max: 150, cooldown: 0,
    xanax: 0, overdoses: 0, ...changes.snapshot },
  effectiveConstraints: changes.effectiveConstraints,
  optimizationPreferences: changes.optimizationPreferences };
}

test('live Prague fixture separates the eight-hour stack from a seven-hour training opportunity', () => {
  const now = at('2026-11-25T01:30:00+01:00');
  const war = at('2026-11-26T21:00:00+01:00');
  const source = input(now, war, { settings: { offsetHours: 1 },
    snapshot: { energy: 15, cooldown: 3 * 3600 + 2 * 60 },
    optimizationPreferences: { maxLaterBedtimeMinutes: 60,
      maxEarlierWakeMinutes: 120, maxReadinessDelayMinutes: 120 } });
  const result = web.evaluateAlternatives(source);
  const baseline = result.baseline;
  const seven = baseline.scenarios.midpoint;
  const view = web.adaptivePresentation(result, source.snapshot, null, now, false);
  assert.equal(baseline.classification, 'feasible_8h');
  assert.equal(baseline.recommended.regular.length, 0);
  assert.equal(baseline.recommended.stack.length, 4);
  assert.equal(baseline.recommended.cooldownClear,
    at('2026-11-26T22:00:00+01:00'));
  assert.equal(seven.regular.length, 1);
  assert.equal(seven.regular[0], at('2026-11-25T08:00:00+01:00'));
  assert.equal(seven.cooldownClear, baseline.deadline);
  const doses = [...seven.regular, ...seven.stack];
  assert.ok(doses.every((dose, index) => index === 0 ||
    dose - doses[index - 1] >= 7 * HOUR));
  assert.ok(doses.every(dose => !baseline.sleepIntervals.some(interval =>
    interval.start <= dose && dose < interval.end)));
  assert.match(view.action, /Start stacking at Wed 25 Nov, 09:59/);
  assert.deepEqual(view.opportunity && { hours: view.opportunity.hours,
    committed: view.opportunity.committed }, { hours: 7, committed: false });
  assert.equal(view.warnings.some(w => /no room for delay/i.test(w)), false);
  assert.ok([result.primary, ...result.others].some(option =>
    option?.changes.some(c => c.kind === 'wake')));
  assert.equal(result.primary.changes[0].kind, 'readiness');
});

test('an extra training dose due now remains a conditional commitment', () => {
  const now = at('2026-11-25T08:00:00+01:00');
  const source = input(now, at('2026-11-26T21:00:00+01:00'), {
    settings: { offsetHours: 1 }, snapshot: { energy: 15 } });
  const result = web.evaluateAlternatives(source);
  const view = web.adaptivePresentation(result, source.snapshot, null, now, false);
  assert.equal(result.baseline.recommended.regular.length, 0);
  assert.equal(view.opportunity.committed, true);
  assert.equal(view.opportunity.hours, 7);
  assert.match(view.action, /Start stacking/);
});

test('a saved early alarm offers a bounded five-minute dose window', () => {
  const war = at('2026-11-26T21:00:00+01:00');
  const alarm = at('2026-11-25T06:00:00+01:00');
  const sleepDays = { '2026-11-25': { wakeAt: alarm },
    '2026-11-26': { wakeAt: at('2026-11-26T06:00:00+01:00') } };
  const make = (now, cooldown = 0) => web.reliabilityPlan(input(now, war, {
    snapshot: { cooldown }, effectiveConstraints: { sleepDays } }));
  const early = make(at('2026-11-25T05:00:00+01:00'));
  assert.equal(early.firstAvailable, alarm);
  assert.ok(early.sleepIntervals.some(i => i.start === alarm + 5 * MINUTE &&
    i.end === at('2026-11-25T08:00:00+01:00')));
  for (const offset of [0, 30000, 4 * MINUTE,
    4 * MINUTE + 59000])
    assert.equal(make(alarm + offset).firstAvailable, alarm + offset);
  const before = at('2026-11-25T05:00:00+01:00');
  assert.equal(make(before, 62 * 60 + 30).firstAvailable,
    alarm + 2 * MINUTE + 30000);
  assert.equal(make(before, 64 * 60 + 30).firstAvailable,
    alarm + 4 * MINUTE + 30000);
  assert.equal(make(before, 65 * 60).firstAvailable,
    at('2026-11-25T08:00:00+01:00'));
  assert.equal(make(alarm + 5 * MINUTE).firstAvailable,
    at('2026-11-25T08:00:00+01:00'));
});

test('a late alarm-window dose does not gain extra readiness time', () => {
  const alarm = at('2026-11-25T06:00:00+01:00');
  const deadline = alarm + 8 * HOUR;
  const settings = { targetEnergy: 250 };
  const effectiveConstraints = { sleepDays: {
    '2026-11-25': { wakeAt: alarm } } };
  const atAlarm = web.reliabilityPlan(input(alarm, deadline,
    { settings, effectiveConstraints }));
  const lateInput = input(alarm + 4 * MINUTE, deadline,
    { settings, effectiveConstraints });
  const late = web.reliabilityPlan(lateInput);
  assert.equal(atAlarm.recommended.stack[0], alarm);
  assert.equal(atAlarm.recommended.cooldownClear, deadline);
  assert.equal(late.firstAvailable, alarm + 4 * MINUTE);
  assert.equal(late.scenarios.conservative.cooldownClear,
    deadline + 4 * MINUTE);
  assert.equal(late.recommended, null);
  const view = web.adaptivePresentation(web.evaluateAlternatives(lateInput),
    lateInput.snapshot, null, lateInput.now, false);
  assert.match(view.warnings.join(' '), /Assumes 7-hour cooldowns\./);
});

test('observed cooldowns can recover an eight-hour training opportunity', () => {
  const now = at('2026-11-25T08:00:00+01:00');
  const war = at('2026-11-26T22:00:00+01:00');
  const before = web.reliabilityPlan(input(now, war,
    { snapshot: { cooldown: 2 * 3600 } }));
  const after = web.reliabilityPlan(input(now, war));
  assert.ok(after.recommended.regular.length >=
    (before.recommended?.regular.length ?? 0));
  assert.equal(after.currentCooldownClear, now);
});

test('urgency comes from the latest viable first dose, not projected zero margin', () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const source = input(now, now + 32 * HOUR,
    { settings: { sleepEnabled: false } });
  const result = web.evaluateAlternatives(source);
  const view = web.adaptivePresentation(result, source.snapshot, null, now, false);
  assert.equal(result.baseline.recommended.comparison.deadlineMargin, 0);
  assert.match(view.warnings.join(' '), /next planned Xanax now/);
});

test('exact-second eligibility remains visible in a future action', () => {
  const now = at('2026-11-25T12:00:30+01:00');
  const source = input(now, now + 40 * HOUR,
    { settings: { sleepEnabled: false }, snapshot: { cooldown: 70 } });
  const result = web.evaluateAlternatives(source);
  const view = web.adaptivePresentation(result, source.snapshot, null, now, false);
  assert.equal(result.baseline.firstAvailable,
    at('2026-11-25T12:01:40+01:00'));
  assert.match(view.action, /20:00:30/);
});

test('mixed first-stack cooldown fits one training dose in an exact 39-hour window', () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const deadline = now + 39 * HOUR;
  const source = input(now, deadline,
    { settings: { sleepEnabled: false } });
  const result = web.evaluateAlternatives(source);
  const mixed = result.mixed.recommended;
  assert.equal(result.baseline.recommended.regular.length, 0);
  assert.deepEqual(mixed.regular, [now]);
  assert.deepEqual(mixed.stack, [now + 8 * HOUR, now + 15 * HOUR,
    now + 23 * HOUR, now + 31 * HOUR]);
  assert.equal(mixed.cooldownClear, deadline);
  assert.equal(mixed.firstStackCooldownHours, 7);
  const view = web.adaptivePresentation(result, source.snapshot, null, now, false);
  assert.equal(view.opportunity.firstStackHours, 7);
  assert.equal(view.opportunity.committed, true);
});

test('mixed timing alone does not create a training benefit or shorten a final cooldown', () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const source = input(now, now + 40 * HOUR,
    { settings: { sleepEnabled: false } });
  const result = web.evaluateAlternatives(source);
  assert.equal(result.baseline.recommended.regular.length, 1);
  assert.equal(result.mixed.recommended.regular.length, 1);
  assert.equal(result.mixed.recommended.cooldownClear -
    result.mixed.recommended.stack.at(-1), 8 * HOUR);
  assert.notEqual(web.adaptivePresentation(result, source.snapshot,
    null, now, false).opportunity?.firstStackHours, 7);
  const single = input(now, now + 8 * HOUR,
    { settings: { targetEnergy: 250, sleepEnabled: false } });
  assert.equal(web.mixedCooldownPlan(single), null);
  assert.equal(web.reliabilityPlan(single).recommended.cooldownClear,
    now + 8 * HOUR);
});

test('observed first cooldown consumes the mixed allowance once', () => {
  const first = at('2026-11-25T20:00:00+01:00');
  const deadline = first + 31 * HOUR;
  for (const [hours, feasible, delay] of [
    [6, true, 0], [7, true, 0], [7.5, false, 30], [8, false, 60]
  ]) {
    const now = first + hours * HOUR;
    const source = { ...input(now, deadline, {
      settings: { sleepEnabled: false }, snapshot: { energy: 250, xanax: 1 },
      optimizationPreferences: { readinessSuggestionsEnabled: true,
        maxReadinessDelayMinutes: 60 } }), stackState: 'active' };
    const result = web.evaluateAlternatives(source);
    assert.equal(result.mixed, null);
    assert.equal(!!result.baseline.recommended, feasible);
    assert.equal(result.baseline.scenarios.conservative.ready - deadline,
      delay * MINUTE);
    assert.equal(result.primary?.changes[0].additionalMinutes ?? 0, delay);
    if (feasible) assert.ok(result.baseline.recommended.stack.every(
      (dose, index, doses) => index === 0 ||
        dose - doses[index - 1] >= 8 * HOUR));
  }
});

test('sleep can absorb an actual one-hour cooldown improvement', () => {
  const first = at('2026-11-25T19:00:00+01:00');
  const war = at('2026-11-27T20:00:00+01:00');
  const plans = [7, 8].map(hours => {
    const now = first + hours * HOUR;
    return web.reliabilityPlan({ ...input(now, war,
      { snapshot: { energy: 250, xanax: 1 } }), stackState: 'active' });
  });
  assert.equal(plans[0].firstAvailable,
    at('2026-11-26T08:00:00+01:00'));
  assert.equal(plans[1].firstAvailable, plans[0].firstAvailable);
  assert.deepEqual(plans[0].recommended.stack,
    plans[1].recommended.stack);
});

test('mixed planning can make a small explicit readiness delay useful', () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const war = now + 38.5 * HOUR;
  const source = input(now, war, { settings: { sleepEnabled: false },
    optimizationPreferences: { readinessSuggestionsEnabled: true,
      maxReadinessDelayMinutes: 60 } });
  const options = web.evaluateAlternatives(source);
  assert.equal(options.baseline.recommended.regular.length, 0);
  assert.equal(options.mixed.recommended.regular.length, 0);
  assert.equal(options.primary, null);
  const mixedOption = [options.mixedSuggestions.primary, ...options.mixedSuggestions.others]
    .find(o => o.assumption === 'mixed_first_stack');
  assert.equal(mixedOption.changes[0].additionalMinutes, 30);
  assert.equal(options.mixedSuggestions.primary.plan.recommended.regular.length, 1);
  const warIdentity = { at: war, id: 42, source: 'Upcoming faction war' };
  const proposal = web.adjustmentLifecycle({ input: source, war: warIdentity });
  const accepted = web.adjustmentLifecycle({ input: source, war: warIdentity,
    state: proposal.state, action: { type: 'accept',
      suggestion: [proposal.mixedSuggestions.primary, ...proposal.mixedSuggestions.others]
        .find(o => o.assumption === 'mixed_first_stack') } });
  assert.deepEqual(accepted.reasons, []);
  assert.equal(accepted.baseline.deadline, war + 30 * MINUTE);
  assert.equal(accepted.baseline.recommended.regular.length, 1);
  const observedAt = now + 14 * HOUR;
  const afterUse = web.adjustmentLifecycle({ war: warIdentity,
    state: accepted.state, input: { ...source, now: observedAt,
      snapshot: { ...source.snapshot, at: observedAt, energy: 250,
        cooldown: 0, xanax: 2 }, stackState: 'active' } });
  assert.equal(afterUse.accepted[0].toAt, war + 30 * MINUTE);
  assert.equal(afterUse.removable.some(c => c.kind === 'readiness'), true);
});

test('disabled readiness flexibility keeps the preferred deadline hard', () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const war = now + 38.5 * HOUR;
  const source = input(now, war, { settings: { sleepEnabled: false },
    optimizationPreferences: { readinessSuggestionsEnabled: false,
      maxReadinessDelayMinutes: 60 } });
  const result = web.evaluateAlternatives(source);
  assert.equal(result.baseline.deadline, war);
  assert.equal(result.mixed.recommended.regular.length, 0);
  assert.equal(result.primary, null);
  assert.equal(result.mixedSuggestions.primary, null);
});

test('mixed actual six-, eight-, and seven-hour readings replan from each observation', () => {
  const first = at('2026-11-25T20:00:00+01:00');
  const deadline = first + 31 * HOUR;
  for (const [now, energy, expected] of [
    [first + 6 * HOUR, 250, [first + 7 * HOUR,
      first + 15 * HOUR, first + 23 * HOUR]],
    [first + 15 * HOUR, 500, [first + 15 * HOUR,
      first + 23 * HOUR]],
    [first + 22 * HOUR, 750, [first + 23 * HOUR]]
  ]) {
    const source = { ...input(now, deadline,
      { settings: { sleepEnabled: false },
        snapshot: { energy, xanax: energy / 250 } }), stackState: 'active' };
    const result = web.evaluateAlternatives(source);
    assert.equal(result.mixed, null);
    assert.deepEqual(result.baseline.recommended.stack, expected);
    assert.equal(result.baseline.recommended.cooldownClear, deadline);
  }
});


test('conditional warnings combine risks and keep actionable final cooldown timing', () => {
  const now = at('2026-11-25T17:00:00+01:00');
  const deadline = now + 28 * HOUR;
  const args = input(now, deadline, { settings: { sleepEnabled: false } });
  const result = web.evaluateAlternatives(args);
  result.recovery = { cooldownSaved: 60 * MINUTE, readinessSaved: 0 };
  const view = web.adaptivePresentation(result, args.snapshot, null, now, false,
    [], deadline + HOUR);
  assert.equal(view.warnings.filter(w => w.startsWith('Assumes')).length, 1);
  assert.match(view.warnings[0], /Assumes 7-hour cooldowns\. With 8-hour cooldowns: Fri 27 Nov, 01:00 \(4h late; 3h beyond your maximum allowed delay\)\./);
  const withinLimit = web.adaptivePresentation(result, args.snapshot, null, now, false,
    [], deadline + 5 * HOUR);
  assert.match(withinLimit.warnings[0], /With 8-hour cooldowns: Fri 27 Nov, 01:00 \(4h late\)\./);
  assert.doesNotMatch(withinLimit.warnings[0], /beyond your maximum allowed delay/);
  assert.match(view.warnings[0], /Check your cooldown and plan after your next Xanax\./);
  assert.equal((view.warnings[0].match(/Check your cooldown/g) ?? []).length, 1);
  assert.doesNotMatch(view.warnings[0], /Later readiness requires approval/);
  assert.ok(view.supporting.includes('If you take stacking Xanax #3 at Thu 07:00, your last two cooldowns must total 14 hours or less to be ready by Thu 21:00.'), view.warnings.join(' | '));
  assert.doesNotMatch(view.warnings.join(' '), /useful recovery|acknowledged assumptions|unavailable periods|saved .*minutes/i);
  result.baseline.stackState = 'active';
  const active = web.adaptivePresentation(result, args.snapshot, null, now, false);
  assert.ok(active.supporting.some(w => w.startsWith('If you take your second-to-last stacking Xanax')));
});
