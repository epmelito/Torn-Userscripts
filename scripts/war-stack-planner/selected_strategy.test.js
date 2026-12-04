const assert = require('node:assert/strict');
const { test } = require('node:test');
process.env.TZ = 'Europe/Prague';
const web = require('./web/war_stack_planner_web.js');
const at = text => Date.parse(text + '+01:00');
const HOUR = 3600000;
const minute = 60000;
function fixture() {
  const now = at('2026-11-25T02:43:00');
  return { now, warAt: at('2026-11-26T21:00:00'),
    settings: { targetEnergy: 1000, offsetHours: 1, sleepEnabled: true,
      requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' },
    snapshot: { at: now, energy: 50, max: 150, cooldown: 6540, xanax: 100, overdoses: 0 },
    optimizationPreferences: { maxLaterBedtimeMinutes: 60,
      maxEarlierWakeMinutes: 120, maxReadinessDelayMinutes: 120 } };
}
const options = result => [result.suggestions.primary, ...result.suggestions.others,
  result.mixedSuggestions?.primary, ...result.mixedSuggestions?.others ?? []].filter(Boolean);
const step = (input, state, action, war = { id: 42, at: input.warAt }) =>
  web.adjustmentLifecycle({ input, state, action, war });
function selectMixed(input = fixture()) {
  const first = step(input);
  const suggestion = options(first).find(o => o.assumption === 'mixed_first_stack' &&
    o.changes.length === 2 && o.changes.every(c => c.kind === 'wake'));
  assert.ok(suggestion);
  return step(input, first.state, { type: 'accept', suggestion });
}
const times = (day, clocks) => clocks.map(clock => at(`2026-11-${day}T${clock}:00`));

test('fixture A retains the selected mixed training objective and exact schedule', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const schedule = selected.baseline.recommended;
  assert.deepEqual(schedule.regular, times(25, ['07:00']));
  assert.deepEqual(schedule.stack, [...times(25, ['15:00', '22:00']), ...times(26, ['06:00', '14:00'])]);
  assert.equal(schedule.cooldownClear, at('2026-11-26T22:00:00'));
  assert.equal(selected.reference.recommended.regular.length, 0);
  assert.deepEqual(selected.removable, []);
  const view = web.adaptivePresentation(selected, input.snapshot, null, input.now, false);
  assert.match(view.action, /Training Xanax at Wed 25 Nov, 07:00/);
  assert.equal(view.schedule, schedule);
  assert.equal(view.opportunity, null);
  assert.ok(view.events.some(e => e.at === schedule.cooldownClear && /Drug cooldown clear/.test(e.title)));
  assert.ok(options(selected).every(o => o.differences.regularGain <= 0 || o.plan.recommended.regular.length > 1));
});

test('next dose risk reflects the eight-hour path rather than strategy labels', () => {
  const input = fixture();
  input.warAt = input.now + 51 * HOUR;
  input.settings.offsetHours = 0;
  const strategy = { v: 1, trainingTarget: 2, trainingDone: 0,
    assumption: 'seven', firstStackConsumed: false };
  const plan = web.selectedStrategyPlan(input, strategy);
  assert.equal(plan.scenarios.conservative.regular.length, 1);
  assert.equal(plan.recommended.regular.length, 2);
  const view = web.adaptivePresentation({ baseline: plan, strategy }, input.snapshot, null, input.now, false);
  assert.match(view.action, /^Training Xanax at/);
  assert.ok(view.events.filter(e => e.title === 'Training Xanax').length === 2);
  assert.ok(!view.warnings.some(w => w.includes('Taking this training Xanax')));
  assert.ok(view.warnings.some(w => w.startsWith('Assumes 7-hour cooldowns')));
  const shifted = { ...plan, recommended: { ...plan.recommended,
    regular: [plan.recommended.regular[0] + minute, plan.recommended.regular[1]] } };
  const shiftedView = web.adaptivePresentation({ baseline: shifted, strategy }, input.snapshot, null, input.now, false);
  assert.match(shiftedView.action, /^Training Xanax at/);
  assert.ok(!shiftedView.warnings.some(w => w.includes('Taking this training Xanax')));

  const now = plan.recommended.regular[0] + 7 * HOUR;
  const next = { ...input, now, snapshot: { ...input.snapshot, at: now, cooldown: 0 } };
  const after = { ...strategy, trainingDone: 1 };
  const nextPlan = web.selectedStrategyPlan(next, after);
  const nextView = web.adaptivePresentation({ baseline: nextPlan, strategy: after }, next.snapshot, null, now, false);
  assert.doesNotMatch(nextView.action, /If future cooldowns/);
  assert.ok(nextView.warnings.some(w => w.startsWith('Assumes ') && w.includes('Taking this training Xanax') && w.includes('Check your cooldown')));

  const stackInput = { ...input, now: input.warAt - 14 * HOUR, stackState: 'active' };
  stackInput.snapshot = { ...input.snapshot, at: stackInput.now, energy: 500, cooldown: 0 };
  const stackPlan = web.reliabilityPlan(stackInput);
  const stackView = web.adaptivePresentation({ baseline: stackPlan }, stackInput.snapshot, null, stackInput.now, false);
  assert.doesNotMatch(stackView.action, /If future cooldowns/);
  assert.ok(stackView.warnings.some(w => w.startsWith('Assumes ') && w.includes('Taking this stacking Xanax') && w.includes('Check your cooldown')));
});

test('an overdue training dose becomes risky after the conservative cutoff', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const plan = { ...selected.baseline, deadline: input.now + 40 * HOUR,
    sleepIntervals: [], currentCooldownClear: input.now - minute,
    recommended: { ...selected.baseline.recommended, regular: [input.now - minute] } };
  const atCutoff = web.adaptivePresentation({ baseline: plan, strategy: selected.strategy },
    input.snapshot, null, input.now, false);
  assert.doesNotMatch(atCutoff.action, /If the first stacking cooldown/);
  assert.ok(!atCutoff.warnings.some(w => w.includes('Taking this training Xanax')));
  const overdue = web.adaptivePresentation({ baseline: plan, strategy: selected.strategy },
    input.snapshot, null, input.now + minute, false);
  assert.doesNotMatch(overdue.action, /If the first stacking cooldown/);
  assert.ok(overdue.warnings.some(w => w.startsWith('Assumes ') && w.includes('Taking this training Xanax') && w.includes('Check your cooldown')));
  assert.equal(overdue.schedule.regular[0], input.now - minute);
});

test('selected strategy survives storage, missing war and legacy records grant no strategy', () => {
  const input = fixture();
  const selected = selectMixed(input);
  let raw;
  assert.equal(web.writeAdjustmentState((key, value) => { raw = value; }, selected.state).ok, true);
  const restored = web.readAdjustmentState(() => raw).state;
  assert.deepEqual(step(input, restored).baseline.recommended, selected.baseline.recommended);
  const unavailable = web.adjustmentLifecycle({ input, state: restored, war: null });
  assert.deepEqual(unavailable.state.strategy, restored.strategy);
  const legacy = { ...restored }; delete legacy.strategy;
  assert.equal(step(input, legacy).baseline.recommended.regular.length, 0);
  assert.equal(step(input, restored, null, { id: 43, at: input.warAt }).state.strategy, undefined);
});

test('fixture B offers a shared training action without authorizing later readiness', () => {
  const input = fixture();
  const first = step(input);
  const suggestion = options(first).find(o => o.assumption === 'seven');
  assert.deepEqual(suggestion.changes, []);
  assert.deepEqual(suggestion.plan.recommended.regular, times(25, ['08:00']));
  assert.deepEqual(suggestion.plan.recommended.stack, [...times(25, ['15:00', '22:00']), ...times(26, ['08:00', '15:00'])]);
  assert.deepEqual(suggestion.fallback.stack, [...times(25, ['16:00']), ...times(26, ['00:00', '08:00', '16:00'])]);
  assert.equal(suggestion.fallback.ready, at('2026-11-27T00:00:00'));
  const selected = step(input, first.state, { type: 'accept', suggestion });
  assert.deepEqual(selected.accepted, []);
  assert.equal(selected.baseline.deadline, at('2026-11-26T22:00:00'));
  assert.equal(selected.baseline.conditional, true);
  assert.match(web.adaptivePresentation(selected, input.snapshot, null, input.now, false).action,
    /Training Xanax at Wed 25 Nov, 08:00/);
});

test('conditional later fallback is unavailable with disabled flexibility or a hard combat time', () => {
  const input = fixture();
  input.optimizationPreferences.readinessSuggestionsEnabled = false;
  assert.equal(options(step(input)).some(o => o.assumption === 'seven'), false);
  input.optimizationPreferences.readinessSuggestionsEnabled = true;
  const first = step(input);
  const delay = options(first).find(o => o.changes.some(c => c.kind === 'readiness') && !o.assumption);
  const accepted = step(input, first.state, { type: 'accept', suggestion: delay });
  assert.equal(options(accepted).some(o => o.assumption === 'seven'), false);
  assert.equal(step(input, accepted.state).baseline.deadline, at('2026-11-27T00:00:00'));
});

test('verified training use fulfills the target once and actual cooldown can remove mixed dependency', () => {
  const input = fixture();
  let result = selectMixed(input);
  const before = at('2026-11-25T07:00:00');
  const fresh = { ...input, now: before, snapshot: { ...input.snapshot, at: before, cooldown: 0 } };
  result = step(fresh, result.state);
  fresh.now += minute;
  fresh.snapshot = { ...fresh.snapshot, at: fresh.now, xanax: 101, energy: 300, cooldown: 6 * 3600 };
  result = step(fresh, result.state);
  assert.equal(result.strategy.trainingDone, 1);
  assert.equal(result.baseline.recommended.regular.length, 0);
  assert.equal(result.baseline.recommended.firstStackCooldownHours, undefined);
  const again = step(fresh, JSON.parse(JSON.stringify(result.state)));
  assert.equal(again.strategy.trainingDone, 1);
  assert.equal(again.baseline.recommended.regular.length, 0);
});

test('logged training across a closed-browser gap reconciles only a uniquely identifiable use', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const now = at('2026-11-25T08:57:13');
  const source = { ...input, now,
    snapshot: { ...input.snapshot, at: now, xanax: 101, energy: 30, cooldown: 23417 },
    observedHistory: { status: 'partial', doses: [{ kind: 'use', at: at('2026-11-25T07:56:41') }] } };
  const result = step(source, selected.state);
  assert.equal(result.strategy.trainingDone, 1);
  assert.equal(result.baseline.recommended.regular.length, 0);
  const uncertain = step({ ...source, observedHistory: { status: 'unknown', doses: [] } }, selected.state);
  assert.equal(uncertain.strategy.trainingDone, 0);
  assert.equal(uncertain.strategy.uncertainTraining, true);
  assert.equal(uncertain.baseline.strategyFeasible, false);
  const resolved = step(source, uncertain.state, { type: 'confirm_training' });
  assert.equal(resolved.strategy.trainingDone, 1);
});

test('first-stack allowance stays consumed across reload, overdose and pre-stack recalculation', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const now = at('2026-11-25T15:01:00');
  const source = { ...input, now, stackState: 'active',
    snapshot: { ...input.snapshot, at: now, energy: 250, cooldown: 8 * 3600, xanax: 102 } };
  const active = step(source, selected.state);
  assert.equal(active.strategy.firstStackConsumed, true);
  source.snapshot.overdoses++;
  source.snapshot.energy = 0;
  source.stackState = 'pre';
  const after = step(source, JSON.parse(JSON.stringify(active.state)));
  assert.equal(after.strategy.firstStackConsumed, true);
  assert.equal(after.baseline.recommended?.firstStackCooldownHours, undefined);
  assert.equal(after.mixed, null);
});

test('switching from mixed alarms to conditional normal waking replaces sleep authorizations', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const suggestion = options(selected).find(o => o.assumption === 'seven');
  assert.ok(suggestion);
  const changed = step(input, selected.state, { type: 'accept', suggestion });
  assert.deepEqual(changed.reasons, []);
  assert.deepEqual(changed.accepted, []);
  assert.equal(changed.strategy.assumption, 'seven');
  assert.equal(changed.baseline.recommended.regular[0], at('2026-11-25T08:00:00'));
});

test('Undo one required alarm retains the other and declares the objective infeasible', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const undone = step(input, selected.state, { type: 'undo', kind: 'wake', key: '2026-11-25' });
  assert.equal(undone.accepted.length, 1);
  assert.equal(undone.accepted[0].key, '2026-11-26');
  assert.equal(undone.baseline.strategyFeasible, false);
  assert.equal(undone.strategy.trainingTarget, 1);
});

test('fixture C starts at exact cooldown clearance and avoids a mandatory unused alarm', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const now = at('2026-11-25T08:57:13');
  const source = { ...input, now,
    snapshot: { ...input.snapshot, at: now, energy: 30, cooldown: 23417, xanax: 101 },
    observedHistory: { status: 'partial', doses: [{ kind: 'use', at: at('2026-11-25T07:56:41') }] } };
  const legacy = { ...selected.state }; delete legacy.strategy;
  const result = step(source, legacy);
  const view = web.adaptivePresentation(result, source.snapshot, null, now, false);
  const clear = now + 23417 * 1000;
  assert.equal(view.schedule.stackStart, clear);
  assert.deepEqual(view.schedule.stack, [clear, clear + 7 * HOUR,
    at('2026-11-26T08:00:00'), at('2026-11-26T15:00:00')]);
  assert.equal(view.schedule.cooldownClear, at('2026-11-26T22:00:00'));
  assert.equal(result.baseline.scenarios.conservative.ready, at('2026-11-27T00:00:00'));
  assert.equal(result.adjustmentUse[0].status, 'contingency');
  assert.ok(view.supporting.some(w => /last two cooldowns must total 14 hours or less/.test(w)));
  assert.doesNotMatch(view.action, /If future cooldowns/);
  // Delaying until 18:00 puts an eight-hour eligibility at sleep start (02:00).
  assert.equal(at('2026-11-25T18:00:00') + 8 * HOUR, at('2026-11-26T02:00:00'));
  assert.ok(clear + 8 * HOUR < at('2026-11-26T02:00:00'));
});

test('reliable plans keep late starts; active conditional plans protect exact eligibility', () => {
  const input = fixture();
  const reliable = web.reliabilityPlan(input);
  assert.ok(reliable.recommended.stackStart > reliable.firstAvailable);
  const now = at('2026-11-26T08:00:13');
  const active = { ...input, now, stackState: 'active',
    snapshot: { ...input.snapshot, at: now, energy: 500, cooldown: 0 } };
  const plan = web.reliabilityPlan(active);
  assert.equal(plan.scenarios.midpoint.stackStart, now);
  assert.equal(plan.scenarios.midpoint.cooldownClear, now + 14 * HOUR);
});

test('malformed strategy extension fails closed and a single-dose stack never shortens its final mixed cooldown', () => {
  const input = fixture();
  const state = selectMixed(input).state;
  assert.equal(web.readAdjustmentState(() => JSON.stringify({ ...state,
    strategy: { ...state.strategy, trainingDone: -1 } })).reason, 'malformed_storage');
  input.settings.targetEnergy = 250;
  const plan = web.selectedStrategyPlan(input, { v: 1, trainingTarget: 0, trainingDone: 0,
    assumption: 'mixed_first_stack', firstStackConsumed: false });
  assert.equal(plan.recommended.cooldownClear - plan.recommended.stack[0], 8 * HOUR);
});

test('additional training identifies the divergence after an already scheduled 06:00 dose', () => {
  const input = fixture();
  input.effectiveConstraints = { sleepDays: {
    '2026-11-25': { wakeAt: at('2026-11-25T06:00:00') },
    '2026-11-26': { wakeAt: at('2026-11-26T06:00:00') } } };
  const result = web.evaluateAlternatives(input);
  const view = web.adaptivePresentation(result, input.snapshot, null, input.now, false);
  assert.deepEqual(view.schedule.regular, times(25, ['06:00']));
  assert.equal(view.opportunity.at, at('2026-11-25T12:00:00'));
  assert.equal(view.opportunity.shared, true);
  assert.equal(view.opportunity.committed, false);
  assert.equal(view.schedule.futureCooldownHours, 8);
});

test('actual cooldown savings absorbed by sleep do not subtract directly from readiness', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const now = at('2026-11-25T08:57:13');
  const source = { ...input, now,
    snapshot: { ...input.snapshot, at: now, energy: 30, cooldown: 23417, xanax: 101 },
    observedHistory: { status: 'partial', doses: [{ kind: 'use', at: at('2026-11-25T07:56:41') }] } };
  const legacy = { ...selected.state }; delete legacy.strategy;
  const result = step(source, legacy);
  assert.equal(result.recovery.cooldownSaved, 8 * HOUR - (now + 23417 * 1000 - at('2026-11-25T07:56:41')));
  assert.equal(result.recovery.readinessSaved, 0);
  assert.equal(result.baseline.scenarios.conservative.ready, at('2026-11-27T00:00:00'));
});

test('selected option dismissal survives refresh without altering intent or boundaries', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const suggestion = options(selected).find(o => o.assumption === 'seven');
  const dismissed = step(input, selected.state, { type: 'dismiss', suggestion });
  const refreshed = step(input, JSON.parse(JSON.stringify(dismissed.state)));
  assert.deepEqual(refreshed.accepted, selected.accepted);
  assert.equal(refreshed.strategy.assumption, 'mixed_first_stack');
  assert.equal(options(refreshed).some(o => o.assumption === 'seven'), false);
});

test('review: active stacking retains incomplete training history and offers midnight recovery', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const now = at('2026-11-25T15:30:00');
  const active = { ...input, now, stackState: 'active',
    snapshot: { ...input.snapshot, at: now, energy: 250, cooldown: 28800 } };
  const result = step(active, selected.state);
  const midnight = options(result).find(o => o.changes.some(c =>
    c.kind === 'readiness' && c.toAt === at('2026-11-27T00:00:00')));
  assert.ok(midnight, 'unfinished pre-stack training must not suppress active-stack recovery');
  // Once midnight is explicitly proposed, the reliable planner may wait
  // from 23:30 eligibility until 00:00 without losing the eight-hour fit.
  assert.deepEqual(midnight.plan.recommended.stack, times(26, ['00:00', '08:00', '16:00']));
  assert.equal(result.baseline.currentCooldownClear, at('2026-11-25T23:30:00'));
  assert.equal(midnight.plan.recommended.cooldownClear, at('2026-11-27T00:00:00'));
  assert.equal(result.strategy.trainingDone, 0);
  assert.equal(result.strategy.trainingTarget, 1);
  assert.equal(result.strategy.firstStackConsumed, true);
  assert.equal(result.baseline.deadline, at('2026-11-26T22:00:00'));
  assert.equal(result.accepted.some(c => c.kind === 'readiness'), false);
  const agreed = step(active, result.state, { type: 'accept', suggestion: midnight });
  assert.equal(agreed.baseline.deadline, at('2026-11-27T00:00:00'));
  assert.equal(agreed.strategy.trainingDone, 0);
  assert.equal(agreed.strategy.trainingTarget, 1, 'switching must retain the incomplete historical objective');
  assert.equal(agreed.strategy.firstStackConsumed, true);
});

test('review: unexpected logged use requires classification and counts exactly once after reload', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const undone = step(input, selected.state, { type: 'undo', kind: 'wake', key: '2026-11-25' });
  const before = at('2026-11-25T07:59:00');
  const source = { ...input, now: before,
    snapshot: { ...input.snapshot, at: before, energy: 50, cooldown: 0 } };
  const prior = step(source, undone.state);
  source.now = at('2026-11-25T08:01:00');
  source.snapshot = { ...source.snapshot, at: source.now, energy: 10, cooldown: 25200, xanax: 101 };
  source.observedHistory = { status: 'partial', doses: [{ kind: 'use', at: at('2026-11-25T08:00:00') }] };
  const result = step(source, prior.state);
  assert.equal(result.strategy.trainingDone, 0);
  assert.equal(result.strategy.uncertainTraining, true);
  assert.equal(result.strategy.unclassifiedUses, 1);
  let raw;
  assert.equal(web.writeAdjustmentState((key, value) => { raw = value; }, result.state).ok, true);
  const restored = step(source, web.readAdjustmentState(() => raw).state);
  assert.equal(restored.strategy.unclassifiedUses, 1);
  const confirmed = step(source, restored.state, { type: 'confirm_training' });
  assert.equal(confirmed.strategy.trainingDone, 1);
  assert.equal(confirmed.strategy.uncertainTraining, false);
  assert.equal(confirmed.baseline.recommended.regular.length, 0);
  const repeated = step(source, confirmed.state, { type: 'confirm_training' });
  assert.equal(repeated.strategy.trainingDone, 1);
});

test('early logged use with spent energy fulfills the training objective', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const before = at('2026-11-25T06:59:00');
  const source = { ...input, now: before,
    snapshot: { ...input.snapshot, at: before, cooldown: 0 } };
  const prior = step(source, selected.state);
  source.now = at('2026-11-25T07:00:30');
  source.snapshot = { ...source.snapshot, at: source.now, cooldown: 25200, xanax: 101 };
  source.observedHistory = { status: 'partial', doses: [{ kind: 'use', at: at('2026-11-25T06:59:30') }] };
  const result = step(source, prior.state);
  assert.equal(result.strategy.trainingDone, 1);
  const noLog = step({ ...source, observedHistory: { status: 'unknown', doses: [] } }, prior.state);
  assert.equal(noLog.strategy.trainingDone, 0, 'a sampling interval spanning the due time is ambiguous');
  assert.equal(noLog.strategy.uncertainTraining, true);
});

test('review: selected feasibility is false and recovery projection does not authorize a next action', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const now = at('2026-11-25T18:00:00');
  const source = { ...input, now,
    snapshot: { ...input.snapshot, at: now, energy: 0, cooldown: 0 } };
  const strategy = { ...selected.strategy, trainingDone: 1, firstStackConsumed: true };
  const plan = web.selectedStrategyPlan(source, strategy);
  assert.ok(plan.recommended, 'keep the shorter-cooldown recovery projection visible');
  assert.equal(plan.strategyFeasible, false);
  assert.equal(plan.next, null, 'a projection is not permission to replace the selected strategy');
  const view = web.adaptivePresentation({ baseline: plan, strategy }, source.snapshot, null, now, false);
  assert.ok(view.warnings.some(w => /no longer be ready on time with the planned cooldowns/.test(w)));
  assert.match(view.action, /Review/);
  const tooLate = { ...source, now: at('2026-11-26T21:00:00') };
  tooLate.snapshot = { ...source.snapshot, at: tooLate.now };
  const impossible = web.selectedStrategyPlan(tooLate, strategy);
  assert.equal(impossible.strategyFeasible, false);
  assert.equal(impossible.recommended, null);
  assert.equal(impossible.next, null);
});

test('review: a newly returned log predating the prior sample cannot be ignored', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const before = at('2026-11-25T07:00:00');
  const source = { ...input, now: before,
    snapshot: { ...input.snapshot, at: before, cooldown: 0 },
    observedHistory: { status: 'partial', doses: [] } };
  const prior = step(source, selected.state);
  source.now = before + minute;
  source.snapshot = { ...source.snapshot, at: source.now, cooldown: 25200, xanax: 101 };
  source.observedHistory.doses = [{ kind: 'use', at: before - 30000 }];
  const result = step(source, prior.state);
  assert.equal(result.strategy.trainingDone, 0);
  assert.equal(result.strategy.uncertainTraining, true);
});

test('review: old known logs do not override a wholly eligible recent observation interval', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const before = at('2026-11-25T07:00:00');
  const source = { ...input, now: before,
    snapshot: { ...input.snapshot, at: before, cooldown: 0 },
    observedHistory: { status: 'partial', doses: [{ kind: 'use', at: before - 12 * HOUR }] } };
  const prior = step(source, selected.state);
  source.now = before + minute;
  source.snapshot = { ...source.snapshot, at: source.now, cooldown: 25200, xanax: 101 };
  assert.equal(step(source, prior.state).strategy.trainingDone, 1);
});

test('review: long-gap uncertainty, overdose and regressed counters never fabricate completed training', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const before = at('2026-11-25T07:00:00');
  const source = { ...input, now: before,
    snapshot: { ...input.snapshot, at: before, cooldown: 0 } };
  const prior = step(source, selected.state);
  for (const [gap, xanax, overdoses] of [[6 * minute, 101, 0], [minute, 101, 1], [minute, 99, 0]]) {
    const current = { ...source, now: before + gap,
      snapshot: { ...source.snapshot, at: before + gap, xanax, overdoses, cooldown: 25200 } };
    const result = step(current, prior.state);
    assert.equal(result.strategy.trainingDone, 0);
    assert.equal(result.strategy.firstStackConsumed, false);
    if (gap > 5 * minute) assert.equal(result.strategy.uncertainTraining, true);
    else assert.equal(result.strategy.unclassifiedUses ?? 0, 0);
  }
});

test('early elevated energy remains pending across reload and resolves once after expenditure', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const start = at('2026-11-25T06:00:00');
  const before = { ...input, now: start, snapshot: { ...input.snapshot, at: start, cooldown: 0 } };
  const prior = step(before, selected.state);
  const doseAt = start + minute;
  const source = { ...before, now: doseAt, snapshot: { ...before.snapshot, at: doseAt, xanax: 101, energy: 300, cooldown: 25000 },
    observedHistory: { status: 'partial', doses: [{ kind: 'use', at: doseAt }] } };
  const pending = step(source, prior.state);
  assert.equal(pending.strategy.trainingDone, 0);
  assert.equal(pending.strategy.pendingEarlyDose.priorAt, start);
  const legacy = JSON.parse(JSON.stringify(pending.state));
  delete legacy.strategy.pendingEarlyDose.priorAt;
  const legacyRead = web.readAdjustmentState(() => JSON.stringify(legacy));
  assert.equal(legacyRead.reason, null);
  assert.equal(legacyRead.state.strategy.pendingEarlyDose, undefined);
  assert.equal(legacyRead.state.strategy.unclassifiedUses, 1);
  const invalid = JSON.parse(JSON.stringify(pending.state));
  invalid.strategy.pendingEarlyDose.priorAt = doseAt;
  assert.equal(web.readAdjustmentState(() => JSON.stringify(invalid)).reason, 'malformed_storage');
  let raw;
  assert.equal(web.writeAdjustmentState((key, value) => { raw = value; }, pending.state).ok, true);
  const restored = web.readAdjustmentState(() => raw);
  assert.equal(restored.reason, null);
  assert.equal(step(source, restored.state).strategy.trainingDone, 0);
  const later = { ...source, now: doseAt + minute, snapshot: { ...source.snapshot, at: doseAt + minute, energy: 100 } };
  const done = step(later, restored.state);
  assert.equal(done.strategy.trainingDone, 1);
  assert.equal(done.strategy.pendingEarlyDose, undefined);
  assert.equal(step(later, done.state).strategy.trainingDone, 1);
  const confirmed = step(source, pending.state, { type: 'confirm_training' });
  assert.equal(confirmed.strategy.pendingEarlyDose, undefined);
  assert.equal(step(later, confirmed.state).strategy.trainingDone, 1);
  const undone = step(source, pending.state, { type: 'undo', kind: 'wake', key: '2026-11-25' });
  assert.equal(undone.strategy.pendingEarlyDose, undefined);
});

test('pending early dose is invalidated by conflicting observations or stacking', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const start = at('2026-11-25T06:00:00');
  const before = { ...input, now: start, snapshot: { ...input.snapshot, at: start, cooldown: 0 } };
  const prior = step(before, selected.state);
  const doseAt = start + minute;
  const source = { ...before, now: doseAt, snapshot: { ...before.snapshot, at: doseAt, xanax: 101, energy: 300, cooldown: 25000 },
    observedHistory: { status: 'partial', doses: [{ kind: 'use', at: doseAt }] } };
  const pending = step(source, prior.state);
  const later = { ...source, now: doseAt + minute, snapshot: { ...source.snapshot, at: doseAt + minute, energy: 100 } };
  for (const change of [
    { snapshot: { ...later.snapshot, xanax: 102 } },
    { snapshot: { ...later.snapshot, overdoses: 1 } },
    { observedOverdoses: [{ at: start + 30000 }] },
    { observedOverdoses: [{ at: doseAt + 1 }] },
    { observedHistory: { doses: [{ kind: 'use', at: doseAt }, { kind: 'use', at: doseAt + 1 }] } },
    { observedHistory: { doses: [{ kind: 'stack', at: doseAt }] } },
    { stackState: 'active' },
    { now: pending.strategy.pendingEarlyDose.stackAt, snapshot: { ...later.snapshot, at: pending.strategy.pendingEarlyDose.stackAt } }
  ]) {
    const result = step({ ...later, ...change }, pending.state);
    assert.equal(result.strategy?.trainingDone ?? 0, 0);
    assert.equal(result.strategy?.pendingEarlyDose, undefined);
  }
  const missing = step({ ...source, observedHistory: { status: 'unknown', doses: [] } }, prior.state);
  assert.equal(missing.strategy.trainingDone, 0);
  assert.equal(missing.strategy.pendingEarlyDose, undefined);
});


test('keeping a strategy under changed scope clears pending evidence before reconciliation', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const start = at('2026-11-25T06:00:00');
  const before = { ...input, now: start, snapshot: { ...input.snapshot, at: start, cooldown: 0 } };
  const prior = step(before, selected.state);
  const doseAt = start + minute;
  const dose = { ...before, now: doseAt,
    snapshot: { ...before.snapshot, at: doseAt, xanax: 101, energy: 300, cooldown: 25000 },
    observedHistory: { status: 'partial', doses: [{ kind: 'use', at: doseAt }] } };
  const pending = step(dose, prior.state);
  const later = { ...dose, now: doseAt + minute,
    snapshot: { ...dose.snapshot, at: doseAt + minute, energy: 100 } };
  for (const change of [
    { settings: { ...input.settings, targetEnergy: 750 } },
    { optimizationPreferences: { ...input.optimizationPreferences, maxLaterBedtimeMinutes: 45 } }
  ]) {
    const result = step({ ...later, ...change }, pending.state,
      { type: 'resolve_review', decision: 'keep' });
    assert.ok(result.strategy, JSON.stringify(result));
    assert.equal(result.strategy.trainingDone, 0);
    assert.equal(result.strategy.unclassifiedUses, 1);
    assert.equal(result.strategy.uncertainTraining, true);
    assert.equal(result.strategy.pendingEarlyDose, undefined);
  }
});


test('recovery targets persist and close training while preserving the configured scope', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const state = { ...selected.state, strategy: { ...selected.strategy, recoveryTargetEnergy: 750 } };
  let raw;
  assert.equal(web.writeAdjustmentState((key, value) => { raw = value; }, state).ok, true);
  const restored = web.readAdjustmentState(() => raw);
  assert.equal(restored.reason, null);
  assert.equal(restored.state.strategy.recoveryTargetEnergy, 750);
  assert.equal(web.readAdjustmentState(() => JSON.stringify(selected.state)).reason, null);
  for (const value of [0, -1, 1.5, 1001, null]) {
    const invalid = { ...state, strategy: { ...state.strategy, recoveryTargetEnergy: value } };
    assert.equal(web.readAdjustmentState(() => JSON.stringify(invalid)).reason, 'malformed_storage');
  }
  assert.throws(() => web.selectedStrategyPlan({ ...input,
    settings: { ...input.settings, targetEnergy: 500 } }, state.strategy), /Invalid recovery target/);
  const result = step(input, restored.state);
  assert.equal(result.effectiveTargetEnergy, 750);
  assert.equal(result.state.scope.settingsKey, selected.state.scope.settingsKey);
  assert.equal(input.settings.targetEnergy, 1000);
  assert.equal(result.baseline.remainingStackDoses, 3);
  assert.deepEqual(result.baseline.recommended.regular, []);
  assert.deepEqual(result.reference.recommended.regular, []);
  const active = { ...input, stackState: 'active', snapshot: { ...input.snapshot, energy: 500 } };
  const activeResult = step(active, result.state);
  assert.equal(activeResult.baseline.remainingStackDoses, 1);
  const complete = { ...active, snapshot: { ...active.snapshot, energy: 750, cooldown: 3600 } };
  const pending = step(complete, activeResult.state);
  assert.equal(pending.currentReadiness.status, 'cooldown_pending');
  assert.equal(pending.baseline.remainingStackDoses, 0);
  assert.equal(pending.baseline.next, null);
  const ready = step({ ...complete, snapshot: { ...complete.snapshot, cooldown: 0 } }, pending.state);
  assert.equal(ready.currentReadiness.status, 'ready_now');
  const newWar = step({ ...input, warAt: input.warAt + HOUR }, result.state, null,
    { id: 43, at: input.warAt + HOUR });
  assert.equal(newWar.strategy, null);
  assert.equal(newWar.effectiveTargetEnergy, 1000);
});

test('settings review drops a recovery target above the new configured target', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const deadline = input.warAt + input.settings.offsetHours * HOUR;
  const state = { ...selected.state, accepted: [...selected.state.accepted, {
    kind: 'readiness', key: null, field: 'deadline', originalAt: deadline,
    fromAt: deadline, toAt: deadline + HOUR, minutesFromOriginal: 60,
    additionalMinutes: 60, acceptedAt: input.now }],
    strategy: { ...selected.strategy, recoveryTargetEnergy: 750 } };
  const changed = { ...input, settings: { ...input.settings, targetEnergy: 500 } };
  const review = step(changed, state);
  assert.equal(review.review.reason, 'normal_settings_changed');
  assert.equal(review.baseline, null);
  const kept = step(changed, state, { type: 'resolve_review', decision: 'keep' });
  assert.equal(kept.strategy.recoveryTargetEnergy, undefined);
  assert.equal(kept.strategy.recovering, true);
  assert.equal(kept.effectiveTargetEnergy, 500);
  assert.equal(kept.accepted.find(c => c.kind === 'readiness').toAt, deadline + HOUR);
  assert.deepEqual(kept.baseline.recommended.regular, []);
});


test('incompatible saved adjustments discard the recovery target before planning readiness', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const state = { ...selected.state, accepted: selected.state.accepted.map((change, i) =>
    i === 0 ? { ...change, toAt: change.originalAt - 3 * HOUR } : change),
    strategy: { ...selected.strategy, recoveryTargetEnergy: 750 } };
  const active = { ...input, stackState: 'active', snapshot: { ...input.snapshot, energy: 750, cooldown: 0 } };
  const result = step(active, state);
  assert.ok(result.events.some(e => e.reason === 'incompatible_adjustment'));
  assert.equal(result.strategy, null);
  assert.equal(result.effectiveTargetEnergy, 1000);
  assert.equal(result.currentReadiness, null);
  assert.equal(result.baseline.remainingStackDoses, 1);
  assert.equal(input.settings.targetEnergy, 1000);
});

test('infeasible reduced-stack recovery does not instruct unfinished training', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const strategy = { ...selected.strategy, recoveryTargetEnergy: 750 };
  const result = step(input, { ...selected.state, strategy });
  const unavailable = { ...result, baseline: { ...result.baseline,
    strategyFeasible: false, classification: 'infeasible_6h' } };
  const view = web.adaptivePresentation(unavailable, input.snapshot, null, input.now, false);
  assert.match(view.action, /Review your options/);
  assert.doesNotMatch(view.action, /training/i);
  assert.ok(view.warnings.some(w => /current stacking plan/.test(w)));
  assert.ok(!view.warnings.some(w => /planned training/.test(w)));
});


test('recovery selection revalidates evidence and applies an explicit six-hour target immediately', () => {
  const base = fixture();
  const input = { ...base, warAt: base.now + 24 * HOUR + minute,
    settings: { ...base.settings, offsetHours: 0, sleepEnabled: false },
    snapshot: { ...base.snapshot, energy: 0, cooldown: 0 } };
  const first = step(input);
  const option = first.recoveryCandidates.find(c => c.targetEnergy === 1000 && c.assumption === 'six');
  assert.ok(option);
  const stale = step({ ...input, snapshot: { ...input.snapshot, energy: 10 } }, first.state,
    { type: 'accept', suggestion: option });
  assert.ok(stale.reasons.includes('stale_suggestion'));
  const tampered = step(input, first.state, { type: 'accept', suggestion: { ...option, assumption: 'seven' } });
  assert.ok(tampered.reasons.includes('stale_suggestion'));
  const chosen = step({ ...input, now: input.now + 1000 }, first.state,
    { type: 'accept', suggestion: option });
  assert.equal(chosen.strategy.assumption, 'six');
  assert.equal(chosen.strategy.recoveryTargetEnergy, 1000);
  assert.equal(chosen.baseline.strategyFeasible, true);
  assert.equal(chosen.baseline.recommended.futureCooldownHours, 6);
  assert.equal(chosen.baseline.recommended.regular.length, 0);
  assert.equal(chosen.recoveryCandidates.some(c =>
    c.targetEnergy === option.targetEnergy && c.assumption === option.assumption), false);
  let raw;
  assert.equal(web.writeAdjustmentState((key, value) => { raw = value; }, chosen.state).ok, true);
  assert.equal(web.readAdjustmentState(() => raw).state.strategy.assumption, 'six');
  const reduced = first.recoveryCandidates.find(c => c.targetEnergy === 750 && c.assumption === 'eight');
  const selected = step(input, first.state, { type: 'accept', suggestion: reduced });
  assert.equal(selected.effectiveTargetEnergy, 750);
  assert.equal(selected.baseline.remainingStackDoses, 3);
  assert.equal(input.settings.targetEnergy, 1000);
});


test('retaining an active stack preserves training history and applies readiness immediately', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const now = input.warAt - 5 * HOUR;
  const current = { ...input, now, stackState: 'active', snapshot: {
    ...input.snapshot, at: now, energy: 375, cooldown: 3600 } };
  const state = { ...selected.state, strategy: { ...selected.strategy,
    uncertainTraining: true, unclassifiedUses: 1 } };
  const before = step(current, state);
  const candidate = before.recoveryCandidates.find(c => c.targetEnergy === 375 && c.remainingStackDoses === 0);
  assert.ok(candidate);
  const result = step(current, before.state, { type: 'accept', suggestion: candidate });
  assert.equal(result.effectiveTargetEnergy, 375);
  assert.equal(result.currentReadiness.status, 'cooldown_pending');
  assert.equal(result.strategy.trainingDone, state.strategy.trainingDone);
  assert.equal(result.strategy.unclassifiedUses, 1);
  assert.equal(result.strategy.uncertainTraining, true);
  assert.equal(result.baseline.remainingStackDoses, 0);
});


test('elapsed time can make a recovery choice stale without a new snapshot', () => {
  const base = fixture();
  const input = { ...base, warAt: base.now + 24 * HOUR,
    settings: { ...base.settings, offsetHours: 0, sleepEnabled: false },
    snapshot: { ...base.snapshot, energy: 0, cooldown: 0 } };
  const first = step(input);
  const offered = first.recoveryCandidates.find(c => c.targetEnergy === 1000 && c.assumption === 'six');
  assert.ok(offered);
  const later = step({ ...input, now: input.now + 1000 }, first.state,
    { type: 'accept', suggestion: offered });
  assert.ok(later.reasons.includes('stale_suggestion'));
  assert.equal(later.strategy, null);
  assert.deepEqual(input.snapshot, { ...base.snapshot, energy: 0, cooldown: 0 });
});


test('completed stack after the deadline shows readiness while preserving disruption and logged history', () => {
  const input = fixture();
  const selected = selectMixed(input);
  const now = input.warAt + 2 * HOUR;
  const current = { ...input, now, stackState: 'active',
    snapshot: { ...input.snapshot, at: now, energy: 1000, cooldown: 0 } };
  const result = step(current, selected.state);
  assert.equal(result.currentReadiness.status, 'ready_now');
  assert.equal(result.currentReadiness.historicalDeadlinePassed, true);
  assert.equal(result.baseline.strategyFeasible, false);
  const log = { kind: 'use', at: now - minute };
  const view = web.adaptivePresentation(result, current.snapshot,
    { status: 'disrupted', events: [] }, now, false, [log]);
  assert.equal(view.stage, 'READY FOR WAR');
  assert.equal(view.action, 'Ready for war');
  assert.ok(view.warnings.some(w => /Possible overdose or unexpected Xanax use/.test(w)));
  assert.ok(!view.warnings.some(w => /review your options|no longer gets you ready|not enough time/i.test(w)));
  assert.ok(view.events.some(e => e.observed && e.at === log.at && e.title === 'Xanax use logged'));
});
