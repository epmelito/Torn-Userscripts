const assert = require('node:assert/strict');
const { test } = require('node:test');
process.env.TZ = 'Europe/Prague';
const web = require('./web/war_stack_planner_web.js');
const HOUR = 3600000;
const at = value => Date.parse(value + '+01:00');
function fixture() {
  const now = at('2026-12-01T22:34:00');
  return { now, warAt: at('2026-12-04T21:00:00'),
    settings: { manualWar: '', targetEnergy: 1000, offsetHours: 0,
      sleepEnabled: true, requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00' },
    snapshot: { at: now, energy: 30, max: 150, cooldown: 353 * 60, xanax: 0, overdoses: 0 },
    optimizationPreferences: { maxLaterBedtimeMinutes: 60,
      maxEarlierWakeMinutes: 120, maxReadinessDelayMinutes: 60 } };
}
const alternatives = result => [result.primary, ...result.others,
  result.mixedSuggestions?.primary, ...result.mixedSuggestions?.others ?? []].filter(Boolean);
const proposals = result => alternatives({ ...result.suggestions,
  mixedSuggestions: result.mixedSuggestions });
const step = (input, state, action) => web.adjustmentLifecycle({ input, state, action,
  war: { id: 42, at: input.warAt } });

test('December window finds both four-training-dose trade-offs without a combination cap', () => {
  const input = fixture();
  const central = web.adaptivePlan(input);
  assert.equal(central.recommended.futureCooldownHours, 7);
  assert.equal(central.conditional, true);
  assert.equal(web.reliabilityPlan(input).recommended.futureCooldownHours, 8);
  const result = web.evaluateAlternatives(input);
  const choices = alternatives(result);
  const seven = choices.find(o => o.assumption === 'seven' &&
    o.changes.length === 1 && o.changes[0].kind === 'wake');
  assert.ok(seven);
  assert.equal(seven.changes[0].toAt, at('2026-12-04T07:00:00'));
  assert.equal(seven.plan.recommended.regular.length, 4);
  assert.equal(seven.plan.recommended.ready, input.warAt);
  assert.equal(seven.fallback.regular.length, 4);
  assert.equal(seven.fallback.ready, at('2026-12-05T00:00:00'));
  const eight = choices.find(o => !o.assumption && o.plan.recommended.regular.length === 4);
  assert.ok(eight);
  assert.equal(eight.changes.length, 4);
  assert.deepEqual(eight.changes.filter(c => c.kind === 'wake').map(c => c.toAt),
    [2, 3, 4].map(day => at(`2026-12-0${day}T06:00:00`)));
  assert.equal(eight.plan.recommended.ready, at('2026-12-04T22:00:00'));
  assert.equal(result.diagnostics.combinationLimit, null);
  assert.equal(result.diagnostics.truncated, false);
  assert.ok(result.diagnostics.evaluated <= 240);
  assert.doesNotThrow(() => JSON.stringify(result));
});

test('selecting the seven-hour opportunity preserves combat consent and exposes committed fallback', () => {
  const input = fixture();
  const offered = step(input);
  const suggestion = proposals(offered).find(o => o.assumption === 'seven' &&
    o.changes.length === 1 && o.changes[0].kind === 'wake');
  assert.ok(suggestion);
  assert.equal(offered.state.strategy, undefined);
  const selected = step(input, offered.state, { type: 'accept', suggestion });
  assert.equal(selected.strategy.trainingTarget, 4);
  assert.equal(selected.baseline.deadline, input.warAt);
  assert.equal(selected.accepted.some(c => c.kind === 'readiness'), false);
  assert.equal(selected.baseline.fallback.regular.length, 4);
  assert.ok(selected.baseline.fallback.ready > input.warAt);
  const view = web.adaptivePresentation(selected, input.snapshot, null, input.now, false);
  assert.equal(view.conditional, true);
  assert.ok(view.warnings.some(w => /Check your cooldown and plan after your next Xanax\./.test(w)));
  assert.ok(!view.warnings.some(w => /Later readiness requires approval/.test(w)));
  assert.equal(step(input, JSON.parse(JSON.stringify(selected.state))).strategy.trainingTarget, 4);
});

test('observed six/seven/eight-hour sequences adapt selected intent and active stacking', () => {
  for (const sequence of [[7], [6, 8, 7, 6], [8]]) {
    let input = fixture();
    let result = step(input);
    const suggestion = proposals(result).find(o => sequence[0] === 8
      ? !o.assumption && o.plan.recommended.regular.length === 4
      : o.assumption === 'seven' && o.changes.length === 1 && o.changes[0].kind === 'wake');
    result = step(input, result.state, { type: 'accept', suggestion });
    const deadline = result.baseline.deadline;
    let training = 0, stacking = 0;
    for (let i = 0; i < 8; i++) {
      const dose = result.baseline.next;
      assert.ok(dose, `lost selected objective for ${sequence} at dose ${i}`);
      const clear = input.snapshot.at + input.snapshot.cooldown * 1000;
      assert.ok(dose.at >= clear);
      // Observe a fresh reading at the actual action, then a verified use.
      input = { ...input, now: dose.at,
        snapshot: { ...input.snapshot, at: dose.at, cooldown: 0 } };
      result = step(input, result.state);
      if (dose.kind === 'regular') training++;
      else stacking++;
      input = { ...input, now: dose.at + 60000,
        stackState: stacking ? 'active' : 'pre',
        snapshot: { ...input.snapshot, at: dose.at + 60000,
          energy: stacking * 250, xanax: i + 1,
          cooldown: sequence[i % sequence.length] * 3600 - 60 } };
      result = step(input, result.state);
      assert.equal(result.baseline.deadline, deadline);
      assert.equal(result.strategy.trainingDone, training);
      if (stacking) assert.equal(result.baseline.recommended.regular.length, 0);
    }
    assert.equal(training, 4);
    assert.equal(stacking, 4);
    assert.ok(input.snapshot.at + input.snapshot.cooldown * 1000 <= deadline);
  }
});

test('potential combat contributes to soft daily scoring and late conditional doses preserve recovery', () => {
  const input = fixture();
  const plan = web.adaptivePlan(input);
  for (const schedule of Object.values(plan.scenarios)) {
    const daily = Object.values(schedule.daily);
    assert.equal(daily.reduce((sum, d) => sum + (d.potentialCombat ?? 0), 0),
      Number(schedule.combatOpportunity));
    assert.equal(schedule.comparison.dailyPenalty, daily.reduce((sum, d) =>
      sum + Math.abs(3 - d.projectedRegular - d.projectedStack - (d.observed ?? 0) -
        (d.potentialCombat ?? 0)), 0));
  }
  const now = at('2026-12-04T05:00:00');
  const active = web.adaptivePlan({ ...input, now, stackState: 'active',
    settings: { ...input.settings, sleepEnabled: false },
    snapshot: { ...input.snapshot, at: now, energy: 500, cooldown: 3600 } });
  assert.equal(active.recommended.regular.length, 0);
  assert.ok(active.recommended.stack.at(-1) <= at('2026-12-04T13:00:00'));
  const earlier = web.adaptivePlan({ ...input, warAt: at('2026-12-04T09:00:00') });
  assert.ok(earlier.recommended.regular.length < plan.recommended.regular.length);
  assert.ok(earlier.recommended.ready <= earlier.deadline);
  assert.equal(earlier.warAt, at('2026-12-04T09:00:00'));
});
