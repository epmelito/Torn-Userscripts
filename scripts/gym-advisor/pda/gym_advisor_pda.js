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
 
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { validTarget, proportions, estimatedGain, bestGyms, planTrains, GYM_BY_NAME, scanUnlocked, parseGymPerks, previewGain, confirmedTraining, ALL_STATS };
  }
  if (typeof document === 'undefined') return;
 
  let apiKey = '';
  let keyReadFailed = false;
  function readStoredKey() {
    try { apiKey = localStorage.getItem(API_KEY_KEY) || ''; keyReadFailed = false; return true; }
    catch (_) { keyReadFailed = true; return false; }
  }
  readStoredKey();
  let perks = null;
  let perkUpdatedAt = 0;
  let perkError = keyReadFailed ? 'Saved API key could not be read' : '';
  let perkRequestId = 0;
  let pendingPerks = null;
  let settingsAction = 0;
  let showCredentialNotice = false;
  let settingsStatus = keyReadFailed ? 'Could not read the saved API key. Try again.' : '';

  function setSettingsStatus(message) {
    settingsStatus = message;
    const status = document.getElementById(PANEL_ID)?.querySelector('.tga-status');
    if (status) status.textContent = message;
    const notice = document.getElementById(PANEL_ID)?.querySelector('.tga-save-notice');
    if (notice) notice.textContent = showCredentialNotice || message.startsWith('Settings saved.') ? message : '';
  }

  function activeKey() {
    if (keyReadFailed) return '';
    return /^[a-z0-9]{16}$/i.test(apiKey) ? apiKey :
      (/^[a-z0-9]{16}$/i.test(PDA_KEY) ? PDA_KEY : '');
  }

  function invalidatePerksRequest() {
    perkRequestId++;
    pendingPerks = null;
  }

  function requestPerks(key) {
    const url = 'https://api.torn.com/v2/user/perks?comment=LikidyGym';
    let abort = () => {};
    const request = new Promise((resolve, reject) => {
      if (typeof PDA_httpGet === 'function') {
        Promise.resolve().then(() => PDA_httpGet(url, { Authorization: `ApiKey ${key}` })).then(reply => {
          const status = Number(reply?.status ?? reply?.statusCode ?? 200);
          if (status !== 200) throw Error(`HTTP ${status}`);
          const raw = reply?.responseText ?? reply?.response ?? reply?.data ?? reply;
          return typeof raw === 'string' ? JSON.parse(raw) : raw;
        }).then(resolve, reject);
      } else if (typeof GM_xmlhttpRequest === 'function') {
        const handle = GM_xmlhttpRequest({ method: 'GET', url,
          headers: { Authorization: `ApiKey ${key}` }, timeout: 12000,
          onload: reply => {
            if (reply.status !== 200) return reject(Error(`HTTP ${reply.status}`));
            try { resolve(JSON.parse(reply.responseText)); } catch (_) { reject(Error('Invalid API response')); }
          }, onerror: () => reject(Error('Network request failed')),
          ontimeout: () => reject(Error('Request timed out')) });
        abort = () => handle?.abort?.();
      } else {
        const controller = new AbortController();
        abort = () => controller.abort();
        fetch(url, { signal: controller.signal, headers: { Authorization: `ApiKey ${key}` } })
          .then(reply => { if (!reply.ok) throw Error(`HTTP ${reply.status}`); return reply.json(); })
          .then(resolve, reject);
      }
    });
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => {
      reject(Error('Request timed out'));
      try { abort(); } catch (_) {}
    }, 12000); });
    return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
  }

  function loadPerks(force = false, candidateKey = null) {
    const key = candidateKey || activeKey();
    const replacing = candidateKey !== null && candidateKey !== apiKey;
    if (!/^[a-z0-9]{16}$/i.test(key)) return Promise.resolve({ status: 'missing' });
    if (pendingPerks?.key === key && pendingPerks.replacing === replacing) return pendingPerks.promise;
    if (!force && pendingPerks) return Promise.resolve({ status: 'busy' });
    if (!force && !replacing && perks && Date.now() - perkUpdatedAt < PERK_REFRESH_MS) return Promise.resolve({ status: 'fresh' });
    const request = pendingPerks?.key === key ? pendingPerks.request : requestPerks(key);
    const id = ++perkRequestId;
    const current = () => id === perkRequestId;
    const promise = (async () => {
      try {
        const payload = await request;
        if (!current()) return { status: 'obsolete' };
        if (payload?.error) {
          const code = Number(payload.error.code);
          throw Object.assign(Error('API request failed'), { apiCode: code });
        }
        const categories = ['faction', 'job', 'property', 'education', 'enhancer', 'book', 'stock', 'merit'];
        if (!payload?.perks || categories.some(category => !Array.isArray(payload.perks[category]) ||
            payload.perks[category].some(item => typeof item !== 'string'))) throw Error('Invalid perk response');
        const parsed = parseGymPerks(payload);
        if (replacing) {
          try { localStorage.setItem(API_KEY_KEY, key); }
          catch (_) { return { status: 'storage' }; }
          apiKey = key;
        }
        perks = parsed;
        perkUpdatedAt = Date.now();
        perkError = parsed.unknown.length ? `${parsed.unknown.length} gym perk(s) could not be parsed; estimates are partial` : '';
        previousSignature = '';
        return { status: 'loaded', partial: !!parsed.unknown.length, replacing };
      } catch (error) {
        if (!current()) return { status: 'obsolete' };
        const reason = error?.apiCode === 2 ? 'invalid' : error?.apiCode === 16 ? 'permission' : error?.message === 'Request timed out' ? 'timeout' : 'failed';
        if (!replacing) { perkError = perks ? 'Perk refresh failed; showing previous estimates' : 'Perks unavailable: could not load perks'; previousSignature = ''; }
        return { status: reason };
      } finally {
        if (current()) { pendingPerks = null; refresh(); }
      }
    })();
    pendingPerks = { key, replacing, request, promise };
    return promise;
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
      for (const text of [bar.textContent, bar.getAttribute('aria-label'),
        bar.getAttribute('title'), bar.getAttribute('aria-valuetext')]) {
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
      <div class="tga-save-notice" role="status"></div>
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
      <button type="button" class="tga-perks-refresh">Load perks</button><button type="button" class="tga-key-clear">Clear key</button><small class="tga-status" role="status"></small></div>
      <div class="tga-actions"><button type="button" class="tga-save">Save</button><span role="status" class="tga-error"></span></div>`;
    const keyInput = form.querySelector('.tga-api-key');
    if (keyReadFailed) keyInput.placeholder = 'Saved key unavailable';
    else if (apiKey) keyInput.placeholder = 'Key saved; enter a new key to replace';
    else if (/^[a-z0-9]{16}$/i.test(PDA_KEY)) keyInput.placeholder = 'Using PDA key; enter a dedicated key to override';
    form.querySelector('.tga-status').textContent = settingsStatus;
    panel.querySelector('.tga-save-notice').textContent = showCredentialNotice || settingsStatus.startsWith('Settings saved.') ? settingsStatus : '';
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
      const action = ++settingsAction;
      showCredentialNotice = false;
      const typed = keyInput.value.trim();
      if (typed && !/^[a-z0-9]{16}$/i.test(typed)) {
        invalidatePerksRequest();
        setSettingsStatus('API key must be 16 letters or numbers. Previous key unchanged.');
        return;
      }
      if (keyReadFailed) {
        if (!readStoredKey()) { setSettingsStatus('Could not read the saved API key. Try again.'); return; }
        perkError = activeKey() ? '' : 'Perks unavailable: API key not connected';
        previousSignature = '';
        refresh();
      }
      const replacing = !!typed && typed !== apiKey;
      setSettingsStatus('Loading perks...');
      const result = await loadPerks(true, typed || null);
      if (action !== settingsAction || result.status === 'obsolete') return;
      const messages = { missing: 'Add an API key to load perks.', invalid: 'API key is invalid.',
        permission: 'API key lacks permission to load perks.', timeout: 'Loading perks timed out. Try again.', failed: 'Could not load perks. Try again.',
        storage: 'Could not save the key. Existing key and perks unchanged.',
        loaded: result.partial ? 'Perks loaded; some estimates are partial.' : 'Perks loaded.' };
      let message = messages[result.status] || 'Perks are up to date.';
      if (result.status === 'loaded' && result.replacing) message = result.partial ?
        'Key saved. Perks loaded; some estimates are partial.' : 'Key saved. Perks loaded.';
      else if (replacing && ['invalid', 'permission', 'timeout', 'failed'].includes(result.status)) {
        message += ' Existing key and perks unchanged.';
      }
      setSettingsStatus(message);
      if (result.status === 'loaded' && typed) {
        const currentInput = document.getElementById(PANEL_ID)?.querySelector('.tga-api-key');
        if (currentInput && (!currentInput.value.trim() || currentInput.value.trim() === typed)) {
          currentInput.value = '';
          currentInput.placeholder = 'Key saved; enter a new key to replace';
        }
      }
    });
    form.querySelector('.tga-key-clear').addEventListener('click', async () => {
      const action = ++settingsAction;
      showCredentialNotice = false;
      invalidatePerksRequest();
      if (keyReadFailed) {
        if (!readStoredKey()) { setSettingsStatus('Could not read the saved API key. Try again.'); return; }
        perkError = activeKey() ? '' : 'Perks unavailable: API key not connected';
        previousSignature = '';
        refresh();
      }
      try { localStorage.removeItem(API_KEY_KEY); }
      catch (_) { setSettingsStatus('Could not clear the saved key.'); return; }
      apiKey = '';
      perks = null;
      perkUpdatedAt = 0;
      keyInput.value = '';
      const fallback = !!activeKey();
      keyInput.placeholder = fallback ? 'Using PDA key; enter a dedicated key to override' : '16-character key';
      perkError = fallback ? '' : 'Perks unavailable: API key not connected';
      setSettingsStatus(fallback ? 'Saved key cleared. Loading perks with PDA key...' : 'Saved key cleared. Add a key to load perks.');
      previousSignature = '';
      refresh();
      if (fallback) {
        const result = await loadPerks(true);
        if (action !== settingsAction || result.status === 'obsolete') return;
        setSettingsStatus(result.status === 'loaded' ? (result.partial ? 'Saved key cleared. PDA perks loaded; estimates are partial.' : 'Saved key cleared. PDA perks loaded.') :
          'Saved key cleared. Could not load PDA perks; try again.');
      }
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
        ++settingsAction;
        showCredentialNotice = false;
        const cancelled = !!pendingPerks?.replacing;
        if (cancelled) invalidatePerksRequest();
        error.textContent = 'Selected percentages must total 100%.';
        setSettingsStatus(cancelled ? 'Settings were not saved; key validation cancelled.' : 'Settings were not saved.');
        return;
      }
      const replacing = !!pendingPerks?.replacing;
      if (!replacing) ++settingsAction;
      try { localStorage.setItem(TARGET_KEY, JSON.stringify(candidate)); }
      catch (_) {
        if (replacing) { ++settingsAction; invalidatePerksRequest(); }
        setSettingsStatus(replacing ? 'Could not save settings; key validation cancelled.' : 'Could not save settings.');
        return;
      }
      target = candidate;
      // Changing the ratio starts a new recommendation batch.
      completedThisBatch.clear();
      pendingTraining.clear();
      autoAttempts.clear();
      manualEdits.clear();
      batchEnergyLow = lastObservedEnergy;
      error.textContent = '';
      showCredentialNotice = replacing;
      setSettingsStatus(keyReadFailed ? 'Settings saved. Could not read the saved API key.' :
        replacing ? 'Settings saved. Key validation in progress.' : 'Settings saved.');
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
      if (Date.now() - intent.at > 30000) {
        pendingTraining.delete(key);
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
    #${PANEL_ID} .tga-save-notice{font-size:11px;color:#b5bcc5}
    #${PANEL_ID} .tga-status{flex-basis:100%;font-size:11px;color:#b5bcc5}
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
  else { perkError = keyReadFailed ? 'Saved API key could not be read' : 'Perks unavailable: API key not connected'; refresh(); }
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
    })) scheduleRefresh();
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
