const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');
const historyInput = require('./fixtures/history-input.json');
const pythonHistory = require('./fixtures/history-reference.json');
const pythonExits = require('./fixtures/exit-reference.json');

const analysisSource = esbuild.buildSync({
  entryPoints: ['src/analysis/index.ts'], bundle: true, platform: 'node',
  format: 'cjs', write: false, target: 'node18',
}).outputFiles[0].text;

test('analytical module imports without browser APIs', () => {
  const context = vm.createContext({ module: { exports: {} }, exports: {} });
  vm.runInContext(analysisSource, context);
  assert.equal(context.module.exports.foundationVersion, '0.0.0');
  assert.equal(typeof context.module.exports.HistoricalData, 'function');
});

test('modular browser bundle links analytical module in an isolated runtime', () => {
  const result = esbuild.buildSync({
    stdin: {
      contents: `
        import { HistoricalData, evaluateStrategies } from './src/analysis/index.ts';
        globalThis.result = evaluateStrategies(new HistoricalData([]), 1690848000).stocks[0].strategies.dip7.status;
      `,
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, format: 'iife', platform: 'browser', write: false,
  });
  const context = vm.createContext({});
  vm.runInContext(result.outputFiles[0].text, context);
  assert.equal(context.result, 'unavailable');
});

test('built userscript preserves metadata and runs without exposed globals', () => {
  const source = fs.readFileSync('web/stock-market.user.js', 'utf8');
  const metadata = fs.readFileSync('web/metadata.txt', 'utf8').trimEnd();
  assert.ok(source.startsWith(metadata + '\n'));
  assert.match(metadata, /^\/\/ ==UserScript==/);
  assert.match(metadata, /@name\s+Likidy's Stock Market Monitor/);
  assert.match(metadata, /@version\s+0\.0\.0/);
  assert.match(metadata, /@match\s+https:\/\/www\.torn\.com\/page\.php\?sid=stocks\*/);
  assert.match(metadata, /@grant\s+GM_xmlhttpRequest/);
  assert.match(metadata, /@connect\s+tornsy\.com/);
  assert.doesNotMatch(source, /\b(?:require|module\.exports)\s*\(/);
  const context = vm.createContext({});
  vm.runInContext(source, context);
  assert.deepEqual(Object.keys(context), []);
});

const analysisModule = { exports: {} };
vm.compileFunction(analysisSource, ['module', 'exports'])(analysisModule, analysisModule.exports);
const {
  HistoricalData, REFERENCE_STOCKS, canonicalReferenceSymbol, lastCompletedHour, evaluateStrategies, rankCandidates,
  feeAdjustedReturn, theoreticalTargetPrice, assessCompletedCloseTarget, assessHoldingDeadline,
  MIN_UTC_SECOND, UTC_SECOND_LIMIT,
} = analysisModule.exports;
const hour = (offset) => historyInput.startHour + offset * 3600;
const completed = (offset) => hour(offset + 1);
const valid = (value) => ({ status: 'valid', value });
const windowAvailable = (first, last) => ({
  status: 'available', startHour: hour(first), endHour: hour(last),
});
const gap = (symbol, offset, status, reason) => ({
  status: 'unavailable', symbol, hour: hour(offset), issue: { status, reason },
});

function* fixtureRows({ skip, replace } = {}) {
  const { base, symbols, hours, missingMarketHours, overrides, identicalDuplicate } = historyInput;
  for (const symbol of symbols) {
    for (let offset = 0; offset < hours; offset++) {
      if (missingMarketHours.includes(offset) || skip?.(symbol, offset)) continue;
      const edit = overrides.find((item) => item.symbol === symbol && item.offset === offset);
      const row = { ...base, ...edit, symbol, startHour: hour(offset), ...replace?.(symbol, offset) };
      yield row;
      if (identicalDuplicate.symbol === symbol && identicalDuplicate.offset === offset) yield { ...row };
    }
  }
}

test('canonical identities match the verified Python loader and shared input fingerprint', () => {
  const input = fs.readFileSync('fixtures/history-input.json', 'utf8').replace(/\r\n/g, '\n');
  assert.equal(createHash('sha256').update(input).digest('hex'), pythonHistory.inputSha256);
  assert.deepEqual(REFERENCE_STOCKS, pythonHistory.referenceUniverse);
  assert.deepEqual(REFERENCE_STOCKS, historyInput.symbols);
  assert.equal(REFERENCE_STOCKS.length, 35);
  assert.equal(new Set(REFERENCE_STOCKS).size, 35);
  assert.equal(canonicalReferenceSymbol(' sym '), 'SYM');
  assert.equal(canonicalReferenceSymbol('TCSE'), undefined);
  assert.equal(canonicalReferenceSymbol('ZZZ'), undefined);
  assert.equal(canonicalReferenceSymbol('iıL'), undefined);
});

test('UTC decisions reveal only completed candles and reject misaligned rows', () => {
  const data = new HistoricalData([
    { symbol: 'ASS', startHour: hour(0), close: 100, outstandingShares: 1000 },
    { symbol: 'ASS', startHour: hour(0) + 1, close: 200 },
    { symbol: 'ASS', startHour: hour(0) * 1000 + 1, close: 300 },
    { symbol: 'ASS', startHour: NaN, close: 300 },
    { symbol: 'ASS', startHour: hour(1) - 1, close: 400 },
    { symbol: 'TCSE', startHour: hour(0), close: 500 },
  ]);
  assert.deepEqual(data.rejectedObservations, [
    { inputIndex: 1, reason: 'misaligned-hour' },
    { inputIndex: 2, reason: 'misaligned-hour' },
    { inputIndex: 3, reason: 'misaligned-hour' },
    { inputIndex: 4, reason: 'misaligned-hour' },
    { inputIndex: 5, reason: 'unsupported-symbol' },
  ]);
  assert.equal(lastCompletedHour(hour(1) - 1), hour(-1));
  assert.equal(lastCompletedHour(hour(1)), hour(0));
  assert.equal(lastCompletedHour(hour(1) + 1), hour(0));
  const unavailable = { status: 'unavailable', reason: 'hour-not-completed' };
  assert.deepEqual(data.observation('ASS', hour(0), hour(1) - 1), {
    symbol: 'ASS', startHour: hour(0), close: unavailable, outstandingShares: unavailable,
  });
  assert.deepEqual(data.observation('ASS', hour(0), hour(1)).close, valid(100));
  assert.deepEqual(data.observation('ASS', hour(1), hour(2)).close, { status: 'missing', reason: 'missing-row' });
  assert.throws(() => data.observation('ASS', hour(0) + 1, hour(1)), RangeError);
  assert.throws(() => data.marketCloseCoverage(Infinity), RangeError);
});

test('price coverage follows Python lookbacks on shared inputs', () => {
  const data = new HistoricalData(fixtureRows());
  for (const probe of pythonHistory.probes) {
    const asOf = completed(probe.signalOffset);
    const label = `${probe.symbol} at offset ${probe.signalOffset}`;
    assert.equal(data.marketCloseCoverage(asOf).status === 'available', probe.dip7Rank !== null, label);
    if (probe.symbol === 'CBD' && probe.signalOffset === 719) {
      assert.equal(probe.range20Rank, null, 'Python range denominator is zero with full coverage');
      assert.deepEqual(data.stockCloseCoverage('CBD', asOf), windowAvailable(0, 719));
    } else {
      assert.equal(data.stockCloseCoverage(probe.symbol, asOf).status === 'available', probe.range20Rank !== null, label);
    }
  }
  assert.deepEqual(data.marketCloseCoverage(completed(167)), gap('ASS', -1, 'missing', 'missing-row'));
  assert.deepEqual(data.marketCloseCoverage(completed(168) - 1), gap('ASS', -1, 'missing', 'missing-row'));
  assert.deepEqual(data.marketCloseCoverage(completed(168)), windowAvailable(0, 168));
  assert.deepEqual(data.stockCloseCoverage('ASS', completed(718)), gap('ASS', -1, 'missing', 'missing-row'));
  assert.deepEqual(data.stockCloseCoverage('ASS', completed(719)), windowAvailable(0, 719));
  assert.deepEqual(data.marketCloseCoverage(completed(721)), gap('ASS', 720, 'missing', 'missing-row'));
  assert.deepEqual(data.stockCloseCoverage('ASS', completed(721)), gap('ASS', 720, 'missing', 'missing-row'));
});

test('25-share coverage is stock-local and extends the Python endpoint rule', () => {
  const data = new HistoricalData(fixtureRows());
  assert.deepEqual(data.stockShareCoverage('ASS', completed(23)), gap('ASS', -1, 'missing', 'missing-row'));
  assert.deepEqual(data.stockShareCoverage('ASS', completed(24)), windowAvailable(0, 24));
  const endpointProbes = pythonHistory.probes.filter((probe) => probe.signalOffset === 168);
  assert.deepEqual(endpointProbes.map(({ symbol, dipFlowEligible }) => [symbol, dipFlowEligible]), [
    ['ASS', true], ['BAG', true],
  ]);
  assert.deepEqual(data.stockShareCoverage('ASS', completed(168)), gap('ASS', 150, 'missing', 'missing-value'));
  assert.deepEqual(data.stockShareCoverage('BAG', completed(168)), windowAvailable(144, 168));
  assert.deepEqual(data.marketCloseCoverage(completed(168)), windowAvailable(0, 168));
});

test('partially missing market coverage includes benefit stock SYM and keeps unrelated stock coverage', () => {
  const variant = pythonHistory.partialMarketHourVariant;
  assert.deepEqual(variant, { symbol: 'SYM', offset: 719, rejectedByLoader: true });
  const data = new HistoricalData(fixtureRows({
    skip: (symbol, offset) => symbol === variant.symbol && offset === variant.offset,
  }));
  assert.deepEqual(data.marketCloseCoverage(completed(719)), gap('SYM', 719, 'missing', 'missing-row'));
  assert.deepEqual(data.stockCloseCoverage('ASS', completed(719)), windowAvailable(0, 719));
  assert.deepEqual(data.stockCloseCoverage('SYM', completed(719)), gap('SYM', 719, 'missing', 'missing-row'));
  const partialUniverse = new HistoricalData(fixtureRows({ skip: (symbol) => symbol !== 'ASS' }));
  assert.deepEqual(partialUniverse.marketCloseCoverage(completed(168)), gap('BAG', 168, 'missing', 'missing-row'));
});

test('invalid closes and shares affect only their own coverage dependencies', () => {
  const data = new HistoricalData(fixtureRows({
    replace(symbol, offset) {
      if (symbol === 'ASS' && offset === 718) return { outstandingShares: Infinity };
      if (symbol === 'BAG' && offset === 719) return { close: 0 };
    },
  }));
  assert.deepEqual(data.marketCloseCoverage(completed(718)), windowAvailable(550, 718));
  assert.deepEqual(data.marketCloseCoverage(completed(719)), gap('BAG', 719, 'invalid', 'invalid-value'));
  assert.deepEqual(data.stockCloseCoverage('ASS', completed(719)), windowAvailable(0, 719));
  assert.deepEqual(data.stockShareCoverage('ASS', completed(719)), gap('ASS', 718, 'invalid', 'invalid-value'));
  assert.deepEqual(data.stockShareCoverage('BAG', completed(719)), windowAvailable(695, 719));
  assert.deepEqual(data.stockCloseCoverage('BAG', completed(719)), gap('BAG', 719, 'invalid', 'invalid-value'));

  const invalid = { status: 'invalid', reason: 'invalid-value' };
  for (const input of [0, -1, NaN, Infinity, -Infinity, '100', true]) {
    const invalidData = new HistoricalData([{ symbol: 'ASS', startHour: hour(0), close: input, outstandingShares: input }]);
    const observation = invalidData.observation('ASS', hour(0), completed(0));
    assert.deepEqual(observation.close, invalid);
    assert.deepEqual(observation.outstandingShares, invalid);
  }
  for (const input of [0.25, Number.MAX_SAFE_INTEGER + 1]) {
    const invalidShares = new HistoricalData([{ symbol: 'ASS', startHour: hour(0), close: input, outstandingShares: input }]);
    const observation = invalidShares.observation('ASS', hour(0), completed(0));
    assert.deepEqual(observation.close, valid(input));
    assert.deepEqual(observation.outstandingShares, invalid);
  }
});

test('duplicates collapse or invalidate one field deterministically', () => {
  const row = { symbol: 'ASS', startHour: hour(168), close: 98, outstandingShares: 10200 };
  const alias = { ...row, symbol: ' ass ' };
  const invalid = { status: 'invalid', reason: 'ambiguous-duplicate' };
  const cases = [
    { rows: [row, alias], close: valid(98), outstandingShares: valid(10200) },
    { rows: [row, { ...alias, close: 99 }, alias], close: invalid, outstandingShares: valid(10200) },
    { rows: [row, { ...alias, outstandingShares: NaN }, alias], close: valid(98), outstandingShares: invalid },
    { rows: [{ ...row, close: undefined }, { ...alias, close: null }],
      close: { status: 'missing', reason: 'missing-value' }, outstandingShares: valid(10200) },
    { rows: [row, { ...alias, close: null }], close: invalid, outstandingShares: valid(10200) },
  ];
  for (const { rows, close, outstandingShares } of cases) {
    for (const inputs of [rows, [...rows].reverse()]) {
      const data = new HistoricalData(inputs);
      assert.deepEqual(data.observation('ASS', row.startHour, completed(168)), {
        symbol: 'ASS', startHour: hour(168), close, outstandingShares,
      });
    }
  }
  const market = new HistoricalData([...fixtureRows(), { ...row, outstandingShares: 10300 }]);
  assert.deepEqual(market.marketCloseCoverage(completed(168)), windowAvailable(0, 168));
  assert.deepEqual(market.stockShareCoverage('ASS', completed(168)), gap('ASS', 168, 'invalid', 'ambiguous-duplicate'));
});

function stockAt(assessment, symbol) {
  return assessment.stocks.find((stock) => stock.symbol === symbol);
}

test('strategy features and eligibility match original Python probes on shared inputs', () => {
  const data = new HistoricalData(fixtureRows());
  const offsets = new Set(historyInput.probes.map((probe) => probe.signalOffset));
  const assessments = new Map(Array.from(offsets, (offset) => [offset, evaluateStrategies(data, completed(offset))]));
  assert.deepEqual(pythonHistory.probes.map(({ symbol, signalOffset }) => ({ symbol, signalOffset })), historyInput.probes);
  for (const probe of pythonHistory.probes) {
    const assessment = assessments.get(probe.signalOffset);
    assert.equal(assessment.signalHour, hour(probe.signalOffset));
    const { features, strategies } = stockAt(assessment, probe.symbol);
    const label = `${probe.symbol} at offset ${probe.signalOffset}`;
    assert.equal(features.sevenDayReturn.value ?? null, probe.dip7Rank, label);
    assert.equal(features.rangePosition.value ?? null, probe.range20Rank, label);
    assert.equal(strategies.dip7.status, probe.dip7Rank === null
      ? 'unavailable' : probe.dip7Eligible ? 'eligible' : 'nonqualifying', label);
    assert.equal(strategies.range20.status, probe.range20Rank === null
      ? 'unavailable' : probe.range20Eligible ? 'eligible' : 'nonqualifying', label);
    // Both of these share windows contain the deliberate intermediate gap at offset 150.
    const intermediateShareGap = probe.symbol === 'ASS' && [167, 168].includes(probe.signalOffset);
    if (!intermediateShareGap) assert.equal(features.shareGrowth24h.value ?? null, probe.shareGrowth24h, label);
    assert.equal(strategies.dip_flow.status, probe.dip7Rank === null || probe.shareGrowth24h === null || intermediateShareGap
      ? 'unavailable' : probe.dipFlowEligible ? 'eligible' : 'nonqualifying', label);
  }
});

test('threshold-adjacent inputs preserve full-precision values and independent eligibility', () => {
  const evaluation = evaluateStrategies(new HistoricalData(fixtureRows()), completed(719));
  const status = (symbol, strategy) => stockAt(evaluation, symbol).strategies[strategy].status;
  assert.deepEqual(['CNC', 'ELT', 'EVL'].map((symbol) => status(symbol, 'dip7')), ['eligible', 'eligible', 'nonqualifying']);
  assert.deepEqual(['EWM', 'FHG', 'GRN'].map((symbol) => status(symbol, 'dip_flow')), ['nonqualifying', 'eligible', 'eligible']);
  assert.deepEqual(['HRG', 'IIL', 'IOU'].map((symbol) => status(symbol, 'range20')), ['eligible', 'eligible', 'nonqualifying']);
  assert.equal(stockAt(evaluation, 'IIL').features.rangePosition.value, 0.20);
  assert.equal(stockAt(evaluation, 'ELT').features.sevenDayReturn.value, -0.010000000000000009);
  assert.equal(stockAt(evaluation, 'FHG').features.shareGrowth24h.value, 0.010000000000000009);
  assert.equal(stockAt(evaluation, 'EWM').strategies.dip_flow.reason, 'insufficient-share-growth');
  assert.equal(stockAt(evaluation, 'IOU').strategies.range20.reason, 'above-range-limit');
  assert.equal(stockAt(evaluation, 'EVL').strategies.dip7.reason, 'insufficient-dip');
  assert.equal(status('EVL', 'range20'), 'eligible');
});

test('rankings preserve distinct reference scores and use symbol order for exact ties', () => {
  const inputs = [...fixtureRows()];
  const history = new HistoricalData(inputs);
  const reversed = new HistoricalData([...inputs].reverse());
  for (const { signalOffset, ...compiled } of pythonHistory.compiledRankings) {
    const asOf = completed(signalOffset);
    const evaluation = evaluateStrategies(history, asOf);
    assert.deepEqual(evaluateStrategies(reversed, asOf), evaluation);
    for (const [strategy, candidates] of Object.entries(compiled)) {
      const actual = rankCandidates(evaluation.stocks, strategy);
      const reference = signalOffset === 168 && strategy === 'dip_flow'
        ? candidates.filter(({ symbol }) => symbol !== 'ASS')
        : candidates;
      assert.deepEqual(actual.map(({ score }) => score), reference.map(({ score }) => score));
      assert.deepEqual(
        Object.fromEntries(actual.map(({ symbol, score }) => [symbol, score])),
        Object.fromEntries(reference.map(({ symbol, score }) => [symbol, score])),
      );
      assert.deepEqual(rankCandidates([...evaluation.stocks].reverse(), strategy), actual);
      for (let i = 1; i < actual.length; i++) {
        if (actual[i - 1].score === actual[i].score) assert.ok(actual[i - 1].symbol < actual[i].symbol);
      }
    }
    if (signalOffset === 719) {
      assert.deepEqual(compiled.dip_flow.map(({ symbol }) => symbol), ['SYM', 'GRN', 'FHG']);
      assert.deepEqual(rankCandidates(evaluation.stocks, 'dip_flow').map(({ symbol }) => symbol), ['SYM', 'FHG', 'GRN']);
    }
  }
});

test('strategy evaluation switches signals at the completed candle boundary', () => {
  const history = new HistoricalData(fixtureRows());
  const before = evaluateStrategies(history, completed(719) - 1);
  const at = evaluateStrategies(history, completed(719));
  assert.equal(before.signalHour, hour(718));
  assert.equal(at.signalHour, hour(719));
  assert.deepEqual(stockAt(before, 'ASS').strategies.dip7, { status: 'nonqualifying', reason: 'insufficient-dip' });
  assert.deepEqual(stockAt(before, 'ASS').features.rangePosition, {
    status: 'unavailable', reason: 'incomplete-coverage', gap: gap('ASS', -1, 'missing', 'missing-row'),
  });
  assert.equal(stockAt(at, 'ASS').strategies.dip7.status, 'eligible');
  assert.deepEqual(stockAt(at, 'CBD').features.rangePosition, { status: 'unavailable', reason: 'zero-range' });
  assert.deepEqual(stockAt(at, 'CBD').strategies.range20, { status: 'unavailable', feature: 'rangePosition' });
});

test('strict share eligibility preserves the seven-day feature when an intermediate share is missing', () => {
  const history = new HistoricalData(fixtureRows());
  const probe = pythonHistory.probes.find((p) => p.symbol === 'ASS' && p.signalOffset === 168);
  const { features, strategies } = stockAt(evaluateStrategies(history, completed(168)), 'ASS');
  assert.equal(probe.dipFlowEligible, true);
  assert.equal(probe.shareGrowth24h, 0.020000000000000018);
  const before = pythonHistory.probes.find((p) => p.symbol === 'ASS' && p.signalOffset === 167);
  assert.equal(before.shareGrowth24h, 0);
  const beforeFeatures = stockAt(evaluateStrategies(history, completed(167)), 'ASS').features;
  assert.deepEqual(beforeFeatures.shareGrowth24h, features.shareGrowth24h);
  assert.deepEqual(strategies.dip7, { status: 'eligible', score: probe.dip7Rank });
  assert.deepEqual(features.shareGrowth24h, {
    status: 'unavailable', reason: 'incomplete-coverage', gap: gap('ASS', 150, 'missing', 'missing-value'),
  });
  assert.deepEqual(strategies.dip_flow, { status: 'unavailable', feature: 'shareGrowth24h' });
});

test('stock-local gaps, invalid shares and arithmetic overflow disable only affected strategies', () => {
  const data = new HistoricalData(fixtureRows({
    skip: (symbol, offset) => symbol === 'SYM' && offset === 100,
    replace(symbol, offset) {
      if (symbol === 'ASS' && offset === 718) return { outstandingShares: Infinity };
      if (symbol === 'BAG' && offset === 551) return { close: Number.MIN_VALUE };
      if (symbol === 'BAG' && offset === 719) return { close: Number.MAX_VALUE };
    },
  }));
  const evaluation = evaluateStrategies(data, completed(719));
  const sym = stockAt(evaluation, 'SYM');
  assert.deepEqual(sym.features.rangePosition, {
    status: 'unavailable', reason: 'incomplete-coverage', gap: gap('SYM', 100, 'missing', 'missing-row'),
  });
  assert.equal(sym.strategies.dip7.status, 'eligible');
  assert.equal(sym.strategies.dip_flow.status, 'eligible');
  const ass = stockAt(evaluation, 'ASS');
  assert.deepEqual(ass.features.shareGrowth24h, {
    status: 'unavailable', reason: 'incomplete-coverage', gap: gap('ASS', 718, 'invalid', 'invalid-value'),
  });
  assert.equal(ass.strategies.dip7.status, 'eligible');
  assert.equal(ass.strategies.range20.status, 'eligible');
  const bag = stockAt(evaluation, 'BAG');
  assert.deepEqual(bag.features.sevenDayReturn, { status: 'unavailable', reason: 'nonfinite-result' });
  assert.equal(bag.strategies.dip_flow.status, 'unavailable');
  assert.deepEqual(bag.features.rangePosition, { status: 'available', value: 1 });
});

test('conflicting closes in a protected symbol block market dips and preserve unaffected features', () => {
  const data = new HistoricalData([
    ...fixtureRows(),
    { symbol: 'SYM', startHour: hour(719), close: 99, outstandingShares: 10200 },
  ]);
  const evaluation = evaluateStrategies(data, completed(719));
  for (const { features, strategies } of evaluation.stocks) {
    assert.deepEqual(features.sevenDayReturn, {
      status: 'unavailable', reason: 'incomplete-coverage', gap: gap('SYM', 719, 'invalid', 'ambiguous-duplicate'),
    });
    assert.deepEqual(strategies.dip_flow, { status: 'unavailable', feature: 'sevenDayReturn' });
  }
  assert.equal(stockAt(evaluation, 'SYM').features.shareGrowth24h.status, 'available');
  assert.equal(stockAt(evaluation, 'ASS').strategies.range20.status, 'eligible');
  assert.deepEqual(rankCandidates(evaluation.stocks, 'dip7'), []);
});

test('all twelve frozen strategy configurations retain their archived parameters', () => {
  const { initial, configs } = pythonExits.frozen;
  assert.equal(initial, 100000000);
  assert.equal(configs.length, 12);
  for (const rule of ['dip7', 'dip_flow', 'range20']) {
    for (const slots of [5, 10]) {
      for (const offset of [0, 6]) {
        const primary = slots === 5 && offset === 0;
        const matches = configs.filter((row) => row.rule === rule && row.slots === slots && row.utc_offset_hours === offset);
        assert.deepEqual(matches, [{
          rule, slots, utc_offset_hours: offset, cap_hours: 336, target_net: 0.01,
          entry_interval_hours: 24, exit_interval_hours: 8, fee: 0.001, stop_net: null, native_mode: 0,
          role: primary ? 'primary' : 'prespecified risk or schedule sensitivity',
        }]);
      }
    }
  }
});

test('frozen proceeds and target formulas match the original simulator exactly', () => {
  const baseline = pythonExits.frozen.configs[0];
  for (const { input, targetPrice, netReturn } of pythonExits.diagnostics) {
    assert.deepEqual(feeAdjustedReturn(input.entryPrice, input.valuationPrice, input.fee),
      { status: 'available', value: netReturn }, input.name);
    assert.deepEqual(theoreticalTargetPrice(input.entryPrice, baseline.target_net, input.fee),
      { status: 'available', value: targetPrice }, input.name);
    assert.ok(netReturn < 0);
  }
  const [withFee, withoutFee] = pythonExits.diagnostics;
  assert.ok(withFee.netReturn < withoutFee.netReturn);
  const { valuationPrice, entryPrice, fee } = withFee.input;
  assert.notEqual(withFee.netReturn, valuationPrice / entryPrice * (1 - fee) - 1);
});

test('adjacent completed closes use the inclusive theoretical target with no sale implication', () => {
  const cases = pythonExits.diagnostics.filter(({ input }) => 'completedClose' in input);
  assert.equal(cases.length, 3);
  assert.ok(cases[0].input.completedClose < cases[0].targetPrice);
  assert.equal(cases[1].input.completedClose, cases[1].targetPrice);
  assert.ok(cases[2].input.completedClose > cases[2].targetPrice);
  for (const item of cases) {
    const { targetPrice, entryHour, targetAssessmentHour, input, historicalExitHour, netReturn } = item;
    const expected = input.name !== 'target-below';
    const result = assessCompletedCloseTarget('ASS', targetPrice, hour(entryHour), hour(targetAssessmentHour), {
      symbol: 'ASS', startHour: hour(targetAssessmentHour - 1), close: valid(input.completedClose),
    });
    assert.deepEqual(result, { status: 'available', value: expected });
    assert.equal(historicalExitHour === targetAssessmentHour, expected);
    assert.ok(netReturn < 0, 'the archived simulator liquidates at the adverse observed open');
  }
});

test('deadline is inclusive at the exact second and stays due through a missing historical open', () => {
  const normal = pythonExits.diagnostics.find(({ input }) => input.name === 'negative-with-fee');
  const delayed = pythonExits.diagnostics.find(({ input }) => input.name === 'deadline-gap');
  const holdingHours = pythonExits.frozen.configs[0].cap_hours;
  const entry = hour(normal.entryHour);
  const deadline = hour(normal.deadlineHour);
  assert.equal(normal.historicalExitHour, normal.deadlineHour);
  assert.equal(normal.positionsAtHours[normal.deadlineHour - 1], 1);
  assert.equal(delayed.positionsAtHours[delayed.deadlineHour], null);
  assert.equal(delayed.historicalExitHour, delayed.deadlineHour + 1);
  assert.equal(delayed.historicalLateExits, 1);
  for (const [asOf, due] of [[deadline - 1, false], [deadline, true], [deadline + 1, true], [deadline + 3600, true]]) {
    assert.deepEqual(assessHoldingDeadline(entry, asOf, holdingHours), { status: 'available', value: { deadline, due } });
  }
  assert.deepEqual(assessHoldingDeadline(entry + 17, deadline + 17, holdingHours),
    { status: 'available', value: { deadline: deadline + 17, due: true } });
});

test('exit calculations validate only their inputs and require the immediately preceding UTC close', () => {
  const invalid = (reason) => ({ status: 'invalid', reason });
  const unavailable = (reason) => ({ status: 'unavailable', reason });
  for (const badPrice of [0, -1, NaN, Infinity, undefined, '100']) {
    assert.deepEqual(feeAdjustedReturn(badPrice, 100, 0), invalid('entry-price'));
    assert.deepEqual(feeAdjustedReturn(100, badPrice, 0), invalid('valuation-price'));
    assert.deepEqual(theoreticalTargetPrice(badPrice, 0.01, 0), invalid('entry-price'));
  }
  for (const badFee of [-0.001, 1, Infinity, NaN]) {
    assert.deepEqual(feeAdjustedReturn(100, 99, badFee), invalid('selling-fee'));
    assert.deepEqual(theoreticalTargetPrice(100, 0.01, badFee), invalid('selling-fee'));
  }
  assert.deepEqual(theoreticalTargetPrice(100, -0.01, 0), invalid('net-target'));
  assert.deepEqual(theoreticalTargetPrice(100, 0, 0), { status: 'available', value: 100 });
  assert.deepEqual(feeAdjustedReturn(Number.MIN_VALUE, 100, 0), invalid('nonfinite-result'));
  assert.deepEqual(theoreticalTargetPrice(Number.MAX_VALUE, 1, 0), invalid('nonfinite-result'));
  assert.deepEqual(assessHoldingDeadline(hour(0), hour(1), 0.5), invalid('holding-hours'));
  assert.deepEqual(assessHoldingDeadline(hour(1), hour(0), 336), invalid('assessment-before-entry'));
  assert.deepEqual(assessHoldingDeadline(NaN, hour(0), 336), invalid('entry-time'));
  assert.deepEqual(assessHoldingDeadline(hour(0), Infinity, 336), invalid('assessment-time'));
  assert.deepEqual(assessHoldingDeadline(hour(0), hour(0), Number.MAX_SAFE_INTEGER), invalid('deadline-overflow'));
  assert.deepEqual(assessCompletedCloseTarget('ASS', 100, hour(0), hour(2)), unavailable('missing-close'));
  assert.deepEqual(assessCompletedCloseTarget('ASS', 100, hour(2), hour(2)), unavailable('not-yet-held'));
  assert.deepEqual(assessCompletedCloseTarget('ASS', 100, hour(0), hour(2) - 1), invalid('assessment-time'));
  assert.deepEqual(assessCompletedCloseTarget('ASS', 0, hour(0), hour(2)), invalid('target-price'));
  assert.deepEqual(assessCompletedCloseTarget('ASS', 100, hour(0), hour(2), { symbol: 'ASS', startHour: hour(1) + 1, close: valid(100) }),
    invalid('observation-time'));
  for (const offset of [0, 2, 3]) {
    assert.deepEqual(assessCompletedCloseTarget('ASS', 100, hour(0), hour(2), { symbol: 'ASS', startHour: hour(offset), close: valid(120) }),
      unavailable('wrong-close-hour'));
  }
  const data = new HistoricalData([]);
  const missing = data.observation('ASS', hour(1), hour(2));
  assert.deepEqual(assessCompletedCloseTarget('ASS', 100, hour(0), hour(2), missing),
    { status: 'unavailable', reason: 'close-unavailable', issue: { status: 'missing', reason: 'missing-row' } });
});

test('completed target assessments require the same canonical symbol as the indexed candle', () => {
  const data = new HistoricalData([
    { symbol: 'ASS', startHour: hour(0), close: 90 },
    { symbol: 'BAG', startHour: hour(0), close: 110 },
  ]);
  const ass = data.observation('ASS', hour(0), hour(1));
  const bag = data.observation('BAG', hour(0), hour(1));
  assert.deepEqual(assessCompletedCloseTarget('ASS', 100, hour(0), hour(1), ass),
    { status: 'available', value: false });
  assert.deepEqual(assessCompletedCloseTarget('BAG', 100, hour(0), hour(1), bag),
    { status: 'available', value: true });
  assert.deepEqual(assessCompletedCloseTarget('ASS', 100, hour(0), hour(1), bag),
    { status: 'unavailable', reason: 'wrong-symbol' });
  assert.deepEqual(assessCompletedCloseTarget('ass', 100, hour(0), hour(1), ass),
    { status: 'invalid', reason: 'expected-symbol' });
});

test('history and exits enforce the supported UTC-seconds range without unit conversion', () => {
  const min = Date.UTC(2000, 0, 1) / 1000;
  const limit = Date.UTC(2100, 0, 1) / 1000;
  assert.equal(MIN_UTC_SECOND, min);
  assert.equal(UTC_SECOND_LIMIT, limit);
  const ms = hour(0) * 1000;
  assert.equal(ms % 3600, 0);
  const data = new HistoricalData([min - 3600, min, hour(0), ms, limit - 7200, limit].map((startHour) => ({
    symbol: 'ASS', startHour, close: 110,
  })));
  assert.deepEqual(data.rejectedObservations.map(({ inputIndex }) => inputIndex), [0, 3, 5]);
  assert.deepEqual(data.observation('ASS', min, min + 3600).close, valid(110));
  assert.deepEqual(data.observation('ASS', hour(0), hour(1)).close, valid(110));
  assert.deepEqual(data.observation('ASS', limit - 7200, limit - 1).close, valid(110));
  assert.equal(lastCompletedHour(min), min - 3600);
  assert.equal(lastCompletedHour(limit - 1), limit - 7200);
  for (const bad of [min - 1, limit, ms]) {
    assert.throws(() => data.marketCloseCoverage(bad), RangeError);
    assert.throws(() => data.observation('ASS', bad, hour(1)), RangeError);
    assert.deepEqual(assessHoldingDeadline(bad, hour(1), 1), { status: 'invalid', reason: 'entry-time' });
    assert.deepEqual(assessHoldingDeadline(hour(0), bad, 1), { status: 'invalid', reason: 'assessment-time' });
  }
  const close = data.observation('ASS', hour(0), hour(1));
  for (const [enteredAt, assessment, observation, reason] of [
    [ms, hour(1), close, 'entry-time'],
    [hour(0), hour(1) * 1000, close, 'assessment-time'],
    [hour(0), hour(1), { ...close, startHour: ms }, 'observation-time'],
  ]) {
    assert.deepEqual(assessCompletedCloseTarget('ASS', 100, enteredAt, assessment, observation),
      { status: 'invalid', reason });
  }
  assert.deepEqual(assessHoldingDeadline(min, min + 3600, 1),
    { status: 'available', value: { deadline: min + 3600, due: true } });
  assert.deepEqual(assessHoldingDeadline(limit - 3601, limit - 1, 1),
    { status: 'available', value: { deadline: limit - 1, due: true } });
  assert.deepEqual(assessHoldingDeadline(limit - 3600, limit - 1, 1),
    { status: 'invalid', reason: 'deadline-out-of-range' });
});
