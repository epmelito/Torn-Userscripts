const test = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
function load(path) { const code = esbuild.buildSync({ entryPoints: [path], bundle: true, platform: 'node', format: 'cjs', write: false }).outputFiles[0].text; const m = { exports: {} }; require('node:vm').compileFunction(code, ['module', 'exports'])(m, m.exports); return m.exports; }
const { TornsyAdapter, TornsyError, managerTransport, normalizeMarket, normalizeHistory } = load('src/tornsy.ts');
const { HistoricalData } = load('src/analysis/history.ts');
const start = 1796922000;
const market = { timestamp: start + 60, ohlcs: { h1: start }, data: [{ stock: ' ass ', price: '12.30', total_shares: 100, ohlc: { h1: { open: '12.20', high: '12.40', low: '12.10' } } }, { stock: 'TCSE' }] };
const snapshot = () => normalizeMarket(market, start + 65);
const request = () => ({ symbol: 'ass', from: start - 7200, to: start + 3600, limit: 3, snapshot: snapshot() });
const row = (t, close = '12.30', shares = 100) => [t, '12.20', '12.40', '12.10', close, shares];
const failure = kind => error => error instanceof TornsyError && error.kind === kind;

test('market preserves timestamps and quote fields separately from history', () => {
  const s = snapshot(); assert.equal(s.kind, 'market-snapshot'); assert.equal(s.providerTimestamp, start + 60); assert.equal(s.retrievedAt, start + 65); assert.equal(s.activeHour, start);
  assert.deepEqual(s.quotes, [{ symbol: 'ASS', price: 12.3, outstandingShares: 100, open: 12.2, high: 12.4, low: 12.1 }]);
  assert.throws(() => normalizeMarket({ ...market, ohlcs: {} }, start + 65), failure('malformed-response'));
  assert.throws(() => normalizeMarket({ ...market, timestamp: start + 3600 }, start + 65), failure('malformed-response'));
});
test('provider rollover excludes active candles and duplicates retain independent validity', () => {
  const h = normalizeHistory({ data: [row(start - 3600), row(start - 3600, '12.30', 101), row(start)] }, request(), start + 70);
  assert.equal(h.rows.length, 2); assert.equal(h.rows[0].open, 12.2);
  const result = new HistoricalData(h.rows).observation('ASS', start - 3600, start + 70);
  assert.deepEqual(result.close, { status: 'valid', value: 12.3 }); assert.deepEqual(result.outstandingShares, { status: 'invalid', reason: 'ambiguous-duplicate' });
  const stale = normalizeMarket({ ...market, timestamp: start - 60, ohlcs: { h1: start - 3600 } }, start + 65);
  assert.equal(normalizeHistory({ data: [row(start - 3600)] }, { ...request(), snapshot: stale }, start + 70).rows.length, 0);
});
test('invalid numbers do not poison other dependencies', () => {
  const h = normalizeHistory({ data: [row(start - 3600, '1e2', 100), row(start - 7200, '15.00', -1)] }, request(), start + 70);
  const d = new HistoricalData(h.rows); assert.equal(d.observation('ASS', start - 3600, start + 70).close.reason, 'invalid-value'); assert.equal(d.observation('ASS', start - 3600, start + 70).outstandingShares.value, 100); assert.equal(d.observation('ASS', start - 7200, start + 70).close.value, 15); assert.equal(d.observation('ASS', start - 7200, start + 70).outstandingShares.reason, 'invalid-value');
});
test('invalid requests and malformed response boundaries fail closed', () => {
  for (const change of [{ symbol: 'TCSE' }, { from: start + 1 }, { to: start - 7200 }, { limit: 0 }, { limit: 2001 }, { snapshot: null }]) assert.throws(() => normalizeHistory({ data: [] }, { ...request(), ...change }, start + 70), RangeError);
  for (const data of [null, [row(start - 10800)], [row(start + 3600)], [row(start + 1)], Array(4).fill(row(start))]) assert.throws(() => normalizeHistory({ data }, request(), start + 70), failure('malformed-response'));
});
test('approved URLs and explicit transport failures', async () => {
  const urls = []; const a = new TornsyAdapter(async (url, timeout) => { urls.push([url, timeout]); return { status: 200, responseText: JSON.stringify(url.includes('/stocks?') ? market : { data: [row(start - 3600)] }) }; }, () => start + 70);
  await a.market(); await a.history(request()); assert.deepEqual(urls, [['https://tornsy.com/api/stocks?ohlc=h1', 15000], [`https://tornsy.com/api/ASS?interval=h1&from=${start - 7200}&to=${start + 3600}&limit=3`, 15000]]);
  for (const [response, kind] of [[{ status: 429 }, 'rate-limit'], [{ status: 500 }, 'http'], [{ status: 200, responseText: '{' }, 'malformed-response']]) await assert.rejects(new TornsyAdapter(async () => response, () => start + 70).market(), failure(kind));
  await assert.rejects(new TornsyAdapter(async () => { throw Error('offline'); }, () => start + 70).market(), failure('transport'));
  for (const [callback, kind] of [['onerror', 'transport'], ['onabort', 'transport'], ['ontimeout', 'timeout']]) await assert.rejects(new TornsyAdapter(managerTransport(d => { assert.equal(d.anonymous, true); d[callback](); }), () => start + 70).market(), failure(kind));
});

test('partial rows keep usable fields and asynchronous requests capture their boundaries', async () => {
  const partial = normalizeHistory({ data: [[start - 3600, '12', '13', '11', '12']] }, request(), start + 70);
  assert.equal(new HistoricalData(partial.rows).observation('ASS', start - 3600, start + 70).outstandingShares.reason, 'missing-value');
  let finish; const a = new TornsyAdapter(() => new Promise(resolve => { finish = resolve; }), () => start + 70);
  const req = request(); const pending = a.history(req); req.to = start - 3600; req.snapshot.activeHour = start - 3600;
  finish({ status: 200, responseText: JSON.stringify({ data: [row(start - 3600)] }) });
  assert.equal((await pending).rows.length, 1);
});

test('manager request aborts on lifecycle cancellation and ignores late callbacks',async()=>{
 let callbacks, aborted=0; const transport=managerTransport(d=>{callbacks=d;return {abort(){aborted++}}});
 const controller=new AbortController();const pending=transport('https://tornsy.com/api/stocks?ohlc=h1',1000,controller.signal);controller.abort();
 await assert.rejects(pending,failure('transport'));assert.equal(aborted,1);callbacks.onload({status:200,responseText:'{}'});
});
