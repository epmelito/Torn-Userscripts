const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.TZ = 'UTC';
const web = require('./web/war_stack_planner_web.js');
const pda = require('./pda/war_stack_planner_pda.js');
const editions = { web, pda };
const HOUR = 3600000;
const MINUTE = 60000;
const at = value => Date.parse(value);
const warAt = at('2026-12-04T12:00:00Z');
const early = at('2026-12-01T12:00:00Z');
const config = (overrides = {}) => ({
  targetEnergy: 1000, offsetHours: 0,
  sleepEnabled: true, requireFinalCooldown: true,
  sleepStart: '23:00', sleepEnd: '07:00', manualWar: '',
  ...overrides
});

for (const [name, planner] of Object.entries(editions)) {
  test(`${name}: legacy settings keep saved values and enable both options`, () => {
    const saved = { targetEnergy: 750, offsetHours: 2.5,
      sleepStart: '01:30', sleepEnd: '08:15', manualWar: '2026-12-04T12:00' };
    const migrated = planner.migrateSettings(saved);
    assert.deepEqual(migrated, { ...saved, sleepEnabled: true,
      requireFinalCooldown: true });
    assert.equal(planner.validSettings(migrated), true);
    assert.equal(planner.validSettings({ ...migrated, sleepEnabled: 'false' }), false);
  });

  test(`${name}: all four option combinations schedule four pre-stack doses`, () => {
    for (const sleepEnabled of [true, false]) {
      for (const requireFinalCooldown of [true, false]) {
        const cfg = config({ sleepEnabled, requireFinalCooldown });
        const plan = planner.preStackPlan(early, warAt, cfg, 0);
        assert.equal(plan.doses.length, 4);
        assert.equal(plan.remaining, 4);
        assert.equal(plan.feasible, true);
        assert.equal(plan.ready, requireFinalCooldown
          ? plan.cooldownClear : plan.energyReady);
        assert.equal(plan.cooldownClear - plan.energyReady, 8 * HOUR);
        for (let i = 1; i < plan.doses.length; i++) {
          assert.ok(plan.doses[i] - plan.doses[i - 1] >= 8 * HOUR);
        }
        if (sleepEnabled) {
          assert.ok(plan.doses.every(t => !planner.asleep(t, plan.sleep)));
        } else {
          assert.deepEqual(plan.sleep, { start: 0, end: 0 });
          assert.equal(planner.timelineEvents(plan, null, null, early)
            .some(e => e.title === 'Sleep'), false);
        }
      }
    }
  });

  test(`${name}: enabled options preserve the conservative baseline`, () => {
    const plan = planner.preStackPlan(early, warAt, config(), 0);
    assert.deepEqual(plan.doses.map(t => new Date(t).toISOString()), [
      '2026-12-02T14:59:00.000Z', '2026-12-02T22:59:00.000Z',
      '2026-12-03T07:00:00.000Z', '2026-12-03T15:00:00.000Z'
    ]);
    assert.equal(plan.ready, plan.cooldownClear);
  });

  test(`${name}: overnight sleep restriction can be disabled without losing times`, () => {
    const now = at('2026-12-03T23:30:00Z');
    const sleeping = planner.activePlan(now, warAt + 2 * HOUR,
      config({ targetEnergy: 750 }), 500, 0);
    const unrestricted = planner.activePlan(now, warAt + 2 * HOUR,
      config({ targetEnergy: 750, sleepEnabled: false }), 500, 0);
    assert.equal(new Date(sleeping.window.available).toISOString(),
      '2026-12-04T07:00:00.000Z');
    assert.equal(unrestricted.window.available, now);
    assert.equal(planner.nearSleep(now, unrestricted.sleep), null);
    assert.equal(planner.windowCrossesSleep(
      at('2026-12-03T22:30:00Z'), at('2026-12-04T00:30:00Z'),
      sleeping.sleep), true);
    assert.equal(planner.windowCrossesSleep(
      at('2026-12-03T22:30:00Z'), at('2026-12-04T00:30:00Z'),
      unrestricted.sleep), false);
  });

  test(`${name}: current cooldown and future intervals remain enforced`, () => {
    const now = at('2026-12-03T10:00:00Z');
    const cfg = config({ sleepEnabled: false, requireFinalCooldown: false });
    const plan = planner.activePlan(now, warAt + 12 * HOUR, cfg, 500, 3600);
    assert.equal(plan.remaining, 2);
    assert.equal(plan.window.available, now + HOUR);
    assert.ok(plan.doses[0] >= now + HOUR);
    assert.ok(plan.doses[1] - plan.doses[0] >= 8 * HOUR);
  });

  test(`${name}: sleep and cooldown govern an armed first dose`, () => {
    const now = at('2026-12-03T23:30:30Z');
    const sleeping = planner.activePlan(now, warAt + 2 * HOUR,
      config(), 0, 0);
    assert.equal(planner.doseAvailableNow(now, sleeping), false);
    assert.match(planner.armedNextAction(now, sleeping, 0, 0), /Wait until awake/);
    const unrestricted = planner.activePlan(now, warAt + 2 * HOUR,
      config({ sleepEnabled: false }), 0, 0);
    assert.equal(planner.doseAvailableNow(now, unrestricted), true);
    assert.match(planner.armedNextAction(now, unrestricted, 0, 0), /^Take Xanax #1/);
    const cooling = planner.activePlan(now, warAt + 2 * HOUR,
      config({ sleepEnabled: false }), 0, 3600);
    assert.equal(planner.doseAvailableNow(now, cooling), false);
    assert.match(planner.armedNextAction(now, cooling, 0, 3600), /Wait for cooldown/);
    const earlyAwake = at('2026-12-02T12:00:30Z');
    const early = planner.activePlan(earlyAwake, warAt, config(), 0, 0);
    assert.equal(planner.doseAvailableNow(earlyAwake, early), true);
    assert.match(planner.armedNextAction(earlyAwake, early, 0, 0), /^Take Xanax #1/);
  });

  test(`${name}: partially completed stacks use the selected final requirement`, () => {
    const now = at('2026-12-03T10:00:00Z');
    for (const sleepEnabled of [true, false]) {
      const energyOnly = planner.activePlan(now, warAt,
        config({ sleepEnabled, requireFinalCooldown: false }), 750, 0);
      const both = planner.activePlan(now, warAt,
        config({ sleepEnabled }), 750, 0);
      assert.equal(energyOnly.remaining, 1);
      assert.equal(both.remaining, 1);
      assert.equal(energyOnly.ready, energyOnly.energyReady);
      assert.equal(both.ready, both.cooldownClear);
      assert.ok(energyOnly.window.latestSafe >= both.window.latestSafe);
      assert.ok(energyOnly.feasible);
      assert.ok(both.feasible);
    }
  });

  test(`${name}: completed energy target is ready with cooldown only when optional`, () => {
    const now = warAt - HOUR;
    const energyOnly = planner.activePlan(now, warAt,
      config({ requireFinalCooldown: false }), 1000, 7200);
    const both = planner.activePlan(now, warAt, config(), 1000, 7200);
    assert.equal(energyOnly.remaining, 0);
    assert.equal(energyOnly.ready, now);
    assert.equal(energyOnly.feasible, true);
    assert.equal(both.ready, now + 2 * HOUR);
    assert.equal(both.cooldownClear, now + 2 * HOUR);
    assert.equal(both.feasible, false);
  });

  test(`${name}: missed windows and deadlines are infeasible`, () => {
    const now = at('2026-12-04T11:00:00Z');
    const cfg = config({ sleepEnabled: false, requireFinalCooldown: false });
    const pre = planner.preStackPlan(now, warAt, cfg, 0);
    const active = planner.activePlan(now, warAt, cfg, 500, 0);
    assert.equal(pre.feasible, false);
    assert.equal(active.feasible, false);
    assert.ok(active.earliestReady > active.deadline);
  });

  test(`${name}: signed offsets move the selected deadline`, () => {
    for (const offsetHours of [-4, 0, 4]) {
      for (const requireFinalCooldown of [true, false]) {
        const plan = planner.preStackPlan(early, warAt,
          config({ offsetHours, requireFinalCooldown }), 0);
        assert.equal(plan.deadline, warAt + offsetHours * HOUR);
        assert.equal(plan.ready, requireFinalCooldown
          ? plan.cooldownClear : plan.energyReady);
      }
    }
  });

  test(`${name}: manual war persists past start only through positive deadline`, () => {
    const manual = '2026-12-04T12:00:00Z';
    assert.equal(planner.manualWarAt(manual, warAt + HOUR, 2), warAt);
    assert.equal(planner.manualWarAt(manual, warAt + 2 * HOUR, 2), null);
    assert.equal(planner.manualWarAt(manual, warAt + HOUR, 0), null);
    assert.equal(planner.stackingDeadlinePassed(warAt + HOUR, warAt, 2), false);
    assert.equal(planner.stackingDeadlinePassed(warAt + 2 * HOUR, warAt, 2), true);
  });

  test(`${name}: negative manual offset retains war but closes dosing at deadline`, () => {
    const manual = '2026-12-04T12:00:00Z';
    const now = warAt - HOUR;
    assert.equal(planner.manualWarAt(manual, now, -4), warAt);
    assert.equal(planner.stackingDeadlinePassed(now, warAt, -4), true);
    assert.equal(planner.manualWarAt(manual, warAt, -4), null);
    assert.equal(planner.stackingDeadlinePassed(warAt - 4 * HOUR, warAt, -4), true);
  });

  test(`${name}: optional cooldown schedules last dose strictly before deadline`, () => {
    const cfg = config({ sleepEnabled: false, requireFinalCooldown: false });
    const pre = planner.preStackPlan(early, warAt, cfg, 0);
    assert.deepEqual(pre.doses.map(t => new Date(t).toISOString()), [
      '2026-12-03T11:59:00.000Z', '2026-12-03T19:59:00.000Z',
      '2026-12-04T03:59:00.000Z', '2026-12-04T11:59:00.000Z'
    ]);
    assert.ok(pre.energyReady < pre.deadline);
    const active = planner.activePlan(warAt - 24 * HOUR, warAt, cfg, 750, 0);
    assert.equal(active.doses[0], pre.doses.at(-1));
    assert.ok(active.energyReady < active.deadline);
    const secondsDeadline = warAt + 30000;
    const secondsPlan = planner.activePlan(warAt - 24 * HOUR,
      secondsDeadline, cfg, 750, 0);
    assert.equal(secondsPlan.doses[0], warAt);
    assert.ok(secondsPlan.energyReady < secondsPlan.deadline);
    const withCooldown = planner.preStackPlan(early, warAt,
      config({ sleepEnabled: false }), 0);
    assert.deepEqual(withCooldown.doses.map(t => new Date(t).toISOString()), [
      '2026-12-03T04:00:00.000Z', '2026-12-03T12:00:00.000Z',
      '2026-12-03T20:00:00.000Z', '2026-12-04T04:00:00.000Z'
    ]);
    assert.equal(withCooldown.cooldownClear, withCooldown.deadline);
  });

  test(`${name}: dose availability uses actual seconds while plans use minutes`, () => {
    const now = at('2026-12-03T12:00:30Z');
    const plan = planner.activePlan(now, warAt,
      config({ targetEnergy: 250, sleepEnabled: false,
        requireFinalCooldown: false }), 0, 0);
    assert.equal(plan.window.available, now);
    assert.equal(plan.doses[0] % MINUTE, 0);
    assert.ok(plan.doses[0] >= now);
  });

  test(`${name}: timeline orders milestones and keeps logs distinct`, () => {
    const now = at('2026-12-03T10:00:00Z');
    const cfg = config({ offsetHours: -2, sleepEnabled: false });
    const plan = planner.activePlan(now, warAt, cfg, 750, 0);
    const loggedAt = now - HOUR;
    const events = planner.timelineEvents(plan, null,
      { uses: [{ at: loggedAt }], overdoses: [] }, now);
    assert.ok(events.every((e, i) => i === 0 || events[i - 1].at <= e.at));
    assert.equal(events.find(e => e.title === 'War start').at, warAt);
    assert.equal(events.find(e => e.title === 'Readiness deadline').at,
      warAt - 2 * HOUR);
    assert.equal(events.find(e => e.title === 'Xanax use logged #1').at, loggedAt);
    assert.equal(events.find(e => e.title === 'Xanax use logged #1').observed, true);
    assert.ok(events.some(e => e.title.startsWith('Next Xanax')));
  });

  test(`${name}: coincident milestones combine projected clearance`, () => {
    const plan = planner.preStackPlan(early, warAt,
      config({ sleepEnabled: false }), 0);
    const events = planner.timelineEvents(plan, null, null, early);
    const milestone = events.filter(e => e.at === warAt &&
      e.title.includes('Readiness deadline'));
    assert.equal(milestone.length, 1);
    assert.equal(milestone[0].title, 'War start · Readiness deadline');
    assert.match(milestone[0].detail, /Projected cooldown clearance/);
    assert.equal(events.some(e => e.title === 'Projected final cooldown clear'), false);
    const energyOnly = planner.preStackPlan(early, warAt,
      config({ sleepEnabled: false, requireFinalCooldown: false }), 0);
    const energyEvents = planner.timelineEvents(energyOnly, null, null, early);
    assert.equal(energyEvents.some(e => e.title.includes('cooldown clear')), false);
    assert.equal(energyEvents.filter(e => e.at === energyOnly.energyReady &&
      e.detail.includes('readiness projected')).length, 1);
    const current = planner.activePlan(warAt - HOUR, warAt,
      config({ offsetHours: 2, sleepEnabled: false }), 1000, 3600);
    const currentEvents = planner.timelineEvents(current, null, null, warAt - HOUR);
    assert.match(currentEvents.find(e => e.title === 'War start').detail,
      /projected from the current API reading/);
    assert.equal(currentEvents.some(e => e.title === 'Projected final cooldown clear'), false);
  });
}

test('Web and PDA calculations and timeline events match', () => {
  for (const offsetHours of [-4, 0, 4]) {
    for (const sleepEnabled of [true, false]) {
      for (const requireFinalCooldown of [true, false]) {
        const cfg = config({ offsetHours, sleepEnabled, requireFinalCooldown });
        for (const [method, args] of [
          ['preStackPlan', [early, warAt, cfg, 1800]],
          ['activePlan', [early, warAt, cfg, 500, 1800]]
        ]) {
          const webPlan = web[method](...args);
          const pdaPlan = pda[method](...args);
          assert.deepEqual(webPlan, pdaPlan);
          const timings = events => events.map(({ at, title, sleep, near,
            observed }) => ({ at, title, sleep, near, observed }));
          assert.deepEqual(timings(web.timelineEvents(webPlan, null, null, early)),
            timings(pda.timelineEvents(pdaPlan, null, null, early)));
        }
      }
    }
  }
});
