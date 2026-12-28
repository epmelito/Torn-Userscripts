'use strict';

const STATS = new Set(['strength', 'speed', 'defense', 'dexterity']);
const positive = value => Number.isSafeInteger(value) && value > 0;
const instant = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
const digits = value => typeof value === 'string' && /^(?:0|[1-9]\d{0,19})$/.test(value);
const gain = value => typeof value === 'string' && /^(?:0|[1-9]\d{0,19})(?:\.\d{1,20})?$/.test(value);
const marker = value => typeof value === 'string' && value.length > 0 && value.length <= 64;

// One caller-owned action at a time; all times use the same monotonic clock.
// External evidence must already be attributed and validated by its producer.
function createTrainingSettlement({ timeoutMs = 30000 } = {}) {
  if (!positive(timeoutMs)) throw Error('Invalid settlement timeout');
  let action = null, lastId = 0;
  const snapshot = () => action ? { ...action } : { status: 'idle' };
  function matches(e) {
    return action && e && e.actionId === action.actionId && e.account === action.account;
  }
  function active() {
    return action && action.status !== 'unresolved';
  }
  function unresolved(reason) { action.status = 'unresolved'; action.reason = reason; }
  function expired(at) {
    if (at < action.startedAt + timeoutMs) return false;
    unresolved('timeout'); return true;
  }
  function begin(input) {
    if (action && input && positive(input.actionId) &&
        input.actionId > lastId && input.account === action.account) {
      lastId = input.actionId;
      if (active() || action.reason === 'timeout') unresolved('overlapping-action');
      return false;
    }
    if (!input || !positive(input.actionId) || input.actionId <= lastId || !positive(input.account) ||
        !positive(input.gym) || !STATS.has(input.stat) || !positive(input.count) ||
        !positive(input.energyUsed) || !digits(input.beforeInteger) || !instant(input.startedAt) ||
        !instant(input.startedAt + timeoutMs) ||
        (input.baselineResultId != null && !marker(input.baselineResultId))) return false;
    if (action) return false;
    lastId = input.actionId;
    action = { status: 'awaiting-execution', actionId: input.actionId, account: input.account,
      gym: input.gym, stat: input.stat, count: input.count, energyUsed: input.energyUsed,
      beforeInteger: input.beforeInteger, startedAt: input.startedAt,
      baselineResultId: input.baselineResultId ?? null, reportedGain: null, reason: null };
    return true;
  }
  function execution(e) {
    if ((!active() && action?.reason !== 'timeout') || !matches(e) || e.fresh !== true ||
        !instant(e.at) || e.at < action.startedAt || !marker(e.resultId) ||
        e.resultId === action.baselineResultId || !gain(e.reportedGain)) return false;
    if (action.executionAt !== undefined && e.at < action.executionAt) return false;
    if (active()) expired(e.at);
    if (e.stat !== action.stat || e.gym !== action.gym || e.count !== action.count || e.energyUsed !== action.energyUsed) {
      unresolved('execution-conflict'); return false;
    }
    if (!active()) {
      if (action.reportedGain !== null && (e.resultId !== action.resultId || e.reportedGain !== action.reportedGain)) {
        unresolved('execution-conflict');
      }
      return false;
    }
    if (action.status !== 'awaiting-execution') {
      if (action.reportedGain === null) {
        action.reportedGain = e.reportedGain; action.resultId = e.resultId;
        return true;
      }
      if (e.resultId !== action.resultId || e.reportedGain !== action.reportedGain) unresolved('execution-conflict');
      return false;
    }
    action.reportedGain = e.reportedGain;
    action.resultId = e.resultId;
    action.executionAt = e.at;
    action.status = 'execution-observed';
    return true;
  }
  function checkTimeout(at) {
    if (!active() || !instant(at) || at < action.startedAt) return false;
    return expired(at);
  }
  function accountChanged(account) {
    if (!action || account === action.account) return false;
    if (!active() && action.reason !== 'timeout') return false;
    unresolved('account-changed'); return true;
  }
  return { begin, execution, checkTimeout, accountChanged, status: snapshot };
}
module.exports = { createTrainingSettlement };
