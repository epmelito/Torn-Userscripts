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
