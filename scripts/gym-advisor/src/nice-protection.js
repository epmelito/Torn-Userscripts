'use strict';

// The caller must pass the same fresh session snapshot that authorized the
// recommendation. This helper never overrides native or TornTools locks.
function permitsTraining({ result, expectedSnapshot, currentSnapshot, stat, gym, count, energy, locked, warStacking }) {
  const action = result?.recommendation?.action;
  return !warStacking && locked === false && expectedSnapshot != null && expectedSnapshot === currentSnapshot &&
    result?.status === 'candidate' && result.recommendation.affordable === true &&
    result.recommendation.stat === stat && action?.gym?.id === gym &&
    Number.isSafeInteger(count) && count > 0 && action.count === count &&
    Number.isSafeInteger(energy) && energy >= action.cost && Number.isSafeInteger(action.cost) && action.cost > 0;
}

module.exports = { permitsTraining };
