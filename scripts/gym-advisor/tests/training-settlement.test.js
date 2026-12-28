'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTrainingSettlement } = require('../src/training-settlement');
const action = (extra = {}) => ({ actionId: 1, account: 42, gym: 14, stat: 'strength',
  count: 1, energyUsed: 10, beforeInteger: '107688', startedAt: 0, baselineResultId: 'old', ...extra });
const execution = (extra = {}) => ({ actionId: 1, account: 42, gym: 14, stat: 'strength',
  count: 1, energyUsed: 10, fresh: true, at: 612.5, resultId: 'new', reportedGain: '58.65', ...extra });

test('correlated execution is recorded without inventing a final stat', () => {
  const s = createTrainingSettlement(); assert.equal(s.begin(action()), true);
  assert.equal(s.execution(execution()), true); assert.equal(s.status().status, 'execution-observed');
  assert.equal(s.status().reportedGain, '58.65'); assert.equal(s.checkTimeout(29999), false);
});
test('stale and unrelated execution evidence is rejected', () => {
  const s = createTrainingSettlement(); s.begin(action());
  for (const e of [execution({ fresh: false }), execution({ resultId: 'old' }), execution({ at: -1 }),
    execution({ actionId: 2 }), execution({ account: 99 })]) assert.equal(s.execution(e), false);
  assert.equal(s.status().status, 'awaiting-execution');
});
test('contradictory execution or overlapping actions invalidate attribution', () => {
  for (const field of ['stat', 'gym', 'count', 'energyUsed']) {
    const s = createTrainingSettlement(); s.begin(action());
    assert.equal(s.execution(execution({ [field]: field === 'stat' ? 'speed' : 999 })), false);
    assert.equal(s.status().reason, 'execution-conflict');
  }
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution());
  assert.equal(s.begin(action({ actionId: 2, startedAt: 900 })), false);
  assert.equal(s.status().reason, 'overlapping-action');
  const t = createTrainingSettlement(); t.begin(action()); t.execution(execution());
  assert.equal(t.execution(execution({ at: 700, resultId: 'later', reportedGain: '58.66' })), false);
  assert.equal(t.status().reason, 'execution-conflict');
});
test('timeout and account changes fail closed without recurring timers', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution());
  assert.equal(s.checkTimeout(29999.9), false); assert.equal(s.checkTimeout(30000), true);
  assert.equal(s.status().reason, 'timeout');
  const t = createTrainingSettlement(); t.begin(action());
  assert.equal(t.accountChanged(42), false); assert.equal(t.accountChanged(null), true);
  assert.equal(t.status().reason, 'account-changed'); assert.equal(t.execution(execution()), false);
  const u = createTrainingSettlement(); u.begin(action());
  assert.equal(u.execution(execution({ at: 30000 })), false); assert.equal(u.status().reason, 'timeout');
});
test('invalid inputs and mutable snapshots cannot corrupt state', () => {
  const s = createTrainingSettlement(); assert.throws(() => createTrainingSettlement({ timeoutMs: 0 }), /timeout/);
  assert.equal(s.begin(action({ account: 0 })), false); assert.equal(s.begin(action({ beforeInteger: '1e6' })), false);
  assert.equal(s.begin(action()), true); assert.equal(s.execution(execution({ reportedGain: 'Infinity' })), false);
  s.status().status = 'settled'; assert.equal(s.status().status, 'awaiting-execution');
});
