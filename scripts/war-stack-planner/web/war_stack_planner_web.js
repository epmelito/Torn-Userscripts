// ==UserScript==
// @name         Likidy's War Stack Planner
// @namespace    local.torn.warstack.web
// @version      0.4.1
// @license      MIT
// @description  Ranked war Xanax stacking planner with configurable readiness deadlines, sleep schedules, cooldown requirements and stack tracking.
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @connect      api.torn.com
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @run-at       document-idle
// ==/UserScript==
 
(() => {
  'use strict';
 
  const HOUR = 3600000;
  const MINUTE = 60000;
  const COOLDOWN = 8 * HOUR;
  const FRESH_MS = 5 * MINUTE;
  const SETTINGS_KEY = 'likidy-warstack-web-settings-v1';
  const POSITION_KEY = 'likidy-warstack-web-position-v1';
  const TRACK_KEY = 'likidy-warstack-web-tracker-v1';
  const OBS_KEY = 'likidy-warstack-web-last-observation-v1';
  const LOG_KEY = 'likidy-warstack-web-dose-logs-v1';
  const API_KEY_KEY = 'likidy-warstack-web-api-key-v1';
  const ADJUSTMENT_KEY = 'likidy-warstack-web-adjustments-v1';
  const STOP_KEY = 'likidy-warstack-web-stopped-war-v1';
  const ADJUSTMENT_VIEW_KEY = 'likidy-warstack-web-adjustment-view-v1';
  const OPTIMIZATION_KEY = 'likidy-warstack-web-optimization-v1';
  const PANEL_ID = 'likidy-warstack-web';
  const defaults = {
    targetEnergy: 1000,
    offsetHours: 0,
    sleepEnabled: true,
    requireFinalCooldown: true,
    sleepStart: '02:00',
    sleepEnd: '08:00',
    manualWar: ''
  };
  const optimizationDefaults = {
    sleepSuggestionsEnabled: true, maxLaterBedtimeMinutes: 30,
    maxEarlierWakeMinutes: 60, readinessSuggestionsEnabled: true,
    maxReadinessDelayMinutes: 120
  };

  function validOptimizationPreferences(value) {
    return !!value &&
      typeof value.sleepSuggestionsEnabled === 'boolean' &&
      typeof value.readinessSuggestionsEnabled === 'boolean' &&
      ['maxLaterBedtimeMinutes', 'maxEarlierWakeMinutes',
        'maxReadinessDelayMinutes'].every(key =>
        Number.isInteger(value[key]) && value[key] >= 0 && value[key] <= 10080);
  }

  function migrateOptimizationPreferences(value) {
    const merged = { ...optimizationDefaults, ...value };
    return validOptimizationPreferences(merged) ? merged : { ...optimizationDefaults };
  }
 
  function parseClock(value) {
    const match = /^(\d\d):(\d\d)$/.exec(value);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
  }
 
  function validSettings(s) {
    return !!s && Number.isInteger(s.targetEnergy) &&
      s.targetEnergy >= 1 && s.targetEnergy <= 1000 &&
      Number.isFinite(s.offsetHours) && s.offsetHours >= -168 &&
      s.offsetHours <= 168 && typeof s.sleepEnabled === 'boolean' &&
      typeof s.requireFinalCooldown === 'boolean' &&
      parseClock(s.sleepStart) !== null &&
      parseClock(s.sleepEnd) !== null && typeof s.manualWar === 'string' &&
      (!s.manualWar || Number.isFinite(new Date(s.manualWar).getTime()));
  }
 
  function minuteOfDay(ms) {
    const d = new Date(ms);
    return d.getHours() * 60 + d.getMinutes();
  }
 
  function localClock(ms, minutes, days = 0) {
    const d = new Date(ms);
    d.setDate(d.getDate() + days);
    d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    return d.getTime();
  }
 
  function asleep(ms, sleep) {
    if (sleep.start === sleep.end) return false;
    const m = minuteOfDay(ms);
    return sleep.start < sleep.end
      ? m >= sleep.start && m < sleep.end
      : m >= sleep.start || m < sleep.end;
  }
 
  function awakeAfter(ms, sleep) {
    const t = Math.ceil(ms / MINUTE) * MINUTE;
    if (!asleep(t, sleep)) return t;
    const tomorrow = sleep.start > sleep.end && minuteOfDay(t) >= sleep.start;
    return localClock(t, sleep.end, tomorrow ? 1 : 0);
  }
 
  function awakeBefore(ms, sleep) {
    const t = Math.floor(ms / MINUTE) * MINUTE;
    if (!asleep(t, sleep)) return t;
    const yesterday = sleep.start > sleep.end && minuteOfDay(t) < sleep.end;
    return localClock(t, sleep.start, yesterday ? -1 : 0) - MINUTE;
  }
 
  function sleepFrom(cfg) {
    return cfg.sleepEnabled === false ? { start: 0, end: 0 } :
      { start: parseClock(cfg.sleepStart), end: parseClock(cfg.sleepEnd) };
  }

  function migrateSettings(saved) {
    const candidate = { ...saved,
      sleepEnabled: saved?.sleepEnabled === undefined ? true : saved.sleepEnabled,
      requireFinalCooldown: saved?.requireFinalCooldown === undefined
        ? true : saved.requireFinalCooldown };
    return validSettings(candidate) ? candidate : { ...defaults };
  }

  function manualWarAt(value, now, offsetHours) {
    const at = new Date(value).getTime();
    return Number.isFinite(at) && now < Math.max(at, at + offsetHours * HOUR)
      ? at : null;
  }

  function stackingDeadlinePassed(now, warAt, offsetHours) {
    return now >= warAt + offsetHours * HOUR;
  }

  function finalDoseBound(deadline, requireFinalCooldown) {
    return requireFinalCooldown === false
      ? Math.ceil(deadline / MINUTE) * MINUTE - MINUTE
      : deadline - COOLDOWN;
  }
 
  function futureDoses(first, count, sleep) {
    if (count <= 0) return [];
    const doses = [awakeAfter(first, sleep)];
    while (doses.length < count) {
      doses.push(awakeAfter(doses[doses.length - 1] + COOLDOWN, sleep));
    }
    return doses;
  }
 
  function preStackPlan(now, warAt, cfg, cooldownSec) {
    const sleep = sleepFrom(cfg);
    const deadline = warAt + cfg.offsetHours * HOUR;
    const count = Math.ceil(cfg.targetEnergy / 250);
    const latest = Array(count);
    let bound = finalDoseBound(deadline, cfg.requireFinalCooldown);
    for (let i = count - 1; i >= 0; i--) {
      latest[i] = awakeBefore(bound, sleep);
      bound = latest[i] - COOLDOWN;
    }
    const eligible = awakeAfter(now + cooldownSec * 1000, sleep);
    const doses = futureDoses(Math.max(eligible, latest[0]), count, sleep);
    const energyReady = doses[count - 1];
    const cooldownClear = energyReady + COOLDOWN;
    const ready = cfg.requireFinalCooldown === false ? energyReady : cooldownClear;
    return {
      kind: 'pre', warAt, deadline, latestStart: latest[0],
      lastRegular: awakeBefore(latest[0] - COOLDOWN, sleep),
      doses, ready, energyReady, cooldownClear, remaining: count,
      requireFinalCooldown: cfg.requireFinalCooldown !== false,
      projectedEnergy: count * 250,
      feasible: eligible <= latest[0] && ready <= deadline, sleep
    };
  }
 
  function activePlan(now, warAt, cfg, energy, cooldownSec) {
    const sleep = sleepFrom(cfg);
    const deadline = warAt + cfg.offsetHours * HOUR;
    const remaining = Math.ceil(Math.max(0, cfg.targetEnergy - energy) / 250);
    const eligible = now + cooldownSec * 1000;
    const available = remaining
      ? asleep(eligible, sleep) ? awakeAfter(eligible, sleep) : eligible
      : null;
 
    // Work backwards for the latest safe dose time. Only the current cooldown
    // is known. Every cooldown after a future dose is conservatively 8h.
    const backwards = Array(remaining);
    let bound = finalDoseBound(deadline, cfg.requireFinalCooldown);
    for (let i = remaining - 1; i >= 0; i--) {
      backwards[i] = awakeBefore(bound, sleep);
      bound = backwards[i] - COOLDOWN;
    }
 
    const latestSafe = remaining ? backwards[0] : null;
    const windowFeasible = remaining === 0 || available <= latestSafe;
    const first = remaining
      ? windowFeasible ? latestSafe : available
      : null;
    const doses = remaining ? futureDoses(first, remaining, sleep) : [];
    const energyReady = remaining ? doses[remaining - 1] : now;
    const cooldownClear = remaining
      ? energyReady + COOLDOWN : now + cooldownSec * 1000;
    const ready = cfg.requireFinalCooldown === false ? energyReady : cooldownClear;
    const earliestDoses = remaining
      ? futureDoses(available, remaining, sleep)
      : [];
    const earliestEnergyReady = remaining ? earliestDoses[remaining - 1] : now;
    const earliestReady = cfg.requireFinalCooldown === false
      ? earliestEnergyReady
      : remaining ? earliestEnergyReady + COOLDOWN : cooldownClear;
 
    return {
      kind: 'active', warAt, deadline, doses, ready, energyReady,
      cooldownClear, earliestReady,
      requireFinalCooldown: cfg.requireFinalCooldown !== false,
      remaining, sleep,
      window: remaining ? { available, latestSafe } : null,
      projectedEnergy: Math.min(1000, energy + remaining * 250),
      feasible: windowFeasible && ready <= deadline
    };
  }

  // Pure replacement planner. Every invocation starts from an observed snapshot;
  // projected doses are never fed back as evidence of use or preparation.
  function adaptivePlan(input, mixedFirstStack = false) {
    const { now, snapshot, warAt, settings, stackState = 'pre',
      observedDoses = null, observedHistory = null,
      effectiveConstraints = {} } = input;
    if (!Number.isFinite(now) || !validSnapshot(snapshot) ||
        snapshot.at > now || now - snapshot.at > FRESH_MS ||
        !Number.isFinite(warAt) ||
        !validSettings(settings) || !['pre', 'active'].includes(stackState) ||
        !Array.isArray(observedDoses) && observedDoses !== null) {
      throw new TypeError('Invalid adaptive planner input');
    }
    const deadline = effectiveConstraints.deadline ??
      warAt + settings.offsetHours * HOUR;
    if (!Number.isFinite(deadline)) throw new TypeError('Invalid deadline');
    // sleepDays is keyed by the local date on which a normal sleep interval
    // starts. bedtimeAt and wakeAt are independent, minute-aligned epoch-ms
    // instants. An omitted boundary keeps that night's normal clock time;
    // wake must follow bed. Disabled/equal normal sleep creates no intervals.
    const days = effectiveConstraints.sleepDays ?? {};
    if (days === null || typeof days !== 'object' || Array.isArray(days) ||
        Object.entries(days).some(([key, value]) =>
          !/^\d{4}-\d\d-\d\d$/.test(key) || !value ||
          value.bedtimeAt !== undefined &&
            (!Number.isFinite(value.bedtimeAt) || value.bedtimeAt % MINUTE !== 0) ||
          value.wakeAt !== undefined &&
            (!Number.isFinite(value.wakeAt) || value.wakeAt % MINUTE !== 0))) {
      throw new TypeError('Invalid sleep overrides');
    }
    const history = observedHistory ?? { status: observedDoses === null
      ? 'unknown' : 'partial', doses: observedDoses ?? [] };
    if (!history || !['complete', 'partial', 'unknown'].includes(history.status) ||
        !Array.isArray(history.doses) || history.doses.some(dose =>
          !Number.isFinite(typeof dose === 'number' ? dose : dose?.at) ||
          (typeof dose === 'number' ? dose : dose.at) > now) ||
        history.status === 'unknown' && history.doses.length !== 0) {
      throw new TypeError('Invalid observed history');
    }
    const horizon = now + 21 * 24 * HOUR;
    const intendedCombatStart = Math.max(warAt, deadline);
    if (deadline > horizon) return {
      now, warAt, deadline, intendedCombatStart,
      classification: 'outside_horizon', recommended: null, next: null,
      scenarios: null, reasons: ['beyond_21_day_horizon']
    };
    const currentClear = now + Math.max(0,
      snapshot.cooldown * 1000 - (now - snapshot.at));
    const remaining = stackState === 'active'
      ? Math.ceil(Math.max(0, settings.targetEnergy - snapshot.energy) / 250)
      : Math.ceil(settings.targetEnergy / 250);
    const preparation = stackState === 'pre'
      ? 'zero_energy_required_before_stack'
      : 'active_stack_observed';

    function dayKey(ms) {
      const d = new Date(ms);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    const intervals = [];
    if (settings.sleepEnabled && settings.sleepStart !== settings.sleepEnd) {
      // Local Date construction uses the earlier repeated clock occurrence;
      // a nonexistent spring clock advances to its normalized local time.
      const day = new Date(now);
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - 2);
      const last = Math.max(deadline, intendedCombatStart) + 2 * 24 * HOUR;
      while (day.getTime() <= last) {
        const anchor = day.getTime();
        const override = days[dayKey(anchor)] ?? {};
        const start = override.bedtimeAt ??
          localClock(anchor, parseClock(settings.sleepStart));
        const end = override.wakeAt ?? localClock(anchor,
          parseClock(settings.sleepEnd),
          parseClock(settings.sleepStart) > parseClock(settings.sleepEnd) ? 1 : 0);
        if (start >= end) {
          const normalizedBed = override.bedtimeAt === undefined &&
            minuteOfDay(start) !== parseClock(settings.sleepStart);
          const normalizedWake = override.wakeAt === undefined &&
            minuteOfDay(end) !== parseClock(settings.sleepEnd);
          // A nonexistent local boundary can collapse a normal spring night.
          // Explicit reversed boundaries remain invalid.
          if (override.bedtimeAt !== undefined || override.wakeAt !== undefined ||
              !normalizedBed && !normalizedWake) {
            throw new TypeError('Sleep wake must follow bedtime');
          }
        } else {
          // Existing v1 wake records need no storage migration: wakeAt opens
          // a five-minute dose window, then normal unavailability resumes.
          // A missed window grants no later slot before normal wake.
          const normalWake = localClock(anchor, parseClock(settings.sleepEnd),
            parseClock(settings.sleepStart) > parseClock(settings.sleepEnd) ? 1 : 0);
          if (override.wakeAt !== undefined && end < normalWake) {
            intervals.push({ start, end });
            if (end + 5 * MINUTE < normalWake) intervals.push({
              start: end + 5 * MINUTE, end: normalWake,
              alarmReturn: true });
          } else intervals.push({ start, end });
        }
        day.setDate(day.getDate() + 1);
      }
      intervals.sort((a, b) => a.start - b.start);
    }
    function nextAwake(ms, exact = false) {
      let t = exact ? ms : Math.ceil(ms / MINUTE) * MINUTE;
      for (const interval of intervals) {
        if (interval.start <= t && t < interval.end) t = interval.end;
      }
      return exact ? t : Math.ceil(t / MINUTE) * MINUTE;
    }
    function previousAwake(ms) {
      let t = ms;
      for (let i = intervals.length - 1; i >= 0; i--) {
        const interval = intervals[i];
        if (interval.start <= t && t < interval.end) {
          t = Math.floor((interval.start - 1) /
            (interval.alarmReturn ? 1000 : MINUTE)) *
            (interval.alarmReturn ? 1000 : MINUTE);
        }
      }
      return t;
    }
    function forward(first, count, cooldown, firstStackCooldown = cooldown) {
      const doses = [];
      for (let i = 0, t = first; i < count;
          i++, t = doses[i - 1] + (i === 1 ? firstStackCooldown : cooldown)) {
        doses.push(nextAwake(t, true));
      }
      return doses;
    }
    function backward(count, cooldown, lastDoseLimit = Infinity,
      firstStackCooldown = cooldown) {
      const doses = Array(count);
      let bound = settings.requireFinalCooldown
        ? deadline - cooldown : Math.ceil(deadline / MINUTE) * MINUTE - MINUTE;
      bound = Math.min(bound, lastDoseLimit);
      for (let i = count - 1; i >= 0; i--) {
        doses[i] = previousAwake(bound);
        bound = doses[i] - (i === 1 ? firstStackCooldown : cooldown);
      }
      return doses;
    }
    let reliableFits = false;
    let reliableRegularCount = 0;
    function scenario(hours, firstStackHours = hours) {
      const cooldown = hours * HOUR;
      const firstStackCooldown = firstStackHours * HOUR;
      const firstAvailable = nextAwake(Math.max(now, currentClear), true);
      const limits = [Infinity, intendedCombatStart - cooldown,
        localClock(warAt, 23 * 60 + 59)];
      const observedStackWarDay = history.doses.filter(dose =>
        typeof dose === 'object' && dose.kind === 'stack' &&
        dayKey(dose.at) === dayKey(warAt)).length;

      function candidate(limit) {
        const latest = backward(remaining, cooldown, limit,
          firstStackCooldown);
        const regular = [];
        let eligible = firstAvailable;
        if (stackState === 'pre' && remaining && (latest[0] >= eligible || input.minimumRegular > 0)) {
          // Moving an eligible regular dose earlier cannot make later doses
          // less feasible. The next dose remains subject to observed cooldown.
          while (regular.length < Math.min(100, input.regularLimit ?? 100)) {
            const afterRegular = nextAwake(eligible + cooldown, true);
            if (afterRegular > latest[0] && regular.length >= (input.minimumRegular ?? 0)) break;
            regular.push(eligible);
            eligible = afterRegular;
          }
        }
        // Keep every viable backward timestamp, including later doses after
        // a sleep gap. Only an already missed first slot needs rebuilding.
        const stack = remaining && latest[0] < eligible
          ? forward(eligible, remaining, cooldown, firstStackCooldown) : latest;
        // With no training benefit left, protect the next useful awake slot.
        // Keep the final dose late where doing so does not cost recovery.
        if (hours < 8 && (!reliableFits || regular.length > reliableRegularCount) && stack.length) {
          const early = forward(eligible, remaining, cooldown, firstStackCooldown);
          for (let i = 0; i < stack.length - 1; i++) {
            const at = i ? nextAwake(stack[i - 1] +
              (i === 1 ? firstStackCooldown : cooldown), true) : early[0];
            const alarm = intervals.some(interval => interval.alarmReturn &&
              at >= interval.start - 5 * MINUTE && at < interval.start);
            if (!alarm || stack[i] < at || intervals.some(interval => interval.alarmReturn &&
                stack[i] >= interval.start - 5 * MINUTE && stack[i] < interval.start)) stack[i] = at;
          }
          const last = stack.length - 1;
          const earliestLast = last ? nextAwake(stack[last - 1] + cooldown, true) : eligible;
          // With only the final cooldown left, waiting cannot create training
          // value. Preserve enough margin for an eight-hour final cooldown.
          stack[last] = Math.max(earliestLast, Math.min(stack[last],
            previousAwake(deadline - (settings.requireFinalCooldown ? 8 * HOUR : 0))));
          if (stack.length === 1) stack[0] = eligible;
        }
        const energyReady = remaining ? stack.at(-1) : now;
        const cooldownClear = remaining ? energyReady + cooldown : currentClear;
        const ready = settings.requireFinalCooldown
          ? Math.max(energyReady, cooldownClear) : energyReady;
        const deadlineMet = settings.requireFinalCooldown
          ? ready <= deadline : ready < deadline;
        const feasible = snapshot.energy <= 1000 && deadlineMet &&
          stack.every((t, i) => t >= now && t >= currentClear &&
            (i === 0 || t - stack[i - 1] >=
              (i === 1 ? firstStackCooldown : cooldown))) &&
          (regular.length === 0 || !remaining ||
            stack[0] - regular.at(-1) >= cooldown);
        const projected = [...regular.map(at => ({ at, kind: 'regular' })),
          ...stack.map(at => ({ at, kind: 'stack' }))];
        const daily = {};
        for (const dose of projected) {
          const day = dayKey(dose.at);
          (daily[day] ??= { projectedRegular: 0, projectedStack: 0,
            observed: history.status === 'unknown' ? null : 0,
            observedStatus: history.status })[
            dose.kind === 'regular' ? 'projectedRegular' : 'projectedStack']++;
        }
        for (const dose of history.doses) {
          const t = typeof dose === 'number' ? dose : dose.at;
          const day = dayKey(t);
          const entry = daily[day] ??= { projectedRegular: 0,
            projectedStack: 0, observed: history.status === 'unknown' ? null : 0,
            observedStatus: history.status };
          if (entry.observed !== null) entry.observed++;
        }
        const warDayDoses = stack.filter(t => dayKey(t) === dayKey(warAt)).length;
        const totalWarDayStack = warDayDoses + observedStackWarDay;
        const combatOpportunity = cooldownClear <= intendedCombatStart;
        if (combatOpportunity) {
          const day = dayKey(intendedCombatStart);
          const entry = daily[day] ??= { projectedRegular: 0, projectedStack: 0,
            observed: history.status === 'unknown' ? null : 0, observedStatus: history.status };
          entry.potentialCombat = 1;
        }
        const dailyPenalty = Object.values(daily).reduce((sum, entry) => {
          const count = entry.projectedRegular + entry.projectedStack +
            (entry.observed ?? 0) + (entry.potentialCombat ?? 0);
          return sum + Math.abs(3 - count);
        }, 0);
        const projectedEnergy = stackState === 'active'
          ? Math.min(1000, snapshot.energy + remaining * 250)
          : Math.min(1000, remaining * 250);
        const reasons = [];
        if (snapshot.energy > 1000) reasons.push('energy_above_capacity');
        if (!deadlineMet) reasons.push('deadline_missed');
        if (!feasible && reasons.length === 0) reasons.push('dose_window_missed');
        return { futureCooldownHours: hours,
          ...(firstStackHours !== hours
            ? { firstStackCooldownHours: firstStackHours } : {}),
          feasible, reasons, regular, stack,
          lastRegular: regular.at(-1) ?? null, stackStart: stack[0] ?? null,
          energyReady, cooldownClear, ready, projectedEnergy,
          combatOpportunity,
          warDayDoses, totalWarDayStack, daily,
          comparison: { regularCount: regular.length,
            projectedTotal: projected.length, dailyPenalty,
            twoWarDayDoses: totalWarDayStack >= 2,
            stackStart: stack[0] ?? null,
            targetHoldDuration: Math.max(0, intendedCombatStart - energyReady),
            capDuration: projectedEnergy === 1000
              ? Math.max(0, intendedCombatStart - energyReady) : 0,
            cooldownIdle: projected.reduce((sum, dose, i) => i
              ? sum + Math.max(0, dose.at - projected[i - 1].at -
                (i === regular.length + 1 &&
                  projected[i - 1].kind === 'stack'
                  ? firstStackCooldown : cooldown))
              : sum, 0),
            deadlineMargin: deadline - ready }
        };
      }
      const candidates = limits.map(candidate);
      candidates.sort((a, b) => {
        const x = a.comparison;
        const y = b.comparison;
        for (const [left, right] of [
          [Number(b.feasible), Number(a.feasible)],
          [Number(b.combatOpportunity), Number(a.combatOpportunity)],
          [y.regularCount, x.regularCount],
          [y.projectedTotal, x.projectedTotal],
          [x.dailyPenalty, y.dailyPenalty],
          [Number(y.twoWarDayDoses), Number(x.twoWarDayDoses)],
          [y.stackStart ?? -Infinity, x.stackStart ?? -Infinity],
          [x.capDuration, y.capDuration],
          [x.cooldownIdle, y.cooldownIdle]
        ]) {
          if (left !== right) return left - right;
        }
        const aTimes = [...a.regular, ...a.stack];
        const bTimes = [...b.regular, ...b.stack];
        for (let i = 0; i < Math.min(aTimes.length, bTimes.length); i++) {
          if (aTimes[i] !== bTimes[i]) return aTimes[i] - bTimes[i];
        }
        return 0;
      });
      return { ...candidates[0], candidateComparisons: candidates.map(item => ({
        feasible: item.feasible, combatOpportunity: item.combatOpportunity,
        ...item.comparison
      })) };
    }
    const conservative = mixedFirstStack && stackState === 'pre' && remaining > 1
      ? scenario(8, 7) : scenario(8);
    reliableFits = conservative.feasible;
    reliableRegularCount = conservative.regular.length;
    const midpoint = mixedFirstStack ? null : scenario(7);
    const favourable = mixedFirstStack ? null : scenario(6);
    const classification = mixedFirstStack
      ? conservative.feasible ? 'feasible_mixed' : 'infeasible_mixed'
      : conservative.feasible ? 'feasible_8h'
        : midpoint.feasible || favourable.feasible ? 'shorter_cooldown_only'
          : 'infeasible_6h';
    const recommended = mixedFirstStack ? conservative.feasible ? conservative : null
      : midpoint.feasible ? midpoint : conservative.feasible ? conservative : null;
    const next = recommended?.regular[0] !== undefined
      ? { kind: 'regular', at: recommended.regular[0],
        condition: 'energy_space_for_training_dose_required' }
      : recommended?.stack[0] !== undefined
        ? { kind: 'stack', at: recommended.stack[0],
          condition: stackState === 'pre' ? preparation : null }
        : null;
    return { now, warAt, deadline, intendedCombatStart,
      currentCooldownClear: currentClear,
      firstAvailable: nextAwake(Math.max(now, currentClear), true),
      sleepIntervals: intervals, observedHistoryStatus: history.status,
      stackState, observedEnergy: snapshot.energy,
      zeroEnergyObservedNow: snapshot.energy === 0,
      preparation, remainingStackDoses: remaining,
      projectionAssumptions: ['each_scheduled_xanax_succeeds',
        'each_dose_is_taken_on_time',
        'regular_training_energy_is_spent_before_the_next_dose',
        'zero_energy_is_confirmed_before_first_stack_dose'],
      classification, next, recommended,
      conditional: !!recommended && (recommended.futureCooldownHours < 8 ||
        !!recommended.firstStackCooldownHours),
      scenarios: mixedFirstStack ? { conservative }
        : { conservative, midpoint, favourable },
      // Daily count uses |3 - known/projected doses| as a soft proxy.
      // Unknown observed doses contribute no invented count.
      objectiveOrder: ['feasible', 'combatOpportunity', 'regularCount',
        'projectedTotal', 'dailyPenalty', 'twoWarDayDoses',
        'stackStart', 'capDuration',
        'cooldownIdle', 'earliestTimestamp'] };
  }

  // Projection is not consent. Existing authorization paths explicitly use
  // the reliability reference until the player selects conditional timing.
  function reliabilityPlan(input) {
    const plan = adaptivePlan(input);
    if (!plan.scenarios) return plan;
    const recommended = plan.scenarios.conservative.feasible ? plan.scenarios.conservative : null;
    return { ...plan, recommended, conditional: false,
      next: recommended ? recommended.regular.length
        ? { kind: 'regular', at: recommended.regular[0], condition: 'energy_space_for_training_dose_required' }
        : recommended.stack.length ? { kind: 'stack', at: recommended.stack[0],
          condition: plan.stackState === 'pre' ? plan.preparation : null } : null : null };
  }

  // Return the energy/reliability frontier without authorizing any projection.
  function reducedStackRecoveryCandidates(input, { objectiveInfeasible = false } = {}) {
    const base = reliabilityPlan({ ...input, regularLimit: 0, minimumRegular: 0 });
    if (!base.scenarios || base.scenarios.conservative.feasible && !objectiveInfeasible) return [];
    const active = input.stackState === 'active';
    const energy = active ? input.snapshot.energy : 0;
    const target = input.settings.targetEnergy;
    const targets = new Set([target]);
    if (active && energy >= 1) targets.add(Math.min(target, Math.floor(energy)));
    for (let doses = 1; doses <= 4; doses++) {
      const achievable = Math.min(1000, Math.floor(energy + doses * 250));
      if (achievable < target) targets.add(achievable);
    }
    const candidates = [];
    for (const candidateTarget of targets) {
      const candidateInput = { ...input, regularLimit: 0, minimumRegular: 0,
        settings: { ...input.settings, targetEnergy: candidateTarget } };
      const plan = candidateTarget === target ? base : reliabilityPlan(candidateInput);
      if (!plan.scenarios) continue;
      const { conservative, midpoint, favourable } = plan.scenarios;
      const reliability = conservative.feasible ? 8 : midpoint.feasible ? 7 : favourable.feasible ? 6 : 0;
      if (!reliability) continue;
      const scenario = reliability === 8 ? conservative : reliability === 7 ? midpoint : favourable;
      candidates.push({ targetEnergy: candidateTarget, reliability,
        conditional: reliability < 8, scenarios: plan.scenarios,
        ready: scenario.ready, remainingStackDoses: plan.remainingStackDoses });
    }
    return candidates.filter(candidate => !candidates.some(other => other !== candidate &&
      other.targetEnergy >= candidate.targetEnergy && other.reliability >= candidate.reliability &&
      other.ready <= candidate.ready && other.remainingStackDoses <= candidate.remainingStackDoses &&
      (other.targetEnergy > candidate.targetEnergy || other.reliability > candidate.reliability ||
        other.ready < candidate.ready || other.remainingStackDoses < candidate.remainingStackDoses)))
      .sort((a, b) => b.targetEnergy - a.targetEnergy);
  }

  function mixedCooldownPlan(input) {
    if (input.stackState === 'active' ||
        Math.ceil(input.settings.targetEnergy / 250) < 2) return null;
    return adaptivePlan(input, true);
  }

  // Pure advisory search. Every candidate goes through adaptivePlan; nothing
  // here changes the authorized baseline or persists a proposed constraint.
  function planTimeBenefits(basePlan, nextPlan) {
    const base = basePlan.recommended;
    const next = nextPlan.recommended;
    if (!base || !next ||
        basePlan.intendedCombatStart !== nextPlan.intendedCombatStart ||
        base.regular.length !== next.regular.length ||
        base.stack.length !== next.stack.length) {
      return { cooldownSaved: null, capSaved: null };
    }
    function usefulIdle(schedule) {
      let idle = 0;
      for (const doses of [schedule.regular, schedule.stack]) {
        for (let i = 1; i < doses.length; i++)
          idle += Math.max(0, doses[i] - doses[i - 1] - 8 * HOUR);
      }
      return idle;
    }
    return { cooldownSaved: usefulIdle(base) - usefulIdle(next),
      capSaved: base.comparison.capDuration - next.comparison.capDuration };
  }

  function evaluateAlternatives(input) {
    const baseline = reliabilityPlan(input);
    const mixed = mixedCooldownPlan(input);
    const preferences = {
      sleepSuggestionsEnabled: true, maxLaterBedtimeMinutes: 30,
      maxEarlierWakeMinutes: 60, readinessSuggestionsEnabled: true,
      maxReadinessDelayMinutes: 120,
      ...input.optimizationPreferences
    };
    const limits = ['maxLaterBedtimeMinutes', 'maxEarlierWakeMinutes',
      'maxReadinessDelayMinutes'];
    if (typeof preferences.sleepSuggestionsEnabled !== 'boolean' ||
        typeof preferences.readinessSuggestionsEnabled !== 'boolean' ||
        limits.some(key => !Number.isInteger(preferences[key]) ||
          preferences[key] < 0 || preferences[key] > 10080)) {
      throw new TypeError('Invalid alternative preferences');
    }
    const diagnostics = { maxEvaluations: 240, evaluated: 0,
      duplicatesAvoided: 0, relevantNights: 0, nightSelectionTruncated: false,
      combinationLimit: null, truncated: false, refinementCalls: 0 };
    const completedStack = input.stackState === 'active' &&
      input.snapshot.energy >= input.settings.targetEnergy;
    const observedClear = input.now + Math.max(0,
      input.snapshot.cooldown * 1000 - (input.now - input.snapshot.at));
    const currentReadiness = completedStack ? {
      energyReadyNow: true,
      cooldownClearAt: observedClear,
      status: !input.settings.requireFinalCooldown ||
        observedClear <= input.now
        ? 'ready_now' : 'cooldown_pending',
      historicalDeadlinePassed: input.now > baseline.deadline
    } : null;
    if (completedStack) return {
      baseline, mixed, primary: null, others: [], currentReadiness,
      diagnostics: { ...diagnostics, coverage: 'completed_stack' }
    };
    if (baseline.classification === 'outside_horizon') return {
      baseline, mixed, primary: null, others: [], currentReadiness, diagnostics: {
        ...diagnostics, coverage: 'outside_horizon' }
    };
    const { now, warAt, settings } = input;
    const originalDeadline = warAt + settings.offsetHours * HOUR;
    const accepted = input.effectiveConstraints ?? {};
    const acceptedDays = accepted.sleepDays ?? {};
    const atoms = [];
    const minute = MINUTE;
    const sleepEnabled = preferences.sleepSuggestionsEnabled &&
      settings.sleepEnabled && settings.sleepStart !== settings.sleepEnd;
    const latestDeadline = originalDeadline +
      preferences.maxReadinessDelayMinutes * minute;
    if (sleepEnabled) {
      const nights = [];
      const day = new Date(now);
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - 1);
      const last = Math.min(latestDeadline, now + 21 * 24 * HOUR);
      while (day.getTime() <= last) {
        const anchor = day.getTime();
        const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
        const normalBed = localClock(anchor, parseClock(settings.sleepStart));
        const normalWake = localClock(anchor, parseClock(settings.sleepEnd),
          parseClock(settings.sleepStart) > parseClock(settings.sleepEnd) ? 1 : 0);
        const currentBed = acceptedDays[key]?.bedtimeAt ?? normalBed;
        const currentWake = acceptedDays[key]?.wakeAt ?? normalWake;
        if (normalBed < normalWake && currentBed < currentWake &&
            currentWake > now && currentBed < last) {
          nights.push({ key, normalBed, normalWake, currentBed, currentWake });
        }
        day.setDate(day.getDate() + 1);
      }
      diagnostics.relevantNights = nights.length;
      const selected = nights;
      for (const night of selected) {
        const laterLimit = Math.min(night.normalBed +
          preferences.maxLaterBedtimeMinutes * minute, night.currentWake - minute);
        if (night.normalBed >= now && night.currentBed >= now &&
            laterLimit > night.currentBed) {
          atoms.push({ kind: 'bedtime', key: night.key,
            field: 'bedtimeAt', originalAt: night.normalBed,
            fromAt: night.currentBed, maxAt: laterLimit,
            direction: 1 });
        }
        const earlierLimit = Math.max(night.normalWake -
          preferences.maxEarlierWakeMinutes * minute, night.currentBed + minute,
          Math.ceil(now / minute) * minute);
        if (night.normalWake >= now && night.currentWake >= now &&
            earlierLimit < night.currentWake) {
          atoms.push({ kind: 'wake', key: night.key,
            field: 'wakeAt', originalAt: night.normalWake,
            fromAt: night.currentWake, maxAt: earlierLimit,
            direction: -1 });
        }
      }
    }
    if (preferences.readinessSuggestionsEnabled &&
        latestDeadline > baseline.deadline) {
      atoms.push({ kind: 'readiness', originalAt: originalDeadline,
        fromAt: baseline.deadline, maxAt: latestDeadline,
        direction: 1 });
    }
    const seen = new Map();
    const found = [];
    const mixedFound = [];
    const centralFound = [];
    function changeAt(atom, value) {
      return { kind: atom.kind, key: atom.key ?? null,
        field: atom.field ?? 'deadline', originalAt: atom.originalAt,
        fromAt: atom.fromAt, toAt: value,
        minutesFromOriginal: Math.round(Math.abs(value - atom.originalAt) / minute),
        additionalMinutes: Math.round(Math.abs(value - atom.fromAt) / minute) };
    }
    function evaluate(changes) {
      const ordered = [...changes].sort((a, b) =>
        `${a.kind}:${a.key ?? ''}`.localeCompare(`${b.kind}:${b.key ?? ''}`));
      const key = ordered.map(c => `${c.kind}:${c.key ?? ''}:${c.toAt}`).join('|');
      if (seen.has(key)) {
        diagnostics.duplicatesAvoided++;
        return seen.get(key);
      }
      if (diagnostics.evaluated >= diagnostics.maxEvaluations) {
        diagnostics.truncated = true;
        return null;
      }
      const sleepDays = { ...acceptedDays };
      let deadline = accepted.deadline;
      for (const change of ordered) {
        if (change.kind === 'readiness') deadline = change.toAt;
        else sleepDays[change.key] = { ...sleepDays[change.key],
          [change.field]: change.toAt };
      }
      // A combination can reverse a night even when each boundary alone did
      // not. Leave that candidate out rather than relaxing the sleep rule.
      let plan;
      const constraints = { ...accepted, sleepDays,
        ...(deadline === undefined ? {} : { deadline }) };
      try {
        plan = reliabilityPlan({ ...input, effectiveConstraints: constraints });
      } catch (error) {
        if (!(error instanceof TypeError) ||
            error.message !== 'Sleep wake must follow bedtime') throw error;
        seen.set(key, null);
        return null;
      }
      diagnostics.evaluated++;
      const base = baseline.recommended;
      const next = plan.recommended;
      const feasibleGain = !!next && !base;
      const regularGain = next ? next.regular.length - (base?.regular.length ?? 0) : 0;
      const combatGain = !!next?.combatOpportunity && !base?.combatOpportunity;
      const { cooldownSaved, capSaved } = planTimeBenefits(baseline, plan);
      const higherPriorityLost = !!base &&
        (!next || base.combatOpportunity && !next.combatOpportunity ||
          next.regular.length < base.regular.length);
      const reasons = [];
      if (feasibleGain) reasons.push('eight_hour_feasibility_restored');
      if (combatGain) reasons.push('combat_xanax_opportunity_gained');
      if (regularGain > 0) reasons.push('regular_xanax_added');
      if (!ordered.some(c => c.kind === 'readiness') ||
          feasibleGain || combatGain || regularGain > 0) {
        if (cooldownSaved !== null && cooldownSaved >= HOUR) {
          reasons.push('cooldown_idle_reduced');
        }
        if (capSaved !== null && capSaved >= HOUR) reasons.push('cap_hold_reduced');
      }
      const material = !!next && !higherPriorityLost && reasons.length > 0;
      const sleepMinutes = ordered.filter(c => c.kind !== 'readiness')
        .reduce((sum, c) => sum + c.additionalMinutes, 0);
      const readinessMinutes = ordered.find(c => c.kind === 'readiness')
        ?.minutesFromOriginal ?? Math.round((baseline.deadline - originalDeadline) / minute);
      const result = { changes: ordered, effectiveConstraints: {
        ...constraints
      }, plan, material, reasons,
      differences: { feasibleGain, regularGain, combatGain,
        cooldownSaved, capSaved },
      disruption: { sleepMinutes,
        changedSleepBoundaries: ordered.filter(c => c.kind !== 'readiness').length,
        readinessMinutes } };
      seen.set(key, result);
      if (material) found.push(result);
      if (mixed) {
        const mixedPlan = mixedCooldownPlan({ ...input,
          effectiveConstraints: constraints });
        const prior = mixed.recommended;
        const nextMixed = mixedPlan?.recommended;
        const mixedFeasibleGain = !!nextMixed && !prior;
        const mixedRegularGain = nextMixed
          ? nextMixed.regular.length - (prior?.regular.length ?? 0) : 0;
        const mixedCombatGain = !!nextMixed?.combatOpportunity &&
          !prior?.combatOpportunity;
        const mixedCapSaved = prior && nextMixed &&
          prior.regular.length === nextMixed.regular.length
          ? prior.comparison.capDuration - nextMixed.comparison.capDuration
          : null;
        const mixedReasons = [];
        if (mixedFeasibleGain) mixedReasons.push('eight_hour_feasibility_restored');
        if (mixedCombatGain) mixedReasons.push('combat_xanax_opportunity_gained');
        if (mixedRegularGain > 0) mixedReasons.push('regular_xanax_added');
        if (mixedCapSaved >= HOUR) mixedReasons.push('cap_hold_reduced');
        const mixedHigherPriorityLost = !!prior && (!nextMixed ||
          prior.combatOpportunity && !nextMixed.combatOpportunity ||
          nextMixed.regular.length < prior.regular.length);
        if (nextMixed && !mixedHigherPriorityLost && mixedReasons.length) {
          mixedFound.push({ ...result, plan: mixedPlan, material: true,
            assumption: 'mixed_first_stack', reasons: mixedReasons,
            differences: { feasibleGain: mixedFeasibleGain,
              regularGain: mixedRegularGain, combatGain: mixedCombatGain,
              cooldownSaved: null, capSaved: mixedCapSaved } });
        }
      }
      const central = plan.scenarios?.midpoint;
      const priorCentral = baseline.scenarios.midpoint;
      result.variants = [{ ...result }];
      if (central?.feasible && (!plan.recommended ||
          central.regular.length > plan.recommended.regular.length)) {
        const regularGain = central.regular.length - (baseline.recommended?.regular.length ?? 0);
        const centralGain = central.regular.length - (priorCentral.feasible ? priorCentral.regular.length : 0);
        const reasons = [];
        if (regularGain > 0) reasons.push('regular_xanax_added');
        if (!priorCentral.feasible) reasons.push('conditional_feasibility_restored');
        if (centralGain > 0 || !priorCentral.feasible || regularGain > 0) {
          const fallback = reliabilityPlan({ ...input, effectiveConstraints: constraints,
            minimumRegular: central.regular.length, regularLimit: central.regular.length }).scenarios.conservative;
          const option = { ...result, assumption: 'seven', conditional: true, fallback,
            plan: { ...plan, recommended: central, conditional: true,
              next: central.regular.length ? { kind: 'regular', at: central.regular[0],
                condition: 'energy_space_for_training_dose_required' }
                : central.stack.length ? { kind: 'stack', at: central.stack[0],
                  condition: plan.stackState === 'pre' ? plan.preparation : null } : null },
            material: true, reasons, differences: {
              feasibleGain: !baseline.recommended, regularGain,
              combatGain: central.combatOpportunity && !baseline.recommended?.combatOpportunity,
              cooldownSaved: null, capSaved: null } };
          delete option.variants;
          const laterRiskAllowed = preferences.readinessSuggestionsEnabled && accepted.deadline === undefined;
          // A no-change commitment needs a reachable, explicitly opt-in fallback.
          // Combined future opportunities retain their full fallback consequence.
          if ((fallback.ready <= plan.deadline || laterRiskAllowed) &&
              (changes.length || fallback.ready <= latestDeadline)) {
            centralFound.push(option);
            result.variants.push(option);
          }
        }
      }
      const mixedOption = mixedFound.findLast(item => item.effectiveConstraints === result.effectiveConstraints);
      if (mixedOption) result.variants.push(mixedOption);
      return result;
    }
    function atMaximum(group) {
      return group.map(atom => changeAt(atom, atom.maxAt));
    }
    // Start from window-wide authorizations, then remove boundaries which do
    // not contribute to each scenario's outcome. This crosses flat regions
    // (four or more jointly necessary changes) without enumerating subsets.
    const sameOutcome = (candidate, seed) => candidate?.plan.recommended?.feasible &&
      candidate.plan.recommended.regular.length >= seed.plan.recommended.regular.length &&
      (!seed.plan.recommended.combatOpportunity || candidate.plan.recommended.combatOpportunity) &&
      (!seed.material || seed.reasons.every(reason => candidate.reasons.includes(reason)));
    const groups = ['wake', 'bedtime', 'all'].flatMap(kind => [false, true].map(delay =>
      atoms.filter(a => a.kind === 'readiness' ? delay : kind === 'all' || a.kind === kind)));
    const startingPoints = groups.filter(group => group.length)
      .map(group => ({ group, initial: evaluate(atMaximum(group)) }));
    for (const { group, initial } of startingPoints) {
      if (diagnostics.truncated) break;
      for (const seed of initial?.variants ?? []) {
        if (!seed.plan.recommended?.feasible) continue;
        let changes = atMaximum(group);
        const variant = checked => checked?.variants?.find(v => v.assumption === seed.assumption);
        for (let i = 0; i < changes.length && !diagnostics.truncated;) {
          const probe = changes.filter((_, index) => index !== i);
          if (sameOutcome(variant(evaluate(probe)), seed)) changes = probe;
          else i++;
        }
        for (let i = 0; i < changes.length && !diagnostics.truncated; i++) {
          const current = changes[i];
          const atom = atoms.find(a => a.kind === current.kind && (a.key ?? null) === current.key);
          let low = 1, high = current.additionalMinutes;
          while (low < high && !diagnostics.truncated) {
            const middle = Math.floor((low + high) / 2);
            const probe = [...changes];
            probe[i] = changeAt(atom, atom.fromAt + atom.direction * middle * minute);
            diagnostics.refinementCalls++;
            if (sameOutcome(variant(evaluate(probe)), seed)) high = middle;
            else low = middle + 1;
          }
          changes[i] = changeAt(atom, atom.fromAt + atom.direction * high * minute);
        }
        evaluate(changes);
      }
    }
    // Individual interior probes retain useful alternatives when maximum
    // boundaries are nonmonotone (in particular five-minute alarm windows).
    for (const atom of atoms) {
      const max = Math.round(Math.abs(atom.maxAt - atom.fromAt) / minute);
      const cooldownBoundary = atom.kind === 'wake'
        ? Math.round((atom.fromAt - Math.ceil(observedClear / minute) * minute) / minute) : 0;
      for (const amount of new Set([1, Math.ceil(max / 4), Math.ceil(max / 2),
        Math.ceil(3 * max / 4), max,
        ...(cooldownBoundary > 0 && cooldownBoundary <= max ? [cooldownBoundary] : [])])) {
        if (diagnostics.truncated) break;
        evaluate([changeAt(atom, atom.fromAt + atom.direction * amount * minute)]);
      }
      if (diagnostics.truncated) break;
    }
    // Refine useful isolated probes too: an alarm's maximum can miss its
    // five-minute window even when an interior boundary succeeds.
    for (const seed of found.filter(item => item.changes.length === 1)) {
      if (diagnostics.truncated) break;
      const current = seed.changes[0];
      const atom = atoms.find(a => a.kind === current.kind && (a.key ?? null) === current.key);
      let low = 1, high = current.additionalMinutes;
      while (low < high && !diagnostics.truncated) {
        const middle = Math.floor((low + high) / 2);
        const checked = evaluate([changeAt(atom, atom.fromAt + atom.direction * middle * minute)]);
        diagnostics.refinementCalls++;
        if (sameOutcome(checked, seed)) high = middle;
        else low = middle + 1;
      }
      evaluate([changeAt(atom, atom.fromAt + atom.direction * high * minute)]);
    }
    function dominates(a, b) {
      const x = a.differences;
      const y = b.differences;
      const ax = a.disruption;
      const by = b.disruption;
      const comparableIdle = x.cooldownSaved !== null && y.cooldownSaved !== null;
      const comparableCap = x.capSaved !== null && y.capSaved !== null;
      const equalOrBetter = Number(x.feasibleGain) >= Number(y.feasibleGain) &&
        Number(x.combatGain) >= Number(y.combatGain) &&
        x.regularGain >= y.regularGain &&
        (!comparableIdle || Math.floor(x.cooldownSaved / HOUR) >=
          Math.floor(y.cooldownSaved / HOUR)) &&
        (!comparableCap || Math.floor(x.capSaved / HOUR) >=
          Math.floor(y.capSaved / HOUR)) &&
        ax.sleepMinutes <= by.sleepMinutes &&
        ax.changedSleepBoundaries <= by.changedSleepBoundaries &&
        ax.readinessMinutes <= by.readinessMinutes;
      return equalOrBetter && (
        x.regularGain > y.regularGain || x.feasibleGain && !y.feasibleGain ||
        x.combatGain && !y.combatGain ||
        comparableIdle && Math.floor(x.cooldownSaved / HOUR) >
          Math.floor(y.cooldownSaved / HOUR) ||
        comparableCap && Math.floor(x.capSaved / HOUR) >
          Math.floor(y.capSaved / HOUR) ||
        ax.sleepMinutes < by.sleepMinutes ||
        ax.changedSleepBoundaries < by.changedSleepBoundaries ||
        ax.readinessMinutes < by.readinessMinutes);
    }
    const useful = found.filter(item => !found.some(other =>
      other !== item && dominates(other, item)));
    function compareOptions(a, b) {
      for (const difference of [
        Number(b.differences.feasibleGain) - Number(a.differences.feasibleGain),
        Number(b.differences.combatGain) - Number(a.differences.combatGain),
        b.differences.regularGain - a.differences.regularGain,
        (b.differences.cooldownSaved ?? 0) -
          (a.differences.cooldownSaved ?? 0),
        (b.differences.capSaved ?? 0) - (a.differences.capSaved ?? 0)
      ]) {
        if (difference) return difference;
      }
      return JSON.stringify(a.changes).localeCompare(JSON.stringify(b.changes));
    }
    useful.forEach(item => { delete item.variants; });
    useful.sort(compareOptions);
    const conditionalFound = [...mixedFound, ...centralFound];
    const mixedUseful = conditionalFound.filter(item => !conditionalFound.some(other =>
      other.assumption === item.assumption &&
      other !== item && dominates(other, item)));
    mixedUseful.forEach(item => { delete item.variants; });
    mixedUseful.sort(compareOptions);
    function category(item) {
      const readiness = item.changes.some(c => c.kind === 'readiness');
      const sleep = item.changes.some(c => c.kind !== 'readiness');
      return readiness && sleep ? 'combined' : readiness ? 'readiness' : 'sleep';
    }
    const retained = useful.length ? [useful[0]] : [];
    for (const type of ['sleep', 'readiness', 'combined']) {
      if (retained.length >= 4) break;
      if (!retained.some(item => category(item) === type)) {
        const distinct = useful.find(item => category(item) === type);
        if (distinct) retained.push(distinct);
      }
    }
    for (const item of useful) {
      if (retained.length >= 4) break;
      const signature = `${category(item)}:${item.reasons.join(',')}:` +
        item.differences.regularGain;
      if (!retained.includes(item) && !retained.some(other =>
        `${category(other)}:${other.reasons.join(',')}:` +
          other.differences.regularGain === signature)) retained.push(item);
    }
    const seven = baseline.scenarios.midpoint;
    const conditional = preferences.readinessSuggestionsEnabled &&
      accepted.deadline === undefined && seven?.feasible &&
      seven.regular.length > (baseline.recommended?.regular.length ?? 0)
      ? (() => {
        const fallback = reliabilityPlan({ ...input,
          minimumRegular: seven.regular.length, regularLimit: seven.regular.length })
          .scenarios.conservative;
        if (fallback.ready > latestDeadline ||
            fallback.regular[0] !== seven.regular[0]) return null;
        return { changes: [], effectiveConstraints: accepted,
          assumption: 'seven', conditional: true, fallback,
          plan: { ...baseline, recommended: seven },
          material: true, reasons: ['regular_xanax_added'],
          differences: { feasibleGain: false,
            regularGain: seven.regular.length - (baseline.recommended?.regular.length ?? 0),
            combatGain: false, cooldownSaved: null, capSaved: null },
          disruption: { sleepMinutes: 0, changedSleepBoundaries: 0, readinessMinutes: 0 } };
      })() : null;
    return { baseline, mixed, conditional, primary: retained[0] ?? null,
      others: retained.slice(1),
      mixedSuggestions: { primary: mixedUseful[0] ?? null,
        others: mixedUseful.slice(1, 4) },
      currentReadiness,
      diagnostics: { ...diagnostics, coverage: diagnostics.truncated ||
        diagnostics.nightSelectionTruncated ? 'limited' : 'bounded' } };
  }

  function emptyAdjustmentState() {
    return { v: 1, scope: null, accepted: [], dismissed: [] };
  }

  // Matches the Web GM_getValue/GM_setValue JSON-string storage convention.
  // The optional strategy record is independently versioned; legacy boundaries grant no risk consent.
  function readAdjustmentState(getValue) {
    let raw;
    try { raw = getValue(ADJUSTMENT_KEY, null); }
    catch (_) { return { state: emptyAdjustmentState(), reason: 'storage_read_failed' }; }
    if (raw == null) return { state: emptyAdjustmentState(), reason: null };
    let value;
    try { value = JSON.parse(raw); }
    catch (_) { return { state: emptyAdjustmentState(), reason: 'malformed_storage' }; }
    // Older pending records lack the interval needed to check delayed logs.
    if (value?.strategy?.pendingEarlyDose &&
        !Object.prototype.hasOwnProperty.call(value.strategy.pendingEarlyDose, 'priorAt'))
      delete value.strategy.pendingEarlyDose;
    if (value?.v !== 1) return { state: emptyAdjustmentState(),
      reason: 'unsupported_storage_version' };
    if (!value || (value.scope !== null &&
        (typeof value.scope !== 'object' || typeof value.scope.key !== 'string' ||
          typeof value.scope.settingsKey !== 'string' ||
          typeof value.scope.preferencesKey !== 'string' ||
          typeof value.scope.timezone !== 'string')) ||
        !Array.isArray(value.accepted) || !Array.isArray(value.dismissed) ||
        value.scope === null && (value.accepted.length || value.dismissed.length) ||
        value.accepted.length > 32 || value.dismissed.length > 20 ||
        value.accepted.some(c => !['bedtime', 'wake', 'readiness'].includes(c?.kind) ||
          !Number.isFinite(c.toAt) || !Number.isFinite(c.originalAt) ||
          !Number.isFinite(c.fromAt) || !Number.isFinite(c.acceptedAt) ||
          !Number.isInteger(c.minutesFromOriginal) ||
          c.minutesFromOriginal < 0 ||
          !Number.isInteger(c.additionalMinutes) || c.additionalMinutes < 0 ||
          (c.kind === 'readiness' && c.key !== null) ||
          (c.kind !== 'readiness' && !/^\d{4}-\d\d-\d\d$/.test(c.key))) ||
        value.dismissed.some(d => typeof d?.signature !== 'string' ||
          !Number.isFinite(d.at))) {
      return { state: emptyAdjustmentState(), reason: 'malformed_storage' };
    }
    if (value.strategy && (value.scope === null || value.strategy.v !== 1 ||
        !['eight', 'mixed_first_stack', 'seven', 'six'].includes(value.strategy.assumption) ||
        !Number.isInteger(value.strategy.trainingTarget) || value.strategy.trainingTarget < 0 || value.strategy.trainingTarget > 100 ||
        !Number.isInteger(value.strategy.trainingDone) || value.strategy.trainingDone < 0 ||
        value.strategy.trainingDone > value.strategy.trainingTarget ||
        !Number.isFinite(value.strategy.selectedAt) ||
        typeof value.strategy.firstStackConsumed !== 'boolean' ||
         value.strategy.recovering !== undefined && typeof value.strategy.recovering !== 'boolean' ||
         value.strategy.recoveryTargetEnergy !== undefined &&
           (!Number.isInteger(value.strategy.recoveryTargetEnergy) ||
             value.strategy.recoveryTargetEnergy < 1 || value.strategy.recoveryTargetEnergy > 1000) ||
         value.strategy.overdose && (!Number.isFinite(value.strategy.overdose.at) ||
           value.strategy.overdose.cooldownClearAt !== null &&
             !Number.isFinite(value.strategy.overdose.cooldownClearAt)) ||
        value.strategy.unclassifiedUses !== undefined &&
          (!Number.isInteger(value.strategy.unclassifiedUses) || value.strategy.unclassifiedUses < 0 ||
            value.strategy.unclassifiedUses > value.strategy.trainingTarget - value.strategy.trainingDone) ||
        value.strategy.pendingEarlyDose && (!Number.isFinite(value.strategy.pendingEarlyDose.priorAt) ||
          !Number.isFinite(value.strategy.pendingEarlyDose.useAt) ||
          value.strategy.pendingEarlyDose.priorAt >= value.strategy.pendingEarlyDose.useAt ||
          !Number.isFinite(value.strategy.pendingEarlyDose.observedAt) ||
          !Number.isFinite(value.strategy.pendingEarlyDose.stackAt) ||
          value.strategy.pendingEarlyDose.useAt <= value.strategy.selectedAt ||
          value.strategy.pendingEarlyDose.useAt > value.strategy.pendingEarlyDose.observedAt ||
          value.strategy.unclassifiedUses !== 1 || !value.strategy.uncertainTraining ||
          value.strategy.trainingDone >= value.strategy.trainingTarget ||
          value.strategy.firstStackConsumed || value.strategy.recovering ||
          value.strategy.recoveryTargetEnergy !== undefined ||
          value.strategy.pendingEarlyDose.observedAt >= value.strategy.pendingEarlyDose.stackAt ||
          !Number.isInteger(value.strategy.pendingEarlyDose.xanax) ||
          !Number.isInteger(value.strategy.pendingEarlyDose.overdoses) ||
          value.strategy.pendingEarlyDose.latestUseAt != null &&
            !Number.isFinite(value.strategy.pendingEarlyDose.latestUseAt)) ||
        value.strategy.observation && (!Number.isFinite(value.strategy.observation.at) ||
          !Number.isInteger(value.strategy.observation.xanax) ||
          !Number.isInteger(value.strategy.observation.overdoses) ||
          value.strategy.observation.latestUseAt != null &&
            !Number.isFinite(value.strategy.observation.latestUseAt) ||
          ![null, 'regular', 'stack'].includes(value.strategy.observation.kind) ||
          value.strategy.observation.due !== null && !Number.isFinite(value.strategy.observation.due)))) return {
      state: emptyAdjustmentState(), reason: 'malformed_storage' };
    const accepted = [];
    const seen = new Map();
    for (const change of value.accepted) {
      const key = `${change.kind}:${change.key ?? ''}`;
      if (seen.has(key) && seen.get(key) !== change.toAt) {
        return { state: emptyAdjustmentState(), reason: 'conflicting_records' };
      }
      if (!seen.has(key)) accepted.push({ ...change });
      seen.set(key, change.toAt);
    }
    const dismissed = [...new Map(value.dismissed.map(d =>
      [d.signature, { signature: d.signature, at: d.at }])).values()];
    return { state: { v: 1, scope: value.scope ? { ...value.scope } : null,
      accepted, dismissed, ...(value.strategy ? { strategy: value.strategy } : {}) }, reason: null };
  }

  function writeAdjustmentState(setValue, state) {
    const validated = readAdjustmentState((key, fallback) =>
      JSON.stringify(state));
    if (validated.reason) return { ok: false, reason: validated.reason };
    try {
      setValue(ADJUSTMENT_KEY, JSON.stringify(validated.state));
      return { ok: true, reason: null };
    } catch (_) { return { ok: false, reason: 'storage_write_failed' }; }
  }

  function adjustmentScope(input, war) {
    if (!war || !Number.isFinite(war.at) || war.at !== input.warAt) return null;
    const manual = !!input.settings.manualWar;
    const identity = manual
      ? { kind: 'manual', manualValue: input.settings.manualWar,
        id: null, at: war.at }
      : { kind: 'ranked', id: war.id == null ? null : String(war.id), at: war.at };
    const s = input.settings;
    const settingsKey = JSON.stringify([s.targetEnergy, s.offsetHours,
      s.sleepEnabled, s.requireFinalCooldown, s.sleepStart, s.sleepEnd]);
    const p = input.optimizationPreferences ?? {};
    const preferencesKey = JSON.stringify([
      p.sleepSuggestionsEnabled ?? true, p.maxLaterBedtimeMinutes ?? 30,
      p.maxEarlierWakeMinutes ?? 60, p.readinessSuggestionsEnabled ?? true,
      p.maxReadinessDelayMinutes ?? 120
    ]);
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return { ...identity, settingsKey, preferencesKey, timezone,
      key: JSON.stringify(identity) };
  }

  function adjustmentSignature(option, scope) {
    const boundaries = option.changes.map(c =>
      `${c.kind}:${c.key ?? ''}:${Math.round(c.minutesFromOriginal / 15)}`)
      .sort().join('|');
    return `${scope.key}|${boundaries}|${option.reasons.slice().sort().join(',')}` +
      `|${option.differences.regularGain}|${Number(option.differences.feasibleGain)}` +
      `|${Number(option.differences.combatGain)}` +
      (option.assumption ? '|' + option.assumption : '');
  }

  function effectiveStrategyInput(input, strategy) {
    const target = strategy?.recoveryTargetEnergy;
    if (target === undefined) return input;
    if (!Number.isInteger(target) || target < 1 || target > input.settings.targetEnergy)
      throw new TypeError('Invalid recovery target');
    return { ...input, regularLimit: 0, minimumRegular: 0,
      settings: { ...input.settings, targetEnergy: target } };
  }

  // Intent is persisted; future timestamps are always recalculated from observations.
  function selectedStrategyPlan(input, strategy) {
    input = effectiveStrategyInput(input, strategy);
    const trainingClosed = input.stackState === 'active' || strategy.firstStackConsumed ||
      strategy.recovering || strategy.recoveryTargetEnergy !== undefined;
    const pending = trainingClosed ? 0 :
      Math.max(0, strategy.trainingTarget - strategy.trainingDone);
    const source = { ...input, regularLimit: pending };
    const reference = reliabilityPlan(source);
    if (!reference.scenarios) return { ...reference, strategyFeasible: false };
    const meets = schedule => !!schedule?.feasible && schedule.regular.length >= pending;
    let schedule = reference.recommended;
    if (!meets(schedule) && strategy.assumption === 'mixed_first_stack' &&
        !strategy.firstStackConsumed) schedule = mixedCooldownPlan(source)?.recommended;
    if (!meets(schedule) && strategy.assumption === 'seven')
      schedule = reference.scenarios.midpoint;
    if (!meets(schedule) && strategy.assumption === 'six') {
      schedule = reference.scenarios.midpoint.feasible
        ? reference.scenarios.midpoint : reference.scenarios.favourable;
    }
    const fulfilled = (trainingClosed || !strategy.uncertainTraining) && meets(schedule);
    if (!fulfilled) schedule = reference.recommended ??
      (reference.scenarios.midpoint?.feasible ? reference.scenarios.midpoint
        : reference.scenarios.favourable?.feasible ? reference.scenarios.favourable : null);
    const conditional = !!schedule && (schedule.futureCooldownHours < 8 ||
      !!schedule.firstStackCooldownHours);
    const fallback = pending ? reliabilityPlan({ ...source, minimumRegular: pending }).scenarios.conservative
      : reference.scenarios.conservative;
    return { ...reference, reference, fallback, recommended: schedule,
      strategyFeasible: fulfilled, conditional,
      classification: fulfilled ? conditional ? 'selected_conditional' : 'feasible_8h'
        : reference.classification,
      next: fulfilled && schedule && (schedule.regular.length || schedule.stack.length) ? { kind: schedule.regular.length ? 'regular' : 'stack',
        at: schedule.regular[0] ?? schedule.stack[0] } : null };
  }

  function reconcileStrategy(strategy, input) {
    const next = { ...strategy };
    const prior = strategy.observation;
    const fresh = input.snapshot;
    if (!validSnapshot(fresh)) return next;
    const history = input.observedHistory?.doses ?? [];
    const overdose = input.stackState === 'pre'
      ? input.observedOverdoses?.reduce((latest, log) =>
        log.at > strategy.selectedAt && log.at <= fresh.at &&
        log.at > (latest?.at ?? strategy.overdose?.at ?? -Infinity) ? log : latest, null)
      : null;
    if (overdose) next.overdose = { at: overdose.at,
      cooldownClearAt: fresh.cooldown > 0 && !history.some(d =>
        d.at > overdose.at && d.at <= fresh.at)
        ? fresh.at + fresh.cooldown * 1000 : null };
    const logged = prior && history.filter(d =>
      typeof d === 'object' && ['use', 'regular'].includes(d.kind) &&
      d.at > (prior.latestUseAt ?? -Infinity) && d.at <= fresh.at) || [];
    const pending = strategy.pendingEarlyDose;
    if (pending && fresh.at >= pending.observedAt) {
      const relevant = history.filter(d => typeof d === 'object' &&
        ['use', 'regular'].includes(d.kind) && d.at > (pending.latestUseAt ?? -Infinity) && d.at <= fresh.at);
      const conflict = relevant.length > 1 || relevant.some(d => d.at !== pending.useAt) ||
        history.some(d => d?.kind === 'stack' && d.at > (pending.latestUseAt ?? -Infinity) && d.at <= fresh.at) ||
        fresh.xanax !== pending.xanax || fresh.overdoses !== pending.overdoses ||
        (input.observedOverdoses ?? []).some(d => d.at > pending.priorAt && d.at <= fresh.at) ||
        fresh.at >= pending.stackAt || input.stackState === 'active' ||
        strategy.firstStackConsumed || strategy.recovering ||
        strategy.recoveryTargetEnergy !== undefined || next.trainingDone >= next.trainingTarget || !next.uncertainTraining ||
        next.unclassifiedUses !== 1;
      if (conflict) delete next.pendingEarlyDose;
      else if (fresh.at > pending.observedAt && fresh.energy <= fresh.max && fresh.energy < 250) {
        next.trainingDone++;
        next.unclassifiedUses = 0;
        next.uncertainTraining = false;
        delete next.pendingEarlyDose;
      }
    }
    const verifiedTrainingLog = logged.length === 1 && prior.kind === 'regular' &&
      logged[0].at > prior.at && logged[0].at >= prior.due && logged[0].at < prior.stackAt;
    // Without a log, the entire sampling interval must lie within the planned
    // training window. A later sample alone cannot establish the use time.
    const recentTrainingWindow = logged.length === 0 && prior?.kind === 'regular' &&
      fresh.at - prior.at <= FRESH_MS && prior.at >= prior.due && fresh.at < prior.stackAt;
    const increase = prior && fresh.at > prior.at ? Math.max(0, fresh.xanax - prior.xanax) : 0;
    // A counter interval with an overdose can also contain successful doses.
    // Only the success logs identify those doses independently of the overdose.
    const overdoseInInterval = next.overdose?.at > prior?.at;
    const newUses = overdoseInInterval || fresh.overdoses > prior?.overdoses
      ? Math.min(increase, logged.filter(d => d.at > prior.at).length)
      : fresh.overdoses === prior?.overdoses ? increase : 0;
    const earlyTrainingLog = logged.length === 1 && prior?.kind === 'regular' &&
      Number.isFinite(prior.due) && Number.isFinite(prior.stackAt) &&
      logged[0].at > prior.at && logged[0].at > strategy.selectedAt &&
      logged[0].at < prior.due && logged[0].at < prior.stackAt &&
      fresh.at < prior.stackAt && fresh.overdoses === prior.overdoses &&
      !overdoseInInterval && !history.some(d => d?.kind === 'stack' &&
        d.at > (prior.latestUseAt ?? -Infinity) && d.at <= fresh.at) &&
      !(input.observedOverdoses ?? []).some(d =>
        d.at > prior.at && d.at <= fresh.at);
    if (newUses && input.stackState !== 'active' && !strategy.firstStackConsumed && !strategy.recovering &&
        strategy.recoveryTargetEnergy === undefined &&
        next.trainingDone < next.trainingTarget) {
      if (newUses === 1 && !strategy.uncertainTraining &&
          (verifiedTrainingLog || recentTrainingWindow ||
            earlyTrainingLog && fresh.energy <= fresh.max && fresh.energy < 250)) {
        next.trainingDone++;
      } else {
        // Observed use can differ from the displayed recommendation. Keep it
        // unclassified until the player confirms intent; never infer training
        // merely because the outstanding objective still asks for it.
        next.uncertainTraining = true;
        next.unclassifiedUses = Math.min(next.trainingTarget - next.trainingDone,
          (next.unclassifiedUses ?? 0) + newUses);
        if (newUses === 1 && earlyTrainingLog && !strategy.uncertainTraining &&
            next.unclassifiedUses === 1) next.pendingEarlyDose = {
          priorAt: prior.at, useAt: logged[0].at, observedAt: fresh.at, stackAt: prior.stackAt,
          xanax: fresh.xanax, overdoses: fresh.overdoses, latestUseAt: prior.latestUseAt ?? null };
      }
    }
    if (input.stackState === 'active') next.firstStackConsumed = true;
    return next;
  }

  function overdoseRecoveryOption(input, strategy, selected) {
    if (!strategy?.overdose || strategy.recovering || strategy.recoveryTargetEnergy !== undefined || input.stackState !== 'pre') return null;
    selected ??= selectedStrategyPlan(input, strategy);
    if (selected.strategyFeasible || !selected.scenarios) return null;
    const recovery = { ...strategy, recovering: true, assumption: 'seven' };
    let plan = selectedStrategyPlan(input, recovery);
    const changes = [];
    if (!plan.strategyFeasible) {
      const { readinessSuggestionsEnabled = true, maxReadinessDelayMinutes = 120 } =
        input.optimizationPreferences ?? {};
      const originalAt = input.warAt + input.settings.offsetHours * HOUR;
      const requiredAt = plan.scenarios.midpoint.ready + (input.settings.requireFinalCooldown ? 0 : 1);
      const toAt = originalAt + Math.ceil((requiredAt - originalAt) / MINUTE) * MINUTE;
      if (!readinessSuggestionsEnabled || toAt <= plan.deadline || toAt <= input.now ||
          toAt > originalAt + maxReadinessDelayMinutes * MINUTE) return null;
      changes.push({ kind: 'readiness', key: null, field: 'deadline', originalAt, fromAt: plan.deadline,
        toAt, minutesFromOriginal: (toAt - originalAt) / MINUTE,
        additionalMinutes: (toAt - plan.deadline) / MINUTE });
      plan = selectedStrategyPlan({ ...input, effectiveConstraints: {
        ...input.effectiveConstraints, deadline: toAt } }, recovery);
      if (!plan.strategyFeasible) return null;
    }
    return { recoveryFor: strategy.overdose.at, changes, plan,
      assumption: plan.conditional ? 'seven' : 'eight' };
  }

  function adjustmentLifecycle({ input, war, state = emptyAdjustmentState(),
    action = null, warStatus = 'unavailable' }) {
    const configuredInput = input;
    const now = input.now;
    const scope = adjustmentScope(input, war);
    const events = [];
    const reasons = [];
    let current = { v: 1, scope: state.scope ? { ...state.scope } : null,
      accepted: (state.accepted ?? []).map(c => ({ ...c })),
      dismissed: (state.dismissed ?? []).map(d => ({ ...d })),
      ...(state.strategy ? { strategy: { ...state.strategy } } : {}) };
    if (!scope) {
      // An absent API war is not evidence that the previously identified war
      // was cancelled. Retain intent until a confirmed identity is available.
      if (warStatus === 'confirmed_absent' && current.scope &&
          (action?.type === 'resolve_review' && action.decision === 'discard' ||
            !current.accepted.some(c => c.kind === 'readiness'))) {
        events.push({ kind: 'invalidated', reason: 'war_removed' });
        current = emptyAdjustmentState();
      }
      return { state: current, effectiveConstraints: {}, accepted: [],
        suggestions: { primary: null, others: [] }, baseline: null,
        events, reasons: action ? ['war_unavailable'] : [],
        review: current.scope ? { reason: warStatus === 'confirmed_absent'
          ? 'war_removed' : 'war_unavailable',
          combatAt: current.accepted.find(c => c.kind === 'readiness')?.toAt } : null };
    }
    if (current.scope) {
      const prior = current.scope;
      const changed = prior.key !== scope.key ? 'war_changed'
        : prior.settingsKey !== scope.settingsKey ? 'normal_settings_changed'
          : prior.preferencesKey !== scope.preferencesKey
            ? 'optimization_preferences_changed'
            : prior.timezone !== scope.timezone ? 'timezone_changed' : null;
      if (changed) {
        if (action?.type === 'resolve_review' && action.decision === 'discard') {
          events.push({ kind: 'invalidated', reason: changed });
          current = emptyAdjustmentState();
        } else if (action?.type === 'resolve_review' && action.decision === 'keep' &&
            prior.key === scope.key) {
          const originalDeadline = input.warAt + input.settings.offsetHours * HOUR;
          current.accepted = current.accepted.map(c => c.kind === 'readiness'
            ? { ...c, originalAt: originalDeadline,
              minutesFromOriginal: (c.toAt - originalDeadline) / MINUTE }
            : c);
          if (!compatible(current.accepted)) return {
            state, effectiveConstraints: {}, accepted: [],
            suggestions: { primary: null, others: [] }, baseline: null,
            events, reasons: ['incompatible_adjustment'],
            review: { reason: changed,
              combatAt: state.accepted.find(c => c.kind === 'readiness').toAt }
          };
          if (current.strategy) {
            delete current.strategy.pendingEarlyDose;
          }
          current.scope = scope;
          events.push({ kind: 'reviewed', decision: 'keep' });
        } else {
        // A changed combat commitment needs a visible decision. The old
        // scope cannot authorize constraints for a different war or setting.
        if (current.accepted.some(c => c.kind === 'readiness')) return {
          state: current, effectiveConstraints: {}, accepted: [],
          suggestions: { primary: null, others: [] }, baseline: null,
          events, reasons: action ? ['review_required'] : [],
          review: { reason: changed,
            combatAt: current.accepted.find(c => c.kind === 'readiness').toAt }
        };
        events.push({ kind: 'invalidated', reason: changed });
        current = emptyAdjustmentState();
        }
      }
    }
    function compatible(changes) {
      const p = input.optimizationPreferences ?? {};
      const maxBed = p.maxLaterBedtimeMinutes ?? 30;
      const maxWake = p.maxEarlierWakeMinutes ?? 60;
      const maxReadiness = p.maxReadinessDelayMinutes ?? 120;
      const originalDeadline = input.warAt + input.settings.offsetHours * HOUR;
      const nights = {};
      for (const c of changes) {
        if (!Number.isFinite(c.toAt)) return false;
        if (c.kind === 'readiness') {
          if (c.key !== null) return false;
          if (c.originalAt !== originalDeadline ||
              (c.toAt - c.originalAt) % MINUTE !== 0 ||
              c.toAt < originalDeadline ||
              c.toAt > originalDeadline + maxReadiness * MINUTE) return false;
          continue;
        }
        if (c.toAt % MINUTE !== 0) return false;
        if (!input.settings.sleepEnabled ||
            input.settings.sleepStart === input.settings.sleepEnd ||
            !/^\d{4}-\d\d-\d\d$/.test(c.key)) return false;
        const [year, month, date] = c.key.split('-').map(Number);
        const anchor = new Date(year, month - 1, date).getTime();
        if (new Date(anchor).getFullYear() !== year ||
            new Date(anchor).getMonth() !== month - 1 ||
            new Date(anchor).getDate() !== date) return false;
        const bed = localClock(anchor, parseClock(input.settings.sleepStart));
        const wake = localClock(anchor, parseClock(input.settings.sleepEnd),
          parseClock(input.settings.sleepStart) >
            parseClock(input.settings.sleepEnd) ? 1 : 0);
        if (c.kind === 'bedtime') {
          if (c.originalAt !== bed || c.toAt < bed ||
              c.toAt > bed + maxBed * MINUTE) return false;
        } else if (c.kind === 'wake') {
          if (c.originalAt !== wake || c.toAt > wake ||
              c.toAt < wake - maxWake * MINUTE) return false;
        } else return false;
        const night = nights[c.key] ??= { bed, wake };
        night[c.kind === 'bedtime' ? 'bed' : 'wake'] = c.toAt;
      }
      return Object.values(nights).every(night =>
        night.bed + MINUTE <= night.wake);
    }
    if (!compatible(current.accepted)) {
      events.push({ kind: 'invalidated', reason: 'incompatible_adjustment' });
      current = emptyAdjustmentState();
    }
    if (current.strategy?.recoveryTargetEnergy !== undefined &&
        (!Number.isInteger(current.strategy.recoveryTargetEnergy) ||
          current.strategy.recoveryTargetEnergy < 1 ||
          current.strategy.recoveryTargetEnergy > input.settings.targetEnergy)) {
      delete current.strategy.recoveryTargetEnergy;
      current.strategy.recovering = true;
    }
    input = effectiveStrategyInput(input, current.strategy);
    function effective(changes) {
      const sleepDays = {};
      let deadline;
      for (const c of changes) {
        if (c.kind === 'readiness') deadline = c.toAt;
        else sleepDays[c.key] = { ...sleepDays[c.key],
          [c.kind === 'bedtime' ? 'bedtimeAt' : 'wakeAt']: c.toAt };
      }
      return { sleepDays, ...(deadline === undefined ? {} : { deadline }) };
    }
    // Sleep records expire only after their dated wake boundary. A later
    // accepted combat deadline remains valid past official war start.
    const expiredKeys = new Set();
    for (const c of current.accepted) {
      if (c.kind === 'readiness') {
        if (now > c.toAt) expiredKeys.add('readiness:');
      } else {
        const [year, month, date] = c.key.split('-').map(Number);
        const anchor = new Date(year, month - 1, date).getTime();
        const normalWake = localClock(anchor, parseClock(input.settings.sleepEnd),
          parseClock(input.settings.sleepStart) >
            parseClock(input.settings.sleepEnd) ? 1 : 0);
        const wake = effective(current.accepted).sleepDays[c.key]?.wakeAt ?? normalWake;
        if (Math.max(wake, normalWake) <= now) {
          expiredKeys.add(`bedtime:${c.key}`);
          expiredKeys.add(`wake:${c.key}`);
        }
      }
    }
    if (expiredKeys.size) {
      for (const c of current.accepted.filter(change =>
        expiredKeys.has(`${change.kind}:${change.key ?? ''}`))) {
        if (c.kind !== 'readiness') {
          const from = Math.min(c.originalAt, c.toAt);
          const to = Math.max(c.originalAt, c.toAt);
          const observed = input.observedHistory?.doses?.some(d =>
            typeof d === 'object' && d.at >= from && d.at < to &&
            ['regular', 'stack', 'use'].includes(d.kind));
          events.push({ kind: 'sleep_window_closed', change: c,
            status: observed ? 'relevant_dose_observed'
              : 'opportunity_passed_unconfirmed' });
        }
      }
      current.accepted = current.accepted.filter(c =>
        !expiredKeys.has(`${c.kind}:${c.key ?? ''}`));
      events.push({ kind: 'expired', boundaries: [...expiredKeys] });
    }
    current.dismissed = current.dismissed.filter(d =>
      d.at <= now && now - d.at <= 21 * 24 * HOUR).slice(-20);
    if (current.strategy) current.strategy = reconcileStrategy(current.strategy, input);
    const original = { ...input, effectiveConstraints: effective(current.accepted) };
    const recovering = !!current.strategy?.recovering;
    const search = constraints => current.strategy ? { ...input,
      ...(current.strategy.recovering || current.strategy.recoveryTargetEnergy !== undefined ? { regularLimit: 0 } : {}),
      effectiveConstraints: constraints.deadline === undefined ? {} : { deadline: constraints.deadline }
    } : { ...input, effectiveConstraints: constraints };
    let evaluated;
    try { evaluated = evaluateAlternatives(search(original.effectiveConstraints)); }
    catch (error) {
      return { state: current, effectiveConstraints: original.effectiveConstraints,
        accepted: current.accepted, suggestions: { primary: null, others: [] },
        baseline: null, events, reasons: ['invalid_observation'] };
    }
    function recoveryOptions() {
      const constraints = effective(current.accepted);
      const source = { ...configuredInput, effectiveConstraints: constraints };
      const currentPlan = current.strategy
        ? selectedStrategyPlan({ ...input, effectiveConstraints: constraints }, current.strategy)
        : reliabilityPlan({ ...configuredInput, effectiveConstraints: constraints });
      const objectiveInfeasible = current.strategy ? !currentPlan.strategyFeasible
        : !currentPlan.scenarios?.conservative.feasible;
      const selectedHours = currentPlan.recommended?.firstStackCooldownHours ??
        currentPlan.recommended?.futureCooldownHours ?? 0;
      const conditional = selectedHours > 0 && selectedHours < 8;
      const overdoseOption = current.strategy && overdoseRecoveryOption(
        { ...input, effectiveConstraints: constraints }, current.strategy, currentPlan);
      return reducedStackRecoveryCandidates(source, { objectiveInfeasible: objectiveInfeasible || conditional })
        .filter(c => {
          const assumption = c.reliability === 8 ? 'eight' : c.reliability === 7 ? 'seven' : 'six';
          const equivalent = current.strategy &&
            (current.strategy.recoveryTargetEnergy === c.targetEnergy ||
              current.strategy.recovering && current.strategy.recoveryTargetEnergy === undefined &&
                c.targetEnergy === configuredInput.settings.targetEnergy) &&
            current.strategy.assumption === assumption;
          const duplicatedOverdose = overdoseOption && c.targetEnergy === configuredInput.settings.targetEnergy &&
            overdoseOption.assumption === assumption && !overdoseOption.changes.length;
          return !equivalent && !duplicatedOverdose &&
            (objectiveInfeasible || c.reliability > selectedHours);
        }).map(c => {
          const assumption = c.reliability === 8 ? 'eight' : c.reliability === 7 ? 'seven' : 'six';
          const identity = JSON.stringify([scope, configuredInput.snapshot,
            configuredInput.stackState, configuredInput.observedHistory, configuredInput.observedOverdoses,
            constraints, current.strategy, c.targetEnergy, assumption]);
          return { ...c, kind: 'stack_recovery', assumption, identity, scopeKey: JSON.stringify(scope) };
        });
    }
    const wanted = action?.suggestion;
    if (action?.type === 'accept' && wanted?.kind === 'stack_recovery') {
      const fresh = recoveryOptions().find(option => option.identity === wanted.identity &&
        option.scopeKey === wanted.scopeKey && option.targetEnergy === wanted.targetEnergy &&
        option.assumption === wanted.assumption);
      if (!fresh) reasons.push('stale_suggestion');
      else {
        current.strategy = { ...(current.strategy ?? { v: 1, trainingTarget: 0, trainingDone: 0,
          firstStackConsumed: input.stackState === 'active' }), assumption: fresh.assumption,
          selectedAt: now, recoveryTargetEnergy: fresh.targetEnergy };
        delete current.strategy.pendingEarlyDose;
        current.scope = scope;
        const result = adjustmentLifecycle({ input: configuredInput, war, state: current,
          action: { type: 'reconcile_recovery' }, warStatus });
        result.events.unshift({ kind: 'accepted', changes: [] });
        return result;
      }
    } else if (action?.type === 'accept' && wanted?.recoveryFor !== undefined) {
      const fresh = overdoseRecoveryOption(original, current.strategy);
      if (!fresh || wanted.scopeKey !== JSON.stringify(scope) ||
          wanted.recoveryFor !== fresh.recoveryFor || wanted.assumption !== fresh.assumption ||
          JSON.stringify(wanted.changes) !== JSON.stringify(fresh.changes)) {
        reasons.push('stale_suggestion');
      } else {
        for (const change of fresh.changes) {
          current.accepted = current.accepted.filter(c => c.kind !== 'readiness');
          current.accepted.push({ ...change, acceptedAt: now });
        }
        current.strategy = { ...current.strategy, recovering: true, assumption: fresh.assumption };
        delete current.strategy.pendingEarlyDose;
        events.push({ kind: 'accepted', changes: fresh.changes });
      }
    } else if (action?.type === 'accept') {
      const already = wanted?.changes?.every(c => current.accepted.some(a =>
        a.kind === c.kind && a.key === c.key && a.toAt === c.toAt));
      if (already && wanted.changes.length && current.strategy?.assumption === (wanted.assumption ?? 'eight')) reasons.push('already_accepted');
      else {
        const fresh = [evaluated.primary, ...evaluated.others,
          evaluated.conditional, evaluated.mixedSuggestions?.primary,
          ...(evaluated.mixedSuggestions?.others ?? [])].filter(Boolean)
          .find(option => wanted?.scopeKey === JSON.stringify(scope) &&
            JSON.stringify(option.changes) === JSON.stringify(wanted.changes) &&
            option.assumption === wanted.assumption &&
            option.differences.feasibleGain === wanted.differences?.feasibleGain &&
            option.differences.combatGain === wanted.differences?.combatGain &&
            JSON.stringify(option.reasons) === JSON.stringify(wanted.reasons));
        if (!fresh) reasons.push('stale_suggestion');
        else if (fresh.changes.some(c => c.toAt <= now)) {
          reasons.push('boundary_elapsed');
        } else {
          // A strategy switch replaces its sleep authorizations in one write.
          // Combat commitments remain until explicitly changed.
          const accepted = current.strategy
            ? current.accepted.filter(c => c.kind === 'readiness') : [...current.accepted];
          for (const change of fresh.changes) {
            const i = accepted.findIndex(c => c.kind === change.kind && c.key === change.key);
            if (i >= 0) accepted.splice(i, 1);
            accepted.push({ ...change, acceptedAt: now });
          }
          current.accepted = accepted.slice(-32);
          current.strategy = { v: 1, assumption: fresh.assumption ?? 'eight',
            selectedAt: now, trainingTarget: current.strategy &&
              (input.stackState === 'active' || current.strategy.firstStackConsumed || current.strategy.recovering ||
                current.strategy.recoveryTargetEnergy !== undefined)
              ? current.strategy.trainingTarget
              : (current.strategy?.trainingDone ?? 0) + fresh.plan.recommended.regular.length,
            trainingDone: current.strategy?.trainingDone ?? 0,
            firstStackConsumed: current.strategy?.firstStackConsumed || input.stackState === 'active',
            ...(current.strategy?.overdose ? { overdose: current.strategy.overdose } : {}),
            ...(current.strategy?.recovering ? { recovering: true } : {}),
            ...(current.strategy?.recoveryTargetEnergy !== undefined
              ? { recoveryTargetEnergy: current.strategy.recoveryTargetEnergy } : {}) };
          current.scope = scope;
          events.push({ kind: 'accepted', changes: fresh.changes });
        }
      }
    } else if (action?.type === 'dismiss') {
      const fresh = [evaluated.primary, ...evaluated.others,
        evaluated.conditional, evaluated.mixedSuggestions?.primary,
        ...(evaluated.mixedSuggestions?.others ?? [])].filter(Boolean)
        .find(option => wanted?.scopeKey === JSON.stringify(scope) &&
          JSON.stringify(option.changes) === JSON.stringify(wanted.changes) &&
          option.assumption === wanted.assumption);
      if (!fresh) reasons.push('stale_suggestion');
      else {
        const signature = adjustmentSignature(fresh, scope);
        current.dismissed = [...current.dismissed.filter(d =>
          d.signature !== signature), { signature, at: now }].slice(-20);
        current.scope = scope;
        events.push({ kind: 'dismissed', signature });
      }
    } else if (action?.type === 'confirm_training' && current.strategy?.uncertainTraining &&
        current.strategy.unclassifiedUses > 0) {
      delete current.strategy.pendingEarlyDose;
      current.strategy.trainingDone += current.strategy.unclassifiedUses;
      current.strategy.unclassifiedUses = 0;
      current.strategy.uncertainTraining = false;
      events.push({ kind: 'training_confirmed' });
    } else if (action?.type === 'undo') {
      if (current.strategy) delete current.strategy.pendingEarlyDose;
      const i = current.accepted.findIndex(c => c.kind === action.kind &&
        (c.key ?? null) === (action.key ?? null));
      if (i < 0) reasons.push('adjustment_not_found');
      else {
        const [removed] = current.accepted.splice(i, 1);
        events.push({ kind: 'undone', change: removed });
      }
    } else if (action && !['reconcile', 'reconcile_recovery', 'resolve_review', 'restore_adjustment'].includes(action.type))
      reasons.push('unknown_action');
    const authorized = effective(current.accepted);
    const finalInput = { ...input, effectiveConstraints: authorized };
    let finalEvaluation;
    try {
      finalEvaluation = recovering === !!current.strategy?.recovering && JSON.stringify(authorized) ===
        JSON.stringify(original.effectiveConstraints)
        ? evaluated : evaluateAlternatives(search(authorized));
    }
    catch (_) { reasons.push('invalid_authorized_constraints'); }
    const reference = finalEvaluation ? reliabilityPlan(finalInput) : null;
    const selected = current.strategy && reference
      ? selectedStrategyPlan(finalInput, current.strategy) : reference;
    const overdoseRecovery = selected && overdoseRecoveryOption(finalInput, current.strategy, selected);
    // Clock-only replanning must not rewrite the intent attached to an API
    // observation immediately before its next observed counter increase.
    if (current.strategy && selected && (!current.strategy.observation ||
        input.snapshot.at > current.strategy.observation.at ||
        ['accept', 'undo', 'confirm_training', 'restore_adjustment', 'reconcile_recovery'].includes(action?.type))) current.strategy.observation = {
      at: input.snapshot.at, xanax: input.snapshot.xanax,
      overdoses: input.snapshot.overdoses,
      kind: selected.next?.kind ?? null, due: selected.next?.at ?? null,
      stackAt: selected.recommended?.stackStart ?? null,
      // Distinguish already-known history from a delayed log that contradicts
      // the next counter observation, even when its timestamp predates this sample.
      latestUseAt: (input.observedHistory?.doses ?? []).filter(d =>
        typeof d === 'object' && ['use', 'regular'].includes(d.kind))
        .reduce((latest, d) => Math.max(latest ?? -Infinity, d.at),
          current.strategy.observation?.latestUseAt ?? null) };
    const actualHistory = input.observedHistory;
    const observations = current.accepted.map(c => {
      if (c.kind === 'readiness') return { change: c, status: 'accepted' };
      const from = Math.min(c.originalAt, c.toAt);
      const to = Math.max(c.originalAt, c.toAt);
      const observed = actualHistory?.doses?.some(d =>
        typeof d === 'object' && d.at >= from && d.at < to &&
        ['regular', 'stack', 'use'].includes(d.kind));
      return { change: c, status: observed ? 'relevant_dose_observed'
        : now >= to ? 'opportunity_passed_unconfirmed' : 'accepted' };
    });
    const removable = [];
    if (selected?.recommended) {
      const reference = current.strategy?.recovering || current.strategy?.recoveryTargetEnergy !== undefined
        ? selectedStrategyPlan({ ...input, effectiveConstraints: {} }, current.strategy)
        : reliabilityPlan({ ...input, effectiveConstraints: {} });
      const full = selected;
      const baseRegular = reference.recommended?.regular.length ?? 0;
      const fullGain = full.recommended.regular.length - baseRegular;
      const fullCombat = !!full.recommended.combatOpportunity &&
        !reference.recommended?.combatOpportunity;
      const fullTime = planTimeBenefits(reference, full);
      for (const c of current.accepted) {
        if (c.toAt <= now) continue;
        const without = effective(current.accepted.filter(a => a !== c));
        const candidateInput = { ...input, effectiveConstraints: without };
        const candidate = current.strategy
          ? selectedStrategyPlan(candidateInput, current.strategy) : reliabilityPlan(candidateInput);
        if (candidate.strategyFeasible === false) continue;
        if (c.kind === 'readiness') {
          if (candidate.recommended &&
              candidate.recommended.regular.length >= full.recommended.regular.length &&
              (!full.recommended.combatOpportunity ||
                candidate.recommended.combatOpportunity)) removable.push(c);
          continue;
        }
        const alternativeTime = planTimeBenefits(reference, candidate);
        if (candidate.recommended &&
            candidate.recommended.regular.length - baseRegular >= fullGain &&
            (!fullCombat || candidate.recommended.combatOpportunity) &&
            (fullTime.cooldownSaved === null || fullTime.cooldownSaved < HOUR ||
              alternativeTime.cooldownSaved >= HOUR) &&
            (fullTime.capSaved === null || fullTime.capSaved < HOUR ||
              alternativeTime.capSaved >= HOUR)) removable.push(c);
      }
    }
    const selectedSchedule = selected?.recommended ?? finalEvaluation?.mixed?.recommended ??
      (selected?.scenarios?.midpoint?.feasible ? selected.scenarios.midpoint :
        selected?.scenarios?.favourable?.feasible ? selected.scenarios.favourable : null);
    let recovery = null;
    const latestLog = [...input.observedHistory?.doses ?? []]
      .filter(d => typeof d === 'object').sort((a, b) => b.at - a.at)[0];
    if (selected && latestLog && ['regular', 'stack', 'use'].includes(latestLog.kind) &&
        input.snapshot.cooldown > 0) {
      const observedInterval = selected.currentCooldownClear - latestLog.at;
      if (observedInterval >= 6 * HOUR && observedInterval < 8 * HOUR) {
        const counterfactualInput = { ...finalInput, snapshot: { ...input.snapshot,
          cooldown: (latestLog.at + 8 * HOUR - input.snapshot.at) / 1000 } };
        const eight = current.strategy ? selectedStrategyPlan(counterfactualInput, current.strategy)
          : reliabilityPlan(counterfactualInput);
        recovery = { cooldownSaved: 8 * HOUR - observedInterval,
          eligibilitySaved: Math.max(0, eight.firstAvailable - selected.firstAvailable),
          readinessSaved: Math.max(0, (eight.fallback ?? eight.scenarios.conservative).ready -
            (selected.fallback ?? selected.scenarios.conservative).ready) };
      }
    }
    const adjustmentUse = current.accepted.map(change => {
      const doses = selectedSchedule ? [...selectedSchedule.regular, ...selectedSchedule.stack] : [];
      const used = change.kind === 'wake' ? doses.some(t => t >= change.toAt && t < change.toAt + 5 * MINUTE)
        : change.kind === 'bedtime' ? doses.some(t => t >= change.originalAt && t < change.toAt) : true;
      let possible = false;
      if (!used && change.kind === 'wake' && change.toAt > now && selectedSchedule) {
        // At most four remaining stack doses: 3^4 deterministic cooldown paths.
        // Compare the same path with and without this five-minute alarm.
        const count = selectedSchedule.stack.length;
        const without = reliabilityPlan({ ...finalInput, effectiveConstraints:
          effective(current.accepted.filter(c => c !== change)) });
        const awake = (time, intervals) => {
          for (const interval of intervals) if (time >= interval.start && time < interval.end)
            time = interval.end;
          return time;
        };
        const start = selectedSchedule.regular.length
          ? selectedSchedule.regular.at(-1) + 8 * HOUR : selected.firstAvailable;
        for (let path = 0; path < 3 ** count && !possible; path++) {
          let code = path;
          let withAlarm = start;
          let withoutAlarm = start;
          let usesAlarm = false;
          for (let i = 0; i < count; i++) {
            withAlarm = awake(withAlarm, selected.sleepIntervals);
            withoutAlarm = awake(withoutAlarm, without.sleepIntervals);
            usesAlarm ||= withAlarm >= change.toAt && withAlarm < change.toAt + 5 * MINUTE;
            const cooldown = (6 + code % 3) * HOUR;
            code = Math.floor(code / 3);
            if (i < count - 1 || input.settings.requireFinalCooldown) {
              withAlarm += cooldown;
              withoutAlarm += cooldown;
            }
          }
          possible = usesAlarm && (input.settings.requireFinalCooldown
            ? withAlarm <= selected.deadline && withoutAlarm > selected.deadline
            : withAlarm < selected.deadline && withoutAlarm >= selected.deadline);
        }
      }
      return { change, status: used ? 'required' : possible ? 'contingency' : 'unnecessary' };
    });
    for (const item of adjustmentUse) if (item.status === 'contingency') {
      const index = removable.indexOf(item.change);
      if (index >= 0) removable.splice(index, 1);
    }
    function meaningful(option) {
      if (current.strategy?.firstStackConsumed && option.assumption === 'mixed_first_stack') return false;
      if (!current.strategy || !selected?.recommended) return true;
      const next = option.plan.recommended;
      const full = selected.recommended;
      const pending = input.stackState === 'active' || current.strategy.firstStackConsumed || current.strategy.recovering ||
        current.strategy.recoveryTargetEnergy !== undefined
        ? 0 : Math.max(0, current.strategy.trainingTarget - current.strategy.trainingDone);
      if (!next || next.regular.length < pending) return false;
      const sleepCount = current.accepted.filter(c => c.kind !== 'readiness').length;
      const lowerRisk = (full.futureCooldownHours < 8 || full.firstStackCooldownHours) &&
        !option.assumption;
      const extra = next.regular.length > full.regular.length;
      const fewer = option.changes.filter(c => c.kind !== 'readiness').length < sleepCount;
      if (!extra && !fewer && !lowerRisk && next.ready >= full.ready &&
          next.comparison.capDuration >= full.comparison.capDuration) return false;
      option.differences = { ...option.differences,
        regularGain: next.regular.length - full.regular.length };
      option.switching = true;
      return true;
    }
    const shown = finalEvaluation ? [finalEvaluation.primary,
      ...finalEvaluation.others].filter(Boolean).map(option => ({ ...option,
        scopeKey: JSON.stringify(scope),
        signature: adjustmentSignature(option, scope) }))
      .filter((option, index, list) => list.findIndex(other => other.signature === option.signature) === index)
      .filter(option => meaningful(option) && !current.dismissed.some(d =>
        d.signature === option.signature)) : [];
    const shownMixed = finalEvaluation ? [
      finalEvaluation.conditional, finalEvaluation.mixedSuggestions?.primary,
      ...(finalEvaluation.mixedSuggestions?.others ?? [])].filter(Boolean)
      .map(option => ({ ...option, scopeKey: JSON.stringify(scope),
        signature: adjustmentSignature(option, scope) }))
      .filter((option, index, list) => list.findIndex(other => other.signature === option.signature) === index)
      .filter(option => meaningful(option) && !current.dismissed.some(d =>
        d.signature === option.signature)) : [];
    return { state: current, effectiveConstraints: authorized,
      accepted: current.accepted, suggestions: {
        primary: shown[0] ?? null, others: shown.slice(1, 4) },
      mixedSuggestions: { primary: shownMixed[0] ?? null,
        others: shownMixed.slice(1, 4) },
      baseline: selected, reference, strategy: current.strategy ?? null,
      effectiveTargetEnergy: input.settings.targetEnergy,
      recoveryCandidates: recoveryOptions(),
      overdoseRecovery: overdoseRecovery ? { ...overdoseRecovery,
        scopeKey: JSON.stringify(scope) } : null,
      mixed: current.strategy ? null : finalEvaluation?.mixed ?? null,
      currentReadiness: finalEvaluation?.currentReadiness ?? null,
      observations, removable, adjustmentUse, recovery, events, reasons };
  }
 
  function windowCrossesSleep(start, end, sleep) {
    if (sleep.start === sleep.end || end <= start) return false;
    const day = new Date(start);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - 1);
    for (let i = 0; i < 18 && day.getTime() <= end; i++) {
      const from = localClock(day.getTime(), sleep.start);
      const to = localClock(
        day.getTime(), sleep.end,
        sleep.end < sleep.start ? 1 : 0
      );
      if (from < end && to > start) return true;
      day.setDate(day.getDate() + 1);
    }
    return false;
  }
 
  function nearSleep(ms, sleep) {
    if (sleep.start === sleep.end) return null;
    let next = localClock(ms, sleep.start);
    if (next <= ms) next = localClock(ms, sleep.start, 1);
    const gap = next - ms;
    return gap <= 30 * MINUTE ? Math.max(1, Math.ceil(gap / MINUTE)) : null;
  }
 
  function validSnapshot(s) {
    return !!s && Number.isInteger(s.xanax) && s.xanax >= 0 &&
      Number.isInteger(s.overdoses) && s.overdoses >= 0 &&
      Number.isFinite(s.energy) && s.energy >= 0 &&
      Number.isFinite(s.max) && s.max > 0 &&
      Number.isFinite(s.cooldown) && s.cooldown >= 0 &&
      Number.isFinite(s.at) && s.at > 0;
  }
 
  function validTracker(t) {
    return !!t && t.v === 1 &&
      ['armed', 'active', 'disrupted'].includes(t.status) &&
      validSnapshot(t.last) && Array.isArray(t.events) &&
      Number.isInteger(t.uses) && t.uses >= 0 &&
      Number.isFinite(t.startedAt) &&
      typeof t.uncertain === 'boolean';
  }
 
  function beginTracker(s, war, adopt = false) {
    if (!validSnapshot(s)) throw new Error('Fresh complete API data required');
    if (!adopt && (s.energy !== 0 || s.cooldown !== 0)) {
      throw new Error('Require 0 E and clear drug cooldown to arm');
    }
    return {
      v: 1, status: adopt ? 'active' : 'armed',
      startedAt: s.at, last: { ...s }, uses: 0,
      uncertain: adopt, firstZeroObserved: !adopt,
      warId: war?.id ?? null, warAt: war?.at ?? null,
      events: [{
        kind: adopt ? 'adopt' : 'arm', at: s.at,
        note: adopt
          ? 'Adopted current energy; earlier doses cannot be verified.'
          : 'Zero energy and clear cooldown observed; awaiting first dose.'
      }]
    };
  }
 
  function reconcile(previous, s) {
    if (!validTracker(previous) || !validSnapshot(s)) {
      throw new Error('Invalid tracking state or API snapshot');
    }
    if (s.at <= previous.last.at) return previous;
 
    const t = { ...previous, events: previous.events.slice() };
    const old = previous.last;
    const uses = s.xanax - old.xanax;
    const ods = s.overdoses - old.overdoses;
 
    if (uses < 0 || ods < 0) {
      t.uncertain = true;
      t.status = 'disrupted';
      t.events.push({ kind: 'warning', at: s.at,
        note: 'API counters decreased. Tracking is not reconciled.' });
      // Keep the old baseline so a transient API regression cannot erase doses.
      t.events = t.events.slice(-20);
      return t;
    }
 
    if (uses > 0) {
      const previousUses = t.uses;
      t.uses += uses;
      const longGap = s.at - old.at > 10 * MINUTE;
      const gain = s.energy - old.energy;
      const consistent = uses === 1 && ods === 0 &&
        gain >= 200 && gain <= 300 && !longGap;
 
      if (uses > 1 || longGap || ods > 0 || !consistent) {
        t.uncertain = true;
      }
      if (previous.status === 'armed' && previousUses === 0 &&
          (old.energy !== 0 || s.at - old.at > 2 * MINUTE)) {
        t.firstZeroObserved = false;
        t.uncertain = true;
      }
      t.events.push({
        kind: 'use', at: s.at, since: old.at, count: uses,
        note: consistent
          ? 'Xanax counter increased; energy change supports a successful dose.'
          : 'Xanax use observed; precise dose time or outcome is unverified.'
      });
      if (t.status === 'armed') t.status = 'active';
    }
 
    if (ods > 0) {
      t.uncertain = true;
      t.status = 'disrupted';
      t.events.push({ kind: 'od', at: s.at, count: ods,
        note: 'Overdose counter increased; attribution to Xanax is not certain.' });
    } else if (uses === 0 && s.energy < old.energy &&
               previous.status !== 'armed') {
      t.events.push({ kind: 'energy', at: s.at,
        note: `Energy decreased from ${old.energy} to ${s.energy} E; plan recalculated.` });
    }
 
    if (t.status === 'armed') {
      // The most recent pre-dose reading, not the original arming value, matters.
      t.firstZeroObserved = s.energy === 0 && s.cooldown === 0;
    }
 
    t.last = { ...s };
    t.events = t.events.slice(-20);
    return t;
  }
 
  // A new installation may have no pre-dose baseline. Elevated energy
  // permits planning from current bars, but is NOT proof of Xanax use.
  function inferStack(previous, current, war) {
    if (!war || !validSnapshot(current)) return null;
    const prior = validSnapshot(previous) && previous.at < current.at
      ? previous : null;
    const increase = prior ? current.xanax - prior.xanax : 0;
    const odIncrease = prior ? current.overdoses - prior.overdoses : 0;
    const gap = prior ? current.at - prior.at : Infinity;
    const gain = prior ? current.energy - prior.energy : null;
    const elevated = current.energy > current.max;
    const observedDose = increase === 1 && odIncrease === 0 &&
      prior.energy === 0 && gain >= 200 && gain <= 300 &&
      current.cooldown > 0 && gap <= 10 * MINUTE;
    if (!elevated && !observedDose) return null;
 
    // Only a very recent zero-energy observation supports the first-dose
    // preparation rule. Do not invent a precise ingestion timestamp.
    const recentZero = !!prior && prior.energy === 0 &&
      gap <= 2 * MINUTE;
    const corroborated = observedDose && recentZero;
    const note = corroborated
      ? 'Xanax counter and energy increase support first dose; zero energy was recently observed.'
      : increase > 0
        ? 'Xanax counter rose, but the exact first dose or outcome cannot be verified.'
        : 'Energy above natural maximum suggests a stack. Its source and first dose are unverified.';
    return {
      v: 1,
      status: odIncrease > 0 ? 'disrupted' : 'active',
      startedAt: prior?.at ?? current.at,
      last: { ...current },
      uses: increase > 0 ? increase : 0,
      uncertain: !corroborated || odIncrease > 0,
      firstZeroObserved: corroborated,
      warId: war.id ?? null,
      warAt: war.at,
      detection: corroborated ? 'counter-and-bars' :
        increase > 0 ? 'counter-inferred' : 'elevated-energy',
      events: [{
        kind: 'inferred',
        at: current.at,
        since: prior?.at ?? null,
        count: increase > 0 ? increase : 0,
        note
      }]
    };
  }
 
 
  // Store only IDs, event types and timestamps. Do not store complete activity logs.
  function parseDrugLogs(response, fromMs, now) {
    if (!Array.isArray(response?.log)) {
      throw new Error('Unexpected user/log response shape');
    }
    const byId = new Map();
    for (const item of response.log) {
      const id = String(item?.id ?? '');
      const kind = Number(item?.details?.id);
      const timestamp = Number(item?.timestamp) * 1000;
      if (!id || ![2290, 2291].includes(kind) ||
          !Number.isFinite(timestamp) ||
          timestamp < fromMs || timestamp > now + MINUTE) continue;
      byId.set(id, {
        id,
        at: timestamp,
        kind: kind === 2290 ? 'use' : 'od'
      });
    }
    return {
      records: [...byId.values()].sort((a, b) => a.at - b.at),
      fetchedAt: now,
      capped: response.log.length >= 100
    };
  }
 
  function validLogCache(cache) {
    return !!cache && cache.v === 1 &&
      Array.isArray(cache.records) &&
      Number.isFinite(cache.fetchedAt) &&
      typeof cache.capped === 'boolean' &&
      cache.records.every(r =>
        !!r && typeof r.id === 'string' && r.id.length > 0 &&
        ['use', 'od'].includes(r.kind) &&
        Number.isFinite(r.at)
      );
  }
 
  function mergeDrugLogs(previous, incoming) {
    const items = new Map();
    if (validLogCache(previous)) {
      for (const r of previous.records) items.set(r.id, r);
    }
    for (const r of incoming.records) items.set(r.id, r);
    const earliest = incoming.fetchedAt - 7 * 24 * HOUR;
    return {
      v: 1,
      fetchedAt: incoming.fetchedAt,
      capped: incoming.capped,
      records: [...items.values()]
        .filter(r => r.at >= earliest)
        .sort((a, b) => a.at - b.at)
        .slice(-120)
    };
  }
 
  // Logs are evidence for an explicitly tracked stack, not a record of
  // every ordinary Xanax taken since a guessed pre-war cutoff.
  function sameWar(tracked, war) {
    if (!tracked || !war || !Number.isFinite(tracked.warAt) ||
        !Number.isFinite(war.at) ||
        Math.abs(tracked.warAt - war.at) > MINUTE) return false;
    if (tracked.warId != null && war.id != null &&
        String(tracked.warId) !== String(war.id)) return false;
    return true;
  }
  function stoppedForWar(marker, war) {
    return !!marker && !!war && marker.warAt === war.at &&
      (marker.warId == null ? null : String(marker.warId)) ===
      (war.id == null ? null : String(war.id));
  }
 
  function completedWar(war) {
    const winner = war?.winner;
    return Number(war?.end) > 0 ||
      (winner != null && winner !== 0 && winner !== '0' && winner !== '');
  }
 
  function selectFactionWar(wars, now) {
    if (!Array.isArray(wars)) return null;
    const eligible = wars.filter(w =>
      Number.isFinite(Number(w?.start)) && Number(w.start) > 0 &&
      !completedWar(w));
    const upcoming = eligible.filter(w => Number(w.start) * 1000 > now)
      .sort((a, b) => Number(a.start) - Number(b.start));
    const next = upcoming[0];
    if (next) return { at: Number(next.start) * 1000, id: next.id ?? next.war_id ?? null,
      source: 'Upcoming faction war' };
 
    // No new war announced: show an *actually ongoing* war, but never
    // resurrect an arbitrarily old record whose end field remained zero.
    const ongoing = eligible.filter(w => Number(w.start) * 1000 <= now &&
      now - Number(w.start) * 1000 <= 6 * 24 * HOUR)
      .sort((a, b) => Number(b.start) - Number(a.start));
    const live = ongoing[0];
    return live ? { at: Number(live.start) * 1000, id: live.id ?? live.war_id ?? null,
      source: 'Current faction war' } : null;
  }
 
  function mayInferStack(now, war, cfg) {
    if (!war || !Number.isFinite(war.at) || war.at <= now) return false;
    const plan = preStackPlan(now, war.at, cfg, 0);
    // Ordinary post-war use must never create a stack for a newly
    // announced war days away. Earlier stacks can be adopted manually.
    return now >= plan.latestStart && now < plan.deadline;
  }
 
  function stackDrugLogs(cache, warAt, cfg, now, currentTracker = null,
    warId = null, effectiveDeadline = null) {
    if (!validLogCache(cache) ||
        !sameWar(currentTracker, { at: warAt, id: warId }) ||
        currentTracker.status === 'armed') {
      return { uses: [], overdoses: [], cutoff: null };
    }
    const cutoff = currentTracker.startedAt - MINUTE;
    const deadline = effectiveDeadline ?? warAt + cfg.offsetHours * HOUR;
    const records = cache.records.filter(r =>
      r.at >= cutoff && r.at <= Math.min(now + MINUTE, deadline));
    const uses = records.filter(r => r.kind === 'use');
    const overdoses = records.filter(r => r.kind === 'od');
    return { uses, overdoses, cutoff };
  }

  function latestFirstDose(plan, schedule) {
    const count = schedule.regular.length + schedule.stack.length;
    if (!count) return null;
    const cooldown = schedule.futureCooldownHours * HOUR;
    let at = schedule.ready === schedule.energyReady
      ? Math.ceil(plan.deadline / MINUTE) * MINUTE - MINUTE
      : plan.deadline - cooldown;
    for (let dose = count - 1; dose >= 0; dose--) {
      for (let i = plan.sleepIntervals.length - 1; i >= 0; i--) {
        const interval = plan.sleepIntervals[i];
        if (interval.start <= at && at < interval.end)
          at = Math.floor((interval.start - 1) /
            (interval.alarmReturn ? 1000 : MINUTE)) *
            (interval.alarmReturn ? 1000 : MINUTE);
      }
      if (dose) at -= schedule.firstStackCooldownHours &&
          dose === schedule.regular.length + 1
        ? schedule.firstStackCooldownHours * HOUR : cooldown;
    }
    return at;
  }

  function fallbackReadiness(ready, deadline, limit) {
    const consequences = [];
    if (ready > deadline) consequences.push(`${duration(ready - deadline)} late`);
    if (Number.isFinite(limit) && ready > limit)
      consequences.push(`${duration(ready - limit)} beyond your maximum allowed delay`);
    return `With 8-hour cooldowns: ${fmt(ready)}` +
      (consequences.length ? ` (${consequences.join('; ')})` : '') + '.';
  }

  function adaptivePresentation(result, snapshot, tracked, now, stale,
    observedLogs = [], readinessLimit = null) {
    const plan = result?.baseline;
    if (!plan) return { stage: 'PLAN UNAVAILABLE', action: 'Refresh API to check the plan',
      warnings: [], events: [], schedule: null, conditional: false };
    const ready = result.currentReadiness;
    if (plan.classification === 'outside_horizon') return {
      stage: 'WAR ANNOUNCED', action: 'Planning begins within 21 days of war',
      warnings: [], events: [{ at: plan.warAt, title: 'War starts' }],
      schedule: null, conditional: false
    };
    const mixed = result.mixed?.recommended ?? null;
    const failedAfterOverdose = plan.stackState === 'pre' &&
      result.strategy?.overdose && !result.strategy.recovering &&
      result.strategy.recoveryTargetEnergy === undefined &&
      plan.strategyFeasible === false;
    const conditional = !failedAfterOverdose && !ready && (plan.conditional || !plan.recommended &&
      (!!mixed || plan.classification === 'shorter_cooldown_only'));
    const schedule = ready || failedAfterOverdose ? null : plan.recommended ?? (conditional
      ? mixed ?? (plan.scenarios.midpoint.feasible ? plan.scenarios.midpoint
        : plan.scenarios.favourable) : null);
    const warnings = [];
    const supporting = [];
    let doseRisk = false;
    const fallback = plan.fallback ?? plan.scenarios.conservative;
    if (conditional) {
      let warning = schedule?.firstStackCooldownHours
        ? 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.'
        : `Assumes ${schedule.futureCooldownHours}-hour cooldowns.`;
      if (fallback.ready > plan.deadline) {
        warning += ` ${fallbackReadiness(fallback.ready, plan.deadline, readinessLimit)}`;
      }
      warnings.push(warning);
    }
    if (conditional && schedule?.stack.length >= 2) {
      const at = schedule.stack.at(-2);
      const budget = (plan.deadline - at) / HOUR;
      if (budget < 16 && budget >= 12 && snapshot && schedule.ready !== schedule.energyReady)
        (schedule.regular.length === 0 && schedule.stack.length === 2 ? warnings : supporting).push(`If you take ${plan.stackState === 'pre' ? `stacking Xanax #${schedule.stack.length - 1}` : 'your second-to-last stacking Xanax'} at ${short(at)}, your last two cooldowns must total ${Number(budget.toFixed(2))} hours or less to be ready by ${short(plan.deadline)}.`);
    }
    if (!ready && plan.classification === 'infeasible_6h') warnings.push(
      'Not enough time to complete your stack, even with 6-hour cooldowns.');
    if (ready?.status !== 'ready_now' && plan.strategyFeasible === false && (plan.stackState === 'active' ||
        result.strategy?.recovering || result.strategy?.recoveryTargetEnergy !== undefined ||
        result.strategy?.trainingDone >= result.strategy?.trainingTarget)) warnings.push(
      plan.stackState === 'active' || result.strategy?.recovering || result.strategy?.recoveryTargetEnergy !== undefined
        ? 'Your current stacking plan no longer gets you ready on time. Review your options.'
        : result.strategy?.trainingDone >= result.strategy?.trainingTarget
        ? 'Training is complete, but you can no longer be ready on time with the planned cooldowns. Review your options.'
        : 'Your planned training no longer fits. Review your options before taking another training Xanax.');
    const latest = plan.strategyFeasible === false ? null : schedule && latestFirstDose(plan, schedule);
    if (latest != null && latest >= now &&
        latest - now <= 15 * MINUTE) warnings.push(
      latest <= now
        ? schedule.regular.length && snapshot.energy > 750
          ? 'Train to make room for 250 E, then take your Xanax now.'
          : !schedule.regular.length && plan.stackState === 'pre' &&
              snapshot.energy !== 0
            ? 'Train to 0 E and take the planned Xanax now.'
            : 'Take the next planned Xanax now to keep this schedule.'
        : `Take the next planned Xanax by ${fmt(latest)}.`);
    if (result.strategy?.overdose) {
      const { at, cooldownClearAt } = result.strategy.overdose;
      const loggedAfter = observedLogs.some(r => r.kind === 'use' && r.at > at && r.at <= now) ||
        result.strategy.observation?.latestUseAt > at && result.strategy.observation.latestUseAt <= now;
      const confirmedAfter = tracked?.events?.some(e => e.since >= at && e.at > at && e.at <= now &&
        (e.kind === 'inferred' && tracked.detection === 'counter-and-bars' ||
          e.kind === 'use' && e.note === 'Xanax counter increased; energy change supports a successful dose.'));
      if (!loggedAfter && !confirmedAfter)
        (result.strategy.recovering || result.strategy.recoveryTargetEnergy !== undefined ? supporting : warnings).push(`Xanax overdose confirmed at ${fmt(at)}.` +
          (cooldownClearAt === null ? '' : ` Observed drug cooldown clearance: ${fmt(cooldownClearAt)}.`));
    }
    if (tracked?.status === 'disrupted') warnings.push(
      'Possible overdose or unexpected Xanax use. Check your energy and drug cooldown.');
    const stage = ready?.status === 'ready_now' ? 'READY FOR WAR'
      : ready?.status === 'cooldown_pending' ? 'FINAL COOLDOWN'
        : plan.stackState === 'active' ? 'STACKING' : 'PREPARING';
    let action;
    if (stale) action = 'Refresh API before taking Xanax';
    else if (ready?.status === 'ready_now') action = 'Ready for war';
    else if (ready?.status === 'cooldown_pending') action =
      `Drug cooldown clear at ${fmt(ready.cooldownClearAt)}`;
    else if (plan.strategyFeasible === false) action =
      plan.stackState === 'pre' && !result.strategy?.recovering &&
          result.strategy?.recoveryTargetEnergy === undefined && result.strategy?.trainingDone < result.strategy?.trainingTarget
        ? 'Planned training no longer fits. Review your options before taking another Xanax.'
        : 'Review your options before taking another Xanax.';
    else if (!schedule) action = 'Not enough time to stack';
    else {
      // A projected dose is still pending until an actual snapshot or log
      // accounts for it. Time passing alone must not advance to dose #2.
      const regular = schedule.regular[0];
      const stack = schedule.stack[0];
      const doseAt = regular ?? stack;
      const kind = regular !== undefined ? 'regular' : 'stack';
      const available = doseAt === undefined ? null : Math.max(doseAt,
        plan.currentCooldownClear ?? now);
      const asleepNow = plan.sleepIntervals?.some(i =>
        i.start <= now && now < i.end);
      // Test the next dose itself against an eight-hour path, regardless of
      // which times the reference schedule chose for its training doses.
      const conservative = plan.scenarios.conservative;
      const reference = { ...conservative,
        regular: kind === 'regular' ? [available] : [],
        stack: conservative.stack };
      const latestConservative = latestFirstDose(plan, reference);
      doseRisk = conditional && available != null &&
        latestConservative != null && Math.max(now, available) > latestConservative;
      if (doseRisk) {
        warnings[0] +=
          ` Taking this ${kind === 'regular' ? 'training' : 'stacking'} Xanax at the planned time requires shorter future cooldowns to be ready on time.`;
      }
      if (available == null) action = 'On track';
      else if (now < available || asleepNow) action =
        `${kind === 'regular' ? 'Training Xanax' : plan.stackState === 'active'
          ? 'Next stacking Xanax' : 'Start stacking'} at ` +
        fmt(available);
      else if (kind === 'regular' && snapshot.energy > 750)
        action = 'Train to make room for 250 E before taking your Xanax.';
      else if (kind === 'stack' && plan.stackState === 'pre' &&
          snapshot.energy !== 0) action =
            'Train to 0 E before starting your stack';
      else action = (kind === 'regular'
        ? 'Training Xanax available now' : plan.stackState === 'active'
          ? 'Take your next stacking Xanax, then refresh API' : 'Take Xanax, then refresh API');
    }
    if (conditional && (fallback.ready > plan.deadline || doseRisk))
      warnings[0] += ' Check your cooldown and plan after your next Xanax.';
    const events = [];
    for (const log of observedLogs) if (log.kind === 'use' || log.kind === 'od') {
      events.push({ at: log.at, title: log.kind === 'use'
        ? 'Xanax use logged' : 'Overdose logged', observed: true, overdose: log.kind === 'od' });
    }
    if (schedule) {
      for (const at of schedule.regular) events.push({
        at: Math.max(at, now, plan.currentCooldownClear ?? now),
        title: 'Training Xanax', projected: true });
      const stackStartNumber = plan.stackState === 'pre' ? 1 :
        snapshot.energy > 0 && snapshot.energy % 250 === 0 &&
        schedule.projectedEnergy % 250 === 0 &&
        schedule.projectedEnergy === snapshot.energy + schedule.stack.length * 250
          ? schedule.projectedEnergy / 250 - schedule.stack.length + 1 : null;
      for (const [index, at] of schedule.stack.entries()) {
        events.push({ at: Math.max(at, now, plan.currentCooldownClear ?? now),
          title: stackStartNumber === null ? 'Stacking Xanax'
            : `Stacking Xanax #${stackStartNumber + index}`,
          detail: plan.stackState === 'pre' && index === 0
            ? 'Train to 0 E before taking this Xanax.' : '',
          projected: true });
      }
      if (schedule.energyReady >= now) events.push({
        at: schedule.energyReady, title: 'Energy target ready', projected: true });
      if (plan.deadline >= now && schedule &&
          snapshot && schedule.cooldownClear >= now &&
          result.currentReadiness?.status !== 'ready_now') {
        events.push({ at: schedule.cooldownClear,
          title: 'Drug cooldown clear (projected)', projected: true });
      }
    } else if (ready?.status === 'cooldown_pending') {
      events.push({ at: ready.cooldownClearAt,
        title: 'Drug cooldown clear', projected: true });
    }
    for (const interval of plan.sleepIntervals ?? []) {
      if (!interval.alarmReturn && interval.end > now && interval.start <= plan.deadline) events.push({
        at: interval.start, title: 'Sleep',
        detail: `${clockTime(interval.start)}-${clockTime(interval.end)}`,
        sleep: true });
    }
    events.push({ at: plan.warAt, title: 'War starts' });
    if (plan.deadline !== plan.warAt) events.push({ at: plan.deadline,
      title: 'Ready for war deadline' });
    events.sort((a, b) => a.at - b.at || Number(b.observed) - Number(a.observed));
    const merged = [];
    for (const event of events) {
      const prior = merged.at(-1);
      if (prior && prior.at === event.at && !prior.observed &&
          !event.observed && !prior.sleep && !event.sleep) {
        prior.title += ' · ' + event.title;
      } else merged.push({ ...event });
    }
    const extra = [mixed, plan.scenarios.midpoint, plan.scenarios.favourable]
      .find(s => s?.feasible &&
        s.regular.length > (schedule?.regular.length ?? 0));
    const additionalAt = extra?.regular.find(t => !schedule?.regular.includes(t));
    const sharedTraining = !!schedule?.regular.some(t => extra?.regular.includes(t));
    const opportunity = !result.strategy && !ready && extra && extra.regular.length >
      (schedule?.regular.length ?? 0) ? {
        at: additionalAt ?? extra.regular.at(-1),
        shared: sharedTraining, hours: extra.futureCooldownHours,
        firstStackHours: extra.firstStackCooldownHours ?? null,
        committed: !sharedTraining && additionalAt <= now &&
          (plan.currentCooldownClear ?? now) <= now && snapshot.energy <= 750,
        deadline: plan.deadline
      } : null;
    return { stage, action, warnings, supporting, events: merged, schedule,
      conditional, opportunity };
  }
 
  // Pure calculations are executable in Node without a browser.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      preStackPlan, activePlan, adaptivePlan, reliabilityPlan, mixedCooldownPlan,
      reducedStackRecoveryCandidates,
      evaluateAlternatives,
      adjustmentLifecycle, emptyAdjustmentState, readAdjustmentState,
      writeAdjustmentState, validOptimizationPreferences,
      migrateOptimizationPreferences,
      parseClock, asleep, awakeAfter, awakeBefore,
      validSettings, migrateSettings, manualWarAt, stackingDeadlinePassed,
      doseAvailableNow, armedNextAction, timelineEvents,
      nearSleep, windowCrossesSleep, beginTracker, reconcile, inferStack, validSnapshot, validTracker,
      parseDrugLogs, mergeDrugLogs, validLogCache, stackDrugLogs,
      sameWar, completedWar, selectFactionWar, mayInferStack,
      adaptivePresentation, selectedStrategyPlan
    };
    return;
  }
 
  if (typeof window === 'undefined' || typeof document === 'undefined' ||
      window.top !== window.self ||
      window.__likidyWarStackV033 || window.__likidyWarStackV034 ||
      window.__likidyWarStackWebV034 || window.__likidyWarStackWebV035 ||
      document.getElementById(PANEL_ID) ||
      document.getElementById('likidy-warstack-preview')) return;
  window.__likidyWarStackWebV035 = true;
 
  // Script-specific Tampermonkey storage, isolated from Torn page scripts.
  function load(key, fallback) {
    try {
      const value = GM_getValue(key, null);
      return value == null ? fallback : JSON.parse(value) ?? fallback;
    } catch (_) { return fallback; }
  }
  function save(key, value) {
    try { GM_setValue(key, JSON.stringify(value)); return true; }
    catch (_) { return false; }
  }
  function remove(key) {
    try { GM_deleteValue(key); return true; }
    catch (_) { return false; }
  }
  function validApiKey(key) {
    return /^[a-z0-9]{16}$/i.test(key);
  }
  let apiKey = '';
  try { apiKey = GM_getValue(API_KEY_KEY, '') || ''; } catch (_) {}
 
  function esc(value) {
    return String(value).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  function fmt(ms) {
    return new Date(ms).toLocaleString('en-GB', {
      weekday: 'short', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
      ...(ms % MINUTE ? { second: '2-digit' } : {}), hour12: false
    });
  }
  function short(ms) {
    return new Date(ms).toLocaleString('en-GB', {
      weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false
    });
  }
  function precise(ms) {
    return new Date(ms).toLocaleString('en-GB', {
      weekday: 'short', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
  }
  function shortPrecise(ms) {
    return new Date(ms).toLocaleString('en-GB', {
      weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false
    });
  }
  function clockTime(ms) {
    return new Date(ms).toLocaleTimeString('en-GB', {
      hour: '2-digit', minute: '2-digit',
      ...(ms % MINUTE ? { second: '2-digit' } : {}), hour12: false
    });
  }
  function localDay(ms) {
    const date = new Date(ms);
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  }
  function dayHeading(ms) {
    return new Date(ms).toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'short'
    }).replace(/^(\S+) /, '$1, ');
  }
  function tct(ms) {
    return new Date(ms).toLocaleString('en-GB', {
      timeZone: 'UTC', weekday: 'short', hour: '2-digit', minute: '2-digit',
      hour12: false
    }) + ' TCT';
  }
  function duration(ms) {
    if (ms <= 0) return 'Now';
    const m = Math.ceil(ms / MINUTE);
    return [Math.floor(m / 1440) ? `${Math.floor(m / 1440)}d` : '',
      Math.floor((m % 1440) / 60) ? `${Math.floor((m % 1440) / 60)}h` : '',
      m % 60 ? `${m % 60}m` : ''].filter(Boolean).join(' ');
  }
  function row(label, value) {
    return `<div class="lws-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  }
  function field(label, value) {
    return `<div class="lws-field"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  }
  function caution(message) {
    return `<div class="lws-warning">${esc(message)}</div>`;
  }
 
  let settings = migrateSettings(load(SETTINGS_KEY, defaults));
  let optimizationPreferences = migrateOptimizationPreferences(
    load(OPTIMIZATION_KEY, null));
  const restoredAdjustment = readAdjustmentState(GM_getValue);
  let adjustmentState = restoredAdjustment.state;
  let adjustmentStorageError = restoredAdjustment.reason !== null;
  let position = load(POSITION_KEY, { x: 0.88, y: 0.72 });
  if (!Number.isFinite(position?.x) || !Number.isFinite(position?.y)) {
    position = { x: 0.88, y: 0.72 };
  }
  let tracker = load(TRACK_KEY, null);
  let observation = load(OBS_KEY, null);
  let drugLogs = load(LOG_KEY, null);
  let stoppedWar = load(STOP_KEY, null);
  if (stoppedWar && (!Number.isFinite(stoppedWar.warAt) ||
      !Object.hasOwn(stoppedWar, 'warId'))) stoppedWar = null;
  let adjustmentView = load(ADJUSTMENT_VIEW_KEY,
    { v: 1, hidden: [], surfaced: [] });
  if (adjustmentView?.v !== 1 || !Array.isArray(adjustmentView.hidden) ||
      adjustmentView.hidden.some(id => typeof id !== 'string'))
    adjustmentView = { v: 1, hidden: [], surfaced: [] };
  if (!Array.isArray(adjustmentView.surfaced)) adjustmentView.surfaced = [];
  if (!validLogCache(drugLogs)) drugLogs = null;
  if (!validSnapshot(observation)) observation = null;
  let storageError = false;
  if (tracker && !validTracker(tracker)) {
    tracker = null;
    storageError = true;
  }
  const state = {
    snapshot: null, updatedAt: 0, warList: null, warAt: 0,
    errors: [], busy: false, trackerStale: false, logError: null,
    planning: null, planningKey: null, observedPlan: null,
    actionMessage: '', stoppedWar
  };
  let strategyUndo = null;
  let adjustmentUndo = null;
  let pendingConfirmation = null;
  let tab = 'overview';
  let isOpen = false;
 
  async function api(path) {
    if (!validApiKey(apiKey)) throw Error('Torn API key not configured');
    const reply = await new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url: `https://api.torn.com/v2${path}`,
        headers: { Authorization: `ApiKey ${apiKey}` },
        timeout: 12000,
        onload: response => resolve(response),
        onerror: () => reject(Error('Network request failed')),
        ontimeout: () => reject(Error('API request timed out'))
      });
    });
    if (Number(reply?.status) !== 200) {
      throw Error('HTTP ' + String(reply?.status ?? '?'));
    }
    let value;
    try { value = JSON.parse(reply.responseText); }
    catch (_) { throw Error('Invalid JSON from Torn API'); }
    if (value?.error) throw Error('API ' + String(value.error.code));
    return value;
  }
 
  function chooseWar(now) {
    if (settings.manualWar) {
      const at = new Date(settings.manualWar).getTime();
      const accepted = adjustmentState.scope?.kind === 'manual' &&
        adjustmentState.scope.manualValue === settings.manualWar &&
        adjustmentState.scope.at === at
        ? adjustmentState.accepted.find(c => c.kind === 'readiness')?.toAt : null;
      const trackedUntil = tracker?.warAt === at && tracker.warId == null
        ? at + 6 * 24 * HOUR : -Infinity;
      const cutoff = Math.max(at, at + settings.offsetHours * HOUR,
        accepted ?? -Infinity, trackedUntil) + (accepted == null ? 0 : MINUTE);
      return Number.isFinite(at) && now < cutoff
        ? { at, id: null, source: 'Manual override' } : null;
    }
    const agreed = adjustmentState.scope?.kind === 'ranked' &&
      adjustmentState.accepted.find(c => c.kind === 'readiness');
    if (agreed && now < agreed.toAt + MINUTE &&
        Array.isArray(state.warList)) {
      const matching = state.warList.find(item =>
        !completedWar(item) &&
        String(item.id ?? item.war_id ?? '') ===
          (adjustmentState.scope.id ?? '') &&
        Number(item.start) * 1000 === adjustmentState.scope.at);
      if (matching) return { at: adjustmentState.scope.at,
        id: matching.id ?? matching.war_id ?? null,
        source: now < adjustmentState.scope.at
          ? 'Upcoming faction war' : 'Current faction war' };
    }
    if (tracker && now - tracker.warAt <= 6 * 24 * HOUR &&
        Array.isArray(state.warList)) {
      const matching = state.warList.find(item =>
        !completedWar(item) && Number(item.start) * 1000 === tracker.warAt &&
        (tracker.warId == null || String(item.id ?? item.war_id ?? '') ===
          String(tracker.warId)));
      if (matching) return { at: tracker.warAt,
        id: matching.id ?? matching.war_id ?? null,
        source: now < tracker.warAt ? 'Upcoming faction war' : 'Current faction war' };
    }
    // Only the latest verified API war list can select a war.
    // In particular, a tracking session cannot select its own old war.
    return selectFactionWar(state.warList, now);
  }
 
  function discardTracker() {
    try {
      GM_deleteValue(TRACK_KEY);
      tracker = null;
      return true;
    } catch (_) {
      storageError = true;
      state.trackerStale = true;
      return false;
    }
  }
 
  function remainingCooldown(now) {
    if (!state.snapshot) return null;
    return Math.max(0, state.snapshot.cooldown -
      Math.floor((now - state.snapshot.at) / 1000));
  }
 
  function snapshotFrom(bars, cd, stats, at) {
    const s = {
      energy: bars?.bars?.energy?.current,
      max: bars?.bars?.energy?.maximum,
      cooldown: cd?.cooldowns?.drug,
      xanax: stats?.personalstats?.drugs?.xanax,
      overdoses: stats?.personalstats?.drugs?.overdoses,
      at
    };
    return validSnapshot(s) ? s : null;
  }

  function inferencePlan(result) {
    if (result?.baseline?.strategyFeasible === false) return null;
    // Explicit selection is already resolved in baseline. Legacy plans use
    // the same mixed/shorter fallback order as the displayed schedule.
    return result?.baseline?.recommended ? result.baseline
      : result?.mixed?.recommended ? result.mixed
        : result?.baseline ? (() => {
          const plan = result.baseline;
          const schedule = plan.scenarios?.midpoint?.feasible ? plan.scenarios.midpoint
            : plan.scenarios?.favourable?.feasible ? plan.scenarios.favourable : null;
          return schedule ? { ...plan, recommended: schedule, next: {
            kind: schedule.regular.length ? 'regular' : 'stack',
            at: schedule.regular[0] ?? schedule.stack[0] } } : plan;
        })() : null;
  }
 
  async function refresh() {
    if (state.busy || document.hidden) return;
    if (!validApiKey(apiKey)) {
      state.errors = ['Enter your Torn API key under Settings.'];
      state.snapshot = null;
      state.warList = null;
      state.updatedAt = 0;
      render();
      return;
    }
    state.busy = true;
    render();
    const paths = ['/user/bars', '/user/cooldowns',
      '/user/personalstats?cat=drugs', '/faction/rankedwars?sort=DESC'];
    const settled = await Promise.all(paths.map(path =>
      api(path).then(value => ({ value }), error => ({ error }))
    ));
    state.errors = settled.flatMap((r, i) => r.error
      ? [`${paths[i]}: ${r.error.message || 'request failed'}`] : []);
    const values = settled.map(r => r.value ?? null);
    const at = Date.now();
    if (Array.isArray(values[3]?.rankedwars)) {
      state.warList = values[3].rankedwars;
      state.warAt = at;
    } else {
      // Fail closed. Cached data must not silently drive a new stack.
      state.warList = null;
      state.warAt = 0;
      if (!settled[3]?.error) {
        state.errors.push('Unexpected ranked wars API response');
      }
    }
    const fresh = snapshotFrom(values[0], values[1], values[2], at);
    // Log access is optional. A failed log request cannot erase the last
    // successful log history or prevent live energy/cooldown scheduling.
    const previousLogs = drugLogs;
    let freshLogs = null;
    try {
      const logFrom = at - 96 * HOUR;
      const path = '/user/log?log=2290,2291&from=' +
        Math.floor(logFrom / 1000) + '&limit=100&comment=LikidyWarStack';
      const response = await api(path);
      const parsed = parseDrugLogs(response, logFrom, Date.now());
      freshLogs = parsed;
      const merged = mergeDrugLogs(drugLogs, parsed);
      if (save(LOG_KEY, merged)) {
        drugLogs = merged;
        state.logError = parsed.capped
          ? 'Log response reached 100 entries; history may be incomplete.'
          : null;
      } else {
        storageError = true;
        state.logError = 'Log timestamps could not be saved.';
      }
    } catch (_) {
      state.logError = 'Precise log times temporarily unavailable; counter tracking remains active.';
    }
    if (fresh) {
      state.trackerStale = false;
 
      const regressed = !!observation &&
        (fresh.xanax < observation.xanax ||
         fresh.overdoses < observation.overdoses);
      if (regressed) {
        state.trackerStale = true;
        state.errors.push('Drug counters regressed; previous baseline preserved');
      } else {
        try {
          const war = chooseWar(at);
          // Change of war means a new lifecycle, not another dose in the
          // previous war. Do not reset on an API failure or unknown list.
          const warVerified = !!settings.manualWar ||
            Array.isArray(state.warList);
          if (tracker && warVerified && !sameWar(tracker, war)) {
            if (!discardTracker()) {
              throw new Error('Could not discard expired stack session');
            }
          }
          const inferenceScope = war && adjustmentScope({ warAt: war.at, settings, optimizationPreferences }, war);
          const recoveryScopeValid = adjustmentState.strategy?.recoveryTargetEnergy === undefined ||
            inferenceScope && adjustmentState.scope &&
            JSON.stringify(inferenceScope) === JSON.stringify(adjustmentState.scope) &&
            adjustmentState.strategy.recoveryTargetEnergy <= settings.targetEnergy;
          let priorPlan = recoveryScopeValid && state.observedPlan && observation &&
            state.observedPlan.at === observation.at &&
            state.observedPlan.warId === (war?.id ?? null)
            ? state.observedPlan.plan : null;
          const prior = validSnapshot(observation) ? observation : null;
          const confirmedFirstDose = prior && prior.energy === 0 &&
            fresh.xanax === prior.xanax + 1 &&
            fresh.overdoses === prior.overdoses &&
            fresh.energy - prior.energy >= 200 &&
            fresh.energy - prior.energy <= 300 &&
            fresh.cooldown > 0 && fresh.at - prior.at <= 10 * MINUTE;
          if (recoveryScopeValid && !priorPlan && !state.observedPlan && confirmedFirstDose && war) {
            // A reload can leave a recent stored observation but no in-memory
            // plan. Rebuild the displayed action before classifying use.
            try {
              priorPlan = inferencePlan(adjustmentLifecycle({ input: {
                now: prior.at, warAt: war.at, settings, snapshot: prior,
                stackState: 'pre', optimizationPreferences },
                war, state: adjustmentState }));
            } catch (_) { priorPlan = null; }
          }
          // A recovery projection cannot authorize a new action. However, a
          // completed selected training objective still establishes stacking
          // intent for an already observed zero-energy/counter-confirmed use,
          // even if its actual cooldown will miss the selected deadline.
          const selectedStackIntent = inferenceScope && adjustmentState.scope &&
            JSON.stringify(inferenceScope) === JSON.stringify(adjustmentState.scope) &&
            (adjustmentState.strategy?.recoveryTargetEnergy === undefined ||
              adjustmentState.strategy.recoveryTargetEnergy <= settings.targetEnergy) &&
            adjustmentState.strategy && (adjustmentState.strategy.recovering ||
              adjustmentState.strategy.recoveryTargetEnergy !== undefined ||
              !adjustmentState.strategy.uncertainTraining &&
              adjustmentState.strategy.trainingDone >= adjustmentState.strategy.trainingTarget);
          const stackDoseExpected = priorPlan?.warAt === war?.at &&
            priorPlan.next?.kind === 'stack' && priorPlan.next.at <= fresh.at ||
            selectedStackIntent;
          const intervalLogs = prior && freshLogs && !freshLogs.capped
            ? freshLogs.records.filter(r => r.at > prior.at && r.at <= fresh.at) : [];
          const priorIntervalLogs = prior && validLogCache(previousLogs)
            ? previousLogs.records.filter(r => r.at > prior.at && r.at <= fresh.at) : [];
          const loggedFirstDose = prior && fresh.at - prior.at <= 10 * MINUTE &&
            fresh.xanax === prior.xanax + 1 && fresh.overdoses === prior.overdoses &&
            fresh.energy > fresh.max && fresh.cooldown > 0 &&
            intervalLogs.length === 1 && intervalLogs[0].kind === 'use' &&
            priorIntervalLogs.every(r => r.id === intervalLogs[0].id &&
              r.kind === 'use' && r.at === intervalLogs[0].at) &&
            stackDoseExpected && priorPlan?.next?.kind !== 'regular' &&
            (!adjustmentState.strategy || selectedStackIntent);
          if (tracker?.status === 'armed' &&
              priorPlan?.warAt === war?.at &&
              priorPlan.next?.kind === 'regular' &&
              prior && fresh.xanax > prior.xanax &&
              !discardTracker()) {
            throw new Error('Could not disarm a training dose');
          }
          const next = tracker
            ? reconcile(tracker, fresh)
            : !stoppedForWar(state.stoppedWar, war) &&
              (confirmedFirstDose && stackDoseExpected || loggedFirstDose)
              ? inferStack(observation, fresh, war)
              : null;
          if (next) {
            if (save(TRACK_KEY, next)) tracker = next;
            else { storageError = true; state.trackerStale = true; }
          }
          // Keep a passive baseline even before the first stacking dose.
          if (save(OBS_KEY, fresh)) observation = fresh;
          else { storageError = true; state.trackerStale = true; }
        } catch (_) {
          state.trackerStale = true;
          state.errors.push('Tracker reconciliation failed');
        }
      }
    } else {
      state.trackerStale = true;
      if (!state.errors.length) state.errors.push('Incomplete user API fields');
    }
    // Reconcile strategy counters against the logs fetched for this snapshot.
    if (fresh) {
      state.snapshot = fresh;
      state.updatedAt = at;
    }
    state.busy = false;
    render();
    state.observedPlan = inferencePlan(state.planning) && state.snapshot
      ? { at: state.snapshot.at, warId: chooseWar(Date.now())?.id ?? null,
        plan: inferencePlan(state.planning) } : null;
  }
 
  const root = document.createElement('div');
  root.id = PANEL_ID;
  root.innerHTML = `
    <button id="lws-launch" aria-label="War Stack Planner" type="button">WS</button>
    <section id="lws-panel" hidden aria-label="War Stack Planner">
       <header><strong>Likidy's War Stack Planner</strong>
        <button type="button" id="lws-close" aria-label="Close">×</button></header>
      <nav><button type="button" id="lws-overview">Overview</button>
        <button type="button" id="lws-schedule">Schedule</button></nav>
      <div id="lws-scroll" tabindex="0" aria-label="Planner content and settings"><div id="lws-content"></div>
      <details id="lws-settings"><summary>Settings</summary>
        <form id="lws-form">
          <label>Energy target<input name="targetEnergy" type="number" min="1" max="1000" step="1"></label>
          <label>Readiness offset (hours)<input name="offsetHours" type="number" min="-168" max="168" step="0.5"></label>
          <small>0 = ready at war start. Negative values mean earlier readiness. Positive values mean later readiness.</small>
          <label class="lws-check"><input name="requireFinalCooldown" type="checkbox">Clear drug cooldown by readiness time</label>
          <label class="lws-check lws-group-start"><input name="sleepEnabled" type="checkbox">Respect sleep schedule</label>
          <div class="lws-sleep-row"><label>Bedtime<input name="sleepStart" type="time"></label>
            <label>Wake-up time<input name="sleepEnd" type="time"></label></div>
          <label class="lws-group-start">Manual war start (local)<input name="manualWar" type="datetime-local"></label>
          <small>Leave war start blank to use your faction's API.</small>
          <button type="submit">Save settings</button>
          <span id="lws-form-error" role="status"></span>
          <div id="lws-form-confirmation" hidden></div>
        </form>
        <details id="lws-optimization"><summary>Optimization settings</summary>
          <form id="lws-optimization-form">
            <small>Set how much flexibility the planner may suggest. Changes are optional.</small>
            <label class="lws-check lws-group-start"><input name="sleepSuggestionsEnabled" type="checkbox">Suggest sleep adjustments</label>
            <label>Maximum bedtime delay (minutes)<input name="maxLaterBedtimeMinutes" type="number" min="0" max="10080" step="1"></label>
            <label>Maximum earlier alarm (minutes)<input name="maxEarlierWakeMinutes" type="number" min="0" max="10080" step="1"></label>
            <label class="lws-check lws-group-start"><input name="readinessSuggestionsEnabled" type="checkbox">Suggest later readiness</label>
            <small>Maximum suggested delay beyond your normal readiness target.</small>
            <label>Maximum readiness delay (minutes)<input name="maxReadinessDelayMinutes" type="number" min="0" max="10080" step="1"></label>
            <button type="submit">Save optimization settings</button>
            <span id="lws-optimization-error" role="status"></span>
            <div id="lws-optimization-confirmation" hidden></div>
          </form>
        </details>
        <details id="lws-api-settings"><summary>API settings <span id="lws-key-summary"></span></summary>
          <div id="lws-api-controls">
            <label for="lws-api-key">Torn API key
              <input id="lws-api-key" type="password" autocomplete="off"
                     spellcheck="false" placeholder="16-character Torn API key">
            </label>
            <small id="lws-key-status"></small>
            <div class="lws-key-actions">
              <button type="button" id="lws-key-save">Save API key</button>
              <button type="button" id="lws-key-clear">Clear key and data</button>
            </div>
            <div id="lws-key-confirmation" hidden></div>
            <small>Saved privately in Tampermonkey. Requires access to your user bars,
            cooldowns, drug stats, faction ranked wars and user logs.</small>
          </div>
        </details>
      </details></div>
      <footer><button id="lws-refresh" type="button">Refresh API</button>
        <span id="lws-stamp"></span></footer>
    </section>`;
  const css = document.createElement('style');
  css.textContent = `
    #${PANEL_ID},#${PANEL_ID} *{box-sizing:border-box}
    #${PANEL_ID}{font:13px/1.4 Arial,sans-serif;color:#f3e8ff}
    #lws-launch{position:fixed;z-index:2147483000;width:32px;height:32px;border-radius:8px;border:2px solid #a855f7;background:#27143e;color:#f5eaff;box-shadow:0 2px 12px #000b;font-weight:800;font-size:12px;cursor:pointer;touch-action:none;user-select:none}
    #lws-launch.lws-risk{border-color:#f87171;color:#fecaca}
    #lws-launch.lws-due{border-color:#fbbf24;color:#fde68a}
    #lws-launch.lws-ready{border-color:#4ade80;color:#dcfce7}
    #lws-panel{position:fixed;z-index:2147483001;left:50%;top:50%;transform:translate(-50%,-50%);width:min(540px,calc(100vw - 24px));max-width:calc(100vw - 24px);height:min(760px,90dvh);display:flex;flex-direction:column;overflow:hidden;background:#160e23;border:1px solid #7e3cc1;border-radius:12px;box-shadow:0 7px 40px #000d;padding:16px}
    #lws-panel[hidden]{display:none}
    #lws-scroll{flex:1;min-height:0;min-width:0;padding-right:12px;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:none;-ms-overflow-style:none}
    #lws-scroll::-webkit-scrollbar{display:none}
    #lws-panel header,#lws-panel nav,#lws-panel footer{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
    #lws-panel header{font-size:16px;margin-bottom:12px}
    #lws-panel button{background:#392050;color:#f4eaff;border:1px solid #75518f;border-radius:6px;padding:8px;cursor:pointer}
    #lws-close{min-width:32px}
    #lws-panel nav{margin-bottom:12px}
    #lws-panel nav button{flex:1;min-width:0}
    #lws-panel nav button.current{background:#6733a1;border-color:#bb86fc}
    #lws-content{display:grid;gap:10px;min-width:0;width:100%}
    #lws-content>*{min-width:0;max-width:100%}
    .lws-priority{border:1px solid #9052ce;background:#261637;padding:12px;border-radius:8px;display:grid;gap:5px;min-width:0}
    .lws-zero-reminder{display:block;color:#d4b8f5;border-left:2px solid #9052ce;padding-left:8px}
    .lws-priority strong{font-size:16px;overflow-wrap:anywhere}
    .lws-muted,.lws-field span,#lws-stamp{color:#b8a7c9;font-size:11px}
    .lws-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-width:0}
    .lws-field{background:#241531;border:1px solid #382346;border-radius:8px;padding:9px;min-width:0;display:grid;gap:3px;overflow-wrap:anywhere}
    .lws-field strong{font-size:13px;overflow-wrap:anywhere}
    .lws-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;border-bottom:1px solid #332140;padding:5px 0;min-width:0}
    .lws-row span{color:#b8a7c9;font-size:12px;min-width:0}
    .lws-row strong{text-align:right;overflow-wrap:anywhere;min-width:0}
    .lws-warning{border:1px solid #c8714b;border-radius:7px;padding:9px;background:#35201f;color:#ffe1d0;overflow-wrap:anywhere}
    .lws-event{border-left:2px solid #9c5edd;padding:5px 2px 7px 10px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;min-width:0}
    .lws-event-main{display:grid;gap:2px;min-width:0;overflow-wrap:anywhere}
    .lws-event-main small{font-size:11px;color:#b8a7c9}
    .lws-event-when{text-align:right;white-space:nowrap;font-size:13px;font-weight:700;color:#c6aedc}
    .lws-event.sleep{border-left-color:#655573}
    .lws-event.near{border-left-color:#fbbf24}
    .lws-event.observed{border-left-color:#4ade80}
    .lws-event.overdose{border-left-color:#f87171;color:#fca5a5}
    .lws-event.overdose .lws-event-when{color:inherit}
    #lws-actions{display:flex;flex-wrap:wrap;gap:8px;min-width:0}
    #lws-actions button{flex:1 1 120px;min-width:0}
    #lws-actions .lws-resume{flex:0 0 auto}
    #lws-actions .danger{border-color:#b56c6c}
    #lws-settings{border-top:1px solid #39284a;padding-top:10px;margin-top:14px;min-width:0}
    #lws-settings summary{cursor:pointer;font-weight:700}
    #lws-form,#lws-form label,#lws-optimization-form,#lws-optimization-form label,#lws-api-controls label{display:grid;grid-template-columns:minmax(0,1fr);width:100%;min-width:0;max-width:100%;gap:8px}
    #lws-form,#lws-optimization-form{margin-top:10px}
    #lws-form label,#lws-optimization-form label,#lws-api-settings label{gap:3px;font-weight:600}
    #lws-form .lws-group-start,#lws-optimization-form .lws-group-start{margin-top:8px}
    #lws-form .lws-check,#lws-optimization-form .lws-check{display:flex;align-items:center;gap:8px}
    #lws-form .lws-check input,#lws-optimization-form .lws-check input{width:auto;flex:none}
    #lws-form .lws-sleep-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-width:0}
    #lws-form .lws-sleep-row[hidden]{display:none}
    #lws-form input,#lws-optimization-form input,#lws-api-key{display:block;width:100%;min-width:0;max-width:100%;margin:0;background:#21152e;color:#fff;border:1px solid #624275;border-radius:5px;padding:7px;font-size:13px;font-weight:400}
    #lws-form small,#lws-optimization-form small,#lws-api-settings small{color:#b5a8c7}
    #lws-api-settings{border-top:1px solid #39284a;padding-top:10px;margin-top:14px;min-width:0}
    #lws-optimization{border-top:1px solid #39284a;padding-top:10px;margin-top:14px}
    #lws-optimization summary{cursor:pointer;font-weight:700}
    #lws-optimization-error{color:#fda4af}
    .lws-suggestion{border:1px solid #65407f;border-radius:8px;padding:10px;display:grid;gap:6px}
    .lws-suggestion button{margin-right:6px}
    .lws-accepted{border:1px solid #65407f;border-radius:8px;padding:6px;display:flex;align-items:center;gap:5px;min-width:0}
    .lws-accepted span{flex:1;min-width:0;overflow-wrap:anywhere}
    .lws-accepted small{display:block;color:#b8a7c9}
    .lws-accepted button{flex:none;width:auto;padding:4px 7px;font-size:11px}
    .lws-day{margin:5px 0 0;color:#d3b6ed}
    #lws-api-settings summary{cursor:pointer;font-weight:700}
    #lws-key-summary{float:right;color:#b8a7c9;font-size:11px;font-weight:400}
    #lws-api-controls{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding-top:12px;min-width:0}
    #lws-api-settings:not([open]) #lws-api-controls{display:none}
    #lws-key-status{color:#b8a7c9}
    .lws-key-actions{display:flex;flex-wrap:wrap;gap:8px}
    .lws-key-actions button{flex:1 1 170px}
    #lws-form-error{color:#fda4af}
    #lws-panel footer{margin-top:12px;padding-top:9px;border-top:1px solid #39284a}
    @media(max-width:365px){#lws-panel{padding:9px}.lws-grid{gap:6px}.lws-field{padding:7px}}
    @media(max-width:350px){#lws-form .lws-sleep-row{grid-template-columns:minmax(0,1fr)}}
  `;
  document.head.appendChild(css);
  document.body.appendChild(root);
  const launcher = root.querySelector('#lws-launch');
  const panel = root.querySelector('#lws-panel');
  const content = root.querySelector('#lws-content');
  const form = root.querySelector('#lws-form');
  const stamp = root.querySelector('#lws-stamp');
  const keyInput = root.querySelector('#lws-api-key');
  const keyStatus = root.querySelector('#lws-key-status');
 
  function eventHtml(title, detail, when, className = '') {
    return `<div class="lws-event ${className}">
      <div class="lws-event-main"><strong>${esc(title)}</strong>${detail ? `<small>${esc(detail)}</small>` : ''}</div>
      <div class="lws-event-when">${esc(when)}</div></div>`;
  }

  function doseAvailableNow(now, plan) {
    return !!plan.window && now >= plan.window.available;
  }

  function armedNextAction(now, plan, energy, cooldownSec) {
    if (energy !== 0) return 'Energy no longer 0 E. Train down before Xanax #1';
    if (cooldownSec > 0) return `Wait for cooldown: ${duration(cooldownSec * 1000)}`;
    if (!doseAvailableNow(now, plan)) {
      return `Wait until awake at ${fmt(plan.window.available)} before Xanax #1`;
    }
    return 'Take Xanax #1, then refresh to reconcile';
  }
 
  function timelineEvents(plan, tracked, stackLogs, now = Date.now()) {
    const events = [];
    if (plan.kind === 'pre') {
      events.push({ at: plan.lastRegular, title: 'Last pre-stack Xanax',
        detail: '' });
    } else {
      const uses = stackLogs?.uses ?? [];
      const overdoses = stackLogs?.overdoses ?? [];
      uses.forEach((e, i) => events.push({
        at: e.at,
        title: `Xanax use logged #${i + 1}`,
        detail: 'Exact Torn log timestamp. Successful energy gain is assessed separately.',
        observed: true,
        precise: true
      }));
      overdoses.forEach(e => events.push({
        at: e.at,
        title: 'Overdose logged during stack window',
        detail: 'Verify effects and current energy; timestamp from Torn log.',
        near: true,
        precise: true
      }));
      if (tracked) {
        for (const e of tracked.events) {
          if (e.kind === 'energy') {
            events.push({ at: e.at, title: 'Energy changed',
              detail: e.note, observed: true });
          } else if (e.kind === 'use' && !uses.some(log =>
            log.at >= (e.since ?? 0) - MINUTE &&
            log.at <= e.at + MINUTE)) {
            events.push({ at: e.at, title: `${e.count} Xanax use(s) observed`,
              detail: `${e.note} Exact time not verified.`, observed: true });
          } else if (e.kind === 'inferred' && uses.length === 0) {
            events.push({ at: e.at, title: 'Stack recognized (inferred)',
              detail: e.note, observed: true });
          } else if (e.kind === 'od' && !overdoses.some(log =>
            log.at >= (e.since ?? 0) - MINUTE &&
            log.at <= e.at + MINUTE)) {
            events.push({ at: e.at, title: 'Overdose counter changed',
              detail: e.note, near: true });
          }
        }
      }
    }
    for (let i = 0; i < plan.doses.length; i++) {
      const doseTime = plan.doses[i];
      const close = nearSleep(doseTime, plan.sleep);
      const label = plan.kind === 'pre' && i === 0
        ? 'Train to 0 E · Xanax #1'
        : plan.kind === 'pre' ? `Xanax #${i + 1}`
        : i === 0 ? 'Next Xanax · take by'
        : `Remaining dose ${i + 1} · latest plan`;
      let detail;
      if (plan.kind === 'active' && i === 0) {
        detail = `Available from ${fmt(plan.window.available)}.` +
          (plan.sleep.start !== plan.sleep.end ? ' Take only while awake.' : '');
      } else if (plan.kind === 'active') {
        detail = 'Latest conservative estimate; recalculates after the next dose.';
      } else {
        detail = `${(i + 1) * 250} E projected`;
      }
      if (!plan.requireFinalCooldown && i === plan.doses.length - 1) {
        detail += ` · ${plan.projectedEnergy} E readiness projected if dose succeeds`;
      }
      if (close) detail += ` · ${close}m before sleep`;
      events.push({ at: doseTime, title: label, detail, near: !!close });
    }
 
    if (plan.requireFinalCooldown) {
      events.push({ at: plan.cooldownClear, title: 'Projected final cooldown clear',
        detail: plan.remaining
          ? `${plan.projectedEnergy} E projected if future doses succeed`
          : 'Based on the current drug cooldown reading.' });
    } else if (!plan.doses.length) {
      events.push({ at: plan.energyReady, title: 'Energy target reached',
        detail: 'Current energy observed; verify fresh bars.', observed: true });
    }
    if (plan.warAt === plan.deadline) {
      events.push({ at: plan.warAt, title: 'War start · Readiness deadline',
        detail: '' });
    } else {
      events.push({ at: plan.warAt, title: 'War start', detail: '' });
      events.push({ at: plan.deadline, title: 'Readiness deadline', detail: '' });
    }
    if (plan.requireFinalCooldown &&
        (plan.cooldownClear === plan.deadline || plan.cooldownClear === plan.warAt)) {
      const milestone = events.find(e => e.at === plan.cooldownClear &&
        (e.title.includes('Readiness deadline') || e.title === 'War start'));
      milestone.detail = plan.remaining
        ? 'Projected cooldown clearance if planned doses succeed.'
        : 'Cooldown clearance projected from the current API reading.';
      events.splice(events.findIndex(e => e.title === 'Projected final cooldown clear'), 1);
    }
    if (plan.sleep.start !== plan.sleep.end) {
      let anchor = Math.min(plan.doses[0] ?? plan.ready, plan.deadline, plan.warAt);
      if (plan.kind === 'pre') anchor = Math.min(anchor, plan.lastRegular);
      if (tracked) anchor = Math.min(anchor, now);
      const day = new Date(anchor);
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - 1);
      const endBound = Math.max(plan.deadline, plan.warAt);
      for (let i = 0; i < 12 && day.getTime() <= endBound; i++) {
        const start = localClock(day.getTime(), plan.sleep.start);
        const end = localClock(day.getTime(), plan.sleep.end,
          plan.sleep.end < plan.sleep.start ? 1 : 0);
        if (end >= anchor && start <= endBound) {
          events.push({ at: start, title: 'Sleep',
            detail: `${short(start)}–${short(end)}`, sleep: true });
        }
        day.setDate(day.getDate() + 1);
      }
    }
    events.sort((a, b) => a.at - b.at);
    return events;
  }

  function timeline(plan, tracked, stackLogs) {
    const events = timelineEvents(plan, tracked, stackLogs);
    return events.map(e => eventHtml(e.title, e.detail, e.precise ? shortPrecise(e.at) : short(e.at),
      e.sleep ? 'sleep' : e.near ? 'near' : e.observed ? 'observed' : '')).join('');
  }

  function currentPlannerInput(now, war, tracked) {
    const logs = validLogCache(drugLogs) ? drugLogs.records.filter(r =>
      r.at <= now) : [];
    return { now, warAt: war.at, settings, snapshot: state.snapshot,
      stackState: tracked && tracked.status !== 'armed' ? 'active' : 'pre',
      observedOverdoses: logs.filter(r => r.kind === 'od'),
      observedHistory: { status: validLogCache(drugLogs) ? 'partial' : 'unknown',
        doses: logs.filter(r => r.kind === 'use') }, optimizationPreferences };
  }

  function adjustmentUndoWar() {
    const war = adjustmentUndo?.kind === 'removal' &&
      adjustmentUndo.change.kind === 'readiness' ? adjustmentUndo.war : null;
    if (!war) return null;
    if (settings.manualWar) return war.id == null &&
      new Date(settings.manualWar).getTime() === war.at ? war : null;
    return Array.isArray(state.warList) && state.warList.some(item =>
      !completedWar(item) && Number(item.start) * 1000 === war.at &&
      String(item.id ?? item.war_id ?? '') === String(war.id ?? '')) ? war : null;
  }

  function runPlanner(action = null, readOnly = false) {
    const now = Date.now();
    const war = chooseWar(now);
    if (strategyUndo && (strategyUndo.apiKey !== apiKey || war &&
        JSON.stringify(adjustmentScope({ warAt: war.at, settings, optimizationPreferences }, war)) !== strategyUndo.scope))
      strategyUndo = null;
    if (adjustmentUndo && (adjustmentUndo.apiKey !== apiKey || war &&
        JSON.stringify(adjustmentScope({ warAt: war.at, settings, optimizationPreferences }, war)) !== adjustmentUndo.scope))
      adjustmentUndo = null;
    if (!readOnly && war && state.stoppedWar && !stoppedForWar(state.stoppedWar, war)) {
      if (remove(STOP_KEY)) state.stoppedWar = null;
      else storageError = true;
    }
    const tracked = sameWar(tracker, war) ? tracker : null;
    const stale = !state.snapshot || now - state.snapshot.at > FRESH_MS ||
      state.trackerStale;
    const undoWar = !war && adjustmentUndoWar();
    const warStatus = !undoWar && (settings.manualWar || Array.isArray(state.warList))
      ? 'confirmed_absent' : 'unavailable';
    if (strategyUndo && !war && warStatus === 'confirmed_absent') strategyUndo = null;
    if (adjustmentUndo && !war && warStatus === 'confirmed_absent') adjustmentUndo = null;
    if (readOnly) return { war, tracked, stale,
      result: !war && state.planning?.baseline ? null : state.planning };
    if (!war || stale) {
      if (action?.type === 'accept' || action?.type === 'dismiss' ||
          action?.type === 'undo') state.actionMessage =
        'Refresh API and verify the war before changing the plan.';
      if (!war) {
        let held = adjustmentLifecycle({ input: { now, warAt: NaN }, war: null,
          state: adjustmentState, warStatus,
          action: action?.type === 'resolve_review' ? action : null });
        if (JSON.stringify(held.state) !== JSON.stringify(adjustmentState)) {
          const saved = writeAdjustmentState(GM_setValue, held.state);
          if (saved.ok) adjustmentState = held.state;
          else {
            adjustmentStorageError = true;
            held = adjustmentLifecycle({ input: { now, warAt: NaN },
              war: null, state: adjustmentState });
          }
        }
        state.planning = held;
      } else state.planning = null;
      state.planningKey = null;
      return { war, tracked, stale, result: state.planning };
    }
    const input = currentPlannerInput(now, war, tracked);
    const key = JSON.stringify([Math.floor(now / MINUTE), state.snapshot.at,
      state.snapshot.energy, state.snapshot.cooldown,
      state.snapshot.xanax, state.snapshot.overdoses,
      war.at, war.id, settings, optimizationPreferences, adjustmentState,
      tracked?.status, drugLogs?.fetchedAt, state.trackerStale]);
    const cachedPlan = state.planning?.baseline;
    const cachedSchedule = cachedPlan?.recommended ??
      state.planning?.mixed?.recommended ??
      (cachedPlan?.classification === 'shorter_cooldown_only'
        ? cachedPlan.scenarios.midpoint.feasible
          ? cachedPlan.scenarios.midpoint : cachedPlan.scenarios.favourable
        : null);
    const cachedFirstDose = cachedSchedule
      ? Math.min(cachedSchedule.regular[0] ?? Infinity,
        cachedSchedule.stack[0] ?? Infinity) : Infinity;
    const overdue = Number.isFinite(cachedFirstDose) &&
      now > cachedFirstDose + Math.max(0,
        cachedSchedule.comparison.deadlineMargin);
    if (!action && key === state.planningKey && state.planning &&
        (!state.planningBoundary || now < state.planningBoundary) &&
        !overdue) {
      return { war, tracked, stale, result: state.planning };
    }
    const started = typeof performance !== 'undefined' ? performance.now() : 0;
    let result = adjustmentLifecycle({ input, war,
      state: adjustmentState, action });
    const changed = JSON.stringify(result.state) !== JSON.stringify(adjustmentState);
    if (changed) {
      const saved = writeAdjustmentState(GM_setValue, result.state);
      if (saved.ok) {
        adjustmentState = result.state;
        adjustmentStorageError = false;
      } else {
        adjustmentStorageError = true;
        state.actionMessage = 'Couldn\'t save your changes. Your previous plan is still active.';
        result = adjustmentLifecycle({ input, war, state: adjustmentState });
      }
    }
    if (action && !state.actionMessage) state.actionMessage = result.reasons?.length
      ? result.reasons.includes('incompatible_adjustment')
        ? 'The agreed combat time is outside the current limits. Restore the previous settings or discard it.'
        : 'This adjustment is no longer available. Check your updated plan.'
      : changed ? 'Plan updated.' : '';
    if (action && state.actionMessage === 'Plan updated.') state.successUntil = now + 5000;
    state.planningMs = typeof performance !== 'undefined'
      ? performance.now() - started : null;
    state.planning = result;
    if (action && inferencePlan(result)) state.observedPlan = {
      at: state.snapshot.at, warId: war.id ?? null,
      plan: inferencePlan(result) };
    else if (action && state.actionMessage === 'Plan updated.') state.observedPlan = null;
    state.planningKey = JSON.stringify([Math.floor(now / MINUTE),
      state.snapshot.at, state.snapshot.energy, state.snapshot.cooldown,
      state.snapshot.xanax, state.snapshot.overdoses,
      war.at, war.id, settings, optimizationPreferences,
      adjustmentState, tracked?.status, drugLogs?.fetchedAt,
      state.trackerStale]);
    const future = [result.baseline?.next?.at, result.mixed?.next?.at,
      result.baseline?.currentCooldownClear, result.baseline?.deadline,
      ...result.baseline?.sleepIntervals?.flatMap(i => [i.start, i.end]) ?? []]
      .filter(t => Number.isFinite(t) && t > now);
    state.planningBoundary = future.length ? Math.min(...future) : null;
    return { war, tracked, stale, result };
  }

  function adjustmentDescription(change, warAt) {
    if (change.kind === 'bedtime') return `Stay up until ${fmt(change.toAt)}.`;
    if (change.kind === 'wake') return `Take Xanax at ${fmt(change.toAt)} (alarm).`;
    return change.toAt > warAt
      ? `Start fighting at ${fmt(change.toAt)}.`
      : `Move readiness to ${fmt(change.toAt)}.`;
  }
  function adjustmentLabel(change, warAt) {
    if (change.kind === 'bedtime') return `later bedtime at ${fmt(change.toAt)}`;
    if (change.kind === 'wake') return `alarm at ${fmt(change.toAt)}`;
    return `${change.toAt > warAt ? 'combat time' : 'readiness time'} at ${fmt(change.toAt)}`;
  }
  function adjustmentViewId(change) {
    return `${change.kind}:${change.key ?? ''}:${change.toAt}`;
  }
  function acceptedRow(change, index, warAt, removable, use) {
    return `<div class="lws-accepted"><span>${esc(change.kind === 'wake' ? `${fmt(change.toAt)} alarm` : adjustmentDescription(change, warAt))}` +
      `${use === 'contingency' ? '<small>You may not need this alarm. Check the plan after your next Xanax and before bed.</small>' : ''}` +
      `${removable ? `<small>${change.kind === 'readiness'
        ? 'You can now be ready by your original target time. Select Remove to restore it.'
        : change.kind === 'wake'
          ? `You can sleep until ${esc(fmt(change.originalAt))} without affecting your current plan.`
          : 'You can return to your normal bedtime.'}</small>`
        : ''}</span>` +
      `<button type="button" data-act="undo" data-index="${index}">Remove</button>` +
      `<button type="button" data-act="hide-adjustment" data-index="${index}" aria-label="Hide adjustment" title="Hide adjustment">X</button></div>`;
  }

  function suggestionHtml(option, index, warAt) {
    const gain = option.differences.regularGain;
    const ready = option.plan.recommended.ready;
    const eightHourReady = option.fallback?.ready ??
      (option.assumption === 'seven' || option.assumption === 'mixed_first_stack'
        ? null : ready);
    const readinessLimit = warAt + settings.offsetHours * HOUR +
      optimizationPreferences.maxReadinessDelayMinutes * MINUTE;
    const alarms = option.changes.filter(c => c.kind === 'wake');
    const bedtime = option.changes.some(c => c.kind === 'bedtime');
    const sleep = alarms.length > 1 ? 'Multiple alarms'
      : alarms.length ? (localDay(alarms[0].toAt) === localDay(warAt)
        ? 'War-day alarm' : 'Earlier alarm') : 'Normal sleep';
    const benefitTitle = gain > 0 ? 'Extra training'
      : option.switching ? 'Same training'
        : option.differences.feasibleGain ? 'Complete your stack'
          : option.differences.combatGain ? 'Extra combat Xanax'
            : option.reasons.includes('cooldown_idle_reduced')
              ? 'Less waiting between Xanax' : 'Less time at energy cap';
    const tradeoff = `${benefitTitle} · ${ready > warAt ? 'Delayed readiness' : 'Ready by war start'} · ` +
      (bedtime ? alarms.length ? `${sleep} and later bedtime` : 'Later bedtime' : sleep);
    const benefit = option.switching && gain <= 0 ? 'Training Xanax: Unchanged' : gain > 0 ? `Fit ${gain === 1 ? 'one' : gain} extra training Xanax`
      : option.differences.feasibleGain ? 'Complete your stack'
        : option.differences.combatGain ? 'Fit another combat Xanax'
          : option.reasons.includes('cooldown_idle_reduced')
            ? 'Reduce waiting between Xanax doses'
            : 'Spend less time at the energy cap';
    const decisionAt = option.changes.filter(c => c.kind !== 'readiness')
      .map(c => c.kind === 'bedtime' ? c.originalAt :
        Math.min(c.toAt, localClock(c.toAt, parseClock(settings.sleepStart),
          parseClock(settings.sleepStart) > parseClock(settings.sleepEnd) ? -1 : 0)))
      .reduce((first, at) => Math.min(first, at), Infinity);
    return `<div class="lws-suggestion"><strong>${esc(tradeoff)}</strong><small>${gain > 0 ? `Training Xanax: +${gain}` : esc(benefit)}</small>` +
      `<small>Projected readiness: ${esc(fmt(ready))}.</small>` +
      (option.changes.length ? '<small><b>Required changes</b></small>' : '') +
      option.changes.map(c => `<div>${esc(adjustmentDescription(c, warAt))}</div>`).join('') +
      `<small><b>Reliability</b></small><small>${option.assumption === 'mixed_first_stack'
        ? 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.'
        : option.assumption === 'seven'
          ? 'Assumes 7-hour cooldowns.'
          : 'Fits with 8-hour cooldowns.'}</small>` +
      (Number.isFinite(eightHourReady) && (option.assumption === 'seven' ||
          option.assumption === 'mixed_first_stack' || eightHourReady > readinessLimit)
        ? `<small>${esc(fallbackReadiness(eightHourReady, option.plan.deadline, readinessLimit))}</small>` : '') +
      (Number.isFinite(decisionAt)
        ? `<small>${decisionAt <= Date.now() ? 'Decide now' : 'Decide by ' + esc(fmt(decisionAt))}. Check your drug cooldown first.</small>`
        : '') +
      `<div><button type="button" data-act="accept" data-index="${index}">` +
      `Select strategy</button>` +
      `<button type="button" data-act="dismiss" data-index="${index}">Dismiss</button></div></div>`;
  }

  function overdoseRecoveryHtml(option, index, warAt) {
    const { plan } = option;
    const schedule = plan.recommended;
    const fallback = plan.fallback;
    const limit = warAt + settings.offsetHours * HOUR +
      optimizationPreferences.maxReadinessDelayMinutes * MINUTE;
    const projection = path => `With ${path.futureCooldownHours}-hour cooldowns: ` +
      `${path.projectedEnergy} E at ${fmt(path.energyReady)}, cooldown clear at ${fmt(path.cooldownClear)}.`;
    const fallbackProjection = path => fallbackReadiness(path.ready, plan.deadline, limit) +
      ` ${path.projectedEnergy} E ${path.energyReady === path.ready ? 'at readiness' : 'at ' + fmt(path.energyReady)},` +
      ` cooldown clear ${path.cooldownClear === path.ready ? 'at readiness' : 'at ' + fmt(path.cooldownClear)}.`;
    return '<div class="lws-suggestion"><strong>Full-stack recovery</strong>' +
      '<small>Complete your stack by skipping remaining training Xanax and starting when the plan allows.</small>' +
      `<small>Projected readiness: ${esc(fmt(schedule.ready))}.</small>` +
      (option.changes.length ? '<small><b>Required changes</b></small>' : '') +
      option.changes.map(c => `<div>${esc(adjustmentDescription(c, warAt))}</div>`).join('') +
      '<small><b>Reliability</b></small>' +
      (plan.conditional || fallback.ready <= limit ? `<small>${esc(projection(schedule))}</small>` : '') +
      (plan.conditional || fallback.ready > limit ? `<small>${esc(fallbackProjection(fallback))}</small>` : '') +
      `<div><button type="button" data-act="accept" data-index="${index}">Select recovery strategy</button></div></div>`;
  }

  function stackRecoveryHtml(option, index, warAt) {
    const scenario = option.reliability === 8 ? option.scenarios.conservative
      : option.reliability === 7 ? option.scenarios.midpoint : option.scenarios.favourable;
    const title = option.remainingStackDoses === 0 ? 'Keep your current stack'
      : option.targetEnergy === settings.targetEnergy ? 'Full-stack recovery' : 'Reduced-stack recovery';
    const fallback = option.scenarios.conservative;
    const limit = warAt + settings.offsetHours * HOUR +
      optimizationPreferences.maxReadinessDelayMinutes * MINUTE;
    return `<div class="lws-suggestion"><strong>${esc(title)}</strong>` +
      `<small>Target: ${option.targetEnergy} E; projected energy: ${scenario.projectedEnergy} E.</small>` +
      `<small>Remaining Xanax: ${option.remainingStackDoses}.</small>` +
      (option.remainingStackDoses === 0 && scenario.ready <= Date.now()
        ? '<small>Ready now.</small>' : `<small>Projected readiness: ${esc(fmt(scenario.ready))}.</small>`) +
      (option.remainingStackDoses === 0
        ? `<small>${scenario.cooldownClear <= Date.now() ? 'Drug cooldown is clear.'
          : `Drug cooldown clears at ${esc(fmt(scenario.cooldownClear))}.`}</small>`
        : `<small><b>Reliability</b></small><small>${option.reliability === 8
          ? 'Fits with 8-hour cooldowns.' : `Assumes ${option.reliability}-hour cooldowns.`}</small>`) +
      (option.reliability < 8 ? `<small>${esc(fallbackReadiness(fallback.ready, fallback.ready + fallback.comparison.deadlineMargin, limit))}</small>` : '') +
      `<div><button type="button" data-act="accept" data-index="${index}">Select recovery strategy</button></div></div>`;
  }

  let alternativesOpen = false;
  let otherSuggestionsOpen = false;
  function selectedStrategyHtml(label) {
    return '<div class="lws-accepted"><span>' + esc(label) + '</span>' +
      (strategyUndo ? '<button type="button" data-act="strategy-undo">Undo selection</button>' +
        '<button type="button" data-act="strategy-undo-dismiss" aria-label="Dismiss">X</button>' : '') + '</div>';
  }
  function adjustmentUndoHtml() {
    return `<div class="lws-accepted"><span>${esc(adjustmentUndo.description)}` +
      (adjustmentUndo.message ? `<small role="status">${esc(adjustmentUndo.message)}</small>` : '') +
      `</span><button type="button" data-act="adjustment-restore">Undo ${adjustmentUndo.kind === 'removal' ? 'removal' : 'dismissal'}</button>` +
      '<button type="button" data-act="adjustment-undo-dismiss" aria-label="Dismiss undo" title="Dismiss undo">X</button></div>';
  }
  function confirmationContext() {
    const war = chooseWar(Date.now());
    return JSON.stringify([apiKey, war, settings, optimizationPreferences,
      adjustmentState, tracker, state.snapshot, state.warList, state.stoppedWar]);
  }
  function confirmationHtml(action) {
    return pendingConfirmation?.action === action
      ? `<div class="lws-suggestion" role="status"><span>${esc(pendingConfirmation.message)}</span>` +
        `<div><button type="button" data-act="confirm-pending">${esc(pendingConfirmation.label)}</button>` +
        '<button type="button" data-act="cancel-pending">Cancel</button></div></div>' : '';
  }
  function requestConfirmation(action, message, label, candidate = null) {
    pendingConfirmation = { action, message, label, context: confirmationContext(),
      apiKey, scope: JSON.stringify(chooseWar(Date.now())), candidate,
      planMinute: Math.floor(Date.now() / MINUTE), planTrackerStale: state.trackerStale };
    state.actionMessage = '';
    render(true);
  }
  function renderAdaptive(readOnly = false) {
    const now = Date.now();
    const other = content.querySelector('details[data-other]');
    if (other) otherSuggestionsOpen = other.open;
    const alternatives = content.querySelector('details[data-alternatives]');
    if (alternatives) alternativesOpen = alternatives.open;
    const acceptedOpen = content.querySelector('details[data-accepted]')?.open ?? false;
    const historyOpen = content.querySelector('details[data-history]')?.open ?? false;
    const { war, tracked, stale, result } = runPlanner(null, readOnly);
    if (pendingConfirmation && (pendingConfirmation.apiKey !== apiKey ||
        pendingConfirmation.scope !== JSON.stringify(war) ||
        ['save-settings', 'save-optimization', 'replace-key', 'clear-key'].includes(pendingConfirmation.action) &&
          (state.busy || pendingConfirmation.context !== confirmationContext() ||
            ['save-settings', 'save-optimization'].includes(pendingConfirmation.action) &&
              (pendingConfirmation.planMinute !== Math.floor(now / MINUTE) ||
                pendingConfirmation.planTrackerStale !== state.trackerStale)))) pendingConfirmation = null;
    const s = state.snapshot;
    const cd = remainingCooldown(now);
    launcher.classList.remove('lws-risk', 'lws-due', 'lws-ready');
    let html = '';
    if (!validApiKey(apiKey)) html += caution('Enter your Torn API key in Settings.');
    if (storageError || adjustmentStorageError) html += caution(
      'Your planner data could not be loaded or saved. Check your Tampermonkey storage.');
    if (stale) html += caution('Your API data is outdated or incomplete. Refresh before following the plan.');
    if (state.errors.length) html += caution('API request error: ' + state.errors.join('; '));
    if (state.logError) html += `<p class="lws-muted">${esc(state.logError)}</p>`;
    if (state.actionMessage === 'Plan updated.' && now >= (state.successUntil ?? 0)) state.actionMessage = '';
    if (state.actionMessage) html += `<p role="status">${esc(state.actionMessage)}</p>`;
    if (!war) html += caution(result?.review?.reason === 'war_removed'
      ? 'The previously planned war is no longer in the current war list. Review your agreed combat time.'
      : 'No war is currently verified. Your saved adjustments are retained while the API is unavailable.');
    if (!war && result?.review?.reason === 'war_unavailable' &&
        adjustmentState.accepted.some(c => c.kind === 'readiness')) html +=
      '<p class="lws-muted">Your agreed combat time is saved. Refresh to verify the war before using this plan.</p>';
    if (result?.review && result.review.reason !== 'war_unavailable') {
      html += caution(`Review the agreed combat time${result.review.combatAt
        ? ` at ${fmt(result.review.combatAt)}` : ''} before changing this plan.`);
      html += '<div id="lws-actions">';
      if (war && result.review.reason !== 'war_changed') html +=
        '<button type="button" data-act="review-keep">Keep combat time</button>';
      html += '<button type="button" data-act="review-discard">Discard old adjustments</button></div>';
      html += confirmationHtml('review-discard');
    }
    if (war) html += `<div class="lws-grid">${field('War starts', fmt(war.at))}` +
      field('War countdown', now >= war.at ? 'War underway' : duration(war.at - now)) +
      (result?.baseline?.deadline !== undefined && result.baseline.deadline !== war.at
        ? field('Ready for war by', fmt(result.baseline.deadline)) : '') + '</div>';
    if (s && cd !== null) html += `<div class="lws-grid">` +
      field('Energy', `${s.energy} / ${result?.effectiveTargetEnergy ?? settings.targetEnergy} E`) +
      field('Drug cooldown', duration(cd * 1000)) + '</div>';
    const observedLogs = validLogCache(drugLogs)
      ? drugLogs.records.filter(r => r.at <= now &&
        r.at >= now - 96 * HOUR) : [];
    const view = result?.baseline && s
      ? adaptivePresentation(result, s, tracked, now, stale, observedLogs,
        war.at + settings.offsetHours * HOUR +
          optimizationPreferences.maxReadinessDelayMinutes * MINUTE)
      : null;
    if (!view && tab === 'overview' && strategyUndo)
      html += selectedStrategyHtml('Selected strategy');
    if (!view && tab === 'overview' && adjustmentUndo) html += adjustmentUndoHtml();
    if (!readOnly && war && result?.accepted) {
      const scope = JSON.stringify([war.id ?? null, war.at]);
      if (adjustmentView.scope && adjustmentView.scope !== scope) {
        const next = { v: 1, scope, hidden: [], surfaced: [] };
        if (save(ADJUSTMENT_VIEW_KEY, next)) adjustmentView = next;
        else storageError = true;
      }
      adjustmentView.scope = scope;
      const validIds = new Set(result.accepted.map(adjustmentViewId));
      const attention = new Set([
        ...(result.removable ?? []).map(adjustmentViewId),
        ...(result.observations ?? []).filter(o =>
          o.status === 'opportunity_passed_unconfirmed')
          .map(o => adjustmentViewId(o.change))
      ]);
      const newlySurfaced = adjustmentView.hidden.filter(id =>
        attention.has(id) && !adjustmentView.surfaced.includes(id));
      const hidden = adjustmentView.hidden.filter(id =>
        validIds.has(id) && !newlySurfaced.includes(id));
      const surfaced = [...new Set([...adjustmentView.surfaced,
        ...newlySurfaced])].filter(id => validIds.has(id));
      if (hidden.length !== adjustmentView.hidden.length ||
          surfaced.length !== adjustmentView.surfaced.length) {
        const next = { v: 1, scope: adjustmentView.scope, hidden, surfaced };
        if (save(ADJUSTMENT_VIEW_KEY, next)) adjustmentView = next;
        else storageError = true;
      }
    }
    if (view) {
      const stopped = stoppedForWar(state.stoppedWar, war);
      if (stopped) {
        view.stage = 'NORMAL TRAINING';
        view.action = 'Stack tracking stopped. Train normally.';
        view.schedule = null;
        view.warnings = [];
        view.supporting = [];
        view.events = view.events.filter(e => !e.projected && !e.sleep);
      }
      if (tracked && !observedLogs.some(r => r.kind === 'use' && r.at >= tracked.startedAt)) {
        for (const event of tracked.events) if (event.kind === 'use' ||
            event.kind === 'od' || event.kind === 'inferred') {
          view.events.push({ at: event.at, observed: true,
            title: event.kind === 'od' ? 'Overdose observed' :
              event.kind === 'inferred' ? 'Stack recognized from bars' :
                'Xanax use observed',
            detail: 'Exact dose time is unverified.' });
        }
        view.events.sort((a, b) => a.at - b.at);
      }
      if (!tracked && s.energy > s.max) view.warnings.push(
        'Your energy is above its normal maximum. Already stacking? Select Adopt existing stack.');
      if (!stopped && !stale && result.currentReadiness?.status === 'ready_now')
        launcher.classList.add('lws-ready');
      else if (!stopped && (stale ||
          result.baseline.classification !== 'feasible_8h' ||
          tracked?.status === 'disrupted'))
        launcher.classList.add('lws-risk');
      else if (!stopped && (result.baseline.next?.at <= now + MINUTE ||
          view.warnings.some(w => w.startsWith('Take the next planned Xanax'))))
        launcher.classList.add('lws-due');
      if (tab === 'overview') {
        html += `<div class="lws-priority"><span class="lws-muted">${esc(view.stage)} · NEXT ACTION</span>` +
          `<strong>${esc(view.action)}</strong></div>`;
        if (result.baseline.stackState === 'pre' && view.schedule?.stackStart != null && view.schedule.stackStart >= now &&
            !view.action.includes('Start stacking at '))
          html += field('Start stacking', fmt(view.schedule.stackStart));
        if (view.schedule?.stackStart >= now && result.baseline.stackState === 'pre' &&
            !view.action.includes('Train to 0 E') &&
            !view.warnings.some(w => w.includes('Train to 0 E')))
          html += '<small class="lws-zero-reminder">Train to 0 E before your first stacking Xanax.</small>';
        if (view.schedule && view.schedule.energyReady >= now)
          html += field('Energy target ready', fmt(view.schedule.energyReady));
        if (view.schedule && settings.requireFinalCooldown &&
            view.schedule.cooldownClear >= now)
          html += field('Projected drug cooldown clear', fmt(view.schedule.cooldownClear));
        for (const warning of view.warnings) html += warning.startsWith('Assumes ')
          ? `<div class="lws-warning">${warning.split(/(?<=\.)\s+/).map(esc).join('<br>')}</div>`
          : caution(warning);
        for (const note of view.supporting ?? []) html += `<small class="lws-muted">${esc(note)}</small>`;
        if (!stopped && result.overdoseRecovery) html +=
          '<!-- recovery-card -->';
        if (result.strategy?.uncertainTraining && !result.strategy.recovering &&
            result.strategy.recoveryTargetEnergy === undefined) html += caution(result.strategy.overdose
          ? 'Were the earlier successful Xanax doses for training?'
          : 'Were your recent Xanax doses for training or stacking?') +
          '<button type="button" data-act="confirm-training">Confirm training Xanax</button>';
        let selectedStrategy = '';
        if (result.strategy?.recoveryTargetEnergy !== undefined) selectedStrategy =
          `Selected strategy: ${result.strategy.recoveryTargetEnergy < settings.targetEnergy ? 'Reduced-stack' : 'Full-stack'} recovery. Training ended.`;
        else if (result.strategy?.recovering) selectedStrategy = 'Selected strategy: Full-stack recovery. Training ended.';
        else if (result.strategy && !(result.baseline.stackState === 'pre' &&
            result.strategy.overdose && result.baseline.strategyFeasible === false))
          selectedStrategy = (result.baseline.strategyFeasible === false
            ? 'Possible recovery plan (not selected): ' : 'Selected strategy: ') +
            (view.schedule?.firstStackCooldownHours ? 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise'
              : view.schedule?.futureCooldownHours < 8 ? `Assumes ${view.schedule.futureCooldownHours}-hour cooldowns` : 'Fits with 8-hour cooldowns') +
            (result.baseline.stackState === 'active' || result.strategy.firstStackConsumed
              ? `. Training doses used: ${result.strategy.trainingDone} / ${result.strategy.trainingTarget}; training ended.`
              : '. Training doses remaining: ' + Math.max(0, result.strategy.trainingTarget - result.strategy.trainingDone));
        if (selectedStrategy || strategyUndo) html += selectedStrategyHtml(selectedStrategy || 'Selected strategy');
        if (view.opportunity && !stopped) html +=
          `<div class="lws-suggestion"><strong>${view.opportunity.committed
            ? 'Training Xanax available now' : 'An extra training Xanax may fit'}</strong>` +
          `<small>${view.opportunity.shared ? 'The current training dose already fits. A further dose may become possible after observing its actual cooldown. ' : ''}${view.opportunity.committed
            ? view.opportunity.firstStackHours
              ? `Taking it now means your first stacking cooldown must clear within seven hours to be ready by ${fmt(view.opportunity.deadline)}. Later cooldowns are estimated at eight hours.`
              : `Taking it now means your stack needs ${view.opportunity.hours}-hour future cooldowns to be ready by ${fmt(view.opportunity.deadline)}.`
            : view.opportunity.firstStackHours
              ? `Fits with a seven-hour first stacking cooldown and eight hours after later doses. Check actual cooldown before the training Xanax at ${fmt(view.opportunity.at)}.`
              : `Fits with ${view.opportunity.hours}-hour future cooldowns. Check the actual cooldown before taking it at ${fmt(view.opportunity.at)}.`}</small></div>`;
        if (tracked?.uncertain && !observedLogs.some(r => r.kind === 'use'))
          html += caution('Earlier Xanax times could not be confirmed. Your plan uses your current energy and drug cooldown.');
        if (adjustmentUndo?.kind === 'removal') html += adjustmentUndoHtml();
        if (!stopped && result.accepted?.length) {
          const visible = [];
          const hidden = [];
          for (const [index, change] of result.accepted.entries()) {
            const removable = result.removable?.some(c =>
              c.kind === change.kind && c.key === change.key);
            (adjustmentView.hidden.includes(adjustmentViewId(change))
              ? hidden : visible).push(acceptedRow(change, index, war.at, removable,
                result.adjustmentUse?.find(item => item.change === change)?.status));
          }
          html += (visible.length ? '<strong>Accepted adjustments</strong>' : '') + visible.join('');
          if (hidden.length) html += `<details data-accepted${acceptedOpen ? ' open' : ''}>` +
            `<summary>${visible.length ? 'Hidden adjustments' : 'Accepted adjustments'} (${hidden.length})</summary>` +
            hidden.join('') + '</details>';
        }
        const safeSuggestions = [result.suggestions.primary,
          ...result.suggestions.others].filter(Boolean);
        const mixedSuggestions = [result.mixedSuggestions?.primary,
          ...(result.mixedSuggestions?.others ?? [])].filter(Boolean)
          .filter(option => !safeSuggestions.some(safe =>
            JSON.stringify(safe.changes) === JSON.stringify(option.changes) &&
            safe.plan.recommended?.regular.length >=
              option.plan.recommended?.regular.length));
        state.shownSuggestions = stopped ? [] : [
          ...safeSuggestions, ...mixedSuggestions].sort((a, b) => {
          const left = a.plan.recommended;
          const right = b.plan.recommended;
          return Number(right?.feasible) - Number(left?.feasible) ||
            Number(right?.combatOpportunity) - Number(left?.combatOpportunity) ||
            (right?.regular.length ?? 0) - (left?.regular.length ?? 0) ||
            JSON.stringify(a.changes).localeCompare(JSON.stringify(b.changes));
        }).slice(0, 4);
        const dismissal = adjustmentUndo?.kind === 'dismissal' ? adjustmentUndo : null;
        if (state.shownSuggestions.length || dismissal) {
          if (result.strategy) {
            html += `<details data-alternatives${alternativesOpen ? ' open' : ''}><summary>Alternative strategies (${state.shownSuggestions.length})</summary>` +
              state.shownSuggestions.map((o, i) => suggestionHtml(o, i, war.at)).join('') +
              (dismissal ? adjustmentUndoHtml() : '') + '</details>';
          } else {
          const sharedGain = state.shownSuggestions.length && state.shownSuggestions.every(o => o.differences.regularGain === state.shownSuggestions[0].differences.regularGain)
            ? state.shownSuggestions[0].differences.regularGain : 0;
          if (sharedGain > 0) html += `<strong>Fit ${sharedGain === 1 ? 'one' : sharedGain} extra training Xanax</strong>`;
          html += (state.shownSuggestions.length === 1
            ? '<strong>Recommended adjustment</strong>' : '<strong>Adjustment options</strong>') +
            (state.shownSuggestions.length ? suggestionHtml(state.shownSuggestions[0], 0, war.at) : '') +
            (dismissal && dismissal.section !== 'other' ? adjustmentUndoHtml() : '');
          if (state.shownSuggestions.length > 1 || dismissal?.section === 'other') html +=
            `<details data-other${otherSuggestionsOpen ? ' open' : ''}><summary>Other adjustment options</summary>` +
            state.shownSuggestions.slice(1).map((o, i) =>
              suggestionHtml(o, i + 1, war.at)).join('') +
            (dismissal?.section === 'other' ? adjustmentUndoHtml() : '') + '</details>';
          }
        }
        if (!stopped && result.overdoseRecovery) {
          html = html.replace('<!-- recovery-card -->',
            overdoseRecoveryHtml(result.overdoseRecovery, state.shownSuggestions.length, war.at));
          state.shownSuggestions.push(result.overdoseRecovery);
        }
        if (!stopped) for (const option of result.recoveryCandidates ?? []) {
          html += stackRecoveryHtml(option, state.shownSuggestions.length, war.at);
          state.shownSuggestions.push(option);
        }
        if (tracked && pendingConfirmation?.action === 'end') html += confirmationHtml('end');
        else {
          html += '<div id="lws-actions">';
          if (tracked) html += '<button type="button" class="lws-resume" data-act="end">Resume normal training</button>';
          else if (!stale && now < war.at && s.energy === 0 && cd === 0 &&
              (result.baseline.next?.kind === 'stack' &&
                result.baseline.next.at <= now ||
                !result.baseline.recommended &&
                result.mixed?.next?.kind === 'stack' &&
                result.mixed.next.at <= now))
            html += '<button type="button" data-act="start">Start stack tracking (0 E)</button>';
          else if (!stale && now < war.at && s.energy > s.max)
            html += '<button type="button" data-act="adopt">Adopt existing stack (unverified)</button>';
          html += '</div>';
          html += confirmationHtml('start') + confirmationHtml('adopt');
        }
      } else {
        html += '<strong>Upcoming schedule</strong>';
        if (!stopped && result.overdoseRecovery) html +=
          '<small class="lws-muted">Select a recovery strategy in Overview to restore your schedule.</small>';
        if (view.schedule) html += `<small class="lws-muted">Future Xanax times assume ` +
          (view.schedule.firstStackCooldownHours
            ? 'seven hours after the first stacking dose and eight hours after other doses.'
            : `${view.schedule.futureCooldownHours}-hour cooldowns.`) +
          ' Actual readings update the plan.</small>';
        const upcoming = view.events.filter(e => !e.observed && e.at >= now);
        let day = null;
        for (const e of upcoming) {
          if (localDay(e.at) !== day) {
            day = localDay(e.at);
            html += `<strong class="lws-day">${esc(dayHeading(e.at))}</strong>`;
          }
          html += eventHtml(e.title, e.detail ?? '', clockTime(e.at),
            e.sleep ? 'sleep' : '');
        }
        const history = view.events.filter(e => e.observed);
        if (history.length) html += `<details data-history${historyOpen ? ' open' : ''}>` +
          `<summary>Xanax history (${history.length})</summary>` +
          history.map(e => eventHtml(e.title, e.detail ?? '',
            e.at % MINUTE ? precise(e.at) : fmt(e.at), e.overdose ? 'observed overdose' : 'observed')).join('') +
          '</details>';
      }
    }
    content.innerHTML = html;
    for (const key of ['overview', 'schedule']) root.querySelector('#lws-' + key)
      .classList.toggle('current', tab === key);
    stamp.textContent = 'v0.4.1 · ' + (state.busy ? 'Updating…' :
      state.updatedAt ? `Read ${short(state.updatedAt)}` : 'Not refreshed');
  }
 
  function render(readOnly = false) {
    renderAdaptive(readOnly);
    syncSettingsConfirmations();
  }

  content.addEventListener('click', event => {
    const button = event.target.closest?.('button[data-act]');
    let action = button?.dataset.act;
    const index = Number(button?.dataset.index);
    let confirmed = false;
    if (action === 'cancel-pending') {
      pendingConfirmation = null;
      state.actionMessage = '';
      render(true);
      return;
    }
    if (action === 'confirm-pending') {
      if (!pendingConfirmation) return;
      const pending = pendingConfirmation;
      pendingConfirmation = null;
      if (pending.context !== confirmationContext() ||
          state.snapshot && Date.now() - state.snapshot.at > FRESH_MS || state.trackerStale) {
        state.actionMessage = 'Your plan or API data changed. Review it and try again.';
        render();
        return;
      }
      action = pending.action;
      confirmed = true;
    } else if (action) { pendingConfirmation = null; syncSettingsConfirmations(); }
    if (action === 'adjustment-undo-dismiss' && adjustmentUndo) {
      adjustmentUndo = null;
      button.closest?.('.lws-accepted')?.remove();
      return;
    }
    if (action === 'adjustment-restore' && adjustmentUndo) {
      const now = Date.now();
      const war = chooseWar(now) ?? adjustmentUndoWar();
      const tracked = sameWar(tracker, war) ? tracker : null;
      const input = war && state.snapshot && currentPlannerInput(now, war, tracked);
      if (!input || state.trackerStale || now - state.snapshot.at > FRESH_MS ||
          adjustmentUndo.apiKey !== apiKey || JSON.stringify(adjustmentScope(input, war)) !== adjustmentUndo.scope) {
        adjustmentUndo.message = 'Refresh and verify your war before restoring this change.';
      } else {
        const candidate = { ...adjustmentState,
          accepted: adjustmentState.accepted.map(c => ({ ...c })),
          dismissed: adjustmentState.dismissed.map(d => ({ ...d })) };
        const change = adjustmentUndo.change;
        const conflict = adjustmentUndo.kind === 'removal' && (change.toAt <= now || candidate.accepted.some(c =>
          c.kind === change.kind && c.key === change.key));
        const dismissed = adjustmentUndo.kind === 'dismissal' && candidate.dismissed.some(d =>
          d.signature === adjustmentUndo.signature && d.at === adjustmentUndo.dismissedAt);
        if (adjustmentUndo.kind === 'removal' && !conflict) candidate.accepted.splice(
          Math.min(adjustmentUndo.index, candidate.accepted.length), 0, { ...change });
        if (dismissed) candidate.dismissed = candidate.dismissed.filter(d => d.signature !== adjustmentUndo.signature);
        const restored = !conflict && (adjustmentUndo.kind === 'removal' || dismissed)
          ? adjustmentLifecycle({ input, war, state: candidate, action: { type: 'restore_adjustment' } }) : null;
        if (!restored || restored.review || restored.reasons.length || !restored.baseline ||
            restored.events.some(e => e.kind === 'expired' || e.kind === 'invalidated') ||
            JSON.stringify(restored.state.accepted) !== JSON.stringify(candidate.accepted) ||
            JSON.stringify(restored.state.dismissed) !== JSON.stringify(candidate.dismissed)) {
          adjustmentUndo.message = 'This change has expired or no longer fits your current plan.';
        } else if (!writeAdjustmentState(GM_setValue, restored.state).ok) {
          adjustmentStorageError = true;
          adjustmentUndo.message = 'Could not restore this change. Try again.';
        } else {
          adjustmentState = restored.state;
          adjustmentStorageError = false;
          adjustmentUndo = null;
          strategyUndo = null;
          state.planningKey = null;
          state.observedPlan = inferencePlan(restored) ? { at: state.snapshot.at,
            warId: war.id ?? null, plan: inferencePlan(restored) } : null;
          state.actionMessage = '';
        }
      }
      render();
      return;
    }
    if (action === 'strategy-undo-dismiss') {
      strategyUndo = null;
      state.actionMessage = '';
      render();
      return;
    }
    if (action === 'strategy-undo' && strategyUndo) {
      state.actionMessage = '';
      const now = Date.now();
      const war = chooseWar(now);
      const tracked = sameWar(tracker, war) ? tracker : null;
      const input = war && state.snapshot && currentPlannerInput(now, war, tracked);
      if (!input || state.trackerStale || now - state.snapshot.at > FRESH_MS ||
          strategyUndo.apiKey !== apiKey || JSON.stringify(adjustmentScope(input, war)) !== strategyUndo.scope) {
        state.actionMessage = 'Refresh and verify your war before restoring the previous strategy.';
      } else {
        const prior = strategyUndo.prior;
        const previous = prior.strategy;
        const current = adjustmentState.strategy;
        const selected = strategyUndo.selected;
        const selectedStrategy = selected.strategy;
        const trainingGain = current && selectedStrategy
          ? current.trainingDone - selectedStrategy.trainingDone : 0;
        const uncertainGain = current && selectedStrategy
          ? (current.unclassifiedUses ?? 0) - (selectedStrategy.unclassifiedUses ?? 0) : 0;
        const trainingDone = (previous?.trainingDone ?? 0) + trainingGain;
        const unclassifiedUses = (previous?.unclassifiedUses ?? 0) + uncertainGain;
        const uses = state.snapshot.xanax - strategyUndo.snapshot.xanax;
        const overdoses = state.snapshot.overdoses - strategyUndo.snapshot.overdoses;
        const stackingObserved = current?.firstStackConsumed || input.stackState === 'active';
        // Never reinterpret doses using the old plan's expected action.
        const unsafe = previous && (!current || !selectedStrategy ||
          trainingGain < 0 || uncertainGain < 0 || uses < 0 || overdoses < 0 ||
          trainingDone + unclassifiedUses > previous.trainingTarget ||
          (overdoses > 0 && !current.overdose && !stackingObserved) ||
          (!stackingObserved && uses > trainingGain + uncertainGain + overdoses));
        const firstSelectionProgress = !previous && current && selectedStrategy && (
          current.trainingDone !== selectedStrategy.trainingDone ||
          (current.unclassifiedUses ?? 0) !== (selectedStrategy.unclassifiedUses ?? 0) ||
          !!current.uncertainTraining !== !!selectedStrategy.uncertainTraining ||
          current.firstStackConsumed !== selectedStrategy.firstStackConsumed ||
          JSON.stringify(current.overdose ?? null) !== JSON.stringify(selectedStrategy.overdose ?? null));
        if (unsafe || firstSelectionProgress) {
          state.actionMessage = 'Your Xanax history changed. The previous strategy cannot be safely restored.';
        } else if (JSON.stringify(adjustmentState.accepted) !== JSON.stringify(selected.accepted)) {
          state.actionMessage = 'Your adjustments changed. The previous strategy cannot be safely restored.';
        } else {
          const candidate = { ...prior, scope: adjustmentScope(input, war),
            dismissed: adjustmentState.dismissed.map(d => ({ ...d })) };
          if (previous) {
            candidate.strategy = { ...previous, trainingDone,
              ...(unclassifiedUses ? { unclassifiedUses } : {}),
              ...(previous.uncertainTraining || current?.uncertainTraining || unclassifiedUses
                ? { uncertainTraining: true } : {}),
              ...(current?.overdose ? { overdose: current.overdose } : {}),
              firstStackConsumed: !!(previous.firstStackConsumed || current?.firstStackConsumed || input.stackState === 'active') };
            delete candidate.strategy.observation;
            delete candidate.strategy.pendingEarlyDose;
          }
          const restored = adjustmentLifecycle({ input, war, state: candidate });
          if (restored.review || restored.reasons.length || !restored.baseline ||
              restored.events.some(e => e.kind === 'expired' || e.kind === 'invalidated') ||
              JSON.stringify(restored.state.accepted) !== JSON.stringify(prior.accepted)) {
            state.actionMessage = 'The previous strategy no longer fits the current plan and cannot be restored.';
          } else {
            const saved = writeAdjustmentState(GM_setValue, restored.state);
            if (!saved.ok) {
              adjustmentStorageError = true;
              state.actionMessage = 'Could not restore the previous strategy. Try again.';
            } else {
              adjustmentState = restored.state;
              adjustmentStorageError = false;
              state.planningKey = null;
              state.observedPlan = inferencePlan(restored) ? { at: state.snapshot.at,
                warId: war.id ?? null, plan: inferencePlan(restored) } : null;
              strategyUndo = null;
              state.actionMessage = 'Previous strategy restored.';
            }
          }
        }
      }
      render();
      return;
    }
    if (action === 'hide-adjustment') {
      const change = state.planning?.accepted?.[index];
      if (change) {
        const hidden = [...new Set([...adjustmentView.hidden,
          adjustmentViewId(change)])].slice(-32);
        const next = { v: 1, scope: adjustmentView.scope, hidden,
          surfaced: adjustmentView.surfaced };
        if (save(ADJUSTMENT_VIEW_KEY, next)) adjustmentView = next;
        else storageError = true;
        render();
      }
      return;
    }
    if (['accept', 'dismiss', 'undo', 'confirm-training', 'review-keep', 'review-discard'].includes(action)) {
      state.actionMessage = '';
      if (action === 'accept' || action === 'dismiss') {
        const suggestion = state.shownSuggestions?.[index];
        if (suggestion) {
          const prior = action === 'accept' ? JSON.parse(JSON.stringify(adjustmentState)) : null;
          const beforeSnapshot = state.snapshot && { ...state.snapshot };
          const outcome = runPlanner({ type: action, suggestion });
          const dismissed = outcome.result?.events.find(e => e.kind === 'dismissed');
          if (action === 'dismiss' && state.actionMessage === 'Plan updated.' && dismissed) {
            const record = adjustmentState.dismissed.find(d => d.signature === dismissed.signature);
            adjustmentUndo = { kind: 'dismissal', signature: dismissed.signature, dismissedAt: record.at,
              section: state.planning?.strategy ? 'alternatives' : index > 0 ? 'other' : 'primary',
              description: `Dismissed suggestion: ${suggestion.assumption === 'mixed_first_stack'
                ? '7-hour first stacking cooldown' : suggestion.assumption === 'seven'
                  ? '7-hour cooldowns' : '8-hour cooldowns'}` +
                (suggestion.changes.length ? `; ${suggestion.changes.map(c => adjustmentLabel(c, outcome.war.at)).join(', ')}` : ''),
              message: '', apiKey,
              scope: JSON.stringify(adjustmentScope(currentPlannerInput(Date.now(), outcome.war, outcome.tracked), outcome.war)) };
            strategyUndo = null;
            state.actionMessage = '';
          }
          if (action === 'accept' && state.actionMessage === 'Plan updated.' &&
              outcome.result?.events.some(e => e.kind === 'accepted')) {
            adjustmentUndo = null;
            strategyUndo = { prior, selected: JSON.parse(JSON.stringify(adjustmentState)), snapshot: beforeSnapshot, apiKey,
              scope: JSON.stringify(adjustmentScope(currentPlannerInput(Date.now(), outcome.war, outcome.tracked), outcome.war)) };
            state.actionMessage = '';
          }
        }
      } else if (action === 'undo') {
        const change = state.planning?.accepted?.[index];
        if (change) {
          const outcome = runPlanner({ type: 'undo', kind: change.kind, key: change.key });
          const removed = outcome.result?.events.find(e => e.kind === 'undone');
          if (state.actionMessage === 'Plan updated.' && removed) {
            adjustmentUndo = { kind: 'removal', change: removed.change, index,
              description: `Removed ${adjustmentLabel(removed.change, outcome.war.at)}.`, message: '',
              war: outcome.war, apiKey, scope: JSON.stringify(adjustmentScope(currentPlannerInput(Date.now(), outcome.war, outcome.tracked), outcome.war)) };
            strategyUndo = null;
            state.actionMessage = '';
          }
        }
      } else if (action === 'confirm-training') {
        runPlanner({ type: 'confirm_training' });
        if (state.actionMessage === 'Plan updated.') { adjustmentUndo = null; strategyUndo = null; }
      } else if (action === 'review-keep') {
        runPlanner({ type: 'resolve_review', decision: 'keep' });
        if (state.actionMessage === 'Plan updated.') { adjustmentUndo = null; strategyUndo = null; }
      } else if (!confirmed) {
        requestConfirmation('review-discard', 'Discard your saved combat time and adjustments? Your Xanax history will be kept.', 'Discard adjustments');
        return;
      } else if (state.planning?.review && state.planning.review.reason !== 'war_unavailable') {
        runPlanner({ type: 'resolve_review', decision: 'discard' });
        if (state.actionMessage === 'Plan updated.') { adjustmentUndo = null; strategyUndo = null; }
      } else {
        state.actionMessage = 'Your plan changed. Review it before discarding adjustments.';
      }
      render();
      return;
    }
    if (action === 'end') {
      if (!confirmed) {
        requestConfirmation('end', 'Tracking will end for this war. Your Xanax history will be kept.', 'Resume normal training');
        return;
      }
      const war = chooseWar(Date.now());
      if (!war || !sameWar(tracker, war)) {
        state.actionMessage = 'Tracking has changed. Refresh and review your plan.';
        render();
        return;
      }
      const marker = war ? { warAt: war.at, warId: war.id } : null;
      if (marker && save(STOP_KEY, marker)) {
        if (discardTracker()) { state.stoppedWar = marker; adjustmentUndo = null; }
        else if (!remove(STOP_KEY)) storageError = true;
      } else {
        storageError = true;
        state.actionMessage = 'Tracking could not be updated. Try again.';
      }
      render();
      return;
    }
    if (action !== 'start' && action !== 'adopt') return;
    state.actionMessage = '';
    const now = Date.now();
    const war = chooseWar(now);
    const s = state.snapshot;
    if (!war || war.at <= now || !s ||
        now - s.at > 90000 || state.trackerStale) {
      state.actionMessage = 'Refresh the API and verify a future war before starting tracking.';
      render();
      return;
    }
    if (action === 'start' && (s.energy !== 0 || s.cooldown !== 0)) {
      state.actionMessage = 'Reach 0 E and clear your drug cooldown before starting your stack.';
      render();
      return;
    }
    if (action === 'start') {
      const tracked = sameWar(tracker, war) ? tracker : null;
      const result = adjustmentLifecycle({ input: currentPlannerInput(now, war, tracked),
        war, state: adjustmentState });
      const safe = result?.baseline?.strategyFeasible !== false &&
        result?.baseline?.next?.kind === 'stack' &&
        result.baseline.next.at <= now;
      const mixed = !result?.baseline?.recommended &&
        result?.mixed?.next?.kind === 'stack' &&
        result.mixed.next.at <= now;
      if (!safe && !mixed) {
        state.actionMessage = 'It\'s not time to start stacking yet. Check your next action.';
        render();
        return;
      }
      if (mixed && !confirmed) {
        requestConfirmation('start', 'Starting now depends on a seven-hour first stacking cooldown. Later cooldowns are estimated at eight hours.', 'Start tracking');
        return;
      }
      if (confirmed && !mixed) {
        state.actionMessage = 'Your plan changed. Review it before starting tracking.';
        render();
        return;
      }
    }
    if (action === 'adopt' && s.energy <= s.max) {
      state.actionMessage = 'Existing stack is not established from the energy bar.';
      render();
      return;
    }
    if (action === 'adopt' && !confirmed) {
      requestConfirmation('adopt', 'Continue stacking from your current energy? Earlier Xanax times and starting energy could not be confirmed.', 'Adopt existing stack');
      return;
    }
    try {
      const next = beginTracker(s, war, action === 'adopt');
      if (save(TRACK_KEY, next)) {
        if (!state.stoppedWar || remove(STOP_KEY)) {
          tracker = next;
          state.stoppedWar = null;
          adjustmentUndo = null;
        } else {
          if (!remove(TRACK_KEY)) storageError = true;
          storageError = true;
          state.actionMessage = 'Tracking could not be saved. Try again.';
        }
      } else { storageError = true; state.actionMessage = 'Tracking could not be saved. Try again.'; }
    } catch (error) {
      state.actionMessage = error.message;
    }
    render();
  });
 
  function fillForm() {
    for (const key of Object.keys(defaults)) {
      const input = form.elements.namedItem(key);
      if (input.type === 'checkbox') input.checked = settings[key];
      else input.value = String(settings[key]);
    }
    updateSleepInputs();
    const optimizationForm = root.querySelector('#lws-optimization-form');
    for (const key of Object.keys(optimizationDefaults)) {
      const input = optimizationForm.elements.namedItem(key);
      if (input.type === 'checkbox') input.checked = optimizationPreferences[key];
      else input.value = String(optimizationPreferences[key]);
    }
  }
  function updateSleepInputs() {
    const enabled = form.elements.namedItem('sleepEnabled').checked;
    root.querySelector('.lws-sleep-row').hidden = !enabled;
  }
  form.elements.namedItem('sleepEnabled').addEventListener('change', updateSleepInputs);
  function settingsCandidate() {
    return {
      targetEnergy: Number(form.elements.namedItem('targetEnergy').value),
      offsetHours: Number(form.elements.namedItem('offsetHours').value),
      sleepEnabled: form.elements.namedItem('sleepEnabled').checked,
      requireFinalCooldown: form.elements.namedItem('requireFinalCooldown').checked,
      sleepStart: form.elements.namedItem('sleepStart').value,
      sleepEnd: form.elements.namedItem('sleepEnd').value,
      manualWar: form.elements.namedItem('manualWar').value
    };
  }
  function saveSettings(confirmed = false) {
    const candidate = settingsCandidate();
    if (!validSettings(candidate)) {
      root.querySelector('#lws-form-error').textContent = 'Check your settings and try again.';
      return;
    }
    const combat = adjustmentState.accepted.find(c => c.kind === 'readiness');
    if (!confirmed && combat && JSON.stringify(candidate) !== JSON.stringify(settings)) {
      if (state.busy) {
        root.querySelector('#lws-form-error').textContent = 'API refresh in progress. Try again when complete.';
        return;
      }
      let consequence = 'The original readiness deadline may no longer fit.';
      const now = Date.now();
      const war = chooseWar(now);
      if (war && state.snapshot && !state.trackerStale &&
          now - state.snapshot.at <= FRESH_MS) {
        try {
          const prior = currentPlannerInput(now, war,
            sameWar(tracker, war) ? tracker : null);
          const nextWarAt = candidate.manualWar
            ? new Date(candidate.manualWar).getTime() : war.at;
          const preview = reliabilityPlan({ ...prior, settings: candidate,
            warAt: nextWarAt, effectiveConstraints: {} });
          consequence = preview.classification === 'feasible_8h'
            ? 'The new original deadline has an eight-hour plan.'
            : 'The new original deadline has no eight-hour plan.';
        } catch (_) {}
      }
      requestConfirmation('save-settings', `Agreed combat time: ${fmt(combat.toAt)}. ${consequence} ` +
        'Saving pauses the agreed plan until you review it.', 'Save settings', candidate);
      return;
    }
    if (!save(SETTINGS_KEY, candidate)) {
      root.querySelector('#lws-form-error').textContent = 'Settings could not be saved';
      return;
    }
    if (JSON.stringify(candidate) !== JSON.stringify(settings)) { adjustmentUndo = null; strategyUndo = null; }
    settings = candidate;
    state.observedPlan = null;
    root.querySelector('#lws-form-error').textContent = '';
    root.querySelector('#lws-settings').open = false;
    render();
  }
  form.addEventListener('submit', event => { event.preventDefault(); saveSettings(); });

  const optimizationForm = root.querySelector('#lws-optimization-form');
  function optimizationCandidate() {
    return {
      sleepSuggestionsEnabled: optimizationForm.elements.namedItem(
        'sleepSuggestionsEnabled').checked,
      maxLaterBedtimeMinutes: Number(optimizationForm.elements.namedItem(
        'maxLaterBedtimeMinutes').value),
      maxEarlierWakeMinutes: Number(optimizationForm.elements.namedItem(
        'maxEarlierWakeMinutes').value),
      readinessSuggestionsEnabled: optimizationForm.elements.namedItem(
        'readinessSuggestionsEnabled').checked,
      maxReadinessDelayMinutes: Number(optimizationForm.elements.namedItem(
        'maxReadinessDelayMinutes').value)
    };
  }
  function saveOptimization(confirmed = false) {
    const candidate = optimizationCandidate();
    const error = root.querySelector('#lws-optimization-error');
    if (!validOptimizationPreferences(candidate)) {
      error.textContent = 'Enter whole minutes within the allowed range.';
      return;
    }
    const combat = adjustmentState.accepted.find(c => c.kind === 'readiness');
    if (!confirmed && combat && JSON.stringify(candidate) !== JSON.stringify(optimizationPreferences)) {
      if (state.busy) {
        error.textContent = 'API refresh in progress. Try again when complete.';
        return;
      }
      requestConfirmation('save-optimization', `Agreed combat time: ${fmt(combat.toAt)}. ` +
        'These limits may make it unavailable. Saving pauses the agreed plan until you review it.',
        'Save optimization settings', candidate);
      return;
    }
    if (!save(OPTIMIZATION_KEY, candidate)) {
      error.textContent = 'Optimization settings could not be saved.';
      return;
    }
    if (JSON.stringify(candidate) !== JSON.stringify(optimizationPreferences)) { adjustmentUndo = null; strategyUndo = null; }
    optimizationPreferences = candidate;
    state.observedPlan = null;
    error.textContent = '';
    render();
  }
  optimizationForm.addEventListener('submit', event => { event.preventDefault(); saveOptimization(); });
 
  function updateKeyStatus() {
    root.querySelector('#lws-key-summary').textContent = validApiKey(apiKey)
      ? 'Key saved' : 'Key required';
    root.querySelector('#lws-api-settings').open = !validApiKey(apiKey);
    if (!validApiKey(apiKey)) root.querySelector('#lws-settings').open = true;
    keyStatus.textContent = validApiKey(apiKey)
      ? 'API key saved in Tampermonkey. Enter a new one to replace it.'
      : 'No API key configured.';
    keyInput.value = '';
  }
 
  function clearAccountData() {
    const keys = [TRACK_KEY, OBS_KEY, LOG_KEY, ADJUSTMENT_KEY,
      STOP_KEY, ADJUSTMENT_VIEW_KEY];
    if (!keys.every(remove)) {
      storageError = true;
      return false;
    }
    tracker = null;
    observation = null;
    drugLogs = null;
    adjustmentState = emptyAdjustmentState();
    pendingConfirmation = null;
    adjustmentUndo = null;
    strategyUndo = null;
    adjustmentView = { v: 1, hidden: [], surfaced: [] };
    state.stoppedWar = null;
    state.snapshot = null;
    state.observedPlan = null;
    state.updatedAt = 0;
    state.warList = null;
    state.warAt = 0;
    state.errors = [];
    state.logError = null;
    state.trackerStale = false;
    return true;
  }
 
  function saveApiKey(confirmed = false) {
    const candidate = keyInput.value.trim();
    if (!validApiKey(candidate)) {
      keyStatus.textContent = 'API key must be 16 letters or numbers.';
      return;
    }
    if (state.busy) {
      keyStatus.textContent = 'API refresh in progress. Try again when complete.';
      return;
    }
    if (!confirmed && apiKey && apiKey !== candidate) {
      requestConfirmation('replace-key', 'Replacing your API key clears locally saved stack data, plans, adjustments and Xanax history.', 'Replace API key', candidate);
      return;
    }
    try {
      if (apiKey !== candidate && !clearAccountData()) {
        keyStatus.textContent = 'Could not clear saved planner data. Key unchanged.';
        return;
      }
      GM_setValue(API_KEY_KEY, candidate);
      apiKey = candidate;
      updateKeyStatus();
      refresh();
    } catch (_) {
      keyStatus.textContent = 'Could not save API key in Tampermonkey.';
    }
  }
  root.querySelector('#lws-key-save').addEventListener('click', () => saveApiKey());
 
  function clearApiKey(confirmed = false) {
    if (state.busy) {
      keyStatus.textContent = 'API refresh in progress. Try again when complete.';
      return;
    }
    if (!confirmed) {
      requestConfirmation('clear-key', 'Remove your API key and clear locally saved stack data, plans, adjustments and Xanax history?', 'Clear key and data');
      return;
    }
    if (!clearAccountData()) {
      keyStatus.textContent = 'Could not clear tracking data. Key retained.';
      return;
    }
    try {
      GM_deleteValue(API_KEY_KEY);
      apiKey = '';
      updateKeyStatus();
      render();
    } catch (_) {
      keyStatus.textContent = 'Could not clear the API key.';
    }
  }
  root.querySelector('#lws-key-clear').addEventListener('click', () => clearApiKey());

  function syncSettingsConfirmations() {
    for (const [selector, html] of [
      ['#lws-form-confirmation', confirmationHtml('save-settings')],
      ['#lws-optimization-confirmation', confirmationHtml('save-optimization')],
      ['#lws-key-confirmation', confirmationHtml('replace-key') + confirmationHtml('clear-key')]
    ]) {
      const container = root.querySelector(selector);
      container.innerHTML = html;
      container.hidden = !html;
    }
  }
  function invalidateEditedConfirmation(action, candidate) {
    if (pendingConfirmation?.action === action &&
        JSON.stringify(pendingConfirmation.candidate) !== JSON.stringify(candidate)) {
      pendingConfirmation = null;
      syncSettingsConfirmations();
    }
  }
  for (const event of ['input', 'change']) {
    form.addEventListener(event, () => invalidateEditedConfirmation('save-settings', settingsCandidate()));
    optimizationForm.addEventListener(event, () => invalidateEditedConfirmation('save-optimization', optimizationCandidate()));
    keyInput.addEventListener(event, () => invalidateEditedConfirmation('replace-key', keyInput.value.trim()));
  }
  for (const selector of ['#lws-form-confirmation', '#lws-optimization-confirmation', '#lws-key-confirmation']) {
    root.querySelector(selector).addEventListener('click', event => {
      const action = event.target.closest?.('button[data-act]')?.dataset.act;
      if (action === 'cancel-pending') {
        pendingConfirmation = null;
        render(true);
        return;
      }
      if (action !== 'confirm-pending' || !pendingConfirmation) return;
      const pending = pendingConfirmation;
      pendingConfirmation = null;
      const sectionError = pending.action === 'save-settings' ? root.querySelector('#lws-form-error')
        : pending.action === 'save-optimization' ? root.querySelector('#lws-optimization-error') : keyStatus;
      const candidate = pending.action === 'save-settings' ? settingsCandidate()
        : pending.action === 'save-optimization' ? optimizationCandidate()
          : pending.action === 'replace-key' ? keyInput.value.trim() : null;
      const settingsAction = ['save-settings', 'save-optimization'].includes(pending.action);
      if (state.busy || pending.context !== confirmationContext() ||
          JSON.stringify(candidate) !== JSON.stringify(pending.candidate) ||
          settingsAction && (Math.floor(Date.now() / MINUTE) !== pending.planMinute ||
            state.trackerStale !== pending.planTrackerStale) ||
          pending.action === 'replace-key' && !validApiKey(candidate)) {
        sectionError.textContent = state.busy ? 'API refresh in progress. Try again when complete.'
          : 'Your input or plan changed. Review it and try again.';
        render(true);
        return;
      }
      syncSettingsConfirmations();
      if (pending.action === 'save-settings') saveSettings(true);
      else if (pending.action === 'save-optimization') saveOptimization(true);
      else if (pending.action === 'replace-key') saveApiKey(true);
      else if (pending.action === 'clear-key') clearApiKey(true);
    });
  }
 
  function setPosition(x, y, persist = false) {
    const left = Math.min(Math.max(8, innerWidth - 40), Math.max(8, x));
    const top = Math.min(Math.max(8, innerHeight - 40), Math.max(8, y));
    launcher.style.left = left + 'px';
    launcher.style.top = top + 'px';
    if (persist) {
      position = { x: left / innerWidth, y: top / innerHeight };
      save(POSITION_KEY, position);
    }
  }
  function restorePosition() {
    setPosition(position.x * innerWidth, position.y * innerHeight);
  }
  let gesture = null;
  launcher.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY,
      left: launcher.offsetLeft, top: launcher.offsetTop, moved: false };
    launcher.setPointerCapture?.(event.pointerId);
  });
  launcher.addEventListener('pointermove', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (Math.hypot(dx, dy) > 7) gesture.moved = true;
    if (gesture.moved) setPosition(gesture.left + dx, gesture.top + dy);
  });
  launcher.addEventListener('pointerup', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const moved = gesture.moved;
    gesture = null;
    if (moved) setPosition(launcher.offsetLeft, launcher.offsetTop, true);
    else {
      isOpen = !isOpen;
      panel.hidden = !isOpen;
      const cancelled = !isOpen && !!pendingConfirmation;
      if (!isOpen) pendingConfirmation = null;
      if (isOpen && Date.now() - state.updatedAt > 90000) refresh();
      else render(cancelled);
    }
  });
  launcher.addEventListener('pointercancel', () => { gesture = null; });
  window.addEventListener('resize', restorePosition);
  restorePosition();
  root.querySelector('#lws-close').addEventListener('click', () => {
    isOpen = false;
    panel.hidden = true;
    pendingConfirmation = null;
    syncSettingsConfirmations();
  });
  for (const name of ['overview', 'schedule']) {
    root.querySelector('#lws-' + name).addEventListener('click', () => {
      const cancelled = tab !== name && !!pendingConfirmation;
      if (tab !== name) { root.querySelector('#lws-scroll').scrollTop = 0; pendingConfirmation = null; }
      tab = name;
      render(cancelled);
    });
  }
  root.querySelector('#lws-refresh').addEventListener('click', refresh);
  fillForm();
  updateKeyStatus();
  render();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - state.updatedAt > 90000) refresh();
  });
  setInterval(() => {
    if (document.hidden) return;
    if (Date.now() - state.updatedAt > 90000) refresh();
    else if (isOpen) render();
  }, 30000);
  refresh();
})();
