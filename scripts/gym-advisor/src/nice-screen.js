'use strict';

// Offline optimistic profile screening. No recommendation or reachability claim.
const targets = require('./nice-targets');
const solver = require('./nice-solver');
const NAMES = ['strength', 'speed', 'defense', 'dexterity'];
const MAX = targets.MAX_TRAINING_STAT;
const buffer = new ArrayBuffer(8), view = new DataView(buffer);
function up(x) {
  if (x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  view.setFloat64(0, x); view.setBigUint64(0, view.getBigUint64(0) + 1n);
  return view.getFloat64(0);
}

// Match the solver's per-stat eligibility before checking this screen's
// integer-energy indexing requirement. Fractional eligible costs are errors.
function eligibleGyms(gyms, stat) {
  const actions = solver.actions(gyms, stat, false, Number.MAX_VALUE, 1);
  if (actions.some(a => !Number.isSafeInteger(a.cost)))
    throw Error('Eligible gym energy must be a positive safe integer');
  return actions.map(a => a.gym);
}

// The combined happiness-dependent offset is nondecreasing for 0..99999:
// its derivative is at least (8.4 - .023619) * H**.05. The rounded
// multiplier is also nondecreasing; positive factors and clamping preserve this.
// happyUpper must cover the entire modeled sequence, including any restoration.
function envelope({ start, coarse, happyUpper, gyms, stat, perk, horizon, bias, spread, maxWork, maxBytes }) {
  if (!Number.isFinite(start) || start < 0 || start > MAX || typeof coarse !== 'boolean' ||
      !Number.isFinite(happyUpper) || happyUpper < 0 || happyUpper > 99999 ||
      !Number.isSafeInteger(horizon) || horizon < 0 || !Number.isFinite(perk) || perk <= 0 ||
      !Number.isFinite(bias) || bias <= -1 || !Number.isFinite(spread) || spread < 0 ||
      !Array.isArray(gyms) || !NAMES.includes(stat) ||
      !Number.isSafeInteger(maxWork) || maxWork < 0 || !Number.isSafeInteger(maxBytes) || maxBytes < 0)
    throw Error('Invalid envelope inputs');
  if (!Number.isSafeInteger((horizon + 1) * (gyms.length + 1)) ||
      (horizon + 1) * (gyms.length + 1) > maxWork || (horizon + 1) * 8 > maxBytes)
    throw Error('Envelope limit');
  const actions = eligibleGyms(gyms, stat);
  const initial = Math.min(MAX, coarse ? up(start + 1) : up(start));
  const values = new Float64Array(horizon + 1); values[0] = initial;
  for (let e = 1; e <= horizon; e++) {
    let best = values[e - 1];
    if (best < MAX) for (const gym of actions) {
      if (gym.energy > e) continue;
      const x = values[e - gym.energy];
      if (x >= MAX) { best = MAX; break; }
      const g = solver.gain(x, happyUpper, gym, stat, perk);
      if (!g) throw Error('Unsupported gain inputs');
      // Inflate each arithmetic stage to avoid underestimating due to rounding.
      const addition = up(up(g.mean * up(1 + bias)) + up(g.width * spread));
      best = Math.max(best, Math.min(MAX, up(x + addition)));
    }
    values[e] = best;
  }
  return values;
}

function screen({ stats, gyms, happyUpper, perks, horizon, bias, spread, limits }) {
  const keys = ['maxWork', 'maxBytes', 'maxBlocks', 'maxIntervals', 'maxProfiles', 'maxAllocations'];
  if (!limits || keys.some(k => !Number.isSafeInteger(limits[k]) || limits[k] < 0) ||
      !Number.isSafeInteger(horizon) || horizon < 0 || !stats || !perks || !Array.isArray(gyms) ||
      !Number.isFinite(happyUpper) || happyUpper < 0 || happyUpper > 99999 ||
      !Number.isFinite(bias) || bias <= -1 || !Number.isFinite(spread) || spread < 0) throw Error('Invalid screening inputs');
  const account = targets.inspectAccount(stats);
  if (NAMES.some(n => !account.stats[n])) return { status: 'unknown', account, allocations: [] };
  // Estimates include conservative per-entry allowances, not engine heap guarantees.
  let work = 0, bytes = 0, intervalCount = 0, profileCount = 0;
  const groups = {}, envelopes = {};
  function charge(w, b = 0) { work += w; bytes += b; return work <= limits.maxWork && bytes <= limits.maxBytes; }
  const incomplete = reason => ({ status: 'limit', reason, account, groups, allocations: [], work, estimatedBytes: bytes, intervalCount, profileCount });
  for (const name of NAMES) {
    const stat = account.stats[name], byProfile = new Map();
    function add(profile, candidate) {
      const key = `${profile.count69},${profile.count420}`;
      let group = byProfile.get(key);
      if (!group) {
        if (++profileCount > limits.maxProfiles || !charge(1, 128)) return false;
        group = { profile, minEnergy: candidate.minEnergy, candidates: [] }; byProfile.set(key, group);
      }
      if (++intervalCount > limits.maxIntervals || !charge(1, 128)) return false;
      group.candidates.push(candidate); group.minEnergy = Math.min(group.minEnergy, candidate.minEnergy);
      return true;
    }
    groups[name] = [];
    if (!add(stat.profile, { kind: 'unchanged', value: stat.unchanged.value, minEnergy: 0 })) return incomplete('group-limit');
    const integer = BigInt(stat.integer);
    if (!stat.protected && integer < BigInt(MAX)) {
      if (!Number.isFinite(perks[name]) || perks[name] <= 0) return { status: 'unknown', reason: 'perk', account, groups, allocations: [] };
      const cost = (horizon + 1) * (gyms.length + 1);
      const eligibilityWork = gyms.length + 1;
      if (!charge(eligibilityWork)) return incomplete('eligibility-limit');
      if (!eligibleGyms(gyms, name).length) {
        groups[name] = [...byProfile.values()];
        continue;
      }
      if (!Number.isSafeInteger(cost) || !charge(cost - eligibilityWork, (horizon + 1) * 8)) return incomplete('envelope-limit');
      const coarse = stat.unchanged.value.kind === 'coarse';
      const start = coarse ? Number(stat.integer) : Number(stat.unchanged.value.value);
      if (!Number.isFinite(start)) return { status: 'unknown', reason: 'precision', account, groups, allocations: [] };
      const env = envelope({ start, coarse, happyUpper, gyms, stat: name, perk: perks[name], horizon, bias, spread,
        maxWork: cost, maxBytes: (horizon + 1) * 8 });
      envelopes[name] = env;
      const end = Math.min(MAX, Math.floor(env[horizon]) + 1);
      // Reserve space before the generator allocates its boundary and output arrays.
      const availableBytes = Math.max(0, limits.maxBytes - bytes);
      const blockCap = Math.min(limits.maxBlocks, Math.floor(availableBytes / 512));
      const intervalCap = Math.min(limits.maxIntervals - intervalCount, Math.floor(availableBytes / 512));
      const result = targets.generateStatIntervals(stat, { lower: Number(stat.integer), upper: end,
        maxBlocks: blockCap, maxWork: Math.max(0, limits.maxWork - work), maxIntervals: Math.max(0, intervalCap) });
      if (result.status !== 'complete') return incomplete('target-' + (result.reason || result.status));
      if (!charge(result.workEstimate || 0, result.blocks * 2 * 64)) return incomplete('target-limit');
      for (const t of result.intervals) {
        let lo = 0, hi = horizon;
        while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (env[mid] >= t.lower) hi = mid; else lo = mid + 1; }
        if (!charge(Math.ceil(Math.log2(horizon + 2)))) return incomplete('work');
        if (!add(t, { kind: 'interval', lower: t.lower, upper: t.upper, minEnergy: lo })) return incomplete('group-limit');
      }
    }
    groups[name] = [...byProfile.values()];
  }
  const allocations = [], chosen = [];
  function visit(index, n69, n420, energy) {
    if (!charge(1)) return false;
    if (energy > horizon) return true;
    if (index === NAMES.length) {
      if (n69 && n420 && n69 + n420 >= 5) {
        if (allocations.length >= limits.maxAllocations || !charge(1, 96)) return false;
        allocations.push({ profiles: [...chosen], minEnergy: energy });
      }
      return true;
    }
    for (let i = 0; i < groups[NAMES[index]].length; i++) {
      const g = groups[NAMES[index]][i]; chosen.push(i);
      const ok = visit(index + 1, n69 + g.profile.count69, n420 + g.profile.count420, energy + g.minEnergy);
      chosen.pop(); if (!ok) return false;
    }
    return true;
  }
  if (!visit(0, 0, 0, 0)) return incomplete('allocation-limit');
  return { status: 'complete', account, groups, allocations, envelopes, work, estimatedBytes: bytes, intervalCount, profileCount };
}
module.exports = { envelope, screen };
