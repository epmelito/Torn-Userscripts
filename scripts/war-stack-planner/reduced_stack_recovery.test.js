const assert = require('node:assert/strict');
const { test } = require('node:test');
process.env.TZ = 'Europe/Prague';
const { reducedStackRecoveryCandidates: candidates } = require('./web/war_stack_planner_web.js');
const HOUR = 3600000;
const now = Date.parse('2026-11-25T10:00:00+01:00');
const fixture = (hours, changes = {}) => ({ now, warAt: now + hours * HOUR,
  snapshot: { at: now, energy: 50, max: 150, cooldown: 0, xanax: 1, overdoses: 0 },
  settings: { targetEnergy: 1000, offsetHours: 0, sleepEnabled: false,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' },
  ...changes });
const summary = result => result.map(c => [c.targetEnergy, c.reliability, c.remainingStackDoses]);

test('pre-stack frontier separates full conditional and reduced reliable plans', () => {
  const input = fixture(30);
  const original = JSON.stringify(input);
  const result = candidates(input);
  assert.deepEqual(summary(result), [[1000, 7, 4], [750, 8, 3], [500, 8, 2], [250, 8, 1]]);
  assert.equal(result[0].conditional, true);
  assert.equal(result[0].scenarios.conservative.feasible, false);
  assert.equal(result[0].scenarios.midpoint.feasible, true);
  assert.equal(result[1].conditional, false);
  for (const candidate of result) for (const scenario of Object.values(candidate.scenarios))
    assert.deepEqual(scenario.regular, []);
  assert.equal(JSON.stringify(input), original);
  assert.deepEqual(candidates(fixture(40)), []);
  const recovery = candidates(fixture(40), { objectiveInfeasible: true });
  assert.deepEqual(summary(recovery).map(c => c[0]), [1000, 750, 500, 250]);
  assert.equal(recovery[0].reliability, 8);
  assert.deepEqual(recovery[0].scenarios.conservative.regular, []);
});

test('active recovery uses observed irregular energy and retains it when no dose fits', () => {
  const active = fixture(12, { stackState: 'active', snapshot: {
    at: now, energy: 375, max: 150, cooldown: 0, xanax: 1, overdoses: 0 } });
  assert.deepEqual(summary(candidates(active)), [[875, 6, 2], [625, 8, 1], [375, 8, 0]]);
  const retained = candidates({ ...active, warAt: now + 5 * HOUR });
  assert.deepEqual(summary(retained), [[375, 8, 0]]);
  assert.equal(retained[0].scenarios.conservative.projectedEnergy, 375);
  const fractional = candidates({ ...active, warAt: now + 5 * HOUR,
    snapshot: { ...active.snapshot, energy: 375.7 } });
  assert.deepEqual(summary(fractional), [[375, 8, 0]]);
  assert.equal(fractional[0].scenarios.conservative.projectedEnergy, 375.7);
  assert.deepEqual(candidates({ ...active, warAt: now + 5 * HOUR,
    snapshot: { ...active.snapshot, energy: 0.5 } }), []);
  const together = candidates(active);
  assert.ok(together.at(-1).ready <= together.at(-2).ready);
  assert.equal(together.at(-1).remainingStackDoses, 0);
});

test('recovery requires time for the configured final cooldown', () => {
  assert.deepEqual(candidates(fixture(5)), []);
  const withoutFinal = fixture(5);
  withoutFinal.settings.requireFinalCooldown = false;
  assert.ok(candidates(withoutFinal).some(c => c.targetEnergy >= 250));
  const active = fixture(5, { stackState: 'active', snapshot: {
    at: now, energy: 375, max: 150, cooldown: 6 * 3600, xanax: 1, overdoses: 0 } });
  assert.deepEqual(candidates(active), []);
});

test('recovery respects the effective deadline and authorized sleep windows', () => {
  const input = fixture(30, { effectiveConstraints: { deadline: now + 12 * HOUR } });
  assert.deepEqual(summary(candidates(input)), [[500, 6, 2], [250, 8, 1]]);
  const alarm = Date.parse('2026-11-25T16:00:00+01:00');
  const before = alarm - 60000;
  const overnight = fixture(30, { now: before, warAt: alarm + 8 * HOUR + 4 * 60000,
    snapshot: { ...input.snapshot, at: before, cooldown: 60 },
    settings: { ...input.settings, sleepEnabled: true, sleepStart: '11:00', sleepEnd: '20:00' },
    effectiveConstraints: { sleepDays: { '2026-11-25': { wakeAt: alarm } } } });
  const result = candidates(overnight);
  const dose = result.find(c => c.reliability === 8).scenarios.conservative.stack[0];
  assert.ok(dose >= alarm && dose < alarm + 5 * 60000);
  const returnToSleep = { ...overnight, now: alarm + 5 * 60000,
    snapshot: { ...overnight.snapshot, at: alarm + 5 * 60000, cooldown: 0 } };
  assert.deepEqual(candidates(returnToSleep), []);
  const withoutAlarm = { ...overnight, effectiveConstraints: {} };
  assert.deepEqual(candidates(withoutAlarm), []);
});
