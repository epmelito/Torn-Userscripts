import { canonicalReferenceSymbol, HistoricalObservationInput, isSupportedUtcHour, isSupportedUtcSecond, ReferenceStockSymbol } from './analysis/history';

export type TornsyFailure = 'transport' | 'timeout' | 'http' | 'rate-limit' | 'malformed-response';
export class TornsyError extends Error {
  constructor(readonly kind: TornsyFailure, message: string, readonly status?: number, readonly retryAfter?: string) { super(message); this.name = 'TornsyError'; }
}

type Response = { status: number; responseText: string; responseHeaders?: string };
export type TornsyTransport = (url: string, timeoutMs: number, signal?: AbortSignal) => Promise<Response>;
type GMRequest = (details: {
  method: 'GET'; url: string; timeout: number; anonymous: true;
  onload: (response: Response) => void; onerror: () => void; ontimeout: () => void; onabort: () => void;
}) => unknown;

/** Inject the manager API explicitly; no globals are accessed at module initialization. */
export function managerTransport(request: GMRequest): TornsyTransport {
  return (url, timeoutMs, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new TornsyError('transport', 'Tornsy request aborted')); return; }
    let handle: { abort?: () => void } | undefined;
    let settled = false;
    const finish = (error?: TornsyError, response?: Response) => {
      if (settled) return; settled = true; signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(response!);
    };
    const abort = () => { try { handle?.abort?.(); } finally { finish(new TornsyError('transport', 'Tornsy request aborted')); } };
    signal?.addEventListener('abort', abort, { once: true });
    try {
      handle = request({ method: 'GET', url, timeout: timeoutMs, anonymous: true,
        onload: response => finish(undefined, response),
        onerror: () => finish(new TornsyError('transport', 'Tornsy request failed')),
        ontimeout: () => finish(new TornsyError('timeout', 'Tornsy request timed out')),
        onabort: () => finish(new TornsyError('transport', 'Tornsy request aborted')) }) as typeof handle;
      if (signal?.aborted) abort();
    } catch { finish(new TornsyError('transport', 'Tornsy request failed')); }
  });
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function malformed(message: string): never { throw new TornsyError('malformed-response', message); }
function second(value: unknown): value is number { return typeof value === 'number' && isSupportedUtcSecond(value); }
function hour(value: unknown): value is number { return typeof value === 'number' && isSupportedUtcHour(value); }
// Invalid inputs are retained as invalid rather than coerced to zero or discarded.
function price(value: unknown): unknown {
  if (typeof value === 'string' && /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  return value == null ? null : value;
}
function shares(value: unknown): unknown {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : value == null ? null : value;
}

export interface MarketQuote {
  readonly symbol: ReferenceStockSymbol;
  readonly price: unknown; readonly outstandingShares: unknown;
  readonly open: unknown; readonly high: unknown; readonly low: unknown;
}
export interface MarketSnapshot {
  readonly kind: 'market-snapshot'; readonly providerTimestamp: number;
  readonly retrievedAt: number; readonly activeHour: number; readonly quotes: readonly MarketQuote[];
}
export interface HourlyRow extends HistoricalObservationInput {
  readonly symbol: ReferenceStockSymbol; readonly open: unknown; readonly high: unknown; readonly low: unknown;
}
export interface HourlyHistory {
  readonly kind: 'completed-history'; readonly symbol: ReferenceStockSymbol; readonly retrievedAt: number;
  readonly providerActiveHour: number; readonly rolloverObservedAt: number; readonly rows: readonly HourlyRow[];
}
export interface HistoryRequest { readonly symbol: string; readonly from: number; readonly to: number; readonly limit: number; readonly snapshot: MarketSnapshot; }

export function normalizeMarket(body: unknown, retrievedAt: number): MarketSnapshot {
  if (!second(retrievedAt)) throw new RangeError('Expected retrieval time in supported UTC seconds');
  if (!object(body) || !Array.isArray(body.data) || !second(body.timestamp) || !object(body.ohlcs) || !hour(body.ohlcs.h1)) return malformed('Invalid market envelope or rollover evidence');
  const activeHour = body.ohlcs.h1;
  if (body.timestamp < activeHour || body.timestamp >= activeHour + 3600) return malformed('Inconsistent market timestamp and active hour');
  const quotes: MarketQuote[] = [];
  for (const item of body.data) {
    if (!object(item) || typeof item.stock !== 'string') return malformed('Invalid market row');
    const symbol = canonicalReferenceSymbol(item.stock);
    if (!symbol) continue; // TCSE and non-reference symbols do not enter the analytical universe.
    const candle = object(item.ohlc) && object(item.ohlc.h1) ? item.ohlc.h1 : {};
    quotes.push({ symbol, price: price(item.price), outstandingShares: shares(item.total_shares),
      open: price(candle.open), high: price(candle.high), low: price(candle.low) });
  }
  return { kind: 'market-snapshot', providerTimestamp: body.timestamp, retrievedAt, activeHour, quotes };
}

export function normalizeHistory(body: unknown, request: HistoryRequest, retrievedAt: number): HourlyHistory {
  const symbol = canonicalReferenceSymbol(request.symbol);
  if (!symbol || !hour(request.from) || !hour(request.to) || request.from >= request.to ||
      !Number.isInteger(request.limit) || request.limit < 1 || request.limit > 2000) throw new RangeError('Invalid hourly request');
  if (!second(retrievedAt)) throw new RangeError('Expected retrieval time in supported UTC seconds');
  const snapshot = request.snapshot;
  if (!snapshot || snapshot.kind !== 'market-snapshot' || !hour(snapshot.activeHour) || !second(snapshot.providerTimestamp) ||
      !second(snapshot.retrievedAt) || snapshot.providerTimestamp < snapshot.activeHour || snapshot.providerTimestamp >= snapshot.activeHour + 3600 ||
      snapshot.retrievedAt > retrievedAt) throw new RangeError('Expected prior valid provider rollover evidence');
  if (!object(body) || !Array.isArray(body.data) || body.data.length > request.limit) return malformed('Invalid history envelope or row limit');
  const rows: HourlyRow[] = [];
  for (const row of body.data) {
    if (!Array.isArray(row) || row.length < 1 || row.length > 6 || !hour(row[0]) || row[0] < request.from || row[0] >= request.to) return malformed('Invalid hourly row or response boundary');
    if (row[0] >= snapshot.activeHour) continue;
    rows.push({ symbol, startHour: row[0], open: price(row[1]), high: price(row[2]), low: price(row[3]),
      close: price(row[4]), outstandingShares: shares(row[5]) });
  }
  return { kind: 'completed-history', symbol, retrievedAt, providerActiveHour: snapshot.activeHour, rolloverObservedAt: snapshot.retrievedAt, rows };
}

export class TornsyAdapter {
  constructor(private readonly transport: TornsyTransport, private readonly now: () => number, private readonly timeoutMs = 15000) {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new RangeError('Invalid timeout');
  }
  private async get(url: string, signal?: AbortSignal): Promise<{ body: unknown; retrievedAt: number }> {
    let response: Response;
    try { response = await this.transport(url, this.timeoutMs, signal); }
    catch (error) { if (error instanceof TornsyError) throw error; throw new TornsyError('transport', 'Tornsy request failed'); }
    if (!response || !Number.isInteger(response.status)) throw new TornsyError('transport', 'Invalid transport response');
    if (response.status === 429) throw new TornsyError('rate-limit', 'Tornsy rate limit', 429, response.responseHeaders?.match(/^retry-after:\s*(.+)\s*$/im)?.[1]?.trim());
    if (response.status < 200 || response.status >= 300) throw new TornsyError('http', 'Tornsy HTTP error', response.status);
    let body: unknown;
    try { body = JSON.parse(response.responseText); } catch { return malformed('Invalid JSON response'); }
    const retrievedAt = this.now();
    if (!second(retrievedAt)) throw new RangeError('Expected retrieval time in supported UTC seconds');
    return { body, retrievedAt };
  }
  async market(signal?: AbortSignal): Promise<MarketSnapshot> {
    const { body, retrievedAt } = await this.get('https://tornsy.com/api/stocks?ohlc=h1', signal);
    return normalizeMarket(body, retrievedAt);
  }
  async history(request: HistoryRequest, signal?: AbortSignal): Promise<HourlyHistory> {
    // Capture request and rollover evidence before the asynchronous boundary.
    const captured = { ...request, snapshot: request.snapshot && { ...request.snapshot } };
    normalizeHistory({ data: [] }, captured, this.now());
    const symbol = canonicalReferenceSymbol(captured.symbol)!;
    const url = `https://tornsy.com/api/${symbol}?interval=h1&from=${captured.from}&to=${captured.to}&limit=${captured.limit}`;
    const { body, retrievedAt } = await this.get(url, signal);
    return normalizeHistory(body, captured, retrievedAt);
  }
}
