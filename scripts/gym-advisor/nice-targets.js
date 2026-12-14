'use strict';

// Isolated digit-profile component; no training reachability or merit-award verification.
const STAT_NAMES = ['strength', 'speed', 'defense', 'dexterity'];
const MAX_TRAINING_STAT = 50000000;

function digitProfile(digits) {
  if (typeof digits !== 'string' || !/^(0|[1-9]\d*)$/.test(digits)) throw Error('Invalid integer digits');
  let count69 = 0, count420 = 0;
  for (let i = 0; i < digits.length; i++) {
    if (digits.startsWith('69', i)) count69++;
    if (digits.startsWith('420', i)) count420++;
  }
  return { count69, count420 };
}

// kind: native = floored safe integer; precise = verified complete decimal string.
function currentStat(input) {
  if (!input || typeof input !== 'object' || typeof input.protected !== 'boolean') return null;
  let integer, value;
  if (input.kind === 'native' && typeof input.value === 'number' &&
      Number.isSafeInteger(input.value) && input.value >= 0) {
    integer = String(input.value);
    value = { kind: 'coarse', lower: integer, upperExclusive: (BigInt(integer) + 1n).toString() };
  } else if (input.kind === 'native' && typeof input.value === 'string' && /^(0|[1-9]\d*)$/.test(input.value)) {
    integer = input.value;
    value = { kind: 'coarse', lower: integer, upperExclusive: (BigInt(integer) + 1n).toString() };
  } else if (input.kind === 'precise' && typeof input.value === 'string' &&
      /^(0|[1-9]\d*)(\.\d+)?$/.test(input.value)) {
    integer = input.value.split('.')[0];
    value = { kind: 'precise', value: input.value };
  } else return null;
  const profile = digitProfile(integer);
  return { integer, profile, protected: input.protected, unchanged: { value, profile } };
}

function inspectAccount(stats) {
  const result = {}, total = { count69: 0, count420: 0 };
  let unknown = false;
  for (const name of STAT_NAMES) {
    const stat = currentStat(stats && stats[name]);
    result[name] = stat;
    if (!stat) { unknown = true; continue; }
    total.count69 += stat.profile.count69;
    total.count420 += stat.profile.count420;
  }
  const detected = total.count69 > 0 && total.count420 > 0 && total.count69 + total.count420 >= 5;
  return { stats: result, knownCounts: total, qualification: detected ? 'detected' : unknown ? 'unknown' : 'not-detected',
    meritAward: 'unverified' };
}

// All limits are mandatory. Work counts blocks, sort comparisons, event processing
// and interval attempts. The preflight estimate is not a CPU-time prediction.
function generateIntervals({ lower, upper, maxBlocks, maxWork, maxIntervals }) {
  if (![lower, upper].every(Number.isFinite) || lower < 0 || upper < lower ||
      ![maxBlocks, maxWork, maxIntervals].every(n => Number.isSafeInteger(n) && n >= 0))
    throw Error('Invalid range or limits');
  const lo = Math.min(lower, MAX_TRAINING_STAT), hi = Math.min(upper, MAX_TRAINING_STAT);
  const domainClipped = upper > MAX_TRAINING_STAT || lower > MAX_TRAINING_STAT;
  const base = { requested: [lower, upper], range: [lo, hi], domainClipped };
  if (lo === hi) return { ...base, status: 'complete', intervals: [], blocks: 0, workEstimate: 0 };
  const descriptors = [];
  let blocks = 0;
  for (const [pattern, length, type] of [[69, 2, 0], [420, 3, 1]]) {
    for (let width = 1; pattern * width < hi; width *= 10) {
      const period = 10 ** length * width, offset = pattern * width;
      const first = Math.max(0, Math.floor((lo - offset - width) / period) + 1);
      const last = Math.ceil((hi - offset) / period) - 1;
      const count = Math.max(0, last - first + 1);
      if (count) { descriptors.push({ width, period, offset, first, last, type }); blocks += count; }
    }
  }
  const boundaries = blocks * 2;
  const workEstimate = blocks + boundaries * (Math.ceil(Math.log2(Math.max(2, boundaries))) + 2) + 2;
  if (blocks > maxBlocks || workEstimate > maxWork)
    return { ...base, status: 'limit', reason: blocks > maxBlocks ? 'blocks' : 'work', intervals: [], blocks, workEstimate };
  const events = [];
  for (const d of descriptors) for (let i = d.first; i <= d.last; i++) {
    const start = d.offset + i * d.period, end = start + d.width;
    events.push({ x: Math.max(lo, start), type: d.type, delta: 1 });
    events.push({ x: Math.min(hi, end), type: d.type, delta: -1 });
  }
  let work = blocks;
  const exhausted = {};
  const charge = () => { if (++work > maxWork) throw exhausted; };
  try {
    events.sort((a, b) => { charge(); return a.x - b.x; });
  } catch (error) {
    if (error !== exhausted) throw error;
    return { ...base, status: 'limit', reason: 'work', intervals: [], blocks, workEstimate, work: maxWork };
  }
  const intervals = [], counts = [0, 0];
  let at = lo, i = 0;
  function append(end) {
    charge();
    if (end <= at) return true;
    const previous = intervals[intervals.length - 1];
    if (previous && previous.count69 === counts[0] && previous.count420 === counts[1]) previous.upper = end;
    else {
      if (intervals.length >= maxIntervals) return false;
      intervals.push({ lower: at, upper: end, count69: counts[0], count420: counts[1] });
    }
    at = end;
    return true;
  }
  try {
    while (i < events.length) {
      const x = events[i].x;
      if (!append(x)) return { ...base, status: 'limit', reason: 'intervals', intervals: [], blocks, workEstimate, work };
      while (i < events.length && events[i].x === x) {
        charge();
        counts[events[i].type] += events[i].delta;
        i++;
      }
    }
    if (!append(hi)) return { ...base, status: 'limit', reason: 'intervals', intervals: [], blocks, workEstimate, work };
  } catch (error) {
    if (error !== exhausted) throw error;
    return { ...base, status: 'limit', reason: 'work', intervals: [], blocks, workEstimate, work: maxWork };
  }
  return { ...base, status: 'complete', intervals, blocks, workEstimate, work };
}

// Candidates begin at the current integer, retaining its whole digit-profile cell.
// This is an over-approximation, not a claim that every point is forward reachable.
function generateStatIntervals(stat, options) {
  if (!stat || !stat.profile || typeof stat.integer !== 'string' || typeof stat.protected !== 'boolean')
    throw Error('Invalid current stat');
  if (!options || !Number.isFinite(options.lower) || !Number.isFinite(options.upper) ||
      options.lower < 0 || options.upper < options.lower) throw Error('Invalid range');
  if (stat.protected) return { status: 'protected', intervals: [] };
  if (BigInt(stat.integer) >= BigInt(MAX_TRAINING_STAT)) return { status: 'outside-domain', intervals: [] };
  return generateIntervals({ ...options, lower: Math.min(options.upper, Math.max(options.lower, Number(stat.integer))) });
}

module.exports = { digitProfile, currentStat, inspectAccount, generateIntervals, generateStatIntervals, MAX_TRAINING_STAT };
