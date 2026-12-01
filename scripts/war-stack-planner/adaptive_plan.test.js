const assert = require('node:assert/strict');
const { test } = require('node:test');
const { performance } = require('node:perf_hooks');

process.env.TZ = 'Europe/Prague';
const web = require('./web/war_stack_planner_web.js');
const pda = require('./pda/war_stack_planner_pda.js');
const HOUR = 3600000;
const at = value => Date.parse(value);
const settings = (changes = {}) => ({ targetEnergy: 1000, offsetHours: 0,
  sleepEnabled: true, requireFinalCooldown: true, sleepStart: '02:00',
  sleepEnd: '08:00', manualWar: '', ...changes });
const snapshot = (now, changes = {}) => ({ at: now, energy: 0, max: 150,
  cooldown: 0, xanax: 0, overdoses: 0, ...changes });
const plan = (edition, now, warAt, changes = {}) => (edition.reliabilityPlan ?? edition.adaptivePlan)({
  now, warAt, snapshot: snapshot(now, changes.snapshot),
  settings: settings(changes.settings), stackState: changes.stackState,
  observedDoses: changes.observedDoses,
  observedHistory: changes.observedHistory,
  effectiveConstraints: changes.effectiveConstraints
});

function verifyRecommendation(result, target, finalRequired) {
  const schedule = result.recommended;
  assert.ok(schedule, 'expected an eight-hour feasible recommendation');
  const all = [...schedule.regular, ...schedule.stack];
  assert.ok(all.every((t, i) => t >= result.now &&
    (i === 0 ? t >= result.currentCooldownClear : t - all[i - 1] >= 8 * HOUR)));
  assert.ok(all.every(t => !result.sleepIntervals.some(s => s.start <= t && t < s.end)));
  assert.ok(schedule.regular.every(t => t < schedule.stack[0]));
  assert.ok(schedule.projectedEnergy >= target);
  assert.ok(finalRequired ? schedule.cooldownClear <= result.deadline
    : schedule.energyReady < result.deadline);
}

test('reported 0.4.1 Prague case has no remaining regular dose', () => {
  const now = at('2026-11-24T22:58:00+01:00');
  const war = at('2026-11-26T21:00:00+01:00');
  for (const edition of [web, pda]) {
    const result = plan(edition, now, war, { snapshot: {
      energy: 150, cooldown: 5 * 3600 + 33 * 60 } });
    assert.equal(result.firstAvailable, at('2026-11-25T08:00:00+01:00'));
    assert.equal(result.classification, 'feasible_8h');
    assert.deepEqual(result.recommended.regular, []);
    assert.equal(result.recommended.lastRegular, null);
    // Backward calculation keeps the final dose at 13:00 after the sleep gap.
    assert.deepEqual(result.recommended.stack, [
      '2026-11-25T09:59:00+01:00', '2026-11-25T17:59:00+01:00',
      '2026-11-26T01:59:00+01:00', '2026-11-26T13:00:00+01:00'
    ].map(at));
    assert.equal(result.recommended.energyReady, at('2026-11-26T13:00:00+01:00'));
    assert.equal(result.recommended.cooldownClear, at('2026-11-26T21:00:00+01:00'));
    assert.equal(result.preparation, 'zero_energy_required_before_stack');
    assert.equal(result.next.kind, 'stack');
    verifyRecommendation(result, 1000, true);
  }
});

test('later intended combat start retains a regular dose under eight-hour cooldowns', () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const war = at('2026-11-26T21:00:00+01:00');
  for (const edition of [web, pda]) {
    const result = plan(edition, now, war, { settings: {
      offsetHours: 2, sleepEnabled: false } });
    assert.equal(result.intendedCombatStart, at('2026-11-26T23:00:00+01:00'));
    assert.deepEqual(result.recommended.regular, [now]);
    assert.deepEqual(result.recommended.stack, [
      '2026-11-25T15:00:00+01:00', '2026-11-25T23:00:00+01:00',
      '2026-11-26T07:00:00+01:00', '2026-11-26T15:00:00+01:00'
    ].map(at));
    assert.equal(result.recommended.cooldownClear, result.deadline);
    verifyRecommendation(result, 1000, true);
  }
});

test('explicit dated sleep boundaries cross midnight without moving the wake', () => {
  const now = at('2026-11-24T23:00:00+01:00');
  const war = at('2026-11-28T21:00:00+01:00');
  for (const edition of [web, pda]) {
    const result = plan(edition, now, war, {
      snapshot: { cooldown: 90 * 60 },
      settings: { sleepStart: '23:30', sleepEnd: '08:00' },
      effectiveConstraints: { sleepDays: { '2026-11-24': {
        bedtimeAt: at('2026-11-25T00:15:00+01:00') } } } });
    assert.equal(result.firstAvailable, at('2026-11-25T08:00:00+01:00'));
    assert.ok(result.sleepIntervals.some(s =>
      s.start === at('2026-11-25T00:15:00+01:00') &&
      s.end === at('2026-11-25T08:00:00+01:00')));
    verifyRecommendation(result, 1000, true);
  }
});

test('earlier wake, adjacent adjusted nights, and same-day sleep stay independent', () => {
  const war = at('2026-11-28T21:00:00+01:00');
  for (const edition of [web, pda]) {
    const now = at('2026-11-24T23:00:00+01:00');
    const earlierWake = plan(edition, now, war, {
      snapshot: { cooldown: 90 * 60 },
      settings: { sleepStart: '23:30', sleepEnd: '08:00' },
      effectiveConstraints: { sleepDays: { '2026-11-24': {
        wakeAt: at('2026-11-25T00:20:00+01:00') } } } });
    assert.equal(earlierWake.firstAvailable, at(edition === web
      ? '2026-11-25T08:00:00+01:00' : '2026-11-25T00:30:00+01:00'));
    assert.ok(earlierWake.sleepIntervals.some(s =>
      s.start === at('2026-11-24T23:30:00+01:00') &&
      s.end === at('2026-11-25T00:20:00+01:00')));
    const adjacent = plan(edition, at('2026-11-25T21:00:00+01:00'), war, {
      snapshot: { cooldown: 90 * 60 },
      settings: { sleepStart: '23:30', sleepEnd: '08:00' },
      effectiveConstraints: { sleepDays: {
        '2026-11-24': { bedtimeAt: at('2026-11-25T00:15:00+01:00') },
        '2026-11-25': { bedtimeAt: at('2026-11-25T22:00:00+01:00'),
          wakeAt: at('2026-11-26T06:00:00+01:00') }
      } } });
    assert.equal(adjacent.firstAvailable, at('2026-11-26T06:00:00+01:00'));
    const sameDay = plan(edition, at('2026-11-25T01:00:00+01:00'), war, {
      snapshot: { cooldown: 2 * 3600 },
      settings: { sleepStart: '02:00', sleepEnd: '08:00' } });
    assert.equal(sameDay.firstAvailable, at('2026-11-25T08:00:00+01:00'));
    const equal = plan(edition, now, war, { snapshot: { cooldown: 90 * 60 },
      settings: { sleepStart: '08:00', sleepEnd: '08:00' } });
    assert.equal(equal.firstAvailable, at('2026-11-25T00:30:00+01:00'));
    assert.deepEqual(equal.sleepIntervals, []);
  }
});

test('current seconds stay eligible; optional final deadline remains strict', () => {
  const now = at('2026-11-25T12:00:30+01:00');
  const war = at('2026-11-26T12:00:00+01:00');
  for (const edition of [web, pda]) {
    const current = plan(edition, now, war + 24 * HOUR,
      { settings: { sleepEnabled: false } });
    assert.equal(current.firstAvailable, now);
    assert.equal(current.recommended.regular[0], now);
    const exact = plan(edition, at('2026-11-25T12:00:00+01:00'), war,
      { settings: { sleepEnabled: false, requireFinalCooldown: false } });
    assert.equal(exact.scenarios.conservative.feasible, false);
    assert.equal(exact.recommended, null);
    assert.equal(exact.scenarios.conservative.energyReady, war);
  }
});

test('exact-second cooldown chains remain feasible in both editions', () => {
  const now = at('2026-11-25T12:00:30+01:00');
  const deadline = at('2026-11-26T20:00:30+01:00');
  const expected = [
    '2026-11-25T12:00:30+01:00', '2026-11-25T20:00:30+01:00',
    '2026-11-26T04:00:30+01:00', '2026-11-26T12:00:30+01:00'
  ].map(at);
  for (const edition of [web, pda]) {
    for (const [start, cooldown] of [[now, 0], [now - 30000, 30]]) {
      const result = plan(edition, start, deadline, { snapshot: { cooldown },
        settings: { sleepEnabled: false } });
      assert.equal(result.firstAvailable, now);
      assert.equal(result.classification, 'feasible_8h');
      assert.deepEqual(result.recommended.stack, expected);
      assert.equal(result.recommended.cooldownClear, deadline);
      verifyRecommendation(result, 1000, true);
    }
  }
});

test('normal spring and autumn DST boundaries remain deterministic', () => {
  const settingsChange = { sleepStart: '02:30', sleepEnd: '03:30' };
  const springNow = at('2026-03-28T12:00:00+01:00');
  const springWar = at('2026-03-31T21:00:00+02:00');
  const autumnNow = at('2026-10-24T12:00:00+02:00');
  const autumnWar = at('2026-10-27T21:00:00+01:00');
  for (const edition of [web, pda]) {
    const spring = plan(edition, springNow, springWar,
      { settings: settingsChange });
    assert.equal(spring.classification, 'feasible_8h');
    assert.equal(spring.sleepIntervals.some(s =>
      s.start === at('2026-03-29T03:30:00+02:00')), false);
    assert.ok(spring.sleepIntervals.some(s =>
      s.start === at('2026-03-30T02:30:00+02:00') &&
      s.end === at('2026-03-30T03:30:00+02:00')));
    verifyRecommendation(spring, 1000, true);
    const autumn = plan(edition, autumnNow, autumnWar,
      { settings: settingsChange });
    assert.equal(autumn.classification, 'feasible_8h');
    assert.ok(autumn.sleepIntervals.some(s =>
      s.start === at('2026-10-25T02:30:00+02:00') &&
      s.end === at('2026-10-25T03:30:00+01:00')));
    verifyRecommendation(autumn, 1000, true);
    assert.throws(() => plan(edition, springNow, springWar, {
      settings: settingsChange, effectiveConstraints: { sleepDays: {
        '2026-03-29': {
          bedtimeAt: at('2026-03-29T04:00:00+02:00'),
          wakeAt: at('2026-03-29T03:30:00+02:00') }
      } } }), /Sleep wake must follow bedtime/);
  }
});

test('current cooldown and exact sleep boundaries control first eligibility', () => {
  const now = at('2026-11-24T22:00:00+01:00');
  const war = now + 4 * 24 * HOUR;
  for (const [seconds, expected] of [
    [0, '2026-11-24T22:00:00+01:00'],
    [3 * 3600, '2026-11-25T01:00:00+01:00'],
    [4 * 3600, '2026-11-25T08:00:00+01:00'],
    [10 * 3600, '2026-11-25T08:00:00+01:00'],
    [11 * 3600, '2026-11-25T09:00:00+01:00']
  ]) {
    const result = plan(web, now, war, { snapshot: { cooldown: seconds } });
    assert.equal(result.firstAvailable, at(expected));
    assert.ok(result.recommended.regular.every(t => t >= now + seconds * 1000));
  }
  const unrestricted = plan(web, now, war, { snapshot: { cooldown: 4 * 3600 },
    settings: { sleepEnabled: false } });
  assert.equal(unrestricted.firstAvailable, at('2026-11-25T02:00:00+01:00'));
});

test('multi-day scenarios respect targets, offsets, cooldown, and capacity', () => {
  const now = at('2026-11-24T12:00:00+01:00');
  for (const days of [1, 2, 3, 4]) {
    for (const targetEnergy of [250, 750, 1000]) {
      for (const requireFinalCooldown of [true, false]) {
        const war = now + days * 24 * HOUR;
        const result = plan(web, now, war, { settings: {
          targetEnergy, requireFinalCooldown, offsetHours: -2 } });
        assert.equal(result.deadline, war - 2 * HOUR);
        if (days >= 2) verifyRecommendation(result, targetEnergy, requireFinalCooldown);
        if (result.recommended) {
          verifyRecommendation(result, targetEnergy, requireFinalCooldown);
          const doses = result.recommended.stack;
          assert.equal(doses.length, Math.ceil(targetEnergy / 250));
          assert.ok(result.recommended.energyReady < result.deadline);
          if (requireFinalCooldown) {
            assert.ok(result.recommended.cooldownClear <= result.deadline);
          }
          assert.ok(doses.every((t, i) => i === 0 || t - doses[i - 1] >= 8 * HOUR));
          assert.ok(result.recommended.regular.every(t => t < doses[0]));
        }
      }
    }
  }
});

test('scenario classification and rolling observations replace projections', () => {
  const now = at('2026-11-24T12:00:00+01:00');
  const cfg = { sleepEnabled: false };
  const feasible = plan(web, now, now + 40 * HOUR, { settings: cfg });
  const shorter = plan(web, now, now + 31 * HOUR, { settings: cfg });
  const impossible = plan(web, now, now + 20 * HOUR, { settings: cfg });
  assert.equal(feasible.classification, 'feasible_8h');
  assert.equal(shorter.classification, 'shorter_cooldown_only');
  assert.equal(shorter.recommended, null);
  assert.equal(shorter.scenarios.favourable.feasible, true);
  assert.equal(impossible.classification, 'infeasible_6h');
  assert.equal(impossible.next, null);

  const war = now + 3 * 24 * HOUR;
  const shortObserved = plan(web, now, war, { settings: cfg,
    snapshot: { cooldown: 6 * 3600 } });
  const longObserved = plan(web, now, war, { settings: cfg,
    snapshot: { cooldown: 8 * 3600 } });
  assert.ok(shortObserved.recommended.regular.length >=
    longObserved.recommended.regular.length);
  const missed = plan(web, now + 8 * HOUR, war, { settings: cfg,
    snapshot: { cooldown: 8 * 3600 } });
  assert.ok(missed.firstAvailable >= now + 16 * HOUR);
  assert.ok(missed.recommended.regular.every(t => t >= missed.firstAvailable));
  const tightWar = now + 54 * HOUR;
  assert.equal(plan(web, now, tightWar, { settings: cfg,
    snapshot: { cooldown: 6 * 3600 } }).recommended.regular.length, 2);
  assert.equal(plan(web, now, tightWar, { settings: cfg,
    snapshot: { cooldown: 8 * 3600 } }).recommended.regular.length, 1);
});

test('active and overdose recovery use observed energy and cooldown', () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const war = now + 36 * HOUR;
  const active = plan(web, now, war, { stackState: 'active', snapshot: {
    energy: 500, cooldown: 2 * 3600 } });
  assert.equal(active.remainingStackDoses, 2);
  assert.deepEqual(active.scenarios.conservative.regular, []);
  assert.ok(active.scenarios.conservative.stack[0] >= now + 2 * HOUR);
  const overdose = plan(web, now, war, { stackState: 'active', snapshot: {
    energy: 0, cooldown: 8 * 3600, overdoses: 1 } });
  assert.equal(overdose.remainingStackDoses, 4);
  assert.deepEqual(overdose.scenarios.conservative.regular, []);
});

test('war-time Xanax opportunity outranks later stacking when it is feasible', () => {
  const now = at('2026-11-24T12:00:00+01:00');
  const war = at('2026-11-27T21:00:00+01:00');
  const result = plan(web, now, war, { settings: {
    sleepEnabled: false, offsetHours: 8, requireFinalCooldown: false } });
  assert.equal(result.classification, 'feasible_8h');
  assert.equal(result.recommended.combatOpportunity, true);
  assert.equal(result.intendedCombatStart, war + 8 * HOUR);
  assert.ok(result.recommended.cooldownClear <= result.intendedCombatStart);
  assert.ok(result.recommended.energyReady < result.deadline);
});

test('war-day stack count breaks a tie after regular opportunities', () => {
  const now = at('2026-11-25T20:00:00+01:00');
  const war = at('2026-11-26T21:00:00+01:00');
  const result = plan(web, now, war, { stackState: 'active',
    settings: { sleepEnabled: false, offsetHours: 24 } });
  assert.equal(result.classification, 'feasible_8h');
  assert.equal(result.recommended.combatOpportunity, true);
  assert.equal(result.recommended.warDayDoses, 2);
  const observed = plan(web, at('2026-11-26T12:00:00+01:00'), war,
    { stackState: 'active',
    snapshot: { energy: 500 },
    settings: { sleepEnabled: false, offsetHours: 24 },
    observedHistory: { status: 'partial', doses: [
      { at: at('2026-11-26T07:00:00+01:00'), kind: 'stack' }
    ] } });
  assert.equal(observed.recommended.totalWarDayStack,
    observed.recommended.warDayDoses + 1);
  assert.equal(observed.recommended.comparison.twoWarDayDoses,
    observed.recommended.totalWarDayStack >= 2);
});

test('effective sleep boundaries are independent and DST remains chronological', () => {
  const now = at('2026-03-28T21:00:00+01:00');
  const war = at('2026-03-31T21:00:00+02:00');
  const base = plan(web, now, war, { settings: {
    sleepStart: '23:00', sleepEnd: '07:00' } });
  const laterBed = plan(web, now, war, { settings: {
    sleepStart: '23:00', sleepEnd: '07:00' }, effectiveConstraints: {
    sleepDays: { '2026-03-28': {
      bedtimeAt: at('2026-03-29T03:00:00+02:00') } } } });
  assert.ok(laterBed.firstAvailable <= base.firstAvailable);
  assert.equal(base.deadline, laterBed.deadline);
  for (const result of [base, laterBed]) {
    for (const scenario of Object.values(result.scenarios)) {
      const all = [...scenario.regular, ...scenario.stack];
      assert.ok(all.every((t, i) => i === 0 || t > all[i - 1]));
      assert.ok(all.every(t => Number.isFinite(t)));
    }
  }
});

test('daily history remains unknown unless supplied; inputs remain unchanged', () => {
  const now = at('2026-11-24T12:00:00+01:00');
  const war = now + 3 * 24 * HOUR;
  const input = Object.freeze({ now, warAt: war,
    settings: Object.freeze(settings()), snapshot: Object.freeze(snapshot(now)),
    effectiveConstraints: Object.freeze({}) });
  const unknown = web.reliabilityPlan(input);
  assert.ok(Object.values(unknown.scenarios.conservative.daily)
    .every(day => day.observed === null));
  const known = web.reliabilityPlan({ ...input, observedDoses: [now - HOUR] });
  assert.equal(known.scenarios.conservative.daily['2026-11-24'].observed, 1);
  assert.equal(known.observedHistoryStatus, 'partial');
  const complete = web.reliabilityPlan({ ...input, observedHistory: {
    status: 'complete', doses: [{ at: now - HOUR, kind: 'stack' }] } });
  assert.equal(complete.observedHistoryStatus, 'complete');
  assert.equal(complete.scenarios.conservative.daily['2026-11-24'].observed, 1);
  assert.equal(unknown.observedHistoryStatus, 'unknown');
  assert.deepEqual(web.reliabilityPlan(input), unknown);
});

test('Web and PDA reliable plans agree; Web conditional timing evolves independently', () => {
  const now = at('2026-11-24T12:00:00+01:00');
  const war = now + 4 * 24 * HOUR;
  for (const sleepEnabled of [true, false]) {
    for (const offsetHours of [-8, 0, 8]) {
      const changes = { settings: { sleepEnabled, offsetHours },
        snapshot: { cooldown: 3600 } };
      // Compare timing only: Web includes potential combat in its daily preference.
      const webPlan = plan(web, now, war, changes);
      const pdaPlan = plan(pda, now, war, changes);
      for (const key of ['regular', 'stack', 'ready', 'feasible', 'combatOpportunity']) {
        assert.deepEqual(webPlan.scenarios.conservative[key], pdaPlan.scenarios.conservative[key]);
      }
      for (const name of ['midpoint', 'favourable']) {
        assert.equal(webPlan.scenarios[name].regular.length, pdaPlan.scenarios[name].regular.length);
        assert.ok(webPlan.scenarios[name].ready <= pdaPlan.scenarios[name].ready);
      }
    }
  }
  const start = performance.now();
  const far = plan(web, now, now + 22 * 24 * HOUR);
  assert.equal(far.classification, 'outside_horizon');
  assert.deepEqual(far.reasons, ['beyond_21_day_horizon']);
  assert.equal(far.scenarios, null);
  assert.ok(performance.now() - start < 1000);
});

test('observed cooldown sequences recalculate without turning projections into history', () => {
  const initial = at('2026-11-22T12:00:00+01:00');
  const war = at('2026-11-26T21:00:00+01:00');
  const cfg = settings();
  const runs = [];
  for (const sequence of [[6], [7], [8], [6, 8, 7, 6]]) {
    let now = initial;
    let cooldown = 0;
    let energy = 0;
    let state = 'pre';
    const actual = [];
    for (let i = 0; i < 20; i++) {
      const result = web.reliabilityPlan({ now, warAt: war,
        settings: cfg, stackState: state,
        snapshot: snapshot(now, { energy, cooldown, xanax: i }),
        observedDoses: actual.map(x => x.at) });
      if (!result.next) break;
      const dose = result.next;
      assert.ok(dose.at >= now + cooldown * 1000);
      assert.ok(dose.at <= war);
      actual.push(dose);
      if (dose.kind === 'stack') {
        state = 'active';
        energy = Math.min(1000, energy + 250);
      } else {
        energy = 0; // Simulated observed training spend, not planner inference.
      }
      now = dose.at;
      cooldown = sequence[i % sequence.length] * 3600;
    }
    const regular = actual.filter(x => x.kind === 'regular');
    const stack = actual.filter(x => x.kind === 'stack');
    const finalClear = now + cooldown * 1000;
    assert.equal(stack.length, 4);
    assert.equal(energy, 1000);
    assert.ok(finalClear <= war);
    const days = {};
    for (const dose of actual) {
      const day = new Date(dose.at).toLocaleDateString('sv-SE',
        { timeZone: 'Europe/Prague' });
      days[day] = (days[day] ?? 0) + 1;
    }
    runs.push({ sequence: sequence.join(','), regular: regular.length,
      daily: days, stackStart: stack[0].at, energyReady: stack.at(-1).at,
      finalClear, deadlineMet: finalClear <= war });
  }
  // The 0.4.1 baseline has no explicit regular schedule. Give it a fair
  // conservative strategy: use each earliest awake regular slot only if an
  // assumed eight-hour cooldown clears by its fixed latest stack start.
  for (const run of runs) {
    const sequence = run.sequence.split(',').map(Number);
    const legacy = web.preStackPlan(initial, war, cfg, 0);
    let available = initial;
    let index = 0;
    const regular = [];
    while (index < 20) {
      const doseAt = web.awakeAfter(available, legacy.sleep);
      if (doseAt + 8 * HOUR > legacy.latestStart) break;
      regular.push(doseAt);
      available = doseAt + sequence[index++ % sequence.length] * HOUR;
    }
    const stack = [];
    for (const projected of legacy.doses) {
      const doseAt = web.awakeAfter(Math.max(projected, available), legacy.sleep);
      stack.push(doseAt);
      available = doseAt + sequence[index++ % sequence.length] * HOUR;
    }
    const daily = {};
    for (const doseAt of [...regular, ...stack]) {
      const day = new Date(doseAt).toLocaleDateString('sv-SE',
        { timeZone: 'Europe/Prague' });
      daily[day] = (daily[day] ?? 0) + 1;
    }
    run.baseline = { regular: regular.length, daily,
      stackStart: stack[0], energyReady: stack.at(-1),
      finalClear: available, deadlineMet: available <= war };
  }
  console.log('Adaptive multi-day simulation:', JSON.stringify(runs));
});
