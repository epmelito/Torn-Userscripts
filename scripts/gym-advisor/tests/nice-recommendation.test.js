'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { recommendNice } = require('../src/nice-recommendation');

const caps = { maxWork: 10e6, maxBytes: 32e6, maxBlocks: 100000, maxIntervals: 100000,
  maxProfiles: 10000, maxAllocations: 100000 };
const observed = (value, protectedStat = false) => ({ kind: 'precise', value: String(value), protected: protectedStat });
const gym = (energy, dots) => ({ available: true, energy, dots });

function fixture() {
  return { stats: { strength: observed(696969, true), speed: observed(65), defense: observed(0, true),
    dexterity: observed(416) }, happiness: 5025, energyBudget: 10, available: 10,
  perks: { strength: 1, speed: 1, defense: 1, dexterity: 1 }, gyms: [gym(5, { speed: 2.8, dexterity: 2.8 })],
  limits: { batchSize: 2, screen: caps, allocation: { ...caps, maxProfileWork: 5e6,
    maxProfileBytes: 10e6, maxPathsPerOrder: 3 } } };
}

test('retains a supported assignment across observations and detects exact qualification', () => {
  const input = fixture();
  const first = recommendNice(input);
  assert.equal(first.status, 'candidate');
  assert.equal(first.recommendation.executionStatus, 'requires-live-validation');
  assert.equal(first.recommendation.stat, 'speed');
  const second = recommendNice({ ...input, stats: { ...input.stats, speed: observed(69.5) },
    happiness: 5022, energyBudget: 5, previousPlan: first.plan });
  assert.equal(second.allocationStatus, 'retained');
  assert.equal(second.recommendation.stat, 'dexterity');
  const qualified = recommendNice({ stats: { ...input.stats, speed: observed(69.5), dexterity: observed(420.5) } });
  assert.equal(qualified.status, 'qualified');
  assert.equal(qualified.account.meritAward, 'unverified');
});

test('affordability does not replace stronger evidence with an immediately affordable action', () => {
  const input = fixture();
  input.stats.speed = observed(64.25);
  input.gyms.push(gym(10, { speed: 1.55 }));
  input.energyBudget = 15;
  const full = recommendNice(input);
  const low = recommendNice({ ...input, available: 0 });
  assert.equal(low.status, 'insufficient-energy');
  assert.deepEqual(low.recommendation.action, full.recommendation.action);
  assert.equal(low.recommendation.affordable, false);
});

test('a lost allocation can be replaced using the fresh observation', () => {
  const input = fixture();
  input.gyms[0].dots.defense = 2.9;
  input.stats.defense = observed(65);
  const first = recommendNice(input);
  const lost = first.recommendation.stat;
  assert.ok(['speed', 'defense'].includes(lost));
  const changed = recommendNice({ ...input, stats: { ...input.stats, [lost]: observed(71) }, previousPlan: first.plan });
  assert.equal(changed.allocationStatus, 'reassessed');
  assert.notEqual(changed.recommendation.stat, lost);
  assert.notDeepEqual(changed.plan.profiles, first.plan.profiles);
});

test('selects a conditional finish when its evidence supports the bounded allocation', () => {
  const input = fixture();
  input.stats.speed = observed(64.25);
  input.gyms.push(gym(10, { speed: 1.55 }));
  input.limits.allocation.maxPathsPerOrder = 1;
  const result = recommendNice(input);
  assert.equal(result.status, 'candidate');
  assert.equal(result.recommendation.supportingEvidence.path.status, 'conditional');
  assert.equal(result.recommendation.immediateEnergy, 5);
  assert.equal(result.recommendation.executionStatus, 'requires-live-validation');
});

test('a coarse stat with only partial finishing evidence asks for precision', () => {
  const input = fixture();
  input.stats = { strength: observed(696969, true), speed: observed(69.5, true),
    defense: observed(0, true), dexterity: { kind: 'native', value: 415, protected: false } };
  const result = recommendNice({ ...input, energyBudget: 5 });
  assert.equal(result.status, 'precision-required');
  assert.equal(result.precision.stat, 'dexterity');
  assert.equal(result.recommendation, undefined);
});

test('a covered allocation does not stop comparison with cheaper screened allocations', () => {
  const input = fixture();
  input.stats = { strength: observed(696969, true), speed: observed(67.4),
    defense: observed(420, true), dexterity: observed(66.27) };
  input.gyms = [gym(5, { speed: 1.23, dexterity: 2.27 }), gym(10, { speed: 3.49, dexterity: .516 }),
    gym(25, { speed: 2.84, dexterity: .93 })];
  input.available = input.energyBudget = 25;
  const screen = { ...caps, maxWork: 2e6, maxBytes: 8e6 };
  const allocation = { ...screen, maxProfileWork: 1e6, maxProfileBytes: 4e6, maxPathsPerOrder: 4 };
  const single = recommendNice({ ...input, limits: { batchSize: 1, screen, allocation } });
  const wide = recommendNice({ ...input, limits: { batchSize: 4, screen, allocation } });
  assert.equal(single.recommendation.stat, 'speed');
  assert.equal(single.recommendation.supportingEvidence.path.fixedEnergy, 5);
  assert.deepEqual(single.plan.profiles, wide.plan.profiles);
  assert.equal(single.search.exhausted, false);
  assert.equal(single.search.evaluated, 2);
  assert.equal(single.search.prunedByCoveredEnergy, 1);

  // With Speed unavailable, retain the covered sequence over the shorter,
  // exposed Dexterity finish. The cheaper conditional candidate is visible.
  const dexterityOnly = recommendNice({ ...input, stats: { ...input.stats, speed: observed(67.4, true) },
    limits: { batchSize: 1, screen, allocation } });
  assert.equal(dexterityOnly.recommendation.supportingEvidence.path.fixedEnergy, 20);
  assert.ok(dexterityOnly.search.passes[0].localEvaluations.some(local => local.result.candidates.some(
    candidate => candidate.immediateEnergy === 5 && candidate.conditionalEvidence?.some(stress => stress.p < 1))));
});

test('unknown observations and exhausted searches have explicit outcomes', () => {
  const input = fixture();
  assert.equal(recommendNice({ stats: { ...input.stats, speed: null } }).status, 'unknown-observation');
  assert.equal(recommendNice({ ...input, limits: { ...input.limits,
    allocation: { ...input.limits.allocation, maxBytes: 0 } } }).status, 'search-limit');
});

test('the narrow retained profile uses numerical evidence and a covered later interval when available', () => {
  const input = fixture();
  input.stats = { strength: observed(100641), speed: observed(696969, true),
    defense: observed(420, true), dexterity: observed(0, true) };
  input.gyms = [gym(5, { strength: 2 }), gym(5, { strength: 4 })];
  const narrow = recommendNice(input);
  assert.equal(narrow.recommendation.supportingEvidence.candidate.kind, 'numerical');
  assert.equal(narrow.recommendation.action.gym, input.gyms[1]);
  assert.ok(narrow.recommendation.recovery.modeledExposure.every(outcome => outcome.p > 0));
  const laterGym = gym(10, { strength: 5.5 });
  const equivalent = recommendNice({ ...input, gyms: [...input.gyms, laterGym], energyBudget: 20 });
  assert.equal(equivalent.recommendation.action.gym, laterGym);
  assert.equal(equivalent.recommendation.recovery.status, 'covered-in-model');
});

test('recovery-sensitive targeting prefers the covered 10E finish to a risky 5E action', () => {
  const input = fixture();
  input.stats = { strength: observed(62.5), speed: observed(696969, true),
    defense: observed(420, true), dexterity: observed(0, true) };
  input.gyms = [gym(5, { strength: 4.6 }), gym(10, { strength: 2.2 })];
  input.available = 5;
  const result = recommendNice(input);
  assert.equal(result.status, 'insufficient-energy');
  assert.equal(result.recommendation.action.gym, input.gyms[1]);
  assert.equal(result.recommendation.recovery.status, 'covered-in-model');
});
