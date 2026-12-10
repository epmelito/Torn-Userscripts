import { canonicalReferenceSymbol, HistoricalData, HistoricalObservationInput, HOUR_SECONDS, isSupportedUtcHour, REFERENCE_STOCKS, ReferenceStockSymbol } from './analysis/history';
import { HourlyHistory, HourlyRow } from './tornsy';

type Field = 'open' | 'high' | 'low' | 'close' | 'outstandingShares';
const fields: readonly Field[] = ['open', 'high', 'low', 'close', 'outstandingShares'];
type Value = { value?: number; ambiguous?: true; sequence: number };
export interface StoredCandle { symbol: ReferenceStockSymbol; startHour: number; fields: Partial<Record<Field, Value>>; }
export interface AcquisitionRange { symbol: ReferenceStockSymbol; from: number; to: number; limit: number; }

/** Plans the missing 720-hour analytical window plus the last two completed candles. */
export function planAcquisition(data: HistoricalData, activeHour: number, reconciled: ReadonlySet<ReferenceStockSymbol> = new Set()): AcquisitionRange[] {
  if (!isSupportedUtcHour(activeHour) || !isSupportedUtcHour(activeHour - 720 * HOUR_SECONDS)) throw new RangeError('Unsupported planning window');
  const result: AcquisitionRange[] = [];
  for (const symbol of REFERENCE_STOCKS) {
    let from: number | undefined;
    for (let offset = 720; offset >= 1; offset--) {
      const hour = activeHour - offset * HOUR_SECONDS;
      const row = data.observation(symbol, hour, activeHour);
      const needed = (offset <= 2 && !reconciled.has(symbol)) || row.close.status !== 'valid' || (offset <= 25 && row.outstandingShares.status !== 'valid');
      if (needed && from === undefined) from = hour;
      if (!needed && from !== undefined) { result.push({ symbol, from, to: hour, limit: (hour - from) / HOUR_SECONDS }); from = undefined; }
    }
    if (from !== undefined) result.push({ symbol, from, to: activeHour, limit: (activeHour - from) / HOUR_SECONDS });
  }
  return result;
}

function valid(value: unknown, field: Field): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && (field !== 'outstandingShares' || Number.isSafeInteger(value));
}
/** Duplicate comparison occurs within each response, before revisions are reconciled. */
export function reconcile(previous: StoredCandle | undefined, rows: readonly HourlyRow[], sequence: number): StoredCandle {
  if (!rows.length || !Number.isSafeInteger(sequence) || sequence < 1) throw new RangeError('Invalid response sequence');
  const { symbol, startHour } = rows[0];
  if (!canonicalReferenceSymbol(symbol) || !isSupportedUtcHour(startHour) || rows.some(r => r.symbol !== symbol || r.startHour !== startHour)) throw new RangeError('Inconsistent candle identity');
  if (previous && (previous.symbol !== symbol || previous.startHour !== startHour)) throw new RangeError('Inconsistent stored identity');
  const next: StoredCandle = { symbol, startHour, fields: { ...previous?.fields } };
  for (const field of fields) {
    const inputs = rows.map(r => r[field] ?? null);
    const first = inputs[0];
    const ambiguous = inputs.some(v => !Object.is(v, first));
    const old = next.fields[field];
    if (old && old.sequence >= sequence) continue;
    if (ambiguous) {
      next.fields[field] = { value: old?.value, ambiguous: true, sequence };
    } else if (valid(first, field)) next.fields[field] = { value: first, sequence };
    else next.fields[field] = { ...old, sequence };
  }
  return next;
}

/** Convert stored ambiguous fields into conflicting WP01 inputs without changing its semantics. */
export function analyticalInputs(records: readonly StoredCandle[]): HistoricalObservationInput[] {
  const result: HistoricalObservationInput[] = [];
  for (const record of records) {
    const close = record.fields.close, shares = record.fields.outstandingShares;
    result.push({ symbol: record.symbol, startHour: record.startHour, close: close?.ambiguous ? undefined : close?.value, outstandingShares: shares?.ambiguous ? undefined : shares?.value });
    if (close?.ambiguous || shares?.ambiguous) result.push({ symbol: record.symbol, startHour: record.startHour,
      close: close?.ambiguous ? 1 : close?.value, outstandingShares: shares?.ambiguous ? 1 : shares?.value });
  }
  return result;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed')); });
}
function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
}

export class HistoryStore {
  private constructor(private readonly db: IDBDatabase) {}
  static async open(factory: IDBFactory, name = 'likidy-stock-history'): Promise<HistoryStore> {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('candles', { keyPath: ['symbol', 'startHour'] }).createIndex('hour', 'startHour');
      request.result.createObjectStore('sequence', { autoIncrement: true });
      request.result.createObjectStore('meta');
    };
    return new HistoryStore(await read(request));
  }
  close(): void { this.db.close(); }
  /** Reserve before the network request: higher IDs represent later initiated requests, not provider revision time. */
  async reserveSequence(): Promise<number> {
    const tx = this.db.transaction('sequence', 'readwrite'); const complete = done(tx);
    const store = tx.objectStore('sequence');
    const key = await read(store.add(0)); store.delete(key); await complete;
    if (typeof key !== 'number' || !Number.isSafeInteger(key)) throw new Error('Invalid sequence');
    return key;
  }
  async blockedUntil(): Promise<number> {
    const tx = this.db.transaction('meta', 'readonly'); const complete = done(tx);
    const value = await read(tx.objectStore('meta').get('blockedUntil')) as number | undefined; await complete; return value ?? 0;
  }
  async blockUntil(until: number): Promise<void> {
    const tx = this.db.transaction('meta', 'readwrite'); const complete = done(tx); const store = tx.objectStore('meta');
    const previous = await read(store.get('blockedUntil')) as number | undefined;
    if (until > (previous ?? 0)) store.put(until, 'blockedUntil'); await complete;
  }
  async revision(): Promise<number> {
    const tx = this.db.transaction('meta', 'readonly'); const complete = done(tx);
    const revision = await read(tx.objectStore('meta').get('revision')) as number | undefined; await complete; return revision ?? 0;
  }
  async loadSnapshot(): Promise<{ data: HistoricalData; revision: number }> {
    const tx = this.db.transaction(['candles', 'meta'], 'readonly'); const complete = done(tx);
    const [records, revision] = await Promise.all([read(tx.objectStore('candles').getAll()), read(tx.objectStore('meta').get('revision'))]);
    await complete; return { data: new HistoricalData(analyticalInputs(records as StoredCandle[])), revision: (revision as number | undefined) ?? 0 };
  }
  async load(): Promise<HistoricalData> { return (await this.loadSnapshot()).data; }
  async reconciled(activeHour: number): Promise<Set<ReferenceStockSymbol>> {
    const tx = this.db.transaction('meta', 'readonly'); const complete = done(tx);
    const keys = await Promise.all(REFERENCE_STOCKS.map(s => read(tx.objectStore('meta').get('reconciled:' + s))));
    await complete; return new Set(REFERENCE_STOCKS.filter((_, i) => keys[i] === activeHour));
  }
  async markIfComplete(symbol: ReferenceStockSymbol, activeHour: number): Promise<boolean> {
    if (!isSupportedUtcHour(activeHour) || !isSupportedUtcHour(activeHour - 720 * HOUR_SECONDS) || !REFERENCE_STOCKS.includes(symbol)) throw new RangeError('Invalid reconciliation boundary');
    const tx = this.db.transaction(['candles', 'meta'], 'readwrite'); const complete = done(tx);
    const range = IDBKeyRange.bound([symbol, activeHour - 720 * HOUR_SECONDS], [symbol, activeHour], false, true);
    const records = await read(tx.objectStore('candles').getAll(range)) as StoredCandle[];
    const data = new HistoricalData(analyticalInputs(records));
    let valid = true;
    for (let offset = 1; offset <= 720 && valid; offset++) {
      const row = data.observation(symbol, activeHour - offset * HOUR_SECONDS, activeHour);
      valid = row.close.status === 'valid' && (offset > 25 || row.outstandingShares.status === 'valid');
    }
    if (valid) {
      const meta = tx.objectStore('meta'), key = 'reconciled:' + symbol;
      const old = await read(meta.get(key)) as number | undefined;
      if (old === undefined || activeHour > old) meta.put(activeHour, key);
    }
    await complete; return valid;
  }
  /** Atomic per-response reconciliation and retention; no network work runs in the transaction. */
  async commit(history: HourlyHistory, sequence: number): Promise<void> {
    if (!Number.isSafeInteger(sequence) || sequence < 1 || !isSupportedUtcHour(history.providerActiveHour)) throw new RangeError('Invalid response provenance');
    const grouped = new Map<number, HourlyRow[]>();
    for (const row of history.rows) {
      if (row.symbol !== history.symbol || !isSupportedUtcHour(row.startHour) || row.startHour >= history.providerActiveHour) throw new RangeError('Invalid completed history');
      const group = grouped.get(row.startHour) ?? []; group.push(row); grouped.set(row.startHour, group);
    }
    const tx = this.db.transaction(['candles', 'meta'], 'readwrite'); const complete = done(tx);
    const store = tx.objectStore('candles'), meta = tx.objectStore('meta');
    try {
      const watermark = (await read(meta.get('activeHour')) as number | undefined) ?? history.providerActiveHour;
      const active = Math.max(watermark, history.providerActiveHour);
      const cutoff = active - 1440 * HOUR_SECONDS;
      meta.put(active, 'activeHour');
      let changed = false;
      for (const [hour, rows] of grouped) {
        if (hour < cutoff || hour >= active) continue;
        const existing = await read(store.get([history.symbol, hour])) as StoredCandle | undefined;
        const next = reconcile(existing, rows, sequence);
        if (JSON.stringify(existing) !== JSON.stringify(next)) {
          for (const field of ['close', 'outstandingShares'] as const) {
            if (existing?.fields[field]?.value !== next.fields[field]?.value || !!existing?.fields[field]?.ambiguous !== !!next.fields[field]?.ambiguous) changed = true;
          }
          store.put(next);
        }
      }
      if (changed) meta.put(((await read(meta.get('revision'))) as number | undefined ?? 0) + 1, 'revision');
      // A key cursor deletes only expired rows; it does not rewrite retained history.
      const cursor = store.index('hour').openKeyCursor(IDBKeyRange.upperBound(cutoff, true));
      cursor.onsuccess = () => { const c = cursor.result; if (!c) return; store.delete(c.primaryKey); c.continue(); };
      await complete;
    } catch (error) { try { tx.abort(); } catch { /* already ended */ } await complete.catch(() => {}); throw error; }
  }
}
