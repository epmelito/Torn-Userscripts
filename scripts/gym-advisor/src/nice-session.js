'use strict';

const { createPlanner, DEFAULTS } = require('./nice-orchestration');
const { createPlanningBudget } = require('./nice-long-term');
const { permitsTraining } = require('./nice-protection');
const { inspectAccount } = require('./nice-targets');
const { project } = require('./nice-solver');
const { recordPlannerDecision } = require('./diagnostics');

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
function nativeGymIds(button) {
  const ids = new Set();
  for (const icon of button.querySelectorAll('[class*="gym-"]')) for (const token of (icon.className?.toString() || '').split(/\s+/)) {
    const match = token.match(/^gym-(\d+)(?:___[\w-]+)?$/);
    if (match) ids.add(Number(match[1]));
  }
  return ids;
}
function resolveNativeGym(root, catalogue, text, fallback = null) {
  const name = text.match(/\bWelcome to\s+([^!\n]{2,60})!/i)?.[1]?.trim().toLowerCase();
  const named = catalogue.get(name) || fallback;
  const buttons = [...(root?.querySelectorAll?.('button[class*="gymButton___"]') ?? [])];
  const active = buttons.filter(button => [...button.classList].some(token => /^active___[\w-]+$/.test(token)));
  if (!active.length) return buttons.length ? null : named || null;
  if (active.length !== 1) return null;
  const modifiers = [...active[0].classList].filter(token => /^[a-zA-Z][\w-]*___[\w-]+$/.test(token) &&
    !/^(?:gymButton___|tt-|tga-)/i.test(token));
  const ids = nativeGymIds(active[0]);
  if (modifiers.length !== 1 || ids.size !== 1) return null;
  const id = [...ids][0], gym = [...catalogue.values()].find(item => item.id === id);
  return gym && (!named || named.id === id) ? gym : null;
}
function readNativeGym({ document, location, catalogue, disabledByAdvisor, account, warStacking }) {
  if (document.visibilityState !== 'visible' || !document.hasFocus() ||
      !(location.pathname === '/gym.php' ||
      ['/loader.php', '/loader2.php'].includes(location.pathname) && new URLSearchParams(location.search).get('sid') === 'gym'))
    return null;
  const root = document.querySelector('#gymroot');
  if (!root || !accountId(account) || warStacking) return null;
  const text = root.innerText || '';
  const entry = resolveNativeGym(root, catalogue, text);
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
  const stats = {}, success = {}, restrictions = {};
  for (const stat of STATS) {
    const tile = root.querySelector(`li[class*="${stat}___"]`);
    const value = nativeDigits(tile?.querySelector('[class*="propertyValue"], .stat-value')?.textContent);
    if (value === null) return null;
    const train = [...tile.querySelectorAll('button, input[type=button], [role=button], a')]
      .find(control => /^train$/i.test((control.textContent || control.value || '').trim()));
    if (!train) return null;
    const protectedStat = tile.classList.contains('tt-gym-locked') &&
      tile.querySelector('.tt-stat-checkbox')?.checked === true;
    restrictions[stat] = { tornTools: tile.classList.contains('tt-gym-locked'),
      checked: tile.querySelector('.tt-stat-checkbox')?.checked === true,
      native: [...tile.classList].some(name => /^locked___/.test(name)) };
    success[stat] = [...tile.classList].some(name => /^success__/.test(name));
    stats[stat] = { kind: 'native', value, protected: protectedStat };
  }
  const gyms = new Map([[entry.id, { ...entry, available: true }]]);
  const observed = new Map();
  for (const button of root.querySelectorAll?.('button[class*="gymButton___"]') ?? []) {
    const ids = nativeGymIds(button);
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
  return { account, view: root, route: location.href, stats, success, restrictions, happiness, energy, energyMax,
    naturalHappinessMax: naturalHappinessMax !== null && naturalHappinessMax <= 99999 ? naturalHappinessMax : null,
    gyms: [...gyms.values()].sort((a, b) => a.id - b.id), activeGym: entry.id };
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

function createNiceSession({ read, readKey, request, parsePerks, plan, diagnostics, readAcquisition, now = Date.now, isActive = () => true }) {
  let cacheKind, correlation, lastTrainingCorrelation, lastResult, lastInput;
  const recording = () => diagnostics?.isEnabled();
  const emit = (type, data, id = correlation) => diagnostics.record(type, data, id);
  const planner = createPlanner({ onDiagnostic: kind => { if (recording()) cacheKind = kind; } });
  const runPlanner = plan || planner.plan;
  let enabled = false, suspended = false, current, currentKey, previousPlan, precision, perks, verifiedAccount, permissions, gymData, intent, pending;
  let lastGymRequestStamp = 0, lastLogRequestStamp = 0, account;
  const trainingBarriers = new Map(), suspendedIntents = new Map();
  function reset() {
    if (recording()) emit('lifecycle', { status: 'reset' });
    pending?.abort();
    pending = undefined;
    current = currentKey = previousPlan = precision = perks = verifiedAccount = permissions = gymData = lastResult = lastInput = undefined;
    planner.reset();
  }
  function suspend() {
    if (!suspended && recording()) emit('lifecycle', { status: 'suspended' });
    suspended = true;
    pending?.abort();
    pending = undefined;
  }
  function resume() { if (suspended && recording()) emit('lifecycle', { status: 'resumed' }); suspended = false; }
  function observe() {
    if (!enabled) return null;
    if (suspended || !isActive()) { suspend(); return null; }
    const snapshot = read();
    const key = readKey();
    if (!snapshot) {
      reset();
      return null;
    }
    if (account !== undefined && account !== snapshot.account) {
      if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'identity' });
      if (intent) suspendedIntents.set(account, intent);
      intent = suspendedIntents.get(snapshot.account);
      suspendedIntents.delete(snapshot.account);
      reset();
      if (intent && recording() && intent.correlation === undefined) {
        correlation = diagnostics.nextCorrelationId();
        recordExistingIntent();
      }
    }
    account = snapshot.account;
    const identityChanged = current && (current.account !== snapshot.account || current.view !== snapshot.view ||
      current.route !== snapshot.route || currentKey !== key);
    if (identityChanged) { if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'identity' }); reset(); }
    const membership = JSON.stringify(snapshot.gyms.map(gym => gym.id).sort((a, b) => a - b));
    if (current && membership !== current.membership) { if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'membership' }); gymData = undefined; }
    const signature = JSON.stringify([snapshot.stats, snapshot.success, snapshot.restrictions, snapshot.happiness, snapshot.naturalHappinessMax,
      snapshot.energy, snapshot.energyMax, snapshot.gyms, snapshot.activeGym]);
    if (signature !== current?.signature) {
      if (current && recording()) emit('lifecycle', { status: 'invalidated', reason: 'snapshot' });
      pending?.abort();
      pending = undefined;
      if (!current || JSON.stringify([snapshot.stats, snapshot.success, snapshot.happiness, snapshot.naturalHappinessMax,
        snapshot.energyMax, snapshot.gyms, snapshot.activeGym]) !== JSON.stringify([current.stats, current.success,
        current.happiness, current.naturalHappinessMax, current.energyMax, current.gyms, current.activeGym])) {
        if (precision && recording()) emit('precision', { stage: 'invalidation', status: 'invalidated', reason: 'snapshot' });
        precision = undefined;
      }
      current = { ...snapshot, signature, membership };
      currentKey = key;
    }
    return current;
  }
  function evidenceExpiresAt() {
    if (!enabled || suspended || !isActive() || !current || !permissions || !verifiedAccount || !perks || !gymData ||
        gymData.activeGym !== current.activeGym) return 0;
    return Math.min(perks.at, gymData.at) + 15 * 60 * 1000;
  }
  function evidenceFresh() { return evidenceExpiresAt() > now(); }
  function trainingStarted(stat, action) {
    const snapshot = observe();
    if (!snapshot?.stats[stat] || intent) return false;
    planner.invalidateResults();
    pending?.abort();
    const at = Math.floor(now() / 1000);
    const barrierKey = snapshot.account + ':' + stat;
    const prior = trainingBarriers.get(barrierKey);
    trainingBarriers.set(barrierKey, { at, previousId: precision?.[stat]?.id ?? null, outcome: prior?.outcome });
    pending = precision = undefined;
    if (recording()) emit('training', { stage: 'dispatch', status: 'started', action: { ...action, stat }, statsBefore: snapshot.stats, energyBefore: snapshot.energy, happinessBefore: snapshot.happiness });
    intent = { snapshot, stat, at, correlation, action, expectedCost: action?.cost, startedAt: now(), seenClear: snapshot.success?.[stat] === false };
    return true;
  }
  function recordTraining(stat = intent?.stat) {
    if (!intent || intent.stat !== stat) return false;
    const snapshot = observe();
    const manual = intent;
    if (!snapshot || manual?.stat !== stat || manual.snapshot.account !== snapshot.account) return false;
    if (snapshot.success?.[stat] === false) manual.seenClear = true;
    if (!manual.seenClear || manual.snapshot.activeGym !== snapshot.activeGym ||
        snapshot.success?.[stat] !== true) return false;
    const before = manual.snapshot.stats[stat].value, after = snapshot.stats[stat].value;
    const energyUsed = manual.snapshot.energy - snapshot.energy;
    const energyPerTrain = manual.snapshot.gyms.find(gym => gym.id === manual.snapshot.activeGym)?.energy;
    const count = energyUsed / energyPerTrain;
    if (BigInt(after) < BigInt(before) || !integer(count) || !count ||
        (manual.expectedCost !== undefined && energyUsed !== manual.expectedCost) ||
        STATS.some(key => key !== stat && manual.snapshot.stats[key].value !== snapshot.stats[key].value)) return false;
    if (recording()) lastTrainingCorrelation = manual.correlation;
    if (recording()) emit('training', { stage: 'outcome', status: 'confirmed', action: { stat, gym: { id: snapshot.activeGym }, count, cost: energyUsed }, statsBefore: manual.snapshot.stats, statsAfter: snapshot.stats, energyBefore: manual.snapshot.energy, energyAfter: snapshot.energy, happinessBefore: manual.snapshot.happiness, happinessAfter: snapshot.happiness }, manual.correlation);
    intent = undefined;
    const barrier = trainingBarriers.get(snapshot.account + ':' + stat);
    if (barrier) barrier.outcome = { stat, account: snapshot.account, gym: snapshot.activeGym, before, after, count, energyUsed,
      from: manual.at, to: Math.floor(now() / 1000) };
    return true;
  }
  function acknowledgeTraining() {
    if (!intent || now() - intent.startedAt < 30000 || !observe() || !intent) return false;
    if (recording()) emit('training', { stage: 'outcome', status: 'manual' }, intent.correlation);
    intent = undefined;
    reset();
    return true;
  }
  async function calculate({ horizon, limits, preciseStat, recalculate = false }) {
    if (recording() && !intent) {
      correlation = diagnostics.nextCorrelationId();
      if (lastTrainingCorrelation !== undefined) { emit('lifecycle', { status: 'active', reason: 'training', previousCorrelationId: lastTrainingCorrelation }); lastTrainingCorrelation = undefined; }
    }
    const snapshot = observe();
    if (!snapshot) return { status: enabled ? 'missing-live-state' : 'disabled' };
    if (intent) {
      recordTraining();
      if (intent) {
        if (recording() && now() - intent.startedAt >= 30000 && !intent.reportedUnresolved) { emit('training', { stage: 'outcome', status: 'unresolved' }, intent.correlation); intent.reportedUnresolved = true; }
        return { status: now() - intent.startedAt >= 30000 ? 'training-outcome-unresolved' : 'awaiting-training-outcome' };
      }
    }
    const qualification = inspectAccount(snapshot.stats);
    if (qualification.qualification === 'detected') return { status: 'qualified', account: qualification };
    const key = currentKey;
    if (!/^[a-z0-9]{16}$/i.test(key)) return { status: 'missing-api-key' };
    pending?.abort();
    const controller = new AbortController();
    controller.diagnosticCorrelation = correlation;
    pending = controller;
    const calculationId = () => controller.diagnosticCorrelation ?? (controller.diagnosticCorrelation = diagnostics?.nextCorrelationId());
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
        return await Promise.race([request(path, key, signal, calculationId()), cancelled]);
      } catch (error) {
        if (signal.aborted && recording()) emit('lifecycle', { status: 'obsolete', reason: 'snapshot' }, calculationId());
        throw error;
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    }
    try {
      const existing = readAcquisition?.(key);
      if (existing?.permissions === true) permissions = true;
      if (existing?.perks && now() - existing.perks.at < 15 * 60 * 1000 && !existing.perks.unknown?.length)
        perks = { at: existing.perks.at, factors: existing.perks.factors };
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
      const latestPerks = readAcquisition?.(key)?.perks;
      if ((!perks || now() - perks.at >= 15 * 60 * 1000) && latestPerks &&
          now() - latestPerks.at < 15 * 60 * 1000 && !latestPerks.unknown?.length)
        perks = { at: latestPerks.at, factors: latestPerks.factors };
      if (recording()) emit('api', { selection: 'perks', cache: !perks ? 'miss' : now() - perks.at >= 15 * 60 * 1000 ? 'stale' : 'hit' }, calculationId());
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
      if (recording()) emit('api', { selection: 'gym', cache: !gymData ? 'miss' : gymData.activeGym !== snapshot.activeGym || now() - gymData.at >= 15 * 60 * 1000 ? 'stale' : 'hit' }, calculationId());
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
        const input = { stats, gyms, activeGym: snapshot.activeGym, perks: perks.factors,
          happiness: snapshot.happiness, naturalHappinessMax: snapshot.naturalHappinessMax,
          sessionEnergy: snapshot.energyMax, available: snapshot.energy, energyBudget: horizon,
          limits: planningLimits, budgetLedger: ledger, previousPlan, recalculate: firstPass && recalculate };
        const tracing = recording();
        let started;
        if (tracing) { cacheKind = undefined; emit('planner_input', { ...input, source: 'calculated' }, calculationId()); started = performance.now(); }
        const result = runPlanner(input);
        if (tracing) {
          const recommendation = result.recommendation;
          const action = recommendation?.action, stat = recommendation?.stat;
          const start = Number(stats[stat]?.value);
          const projection = action && Number.isFinite(start) && Number.isInteger(action.count) && action.count <= 1500
            ? project([start, start], snapshot.happiness, action.gym, stat, perks.factors[stat], action.count, 0, 0) : null;
          recordPlannerDecision(diagnostics, result, input, calculationId(), 'calculated', cacheKind,
            performance.now() - started, projection ? projection.range[0] - start : undefined);
        }
        lastInput = input; lastResult = result;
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
          if (!reading) { if (recording()) emit('precision', { stage: 'acquisition', status: 'rejected' }, calculationId()); break; }
          precision = { ...precision, [wanted]: reading };
          if (recording()) emit('precision', { stage: 'acquisition', status: 'accepted', stats: { [wanted]: { kind: 'precise', value: reading.value } } }, calculationId());
          stats[wanted] = { ...stats[wanted], kind: 'precise', value: reading.value };
          result = runPlan();
          wanted = result.status === 'precision-required' ? result.precision?.stat : null;
        } catch (_) {
          if (!live()) return { status: 'obsolete' };
          if (recording()) emit('precision', { stage: 'acquisition', status: 'failure' }, calculationId());
          // A failed scoped lookup leaves the native interval in use.
          break;
        }
      }
      if (!live()) return { status: 'obsolete' };
      if (!evidenceFresh()) return { status: 'evidence-expired' };
      previousPlan = result.plan;
      return result;
    } catch (error) {
      if (recording()) emit('lifecycle', { status: live() ? 'acquisition-failed' : 'obsolete' }, calculationId());
      return live() ? { status: 'acquisition-failed', apiCode: error.apiCode ?? null } : { status: 'obsolete' };
    } finally {
      if (pending === controller) pending = undefined;
    }
  }
  function beginDiagnostics(result) {
    if (!recording() || !enabled) return;
    correlation = diagnostics.nextCorrelationId();
    if (pending) pending.diagnosticCorrelation = correlation;
    if (result && result === lastResult && lastInput) {
      emit('planner_input', { ...lastInput, source: 'previously-calculated' });
      recordPlannerDecision(diagnostics, result, lastInput, correlation, 'previously-calculated');
    }
    if (intent) recordExistingIntent();
  }
  function recordExistingIntent() {
    intent.correlation = correlation;
    emit('training', { stage: 'dispatch', status: 'pending', source: 'previously-observed', statsBefore: intent.snapshot.stats,
      action: { ...intent.action, stat: intent.stat }, energyBefore: intent.snapshot.energy, happinessBefore: intent.snapshot.happiness });
  }
  return { enable: () => { enabled = true; suspended = false; }, disable: () => { enabled = false; reset(); },
    suspend, resume, invalidate: reset, observe, beginDiagnostics, trainingStarted, recordTraining, acknowledgeTraining, calculate, evidenceFresh, evidenceExpiresAt, get correlationId() { return correlation; }, get hasTrainingIntent() { return !!intent; }, get enabled() { return enabled; } };
}

module.exports = { createNiceSession, readNativeGym, resolveNativeGym, nativeGymIds, nativeDigits, validateGymLog, validatePermissions, readSelfAccount, KEY_URL, permitsTraining };
