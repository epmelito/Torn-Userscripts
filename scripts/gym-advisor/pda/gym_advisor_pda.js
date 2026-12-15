// ==UserScript==
// @name         Likidy's Gym Advisor (PDA)
// @namespace    local.torn.gym.ratio.pda
// @version      0.8.1
// @description  Gym training advisor with stat ratios, gain estimates, membership alerts, train-count autofill and war stacking protection.
// @match        https://www.torn.com/gym.php*
// @match        https://torn.com/gym.php*
// @match        https://www.torn.com/loader.php?sid=gym*
// @match        https://www.torn.com/loader2.php?sid=gym*
// @grant        none
// @run-at       document-end
// ==/UserScript==
 
(() => {
  'use strict';
 
  if (window.__likidyGymPdaV050) return;
  window.__likidyGymPdaV050 = true;
 
  // BEGIN GENERATED NICE ENGINE
  function createNiceRuntime() {
    const factories = {
      './nice-targets': (module, require) => {
        ﻿'use strict';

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
      },
      './nice-solver': (module, require) => {
        'use strict';

        // Experimental offline numerical core. No production recommendation or gameplay integration.
        const finite = Number.isFinite;
        const contains = (targets, x) => targets.some(([lo, hi]) => x >= lo && x < hi);

        function uniformGain(x, mean, width) {
          if (![x, mean, width].every(finite) || width < 0 || mean < 0) throw Error('Invalid gain');
          if (width === 0) return [{ lo: x + mean, hi: x + mean, p: 1 }];
          const lo = mean - width, hi = mean + width;
          const tail = Math.max(0, -lo) / (2 * width);
          const result = [];
          if (tail) result.push({ lo: x, hi: x, p: tail });
          result.push({ lo: x + Math.max(0, lo), hi: x + hi, p: 1 - tail });
          return result;
        }

        // One value per cell, piecewise constant. Exact integration of that approximation.
        function prefix(values) {
          const sums = new Float64Array(values.length + 1);
          for (let i = 0; i < values.length; i++) sums[i + 1] = sums[i] + values[i];
          return sums;
        }
        function expectation(values, sums, lo, hi, outside) {
          const n = values.length;
          if (lo === hi) {
            const i = Math.floor(lo);
            return i >= 0 && i < n ? values[i] : outside;
          }
          function integral(t) {
            if (t <= 0) return t * outside;
            if (t >= n) return sums[n] + (t - n) * outside;
            const i = Math.floor(t);
            return sums[i] + (t - i) * values[i];
          }
          // Avoid cancellation for intervals entirely inside one cell.
          const i = Math.floor(lo);
          if (i === Math.floor(hi)) return i >= 0 && i < n ? values[i] : outside;
          return (integral(hi) - integral(lo)) / (hi - lo);
        }

        function solve({ start, base, end, step, budget, unit, targets, actions, transition,
          terminalCost, outsideCost, objective = 'cost', maxCells, maxWork, maxBytes, inspectActions = false }) {
          const cells = Math.round((end - base) / step), rows = Math.round(budget / unit) + 1;
          const aligned = x => Math.abs((x - base) / step - Math.round((x - base) / step)) < 1e-7;
          if (![maxCells, maxWork, maxBytes].every(n => Number.isSafeInteger(n) && n > 0) ||
              typeof transition !== 'function' || typeof terminalCost !== 'function' ||
              ![start, base, end, step, budget, unit, outsideCost].every(finite) || step <= 0 || unit <= 0 ||
              budget < 0 || start < base || start >= end || end <= base || !Number.isSafeInteger(cells) || cells < 1 || !Number.isSafeInteger(rows) || !aligned(end) ||
              Math.abs((rows - 1) * unit - budget) > 1e-9 || outsideCost < 0 ||
              !Array.isArray(targets) || !targets.length || targets.some(t => !Array.isArray(t) || t.length !== 2 || !t.every(finite) ||
                t[0] < base || t[1] > end || t[0] >= t[1] || !t.every(aligned)) ||
              !Array.isArray(actions) || !actions.length || actions.some(a => !a || !finite(a.cost) || a.cost <= 0 ||
                !Number.isInteger(a.cost / unit)) || !['cost', 'reference'].includes(objective)) throw Error('Invalid grid or actions');
          if (contains(targets, start)) return { status: 'qualified', p: 1, score: 0, spent: 0, action: null };
          const workBound = cells * rows * actions.length + actions.length * (inspectActions ? 2 : 1);
          // Four Float64 metric arrays and four prefix arrays per row. Excludes JS object overhead.
          const arrayByteBound = rows * (2 * cells + 1) * 4 * Float64Array.BYTES_PER_ELEMENT;
          if (cells * rows > maxCells || workBound > maxWork || arrayByteBound > maxBytes)
            return { status: 'limit', action: null, workBound, arrayByteBound };
          const table = [], last = Math.max(...targets.map(t => t[1]));
          let evaluated = 0;
          // Metric columns: ranking surrogate, modeled completion, actual modeled training spend, out-of-grid probability.
          const terminal = (x, rem) => {
            if (contains(targets, x)) return [0, 1, 0, 0];
            const cost = terminalCost(x, rem);
            if (!finite(cost) || cost < 0) throw Error('Invalid terminal assumption');
            return [cost, 0, 0, 0];
          };
          function evaluate(x, b, a) {
            evaluated++;
            const child = table[b - a.cost / unit];
            const dist = transition(x, (rows - 1 - b) * unit, a);
            if (!dist.length || dist.some(d => ![d.lo, d.hi, d.p].every(finite) || d.lo < x || d.hi < d.lo || d.p < 0) ||
                Math.abs(dist.reduce((s, d) => s + d.p, 0) - 1) > 1e-9) throw Error('Invalid transition');
            const v = [a.cost, 0, a.cost, 0];
            for (const d of dist) {
              let lo = (d.lo - base) / step, hi = (d.hi - base) / step;
              if (d.lo === d.hi) {
                // Snap only exact supplied boundaries, not nearby stat values.
                if (d.lo === end || targets.some(t => t.includes(d.lo))) lo = hi = Math.round(lo);
              }
              // Exact target check for deterministic atoms, including half-open boundaries.
              if (d.lo === d.hi && contains(targets, d.lo)) { v[1] += d.p; continue; }
              for (let k = 0; k < 4; k++) v[k] += d.p * expectation(child.v[k], child.s[k], lo, hi,
                k === 0 ? (objective === 'reference' ? b * unit - a.cost : outsideCost) : k === 3 ? 1 : 0);
            }
            v[1] = Math.max(0, Math.min(1, v[1]));
            v[3] = Math.max(0, Math.min(1, v[3]));
            return v;
          }
          function best(x, b) {
            if (contains(targets, x) || b === 0 || x >= last) return { v: terminal(x, b * unit), action: null };
            let chosen = null;
            for (const a of actions) {
              if (a.cost > b * unit) continue;
              const v = evaluate(x, b, a);
              // Reference mode reproduces the research's conditional probability-first objective.
              // Cost mode uses a supplied terminal-cost assumption; not eventual completion cost.
              const better = !chosen || (objective === 'reference'
                ? v[1] > chosen.v[1] + 1e-7 || (Math.abs(v[1] - chosen.v[1]) <= 1e-7 && v[0] < chosen.v[0] - 1e-5)
                : v[0] < chosen.v[0] - 1e-9 || (Math.abs(v[0] - chosen.v[0]) <= 1e-9 && v[1] > chosen.v[1] + 1e-9));
              if (better) chosen = { v, action: a };
            }
            return chosen || { v: terminal(x, b * unit), action: null };
          }
          for (let b = 0; b < rows; b++) {
            const v = Array.from({ length: 4 }, () => new Float64Array(cells));
            for (let i = 0; i < cells; i++) {
              const result = best(base + (i + 0.5) * step, b).v;
              for (let k = 0; k < 4; k++) v[k][i] = result[k];
            }
            table.push({ v, s: v.map(prefix) });
          }
          const root = best(start, rows - 1); // actual starting stat, not the cell centre
          // Optional root-only diagnostics use the same already-built continuation table.
          const rootActions = inspectActions ? actions.filter(a => a.cost <= budget && start < last).map(action => {
            const [score, p, spent, outsideProbability] = evaluate(start, rows - 1, action);
            return { action, score, p, spent, outsideProbability };
          }) : undefined;
          const tableBytes = table.reduce((n, r) => n + [...r.v, ...r.s].reduce((s, a) => s + a.byteLength, 0), 0);
          return { status: root.action && root.v[1] > 0 ? 'evaluated' : 'no-modeled-hit',
            action: root.v[1] > 0 ? root.action : null,
            // Zero-hit cost candidates are diagnostic only; not verified alternative targets.
            ...(objective === 'cost' && root.action && root.v[1] === 0 ? { unverifiedCostAction: root.action } : {}),
            ...(inspectActions ? { rootActions } : {}), score: root.v[0], p: root.v[1], spent: root.v[2],
            outsideProbability: root.v[3], cells, rows, evaluated, workBound, arrayByteBound, tableBytes };
        }


        const CONSTANTS = { strength: [1600, 1700, 700], speed: [1600, 2000, 1350],
          defense: [2100, -600, 1500], dexterity: [1800, 1500, 1000] };
        const MAX_STAT = 50e6;

        function gain(stat, happy, gym, key, perk) {
          if (!Object.hasOwn(CONSTANTS, key) || !finite(stat) || stat < 0 || stat > MAX_STAT ||
              !finite(happy) || happy < 0 || happy > 99999 || !gym ||
              !finite(gym.energy) || gym.energy <= 0 || !finite(gym.dots?.[key]) ||
              gym.dots[key] <= 0 || !finite(perk) || perk <= 0) return null;
          const [a, b, c] = CONSTANTS[key];
          const log = Math.round(Math.log(1 + happy / 250) * 10000) / 10000;
          const multiplier = Math.round((1 + 0.07 * log) * 10000) / 10000;
          const factor = gym.dots[key] * gym.energy * perk / 200000;
          const mean = Math.max(0, (stat * multiplier + 8 * happy ** 1.05 +
            (1 - (happy / 99999) ** 2) * a + b) * factor), width = c * factor;
          return finite(mean) && finite(width) ? { mean, width } : null;
        }

        function happyLoss(energy) {
          return [4, 5, 6].reduce((sum, n) => sum + Math.round(energy * n / 10), 0) / 3;
        }

        // Conditional on mean happiness depletion, not a full uncertainty envelope.
        function project(range, happy, gym, key, perk, count, bias = 0, spread = 1) {
          if (!Array.isArray(range) || range.length !== 2 || !range.every(finite) ||
              range[0] < 0 || range[0] > range[1] || !Number.isInteger(count) || count < 1 ||
              !finite(bias) || bias <= -1 || !finite(spread) || spread < 0) return null;
          let [lo, hi] = range;
          for (let i = 0; i < count; i++) {
            const low = gain(lo, happy, gym, key, perk), high = gain(hi, happy, gym, key, perk);
            if (!low || !high) return null;
            lo += Math.max(0, low.mean * (1 + bias) - low.width * spread);
            hi += high.mean * (1 + bias) + high.width * spread;
            happy = Math.max(0, happy - happyLoss(gym.energy));
          }
          return { range: [lo, hi], happy };
        }

        function actions(gyms, key, restricted, budget, maxBatch = 3) {
          if (restricted !== false || !Array.isArray(gyms) || !Object.hasOwn(CONSTANTS, key) ||
              !finite(budget) || budget < 0 || !Number.isSafeInteger(maxBatch) || maxBatch < 1) return [];
          return gyms.flatMap(gym => {
            if (!gym || gym.available !== true || !finite(gym.energy) || gym.energy <= 0 ||
                !finite(gym.dots?.[key]) || gym.dots[key] <= 0) return [];
            return Array.from({ length: Math.min(maxBatch, Math.floor(budget / gym.energy)) },
              (_, i) => ({ gym, count: i + 1, cost: gym.energy * (i + 1) }));
          });
        }

        // Experimental exact-start adapter. Explicit grid, costs and limits are required.
        // A positive modeled hit is not a production-ready recommendation.
        function plan({ state, targets, gyms, stat, perk, restricted, budget, available,
          base, end, step, unit, terminalCost, outsideCost, objective = 'cost',
          bias = 0, spread = 1, maxCells, maxWork, maxBytes, inspectActions = false }) {
          if (!state || !finite(state.stat) || state.stat < 0 || state.stat > MAX_STAT ||
              !finite(state.happy) || state.happy < 0 || state.happy > 99999 ||
              !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 ||
              typeof restricted !== 'boolean' || !Array.isArray(gyms) ||
              !finite(base) || base < 0 || !finite(end) || end > MAX_STAT ||
              !finite(budget) || budget < 0 || !finite(available) || available < 0 ||
              !finite(bias) || bias <= -1 || !finite(spread) || spread < 0)
            return { status: 'invalid-input', action: null };
          if (!Array.isArray(targets) || !targets.length || targets.some(t => !Array.isArray(t) ||
              t.length !== 2 || !t.every(finite) || t[0] >= t[1]))
            return { status: 'invalid-input', action: null };
          if (contains(targets, state.stat))
            return { status: 'qualified', p: 1, score: 0, spent: 0, action: null, affordable: false };
          const pool = actions(gyms, stat, restricted, budget, 1);
          if (!pool.length) return { status: 'no-eligible-action', action: null };
          const result = solve({ start: state.stat, targets, actions: pool,
            base, end, step, unit, budget, terminalCost, outsideCost, objective, maxCells, maxWork, maxBytes, inspectActions,
            transition(x, spent, a) {
              // Matched reference approximation, not exact for mixed gym histories.
              const g = gain(x, Math.max(0, state.happy - 0.5 * spent), a.gym, stat, perk);
              if (!g) throw Error('Unsupported gain model state');
              return uniformGain(x, g.mean * (1 + bias), g.width * spread);
            }
          });
          return { ...result, affordable: !!result.action && result.action.cost <= available,
            assumptions: { happinessPerEnergy: 0.5, objective, gainDistribution: 'uniform', bias, spread } };
        }
        // Conditional bounds only: supplied happiness bounds must cover every modeled
        // recovery train, and all eligible gyms must be included. No reachability proof.
        function prepareRecoveryScreen({ happiness, gyms, stat, perk, currentTarget, laterTargets, maxIntervals, maxGyms, bias = 0, spread = 1 }) {
          const interval = t => Array.isArray(t) && t.length === 2 && t.every(finite) && t[0] >= 0 && t[0] < t[1];
          if (!Array.isArray(happiness) || happiness.length !== 2 || !happiness.every(finite) ||
              happiness[0] < 0 || happiness[1] > 99999 || happiness[0] > happiness[1] ||
              !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 || !interval(currentTarget) ||
              !finite(bias) || bias <= -1 || !finite(spread) || spread < 0 ||
              !Array.isArray(laterTargets) || !laterTargets.every(interval) || !Array.isArray(gyms) ||
              !Number.isSafeInteger(maxIntervals) || maxIntervals < 1 || laterTargets.length + 1 > maxIntervals ||
              !Number.isSafeInteger(maxGyms) || maxGyms < 1 || gyms.length > maxGyms) throw Error('Invalid recovery inputs');
          const eligible = actions(gyms, stat, false, Number.MAX_SAFE_INTEGER, 1);
          if (!eligible.length) throw Error('No eligible recovery gyms');
          const [a, b, c] = CONSTANTS[stat];
          const [hmin, hmax] = happiness;
          const multiplier = h => Math.round((1 + .07 * (Math.round(Math.log(1 + h / 250) * 10000) / 10000)) * 10000) / 10000;
          const minMultiplier = multiplier(hmin), maxMultiplier = multiplier(hmax);
          // Bound each term independently, including the decreasing A term. Clamp the
          // mean before adding the random half-width, as the maintained gain model does.
          const minOffset = 8 * hmin ** 1.05 + a * (1 - (hmax / 99999) ** 2) + b;
          const maxOffset = 8 * hmax ** 1.05 + a * (1 - (hmin / 99999) ** 2) + b;
          const minFactor = Math.min(...eligible.map(({ gym }) => gym.dots[stat] * gym.energy * perk / 200000));
          const maxFactorPerEnergy = Math.max(...eligible.map(({ gym }) => gym.dots[stat] * perk / 200000));
          const minEnergy = Math.min(...eligible.map(({ cost }) => cost));
          if (![minOffset, maxOffset, minFactor, maxFactorPerEnergy, minEnergy].every(finite) ||
              minFactor <= 0 || maxFactorPerEnergy <= 0) throw Error('Invalid gain bound');
          const targets = [currentTarget, ...laterTargets].map(([lo, hi]) => {
            // Before first reaching lo, every train starts below lo. Using lo as the
            // stat ceiling is tighter than MAX_STAT, even for the final crossing train.
            const rate = lo <= MAX_STAT ? (Math.max(0, lo * maxMultiplier + maxOffset) * (1 + bias) + c * spread) * maxFactorPerEnergy : null;
            if (rate !== null && (!finite(rate) || rate <= 0)) throw Error('Invalid gain bound');
            return { lo, hi, rate };
          });
          return x => {
            if (!finite(x) || x < 0 || x > MAX_STAT) return { status: 'outside-model', intervals: [], minimumEnergyLowerBound: null };
            const minGain = Math.max(0, Math.max(0, x * minMultiplier + minOffset) * (1 + bias) - c * spread) * minFactor;
            if (!finite(minGain)) throw Error('Invalid minimum gain bound');
            let minimumEnergyLowerBound = null;
            const intervals = targets.map(({ lo, hi, rate }) => {
              let status, energyLowerBound = null;
              if (x >= lo && x < hi) { status = 'qualified'; energyLowerBound = 0; }
              else if (x >= hi) status = 'passed';
              else if (rate === null) status = 'outside-model';
              else {
                // Numerical slack weakens the bounds rather than making an exclusion
                // stronger. This is not a formal floating-point interval proof.
                const slack = 1e-12 * Math.max(1, Math.abs(x), Math.abs(lo), Math.abs(hi), minGain);
                if (x + minGain - slack >= hi) status = 'skipped-next-train';
                else {
                  status = 'unresolved';
                  energyLowerBound = Math.max(minEnergy, Math.max(0, lo - x - slack) / (rate * (1 + 1e-12)));
                }
              }
              if (energyLowerBound !== null) minimumEnergyLowerBound = minimumEnergyLowerBound === null
                ? energyLowerBound : Math.min(minimumEnergyLowerBound, energyLowerBound);
              return { target: [lo, hi], status, energyLowerBound, maxGainPerEnergy: rate };
            });
            return { status: 'screened', minNextGain: minGain, intervals, minimumEnergyLowerBound };
          };
        }

        // Experimental ranking assumption, not an estimate of eventual expenditure.
        // Only the supplied supported recovery targets contribute calculated bounds.
        // A positive explicit charge is required if no such bound can be established.
        // The planner's outsideCost remains a separate explicit assumption.
        function prepareRecoveryCost(screen, { multiplier, unresolvedCost }) {
          if (typeof screen !== 'function' || !finite(multiplier) || multiplier < 1 ||
              !finite(unresolvedCost) || unresolvedCost <= 0) throw Error('Invalid recovery cost assumptions');
          return x => {
            const { minimumEnergyLowerBound } = screen(x);
            if (minimumEnergyLowerBound === null) return unresolvedCost;
            const cost = minimumEnergyLowerBound * multiplier;
            if (!finite(cost) || cost < 0) throw Error('Invalid recovery score');
            return cost;
          };
        }

        // Historical experimental stress cases, not a probability mixture or game bounds.
        const STRESS_CASES = Object.freeze([
          Object.freeze({ name: 'nominal', bias: 0, spread: 1 }),
          Object.freeze({ name: 'negative-bias', bias: -.003, spread: 1 }),
          Object.freeze({ name: 'positive-bias', bias: .003, spread: 1 }),
          Object.freeze({ name: 'increased-variation', bias: 0, spread: 2 })
        ]);

        // Closed enclosing range for one train, at observed starting happiness.
        // Stat monotonicity follows from positive multiplier and nonnegative clamp.
        // Using the upper endpoint of [n,n+1) is deliberately conservative.
        function oneTrainEnvelope(range, happy, action, stat, perk, { bias, spread }) {
          const low = gain(range[0], happy, action.gym, stat, perk);
          const high = gain(range[1], happy, action.gym, stat, perk);
          if (!low || !high) return null;
          const lo = range[0] + Math.max(0, low.mean * (1 + bias) - low.width * spread);
          const hi = range[1] + high.mean * (1 + bias) + high.width * spread;
          // Weaken the bound for floating-point rounding; not formal interval arithmetic.
          if (!finite(lo) || !finite(hi)) return null;
          const slack = 1e-12 * Math.max(1, Math.abs(lo), Math.abs(hi));
          return [Math.max(range[0], lo - slack), hi + slack];
        }

        // Coverage of the whole interval, not just endpoint membership.
        function covers(targets, lo, hi, upperIncluded) {
          let frontier = lo;
          for (const [a, b] of targets) {
            if (b <= frontier) continue;
            if (a > frontier) return false;
            frontier = b;
            if (upperIncluded ? frontier > hi : frontier >= hi) return true;
          }
          return false;
        }

        // Experimental validation layer. No production readiness result. Limits and
        // tolerances are supplied by the offline evaluation, not user settings.
        function validatePlan(opts) {
          const { state, targets, gyms, stat, perk, restricted, budget, available, base, end, step, unit,
            maxCells, maxWork, maxBytes, maxTotalWork, maxIntervals, maxGyms, recoveryTargets,
            recoveryAssumptions, tolerances } = opts;
          const invalid = () => ({ status: 'invalid-input', action: null });
          const interval = t => Array.isArray(t) && t.length === 2 && t.every(finite) && t[0] >= 0 && t[0] < t[1];
          const coarse = state && Object.hasOwn(state, 'statFloor');
          if (!state || (coarse && Object.hasOwn(state, 'stat')) ||
              (coarse ? !Number.isSafeInteger(state.statFloor) || state.statFloor < 0 || state.statFloor + 1 > MAX_STAT
                : !finite(state.stat) || state.stat < 0 || state.stat > MAX_STAT) ||
              !finite(state.happy) || state.happy < 0 || state.happy > 99999 ||
              !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 || typeof restricted !== 'boolean' ||
              !finite(budget) || budget < 0 || !finite(available) || available < 0 ||
              !Array.isArray(gyms) || !Number.isSafeInteger(maxGyms) || maxGyms < 1 || gyms.length > maxGyms ||
              !Array.isArray(targets) || !targets.length || !targets.every(interval) ||
              !Array.isArray(recoveryTargets) || !recoveryTargets.every(interval) ||
              !Number.isSafeInteger(maxIntervals) || maxIntervals < 1 || targets.length + recoveryTargets.length > maxIntervals ||
              !Array.isArray(recoveryAssumptions) || !recoveryAssumptions.length ||
              recoveryAssumptions.some(a => !a || !finite(a.multiplier) || a.multiplier < 1 ||
                !finite(a.unresolvedCost) || a.unresolvedCost <= 0 || !finite(a.outsideCost) || a.outsideCost <= 0) ||
              !tolerances || !['completion', 'score', 'spent'].every(k => finite(tolerances[k]) && tolerances[k] >= 0) ||
              tolerances.completion > 1 || ![maxCells, maxWork, maxBytes, maxTotalWork].every(n => Number.isSafeInteger(n) && n > 0)) return invalid();
          const sorted = targets.map(t => [...t]).sort((a,b) => a[0]-b[0]);
          const range = coarse ? [state.statFloor, state.statFloor + 1] : [state.stat, state.stat];
          if (covers(sorted, ...range, !coarse)) return { status: 'qualified', action: null, range };
          if (coarse && sorted.some(([lo,hi]) => range[0] < hi && range[1] > lo))
            return { status: 'precision-needed', reason: 'possible-existing-qualification', action: null, range };
          const eligible = actions(gyms, stat, restricted, budget, 1);
          if (!eligible.length) return { status: 'no-eligible-action', action: null, range };
          // Coarse inputs: a sufficient, deliberately narrow fast path. No distribution
          // over hidden fractions and no claim about an optimal multistep policy.
          if (coarse) {
            const candidates = eligible.map(action => {
              const ranges = STRESS_CASES.map(s => oneTrainEnvelope(range, state.happy, action, stat, perk, s));
              const supported = ranges.every(r => r && r[1] <= MAX_STAT && covers(sorted, ...r, true));
              return { action, ranges, supported };
            });
            const minCost = Math.min(...eligible.map(a => a.cost));
            const chosen = candidates.find(c => c.supported && c.action.cost === minCost);
            // Even the cheapest one-train action only establishes a sufficient modeled
            // path; it says nothing about unmodeled gains, actual merit or future state.
            return { status: chosen ? 'interval-supported' : 'precision-needed',
              action: chosen?.action ?? null, affordable: !!chosen && chosen.action.cost <= available,
              range, candidates, scenarios: STRESS_CASES };
          }
          if (![base, end, step, unit].every(finite) || base < 0 || end > MAX_STAT || end <= base ||
              state.stat < base || state.stat >= end || step <= 0 || unit <= 0) return invalid();
          const aligned = (x, dx) => Math.abs((x-base)/dx-Math.round((x-base)/dx)) < 1e-7;
          if (!aligned(end,step) || targets.some(t => t[0] < base || t[1] > end || !t.every(x=>aligned(x,step))) ||
              Math.abs(budget/unit-Math.round(budget/unit)) > 1e-9 || eligible.some(a=>!Number.isInteger(a.cost/unit))) return invalid();
          const rows = Math.round(budget / unit) + 1, cells = Math.round((end-base)/step);
          if (!Number.isSafeInteger(rows) || !Number.isSafeInteger(cells) || cells < 1) return invalid();
          const work = n => n * rows * eligible.length + eligible.length;
          const bytes = n => rows * (2*n+1) * 4 * Float64Array.BYTES_PER_ELEMENT;
          const totalWorkBound = (work(cells)+work(2*cells)) * STRESS_CASES.length * recoveryAssumptions.length;
          // Sequential tables; array sizes are per solve, not whole JS heap usage.
          if (!Number.isSafeInteger(totalWorkBound) || totalWorkBound > maxTotalWork ||
              2*cells*rows > maxCells || work(2*cells) > maxWork || bytes(2*cells) > maxBytes)
            return { status: 'limit', action: null, totalWorkBound, arrayByteBound: bytes(2*cells) };
          const evaluations = [];
          for (const scenario of STRESS_CASES) {
            // Bias/spread remain fixed through every transition and recovery bound.
            const screen = prepareRecoveryScreen({ happiness:[0,state.happy], gyms, stat, perk,
              currentTarget: targets[0], laterTargets:[...targets.slice(1), ...recoveryTargets], maxIntervals, maxGyms, ...scenario });
            for (let i=0;i<recoveryAssumptions.length;i++) {
              const assumption = recoveryAssumptions[i];
              const terminalCost = prepareRecoveryCost(screen, assumption);
              for (const dx of [step, step/2]) {
                const r = plan({state, targets, gyms, stat, perk, restricted, budget, available, base,end,step:dx,unit,
                  maxCells,maxWork,maxBytes, terminalCost,outsideCost:assumption.outsideCost, ...scenario});
                evaluations.push({ scenario:scenario.name, assumption:i, step:dx, ...r,
                  nextRange:r.action ? oneTrainEnvelope(range,state.happy,r.action,stat,perk,scenario) : null });
              }
            }
          }
          const first = evaluations[0];
          const sameAction = (a,b) => a.action?.gym === b.action?.gym && a.action?.cost === b.action?.cost;
          const differs = (a,b) => Math.abs(a.p-b.p)>tolerances.completion ||
            Math.abs(a.score-b.score)>tolerances.score || Math.abs(a.spent-b.spent)>tolerances.spent;
          const issues = [];
          if (evaluations.some(r=>r.status==='limit')) issues.push('limit');
          if (evaluations.some(r=>r.status!=='evaluated')) issues.push('incomplete-evidence');
          if (evaluations.some(r=>r.outsideProbability>1e-10 || !r.nextRange || r.nextRange[1]>MAX_STAT)) issues.push('unresolved-outcomes');
          if (evaluations.some((r,i)=>i%2===1 && (!sameAction(r,evaluations[i-1]) || differs(r,evaluations[i-1])))) issues.push('grid-sensitive');
          const refined = evaluations.filter((_,i)=>i%2===1);
          if (refined.some(r=>!sameAction(r,refined[0]))) issues.push('action-sensitive');
          const varies = (metric, tolerance) => {
            const values = refined.map(r=>r[metric]);
            return Math.max(...values)-Math.min(...values)>tolerance;
          };
          if (varies('p',tolerances.completion) || varies('score',tolerances.score) || varies('spent',tolerances.spent)) issues.push('estimate-sensitive');
          const status = issues[0] || 'stable-under-tested-assumptions';
          const action = status==='stable-under-tested-assumptions' ? first.action : null;
          return { status, issues, action, affordable:!!action && action.cost<=available, range, evaluations, totalWorkBound,
            arrayByteBound:bytes(2*cells), recoveryAssumptions, tolerances };
        }

        // Local candidates only: targets must be explicitly equivalent for the current
        // global assignment. Separate recoveryTargets are never implicit successes.
        // Direct coverage is sufficient modeled evidence, not guaranteed game behavior.
        function recommendLocal(opts) {
          const { state, targets, recoveryTargets = [], gyms, stat, perk, restricted, budget, available,
            base, end, step, unit, maxCells, maxWork, maxBytes, maxTotalWork, maxIntervals, maxGyms } = opts;
          const invalid = () => ({ status: 'invalid-input', action: null });
          const interval = t => Array.isArray(t) && t.length === 2 && t.every(finite) && t[0] >= 0 && t[0] < t[1];
          const coarse = state && Object.hasOwn(state, 'statFloor');
          if (!state || (coarse && Object.hasOwn(state, 'stat')) ||
              (coarse ? !Number.isSafeInteger(state.statFloor) || state.statFloor < 0 || state.statFloor + 1 > MAX_STAT
                : !finite(state.stat) || state.stat < 0 || state.stat > MAX_STAT) ||
              !finite(state.happy) || state.happy < 0 || state.happy > 99999 ||
              !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 || typeof restricted !== 'boolean' ||
              !finite(budget) || budget < 0 || !finite(available) || available < 0 ||
              !Array.isArray(gyms) || !Number.isSafeInteger(maxGyms) || maxGyms < 1 || gyms.length > maxGyms ||
              !Array.isArray(targets) || !targets.length || !targets.every(interval) ||
              !Array.isArray(recoveryTargets) || !recoveryTargets.every(interval) ||
              !Number.isSafeInteger(maxIntervals) || maxIntervals < 1 || targets.length + recoveryTargets.length > maxIntervals) return invalid();
          const sorted = targets.map(t => [...t]).sort((a,b) => a[0]-b[0]);
          const range = coarse ? [state.statFloor, state.statFloor + 1] : [state.stat, state.stat];
          if (covers(sorted, ...range, !coarse)) return { status: 'qualified', action: null, range };
          if (coarse && sorted.some(([lo,hi]) => range[0] < hi && range[1] > lo))
            return { status: 'precision-needed', reason: 'possible-existing-qualification', action: null, range };
          const pool = actions(gyms, stat, restricted, budget, 1);
          const candidates = pool.map(action => ({ action,
            ranges: STRESS_CASES.map(s => oneTrainEnvelope(range,state.happy,action,stat,perk,s)) }));
          const supported = (c, ts) => c.ranges.every(r => r && r[1] <= MAX_STAT && covers(ts, ...r, true));
          const cheapest = cs => cs.reduce((best,c) => !best || c.action.cost < best.action.cost ? c : best, null);
          const direct = cheapest(candidates.filter(c => supported(c, sorted)));
          // Handoff evidence is kept separate even if an original target remains viable.
          const handoffs = recoveryTargets.flatMap(target => {
            const already = covers([target], ...range, !coarse);
            if (already) return [{ target, status: 'qualified', action: null, cost: 0 }];
            const c = cheapest(candidates.filter(c => supported(c, [target])));
            return c ? [{ target, status: 'direct-supported', ...c, cost: c.action.cost }] : [];
          });
          const common = { range, candidates, handoffs, directAlternative: direct, scenarios: STRESS_CASES };
          const result = (status, action = null, extra = {}) => ({ ...common, status, action,
            affordable: !!action && action.cost <= available, ...extra });
          // An already qualifying separate profile needs global approval, not more training.
          if (handoffs.some(h => h.status === 'qualified')) return result('alternative-target');
          if (!pool.length) return result('no-eligible-action');
          const minCost = Math.min(...pool.map(a => a.cost));
          const directResult = (extra = {}) => result('direct-supported', direct.action, {
            ranges: direct.ranges, p: 1, spent: direct.action.cost, evaluated: 0,
            ...extra, method: 'direct-envelope' });
          // Coarse states retain the cheapest-action sufficient rule. Exact states can
          // prefer a covered direct action over a risky cheaper single train. If a
          // cheaper multistep path is possible, compare it before choosing the shortcut.
          if (direct && (coarse ? direct.action.cost === minCost : direct.action.cost <= 2*minCost))
            return directResult();
          if (coarse) return result('precision-needed');
          if (sorted.every(t => state.stat >= t[1]))
            return result(handoffs.length ? 'alternative-target' : 'target-passed');
          // Hard cases: conditional reference policies over the same target union.
          // No optimistic recovery charge in this selection. A bounded continuation is
          // evaluated for each fixed first action; later decisions remain scenario-aware
          // upper evidence, not a demonstrated shared robust policy.
          if (![base,end,step,unit].every(finite) || base < 0 || end > MAX_STAT || end <= base ||
              state.stat < base || state.stat >= end || step <= 0 || unit <= 0 ||
              ![maxCells,maxWork,maxBytes,maxTotalWork].every(n => Number.isSafeInteger(n) && n > 0)) return invalid();
          const aligned = x => [step,step/2].every(dx => Math.abs((x-base)/dx-Math.round((x-base)/dx)) < 1e-7);
          if (!aligned(end) || sorted.some(t => t[0] < base || t[1] > end || !t.every(aligned)) ||
              Math.abs(budget-Math.round(budget/unit)*unit) > 1e-9 || pool.some(a=>!Number.isInteger(a.cost/unit))) return invalid();
          const cells = Math.round((end-base)/step), rows = Math.round(budget/unit)+1;
          const work = n => (n*rows+2)*pool.length;
          const bytes = n => rows*(2*n+1)*4*Float64Array.BYTES_PER_ELEMENT;
          const totalWorkBound = work(cells)+STRESS_CASES.length*work(2*cells);
          if (!Number.isSafeInteger(cells) || cells < 1 || !Number.isSafeInteger(rows) ||
              !Number.isSafeInteger(totalWorkBound) || totalWorkBound > maxTotalWork ||
              2*cells*rows > maxCells || work(2*cells)>maxWork || bytes(2*cells)>maxBytes)
            return direct ? directResult({ comparisonStatus:'limit', totalWorkBound, arrayByteBound:bytes(2*cells) }) :
              result('limit', null, { totalWorkBound, arrayByteBound:bytes(2*cells) });
          const run = (scenario, dx) => plan({ ...opts, targets:sorted, step:dx, ...scenario,
            objective:'reference', terminalCost:(x,rem)=>rem, outsideCost:0, inspectActions:true });
          const initial = run(STRESS_CASES[0],step);
          const refined = STRESS_CASES.map(s => ({ scenario:s.name, ...run(s,step/2) }));
          const evidence = { initial, refined, totalWorkBound, arrayByteBound:bytes(2*cells),
            evaluated:[initial,...refined].reduce((n,r)=>n+(r.evaluated??0),0), method:'bounded-reference' };
          if ([initial,...refined].some(r=>!r.rootActions || r.status==='limit'))
            return result('incomplete-evidence',null,evidence);
          const same = (a,b) => a.gym===b.gym && a.cost===b.cost;
          const find = (r,a) => r.rootActions.find(v=>same(v.action,a));
          // A candidate with no modeled continuation in any of the tested scenarios is
          // not supported by this comparison. Positive values are conditional, not a
          // probability floor or proof that one shared policy achieves them all.
          const supportedActions = candidates.filter(c=>c.ranges.every(r=>r && r[1]<=MAX_STAT) &&
            refined.every(r=>find(r,c.action)?.p>0));
          const choose = r => supportedActions.reduce((best,c) => {
            const v=find(r,c.action);
            if (!v || !(v.p>0)) return best;
            return !best || v.p>best.p+1e-7 || (Math.abs(v.p-best.p)<=1e-7 && v.score<best.score-1e-5) ? v : best;
          },null);
          const nominal=choose(refined[0]), coarseChoice=choose(initial);
          if (!nominal) return direct ? directResult({ ...evidence, comparisonStatus:'no-supported-continuation' }) :
            result(handoffs.length?'alternative-target':'no-supported-continuation',null,evidence);
          if (!coarseChoice || !same(coarseChoice.action,nominal.action)) return direct ?
            directResult({ ...evidence, comparisonStatus:'grid-sensitive' }) : result('grid-sensitive',null,evidence);
          const chosen=candidates.find(c=>same(c.action,nominal.action));
          const scenarioEvidence=refined.map(r=>({ scenario:r.scenario,...find(r,nominal.action) }));
          // A more expensive covered direct action is an independent fallback. Do not
          // trade it for a cheaper uncertain path solely because of a capped score.
          // Near-one tolerance here is numerical roundoff only, not a game safety margin.
          if (direct && !(coarseChoice.p >= 1-1e-10 && coarseChoice.score < direct.action.cost &&
              scenarioEvidence.every(v=>v.p>=1-1e-10 && v.score<direct.action.cost)))
            return directResult({ ...evidence, comparisonStatus:'cheaper-continuation-not-established' });
          return result('modeled-candidate', nominal.action, { ...evidence, ranges:chosen.ranges,
            p:nominal.p, score:nominal.score, spent:nominal.spent, outsideProbability:nominal.outsideProbability,
            scenarioEvidence, conditionalContinuation:true });
        }

        module.exports = { gain, happyLoss, project, contains, actions, uniformGain, prefix, expectation, solve, plan,
          prepareRecoveryScreen, prepareRecoveryCost, validatePlan, recommendLocal, oneTrainEnvelope, STRESS_CASES };
      },
      './nice-screen': (module, require) => {
        ﻿'use strict';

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
      },
      './nice-training': (module, require) => {
        'use strict';

        const solver = require('./nice-solver');
        const { MAX_TRAINING_STAT: MAX } = require('./nice-targets');

        const validRange = range => Array.isArray(range) && range.length === 2 &&
          range.every(Number.isFinite) && range[0] >= 0 && range[0] <= range[1];
        const validHappiness = happy => happy && validRange(happy.bounds) && happy.bounds[1] <= 99999 &&
          Number.isFinite(happy.expected) && happy.expected >= happy.bounds[0] && happy.expected <= happy.bounds[1];
        const natural = value => Number.isSafeInteger(value) && value >= 0;
        const STRESS = solver.STRESS_CASES;

        function eligibleActions(gyms, stat) {
          const pool = solver.actions(gyms, stat, false, Number.MAX_VALUE, 1);
          if (pool.some(action => !natural(action.cost))) throw Error('Invalid gym energy');
          return pool;
        }

        function advance(range, bounds, gym, stat, perk, { bias, spread }) {
          if (bounds[0] === bounds[1])
            return solver.oneTrainEnvelope(range, bounds[0], { gym }, stat, perk, { bias, spread });
          // Stat and the combined rounded happiness contribution are nondecreasing
          // throughout the supported domain (see the accepted screening envelope).
          const a = solver.gain(range[0], bounds[0], gym, stat, perk);
          const b = solver.gain(range[1], bounds[1], gym, stat, perk);
          if (!a || !b) return null;
          const lo = range[0] + Math.max(0, a.mean * (1 + bias) - a.width * spread);
          const hi = range[1] + b.mean * (1 + bias) + b.width * spread;
          if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
          const slack = 1e-12 * Math.max(1, hi);
          return [Math.max(range[0], lo - slack), hi + slack];
        }

        function depletion(happy, cost) {
          // Expected follows the clamped mean-loss trajectory. Near zero, clipping
          // this trajectory is an approximation to the mean of clipped outcomes.
          const [lo, hi] = happy.bounds;
          return { expected: Math.max(0, happy.expected - solver.happyLoss(cost)),
            bounds: [Math.max(0, lo - Math.round(cost * 6 / 10)), Math.max(0, hi - Math.round(cost * 4 / 10))] };
        }

        function batchStep(previous, gym, stat, perk) {
          const scenarios = previous.scenarios.map((scenario, i) => {
            const range = scenario.status === 'supported'
              ? advance(scenario.range, previous.happiness.bounds, gym, stat, perk, STRESS[i]) : null;
            return { name: scenario.name, range, status: range && range[1] <= MAX ? 'supported' : 'outside-model' };
          });
          return { count: previous.count + 1, energy: previous.energy + gym.energy,
            happiness: depletion(previous.happiness, gym.energy), scenarios };
        }

        function initialBatch(range, happiness) {
          return { count: 0, energy: 0, happiness,
            scenarios: STRESS.map(({ name }) => ({ name, range, status: 'supported' })) };
        }

        function projectBulk({ range, happiness, gym, stat, perk, restricted, energyBudget, maxWork }) {
          if (!validRange(range) || range[1] > MAX || !validHappiness(happiness) ||
              typeof restricted !== 'boolean' || !natural(energyBudget) || !natural(maxWork) ||
              !Number.isFinite(perk) || perk <= 0) throw Error('Invalid bulk inputs');
          if (restricted) return { status: 'protected', batches: [], work: 0 };
          if (!eligibleActions([gym], stat).length)
            return { status: 'no-eligible-action', batches: [], work: 0 };
          if (gym.energy > energyBudget) return { status: 'horizon-exhausted', batches: [], work: 0 };
          const batches = [];
          let previous = initialBatch(range, happiness), work = 0;
          while (previous.energy <= energyBudget - gym.energy) {
            const nextWork = 2 * previous.scenarios.filter(s => s.status === 'supported').length;
            if (nextWork > maxWork - work) return { status: 'limit', batches, work };
            work += nextWork;
            previous = batchStep(previous, gym, stat, perk);
            batches.push(previous);
            if (previous.scenarios.every(s => s.status !== 'supported')) return { status: 'outside-model', batches, work };
          }
          return { status: 'complete', batches, work };
        }

        // Intervals from the screen are ordered and disjoint. Coalesce touching
        // intervals of the same profile to answer union queries without scanning.
        function targetUnion(group) {
          const union = [];
          for (const candidate of group.candidates) {
            if (candidate.kind !== 'interval') continue;
            const { lower, upper } = candidate;
            const last = union.at(-1);
            if (last && last[1] >= lower) last[1] = Math.max(last[1], upper);
            else union.push([lower, upper]);
          }
          return union;
        }

        function firstIndexEndingAfter(union, x) {
          let lo = 0, hi = union.length;
          while (lo < hi) {
            const mid = Math.floor((lo + hi) / 2);
            if (union[mid][1] <= x) lo = mid + 1;
            else hi = mid;
          }
          return lo;
        }

        const firstEndingAfter = (union, x) => union[firstIndexEndingAfter(union, x)];

        function covers(union, range) {
          const target = firstEndingAfter(union, range[0]);
          return !!target && target[0] <= range[0] && range[1] < target[1];
        }

        function oneTrainEvidence(start, happiness, gym, stat, perk, union, charge, queryWork) {
          // The actual precise root needs no grid for a single train. Atoms from the
          // nonnegative gain clamp still use exact half-open target membership.
          const gain = solver.gain(start, happiness, gym, stat, perk);
          const evidence = [];
          for (const { name, bias, spread } of STRESS) {
            let probability = 0;
            for (const { lo, hi, p } of solver.uniformGain(start, gain.mean * (1 + bias), gain.width * spread)) {
              if (!charge(queryWork)) return null;
              if (lo === hi) {
                if (covers(union, [lo, hi])) probability += p;
                continue;
              }
              for (let i = firstIndexEndingAfter(union, lo); i < union.length && union[i][0] < hi; i++) {
                if (!charge(1)) return null;
                const [a, b] = union[i];
                probability += p * (Math.min(b, hi) - Math.max(a, lo)) / (hi - lo);
              }
            }
            evidence.push({ scenario: name, p: Math.min(1, probability) });
          }
          return evidence;
        }

        function gcd(a, b) {
          while (b) [a, b] = [b, a % b];
          return a;
        }

        function optimisticRate(ceiling, happiness, rateGym, stat, perk, { bias, spread }) {
          const gain = solver.gain(ceiling, happiness, rateGym, stat, perk);
          return (gain.mean * (1 + bias) + gain.width * spread) * (1 + 1e-12);
        }

        function usefulHorizon(start, end, happiness, pool, stat, perk, horizon, unit) {
          const lossPerEnergy = Math.max(...pool.map(a => Math.round(a.cost * 6 / 10) / a.cost));
          const lowestHappiness = Math.max(0, happiness - horizon * lossPerEnergy);
          const lowerRate = Math.min(...pool.map(({ gym, cost }) => {
            const gain = solver.gain(start, lowestHappiness, gym, stat, perk);
            return Math.max(0, gain.mean * .997 - gain.width * 2) / cost;
          }));
          // Every additional train gains at least this much per energy in the
          // enclosing stress and happiness range. Spending beyond this bound
          // passes the entire union, even with the weakest currently usable gym.
          const slack = 1e-12 * Math.max(1, end);
          const energyBeforeOvershoot = (end - start + slack) / (lowerRate * (1 - 1e-12));
          return Math.max(0, Math.min(horizon, Math.floor(energyBeforeOvershoot / unit) * unit));
        }

        // Consecutive horizons roughly double. Each horizon evaluates one equivalent
        // target union, clipped only above an optimistic upper envelope.
        function numericalRegion(start, happiness, pool, rateGym, stat, perk, union, horizon) {
          // Before reaching a target's upper bound no train can start beyond it.
          // This overestimates total gain by assuming best dots/E, maximum happiness,
          // both upward stresses together and every train starting at the region ceiling.
          const ceiling = union.at(-1)[1];
          const upper = start + horizon * optimisticRate(ceiling, happiness, rateGym, stat, perk, { bias: .003, spread: 2 });
          const top = Math.min(ceiling, Math.floor(upper + 1e-12 * Math.max(1, upper)) + 1);
          const targets = [];
          let narrowest = Infinity;
          for (const [lo, hi] of union) {
            if (lo >= top) break;
            if (hi <= start) continue;
            const end = Math.min(hi, top);
            targets.push([lo, end]);
            narrowest = Math.min(narrowest, end - lo);
          }
          if (!targets.length) return null;
          const base = Math.floor(start), end = targets.at(-1)[1];
          const eligible = pool.filter(a => a.cost <= horizon);
          const widths = eligible.map(({ gym }) => solver.gain(start, happiness, gym, stat, perk).width);
          const ordered = [...widths].sort((a, b) => a - b);
          // Use representative gain variation so an extreme narrow action cannot
          // make the entire comparison unaffordable. Every affordable action remains
          // in both grids. Record which distributions are narrower than a fine cell.
          const aligned = value => 2 ** Math.floor(Math.log2(value));
          const coarsestStep = aligned(Math.min(1, narrowest / 4));
          const preferredStep = aligned(Math.min(coarsestStep, ordered[Math.floor(ordered.length / 2)] / 2));
          return { base, end, targets, gyms: eligible.map(a => a.gym), widths, preferredStep, coarsestStep };
        }

        function gridEstimate(region, step, horizon, unit) {
          const { base, end, targets, gyms } = region;
          const rows = horizon / unit + 1, cells = (end - base) / step;
          const work = (STRESS.length * (2 * cells * rows + 2) + cells * rows + 2) * gyms.length;
          const arrayBytes = ((2 * cells + 1) + STRESS.length * (4 * cells + 1)) * rows * 32;
          // The recurrence scans the target union for containment; count those visits
          // in addition to the solver's transition-work measure.
          const aggregateWork = (work * 4 + cells * rows * (1 + 2 * STRESS.length)) * (targets.length + 1);
          const estimatedBytes = arrayBytes + 1024 + gyms.length * 1536;
          return { base, end, step, targets, gyms, work, arrayBytes, aggregateWork, estimatedBytes, maxCells: 2 * cells * rows };
        }

        // Inputs are one stat and its profile groups from a completed screen, evaluated
        // at the caller's current happiness. Budgets cover this invocation as a whole.
        // The caller supplies verified precise readings and fresh happiness; modeled
        // batch outputs are enclosures and cannot be passed as precise observations.
        function evaluateProfile({ group, current, recoveryGroups = [], happiness, gyms, stat, perk,
          energyBudget, available, limits }) {
          if (!group || !current || !Array.isArray(group.candidates) || !Array.isArray(recoveryGroups) ||
              !Array.isArray(gyms) || !validHappiness(happiness) || !natural(energyBudget) || !natural(available) ||
              !limits || !natural(limits.maxWork) || !natural(limits.maxBytes)) throw Error('Invalid profile inputs');
          const candidates = [], handoffs = [], numerical = [];
          let numericalPreflight = null;
          const coverage = { batches: 0, outcomes: {}, targetIntervals: 0, numericalStatus: 'not-run' };
          let work = 0, bytes = 0, numericalBytes = 0, numericalWork = 0, limit = null;
          function charge(w, b = 0) {
            if (!natural(w) || !natural(b) || w > limits.maxWork - work || b > limits.maxBytes - bytes) {
              limit ??= { reason: !natural(w) || w > limits.maxWork - work ? 'work' : 'memory',
                attemptedWork: w, attemptedBytes: b };
              return false;
            }
            work += w;
            bytes += b;
            return true;
          }
          const done = status => ({ status: limit ? 'limit' : status, limit, candidates, handoffs, numerical,
            numericalPreflight, coverage,
            screenOptimisticEnergyLowerBound: group.minEnergy, work, estimatedBytes: bytes, numericalBytes, numericalWork });
          const sameProfile = other => other.profile.count69 === current.profile.count69 &&
            other.profile.count420 === current.profile.count420;
          if (sameProfile(group)) {
            candidates.push({ kind: 'unchanged', value: current.unchanged.value, immediateEnergy: 0,
              conditionalModeledSpend: null, remainingExpenditure: 0, recoveryExpenditure: null });
            return done('already-qualified');
          }
          if (current.protected) return done('protected');
          const observation = current.unchanged.value;
          const coarse = observation.kind === 'coarse';
          const start = Number(coarse ? observation.lower : observation.value);
          const range = [start, coarse ? start + 1 : start];
          if (!validRange(range) || range[1] > MAX)
            return done('outside-model');
          if (BigInt(Math.floor(start)) !== BigInt(current.integer)) return done('precision-needed');
          if (!Number.isFinite(perk) || perk <= 0) return done('unknown-perk');
          if (!charge(gyms.length + recoveryGroups.length, gyms.length * 384 + recoveryGroups.length * 96)) return done('unresolved');
          const eligible = eligibleActions(gyms, stat);
          if (!eligible.length) return done('no-eligible-action');
          const pool = eligible.filter(a => a.cost <= energyBudget);
          if (!pool.length) return done('horizon-exhausted');
          if (pool.some(a => {
            const gain = solver.gain(MAX, happiness.bounds[1], a.gym, stat, perk);
            return !gain || !Number.isFinite(MAX + gain.mean * 1.003 + gain.width * 2);
          })) return done('outside-model');

          const intervalCount = recoveryGroups.reduce((n, other) => n + other.candidates.length, group.candidates.length);
          if (!charge(intervalCount, intervalCount * 80)) return done('unresolved');
          const union = targetUnion(group);
          coverage.targetIntervals = union.length;
          if (!union.length) return done('no-target-intervals');
          const recovery = recoveryGroups.map(other => ({ profile: other.profile, union: targetUnion(other), already: sameProfile(other) }));
          for (const other of recovery) {
            if (other.already && charge(1, 128))
              handoffs.push({ profile: other.profile, kind: 'unchanged', value: observation, immediateEnergy: 0,
                conditionalModeledSpend: null, requiresRevalidation: true });
          }
          const queryWork = Math.ceil(Math.log2(union.length + 1)) + 1;
          const recoveryWork = recovery.reduce((sum, other) => sum + Math.ceil(Math.log2(other.union.length + 1)) + 1, 0);
          const minCost = Math.min(...pool.map(a => a.cost));
          const exact = !coarse && happiness.bounds[0] === happiness.bounds[1];
          const rateGym = { energy: 1, dots: { [stat]: Math.max(...pool.map(a => a.gym.dots[stat])) } };
          let cheapestCovered = Infinity;
          const streams = pool.map(({ gym }) => ({ gym, next: initialBatch(range, happiness) }));

          // Round-robin across gyms so a large affordable batch range in one gym
          // cannot consume all projection work before other gyms get a first look.
          let active = streams.length;
          while (active && !limit) {
            if (!charge(streams.length)) break;
            for (const stream of streams) {
              if (limit) break;
              if (stream.done) continue;
              const { gym } = stream;
              if (stream.next.energy > energyBudget - gym.energy ||
                  stream.next.scenarios.every(s => s.status !== 'supported' || s.range[0] >= union.at(-1)[1] && !recovery.length)) {
                stream.done = true;
                active--;
                continue;
              }
              if (!charge(STRESS.length * (4 + 2 * queryWork + recoveryWork))) break;
              const batch = stream.next = batchStep(stream.next, gym, stat, perk);
              const action = { gym, count: batch.count, cost: batch.energy };
              const scenarioOutcomes = batch.scenarios.map(s => {
                if (s.status !== 'supported') return s.status;
                const target = firstEndingAfter(union, s.range[0]);
                if (!target) return 'passed';
                if (target[0] > s.range[1]) return 'undershoot';
                return target[0] <= s.range[0] && s.range[1] < target[1] ? 'covered' : 'partial';
              });
              const direct = scenarioOutcomes.every(s => s === 'covered');
              const followups = [];
              const precisionOpportunities = [];
              const continuation = [];
              const remaining = energyBudget - action.cost;
              if (!direct && scenarioOutcomes.some(s => s === 'undershoot' || s === 'partial' || s === 'covered')) {
                // Test a common fixed next train under the same persistent stress.
                // If even the minimum possible next landing has passed every later
                // target, monotone training within the horizon cannot recover it.
                const earliest = STRESS.map(() => Infinity);
                for (const next of pool) {
                  if (next.cost > remaining) continue;
                  if (!charge(STRESS.length * (4 + queryWork))) break;
                  const ranges = batch.scenarios.map((s, j) => {
                    if (s.status !== 'supported') return null;
                    const result = advance(s.range, batch.happiness.bounds, next.gym, stat, perk, STRESS[j]);
                    // Unknown numerical/model bounds cannot support an exclusion.
                    earliest[j] = Math.min(earliest[j], result?.[0] ?? s.range[0]);
                    return result;
                  });
                  const matches = ranges.map(r => r && r[1] <= MAX ? firstEndingAfter(union, r[0]) : null);
                  if (matches.every((target, j) => target && target[0] <= ranges[j][0] && ranges[j][1] < target[1])) {
                    if (!charge(1, 352)) break;
                    followups.push({ action: next, ranges, happiness: depletion(batch.happiness, next.cost),
                      immediateEnergy: next.cost, coveredSequenceEnergy: action.cost + next.cost });
                  } else if (matches.every((target, j) => target && target[0] <= ranges[j][1])) {
                    if (!charge(1, 352)) break;
                    // The common next gym can intersect equivalent targets under each
                    // scenario. A new precise observation is needed at the handoff.
                    precisionOpportunities.push({ gym: next.gym, immediateEnergy: next.cost,
                      targetIntersections: matches, requiresObservation: true,
                      keptBelowTargets: matches.every(([lo], j) => batch.scenarios[j].range[1] < lo) });
                  }
                }
                if (!limit) {
                  for (let j = 0; j < scenarioOutcomes.length; j++) {
                    if (scenarioOutcomes[j] !== 'undershoot') continue;
                    const [, upper] = batch.scenarios[j].range;
                    const target = firstEndingAfter(union, earliest[j]);
                    if (remaining < minCost) scenarioOutcomes[j] = 'horizon-exhausted';
                    else if (!target) scenarioOutcomes[j] = 'skipped-next-train';
                    else {
                      const rate = optimisticRate(union.at(-1)[1], batch.happiness.bounds[1], rateGym, stat, perk, STRESS[j]);
                      const gap = Math.max(0, target[0] - upper - 1e-12 * Math.max(1, target[0]));
                      const lowerBound = Math.max(minCost, gap / rate);
                      scenarioOutcomes[j] = lowerBound > remaining ? 'horizon-exhausted' : 'unresolved-undershoot';
                      continuation.push({ scenario: STRESS[j].name, earliestUnexcludedTarget: target,
                        optimisticRemainingEnergyLowerBound: lowerBound });
                    }
                  }
                }
              }
              for (const outcome of scenarioOutcomes) coverage.outcomes[outcome] = (coverage.outcomes[outcome] ?? 0) + 1;
              coverage.batches++;
              const partial = scenarioOutcomes.some(s => s === 'partial' || s === 'covered');
              const conditionalEvidence = exact && batch.count === 1 && partial && !direct &&
                batch.scenarios.every(s => s.status === 'supported')
                ? oneTrainEvidence(start, happiness.expected, gym, stat, perk, union, charge, queryWork) : null;
              const kind = direct ? 'covered' : followups.length ? 'covered-continuation' :
                partial ? 'partial' : precisionOpportunities.length ? 'precision-handoff' :
                  scenarioOutcomes.every(s => s === 'unresolved-undershoot') ? 'unresolved-progression' : null;
              const evidence = { action, affordable: action.cost <= available, scenarios: batch.scenarios,
                happiness: batch.happiness, scenarioOutcomes, immediateEnergy: action.cost,
                conditionalModeledSpend: null, recoveryExpenditure: null };
              if (kind && charge(1, 1024)) {
                candidates.push({ ...evidence, kind, followups, precisionOpportunities, continuation, conditionalEvidence,
                  remainingExpenditure: direct ? 0 : null });
                if (direct) cheapestCovered = Math.min(cheapestCovered, action.cost);
                for (const next of followups) cheapestCovered = Math.min(cheapestCovered, next.coveredSequenceEnergy);
              }
              for (const other of recovery) {
                if (batch.scenarios.every(s => s.status === 'supported' && covers(other.union, s.range))) {
                  if (!charge(1, 640)) break;
                  handoffs.push({ ...evidence, kind: 'covered', profile: other.profile, requiresRevalidation: true });
                }
              }
            }
          }

          if (limit) return done('unresolved');
          const unit = pool.reduce((divisor, a) => gcd(divisor, a.cost), 0);
          // Compare strictly cheaper multistep paths against covered alternatives.
          // A covered action costing at most two cheapest trains needs no DP tie-break.
          const comparisonHorizon = Math.floor(Math.min(energyBudget, cheapestCovered - 1) / unit) * unit;
          const maxHorizon = exact ? usefulHorizon(start, union.at(-1)[1], happiness.expected, pool, stat, perk,
            comparisonHorizon, unit) : comparisonHorizon;
          coverage.numericalHorizonLimit = maxHorizon;
          if (!exact || cheapestCovered <= 2 * minCost || maxHorizon < 2 * minCost) {
            coverage.numericalStatus = !exact ? 'precise-observation-needed' : 'shortcut';
            return done(candidates.length ? 'evaluated' : 'unresolved');
          }

          const firstTarget = firstEndingAfter(union, start);
          if (!firstTarget) return done('unresolved');
          const arrivalRate = optimisticRate(firstTarget[0], happiness.expected, rateGym, stat, perk, { bias: .003, spread: 2 });
          const gap = Math.max(0, firstTarget[0] - start - 1e-12 * Math.max(1, firstTarget[0]));
          const arrivalEnergy = Math.ceil(gap / arrivalRate / unit) * unit;
          let horizon = Math.max(2 * minCost, arrivalEnergy);
          let comparingLonger = false;

          function evaluateGrid(region, estimate) {
            const { aggregateWork, estimatedBytes, arrayBytes, work: solverWork, ...grid } = estimate;
            coverage.lastAttemptedNumericalHorizon = horizon;
            const narrowGyms = grid.gyms.filter((gym, i) => region.widths[i] * 2 < grid.step / 2);
            numericalPreflight = { horizon, base: grid.base, end: grid.end, step: grid.step,
              preferredStep: region.preferredStep, gymCount: grid.gyms.length, targetCount: grid.targets.length,
              narrowGyms, attemptedWork: aggregateWork, estimatedBytes };
            if (!charge(aggregateWork, estimatedBytes)) return null;
            numericalBytes += arrayBytes;
            numericalWork += solverWork;
            const result = solver.recommendLocal({ ...grid, state: { stat: start, happy: happiness.expected },
              stat, perk, restricted: false, budget: horizon, available, unit, maxWork: solverWork,
              maxTotalWork: solverWork, maxBytes: arrayBytes, maxIntervals: grid.targets.length, maxGyms: grid.gyms.length });
            numerical.push({ ...numericalPreflight, targets: grid.targets, actualWork: result.evaluated ?? 0, ...result });
            coverage.numericalStatus = result.comparisonStatus ?? result.status;
            return result;
          }

          if (horizon > maxHorizon) coverage.numericalStatus = 'beyond-horizon';
          while (horizon <= maxHorizon) {
            if (!charge(union.length + pool.length)) break;
            const region = numericalRegion(start, happiness.expected, pool, rateGym, stat, perk, union, horizon);
            if (region) {
              let step = region.preferredStep || region.coarsestStep;
              let estimate = gridEstimate(region, step, horizon, unit);
              // Each dyadic relaxation still leaves at least four base cells per
              // target. The solver compares the base and half-step grids.
              while (step < region.coarsestStep &&
                  (estimate.aggregateWork > limits.maxWork - work || estimate.estimatedBytes > limits.maxBytes - bytes)) {
                step *= 2;
                estimate = gridEstimate(region, step, horizon, unit);
              }
              let result = evaluateGrid(region, estimate);
              if (!result) {
                if (!comparingLonger && candidates.some(c => c.precisionOpportunities?.length || c.kind === 'covered-continuation'))
                  coverage.numericalStatus = 'reobserve-after-progression';
                break;
              }
              if ((result.comparisonStatus ?? result.status) === 'grid-sensitive') {
                // The previous fine resolution becomes the base so the retry can
                // compare it against one new dyadic refinement at the same horizon.
                result = evaluateGrid(region, gridEstimate(region, step / 2, horizon, unit));
                if (!result) break;
              }
              if (result.status === 'modeled-candidate') {
                // The recurrence spends energy on modeled misses as well as hits.
                // Recovery and eventual completion costs are outside this comparison.
                candidates.push({ kind: 'numerical', action: result.action, affordable: result.affordable,
                  horizon, step: numericalPreflight.step,
                  immediateEnergy: result.action.cost, conditionalModeledSpend: result.spent, cappedRankingScore: result.score,
                  outsideProbability: result.outsideProbability, assumptions: result.refined[0].assumptions,
                  remainingExpenditure: null, recoveryExpenditure: null, conditionalEvidence: result.scenarioEvidence,
                  happiness: depletion(happiness, result.action.cost), scenarios: result.ranges.map((r, i) =>
                    ({ name: STRESS[i].name, range: r, status: 'supported' })) });
                // Compare one nearby budget that permits another cheapest train,
                // within the existing covered-cost and useful-gain bounds. Full
                // completion here uses the solver's numerical roundoff tolerance.
                if (comparingLonger || horizon === maxHorizon || result.scenarioEvidence.every(s => s.p >= 1 - 1e-10)) break;
                comparingLonger = true;
                horizon = Math.min(maxHorizon, horizon + minCost);
                continue;
              }
              if (result.status === 'limit' || result.status === 'incomplete-evidence') {
                limit = { reason: 'solver', status: result.status };
                break;
              }
            }
            if (comparingLonger || horizon === maxHorizon) break;
            horizon = Math.min(maxHorizon, horizon * 2);
          }
          return done(candidates.length ? 'evaluated' : 'unresolved');
        }

        module.exports = { projectBulk, evaluateProfile };
      },
      './nice-allocation': (module, require) => {
        'use strict';

        const { actions, STRESS_CASES } = require('./nice-solver');
        const { evaluateProfile } = require('./nice-training');

        const STATS = ['strength', 'speed', 'defense', 'dexterity'];
        const ALL_STRESSES = (1 << STRESS_CASES.length) - 1;
        const natural = value => Number.isSafeInteger(value) && value >= 0;

        function ordersOf(stats) {
          if (!stats.length) return [[]];
          const starts = stats.map((stat, index) => ordersOf(stats.filter((_, i) => i !== index))
            .map(tail => [stat, ...tail]));
          return starts[0].flatMap((_, i) => starts.map(orders => orders[i]));
        }

        function hitMask(evidence) {
          return STRESS_CASES.reduce((mask, { name }, i) =>
            evidence.some(entry => entry.scenario === name && entry.p > 0) ? mask | (1 << i) : mask, 0);
        }

        function stressNames(mask) {
          return STRESS_CASES.filter((_, i) => mask & (1 << i)).map(({ name }) => name);
        }

        function numericalHappiness(candidate, lossRate) {
          // The root train is known. Subsequent actions and their losses vary with
          // outcomes. Reserve the entire solver horizon and enclose even immediate
          // completion. The expected trajectory uses the solver's mean-spend proxy.
          const unspent = candidate.horizon - candidate.immediateEnergy;
          const [lo, hi] = candidate.happiness.bounds;
          const lower = Math.max(0, lo - Math.ceil(unspent * lossRate));
          const laterSpend = candidate.conditionalModeledSpend - candidate.immediateEnergy;
          const expected = candidate.happiness.expected - laterSpend * candidate.assumptions.happinessPerEnergy;
          return { expected: Math.min(hi, Math.max(lower, expected)), bounds: [lower, hi] };
        }

        function stageOptions(result, lossRate, charge) {
          const covered = [], partial = [], numerical = [];
          let needsObservation = false;
          function add(bucket, index, mode, energy, happiness, mask, followup) {
            if (!charge(1, 160)) return false;
            const stressCount = STRESS_CASES.reduce((count, _, i) => count + Number(!!(mask & (1 << i))), 0);
            bucket.push({ candidate: index, mode, reservedEnergy: energy, happiness, mask, followup, stressCount });
            return true;
          }
          for (const [index, candidate] of result.candidates.entries()) {
            if (!charge(1)) break;
            if (candidate.precisionOpportunities?.length) needsObservation = true;
            const outcomes = candidate.scenarioOutcomes;
            const intersecting = outcomes?.reduce((mask, value, i) =>
              value === 'covered' || value === 'partial' ? mask | (1 << i) : mask, 0) ?? 0;
            const supported = candidate.conditionalEvidence ? hitMask(candidate.conditionalEvidence) : ALL_STRESSES;
            if (candidate.kind === 'numerical' && supported === ALL_STRESSES) {
              add(numerical, index, 'numerical', candidate.horizon, numericalHappiness(candidate, lossRate), ALL_STRESSES);
            } else if (outcomes?.every(outcome => outcome === 'covered')) {
              add(covered, index, 'covered', candidate.immediateEnergy, candidate.happiness, ALL_STRESSES);
            } else if (intersecting & supported) {
              // Range intersection is conditional evidence when decimals or future
              // happiness are uncertain. It carries no inferred hit probability.
              add(partial, index, 'partial', candidate.immediateEnergy, candidate.happiness, intersecting & supported);
            }
            for (const [followup, next] of (candidate.followups ?? []).entries()) {
              if (!add(covered, index, 'covered', next.coveredSequenceEnergy, next.happiness, ALL_STRESSES, followup)) break;
            }
          }
          const buckets = [covered, partial, numerical];
          for (const bucket of buckets) {
            if (!charge(bucket.length * Math.ceil(Math.log2(bucket.length + 1)))) break;
            bucket.sort((a, b) => b.stressCount - a.stressCount || a.reservedEnergy - b.reservedEnergy);
          }
          return { buckets, needsObservation };
        }

        // The screen must cover this snapshot's inputs and evaluation horizon.
        // Each stat has one stage, so untrained stats retain their observed values.
        // Happiness after training is a forecast. Stress identities are carried in
        // the referenced local evidence without multiplying stage probabilities.
        function evaluateAllocations({ screened, gyms, perks, happiness, energyBudget, available,
          allocationIndices, limits }) {
          const caps = ['maxWork', 'maxBytes', 'maxProfileWork', 'maxProfileBytes', 'maxPathsPerOrder'];
          if (!screened || screened.status !== 'complete' || !Array.isArray(gyms) || !perks ||
              !Number.isFinite(happiness) || happiness < 0 || happiness > 99999 ||
              !natural(energyBudget) || !natural(available) || !limits || caps.some(key => !natural(limits[key])) ||
              !limits.maxPathsPerOrder || (allocationIndices !== undefined && !Array.isArray(allocationIndices)))
            throw Error('Invalid allocation inputs');

          const allocations = [], localEvaluations = [];
          const count = allocationIndices?.length ?? screened.allocations.length;
          const coverage = { allocationCount: count, orderCount: 0, ordersAttempted: 0,
            localCalls: 0, cacheHits: 0, numericalCalls: 0, numericalTransitions: 0, localLimits: 0,
            skippedContinuations: 0, reservationExcludedContinuations: 0 };
          const cache = new Map(), schedules = new Map();
          let work = 0, estimatedBytes = 0, limit = null, orderRounds = 0;
          function charge(w, bytes = 0) {
            if (limit) return false;
            if (w > limits.maxWork - work || bytes > limits.maxBytes - estimatedBytes) {
              limit = w > limits.maxWork - work ? 'work' : 'memory';
              return false;
            }
            work += w;
            estimatedBytes += bytes;
            return true;
          }
          const done = () => ({ status: limit ? 'limit' :
            coverage.skippedContinuations || coverage.reservationExcludedContinuations || coverage.localLimits ? 'partial' : 'evaluated',
            limit, allocations, localEvaluations, stressCases: STRESS_CASES, coverage, work, estimatedBytes,
            requestedAllocationIndices: allocationIndices ?? null,
            unevaluatedAllocationCount: count - allocations.length });

          if (!charge(count * STATS.length + gyms.length * STATS.length, count * 512 + gyms.length * 96)) return done();
          const selected = new Set();
          for (let i = 0; i < count; i++) {
            const index = allocationIndices ? allocationIndices[i] : i;
            const allocation = screened.allocations[index];
            if (!natural(index) || !allocation || selected.has(index)) throw Error('Invalid allocation index');
            selected.add(index);
            const changed = [], unchanged = [], minimumByStat = {};
            for (const [position, stat] of STATS.entries()) {
              const current = screened.account.stats[stat];
              const group = screened.groups[stat][allocation.profiles[position]];
              if (group.profile.count69 === current.profile.count69 && group.profile.count420 === current.profile.count420) {
                unchanged.push({ stat, profile: current.profile, value: current.unchanged.value, immediateEnergy: 0 });
              } else {
                changed.push(stat);
                minimumByStat[stat] = group.minEnergy;
              }
            }
            const key = changed.join(',');
            if (!schedules.has(key)) {
              const orders = ordersOf(changed);
              if (!charge(orders.length * STATS.length, orders.length * 128)) break;
              schedules.set(key, orders);
            }
            const plannedOrders = schedules.get(key);
            orderRounds = Math.max(orderRounds, plannedOrders.length);
            coverage.orderCount += plannedOrders.length;
            allocations.push({ index, profiles: allocation.profiles, optimisticEnergyLowerBound: allocation.minEnergy,
              unchanged, minimumByStat, plannedOrders, orders: [] });
          }
          if (limit) return done();

          const maxLossRates = {};
          for (const stat of STATS) {
            const pool = actions(gyms, stat, false, energyBudget, 1);
            maxLossRates[stat] = pool.reduce((rate, { cost }) => Math.max(rate, Math.round(cost * 6 / 10) / cost), 0);
          }

          function local(entry, stat, path) {
            if (!charge(1)) return null;
            const groupIndex = entry.profiles[STATS.indexOf(stat)];
            const remaining = energyBudget - path.reservedEnergy;
            const rootAvailable = path.stages.length ? 0 : available;
            const { expected, bounds } = path.happiness;
            // All other model inputs are fixed during this evaluation. Completed
            // evidence on preferred grids can be looked up without repeating its
            // work. Limited and coarsened calls still depend on their original caps.
            const snapshot = [stat, groupIndex, expected, ...bounds, remaining, rootAvailable].join('|');
            const complete = localEvaluations[cache.get(snapshot)];
            if (complete) {
              coverage.cacheHits++;
              return complete;
            }
            const maxWork = Math.min(limits.maxProfileWork, limits.maxWork - work - 1);
            const maxBytes = Math.min(limits.maxProfileBytes, limits.maxBytes - estimatedBytes - 384);
            const key = [snapshot, maxWork, maxBytes].join('|');
            const cached = localEvaluations[cache.get(key)];
            if (cached) {
              coverage.cacheHits++;
              return cached;
            }
            if (!charge(1, 384)) return null;
            const current = screened.account.stats[stat];
            const group = screened.groups[stat][groupIndex];
            const result = evaluateProfile({ group, current, happiness: path.happiness, gyms, stat, perk: perks[stat],
              energyBudget: remaining, available: rootAvailable,
              limits: { maxWork, maxBytes } });
            charge(result.work, result.estimatedBytes);
            coverage.localCalls++;
            coverage.numericalCalls += result.numerical.length;
            coverage.numericalTransitions += result.numerical.reduce((sum, call) => sum + call.actualWork, 0);
            if (result.status === 'limit') coverage.localLimits++;
            const record = { id: localEvaluations.length, stat, groupIndex, energyBudget: remaining,
              available: rootAvailable, inputHappiness: path.happiness, result };
            localEvaluations.push(record);
            cache.set(key, record.id);
            if (result.status !== 'limit' && result.numerical.every(call =>
              call.step <= call.preferredStep && call.comparisonStatus !== 'limit'))
              cache.set(snapshot, record.id);
            Object.assign(record, stageOptions(result, maxLossRates[stat], charge));
            return record;
          }

          function orderEvidence(entry, order) {
            let frontier = [{ happiness: { expected: happiness, bounds: [happiness, happiness] },
              reservedEnergy: 0, fixedEnergy: 0, conditional: false, mask: ALL_STRESSES, stages: [] }];
            const paths = [];
            let skippedContinuations = 0, reservationExcludedContinuations = 0;
            let optimisticLaterEnergy = order.reduce((sum, stat) => sum + entry.minimumByStat[stat], 0);
            for (const stat of order) {
              optimisticLaterEnergy -= entry.minimumByStat[stat];
              const sources = [];
              for (const path of frontier) {
                const record = local(entry, stat, path);
                if (!record || limit) {
                  paths.push({ ...path, status: 'unvisited-stage', nextStat: stat, localEvaluation: record?.id });
                  continue;
                }
                const totalOptions = record.buckets.reduce((sum, bucket) => sum + bucket.length, 0);
                const restrict = totalOptions > 0 && (path.mask !== ALL_STRESSES || optimisticLaterEnergy > 0);
                if (restrict && !charge(totalOptions, totalOptions * 8)) {
                  paths.push({ ...path, status: 'unvisited-stage', nextStat: stat, localEvaluation: record.id });
                  continue;
                }
                let excluded = 0;
                const stageBudget = energyBudget - path.reservedEnergy - optimisticLaterEnergy;
                const buckets = restrict ? record.buckets.map(bucket => bucket.filter(option => {
                  if (!(option.mask & path.mask)) return false;
                  if (option.reservedEnergy <= stageBudget) return true;
                  // A numerical option reserves its full horizon. This exclusion
                  // describes the forecast's reservation, not eventual expenditure.
                  excluded++;
                  return false;
                })) : record.buckets;
                reservationExcludedContinuations += excluded;
                if (buckets.some(bucket => bucket.length)) {
                  sources.push({ path, record, buckets, size: buckets.reduce((sum, bucket) => sum + bucket.length, 0) });
                } else {
                  paths.push({ ...path, status: excluded ? 'reservation-blocked' : totalOptions ? 'scenario-conflict' :
                    record.needsObservation ? 'precision-handoff' : 'unresolved',
                    nextStat: stat, localEvaluation: record.id, ...(excluded ? { optimisticLaterEnergy } : {}) });
                }
              }

              // Interleave distinct evidence types and incoming paths before spending
              // more capacity on one. Within a type try broader stress coverage and
              // lower reserved energy first.
              const next = [];
              const total = sources.reduce((sum, source) => sum + source.size, 0);
              if (total) {
                for (let rank = 0; next.length < Math.min(total, limits.maxPathsPerOrder) && !limit; rank++) {
                  for (const { path, record, buckets } of sources) {
                    for (const bucket of buckets) {
                      if (next.length === limits.maxPathsPerOrder || !charge(1)) break;
                      const option = bucket[rank];
                      if (!option || !charge(1, 416)) continue;
                      const { candidate, mode, reservedEnergy, happiness: after, followup, mask } = option;
                      const evidence = record.result.candidates[candidate];
                      const stage = { stat, profileIndex: record.groupIndex, localEvaluation: record.id, candidate, followup,
                        status: mode === 'covered' ? 'supported' : 'conditional', method: mode,
                        happinessSource: path.stages.length ? 'projected' : 'observed',
                        happinessAfterBasis: mode === 'numerical' ? 'solver-mean-spend' : 'fixed-actions',
                        happinessBefore: path.happiness, happinessAfter: after, immediateEnergy: evidence.immediateEnergy,
                        affordableNow: path.stages.length ? null : evidence.affordable,
                        scenarios: stressNames(mask),
                        reservedEnergy, conditionalModeledSpend: evidence.conditionalModeledSpend,
                        recoveryExpenditure: null };
                      next.push({ happiness: after, reservedEnergy: path.reservedEnergy + reservedEnergy,
                        fixedEnergy: mode === 'numerical' || path.fixedEnergy === null ? null : path.fixedEnergy + reservedEnergy,
                        conditional: path.conditional || mode !== 'covered', mask: path.mask & mask, stages: [...path.stages, stage] });
                    }
                  }
                }
                if (limit) {
                  for (const { path, record } of sources)
                    paths.push({ ...path, status: 'unvisited-stage', nextStat: stat, localEvaluation: record.id });
                }
                skippedContinuations += total - next.length;
              }
              frontier = next;
              if (!frontier.length || limit) break;
            }
            for (const path of frontier) {
              const nextStat = order[path.stages.length];
              paths.push({ ...path, status: nextStat ? 'unvisited-stage' : path.conditional ? 'conditional' : 'supported', nextStat });
            }
            coverage.skippedContinuations += skippedContinuations;
            coverage.reservationExcludedContinuations += reservationExcludedContinuations;
            return { order, paths: paths.map(({ mask, ...path }) => ({ ...path, scenarios: stressNames(mask) })),
              skippedContinuations, reservationExcludedContinuations, status: limit ? 'limit' : 'evaluated' };
          }

          // First compare one order per allocation, then revisit the remaining orders.
          // This limits how much a single assignment can consume before others begin.
          for (let round = 0; round < orderRounds && !limit; round++) {
            for (const entry of allocations) {
              if (round >= entry.plannedOrders.length) continue;
              if (!charge(1, 416)) break;
              const order = entry.plannedOrders[round];
              entry.orders.push(orderEvidence(entry, order));
              coverage.ordersAttempted++;
              if (limit) break;
            }
          }
          return done();
        }

        module.exports = { evaluateAllocations };
      },
      './nice-recommendation': (module, require) => {
        'use strict';

        const { inspectAccount } = require('./nice-targets');
        const { screen } = require('./nice-screen');
        const { evaluateAllocations } = require('./nice-allocation');
        const { STRESS_CASES, prepareRecoveryScreen } = require('./nice-solver');

        const STATS = ['strength', 'speed', 'defense', 'dexterity'];
        const natural = value => Number.isSafeInteger(value) && value >= 0;
        const profileKey = profile => [profile.count69, profile.count420].join(',');
        const sameInterval = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

        function profilesFor(screened, allocation) {
          return STATS.map((stat, i) => profileKey(screened.groups[stat][allocation.profiles[i]].profile));
        }

        function prerequisites(account, gyms, perks) {
          return JSON.stringify([STATS.map(stat => [account.stats[stat].protected, perks[stat]]),
            gyms.filter(gym => gym?.available === true).map(gym =>
              [gym.id ?? gym.name ?? null, gym.energy, STATS.map(stat => gym.dots?.[stat])])]);
        }

        // One candidate per unseen stat/profile contribution before revisiting the
        // remainder. Screen energy guides enumeration only.
        function allocationOrder(screened, retained) {
          const ordered = screened.allocations.map((allocation, index) => ({ index, lower: allocation.minEnergy,
            profiles: profilesFor(screened, allocation) })).sort((a, b) => a.lower - b.lower);
          const seen = new Set(), diverse = [], rest = [];
          for (const entry of ordered) {
            const keys = entry.profiles.map((profile, i) => i + ':' + profile);
            const matches = retained && entry.profiles.every((profile, i) => profile === retained.profiles[i]);
            if (matches) diverse.unshift(entry.index);
            else if (keys.some(key => !seen.has(key))) diverse.push(entry.index);
            else rest.push(entry.index);
            keys.forEach(key => seen.add(key));
          }
          return diverse.concat(rest);
        }

        function fullNumerical(candidate) {
          return candidate.conditionalEvidence?.length === STRESS_CASES.length &&
            candidate.conditionalEvidence.every(stress => stress.p >= 1 - 1e-10);
        }

        function candidatesFor(evidence, screened, reserve) {
          const choices = [], handoffs = [];
          for (const assignment of evidence.allocations) {
            const firstOnly = new Set();
            const profiles = profilesFor(screened, assignment);
            for (const order of assignment.orders) {
              for (const path of order.paths) {
                if (!reserve(1, 0)) return { choices, handoffs };
                const first = path.stages[0];
                const local = evidence.localEvaluations[first?.localEvaluation ?? path.localEvaluation];
                if (!local) continue;
                const common = { profiles, order: order.order, stat: local.stat, allocationIndex: assignment.index,
                  optimisticEnergyLowerBound: assignment.optimisticEnergyLowerBound, searchStatus: local.result.status };
                if (first) {
                  const candidate = local.result.candidates[first.candidate];
                  const complete = path.status === 'supported' || path.status === 'conditional';
                  const numericalStages = path.stages.filter(stage => stage.method === 'numerical');
                  const full = complete && path.stages.every(stage => stage.method === 'covered' ||
                    (stage.method === 'numerical' && fullNumerical(
                      evidence.localEvaluations[stage.localEvaluation].result.candidates[stage.candidate])));
                  // Solver spend is useful for comparisons only for whole forecasts
                  // with modeled full completion, and remains conditional.
                  const spend = complete && numericalStages.every(stage => fullNumerical(
                    evidence.localEvaluations[stage.localEvaluation].result.candidates[stage.candidate]))
                    ? path.stages.reduce((sum, stage) =>
                      sum + (stage.conditionalModeledSpend ?? stage.reservedEnergy), 0) : null;
                  if ((complete || first.method !== 'partial') && reserve(1, 384)) choices.push({ ...common, candidate, path, first, complete, full, spend,
                    tier: full ? 0 : complete && candidate.kind === 'numerical' ? 1 :
                      complete && first.method === 'covered' ? 1 : complete ? 3 : 4 });
                } else {
                  if (reserve(1, 192)) handoffs.push({ ...common, status: path.status, coverage: local.result.coverage,
                    limit: local.result.limit });
                }
                // Later stages need a new observation before they can supply a root
                // action. Only root bulk prefixes can be considered here.
                if (first && first.stat !== order.order[0]) continue;
                if (firstOnly.has(local)) continue;
                firstOnly.add(local);
                for (const candidate of local.result.candidates) {
                  if (!reserve(1, 0)) return { choices, handoffs };
                  for (const opportunity of candidate.precisionOpportunities ?? []) {
                    if (!reserve(1, 0)) return { choices, handoffs };
                    if (!opportunity.keptBelowTargets || !opportunity.targetIntersections.every(
                      target => sameInterval(target, opportunity.targetIntersections[0]))) continue;
                    if (!reserve(1, 320)) return { choices, handoffs };
                    choices.push({ ...common, candidate, opportunity, complete: false, full: false, spend: null, tier: 2 });
                  }
                }
              }
            }
          }
          return { choices, handoffs };
        }

        function compare(a, b) {
          if (a.tier !== b.tier) return a.tier - b.tier;
          const energy = choice => choice.spend ?? choice.path?.reservedEnergy ??
            choice.candidate.immediateEnergy + choice.opportunity.immediateEnergy;
          if (a.full && b.full) {
            // Both paths account for completion under the model. A probability of
            // hitting on their first action does not measure recovery exposure for
            // a covered sequence. Prefer fixed expenditure when the costs tie.
            return energy(a) - energy(b) ||
              Number(b.path.status === 'supported') - Number(a.path.status === 'supported') ||
              a.candidate.immediateEnergy - b.candidate.immediateEnergy;
          }
          const coverage = choice => choice.path?.scenarios?.length ?? STRESS_CASES.length;
          if (coverage(a) !== coverage(b)) return coverage(b) - coverage(a);
          const excluded = choice => choice.candidate.scenarioOutcomes?.filter(
            status => status === 'passed' || status === 'skipped-next-train').length ?? 0;
          if (excluded(a) !== excluded(b)) return excluded(a) - excluded(b);
          // A demonstrated adaptive finish is stronger than intersection alone.
          // Use scenario-wise dominance when both root alternatives quantify hits.
          const am = a.candidate.conditionalEvidence, bm = b.candidate.conditionalEvidence;
          if (a.stat === b.stat && am?.length === STRESS_CASES.length && bm?.length === STRESS_CASES.length) {
            const dominates = (x, y) => x.every(m => m.p >= y.find(n => n.scenario === m.scenario).p) &&
              x.some(m => m.p > y.find(n => n.scenario === m.scenario).p);
            if (dominates(am, bm)) return -1;
            if (dominates(bm, am)) return 1;
          }
          return energy(a) - energy(b) || a.candidate.immediateEnergy - b.candidate.immediateEnergy;
        }

        function pick(choices) {
          return choices.reduce((best, candidate) => !best || compare(candidate, best) < 0 ? candidate : best, null);
        }

        function recoveryEvidence(choice, screened, gyms, perks, happiness) {
          const { candidate, stat, opportunity } = choice;
          if (choice.first?.method === 'covered') return { status: 'covered-in-model', recoveryCost: null };
          const position = STATS.indexOf(stat);
          const group = screened.groups[stat][screened.allocations[choice.allocationIndex].profiles[position]];
          const target = opportunity?.targetIntersections[0] ?? null;
          const bounds = target ? STRESS_CASES.map((stress, i) => {
            const project = prepareRecoveryScreen({ happiness: [0, happiness], gyms, stat, perk: perks[stat],
              currentTarget: target, laterTargets: [], maxIntervals: 1, maxGyms: gyms.length, ...stress });
            const [lo, hi] = candidate.scenarios[i].range;
            return { scenario: stress.name, lowLanding: project(lo), highLanding: project(hi) };
          }) : [];
          return { status: opportunity ? 'observed-precision-required-after-batch' :
            candidate.kind === 'numerical' ? 'conditional-continuation' : 'unresolved-on-miss',
            recoveryCost: null, continuation: candidate.continuation ?? [],
            optimisticAllocationLowerBound: choice.optimisticEnergyLowerBound,
            // The witness supports reaching a planning window. Individual landings
            // still require a fresh observation and a reachable finish.
            target, bounds,
            modeledExposure: candidate.conditionalEvidence ?? null,
            outOfGrid: candidate.outsideProbability ?? null,
            sameProfileAlternatives: group.candidates.length };
        }

        // One evaluation against fresh observed inputs. An optional completed screen
        // can constrain the equivalent target union for standalone policy comparisons.
        function recommendNice({ stats, gyms, perks, happiness, energyBudget, available, limits,
          previousPlan, recalculate = false, activeGym, screened }) {
          const account = inspectAccount(stats);
          if (account.qualification === 'detected') return { status: 'qualified', account };
          if (account.qualification === 'unknown') return { status: 'unknown-observation', account };
          if (!Array.isArray(gyms) || !perks || !natural(available) || !natural(energyBudget) ||
              !Number.isFinite(happiness) || happiness < 0 || happiness > 99999 ||
              !limits?.screen || !limits?.allocation || !natural(limits.batchSize) || !limits.batchSize)
            throw Error('Invalid recommendation inputs');
          const signature = prerequisites(account, gyms, perks);
          const passed = previousPlan?.target && account.stats[previousPlan.stat] &&
            Number(account.stats[previousPlan.stat].integer) >= previousPlan.target[1] &&
            profileKey(account.stats[previousPlan.stat].profile) !== previousPlan.profiles[STATS.indexOf(previousPlan.stat)];
          const retained = !recalculate && !passed && previousPlan?.signature === signature ? previousPlan : null;
          const search = screened ?? screen({ stats, gyms, perks, happyUpper: happiness, horizon: energyBudget,
            bias: .003, spread: 2, limits: limits.screen });
          if (screened && STATS.some(stat => JSON.stringify(screened.account.stats[stat]) !== JSON.stringify(account.stats[stat])))
            throw Error('Screen does not match the observed stats');
          if (search.status !== 'complete') return { status: search.status === 'limit' ? 'search-limit' : 'unknown-prerequisite',
            account, search: { status: search.status, reason: search.reason } };
          const count = search.allocations.length;
          let work = 0, bytes = 0, evaluated = 0, exhausted = false, limitedPasses = 0, offset = 0, prunedByCoveredEnergy = 0;
          function reserve(nextWork, nextBytes) {
            if (nextWork > limits.allocation.maxWork - work || nextBytes > limits.allocation.maxBytes - bytes) {
              exhausted = true;
              return false;
            }
            work += nextWork;
            bytes += nextBytes;
            return true;
          }
          if (!reserve(count * (STATS.length + Math.ceil(Math.log2(count + 1))), count * 256))
            return { status: 'search-limit', account, plan: retained, search: { allocationCount: count, evaluated, exhausted } };
          const indices = allocationOrder(search, retained);
          const passes = [], choices = [], handoffs = [];
          while (offset < indices.length) {
            if (work >= limits.allocation.maxWork || bytes >= limits.allocation.maxBytes) {
              exhausted = true;
              break;
            }
            const selected = indices.slice(offset, offset + (retained && offset === 0 &&
              profilesFor(search, search.allocations[indices[0]]).every((p, i) => p === retained.profiles[i]) ? 1 : limits.batchSize));
            const pass = evaluateAllocations({ screened: search, gyms, perks, happiness, energyBudget, available,
              allocationIndices: selected, limits: { ...limits.allocation,
                maxBytes: Math.floor((limits.allocation.maxBytes - bytes) * 7 / 8),
                maxWork: Math.floor((limits.allocation.maxWork - work) * 7 / 8) } });
            passes.push(pass);
            work += pass.work;
            bytes += pass.estimatedBytes;
            evaluated += pass.allocations.filter(a => a.orders.some(order => order.status === 'evaluated')).length;
            if (pass.status === 'limit') limitedPasses++;
            const found = candidatesFor(pass, search, reserve);
            choices.push(...found.choices);
            handoffs.push(...found.handoffs);
            offset += selected.length;
            const best = pick(choices);
            if (exhausted || (offset === 1 && retained && best?.complete &&
                best.profiles.every((p, i) => p === retained.profiles[i]) && (!retained.complete || best.tier <= retained.tier))) break;
            // Only a fixed, covered path supplies a ceiling for this comparison.
            // A numerical path's conditional spend or horizon cannot rule out cheaper
            // alternatives. Consider every remaining bound, including ties.
            if (best?.path?.status === 'supported') {
              let canCompete = false;
              for (let i = offset; i < indices.length; i++) {
                if (!reserve(1, 0)) break;
                if (search.allocations[indices[i]].minEnergy <= best.path.fixedEnergy) {
                  canCompete = true;
                  break;
                }
              }
              if (!canCompete) {
                if (!exhausted) prunedByCoveredEnergy = indices.length - offset;
                break;
              }
            }
          }
          const incumbent = retained && pick(choices.filter(c => c.profiles.every((p, i) => p === retained.profiles[i]) &&
            (!retained.complete || c.complete && c.tier <= retained.tier)));
          const selected = incumbent || pick(choices);
          const searchEvidence = { screenWork: search.work, screenBytes: search.estimatedBytes, work, estimatedBytes: bytes,
            energyBudget, allocationCount: indices.length, evaluated, unvisitedAllocations: indices.length - offset,
            prunedByCoveredEnergy,
            exhausted: exhausted || limitedPasses > 0, limitedPasses,
            boundedComposition: passes.some(pass => pass.status === 'partial' || pass.status === 'limit'), passes };
          if (!selected) {
            const precision = handoffs.find(item => account.stats[item.stat].unchanged.value.kind === 'coarse' &&
              item.coverage.numericalStatus === 'precise-observation-needed');
            return { status: precision ? 'precision-required' : searchEvidence.exhausted ? 'search-limit' : 'unresolved',
              account, precision: precision ?? null, handoffs, search: searchEvidence,
              reason: !indices.length ? 'no-allocation-within-screen-horizon' : 'no-supported-next-action',
              plan: searchEvidence.exhausted || precision && retained &&
                precision.profiles.every((p, i) => p === retained.profiles[i]) ? retained : null };
          }
          const { candidate, stat } = selected;
          const precisionNeeded = selected.first?.method === 'partial' &&
            account.stats[stat].unchanged.value.kind === 'coarse';
          const affordable = candidate.immediateEnergy <= available;
          const recovery = recoveryEvidence(selected, search, gyms, perks, happiness);
          const plan = { profiles: selected.profiles, signature, tier: selected.tier, complete: selected.complete,
            order: selected.order, stat, target: recovery.target ?? (incumbent && retained.stat === stat ? retained.target : null) };
          if (precisionNeeded) return { status: 'precision-required', account, plan,
            precision: { stat, supportingEvidence: selected }, search: searchEvidence };
          return { status: affordable ? 'candidate' : 'insufficient-energy', account,
            plan,
            allocationStatus: incumbent ? 'retained' : previousPlan ? 'reassessed' : 'selected',
            recommendation: { stat, action: candidate.action, affordable,
              gymMatches: activeGym === undefined ? null : activeGym === candidate.action.gym ||
                (candidate.action.gym.id !== undefined && activeGym === candidate.action.gym.id),
              executionStatus: 'requires-live-validation', supportingEvidence: selected, recovery,
              immediateEnergy: candidate.immediateEnergy, conditionalModeledSpend: selected.spend,
              localConditionalModeledSpend: candidate.conditionalModeledSpend,
              precisionAfterBatch: !!selected.opportunity },
            search: searchEvidence };
        }

        module.exports = { recommendNice };
      },
      './nice-long-term': (module, require) => {
        ﻿'use strict';

        // Standalone research prototype. Estimates are conditional, not actionable guarantees.
        const { inspectAccount, digitProfile, MAX_TRAINING_STAT } = require('./nice-targets');
        const solver = require('./nice-solver');
        const NAMES = ['strength', 'speed', 'defense', 'dexterity'];

        // Counters are intentionally separate: their units are different and cannot
        // be added as if they were measured CPU time. Share one ledger for a planning
        // generation, including each precision handoff. Local bytes are cumulative
        // engine estimates; actual heap and target-layer memory are not measured.
        function createPlanningBudget(limits) {
          const keys = ['targetWork','estimatorWork','assignments','transitionWork','localWork','localBytes','handoffs'];
          if (!limits || keys.some(k => !Number.isSafeInteger(limits[k]) || limits[k] < 0)) throw Error('Invalid planning budget');
          const remaining = { ...limits }, used = Object.fromEntries(keys.map(k => [k, 0]));
          return {
            available: key => remaining[key],
            charge(key, amount) {
              if (!keys.includes(key) || !Number.isSafeInteger(amount) || amount < 0 || amount > remaining[key]) return false;
              remaining[key] -= amount; used[key] += amount; return true;
            },
            snapshot: () => ({ remaining: { ...remaining }, used: { ...used } })
          };
        }

        // Digit DP finds the first integer meeting a requested minimum profile without
        // enumerating the intervening integers. Counts are saturated at the requested minima.
        function nextPattern(lower, min69, min420, budget) {
          if (!Number.isSafeInteger(lower) || lower < 0 || !Number.isInteger(min69) || !Number.isInteger(min420) ||
              min69 < 0 || min420 < 0 || !budget || !Number.isSafeInteger(budget.remaining) || budget.remaining < 0) throw Error('Invalid target request');
          const ceiling = String(MAX_TRAINING_STAT - 1);
          for (let length = String(lower).length; length <= ceiling.length; length++) {
            const low = length === String(lower).length ? String(lower) : '1' + '0'.repeat(length - 1);
            const high = length === ceiling.length ? ceiling : '9'.repeat(length);
            const memo = new Set();
            function search(pos, prev, a, b, lowTight, highTight) {
              if (--budget.remaining < 0) return null;
              if (pos === length) return a >= min69 && b >= min420 ? '' : null;
              if (a + Math.ceil((length - pos) / 2) < min69 || b + Math.ceil((length - pos + 1) / 3) < min420) return null;
              const key = [pos, prev, a, b, lowTight, highTight].join(':');
              if (memo.has(key)) return null;
              const lo = Math.max(pos === 0 && length > 1 ? 1 : 0, lowTight ? Number(low[pos]) : 0);
              const hi = highTight ? Number(high[pos]) : 9;
              for (let digit = lo; digit <= hi; digit++) {
                const token = prev + digit;
                const aa = Math.min(min69, a + (token.endsWith('69') ? 1 : 0));
                const bb = Math.min(min420, b + (token.endsWith('420') ? 1 : 0));
                const suffix = search(pos + 1, token.slice(-2), aa, bb, lowTight && digit === lo && digit === Number(low[pos]), highTight && digit === Number(high[pos]));
                if (suffix !== null) return String(digit) + suffix;
                if (budget.remaining < 0) return null;
              }
              memo.add(key); return null;
            }
            const value = search(0, '', 0, 0, true, true);
            if (value !== null) return Number(value);
            if (budget.remaining < 0) return null;
          }
          return null;
        }

        function generateTargets(lower, budget) {
          const found = new Map();
          for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5 - a; b++) {
            if (!a && !b) continue;
            let cursor = lower;
            for (let i = 0; i < 2; i++) {
              const n = nextPattern(cursor, a, b, budget);
              if (n === null) break;
              const p = digitProfile(String(n));
              // A ten-integer block is cheap to verify exactly and preserves width
              // where a fixed prefix has the same full digit profile for every suffix.
              let upper = n + 1;
              const end = Math.min(MAX_TRAINING_STAT, Math.floor(n / 10) * 10 + 10);
              while (upper < end && budget.remaining > 0) {
                budget.remaining--;
                const q = digitProfile(String(upper));
                if (q.count69 !== p.count69 || q.count420 !== p.count420) break;
                upper++;
              }
              found.set(n, { lower: n, upper, ...p });
              // Appending a free decimal digit yields a wider, later interval when
              // all ten values have the same complete digit profile.
              const wide = n * 10;
              if (wide >= lower && wide + 10 <= MAX_TRAINING_STAT && budget.remaining >= 10) {
                let same = true;
                for (let j = 0; j < 10; j++) {
                  budget.remaining--;
                  const q = digitProfile(String(wide + j));
                  if (q.count69 !== p.count69 || q.count420 !== p.count420) same = false;
                }
                if (same) found.set(wide, { lower: wide, upper: wide + 10, ...p });
              }
              cursor = upper;
            }
            if (budget.remaining < 0) return { status: 'limit', targets: [...found.values()] };
          }
          return { status: 'selective', targets: [...found.values()].sort((a,b) => a.lower - b.lower) };
        }

        // Repeated sessions restart at the supplied restored happiness; within each
        // session the mean happiness loss is approximated at its midpoint. This is a
        // conditional ranking estimate, not a path or a bound on actual expenditure.
        function estimateEnergy({ start, target, gym, stat, perk, happiness, restoredHappiness, sessionEnergy, maxSessions, maxWork = Number.MAX_SAFE_INTEGER }) {
          if (![start,target,happiness,restoredHappiness,sessionEnergy,maxSessions].every(Number.isFinite) ||
              start < 0 || target < start || target > MAX_TRAINING_STAT || happiness < 0 || happiness > 99999 || restoredHappiness < 0 || restoredHappiness > 99999 ||
              !Number.isSafeInteger(sessionEnergy) || sessionEnergy <= 0 || !Number.isSafeInteger(maxSessions) || maxSessions <= 0 ||
              !Number.isSafeInteger(gym?.energy) || gym.energy <= 0 || !Number.isSafeInteger(maxWork) || maxWork < 0) throw Error('Invalid estimation inputs');
          const trains = Math.floor(sessionEnergy / gym.energy);
          if (!trains) return { status: 'unavailable', energy: null, sessions: 0, work: 0 };
          if (start >= target) return { status: 'estimated', energy: 0, sessions: 0, landing: start, work: 0 };
          let work = 0;
          const exhausted = {};
          const charge = () => { if (work >= maxWork) throw exhausted; work++; };
          function coefficients(initialHappy) {
            const happy = Math.max(0, initialHappy - trains * solver.happyLoss(gym.energy) / 2);
            charge(); const g0 = solver.gain(0, happy, gym, stat, perk);
            charge(); const g1 = solver.gain(1, happy, gym, stat, perk);
            return g0 && g1 ? { q: 1 + g1.mean - g0.mean, b: g0.mean } : null;
          }
          function advance(x, coeff, n) {
            charge();
            const delta = coeff.q - 1;
            return delta === 0 ? x + n * coeff.b : x * Math.exp(n * Math.log1p(delta)) + coeff.b * Math.expm1(n * Math.log1p(delta)) / delta;
          }
          function partial(x, coeff) {
            let lo = 1, hi = trains;
            while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (advance(x, coeff, mid) >= target) hi = mid; else lo = mid + 1; }
            return { count: lo, landing: advance(x, coeff, lo) };
          }
          try {
          const first = coefficients(happiness), restored = coefficients(restoredHappiness);
          if (!first || !restored) return { status: 'unavailable', energy: null, sessions: 0, work };
          const afterFirst = advance(start, first, trains);
          if (afterFirst >= target) { const end = partial(start, first); return { status: 'estimated', energy: end.count * gym.energy, sessions: 1, landing: end.landing, beforeLanding: advance(start, first, end.count - 1), work }; }
          if (maxSessions === 1) return { status: 'limit', energy: null, sessions: 1, work };
          // Every restored session uses the same affine train recurrence, so complete
          // sessions compose into one affine recurrence. Search session count in log time.
          const sessionQ = Math.exp(trains * Math.log1p(restored.q - 1));
          const sessionB = advance(0, restored, trains);
          const sessionCoeff = { q: sessionQ, b: sessionB };
          if (advance(afterFirst, sessionCoeff, maxSessions - 1) < target)
            return { status: 'limit', energy: null, sessions: maxSessions, work };
          let lo = 1, hi = maxSessions - 1;
          while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (advance(afterFirst, sessionCoeff, mid) >= target) hi = mid; else lo = mid + 1; }
          const before = advance(afterFirst, sessionCoeff, lo - 1), end = partial(before, restored);
          return { status: 'estimated', energy: (trains * lo + end.count) * gym.energy, sessions: lo + 1, landing: end.landing, beforeLanding: advance(before, restored, end.count - 1), work };
          } catch (error) {
            if (error !== exhausted) throw error;
            return { status: 'limit', reason: 'work', energy: null, sessions: null, work };
          }
        }

        module.exports = { nextPattern, generateTargets, estimateEnergy };

        // Recovery-screen availability is a conditional ranking category, not a
        // modeled completion guarantee or a fixed recovery-cost penalty.
        function compareAssignments(a, b) {
          return a.unresolvedRecovery - b.unresolvedRecovery || a.estimatedEnergy - b.estimatedEnergy || a.uncertainTargets - b.uncertainTargets;
        }

        // A selective exploratory assignment; it never claims global optimality.
        function selectLongTerm({ stats, gyms, perks, happiness, restoredHappiness, sessionEnergy, limits, previousPlan, budgetLedger }) {
          const account = inspectAccount(stats);
          if (account.qualification === 'unknown') return { status: 'unknown', account };
          if (account.qualification === 'detected') return { status: 'qualified', account };
          if (!limits || !Number.isSafeInteger(limits.targetWork) || !Number.isSafeInteger(limits.maxSessions) ||
              !Number.isSafeInteger(limits.maxAssignments) || !Number.isSafeInteger(limits.perStat) ||
              Math.min(limits.targetWork, limits.maxSessions, limits.maxAssignments, limits.perStat) < 1) throw Error('Invalid limits');
          if (budgetLedger) {
            limits = { ...limits, targetWork: Math.min(limits.targetWork, budgetLedger.available('targetWork')),
              maxSessions: Math.min(limits.maxSessions, budgetLedger.available('estimatorWork')),
              maxAssignments: Math.min(limits.maxAssignments, budgetLedger.available('assignments')) };
            if (!limits.targetWork || !limits.maxSessions || !limits.maxAssignments)
              return { status: 'limit', reason: 'planning-budget', account, budget: budgetLedger.snapshot() };
          }
          const budget = { remaining: limits.targetWork }, groups = {}, gymByStat = {}, sessionWork = { remaining: limits.maxSessions };
          let exhausted = false, prunedCandidates = 0, rejectedFirstTrain = 0;
          for (const stat of NAMES) {
            const state = account.stats[stat], integer = Number(state.integer);
            groups[stat] = [{ unchanged: true, lower: integer, upper: integer + 1, ...state.profile, energy: 0 }];
            const gym = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.energy <= sessionEnergy && Number.isFinite(g.dots?.[stat]) && g.dots[stat] > 0)
              .sort((a,b) => b.dots[stat] - a.dots[stat])[0];
            gymByStat[stat] = gym;
            if (state.protected || integer >= MAX_TRAINING_STAT || !gym || !(perks?.[stat] > 0)) continue;
            const generated = generateTargets(integer + 1, budget);
            if (generated.status === 'limit') exhausted = true;
            const options = [];
            const candidates = [...generated.targets];
            const old = previousPlan?.targets?.[stat];
            if (old && !old.unchanged && Number.isSafeInteger(old.lower) && Number.isSafeInteger(old.upper) &&
                old.lower >= integer && old.upper > old.lower && old.upper <= MAX_TRAINING_STAT &&
                !candidates.some(t => t.lower === old.lower && t.upper === old.upper)) {
              const profile = digitProfile(String(old.lower));
              if (old.upper - old.lower <= 10 && Array.from({length: old.upper - old.lower}, (_, i) => digitProfile(String(old.lower + i)))
                  .every(p => p.count69 === profile.count69 && p.count420 === profile.count420))
                candidates.push({ lower: old.lower, upper: old.upper, ...profile });
            }
            const eligible = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.energy <= sessionEnergy && g.dots?.[stat] > 0);
            for (const target of candidates) {
              const screenCost = eligible.length * solver.STRESS_CASES.length;
              if (budget.remaining < screenCost) { exhausted = true; break; }
              budget.remaining -= screenCost;
              const first = eligible.flatMap(g => solver.STRESS_CASES.map(stress => solver.oneTrainEnvelope([integer, integer + 1], happiness, { gym:g }, stat, perks[stat], stress)));
              if (first.length && first.every(range => range && range[0] >= target.upper)) { rejectedFirstTrain++; continue; }
              if (sessionWork.remaining <= 0) { exhausted = true; break; }
              const estimate = estimateEnergy({ start: integer, target: target.lower, gym, stat, perk: perks[stat], happiness,
                restoredHappiness, sessionEnergy, maxSessions: Math.floor(Number.MAX_SAFE_INTEGER / sessionEnergy), maxWork: sessionWork.remaining });
              sessionWork.remaining -= estimate.work;
              if (sessionWork.remaining < 0) { sessionWork.remaining = 0; exhausted = true; break; }
              if (estimate.status === 'estimated') {
                const inside = estimate.landing >= target.lower && estimate.landing < target.upper;
                let recoveryStatus = inside ? 'nominal-inside' : 'unresolved', recoveryLowerBound = null;
                if (!inside && estimate.landing <= MAX_TRAINING_STAT) {
                  const later = candidates.filter(t => t.lower >= target.upper && t.count69 === target.count69 && t.count420 === target.count420)
                    .slice(0, 7).map(t => [t.lower, t.upper]);
                  const recoveryCost = eligible.length + later.length + 1;
                  if (budget.remaining < recoveryCost) { exhausted = true; break; }
                  budget.remaining -= recoveryCost;
                  const screen = solver.prepareRecoveryScreen({ happiness: [0, Math.max(happiness, restoredHappiness)], gyms: eligible,
                    stat, perk: perks[stat], currentTarget: [target.lower, target.upper], laterTargets: later,
                    maxIntervals: 8, maxGyms: eligible.length, bias: -.003, spread: 2 });
                  const evidence = screen(estimate.landing);
                  recoveryLowerBound = evidence.minimumEnergyLowerBound;
                  if (recoveryLowerBound !== null) recoveryStatus = 'later-target-bound';
                }
                options.push({ ...target, energy: estimate.energy, gymId: gym.id, landing: estimate.landing,
                  landingStatus: inside ? 'nominal-inside' : 'uncertain-crossing', recoveryStatus, recoveryLowerBound });
              }
              else if (estimate.status === 'limit') exhausted = true;
            }
            // Recovery categories are conditional screening evidence, not success probabilities.
            options.sort((a,b) => (a.recoveryStatus === 'unresolved' ? 1 : 0) - (b.recoveryStatus === 'unresolved' ? 1 : 0) || a.energy - b.energy || b.upper - b.lower - (a.upper - a.lower));
            const diverse = [], seen = new Set();
            for (const option of options) { const key = option.count69 + ',' + option.count420; if (!seen.has(key)) { seen.add(key); diverse.push(option); } }
            for (const option of options) if (!diverse.includes(option)) diverse.push(option);
            const selected = diverse.slice(0, limits.perStat);
            const prior = old && options.find(o => o.lower === old.lower && o.upper === old.upper);
            if (prior && !selected.includes(prior)) selected.push(prior);
            prunedCandidates += Math.max(0, options.length - selected.length);
            groups[stat].push(...selected);
          }
          let visits = 0, best, retained;
          // Revalidate the prior assignment directly; it must not depend on its
          // position in the newly truncated candidate list or traversal budget.
          if (previousPlan?.targets) {
            const priorTargets = {};
            for (const name of NAMES) {
              const previous = previousPlan.targets[name];
              const match = groups[name].find(candidate => previous && candidate.lower === previous.lower && candidate.upper === previous.upper);
              if (!match) break;
              priorTargets[name] = match;
            }
            if (NAMES.every(name => priorTargets[name])) {
              const all = Object.values(priorTargets), a = all.reduce((n,t) => n + t.count69, 0), b = all.reduce((n,t) => n + t.count420, 0);
              if (a && b && a + b >= 5) retained = { targets: priorTargets, estimatedEnergy: all.reduce((n,t) => n + t.energy, 0),
                uncertainTargets: all.filter(t => t.landingStatus === 'uncertain-crossing').length,
                unresolvedRecovery: all.filter(t => t.recoveryStatus === 'unresolved').length };
            }
          }
          function visit(index, chosen, count69, count420, energy) {
            if (visits >= limits.maxAssignments) { exhausted = true; return; }
            if (index === NAMES.length) {
              visits++;
              if (count69 && count420 && count69 + count420 >= 5) {
                const candidate = { targets: { ...chosen }, estimatedEnergy: energy };
                candidate.uncertainTargets = Object.values(candidate.targets).filter(t => t.landingStatus === 'uncertain-crossing').length;
                candidate.unresolvedRecovery = Object.values(candidate.targets).filter(t => t.recoveryStatus === 'unresolved').length;
                if (!best || compareAssignments(candidate, best) < 0) best = candidate;
                if (previousPlan && NAMES.every(n => previousPlan.targets?.[n]?.lower === chosen[n].lower)) retained = candidate;
              }
              return;
            }
            const name = NAMES[index];
            for (let i = 0; i < groups[name].length; i++) {
              const candidate = groups[name][i];
              chosen[name] = candidate;
              visit(index + 1, chosen, count69 + candidate.count69, count420 + candidate.count420, energy + candidate.energy);
              if (visits >= limits.maxAssignments) { if (i + 1 < groups[name].length) exhausted = true; break; }
            }
          }
          visit(0, {}, 0, 0, 0);
          const selectedPlan = retained || best || null;
          const plan = selectedPlan && { ...selectedPlan, targets: Object.fromEntries(NAMES.map(name => {
            const selected = selectedPlan.targets[name];
            const alternatives = groups[name].filter(candidate => !candidate.unchanged && candidate !== selected);
            const same = alternatives.filter(candidate => candidate.count69 === selected.count69 && candidate.count420 === selected.count420);
            const recovery = new Map();
            for (const candidate of alternatives) {
              if (candidate.count69 === selected.count69 && candidate.count420 === selected.count420) continue;
              const others = NAMES.filter(n => n !== name).map(n => selectedPlan.targets[n]);
              const a = candidate.count69 + others.reduce((sum, t) => sum + t.count69, 0);
              const b = candidate.count420 + others.reduce((sum, t) => sum + t.count420, 0);
              if (!a || !b || a + b < 5) continue;
              const key = candidate.count69 + ',' + candidate.count420;
              if (!recovery.has(key)) recovery.set(key, { profile: { count69: candidate.count69, count420: candidate.count420 }, candidates: [] });
              recovery.get(key).candidates.push({ kind: 'interval', lower: candidate.lower, upper: candidate.upper });
            }
            return [name, { ...selected, equivalentTargets: same.map(t => ({ lower: t.lower, upper: t.upper })),
              recoveryGroups: [...recovery.values()] }];
          })) };
          if (budgetLedger) {
            budgetLedger.charge('targetWork', limits.targetWork - Math.max(0, budget.remaining));
            budgetLedger.charge('estimatorWork', limits.maxSessions - sessionWork.remaining);
            budgetLedger.charge('assignments', visits);
          }
          return { status: plan ? 'estimated' : exhausted ? 'limit' : 'unresolved', plan, account,
            ...(budgetLedger ? { budget: budgetLedger.snapshot() } : {}),
            coverage: { targetGeneration: 'selective', complete: false, prunedCandidates, rejectedFirstTrain, assignmentsVisited: visits, exhausted,
              targetWorkUsed: limits.targetWork - Math.max(0, budget.remaining), estimatorWorkUsed: limits.maxSessions - sessionWork.remaining },
            assumptions: { sessionEnergy, restoredHappiness, withinSession: 'midpoint', interStat: 'independent' } };
        }

        // Only batches whose upper envelope remains below the selected interval are
        // returned. Crossing a target hands control to the accepted local engine.
        function progression({ stat, current, target, equivalentTargets = target?.equivalentTargets ?? [], recoveryGroups = [], gyms, perk, happiness, happinessUpper, naturalHappinessMax, transitionWindow = null, available, maxTrains, localLimits, localEnergyBudget, budgetLedger }) {
          if (naturalHappinessMax !== undefined && (!Number.isFinite(naturalHappinessMax) || naturalHappinessMax < 0 || naturalHappinessMax > 99999))
            return { status: 'unavailable' };
          // This immediate decision assumes no unobserved future happiness boost.
          // Recompute from fresh state whenever happiness or its natural maximum changes.
          if (happinessUpper === undefined) happinessUpper = naturalHappinessMax === undefined ? 99999 : Math.max(happiness, naturalHappinessMax);
          if (!NAMES.includes(stat) || !current || current.protected || !Number.isSafeInteger(target?.lower) ||
              !Number.isFinite(happiness) || !Number.isFinite(happinessUpper) || happinessUpper < happiness || happinessUpper > 99999 || (transitionWindow !== null && (!Number.isSafeInteger(transitionWindow) || transitionWindow < 0)) || !Number.isSafeInteger(available) || available < 0 || !Number.isSafeInteger(maxTrains) || maxTrains < 1)
            return { status: 'unavailable' };
          let transitionExhausted = false;
          const chargeTransition = n => { const ok = !budgetLedger || budgetLedger.charge('transitionWork', n); if (!ok) transitionExhausted = true; return ok; };
          if (!chargeTransition(1)) return { status: 'limit', reason: 'transition-work' };
          const state = require('./nice-targets').currentStat(current);
          if (!state) return { status: 'unavailable' };
          const profile = digitProfile(String(target.lower));
          const validInterval = t => {
            if (!Number.isSafeInteger(t?.lower) || !Number.isSafeInteger(t?.upper) || t.lower < 0 || t.upper <= t.lower ||
                t.upper > MAX_TRAINING_STAT || t.upper - t.lower > 1000) return false;
            for (let x = t.lower; x < t.upper; x++) {
              if (!chargeTransition(1)) return false;
              const p = digitProfile(String(x));
              if (p.count69 !== profile.count69 || p.count420 !== profile.count420) return false;
            }
            return true;
          };
          if (!validInterval(target) || !Array.isArray(equivalentTargets) || equivalentTargets.length > 32 ||
              !equivalentTargets.every(validInterval) || !Array.isArray(recoveryGroups))
            return transitionExhausted ? { status:'limit', reason:'transition-work' } : { status: 'unavailable' };
          const union = [target, ...equivalentTargets].sort((a,b) => a.lower - b.lower);
          const handoff = () => {
            if (!localLimits || !Number.isSafeInteger(localEnergyBudget)) return { status: 'precision-handoff', target: [target.lower, target.upper] };
            const group = { profile, minEnergy: 0,
              candidates: union.map(t => ({ kind: 'interval', lower: t.lower, upper: t.upper })) };
            if (budgetLedger && (!budgetLedger.available('handoffs') || !budgetLedger.available('localWork') || !budgetLedger.available('localBytes')))
              return { status: 'limit', reason: 'local-budget', target: [target.lower, target.upper], budget: budgetLedger.snapshot() };
            const effectiveLimits = budgetLedger ? { ...localLimits,
              maxWork: Math.min(localLimits.maxWork, budgetLedger.available('localWork')),
              maxBytes: Math.min(localLimits.maxBytes, budgetLedger.available('localBytes')) } : localLimits;
            if (budgetLedger) budgetLedger.charge('handoffs', 1);
            const local = require('./nice-training').evaluateProfile({ group, current: state, happiness: { expected: happiness, bounds: [happiness, happiness] },
              gyms, stat, perk, recoveryGroups, energyBudget: localEnergyBudget, available, limits: effectiveLimits });
            if (budgetLedger && (!budgetLedger.charge('localWork', local.work) || !budgetLedger.charge('localBytes', local.estimatedBytes)))
              throw Error('Local accounting exceeded budget');
            return { status: 'precision-handoff', target: [target.lower, target.upper], local,
              deferredRecoveryGroups: recoveryGroups.length ? [] : (target.recoveryGroups ?? []),
              ...(budgetLedger ? { budget: budgetLedger.snapshot() } : {}) };
          };
          if (Number(state.integer) >= target.lower) return handoff();
          const gym = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.energy <= available && g.dots?.[stat] > 0)
            .sort((a,b) => b.dots[stat] - a.dots[stat])[0];
          if (!gym) return { status: 'waiting' };
          const precise = current.kind === 'precise' ? Number(current.value) : null;
          if (precise !== null && !Number.isFinite(precise)) return { status: 'unavailable' };
          let ranges = solver.STRESS_CASES.map(() => precise === null ? [Number(state.integer), Number(state.integer) + 1] : [precise, precise]);
          let count = 0, max = Math.min(maxTrains, Math.floor(available / gym.energy));
          // The maintained optimistic bound assumes the supplied happiness upper bound and
          // the positive-bias/doubled-spread scenario. It is conditional on the gain
          // model and not a formal floating-point proof. Query the highest possible
          // current stat so hidden decimals cannot delay a required handoff.
          const eligibleGyms = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.dots?.[stat] > 0);
          if (transitionWindow !== null && !chargeTransition(eligibleGyms.length + union.length)) return { status:'limit', reason:'transition-work' };
          const lowerBound = transitionWindow === null ? null : solver.prepareRecoveryScreen({ happiness:[0,happinessUpper], gyms:eligibleGyms, stat, perk,
            currentTarget:[union[0].lower,union[0].upper], laterTargets:union.slice(1).map(t=>[t.lower,t.upper]),
            maxIntervals:union.length, maxGyms:eligibleGyms.length, bias:.003, spread:2 })(ranges[0][1]).minimumEnergyLowerBound;
          // A null bound is ambiguous, not evidence that the target is distant.
          if (transitionWindow !== null && (lowerBound === null || lowerBound <= transitionWindow + max * gym.energy)) {
            const result = handoff();
            return { ...result, transition: { lowerBound, window:transitionWindow, batchBuffer:max * gym.energy, basis:'optimistic-model', happinessUpper } };
          }
          while (count < max) {
            if (!chargeTransition(solver.STRESS_CASES.length * (eligibleGyms.length + union.length + 1)))
              return { status:'limit', reason:'transition-work' };
            const next = ranges.map((range, i) => solver.oneTrainEnvelope(range, happiness, { gym }, stat, perk, solver.STRESS_CASES[i]));
            if (next.some(range => !range || range[1] >= union[0].lower)) break;
            // Do not advance to a state from which even the most favorable next
            // modeled train cannot land in any equivalent target. Use the lowest
            // possible post-batch happiness and all eligible gyms to weaken exclusion.
            const eligible = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.dots?.[stat] > 0);
            const minHappy = Math.max(0, happiness - (count + 1) * Math.round(gym.energy * 6 / 10));
            const check = solver.prepareRecoveryScreen({ happiness:[minHappy,happiness], gyms:eligible, stat, perk,
              currentTarget:[union[0].lower,union[0].upper], laterTargets:union.slice(1).map(t=>[t.lower,t.upper]),
              maxIntervals:union.length, maxGyms:eligible.length, bias:-.003, spread:2 });
            if (next.some(range => check(range[1]).intervals.every(item => item.status === 'passed' || item.status === 'skipped-next-train'))) break;
            ranges = next; count++;
          }
          return count ? { status: 'progression', action: { gym, count, cost: count * gym.energy }, modeledUpper: Math.max(...ranges.map(r => r[1])) }
            : handoff();
        }

        module.exports.createPlanningBudget = createPlanningBudget;
        module.exports.compareAssignments = compareAssignments;
        module.exports.selectLongTerm = selectLongTerm;
        module.exports.progression = progression;
      },
      './nice-orchestration': (module, require) => {
        'use strict';

        const { inspectAccount } = require('./nice-targets');
        const { createPlanningBudget, selectLongTerm, progression } = require('./nice-long-term');
        const { recommendNice } = require('./nice-recommendation');

        const STATS = ['strength', 'speed', 'defense', 'dexterity'];
        const DEFAULTS = {
          budget: { targetWork: 400000, estimatorWork: 1000000, assignments: 5000,
            transitionWork: 1000000, localWork: 1000000, localBytes: 8000000, handoffs: 4 },
          selection: { targetWork: 400000, maxSessions: 1000000, maxAssignments: 5000, perStat: 6 },
          local: { maxWork: 1000000, maxBytes: 8000000 }
        };

        // Session-owned state: only energy and precise fractional readings may change
        // without refreshing the assignment. No plan survives an identity reset.
        function createPlanner() {
          let retained, signature, selection, globalPlan, globalCache, localCache;
          function plan({ stats, gyms, perks, happiness, naturalHappinessMax, sessionEnergy, available,
            activeGym, limits = DEFAULTS, budgetLedger, recalculate = false }) {
            const account = inspectAccount(stats);
            if (account.qualification === 'detected') return { status: 'qualified', account };
            if (account.qualification === 'unknown') return { status: 'unknown-observation', account };
            if (!Number.isSafeInteger(sessionEnergy) || sessionEnergy <= 0 || !Number.isSafeInteger(available) || available < 0 ||
                !Number.isFinite(happiness) || happiness < 0 || happiness > 99999 || !Array.isArray(gyms) || !perks ||
                (naturalHappinessMax != null && (!Number.isFinite(naturalHappinessMax) || naturalHappinessMax < 0 || naturalHappinessMax > 99999)))
              return { status: 'unavailable', account };
            const ledger = budgetLedger || createPlanningBudget(limits.budget);
            const key = JSON.stringify([STATS.map(s => [account.stats[s].integer, account.stats[s].protected, perks[s]]),
              gyms, happiness, naturalHappinessMax ?? null, sessionEnergy, limits.selection]);
            if (recalculate || !retained || signature !== key) {
              selection = selectLongTerm({ stats, gyms, perks, happiness,
                restoredHappiness: naturalHappinessMax ?? happiness, sessionEnergy, limits: limits.selection,
                previousPlan: recalculate ? null : retained, budgetLedger: ledger });
              retained = selection.plan || null;
              signature = retained ? key : null;
            }
            if (!retained) return { ...selection, budget: ledger.snapshot() };
            const base = { account, plan: retained, selection, estimatedRemainingEnergy: retained.estimatedEnergy };
            // Compare complete near-term allocations using the accepted global policy.
            // Its independent screen and allocation limits share the remaining ledger;
            // charge their reported consumption, or the full reservation on early exit.
            if (retained.estimatedEnergy <= Math.max(sessionEnergy, available)) {
              const work = Math.min(500000, Math.floor(ledger.available('localWork') / 2));
              const bytes = Math.min(4000000, Math.floor(ledger.available('localBytes') / 2));
              const caps = { maxWork: work, maxBytes: bytes, maxBlocks: 100000, maxIntervals: 100000,
                maxProfiles: 10000, maxAllocations: 100000 };
              // The estimate guides the search horizon; it is not evidence that the
              // route can actually be completed for that amount. Affordability is
              // evaluated separately against the current energy.
              const horizon = Math.min(Math.max(sessionEnergy, retained.estimatedEnergy), retained.estimatedEnergy * 2);
              const cacheKey = JSON.stringify([stats, gyms, perks, happiness, horizon, limits, activeGym]);
              if (!recalculate && globalCache?.key === cacheKey) {
                const saved = globalCache.result;
                const affordable = saved.recommendation.action.cost <= available;
                return { ...base, ...saved, status: affordable ? 'candidate' : 'insufficient-energy',
                  recommendation: { ...saved.recommendation, affordable }, longTermPlan: retained,
                  phase: 'global', budget: ledger.snapshot() };
              }
              if (!work || !bytes || !ledger.charge('handoffs', 1))
                return { ...base, status: 'limit', budget: ledger.snapshot() };
              const global = recommendNice({ stats, gyms, perks, happiness,
                energyBudget: horizon, available, activeGym,
                previousPlan: globalPlan, recalculate,
                limits: { batchSize: 2, screen: caps, allocation: { ...caps, maxProfileWork: Math.floor(work / 2),
                  maxProfileBytes: Math.floor(bytes / 2), maxPathsPerOrder: 3 } } });
              const search = global.search;
              const actualWork = Number.isSafeInteger(search?.screenWork) && Number.isSafeInteger(search?.work)
                ? search.screenWork + search.work : 2 * work;
              const actualBytes = Number.isSafeInteger(search?.screenBytes) && Number.isSafeInteger(search?.estimatedBytes)
                ? search.screenBytes + search.estimatedBytes : 2 * bytes;
              if (!ledger.charge('localWork', actualWork) || !ledger.charge('localBytes', actualBytes))
                throw Error('Global accounting exceeded budget');
              globalPlan = global.plan || null;
              globalCache = ['candidate', 'insufficient-energy'].includes(global.status) && !global.search?.exhausted
                ? { key: cacheKey, result: global } : undefined;
              if (['candidate', 'insufficient-energy', 'precision-required', 'search-limit'].includes(global.status))
                return { ...base, ...global, longTermPlan: retained, phase: 'global', budget: ledger.snapshot() };
            }
            const remaining = STATS.filter(name => {
              const target = retained.targets[name], current = account.stats[name].profile;
              return !target.unchanged && (target.count69 !== current.count69 || target.count420 !== current.count420);
            });
            // Each stage is replanned from observed happiness after training. The
            // individual estimates are a conditional ordering heuristic, not a
            // forecast that assumes happiness is restored between adjacent stages.
            remaining.sort((a, b) => retained.targets[a].energy - retained.targets[b].energy);
            const stat = remaining[0];
            if (!stat) return { ...base, status: 'unresolved', budget: ledger.snapshot() };
            const target = retained.targets[stat];
            const batchEnergy = Math.max(sessionEnergy, available);
            const cheapest = Math.min(...gyms.filter(g => g.available && g.dots?.[stat] > 0).map(g => g.energy));
            if (!Number.isFinite(cheapest)) return { ...base, status: 'unavailable', budget: ledger.snapshot() };
            const localKey = JSON.stringify([stats, gyms, perks, happiness, naturalHappinessMax, sessionEnergy,
              batchEnergy, limits, activeGym, target, stat]);
            if (!recalculate && localCache?.key === localKey) {
              const saved = localCache.result;
              const affordable = saved.recommendation.action.cost <= available;
              return { ...saved, ...base, status: affordable ? 'candidate' : 'insufficient-energy',
                recommendation: { ...saved.recommendation, affordable }, budget: ledger.snapshot() };
            }
            const result = progression({ stat, current: stats[stat], target, recoveryGroups: target.recoveryGroups ?? [], gyms,
              perk: perks[stat], happiness, ...(naturalHappinessMax == null ? {} : { naturalHappinessMax }),
              transitionWindow: 700, available: Math.max(available, cheapest), maxTrains: Math.max(1, Math.floor(batchEnergy / cheapest)),
              localEnergyBudget: 700 + batchEnergy, localLimits: limits.local, budgetLedger: ledger });
            const finish = extra => {
              const output = { ...base, ...extra, budget: ledger.snapshot() };
              // Reuse only when the handoff is required even with no batch buffer.
              // Preserve the complete original evidence, including any search limit.
              if (extra.phase === 'precision' && extra.recommendation &&
                  result.status === 'precision-handoff' &&
                  (!result.transition || result.transition.lowerBound === null || result.transition.lowerBound <= 700))
                localCache = { key: localKey, result: output };
              else localCache = undefined;
              return output;
            };
            if (result.status === 'progression') return finish({ status: result.action.cost <= available ? 'candidate' : 'insufficient-energy',
              phase: 'progression', recommendation: recommendation(stat, result.action, available, activeGym, result) });
            if (result.status !== 'precision-handoff') return finish({ status: result.status, detail: result });
            const local = result.local;
            if (!local) return finish({ status: 'unresolved', phase: 'precision', detail: result });
            const ranked = local.candidates.filter(c => ['covered', 'covered-continuation', 'numerical'].includes(c.kind) && c.action)
              .sort((a, b) => {
                const tier = c => c.kind === 'covered' ? 0 : c.kind === 'covered-continuation' ? 1 : 2;
                const fixed = c => c.kind === 'covered-continuation' ?
                  Math.min(...c.followups.map(f => f.coveredSequenceEnergy)) : c.action.cost;
                return (tier(a) === 2) - (tier(b) === 2) || fixed(a) - fixed(b) || tier(a) - tier(b);
              });
            const candidate = ranked[0];
            if (candidate) return finish({ status: candidate.action.cost <= available ? 'candidate' : 'insufficient-energy',
              phase: 'precision', recommendation: recommendation(stat, candidate.action, available, activeGym, candidate), detail: result });
            // The accepted local policy also admits a prefix that remains below every
            // target and leads to one common precision opportunity. Reobserve after it.
            const prefix = local.candidates.find(c => c.kind === 'precision-handoff' && c.action &&
              c.precisionOpportunities?.some(o => o.keptBelowTargets && o.targetIntersections.length &&
                o.targetIntersections.every(t => t[0] === o.targetIntersections[0][0] && t[1] === o.targetIntersections[0][1])));
            if (prefix) return finish({ status: prefix.action.cost <= available ? 'candidate' : 'insufficient-energy',
              phase: 'precision', recommendation: { ...recommendation(stat, prefix.action, available, activeGym, prefix),
                precisionAfterBatch: true }, detail: result });
            if (stats[stat].kind !== 'precise' && local.coverage.numericalStatus === 'precise-observation-needed')
              return finish({ status: 'precision-required', phase: 'precision', precision: { stat }, detail: result });
            return finish({ status: local.status === 'limit' ? 'search-limit' : 'unresolved', phase: 'precision', detail: result });
          }
          return { plan, invalidateResults: () => { globalCache = localCache = undefined; },
            reset: () => { retained = signature = selection = globalPlan = globalCache = localCache = undefined; } };
        }

        function recommendation(stat, action, available, activeGym, evidence) {
          return { stat, action, affordable: action.cost <= available, gymMatches: action.gym.id === activeGym,
            immediateEnergy: action.cost, executionStatus: 'requires-live-validation', supportingEvidence: evidence };
        }

        module.exports = { createPlanner, DEFAULTS };
      },
      './nice-session': (module, require) => {
        'use strict';

        const { createPlanner, DEFAULTS } = require('./nice-orchestration');
        const { createPlanningBudget } = require('./nice-long-term');
        const { inspectAccount } = require('./nice-targets');

        const LOG_TYPES = { strength: 5300, defense: 5301, speed: 5302, dexterity: 5303 };
        const STATS = Object.keys(LOG_TYPES);
        const KEY_URL = 'https://www.torn.com/preferences.php#tab=api?step=addNewKey&user=basic,gym,perks,log&logIds=125&title=gym-advisor';
        function validatePermissions(payload, mode = 'nice') {
          const info = payload?.info ?? payload;
          const selections = info?.selections?.user;
          const required = mode === 'normal' ? ['perks'] : ['basic', 'gym', 'perks', 'log'];
          if (!Array.isArray(selections) || !required.every(name => selections.includes(name))) return false;
          if (mode === 'normal') return true;
          const log = info?.access?.log;
          if (log?.custom_permissions === false) return true;
          if (log?.custom_permissions !== true || !Array.isArray(log.available)) return false;
          const ids = new Set(log.available.flatMap(entry => Array.isArray(entry?.log_ids) ? entry.log_ids : []));
          return Object.values(LOG_TYPES).every(id => ids.has(id));
        }
        const integer = value => Number.isSafeInteger(value) && value >= 0;
        const accountId = value => integer(value) && value > 0;

        function nativeDigits(text) {
          const clean = text?.trim();
          if (typeof clean !== 'string' || !/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?$/.test(clean)) return null;
          return clean.replaceAll(',', '').split('.')[0];
        }

        function readSelfAccount(document) {
          const ids = selector => [...document.querySelectorAll(selector)].map(link => {
            try { const url = new URL(link.href, 'https://www.torn.com');
              if (url.protocol !== 'https:' || !['www.torn.com', 'torn.com'].includes(url.hostname) || url.pathname !== '/profiles.php') return null;
              const id = url.searchParams.get('XID');
              return /^[1-9]\d*$/.test(id || '') && accountId(Number(id)) ? Number(id) : null;
            } catch (_) { return null; }
          }).filter(Boolean);
          const header = new Set(ids('#header-root a[href*="profiles.php"]'));
          const sidebar = new Set(ids('#sidebarroot [class*="menuValue__"] a[href*="profiles.php"], #sidebarroot a[class*="menuValue__"][href*="profiles.php"]'));
          const matches = [...sidebar].filter(id => header.has(id));
          return matches.length === 1 ? matches[0] : null;
        }
        function readNativeGym({ document, location, catalogue, disabledByAdvisor, account, warStacking }) {
          if (document.visibilityState !== 'visible' || !document.hasFocus() ||
              !(location.pathname === '/gym.php' ||
              ['/loader.php', '/loader2.php'].includes(location.pathname) && new URLSearchParams(location.search).get('sid') === 'gym'))
            return null;
          const root = document.querySelector('#gymroot');
          if (!root || !accountId(account) || warStacking) return null;
          const text = root.innerText || '';
          const name = text.match(/\bWelcome to\s+([^!\n]{2,60})!/i)?.[1]?.trim().toLowerCase();
          const entry = catalogue.get(name);
          if (!entry || !integer(entry.energy) || !entry.energy) return null;
          const energyMatch = text.match(/\byou have\s+([\d,]+)\s*\/\s*([\d,]+)\s+energy(?:\s+available)?\b/i);
          const energyText = energyMatch?.[1];
          const happyParts = document.querySelector('#sidebarroot [class*="happy___"] [class*="barValue___"]')
            ?.textContent.split('/').map(part => part.trim());
          const happyText = happyParts?.[0];
          const resource = token => {
            const raw = nativeDigits(token);
            return raw !== null && !token.includes('.') && integer(Number(raw)) ? Number(raw) : null;
          };
          const happiness = resource(happyText), energy = resource(energyText);
          if (happiness === null || happiness > 99999 || energy === null) return null;
          const stats = {}, success = {};
          for (const stat of STATS) {
            const tile = root.querySelector(`li[class*="${stat}___"]`);
            const value = nativeDigits(tile?.querySelector('[class*="propertyValue"], .stat-value')?.textContent);
            if (value === null) return null;
            const train = [...tile.querySelectorAll('button')].find(button => /^train$/i.test(button.textContent.trim()));
            if (!train) return null;
            const protectedStat = tile.classList.contains('tt-gym-locked') &&
              tile.querySelector('.tt-stat-checkbox')?.checked === true;
            success[stat] = [...tile.classList].some(name => /^success__/.test(name));
            stats[stat] = { kind: 'native', value, protected: protectedStat };
          }
          const gyms = new Map([[entry.id, { ...entry, available: true }]]);
          const observed = new Map();
          for (const button of root.querySelectorAll?.('button[class*="gymButton___"]') ?? []) {
            const ids = new Set();
            for (const icon of button.querySelectorAll('[class*="gym-"]')) for (const token of (icon.className?.toString() || '').split(/\s+/)) {
              const match = token.match(/^gym-(\d+)(?:___[\w-]+)?$/);
              if (match) ids.add(Number(match[1]));
            }
            if (ids.size !== 1) continue;
            const id = [...ids][0];
            const modifiers = [...button.classList].filter(c => /^[a-zA-Z][\w-]*___[\w-]+$/.test(c) &&
              !/^(?:gymButton___|tt-|tga-)/i.test(c)).map(c => c.split('___')[0]);
            const purchased = modifiers.length === 1 && modifiers[0] === 'active' || modifiers.length === 0 && id <= 24;
            observed.set(id, observed.has(id) ? observed.get(id) && purchased : purchased);
          }
          for (const [id, purchased] of observed) {
            const gym = [...catalogue.values()].find(item => item.id === id);
            if (purchased && gym) gyms.set(id, { ...gym, available: true });
            else { gyms.delete(id); if (id === entry.id) return null; }
          }
          const energyMax = resource(energyMatch?.[2]), naturalHappinessMax = happyParts?.length === 2 ? resource(happyParts[1]) : null;
          return { account, view: root, route: location.href, stats, success, happiness, energy, energyMax,
            naturalHappinessMax: naturalHappinessMax !== null && naturalHappinessMax <= 99999 ? naturalHappinessMax : null,
            gyms: [...gyms.values()], activeGym: entry.id };
        }

        function validateGymLog(payload, stat, snapshot, barrier, nowSeconds) {
          const type = LOG_TYPES[stat];
          if (!type || !accountId(snapshot.account) || !Array.isArray(payload?.log) || payload.log.length !== 1) return null;
          const [log] = payload.log;
          if (typeof log?.id !== 'string' || !log.id || log.details?.id !== type ||
              !integer(log.timestamp) || !log.timestamp || log.timestamp > nowSeconds ||
              (barrier && (log.timestamp <= barrier.at || log.id === barrier.previousId))) return null;
          const d = log.data, start = d?.[stat + '_before'], end = d?.[stat + '_after'];
          if (!integer(d?.gym) || !d.gym || !integer(d.trains) || !d.trains || !integer(d.energy_used) || !d.energy_used ||
              typeof start !== 'string' || !/^(?:0|[1-9]\d*)\.\d+$/.test(start) ||
              !Number.isFinite(end) || end > Number.MAX_SAFE_INTEGER || end <= Number(start) ||
              !/^(?:0|[1-9]\d*)\.\d+$/.test(String(end)) ||
              String(Math.floor(end)) !== snapshot.stats[stat]?.value) return null;
          const outcome = barrier?.outcome;
          if (outcome && log.timestamp <= outcome.to && (outcome.account !== snapshot.account || d.gym !== outcome.gym ||
              d.trains !== outcome.count || d.energy_used !== outcome.energyUsed || start.split('.')[0] !== outcome.before)) return null;
          // Agreement is conditional on no subsequent undetected fractional stat change.
          return { id: log.id, at: log.timestamp, stat, value: String(end) };
        }

        function createNiceSession({ read, readKey, request, parsePerks, plan, now = Date.now }) {
          const planner = createPlanner();
          const runPlanner = plan || planner.plan;
          let enabled = false, current, currentKey, previousPlan, precision, perks, verifiedAccount, permissions, gymData, intent, pending;
          let lastGymRequestStamp = 0, lastLogRequestStamp = 0;
          const trainingBarriers = new Map();
          function reset() {
            pending?.abort();
            pending = undefined;
            current = currentKey = previousPlan = precision = perks = verifiedAccount = permissions = gymData = intent = undefined;
            planner.reset();
          }
          function observe() {
            if (!enabled) return null;
            const snapshot = read();
            const key = readKey();
            if (!snapshot) {
              reset();
              return null;
            }
            const identityChanged = current && (current.account !== snapshot.account || current.view !== snapshot.view ||
              current.route !== snapshot.route || currentKey !== key);
            if (identityChanged) reset();
            const membership = JSON.stringify(snapshot.gyms.map(gym => gym.id).sort((a, b) => a - b));
            if (current && membership !== current.membership) gymData = undefined;
            const signature = JSON.stringify([snapshot.stats, snapshot.success, snapshot.happiness, snapshot.naturalHappinessMax,
              snapshot.energy, snapshot.energyMax, snapshot.gyms, snapshot.activeGym]);
            if (signature !== current?.signature) {
              pending?.abort();
              pending = undefined;
              if (!current || JSON.stringify([snapshot.stats, snapshot.success, snapshot.happiness, snapshot.naturalHappinessMax,
                snapshot.energyMax, snapshot.gyms, snapshot.activeGym]) !== JSON.stringify([current.stats, current.success,
                current.happiness, current.naturalHappinessMax, current.energyMax, current.gyms, current.activeGym])) precision = undefined;
              current = { ...snapshot, signature, membership };
              currentKey = key;
            }
            return current;
          }
          function trainingStarted(stat) {
            const snapshot = observe();
            if (!snapshot?.stats[stat]) return;
            planner.invalidateResults();
            pending?.abort();
            const at = Math.floor(now() / 1000);
            const barrierKey = snapshot.account + ':' + stat;
            const prior = trainingBarriers.get(barrierKey);
            trainingBarriers.set(barrierKey, { at, previousId: precision?.[stat]?.id ?? null, outcome: prior?.outcome });
            pending = precision = undefined;
            intent = { snapshot, stat, at };
          }
          function recordTraining(stat) {
            if (!intent || intent.stat !== stat) return;
            const snapshot = observe();
            const manual = intent;
            if (!snapshot || manual?.stat !== stat || manual.snapshot.activeGym !== snapshot.activeGym ||
                snapshot.success?.[stat] !== true) return;
            const before = manual.snapshot.stats[stat].value, after = snapshot.stats[stat].value;
            const energyUsed = manual.snapshot.energy - snapshot.energy;
            const count = energyUsed / snapshot.gyms[0].energy;
            if (BigInt(after) < BigInt(before) || !integer(count) || !count ||
                STATS.some(key => key !== stat && manual.snapshot.stats[key].value !== snapshot.stats[key].value)) return;
            intent = undefined;
            if (manual.snapshot.success?.[stat] !== false) return;
            const barrier = trainingBarriers.get(snapshot.account + ':' + stat);
            if (barrier) barrier.outcome = { stat, account: snapshot.account, gym: snapshot.activeGym, before, after, count, energyUsed,
              from: manual.at, to: Math.floor(now() / 1000) };
          }
          async function calculate({ horizon, limits, preciseStat, recalculate = false }) {
            const snapshot = observe();
            if (!snapshot) return { status: enabled ? 'missing-live-state' : 'disabled' };
            if (intent) return { status: 'awaiting-training-outcome' };
            const qualification = inspectAccount(snapshot.stats);
            if (qualification.qualification === 'detected') return { status: 'qualified', account: qualification };
            const key = currentKey;
            if (!/^[a-z0-9]{16}$/i.test(key)) return { status: 'missing-api-key' };
            pending?.abort();
            const controller = new AbortController();
            pending = controller;
            const live = () => observe() === snapshot && pending === controller && !controller.signal.aborted;
            async function get(path) {
              // PDA's promise-based bridge may have no transport abort handle.
              // Stop waiting and detach the abort listener even on that transport.
              const { signal } = controller;
              let cancel;
              const cancelled = new Promise((_, reject) => {
                cancel = () => reject(Error('Obsolete request'));
                signal.addEventListener('abort', cancel, { once: true });
              });
              try {
                return await Promise.race([request(path, key, signal), cancelled]);
              } finally {
                signal.removeEventListener('abort', cancel);
              }
            }
            try {
              if (!permissions) {
                const info = await get('/v2/key/info');
                if (!live()) return { status: 'obsolete' };
                if (!validatePermissions(info)) return { status: 'permissions-unverified' };
                permissions = true;
              }
              if (!verifiedAccount) {
                const profile = await get('/v2/user/basic');
                if (!live()) return { status: 'obsolete' };
                if (profile?.profile?.id !== snapshot.account) return { status: 'account-unverified' };
                verifiedAccount = true;
              }
              if (!perks || now() - perks.at >= 15 * 60 * 1000) {
                const payload = await get(`/v2/user/perks?timestamp=${now()}`);
                const categories = ['faction', 'job', 'property', 'education', 'enhancer', 'book', 'stock', 'merit'];
                if (!payload?.perks || categories.some(category => !Array.isArray(payload.perks[category]) ||
                  payload.perks[category].some(item => typeof item !== 'string'))) return { status: 'perks-unverified' };
                const parsed = parsePerks(payload);
                if (!live()) return { status: 'obsolete' };
                if (parsed.unknown.length) return { status: 'perks-unverified' };
                perks = { at: now(), factors: parsed.factors };
              }
              if (!gymData || gymData.activeGym !== snapshot.activeGym || now() - gymData.at >= 15 * 60 * 1000) {
                lastGymRequestStamp = Math.max(now(), lastGymRequestStamp + 1);
                const payload = await get(`/v2/user/gym?timestamp=${lastGymRequestStamp}`);
                if (!live()) return { status: 'obsolete' };
                const gym = payload?.gym;
                if (gym?.id !== snapshot.activeGym || !Array.isArray(gym.unlocked_gyms)) return { status: 'gyms-unverified' };
                gymData = { activeGym: gym.id, unlocked: gym.unlocked_gyms, at: now() };
              }
              const availability = new Map();
              for (const gym of gymData.unlocked) {
                if (!Number.isSafeInteger(gym?.id) || gym.id <= 0) continue;
                const usable = gym.available === true;
                availability.set(gym.id, availability.has(gym.id) ? availability.get(gym.id) && usable : usable);
              }
              const gyms = snapshot.gyms.filter(g => availability.get(g.id) === true);
              if (!gyms.some(g => g.id === snapshot.activeGym)) return { status: 'gyms-unverified' };
              const stats = { ...snapshot.stats };
              for (const reading of Object.values(precision ?? {}))
                stats[reading.stat] = { ...stats[reading.stat], kind: 'precise', value: reading.value };
              const planningLimits = limits || DEFAULTS;
              const ledger = plan ? undefined : createPlanningBudget(planningLimits.budget);
              let firstPass = true;
              const runPlan = () => {
                const result = runPlanner({ stats, gyms, activeGym: snapshot.activeGym, perks: perks.factors,
                  happiness: snapshot.happiness, naturalHappinessMax: snapshot.naturalHappinessMax,
                  sessionEnergy: snapshot.energyMax, available: snapshot.energy, energyBudget: horizon,
                  limits: planningLimits, budgetLedger: ledger, previousPlan, recalculate: firstPass && recalculate });
                firstPass = false;
                return result;
              };
              let result = runPlan();
              let wanted = preciseStat && !precision?.[preciseStat] ? preciseStat :
                (result.status === 'precision-required' ? result.precision?.stat : null);
              while (wanted && LOG_TYPES[wanted] && !precision?.[wanted]) {
                try {
                  lastLogRequestStamp = Math.max(now(), lastLogRequestStamp + 1);
                  const log = await get(`/v2/user/log?log=${LOG_TYPES[wanted]}&limit=1&timestamp=${lastLogRequestStamp}`);
                  if (!live()) return { status: 'obsolete' };
                  const barrier = trainingBarriers.get(snapshot.account + ':' + wanted);
                  const reading = validateGymLog(log, wanted, snapshot, barrier, Math.floor(now() / 1000));
                  if (!reading) break;
                  precision = { ...precision, [wanted]: reading };
                  stats[wanted] = { ...stats[wanted], kind: 'precise', value: reading.value };
                  result = runPlan();
                  wanted = result.status === 'precision-required' ? result.precision?.stat : null;
                } catch (_) {
                  if (!live()) return { status: 'obsolete' };
                  // A failed scoped lookup leaves the native interval in use.
                  break;
                }
              }
              if (!live()) return { status: 'obsolete' };
              previousPlan = result.plan;
              return result;
            } catch (error) {
              return live() ? { status: 'acquisition-failed', apiCode: error.apiCode ?? null } : { status: 'obsolete' };
            } finally {
              if (pending === controller) pending = undefined;
            }
          }
          return { enable: () => { enabled = true; }, disable: () => { enabled = false; reset(); },
            invalidate: reset, observe, trainingStarted, recordTraining, calculate, get enabled() { return enabled; } };
        }

        module.exports = { createNiceSession, readNativeGym, nativeDigits, validateGymLog, validatePermissions, readSelfAccount, KEY_URL };
      }
    };
    const cache = Object.create(null);
    function load(name) {
      if (cache[name]) return cache[name].exports;
      if (!Object.hasOwn(factories, name)) throw Error('Unknown Nice module');
      const module = { exports: {} };
      cache[name] = module;
      factories[name](module, load);
      return module.exports;
    }
    return load('./nice-session');
  }
  // END GENERATED NICE ENGINE

  const ALL_STATS = ['strength', 'defense', 'speed', 'dexterity'];
  const DEFAULT_TARGET = { strength: 30, defense: 0, speed: 30, dexterity: 40 };
  const TARGET_KEY = 'likidy-gym-targets-v1';
  const ADVISOR_UNLOCK_KEY = 'likidy-gym-allow-any-training-v1';
  const WAR_STACKING_KEY = 'likidy-gym-war-stacking-v1';
  const PANEL_ID = 'torn-ratio-advisor';
  const API_KEY_KEY = 'likidy-gym-advisor-api-key-v1';
  const PDA_KEY = '###PDA-APIKEY###';
  const PERK_REFRESH_MS = 15 * 60 * 1000;
  const ZERO_PERKS = Object.freeze({ strength: 1, defense: 1, speed: 1, dexterity: 1 });
  const COLORS = { strength: '#74a1e1', defense: '#65bf88', speed: '#edbd63', dexterity: '#65bf88' };
  const ABBR = { strength: 'STR', defense: 'DEF', speed: 'SPD', dexterity: 'DEX' };
 
  // Torn gym dots, ordered as STR, SPD, DEF, DEX. Zero means unavailable.
  const GYMS = [
    ['Premier Fitness', 5, 2, 2, 2, 2],
    ['Average Joes', 5, 2.4, 2.4, 2.8, 2.4],
    ["Woody's Workout", 5, 2.8, 3.2, 3, 2.8],
    ['Beach Bods', 5, 3.2, 3.2, 3.2, 0],
    ['Silver Gym', 5, 3.4, 3.6, 3.4, 3.2],
    ['Pour Femme', 5, 3.4, 3.6, 3.6, 3.8],
    ['Davies Den', 5, 3.7, 0, 3.7, 3.7],
    ['Global Gym', 5, 4, 4, 4, 4],
    ['Knuckle Heads', 10, 4.8, 4.4, 4, 4.2],
    ['Pioneer Fitness', 10, 4.4, 4.6, 4.8, 4.4],
    ['Anabolic Anomalies', 10, 5, 4.6, 5.2, 4.6],
    ['Core', 10, 5, 5.2, 5, 5],
    ['Racing Fitness', 10, 5, 5.4, 4.8, 5.2],
    ['Complete Cardio', 10, 5.5, 5.8, 5.5, 5.2],
    ['Legs, Bums and Tums', 10, 0, 5.6, 5.6, 5.8],
    ['Deep Burn', 10, 6, 6, 6, 6],
    ['Apollo Gym', 10, 6, 6.2, 6.4, 6.2],
    ['Gun Shop', 10, 6.6, 6.4, 6.2, 6.2],
    ['Force Training', 10, 6.4, 6.6, 6.4, 6.8],
    ["Cha Cha's", 10, 6.4, 6.4, 6.8, 7],
    ['Atlas', 10, 7, 6.4, 6.4, 6.6],
    ['Last Round', 10, 6.8, 6.6, 7, 6.6],
    ['The Edge', 10, 6.8, 7, 7, 6.8],
    ["George's", 10, 7.3, 7.3, 7.3, 7.3],
    ['Balboas Gym', 25, 0, 0, 7.5, 7.5],
    ['Frontline Fitness', 25, 7.5, 7.5, 0, 0],
    ['Gym 3000', 50, 8, 0, 0, 0],
    ['Mr. Isoyamas', 50, 0, 0, 8, 0],
    ['Total Rebound', 50, 0, 8, 0, 0],
    ['Elites', 50, 0, 0, 0, 8],
    ['The Sports Science Lab', 25, 9, 9, 9, 9],
    ['Fight Club', 10, 10, 10, 10, 10],
    ['Jail Gym', 5, 3.4, 3.4, 4.6, 0]
  ];
  const GYM_BY_NAME = new Map(GYMS.map(([name, energy, strength, speed, defense, dexterity], i) => [
    name.toLowerCase(), { id: i + 1, name, energy, dots: { strength, speed, defense, dexterity } }
  ]));
  const GYM_BY_ID = new Map(Array.from(GYM_BY_NAME.values()).map(gym => [gym.id, gym]));
  GYM_BY_NAME.set('the elites', GYM_BY_NAME.get('elites'));
  GYM_BY_NAME.set("balboa's gym", GYM_BY_NAME.get('balboas gym'));
  GYM_BY_NAME.set('crims gym', GYM_BY_NAME.get('jail gym'));
 
  function validTarget(target) {
    if (!target || typeof target !== 'object') return false;
    const values = ALL_STATS.map(k => target[k]);
    return values.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100) &&
      values.some(n => n > 0) && Math.abs(values.reduce((a, b) => a + b, 0) - 100) < 1e-7;
  }
 
  function loadTarget() {
    try {
      const saved = JSON.parse(localStorage.getItem(TARGET_KEY));
      if (validTarget(saved)) return Object.fromEntries(ALL_STATS.map(k => [k, saved[k]]));
    } catch (_) { /* First installation. */ }
    return { ...DEFAULT_TARGET };
  }
  let target = loadTarget();
  let allowAnyTraining = false;
  try { allowAnyTraining = localStorage.getItem(ADVISOR_UNLOCK_KEY) === 'true'; } catch (_) {}
  let warStacking = false;
  try { warStacking = localStorage.getItem(WAR_STACKING_KEY) === 'true'; } catch (_) {}
  const selected = () => ALL_STATS.filter(k => target[k] > 0);
 
  function parseNumber(text) {
    if (typeof text !== 'string') return null;
    const cleaned = text.trim().replace(/,/g, '');
    return /^\d+(?:\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
  }
 
  function proportions(stats, keys = selected()) {
    const total = keys.reduce((sum, key) => sum + stats[key], 0);
    return Object.fromEntries(keys.map(key => [key, total ? stats[key] / total : 0]));
  }
 
  // Vladar's Training Formula V2.0; post-50m scaling is a provisional
  // community interpretation pending confirmation against the revised spreadsheet.
  const GAIN_CONSTANTS = {
    strength: [1600, 1700], speed: [1600, 2000],
    defense: [2100, -600], dexterity: [1800, 1500]
  };
  function estimatedGain(stat, happy, dots, energy, key) {
    const [a, b] = GAIN_CONSTANTS[key];
    const scaled = stat > 50e6 ? 50e6 + (stat - 50e6) / (8.77635 * Math.log10(stat)) : stat;
    const roundedLog = Math.round(Math.log(1 + happy / 250) * 10000) / 10000;
    const multiplier = Math.round((1 + 0.07 * roundedLog) * 10000) / 10000;
    return Math.max(0, (scaled * multiplier + 8 * happy ** 1.05 +
      (1 - (happy / 99999) ** 2) * a + b) * dots * energy / 200000);
  }

  function expectedHappyLoss(energy) {
    return [4, 5, 6].reduce((sum, n) => sum + Math.round(energy * n / 10), 0) / 3;
  }

  // Perks in API v2 are nested under { perks: { faction: [...], ... } }.
  // A perk applies multiplicatively, and can be specific to a battle stat.
  function parseGymPerks(payload) {
    const entries = payload?.perks;
    if (!entries || typeof entries !== 'object' ||
        !Object.values(entries).some(Array.isArray)) {
      throw new Error('Unexpected user/perks response format');
    }
    const factors = { ...ZERO_PERKS };
    const recognized = [];
    const unknown = [];
    const statWords = {
      strength: /\bstrength\b/i,
      defense: /\bdefen[cs]e\b/i,
      speed: /\bspeed\b/i,
      dexterity: /\bdexterity\b/i
    };
    for (const [source, items] of Object.entries(entries)) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (typeof item !== 'string') continue;
        if (!/\bgym\s+(?:gains?|training\s+gains?)\b|\btraining\s+gains?\b/i.test(item)) continue;
        const matches = [...item.matchAll(/([+-]?\d+(?:\.\d+)?)\s*%/g)];
        if (matches.length !== 1) {
          unknown.push(`${source}: ${item}`);
          continue;
        }
        let percent = Number(matches[0][1]);
        if (/\b(?:decreas|reduc)(?:es|ed|ing)?\b/i.test(item) && percent > 0) {
          percent = -percent;
        }
        if (!Number.isFinite(percent) || percent <= -100 || percent > 500) {
          unknown.push(`${source}: ${item}`);
          continue;
        }
        const targets = ALL_STATS.filter(k => statWords[k].test(item));
        // If no specific stat is named, assume the perk applies to all gym gains.
        const affected = targets.length ? targets : ALL_STATS;
        for (const key of affected) factors[key] *= 1 + percent / 100;
        recognized.push({ source, text: item, percent, stats: affected });
      }
    }
    return { factors, recognized, unknown };
  }
 
  // Compound expected gains and the mean of the three rounded happiness losses.
  function previewGain(stat, happy, gym, key, count, factors = ZERO_PERKS) {
    if (!gym || !Number.isFinite(stat) || !Number.isFinite(happy) ||
        !Number.isInteger(count) || count < 0 || count > 1500 || gym.dots[key] <= 0) return null;
    let current = stat;
    let currentHappy = happy;
    const multiplier = factors[key] ?? 1;
    const happyLoss = expectedHappyLoss(gym.energy);
    for (let i = 0; i < count; i++) {
      current += estimatedGain(current, currentHappy, gym.dots[key], gym.energy, key) * multiplier;
      currentHappy = Math.max(0, currentHappy - happyLoss);
    }
    return Math.max(0, current - stat);
  }
 
  function formatGain(value) {
    return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
 
  function bestGyms(unlocked) {
    const best = {};
    for (const key of ALL_STATS) {
      const matches = [...unlocked].map(id => GYM_BY_ID.get(id))
        .filter(gym => gym && gym.dots[key] > 0)
        .sort((a, b) => b.dots[key] - a.dots[key] || a.energy - b.energy || b.id - a.id);
      best[key] = matches[0] || null;
    }
    return best;
  }
 
  // Legacy numeric ownership caches used an incorrect specialist catalogue and are ignored.
  const MEMBERSHIP_KEY = 'likidy-gym-membership-alerts-v2';
  const OWNED_STANDARD_KEY = 'likidy-gym-owned-standard-v1';
  const PRICE_PATTERN = /^\$(?:\d+|\d{1,3}(?:,\d{3})+)$/;
  function scanUnlocked(current) {
    const readings = new Map();
    const root = document.querySelector('#gymroot');
    if (root) for (const button of root.querySelectorAll('button[class*="gymButton___"]')) {
      const ids = new Set();
      for (const icon of button.querySelectorAll('[class*="gym-"]')) {
        for (const token of (icon.className?.toString() || '').split(/\s+/)) {
          const match = token.match(/^gym-(\d+)(?:___[\w-]+)?$/);
          if (match && GYM_BY_ID.has(Number(match[1]))) ids.add(Number(match[1]));
        }
      }
      if (ids.size !== 1) {
        for (const id of ids) readings.set(id, { state: 'unknown', price: null });
        continue;
      }
      const id = [...ids][0];
      // Unknown generated native modifiers are ambiguous. Plain and known third-party
      // classes are not evidence of a native membership state.
      const modifiers = [...button.classList].filter(c => /^[a-zA-Z][\w-]*___[\w-]+$/.test(c) &&
        !/^(?:gymButton___|tt-|tga-)/i.test(c)).map(c => c.split('___')[0]);
      const states = { active: 'purchased', inProgress: 'unlocking', locked: 'locked', new: 'purchasable', seen: 'purchasable' };
      const state = modifiers.length === 0 ? (id <= 24 ? 'purchased' : 'unknown') :
        modifiers.length === 1 ? (states[modifiers[0]] || 'unknown') : 'unknown';
      const token = button.getAttribute('aria-label')?.match(/\bMembership cost\s*-\s*(.+?)(?:\.\s+Energy usage\b|\.\s*$|$)/i)?.[1]?.trim();
      const price = token && PRICE_PATTERN.test(token) ? token : null;
      const previous = readings.get(id);
      readings.set(id, previous && (previous.state !== state || previous.price !== price)
        ? { state: 'unknown', price: null } : { state, price });
    }
    let alerts = {};
    try {
      const saved = JSON.parse(localStorage.getItem(MEMBERSHIP_KEY));
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        for (const [id, price] of Object.entries(saved)) {
          if (/^(?:[1-9]|1\d|2[0-4])$/.test(id) && (price === null || typeof price === 'string' && PRICE_PATTERN.test(price))) alerts[id] = price;
        }
      }
    } catch (_) { /* No valid saved alerts. */ }
    const before = JSON.stringify(alerts);
    if (current) for (const id of Object.keys(alerts).map(Number)) {
      if (!readings.has(id) && (id === current.id || current.id <= 24 && id < current.id)) delete alerts[id];
    }
    for (const [id, reading] of readings) {
      if (id > 24) continue;
      if (reading.state === 'purchasable') alerts[id] = reading.price;
      else if (reading.state !== 'unknown') delete alerts[id];
    }
    if (JSON.stringify(alerts) !== before) {
      try { localStorage.setItem(MEMBERSHIP_KEY, JSON.stringify(alerts)); } catch (_) {}
    }
    let cached = [];
    try {
      const saved = JSON.parse(localStorage.getItem(OWNED_STANDARD_KEY));
      if (Array.isArray(saved)) cached = [...new Set(saved.filter(id => Number.isInteger(id) && id >= 1 && id <= 24))].sort((a, b) => a - b);
    } catch (_) { /* No prior standard ownership. */ }
    const owned = new Set(cached);
    if (current && current.id <= 24) for (let id = 1; id <= current.id; id++) owned.add(id);
    for (const [id, reading] of readings) {
      if (id > 24) continue;
      if (reading.state === 'purchased') owned.add(id);
      else if (reading.state !== 'unknown' || !cached.includes(id)) owned.delete(id);
    }
    // Alerts are explicit evidence that an absent membership was not purchased.
    for (const id of Object.keys(alerts).map(Number)) owned.delete(id);
    const nextOwned = [...owned].sort((a, b) => a - b);
    if (JSON.stringify(nextOwned) !== JSON.stringify(cached)) {
      try { localStorage.setItem(OWNED_STANDARD_KEY, JSON.stringify(nextOwned)); } catch (_) {}
    }
    const known = new Set(owned);
    if (current) known.add(current.id);
    for (const [id, reading] of readings) {
      if (reading.state === 'purchased') known.add(id);
      else known.delete(id);
    }
    const currentConflict = !!current && readings.has(current.id) && readings.get(current.id).state !== 'purchased';
    const verified = !!current && !currentConflict &&
      (current.id <= 24 || readings.get(current.id)?.state === 'purchased');
    return { verified, currentConflict, gyms: known, alerts };
  }

  function renderMembershipAlerts(panel, alerts) {
    const list = panel?.parentElement?.querySelector('ul[class*="properties_"]');
    if (!list) return;
    let notice = document.getElementById('tga-membership-alert');
    const entries = Object.entries(alerts);
    if (!entries.length) { notice?.remove(); return; }
    const signature = JSON.stringify(entries);
    if (!notice) {
      notice = document.createElement('section');
      notice.id = 'tga-membership-alert';
      notice.setAttribute('aria-label', 'New gym memberships');
    }
    if (notice.dataset.signature !== signature) {
      notice.replaceChildren();
      const title = document.createElement('strong');
      title.textContent = entries.length === 1 ? 'New gym unlocked!' : 'New gyms unlocked!';
      notice.appendChild(title);
      for (const [id, price] of entries) {
        const row = document.createElement('div');
        row.textContent = GYM_BY_ID.get(Number(id)).name + (price ? ` - Membership: ${price}` : '');
        notice.appendChild(row);
      }
      notice.dataset.signature = signature;
    }
    if (notice.nextElementSibling !== list) list.insertAdjacentElement('beforebegin', notice);
  }

  function renderWarStackingNotice(panel) {
    const list = panel?.parentElement?.querySelector('ul[class*="properties_"]');
    if (!list) return;
    let notice = document.getElementById('tga-war-stacking-alert');
    if (!warStacking) { notice?.remove(); return; }
    if (!notice) {
      notice = document.createElement('section');
      notice.id = 'tga-war-stacking-alert';
      const title = document.createElement('strong');
      title.textContent = 'War stacking mode active';
      notice.appendChild(title);
    }
    const next = document.getElementById('tga-membership-alert') || list;
    if (notice.nextElementSibling !== next) next.insertAdjacentElement('beforebegin', notice);
  }

  // Train recommendations can span gyms, so the ratio stays balanced without bad-gym trains.
  function planTrains(stats, happy, energy, gymByStat, factors = ZERO_PERKS, completed = new Set()) {
    const keys = selected();
    if (!keys.length || !Number.isFinite(energy) || !Number.isFinite(happy)) return null;
    if (keys.some(k => !gymByStat[k])) return null;
    const eligible = keys.map((k, i) => completed.has(k) ? -1 : i).filter(i => i >= 0);
    const minEnergy = eligible.length ? Math.min(...eligible.map(i => gymByStat[keys[i]].energy)) : Infinity;
    if (!Number.isInteger(energy) || energy < 0 || (eligible.length && energy / minEnergy > 1500)) return null;
    const averageHappy = eligible.length
      ? Math.max(0, happy - Math.floor(energy / minEnergy) * minEnergy * 0.25)
      : happy;
    const projections = keys.map(k => {
      const gym = gymByStat[k];
      const values = [stats[k]];
      for (let n = 1; n <= (completed.has(k) ? 0 : Math.floor(energy / gym.energy)); n++) {
        values.push(values[n - 1] + estimatedGain(values[n - 1], averageHappy, gym.dots[k], gym.energy, k) * (factors[k] ?? 1));
      }
      return values;
    });
    const costs = keys.map(k => gymByStat[k].energy);
    const evaluate = counts => {
      const values = counts.map((n, i) => projections[i][n]);
      const sum = values.reduce((a, b) => a + b, 0);
      return sum ? values.reduce((err, v, i) => err + (v / sum - target[keys[i]] / 100) ** 2, 0) : Infinity;
    };
    let best = null;
    const consider = counts => {
      const spent = counts.reduce((sum, count, i) => sum + count * costs[i], 0);
      if (spent > energy) return;
      const error = evaluate(counts);
      if (!best || spent > best.spent ||
          (spent === best.spent && error < best.error - 1e-12)) {
        best = { counts: counts.slice(), error, spent };
      }
    };
 
    // Completed stats stay in the ratio calculation, but receive zero more trains.
    const zeros = () => keys.map(() => 0);
    if (eligible.length === 0) {
      consider(zeros());
    } else if (eligible.length === 1) {
      const counts = zeros();
      const i = eligible[0];
      counts[i] = Math.floor(energy / costs[i]);
      consider(counts);
    } else if (eligible.length === 2) {
      const [i, j] = eligible;
      for (let a = 0; a <= Math.floor(energy / costs[i]); a++) {
        const counts = zeros();
        counts[i] = a;
        counts[j] = Math.floor((energy - a * costs[i]) / costs[j]);
        consider(counts);
      }
    } else if (eligible.length === 3) {
      const [i, j, k] = eligible;
      for (let a = 0; a <= Math.floor(energy / costs[i]); a++) {
        for (let b = 0; b <= Math.floor((energy - a * costs[i]) / costs[j]); b++) {
          const counts = zeros();
          counts[i] = a;
          counts[j] = b;
          counts[k] = Math.floor((energy - a * costs[i] - b * costs[j]) / costs[k]);
          consider(counts);
        }
      }
    } else {
      // Four-stat targets: greedy allocation with local improvements.
      const counts = zeros();
      let spent = 0;
      while (spent + minEnergy <= energy) {
        let choice = -1, choiceError = Infinity;
        for (const i of eligible) {
          if (spent + costs[i] > energy) continue;
          counts[i]++;
          const error = evaluate(counts);
          counts[i]--;
          if (error < choiceError) { choiceError = error; choice = i; }
        }
        if (choice < 0) break;
        counts[choice]++;
        spent += costs[choice];
      }
      consider(counts);
    }
    return best ? { keys, counts: best.counts, used: best.spent, unused: energy - best.spent,
      gyms: gymByStat } : null;
  }
 
  function confirmedTraining(before, after, key) {
    return before && after &&
      Number.isFinite(before.energy) && Number.isFinite(after.energy) &&
      Number.isFinite(before.stats?.[key]) && Number.isFinite(after.stats?.[key]) &&
      after.energy < before.energy && after.stats[key] > before.stats[key] + 1e-6;
  }
 
  function selectGymKey(dedicated, pda) {
    return /^[a-z0-9]{16}$/i.test(dedicated) ? dedicated : (/^[a-z0-9]{16}$/i.test(pda) ? pda : '');
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { selectGymKey, validTarget, proportions, estimatedGain, bestGyms, planTrains, GYM_BY_NAME, scanUnlocked, parseGymPerks, previewGain, confirmedTraining, ALL_STATS, createNiceRuntime };
  }
  if (typeof document === 'undefined') return;
 
  let apiKey = '';
  try { apiKey = localStorage.getItem(API_KEY_KEY) || ''; } catch (_) {}
  let perks = null;
  let perkUpdatedAt = 0;
  let perkBusy = false;
  let perkRequestId = 0;
  let perkError = '';
  let perkPermissionKey = '';
 
  function activeKey() {
    return selectGymKey(apiKey, PDA_KEY);
  }
 
  async function requestGymApi(url, key, signal) {
    let payload;
    if (signal?.aborted) throw Error('Request cancelled');
    if (typeof PDA_httpGet === 'function') {
      const reply = await PDA_httpGet(url, { Authorization: `ApiKey ${key}` });
      const status = Number(reply?.status ?? reply?.statusCode ?? (signal ? NaN : 200));
      if (status !== 200) throw Error(`HTTP ${status}`);
      const raw = reply?.responseText ?? reply?.response ?? reply?.data ?? reply;
      payload = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } else if (typeof GM_xmlhttpRequest === 'function') {
      let cancel;
      payload = await new Promise((resolve, reject) => {
        const handle = GM_xmlhttpRequest({
          method: 'GET', url,
          headers: { Authorization: `ApiKey ${key}` },
          timeout: 12000,
          onload: reply => {
            if (reply.status !== 200) return reject(Error(`HTTP ${reply.status}`));
            try { resolve(JSON.parse(reply.responseText)); }
            catch (_) { reject(Error('Invalid API JSON')); }
          },
          onerror: () => reject(Error('Network request failed')),
          ontimeout: () => reject(Error('Request timed out')),
          onabort: () => reject(Error('Request cancelled'))
        });
        cancel = () => {
          handle?.abort?.();
          reject(Error('Request cancelled'));
        };
        signal?.addEventListener('abort', cancel, { once: true });
      }).finally(() => signal?.removeEventListener('abort', cancel));
    } else {
      const reply = await fetch(url, { signal, headers: { Authorization: `ApiKey ${key}` } });
      if (!reply.ok) throw Error(`HTTP ${reply.status}`);
      payload = await reply.json();
    }
    if (signal?.aborted) throw Error('Request cancelled');
    if (payload?.error) throw Object.assign(Error(`Torn API ${payload.error.code ?? 'error'}`), { apiCode: payload.error.code });
    return payload;
  }

  async function loadPerks(force = false, candidateKey = null) {
    const replacing = candidateKey !== null;
    const key = replacing ? candidateKey : activeKey();
    if (!/^[a-z0-9]{16}$/i.test(key)) {
      perkError = 'Perks unavailable: API key not connected';
      refresh();
      return { status: 'invalid' };
    }
    if (!replacing && (perkBusy || (!force && perks && Date.now() - perkUpdatedAt < PERK_REFRESH_MS))) return { status: 'skipped' };
    const requestId = ++perkRequestId;
    perkBusy = true;
    const current = () => requestId === perkRequestId && (replacing || activeKey() === key);
    const url = 'https://api.torn.com/v2/user/perks?comment=LikidyGym';
    try {
      if (perkPermissionKey !== key) {
        const info = await requestGymApi('https://api.torn.com/v2/key/info', key);
        if (!current()) return { status: 'obsolete' };
        if (!createNiceRuntime().validatePermissions(info, 'normal')) throw Error('API key lacks perk access');
      }
      const payload = await requestGymApi(url, key);
      if (!current()) return { status: 'obsolete' };
      const categories = ['faction', 'job', 'property', 'education', 'enhancer', 'book', 'stock', 'merit'];
      if (!payload?.perks || categories.some(category => !Array.isArray(payload.perks[category]) ||
        payload.perks[category].some(item => typeof item !== 'string'))) throw Error('Incomplete perk response');
      const parsed = parseGymPerks(payload);
      if (!current()) return { status: 'obsolete' };
      if (replacing) {
        apiKey = key;
        try { localStorage.setItem(API_KEY_KEY, key); } catch (_) {}
      }
      perkPermissionKey = key;
      perks = parsed;
      perkUpdatedAt = Date.now();
      perkError = perks.unknown.length
        ? `${perks.unknown.length} gym perk(s) could not be parsed; estimates are partial`
        : '';
      previousSignature = '';
      return { status: 'loaded' };
    } catch (error) {
      if (!current()) return { status: 'obsolete' };
      if (replacing) return { status: 'failed' };
      perkError = `Perks unavailable: ${error.message}`;
      perks = null;
      perkUpdatedAt = 0;
      previousSignature = '';
      return { status: 'failed' };
    } finally {
      if (current()) { perkBusy = false; refresh(); }
    }
  }
 
  function readStat(key) {
    const tile = document.querySelector(`li[class*="${key}___"]`);
    const value = tile?.querySelector('[class*="propertyValue"], .stat-value');
    if (value) return parseNumber(value.textContent);
    for (const block of document.querySelectorAll('[class*="propertyTitle"]')) {
      if (block.querySelector('h3')?.textContent.trim().toLowerCase() !== key) continue;
      return parseNumber(block.parentElement?.querySelector('[class*="propertyValue"]')?.textContent);
    }
    return null;
  }
 
  function readHappiness() {
    // The dedicated value displays either current alone or current / maximum.
    const valueText = document.querySelector('#sidebarroot [class*="happy___"] [class*="barValue___"]')?.textContent;
    const valueMatch = valueText?.trim().match(/^((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?)(?:\s*\/\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?)?$/);
    if (valueMatch) return parseNumber(valueMatch[1]);

    // Resource bars can live outside #gymroot, including in the mobile sidebar.
    const bars = document.querySelectorAll(
      '#barHappy, #sidebarroot [class*="happy"], #sidebar [class*="happy"], ' +
      '[class*="bar"][class*="happy"], [class*="bar"][class*="happiness"], ' +
      '[data-resource="happy"], [data-resource="happiness"], ' +
      '[title^="Happy:" i], [title^="Happiness:" i], ' +
      '[aria-label^="Happy" i], [aria-label^="Happiness" i]');
    for (const bar of bars) {
      if (bar.closest(`#${PANEL_ID}`)) continue;
      for (const text of [bar.getAttribute('aria-label'), bar.getAttribute('title'),
        bar.getAttribute('aria-valuetext'), bar.childElementCount ? null : bar.textContent]) {
        const pair = text?.match(/([\d,]+(?:\.\d+)?)\s*\/\s*[\d,]+(?:\.\d+)?/);
        if (pair) return parseNumber(pair[1]); // Always the current value, never the maximum.
      }
      const current = bar.matches('[aria-valuenow]') ? bar : bar.querySelector('[aria-valuenow]');
      const value = parseNumber(current?.getAttribute('aria-valuenow'));
      // Some progress bars expose percentages instead of resource quantities.
      if (Number.isFinite(value) && parseNumber(current.getAttribute('aria-valuemax')) > 100) return value;
    }
    const labelled = document.body.innerText?.match(/\bHapp(?:y|iness)\s*:?\s*([\d,]+(?:\.\d+)?)\s*\/\s*[\d,]+(?:\.\d+)?/i);
    return parseNumber(labelled?.[1]);
  }

  function readCurrentPage() {
    const happy = readHappiness();
    const root = document.querySelector('#gymroot') || document.body;
    const text = root.innerText || '';
    const stats = Object.fromEntries(ALL_STATS.map(key => [key, readStat(key)]));
    const energyMatch = text.match(/\byou have\s+([\d,]+)\s*\/\s*[\d,]+\s+energy(?:\s+available)?\b/i);
    const fallbackEnergy = text.match(/\bEnergy\s*:\s*([\d,]+)\s*\/\s*[\d,]+/i);
    const welcome = text.match(/\bWelcome to\s+([^!\n]{2,60})!/i);
    let gym = GYM_BY_NAME.get(welcome?.[1]?.trim().toLowerCase()) || null;
    if (!gym && energyMatch) {
      const before = text.slice(Math.max(0, energyMatch.index - 100), energyMatch.index)
        .replace(/\s+/g, ' ').trim().toLowerCase();
      gym = [...new Set(GYM_BY_NAME.values())].find(entry => before.endsWith(entry.name.toLowerCase())) || null;
    }
    if (!gym) {
      const firstStat = root.querySelector('li[class*="strength___"]');
      for (const node of root.querySelectorAll('h1,h2,h3,h4,[class*="gymName"],[class*="gymTitle"]')) {
        if (firstStat && (node.compareDocumentPosition(firstStat) & Node.DOCUMENT_POSITION_PRECEDING)) continue;
        const match = GYM_BY_NAME.get(node.textContent.trim().toLowerCase());
        if (match) { gym = match; break; }
      }
    }
    return {
      stats,
      energy: parseNumber((energyMatch || fallbackEnergy)?.[1]),
      happy: happy ?? 5025, happyEstimated: happy === null,
      gym,
      gymName: gym?.name || ''
    };
  }
 
  function createPanel() {
    let panel = document.getElementById(PANEL_ID);
    if (panel) return panel;
    previousSignature = ''; // Torn PDA can replace the whole gym root.
    const row = document.querySelector('li[class*="strength___"]');
    const list = row?.closest('ul');
    if (!list) return null;
    panel = document.createElement('section');
    panel.id = PANEL_ID;
    panel.setAttribute('aria-label', "Likidy's Gym Advisor");
    panel.innerHTML = `
      <div class="tga-head">
        <strong>Likidy's Gym Advisor</strong>
        <div class="tga-meta"></div>
        <details class="tga-settings"><summary>Settings</summary><div class="tga-form"></div></details>
      </div>
      <div class="tga-summary"><div class="tga-targets"></div><div class="tga-perks"></div></div>
      <div class="tga-grid"></div><div class="tga-alloc"></div>`;
    const next = list.nextElementSibling;
    const isResult = next && next.textContent.trim().length < 300 &&
      /what would you like to train|you gained/i.test(next.textContent);
    (isResult ? next : list).insertAdjacentElement('afterend', panel);
    buildSettings(panel);
    return panel;
  }
 
  function buildSettings(panel) {
    const form = panel.querySelector('.tga-form');
    form.innerHTML = `<div class="tga-fields">${ALL_STATS.map(k => `
      <label class="tga-field"><input type="checkbox" data-stat="${k}" ${target[k] > 0 ? 'checked' : ''}>
      <span>${k[0].toUpperCase() + k.slice(1)}</span>
      <input type="number" data-percent="${k}" min="0" max="100" step="1" value="${target[k]}"><span>%</span></label>`).join('')}</div>
      <label class="tga-override"><input type="checkbox" class="tga-allow-any" ${allowAnyTraining ? 'checked' : ''}>
        Unlock all stats / gyms</label>
      <small class="tga-override-note">Applies immediately. Allows manual training in any owned gym; only Advisor restrictions are lifted. Torn and TornTools restrictions remain.</small>
      <label class="tga-override"><input type="checkbox" class="tga-war-stacking" ${warStacking ? 'checked' : ''}>
        War stacking mode</label>
      <div class="tga-key-row"><label>Torn API key for perk estimates<br><input type="password" class="tga-api-key" autocomplete="off" placeholder="16-character key" value=""></label>
      <a href="${createNiceRuntime().KEY_URL}" target="_blank" rel="noopener noreferrer">Create a restricted Gym Advisor key</a>
      <button type="button" class="tga-perks-refresh">Load perks</button><button type="button" class="tga-key-clear">Clear key</button></div>
      <div class="tga-actions"><button type="button" class="tga-save">Save</button><span role="status" class="tga-error"></span></div>`;
    const keyInput = form.querySelector('.tga-api-key');
    if (apiKey) {
      keyInput.placeholder = 'Key saved; enter a new key to replace';
    } else if (/^[a-z0-9]{16}$/i.test(PDA_KEY)) {
      keyInput.placeholder = 'Using PDA API key; enter a dedicated key to override';
    }
    form.querySelector('.tga-allow-any').addEventListener('change', event => {
      allowAnyTraining = event.target.checked;
      if (!allowAnyTraining) manualEdits.clear();
      try { localStorage.setItem(ADVISOR_UNLOCK_KEY, String(allowAnyTraining)); } catch (_) {}
      previousSignature = '';
      refresh();
    });
    form.querySelector('.tga-war-stacking').addEventListener('change', event => {
      warStacking = event.target.checked;
      try { localStorage.setItem(WAR_STACKING_KEY, String(warStacking)); } catch (_) {}
      previousSignature = '';
      refresh();
    });
    form.querySelector('.tga-perks-refresh').addEventListener('click', async () => {
      const typed = keyInput.value.trim();
      if (typed && !/^[a-z0-9]{16}$/i.test(typed)) {
        form.querySelector('.tga-error').textContent = 'API key must be 16 characters.';
        return;
      }
      form.querySelector('.tga-error').textContent = '';
      const result = await loadPerks(true, typed || null);
      if (result.status === 'failed' && typed) {
        form.querySelector('.tga-error').textContent = 'Unable to validate API key; previous key retained.';
      } else if (result.status === 'loaded' && typed && keyInput.value.trim() === typed) {
        keyInput.value = '';
        keyInput.placeholder = 'Key saved; enter a new key to replace';
      }
    });
    form.querySelector('.tga-key-clear').addEventListener('click', () => {
      perkRequestId++;
      perkBusy = false;
      perkPermissionKey = '';
      apiKey = '';
      perks = null;
      perkUpdatedAt = 0;
      perkError = 'Perks unavailable: API key not connected';
      keyInput.value = '';
      try { localStorage.removeItem(API_KEY_KEY); } catch (_) {}
      previousSignature = '';
      refresh();
    });
    form.querySelector('.tga-save').addEventListener('click', () => {
      const candidate = {};
      for (const key of ALL_STATS) {
        const on = form.querySelector(`[data-stat="${key}"]`).checked;
        const input = form.querySelector(`[data-percent="${key}"]`);
        const value = Number(input.value);
        candidate[key] = on && input.value.trim() ? value : 0;
      }
      const error = form.querySelector('.tga-error');
      if (!validTarget(candidate) || ALL_STATS.some(k =>
        form.querySelector(`[data-stat="${k}"]`).checked && candidate[k] <= 0)) {
        error.textContent = 'Selected percentages must total 100%.';
        return;
      }
      target = candidate;
      // Changing the ratio starts a new recommendation batch.
      completedThisBatch.clear();
      pendingTraining.clear();
      autoAttempts.clear();
      manualEdits.clear();
      batchEnergyLow = lastObservedEnergy;
      try { localStorage.setItem(TARGET_KEY, JSON.stringify(target)); } catch (_) {}
      error.textContent = '';
      panel.querySelector('.tga-settings').open = false;
      buildSettings(panel);
      previousSignature = '';
      refresh();
    });
    for (const key of ALL_STATS) {
      const check = form.querySelector(`[data-stat="${key}"]`);
      const amount = form.querySelector(`[data-percent="${key}"]`);
      check.addEventListener('change', () => {
        if (check.checked && Number(amount.value) === 0) amount.value = '1';
        if (!check.checked) amount.value = '0';
      });
    }
  }
 
  // Native Torn gym counts are separate from Advisor settings inputs.
  let nativeCounts = new WeakMap();
  const autoAttempts = new Map();
  const manualEdits = new Map();
  const completedThisBatch = new Set();
  const pendingTraining = new Map();
  let lastObservedEnergy = null;
  let batchEnergyLow = null;
  let updatingNative = false;
  let lastNativeData = null;
  let lastNativePlan = null;
  let lastNativePicks = null;
 
  function pageContext(page) {
    return JSON.stringify({ gym: page.gym?.id, energy: page.energy,
      happy: page.happy, stats: page.stats });
  }
 
  function statTile(key) {
    return document.querySelector(`#gymroot ul[class*="properties_"] > li[class*="${key}___"]`) ||
      document.querySelector(`#gymroot li[class*="${key}___"]`);
  }
 
  function findNativeCount(tile) {
    if (!tile) return null;
    const inputs = [...tile.querySelectorAll('input')].filter(el =>
      !el.disabled && !el.readOnly &&
      ['number', 'text', 'tel'].includes(el.type) &&
      !el.closest(`#${PANEL_ID}`));
    // If Torn changes to multiple count fields, do not risk populating the wrong one.
    return inputs.length === 1 ? inputs[0] : null;
  }
 
  function nativeCountValue(input) {
    const text = input?.value?.trim();
    if (!text || !/^\d+$/.test(text)) return null;
    const count = Number(text);
    return Number.isSafeInteger(count) && count <= 1500 ? count : null;
  }
 
  function fillCount(input, value) {
    // React-controlled input: use the native setter so its input handler can observe it.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) return false;
    updatingNative = true;
    try {
      setter.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      // No click, submit, train request or change of gym.
      return input.value === String(value);
    } finally {
      updatingNative = false;
    }
  }
 
  function trackTrainingCompletion(page) {
    // Measure net regeneration since the lowest reading, not just the latest tick.
    if (Number.isFinite(page.energy)) {
      if (!Number.isFinite(batchEnergyLow) || page.energy < lastObservedEnergy) batchEnergyLow = page.energy;
    }
    if (Number.isFinite(page.energy) &&
        page.energy - batchEnergyLow >= Math.max(20, 2 * (page.gym?.energy ?? 10))) {
      batchEnergyLow = page.energy;
      completedThisBatch.clear();
      pendingTraining.clear();
      autoAttempts.clear();
      manualEdits.clear();
    }
    if (Number.isFinite(page.energy)) lastObservedEnergy = page.energy;
 
    for (const [key, intent] of pendingTraining) {
      if (niceSession?.enabled) niceSession.recordTraining(key);
      if (Date.now() - intent.at > 30000) {
        pendingTraining.delete(key);
        if (niceSession?.enabled) niceSession.invalidate();
      } else if (confirmedTraining(intent.before, page, key)) {
        completedThisBatch.add(key);
        pendingTraining.delete(key);
        autoAttempts.delete(key);
        manualEdits.delete(key);
      }
    }
  }
 
  function updateGainLabel(key, page) {
    const tile = statTile(key);
    if (!tile) return;
    if (warStacking) { tile.removeAttribute('data-tga-gain'); return; }
    const input = findNativeCount(tile);
    const count = nativeCountValue(input);
    const gain = count === null ? null : previewGain(
      page.stats[key], page.happy, page.gym, key, count, perks?.factors ?? ZERO_PERKS);
    if (gain === null) {
      tile.removeAttribute('data-tga-gain');
      return;
    }
    const cost = count * page.gym.energy;
    const shortfall = cost > page.energy ? ' · exceeds available E' : '';
    tile.setAttribute('data-tga-gain',
      `Est. +${formatGain(gain)} ${ABBR[key]}${shortfall}`);
  }
 
  function hasTrainingData(page) {
    return Number.isFinite(page.energy) && selected().every(key => Number.isFinite(page.stats[key]));
  }

  function updateNativeCounts(page, plan, picks) {
    if (warStacking || !hasTrainingData(page)) {
      lastNativeData = lastNativePlan = lastNativePicks = null;
      autoAttempts.clear();
      nativeCounts = new WeakMap();
      for (const key of ALL_STATS) statTile(key)?.removeAttribute('data-tga-gain');
      return;
    }
    lastNativeData = page;
    lastNativePlan = plan;
    lastNativePicks = picks;
    const scene = pageContext(page);
    for (const key of ALL_STATS) {
      const tile = statTile(key);
      const input = findNativeCount(tile);
      if (!input) {
        if (tile) tile.removeAttribute('data-tga-gain');
        continue;
      }
      const index = plan?.keys.indexOf(key) ?? -1;
      const suggested = index >= 0 ? plan.counts[index] : 0;
      const currentGymIsBest = !!page.gym && picks?.[key]?.id === page.gym.id;
      const mayFill = !completedThisBatch.has(key) && !pendingTraining.has(key) &&
        suggested > 0 && currentGymIsBest &&
        !restricted.has(key) && !input.disabled && !input.readOnly;
      // Zero is a valid recommendation. Torn can retain manually entered counts
      // across page loads, so reset stale inputs when the plan recommends zero.
      // The manualEdits guard below preserves edits made in this page session.
      const shouldZero = ((!allowAnyTraining && target[key] === 0) ||
        (completedThisBatch.has(key) && !(allowAnyTraining && manualEdits.has(key))) ||
        (plan && suggested === 0)) &&
        !input.disabled && !input.readOnly;
      const context = JSON.stringify({
        scene, target, suggested, allowed: mayFill, zeroExcluded: shouldZero,
        completed: completedThisBatch.has(key),
        factors: perks?.factors ?? ZERO_PERKS
      });
      // An edit made during an incomplete reading belongs to the first recovered scene.
      if (manualEdits.has(key) && manualEdits.get(key) === null) manualEdits.set(key, scene);
      if (!allowAnyTraining && manualEdits.get(key) && manualEdits.get(key) !== scene) {
        manualEdits.delete(key);
      }
      let history = nativeCounts.get(input);
      if (!history) {
        history = { context: null, manual: document.activeElement === input };
        nativeCounts.set(input, history);
      }
      if (history.context !== context || (shouldZero && nativeCountValue(input) !== 0)) {
        const recent = autoAttempts.get(key);
        const recentlyTried = recent?.context === context &&
          Date.now() - recent.at < 10000;
        const alreadyTried = recentlyTried &&
          (recent.input === input || recent.count >= 3);
        const activelyEditing = document.activeElement === input;
        if (!activelyEditing && !alreadyTried && !manualEdits.has(key) &&
            (shouldZero || mayFill)) {
          const nextCount = shouldZero ? 0 : suggested;
          if (nativeCountValue(input) !== nextCount) {
            autoAttempts.set(key, { context, at: Date.now(), input,
              count: recentlyTried ? recent.count + 1 : 1 });
            fillCount(input, nextCount);
            history.manual = false;
          }
        }
        history.context = context;
      }
      updateGainLabel(key, page);
    }
  }
 
  document.addEventListener('input', event => {
    if (updatingNative || !(event.target instanceof HTMLInputElement)) return;
    const tile = event.target.closest('li[class*="strength___"], li[class*="defense___"], li[class*="speed___"], li[class*="dexterity___"]');
    if (!tile || findNativeCount(tile) !== event.target) return;
    const key = ALL_STATS.find(k => tile.className.includes(`${k}___`));
    if (!key) return;
    const history = nativeCounts.get(event.target);
    if (history) history.manual = true;
    manualEdits.set(key, lastNativeData ? pageContext(lastNativeData) : null);
    if (lastNativeData) {
      updateGainLabel(key, lastNativeData);
    }
  }, true);
 
  let previousSignature = '';
  let refreshHandle = null;
  let restricted = new Set();
  // Keep ownership separate from Torn and TornTools so their own disabled states survive.
  const buttonsDisabledByAdvisor = new WeakMap();
 
  function protectTrainControls(page, best, canVerify) {
    restricted = new Set();
    for (const key of ALL_STATS) {
      const tile = document.querySelector(`#gymroot ul[class*="properties_"] > li[class*="${key}___"]`) ||
        document.querySelector(`#gymroot li[class*="${key}___"]`);
      if (!tile) continue;
      const excluded = target[key] === 0;
      const betterElsewhere = canVerify && page.gym && best[key] &&
        best[key].dots[key] > page.gym.dots[key] + 0.00001;
      const block = warStacking || (!allowAnyTraining && !!(excluded || betterElsewhere));
      tile.classList.toggle('tga-blocked', block);
      if (block) restricted.add(key);
 
      // TornTools uses a real disabled button, not just a grey overlay. Do the same.
      // Leave TornTools' checkbox and saved preferences entirely under TornTools' control.
      const button = tile.querySelector('button.torn-btn') ||
        [...tile.querySelectorAll('button, input[type=button]')].find(el => /^train$/i.test((el.textContent || el.value || '').trim()));
      if (!button) continue;
      if (block) {
        if (!buttonsDisabledByAdvisor.has(button)) {
          buttonsDisabledByAdvisor.set(button, { wasDisabled: button.dataset.tgaOwned === '1' ? button.dataset.tgaWasDisabled === '1' : button.disabled });
        }
        const ownership = buttonsDisabledByAdvisor.get(button);
        button.dataset.tgaOwned = '1';
        button.dataset.tgaWasDisabled = ownership.wasDisabled ? '1' : '0';
        if (!button.disabled) button.disabled = true;
      } else if (buttonsDisabledByAdvisor.has(button) || button.dataset.tgaOwned === '1') {
        const owned = buttonsDisabledByAdvisor.get(button);
        const wasDisabled = owned ? owned.wasDisabled : button.dataset.tgaWasDisabled === '1';
        const ttLocked = tile.classList.contains('tt-gym-locked') ||
          tile.querySelector('.tt-stat-checkbox')?.checked === true;
        const nativeLocked = [...tile.classList].some(name => /^locked___/.test(name));
        const canTrain = page.gym && page.gym.dots[key] > 0 &&
          Number.isFinite(page.energy) && page.energy >= page.gym.energy;
        // Restore only buttons that were enabled before *we* disabled them.
        if (wasDisabled || !ttLocked && !nativeLocked && canTrain) {
          if (!wasDisabled && button.disabled) button.disabled = false;
          buttonsDisabledByAdvisor.delete(button);
          delete button.dataset.tgaOwned;
          delete button.dataset.tgaWasDisabled;
        }
      }
    }
  }
 
  // Defense in depth for controls rebuilt during a Torn redraw. Do not intercept
  // TornTools' own checkbox, which remains independently user-controlled.
  function guardTrainEvent(event) {
    const control = event.target.closest?.('button, [role="button"], a, input[type="button"]');
    if (!control) return;
    const tile = control.closest('li[class*="strength___"],li[class*="speed___"],li[class*="defense___"],li[class*="dexterity___"]');
    if (!tile) return;
    const key = ALL_STATS.find(stat => tile.className.includes(`${stat}___`));
    if (!key) return;
    const label = (control.textContent || control.value || '').trim();
    if (!/^train$/i.test(label)) return;
    if (warStacking || restricted.has(key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (event.type !== 'click' || control.disabled) return;
    if (niceSession?.enabled && event.isTrusted) niceSession.trainingStarted(key);
    const before = readCurrentPage();
    if (Number.isFinite(before.energy) && Number.isFinite(before.stats[key])) {
      pendingTraining.set(key, { before, at: Date.now() });
    }
  }
  document.addEventListener('click', guardTrainEvent, true);
  document.addEventListener('touchstart', guardTrainEvent, { capture: true, passive: false });
 
  function paint(panel, data, best, verified, currentConflict) {
    const { stats, energy, happy, gym } = data;
    const keys = selected();
    panel.querySelector('.tga-meta').innerHTML = `${gym ? `${gym.name} · ${gym.energy} E/train` : 'Gym not recognized'} · <b>${Number.isFinite(energy) ? energy : '?'} E available</b>`;
    if (data.happyEstimated) {
      panel.querySelector('.tga-meta').insertAdjacentText('beforeend', ' · Happy unavailable · estimating at 5,025');
    }
    panel.querySelector('.tga-targets').textContent = keys.map(k => `${target[k]}% ${ABBR[k]}`).join(' · ');
    panel.querySelector('.tga-perks').textContent =
      (perks ? 'Perks: ' + keys.map(k => `${ABBR[k]} ×${perks.factors[k].toFixed(3)}`).join(' ') :
        'Perks not loaded') + (perkError ? ' · ' + perkError : '');
    const present = hasTrainingData(data);
    const grid = panel.querySelector('.tga-grid');
    grid.style.setProperty('--tga-columns', String(keys.length));
    const alloc = panel.querySelector('.tga-alloc');
    if (!present) {
      grid.textContent = '';
      alloc.textContent = 'Waiting for visible battle stats and energy.';
      updateNativeCounts(data, null, null);
      return;
    }
    const shares = proportions(stats, keys);
    grid.innerHTML = keys.map(k => {
      const pct = shares[k] * 100;
      return `<div class="tga-stat"><div>${k[0].toUpperCase() + k.slice(1)}</div>
        <strong>${pct.toFixed(2)}%</strong><div class="tga-track"><div style="background:${COLORS[k]};width:${Math.min(100, pct / target[k] * 100)}%"></div></div></div>`;
    }).join('');
    if (warStacking) {
      alloc.textContent = '';
      updateNativeCounts(data, null, null);
      return;
    }
    if (!gym || currentConflict) {
      alloc.textContent = 'Training recommendation unavailable.';
      updateNativeCounts(data, null, null);
      return;
    }
    const picks = Object.fromEntries(keys.map(k => [k, verified ? best[k] : gym.dots[k] > 0 ? gym : null]));
    const plan = planTrains(stats, happy, energy, picks, perks?.factors ?? ZERO_PERKS, completedThisBatch);
    if (!plan) { alloc.textContent = 'Training allocation unavailable.'; updateNativeCounts(data, null, null); return; }
    if (!plan.used) {
      alloc.textContent = keys.every(k => completedThisBatch.has(k))
        ? 'Suggested trains completed. Waiting for new energy.'
        : 'Not enough energy to train.';
      updateNativeCounts(data, plan, picks);
      return;
    }
    alloc.innerHTML = plan.keys.map((k, i) => {
      const count = plan.counts[i];
      const where = verified && picks[k]?.id !== gym.id && count > 0 ? ` <small>(${picks[k].name})</small>` : '';
      const done = completedThisBatch.has(k) ? ' <small>(done)</small>' : '';
      return `<span>${ABBR[k]} <b>${count} trains</b>${where}${done}</span>`;
    }).join('') + (plan.unused ? `<small>${plan.unused} E unused</small>` : '');
    updateNativeCounts(data, plan, picks);
  }
 
  // Internal WP04 handoff. Precision is conditional on the documented continuity assumption.
  let niceSession;
  let niceLifecycle;
  function enableNiceAcquisition() {
    niceSession?.disable();
    niceLifecycle?.abort();
    const runtime = createNiceRuntime();
    niceSession = runtime.createNiceSession({
      read: () => runtime.readNativeGym({ document, location, catalogue: GYM_BY_NAME,
        disabledByAdvisor: buttonsDisabledByAdvisor, account: runtime.readSelfAccount(document), warStacking }),
      readKey: activeKey,
      request: (path, key, signal) => requestGymApi('https://api.torn.com' + path, key, signal),
      parsePerks: parseGymPerks
    });
    niceSession.enable();
    const session = niceSession;
    const lifecycle = new AbortController();
    niceLifecycle = lifecycle;
    const { signal } = lifecycle;
    const invalidate = () => session.invalidate();
    const disable = () => { session.disable(); lifecycle.abort(); };
    window.addEventListener('pagehide', disable, { signal });
    window.addEventListener('popstate', invalidate, { signal });
    window.addEventListener('blur', invalidate, { signal });
    document.addEventListener('visibilitychange', invalidate, { signal });
    return { calculate: session.calculate, disable };
  }

  function refresh() {
    if (document.hidden) return;
    const panel = createPanel();
    if (!panel) return;
    const data = readCurrentPage();
    trackTrainingCompletion(data);
    const scan = scanUnlocked(data.gym);
    renderMembershipAlerts(panel, scan.alerts);
    renderWarStackingNotice(panel);
    const best = scan.verified ? bestGyms(scan.gyms) : {};
    const signature = JSON.stringify({ data, target,
      perkFactors: perks?.factors ?? null, perkError,
      completed: [...completedThisBatch].sort(), allowAnyTraining, warStacking,
      unlocked: scan.verified ? [...scan.gyms].sort((a,b) => a-b) : null, currentConflict: scan.currentConflict });
    protectTrainControls(data, best, scan.verified);
    if (signature === previousSignature && panel.querySelector('.tga-targets').textContent) {
      updateNativeCounts(data, lastNativePlan, lastNativePicks);
      return;
    }
    previousSignature = signature;
    paint(panel, data, best, scan.verified, scan.currentConflict);
  }
 
  function scheduleRefresh() {
    if (refreshHandle) return;
    refreshHandle = setTimeout(() => { refreshHandle = null; refresh(); }, 120);
  }
 
  const style = document.createElement('style');
  style.textContent = `
    #tga-membership-alert,#tga-war-stacking-alert{box-sizing:border-box;background:#292217;color:#ffe4a3;border:1px solid #aa7927;
      border-radius:5px;padding:8px 12px;margin:7px 0;font:13px/1.4 Arial,sans-serif;overflow-wrap:anywhere}
    #tga-membership-alert strong,#tga-war-stacking-alert strong{display:block;color:#ffca66}
    #${PANEL_ID}{box-sizing:border-box;background:#202224;color:#ececec;border:1px solid #3a3d40;
      border-radius:5px;padding:9px 12px;margin:7px 0;font:13px/1.4 Arial,sans-serif}
    #${PANEL_ID} *{box-sizing:border-box}
    #${PANEL_ID} .tga-head{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:3px 8px}
    #${PANEL_ID} .tga-head strong{font-size:13px;min-width:0;text-align:left;overflow-wrap:anywhere}
    #${PANEL_ID} .tga-head .tga-meta{grid-column:1 / -1;grid-row:2;min-width:0;text-align:left;white-space:normal;overflow-wrap:anywhere;margin:0}
    #${PANEL_ID} .tga-settings{grid-column:2;grid-row:1;position:relative;justify-self:end}
    #${PANEL_ID} .tga-settings summary{cursor:pointer;color:#b5bcc5;font-size:12px;list-style:none;user-select:none}
    #${PANEL_ID} .tga-settings summary::before{content:'⚙ ';font-size:12px}
    #${PANEL_ID} .tga-settings summary::-webkit-details-marker{display:none}
    #${PANEL_ID} .tga-form{position:absolute;right:0;top:25px;width:270px;max-width:80vw;z-index:10;
      background:#24272a;border:1px solid #656d76;border-radius:5px;padding:10px;box-shadow:0 7px 24px #0009}
    #${PANEL_ID} .tga-fields{display:grid;gap:6px}
    #${PANEL_ID} .tga-field{display:grid;grid-template-columns:17px 1fr 57px 12px;align-items:center;gap:7px;cursor:pointer}
    #${PANEL_ID} .tga-field input[type=number]{width:100%;background:#181a1c;color:#f5f5f5;border:1px solid #59626b;border-radius:3px;padding:4px}
    #${PANEL_ID} .tga-override{display:flex;align-items:center;gap:7px;margin-top:10px;cursor:pointer;font-size:12px}
    #${PANEL_ID} .tga-override input{cursor:pointer}
    #${PANEL_ID} .tga-override-note{display:block;font-size:10px;color:#aeb8c2;margin:3px 0 6px}
    #${PANEL_ID} .tga-key-row{display:flex;flex-wrap:wrap;align-items:end;gap:5px;margin-top:10px}
    #${PANEL_ID} .tga-key-row label{flex:1 1 100%;font-size:11px;color:#b5bcc5}
    #${PANEL_ID} .tga-api-key{background:#181a1c;color:#fff;padding:5px;width:100%;margin-top:3px;border:1px solid #59626b}
    #${PANEL_ID} .tga-key-row button{background:#373f49;color:#fff;border:1px solid #657180;border-radius:4px;padding:4px 8px;cursor:pointer}
    #${PANEL_ID} .tga-actions{display:flex;align-items:center;gap:8px;margin-top:10px}
    #${PANEL_ID} .tga-save{background:#373f49;color:white;border:1px solid #657180;border-radius:4px;padding:4px 13px;cursor:pointer}
    #${PANEL_ID} .tga-error{color:#ff8d8d;font-size:11px}
    #${PANEL_ID} .tga-meta,#${PANEL_ID} .tga-targets,#${PANEL_ID} .tga-perks{color:#b5bcc5;font-size:12px}
    #${PANEL_ID} .tga-summary{display:grid;grid-template-columns:minmax(0,1fr);gap:3px;margin:3px 0 8px}
    #${PANEL_ID} .tga-targets,#${PANEL_ID} .tga-perks{min-width:0;text-align:left;overflow-wrap:anywhere}
    #${PANEL_ID} .tga-grid{display:grid;grid-template-columns:repeat(var(--tga-columns,3),minmax(0,1fr));gap:10px;margin-bottom:7px}
    #${PANEL_ID} .tga-stat strong{font-size:17px}
    #${PANEL_ID} .tga-track{height:5px;background:#42464a;border-radius:5px;overflow:hidden;margin-top:5px}
    #${PANEL_ID} .tga-track>div{height:100%;border-radius:5px}
    #${PANEL_ID} .tga-alloc{display:flex;flex-wrap:wrap;gap:5px 16px;border-top:1px solid #3a3d40;padding-top:8px}
    #${PANEL_ID} .tga-alloc small{font-size:11px;color:#a9b2bd}
    /* CSS-generated previews avoid replacing any React-managed gym children. */
    #gymroot li[data-tga-gain]{position:relative;padding-bottom:23px!important}
    #gymroot li[data-tga-gain]:not(.tt-gym-locked):not(.tga-blocked)::after{
      content:attr(data-tga-gain);position:absolute;left:9px;right:9px;bottom:4px;
      color:#b2dfba;font:11px/1.3 Arial,sans-serif;text-align:center;pointer-events:none;
      white-space:nowrap;overflow:hidden;text-overflow:ellipsis
    }
    /* Dim the entire stat tile while disabling its real Train button. */
    #gymroot li.tga-blocked{filter:grayscale(1)!important;opacity:.38!important;cursor:not-allowed}
    #gymroot li.tga-blocked button{cursor:not-allowed!important}
    #gymroot li.tga-blocked input.tt-stat-checkbox{cursor:pointer!important}
    @media(max-width:620px){
      #${PANEL_ID}{padding:8px 9px;margin:6px 0;font-size:12px}
      #${PANEL_ID} .tga-form{max-width:min(86vw,320px)}
      #${PANEL_ID} .tga-field input[type=number]{font-size:16px}
      #${PANEL_ID} .tga-grid{gap:5px}
      #${PANEL_ID} .tga-stat strong{font-size:14px}
    }
  `;
  document.head.appendChild(style);
  refresh();
  if (/^[a-z0-9]{16}$/i.test(activeKey())) loadPerks();
  else { perkError = 'Perks unavailable: API key not connected'; refresh(); }
  setInterval(() => {
    if (!document.hidden && /^[a-z0-9]{16}$/i.test(activeKey())) loadPerks();
  }, PERK_REFRESH_MS);
  let observedGymRoot;
  const observer = new MutationObserver(records => {
    if (records.some(record => {
      const node = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (node?.closest?.(`#${PANEL_ID}, #tga-membership-alert, #tga-war-stacking-alert`)) return false;
      if (record.type === 'attributes' && record.attributeName === 'class')
        return !!node?.matches?.('button[class*="gymButton___"]');
      return true;
    })) {
      if (niceSession?.enabled) niceSession.observe();
      scheduleRefresh();
    }
    observeGymRoot();
  });
  function observeGymRoot() {
    const root = document.querySelector('#gymroot');
    if (root === observedGymRoot) return;
    observedGymRoot = root;
    observer.disconnect();
    const options = { childList: true, characterData: true, subtree: true, attributes: true,
      attributeFilter: ['aria-valuenow', 'aria-valuemax', 'aria-valuetext', 'aria-label', 'title'] };
    observer.observe(document.body, options);
    if (root) observer.observe(root, { ...options, attributeFilter: [...options.attributeFilter, 'class'] });
  }
  observeGymRoot();
  document.addEventListener('visibilitychange', scheduleRefresh);
  window.addEventListener('pageshow', scheduleRefresh);
})();
