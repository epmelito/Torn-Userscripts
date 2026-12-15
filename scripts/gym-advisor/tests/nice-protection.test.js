'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { permitsTraining } = require('../src/nice-protection');

test('only a current affordable recommendation permits the matching manual action', () => {
  const snapshot = {};
  const args = { result: { status: 'candidate', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2 }, count: 2, cost: 10 } } }, expectedSnapshot: snapshot, currentSnapshot: snapshot,
    stat: 'strength', gym: 2, count: 2, energy: 10, locked: false, warStacking: false };
  assert.equal(permitsTraining(args), true);
  for (const change of [{ warStacking: true }, { locked: true }, { currentSnapshot: {} }, { stat: 'speed' },
    { gym: 3 }, { count: 1 }, { energy: 9 }, { locked: undefined }])
    assert.equal(permitsTraining({ ...args, ...change }), false);
  assert.equal(permitsTraining({ ...args, result: { ...args.result, status: 'search-limit' } }), false);
  assert.equal(permitsTraining({ ...args, result: { ...args.result,
    recommendation: { ...args.result.recommendation, affordable: false } } }), false);
});
