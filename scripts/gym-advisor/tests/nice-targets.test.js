'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { digitProfile, currentStat, inspectAccount, generateIntervals, generateStatIntervals } = require('../src/nice-targets');
const limits = { maxBlocks: 100000, maxWork: 10000000, maxIntervals: 200000 };
const gen = (lower, upper, extra = {}) => generateIntervals({ lower, upper, ...limits, ...extra });
const native = (value, locked = false) => ({ kind: 'native', value, protected: locked });
const precise = value => ({ kind: 'precise', value, protected: false });
const account = values => Object.fromEntries(['strength', 'speed', 'defense', 'dexterity'].map((k, i) => [k, values[i]]));

test('literal independent occurrences, mixed patterns and complete large digit strings', () => {
  assert.deepEqual(digitProfile('6969420420'), { count69: 2, count420: 2 });
  assert.deepEqual(digitProfile('9007199254740993694206969'), { count69: 3, count420: 1 });
  assert.throws(() => digitProfile('6.9'));
  const a = inspectAccount(account([native('69696969', true), native('420000000000000000000000'), native(0), native(0)]));
  assert.equal(a.qualification, 'detected');
  assert.equal(a.meritAward, 'unverified');
  assert.equal(a.stats.strength.protected, true);
  assert.equal(inspectAccount(account([native('6969696969'), native(0), native(0), native(0)])).qualification, 'not-detected');
  assert.equal(inspectAccount(account([native(6), native(9), native(42), native(0)])).qualification, 'not-detected');
});

test('unknown and invalid values never become negative results; known positive remains detected', () => {
  for (const value of [NaN, Infinity, -1, 1.5, 9007199254740992, '69k', '6,900', '1e6', '01', '', null]) {
    assert.equal(currentStat(native(value)), null);
    assert.equal(inspectAccount(account([native(value), native(0), native(0), native(0)])).qualification, 'unknown');
  }
  for (const value of [1.25, '1.', '.5', '-1', '1e3', '1.2k']) assert.equal(currentStat(precise(value)), null);
  assert.equal(inspectAccount(account([native('69696969'), native(420), null, native(0)])).qualification, 'detected');
});

test('coarse and precise unchanged candidates retain supplied precision and protection', () => {
  const coarse = currentStat(native('900719925474099369'));
  assert.deepEqual(coarse.unchanged.value, { kind: 'coarse', lower: '900719925474099369', upperExclusive: '900719925474099370' });
  const p = currentStat(precise('6969.12345678901234567890'));
  assert.deepEqual(p.unchanged.value, { kind: 'precise', value: '6969.12345678901234567890' });
  assert.equal(generateStatIntervals(currentStat(native(6900, true)), { lower: 0, upper: 7000, ...limits }).status, 'protected');
  assert.equal(generateStatIntervals(currentStat(native(6969)), { lower: 6969, upper: 7000, ...limits }).status, 'complete');
  assert.deepEqual(generateStatIntervals(p, { lower: 0, upper: 6970, ...limits }).range, [6969, 6970]);
  assert.deepEqual(generateStatIntervals(p, { lower: 0, upper: 6000, ...limits }).range, [6000, 6000]);
});

test('repeated and intersecting occurrence blocks, clipping and merging', () => {
  assert.deepEqual(gen(6900, 7000).intervals, [
    { lower: 6900, upper: 6969, count69: 1, count420: 0 },
    { lower: 6969, upper: 6970, count69: 2, count420: 0 },
    { lower: 6970, upper: 7000, count69: 1, count420: 0 }
  ]);
  assert.deepEqual(gen(6969.25, 6970.5).intervals, [
    { lower: 6969.25, upper: 6970, count69: 2, count420: 0 },
    { lower: 6970, upper: 6970.5, count69: 1, count420: 0 }
  ]);
  assert.deepEqual(gen(0, 10).intervals, [{ lower: 0, upper: 10, count69: 0, count420: 0 }]);
  assert.deepEqual(gen(42068, 42071).intervals, [
    { lower: 42068, upper: 42069, count69: 0, count420: 1 },
    { lower: 42069, upper: 42070, count69: 1, count420: 1 },
    { lower: 42070, upper: 42071, count69: 0, count420: 1 }
  ]);
  assert.deepEqual(gen(99, 99).intervals, []);
});

// Deliberately independent: inspect every integer's decimal text, not occurrence blocks.
function oracle(lo, hi) {
  const result = [];
  for (let n = Math.floor(lo); n < hi; n++) {
    const digits = String(n);
    const count69 = [...digits.matchAll(/(?=69)/g)].length;
    const count420 = [...digits.matchAll(/(?=420)/g)].length;
    const lower = Math.max(n, lo), upper = Math.min(n + 1, hi), prev = result.at(-1);
    if (prev && prev.count69 === count69 && prev.count420 === count420) prev.upper = upper;
    else result.push({ lower, upper, count69, count420 });
  }
  return result;
}

test('interval sweep equals independent enumeration on varied deterministic ranges', () => {
  const ranges = [[0, 100000], [6890, 7010], [41990, 42080], [69419, 69430],
    [419999, 420100], [999990, 1000020], [6941990, 6942020], [49990000, 50000000],
    [420.2, 700.4], [6968.5, 6971.25]];
  let seed = 123456789;
  for (let i = 0; i < 120; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const lo = seed % 49999000;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    ranges.push([lo, lo + 1 + seed % 1000]);
  }
  for (const [lo, hi] of ranges) {
    const result = gen(lo, hi);
    assert.equal(result.status, 'complete', `${lo}..${hi}`);
    assert.deepEqual(result.intervals, oracle(lo, hi), `${lo}..${hi}`);
  }
});

test('domain and explicit computation and output limits', () => {
  assert.deepEqual(gen(49999999, 50000002).range, [49999999, 50000000]);
  assert.equal(gen(49999999, 50000002).domainClipped, true);
  assert.equal(gen(50000000, 50000001).intervals.length, 0);
  assert.equal(generateStatIntervals(currentStat(native(50000000)), { lower: 0, upper: 50000001, ...limits }).status, 'outside-domain');
  assert.equal(generateStatIntervals(currentStat(native('9007199254740993')), { lower: 0, upper: 100, ...limits }).status, 'outside-domain');
  for (const [opts, reason] of [[{ maxBlocks: 0 }, 'blocks'], [{ maxWork: 0 }, 'work'], [{ maxIntervals: 0 }, 'intervals']]) {
    const r = gen(6900, 7000, opts);
    assert.equal(r.status, 'limit');
    assert.equal(r.reason, reason);
    assert.deepEqual(r.intervals, []);
  }
  assert.throws(() => gen(2, 1));
  assert.throws(() => gen(0, 1, { maxWork: Infinity }));
});
