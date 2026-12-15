'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { screen } = require('../src/nice-screen');
const { evaluateAllocations } = require('../src/nice-allocation');

const limits = { maxWork: 20_000_000, maxBytes: 32_000_000, maxProfileWork: 5_000_000,
  maxProfileBytes: 10_000_000, maxPathsPerOrder: 4, maxBlocks: 100_000, maxIntervals: 100_000,
  maxProfiles: 10_000, maxAllocations: 100_000 };
const observed = (stat, protectedStat = false) => ({ kind: 'precise', value: String(stat), protected: protectedStat });
const gym = (energy, dots, available = true) => ({ energy, dots, available });

function fixture(stats, gyms, horizon, bias = .003, spread = 2) {
  const perks = { strength: 1, speed: 1, defense: 1, dexterity: 1 };
  const screened = screen({ stats, gyms, perks, happyUpper: 5025, horizon, bias, spread, limits });
  assert.equal(screened.status, 'complete');
  return { screened, gyms, perks, happiness: 5025, energyBudget: horizon, available: 4, limits };
}

function sequenceFixture() {
  return fixture({ strength: observed(6969, true), speed: observed(65),
    defense: observed(65), dexterity: observed(416) },
  [gym(5, { speed: 2.8, defense: 3, dexterity: 2.8 }), gym(5, { speed: 4, defense: 4, dexterity: 4 }, false)], 15);
}

test('complete allocations retain unchanged profiles and compose all meaningful orders with shared happiness', () => {
  const input = sequenceFixture();
  const result = evaluateAllocations(input);
  const [allocation] = result.allocations;
  assert.equal(result.status, 'evaluated');
  assert.equal(allocation.optimisticEnergyLowerBound, 15);
  assert.deepEqual(allocation.unchanged.map(s => [s.stat, s.profile.count69, s.immediateEnergy]), [['strength', 2, 0]]);
  assert.equal(new Set(allocation.orders.map(o => o.order.join(','))).size, 6);
  assert.equal(result.coverage.localCalls, 9);
  assert.equal(result.coverage.cacheHits, 9);
  for (const { order, paths } of allocation.orders) {
    const [path] = paths;
    assert.equal(path.status, 'supported');
    assert.equal(path.reservedEnergy, 15);
    assert.equal(path.fixedEnergy, 15);
    assert.deepEqual(path.stages.map(s => s.stat), order);
    assert.deepEqual(path.stages.map(s => s.happinessSource), ['observed', 'projected', 'projected']);
    assert.deepEqual(path.stages.map(s => s.happinessAfter.bounds), [[5022, 5023], [5019, 5021], [5016, 5019]]);
    assert.ok(Math.abs(path.happiness.expected - 5017) < 1e-10);
    for (const [i, stage] of path.stages.entries()) {
      if (i) assert.deepEqual(stage.happinessBefore, path.stages[i - 1].happinessAfter);
      const local = result.localEvaluations[stage.localEvaluation];
      assert.deepEqual(local.inputHappiness, stage.happinessBefore);
      const action = local.result.candidates[stage.candidate];
      assert.equal(action.action.gym, input.gyms[0]);
      assert.deepEqual(action.scenarios.map(s => s.name), result.stressCases.map(s => s.name));
      assert.equal(stage.affordableNow, i ? null : false);
    }
  }
});

test('partial finishes contribute conditional paths at observed or projected happiness', () => {
  const input = fixture({ strength: observed(696969, true), speed: observed(65),
    defense: observed(0, true), dexterity: observed(415.44) },
  [gym(5, { speed: 2.8, dexterity: 2.8 })], 10);
  const result = evaluateAllocations(input);
  for (const { paths } of result.allocations[0].orders) {
    const [path] = paths;
    assert.equal(path.status, 'conditional');
    const stage = path.stages.find(s => s.stat === 'dexterity');
    assert.equal(stage.method, 'partial');
    assert.equal(stage.conditionalModeledSpend, null);
    assert.equal(stage.recoveryExpenditure, null);
    const candidate = result.localEvaluations[stage.localEvaluation].result.candidates[stage.candidate];
    assert.ok(candidate.scenarioOutcomes.every(s => s === 'covered' || s === 'partial'));
    if (stage.happinessSource === 'observed') {
      assert.ok(candidate.conditionalEvidence.every(s => s.p > 0));
    } else {
      assert.equal(candidate.conditionalEvidence, null);
    }
  }
});

test('the same remaining energy with a different happiness forecast gets a fresh profile evaluation', () => {
  const input = fixture({ strength: observed(696969, true), speed: observed(65),
    defense: observed(0, true), dexterity: observed(416) },
  [gym(5, { speed: 1.4, dexterity: 2.8 }), gym(10, { speed: 1.4 })], 15);
  const result = evaluateAllocations(input);
  const dexterity = result.localEvaluations.filter(r => r.stat === 'dexterity' && r.energyBudget === 5);
  const means = dexterity.map(r => +r.inputHappiness.expected.toFixed(3)).sort();
  assert.deepEqual(means, [5019.667, 5020]);
  assert.deepEqual(dexterity.map(r => r.inputHappiness.bounds), [[5019, 5021], [5019, 5021]]);
});

test('a later stage cannot replace a persistent stress scenario with a different one', () => {
  const input = fixture({ strength: observed(696969, true), speed: observed(16109102.261),
    defense: observed(0, true), dexterity: observed(16220451.75165) }, [gym(5, { speed: 4, dexterity: 4 })], 10);
  const targetIndex = input.screened.allocations.findIndex(a => {
    const speed = input.screened.groups.speed[a.profiles[1]].profile;
    const dexterity = input.screened.groups.dexterity[a.profiles[3]].profile;
    return speed.count69 === 1 && speed.count420 === 0 && dexterity.count69 === 0 && dexterity.count420 === 1;
  });
  assert.ok(targetIndex >= 0);
  const [allocation] = evaluateAllocations({ ...input, allocationIndices: [targetIndex] }).allocations;
  const [first, second] = allocation.orders;
  assert.deepEqual(first.paths.map(p => [p.status, p.nextStat, p.scenarios]),
    [['scenario-conflict', 'dexterity', ['positive-bias']]]);
  assert.deepEqual(second.paths.map(p => [p.status, p.nextStat, p.scenarios]),
    [['scenario-conflict', 'speed', ['negative-bias']]]);
});

test('adaptive continuation reserves its horizon and leaves the other order at a precision handoff', () => {
  const input = fixture({ strength: observed(100641), speed: observed(416),
    defense: observed(0, true), dexterity: observed(696969, true) },
  [gym(5, { strength: 2, speed: 2.8 }), gym(5, { strength: 4 })], 15);
  const result = evaluateAllocations(input);
  const [first, second] = result.allocations[0].orders;
  const path = first.paths.find(p => p.status === 'conditional' && p.stages[0].method === 'numerical');
  assert.ok(path);
  const [adaptive, fixed] = path.stages;
  assert.equal(adaptive.immediateEnergy, 5);
  assert.equal(adaptive.reservedEnergy, 10);
  assert.equal(adaptive.conditionalModeledSpend, 10);
  assert.deepEqual(adaptive.happinessAfter.bounds, [5019, 5023]);
  assert.equal(adaptive.happinessAfterBasis, 'solver-mean-spend');
  assert.equal(path.reservedEnergy, 15);
  assert.equal(path.fixedEnergy, null);
  const local = result.localEvaluations[fixed.localEvaluation];
  assert.equal(local.energyBudget, 5);
  assert.deepEqual(local.inputHappiness, adaptive.happinessAfter);
  assert.equal(second.paths[0].status, 'precision-handoff');
  assert.equal(second.paths[0].nextStat, 'strength');
  const projected = result.localEvaluations[second.paths[0].localEvaluation];
  assert.equal(projected.result.numerical.length, 0);
  assert.ok(projected.result.candidates.some(c => c.precisionOpportunities?.length));
});

test('the aggregate budget preserves completed paths and identifies unvisited orders', () => {
  const input = sequenceFixture();
  const full = evaluateAllocations(input);
  const result = evaluateAllocations({ ...input, limits: { ...limits, maxWork: Math.floor(full.work * .55) } });
  assert.equal(result.status, 'limit');
  assert.equal(result.limit, 'work');
  const allocation = result.allocations[0];
  assert.ok(allocation.orders.some(o => o.paths.some(p => p.status === 'supported')));
  assert.ok(allocation.orders.length < allocation.plannedOrders.length ||
    allocation.orders.some(o => o.paths.some(p => p.status === 'unvisited-stage')));
  assert.ok(result.work <= Math.floor(full.work * .55));
  const memory = evaluateAllocations({ ...input, limits: { ...limits, maxBytes: 100 } });
  assert.equal(memory.limit, 'memory');
  assert.equal(memory.unevaluatedAllocationCount, 1);
  assert.equal(memory.allocations.length, 0);
});

test('later stages reserve their screened minimum energy before a continuation slot is used', () => {
  const input = fixture({ strength: observed(696969, true), speed: observed(64.25),
    defense: observed(0, true), dexterity: observed(416) },
  [gym(5, { speed: 2.8, dexterity: 2.8 }), gym(10, { speed: 1.55 })], 10);
  const result = evaluateAllocations({ ...input, limits: { ...limits, maxPathsPerOrder: 1 } });
  const order = result.allocations[0].orders.find(o => o.order[0] === 'speed');
  const [path] = order.paths;
  assert.equal(path.status, 'conditional');
  assert.equal(path.reservedEnergy, 10);
  assert.deepEqual(path.stages.map(s => [s.stat, s.method, s.immediateEnergy]),
    [['speed', 'partial', 5], ['dexterity', 'covered', 5]]);
  const speed = result.localEvaluations[path.stages[0].localEvaluation];
  assert.ok(speed.result.candidates.some(c => c.kind === 'covered' && c.immediateEnergy === 10));
  assert.ok(order.reservationExcludedContinuations > 0);
});

test('completed matching evidence can be reused with only enough budget for composition', () => {
  const input = sequenceFixture();
  const full = evaluateAllocations(input);
  const tight = evaluateAllocations({ ...input, limits: { ...limits,
    maxWork: full.work, maxBytes: full.estimatedBytes } });
  const lastOrder = tight.allocations[0].orders.at(-1);
  assert.deepEqual(lastOrder.paths, full.allocations[0].orders.at(-1).paths);
  assert.deepEqual(tight.coverage, full.coverage);
  assert.equal(tight.status, 'evaluated');
  assert.equal(tight.work, full.work);
  assert.equal(tight.estimatedBytes, full.estimatedBytes);
});

test('bounded composition exposes unexpanded continuations and keeps different assignments', () => {
  const input = fixture({ strength: observed(696969, true), speed: observed(65),
    defense: observed(65), dexterity: observed(416) },
  [gym(5, { speed: 2.8, defense: 2.9, dexterity: 2.8 }), gym(5, { speed: 2.7, defense: 2.8, dexterity: 2.7 })], 10);
  const result = evaluateAllocations({ ...input, limits: { ...limits, maxPathsPerOrder: 1 } });
  assert.ok(result.allocations.length > 1);
  assert.ok(result.allocations.every(a => a.orders.some(o => o.paths.some(p => p.status === 'supported'))));
  assert.ok(result.coverage.skippedContinuations > 0);
  assert.equal(result.status, 'partial');
});

test('high-stat allocation coverage reuses profile evidence without an interval product', () => {
  const native = { kind: 'native', value: 49_000_000, protected: false };
  const input = fixture({ strength: native, speed: native, defense: native, dexterity: native },
    [gym(5, { strength: 3, speed: 3, defense: 3, dexterity: 3 }),
      gym(10, { strength: 5, speed: 5, defense: 5, dexterity: 5 })], 100, 0, 1);
  assert.equal(input.screened.intervalCount, 14576);
  const result = evaluateAllocations({ ...input, limits: { ...limits, maxWork: 500_000, maxBytes: 10_000_000,
    maxPathsPerOrder: 3 } });
  assert.equal(result.allocations.length, 336);
  assert.equal(result.coverage.orderCount, 6048);
  assert.ok(result.coverage.ordersAttempted > result.allocations.length);
  if (result.coverage.ordersAttempted < result.coverage.orderCount) {
    assert.equal(result.status, 'limit');
    assert.ok(result.allocations.some(a => a.orders.length < a.plannedOrders.length));
  }
  assert.ok(result.work <= 500_000 && result.estimatedBytes <= 10_000_000);
  assert.equal(result.coverage.numericalCalls, 0);
  assert.ok(result.coverage.cacheHits > result.coverage.localCalls);
  assert.ok(result.coverage.reservationExcludedContinuations > 0);
});
